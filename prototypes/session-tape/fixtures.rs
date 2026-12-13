//! Deterministic host-admissible two-seat fixtures and separate invalid wire fixtures.
//!
//! For `seed = 7` in `prototypes/yard/layout.rs` (`13937fc`):
//! - Seat 0's nest is `(600, 1200)` and its initially visible opening clover is **slot 9**
//!   at `(810, 995)` (`action 10 = assign slot 9`, `action 26 = recall slot 9`).
//! - Seat 1's nest is `(3000, 1200)` and its initially visible opening clover is **slot 12**
//!   at `(2790, 1405)` (`action 13 = assign slot 12`, `action 29 = recall slot 12`).
//! - Coordinate orders `(x, y, 0)` in `(0..=3600, 0..=2400)` are always admissible under
//!   `Session::submit` without triggering `UnknownSite`.

use crate::codec::{MAX_MATCH_TICKS, Order, Tape};

/// Host-admissible two-seat recording for `seed = 7` with leading, interior, and
/// trailing quiet gaps, simultaneous inputs, public opening observations (slot 9
/// for seat 0, slot 12 for seat 1), and coordinate exploration orders.
pub fn two_seat_yard_skirmish() -> Tape {
    let records = [
        // Ticks 0..2 are quiet.
        // Tick 2: simultaneous opening inputs using each seat's public clover observation.
        (
            0,
            Order {
                sequence: 1,
                tick: 2,
                cmd: (810, 995, 10), // seat 0: walk scout to (810, 995) and assign slot 9
            },
        ),
        (
            1,
            Order {
                sequence: 1,
                tick: 2,
                cmd: (2790, 1405, 13), // seat 1: walk scout to (2790, 1405) and assign slot 12
            },
        ),
        // Ticks 3..6 are quiet.
        // Tick 6: simultaneous coordinate sweep (seat 0) and additional slot 12 assign (seat 1).
        (
            0,
            Order {
                sequence: 2,
                tick: 6,
                cmd: (1200, 900, 0),
            },
        ),
        (
            1,
            Order {
                sequence: 2,
                tick: 6,
                cmd: (-1, -1, 13),
            },
        ),
        // Ticks 7..10 are quiet.
        // Tick 10: seat 0 only, recall from public opening clover slot 9 (action = 9 + 17 = 26).
        (
            0,
            Order {
                sequence: 3,
                tick: 10,
                cmd: (-1, -1, 26),
            },
        ),
        // Tick 15: seat 1 only, coordinate exploration toward the contested center.
        (
            1,
            Order {
                sequence: 3,
                tick: 15,
                cmd: (2200, 1200, 0),
            },
        ),
        // Tick 24: seat 0 only, coordinate exploration to yard center.
        (
            0,
            Order {
                sequence: 10,
                tick: 24,
                cmd: (1800, 1200, 0),
            },
        ),
        // Tick 40: simultaneous inputs exercising non-monotonic per-seat sequence arrival
        // (seq 9 after seq 10 on seat 0) and u32::MAX sequence on seat 1.
        (
            0,
            Order {
                sequence: 9,
                tick: 40,
                cmd: (1400, 1000, 0),
            },
        ),
        (
            1,
            Order {
                sequence: u32::MAX,
                tick: 40,
                cmd: (-1, -1, 29), // seat 1: recall from known slot 12 (action = 12 + 17 = 29)
            },
        ),
        // Ticks 41..64 are trailing quiet ticks up to terminal_tick = 64.
    ];

    Tape::from_records(7, 64, &records).expect("skirmish fixture must validate")
}

/// Deterministic all-quiet match with zero commands and `terminal_tick = 30`.
pub fn all_quiet_match() -> Tape {
    Tape::from_records(43, 30, &[]).expect("all-quiet fixture must validate")
}

/// Boundary zero-tick match (`terminal_tick = 0`, `command_count = 0`).
pub fn zero_tick_match() -> Tape {
    Tape::from_records(0, 0, &[]).expect("zero-tick fixture must validate")
}

/// Boundary full-duration `yard-session-v1` match at `MAX_MATCH_TICKS` (7,200 ticks = 240 s at 30 Hz).
pub fn max_duration_match() -> Tape {
    let records = [
        (
            0,
            Order {
                sequence: 1,
                tick: 0,
                cmd: (810, 995, 10),
            },
        ),
        (
            1,
            Order {
                sequence: 1,
                tick: 0,
                cmd: (2790, 1405, 13),
            },
        ),
        (
            0,
            Order {
                sequence: 2,
                tick: MAX_MATCH_TICKS - 1,
                cmd: (-1, -1, 26),
            },
        ),
    ];
    Tape::from_records(7, MAX_MATCH_TICKS, &records)
        .expect("7200-tick boundary fixture must validate")
}

/// Host-admissible golden two-seat tape matching `golden_two_seat_bytes()` byte-for-byte.
///
/// For `seed = 7`:
/// - Tick 0 is quiet.
/// - Tick 1 has simultaneous orders: seat 0 walks to its known clover `(810, 995)` (`action = 0`)
///   and seat 1 assigns a worker to its known opening clover slot 12 (`action = 13`).
/// - Tick 2 is quiet.
/// - Tick 3 has seat 1 recalling from its known opening clover slot 12 (`action = 29`).
/// - Tick 4 is a trailing quiet tick (`terminal_tick = 5`).
pub fn golden_two_seat_tape() -> Tape {
    let records = [
        (
            0,
            Order {
                sequence: 1,
                tick: 1,
                cmd: (810, 995, 0),
            },
        ),
        (
            1,
            Order {
                sequence: 1,
                tick: 1,
                cmd: (-1, -1, 13),
            },
        ),
        (
            1,
            Order {
                sequence: 2,
                tick: 3,
                cmd: (-1, -1, 29),
            },
        ),
    ];
    Tape::from_records(7, 5, &records).expect("golden fixture must validate")
}

/// Exact little-endian wire encoding of `golden_two_seat_tape()` (91 bytes).
#[rustfmt::skip]
pub const fn golden_two_seat_bytes() -> [u8; 91] {
    [
        // Magic: "LOTATAPE"
        b'L', b'O', b'T', b'A', b'T', b'A', b'P', b'E',
        // rules_len = 15 (LE u16)
        0x0f, 0x00,
        // rules = "yard-session-v1"
        b'y', b'a', b'r', b'd', b'-', b's', b'e', b's', b's', b'i', b'o', b'n', b'-', b'v', b'1',
        // seed = 7 (LE u32)
        0x07, 0x00, 0x00, 0x00,
        // terminal_tick = 5 (LE u32)
        0x05, 0x00, 0x00, 0x00,
        // command_count = 3 (LE u32)
        0x03, 0x00, 0x00, 0x00,
        // Record 0: seat=0, seq=1, tick=1, x=810 (0x032a), y=995 (0x03e3), action=0
        0x00,
        0x01, 0x00, 0x00, 0x00,
        0x01, 0x00, 0x00, 0x00,
        0x2a, 0x03, 0x00, 0x00,
        0xe3, 0x03, 0x00, 0x00,
        0x00,
        // Record 1: seat=1, seq=1, tick=1, x=-1, y=-1, action=13 (0x0d, assign slot 12)
        0x01,
        0x01, 0x00, 0x00, 0x00,
        0x01, 0x00, 0x00, 0x00,
        0xff, 0xff, 0xff, 0xff,
        0xff, 0xff, 0xff, 0xff,
        0x0d,
        // Record 2: seat=1, seq=2, tick=3, x=-1, y=-1, action=29 (0x1d, recall slot 12)
        0x01,
        0x02, 0x00, 0x00, 0x00,
        0x03, 0x00, 0x00, 0x00,
        0xff, 0xff, 0xff, 0xff,
        0xff, 0xff, 0xff, 0xff,
        0x1d,
    ]
}

/// Deliberately invalid wire fixtures quarantined from host-admissible recordings.
pub mod invalid {
    use crate::codec::{MAGIC, MAX_MATCH_TICKS, MAX_WIRE_FRAMES, RULES};

    /// Builds raw wire bytes with arbitrary header fields and raw record payloads.
    pub fn wire_bytes(
        rules: &[u8],
        seed: u32,
        terminal_tick: u32,
        records: &[(u8, u32, u32, i32, i32, u8)],
    ) -> Vec<u8> {
        let mut out = Vec::new();
        out.extend_from_slice(MAGIC);
        out.extend_from_slice(&(rules.len() as u16).to_le_bytes());
        out.extend_from_slice(rules);
        out.extend_from_slice(&seed.to_le_bytes());
        out.extend_from_slice(&terminal_tick.to_le_bytes());
        out.extend_from_slice(&(records.len() as u32).to_le_bytes());
        for &(seat, seq, tick, x, y, action) in records {
            out.push(seat);
            out.extend_from_slice(&seq.to_le_bytes());
            out.extend_from_slice(&tick.to_le_bytes());
            out.extend_from_slice(&x.to_le_bytes());
            out.extend_from_slice(&y.to_le_bytes());
            out.push(action);
        }
        out
    }

    /// Structurally valid 7,201-frame wire tape that violates `yard-session-v1`'s
    /// 7,200-tick match ceiling (`MAX_MATCH_TICKS + 1`).
    pub fn over_max_match_ticks_bytes() -> Vec<u8> {
        wire_bytes(RULES.as_bytes(), 7, MAX_MATCH_TICKS + 1, &[])
    }

    /// Structurally valid wire tape carrying an explicit `WAIT = (-1, -1, 0)` record.
    pub fn explicit_wait_record_bytes() -> Vec<u8> {
        wire_bytes(RULES.as_bytes(), 7, 2, &[(0, 1, 0, -1, -1, 0)])
    }

    /// Structurally valid wire tape declaring an unsupported ruleset string.
    pub fn wrong_rules_bytes() -> Vec<u8> {
        wire_bytes(b"yard-session-v2", 7, 1, &[])
    }

    /// Wire header exceeding the 65,536-frame container cap (`MAX_WIRE_FRAMES + 1`).
    pub fn over_wire_frame_limit_bytes() -> Vec<u8> {
        wire_bytes(RULES.as_bytes(), 7, MAX_WIRE_FRAMES + 1, &[])
    }
}
