'use strict';
// node response.test.cjs [path/to/frontier.html]
// Freeze frame time only. Use public observations and real desktop controls.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function check(browser) {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.setDefaultTimeout(5000);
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
  const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html')));
  url.searchParams.set('rival', '1');
  await page.goto(url.href);
  await page.waitForFunction(() => typeof window.state === 'function', null, { polling: 30 });
  const key = (k) => page.keyboard.press(k);
  const el = (id) => page.locator('#' + id);
  async function frame(ms = 0) {
    const s = await page.evaluate((t) => window.advanceFrames(t), ms);
    assert.deepEqual(errors, []);
    return s;
  }
  async function run(seconds) {
    await key('Space');
    const s = await frame(seconds * 1000);
    await key('Space');
    await frame();
    return s;
  }
  async function click(id) {
    assert(await el(id).isEnabled(), id + ' disabled');
    await el(id).click({ force: true }); // No page-driven animation frames.
    await frame();
  }
  const m = page.mouse;
  const board = await el('board').boundingBox();
  const roster = () => page.locator('#team button[aria-pressed=true]').count();
  async function point(x, y) {
    const c = await page.evaluate(() => window.camera());
    const u = board.x + (board.width * (x - c.x)) / c.w;
    const v = board.y + (board.height * (y - c.y)) / c.h;
    assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [u, v]), 'board');
    return [u, v];
  }

  // Workers 1 and 2 are just below the visible field. Pointer capture can
  // reach their positions, but the rendered box stops at the canvas edge.
  const start = await frame();
  assert.equal(start.tick, 720);
  const cam = await page.evaluate(() => window.camera());
  assert(start.workers.slice(0, 2).every((w) => w.y > cam.y + cam.h));
  await m.move(board.x + 400, board.y + board.height - 190);
  await m.down();
  await m.move(board.x + 1, 896, { steps: 5 });
  await m.up();
  await frame();
  assert.equal(await roster(), 0, 'box picked workers beyond the board');

  await key('m');
  await frame();
  for (const cancel of [true, false]) {
    await m.move(...(await point(980, 1640)));
    await m.down();
    await m.move(...(await point(1220, 1870)), { steps: 5 });
    await frame();
    if (cancel) await key('Escape');
    await m.up();
    await frame();
    assert.equal(await roster(), cancel ? 0 : 2, 'Escape should cancel a valid drag');
  }
  // At field scale the shelter rings are wider than the shelter artwork.
  // Center's eastern edge also falls within the nearby plum's click radius.
  for (const [i, dx, dy] of [
    [2, 0, 95],
    [0, 0, 95],
    [1, 95, 0],
  ]) {
    await key('Escape');
    await key('a');
    await frame();
    const site = start.sites[i];
    await m.click(...(await point(site.x + dx, site.y + dy)));
    await frame();
    assert.match(await el('order').innerText(), new RegExp('6 to ' + ['North', 'Center', 'South'][i]));
  }
  const atCenter = await run(22);
  assert.equal(atCenter.tick, 1380);
  assert(atCenter.workers.every((w) => w.order === 3));
  assert(await el('plus15').isDisabled(), 'party still consumes all six slots');
  await key('a');
  await key('x');
  const homeward = await run(2);
  assert(homeward.workers.every((w) => w.order === 1));
  assert.equal(homeward.patches[15].target, 0);
  await click('plus15');
  const reserved = await run(2);
  assert(reserved.workers.every((w) => w.order === 1));
  assert.equal(reserved.patches[15].target, 1, 'recall frees capacity before arrival');

  // Same funding and party, different shelter. Only the blocked clock
  // should report a stalemate, even though both parties have a nurse.
  for (const i of [1, 0]) {
    await click('retry');
    assert.deepEqual(await frame(), start);
    await run(6);
    await click('plus15');
    await run(6);
    await key('a');
    await click('site' + i);
    assert.equal((await run(14)).tick, 1500);
    await click('fund' + i);
    const active = await run(2);
    assert(active.sites[i].paid && active.sites[i].nurse);
    assert.equal(active.sites[i].ticks, i === 1 ? 0 : 60);
    assert.match(await el('progress' + i).innerText(), i === 1 ? /Blocked/ : /Nursing/);
  }
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser);
    console.log('PASS · drag bounds, Escape, shelter rims, recall capacity and blocked brood');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
