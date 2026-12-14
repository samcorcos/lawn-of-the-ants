// Run from rim/ after building the field. Requires Playwright with Chromium.
const assert = require('node:assert/strict');
const { buffer } = require('node:stream/consumers');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function check(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  // Run every simulation tick, painting only the last frame between inputs.
  await page.addInitScript(() => {
    let paint;
    window.requestAnimationFrame = fn => { paint = fn; };
    window.runTicks = n => {
      for (let i = 1; i < n && !frozen && !s.end; i++) advance();
      paint(last + 1000 / 30 + .001);
    };
  });
  const step = n => page.evaluate(n => runTicks(n), n);
  const key = k => page.keyboard.press(k);
  const click = selector => page.locator(selector).click();
  const read = selector => page.locator(selector + ':visible').innerText();
  const view = () => page.evaluate(() => s);
  async function order(x, y) {
    const point = await page.evaluate(([x, y]) => screen(x, y), [x, y]);
    await page.mouse.click(point.x, point.y, { button: 'right' });
  }
  async function fronts() {
    await key('Escape');
    await click('#tryFronts');
    assert.equal(await read('#objective'), 'Two fronts');
  }

  await page.goto(pathToFileURL('target/Rim-Race.html').href);
  await page.waitForFunction(() => typeof s === 'object' && s.tick === 0, null, { polling: 50 });
  // The first trip pays for either a faster hatch or a chamber, using the same crew.
  const clover = await page.evaluate(() => screen(s.food[0].x, s.food[0].y));
  await page.mouse.click(clover.x, clover.y);
  await step(120);
  await key('c');
  await key('n');
  await click('#nurseUp');
  await click('#digUp');
  await click('#more');
  await step(121);
  await key('Space');
  assert.match(await read('#storeTag'), /3 . 5 food reserved/);
  assert.match(await read('#prioritize'), /Raise a worker in 10s/);
  await click('#prioritize');
  await key('Space');
  await step(300);
  assert.equal((await view()).nests[0].count, 7);
  assert.equal((await view()).diggers, 0);
  await key('n');

  await key('Escape');
  await click('#tryLanding');
  // Delay departure so loading the practice fixture cannot pass as a rewind.
  const arrival = (await view()).tick;
  await key('Space');
  await step(1);
  await key('Space');
  const before = await view();
  assert.equal(before.tick, arrival + 1);
  await click('[data-act="found11"]');
  await step(10000);
  assert.equal(await read('#pauseTitle'), 'Red settled first');
  await click('#rewind');
  assert.deepEqual(await view(), before, 'Rewind must restore the entire pre-departure view');

  // North was unexplored. Scout it before committing the same party.
  await click('[data-act="look10"]');
  await key('m');
  await step(1);
  await order(1770, 700);
  await key('Space');
  await step(325);
  await key('Space');
  await key('b');
  await click('[data-act="found10"]');
  await step(3200);
  assert.equal(await read('#pauseTitle'), 'Two nests thrive');
  const victory = (await view()).tick;
  await click('#continueYard');
  await key('Space');
  await step(715);
  assert.match(await read('#chapter'), /Two nests secured/i);
  const saved = await view();
  assert.equal(saved.tick, victory + 715);
  assert.equal(saved.end, 0);
  assert.ok(saved.outpost.secured);

  // Load the actual download into a different position.
  await click('#menu');
  const [download] = await Promise.all([page.waitForEvent('download'), click('#save')]);
  const data = await buffer(await download.createReadStream());
  await click('#tryFronts');
  await key('Escape');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('#load')]);
  await chooser.setFiles({ name: download.suggestedFilename(), mimeType: 'application/json', buffer: data });
  await page.locator('#pause').waitFor({ state: 'hidden' });
  assert.deepEqual(await view(), saved, 'The continued yard must survive a save and load');

  await fronts();
  assert.match(await read('#defendNow'), /Pull 3 from nest.*V/);
  await key('v');
  await step(1);
  assert.match(await read('#alert'), /Staff defending/);
  assert.equal((await view()).nurses, 0);

  // Same landing, same time budget. Only the second party has guards.
  for (const guard of [false, true]) {
    await fronts();
    await key('b');
    await click('[data-act="found10"]');
    if (guard) {
      await key('Space');
      await key('2');
      await order(1690, 785);
      await key('Space');
    }
    await step(2500);
    if (guard) {
      assert.equal(await read('#pauseTitle'), 'Two nests thrive');
      assert.equal((await view()).nests[0].hp, 100);
    } else {
      assert.equal((await view()).end, 0);
      await key('b');
      assert.match(await read('#branchLedger'), /1 \/ 3 raised here/);
      await key('n');
    }
  }
  // Same observed entrance. Risk everyone now, or use the north approach.
  for (const flank of [false, true]) {
    await key('Escape');
    await click('#tryRaid');
    assert.equal(await read('#title'), '15 ants');
    assert.match(await read('#scoutReport'), /red seen/);
    if (flank) {
      await page.keyboard.down('Shift');
      await order(3170, 695);
      await page.keyboard.up('Shift');
      await key('Space');
      await step(870);
    }
    await order(3145, 1200);
    if (!flank) await key('Space');
    await step(2700);
    if (flank) assert.equal(await read('#pauseTitle'), 'The yard is yours');
    else assert.equal((await view()).end, 0);
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true }));
    console.log('Rim Race passed: nursery, landing, rewind, scouting, continued yard, save/load, alarm, guards and flanking.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
