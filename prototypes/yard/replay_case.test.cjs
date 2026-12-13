'use strict';
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { campaign, yard, analyze } = require('./replay_case.cjs');

const api = campaign();
const { Reel, ReplayMap } = api;
const practice = JSON.parse(fs.readFileSync(
  path.join(process.env.CAMPAIGN_DIR || path.resolve(__dirname, '../../campaign'), 'practice.json'),
  'utf8',
));

function make(tape) {
  const s = ReplayMap.seek(yard(), tape, tape.tick);
  const record = Reel.capture(tape, s);
  assert(record);
  return record;
}

function run(input, args = []) {
  return spawnSync(process.execPath, [path.join(__dirname, 'replay_case.cjs'), ...args], {
    input, encoding: 'utf8', timeout: 30000,
  });
}

// Recompute the public, unauthenticated checksum so a forgery reaches the
// engine verification path instead of just failing structural validation.
function reseal(r) {
  let hash = 2166136261;
  const text = JSON.stringify([r.version, r.tape, r.result, r.summary, r.signature]);
  for (const c of text) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  r.checksum = (hash >>> 0).toString(16).padStart(8, '0');
  const encoded = JSON.stringify(r);
  assert(Reel.decode(encoded));
  return encoded;
}

test('yard 4 placebo sees no difference, even when comparing every observation', () => {
  const r = make({ level: 4, seed: 7, bonus: 0, tick: 2365, commands: [[0, 1444, 1691, 0]] });
  assert.equal(r.signature, '472a5b27');
  const output = run(Reel.encode(r), ['--home']);
  assert.equal(output.status, 0);
  assert.equal(output.stderr, '');
  const report = JSON.parse(output.stdout);
  assert.equal(report.mission, 4);
  assert.equal(report.v1.result, 'rival victory');
  assert.equal(report.comparison.firstVisibleDifference, null);
  for (const [key, value] of Object.entries(report.v1)) assert.equal(report.comparison[key], value);
  assert.doesNotMatch(output.stdout, /1444|1691|commands|signature|checksum|seed|\.wasm/);
});

test('original practice loss has a real daughter, then an empty pantry', () => {
  const r = make(practice);
  assert.equal(r.signature, '875d9358');
  const output = run(Reel.encode(r));
  assert.equal(output.status, 0);
  const report = JSON.parse(output.stdout);
  assert.equal(report.verified, true);
  assert(!report.comparison);
  assert.equal(report.v1.tick, 2399);
  assert.equal(report.v1.result, 'starvation');
  assert.equal(report.v1.daughterFood, 8);
  assert.deepEqual(report.timing, {
    activeTicks: 9, first: 0, last: 480, longestQuietTicks: 1918,
    counts: { movement: 2, assign: 6, recall: 0, brood: 0, expedition: 1 },
  });
  const has = (kind, tick) => report.observations.some((e) => e.kind === kind && e.tick === tick);
  assert(has('founding', 919) && has('risk', 1800) && has('finish', 2399));
  const at = (tick) => report.observations.find((e) => e.tick === tick);
  assert.equal(at(0).ticksSinceOrder, null);
  assert.equal(at(0).ticksToNextOrder, 0);
  assert.equal(at(481).ticksSinceOrder, 1);
  assert.equal(at(481).ticksToNextOrder, null);
});

test('scripted rescue wins against V1 but the Home race is still live at the cutoff', () => {
  // Same scripted decisions as campaign/rescue.cjs, with normal coordinates
  // and action codes. No saved games, browser history or outside imports.
  const tape = structuredClone(practice);
  tape.tick = 3056;
  const orders = {
    31: [1800, 1800], 34: 6, 35: 5, 36: 10, 37: 10, 38: 10, 40: 33,
    41: [1738, 1733], 42: 6, 43: 6, 44: 6, 48: 10, 49: 5,
    50: [600, 200], 52: 5, 53: 5, 54: 33, 56: 4, 60: 10, 64: 11, 67: 33,
  };
  for (const [second, action] of Object.entries(orders)) {
    const input = Array.isArray(action) ? [...action, 0] : [-1, -1, action];
    tape.commands.push([30 * Number(second), ...input]);
  }
  const r = make(tape);
  assert.equal(r.signature, '28b8e4f1');
  const observed = analyze(api, Reel.encode(r), true);
  assert.deepEqual(observed.v1, {
    tick: 3056, result: 'victory', sugar: 71, protein: 12, broods: 3, daughterFood: 92,
  });
  const comparison = observed.comparison;
  assert.equal(comparison.firstVisibleDifference, 1315);
  assert.equal(comparison.tick, observed.v1.tick);
  assert.equal(comparison.unusedCommandTicks, 0);
  assert.equal(comparison.result, 'unfinished');
  assert.equal(comparison.sugar, 63);
  assert.equal(comparison.daughterFood, 84);
});

test('a silent run has no first or last command', () => {
  const r = make({ level: 5, seed: 7, bonus: 0, tick: 2756, commands: [] });
  const { timing } = analyze(api, Reel.encode(r));
  assert.equal(timing.first, null);
  assert.equal(timing.last, null);
  assert.equal(timing.activeTicks, 0);
  assert.equal(timing.longestQuietTicks, 2756);
});

test('modified inputs, result, public totals, signature and early or late finish fail closed', () => {
  const original = make(practice);
  for (const mutate of [
    (r) => { r.tape.commands[0][1] = 3500; },
    (r) => { r.result = 1; },
    (r) => { r.summary.sugar++; },
    (r) => { r.signature = 'ffffffff'; },
    (r) => { r.summary.time = Math.fround(++r.tape.tick / 30); },
    (r) => { r.summary.time = Math.fround(--r.tape.tick / 30); },
  ]) {
    const r = structuredClone(original);
    mutate(r);
    assert.throws(() => analyze(api, reseal(r)));
  }
});

test('bounded stdin only, with no partial reports or echoed payloads on failure', () => {
  const r = make(practice);
  const original = Reel.encode(r);
  r.summary.sugar++;
  for (const data of [
    'bad-json-CASE_SECRET', original + 'é', ' '.repeat(Reel.maxBytes + 1),
    JSON.stringify({ ...r, name: 'CASE_SECRET' }), JSON.stringify(r), reseal(r),
  ]) {
    const output = run(data);
    assert.equal(output.status, 1);
    assert.equal(output.stdout, '');
    assert.match(output.stderr, /^No report\.[^\n]+\n$/);
    assert.doesNotMatch(output.stderr, /CASE_SECRET|signature|checksum|commands|\.cjs/);
  }
  const wrongLevel = structuredClone(r);
  wrongLevel.tape.level = 1;
  wrongLevel.tape.seed = 4;
  wrongLevel.tape.commands = [];
  wrongLevel.summary.found = 1;
  wrongLevel.summary.foundedAt = wrongLevel.summary.daughterFood = 0;
  assert.throws(() => analyze(api, reseal(wrongLevel)), /invalid yard record/);
});
