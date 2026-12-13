//! Standalone, bounded codec for authoritative two-seat Yard order tapes.
//!
//! Matches the `13937fc` `prototypes/yard/session.rs` `Order` / `Tape` layout
//! without requiring external dependencies or a live connection.

use std::collections::HashSet;
use std::fmt;

/// Rules version identifier matching `prototypes/yard/session.rs`.
pub const RULES: &str = "yard-session-v1";

/// Eight-byte magic header identifying an authoritative session tape.
pub const MAGIC: &[u8; 8] = b"LOTATAPE";

/// Fixed two-seat count matching `[Option<Order>; 2]`.
pub const SEATS: usize = 2;

/// Canonical wait command used for empty frame slots during replay.
pub const WAIT: Cmd = (-1, -1, 0);

/// Maximum valid walk X coordinate (`0..=3600`).
pub const MAX_WALK_X: i32 = 3600;

/// Maximum valid walk Y coordinate (`0..=2400`).
pub const MAX_WALK_Y: i32 = 2400;

/// Maximum valid action index (`0..=33`).
pub const MAX_ACTION: u32 = 33;

/// Wire size of one `Order` payload (`sequence: u32`, `tick: u32`, `x: i32`, `y: i32`, `action: u8`).
pub const ORDER_WIRE_BYTES: usize = 17;

/// Wire size of one tape record (`seat: u8` + `ORDER_WIRE_BYTES`).
pub const RECORD_BYTES: usize = 1 + ORDER_WIRE_BYTES;

/// Maximum allowed length in bytes of the UTF-8 rules version string.
pub const MAX_RULES_LEN: usize = 64;

/// Maximum committed frames (`terminal_tick`) allowed in a single tape.
///
/// At 30 Hz this covers ~36.4 minutes (well above the 7,200-tick Yard match cap)
/// while bounding `Vec<Frame>` to `65_536 * size_of::<Frame>()` (~3.0 MiB).
pub const MAX_FRAMES: u32 = 65_536;

/// Maximum command records allowed in a single tape (`2 * MAX_FRAMES`).
pub const MAX_COMMANDS: u32 = MAX_FRAMES * (SEATS as u32);

/// Fixed header bytes excluding the variable-length rules string:
/// `magic(8) + rules_len(2) + seed(4) + terminal_tick(4) + command_count(4)`.
pub const HEADER_BASE_BYTES: usize = 8 + 2 + 4 + 4 + 4;

/// Hard upper bound on serialized input length checked before any allocation.
pub const MAX_INPUT_BYTES: usize =
    HEADER_BASE_BYTES + MAX_RULES_LEN + (MAX_COMMANDS as usize) * RECORD_BYTES;

/// Command tuple `(x, y, action)` matching `prototypes/yard/engine.rs`.
pub type Cmd = (i32, i32, u32);

/// Canonical per-tick frame indexed by seat (`0` then `1`). `None` means `WAIT`.
pub type Frame = [Option<Order>; SEATS];

/// Validation and codec rejection reasons.
///
/// All errors are returned atomically before allocating frames or emitting commands.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reject {
    Truncated,
    MalformedHeader,
    WrongRules,
    ExcessLength,
    InvalidSeat,
    InvalidAction,
    MalformedCoords,
    TickOutOfBounds,
    TickMismatch,
    Reordered,
    DuplicateSequence,
}

impl fmt::Display for Reject {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let msg = match self {
            Self::Truncated => "truncated tape header or frame record",
            Self::MalformedHeader => "invalid tape magic header",
            Self::WrongRules => "incompatible tape rules version",
            Self::ExcessLength => "tape exceeds bounded byte, frame, or command limits",
            Self::InvalidSeat => "seat index outside 0..=1",
            Self::InvalidAction => "command action index exceeds maximum (33)",
            Self::MalformedCoords => "malformed coordinates or explicit WAIT order",
            Self::TickOutOfBounds => "order tick meets or exceeds terminal_tick",
            Self::TickMismatch => "in-memory frame order tick does not match frame index",
            Self::Reordered => "non-monotonic tick or out-of-order/duplicate seat in frame",
            Self::DuplicateSequence => "duplicate sequence number on the same seat",
        };
        f.write_str(msg)
    }
}

impl std::error::Error for Reject {}

/// Single committed seat command matching `prototypes/yard/session.rs::Order`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Order {
    pub sequence: u32,
    pub tick: u32,
    pub cmd: Cmd,
}

/// Validates a non-wait command tuple against `session.rs` bounds.
///
/// Walk coordinates must lie within `(0..=3600, 0..=2400)` for `action <= 33`.
/// Non-walk actions (`action in 1..=33`) may alternatively use the `(-1, -1)` sentinel.
/// Explicit `WAIT = (-1, -1, 0)` is rejected because quiet slots are encoded as `None`.
pub fn validate_cmd((x, y, action): Cmd) -> Result<(), Reject> {
    if action > MAX_ACTION {
        return Err(Reject::InvalidAction);
    }
    let walk = (0..=MAX_WALK_X).contains(&x) && (0..=MAX_WALK_Y).contains(&y);
    if !walk && ((x, y) != (-1, -1) || action == 0) {
        return Err(Reject::MalformedCoords);
    }
    Ok(())
}

impl Order {
    /// Encodes this order into the exact 17-byte little-endian `session.rs` packet layout.
    pub fn encode_wire(&self) -> Result<[u8; ORDER_WIRE_BYTES], Reject> {
        validate_cmd(self.cmd)?;
        let (x, y, action) = self.cmd;
        let action_byte = u8::try_from(action).map_err(|_| Reject::InvalidAction)?;
        let mut out = [0u8; ORDER_WIRE_BYTES];
        out[0..4].copy_from_slice(&self.sequence.to_le_bytes());
        out[4..8].copy_from_slice(&self.tick.to_le_bytes());
        out[8..12].copy_from_slice(&x.to_le_bytes());
        out[12..16].copy_from_slice(&y.to_le_bytes());
        out[16] = action_byte;
        Ok(out)
    }

    /// Decodes a 17-byte little-endian `session.rs` order packet.
    pub fn decode_wire(bytes: &[u8]) -> Result<Self, Reject> {
        if bytes.len() < ORDER_WIRE_BYTES {
            return Err(Reject::Truncated);
        }
        if bytes.len() > ORDER_WIRE_BYTES {
            return Err(Reject::ExcessLength);
        }
        let word = |at: usize| -> [u8; 4] { bytes[at..at + 4].try_into().unwrap() };
        let sequence = u32::from_le_bytes(word(0));
        let tick = u32::from_le_bytes(word(4));
        let x = i32::from_le_bytes(word(8));
        let y = i32::from_le_bytes(word(12));
        let action = u32::from(bytes[16]);
        let cmd = (x, y, action);
        validate_cmd(cmd)?;
        Ok(Self {
            sequence,
            tick,
            cmd,
        })
    }
}

/// Authoritative canonical order tape with seed, rules version, and committed frames.
///
/// Quiet ticks (leading, interior, and trailing up to `terminal_tick`) are preserved
/// by `frames.len()`, without storing private views or player identifiers.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tape {
    pub rules: &'static str,
    pub seed: u32,
    pub frames: Vec<Frame>,
}

impl Tape {
    /// Constructs and atomically validates a `Tape` from canonical frames.
    pub fn new(seed: u32, frames: Vec<Frame>) -> Result<Self, Reject> {
        let tape = Self {
            rules: RULES,
            seed,
            frames,
        };
        tape.validate()?;
        Ok(tape)
    }

    /// Constructs a `Tape` from canonical `(seat, Order)` records and a `terminal_tick` count.
    ///
    /// Rejects bounds violations, invalid seats/commands, out-of-order ticks/seats,
    /// and per-seat duplicate sequences before allocating `frames`.
    pub fn from_records(
        seed: u32,
        terminal_tick: u32,
        records: &[(u8, Order)],
    ) -> Result<Self, Reject> {
        if terminal_tick > MAX_FRAMES || records.len() > MAX_COMMANDS as usize {
            return Err(Reject::ExcessLength);
        }
        if (records.len() as u64) > u64::from(terminal_tick) * (SEATS as u64) {
            return Err(Reject::ExcessLength);
        }

        let mut seen_sequences = [HashSet::new(), HashSet::new()];
        let mut prev: Option<(u32, u8)> = None;
        for &(seat, order) in records {
            if usize::from(seat) >= SEATS {
                return Err(Reject::InvalidSeat);
            }
            validate_cmd(order.cmd)?;
            if order.tick >= terminal_tick {
                return Err(Reject::TickOutOfBounds);
            }
            if let Some((prev_tick, prev_seat)) = prev
                && (order.tick < prev_tick || (order.tick == prev_tick && seat <= prev_seat))
            {
                return Err(Reject::Reordered);
            }
            if !seen_sequences[usize::from(seat)].insert(order.sequence) {
                return Err(Reject::DuplicateSequence);
            }
            prev = Some((order.tick, seat));
        }

        let mut frames = vec![[None, None]; terminal_tick as usize];
        for &(seat, order) in records {
            frames[order.tick as usize][usize::from(seat)] = Some(order);
        }
        Ok(Self {
            rules: RULES,
            seed,
            frames,
        })
    }

    /// Total committed frame count (`frames.len()`), preserving trailing quiet ticks.
    pub fn terminal_tick(&self) -> u32 {
        u32::try_from(self.frames.len()).unwrap_or(u32::MAX)
    }

    /// Counts non-wait `Order` entries across all committed frames.
    pub fn command_count(&self) -> usize {
        self.frames
            .iter()
            .flat_map(|frame| frame.iter())
            .filter(|slot| slot.is_some())
            .count()
    }

    /// Validates all tape invariants atomically, returning the non-wait command count.
    pub fn validate(&self) -> Result<usize, Reject> {
        if self.rules != RULES {
            return Err(Reject::WrongRules);
        }
        if self.frames.len() > MAX_FRAMES as usize {
            return Err(Reject::ExcessLength);
        }

        let mut seen_sequences = [HashSet::new(), HashSet::new()];
        let mut command_count: usize = 0;

        for (tick_idx, frame) in self.frames.iter().enumerate() {
            let expected_tick = tick_idx as u32;
            for (seat, slot) in frame.iter().enumerate() {
                if let Some(order) = slot {
                    validate_cmd(order.cmd)?;
                    if order.tick != expected_tick {
                        return Err(Reject::TickMismatch);
                    }
                    if !seen_sequences[seat].insert(order.sequence) {
                        return Err(Reject::DuplicateSequence);
                    }
                    command_count += 1;
                    if command_count > MAX_COMMANDS as usize {
                        return Err(Reject::ExcessLength);
                    }
                }
            }
        }

        Ok(command_count)
    }

    /// Serializes this tape into canonical binary wire bytes after full validation.
    pub fn encode(&self) -> Result<Vec<u8>, Reject> {
        let command_count = self.validate()?;
        let rules_bytes = self.rules.as_bytes();
        let rules_len = u16::try_from(rules_bytes.len()).map_err(|_| Reject::ExcessLength)?;
        if rules_bytes.len() > MAX_RULES_LEN {
            return Err(Reject::ExcessLength);
        }

        let terminal_tick = self.frames.len() as u32;
        let command_count_u32 = u32::try_from(command_count).map_err(|_| Reject::ExcessLength)?;
        let total_len = HEADER_BASE_BYTES + rules_bytes.len() + command_count * RECORD_BYTES;
        if total_len > MAX_INPUT_BYTES {
            return Err(Reject::ExcessLength);
        }

        let mut out = Vec::with_capacity(total_len);
        out.extend_from_slice(MAGIC);
        out.extend_from_slice(&rules_len.to_le_bytes());
        out.extend_from_slice(rules_bytes);
        out.extend_from_slice(&self.seed.to_le_bytes());
        out.extend_from_slice(&terminal_tick.to_le_bytes());
        out.extend_from_slice(&command_count_u32.to_le_bytes());

        for frame in &self.frames {
            for (seat, slot) in frame.iter().enumerate() {
                if let Some(order) = slot {
                    out.push(seat as u8);
                    out.extend_from_slice(&order.encode_wire()?);
                }
            }
        }
        debug_assert_eq!(out.len(), total_len);
        Ok(out)
    }

    /// Atomically decodes and validates a binary tape without allocating frames on error.
    pub fn decode(bytes: &[u8]) -> Result<Self, Reject> {
        if bytes.len() > MAX_INPUT_BYTES {
            return Err(Reject::ExcessLength);
        }
        if bytes.len() < 10 {
            return Err(Reject::Truncated);
        }
        if &bytes[0..8] != MAGIC {
            return Err(Reject::MalformedHeader);
        }

        let rules_len = usize::from(u16::from_le_bytes([bytes[8], bytes[9]]));
        if rules_len > MAX_RULES_LEN {
            return Err(Reject::ExcessLength);
        }
        let header_len = HEADER_BASE_BYTES + rules_len;
        if bytes.len() < header_len {
            return Err(Reject::Truncated);
        }

        let rules_end = 10 + rules_len;
        if &bytes[10..rules_end] != RULES.as_bytes() {
            return Err(Reject::WrongRules);
        }

        let word = |at: usize| -> [u8; 4] { bytes[at..at + 4].try_into().unwrap() };
        let seed = u32::from_le_bytes(word(rules_end));
        let terminal_tick = u32::from_le_bytes(word(rules_end + 4));
        let command_count = u32::from_le_bytes(word(rules_end + 8));

        if terminal_tick > MAX_FRAMES || command_count > MAX_COMMANDS {
            return Err(Reject::ExcessLength);
        }
        if u64::from(command_count) > u64::from(terminal_tick) * (SEATS as u64) {
            return Err(Reject::ExcessLength);
        }

        let expected_len = header_len + (command_count as usize) * RECORD_BYTES;
        if bytes.len() < expected_len {
            return Err(Reject::Truncated);
        }
        if bytes.len() > expected_len {
            return Err(Reject::ExcessLength);
        }

        let records_bytes = &bytes[header_len..expected_len];
        let mut seen_sequences = [HashSet::new(), HashSet::new()];
        let mut prev: Option<(u32, u8)> = None;

        // Pass 1: validate every record before allocating `frames`.
        for chunk in records_bytes.chunks_exact(RECORD_BYTES) {
            let seat = chunk[0];
            if usize::from(seat) >= SEATS {
                return Err(Reject::InvalidSeat);
            }
            let order = Order::decode_wire(&chunk[1..])?;
            if order.tick >= terminal_tick {
                return Err(Reject::TickOutOfBounds);
            }
            if let Some((prev_tick, prev_seat)) = prev
                && (order.tick < prev_tick || (order.tick == prev_tick && seat <= prev_seat))
            {
                return Err(Reject::Reordered);
            }
            if !seen_sequences[usize::from(seat)].insert(order.sequence) {
                return Err(Reject::DuplicateSequence);
            }
            prev = Some((order.tick, seat));
        }

        // Pass 2: all validation passed; materialize canonical dense frames with explicit gaps.
        let mut frames = vec![[None, None]; terminal_tick as usize];
        for chunk in records_bytes.chunks_exact(RECORD_BYTES) {
            let seat = usize::from(chunk[0]);
            let order = Order::decode_wire(&chunk[1..]).expect("validated in pass 1");
            frames[order.tick as usize][seat] = Some(order);
        }

        Ok(Self {
            rules: RULES,
            seed,
            frames,
        })
    }

    /// Validates the entire tape first, then emits `[left_cmd, right_cmd]` for ticks `0..terminal_tick`.
    ///
    /// Quiet slots map to `WAIT = (-1, -1, 0)`, matching `session.rs::apply`.
    pub fn replay_with<F>(&self, mut apply_frame: F) -> Result<(), Reject>
    where
        F: FnMut(u32, [Cmd; SEATS]),
    {
        self.validate()?;
        for (tick, frame) in self.frames.iter().enumerate() {
            let cmds = frame.map(|slot| slot.map_or(WAIT, |order| order.cmd));
            apply_frame(tick as u32, cmds);
        }
        Ok(())
    }
}

/// Atomically decodes and validates `bytes` before emitting any frame commands.
pub fn decode_and_apply<F>(bytes: &[u8], apply_frame: F) -> Result<Tape, Reject>
where
    F: FnMut(u32, [Cmd; SEATS]),
{
    let tape = Tape::decode(bytes)?;
    tape.replay_with(apply_frame)?;
    Ok(tape)
}
