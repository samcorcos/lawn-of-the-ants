'use strict';
// Exercise the east entrance through the ordinary map and camera controls.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function check(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, offline: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    let t = 0;
    const queue = [];
    performance.now = () => t;
    window.requestAnimationFrame = (f) => queue.push(f);
    window.framesFor = (ms) => {
      do {
        const d = Math.min(500, ms);
        t += d;
        ms -= d;
        for (const f of queue.splice(0)) f(t);
      } while (ms > 0);
      return window.state();
    };
  });
  const url = pathToFileURL(resolve(__dirname, 'target/frontier.html'));
  url.search = '?start=home&map=5&gap=360';
  await page.goto(url.href);
  await page.waitForFunction(() => !!window.state, null, { polling: 30 });
  const frame = (ms = 0) => page.evaluate((ms) => window.framesFor(ms), ms);
  const camera = () => page.evaluate(() => window.camera());
  const key = async (k) => {
    await page.keyboard.press(k);
    return frame();
  };
  const mark = page.locator('#base');
  const initial = await camera();
  assert.equal((await key('b')).redNest, null);
  assert.deepEqual(await camera(), initial);
  assert(await mark.isHidden());
  const board = await page.locator('#board').boundingBox();
  const click = async (x, y) => {
    const c = await camera();
    const u = board.x + ((x - c.x) * board.width) / c.w;
    const v = board.y + ((y - c.y) * board.height) / c.h;
    assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [u, v]), 'board');
    await page.mouse.click(u, v);
    await frame();
  };
  await key('m');
  await click(3000, 690);
  await key('Space');
  const approaching = await frame(13000);
  assert.equal(approaching.tick, 390);
  assert.equal(approaching.redNest, null);
  assert(await mark.isHidden());
  const live = await frame(4200);
  assert.deepEqual(live.redNest, [3000, 690]);
  assert(live.redNestVisible);
  assert.equal(await mark.innerText(), 'Red nest · B');
  assert.deepEqual(await key('b'), live);
  const close = await camera();
  assert.equal(close.x + close.w / 2, 3000);
  assert.equal(close.y + close.h / 2, 690);
  const shot = async (name) => {
    if (process.env.FIELD_CAPTURES)
      await page.screenshot({ path: resolve(process.env.FIELD_CAPTURES, width + '-' + name + '.png') });
  };
  await shot('nest');
  await key('m');
  await click(...live.home);
  const gone = await frame(9000);
  assert.deepEqual(gone.redNest, live.redNest);
  assert(!gone.redNestVisible);
  assert.equal(await mark.innerText(), 'Nest in fog · B');
  await mark.click({ force: true });
  assert.deepEqual(await frame(), gone);
  assert.deepEqual(await camera(), close);
  await shot('fog');
  const data = await page.evaluate(() => window.frontierSave());
  await page.locator('#retry').click({ force: true });
  assert.equal((await frame()).redNest, null);
  assert(await mark.isHidden());
  assert(await page.evaluate((save) => window.frontierRestore(save), data));
  assert.deepEqual(await frame(), gone);
  assert.equal(await mark.innerText(), 'Nest in fog · B');
  assert.deepEqual(errors, []);
  console.log('PASS', width, 'nest discovery, fog, inspect, reset and restore');
  await page.close();
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const [w, h] of [
      [1280, 720],
      [1512, 826],
    ])
      await check(b, w, h);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
