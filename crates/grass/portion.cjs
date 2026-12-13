'use strict';
// node portion.cjs target/grass.html target/tactical.html
// A real clover delivery recruits two workers. Split them while both are
// carrying food home. Control only the frame clock, never the simulation.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function play(browser, file) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.stack));
  page.setDefaultTimeout(6000);
  await page.addInitScript(() => {
    const frames = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frames.push(fn);
    window.advance = (ms) => {
      do {
        const dt = Math.min(500, ms);
        now += dt;
        ms -= dt;
        for (const f of frames.splice(0)) f(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  await page.goto(pathToFileURL(file).href);
  const advance = async (ms = 0) => {
    const s = await page.evaluate((dt) => window.advance(dt), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const key = async (name) => {
    await page.keyboard.press(name);
    return advance();
  };
  const button = (id) => page.locator('#' + id);
  const click = async (id) => {
    assert(await button(id).isVisible(), id + ' hidden');
    assert(await button(id).isEnabled(), id + ' disabled');
    await button(id).click({ force: true }); // The clock cannot poll for stability.
    return advance();
  };
  const counts = (s) => [s[45], s[61], s[77], s[93], s[24]];
  const selection = async (n) => {
    assert.equal(await button('pickParty').getAttribute('aria-pressed'), String(!!n));
    assert.equal(await button('recallParty').isEnabled(), !!n);
    assert.equal(await button('crewSize').isVisible(), !!n);
    if (n) {
      assert.equal(await button('crewCount').innerText(), n + ' / 2');
      assert.equal(await button('crewFewer').isEnabled(), n > 1);
      assert.equal(await button('crewMore').isEnabled(), n < 2);
    }
  };
  async function open(id) {
    await click(id);
    await key('1');
    assert.equal((await advance(5000))[44], 1, 'First clover delivery did not open its trail');
    await key('3');
    const loaded = await advance(5500);
    assert.deepEqual(counts(loaded), [2, 0, 2, 0, 2]);
    for (const worker of [112, 120])
      assert.deepEqual(loaded.slice(worker + 3, worker + 6), [2, 0, 2], 'Expected a laden clover worker');
    await key('Space');
    await selection(0);
    assert.deepEqual(await advance(500), loaded);
    return loaded;
  }
  const loaded = await open('begin');

  // A normal minus and plus one tick apart are the control. Compare all
  // actors, deliveries and route state, not only the sidebar counts.
  async function finish(manual) {
    await click('pause');
    if (manual) await click('minus0');
    const released = await advance(34);
    assert.deepEqual(counts(released), [1, 0, 2, 0, 3]);
    if (manual) await click('plus2');
    const assigned = await advance(34);
    assert.deepEqual(counts(assigned), [1, 0, 3, 0, 2]);
    const moving = await advance(500);
    assert.deepEqual(counts(moving), counts(assigned), 'A second worker moved after the cooldown');
    assert.equal(await button('party0').innerText(), '1');
    assert.equal(await button('party2').innerText(), '3');
    assert.match(await button('lead2').getAttribute('aria-label'), /Scout Fly.*3 assigned/);
    assert.equal(moving[46], 2, 'Changed an active trip');
    assert.equal(moving[52], loaded[52], 'Credited a load before delivery');
    const home = await advance(2500);
    assert.deepEqual(counts(home), counts(assigned));
    assert.equal(home[52], loaded[52] + 4, 'A carrier lost its load');
    return { released, assigned, moving, home };
  }
  const control = await finish(true);

  assert.deepEqual(await open('reset'), loaded);
  await key('q');
  await selection(2);
  for (const [k, n] of [['[', 1], ['[', 1], [']', 2], [']', 2], ['[', 1]]) {
    assert.deepEqual(await key(k), loaded);
    await selection(n);
  }
  // The plum has no trail. An invalid destination must neither take the
  // scout away nor expand the pending choice to both workers.
  assert.equal(loaded[60], 0);
  assert.deepEqual(await key('2'), loaded);
  await selection(1);
  const board = await button('board').boundingBox();
  await page.mouse.move(board.x + board.width * loaded[72] / 1200, board.y + board.height * loaded[73] / 800);
  assert.deepEqual(await advance(500), loaded);
  assert.match(await button('orderHelp').innerText(), /Clover 2→1.*Fly 2→3/);
  await key('3');
  await selection(0);
  assert.deepEqual(await advance(1000), loaded, 'Transfer ran while paused');
  assert.deepEqual(await finish(false), control, 'Keyboard split diverged from manual orders');

  assert.deepEqual(await open('reset'), loaded);
  await click('pickParty');
  await click('crewFewer');
  await selection(1);
  await click('crewMore');
  await selection(2);
  await click('crewFewer');
  await selection(1);
  await button('lead2').hover({ force: true });
  assert.deepEqual(await advance(500), loaded, 'Hover changed the world');
  assert.match(await button('orderHelp').innerText(), /Clover 2→1.*Fly 2→3/);
  assert.match(await button('lead2').getAttribute('aria-label'), /Transfer to Fly.*2 assigned/);
  assert.equal(await page.locator('.picked #lead0').count(), 1);
  assert.equal(await page.locator('.receiving #lead2').count(), 1);
  for (const row of ['#partyHead', '#crewSize', '#assign .row']) {
    const clipped = await page.locator(row).evaluateAll((rows) => rows.some((el) => {
      const cols = Array.from(el.children, (child) => child.getBoundingClientRect()).filter((r) => r.width);
      return el.scrollWidth > el.clientWidth || cols.some((r, i) => i && cols[i - 1].right > r.left);
    }));
    assert(!clipped, 'Overlapping crew controls in ' + row);
  }
  await click('lead2');
  await selection(0);
  assert.deepEqual(await finish(false), control, 'Button split diverged from manual orders');

  // Escape clears the count without resuming. The next selection starts
  // full. A partial recall leaves one clover assignment and both loads.
  assert.deepEqual(await open('reset'), loaded);
  await key('q');
  await key('[');
  await key('Escape');
  await selection(0);
  assert.deepEqual(await advance(500), loaded);
  await key('q');
  await selection(2);
  await key('[');
  await key('x');
  await selection(0);
  assert.deepEqual(await advance(500), loaded);
  await key('Space');
  const recalled = await advance(3000);
  assert.deepEqual(counts(recalled), [1, 0, 2, 0, 3]);
  assert.equal(recalled[52], loaded[52] + 4);
  assert.deepEqual(recalled.slice(104, 110), loaded.slice(104, 110), 'Recall steered the scout');
  const mode = await page.evaluate(() => window.tacticalMode?.() || 'standard');
  await page.close();
  console.log('PASS ·', mode, 'partial transfer, manual parity, loaded deliveries, cancel and recall');
  return { control, recalled };
}

(async () => {
  const files = process.argv.slice(2);
  if (!files.length) files.push(resolve(__dirname, 'target/grass.html'));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    let first;
    for (const file of files) {
      const result = await play(browser, resolve(file));
      if (first) assert.deepEqual(result, first, 'Renderer changed the simulation');
      else first = result;
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
