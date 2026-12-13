'use strict';
// Standalone, no WASM build or network needed. Use the same Playwright as test.cjs.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    const page = await browser.newPage();
    await page.setContent('<canvas width="128" height="128"></canvas>');
    await page.addScriptTag({ path: resolve(__dirname, 'surface.js') });
    await page.addScriptTag({ path: resolve(__dirname, 'skirmish_contact.js') });
    const result = await page.evaluate(() => {
      const c = document.querySelector('canvas').getContext('2d', { willReadFrequently: true });
      const s = new Float32Array(704 + 96 * 64);
      const a = 424 + 15 * 8; // highest sparse rival slot
      const cell = (x, y) => 704 + Math.floor(y / 37.5) * 96 + Math.floor(x / 37.5);
      const paint = (z = 1, x = 800) => {
        c.resetTransform();
        c.clearRect(0, 0, 128, 128);
        c.setTransform(z, 0, 0, z, 64 - 900 * z, 64 - 900 * z);
        c.lineWidth = 7;
        c.strokeStyle = '#229966';
        c.setLineDash([1, 3]);
        const before = s.slice();
        drawContact(c, s, { z, x, y: 700, w: 400, h: 400 });
        if (s.some((v, i) => v !== before[i])) throw Error('mutated view');
        if (
          c.lineWidth !== 7 ||
          c.strokeStyle !== '#229966' ||
          c.getLineDash().join() !== '1,3' ||
          c.globalAlpha !== 1 ||
          c.getTransform().e !== 64 - 900 * z
        )
          throw Error('leaked canvas state');
        const data = c.getImageData(0, 0, 128, 128).data;
        const pixels = [];
        for (let i = 3; i < data.length; i += 4) if (data[i]) pixels.push((i - 3) / 4);
        return pixels;
      };
      s.fill(2, 704);
      s.set([900, 900, 0, 0, -1, 1, 1], a);
      const plain = paint();
      const mirrored = [1 / 3, 0.65, 1, 1.45, 2].every((z) => {
        s[a + 2] = Math.PI;
        const left = paint(z);
        s[a + 2] = 0;
        const right = paint(z);
        return (
          left.length > 35 &&
          right.length > 35 &&
          left.every((i) => i % 128 > 64) &&
          right.every((i) => i % 128 < 64) &&
          Math.abs(left.length - right.length) < 6
        );
      });
      s.set([900, 980, 12, 22, 1, 1, 1, 0, 0, 0, 2, 1, 0, 1], 40);
      const contested = paint();
      const same = () => paint().join() === plain.join();
      const excluded = [44, 51, 42, 46, 53].every((i) => {
        const old = s[i];
        s[i] = 0;
        const ok = same();
        s[i] = old;
        return ok;
      });
      s[cell(900, 980)] = 1;
      s[a + 3] = 1;
      s[a + 4] = 9;
      const stale = same();
      const absent = [paint(1, 910).length];
      s[cell(900, 900)] = 1;
      absent.push(paint().length);
      s[cell(900, 900)] = 2;
      s[cell(877, 900)] = 0; // mark would enter unknown cells
      absent.push(paint().length);
      s.fill(2, 704);
      s[a + 5] = 3;
      absent.push(paint().length);
      s[a + 5] = 1;
      s[a + 6] = 0;
      s.set([900, 900, 0, 0, -1, 1, 1], 296); // own scout is never marked
      absent.push(paint().length);
      return { mirrored, excluded, stale, absent, plain: plain.length, contested: contested.length };
    });
    assert.ok(result.mirrored, 'chevrons must follow mirrored headings through every zoom');
    assert.ok(result.contested > 1.5 * result.plain, 'extra tick at a live contested patch');
    assert.ok(result.excluded && result.stale, 'only live, stocked, contested sites qualify');
    assert.deepEqual(result.absent, [0, 0, 0, 0, 0]);
    console.log('Skirmish contact passed', result);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
