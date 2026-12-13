# Session Tape Codec Prototype

Standalone Rust codec and deterministic two-seat recording fixtures for Issue #49, compatible with the `Order`, `Cmd`, `RULES`, and `Tape` layout in `prototypes/yard/session.rs` (`13937fc`) without requiring external dependencies or a live network connection.

## Files

- `codec.rs`: Binary encoder, atomic decoder/validator, and bounded `Tape` / `Order` types (`edition = 2024`, Rust `std` only).
- `fixtures.rs`: Deterministic two-seat recordings (`two_seat_yard_skirmish`, `all_quiet_match`, `zero_tick_match`, `golden_two_seat_tape`, and `golden_two_seat_bytes`).
- `lib.rs`: Module root and unit tests covering round-trip equality, wire compatibility, and atomic error rejection.

## Wire Layout (`yard-session-v1`)

Header (`37` bytes for `"yard-session-v1"`, all integers little-endian):

1. `magic`: 8 bytes (`b"LOTATAPE"`)
2. `rules_len`: `u16` (`<= 64`)
3. `rules`: UTF-8 bytes (must equal `"yard-session-v1"`)
4. `seed`: `u32`
5. `terminal_tick`: `u32` (total committed frame count `frames.len()`, preserving leading, interior, and trailing quiet ticks)
6. `command_count`: `u32` (number of non-wait `Order` records)

Body (`command_count` records of `18` bytes each, canonical order by `tick` ascending then `seat` ascending):

1. `seat`: `u8` (`0` or `1`)
2. `sequence`: `u32` (unique per seat)
3. `tick`: `u32` (`< terminal_tick`)
4. `x`: `i32` (`0..=3600` for walk, or `-1` sentinel when `action > 0`)
5. `y`: `i32` (`0..=2400` for walk, or `-1` sentinel when `action > 0`)
6. `action`: `u8` (`0..=33`; explicit `WAIT = (-1, -1, 0)` is rejected, quiet slots use `None`)

Records 2..6 (`17` bytes) match `Order::decode` in `session.rs` byte-for-byte. No private `Reconnect` views, player identifiers, listeners, servers, or transport scaffolding are serialized.

## Memory Bounds

Checked before allocating `Vec<Frame>`:

- `MAX_RULES_LEN = 64` bytes
- `MAX_FRAMES = 65_536` (`terminal_tick <= 65_536`, bounding `Vec<Frame>` to `65_536 * 48 = 3,145,728` bytes)
- `MAX_COMMANDS = 131_072` (`2 * MAX_FRAMES`, plus `command_count <= 2 * terminal_tick`)
- `MAX_INPUT_BYTES = 2_359_382` bytes (`22 + MAX_RULES_LEN + MAX_COMMANDS * 18`)

`Tape::decode` and `decode_and_apply` perform header validation, exact length checks (`Truncated` vs `ExcessLength`), and a full validation pass over all records before allocating `frames` or invoking any replay callback.

## Run Tests

```sh
rustfmt --edition 2024 --check prototypes/session-tape/*.rs
rustc --edition=2024 --crate-type lib -D warnings prototypes/session-tape/lib.rs -o /tmp/libsession_tape.rlib
rustc --edition=2024 --test -D warnings prototypes/session-tape/lib.rs -o /tmp/session-tape-test && /tmp/session-tape-test
rm -f /tmp/libsession_tape.rlib /tmp/session-tape-test
```
