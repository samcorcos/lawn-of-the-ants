'use strict';
// node rescue.cjs [path/to/practice.html] with Playwright and Chromium installed.
// Only frame time is synthetic. All orders come from board and sidebar clicks.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const file = process.argv[2] || resolve(__dirname, 'target/practice.html');
async function rescue(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    if (window === window.top) return;
    let now = 0,
      pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (seconds) => {
      const state = window.state;
      for (let i = 0; i < seconds * 2 && !state()[2]; i++) {
        now += 500;
        const calls = pending;
        pending = [];
        for (const fn of calls) fn(now);
      }
      return Array.from(state());
    };
  });
  await page.goto(pathToFileURL(file).href);
  const slider = page.locator('#scrubber');
  await slider.waitFor({ state: 'visible' });
  const journal = () => page.evaluate(() => Object.entries(localStorage).sort());
  const initial = await journal();
  assert.match(await page.locator('#reviewSource').innerText(), /starvation/i);
  assert.equal(await slider.inputValue(), '930', 'Example should start after founding');
  await slider.press('End');
  assert.equal(await slider.inputValue(), '2399');
  assert(await page.locator('#branch').isDisabled());
  await slider.fill('930');
  assert(await page.locator('#branch').isEnabled());
  const stocks = () => page.locator('#stocks dd').allTextContents();
  assert.deepEqual(await stocks(), ['7', '4', '0']);
  await page.click('#branch');
  const advance = (seconds) =>
    page.evaluate(
      (dt) => document.querySelector('#practicePlay').contentWindow.advance(dt),
      seconds,
    );
  async function mounted() {
    await page.waitForFunction(
      () => !!document.querySelector('#practicePlay')?.contentWindow?.state,
      {},
      { polling: 40 },
    );
    const frame = await (await page.locator('#practicePlay').elementHandle()).contentFrame();
    await frame.locator('#board').waitFor({ state: 'visible' });
    assert.match(await frame.locator('#pause').innerText(), /resume/i);
    return frame;
  }
  const frame = await mounted();
  const start = await advance(1);
  assert.equal(start[30], 930);
  assert.equal(start[553], 3);
  // The iframe has a manually advanced clock, so automatic frame stability
  // polling cannot run. Check every button before sending the pointer event.
  async function hit(id, label) {
    const button = frame.locator('#' + id);
    assert(await button.isVisible(), id + ' missing');
    assert(await button.isEnabled(), id + ' disabled');
    if (label) assert.equal(await button.getAttribute('aria-label'), label);
    await button.click({ force: true });
  }
  await hit('zoomOut');
  await advance(1);
  await hit('zoomOut');
  assert.deepEqual(await advance(1), start);
  const board = frame.locator('#board');
  const camera = await frame.evaluate(() => window.camera());
  assert.equal(camera.w, 3600);
  const steer = async (x, y) => {
    const rect = await board.boundingBox();
    await board.click({
      force: true,
      position: { x: (rect.width * x) / 3600, y: (rect.height * y) / 2400 },
    });
  };
  // Scout the southern food, stabilize sugar while raising brood, then scout
  // the northwest for enough protein to finish the third brood and reserve.
  const orders = {
    31: [1800, 1800],
    34: 5,
    35: 4,
    36: 9,
    37: 9,
    38: 9,
    40: 'brood',
    41: 'send6',
    42: 5,
    43: 5,
    44: 5,
    48: 9,
    49: 4,
    50: [600, 200],
    52: 4,
    53: 4,
    54: 'brood',
    56: 3,
    60: 9,
    64: 10,
    67: 'brood',
  };
  const sites = {
    5: 'Split plum 6',
    4: 'Split plum 4',
    9: 'Clover 1',
    3: 'Fly 9',
    10: 'Split plum 5',
  };
  await hit('pause');
  let second = 31;
  for (const [time, action] of Object.entries(orders)) {
    const s = await advance(Number(time) - second);
    second = Number(time);
    assert.equal(s[30], 30 * second, 'Order missed at ' + time);
    if (Array.isArray(action)) await steer(...action);
    else if (typeof action === 'number')
      await hit('plus' + action, 'Send worker to ' + sites[action]);
    else await hit(action, action === 'send6' ? 'Scout Caterpillar 7' : undefined);
  }
  const end = await advance(120);
  assert.deepEqual([end[2], end[30], end[3], end[4], end[7], end[558]], [1, 3056, 71, 12, 3, 92]);
  const result = page.locator('#practiceResult');
  await result.waitFor({ state: 'visible' });
  assert.match(await result.locator('h2').innerText(), /victory/i);
  const rows = await result
    .locator('tbody tr')
    .evaluateAll((rows) => rows.map((r) => Array.from(r.cells, (c) => c.textContent)));
  assert.deepEqual(rows.find((r) => r[0] === 'Outcome').slice(1, 3), ['Starvation', 'Victory']);
  assert.deepEqual(rows.find((r) => r[0] === 'Food via nest').slice(1), ['8', '92', '+84']);
  assert.deepEqual(await journal(), initial);
  await page.click('#practiceRetry');
  const retry = await mounted();
  assert.deepEqual(await advance(1), start, 'Retry changed the original position');
  await retry.locator('#pause').click({ force: true });
  const loss = await advance(90);
  assert.deepEqual([loss[2], loss[30]], [3, 2399], 'Original starvation did not recur');
  await page.click('#practiceLeave');
  assert.equal(await slider.inputValue(), '930');
  assert.deepEqual(await stocks(), ['7', '4', '0']);
  assert.deepEqual(await journal(), initial);
  await page.click('#closeReview');
  assert.match(await page.locator('#status').innerText(), /0 of 5/i);
  await page.click('#journal');
  const entries = await page.locator('#records p').allTextContents();
  assert.equal(entries.length, 5);
  assert.match(entries[0], /current frontier/i);
  for (const entry of entries.slice(1)) assert.match(entry, /locked/i);
  assert.equal(await page.locator('#records button').count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    'PASS — 31s rescue, 101.87s victory, unchanged 79.97s starvation on retry and a clean journal',
  );
}
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    await rescue(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
