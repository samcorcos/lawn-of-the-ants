'use strict';
// node scout-browser.cjs path/to/supply-run.html path/to/second-wave.html
// The scout is located exclusively through ordinary controls and surface contacts.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

async function check(browser, path, direction, site) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    const frames = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frames.push(fn);
    window.playFrames = (ms) => {
      do {
        const dt = Math.min(500, ms);
        now += dt;
        ms -= dt;
        for (const fn of frames.splice(0)) fn(now);
      } while (ms > 0);
      return window.state();
    };
  });
  await page.goto(pathToFileURL(resolve(path)).href);
  await page.waitForFunction(() => typeof window.state === 'function', null, { polling: 30 });
  async function frame(ms = 0) {
    const s = await page.evaluate((n) => window.playFrames(n), ms);
    assert.deepEqual(errors, []);
    return s;
  }
  async function key(k) {
    await page.keyboard.press(k);
    return frame();
  }
  async function button(id) {
    const button = page.locator('#' + id);
    assert(await button.isEnabled(), id);
    await button.click({ force: true });
    return frame();
  }
  const camera = () => page.evaluate(() => window.camera());
  const report = async () => {
    assert(await page.locator('#report').isVisible());
    return page.locator('#report').innerText();
  };
  async function ground(x, y) {
    const c = await camera();
    const b = await page.locator('#board').boundingBox();
    const u = b.x + ((x - c.x) * b.width) / c.w;
    const v = b.y + ((y - c.y) * b.height) / c.h;
    assert.equal(await page.evaluate(([a, b]) => document.elementFromPoint(a, b).id, [u, v]), 'board');
    await page.mouse.click(u, v);
    await frame();
  }
  async function inspect(s) {
    assert.deepEqual(await key('r'), s, 'Inspecting contact issued an order');
    const c = await camera();
    assert.deepEqual([c.x + c.w / 2, c.y + c.h / 2], s.enemy[0], 'R missed the live scout');
  }

  const start = await frame();
  assert.equal(start.tick, 0);
  assert(start.sites.every((p) => !p));
  assert(await page.locator('#report').isHidden());
  await key('m');
  await ground(1800, 1200);
  await key('Space');
  await frame(1000);
  await button('plus' + start.patches.findIndex((p) => p?.kind === 0));
  const fields = await frame(4000);
  const protein = fields.patches.findIndex((p) => p?.kind >= 2 && p.stock);
  assert(protein >= 0);
  await button('plus' + protein);
  await frame(2000);
  await button('plus' + protein);
  await button('food' + protein);

  const before = await frame(1900);
  assert.equal(before.tick, 267);
  assert(!before.enemy.some(Boolean));
  assert(await page.locator('#report').isHidden());
  const first = await frame(34);
  assert.equal(first.tick, 268);
  assert(first.enemy[0] && !first.enemy.slice(1).some(Boolean));
  const contact = await report();
  await inspect(first);
  const tooEarly = await frame(267);
  assert.equal(tooEarly.tick, 276);
  assert(Math.abs(tooEarly.enemy[0][1] - first.enemy[0][1]) < 45);
  assert.equal(await report(), contact);
  const enough = await frame(34);
  assert.equal(enough.tick, 277);
  assert(Math.abs(enough.enemy[0][1] - first.enemy[0][1]) >= 45);
  const heading = await report();
  const later = await frame(765);
  assert.equal(later.tick, 300);
  assert(later.enemy[0] && !later.enemy.slice(1).some(Boolean));
  const movement = await report();
  const dy = later.enemy[0][1] - first.enemy[0][1];
  assert(Math.abs(dy) >= 45);
  assert.equal(dy > 0 ? 'south' : 'north', direction);
  await inspect(later);
  // Search beyond the last approach, without looking up a hidden shelter.
  const i = site === 'South' ? 2 : 0;
  assert.equal(later.sites[i], null);
  await key('m');
  await ground(first.enemy[0][0], first.enemy[0][1] - Math.sign(dy) * 220);
  await key('f');
  const party = await frame(6500);
  assert.equal(party.tick, 495);
  const shelter = party.sites[i];
  assert(shelter?.visible);
  const near = party.enemy.slice(1).filter((p) => p && Math.hypot(p[0] - shelter.x, p[1] - shelter.y) <= 145);
  assert.equal(near.length, 2);
  const strength = await report();
  await page.close();
  console.log(site, first.tick, contact, later.tick, movement, party.tick, strength);
  assert.equal(contact, 'Red scout · R');
  assert.equal(movement, 'Red scout moving ' + direction + ' · R');
  assert.equal(heading, movement);
  assert.equal(strength, '2 workers near ' + site + ' · R');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const results = await Promise.allSettled([
      check(browser, process.argv[2] || resolve(__dirname, 'target/supply-run.html'), 'north', 'South'),
      check(browser, process.argv[3] || resolve(__dirname, 'target/second-wave.html'), 'south', 'North'),
    ]);
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    console.log('PASS · R locates a live scout and backtracking discovers the worker party on both fields');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
