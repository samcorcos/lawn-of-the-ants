// Integration test connecting the standalone `session-tape` binary codec
// (`yard-session-v1`) to the live two-seat Yard authority (`prototypes/yard/session.rs`
// at `eebf9f8`) without modifying or copying the Yard engine.
//
// Compile and run by appending to an unmodified `prototypes/yard/session.rs` with
// `session_tape` compiled from `prototypes/session-tape/lib.rs` (see `README.md`).

#[cfg(test)]
mod yard_roundtrip {
    use super::authority::{Order as YardOrder, Receipt, Reject as YardReject, Session};
    use super::engine::{Cmd, WAIT, World};
    use super::rival;
    use session_tape::codec::{
        HEADER_BASE_BYTES, Order as CodecOrder, RECORD_BYTES, RULES, Reject as CodecReject, SEATS,
        StepOutcome, Tape, decode_and_replay_checked,
    };

    const RULES_LEN: usize = RULES.len();
    const HEADER_LEN: usize = HEADER_BASE_BYTES + RULES_LEN;

    fn encode_packet(order: CodecOrder) -> [u8; 17] {
        order
            .encode_wire()
            .expect("valid codec order must encode to 17-byte Yard packet")
    }

    fn encode_raw_packet(sequence: u32, tick: u32, (x, y, action): Cmd) -> [u8; 17] {
        let mut out = [0u8; 17];
        out[0..4].copy_from_slice(&sequence.to_le_bytes());
        out[4..8].copy_from_slice(&tick.to_le_bytes());
        out[8..12].copy_from_slice(&x.to_le_bytes());
        out[12..16].copy_from_slice(&y.to_le_bytes());
        out[16] = u8::try_from(action).expect("test action fits in u8");
        out
    }

    fn record_wire_bytes(seat: u8, order: CodecOrder) -> [u8; RECORD_BYTES] {
        let mut rec = [0u8; RECORD_BYTES];
        rec[0] = seat;
        rec[1..RECORD_BYTES].copy_from_slice(&encode_packet(order));
        rec
    }

    fn first_undiscovered_slot_action(view: &[f32]) -> Option<u32> {
        (0..16)
            .find(|&slot| view[44 + 16 * slot] == 0.)
            .map(|slot| slot as u32 + 1)
    }

    fn to_codec_order(order: YardOrder) -> CodecOrder {
        CodecOrder {
            sequence: order.sequence,
            tick: order.tick,
            cmd: order.cmd,
        }
    }

    struct RecordedMatch {
        seed: u32,
        terminal_tick: u32,
        initial_views: [Vec<f32>; SEATS],
        per_tick_views: Vec<[Vec<f32>; SEATS]>,
        canonical_records: Vec<(u8, CodecOrder)>,
        expected_frames: Vec<[Cmd; SEATS]>,
        final_session_views: [Vec<f32>; SEATS],
        server_replay_views: [Vec<f32>; SEATS],
        idle_ticks: usize,
        seat_counts: [usize; SEATS],
        action33_count: usize,
        canceled_future_seq: u32,
        canceled_future_order: YardOrder,
    }

    /// Runs a deterministic two-seat `Session` match driven by `rival::decide`,
    /// capturing initial and per-tick filtered views, canonical `Applied` orders
    /// for both seats, idle ticks, a mid-match reconnect, authority rejections,
    /// and a future order canceled across real match termination.
    fn run_recorded_yard_match(seed: u32, cancel_probe_tick: Option<u32>) -> RecordedMatch {
        let (mut host, seats) = Session::new(seed);
        let (_, [outsider, _]) = Session::new(seed);
        let initial_views = [
            host.reconnect(&seats[0]).unwrap().view,
            host.reconnect(&seats[1]).unwrap().view,
        ];

        let mut per_tick_views = Vec::new();
        let mut submitted_seqs: [Vec<u32>; SEATS] = [Vec::new(), Vec::new()];
        let mut next_seq: [u32; SEATS] = [1, 1];
        let mut idle_ticks = 0usize;
        let mut tested_rejects = false;
        let mut tick15_reconnect_order: Option<YardOrder> = None;
        let mut verified_post_commit_reconnect = false;
        let mut canceled_future_seq = None;

        let mut tick = 0u32;
        loop {
            let views = [
                host.reconnect(&seats[0]).unwrap().view,
                host.reconnect(&seats[1]).unwrap().view,
            ];
            assert_eq!(views[0][30], tick as f32);
            assert_eq!(views[1][30], tick as f32);
            if views[0][2] != 0. {
                break;
            }

            // Exercise authority rejections early on tick 1 so rejected inputs
            // are verified absent from receipts and from the binary tape.
            if tick == 1 && !tested_rejects {
                tested_rejects = true;
                assert_eq!(
                    host.submit(&outsider, &encode_raw_packet(900_001, tick, (100, 100, 0))),
                    Err(YardReject::WrongSession)
                );
                assert_eq!(
                    host.submit(&seats[0], &encode_raw_packet(900_002, tick, (-1, -1, 0))),
                    Err(YardReject::Malformed)
                );
                assert_eq!(
                    host.submit(&seats[0], &encode_raw_packet(900_003, tick, (100, 100, 34))),
                    Err(YardReject::Malformed)
                );
                assert_eq!(
                    host.submit(
                        &seats[0],
                        &encode_raw_packet(900_004, tick + 7, (100, 100, 0))
                    ),
                    Err(YardReject::TooEarly)
                );
                assert_eq!(
                    host.submit(&seats[1], &encode_raw_packet(900_005, 0, (100, 100, 0))),
                    Err(YardReject::Late)
                );
                let hidden_action = first_undiscovered_slot_action(&views[0])
                    .expect("seed opening should leave undiscovered patch slots");
                assert_eq!(
                    host.submit(
                        &seats[0],
                        &encode_raw_packet(900_006, tick, (-1, -1, hidden_action))
                    ),
                    Err(YardReject::UnknownSite)
                );
                for seq in 900_001..=900_006 {
                    assert_eq!(host.receipt(&seats[0], seq), Ok(Receipt::Absent));
                    assert_eq!(host.receipt(&seats[1], seq), Ok(Receipt::Absent));
                }
            }

            // On tick 15, test Duplicate and Occupied against a real pending order
            // and verify Reconnect exposes only that seat's pending order & highest_sequence.
            let mut both_wait = true;
            if tick.is_multiple_of(15) {
                for (side, seat) in seats.iter().enumerate() {
                    let cmd = rival::decide(&views[side], tick);
                    if cmd != WAIT {
                        both_wait = false;
                        let seq = next_seq[side];
                        next_seq[side] += 1;
                        let order = CodecOrder {
                            sequence: seq,
                            tick,
                            cmd,
                        };
                        host.submit(seat, &encode_packet(order)).unwrap();
                        submitted_seqs[side].push(seq);

                        if tick == 15 && side == 0 && tick15_reconnect_order.is_none() {
                            let expected_yard_order = YardOrder {
                                sequence: seq,
                                tick,
                                cmd,
                            };
                            tick15_reconnect_order = Some(expected_yard_order);
                            // Duplicate sequence with same or altered payload is rejected.
                            assert_eq!(
                                host.submit(seat, &encode_packet(order)),
                                Err(YardReject::Duplicate)
                            );
                            // Different sequence targeting an already-occupied tick is rejected.
                            let occupied = CodecOrder {
                                sequence: seq + 50_000,
                                tick,
                                cmd: (1800, 1200, 0),
                            };
                            assert_eq!(
                                host.submit(seat, &encode_packet(occupied)),
                                Err(YardReject::Occupied)
                            );
                            assert_eq!(host.receipt(seat, seq + 50_000), Ok(Receipt::Absent));

                            let recon = host.reconnect(seat).unwrap();
                            assert_eq!(recon.view, views[0]);
                            assert_eq!(recon.highest_sequence, Some(seq));
                            assert_eq!(recon.pending, vec![expected_yard_order]);
                            assert_eq!(
                                host.receipt(seat, seq),
                                Ok(Receipt::Admitted(expected_yard_order))
                            );
                        }
                    }
                }
            }

            // Immediately after tick 15 commits (at tick 16), verify reconnect clears pending
            // while retaining the exact tick-15 highest_sequence and Receipt::Applied order.
            if tick == 16 {
                let expected_order = tick15_reconnect_order
                    .expect("tick 15 must submit a non-WAIT order for seat 0");
                assert_eq!(expected_order.tick, 15);
                verified_post_commit_reconnect = true;
                let recon_after = host.reconnect(&seats[0]).unwrap();
                assert!(recon_after.pending.is_empty());
                assert_eq!(recon_after.highest_sequence, Some(expected_order.sequence));
                assert_eq!(recon_after.view, views[0]);
                assert_eq!(
                    host.receipt(&seats[0], expected_order.sequence),
                    Ok(Receipt::Applied(expected_order))
                );
            }

            // If a probe tick is provided (one tick before real termination), admit a legal
            // future order within LEAD so match closure cancels it instead of applying it.
            if cancel_probe_tick == Some(tick) {
                let future_seq = 800_001;
                let future_order = CodecOrder {
                    sequence: future_seq,
                    tick: tick + 2,
                    cmd: (1800, 1200, 0),
                };
                let expected_future = YardOrder {
                    sequence: future_seq,
                    tick: tick + 2,
                    cmd: (1800, 1200, 0),
                };
                host.submit(&seats[0], &encode_packet(future_order))
                    .unwrap();
                assert_eq!(
                    host.receipt(&seats[0], future_seq),
                    Ok(Receipt::Admitted(expected_future))
                );
                let recon = host.reconnect(&seats[0]).unwrap();
                assert_eq!(recon.highest_sequence, Some(future_seq));
                assert!(recon.pending.contains(&expected_future));
                canceled_future_seq = Some(future_seq);
            }

            if both_wait {
                idle_ticks += 1;
            }

            host.advance().unwrap();
            tick += 1;
            assert!(tick <= 7200);
            per_tick_views.push([
                host.reconnect(&seats[0]).unwrap().view,
                host.reconnect(&seats[1]).unwrap().view,
            ]);
        }

        let terminal_tick = tick;
        assert!(
            tested_rejects && tick15_reconnect_order.is_some() && verified_post_commit_reconnect
        );
        assert!(idle_ticks > 0);

        // Once terminal, both advance() and submit() must reject with Closed.
        assert_eq!(host.advance(), Err(YardReject::Closed));
        assert_eq!(
            host.submit(
                &seats[0],
                &encode_raw_packet(900_099, terminal_tick, (100, 100, 0))
            ),
            Err(YardReject::Closed)
        );

        let canceled_seq = canceled_future_seq.unwrap_or(0);
        let canceled_future_order = if let Some(seq) = canceled_future_seq {
            match host.receipt(&seats[0], seq).unwrap() {
                Receipt::Canceled(ord) => ord,
                other => panic!("expected Canceled receipt for future order, got {other:?}"),
            }
        } else {
            YardOrder {
                sequence: 0,
                tick: 0,
                cmd: WAIT,
            }
        };

        // Reconstruct canonical committed records from authoritative per-seat receipts.
        let mut applied_by_tick: Vec<[Option<CodecOrder>; SEATS]> =
            vec![[None, None]; terminal_tick as usize];
        let mut seat_counts = [0usize; SEATS];
        let mut action33_count = 0usize;

        for side in 0..SEATS {
            for &seq in &submitted_seqs[side] {
                match host.receipt(&seats[side], seq).unwrap() {
                    Receipt::Applied(ord) => {
                        let codec_ord = to_codec_order(ord);
                        assert!(ord.tick < terminal_tick);
                        assert!(applied_by_tick[ord.tick as usize][side].is_none());
                        applied_by_tick[ord.tick as usize][side] = Some(codec_ord);
                        seat_counts[side] += 1;
                        if ord.cmd.2 == 33 {
                            action33_count += 1;
                        }
                    }
                    other => panic!("submitted order seq={seq} on seat {side} gave {other:?}"),
                }
            }
        }

        let mut canonical_records = Vec::new();
        let mut expected_frames = Vec::with_capacity(terminal_tick as usize);
        for (t, slots) in applied_by_tick.iter().enumerate() {
            let mut cmds = [WAIT; SEATS];
            for (side, slot) in slots.iter().enumerate() {
                if let Some(order) = *slot {
                    assert_eq!(order.tick, t as u32);
                    canonical_records.push((side as u8, order));
                    cmds[side] = order.cmd;
                }
            }
            expected_frames.push(cmds);
        }

        let final_session_views = [
            host.reconnect(&seats[0]).unwrap().view,
            host.reconnect(&seats[1]).unwrap().view,
        ];
        let server_replay = host.server_tape().replay().unwrap();
        let server_replay_views = [server_replay.view(0), server_replay.view(1)];

        RecordedMatch {
            seed,
            terminal_tick,
            initial_views,
            per_tick_views,
            canonical_records,
            expected_frames,
            final_session_views,
            server_replay_views,
            idle_ticks,
            seat_counts,
            action33_count,
            canceled_future_seq: canceled_seq,
            canceled_future_order,
        }
    }

    fn build_and_verify_roundtrip(seed: u32) -> (RecordedMatch, Vec<u8>) {
        // First pass discovers the exact deterministic terminal tick so the second pass
        // can admit a valid future order right before closure and test Canceled handling.
        let dry_run = run_recorded_yard_match(seed, None);
        assert!(dry_run.terminal_tick >= 20);
        let probe_tick = dry_run.terminal_tick - 1;

        let recorded = run_recorded_yard_match(seed, Some(probe_tick));
        assert_eq!(recorded.terminal_tick, dry_run.terminal_tick);
        assert!(recorded.canceled_future_seq != 0);
        assert_eq!(recorded.canceled_future_order.tick, probe_tick + 2);
        assert!(recorded.seat_counts[0] > 3 && recorded.seat_counts[1] > 3);
        assert!(
            recorded.idle_ticks > 0,
            "real match should include idle frames"
        );
        assert!(
            recorded.action33_count > 0,
            "real match should exercise action 33"
        );

        let tape = Tape::from_records(
            recorded.seed,
            recorded.terminal_tick,
            &recorded.canonical_records,
        )
        .expect("canonical Yard records must validate in session-tape codec");
        assert_eq!(tape.rules, RULES);
        assert_eq!(tape.terminal_tick(), recorded.terminal_tick);
        assert_eq!(tape.command_count(), recorded.canonical_records.len());

        let bytes = tape
            .encode()
            .expect("Yard tape must encode to LOTATAPE bytes");
        let decoded = Tape::decode(&bytes).expect("LOTATAPE bytes must decode");
        assert_eq!(decoded, tape);
        assert_eq!(decoded.encode().unwrap(), bytes);

        // Verify replay_checked matches canonical orders AND filtered views at EVERY tick.
        let mut observed_cmds: Vec<(u32, [Cmd; SEATS])> =
            Vec::with_capacity(recorded.terminal_tick as usize);
        let mut committed_world: Option<World> = None;

        let (replayed_tape, ended_at) = decode_and_replay_checked(
            &bytes,
            |s| {
                let w = World::new(s);
                assert_eq!(w.view(0), recorded.initial_views[0]);
                assert_eq!(w.view(1), recorded.initial_views[1]);
                w
            },
            |world, tick, cmds| {
                assert_eq!(cmds, recorded.expected_frames[tick as usize]);
                observed_cmds.push((tick, cmds));
                world.step_pair(cmds[0], cmds[1]);
                let v0 = world.view(0);
                let v1 = world.view(1);
                assert_eq!(v0, recorded.per_tick_views[tick as usize][0]);
                assert_eq!(v1, recorded.per_tick_views[tick as usize][1]);
                if v0[2] != 0. {
                    StepOutcome::Terminal
                } else {
                    StepOutcome::Continue
                }
            },
            |final_world| {
                committed_world = Some(final_world);
            },
        )
        .expect("valid real Yard binary tape must replay and commit cleanly");

        assert_eq!(replayed_tape, tape);
        assert_eq!(ended_at, Some(recorded.terminal_tick));
        assert_eq!(observed_cmds.len(), recorded.terminal_tick as usize);

        let world = committed_world.expect("commit closure must run on valid terminal tape");
        for side in 0..SEATS {
            assert_eq!(world.view(side), recorded.final_session_views[side]);
            assert_eq!(world.view(side), recorded.server_replay_views[side]);
        }

        (recorded, bytes)
    }

    #[test]
    fn real_two_seat_yard_session_round_trips_through_binary_tape() {
        for seed in [7u32, 43u32] {
            let (recorded, bytes) = build_and_verify_roundtrip(seed);
            assert!(bytes.len() > HEADER_LEN);
            assert!(recorded.final_session_views[0][2] != 0.);
        }
    }

    #[test]
    fn invalid_tapes_and_post_terminal_frames_reject_atomically_without_mutating_world() {
        let (recorded, valid_bytes) = build_and_verify_roundtrip(7);
        let terminal_tick = recorded.terminal_tick;

        // Baseline live world that must remain untouched on every rejection.
        let mut untouched_baseline = World::new(43);
        untouched_baseline.step_pair((900, 900, 0), WAIT);

        // Case 1: Append an extra idle frame beyond the real terminal tick (terminal_tick + 1).
        let mut extra_idle_frame = valid_bytes.clone();
        let term_offset = 10 + RULES_LEN + 4;
        extra_idle_frame[term_offset..term_offset + 4]
            .copy_from_slice(&(terminal_tick + 1).to_le_bytes());

        // Case 2: Append an extra frame carrying a valid command at tick == terminal_tick.
        let mut extra_cmd_frame = valid_bytes.clone();
        extra_cmd_frame[term_offset..term_offset + 4]
            .copy_from_slice(&(terminal_tick + 1).to_le_bytes());
        let cmd_count_offset = term_offset + 4;
        let new_cmd_count = (recorded.canonical_records.len() as u32) + 1;
        extra_cmd_frame[cmd_count_offset..cmd_count_offset + 4]
            .copy_from_slice(&new_cmd_count.to_le_bytes());
        let extra_record = record_wire_bytes(
            0,
            CodecOrder {
                sequence: 777_777,
                tick: terminal_tick,
                cmd: (1800, 1200, 0),
            },
        );
        extra_cmd_frame.extend_from_slice(&extra_record);

        for bad_post_terminal in [&extra_idle_frame, &extra_cmd_frame] {
            let mut live_world = World::new(43);
            live_world.step_pair((900, 900, 0), WAIT);
            let mut step_calls = 0u32;
            let mut commit_calls = 0u32;

            let err = decode_and_replay_checked(
                bad_post_terminal,
                World::new,
                |world, _tick, cmds| {
                    step_calls += 1;
                    world.step_pair(cmds[0], cmds[1]);
                    if world.view(0)[2] != 0. {
                        StepOutcome::Terminal
                    } else {
                        StepOutcome::Continue
                    }
                },
                |staged| {
                    commit_calls += 1;
                    live_world = staged;
                },
            );
            assert_eq!(err, Err(CodecReject::PostTerminalFrames));
            assert_eq!(step_calls, terminal_tick);
            assert_eq!(commit_calls, 0);
            assert_eq!(live_world.view(0), untouched_baseline.view(0));
            assert_eq!(live_world.view(1), untouched_baseline.view(1));
        }

        // Case 3: Wire/ruleset errors on real match bytes must reject before init_scratch.
        let truncated = &valid_bytes[..valid_bytes.len() - 1];
        let mut wrong_rules = valid_bytes.clone();
        wrong_rules[10..10 + RULES_LEN].copy_from_slice(b"yard-session-v0");
        let mut bad_action = valid_bytes.clone();
        let last_idx = bad_action.len() - 1;
        bad_action[last_idx] = 34;

        let mut explicit_wait_coords = valid_bytes.clone();
        let last_rec_start = explicit_wait_coords.len() - RECORD_BYTES;
        explicit_wait_coords[last_rec_start + 9..last_rec_start + 13]
            .copy_from_slice(&(-1i32).to_le_bytes());
        explicit_wait_coords[last_rec_start + 13..last_rec_start + 17]
            .copy_from_slice(&(-1i32).to_le_bytes());
        explicit_wait_coords[last_rec_start + 17] = 0;

        let wire_cases: &[(&[u8], CodecReject)] = &[
            (truncated, CodecReject::Truncated),
            (&wrong_rules, CodecReject::WrongRules),
            (&bad_action, CodecReject::InvalidAction),
            (&explicit_wait_coords, CodecReject::MalformedCoords),
        ];

        for (bad_bytes, expected_err) in wire_cases {
            let mut live_world = World::new(43);
            live_world.step_pair((900, 900, 0), WAIT);
            let mut init_calls = 0u32;
            let mut step_calls = 0u32;
            let mut commit_calls = 0u32;

            let err = decode_and_replay_checked(
                bad_bytes,
                |s| {
                    init_calls += 1;
                    World::new(s)
                },
                |world, _tick, cmds| {
                    step_calls += 1;
                    world.step_pair(cmds[0], cmds[1]);
                    if world.view(0)[2] != 0. {
                        StepOutcome::Terminal
                    } else {
                        StepOutcome::Continue
                    }
                },
                |staged| {
                    commit_calls += 1;
                    live_world = staged;
                },
            );
            assert_eq!(err, Err(*expected_err));
            assert_eq!(init_calls, 0);
            assert_eq!(step_calls, 0);
            assert_eq!(commit_calls, 0);
            assert_eq!(live_world.view(0), untouched_baseline.view(0));
            assert_eq!(live_world.view(1), untouched_baseline.view(1));
        }

        // Case 4: Valid wire syntax that violates engine fog rules (UnknownSite)
        // must reject atomically via StepOutcome::Reject without mutating live state.
        let hidden_action = first_undiscovered_slot_action(&recorded.initial_views[0])
            .expect("seed 7 must have an undiscovered food slot at tick 0");
        let unknown_site_tape = Tape::from_records(
            7,
            2,
            &[(
                0,
                CodecOrder {
                    sequence: 1,
                    tick: 0,
                    cmd: (-1, -1, hidden_action),
                },
            )],
        )
        .expect("syntactically valid UnknownSite tape passes wire codec");
        let unknown_site_bytes = unknown_site_tape.encode().unwrap();

        let mut live_world = World::new(43);
        live_world.step_pair((900, 900, 0), WAIT);
        let mut session_step_calls = 0u32;
        let mut session_commit_calls = 0u32;
        let err = decode_and_replay_checked(
            &unknown_site_bytes,
            Session::new,
            |(session, seats), tick, cmds| {
                session_step_calls += 1;
                for (side, cmd) in cmds.into_iter().enumerate() {
                    if cmd != WAIT {
                        let pkt = encode_raw_packet(tick * 2 + side as u32 + 1, tick, cmd);
                        if session.submit(&seats[side], &pkt).is_err() {
                            return StepOutcome::Reject;
                        }
                    }
                }
                if session.advance().is_err() {
                    return StepOutcome::Reject;
                }
                if session.reconnect(&seats[0]).unwrap().view[2] != 0. {
                    StepOutcome::Terminal
                } else {
                    StepOutcome::Continue
                }
            },
            |(session, _)| {
                session_commit_calls += 1;
                live_world = session.server_tape().replay().unwrap();
            },
        );
        assert_eq!(err, Err(CodecReject::ConsumerRejected));
        assert_eq!(session_step_calls, 1);
        assert_eq!(session_commit_calls, 0);
        assert_eq!(live_world.view(0), untouched_baseline.view(0));
        assert_eq!(live_world.view(1), untouched_baseline.view(1));
    }
}
