'use strict';
// node campaign/skirmish-save.test-browser.cjs [path/to/lawn.html]
// Real menu, scout orders and browser storage. Only the field clock is driven.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));
const key = 'lawn.skirmish.v3';

async function check(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    if (window === window.top) return;
    let now = 0;
    const pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        ms -= dt;
        now += dt;
        for (const fn of pending.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  const match = page.frameLocator('#match');
  const storage = () => page.evaluate(() => ({ ...localStorage }));
  const advance = async (ms = 0) => {
    const s = await page.locator('#play, #match').evaluate((el, dt) => el.contentWindow.advance(dt), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const click = (id) => match.locator('#' + id).click({ force: true });
  const open = async (selector) => {
    await page.locator(selector).click();
    await page.waitForFunction(() => !!document.querySelector('#play, #match')?.contentWindow?.state);
    return advance(500);
  };
  const ground = async (x, y, shift = false) => {
    const cam = await page.locator('#match').evaluate((el) => el.contentWindow.camera());
    const rect = await match.locator('#board').boundingBox();
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.click(rect.x + rect.width * (x - cam.x) / cam.w,
                           rect.y + rect.height * (y - cam.y) / cam.h);
    if (shift) await page.keyboard.up('Shift');
    await advance();
  };
  const note = () => match.locator('#orderNote').textContent();
  const url = pathToFileURL(file);
  url.searchParams.set('yard', '27');
  await page.goto(url.href);
  assert.equal((await open('#launch'))[20], 1);
  await page.keyboard.press('1');
  const grass = await advance(5000);
  assert.equal(grass[0], 5);
  await page.frameLocator('#play').locator('#map').click({ force: true });
  await page.locator('#menu').waitFor();
  const campaign = await storage();
  assert(campaign['lawn.expedition.1']);
  assert(!campaign[key]);

  async function save(tick, count) {
    await click('new');
    if (process.argv[3] && tick === 30) await page.screenshot({ path: resolve(process.argv[3], 'match-menu.png') });
    await click('saveMatch');
    await page.locator('#match').waitFor({ state: 'detached' });
    await page.locator('#resumeMatch').waitFor();
    if (process.argv[3] && tick === 30) await page.screenshot({ path: resolve(process.argv[3], 'match-title.png') });
    const { [key]: raw, ...other } = await storage();
    assert(raw, 'No explicit match checkpoint');
    const { tape } = JSON.parse(raw);
    assert.equal(tape.seed, 26);
    assert.equal(tape.tick, tick);
    assert.equal(tape.commands.length, count, 'Recorded future, dropped or duplicated commands');
    assert.deepEqual(other, campaign, 'Changed the journal, campaign checkpoint or archive');
    return raw;
  }
  async function restore(expected, queued) {
    await page.reload();
    const actual = await open('#resumeMatch');
    assert.deepEqual(actual, expected, 'Reload changed the world, fog or opponent');
    assert.equal(await match.locator('#pause').innerText(), 'Resume');
    assert.deepEqual(await advance(2000), expected, 'Restored race ran without input');
    assert.match(await note(), new RegExp('^' + queued + ' waypoints? queued'));
    await click('pause');
  }
  // Compare each checkpoint and the eventual arrival with a run that never
  // leaves the field. A matching count alone cannot prove the point order.
  async function search(interrupt) {
    const initial = await open('#skirmish');
    assert.equal(initial[30], 0);
    assert.deepEqual(initial.slice(296, 298), [600, 1710]);
    await page.keyboard.press('h');
    await advance();
    await ground(900, 1710);
    await ground(900, 1450, true);
    await ground(300, 1710, true);
    const east = await advance(1000);
    assert.equal(east[30], 30);
    assert(east[296] > 740 && east[296] < 900);
    assert.match(await note(), /^2 waypoints queued/);
    let first;
    if (interrupt) {
      first = await save(30, 1);
      await restore(east, 2);
    }
    const north = await advance(1500);
    assert(Math.abs(north[296] - 900) <= 2 && north[297] < 1650, 'Lost the queued turn');
    assert.match(await note(), /^1 waypoint queued/);
    // Add a new command to the original route after the first resume.
    await page.keyboard.press('h');
    await advance();
    await ground(900, 1710, true);
    const onward = await advance(500);
    assert.match(await note(), /^2 waypoints queued/);
    if (interrupt) {
      const next = await save(90, 2);
      assert.notEqual(next, first, 'Second explicit save left a stale checkpoint');
      await restore(onward, 2);
    }
    const west = await advance(5000);
    assert(Math.hypot(west[296] - 300, west[297] - 1710) < 75, 'Skipped the western stop');
    const end = await advance(4000);
    assert.equal(end[301], 0);
    assert(Math.hypot(end[296] - 900, end[297] - 1710) <= 2, 'Skipped the new final stop');
    assert.doesNotMatch(await note(), /^\d+ waypoints? queued/);
    await click('new');
    await click('exitMatch');
    await page.locator('#match').waitFor({ state: 'detached' });
    return { east, north, onward, west, end };
  }
  const reference = await search(false);
  assert.deepEqual(await storage(), campaign, 'Unrequested autosave');
  assert.deepEqual(await search(true), reference, 'Resumed scout diverged from uninterrupted play');

  const beforePractice = await storage();
  for (const scene of [1, 2, 3, 4]) {
    await page.click('#fieldPractice');
    const s = await open('#situations button[data-scene="' + scene + '"]');
    assert(s[30] > 0, 'Expected a prepared decision');
    await click('new');
    await match.locator('#exitMatch').waitFor();
    assert.equal(await match.locator('#saveMatch').count(), 0, 'Practice can overwrite the match');
    await click('exitMatch');
    await page.locator('#match').waitFor({ state: 'detached' });
    assert.deepEqual(await storage(), beforePractice, 'Practice wrote to storage');
  }
  // A damaged checkpoint remains available to recover until the player
  // explicitly agrees to replace it. Never fabricate a valid save for this test.
  const damaged = beforePractice[key].slice(0, -3);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, damaged]);
  await page.reload();
  assert(await page.locator('#matchWarning').isVisible());
  assert(await page.locator('#resumeMatch').isHidden());
  const opening = await open('#skirmish');
  await page.keyboard.press('Space');
  await ground(900, 1710, true);
  assert.match(await note(), /^1 waypoint queued/);
  await page.keyboard.press('Escape');
  assert.deepEqual(await advance(500), opening, 'Clearing a paused waypoint advanced time');
  assert.doesNotMatch(await note(), /^\d+ waypoints? queued/);
  assert.equal(await page.locator('#match').evaluate((el) => el.contentWindow.colonyLens.read().waiting),
    false, 'First order should wake the colony even after cancellation');
  await click('new');
  assert.equal((await storage())[key], damaged, 'Opening a match replaced the damaged save');

  async function confirmReplacement(accept) {
    const dialog = page.waitForEvent('dialog');
    const action = click('saveMatch');
    const prompt = await dialog;
    const type = prompt.type();
    if (accept) await prompt.accept();
    else await prompt.dismiss();
    await action;
    assert.equal(type, 'confirm', 'Expected a native replacement confirmation');
  }
  await confirmReplacement(false);
  assert.equal((await storage())[key], damaged, 'Dismissal destroyed the damaged save');
  assert.deepEqual(await advance(500), opening);
  if (await match.locator('#dialog').isVisible()) await page.keyboard.press('Escape');
  await click('new');
  await confirmReplacement(true);
  await page.locator('#match').waitFor({ state: 'detached' });
  const replacement = (await storage())[key];
  const zero = JSON.parse(replacement);
  assert.equal(zero.tape.tick, 0);
  assert.deepEqual(zero.tape.commands, []);
  assert.equal(zero.details.waiting, false);
  await page.reload();
  assert.deepEqual(await open('#resumeMatch'), opening);
  assert.equal(await match.locator('#pause').innerText(), 'Resume');
  await page.keyboard.press('Space');
  const running = await advance(500);
  assert.equal(running[30], 15, 'Cancelled tick-zero order left the clock waiting for a second order');
  assert.deepEqual(running.slice(296, 298), opening.slice(296, 298), 'Cancelled order moved the scout');

  // A newer save in a second tab must survive an attempted stale overwrite.
  // Use another real yard, so the slot unambiguously changes even at tick zero.
  await click('new');
  const newer = await context.newPage();
  newer.setDefaultTimeout(8000);
  newer.on('pageerror', (e) => errors.push(e.stack));
  const otherYard = new URL(url);
  otherYard.searchParams.set('yard', '8');
  await newer.goto(otherYard.href);
  await newer.click('#skirmish');
  const other = newer.frameLocator('#match');
  await other.locator('#new').click();
  await other.locator('#saveMatch').click();
  await newer.locator('#match').waitFor({ state: 'detached' });
  const latest = await newer.evaluate((k) => localStorage.getItem(k), key);
  assert.equal(JSON.parse(latest).tape.seed, 7);
  await page.bringToFront();
  await click('saveMatch');
  const warning = match.locator('#dialog [role="alert"]');
  await warning.waitFor();
  assert.match(await warning.innerText(), /another tab|changed/i);
  assert.deepEqual(await storage(), { ...campaign, [key]: latest }, 'Stale tab changed saved data');
  await click('exitMatch');
  await page.locator('#match').waitFor({ state: 'detached' });
  await newer.close();
  await page.reload();
  assert.deepEqual(await open('#launch'), grass, 'Lost the original grass save');
  assert.deepEqual(errors, []);
  await context.close();
  console.log('PASS · Exact route replay, isolated drills, damaged save consent, tick-zero clock and stale tabs');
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
