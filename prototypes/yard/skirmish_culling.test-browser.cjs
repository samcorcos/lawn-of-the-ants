'use strict';
// node skirmish_culling.test-browser.cjs [target/skirmish.html] after a --swarm build.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const queue = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => queue.push(fn);
    window.advance = (dt) => {
      now += dt;
      for (const fn of queue.splice(0)) fn(now);
    };
    // Count real work on the detached worker surface. A renderer that
    // still clears and copies a transparent frame has not skipped this pass.
    const counts = window.counts = { clears: 0, copies: 0 };
    const gl = WebGL2RenderingContext.prototype;
    const ctx = CanvasRenderingContext2D.prototype;
    const { clear } = gl, { drawImage } = ctx;
    let workers;
    gl.clear = function (...args) {
      workers = this.canvas;
      counts.clears++;
      return clear.apply(this, args);
    };
    ctx.drawImage = function (...args) {
      if (this.canvas.id === 'board' && args[0] === workers) counts.copies++;
      return drawImage.apply(this, args);
    };
  });
  const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/skirmish.html')));
  url.searchParams.set('yard', '8');
  await page.goto(url.href);
  const sample = () => page.evaluate(async () => {
    const board = document.getElementById('board');
    const bytes = board.getContext('2d').getImageData(0, 0, board.width, board.height).data;
    const pixels = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
    return { pixels, camera: window.camera(), mode: window.tacticalMode(),
      state: Array.from(window.state()), counts: window.counts };
  });
  const pan = async (key) => {
    await page.keyboard.down(key);
    await page.evaluate(() => { for (let i = 0; i < 5; i++) window.advance(500); });
    await page.keyboard.up(key);
    return sample();
  };
  await page.keyboard.down('d');
  await page.evaluate(() => window.advance(500));
  await page.keyboard.up('d');
  await page.keyboard.press('Space');
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('=');
    await page.evaluate(() => window.advance(0));
  }
  const home = await sample();
  assert.equal(home.mode, 'webgl2');
  assert.equal(home.camera.z, 2);
  assert.equal(home.state[30], 15);
  assert(home.counts.copies > 0 && home.counts.clears > 0);
  await page.evaluate(() => { for (let i = 0; i < 60; i++) window.advance(16); });
  assert.deepEqual(await sample(), home, 'Paused idle replayed the worker layer');

  const away = await pan('ArrowRight');
  assert(away.camera.x > home.camera.x + home.camera.w);
  assert.notDeepEqual(away.pixels, home.pixels);
  assert.deepEqual(away.state, home.state);
  const back = await pan('ArrowLeft');
  assert.deepEqual(back.camera, home.camera);
  assert.deepEqual(back.state, home.state);
  assert.deepEqual(back.pixels, home.pixels, 'Returning to the scout changed the frozen field');
  assert.equal(back.mode, 'webgl2');
  for (const key of ['clears', 'copies']) {
    const work = back.counts[key] - home.counts[key];
    assert(work > 0 && work < 10, 'Expected to skip some of the ten worker ' + key);
    console.log(key, work, 'of 10');
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
