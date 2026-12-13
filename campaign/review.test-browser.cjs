'use strict';
// node campaign/review.test-browser.cjs [path/to/lawn.html]
// Requires Playwright and Chromium. Uses a fresh profile and real game inputs.
// Only the game iframe clock is accelerated. Playback runs on the browser clock.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const file = pathToFileURL(resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'))).href;
const name = 'Wild Thyme';
const errors = [];

async function open(browser) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    acceptDownloads: true,
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(6000);
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.context().route(/^https?:/i, (route) => {
    errors.push('External request to ' + route.request().url());
    return route.abort();
  });
  page.on('websocket', (socket) => errors.push('External socket to ' + socket.url()));
  await page.addInitScript(() => {
    if (window === window.top) return;
    let now = 0;
    const pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => pending.push(callback);
    window.advance = (seconds) => {
      const snapshot = window.state;
      for (let i = 0; i < seconds * 2 && !snapshot()[2]; i++) {
        now += 500;
        for (const callback of pending.splice(0)) callback(now);
      }
      return Array.from(snapshot());
    };
  });
  await page.goto(file);
  await page.locator('#launch').waitFor();
  return page;
}

async function race(page, win) {
  await page.locator(win ? '#launch' : '#replay').click();
  const frame = await (await page.locator('#play').elementHandle()).contentFrame();
  await frame.locator('#board').waitFor();
  const advance = (seconds) => frame.evaluate((dt) => window.advance(dt), seconds);
  const start = await advance(1);
  assert.equal(start[20], 1);
  assert.equal(start[0], 0);
  // Both attempts start with clover. Omit protein and brood in the retry.
  const plan = win ? { 0: '1', 5: '3', 6: '+', 7: '+', 16: 'B', 17: '+', 18: '+' } : { 0: '1' };
  let time = 0;
  for (const [at, order] of Object.entries(plan)) {
    const s = await advance(Number(at) - time);
    time = Number(at);
    assert.equal(s[0], time);
    if (order === '+' || order === 'B') {
      const button = frame.locator(order === '+' ? '#plus0' : '#brood');
      assert(await button.isEnabled());
      await button.click({ force: true }); // Frame stability polling needs the real clock.
    } else await page.keyboard.press(order);
  }
  const end = await advance(start[1] - time);
  assert.equal(end[2], win ? 1 : 4);
  await page.locator('#result').waitFor();
  assert.equal(await page.locator('#archiveStatus').textContent(), '');
  assert.match(await page.locator('#caption').innerText(), /1 of 5/i);
  assert.deepEqual(errors, []);
  return end;
}

async function review(page, source, end, imported = false) {
  await page.locator('#review').waitFor();
  const sourceText = await page.locator('#reviewSource').textContent();
  assert.match(sourceText, source);
  assert.match(sourceText, end[2] === 1 ? /victory/i : /rival victory/i);
  assert.equal(await page.locator('#reviewTitle').textContent(), 'First light');
  const slider = page.locator('#scrubber');
  const tick = async () => Number(await slider.inputValue());
  const total = Math.round(end[0] * 30);
  assert.equal(Number(await slider.getAttribute('max')), total);
  assert.equal(await tick(), 0);
  const branch = page.locator('#branch');
  assert.equal(await branch.isVisible(), !imported);
  assert.equal(await page.locator('#saveReplay').isVisible(), !imported);
  if (!imported) assert(await branch.isEnabled());
  const stocks = async () => (await page.locator('#stocks dd').allTextContents()).map(Number);
  assert.deepEqual(await stocks(), [12, 0, 0]);
  await slider.press('End');
  assert.equal(await tick(), total);
  assert.deepEqual(await stocks(), [end[3], end[4], end[7]]);
  assert.equal(await page.locator('#moments [aria-current]').getAttribute('data-kind'), 'finish');
  if (!imported) assert(await branch.isDisabled());
  await slider.press('Home');
  assert.equal(await tick(), 0);
  assert.deepEqual(await stocks(), [12, 0, 0]);
  assert.equal(await page.locator('#reviewError').textContent(), '');
  assert.deepEqual(errors, []);
}

async function controls(page) {
  const slider = page.locator('#scrubber');
  const tick = async () => Number(await slider.inputValue());
  const max = Number(await slider.getAttribute('max'));
  const field = page.locator('#field');
  const image = () => field.evaluate((c) => c.toDataURL());
  const opening = await image();
  await page.locator('#filmSpeed').click();
  assert.equal(await page.locator('#filmSpeed').textContent(), '4×');
  await page.locator('#filmPlay').click();
  await page.waitForFunction(() => Number(document.querySelector('#scrubber').value) >= 10);
  await page.locator('#filmPlay').click();
  const paused = await tick();
  assert(paused > 0 && paused < max);
  assert.equal(await page.locator('#filmPlay').textContent(), 'Play');
  assert((await image()) !== opening, 'Playback did not redraw the field');
  assert.equal(await tick(), paused);
  await page.locator('#graph').click();
  assert(Math.abs((await tick()) - max / 2) < 5);
  assert(Math.abs(Number(await page.locator('#needle').getAttribute('x1')) - 150) < 2);
  const brood = page.locator('#moments [data-kind="brood"]').last();
  await brood.click();
  assert.equal(await brood.getAttribute('aria-current'), 'true');
  assert.equal(await page.locator('#broods').textContent(), '1');
  // The original result is still behind the viewer. Practice should open
  // a separate paused mission at the precise selected frame and return here.
  const selected = await tick();
  const stocks = (await page.locator('#stocks dd').allTextContents()).map(Number);
  await page.locator('#branch').click();
  const practice = await (await page.locator('#practicePlay').elementHandle()).contentFrame();
  await practice.locator('#board').waitFor();
  const s = await practice.evaluate(() => window.advance(1));
  assert.equal(Math.round(s[0] * 30), selected);
  assert.deepEqual([s[3], s[4], s[7]], stocks);
  await practice.locator('#map').click({ force: true });
  await field.waitFor();
  assert.equal(await tick(), selected);
  assert.equal(await page.locator('#practicePlay').count(), 0);
  await slider.press('Home');
  assert((await image()) === opening, 'Reverse seek did not recover the opening field');
}

async function download(page) {
  const pending = page.waitForEvent('download');
  await page.locator('#saveReplay').click();
  const item = await pending;
  assert.match(item.suggestedFilename(), /^lawn-mission-1-[a-f0-9]{8}\.json$/);
  const chunks = [];
  for await (const chunk of await item.createReadStream()) chunks.push(chunk);
  const buffer = Buffer.concat(chunks);
  assert(!buffer.includes(name), 'Replay exposed the colony name');
  return { name: item.suggestedFilename(), mimeType: 'application/json', buffer };
}

async function upload(page, recording) {
  const pending = page.waitForEvent('filechooser');
  await page.locator('#loadRace').click();
  const picker = await pending;
  assert.equal(await picker.element().getAttribute('id'), 'raceFile');
  await picker.setFiles(recording);
}

async function journal(page, count) {
  await page.reload();
  assert.match(await page.locator('#status').innerText(), new RegExp(count + ' of 5', 'i'));
  await page.locator('#journal').click();
  await page.locator('#book').waitFor();
  const entries = await page.locator('#records p').allTextContents();
  assert.equal(entries.length, 5);
  assert.equal(entries.filter((entry) => /first win/i.test(entry)).length, count);
  if (count) {
    assert.equal(await page.locator('#bookName').textContent(), name);
    assert.equal(await page.locator('.savedRaces button').count(), 2);
  } else assert.equal(await page.locator('.savedRaces button').count(), 0);
  return entries;
}

async function run(browser) {
  const page = await open(browser);
  await page.locator('#name').fill(name);
  const victory = await race(page, true);
  await page.locator('#watch').click();
  await review(page, /your race/i, victory);
  await controls(page);
  const saved = await download(page);
  await page.locator('#closeReview').click();
  const loss = await race(page, false);
  await page.locator('#return').click();
  const entries = await journal(page, 1);
  async function archived() {
    for (const [source, state] of [[/latest race/i, loss], [/first recorded win/i, victory]]) {
      await page.locator('.savedRaces button').filter({ hasText: source }).click();
      await review(page, source, state);
      await page.locator('#closeReview').click();
    }
  }
  await archived();
  const corrupt = JSON.parse(saved.buffer);
  corrupt.summary.sugar++;
  for (const text of ['{broken', JSON.stringify(corrupt)]) {
    await upload(page, { ...saved, buffer: Buffer.from(text) });
    await page.locator('#fileError').waitFor({ state: 'visible' });
    assert.match(await page.locator('#fileError').innerText(), /replay/i);
    assert(!(await page.locator('#review').isVisible()));
  }
  async function imported(target) {
    await upload(target, saved);
    await review(target, /imported replay.*view only/i, victory, true);
    await target.locator('#moments [data-kind="brood"]').first().click();
    assert(!(await target.locator('#branch').isVisible()));
    assert.equal(await target.locator('#practicePlay').count(), 0);
    await target.locator('#closeReview').click();
    assert.equal(await target.locator('#fileError').innerText(), '');
  }
  await imported(page);
  assert.deepEqual(await journal(page, 1), entries);
  await archived();
  // A new player must not gain a victory, an unlock or a practice slot by import.
  const fresh = await open(browser);
  const empty = await journal(fresh, 0);
  await imported(fresh);
  assert.deepEqual(await journal(fresh, 0), empty);
  assert(await fresh.locator('#chapters button').nth(1).isDisabled());
  assert.deepEqual(errors, []);
  console.log('PASS — win, retry loss, playback, two saved races, local import, no network requests');
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(errors, error);
  process.exitCode = 1;
});
