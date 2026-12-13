'use strict';
// Usage: node resume.cjs [path/to/lawn.html], with Playwright available via NODE_PATH.
// Drive real UI controls. Only the embedded game's animation clock is under test control.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const fs = require('node:fs');

const game = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));
const qa = resolve(process.env.QA_OUT || resolve(__dirname, 'target/qa'));

function compare(now, expected, step) {
  const mismatch = now.s.findIndex((n, i) => !Object.is(n, expected.s[i]));
  assert.equal(
    mismatch,
    -1,
    step + ' changed snapshot[' + mismatch + '] from ' + expected.s[mismatch] + ' to ' + now.s[mismatch],
  );
  assert.deepEqual(now.ui, expected.ui, step + ' changed the client view');
}

async function run(browser, viewport, restore) {
  const test = viewport.width + (restore ? '-restore' : '-control');
  const errors = [];
  // Separate browser contexts prevent the reference run from sharing save data.
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(6000);
  page.on('pageerror', (err) => errors.push(err.stack));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 240));
  });
  page.on('requestfailed', (req) =>
    errors.push(req.url().slice(0, 120) + ' ' + req.failure().errorText),
  );
  await page.addInitScript(() => {
    if (window === window.top) return;
    let now = 0;
    let next = [];
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => next.push(callback);
    window.advance = (millis) => {
      while (millis > 0) {
        const dt = Math.min(500, millis);
        now += dt;
        millis -= dt;
        const pending = next;
        next = [];
        for (const callback of pending) callback(now);
      }
    };
  });
  const shot = (name) =>
    page.screenshot({ path: resolve(qa, 'campaign-' + test + '-' + name + '.png') });
  const frame = page.frameLocator('#play');
  const click = async (id) => {
    const button = frame.locator('#' + id);
    assert(await button.isEnabled(), id + ' disabled');
    await button.click({ force: true });
  };
  const capture = async (ms = 0) => {
    assert.deepEqual(errors, []);
    const snap = await page.locator('#play').evaluate((iframe, ms) => {
      const w = iframe.contentWindow;
      const el = (id) => w.document.getElementById(id);
      w.advance(ms);
      const s = Array.from(w.state());
      const transform = el('board').getContext('2d').getTransform();
      return {
        s,
        ui: {
          speed: el('speed').textContent,
          fallback: el('fallback').value,
          camera: [transform.a, transform.d, transform.e, transform.f],
          zoom: el('zoom').textContent,
          selected: Array.from({ length: 4 }, (_, i) => el('lead' + i).style.color),
          stores: ['a3', 'a4', 'b3', 'b4'].map((id) => el(id).textContent),
          paused: el('pause').textContent,
          audio: el('audio').textContent,
          waiting: w.colonyLens.read().waiting,
        },
      };
    }, ms);
    assert.equal(snap.s.length, 720);
    assert(snap.s.every(Number.isFinite));
    return snap;
  };
  const layout = async (ids, inside = false) => {
    const failures = await page.evaluate(
      ([ids, inside]) => {
        const w = inside ? document.querySelector('#play').contentWindow : window;
        const doc = w.document;
        const failures = [];
        if (doc.documentElement.scrollWidth > w.innerWidth + 1) failures.push('horizontal overflow');
        for (const id of ids) {
          const b = doc.getElementById(id)?.getBoundingClientRect();
          if (
            !b ||
            !b.width ||
            !b.height ||
            b.left < -1 ||
            b.top < -1 ||
            b.right > w.innerWidth + 1 ||
            b.bottom > w.innerHeight + 1
          )
            failures.push(id);
        }
        return failures;
      },
      [ids, inside],
    );
    assert.deepEqual(failures, [], test + ' clipped or missing controls');
  };
  const launch = async () => {
    await page.locator('#launch').waitFor({ state: 'visible' });
    await layout(['launch']);
    await page.locator('#launch').click();
    await frame.locator('#board').waitFor({ state: 'visible' });
    await page.waitForFunction(() => {
      const w = document.querySelector('#play')?.contentWindow;
      return (
        typeof w?.state === 'function' && typeof w.advance === 'function' && w.state().length === 720
      );
    });
    await layout(['play']);
    await layout(
      ['board', 'speed', 'zoom', 'pause', 'reset', 'map', 'fallback', 'brood', 'lead0', 'plus3'],
      true,
    );
    return capture(500);
  };
  const reload = async (checkpoint) => {
    await click('map');
    await page.locator('#launch').waitFor({ state: 'visible' });
    await page.reload();
    const restored = await launch();
    compare(restored, checkpoint, 'restore');
    compare(await capture(1500), checkpoint, 'paused after restore');
    assert.deepEqual(errors, []);
    console.log(test, 'restored exactly at', checkpoint.s[0] + 's', checkpoint.ui.stores);
  };
  try {
    await page.goto(pathToFileURL(game).href);
    await page.locator('#launch').waitFor({ state: 'visible' });
    if (restore) await shot('title');
    const start = await launch();
    assert.equal(start.s[0], 0, 'Race advanced before first order');
    assert.deepEqual(start.s.slice(20, 23), [1, 0, 4]);
    assert.equal(start.ui.waiting, true);
    // Even before tick one, a player can pause, frame a shot and issue an order.
    if (restore) await reload(start);
    await page.keyboard.press('Space');
    await page.keyboard.press('1');
    await click('audio');
    await click('zoom');
    const opening = await capture(500);
    assert.deepEqual(opening.s, start.s);
    assert.equal(opening.ui.paused, 'Resume');
    assert.equal(opening.ui.waiting, false);
    assert.notEqual(opening.ui.audio, start.ui.audio);
    assert.notDeepEqual(opening.ui.camera, start.ui.camera);
    if (restore) await reload(opening);
    await page.keyboard.press('Space');
    const moving = await capture(500);
    assert.equal(moving.s[0], 0.5, 'Space did not start the planned opening');
    assert.equal(moving.s[108], 0, 'Opening clover order lost');
    await click('audio');
    await click('zoom');
    const first = await capture(4500);
    assert.equal(first.s[44], 1, 'Clover trail did not open');
    await click('lead2');
    await capture(1000);
    await click('plus0');
    const returning = await capture(1500);
    assert.equal(returning.s[109], 2, 'Scout should be returning with protein');
    assert(returning.s[107] > 0);
    await click('pause');
    await click('zoom');
    await click('speed');
    await frame.locator('#fallback').selectOption('0', { force: true });
    // Preserve both kinds of input: worker command and a scout destination that must wait.
    await click('plus0');
    await click('lead3');
    const checkpoint = await capture(500);
    assert.equal(checkpoint.ui.fallback, '0');
    assert.equal(checkpoint.ui.paused, 'Resume');
    assert.notEqual(checkpoint.ui.speed, start.ui.speed);
    assert.notEqual(checkpoint.ui.zoom, start.ui.zoom);
    assert.notDeepEqual(checkpoint.ui.camera, start.ui.camera);
    assert.deepEqual(checkpoint.s, returning.s, 'Queued commands executed during pause');
    if (restore) {
      await shot('paused');
      await reload(checkpoint);
      await shot('resumed');
    }
    await click('pause');
    const active = await capture(250);
    assert.equal(active.s[45], checkpoint.s[45] + 1, 'Queued assignment lost');
    const scout = await capture(1000);
    assert.equal(scout.s[108], 3, 'Queued scout order lost');
    let food = scout;
    for (let i = 0; i < 30 && !food.s[17]; i++) food = await capture(250);
    assert(food.s[17], 'No brood available');
    await click('brood');
    await capture(750);
    await click('pause');
    const nursery = await capture(500);
    assert(nursery.s[12] > 0, 'Nursery not active');
    assert(nursery.s[4] < food.s[4], 'Protein cost absent');
    if (restore) await reload(nursery);
    await click('pause');
    const hatch = await capture(6500);
    assert.equal(hatch.s[7], 1, 'Brood failed to hatch');
    assert.equal(hatch.s[9], 9, 'Wrong adult count');
    assert.deepEqual(errors, []);
    return { moving, checkpoint, active, scout, food, nursery, hatch };
  } catch (err) {
    console.error(test, err.message, errors);
    try {
      await shot('error');
    } catch {}
    throw err;
  } finally {
    await page.close();
  }
}

(async () => {
  assert(fs.existsSync(game), 'Build target/lawn.html first');
  fs.mkdirSync(qa, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    const viewport = {
      width: Number(process.env.WIDTH || 1280),
      height: Number(process.env.HEIGHT || 720),
    };
    const control = await run(browser, viewport, false);
    const resumed = await run(browser, viewport, true);
    for (const stage of Object.keys(control))
      compare(resumed[stage], control[stage], stage + ' vs uninterrupted play');
    console.log('PASS', viewport, 'four reloads, identical 720-float snapshots and UI through hatch');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
