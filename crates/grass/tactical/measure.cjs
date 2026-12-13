'use strict';
// node tactical/measure.cjs target/tactical.html [--metal] [--perf]
// Run in a local browser with Playwright. No network, saved sessions or game hooks.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const file = resolve(
  process.argv.slice(2).find((x) => !x.startsWith('--')) ||
    resolve(__dirname, '../target/tactical.html'),
);
const out = resolve(__dirname, 'target/measure');
const sizes = [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function open(browser, viewport, mode, controlled) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, offline: true });
  const errors = [];
  page.setDefaultTimeout(7000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  if (controlled)
    await page.addInitScript(() => {
      let now = 0,
        frames = [];
      performance.now = () => now;
      window.requestAnimationFrame = (callback) => frames.push(callback);
      window.advanceTestFrame = (ms) => {
        now += ms;
        const pending = frames;
        frames = [];
        for (const fn of pending) fn(now);
      };
    });
  const url = pathToFileURL(file);
  if (mode === 'canvas') url.searchParams.set('canvas', '1');
  await page.goto(url.href);
  assert.deepEqual(errors, []);
  const click = async (id) => {
    const p = await page.locator('#' + id).evaluate((el) => {
      const r = el.getBoundingClientRect(),
        x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      if (el.disabled || !el.contains(document.elementFromPoint(x, y)))
        throw Error('Blocked input ' + el.id);
      return { x, y };
    });
    await page.mouse.click(p.x, p.y);
  };
  await click('begin');
  const point = async (i) => {
    const [x, y] = await page.evaluate((i) => {
      const s = window.state(),
        rect = document.getElementById('board').getBoundingClientRect();
      const x = rect.left + (rect.width * s[40 + 16 * i]) / 1200,
        y = rect.top + (rect.height * s[41 + 16 * i]) / 800;
      if (document.elementFromPoint(x, y)?.id !== 'board') throw Error('Food is obscured');
      return [x, y];
    }, i);
    await page.mouse.click(x, y);
  };
  const info = async () => {
    assert.deepEqual(errors, []);
    const data = await page.evaluate(() => {
      const board = document.querySelector('#board'),
        swarm = document.querySelector('#swarm');
      const surface = document.querySelector('#surface').getBoundingClientRect();
      const mode = window.tacticalMode();
      const details = {
        mode,
        board: [board.width, board.height],
        surface: [surface.width, surface.height],
      };
      if (mode === 'webgl2') {
        const gl = swarm.getContext('webgl2');
        if (!gl || gl.isContextLost()) throw Error('WebGL context unavailable');
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        details.renderer = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
        details.drawingBuffer = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      }
      return details;
    });
    assert.equal(data.mode, mode, 'Wrong renderer');
    return data;
  };
  return { page, click, point, info, errors };
}

// Inspect the ant layer synchronously after the render, before the browser can
// discard a non-preserved buffer. Keep all readback outside the timed test.
function frame({ dt, probe }) {
  window.advanceTestFrame(dt);
  const state = Array.from(window.state());
  const board = document.getElementById('board');
  const transform = board.getContext('2d').getTransform();
  const zoom = (transform.a * 1200) / board.width;
  const sample = { state, zoom, mode: window.tacticalMode() };
  if (!probe || sample.mode !== 'webgl2') return sample;
  const swarm = document.getElementById('swarm'),
    w = swarm.width,
    h = swarm.height;
  const b = board.getBoundingClientRect(),
    r = swarm.getBoundingClientRect();
  if (!w || !h || ['left', 'top', 'width', 'height'].some((k) => Math.abs(b[k] - r[k]) > 1))
    throw Error('Ant and terrain layers do not align');
  const copy = document.createElement('canvas');
  copy.width = w;
  copy.height = h;
  const g = copy.getContext('2d');
  g.drawImage(swarm, 0, 0);
  const pixels = g.getImageData(0, 0, w, h).data;
  const scout = transform.transformPoint({ x: state[104], y: state[105] });
  const x = (scout.x * w) / board.width,
    y = (scout.y * h) / board.height;
  let ink = 0,
    near = 0;
  const radius = Math.max(6, (zoom * w * 16) / 1200);
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 128) continue;
    ink++;
    const p = i >> 2;
    if (Math.abs((p % w) - x) <= radius && Math.abs(Math.floor(p / w) - y) <= radius) near++;
  }
  sample.ants = { ink, near, w, h };
  return sample;
}

async function fixture(browser, viewport, mode, moving, baseline) {
  const { page, click, point, info, errors } = await open(browser, viewport, mode, true);
  const states = [],
    samples = [];
  const read = async (dt, probe = false) => {
    const result = await page.evaluate(frame, { dt, probe });
    assert.equal(result.mode, mode);
    assert.deepEqual(errors, []);
    assert.equal(result.state.length, 720);
    assert(result.state.every(Number.isFinite));
    if (result.ants) {
      const { ink, near, w, h } = result.ants;
      assert(
        ink > 50 && ink < (w * h) / 2 && near > 5,
        'Blank/misaligned ant pass ' + JSON.stringify(result.ants),
      );
      samples.push({ time: result.state[0], zoom: result.zoom, ...result.ants });
    }
    return result;
  };
  const snap = async (label) => {
    const clip = await page.locator('#surface').boundingBox();
    assert(
      clip.x >= 0 &&
        clip.y >= 0 &&
        clip.x + clip.width <= viewport.width + 1 &&
        clip.y + clip.height <= viewport.height + 1,
    );
    return hash(
      await page.screenshot({
        clip,
        path: resolve(out, viewport.width + '-' + mode + '-' + label + '.png'),
      }),
    );
  };
  const key = (k) => page.keyboard.press(k);
  try {
    let f = await read(0, true);
    const details = await info();
    assert.deepEqual(f.state.slice(20, 23), [1, 0, 4]);
    const start = f.state;
    // Same public orders as First light. Play the whole race, with and
    // without presentation changes, checking both colonies every half second.
    while (true) {
      const s = f.state,
        t = s[0];
      if (baseline) assert.deepEqual(s, baseline[states.length], 'State differs at ' + t);
      states.push(s);
      if (s[2]) break;
      assert(t <= s[1] && states.length < 230, 'Game stopped advancing');
      if (t === 0) await point(0);
      if (t === 5) await point(2);
      if ([6, 7, 17, 18].includes(t)) await click('plus0');
      if (t === 16) {
        assert(s[17]);
        await click('brood');
      }
      if (t === 16.5) assert(s[12] > 0, 'No active brood');
      if (moving) {
        if (t === 1 || t === 4 || t === 9 || t === 13) await key('z');
        if (t === 3 || t === 12 || t === 20) {
          const range = t === 20 ? 'colony' : t === 3 ? 'scout' : 'traffic';
          if (t === 3) assert(s[107] > 0 && s[109] === 2, 'Scout is not carrying');
          if (t === 20) assert(Math.abs(f.zoom - 1) < 0.01);
          else assert(f.zoom > 1.5);
          const withUI = await snap(range + '-hud');
          await key('v');
          assert.deepEqual((await read(0)).state, s);
          assert(await page.locator('#zoom').isHidden(), 'V did not hide camera HUD');
          const clean = await snap(range + '-clean');
          assert.notEqual(clean, withUI, 'V left the image unchanged');
          await key('v');
          assert.deepEqual((await read(0)).state, s);
          assert(await page.locator('#zoom').isVisible(), 'V did not restore camera HUD');
        }
      }
      f = await read(500, [2.5, 11.5, 19.5].includes(t));
    }
    const s = f.state;
    if (baseline) assert.equal(states.length, baseline.length);
    assert.equal(s[2], 1);
    assert.equal(s[362], 4);
    assert(s[25] > 0 && s[26] > 0 && s[44] && s[76] && s[7] === 1 && s[9] === start[9] + 2);
    const result = {
      ...details,
      viewport,
      moving,
      snapshots: states.length,
      finished: s[0],
      sugar: s[3],
      protein: s[4],
      broods: s[7],
      samples,
    };
    console.log('Orders', JSON.stringify(result));
    return { states, result };
  } finally {
    await page.close();
  }
}

async function measure(browser, viewport, mode) {
  const { page, point, info, errors } = await open(browser, viewport, mode, false);
  try {
    await point(0);
    await page.waitForFunction(() => window.state()[0] >= 3, null, { timeout: 30000 });
    const details = await info();
    const start = await page.evaluate(() => window.state()[0]);
    // No mocked clock, screenshots, readbacks or snapshot polling in this window.
    await page.evaluate(() => {
      window.intervals = new Promise((resolve) => {
        const times = [];
        function sample() {
          times.push(performance.now());
          if (times.at(-1) - times[0] >= 12000) resolve(times);
          else requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      });
    });
    for (let i = 0; i < 8; i++) {
      if (i) await page.waitForTimeout(1400);
      await page.keyboard.press('z');
      if (i === 1) await page.keyboard.press('3');
    }
    const times = await page.evaluate(() => window.intervals);
    const end = await page.evaluate(() => window.state()[0]);
    const duration = times.at(-1) - times[0];
    const gaps = times
      .slice(1)
      .map((n, i) => n - times[i])
      .sort((a, b) => a - b);
    const q = (p) => Number(gaps[Math.ceil(gaps.length * p) - 1].toFixed(2));
    assert(duration >= 12000 && gaps.length > 0 && end > start);
    assert.deepEqual(errors, []);
    await info();
    const result = {
      ...details,
      viewport,
      unit: 'ms between RAF callbacks',
      durationMs: Math.round(duration),
      intervals: gaps.length,
      gameSeconds: +(end - start).toFixed(2),
      p50: q(0.5),
      p95: q(0.95),
      max: q(1),
    };
    console.log('Frame intervals', JSON.stringify(result));
    return result;
  } finally {
    await page.close();
  }
}

(async () => {
  mkdirSync(out, { recursive: true });
  const metal = process.argv.includes('--metal');
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH,
    args: metal ? ['--use-angle=metal'] : [],
  });
  const report = {
    browser:
      (process.env.CHROMIUM_PATH?.endsWith('/Google Chrome') ? 'Google Chrome ' : 'Chromium ') +
      browser.version(),
    requestedANGLE: metal ? 'metal' : 'default',
    build: hash(readFileSync(file)),
    fixtures: [],
    timing: [],
  };
  try {
    console.log(report.browser, report.build);
    for (const v of sizes) {
      const base = await fixture(browser, v, 'canvas', false);
      report.fixtures.push(base.result);
      for (const mode of ['canvas', 'webgl2']) {
        report.fixtures.push((await fixture(browser, v, mode, true, base.states)).result);
      }
    }
    if (process.argv.includes('--perf')) {
      for (const v of sizes)
        for (const mode of ['webgl2', 'canvas']) report.timing.push(await measure(browser, v, mode));
    }
    writeFileSync(resolve(out, 'results.json'), JSON.stringify(report, null, 2) + '\n');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
