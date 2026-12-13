// node follow_check.cjs [path/to/planters.html]. Set SHOTS to an existing directory for captures.
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/planters.html'));
const capture = process.env.SHOTS;
const orders = {
  0: [700, 700],
  1: '+clover',
  2: '+fly',
  3: '+fly',
  4: [1800, 640],
  5: '+fly',
  6: '+fly',
  11: [1760, 2100],
  15: 'north',
  18: 'caterpillar',
  19: '+caterpillar',
  20: '+plum',
  31: '+caterpillar',
  43: '+plum',
  45: [600, 200],
  47: '+plum',
  49: '+clover',
  53: 'fly',
  61: '+plum',
};
async function open(browser, viewport) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, offline: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(3000);
  await page.addInitScript(() => {
    let now = 0,
      callbacks = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => callbacks.push(fn);
    window.frameForTest = (ms) => {
      do {
        const dt = Math.min(500, ms);
        now += dt;
        ms -= dt;
        const current = callbacks;
        callbacks = [];
        for (const fn of current) fn(now);
      } while (ms > 0 && !window.state()[2]);
      const s = window.state(),
        cam = window.camera();
      const elem = (id) => document.getElementById(id);
      const rect = (id) => elem(id).getBoundingClientRect();
      const board = rect('board');
      const x = board.left + ((s[296] - cam.x) * board.width) / cam.w;
      const y = board.top + ((s[297] - cam.y) * board.height) / cam.h;
      const inside = x >= board.left && x <= board.right && y >= board.top && y <= board.bottom;
      // 24 world pixels of ring, plus the four ticks and their dark stroke.
      // Also test pointer-transparent badges skipped by elementFromPoint.
      const radius = (31 * Math.max(0.78, cam.z) * board.width) / 1200;
      const hit = ['area', 'controls', 'toast', 'mini'].filter((id) => {
        const r = rect(id);
        // A ring already clipped by the canvas cannot be hidden by a
        // neighboring panel that is entirely outside that canvas.
        if (
          r.right <= board.left ||
          r.left >= board.right ||
          r.bottom <= board.top ||
          r.top >= board.bottom
        )
          return false;
        return (
          Math.hypot(Math.max(0, r.left - x, x - r.right), Math.max(0, r.top - y, y - r.bottom)) < radius
        );
      });
      const label = labelHit(s[296], s[297], cam);

      const clipped =
        Math.min(x - board.left, board.right - x, y - board.top, board.bottom - y) + 1 < radius;
      return {
        s: Array.from(s),
        cam,
        inside,
        clipped,
        hit,
        label,
        follow: elem('follow').classList.contains('active'),
        px: [Math.round(x), Math.round(y)],
      };
    };
  });
  await page.goto(pathToFileURL(file).href);
  async function click(id) {
    const target = page.locator('#' + id);
    assert(await target.isEnabled(), id + ' disabled');
    const point = await target.evaluate((e) => {
      if (e.closest('#scroll')) e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect(),
        x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      if (!e.contains(document.elementFromPoint(x, y))) throw Error(e.id + ' center is covered');
      return { x, y };
    });
    await page.mouse.click(point.x, point.y);
  }
  async function frame(ms = 0) {
    const f = await page.evaluate((ms) => window.frameForTest(ms), ms);
    assert.deepEqual(errors, []);
    return f;
  }
  async function key(k) {
    await page.keyboard.press(k);
    return frame();
  }
  async function shot(tag) {
    if (capture) await page.screenshot({ path: resolve(capture, viewport.width + '-' + tag + '.png') });
  }
  await click('begin');
  await frame();
  return { page, click, frame, key, shot };
}

function patch(s, name) {
  const kind = ['clover', 'plum', 'fly', 'caterpillar'].indexOf(name);
  const base = s[553] === 3 ? 555 : 27;
  const distance = (i) => Math.hypot(s[i] - s[base], s[i + 1] - s[base + 1]);
  const candidates = Array.from({ length: 16 }, (_, i) => 40 + 16 * i).filter(
    (i) => s[i + 4] && s[i + 2] && s[i + 10] === kind,
  );
  assert(candidates.length, 'undiscovered ' + name);
  return (candidates.sort((a, b) => distance(a) - distance(b))[0] - 40) / 16;
}

async function race(browser, viewport, expected) {
  const { page, frame, click, key, shot } = await open(browser, viewport);
  const snapshots = [],
    alerts = [];
  const move = !!expected;
  let carried = 0,
    jumps = 0,
    firstLoad = 0,
    f;
  const levels = new Set();
  async function check(f) {
    const { s, cam, label, hit } = f;
    assert(f.follow && f.inside, 'lost follow at tick ' + s[30]);
    if (s[296] >= cam.w / 2 && s[296] <= 3600 - cam.w / 2) assert.equal(cam.x, s[296] - cam.w / 2);
    if (s[297] >= cam.h / 2 && s[297] <= 2400 - cam.h / 2) assert.equal(cam.y, s[297] - cam.h / 2);
    if (s[299] > 0 && s[301] === 2 && s[553] === 2) {
      carried++;
      levels.add(cam.z);
      if (carried === 1) await shot('loaded');
    }
    if (hit.length || label >= 0 || f.clipped) {
      if (!alerts.length) await shot('overlap');
      alerts.push([s[30], cam.z, f.px, hit, label, f.clipped]);
    }
  }
  try {
    await key('-');
    f = await key('-');
    assert.equal(f.cam.w, 3600);
    while (!f.s[2] && f.s[30] < 9000) {
      const { s, cam } = f,
        t = s[30] / 30;
      const order = orders[t];
      if (Array.isArray(order)) {
        assert.equal(cam.w, 3600);
        const r = await page.locator('#board').boundingBox();
        await page.mouse.click(r.x + (order[0] * r.width) / 3600, r.y + (order[1] * r.height) / 2400);
      } else if (order === 'north') await click('found0');
      else if (order)
        await click((order.startsWith('+') ? 'plus' : 'send') + patch(s, order.replace('+', '')));
      else if (Number.isInteger(t) && s[17] && s[553] === 3) await click('brood');
      if (move && t === 18) {
        f = await key('f');
        await key('=');
        f = await key('=');
        assert.equal(f.cam.z, 2);
      }
      if (move && t >= 18 && t < 41) {
        // Leave each intermediate scale visible for 0.6 seconds as the scout
        // carries food. The camera actions themselves consume no time.
        if (s[299] && s[301] === 2 && s[553] === 2 && !jumps) {
          if (!firstLoad) firstLoad = s[30];
          const elapsed = s[30] - firstLoad;
          if (elapsed <= 126 && elapsed % 18 === 0) {
            f = await key(elapsed < 72 ? '-' : '=');
            if (f.cam.z === 1 / 3) await shot('yard');
          }
          if (elapsed === 144) {
            for (const k of ['g', 'h', 'mini']) {
              if (k === 'mini') {
                const m = await page.locator('#mini').boundingBox();
                await page.mouse.click(m.x + m.width * 0.94, m.y + m.height * 0.1);
                f = await frame();
              } else f = await key(k);
              assert(!f.follow);
              if (k === 'mini') assert(!f.inside, 'did not lose the scout after pan');
              f = await key('f');
              jumps++;
              await check(f);
            }
            await key('=');
            f = await key('=');
          }
        }
        await check(f);
      }
      if (move && t === 41) {
        await key('h');
        await key('-');
        f = await key('-');
      }
      const ms = t >= 18 && t < 41 ? 200 : 1000;
      f = await frame(ms);
      if (!move) assert.equal(f.cam.w, 3600);
      if (expected) {
        const prior = expected[snapshots.length];
        const mismatch = f.s.findIndex((n, i) => !Object.is(n, prior[i]));
        assert.equal(mismatch, -1, 'camera changed state at ' + f.s[30]);
      }
      snapshots.push(f.s);
    }
    assert.equal(f.s[2], 1);
    assert(f.s[557] > 0 && f.s[558] > 0);
    console.log(
      viewport.width,
      move ? 'moving' : 'static',
      f.s[0],
      'daughter',
      f.s[557],
      f.s[558],
      snapshots.length,
      'samples',
      carried,
      'carrying',
      jumps,
      'relocks',
      levels.size,
      'levels',
      alerts.length,
      'conflicts',
      alerts.slice(0, 4),
    );
    if (move) {
      assert.equal(snapshots.length, expected.length);
      assert.equal(jumps, 3);
      assert.equal(levels.size, 5);
    }
    return { snapshots, alerts };
  } finally {
    await page.close();
  }
}

async function edge(browser, viewport) {
  const { page, frame, key, shot } = await open(browser, viewport);
  const hits = new Set();
  let clipped = 0;
  try {
    await key('=');
    await key('=');
    for (const [dir, n] of [
      ['a', 8],
      ['w', 16],
      ['d', 46],
      ['s', 31],
      ['a', 46],
    ]) {
      await page.keyboard.down(dir);

      for (let i = 0; i < n; i++) {
        const f = await frame(500);
        assert(f.follow && f.inside);
        assert(!f.s[2], 'race ended before perimeter sweep');
        if (f.clipped) clipped++;
        for (const id of f.hit)
          if (!hits.has(id)) {
            hits.add(id);
            await shot(id);
            console.log(
              viewport.width,
              id,
              'tick',
              f.s[30],
              'world',
              f.s.slice(296, 298),
              'screen',
              f.px,
            );
          }
      }
      await page.keyboard.up(dir);
      if (dir === 'w') await shot('corner');
      // Follow through zoom changes against all four map boundaries.
      for (const k of ['-', '-', '-', '-', '=', '=', '=', '=']) {
        const f = await key(k);
        assert(f.follow && f.inside);
        if (f.clipped) clipped++;
        for (const id of f.hit) hits.add(id);
      }
    }
    console.log(viewport.width, 'edge sweep', clipped, 'ring clips', [...hits]);
    return { hits, clipped };
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  try {
    const results = await Promise.all(
      [
        { width: 1440, height: 900 },
        { width: 1920, height: 1080 },
      ].map(async (viewport) => {
        const [base, perimeter] = await Promise.all([race(browser, viewport), edge(browser, viewport)]);
        const moving = await race(browser, viewport, base.snapshots);
        const { hits, clipped } = perimeter;
        return hits.size + clipped + moving.alerts.length;
      }),
    );
    assert.deepEqual(results, [0, 0], 'followed scout covered or clipped');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
