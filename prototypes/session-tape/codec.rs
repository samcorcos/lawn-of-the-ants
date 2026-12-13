//! Standalone, bounded codec for authoritative two-seat Yard order tapes.
//!
//! Separates version-agnostic structural wire parsing (`ParsedTape::parse`)
//! from authoritative `yard-session-v1` ruleset validation (`Tape::from_parsed`
//! and `Tape::decode`), remaining completely independent of the game engine.

use std::collections::HashSet;
use std::fmt;

/// Rules version identifier matching `prototypes/yard/session.rs` (`13937fc`).
pub const RULES: &str = "yard-session-v1";

/// Eight-byte magic header identifying an authoritative session tape.
pub const MAGIC: &[u8; 8] = b"LOTATAPE";

/// Fixed two-seat count matching `[Option<Order>; 2]`.
pub const SEATS: usize = 2;

/// Canonical wait command used for empty frame slots during replay.
pub const WAIT: Cmd = (-1, -1, 0);

/// Authoritative simulation tick rate (30 Hz) for `yard-session-v1`.
pub const MATCH_HZ: u32 = 30;

/// Maximum match duration in seconds (`DURATION = 240`) for `yard-session-v1`.
pub const MATCH_DURATION_SECS: u32 = 240;

/// Maximum committed frames (`terminal_tick`) allowed under `yard-session-v1` (`7_200`).
pub const MAX_MATCH_TICKS: u32 = MATCH_DURATION_SECS * MATCH_HZ;

/// Maximum command records allowed under `yard-session-v1` (`2 * MAX_MATCH_TICKS`).
pub const MAX_MATCH_COMMANDS: u32 = MAX_MATCH_TICKS * (SEATS as u32);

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

/// Maximum allowed length in bytes of the wire rules version field.
pub const MAX_RULES_LEN: usize = 64;

/// Structural container upper bound on `terminal_tick` checked before allocation.
///
/// Structural parsing allows up to 65,536 frames across ruleset versions so future
/// rulesets can share the `LOTATAPE` container, while `yard-session-v1` authoritative
/// validation enforces `terminal_tick <= MAX_MATCH_TICKS` (7,200).
pub const MAX_WIRE_FRAMES: u32 = 65_536;

/// Structural container upper bound on `command_count` (`2 * MAX_WIRE_FRAMES`).
pub const MAX_WIRE_COMMANDS: u32 = MAX_WIRE_FRAMES * (SEATS as u32);

/// Fixed header bytes excluding the variable-length rules string:
/// `magic(8) + rules_len(2) + seed(4) + terminal_tick(4) + command_count(4)`.
pub const HEADER_BASE_BYTES: usize = 8 + 2 + 4 + 4 + 4;

/// Hard upper bound on serialized wire input length checked before any allocation.
pub const MAX_INPUT_BYTES: usize =
    HEADER_BASE_BYTES + MAX_RULES_LEN + (MAX_WIRE_COMMANDS as usize) * RECORD_BYTES;

/// Command tuple `(x, y, action)` matching `prototypes/yard/engine.rs`.
pub type Cmd = (i32, i32, u32);

/// Canonical per-tick frame indexed by seat (`0` then `1`). `None` means `WAIT`.
pub type Frame = [Option<Order>; SEATS];

/// Validation and replay rejection reasons.
///
/// Structural and `yard-session-v1` errors are returned before allocating frames,
/// initializing scratch state, or emitting commands. Mid-stream consumer rejections
/// (`PostTerminalFrames`, `ConsumerRejected`) abort disposable scratch replay before
/// committing to live state.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reject {
    Truncated,
    MalformedHeader,
    WrongRules,
    ExcessLength,
    ExceedsMaxTicks,
    InvalidSeat,
    InvalidAction,
    MalformedCoords,
    TickOutOfBounds,
    TickMismatch,
    Reordered,
    DuplicateSequence,
    PostTerminalFrames,
    ConsumerRejected,
}

impl fmt::Display for Reject {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let msg = match self {
            Self::Truncated => "truncated tape header or frame record",
            Self::MalformedHeader => "invalid tape magic header",
            Self::WrongRules => "incompatible tape rules version",
            Self::ExcessLength => "tape exceeds bounded wire byte, frame, or command limits",
            Self::ExceedsMaxTicks => "tape exceeds yard-session-v1 7,200-tick match maximum",
            Self::InvalidSeat => "seat index outside 0..=1",
            Self::InvalidAction => "command action index exceeds maximum (33)",
            Self::MalformedCoords => "malformed coordinates or explicit WAIT order",
            Self::TickOutOfBounds => "order tick meets or exceeds terminal_tick",
            Self::TickMismatch => "in-memory frame order tick does not match frame index",
            Self::Reordered => "non-monotonic tick or out-of-order/duplicate seat in frame",
            Self::DuplicateSequence => "duplicate sequence number on the same seat",
            Self::PostTerminalFrames => "tape contains frames after consumer terminal state",
            Self::ConsumerRejected => "consumer rejected a command frame during scratch replay",
        };
        f.write_str(msg)
    }
}

impl std::error::Error for Reject {}

/// Consumer status returned after stepping one frame in disposable scratch state.
///
/// Because the codec is independent of the game engine, it validates the
/// `0..=7_200` ruleset frame ceiling without simulating `World` rules.
/// During `replay_checked`, the consumer steps a disposable scratch state and
/// returns `StepOutcome::Terminal` when `end != 0` or `StepOutcome::Reject` if
/// an engine rule rejects a frame (such as `UnknownSite`), preventing live commit.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StepOutcome {
    /// Match remains active after applying this frame (`end == 0`).
    Continue,
    /// Match reached a terminal state on this frame (`end != 0`).
    Terminal,
    /// Consumer engine rejected a command in this frame (for example `UnknownSite`).
    Reject,
}

/// Single committed seat command matching `prototypes/yard/session.rs::Order`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Order {
    pub sequence: u32,
    pub tick: u32,
    pub cmd: Cmd,
}

/// Raw wire command record decoded during structural parsing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WireRecord {
    pub seat: u8,
    pub sequence: u32,
    pub tick: u32,
    pub x: i32,
    pub y: i32,
    pub action: u8,
}

impl WireRecord {
    fn decode_raw(bytes: &[u8]) -> Result<Self, Reject> {
        if bytes.len() < RECORD_BYTES {
            return Err(Reject::Truncated);
        }
        if bytes.len() > RECORD_BYTES {
            return Err(Reject::ExcessLength);
        }
        let word = |at: usize| -> [u8; 4] { bytes[at..at + 4].try_into().unwrap() };
        Ok(Self {
            seat: bytes[0],
            sequence: u32::from_le_bytes(word(1)),
            tick: u32::from_le_bytes(word(5)),
            x: i32::from_le_bytes(word(9)),
            y: i32::from_le_bytes(word(13)),
            action: bytes[17],
        })
    }
}

/// Structurally parsed `LOTATAPE` container, decoupled from `yard-session-v1` rules.
///
/// Structural parsing enforces framing, container memory bounds (`MAX_WIRE_FRAMES`,
/// `MAX_WIRE_COMMANDS`, `MAX_INPUT_BYTES`), exact byte length, seat bounds (`0..=1`),
/// `tick < terminal_tick`, canonical `(tick, seat)` ordering, and per-seat sequence
/// uniqueness. It deliberately does *not* enforce `yard-session-v1` ruleset identity,
/// the 7,200-tick match ceiling, or command coordinate/action bounds.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedTape {
    pub rules: Vec<u8>,
    pub seed: u32,
    pub terminal_tick: u32,
    pub records: Vec<WireRecord>,
}

impl ParsedTape {
    /// Parses a binary `LOTATAPE` wire buffer into a structurally valid container.
    ///
    /// Performs header, length, and record-framing checks before allocating `records`.
    pub fn parse(bytes: &[u8]) -> Result<Self, Reject> {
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
        let word = |at: usize| -> [u8; 4] { bytes[at..at + 4].try_into().unwrap() };
        let seed = u32::from_le_bytes(word(rules_end));
        let terminal_tick = u32::from_le_bytes(word(rules_end + 4));
        let command_count = u32::from_le_bytes(word(rules_end + 8));

        if terminal_tick > MAX_WIRE_FRAMES || command_count > MAX_WIRE_COMMANDS {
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

        // Pass 1: validate container invariants before allocating `records`.
        for chunk in records_bytes.chunks_exact(RECORD_BYTES) {
            let rec = WireRecord::decode_raw(chunk)?;
            check_record_framing(
                rec.seat,
                rec.tick,
                rec.sequence,
                terminal_tick,
                &mut prev,
                &mut seen_sequences,
            )?;
        }

        // Pass 2: materialize structurally valid wire records.
        let mut records = Vec::with_capacity(command_count as usize);
        for chunk in records_bytes.chunks_exact(RECORD_BYTES) {
            records.push(WireRecord::decode_raw(chunk).expect("validated in pass 1"));
        }

        Ok(Self {
            rules: bytes[10..rules_end].to_vec(),
            seed,
            terminal_tick,
            records,
        })
    }
}

fn check_record_framing(
    seat: u8,
    tick: u32,
    sequence: u32,
    terminal_tick: u32,
    prev: &mut Option<(u32, u8)>,
    seen_sequences: &mut [HashSet<u32>; SEATS],
) -> Result<(), Reject> {
    if usize::from(seat) >= SEATS {
        return Err(Reject::InvalidSeat);
    }
    if tick >= terminal_tick {
        return Err(Reject::TickOutOfBounds);
    }
    if let Some((prev_tick, prev_seat)) = *prev
        && (tick < prev_tick || (tick == prev_tick && seat <= prev_seat))
    {
        return Err(Reject::Reordered);
    }
    if !seen_sequences[usize::from(seat)].insert(sequence) {
        return Err(Reject::DuplicateSequence);
    }
    *prev = Some((tick, seat));
    Ok(())
}

/// Validates a non-wait command tuple against `yard-session-v1` bounds.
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
/// For `yard-session-v1`, `frames.len()` is bounded to `0..=MAX_MATCH_TICKS` (7,200).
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

    /// Validates a structurally parsed `ParsedTape` against `yard-session-v1` rules
    /// and materializes the canonical dense `Tape` only if every check passes.
    pub fn from_parsed(parsed: &ParsedTape) -> Result<Self, Reject> {
        if parsed.rules.as_slice() != RULES.as_bytes() {
            return Err(Reject::WrongRules);
        }
        if parsed.terminal_tick > MAX_WIRE_FRAMES {
            return Err(Reject::ExcessLength);
        }
        if parsed.terminal_tick > MAX_MATCH_TICKS {
            return Err(Reject::ExceedsMaxTicks);
        }
        if parsed.records.len() > MAX_MATCH_COMMANDS as usize
            || (parsed.records.len() as u64) > u64::from(parsed.terminal_tick) * (SEATS as u64)
        {
            return Err(Reject::ExcessLength);
        }

        let mut seen_sequences = [HashSet::new(), HashSet::new()];
        let mut prev: Option<(u32, u8)> = None;
        for rec in &parsed.records {
            check_record_framing(
                rec.seat,
                rec.tick,
                rec.sequence,
                parsed.terminal_tick,
                &mut prev,
                &mut seen_sequences,
            )?;
            validate_cmd((rec.x, rec.y, u32::from(rec.action)))?;
        }

        let mut frames = vec![[None, None]; parsed.terminal_tick as usize];
        for rec in &parsed.records {
            frames[rec.tick as usize][usize::from(rec.seat)] = Some(Order {
                sequence: rec.sequence,
                tick: rec.tick,
                cmd: (rec.x, rec.y, u32::from(rec.action)),
            });
        }
        Ok(Self {
            rules: RULES,
            seed: parsed.seed,
            frames,
        })
    }

    /// Constructs a `Tape` from canonical `(seat, Order)` records and a `terminal_tick` count.
    ///
    /// Rejects wire bounds, ruleset tick limits (`> 7_200`), invalid seats/commands,
    /// out-of-order ticks/seats, and per-seat duplicate sequences before allocating `frames`.
    pub fn from_records(
        seed: u32,
        terminal_tick: u32,
        records: &[(u8, Order)],
    ) -> Result<Self, Reject> {
        if terminal_tick > MAX_WIRE_FRAMES || records.len() > MAX_WIRE_COMMANDS as usize {
            return Err(Reject::ExcessLength);
        }
        if terminal_tick > MAX_MATCH_TICKS || records.len() > MAX_MATCH_COMMANDS as usize {
            return Err(Reject::ExceedsMaxTicks);
        }
        if (records.len() as u64) > u64::from(terminal_tick) * (SEATS as u64) {
            return Err(Reject::ExcessLength);
        }

        let mut seen_sequences = [HashSet::new(), HashSet::new()];
        let mut prev: Option<(u32, u8)> = None;
        for &(seat, order) in records {
            check_record_framing(
                seat,
                order.tick,
                order.sequence,
                terminal_tick,
                &mut prev,
                &mut seen_sequences,
            )?;
            validate_cmd(order.cmd)?;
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

    /// Validates all `yard-session-v1` tape invariants atomically, returning the command count.
    pub fn validate(&self) -> Result<usize, Reject> {
        if self.rules != RULES {
            return Err(Reject::WrongRules);
        }
        if self.frames.len() > MAX_WIRE_FRAMES as usize {
            return Err(Reject::ExcessLength);
        }
        if self.frames.len() > MAX_MATCH_TICKS as usize {
            return Err(Reject::ExceedsMaxTicks);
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
                    if command_count > MAX_MATCH_COMMANDS as usize {
                        return Err(Reject::ExceedsMaxTicks);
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

    /// Atomically parses wire structure and validates `yard-session-v1` invariants.
    ///
    /// Never allocates `frames` if structural parsing or authoritative validation fails.
    pub fn decode(bytes: &[u8]) -> Result<Self, Reject> {
        let parsed = ParsedTape::parse(bytes)?;
        Self::from_parsed(&parsed)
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

    /// Validates the entire tape, replays all frames into a disposable scratch
    /// state created by `init_scratch(self.seed)`, and invokes `commit(scratch)`
    /// only when every frame passes without `PostTerminalFrames` or `ConsumerRejected`.
    ///
    /// Returns `Ok(Some(committed_ticks))` if the consumer reports `StepOutcome::Terminal`
    /// on the final committed frame, `Err(Reject::PostTerminalFrames)` if frames remain
    /// after a terminal frame, `Err(Reject::ConsumerRejected)` if the consumer returns
    /// `StepOutcome::Reject`, or `Ok(None)` if the tape ends before termination.
    /// On any error, `commit` is never called and live state remains untouched.
    pub fn replay_checked<S, Init, Step, Commit>(
        &self,
        init_scratch: Init,
        mut step_scratch: Step,
        commit: Commit,
    ) -> Result<Option<u32>, Reject>
    where
        Init: FnOnce(u32) -> S,
        Step: FnMut(&mut S, u32, [Cmd; SEATS]) -> StepOutcome,
        Commit: FnOnce(S),
    {
        self.validate()?;
        let mut scratch = init_scratch(self.seed);
        let total = self.frames.len();
        let mut ended_at = None;
        for (tick, frame) in self.frames.iter().enumerate() {
            let cmds = frame.map(|slot| slot.map_or(WAIT, |order| order.cmd));
            match step_scratch(&mut scratch, tick as u32, cmds) {
                StepOutcome::Continue => {}
                StepOutcome::Terminal => {
                    if tick + 1 < total {
                        return Err(Reject::PostTerminalFrames);
                    }
                    ended_at = Some((tick + 1) as u32);
                }
                StepOutcome::Reject => return Err(Reject::ConsumerRejected),
            }
        }
        commit(scratch);
        Ok(ended_at)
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

/// Atomically decodes and validates `bytes`, replays into disposable scratch state,
/// and invokes `commit` only if decoding, ruleset validation, and consumer checks pass.
///
/// On decode or ruleset validation errors, neither `init_scratch` nor `commit` is called.
/// On `Reject::PostTerminalFrames` or `Reject::ConsumerRejected`, the scratch state is
/// dropped and `commit` is never called, leaving live state untouched.
pub fn decode_and_replay_checked<S, Init, Step, Commit>(
    bytes: &[u8],
    init_scratch: Init,
    step_scratch: Step,
    commit: Commit,
) -> Result<(Tape, Option<u32>), Reject>
where
    Init: FnOnce(u32) -> S,
    Step: FnMut(&mut S, u32, [Cmd; SEATS]) -> StepOutcome,
    Commit: FnOnce(S),
{
    let tape = Tape::decode(bytes)?;
    let ended_at = tape.replay_checked(init_scratch, step_scratch, commit)?;
    Ok((tape, ended_at))
}
