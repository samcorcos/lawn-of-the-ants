'use strict';
// After building the game, run node campaign.cjs [path/to/yard.html] with Playwright.
// Set CLOVER_FIRST=1 to start by recruiting at the clover as the guide suggests.
// Only the browser frame clock is mocked. All orders go through the public controls.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = process.argv[2] || resolve(__dirname, 'target/yard.html');

// Elapsed second -> order. Explore using offsets from home, then delegate and
// raid the fruit personally. The plan uses only names of food already seen.
// Raise brood at the first opportunity between orders.
const scoutFirst = {
  0: [100, -500],
  2: '+fly',
  3: '+fly',
  4: [350, 550],
  5: '+clover',
  6: '+fly',
  8: '+fly',
  11: [1250, 500],
  14: '+caterpillar',
  16: '+plum',
  17: 'plum',
  19: '-plum',
  20: '+caterpillar',
  22: '+caterpillar',
  27: 'plum',
  29: '+clover',
  31: '+plum',
  32: '+plum',
  33: '+plum',
  42: 'plum',
  57: 'plum',
};
const orders =
  process.env.CLOVER_FIRST === '1'
    ? {
        0: 'clover',
        ...Object.fromEntries(Object.entries(scoutFirst).map(([t, a]) => [Number(t) + 4, a])),
      }
    : scoutFirst;
function observed(s) {
  const sites = [];
  for (let i = 0; i < 16; ++i) {
    const r = 40 + i * 16;
    if (!s[r + 4]) {
      assert(
        s.slice(r, r + 16).every((v) => v === 0),
        'Unknown food leaked through fog',
      );
      continue;
    }
    sites.push({ i, x: s[r], y: s[r + 1], kind: ['clover', 'plum', 'fly', 'caterpillar'][s[r + 10]] });
  }
  return sites.sort(
    (a, b) => Math.hypot(a.x - s[27], a.y - s[28]) - Math.hypot(b.x - s[27], b.y - s[28]),
  );
}

async function replay(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  page.setDefaultTimeout(3000);
  await page.addInitScript(() => {
    let now = 0,
      frame = [];
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => frame.push(callback);
    window.advance = () => {
      for (let i = 0; i < 4; ++i) {
        now += 250;
        const pending = frame;
        frame = [];
        for (const fn of pending) fn(now);
      }
      return Array.from(window.state());
    };
  });
  await page.goto(pathToFileURL(file).href);
  async function click(selector) {
    const button = page.locator(selector);
    assert(await button.isEnabled(), selector + ' disabled');
    // Stability polling relies on real animation frames. The test owns the clock.
    await button.click({ force: true });
  }
  async function steer(x, y) {
    const c = await page.evaluate(() => window.camera());
    const box = await page.locator('#board').boundingBox();
    const px = box.x + (box.width * (x - c.x)) / c.w,
      py = box.y + (box.height * (y - c.y)) / c.h;
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [px, py]);
    assert.equal(hit, 'board', 'Map click obstructed');
    await page.mouse.click(px, py);
  }
  const advance = () => page.evaluate(() => window.advance());
  await click('#begin');
  for (let i = 0; i < 2; ++i) {
    await click('#zoomOut');
    await advance();
  }
  let s = await advance();
  assert.equal(s[0], 0, 'Race started before first order');
  assert.deepEqual(
    observed(s).map((p) => p.kind),
    ['clover'],
  );
  assert.deepEqual(s.slice(31, 34), [-1, -1, 0]);
  assert.equal(s.length, 6848);
  let contact = false,
    commands = 0;
  const initial = s[29];
  for (let second = 0; second <= s[1] && !s[2]; ++second) {
    assert.equal(s[0], second);
    assert.deepEqual(errors, []);
    const sites = observed(s);
    if (s[33]) contact = true;
    const action = orders[second];
    if (Array.isArray(action)) {
      await steer(s[27] + action[0], s[28] + action[1]);
    } else if (action) {
      const name = action.replace(/^[+-]/, '');
      const site = sites.find((p) => p.kind === name);
      assert(site, name + ' not yet scouted at ' + second + 's');
      if (action[0] === '+') await click('#plus' + site.i);
      else if (action[0] === '-') await click('#minus' + site.i);
      else await steer(site.x, site.y);
    } else if (s[17] && s[7] < s[8]) {
      await page.keyboard.press('b');
    } else {
      s = await advance();
      continue;
    }
    ++commands;
    s = await advance();
  }
  console.log(
    s[0].toFixed(2) + 's',
    commands + ' orders',
    s[3] + ' sugar',
    s[4] + ' protein',
    s[7] + ' broods',
    observed(s).length + ' sites',
    Math.round(s[29] * 100) + '% explored',
  );
  assert.deepEqual(errors, []);
  assert.equal(s[2], 1, 'Home colony failed to win');
  assert(s[3] >= s[5] && s[4] >= s[6] && s[7] >= s[8]);
  assert(contact, 'No rival encounter');
  assert(s[29] > initial && s[29] < 1);
  assert(await page.locator('#dialog').isVisible());
  console.log('PASS — won the backyard race after encountering rival ants.');
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  try {
    await replay(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
