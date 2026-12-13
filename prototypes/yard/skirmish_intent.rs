//! Do visible loads and facing help V1 interpret patch traffic? See skirmish_intent.md.
#[cfg(not(skirmish))]
compile_error!("compile with --cfg skirmish for surface sightings");
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;
use engine::{Cmd, WAIT, World};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Reports {
    Observed,
    Masked,
    Empty,
    Heading,
    Once,
}

fn filter(s: &mut [f32], mode: Reports) {
    if mode == Reports::Masked {
        // Same control as skirmish_sight.rs. Keep stock, fog, and legal orders.
        s[31..33].fill(-1.);
        s[33] = 0.;
        s[424..552].fill(0.);
        s[565..572].copy_from_slice(&[0., -1., -1., 0., -1., -1., -1.]);
        for p in s[40..296].as_chunks_mut::<16>().0 {
            p[13] = 0.;
        }
        return;
    }
    assert!(matches!(mode, Reports::Empty | Reports::Heading));
    let (left, rest) = s.split_at_mut(424);
    let ants = rest[..128].as_chunks::<8>().0;
    for p in left[40..296].as_chunks_mut::<16>().0 {
        if p[4] == 0. || p[13] == 0. {
            continue;
        }
        for a in ants.iter().filter(|a| a[6] == 1.) {
            let (dx, dy) = (p[0] - a[0], p[1] - a[1]);
            let r2 = dx * dx + dy * dy;
            // Only remove definite contributors to the original 150 px count.
            // Display positions are rounded to whole pixels on both axes.
            if r2 > 149. * 149. {
                continue;
            }
            let loaded = a[3] > 0.;
            let passing = if mode == Reports::Heading && r2 > 25. * 25. {
                // The closest point on the forward ray is outside the 24 px
                // pickup zone, with another pixel left for display rounding.
                let (sin, cos) = a[2].sin_cos();
                dx * cos + dy * sin <= 0. || (dx * sin - dy * cos).abs() > 25.
            } else {
                false
            };
            if loaded || passing {
                p[13] -= 1.;
            }
        }
        assert!(p[13] >= 0.);
    }
}

#[derive(Debug, Default, Copy, Clone, PartialEq, Eq)]
struct ResultRow {
    result: u32,
    end: u32,
    orders: u32,
    scouts: u32,
    first: Option<(u32, Cmd, Cmd)>,
}

fn race(
    seed: u32,
    side: usize,
    cadence: u32,
    mode: Reports,
    baseline: &mut Vec<(Cmd, Cmd)>,
) -> ResultRow {
    let mut world = World::expedition(seed);
    let mut row = ResultRow::default();
    for tick in (0..=9000_u32).step_by(15) {
        let mut view = world.view(side);
        if view[2] != 0. {
            row.result = view[2] as u32;
            row.end = view[30] as u32;
            return row;
        }
        let them = skirmish_ai::decide(&world.view(1 - side), tick);
        let due = tick.is_multiple_of(cadence);
        let usual = if due {
            rival::decide(&view, tick)
        } else {
            WAIT
        };
        if mode == Reports::Observed {
            baseline.push((usual, them));
        } else if row.first.is_none() {
            assert_eq!(baseline[tick as usize / 15], (usual, them));
        }
        let us = if !due
            || mode == Reports::Observed
            || (mode == Reports::Once && row.first.is_some())
        {
            usual
        } else {
            filter(
                &mut view,
                if mode == Reports::Once {
                    Reports::Heading
                } else {
                    mode
                },
            );
            rival::decide(&view, tick)
        };
        if us != usual && row.first.is_none() {
            row.first = Some((tick, usual, us));
        }
        if us != WAIT {
            row.orders += 1;
            if us.0 >= 0 {
                assert_eq!(view[301], 0.);
                row.scouts += 1;
            }
        }
        let (l, r) = if side == 0 { (us, them) } else { (them, us) };
        world.step_pair(l, r);
        for _ in 1..15 {
            world.step_pair(WAIT, WAIT);
        }
    }
    panic!("missing finish")
}

fn trial(seed: u32, side: usize, cadence: u32) -> [(Reports, ResultRow); 5] {
    use Reports::*;
    let mut baseline = vec![];
    let rows = [Observed, Masked, Empty, Heading, Once]
        .map(|mode| (mode, race(seed, side, cadence, mode, &mut baseline)));
    for (_, row) in rows {
        if row.first.is_none() {
            assert_eq!(row, rows[0].1);
        }
    }
    assert_eq!(rows[3].1.first, rows[4].1.first);
    rows
}

fn main() {
    println!(
        "seed,seat,cadence,mode,result,end,orders,scout,first_tick,base_x,base_y,base_action,changed_x,changed_y,changed_action"
    );
    for seed in 60000..60032 {
        for side in 0..2 {
            for cadence in [15, 60] {
                for (mode, row) in trial(seed, side, cadence) {
                    let (tick, (x, y, a), (u, v, b)) = row
                        .first
                        .map(|(t, a, b)| (t as i32, a, b))
                        .unwrap_or((-1, WAIT, WAIT));
                    println!(
                        "{seed},{side},{cadence},{mode:?},{},{},{},{},{tick},{x},{y},{a},{u},{v},{b}",
                        row.result, row.end, row.orders, row.scouts
                    );
                }
            }
        }
    }
}

#[cfg(test)]
mod intent_tests {
    use super::*;

    #[test]
    fn direction_is_local_mirrored_and_independent_of_private_state() {
        use std::f32::consts::{FRAC_PI_2, PI};
        for dir in [-1., 1.] {
            let mut s = vec![0.; 6848];
            s[40] = 1800.;
            s[41] = 1200.;
            s[44] = 1.;
            s[53] = 4.;
            let toward = if dir == 1. { 0. } else { PI };
            let contacts = [
                (75., toward, 0., 1.),      // approaching
                (75., toward, 4., 1.),      // carrying
                (75., FRAC_PI_2, 0., 1.),   // passing
                (75., toward + PI, 0., 1.), // leaving
                (75., toward, 4., 0.),      // hidden slot
                (200., toward, 4., 1.),     // elsewhere
            ];
            for (i, (dist, facing, load, visible)) in contacts.into_iter().enumerate() {
                let j = 424 + 8 * i;
                s[j..j + 8].copy_from_slice(&[
                    1800. - dir * dist,
                    1200.,
                    facing,
                    load,
                    -1.,
                    1.,
                    visible,
                    0.,
                ]);
            }
            for (mode, n) in [(Reports::Empty, 3.), (Reports::Heading, 1.)] {
                let mut observed = s.clone();
                filter(&mut observed, mode);
                assert_eq!(observed[53], n);
                observed[53] = s[53];
                assert_eq!(s, observed);
            }
        }
    }

    #[test]
    fn rounding_and_queues_preserve_ambiguous_traffic() {
        for distance in [24., 25., 150.] {
            let mut s = vec![0.; 6848];
            s[40] = 1800.;
            s[41] = 1200.;
            s[44] = 1.;
            s[53] = 1.;
            s[424] = 1800. + distance;
            s[425] = 1200.;
            s[430] = 1.;
            filter(&mut s, Reports::Heading);
            assert_eq!(s[53], 1.);
        }
    }

    #[test]
    fn replay_both_seats_and_cadences() {
        for side in 0..2 {
            for cadence in [15, 60] {
                assert_eq!(trial(60000, side, cadence), trial(60000, side, cadence));
            }
        }
    }
}
