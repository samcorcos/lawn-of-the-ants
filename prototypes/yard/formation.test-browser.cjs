'use strict';
// node formation.test-browser.cjs [path/to/skirmish.html]
// No injected orders. Use the mouse and keyboard with only the frame clock frozen.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function check(browser, canvas) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  page.setDefaultTimeout(6000);
  await page.addInitScript(() => {
    const pending = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (ms) => {
      do {
        const dt = Math.min(500, ms);
        ms -= dt;
        now += dt;
        for (const fn of pending.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  const file = resolve(process.argv[2] || resolve(__dirname, 'target/skirmish.html'));
  const url = pathToFileURL(file);
  url.searchParams.set('decision', '1');
  if (canvas) url.searchParams.set('canvas', '1');
  await page.goto(url.href);
  const advance = async (ms = 0) => {
    const s = await page.evaluate((t) => window.advance(t), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const key = async (name) => {
    await page.keyboard.press(name);
    return advance();
  };
  const click = async (id) => {
    const button = page.locator('#' + id);
    assert(await button.isVisible(), id + ' hidden');
    assert(await button.isEnabled(), id + ' disabled');
    await button.click({ force: true }); // Frozen frames cannot satisfy stability polling.
    return advance();
  };
  const camera = () => page.evaluate(() => window.camera());
  async function screen(x, y) {
    const c = await camera();
    const r = await page.locator('#board').boundingBox();
    const point = [r.x + (x - c.x) * r.width / c.w, r.y + (y - c.y) * r.height / c.h];
    assert.equal(await page.evaluate(([u, v]) => document.elementFromPoint(u, v)?.id, point), 'board');
    return point;
  }
  async function drag(a, b, button = 'left', cancel = false) {
    const start = await screen(...a), end = await screen(...b);
    await page.mouse.move(...start);
    await page.mouse.down({ button });
    await page.mouse.move(...end, { steps: 5 });
    await advance();
    if (cancel) await key('Escape');
    await page.mouse.up({ button });
    return advance();
  }
  async function selected(ids) {
    const active = await page.locator('#scroll .site.active').evaluateAll((buttons) =>
      buttons.map((el) => Number(el.id.slice(4))).sort((a, b) => a - b));
    assert.deepEqual(active, ids);
    assert.equal(await page.locator('#releaseCrew').isEnabled(), !!ids.length);
  }
  const initial = await key('h');
  assert.equal(initial[30], 540);
  const fly = 3, clover = 4, plum = 7;
  const crews = (s) => [fly, clover, plum].map((i) => s[45 + 16 * i]);
  assert.deepEqual(crews(initial), [3, 2, 0]);
  const retry = async () => {
    assert.deepEqual(await click('reset'), initial);
    await key('h');
    await selected([]);
  };
  // Enclose only one forager on each trail and one idle nest worker.
  // The other three foragers must be included via their trails.
  async function box(reverse = false) {
    const home = await camera();
    const a = [550, 620], b = [725, 785];
    assert.deepEqual(await drag(reverse ? b : a, reverse ? a : b), initial);
    assert.deepEqual(await camera(), home, 'Selecting panned the camera');
    await selected([fly, clover]);
    assert.deepEqual(await advance(1000), initial, 'Selecting ended the pause');
  }
  await drag([550, 620], [725, 785], 'left', true);
  await selected([]);
  assert.deepEqual(await advance(1000), initial, 'Abandoning a drag unpaused the game');
  await box();
  await key('Escape');
  await selected([]);
  assert.deepEqual(await advance(1000), initial, 'Escape resumed the game');
  await box(true);
  // Keep the selection across a middle-button drag to a different patch.
  const home = await camera();
  await drag([1030, 905], [335, 565], 'middle');
  assert((await camera()).x > home.x + 600, 'Middle drag failed to pan');
  await selected([fly, clover]);
  const patch = 40 + 16 * plum;
  await page.mouse.click(...await screen(initial[patch], initial[patch + 1]));
  assert.deepEqual(await advance(1000), initial, 'Transfer executed while paused');
  await selected([]);
  await key('Space');
  const orders = [];
  let previous = initial;
  for (let i = 1; i <= 5; i++) {
    const s = await advance(500);
    const [a, b, c] = crews(s);
    assert.deepEqual([a + b, c, s[24]], [5 - i, i, initial[24]], 'Wrong total after transfer');
    const changed = [fly, clover].filter((id) => previous[45 + 16 * id] - s[45 + 16 * id] === 1);
    assert.equal(changed.length, 1, 'Expected one release per half second');
    orders.push({ id: changed[0], state: s });
    previous = s;
  }

  // A keyboard selection and right-click issue the same commands as a
  // drag followed by a left click. Alt-drag must only pan the camera.
  await retry();
  await key('Shift+q');
  await selected([fly, clover]);
  await page.keyboard.down('Alt');
  await drag([1030, 905], [335, 565]);
  await page.keyboard.up('Alt');
  assert((await camera()).x > home.x + 600, 'Alt drag failed to pan');
  await selected([fly, clover]);
  await page.mouse.click(...await screen(initial[patch], initial[patch + 1]), { button: 'right' });
  assert.deepEqual(await advance(1000), initial);
  await key('Space');
  assert.deepEqual(await advance(2500), previous, 'Right-click sent only one worker');

  await retry();
  await drag([1030, 905], [335, 565], 'middle');
  await key('Shift+q');
  await selected([fly]); // Both clover workers are off screen.

  // Replay exactly the same manual button presses, one tick apart. This
  // also checks scout steering, cargo, ongoing trips and exploration.
  await retry();
  await key('Space');
  for (const { id, state } of orders) {
    await click('minus' + id);
    await advance(34);
    await click('plus' + plum);
    assert.deepEqual(await advance(466), state, 'Box commands diverged from manual orders');
  }

  await retry();
  await box();
  await key('x');
  assert.deepEqual(await advance(1000), initial);
  await key('Space');
  const recalled = await advance(2500);
  assert.deepEqual(crews(recalled), [0, 0, 0]);
  assert.equal(recalled[24], initial[24] + 5);
  assert.deepEqual(recalled.slice(296, 304), previous.slice(296, 304), 'Recall redirected scout');

  // Cancellation interrupts the remainder, keeping already sent commands.
  await retry();
  await box();
  await key('x');
  await key('Space');
  const partial = await advance(500);
  assert.equal(partial[24], initial[24] + 1);
  await key('Escape');
  const stopped = await advance(2000);
  assert.equal(stopped[30], recalled[30]);
  assert.deepEqual(crews(stopped), crews(partial));

  await retry();
  await box();
  await retry();
  await page.mouse.click(...await screen(890, 520));
  await key('Space');
  const single = await advance(500);
  assert.deepEqual(crews(single), crews(initial));
  assert(Math.abs(single[18] - 890) <= 1 && Math.abs(single[19] - 520) <= 1,
    'A normal ground click did not steer the scout');
  // In the second decision, a worker at the nest is still walking its
  // already-recalled trail. Ignore it. Active carriers finish their trip.
  url.searchParams.set('decision', '2');
  await page.goto(url.href);
  const carrying = await key('h');
  assert.equal(carrying[30], 840);
  assert.equal(carrying[348], 2);
  assert.equal(carrying[45 + 16 * 2], 0);
  assert(carrying[339] > 0);
  await drag([530, 1600], [765, 1790]);
  await selected([3]);
  await key('x');
  await key('Space');
  const delivered = await advance(4000);
  assert.equal(delivered[45 + 16 * 3], 0);
  assert.equal(delivered[45 + 16 * 10], 1, 'Recall took an unrelated assignment');
  assert.equal(delivered[26], carrying[26] + carrying[339], 'Carrier lost its load');

  console.log('PASS ·', await page.evaluate(() => window.tacticalMode()), 'box selection, pan, transfer, recall, retry and manual parity');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    await check(browser, false);
    await check(browser, true);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
