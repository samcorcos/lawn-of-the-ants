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
const code = ['work:code', 'agent:ready', 'status:handoff', 'handoff:gemini'];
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
  issue(36, 'lane:art', ...code),
  issue(37, 'lane:art', 'agent:ready', 'status:handoff', 'handoff:gemini'),
  issue(38, 'lane:art', 'agent:ready', 'status:handoff', 'handoff:gemini'),
  {
    ...pr(44, 'Refs #36. Closes #36. Refs #36 and #38.'),
    draft: false,
    labels: [{ name: 'author:gemini' }, { name: 'changes-requested' }],
  },
  {
    ...pr(45, 'Resolves #37. Refs #38.'),
    labels: [{ name: 'author:gemini' }],
  },
  { ...pr(46, 'Fixes #38.'), labels: [{ name: 'author:chatgpt' }] },
  { ...pr(47, 'Closes #38.'), state: 'closed', labels: [{ name: 'author:gemini' }] },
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
    assert.match(await text('#laneState'), /8 open issues/);
    const summaries = page.locator('#lanes summary');
    assert.equal(await summaries.count(), 4);
    assert.match(
      await summaries.filter({ hasText: 'Core' }).innerText(),
      /2 open · 1 claimed by Gemini · 1 waiting for Gemini · 1 ready · 1 for design review/,
    );
    assert.equal(await page.locator('#lanes .issue:visible').count(), 0);
    for (const summary of await summaries.all()) await summary.click();
    assert.equal(await page.locator('#lanes .issue:visible').count(), 9);
    const task = (n) =>
      page
        .locator('#lanes .issue')
        .filter({ hasText: 'Task ' + n })
        .first();
    assert.match(await task(2).innerText(), /Unclaimed · Waiting for Gemini · Ready · Design review/);
    assert.match(await task(3).innerText(), /Claimed by ChatGPT/);
    assert.doesNotMatch(await task(4).innerText(), /Waiting/);
    const art = await summaries.filter({ hasText: 'Art' }).innerText();
    assert.match(art, /1 waiting for Gemini · 1 awaiting Gemini corrections · 1 ready/);
    assert.match(await task(36).innerText(), /Awaiting Gemini corrections.*Gemini PR #44/s);
    assert.doesNotMatch(await task(36).innerText(), /Waiting for Gemini|Unclaimed|Ready/);
    assert.equal(await task(36).locator('a').count(), 2);
    assert.equal(
      await task(36).locator('a').last().getAttribute('href'),
      'https://github.com/' + project + '/pull/44',
    );
    assert.match(await task(37).innerText(), /Gemini Draft #45/);
    assert.doesNotMatch(await task(37).innerText(), /Waiting|Unclaimed|Ready|corrections/);
    assert.match(await task(38).innerText(), /Unclaimed · Waiting for Gemini · Ready/);
    assert.doesNotMatch(await task(38).innerText(), /#44|#47|corrections/);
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
    const queue = page.locator('#geminiQueue');
    assert.match(await queue.innerText(), /0 unclaimed coding tasks ready/);
    assert.match(await queue.innerText(), /Awaiting Gemini corrections #36/);
    result = [
      ...sample,
      issue(48, 'lane:core', 'lane:ai', ...code),
      issue(49, 'lane:net', ...code),
      issue(50, 'lane:ui', ...code),
      issue(51, 'lane:ai', ...code),
      ...code.map((_, i) => issue(52 + i, ...code.filter((_, n) => n !== i))),
      issue(56, ...code, 'claimed:gemini'),
      issue(57, ...code, 'claimed:other'),
      issue(58, ...code, 'needs-design-review'),
      issue(59, ...code, 'needs-review'),
      issue(60, ...code),
      { ...pr(61, 'Closes #60. Refs #48.'), labels: [{ name: 'author:gemini' }] },
      { ...issue(62, ...code), state: 'closed' },
    ];
    await page.reload();
    await queue.waitFor();
    assert.match(await queue.innerText(), /4 unclaimed coding tasks ready/);
    assert.deepEqual(await queue.locator(':scope > a:not(:first-child)').allTextContents(), [
      '#48',
      '#49',
      '#50',
      '#51',
    ]);
    const search = new URL(await queue.locator('a').first().getAttribute('href'));
    assert.equal(search.origin + search.pathname, 'https://github.com/' + project + '/issues');
    const q = search.searchParams.get('q');
    for (const label of code) assert(q.includes('label:"' + label + '"'));
    for (const label of ['claimed:gemini', 'claimed:other', 'needs-design-review'])
      assert(q.includes('-label:"' + label + '"'));
    assert(q.includes('is:issue is:open -linked:pr'));
    for (const width of [320, 390, 780, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert(await queue.evaluate((el) => el.scrollWidth <= el.clientWidth));
    }
    await summaries.filter({ hasText: /^AI/ }).click();
    assert.match(await task(48).innerText(), /Ready to code/);
    result = [issue(1), pr(8, 'Refs #2')];
    await page.reload();
    await page.getByText(/GitHub now · 0 open issues/).waitFor();
    assert.equal(await summaries.count(), 0);
    result = null;
    await page.reload();
    await page.getByText(/Live labels unavailable/).waitFor();
    assert.equal(requests, 4);
    assert.equal(await queue.count(), 0);
    await page.goto(pathToFileURL(file).href);
    assert.equal(requests, 4);
    assert.equal(await queue.count(), 0);
    assert.equal(
      await page.getByRole('link', { name: 'All issues ↗' }).getAttribute('href'),
      'https://github.com/' + project + '/issues',
    );
    assert.equal(
      await page.getByRole('link', { name: 'Dependencies ↗' }).getAttribute('href'),
      'https://github.com/' + project + '/issues/1#issuecomment-7676370238',
    );
    assert.deepEqual(errors, []);
    console.log(
      'PASS issue grouping, overlaps, claims, code queue, returned handoffs, draft links, mobile layouts, collapse, empty and offline',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
