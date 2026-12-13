//! Integration fixtures. Exercise reservation, delivery and sight together.
use super::*;

fn step(w: &mut World, left: Cmd) {
    assert_eq!(w.step([left, Cmd::Wait]), None);
    for side in &w.sides {
        let reserved = side
            .labor
            .orders
            .iter()
            .filter(|o| matches!(o, Order::Site(_)))
            .count();
        let assigned: usize = side.targets.iter().map(|&n| usize::from(n)).sum();
        assert_eq!(assigned + reserved + side.labor.free(&side.targets), 6);
    }
}

fn until(w: &mut World, end: u32) {
    assert!(end < 2000);
    while w.tick < end {
        step(w, Cmd::Wait);
    }
}

#[test]
fn a_returning_load_survives_repeated_orders_and_departs_after_delivery() {
    // Use an actual visible central cache. No worker, food or sight injection.
    for mirror in [false, true] {
        let mut w = World::new(7, 360, mirror, true);
        step(&mut w, Cmd::Scout((1800, 1200)));
        until(&mut w, 300);
        let view = w.view(0, Mask::Live);
        assert_eq!(view.charted, [true; 3]);
        let r = view
            .patches
            .iter()
            .position(|p| p.is_some_and(|p| p.pos.1 == 1200 && (p.pos.0 - 1800).abs() < 200))
            .unwrap();
        let patch = view.patches[r].unwrap();
        let food_slot = patch.kind as usize / 2;
        let mut pantry = view.food;
        step(&mut w, Cmd::Add(r));
        while !w.sides[0].ants[1].loaded() || !w.tick.is_multiple_of(60) {
            assert!(w.tick < 900);
            step(&mut w, Cmd::Wait);
        }
        assert_eq!(w.supplies[r].stock, patch.stock - 4);
        assert_eq!(w.sides[0].targets[r], 1);
        // Relocate, cancel and re-deploy while the same worker is still carrying.
        for (order, free) in [
            (Cmd::Deploy(1, 0), 5),
            (Cmd::Deploy(1, 1), 5),
            (Cmd::Return(1), 6),
            (Cmd::Deploy(1, 2), 5),
        ] {
            let t = w.tick;
            assert!(t.is_multiple_of(60));
            let old = w.sides[0].ants[1].pos;
            step(&mut w, order);
            let s = &w.sides[0];
            assert!(matches!(s.ants[1].trip,Trip::Deliver(i,4) if i==r));
            assert!(dist(s.ants[1].pos, s.home) < dist(old, s.home));
            assert_eq!(s.targets, [0; 16]);
            assert_eq!(s.labor.free(&s.targets), free);
            assert_eq!(s.present(w.sites), [0; 3]);
            until(&mut w, t + 60);
        }
        while w.sides[0].ants[1].loaded() {
            assert!(w.tick < 1400);
            step(&mut w, Cmd::Wait);
        }
        let s = &w.sides[0];
        assert_eq!(s.ants[1].pos, s.home);
        assert!(matches!(s.ants[1].trip, Trip::Rest));
        assert_eq!(s.labor.orders[0], Order::Site(2));
        assert_eq!(s.targets[r], 2);
        assert_eq!(s.labor.free(&s.targets), 3);
        assert_eq!(w.supplies[r].stock, patch.stock - 4);
        pantry[0] = 24 - 7 * w.tick / 900;
        pantry[food_slot] += 4;
        assert_eq!(s.food, pantry);
        step(&mut w, Cmd::Wait);
        let s = &w.sides[0];
        assert!(dist(s.ants[1].pos, s.home) > 0);
        assert!(dist(s.ants[1].pos, w.sites[2]) < dist(s.home, w.sites[2]));
        while w.sides[0].present(w.sites)[2] == 0 {
            assert!(w.tick < 1800);
            step(&mut w, Cmd::Wait);
        }
        assert_eq!(w.sides[0].present(w.sites), [0, 0, 1]);
        pantry[0] = 24 - 7 * w.tick / 900;
        assert_eq!(w.sides[0].food, pantry);
    }
}

#[test]
fn two_first_returns_recruit_once_and_cannot_steal_reserved_workers() {
    // Synthetic last stride of simultaneous same-route returns. All recruits
    // must obey the remaining capacity after reservations made on this tick.
    for (mask, recruits) in [(3, 2), (31, 1), (63, 0)] {
        let mut w = World::new(7, 560, false, true);
        let side = &mut w.sides[0];
        let r = side
            .patches
            .iter()
            .position(|p| p.is_some_and(|p| p.kind == 0))
            .unwrap();
        side.charted[1] = true;
        side.targets[r] = 2;
        for a in &mut side.ants[1..=2] {
            a.pos.0 += SCALE;
            a.trip = Trip::Deliver(r, 2);
        }
        step(&mut w, Cmd::Deploy(mask, 1));
        let side = &w.sides[0];
        assert_eq!(side.food, [28, 0]);
        assert!(side.delivered[r]);
        assert_eq!(side.targets[r], recruits);
        assert_eq!(
            side.labor
                .orders
                .iter()
                .filter(|&&o| o == Order::Site(1))
                .count(),
            mask.count_ones() as usize
        );
        until(&mut w, 60);
        assert_eq!(w.sides[0].food, [28, 0]);
        assert_eq!(w.sides[0].targets[r], recruits);
    }
}

#[test]
fn a_recalled_carrier_with_no_slot_reclaims_only_one_largest_assignment() {
    let mut w = World::new(7, 560, false, true);
    let side = &mut w.sides[0];
    side.charted = [true; 3];
    // Only ID 1 still owns a target on route 0. ID 2 has been recalled
    // from it and that capacity has already been committed elsewhere.
    side.targets[..3].copy_from_slice(&[1, 3, 2]);
    for a in &mut side.ants[1..=2] {
        a.pos.0 += 600 * SCALE;
        a.trip = Trip::Deliver(0, 2);
    }
    for (cmd, targets) in [
        (Cmd::Deploy(2, 0), [1, 2, 2]),
        (Cmd::Deploy(2, 1), [1, 2, 2]),
        (Cmd::Return(2), [1, 2, 2]),
    ] {
        let t = w.tick;
        step(&mut w, cmd);
        assert_eq!(w.sides[0].targets[..3], targets);
        assert!(w.sides[0].ants[2].loaded());
        until(&mut w, t + 60);
    }
    assert_eq!(w.sides[0].labor.orders[1], Order::Food);
    assert!(!w.sides[0].ants[2].loaded());
}

#[test]
fn nurse_has_no_sight_or_enemy_slot_until_release() {
    let mut w = World::new(7, 560, false, true);
    // The other scout sees the chamber. Our home and scout do not.
    let center = w.sites[1];
    w.sides[1].ants[0].pos = center;
    let s = &mut w.sides[0];
    s.charted[1] = true;
    s.food = [24, 6];
    s.redirect(3, Order::Site(1));
    for a in &mut s.ants[1..=2] {
        a.pos = center;
    }
    w.observe();
    let enemies = |w: &World, mask| w.view(1, mask).enemy.into_iter().flatten().count();
    assert_eq!(enemies(&w, Mask::Live), 2);
    assert_eq!(w.coverage[0][1], 4 | 8);
    step(&mut w, Cmd::Start(1));
    assert_eq!(w.sides[0].food, [16, 0]);
    assert_eq!(w.coverage[0][1], 8);
    assert_eq!(w.view(0, Mask::Live).nurse, [0, 1, 0]);
    assert_eq!(enemies(&w, Mask::Live), 1);
    assert_eq!(enemies(&w, Mask::NoScout), 0);
    assert_eq!(enemies(&w, Mask::Blind), 0);
    until(&mut w, 60);
    step(&mut w, Cmd::Return(1));
    assert_eq!(w.nursery.ticks[0][1], 60);
    assert_eq!(w.nursery.nurse[0][1], 0);
    assert_eq!(enemies(&w, Mask::Live), 2);
    until(&mut w, 120);
    assert_eq!(w.coverage[0][1], 8);
    step(&mut w, Cmd::Deploy(1, 1));
    // The tick of re-entry counts. No new payment or start is needed.
    until(&mut w, 179);
    assert_eq!(w.nursery.ticks[0][1], 60);
    step(&mut w, Cmd::Wait);
    assert_eq!(w.nursery.ticks[0][1], 61);
    until(&mut w, 478);
    assert_eq!(w.nursery.ticks[0][1], 359);
    assert_eq!(w.coverage[0][1], 8);
    step(&mut w, Cmd::Wait);
    assert_eq!(w.nursery.points(0), 1);
    assert_eq!(w.coverage[0][1], 4 | 8);
    assert_eq!(enemies(&w, Mask::Live), 2);
    assert_eq!(w.sides[0].food, [16 - 7 * w.tick / 900, 0]);
}

#[test]
fn a_delivery_cannot_fund_a_same_tick_start_or_an_off_cadence_retry() {
    let mut w = World::new(7, 560, false, true);
    let s = &mut w.sides[0];
    s.charted[1] = true;
    s.redirect(3, Order::Site(1));
    s.ants[1].pos = w.sites[1];
    s.ants[2].pos = w.sites[1];
    s.food = [8, 4];
    let r = w.supplies.iter().position(|p| p.kind == 2).unwrap();
    s.ants[3].trip = Trip::Deliver(r, 2);
    s.ants[3].pos.0 += SCALE;
    // Pre-existing food route. It does not trigger first-delivery recruitment.
    s.delivered[r] = true;
    step(&mut w, Cmd::Start(1));
    assert_eq!(w.sides[0].food, [8, 6]);
    assert!(!w.nursery.paid[0][1]);
    step(&mut w, Cmd::Start(1));
    assert!(!w.nursery.paid[0][1]);
    until(&mut w, 60);
    step(&mut w, Cmd::Start(1));
    assert_eq!(w.sides[0].food, [0, 0]);
    assert_eq!(w.nursery.ticks[0][1], 1);
    assert_eq!(w.sides[0].hungry, 1);
}

#[test]
fn an_empty_worker_redirects_before_a_pickup_and_must_walk_back_before_dispatch() {
    let mut w = World::new(7, 560, false, true);
    let s = &mut w.sides[0];
    let r = s
        .patches
        .iter()
        .position(|p| p.is_some_and(|p| p.kind == 0))
        .unwrap();
    let stock = w.supplies[r].stock;
    s.charted[1] = true;
    s.targets[r] = 1;
    let goal = precise(location(w.supplies[r]));
    s.ants[1] = Ant {
        pos: goal,
        trip: Trip::Seek(r),
    };
    step(&mut w, Cmd::Deploy(63, 1));
    assert_eq!(w.supplies[r].stock, stock);
    assert!(matches!(w.sides[0].ants[1].trip, Trip::Rest));
    assert_ne!(w.sides[0].ants[1].pos, goal);
    assert_eq!(w.sides[0].labor.free(&w.sides[0].targets), 0);
    until(&mut w, 420);
    assert_eq!(w.sides[0].present(w.sites), [0, 63, 0]);
    step(&mut w, Cmd::Return(1));
    assert_eq!(w.sides[0].labor.free(&w.sides[0].targets), 1);
    until(&mut w, 480);
    step(&mut w, Cmd::Add(r));
    assert_eq!(w.sides[0].targets[r], 1);
    while w.sides[0].labor.orders[0] == Order::Returning {
        assert!(w.tick < 900);
        assert!(matches!(w.sides[0].ants[1].trip, Trip::Rest));
        step(&mut w, Cmd::Wait);
    }
    assert_eq!(w.sides[0].ants[1].pos, w.sides[0].home);
    assert_eq!(w.sides[0].labor.orders[0], Order::Food);
    let next_dispatch = w.tick + 14 - w.tick % 14;
    until(&mut w, next_dispatch);
    assert!(matches!(w.sides[0].ants[1].trip,Trip::Seek(i) if i==r));
    assert_eq!(w.sides[0].present(w.sites), [0, 62, 0]);
}
