'use strict';
// node campaign/skirmish.test-browser.cjs [path/to/lawn.html]
// Exercise the independent rival through the campaign menu with one grass
// checkpoint already on disk. Only the embedded animation clock is controlled.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    if (window === window.top) return;
    let now = 0;
    const pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (seconds) => {
      for (let i = 0; i < seconds * 2 && !window.state()[2]; i++) {
        now += 500;
        for (const fn of pending.splice(0)) fn(now);
      }
      return Array.from(window.state());
    };
  });
  const live = page.locator('#live');
  const storage = () => page.evaluate(() => ({ ...localStorage }));
  const advance = (seconds = 0.5) =>
    page.locator('#play, #match').evaluate((el, t) => el.contentWindow.advance(t), seconds);
  const click = async (frame, id) => {
    const button = page.frameLocator('#' + frame).locator('#' + id);
    await button.waitFor({ state: 'visible' });
    assert(await button.isEnabled(), id + ' disabled');
    // Frame time is frozen between steps, so skip Playwright's stability wait.
    await button.click({ force: true });
  };
  async function open(button, frame) {
    await page.locator('#' + button).click();
    await page.waitForFunction((id) => !!document.getElementById(id)?.contentWindow?.state, frame);
    return advance();
  }
  const url = pathToFileURL(file);
  url.searchParams.set('yard', '8');
  await page.goto(url.href);
  await open('launch', 'play');
  await page.keyboard.press('1');
  const checkpoint = await advance(5);
  assert.equal(checkpoint[0], 5);
  await click('play', 'map');
  await page.locator('#menu').waitFor();
  const saved = await storage();
  assert(saved['lawn.expedition.1'], 'Expected a real campaign save');
  async function exit() {
    await click('match', 'exitMatch');
    await page.locator('#match').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'skirmish');
    assert.deepEqual(await storage(), saved, 'Match changed the campaign or counted an unearned win');
    assert.deepEqual(errors, []);
  }

  const initial = await open('skirmish', 'match');
  assert.equal(initial[20], 5);
  assert.equal(initial[30], 0, 'Match started before the first order');
  await page.keyboard.down('d');
  const sight = await advance(7);
  await page.keyboard.up('d');
  assert(sight[296] > initial[296] + 500, 'Keyboard focus did not enter the match');
  assert.deepEqual(sight.slice(31, 34), [-1, -1, 1], 'Expected one red before nest discovery');

  await page.keyboard.press('m');
  await live.waitFor();
  await page.locator('#livePause').click();
  await page.locator('#liveWorker').selectOption('1');
  await page.locator('#liveFollow').click();
  await live.waitFor({ state: 'hidden' });
  assert.deepEqual(await advance(), sight);
  assert.equal(await page.locator('#match').evaluate((el) => el.contentWindow.colonyLens.read().worker), 1);
  await click('match', 'reset');
  assert.deepEqual(await advance(), initial, 'Retry did not restore the opening');
  await click('match', 'new');
  await exit();

  assert.deepEqual(await open('skirmish', 'match'), initial);
  await page.keyboard.down('d');
  await advance();
  await page.keyboard.up('d');
  await page.keyboard.press('m');
  await live.waitFor();
  const end = await advance(300);
  assert(end[2] && end[2] !== 1, 'Expected unattended colony to lose');
  await live.waitFor({ state: 'hidden' });
  await exit();
  await page.reload();
  assert.deepEqual(await open('launch', 'play'), checkpoint, 'Skirmish corrupted the saved grass race');
  assert.deepEqual(errors, []);
  console.log('PASS · Skirmish steering, first contact, live follow, retry, exit, unattended loss and grass resume');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
