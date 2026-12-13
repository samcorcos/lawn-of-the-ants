//! Opening audit. See roaming_opening.md for sweep and independent test maps.
#[cfg(not(skirmish))]
compile_error!("Use --cfg skirmish to match the roaming skirmish.");
#[allow(dead_code)]
mod engine;
mod first_sweep;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;
use engine::{Cmd, WAIT, World};

#[derive(Clone, Copy, Debug, PartialEq)]
enum Policy {
    Current,
    Fixed(i32, i32),
    Clover,
    Probe,
    Pivot,
    Direction,
    Mixed(bool),
}
use Policy::*;

fn waypoint(s: &[f32], x: i32, y: i32) -> Cmd {
    (
        if s[27] < 1800. { x } else { 3600 - x },
        if s[28] < 1200. { y } else { 2400 - y },
        0,
    )
}

fn order(policy: Policy, s: &[f32], tick: u32) -> Cmd {
    if let Mixed(wide) = policy {
        return first_sweep::decide(s, tick, wide);
    }
    if policy == Probe {
        return if tick == 0 { (1800, 1200, 0) } else { WAIT };
    }
    let wide = waypoint(s, 1550, 220);
    if policy == Pivot
        && tick > 0
        && tick <= 120
        && tick.is_multiple_of(15)
        && s[301] == 1.
        && s[300] < 0.
        && s[18..20] == [wide.0 as f32, wide.1 as f32]
        && s[40..296]
            .as_chunks::<16>()
            .0
            .iter()
            .any(|p| p[4] != 0. && p[11] != 0. && p[10] == 2.)
    {
        return waypoint(s, 1800, 900);
    }
    if tick != 0 {
        return skirmish_ai::decide(s, tick);
    }
    match policy {
        Current => rival::decide(s, 0),
        Pivot => wide,
        Direction => direction(s).unwrap_or_else(|| rival::decide(s, 0)),
        Clover => opening(s).unwrap_or_else(|| rival::decide(s, 0)),
        Fixed(x, y) => waypoint(s, x, y),
        Probe | Mixed(_) => unreachable!(),
    }
}

#[derive(Default)]
struct Observation {
    first: [u32; 2],
    end: u32,
    outcome: u32,
    flank: [i32; 2],
    opposite: bool,
}

fn race(seed: u32, policies: [Policy; 2]) -> Observation {
    let mut world = World::skirmish(seed);
    // Keep cross-seat information in the observer only. Neither pilot gets
    // the map number, the other view or the other entrance.
    let mut info = Observation::default();
    let probe = policies.contains(&Probe);
    for tick in 0..=9000 {
        let mut orders = [WAIT; 2];
        let action = tick % 15 == 0;
        if action || info.first.contains(&0) {
            for seat in 0..2 {
                if !action && info.first[seat] != 0 {
                    continue;
                }
                let v = world.view(seat);
                if tick == 0 {
                    assert_eq!(v[31..34], [-1., -1., 0.]);
                }
                if v[33] > 0. && info.first[seat] == 0 {
                    info.first[seat] = tick;
                }
                if action {
                    if seat == 0 {
                        info.outcome = v[2] as u32;
                        if tick == 0 {
                            info.opposite = v[28] != world.view(1)[28];
                        }
                    }
                    if tick == 240
                        && let Some(a) = v[424..552].as_chunks::<8>().0.iter().find(|a| a[6] == 1.)
                    {
                        let correct = (a[1] - 1200.) * (world.view(1 - seat)[28] - 1200.) > 0.;
                        info.flank[seat] = if correct { 1 } else { -1 };
                    }
                    orders[seat] = order(policies[seat], &v, tick);
                }
            }
            if info.outcome != 0 || probe && tick == 720 {
                info.end = world.elapsed_ticks();
                return info;
            }
        }
        world.step_pair(orders[0], orders[1]);
    }
    panic!("race not over")
}

fn score(outcome: u32) -> i32 {
    match outcome {
        1 => 2,
        4 | 3 => 0,
        2 | 5 => 1,
        _ => panic!("unknown ending"),
    }
}

// Follow the direction of the workers' first trail when it points
// away from the middle row. Otherwise use the regular rival.
fn direction(s: &[f32]) -> Option<Cmd> {
    if s[552] == 0. || s[2] != 0. || s[28] == 1200. || s[30] != 0. {
        return None;
    }
    let outward =
        s[40..296].as_chunks::<16>().0.iter().any(|p| {
            p[4] != 0. && p[11] != 0. && p[10] == 0. && (p[1] - s[28]) * (s[28] - 1200.) > 0.
        });
    outward.then(|| waypoint(s, 1550, 220))
}

const CLOSE: Policy = Fixed(1450, 400);
const WIDE: Policy = Fixed(1550, 220);
fn opening(s: &[f32]) -> Option<Cmd> {
    if s[552] == 0. || s[2] != 0. || s[28] == 1200. || s[30] != 0. {
        return None;
    }
    let stock = s[40..296]
        .as_chunks::<16>()
        .0
        .iter()
        .filter(|p| p[4] != 0. && p[11] != 0. && p[10] == 0.)
        .map(|p| p[2] as i32)
        .max()?;
    // A richer opening buys time for a wider sweep.
    let Fixed(x, y) = (if stock >= 14 { WIDE } else { CLOSE }) else {
        unreachable!()
    };
    Some(waypoint(s, x, y))
}

fn evaluate(seed: u32, mixed: bool) -> String {
    use std::fmt::Write;
    let mut buf = String::new();
    let wide = first_sweep::wide(seed);
    for (name, policy) in [
        ("current", Current),
        ("near", CLOSE),
        ("wide", WIDE),
        ("clover", Clover),
        ("pivot", Pivot),
        ("direction", Direction),
        ("mixed", Mixed(wide)),
    ] {
        if mixed && !matches!(policy, Current | WIDE | Mixed(_))
            || !mixed && matches!(policy, Mixed(_))
        {
            continue;
        }
        let mirror = race(seed, [policy; 2]);
        let mut report = |mode: &str, m: &Observation, seat: usize| {
            let left = if mode == "probe" { 0 } else { score(m.outcome) };
            let pt = if seat == 0 || mode == "probe" {
                left
            } else {
                2 - left
            };
            writeln!(
                buf,
                "{seed},{name},{mode},{seat},{},{},{pt},{},{},{},{}",
                i32::from(m.opposite),
                m.outcome,
                m.first[seat],
                m.first[1 - seat],
                m.flank[seat],
                m.end
            )
            .unwrap();
        };
        report("mirror", &mirror, 0);
        for seat in 0..2 {
            if policy != Current {
                let mut plans = [Current; 2];
                plans[seat] = policy;
                report("versus", &race(seed, plans), seat);
            }
            let mut plans = [policy; 2];
            plans[seat] = Probe;
            report("probe", &race(seed, plans), seat);
        }
    }
    buf
}

fn main() {
    println!("seed,policy,mode,seat,opposite,result_left,double_score,sight,other_sight,flank,end");
    let first = std::env::args()
        .nth(1)
        .map_or(97000, |s| s.parse::<u32>().expect("first seed"));
    let mixed = match first {
        97000 => true,
        96000 => false,
        _ => panic!("Use 96000 for clover trials or 97000 for the frozen mixed trial"),
    };
    let mut out = vec![String::new(); 512];
    std::thread::scope(|scope| {
        for (index, chunk) in out.chunks_mut(128).enumerate() {
            scope.spawn(move || {
                for (i, row) in chunk.iter_mut().enumerate() {
                    *row = evaluate(first + (128 * index + i) as u32, mixed);
                }
            });
        }
    });
    for row in out {
        print!("{row}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clover_requires_a_visible_patch_and_ignores_slot_order() {
        let mut s = World::skirmish(83000).view(0);
        s[40..296].fill(0.);
        assert_eq!(opening(&s), None);
        for start in [40, 280] {
            s[start + 2] = 12.;
            s[start + 4] = 1.;
            assert_eq!(opening(&s), None);
            s[start + 11] = 1.;
            assert_eq!(opening(&s), Some(waypoint(&s, 1450, 400)));
            s[start + 2] = 14.;
            assert_eq!(opening(&s), Some(waypoint(&s, 1550, 220)));
            s[start + 10] = 1.;
            assert_eq!(opening(&s), None);
            s[40..296].fill(0.);
        }
        assert_eq!(opening(&World::skirmish(7).view(1)), None);
    }

    #[test]
    fn only_visible_outward_clover_changes_direction() {
        for x in [600., 3000.] {
            for y in [690., 1710.] {
                let mut s = World::skirmish(96000).view(0);
                s[27] = x;
                s[28] = y;
                s[40..296].fill(0.);
                s[44] = 1.;
                s[51] = 1.;
                s[41] = y;
                assert_eq!(direction(&s), None);
                s[41] = 1200.;
                assert_eq!(direction(&s), None);
                s[41] = y + 0.5 * (y - 1200.);
                assert_eq!(direction(&s), Some(waypoint(&s, 1550, 220)));
                s[51] = 0.;
                assert_eq!(direction(&s), None);
                s[51] = 1.;
                s[50] = 2.;
                assert_eq!(direction(&s), None);
                s[50] = 0.;
                s[30] = 1.;
                assert_eq!(direction(&s), None);
            }
        }
        assert_eq!(direction(&World::skirmish(7).view(1)), None);
    }

    #[test]
    fn first_order_cannot_depend_on_opposing_home() {
        for seed in 84000..84032 {
            for seat in 0..2 {
                let a = World::placed_skirmish(seed, [false, false]).view(seat);
                let mut flip = [false, false];
                flip[1 - seat] = true;
                let b = World::placed_skirmish(seed, flip).view(seat);
                assert_eq!(order(Current, &a, 0), waypoint(&a, 1800, 900));
                for policy in [Current, WIDE, CLOSE, Clover, Pivot, Direction] {
                    assert_eq!(order(policy, &a, 0), order(policy, &b, 0));
                }
            }
        }
    }

    #[test]
    fn reflected_clover_predicts_opposing_route_without_a_sighting() {
        let mut wide = 0;
        for seed in 96000..96512 {
            let world = World::skirmish(seed);
            let [a, b] = [world.view(0), world.view(1)];
            assert_eq!(a[33], 0.);
            assert_eq!(b[33], 0.);
            let outward = direction(&a).is_some();
            assert_eq!(outward, direction(&b).is_some());
            wide += usize::from(outward);
        }
        assert_eq!(wide, 250);
    }
}
