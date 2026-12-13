'use strict';
// node campaign/grass-portion.test-browser.cjs [path/to/tactical/lawn.html]
// Use the real journal, mission controls and engine. Freeze only the field clock.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const file = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));
const counts = (s) => [s[45], s[61], s[77], s[93], s[24]];
const tick = (s) => Math.round(s[0] * 30);

async function play(browser, reload) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    if (window.frameElement?.id !== 'play') return;
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frames.push(fn);
    window.advance = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        now += dt;
        ms -= dt;
        for (const fn of frames.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });

  const scene = page.locator('#play');
  const control = (id) => page.frameLocator('#play').locator('#' + id);
  const key = (k) => page.keyboard.press(k);
  async function click(id) {
    assert(await control(id).isVisible(), id + ' hidden');
    assert(await control(id).isEnabled(), id + ' disabled');
    await control(id).click({ force: true }); // Field animation clock is controlled.
  }
  async function advance(ms = 0) {
    const state = await scene.evaluate((frame, dt) => frame.contentWindow.advance(dt), ms);
    assert.deepEqual(errors, []);
    assert.equal(state.length, 720);
    return state;
  }
  async function launch() {
    await page.locator('#launch').click();
    await page.waitForFunction(() => document.querySelector('#play')?.contentWindow?.state?.()[20] === 1);
    await control('routeView').waitFor();
    return advance(500);
  }
  async function checkpoint(s) {
    assert.deepEqual(await advance(500), s, 'Paused world changed before save');
    if (!reload) return;
    await click('map');
    await page.locator('#launch').waitFor();
    await page.reload();
    assert.match(await page.locator('#launch').innerText(), /Resume/);
    assert.deepEqual(await launch(), s, 'Restored world changed at tick ' + tick(s));
    assert.equal(await control('pause').innerText(), 'Resume');
  }
  async function selected(count) {
    assert.equal(await control('pickParty').getAttribute('aria-pressed'), String(count > 0));
    assert.equal(await control('recallParty').isEnabled(), count > 0);
    assert.equal(await control('crewCount').isVisible(), count > 0);
    if (count > 0) {
      assert.equal(await control('crewCount').innerText(), count + ' / 3');
      assert.equal(await control('crewFewer').isEnabled(), count > 1);
      assert.equal(await control('crewMore').isEnabled(), count < 3);
    }
  }
  try {
    await page.goto(pathToFileURL(file).href);
    assert.equal(tick(await launch()), 0);
    const mode = await scene.evaluate((frame) => frame.contentWindow.tacticalMode());
    if (process.env.NO_WEBGL) assert.equal(mode, 'canvas');
    await key('1');
    assert.equal((await advance(5000))[44], 1);
    await key('3');
    assert.deepEqual(counts(await advance(5500)), [2, 0, 2, 0, 2]);
    await click('plus0');
    const staffed = await advance(34);
    assert.equal(tick(staffed), 316);
    assert.deepEqual(counts(staffed), [3, 0, 2, 0, 1]);
    for (const a of [112, 120]) assert.deepEqual(staffed.slice(a + 3, a + 6), [2, 0, 2]);
    await click('pause');

    for (const [k, n] of [['q', 3], ['[', 2], ['[', 1], [']', 2]]) {
      await key(k);
      assert.deepEqual(await advance(), staffed, 'Editing a selection issued an order');
      await selected(n);
    }
    await checkpoint(staffed);
    await selected(2);

    await key('3');
    assert.deepEqual(await advance(), staffed);
    await selected(0);
    await click('pause');
    const released = await advance(34);
    assert.equal(tick(released), 317);
    assert.deepEqual(counts(released), [2, 0, 2, 0, 2]);
    await click('pause');
    await checkpoint(released);
    await selected(0);

    // One worker is free pending the matching send, one still needs to
    // be released after the cooldown, and one must stay on clover.
    await click('pause');
    const sent = await advance(34);
    assert.equal(tick(sent), 318);
    assert.deepEqual(counts(sent), [2, 0, 3, 0, 1]);
    const waiting = await advance(434);
    assert.equal(tick(waiting), 331);
    assert.deepEqual(counts(waiting), counts(sent));
    const second = await advance(34);
    assert.equal(tick(second), 332);
    assert.deepEqual(counts(second), [1, 0, 3, 0, 2]);
    const finished = await advance(34);
    assert.deepEqual(counts(finished), [1, 0, 4, 0, 1]);
    assert.equal(finished[46], 2, 'Original workers abandoned their loaded trips');
    assert.equal(finished[52], staffed[52], 'A load was credited early');
    const delivered = await advance(2500);
    assert.deepEqual(counts(delivered), counts(finished), 'The remaining clover worker was reassigned');
    assert.equal(delivered[52], staffed[52] + 4, 'Wrong amount delivered');
    assert.deepEqual(delivered.slice(104, 110), staffed.slice(104, 110), 'Transfer moved the scout');
    assert.deepEqual(errors, []);
    return { mode, staffed, released, sent, waiting, second, finished, delivered };
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.NO_WEBGL ? ['--disable-webgl', '--disable-gpu'] : [],
  });
  try {
    const control = await play(browser, false);
    assert.deepEqual(await play(browser, true), control);
    console.log('PASS ·', control.mode, 'two of three workers, selected and mid-transfer reloads, full state parity');
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
