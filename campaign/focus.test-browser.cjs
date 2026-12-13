'use strict';
// Build campaign/build.py with and without --practice. Run with Playwright
// and Chromium: node campaign/focus.test-browser.cjs [target-directory]
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const dir = resolve(process.argv[2] || resolve(__dirname, 'target'));
const source = (name) => pathToFileURL(resolve(dir, name + '.html')).href;

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror', (error) => errors.push(error.stack));
  const press = (key) => page.keyboard.press(key);
  const focused = async (selector) => {
    try {
      await page.waitForFunction((query) => document.activeElement.matches(query), selector, {
        polling: 40,
      });
    } catch {
      const active = await page.evaluate(() => {
        const el = document.activeElement;
        return el.id || el.dataset.kind || el.tagName;
      });
      assert.fail('Expected ' + selector + ', focused ' + active);
    }
  };
  const tick = async () => Number(await page.locator('#scrubber').inputValue());

  // Keep real playback and browser focus behavior. Only accelerate the
  // campaign game iframe so a race can be completed with the keyboard.
  await page.addInitScript(() => {
    if (window.frameElement?.id !== 'play') return;
    const queue = [];
    let time = 0;
    performance.now = () => time;
    window.requestAnimationFrame = (fn) => queue.push(fn);
    window.advance = (seconds) => {
      for (let i = 0; i < seconds * 2 && !window.state()[2]; i++) {
        time += 500;
        for (const fn of queue.splice(0)) fn(time);
      }
    };
  });

  await page.goto(source('practice'));
  await focused('#closeReview');
  await press('Tab');
  await focused('#filmPlay');
  await press('Tab');
  await press('Tab');
  await focused('#scrubber');
  const initial = await tick();
  await press('Tab');
  await focused('#moments button:first-child');
  await press('End');
  await focused('#moments button:last-child');
  assert(await page.evaluate(() => {
    const list = document.getElementById('moments').getBoundingClientRect();
    const button = document.activeElement.getBoundingClientRect();
    return button.top >= list.top - 1 && button.bottom <= list.bottom + 1;
  }), 'Focused turning point is outside the list');
  await press('Home');
  await press('ArrowDown');
  await focused('#moments button:nth-child(2)');
  await press('ArrowUp');
  await focused('#moments button:first-child');
  assert.equal(await tick(), initial, 'Moving focus changed playback');
  await press('Enter');
  assert.equal(await tick(), 0);
  await press('End');
  await press('Tab');
  await focused('#branch');
  await press('Enter');
  await page.waitForFunction(
    () => document.querySelector('#practicePlay')?.contentWindow?.state?.()[20] === 5,
    null,
    { polling: 40 },
  );
  await focused('#practicePlay');
  await press('Escape');
  await focused('#branch');
  await press('Escape');
  await page.locator('#review').waitFor({ state: 'hidden' });
  await focused('#launch');

  // Native range keys still seek. Start with the final tenth remaining,
  // then leave focus on the practice button while the replay finishes.
  await page.reload();
  await page.locator('#scrubber').press('End');
  const duration = await tick();
  await press('ArrowLeft');
  assert.equal(await tick(), duration - 1);
  await press('PageDown');
  await press('Shift+Tab');
  await press('Enter'); // 4×
  await press('Shift+Tab');
  await focused('#filmPlay');
  await press('Space');
  for (let i = 0; i < 3; i++) await press('Tab');
  await press('End');
  await press('Tab');
  await focused('#branch');
  await page.waitForFunction(() => document.getElementById('branch').disabled);
  await focused('#scrubber');
  await press('Home');
  assert.equal(await tick(), 0);

  // Complete an actual loss and reopen it from the journal. Nested dialogs
  // should restore their own launchers, even when closed via Escape.
  await page.goto(source('lawn'));
  await page.locator('#launch').press('Enter');
  await page.waitForFunction(
    () => document.querySelector('#play')?.contentWindow?.state?.()[20] === 1,
    null,
    { polling: 40 },
  );
  await page.evaluate(() => document.getElementById('play').contentWindow.advance(1));
  await press('1');
  await page.evaluate(() => document.getElementById('play').contentWindow.advance(110));
  await page.locator('#result').waitFor();
  await press('Escape');
  await page.locator('#result').waitFor({ state: 'hidden' });
  await focused('#launch');
  await press('Tab');
  await focused('#journal');
  await press('Enter');
  await focused('.savedRaces button');
  await press('Enter');
  await focused('#closeReview');
  await press('Escape');
  await focused('.savedRaces button');
  await press('Escape');
  await focused('#journal');
  assert.deepEqual(errors, []);
  console.log('PASS — turning points, practice, end of playback, campaign result and journal focus');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
