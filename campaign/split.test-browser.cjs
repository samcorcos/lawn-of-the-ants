'use strict';
// node campaign/split.test-browser.cjs [path/to/lawn.html]
// Split one worker off a two-worker trail. Save first the selection, then
// the unfinished order. All commands use normal controls and real storage.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    if (window === window.top) return;
    let now = 0;
    const frames = [];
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
  const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html')));
  url.searchParams.set('yard', '8');
  await page.goto(url.href);
  let frame;
  async function open(id) {
    await page.click('#' + id);
    await page.waitForFunction(() => !!document.querySelector('#match')?.contentWindow?.state);
    frame = await (await page.locator('#match').elementHandle()).contentFrame();
  }
  const control = (id) => frame.locator('#' + id);
  async function click(id) {
    assert(await control(id).isEnabled(), id + ' disabled');
    await control(id).click({ force: true }); // The embedded frame clock is frozen.
  }
  async function advance(ms = 0) {
    const s = await frame.evaluate((dt) => window.advance(dt), ms);
    assert.deepEqual(errors, []);
    return s;
  }
  async function restore(expected) {
    await click('new');
    await click('saveMatch');
    await page.locator('#match').waitFor({ state: 'detached' });
    await page.reload();
    await open('resumeMatch');
    assert.deepEqual(await advance(1000), expected, 'Checkpoint diverged at tick ' + expected[30]);
    assert.equal(await control('pause').innerText(), 'Resume');
  }
  const clover = 9, fly = 11;
  const counts = (s) => [s[45 + clover * 16], s[45 + fly * 16], s[24]];
  await open('skirmish');
  await page.keyboard.down('w');
  const explored = await advance(2000);
  await page.keyboard.up('w');
  assert(explored[44 + clover * 16] && explored[44 + fly * 16]);
  await click('plus' + clover);
  await click('plus' + clover);
  const staffed = await advance(500);
  assert.deepEqual(counts(staffed), [2, 0, 4]);
  await click('pause');
  async function selection(n) {
    assert.equal(await control('pickCrew').getAttribute('aria-pressed'), 'true');
    assert.equal(await control('crewCount').innerText(), n + ' / 2');
  }
  for (const [key, count] of [['q', 2], ['[', 1], [']', 2], ['[', 1]]) {
    await page.keyboard.press(key);
    assert.deepEqual(await advance(), staffed, 'Editing the selection issued an order');
    await selection(count);
  }
  await restore(staffed);
  await selection(1);
  await click('site' + fly);
  assert.deepEqual(await advance(500), staffed, 'Transfer ran before Resume');
  await click('pause');
  const released = await advance(34);
  assert.equal(released[30], 76);
  assert.deepEqual(counts(released), [1, 0, 5]);

  // Only the matching send is owed. Wait past the next dispatch opportunity
  // and check travelers as well as the requested assignments.
  await restore(released);
  await click('pause');
  const sent = await advance(34);
  assert.equal(sent[30], 77);
  assert.deepEqual(counts(sent), [1, 1, 4]);
  const working = await advance(2000);
  assert.deepEqual(counts(working), [1, 1, 4], 'Moved the entire source trail');
  const routes = [];
  for (let a = 304; a < 424; a += 8) {
    if (working[a + 6] && [1, 2].includes(working[a + 5])) routes.push(working[a + 4]);
  }
  assert.deepEqual(routes.sort((a, b) => a - b), [clover, fly]);
  console.log('PASS · Reduced selection and mid-transfer save retained one worker per trail');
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
