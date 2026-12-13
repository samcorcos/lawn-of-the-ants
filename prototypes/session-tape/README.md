# Session Tape Codec Prototype

Standalone Rust codec and deterministic two-seat recording fixtures for Issue #49, matching the `Order`, `Cmd`, `RULES`, and `Tape` wire contract in `prototypes/yard/session.rs` (`13937fc`) without depending on the game engine, external crates, or a live network connection.

## Files

- `codec.rs`: Two-stage wire container parser (`ParsedTape::parse`) and authoritative `yard-session-v1` validator/codec (`Tape`, `Order`, `StepOutcome`), plus atomic replay helpers (`decode_and_apply`, `decode_and_replay_checked`).
- `fixtures.rs`: Host-admissible `seed = 7` two-seat recordings (`two_seat_yard_skirmish`, `all_quiet_match`, `zero_tick_match`, `max_duration_match`, `golden_two_seat_tape`, `golden_two_seat_bytes`) and a separate `invalid` module for quarantined invalid wire fixtures.
- `lib.rs`: Module root and unit tests covering wire compatibility, structural vs. authoritative separation, 7,200 vs. 7,201 tick bounds, transactional early-terminal/consumer-rejection handling, and atomic rejection.
- `yard_roundtrip.rs`: Integration test module (for Issue #73) that appends cleanly to an unmodified `prototypes/yard/session.rs` from a supplied local Yard source tree (`eebf9f8`) via `--extern session_tape` without copying the engine. Verifies two-seat `rival::decide` matches (`seed = 7`, `seed = 43`) with idle frames, `action = 33`, authority rejections (`WrongSession`, `Malformed`, `TooEarly`, `Late`, `UnknownSite`, `Duplicate`, `Occupied`, `Closed`), mid-match `reconnect` views/pending orders, a future order canceled across real match termination (`Receipt::Canceled`), binary `LOTATAPE` round-trip matching filtered views and canonical orders at every tick, and atomic rejection of post-terminal frames (`PostTerminalFrames`), `UnknownSite` consumer rejections (`ConsumerRejected`), and invalid wire tapes.

## Structural Parsing vs. Authoritative Validation

The codec explicitly separates version-agnostic wire framing from `yard-session-v1` ruleset validation while keeping zero dependency on `World`:

1. **Structural Wire Parsing (`ParsedTape::parse`)**:
   - Checks `MAGIC` (`b"LOTATAPE"`), `rules_len <= MAX_RULES_LEN` (`64`), `MAX_INPUT_BYTES`, `MAX_WIRE_FRAMES` (`65_536`), `MAX_WIRE_COMMANDS` (`131_072`), `command_count <= 2 * terminal_tick`, and exact byte length (`Truncated` vs. `ExcessLength`).
   - Validates container record invariants (`seat` in `0..=1`, `tick < terminal_tick`, canonical `(tick, seat)` ordering, and per-seat sequence uniqueness) before allocating `records`.
   - Does **not** interpret `rules`, match tick caps, or command coordinates/actions.
2. **Authoritative Ruleset Validation (`Tape::from_parsed` / `Tape::decode`)**:
   - Requires `rules == "yard-session-v1"`.
   - Enforces the `yard-session-v1` match duration ceiling (`MAX_MATCH_TICKS = 7_200` ticks = `240 s` at `30 Hz`, `MAX_MATCH_COMMANDS = 14_400`), rejecting impossible lengths such as `7_201` frames with `Reject::ExceedsMaxTicks` even though they fit inside the `65_536`-frame structural wire container.
   - Validates every command against `yard-session-v1` bounds (`action <= 33`, `(x, y)` in `0..=3600 x 0..=2400` or `(-1, -1)` sentinel with `action > 0`, rejecting explicit `WAIT = (-1, -1, 0)`).

## Early Terminal States & Consumer Handling

Because `session-tape` stays independent of the game engine (`World`), it cannot evaluate fog-of-war discovery (`UnknownSite`) or game-rule termination (`end != 0`) from orders alone:

- Under `yard-session-v1`, a match can end at any `terminal_tick` in `0..=7_200` (early brood victory or starvation, sunset at `7_200`, or an empty `0`-tick snapshot). Once `Session` reaches `end != 0`, it stops committing frames (`Session::advance` and `Session::submit` return `Closed`), and future admitted orders become `Receipt::Canceled`.
- On the consumer side, `Tape::replay_with` / `decode_and_apply` emit all `0..terminal_tick` frames (with `WAIT` on quiet slots) only after structural and `yard-session-v1` validation passes, without evaluating engine (`World`) rules.
- When engine-level terminal or command validation is required before mutating live state, consumers use `Tape::replay_checked(init_scratch, step_scratch, commit)` or `decode_and_replay_checked(bytes, init_scratch, step_scratch, commit)`:
  - `init_scratch(seed)` is called only after structural and `yard-session-v1` validation succeeds; `step_scratch(&mut scratch, tick, cmds)` replays into that disposable scratch state.
  - Returning `StepOutcome::Terminal` on the final frame (`tick + 1 == terminal_tick`) confirms an exact early terminal tape and calls `commit(scratch)` (`Ok(Some(terminal_tick))`).
  - Returning `StepOutcome::Continue` on all frames commits `scratch` and returns `Ok(None)`.
  - Returning `StepOutcome::Terminal` with remaining frames (`tick + 1 < terminal_tick`) halts immediately with `Err(Reject::PostTerminalFrames)`, drops `scratch`, and never calls `commit`.
  - Returning `StepOutcome::Reject` on any frame (for example `UnknownSite`) halts immediately with `Err(Reject::ConsumerRejected)`, drops `scratch`, and never calls `commit`.
  - On any decode, validation, early-terminal, or consumer error, `commit` is never called and the live state remains unchanged.

## Host-Admissible Fixtures (`seed = 7`)

In `layout::sites(7)` (`13937fc`), seat 0's initially visible clover is **slot 9** at `(810, 995)` (`action 10` assign, `action 26` recall) and seat 1's initially visible clover is **slot 12** at `(2790, 1405)` (`action 13` assign, `action 29` recall). Both `golden_two_seat_tape` and `two_seat_yard_skirmish` use only those public observations and coordinate exploration orders `(x, y, 0)`. Deliberately invalid wire tapes (including the `7_201`-frame tape and explicit `WAIT` wire records) live exclusively in `fixtures::invalid`.

## Memory Bounds

Checked before allocating `Vec<Frame>`:

- `MAX_RULES_LEN = 64` bytes
- `MAX_WIRE_FRAMES = 65_536` (`3,145,728` bytes max structural frame budget)
- `MAX_MATCH_TICKS = 7_200` (`yard-session-v1` ceiling, bounding `Tape::frames` to `7_200 * 48 = 345,600` bytes)
- `MAX_WIRE_COMMANDS = 131_072` (`2 * MAX_WIRE_FRAMES`, plus `command_count <= 2 * terminal_tick`)
- `MAX_INPUT_BYTES = 2_359_382` bytes (`22 + MAX_RULES_LEN + MAX_WIRE_COMMANDS * 18`)

## Run Tests

Standalone codec tests (no Yard checkout required):

```sh
(
  set -euo pipefail
  WORK_DIR="$(mktemp -d)"
  trap 'rm -rf "$WORK_DIR"' EXIT
  test -f prototypes/session-tape/lib.rs
  rustfmt --edition 2024 --check prototypes/session-tape/*.rs
  rustc --edition=2024 --crate-type lib -D warnings prototypes/session-tape/lib.rs -o "$WORK_DIR/libsession_tape.rlib"
  rustc --edition=2024 --test -D warnings prototypes/session-tape/lib.rs -o "$WORK_DIR/session-tape-test"
  "$WORK_DIR/session-tape-test"
)
```

Real two-seat Yard session round-trip integration test (Issue #73; pinned against `master` `bc78ab3` and `#20` `eebf9f8` at a supplied local `YARD_DIR` checkout, e.g. a detached worktree at `eebf9f8`):

The pipeline uses a fresh temporary directory with `set -euo pipefail`, fails immediately if any input file is missing or compilation fails, and verifies via `--list` that both integration test names (`yard_roundtrip::real_two_seat_yard_session_round_trips_through_binary_tape` and `yard_roundtrip::invalid_tapes_and_post_terminal_frames_reject_atomically_without_mutating_world`) are compiled into the binary before running it:

```sh
REPO_DIR="$(pwd)"
YARD_DIR="/path/to/yard-at-eebf9f8"
(
  set -euo pipefail
  WORK_DIR="$(mktemp -d)"
  trap 'rm -rf "$WORK_DIR"' EXIT

  SESSION_RS="$YARD_DIR/prototypes/yard/session.rs"
  LIB_RS="$REPO_DIR/prototypes/session-tape/lib.rs"
  ROUNDTRIP_RS="$REPO_DIR/prototypes/session-tape/yard_roundtrip.rs"
  test -f "$SESSION_RS"
  test -f "$LIB_RS"
  test -f "$ROUNDTRIP_RS"

  rustc --edition=2024 -O --crate-type rlib --crate-name session_tape -D warnings \
    "$LIB_RS" -o "$WORK_DIR/libsession_tape.rlib"

  (
    cd "$YARD_DIR/prototypes/yard"
    cat "$SESSION_RS" "$ROUNDTRIP_RS" | \
      rustc --edition=2024 -O --test - \
        --extern session_tape="$WORK_DIR/libsession_tape.rlib" \
        -o "$WORK_DIR/yard-roundtrip-test"
  )

  TEST_LIST="$("$WORK_DIR/yard-roundtrip-test" --list)"
  printf '%s\n' "$TEST_LIST"
  printf '%s\n' "$TEST_LIST" | grep -Fxq \
    'yard_roundtrip::real_two_seat_yard_session_round_trips_through_binary_tape: test'
  printf '%s\n' "$TEST_LIST" | grep -Fxq \
    'yard_roundtrip::invalid_tapes_and_post_terminal_frames_reject_atomically_without_mutating_world: test'

  "$WORK_DIR/yard-roundtrip-test" --test-threads=1
)
```

This tests the local `yard-session-v1` authority against `session_tape` in memory only (no sockets, listeners, external dependencies, or live multiplayer claims; planter commands are deferred).
