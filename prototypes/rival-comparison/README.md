# Rival comparison view

Offline, dependency-free comparison view for `replay_case.cjs --home` JSON reports (#39, #51).

## What it shows

- Side-by-side **Original (`v1`)** vs **Home-only (`comparison`)** outcomes for **food** (`sugar`, `protein`, `daughterFood`), **hatching** (`broods`), and **result** (`result`, `tick`).
- **Earliest observed difference** (`firstVisibleDifference`) and `unusedCommandTicks`, plus command timing and observation timeline annotations when present.
- **Measured horizons** (`v1.tick` vs `comparison.tick`), explicitly flagging when Home stops earlier than the original cutoff (`comparison.tick <= v1.tick`).
- Clear distinction between an **unfinished** race (still live at the cutoff, not a loss) and a loss (`starvation`, `rival victory`, `timeout`), without assuming wins always met stockpile targets (rival starvation can also win).
- Explicit **insufficient evidence** diagnostics when required `replay_case.cjs --home` producer fields (`ticksPerSecond: 30`, `timing`, `observations`, known `comparison.policy`) are missing or invalid, from an incompatible mission, violate Yard limits (such as the 3-brood maximum, brood counts exceeding `timing.counts.brood` or hatching time capacity, or Mission 4 founding/daughter deliveries), or contradict each other—separating the input's `verified: true` flag from this viewer's schema and internal consistency checks.

## Usage

Open `index.html` directly in a desktop browser. No build step, package install, server, storage persistence, or network access is used.

- Select any built-in synthetic fixture button to inspect the scripted scenarios.
- Or paste / load the JSON output of a local `node replay_case.cjs --home < race.json` run in memory.

## Tests

From the repository root:

```sh
node --test prototypes/rival-comparison/*.test.cjs
```

All tests use synthetic fixtures only. No player recordings are read, stored, or uploaded.
