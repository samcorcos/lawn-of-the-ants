// Current issue labels are separate from the historical assessments.
(async () => {
  if (!['https:', 'http:'].includes(location.protocol)) return;
  const status = document.getElementById('laneState');
  const project = 'samcorcos/lawn-of-the-ants';
  const web = 'https://github.com/' + project;
  const familiesById = new Map([
    ['chatgpt', 'ChatGPT'],
    ['gemini', 'Gemini'],
    ['claude', 'Claude'],
  ]);
  const family = (name) => familiesById.get(name) || name;
  function node(tag, text) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    return el;
  }
  function link(path, text) {
    const a = node('a', text);
    a.href = web + path;
    return a;
  }
  try {
    const response = await fetch(
      'https://api.github.com/repos/' + project + '/issues?state=open&per_page=100',
      {
        credentials: 'omit',
        signal: AbortSignal.timeout(6500),
      },
    );
    if (!response.ok) throw Error();
    const data = await response.json();
    const open = data.filter(
      (i) => i.state === 'open' && Number.isSafeInteger(i.number) && i.number > 1,
    );
    // Only use explicit references in draft descriptions, never guesses from similar titles.
    const drafts = new Map();
    for (const pr of open.filter((i) => i.pull_request && i.draft === true)) {
      const refs =
        /\b(?:refs?|closes?|fix(?:es)?|resolves?)\s*:?\s*(#\d+\b(?:(?:,\s*(?:and\s+)?|\s+and\s+)#\d+\b)*)/gi;
      for (const match of (pr.body || '').matchAll(refs)) {
        for (const number of match[1].match(/\d+/g).map(Number)) {
          if (!drafts.has(number)) drafts.set(number, new Set());
          drafts.get(number).add(pr.number);
        }
      }
    }
    const issues = open.filter((i) => !i.pull_request);
    const lanes = new Map();
    for (const issue of issues) {
      const labels = new Set(issue.labels.map((l) => l.name));
      const values = (prefix) =>
        [...labels]
          .filter((s) => s.startsWith(prefix))
          .map((s) => s.slice(prefix.length))
          .filter(Boolean);
      const names = values('lane:');
      const claimed = values('claimed:');
      const waiting = labels.has('status:handoff') ? values('handoff:').filter((f) => !claimed.includes(f)) : [];
      const ready = !claimed.length && labels.has('agent:ready');
      const review = labels.has('needs-design-review');
      const flags = [
        claimed.length ? 'Claimed by ' + claimed.map(family).join(' + ') : 'Unclaimed',
        ...waiting.map((f) => 'Waiting for ' + family(f)),
        ...(ready ? ['Ready'] : []),
        ...(review ? ['Design review'] : []),
      ];
      for (const lane of names.length ? names : ['other']) {
        if (!lanes.has(lane)) lanes.set(lane, []);
        lanes.get(lane).push({ issue, flags, claimed, waiting, ready, review });
      }
    }
    const fragment = document.createDocumentFragment();
    for (const [lane, rows] of [...lanes].sort(([a], [b]) => a.localeCompare(b))) {
      const group = node('details');
      const summary = node('summary');
      const totals = [rows.length + ' open'];
      const count = (test, label) => {
        const n = rows.filter(test).length;
        if (n) totals.push(n + ' ' + label);
      };
      const families = new Set(rows.flatMap((r) => r.claimed));
      for (const name of families) count((r) => r.claimed.includes(name), 'claimed by ' + family(name));
      count((r) => r.waiting.includes('gemini'), 'waiting for Gemini');
      count((r) => r.ready, 'ready');
      count((r) => r.review, 'for design review');
      summary.append(
        node('strong', lane.length === 2 ? lane.toUpperCase() : lane[0].toUpperCase() + lane.slice(1)),
        node('span', totals.join(' · ')),
      );
      group.append(summary);
      for (const { issue, flags } of rows) {
        const row = node('div');
        row.className = 'issue';
        const info = node('span', flags.join(' · '));
        for (const pr of drafts.get(issue.number) || [])
          info.append(link('/pull/' + pr, 'Draft #' + pr));
        row.append(link('/issues/' + issue.number, '#' + issue.number + ' ' + issue.title), info);
        group.append(row);
      }
      fragment.append(group);
    }
    document.getElementById('laneGroups').replaceChildren(fragment);
    status.textContent = [
      'GitHub now · ' + issues.length + (issues.length === 1 ? ' open issue.' : ' open issues.'),
      data.length >= 100 ? 'Only the latest 100 issues and pull requests were checked.' : '',
      issues.length ? 'Lanes and labels can overlap. Claims show assignments only.' : '',
    ]
      .filter(Boolean)
      .join(' ');
  } catch {
    status.textContent = 'Live labels unavailable. Open GitHub to check claims.';
  }
})();
