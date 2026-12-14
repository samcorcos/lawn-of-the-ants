# Development tracker

The [public dashboard](https://samcorcos.github.io/lawn-of-the-ants/) tracks the six [development phases](../docs/queue.md) separately from seven campaign environments. Press Play to replay the project, use the arrow keys on the slider, or open a frame with `?at=a27976e`. Each row expands into specific checks linked to source commits.

The desktop header counts commits in the two hours through the selected frame, including steps hidden by a replay filter. It separates commits on master from those recorded on PRs and counts distinct PRs. These are selected observations. They do not measure concurrent work or imply that a PR remains open.

The desktop legend links the latest recorded master and PR commits as of the selected frame. It includes hidden steps during filtered playback and works offline. The replay menu filters the timeline without discarding earlier evidence. Use `?show=changes` for changes in check status, totals or assessments, and `?show=visual` for art and graphics. The original frame anchors both views. Select All commits to return to the full history. The ruler groups dense ticks for readability, while the slider still visits every frame in the selected view. Open Concept studies for direct links to the original art.

The [parallel work section](https://samcorcos.github.io/lawn-of-the-ants/#lanes) shows current assignments independently of the selected frame. It reads the first 100 open issues and pull requests combined when online. The snapshot time is when the browser read GitHub. Reload for a fresh snapshot. The six-hour reminder calls for checking runs, commits and comments under the [heartbeat rules](../docs/ops/heartbeat.md). It uses the last visible issue and referenced open PR updates and skips incomplete pages and unknown dates. It never frees a claim or adds the issue to a coding queue.

The summary shows the latest master commit separately from open PRs. A PR gets a time only when its exact head matches a dated commit in the ledger or recent master history. An unmatched head may be newer. A claim records ownership only. Open a lane to check activity on GitHub or [see the dependencies](https://github.com/samcorcos/lawn-of-the-ants/issues/1#issuecomment-7676370238).

## Keep it current

When implementation, validation or a visual assessment changes, record the exact public revision and its evidence in [history.json](history.json). Include a short description of the observed result and any limitation. Keep detailed research and reproduction instructions alongside the work. This file contains no player data or credentials.

1. Fetch the remote and verify the public commit. Each row in [tracker.js](tracker.js) has a stable key followed by a name and ordered checks. The first check for the garden is `garden1`. Append new checks without reassigning old identifiers.
2. From the repository root use `python3 progress/record.py --help`. Pass the revision, a short quoted observation and `--add` with the checks it demonstrates. Use `--pr NUMBER` for draft work. Without that flag the tool requires a commit on origin/master.
3. Record a merge against its actual master SHA. Repeat only the demonstrated check IDs to change stripes to solid. Use `--remove` for regressions or withdrawn work. Keep prior observations for playback. Enter `--games` and `--missions` as deltas only, without double-counting reruns or merges. Count reported trial rows from selected batches, including mirrored seat perspectives. The initial 52,416-trial snapshot covers the original grass (7,128), yard (3,584), cadence (2,048), crew (4,096), settlement (2,304), food layout (6,144), grass geometry (11,880), matched crew timing (768), rival adaptation (768 tuning and 4,096 held-out) and incoming supplies (1,920 tuning and 7,680 held-out) experiments. Subsequent batches include 7,920 grass placement comparisons, 3,520 commitment tests, 5,120 continuing yard trials and 840 crowding trials. The roaming batches add 512 races and 2,048 short searches for hidden entrances, 19,584 races for the value of a sighting, then 3,584 races and 3,072 searches in the frozen mixed opening comparison. The v3 studies add 16,128 settlement races (1,344 maps, two seats, two paces and three branches), 786 carrier races (393 paired starts) and 5,459 trail choices (121 group timings and 5,338 single-trail alternatives on one selected yard). These are scripted comparisons, not unique maps. The focused opening adds 2,304 scores across three observation modes and 768 starts. The [rival comparison](https://github.com/samcorcos/lawn-of-the-ants/blob/ea4cb66/prototypes/frontier/rivals/RESULTS.md) adds 230,400 fixed matches across ten rivals, 60 plans and 384 settings. The timing replays and scout variants that end with the same orders are excluded. The [split defense study](https://github.com/samcorcos/lawn-of-the-ants/blob/d861b55/prototypes/frontier/split/README.md) adds 51,456 comparisons across two new defenses, 67 responses and 384 settings. Count each row once even when several observation modes select it. Exclude searched continuations, the repeated fixed baseline, the 384 historical reruns, route microbenchmarks and extra checks using the same inputs.
   The [partial transfer](https://github.com/samcorcos/lawn-of-the-ants/blob/0f24b48/prototypes/yard/pressure.md) adds 84 continuations. The [frontier study](https://github.com/samcorcos/lawn-of-the-ants/blob/fd8500a/prototypes/frontier/README.md) adds 46,080 tuning races plus 3,840 paired comparisons. Exclude 768 reruns of the selected opening and all repeats used for shard consistency.
4. Use `--art` or `--graphics` to carry an assessment forward until superseded. Cite the scene, visible failure or improvement, and any real measurements. Use the [rendering protocol](../docs/rendering.md) for live passes. A still can satisfy a concept check only. Keep unmeasured results open.
5. Rebuild, run the tests and inspect the first, previous and final frames before submitting changes. The current page reads compatible new ledger entries from master on reload. Changing the interface or adding new kinds of checks requires a new static build.

The percentage for a phase or stage represents the fraction of its five checks demonstrated, including draft evidence. One early prototype does not certify an accepted stage. The bars are estimates of coverage. There is no conversion to elapsed time, remaining effort, release date or human satisfaction.

## Build and verify

From the repository root with Python 3 and a local installation of Playwright and Chromium for testing, run the following commands.

```sh
python3 progress/build.py
node progress/test.cjs
node progress/lanes.test.cjs
```

Open `progress/target/index.html`. The standalone page has embedded evidence and no runtime dependencies. Tests block external traffic and exercise controls at three viewport sizes. On the web, the page also reads up to 100 recent master commits and 100 open pull requests via anonymous GitHub API requests. Recent unassessed commits leave checks unchanged. Keep permanent milestones in the ledger even after they leave the recent window. Network failures retain the embedded timeline and recorded list. The live PR list is independent of the selected frame.

Only the generated HTML and an empty `.nojekyll` belong in the dedicated Pages publishing branch. Do not publish the repository, test captures, local game builds or development tools there. No workflow, token, analytics, install step or scheduler is required by the page.
