'use strict';
// Compare the same pose with and without its six tarsal contact quads.
// Each shadow batch ends with the body patch and those six quads.
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.argv.includes('--metal') ? ['--use-angle=metal'] : [],
  });
  try {
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ path: resolve(__dirname, 'swarm.js') });
    const map = readFileSync(resolve(__dirname, 'sunlight.r8'));
    const results = await page.evaluate((bytes) => {
      const layer = Object.assign(document.createElement('canvas'), { width: 2400, height: 1600 });
      const swarm = createSwarm(layer, Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)));
      const gl = layer.getContext('webgl2');
      let omit, pose, shadowCount;
      const draw = gl.drawElementsInstanced.bind(gl);
      gl.drawElementsInstanced = (mode, n, ...rest) => {
        if (gl.isEnabled(gl.BLEND)) {
          shadowCount = n;
          if (omit) n -= 36;
        } else if (shadowCount !== n + 42) throw Error('Unexpected shadow mesh layout');
        return draw(mode, n, ...rest);
      };
      const upload = gl.texSubImage2D.bind(gl);
      gl.texSubImage2D = (...args) => {
        pose = args.at(-1).slice(0, args[4] * 4);
        return upload(...args);
      };

      function capture(s, x, y, zoom, skipFeet) {
        omit = skipFeet;
        swarm.draw(s, x - 600 / zoom, y - 400 / zoom, zoom);
        const pixels = new Uint8Array(200 * 200 * 4);
        gl.readPixels(1100, 700, 200, 200, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (!swarm.ready || gl.getError()) throw Error('WebGL readback failed');
        return pixels;
      }

      const rows = [];
      for (const zoom of [1, 2.25]) {
        for (const side of [0, 1]) {
          const groups = { stance: [], swing: [] };
          const s = new Float32Array(720), base = 360 * side;
          s[base + 9] = 1;
          for (let f = 0; f < 36; f++) {
            // Span one full 11.1-unit stride to cover both tripod phases.
            const x = 600 + f * (11.1 / 36), y = 390;
            s[0] = f / 30;
            s.set([x, y, 0.085 * f, 0, 0, 1], base + 104);
            const a = capture(s, x, y, zoom, true), b = capture(s, x, y, zoom, false);
            // Project each ankle-to-toe midpoint at 2x pixel density. Ignore
            // the gradual transition between planted and peak swing poses.
            for (let k = 20; k < 164; k += 24) {
              const z = pose[k + 10];
              if (z > 0.01301 && z < 0.176) continue;
              const u = (pose[k] + pose[k + 8]) / 2, v = (pose[k + 1] + pose[k + 9]) / 2;
              const cx = 100 + 12 * zoom * (u * pose[2] - v * pose[3]);
              const cy = 100 - 12 * zoom * (v * pose[2] + u * pose[3]);
              const radius = zoom * 2.5;
              let delta = 0;
              for (let i = Math.floor(cx - radius); i <= cx + radius; i++) {
                for (let j = Math.floor(cy - radius); j <= cy + radius; j++) {
                  const alpha = (j * 200 + i) * 4 + 3;
                  delta += b[alpha] - a[alpha];
                }
              }
              groups[z < 0.02 ? 'stance' : 'swing'].push(delta / 255);
            }
          }
          for (const [phase, values] of Object.entries(groups)) {
            rows.push({ zoom, side, phase, n: values.length, changed: values.filter(v => v > 0.05).length });
          }
        }
      }
      return rows;
    }, map.toString('base64'));
    console.table(results);
    for (const row of results) {
      assert(row.n > 0, 'Missing gait sample');
      // Allow pixel coverage differences and a shadow hidden under another leg.
      if (row.phase === 'stance') assert(row.changed > row.n * 0.8, 'Missing foot contact');
      else assert(row.changed < row.n * 0.15, 'Contact persists at peak lift');
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
