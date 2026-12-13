'use strict';
// node advice.cjs [target/grass.html or target/tactical.html]
// Play the opening races with real controls. Only the animation clock is synthetic.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const file = resolve(process.argv[2] || resolve(__dirname, 'target/grass.html'));
const names = ['clover', 'plum', 'fly', 'caterpillar'];
const orders = [
  { 0: '1', 5: '3', 6: '#plus0', 7: '#plus0', 16: '#brood', 17: '#plus0', 18: '#plus0' },
  { 0: '2', 5: '3', 6: '#plus1', 7: '#plus1', 9: '4', 19: '#brood', 21: '1', 30: '#plus0', 36: '#brood' },
  // Deliberately keep crews on exhausted trails after the last refill.
  { 0: '3', 4: '2', 8: '1', 16: '#brood', 23: '#plus0', 29: '#brood', 30: '1',
    50: '3', 52: '#plus2', 58: '#plus2', 63: '#plus2', 70: '2', 75: '#plus1' },
];

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, offline: true });
  const failures = new Map();
  const cases = new Set();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    let now = 0;
    const frames = [];
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => frames.push(callback);
    window.sample = (elapsed) => {
      now += elapsed;
      for (const callback of frames.splice(0)) callback(now);
      const s = window.state();
      return {
        time: s[0], end: s[2], level: s[20], seed: s[22],
        load: s[107], state: s[109],
        hint: document.getElementById('toast').textContent,
        patches: [40, 56, 72, 88].map((r) => ({
          stock: s[r + 2], crew: s[r + 5], event: s[r + 10], remaining: s[r + 9],
        })),
      };
    };
  });
  const sample = (ms) => page.evaluate((dt) => window.sample(dt), ms);
  const click = async (id) => {
    const button = page.locator(id);
    assert(await button.isEnabled(), id + ' disabled');
    await button.click({ force: true }); // no stability polling under controlled RAF
  };
  await page.goto(pathToFileURL(file).href);
  for (const [index, race] of orders.entries()) {
    if (index) await click('#actions button:first-child');
    await click('#begin');
    let s = await sample(0);
    assert.deepEqual([s.level, s.seed, s.time], [index + 1, 4 + index * 5, 0]);
    for (let half = 0; !s.end && half < 300; half++) {
      assert.equal(s.time, half / 2);
      const command = race[s.time];
      if (command?.startsWith('#')) await click(command);
      else if (command) await page.keyboard.press(command);
      s = await sample(500);
      if (s.end) break;
      const { patches, hint, level, time } = s;
      const fail = (why) => {
        if (!failures.has(why)) failures.set(why, 'M' + level + ' at ' + time + 's: ' + hint);
      };
      const lower = hint.toLowerCase();
      const waiting = patches.slice(1).filter((p) => !p.stock && p.crew);
      for (const [i, name] of names.entries()) {
        if (patches[i].stock || !lower.includes(name)) continue;
        if (/add workers/i.test(hint)) fail('Recruiting to depleted ' + name);
        if (/^scout\b/i.test(hint)) fail('Recommending depleted ' + name);
      }
      const refills = (p) => [2, 3].includes(p.event) && p.remaining > 0;
      if (waiting.length && !waiting.some(refills) && /\bwait\b|returns in|refill in/i.test(hint))
        fail('Waiting for a nonexistent refill');
      // Anchor all three regressions and a genuine opportunity to wait.
      // A changed race or an empty hint must not silently skip the test.
      if (level === 1 && time === 3) {
        assert(s.load > 0 && s.state === 2);
        assert.match(hint, /Sugar on the way.*Queue your next trip/);
        cases.add('sugar heading home');
      }
      if (level === 2 && time === 17.5) {
        assert(!patches[3].stock && patches[3].crew > 0);
        cases.add('last caterpillar pickup');
      }
      if (level === 3 && time === 7) {
        assert(patches[0].stock && !patches[1].stock && refills(patches[1]));
        cases.add('plum dried');
      }
      if (level === 3 && time === 15.5) {
        assert(waiting.length === 1 && refills(patches[1]));
        if (!/wait|returns in|refill/i.test(hint)) fail('No cue for a scheduled refill');
        cases.add('temporary closure');
      }
      if (level === 3 && time === 110) {
        assert(waiting.length >= 2 && !patches.slice(1).some(refills));
        if (!/move|recall|reassign|fallback/i.test(hint)) fail('No cue to move idle crews');
        cases.add('final depletion');
      }
      if (!hint.trim()) fail('Missing advice');
    }
    if (index < 2) assert.equal(s.end, 1, 'Opening race lost');
    else assert.equal(s.time, 150, 'Did not reach dusk');
  }
  assert.deepEqual(errors, []);
  assert.equal(cases.size, 5);
  assert.equal(failures.size, 0, Array.from(failures, ([why, where]) => why + ' — ' + where).join('\n'));
  console.log('PASS — three races, last pickup, dry fruit, temporary closure and final depletion');
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
  try { await check(browser); } finally { await browser.close(); }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
