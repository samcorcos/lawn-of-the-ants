(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.RivalComparisonFixtures = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Synthetic fixtures only. Never include or derive from player recordings.
  const SYNTHETIC_FIXTURES = Object.freeze([
    {
      id: 'mission5-counterexample',
      label: 'Mission 5 · Scripted rescue (unfinished vs win)',
      description:
        'Synthetic fixture matching the replay_case.md Mission 5 counterexample: original wins at tick 3056, while Home stays active (unfinished) at the same cutoff after diverging at tick 1315.',
      report: {
        mission: 5,
        verified: true,
        ticksPerSecond: 30,
        v1: {
          tick: 3056,
          result: 'victory',
          sugar: 71,
          protein: 12,
          broods: 3,
          daughterFood: 92,
        },
        comparison: {
          policy: 'Home · fixed orders, no player adaptation',
          firstVisibleDifference: 1315,
          unusedCommandTicks: 0,
          tick: 3056,
          result: 'unfinished',
          sugar: 63,
          protein: 12,
          broods: 3,
          daughterFood: 84,
        },
        timing: {
          activeTicks: 30,
          first: 0,
          last: 2010,
          longestQuietTicks: 1045,
          counts: {
            movement: 5,
            assign: 21,
            recall: 0,
            brood: 3,
            expedition: 1,
          },
        },
        observations: [
          { tick: 0, kind: 'start', label: 'Mission started', ticksSinceOrder: null, ticksToNextOrder: 0 },
          { tick: 919, kind: 'founding', label: 'Daughter nest opened', ticksSinceOrder: 439, ticksToNextOrder: 11 },
          { tick: 3056, kind: 'finish', label: 'Player victory reached', ticksSinceOrder: 1046, ticksToNextOrder: null },
        ],
      },
    },
    {
      id: 'mission4-control',
      label: 'Mission 4 · Matched control (identical)',
      description:
        'Synthetic Mission 4 negative control: no planter expansion occurs, so Home produces identical observations (firstVisibleDifference: null) and identical finish at tick 2365.',
      report: {
        mission: 4,
        verified: true,
        ticksPerSecond: 30,
        v1: {
          tick: 2365,
          result: 'rival victory',
          sugar: 24,
          protein: 6,
          broods: 1,
          daughterFood: 0,
        },
        comparison: {
          policy: 'Home · fixed orders, no player adaptation',
          firstVisibleDifference: null,
          unusedCommandTicks: 0,
          tick: 2365,
          result: 'rival victory',
          sugar: 24,
          protein: 6,
          broods: 1,
          daughterFood: 0,
        },
        timing: {
          activeTicks: 1,
          first: 0,
          last: 0,
          longestQuietTicks: 2364,
          counts: {
            movement: 1,
            assign: 0,
            recall: 0,
            brood: 0,
            expedition: 0,
          },
        },
        observations: [
          { tick: 0, kind: 'start', label: 'Mission started', ticksSinceOrder: null, ticksToNextOrder: 0 },
          { tick: 2365, kind: 'finish', label: 'Rival reached finish condition', ticksSinceOrder: 2365, ticksToNextOrder: null },
        ],
      },
    },
    {
      id: 'unequal-horizons',
      label: 'Mission 5 · Unequal horizons (2940 vs 2580)',
      description:
        'Synthetic unequal-endpoint case: original ended in starvation at tick 2940, while Home won earlier at tick 2580 via rival starvation (before reaching the 70 sugar / 12 protein target), leaving 3 recorded orders unused.',
      report: {
        mission: 5,
        verified: true,
        ticksPerSecond: 30,
        v1: {
          tick: 2940,
          result: 'starvation',
          sugar: 0,
          protein: 5,
          broods: 2,
          daughterFood: 48,
        },
        comparison: {
          policy: 'Home · fixed orders, no player adaptation',
          firstVisibleDifference: 960,
          unusedCommandTicks: 3,
          tick: 2580,
          result: 'victory',
          sugar: 54,
          protein: 11,
          broods: 3,
          daughterFood: 88,
        },
        timing: {
          activeTicks: 16,
          first: 30,
          last: 2820,
          longestQuietTicks: 420,
          counts: {
            movement: 4,
            assign: 8,
            recall: 1,
            brood: 2,
            expedition: 1,
          },
        },
        observations: [
          { tick: 930, kind: 'founding', label: 'Daughter nest opened', ticksSinceOrder: 120, ticksToNextOrder: 30 },
          { tick: 2100, kind: 'risk', label: 'Sugar reserves low', ticksSinceOrder: 90, ticksToNextOrder: 150 },
          { tick: 2940, kind: 'finish', label: 'Original colony starved', ticksSinceOrder: 120, ticksToNextOrder: null },
        ],
      },
    },
    {
      id: 'early-divergence-same-winner',
      label: 'Mission 5 · Early divergence, same winner',
      description:
        'Synthetic case where observations diverge early at tick 420 and both runs end in victory at tick 2700 (original via rival starvation with 2 broods, Home with 3 broods and higher food).',
      report: {
        mission: 5,
        verified: true,
        ticksPerSecond: 30,
        v1: {
          tick: 2700,
          result: 'victory',
          sugar: 58,
          protein: 10,
          broods: 2,
          daughterFood: 76,
        },
        comparison: {
          policy: 'Home · fixed orders, no player adaptation',
          firstVisibleDifference: 420,
          unusedCommandTicks: 0,
          tick: 2700,
          result: 'victory',
          sugar: 74,
          protein: 14,
          broods: 3,
          daughterFood: 96,
        },
        timing: {
          activeTicks: 14,
          first: 0,
          last: 2100,
          longestQuietTicks: 599,
          counts: {
            movement: 3,
            assign: 7,
            recall: 0,
            brood: 3,
            expedition: 1,
          },
        },
        observations: [
          { tick: 420, kind: 'route', label: 'Forager contact shifted', ticksSinceOrder: 60, ticksToNextOrder: 30 },
          { tick: 900, kind: 'founding', label: 'Daughter nest opened', ticksSinceOrder: 90, ticksToNextOrder: 120 },
          { tick: 2700, kind: 'finish', label: 'Player victory reached', ticksSinceOrder: 600, ticksToNextOrder: null },
        ],
      },
    },
    {
      id: 'missing-home-section',
      label: 'Incomplete · Single-run report (no --home)',
      description:
        'Synthetic single-run report missing the comparison (--home) section, demonstrating explicit insufficient-evidence reporting.',
      report: {
        mission: 5,
        verified: true,
        ticksPerSecond: 30,
        v1: {
          tick: 2399,
          result: 'starvation',
          sugar: 0,
          protein: 4,
          broods: 1,
          daughterFood: 8,
        },
        timing: {
          activeTicks: 9,
          first: 0,
          last: 480,
          longestQuietTicks: 1918,
          counts: {
            movement: 2,
            assign: 6,
            recall: 0,
            brood: 0,
            expedition: 1,
          },
        },
        observations: [
          { tick: 919, kind: 'founding', label: 'Daughter nest opened', ticksSinceOrder: 439, ticksToNextOrder: 1480 },
          { tick: 1800, kind: 'risk', label: 'Empty sugar stores', ticksSinceOrder: 1320, ticksToNextOrder: 599 },
          { tick: 2399, kind: 'finish', label: 'Starvation', ticksSinceOrder: 1919, ticksToNextOrder: null },
        ],
      },
    },
  ]);

  function getFixtureById(id) {
    return SYNTHETIC_FIXTURES.find((f) => f.id === id) || null;
  }

  return {
    SYNTHETIC_FIXTURES,
    getFixtureById,
  };
});
