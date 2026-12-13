'use strict';
// node tactical/cuticle.cjs [other/swarm.js] [--metal]
// Fixed poses on the shipping ground. Pixel checks are regression signals,
// not evidence that people can identify a moving worker or its load.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { mkdirSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');

async function sample(page, versions) {
  const ground = readFileSync(resolve(__dirname, 'loam.jpg')).toString('base64');
  return page.evaluate(
    async ({ ground, versions, sunlight }) => {
      const map = Uint8Array.from(atob(sunlight), (c) => c.charCodeAt(0));
      const image = new Image();
      image.src = 'data:image/jpeg;base64,' + ground;
      await image.decode();
      const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
      const n = 96,
        r = n / 2;
      const tile = canvas(n, n).getContext('2d', { willReadFrequently: true });
      const read = () => tile.getImageData(0, 0, n, n).data;
      const luma = (p, i) => 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2];
      const distance = (a, b, i) => Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);
      const mean = (a) => {
        if (!a.length) throw Error('Empty worker, shadow or cargo region');
        return a.reduce((sum, value) => sum + value, 0) / a.length;
      };
      const sheet = canvas(160 + 6 * n * 2, 50 + versions * 4 * n * 2);
      const pen = sheet.getContext('2d');
      pen.imageSmoothingEnabled = false;
      pen.fillStyle = '#222720';
      pen.fillRect(0, 0, sheet.width, sheet.height);
      pen.fillStyle = '#fff9dd';
      pen.font = '16px monospace';
      pen.fillText('2× pixels', 12, 30);
      ['Black', 'Red'].forEach((name, side) =>
        ['Empty', 'Sugar', 'Protein'].forEach((load, k) =>
          pen.fillText(name + ' / ' + load, 173 + (3 * side + k) * n * 2, 30),
        ),
      );
      const rows = [];
      const renderers = window.painters.map((create) => {
        const layer = canvas(1200, 800);
        return { layer, swarm: create(layer, map), gl: layer.getContext('webgl2') };
      });
      const gl = renderers[0].gl;
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      const backend = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
      for (const zoom of [1, 2.25]) {
        for (const [ground, x, y] of [
          ['Meadow', 600, 390],
          ['Shade', 263, 66],
        ]) {
          tile.setTransform(zoom, 0, 0, zoom, r - x * zoom, r - y * zoom);
          tile.drawImage(image, 0, 0, 1200, 800);
          tile.resetTransform();
          const groundPatch = tile.getImageData(0, 0, n, n);
          const soil = groundPatch.data;
          for (const [version, { layer, swarm, gl }] of renderers.entries()) {
            const y0 = 50 + rows.length * n * 2;
            pen.fillText(version ? 'Candidate' : 'Current', 12, y0 + 65);
            pen.fillText(ground, 12, y0 + 93);
            pen.fillText(zoom + '×', 12, y0 + 121);
            const scores = { colony: [], gray: [], black: [], red: [], shadow: [], load: [], type: [] };
            for (let heading = 0; heading < 8; heading++) {
              const angle = (heading * Math.PI) / 4;
              function shot(side, load) {
                // Same frozen pose and heading across loads. Use the small
                // one-unit load and Grass food indices 0 and 2.
                const s = new Float32Array(720);
                const base = side * 360;
                s[base + 9] = 1;
                s.set([x, y, angle, Number(load > 0), load === 2 ? 2 : 0], base + 104);
                swarm.draw(s, x - 600 / zoom, y - 400 / zoom, zoom);
                if (!swarm.ready || gl.getError() !== gl.NO_ERROR) throw Error('Worker draw failed');
                const draw = () => tile.drawImage(layer, 600 - r, 400 - r, n, n, 0, 0, n, n);
                tile.clearRect(0, 0, n, n);
                draw();
                const mask = read();
                tile.putImageData(groundPatch, 0, 0);
                draw();
                if (!heading) pen.drawImage(tile.canvas, 160 + (3 * side + load) * n * 2, y0, n * 2, n * 2);
                return { mask, rgb: read() };
              }
              const pair = [0, 1].map((side) => [0, 1, 2].map((k) => shot(side, k)));
              const [black, red] = pair.map(([self]) => self);
              const colony = [],
                gray = [];
              for (const [side, [self, sugar, protein]] of pair.entries()) {
                const contrast = [],
                  shadow = [],
                  cargo = [],
                  type = [];
                for (let i = 0; i < soil.length; i += 4) {
                  const dx = (((i / 4) % n) + 0.5 - r) / zoom;
                  const dy = (Math.floor(i / 4 / n) + 0.5 - r) / zoom;
                  const u = dx * Math.cos(angle) + dy * Math.sin(angle);
                  const v = dy * Math.cos(angle) - dx * Math.sin(angle);
                  const alpha = self.mask[i + 3];
                  if (alpha >= 240) {
                    contrast.push(Math.abs(luma(soil, i) - luma(self.rgb, i)));
                    // Same opaque area on both profiles, excluding antennae.
                    if (!side && red.mask[i + 3] >= 240 && Math.abs(v) < 3 && u < 8) {
                      colony.push(red.rgb[i] - red.rgb[i + 1] - (black.rgb[i] - black.rgb[i + 1]));
                      gray.push(luma(red.rgb, i) - luma(black.rgb, i));
                    }
                  }
                  // Unpremultiplied shadow tint, excluding antialiased body edges.
                  if (
                    alpha >= 40 &&
                    alpha < 155 &&
                    Math.abs(self.mask[i] - 32) <= 4 &&
                    Math.abs(self.mask[i + 1] - 16) <= 4 &&
                    Math.abs(self.mask[i + 2] - 8) <= 4
                  )
                    shadow.push(luma(soil, i) - luma(self.rgb, i));
                  if (Math.hypot(u - 11.3, v) <= 1.35) {
                    cargo.push(
                      Math.min(distance(self.rgb, sugar.rgb, i), distance(self.rgb, protein.rgb, i)),
                    );
                    type.push(
                      sugar.rgb[i + 1] - sugar.rgb[i + 2] - (protein.rgb[i + 1] - protein.rgb[i + 2]),
                    );
                  }
                }
                scores[side ? 'red' : 'black'].push(mean(contrast));
                scores.shadow.push(mean(shadow));
                scores.load.push(mean(cargo));
                scores.type.push(mean(type));
              }
              scores.colony.push(mean(colony));
              scores.gray.push(mean(gray));
            }
            // Report the weakest mean over headings and both colonies. Units
            // are sRGB code values except load (RGB Euclidean distance).
            const minima = Object.fromEntries(
              Object.entries(scores).map(([k, a]) => [k, +Math.min(...a).toFixed(1)]),
            );
            rows.push({ version, ground, zoom, ...minima });
          }
        }
      }
      document.body.style.margin = '0';
      document.body.append(sheet);
      return { rows, backend };
    },
    { ground, versions, sunlight: readFileSync(resolve(__dirname, 'sunlight.r8')).toString('base64') },
  );
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.argv.includes('--metal') ? ['--use-angle=metal'] : [],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1312, height: 1650 } });
    const candidate = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
    const files = [resolve(__dirname, 'swarm.js')];
    if (candidate) files.push(resolve(candidate));
    for (const path of files) {
      await page.addScriptTag({ path });
      await page.evaluate(() => (window.painters ||= []).push(createSwarm));
    }
    const { rows, backend } = await sample(page, files.length);
    console.log(backend);
    const dir = resolve(__dirname, '../target');
    mkdirSync(dir, { recursive: true });
    await page.locator('canvas').screenshot({ path: resolve(dir, 'cuticle.png') });
    console.table(rows);
    for (const [i, row] of rows.entries()) {
      if (row.version) {
        // Flag major shifts for review. A percent drop alone cannot
        // establish a perceptual regression from a stylized baseline.
        const losses = ['colony', 'gray', 'black', 'red', 'shadow', 'load', 'type'].filter(
          (key) => row[key] < 0.9 * rows[i - 1][key],
        );
        if (losses.length) console.warn(row.ground, row.zoom, 'over 10% lower', losses.join(', '));
      }
      // Loose smoke thresholds catch missing or swapped colors, not a
      // target for art quality, accessibility, or player recognition.
      assert(row.colony > 10 && row.gray > 0, 'Lost red colony cue');
      assert(row.black > 10 && row.red > 10, 'Lost body contrast');
      assert(row.shadow > 2, 'Invisible shadow');
      assert(row.load > 15 && row.type > 10, 'Lost cargo cues');
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
