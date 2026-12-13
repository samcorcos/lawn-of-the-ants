'use strict';
// Run after build.py. Chromium receives fixture responses only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const file = path.resolve(process.argv[2] || path.join(__dirname, 'target/index.html'));
const project = 'samcorcos/lawn-of-the-ants';
const pageURL = 'https://tracker.test/';
const endpoint = 'https://api.github.com/repos/' + project + '/issues?state=open&per_page=100';
const issue = (number, ...labels) => ({
  number,
  state: 'open',
  title: 'Task ' + number,
  labels: labels.map((name) => ({ name })),
});
const pr = (number, body) => ({ ...issue(number), body, draft: true, pull_request: {} });
const sample = [
  issue(1, 'ops:board'),
  issue(2, 'lane:core', 'agent:ready', 'needs-design-review', 'status:handoff', 'handoff:gemini'),
  issue(3, 'lane:art', 'claimed:chatgpt', 'handoff:chatgpt'),
  issue(4, 'lane:core', 'lane:art', 'agent:ready', 'claimed:gemini', 'handoff:gemini'),
  { ...issue(5), state: 'closed' },
  { ...issue(6, 'lane:<img>'), title: '<img src=x>' + 'w'.repeat(120) },
  issue(7),
  pr(8, 'Depends on #7. Refs #2, #3 and #4. Fixes #2.'),
  { ...pr(9, 'Refs #7'), draft: false },
  { ...pr(10, 'Refs #7'), state: 'closed' },
  pr(11, 'Refs #20. See external/other#7.'),
];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(3000);
    page.on('pageerror', (e) => errors.push(e.message));
    let requests = 0,
      result = sample;
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url === pageURL)
        return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(file) });
      if (url.startsWith('file:')) return route.continue();
      if (url !== endpoint) return route.abort();
      requests++;
      return result == null ? route.abort() : route.fulfill({ json: result });
    });
    await page.goto(pageURL);
    await page.locator('#laneGroups details').first().waitFor();
    assert.equal(requests, 1);
    const text = (id) => page.locator('#lanes ' + id).innerText();
    assert.match(await text('#laneState'), /5 open issues/);
    const summaries = page.locator('#lanes summary');
    assert.equal(await summaries.count(), 4);
    assert.match(
      await summaries.filter({ hasText: 'Core' }).innerText(),
      /2 open · 1 claimed by Gemini · 1 waiting for Gemini · 1 ready · 1 for design review/,
    );
    assert.equal(await page.locator('#lanes .issue:visible').count(), 0);
    for (const summary of await summaries.all()) await summary.click();
    assert.equal(await page.locator('#lanes .issue:visible').count(), 6);
    const task = (n) =>
      page
        .locator('#lanes .issue')
        .filter({ hasText: 'Task ' + n })
        .first();
    assert.match(await task(2).innerText(), /Unclaimed · Waiting for Gemini · Ready · Design review/);
    assert.match(await task(3).innerText(), /Claimed by ChatGPT/);
    assert.doesNotMatch(await task(4).innerText(), /Waiting/);
    assert.match(await task(7).innerText(), /Unclaimed/);
    assert.equal(await task(7).locator('a').count(), 1);
    assert.equal(await task(2).locator('a').count(), 2);
    assert.equal(
      await task(2).locator('a').last().getAttribute('href'),
      'https://github.com/' + project + '/pull/8',
    );
    assert.equal(await page.locator('#lanes img').count(), 0);
    for (const width of [320, 390, 780, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const outside = await page
        .locator('#lanes *')
        .evaluateAll((nodes) =>
          nodes
            .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
            .map((el) => el.outerHTML.slice(0, 100)),
        );
      assert.deepEqual(outside, []);
    }
    await summaries.first().press('Enter');
    assert.equal(await page.locator('#lanes details[open]').count(), 3);
    result = [issue(1), pr(8, 'Refs #2')];
    await page.reload();
    await page.getByText(/GitHub now · 0 open issues/).waitFor();
    assert.equal(await summaries.count(), 0);
    result = null;
    await page.reload();
    await page.getByText(/Live labels unavailable/).waitFor();
    assert.equal(requests, 3);
    await page.goto(pathToFileURL(file).href);
    assert.equal(requests, 3);
    assert.equal(
      await page.getByRole('link', {name: 'All issues ↗'}).getAttribute('href'),
      'https://github.com/' + project + '/issues',
    );
    assert.equal(await page.getByRole('link', {name: 'Dependencies ↗'}).getAttribute('href'),
      'https://github.com/' + project + '/issues/1#issuecomment-7676370238');
    assert.deepEqual(errors, []);
    console.log(
      'PASS issue grouping, overlaps, claims, draft links, mobile layouts, collapse, empty and offline',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
