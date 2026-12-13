'use strict';
// node campaign/carrier-resume.test-browser.cjs [path/to/tactical/lawn.html]
// Ordinary skirmish. Recreate the decision with real clicks, never via practice
// or injected saves. The only driven input outside the UI is the field clock.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const yard = process.env.YARD_DIR || resolve(__dirname, '../prototypes/yard');
const { drills } = require(resolve(yard, 'decisions.js'));

const drill = drills.find((d) => d.yard === 603540);
const file = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));
const home = (s) => s.slice(31, 33);
const scout = (s) => s.slice(296, 298);
const visible = (s, x, y) => s[704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5)] === 2;

async function check(browser) {
  // A 1:1 whole-yard field gives the opening clicks exact integer coordinates.
  const page = await browser.newPage({ viewport: { width: 3984, height: 2536 }, deviceScaleFactor: 0.375 });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    if (window.frameElement?.id !== 'match') return;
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
  const scene = page.locator('#match');
  const control = (id) => page.frameLocator('#match').locator('#' + id);
  const key = (k) => page.keyboard.press(k);
  async function click(id) {
    assert(await control(id).isEnabled(), id + ' unavailable');
    await control(id).click({ force: true }); // The field clock is frozen.
  }
  async function advance(ms = 0) {
    const s = await scene.evaluate((el, dt) => el.contentWindow.advance(dt), ms);
    assert.deepEqual(errors, []);
    return s;
  }
  async function open(selector) {
    await page.click(selector);
    await page.waitForFunction(() => !!document.querySelector('#match')?.contentWindow?.state);
    return advance(500);
  }
  async function point(x, y, button = 'left') {
    const cam = await scene.evaluate((el) => el.contentWindow.camera());
    const rect = await control('board').boundingBox();
    await page.mouse.click(rect.x + rect.width * (x - cam.x) / cam.w,
      rect.y + rect.height * (y - cam.y) / cam.h, { button });
  }
  async function tracking(active) {
    assert.equal(await control('shadow').getAttribute('aria-pressed'), String(active));
  }
  async function save(s) {
    await click('new');
    await click('saveMatch');
    await scene.waitFor({ state: 'detached' });
    const record = await page.evaluate(() => JSON.parse(localStorage.getItem('lawn.skirmish.v3')));
    assert.equal(record.tape.seed, drill.yard - 1);
    assert.equal(record.tape.tick, s[30]);
    assert.deepEqual(record.tape.commands.slice(0, 26), drill.plan);
    return record;
  }
  async function restore(s, active) {
    await page.reload();
    const resumed = await open('#resumeMatch');
    assert.equal(resumed.length, 6848);
    assert.equal(resumed.findIndex((n, i) => n !== s[i]), -1, 'Restored state or fog changed');
    assert.equal(await control('pause').innerText(), 'Resume');
    await tracking(active);
  }

  const url = pathToFileURL(file);
  url.searchParams.set('yard', String(drill.yard));
  await page.goto(url.href);
  const start = await open('#skirmish');
  assert.equal(start[30], 0);
  await key('-');
  await key('-');
  let s = await advance();
  assert.equal(drill.plan.length, 26);
  for (const [t, x, y, a] of drill.plan) {
    s = await advance((t - s[30]) * 1000 / 30);
    assert.equal(s[30], t);
    if (!a) await point(x, y);
    else if (a <= 16) await click('plus' + (a - 1));
    else if (a <= 32) await click('minus' + (a - 17));
    else await click(a === 33 ? 'brood' : 'found' + (a - 34));
  }
  const choice = await advance(1000);
  assert.equal(choice[30], 1590);
  assert.deepEqual(scout(choice), [2093, 565]);
  assert.deepEqual(home(choice), [-1, -1]);
  const carriers = [];
  for (let r = 424; r < 552; r += 8) {
    if (choice[r + 6] && choice[r + 5] === 2 && choice[r + 3] > 0 &&
        visible(choice, choice[r], choice[r + 1])) carriers.push([choice[r], choice[r + 1]]);
  }
  carriers.sort(([x, y], [u, v]) => Math.hypot(x - choice[296], y - choice[297]) -
    Math.hypot(u - choice[296], v - choice[297]));
  assert.deepEqual(carriers, [[1800, 519], [2434, 597]]);
  await click('pause');
  await point(...carriers[1], 'right');
  await advance();
  await tracking(true);
  const saved = await save(choice);
  assert.equal(saved.tape.commands.length, 26);
  assert.deepEqual(saved.details.carrierWatch, {
    seat: 0, tick: 1590, nest: false, x: 2434, y: 597, cargo: 4, scout: false,
  });

  await restore(choice, true);
  await click('pause');
  const before = await advance(3334);
  assert.equal(before[30], 1690);
  assert.deepEqual(home(before), [-1, -1]);
  await tracking(true);
  const found = await advance(34);
  assert.equal(found[30], 1691);
  assert.deepEqual(home(found), [3000, 690]);
  assert(visible(found, ...home(found)));
  await tracking(false);

  // Restart the same explicit save. A player's own order overrides pursuit.
  await restore(choice, true);
  await page.keyboard.down('a');
  await click('pause');
  const manual = await advance(1000);
  await page.keyboard.up('a');
  assert(manual[296] < choice[296] - 140);
  await tracking(false);
  const idle = await advance(3000);
  assert.deepEqual(home(idle), [-1, -1]);
  await tracking(false);

  // Reuse the save once more, this time deliberately opting for the nearest
  // carrier. Losing sight must clear the watch and emit no more steering.
  await restore(choice, true);
  await key('l');
  await advance();
  await tracking(false);
  await key('l');
  await advance();
  await tracking(true);
  await click('pause');
  const contact = await advance(3067);
  assert.equal(contact[30], 1682);
  await tracking(true);
  const lost = await advance(33);
  assert.equal(lost[30], 1683);
  assert.deepEqual(scout(lost), [1826, 790]);
  assert.deepEqual(home(lost), [-1, -1]);
  await tracking(false);
  const stopped = await save(lost);
  assert.equal(stopped.details.carrierWatch, null);
  await restore(lost, false);
  await click('pause');
  const end = await advance(11900);
  assert.equal(end[30], 2040);
  assert.deepEqual(home(end), [-1, -1]);
  await tracking(false);
  const after = await save(end);
  assert.deepEqual(after.tape.commands, stopped.tape.commands, 'Steering continued after carrier loss');
  assert.deepEqual(errors, []);
  console.log('PASS · Yard 603540 · 26 real orders, chosen carrier on reload, manual takeover and lost contact');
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
