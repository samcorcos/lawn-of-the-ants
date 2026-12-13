'use strict';
// node play-browser.cjs [path/to/frontier.html]
// The two tapes are offline test fixtures. Only the animation clock is controlled.
// All orders go through the same keyboard, buttons and field as a desktop player.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const html = resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html'));
const tapes = require('./play-wins.json');
const binary = new WebAssembly.Module(readFileSync(resolve(__dirname, 'target/play.wasm')));

async function race(browser, viewport, rival) {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    let now = 0;
    const pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advanceFrames = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        ms -= dt;
        now += dt;
        for (const fn of pending.splice(0)) fn(now);
      } while (ms > 0);
      return window.state();
    };
  });
  const url = pathToFileURL(html);
  url.searchParams.set('rival', String(rival));
  await page.goto(url.href);
  await page.waitForFunction(() => typeof window.state === 'function', null, { polling: 30 });
  const key = (k) => page.keyboard.press(k);
  async function advance(ms = 0) {
    const s = await page.evaluate((t) => window.advanceFrames(t), ms);
    assert.deepEqual(errors, []);
    return s;
  }
  async function click(id) {
    const target = page.locator('#' + id);
    assert(await target.isVisible(), id + ' missing');
    assert(await target.isEnabled(), id + ' disabled');
    // Playwright waits for animation frames to settle unless force is set.
    await target.click({ force: true });
  }
  async function select(mask) {
    assert(mask > 0 && mask <= 63);
    if (mask === 63) return key('a');
    for (let i = 0; i < 6; i++) if (mask & (1 << i)) await key(String(i + 1));
  }
  async function scout(x, y) {
    await key('s');
    const site = (await advance()).sites.findIndex((p) => p?.x === x && p.y === y);
    if (site >= 0) return click('site' + site);
    const camera = () => page.evaluate(() => window.camera());
    if ((await camera()).w !== 3600) {
      await key('m');
      await advance();
    }
    const cam = await camera();
    const box = await page.locator('#board').boundingBox();
    const u = box.x + (box.width * (x - cam.x)) / cam.w;
    const v = box.y + (box.height * (y - cam.y)) / cam.h;
    assert.equal(
      await page.evaluate(([a, b]) => document.elementFromPoint(a, b)?.id, [u, v]),
      'board',
      'Scout point covered at ' + [x, y],
    );
    await page.mouse.click(u, v);
  }
  async function issue([kind, a, b]) {
    switch (kind) {
      case 0:
        return;
      case 1:
        return scout(a, b);
      case 2:
        return click('plus' + a);
      case 3:
        return click('minus' + a);
      case 4:
        await select(a);
        return click('site' + b);
      case 5:
        await select(a);
        return click('return');
      case 6:
        return click('fund' + a);
      default:
        assert.fail('Unknown command ' + kind);
    }
  }

  // An independent engine instance outside Chromium supplies expected public
  // observations. A dropped or misplaced order must not pass on a lucky win.
  const wasm = new WebAssembly.Instance(binary).exports;
  const wait = [0, 0, 0];
  function compare(actual, label) {
    const bytes = Buffer.from(wasm.memory.buffer, wasm.snapshot(), wasm.size());
    const expected = JSON.parse(bytes.toString());
    for (const field of Object.keys(expected)) {
      assert.deepEqual(
        actual[field],
        expected[field],
        viewport.width + 'px rival ' + rival + ' at tick ' + expected.tick + ' · ' + label + ' · ' + field,
      );
    }
  }
  async function slot(cmd) {
    await issue(cmd);
    await key('Space');
    const state = await advance(2000);
    if (state.result === null) await key('Space');
    wasm.step(...cmd);
    for (let i = 1; i < 60; ++i) wasm.step(...wait);
    compare(state, JSON.stringify(cmd));
    return state;
  }

  wasm.new_game(5, 360, rival, 1);
  const start = await advance(2000);
  assert.equal(start.tick, 720, 'Opening did not wait for player input');
  assert.equal(start.enemy.filter(Boolean).length, rival + 5);
  assert.equal(await page.locator('#red0').textContent(), 5 + rival + ' red');
  assert(await page.locator('#red0').isVisible(), 'Rival strength not visible on North');
  compare(start, 'opening');
  assert(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.documentElement.scrollHeight <= innerHeight,
    ),
    'Page exceeds desktop viewport',
  );
  // Cancel a queued six-worker deployment, then exercise controls that
  // may not be needed by the winning plan. Retry must erase the detour.
  await issue([4, 63, 1]);
  await key('Escape');
  await slot(wait);
  await slot([2, 11, 0]);
  await slot([3, 11, 0]);
  await slot([4, 33, 2]);
  await slot([5, 33, 0]);
  await slot([1, 1800, 840]);
  await slot([1, 1662, 1200]);
  await click('retry');
  wasm.new_game(5, 360, rival, 1);
  let s = await advance(2000);
  compare(s, 'retry');
  const tape = new Map(tapes[rival].map(([tick, ...cmd]) => [tick, cmd]));
  assert(tape.size && tape.size === tapes[rival].length, 'Missing or duplicate orders');
  while (s.result === null && s.tick < 9000) {
    const command = tape.get(s.tick) || wait;
    tape.delete(s.tick);
    s = await slot(command);
  }
  assert.equal(tape.size, 0, 'Unused commands');
  assert.equal(s.result, 1, 'Player did not win');
  assert.equal(s.tick, [2220, 1920][rival]);
  assert(await page.locator('#finish').isVisible(), 'No outcome presented');
  assert.match(await page.locator('#result').innerText(), /your colony wins/i);
  compare(await advance(2000), 'game over');
  await click('again');
  wasm.new_game(5, 360, rival, 1);
  compare(await advance(2000), 'retry after win');
  await click('new');
  await click('fresh');
  const fresh = await advance();
  assert.equal(fresh.tick, 0);
  assert.deepEqual(fresh.scout, fresh.home);
  assert.deepEqual(fresh.food, [24, 0]);
  assert.equal(fresh.result, null);
  assert(!fresh.sites.some(Boolean), 'First contact leaked into a new field');
  await click('pause');
  assert.equal((await advance(2000)).tick, 60);
  await page.close();
  console.log('PASS', viewport.width + '×' + viewport.height, 'player beat rival', rival, 'at tick', s.tick);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1280, height: 720 },
    ])
      for (const rival of [0, 1]) await race(browser, viewport, rival);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
