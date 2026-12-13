'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const {
  classifyResult,
  buildComparisonViewModel,
  parseAndBuildComparison,
  EXPECTED_TICKS_PER_SECOND,
  KNOWN_COMPARISON_POLICIES,
  MAX_REPORT_BYTES,
} = require('./compare.js');
const { SYNTHETIC_FIXTURES, getFixtureById } = require('./fixtures.js');
const { renderComparisonHtml } = require('./view.js');

test('Mission 5 scripted counterexample shows win vs unfinished at tick 3056 and divergence at 1315', () => {
  const fixture = getFixtureById('mission5-counterexample');
  assert(fixture);
  const model = buildComparisonViewModel(fixture.report);

  assert.equal(model.status, 'ready');
  assert.equal(model.mission, 5);
  assert.equal(model.reportedVerified, true);
  assert.equal(model.viewerChecks.schemaValid, true);
  assert.equal(model.viewerChecks.internallyConsistent, true);
  assert.equal(model.viewerChecks.passed, true);
  assert.equal(model.original.result, 'victory');
  assert.equal(model.original.tick, 3056);
  assert.equal(model.original.sugar, 71);
  assert.equal(model.original.daughterFood, 92);

  assert.equal(model.home.result, 'unfinished');
  assert.equal(model.home.resultMeta.isLoss, false);
  assert.equal(model.home.resultMeta.isFinished, false);
  assert.equal(model.home.tick, 3056);
  assert.equal(model.home.sugar, 63);
  assert.equal(model.home.daughterFood, 84);

  assert.equal(model.firstVisibleDifference, 1315);
  assert.equal(model.unusedCommandTicks, 0);
  assert.equal(model.horizon.differs, false);
  assert.equal(model.changes.foodChanged, true);
  assert.equal(model.changes.resultChanged, true);

  const byKey = Object.fromEntries(model.deltas.map((d) => [d.key, d]));
  assert.equal(byKey.sugar.delta, -8);
  assert.equal(byKey.daughterFood.delta, -8);
  assert.equal(byKey.protein.delta, 0);
  assert.equal(byKey.broods.delta, 0);

  const html = renderComparisonHtml(model);
  assert.match(html, /Input claims verified: true/);
  assert.match(html, /Viewer check: schema &amp; consistency passed/);
  assert.doesNotMatch(html, /Verified report/);
  assert.match(html, /Original rival \(v1\)/);
  assert.match(html, /Home-only rival \(comparison\)/);
  assert.match(html, /Unfinished · Still active at cutoff/);
  assert.match(html, /Not a loss/);
  assert.match(html, /First difference at tick 1315/);
  assert.match(html, /Same measured horizon/);
  assert.match(html, /-8/);
  assert.doesNotMatch(html, /badge-loss/);
});

test('Mission 4 matched control confirms identical observations and zero deltas', () => {
  const fixture = getFixtureById('mission4-control');
  assert(fixture);
  const model = buildComparisonViewModel(fixture.report);

  assert.equal(model.status, 'ready');
  assert.equal(model.mission, 4);
  assert.equal(model.firstVisibleDifference, null);
  assert.equal(model.horizon.differs, false);
  assert.equal(model.changes.foodChanged, false);
  assert.equal(model.changes.hatchingChanged, false);
  assert.equal(model.changes.resultChanged, false);
  assert.equal(model.original.resultMeta.isLoss, true);
  assert.equal(model.home.resultMeta.isLoss, true);
  for (const delta of model.deltas) assert.equal(delta.delta, 0);

  const html = renderComparisonHtml(model);
  assert.match(html, /No observed difference against Home/);
  assert.match(html, /No visible divergence/);
  assert.match(html, /None observed \(null\)/);
  assert.match(html, /Loss · Rival victory/);
  assert.doesNotMatch(html, /Horizons differ/);
});

test('Unequal endpoints flag earlier Home finish and reject Home ending after original cutoff', () => {
  const shorterHome = getFixtureById('unequal-horizons');
  const shorterModel = buildComparisonViewModel(shorterHome.report);

  assert.equal(shorterModel.status, 'ready');
  assert.equal(shorterModel.horizon.status, 'home-shorter');
  assert.equal(shorterModel.horizon.differs, true);
  assert.equal(shorterModel.horizon.deltaTicks, -360);
  assert.equal(shorterModel.unusedCommandTicks, 3);

  const shorterHtml = renderComparisonHtml(shorterModel);
  assert.match(shorterHtml, /Horizons differ/);
  assert.match(shorterHtml, /original ended at tick 2940, while Home was measured through tick 2580 \(360 ticks earlier\)/);
  assert.match(shorterHtml, /3 later recorded order\(s\) could not run/);

  // replay_case.cjs --home stops on or before v1.tick; a later Home ending cannot be a real report.
  const longerReport = structuredClone(shorterHome.report);
  longerReport.v1.tick = 1950;
  longerReport.comparison.tick = 2400;
  longerReport.comparison.unusedCommandTicks = 0;
  const longerModel = buildComparisonViewModel(longerReport);
  assert.equal(longerModel.status, 'insufficient_evidence');
  assert.equal(longerModel.viewerChecks.internallyConsistent, false);
  assert(longerModel.contradictions.includes('home-horizon-exceeds-original'));
  assert.match(renderComparisonHtml(longerModel), /Insufficient evidence/);
});

test('Early divergence with same winner highlights altered food and hatching within 3-brood maximum', () => {
  const fixture = getFixtureById('early-divergence-same-winner');
  const model = buildComparisonViewModel(fixture.report);

  assert.equal(model.status, 'ready');
  assert.equal(model.firstVisibleDifference, 420);
  assert.equal(model.original.result, 'victory');
  assert.equal(model.home.result, 'victory');
  assert.equal(model.original.broods, 2);
  assert.equal(model.home.broods, 3);
  assert.equal(model.horizon.differs, false);
  assert.equal(model.changes.foodChanged, true);
  assert.equal(model.changes.hatchingChanged, true);
  assert.equal(model.changes.resultChanged, false);

  const byKey = Object.fromEntries(model.deltas.map((d) => [d.key, d]));
  assert.equal(byKey.sugar.delta, 16);
  assert.equal(byKey.protein.delta, 4);
  assert.equal(byKey.broods.delta, 1);
  assert.equal(byKey.daughterFood.delta, 20);

  const html = renderComparisonHtml(model);
  assert.match(html, /Same finish, but observed observations or quantities diverged/);
  assert.match(html, /First difference at tick 420/);
  assert.match(html, /Broods \+1 \(2 → 3\)/);
  assert.match(html, /\+16/);
});

test('Unfinished race is strictly distinguished from every loss outcome', () => {
  const unfinished = classifyResult('unfinished');
  assert.equal(unfinished.category, 'unfinished');
  assert.equal(unfinished.isLoss, false);
  assert.equal(unfinished.isFinished, false);

  for (const lossResult of ['starvation', 'rival victory', 'timeout']) {
    const meta = classifyResult(lossResult);
    assert.equal(meta.category, 'loss');
    assert.equal(meta.isLoss, true);
    assert.equal(meta.isFinished, true);
  }

  for (const nonLossFinished of ['victory', 'draw']) {
    const meta = classifyResult(nonLossFinished);
    assert.equal(meta.isLoss, false);
    assert.equal(meta.isFinished, true);
  }
});

test('Incompatible mission, missing fields, bare reports, and malformed JSON report insufficient evidence without fabricated defaults', () => {
  const base = getFixtureById('mission5-counterexample').report;

  // 1. Missing --home comparison section (bare single-run report)
  const bareModel = buildComparisonViewModel(getFixtureById('missing-home-section').report);
  assert.equal(bareModel.status, 'insufficient_evidence');
  assert(bareModel.missingFields.includes('comparison'));
  const bareHtml = renderComparisonHtml(bareModel);
  assert.match(bareHtml, /Insufficient evidence/);
  assert.match(bareHtml, /Missing `comparison` \(--home\) section/);
  assert.doesNotMatch(bareHtml, /Home − Original/);

  // 2. Incompatible mission (mission 1 and mission 3)
  for (const badMission of [1, 3, 'patio', null]) {
    const r = structuredClone(base);
    r.mission = badMission;
    const m = buildComparisonViewModel(r);
    assert.equal(m.status, 'insufficient_evidence');
    assert(m.missingFields.includes('mission'));
    assert.match(renderComparisonHtml(m), /Insufficient evidence/);
  }

  // 3. Raw replay record / bare tape rejected cleanly
  const rawRecord = {
    version: 1,
    tape: { level: 5, seed: 7, tick: 2000, commands: [] },
    result: 1,
    summary: { sugar: 10 },
    signature: '12345678',
    checksum: 'abcdef01',
  };
  const rawModel = buildComparisonViewModel(rawRecord);
  assert.equal(rawModel.status, 'insufficient_evidence');
  assert.match(rawModel.reasons.join(' '), /raw replay record or command tape/);

  // 4. Null / missing required numeric, producer, or diagnostic fields must never default or pass
  const mutations = [
    [(r) => { r.v1.sugar = null; }, 'v1.sugar'],
    [(r) => { delete r.comparison.broods; }, 'comparison.broods'],
    [(r) => { delete r.comparison.tick; }, 'comparison.tick'],
    [(r) => { r.comparison.result = 'unknown-state'; }, 'comparison.result'],
    [(r) => { delete r.comparison.firstVisibleDifference; }, 'comparison.firstVisibleDifference'],
    [(r) => { r.comparison.unusedCommandTicks = null; }, 'comparison.unusedCommandTicks'],
    [(r) => { delete r.comparison.policy; }, 'comparison.policy'],
    [(r) => { r.comparison.policy = '   '; }, 'comparison.policy'],
    [(r) => { r.comparison.policy = 'Aggressive · adaptive'; }, 'comparison.policy'],
    [(r) => { r.comparison.policy = 'Home · fixed orders, adaptive rival'; }, 'comparison.policy'],
    [(r) => { delete r.ticksPerSecond; }, 'ticksPerSecond'],
    [(r) => { r.ticksPerSecond = 60; }, 'ticksPerSecond'],
    [(r) => { r.ticksPerSecond = 0; }, 'ticksPerSecond'],
    [(r) => { delete r.timing; }, 'timing'],
    [(r) => { r.timing = 'bad'; }, 'timing'],
    [(r) => { delete r.timing.counts; }, 'timing.counts'],
    [(r) => { delete r.timing.counts.brood; }, 'timing.counts.brood'],
    [(r) => { r.timing.activeTicks = -1; }, 'timing.activeTicks'],
    [(r) => { delete r.observations; }, 'observations'],
    [(r) => { r.observations = 'bad'; }, 'observations'],
    [(r) => { r.observations = []; }, 'observations'],
    [(r) => { r.observations[0].ticksSinceOrder = 'bad'; }, 'observations'],
    [(r) => { r.comparison.broods = 4; }, 'comparison.broods'],
    [(r) => { r.v1.broods = 4; }, 'v1.broods'],
    [(r) => { r.v1.sugar = -1; }, 'v1.sugar'],
    [(r) => { r.verified = false; }, 'verified'],
  ];

  assert.equal(EXPECTED_TICKS_PER_SECOND, 30);
  assert.deepEqual(KNOWN_COMPARISON_POLICIES, ['Home · fixed orders, no player adaptation']);

  for (const [mutate, expectedMissing] of mutations) {
    const r = structuredClone(base);
    mutate(r);
    const m = buildComparisonViewModel(r);
    assert.equal(m.status, 'insufficient_evidence', `Expected insufficient_evidence for ${expectedMissing}`);
    assert.equal(m.viewerChecks.schemaValid, false);
    assert.equal(m.viewerChecks.passed, false);
    assert(
      m.missingFields.includes(expectedMissing),
      `Expected missingFields to include ${expectedMissing}, got ${JSON.stringify(m.missingFields)}`
    );
    const html = renderComparisonHtml(m);
    assert.match(html, /Insufficient evidence/);
    assert.doesNotMatch(html, /Viewer check: schema &amp; consistency passed/);
    assert.doesNotMatch(html, /Home-only rival \(comparison\)/);
    assert.doesNotMatch(html, /Open-loop limits:/);
  }

  // Verify null sugar in partial display shows Missing rather than fabricated 0
  const nullSugar = structuredClone(base);
  nullSugar.v1.sugar = null;
  const nullSugarHtml = renderComparisonHtml(buildComparisonViewModel(nullSugar));
  assert.match(nullSugarHtml, /class="missing-value">Missing</);

  // 5. Malformed JSON, empty input, and oversized payload
  assert.equal(parseAndBuildComparison('').status, 'insufficient_evidence');
  assert.equal(parseAndBuildComparison('{bad-json-PRIVATE_SECRET').status, 'insufficient_evidence');
  assert.doesNotMatch(
    renderComparisonHtml(parseAndBuildComparison('{bad-json-PRIVATE_SECRET')),
    /PRIVATE_SECRET/
  );
  assert.equal(
    parseAndBuildComparison(' '.repeat(MAX_REPORT_BYTES + 1)).status,
    'insufficient_evidence'
  );

  // 6. Objects with null/poisoned toString must not throw during validation or rendering
  const poisonedModel = parseAndBuildComparison('{"mission":{"toString":null}}');
  assert.equal(poisonedModel.status, 'insufficient_evidence');
  assert(poisonedModel.missingFields.includes('mission'));
  assert.match(renderComparisonHtml(poisonedModel), /Incompatible mission \(object\)/);
});

test('Contradictory reports return insufficient evidence even when input asserts verified: true', () => {
  const rescue = getFixtureById('mission5-counterexample').report;

  // 1. Rescue example mutated to firstVisibleDifference: null while keeping unequal final observations
  const nullFvdUnequal = structuredClone(rescue);
  nullFvdUnequal.comparison.firstVisibleDifference = null;
  const nullFvdModel = buildComparisonViewModel(nullFvdUnequal);
  assert.equal(nullFvdModel.status, 'insufficient_evidence');
  assert.equal(nullFvdModel.reportedVerified, true);
  assert.equal(nullFvdModel.viewerChecks.internallyConsistent, false);
  assert.equal(nullFvdModel.viewerChecks.passed, false);
  assert(nullFvdModel.contradictions.includes('null-divergence-with-unequal-finals'));
  const nullFvdHtml = renderComparisonHtml(nullFvdModel);
  assert.match(nullFvdHtml, /Insufficient evidence/);
  assert.doesNotMatch(nullFvdHtml, /Viewer check: schema &amp; consistency passed/);

  // 2. Home stopped before original tick while still unfinished
  const earlyUnfinished = structuredClone(rescue);
  earlyUnfinished.comparison.tick = 2000;
  earlyUnfinished.comparison.result = 'unfinished';
  const earlyModel = buildComparisonViewModel(earlyUnfinished);
  assert.equal(earlyModel.status, 'insufficient_evidence');
  assert(earlyModel.contradictions.includes('unfinished-before-cutoff'));

  // 3. Equal horizons yet unusedCommandTicks > 0
  const unusedAtEqual = structuredClone(rescue);
  unusedAtEqual.comparison.unusedCommandTicks = 2;
  const unusedModel = buildComparisonViewModel(unusedAtEqual);
  assert.equal(unusedModel.status, 'insufficient_evidence');
  assert(unusedModel.contradictions.includes('unused-commands-at-equal-horizon'));

  // 4. Divergence tick after Home horizon or at tick 0
  const lateFvd = structuredClone(getFixtureById('unequal-horizons').report);
  lateFvd.comparison.firstVisibleDifference = 2600;
  const lateFvdModel = buildComparisonViewModel(lateFvd);
  assert.equal(lateFvdModel.status, 'insufficient_evidence');
  assert(lateFvdModel.contradictions.includes('divergence-after-home-horizon'));

  const zeroFvd = structuredClone(rescue);
  zeroFvd.comparison.firstVisibleDifference = 0;
  assert(buildComparisonViewModel(zeroFvd).contradictions.includes('zero-divergence-tick'));

  // 5. Original v1 cannot be unfinished in a finished replay report
  const unfinishedOrig = structuredClone(rescue);
  unfinishedOrig.v1.result = 'unfinished';
  assert(buildComparisonViewModel(unfinishedOrig).contradictions.includes('unfinished-original'));
});

test('Changing only rescue.mission to 4 rejects founding, daughter deliveries, and Mission 4 divergence', () => {
  const rescue = getFixtureById('mission5-counterexample').report;

  // Mutating ONLY rescue.mission = 4 must fail closed.
  const onlyMission4 = structuredClone(rescue);
  onlyMission4.mission = 4;
  const onlyM4Model = buildComparisonViewModel(onlyMission4);
  assert.equal(onlyM4Model.status, 'insufficient_evidence');
  assert.equal(onlyM4Model.viewerChecks.internallyConsistent, false);
  assert.equal(onlyM4Model.viewerChecks.passed, false);
  assert(onlyM4Model.contradictions.includes('mission4-daughter-deliveries'));
  assert(onlyM4Model.contradictions.includes('mission4-founding-observation'));
  assert(onlyM4Model.contradictions.includes('mission4-visible-divergence'));
  const onlyM4Html = renderComparisonHtml(onlyM4Model);
  assert.match(onlyM4Html, /Insufficient evidence/);
  assert.doesNotMatch(onlyM4Html, /Viewer check: schema &amp; consistency passed/);

  // Mission 4 with daughterFood > 0 alone is rejected.
  const m4Control = getFixtureById('mission4-control').report;
  const m4DaughterV1 = structuredClone(m4Control);
  m4DaughterV1.v1.daughterFood = 4;
  m4DaughterV1.comparison.daughterFood = 4;
  assert(buildComparisonViewModel(m4DaughterV1).contradictions.includes('mission4-daughter-deliveries'));

  const m4DaughterHome = structuredClone(m4Control);
  m4DaughterHome.comparison.daughterFood = 2;
  assert(buildComparisonViewModel(m4DaughterHome).contradictions.includes('mission4-daughter-deliveries'));

  // Mission 4 with a founding observation alone is rejected.
  const m4Founding = structuredClone(m4Control);
  m4Founding.observations.splice(1, 0, {
    tick: 919,
    kind: 'founding',
    label: 'Daughter nest opened',
    ticksSinceOrder: 919,
    ticksToNextOrder: null,
  });
  assert(buildComparisonViewModel(m4Founding).contradictions.includes('mission4-founding-observation'));

  // Mission 4 with non-null firstVisibleDifference is rejected.
  const m4Div = structuredClone(m4Control);
  m4Div.comparison.firstVisibleDifference = 120;
  assert(buildComparisonViewModel(m4Div).contradictions.includes('mission4-visible-divergence'));

  // Mission 4 horizon cannot exceed 240s * 30Hz = 7200 ticks.
  const m4Overlong = structuredClone(m4Control);
  m4Overlong.v1.tick = 7201;
  m4Overlong.comparison.tick = 7201;
  assert(buildComparisonViewModel(m4Overlong).contradictions.includes('horizon-exceeds-mission-limit'));
});

test('Brood hatches cannot exceed brood orders or hatching time capacity', () => {
  const rescue = getFixtureById('mission5-counterexample').report;

  // v1.broods > timing.counts.brood
  const v1MoreBroods = structuredClone(rescue);
  v1MoreBroods.timing.counts.brood = 2;
  v1MoreBroods.timing.activeTicks = 29;
  const v1Model = buildComparisonViewModel(v1MoreBroods);
  assert.equal(v1Model.status, 'insufficient_evidence');
  assert(v1Model.contradictions.includes('broods-exceed-brood-orders'));

  // comparison.broods > timing.counts.brood
  const homeMoreBroods = structuredClone(rescue);
  homeMoreBroods.v1.broods = 2;
  homeMoreBroods.timing.counts.brood = 2;
  homeMoreBroods.timing.activeTicks = 29;
  const homeModel = buildComparisonViewModel(homeMoreBroods);
  assert.equal(homeModel.status, 'insufficient_evidence');
  assert(homeModel.contradictions.includes('broods-exceed-brood-orders'));

  // Engine cannot hatch 3 broods by tick 900 (requires >= 3 * 361 = 1083 ticks)
  const tooFastBroods = structuredClone(rescue);
  tooFastBroods.v1.tick = 900;
  tooFastBroods.comparison.tick = 900;
  tooFastBroods.timing.last = 800;
  tooFastBroods.observations = [
    { tick: 0, kind: 'start', label: 'Mission started', ticksSinceOrder: null, ticksToNextOrder: 0 },
    { tick: 900, kind: 'finish', label: 'Player victory reached', ticksSinceOrder: 100, ticksToNextOrder: null },
  ];
  assert(buildComparisonViewModel(tooFastBroods).contradictions.includes('broods-exceed-time-capacity'));

  // Mission 5 daughter deliveries or founding without expedition orders are rejected
  const noExpedition = structuredClone(rescue);
  noExpedition.timing.counts.expedition = 0;
  noExpedition.timing.activeTicks = 29;
  const noExpModel = buildComparisonViewModel(noExpedition);
  assert(noExpModel.contradictions.includes('daughter-deliveries-without-expedition'));
  assert(noExpModel.contradictions.includes('founding-without-expedition'));
});

test('Wins via rival starvation below stockpile targets remain valid without inferring target completion', () => {
  const report = structuredClone(getFixtureById('mission4-control').report);
  report.v1.result = 'victory';
  report.v1.sugar = 18;
  report.v1.protein = 4;
  report.v1.broods = 0;
  report.comparison.result = 'victory';
  report.comparison.sugar = 18;
  report.comparison.protein = 4;
  report.comparison.broods = 0;

  const model = buildComparisonViewModel(report);
  assert.equal(model.status, 'ready');
  const html = renderComparisonHtml(model);
  assert.match(html, /rival starvation/);
});

test('Synthetic fixture timing counts, observation distances, and brood bounds are internally consistent', () => {
  const rescue = getFixtureById('mission5-counterexample').report;
  assert.equal(rescue.timing.activeTicks, 30);
  assert.equal(rescue.timing.counts.assign, 21);

  for (const fixture of SYNTHETIC_FIXTURES) {
    const r = fixture.report;
    assert.equal(r.ticksPerSecond, 30, `${fixture.id} must record at 30 Hz`);
    assert(r.v1.broods <= 3, `${fixture.id} v1.broods exceeds 3`);
    assert(
      r.v1.broods <= r.timing.counts.brood,
      `${fixture.id} v1.broods (${r.v1.broods}) exceeds timing.counts.brood (${r.timing.counts.brood})`
    );
    if (r.comparison) {
      assert(r.comparison.broods <= 3, `${fixture.id} comparison.broods exceeds 3`);
      assert(
        r.comparison.broods <= r.timing.counts.brood,
        `${fixture.id} comparison.broods (${r.comparison.broods}) exceeds timing.counts.brood (${r.timing.counts.brood})`
      );
      assert.equal(buildComparisonViewModel(r).status, 'ready', `${fixture.id} should be ready`);
    }
    const c = r.timing.counts;
    const sum = c.movement + c.assign + c.recall + c.brood + c.expedition;
    assert.equal(sum, r.timing.activeTicks, `${fixture.id} timing counts sum mismatch`);
  }
});

test('Silent run timing is supported when 30 Hz and observations are present, while missing or non-30 Hz fails', () => {
  const r = structuredClone(getFixtureById('mission4-control').report);
  r.v1.broods = 0;
  r.comparison.broods = 0;
  r.timing = {
    activeTicks: 0,
    first: null,
    last: null,
    longestQuietTicks: 2365,
    counts: { movement: 0, assign: 0, recall: 0, brood: 0, expedition: 0 },
  };
  r.observations = [
    { tick: 0, kind: 'start', label: 'The race began', ticksSinceOrder: null, ticksToNextOrder: null },
    { tick: 2365, kind: 'finish', label: 'The reds won', ticksSinceOrder: null, ticksToNextOrder: null },
  ];

  const model = buildComparisonViewModel(r);
  assert.equal(model.status, 'ready');
  assert.equal(model.ticksPerSecond, 30);
  const html = renderComparisonHtml(model);
  assert.match(html, /Tick 2365/);
  assert.match(html, /78\.8s/);
  assert.match(html, /First order tick<\/span><strong>None<\/strong>/);

  // Missing ticksPerSecond must reject without guessing 30 Hz
  const missingHz = structuredClone(r);
  delete missingHz.ticksPerSecond;
  const missingHzModel = buildComparisonViewModel(missingHz);
  assert.equal(missingHzModel.status, 'insufficient_evidence');
  assert(missingHzModel.missingFields.includes('ticksPerSecond'));
  assert.equal(missingHzModel.ticksPerSecond, null);
  assert.doesNotMatch(renderComparisonHtml(missingHzModel), /78\.8s/);

  // Non-30 ticksPerSecond must also reject without computing seconds
  const wrongHz = structuredClone(r);
  wrongHz.ticksPerSecond = 60;
  const wrongHzModel = buildComparisonViewModel(wrongHz);
  assert.equal(wrongHzModel.status, 'insufficient_evidence');
  assert(wrongHzModel.missingFields.includes('ticksPerSecond'));
  assert.equal(wrongHzModel.ticksPerSecond, null);
  assert.doesNotMatch(renderComparisonHtml(wrongHzModel), /39\.4s|78\.8s/);
});

test('HTML renderer escapes untrusted strings and avoids network or storage calls', () => {
  const validWithHtmlObs = structuredClone(getFixtureById('mission5-counterexample').report);
  validWithHtmlObs.observations = [
    { tick: 100, kind: '<img src=x onerror=alert(1)>', label: '<b>Injected</b>', ticksSinceOrder: 100, ticksToNextOrder: 20 },
  ];

  const validHtml = renderComparisonHtml(buildComparisonViewModel(validWithHtmlObs));
  assert.doesNotMatch(validHtml, /<img src=x/);
  assert.doesNotMatch(validHtml, /<b>Injected<\/b>/);
  assert.match(validHtml, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(validHtml, /&lt;b&gt;Injected&lt;\/b&gt;/);

  const badPolicy = structuredClone(getFixtureById('mission5-counterexample').report);
  badPolicy.comparison.policy = '<script>alert("xss")</script>';
  const badPolicyModel = buildComparisonViewModel(badPolicy);
  assert.equal(badPolicyModel.status, 'insufficient_evidence');
  const badPolicyHtml = renderComparisonHtml(badPolicyModel);
  assert.doesNotMatch(badPolicyHtml, /<script>/);
  assert.match(badPolicyHtml, /&lt;script&gt;/);

  const dir = __dirname;
  for (const file of ['index.html', 'compare.js', 'fixtures.js', 'view.js', 'app.js']) {
    const content = fs.readFileSync(path.join(dir, file), 'utf8');
    assert.doesNotMatch(
      content,
      /\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB)\b|https?:\/\//,
      `Unexpected network or storage pattern in ${file}`
    );
  }

  assert.equal(SYNTHETIC_FIXTURES.length, 5);
});

test('Browser script globals load cleanly without CommonJS and render all fixtures', () => {
  const vm = require('node:vm');
  const dir = __dirname;
  const context = vm.createContext({ globalThis: null });
  context.globalThis = context;

  for (const file of ['compare.js', 'fixtures.js', 'view.js']) {
    const code = fs.readFileSync(path.join(dir, file), 'utf8');
    vm.runInContext(code, context, { filename: file });
  }

  assert.ok(context.RivalComparisonModel);
  assert.ok(context.RivalComparisonFixtures);
  assert.ok(context.RivalComparisonView);

  for (const fixture of context.RivalComparisonFixtures.SYNTHETIC_FIXTURES) {
    const model = context.RivalComparisonModel.parseAndBuildComparison(
      JSON.stringify(fixture.report)
    );
    const html = context.RivalComparisonView.renderComparisonHtml(model);
    assert.ok(html.length > 100);
  }
});

test('app.js clears previous comparison on all failures including poisoned mission objects', async () => {
  const vm = require('node:vm');
  const dir = __dirname;

  function makeElement(tagName) {
    const listeners = {};
    const attrs = {};
    const children = [];
    return {
      tagName,
      value: '',
      innerHTML: '',
      textContent: '',
      dataset: {},
      className: '',
      type: '',
      children,
      setAttribute(name, val) { attrs[name] = String(val); },
      getAttribute(name) { return attrs[name] ?? null; },
      appendChild(child) { children.push(child); return child; },
      querySelectorAll() { return children; },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      async trigger(type, event = {}) {
        for (const fn of listeners[type] || []) {
          await fn(event);
        }
      },
    };
  }

  const elements = {
    'fixture-list': makeElement('div'),
    'fixture-description': makeElement('p'),
    'report-file': makeElement('input'),
    'report-json': makeElement('textarea'),
    'compare-btn': makeElement('button'),
    'clear-btn': makeElement('button'),
    'comparison-output': makeElement('div'),
  };

  const context = vm.createContext({
    globalThis: null,
    document: {
      getElementById(id) { return elements[id] || null; },
      createElement(tag) { return makeElement(tag); },
    },
  });
  context.globalThis = context;

  for (const file of ['compare.js', 'fixtures.js', 'view.js', 'app.js']) {
    vm.runInContext(fs.readFileSync(path.join(dir, file), 'utf8'), context, { filename: file });
  }

  // Initial load shows the first fixture
  assert.match(elements['comparison-output'].innerHTML, /Original rival \(v1\)/);
  assert.match(elements['comparison-output'].innerHTML, /Tick 3056/);

  // Submitting {"mission":{"toString":null}} clears old comparison and shows insufficient evidence
  elements['report-json'].value = '{"mission":{"toString":null}}';
  await elements['compare-btn'].trigger('click');
  assert.doesNotMatch(elements['comparison-output'].innerHTML, /Tick 3056/);
  assert.match(elements['comparison-output'].innerHTML, /Insufficient evidence/);

  // Load valid fixture again, then trigger an unreadable file error -> must clear previous output
  await elements['fixture-list'].children[0].trigger('click');
  assert.match(elements['comparison-output'].innerHTML, /Tick 3056/);

  await elements['report-file'].trigger('change', {
    target: {
      files: [{
        name: 'broken.json',
        size: 100,
        text() { return Promise.reject(new Error('read failed')); },
      }],
    },
  });
  assert.doesNotMatch(elements['comparison-output'].innerHTML, /Tick 3056/);
  assert.match(elements['comparison-output'].innerHTML, /Insufficient evidence/);

  // Load valid fixture again, then simulate an unexpected throw in parseAndBuildComparison
  await elements['fixture-list'].children[0].trigger('click');
  assert.match(elements['comparison-output'].innerHTML, /Tick 3056/);

  const origParse = context.RivalComparisonModel.parseAndBuildComparison;
  context.RivalComparisonModel.parseAndBuildComparison = () => {
    throw new TypeError('simulated failure');
  };
  await elements['compare-btn'].trigger('click');
  context.RivalComparisonModel.parseAndBuildComparison = origParse;
  assert.doesNotMatch(elements['comparison-output'].innerHTML, /Tick 3056/);
  assert.match(elements['comparison-output'].innerHTML, /Insufficient evidence/);
});

test('app.js ignores late async file reads after Clear or after a newer selection', async () => {
  const vm = require('node:vm');
  const dir = __dirname;

  function makeElement(tagName) {
    const listeners = {};
    const attrs = {};
    const children = [];
    return {
      tagName,
      value: '',
      innerHTML: '',
      textContent: '',
      dataset: {},
      className: '',
      type: '',
      children,
      setAttribute(name, val) { attrs[name] = String(val); },
      getAttribute(name) { return attrs[name] ?? null; },
      appendChild(child) { children.push(child); return child; },
      querySelectorAll() { return children; },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      trigger(type, event = {}) {
        const list = listeners[type] || [];
        return Promise.all(list.map((fn) => fn(event)));
      },
    };
  }

  function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  const elements = {
    'fixture-list': makeElement('div'),
    'fixture-description': makeElement('p'),
    'report-file': makeElement('input'),
    'report-json': makeElement('textarea'),
    'compare-btn': makeElement('button'),
    'clear-btn': makeElement('button'),
    'comparison-output': makeElement('div'),
  };

  const context = vm.createContext({
    globalThis: null,
    document: {
      getElementById(id) { return elements[id] || null; },
      createElement(tag) { return makeElement(tag); },
    },
  });
  context.globalThis = context;

  for (const file of ['compare.js', 'fixtures.js', 'view.js', 'app.js']) {
    vm.runInContext(fs.readFileSync(path.join(dir, file), 'utf8'), context, { filename: file });
  }

  const fileAPayload = JSON.stringify(getFixtureById('mission5-counterexample').report);
  const fileBPayload = JSON.stringify(getFixtureById('mission4-control').report);

  // Case 1: Start A, click Clear, then resolve A -> cleared report must stay in place
  const readA1 = deferred();
  const pendingA1 = elements['report-file'].trigger('change', {
    target: { files: [{ name: 'a.json', size: fileAPayload.length, text: () => readA1.promise }] },
  });
  await elements['clear-btn'].trigger('click');
  assert.equal(elements['report-json'].value, '');
  assert.match(elements['fixture-description'].textContent, /Input cleared/);
  assert.match(elements['comparison-output'].innerHTML, /Insufficient evidence/);

  readA1.resolve(fileAPayload);
  await pendingA1;
  assert.equal(elements['report-json'].value, '');
  assert.match(elements['fixture-description'].textContent, /Input cleared/);
  assert.doesNotMatch(elements['comparison-output'].innerHTML, /Tick 3056/);
  assert.match(elements['comparison-output'].innerHTML, /Insufficient evidence/);

  // Case 2: Start A, click Clear, then reject A -> cleared message must stay in place
  const readA2 = deferred();
  const pendingA2 = elements['report-file'].trigger('change', {
    target: { files: [{ name: 'a-fail.json', size: 100, text: () => readA2.promise }] },
  });
  await elements['clear-btn'].trigger('click');
  readA2.reject(new Error('late failure'));
  await pendingA2;
  assert.match(elements['fixture-description'].textContent, /Input cleared/);
  assert.doesNotMatch(elements['fixture-description'].textContent, /Could not read/);

  // Case 3: Start A, load B (which resolves first), then resolve A -> B must stay in place
  const readA3 = deferred();
  const pendingA3 = elements['report-file'].trigger('change', {
    target: { files: [{ name: 'a.json', size: fileAPayload.length, text: () => readA3.promise }] },
  });
  await elements['report-file'].trigger('change', {
    target: { files: [{ name: 'b.json', size: fileBPayload.length, text: () => Promise.resolve(fileBPayload) }] },
  });
  assert.match(elements['comparison-output'].innerHTML, /Tick 2365/);
  assert.match(elements['fixture-description'].textContent, /b\.json/);

  readA3.resolve(fileAPayload);
  await pendingA3;
  assert.match(elements['comparison-output'].innerHTML, /Tick 2365/);
  assert.doesNotMatch(elements['comparison-output'].innerHTML, /Tick 3056/);
  assert.equal(elements['report-json'].value, fileBPayload);
  assert.match(elements['fixture-description'].textContent, /b\.json/);

  // Case 4: Start A, select fixture B, then resolve A -> fixture B must stay in place
  const readA4 = deferred();
  const pendingA4 = elements['report-file'].trigger('change', {
    target: { files: [{ name: 'a.json', size: fileAPayload.length, text: () => readA4.promise }] },
  });
  await elements['fixture-list'].children[1].trigger('click'); // mission4-control
  assert.equal(elements['fixture-list'].children[1].getAttribute('aria-pressed'), 'true');
  assert.match(elements['comparison-output'].innerHTML, /Tick 2365/);

  readA4.resolve(fileAPayload);
  await pendingA4;
  assert.equal(elements['fixture-list'].children[1].getAttribute('aria-pressed'), 'true');
  assert.match(elements['comparison-output'].innerHTML, /Tick 2365/);
  assert.doesNotMatch(elements['comparison-output'].innerHTML, /Tick 3056/);
});

