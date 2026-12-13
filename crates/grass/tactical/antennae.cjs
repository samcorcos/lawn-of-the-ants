'use strict';
// Exercise the pose uploaded to real WebGL 2 using the Grass and packed Yard layouts.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ path: resolve(__dirname, 'swarm.js') });
    await page.evaluate(() => {
      window.fixture = (build) => {
        const c = document.createElement('canvas'),
          gl = c.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
        c.width = 360;
        c.height = 240;
        const real = gl.texSubImage2D.bind(gl);
        let result = null;
        gl.texSubImage2D = (...args) => {
          result = Array.from(args[8].slice(0, args[4] * args[5] * 4));
          return real(...args);
        };
        const swarm = build(c);
        return (s, pixels = false, magnification = 1) => {
          swarm.draw(s, 600 - 600 / 2.25, 400 - 400 / 2.25, 2.25, magnification);
          const data = new Uint8Array(80 * 50 * 4);
          if (pixels) gl.readPixels(140, 95, 80, 50, gl.RGBA, gl.UNSIGNED_BYTE, data);
          if (gl.getError()) throw Error('WebGL error');
          return { result, pixels: Array.from(data) };
        };
      };
      window.paint = fixture(createSwarm);
      window.start = () => {
        const s = new Float32Array(720);
        s[20] = 1;
        s[9] = 1;
        s.set([600, 400, 0, 0, -1, 0], 104);
        return s;
      };
    });
    const data = await page.evaluate(() => {
      const s = start(),
        before = s.slice();
      const first = paint(s, true),
        motions = [first.result.slice(152)];
      const repeat = paint(s, true);
      s[0] = 0.25;
      const second = paint(s, true);
      s[0] = 0;
      const rewind = paint(s, true);
      let sameFeet = true,
        maxError = 0,
        minHeight = Infinity,
        stillCount = 0;
      for (let i = 1; i <= 60; i++) {
        s[0] = i / 30;
        const a = paint(s).result;
        sameFeet &&= a.slice(0, 152).every((v, k) => v === first.result[k]);
        const prior = motions.at(-1);
        const antenna = a.slice(152);
        if (antenna.slice(0, 16).every((v, k) => v === prior[k])) stillCount++;
        motions.push(antenna);
        for (const j of [152, 168])
          for (let k = 0; k < 3; k++) {
            const l = j + k * 4;
            const length = Math.hypot(a[l + 4] - a[l], a[l + 5] - a[l + 1], a[l + 6] - a[l + 2]);
            minHeight = Math.min(minHeight, a[l + 6]);
            maxError = Math.max(maxError, Math.abs(length - [Math.hypot(0.935, 0.16), 0.458, 0.466][k]));
          }
      }
      s[0] = 0;
      const noEdit = s.every((v, k) => before[k] === v);
      const ref = paint(s).result;
      s[369] = 1;
      s.set([619, 409, 0, 0, -1, 3], 464);
      const masked = paint(s).result;
      s[469] = 1;
      const right = paint(s).result;
      s[465] = 391;
      const left = paint(s).result;
      s[20] = 0;
      const packed = paint(s).result;
      s[369] = 2;
      s.set(s.slice(464, 470), 472);
      s[469] = 3;
      const shifted = paint(s).result;
      const map = s.slice();
      map[472] = 609.5;
      map[473] = 395.5;
      const enlarged = paint(map, false, 2).result;
      // When the worker carries, both tips should stay outside the load.
      s[107] = 4;
      s[109] = 2;
      let clearance = Infinity;
      for (let t = 0; t < 90; t++) {
        s[0] = t / 30;
        const a = paint(s).result;
        for (const i of [164, 180]) clearance = Math.min(clearance, Math.abs(a[i + 1]));
      }
      return {
        noEdit,
        stillCount,
        sameFeet,
        maxError,
        minHeight,
        clearance,
        mapPose: enlarged.slice(152, 184).every((v, k) => v === shifted[152 + k]),
        repeated: repeat.pixels.every((v, k) => v === first.pixels[k]),
        sameRewind: rewind.pixels.every((v, k) => v === first.pixels[k]),
        changed: first.pixels.filter((v, k) => v !== second.pixels[k]).length,
        sameMask: masked.every((v, k) => v === ref[k]),
        sides: [left[165], ref[165], right[165]],
        samePacked: packed.slice(184 + 152).every((v, k) => v === shifted[184 + 152 + k]),
        recorded: motions.length,
      };
    });
    console.log(data);
    for (const k of ['mapPose', 'noEdit', 'sameFeet', 'repeated', 'sameRewind', 'sameMask', 'samePacked'])
      assert.equal(data[k], true, k);
    assert(data.clearance > 0.45);
    assert(data.changed > 0);
    assert(data.stillCount >= 4);
    assert(data.maxError < 1e-6);
    assert(data.minHeight > 0.4);
    assert(data.sides[0] < data.sides[1] && data.sides[1] < data.sides[2]);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const frozen = await page.evaluate(() => {
      const s = start(),
        a = paint(s).result;
      s[0] = 0.25;
      s[369] = 1;
      s.set([618, 410, 0, 0, -1, 1], 464);
      const b = paint(s).result;
      return a.every((v, k) => v === b[k]);
    });
    assert(frozen);
    console.log('PASS reduced motion');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
