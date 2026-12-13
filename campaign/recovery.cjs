'use strict';
// Exercise the assembled offline game in isolated browser storage.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'))).href;
const key = 'lawn.expedition.1';

function encode(book) {
  const data = JSON.stringify(book);
  let code = 2166136261;
  for (let i = 0; i < data.length; i++) code = Math.imul(code ^ data.charCodeAt(i), 16777619);
  return JSON.stringify({ version: 1, data, sum: (code >>> 0).toString(16) });
}

function journal(tick) {
  // Replaying this one scout order beyond the end of the match is impossible.
  // The stored maximum tick still passes the structural checks for chapter 1.
  const tape = { level: 1, bonus: 0, seed: 4, tick, commands: [[0, 600, 146, 0]] };
  const other = { level: 2, bonus: 2, seed: 9, tick: 60, commands: [[0, 170, 266, 0]] };
  return {
    version: 1,
    name: 'Dewdrop',
    level: 1,
    speed: 1,
    records: [{ level: 1, time: 67, sugar: 30, protein: 2, broods: 1, gathered: 40, found: 3 }],
    saves: [{ tape, details: {} }, { tape: other, details: {} }, null, null],
  };
}

async function run(browser) {
  const context = await browser.newContext();
  context.setDefaultTimeout(4000);
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const read = (page) =>
    page.evaluate((k) => [localStorage.getItem(k), localStorage.getItem(k + '.old')], key);
  const book = async (page) => JSON.parse(JSON.parse((await read(page))[0]).data);
  const opening = encode(journal(90));
  async function seed(primary, prior) {
    // Install fixtures before the application's first script, once per navigation.
    const fixture = await context.newPage();
    await fixture.addInitScript(
      ([k, value, backup]) => {
        if (self !== top) return;
        localStorage.setItem(k, value);
        localStorage.setItem(k + '.old', backup);
      },
      [key, primary, prior],
    );
    await fixture.goto(url);
    await fixture.close();
    await p.goto(url);
  }
  async function launch(tick) {
    await p.locator('#launch').click();
    await p.waitForFunction((t) => {
      const frame = document.querySelector('#play')?.contentWindow;
      return frame?.state && frame.state()[0] === t / 30;
    }, tick);
  }

  await seed('corrupt', opening);
  assert.match(await p.locator('#warning').textContent(), /Recovered/);
  assert(await p.locator('#chapters button').nth(4).isDisabled());
  await launch(90);

  await seed('bad-primary', 'bad-backup');
  await p.locator('#name').fill('Unsaved');
  await p.locator('#name').blur();
  assert.equal(await p.locator('#saveInfo').textContent(), 'Session only');
  assert.deepEqual(await read(p), ['bad-primary', 'bad-backup']);

  for (const [backup, expected] of [
    [opening, 90],
    ['bad-backup', 0],
  ]) {
    const latest = journal(3300);
    latest.name = 'New name';
    latest.saves[1].tape.tick = 120;
    await seed(encode(latest), backup);
    await p.locator('#launch').click();
    await p.waitForFunction(() =>
      document.querySelector('#warning').textContent.includes('incompatible'),
    );
    const recovered = await book(p);
    assert.equal(recovered.name, latest.name);
    assert.deepEqual(recovered.records, latest.records);
    assert.deepEqual(recovered.saves.slice(1), [...latest.saves.slice(1), null]);
    assert.deepEqual(recovered.saves[0], expected ? journal(expected).saves[0] : null);
    await p.reload();
    await launch(expected);
  }

  // A four-mission journal may contain an active replay of the backyard.
  const legacy = journal(90);
  legacy.level = 4;
  legacy.records = Array.from({ length: 4 }, (_, i) => ({ ...legacy.records[0], level: i + 1 }));
  legacy.saves[3] = {
    tape: { level: 4, seed: 7, bonus: 0, tick: 30, commands: [[0, 600, 1200, 0]] },
    details: {},
  };
  await seed(encode(legacy), opening);
  assert.match(await p.locator('#mission').textContent(), /Into the backyard/);
  assert.match(await p.locator('#launch').textContent(), /Resume/);
  assert(await p.locator('#chapters button').nth(4).isEnabled());
  await launch(30);
  assert.deepEqual(
    await p.evaluate(() => {
      const s = document.querySelector('#play').contentWindow.state();
      return [s[20], s[552]];
    }),
    [4, 0],
  );

  // A finished journal opens on the new mission. Upgrade on first save only.
  legacy.saves[3] = null;
  const before = encode(legacy);
  await seed(before, opening);
  assert.match(await p.locator('#status').textContent(), /4 of 5/);
  assert.equal(await p.locator('#mission').textContent(), 'The planters');
  assert.deepEqual(await read(p), [before, opening]);
  await launch(0);
  assert.deepEqual(
    await p.evaluate(() => {
      const s = document.querySelector('#play').contentWindow.state();
      return [s[20], s[552], s[5], s[6], s[8]];
    }),
    [5, 1, 70, 12, 3],
  );
  const migrated = await book(p);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.name, legacy.name);
  assert.deepEqual(migrated.records, legacy.records);
  assert.deepEqual(migrated.saves.slice(0, 4), legacy.saves);
  const fifth = migrated.saves[4].tape;
  assert.deepEqual(fifth, { level: 5, seed: 7, bonus: 0, tick: 0, commands: [] });
  fifth.tick = 60;
  fifth.commands = [
    [0, 1600, 900, 0],
    [1, -1, -1, 34],
    [2, -1, -1, 35],
  ];
  await seed(encode(migrated), before);
  await launch(60);
  assert.deepEqual((await book(p)).saves[4].tape, fifth);

  await seed(opening, opening);
  const newer = await context.newPage();
  await newer.goto(url);
  await newer.locator('#name').fill('Newer colony');
  await newer.locator('#name').blur();
  await p.waitForFunction(() =>
    document.querySelector('#warning').textContent.includes('Another tab'),
  );
  assert.equal(await p.locator('#saveInfo').textContent(), 'Session only');
  const saved = await read(newer);
  assert.equal((await book(newer)).name, 'Newer colony');
  await p.locator('#name').fill('Stale change');
  await p.locator('#name').blur();
  await p.goto('about:blank');
  assert.deepEqual(await read(newer), saved, 'old tab overwrote a newer save');
  // Simulate a stale pagehide before the asynchronous storage event arrives.
  await newer.evaluate((k) => {
    localStorage.setItem(k, 'changed-between-tabs');
    document.querySelector('#name').value = 'Losing edit';
    document.querySelector('#name').dispatchEvent(new Event('change'));
    window.dispatchEvent(new Event('pagehide'));
  }, key);
  assert.deepEqual(await read(newer), ['changed-between-tabs', saved[1]]);
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(browser);
    console.log('Save migration, recovery, per-mission fallback and stale-tab checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
