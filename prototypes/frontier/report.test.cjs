'use strict';
// node report.test.cjs [path/to/frontier.html]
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
  url.search = '?start=home&map=2&gap=560';
  await page.goto(url.href);
  await page.waitForFunction(() => typeof window.state === 'function', null, { polling: 30 });
  const key = (k) => page.keyboard.press(k);
  const el = (id) => page.locator('#' + id);
  async function frame(ms = 0) {
    const s = await page.evaluate((t) => window.advanceFrames(t), ms);
    assert.deepEqual(errors, []);
    return s;
  }
  async function press(k) {
    await key(k);
    await frame();
  }
  async function click(id) {
    assert(await el(id).isEnabled());
    await el(id).click({ force: true });
    await frame();
  }
  const camera = () => page.evaluate(() => window.camera());
  async function ground(x, y) {
    const c = await camera();
    const b = await el('board').boundingBox();
    const u = b.x + (x - c.x) * b.width / c.w;
    const v = b.y + (y - c.y) * b.height / c.h;
    assert.equal(await page.evaluate(([a, b]) => document.elementFromPoint(a, b).id, [u, v]), 'board');
    await page.mouse.click(u, v);
    await frame();
  }
  const report = async () => {
    assert(await el('report').isVisible());
    return el('report').innerText();
  };
  async function watchClover() {
    const s = await frame();
    assert.equal(s.tick, 0);
    assert(await el('report').isHidden());
    assert(s.sites.every(site => !site));
    const clover = s.patches.findIndex(p => p?.kind === 0);
    assert(clover >= 0);
    await press('m');
    await ground(1800, 1200);
    await press('h');
    await press('Space');
    await frame(1000);
    await click('plus' + clover);
    await frame(2000);
    await click('plus' + clover);
    await frame(2000);
    await click('food' + clover);
    return async () => {
      await press('h');
      await ground(...s.home);
      await click('food' + clover);
    };
  }
  const retreat = await watchClover();
  const scout = await frame(4000);
  assert(scout.enemy[0] && scout.enemy.slice(1).every(p => !p));
  assert.match(await report(), /^Red scout( moving (north|south|east|west))? · R$/i);
  await frame(39000);
  await retreat();

  // The player is inspecting the home trail. A distant scout and two
  // workers near Center must not be reported as a three-worker party.
  const seen = await frame(1200);
  const trail = await camera();
  assert.equal(seen.tick, 1476);
  assert.equal(seen.enemy.filter(Boolean).length, 3);
  assert(seen.enemy[0]);
  const site = seen.sites[1];
  assert(site.visible && site.x > trail.x + trail.w);
  assert.equal(seen.enemy.slice(1).filter(p => p && Math.hypot(p[0] - site.x, p[1] - site.y) <= 145).length, 2);
  assert.match(await report(), /2 workers.*Center.*R$/i);
  const lost = await frame(8800);
  assert.equal(lost.tick, 1740);
  assert(!lost.sites[1].visible && !lost.enemy.some(Boolean));
  assert.equal(await el('red1').innerText(), '');
  assert(await el('past1').isVisible());
  assert.equal(await el('past1').innerText(), '2 seen 8s ago');
  assert.match(await report(), /Center.*2 seen.*8s ago.*R$/i);
  assert.deepEqual(await camera(), trail, 'report moved the camera without being asked');
  await press('r');
  const focus = await camera();
  assert.equal(focus.x + focus.w / 2, site.x);
  assert.equal(focus.y + focus.h / 2, site.y);
  assert.deepEqual(await frame(), lost, 'locating an old contact must not reveal anything');

  // Restart with no report. Withdraw as soon as the scout sees a lone red.
  // Even a remembered contact should expire before any further sighting.
  await click('retry');
  assert(await el('past1').isHidden());
  const leave = await watchClover();
  await frame(5000);
  await leave();
  await frame(5000);
  assert.match(await report(), /Last seen.*ago/i);
  const expired = await frame(14000);
  assert(!expired.enemy.some(Boolean));
  assert(await el('report').isHidden());
  const before = await camera();
  await press('r');
  assert.deepEqual(await camera(), before, 'R followed an expired contact');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser);
    console.log('PASS · offscreen worker report, fog, last sighting, reset and expiry');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
