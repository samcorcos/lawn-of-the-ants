'use strict';
// Run with Playwright and Chromium installed: node campaign.cjs [path/to/grass.html]
// Drive the real game with the keyboard and pointer. Only the frame clock is mocked.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

const file = process.argv[2] || resolve(__dirname, 'target/grass.html');
// Elapsed second -> site key, +/- worker on that site, or B for brood.
// First light: clover in bloom. The rush: contest the plum, then deny protein.
// Nightfall: contest both insects, return to the plum when the second crop opens.
const plans = [
  { 0: 1, 5: 3, 6: '+1', 7: '+1', 16: 'B', 17: '+1', 18: '+1' },
  { 0: 2, 5: 3, 6: '+2', 7: '+2', 9: 4, 19: 'B', 21: 1, 30: '+1', 36: 'B' },
  {
    0: 3,
    4: 2,
    5: '+3',
    6: '+3',
    7: '+3',
    9: 1,
    10: 'B',
    14: 4,
    15: '+1',
    17: '+1',
    23: 'B',
    24: 1,
    25: '-4',
    30: 1,
    59: '+3',
    60: 3,
    61: '+4',
    64: 'B',
    67: '-4',
    74: '+2',
    75: '+2',
    77: '+2',
    78: 2,
  },
];

async function campaign(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    let now = 0,
      frame = [];
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => frame.push(callback);
    window.advance = (seconds) => {
      for (let i = 0; i < seconds * 2 && !window.state()[2]; i++) {
        now += 500;
        const pending = frame;
        frame = [];
        for (const fn of pending) fn(now);
      }
      return Array.from(window.state());
    };
  });
  const advance = async (seconds) => {
    const state = await page.evaluate((dt) => window.advance(dt), seconds);
    assert.deepEqual(errors, []);
    return state;
  };
  const click = async (selector) => {
    const button = page.locator(selector);
    assert(await button.isEnabled(), selector + ' disabled');
    // Locator auto-stability waits for animation frames, which are under test control.
    await button.click({ force: true });
  };
  const locked = () =>
    page.locator('#chapters button').evaluateAll((buttons) => buttons.map((b) => b.disabled));
  await page.goto(pathToFileURL(file).href);
  async function play(i, plan, start, fallback) {
    assert.equal(await page.locator('#fallback').inputValue(), '-1');
    let time = 0;
    for (const [t, action] of Object.entries({ ...plan, ...(fallback ? { 29: 'fallback' } : {}) })) {
      const s = await advance(Number(t) - time);
      time = Number(t);
      assert.equal(s[0], time);
      if (action === 'fallback') {
        assert.equal(s[44], 1);
        await page.locator('#fallback').selectOption('0', { force: true });
      } else if (action === 'B') await click('#brood');
      else if (typeof action === 'number') await page.keyboard.press(String(action));
      else {
        const selector = '#' + (action[0] === '+' ? 'plus' : 'minus') + (Number(action[1]) - 1);
        await click(selector);
      }
    }
    const end = await advance(start[1] - time);
    const summary = (offset) => [end[offset + 3], end[offset + 4], end[offset + 7]].join('/');
    console.log(
      'Mission',
      i + 1,
      end[0].toFixed(2) + 's',
      'sugar/protein/broods',
      summary(0),
      'vs',
      summary(360),
    );
    return end;
  }
  for (const [i, plan] of plans.entries()) {
    if (i) {
      await click('#actions button:first-child');
      await click('#bank');
    }
    assert.deepEqual(await locked(), [false, i < 1, i < 2]);
    await click('#begin');
    const start = await advance(0);
    assert.deepEqual(start.slice(20, 23), [i + 1, i ? 1 : 0, 4 + 5 * i]);
    const end = await play(i, plan, start, false);
    assert.equal(end[2], 1, 'Home failed to win');
    assert.equal(end[362], 4, 'Rival did not lose the race');
    assert(end[3] >= end[5] && end[4] >= end[6] && end[7] >= end[8]);
    assert(await page.locator('#dialog').isVisible());
    if (i < 2) assert.match(await page.locator('#actions').innerText(), /Next mission/);
    else assert.equal(end[0], end[1], 'Third mission must reach dusk');
  }
  await page.reload();
  assert.deepEqual(await locked(), [false, false, false]);
  assert.equal(await page.locator('#chapters button').count(), 3);
  for (const label of await page.locator('#chapters button').allTextContents()) assert.match(label, /✓/);
  assert.deepEqual(errors, []);
  console.log('PASS — three wins and campaign completion persisted after reload');
  for (const [i, seed] of [
    [1, 0],
    [2, 14],
  ]) {
    const results = [];
    for (const fallback of [false, true]) {
      await page.reload();
      await click('#chapters button:nth-child(' + (i + 1) + ')');
      // Click through the meadow selector using the actual menu.
      for (let j = 0; j < (seed + 22 - 4) % 22; j++) await click('#actions button:nth-child(2)');
      await click('#begin');
      const start = await advance(0);
      assert.deepEqual(start.slice(20, 23), [i + 1, 1, seed]);
      const end = await play(i, plans[i], start, fallback);
      results.push(end[2]);
    }
    console.log('Clover fallback off / on', results);
    assert.deepEqual(results, i === 1 ? [4, 1] : [1, 4]);
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    await campaign(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
