//! Regression tests for the isolated 30 Hz fork. All times refer to the state
//! after that tick's movement, deposits, upkeep, care and dispatch.
use crate::world::*;

const ARMS: [Arm; 4] = [Arm::Crew, Arm::Waypoint, Arm::Grouped, Arm::Escort];
const NONE: [Option<Order>; 2] = [None, None];

fn send(count: usize, route: Route) -> Option<Order> {
    Some(Order { count, route })
}

fn advance(world: &mut World, until: u32) {
    while world.tick < until {
        assert!(!world.done(), "unexpected stop at {}", world.tick);
        world.step(NONE);
    }
    assert_eq!(world.tick, until);
}

#[test]
fn home_wave_charges_upkeep_then_reserves_exactly_one_nurse() {
    for (start, nurse_tick) in [(Start::A, 111), (Start::B, 111), (Start::Low, 132)] {
        let mut world = World::new(start, Arm::Waypoint, 0, 0, true);
        let initial = if start == Start::Low { 5 } else { 14 };
        assert_eq!(world.stock, [24, 24, 24, 16]);
        let s = &world.sides[0];
        assert_eq!((s.sugar, s.protein, s.adults, s.debt), (initial, 6, 7, 0));
        assert!(
            s.ants
                .iter()
                .all(|a| a.state == State::Approach && a.cargo == 0)
        );

        // Six unloaded, already outbound haulers. The scout cannot nurse.
        advance(&mut world, 6);
        assert_eq!(
            world.sides[0]
                .ants
                .iter()
                .filter(|a| a.state == State::Out)
                .count(),
            3
        );
        for (tick, stock) in [(35, 24), (36, 22), (56, 22), (57, 20), (77, 20), (78, 18)] {
            advance(&mut world, tick);
            assert_eq!(world.stock[0], stock, "clover queue at {tick}");
        }
        advance(&mut world, 85);
        assert_eq!((world.sides[0].sugar, world.sides[0].debt), (initial, 595));
        advance(&mut world, 86);
        assert_eq!(
            (world.sides[0].sugar, world.sides[0].debt),
            (initial - 1, 2)
        );
        for tick in [110, 111, 131, 132, 152, 153] {
            advance(&mut world, tick);
            let s = &world.sides[0];
            let deliveries = [111, 132, 153].into_iter().filter(|t| *t <= tick).count() as u32;
            let reserved = u32::from(tick >= nurse_tick);
            assert_eq!(s.first_delivery, if deliveries == 0 { 0 } else { 111 });
            assert_eq!(s.delivered, deliveries * 2);
            assert_eq!(s.sugar, initial - 1 + deliveries * 2 - 8 * reserved);
            assert_eq!(s.protein, 6 - 6 * reserved);
            assert_eq!(
                s.nursing,
                if reserved == 1 {
                    nurse_tick + 360 - tick
                } else {
                    0
                }
            );
            assert_eq!(
                s.ants.iter().filter(|a| a.state == State::Nursing).count(),
                reserved as usize
            );
            assert_eq!(s.orders, 0);
        }
        let nurse = world.sides[0]
            .ants
            .iter()
            .position(|a| a.state == State::Nursing)
            .unwrap();
        advance(&mut world, nurse_tick + 359);
        assert_eq!(world.sides[0].ants[nurse].state, State::Nursing);
        assert_eq!((world.sides[0].brood, world.sides[0].adults), (0, 7));
        advance(&mut world, nurse_tick + 360);
        let s = &world.sides[0];
        assert_eq!((s.brood, s.nursing, s.adults), (nurse_tick + 360, 0, 9));
        assert_ne!(s.ants[nurse].state, State::Nursing);
        advance(&mut world, 900);
        assert!(world.done());
        assert_eq!(
            (
                world.sides[0].brood,
                world.sides[0].protein,
                world.sides[0].adults
            ),
            (nurse_tick + 360, 0, 9)
        );
        world.check();
    }
}

#[test]
fn crack_checks_simultaneous_arrivals_and_clears_turned_orders() {
    for (count, turnbacks, expected) in [(2, true, 2), (3, true, 0), (2, false, 0)] {
        let mut world = World::new(Start::A, Arm::Waypoint, 0, 0, turnbacks);
        world.step([send(count, Route::Crack), None]);
        advance(&mut world, 5);
        assert_eq!(world.sides[0].turns, 0);
        advance(&mut world, 6);
        let s = &world.sides[0];
        assert_eq!(s.turns, expected);
        let through = s
            .ants
            .iter()
            .filter(|a| a.state == State::Out && a.route == Route::Crack)
            .count();
        assert_eq!(through, count - expected as usize);
        if expected > 0 {
            // The first two lose to four, the third still heads to clover.
            // No second tactical order. The rejected order may never retry.
            while !world.done() {
                let s = &world.sides[0];
                assert_eq!((s.turns, s.orders), (2, 1));
                assert!(
                    s.ants
                        .iter()
                        .all(|a| a.route != Route::Crack && a.pending != Some(Route::Crack))
                );
                world.step(NONE);
            }
            assert_eq!(world.sides[0].first_delivery, 111);
        }
    }
}

#[test]
fn a_loaded_trip_cannot_be_recalled_and_recovery_has_a_budget() {
    let mut world = World::new(Start::B, Arm::Waypoint, 0, 0, false);
    world.step([send(3, Route::Crack), None]);
    advance(&mut world, 59);
    let mut control = world.clone();
    world.step([send(6, Route::Rim), None]);
    control.step(NONE);
    assert_eq!(world, control, "cooldown must reject the order atomically");
    advance(&mut world, 96);
    let id = world.sides[0]
        .ants
        .iter()
        .position(|a| a.cargo == 3)
        .expect("first crack pickup");
    world.step([send(6, Route::Rim), None]);
    assert_eq!(world.sides[0].orders, 2);
    while world.tick < 216 {
        let a = &world.sides[0].ants[id];
        assert_eq!((a.route, a.cargo), (Route::Crack, 3));
        world.step(NONE);
    }
    assert_eq!(world.sides[0].ants[id].cargo, 0);
    let mut control = world.clone();
    world.step([send(3, Route::Crack), None]);
    control.step(NONE);
    assert_eq!(world, control, "a third order must have no side effects");
}

fn choose_route(view: &View) -> Option<Order> {
    if view.red[1] >= 4 {
        send(3, Route::Rim)
    } else if view.red[2] >= 3 {
        send(3, Route::Crack)
    } else {
        None
    }
}

#[test]
fn fog_hides_stocks_and_orders_but_reports_the_turn_at_the_fork() {
    for own in 0..2 {
        let mut a = World::new(Start::A, Arm::Waypoint, own, 0, true);
        let b = World::new(Start::B, Arm::Waypoint, own, 0, true);
        assert_eq!(a.view(own).red, [0, 4, 0]);
        assert_eq!(b.view(own).red, [0, 1, 3]);
        assert_eq!(choose_route(&a.view(own)), send(3, Route::Rim));
        assert_eq!(choose_route(&b.view(own)), send(3, Route::Crack));

        let mut altered = a.clone();
        // Move six units between two distant sources. Change only the rival's
        // still-unseen plans for the second wave, never the visible column.
        altered.stock[2] -= 6;
        altered.stock[3] += 6;
        for ant in &mut altered.sides[1 - own].ants {
            if ant.state == State::Approach {
                ant.pending = Some(Route::Rim);
            }
        }
        assert_ne!(a.sides[1 - own], altered.sides[1 - own]);
        for tick in 0..36 {
            let v = a.view(own);
            let other = altered.view(own);
            assert_eq!(v, other, "private data leaked at {tick}");
            assert_eq!(choose_route(&v), choose_route(&other));
            a.step(NONE);
            altered.step(NONE);
        }
        assert_ne!(a.view(own).red, altered.view(own).red);
        assert_eq!(altered.view(own).red[2], 2);
    }
}

#[test]
fn empty_patch_requires_local_contact_then_a_physical_return() {
    // Synthetic empty rim, retaining all 88 units by moving its stock to
    // the other clover patch. The first two workers must go all the way before discovering it.
    let mut world = World::new(Start::A, Arm::Waypoint, 0, 0, false);
    world.stock[1] += world.stock[3];
    world.stock[3] = 0;
    world.step([send(2, Route::Rim), None]);
    advance(&mut world, 110);
    let ids: Vec<_> = world.sides[0]
        .ants
        .iter()
        .filter(|a| a.state == State::Out && a.route == Route::Rim)
        .map(|a| a.id)
        .collect();
    assert_eq!(ids.len(), 2);
    for (tick, state, left) in [
        (110, State::Out, 1),
        (111, State::Back, 105),
        (215, State::Back, 1),
        (216, State::Out, 30),
    ] {
        advance(&mut world, tick);
        for &id in &ids {
            let a = &world.sides[0].ants[id];
            assert_eq!(
                (a.state, a.left, a.cargo),
                (state, left, 0),
                "worker {id} at tick {tick}"
            );
            if tick == 216 {
                assert_eq!(a.route, Route::Clover);
            }
        }
    }
}

#[test]
fn escort_charges_scout_wait_and_travel_without_creating_a_pickup_bonus() {
    let mut grouped = World::new(Start::A, Arm::Grouped, 0, 0, true);
    let mut escort = World::new(Start::A, Arm::Escort, 0, 0, true);
    let order = [send(6, Route::Rim), None];
    grouped.step(order);
    escort.step(order);
    while !escort.done() {
        assert_eq!(grouped.stock, escort.stock);
        let (g, e) = (&grouped.sides[0], &escort.sides[0]);
        assert_eq!(g.ants, e.ants);
        assert_eq!(g.busy, 0);
        assert_eq!(
            (g.delivered, g.brood, g.sugar),
            (e.delivered, e.brood, e.sugar)
        );
        match escort.tick {
            6..=35 => assert_eq!(
                e.ants.iter().filter(|a| a.state == State::Waiting).count(),
                3
            ),
            36 => assert!(
                e.ants
                    .iter()
                    .all(|a| a.state == State::Out && a.left == 105)
            ),
            140 => assert_eq!(escort.stock[3], 16),
            141 => assert_eq!(escort.stock[3], 14),
            _ => {}
        }
        grouped.step(NONE);
        escort.step(NONE);
    }
    assert_eq!(escort.sides[0].busy, 141);
    assert_eq!(escort.outcome(0), grouped.outcome(0));
}

#[test]
fn empty_ticks_are_consecutive_and_a_return_at_the_boundary_saves_the_colony() {
    // Artificial starvation boundary. No home deliveries unless the clover
    // worker below is allowed to unload. These manually set stocks and sugar
    // are deliberately outside the initial economic ledger.
    let mut world = World::new(Start::Low, Arm::Crew, 0, 0, true);
    world.stock[0] = 0;
    world.sides[0].sugar = 0;
    advance(&mut world, 359);
    assert_eq!(world.sides[0].starved, 0);
    let mut saved = world.clone();
    let carrier = &mut saved.sides[0].ants[0];
    carrier.state = State::Return;
    carrier.left = 1;
    carrier.route = Route::Clover;
    carrier.cargo = 2;
    saved.step(NONE);
    assert_eq!(saved.sides[0].starved, 0);
    assert_eq!(saved.sides[0].sugar, 2);
    world.step(NONE);
    assert_eq!(world.sides[0].starved, 360);
}

#[test]
fn reload_loaded_trip_and_swap_seats_without_changing_the_ledger() {
    for arm in ARMS {
        for start in [Start::A, Start::B, Start::Low] {
            for priority in 0..2 {
                let mut world = World::new(start, arm, 0, priority, true);
                let mut mirror = World::new(start, arm, 1, 1 - priority, true);
                let mut restored = None;
                let mut upkeep = [0u32; 2];
                let mut paid = [0u32; 2];
                let mut departure = [None; 2];
                let initial = [world.sides[0].sugar, world.sides[1].sugar];
                while !world.done() {
                    let cmd = match world.tick {
                        0 => [send(3, Route::Rim), None],
                        60 => [send(2, Route::Crack), send(2, Route::Rim)],
                        _ => NONE,
                    };
                    let before = world.clone();
                    world.step(cmd);
                    mirror.step([cmd[1], cmd[0]]);
                    world.check();
                    if world.tick == 90 {
                        assert!(world.sides[0].ants.iter().any(|a| a.cargo == 2));
                        restored = Some(World::load(&world.save()));
                    } else if let Some(copy) = &mut restored {
                        copy.step(cmd);
                    }
                    if let Some(copy) = &restored {
                        assert_eq!(copy, &world);
                    }
                    let mut accounted: u32 = world.stock.iter().sum();
                    for seat in 0..2 {
                        let prev = &before.sides[seat];
                        let s = &world.sides[seat];
                        assert_eq!(s, &mirror.sides[1 - seat]);
                        assert_eq!(world.stock[seat], mirror.stock[1 - seat]);
                        let mut departing = 0;
                        for (id, ant) in s.ants.iter().enumerate() {
                            assert_eq!(ant.id, id);
                            if ant.cargo > 0 {
                                assert!(matches!(ant.state, State::Back | State::Return));
                                let cap = if ant.route == Route::Crack { 3 } else { 2 };
                                assert!(ant.cargo <= cap);
                            }
                            accounted += ant.cargo;
                            if ant.state == State::Approach
                                && prev.ants[id].state != State::Approach
                            {
                                departing += 1;
                            }
                        }
                        if departing > 0 {
                            assert_eq!(departing, 1);
                            if let Some(prior) = departure[seat] {
                                assert!(world.tick >= prior + 14);
                            }
                            departure[seat] = Some(world.tick);
                        }
                        accounted += s.delivered;
                        // Deposits fund upkeep first. A tick with an empty pantry
                        // still advances the hunger clock but cannot spend sugar.
                        if upkeep[seat] % 600 + prev.adults >= 600
                            && (prev.sugar > 0 || s.delivered > prev.delivered)
                        {
                            paid[seat] += 1;
                        }
                        upkeep[seat] += prev.adults;
                        let reserved = u32::from(s.nursing != 0 || s.brood != 0);
                        assert_eq!(s.protein + 6 * reserved, 6);
                        assert_eq!(s.adults, 7 + 2 * u32::from(s.brood != 0));
                        assert_eq!(s.debt, upkeep[seat] % 600);
                        assert_eq!(
                            s.sugar + 8 * reserved + paid[seat],
                            initial[seat] + s.delivered
                        );
                    }
                    assert_eq!(accounted, 88);
                    assert_eq!(world.stock[2..], mirror.stock[2..]);
                }
                assert_eq!(world.tick, 900);
                assert_eq!(world.outcome(0), mirror.outcome(1));
                assert_eq!(world.outcome(0), -world.outcome(1));
            }
        }
    }
}

#[test]
fn a_late_challenge_costs_every_tick_already_walked() {
    for tick in [12, 21] {
        let mut world = World::new(Start::A, Arm::Waypoint, 0, 0, true);
        // Delay the four rivals to reach the fork six or fifteen ticks
        // after our pair enters. Contact ends at fifteen.
        for a in &mut world.sides[1].ants[..4] {
            a.state = State::Approach;
            a.left = tick;
        }
        world.step([send(2, Route::Crack), None]);
        advance(&mut world, tick);
        assert_eq!(world.view(1).red[1], if tick == 12 { 2 } else { 0 });
        if tick == 12 {
            assert_eq!(world.sides[0].turns, 2);
            advance(&mut world, 17);
            let a = world.sides[0].ants[0];
            assert_eq!((a.state, a.left), (State::Back, 1));
            advance(&mut world, 18);
            let a = world.sides[0].ants[0];
            assert_eq!((a.state, a.route, a.left), (State::Out, Route::Clover, 30));
        } else {
            assert_eq!(world.sides[0].turns, 0);
        }
        world.check();
    }
}

#[test]
fn nurse_reservation_releases_the_remaining_group_immediately() {
    for arm in [Arm::Grouped, Arm::Escort] {
        let mut world = World::new(Start::A, arm, 0, 0, false);
        // Order selects the only approaching worker and a loaded return.
        // The latter reaches home at tick 4 and is reserved before dispatch.
        let ants = &mut world.sides[0].ants;
        ants[0].left = 1;
        ants[1].state = State::Return;
        ants[1].left = 4;
        ants[1].cargo = 2;
        world.stock[0] -= 2;
        for ant in &mut ants[2..] {
            ant.state = State::Out;
            ant.left = 30;
        }
        world.step([send(2, Route::Rim), None]);
        advance(&mut world, 3);
        assert_eq!(world.sides[0].ants[0].state, State::Waiting);
        world.step(NONE);
        let [leader, nurse, ..] = world.sides[0].ants;
        assert_eq!(
            (leader.state, leader.route, leader.left),
            (State::Out, Route::Rim, 105)
        );
        assert_eq!(
            (nurse.state, nurse.pending, nurse.cargo),
            (State::Nursing, None, 0)
        );
        assert_eq!(world.sides[0].nursing, 360);
        world.check();
    }
}

#[test]
fn equal_arrivals_respect_seed_then_fifo() {
    for priority in 0..2 {
        let mut world = World::new(Start::A, Arm::Waypoint, 0, priority, false);
        world.step([send(6, Route::Rim), send(2, Route::Rim)]);
        // Own early wave queues at 111. A simultaneous second wave arrives
        // at 141 from both seats. Nobody can jump ahead of the third early
        // worker (153), then the chosen priority decides the next load.
        advance(&mut world, 153);
        assert_eq!(world.stock[3], 10);
        assert_eq!(world.sides[0].ants[2].cargo, 2);
        assert_eq!(world.sides[1].ants[4].cargo, 0);
        advance(&mut world, 174);
        assert_eq!(world.stock[3], 8);
        assert_eq!(
            world.sides[0].ants[3].cargo,
            if priority == 0 { 2 } else { 0 }
        );
        assert_eq!(
            world.sides[1].ants[4].cargo,
            if priority == 1 { 2 } else { 0 }
        );
        world.check();
    }
}

#[test]
fn crew_replaces_assignments_at_home_without_interrupting_the_clover_wave() {
    let mut world = World::new(Start::A, Arm::Crew, 0, 0, true);
    world.step([send(6, Route::Crack), None]);
    advance(&mut world, 60);
    assert!(
        world.sides[0]
            .ants
            .iter()
            .all(|a| a.route == Route::Clover && a.pending == Some(Route::Crack))
    );
    world.step([send(6, Route::Rim), None]);
    assert_eq!(world.sides[0].orders, 2);
    advance(&mut world, 111);
    let nurse = world.sides[0].ants[0];
    assert_eq!((nurse.state, nurse.pending), (State::Nursing, None));
    advance(&mut world, 132);
    let leaving = world.sides[0].ants[1];
    assert_eq!(world.sides[0].delivered, 4);
    assert_eq!(
        (leaving.state, leaving.route, leaving.left),
        (State::Approach, Route::Rim, 45)
    );
    advance(&mut world, 177);
    let diverted = world.sides[0].ants[1];
    assert_eq!(
        (diverted.state, diverted.route, diverted.left),
        (State::Out, Route::Rim, 105)
    );
    world.check();
}

// This is a negative control on the original fixture. If a new ruleset
// breaks this exploit, retain the current setup for comparison.
#[test]
fn fixed_split_wins_even_if_passage_contention_is_removed() {
    use crate::{Case, Plan, STARTS, run};
    for arm in [Arm::Waypoint, Arm::Grouped] {
        for contact in [false, true] {
            let mut counted = 0;
            for start in STARTS {
                for counter in [false, true] {
                    for seat in 0..2 {
                        for tie in 0..2 {
                            let c = Case {
                                arm,
                                start,
                                seat,
                                tie,
                                contact,
                                counter,
                                plan: Plan::Split(Route::Crack, 3, false),
                            };
                            let r = run(c);
                            assert_eq!((r.first, r.change, r.orders), (Some(0), Some(60), 2));
                            assert!(
                                r.brood > 0 && r.red_brood > 0 && r.margin > 0,
                                "{c:?}: {r:?}"
                            );
                            assert_eq!(r.outcome, 1, "{c:?}");
                            counted += 1;
                        }
                    }
                }
            }
            assert_eq!(counted, 24);
        }
    }
}
