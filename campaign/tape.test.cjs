'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const Tape = vm.runInNewContext(fs.readFileSync(__dirname + '/tape.js', 'utf8') + '\nTape;');
const save = (tape) => JSON.parse(JSON.stringify(tape));
const wait = [-1, -1, 0];

test('sparse round trip preserves initial and trailing waits and simultaneous inputs', () => {
  const tape = Tape.create(1, 0, 4);
  for (const row of [wait, [12.75, 84.99, 1], wait, wait, [-1, -1, 9], [0, 0, 0], wait])
    Tape.step(tape, ...row);
  const copy = save(tape);
  assert.deepEqual(copy.commands, [
    [1, 12, 84, 1],
    [4, -1, -1, 9],
    [5, 0, 0, 0],
  ]);
  const calls = [];
  Tape.replay(copy, {
    step(...args) {
      calls.push(args);
    },
  });
  assert.deepEqual(calls, [wait, [12, 84, 1], wait, wait, [-1, -1, 9], [0, 0, 0], wait]);
  assert.deepEqual(copy, save(tape));
});

test('all chapter deadlines, bonus, seed and action limits', () => {
  for (const [level, limit] of [
    [1, 3300],
    [2, 3900],
    [3, 4500],
    [4, 7200],
    [5, 9000],
  ]) {
    const yard = level >= 4;
    const tape = Tape.create(level, yard ? 0 : 2, yard ? 999999 : 21);
    const max = yard ? [3600, 2400, level === 5 ? 35 : 33] : [1200, 800, 9];
    for (let i = 0; i < limit; i++) Tape.step(tape, ...max);
    let count = 0;
    Tape.replay(save(tape), {
      step(...args) {
        count++;
        assert.deepEqual(args, max);
      },
    });
    assert.equal(count, limit);
    assert.throws(() => Tape.step(tape, ...wait));
    for (const key of ['tick', 'seed', 'bonus'])
      assert.equal(Tape.validate({ ...tape, [key]: tape[key] + 1 }), false);
    for (let i = 0; i < 3; i++) {
      const bad = [...max];
      bad[i]++;
      assert.equal(Tape.validate({ ...tape, commands: [[0, ...bad]] }), false);
    }
  }
});

test('invalid rows are rejected before replay can touch the world', () => {
  const tape = { ...Tape.create(4, 0, 7), tick: 4 };
  const row = [1, -1, -1, 33];
  let calls = 0;
  for (const commands of [
    null,
    'oops',
    [null],
    [[0]],
    [row, row],
    [row, [0, 1, 2, 3]],
    [[4, 2, 2, 1]],
    [[-1, 0, 0, 0]],
    [[1.5, 0, 0, 0]],
    [[0, ...wait]],
    [[0, -1, 3, 0]],
    [[0, 2.5, 3, 0]],
    [[0, 2, Infinity, 0]],
    [[0, 2, 3, '1']],
    [[0, 2, 3, -1]],
  ]) {
    const bad = { ...tape, commands };
    assert.equal(Tape.validate(bad), false);
    assert.throws(() =>
      Tape.replay(bad, {
        step() {
          calls++;
        },
      }),
    );
  }
  assert.equal(calls, 0);
  for (const bad of [
    null,
    3,
    [],
    {},
    {
      get level() {
        throw Error();
      },
    },
    ...[0, 6, '2', 1.2].map((level) => ({ ...tape, level })),
  ])
    assert.equal(Tape.validate(bad), false);
});

test('only the planter mission accepts the two founding orders', () => {
  const fourth = Tape.create(4, 0, 7);
  const fifth = Tape.create(5, 0, 7);
  for (const id of [34, 35]) {
    assert.throws(() => Tape.step(fourth, -1, -1, id));
    Tape.step(fifth, -1, -1, id);
  }
  assert.equal(fourth.tick, 0);
  assert.equal(Tape.validate({ ...fifth, level: 4 }), false);
  const calls = [];
  Tape.replay(save(fifth), {
    step(...args) {
      calls.push(args);
    },
  });
  assert.deepEqual(calls, [
    [-1, -1, 34],
    [-1, -1, 35],
  ]);
});
