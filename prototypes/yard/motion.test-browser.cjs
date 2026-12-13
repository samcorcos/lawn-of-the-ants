'use strict';
// Run after python3 build.py, with or without --swarm. Real pointer, keyboard,
// and sidebar orders. Control the frame clock and observe calls into Rust.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function play(browser, file, reduce) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    reducedMotion: reduce ? 'reduce' : 'no-preference',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    const queue = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => queue.push(fn);
    window.paint = (ms) => {
      now += ms;
      for (const fn of queue.splice(0)) fn(now);
    };
    // Pass each input through to the unmodified bundled WebAssembly instance.
    window.commands = [];
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
      construct(target, args) {
        const instance = Reflect.construct(target, args);
        const exports = { ...instance.exports };
        for (const name of ['step', 'step_skirmish']) {
          if (exports[name])
            exports[name] = (...order) => {
              commands.push([name, ...order]);
              return instance.exports[name](...order);
            };
        }
        return { exports };
      },
    });
  });
  const [name, query = ''] = file.split('?');
  const url = pathToFileURL(resolve(__dirname, 'target', name));
  url.search = query;
  if (name.startsWith('skirmish')) url.searchParams.set('yard', '8');
  await page.goto(url.href);
  const prefers = (value) =>
    page.waitForFunction((v) => document.documentElement.dataset.reducedMotion === String(v), value, {
      polling: 20,
    });
  const draw = (ms = 0) => page.evaluate((ms) => paint(ms), ms);
  const click = (id) => page.locator('#' + id).click({ force: true });
  const state = () => page.evaluate(() => ({ camera: camera(), snapshot: Array.from(window.state()) }));
  await prefers(reduce);
  if (!name.startsWith('skirmish')) await click('begin');
  await draw();
  const { camera, snapshot } = await state();
  const slot = Array.from({ length: 16 }, (_, i) => i).find((i) => snapshot[44 + i * 16]);
  assert.notEqual(slot, undefined);
  const k = 40 + 16 * slot;
  const rect = await page.locator('#board').boundingBox();
  await page.mouse.click(
    rect.x + ((snapshot[k] - camera.x) * rect.width) / camera.w,
    rect.y + ((snapshot[k + 1] - camera.y) * rect.height) / camera.h,
  );
  await draw(250);
  await click('plus' + slot);
  await draw(500);
  const outbound = await state();
  assert.equal(outbound.snapshot[300], slot);
  assert.equal(outbound.snapshot[k + 5], 1);
  assert(outbound.snapshot[k + 6] > 0);
  await page.keyboard.press('Space');
  await draw();

  // Live system changes must repaint a paused field without moving the
  // camera, queuing an order, or changing the underlying snapshot.
  const pixels = () =>
    page.evaluate(async () => {
      const c = document.getElementById('board');
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
    });
  const before = await pixels();
  for (const v of [!reduce, reduce]) {
    await page.emulateMedia({ reducedMotion: v ? 'reduce' : 'no-preference' });
    await prefers(v);
    await draw(250);
    assert.deepEqual(await state(), outbound);
    if (v === reduce) assert.deepEqual(await pixels(), before);
    else assert.notDeepEqual(await pixels(), before);
  }
  await page.keyboard.press('=');
  await draw();
  const zoomed = await state();
  assert(zoomed.camera.z > camera.z);
  await page.keyboard.press('Space');
  await page.keyboard.down('d');
  await draw(250);
  await page.keyboard.up('d');
  const moved = await state();

  // Hold the observation constant and vary only decorative time. Probe
  // after the last input since drawing labels also updates their hit bounds.
  const result = await page.evaluate(
    ({ camera, snapshot, slot }) => {
      const c = document.createElement('canvas');
      c.width = 1200;
      c.height = 800;
      const g = c.getContext('2d');
      const stable = (fn) => {
        const sample = (t) => {
          g.clearRect(0, 0, c.width, c.height);
          g.save();
          g.translate(-camera.x, -camera.y);
          fn(g, snapshot, t, camera, slot);
          g.restore();
          return c.toDataURL();
        };
        return sample(0.1) === sample(1.4);
      };
      return { orders: commands, routes: stable(drawRoutes), labels: stable(drawLabels) };
    },
    { ...outbound, slot },
  );
  assert.equal(result.orders.length, moved.snapshot[30]);
  assert.equal(result.routes, reduce);
  assert.equal(result.labels, reduce);
  assert(result.orders.some(([, x, y]) => x >= 0 && y >= 0));
  assert(result.orders.some(([, , , a]) => a === 1 + slot));
  assert.deepEqual(errors, []);
  await page.close();
  return { outbound, zoomed, moved, orders: result.orders };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const file of [
      'yard.html',
      'planters.html',
      'crews.html',
      'skirmish.html',
      'skirmish.html?canvas=1',
    ]) {
      const normal = await play(browser, file, false);
      const reduced = await play(browser, file, true);
      assert.deepEqual(reduced, normal, file + ' changed the race under reduced motion');
      console.log(
        'PASS',
        file,
        normal.orders.length,
        'identical input ticks, live toggle, steady labels and routes',
      );
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
