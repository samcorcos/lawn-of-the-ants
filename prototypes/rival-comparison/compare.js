(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.RivalComparisonModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SUPPORTED_MISSIONS = Object.freeze([4, 5]);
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

  function validateTiming(timing) {
    if (timing === undefined) return { status: 'absent', data: null };
    if (!isPlainObject(timing)) return { status: 'invalid', data: null };

    const counts = isPlainObject(timing.counts)
      ? {
          movement: isNonNegativeInt(timing.counts.movement) ? timing.counts.movement : null,
          assign: isNonNegativeInt(timing.counts.assign) ? timing.counts.assign : null,
          recall: isNonNegativeInt(timing.counts.recall) ? timing.counts.recall : null,
          brood: isNonNegativeInt(timing.counts.brood) ? timing.counts.brood : null,
          expedition: isNonNegativeInt(timing.counts.expedition) ? timing.counts.expedition : null,
        }
      : null;

    return {
      status: 'present',
      data: {
        activeTicks: isNonNegativeInt(timing.activeTicks) ? timing.activeTicks : null,
        first: timing.first === null || isNonNegativeInt(timing.first) ? timing.first : null,
        last: timing.last === null || isNonNegativeInt(timing.last) ? timing.last : null,
        longestQuietTicks: isNonNegativeInt(timing.longestQuietTicks) ? timing.longestQuietTicks : null,
        counts,
      },
    };
  }

  function validateObservations(observations) {
    if (observations === undefined) return { status: 'absent', items: [] };
    if (!Array.isArray(observations)) return { status: 'invalid', items: [] };

    const items = observations.map((entry) => {
      if (!isPlainObject(entry)) return null;
      const tick = isNonNegativeInt(entry.tick) ? entry.tick : null;
      const kind = typeof entry.kind === 'string' && entry.kind.trim() ? entry.kind : null;
      const label = typeof entry.label === 'string' && entry.label.trim() ? entry.label : null;
      const ticksSinceOrder =
        entry.ticksSinceOrder === null || isNonNegativeInt(entry.ticksSinceOrder)
          ? entry.ticksSinceOrder
          : null;
      const ticksToNextOrder =
        entry.ticksToNextOrder === null || isNonNegativeInt(entry.ticksToNextOrder)
          ? entry.ticksToNextOrder
          : null;
      if (tick === null || kind === null || label === null) return null;
      return { tick, kind, label, ticksSinceOrder, ticksToNextOrder };
    });

    if (items.some((item) => item === null)) {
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
   * Checks internal consistency between `v1`, `comparison`, `firstVisibleDifference`,
   * `unusedCommandTicks`, and `replay_case.cjs --home` stopping rules.
   */
  function checkReportConsistency(original, home, firstVisibleDifference, unusedCommandTicks, contradictions, reasons) {
    if (!original.present || !home.present) return;

    if (original.result === 'unfinished') {
      contradictions.push('unfinished-original');
      reasons.push(
        'Contradictory report: original (`v1`) result is `unfinished`, but `replay_case.cjs` only accepts finished replays.'
      );
    }

    if (original.tick !== null && home.tick !== null) {
      if (home.tick > original.tick) {
        contradictions.push('home-horizon-exceeds-original');
        reasons.push(
          `Incoherent horizons: Home tick (${home.tick}) is after original tick (${original.tick}), which \`replay_case.cjs --home\` cannot produce because it stops on or before the original cutoff.`
        );
      } else if (home.tick < original.tick && home.result === 'unfinished') {
        contradictions.push('unfinished-before-cutoff');
        reasons.push(
          `Contradictory outcome: Home stopped early at tick ${home.tick} (before original tick ${original.tick}) while still \`unfinished\`.`
        );
      } else if (home.tick === original.tick && unusedCommandTicks !== null && unusedCommandTicks > 0) {
        contradictions.push('unused-commands-at-equal-horizon');
        reasons.push(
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
        contradictions.push('null-divergence-with-unequal-finals');
        reasons.push(
          `Contradictory observation data: \`comparison.firstVisibleDifference\` is \`null\` (identical observations throughout), yet \`v1\` and \`comparison\` disagree on: ${differing.join(', ')}.`
        );
      }
    } else if (typeof firstVisibleDifference === 'number') {
      if (firstVisibleDifference === 0) {
        contradictions.push('zero-divergence-tick');
        reasons.push(
          'Contradictory observation data: `comparison.firstVisibleDifference` cannot be tick 0 because divergence is checked after each simulation step (earliest tick 1).'
        );
      }
      if (home.tick !== null && firstVisibleDifference > home.tick) {
        contradictions.push('divergence-after-home-horizon');
        reasons.push(
          `Contradictory observation data: \`comparison.firstVisibleDifference\` (${firstVisibleDifference}) is after Home ended (tick ${home.tick}).`
        );
      }
      if (original.tick !== null && firstVisibleDifference > original.tick) {
        contradictions.push('divergence-after-original-horizon');
        reasons.push(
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
      isFiniteNumber(report.ticksPerSecond) && report.ticksPerSecond > 0
        ? report.ticksPerSecond
        : null;
    if (report.ticksPerSecond !== undefined && ticksPerSecond === null) {
      reasons.push('`ticksPerSecond` is invalid; displaying ticks without seconds conversion.');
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

      if (typeof report.comparison.policy === 'string' && report.comparison.policy.trim()) {
        policy = report.comparison.policy.trim();
      } else {
        missingFields.push('comparison.policy');
        reasons.push('Missing or invalid `comparison.policy` (expected non-empty policy label).');
      }
    }

    if (missingFields.some((f) => f.startsWith('v1.') || f.startsWith('comparison.'))) {
      const fieldList = missingFields.filter((f) => f.startsWith('v1.') || f.startsWith('comparison.'));
      reasons.push(`Missing or invalid required report fields: ${fieldList.join(', ')}.`);
    }
    for (const detail of invalidDetails) {
      reasons.push(detail);
    }

    checkReportConsistency(
      original,
      home,
      firstVisibleDifference,
      unusedCommandTicks,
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
    const timing = validateTiming(report.timing);
    const observations = validateObservations(report.observations);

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
