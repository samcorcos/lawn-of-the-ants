'use strict';
// node overlap-browser.cjs [path/to/frontier.html]
// Use only mouse and keyboard orders. Read the current hit rectangles without
// changing them. The clock advances one rendered batch at a time.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function exercise(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (f) => frames.push(f);
    window.runFrames = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        now += dt;
        ms -= dt;
        for (const fn of frames.splice(0)) fn(now);
      } while (ms > 0);
      return window.state();
    };
  });
  const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html')));
  url.search = '?start=home&map=1&gap=760';
  await page.goto(url.href);
  await page.waitForFunction(() => !!window.state, null, { polling: 30 });
  const frame = (ms = 0) => page.evaluate((t) => window.runFrames(t), ms);
  const key = async (k) => {
    await page.keyboard.press(k);
    return frame();
  };
  const board = await page.locator('#board').boundingBox();
  const click = async (x, y, button = 'left') => {
    const u = board.x + (x * board.width) / 3600;
    const v = board.y + (y * board.height) / 2400;
    assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [u, v]), 'board');
    await page.mouse.click(u, v, { button });
    await frame();
    return page.evaluate(() => window.frontierSave().pending);
  };

  // At M, the 34 px North hit radius spans 102 world units. Plum 5 is
  // only 86 units away. Measure the visible tag in both lighting states.
  async function check(s, visible) {
    const p = s.patches[4];
    const site = s.sites[0];
    assert.deepEqual([site.x, site.y, site.visible], [1800, 440, visible]);
    assert.deepEqual([p.x, p.y, p.last === s.tick], [1800, 526, visible]);
    const state = visible ? 'live' : 'remembered';
    const { lo, hi } = await page.evaluate(() => {
      const rows = [];
      for (let y = 100; y <= 900; y++) {
        if (paint.hit(1800, y, window.camera().z)?.patch === 4) rows.push(y);
      }
      return { lo: rows[0], hi: rows.at(-1) };
    });
    assert(hi - lo > 75, state + ' Plum 5 tag disappeared');
    const edge = Math.abs(lo - site.y) < Math.abs(hi - site.y) ? lo + 9 : hi - 9;
    const inspect = await click(p.x, edge);
    await key('Escape');
    await key('1');
    const party = await click(p.x, edge);
    const selection = await page.evaluate(() => window.frontierSave().selection);
    await key('Escape');
    const scout = await click(site.x, site.y);
    await key('Escape');
    await key('1');
    const deploy = await click(site.x, site.y);
    await key('Escape');
    const forage = await click(p.x, p.y, 'right');
    await key('Escape');
    await key('1');
    const staff = await click(p.x, p.y, 'right');
    await key('Escape');
    return { state, lo, hi, inspect, party, selection, scout, deploy, forage, staff };
  }

  await key('m');
  assert.equal(await page.evaluate(() => window.camera().z), 1 / 3);
  assert.deepEqual(await click(1500, 440), [1, 1500, 440]);
  await key('Space');
  await frame(11500);
  const approaching = await key('Space');
  assert.equal(approaching.tick, 345);
  const live = await check(approaching, true);
  assert.deepEqual(await click(2460, 960), [1, 2460, 960]);
  await key('Space');
  await frame(9000);
  const away = await key('Space');
  assert.equal(away.tick, 615);
  const past = await check(away, false);
  assert.deepEqual(errors, []);
  console.log(live, past);
  for (const { state, lo, hi, inspect, party, selection, scout, deploy, forage, staff } of [live, past]) {
    assert(hi < 440 - 102 || lo > 440 + 102, state + ' Plum 5 tag overlaps North');
    assert.deepEqual(inspect, [1, 1800, 526], state + ' badge must send scout to Plum 5');
    assert.equal(party, null, state + ' badge must not deploy a selected worker');
    assert.equal(selection, 1);
    assert.deepEqual(scout, [1, 1800, 440], 'North should still accept the scout');
    assert.deepEqual(deploy, [4, 1, 0], 'North should still accept a party');
    assert.deepEqual(forage, [2, 4, 0], state + ' right-click must staff Plum 5');
    assert.deepEqual(staff, [2, 4, 0], state + ' right-click with worker selected must staff Plum 5');
  }
  console.log('PASS North and Plum 5 accept separate orders in sight and in fog');
  await page.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await exercise(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
