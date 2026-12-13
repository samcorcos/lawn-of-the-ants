'use strict';
// node contact-browser.cjs [path/to/frontier.html]
// The visible shelter counters alone select the first pair. Play the other
// pairs on identical retries, using the same workers and payment times.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/frontier.html'));
const north = [0, 2],
  center = [1, 2],
  both = [0, 1];
const replies = { '5,0,0': north, '0,5,0': center, '3,2,0': both, '2,4,0': north, '4,2,0': center };
const names = ['North', 'Center', 'South'];

async function check(browser, rival, expected, winTick) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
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
  await page.goto(pathToFileURL(file).href + '?rival=' + rival);
  await page.waitForFunction(() => !!window.state, null, { polling: 30 });
  const key = (k) => page.keyboard.press(k);
  const control = (id) => page.locator('#' + id);
  async function click(id) {
    const button = control(id);
    assert((await button.isVisible()) && (await button.isEnabled()), 'Unavailable ' + id);
    // The test controls the frame clock, so skip Playwright's stability wait.
    await button.click({ force: true });
  }
  async function run(seconds) {
    const s = await page.evaluate((n) => window.playFrames(n), seconds);
    assert.deepEqual(errors, []);
    return s;
  }
  async function choose() {
    const counts = [];
    for (let i = 0; i < names.length; i++) {
      const badge = control('red' + i);
      const label = (await badge.isVisible()) ? await badge.innerText() : '';
      assert.match(label, /^(?:\d+ red)?$/i);
      counts.push(label ? parseInt(label, 10) : 0);
    }
    const reply = replies[counts.join()];
    assert(reply, 'Unrecognized sightings ' + counts);
    return reply;
  }
  const initial = await run(3);
  assert.equal(initial.tick, 720);
  const answer = await choose();
  assert.deepEqual(answer, expected);
  assert.equal(initial.enemy.slice(1).filter(Boolean).length, rival >= 6 ? 6 : 5);
  await click('sound');
  assert.equal(await control('sound').getAttribute('aria-pressed'), 'true');
  assert.equal(await control('sound').innerText(), 'Unmute');

  // In the mirrored two-site comparison change the first party only.
  const options = rival >= 6 ? [north, center] : [north, center, both];
  for (const pair of [answer, ...options.filter((p) => p !== answer)]) {
    const [first, second] = pair;
    if (pair !== answer) {
      await click('again');
      assert.deepEqual(await run(3), initial, 'Retry changed the initial sighting');
      assert.equal(await choose(), answer);
    }
    for (const digit of '123') await key(digit);
    await click('site' + first);
    await key('.');
    const stepped = await run(3);
    assert.equal(stepped.tick, 780, 'Step crossed the next command window');
    assert.equal(await control('pause').innerText(), 'Resume');
    assert(stepped.workers.slice(0, 3).every((w) => w.order === first + 2));

    for (const digit of '456') await key(digit);
    await click('site' + second);
    await key('Space');
    const arrived = await run(18);
    assert.equal(arrived.tick, 1320);
    assert(arrived.workers.slice(3).every((w) => w.order === second + 2));
    await key('Space');
    await run(1);
    await click('fund' + first);
    await click('step');
    const paid = await run(3);
    assert.equal(paid.tick, 1380);
    assert(!('final' in paid));
    assert(paid.sites[first].paid);
    await click('fund' + second);
    await key('Space');
    const end = await run(40);
    assert(end.sites[second].paid);
    assert.equal(end.result, pair === answer ? 1 : -1);
    if (pair === answer) assert.equal(end.tick, winTick);
    assert(await control('finish').isVisible());
    assert.deepEqual(end.final.starved, [false, false]);
    const winners = pair === answer ? 'mine' : 'theirs';
    assert.equal(
      (await page.locator('#finish td[id^=' + winners + ']').allTextContents()).filter((t) => t === 'Hatched')
        .length,
      2,
    );
    assert.match(await control('result').innerText(), pair === answer ? /your colony wins/i : /red wins/i);
    console.log('PASS', rival, names[first], names[second], end.result, end.tick);
  }

  await click('another');
  await click('fresh');
  const fresh = await run(3);
  assert.equal(fresh.tick, 0);
  assert(!fresh.enemy.some(Boolean) && !fresh.sites.some(Boolean));
  assert.equal(await control('sound').getAttribute('aria-pressed'), 'true');
  await click('sound');
  assert.equal(await control('sound').getAttribute('aria-pressed'), 'false');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser, 0, [0, 2], 1740);
    await check(browser, 4, [1, 2], 1740);
    await check(browser, 5, [0, 1], 2400);
    await check(browser, 6, [0, 2], 1740);
    await check(browser, 7, [1, 2], 1740);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
