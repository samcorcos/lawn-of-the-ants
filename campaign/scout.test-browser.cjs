'use strict';
// node campaign/scout.test-browser.cjs [path/to/practice.html]
// Start mission five at tick zero via its public practice controls. The clock
// is synthetic. The bundled campaign opponent, fog and input handlers are real.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/practice.html'));

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    if (window.frameElement?.id !== 'practicePlay') return;
    let now = 0;
    const queue = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => queue.push(fn);
    window.advance = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        now += dt;
        ms -= dt;
        for (const fn of queue.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });

  await page.goto(pathToFileURL(file).href);
  await page.locator('#scrubber').press('Home');
  await page.click('#branch');
  await page.waitForFunction(() => document.querySelector('#practicePlay')?.contentWindow?.state);
  const frame = await (await page.locator('#practicePlay').elementHandle()).contentFrame();
  const advance = (ms = 0) => frame.evaluate((dt) => window.advance(dt), ms);
  const camera = () => frame.evaluate(() => window.camera());
  const report = () => frame.locator('#alert').textContent();
  const key = async (k) => {
    await page.keyboard.press(k);
    return advance();
  };
  async function walk(k, ms) {
    await page.keyboard.down(k);
    const s = await advance(ms);
    await page.keyboard.up(k);
    return s;
  }
  async function centered(x, y) {
    const c = await camera();
    assert(Math.hypot(c.x + c.w / 2 - x, c.y + c.h / 2 - y) <= 1, 'Wrong camera target');
  }

  const initial = await advance(1000);
  assert.equal(initial[20], 5);
  assert.equal(initial[30], 0, 'Race started before first order');
  assert.equal(await report(), '');
  const east = await walk('d', 500);
  assert(east[296] > initial[296] + 70, 'D did not steer the scout');
  const stop = await advance(1000);
  assert.equal(stop[30], 45);
  assert(Math.hypot(stop[296] - east[296], stop[297] - east[297]) <= 1, 'Scout coasted after keyup');
  assert.equal(stop[301], 0, 'Scout did not stop');

  // Intercept the solitary surface ant before the entrance becomes visible.
  const sight = await walk('d', 6000);
  assert.deepEqual(sight.slice(31, 34), [-1, -1, 1]);
  assert.match(await report(), /^1 red in sight/);
  const red = Array.from({ length: 16 }, (_, i) => 424 + 8 * i).find((r) => sight[r + 6]);
  assert(red && sight[red + 5] !== 3, 'Reported an underground or absent worker');
  const cell = (x, y) => 704 + Math.floor(x / 37.5) + 96 * Math.floor(y / 37.5);
  assert.equal(sight[cell(sight[red], sight[red + 1])], 2);
  await key('Space');
  await key('h');
  await centered(sight[27], sight[28]);
  await key('r');
  await centered(sight[red], sight[red + 1]);
  assert.deepEqual(await advance(1500), sight, 'Locating changed time, sight or orders');
  await key('f');
  await centered(sight[296], sight[297]);
  assert.equal(await frame.evaluate(() => window.colonyLens.read().worker), 0);
  assert.deepEqual(await advance(500), sight, 'Following changed the paused world');

  await key('Space');
  const lost = await walk('a', 3000);
  assert.deepEqual(lost.slice(31, 34), [-1, -1, 0]);
  assert(lost.slice(424, 552).every((v) => v === 0), 'Worker tracked through fog');
  assert.match(await report(), /^Red last seen/);
  await key('r');
  const remembered = await camera();
  await advance(1500);
  await key('h');
  await key('r');
  assert.deepEqual(await camera(), remembered, 'Report drifted without renewed sight');
  const nest = await walk('d', 9500);
  assert(nest[31] >= 0 && nest[cell(nest[31], nest[32])] === 2);
  assert.match(await report(), /^Red nest · \d+ seen · \d+ heading out/);
  assert.deepEqual(errors, []);
  console.log('PASS · Mission five · stop on release, live and stale contacts, paused R/F, nest sight');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
