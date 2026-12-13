'use strict';
// node tactical/silhouette.cjs [--metal] with Playwright and WebGL 2.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.argv.includes('--metal') ? ['--use-angle=metal'] : [],
  });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ path: resolve(__dirname, 'swarm.js') });
    const results = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 800;
      const swarm = createSwarm(canvas);
      const gl = canvas.getContext('webgl2');
      function mask(side, zoom) {
        const s = new Float32Array(720);
        const base = side * 360;
        s[base + 9] = 1;
        // Idle pose freezes the legs. Center both workers and face right.
        s.set([600, 400], base + 104);
        swarm.draw(s, 600 - 600 / zoom, 400 - 400 / zoom, zoom);
        // Rear half excludes ID-driven antenna motion. Count opaque samples
        // only, ignoring RGB and translucent projected shadows.
        const pixels = new Uint8Array(48 * 80 * 4);
        gl.readPixels(552, 360, 48, 80, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL silhouette read failed');
        return pixels.filter((_, i) => i % 4 === 3).map((a) => a >= 240);
      }
      return [1, 2.25].map((zoom) => {
        const black = mask(0, zoom);
        const red = mask(1, zoom);
        const area = (pixels) => pixels.reduce((sum, p) => sum + p, 0);
        const changed = area(black.map((p, i) => p ^ red[i]));
        return { zoom, black: area(black), red: area(red), changed };
      });
    });
    console.log(results);
    for (const { zoom, black, red, changed } of results) {
      assert(Math.min(black, red) > 20 * zoom ** 2, 'Missing worker at zoom ' + zoom);
      assert(changed > Math.max(black, red) * 0.05, 'Matching silhouettes at zoom ' + zoom);
    }
    for (const side of ['black', 'red']) {
      assert(results[1][side] > results[0][side] * 3, 'Zoom did not enlarge ' + side);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
