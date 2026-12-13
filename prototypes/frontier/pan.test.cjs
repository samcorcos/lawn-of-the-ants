// Run from this directory with playwright resolvable and CHROMIUM_PATH set.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');

async function test(browser, mode) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() => {
    let t = 0;
    const queue = [];
    performance.now = () => t;
    window.requestAnimationFrame = (f) => queue.push(f);
    window.pans = [];
    // Observe native Web Audio starts and the connected StereoPanner. Leave the graph intact.
    const connect = AudioNode.prototype.connect,
      start = AudioBufferSourceNode.prototype.start;
    const output = new WeakMap();
    AudioNode.prototype.connect = function (...args) {
      output.set(this, args[0]);
      return connect.apply(this, args);
    };
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (Math.abs(this.buffer.duration - 0.203) < 0.0001) {
        const { tick, enemy } = window.state();
        window.pans.push({
          tick,
          x: enemy.find(Boolean)?.[0],
          pan: output.get(this).pan.value,
          state: this.context.state,
        });
      }
      return start.apply(this, args);
    };
    window.until = (tick) => {
      for (let i = 0; i < 60; i++) {
        const delta = tick - window.state().tick;
        t += Math.min(500, Math.ceil((1000 * delta) / 30));
        for (const f of queue.splice(0)) f(t);
        if (window.state().tick === tick) break;
      }
      const { enemy, scout } = window.state(),
        cam = window.camera();
      const x = enemy.find(Boolean)?.[0];
      return {
        tick: window.state().tick,
        x,
        scout,
        cam,
        pans: window.pans,
        report: document.querySelector('#report').textContent,
        expected: x == null ? null : 0.75 * Math.max(-1, Math.min(1, (2 * (x - cam.x)) / cam.w - 1)),
      };
    };
  });
  const url = pathToFileURL(resolve(process.argv[2] || __dirname + '/target/frontier.html'));
  url.search = '?start=home&map=1&gap=560';
  await page.goto(url.href);
  await page.waitForFunction(() => window.state?.().tick === 0);
  const key = (k) => page.keyboard.press(k),
    adv = (tick) => page.evaluate((n) => window.until(n), tick);
  async function point(id, x, y) {
    const b = await page.locator('#' + id).boundingBox();
    await page.mouse.click(b.x + (b.width * x) / 3600, b.y + (b.height * y) / 2400);
  }
  await key('m');
  await adv(0);
  if (mode === 'moving') await point('board', 1700, 1470);
  else await point('board', 1600, 1700);
  if (mode === 'follow' || mode === 'moving') await key('f');
  if (mode === 'zoom') {
    await key('m');
    await adv(0);
    await point('mini', 2300, 1750);
    await page.locator('#in').click({ force: true });
  }
  await key('Space');
  const s = await adv(mode === 'moving' ? 198 : 188);
  console.log(mode, s.tick, s.x, s.pans, 'expected', s.expected);
  assert.equal(s.pans.length, 1);
  assert.equal(s.x, s.pans[0].x);
  if (mode === 'follow') {
    await adv(317);
    const target = await page.evaluate(() => window.state().enemy.find(Boolean));
    assert.deepEqual(target.slice(0, 2), [1800, 1350]);
    await adv(360);
    await page.waitForTimeout(600); // real-time cooldown must not mask a false alert
    await key('r');
    const { cam } = await adv(360);
    await point('board', (3600 * (target[0] - cam.x)) / cam.w, (2400 * (target[1] - cam.y)) / cam.h);
    const stale = await adv(450);
    assert(Math.hypot(stale.scout[0] - target[0], stale.scout[1] - target[1]) < 3);
    assert.match(stale.report, /Last seen/);
    assert.equal(stale.x, undefined);
    assert.equal(stale.pans.length, 1, 'R on stale report played alert');
    await page.waitForTimeout(600);
    const fresh = await adv(484);
    console.log(stale.report, stale.pans.length, fresh.report, fresh.pans.length);
    assert.equal(fresh.pans.length, 2, 'Reacquisition did not play alert');
    assert.equal(fresh.x, fresh.pans[1].x);
  }
  await page.close();
  return Math.abs(s.expected - s.pans[0].pan);
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const errors = [];
    for (const mode of ['overview', 'zoom', 'follow', 'moving']) errors.push(await test(browser, mode));
    assert(
      errors.every((d) => d < 0.001),
      'Screen pan errors ' + errors,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
