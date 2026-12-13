'use strict';
// node campaign/field-resume.test-browser.cjs [path/to/lawn.html]
// FIELD_SCREENSHOT optionally captures the paused group in mission five.
// Earn both yard missions through the campaign. Compare every sampled public
// state with a second run interrupted by real page reloads. No save edits.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const journey = require('./journey.cjs');

async function check(browser) {
  // Use the unlocked profile but a fresh page for sub-second clock steps.
  const profile = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const journal = await journey(profile);
  const page = await profile.newPage();
  const url = journal.url();
  await journal.close();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    if (window.frameElement?.id !== 'play') return;
    const frames = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frames.push(fn);
    window.advance = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        ms -= dt;
        now += dt;
        for (const fn of frames.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  await page.goto(url);
  let frame;
  async function mounted(level) {
    await page.waitForFunction((n) => document.querySelector('#play')?.contentWindow?.state?.()[20] === n, level, { polling: 50 }).catch(async (e) => {
      console.error(errors, await page.evaluate(() => ({
        mission: document.querySelector('#mission').textContent,
        warning: document.querySelector('#saveInfo').textContent,
        level: document.querySelector('#play')?.contentWindow?.state?.()[20],
      })));
      throw e;
    });
    frame = await (await page.locator('#play').elementHandle()).contentFrame();
    await frame.locator('#board').waitFor();
  }
  async function advance(ms = 0) {
    const s = await frame.evaluate((dt) => window.advance(dt), ms);
    assert.deepEqual(errors, []);
    return s;
  }
  async function click(id) {
    const b = frame.locator('#' + id);
    assert(await b.isEnabled(), id + ' disabled');
    await b.click({ force: true }); // Stability polling needs an unfrozen clock.
  }
  async function reload(s) {
    const before = await frame.evaluate(() => window.camera());
    const note = await frame.locator('#orderNote').innerText();
    await page.reload();
    await page.click('#launch');
    await mounted(s[20]);
    assert.deepEqual(await advance(1000), s, 'World changed on restore at tick ' + s[30]);
    assert.equal(await frame.locator('#pause').innerText(), 'Resume');
    assert.equal(await frame.locator('#orderNote').innerText(), note, 'Lost pending orders');
    assert.deepEqual(await frame.evaluate(() => window.camera()), before);
  }
  async function point(x, y) {
    const c = await frame.evaluate(() => window.camera());
    const b = await frame.locator('#board').boundingBox();
    return [b.x + (x - c.x) * b.width / c.w, b.y + (y - c.y) * b.height / c.h];
  }
  async function queue(...points) {
    await page.keyboard.down('Shift');
    for (const p of points) await page.mouse.click(...await point(...p));
    await page.keyboard.up('Shift');
    const s = await advance();
    assert.match(await frame.locator('#orderNote').innerText(), new RegExp('^' + points.length + ' waypoints queued'));
    return s;
  }
  const crews = (s) => [9, 11, 5].map((id) => s[45 + id * 16]);
  const selection = () => frame.locator('#scroll .site.active').evaluateAll((buttons) =>
    buttons.map((b) => Number(b.id.slice(4))).sort((a, b) => a - b));

  async function play(restore) {
    const initial = await advance();
    assert.equal(initial[30], 0);
    await click('pause');
    await click('zoomOut');
    await click('zoomOut');
    await advance();

    // A search entered entirely under pause has no commands in the tape yet.
    assert.deepEqual(await queue([700, 700], [1750, 1200]), initial);
    if (restore) await reload(initial);
    await click('pause');
    const explored = await advance(12000);
    assert.equal(explored[30], 360, 'The saved route never woke the clock');
    assert(Math.hypot(explored[296] - 1750, explored[297] - 1200) < 6);
    for (const id of [9, 11, 5]) assert(explored[44 + id * 16], 'Missing known food');
    for (const id of [9, 9, 11, 11]) await click('plus' + id);
    const staffed = await advance(1000);
    assert.deepEqual(crews(staffed), [2, 2, 0]);

    // Select two staffed trails while the scout has its own separate route.
    await click('pause');
    assert.deepEqual(await queue([1250, 1740], [1000, 1740], [600, 1840]), staffed);
    await page.mouse.move(...await point(340, 520));
    await page.mouse.down();
    await page.mouse.move(...await point(1100, 1400), { steps: 4 });
    await page.mouse.up();
    assert.deepEqual(await advance(), staffed);
    assert.deepEqual(await selection(), [9, 11]);
    if (restore) await reload(staffed);
    assert.deepEqual(await selection(), [9, 11], 'Box selection split on reload');
    if (restore && staffed[20] === 5 && process.env.FIELD_SCREENSHOT)
      await page.screenshot({ path: process.env.FIELD_SCREENSHOT });
    const plum = 40 + 5 * 16;
    await page.mouse.click(...await point(staffed[plum], staffed[plum + 1]));
    assert.deepEqual(await advance(), staffed);
    assert.deepEqual(await selection(), []);
    await click('pause');

    // Reload at the exact boundary between releasing a worker and assigning
    // it to plum. The second source trail has not begun its transfer.
    const released = await advance(34);
    assert.equal(released[30], 391);
    assert.deepEqual(crews(released), [1, 2, 0]);
    assert.equal(released[24], staffed[24] + 1);
    if (restore) {
      await reload(released);
      await click('pause');
    }
    const sent = await advance(33);
    assert.equal(sent[30], 392);
    assert.deepEqual(crews(sent), [1, 2, 1]);
    assert.equal(sent[24], staffed[24]);
    const switched = await advance(500);
    assert.deepEqual(crews(switched), [0, 2, 2]);
    const done = await advance(1000);
    assert.deepEqual(crews(done), [0, 0, 4]);
    assert.equal(done[24], staffed[24]);
    assert.match(await frame.locator('#orderNote').innerText(), /^2 waypoints queued/);
    const arrived = await advance(7500);
    assert(Math.hypot(arrived[296] - 600, arrived[297] - 1840) < 6, 'Route lost after transfer');
    return [explored, staffed, released, sent, switched, done, arrived];
  }

  for (const level of [4, 5]) {
    await page.locator('#chapters button').nth(level - 1).click();
    await page.click('#launch');
    await mounted(level);
    const control = await play(false);
    await click('reset');
    await mounted(level);
    const resumed = await play(true);
    control.forEach((s, i) =>
      assert.deepEqual(resumed[i], s, 'Mission ' + level + ' diverged at tick ' + s[30]));
    await click('new');
    await page.locator('#menu').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS · Mission ' + level + ' · Pre-start route, selection, split dispatch and arrival');
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
