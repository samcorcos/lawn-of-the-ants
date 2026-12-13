'use strict';
// python3 build.py && node carrier-choice.test-browser.cjs
// Exercise real keyboard and mouse inputs. Only the animation clock is controlled.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const plum = 40 + 16 * 11;
const visible = (s, x, y) => s[704 + Math.floor(y / 37.5) * 96 + Math.floor(x / 37.5)] === 2;

async function check(browser, standalone) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.setDefaultTimeout(7000);
  await page.addInitScript(() => {
    let now = 0;
    const pending = [];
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
  const url = pathToFileURL(resolve(__dirname, 'target', standalone ? 'decision-6.html' : 'skirmish.html'));
  if (!standalone) url.searchParams.set('decision', '6');
  await page.goto(url.href);
  const advance = async (ms = 0) => {
    const s = await page.evaluate((dt) => window.advance(dt), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const tracking = () => page.locator('#shadow').getAttribute('aria-pressed');
  async function point(x, y, button = 'right') {
    const [u, v] = await page.evaluate(([x, y]) => {
      const board = document.querySelector('#board'), box = board.getBoundingClientRect();
      const cam = window.camera();
      const u = box.left + box.width * (x - cam.x) / cam.w;
      const v = box.top + box.height * (y - cam.y) / cam.h;
      if (document.elementFromPoint(u, v) !== board) throw Error('Hidden target at ' + x + ', ' + y);
      return [u, v];
    }, [x, y]);
    await page.mouse.click(u, v, { button });
  }

  const opening = await advance(500);
  assert.equal(opening[30], 1590);
  assert.deepEqual(opening.slice(31, 34), [-1, -1, 4]);
  assert.deepEqual(opening.slice(plum, plum + 3), [1800, 495, 24]);
  const loads = [];
  for (let i = 424; i < 552; i += 8) {
    if (!opening[i + 6] || !opening[i + 3]) continue;
    assert(visible(opening, opening[i], opening[i + 1]));
    loads.push([opening[i], opening[i + 1]]);
  }
  loads.sort((a, b) => a[0] - b[0]);
  assert.deepEqual(loads, [[1800, 519], [2434, 597]]);
  assert(!visible(opening, 2600, 850));

  async function trial(choice) {
    // Frozen frames preclude Playwright's stability wait.
    await page.locator('#reset').click({ force: true });
    assert.deepEqual(await advance(500), opening);
    assert.equal(await tracking(), 'false');
    assert.equal(await page.locator('#pause').innerText(), 'Resume');
    if (choice === 'nearest') await page.keyboard.press('l');
    if (choice === 'south') await point(...loads[0]);
    if (choice === 'arrow') await point(1800, 556);
    if (choice === 'east') await point(...loads[1]);
    if (choice === 'plum') await point(opening[plum], opening[plum + 1], 'left');
    if (choice === 'fog') await point(2600, 850);

    const pursuit = ['nearest', 'south', 'arrow', 'east'].includes(choice);
    assert.deepEqual(await advance(500), opening, 'A paused decision changed the world');
    assert.equal(await tracking(), String(pursuit), choice);
    await page.keyboard.press('Space');
    // Stop one tick short of contact loss (93) or entrance discovery (101).
    // Round cumulative milliseconds up to avoid fractional tick drift.
    const elapsed = choice === 'east' ? 3334 : 3067;
    const before = await advance(elapsed);
    assert.equal(before[30], choice === 'east' ? 1690 : 1682);
    assert.equal(await tracking(), String(pursuit));
    assert.deepEqual(before.slice(31, 33), [-1, -1], 'Entrance reported too early');
    const after = await advance(34);
    assert.equal(after[30], before[30] + 1);
    assert.equal(await tracking(), 'false');
    const home = choice === 'east' ? [3000, 690] : [-1, -1];
    assert.deepEqual(after.slice(31, 33), home);
    if (choice === 'east') {
      assert(visible(after, ...home));
      assert.deepEqual(after.slice(296, 298), [2631, 565]);
    } else if (pursuit) assert.deepEqual(after.slice(296, 298), [1826, 790]);

    const end = await advance(15001 - elapsed - 34);
    assert.equal(end[30], 2040);
    assert.deepEqual(end.slice(31, 33), home);
    assert.deepEqual(end.slice(2, 5), [0, choice === 'plum' ? 44 : 40, 10]);
    assert.equal(end[plum + 12], choice === 'plum' ? 4 : 0);
    return end;
  }
  const idle = await trial('idle');
  assert.deepEqual(await trial('fog'), idle, 'A click in fog picked a substitute');
  const nearest = await trial('nearest');
  assert.deepEqual(await trial('south'), nearest, 'Overlapping fruit stole the right-click');
  assert.deepEqual(await trial('arrow'), nearest, 'The chevron sent a worker to the fruit');
  await trial('east');
  await trial('plum');
  await page.close();
  console.log('PASS ·', standalone ? 'standalone' : 'query', 'carrier choice, fruit, fog and prior order');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    await check(browser, true);
    await check(browser, false);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
