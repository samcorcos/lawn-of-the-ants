'use strict';
// node tactical/stance.cjs [target/tactical.html] [target/stance]
// Observe one steering scout and the first recruited forager. The game and
// shader run locally. The only injected expression reads the gait clock.
const assert = require('node:assert/strict');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const { chromium } = require('playwright');
const html = resolve(process.argv[2] || resolve(__dirname, '../target/tactical.html'));
const out = resolve(process.argv[3] || resolve(dirname(html), 'stance'));

async function capture(browser, close) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  // Read the unwrapped phase immediately before modulo. Follow worker identity,
  // since pose rows are compacted according to camera and nurse visibility.
  const source = readFileSync(html, 'utf8');
  const phase = '((moving ? prev.distance : 0) + 0.04 + (j % 2) * 0.5)';
  const expression = phase + ' % 1';
  assert.equal(source.split(expression).length, 2, 'Check capture against updated gait');
  const body = source.replace(expression, 'window.tracePhase(id,row,j,t,moving,' + phase + ') % 1');
  await page.route('https://grass.invalid/', (route) => route.fulfill({ contentType: 'text/html', body }));
  await page.addInitScript(() => {
    let now = 0,
      callbacks = [];
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => callbacks.push(fn);
    window.advance = (ticks = 1) => {
      now += ticks * (1000 / 30 + 0.001);
      for (const fn of callbacks.splice(0)) fn(now);
    };
    const rows = [];
    window.tracePhase = (id, row, leg, seconds, moving, phase) => {
      if (!leg) rows[row] = { id, tick: Math.round(30 * seconds), moving, phases: [] };
      rows[row].phases.push(phase);
      return phase;
    };
    window.traces = [[], []];
    const upload = WebGL2RenderingContext.prototype.texSubImage2D;
    WebGL2RenderingContext.prototype.texSubImage2D = function (...args) {
      const result = upload.apply(this, args);
      if (args[4] !== 46 || args[7] !== this.FLOAT) return result;
      for (let row = 0; row < args[5]; row++) {
        const { id, tick, moving, phases } = rows[row];
        const stream = traces[id];
        if (!stream) continue;
        const data = args[8].subarray(184 * row, 184 * (row + 1));
        const [x, y, cos, sin] = data;
        const toes = phases.map((_, j) => Array.from(data.subarray(28 + 24 * j, 31 + 24 * j)));
        const prev = stream.at(-1);
        const frame = { tick, x, y, angle: Math.atan2(sin, cos), scale: 6, toes, phases, moving };
        if (!prev || tick < prev.tick || moving !== prev.moving) frame.reset = true;
        if (prev?.tick === tick) {
          if (JSON.stringify(prev.toes) !== JSON.stringify(toes)) throw Error('Different feet on redraw');
        } else stream.push(frame);
      }
      return result;
    };
  });
  await page.goto('https://grass.invalid/');
  assert.equal(await page.evaluate(() => tacticalMode()), 'webgl2');
  // The controlled clock also freezes Playwright's actionability RAF.
  const box = await page.locator('#begin').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const run = (n) =>
    page.evaluate((n) => {
      for (let i = 0; i < n; i++) advance();
      return Math.round(30 * state()[0]);
    }, n);
  async function zoom(tick, expected) {
    await page.keyboard.press('z');
    assert.equal(await run(10), tick);
    const actual = await page.evaluate(() => {
      const board = document.getElementById('board');
      return (board.getContext('2d').getTransform().a * 1200) / board.width;
    });
    assert(Math.abs(actual - expected) < 0.001);
  }
  assert.equal(await run(2), 0);
  if (close) await zoom(0, 2.25);
  for (const key of ['d', 's', 'w', 'a', 'd']) {
    await page.keyboard.down(key);
    await run(12);
    await page.keyboard.up(key);
  }
  await page.keyboard.press('Space');
  assert.equal(await run(3), 60);
  if (close) await zoom(60, 1);
  await page.keyboard.press('Space');
  await page.keyboard.press('3'); // Scout the fly, deliver protein and recruit.
  assert.equal(await run(240), 300);
  const status = await page.evaluate(() => {
    const s = state();
    advance(3); // two unobserved simulation ticks
    advance();
    const gl = document.getElementById('swarm').getContext('webgl2');
    return { delivered: s[76], recruited: s[77], error: gl.getError(), traces };
  });
  assert.equal(status.error, 0);
  assert.equal(status.delivered, 1);
  assert.equal(status.recruited, 2);
  await page.close();
  assert.deepEqual(errors, []);
  return status.traces;
}

// Independent diagnostics on the actual uploaded pose rows. Inspect jumps of
// all toes too. Losing every contact during a turn must not count as a fix.
function check(frames) {
  const stats = {
    frames: frames.length,
    resets: 0,
    gaps: 0,
    still: 0,
    skippedSwings: 0,
    turns: 0,
    supportedTurns: 0,
    straightContacts: 0,
    turnContacts: 0,
    straightMax: 0,
    turnMax: 0,
    jumpMax: 0,
  };
  const point = (f, [x, y]) => {
    const r = Math.hypot(x, y) * f.scale,
      a = Math.atan2(y, x) + f.angle;
    return [f.x + r * Math.cos(a), f.y + r * Math.sin(a)];
  };
  for (const [i, b] of frames.entries()) {
    assert.equal(b.phases.length, 6);
    b.phases.forEach((phase, leg) => {
      const u = Math.max(0, ((phase % 1) - 0.58) / 0.42);
      const z = 0.013 + 0.166 * (4 * u * (1 - u)) ** 3;
      assert(Math.abs(z - b.toes[leg][2]) < 1e-6, 'Clock disagrees with WebGL pose');
    });
    const a = frames[i - 1];
    if (b.reset) stats.resets++;
    if (!a) continue;
    if (b.tick !== a.tick + 1) {
      stats.gaps++;
      continue;
    }
    const delta = b.angle - a.angle;
    const turn = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) > 1e-4;
    if (a.x === b.x && a.y === b.y && a.angle === b.angle) {
      assert.deepEqual(a.toes, b.toes);
      stats.still++;
      continue;
    }
    if (turn && !b.reset) stats.turns++;
    let contacts = 0;
    b.toes.forEach((toe, j) => {
      const [x, y] = point(a, a.toes[j]),
        [X, Y] = point(b, toe);
      const drift = Math.hypot(X - x, Y - y);
      stats.jumpMax = Math.max(stats.jumpMax, drift);
      if (b.reset) return;
      const p = a.phases[j],
        q = b.phases[j];
      assert(q >= p, 'Gait ran backward without a reset');
      if (p % 1 > 0.58 || q % 1 > 0.58) return;
      if (Math.floor(p) !== Math.floor(q)) {
        stats.skippedSwings++;
        return;
      }
      contacts++;
      const key = turn ? 'turn' : 'straight';
      stats[key + 'Contacts']++;
      if (drift > stats[key + 'Max']) {
        stats[key + 'Max'] = drift;
        stats[key + 'Peak'] = { tick: b.tick, leg: j };
      }
    });
    if (turn && contacts) stats.supportedTurns++;
  }
  return stats;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: process.platform === 'darwin' ? ['--use-angle=metal'] : [],
  });
  try {
    const traces = await capture(browser, false);
    const close = await capture(browser, true);
    assert.deepEqual(close, traces, 'Zoom changed world-space gait');
    mkdirSync(out, { recursive: true });
    for (const [id, name] of ['scout', 'forager'].entries()) {
      const frames = traces[id];
      assert.equal(frames.length, 303);
      frames.forEach((frame, i) => assert.equal(frame.tick, i <= 300 ? i : i + 2));
      const stats = check(frames);
      console.log(name, stats);
      assert(stats.turnContacts && stats.straightContacts && stats.still && stats.gaps === 1);
      assert(stats.resets > 1);
      assert(stats.straightMax < 0.01, 'Lost straight stance');
      if (id === 0) assert(stats.skippedSwings);
      assert(stats.supportedTurns >= (id === 0 ? 2 : 7), 'Less observable turn contact');
      writeFileSync(resolve(out, name + '.json'), JSON.stringify(frames) + '\n');
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
