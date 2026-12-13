//! What does the player-side planner gain from contact reports at a fixed cadence?
//! Native skirmish only. Developer maps only. See skirmish_sight.md.
#[cfg(not(skirmish))]
compile_error!("compile with --cfg skirmish for surface sightings");
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;
use engine::{Cmd, WAIT, World};

fn without_contacts(s: &[f32]) -> Vec<f32> {
    let mut local = s.to_vec();
    local[31..33].fill(-1.);
    local[33] = 0.;
    local[424..552].fill(0.);
    local[565..572].copy_from_slice(&[0., -1., -1., 0., -1., -1., -1.]);
    for patch in local[40..296].as_chunks_mut::<16>().0 {
        patch[13] = 0.;
    }
    local
}

#[derive(Debug, Copy, Clone, Eq, PartialEq)]
struct Difference {
    tick: u32,
    masked: Cmd,
    observed: Cmd,
    busy_sites: usize,
    convoy_memory: bool,
    traffic_sufficient: bool,
    marked_sufficient: bool,
}

#[derive(Debug, Copy, Clone, Default, Eq, PartialEq)]
struct Finish {
    result: u32,
    tick: u32,
    orders: u32,
    scout: u32,
}

#[derive(Clone, Copy)]
enum Mode {
    Masked,
    Observed,
    FirstOnly,
}

fn race(
    seed: u32,
    side: usize,
    cadence: u32,
    mode: Mode,
    baseline: &mut Vec<(Cmd, Cmd)>,
) -> (Option<Difference>, Finish) {
    let mut world = World::expedition(seed);
    let mut first = None;
    let mut finish = Finish::default();
    for tick in (0..=9000_u32).step_by(15) {
        let view = world.view(side);
        if view[2] != 0. {
            finish.result = view[2] as u32;
            finish.tick = view[30] as u32;
            return (first, finish);
        }
        let them = skirmish_ai::decide(&world.view(1 - side), tick);
        let masked = if tick.is_multiple_of(cadence) {
            rival::decide(&without_contacts(&view), tick)
        } else {
            WAIT
        };
        if matches!(mode, Mode::Masked) {
            baseline.push((masked, them));
        } else if first.is_none() {
            // No hidden changes to either player's decisions before the fork.
            assert_eq!(baseline[tick as usize / 15], (masked, them));
        }
        let us = if !tick.is_multiple_of(cadence)
            || matches!(mode, Mode::Masked)
            || (matches!(mode, Mode::FirstOnly) && first.is_some())
        {
            masked
        } else {
            let observed = rival::decide(&view, tick);
            if observed != masked && first.is_none() {
                // Restore just the traffic reports eligible for the double chevron,
                // then all patch traffic. No camera, pixel rounding or brush clipping.
                let mut probe = without_contacts(&view);
                let mut busy_sites = 0;
                for i in (40..296).step_by(16) {
                    let p = &view[i..i + 16];
                    if p[13] > 0. {
                        busy_sites += 1;
                        if p[4] > 0. && p[11] > 0. && p[2] > 0. && p[6] > 0. {
                            probe[i + 13] = p[13];
                        }
                    }
                }
                let marked_sufficient = rival::decide(&probe, tick) == observed;
                for i in (53..296).step_by(16) {
                    probe[i] = view[i];
                }
                let traffic_sufficient = rival::decide(&probe, tick) == observed;
                // V1 responds to patch traffic and reported convoys, not raw ant coordinates.
                let convoy_memory = view[568] != 0.;
                assert!(busy_sites > 0 || convoy_memory);
                first = Some(Difference {
                    tick,
                    masked,
                    observed,
                    busy_sites,
                    convoy_memory,
                    traffic_sufficient,
                    marked_sufficient,
                });
            }
            observed
        };
        if us != WAIT {
            finish.orders += 1;
            if us.0 >= 0 {
                // Current planner only sends a free scout. No delayed browser command.
                assert_eq!(view[301], 0.);
                finish.scout += 1;
            }
        }
        let (left, right) = if side == 0 { (us, them) } else { (them, us) };
        world.step_pair(left, right);
        for _ in 1..15 {
            world.step_pair(WAIT, WAIT);
        }
    }
    panic!("missing finish")
}

fn paired(seed: u32, side: usize, cadence: u32) -> (Option<Difference>, [Finish; 3]) {
    let mut prefix = vec![];
    let (_, masked) = race(seed, side, cadence, Mode::Masked, &mut prefix);
    let (first, observed) = race(seed, side, cadence, Mode::Observed, &mut prefix);
    let once = if first.is_some() {
        let (repeat, once) = race(seed, side, cadence, Mode::FirstOnly, &mut prefix);
        assert_eq!(repeat, first);
        once
    } else {
        assert_eq!(masked, observed);
        masked
    };
    (first, [masked, observed, once])
}

fn main() {
    println!(
        "seed,seat,cadence,first_tick,masked_x,masked_y,masked_action,observed_x,observed_y,observed_action,busy_sites,convoy_memory,traffic_sufficient,marked_sufficient,masked_result,masked_end,masked_orders,masked_scout,observed_result,observed_end,observed_orders,observed_scout,once_result,once_end,once_orders,once_scout"
    );
    for seed in 60000..60032 {
        for side in 0..2 {
            for cadence in [15, 60] {
                let (first, results) = paired(seed, side, cadence);
                print!("{seed},{side},{cadence}");
                if let Some(d) = first {
                    let (a, b, c) = d.masked;
                    let (x, y, z) = d.observed;
                    print!(
                        ",{},{a},{b},{c},{x},{y},{z},{},{},{},{}",
                        d.tick,
                        d.busy_sites,
                        u8::from(d.convoy_memory),
                        u8::from(d.traffic_sufficient),
                        u8::from(d.marked_sufficient)
                    );
                } else {
                    print!(",-1,-1,-1,0,-1,-1,0,0,0,0,0");
                }
                for f in results {
                    print!(",{},{},{},{}", f.result, f.tick, f.orders, f.scout)
                }
                println!();
            }
        }
    }
}

#[cfg(test)]
mod sight_tests {
    use super::*;

    #[test]
    fn mask_keeps_food_fog_and_legal_actions() {
        let mut s = World::expedition(60000).view(0);
        s[31..34].copy_from_slice(&[22., 44., 1.]);
        s[424..432].fill(1.);
        s[53] = 2.;
        s[565..572].fill(1.);
        let local = without_contacts(&s);
        assert_eq!(&local[31..34], &[-1., -1., 0.]);
        assert!(local[424..552].iter().all(|&v| v == 0.));
        assert_eq!(&local[565..572], &[0., -1., -1., 0., -1., -1., -1.]);
        for (i, (&a, &b)) in s.iter().zip(&local).enumerate() {
            if (40..296).contains(&i) && (i - 40) % 16 == 13 {
                assert_eq!(b, 0.);
            } else if !matches!(i, 31..=33 | 424..=551 | 565..=571) {
                assert_eq!(a, b, "observation {i}");
            }
        }
    }

    #[test]
    fn development_pairs_replay_at_both_cadences() {
        for side in 0..2 {
            for cadence in [15, 60] {
                let pair = paired(60000, side, cadence);
                assert_eq!(pair, paired(60000, side, cadence));
                if let Some(d) = pair.0 {
                    assert_eq!(d.tick % cadence, 0);
                    assert_ne!(d.masked, d.observed);
                }
            }
        }
    }
}
