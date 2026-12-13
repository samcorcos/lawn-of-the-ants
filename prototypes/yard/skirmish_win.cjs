'use strict';
// node skirmish_win.cjs [path/to/skirmish.html] with Playwright Chromium installed.
// Exercise the shipped opening, scout, trail orders, expansion, brood and win screen.
// Only advance the animation clock. Never write the simulation or invoke its orders.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

// Blind waypoints for the opening yard. After discovery use the nearest known
// source with stock, switching the search origin to the daughter when founded.
const plan = {
  0: [700, 700],
  1: '+clover',
  2: '+fly',
  3: '+fly',
  4: [1800, 640],
  5: '+fly',
  6: '+fly',
  11: [1760, 2100],
  15: 'north',
  18: 'caterpillar',
  19: '+caterpillar',
  20: '+plum',
  31: '+caterpillar',
  43: '+plum',
  45: [600, 200],
  47: '+plum',
  49: '+clover',
  53: 'fly',
  56: [2450, 1700],
  61: '+plum',
};

function patch(s, kind) {
  const home = s[553] === 3 ? 555 : 27;
  let nearest,
    best = Infinity;
  for (let i = 0; i < 16; i++) {
    const r = 40 + i * 16;
    if (!s[r + 4] || !s[r + 2] || ['clover', 'plum', 'fly', 'caterpillar'][s[r + 10]] !== kind)
      continue;
    const distance = Math.hypot(s[home] - s[r], s[home + 1] - s[r + 1]);
    if (distance < best) {
      best = distance;
      nearest = i;
    }
  }
  assert.notEqual(nearest, undefined, 'No known ' + kind + ' at ' + s[0]);
  return nearest;
}

async function race(browser, { canvas = false, snapshot, capture } = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    let now = 0;
    const pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.renderFrame = (ms) => {
      now += ms;
      for (const fn of pending.splice(0)) fn(now);
    };
  });
  const control = (id) => page.locator('#' + id);
  const click = async (id) => {
    assert(await control(id).isVisible(), id + ' hidden');
    assert(await control(id).isEnabled(), id + ' disabled');
    // No real animation frames are available for Playwright's stability wait.
    await control(id).click({ force: true });
  };
  const advance = () =>
    page.evaluate(() => {
      window.renderFrame(500);
      window.renderFrame(500);
      return Array.from(window.state());
    });
  const paint = () => page.evaluate(() => window.renderFrame(0));
  const wide = async () => {
    for (let step = 0; step < 4 && (await control('zoomOut').isEnabled()); ++step) {
      await click('zoomOut');
      await paint();
    }
    assert.equal(await page.evaluate(() => window.camera().w), 3600);
  };
  const point = async (id, [x, y]) => {
    const box = await control(id).boundingBox();
    await control(id).click({
      force: true,
      position: { x: (box.width * x) / 3600, y: (box.height * y) / 2400 },
    });
  };
  const shot = async (name) => {
    await page.mouse.move(0, 0);
    if (capture) return capture(page, name);
    await page.screenshot({ path: resolve(__dirname, 'target/skirmish-' + name + '.png') });
  };
  const inspect = async (name, position, close) => {
    await click('daughter');
    await paint();
    if (close) {
      for (let i = 0; i < 2; i++) {
        await click('zoomIn');
        await paint();
      }
    }
    await point('mini', position);
    await paint();
    await shot(name);
    await wide();
  };
  const file = process.argv[2] || resolve(__dirname, 'target/skirmish.html');
  const url = pathToFileURL(file);
  url.searchParams.set('yard', '8');
  if (canvas) url.searchParams.set('canvas', '1');
  await page.goto(url.href);
  assert(await control('dialog').isHidden(), 'Skirmish should open directly on the yard');
  await wide();
  let s = await advance();
  assert.equal(s[0], 0, 'The rival started before the first order');
  assert.equal(s[552], 1);
  let contested = false;
  for (let t = 0; !s[2] && t <= s[1]; t++) {
    assert.equal(s[0], t);
    snapshot?.(s);
    for (let r = 40; r < 296; r += 16) {
      if (s[r + 11] && s[r + 13] && s[r + 6]) contested = true;
    }
    if (t === 18) {
      await click('zoomIn');
      await click('zoomIn');
      await click('site' + patch(s, 'caterpillar'));
      await paint();
      await shot('contest');
      await wide();
    }
    if (t === 56) await inspect('daughter', [1810, 890], true);
    if (t === 89) await inspect('race', [1790, 545], false);
    if (t === 92) await inspect('rivals', [1850, 365], true);
    const order = plan[t];
    if (Array.isArray(order)) await point('board', order);
    else if (order === 'north') await click('found0');
    else if (order?.startsWith('+')) await click('plus' + patch(s, order.slice(1)));
    else if (order) await click('send' + patch(s, order));
    else if (s[17] && s[553] === 3) await click('brood');
    s = await advance();
  }
  snapshot?.(s);
  assert(contested, 'No rival sighted on an active trail');
  assert.equal(s[553], 3, 'No daughter nest');
  assert(s[558] > 0, 'No food delivered to the daughter');
  assert.equal(s[2], 1, 'Skirmish lost');
  assert(s[3] >= s[5] && s[4] >= s[6] && s[7] >= s[8]);
  assert(await control('dialog').isVisible(), 'Missing win screen');
  await shot('win');
  assert.deepEqual(errors, []);
  await page.close();
  console.log('Skirmish won', {
    tick: s[30],
    sugar: s[3],
    protein: s[4],
    broods: s[7],
    daughter: s[558],
  });
}

module.exports = { race, plan, patch };

if (require.main === module)
  (async () => {
    const browser = await chromium.launch();
    try {
      await race(browser);
    } finally {
      await browser.close();
    }
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
