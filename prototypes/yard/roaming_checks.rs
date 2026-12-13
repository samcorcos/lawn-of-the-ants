//! Test the filtered observations a player receives through ordinary movement.
use crate::engine::{WAIT, World};
use crate::skirmish_ai;

fn same(a: &[f32], b: &[f32]) {
    assert_eq!(a.len(), b.len());
    if let Some(i) = a
        .iter()
        .zip(b)
        .position(|(x, y)| x.to_bits() != y.to_bits())
    {
        panic!("tick {} slot {i} differs: {} vs {}", a[30], a[i], b[i]);
    }
}

fn cell(v: &[f32], x: f32, y: f32) -> f32 {
    v[704 + (x / 37.5) as usize + 96 * (y / 37.5) as usize]
}

fn no_contacts(v: &[f32]) {
    assert_eq!(v[33], 0.);
    assert!(v[424..552].iter().all(|&x| x == 0.));
}

#[test]
fn scouting_finds_only_the_occupied_entrance_and_remembers_no_units() {
    for seat in 0..2 {
        for home_south in [false, true] {
            let [mut north, mut south] = [false, true].map(|away_south| {
                let mut homes = [home_south; 2];
                homes[1 - seat] = away_south;
                World::placed_skirmish(42, homes)
            });
            // The opponent waits. Its own initial observation gives an independent
            // check of which resting ants should enter the scout's vision first.
            let resting = north.view(1 - seat);
            let x = resting[27];
            let mut remembered = false;
            for tick in 0..=700 {
                let a = north.view(seat);
                let b = south.view(seat);
                assert_eq!(a[30], tick as f32);
                assert_eq!(b[31..33], [-1., -1.]);
                no_contacts(&b);
                let visible = resting[296..424]
                    .as_chunks::<8>()
                    .0
                    .iter()
                    .filter(|ant| ant[6] == 1. && cell(&a, ant[0], ant[1]) == 2.)
                    .count();
                assert_eq!(a[33], visible as f32);
                remembered |= cell(&a, x, 690.) == 2.;
                if remembered {
                    assert_eq!(a[31..33], [x, 690.]);
                } else {
                    assert_eq!(a[31..33], [-1., -1.]);
                    if visible == 0 {
                        same(&a, &b);
                    }
                }

                let mut orders = [WAIT; 2];
                orders[seat] = match tick {
                    0 => (x as i32, 1200, 0),
                    480 => {
                        assert_eq!(a[296..298], [x, 1200.]);
                        assert!(!remembered);
                        no_contacts(&a);
                        (x as i32, 690, 0)
                    }
                    590 => {
                        assert_eq!(a[296..298], [x, 690.]);
                        assert!(remembered);
                        assert_eq!(a[424..426], [x, 690.]);
                        assert_eq!(a[33], resting[9]);
                        (x as i32, 1200, 0)
                    }
                    700 => {
                        assert_eq!(a[296..298], [x, 1200.]);
                        assert_eq!(cell(&a, x, 690.), 1.);
                        assert_eq!(a[31..33], [x, 690.]);
                        no_contacts(&a);
                        break;
                    }
                    _ => WAIT,
                };
                north.step_pair(orders[0], orders[1]);
                south.step_pair(orders[0], orders[1]);
            }
        }
    }
}

#[test]
fn yard_eight_keeps_the_expedition_opening_for_both_seats() {
    let mut practice = World::skirmish(7);
    let mut old = World::expedition(7);
    for tick in 0..=900 {
        let orders = [0, 1].map(|seat| {
            let v = old.view(seat);
            same(&practice.view(seat), &v);
            assert_eq!(v[30], tick as f32);
            if tick % 15 == 0 {
                skirmish_ai::decide(&v, tick)
            } else {
                WAIT
            }
        });
        practice.step_pair(orders[0], orders[1]);
        old.step_pair(orders[0], orders[1]);
    }
}

#[test]
fn alternating_yards_and_retry_reset_the_actual_rival_opening() {
    use crate::{GAME, first_sweep, reset_skirmish, step_skirmish};
    let find = |style| (0..64).find(|&n| first_sweep::wide(n) == style).unwrap();
    let (outer, direct) = (find(true), find(false));
    for seed in [outer, direct, outer, 7] {
        let mut expected = World::skirmish(seed);
        reset_skirmish(seed);
        for tick in 0..375 {
            let left = if tick == 0 { (1800, 1200, 0) } else { WAIT };
            let right = if tick % 15 == 0 {
                first_sweep::decide(&expected.view(1), tick, seed == outer)
            } else {
                WAIT
            };
            expected.step_pair(left, right);
            step_skirmish(left.0, left.1, left.2);
            if tick == 0 || tick % 30 == 29 {
                GAME.with_borrow(|(actual, _)| {
                    for seat in 0..2 {
                        same(&expected.view(seat), &actual.view(seat));
                    }
                });
            }
        }
    }
}
