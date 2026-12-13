'use strict';
// node crews_test.cjs [path/to/crews.html] with Playwright and Chromium installed.
// Only the animation clock is mocked. All plans use visible controls. Observations
// come from the player's filtered snapshot, never from the opponent or planner.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const file = process.argv[2] || resolve(__dirname, 'target/crews.html');

const base = (i) => 40 + 16 * i;
const assigned = (s, i) => s[base(i) + 5];
const count = (s) => Array.from({ length: 16 }, (_, i) => assigned(s, i));
function seen(s, kind) {
  return Array.from({ length: 16 }, (_, i) => i).filter((i) => {
    const r = base(i);
    return s[r + 4] && (kind === undefined || s[r + 10] === kind);
  });
}

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.addInitScript(() => {
    let now = 0,
      frame = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => frame.push(fn);
    window.advance = (ms) => {
      do {
        const dt = Math.min(ms, 500);
        now += dt;
        ms -= dt;
        const pending = frame;
        frame = [];
        for (const fn of pending) fn(now);
      } while (ms > 0 && !window.state()[2]);
      return Array.from(window.state());
    };
  });
  const el = (id) => page.locator('#' + id);
  const row = (i) => page.locator('.row').filter({ has: el('target' + i) });
  const classes = (i) => row(i).getAttribute('class');
  const value = (i) => el('target' + i).inputValue();
  const text = (id) => el(id).innerText();
  const advance = async (ms = 0) => {
    const s = await page.evaluate((n) => window.advance(n), ms);
    assert.deepEqual(errors, []);
    assert.equal(s[20], 5);
    return s;
  };
  const available = async (id) => {
    const control = el(id);
    assert(await control.isVisible(), id + ' hidden');
    assert(await control.isEnabled(), id + ' disabled');
    // Browser stability polling needs native frames. Check visibility and hit
    // testing ourselves so that clicks cannot pass through another control.
    const hit = await control.evaluate((node) => {
      (node.closest('.row') || node).scrollIntoView({
        behavior: 'instant',
        block: 'start',
        inline: 'nearest',
      });
      const b = node.getBoundingClientRect();
      return node.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    });
    assert(hit, id + ' obstructed');
    return control;
  };
  const click = async (id) => {
    await (await available(id)).click({ force: true });
    return advance();
  };
  const choose = async (id, option) => {
    await (await available(id)).selectOption(String(option), { force: true });
    return advance();
  };
  const mode = async (name) => {
    const s = await choose('crewMode', name);
    assert.equal(await el('crewMode').inputValue(), name);
    assert(!(await el('fallback').isVisible()), 'Fallback competes with ' + name);
    return s;
  };
  const set = (i, n) => choose('target' + i, n);
  const scan = async (x, y, modifiers = []) => {
    const c = await page.evaluate(() => window.camera());
    const box = await el('board').boundingBox();
    await el('board').click({
      force: true,
      modifiers,
      position: {
        x: (box.width * (x - c.x)) / c.w,
        y: (box.height * (y - c.y)) / c.h,
      },
    });
  };
  const restart = async () => {
    const previous = await el('crewMode').inputValue();
    const fresh = await click('reset');
    assert.equal(fresh[0], 0);
    assert.equal(await el('crewMode').inputValue(), previous);
    assert.equal(await page.locator('.crew-active').count(), 0);
    await click('zoomOut');
    await click('zoomOut');
    return fresh;
  };
  const checkRows = async (s) => {
    const ids = await page.locator('.row select').evaluateAll((nodes) => nodes.map((n) => n.id));
    assert.deepEqual(
      ids.sort(),
      seen(s)
        .map((i) => 'target' + i)
        .sort(),
      'Trail through fog',
    );
    for (const i of seen(s)) await available('target' + i);
  };

  await page.goto(pathToFileURL(file).href);
  const start = await click('begin');
  const [clover] = seen(start, 0);
  assert.equal(seen(start).length, 1);
  assert.equal(await el('crewMode').inputValue(), 'manual');
  assert(!(await el('target' + clover).isVisible()));
  assert(!(await el('fallback').isVisible()));
  await click('plus' + clover);
  assert.equal(assigned(await advance(100), clover), 1);

  // A bulk request stops once, paced one worker every 15 ticks. Mode changes
  // release unfinished plans while preserving the already assigned workers.
  await restart();
  await mode('bulk');
  assert.equal((await advance(1000))[0], 0);
  assert(
    await el('target' + clover)
      .locator('option[value="7"]')
      .isDisabled(),
  );
  await set(clover, 3);
  assert.equal(assigned(await advance(100), clover), 1);
  assert.match(await classes(clover), /crew-pulse/);
  assert.match(await text('log'), /clover/i);
  assert.match(await text('crewCount' + clover), /1\s*\/\s*3/);
  assert.equal(assigned(await advance(400), clover), 1);
  assert.equal(assigned(await advance(100), clover), 2);
  assert.equal(assigned(await advance(500), clover), 3);
  assert.equal(await value(clover), '', 'Completed batch still active');
  await set(clover, 6);
  assert.equal(assigned(await advance(500), clover), 4);
  await mode('hold');
  assert.equal(await value(clover), '');
  assert.equal(assigned(await advance(500), clover), 4);
  await set(clover, 6);
  await mode('manual');
  assert.equal(assigned(await advance(500), clover), 4);
  await mode('hold');
  await set(clover, 5);
  await scan(start[base(clover)], start[base(clover) + 1], ['Shift']);
  const direct = await advance(100);
  assert.equal(assigned(direct, clover), 5);
  assert.equal(await value(clover), '', 'Shift-click must also override its own target');
  console.log('PASS manual default, isolated fallback, paced bulk, highlights and mode changes');

  // Start a second party before the first return. No automatic command may
  // steal from a full party. Only its own direct edits release a standing plan.
  await restart();
  await mode('hold');
  await scan(700, 700);
  const initial = await advance(2000);
  const [fly] = seen(initial, 2);
  assert.notEqual(fly, undefined);
  await checkRows(initial);
  await set(clover, 6);
  const full = await advance(3000);
  assert.equal(assigned(full, clover), 6);
  assert.equal(full[24], 0);
  await set(fly, 2);
  const waiting = await advance(500);
  assert.deepEqual(count(waiting), count(full));
  assert.match(await text('crewStatus' + fly), /wait/i);
  await click('pause');
  await click('minus' + clover);
  assert.match(await text('log'), /target released.*manual control/i);
  assert.equal(await value(clover), '', 'Paused manual override retained its plan');
  assert.equal(await value(fly), '2', 'Unrelated target cleared');
  assert.deepEqual(await advance(1000), waiting, 'Paused edit affected the Rust world');
  await click('pause');
  const manual = await advance(100);
  assert.equal(assigned(manual, clover), 5);
  assert.equal(assigned(manual, fly), 0, 'Automatic assignment preempted manual input');
  const refill = await advance(500);
  assert.equal(assigned(refill, fly), 1);
  await click('release' + fly);
  assert.equal(await value(fly), '');
  assert.deepEqual(count(await advance(500)), count(refill));
  await click('pause');
  await set(clover, 3);
  await set(fly, 3);
  await click('plus' + fly);
  assert.equal(await value(fly), '', 'Manual increase did not cancel standing target');
  assert.equal(await value(clover), '3');
  await click('pause');
  const plus = await advance(100);
  assert.equal(assigned(plus, fly), 2);
  assert.equal(assigned(plus, clover), 4);
  await set(fly, 3);
  const before = count(plus);
  await click('releaseAll');
  assert.equal(await value(clover), '');
  assert.equal(await value(fly), '');
  assert.deepEqual(count(await advance(500)), before);
  // Test recall before any first delivery can recruit new followers.
  await restart();
  await scan(700, 700);
  await advance(2000);
  await set(fly, 2);
  const traveling = await advance(2000);
  assert(traveling[base(fly) + 6] > 0, 'No worker left on the fly trail');
  await set(fly, 0);
  const one = await advance(500);
  assert.equal(assigned(one, fly), 1);
  assert.equal(await value(fly), '0');
  const zero = await advance(500);
  assert.equal(assigned(zero, fly), 0);
  assert(zero[base(fly) + 6] > 0, 'Travelers teleported on recall');
  const returned = await advance(13000);
  assert(returned[base(fly) + 14], 'First delivery not observed');
  assert.equal(assigned(returned, fly), 0, 'First delivery undid a zero recall');
  assert.equal(await value(fly), '', 'Zero recall persisted after returns');
  console.log('PASS no stealing, scoped queued overrides, release, release all and recall to zero');

  // A recruited party cannot reclaim workers reserved by the nursery.
  await restart();
  await scan(700, 700);
  await advance(2000);
  await set(fly, 4);
  const stripped = await advance(17000);
  assert.equal(stripped[base(fly) + 2], 0);
  assert.equal(assigned(stripped, fly), 0);
  assert.equal(await value(fly), '', 'Exhausted finite source still pinned');
  assert(
    await el('target' + fly)
      .locator('option[value="1"]')
      .isDisabled(),
  );
  assert(stripped[17]);
  await set(clover, 6);
  await advance(3000);
  await click('brood');
  const nurse = await advance(3000);
  assert(nurse[12]);
  assert.equal(assigned(nurse, clover), 5);
  const hatch = await advance(18000);
  assert.equal(hatch[7], 1);
  assert.equal(assigned(hatch, clover), 6);
  assert.equal(await value(clover), '6', 'Renewable patch lost its crew');
  console.log('PASS observed depletion, nurse reservation and standing refill after hatch');

  // Full crews must yield three escorts, then accept those slots only after
  // the daughter is established. Restarts clear both orders and statistics.
  await restart();
  await scan(700, 700);
  await advance(2000);
  await set(fly, 4);
  await advance(2000);
  await scan(1800, 640);
  await advance(15000);
  await set(clover, 6);
  const busy = await advance(3000);
  assert.equal(assigned(busy, clover), 6);
  assert(busy[582], 'North planter unavailable');
  await click('found0');
  const march = await advance(9000);
  assert.equal(march[553], 2);
  assert.equal(assigned(march, clover), 6 - march[563]);
  assert.equal(march[24], 0);
  const settled = await advance(18000);
  assert.equal(settled[553], 3);
  assert.equal(assigned(settled, clover), 6);
  console.log('PASS expedition priority and restored capacity after settlement');

  // A remembered fruit patch stays actionable even after losing sight of it.
  // With no deliveries for 74 seconds, both stale and protein plans are risky.
  await restart();
  await scan(1800, 640);
  await advance(11000);
  await scan(600, 1200);
  const lean = await advance(63000);
  assert.equal(lean[2], 0);
  assert(lean[3] <= lean[9]);
  await checkRows(lean);
  const [fruit] = seen(lean, 1);
  const [protein] = seen(lean, 3);
  for (const i of [fruit, protein]) {
    const r = base(i);
    assert(lean[r + 2] && !lean[r + 11] && lean[0] - lean[r + 9] > 15);
    await set(i, 2);
    assert.match(await classes(i), /crew-risk/);
    assert.match(await text('crewStatus' + i), /stale|ago|last seen/i);
  }
  assert.match(await text('crewHint'), /low sugar/i);
  await click('crewHint');
  assert(await page.locator('.crew-risk .crew-release:focus').count(), 'Risk hint lost its target');
  await set(clover, 1);
  assert.doesNotMatch(await classes(clover), /crew-risk/);
  await click('release' + clover);
  const away = await advance(3000);
  assert.equal(assigned(away, fruit), 2);
  assert.equal(assigned(away, protein), 2);
  await click('release' + fruit);
  assert.doesNotMatch(await classes(fruit), /crew-risk/);
  assert.match(await classes(protein), /crew-risk/);
  const end = await advance(300000);
  assert([2, 3, 4].includes(end[2]), 'Expected a loss');
  assert(await el('dialog').isVisible());
  const report = await text('crewReport');
  assert.match(report, /worker.seconds/i);
  assert.match(report, /caterpillar.*protein\) [1-9]/i);
  assert.match(report, /plum.*stale sighting\) [1-9]/i);
  assert.doesNotMatch(report, /fly/i, 'Crew history leaked from the previous race');
  assert.deepEqual(errors, []);
  console.log('PASS stale and low sugar warnings, scoped release and end-of-race attribution');
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
