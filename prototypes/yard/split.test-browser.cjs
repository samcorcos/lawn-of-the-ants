'use strict';
// node split.test-browser.cjs [path/to/skirmish.html]
// No injected orders. Use the mouse and keyboard with only the frame clock frozen.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function check(browser, canvas) {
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
        const dt = Math.min(500, ms);
        ms -= dt;
        now += dt;
        for (const fn of pending.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  const file = resolve(process.argv[2] || resolve(__dirname, 'target/skirmish.html'));
  const url = pathToFileURL(file);
  url.searchParams.set('decision', '1');
  if (canvas) url.searchParams.set('canvas', '1');
  await page.goto(url.href);
  const advance = async (ms = 0) => {
    const s = await page.evaluate((t) => window.advance(t), ms);
    assert.deepEqual(errors, []);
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
    await button.click({ force: true }); // Frozen frames cannot satisfy stability polling.
    return advance();
  };
  const camera = () => page.evaluate(() => window.camera());
  async function screen(x, y) {
    const c = await camera();
    const r = await page.locator('#board').boundingBox();
    const point = [r.x + (x - c.x) * r.width / c.w, r.y + (y - c.y) * r.height / c.h];
    assert.equal(await page.evaluate(([u, v]) => document.elementFromPoint(u, v)?.id, point), 'board');
    return point;
  }
  async function selected(ids) {
    const active = await page.locator('#scroll .site.active').evaluateAll((buttons) =>
      buttons.map((el) => Number(el.id.slice(4))).sort((a, b) => a - b));
    assert.deepEqual(active, ids);
    assert.equal(await page.locator('#releaseCrew').isEnabled(), !!ids.length);
    assert.equal(await page.locator('#pickCrew').getAttribute('aria-pressed'), String(!!ids.length));
    assert.equal(await page.locator('#crewSize').isVisible(), ids.length === 1);
  }
  const initial = await key('h');
  assert.equal(initial[30], 540);
  const fly = 3, clover = 4, plum = 7;
  const crews = (s) => [fly, clover, plum].map((i) => s[45 + 16 * i]);
  assert.deepEqual(crews(initial), [3, 2, 0]);
  const retry = async () => {
    assert.deepEqual(await click('reset'), initial);
    await key('h');
    await selected([]);
  };
  const count = async (n, total) => {
    const display = page.locator('#crewCount');
    assert(await display.isVisible(), 'Missing count for single trail');
    assert.equal((await display.innerText()).trim(), n + ' / ' + total);
    assert.equal(await page.locator('#crewFewer').isEnabled(), n > 1);
    assert.equal(await page.locator('#crewMore').isEnabled(), n < total);
  };
  const flyPatch = 40 + 16 * fly;
  const redirect = async () => {
    const destination = await screen(initial[flyPatch], initial[flyPatch + 1]);
    await page.mouse.move(...destination);
    assert.match(await page.locator('#orderNote').innerText(), /Clover.*2→1.*Fly.*3→4/);
    assert.deepEqual(await advance(500), initial, 'Hover changed a paused world');
    await page.mouse.click(...destination);
    assert.deepEqual(await advance(1000), initial, 'Transfer executed during the pause');
    await selected([]);
    await key('Space');
    return advance(1500);
  };

  // Taking a single clover assignment must not steer the scout, move the
  // remaining crew, or queue a second transfer after the dispatch cooldown.
  await key('q');
  await selected([clover]);
  await count(2, 2);
  await key('[');
  await count(1, 2);
  await key('[');
  await count(1, 2);
  await key(']');
  await count(2, 2);
  await key(']');
  await count(2, 2);
  await key('[');
  const moved = await redirect();
  assert.deepEqual(crews(moved), [4, 1, 0]);
  assert.equal(moved[24], initial[24]);
  await selected([]);

  // Compare the complete world to a one-worker manual redirect, including
  // active deliveries, rival movement and vision.
  await retry();
  await key('Space');
  await click('minus' + clover);
  await advance(34);
  await click('plus' + fly);
  assert.deepEqual(await advance(1466), moved, 'Partial redirect diverged from manual orders');

  await retry();
  await click('pickCrew');
  await click('crewFewer');
  await count(1, 2);
  await click('crewMore');
  await count(2, 2);
  await click('crewFewer');
  assert.deepEqual(await redirect(), moved, 'Mouse and keyboard counts differ');

  // A box around one clover worker selects its trail. Splitting that
  // single-trail group must use the same count as a keyboard selection.
  await retry();
  await page.mouse.move(...await screen(570, 480));
  await page.mouse.down();
  await page.mouse.move(...await screen(640, 535), { steps: 5 });
  await page.mouse.up();
  await advance();
  await selected([clover]);
  await count(2, 2);
  await key('[');
  await count(1, 2);
  assert.deepEqual(await redirect(), moved, 'Box selection lost the partial count');

  // Cycling to the fly starts with its entire crew. Recall two of three.
  await retry();
  await key('q');
  await key('[');
  await key('q');
  await selected([fly]);
  await count(3, 3);
  await key('[');
  await count(2, 3);
  await key('x');
  await selected([]);
  assert.deepEqual(await advance(1000), initial);
  await key('Space');
  assert.deepEqual(crews(await advance(500)), [2, 2, 0]);
  const recalled = await advance(1000);
  assert.deepEqual(crews(recalled), [1, 2, 0]);
  assert.equal(recalled[24], initial[24] + 2);
  await selected([]);

  // An abandoned count must neither issue an order nor leak into a new
  // selection. Compare both cancellations to the uncommanded world.
  await retry();
  await key('Space');
  const idle = await advance(1500);
  await retry();
  await key('q');
  await key('[');
  await page.locator('#site' + plum).hover({ force: true });
  assert.match(await page.locator('#orderNote').innerText(), /Clover.*2→1.*Plum.*0→1/i);
  assert.deepEqual(await advance(500), initial);
  await selected([clover]);
  await key('Escape');
  await selected([]);
  await key('q');
  await count(2, 2);
  await key('Escape');
  assert.deepEqual(await advance(1000), initial, 'Escape unpaused the drill');
  await key('Space');
  assert.deepEqual(await advance(1500), idle);

  // Multi-trail orders remain whole. Brackets must not send workers,
  // change the selected trails or accidentally take over the scout.
  await retry();
  await key('q');
  await key('[');
  await key('Shift+q');
  await selected([fly, clover]);
  await key('[');
  await key(']');
  await key('[');
  await selected([fly, clover]);
  assert.deepEqual(await advance(1000), initial);
  await key('Space');
  assert.deepEqual(await advance(1500), idle);
  await selected([fly, clover]);
  await key('x');
  await selected([]);
  const all = await advance(2500);
  assert.deepEqual(crews(all), [0, 0, 0]);
  assert.equal(all[24], initial[24] + 5);
  const mode = await page.evaluate(() => window.tacticalMode());
  if (canvas) assert.equal(mode, 'canvas');
  console.log('PASS ·', mode, 'split trail, keyboard and button parity, recall, cancel and group isolation');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    await check(browser, false);
    await check(browser, true);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
