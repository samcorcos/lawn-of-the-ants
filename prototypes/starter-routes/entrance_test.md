# Should a red ant colony open the second entrance?

**Keep local recruitment as a prototype. Let walking distance explain the flank advantage.** At a single prize, two scouts returning to one doorway recruit the workforce sooner. With food on opposite sides, workers leaving from the nearby door can make more trips. A rule forcing workers back to their original door contributed nothing on these routes and could make a bad discovery permanent.

This is a headless mechanism test for #32. The [laboratory experiment](https://pmc.ncbi.nlm.nih.gov/articles/PMC7062076/) reported a later peak in outflow and reduced harvest at a single source with two entrances, despite similar total departures. The [field study](https://pmc.ncbi.nlm.nih.gov/articles/PMC7290572/) observed entrance and feeder fidelity and more even use of feeders with two entrance clusters. Its recruitment delay result came from modeling. See [the evidence notes](entrances.md) for scope. All numbers and nursing rules below are game hypotheses.

## What changed

Each run starts with 12 foragers including two scouts, two nursing jobs requiring 32 meals each and 72 food. One worker carries one meal. Two open doors split the starting workers evenly. A hub uses only the first door. A central patch takes 14 ticks each way from either door. The two flanks take 8 ticks each way from their own door or 20 from the opposite one. Each scout starts on one flank or both visit the central prize.

Each loaded return reinforces its own door-to-patch trail. Workers return to a successful patch until a worker reports it empty. Recruits follow the strongest local trail with at least two successful returns, breaking ties by shortest walk. Signals persist for this short test. The first peak measures the first tick with the maximum number of departures to food.

A single nest feeds both nursing jobs from one pantry. Two houses have separate stores and one job each. Each job can consume one meal per tick. Once a house meets its own demand, spare food travels to the other on actual workers who walk 12 ticks each way. This simple policy can oversupply a neighbor. Each tick conserves all 72 meals across patches, workers, stores and nursing. Each fixture and its spatial reflection must agree exactly.

## Results

Each cell gives food returned by tick 120 and the tick when both jobs finished. Count each meal once at first return. The first flank is the one nearest the hub.

| Food | One door | Two doors | Two houses |
| --- | ---: | ---: | ---: |
| Central 72 | 38 / 196 | 28 / 201 | 28 / 201 |
| Flanks 48 and 24 | 51 / 192 | 56 / 144 | 56 / 181 |
| Flanks 24 and 48 | 38 / 241 | 56 / 144 | 56 / 181 |
| Flanks 36 and 36 | 39 / 216 | 64 / 117 | 64 / 117 |

- **Pool reports.** At the central prize, the first peak moves from tick 56 back to 28 and the two-door result matches the hub exactly. One return to trigger recruitment also erases the hub advantage. Two marks is an assumption carrying the result. The hub's 10-meal lead at tick 120 shrinks to only five ticks at completion.
- **Remove entrance loyalty.** Return through the nearest entrance while retaining patch memory. All three flank results stay unchanged because every worker already returns through the nearest door. As a check, send the two scouts to the opposite patches on equal flanks. Nearest return finishes at tick 129 versus 285 for strict loyalty. This does not establish the value of feeder memory or the effect of occasional switching.
- **Cut the path between houses.** On uneven flanks the short house can feed only 24 of its 32 meals. Both exits still work. With the link open, 12 meals crossed before completion, four more than necessary. Balanced houses finish at 117 even with the link cut. The difference depends on restricted local knowledge and a home-first shipping policy. A distant scout or earlier shipment could change the result.

Watch for two streams of loaded workers or a single early rush. A rival could race the concentrated prize while two doors recruit, or strip the far patch while the hub focuses near home. These responses remain untested. This fixture assumes existing exits and known scout destinations. It omits digging, sealing, rival interference, fog, dynamic trail decay and regional victory. Separate houses here describe food logistics, with no assumption of separate lineages. Test less abrupt recruitment thresholds and switching before asking players to commit.

## Reproduce

From the directory containing `entrances.rs`, run the three deterministic tests on one thread.

```sh
mkdir -p target
rustfmt --edition 2024 --check entrances.rs
clippy-driver --edition 2024 -Ccodegen-units=1 --test -D warnings entrances.rs -o target/entrances
target/entrances --test-threads 1 --nocapture
```
