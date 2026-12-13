use super::*;
const WAIT: [Cmd; 2] = [Cmd::Wait; 2];

#[test]
fn enemy_secrets_do_not_reveal_a_hatch_or_a_pending_deployment() {
    let mut w = World::new(2, 560, false, true);
    let v = w.view(0, Mask::Live);
    assert_eq!(v.enemy, [None; 7]);
    w.nursery.ticks[1] = [360, 249, 1];
    w.nursery.nurse[1] = [0, 3, 1];
    w.nursery.paid[1] = [true; 3];
    w.sides[1].redirect(0b11, Order::Site(1));
    w.observe();
    assert_eq!(v, w.view(0, Mask::Live));
    w.sides[1].ants[1].pos = w.sides[0].home;
    w.observe();
    assert_eq!(v, w.view(0, Mask::Live)); // still a nurse
    w.nursery.nurse[1][2] = 0;
    w.observe();
    assert!(w.view(0, Mask::NoScout).enemy[1].is_some());
    assert_eq!(v, w.view(0, Mask::Blind));
}

#[test]
fn report_coverage_uses_the_contact_cell_separately_from_the_site() {
    let mut w = World::new(3, 560, false, true);
    w.sides[0].ants[1].pos = precise((1800, 1200));
    w.sides[0].ants[1].trip = Trip::Seek(2);
    w.sides[1].ants[3].pos = precise((1990, 1200));
    w.observe();
    assert_eq!(w.first_passive[0][1], Some(0));
    assert_eq!(w.contact_sources[0][3], 0);
    w.sides[1].ants[3].pos = precise((1870, 1200));
    w.tick = 1;
    w.observe();
    assert_eq!(w.first_passive_contact[0][3], Some(1));
    assert_eq!(w.contact_sources[0][3], 4);
    assert!(w.view(0, Mask::NoScout).enemy[1].is_some());
    assert_eq!(w.view(0, Mask::Blind).enemy, [None; 7]);
}

#[test]
fn only_the_exact_shelter_bypasses_snap_and_an_empty_return_is_still_busy() {
    let mut w = World::new(1, 760, false, true);
    let s = &mut w.sides[0];
    let p = (1800, 440);
    s.patches[0] = Some(Patch {
        pos: (1800, 398),
        stock: 2,
        kind: 2,
        last: 0,
    });
    s.issue(Cmd::Scout(p), 760);
    assert!(matches!(s.ants[0].trip,Trip::Scout(q) if q==precise(p)));
    s.issue(Cmd::Scout((1801, 440)), 760);
    assert!(matches!(s.ants[0].trip, Trip::Seek(0)));
    s.ants[0].trip = Trip::Deliver(0, 0);
    s.issue(Cmd::Scout(p), 760);
    assert!(matches!(s.ants[0].trip, Trip::Deliver(0, 0)));
    let v = w.view(0, Mask::Live);
    assert!(v.scout_returning && v.scout_busy && !v.scout_loaded);
}

#[test]
fn shared_slot_travel_and_separate_payment_are_observable() {
    let mut w = World::new(3, 560, false, true);
    let pass = [Cmd::Deploy(3, 1), Cmd::Wait];
    w.step(pass); // unknown site
    assert_eq!(w.sides[0].labor.orders, [Order::Food; 6]);
    w.sides[0].charted[1] = true;
    w.sides[0].food[1] = 6;
    while w.tick < 60 {
        w.step(pass);
    }
    assert_eq!(w.sides[0].labor.orders, [Order::Food; 6]);
    w.step(pass);
    assert_eq!(w.sides[0].labor.orders[..2], [Order::Site(1); 2]);
    let mut arrived = 0;
    while w.tick < 600 && !w.nursery.paid[0][1] {
        if w.view(0, Mask::Live).residents[1] == 3 && arrived == 0 {
            arrived = w.tick;
        }
        w.step([Cmd::Start(1), Cmd::Wait]);
    }
    assert!(arrived > 400);
    assert_eq!(w.tick, arrived.next_multiple_of(60) + 1);
    assert_eq!(w.nursery.ticks[0][1], 1);
    assert_eq!(w.sides[0].food[1], 0);
    for _ in 0..359 {
        w.step(WAIT);
    }
    assert_eq!(w.nursery.points(0), 1);
    assert_eq!(w.nursery.nurse[0], [0; 3]);
}
#[test]
fn idle_world_starves_symmetrically_and_stops() {
    let mut w = World::new(0, 360, true, true);
    while w.step(WAIT).is_none() {
        assert!(w.tick < 9000);
    }
    assert_eq!(w.tick, (24_u32 * 900).div_ceil(7) + 599);
    let t = w.tick;
    assert_eq!(w.step([Cmd::Scout((20, 20)); 2]), Some(0));
    assert_eq!(w.tick, t);
}

#[test]
fn only_live_observers_reveal_the_other_entrance_for_either_seat() {
    for seat in 0..2 {
        let mut w = World::new(5, 360, false, true);
        let other = w.sides[1 - seat].home;
        let nest = Some(pixel(other));
        assert_eq!(w.visible_enemy_nest(seat, Mask::Live), None);
        w.sides[seat].ants[0].pos = other;
        assert_eq!(w.visible_enemy_nest(seat, Mask::Live), nest);
        assert_eq!(w.visible_enemy_nest(seat, Mask::NoScout), None);
        w.sides[seat].ants[1].pos = other;
        w.sides[seat].ants[1].trip = Trip::Deliver(0, 2);
        assert_eq!(w.visible_enemy_nest(seat, Mask::NoScout), nest);
        assert_eq!(w.visible_enemy_nest(seat, Mask::Blind), None);
        w.sides[seat].ants[0].pos = w.sides[seat].home;
        w.nursery.nurse[seat][0] = 1;
        assert_eq!(w.visible_enemy_nest(seat, Mask::Live), None);
    }
}
