'use strict';
// node campaign/match-finish.test-browser.cjs [path/to/lawn.html]
// Open one explicit save in two real tabs. Only advance the iframe clock.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const yard = process.env.YARD_DIR || resolve(__dirname, '../prototypes/yard');
const { plan, patch } = require(resolve(yard, 'skirmish_win.cjs'));
const file = resolve(process.argv[2] || resolve(__dirname, 'target/lawn.html'));
const saved = 'lawn.skirmish.v3';
const wins = 'yard-skirmish-wins-1';

async function check(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(8000);
  const errors = [];
  await context.addInitScript(() => {
    if (window === window.top) return;
    let now = 0;
    const pending = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (seconds) => {
      for (let i = 0; i < 2 * seconds && !window.state()[2]; ++i) {
        now += 500;
        for (const fn of pending.splice(0)) fn(now);
      }
      return Array.from(window.state());
    };
  });

  async function tab() {
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.stack));
    await page.goto(pathToFileURL(file).href + '?yard=8');
    let frame;
    const advance = (seconds = 1) => frame.evaluate((t) => window.advance(t), seconds);
    const control = (id) => frame.locator('#' + id);
    const click = async (id, position) => {
      assert(await control(id).isEnabled(), id + ' disabled');
      await control(id).click({ force: true, position });
    };
    async function open(id) {
      await page.click('#' + id);
      await page.waitForFunction(() => !!document.querySelector('#play, #match')?.contentWindow?.state);
      frame = await (await page.locator('#play, #match').elementHandle()).contentFrame();
      return advance();
    }
    async function save() {
      await click('new');
      await click('saveMatch');
      await page.locator('#resumeMatch').waitFor();
    }
    async function play(s, until) {
      const box = await control('board').boundingBox();
      for (let t = s[0]; !s[2] && t < until; ++t) {
        assert.equal(s[30], t * 30);
        const order = plan[t];
        if (Array.isArray(order))
          await click('board', { x: box.width * order[0] / 3600, y: box.height * order[1] / 2400 });
        else if (order === 'north') await click('found0');
        else if (order?.startsWith('+')) await click('plus' + patch(s, order.slice(1)));
        else if (order) await click('send' + patch(s, order));
        else if (s[17] && s[553] === 3) await click('brood');
        s = await advance();
      }
      return s;
    }
    async function finish(s) {
      await click('pause');
      const end = await play(s, s[1]);
      assert.equal(end[2], 1, 'Expected a win through normal skirmish controls');
      assert.match(await control('dialog').innerText(), /yard is yours/i);
      await click('exitMatch');
      await page.locator('#menu').waitFor();
      return end;
    }
    return { page, open, click, advance, save, play, finish };
  }

  const main = await tab();
  const storage = () => main.page.evaluate(() => ({ ...localStorage }));
  await main.open('launch');
  await main.page.keyboard.press('1');
  const grass = await main.advance(5);
  assert.equal(grass[0], 5);
  await main.click('map');
  await main.page.locator('#menu').waitFor();
  const campaign = await storage();
  assert(campaign['lawn.expedition.1']);

  const start = await main.open('skirmish');
  await main.page.keyboard.press('-');
  await main.page.keyboard.press('-');
  // Stop before the final worker assignment, so both tabs must issue it.
  const checkpoint = await main.play(start, 61);
  assert.equal(checkpoint[0], 61);
  assert.equal(checkpoint[2], 0);
  await main.save();
  assert((await storage())[saved]);
  const other = await tab();
  for (const session of [other, main])
    assert.deepEqual(await session.open('resumeMatch'), checkpoint, 'Resume changed the race');

  const outcome = await main.finish(checkpoint);
  assert(await main.page.locator('#resumeMatch').isHidden(), 'Completed match still offered');
  assert.deepEqual(await storage(), { ...campaign, [wins]: '1' });

  // A different race in the same yard now owns the slot. The tab still
  // playing the first checkpoint must neither clear it nor count a second win.
  await main.open('skirmish');
  await main.page.keyboard.down('d');
  const fresh = await main.advance(2);
  await main.page.keyboard.up('d');
  assert.equal(fresh[30], 60);
  await main.save();
  const expected = await storage();
  assert(expected[saved]);
  assert.deepEqual(await other.finish(checkpoint), outcome);
  assert.deepEqual(await storage(), expected, 'Stale finish changed the new save or win count');
  await main.page.reload();
  assert.deepEqual(await main.open('resumeMatch'), fresh);
  await main.click('new');
  await main.click('exitMatch');
  assert.deepEqual(await main.open('launch'), grass);
  assert.deepEqual(errors, []);
  console.log('PASS — skirmish win consumed once, newer match and grass save restored');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
