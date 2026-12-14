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
    // Refs can link a contextual draft. Only a closing statement and a
    // matching author label show a family has picked up a handoff.
    const related = new Map();
    const snapshot = Date.now();
    const cutoff = snapshot - 6 * 3600000;
    const lastUpdate = new Map();
    for (const pr of open.filter((i) => i.pull_request)) {
      const labels = pr.labels.map((l) => l.name);
      const authors = labels.filter((s) => s.startsWith('author:')).map((s) => s.slice(7));
      const corrections = labels.includes('changes-requested');
      const refs =
        /\b(refs?|close[sd]?|fix(?:es|ed)?|resolve[sd]?)\s*:?\s*(#\d+\b(?:(?:,\s*(?:and\s+)?|\s+and\s+)#\d+\b)*)/gi;
      for (const match of (pr.body || '').matchAll(refs)) {
        const closes = !/^ref/i.test(match[1]);
        for (const number of match[2].match(/\d+/g).map(Number)) {
          // Count even contextual mentions conservatively. Unknown dates
          // propagate as NaN and prevent a warning for the affected issue.
          lastUpdate.set(number, Math.max(lastUpdate.get(number) ?? 0, Date.parse(pr.updated_at)));
          if (!closes && !pr.draft) continue;
          if (!related.has(number)) related.set(number, new Map());
          const links = related.get(number);
          if (closes || !links.has(pr.number))
            links.set(pr.number, { pr, closes, authors, corrections });
        }
      }
    }
    const issues = open.filter((i) => !i.pull_request);
    const lanes = new Map();
    const codeQueue = [];
    const returned = [];
    const codeLabels = ['work:code', 'agent:ready', 'status:handoff', 'handoff:gemini'];
    const exclusions = ['needs-design-review', 'needs-review', 'changes-requested'];
    const claimLabels = new Set(Array.from(familiesById.keys(), (name) => 'claimed:' + name));
    for (const issue of issues) {
      const labels = new Set(issue.labels.map((l) => l.name));
      const values = (prefix) =>
        [...labels]
          .filter((s) => s.startsWith(prefix))
          .map((s) => s.slice(prefix.length))
          .filter(Boolean);
      const names = values('lane:');
      const claimed = values('claimed:');
      const links = [...(related.get(issue.number)?.values() || [])];
      const handoffs = labels.has('status:handoff') ? values('handoff:') : [];
      const delivered = (f) => links.filter((l) => l.closes && l.authors.includes(f));
      const corrections = handoffs.filter((f) => delivered(f).some((l) => l.corrections));
      const waiting = handoffs.filter((f) => !claimed.includes(f) && !delivered(f).length);
      const submitted = handoffs.some((f) => delivered(f).length);
      const ready = !claimed.length && !submitted && labels.has('agent:ready');
      const review = labels.has('needs-design-review');
      if (corrections.includes('gemini')) returned.push(issue.number);
      for (const name of claimed) claimLabels.add('claimed:' + name);
      const codeReady =
        ready &&
        codeLabels.every((label) => labels.has(label)) &&
        !exclusions.some((label) => labels.has(label)) &&
        !links.some((l) => l.closes);
      if (codeReady) codeQueue.push(issue.number);
      // Update timestamps only suggest a manual check. They cannot establish
      // inactivity or release an assignment, and pagination may omit a PR.
      const check = claimed.length > 0 && data.length < 100 &&
        Math.max(Date.parse(issue.updated_at), lastUpdate.get(issue.number) ?? 0) <= cutoff;
      const flags = [
        ...(claimed.length
          ? ['Claimed by ' + claimed.map(family).join(' + ')]
          : submitted
            ? []
            : ['Unclaimed']),
        ...(check ? ['Check claim (6h+ since visible updates)'] : []),
        ...corrections.map((f) => 'Awaiting ' + family(f) + ' corrections'),
        ...waiting.map((f) => 'Waiting for ' + family(f)),
        ...(ready ? [codeReady ? 'Ready to code' : 'Ready'] : []),
        ...(review ? ['Design review'] : []),
      ];
      for (const lane of names.length ? names : ['other']) {
        if (!lanes.has(lane)) lanes.set(lane, []);
        lanes.get(lane).push({ issue, flags, claimed, check, waiting, corrections, ready, review, links });
      }
    }
    const fragment = document.createDocumentFragment();
    // Count each issue once, even if it appears in more than one lane.
    const queue = node('div');
    queue.id = 'geminiQueue';
    const query = [
      'is:issue is:open -linked:pr',
      ...codeLabels.map((name) => 'label:"' + name + '"'),
      ...[...exclusions, ...claimLabels].map((name) => '-label:"' + name + '"'),
    ].join(' ');
    const list = link(
      '/issues?q=' + encodeURIComponent(query),
      'Gemini · ' +
        codeQueue.length +
        ' unclaimed coding ' +
        (codeQueue.length === 1 ? 'task' : 'tasks') +
        ' ready ↗',
    );
    queue.append(list);
    for (const number of codeQueue.sort((a, b) => a - b)) {
      queue.append(link('/issues/' + number, '#' + number));
    }
    if (returned.length) {
      const fixes = node('span', 'Awaiting Gemini corrections');
      for (const number of returned) fixes.append(' ', link('/issues/' + number, '#' + number));
      queue.append(fixes);
    }
    fragment.append(queue);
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
      const checks = rows.filter((r) => r.check).length;
      if (checks) totals.push(checks + (checks === 1 ? ' claim' : ' claims') + ' to check');
      count((r) => r.waiting.includes('gemini'), 'waiting for Gemini');
      count((r) => r.corrections.includes('gemini'), 'awaiting Gemini corrections');
      count((r) => r.ready, 'ready');
      count((r) => r.review, 'for design review');
      summary.append(
        node('strong', lane.length === 2 ? lane.toUpperCase() : lane[0].toUpperCase() + lane.slice(1)),
        node('span', totals.join(' · ')),
      );
      group.append(summary);
      for (const { issue, flags, links } of rows) {
        const row = node('div');
        row.className = 'issue';
        const info = node('span', flags.join(' · '));
        for (const { pr, closes, authors } of links) {
          const owner = closes && authors.length ? authors.map(family).join(' + ') + ' ' : '';
          info.append(
            ' ',
            link('/pull/' + pr.number, owner + (pr.draft ? 'Draft #' : 'PR #') + pr.number),
          );
        }
        row.append(link('/issues/' + issue.number, '#' + issue.number + ' ' + issue.title), info);
        group.append(row);
      }
      fragment.append(group);
    }
    document.getElementById('laneGroups').replaceChildren(fragment);
    status.textContent = [
      'GitHub snapshot ' + utc(snapshot / 1000) + ' · ' + issues.length +
        (issues.length === 1 ? ' open issue.' : ' open issues.'),
      data.length >= 100 ? 'Only the latest 100 issues and pull requests were checked.' : '',
      issues.length ? 'Lanes and labels can overlap. Claims show assignments only.' : '',
      [...lanes.values()].some((rows) => rows.some((r) => r.check))
        ? 'After 6h without visible issue or PR updates, check runs, commits and comments before reassigning.'
        : '',
    ]
      .filter(Boolean)
      .join(' ');
  } catch {
    status.textContent = 'Live labels unavailable. Open GitHub to check claims.';
  }
})();
