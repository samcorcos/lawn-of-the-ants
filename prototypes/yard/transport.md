# Can an interrupted colony rejoin the same race?

**The local Yard authority reproduced the same committed history under 24 scripted delivery schedules.** A reconnect restores the correct colony after missed deliveries. A separate, read-only receipt lookup now distinguishes a lost command from a lost acknowledgement without resending the command. It uses the existing local authority and leaves the replay, order bytes and reconnect response unchanged.

## Reproduce

Run from `prototypes/yard`. The command appends a test-only sibling module at compile time so the authority can stay private. It does not edit `session.rs` or open a connection.

```sh
mkdir -p target
cat session.rs transport.rs | rustc --edition 2024 -O --test - -o target/transport
./target/transport --test-threads=1
cat session.rs transport.rs | clippy-driver --edition 2024 --test - --emit=metadata -o target/transport.rmeta -D warnings
```

Rust 1.98.1 passed all 37 tests, including six transport regressions, on the local `yard-session-v1` fixture. To run only the six, use `./target/transport transport:: --test-threads=1`. The fixture uses a single authoritative Yard race with two trusted seat handles. No sockets, account service, multiplayer UI, durable saves or deployment are involved.

## Recover one order

Call `Session::receipt(&seat, sequence)` with the same trusted match handle used for reconnect. Compare the returned order with the original sequence, intended tick, coordinates and action. A repeated ID carrying a different payload still gets `Duplicate` from submit. The receipt identifies which intent the authority actually accepted. Each seat can use the same ID independently. A handle from a different session returns `WrongSession`.

| Result | Meaning for this seat | Client response |
|---|---|---|
| `Absent` | No admission for this ID as of this lookup. The packet may still be in transit, lost or rejected. | If the original deadline is open, retry only the identical order. A missing past input stays missing. |
| `Admitted(order)` | Queued for a tick that has yet to commit. | Wait for its frame or match closure. |
| `Applied(order)` | The host submitted the order to the simulation on its intended frame. | Check the seat's observation for effects. A legal recall on an empty crew can do nothing. |
| `Canceled(order)` | The match ended before the admitted tick. | Clear the local pending edit. No replay frame contains that order. |

The per-seat index now stores the admitted order under its sequence. The existing admission limits bound it to one entry per tick through the lead window, at most 7,206 per seat for a 7,200-tick match with six ticks of lead. Rejected requests, retries and lookups add no entries. A lookup costs one ordered-map search. The host retains the index only for its in-memory lifetime. Replaying the game tape alone cannot restore canceled future orders.

**Why the snapshot is insufficient.** On seed 7 both histories have identical views, highest sequence 9 and no pending commands. One applied an empty recall at sequence 8. The other never received it. A lookup based only on the pending list misreported the applied recall, an acknowledged order missed during disconnection, and a canceled future command as absent. The receipt regression tests distinguish all three. In the starvation case the last frame at tick 3,684 applied ID 41 and canceled ID 42 scheduled for tick 3,690. Both seats still replay the same committed history as a control without ID 42.

## Delivery experiment

The scripts issue commands from their own filtered views on seeds 7, 43, 344 and 1097. Each seed runs with impairment on the left, the right and both sides. Each combination runs with forward and reversed delivery order within each tick. An unimpaired seat sends immediately. There are 12 bursts per seat, eight orders per burst, one per tick, each targeting six ticks ahead. The host closes each tick after processing arrivals.

| Order in burst | Delivery on an impaired link | Expected result |
|---|---|---|
| 1 | Delayed five ticks | Accepted after order 2 |
| 2 | Immediate | Accepted |
| 3 | First copy lost, retry at six ticks | Accepted at the deadline |
| 4 | All copies lost | Wait |
| 5 | Seven ticks late relative to send | Rejected one tick after the deadline |
| 6 | Delivered after one tick, confirmation lost, retried at eight | One commitment, duplicate rejected |
| 7 | Immediate, copied two ticks later | Duplicate rejected before commitment |
| 8 | Delayed three ticks | Accepted |

Of 4,608 original orders, 3,840 were scheduled, 384 arrived too late and 384 never arrived. All 768 extra duplicate deliveries were rejected. These are constructed cases, not observed packet-loss rates. The direct control receives only the independently specified surviving orders at their intended ticks. Comparing against an uninterrupted run that received *all* inputs would mask the distinction between a legitimate missed order and a simulation divergence.

For each of 25,920 ticks the harness checks pending orders and highest accepted IDs by seat. After each transition, both filtered observations match the direct session and a separately stepped Rust world. Checks cover worker accounting, food delivered by site, stock bounds, empty unknown slots and redaction of rival routes. Both players must actually encounter the rival. At the end, the two authorities have exactly equal server tapes including seed, rules, tick, seat, sequence and commands. Replaying the tape reproduces both views. All 4,608 original ID lookups match the expected applied order or absence on both authorities. Repeating the original packets then independently checks duplicate and late rejection. This establishes equality through the deterministic input history and public observations. There is no independent hash of private world state.

## Recovery and privacy

- On seed 43 the player sees sequence 12 before 10. Retrying 10 with the original tick still works. A delayed snapshot from the same tick with the same highest ID omits that accepted order. The test receiver rejects this regression by checking the pending set. This receiver exists only in the harness.
- Left and right clients miss all snapshots until ticks 300 and 390 respectively. Meanwhile workers return and deliver. Each reconnect matches an uninterrupted control, rejects a stale snapshot and the other seat's snapshot, then issues a new order. Neither client supplies a seed or world state.
- On seed 344 an opponent privately schedules, harvests and delivers. Each observer's entire reconnect response remains equal to an idle-opponent control until a scout actually comes into sight. The test swaps observers and checks that enemy pending commands and sequence numbers stay private.

## Before a LAN trial

1. **Order responses across the connection.** Define a receipt message bound to the match and a monotonic snapshot revision. A delayed reply could otherwise replace an applied result with an older pending one. Local lookup and reconnect are separate calls.
2. **Explain conflicts.** Two different commands for one seat and tick select whichever arrives first. Reversing them changes both tape and scout direction. Preserve the original rejection reason on the client if it matters. The authority keeps no history of rejected packets.
3. **Establish the connection boundary.** Handles are trusted in-process objects. Bind incoming traffic and reconnect snapshots to an authenticated match and seat. Specify session identity, compatible rules, sequence lifetime, clock alignment, retry limits, queue limits and a bounded message rate. The six-tick lead is only 200 ms at 30 Hz. Measure that budget on real links before relying on it.
4. **Verify actual interoperability.** Only orders have a byte decoder here. Check snapshot serialization, filtered recovery, durable replay and canonical state hashes across builds. The current Yard decoder accepts actions through 33. Planter expeditions use 34 and 35 and need a separately validated session variant. The experiment makes no claim about real network fairness or human play.
