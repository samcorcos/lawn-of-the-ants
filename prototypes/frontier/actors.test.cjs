'use strict';
// Run after play.py. Check the packed WebGL upload with actual public WASM
// observations, then isolate the sight boundaries with small contact fixtures.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');

function march() {
  const wasm = new WebAssembly.Instance(
    new WebAssembly.Module(readFileSync(join(__dirname, 'target/play.wasm'))),
  ).exports;
  const orders = new Map(require('./play-wins.json')[1].map(([t, ...cmd]) => [t, cmd]));
  const frames = [];
  wasm.new_game(5, 360, 1, 1);
  for (let t = 720; t <= 1442; t++) {
    if (t >= 1437) {
      const ptr = wasm.snapshot();
      const s = JSON.parse(Buffer.from(wasm.memory.buffer, ptr, wasm.size()));
      assert.equal(s.tick, t);
      assert.equal(s.enemy.filter(Boolean).length, 6);
      frames.push(s);
    }
    wasm.step(...(orders.get(t) ?? [0, 0, 0]));
  }
  return frames;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.argv.includes('--metal') ? ['--use-angle=metal'] : [],
  });
  try {
    const page = await browser.newPage({ offline: true });
    await page.goto(pathToFileURL(join(__dirname, 'target/frontier.html')).href);
    await page.addScriptTag({ path: join(__dirname, 'actors.js') });
    const results = await page.evaluate((frames) => {
      const ctx = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 }).getContext(
        '2d',
      );
      const cam = { x: 1200, y: 760, z: 1, w: 1200, h: 800 };
      ctx.translate(-cam.x, -cam.y);
      let rows;
      const original = WebGL2RenderingContext.prototype.texSubImage2D;
      WebGL2RenderingContext.prototype.texSubImage2D = function (...args) {
        const [, , , , width, count, , , poses] = args;
        rows = Array.from({ length: count }, (_, i) =>
          Array.from(poses.subarray(4 * width * i, 4 * width * (i + 1))),
        );
        return original.apply(this, args);
      };
      const draw = makeActors(ctx.canvas);
      function read(s) {
        rows = null;
        const before = JSON.stringify(s);
        draw(ctx, s, cam);
        if (draw.mode() !== 'webgl2' || !rows) throw Error('Missing pose upload');
        if (JSON.stringify(s) !== before) throw Error('Renderer changed the public state');
        const red = rows.filter((row) => row[4] === 1);
        if (red.length !== s.enemy.filter(Boolean).length) throw Error('Outdated rival count');
        if (red.some((row) => row[5] !== 0)) throw Error('Unknown rival load');
        return red;
      }
      const toes = (row) => Array.from({ length: 6 }, (_, i) => row.slice(28 + i * 24, 31 + i * 24));
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      const path = frames.map(read);
      const facing = path.slice(1).every((group) => group.every((row) => row[3] > 0.999));
      const stepping = path
        .slice(2)
        .every((group, i) => group.every((row, j) => !same(toes(row), toes(path[i + 1][j]))));
      const paused = same(path.at(-1), read(frames.at(-1)));
      const rewound = same(path[0], read(frames[0]));
      draw.reset();
      const replay = same(path, frames.map(read));

      // A stationary reference has the common resting toe positions.
      const rest = toes(path[0][0]);
      const sample = (tick, scout, ...workers) =>
        read({
          ...frames[0],
          tick,
          enemy: [scout, ...workers, ...Array(6 - workers.length).fill(null)],
        });
      const still = (poses) => poses.every((row) => same(toes(row), rest));
      const a = [1800, 1050],
        b = [1800, 1054],
        c = [1800, 1058];
      draw.reset();
      sample(10, null, a);
      const forward = !still(sample(11, null, b));
      sample(12, null);
      const reentry = still(sample(13, null, c));
      const skipped = still(sample(15, null, b));
      const gathered = still(sample(16, null, a, a));
      const split = still(sample(17, null, b, b, b));
      sample(18, null, a, b);
      const crossing = still(sample(19, null, b, a));
      const far = still(sample(20, null, [1800, 1060]));
      sample(21, a);
      const scout = !still(sample(22, [1800, 1056]));
      draw.reset();
      const restarted = still(sample(23, c));
      sample(24, null, a, [1830, 1050]);
      const repacked = still(sample(25, null, [1833, 1050]));
      const east = sample(26, null, [1836, 1050]);
      const newMarch = !still(east) && east[0][2] > 0.999;
      const stopped = still(sample(27, null, [1836, 1050]));
      const nurse = structuredClone(frames[0]);
      nurse.sites[0].nurse = 1;
      read(nurse);
      return {
        facing,
        stepping,
        paused,
        rewound,
        replay,
        forward,
        reentry,
        skipped,
        gathered,
        split,
        crossing,
        far,
        scout,
        restarted,
        repacked,
        newMarch,
        stopped,
        hiddenNurse: draw.centers()[1] === null,
      };
    }, march());
    for (const [key, passed] of Object.entries(results)) assert.ok(passed, key);
    console.log('PASS · visible march, redraws and contact boundaries', results);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
