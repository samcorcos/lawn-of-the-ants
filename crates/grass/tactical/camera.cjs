'use strict';
// node tactical/camera.cjs [path/to/tactical.html] with Playwright and Chromium.
// Drive real controls. Observe the public state and the drawn camera transform.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const file = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, '../target/tactical.html'))).href;

async function check(browser, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 320, height: 568 } : { width: 1280, height: 720 },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  const press = (key) => page.keyboard.press(key);
  const click = (id) => mobile ? page.tap('#' + id) : page.click('#' + id);
  const state = () => page.evaluate(() => Array.from(window.state()));
  const marks = page.locator('#marks');
  const trail = page.locator('#routeView');

  // Wait until the real camera stops moving. The camera can also pan without
  // changing scale when switching between equally long trails while paused.
  const camera = () => page.evaluate(async () => {
    const board = document.getElementById('board');
    const ctx = board.getContext('2d');
    let previous;
    for (let i = 0; i < 120; ++i) {
      await new Promise(requestAnimationFrame);
      const m = ctx.getTransform();
      if (previous && m.a === previous.a && m.e === previous.e && m.f === previous.f) {
        const rect = board.getBoundingClientRect();
        const project = (x, y) => {
          const px = rect.left + ((x * m.a + m.e) * rect.width) / board.width;
          const py = rect.top + ((y * m.d + m.f) * rect.height) / board.height;
          return { x: px, y: py, hit: document.elementFromPoint(px, py)?.id };
        };
        const s = window.state();
        return {
          zoom: (m.a * 1200) / board.width,
          nest: project(s[27], s[28]),
          sites: [40, 56, 72, 88].map((j) => project(s[j], s[j + 1])),
        };
      }
      previous = m;
    }
    throw Error('Camera did not settle');
  });
  async function framed(index) {
    const c = await camera();
    assert.equal(await trail.getAttribute('aria-pressed'), 'true');
    assert(c.zoom > 1.01, 'Trail stayed at whole-meadow zoom');
    assert.equal(c.nest.hit, 'board', 'Nest clipped or covered');
    assert.equal(c.sites[index].hit, 'board', 'Food clipped or covered on trail ' + (index + 1));
    return c;
  }
  await page.goto(file);
  await press('v');
  assert.equal(await marks.getAttribute('aria-pressed'), 'true', 'Shortcut fired inside briefing');
  await click('begin');
  const mode = await page.evaluate(() => window.tacticalMode());
  if (mobile) assert.equal(mode, 'canvas', 'WebGL disabled but fallback unavailable');
  assert(await trail.isDisabled());
  await marks.press('Space');
  assert.equal(await marks.textContent(), 'Show marks');
  assert.equal(await page.locator('#pause').textContent(), 'Pause', 'Space paused instead of hiding marks');
  assert(!(await page.locator('#zoom').isVisible()));
  await press('z');
  assert((await camera()).zoom > 2);
  await press('z');
  assert(Math.abs((await camera()).zoom - 1) < 0.001);
  await press('v');
  assert(await page.locator('#zoom').isVisible());
  await click('pause');
  const initial = await state();
  await press('1');
  await press('r');
  const positions = [];
  for (let i = 0; i < 4; i++) {
    if (i) await press(String(i + 1));
    const view = await framed(i);
    positions.push(view.sites[i]);
  }
  assert.deepEqual(await state(), initial, 'Camera or queued input advanced the paused race');
  await click('reset');

  // Fresh selections via pointer should produce the same camera. Confirm
  // that a click on each zoomed endpoint still selects the intended food.
  for (let i = 0; i < 4; i++) {
    const { x, y } = (await camera()).sites[i];
    const tap = (x, y) => mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
    await tap(x, y);
    await click('routeView');
    const site = (await framed(i)).sites[i];
    assert.deepEqual(site, positions[i], 'Paused and live framing differ');
    await tap(site.x, site.y);
    const s = await state();
    assert.equal(s[108], i, 'Scout targeted the wrong trail');
    await click('reset');
  }
  if (mobile) {
    for (const width of [320, 360, 390, 430, 650, 768]) {
      await page.setViewportSize({ width, height: 844 });
      for (let i = 0; i < 2; i++) {
        await click('marks');
        assert(await page.evaluate(() => {
          if (document.documentElement.scrollWidth > innerWidth) return false;
          return [...document.querySelectorAll('header button')].every((b) => {
            const r = b.getBoundingClientRect();
            return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b;
          });
        }), 'Header overflow or hidden button at width ' + width);
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS', mode, mobile ? 'touch' : 'mouse', 'four live and paused trails, marks and zoom');
}

(async () => {
  for (const mobile of [false, true]) {
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROMIUM_PATH,
      args: mobile ? ['--disable-gpu', '--disable-webgl'] : [],
    });
    try {
      await check(browser, mobile);
    } finally {
      await browser.close();
    }
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
