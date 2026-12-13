'use strict';
// node split-finish.test-browser.cjs [path/to/skirmish.html]
// No injected orders. Use the mouse and keyboard with only the frame clock frozen.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function check(browser, n) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  page.setDefaultTimeout(6000);
  await page.addInitScript(() => {
    const pending = [];
    let now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = (fn) => pending.push(fn);
    window.advance = (ms) => {
      do {
        const dt = Math.min(500, ms);
        ms -= dt;
        now += dt;
        for (const fn of pending.splice(0)) fn(now);
      } while (ms > 0);
      return Array.from(window.state());
    };
  });
  const file = resolve(process.argv[2] || resolve(__dirname, 'target/skirmish.html'));
  const url = pathToFileURL(file);
  url.searchParams.set('decision', '4');
  await page.goto(url.href);
  const advance = async (ms = 0) => {
    const s = await page.evaluate((t) => window.advance(t), ms);
    assert.deepEqual(errors, []);
    return s;
  };
  const key = async (name) => {
    await page.keyboard.press(name);
    return advance();
  };
  const click = async (id) => {
    const button = page.locator('#' + id);
    assert(await button.isVisible(), id + ' hidden');
    assert(await button.isEnabled(), id + ' disabled');
    await button.click({ force: true }); // Frozen frames cannot satisfy stability polling.
    return advance();
  };
  const opening = await advance(500);
  assert.match(await page.locator('#yard').innerText(), /Yard 162761\b/i);
  assert.equal(opening[30], 2460);
  assert.equal(await page.locator('#pause').innerText(), 'Resume');
  const crew = (s) => [14, 13].map((id) => s[45 + 16 * id]);
  assert.deepEqual(crew(opening), [4, 0]);
  assert.match(await page.locator('#site14').innerText(), /Split plum 6/i);
  assert.match(await page.locator('#site13').innerText(), /Clover 10/i);
  assert.deepEqual(opening.slice(40 + 16 * 8, 42 + 16 * 8), [409, 902]);
  if (n) {
    // Cycle staffed trails in discovery order, then move only n of the four.
    for (let i = 0; i < 5; i++) {
      await key('q');
      if (await page.locator('#site14.active').count()) break;
    }
    assert.equal(await page.locator('#site14.active').count(), 1);
    for (let i = 4; i > n; i--) await key('[');
    assert.equal(await page.locator('#crewCount').innerText(), n + ' / 4');
    await click('site13');
    assert.equal(await page.locator('#pickCrew').getAttribute('aria-pressed'), 'false');
  }
  assert.deepEqual(await advance(500), opening, 'Order executed before unpausing');
  await key('Space');

  // The rest of the race is identical across all five choices. Each ID names
  // an actual sidebar button, pressed before the simulation advances this tick.
  let state = opening;
  for (const [tick, id] of [
    [2580, 'plus13'], [2640, 'plus13'], [2820, 'plus13'], [2880, 'plus8'],
    [3120, 'send8'], [3180, 'plus8'], [3240, 'plus8'],
  ]) {
    state = await advance((tick - state[30]) * 1000 / 30);
    assert.equal(state[30], tick, 'Missed ' + id + ' at tick ' + tick);
    if (tick === 2580) assert.deepEqual(crew(state), [4 - n, n], 'Wrong initial split');
    await click(id);
  }
  const end = await advance(15000);
  const won = n === 2 || n === 3;
  console.log('Redirected', n, '· sugar', end[3], '· tick', end[30], '· result', end[2]);
  assert.equal(end[3], [61, 63, 70, 70, 67][n]);
  assert.equal(end[30], [3626, 3626, 3607, 3606, 3626][n]);
  assert.equal(end[2], won ? 1 : 4);
  assert.match(await page.locator('dialog[open]').innerText(), won ? /The yard is yours/i : /The reds win/i);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    for (let n = 0; n <= 4; n++) await check(browser, n);
    console.log('PASS · Contested trails · only two and three workers win with these follow-up orders');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
