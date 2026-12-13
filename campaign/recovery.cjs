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
    assert.deepEqual(recovered.saves.slice(1), latest.saves.slice(1));
    assert.deepEqual(recovered.saves[0], expected ? journal(expected).saves[0] : null);
    await p.reload();
    await launch(expected);
  }

  await seed(opening, opening);
  const newer = await context.newPage();
  await newer.goto(url);
  await newer.locator('#name').fill('Newer colony');
  await newer.locator('#name').blur();
  await p.waitForFunction(() => document.querySelector('#warning').textContent.includes('Another tab'));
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
    console.log('Save recovery, per-mission fallback and stale-tab checks passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
