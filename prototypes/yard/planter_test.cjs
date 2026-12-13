'use strict';
// node planter_test.cjs [path/to/yard.html] with Playwright and Chromium installed.
// The same sequence drives the embedded fifth mission from campaign/journey.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

// Scout blind offsets from home. Name a patch only after a worker has seen it.
// While the expedition marches, queue a work order for the new supply line.
const expansion = {
  0: [100, -500],
  1: '+clover',
  2: '+fly',
  3: '+fly',
  4: [1200, -560],
  5: '+fly',
  6: '+fly',
  11: [1160, 900],
  15: 'north',
  18: 'caterpillar',
  19: '+caterpillar',
  20: '+plum',
  31: '+caterpillar',
  43: '+plum',
  45: [0, -1000],
  47: '+plum',
  49: '+clover',
  53: 'fly',
  61: '+plum',
};

// Keep everyone at home, scout the outer edge and prioritize fruit after growth.
// Numbers identify known sites by distance from home, starting at one.
const consolidation = {
  0: [100, -950],
  1: '+clover',
  2: '+fly',
  3: '+fly',
  4: '+fly',
  5: '+fly',
  6: [1200, -800],
  7: '-clover',
  8: '+fly2',
  9: '-clover',
  10: '+fly2',
  12: '+fly2',
  13: [1200, 950],
  15: '+fly2',
  16: 'brood',
  18: '+fly2',
  20: '+fly2',
  23: '+caterpillar',
  24: [200, 950],
  26: '+caterpillar',
  27: '-fly2',
  28: '+caterpillar2',
  29: '+plum',
  30: '+plum',
  32: 'brood',
  40: '+caterpillar2',
  45: '+plum2',
  46: '+plum2',
  49: 'brood',
  51: 'plum2',
  57: '+plum3',
  59: '+plum3',
  61: '+plum3',
  62: '+plum3',
  69: '+plum4',
  71: '+plum4',
  73: '+plum4',
  77: '+plum5',
  82: '+plum5',
  85: '+plum5',
};

// Spend provisions on expansion but never send a worker for sugar.
const overreach = {
  0: [100, -500],
  2: '+fly',
  3: '+fly',
  4: [1200, -560],
  5: '+fly',
  6: '+fly',
  10: '+caterpillar',
  11: '+caterpillar',
  16: 'north',
};

function checkSight(s) {
  const visible = (x, y) => s[704 + Math.floor(y / 37.5) * 96 + Math.floor(x / 37.5)] === 2;
  const zero = (r, size) => s.slice(r, r + size).every((v) => v === 0);
  assert.equal(s.length, 6848);
  assert.equal(s[20], 5);
  assert.equal(s[552], 1);
  assert.equal(s[22], 0, 'Map seed exposed');
  for (const base of [576, 584]) {
    if (!s[base]) assert(zero(base, 8), 'Unseen planter exposed');
    else {
      assert.equal(!!s[base + 4], visible(s[base + 1], s[base + 2]));
      assert(s[base + 5] <= s[0]);
    }
  }
  if (!s[565]) assert.deepEqual(s.slice(566, 568), [-1, -1], 'Hidden expedition exposed');
  else assert(visible(s[566], s[567]), 'Expedition outside vision');
  if (!s[568]) assert.deepEqual(s.slice(569, 572), [-1, -1, -1], 'Unknown expedition history');
  else assert(s[571] <= s[0]);
  for (let r = 424; r < 552; r += 8) {
    if (!s[r + 6]) assert(zero(r, 8), 'Unseen rival worker exposed');
    else {
      assert(visible(s[r], s[r + 1]));
      assert.equal(s[r + 4], -1, 'Rival route exposed');
      assert.equal(s[r + 7], 0, 'Rival dispatch hub exposed');
    }
  }
  const patches = [];
  for (let i = 0; i < 16; i++) {
    const r = 40 + 16 * i;
    if (!s[r + 4]) assert(zero(r, 16), 'Unseen patch exposed');
    else
      patches.push({
        i,
        r,
        x: s[r],
        y: s[r + 1],
        stock: s[r + 2],
        kind: ['clover', 'plum', 'fly', 'caterpillar'][s[r + 10]],
      });
  }
  const x = s[553] === 3 ? s[555] : s[27];
  const y = s[553] === 3 ? s[556] : s[28];
  return patches.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
}

async function playPlanters(
  { start, advance, click, steer, camera, reload, control },
  orders = expansion,
) {
  let s = start;
  const lose = orders === overreach;
  assert.equal(s[0], 0);
  assert.deepEqual(
    checkSight(s).map((p) => p.kind),
    ['clover'],
  );
  assert.deepEqual(s.slice(576, 592), Array(16).fill(0));
  for (const id of ['found0', 'found1', 'look0', 'look1']) assert(await control(id).isDisabled());
  for (let i = 0; i < 2; ++i) {
    await click('zoomOut');
    s = await advance();
  }
  assert.equal((await camera()).w, 3600);
  const locate = async (id, x, y) => {
    await click(id);
    assert.deepEqual(await advance(), s, 'Inspection advanced the paused race');
    const c = await camera();
    assert.equal(c.x + c.w / 2, x, id + ' did not center horizontally');
    assert.equal(c.y + c.h / 2, y, id + ' did not center vertically');
  };
  const zoomBack = async () => {
    await click('zoomOut');
    await click('zoomOut');
    assert.equal((await camera()).w, 3600);
  };
  let queued = false,
    founded = false;
  for (let t = 0; !s[2] && t <= s[1]; ++t) {
    assert.equal(s[0], t);
    const sites = checkSight(s);
    const order = orders[t];
    if (Array.isArray(order)) {
      await steer(s[27] + order[0], s[28] + order[1]);
    } else if (order === 'brood') {
      await click('brood');
    } else if (order === 'north') {
      assert(s[582], 'Insufficient provisions or unknown planter');
      await click('found0');
    } else if (order) {
      const [, command, name, index] = order.match(/^([+-]?)([a-z]+)([0-9]?)$/);
      const matches = sites.filter((p) => p.kind === name);
      const site =
        orders === consolidation ? matches[(Number(index) || 1) - 1] : matches.find((p) => p.stock);
      assert(site, order + ' unavailable at ' + t);
      if (command === '+' && s[553] === 2 && !lose && !queued) {
        await click('pause');
        await locate('look0', s[577], s[578]);
        await locate('look1', s[585], s[586]);
        await locate('daughter', s[555], s[556]);
        await click('plus' + site.i);
        assert.deepEqual(await advance(), s, 'Command executed during pause');
        if (reload) await reload(s);
        else await click('pause');
        await zoomBack();
        const after = await advance();
        assert(after[site.r + 5] > s[site.r + 5], 'Paused assignment lost');
        queued = true;
        s = after;
        continue;
      }
      if (command === '+') await click('plus' + site.i);
      else if (command === '-') await click('minus' + site.i);
      else if (index) await click('send' + site.i);
      else await steer(site.x, site.y);
    } else if (s[17] && s[553] === 3) await click('brood');
    if (s[553] === 3 && !founded) {
      assert.equal(s[579], 1, 'Planter not claimed');
      assert(s[557] > 0 && s[557] <= s[0]);
      assert(await control('found1').isDisabled(), 'Second daughter available');
      await click('pause');
      await locate('daughter', s[577], s[578]);
      await zoomBack();
      await click('pause');
      founded = true;
    }
    s = await advance();
  }
  checkSight(s);
  if (orders === consolidation) {
    assert(!founded && !s[553] && !s[558] && !s[559], 'Unexpected expansion');
  } else assert(founded, 'Expedition did not establish a daughter nest');
  if (lose) {
    assert.equal(s[2], 3, 'Unfed home survived');
    assert.equal(s[3], 0);
  } else {
    if (founded) assert(queued, 'Missing mid-expedition pause');
    assert.equal(s[2], 1, 'Planter race lost');
    if (founded) assert(s[558] > 0, 'No daughter deliveries');
    assert(s[3] >= s[5] && s[4] >= s[6] && s[7] >= s[8]);
  }
  console.log(
    'Planters',
    s[0].toFixed(2) + 's',
    'founded',
    s[557].toFixed(2) + 's',
    'daughter food',
    s[558],
    lose ? 'starved' : founded ? 'won' : 'won at home',
  );
  return s;
}

module.exports = { playPlanters };

async function standalone(browser, file, orders) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    let now = 0,
      callbacks = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => callbacks.push(fn);
    window.advance = () => {
      for (let i = 0; i < 2 && !window.state()[2]; ++i) {
        now += 500;
        const pending = callbacks;
        callbacks = [];
        for (const fn of pending) fn(now);
      }
      return Array.from(window.state());
    };
  });
  const control = (id) => page.locator('#' + id);
  const click = async (id) => {
    assert(await control(id).isEnabled(), id + ' disabled');
    await control(id).click({ force: true });
  };
  const advance = async () => {
    const state = await page.evaluate(() => window.advance());
    assert.deepEqual(errors, []);
    return state;
  };
  const camera = () => page.evaluate(() => window.camera());
  const steer = async (x, y) => {
    const c = await camera();
    const board = control('board');
    const box = await board.boundingBox();
    await board.click({
      force: true,
      position: {
        x: (box.width * (x - c.x)) / c.w,
        y: (box.height * (y - c.y)) / c.h,
      },
    });
  };
  try {
    const url = pathToFileURL(file);
    url.search = orders !== expansion ? '?planter=7' : '?planter';
    await page.goto(url.href);
    await click('begin');
    const start = await advance();
    await playPlanters({ start, advance, click, steer, camera, control }, orders);
    assert(await control('dialog').isVisible());
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

if (require.main === module) {
  (async () => {
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROMIUM_PATH,
    });
    const file = process.argv[2] || resolve(__dirname, 'target/yard.html');
    try {
      await standalone(browser, file, expansion);
      await standalone(browser, file, overreach);
      await standalone(browser, file, consolidation);
    } finally {
      await browser.close();
    }
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
