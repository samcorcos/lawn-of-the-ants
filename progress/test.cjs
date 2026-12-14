'use strict';
// Run with Playwright and Chromium installed. Optional argument is a URL or file.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const input = process.argv[2] || path.join(__dirname, 'target/index.html');
const target = URL.canParse(input) ? new URL(input) : pathToFileURL(path.resolve(input));
const github = /^https:\/\/github\.com\/samcorcos\/lawn-of-the-ants\/commit\/([0-9a-f]{7,40})\/?$/i;

async function check(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  // Allow static site content, but prove that no GitHub API, web font,
  // third-party script or other online dependency is required for history.
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === target.origin ? route.continue() : route.abort('internetdisconnected');
  });
  const slider = page.locator('#scrub');
  const value = async () => Number(await slider.inputValue());
  const frame = async (n) => {
    await page.waitForFunction((n) => Number(document.querySelector('#scrub').value) === n, n);
    assert.equal(await value(), n);
  };
  const revision = async () => {
    const url = await page.locator('a#revision').evaluate((a) => a.href);
    const match = github.exec(url);
    assert(match, 'Expected a GitHub commit, got ' + url);
    return match[1];
  };
  const recorded = async () => {
    const ledger = JSON.parse(await page.locator('#data').textContent());
    const sha = await revision();
    const index = ledger.findIndex((f) => f.sha === sha);
    assert(index >= 0, 'Missing frame');
    const recent = ledger.slice(0, index + 1).filter((e) => e.time > ledger[index].time - 7200);
    const drafts = recent.filter((e) => e.pr);
    const prs = new Set(drafts.map((e) => e.pr)).size;
    assert.equal(
      await page.locator('#throughput').textContent(),
      (recent.length - drafts.length) + ' on master · ' + drafts.length + ' on ' + prs + (prs === 1 ? ' PR' : ' PRs'),
    );
    for (const [id, pr] of [['masterAt', false], ['prAt', true]]) {
      const entry = ledger.slice(0, index + 1).findLast((f) => !!f.pr === pr);
      const link = page.locator('#' + id);
      if (!entry) {
        assert.equal(await link.getAttribute('href'), null);
        assert.equal(await link.getAttribute('title'), null);
        continue;
      }
      assert((await link.getAttribute('href')).endsWith('/commit/' + entry.sha));
      const time = new Date(entry.time * 1000).toISOString().slice(11, 16);
      assert((await link.textContent()).endsWith(time));
    }
  };
  const layout = async () => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert(overflow <= 1, width + 'px viewport overflows by ' + overflow + 'px');
    for (const [id, count] of [
      ['phases', 6],
      ['stages', 7],
    ]) {
      const rows = page.locator('#' + id + ' .row');
      assert.equal(await rows.count(), count, id);
      for (const row of await rows.all()) {
        assert(await row.isVisible(), 'Hidden ' + id + ' row');
        assert((await row.innerText()).trim(), 'Empty ' + id + ' row');
      }
    }
  };
  try {
    await page.goto(target.href, { waitUntil: 'load', timeout: 20000 });
    await page.locator('#stages .row').first().waitFor();
    await page.locator('h1').waitFor();
    assert((await page.locator('h1').innerText()).trim(), 'Missing title');
    await slider.waitFor();
    assert.equal(await slider.getAttribute('type'), 'range');
    assert.equal(await slider.getAttribute('min'), '0');
    const last = Number(await slider.getAttribute('max'));
    assert(Number.isInteger(last) && last >= 2, 'Need at least three frames');
    await layout();
    await recorded();
    await page.locator('#phases summary').first().click();
    assert.equal(await page.locator('#phases details:first-child li').count(), 5);
    assert.match(await page.locator('#phases li a').first().getAttribute('href'), github);
    await page.locator('#phases summary').first().click();
    const latest = await page.locator('#metrics').innerText();
    await page.screenshot({
      path: path.join(__dirname, 'target/board-' + width + '.png'),
      fullPage: true,
    });

    if (width === 1280) {
      // Keep every collapsed bar on screen throughout the time lapse, even
      // when the selected commit has a long summary or a different total.
      for (const [w, h] of [
        [1511, 826],
        [1440, 900],
        [1366, 768],
        [1280, 720],
        [1024, 660],
        [790, 800],
        [390, 844],
        [375, 812],
      ]) {
        await page.setViewportSize({ width: w, height: h });
        const errors = await page.evaluate(() => {
          const slider = document.querySelector('#scrub');
          const bars = [...document.querySelectorAll('.bar')];
          const ledger = JSON.parse(document.querySelector('#data').textContent);
          const throughput = document.querySelector('#throughput');
          const problems = [];
          if (innerWidth >= 1024 && !document.querySelector('#recorded').offsetWidth) {
            problems.push('Missing activity links');
          }
          if (innerWidth >= 1024 && !document.querySelector('#activity').offsetWidth) {
            problems.push('Missing two-hour commit counts');
          }
          if (bars.length !== 27) problems.push('Expected 27 progress bars');
          for (let i = 0; i <= Number(slider.max); i++) {
            slider.value = i;
            slider.dispatchEvent(new Event('input'));
            if (innerWidth >= 1024) {
              const recent = ledger.slice(0, i + 1).filter((f) => f.time > ledger[i].time - 7200);
              const drafts = recent.filter((f) => f.pr);
              const prs = new Set(drafts.map((f) => f.pr)).size;
              const expected = (recent.length - drafts.length) + ' on master · ' + drafts.length +
                ' on ' + prs + (prs === 1 ? ' PR' : ' PRs');
              if (throughput.innerText !== expected) problems.push([i, expected, throughput.innerText]);
              if (document.documentElement.scrollWidth > innerWidth ||
                  throughput.scrollWidth > throughput.clientWidth) problems.push([i, 'Clipping']);
              if (problems.length) break;
            }
            const limit = document.querySelector('.timeline').getBoundingClientRect().bottom;
            const clipped = bars.find((el) => {
              const r = el.getBoundingClientRect();
              return (
                r.height < 8 ||
                r.width < 75 ||
                r.top < limit ||
                r.bottom > innerHeight ||
                r.right > innerWidth
              );
            });
            if (clipped) {
              problems.push([
                innerWidth,
                innerHeight,
                i,
                clipped.closest('summary').getAttribute('aria-label'),
                clipped.getBoundingClientRect().toJSON(),
              ]);
              break;
            }
          }
          return problems;
        });
        assert.deepEqual(errors, []);
      }
      await page.setViewportSize({ width, height: 900 });
    }
    // A busy two-hour interval without a master commit.
    const busy = new URL(target);
    busy.searchParams.set('at', 'ea4cb66');
    await page.goto(busy.href);
    assert((await revision()).startsWith('ea4cb66'));
    await recorded();
    assert.match(await page.locator('#throughput').textContent(), /^0 on master · [1-9]\d+ on [1-9]\d* PRs/);
    await slider.press('End');
    await frame(last);
    await page.click('#previous');
    await frame(last - 1);
    await page.click('#next');
    await frame(last);
    await slider.press('Home');
    await frame(0);
    const first = await revision();
    await recorded();
    assert.notEqual(await page.locator('#metrics').innerText(), latest);
    assert.equal(await page.locator('#stages .draft, #stages .solid').count(), 0);
    assert.equal(await page.locator('#art .solid').count(), 0);
    await slider.press('ArrowRight');
    await frame(1);
    const second = await revision();
    assert.notEqual(first, second, 'Revision link did not change');
    await slider.press('ArrowLeft');
    await frame(0);
    await layout();

    const play = page.locator('#play');
    await play.click();
    await page.waitForFunction(() => Number(document.querySelector('#scrub').value) > 0);
    await play.click();
    const paused = await value();
    assert(paused > 0 && paused < last, 'Playback did not pause on an intermediate revision');
    await page.waitForTimeout(1800);
    assert.equal(await value(), paused, 'History continued playing after pause');
    const link = new URL(target);
    link.searchParams.set('at', second.slice(0, 7));
    await page.goto(link.href, { waitUntil: 'load', timeout: 20000 });
    await slider.waitFor();
    await frame(1);
    assert.equal(await revision(), second, 'Deep link selected wrong revision');
    await layout();
    const filter = page.locator('#filter');
    await page.click('#latest');
    await filter.selectOption('changes');
    assert(Number(await slider.getAttribute('max')) < last);
    assert.equal(await page.locator('#metrics').innerText(), latest);
    await filter.selectOption('visual');
    await recorded();
    const visualLast = Number(await slider.getAttribute('max'));
    assert(visualLast >= 3 && visualLast < last);
    await page.locator('.visual').evaluate((el) => el.scrollIntoView());
    const strip = await page.locator('.timeline').boundingBox();
    assert(strip.y >= 0 && strip.y < 5 && strip.height < 210);
    await layout();
    await page.locator('#art summary').first().click();
    assert.equal(await page.locator('#art a[href$=".jpg"]:visible').count(), 6);
    await slider.press('Home');
    await slider.press('ArrowRight');
    await frame(1);
    assert.match(await page.locator('#artNote').innerText(), /Flowerpot/);
    assert.equal(await page.locator('#art a[href$=".jpg"]:visible').count(), 2);
    const visualLink = new URL(await page.locator('#permalink').getAttribute('href'));
    const artRevision = await revision();
    await recorded();
    assert.equal(visualLink.searchParams.get('show'), 'visual');
    await page.goto(visualLink.href);
    assert.equal(await filter.inputValue(), 'visual');
    assert.equal(await revision(), artRevision);
    await filter.selectOption('all');
    assert.equal(await revision(), artRevision);
    await page.click('#latest');
    await frame(last);
    await layout();
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      width + 'px',
      last + 1,
      'frames, navigation, pause, deep link',
      link.search,
      'with external requests blocked',
    );
  } catch (e) {
    console.error(width + 'px', errors, e.message);
    throw e;
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    const results = await Promise.allSettled([390, 720, 1280].map((width) => check(browser, width)));
    const errors = results.filter((r) => r.status === 'rejected').map((r) => r.reason);
    if (errors.length) throw new AggregateError(errors);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
