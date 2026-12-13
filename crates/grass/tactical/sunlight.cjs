'use strict';
// A production pose must enter shade only on the meadow and at a
// world-space location independent of camera pan.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.argv.includes('--metal') ? ['--use-angle=metal'] : [],
  });
  try {
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ path: resolve(__dirname, 'swarm.js') });
    const map = readFileSync(resolve(__dirname, 'sunlight.r8'));
    assert.equal(map.length, 300 * 200);
    const results = await page.evaluate((bytes) => {
      function renderer(mask) {
        const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 });
        const swarm = createSwarm(canvas, mask);
        const gl = canvas.getContext('webgl2');
        return (side, x, y, pan = 0) => {
          const s = new Float32Array(720);
          s[360 * side + 9] = 1;
          s.set([x, y, 0], 360 * side + 104);
          swarm.draw(s, x - 300 + pan, y - 200, 2);
          const data = new Uint8Array(96 * 96 * 4);
          gl.readPixels(552 - 2 * pan, 352, 96, 96, gl.RGBA, gl.UNSIGNED_BYTE, data);
          if (!swarm.ready || gl.getError()) throw Error('WebGL readback failed');
          return data;
        };
      }
      const meadow = renderer(Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)));
      const clear = renderer();
      const difference = (a, b) => a.reduce((n, x, i) => n + Math.abs(x - b[i]), 0);
      return [0, 1].map((side) => {
        const open = [side, 600, 390], shaded = [side, 264, 68];
        const dark = meadow(...shaded);
        return {
          open: difference(meadow(...open), clear(...open)),
          leaf: difference(dark, clear(...shaded)),
          pan: difference(dark, meadow(...shaded, 80)),
          otherBoard: difference(clear(...open), clear(...shaded)),
        };
      });
    }, map.toString('base64'));
    console.table(results);
    for (const row of results) {
      assert(row.leaf > 5000, 'Missing shade under the grass');
      // Allow a few coverage and rounding differences between GPU backends.
      for (const key of ['open', 'pan', 'otherBoard']) assert(row[key] < row.leaf * 0.05, key);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
