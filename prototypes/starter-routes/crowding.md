# Does a crowded trail justify sending fewer followers?

**Keep this as a model hypothesis.** In the first [black garden ant experiment](https://github.com/samcorcos/lawn-of-the-ants/issues/32), reducing recruitment helped when two colonies queued at a narrow plum. The same response wasted food when the rival took the outside routes. Sending everyone to the outside patches still lost the contested race. The proposed species decision has not passed its removal test.

## A sign the player could use

Look for a rival column joining the plum and nestmates waiting together at pickup. A carrier must physically return before its experience can change a departure. If the rival is elsewhere, even a visible queue can be a poor reason to leave a rich source.

| Central access | Rival opening | Concentrate | Spread | Every fourth trip outside | Reduced recruitment |
| --- | --- | ---: | ---: | ---: | ---: |
| Open | Outside | 63 / 20 | 19 / 19 | 51 / 20 | 63 / 20 |
| Open | Plum | 36 / 36 | 20 / 63 | 35.5 / 40.5 | 37 / 39 |
| Narrow | Outside | 45 / 20 | 19 / 19 | 47 / 19 | 43 / 20 |
| Narrow | Plum | 22.5 / 22.5 | 20 / 45 | 23.5 / 25.5 | 24.5 / 22.5 |

Each cell shows mean food delivered home by the tested colony / rival after 20 seconds, mirrored across both seats and both initial pickup priorities. A larger pantry alone can be misleading. On the open contested trail the response gained one unit but allowed the rival three more. At the narrow contested plum it shortened total waiting from 81 to 65 worker-seconds and gained two units without helping the rival.

## What failed

- **Remove the queue.** With unlimited simultaneous central pickups, both fixed concentration and the feedback rule yielded 36 / 36 against a rival at the plum. Removing signal attenuation alone also exactly reproduced fixed concentration with ordinary queues.
- **Move the outside patches one second nearer each way.** Concentration delivered 22.5 and spread delivered 30 at the narrow contested plum even with all feedback removed. The fixed rival collected 45 against spread. Short journeys can reverse the throughput ranking by themselves while conceding the race.
- **Try a simpler standing order.** Against the narrow contested plum, the half-strength response delivered more than a fixed quarter outside in two of seven settings, tied once and delivered less four times. With six workers it delivered 23 against the rival's 24. The nominal advantage depends on how many ants can keep the plum busy.
- **Change the assumed signal strength.** Reinforcing every third crowded return instead of every second raised the nominal narrow contested harvest to 26.5. Open contested harvest fell to 36 while the rival earned 42. These responses are probes, not measured species parameters.

## Scope and reproduction

[Czaczkes, Grüter and Ratnieks (2013)](https://pmc.ncbi.nlm.nih.gov/articles/PMC3627113/) found that crowded *Lasius niger* workers deposit less recruitment pheromone. The study concerns weaker positive reinforcement. The [fixture](crowding.rs) uses seeing a nestmate in the pickup queue as a proxy for trail encounters. It assumes one omitted reinforcement releases one future trip to a known alternative. That mapping, the alternating deposits and the queue geometry are game hypotheses. There is no inhibitory signal, species bonus or change to the playable rules.

Both colonies have eight workers, one departure per half second, and the same visible routes. A shared plum holds 72 units and carries three per trip. Three finite outside pockets each hold 24 and carry two per trip. One-way travel is three seconds to the plum and 4.5, 5 and 5.5 seconds to the pockets. Open sources admit one pickup per half second. The narrow plum admits one per second. Equal arrivals alternate priority. Empty trips must return before the nest knows to switch. Only food brought home counts. This measures collection over a fixed horizon, with no brood, seasonal closure, replenishment, fog or mission victory.

From this folder with Rust 2024 support run the following.

```sh
mkdir -p target
rustc --edition=2024 --test -O crowding.rs -o target/crowding
target/crowding --test-threads=1 --nocapture
```

The study covers 840 deterministic runs. Seven settings vary one factor at a time around the base case, ending at 16 or 28 seconds, using six or ten workers, or shifting outer trips by one second each way. Each tests three gate spacings, two rival plans, five pilot plans, both seats and two priorities. Each printed vector sums four mirrored runs in the order own food, rival food, waiting half-ticks, crowded deliveries and redirected trips. Tests also check food conservation every tick, mirror symmetry, signal removal and the delay before returning workers can influence recruitment.
