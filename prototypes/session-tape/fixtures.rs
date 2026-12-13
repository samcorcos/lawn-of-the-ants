//! Deterministic two-seat recording fixtures for `prototypes/session-tape`.

use crate::codec::{Order, Tape};

/// Two-seat recording with leading, interior, and trailing quiet ticks,
/// simultaneous commands on shared ticks, and both walk and sentinel actions.
pub fn two_seat_yard_skirmish() -> Tape {
    let records = [
        // Ticks 0..2 are quiet.
        // Tick 2: simultaneous orders from both seats sharing seat-local sequence 1.
        (
            0,
            Order {
                sequence: 1,
                tick: 2,
                cmd: (1200, 900, 0),
            },
        ),
        (
            1,
            Order {
                sequence: 1,
                tick: 2,
                cmd: (2400, 1500, 0),
            },
        ),
        // Ticks 3..6 are quiet.
        // Tick 6: simultaneous boundary walk (0, 0, 0) and sentinel action (-1, -1, 1).
        (
            0,
            Order {
                sequence: 2,
                tick: 6,
                cmd: (0, 0, 0),
            },
        ),
        (
            1,
            Order {
                sequence: 2,
                tick: 6,
                cmd: (-1, -1, 1),
            },
        ),
        // Ticks 7..10 are quiet.
        // Tick 10: seat 0 only, walk + route assignment action.
        (
            0,
            Order {
                sequence: 3,
                tick: 10,
                cmd: (480, 320, 1),
            },
        ),
        // Tick 15: seat 1 only, sentinel action at upper bound 33.
        (
            1,
            Order {
                sequence: 3,
                tick: 15,
                cmd: (-1, -1, 33),
            },
        ),
        // Tick 24: seat 0 at max walk coordinates and max action.
        (
            0,
            Order {
                sequence: 10,
                tick: 24,
                cmd: (3600, 2400, 33),
            },
        ),
        // Tick 40: out-of-arrival-order sequence number (seq 9 after seq 10 on seat 0)
        // remains valid because sequences are unique per seat, not forced monotonic with tick.
        (
            0,
            Order {
                sequence: 9,
                tick: 40,
                cmd: (1800, 1200, 16),
            },
        ),
        (
            1,
            Order {
                sequence: u32::MAX,
                tick: 40,
                cmd: (900, 600, 2),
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

/// Golden two-seat tape matching `golden_two_seat_bytes()` byte-for-byte.
pub fn golden_two_seat_tape() -> Tape {
    let records = [
        (
            0,
            Order {
                sequence: 1,
                tick: 1,
                cmd: (1200, 800, 0),
            },
        ),
        (
            1,
            Order {
                sequence: 1,
                tick: 1,
                cmd: (-1, -1, 17),
            },
        ),
        (
            1,
            Order {
                sequence: 2,
                tick: 3,
                cmd: (3600, 2400, 33),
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
        // Record 0: seat=0, seq=1, tick=1, x=1200 (0x04b0), y=800 (0x0320), action=0
        0x00,
        0x01, 0x00, 0x00, 0x00,
        0x01, 0x00, 0x00, 0x00,
        0xb0, 0x04, 0x00, 0x00,
        0x20, 0x03, 0x00, 0x00,
        0x00,
        // Record 1: seat=1, seq=1, tick=1, x=-1, y=-1, action=17 (0x11)
        0x01,
        0x01, 0x00, 0x00, 0x00,
        0x01, 0x00, 0x00, 0x00,
        0xff, 0xff, 0xff, 0xff,
        0xff, 0xff, 0xff, 0xff,
        0x11,
        // Record 2: seat=1, seq=2, tick=3, x=3600 (0x0e10), y=2400 (0x0960), action=33 (0x21)
        0x01,
        0x02, 0x00, 0x00, 0x00,
        0x03, 0x00, 0x00, 0x00,
        0x10, 0x0e, 0x00, 0x00,
        0x60, 0x09, 0x00, 0x00,
        0x21,
    ]
}
