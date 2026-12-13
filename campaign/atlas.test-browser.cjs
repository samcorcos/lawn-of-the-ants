'use strict';
// node campaign/atlas.test-browser.cjs [path/to/lawn.html]
// The journey plays all five chapters with real controls. Its only time override
// advances the game iframe. The atlas and replays run on the browser clock.
const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const { resolve } = require('node:path');
const { chromium } = require('playwright');
const journey = require('./journey.cjs');
const saved = (page) => page.evaluate(() => ({ ...localStorage }));

async function check(browser) {
  const page = await journey(browser);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack));
  await page.click('#back');
  const before = await saved(page);
  const journal = JSON.parse(JSON.parse(before['lawn.expedition.1']).data);
  const totals = (key) => journal.records.reduce((n, row) => n + row[key], 0);
  const fifth = journal.records[4];
  const text = (selector) => page.locator(selector).textContent();
  const panel = page.locator('#colonyAtlas');
  const missions = panel.locator('.atlasList button');
  const open = async () => {
    await page.click('#atlas');
    await panel.waitFor();
    await panel.locator('.atlasList canvas').nth(4).waitFor();
  };
  async function watch(which, title, result) {
    await panel.getByRole('button', { name: which }).click();
    await page.locator('#review').waitFor();
    assert.equal(await text('#reviewTitle'), title);
    assert.match(await text('#reviewSource'), result);
    assert(await page.locator('#branch').isEnabled());
    await page.keyboard.press('Escape');
    await page.locator('#review').waitFor({ state: 'hidden' });
    assert(await panel.isVisible());
  }
  await page.setViewportSize({ width: 1560, height: 980 });
  await open();
  assert.equal(await text('#atlasTitle'), journal.name);
  assert.deepEqual(await panel.locator('.atlasStats b').allTextContents(), [
    '5 / 5',
    String(totals('gathered')),
    String(totals('broods')),
  ]);
  const thumbs = await panel
    .locator('.atlasList canvas')
    .evaluateAll((nodes) => new Set(nodes.map((c) => c.toDataURL())).size);
  assert(thumbs > 1, 'All mission maps were identical');
  assert.match(await text('.atlasReadout'), /Original nest/);
  assert((await text('.atlasReadout')).includes(fifth.gathered - fifth.daughterFood + ' food'));
  assert.equal(
    (await panel.locator('.atlasTrails b').allTextContents()).reduce((n, v) => n + Number(v), 0),
    fifth.gathered,
  );
  await panel.getByRole('button', { name: 'Daughter', exact: true }).click();
  assert.match(await text('.atlasReadout'), /Founded at/);
  assert((await text('.atlasReadout')).includes(fifth.daughterFood + ' food'));
  const dir = resolve(__dirname, 'target');
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: resolve(dir, 'colony-atlas.png') });
  const overlay = () =>
    panel
      .locator('.atlasPlate canvas')
      .last()
      .evaluate((c) => c.toDataURL());
  const marker = await overlay();
  await panel.locator('select').selectOption('1');
  assert.match(await text('.atlasReadout'), /Worker 01/);
  assert.notEqual(await overlay(), marker, 'Worker selection did not move the marker');
  await panel.locator('.atlasTrails button').first().click();
  assert.match(await text('.atlasReadout'), /trail at the finish/);
  await watch(/First recorded win/, 'The planters', /Victory/);
  await missions.first().click();
  assert.equal(await panel.getByRole('button', { name: 'Daughter', exact: true }).count(), 0);
  await watch(/First recorded win/, 'First light', /Victory/);
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });
  assert.deepEqual(await saved(page), before, 'Atlas or review changed local storage');

  // Replay the first chapter without raising brood. Keep both the previous
  // victory and this new setback available from the same chapter.
  await page.locator('#chapters button').first().click();
  await page.click('#launch');
  await page.waitForFunction(() => document.querySelector('#play')?.contentWindow?.state?.());
  await page.evaluate(() => document.querySelector('#play').contentWindow.advance(1));
  await page.keyboard.press('1');
  await page.evaluate(() => document.querySelector('#play').contentWindow.advance(110));
  assert.match(await text('#outcome'), /reds win/i);
  await page.click('#return');
  const after = await saved(page);
  await open();
  await missions.first().click();
  await watch(/Latest/, 'First light', /Rival victory/);
  await watch(/First recorded win/, 'First light', /Victory/);
  await page.click('#atlasClose');
  assert.deepEqual(await saved(page), after);

  // A separate profile can have valid journal milestones but no replay archive.
  const old = await browser.newPage({ viewport: { width: 390, height: 844 } });
  old.on('pageerror', (error) => errors.push(error.stack));
  await old.addInitScript(
    (value) => localStorage.setItem('lawn.expedition.1', value),
    before['lawn.expedition.1'],
  );
  await old.goto(page.url());
  await old.click('#atlas');
  assert.match(await old.locator('.atlasView').textContent(), /Daughter founded/);
  assert.equal(await old.locator('#colonyAtlas canvas').count(), 0);
  assert.equal(await old.locator('.atlasActions button').count(), 0);
  assert(await old.locator('#colonyAtlas').evaluate((d) => d.scrollWidth <= d.clientWidth));
  assert.deepEqual(errors, []);
  console.log(
    'PASS — five maps, colony totals, daughter and worker lookup, victory and loss reviews, legacy journal',
  );
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
  });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
