'use strict';
// python3 build.py --swarm ../../crates/grass/tactical/swarm.js && node skirmish_visual.test-browser.cjs [path/to/skirmish.html]
// Exercise both paths in the same build, including a different clean-view
// schedule on each path. Renderers may change pixels, never the public state.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { race } = require('./skirmish_win.cjs');

async function check(browser, mode, compare) {
  const canvas = mode === 'canvas';
  const states = [];
  const boards = {};
  const snapshot = (s) => {
    if (compare)
      assert.deepEqual(s, compare.states[states.length], 'Race diverged at tick ' + s[30]);
    states.push(s);
  };
  const capture = async (page, name) => {
    assert.equal(await page.evaluate(() => window.tacticalMode()), mode);
    if (name === 'win') return;
    const save = (suffix) =>
      page.screenshot({
        path: resolve(__dirname, 'target/' + mode + '-' + name + suffix + '.png'),
      });
    const view = async (clean) => {
      const result = await page.evaluate(() => {
        window.renderFrame(0);
        const visible = (id) => getComputedStyle(document.getElementById(id)).visibility;
        return {
          clean: document.body.classList.contains('clean'),
          pressed: document.getElementById('cleanView').getAttribute('aria-pressed'),
          area: visible('area'),
          toast: visible('toast'),
          hud: visible('pickCrew'),
          state: Array.from(window.state()),
          camera: window.camera(),
        };
      });
      const visibility = clean ? 'hidden' : 'visible';
      assert.equal(result.clean, clean);
      assert.equal(result.pressed, String(clean));
      assert.equal(result.area, visibility);
      assert.equal(result.toast, visibility);
      assert.equal(result.hud, 'visible');
      assert.deepEqual(result.state, states.at(-1), 'View toggle changed simulation');
      return result.camera;
    };
    // Leave WebGL clean during actual orders and Canvas labeled. Check both
    // directions of the shortcut, mouse control, and redraw on a frozen frame.
    if (!canvas && name !== 'contest') {
      await view(true);
      await page.keyboard.press('v');
    }
    const camera = await view(false);
    await save('');
    const pixels = () =>
      page.evaluate(async () => {
        const board = document.querySelector('#board');
        const { data } = board.getContext('2d').getImageData(0, 0, board.width, board.height);
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
      });
    const labeled = await pixels();
    await page.keyboard.press('v');
    assert.deepEqual(await view(true), camera);
    boards[name] = await pixels();
    assert.notDeepEqual(labeled, boards[name], 'V hid the HUD but left the field unchanged');
    if (compare)
      assert.notDeepEqual(boards[name], compare.boards[name], 'Identical worker art in both modes');
    await save('-clean');
    if (canvas) {
      await page.locator('#cleanView').click({ force: true });
      assert.deepEqual(await view(false), camera);
    }
  };
  await race(browser, { canvas, snapshot, capture });
  if (compare) assert.equal(states.length, compare.states.length, 'Different finish times');
  return { states, boards };
}

(async () => {
  const browser = await chromium.launch();
  try {
    const run = await check(browser, 'webgl2');
    await check(browser, 'canvas', run);
    console.log('PASS WebGL2 and Canvas, clean view and', run.states.length, 'identical snapshots');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
