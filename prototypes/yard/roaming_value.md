# Can a scout choose the better flank after seeing red?

**If already committed to founding, aim away from the first rival sighting.** This won more often than either fixed planter in the fresh check. But a simpler plan that kept the workers at home won more than any of the tested branching plans at both paces. Do not add a discovery bonus on this evidence. The next question is whether a sighting should change the decision to expand at all.

The opponent here is the original roaming rival (v2). See the [v3 opening study](roaming_opening.md) for the later mixed opponent.

## What changes at eight seconds?

The [central search](roaming_study.md) located the rival entrance sooner. This [experiment](roaming_value.rs) asks whether one early report helps win a food race while workers stay busy. Every test seat can issue one order every two seconds. Across all runs the opponent uses [the skirmish AI](skirmish_ai.rs) with its usual local information. It has one order every half second at live pace or every two seconds in the equal-pace control.

In the main comparison the first order sends the scout to the center. At eight seconds, record the first surface rival currently visible in the filtered view. Remember only whether it is north or south. Hide the rival entrance, surface ants, convoy reports and patch traffic counts from the [economic planner](rival.rs) throughout the race. Leave fog, reported stocks, planter ownership and legal commands intact. Competition can still be inferred from depleted food. The rival's starting position never enters the policy.

- **Near** always chooses the half containing our home. **Far** chooses the other half.
- **Contest** chooses the half containing the sighting. **Avoid** chooses the other half. Both default to Near without a sighting.
- **Scout8** steers to the north or south end of the central strip (x = 1800, y = 300 or 2100) immediately. **Scout12** gives four seconds to react. A returning scout keeps its cargo and order.
- **Settle** leaves steering alone and substitutes only the destination of the planner’s first expedition if both planters are legal. It retains the original launch time. This is a separate trial from both steering choices.

Each branch runs the same economic planner before and after the single substitution. Subsequent orders may differ as each colony reacts to its new situation. The harness checks both players’ orders up to the decision, including the rival order on that tick. Each sight-based policy must exactly reproduce one of the two fixed branches through the finish. When no fork is available the run must reproduce Center.

## Results

The pilot covered developer seeds 82000–82031. The policies were frozen after that run. The first replication on seeds 84000–84127 overlaps another opening study. A separate check used fresh developer seeds 91000–91127. Each map supplies two seats against each rival pace for 17 policies. The three blocks total 19,584 races on 288 maps. Seats on one map are correlated. These are deterministic policy comparisons with one opponent and no human judgments.

In the pilot at equal pace, avoiding red at settlement won 38 of 64 starts, compared with 32 near, 35 far and 39 staying home. In the overlapping replication it won 128 of 256, compared with 100 near, 113 far and 159 staying home. Against the faster live rival those avoidance wins fell to 5 of 64 and 14 of 256.

### Fresh check

**Wins out of 256 starts per cell.** The ordinary survey keeps the economic planner’s own opening. Center replaces its first order. The All variants retain every report available to that seat. Home starts at center and disables settlement, keeping all workers at the original nest.

| Rival pace | Ordinary | OrdinaryAll | Center | CenterAll | Home |
| --- | ---: | ---: | ---: | ---: | ---: |
| Live | 10 | 12 | 7 | 7 | **17** |
| Equal | 84 | 93 | 109 | 108 | **154** |

| Rival pace | Choice | Near | Far | Contest | Avoid |
| --- | --- | ---: | ---: | ---: | ---: |
| Live | Scout8 | 13 | 5 | 9 | 9 |
| Live | Scout12 | 9 | 6 | 6 | 9 |
| Live | Settle | 4 | 7 | 1 | **10** |
| Equal | Scout8 | 120 | 133 | **150** | 103 |
| Equal | Scout12 | 105 | 99 | 90 | **114** |
| Equal | Settle | 108 | 97 | 72 | **133** |

There were no simultaneous victories at live pace. At equal pace there were 18 for Ordinary, 29 for OrdinaryAll and two each for Center and CenterAll. Scout12 and Settle each had two simultaneous victories for Far and two for Contest. All other fork cells had zero. Simultaneous victories are excluded from win counts.

The center scout saw a rival in its own half 132 times and in the other half 124 times at each pace. Every steering opportunity was available. At equal pace Contest went from 150 wins at eight seconds to 90 at twelve. Those extra four seconds also change which economic order gets displaced. At live pace, Near at eight seconds beat either sight-based steering rule.

Two legal planter choices were available in 252 live and 255 equal starts, at a median 28 seconds in each. At equal pace, Avoid gained 38 wins and lost 13 compared with Near. Compared with Far, it gained 50 and lost 14. At live pace, the equivalent gains and losses were 6 and 0, then 4 and 1. These are small live counts. The timing gap between rival paces and the easier home-only plan limit what we can conclude about competitive play.

## Reproduce

Use the **v2 rival and simulation from [1dafe25](https://github.com/samcorcos/lawn-of-the-ants/tree/1dafe25/prototypes/yard)**. If testing a later opponent, copy just this study into a scratch copy of that v2 directory for the baseline. This program links the local modules at compile time. A changed opening may break the cue or change the results. Run in that directory with stable Rust and Python 3.

```sh
mkdir -p target
rustc --edition=2024 --cfg skirmish -O --test roaming_value.rs -o target/value-tests
target/value-tests
rustc --edition=2024 --cfg skirmish -O roaming_value.rs -o target/rv
for block in pilot overlap check
do
    target/rv "$block" > "target/value-$block.csv"
done
python3 - <<'PY'
import csv
from collections import Counter
from statistics import median

for block in ('pilot', 'overlap', 'check'):
    with open('target/value-' + block + '.csv') as f:
        rows = list(csv.DictReader(f))
    for pace in ('15', '60'):
        print(block, pace)
        table = {}
        for r in rows:
            if r['pace'] == pace:
                key = r['fork'], r['plan']
                table.setdefault(key, {})[(r['seed'], r['seat'])] = r
        def wins(fork, plan):
            return {k for k, v in table[fork, plan].items() if v['outcome'] == '1'}
        for (fork, plan), d in table.items():
            if fork == 'Control':
                print(plan, len(wins(fork, plan)), sum(v['outcome'] == '5' for v in d.values()))
        print('cue', Counter(v['near_cue'] for v in table['Control', 'Center'].values()))
        for f in ('Scout8', 'Scout12', 'Settle'):
            timing = [int(v['decision'])/30 for v in table[f,'Near'].values()
                      if int(v['decision']) >= 0]
            plans = ('Near', 'Far', 'Contest', 'Avoid')
            near, far, contest, avoid = [wins(f, p) for p in plans]
            draws = [sum(v['outcome'] == '5' for v in table[f, p].values()) for p in plans]
            print(f, len(timing), min(timing), median(timing), max(timing),
                  [len(wins(f, p)) for p in plans], 'draws', draws)
            for p in (contest, avoid):
                print('gains and losses vs near then far',
                      len(p-near), len(near-p), len(p-far), len(far-p))
PY
```

Each CSV row is one match. The seat is 0 for left and 1 for right. Pace, end and decision are ticks at 30 Hz. Decision records the fork opportunity, even if the order coincides with the planner’s preference. A missing fork or contact is −1. The clue is 1 for a sighting in our own half and 0 for the other half. Orders count non-wait commands for the test seat. Results 1–5 indicate victory, timeout, starvation, rival victory and simultaneous victory.
