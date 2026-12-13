'use strict';
// node skirmish.test-browser.cjs [path/to/skirmish.html] with Playwright and Chromium.
// Only the frame clock is controlled. All orders come from the keyboard or mouse.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const file = resolve(process.argv[2] || resolve(__dirname, 'target/skirmish.html'));
const sites = Array.from({ length: 16 }, (_, i) => 40 + 16 * i);
const index = (r) => (r - 40) / 16;

function checkCrew(s) {
  assert.equal(s.length, 6848);
  let assigned = 0;
  const away = Array(16).fill(0);
  for (let id = 1; id < s[9]; id++) {
    const route = s[296 + 8 * id + 4];
    if (route >= 0) away[route]++;
  }
  for (const r of sites) {
    if (!s[r + 4]) assert(s.slice(r, r + 16).every((v) => v === 0), 'Unknown site exposed');
    assert.equal(s[r + 6], away[index(r)], 'Wrong number actually traveling');
    assigned += s[r + 5];
  }
  // An assigned worker can still be on the previous trip. Never count
  // travelers as extra adults or confuse them with the future crew target.
  const expedition = s[553] && s[553] !== 3 ? s[563] : 0;
  assert.equal(1 + s[24] + assigned + Number(!!s[12]) + expedition, s[9], 'Crew count drifted');
}

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  page.setDefaultTimeout(6000);
  await page.addInitScript(() => {
    const pending = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (ms) => {
      do {
        const step = Math.min(ms, 500);
        now += step;
        ms -= step;
        for (const fn of pending.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  const url = pathToFileURL(file);
  url.searchParams.set('yard', '8');
  await page.goto(url.href);
  assert.deepEqual(errors, []);
  assert(!(await page.locator('dialog[open]').count()), 'Skirmish opened with a briefing');
  const advance = async (ms = 0) => {
    const s = await page.evaluate((dt) => window.advance(dt), ms);
    assert.deepEqual(errors, []);
    checkCrew(s);
    return s;
  };
  const key = async (name) => {
    await page.keyboard.press(name);
    return advance();
  };
  const click = async (id) => {
    const button = page.locator('#' + id);
    assert(await button.isVisible(), id + ' hidden');
    assert(await button.isEnabled(), id + ' disabled');
    // Stability polling cannot run on a frozen frame clock.
    await button.click({ force: true });
    return advance();
  };
  const camera = () => page.evaluate(() => window.camera());
  const field = async (s, r, button = 'left') => {
    const cam = await camera();
    const rect = await page.locator('#board').boundingBox();
    const x = rect.x + ((s[r] - cam.x) * rect.width) / cam.w;
    const y = rect.y + ((s[r + 1] - cam.y) * rect.height) / cam.h;
    assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [x, y]), 'board');
    await page.mouse.click(x, y, { button });
    return advance();
  };
  const selected = async (name) => {
    assert.equal(await page.locator('#pickCrew').getAttribute('aria-pressed'), String(!!name));
    assert.equal(await page.locator('#releaseCrew').isEnabled(), !!name);
    if (name) assert.match(await page.locator('#orderNote').textContent(), name);
  };
  const initial = await advance(1500);
  assert.equal(initial[30], 0, 'Clock started before first order');
  const clover = sites.find((r) => initial[r + 4] && initial[r + 10] === 0);
  assert(clover, 'The opening clover is missing');

  // Yard 8. First a lone surface contact, then a break in vision and
  // finally the nest. Locating a report must never steer or reveal fog.
  const report = () => page.locator('#alert').textContent();
  await page.keyboard.down('d');
  const lone = await advance(7000);
  assert.equal(lone[31], -1);
  assert.match(await report(), /^1 red in sight/);
  await advance(3250);
  assert.match(await report(), /^Red last seen/);
  const sight = await advance(2500);
  await page.keyboard.up('d');
  assert(sight[31] >= 0);
  assert.match(await report(), /^Red nest · \d+ seen · \d+ heading out/);
  await key('Space');
  await key('h');
  const home = await camera();
  assert.deepEqual(await key('r'), sight);
  assert((await camera()).x > home.x + 900);
  assert.deepEqual(await click('reset'), initial);
  assert.equal(await report(), '');

  let previous = initial;
  for (const [direction, axis, sign] of [['w', 297, -1], ['a', 296, -1], ['s', 297, 1], ['d', 296, 1]]) {
    await page.keyboard.down(direction);
    const moved = await advance(500);
    await page.keyboard.up(direction);
    assert((moved[axis] - previous[axis]) * sign > 0, direction + ' did not steer');
    previous = moved;
  }
  await page.keyboard.down('ArrowRight');
  const panned = await advance(500);
  await page.keyboard.up('ArrowRight');
  assert((await camera()).x > panned[296] - 400);
  await key('f');
  assert(await page.locator('#follow').evaluate((b) => b.classList.contains('active')));
  const c = await camera();
  assert(Math.abs(c.x + c.w / 2 - panned[296]) < 100, 'F did not return to the scout');

  async function opening() {
    assert.deepEqual(await click('reset'), initial);
    await selected(null);
    await field(initial, clover);
    const s = await advance(5500);
    assert.equal(s[clover + 5], 2);
    assert.equal(s[clover + 6], 2);
    return s;
  }
  await click('reset');
  await field(initial, clover, 'right');
  const manual = await advance(500);
  assert.equal(manual[clover + 5], 1);
  assert.equal(manual[301], 0, 'Right-click also moved the scout');

  const outbound = await opening();
  assert.equal(outbound[308], index(clover));
  await field(outbound, 304); // Worker 1 is between the nest and clover.
  await selected(/clover/i);
  await key('Escape');
  await selected(null);
  assert((await advance(500))[30] > outbound[30], 'Escape paused instead of cancelling selection');
  await key('q');
  await selected(/clover/i);

  await opening(); // Reset must remove an armed selection.
  const cargo = await advance(2500);
  const fly = sites.find((r) => cargo[r + 4] && cargo[r + 10] === 2);
  assert(fly, 'Scout never discovered the fly');
  const expect = async (s, a, b) => {
    assert.deepEqual([s[clover + 5], s[fly + 5], s[24]], [a, b, s[9] - 1 - a - b]);
    for (const r of [clover, fly])
      assert.equal(Number(await page.locator('#num' + index(r)).textContent()), s[r + 5]);
  };
  const loads = cargo[307] + cargo[315];
  assert(cargo[307] && cargo[315], 'Both workers should be returning with sugar');
  await key('Space');
  await key('-');
  await key('-');
  await key('q');
  await selected(/clover/i);
  await field(cargo, fly);
  await selected(null);
  assert.deepEqual(await advance(3000), cargo, 'Transfer executed during pause');
  await key('Space');
  const first = await advance(400);
  await expect(first, 1, 1);
  const moved = await advance(500);
  await expect(moved, 0, 2);
  assert.equal(moved[clover + 6], 2, 'Workers abandoned a delivery');
  assert.equal(moved[307] + moved[315], loads, 'Cargo lost on reassignment');
  assert.equal(moved[301], 0, 'Transfer also issued a scout order');
  const delivered = await advance(2000);
  assert.equal(delivered[clover + 12], cargo[clover + 12] + loads);
  assert.equal(delivered[clover + 6], 0);

  await key('q');
  await selected(/fly/i);
  await click('site' + index(clover));
  await expect(await advance(1000), 2, 0);
  await key('q');
  await key('x');
  await expect(await advance(400), 1, 0);
  await expect(await advance(500), 0, 0);
  await selected(null);

  // Interrupting a partially executed plan must not undo completed pairs
  // or send the remaining workers after cancellation.
  await opening();
  await key('q');
  await click('site' + index(fly));
  await expect(await advance(400), 1, 1);
  await key('Escape');
  const cancelled = await advance(1500);
  assert.equal(cancelled[30], 222, 'Cancelling the plan also paused the game');
  await expect(cancelled, 1, 1);
  for (const [id, a, b] of [
    ['plus' + index(clover), 2, 1],
    ['minus' + index(fly), 1, 0],
  ]) {
    await opening();
    await key('q');
    await click('site' + index(fly));
    await expect(await advance(400), 1, 1);
    await click(id);
    await expect(await advance(1500), a, b);
  }
  assert.deepEqual(errors, []);
  console.log('PASS — scout steering, crew transfer, pause, deliveries, recall, cancellation and reset');
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
