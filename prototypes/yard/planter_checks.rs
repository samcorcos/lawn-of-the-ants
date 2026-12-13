//! Planter contract exercised entirely through seat observations and public orders.
use crate::engine::{Cmd, WAIT, World};
use crate::rival;

const SECOND: usize = 30;
const NORTH: usize = 576;
const SOUTH: usize = 584;

fn step(w: &mut World, seat: usize, cmd: Cmd) {
    let mut orders = [WAIT; 2];
    orders[seat] = cmd;
    w.step_pair(orders[0], orders[1]);
}

fn scout(seat: usize, x: i32, y: i32) -> Cmd {
    if seat == 0 {
        (x, y, 0)
    } else {
        (3600 - x, 2400 - y, 0)
    }
}

fn site(seat: usize) -> usize {
    if seat == 0 { NORTH } else { SOUTH }
}

fn found(seat: usize) -> Cmd {
    (-1, -1, 34 + seat as u32)
}

fn same(a: &[f32], b: &[f32]) {
    assert_eq!(a.len(), b.len());
    if let Some(i) = a
        .iter()
        .zip(b)
        .position(|(a, b)| a.to_bits() != b.to_bits())
    {
        panic!("tick {} slot {i} differs: {} vs {}", a[30], a[i], b[i]);
    }
}

// The other colony should be able to afford the same order even after
// losing sight of the site. Otherwise its disabled button could mask a leak.
fn watch(tick: usize, eye: usize, view: &[f32]) -> Cmd {
    let mut cmd = match tick {
        0 => scout(eye, 850, 840),
        96 => scout(1 - eye, 1800, 840),
        390 => scout(eye, 600, 1200),
        _ => WAIT,
    };
    let kind = if tick < 2 { 0. } else { 2. };
    if let Some(i) = (40..296).step_by(16).find(|&i| {
        view[i + 4] == 1.
            && view[i + 10] == kind
            && view[i + 5] < 2.
            && (view[i] - view[27]).hypot(view[i + 1] - view[28]) < 730.
    }) {
        cmd.2 = 1 + ((i - 40) / 16) as u32;
    }
    cmd
}

// Sweep past the local fly, send one worker twice and recall the extra
// recruits. Do not stockpile sugar. Wait for the last affordable reserve.
fn opening(seed: u32, seat: usize) -> (World, Vec<[Cmd; 2]>) {
    let mut tape = Vec::new();
    let mut w = World::planter(seed);
    let r = site(seat);
    let start = w.view(seat);
    assert_eq!((start[20], start[552]), (5., 1.));
    assert_eq!(&start[NORTH..SOUTH + 8], &[0.; 16]);
    for tick in 0..45 * SECOND {
        let v = w.view(seat);
        if v[3] == v[560] + v[562] && v[4] == v[561] && v[r + 6] == 1. {
            assert_eq!(v[r], 1.);
            assert_eq!(v[25], 0.);
            return (w, tape);
        }
        let mut cmd = match tick {
            0 => scout(seat, 850, 840),
            96 => scout(seat, 1800, 840),
            _ => WAIT,
        };
        if let Some(food) = (40..296).step_by(16).find(|&i| {
            v[i + 4] == 1. && v[i + 10] == 2. && (v[i] - v[27]).hypot(v[i + 1] - v[28]) < 730.
        }) {
            let index = ((food - 40) / 16) as u32;
            if v[food + 5] == 0. && v[food + 6] == 0. && v[4] < v[561] {
                cmd.2 = 1 + index;
            } else if v[food + 5] > 0. && v[food + 6] > 0. {
                cmd.2 = 17 + index;
            }
        }
        let mut orders = [WAIT; 2];
        orders[seat] = cmd;
        orders[1 - seat] = watch(tick, 1 - seat, &w.view(1 - seat));
        tape.push(orders);
        w.step_pair(orders[0], orders[1]);
    }
    let v = w.view(seat);
    panic!(
        "missed reserve window for seed {seed}, seat {seat}, pantry {:?}, planter {:?}",
        &v[3..5],
        &v[r..r + 8]
    );
}

fn prepared(seed: u32, seat: usize) -> World {
    opening(seed, seat).0
}

#[test]
fn discovery_and_reserves_are_enforced_by_the_world() {
    for seat in 0..2 {
        let mut w = prepared(7, seat);
        let mut control = prepared(7, seat);
        assert_eq!(w.view(seat)[site(1 - seat)], 0.);
        // The same cost is affordable at the other, known site.
        step(&mut w, seat, found(1 - seat));
        step(&mut control, seat, WAIT);
        same(&w.view(seat), &control.view(seat));
        for _ in 0..5 * SECOND {
            step(&mut w, seat, WAIT);
            step(&mut control, seat, WAIT);
        }
        let v = w.view(seat);
        assert_eq!(v[3], v[560] + v[562] - 1.);
        assert_eq!(v[site(seat) + 6], 0.);
        step(&mut w, seat, found(seat));
        step(&mut control, seat, WAIT);
        same(&w.view(seat), &control.view(seat));
    }
}

#[test]
fn pooled_food_pays_once_and_clover_can_rescue_a_starving_home() {
    for seed in [3, 7, 9] {
        for seat in 0..2 {
            let mut idle = prepared(seed, seat);
            let mut rescued = prepared(seed, seat);
            let before = idle.view(seat);
            let clover = (40..296)
                .step_by(16)
                .find(|&i| {
                    before[i + 4] == 1.
                        && before[i + 10] == 0.
                        && before[i + 11] == 1.
                        && (before[i] - before[27]).hypot(before[i + 1] - before[28]) < 350.
                })
                .expect("home clover");
            step(&mut idle, seat, found(seat));
            step(&mut rescued, seat, found(seat));
            let paid = idle.view(seat);
            assert_eq!(&paid[3..5], &[paid[562], 0.]);
            assert_eq!(before[24] - paid[24], paid[563]);
            assert_eq!(paid[site(seat) + 6], 0.);
            for _ in 0..35 * SECOND {
                // Duplicate orders must not alter travel, reserves or assignments.
                step(&mut idle, seat, WAIT);
                step(&mut rescued, seat, found(seat));
                let v = idle.view(seat);
                same(&v, &rescued.view(seat));
                if v[3] == 0. {
                    break;
                }
            }
            let v = idle.view(seat);
            assert_eq!(v[3], 0.);
            assert_eq!(v[553], 3.);
            assert_eq!(v[site(seat) + 3], 1.);
            assert!(v[557] > paid[0] && v[2] == 0.);
            let send = (-1, -1, 1 + ((clover - 40) / 16) as u32);
            for t in 0..21 * SECOND {
                step(&mut idle, seat, WAIT);
                step(&mut rescued, seat, if t == 0 { send } else { WAIT });
                if t == 9 * SECOND {
                    assert!(rescued.view(seat)[25] > 0.);
                }
            }
            assert_eq!(idle.view(seat)[2], 3., "founding must not avert hunger");
            assert_eq!(rescued.view(seat)[2], 0.);
            assert!(rescued.view(seat)[3] > 0.);
        }
    }
}

#[test]
fn remembered_planter_stays_open_until_the_scout_sees_the_new_owner() {
    for seat in 0..2 {
        let mut expansion = prepared(7, seat);
        let mut home = prepared(7, seat);
        let eye = 1 - seat;
        let r = site(seat);
        let old = home.view(eye);
        assert_eq!((old[r], old[r + 3], old[r + 4]), (1., 0., 0.));
        assert_eq!(old[r + 6], 1.);
        assert_eq!(expansion.view(seat)[r + 6], 1.);
        for t in 0..19 * SECOND {
            step(
                &mut expansion,
                seat,
                if t == 0 { found(seat) } else { WAIT },
            );
            step(&mut home, seat, WAIT);
            let a = expansion.view(eye);
            let b = home.view(eye);
            same(&a, &b);
            let tick = a[30] as u32;
            if tick.is_multiple_of(15) {
                assert_eq!(rival::decide(&a, tick), rival::decide(&b, tick));
            }
        }
        assert_eq!(expansion.view(seat)[553], 3.);
        assert_eq!(&expansion.view(eye)[r..r + 8], &old[r..r + 8]);
        for t in 0..10 * SECOND {
            let cmd = if t == 0 { scout(seat, 1800, 840) } else { WAIT };
            step(&mut expansion, eye, cmd);
        }
        let now = expansion.view(eye);
        assert_eq!((now[r + 3], now[r + 4]), (2., 1.));
        assert!(now[r + 5] > old[r + 5]);
        assert_eq!(now[r + 6], 0.);
    }
}

#[test]
fn rotated_caravans_replay_through_a_forward_delivery() {
    for seed in [3, 7, 9] {
        let (mut left, mut tape) = opening(seed, 0);
        let mut right = prepared(seed, 1);
        let mut replay = World::planter(seed);
        for &[a, b] in &tape {
            replay.step_pair(a, b);
        }
        let mut delivery_ordered = false;
        for tick in 0..35 * SECOND {
            let a = left.view(0);
            let b = right.view(1);
            same(&a, &replay.view(0));
            same(&left.view(1), &replay.view(1));
            assert_eq!(&a[..18], &b[..18]);
            assert_eq!(a[553], b[553]);
            assert_eq!(a[555] + b[555], 3600.);
            assert_eq!(a[556] + b[556], 2400.);
            assert_eq!(&a[557..565], &b[557..565]);
            if a[558] > 0. {
                assert_eq!(a[558], a[25] + a[26] - a[561]);
                break;
            }
            let mut orders = [WAIT; 2];
            if tick == 0 {
                orders = [found(0), found(1)];
            } else if a[553] == 3. && !delivery_ordered {
                let i = (40..296)
                    .step_by(16)
                    .find(|&i| {
                        a[i + 4] == 1.
                            && a[i + 2] > 0.
                            && (a[i] - a[555]).hypot(a[i + 1] - a[556]) < 350.
                    })
                    .expect("discovered a nearby food source");
                let j = (40..296)
                    .step_by(16)
                    .find(|&j| {
                        b[j + 4] == 1. && a[i] + b[j] == 3600. && a[i + 1] + b[j + 1] == 2400.
                    })
                    .expect("rotated source");
                orders = [i, j].map(|slot| (-1, -1, 1 + ((slot - 40) / 16) as u32));
                delivery_ordered = true;
            }
            step(&mut left, 0, orders[0]);
            step(&mut right, 1, orders[1]);
            tape.push([orders[0], WAIT]);
            replay.step_pair(orders[0], WAIT);
        }
        assert!(left.view(0)[558] > 0.);
        let mut fresh = World::planter(seed);
        for [a, b] in tape {
            fresh.step_pair(a, b);
        }
        for seat in 0..2 {
            same(&left.view(seat), &fresh.view(seat));
        }
    }
}

#[test]
fn caravan_sighting_expires_instead_of_tracking_a_hidden_rival() {
    for seat in 0..2 {
        let mut w = prepared(7, seat);
        let eye = 1 - seat;
        let mut seen = false;
        for tick in 0..19 * SECOND {
            let mut orders = [WAIT; 2];
            if tick == 0 {
                orders[seat] = found(seat);
                orders[eye] = scout(seat, 1800, 840);
            } else if seen {
                orders[eye] = scout(eye, 600, 1200);
            }
            w.step_pair(orders[0], orders[1]);
            let v = w.view(eye);
            if v[565] == 2. {
                seen = true;
                assert_eq!(&v[566..568], &w.view(seat)[555..557]);
                assert_eq!(&v[569..571], &v[566..568]);
                assert_eq!(v[571], v[0]);
            }
        }
        assert!(seen);
        let v = w.view(eye);
        assert_eq!(w.view(seat)[553], 3.);
        assert_eq!(&v[565..569], &[0., -1., -1., 1.]);
        assert!(v[571] < v[0] && v[571] > 0.);
        assert_ne!(&v[569..571], &w.view(seat)[555..557]);
        for _ in 0..SECOND {
            step(&mut w, eye, WAIT);
        }
        assert_eq!(&w.view(eye)[569..572], &v[569..572]);
    }
}
