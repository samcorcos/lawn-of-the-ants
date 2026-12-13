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

  // 4. Null / missing required numeric or diagnostic fields must never default to 0
  const mutations = [
    [(r) => { r.v1.sugar = null; }, 'v1.sugar'],
    [(r) => { delete r.comparison.broods; }, 'comparison.broods'],
    [(r) => { delete r.comparison.tick; }, 'comparison.tick'],
    [(r) => { r.comparison.result = 'unknown-state'; }, 'comparison.result'],
    [(r) => { delete r.comparison.firstVisibleDifference; }, 'comparison.firstVisibleDifference'],
    [(r) => { r.comparison.unusedCommandTicks = null; }, 'comparison.unusedCommandTicks'],
    [(r) => { delete r.comparison.policy; }, 'comparison.policy'],
    [(r) => { r.comparison.policy = '   '; }, 'comparison.policy'],
    [(r) => { r.comparison.broods = 4; }, 'comparison.broods'],
    [(r) => { r.v1.broods = 4; }, 'v1.broods'],
    [(r) => { r.v1.sugar = -1; }, 'v1.sugar'],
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

test('Wins via rival starvation below stockpile targets remain valid without inferring target completion', () => {
  const report = structuredClone(getFixtureById('mission4-control').report);
  report.v1.result = 'victory';
  report.v1.sugar = 18;
  report.v1.protein = 4;
  report.v1.broods = 1;
  report.comparison.result = 'victory';
  report.comparison.sugar = 18;
  report.comparison.protein = 4;
  report.comparison.broods = 1;

  const model = buildComparisonViewModel(report);
  assert.equal(model.status, 'ready');
  const html = renderComparisonHtml(model);
  assert.match(html, /rival starvation/);
});

test('Synthetic fixture timing counts and brood bounds are internally consistent', () => {
  const rescue = getFixtureById('mission5-counterexample').report;
  assert.equal(rescue.timing.activeTicks, 30);
  assert.equal(rescue.timing.counts.assign, 21);

  for (const fixture of SYNTHETIC_FIXTURES) {
    const r = fixture.report;
    assert(r.v1.broods <= 3, `${fixture.id} v1.broods exceeds 3`);
    if (r.comparison) {
      assert(r.comparison.broods <= 3, `${fixture.id} comparison.broods exceeds 3`);
    }
    const c = r.timing.counts;
    const sum = c.movement + c.assign + c.recall + c.brood + c.expedition;
    assert.equal(sum, r.timing.activeTicks, `${fixture.id} timing counts sum mismatch`);
  }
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

