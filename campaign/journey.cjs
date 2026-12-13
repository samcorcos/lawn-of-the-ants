'use strict';
// node journey.cjs [path/to/lawn.html] with Playwright and Chromium installed.
// A fresh browser. No game hooks, storage edits, or simulation shortcuts. We drive
// frame time in the game iframe and issue normal pointer and keyboard commands.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
// For a separate yard checkout, set YARD_DIR to the same folder as build.py --yard.
const yard = process.env.YARD_DIR || resolve(__dirname, '../prototypes/yard');
const { playPlanters } = require(resolve(yard, 'planter_test.cjs'));
const file = process.argv[2] || resolve(__dirname, 'target/lawn.html');

// Elapsed second -> site key, +/- worker on that site, or B for brood.
// First light: clover in bloom. The rush: contest the plum, then deny protein.
// Nightfall: contest both insects, return to the plum when the second crop opens.
const plans = [
  { 0: 1, 5: 3, 6: '+1', 7: '+1', 16: 'B', 17: '+1', 18: '+1' },
  { 0: 2, 5: 3, 6: '+2', 7: '+2', 9: 4, 19: 'B', 21: 1, 30: '+1', 36: 'B' },
  {
    0: 3,
    4: 2,
    5: '+3',
    6: '+3',
    7: '+3',
    9: 1,
    10: 'B',
    14: 4,
    15: '+1',
    17: '+1',
    23: 'B',
    24: 1,
    25: '-4',
    30: 1,
    59: '+3',
    60: 3,
    61: '+4',
    64: 'B',
    67: '-4',
    74: '+2',
    75: '+2',
    77: '+2',
    78: 2,
  },
];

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
    sites.push({
      i,
      x: s[r],
      y: s[r + 1],
      kind: ['clover', 'plum', 'fly', 'caterpillar'][s[r + 10]],
    });
  }
  return sites.sort(
    (a, b) => Math.hypot(a.x - s[27], a.y - s[28]) - Math.hypot(b.x - s[27], b.y - s[28]),
  );
}

async function journey(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    if (window === window.top) return;
    let now = 0;
    let callbacks = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => callbacks.push(fn);
    window.advance = (seconds) => {
      // The host may remove the iframe synchronously at the end of the race.
      const snapshot = window.state;
      for (let i = 0; i < seconds * 2 && !snapshot()[2]; i++) {
        now += 500;
        const pending = callbacks;
        callbacks = [];
        for (const fn of pending) fn(now);
      }
      return Array.from(snapshot());
    };
  });
  let frame;
  const click = async (id, scope = frame) => {
    const button = scope.locator('#' + id);
    await button.waitFor({ state: 'visible' });
    assert(await button.isEnabled(), id + ' disabled');
    // Stability polling waits for animation frames, which this test controls.
    await button.click({ force: scope === frame });
  };
  const advance = async (seconds = 1) => {
    const state = await page.evaluate(
      (dt) => document.getElementById('play').contentWindow.advance(dt),
      seconds,
    );
    assert.deepEqual(errors, []);
    return state;
  };
  const status = async (n) => {
    const label = page.locator('#status');
    await label.waitFor({ state: 'visible' });
    assert.match(await label.innerText(), new RegExp(n + ' of 5', 'i'));
    const locked = await page
      .locator('#chapters button')
      .evaluateAll((items) => items.map((b) => b.disabled));
    assert.deepEqual(
      locked,
      [0, 1, 2, 3, 4].map((i) => i > n),
      'Wrong missions unlocked',
    );
  };
  const colony = 'Oak & Thistle';
  const launch = async (level) => {
    assert.equal(await page.locator('#name').inputValue(), colony);
    await click('launch', page);
    await page.waitForFunction(
      (l) => document.getElementById('play')?.contentWindow?.state?.()[20] === l,
      level,
      { polling: 40 },
    );
    // Reacquire after each mount. Repeated frameLocator lookups serialize the
    // multi-megabyte srcdoc in some Playwright versions.
    frame = await (await page.locator('#play').elementHandle()).contentFrame();
    await frame.locator('#board').waitFor({ state: 'visible' });
    const state = await advance();
    assert.equal(state[20], level);
    assert.equal(state.length, level >= 4 ? 6848 : 720);
    assert(!(await frame.locator('#dialog').isVisible()), 'Duplicate briefing');
    return state;
  };
  const camera = () => page.evaluate(() => document.getElementById('play').contentWindow.camera());
  async function reload(state) {
    const level = state[20];
    const view = level >= 4 ? await camera() : null;
    const rows = () => frame.locator('.row .site').allTextContents();
    const labels = view && (await rows());
    await page.reload();
    await status(level - 1);
    const restored = await launch(level);
    assert.deepEqual(restored, state, 'Saved mission changed during replay');
    assert.match(await frame.locator('#pause').innerText(), /resume/i);
    assert.deepEqual(await advance(2), state, 'Clock running during restore');
    if (view) {
      assert.deepEqual(await camera(), view, 'Restored camera changed');
      assert.deepEqual(await rows(), labels, 'Food names or order changed');
    }
    await click('pause');
    console.log('Restored mission', level, 'at', state[0] + 's');
  }
  async function grass(level, start) {
    assert.deepEqual(start.slice(20, 23), [level, level > 1 ? 1 : 0, 4 + 5 * (level - 1)]);
    let time = 0;
    for (const [t, action] of Object.entries(plans[level - 1])) {
      const s = await advance(Number(t) - time);
      time = Number(t);
      assert.equal(s[0], time, 'Grass clock lost an order');
      if (level === 2 && time === 30) await reload(s);
      if (action === 'B') await click('brood');
      else if (typeof action === 'number') await page.keyboard.press(String(action));
      else await click((action[0] === '+' ? 'plus' : 'minus') + (Number(action[1]) - 1));
    }
    const end = await advance(start[1] - time);
    assert.equal(end[362], 4, 'The other colony should lose');
    if (level === 3) assert.equal(end[0], end[1], 'Nightfall stopped before dusk');
    return end;
  }
  async function steer(x, y) {
    const c = await camera();
    const board = frame.locator('#board');
    const box = await board.boundingBox();
    const px = (box.width * (x - c.x)) / c.w;
    const py = (box.height * (y - c.y)) / c.h;
    assert(px > 0 && py > 0 && px < box.width && py < box.height, 'Outside yard view');
    await board.click({ force: true, position: { x: px, y: py } });
  }
  async function backyard(start) {
    assert.deepEqual(
      observed(start).map((p) => p.kind),
      ['clover'],
    );
    assert.deepEqual(start.slice(31, 34), [-1, -1, 0]);
    let s = start;
    for (let i = 0; i < 2; i++) {
      await click('zoomOut');
      s = await advance();
    }
    let contact = false;
    for (let second = 0; !s[2] && second <= s[1]; second++) {
      assert.equal(s[0], second, 'Backyard clock lost an order');
      if (second === 48) await reload(s);
      if (s[33]) contact = true;
      const sites = observed(s);
      const action = scoutFirst[second];
      if (Array.isArray(action)) {
        await steer(s[27] + action[0], s[28] + action[1]);
      } else if (action) {
        const name = action.replace(/^[+-]/, '');
        const site = sites.find((p) => p.kind === name);
        assert(site, name + ' unseen at ' + second + 's');
        if (action[0] === '+') await click('plus' + site.i);
        else if (action[0] === '-') await click('minus' + site.i);
        else await steer(site.x, site.y);
      } else if (s[17] && s[7] < s[8]) {
        await page.keyboard.press('b');
      }
      s = await advance();
    }
    assert(contact, 'No rival encounter');
    assert(s[29] > start[29] && s[29] < 1);
    return s;
  }
  await page.goto(pathToFileURL(file).href);
  await status(0);
  await page.locator('#name').fill(colony);
  for (let level = 1; level <= 5; level++) {
    const start = await launch(level);
    assert.equal(start[0], 0, 'Race began before first order');
    const end =
      level <= 3
        ? await grass(level, start)
        : level === 4
          ? await backyard(start)
          : await playPlanters({
              start,
              advance,
              click,
              steer,
              camera,
              reload,
              control: (id) => frame.locator('#' + id),
            });
    assert.equal(end[2], 1, 'Lost mission ' + level);
    assert(end[3] >= end[5] && end[4] >= end[6] && end[7] >= end[8]);
    console.log(
      'Mission',
      level,
      end[0].toFixed(2) + 's',
      'sugar/protein/broods',
      [end[3], end[4], end[7]].join('/'),
    );
    const result = page.locator('#result');
    // The host opens the result synchronously. Software WebGL may still
    // be draining many queued draws after advancing through dusk in one call.
    assert(await page.evaluate(() => document.getElementById('result').open), 'Missing result on the final tick');
    await result.waitFor({ state: 'visible', timeout: 15000 });
    assert.match(
      await result.innerText(),
      new RegExp(level + ' of 5', 'i'),
      'Win missing from progress',
    );
    if (level < 5) {
      await click('next', page);
      await status(level);
    } else {
      const text = await result.innerText();
      assert.match(text, /two nests thriving/i);
      assert.match(text, /daughter nest founded/i);
      assert.match(text, /5 of 5/i);
      assert.match(text, /garden/i);
      assert.doesNotMatch(text, /game (won|complete)|campaign (won|complete)|you won the game/i);
      assert(!(await page.locator('#next').isVisible()), 'A non-playable stage is offered');
      await click('return', page);
      if (await page.locator('#book').isVisible()) await click('back', page);
    }
  }
  await status(5);
  await page.reload();
  await status(5);
  await click('journal', page);
  assert.equal(await page.locator('#bookName').innerText(), colony);
  const entries = await page.locator('#records p').allTextContents();
  assert.equal(entries.length, 5);
  for (const entry of entries) assert.match(entry, /first win/i);
  assert.match(entries[4], /daughter nest founded/i);
  assert.deepEqual(errors, []);
  console.log('PASS — five wins, three mid-race reloads and a saved daughter nest milestone');
  return page;
}

module.exports = journey;
if (require.main === module)
  (async () => {
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROMIUM_PATH,
    });
    try {
      await journey(browser);
    } finally {
      await browser.close();
    }
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
