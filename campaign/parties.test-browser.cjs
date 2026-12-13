'use strict';
// node campaign/parties.test-browser.cjs [path/to/lawn.html]
// Interrupt a two-command worker transfer on the tick between release and
// assignment. Use real keyboard orders, the bundled engine and a controlled clock.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));

async function play(browser, reload) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.setDefaultTimeout(7000);
  page.on('pageerror', (err) => errors.push(err.stack));
  await page.addInitScript(() => {
    if (window.frameElement?.id !== 'play') return;
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frames.push(fn);
    window.advance = (ms) => {
      while (ms > 0) {
        const dt = Math.min(ms, 500);
        now += dt;
        ms -= dt;
        for (const fn of frames.splice(0)) fn(now);
      }
      return Array.from(window.state());
    };
  });
  const frame = page.frameLocator('#play');
  const key = (k) => page.keyboard.press(k);
  async function advance(ms) {
    const s = await page.locator('#play').evaluate((el, t) => el.contentWindow.advance(t), ms);
    assert.deepEqual(errors, []);
    assert.equal(s.length, 720);
    return s;
  }
  async function launch() {
    await page.locator('#launch').click();
    await page.waitForFunction(() => document.querySelector('#play')?.contentWindow?.state?.()[20] === 1);
    return advance(500);
  }
  const counts = (s) => [s[45], s[61], s[77], s[93], s[24]];
  const picked = () => frame.locator('#pickParty').getAttribute('aria-pressed');
  try {
    await page.goto(pathToFileURL(file).href);
    assert.equal((await launch())[0], 0);
    await key('1');
    assert.equal((await advance(5000))[44], 1, 'Clover not discovered');
    await key('3');
    const carrying = await advance(5500);
    assert.deepEqual(counts(carrying), [2, 0, 2, 0, 2]);
    for (const slot of [112, 120])
      assert.deepEqual(carrying.slice(slot + 3, slot + 6), [2, 0, 2], 'Expected two loaded clover workers');

    await key('Space');
    await key('q');
    assert.deepEqual(await advance(500), carrying);
    assert.equal(await picked(), 'true');
    assert.match(await frame.locator('#orderHelp').textContent(), /Clover selected/);
    await key('3');
    assert.deepEqual(await advance(500), carrying, 'Moved during paused transfer');
    assert.equal(await picked(), 'false');
    assert.match(await frame.locator('#orderHelp').textContent(), /Clover → Fly/);
    await key('Space');
    const halfway = await advance(34);
    assert.equal(Math.round(halfway[0] * 30), 316);
    assert.deepEqual(counts(halfway), [1, 0, 2, 0, 3]);
    await key('Space');
    assert.deepEqual(await advance(500), halfway);
    if (reload) {
      await frame.locator('#map').click({ force: true });
      await page.locator('#launch').waitFor();
      await page.reload();
      assert.match(await page.locator('#launch').textContent(), /Resume/);
      assert.deepEqual(await launch(), halfway, 'Changed the paused world during reload');
      assert.match(await frame.locator('#orderHelp').textContent(), /Clover → Fly/);
    }

    await key('Space');
    const assigned = await advance(34);
    assert.deepEqual(counts(assigned), [1, 0, 3, 0, 2], 'Lost or duplicated the destination command');
    const moved = await advance(500);
    assert.deepEqual(counts(moved), [0, 0, 4, 0, 2]);
    assert.deepEqual(moved.slice(104, 106), carrying.slice(104, 106), 'Transfer sent the scout');
    assert.equal(moved[46], 2, 'Reassigned workers left their clover trips early');
    assert.equal(moved[52], carrying[52], 'Credited cargo before arrival');
    const delivered = await advance(2500);
    assert.equal(delivered[52], carrying[52] + 4, 'Wrong amount delivered to clover');
    assert.equal(delivered[46], 0);
    assert.deepEqual(counts(delivered), [0, 0, 4, 0, 2]);

    // Stop the recall after the first worker. Escape should not pause or
    // undo the already-issued command. A second recall may finish the job.
    await key('q');
    await advance(34);
    assert.equal(await picked(), 'true');
    await key('x');
    assert.deepEqual(counts(await advance(34)), [0, 0, 3, 0, 3]);
    await key('Escape');
    const stopped = await advance(1000);
    assert(stopped[0] > delivered[0] + 1, 'Escape paused the simulation');
    assert.deepEqual(counts(stopped), [0, 0, 3, 0, 3]);
    // Both shortcuts can arrive between frames. X must read the selection
    // immediately even if the button has not been repainted yet.
    await key('q');
    await key('x');
    const recalled = await advance(1500);
    assert.deepEqual(counts(recalled), [0, 0, 0, 0, 6]);
    return { halfway, assigned, moved, delivered, stopped, recalled };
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
    console.log('PASS · Grass party transfer, mid-command reload, loaded deliveries, cancel and recall');
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
