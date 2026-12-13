'use strict';
// node mixed-browser.cjs path/to/supply-run.html path/to/second-wave.html
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function check(browser, path) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (f) => frames.push(f);
    window.advanceFrames = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        now += dt;
        ms -= dt;
        for (const f of frames.splice(0)) f(now);
      } while (ms > 0);
      return window.state();
    };
  });
  await page.goto(pathToFileURL(resolve(path)).href);
  await page.waitForFunction(() => typeof window.state === 'function', null, { polling: 30 });
  const advance = (ms = 0) => page.evaluate((t) => window.advanceFrames(t), ms);
  const key = (k) => page.keyboard.press(k);
  assert.equal((await advance()).tick, 0);
  await key('m');
  await advance();
  assert.equal(await page.evaluate(() => window.camera().w), 3600);
  const b = await page.locator('#board').boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await key('Space');
  await advance(18900);
  const observed = [];
  // R must follow the current worker, never the scout or its own previous focus.
  for (let tick = 568; tick <= 577; tick++) {
    const s = await advance(34);
    assert.equal(s.tick, tick);
    const workers = s.enemy.slice(1).filter(Boolean);
    assert(s.enemy[0] && workers.length === 1, 'mixed contact at ' + s.tick);
    assert.equal(await page.locator('#report').innerText(), '1 worker + scout · R');
    await key('r');
    assert.deepEqual(await advance(), s);
    const c = await page.evaluate(() => window.camera());
    assert.deepEqual([c.x + c.w / 2, c.y + c.h / 2], workers[0]);
    observed.push([s.tick, workers[0]]);
  }
  assert.notDeepEqual(observed[0][1], observed.at(-1)[1]);
  assert.deepEqual(errors, []);
  console.log('PASS ·', path, JSON.stringify(observed));
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const paths = process.argv.slice(2);
    if (!paths.length) paths.push('target/supply-run.html', 'target/second-wave.html');
    await Promise.all(paths.map((path) => check(browser, path)));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
