'use strict';
// Run after building target/yard.html with Playwright available via NODE_PATH.
// Optional: YARD_HTML, QA_OUT, CHROMIUM_PATH, WIDTH=1280|1600, CHECK_SPEED=1.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = resolve(process.env.YARD_HTML || process.argv[2] || resolve(__dirname, 'target/yard.html'));
const out = resolve(process.env.QA_OUT || resolve(__dirname, 'target/qa'));
const speed = Number(process.env.CHECK_SPEED || 3);
const sites = Array.from({ length: 16 }, (_, i) => 40 + 16 * i);
const known = (s) => sites.filter((r) => s[r + 4] === 1);
const cell = (s, x, y) => s[704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5)];
const summarize = (s) =>
  JSON.stringify({
    time: +s[0].toFixed(2),
    food: [s[3], s[4]],
    scout: [s[296], s[297]],
    known: known(s).length,
    explored: s[29],
    rival: [s[31], s[32], s[33]],
    end: s[2],
  });

function validate(s) {
  assert.equal(s.length, 6848);
  assert(s.every(Number.isFinite), 'Nonfinite snapshot');
  assert.deepEqual(s.slice(20, 23), [4, 0, 0], 'Wrong level/seat or exposed seed');
  assert.deepEqual(s.slice(27, 29), [600, 1200]);
  assert.equal(cell(s, 600, 1200), 2);
  assert.equal(cell(s, s[296], s[297]), 2);
  assert(
    s.slice(552, 704).every((x) => x === 0),
    'Reserved state not empty',
  );
  let charted = 0;
  for (let i = 704; i < s.length; ++i) {
    assert(s[i] === 0 || s[i] === 1 || s[i] === 2, 'Invalid fog state');
    if (s[i]) ++charted;
  }
  assert(Math.abs(charted / 6144 - s[29]) < 1e-6, 'Exploration fraction disagrees with fog');
  for (const r of sites) {
    if (!s[r + 4]) {
      assert(
        s.slice(r, r + 16).every((x) => x === 0),
        'Unknown site leaked data',
      );
    } else {
      assert.equal(
        s[r + 11],
        Number(cell(s, s[r], s[r + 1]) === 2),
        'Site visibility disagrees with fog',
      );
      assert(s[r + 9] <= s[0] + 0.04, 'Future observation timestamp');
      assert(s[r + 13] >= 0 && s[r + 13] <= s[33], 'Site reveals more rivals than are visible');
    }
  }
  let visible = 0;
  for (let r = 424; r < 552; r += 8) {
    if (!s[r + 6]) {
      assert(
        s.slice(r, r + 8).every((x) => x === 0),
        'Invisible rival leaked data',
      );
    } else {
      ++visible;
      assert.equal(cell(s, s[r], s[r + 1]), 2, 'Enemy ant through fog');
      assert.equal(s[r + 4], -1, 'Rival route leaked');
    }
  }
  assert.equal(visible, s[33]);
}

async function test(browser, viewport) {
  const p = await browser.newPage({ viewport });
  const log = (...args) => console.log(viewport.width, ...args);
  const errors = [];
  const snap = (name) =>
    p.screenshot({ path: resolve(out, 'yard-' + viewport.width + '-' + name + '.png') });
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => errors.push(e.stack));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('requestfailed', (r) => errors.push(r.url().slice(0, 140) + ' ' + r.failure().errorText));
  if (speed !== 1)
    await p.addInitScript((factor) => {
      const base = performance.now(),
        now = performance.now.bind(performance),
        raf = requestAnimationFrame.bind(window);
      const scale = (t) => base + (t - base) * factor;
      performance.now = () => scale(now());
      window.requestAnimationFrame = (fn) => raf((t) => fn(scale(t)));
    }, speed);
  const get = async () => {
    assert.deepEqual(errors, []);
    const s = await p.evaluate(() => Array.from(window.state()));
    validate(s);
    return s;
  };
  const camera = () => p.evaluate(() => window.camera());
  const button = (id) => p.locator('#' + id).click();
  async function until(pred, timeout = 12000) {
    const end = Date.now() + timeout;
    do {
      const s = await get();
      if (pred(s)) return s;
      await p.waitForTimeout(70);
    } while (Date.now() < end);
    throw Error('Timed out ' + pred + ' ' + summarize(await get()));
  }
  const at = async (id, x, y) => {
    const b = await p.locator('#' + id).boundingBox();
    assert(b && b.width && b.height, 'Missing ' + id);
    assert(x > 0 && x < 1 && y > 0 && y < 1, id + ' target outside visible map');
    await p.mouse.click(b.x + b.width * x, b.y + b.height * y);
  };
  const board = async (x, y) => {
    const c = await camera();
    await at('board', (x - c.x) / c.w, (y - c.y) / c.h);
  };
  const pan = async (x, y) => {
    await at('mini', x / 3600, y / 2400);
    await p.waitForTimeout(300);
    const v = await camera();
    assert(v.x <= x && v.x + v.w >= x && v.y <= y && v.y + v.h >= y, 'Minimap failed to pan');
  };
  try {
    await p.goto(pathToFileURL(file).href);
    await p.waitForFunction(() => typeof window.state === 'function' && window.state()?.length);
    await snap('welcome');
    await button('begin');
    const initial = await get();
    log('initial', summarize(initial), await camera());
    assert.equal(initial[0], 0);
    assert.deepEqual(initial.slice(31, 34), [-1, -1, 0]);
    assert.equal(known(initial).length, 1);
    const r = known(initial)[0];
    assert.equal(initial[r + 10], 0, 'Starter clover absent');
    assert.equal(cell(initial, 3000, 1200), 0);
    const hidden = await p.evaluate(() =>
      ['board', 'mini', 'pause', 'reset', 'zoomIn', 'zoomOut', 'follow', 'guide'].filter((id) => {
        const el = document.getElementById(id);
        if (!el) return true;
        const b = el.getBoundingClientRect();
        return (
          !b.width ||
          !b.height ||
          b.left < -1 ||
          b.top < -1 ||
          b.right > innerWidth + 1 ||
          b.bottom > innerHeight + 1
        );
      }),
    );
    log('Offscreen controls', hidden);
    await snap('home');
    const startCam = await camera();
    await button('zoomIn');
    await p.waitForTimeout(260);
    assert((await camera()).z > startCam.z, 'Cannot zoom in');
    await button('zoomOut');
    await p.waitForTimeout(260);
    await pan(3000, 1200);
    assert.deepEqual(await get(), initial, 'Looking at the rival triggered play or revealed fog');
    await snap('unseen');
    await p.keyboard.down('ArrowLeft');
    await p.waitForTimeout(300);
    await p.keyboard.up('ArrowLeft');
    assert((await camera()).x < 2400, 'Arrow key failed to pan');
    await button('follow');
    await p.waitForTimeout(350);
    const home = await camera();
    assert(home.x <= 600 && home.x + home.w >= 600, 'Follow failed');
    await board(initial[r], initial[r + 1]);
    await until((s) => s[0] > 0);
    await button('pause');
    const paused = await get();
    await p.waitForTimeout(300);
    assert.deepEqual(await get(), paused, 'Paused state changed');
    await p.keyboard.press('Space');
    const delivery = await until((s) => s[r + 12] > 0);
    assert(delivery[r + 14] && delivery[r + 5] >= 2, 'No initial recruitment');
    log('delivery', summarize(delivery));
    await snap('workers');
    await button('reset');
    const retry = await get();
    assert.deepEqual(retry, initial, 'Retry opened on a different seed or retained old discoveries');
    await p.keyboard.down('d');
    let outward;
    try {
      outward = await until((s) => s[296] > 1530, 20000);
    } finally {
      await p.keyboard.up('d');
    }
    log('exploring', summarize(outward));
    assert(outward[29] > initial[29] && outward.includes(1, 704), 'Missing persistent explored cells');
    await pan(3000, 1200);
    await board(3000, 1200);
    await p.keyboard.press('f');
    const rival = await until((s) => s[31] === 3000 && s[33] > 0 && s[296] > 2950, 22000);
    log('contact', summarize(rival));
    assert.equal(rival[32], 1200);
    assert(known(rival).length > known(initial).length);
    await snap('contact');
    await pan(600, 1200);
    await board(600, 1200);
    const retreat = await until((s) => s[296] < 1200 && s[33] === 0, 28000);
    assert.equal(cell(retreat, 3000, 1200), 1, 'Rival home should be remembered, not visible');
    assert.deepEqual(retreat.slice(31, 33), [3000, 1200]);
    assert(retreat[29] >= rival[29], 'Map forgot explored cells');
    const stale = known(retreat).filter((i) => !retreat[i + 11] && retreat[i] > 2350);
    assert(stale.length, 'Expected remembered sites near rival');
    const later = await until((s) => s[0] > retreat[0] + 1);
    for (const i of stale) {
      assert.equal(later[i + 2], retreat[i + 2], 'Stock changed without fresh sighting');
      assert.equal(later[i + 9], retreat[i + 9], 'Last-seen time changed through fog');
    }
    await snap('return');
    log('retreat', summarize(later));
    assert.deepEqual(errors, []);
    assert.deepEqual(hidden, []);
    log('PASS');
  } catch (e) {
    log('ERROR', String(e), errors);
    try {
      await snap('error');
      log(
        'last observed',
        summarize(await p.evaluate(() => Array.from(window.state()))),
        await camera(),
      );
    } catch {}
    throw e;
  } finally {
    await p.close();
  }
}

(async () => {
  assert(fs.existsSync(file), 'Build target/yard.html first');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    const sizes = [
      { width: 1600, height: 1000 },
      { width: 1280, height: 720 },
    ].filter((x) => !process.env.WIDTH || x.width === Number(process.env.WIDTH));
    assert(sizes.length);
    const results = await Promise.allSettled(sizes.map((s) => test(browser, s)));
    for (const r of results)
      if (r.status === 'rejected') {
        console.error(r.reason);
        process.exitCode = 1;
      }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
