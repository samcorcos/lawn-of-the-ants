'use strict';
// Run with node test.cjs. CHECK_SPEED=1 for native wall time.
// Only uses the public UI, plus window.state() to observe game state.
// Set PLAYWRIGHT_MODULE to an installed package path or use local playwright.
// GRASS_HTML and QA_OUT select the build file and screenshot directory.
// CHECK_END=1 also finishes the retry. WIDTH=1280 or 1600 runs one viewport.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const file = resolve(
  process.env.GRASS_HTML || process.argv[2] || resolve(__dirname, 'target/grass.html'),
);
const out = resolve(process.env.QA_OUT || resolve(__dirname, 'target/qa'));
const speed = Number(process.env.CHECK_SPEED || 3);
const sites = [
  [600, 146],
  [600, 645],
  [170, 266],
  [1030, 540],
];
const mapSize = [1200, 800];
const routeBase = (i) => 40 + 16 * i;
const summarize = (s) =>
  JSON.stringify({
    t: +s[0].toFixed(2),
    status: s[2],
    food: [s[3], s[4]],
    brood: [s[7], s[8], s[12]],
    workers: s[9],
    discovered: sites.map((_, i) => s[routeBase(i) + 4]),
    assigned: sites.map((_, i) => s[routeBase(i) + 5]),
    player: s.slice(104, 110).map(Math.round),
    rival: [s[362], s[363], s[364], s[367]],
    seed: s[22],
  });
async function test(browser, viewport) {
  const page = await browser.newPage({ viewport });
  const log = (...args) => console.log(viewport.width, ...args);
  const errors = [];
  const snap = async (name) =>
    page.screenshot({ path: resolve(out, 'grass-' + viewport.width + '-' + name + '.png') });
  page.setDefaultTimeout(3500);
  page.on('pageerror', (e) => errors.push(e.stack));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('requestfailed', (r) => errors.push(r.url().slice(0, 150) + ' ' + r.failure().errorText));
  if (speed !== 1)
    await page.addInitScript((factor) => {
      const base = performance.now(),
        now = performance.now.bind(performance),
        raf = requestAnimationFrame.bind(window);
      const scale = (t) => base + (t - base) * factor;
      performance.now = () => scale(now());
      window.requestAnimationFrame = (fn) => raf((t) => fn(scale(t)));
    }, speed);
  const get = async () => {
    assert.deepEqual(errors, []);
    const s = await page.evaluate(() => Array.from(window.state()));
    assert.equal(s.length, 720);
    assert(s.every(Number.isFinite), 'Nonfinite snapshot values');
    return s;
  };
  const until = async (pred, timeout = 12000) => {
    const end = Date.now() + timeout;
    do {
      const s = await get();
      if (pred(s)) return s;
      await page.waitForTimeout(45);
    } while (Date.now() <= end);
    throw Error('Timed out ' + pred + ' ' + summarize(await get()));
  };
  const button = (id) => page.locator('#' + id).click();
  const clickSite = async (i) => {
    const rect = await page.locator('#board').boundingBox();
    const [x, y] = sites[i].map((v, k) => v / mapSize[k]);
    const px = rect.x + x * rect.width,
      py = rect.y + y * rect.height;
    assert(px >= 0 && py >= 0 && px <= viewport.width && py <= viewport.height, 'Site offscreen');
    const el = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [px, py]);
    log('Click site', i, px.toFixed(1), py.toFixed(1), el);
    await page.mouse.click(px, py);
  };
  const pause = async (key) => {
    const toggle = () => (key ? page.keyboard.press('Space') : button('pause'));
    await toggle();
    await page.waitForTimeout(90);
    const paused = await get();
    await page.waitForTimeout(300);
    assert.deepEqual(await get(), paused, 'State changed while paused');
    await toggle();
    await until((s) => s[0] > paused[0], 2000);
  };
  const adjust = async (i, d) => {
    const n = routeBase(i) + 5;
    const before = (await get())[n];
    await button((d > 0 ? 'plus' : 'minus') + i);
    await until((s) => s[n] === before + d, 1800);
  };
  const reset = async () => {
    await button('reset');
    const s = await until((s) => s[0] === 0 && !s[2] && !s[7] && !s[44], 3000);
    log('reset', summarize(s));
    return s;
  };
  try {
    await page.goto(pathToFileURL(file).href);
    await page.waitForFunction(() => typeof window.state === 'function' && window.state()?.length);
    await snap('welcome');
    await button('begin');
    const initial = await get();
    assert.equal(initial[0], 0);
    log('begin', summarize(initial));
    const layout = await page.evaluate(() => {
      const elements = [
        'board',
        'speed',
        'reset',
        'zoom',
        'pause',
        'brood',
        'plus0',
        'minus0',
        'plus3',
        'minus3',
      ];
      return {
        extent: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
        bad: elements.filter((id) => {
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
      };
    });
    log('layout', layout);
    await snap('board');
    for (const [i, point] of sites.entries()) {
      const b = routeBase(i);
      assert.deepEqual(initial.slice(b, b + 2), point, 'Player site ' + i + ' disagrees with art');
      assert.deepEqual(
        initial.slice(360 + b, 360 + b + 2),
        point,
        'Rival site ' + i + ' disagrees with art',
      );
    }
    assert.deepEqual(await get(), initial, 'Both colonies should wait for a first order');
    await clickSite(0);
    await until((s) => s[0] > 0);
    await pause(false);
    const first = await until((s) => s[44]);
    log('clover', summarize(first));
    assert(first[25] > initial[25] || first[3] > initial[3], 'Sugar discovery returned no food');
    if (first[24] > 0) {
      await adjust(0, 1);
      await adjust(0, -1);
    } else {
      await adjust(0, -1);
      await adjust(0, 1);
    }
    await clickSite(2);
    const second = await until((s) => s[76]);
    log('fly', summarize(second));
    assert(second[26] > initial[26] || second[4] > initial[4], 'Protein discovery returned no food');
    if (second[24] > 0) await adjust(2, 1);
    if ((await get())[45] < 2 && (await get())[24] > 0) await adjust(0, 1);
    await snap('routes');
    assert((await get())[360] > 0, 'Rival clock stopped');
    const initialZoom = await page.locator('#zoom').textContent();
    await button('zoom');
    await page.waitForTimeout(300);
    assert.notEqual(await page.locator('#zoom').textContent(), initialZoom, 'Zoom label unchanged');
    await snap('zoom');
    await button('zoom');
    await pause(true);
    const speedLabel = await page.locator('#speed').textContent();
    await button('speed');
    assert.notEqual(await page.locator('#speed').textContent(), speedLabel, 'Speed label unchanged');
    await until((s) => s[17], 16000);
    await button('brood');
    const started = await until((s) => s[12] !== 0 || s[7] > 0, 2200);
    log('breeding', summarize(started));
    const after = await until((s) => s[7] > 0, 24000);
    log('offspring', summarize(after));
    await snap('offspring');
    assert(after[9] > initial[9], 'Brood did not increase workers');
    const restart = await reset();
    assert.equal(restart[22], initial[22], 'Retry seed changed');
    await page.keyboard.press('2');
    await until((s) => s[60], 12000);
    await page.keyboard.press('4');
    log('keyboard plum + caterpillar', summarize(await until((s) => s[92], 12000)));
    if (process.env.CHECK_END === '1') {
      const end = await until((s) => s[2] || s[362], Math.max(90000, (initial[1] * 1200) / speed));
      log('end', summarize(end));
      assert(end[2] && end[362], 'Both colonies should finish the same tick');
      assert(await page.locator('#dialog').isVisible(), 'End dialog missing');
      await snap('end');
    }
    assert.deepEqual(layout.bad, [], 'Buttons clipped or missing');
    assert.deepEqual(errors, []);
    log('PASS');
  } catch (err) {
    log('ERROR', String(err), errors);
    try {
      await snap('error');
      log('snapshot', summarize(await get()));
    } catch {}
    throw err;
  } finally {
    await page.close();
  }
}
(async () => {
  assert(fs.existsSync(file), 'Build outputs/grass.html first');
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
