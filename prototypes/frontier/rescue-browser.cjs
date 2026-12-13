'use strict';
// node rescue-browser.cjs [path/to/frontier.html]
// Map 18 against Mobile. Drive only the frame clock, mouse and keyboard.
// Use the same ten orders for a rescue, an ignored block, and a second chance.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const html = resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html'));

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.stack));
  await page.addInitScript(() => {
    let time = 0;
    const pending = [];
    performance.now = () => time;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.framesFor = (seconds) => {
      for (let i = 0; i < 2 * seconds; i++) {
        time += 500;
        for (const fn of pending.splice(0)) fn(time);
      }
      return window.state();
    };
  });
  await page.goto(pathToFileURL(html).href + '?start=home&map=18&gap=560');
  await page.waitForFunction(() => !!window.state, null, { polling: 30 });
  const key = (k) => page.keyboard.press(k);
  const el = (id) => page.locator('#' + id);
  async function click(id) {
    assert(await el(id).isVisible(), id + ' missing');
    assert(await el(id).isEnabled(), id + ' disabled');
    // A normal stability wait would require the animation frames we control.
    await el(id).click({ force: true });
  }
  async function frames(seconds) {
    const s = await page.evaluate((n) => window.framesFor(n), seconds);
    assert.deepEqual(errors, []);
    return s;
  }
  async function scout(y) {
    const cam = await page.evaluate(() => window.camera());
    const box = await el('board').boundingBox();
    assert.equal(cam.w, 3600);
    const u = box.x + (box.width * (1800 - cam.x)) / cam.w;
    const v = box.y + (box.height * (y - cam.y)) / cam.h;
    assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [u, v]), 'board');
    await page.mouse.click(u, v);
  }
  async function slot(t) {
    await key('.');
    const next = await frames(2);
    assert.equal(next.tick, t + 60);
    assert(await el('step').isEnabled(), 'Should be paused after stepping');
    return next;
  }
  const history = new Map();
  let checkpointHud;
  const hud = () =>
    page.evaluate(() =>
      ['report', 'red0', 'red1', 'red2', 'progress0', 'progress1', 'progress2', 'clock', 'score'].map(
        (id) => {
          const el = document.getElementById(id);
          return [id, el.hidden, el.innerText];
        },
      ),
    );
  async function opening() {
    await key('m');
    let s = await frames(1);
    assert.equal(s.tick, 0);
    assert(!s.sites.some(Boolean));
    assert.equal(s.patches[9], null);
    while (s.tick < 1800) {
      const t = s.tick;
      history.set(t, s);
      if (t === 1560) checkpointHud = await hud();
      if (t === 0) await scout(1200);
      if (t === 60) await click('plus8');
      if ([180, 240, 360].includes(t)) {
        assert.equal(s.patches[9]?.kind, 3);
        await click('plus9');
      }
      if (t === 300) await scout(550);
      if (t === 720 || t === 780) {
        for (const id of t === 720 ? '123' : '456') await key(id);
        await click(t === 720 ? 'site1' : 'site0');
      }
      if (t === 1140) await click('fund1');
      if (t === 1260) await click('fund0');
      if (t === 1440) assert.equal(s.sites[0].ticks, 79, 'North never advanced');
      if (t >= 1500) {
        assert.equal(s.sites[1].ticks, 360);
        assert.equal(s.sites[0].ticks, 116, 'North should be stalled');
      }
      s = await slot(t);
    }
    return s;
  }
  async function finish(s, rescue) {
    assert.equal(s.tick, 1800);
    assert.equal(s.sites[0].ticks, 116);
    assert.equal(s.sites[0].residents, 56);
    assert.equal(s.sites[1].residents, 7);
    assert.equal(s.sites[1].ticks, 360);
    assert.match(await el('progress0').innerText(), /Blocked/);
    assert.equal(await el('red0').innerText(), '3 red');
    if (rescue) {
      await click('crew1');
      assert.equal(await el('crew1').getAttribute('aria-pressed'), 'true');
      assert.equal(await el('size1').innerText(), '3');
      for (let i = 0; i < 6; i++) {
        assert.equal(await el('worker' + i).getAttribute('aria-pressed'), String(i < 3));
      }
      await click('site0');
      assert(await el('cancel').isVisible());
    }
    await key('Space');
    const end = await frames(22);
    assert.equal(end.tick, rescue ? 2199 : 2400);
    assert.equal(end.result, rescue ? 1 : -1);
    assert.equal(end.sites[0].ticks, rescue ? 360 : 236);
    assert.equal(end.sites[1].ticks, 360);
    assert(await el('finish').isVisible());
    assert.equal(await el('reconsider').isVisible(), !rescue);
    assert.match(await el('result').innerText(), rescue ? /your colony wins/i : /red wins/i);
    return end;
  }

  const win = await finish(await opening(), true);
  await click('again');
  await finish(await opening(), false);
  console.log('PASS Center party rescues North at tick 2199. Idle loses at 2400.');
  assert.match(await el('reconsider').innerText(), /North.*4:08/);
  await click('reconsider');
  let restored = await frames(2);
  assert(await el('finish').isHidden());
  assert(await el('step').isEnabled(), 'Reconsider should return paused');
  // The initial zero-progress hold clears. The later block starts at 1478.
  // After two seconds stalled, the next available order is at 1560.
  assert.equal(restored.tick, 1560);
  assert(!Object.hasOwn(restored, 'final'));
  assert.equal(restored.result, null);
  assert(await el('cancel').isHidden());
  assert.deepEqual(await hud(), checkpointHud, 'A report or timer changed at rewind');
  assert.deepEqual(restored, history.get(restored.tick), 'Rewind should restore the original view');
  const rewind = restored.tick;
  while (restored.tick < 1800) {
    assert.deepEqual(restored, history.get(restored.tick), 'A replayed order changed the public view');
    restored = await slot(restored.tick);
  }
  const corrected = await finish(restored, true);
  assert.deepEqual(corrected, win, 'Corrected play should match a clean win');
  console.log('PASS reconsider at tick', rewind, 'then a corrected win at', corrected.tick);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
