//! Counterfactuals for moving food to the edges. See mix_study.md.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
use engine::{Cmd, WAIT, World};

#[derive(Clone, Copy, Debug)]
enum Matchup {
    Home,
    FlankHome,
    Flank,
    Previous,
    Idle,
    Mirror,
}
use Matchup::*;

// Intercept only scout exploration orders. Keep the player's view,
// worker allocator, brood decisions and expedition scoring unchanged.
// Test six blind waypoints in local coordinates, skipping charted cells.
fn route(s: &[f32], cmd: Cmd) -> Cmd {
    let (x, y, act) = cmd;
    if x < 0
        || act != 0
        || s[40..296]
            .as_chunks::<16>()
            .0
            .iter()
            .any(|p| p[4] != 0. && (p[0] as i32, p[1] as i32) == (x, y))
    {
        return cmd;
    }
    let left = s[27] < 1800.;
    for (x, y) in [
        (250, 300),
        (1250, 300),
        (1800, 900),
        (1800, 1650),
        (1250, 2100),
        (250, 2100),
    ] {
        let local = (y * 2 / 75) * 96 + x * 2 / 75;
        let cell = if left { local } else { 6143 - local };
        if s[704 + cell as usize] == 0. {
            return if left {
                (x, y, 0)
            } else {
                (3600 - x, 2400 - y, 0)
            };
        }
    }
    cmd
}

fn challenge(view: &mut [f32], tick: u32, plan: Matchup) -> Cmd {
    match plan {
        Home | FlankHome => {
            view[582] = 0.;
            view[590] = 0.;
        }
        Previous => view[552] = 0.,
        Idle => return WAIT,
        _ => {}
    }
    let cmd = rival::decide(view, tick);
    if matches!(plan, Flank | FlankHome) {
        route(view, cmd)
    } else {
        cmd
    }
}

fn play(seed: u32, variant: u32, seat: usize, plan: Matchup) {
    let mut world = World::variant(seed, variant);
    let mut sent = false;
    let mut contact = false;
    let mut tick = 0;
    loop {
        let a = world.view(seat);
        let mut b = world.view(1 - seat);
        contact |= a[33] > 0.;
        if a[2] != 0. {
            println!(
                "{seed},{variant},{seat},{plan:?},{},{:.2},{},{},{},{},{},{},{},{}",
                a[2],
                a[0],
                u8::from(sent),
                u8::from(a[553] == 3.),
                a[558],
                a[559],
                u8::from(contact),
                a[7],
                b[7],
                b[558]
            );
            return;
        }
        assert!(tick <= 30 * a[1] as u32);
        let ours = rival::decide(&a, tick);
        sent |= matches!(ours.2, 34 | 35);
        let other = challenge(&mut b, tick, plan);
        if seat == 0 {
            world.step_pair(ours, other)
        } else {
            world.step_pair(other, ours)
        }
        for _ in 1..15 {
            world.step_pair(WAIT, WAIT)
        }
        tick += 15;
    }
}

fn main() {
    let args = std::env::args().collect::<Vec<_>>();
    let start: u32 = args.get(1).map_or(640, |n| n.parse().unwrap());
    let count: u32 = args.get(2).map_or(128, |n| n.parse().unwrap());
    assert!(count > 0);
    println!(
        "seed,variant,seat,opponent,result,seconds,sent,settled,food,lost,contact,broods,other_broods,other_food"
    );
    for seed in start..start + count {
        for variant in 0..4 {
            for opponent in [Home, FlankHome, Flank, Previous, Idle, Mirror] {
                for seat in 0..2 {
                    play(seed, variant, seat, opponent)
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hidden_variants_leave_initial_view_and_order_unchanged() {
        for seed in 640..768 {
            let baseline = World::planter(seed);
            for variant in 0..4 {
                let candidate = World::variant(seed, variant);
                for seat in 0..2 {
                    let original = baseline.view(seat);
                    let altered = candidate.view(seat);
                    assert_eq!(
                        original, altered,
                        "seed {seed} seat {seat} variant {variant}"
                    );
                    assert_eq!(rival::decide(&original, 0), rival::decide(&altered, 0));
                }
            }
        }
    }
}
