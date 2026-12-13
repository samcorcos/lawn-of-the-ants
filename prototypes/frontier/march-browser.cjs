'use strict';
// node march-browser.cjs [path/to/frontier.html]
// Two identical openings. Act on the visible movement report, then retry
// against the same rival and make the opposite call with the same timing.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html'));
const march = '5 red moving south · R';
const stay = '5 workers near North · R';

async function check(browser, rival, common) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    let now = 0;
    const callbacks = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => callbacks.push(fn);
    window.playFrames = (seconds) => {
      for (let ms = seconds * 1000; ms > 0 && window.state().result === null; ms -= 500) {
        now += Math.min(ms, 500);
        for (const fn of callbacks.splice(0)) fn(now);
      }
      return window.state();
    };
  });
  await page.goto(pathToFileURL(file).href + '?rival=' + rival);
  await page.waitForFunction(() => !!window.state, null, { polling: 30 });
  const key = (k) => page.keyboard.press(k);
  const el = (id) => page.locator('#' + id);
  async function click(id) {
    assert((await el(id).isVisible()) && (await el(id).isEnabled()), 'Unavailable ' + id);
    await el(id).click({ force: true }); // Frame clock is controlled.
  }
  async function run(seconds) {
    const s = await page.evaluate((n) => window.playFrames(n), seconds);
    assert.deepEqual(errors, []);
    return s;
  }

  async function opening() {
    // Compare every displayed frame, including all public observations,
    // through the last tick before the rivals give different orders.
    for (let t = 720; t <= 840; t += 15) {
      const state = await run(t === 720 ? 1 : 0.5);
      assert.equal(state.tick, t);
      const hud = await page.locator('body').innerText();
      if (!common.has(t)) common.set(t, { state, hud });
      else assert.deepEqual({ state, hud }, common.get(t), 'Early hint at tick ' + t);
      assert.equal(await el('report').innerText(), stay);
      if (t === 720 || t === 780) {
        for (const digit of t === 720 ? '123' : '456') await key(digit);
        await click(t === 720 ? 'site0' : 'site2');
        await key('.');
      }
    }
    await key('.');
    // Just after departure the moving group has not yet qualified for a
    // direction report, but the North label must already reflect its position.
    const leaving = await run(0.2);
    assert.equal(leaving.tick, 846);
    assert.equal(await el('report').innerText(), stay);
    assert.equal(await el('red0').innerText(), rival === 8 ? '5 nearby' : '5 red');
    const sight = await run(1.8);
    assert.equal(sight.tick, 900);
    assert(await el('report').isVisible());
    const report = await el('report').innerText();
    assert.equal(report, rival === 8 ? march : stay);
    const moving = report === march;
    if (moving) assert.equal(await el('red1').innerText(), '5 nearby');
    const group = sight.enemy.slice(1).filter(Boolean);
    assert.equal(group.length, 5);
    assert(group.every(([x, y]) => x === 1800 && y === (moving ? 1056 : 840)));
    await key('r');
    assert.deepEqual(await run(1), sight, 'Inspection advanced the clock');
    const cam = await page.evaluate(() => window.camera());
    assert.deepEqual([cam.x + cam.w / 2, cam.y + cam.h / 2], group[0], 'R missed the visible workers');
    return moving;
  }

  for (const opposite of [false, true]) {
    if (opposite) await click('again');
    const moving = await opening();
    const redirect = moving !== opposite;
    if (redirect) {
      await click('crew0');
      assert.equal(await el('crew0').getAttribute('aria-pressed'), 'true');
      await click('site1');
    }
    await key('Space');
    const settled = await run(2);
    assert.equal(settled.tick, 960);
    assert.equal(await el('red1').innerText(), moving ? '5 red' : '');
    assert.equal(await el('red0').innerText(), moving ? '' : '5 red');
    const arrived = await run(12);
    assert.equal(arrived.tick, 1320);
    await key('Space');
    await run(1);
    const site = redirect ? 1 : 0;
    assert.equal(arrived.sites[site].residents, 7);
    assert.deepEqual(
      arrived.workers.slice(3).map((p) => p.order),
      [4, 4, 4],
    );
    await click('fund' + site);
    await key('.');
    const paid = await run(2);
    assert.equal(paid.tick, 1380);
    assert(paid.sites[site].paid);
    await click('fund2');
    await key('Space');
    const end = await run(20);
    assert(end.sites[2].paid);
    assert.equal(end.result, opposite ? -1 : 1);
    assert.equal(end.tick, opposite ? 1860 : 1740);
    assert(await el('finish').isVisible());
    assert.match(await el('result').innerText(), opposite ? /red wins/i : /your colony wins/i);
    console.log('PASS', moving ? march : stay, redirect ? 'redirect' : 'hold', end.result, end.tick);
  }
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const common = new Map();
    for (const rival of [0, 8]) await check(browser, rival, common);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
