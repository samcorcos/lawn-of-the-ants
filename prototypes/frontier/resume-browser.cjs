'use strict';
// node resume-browser.cjs [self-contained Second-wave.html]
// The test drives the frame clock and real DOM controls. It never sets
// simulation state other than by the API under test.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/second-wave.html'));

async function open(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.stack));
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    let now = 0;
    const callbacks = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => callbacks.push(fn);
    window.framesFor = (seconds) => {
      for (let i = 0; i < seconds * 2; i++) {
        now += 500;
        for (const fn of callbacks.splice(0)) fn(now);
      }
      return window.state();
    };
  });
  await page.goto(pathToFileURL(file).href + '?start=home&map=18&gap=560');
  await page.waitForFunction(() => !!window.state, null, { polling: 30 });
  assert(await page.evaluate(() => !!window.frontierSave));
  const key = (k) => page.keyboard.press(k);
  const el = (id) => page.locator('#' + id);
  async function click(id) {
    assert(await el(id).isVisible(), id + ' not visible');
    assert(await el(id).isEnabled(), id + ' disabled');
    await el(id).click({ force: true });
  }
  async function frames(seconds = 0.5) {
    const s = await page.evaluate((n) => window.framesFor(n), seconds);
    assert.deepEqual(errors, []);
    return s;
  }
  async function scout(y) {
    const cam = await page.evaluate(() => window.camera());
    const box = await el('board').boundingBox();
    assert.equal(cam.w, 3600);
    await page.mouse.click(box.x + box.width / 2, box.y + (box.height * (y - cam.y)) / cam.h);
  }
  const save = () => page.evaluate(() => JSON.parse(JSON.stringify(window.frontierSave())));
  const restore = async (data) => {
    assert.equal(await page.evaluate((d) => window.frontierRestore(d), data), true);
    assert.deepEqual(await save(), data);
    const state = await frames(2);
    assert.equal(state.tick, data.tick, 'Restored match kept running');
    return state;
  };
  const hud = () =>
    page.evaluate(() => {
      const ids = [
        'score',
        'clock',
        'order',
        'red0',
        'red1',
        'red2',
        'progress0',
        'progress1',
        'progress2',
        'past0',
        'past1',
        'past2',
        'report',
        'selected',
        'speed',
        'resultLine',
        'reconsider',
      ];
      return Object.fromEntries(
        ids.map((id) => {
          const el = document.getElementById(id);
          return [id, [el.textContent, el.hidden]];
        }),
      );
    });
  const slot = async () => {
    await key('.');
    return frames(2);
  };
  return { page, key, el, click, frames, scout, save, restore, hud, slot };
}

async function malformed(ui) {
  const good = await ui.save();
  const state = await ui.frames();
  const hud = await ui.hud();
  const errors = await ui.page.evaluate(() => {
    const src = window.frontierSave();
    const wrong = [
      undefined,
      null,
      0,
      'not JSON',
      [],
      {},
      { ...src, extra: true },
      { ...src, version: 99 },
      { ...src, engine: -1 },
      { ...src, speed: Infinity },
      { ...src, subTick: -1 },
      { ...src, subTick: 1000 },
      { ...src, subTick: '500' },
      { ...src, selection: -1 },
      { ...src, selection: 64 },
      { ...src, tick: 9001 },
      { ...src, tick: 750.5 },
      { ...src, tick: 9000 }, // runs past this loss
      { ...src, startArgs: [5, 360, 0, 1] }, // prelude doesn't allow earlier orders
      { ...src, startArgs: [32, 560, 2, 0] },
      { ...src, startArgs: [1, 1, 2, 0] },
      { ...src, camera: { ...src.camera, z: NaN } },
      { ...src, camera: { ...src.camera, y: -1 } },
      { ...src, overview: { x: 1, y: 1, z: 1, follow: 'false' } },
      { ...src, orders: [[60, 2, 15, 0]] }, // uncharted
      { ...src, orders: [[0, 4, 63, 0]] },
      { ...src, orders: [[60, 6, 0, 0]] },
      {
        ...src,
        orders: [
          [0, 1, 1, 1],
          [0, 1, 2, 2],
        ],
      },
      { ...src, orders: [[30, 1, 1, 1]] },
      {
        ...src,
        orders: [
          [60, 1, 2, 2],
          [0, 1, 2, 2],
        ],
      },
      { ...src, orders: [[src.tick, 1, 1, 1]] },
      { ...src, orders: Array(151).fill([0, 1, 1, 1]) },
      { ...src, pending: [4, 64, 1] },
      { ...src, pending: [1, 3600, 5] },
      { ...src, pending: [2, 2, 9] },
      { ...src, pending: [1, '<b>host</b>', 5] },
      { ...src, pending: [6, 0, 0] },
      { ...src, pending: [4, 7, 2] },
    ];
    let touched = false;
    wrong.push({
      ...src,
      get orders() {
        touched = true;
        return [];
      },
    });
    const errors = [];
    for (const [i, data] of wrong.entries()) {
      try {
        if (window.frontierRestore(data) !== false) errors.push([i, 'accepted']);
      } catch {
        errors.push([i, 'threw']);
      }
    }
    if (touched) errors.push('invoked getter');
    return errors;
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(await ui.frames(), state);
  assert.deepEqual(await ui.hud(), hud);
  assert.deepEqual(await ui.save(), good);
}

async function test(browser) {
  const ui = await open(browser);
  const second = await open(browser);
  assert.deepEqual((await ui.save()).startArgs, [18, 560, 2, 0]);
  await ui.key('m');
  let s = await ui.frames();
  while (s.tick < 1800) {
    const t = s.tick;
    if (t === 0) await ui.scout(1200);
    if (t === 60) await ui.click('plus8');
    if ([180, 240, 360].includes(t)) await ui.click('plus9');
    if (t === 300) await ui.scout(550);
    if (t === 720 || t === 780) {
      for (const id of t === 720 ? '123' : '456') await ui.key(id);
      await ui.click(t === 720 ? 'site1' : 'site0');
    }
    if (t === 1140) await ui.click('fund1');
    if (t === 1260) await ui.click('fund0');
    if (t === 1560) {
      const d = await ui.save();
      assert.equal(s.sites[0].ticks, 116);
      assert.deepEqual(await second.restore(d), s);
      assert.deepEqual(await second.hud(), await ui.hud());
      await malformed(second);
      console.log('PASS stalled match restored across tabs and invalid files rejected');
    }
    s = await ui.slot();
    assert.equal(s.tick, t + 60);
  }
  const checkpoint = await ui.save();
  await ui.click('crew1');
  await ui.click('site0');
  await ui.key('2');
  const queued = await ui.save();
  assert.deepEqual(queued.pending, [4, 7, 0]);
  assert.equal(queued.selection, 2);
  assert.deepEqual(await second.restore(queued), s);
  assert.deepEqual(await second.hud(), await ui.hud());
  // Fresh win and its restored continuation must agree on all public data.
  for (const session of [ui, second]) await session.key('Space');
  const win = await ui.frames(22);
  assert.equal(win.result, 1);
  assert.equal(win.tick, 2199);
  assert.deepEqual(await second.frames(22), win);
  assert.deepEqual(await second.hud(), await ui.hud());
  const won = await ui.save();
  await second.click('again');
  assert.equal((await second.frames()).tick, 0);
  assert.deepEqual(await second.restore(won), win);
  assert(await second.el('finish').isVisible());
  assert(await second.el('reconsider').isHidden());
  console.log('PASS pending rescue survives transfer, same win at tick 2199 and restored end dialog');

  await ui.restore(checkpoint);
  await ui.key('Space');
  const loss = await ui.frames(22);
  assert.equal(loss.tick, 2400);
  assert.equal(loss.result, -1);
  assert.deepEqual(await second.restore(await ui.save()), loss);
  assert.deepEqual(await second.hud(), await ui.hud());
  await second.key('Escape');
  assert(await second.el('finish').isHidden());
  assert.equal(await second.el('pause').innerText(), 'Results');
  await second.click('pause');
  assert(await second.el('finish').isVisible());
  assert.deepEqual(await second.frames(), loss);
  for (const h of [ui, second]) await h.click('reconsider');
  const origin = await ui.frames();
  assert.equal(origin.tick, 1560);
  assert.deepEqual(await second.frames(), origin);
  assert.deepEqual(await second.hud(), await ui.hud());
  assert(!Object.hasOwn(origin, 'final'));
  assert.deepEqual(await ui.save(), await second.save());
  for (let t = 1560; t < 1800; t += 60) await second.slot();
  await second.click('crew1');
  await second.click('site0');
  await second.key('Space');
  assert.deepEqual(await second.frames(22), win);
  console.log('PASS loss restored with rewind to 1560 and corrected win');

  await ui.click('new');
  await ui.click('rush');
  let opening = await ui.frames();
  assert.equal(opening.tick, 720);
  assert.deepEqual(await second.restore(await ui.save()), opening);
  const initial = await ui.save();
  for (const id of [0, 1, 4, 5, 6, 7, 8]) {
    const variant = { ...initial, startArgs: [5, 360, id, 1] };
    const state = await second.restore(variant);
    assert.equal(state.tick, 720);
    assert.equal(state.result, null);
    await second.click('retry');
    assert.deepEqual(await second.frames(), state);
  }
  await ui.key('f');
  await ui.key('Space');
  await ui.frames(0.5);
  await ui.key('Space');
  await ui.click('speed');
  await ui.key('m');
  await ui.click('all');
  await ui.click('site0');
  await ui.key('1');
  await ui.frames();
  const half = await ui.save();
  assert.equal(half.tick, 735);
  assert.deepEqual(half.pending, [4, 63, 0]);
  assert.equal(half.speed, 2);
  assert(half.overview.follow);
  assert.deepEqual(await second.restore(half), await ui.frames());
  for (const session of [ui, second]) {
    await session.key('m');
    await session.frames();
  }
  assert.deepEqual(await ui.save(), await second.save());
  for (const session of [ui, second]) await session.key('Space');
  const next = await ui.frames(1);
  assert.equal(next.tick, 795);
  assert.deepEqual(await second.frames(1), next);
  assert(next.workers.every((w) => w.order === 2));
  await second.click('retry');
  assert.deepEqual(await second.frames(), opening);
  console.log('PASS all seven preludes, queued order mid-turn, overview/follow, speed and retry');
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await test(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
