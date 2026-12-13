const names = ['North', 'Center', 'South'];
const foods = ['Clover', 'Plum', 'Fly', 'Larva'];
const live = (s, p) => s.fog[Math.floor(p.y / 37.5) * 96 + Math.floor(p.x / 37.5)] === 2;
const redNear = (s, p) =>
  s.enemy.slice(1).filter((r) => r && Math.hypot(p.x - r[0], p.y - r[1]) <= 145).length;
const count = (n) => n.toString(2).replaceAll('0', '').length;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const $ = (id) => document.getElementById(id);
const text = (id, value) => {
  const node = $(id);
  if (node.textContent !== String(value)) node.textContent = value;
};
const clock = (seconds) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
const board = $('board'),
  mini = $('mini');
const simulation = new WebAssembly.Module(bytes);
const engine = new WebAssembly.Instance(simulation).exports;
const decoder = new TextDecoder();
function read() {
  const start = engine.snapshot();
  return JSON.parse(decoder.decode(new Uint8Array(engine.memory.buffer, start, engine.size())));
}
let s, cam, beforeMap, paint, pending, drag, lastSeen, notice, lastCommand, startArgs;
let selected = 0,
  dirty = true,
  paused = true,
  follow = false,
  speed = 1;
let acc = 0,
  last = 0;
const wait = [0, 0, 0];
const sound = makeFieldAudio();
let muted = false,
  stepTo = 0;
document.addEventListener('pointerdown', sound.unlock, true);
document.addEventListener('keydown', sound.unlock, true);
const arrows = new Set();
const blocked = [false, false, false];
const stalled = [0, 0, 0];
let reports, marching, scoutReport, lastMarch, orders, checkpoint;
const random = (n) => Math.floor(Math.random() * n);
const contactPlans = [0, 1, 4, 5, 6, 7, 8];
const rollContact = () => contactPlans[random(contactPlans.length)];
function sighting() {
  const at = names.filter((_, i) => s.sites[i] && redNear(s, s.sites[i]));
  return at.length ? 'Red at ' + at.join(' and ') + '.' : 'Scout for red.';
}

function center(x, y, z = cam.z) {
  z = clamp(z, 1 / 3, 2.25);
  const w = 1200 / z,
    h = 800 / z;
  cam = { x: clamp(x - w / 2, 0, 3600 - w), y: clamp(y - h / 2, 0, 2400 - h), z, w, h };
  dirty = true;
}
function look(x, y, z) {
  follow = false;
  center(x, y, z);
}
function zoom(delta, u = 0.5, v = 0.5) {
  const z = clamp(cam.z * delta, 1 / 3, 2.25);
  look(cam.x + u * cam.w + ((0.5 - u) * 1200) / z, cam.y + v * cam.h + ((0.5 - v) * 800) / z, z);
}
function overview() {
  if (cam.w < 3599) {
    beforeMap = { cam, follow };
    look(1800, 1200, 1 / 3);
  } else if (beforeMap) {
    ({ cam, follow } = beforeMap);
    beforeMap = null;
    dirty = true;
  } else look(...s.scout, 1);
}
function locate() {
  if (lastSeen && s.tick - lastSeen.tick <= 450) look(...lastSeen.xy, Math.max(cam.z, 1.15));
}
// Keep only an observed site, never a hidden heading, identity or current strength.
function observe(alert = false) {
  reports.update(s);
  const movement = marching(s);
  const heading = scoutReport(s);
  if (lastSeen?.site >= 0 && !reports.get(s)[lastSeen.site]) lastSeen = null;
  const workers = s.enemy.slice(1).filter(Boolean);
  if (!workers.length && !s.enemy[0]) return;
  const groups = s.sites.map((p) => (p ? redNear(s, p) : 0));
  const strength = Math.max(...groups);
  const site = strength ? groups.indexOf(strength) : -1;
  const focus = s.sites[site];
  const xy = movement?.xy ?? (focus ? [focus.x, focus.y] : workers[0] ?? s.enemy[0]);
  const newParty = strength >= 2 && (lastSeen?.site !== site || lastSeen?.strength < 2);
  const moving =
    movement && (!lastMarch || lastMarch.direction !== movement.direction || s.tick - lastMarch.tick > 90);
  if (movement) lastMarch = { direction: movement.direction, tick: s.tick };
  if (alert && (!lastSeen || s.tick - lastSeen.tick > 90 || moving || (newParty && !lastSeen.direction))) {
    const left = follow && !drag ? clamp(s.scout[0] - cam.w / 2, 0, 3600 - cam.w) : cam.x;
    sound.play('sighting', (2 * (xy[0] - left)) / cam.w - 1);
  }
  lastSeen = movement ? { ...movement, tick: s.tick, site: -1 } : { xy, tick: s.tick, site, strength, heading };
}
// The motion report needs several observations. A shelter label only needs
// this frame's visible workers, including lone passersby and mixed groups.
function nearLabel(view, p, n) {
  if (!n) return '';
  const here = view.enemy.slice(1).filter((r) => r && r[0] === p.x && r[1] === p.y).length;
  if (!here) return n + ' nearby';
  return here + ' red' + (here < n ? ' +' + (n - here) + ' near' : '');
}
function reportText(age) {
  const seconds = Math.ceil(age / 30) + 's ago';
  const { site, strength } = lastSeen;
  if (!age && lastSeen.direction) return strength + ' red moving ' + lastSeen.direction;
  if (site < 0) {
    if (age) return 'Last seen ' + seconds;
    const n = s.enemy.slice(1).filter(Boolean).length;
    if (!n) return lastSeen.heading ? 'Red scout moving ' + lastSeen.heading : 'Red scout';
    return n + (n === 1 ? ' worker' : ' workers') + (s.enemy[0] ? ' + scout' : ' in sight');
  }
  if (age) return names[site] + ' · ' + strength + ' seen ' + seconds;
  return strength + (strength === 1 ? ' worker' : ' workers') + ' near ' + names[site];
}
function pastContacts() {
  return reports
    .get(s)
    .filter((r) => r && r.tick < s.tick)
    .map((r) => r.xy);
}
function assigned(i) {
  return s.workers.reduce((mask, w, j) => (w.order === i + 2 ? mask | (1 << j) : mask), 0);
}
function chooseCrew(i) {
  if (s.result !== null) return;
  const mask = assigned(i);
  select(mask);
  if (!mask) hint('No workers assigned to ' + names[i] + '.');
}
function estimate(i, mask) {
  const p = s.sites[i];
  const delays = [];
  for (const [j, w] of s.workers.entries()) {
    if (!(mask & (1 << j)) || w.order === i + 2) continue;
    const [x, y] = w.loaded ? s.home : [w.x, w.y];
    const speed = 104 + 2 * ((j + 1) % 5);
    delays.push(Math.hypot(x - p.x, y - p.y) / 108 + (w.loaded ? Math.hypot(x - w.x, y - w.y) / speed : 0));
  }
  if (!delays.length) return '';
  return '+' + delays.length + ' in ~' + Math.ceil(Math.max(...delays)) + 's';
}
function costOfLeaving(mask) {
  const sites = names.filter((name, i) => {
    const p = s.sites[i];
    return p?.nurse && p.residents & mask && count(p.residents & ~mask) < 2;
  });
  if (sites.length) return 'Moving the party would stop brood care at ' + sites.join(' and ') + '.';
  const loads = s.workers.filter((w, j) => w.loaded && mask & (1 << j)).length;
  if (loads) return loads + ' carrying food · They deliver before moving.';
  return 'Choose a shelter to deploy or X to recall.';
}
function start(args) {
  for (const modal of document.querySelectorAll('dialog[open]')) modal.close();
  beforeMap = null;
  for (const cell of document.querySelectorAll('#finish td')) cell.textContent = '';
  for (const id of ['result', 'resultLine', 'reconsider']) text(id, '');
  $('reconsider').hidden = true;
  $('report').textContent = '';
  startArgs = args;
  engine.new_game(...args);
  s = read();
  selected = acc = stepTo = 0;
  paint.resetActors?.();
  text(
    'chapter',
    args[3]
      ? 'First contact'
      : args[0] === 1 && args[1] === 560
        ? 'Supply run'
        : args[0] === 18 && args[1] === 560
          ? 'Second wave'
          : 'Field ' + args[0],
  );
  last = performance.now();
  paused = true;
  speed = 1;
  pending = drag = lastSeen = notice = lastCommand = null;
  follow = false;
  arrows.clear();
  blocked.fill(false);
  stalled.fill(0);
  reports = makeFieldReports();
  marching = makeMarchReport();
  scoutReport = makeScoutReport();
  lastMarch = checkpoint = null;
  orders = new Map();
  observe();
  if (args[3]) center(1800, 1200, 0.83);
  else center(...s.home, 0.73);
  $('patches').scrollTop = 0;
  render();
}
function toggle() {
  if (s.result !== null) return;
  stepTo = 0;
  paused = !paused;
  last = performance.now();
  dirty = true;
}
function hint(message) {
  notice = { message, until: s.tick + 75 };
  dirty = true;
}
function select(mask) {
  selected = mask;
  notice = null;
  dirty = true;
  update();
}
function queue(cmd, label) {
  if (s.result !== null) return;
  sound.play('order');
  const prior = pending;
  pending = { cmd, label };
  select(0);
  if (prior) hint('Replaced “' + prior.label + '” with “' + label + '”.');
}
function move(x, y) {
  if (s.returning) return hint('Your scout must deliver its load first.');
  queue([1, clamp(Math.round(x), 0, 3599), clamp(Math.round(y), 0, 2399)], 'Scout the marked spot');
}
function deploy(i) {
  const p = s.sites[i];
  if (!p) return;
  if (!selected) {
    if (s.returning) return hint('Your scout must deliver its load first.');
    queue([1, p.x, p.y], 'Scout ' + names[i]);
  } else {
    queue([4, selected, i], count(selected) + ' to ' + names[i]);
  }
}
function recall() {
  if (selected) queue([5, selected, 0], 'Recall ' + count(selected) + ' to forage');
}
function eligible(p) {
  return p && !p.paid && count(p.residents) >= 2 && s.food[0] >= 8 && s.food[1] >= 6;
}
function check(cmd) {
  const [k, a] = cmd;
  if (k === 6 && !eligible(s.sites[a])) return 'Brood needs two residents, 8 sugar and 6 protein.';
  if (k === 1 && s.returning) return 'The scout is delivering a load.';
  return '';
}
function summary() {
  const { red, starved } = s.final;
  const score = (ticks) => ticks.filter((t) => t === 360).length;
  const own = s.sites.map((p) => p?.ticks || 0);
  const reason = starved.every(Boolean)
    ? 'Both colonies ran out of sugar.'
    : starved[0]
      ? 'Your colony went 20 seconds without sugar.'
      : starved[1]
        ? 'Red went 20 seconds without sugar.'
        : Math.max(score(red), score(own)) >= 2
          ? 'Two shelters hatched.'
          : score(red) === score(own)
            ? 'Dusk. Partial progress breaks a tie.'
            : 'Dusk. Completed broods decide the race.';
  text('resultLine', reason + ' ' + clock(Math.floor(s.tick / 30)) + ' elapsed.');
  const status = (t) => (t === 360 ? 'Hatched' : t === 0 ? '—' : (t / 30).toFixed(1) + ' s');
  names.forEach((name, i) => {
    text('mine' + i, status(own[i]));
    text('theirs' + i, status(red[i]));
  });
}
function advance() {
  let cmd = wait;
  if (pending && s.tick % 60 === 0) {
    const error = check(pending.cmd);
    if (error) hint(error);
    else {
      cmd = pending.cmd;
      lastCommand = { ...pending, at: s.tick };
    }
    pending = null;
  }
  if (cmd !== wait) orders.set(s.tick, cmd);
  const previous = s;
  engine.step(...cmd);
  s = read();
  if (!previous.redNest && s.redNest) hint('Red nest found · B to inspect');
  readProgress(previous, true);
  observe(true);
  if (s.result !== null) finish();
  dirty = true;
}
function readProgress(previous, audible) {
  // Surface counts include passersby. Only the actual public clock proves a block.
  s.sites.forEach((p, i) => {
    const held = !!p?.nurse && p.ticks < 360 && p.ticks === previous.sites[i]?.ticks;
    stalled[i] = held ? stalled[i] + 1 : 0;
    // Save the first playable order window after two full seconds of a stall.
    if (stalled[i] >= 60 && stalled[i] < 120 && s.tick % 60 === 0 && s.result === null)
      checkpoint = { tick: s.tick, site: i };
    if (audible && held && !blocked[i]) sound.play('blocked', 0);
    if (audible && p?.ticks === 360 && previous.sites[i]?.ticks !== 360) sound.play('hatch', 0);
    blocked[i] = held;
  });
}
function finish() {
  paused = true;
  pending = null;
  if (s.result) sound.play(s.result === 1 ? 'win' : 'loss');
  text('result', ['Red wins', 'A draw', 'Your colony wins'][s.result + 1]);
  summary();
  const again = $('reconsider');
  again.hidden = !checkpoint || s.result === 1;
  if (!again.hidden)
    text(
      'reconsider',
      'Try again from ' + names[checkpoint.site] + ' block · ' + clock(300 - checkpoint.tick / 30),
    );
  $('finish').showModal();
}
// Replaying actual player orders also reconstructs the rival's decision state.
// No view, report, or planned order from after the chosen tick is retained.
function reconsider() {
  if (!checkpoint || s.result === null) return;
  const { tick, site } = checkpoint,
    tape = orders;
  start(startArgs);
  for (let t = s.tick; t < tick; t++) {
    const cmd = tape.get(t);
    if (cmd) orders.set(t, cmd);
    engine.step(...(cmd || wait));
    // Only the last 15s can still be on the map. Warm up motion estimates
    // and stall counters before entering this window.
    if (t < tick - 600) continue;
    const previous = s;
    s = read();
    readProgress(previous, false);
    observe(false);
  }
  checkpoint = { tick, site };
  center(1800, 1200, Math.min(0.83, 800 / (2 * Math.abs(s.sites[site].y - 1200) + 240)));
  hint(names[site] + ' is blocked. Select a party or keep your orders.');
  render();
}
const earned = () => s.sites.filter((p) => p?.ticks === 360).length;
function setup() {
  for (let i = 0; i < 6; i++) {
    const b = document.createElement('button');
    b.id = 'worker' + i;
    b.innerHTML = i + 1 + '<span id="task' + i + '"></span>';
    b.onclick = () => select(selected ^ (1 << i));
    $('team').append(b);
  }
  names.forEach((title, i) => {
    const box = document.createElement('div');
    box.className = 'site';
    box.innerHTML =
      '<button id="site' +
      i +
      '"><b>' +
      title +
      '<em id="red' +
      i +
      '"></em><em class="past" id="past' +
      i +
      '"></em></b><span id="progress' +
      i +
      '"></span><i id="bar' +
      i +
      '"></i></button><button class="crew" id="crew' +
      i +
      '" type="button">Party<small id="size' +
      i +
      '"></small></button><button id="fund' +
      i +
      '">Raise</button>';
    $('sites').append(box);
    $('site' + i).onclick = () => deploy(i);
    $('crew' + i).onclick = () => chooseCrew(i);
    $('fund' + i).onclick = () => queue([6, i, 0], 'Raise brood at ' + title);
  });
  for (let i = 0; i < 16; i++) {
    const row = document.createElement('div');
    row.className = 'patch';
    row.id = 'row' + i;
    row.innerHTML =
      '<button id="food' +
      i +
      '"><i class="dot"></i><span></span><small></small></button><button id="minus' +
      i +
      '">−</button><strong id="count' +
      i +
      '"></strong><button id="plus' +
      i +
      '">+</button>';
    $('patches').append(row);
    $('food' + i).onclick = () => look(s.patches[i].x, s.patches[i].y, 1.1);
    for (const op of ['plus', 'minus'])
      $(op + i).onclick = () => {
        const p = s.patches[i];
        queue(
          [op === 'plus' ? 2 : 3, i, 0],
          (op === 'plus' ? 'Add to ' : 'Remove from ') + foods[p.kind] + ' ' + (i + 1),
        );
      };
  }
}
function fieldHint() {
  if (selected) return costOfLeaving(selected);
  if (s.returning) return 'Your scout is delivering food.';
  if (!startArgs[3] && !s.sites.some((p) => p?.paid) && s.food[1] < 6) {
    const protein = s.patches.filter((p) => p && p.kind >= 2 && p.stock);
    if (!protein.length)
      return s.sites[1]
        ? 'No protein here yet. Scout along the clearing toward either edge.'
        : 'Scout the middle for shelters. Look for flies or larvae for protein.';
    if (!protein.some((p) => p.target))
      return 'Protein spotted. Use + beside a fly or larva to start a trail.';
  }
  return 'Click ground to scout or select workers to deploy.';
}
function update() {
  const ended = s.result !== null;
  text('score', earned() + ' / 2');
  text('pause', ended ? 'Results' : paused ? 'Resume' : 'Pause');
  $('step').disabled = ended || !paused;
  text('clock', clock(Math.ceil((9000 - s.tick) / 30)));
  text('speed', speed + '×');
  text('zoom', Math.round(cam.z * 100) + '%');
  mini.hidden = cam.w >= 3599;
  $('base').hidden = !s.redNest;
  text('base', s.redNest ? (s.redNestVisible ? 'Red nest · B' : 'Nest in fog · B') : '');
  text('sugar', s.food[0]);
  text('protein', s.food[1]);
  text('upkeep', s.food[0] === 0 ? 'Starving' : '−14 sugar/min');
  $('upkeep').style.color = s.food[0] < 5 ? 'var(--red)' : '';
  text('selected', selected ? count(selected) + ' selected' : 'Scout selected');
  $('scout').setAttribute('aria-pressed', String(!selected));
  $('all').setAttribute('aria-pressed', String(selected === 63));
  $('return').disabled = !selected || ended;
  s.workers.forEach((p, i) => {
    const nurse = s.sites.some((a) => a?.nurse === i + 1);
    const job = nurse
      ? 'Nurse'
      : p.loaded
        ? 'Load'
        : p.order === 0
          ? 'Food'
          : p.order === 1
            ? 'Home'
            : names[p.order - 2];
    const b = $('worker' + i);
    text('task' + i, job);
    b.setAttribute('aria-pressed', String(!!(selected & (1 << i))));
    b.classList.toggle('carrying', p.loaded);
    b.title =
      'Worker ' + (i + 1) + ' · ' + job + (p.loaded && p.order >= 2 ? ' then ' + names[p.order - 2] : '');
  });
  const history = reports.get(s);
  s.sites.forEach((p, i) => {
    const n = p ? count(p.residents) : 0,
      near = p ? redNear(s, p) : 0;
    const coming = s.workers.filter((w) => w.order === 2 + i).length - n;
    const detail = !p
      ? 'Uncharted'
      : p.ticks === 360
        ? 'Brood raised'
        : p.paid
          ? (n < 2 ? 'Need two' : blocked[i] ? 'Blocked' : 'Nursing') +
            ' · ' +
            (p.ticks / 30).toFixed(1) +
            ' / 12s'
          : n + ' here' + (coming ? ' · ' + coming + ' coming' : !p.visible ? ' · out of sight' : '');
    const past = history[i] && history[i].tick < s.tick ? history[i] : null;
    text('red' + i, nearLabel(s, p, near));
    text('past' + i, past ? past.strength + ' seen ' + Math.ceil((s.tick - past.tick) / 30) + 's ago' : '');
    $('past' + i).hidden = !past;
    text('progress' + i, detail);
    const crew = $('crew' + i);
    const mask = assigned(i);
    const shortcut = 'Shift+' + 'NCD'[i];
    crew.disabled = !mask || ended;
    crew.setAttribute('aria-pressed', String(mask !== 0 && selected === mask));
    crew.setAttribute('aria-keyshortcuts', shortcut);
    crew.title =
      'Select ' +
      count(mask) +
      ' workers assigned to ' +
      names[i] +
      ' including those on the way · ' +
      shortcut;
    crew.setAttribute('aria-label', crew.title);
    text('size' + i, mask ? count(mask) : '–');
    if (selected && p) {
      const eta = estimate(i, selected);
      if (eta)
        text(
          'progress' + i,
          (blocked[i] ? 'Blocked' : p.ticks === 360 ? 'Raised' : n + ' here') + ' · ' + eta,
        );
    }
    $('bar' + i).style.width = (p ? p.ticks / 3.6 : 0) + '%';
    const dest = $('site' + i),
      fund = $('fund' + i);
    dest.classList.toggle('held', blocked[i]);
    dest.disabled = !p || ended;
    dest.title = p
      ? (selected ? 'Send ' + count(selected) + ' to ' : 'Scout ') + names[i]
      : 'Explore the middle of the field';
    fund.disabled = !eligible(p) || ended;
    text('fund' + i, p?.ticks === 360 ? 'Raised' : p?.paid ? 'Paid' : 'Raise');
    fund.title = p?.paid
      ? 'Already paid'
      : n < 2
        ? 'Deploy at least two workers first'
        : 'Spend 8 sugar and 6 protein to raise brood';
    fund.setAttribute('aria-label', 'Raise brood at ' + names[i]);
  });
  let total = 0;
  s.patches.forEach((p, i) => {
    $('row' + i).hidden = !p;
    if (!p) return;
    total += p.target;
    const b = $('food' + i),
      name = foods[p.kind] + ' ' + (i + 1);
    b.children[0].classList.toggle('protein', p.kind >= 2);
    b.children[1].textContent = name;
    b.children[2].textContent = p.stock + (live(s, p) ? ' left' : ' seen');
    b.title =
      'Look at ' +
      name +
      ' · ' +
      (p.kind < 2 ? 'Sugar' : 'Protein') +
      (live(s, p) ? '' : ' · last seen ' + Math.ceil((s.tick - p.last) / 30) + 's ago');
    text('count' + i, p.target);
    $('minus' + i).disabled = !p.target || ended;
    $('plus' + i).disabled =
      (!p.stock && p.kind !== 0) || p.target >= s.workers.filter((w) => w.order < 2).length || ended;
    $('plus' + i).setAttribute('aria-label', 'Add to ' + name);
    $('minus' + i).setAttribute('aria-label', 'Remove from ' + name);
  });
  text('routes', total + ' assigned');
  const age = lastSeen ? s.tick - lastSeen.tick : Infinity;
  $('report').hidden = age > 450;
  if (age <= 450) text('report', reportText(age) + ' · R');
  const cooldown = (60 - (s.tick % 60)) % 60;
  text(
    'orderHead',
    ended ? 'Finished' : !cooldown ? 'Order ready' : 'In ' + (cooldown / 30).toFixed(1) + 's',
  );
  $('pulse').style.width = 100 - cooldown / 0.6 + '%';
  text(
    'order',
    pending
      ? 'Queued · ' + pending.label
      : lastCommand && s.tick - lastCommand.at < 55 && !selected
        ? 'Sent · ' + lastCommand.label
        : fieldHint(),
  );
  $('cancel').hidden = !pending;
  text(
    'banner',
    ended
      ? 'Field closed · Retry to play again'
      : notice && notice.until > s.tick
        ? notice.message
        : paused
          ? pending
            ? 'Queued · Space to run or . to step one order'
            : selected
              ? 'Paused · Choose a shelter'
              : s.tick === 720 && startArgs[3]
                ? sighting() + ' Pick workers 1–6, then a shelter.'
                : s.tick === 0
                  ? 'M for the field · Click to scout · Space to begin'
                  : 'Paused · Space to resume'
          : s.sites.some(eligible)
            ? 'Two workers in place · Raise brood when ready'
            : s.food[0] === 0
              ? 'Starving · Find sugar'
              : '',
  );
}
function render() {
  if (follow && !drag) center(...s.scout);
  // Camera tracking and drag selection always use the live pose.
  const snap = paused || reduced.matches || speed !== 1 || follow || drag?.moved;
  const issued = lastCommand?.at === s.tick - 1 ? lastCommand.cmd : null;
  const phase = snap ? 1 : acc / 1000;
  paint(s, cam, selected, pending, drag, pastContacts(), phase, issued);
  if (dirty) update();
  dirty = false;
}
let lastPaint = 0;
function frame(now) {
  const dt = clamp(now - last, 0, 500);
  last = now;
  if (!paused && s.result === null) {
    acc += dt * 30 * speed;
    while (acc >= 1000 && !paused) {
      advance();
      acc -= 1000;
      if (stepTo && s.tick >= stepTo) {
        paused = true;
        stepTo = acc = 0;
      }
    }
  }
  if (arrows.size) {
    const dx = arrows.has('arrowright') - arrows.has('arrowleft');
    const dy = arrows.has('arrowdown') - arrows.has('arrowup');
    look(cam.x + cam.w / 2 + (dx * dt) / cam.z, cam.y + cam.h / 2 + (dy * dt) / cam.z);
  }
  if (dirty || (paint.blending() && now - lastPaint >= 15)) {
    render();
    lastPaint = now;
  }
  requestAnimationFrame(frame);
}
function pos(e, el = board) {
  const b = el.getBoundingClientRect();
  return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
}
function point(e) {
  const [u, v] = pos(e);
  return [cam.x + u * cam.w, cam.y + v * cam.h];
}
// Resolve the visible body's stable seat when pressed, before it can
// leave the pointer or another ant can cross underneath. A drag ignores it.
function workerAt(x, y) {
  let worker = -1,
    distance = Math.max(18, 14 / cam.z);
  paint.centers().forEach((p, i) => {
    if (!p) return;
    const d = Math.hypot(x - p[0], y - p[1]);
    if (d < distance) {
      worker = i;
      distance = d;
    }
  });
  return worker;
}
function orderAt(x, y, shift, { right, worker, tag, z }) {
  const near = (a, b, r) => Math.hypot(x - a, y - b) <= r;
  if (
    worker >= 0 &&
    (!tag || shift) &&
    !(!shift && selected && s.sites.some((p) => p && near(p.x, p.y, Math.max(72, 34 / z))))
  ) {
    // A nurse can go underground before release. Never pass that click
    // through to a shelter, a replacement worker or the ground.
    if (paint.centers()[worker]) select(worker ? (shift ? selected : 0) ^ (1 << (worker - 1)) : 0);
    return;
  }
  // At overview zoom the enlarged shelter halo overlaps food. Keep both
  // radii, but send a scout to the nearer known target. Parties still deploy.
  const patch = tag?.patch ?? s.patches.findIndex((p) => p && near(p.x, p.y, 65));
  const i = tag?.site ?? s.sites.findIndex((p) => p && near(p.x, p.y, Math.max(72, 34 / z)));
  if (i >= 0) {
    const p = s.patches[patch];
    const site = s.sites[i];
    const preferFood =
      tag?.patch != null ||
      (!tag && p && (right || !selected) &&
        Math.hypot(x - p.x, y - p.y) < Math.hypot(x - site.x, y - site.y));
    if (!preferFood) return deploy(i);
  }
  if (tag?.redNest) {
    if (selected) return hint('Deploy workers at shelters. Select your scout to watch the nest.');
    return move(...s.redNest);
  }
  if (tag?.home || near(...s.home, 56)) {
    if (selected) return recall();
    return move(...s.home);
  }
  if (patch >= 0) {
    if (right) return $('plus' + patch).click();
    if (selected) return hint('Select a shelter to deploy. Use + to staff a trail.');
    return move(s.patches[patch].x, s.patches[patch].y);
  }
  if (selected) return hint('Click a shelter to deploy or S to control your scout.');
  move(x, y);
}
board.oncontextmenu = (e) => e.preventDefault();
board.onpointerdown = (e) => {
  if (drag || e.button > 2) return;
  const [x, y] = point(e);
  board.setPointerCapture(e.pointerId);
  drag = {
    x,
    y,
    z: cam.z,
    u: x,
    v: y,
    id: e.pointerId,
    worker: e.button === 0 && !e.altKey ? workerAt(x, y) : -1,
    tag: paint.hit(x, y, cam.z),
    box: e.button === 0 && !e.altKey,
    right: e.button === 2,
    cx: cam.x + cam.w / 2,
    cy: cam.y + cam.h / 2,
    start: pos(e),
  };
};
board.onpointermove = (e) => {
  if (drag?.id !== e.pointerId) return;
  const [u, v] = pos(e),
    dx = u - drag.start[0],
    dy = v - drag.start[1];
  if (Math.hypot(dx * board.clientWidth, dy * board.clientHeight) > 5) drag.moved = true;
  if (drag.moved && !drag.box) look(drag.cx - dx * cam.w, drag.cy - dy * cam.h);
  drag.u = cam.x + clamp(u, 0, 1) * cam.w;
  drag.v = cam.y + clamp(v, 0, 1) * cam.h;
  dirty = true;
};
board.onpointerup = (e) => {
  if (drag?.id !== e.pointerId) return;
  if (drag.box) board.onpointermove(e);
  const d = drag;
  drag = null;
  dirty = true;
  if (d.moved && d.box) {
    let mask = e.shiftKey ? selected : 0;
    paint.centers().forEach((p, i) => {
      if (p && i && (p[0] - d.x) * (p[0] - d.u) <= 0 && (p[1] - d.y) * (p[1] - d.v) <= 0)
        mask |= 1 << (i - 1);
    });
    select(mask);
  } else if (!d.moved && (d.box || d.right)) {
    // R, B or a zoom shortcut can move the camera before release.
    // Match the pressed location and scale to the captured worker and tag.
    orderAt(d.x, d.y, e.shiftKey, d);
  }
};
board.onpointercancel = board.onlostpointercapture = (e) => {
  if (drag?.id === e.pointerId) {
    drag = null;
    dirty = true;
  }
};
board.onwheel = (e) => {
  e.preventDefault();
  if (!drag) zoom(e.deltaY > 0 ? 0.8 : 1.25, ...pos(e));
};
mini.onpointerdown = (e) => {
  const [u, v] = pos(e, mini);
  look(u * 3600, v * 2400, Math.max(cam.z, 0.84));
};
function modal(id) {
  arrows.clear();
  if (!paused) toggle();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  $(id).showModal();
}
$('pause').onclick = () => (s.result === null ? toggle() : modal('finish'));
$('step').onclick = () => {
  if (!paused || s.result !== null) return;
  toggle();
  stepTo = s.tick + 60 - (s.tick % 60);
};
$('sound').onclick = () => {
  muted = !muted;
  sound.mute(muted);
  if (!muted) sound.unlock();
  text('sound', muted ? 'Unmute' : 'Mute');
  $('sound').setAttribute('aria-pressed', String(muted));
  $('sound').title = muted ? 'Enable game cues' : 'Mute game cues';
};
$('speed').onclick = () => {
  speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
  dirty = true;
};
$('reconsider').onclick = reconsider;
$('retry').onclick = $('again').onclick = () => start(startArgs);
$('new').onclick = $('another').onclick = () => modal('chooser');
$('help').onclick = () => modal('guide');
$('ridge').onclick = () => start([18, 560, 2, 0]);
$('meadow').onclick = () => start([1, 560, 2, 0]);
$('fresh').onclick = () => start([random(32), [360, 560, 760][random(3)], 2, 0]);
$('rush').onclick = () => start([5, 360, rollContact(), 1]);
$('scout').onclick = () => select(0);
$('all').onclick = () => select(63);
$('return').onclick = recall;
$('cancel').onclick = () => {
  pending = null;
  dirty = true;
};
$('report').onclick = locate;
$('base').onclick = () => {
  if (s.redNest) look(...s.redNest, 1.45);
};
$('zoom').onclick = overview;
$('in').onclick = () => zoom(1.25);
$('out').onclick = () => zoom(0.8);
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
window.onkeydown = (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase();
  if (k.startsWith('arrow')) {
    e.preventDefault();
    arrows.add(k);
    return;
  }
  if (k === ' ') e.preventDefault();
  if (e.repeat) return;
  if (k === ' ') toggle();
  else if (k === '.') $('step').click();
  else if (k === 'a') select(63);
  else if (k === 's') select(0);
  else if (k === 'x') recall();
  else if (/^[1-6]$/.test(k)) select(selected ^ (1 << (Number(k) - 1)));
  else if (k === 'escape') {
    drag = null;
    pending = null;
    select(0);
  } else if (k === 'm') overview();
  else if (k === 'r') locate();
  else if (k === 'b' && s.redNest) $('base').click();
  else if (k === 'h') look(...s.home, 1);
  else if (['n', 'c', 'd'].includes(k)) {
    const i = ['n', 'c', 'd'].indexOf(k);
    if (e.shiftKey) return chooseCrew(i);
    const site = s.sites[i];
    if (site) look(site.x, site.y, 1.45);
    else hint('Scout the middle of the field to find shelters.');
  } else if (k === 'f') {
    follow = !follow;
    dirty = true;
    if (follow) center(...s.scout, Math.max(1, cam.z));
  } else if (k === '?') modal('guide');
};
window.onkeyup = (e) => arrows.delete(e.key.toLowerCase());
window.onblur = () => arrows.clear();
window.onresize = () => {
  dirty = true;
};
document.onvisibilitychange = () => {
  if (document.hidden && !paused) toggle();
};
function boot(tiles) {
  setup();
  paint = makeField(board, mini, tiles);
  const query = new URLSearchParams(location.search);
  const rival = query.get('rival');
  if (document.documentElement.hasAttribute('data-ridge')) start([18, 560, 2, 0]);
  else if (document.documentElement.hasAttribute('data-supply')) start([1, 560, 2, 0]);
  else if (query.get('start') === 'home') {
    const map = Number(query.get('map')),
      gap = Number(query.get('gap'));
    start([
      Number.isInteger(map) && map >= 0 && map < 32 ? map : 0,
      [360, 560, 760].includes(gap) ? gap : 560,
      2,
      0,
    ]);
  } else start([5, 360, contactPlans.find((id) => String(id) === rival) ?? rollContact(), 1]);
  window.state = () => s;
  window.camera = () => ({ ...cam });
  window.renderMode = paint.mode;
  requestAnimationFrame(frame);
}
const terrainReady = field.naturalWidth ? Promise.resolve() : new Promise((done) => (field.onload = done));
const foodTiles = typeof prepareFoodTiles === 'function' ? prepareFoodTiles().catch(() => null) : null;
Promise.all([terrainReady, foodTiles]).then(([, tiles]) => boot(tiles));
