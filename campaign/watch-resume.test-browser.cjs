'use strict';
// node campaign/watch-resume.test-browser.cjs [path/to/lawn.html]
// Earn access in a fresh profile. Only journey's animation clock is controlled.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const journey = require('./journey.cjs');

function visible(s, x, y) {
  return x >= 0 && x < 3600 && y >= 0 && y < 2400 &&
    s[704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5)] === 2;
}

function hasCarrier(s) {
  for (let r = 424; r < 552; r += 8)
    if (s[r + 6] && s[r + 5] === 2 && s[r + 3] > 0 && visible(s, s[r], s[r + 1]))
      return true;
  return false;
}

function same(actual, expected, reason) {
  assert.equal(actual.length, 6848);
  const slot = actual.findIndex((v, i) => v !== expected[i]);
  assert.equal(slot, -1, reason + ' at slot ' + slot + ': ' + actual[slot] + ' vs ' + expected[slot]);
}

async function check(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.click('#back');
  let frame;
  const key = (k) => page.keyboard.press(k);
  const advance = (seconds = 0.5) => frame.evaluate((dt) => window.advance(dt), seconds);
  const camera = () => frame.evaluate(() => window.camera());
  const shadow = () => frame.locator('#shadow');
  const tracking = async (expected) =>
    assert.equal(await shadow().getAttribute('aria-pressed'), String(expected));
  const mount = async (level) => {
    await page.waitForFunction((n) => document.querySelector('#play')?.contentWindow?.state?.()[20] === n, level);
    frame = await (await page.locator('#play').elementHandle()).contentFrame();
    await frame.locator('#board').waitFor({ state: 'visible' });
    return advance();
  };

  for (const [level, seconds] of [[4, 44], [5, 24]]) {
    await page.locator('#chapters button').nth(level - 1).click();
    await page.click('#launch');
    let baseline;
    for (const resume of [false, true]) {
      if (resume) await frame.locator('#reset').click({ force: true });
      const start = await mount(level);
      assert.equal(start[30], 0);
      assert(await shadow().isVisible());
      assert(await shadow().isDisabled());
      assert(!hasCarrier(start));
      await key('l');
      await tracking(false);
      await key('-');
      await key('-');
      same(await advance(), start, 'Tracking through fog started the clock');
      assert.equal((await camera()).w, 3600);

      // One open-ground order toward the middle of the yard. The two
      // missions use different rivals, so the first loaded red arrives later in 4.
      const board = await frame.locator('#board').boundingBox();
      await page.mouse.click(board.x + board.width / 2, board.y + board.height * 3 / 8);
      const sight = await advance(seconds);
      assert.equal(sight[30], seconds * 30);
      assert(hasCarrier(sight), 'Missing visible red carrier in mission ' + level);
      assert.deepEqual(sight.slice(31, 33), [-1, -1]);
      assert(await shadow().isEnabled());
      await key('Space');
      await key('l');
      same(await advance(), sight, 'Tracking while paused advanced the scout');
      await tracking(true);
      await key('Space');
      const pursuit = await advance(2);
      assert(pursuit[296] > sight[296]);
      assert(hasCarrier(pursuit));
      assert.deepEqual(pursuit.slice(31, 33), [-1, -1]);
      await tracking(true);

      if (resume) {
        same(pursuit, baseline.pursuit, 'Retry diverged before save');
        const view = await camera();
        await page.reload();
        assert.match(await page.locator('#launch').innerText(), /resume/i);
        await page.click('#launch');
        same(await mount(level), pursuit, 'Restored pursuit changed');
        assert.deepEqual(await camera(), view);
        await tracking(true);
        same(await advance(2), pursuit, 'Resume did not wait for permission');
        await key('Space');
      }

      const midway = await advance(3);
      await tracking(true);
      const end = await advance(4);
      assert.equal(end[30], (seconds + 9) * 30);
      assert(visible(end, end[31], end[32]), 'Scout failed to uncover the red nest');
      await tracking(false);
      if (resume) {
        same(midway, baseline.midway, 'Restored steering diverged');
        same(end, baseline.end, 'Restored nest discovery diverged');
      } else baseline = { pursuit, midway, end };
    }
    await frame.locator('#new').click({ force: true });
    assert.deepEqual(errors, []);
    console.log('PASS — mission', level, 'carrier pursuit and nest discovery match after reload');
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(await journey(browser));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
