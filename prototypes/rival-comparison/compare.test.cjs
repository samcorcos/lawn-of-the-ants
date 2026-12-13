'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const {
  classifyResult,
  buildComparisonViewModel,
  parseAndBuildComparison,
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

test('Unequal endpoints flag differing horizons and unused command ticks in both directions', () => {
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

  const longerReport = structuredClone(shorterHome.report);
  longerReport.v1.tick = 1950;
  longerReport.comparison.tick = 2400;
  longerReport.comparison.unusedCommandTicks = 0;
  const longerModel = buildComparisonViewModel(longerReport);
  assert.equal(longerModel.horizon.status, 'home-longer');
  assert.equal(longerModel.horizon.differs, true);
  assert.equal(longerModel.horizon.deltaTicks, 450);

  const longerHtml = renderComparisonHtml(longerModel);
  assert.match(longerHtml, /Horizons differ/);
  assert.match(longerHtml, /450 ticks later/);
});

test('Early divergence with same winner highlights altered food and hatching despite matching result', () => {
  const fixture = getFixtureById('early-divergence-same-winner');
  const model = buildComparisonViewModel(fixture.report);

  assert.equal(model.status, 'ready');
  assert.equal(model.firstVisibleDifference, 420);
  assert.equal(model.original.result, 'victory');
  assert.equal(model.home.result, 'victory');
  assert.equal(model.horizon.differs, false);
  assert.equal(model.changes.foodChanged, true);
  assert.equal(model.changes.hatchingChanged, true);
  assert.equal(model.changes.resultChanged, false);

  const byKey = Object.fromEntries(model.deltas.map((d) => [d.key, d]));
  assert.equal(byKey.sugar.delta, 16);
  assert.equal(byKey.protein.delta, 4);
  assert.equal(byKey.broods.delta, 2);
  assert.equal(byKey.daughterFood.delta, 20);

  const html = renderComparisonHtml(model);
  assert.match(html, /Same finish, but observed observations or quantities diverged/);
  assert.match(html, /First difference at tick 420/);
  assert.match(html, /Broods \+2 \(2 → 4\)/);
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

  // 4. Null / missing required numeric or diagnostic fields must never default to 0
  const mutations = [
    [(r) => { r.v1.sugar = null; }, 'v1.sugar'],
    [(r) => { delete r.comparison.broods; }, 'comparison.broods'],
    [(r) => { delete r.comparison.tick; }, 'comparison.tick'],
    [(r) => { r.comparison.result = 'unknown-state'; }, 'comparison.result'],
    [(r) => { delete r.comparison.firstVisibleDifference; }, 'comparison.firstVisibleDifference'],
    [(r) => { r.comparison.unusedCommandTicks = null; }, 'comparison.unusedCommandTicks'],
    [(r) => { r.verified = false; }, 'verified'],
  ];

  for (const [mutate, expectedMissing] of mutations) {
    const r = structuredClone(base);
    mutate(r);
    const m = buildComparisonViewModel(r);
    assert.equal(m.status, 'insufficient_evidence', `Expected insufficient_evidence for ${expectedMissing}`);
    assert(
      m.missingFields.includes(expectedMissing),
      `Expected missingFields to include ${expectedMissing}, got ${JSON.stringify(m.missingFields)}`
    );
    const html = renderComparisonHtml(m);
    assert.match(html, /Insufficient evidence/);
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
});

test('Silent run timing and missing ticksPerSecond are handled safely without guessing', () => {
  const r = structuredClone(getFixtureById('mission4-control').report);
  delete r.ticksPerSecond;
  r.timing = {
    activeTicks: 0,
    first: null,
    last: null,
    longestQuietTicks: 2365,
    counts: { movement: 0, assign: 0, recall: 0, brood: 0, expedition: 0 },
  };
  r.observations = [];

  const model = buildComparisonViewModel(r);
  assert.equal(model.status, 'ready');
  assert.equal(model.ticksPerSecond, null);
  assert.equal(model.horizon.originalSeconds, null);

  const html = renderComparisonHtml(model);
  assert.match(html, /Tick 2365/);
  assert.doesNotMatch(html, /78\.8s/);
  assert.match(html, /First order tick<\/span><strong>None<\/strong>/);
  assert.match(html, /No campaign observation events were recorded/);
});

test('HTML renderer escapes untrusted strings and avoids network or storage calls', () => {
  const r = structuredClone(getFixtureById('mission5-counterexample').report);
  r.comparison.policy = '<script>alert("xss")</script>';
  r.observations = [
    { tick: 100, kind: '<img src=x onerror=alert(1)>', label: '<b>Injected</b>', ticksSinceOrder: null, ticksToNextOrder: 0 },
  ];

  const html = renderComparisonHtml(buildComparisonViewModel(r));
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /<b>Injected<\/b>/);
  assert.match(html, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;/);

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

