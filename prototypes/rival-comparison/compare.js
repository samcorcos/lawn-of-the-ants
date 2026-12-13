(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.RivalComparisonModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SUPPORTED_MISSIONS = Object.freeze([4, 5]);
  const EXPECTED_TICKS_PER_SECOND = 30;
  const KNOWN_COMPARISON_POLICIES = Object.freeze([
    'Home · fixed orders, no player adaptation',
  ]);
  const MISSION_MAX_TICKS = Object.freeze({
    4: 240 * EXPECTED_TICKS_PER_SECOND,
    5: 300 * EXPECTED_TICKS_PER_SECOND,
  });
  const BROOD_HATCH_TICKS = 12 * EXPECTED_TICKS_PER_SECOND + 1;
  const MAX_REPORT_BYTES = 200000;
  const MAX_BROODS = 3;

  const RESULT_META = Object.freeze({
    unfinished: Object.freeze({
      key: 'unfinished',
      category: 'unfinished',
      label: 'Unfinished · Still active at cutoff',
      shortLabel: 'Unfinished',
      isLoss: false,
      isFinished: false,
      note: 'Not a loss: the alternate race was still live when the trial stopped at this horizon.',
    }),
    victory: Object.freeze({
      key: 'victory',
      category: 'win',
      label: 'Victory',
      shortLabel: 'Victory',
      isLoss: false,
      isFinished: true,
      note: 'Player colony won (by reaching scenario targets or rival starvation).',
    }),
    timeout: Object.freeze({
      key: 'timeout',
      category: 'loss',
      label: 'Loss · Timeout',
      shortLabel: 'Loss (timeout)',
      isLoss: true,
      isFinished: true,
      note: 'The scenario reached its time limit before victory.',
    }),
    starvation: Object.freeze({
      key: 'starvation',
      category: 'loss',
      label: 'Loss · Starvation',
      shortLabel: 'Loss (starvation)',
      isLoss: true,
      isFinished: true,
      note: 'The player colony starved before finishing.',
    }),
    'rival victory': Object.freeze({
      key: 'rival victory',
      category: 'loss',
      label: 'Loss · Rival victory',
      shortLabel: 'Loss (rival victory)',
      isLoss: true,
      isFinished: true,
      note: 'The opponent completed its finish condition first.',
    }),
    draw: Object.freeze({
      key: 'draw',
      category: 'draw',
      label: 'Draw',
      shortLabel: 'Draw',
      isLoss: false,
      isFinished: true,
      note: 'Both sides reached a finish condition on the same tick.',
    }),
  });

  const METRIC_SPECS = Object.freeze([
    { key: 'sugar', label: 'Sugar', group: 'food' },
    { key: 'protein', label: 'Protein', group: 'food' },
    { key: 'daughterFood', label: 'Daughter food', group: 'food' },
    { key: 'broods', label: 'Broods', group: 'hatching' },
  ]);

  function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function isNonNegativeInt(value) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  /**
   * Formats an arbitrary untrusted JSON value for diagnostics without calling
   * object `.toString()` or `.valueOf()` hooks (safe against `{"toString": null}`).
   */
  function safeDescribeValue(value) {
    if (value === null) return 'null';
    if (value === undefined) return 'undefined';
    const kind = typeof value;
    if (kind === 'string') return JSON.stringify(value.slice(0, 64));
    if (kind === 'number' || kind === 'boolean') return String(value);
    if (Array.isArray(value)) return `array(len=${value.length})`;
    return 'object';
  }

  function classifyResult(result) {
    if (typeof result === 'string' && Object.prototype.hasOwnProperty.call(RESULT_META, result)) {
      return RESULT_META[result];
    }
    return {
      key: typeof result === 'string' ? result : null,
      category: 'insufficient',
      label: 'Insufficient evidence',
      shortLabel: 'Insufficient evidence',
      isLoss: null,
      isFinished: null,
      note: 'Result value is missing or unrecognized.',
    };
  }

  function formatSeconds(tick, ticksPerSecond) {
    if (!isNonNegativeInt(tick) || !isFiniteNumber(ticksPerSecond) || ticksPerSecond <= 0) {
      return null;
    }
    return `${(tick / ticksPerSecond).toFixed(1)}s`;
  }

  function validateScoreSection(section, prefix, missingFields, invalidDetails) {
    if (!isPlainObject(section)) {
      missingFields.push(prefix);
      return {
        present: false,
        tick: null,
        result: null,
        resultMeta: classifyResult(null),
        sugar: null,
        protein: null,
        broods: null,
        daughterFood: null,
      };
    }

    const tick = isNonNegativeInt(section.tick) ? section.tick : null;
    if (tick === null) missingFields.push(`${prefix}.tick`);

    const resultMeta = classifyResult(section.result);
    const result = resultMeta.category === 'insufficient' ? null : section.result;
    if (result === null) missingFields.push(`${prefix}.result`);

    const parsed = {
      present: true,
      tick,
      result,
      resultMeta,
    };

    for (const { key } of METRIC_SPECS) {
      const value = section[key];
      if (key === 'broods') {
        if (isNonNegativeInt(value) && value <= MAX_BROODS) {
          parsed[key] = value;
        } else {
          parsed[key] = null;
          missingFields.push(`${prefix}.${key}`);
          if (isFiniteNumber(value) && value > MAX_BROODS) {
            invalidDetails.push(
              `Invalid \`${prefix}.broods\` (${value}): Yard missions 4 and 5 allow at most ${MAX_BROODS} broods.`
            );
          }
        }
      } else if (isFiniteNumber(value) && value >= 0) {
        parsed[key] = value;
      } else {
        parsed[key] = null;
        missingFields.push(`${prefix}.${key}`);
      }
    }

    return parsed;
  }

  function computeHorizon(original, home, ticksPerSecond) {
    if (original.tick === null || home.tick === null) {
      return {
        status: 'insufficient',
        differs: null,
        originalTick: original.tick,
        homeTick: home.tick,
        deltaTicks: null,
        originalSeconds: formatSeconds(original.tick, ticksPerSecond),
        homeSeconds: formatSeconds(home.tick, ticksPerSecond),
        summary: 'Insufficient evidence to compare measured horizons.',
      };
    }

    const deltaTicks = home.tick - original.tick;
    const originalSeconds = formatSeconds(original.tick, ticksPerSecond);
    const homeSeconds = formatSeconds(home.tick, ticksPerSecond);

    if (deltaTicks !== 0) {
      const direction = deltaTicks < 0
        ? `${Math.abs(deltaTicks)} ticks earlier`
        : `${deltaTicks} ticks later`;
      return {
        status: deltaTicks < 0 ? 'home-shorter' : 'incoherent',
        differs: true,
        originalTick: original.tick,
        homeTick: home.tick,
        deltaTicks,
        originalSeconds,
        homeSeconds,
        summary:
          `Measured horizons differ: original ended at tick ${original.tick}, ` +
          `while Home was measured through tick ${home.tick} (${direction}).`,
      };
    }

    const cutoffNote = home.result === 'unfinished'
      ? `Both runs were measured to tick ${original.tick}; Home remained active at that cutoff (unfinished, not a loss).`
      : `Both runs were measured to the same horizon (tick ${original.tick}).`;

    return {
      status: 'equal',
      differs: false,
      originalTick: original.tick,
      homeTick: home.tick,
      deltaTicks: 0,
      originalSeconds,
      homeSeconds,
      summary: cutoffNote,
    };
  }

  function computeMetricDeltas(original, home) {
    return METRIC_SPECS.map((spec) => {
      const v1Val = original[spec.key];
      const homeVal = home[spec.key];
      if (!isFiniteNumber(v1Val) || !isFiniteNumber(homeVal)) {
        return {
          key: spec.key,
          label: spec.label,
          group: spec.group,
          original: isFiniteNumber(v1Val) ? v1Val : null,
          home: isFiniteNumber(homeVal) ? homeVal : null,
          delta: null,
          status: 'insufficient',
        };
      }
      const delta = homeVal - v1Val;
      return {
        key: spec.key,
        label: spec.label,
        group: spec.group,
        original: v1Val,
        home: homeVal,
        delta,
        status: delta === 0 ? 'unchanged' : delta > 0 ? 'higher' : 'lower',
      };
    });
  }

  function validateTiming(timing, missingFields, reasons) {
    if (timing === undefined) {
      missingFields.push('timing');
      reasons.push('Missing `timing` section from `replay_case.cjs`.');
      return { status: 'absent', data: null };
    }
    if (!isPlainObject(timing)) {
      missingFields.push('timing');
      reasons.push('Invalid `timing` section (expected object).');
      return { status: 'invalid', data: null };
    }

    const activeTicks = isNonNegativeInt(timing.activeTicks) ? timing.activeTicks : null;
    if (activeTicks === null) missingFields.push('timing.activeTicks');

    const first = timing.first === null || isNonNegativeInt(timing.first) ? timing.first : undefined;
    if (first === undefined) missingFields.push('timing.first');

    const last = timing.last === null || isNonNegativeInt(timing.last) ? timing.last : undefined;
    if (last === undefined) missingFields.push('timing.last');

    const longestQuietTicks = isNonNegativeInt(timing.longestQuietTicks) ? timing.longestQuietTicks : null;
    if (longestQuietTicks === null) missingFields.push('timing.longestQuietTicks');

    let counts = null;
    if (!isPlainObject(timing.counts)) {
      missingFields.push('timing.counts');
    } else {
      counts = {};
      for (const key of ['movement', 'assign', 'recall', 'brood', 'expedition']) {
        if (isNonNegativeInt(timing.counts[key])) {
          counts[key] = timing.counts[key];
        } else {
          counts[key] = null;
          missingFields.push(`timing.counts.${key}`);
        }
      }
    }

    return {
      status: 'present',
      data: {
        activeTicks,
        first: first === undefined ? null : first,
        last: last === undefined ? null : last,
        longestQuietTicks,
        counts,
      },
    };
  }

  function validateObservations(observations, missingFields, reasons) {
    if (observations === undefined) {
      missingFields.push('observations');
      reasons.push('Missing `observations` array from `replay_case.cjs`.');
      return { status: 'absent', items: [] };
    }
    if (!Array.isArray(observations)) {
      missingFields.push('observations');
      reasons.push('Invalid `observations` field (expected array).');
      return { status: 'invalid', items: [] };
    }
    if (observations.length === 0) {
      missingFields.push('observations');
      reasons.push('Empty `observations` array: finished `replay_case.cjs` reports always include recorded events.');
      return { status: 'invalid', items: [] };
    }

    const items = observations.map((entry) => {
      if (!isPlainObject(entry)) return null;
      const tick = isNonNegativeInt(entry.tick) ? entry.tick : null;
      const kind = typeof entry.kind === 'string' && entry.kind.trim() ? entry.kind : null;
      const label = typeof entry.label === 'string' && entry.label.trim() ? entry.label : null;
      const validSince = entry.ticksSinceOrder === null || isNonNegativeInt(entry.ticksSinceOrder);
      const validToNext = entry.ticksToNextOrder === null || isNonNegativeInt(entry.ticksToNextOrder);
      if (tick === null || kind === null || label === null || !validSince || !validToNext) {
        return null;
      }
      return {
        tick,
        kind,
        label,
        ticksSinceOrder: entry.ticksSinceOrder,
        ticksToNextOrder: entry.ticksToNextOrder,
      };
    });

    if (items.some((item) => item === null)) {
      missingFields.push('observations');
      reasons.push('Invalid entry in `observations` array.');
      return { status: 'invalid', items: items.filter(Boolean) };
    }
    return { status: 'present', items };
  }

  function summarizeChanges(status, original, home, deltas, horizon, firstVisibleDifference) {
    if (status !== 'ready') {
      return {
        foodChanged: null,
        hatchingChanged: null,
        resultChanged: null,
        headline: 'Insufficient evidence to compare outcomes.',
        points: [],
      };
    }

    const foodDeltas = deltas.filter((d) => d.group === 'food');
    const broodDelta = deltas.find((d) => d.key === 'broods');
    const foodChanged = foodDeltas.some((d) => d.delta !== 0);
    const hatchingChanged = broodDelta ? broodDelta.delta !== 0 : false;
    const resultChanged = original.result !== home.result || horizon.differs === true;

    const foodSummary = foodChanged
      ? foodDeltas
          .filter((d) => d.delta !== 0)
          .map((d) => `${d.label} ${d.delta > 0 ? '+' : ''}${d.delta} (${d.original} → ${d.home})`)
          .join(', ')
      : 'No difference in recorded food totals (sugar, protein, daughter food).';

    const hatchingSummary = hatchingChanged
      ? `Broods ${broodDelta.delta > 0 ? '+' : ''}${broodDelta.delta} (${broodDelta.original} → ${broodDelta.home}).`
      : `Broods unchanged (${original.broods}).`;

    let resultSummary;
    if (original.result === home.result && !horizon.differs) {
      resultSummary = `Result and horizon matched: ${original.resultMeta.shortLabel} at tick ${original.tick}.`;
    } else if (home.result === 'unfinished') {
      resultSummary =
        `Original finished as ${original.resultMeta.shortLabel} at tick ${original.tick}; ` +
        `Home was still active (unfinished, not a loss) at tick ${home.tick}.`;
    } else if (original.result === home.result && horizon.differs) {
      resultSummary =
        `Same outcome (${original.resultMeta.shortLabel}), ` +
        `but horizons differed (tick ${original.tick} vs tick ${home.tick}).`;
    } else {
      resultSummary =
        `Result changed from ${original.resultMeta.shortLabel} (tick ${original.tick}) ` +
        `to ${home.resultMeta.shortLabel} (tick ${home.tick}).`;
    }

    let headline;
    if (firstVisibleDifference === null && !foodChanged && !hatchingChanged && !resultChanged) {
      headline = 'No observed difference against Home.';
    } else if (original.result === home.result && !horizon.differs) {
      headline = 'Same finish, but observed observations or quantities diverged.';
    } else {
      headline = 'Measured finish or horizon changed against Home.';
    }

    return {
      foodChanged,
      hatchingChanged,
      resultChanged,
      headline,
      points: [
        { area: 'Food', changed: foodChanged, text: foodSummary },
        { area: 'Hatching', changed: hatchingChanged, text: hatchingSummary },
        { area: 'Result', changed: resultChanged, text: resultSummary },
      ],
    };
  }

  /**
   * Checks internal consistency between `mission`, `v1`, `comparison`,
   * `firstVisibleDifference`, `unusedCommandTicks`, `timing`, `observations`,
   * and Yard engine / `replay_case.cjs --home` rules.
   */
  function checkReportConsistency(
    mission,
    original,
    home,
    firstVisibleDifference,
    unusedCommandTicks,
    timing,
    observations,
    contradictions,
    reasons
  ) {
    const pushContradiction = (code, message) => {
      if (!contradictions.includes(code)) contradictions.push(code);
      reasons.push(message);
    };

    const maxTicks = mission !== null ? MISSION_MAX_TICKS[mission] : null;
    for (const [label, side] of [['v1', original], ['comparison', home]]) {
      if (!side.present) continue;
      if (maxTicks !== null && side.tick !== null && side.tick > maxTicks) {
        pushContradiction(
          'horizon-exceeds-mission-limit',
          `Contradictory horizon: \`${label}.tick\` (${side.tick}) exceeds the Yard Mission ${mission} duration (${maxTicks} ticks).`
        );
      }
      if (maxTicks !== null && side.result === 'timeout' && side.tick !== null && side.tick !== maxTicks) {
        pushContradiction(
          'timeout-tick-mismatch',
          `Contradictory timeout: \`${label}.result\` is \`timeout\` at tick ${side.tick}, but Mission ${mission} times out at tick ${maxTicks}.`
        );
      }
      if (side.result === 'starvation' && side.sugar !== null && side.sugar !== 0) {
        pushContradiction(
          'starvation-with-nonzero-sugar',
          `Contradictory starvation: \`${label}.result\` is \`starvation\`, yet \`${label}.sugar\` is ${side.sugar} instead of 0.`
        );
      }
    }

    if (mission === 4) {
      if (
        (original.present && original.daughterFood !== null && original.daughterFood > 0) ||
        (home.present && home.daughterFood !== null && home.daughterFood > 0)
      ) {
        pushContradiction(
          'mission4-daughter-deliveries',
          'Impossible Mission 4 report: Yard Mission 4 has no daughter nest, so `daughterFood` must be 0.'
        );
      }
      if (
        observations.status === 'present' &&
        observations.items.some((ev) => ev.kind.trim().toLowerCase() === 'founding')
      ) {
        pushContradiction(
          'mission4-founding-observation',
          'Impossible Mission 4 report: Yard Mission 4 has no daughter nest founding (`founding` observation).'
        );
      }
      if (typeof firstVisibleDifference === 'number') {
        pushContradiction(
          'mission4-visible-divergence',
          `Impossible Mission 4 divergence: Mission 4 has no planter expansion, so \`comparison.firstVisibleDifference\` must be \`null\` (got ${firstVisibleDifference}).`
        );
      }
    }

    if (timing.status === 'present' && timing.data) {
      const t = timing.data;
      const c = t.counts;
      if (t.activeTicks === 0) {
        if (t.first !== null || t.last !== null) {
          pushContradiction(
            'silent-run-with-order-ticks',
            'Contradictory timing: `timing.activeTicks` is 0, so `timing.first` and `timing.last` must both be `null`.'
          );
        }
        if (c && ['movement', 'assign', 'recall', 'brood', 'expedition'].some((k) => c[k] !== null && c[k] > 0)) {
          pushContradiction(
            'silent-run-with-nonzero-counts',
            'Contradictory timing: `timing.activeTicks` is 0, so all `timing.counts` fields must be 0.'
          );
        }
        if (original.present && original.tick !== null && t.longestQuietTicks !== null && t.longestQuietTicks !== original.tick) {
          pushContradiction(
            'silent-run-quiet-gap-mismatch',
            `Contradictory timing: silent run has \`longestQuietTicks\` (${t.longestQuietTicks}) != \`v1.tick\` (${original.tick}).`
          );
        }
      } else if (t.activeTicks !== null && t.activeTicks > 0) {
        if (t.first === null || t.last === null) {
          pushContradiction(
            'active-run-missing-order-bounds',
            'Contradictory timing: `timing.activeTicks` > 0 requires non-null `timing.first` and `timing.last`.'
          );
        } else {
          if (t.first > t.last) {
            pushContradiction(
              'inverted-order-bounds',
              `Contradictory timing: \`timing.first\` (${t.first}) is after \`timing.last\` (${t.last}).`
            );
          }
          if (t.activeTicks === 1 && t.first !== t.last) {
            pushContradiction(
              'single-order-bounds-mismatch',
              `Contradictory timing: \`timing.activeTicks\` is 1, so \`timing.first\` (${t.first}) must equal \`timing.last\` (${t.last}).`
            );
          }
        }
        if (c && c.movement !== null && c.assign !== null && c.recall !== null && c.brood !== null && c.expedition !== null) {
          const actionTotal = c.assign + c.recall + c.brood + c.expedition;
          if (c.movement > t.activeTicks || actionTotal > t.activeTicks) {
            pushContradiction(
              'timing-counts-exceed-active-ticks',
              'Contradictory timing: movement or action counts exceed `timing.activeTicks`.'
            );
          }
        }
        if (unusedCommandTicks !== null && unusedCommandTicks > t.activeTicks) {
          pushContradiction(
            'unused-commands-exceed-active-ticks',
            `Contradictory order count: \`comparison.unusedCommandTicks\` (${unusedCommandTicks}) exceeds \`timing.activeTicks\` (${t.activeTicks}).`
          );
        }
        if (home.present && home.tick !== null && unusedCommandTicks !== null && t.last !== null) {
          if (unusedCommandTicks === 0 && t.last >= home.tick) {
            pushContradiction(
              'order-after-home-cutoff-without-unused-count',
              `Contradictory timing: \`timing.last\` (${t.last}) is at or after Home cutoff (${home.tick}), yet \`unusedCommandTicks\` is 0.`
            );
          } else if (unusedCommandTicks > 0 && t.last < home.tick) {
            pushContradiction(
              'unused-commands-without-order-after-cutoff',
              `Contradictory timing: \`unusedCommandTicks\` is ${unusedCommandTicks}, yet \`timing.last\` (${t.last}) is before Home cutoff (${home.tick}).`
            );
          }
        }
      }

      if (c && c.brood !== null) {
        if (original.present && original.broods !== null && original.broods > c.brood) {
          pushContradiction(
            'broods-exceed-brood-orders',
            `Impossible brood count: \`v1.broods\` (${original.broods}) exceeds recorded \`timing.counts.brood\` (${c.brood}).`
          );
        }
        if (home.present && home.broods !== null && home.broods > c.brood) {
          pushContradiction(
            'broods-exceed-brood-orders',
            `Impossible brood count: \`comparison.broods\` (${home.broods}) exceeds recorded \`timing.counts.brood\` (${c.brood}).`
          );
        }
      }

      if (mission === 5 && c && c.expedition === 0) {
        if (
          (original.present && original.daughterFood !== null && original.daughterFood > 0) ||
          (home.present && home.daughterFood !== null && home.daughterFood > 0)
        ) {
          pushContradiction(
            'daughter-deliveries-without-expedition',
            'Impossible daughter deliveries: `daughterFood` > 0 requires at least one expedition order (`timing.counts.expedition` >= 1).'
          );
        }
        if (
          observations.status === 'present' &&
          observations.items.some((ev) => ev.kind.trim().toLowerCase() === 'founding')
        ) {
          pushContradiction(
            'founding-without-expedition',
            'Impossible founding observation: a `founding` event requires at least one expedition order (`timing.counts.expedition` >= 1).'
          );
        }
      }
    }

    const earliestOrderTick = timing.status === 'present' && timing.data && timing.data.first !== null
      ? timing.data.first
      : 0;
    for (const [label, side] of [['v1', original], ['comparison', home]]) {
      if (!side.present || side.broods === null || side.broods === 0 || side.tick === null) continue;
      const minHatchTick = earliestOrderTick + side.broods * BROOD_HATCH_TICKS;
      if (side.tick < minHatchTick) {
        pushContradiction(
          'broods-exceed-time-capacity',
          `Impossible brood timing: \`${label}.broods\` (${side.broods}) cannot hatch by tick ${side.tick} (requires at least tick ${minHatchTick}).`
        );
      }
    }

    if (observations.status === 'present') {
      if (original.present && original.tick !== null && observations.items.some((ev) => ev.tick > original.tick)) {
        pushContradiction(
          'observation-after-original-horizon',
          `Contradictory observations: an event occurs after \`v1.tick\` (${original.tick}).`
        );
      }
      if (timing.status === 'present' && timing.data && timing.data.activeTicks !== null) {
        const t = timing.data;
        if (t.activeTicks === 0) {
          if (observations.items.some((ev) => ev.ticksSinceOrder !== null || ev.ticksToNextOrder !== null)) {
            pushContradiction(
              'observation-order-distance-in-silent-run',
              'Contradictory observations: silent run (`activeTicks: 0`) must have `null` order distances.'
            );
          }
        } else if (t.first !== null && t.last !== null) {
          for (const ev of observations.items) {
            if (ev.tick <= t.first && ev.ticksSinceOrder !== null) {
              pushContradiction(
                'observation-order-distance-mismatch',
                `Contradictory observation at tick ${ev.tick}: \`ticksSinceOrder\` must be \`null\` on or before \`timing.first\` (${t.first}).`
              );
              break;
            }
            if (ev.tick > t.first && (ev.ticksSinceOrder === null || ev.tick - ev.ticksSinceOrder < t.first)) {
              pushContradiction(
                'observation-order-distance-mismatch',
                `Contradictory observation at tick ${ev.tick}: \`ticksSinceOrder\` is inconsistent with \`timing.first\` (${t.first}).`
              );
              break;
            }
            if (ev.tick > t.last && (ev.ticksToNextOrder !== null || ev.ticksSinceOrder !== ev.tick - t.last)) {
              pushContradiction(
                'observation-order-distance-mismatch',
                `Contradictory observation at tick ${ev.tick}: order distances after \`timing.last\` (${t.last}) must have \`ticksToNextOrder: null\` and \`ticksSinceOrder: ${ev.tick - t.last}\`.`
              );
              break;
            }
          }
        }
      }
    }

    if (!original.present || !home.present) return;

    if (original.result === 'unfinished') {
      pushContradiction(
        'unfinished-original',
        'Contradictory report: original (`v1`) result is `unfinished`, but `replay_case.cjs` only accepts finished replays.'
      );
    }

    if (original.tick !== null && home.tick !== null) {
      if (home.tick > original.tick) {
        pushContradiction(
          'home-horizon-exceeds-original',
          `Incoherent horizons: Home tick (${home.tick}) is after original tick (${original.tick}), which \`replay_case.cjs --home\` cannot produce because it stops on or before the original cutoff.`
        );
      } else if (home.tick < original.tick && home.result === 'unfinished') {
        pushContradiction(
          'unfinished-before-cutoff',
          `Contradictory outcome: Home stopped early at tick ${home.tick} (before original tick ${original.tick}) while still \`unfinished\`.`
        );
      } else if (home.tick === original.tick && unusedCommandTicks !== null && unusedCommandTicks > 0) {
        pushContradiction(
          'unused-commands-at-equal-horizon',
          `Contradictory order count: \`comparison.unusedCommandTicks\` is ${unusedCommandTicks}, but Home ran through the full original horizon (tick ${original.tick}).`
        );
      }
    }

    if (firstVisibleDifference === null) {
      const differing = [];
      if (original.tick !== null && home.tick !== null && original.tick !== home.tick) differing.push('tick');
      if (original.result !== null && home.result !== null && original.result !== home.result) differing.push('result');
      for (const { key } of METRIC_SPECS) {
        if (original[key] !== null && home[key] !== null && original[key] !== home[key]) {
          differing.push(key);
        }
      }
      if (differing.length > 0) {
        pushContradiction(
          'null-divergence-with-unequal-finals',
          `Contradictory observation data: \`comparison.firstVisibleDifference\` is \`null\` (identical observations throughout), yet \`v1\` and \`comparison\` disagree on: ${differing.join(', ')}.`
        );
      }
    } else if (typeof firstVisibleDifference === 'number') {
      if (firstVisibleDifference === 0) {
        pushContradiction(
          'zero-divergence-tick',
          'Contradictory observation data: `comparison.firstVisibleDifference` cannot be tick 0 because divergence is checked after each simulation step (earliest tick 1).'
        );
      }
      if (home.tick !== null && firstVisibleDifference > home.tick) {
        pushContradiction(
          'divergence-after-home-horizon',
          `Contradictory observation data: \`comparison.firstVisibleDifference\` (${firstVisibleDifference}) is after Home ended (tick ${home.tick}).`
        );
      }
      if (original.tick !== null && firstVisibleDifference > original.tick) {
        pushContradiction(
          'divergence-after-original-horizon',
          `Contradictory observation data: \`comparison.firstVisibleDifference\` (${firstVisibleDifference}) is after original ended (tick ${original.tick}).`
        );
      }
    }
  }

  function buildComparisonViewModel(report) {
    const reasons = [];
    const missingFields = [];
    const invalidDetails = [];
    const contradictions = [];

    if (!isPlainObject(report)) {
      return {
        status: 'insufficient_evidence',
        reasons: ['Input is not a JSON object from `replay_case.cjs --home`.'],
        missingFields: ['report'],
        contradictions: [],
        mission: null,
        rawMission: null,
        reportedVerified: false,
        viewerChecks: {
          schemaValid: false,
          internallyConsistent: false,
          passed: false,
        },
        ticksPerSecond: null,
        original: null,
        home: null,
        firstVisibleDifference: undefined,
        firstVisibleDifferenceSeconds: null,
        unusedCommandTicks: null,
        policy: null,
        horizon: null,
        deltas: [],
        changes: summarizeChanges('insufficient_evidence'),
        timing: { status: 'absent', data: null },
        observations: { status: 'absent', items: [] },
      };
    }

    if (
      (Object.prototype.hasOwnProperty.call(report, 'tape') ||
        Object.prototype.hasOwnProperty.call(report, 'commands') ||
        Object.prototype.hasOwnProperty.call(report, 'checksum')) &&
      !Object.prototype.hasOwnProperty.call(report, 'v1') &&
      !Object.prototype.hasOwnProperty.call(report, 'comparison')
    ) {
      reasons.push(
        'Input appears to be a raw replay record or command tape rather than a `replay_case.cjs --home` JSON report.'
      );
    }

    const missionValid = SUPPORTED_MISSIONS.includes(report.mission);
    if (!missionValid) {
      missingFields.push('mission');
      reasons.push(
        report.mission === undefined || report.mission === null
          ? 'Missing `mission` field (supported Yard missions are 4 and 5).'
          : `Incompatible mission (${safeDescribeValue(report.mission)}): only Yard missions 4 and 5 are supported.`
      );
    }

    const reportedVerified = report.verified === true;
    if (!reportedVerified) {
      missingFields.push('verified');
      reasons.push('Report does not assert `verified: true`.');
    }

    const ticksPerSecond =
      report.ticksPerSecond === EXPECTED_TICKS_PER_SECOND
        ? EXPECTED_TICKS_PER_SECOND
        : null;
    if (ticksPerSecond === null) {
      missingFields.push('ticksPerSecond');
      reasons.push(
        report.ticksPerSecond === undefined
          ? 'Missing `ticksPerSecond` (expected `30` from `replay_case.cjs`).'
          : `Unsupported \`ticksPerSecond\` (${safeDescribeValue(report.ticksPerSecond)}): \`replay_case.cjs\` records at 30 Hz.`
      );
    }

    const original = validateScoreSection(report.v1, 'v1', missingFields, invalidDetails);
    if (!original.present) {
      reasons.push('Missing `v1` (original rival) section.');
    }

    const hasComparison = isPlainObject(report.comparison);
    const home = validateScoreSection(report.comparison, 'comparison', missingFields, invalidDetails);
    if (!hasComparison) {
      reasons.push('Missing `comparison` (--home) section; a single-run report cannot show a rival comparison.');
    }

    let firstVisibleDifference = undefined;
    let unusedCommandTicks = null;
    let policy = null;

    if (hasComparison) {
      const fvd = report.comparison.firstVisibleDifference;
      if (fvd === null || isNonNegativeInt(fvd)) {
        firstVisibleDifference = fvd;
      } else {
        missingFields.push('comparison.firstVisibleDifference');
        reasons.push('Missing or invalid `comparison.firstVisibleDifference` (expected null or non-negative integer tick).');
      }

      if (isNonNegativeInt(report.comparison.unusedCommandTicks)) {
        unusedCommandTicks = report.comparison.unusedCommandTicks;
      } else {
        missingFields.push('comparison.unusedCommandTicks');
        reasons.push('Missing or invalid `comparison.unusedCommandTicks`.');
      }

      if (typeof report.comparison.policy !== 'string' || !report.comparison.policy.trim()) {
        missingFields.push('comparison.policy');
        reasons.push('Missing or invalid `comparison.policy` (expected `Home · fixed orders, no player adaptation`).');
      } else if (!KNOWN_COMPARISON_POLICIES.includes(report.comparison.policy)) {
        missingFields.push('comparison.policy');
        reasons.push(
          `Unknown \`comparison.policy\` (${safeDescribeValue(report.comparison.policy)}): only \`${KNOWN_COMPARISON_POLICIES[0]}\` from \`replay_case.cjs --home\` is supported.`
        );
      } else {
        policy = report.comparison.policy;
      }
    }

    const timing = validateTiming(report.timing, missingFields, reasons);
    const observations = validateObservations(report.observations, missingFields, reasons);

    if (missingFields.some((f) => f.startsWith('v1.') || f.startsWith('comparison.') || f.startsWith('timing.'))) {
      const fieldList = missingFields.filter(
        (f) => f.startsWith('v1.') || f.startsWith('comparison.') || f.startsWith('timing.')
      );
      reasons.push(`Missing or invalid required report fields: ${fieldList.join(', ')}.`);
    }
    for (const detail of invalidDetails) {
      reasons.push(detail);
    }

    checkReportConsistency(
      missionValid ? report.mission : null,
      original,
      home,
      firstVisibleDifference,
      unusedCommandTicks,
      timing,
      observations,
      contradictions,
      reasons
    );

    const horizon = original.present && home.present
      ? computeHorizon(original, home, ticksPerSecond)
      : null;

    if (horizon && horizon.status === 'insufficient') {
      reasons.push('Insufficient evidence to compare original and Home horizon ticks.');
    }

    const deltas = original.present && home.present ? computeMetricDeltas(original, home) : [];

    const schemaValid = missingFields.length === 0 && missionValid && reportedVerified;
    const internallyConsistent = contradictions.length === 0;
    const status = schemaValid && internallyConsistent
      ? 'ready'
      : 'insufficient_evidence';

    const changes = summarizeChanges(
      status,
      original,
      home,
      deltas,
      horizon,
      firstVisibleDifference
    );

    return {
      status,
      reasons,
      missingFields,
      contradictions,
      mission: missionValid ? report.mission : null,
      rawMission:
        typeof report.mission === 'number' || typeof report.mission === 'string'
          ? report.mission
          : null,
      reportedVerified,
      viewerChecks: {
        schemaValid,
        internallyConsistent,
        passed: status === 'ready',
      },
      ticksPerSecond,
      original,
      home,
      firstVisibleDifference,
      firstVisibleDifferenceSeconds:
        typeof firstVisibleDifference === 'number'
          ? formatSeconds(firstVisibleDifference, ticksPerSecond)
          : null,
      unusedCommandTicks,
      policy,
      horizon,
      deltas,
      changes,
      timing,
      observations,
    };
  }

  function parseAndBuildComparison(rawInput) {
    if (typeof rawInput !== 'string' || !rawInput.trim()) {
      return buildComparisonViewModel(null);
    }
    if (rawInput.length > MAX_REPORT_BYTES) {
      const model = buildComparisonViewModel(null);
      model.reasons = [
        `Input exceeds the ${MAX_REPORT_BYTES.toLocaleString('en-US')}-character local limit.`,
      ];
      return model;
    }
    let parsed;
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      const model = buildComparisonViewModel(null);
      model.reasons = ['Invalid JSON: paste the JSON output produced by `node replay_case.cjs --home < race.json`.'];
      return model;
    }
    return buildComparisonViewModel(parsed);
  }

  return {
    SUPPORTED_MISSIONS,
    EXPECTED_TICKS_PER_SECOND,
    KNOWN_COMPARISON_POLICIES,
    MISSION_MAX_TICKS,
    BROOD_HATCH_TICKS,
    MAX_REPORT_BYTES,
    MAX_BROODS,
    RESULT_META,
    METRIC_SPECS,
    classifyResult,
    formatSeconds,
    buildComparisonViewModel,
    parseAndBuildComparison,
  };
});
