'use strict';
// node campaign/tactical.test-browser.cjs [path/to/lawn.html]
// Real controls and a fresh profile. Only the embedded animation clock is driven.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const file = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.setDefaultTimeout(7000);
  page.on('pageerror', (err) => errors.push(err.stack));
  await page.addInitScript(() => {
    if (window === window.top) return;
    let now = 0;
    const pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (seconds) => {
      for (let i = 0; i < seconds * 2 && !window.state()[2]; i++) {
        now += 500;
        for (const fn of pending.splice(0)) fn(now);
      }
    };
  });

  let frame;
  const press = (key) => page.keyboard.press(key);
  const click = async (id) => {
    const button = frame.locator('#' + id);
    assert(await button.isVisible(), id + ' missing');
    assert(await button.isEnabled(), id + ' disabled');
    // Stability checks require the animation clock that this test controls.
    await button.click({ force: true });
  };
  const advance = async (seconds = 0.5) => {
    const snapshot = await frame.evaluate((dt) => {
      window.advance(dt);
      const board = document.getElementById('board');
      const m = board.getContext('2d').getTransform();
      const s = window.state();
      const hit = (i) => {
        const x = s[i] * m.a + m.e;
        const y = s[i + 1] * m.d + m.f;
        return x > 0 && x < board.width && y > 0 && y < board.height;
      };
      return {
        s: Array.from(s),
        camera: [m.a, m.d, m.e, m.f],
        visible: [27, 40, 56, 72, 88].map(hit),
        route: document.getElementById('routeView').getAttribute('aria-pressed'),
        marks: document.getElementById('marks').getAttribute('aria-pressed'),
        overlay: getComputedStyle(document.querySelector('.overlay')).visibility,
        paused: document.getElementById('pause').textContent,
      };
    }, seconds);
    assert.deepEqual(errors, []);
    return snapshot;
  };
  const launch = async () => {
    await page.locator('#launch').click();
    await page.waitForFunction(
      () => document.querySelector('#play')?.contentWindow?.state?.()[20] === 1,
      null,
      { polling: 40 },
    );
    frame = await (await page.locator('#play').elementHandle()).contentFrame();
    await frame.locator('#routeView').waitFor();
    return advance();
  };

  await page.goto(pathToFileURL(file).href);
  const start = await launch();
  const mode = await frame.evaluate(() => window.tacticalMode());
  assert.equal(start.s[0], 0);
  assert.equal(start.route, 'false');
  assert.equal(start.marks, 'true');
  await press('1');
  const clover = await advance(5);
  assert.equal(clover.s[44], 1, 'Clover delivery missing');
  await press('Space');
  await press('r');
  let last = start;
  // Equally scaled routes must still pan between patches while paused.
  for (let site = 1; site <= 3; site++) {
    if (site > 1) await press(String(site));
    const current = await advance();
    assert.deepEqual(current.s, clover.s, 'An order executed while paused');
    assert.equal(current.route, 'true');
    assert(current.visible[0] && current.visible[site], 'Route clipped at site ' + site);
    assert.notDeepEqual(current.camera, last.camera, 'Stale camera at site ' + site);
    last = current;
  }
  await press('v');
  const saved = await advance();
  assert.equal(saved.paused, 'Resume');
  assert.equal(saved.marks, 'false');
  assert.equal(saved.overlay, 'hidden');
  assert.deepEqual(saved.camera, last.camera);

  await click('map');
  await page.locator('#launch').waitFor();
  await page.reload();
  assert.match(await page.locator('#launch').innerText(), /resume/i);
  const restored = await launch();
  assert.deepEqual(restored.s, saved.s, 'Race changed on reload');
  assert.equal(restored.route, saved.route, 'Trail mode lost on reload');
  assert.deepEqual(restored.camera, saved.camera, 'Camera moved on reload');
  assert.equal(restored.marks, saved.marks, 'Marks setting lost on reload');
  assert.deepEqual(await advance(1), saved, 'Restored view changed while paused');

  await press('v');
  await press('r');
  const wide = await advance();
  assert.equal(wide.overlay, 'visible');
  assert.equal(wide.route, 'false');
  assert.deepEqual(wide.camera, start.camera);
  await click('routeView');
  assert.deepEqual((await advance()).camera, saved.camera);

  // Resume the winning opening. The paused scout order must survive until
  // the next tick, then carry the race through brood and campaign progress.
  await click('pause');
  const fly = await advance(1);
  assert.equal(fly.s[108], 2, 'Queued fly order lost');
  await click('plus0');
  await advance(1);
  await click('plus0');
  await advance(9);
  await click('brood');
  await advance(1);
  await click('plus0');
  await advance(1);
  await click('plus0');
  const end = await advance(92);
  assert.equal(end.s[2], 1, 'Lost first mission');
  await page.locator('#result').waitFor();
  assert.match(await page.locator('#caption').textContent(), /1 of 5/i);
  assert.deepEqual(errors, []);
  console.log('PASS', mode, 'paused trail switches, hidden marks, reload, queued scout and first win');
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.NO_WEBGL ? ['--disable-webgl', '--disable-gpu'] : [],
  });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
