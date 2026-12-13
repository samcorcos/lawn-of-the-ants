//! Same yard engine and scout at each seat. Vary only the dispatch decision.
//! Build instructions and study design in adapt.md.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
use engine::{Cmd, WAIT, World};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Policy {
    V1,
    Sugar,
    Mixed,
    Early,
    Home,
    Late,
}
use Policy::*;

fn distance(a: (i32, i32), b: (i32, i32)) -> i32 {
    ((a.0 - b.0).pow(2) + (a.1 - b.1).pow(2)).isqrt()
}

// Price the opportunity only at sites already charted. Discount reports that
// haven't been confirmed for 45 seconds, and account for the workers already
// on those routes and opposing harvesters in sight.
fn available(s: &[f32], site: usize) -> [i32; 2] {
    let start = 576 + 8 * site;
    if s[start] == 0. {
        return [0, 0];
    }
    let pot = (s[start + 1] as i32, s[start + 2] as i32);
    let home = (s[27] as i32, s[28] as i32);
    let mut stock = [0; 2];
    for p in s[40..296].as_chunks::<16>().0 {
        if p[4] == 0. {
            continue;
        }
        let point = (p[0] as i32, p[1] as i32);
        if distance(point, pot) * 2 > distance(point, home) {
            continue;
        }
        let free = (p[2] as i32 - (p[6] + p[13]) as i32 * p[7] as i32).max(0);
        let freshness = 45 - ((s[0] - p[9]) as i32).clamp(0, 45);
        stock[usize::from(p[10] >= 2.)] += free * freshness / 45;
    }
    stock
}

fn dispatch_allowed(s: &[f32], policy: Policy, site: usize) -> bool {
    let [sugar, protein] = available(s, site);
    sugar >= 2 * s[560] as i32 && (policy == Sugar || protein >= 2 * s[561] as i32)
}

fn order(s: &mut [f32], tick: u32, policy: Policy) -> Cmd {
    if policy == V1 || s[553] != 0. {
        return rival::decide(s, tick);
    }
    if matches!(policy, Early | Late) && s[559] == 0. && (policy == Early || s[7] >= 2.) {
        let dir = if s[27] < 1800. { 1 } else { -1 };
        let best = (0..2).filter(|&i| s[582 + 8 * i] != 0.).max_by_key(|&i| {
            let [sugar, protein] = available(s, i);
            // Break ties by the local direction of the surveyed planter.
            (sugar + protein, (s[578 + 8 * i] as i32 - 1200) * dir)
        });
        if let Some(i) = best {
            return (-1, -1, 34 + i as u32);
        }
    }
    // Supply the original planner only the candidate sites it may choose
    // under this policy. All non-founding decisions remain the same.
    for i in 0..2 {
        let index = 582 + 8 * i;
        if s[index] != 0. && (!matches!(policy, Sugar | Mixed) || !dispatch_allowed(s, policy, i)) {
            s[index] = 0.;
        }
    }
    rival::decide(s, tick)
}

fn play(seed: u32, variant: u32, seat: usize, policy: Policy, opponent: Policy) -> String {
    let mut world = World::variant(seed, variant);
    let mut tick = 0;
    let mut launch = [0.; 2];
    let mut first_offer = None;
    loop {
        let mut a = world.view(seat);
        let mut b = world.view(1 - seat);
        if a[2] != 0. {
            let (at, [sugar, protein]) = first_offer.unwrap_or((0., [0, 0]));
            return format!(
                "{seed},{variant},{seat},{policy:?},{opponent:?},{},{:.2},{},{},{},{},{},{},{},{},{},{},{},{},{}",
                a[2],
                a[0],
                launch[0],
                launch[1],
                a[557],
                b[557],
                a[558],
                b[558],
                a[559],
                b[559],
                a[7],
                b[7],
                at,
                sugar,
                protein
            );
        }
        assert!(tick <= 30 * a[1] as u32);
        if first_offer.is_none() {
            let cmd = rival::decide(&a, tick);
            if matches!(cmd.2, 34 | 35) {
                first_offer = Some((a[0], available(&a, (cmd.2 - 34) as usize)));
            }
        }
        let ours = order(&mut a, tick, policy);
        let theirs = order(&mut b, tick, opponent);
        for (j, c) in [ours, theirs].iter().enumerate() {
            if matches!(c.2, 34 | 35) {
                launch[j] = a[0];
            }
        }
        if seat == 0 {
            world.step_pair(ours, theirs)
        } else {
            world.step_pair(theirs, ours)
        }
        for _ in 1..15 {
            world.step_pair(WAIT, WAIT)
        }
        tick += 15;
    }
}

fn main() {
    let (start, count, arms): (u32, u32, &[Policy]) = match std::env::args().nth(1).as_deref() {
        Some("tune") => (960, 8, &[V1, Sugar, Mixed]),
        Some("sugar") => (1024, 64, &[V1, Sugar]),
        Some("mixed") => (1024, 64, &[V1, Mixed]),
        _ => panic!("choose tune, sugar or mixed"),
    };
    println!(
        "seed,variant,seat,policy,opponent,result,seconds,launch,their_launch,arrival,their_arrival,food,their_food,lost,their_lost,broods,their_broods,offered,sugar,protein"
    );
    std::thread::scope(|scope| {
        let handles: Vec<_> = (0..4)
            .map(|variant| {
                scope.spawn(move || {
                    let mut lines = Vec::new();
                    for seed in start..start + count {
                        for seat in 0..2 {
                            for opponent in [V1, Home, Early, Late] {
                                for &policy in arms {
                                    lines.push(play(seed, variant, seat, policy, opponent));
                                }
                            }
                        }
                    }
                    lines.join("\n")
                })
            })
            .collect();
        for h in handles {
            println!("{}", h.join().unwrap())
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn remaining_food_uses_only_charted_fresh_patches() {
        let mut s = vec![0.; 6848];
        s[27] = 600.;
        s[28] = 1200.;
        s[560] = 10.;
        s[561] = 4.;
        s[576..579].copy_from_slice(&[1., 1800., 840.]);
        s[40..43].copy_from_slice(&[1820., 650., 36.]);
        s[47] = 4.;
        assert_eq!(available(&s, 0), [0, 0]);
        s[44] = 1.;
        assert!(dispatch_allowed(&s, Sugar, 0));
        assert!(!dispatch_allowed(&s, Mixed, 0));
        s[46] = 3.;
        s[53] = 2.;
        assert!(!dispatch_allowed(&s, Sugar, 0));
        s[46] = 0.;
        s[53] = 0.;
        s[0] = 45.;
        assert_eq!(available(&s, 0), [0, 0]);
        assert_eq!(available(&s, 1), [0, 0]);
    }

    #[test]
    fn gate_rotates_and_ignores_food_slot_order() {
        for dir in [1, -1] {
            let mut s = vec![0.; 6848];
            s[27] = (1800 - dir * 1200) as f32;
            s[28] = 1200.;
            s[560] = 10.;
            s[561] = 4.;
            let i = usize::from(dir < 0);
            s[576 + i * 8..579 + i * 8].copy_from_slice(&[1., 1800., (1200 - dir * 360) as f32]);
            for (slot, stock, kind) in [(0, 20., 1.), (15, 8., 3.)] {
                let b = 40 + 16 * slot;
                s[b..b + 5].copy_from_slice(&[
                    1800.,
                    (1200 - dir * (300 + 20 * slot as i32)) as f32,
                    stock,
                    stock,
                    1.,
                ]);
                s[b + 10] = kind;
            }
            assert!(dispatch_allowed(&s, Mixed, i));
            for j in 0..16 {
                s.swap(40 + j, 40 + 16 * 15 + j)
            }
            assert!(dispatch_allowed(&s, Mixed, i));
            s[42] -= 1.;
            assert!(!dispatch_allowed(&s, Mixed, i));
        }
    }

    #[test]
    fn a_profitable_home_patch_cannot_pay_for_a_forward_site() {
        let mut s = vec![0.; 6848];
        s[27] = 600.;
        s[28] = 1200.;
        s[576..579].copy_from_slice(&[1., 1800., 840.]);
        s[40..45].copy_from_slice(&[620., 1450., 36., 36., 1.]);
        assert_eq!(available(&s, 0), [0, 0]);
    }
}
