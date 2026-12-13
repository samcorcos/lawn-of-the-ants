'use strict';
// node hit-browser.cjs [path/to/frontier.html]
// Real desktop input on the built game. Only the frame clock is controlled.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function exercise(browser, canvas) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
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
    };
  });
  const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html')));
  url.searchParams.set('rival', '1');
  if (canvas) url.searchParams.set('canvas', '1');
  await page.goto(url.href);
  await page.waitForFunction(() => typeof window.state === 'function', null, { polling: 30 });
  const advance = (ms = 0) => page.evaluate((t) => window.advanceFrames(t), ms);
  const key = (k) => page.keyboard.press(k);
  const button = (id) => page.locator('#' + id).click({ force: true });
  // On the inner edge of both plums the overview shelter halo also
  // catches the pointer. Scout and staffing clicks still target the fruit.
  const board = await page.locator('#board').boundingBox();
  for (const view of ['normal', 'overview', 'close']) {
    if (view === 'overview') await key('m');
    if (view === 'close') {
      await key('c');
      await button('in');
      await button('in');
    }
    await advance();
    const cam = await page.evaluate(() => window.camera());
    for (const [x, id, dx] of [[1662, 11, 45], [1938, 3, -45]]) {
      for (const click of ['left', 'right']) {
        await page.mouse.click(
          board.x + board.width * (x + dx - cam.x) / cam.w,
          board.y + board.height * (1200 - cam.y) / cam.h,
          { button: click },
        );
        const order = await page.evaluate(() => pending?.cmd);
        assert.deepEqual(order, click === 'left' ? [1, x, 1200] : [2, id, 0], view);
        await key('Escape');
      }
    }
  }
  await button('retry');
  await advance();
  await key('a');
  await button('site2');
  await key('Space');
  await advance(24000);
  await key('Space');
  await key('m');
  await advance();
  const s = await page.evaluate(() => window.state());
  assert.equal(s.tick, 1440);
  assert.equal(s.sites[2].residents, 63, 'Six workers must be at South');

  async function pick(x, y, zoom) {
    const cam = await page.evaluate(() => window.camera());
    assert.equal(cam.z, zoom);
    const b = await page.locator('#board').boundingBox();
    await page.mouse.click(b.x + (b.width * (x - cam.x)) / cam.w, b.y + (b.height * (y - cam.y)) / cam.h);
    await advance();
    assert.equal(
      await page.locator('#worker3').getAttribute('aria-pressed'),
      'true',
      'Worker 4 was covered at ' + zoom + 'x. ' + (await page.locator('#order').innerText()),
    );
    assert(await page.locator('#cancel').isHidden(), 'A hit on a worker should not queue a scout order');
    await key('s');
    await advance();
  }

  // Middle of the outer column, by the left edge of the South formation.
  await pick(1657, 1560, 1 / 3);
  await key('d');
  await button('in');
  await button('in');
  await advance();
  await pick(1718, 1560, 2.25);
  assert.deepEqual(errors, []);
  console.log('PASS', await page.evaluate(() => window.renderMode()), 'worker 4 at overview and close zoom');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await exercise(browser, false);
    await exercise(browser, true);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
