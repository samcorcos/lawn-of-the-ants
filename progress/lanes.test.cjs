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
const api = 'https://api.github.com/repos/' + project;
const commitsURL = api + '/commits?sha=master&per_page=100';
const pullsURL = api + '/pulls?state=open&per_page=100';
const ledgerURL = 'https://raw.githubusercontent.com/' + project + '/master/progress/history.json';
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
    await page.clock.setFixedTime(new Date('2031-07-09T18:00:00Z'));
    page.on('pageerror', (e) => errors.push(e.message));
    let requests = 0,
      result = sample,
      pulls,
      commits,
      ledger;
    const calls = [];
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url === pageURL)
        return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(file) });
      if (url.startsWith('file:')) return route.continue();
      if (url.startsWith(api)) calls.push(url);
      if (url === commitsURL && commits) return route.fulfill({ json: commits });
      if (url === pullsURL && pulls) return route.fulfill({ json: pulls });
      if (url === ledgerURL && ledger) return route.fulfill({ json: ledger });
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
    // Aging an assignment does not make its issue available to another agent.
    const old = '2031-07-09T12:00:00Z';
    const fresh = '2031-07-09T12:00:01Z';
    const claim = (n) => ({ ...issue(n, ...code, 'claimed:gemini'), updated_at: old });
    result = [
      claim(101),
      claim(102),
      { ...pr(202, 'Closes #102.'), updated_at: old },
      claim(103),
      { ...pr(203, 'Refs #103.'), draft: false, updated_at: fresh },
      claim(104),
      pr(204, 'Closes #104.'),
      { ...claim(105), updated_at: fresh },
      { ...claim(106), updated_at: 'invalid' },
      { ...issue(107, ...code), updated_at: old },
    ];
    await page.reload();
    await summaries.first().click();
    assert.match(await text('#laneState'), /GitHub snapshot .*18:00 UTC/);
    assert.match(await summaries.first().innerText(), /6 claimed by Gemini · 2 claims to check/);
    for (const n of [101, 102]) {
      assert.match(await task(n).innerText(), /Claimed by Gemini · Check claim.*6h/);
      assert.doesNotMatch(await task(n).innerText(), /Unclaimed|Ready|Waiting/);
    }
    for (const n of [103, 104, 105, 106, 107]) assert.doesNotMatch(await task(n).innerText(), /Check claim/);
    assert.deepEqual(await queue.locator(':scope > a:not(:first-child)').allTextContents(), ['#107']);
    // Truncated lists may hide recent activity on another linked PR.
    result = [claim(101), ...Array.from({ length: 99 }, (_, i) => issue(i + 2))];
    await page.reload();
    await summaries.first().click();
    assert.doesNotMatch(await task(101).innerText(), /Check claim/);
    result = [issue(1), pr(8, 'Refs #2')];
    await page.reload();
    await page.getByText(/GitHub snapshot .* · 0 open issues/).waitFor();
    assert.equal(await summaries.count(), 0);
    result = null;
    await page.reload();
    await page.getByText(/Live labels unavailable/).waitFor();
    assert.equal(requests, 6);
    assert.equal(await queue.count(), 0);
    await page.goto(pathToFileURL(file).href);
    assert.equal(requests, 6);
    assert.equal(await queue.count(), 0);
    assert.equal(
      await page.getByRole('link', { name: 'All issues ↗' }).getAttribute('href'),
      'https://github.com/' + project + '/issues',
    );
    assert.equal(
      await page.getByRole('link', { name: 'Dependencies ↗' }).getAttribute('href'),
      'https://github.com/' + project + '/issues/1#issuecomment-7676370238',
    );
    // File loads use only historical evidence. The summary stays independent
    // of playback even with issue labels offline and a newer online ledger.
    const summary = page.locator('#revisions');
    assert.match(await summary.innerText(), /Recorded master commit.*Last recorded draft.*Live counts unavailable/s);
    const embedded = await page.locator('#data').evaluate((el) => JSON.parse(el.textContent));
    const older = embedded.findLast((f) => f.pr);
    const latest = { pr: 1234, sha: 'b'.repeat(40), title: 'New evidence', time: older.time + 900 };
    const master = 'c'.repeat(40);
    const date = '2031-07-09T12:35:12Z';
    ledger = [...embedded, latest];
    commits = [{ sha: master, commit: { committer: { date }, message: 'Master tip' } }];
    const head = (f, draft) => ({
      state: 'open', number: f.pr, title: f.title, draft, head: { sha: f.sha },
      updated_at: '2099-01-01T00:00:00Z',
    });
    pulls = [head(older, true), head(latest, false)];
    const load = async (pattern) => {
      calls.length = 0;
      await page.goto(pageURL);
      await page.getByText(pattern).first().waitFor();
      assert.deepEqual(calls.sort(), [endpoint, commitsURL, pullsURL].sort(), 'Unexpected GitHub API requests');
    };
    await load(/Newest open PR head/);
    await page.getByText(/GitHub snapshot .*18:00 UTC · Open pull requests/).waitFor();
    const live = await summary.innerText();
    assert.match(live, /Last master commit.*2031-07-09 12:35 UTC.*Ready #1234.*1 draft · 1 ready for review/s);
    assert.doesNotMatch(live, /2099/);
    const links = await summary.locator('a').evaluateAll((items) => items.map((el) => el.href));
    assert.deepEqual(links, ['/commit/' + master, '/pull/1234', '/commit/' + latest.sha]
      .map((path) => 'https://github.com/' + project + path));
    assert.equal(await summary.locator('time').last().getAttribute('datetime'), new Date(latest.time * 1000).toISOString());
    await page.locator('#previous').click();
    assert.equal(await summary.innerText(), live);

    // A force-pushed PR with the same number must not reuse the old date.
    pulls[1].head.sha = 'd'.repeat(40);
    await load(/1\/2 heads dated/);
    assert.match(await summary.innerText(), /Newest dated PR head.*Draft #/s);
    assert.doesNotMatch(await summary.innerText(), /Newest open PR head|2099/);
    pulls = [pulls[1]];
    await load(/0\/1 heads dated/);
    assert.match(await summary.innerText(), /Last recorded draft/);
    assert.doesNotMatch(await summary.innerText(), /Ready #1234|2099/);
    pulls = Array.from({ length: 100 }, (_, i) => head({ ...older, pr: i + 2 }, true));
    commits = null;
    await load(/First 100 open PRs/);
    assert.match(await summary.innerText(), /Recorded master commit.*100 draft · 0 ready for review/s);
    assert.doesNotMatch(await summary.innerText(), /Newest open PR head/);
    pulls = [];
    await load(/^No open PRs$/);
    assert.match(await summary.innerText(), /0 draft · 0 ready for review/);
    pulls = null;
    commits = [{ sha: master, commit: { committer: { date }, message: 'Master tip' } }];
    await load(/Last master commit/);
    assert.match(await summary.innerText(), /Last recorded draft.*Live counts unavailable/s);
    assert.deepEqual(errors, []);
    console.log(
      'PASS issue grouping, claims, handoffs, master and PR dates, coverage, mobile layouts, empty and offline',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
