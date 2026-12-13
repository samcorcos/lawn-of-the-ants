'use strict';
// node campaign/live-yard.test-browser.cjs [path/to/practice.html]
// Play the same 31-second planter checkpoint through both sets of controls.
// Only the frame clock is synthetic. Both runs use the bundled Rust simulation.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/practice.html'));

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.addInitScript(() => {
    if (window.frameElement?.id !== 'practicePlay') return;
    let now = 0;
    const queue = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => queue.push(fn);
    window.advance = (seconds) => {
      for (let i = 0; i < seconds * 2; i++) {
        now += 500;
        for (const fn of queue.splice(0)) fn(now);
      }
      return Array.from(window.state());
    };
  });
  await page.goto(pathToFileURL(file).href);
  const storage = () => page.evaluate(() => ({ ...localStorage }));
  const before = await storage();
  const dialog = page.locator('#live');
  const action = (site, kind) =>
    dialog.locator('#liveTrails button[data-site="' + site + '"][data-action="' + kind + '"]');
  let frame;
  async function mounted(tick = 930) {
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#practicePlay')?.contentWindow?.state?.()[30] === expected,
      tick,
      { polling: 40 },
    );
    frame = await (await page.locator('#practicePlay').elementHandle()).contentFrame();
    if (tick) assert.match(await frame.locator('#pause').innerText(), /resume/i);
  }
  async function press(id) {
    const b = frame.locator('#' + id);
    assert(await b.isVisible(), id + ' missing');
    assert(await b.isEnabled(), id + ' disabled');
    // The controlled frame clock cannot satisfy automatic stability polling.
    await b.click({ force: true });
  }
  const advance = (seconds) => frame.evaluate((dt) => window.advance(dt), seconds);
  async function followsWorkerFive(s) {
    const view = await frame.evaluate(() => ({
      ...window.camera(),
      worker: window.colonyLens.read().worker,
    }));
    assert.equal(view.worker, 5);
    const point = 296 + 8 * view.worker;
    assert(
      Math.abs(view.x + view.w / 2 - s[point]) < 1 &&
        Math.abs(view.y + view.h / 2 - s[point + 1]) < 1,
      'Camera did not follow worker 5',
    );
  }
  async function fog(s) {
    await dialog.waitFor();
    const known = [];
    for (let i = 0; i < 16; i++) {
      const k = 40 + i * 16;
      if (s[k + 4]) known.push(i);
      else
        assert(
          s.slice(k, k + 16).every((n) => n === 0),
          'Unknown patch leaked',
        );
    }
    assert.deepEqual(known, [4, 9, 10, 11, 13]);
    for (const kind of ['scout', 'add', 'remove']) {
      const ids = await dialog
        .locator('#liveTrails button[data-action="' + kind + '"]')
        .evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.site)).sort((a, b) => a - b));
      assert.deepEqual(ids, known, 'Wrong ' + kind + ' controls under fog');
    }
    const stale = 40 + 11 * 16;
    assert.equal(s[stale + 11], 0);
    const stamp = Math.ceil(s[0] - s[stale + 9]) + 's ago';
    assert((await action(11, 'scout').textContent()).includes(stamp), 'Undated remembered stock');
    assert(await action(11, 'add').isDisabled(), 'An empty fly patch can recruit workers');
    assert.match(await page.locator('#liveNests').textContent(), /daughter/i);
    assert.deepEqual(s.slice(31, 34), [-1, -1, 0]);
    assert(s.slice(424, 552).every((n) => n === 0));
    const labels = (
      await dialog
        .locator('canvas')
        .evaluateAll((nodes) => nodes.map((c) => c.getAttribute('aria-label')))
    ).join(' ');
    assert.match(labels, /daughter/i);
    assert.equal(
      labels.match(/(?:Clover|Plum|Fly|Caterpillar)(?: \d+)? ·/g)?.length,
      known.length,
      'Map revealed hidden patches',
    );
    assert.doesNotMatch(labels, /red nest|red expedition|rival/i);
    assert.deepEqual(
      await dialog
        .locator('#liveWorker option')
        .evaluateAll((nodes) => nodes.map((n) => Number(n.value))),
      Array.from({ length: s[9] }, (_, i) => i),
    );
  }
  await page.click('#branch');
  await mounted();
  const start = await advance(1);
  assert.equal(start[553], 3);
  assert.equal(start[579], 1);
  await press('liveMap');
  await fog(start);
  // Workers 1 and 4 are both resting, but on opposite sides of the supply line.
  for (const [id, label] of [
    [1, 'At daughter nest'],
    [4, 'At home'],
  ]) {
    assert.equal(start[301 + 8 * id], 0);
    assert.equal(start[303 + 8 * id], Number(id === 1));
    await page.selectOption('#liveWorker', String(id));
    assert.equal(await page.textContent('#liveActivity'), label);
  }
  // Worker 5 approaches the old Clover label at this checkpoint. Observe the
  // painted label bounds in backing pixels so the test catches occlusion
  // independently of font metrics, device scale or ant colors.
  await page.evaluate(() => {
    const c = document.querySelector('#liveField').getContext('2d');
    const draw = c.roundRect;
    window.boxes = [];
    c.roundRect = function (x, y, w, h, ...rest) {
      if (document.querySelector('#liveWorker').value === '5') {
        const m = this.getTransform();
        window.boxes.push([x * m.a + m.e, y * m.d + m.f, w * m.a, h * m.d]);
      }
      return draw.call(this, x, y, w, h, ...rest);
    };
  });
  await page.selectOption('#liveWorker', '5');
  const boxes = await page.evaluate(() => {
    const canvas = document.querySelector('#liveField');
    delete canvas.getContext('2d').roundRect;
    return { width: canvas.width, labels: window.boxes };
  });
  const x = (start[336] * boxes.width) / 3600,
    y = (start[337] * boxes.width) / 3600;
  assert(boxes.labels.length >= 7, 'Missing map labels');
  for (const [left, top, w, h] of boxes.labels) {
    const dx = Math.max(left - x, 0, x - left - w);
    const dy = Math.max(top - y, 0, y - top - h);
    assert(Math.hypot(dx, dy) > 25, 'A map label overlaps the selected worker');
  }
  assert.deepEqual(await advance(3), start, 'Inspecting the map advanced a paused world');
  await page.click('#liveFollow');
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await advance(1), start, 'Following a worker changed the race');
  await followsWorkerFive(start);
  await page.keyboard.press('m');
  await dialog.waitFor();
  assert.equal(await page.inputValue('#liveWorker'), '5');
  const orders = [
    [11, 'remove', 'minus11'],
    [4, 'add', 'plus4'],
    [13, 'scout', 'send13'],
  ];
  for (const [site, kind] of orders) await action(site, kind).click();
  assert.deepEqual(await advance(2), start, 'Orders executed before resuming');
  await page.click('#liveClose');
  await press('pause');
  const moved = await advance(0.5);
  assert.equal(moved[30], 945);
  assert.deepEqual([moved[221], moved[109], moved[300]], [2, 1, 13]);
  assert.notEqual(moved[336], start[336]);
  await followsWorkerFive(moved);
  await press('liveMap');
  await dialog.waitFor();
  await page.click('#livePause');
  assert.deepEqual(await advance(2), moved, 'Map pause left the simulation running');
  await page.click('#liveClose');
  await press('pause');
  const later = await advance(1.5);
  assert(later[558] > start[558], 'No delivery reached the daughter nest');
  await press('liveMap');
  await dialog.waitFor();
  assert((await page.locator('#liveNests').textContent()).includes(String(later[558])));
  assert((await action(11, 'scout').textContent()).includes('21s ago'), 'Outdated sighting age');
  await page.click('#liveClose');
  await press('new');
  await page.locator('#practicePlay').waitFor({ state: 'detached' });
  await page.click('#branch');
  await mounted();
  assert.deepEqual(await advance(1), start, 'Practice reset changed the checkpoint');
  for (const [, , id] of orders) await press(id);
  await press('pause');
  assert.deepEqual(await advance(0.5), moved, 'Map and sidebar orders differ');
  assert.deepEqual(await advance(1.5), later, 'Inspection changed later play');
  await press('new');
  await page.locator('#practicePlay').waitFor({ state: 'detached' });
  // Seek back before the scout has left home. No discovery from the later
  // checkpoint may remain on the newly opened map or in its order buttons.
  await page.locator('#scrubber').press('Home');
  await page.click('#branch');
  await mounted(0);
  const opening = await advance(1);
  assert.equal(opening[553], 0);
  await press('liveMap');
  await dialog.waitFor();
  await action(9, 'scout').waitFor();
  assert.deepEqual(
    await dialog
      .locator('#liveTrails button[data-action="scout"]')
      .evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.site))),
    [9],
  );
  const labels = await dialog.locator('#liveField').getAttribute('aria-label');
  assert.match(labels, /home.*clover/i);
  assert.doesNotMatch(labels, /daughter|planter|fly|caterpillar|plum|red nest|expedition/i);
  assert.deepEqual(await advance(2), opening, 'Inspection started a fresh race');
  await page.click('#liveClose');
  await press('new');
  await page.locator('#practicePlay').waitFor({ state: 'detached' });
  assert.deepEqual(await storage(), before);
  assert.deepEqual(errors, []);
  console.log(
    'PASS — planter fog, remembered stock, worker follow, pause, map and sidebar parity, daughter delivery',
  );
}
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH,
    args: process.env.NO_WEBGL ? ['--disable-webgl', '--disable-gpu'] : [],
  });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
