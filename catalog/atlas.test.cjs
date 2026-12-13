'use strict';
// Build the atlas first. Run node catalog/atlas.test.cjs [path/to/Ant-atlas.html]
// with Playwright and Chromium installed. No server or reference images needed.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { records, models } = require('./provenance.json');

const file = resolve(process.argv[2] || resolve(__dirname, 'target/Ant-atlas.html'));
const url = pathToFileURL(file).href;

// Compare thumbnails of the displayed canvas within a single browser run.
// Subpixel compositing can change a few colors even when a camera is fixed.
// No screenshots are written to disk.
async function projection(canvas) {
  await canvas.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const png = await canvas.screenshot();
  return canvas.evaluate(async (_, encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(64, 48).getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, 64, 48);
    image.close();
    return Array.from(ctx.getImageData(0, 0, 64, 48).data);
  }, png.toString('base64'));
}

function changed(a, b) {
  return a.reduce((sum, pixel, i) => sum + Math.abs(pixel - b[i]), 0) / a.length > 0.5;
}

async function check(page, renderer) {
  const requests = [], errors = [];
  page.context().on('request', (request) => {
    if (request.url() !== url) requests.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.setDefaultTimeout(10000);
  await page.goto(url);

  const rows = page.locator('#rows tr');
  const canvas = page.locator('#specimen');
  const query = page.locator('#query');
  const value = (id) => page.locator('#' + id).textContent();
  assert.equal(await rows.count(), records);
  assert.equal(models.length, 10);
  assert.equal(await value('previews'), String(models.length));
  await page.click('#local');
  assert.equal(await rows.count(), models.length);
  assert.equal(await canvas.getAttribute('data-renderer'), renderer, 'Unexpected renderer');

  const ids = new Set(), views = [];
  for (let i = 0; i < models.length; i++) {
    if (i === 0) await rows.first().locator('button').click();
    else await page.keyboard.press('ArrowDown');
    const row = rows.nth(i).locator('button');
    assert.equal(await row.getAttribute('aria-current'), 'true', 'Keyboard selection lost');
    const id = await value('code');
    const model = models.find((m) => m.id === id);
    assert(model, 'Unknown local specimen ' + id);
    assert.equal(await value('vial'), model.scan);
    assert.equal(await page.getAttribute('#source', 'href'), model.source);
    assert.equal(await page.getAttribute('#doi', 'href'), model.doi);
    assert((await canvas.getAttribute('aria-label')).includes(id));
    assert(await canvas.isVisible());
    ids.add(id);
    const original = await projection(canvas);
    assert(views.every((view) => changed(view, original)), 'Repeated projection for ' + id);
    views.push(original);
    await canvas.press('ArrowLeft');
    assert(changed(await projection(canvas), original), 'Blank or static model ' + id);
    await row.focus();
  }
  assert.equal(ids.size, models.length);
  await page.keyboard.press('ArrowUp');
  assert.equal(await rows.nth(models.length - 2).locator('button').getAttribute('aria-current'), 'true');

  await query.fill('MYRMICA rubra');
  assert.equal(await rows.count(), 3);
  await page.selectOption('#caste', 'queen');
  assert.equal(await rows.count(), 1);
  assert.equal(await value('vial'), '10-23');
  await canvas.focus();
  const start = await projection(canvas);
  await canvas.press('=');
  assert(changed(await projection(canvas), start), 'Zoom did not change specimen');
  await canvas.press('Home');
  assert(!changed(await projection(canvas), start), 'Home failed to restore view');

  // A filtered queen can be compared against other castes without changing
  // the search. Each side of the comparison needs an independent camera.
  await page.click('#compare');
  const dialog = page.locator('#comparison');
  assert.equal(await value('pairName'), 'Myrmica rubra');
  assert((await dialog.locator('h3').allTextContents()).includes('Queen'));
  assert.match(await value('scale'), /scaled independently/i);
  assert.equal(await page.locator('#pair option').count(), 5);
  await page.selectOption('#pair', { label: 'Colobopsis truncata · Major worker / Minor worker' });
  assert.deepEqual(await dialog.locator('h3').allTextContents(), ['Major worker', 'Minor worker']);
  assert.deepEqual(await dialog.locator('.plate span').allTextContents(), ['Vial 11-10', 'Vial 11-08']);
  const sides = dialog.locator('canvas');
  assert.equal(await sides.count(), 2);
  const left = sides.first(), right = sides.last();
  const major = await projection(left), minor = await projection(right);
  assert(changed(major, minor));
  await dialog.locator('[data-tool=in]').first().click();
  assert(changed(await projection(left), major), 'Major worker did not zoom');
  assert(!changed(await projection(right), minor), 'Major worker zoom moved both cameras');
  await right.press('ArrowRight');
  assert(changed(await projection(right), minor), 'Minor worker did not rotate');
  await right.press('Home');
  assert(!changed(await projection(right), minor), 'Minor worker lost its initial orientation');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await rows.count(), 1);
  assert.equal(await value('vial'), '10-23');
  assert.equal(await query.inputValue(), 'MYRMICA rubra');

  await query.fill('nonexistent-specimen-0000');
  assert.equal(await rows.count(), 0);
  assert(await page.isVisible('#empty'));
  assert(await canvas.isHidden());
  assert(await page.isHidden('#details'));
  await page.click('#clear');
  assert.equal(await query.inputValue(), '');
  assert.equal(await page.inputValue('#caste'), '');
  assert.equal(await page.getAttribute('#local', 'aria-pressed'), 'false');
  assert.equal(await rows.count(), records);
  assert(await canvas.isVisible());
  await rows.nth(models.length).locator('button').click();
  assert(await page.isVisible('#reference'));
  assert(await canvas.isHidden());
  await query.fill('casent0745065');
  assert.equal(await rows.count(), 1);
  assert.equal(await value('name'), 'Lasius niger');
  assert(await canvas.isVisible());
  assert(await page.isHidden('#reference'));
  assert.deepEqual(requests, [], 'Atlas tried to load an external resource');
  assert.deepEqual(errors, []);
  console.log('PASS', renderer, ids.size, 'local models, keyboard controls, comparison, search and reset offline');
}

(async () => {
  for (const renderer of ['webgl2', 'points']) {
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROMIUM_PATH,
      args: renderer === 'points' ? ['--disable-webgl'] : ['--enable-unsafe-swiftshader'],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        offline: true,
        serviceWorkers: 'block',
      });
      await check(page, renderer);
    } finally {
      await browser.close();
    }
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
