# Can a contested pickup make changing crews worth it?

**Reject this as a first-contact lesson.** At a two-second decision interval, only two of 1,800 paired decisions required opposite winning replies. Both came from the same Rush opening with seats exchanged. The apparent opportunity lasted three ticks and a fixed script won both versions without reading a single red ant.

| Mission | Neither won | One priority only | Common winning reply | Opposite winning replies |
| --- | ---: | ---: | ---: | ---: |
| First light | 198 | 48 | 114 | 0 |
| The rush | 669 | 49 | 0 | 2 |
| Nightfall | 720 | 0 | 0 | 0 |

Each cell counts decisions with the tested openings and continuation. Failure means this pilot could not win. In particular, the pilot's complete failure at Nightfall rules out drawing any inference about how people would respond there.

## Reproduce the apparent choice

On the current map in The rush with the extra workers, send the scout to the plum at second 0 and clover at second 6. Pause at second 12. With exactly the same weather, the left colony sees the following.

| Developer seed | Red plum travelers | Own plum travelers | Own sugar | Plum stock | Only winning reply with Pack |
| --- | ---: | ---: | ---: | ---: | --- |
| 7 | 5 | 2 | 18 | 28 | Recall one from plum |
| 18 | 6 | 1 | 15 | 28 | Add one to plum |

The counter includes returning workers and excludes the scout. Both the colony's own deliveries and the rival's traffic differ. This cannot establish that reading red caused the improvement. With roles reversed the priority flips and the winning actions swap.

In a tick-by-tick left-seat sweep from seconds 8 through 17, the pair of counts around the decision persisted only from ticks 356 through 363. The opposite plum orders worked at ticks 360–362, a tenth of a second. At tick 361 a fly order could also win for seed 7. One second later neither branch offered the same dilemma. A different reversal at tick 479 vanished on the next tick.

**Removal test.** Keep the same first two orders. Wait until second 15 and send the scout back to plum. The [fixed 21-order script](counterplay.rs) wins from the left at 85.17 seconds on both seeds, with at least two seconds between orders. The script is a post hoc counterexample. It came from shortening a winning continuation on these maps and has no claim to generalize.

## Method

Use [the existing development schedules](commitment.md) 0, 1, 2 and 7 paired with the same schedule plus 11, changing pickup priority. Keep the rival on its baseline policy in both starts. The left player runs through the same Rust step as the browser. For the right player, mirror the rival with its ordinary seat-aware controller. Use five mission and bonus combinations. Match the rival's preferred sugar opener, then at second 6 or 8 visit the other sugar patch, the near insect or the far insect. Try a single follow-up at each two-second interval from four seconds later through second 24. Test waiting, immediate scouting of stocked patches and available single worker and brood orders legal in both starts. Then run the same [Pack controller](balance.rs) every two seconds using only its own seat's observation. Count outright wins. No fallback, freehand movement, simultaneous orders or prequeued scout trips. The main sweep uses 26,700 races. These are correlated comparisons on developer maps, with no held-out or human results.

The next useful test needs a visible commitment lasting long enough for a player to respond and with a cost to always choosing the same reply. Giving a player more ways to issue the same commands cannot establish that tradeoff.

```sh
mkdir -p target
rustc --edition=2024 --test -O counterplay.rs -o target/counterplay
target/counterplay counterplay --nocapture --test-threads=1
```
