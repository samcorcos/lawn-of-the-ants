'use strict';
// node campaign/field-practice.test-browser.cjs [path/to/lawn.html] [dialog.png]
// Exercise each practice decision through the campaign menu with one grass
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
  await page.goto(pathToFileURL(file).href);
  await open('launch', 'play');
  await page.keyboard.press('1');
  const checkpoint = await advance(5);
  assert.equal(checkpoint[0], 5);
  await click('play', 'map');
  await page.locator('#menu').waitFor();
  const saved = await storage();
  assert(saved['lawn.expedition.1'], 'Missing grass checkpoint');

  const picker = page.locator('#situations');
  const match = page.frameLocator('#match');
  const focused = () => page.evaluate(() => document.activeElement.id);
  async function exit(opener) {
    await click('match', 'new');
    await click('match', 'exitMatch');
    await page.locator('#match').waitFor({ state: 'detached' });
    assert.equal(await focused(), opener, 'Lost focus when leaving a skirmish');
    assert.deepEqual(await storage(), saved, 'Practice changed campaign data');
    assert.deepEqual(errors, []);
  }

  await page.locator('#fieldPractice').focus();
  await page.keyboard.press('Enter');
  await picker.waitFor();
  assert.equal(await picker.locator('button[data-scene]').count(), 4);
  if (process.argv[3]) await page.screenshot({ path: resolve(process.argv[3]) });
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden' });
  assert.equal(await focused(), 'fieldPractice');
  assert.equal(await page.locator('#match').count(), 0);

  // A drill must mount its own opening and stay paused until takeover.
  for (const [scene, tick] of [[1, 540], [2, 840], [3, 720], [4, 2460]]) {
    await page.click('#fieldPractice');
    await picker.locator('button[data-scene="' + scene + '"]').click();
    await picker.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => !!document.querySelector('#match')?.contentWindow?.state);
    const initial = await advance();
    assert.equal(initial[30], tick, 'Wrong decision tick for scene ' + scene);
    assert.equal(await match.locator('#pause').innerText(), 'Resume');
    assert.deepEqual(await advance(2), initial, 'Practice ran before a decision');

    if (scene === 3) {
      // Queue tracking under pause, resume on the colony map and return to
      // the scout. The red entrance must remain hidden until actual contact.
      assert.deepEqual(initial.slice(31, 34), [-1, -1, 3]);
      const tracking = () => match.locator('#shadow').getAttribute('aria-pressed');
      await page.keyboard.press('l');
      assert.deepEqual(await advance(), initial);
      assert.equal(await tracking(), 'true');
      await page.keyboard.press('m');
      await live.waitFor();
      assert.doesNotMatch(await page.locator('#liveField').getAttribute('aria-label'), /red nest/i);
      assert.equal(await page.locator('#livePause').innerText(), 'Resume');
      await page.click('#livePause');
      const pursuit = await advance(3);
      assert(pursuit[296] > initial[296] + 150, 'Scout did not track while the map was open');
      assert.equal(pursuit[31], -1);
      await page.click('#liveClose');
      assert.equal(await tracking(), 'true');
      const arrival = await advance(4);
      assert.deepEqual(arrival.slice(31, 33), [3000, 1710]);
      assert.equal(await tracking(), 'false');
      await click('match', 'reset');
      assert.deepEqual(await advance(), initial, 'Retry missed the decision');
    }
    await exit('fieldPractice');
  }

  const normal = await open('skirmish', 'match');
  assert.equal(normal[30], 0, 'Practice leaked into ordinary play');
  assert.equal(await match.locator('#pause').innerText(), 'Pause');
  await page.keyboard.down('d');
  const moved = await advance(1);
  await page.keyboard.up('d');
  assert(moved[296] > normal[296] + 50);
  await exit('skirmish');
  await page.reload();
  assert.deepEqual(await open('launch', 'play'), checkpoint, 'Grass save did not resume');
  assert.deepEqual(errors, []);
  console.log('PASS · Four field decisions, focus, live tracking, regular skirmish and grass resume');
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
