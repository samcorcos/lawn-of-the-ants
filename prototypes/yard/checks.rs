//! Black-box observation tests. Only the test harness may compare opposing views.
//! No layout, seed-derived locations or private World fields enter a controller.
use crate::engine::{Cmd, WAIT, World};
use crate::rival;

fn starter(v: &[f32]) -> usize {
    let mut known = (40..296).step_by(16).filter(|&r| v[r + 4] == 1.);
    let r = known.next().expect("starter clover");
    assert_eq!(known.next(), None);
    assert_eq!(v[r + 10], 0.);
    assert_eq!(v[r + 11], 1.);
    r
}
fn assign(r: usize) -> Cmd {
    (-1, -1, 1 + ((r - 40) / 16) as u32)
}
fn cell(x: i32, y: i32) -> usize {
    704 + (y as usize * 2 / 75) * 96 + x as usize * 2 / 75
}
fn same_view(a: &[f32], b: &[f32], tick: u32) {
    assert_eq!(a.len(), 6848);
    assert_eq!(b.len(), 6848);
    if let Some(i) = a
        .iter()
        .zip(b)
        .position(|(x, y)| x.to_bits() != y.to_bits())
    {
        panic!(
            "first different slot at tick {tick}, [{i}] {} vs {}",
            a[i], b[i]
        );
    }
}

#[test]
fn opening_hides_unknown_sites_seed_and_rivals() {
    for seed in [1, 23, 951] {
        let w = World::new(seed);
        for seat in 0..2 {
            let v = w.view(seat);
            assert_eq!(v.len(), 6848);
            assert_eq!(&v[20..23], &[4., seat as f32, 0.]);
            assert_eq!(&v[31..34], &[-1., -1., 0.]);
            let known = starter(&v);
            for r in (40..296).step_by(16).filter(|&r| r != known) {
                assert_eq!(v[r..r + 16], [0.; 16]);
            }
            assert!(v[424..704].iter().all(|&x| x == 0.));
            let explored = v[704..].iter().filter(|&&x| x != 0.).count();
            assert!((v[29] - explored as f32 / 6144.).abs() < 0.00001);
        }
    }
}

#[test]
fn invisible_opponent_can_harvest_without_leaking_activity() {
    for player in 0..2 {
        let mut quiet = World::new(43);
        let mut busy = World::new(43);
        let rival = 1 - player;
        let r = starter(&busy.view(rival));
        for t in 0..300 {
            let mut cmds = [WAIT; 2];
            if t < 3 {
                cmds[rival] = assign(r);
            }
            quiet.step_pair(WAIT, WAIT);
            busy.step_pair(cmds[0], cmds[1]);
            same_view(&quiet.view(player), &busy.view(player), t);
        }
        assert!(
            busy.view(rival)[25] > quiet.view(rival)[25],
            "need actual hidden harvest"
        );
    }
}

#[test]
fn unknown_site_does_not_snap_or_accept_assignments() {
    let mut w = World::new(19);
    let other = w.view(1);
    let r = starter(&other);
    let (x, y) = (other[r] as i32 + 25, other[r + 1] as i32);
    let v = w.view(0);
    assert_eq!(v[r + 4], 0.);
    let mut control = World::new(19);
    w.step_pair(assign(r), WAIT);
    control.step_pair(WAIT, WAIT);
    same_view(&w.view(0), &control.view(0), 1);
    w.step_pair((x, y, 0), WAIT);
    let scout = w.view(0);
    assert_eq!(&scout[18..20], &[x as f32, y as f32]);
    assert_eq!(scout[300], -1.);
}

#[test]
fn last_seen_food_and_nest_persist_but_rival_workers_disappear() {
    let mut w = World::new(31);
    let other = w.view(1);
    let r = starter(&other);
    let (x, y) = (other[r] as i32, other[r + 1] as i32);
    // Blind move toward the opposing nest. Neither side has any assigned workers.
    w.step_pair((3000, 1200, 0), WAIT);
    for _ in 0..650 {
        let v = w.view(0);
        if v[r + 11] == 1. && v[33] > 0. && v[31] >= 0. {
            break;
        }
        w.step_pair(WAIT, WAIT);
    }
    let seen = w.view(0);
    assert_eq!(seen[r + 11], 1.);
    assert_eq!(&seen[31..33], &[3000., 1200.]);
    assert!(seen[33] > 0.);
    let mut count = 0;
    for ant in seen[424..552].as_chunks::<8>().0 {
        if ant[6] == 1. {
            assert_eq!(ant[4], -1.);
            count += 1;
        } else {
            assert_eq!(ant, &[0.; 8]);
        }
    }
    assert_eq!(seen[33], count as f32);
    w.step_pair((600, 1200, 0), WAIT);
    for _ in 0..650 {
        let v = w.view(0);
        if v[r + 11] == 0. && v[33] == 0. && v[296] < 1200. {
            break;
        }
        w.step_pair(WAIT, WAIT);
    }
    let stale = w.view(0);
    assert_eq!(stale[cell(x, y)], 1.);
    assert_eq!(stale[r + 4], 1.);
    assert_eq!(stale[r + 11], 0.);
    assert!(stale[29] >= seen[29]);
    assert_eq!(&stale[31..33], &[3000., 1200.]);
    let mut stock_changed = false;
    for t in 0..240 {
        w.step_pair(WAIT, if t < 4 { assign(r) } else { WAIT });
        let v = w.view(0);
        assert_eq!(
            &v[r..r + 16],
            &stale[r..r + 16],
            "remembered patch changed at {t}"
        );
        assert_eq!(v[33], 0.);
        assert!(v[424..552].iter().all(|&x| x == 0.));
        stock_changed |= w.view(1)[r + 2] != stale[r + 2];
    }
    assert!(stock_changed, "rival must actually change remembered stock");
}

#[test]
fn mirrored_public_orders_have_the_same_home_economy() {
    for seed in [3, 17, 921] {
        let mut w = World::new(seed);
        let a = starter(&w.view(0));
        let b = starter(&w.view(1));
        for t in 0..420 {
            let orders = |r| if t < 3 { assign(r) } else { WAIT };
            w.step_pair(orders(a), orders(b));
            if t % 10 != 0 {
                continue;
            }
            let (l, r) = (w.view(0), w.view(1));
            assert_eq!(&l[..18], &r[..18], "seed {seed} tick {t}");
            assert_eq!(&l[23..27], &r[23..27]);
            assert_eq!(&l[a + 2..a + 16], &r[b + 2..b + 16]);
        }
        assert!(w.view(0)[25] > 0.);
    }
}

#[test]
fn hosted_opponent_equals_replay_from_public_observations() {
    let mut hosted = World::new(401);
    let mut paired = World::new(401);
    let first = assign(starter(&paired.view(0)));
    for tick in 0..600 {
        let left = match tick {
            0..=2 => first,
            8 => (1800, 1200, 0),
            240 => (2800, 1100, 0),
            _ => WAIT,
        };
        let right = if tick % 15 == 0 {
            rival::decide(&paired.view(1), tick)
        } else {
            WAIT
        };
        paired.step_pair(left, right);
        hosted.step(left.0, left.1, left.2);
        if tick % 15 == 0 || tick == 599 {
            for seat in 0..2 {
                same_view(&paired.view(seat), &hosted.view(seat), tick);
            }
        }
    }
    assert_eq!(hosted.view(1)[30], 600.);
}

#[test]
fn equal_dispatch_demand_does_not_depend_on_shuffled_site_ids() {
    for seed in 0..16 {
        let mut w = World::new(seed);
        let (a, b) = (starter(&w.view(0)), starter(&w.view(1)));
        // Put both scouts near the shared front so they know another route.
        w.step_pair((1740, 1200, 0), (1860, 1200, 0));
        for _ in 1..224 {
            w.step_pair(WAIT, WAIT);
        }
        let (l, r) = (w.view(0), w.view(1));
        let c = (40..296)
            .step_by(16)
            .find(|&i| l[i + 4] == 1. && l[i] > 1600. && l[i] < 2000.)
            .expect("central foraging patch");
        let d = (40..296)
            .step_by(16)
            .find(|&j| r[j + 4] == 1. && r[j] + l[c] == 3600. && r[j + 1] + l[c + 1] == 2400.)
            .expect("mirrored patch");
        // Six orders between departures create an equal three-vs-three priority.
        for t in 0..14 {
            let (left, right) = match t {
                0..=2 => (assign(a), assign(b)),
                3..=5 => (assign(c), assign(d)),
                _ => (WAIT, WAIT),
            };
            w.step_pair(left, right);
        }
        let (l, r) = (w.view(0), w.view(1));
        assert_eq!(l[a + 6] + l[c + 6], 1.);
        assert_eq!(
            l[a + 6],
            r[b + 6],
            "first destination differs for seed {seed}"
        );
    }
}

#[test]
fn visible_carriers_do_not_publish_their_route() {
    let mut w = World::new(23);
    let site = starter(&w.view(1));
    w.step_pair((3000, 1200, 0), WAIT);
    for _ in 1..540 {
        w.step_pair(WAIT, WAIT);
    }
    let mut carriers = 0;
    for t in 0..240 {
        w.step_pair(WAIT, if t < 3 { assign(site) } else { WAIT });
        let (left, right) = (w.view(0), w.view(1));
        for (enemy, own) in left[424..552]
            .as_chunks::<8>()
            .0
            .iter()
            .zip(right[296..424].as_chunks::<8>().0)
        {
            if own[6] == 1. && left[cell(own[0] as i32, own[1] as i32)] == 2. {
                assert_eq!(enemy[6], 1.);
                assert_eq!(enemy[4], -1.);
                if own[3] > 0. {
                    carriers += 1;
                    assert_eq!(enemy[3], own[3]);
                    assert_eq!(own[4], ((site - 40) / 16) as f32);
                }
            } else {
                assert_eq!(enemy, &[0.; 8]);
            }
        }
    }
    assert!(carriers > 0);
}
