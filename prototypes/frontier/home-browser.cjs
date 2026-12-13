'use strict';
// node home-browser.cjs [path/to/frontier.html]
// Real desktop controls from an uncharted home. Only drive the frame clock.
// Both trials use the same food orders, then swap which trio goes south.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html'));

async function check(browser, viewport, offset) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.setDefaultTimeout(7000);
  await page.addInitScript(() => {
    let now = 0;
    const callbacks = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => callbacks.push(fn);
    window.playFrames = (seconds) => {
      for (let i = 0; i < seconds * 2 && window.state().result === null; i++) {
        now += 500;
        for (const fn of callbacks.splice(0)) fn(now);
      }
      return window.state();
    };
  });
  await page.goto(pathToFileURL(file).href + '?start=home&map=1&gap=560');
  await page.waitForFunction(() => !!window.state, null, { polling: 30 });
  const key = (k) => page.keyboard.press(k);
  const control = (id) => page.locator('#' + id);
  const click = async (id) => {
    assert((await control(id).isVisible()) && (await control(id).isEnabled()), 'Unavailable ' + id);
    // Playwright's stability wait needs the animation frames the test controls.
    await control(id).click({ force: true });
  };
  const advance = async (seconds) => {
    const s = await page.evaluate((n) => window.playFrames(n), seconds);
    assert.deepEqual(errors, []);
    return s;
  };
  const scout = async (y, dx) => {
    const cam = await page.evaluate(() => window.camera());
    assert.equal(cam.w, 3600);
    const box = await control('board').boundingBox();
    const u = Math.round(box.x + box.width / 2) + dx;
    const v = Math.round(box.y + (box.height * y) / cam.h) + Math.abs(dx);
    await page.mouse.click(u, v);
  };
  async function trial(swap) {
    await key('m');
    let s = await advance(2);
    assert.equal(s.tick, 0);
    assert(!s.sites.some(Boolean));
    assert(!s.enemy.some(Boolean));
    assert(!s.patches[13], 'Protein known before scouting');
    assert(await control('plus13').isHidden());
    assert.match(await control('order').innerText(), /Scout the middle/);

    const commands = [];
    while (s.result === null && s.tick < 2100) {
      const t = s.tick;
      if (t === 0) await scout(1200, offset);
      else if (t === 60) await click('plus14');
      else if ([180, 240, 360].includes(t)) {
        assert(s.patches[13]?.stock > 0, 'Scout missed the larva');
        if (t === 180) assert.match(await control('order').innerText(), /Protein spotted/);
        await click('plus13');
      } else if (t === 300) await scout(1850, -offset);
      else if (t === 720 || t === 780) {
        if (t === 720) {
          // The occupied South site must be a live cue before choosing a party.
          assert(s.sites[2]?.visible);
          assert.deepEqual(s.enemy.slice(1).filter(Boolean), [
            [1800, 1760],
            [1800, 1760],
          ]);
          assert(await control('red2').isVisible());
          assert.equal(await control('red2').innerText(), '2 red');
          assert.equal(s.workers.filter((w) => w.loaded).length, 6);
        }
        for (const worker of t === 720 ? '123' : '456') await key(worker);
        await click((t === 720) === swap ? 'site1' : 'site2');
      } else if (await control('fund2').isEnabled()) await click('fund2');
      else if (await control('fund1').isEnabled()) await click('fund1');
      if (await control('cancel').isVisible()) commands.push(t);
      await key('Space');
      s = await advance(2);
      if (s.result === null) {
        assert.equal(s.tick, t + 60);
        await key('Space');
      }
    }
    assert.deepEqual(commands, [0, 60, 180, 240, 300, 360, 720, 780, 1140, swap ? 1260 : 1320]);
    assert.equal(s.result, swap ? -1 : 1);
    assert.equal(s.tick, swap ? 1937 : 1680);
    assert.deepEqual(
      s.sites.slice(1).map((p) => p.ticks),
      [360, swap ? 123 : 360],
    );
    assert(await control('finish').isVisible());
    assert.match(await control('result').innerText(), swap ? /red wins/i : /your colony wins/i);
    console.log('PASS', viewport.width, 'offset', offset, 'swap', swap, 'result', s.result, 'tick', s.tick);
  }
  await trial(false);
  await click('again');
  await trial(true);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser, { width: 1440, height: 900 }, 0);
    // Deliberately miss both nominal points by ten CSS pixels on each axis.
    await check(browser, { width: 1280, height: 720 }, 10);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
