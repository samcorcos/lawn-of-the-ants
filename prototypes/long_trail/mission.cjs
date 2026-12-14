'use strict';
// Offline desktop checks. Exercise the actual viewport, food order and observation under fog.
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

async function run(browser) {
  const page = await browser.newPage({offline:true});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    let frame, now = 0;
    performance.now = () => now;
    window.requestAnimationFrame = fn => frame = fn;
    window.step = () => frame(now += 1000 / 30 + .001);
  });
  await page.goto(pathToFileURL(resolve(process.argv[2] || 'target/The-Long-Trail.html')).href);
  await page.waitForFunction(() => typeof s === 'object' && s.tick === 0, null, {polling:50,timeout:8000});
  const text = id => page.locator('#'+id).innerText();
  async function checkSize(width, height) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(() => board.width === Math.round(innerWidth * Math.min(devicePixelRatio,1.55,2600/innerWidth)),null,{polling:30,timeout:5000});
    const report = await page.evaluate(() => {
      render(1);
      hud();
      const rect = id => $(id).getBoundingClientRect();
      const labels = Array.from($('stats').querySelectorAll('span'));
      return {
        smallest:Math.min(...labels.map(n=>parseFloat(getComputedStyle(n).fontSize))),
        gap:rect('stats').left - rect('mission').right,
        excess:Math.max(...labels.map(n=>n.getBoundingClientRect().right-innerWidth)),
        stats:$('stats').innerText,
      };
    });
    assert(report.smallest >= 12 && report.gap >= 0 && report.excess <= 0, JSON.stringify({width,report}));
    assert.match(report.stats,/ants.*food stored.*nest health/s);
    if (process.env.SHOTS) await page.screenshot({path:'target/mission-'+width+'-'+await text('count')+'.png'});
  }
  const sizes = [[520,740],[720,640],[860,720],[980,720],[1151,768],[1440,900]];
  for (const size of sizes) await checkSize(...size);
  assert.match(await text('mission'), /Take the red nest.*zero.*3 food.*fight/s);
  assert.match(await text('growth'), /0 \/ 3 food/);
  const q = await page.evaluate(() => screen(s.food[0].x,s.food[0].y));
  await page.mouse.click(q.x,q.y);
  await page.evaluate(() => step());
  assert.match(await text('objective'), /Trail running.*Find the red nest/);
  await page.evaluate(() => {while (!s.brood && !s.end && s.tick<300) advance(); hud()});
  assert.match(await text('growth'), /Worker hatching/);
  for (const size of sizes) await checkSize(...size);
  await page.evaluate(() => {while(!s.end && s.nests[0].count===9 && s.tick<600) advance(); hud()});
  assert.equal(await text('count'),'10');
  // Repeat the scout path from recovery.cjs. Retreat to break sight.
  await page.keyboard.press('Escape');
  await page.locator('#retry').click();
  const clover = await page.evaluate(() => screen(s.food[0].x,s.food[0].y));
  await page.mouse.click(clover.x,clover.y);
  await page.keyboard.press('m');
  await page.evaluate(() => step());
  const fly = await page.evaluate(() => screen(s.food[2].x,s.food[2].y));
  await page.mouse.click(fly.x,fly.y);
  await page.evaluate(() => {for(let i=0;i<4;i++)step()});
  for (const [keys,n] of [['sd',71],['d',247],['wd',90],['d',92]]) {
    for(const k of keys) await page.keyboard.down(k);
    await page.evaluate(n=>{for(let i=0;i<n;i++)advance(); hud()},n);
    for(const k of keys) await page.keyboard.up(k);
  }
  assert.match(await text('targetText'), /100% health/);
  assert(await page.locator('#targetBar').isVisible());
  await page.keyboard.press('r');
  await page.evaluate(() => {while(!s.end && s.nests[1].hp>=0 && s.tick<1100) advance(); hud()});
  assert.match(await text('targetText'), /out of sight/);
  assert(await page.locator('#targetBar').isHidden());
  assert.deepEqual(errors,[]);
  console.log('PASS desktop labels, trail, hatch, nest discovery and fog');
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {await run(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
