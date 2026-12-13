'use strict';
// Build with --swarm first.
// node waypoints.test-browser.cjs [path/to/skirmish.html]
// Only the animation clock is controlled. All orders use the desktop controls.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function check(browser, canvas) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    const pending = [];
    let now = 0;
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
  const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/skirmish.html')));
  url.searchParams.set('yard', '27');
  if (canvas) url.searchParams.set('canvas', '1');
  await page.goto(url.href);
  const advance = async (ms = 0) => {
    const s = await page.evaluate((dt) => window.advance(dt), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const key = async (name) => {
    await page.keyboard.press(name);
    return advance();
  };
  const initial = await key('h');
  assert.equal(await page.evaluate(() => window.tacticalMode()), canvas ? 'canvas' : 'webgl2');
  const retry = async () => {
    // Playwright stability polling needs a real frame clock.
    await page.locator('#reset').click({ force: true });
    assert.deepEqual(await key('h'), initial, 'Retry did not restore the opening');
  };
  const board = page.locator('#board');
  const click = async ([x, y], shift = false) => {
    const cam = await page.evaluate(() => window.camera());
    const rect = await board.boundingBox();
    const px = rect.x + ((x - cam.x) * rect.width) / cam.w;
    const py = rect.y + ((y - cam.y) * rect.height) / cam.h;
    assert.equal(await page.evaluate(([u, v]) => document.elementFromPoint(u, v)?.id, [px, py]), 'board');
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.click(px, py);
    if (shift) await page.keyboard.up('Shift');
    return advance();
  };
  const note = () => page.locator('#orderNote').textContent();
  const count = async (n) => assert.match(await note(), new RegExp('^' + n + ' waypoints? queued'));
  const clear = async () => assert.doesNotMatch(await note(), /^\d+ waypoints? queued/);

  // Two direct ground clicks on Yard 27, the second at the first possible
  // tick after arrival. Lock the camera at home for identical click targets.
  const east = [900, 1710], north = [900, 1450], west = [300, 1710];
  const sites = Array.from({ length: 16 }, (_, i) => 40 + 16 * i);
  const site = sites.find((r) => initial[r + 4] && initial[r + 10] === 0);
  assert(site, 'Missing opening clover');
  const clover = initial.slice(site, site + 2);
  await click(east);
  const turn = await advance(1901);
  assert.equal(turn[30], 57);
  assert.deepEqual(turn.slice(296, 298), east);
  assert.equal(turn[301], 0);
  await click(north);
  const end = await advance(1700);
  assert.deepEqual(end.slice(296, 298), north);
  assert.equal(end[301], 0);

  await retry();
  await key('Space');
  // Sample an empty strip across the proposed second leg. The path should
  // appear immediately when paused and disappear in Clean view.
  const strip = () => board.evaluate((el) => {
    const cam = window.camera(), k = el.width / cam.w;
    return Array.from(el.getContext('2d').getImageData((850 - cam.x) * k, (1450 - cam.y) * k,
      100 * k, 210 * k).data);
  });
  const before = await strip();
  await key('v');
  const clean = await strip();
  await key('v');
  await click(east, true);
  await click(north, true);
  await count(2);
  assert.deepEqual(await advance(2000), initial, 'Planning explored the map during pause');
  assert.notDeepEqual(await strip(), before, 'No route drawn');
  await key('v');
  assert.deepEqual(await strip(), clean, 'Route leaked into Clean view');
  await key('v');
  await key('Space');
  assert.deepEqual(await advance(1901), turn, 'Queued turn diverged from manual play');
  assert.deepEqual(await advance(1700), end, 'Queued finish diverged from manual play');
  await clear();

  // An order entered before a patch is discovered may land on food by
  // the time it is issued. Carry the load home before resuming the route.
  await retry();
  await key('-');
  await click(north);
  await click([1170, 1200], true);
  await click(west, true);
  await count(2);
  assert.deepEqual(await advance(), initial, 'Preview revealed hidden fruit');
  const returning = await advance(5500);
  assert.equal(returning[301], 2);
  assert(returning[299] > 0);
  await count(1);
  const delivered = await advance(7000);
  assert.equal(delivered[25], returning[299], 'Scout abandoned its load');
  assert.equal(delivered[301], 0);
  assert(Math.hypot(delivered[296] - west[0], delivered[297] - west[1]) < 2);
  await clear();

  await retry();
  for (let i = 0; i < 8; ++i) await click(i % 2 ? north : east, true);
  await count(8);
  await click(west, true);
  await count(8);
  await retry();
  await clear();
  assert.deepEqual(await advance(500), initial, 'Old path survived retry');

  // Assigning a worker should leave the scout's path intact. Escape drops
  // future orders without pausing or retracting an issued crew assignment.
  await click(east, true);
  await click(north, true);
  await click(clover, true);
  await count(2);
  const moving = await advance(500);
  assert.equal(moving[site + 5], 1);
  assert(moving[296] > 600 && moving[297] === 1710);
  await key('Escape');
  await clear();
  const cancelled = await advance(4000);
  assert.equal(cancelled[30], 135);
  assert.equal(cancelled[297], 1710, 'Scout turned after cancellation');
  assert.equal(cancelled[site + 5], 1);

  for (const direct of [true, false]) {
    await retry();
    await click(east, true);
    await click(north, true);
    await advance(500);
    if (direct) await click(west);
    else await page.keyboard.down('a');
    const interrupted = await advance(1000);
    if (!direct) await page.keyboard.up('a');
    await clear();
    assert(interrupted[296] < 600, 'Manual order failed to turn the scout');
    const later = await advance(4000);
    assert(later[296] < 600 && later[297] === 1710, 'Interrupted queue restarted');
  }
  console.log('PASS ·', await page.evaluate(() => window.tacticalMode()), 'scout path, fog parity, pause, Clean view, crew order and interrupts');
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
