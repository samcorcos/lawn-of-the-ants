'use strict';
// node campaign/steer.test-browser.cjs [path/to/lawn.html]
// Drive the real grass mission. Only the field clock is controlled.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));
const drift = (a, b) => Math.hypot(a[104] - b[104], a[105] - b[105]);

async function play(browser, reload) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.stack));
  page.setDefaultTimeout(7000);
  await page.addInitScript(() => {
    if (window.frameElement?.id !== 'play') return;
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frames.push(fn);
    window.advance = (ms) => {
      while (ms > 0) {
        const dt = Math.min(ms, 500);
        ms -= dt;
        now += dt;
        for (const fn of frames.splice(0)) fn(now);
      }
      return Array.from(window.state());
    };
  });
  const frame = page.locator('#play');
  const advance = async (ms) => {
    const state = await frame.evaluate((el, t) => el.contentWindow.advance(t), ms);
    assert.deepEqual(errors, []);
    assert.equal(state.length, 720);
    return state;
  };
  const launch = async () => {
    await page.locator('#launch').click();
    await page.waitForFunction(() => document.querySelector('#play')?.contentWindow?.state?.()[20] === 1);
    return advance(500);
  };
  const key = page.keyboard;
  const stopped = async (prior, reason) => {
    const next = await advance(500);
    assert(next[0] > prior[0], 'Clock froze on ' + reason);
    assert(drift(next, prior) <= 2 && next[109] === 0, 'Stuck movement after ' + reason);
  };
  try {
    await page.goto(pathToFileURL(file).href);
    const start = await launch();
    assert.equal(start[0], 0);
    await key.down('d');
    const east = await advance(500);
    assert(east[104] - start[104] > 68 && east[105] === start[105], 'D failed to steer east');
    await key.up('d');
    await stopped(east, 'key release');

    // Release in the parent dialog, outside of the mission's keyup handler.
    await key.down('a');
    const west = await advance(500);
    assert(east[104] - west[104] > 68);
    await key.press('m');
    await page.locator('#live').waitFor();
    await key.up('a');
    await stopped(west, 'opening the map');
    await page.locator('#liveClose').click();
    await stopped(west, 'returning from the map');

    await key.down('s');
    const south = await advance(500);
    assert(south[105] - west[105] > 68);
    await key.press('Space');
    assert.deepEqual(await advance(500), south);
    await key.press('Space');
    await stopped(south, 'pause and resume with S held');
    await key.up('s');

    await key.down('w');
    const north = await advance(500);
    assert(south[105] - north[105] > 68);
    await frame.evaluate((el) => el.blur());
    await stopped(north, 'focus loss');
    await key.up('w');
    await frame.evaluate((el) => el.contentWindow.focus());

    // A diagonal from home passes through clover's snap radius. Walking
    // should skirt it. Only a deliberate order commits the scout to a load.
    await key.down('w');
    await key.down('d');
    const diagonal = await advance(2000);
    await key.up('w');
    await key.up('d');
    assert(diagonal[104] > north[104] + 100 && diagonal[105] < north[105] - 100);
    assert.deepEqual(diagonal.slice(107, 109), [0, -1], 'Walking started a food trip');
    await stopped(diagonal, 'passing clover');
    await key.press('1');
    let pickup = await advance(100);
    for (let n = 0; n < 25 && pickup[109] !== 2; n++) pickup = await advance(100);
    assert.deepEqual(pickup.slice(107, 110), [2, 0, 2], 'Clover command did not collect');
    await key.press('3');
    await key.press('Space');
    const checkpoint = await advance(500);
    assert.deepEqual(checkpoint, pickup);
    if (reload) {
      await page.frameLocator('#play').locator('#map').click({ force: true });
      await page.locator('#launch').waitFor();
      await page.reload();
      assert.match(await page.locator('#launch').textContent(), /Resume/);
      assert.deepEqual(await launch(), checkpoint, 'Rust replay diverged after manual steering');
    }
    await key.press('Space');
    const active = await advance(2500);
    assert.equal(active[44], 1, 'Carried clover never came home');
    assert.equal(active[108], 2, 'Queued fly destination lost');
    return { checkpoint, active };
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.NO_WEBGL ? ['--disable-webgl', '--disable-gpu'] : [],
  });
  try {
    const reference = await play(browser, false);
    assert.deepEqual(await play(browser, true), reference);
    console.log('PASS · Grass steering, interrupted inputs, deliberate pickup and exact replay through delivery');
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
