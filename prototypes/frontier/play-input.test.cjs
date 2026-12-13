'use strict';
// node play-input.test.cjs [path/to/frontier.html]
// Use real pointer input. Only the frame clock is controlled. A second
// engine receives the intended commands independently, without a win tape.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const html = resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html'));
const binary = new WebAssembly.Module(readFileSync(resolve(__dirname, 'target/play.wasm')));

async function exercise(browser, canvas) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.stack));
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frames.push(fn);
    window.advanceFrames = (ms) => {
      do {
        const dt = Math.min(500, ms);
        now += dt;
        ms -= dt;
        for (const fn of frames.splice(0)) fn(now);
      } while (ms > 0);
      return window.state();
    };
  });
  const url = pathToFileURL(html);
  url.searchParams.set('rival', '0');
  if (canvas) url.searchParams.set('canvas', '1');
  await page.goto(url.href);
  await page.waitForFunction(() => typeof window.state === 'function', null, { polling: 30 });
  const mode = await page.evaluate(() => window.renderMode());
  if (canvas) assert.equal(mode, 'canvas');
  const engine = new WebAssembly.Instance(binary).exports;
  engine.new_game(5, 360, 0, 1);
  async function check(ms = 0, ticks = 0, command = [0, 0, 0]) {
    for (let i = 0; i < ticks; i++) engine.step(...(i === 0 ? command : [0, 0, 0]));
    const start = engine.snapshot();
    const expected = JSON.parse(Buffer.from(engine.memory.buffer, start, engine.size()).toString());
    const state = await page.evaluate((dt) => window.advanceFrames(dt), ms);
    assert.deepEqual(errors, []);
    for (const field of Object.keys(expected)) {
      assert.deepEqual(state[field], expected[field], mode + ' tick ' + expected.tick + ' · ' + field);
    }
    return state;
  }
  const camera = () => page.evaluate(() => window.camera());
  const key = (k) => page.keyboard.press(k);
  async function screen(x, y) {
    const c = await camera();
    const r = await page.locator('#board').boundingBox();
    const point = [r.x + ((x - c.x) * r.width) / c.w, r.y + ((y - c.y) * r.height) / c.h];
    assert.equal(
      await page.evaluate(([u, v]) => document.elementFromPoint(u, v)?.id, point),
      'board',
      'Field occluded at ' + [x, y],
    );
    return point;
  }
  async function click({ x, y }, button = 'left') {
    await page.mouse.click(...(await screen(x, y)), { button });
    await check();
  }
  async function drag(a, b, button = 'left') {
    const from = await screen(...a),
      to = await screen(...b);
    await page.mouse.move(...from);
    await page.mouse.down({ button });
    await page.mouse.move(...to, { steps: 5 });
    await check();
    await page.mouse.up({ button });
    await check();
  }
  async function selected(ids) {
    const pressed = await page
      .locator('#team button[aria-pressed="true"]')
      .evaluateAll((els) => els.map((el) => Number(el.id.slice(6)) + 1));
    assert.deepEqual(pressed, ids);
    assert.equal(await page.locator('#scout').getAttribute('aria-pressed'), String(!ids.length));
  }
  const order = () => page.locator('#order').textContent();
  async function centered([x, y]) {
    const c = await camera();
    assert(Math.abs(c.x + c.w / 2 - x) < 1 && Math.abs(c.y + c.h / 2 - y) < 1);
  }

  const opening = await check(500);
  assert.equal(opening.tick, 720);
  const [north, center, south] = opening.sites;
  // Fog, contacts and all worker positions are part of every state check.
  const initial = await camera();
  await page.mouse.move(...(await screen(1800, 1200)));
  await page.mouse.wheel(0, -100);
  await page.waitForFunction((z) => window.camera().z > z, initial.z, { polling: 20 });
  await check();
  const zoomed = await camera();
  assert(zoomed.w < initial.w);
  await drag([2050, 1350], [1800, 1100], 'middle');
  const panned = await camera();
  assert(panned.x > zoomed.x + 240 && panned.y > zoomed.y + 240);
  await selected([]);
  await key('m');
  await check();
  assert.equal((await camera()).w, 3600);
  await key('m');
  await check();
  assert.deepEqual(await camera(), panned, 'M must return to the same inspection view');
  const mini = await page.locator('#mini').boundingBox();
  assert(mini, 'No field overview when zoomed in');
  await page.mouse.click(mini.x + 0.9 * mini.width, mini.y + 0.1 * mini.height);
  await check(500);
  assert((await camera()).x > panned.x + 500, 'Minimap did not pan into fog');
  await key('f');
  await check(500);
  await centered(opening.scout);
  await key('m');
  await check();
  const overview = await camera();
  assert.equal(overview.w, 3600);
  assert.equal(overview.h, 2400);
  await screen(450, 2150); // The minimap must not block the lower left at full scale.
  // Use the visible formation in this fixed opening. The second worker
  // sits just above the first, while the fourth passes the home badge.
  await click({ x: 1116, y: 1744 });
  await selected([2]);
  await click({ x: 550, y: 1583 });
  await selected([4]);

  // A paused single-worker North order is superseded by a reverse box
  // drag around exactly workers one and two, then right-clicking South.
  await click({ x: 1137, y: 1789 });
  await selected([1]);
  await click(north);
  await selected([]);
  assert.match(await order(), /Queued.*1 to North/);
  await drag([1190, 1840], [1030, 1710]);
  await selected([1, 2]);
  assert.deepEqual(await camera(), overview, 'Box selection panned the view');
  await click(south, 'right');
  assert.match(await order(), /Queued.*2 to South/);
  await check(1500);
  await key('Space');
  const leaving = await check(500, 15, [4, 3, 2]);
  assert.deepEqual(
    leaving.workers.map((w) => w.order),
    [4, 4, 0, 0, 0, 0],
  );
  assert(leaving.workers[1].loaded, 'Second worker abandoned a load');

  // While running, replace Center with North before the next 60-tick slot.
  // At tick 780 the order is still pending. Only worker five changes at 781.
  await click(leaving.workers[4]);
  await selected([5]);
  await click(center, 'right');
  assert.match(await order(), /Queued.*1 to Center/);
  const halfway = await check(500, 15);
  await click(halfway.workers[4]);
  await selected([5]);
  await click(north);
  assert.match(await order(), /Queued.*1 to North/);
  const before = await check(1000, 30);
  assert.equal(before.tick, 780);
  assert.equal(before.workers[4].order, 0);
  const after = await check(34, 1, [4, 16, 0]);
  assert.deepEqual(
    after.workers.map((w) => w.order),
    [4, 4, 0, 0, 2, 0],
  );

  // Follow an actual moving scout. Camera movement must not reveal more
  // terrain than the reference simulation sees after this single command.
  await click(south, 'right');
  await key('f');
  await check(1966, 59);
  const moving = await check(1000, 30, [1, south.x, south.y]);
  assert(moving.scout[1] > opening.scout[1]);
  await centered(moving.scout);
  await page.close();
  console.log('PASS', mode, 'pointer masks, both queue replacements, zoom, pan, follow and fog parity');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const canvas of [false, true]) await exercise(browser, canvas);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
