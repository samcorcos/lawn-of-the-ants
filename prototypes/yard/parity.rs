//! Paired counterfactuals. Only the test harness can mutate hidden state.
//! Compare the entire public observation, including reserved and fog cells.
use super::*;
use crate::rival;

fn same_observation_and_action(a: &World, b: &World, seat: usize) -> Cmd {
    let (left, right) = (a.view(seat), b.view(seat));
    assert_eq!(a.tick, b.tick);
    assert_eq!(left.len(), right.len());
    if let Some(i) = left
        .iter()
        .zip(&right)
        .position(|(x, y)| x.to_bits() != y.to_bits())
    {
        panic!(
            "seat {seat} tick {} slot {i} differs before contact: {} vs {}",
            a.tick, left[i], right[i]
        );
    }
    let order = rival::decide(&left, a.tick);
    assert_eq!(order, rival::decide(&right, b.tick));
    order
}

#[test]
fn hidden_depletion_and_enemy_orders_cannot_change_a_scouting_decision() {
    for seat in 0..2 {
        for seed in [7, 43, 91] {
            let mut idle = World::new(seed);
            let mut active = World::new(seed);
            // Only unvisited, non-renewing patches differ. Keep the clover
            // intact so the other colony can really dispatch a worker.
            for (i, site) in active.sites.iter().enumerate() {
                if site.kind != 0 {
                    assert!(!active.sides[seat].seen[i]);
                    active.stock[i] = 0;
                }
            }
            active.observe();
            let enemy = 1 - seat;
            let clover = active.sides[enemy]
                .seen
                .iter()
                .position(|&yes| yes)
                .unwrap();
            let site = active.sites[clover];
            let mut ordered = false;
            let mut moved = false;
            // Advance on the policy's own command, never a hidden site coordinate.
            // Stop at the first genuine food discovery, not after a fixed delay.
            loop {
                assert!(idle.tick < 900, "the probe must reach a changed patch");
                let observer = &idle.sides[seat];
                if let Some(i) = observer
                    .seen
                    .iter()
                    .enumerate()
                    .position(|(i, seen)| *seen && idle.sites[i].kind != 0)
                {
                    let stock = 42 + 16 * i;
                    assert!(idle.view(seat)[stock] > 0.);
                    assert_eq!(active.view(seat)[stock], 0.);
                    assert!(ordered && moved);
                    break;
                }
                let order = same_observation_and_action(&idle, &active, seat);
                ordered |= order != WAIT;
                let opp = &active.sides[enemy];
                moved |= opp.ants[0].state != 0 && opp.away()[clover] > 0;
                assert!(opp.ants[..opp.n].iter().all(|ant| {
                    let (x, y) = pixels(ant.pos);
                    !observer.fog.visible(x, y)
                }));
                let mut cmds = [WAIT; 2];
                cmds[seat] = order;
                idle.step_pair(cmds[0], cmds[1]);
                if active.tick == 0 {
                    cmds[enemy] = (site.x, site.y, 1 + clover as u32);
                }
                active.step_pair(cmds[0], cmds[1]);
            }
        }
    }
}

#[test]
fn a_visible_worker_does_not_disclose_hidden_siblings_or_its_destination() {
    let mut few = World::new(7);
    let mut many = World::new(7);
    // A matching silhouette near our clover in each world. Its internal ID,
    // private goal, route and the number of unseen siblings all differ.
    let i = few.sides[0].seen.iter().position(|&yes| yes).unwrap();
    for (w, n, route) in [(&mut few, 7, 2), (&mut many, 9, 3)] {
        let enemy = &mut w.sides[1];
        enemy.n = n;
        let ant = &mut enemy.ants[n - 1];
        ant.pos = site_point(&w.sites[i]);
        ant.goal = site_point(&w.sites[route]);
        ant.route = route;
        ant.state = 1;
        ant.facing = Point(1, 0);
        w.observe();
    }
    same_observation_and_action(&few, &many, 0);
    let v = few.view(0);
    assert_eq!(v[33], 1.);
    assert_eq!(v[40 + 16 * i + 13], 1.);
    assert_eq!(v[432 + 4], -1.);
    assert_eq!(v[432 + 6], 1.);
    assert!(v[440..552].iter().all(|&x| x == 0.));
}

#[test]
fn approaching_scout_appears_only_on_crossing_the_sight_boundary() {
    let mut still = World::new(43);
    let mut moving = World::new(43);
    for tick in 0..540 {
        let (x, y) = pixels(moving.sides[0].ants[0].pos);
        if moving.sides[1].fog.visible(x, y) {
            let v = moving.view(1);
            assert!(tick > HZ);
            assert_eq!(still.view(1)[33], 0.);
            assert_eq!(v[33], 1.);
            assert_eq!(&v[424..426], &[x as f32, y as f32]);
            assert_eq!(v[428], -1.);
            return;
        }
        same_observation_and_action(&still, &moving, 1);
        // Keep the observer home to isolate the effect of the enemy's path.
        still.step_pair(WAIT, WAIT);
        let order = if tick == 0 { (3000, 1200, 0) } else { WAIT };
        moving.step_pair(order, WAIT);
    }
    panic!("enemy scout failed to reach the observation boundary");
}
