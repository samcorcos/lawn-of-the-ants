'use strict';
// node campaign/live.test-browser.cjs [path/to/lawn.html]
// Real controls throughout. Only the game iframe's animation clock is driven.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    if (window === window.top) return;
    let now = 0;
    const pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (seconds) => {
      const snapshot = window.state;
      for (let i = 0; i < seconds * 2 && !snapshot()[2]; i++) {
        now += 500;
        for (const callback of pending.splice(0)) callback(now);
      }
      return Array.from(snapshot());
    };
  });

  let frame;
  const live = page.locator('#live');
  const worker = page.locator('#liveWorker');
  const advance = async (seconds) => {
    const s = await page.evaluate(
      (dt) => document.getElementById('play').contentWindow.advance(dt),
      seconds,
    );
    assert.deepEqual(errors, []);
    return s;
  };
  const launch = async () => {
    await page.locator('#launch').click();
    await page.waitForFunction(
      () => document.querySelector('#play')?.contentWindow?.state?.()[20] === 1,
      null,
      { polling: 40 },
    );
    frame = await (await page.locator('#play').elementHandle()).contentFrame();
    await frame.locator('#liveMap').waitFor();
    return advance(0.5);
  };
  const scene = async (id) => {
    const button = frame.locator('#' + id);
    assert(await button.isVisible(), id + ' missing');
    assert(await button.isEnabled(), id + ' disabled');
    // The frame clock is controlled above, so Chromium can't poll it for stability.
    await button.click({ force: true });
  };
  const camera = () => frame.evaluate(() => {
    const { worker } = window.colonyLens.read();
    const canvas = document.getElementById('board');
    const m = canvas.getContext('2d').getTransform();
    const s = window.state();
    const offset = 104 + 8 * worker;
    return {
      worker,
      route: s[offset + 4],
      matrix: [m.a, m.d, m.e, m.f],
      x: (m.a * s[offset] + m.e) / canvas.width,
      y: (m.d * s[offset + 1] + m.f) / canvas.height,
    };
  });
  const open = async (keyboard) => {
    if (keyboard) await page.keyboard.press('m');
    else await scene('liveMap');
    await live.waitFor();
  };
  const close = async (key) => {
    if (key) await page.keyboard.press(key);
    else await page.locator('#liveClose').click();
    await live.waitFor({ state: 'hidden' });
  };
  const order = async (site, action) => {
    const button = page.locator('#liveTrails button[data-site="' + site + '"][data-action="' + action + '"]');
    await button.click();
    assert(await live.isVisible(), action + ' closed the map');
  };

  await page.goto(pathToFileURL(file).href);
  const start = await launch();
  assert.equal(start[0], 0);
  await open(true);
  const clock = await page.locator('#liveTime').textContent();
  await order(0, 'scout');
  const moving = await advance(1);
  assert.equal(moving[0], 1);
  assert.equal(moving[108], 0, 'Scout missed clover');
  assert.notDeepEqual(moving.slice(104, 106), start.slice(104, 106));
  await page.waitForFunction(
    (initial) => document.getElementById('liveTime').textContent !== initial,
    clock,
  );
  const clover = await advance(4);
  assert.equal(clover[44], 1);
  assert.equal(clover[45], 2);
  await order(2, 'scout');
  const checkpoint = await advance(1);
  assert.equal(checkpoint[0], 6);
  assert.equal(checkpoint[108], 2, 'Scout missed fly');
  assert.equal(checkpoint[116], 0, 'Worker 1 should be on clover');
  await page.locator('#livePause').click();
  await order(0, 'add');
  assert.deepEqual(await advance(2), checkpoint, 'Order executed while paused');
  await page.waitForFunction(
    (sugar) => Number(document.getElementById('liveSugar').textContent) === sugar,
    checkpoint[3],
  );
  assert.match(await page.locator('#liveActivity').textContent(), /Fly/i);
  await worker.selectOption('1');
  assert.match(await page.locator('#liveActivity').textContent(), /Clover/i);
  await page.locator('#liveFollow').click();
  await live.waitFor({ state: 'hidden' });
  assert.deepEqual(await advance(0.5), checkpoint);
  assert(await frame.locator('#workerFocus').isVisible());
  const selected = await camera();
  assert.equal(selected.worker, 1);
  assert.equal(selected.route, 0);
  assert(Math.abs(selected.x - 0.5) < 0.01 && Math.abs(selected.y - 0.5) < 0.01);

  // Inspect a different worker without committing to follow it.
  for (const key of ['Escape', 'm', null]) {
    await open(key !== 'm');
    assert.equal(await worker.inputValue(), '1');
    if (!key) await worker.selectOption('2');
    await close(key);
    assert.deepEqual(await advance(0.5), checkpoint);
    assert.deepEqual(await camera(), selected, 'Closing the map changed the followed worker');
  }

  await scene('map');
  await page.locator('#launch').waitFor();
  await page.reload();
  assert.match(await page.locator('#launch').textContent(), /resume/i);
  assert.deepEqual(await launch(), checkpoint, 'Reload changed the race');
  assert.deepEqual(await camera(), selected, 'Reload changed the followed worker or trail');
  await open(true);
  assert.equal(await worker.inputValue(), '1');
  await page.waitForFunction(() => /Clover/i.test(document.getElementById('liveActivity').textContent));
  assert.deepEqual(await advance(1), checkpoint);
  await page.locator('#livePause').click();
  const active = await advance(0.5);
  assert.equal(active[45], 3, 'Queued clover order missing or duplicated');
  assert.equal(active[116], 0);
  assert.notDeepEqual(active.slice(112, 114), checkpoint.slice(112, 114));
  await order(0, 'remove');
  assert.equal((await advance(0.5))[45], 2);
  await order(0, 'add');
  assert.equal((await advance(0.5))[45], 3);
  await order(0, 'add');
  assert.equal((await advance(8.5))[45], 4);
  await close();
  assert.equal((await camera()).worker, 1);
  await scene('brood');
  await advance(1);
  await open(false);
  await order(0, 'add');
  await advance(1);
  await order(0, 'add');
  const end = await advance(92);
  assert.equal(end[2], 1, 'Lost the first mission');
  assert.equal(end[116], 0, 'Worker 1 should finish on clover');
  await page.locator('#result').waitFor();
  assert(!(await live.isVisible()), 'Live map covered the result');
  assert.match(await page.locator('#caption').textContent(), /1 of 5/i);
  assert.deepEqual(errors, []);
  console.log('PASS — live orders, pause, worker follow, reload and race finish on the open map');
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.NO_WEBGL ? ['--disable-webgl', '--disable-gpu'] : [],
  });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
