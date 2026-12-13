'use strict';
// node latch-browser.cjs [path/to/frontier.html]
// Control only the clock. Use real pointer presses over the painted units.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function exercise(browser, canvas) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frames.push(fn);
    window.advanceFrames = (ms) => {
      do {
        const dt = Math.min(500, ms);
        now += dt;
        ms -= dt;
        for (const fn of frames.splice(0)) fn(now);
      } while (ms > 0);
      return window.state();
    };
  });
  const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html')));
  url.searchParams.set('rival', '0');
  if (canvas) url.searchParams.set('canvas', '1');
  await page.goto(url.href);
  await page.waitForFunction(() => typeof window.state === 'function', null, { polling: 30 });
  const advance = async (ms = 0) => {
    const s = await page.evaluate((t) => window.advanceFrames(t), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const key = async (k) => {
    await page.keyboard.press(k);
    return advance();
  };
  const click = async (id) => {
    const button = page.locator('#' + id);
    assert((await button.isVisible()) && (await button.isEnabled()), id + ' unavailable');
    await button.click({ force: true });
    return advance();
  };
  const center = (id) => page.evaluate((i) => paint.centers()[i], id);
  async function screen(x, y) {
    const cam = await page.evaluate(() => window.camera());
    const b = await page.locator('#board').boundingBox();
    const pt = [b.x + ((x - cam.x) * b.width) / cam.w, b.y + ((y - cam.y) * b.height) / cam.h];
    assert.equal(await page.evaluate(([u, v]) => document.elementFromPoint(u, v)?.id, pt), 'board');
    return pt;
  }
  async function press(id) {
    const pos = await center(id);
    assert(pos, 'Missing worker ' + id);
    await page.mouse.move(...(await screen(...pos)));
    await page.mouse.down();
    return pos;
  }
  async function release(ids) {
    await page.mouse.up();
    await advance();
    const pressed = await page
      .locator('#team [aria-pressed=true]')
      .evaluateAll((buttons) => buttons.map((b) => Number(b.id.slice(6)) + 1));
    assert.deepEqual(pressed, ids, 'Wrong workers selected after release');
  }
  const order = () => page.locator('#order').innerText();
  // Worker 1 walks more than the whole hit radius while the button is down.
  // Do not turn selection into a ground order or overwrite an existing order.
  await key('m');
  await key('Space');
  await advance(500);
  // North's badge is well outside the shelter's own hit radius.
  await page.mouse.click(...(await screen(1490, 840)));
  await advance();
  const queued = await order();
  assert.match(queued, /Queued.*Scout North/);
  const [x] = await press(1);
  await advance(500);
  assert((await center(1))[0] - x > 42);
  await release([1]);
  assert.equal(await order(), queued);
  await page.keyboard.down('Shift');
  await press(2);
  await advance(500);
  await release([1, 2]);
  await page.keyboard.up('Shift');
  assert.equal(await order(), queued);
  await key('Space');

  // A drag that began on a worker must use the final box. Escape abandons
  // both the press and its prior order instead of acting on the next mouseup.
  await key('s');
  const [u, v] = await center(1);
  await page.mouse.move(...(await screen(u + 12, v + 12)));
  await page.mouse.down();
  const other = await center(2);
  await page.mouse.move(...(await screen(other[0] - 25, other[1] - 50)), { steps: 5 });
  await release([1, 2]);
  await press(1);
  await key('Escape');
  await release([]);
  assert(await page.locator('#cancel').isHidden());

  // A new arrival cannot steal a ground click that began ahead of it.
  await page.mouse.move(...(await screen(u + 53, v + 8)));
  await page.mouse.down();
  await key('Space');
  await advance(500);
  assert((await center(1))[0] > u + 42);
  await release([]);
  assert.match(await order(), /Queued.*Scout the marked spot/);

  // Reproduce the South nursery using actual foraging and deployment orders.
  // Hold the future nurse through the tick it goes underground.
  await click('retry');
  await key('Space');
  await advance(6000);
  await click('plus15');
  await advance(6000);
  await key('a');
  await click('site2');
  const ready = await advance(10000);
  assert.equal(ready.tick, 1380);
  await key('Space');
  await key('d');
  await click('fund2');
  const mask = ready.sites[2].residents;
  const nurse = 1 + Math.log2(mask & -mask);
  await press(nurse);
  await key('Space');
  const nursing = await advance(100);
  assert.equal(nursing.sites[2].nurse, nurse);
  assert.equal(await center(nurse), null);
  await release([]);
  assert(await page.locator('#cancel').isHidden(), 'Nurse click fell through to the field');
  assert.match(await order(), /Sent.*Raise brood/);
  // Inspecting red while holding down on Home must not turn a recall
  // into a deployment at the shelter beneath the new camera.
  url.search = '?start=home&map=18&gap=560';
  if (canvas) url.searchParams.set('canvas', '1');
  await page.goto(url.href);
  await page.waitForFunction(() => !!window.state, null, { polling: 30 });
  await advance();
  await key('m');
  await page.mouse.click(...(await screen(1800, 1200)));
  await key('Space');
  await advance(11500);
  const field = await key('Space');
  assert.equal(field.tick, 345);
  await key('h');
  await key('a');
  await page.mouse.move(...(await screen(...field.home)));
  await page.mouse.down();
  const before = await page.evaluate(() => window.camera());
  await key('r');
  assert.notDeepEqual(await page.evaluate(() => window.camera()), before);
  await page.mouse.up();
  await advance();
  assert.deepEqual(await page.evaluate(() => window.frontierSave().pending), [5, 63, 0]);
  await key('Space');
  await advance(1000);
  assert.deepEqual(await page.evaluate(() => window.frontierSave().orders.at(-1)), [360, 5, 63, 0]);
  await click('retry');
  await key('m');
  await page.mouse.click(...(await screen(3000, 690)));
  await key('Space');
  await advance(18000);
  const discovered = await key('Space');
  assert.deepEqual(discovered.redNest, [3000, 690]);
  await key('h');
  await page.mouse.move(...(await screen(...discovered.home)));
  await page.mouse.down();
  await key('b');
  await page.mouse.up();
  await advance();
  assert.deepEqual(await page.evaluate(() => window.frontierSave().pending), [1, ...discovered.home]);
  console.log(
    'PASS',
    await page.evaluate(() => window.renderMode()),
    'moving selection, tags, Shift, drag, ground, nurse, camera jump',
  );
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const canvas of [false, true]) await exercise(browser, canvas);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
