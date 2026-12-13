// node tactical/restore_error.cjs [target/tactical.html] [--metal]
// Also accepts an assembled campaign built with --tactical.
'use strict';
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const file = resolve(
  process.argv.slice(2).find((a) => !a.startsWith('--')) ||
    resolve(__dirname, '../target/tactical.html'),
);
async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  let frame = page.mainFrame();
  if (await page.locator('#launch').count()) {
    await page.locator('#launch').click();
    frame = await (await page.locator('#play').elementHandle()).contentFrame();
  } else await page.locator('#begin').click();
  await frame.locator('#board').waitFor({ state: 'visible' });
  assert.equal(await frame.evaluate(() => window.tacticalMode()), 'webgl2', 'Requires WebGL2');
  await page.keyboard.press('1');
  await frame.waitForFunction(() => window.state()[0] > 0.3);
  await frame.locator('#pause').click();
  const state = () => frame.evaluate(() => Array.from(window.state()));
  const initial = await state();
  for (const fault of ['shader', 'allocation', null]) {
    // Wait for real context loss. Make just one setup call fail in the restored
    // context, then try a clean restoration on the same canvas in the final pass.
    await frame.evaluate(() => {
      const gl = document.getElementById('swarm').getContext('webgl2');
      window.lossEvent = false;
      gl.canvas.addEventListener(
        'webglcontextlost',
        () => {
          window.lossEvent = true;
        },
        { once: true },
      );
      window.loss = gl.getExtension('WEBGL_lose_context');
      window.loss.loseContext();
    });
    await frame.waitForFunction(() => window.lossEvent && window.tacticalMode() === 'canvas');
    assert(await frame.locator('#swarm').isHidden());
    await frame.evaluate((fault) => {
      const canvas = document.getElementById('swarm'),
        gl = canvas.getContext('webgl2');
      window.injected = false;
      window.restored = false;
      canvas.addEventListener(
        'webglcontextrestored',
        () => {
          window.restored = true;
        },
        { once: true },
      );
      if (fault === 'shader') {
        gl.shaderSource = function (shader) {
          delete this.shaderSource;
          window.injected = true;
          this.shaderSource(shader, 'invalid shader');
        };
      }
      if (fault === 'allocation') {
        gl.getError = function () {
          delete this.getError;
          window.injected = true;
          return this.OUT_OF_MEMORY;
        };
      }
      window.loss.restoreContext();
    }, fault);
    await frame.waitForFunction(() => window.restored);
    assert.equal(await frame.evaluate(() => window.injected), !!fault, 'Fault injection missed setup');
    const mode = await frame.evaluate(() => window.tacticalMode());
    console.log('Restoration', fault || 'clean', mode);
    assert.equal(mode, fault ? 'canvas' : 'webgl2');
    assert.equal(await frame.locator('#swarm').isHidden(), !!fault);
    assert.deepEqual(errors, []);
    assert.deepEqual(await state(), initial, 'Restoration changed the paused world');
  }
  await frame.locator('#pause').click();
  await frame.waitForFunction((t) => window.state()[0] > t + 0.25, initial[0]);
  assert.deepEqual(errors, []);
  console.log('PASS — failed restorations retain Canvas and the next clean restore resumes WebGL2');
}
(async () => {
  const b = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH,
    args: process.argv.includes('--metal') ? ['--use-angle=metal'] : [],
  });
  try {
    await check(b);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
