'use strict';
// Build first. Run node field_drills.test-browser.cjs [screenshot-directory].
// Only the frame clock is controlled. Orders come from actual desktop inputs.
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { drills } = require('./decisions.js');

const target = (name) => resolve(__dirname, 'target', name);
const binary = new WebAssembly.Module(readFileSync(target('skirmish.wasm')));
function reference(number) {
  const { yard, at, plan } = drills[number - 1];
  assert.deepEqual([yard, at], number === 3 ? [200102, 720] : [162761, 2460]);
  const wasm = new WebAssembly.Instance(binary).exports;
  wasm.reset_skirmish(yard - 1);
  const inputs = new Map(plan.map(([t, ...order]) => [t, order]));
  for (let t = 0; t < at; t++) wasm.step_skirmish(...(inputs.get(t) || [-1, -1, 0]));
  function read() {
    const ptr = wasm.snapshot();
    return Array.from(new Float32Array(wasm.memory.buffer, ptr, 6848));
  }
  const opening = read();
  if (number === 3) {
    for (let i = 0; i < 210; i++) wasm.step_skirmish(-1, -1, 0);
  } else {
    // Two releases from the caterpillar and four from the plum. Each
    // release is followed by a send to clover on the very next tick.
    for (const id of [3, 3, 14, 14, 14, 14]) {
      wasm.step_skirmish(-1, -1, 17 + id);
      wasm.step_skirmish(-1, -1, 14);
      for (let i = 2; i < 15; i++) wasm.step_skirmish(-1, -1, 0);
    }
  }
  return { opening, result: read() };
}

async function check(browser, number, standalone) {
  const { opening, result } = reference(number);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    const pending = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        ms -= dt;
        now += dt;
        for (const fn of pending.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  const url = pathToFileURL(target(standalone ? 'decision-' + number + '.html' : 'skirmish.html'));
  if (!standalone) url.searchParams.set('decision', number);
  await page.goto(url.href);
  const advance = async (ms = 0) => {
    const s = await page.evaluate((dt) => window.advance(dt), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const click = async (id) => {
    const button = page.locator('#' + id);
    assert(await button.isVisible() && await button.isEnabled(), id + ' unavailable');
    await button.click({ force: true }); // Frozen frames preclude a stability wait.
    return advance();
  };
  const key = async (k) => {
    await page.keyboard.press(k);
    return advance();
  };
  const retry = async () => {
    assert.deepEqual(await click('reset'), opening);
    assert.deepEqual(await advance(1500), opening, 'Retry did not pause');
    assert.equal(await page.locator('#shadow').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#scroll .site.active').count(), 0);
  };
  assert.deepEqual(await advance(1500), opening);
  assert.equal(await page.locator('#pause').innerText(), 'Resume');
  if (standalone && process.argv[2]) {
    await page.screenshot({ path: resolve(process.argv[2], 'field' + number + '.png') });
  }
  if (number === 3) {
    const visible = (s, x, y) => s[704 + Math.floor(y / 37.5) * 96 + Math.floor(x / 37.5)] === 2;
    assert.deepEqual(opening.slice(31, 34), [-1, -1, 3]);
    const loaded = [];
    for (let i = 424; i < 552; i += 8) {
      if (opening[i + 6] && opening[i + 3]) loaded.push(i);
    }
    assert.equal(loaded.length, 1);
    const carrier = loaded[0];
    assert(visible(opening, opening[carrier], opening[carrier + 1]));
    assert.deepEqual(await key('l'), opening);
    assert.equal(await page.locator('#shadow').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await advance(2000), opening, 'Tracking revealed fog while paused');
    await key('Space');
    const moving = await advance(1000);
    assert(moving[296] > opening[296] + 80);
    assert.equal(moving[31], -1, 'Revealed the nest before reaching it');
    const found = await advance(6000);
    assert.deepEqual(found.slice(31, 33), [3000, 1710]);
    assert(visible(found, found[31], found[32]));
    assert.equal(await page.locator('#shadow').getAttribute('aria-pressed'), 'false');
    await retry();
    await key('Space');
    const waiting = await advance(7000);
    assert.deepEqual(waiting, result);
    assert.deepEqual(waiting.slice(31, 33), [-1, -1], 'Nest discovered without pursuit');
  } else {
    const crews = (s) => [3, 14, 13].map((id) => s[45 + 16 * id]);
    assert.deepEqual(crews(opening), [2, 4, 0]);
    for (const id of [3, 14]) {
      const r = 40 + 16 * id;
      assert(opening[r + 11] && opening[r + 13] && opening[r + 2], 'Missing live pressure');
    }
    const cam = await page.evaluate(() => window.camera());
    const rect = await page.locator('#board').boundingBox();
    const screen = (x, y) => [rect.x + (x - cam.x) * rect.width / cam.w,
      rect.y + (y - cam.y) * rect.height / cam.h];
    await page.mouse.move(...screen(1550, 1460));
    await page.mouse.down();
    await page.mouse.move(...screen(2050, 2230), { steps: 5 });
    await advance();
    await page.mouse.up();
    assert.deepEqual(await advance(), opening);
    const active = await page.locator('#scroll .site.active').evaluateAll((buttons) =>
      buttons.map((b) => Number(b.id.slice(4))).sort((a, b) => a - b));
    assert.deepEqual(active, [3, 14]);
    const patch = 40 + 16 * 13;
    await page.mouse.click(...screen(opening[patch], opening[patch + 1]));
    assert.deepEqual(await advance(1500), opening, 'Redirect executed during pause');
    await key('Space');
    const moved = await advance(3000);
    assert.deepEqual(crews(moved), [0, 0, 6]);
    assert.deepEqual(moved, result, 'Group diverged from six manual transfers');
  }
  await retry();
  await click('new');
  for (const id of ['drill3', 'drill4']) {
    const button = page.locator('#' + id);
    assert(await button.isVisible() && await button.isEnabled(), id + ' missing from menu');
  }
  const other = number === 3 ? 4 : 3;
  await click('drill' + other);
  assert.deepEqual(await advance(1500), reference(other).opening);
  await page.close();
  console.log('PASS ·', number, standalone ? 'standalone' : 'query', 'input, fog, pause, retry and menu');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (const standalone of [true, false]) {
      for (const number of [3, 4]) await check(browser, number, standalone);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
