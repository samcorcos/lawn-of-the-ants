'use strict';
// Regression for losing the tactical camera while steering from the map.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => {
      let now = 0, frame;
      performance.now = () => now;
      window.requestAnimationFrame = fn => frame = fn;
      window.step = n => {
        for (let i = 0; i < n; i++) frame(now += 1000 / 30 + .001);
      };
    });
    const html = resolve(process.argv[2] || 'target/The-Long-Trail.html');
    await page.goto(pathToFileURL(html).href);
    await page.waitForFunction(() => typeof s === 'object' && s.tick === 0, null, { polling: 30 });
    const key = k => page.keyboard.press(k);
    const advance = n => page.evaluate(n => step(n), n);
    const view = () => page.evaluate(() => ({
      zoom: cam.z, center: point(innerWidth / 2, innerHeight / 2),
      tracking, selection, scout: scout(), first: my()[0],
    }));
    const home = await view();
    await key('m');
    await page.keyboard.down('d');
    await advance(80);
    await page.keyboard.up('d');
    await advance(2);
    const map = await view();
    assert.equal(map.zoom, .375);
    assert.deepEqual(map.center, { x: 1800, y: 1200 });
    assert(map.scout.x > home.scout.x + 200);
    await key('m');
    const tactical = await view();
    assert.equal(tactical.zoom, home.zoom, 'M failed to return to tactical zoom');
    assert(tactical.tracking && tactical.selection === 1);
    assert(Math.abs(tactical.center.x - tactical.scout.x) < 1);
    assert(Math.abs(tactical.center.y - tactical.scout.y) < 1);

    // A worker party remains selected and followed even as WASD moves the scout.
    await key('3');
    await key('f');
    const party = await view();
    await key('m');
    await page.keyboard.down('s');
    await advance(15);
    assert.equal((await view()).zoom, map.zoom);
    await key('m');
    await advance(2);
    await page.keyboard.up('s');
    const returned = await view();
    assert(returned.scout.y > party.scout.y + 25);
    assert.equal(returned.selection, party.selection);
    assert(returned.tracking && returned.zoom === party.zoom);
    assert(Math.abs(returned.center.y - returned.first.y) < 8);

    // Further outward scrolling at the wheel limit must not lose the return view.
    await page.mouse.move(720, 450);
    await page.mouse.wheel(0, 2000);
    await page.waitForFunction(() => cam.z === .375, null, { polling: 30 });
    await page.mouse.wheel(0, 2000);
    await key('m');
    assert.equal((await view()).zoom, party.zoom);
    // An incremental wheel gesture may end just above the limit first.
    await page.mouse.wheel(0, 825);
    await page.waitForFunction(() => cam.z > .375 && cam.z < .40, null, { polling: 30 });
    await page.mouse.wheel(0, 100);
    await page.waitForFunction(() => cam.z === .375, null, { polling: 30 });
    await key('m');
    assert((await view()).zoom >= 1, 'M only returned a few pixels from the map');

    // A changed selection must not inherit the original scout follow.
    await key('1');
    await key('m');
    await key('3');
    await page.keyboard.down('d');
    await advance(4);
    await key('m');
    await page.keyboard.up('d');
    const changed = await view();
    assert.equal(changed.selection, party.selection);
    assert(!changed.tracking && changed.zoom >= 1);
    assert.deepEqual(errors, []);
    console.log('PASS map toggle, scout and party follow, repeated wheel limit');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
