'use strict';
// Build first, then node decision.test-browser.cjs [path/to/skirmish.html].
// Replay only the opening orders in a separate Wasm instance. The browser
// receives normal controls and a fixed frame clock, never a saved snapshot.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { drills } = require('./decisions.js');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/skirmish.html'));
const binary = new WebAssembly.Module(readFileSync(resolve(__dirname, 'target/skirmish.wasm')));

// Pin the common prefix of the original south and stay runs independently
// of the URL handler. At the decision tick, the player has not yet acted.
const cases = [
  {
    yard: 104191, at: 540,
    plan: [
      [0, 1800, 1200, 0], [60, -1, -1, 4], [120, -1, -1, 5],
      [180, -1, -1, 4], [240, -1, -1, 5], [300, 1800, 2100, 0],
      [360, -1, -1, 21], [420, -1, -1, 20], [480, 1800, 300, 0],
    ],
  },
  {
    yard: 104027, at: 840,
    plan: [
      [0, 1800, 1200, 0], [60, -1, -1, 11], [120, -1, -1, 11],
      [180, -1, -1, 4], [240, -1, -1, 4], [300, 1800, 300, 0],
      [360, -1, -1, 27], [420, -1, -1, 4], [480, 1800, 2100, 0],
      [540, -1, -1, 27], [600, -1, -1, 4], [660, -1, -1, 27],
      [720, -1, -1, 3], [780, -1, -1, 20],
    ],
  },
];

function replay({ yard, at, plan }, ticks = 0, south = false, observe = null) {
  const w = new WebAssembly.Instance(binary).exports;
  w.reset_skirmish(yard - 1);
  const orders = new Map(plan.map(([tick, ...order]) => [tick, order]));
  if (south) orders.set(at, [-1, -1, 35]);
  const state = () => {
    const ptr = w.snapshot();
    return new Float32Array(w.memory.buffer, ptr, 6848);
  };
  for (let t = 0; t < at + ticks; ++t) {
    w.step_skirmish(...(orders.get(t) || [-1, -1, 0]));
    if (observe) observe(state());
  }
  return Array.from(state());
}

async function check(browser, index) {
  const drill = cases[index];
  const next = 1 - index;
  // The sighting age and discovery order come from earlier public frames.
  // A final snapshot alone cannot reconstruct those cues.
  const known = new Set();
  let seenAt;
  const expected = replay(drill, 0, false, (s) => {
    for (let i = 0; i < 16; i++) if (s[44 + 16 * i]) known.add('site' + i);
    if (s[33]) seenAt = s[30];
  });
  assert.equal(expected[30], drill.at);
  assert.equal(expected[553], 0, 'Expedition already committed');
  assert.equal(expected[590], 1, 'South site unavailable');
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  page.setDefaultTimeout(6000);
  await page.addInitScript(() => {
    let now = 0;
    const pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (ms) => {
      do {
        const step = Math.min(ms, 500);
        now += step;
        ms -= step;
        for (const fn of pending.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  const advance = async (ms = 0) => {
    const s = await page.evaluate((t) => window.advance(t), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const click = async (id) => {
    const button = page.locator('#' + id);
    assert(await button.isVisible(), id + ' hidden');
    assert(await button.isEnabled(), id + ' disabled');
    // Stability polling needs a live animation clock.
    await button.click({ force: true });
    return advance();
  };
  const paused = async (s) => {
    assert.deepEqual(await advance(2300), s, 'Opening changed before player input');
    assert.equal(await page.locator('#pause').innerText(), 'Resume');
    assert(await page.locator('#found1').isEnabled(), 'Cannot commit to the south');
  };
  const url = pathToFileURL(file);
  url.searchParams.set('decision', index + 1);
  await page.goto(url.href);
  await paused(expected);
  const board = await page.locator('#board').boundingBox();
  const toast = await page.locator('#toast').boundingBox();
  assert(toast.x + toast.width < board.x + board.width / 2, 'Prompt covers the southern route');
  const rows = await page.locator('#scroll .site').evaluateAll((nodes) => nodes.map((n) => n.id));
  assert.deepEqual(rows, [...known].reverse(), 'Discovery order changed');
  const report = await page.locator('#alert').textContent();
  if (expected[33]) assert.match(report, /^1 red in sight/);
  else assert(report.includes('Red last seen ' + Math.ceil((drill.at - seenAt) / 30) + 's ago'));

  // A queued dispatch must not spend anything before Resume.
  assert.deepEqual(await click('found1'), expected);
  assert.deepEqual(await advance(1000), expected);
  assert(await page.locator('#found1').isDisabled());
  await page.keyboard.press('Space');
  const committed = await advance(34);
  assert.deepEqual(committed, replay(drill, 1, true));
  assert.deepEqual(committed.slice(553, 555), [1, 1], 'Expected a south expedition');
  assert.deepEqual(await advance(4967), replay(drill, 150, true), 'Unexpected follow-up order');

  // Retry after dispatch, then again with the order still pending. No
  // branch-specific commands should run when the player simply resumes.
  await click('reset');
  await paused(expected);
  await click('found1');
  await click('reset');
  await paused(expected);
  await click('pause');
  const home = await advance(5000);
  assert.equal(home[553], 0);
  assert.deepEqual(home, replay(drill, 150), 'Automatic orders after choosing to stay');

  await click('new');
  await click('drill' + (next + 1));
  await paused(replay(cases[next]));
  await click('new');
  await click('freshYard');
  const fresh = await advance(1500);
  assert.equal(fresh[30], 0, 'New yard inherited a drill');
  assert.equal(await page.locator('#pause').innerText(), 'Pause');
  assert.deepEqual(await click('reset'), fresh, 'Retry reopened the drill');
  await page.close();
  console.log('PASS · Yard', drill.yard, 'tick', drill.at, 'pause, dispatch, stay, retry and menu');
}

(async () => {
  for (const [i, expected] of cases.entries()) {
    const { yard, at, plan } = drills[i];
    assert.deepEqual({ yard, at, plan }, expected, 'Opening no longer matches the measured run');
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const i of cases.keys()) await check(browser, i);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
