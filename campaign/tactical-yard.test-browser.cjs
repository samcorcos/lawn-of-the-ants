'use strict';
// node campaign/tactical-yard.test-browser.cjs [path/to/lawn.html]
// Run against --tactical. journey earns access in a clean profile in each
// browser. Afterward its controlled iframe clock lets us compare exact ticks.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const journey = require('./journey.cjs');

async function check(page, mode) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.click('#back');
  // The yard composites from a detached canvas. Keep a reference to the
  // actual context without replacing the renderer or simulating any events.
  await page.addInitScript(() => {
    if (window.frameElement?.id !== 'play') return;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      const ctx = original.apply(this, args);
      if (args[0] === 'webgl2' && ctx) window.workersGL = ctx;
      return ctx;
    };
  });

  const snapshots = [];
  for (const level of [4, 5]) {
    await page.locator('#chapters button').nth(level - 1).click();
    await page.click('#launch');
    await page.waitForFunction((n) => document.querySelector('#play')?.contentWindow?.state?.()[20] === n, level);
    const frame = await (await page.locator('#play').elementHandle()).contentFrame();
    const advance = (seconds = 0.5) => frame.evaluate((dt) => window.advance(dt), seconds);
    const expectMode = async (expected) =>
      assert.equal(await frame.evaluate(() => window.tacticalMode?.()), expected, 'Mission ' + level);
    const key = (k) => page.keyboard.press(k);
    const walk = async (k, seconds) => {
      await page.keyboard.down(k);
      const s = await advance(seconds);
      await page.keyboard.up(k);
      return s;
    };

    const start = await advance();
    assert.equal(start[30], 0);
    assert.equal(start.length, 6848);
    await expectMode(mode);
    const east = await walk('d', 0.5);
    assert(east[296] > start[296] + 70, 'Missing scout movement');
    const stopped = await advance(1);
    const sight = await walk('d', 6);
    assert.equal(sight[30], 225);
    if (level === 5) assert(sight[33] > 0, 'Missing rival encounter');
    await key('Space');
    await key('=');
    assert.deepEqual(await advance(), sight);
    await expectMode(mode);
    const camera = await frame.evaluate(() => window.camera());
    // Inspect the scout itself. A changed HUD alone must not pass this test.
    const pixels = () => frame.evaluate(() => {
      const board = document.getElementById('board');
      const ctx = board.getContext('2d');
      const s = window.state();
      const p = ctx.getTransform().transformPoint({ x: s[296], y: s[297] });
      return Array.from(ctx.getImageData(p.x - 12, p.y - 12, 24, 24).data);
    });
    const before = await pixels();
    assert(new Set(before).size > 20, 'Blank scout patch');
    if (mode === 'webgl2') {
      // Wait for the real asynchronous context events, then drive one
      // paused frame. No camera or input event should be needed to redraw.
      await frame.evaluate(() => {
        const gl = window.workersGL;
        window.loss = gl.getExtension('WEBGL_lose_context');
        gl.canvas.addEventListener('webglcontextlost', () => { window.lost = true; }, { once: true });
        gl.canvas.addEventListener('webglcontextrestored', () => { window.restored = true; }, { once: true });
        window.loss.loseContext();
      });
      await frame.waitForFunction(() => window.lost, null, { polling: 40 });
      assert.deepEqual(await advance(), sight, 'Context loss changed simulation');
      await expectMode('canvas');
      assert.notDeepEqual(await pixels(), before, 'No fallback redraw over the scout');
      await frame.evaluate(() => window.loss.restoreContext());
      await frame.waitForFunction(() => window.restored, null, { polling: 40 });
      assert.deepEqual(await advance(), sight, 'Context restore changed simulation');
      await expectMode('webgl2');
      assert.deepEqual(await pixels(), before, 'Scout failed to return on restore');
      assert.deepEqual(await frame.evaluate(() => window.camera()), camera, 'Camera moved during recovery');
    }
    await key('v');
    assert.deepEqual(await advance(), sight);
    await key('Space');
    const west = await walk('a', 3);
    assert(west[296] < sight[296] - 100, 'Cannot steer after renderer recovery');
    await expectMode(mode);
    snapshots.push(start, east, stopped, sight, west);
    await frame.locator('#new').click({ force: true });
    await page.locator('#launch').waitFor();
    assert.deepEqual(errors, []);
  }
  return snapshots;
}

async function run(mode) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: mode === 'canvas' ? ['--disable-webgl', '--disable-gpu'] : [],
  });
  try {
    return await check(await journey(browser), mode);
  } finally {
    await browser.close();
  }
}

(async () => {
  const control = await run('canvas');
  assert.deepEqual(await run('webgl2'), control, 'Renderer changed a yard observation');
  console.log('PASS · Both backyard missions · 10 matching snapshots, paused GPU loss and restoration');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
