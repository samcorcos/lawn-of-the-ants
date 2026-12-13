//! Local, single-threaded Yard authority. Run with
//! `rustc --edition 2024 --test session.rs -o /tmp/yard-session && /tmp/yard-session`.
//! The harness stands in for a trusted caller that already authenticated both
//! players. No sockets, accounts, prediction, durable log or client-side World.
//! Acknowledgement means scheduled, not guaranteed to succeed under game rules:
//! e.g. the pantry may empty, or the match may end before the requested tick.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;

mod authority {
    use super::engine::{Cmd, WAIT, World};
    use std::collections::BTreeMap;
    use std::rc::Rc;

    const LEAD: u32 = 6; // 200 ms at 30 Hz. The host alone closes each tick.
    const RULES: &str = "yard-session-v1";

    // Opaque, match-bound handles never travel on the wire. Only the trusted
    // caller holds them and selects one from its authenticated connection.
    pub struct Seat(Rc<()>);

    #[derive(Debug, PartialEq, Eq)]
    pub enum Reject {
        WrongSession,
        Closed,
        Malformed,
        Duplicate,
        Late,
        TooEarly,
        Occupied,
        UnknownSite,
        WrongRules,
    }

    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    pub struct Order {
        pub sequence: u32,
        pub tick: u32,
        pub cmd: Cmd,
    }

    /// Private result for a sequence on the authenticated seat. Compare the
    /// returned order with the original intent, including tick and payload.
    /// Applied means the frame ran, even if game rules made the action a no-op.
    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    pub enum Receipt {
        Absent,
        Admitted(Order),
        Applied(Order),
        Canceled(Order),
    }

    impl Order {
        // Exactly 17 bytes: LE sequence, tick, signed x, signed y, action byte.
        // No seat, client-reported vision, seed or state patch can be provided.
        fn decode(bytes: &[u8]) -> Result<Self, Reject> {
            let bytes: &[u8; 17] = bytes.try_into().map_err(|_| Reject::Malformed)?;
            let word = |at| bytes[at..at + 4].try_into().unwrap();
            let x = i32::from_le_bytes(word(8));
            let y = i32::from_le_bytes(word(12));
            let action = u32::from(bytes[16]);
            let walk = (0..=3600).contains(&x) && (0..=2400).contains(&y);
            if action > 33 || (!walk && ((x, y) != (-1, -1) || action == 0)) {
                return Err(Reject::Malformed);
            }
            Ok(Self {
                sequence: u32::from_le_bytes(word(0)),
                tick: u32::from_le_bytes(word(4)),
                cmd: (x, y, action),
            })
        }
    }

    #[derive(Debug, PartialEq)]
    pub struct Reconnect {
        pub view: Vec<f32>,
        pub pending: Vec<Order>,
        pub highest_sequence: Option<u32>,
    }

    // Server-only ledger. Index by committed tick, then seat, never arrival.
    // Missing inputs are explicit waits. Never send this or its seed to a seat.
    type Frame = [Option<Order>; 2];
    #[derive(PartialEq, Eq, Debug)]
    pub struct Tape {
        rules: &'static str,
        seed: u32,
        frames: Vec<Frame>,
    }

    fn apply(world: &mut World, frame: Frame) {
        let [left, right] = frame.map(|order| order.map_or(WAIT, |o| o.cmd));
        world.step_pair(left, right);
    }

    impl Tape {
        // Trusted in-memory replay, not a parser for imported archives.
        pub fn replay(&self) -> Result<World, Reject> {
            if self.rules != RULES {
                return Err(Reject::WrongRules);
            }
            let mut world = World::new(self.seed);
            for &frame in &self.frames {
                apply(&mut world, frame);
            }
            Ok(world)
        }
    }

    pub struct Session {
        seats: [Rc<()>; 2],
        world: World,
        views: [Vec<f32>; 2],
        pending: BTreeMap<u32, Frame>,
        // One entry per admitted seat/tick including at most LEAD future ticks.
        // Keep the original intent even if the match closes before it runs.
        accepted: [BTreeMap<u32, Order>; 2],
        tape: Tape,
    }

    impl Session {
        pub fn new(seed: u32) -> (Self, [Seat; 2]) {
            let world = World::new(seed);
            let seats = [Rc::new(()), Rc::new(())];
            let handles = seats.each_ref().map(|id| Seat(Rc::clone(id)));
            let host = Self {
                seats,
                views: [world.view(0), world.view(1)],
                world,
                pending: BTreeMap::new(),
                accepted: Default::default(),
                tape: Tape {
                    rules: RULES,
                    seed,
                    frames: Vec::new(),
                },
            };
            (host, handles)
        }

        fn index(&self, handle: &Seat) -> Result<usize, Reject> {
            self.seats
                .iter()
                .position(|id| Rc::ptr_eq(id, &handle.0))
                .ok_or(Reject::WrongSession)
        }

        pub fn reconnect(&self, handle: &Seat) -> Result<Reconnect, Reject> {
            let i = self.index(handle)?;
            Ok(Reconnect {
                view: self.views[i].clone(),
                pending: self.pending.values().filter_map(|frame| frame[i]).collect(),
                highest_sequence: self.accepted[i].keys().next_back().copied(),
            })
        }

        pub fn receipt(&self, handle: &Seat, sequence: u32) -> Result<Receipt, Reject> {
            let i = self.index(handle)?;
            let Some(&order) = self.accepted[i].get(&sequence) else {
                return Ok(Receipt::Absent);
            };
            // The final frame counts as applied. Only later ticks are canceled.
            Ok(if (order.tick as usize) < self.tape.frames.len() {
                Receipt::Applied(order)
            } else if self.views[i][2] != 0. {
                Receipt::Canceled(order)
            } else {
                Receipt::Admitted(order)
            })
        }

        pub fn submit(&mut self, handle: &Seat, bytes: &[u8]) -> Result<(), Reject> {
            let i = self.index(handle)?;
            let v = &self.views[i];
            if v[2] != 0. {
                return Err(Reject::Closed);
            }
            let order = Order::decode(bytes)?;
            let now = self.tape.frames.len() as u32;
            if self.accepted[i].contains_key(&order.sequence) {
                return Err(Reject::Duplicate);
            }
            if order.tick < now {
                return Err(Reject::Late);
            }
            if order.tick > now + LEAD {
                return Err(Reject::TooEarly);
            }
            // Exploration by coordinates is allowed. Both assignment and recall
            // need an already discovered trail. Never inspect hidden live stock.
            let action = order.cmd.2;
            if (1..=32).contains(&action) && v[44 + 16 * ((action - 1) % 16) as usize] == 0. {
                return Err(Reject::UnknownSite);
            }
            let slot = &mut self.pending.entry(order.tick).or_default()[i];
            if slot.is_some() {
                return Err(Reject::Occupied);
            }
            self.accepted[i].insert(order.sequence, order);
            *slot = Some(order);
            Ok(())
        }

        pub fn advance(&mut self) -> Result<(), Reject> {
            if self.views[0][2] != 0. {
                return Err(Reject::Closed);
            }
            let now = self.tape.frames.len() as u32;
            let frame = self.pending.remove(&now).unwrap_or_default();
            apply(&mut self.world, frame);
            self.tape.frames.push(frame);
            self.views = [self.world.view(0), self.world.view(1)];
            if self.views[0][2] != 0. {
                self.pending.clear();
            }
            Ok(())
        }

        pub fn server_tape(&self) -> &Tape {
            &self.tape
        }
    }

    #[test]
    fn incompatible_replay_is_rejected() {
        let mut tape = Session::new(7).0.tape;
        tape.rules = "old";
        assert!(matches!(tape.replay(), Err(Reject::WrongRules)));
    }
}

#[cfg(test)]
mod sessions {
    use super::authority::{Order, Receipt, Reject::*, Seat, Session};
    use super::engine::{Cmd, WAIT, World};
    use super::rival;

    fn packet(id: u32, tick: u32, (x, y, action): Cmd) -> Vec<u8> {
        let mut bytes = id.to_le_bytes().to_vec();
        bytes.extend(tick.to_le_bytes());
        bytes.extend(x.to_le_bytes());
        bytes.extend(y.to_le_bytes());
        bytes.push(action.try_into().unwrap());
        bytes
    }

    fn starter(host: &Session, seat: &Seat) -> Cmd {
        let v = host.reconnect(seat).unwrap().view;
        let i = (0..16).find(|i| v[44 + 16 * i] == 1.).unwrap();
        (v[40 + 16 * i] as i32, v[41 + 16 * i] as i32, i as u32 + 1)
    }

    #[test]
    fn receipts_are_seat_local_and_preserve_original_intent() {
        let (mut host, [left, right]) = Session::new(7);
        let (_, [outsider, _]) = Session::new(7);
        let id = u32::MAX;
        let a = Order {
            sequence: id,
            tick: 0,
            cmd: (100, 100, 0),
        };
        let b = Order {
            sequence: id,
            tick: 1,
            cmd: (900, 900, 0),
        };
        assert_eq!(host.receipt(&outsider, id), Err(WrongSession));
        host.submit(&left, &packet(id, a.tick, a.cmd)).unwrap();
        assert_eq!(host.receipt(&right, id), Ok(Receipt::Absent));
        host.submit(&right, &packet(id, b.tick, b.cmd)).unwrap();
        assert_eq!(
            host.submit(&left, &packet(id, b.tick, b.cmd)),
            Err(Duplicate)
        );
        assert_eq!(host.receipt(&left, id), Ok(Receipt::Admitted(a)));
        assert_eq!(host.receipt(&right, id), Ok(Receipt::Admitted(b)));
        host.advance().unwrap();
        assert_eq!(host.receipt(&left, id), Ok(Receipt::Applied(a)));
        assert_eq!(host.receipt(&right, id), Ok(Receipt::Admitted(b)));
        host.advance().unwrap();
        assert_eq!(host.receipt(&right, id), Ok(Receipt::Applied(b)));
    }

    #[test]
    fn forged_or_malformed_input_cannot_spend_a_slot_or_sequence() {
        let (mut host, [left, right]) = Session::new(7);
        let (_, [other, _]) = Session::new(7);
        let before = host.reconnect(&left).unwrap();
        let valid = packet(9, 0, starter(&host, &left));
        assert_eq!(host.submit(&other, &valid), Err(WrongSession));
        assert_eq!(host.reconnect(&other), Err(WrongSession));
        assert_eq!(host.submit(&left, &valid[..16]), Err(Malformed));
        assert_eq!(
            host.submit(&left, &[valid.clone(), vec![1]].concat()),
            Err(Malformed)
        );
        for cmd in [WAIT, (-1, 50, 1), (3601, 0, 0), (0, 2401, 1), (0, 0, 34)] {
            assert_eq!(host.submit(&left, &packet(9, 0, cmd)), Err(Malformed));
        }
        let (x, y, route) = starter(&host, &right);
        for act in [route, route + 16] {
            assert_eq!(
                host.submit(&left, &packet(9, 0, (x, y, act))),
                Err(UnknownSite)
            );
        }
        assert_eq!(before, host.reconnect(&left).unwrap());
        host.submit(&left, &valid).unwrap();
        assert_eq!(host.submit(&left, &valid), Err(Duplicate));
        assert_eq!(host.submit(&left, &packet(10, 0, (x, y, 0))), Err(Occupied));
        host.advance().unwrap();
        assert_eq!(host.submit(&left, &packet(9, 1, (x, y, 0))), Err(Duplicate));
        host.submit(&left, &packet(10, 1, (x, y, 0))).unwrap();
    }

    #[test]
    fn reconnect_does_not_disclose_hidden_inputs_even_after_delivery() {
        for side in 0..2 {
            let (mut live, seats) = Session::new(43);
            let (mut quiet, control) = Session::new(43);
            let enemy = &seats[1 - side];
            let food = starter(&live, enemy);
            live.submit(enemy, &packet(75, 4, food)).unwrap();
            let own = live.reconnect(enemy).unwrap();
            assert_eq!(own.highest_sequence, Some(75));
            assert_eq!(own.pending[0].cmd, food);
            for _ in 0..300 {
                let a = live.reconnect(&seats[side]).unwrap();
                assert_eq!(a, quiet.reconnect(&control[side]).unwrap());
                assert_eq!(a.view[22], 0.);
                assert!(a.pending.is_empty() && a.highest_sequence.is_none());
                live.advance().unwrap();
                quiet.advance().unwrap();
            }
            let delivered = live.reconnect(enemy).unwrap();
            assert!(delivered.view[25] > 0.);
            assert!(delivered.pending.is_empty());
            assert_eq!(delivered.highest_sequence, Some(75));
        }
    }

    #[test]
    fn lag_loss_and_reordering_resolve_by_tick_then_seat() {
        let (mut fast, a) = Session::new(7);
        let (mut slow, b) = Session::new(7);
        let mut oracle = World::new(7);
        let moves = [starter(&fast, &a[0]), starter(&fast, &a[1])];
        for side in 0..2 {
            fast.submit(&a[side], &packet(1, 2, moves[side])).unwrap();
            fast.submit(&a[side], &packet(2, 6, moves[side])).unwrap();
        }
        for side in [1, 0] {
            assert_eq!(
                slow.submit(&b[side], &packet(2, 7, moves[side])),
                Err(TooEarly)
            );
            slow.submit(&b[side], &packet(2, 6, moves[side])).unwrap();
        }
        for t in 0..200 {
            if t == 2 {
                for side in [1, 0] {
                    slow.submit(&b[side], &packet(1, 2, moves[side])).unwrap();
                    let state = slow.reconnect(&b[side]).unwrap();
                    assert_eq!(
                        state.pending.iter().map(|o| o.tick).collect::<Vec<_>>(),
                        [2, 6]
                    );
                    assert_eq!(state.highest_sequence, Some(2));
                }
            }
            if t == 5 {
                // The missing tick 4 was committed as WAIT. No rollback.
                assert_eq!(slow.submit(&b[0], &packet(3, 4, moves[0])), Err(Late));
            }
            let pair = if t == 2 || t == 6 { moves } else { [WAIT; 2] };
            oracle.step_pair(pair[0], pair[1]);
            fast.advance().unwrap();
            slow.advance().unwrap();
            for side in 0..2 {
                let expected = oracle.view(side);
                assert_eq!(fast.reconnect(&a[side]).unwrap().view, expected);
                assert_eq!(slow.reconnect(&b[side]).unwrap().view, expected);
            }
        }
        assert_eq!(fast.server_tape(), slow.server_tape());
    }

    #[test]
    fn two_real_controllers_replay_through_the_terminal_tick() {
        let (mut host, seats) = Session::new(7);
        let mut contact = false;
        let mut scheduled = [0; 2];
        let mut ticks = 0;
        loop {
            let views = seats.each_ref().map(|s| host.reconnect(s).unwrap().view);
            assert_eq!(views[0][30], ticks as f32);
            if views[0][2] != 0. {
                break;
            }
            contact |= views.iter().any(|v| v[33] > 0.);
            if ticks % 15 == 0 {
                for side in 0..2 {
                    let cmd = rival::decide(&views[side], ticks);
                    if cmd != WAIT {
                        host.submit(&seats[side], &packet(ticks, ticks, cmd))
                            .unwrap();
                        scheduled[side] += 1;
                    }
                }
            }
            host.advance().unwrap();
            ticks += 1;
            assert!(ticks <= 7200);
        }
        assert!(contact && scheduled.iter().all(|&n| n > 3));
        assert_eq!(host.advance(), Err(Closed));
        assert_eq!(
            host.submit(&seats[0], &packet(ticks, ticks, (0, 0, 0))),
            Err(Closed)
        );
        let replay = host.server_tape().replay().unwrap();
        for (side, seat) in seats.iter().enumerate() {
            let end = host.reconnect(seat).unwrap();
            assert_eq!(end.view, replay.view(side));
            assert!(end.pending.is_empty());
            assert!(end.view[2] > 0.);
        }
        println!(
            "seed 7: {ticks} ticks, {scheduled:?} commands, outcomes {:?}",
            [replay.view(0)[2], replay.view(1)[2]]
        );
    }
}
