//! Standalone round-trip codec and deterministic fixtures for Yard session tapes.
//!
//! Run tests with:
//! `rustc --edition=2024 --test prototypes/session-tape/lib.rs -o /tmp/session-tape-test && /tmp/session-tape-test`

pub mod codec;
pub mod fixtures;

#[cfg(test)]
mod tests {
    use crate::codec::{
        Cmd, HEADER_BASE_BYTES, MAX_ACTION, MAX_COMMANDS, MAX_FRAMES, MAX_INPUT_BYTES,
        MAX_RULES_LEN, MAX_WALK_X, MAX_WALK_Y, Order, RECORD_BYTES, RULES, Reject, SEATS, Tape,
        WAIT, decode_and_apply, validate_cmd,
    };
    use crate::fixtures::{
        all_quiet_match, golden_two_seat_bytes, golden_two_seat_tape, two_seat_yard_skirmish,
        zero_tick_match,
    };

    const HEADER_LEN: usize = HEADER_BASE_BYTES + RULES.len();

    fn header_with(rules: &[u8], seed: u32, terminal_tick: u32, command_count: u32) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend_from_slice(crate::codec::MAGIC);
        out.extend_from_slice(&(rules.len() as u16).to_le_bytes());
        out.extend_from_slice(rules);
        out.extend_from_slice(&seed.to_le_bytes());
        out.extend_from_slice(&terminal_tick.to_le_bytes());
        out.extend_from_slice(&command_count.to_le_bytes());
        out
    }

    fn raw_record(seat: u8, sequence: u32, tick: u32, (x, y, action): (i32, i32, u8)) -> [u8; 18] {
        let mut rec = [0u8; 18];
        rec[0] = seat;
        rec[1..5].copy_from_slice(&sequence.to_le_bytes());
        rec[5..9].copy_from_slice(&tick.to_le_bytes());
        rec[9..13].copy_from_slice(&x.to_le_bytes());
        rec[13..17].copy_from_slice(&y.to_le_bytes());
        rec[17] = action;
        rec
    }

    #[test]
    fn golden_two_seat_wire_layout_matches_byte_for_byte() {
        let tape = golden_two_seat_tape();
        let encoded = tape.encode().expect("golden tape encodes");
        let golden = golden_two_seat_bytes();
        assert_eq!(encoded.as_slice(), &golden);
        assert_eq!(encoded.len(), HEADER_LEN + 3 * RECORD_BYTES);

        let decoded = Tape::decode(&golden).expect("golden bytes decode");
        assert_eq!(decoded, tape);
        assert_eq!(decoded.rules, RULES);
        assert_eq!(decoded.seed, 7);
        assert_eq!(decoded.terminal_tick(), 5);
        assert_eq!(decoded.command_count(), 3);
    }

    #[test]
    fn round_trip_preserves_seats_quiet_gaps_seed_and_terminal_tick() {
        let original = two_seat_yard_skirmish();
        assert_eq!(original.seed, 7);
        assert_eq!(original.terminal_tick(), 64);
        assert_eq!(original.command_count(), 9);

        let encoded = original.encode().expect("skirmish encodes");
        assert_eq!(encoded.len(), HEADER_LEN + 9 * RECORD_BYTES);

        let decoded = Tape::decode(&encoded).expect("skirmish decodes");
        assert_eq!(decoded, original);
        assert_eq!(decoded.encode().expect("re-encode"), encoded);

        // Verify quiet ticks (leading, interior, and trailing) and simultaneous slots.
        assert_eq!(decoded.frames[0], [None, None]);
        assert_eq!(decoded.frames[1], [None, None]);
        assert!(decoded.frames[2][0].is_some() && decoded.frames[2][1].is_some());
        assert_eq!(decoded.frames[3], [None, None]);
        assert!(decoded.frames[10][0].is_some() && decoded.frames[10][1].is_none());
        assert!(decoded.frames[15][0].is_none() && decoded.frames[15][1].is_some());
        for tick in 41..64 {
            assert_eq!(decoded.frames[tick], [None, None]);
        }
    }

    #[test]
    fn round_trip_all_quiet_and_zero_tick_tapes() {
        for tape in [all_quiet_match(), zero_tick_match()] {
            let encoded = tape.encode().expect("empty/quiet tape encodes");
            assert_eq!(encoded.len(), HEADER_LEN);
            let decoded = Tape::decode(&encoded).expect("empty/quiet tape decodes");
            assert_eq!(decoded, tape);
        }
    }

    #[test]
    fn order_wire_matches_17_byte_session_packet_layout() {
        let orders = [
            Order {
                sequence: 0,
                tick: 0,
                cmd: (0, 0, 0),
            },
            Order {
                sequence: u32::MAX,
                tick: 7200,
                cmd: (MAX_WALK_X, MAX_WALK_Y, MAX_ACTION),
            },
            Order {
                sequence: 42,
                tick: 19,
                cmd: (-1, -1, 1),
            },
            Order {
                sequence: 43,
                tick: 20,
                cmd: (-1, -1, MAX_ACTION),
            },
        ];
        for order in orders {
            let wire = order.encode_wire().expect("valid order encodes");
            assert_eq!(wire.len(), 17);
            assert_eq!(Order::decode_wire(&wire), Ok(order));
        }
        assert_eq!(Order::decode_wire(&[0u8; 16]), Err(Reject::Truncated));
        assert_eq!(Order::decode_wire(&[0u8; 18]), Err(Reject::ExcessLength));
    }

    #[test]
    fn rejects_truncated_header_and_truncated_final_frame() {
        let encoded = golden_two_seat_tape().encode().unwrap();
        assert_eq!(Tape::decode(b""), Err(Reject::Truncated));
        assert_eq!(Tape::decode(b"LOTATAPE"), Err(Reject::Truncated));
        assert_eq!(Tape::decode(&encoded[..9]), Err(Reject::Truncated));
        assert_eq!(
            Tape::decode(&encoded[..HEADER_LEN - 1]),
            Err(Reject::Truncated)
        );
        // Truncate inside the final 18-byte record.
        assert_eq!(
            Tape::decode(&encoded[..encoded.len() - 1]),
            Err(Reject::Truncated)
        );
        assert_eq!(
            Tape::decode(&encoded[..encoded.len() - 17]),
            Err(Reject::Truncated)
        );
        // Drop the entire final record while header still declares 3 commands.
        assert_eq!(
            Tape::decode(&encoded[..encoded.len() - RECORD_BYTES]),
            Err(Reject::Truncated)
        );
    }

    #[test]
    fn rejects_invalid_seat() {
        for bad_seat in [2u8, 3, 255] {
            let mut bytes = header_with(RULES.as_bytes(), 7, 4, 1);
            bytes.extend_from_slice(&raw_record(bad_seat, 1, 0, (100, 100, 0)));
            assert_eq!(Tape::decode(&bytes), Err(Reject::InvalidSeat));

            let order = Order {
                sequence: 1,
                tick: 0,
                cmd: (100, 100, 0),
            };
            assert_eq!(
                Tape::from_records(7, 4, &[(bad_seat, order)]),
                Err(Reject::InvalidSeat)
            );
        }
    }

    #[test]
    fn rejects_invalid_action_and_malformed_coords() {
        for bad_action in [34u8, 35, 255] {
            let mut bytes = header_with(RULES.as_bytes(), 7, 4, 1);
            bytes.extend_from_slice(&raw_record(0, 1, 0, (100, 100, bad_action)));
            assert_eq!(Tape::decode(&bytes), Err(Reject::InvalidAction));

            let mut sentinel_bytes = header_with(RULES.as_bytes(), 7, 4, 1);
            sentinel_bytes.extend_from_slice(&raw_record(0, 1, 0, (-1, -1, bad_action)));
            assert_eq!(Tape::decode(&sentinel_bytes), Err(Reject::InvalidAction));
            assert_eq!(
                validate_cmd((100, 100, u32::from(bad_action))),
                Err(Reject::InvalidAction)
            );
        }

        let malformed_cmds = [
            WAIT, // (-1, -1, 0) cannot be sent as an explicit order
            (-1, 50, 1),
            (50, -1, 1),
            (-2, -1, 1),
            (-1, -2, 1),
            (MAX_WALK_X + 1, 0, 0),
            (0, MAX_WALK_Y + 1, 1),
            (-100, -100, 0),
        ];
        for (x, y, action) in malformed_cmds {
            let mut bytes = header_with(RULES.as_bytes(), 7, 4, 1);
            bytes.extend_from_slice(&raw_record(0, 1, 0, (x, y, action as u8)));
            assert_eq!(
                Tape::decode(&bytes),
                Err(Reject::MalformedCoords),
                "cmd ({x}, {y}, {action})"
            );
            assert_eq!(validate_cmd((x, y, action)), Err(Reject::MalformedCoords));

            let bad_tape = Tape {
                rules: RULES,
                seed: 7,
                frames: vec![[
                    Some(Order {
                        sequence: 1,
                        tick: 0,
                        cmd: (x, y, action),
                    }),
                    None,
                ]],
            };
            assert_eq!(bad_tape.encode(), Err(Reject::MalformedCoords));
        }
    }

    #[test]
    fn rejects_incompatible_rules_and_bad_magic() {
        for bad_rules in [
            b"".as_slice(),
            b"yard-session-v0".as_slice(),
            b"yard-session-v2".as_slice(),
            b"\xff\xfe\xfd\xfc\x00\x01\x02\x03\x04\x05\x06\x07\x08\x09\x0a".as_slice(),
        ] {
            let bytes = header_with(bad_rules, 7, 0, 0);
            assert_eq!(Tape::decode(&bytes), Err(Reject::WrongRules));
        }

        // Overlong rules_len (> MAX_RULES_LEN) is rejected before reading rules bytes.
        let oversized_rules = vec![b'a'; MAX_RULES_LEN + 1];
        let bytes = header_with(&oversized_rules, 7, 0, 0);
        assert_eq!(Tape::decode(&bytes), Err(Reject::ExcessLength));

        // Bad magic bytes.
        let mut bad_magic = golden_two_seat_bytes().to_vec();
        bad_magic[0..8].copy_from_slice(b"BADMAGIC");
        assert_eq!(Tape::decode(&bad_magic), Err(Reject::MalformedHeader));

        // In-memory incompatible rules rejected on encode/validate.
        let bad_tape = Tape {
            rules: "old",
            seed: 7,
            frames: Vec::new(),
        };
        assert_eq!(bad_tape.encode(), Err(Reject::WrongRules));
    }

    #[test]
    fn rejects_excess_length_and_bounded_allocation_limits() {
        // Input byte buffer exceeding MAX_INPUT_BYTES is rejected before parsing.
        let oversized_bytes = vec![0u8; MAX_INPUT_BYTES + 1];
        assert_eq!(Tape::decode(&oversized_bytes), Err(Reject::ExcessLength));

        // Trailing bytes beyond declared command_count.
        let mut trailing = golden_two_seat_bytes().to_vec();
        trailing.push(0);
        assert_eq!(Tape::decode(&trailing), Err(Reject::ExcessLength));

        // Header claiming terminal_tick > MAX_FRAMES without backing frame memory.
        let too_many_frames = header_with(RULES.as_bytes(), 7, MAX_FRAMES + 1, 0);
        assert_eq!(Tape::decode(&too_many_frames), Err(Reject::ExcessLength));

        // Header claiming command_count > MAX_COMMANDS.
        let too_many_cmds = header_with(RULES.as_bytes(), 7, MAX_FRAMES, MAX_COMMANDS + 1);
        assert_eq!(Tape::decode(&too_many_cmds), Err(Reject::ExcessLength));

        // Header claiming more commands than 2 * terminal_tick.
        let mut impossible_cmds = header_with(RULES.as_bytes(), 7, 1, 3);
        impossible_cmds.extend_from_slice(&raw_record(0, 1, 0, (10, 10, 0)));
        impossible_cmds.extend_from_slice(&raw_record(1, 1, 0, (20, 20, 0)));
        impossible_cmds.extend_from_slice(&raw_record(0, 2, 0, (30, 30, 0)));
        assert_eq!(Tape::decode(&impossible_cmds), Err(Reject::ExcessLength));

        // In-memory Tape exceeding MAX_FRAMES rejected on encode/validate.
        let oversized_tape = Tape {
            rules: RULES,
            seed: 7,
            frames: vec![[None, None]; MAX_FRAMES as usize + 1],
        };
        assert_eq!(oversized_tape.encode(), Err(Reject::ExcessLength));

        // Verify documented frame memory footprint.
        assert_eq!(std::mem::size_of::<crate::codec::Frame>(), 48);
        assert_eq!(
            (MAX_FRAMES as usize) * std::mem::size_of::<crate::codec::Frame>(),
            3_145_728
        );
    }

    #[test]
    fn from_records_rejects_reordered_and_oob_before_allocating() {
        let ok = Order {
            sequence: 1,
            tick: 0,
            cmd: (10, 10, 0),
        };
        assert_eq!(
            Tape::from_records(
                7,
                2,
                &[
                    (1, ok),
                    (
                        0,
                        Order {
                            sequence: 1,
                            tick: 0,
                            cmd: (20, 20, 0)
                        }
                    )
                ]
            ),
            Err(Reject::Reordered)
        );
        assert_eq!(
            Tape::from_records(
                7,
                2,
                &[(
                    0,
                    Order {
                        sequence: 1,
                        tick: 2,
                        cmd: (10, 10, 0)
                    }
                )]
            ),
            Err(Reject::TickOutOfBounds)
        );
    }

    #[test]
    fn rejects_reordered_ticks_seats_duplicate_sequences_and_tick_mismatch() {
        // Backward tick (tick 3 followed by tick 1).
        let mut backward_tick = header_with(RULES.as_bytes(), 7, 5, 2);
        backward_tick.extend_from_slice(&raw_record(0, 1, 3, (100, 100, 0)));
        backward_tick.extend_from_slice(&raw_record(1, 1, 1, (200, 200, 0)));
        assert_eq!(Tape::decode(&backward_tick), Err(Reject::Reordered));

        // Out-of-order seat within the same tick (seat 1 before seat 0).
        let mut swapped_seat = header_with(RULES.as_bytes(), 7, 5, 2);
        swapped_seat.extend_from_slice(&raw_record(1, 1, 2, (200, 200, 0)));
        swapped_seat.extend_from_slice(&raw_record(0, 1, 2, (100, 100, 0)));
        assert_eq!(Tape::decode(&swapped_seat), Err(Reject::Reordered));

        // Duplicate seat within the same tick (seat 0 twice on tick 2).
        let mut duplicate_seat = header_with(RULES.as_bytes(), 7, 5, 2);
        duplicate_seat.extend_from_slice(&raw_record(0, 1, 2, (100, 100, 0)));
        duplicate_seat.extend_from_slice(&raw_record(0, 2, 2, (200, 200, 0)));
        assert_eq!(Tape::decode(&duplicate_seat), Err(Reject::Reordered));

        // Duplicate sequence on the same seat across different ticks.
        let mut dup_seq = header_with(RULES.as_bytes(), 7, 5, 2);
        dup_seq.extend_from_slice(&raw_record(0, 99, 1, (100, 100, 0)));
        dup_seq.extend_from_slice(&raw_record(0, 99, 3, (200, 200, 0)));
        assert_eq!(Tape::decode(&dup_seq), Err(Reject::DuplicateSequence));

        // Order tick >= terminal_tick.
        let mut oob_tick = header_with(RULES.as_bytes(), 7, 5, 1);
        oob_tick.extend_from_slice(&raw_record(0, 1, 5, (100, 100, 0)));
        assert_eq!(Tape::decode(&oob_tick), Err(Reject::TickOutOfBounds));

        // In-memory frame order tick mismatch.
        let mismatched = Tape {
            rules: RULES,
            seed: 7,
            frames: vec![[
                Some(Order {
                    sequence: 1,
                    tick: 1,
                    cmd: (100, 100, 0),
                }),
                None,
            ]],
        };
        assert_eq!(mismatched.encode(), Err(Reject::TickMismatch));
    }

    #[test]
    fn errors_reject_atomically_before_applying_any_commands() {
        let golden = golden_two_seat_bytes();

        // Successful decode_and_apply emits all 5 ticks with explicit WAITs on quiet slots.
        let mut applied: Vec<(u32, [Cmd; SEATS])> = Vec::new();
        let tape = decode_and_apply(&golden, |tick, cmds| applied.push((tick, cmds))).unwrap();
        assert_eq!(tape.terminal_tick(), 5);
        assert_eq!(
            applied,
            vec![
                (0, [WAIT, WAIT]),
                (1, [(1200, 800, 0), (-1, -1, 17)]),
                (2, [WAIT, WAIT]),
                (3, [WAIT, (3600, 2400, 33)]),
                (4, [WAIT, WAIT]),
            ]
        );

        // Corrupt the final record in multiple ways: valid earlier commands must NOT be emitted.
        let truncated_final = &golden[..golden.len() - 1];
        let mut bad_seat_final = golden.to_vec();
        bad_seat_final[HEADER_LEN + 2 * RECORD_BYTES] = 2;
        let mut bad_action_final = golden.to_vec();
        bad_action_final[golden.len() - 1] = 34;
        let mut backward_tick_final = golden.to_vec();
        backward_tick_final[HEADER_LEN + 2 * RECORD_BYTES + 5..HEADER_LEN + 2 * RECORD_BYTES + 9]
            .copy_from_slice(&0u32.to_le_bytes());
        let mut bad_rules = golden.to_vec();
        bad_rules[10..25].copy_from_slice(b"yard-session-v0");

        let cases: &[(&[u8], Reject)] = &[
            (truncated_final, Reject::Truncated),
            (&bad_seat_final, Reject::InvalidSeat),
            (&bad_action_final, Reject::InvalidAction),
            (&backward_tick_final, Reject::Reordered),
            (&bad_rules, Reject::WrongRules),
        ];

        for (bad_bytes, expected_err) in cases {
            let mut sink = Vec::new();
            let result = decode_and_apply(bad_bytes, |tick, cmds| sink.push((tick, cmds)));
            assert_eq!(result, Err(*expected_err));
            assert!(
                sink.is_empty(),
                "error {expected_err:?} must emit zero commands"
            );
        }

        // In-memory invalid tape also emits zero commands in replay_with.
        let mut invalid_in_memory = golden_two_seat_tape();
        invalid_in_memory.frames[3][1] = Some(Order {
            sequence: 2,
            tick: 3,
            cmd: (-1, -1, 0), // invalid explicit WAIT
        });
        let mut sink = Vec::new();
        assert_eq!(
            invalid_in_memory.replay_with(|tick, cmds| sink.push((tick, cmds))),
            Err(Reject::MalformedCoords)
        );
        assert!(sink.is_empty());
    }
}
