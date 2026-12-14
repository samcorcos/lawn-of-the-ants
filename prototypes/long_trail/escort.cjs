'use strict';
// node escort.cjs [path/to/The-Long-Trail.html]
// Same route with and without an escort. Only the frame clock is controlled.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function ride(browser, rally) {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    let now = 0, frame;
    performance.now = () => now;
    window.requestAnimationFrame = fn => frame = fn;
    window.stepField = (limit, until) => {
      for (let i = 0; i < limit; i++) {
        frame(now += 1000 / 30 + .001);
        if (until === 'red' && s.ants.some(a => a.side)) break;
        if (until === 'fight' && s.ants.some(a => !a.side && a.job === 4 && a.duel)) break;
      }
    };
  });
  const file = resolve(process.argv[2] || 'target/The-Long-Trail.html');
  await page.goto(pathToFileURL(file).href);
  await page.waitForFunction(() => typeof s === 'object' && s.tick === 0, null, { polling: 30 });
  const step = (n, until) => page.evaluate(([n, until]) => stepField(n, until), [n, until]);
  const state = () => page.evaluate(() => {
    const own = s.ants.filter(a => !a.side);
    const scout = own.find(a => !a.id);
    const escort = own.filter(a => a.job === 4);
    return {
      tick: s.tick, visible: s.ants.some(a => a.side),
      scout: scout?.hp, followers: escort.length,
      near: escort.filter(a => Math.hypot(a.x - scout.x, a.y - scout.y) < 167).length,
      fighting: escort.filter(a => a.duel).length,
      idle: own.filter(a => a.id && a.job === 0).length,
      gathering: own.filter(a => a.patch === 0).length,
      selected: own.filter(a => selection & (1 << a.id)).map(a => a.job),
      objective: document.getElementById('objective').innerText,
      hint: document.getElementById('hint').innerText,
      title: document.getElementById('title').innerText,
      status: document.getElementById('actionText').innerText,
      alert: document.getElementById('alert').innerText,
    };
  });
  const clover = await page.evaluate(() => screen(s.food[0].x, s.food[0].y));
  await page.mouse.click(clover.x, clover.y);
  await step(5);
  assert.equal((await state()).gathering, 3);
  if (rally) {
    await page.keyboard.press('e');
    const home = await state();
    assert.equal(home.followers, 6);
    assert.equal(home.gathering, 2, 'one forager leaves the trail to join the five idle workers');
  }
  await page.keyboard.down('s');
  await page.keyboard.down('d');
  await step(71);
  await page.keyboard.up('s');
  if (rally) {
    await step(125);
    const warning = await state();
    assert(!warning.visible && !warning.near);
    assert.match(warning.hint, /catch up/i);
    await step(122, 'red');
  } else {
    await step(247, 'red');
  }
  await page.keyboard.up('d');

  const sight = await state();
  assert(sight.visible && sight.scout === 100);
  assert.match(sight.title, /scout/i);
  assert.equal(sight.near, 0);
  if (rally) {
    assert.equal(sight.followers, 6);
    assert.equal(sight.fighting, 0);
    assert.match(sight.status, /catching up/i);
    assert.match(sight.objective, /escort.*behind/i);
    assert(sight.status.includes(String(sight.followers)), sight.status);

    // Stop without issuing an attack. The first fight involves followers alone.
    await step(180, 'fight');
    const fight = await state();
    assert(fight.fighting > 0 && fight.near > 0);
    assert.equal(fight.scout, 100);
    assert.match(fight.status, /fighting/i);
    assert.match(fight.objective, /fighting automatically/i);
    assert(fight.status.includes(fight.fighting + ' of ' + fight.followers), fight.status);
    await page.keyboard.press('Space');
    const ordersBefore=await page.evaluate(()=>orders.length);
    await page.locator('#escort').click();
    assert.deepEqual(await page.evaluate(()=>my().map(a=>a.id)),await page.evaluate(()=>workers().filter(a=>a.job===4).map(a=>a.id)));
    assert.equal(await page.evaluate(()=>orders.length),ordersBefore,'Selection must not spend the escort');
    await page.keyboard.press('1');
    await page.keyboard.press('g');
    assert.equal(await page.evaluate(()=>my().length),fight.followers);
    await page.keyboard.press('r');
    assert(await page.evaluate(()=>my().every(a=>a.job===7)&&scout().job!==7));
    console.log('Rally', sight.tick, sight.status, '→', fight.tick, fight.status);
  } else {
    assert(sight.idle > 0, 'workers available at home');
    assert.equal(sight.followers, 0);
    await page.keyboard.press('e');
    await step(1);
    const alone = await state();
    assert.equal(alone.followers, 0, 'a distant call cannot pull workers from home');
    assert.equal(alone.gathering, sight.gathering);
    assert.match(alone.alert, /\b2\b/, 'show how to select idle workers when a rally fails');
    await page.keyboard.press('2');
    assert.deepEqual((await state()).selected, Array(alone.idle).fill(0));
    console.log('Solo', alone.tick, alone.alert);
  }
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await Promise.all([ride(browser, true), ride(browser, false)]);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
