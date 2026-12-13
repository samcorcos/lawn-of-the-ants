// Append to the unmodified session crate root for testing (see transport.md).
// cat session.rs transport.rs | rustc -O --edition 2024 --test - -o target/transport
#[cfg(test)]
mod transport {
    use super::authority::{Order, Receipt, Reconnect, Reject, Seat, Session};
    use super::engine::{Cmd, WAIT, World};
    use Reject::*;
    use std::collections::BTreeMap;

    fn send(host: &mut Session, seat: &Seat, order: Order) -> Result<(), Reject> {
        let (x, y, action) = order.cmd;
        let mut bytes = [0u8; 17];
        bytes[..4].copy_from_slice(&order.sequence.to_le_bytes());
        bytes[4..8].copy_from_slice(&order.tick.to_le_bytes());
        bytes[8..12].copy_from_slice(&x.to_le_bytes());
        bytes[12..16].copy_from_slice(&y.to_le_bytes());
        bytes[16] = action.try_into().unwrap();
        host.submit(seat, &bytes)
    }

    fn order(sequence: u32, tick: u32, cmd: Cmd) -> Order {
        Order {
            sequence,
            tick,
            cmd,
        }
    }

    fn check_view(v: &[f32], now: u32, side: usize) {
        assert_eq!(v.len(), 6848);
        assert_eq!((v[30], v[21], v[22]), (now as f32, side as f32, 0.));
        assert!(v.iter().all(|x| x.is_finite()));
        let mut assigned = 0.;
        let mut stores = [0.; 2];
        for site in v[40..296].as_chunks::<16>().0 {
            if site[4] == 0. {
                assert_eq!(*site, [0.; 16]);
            } else {
                assert!(site[2] >= 0. && site[2] <= site[3]);
                assert!(site[9] <= v[0] && site[5] >= 0.);
                assigned += site[5];
                stores[usize::from(site[10] >= 2.)] += site[12];
            }
        }
        assert_eq!(stores, [v[25], v[26]]);
        assert_eq!(v[9], 7. + 2. * v[7]);
        assert_eq!(v[9], 1. + assigned + v[24] + f32::from(v[12] != 0.));
        let mut visible = 0.;
        for ant in v[424..552].as_chunks::<8>().0 {
            if ant[6] == 0. {
                assert_eq!(*ant, [0.; 8]);
            } else {
                assert_eq!(ant[4], -1.);
                visible += 1.;
            }
        }
        assert_eq!(visible, v[33]);
    }

    fn starter(v: &[f32]) -> u32 {
        1 + (0..16).find(|i| v[44 + 16 * i] == 1.).unwrap() as u32
    }

    // A pair of scripted players, each with its own list of discovered patches.
    // The send schedule depends on ticks, never on arrival or hidden world state.
    fn script(v: &[f32], home: u32, burst: u32, step: u32) -> Cmd {
        let seen: Vec<_> = (0..16).filter(|i| v[44 + 16 * i] > 0.).collect();
        let dst = seen[(burst as usize + 1) % seen.len()] as u32 + 1;
        match step {
            0 => (1800, 1200, 0),
            1 => (-1, -1, home),
            2 | 5 => (-1, -1, dst),
            3 => (-1, -1, dst + 16), // dropped on an impaired link
            4 => (-1, -1, home),     // late on an impaired link
            6 => (-1, -1, home + 16),
            _ => (-1, -1, 33),
        }
    }

    #[derive(Clone, Copy)]
    struct Delivery {
        seat: usize,
        input: Order,
        duplicate: bool,
    }

    // Fixed impairment table. Each burst has eight original packets per seat.
    // The direct run admits all except the known permanent and deadline losses.
    fn enqueue(
        queue: &mut BTreeMap<u32, Vec<Delivery>>,
        now: u32,
        seat: usize,
        step: u32,
        input: Order,
    ) {
        let mut arrive = |delay, duplicate| {
            queue.entry(now + delay).or_default().push(Delivery {
                seat,
                input,
                duplicate,
            })
        };
        match step {
            0 => arrive(5, false), // overtaken by 1
            1 => arrive(0, false),
            2 => arrive(6, false), // first transmission lost, retry exactly at cutoff
            3 => (),               // both attempts lost
            4 => arrive(7, false),
            5 => {
                arrive(1, false);
                arrive(8, true);
            } // confirmation lost, retry after commit
            6 => {
                arrive(0, false);
                arrive(2, true);
            } // duplicate before commit
            _ => arrive(3, false),
        }
    }

    fn burst_run(seed: u32, reverse: bool, impaired: [bool; 2]) {
        let (mut noisy, seats) = Session::new(seed);
        let (mut direct, control) = Session::new(seed);
        let mut oracle = World::new(seed);
        let routes = seats
            .each_ref()
            .map(|h| starter(&noisy.reconnect(h).unwrap().view));
        let mut queue = BTreeMap::new();
        let mut sent = Vec::new();
        let mut expected = BTreeMap::<u32, [Option<Order>; 2]>::new();
        let mut pending: [BTreeMap<u32, Order>; 2] = Default::default();
        let mut high = [None; 2];
        let mut counts = [0; 3];
        let mut contact = [false; 2];
        for now in 0..1080u32 {
            let step = now % 90;
            if step < 8 {
                for side in 0..2 {
                    let v = noisy.reconnect(&seats[side]).unwrap().view;
                    let cmd = script(&v, routes[side], now / 90, step);
                    let input = order(now, now + 6, cmd);
                    let due = !impaired[side] || !matches!(step, 3 | 4);
                    sent.push((side, input, due));
                    if due {
                        expected.entry(input.tick).or_default()[side] = Some(input);
                    }
                    if impaired[side] {
                        enqueue(&mut queue, now, side, step, input);
                    } else {
                        queue.entry(now).or_default().push(Delivery {
                            seat: side,
                            input,
                            duplicate: false,
                        });
                    }
                }
            }
            let mut arrivals = queue.remove(&now).unwrap_or_default();
            if reverse {
                arrivals.reverse();
            }
            for d in arrivals {
                let i = d.seat;
                let result = send(&mut noisy, &seats[i], d.input);
                if d.duplicate {
                    assert_eq!(result, Err(Duplicate));
                    counts[1] += 1;
                } else if d.input.tick < now {
                    assert_eq!(result, Err(Late));
                    counts[2] += 1;
                } else {
                    result.unwrap();
                    assert_eq!(pending[i].insert(d.input.tick, d.input), None);
                    high[i] = high[i].max(Some(d.input.sequence));
                    counts[0] += 1;
                }
            }
            let frame = expected.remove(&now).unwrap_or_default();
            for side in 0..2 {
                let r = noisy.reconnect(&seats[side]).unwrap();
                assert_eq!(
                    r.pending,
                    pending[side].values().copied().collect::<Vec<_>>()
                );
                assert_eq!(r.highest_sequence, high[side]);
                assert_eq!(pending[side].remove(&now), frame[side]);
                if let Some(input) = frame[side] {
                    send(&mut direct, &control[side], input).unwrap();
                }
            }
            let [a, b] = frame.map(|o| o.map_or(WAIT, |x| x.cmd));
            oracle.step_pair(a, b);
            noisy.advance().unwrap();
            direct.advance().unwrap();
            for side in 0..2 {
                let v = noisy.reconnect(&seats[side]).unwrap().view;
                check_view(&v, now + 1, side);
                assert_eq!(v, direct.reconnect(&control[side]).unwrap().view);
                assert_eq!(v, oracle.view(side));
                contact[side] |= v[33] > 0.;
            }
        }
        assert!(queue.is_empty() && expected.is_empty());
        let links = impaired.into_iter().filter(|&x| x).count();
        assert_eq!(counts, [192 - 24 * links, 24 * links, 12 * links]); // scheduled, duplicate, late
        // The public highest ID cannot prove receipt. Probe each exact
        // original after its deadline, checking accepted IDs and gaps.
        for (i, packet, accepted) in sent {
            let expected = if accepted {
                Receipt::Applied(packet)
            } else {
                Receipt::Absent
            };
            assert_eq!(noisy.receipt(&seats[i], packet.sequence), Ok(expected));
            assert_eq!(direct.receipt(&control[i], packet.sequence), Ok(expected));
            let a = send(&mut noisy, &seats[i], packet);
            let b = send(&mut direct, &control[i], packet);
            assert_eq!(a, b);
            assert_eq!(a, Err(if accepted { Duplicate } else { Late }));
        }
        assert_eq!(contact, [true; 2]);
        assert_eq!(direct.server_tape(), noisy.server_tape());
        let replay = noisy.server_tape().replay().unwrap();
        for side in 0..2 {
            let end = noisy.reconnect(&seats[side]).unwrap();
            assert!(end.pending.is_empty() && end.view[25] > 0.);
            assert_eq!(end, direct.reconnect(&control[side]).unwrap());
            assert_eq!(end.view, replay.view(side));
        }
    }

    #[test]
    fn reordered_bursts_match_loss_adjusted_direct_run() {
        for seed in [7, 43, 344, 1097] {
            for reverse in [false, true] {
                for impaired in [[true, true], [true, false], [false, true]] {
                    burst_run(seed, reverse, impaired);
                }
            }
        }
    }
    // Harness receiver only. At the same tick accepted orders can be added
    // before the host advances. Neither tick nor highest ID alone orders updates.
    fn receive(local: &mut Reconnect, incoming: Reconnect) -> bool {
        if incoming.view[21] != local.view[21]
            || incoming.view[30] < local.view[30]
            || (incoming.view[30] == local.view[30]
                && local.pending.iter().any(|p| !incoming.pending.contains(p)))
        {
            return false;
        }
        *local = incoming;
        true
    }

    #[test]
    fn reconnect_both_players_after_missed_updates_and_retry_old_ids() {
        let (mut live, seats) = Session::new(43);
        let (mut clean, other) = Session::new(43);
        let mut clients = seats.each_ref().map(|h| live.reconnect(h).unwrap());
        let mut delayed = Vec::new();
        let cmds = clients.each_ref().map(|c| (-1, -1, starter(&c.view)));
        for i in [1, 0] {
            let later = order(12, 6, cmds[i]);
            let earlier = order(10, 2, cmds[i]);
            send(&mut live, &seats[i], later).unwrap();
            let stale = live.reconnect(&seats[i]).unwrap();
            // ID 10 was lost. Retry with its original tick despite high ID 12.
            assert_eq!(stale.highest_sequence, Some(12));
            assert!(!stale.pending.contains(&earlier));
            assert_eq!(live.receipt(&seats[i], 10), Ok(Receipt::Absent));
            send(&mut live, &seats[i], earlier).unwrap();
            assert_eq!(live.receipt(&seats[i], 10), Ok(Receipt::Admitted(earlier)));
            let fresh = live.reconnect(&seats[i]).unwrap();
            assert_eq!(fresh.pending, [earlier, later]);
            assert_eq!(fresh.highest_sequence, stale.highest_sequence);
            assert!(receive(&mut clients[i], fresh));
            assert!(!receive(&mut clients[i], stale));
            delayed.push(live.reconnect(&seats[i]).unwrap());
            send(&mut clean, &other[i], earlier).unwrap();
            send(&mut clean, &other[i], later).unwrap();
        }
        // Both clients stop receiving all snapshots. The authority keeps
        // committing, including worker departures, pickups and first delivery.
        for now in 1..=390 {
            live.advance().unwrap();
            clean.advance().unwrap();
            for (i, resume) in [300, 390].into_iter().enumerate() {
                if now != resume {
                    continue;
                }
                assert_eq!(clients[i].view[30], 0.);
                let own = live.reconnect(&seats[i]).unwrap();
                assert_eq!(own, clean.reconnect(&other[i]).unwrap());
                assert!(own.view[25] > 0. && own.pending.is_empty());
                assert!(receive(&mut clients[i], own));
                assert!(!receive(
                    &mut clients[i],
                    live.reconnect(&seats[1 - i]).unwrap()
                ));
                assert!(!receive(&mut clients[i], delayed.pop().unwrap()));
                check_view(&clients[i].view, now, i);
                // Lost acknowledgement vs lost command. Never reschedule as a new edit.
                assert_eq!(
                    live.receipt(&seats[i], 10),
                    Ok(Receipt::Applied(order(10, 2, cmds[i])))
                );
                assert_eq!(live.receipt(&seats[i], 11), Ok(Receipt::Absent));
                assert_eq!(
                    send(&mut live, &seats[i], order(10, 2, cmds[i])),
                    Err(Duplicate)
                );
                assert_eq!(send(&mut live, &seats[i], order(11, 4, cmds[i])), Err(Late));
                assert_eq!(clients[i], live.reconnect(&seats[i]).unwrap());
                let next = order(13, now + 1, (-1, -1, cmds[i].2 + 16));
                send(&mut live, &seats[i], next).unwrap();
                send(&mut clean, &other[i], next).unwrap();
            }
        }
        for _ in 0..2 {
            live.advance().unwrap();
            clean.advance().unwrap();
        }
        assert_eq!(live.server_tape(), clean.server_tape());
        for i in 0..2 {
            assert_eq!(
                live.reconnect(&seats[i]).unwrap(),
                clean.reconnect(&other[i]).unwrap()
            );
        }
    }

    #[test]
    fn opponent_orders_and_deliveries_stay_private_until_sighting() {
        for i in 0..2 {
            let (mut active, seats) = Session::new(344);
            let (mut idle, control) = Session::new(344);
            let enemy = &seats[1 - i];
            let food = starter(&active.reconnect(enemy).unwrap().view);
            let own = active.reconnect(&seats[i]).unwrap();
            let harvest = order(1, 6, (-1, -1, food));
            send(&mut active, enemy, harvest).unwrap();
            let mut sighting = None;
            for tick in 0..900 {
                if tick == 300 {
                    assert!(active.reconnect(enemy).unwrap().view[25] > 0.);
                    let approach = order(2, 306, (own.view[27] as i32, own.view[28] as i32, 0));
                    send(&mut active, enemy, approach).unwrap();
                    assert_eq!(send(&mut active, enemy, approach), Err(Duplicate));
                }
                let view = active.reconnect(&seats[i]).unwrap();
                for id in [1, 2] {
                    assert_eq!(active.receipt(&seats[i], id), Ok(Receipt::Absent));
                }
                check_view(&view.view, tick, i);
                assert!(view.pending.is_empty() && view.highest_sequence.is_none());
                if view.view[33] > 0. {
                    sighting = Some(tick);
                    break;
                }
                assert_eq!(view, idle.reconnect(&control[i]).unwrap());
                active.advance().unwrap();
                idle.advance().unwrap();
            }
            assert!(sighting.is_some_and(|t| t > 306));
        }
    }

    #[test]
    fn watermark_cannot_confirm_a_missing_sequence_after_commit() {
        // A recall on an empty crew is a valid command with no visible effect.
        // The same snapshot can therefore describe two different histories.
        let (mut a, sa) = Session::new(7);
        let (mut b, sb) = Session::new(7);
        let cmd = (-1, -1, starter(&a.reconnect(&sa[0]).unwrap().view) + 16);
        let first = order(8, 0, cmd);
        let second = order(9, 1, cmd);
        send(&mut a, &sa[0], second).unwrap();
        send(&mut b, &sb[0], second).unwrap();
        send(&mut a, &sa[0], first).unwrap();
        for _ in 0..2 {
            a.advance().unwrap();
            b.advance().unwrap();
        }
        assert_eq!(a.reconnect(&sa[0]).unwrap(), b.reconnect(&sb[0]).unwrap());
        assert_ne!(a.server_tape(), b.server_tape());
        assert_eq!(a.receipt(&sa[0], 8), Ok(Receipt::Applied(first)));
        assert_eq!(b.receipt(&sb[0], 8), Ok(Receipt::Absent));
        assert_eq!(send(&mut a, &sa[0], first), Err(Duplicate));
        assert_eq!(send(&mut b, &sb[0], first), Err(Late));
    }

    #[test]
    fn competing_edits_are_first_arrival_wins() {
        let (mut a, sa) = Session::new(7);
        let (mut b, sb) = Session::new(7);
        let move_a = order(1, 0, (900, 500, 0));
        let move_b = order(2, 0, (200, 1800, 0));
        send(&mut a, &sa[0], move_a).unwrap();
        send(&mut b, &sb[0], move_b).unwrap();
        assert_eq!(send(&mut a, &sa[0], move_b), Err(Occupied));
        assert_eq!(send(&mut b, &sb[0], move_a), Err(Occupied));
        // Colliding ID with a changed payload looks exactly like a retry.
        assert_eq!(
            send(&mut a, &sa[0], order(1, 0, move_b.cmd)),
            Err(Duplicate)
        );
        assert_eq!(a.receipt(&sa[0], 1), Ok(Receipt::Admitted(move_a)));
        assert_eq!(a.receipt(&sa[0], 2), Ok(Receipt::Absent));
        a.advance().unwrap();
        b.advance().unwrap();
        assert_eq!(a.receipt(&sa[0], 1), Ok(Receipt::Applied(move_a)));
        assert_ne!(a.server_tape(), b.server_tape());
        assert_ne!(
            a.reconnect(&sa[0]).unwrap().view,
            b.reconnect(&sb[0]).unwrap().view
        );
    }

    #[test]
    fn closing_cancels_future_slots_without_mutating_the_tape() {
        let (mut live, seats) = Session::new(7);
        let (mut quiet, other) = Session::new(7);
        for now in 0..7200 {
            let v = live.reconnect(&seats[0]).unwrap().view;
            if v[11] < 0.04 {
                let last = order(42, now + 6, (900, 800, 0));
                let closing = order(41, now, (600, 1200, 0));
                send(&mut live, &seats[0], last).unwrap();
                send(&mut live, &seats[0], closing).unwrap();
                send(&mut quiet, &other[0], closing).unwrap();
                assert_eq!(live.reconnect(&seats[0]).unwrap().pending, [closing, last]);
                assert_eq!(live.receipt(&seats[0], 42), Ok(Receipt::Admitted(last)));
                live.advance().unwrap();
                quiet.advance().unwrap();
                let end = live.reconnect(&seats[0]).unwrap();
                assert!(end.view[2] > 0. && end.pending.is_empty());
                assert_eq!(end.highest_sequence, Some(42));
                assert_eq!(live.receipt(&seats[0], 42), Ok(Receipt::Canceled(last)));
                assert_eq!(live.receipt(&seats[0], 41), Ok(Receipt::Applied(closing)));
                assert_eq!(live.receipt(&seats[1], 42), Ok(Receipt::Absent));
                assert_eq!(quiet.receipt(&other[0], 42), Ok(Receipt::Absent));
                assert_eq!(send(&mut live, &seats[0], last), Err(Closed));
                assert_eq!(live.advance(), Err(Closed));
                assert_eq!(live.server_tape(), quiet.server_tape());
                assert_eq!(live.server_tape().replay().unwrap().view(0), end.view);
                return;
            }
            live.advance().unwrap();
            quiet.advance().unwrap();
        }
        panic!("expected starvation");
    }
}
