'use strict';
// node field-audio.test.cjs · Render the actual Web Audio graph in Chromium,
// independent of sound hardware, system volume or a user profile.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

async function check(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const script = readFileSync(join(__dirname, 'field-audio.js'), 'utf8');
  const harness = `
    let created = 0, ctx, rate = 48000;
    const factory = class {
      constructor() {
        created++;
        ctx = new OfflineAudioContext(2, rate, rate);
        // Offline contexts start only when startRendering is called.
        ctx.resume = () => Promise.resolve();
        return ctx;
      }
    };
    window.AudioContext = factory;
    window.webkitAudioContext = undefined;
    const cues = ['order', 'sighting', 'blocked', 'hatch', 'win', 'loss'];
    const probe = makeFieldAudio();
    probe.play('win');
    probe.mute(false);
    probe.unlock(); // Script load is not a gesture.
    window.beforeGesture = created;
    document.querySelector('button').onclick = () => {
      window.checked = run();
    };

    async function render(events, interrupt = false) {
      const field = makeFieldAudio();
      const before = created;
      field.play('hatch');
      if (created !== before) throw Error('play initialized the device');
      field.unlock();
      field.unlock();
      if (created !== before + 1) throw Error('unlock did not open exactly one context');
      events(field);
      const freeze = interrupt && ctx.suspend(.08);
      const rendering = ctx.startRendering();
      if (freeze) {
        await freeze;
        field.mute(true);
        field.play('win');
        field.mute(false);
        await OfflineAudioContext.prototype.resume.call(ctx);
      }
      const audio = await rendering;
      const channels = [audio.getChannelData(0), audio.getChannelData(1)];
      let peak = 0, last = -1;
      const energy = channels.map(data => {
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = data[i];
          if (!Number.isFinite(v)) throw Error('Non-finite audio');
          peak = Math.max(peak, Math.abs(v));
          sum += v * v;
          if (v !== 0) last = Math.max(last, i);
        }
        return sum;
      });
      return { peak, ms: (last + 1) * 1000 / rate, energy, rms: Math.sqrt((energy[0]+energy[1])/(2*rate)) };
    }

    async function run() {
      const result = {};
      for (const name of cues) result[name] = await render(a => a.play(name));
      result.left = await render(a => a.play('sighting', -1));
      result.right = await render(a => a.play('sighting', 2));
      result.spam = await render(a => { for (let i=0; i<100; i++) a.play('order'); });
      result.silent = await render(a => {
        a.play('step');
        a.play('constructor');
        a.mute(true);
        a.play('blocked');
      });
      result.interrupted = await render(a => a.play('win'), true);
      result.restart = await render(a => {
        a.play('loss');
        a.mute(true);
        a.mute(false);
        a.play('order', NaN);
      });
      rate = 44100;
      result.mixed = await render(a => { for (const name of cues) a.play(name, -1); });
      for (const Device of [undefined, class { constructor() { throw Error('Device denied'); } }]) {
        window.AudioContext = Device;
        const fallback = makeFieldAudio();
        fallback.unlock();
        fallback.play('win');
        fallback.mute(true);
      }
      return result;
    }
  `;
  const html = '<button>Enable field audio</button><script>' + script + harness + '</script>';
  await page.goto('data:text/html,' + encodeURIComponent(html));
  assert.equal(await page.evaluate(() => window.beforeGesture), 0);
  await page.click('button');
  const s = await page.evaluate(() => window.checked);
  const lengths = { order: 72, sighting: 203, blocked: 201, hatch: 417, win: 744, loss: 714 };
  for (const [name, ms] of Object.entries(lengths)) {
    const sound = s[name];
    assert(Math.abs(sound.ms - ms) < 1, name + ' timing or tail');
    assert(sound.peak > 0.02 && sound.peak < 0.065, name + ' peak');
    assert(sound.rms > 0.0007 && sound.rms < 0.014, name + ' gain');
    assert(Math.abs(sound.energy[0] - sound.energy[1]) < 0.0001, name + ' stereo center');
  }
  assert(s.left.energy[0] > s.left.energy[1] * 10 && s.left.energy[1] > 0);
  assert(s.right.energy[1] > s.right.energy[0] * 10 && s.right.energy[0] > 0);
  assert.deepEqual(s.spam, s.order, 'Repeated orders stacked');
  assert.equal(s.silent.peak, 0);
  assert(s.interrupted.ms > 70 && s.interrupted.ms < 90, 'Mute left a sounding tail');
  assert.deepEqual(s.restart, s.order, 'Unmute resurrected a stale cue');
  assert(s.mixed.peak < 0.28 && s.mixed.rms < 0.035);
  assert.deepEqual(errors, []);
  console.log(
    'PASS · Offline stereo · 6 cues, quiet mix, gesture, mute, no device · mixed peak',
    s.mixed.peak.toFixed(3),
  );
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(await browser.newPage());
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
