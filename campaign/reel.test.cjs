'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const source = ['tape.js', 'reel.js']
  .map((f) => fs.readFileSync(__dirname + '/' + f, 'utf8'))
  .join('\n;\n');
const open = (localStorage) => vm.runInNewContext(source + '\nReel;', { localStorage });
function storage() {
  const values = new Map([['lawn.expedition.1', 'journal']]);
  return { values, getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) };
}
const limits = [0, 3300, 3900, 4500, 7200, 9000];
function example(level = 1, result = 1, tick = 1801) {
  const yard = level >= 4;
  const seed = [null, 4, 9, 14, 7, 7][level];
  const bonus = level === 2 || level === 3 ? 1 : 0;
  const tape = {
    level,
    bonus,
    seed,
    tick,
    commands: [
      [0, 60, 60, 0],
      [300, -1, -1, 1],
    ],
  };
  const s = new Float32Array(yard ? 6848 : 720);
  s[0] = tick / 30;
  s[2] = result;
  s[3] = 80;
  s[4] = 12;
  s[7] = 3;
  s[20] = level;
  s[21] = bonus;
  s[22] = yard ? 0 : seed;
  s[25] = 136;
  s[26] = 22;
  s[44] = 1;
  if (yard) s[30] = tick;
  if (level === 5) {
    s[552] = 1;
    s[557] = 45;
    s[558] = 17;
  }
  return [tape, s];
}

test('export only inputs, public score and checks, verify the entire final observation', () => {
  const reel = open();
  const [tape, s] = example(5);
  tape.name = 'Personal colony';
  tape.details = { camera: 394.5 };
  s[5000] = 1328.25;
  const record = reel.capture(tape, s);
  tape.commands[0][1] = 99;
  const text = reel.encode(record);
  assert(!/Personal|name|details|camera|1328\.25/.test(text));
  const imported = reel.decode(text);
  assert.equal(imported.tape.commands[0][1], 60);
  assert.equal(imported.summary.foundedAt, 45);
  assert.equal(imported.summary.daughterFood, 17);
  assert.equal(reel.verify(imported, s), true);
  s[5000]++;
  assert.equal(reel.verify(imported, s), false);
  s[5000] = NaN;
  assert.equal(reel.capture(tape, s), null);
  assert.equal(reel.store(record), false);
});

test('all five chapter endpoints, legal openings and maximum input density', () => {
  const reel = open();
  for (let level = 1; level <= 5; level++) {
    const [tape, s] = example(level, 2, limits[level]);
    tape.commands = Array.from({ length: tape.tick }, (_, i) => [
      i,
      ...(level < 4 ? [1200, 800, 9] : [3600, 2400, level === 5 ? 35 : 33]),
    ]);
    const text = reel.encode(reel.capture(tape, s));
    assert(text.length > 0 && text.length <= reel.maxBytes);
    assert(reel.verify(reel.decode(text), s));
    for (const [k, v] of [
      ['bonus', level === 2 || level === 3 ? 0 : 1],
      ['seed', tape.seed + 1],
      ['tick', tape.tick + 1],
    ]) {
      const bad = { ...tape, [k]: v };
      const altered = s.slice();
      altered[0] = bad.tick / 30;
      altered[21] = bad.bonus;
      if (level < 4) altered[22] = bad.seed;
      else altered[30] = bad.tick;
      assert.equal(reel.capture(bad, altered), null);
    }
    if (level === 2 || level === 3) {
      s[21] = 2;
      assert(reel.capture({ ...tape, bonus: 2 }, s));
    }
  }
});

test('reject malformed files, extraneous fields, mismatched timing, score and input changes', () => {
  const reel = open();
  const [tape, s] = example();
  const r = reel.capture(tape, s);
  const text = reel.encode(r);
  for (const bad of [
    null,
    {},
    '',
    '{',
    ' '.repeat(reel.maxBytes) + text,
    JSON.stringify({ ...r, name: 'bad' }),
    JSON.stringify({ ...r, tape: { ...tape, details: {} } }),
    JSON.stringify({ ...r, result: 4 }),
    JSON.stringify({ ...r, summary: { ...r.summary, sugar: 7 } }),
    text.replace('60,60', '61,60'),
  ])
    assert.equal(reel.decode(bad), null);
  assert.equal(reel.capture({ ...tape, tick: tape.tick - 1 }, s), null);
  for (const i of [0, 2, 20, 21, 22]) {
    const other = s.slice();
    other[i] = i === 2 ? 0 : s[i] + 1;
    assert.equal(reel.verify(r, other), false);
  }
  assert.equal(reel.verify(r, s.slice(0, -1)), false);
  assert.equal(reel.encode(null), '');
});

test('first recorded win survives retries and losses, imported views never replace a slot', () => {
  const db = storage();
  const reel = open(db);
  for (const [result, tick] of [
    [4, 600],
    [1, 1600],
    [1, 1700],
    [5, 1800],
    [3, 2000],
  ]) {
    const r = reel.capture(...example(3, result, tick));
    assert(reel.store(r));
    assert.equal(reel.store(reel.decode(reel.encode(r))), false);
    assert.equal(reel.get(3, 'first')?.tape.tick ?? null, tick < 1600 ? null : 1600);
    assert.equal(reel.get(3, 'last').tape.tick, tick);
  }
  const fresh = open(db);
  assert.equal(fresh.get(3, 'first').result, 1);
  assert.equal(fresh.get(3, 'last').result, 3);
  assert.equal(fresh.get(3, 'other'), null);
  assert.equal(fresh.get(6, 'last'), null);
  assert.equal(db.values.size, 2);
  assert.equal(db.getItem('lawn.expedition.1'), 'journal');
});

test('stale tabs and failed or corrupted writes leave the journal and other chapters alone', () => {
  const db = storage();
  const stale = open(db),
    live = open(db);
  assert(live.store(live.capture(...example())));
  assert.equal(stale.store(stale.capture(...example(1, 4))), false);
  assert(stale.store(stale.capture(...example(5))));
  assert.equal(stale.get(1, 'last').result, 1);
  const k = 'lawn.reel.1.1';
  db.setItem(k, 'broken');
  const reader = open(db);
  assert.equal(reader.get(1, 'last'), null);
  assert.equal(reader.store(reader.capture(...example())), false);
  assert.equal(db.getItem(k), 'broken');
  db.setItem = () => {
    throw new Error('quota');
  };
  assert.equal(reader.store(reader.capture(...example(5, 3))), false);
  assert.equal(reader.get(5, 'last').result, 1);
  assert.equal(db.getItem('lawn.expedition.1'), 'journal');
});
