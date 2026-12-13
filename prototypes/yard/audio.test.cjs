'use strict';
// Build with python3 build.py, then run node audio.test.cjs with Playwright and Chromium.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const game = (name) => pathToFileURL(resolve(__dirname, 'target', name + '.html')).href;
const qa = resolve(__dirname, 'target/qa');

// Tap real Web Audio outputs with analysers. Trigger wind and birds on demand
// so the checks do not depend on the 5–13 second gaps between ambient sounds.
function probe() {
  const outputs = [];
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...args) {
    if (target instanceof AudioDestinationNode) {
      // Keep the gain automations advancing even when a channel has no
      // sources. Chromium otherwise skips processing the idle gain node.
      const silence = this.context.createConstantSource();
      silence.offset.value = 0;
      silence.connect(this);
      silence.start();
      const meter = this.context.createAnalyser();
      meter.fftSize = 1024;
      connect.call(this, meter);
      outputs.push({ bus: this, meter, samples: new Float32Array(meter.fftSize) });
    }
    return connect.call(this, target, ...args);
  };
  const schedule = window.setTimeout,
    cancel = window.clearTimeout;
  let pending = null;
  window.setTimeout = (fn, ...args) => {
    if (fn.name !== 'meadow') return schedule(fn, ...args);
    assertSingle();
    pending = fn;
    return -1;
  };
  function assertSingle() {
    if (pending) throw Error('Duplicate ambience timer');
  }
  window.clearTimeout = (id) => {
    if (id === -1) pending = null;
    else cancel(id);
  };
  window.audioProbe = {
    fire(random) {
      if (!pending) throw Error('Missing ambience timer');
      const old = Math.random;
      Math.random = () => random;
      try {
        const run = pending;
        pending = null;
        run();
      } finally {
        Math.random = old;
      }
    },
    read() {
      return {
        timer: !!pending,
        gain: outputs.map(({ bus }) => bus.gain.value > 0.1),
        signal: outputs.map(({ meter, samples }) => {
          meter.getFloatTimeDomainData(samples);
          return samples.some((v) => Math.abs(v) > 0.000001);
        }),
      };
    },
  };
}

async function test(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack));
  page.setDefaultTimeout(5000);
  await page.addInitScript(probe);
  await page.goto(game('yard'));
  const mix = page.getByRole('combobox', { name: 'Sound mix' });
  const master = page.locator('#sound');
  const state = () => page.evaluate(() => Array.from(window.state()));
  const read = () => page.evaluate(() => audioProbe.read());
  const expect = async (ambience, cues) => {
    await page.waitForFunction(
      ([ambience, cues]) => {
        const { timer, gain } = audioProbe.read();
        return gain.length === 2 && timer === ambience && gain[0] === ambience && gain[1] === cues;
      },
      [ambience, cues],
    );
  };
  const signal = (ambience, cues) =>
    page.waitForFunction(
      ([a, c]) => {
        const { signal } = audioProbe.read();
        return signal[0] === a && signal[1] === c;
      },
      [ambience, cues],
    );
  const fire = (random) => page.evaluate((value) => audioProbe.fire(value), random);
  const cue = (name) => page.evaluate((value) => soundscape.cue(value), name);

  assert.deepEqual((await read()).gain, [], 'No audio before user activation');
  await page.click('#begin');
  const first = await state();
  await expect(true, true);
  await fire(0.81); // wind
  await cue('hatch');
  await signal(true, true);
  await mix.selectOption('cues');
  await expect(false, true);
  await cue('found'); // discovery and first delivery
  await signal(false, true);
  await page.click('#reset');
  assert.equal(await mix.inputValue(), 'cues');
  await expect(false, true);
  await mix.press('a');
  assert.equal(await mix.inputValue(), 'ambience');
  await expect(true, false);
  await cue('warning');
  await fire(0.35); // birds
  await signal(true, false);
  await master.press('Space');
  assert.equal(await master.innerText(), 'Unmute');
  assert.equal(await page.innerText('#pause'), 'Pause');
  await expect(false, false);
  await signal(false, false);
  await mix.selectOption('cues');
  await expect(false, false);
  await master.click();
  await expect(false, true);
  await cue('win');
  await page.click('#pause');
  await expect(false, false);
  await signal(false, false);
  await page.click('#pause');
  await expect(false, true);
  await page.waitForTimeout(200);
  assert.deepEqual((await read()).signal, [false, false], 'No old phrase after resume');
  await mix.selectOption('all');
  await expect(true, true);
  await fire(0.87);
  await signal(true, false);
  await page.click('#pause');
  await expect(false, false);
  await signal(false, false);
  await page.click('#pause');
  await expect(true, true);
  assert.deepEqual(await state(), first, 'Audio controls advanced or changed the waiting simulation');

  for (const [width, height] of [
    [1600, 1000],
    [1280, 720],
    [970, 720],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await mix.selectOption('ambience');
    const ok = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('header h1, header button, header select')].map((n) =>
        n.getBoundingClientRect(),
      );
      return boxes.every(
        (b, i) =>
          b.width &&
          b.height &&
          b.left >= 0 &&
          b.top >= 0 &&
          b.right <= innerWidth + 1 &&
          b.bottom <= innerHeight &&
          !boxes
            .slice(i + 1)
            .some((t) => t.left < b.right && t.right > b.left && t.top < b.bottom && t.bottom > b.top),
      );
    });
    assert.ok(ok, 'Controls overlap or clipped at ' + width);
    await page.locator('header').screenshot({ path: resolve(qa, 'mix-' + width + '.png') });
  }
  await master.click();
  await page.reload();
  await page.click('#begin');
  assert.equal(await mix.inputValue(), 'ambience');
  assert.equal(await master.innerText(), 'Unmute');
  await expect(false, false);
  await master.click();
  await expect(true, false);
  for (const name of ['planters', 'crews']) {
    await page.goto(game(name));
    await page.click('#begin');
    await mix.selectOption('cues');
    await page.click('#reset');
    assert.equal(await mix.inputValue(), 'cues');
    await expect(false, true);
  }

  // Minimal campaign contract for a chapter saved before the new mix setting.
  await page.addInitScript(() => {
    window.expedition = {
      level: 4,
      seed: 7,
      tick: 0,
      details: { muted: true },
      ready() {},
      view(d) {
        window.saved = d;
      },
      retry() {
        location.reload();
      },
    };
  });
  await page.goto(game('yard'));
  await mix.focus();
  await mix.press('Home');
  assert.equal(await master.innerText(), 'Unmute');
  await expect(false, false);
  await mix.selectOption('cues');
  await page.click('#reset');
  await page.waitForLoadState();
  assert.equal(await master.innerText(), 'Unmute');
  assert.equal(await mix.inputValue(), 'cues');
  await master.click();
  await expect(false, true);
  assert.equal(await page.evaluate(() => window.saved.muted), false);
  // Storage and audio may both be unavailable in locked-down offline tabs.
  const restricted = await browser.newPage();
  restricted.on('pageerror', (e) => errors.push(e.stack));
  await restricted.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
    window.AudioContext = window.webkitAudioContext = undefined;
  });
  await restricted.goto(game('yard'));
  await restricted.click('#begin');
  await restricted.selectOption('#soundMix', 'cues');
  await restricted.click('#sound');
  await restricted.click('#reset');
  assert.equal(await restricted.inputValue('#soundMix'), 'cues');
  assert.equal(await restricted.innerText('#sound'), 'Unmute');
  await restricted.close();
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  try {
    await test(browser);
    console.log(
      'PASS · channel isolation, mute, paused voices, retry, legacy saves, controls and layout',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
