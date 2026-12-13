'use strict';
// node file-browser.cjs [path/to/second-wave.html]
// Exercise the browser's download and file chooser. Only the clock is controlled.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const url = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/second-wave.html')));
async function exercise(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    offline: true,
    acceptDownloads: true,
  });
  const errors = [];
  context.on('request', (r) => {
    if (!/^(file|blob|data):/.test(r.url())) errors.push(r.url());
  });
  await context.addInitScript(() => {
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frames.push(fn);
    window.advanceFrames = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        now += dt;
        ms -= dt;
        for (const fn of frames.splice(0)) fn(now);
      } while (ms > 0);
    };
  });
  async function tab() {
    const p = await context.newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror', (err) => errors.push(err.stack));
    await p.goto(url.href);
    await p.waitForFunction(() => !!window.state, null, { polling: 30 });
    const run = (ms = 0) => p.evaluate((dt) => window.advanceFrames(dt), ms);
    const key = async (k) => {
      await p.keyboard.press(k);
      await run();
    };
    const click = async (selector) => {
      const b = p.locator(selector);
      assert(await b.isEnabled(), selector);
      const r = await b.boundingBox();
      assert(r, selector);
      await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
      await run();
    };
    const scout = async (x, y) => {
      const b = await p.locator('#board').boundingBox();
      await p.mouse.click(b.x + x * b.width, b.y + y * b.height);
      await run();
      assert.match(await p.locator('#order').innerText(), /^Queued · Scout/);
    };
    const checkLayout = async (selector) => {
      const clipped = await p.locator(selector).evaluateAll((buttons) =>
        buttons
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.left < 0 ||
              r.right > innerWidth ||
              r.top < 0 ||
              r.bottom > innerHeight ||
              b.scrollWidth > b.clientWidth ||
              b.scrollHeight > b.clientHeight ||
              !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            );
          })
          .map((b) => b.id || b.textContent),
      );
      assert.deepEqual(clipped, [], 'Clipped or covered controls at 1280×720');
    };
    const snapshot = () =>
      p.evaluate(() => ({
        field: window.state(),
        camera: window.camera(),
        labels: ['chapter', 'order', 'speed', 'pause'].map((id) => document.getElementById(id).textContent),
        selected: Array.from(document.querySelectorAll('#team [aria-pressed=true]'), (b) => b.id),
        queued: !document.querySelector('#cancel').hidden,
      }));
    const files = async () => {
      await checkLayout('header button');
      await click('#files');
      assert(await p.locator('#archive').isVisible());
      await checkLayout('#archive button');
    };
    const choose = async (file) => {
      const [picker] = await Promise.all([p.waitForEvent('filechooser'), click('#upload')]);
      await picker.setFiles(file);
    };
    await run();
    return { p, run, key, click, scout, snapshot, files, choose };
  }

  const a = await tab();
  await a.key('m');
  await a.scout(0.64, 0.48);
  await a.key('Space');
  await a.run(2515); // 75 ticks plus 45% of the next one.
  await a.scout(0.71, 0.32);
  await a.key('1');
  await a.key('3');
  await a.click('#speed');
  await a.files(); // Opening the file dialog during play must pause the game.
  const saved = await a.snapshot();
  assert.equal(saved.field.tick, 75);
  assert(saved.queued);
  assert.deepEqual(saved.selected, ['worker0', 'worker2']);
  assert.equal(saved.labels[3], 'Resume');
  const [download] = await Promise.all([a.p.waitForEvent('download'), a.click('#download')]);
  assert.equal(await download.failure(), null);
  assert.match(download.suggestedFilename(), /tick-75\.json$/);
  const path = await download.path();
  const raw = readFileSync(path, 'utf8');
  const data = JSON.parse(raw);
  assert.equal(data.orders.length, 1);
  assert.equal(data.subTick, 450);
  assert.equal(data.selection, 5);
  assert(data.overview && data.pending && data.speed === 2);
  await a.run(1500);
  assert.deepEqual(await a.snapshot(), saved);
  await a.click('#archive [data-close]');

  const b = await tab();
  await b.key('h');
  await b.scout(0.77, 0.52);
  await b.key('2');
  const original = await b.snapshot();
  assert(original.queued && original.selected.length === 1);
  assert.notDeepEqual(original.camera, saved.camera);
  // Whitespace keeps the oversized file valid JSON, isolating the file size check.
  for (const bad of ['{', JSON.stringify({ ...data, version: 999 }), raw.padEnd(16385)]) {
    await b.files();
    await b.choose({ name: 'field.json', mimeType: 'application/json', buffer: Buffer.from(bad) });
    await b.p.waitForFunction(
      () => /unchanged/.test(document.querySelector('#fileStatus').textContent),
      null,
      { polling: 30 },
    );
    assert(await b.p.locator('#archive').isVisible());
    await b.click('#archive [data-close]');
    await b.run(1000);
    assert.deepEqual(await b.snapshot(), original);
  }
  // A dialog close event can arrive after the next file read begins.
  // Finish the old read first. Only the new dialog can restore the game.
  await b.p.evaluate(async (raw) => {
    const dialog = document.querySelector('#archive');
    const picker = document.querySelector('#filePicker');
    const open = () => document.querySelector('#files').click();
    const read = () => {
      let finish;
      const file = new File([raw], 'field.json');
      const delayed = new Promise((resolve) => { finish = resolve; });
      Object.defineProperty(picker, 'files', { configurable: true, value: [file] });
      file.text = () => delayed;
      const done = picker.onchange();
      delete picker.files;
      return () => { finish(raw); return done; };
    };
    open();
    const old = read();
    const closed = new Promise((done) => dialog.addEventListener('close', done, { once: true }));
    dialog.close();
    open();
    await old();
    if (!dialog.open) throw new Error('Cancelled read overwrote a newly opened field');
    const slow = read();
    // Begin another selection and cancel it before a file is chosen.
    picker.addEventListener('click', (e) => e.preventDefault(), { once: true });
    document.querySelector('#upload').click();
    await slow();
    if (!dialog.open) throw new Error('Previous file won after another picker opened');
    const current = read();
    await closed;
    await current();
    if (dialog.open) throw new Error('Late close discarded a new read');
  }, raw);
  await b.run();
  assert.deepEqual(await b.snapshot(), saved);
  await b.key('4');
  assert.notDeepEqual(await b.snapshot(), saved);
  await b.files();
  await b.choose(path);
  await b.p.waitForFunction(() => !document.querySelector('#archive').open, null, { polling: 30 });
  await b.run(1000);
  assert.deepEqual(await b.snapshot(), saved);
  for (const tab of [a, b]) {
    await tab.key('m'); // Restore the camera from before entering overview.
    await tab.key('Space');
    await tab.run(1000);
    await tab.key('Space');
    assert.deepEqual(
      await tab.p.evaluate(async () => [
        localStorage.length,
        sessionStorage.length,
        (await indexedDB.databases()).length,
        (await caches.keys()).length,
      ]),
      [0, 0, 0, 0],
    );
  }
  const after = await a.snapshot();
  assert.equal(after.field.tick, 135);
  assert(!after.queued);
  assert.notDeepEqual(after.camera, saved.camera);
  assert.deepEqual(await b.snapshot(), after);
  // With 749 ms at 2x the restored fraction decides which side of the
  // order boundary the player reaches. Dropping it would stop at 179.
  for (const tab of [a, b]) {
    await tab.key('Space');
    await tab.run(749);
    await tab.key('Space');
    assert.equal((await tab.snapshot()).field.tick, 180);
  }
  assert.deepEqual(await a.snapshot(), await b.snapshot());
  assert.deepEqual(await context.cookies(), []);
  assert.deepEqual(errors, []);
  await context.close();
  console.log('Offline 1280×720: save at 75, reject bad files, restore in a second tab, match at 135 and 180.');
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await exercise(browser);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
