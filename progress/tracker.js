'use strict';
const $ = (id) => document.getElementById(id);
const repo = 'samcorcos/lawn-of-the-ants',
  github = 'https://github.com/' + repo,
  api = 'https://api.github.com/repos/' + repo;
const rows = {
  phases: [
    [
      'route',
      'First interactive route',
      'Simulate two trails',
      'Replay a sequence of orders',
      'Compare detour strategies',
      'Direct and follow a worker',
      'New players can explain and reverse the decision',
    ],
    [
      'scale',
      'Scale proof',
      'Set a visual target for the flowerpot',
      'Track a worker in the 2D prototype',
      'Traverse macro, tactical and atlas views in one world',
      'Meet the live frame budget',
      'Four of five new players find their worker unaided',
    ],
    [
      'rival',
      'Two colonies',
      'Compete for finite food',
      'Give each side its own view',
      'Check local replay and reconnect',
      'Show a counter to each opening',
      'Test an experienced human rush',
    ],
    [
      'invest',
      'Investment',
      'Carry a named journal between races',
      'Risk provisions to found a daughter nest',
      'Keep the original nest alive',
      'Prototype both starter mission trees',
      'Test comebacks on mirrored terrain',
    ],
    [
      'inherit',
      'Inheritance',
      'Transmit one founder trait',
      'Track a three-site family',
      'Observe a sustained split',
      'Succeed with either branch',
      'Players can distinguish drift and selection',
    ],
    [
      'campaign',
      'Campaign & multiplayer',
      'Connect grass and backyard missions',
      'Connect all seven environments',
      'Support networked opponents',
      'Pass accessibility checks',
      'Complete independent human playtests',
    ],
  ],
  stages: [
    [
      'grass',
      'A patch of grass',
      'Gather food under pressure',
      'Feed the first brood',
      'Race a rival across three missions',
      'Prove different openings on a second layout',
      'Validate uncoached play and independently review the stage',
    ],
    [
      'yard',
      'The backyard',
      'Explore under limited visibility',
      'Discover and remember resources',
      'Contest supplies with the reds',
      'Establish a daughter nest',
      'Validate sustained territorial play and independently review the stage',
    ],
    [
      'garden',
      'The garden',
      'Discover a renewable source',
      'Test tending aphids against clover',
      'Specialize the workforce',
      'Adapt to a habitat change',
      'Validate counterplay and independently review the stage',
    ],
    [
      'house',
      'The house',
      'Find an indoor source',
      'Expose the cost of detection',
      'Choose dispersed or busy routes',
      'Recover from a disrupted trail',
      'Validate player understanding and independently review the stage',
    ],
    [
      'neighborhood',
      'The neighborhood',
      'Connect several nests',
      'Move a colony',
      'Delegate local work',
      'Defend two fronts',
      'Validate player agency and independently review the stage',
    ],
    [
      'ecosystem',
      'The ecosystem',
      'Track founder variation',
      'Model selection and drift separately',
      'Observe recognition after contact',
      'Choose a divergent branch',
      'Validate the biology and independently review the stage',
    ],
    [
      'region',
      'Regional expansion',
      'Cross habitats',
      'Persist through seasons',
      'Retain lineage history',
      'Win through distinct species objectives',
      'Validate both starter paths and independently review the stage',
    ],
  ],
  art: [
    [
      'concept',
      'Concept studies',
      'Flowerpot at worker scale',
      'Flowerpot at tactical scale',
      'Grass clearing at worker scale',
      'Grass clearing at tactical scale',
      'Planter at worker scale',
      'Planter at tactical scale',
    ],
    [
      'worker',
      'Worker art',
      'Measured references',
      'Anatomy review',
      'Approved mesh',
      'Rig and gait',
      'Materials under moving light',
    ],
    ['artpass', 'Visual review', 'Silhouette', 'Foot contact', 'Material scale', 'Lighting'],
  ],
  graphics: [
    [
      'fixtures',
      'Live 3D captures',
      'Rim · 1 worker',
      'Fork · 32 workers',
      'Lawn · 512 visible workers',
    ],
    ['motion', 'In motion', 'Temporal stability', 'Selection readability', 'Input response'],
    [
      'budget',
      'Performance',
      'Warmed 1080p p95 ≤ 16.7 ms',
      'Four of five players recover the worker from the atlas',
    ],
  ],
  game: [
    [
      'ai',
      'Rival AI',
      'Compete on grass',
      'Scout with limited information',
      'Measure sensitivity to order timing',
      'Counter held-out human tactics',
      'Hold up against experienced players',
    ],
    [
      'automation',
      'Automation',
      'Fall back from empty trails',
      'Keep working while scouting',
      'Measure the benefit of slower play with fallback',
      'Simulate adjustable crew targets',
      'Verify the attention saved with players',
    ],
    [
      'save',
      'Persistence',
      'Restore backyard orders',
      'Restore grass orders',
      'Resume through a mission journal',
      'Recover damaged and stale saves',
      'Retain connected nests and families',
    ],
    [
      'species',
      'Species victories',
      'Black garden ant mission tree',
      'European red ant mission tree',
      'Alternate paths for both',
      'Fair expansion matchups',
    ],
  ],
  tests: [
    [
      'deterministic',
      'Simulation',
      'Deterministic Rust benchmark',
      'Compare single and multiple threads',
      'Run automated correctness checks',
      'Compare replay events',
      'Unify all stages in one world',
    ],
    [
      'net',
      'Multiplayer',
      'Isolate local seats',
      'Reject invalid or stale orders',
      'Test local reconnects',
      'Run remote sessions under delay',
      'Verify simultaneous victories',
    ],
    [
      'controls',
      'Controls & access',
      'Pointer orders',
      'Keyboard shortcuts',
      'Scout and map controls',
      'Keyboard parity and focus',
      'Test scaling and reduced motion',
    ],
    [
      'audio',
      'Sound & film',
      'Patio sound cues',
      'Race sound cues',
      'Independent audio controls',
      'Mix in gameplay',
      'Skippable cinematics',
    ],
  ],
};
const make = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
const commit = (sha) => github + '/commit/' + sha;
const utc = (time) => new Date(time * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const pad = (n) => String(n).padStart(2, '0');
const concepts = {
  concept1: 'flowerpot/flowerpot-macro-worker',
  concept2: 'flowerpot/flowerpot-tactical-rts',
  concept3: 'grass/grass-macro-contest',
  concept4: 'grass/grass-tactical-rts',
  concept5: 'planters/planters-macro-scene',
  concept6: 'planters/planters-tactical-rts',
};
const ids = new Set();
const elements = [];
for (const [group, list] of Object.entries(rows)) {
  list.forEach(([key, label, ...checks], n) => {
    const panel = make('details', null, 'row'),
      summary = make('summary'),
      bar = make('span', null, 'bar'),
      count = make('span', null, 'count'),
      ul = make('ul');
    bar.setAttribute('aria-hidden', 'true');
    summary.append(make('span', pad(n + 1), 'num'), make('span', label), bar, count);
    panel.append(summary, ul);
    $(group).append(panel);
    const cells = checks.map((check, i) => {
      const id = key + (i + 1);
      ids.add(id);
      const box = make('i'),
        mark = make('i'),
        li = make('li'),
        source = make('a');
      bar.append(box);
      li.append(mark, make('span', check), source);
      ul.append(li);
      return { id, box, mark, source };
    });
    elements.push({ cells, count, group, label, summary });
  });
}
function compile(input) {
  const states = new Map(),
    seen = new Set();
  // Count each commit and each distinct PR in (frame time − 2h, frame time].
  // Advance by ledger order, so a later frame in the same second stays hidden.
  const active = new Map();
  let start = 0,
    onMaster = 0,
    master,
    draft,
    games = 0,
    missions = 0,
    art = 'Waiting for the first paired concept studies.',
    graphics =
      'Live quality unassessed. Measure motion, selection and response during a 12-second zoom. Target p95 ≤ 16.7 ms at 1080p.';
  return input.map((frame, i) => {
    if (
      !/^[0-9a-f]{40}$/.test(frame.sha) ||
      seen.has(frame.sha) ||
      !Number.isSafeInteger(frame.time) ||
      !Number.isSafeInteger(frame.pr) ||
      typeof frame.title !== 'string'
    )
      throw Error('Invalid evidence');
    seen.add(frame.sha);
    for (const key of frame.remove || []) {
      if (!ids.has(key)) throw Error('Unknown check ' + key);
      states.delete(key);
    }
    for (const key of frame.add || []) {
      if (!ids.has(key)) throw Error('Unknown check ' + key);
      states.set(key, frame);
    }
    games += frame.games || 0;
    missions += frame.missions || 0;
    if (!Number.isSafeInteger(games) || !Number.isSafeInteger(missions)) throw Error('Invalid totals');
    art = frame.art || art;
    graphics = frame.graphics || graphics;
    // Capture the prefix before filtering. Several commits can have the same timestamp.
    if (frame.pr) draft = frame;
    else master = frame;
    if (frame.pr) active.set(frame.pr, (active.get(frame.pr) || 0) + 1);
    else onMaster++;
    while (input[start].time <= frame.time - 7200) {
      const pr = input[start++].pr;
      if (!pr) onMaster--;
      else if (active.get(pr) === 1) active.delete(pr);
      else active.set(pr, active.get(pr) - 1);
    }
    const activity = { onMaster, onPr: i + 1 - start - onMaster, prs: active.size };
    return { ...frame, games, missions, art, graphics, master, draft, activity, states: new Map(states) };
  });
}
const embedded = JSON.parse($('data').textContent);
let allFrames = compile(embedded),
  frames = allFrames,
  cursor = 0,
  timer = null,
  interacted = false;
const params = new URL(location.href).searchParams;
const startAt = params.get('at');
const filter = $('filter');
if (['changes', 'visual'].includes(params.get('show'))) filter.value = params.get('show');
const visualIds = new Set(
  elements.filter((e) => ['art', 'graphics'].includes(e.group)).flatMap((e) => e.cells.map((c) => c.id)),
);
function include(f, i) {
  if (!i || filter.value === 'all') return true;
  const prev = allFrames[i - 1];
  if (prev.art !== f.art || prev.graphics !== f.graphics) return true;
  if (filter.value === 'changes' && (prev.games !== f.games || prev.missions !== f.missions))
    return true;
  const tracked = filter.value === 'visual' ? visualIds : ids;
  for (const key of tracked) {
    if (prev.states.get(key)?.pr !== f.states.get(key)?.pr) return true;
  }
  return false;
}
// Keep the complete ledger for seeking. The ruler alone uses pixel-sized buckets.
function ticks() {
  const count = Math.min(frames.length, Math.max(1, Math.floor($('ticks').clientWidth / 5)));
  const marks = [];
  for (let i = 0; i < count; i++) {
    const start = Math.floor((i * frames.length) / count);
    const end = Math.floor(((i + 1) * frames.length) / count);
    const t = make('b');
    t.dataset.start = start;
    const files = frames.slice(start, end).reduce((n, f) => Math.max(n, f.files || 0), 0);
    t.style.height = Math.min(32, 7 + Math.sqrt(files) * 4) + 'px';
    t.classList.toggle('hot', start <= cursor);
    marks.push(t);
  }
  $('ticks').replaceChildren(...marks);
}
new ResizeObserver(ticks).observe($('ticks'));
function metric(name, total, denominator) {
  const tile = make('div', null, 'metric'),
    value = make('strong', total.toLocaleString('en-US'));
  if (denominator) value.append(make('em', ' / ' + denominator));
  tile.append(value, make('span', name, 'label'));
  return tile;
}
function recordedAt(link, label, entry, frame) {
  if (!entry) {
    link.textContent = label + ' —';
    link.removeAttribute('href');
    link.removeAttribute('title');
    return;
  }
  const day = (time) => Math.floor(time / 86400);
  const stamp = utc(entry.time);
  link.textContent = label + ' ' + stamp.slice(day(entry.time) === day(frame.time) ? 11 : 0, 16);
  link.href = commit(entry.sha);
  link.title = stamp + ' · ' + entry.sha.slice(0, 7) + ' · ' + entry.title;
}
function render(n, write = true) {
  cursor = Math.max(0, Math.min(frames.length - 1, n));
  const f = frames[cursor],
    s = f.states;
  $('scrub').value = cursor;
  $('play').disabled = frames.length < 2;
  $('previous').disabled = cursor === 0;
  $('next').disabled = $('latest').disabled = cursor === frames.length - 1;
  $('revision').textContent = f.sha.slice(0, 7);
  $('revision').href = commit(f.sha);
  $('message').textContent = $('message').title = f.title;
  $('revision').title = f.files == null ? 'Unassessed commit' : f.files + ' changed files';
  $('channel').textContent = f.pr ? 'Draft #' + f.pr : 'Master';
  $('when').textContent = utc(f.time);
  const { onMaster, onPr, prs } = f.activity;
  $('throughput').textContent =
    onMaster + ' on master · ' + onPr + ' on ' + prs + (prs === 1 ? ' PR' : ' PRs');
  recordedAt($('masterAt'), 'Master', f.master, f);
  recordedAt($('prAt'), f.draft ? 'PR #' + f.draft.pr : 'PR', f.draft, f);
  $('counter').textContent = pad(cursor + 1) + ' / ' + pad(frames.length);
  $('scrub').setAttribute('aria-valuetext', $('counter').textContent + ' · ' + f.title);
  [...$('ticks').children].forEach((tick) =>
    tick.classList.toggle('hot', Number(tick.dataset.start) <= cursor),
  );
  let phase = 0,
    stages = 0;
  for (const { cells, group, label, summary, count } of elements) {
    let complete = 0,
      drafts = 0;
    for (const { id, box, mark, source } of cells) {
      const event = s.get(id);
      const style = event ? (event.pr ? 'draft' : 'solid') : '';
      box.className = mark.className = style;
      mark.setAttribute('aria-label', !event ? 'Open' : event.pr ? 'Draft' : 'On master');
      mark.setAttribute('role', 'img');
      source.hidden = !event;
      if (event) {
        complete++;
        if (event.pr) drafts++;
        source.href = commit(event.sha);
        source.textContent = event.sha.slice(0, 7) + ' ↗';
        source.title = event.title;
        if (concepts[id]) {
          source.href = github + '/blob/' + event.sha + '/assets/references/' + concepts[id] + '.jpg';
          source.textContent = 'View art ↗';
        }
      } else {
        source.removeAttribute('href');
        source.textContent = '';
      }
    }
    const fraction = complete + '/' + cells.length;
    count.textContent = ['phases', 'stages'].includes(group)
      ? Math.round((100 * complete) / cells.length) + '%'
      : fraction;
    summary.setAttribute('aria-label', label + ' · ' + fraction + ' checks, ' + drafts + ' in draft');
    if (group === 'phases') phase += complete;
    if (group === 'stages' && complete > 0) stages++;
  }
  $('metrics').replaceChildren(
    metric('Roadmap checks', phase, 30),
    metric('Stages prototyped', stages, 7),
    metric('Playable missions', f.missions),
    metric('Scripted trials', f.games),
  );
  $('artNote').textContent = f.art;
  $('liveNote').textContent = f.graphics;
  const link = new URL(location.href);
  if (filter.value === 'all') link.searchParams.delete('show');
  else link.searchParams.set('show', filter.value);
  link.searchParams.set('at', f.sha.slice(0, 7));
  $('permalink').href = link.href;
  if (write && location.protocol !== 'file:') {
    if (cursor === frames.length - 1) link.searchParams.delete('at');
    history.replaceState(null, '', link.href);
  }
}
function setup(at, write = false) {
  frames = allFrames.filter(include);
  $('scrub').max = frames.length - 1;
  ticks();
  const selected = at && allFrames.find((f) => f.sha.startsWith(at));
  // The preceding assessment was still in effect on an unassessed commit.
  const index = selected ? frames.findLastIndex((f) => f.time <= selected.time) : frames.length - 1;
  render(selected && frames.includes(selected) ? frames.indexOf(selected) : index, write);
}
filter.onchange = () => {
  interacted = true;
  stop();
  setup(cursor === frames.length - 1 ? null : frames[cursor].sha, true);
};
function stop() {
  clearInterval(timer);
  timer = null;
  $('play').textContent = '▶ Play';
  $('play').setAttribute('aria-label', 'Play history');
}
function seek(n) {
  interacted = true;
  stop();
  render(n);
}
$('scrub').oninput = (e) => seek(Number(e.target.value));
$('previous').onclick = () => seek(cursor - 1);
$('next').onclick = $('latest').onclick = (e) =>
  seek(e.currentTarget.id === 'next' ? cursor + 1 : frames.length - 1);
$('play').onclick = () => {
  interacted = true;
  if (timer) {
    stop();
    return;
  }
  if (cursor === frames.length - 1) render(0);
  $('play').textContent = 'Ⅱ Pause';
  $('play').setAttribute('aria-label', 'Pause history');
  timer = setInterval(() => {
    render(cursor + 1);
    if (cursor === frames.length - 1) stop();
  }, 1050);
};
setup(startAt);
function tickets(list, caption) {
  $('feed').replaceChildren();
  for (const [number, title, status] of list) {
    const row = make('a', null, 'ticket');
    row.href = github + '/pull/' + number;
    row.append(make('span', '#' + number), make('span', title), make('b', status));
    $('feed').append(row);
  }
  $('sync').textContent = caption;
}
const snapshot = new Map();
for (const f of allFrames) if (f.pr) snapshot.set(f.pr, [f.pr, f.title, 'Draft']);
tickets(
  [...snapshot.values()].reverse(),
  'Recorded drafts at the last checkpoint. Live GitHub data unavailable.',
);
// GitHub's PR list has head SHAs but no commit timestamps. Only exact SHA
// matches in the ledger or recent commits can be dated without polling each PR.
// Never use PR creation, update or branch push times as commit dates.
function revisions(master, pulls) {
  const bySha = new Map(allFrames.map((f) => [f.sha, f]));
  const recorded = (draft) => allFrames.findLast((f) => !!f.pr === draft);
  function cell(label, frame, pr, state) {
    const box = make('div');
    box.append(make('strong', label));
    if (pr) {
      const link = make('a', state + ' #' + pr);
      link.href = github + '/pull/' + pr;
      box.append(' · ', link);
    }
    if (frame) {
      const link = make('a', frame.sha.slice(0, 7));
      link.href = commit(frame.sha);
      const time = make('time', utc(frame.time));
      time.dateTime = new Date(frame.time * 1000).toISOString();
      box.append(make('br'), link, ' ', time);
    }
    return box;
  }
  const tip = bySha.get(master);
  const main = cell(tip ? 'Last master commit' : 'Recorded master commit', tip || recorded(false));
  const heads = (pulls || []).filter((p) => bySha.has(p.head?.sha));
  heads.sort((a, b) => bySha.get(b.head.sha).time - bySha.get(a.head.sha).time);
  const newest = heads[0];
  const limited = pulls?.length === 100;
  const partial = pulls && heads.length < pulls.length;
  const draft = recorded(true);
  const head = newest
    ? cell(
        limited || partial ? 'Newest dated PR head' : 'Newest open PR head',
        bySha.get(newest.head.sha),
        newest.number,
        newest.draft ? 'Draft' : 'Ready',
      )
    : pulls?.length === 0
      ? cell('No open PRs')
      : cell('Last recorded draft', draft, draft?.pr, 'PR');
  const counts = cell(limited ? 'First 100 open PRs' : 'Open PRs');
  if (partial) counts.append(' · ' + heads.length + '/' + pulls.length + ' heads dated');
  const drafts = pulls?.filter((p) => p.draft).length;
  counts.append(
    make('br'),
    pulls ? drafts + ' draft · ' + (pulls.length - drafts) + ' ready for review' : 'Live counts unavailable',
  );
  $('revisions').replaceChildren(main, head, counts);
}
revisions();
async function refresh() {
  const request = async (path) => {
    const response = await fetch(api + path, { credentials: 'omit', signal: AbortSignal.timeout(6500) });
    if (!response.ok) throw Error('GitHub unavailable');
    return response.json();
  };
  const [pulls, commits] = await Promise.allSettled([
    request('/pulls?state=open&per_page=100'),
    request('/commits?sha=master&per_page=100'),
  ]);
  const readAt = utc(Date.now() / 1000);
  const validCommit = (c) =>
    /^[0-9a-f]{40}$/.test(c?.sha) &&
    Number.isFinite(Date.parse(c.commit?.committer?.date)) &&
    typeof c.commit?.message === 'string';
  const validPull = (p) =>
    Number.isSafeInteger(p?.number) && p.number > 0 && typeof p.draft === 'boolean';
  const recent = Array.isArray(commits.value) && commits.value.every(validCommit) ? commits.value : [];
  const open = Array.isArray(pulls.value) && pulls.value.every(validPull)
    ? pulls.value.filter((p) => p.state !== 'closed')
    : null;
  const base = embedded.filter((f) => !f.pr).at(-1);
  // A newer master may carry new assessments. Only parse data from the
  // public repository, never load scripts from branches or PRs.
  let historyData;
  if (recent[0]?.sha !== base.sha) {
    historyData = await fetch(
      'https://raw.githubusercontent.com/' + repo + '/master/progress/history.json',
      {
        credentials: 'omit',
        signal: AbortSignal.timeout(6500),
      },
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  let ledger = embedded;
  if (Array.isArray(historyData) && historyData.length >= embedded.length) {
    try {
      const recorded = compile(historyData);
      if (embedded.every((item) => recorded.some((f) => f.sha === item.sha))) ledger = historyData;
    } catch {
      /* An incompatible future schema leaves the published copy usable. */
    }
  }
  const assessments = new Set(ledger.map((f) => f.sha));
  const extra = recent
    .slice()
    .reverse()
    .filter((c) => !assessments.has(c.sha))
    .map((c) => ({
      sha: c.sha,
      time: Math.floor(Date.parse(c.commit.committer.date) / 1000),
      title: c.commit.message.split('\n')[0].slice(0, 140),
      pr: 0,
    }));
  if (extra.length || ledger !== embedded) {
    const selected = interacted ? frames[cursor].sha : startAt;
    const merged = [...ledger, ...extra].sort((a, b) => a.time - b.time);
    allFrames = compile(merged);
    setup(selected);
  }

  revisions(recent[0]?.sha, open);
  if (open) {
    const list = open.map((p) => [p.number, p.title, p.draft ? 'Draft' : 'Open']);
    let note = 'GitHub snapshot ' + readAt +
      (list.length ? ' · Open pull requests, newest first.' : ' · No open pull requests.');
    if (recent.length) {
      const head = commits.value[0];
      note += ' Master at ' + head.sha.slice(0, 7) + '.';
      if (!assessments.has(head.sha)) note += ' New master activity awaits assessment.';
    }
    tickets(list, note);
  }
}
if (location.protocol === 'https:' || location.protocol === 'http:') refresh().catch(() => {});
