'use strict';
// node crew.test.cjs [path/to/frontier.html]
// Select assigned parties through the desktop UI. Only the frame clock is controlled.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html'));

async function check(browser, viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    let now = 0;
    const callbacks = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => callbacks.push(fn);
    window.playFrames = (seconds) => {
      for (let i = 0; i < seconds * 2; i++) {
        now += 500;
        for (const fn of callbacks.splice(0)) fn(now);
      }
      return window.state();
    };
  });
  await page.goto(pathToFileURL(file).href + '?rival=0');
  await page.waitForFunction(() => !!window.state, null, { polling: 30 });
  const key = (k) => page.keyboard.press(k);
  const control = (id) => page.locator('#' + id);
  const camera = () => page.evaluate(() => window.camera());
  const queued = () => control('cancel').isVisible();
  const selected = () =>
    page
      .locator('#team button')
      .evaluateAll((buttons) =>
        buttons.flatMap((b, i) => (b.getAttribute('aria-pressed') === 'true' ? [i + 1] : [])),
      );
  async function click(id) {
    const target = control(id);
    assert((await target.isVisible()) && (await target.isEnabled()), 'Unavailable ' + id);
    // A controlled animation clock precludes Playwright's stability wait.
    await target.click({ force: true });
  }
  async function run(seconds) {
    const s = await page.evaluate((t) => window.playFrames(t), seconds);
    assert.deepEqual(errors, []);
    return s;
  }
  async function inspect(action, ids) {
    const before = await run(1);
    const cam = await camera();
    const pending = await queued();
    if (action.startsWith('crew')) await click(action);
    else await key(action);
    assert.deepEqual(await run(1), before, action + ' changed the paused world');
    assert.deepEqual(await camera(), cam, action + ' moved the camera');
    assert.equal(await queued(), pending, action + ' changed the pending order');
    assert.deepEqual(await selected(), ids, 'Wrong workers after ' + action);
  }
  async function step(tick) {
    await key('.');
    const s = await run(3);
    assert.equal(s.tick, tick);
    return s;
  }
  const residents = (s) => s.sites.map((p) => p.residents);
  const jobs = (s) => s.workers.map((w) => w.order);

  assert.equal((await run(1)).tick, 720);
  for (const i of [0, 1, 2]) assert(await control('crew' + i).isDisabled());
  for (const k of '123') await key(k);
  await click('site0');
  const leaving = await step(780);
  assert.equal(leaving.workers[1].loaded, true, 'Worker 2 should still be delivering food');
  assert.deepEqual(residents(leaving), [0, 0, 0]);
  await inspect('crew0', [1, 2, 3]);
  assert(await control('crew2').isDisabled());
  await inspect('Shift+d', []);
  await key('x');
  assert(!(await queued()), 'Empty shortcut recalled the previous party');
  for (const k of '456') await key(k);
  await click('site2');
  await key('Space');
  const partial = await run(10);
  await key('Space');
  assert.equal(partial.tick, 1080);
  assert.deepEqual(jobs(partial), [2, 2, 2, 4, 4, 4]);
  assert.deepEqual(residents(partial), [5, 0, 0]); // Worker 2 is still travelling.
  await inspect('Shift+n', [1, 2, 3]);
  await inspect('Shift+d', [4, 5, 6]);
  await inspect('Shift+c', []);

  await key('Space');
  const arrived = await run(8);
  await key('Space');
  assert.equal(arrived.tick, 1320);
  assert.deepEqual(residents(arrived), [7, 0, 8]);
  await click('fund0');
  assert(await queued());
  await inspect('crew2', [4, 5, 6]);
  await inspect('s', []);
  const north = await step(1380);
  assert(north.sites[0].paid, 'Selecting a crew discarded the pending payment');
  await click('fund2');
  const nursing = await step(1440);
  assert.deepEqual(residents(nursing), [7, 0, 56]);
  assert.deepEqual(
    nursing.sites.map((p) => p.nurse),
    [1, 0, 4],
  );
  await inspect('Shift+d', [4, 5, 6]);
  await inspect('crew0', [1, 2, 3]);
  await inspect('Shift+c', []);
  await inspect('crew2', [4, 5, 6]);
  await inspect('Shift+n', [1, 2, 3]);

  // Leave worker 1 at North. Only its two helpers should walk to Center.
  await inspect('1', [2, 3]);
  await click('site1');
  assert(await queued());
  assert.deepEqual(await selected(), []);
  const moving = await step(1500);
  assert.deepEqual(jobs(moving), [2, 3, 3, 4, 4, 4]);
  assert.deepEqual(residents(moving), [1, 0, 56]);
  await inspect('crew1', [2, 3]);
  await inspect('crew0', [1]);
  assert.equal(moving.sites[0].nurse, 0);
  const settled = await step(1560);
  assert.deepEqual(residents(settled), [1, 6, 56]);
  assert.deepEqual(jobs(settled), jobs(moving));
  assert.equal(settled.sites[0].ticks, nursing.sites[0].ticks);
  assert.equal(settled.sites[2].ticks, nursing.sites[2].ticks + 120);
  await inspect('Shift+c', [2, 3]);
  await inspect('crew0', [1]);
  await inspect('crew1', [2, 3]);
  assert.deepEqual(await run(1), settled);
  await page.close();
  console.log(
    'PASS',
    viewport.width,
    'assigned parties, carriers, nurses, empty shortcuts and partial transfer',
  );
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser, { width: 1280, height: 720 });
    await check(browser, { width: 1440, height: 900 });
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
