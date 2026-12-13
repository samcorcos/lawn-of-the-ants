'use strict';
// node shadow.test-browser.cjs [path/to/skirmish.html] [screenshot-directory]
// Two sightings on the same yard. Only the animation clock is synthetic.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  page.setDefaultTimeout(7000);
  await page.addInitScript(() => {
    const pending = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (ms) => {
      do {
        const step = Math.min(ms, 500);
        now += step;
        ms -= step;
        for (const fn of pending.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/skirmish.html')));
  url.searchParams.set('yard', '43');
  await page.goto(url.href);
  const advance = async (ms = 0) => {
    const s = await page.evaluate((dt) => window.advance(dt), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const key = async (name) => {
    await page.keyboard.press(name);
    return advance();
  };
  const click = async (id) => {
    const button = page.locator('#' + id);
    assert(await button.isVisible() && await button.isEnabled(), id + ' unavailable');
    // The controlled animation clock cannot satisfy a stability wait.
    await button.click({ force: true });
    return advance();
  };
  const shot = async (name) => {
    if (process.argv[3])
      await page.screenshot({ path: resolve(process.argv[3], 'shadow-' + name + '.png') });
  };
  const track = page.locator('#shadow');
  const active = async (expected) =>
    assert.equal(await track.getAttribute('aria-pressed'), String(expected), 'Tracking state');
  const live = (s, x, y) => s[704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5)] === 2;
  const initial = await advance();
  assert(await track.isDisabled());
  assert.deepEqual(await key('l'), initial, 'Tracking unseen traffic started the race');

  async function encounter() {
    // Wait at the center. A red scout crosses the clearing, picks up food,
    // and heads southeast. The colony cannot see the entrance from here.
    await key('-');
    await key('-');
    const box = await page.locator('#board').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await key('=');
    await key('=');
    const s = await advance(16500);
    assert.deepEqual(s.slice(296, 298), [1800, 1200]);
    assert.deepEqual(s.slice(31, 34), [-1, -1, 1]);
    assert(s[430] && s[427] > 0 && live(s, s[424], s[425]), 'Missing visible carrier');
    assert(await track.isEnabled());
    await active(false);
    return s;
  }

  const seen = await encounter();
  await shot('contact');
  assert.deepEqual(await key('l'), seen, 'Ordering a pursuit revealed new information');
  await active(true);
  const chasing = await advance(1000);
  assert(chasing[296] > seen[296] + 80 && chasing[297] > seen[297]);
  assert.equal(chasing[31], -1);
  await shot('tracking');
  await key('Space');
  assert.deepEqual(await advance(3000), chasing, 'Pursuit moved while paused');
  await active(true);
  await key('Space');
  const found = await advance(5500);
  assert.deepEqual(found.slice(31, 33), [3000, 1710]);
  assert(live(found, found[31], found[32]), 'Entrance reported out of sight');
  await active(false);
  await shot('entrance');

  // Take control before the entrance is known. Releasing the movement key
  // must not silently restart pursuit of a still-visible carrier.
  assert.deepEqual(await click('reset'), initial);
  assert.deepEqual(await encounter(), seen);
  await click('shadow');
  await active(true);
  await key('Escape');
  await active(false);
  await key('l');
  await active(true);
  await key('l');
  await active(false);
  // Neither a ground waypoint nor a direct click should coexist with
  // carrier tracking. Starting a new pursuit clears either queued order.
  const field = await page.locator('#board').boundingBox();
  for (const shift of [false, true]) {
    await click('shadow');
    await active(true);
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.click(field.x + field.width / 4, field.y + field.height / 2);
    if (shift) await page.keyboard.up('Shift');
    assert.deepEqual(await advance(), seen);
    await active(false);
  }
  await click('shadow');
  await active(true);
  const started = await advance(500);
  await page.keyboard.down('a');
  const broke = await advance(500);
  await page.keyboard.up('a');
  await active(false);
  assert(broke[296] < started[296] - 70 && broke[427] > 0);
  const idle = await advance(500);
  assert(Math.hypot(idle[296] - broke[296], idle[297] - broke[297]) <= 2, 'Manual takeover lost');

  // Start later, at the edge of sight. This carrier slips into fog before
  // the scout can catch it. A last-seen marker is not a valid live target.
  assert.deepEqual(await click('reset'), initial);
  await encounter();
  const edge = await advance(1700);
  assert(edge[427] > 0 && live(edge, edge[424], edge[425]));
  await key('l');
  await active(true);
  const last = await advance(170);
  assert.equal(last[30], 551);
  assert(last[427] > 0);
  await active(true);
  const lost = await advance(30);
  assert.equal(lost[30], 552);
  assert.equal(lost[33], 0, 'Expected contact to break on this tick');
  await active(false);
  // One more frame lets the last short steering step finish.
  const gone = await advance(300);
  assert(gone[296] > edge[296] + 10, 'Late pursuit never started');
  assert.deepEqual(gone.slice(31, 34), [-1, -1, 0]);
  assert(gone.slice(424, 552).every((v) => !v));
  await active(false);
  assert(await track.isDisabled());
  assert.match(await page.locator('#alert').innerText(), /last seen/i);
  await shot('lost');
  await key('l');
  const stopped = await advance(3000);
  assert.deepEqual(stopped.slice(296, 298), gone.slice(296, 298), 'Chased a ghost');
  assert.equal(stopped[31], -1);
  await active(false);
  console.log('PASS · Visible carrier, pause, entrance discovery, manual takeover and lost sight');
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
