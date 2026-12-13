'use strict';
// node tactical/depletion.cjs [path/to/tactical.html]
// Playwright + Chromium with WebGL2. The frame clock is controlled, the game is not patched.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const file = resolve(process.argv[2] || resolve(__dirname, '../target/tactical.html'));
const names = ['clover', 'plum', 'fly', 'caterpillar'];

// Win the two opening races through the same controls as grass/campaign.cjs.
// Nightfall stays open long enough to see both protein and plum refills.
const races = [
  { 0: '1', 5: '3', 6: '#plus0', 7: '#plus0', 16: '#brood', 17: '#plus0', 18: '#plus0' },
  { 0: '2', 5: '3', 6: '#plus1', 7: '#plus1', 9: '4', 19: '#brood', 21: '1', 30: '#plus0', 36: '#brood' },
];

// The WebGL ant layer moves independently of the terrain. Hide route labels
// with V, then inspect only the board pixels under the live 3D workers.
function sample() {
  const s = window.state();
  const board = document.getElementById('board');
  const g = board.getContext('2d');
  const transform = g.getTransform();
  const radius = Math.round(22 * transform.a);
  if (window.tacticalMode() !== 'webgl2' || radius < 10) throw Error('Expected live tactical board');
  // Repeated getImageData on the live board can change how Chromium
  // rasterizes subsequent frames. Read an unscaled copy instead so the
  // first and last frames can still be compared byte for byte.
  const reader = document.createElement('canvas');
  reader.width = reader.height = 2 * radius;
  const probe = reader.getContext('2d', { willReadFrequently: true });
  probe.imageSmoothingEnabled = false;
  probe.globalCompositeOperation = 'copy';
  const patches = [0, 1, 2, 3].map((i) => {
    const r = 40 + i * 16;
    const p = transform.transformPoint({ x: s[r], y: s[r + 1] });
    const n = 2 * radius;
    probe.drawImage(board, Math.round(p.x) - radius, Math.round(p.y) - radius, n, n, 0, 0, n, n);
    const crop = probe.getImageData(0, 0, n, n);
    let color = 0, soil = 0;
    for (let j = 0; j < crop.data.length; j += 4) {
      const red = crop.data[j], green = crop.data[j + 1], blue = crop.data[j + 2];
      // Clover leaves, warm plum skin, bluebottle thorax, lime larva.
      const food = i === 0 ? green > red + 4
        : i === 1 ? red > green + 60
        : i === 2 ? green > red + 4 && blue > red + 4
        : green > red + 7 && green > blue + 12;
      if (food) color++;
      if (red > green + 10 && green > blue + 8 && crop.data[j + 3] === 255) soil++;
    }
    return {
      stock: s[r + 2],
      color: color / (n * n),
      soil: soil / (n * n),
      // Retain exact RGBA bytes for comparison within this run. No reference images.
      pixels: btoa(String.fromCharCode(...crop.data)),
    };
  });
  return { time: s[0], end: s[2], patches };
}

async function run(browser) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, offline: true,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.setDefaultTimeout(7000);
  await page.addInitScript(() => {
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => frames.push(callback);
    window.testFrame = (ms) => {
      now += ms;
      for (const callback of frames.splice(0)) callback(now);
    };
  });
  await page.goto(pathToFileURL(file).href);
  const click = async (selector) => {
    // Real hit test. Locator click normally waits on the controlled frame clock.
    const point = await page.locator(selector).evaluate((button) => {
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      if (button.disabled || !button.contains(document.elementFromPoint(x, y)))
        throw Error('Control disabled or obscured: ' + button.textContent);
      return { x, y };
    });
    await page.mouse.click(point.x, point.y);
  };
  const frame = (ms) => page.evaluate((dt) => {
    window.testFrame(dt);
    const s = window.state();
    return [s[0], s[2], s[20], s[22]];
  }, ms);

  for (const [index, orders] of races.entries()) {
    await click('#begin');
    assert.deepEqual(await frame(0), [0, 0, index + 1, 4 + index * 5]);
    let result = 0;
    for (let half = 0; half < 260 && !result; half++) {
      const order = orders[half / 2];
      if (order?.startsWith('#')) await click(order);
      else if (order) await page.keyboard.press(order);
      [, result] = await frame(500);
    }
    assert.equal(result, 1, 'Opening mission ' + (index + 1) + ' failed');
    await click('#actions button:first-child');
  }

  await click('#begin');
  await page.keyboard.press('v');
  assert.deepEqual(await frame(0), [0, 0, 3, 14]);
  assert(await page.locator('#zoom').isHidden(), 'Markings still visible');
  const full = (await page.evaluate(sample)).patches;
  const backend = await page.evaluate(() => {
    const gl = document.querySelector('#swarm').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    return /SwiftShader/i.test(renderer) ? 'SwiftShader' : /Metal/i.test(renderer) ? 'Metal' : 'WebGL2';
  });
  console.log('Worker renderer', backend);
  for (const [i, patch] of full.entries()) {
    assert(patch.stock > 0 && patch.color > 0.1, 'Missing starting ' + names[i]);
  }
  const empty = Array(4).fill(null);
  const events = names.map(() => []);
  let previous = full;
  await page.keyboard.press('3'); // harvest the fly while the opponent collects the caterpillar
  for (let half = 1; half <= 156; half++) {
    if (half === 11) await page.keyboard.press('1');
    await frame(500);
    const { time, end, patches } = await page.evaluate(sample);
    assert.equal(end, 0);
    assert.equal(time, half / 2);
    for (const [i, patch] of patches.entries()) {
      const where = names[i] + ' at ' + time + 's, stock ' + patch.stock;
      // Clover stays rooted when nectar temporarily reaches zero.
      if (i === 0 || patch.stock > 0) {
        assert(patch.pixels === full[i].pixels, 'Missing or altered stocked patch: ' + where);
        if (i && previous[i].stock === 0) events[i].push(['refill', time]);
      } else {
        assert(patch.color < 0.02, 'Food remains on depleted patch: ' + where);
        assert(patch.soil > 0.85, 'Expected exposed soil on ' + where);
        if (previous[i].stock > 0) events[i].push(['empty', time]);
        empty[i] ??= patch.pixels;
        assert(patch.pixels === empty[i], 'Depleted patch flickered: ' + where);
      }
    }
    previous = patches;
  }
  for (const i of [1, 2, 3]) {
    assert.deepEqual(events[i].slice(0, 2).map(([kind]) => kind), ['empty', 'refill'], names[i]);
    console.log(names[i], events[i].map(([kind, time]) => kind + ' ' + time + 's').join(', '));
  }
  assert.deepEqual(errors, []);
  console.log('PASS: all four patch centers checked every 0.5s through Nightfall 78s');
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
