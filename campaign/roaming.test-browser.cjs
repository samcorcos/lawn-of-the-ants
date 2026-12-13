'use strict';
// node campaign/roaming.test-browser.cjs [path/to/lawn.html]
// Only the embedded clock is controlled. Pan and issue orders through the player UI.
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
  const match = page.locator('#match');
  const field = page.frameLocator('#match');
  const advance = (seconds = 0.5) =>
    match.evaluate((el, t) => el.contentWindow.advance(t), seconds);
  async function hold(key, seconds) {
    await page.keyboard.down(key);
    const s = await advance(seconds);
    await page.keyboard.up(key);
    return s;
  }
  async function click(id) {
    const button = field.locator('#' + id);
    await button.waitFor();
    assert(await button.isEnabled(), id + ' disabled');
    // Frozen animation time precludes a stability wait.
    await button.click({ force: true });
  }
  async function number() {
    const label = await field.locator('#yard').innerText();
    assert.match(label, /^yard [0-9]+/i);
    return Number(label.split(' ')[1]);
  }
  function opening(s, classic = false) {
    assert.equal(s[30], 0, 'No order yet');
    assert.equal(s[27], 600);
    assert((classic ? [1200] : [690, 1710]).includes(s[28]), 'Wrong home latitude');
    assert.deepEqual(s.slice(31, 34), [-1, -1, 0], 'Premature red sighting');
    assert(s.slice(424, 552).every((x) => !x), 'Red worker leaked through fog');
    assert(s.slice(576, 592).every((x) => !x), 'Hidden planter exposed');
    const known = [];
    for (let i = 40; i < 296; i += 16) {
      if (s[i + 4]) known.push(s[i + 10]);
      else assert(s.slice(i, i + 16).every((x) => !x), 'Hidden food exposed');
    }
    assert.deepEqual(known, [0], 'Expected only the starter clover');
  }
  async function enter(n) {
    const url = pathToFileURL(file);
    if (n !== undefined) url.searchParams.set('yard', n);
    if (n !== undefined || page.url() !== url.href) await page.goto(url.href);
    await page.click('#skirmish');
    await page.waitForFunction(() => !!document.querySelector('#match')?.contentWindow?.state);
    const s = await advance();
    if (n !== undefined) assert.equal(await number(), n);
    opening(s, n === 8);
    return s;
  }

  await enter(8);
  const random = await enter();
  const first = await number();
  await click('new');
  await click('exitMatch');
  await match.waitFor({ state: 'detached' });
  await enter();
  assert.notEqual(await number(), first, 'Menu reopened the previous random yard');
  assert.deepEqual(await enter(first), random, 'Displayed yard does not replay');
  const initial = await enter(27);
  assert.deepEqual(await hold('ArrowRight', 3), initial, 'Panning explored the yard');
  assert(await match.evaluate((el) => el.contentWindow.camera().x > 2000), 'Camera did not pan');
  await page.keyboard.press('m');
  await page.locator('#live').waitFor();
  const routes = page.locator('#liveTrails button[data-action="scout"]');
  assert.equal(await routes.count(), 1);
  assert.match(await routes.innerText(), /^Clover/i);
  const annotations = () => page.locator('#liveField').getAttribute('aria-label');
  assert.match(await annotations(), /^Home, Clover · [0-9]+$/i);
  await page.click('#liveClose');
  assert.deepEqual(await advance(), initial, 'Opening the colony map explored the yard');

  // Both fixtures start in the south. Only Yard 27 rewards a straight run east.
  async function search(opposite = false) {
    let s = await hold('d', 15);
    assert(s[296] > 2700, 'Scout did not advance');
    if (opposite) {
      assert.deepEqual(s.slice(31, 33), [-1, -1], 'Empty flank gave away the rival entrance');
      s = await hold('w', 6.5);
    }
    assert.equal(s[31], 3000, 'Scout never found the red entrance');
    assert.equal(s[32], opposite ? 690 : 1710);
    assert.equal(s[704 + Math.floor(s[32] / 37.5) * 96 + Math.floor(s[31] / 37.5)], 2);
    return s;
  }
  const discovered = await search();
  await page.keyboard.press('m');
  await page.locator('#live').waitFor();
  assert.match(await annotations(), /red nest/i);
  await page.click('#liveClose');
  await click('reset');
  assert.equal(await number(), 27);
  assert.deepEqual(await advance(), initial, 'Retry retained scouting knowledge');
  // Plan a route, inspect the colony map and return to the same scout.
  await click('home');
  await click('pause');
  await advance();
  const box = await field.locator('#board').boundingBox();
  const cam = await match.evaluate((el) => el.contentWindow.camera());
  await page.keyboard.down('Shift');
  for (const [x, y] of [[900, 1710], [900, 1450]]) {
    await page.mouse.click(box.x + (x - cam.x) * box.width / cam.w,
      box.y + (y - cam.y) * box.height / cam.h);
  }
  await page.keyboard.up('Shift');
  assert.deepEqual(await advance(), initial, 'Planning a search revealed the yard');
  const note = field.locator('#orderNote');
  assert.match(await note.innerText(), /2 waypoints queued/);
  await page.keyboard.press('m');
  await page.locator('#live').waitFor();
  assert.equal(await routes.count(), 1);
  await page.click('#liveClose');
  assert.deepEqual(await advance(), initial, 'Map inspection ran the route while paused');
  assert.match(await note.innerText(), /2 waypoints queued/);
  await click('pause');
  const arrived = await advance(4);
  assert.deepEqual(arrived.slice(296, 298), [900, 1450]);
  assert.doesNotMatch(await note.innerText(), /waypoint/);
  await click('reset');
  assert.deepEqual(await advance(), initial);
  assert.deepEqual(await search(), discovered, 'Identical orders diverged on retry');
  await click('new');
  await click('freshYard');
  opening(await advance());
  assert.notEqual(await number(), 27, 'New yard reused the same map');
  await click('new');
  const yard = field.locator('#yardNumber');
  for (const invalid of ['0', '1000000', '1.2']) {
    await yard.fill(invalid);
    assert(await yard.evaluate((el) => !el.validity.valid));
  }
  await yard.fill('29');
  await yard.press('Enter');
  const other = await advance();
  assert.equal(await number(), 29);
  opening(other);
  await search(true);
  assert.deepEqual(await enter(29), other, 'Typed yard and shared link disagree');
  assert.deepEqual(errors, []);
  console.log('PASS · Fresh skirmishes, shareable yards, camera fog, paused routes, manual discovery and deterministic retry');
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
