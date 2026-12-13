(() => {
  const run = window.expedition;
  const $ = (id) => document.getElementById(id);
  const c = $('board'),
    g = c.getContext('2d'),
    dialog = $('dialog');
  const sources = ['Clover', 'Split plum', 'Fly', 'Caterpillar'];
  const titles = ['', 'First light', 'The rush', 'Nightfall'];
  const intro = [
    '',
    'The reds favor the clover. Can you build a family and fill your pantry before they do?',
    'The reds rush the plum. Contest their richest food, or take the steady nectar while their nest is busy.',
    'Both colonies must feed three broods and survive to dusk. Hold enough protein to deny the reds their reserve. A big workforce is hungry. What will you keep in reserve?',
  ];
  const sites = [40, 56, 72, 88];
  const steering = new Set();
  const parties = new GrassParties(sources, (message) => {
    flash(message);
    dirty = true;
  });
  const fmt = (n) => Math.floor(Math.ceil(n) / 60) + ':' + String(Math.ceil(n) % 60).padStart(2, '0');
  const txt = (id, value) => {
    if ($(id).textContent !== String(value)) $(id).textContent = value;
  };
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  function read() {
    const ptr = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, ptr, 720).slice();
  }
  const transit = new WorkerTransit();
  let s = read(),
    visible = transit.frame(s),
    level = 1,
    bonus = 0,
    seed = 4,
    running = false,
    paused = false,
    muted = false,
    speed = 1;
  let zoom = 1,
    view = 1,
    followed = 0,
    left = 0,
    top = 0,
    selected = -1,
    last = performance.now(),
    acc = 0,
    queued = [],
    msg = '',
    stockedSite = null,
    until = 0;
  let history = [],
    dirty = true,
    complete = 0,
    bests = {},
    lastMission = 1;
  const storeKey = 'lawn-grass-v1';
  if (!run) {
    try {
      const save = JSON.parse(localStorage.getItem(storeKey) || '{}');
      complete = clamp(Number(save.complete) || 0, 0, 3);
      bests = save.bests || {};
      lastMission = clamp(complete + 1, 1, 3);
    } catch {}
  }
  window.state = () => s.slice();
  function flash(message, cue = 'mark', seconds = 2.3, site = null) {
    stockedSite = site;
    msg = message;
    until = s[0] + seconds;
    soundscape.cue(cue);
  }
  function record(message) {
    history.push([Math.floor(s[0]), message]);
    txt('log', fmt(Math.floor(s[0])) + '  ·  ' + message);
  }
  function show(title, tag, body, buttons) {
    steering.clear();
    txt('chapter', tag);
    txt('title', title);
    $('copy').innerHTML = body;
    $('actions').replaceChildren();
    $('chapters').hidden = true;
    for (const [name, fn, id] of buttons) {
      const b = document.createElement('button');
      b.textContent = name;
      b.className = $('actions').childElementCount ? 'ghost' : 'main';
      if (id) b.id = id;
      b.onclick = fn;
      $('actions').append(b);
    }
    if (!dialog.open) dialog.showModal();
  }
  function close() {
    dialog.close();
    last = performance.now();
    dirty = true;
  }
  function load(l, b, n) {
    steering.clear();
    level = l;
    bonus = b;
    seed = n;
    wasm.reset(l, b, n);
    s = read();
    zoom = view = 1;
    followed = 0;
    left = top = 0;
    selected = -1;
    order = null;
    waiting = true;
    queued = [];
    parties.reset();
    transit.reset();
    visible = transit.frame(s);
    resetTransfer();
    acc = 0;
    history = [];
    msg = '';
    until = 0;
    dirty = true;
    update();
  }
  function start(l, b, n) {
    soundscape.start();
    soundscape.pause(false);
    close();
    running = true;
    paused = false;
    load(l, b, n);
    record('Both nests start on your first move. Press Space to pause.');
    soundscape.cue('mark');
  }
  function goals(a) {
    return (
      '<b>' +
      a[8] +
      ' brood' +
      (a[8] === 1 ? '' : 's') +
      '</b> and <b>' +
      a[5] +
      ' sugar</b>' +
      (a[6] ? ' plus <b>' + a[6] + ' protein</b>' : '')
    );
  }
  function brief(l = lastMission, b = l === 1 ? 0 : 1, n = 4) {
    running = false;
    paused = false;
    load(l, b, n);
    const choice =
      l === 1
        ? ''
        : '<hr><p><b>Choose the conditions for both nests.</b></p><div class="flex" style="margin:9px 0"><button id="bank" class="' +
          (b === 1 ? 'chosen' : '') +
          '">+10 sugar</button><button id="crew" class="' +
          (b === 2 ? 'chosen' : '') +
          '">+2 workers</button></div><p class="fact">' +
          (b === 1
            ? 'A full pantry buys time to gather protein.'
            : 'Two extra workers harvest faster but eat more.') +
          '</p>';
    const first =
      l === 1
        ? '<p>Click food to lead the <span class="mint">ringed worker</span>. Its first delivery recruits followers. Find <span class="gold">sugar</span> for energy and <span class="pink">protein</span> for brood, then press <b>Raise brood</b>.</p>'
        : '';
    const timing = l === 3 ? 'At dusk, hold ' : 'Be first to reach ';
    show(
      titles[l],
      'A patch of grass   /   ' + l + ' of 3 · ' + fmt(s[1]),
      '<p>' +
        intro[l] +
        '</p>' +
        first +
        (typeof tacticalView === 'function'
          ? '<p><b>R</b> frames the chosen trail. <b>Z</b> switches between scout and meadow. <b>V</b> toggles markings.</p>'
          : '') +
        '<p>' +
        timing +
        goals(s) +
        '.' +
        (l === 3 ? ' If both qualify, the largest combined stores win.' : '') +
        '</p>' +
        choice +
        '<p class="fact">' +
        (s[43] === 60 ? 'Clover in bloom' : 'Sparse clover') +
        ' · Plum dries in ' +
        Math.ceil(s[65]) +
        's. ' +
        (bests[l] ? 'Best win ' + fmt(bests[l]) + ' · ' : '') +
        'Meadow ' +
        (n + 1) +
        '</p>',
      [
        [l === 1 ? 'Start the race →' : 'Begin mission →', () => start(l, b, n), 'begin'],
        ['New meadow', () => brief(l, b, (n + 1) % 22)],
        ['Guide', () => guide(() => brief(l, b, n))],
      ],
    );
    $('chapters').hidden = false;
    $('chapters').replaceChildren();
    for (let i = 1; i <= 3; i++) {
      const x = document.createElement('button');
      x.disabled = i > complete + 1;
      x.textContent = (i <= complete ? '✓ ' : i + ' ') + titles[i];
      if (i === l) x.className = 'current';
      x.onclick = () => brief(i);
      $('chapters').append(x);
    }
    if (l > 1) {
      $('bank').onclick = () => brief(l, 1, n);
      $('crew').onclick = () => brief(l, 2, n);
    }
  }
  function guide(back = close) {
    show(
      'Field guide',
      'Grassland   /   How to play',
      '<p><b>Read the trails.</b> Red ↗ counts ants approaching or waiting at food. Returning carriers are excluded. Select a working trail with Q or click a worker. Choose how many to move with [ and ] or the count buttons. Hover over an open trail to preview the change. Click or press 1–4 to send them, or X to recall that many. Esc cancels remaining orders. Workers finish their trips first.</p>' +
      '<p><b>Scout.</b> Hold WASD to walk past food. Click anywhere to move, or choose food with a click or 1–4 to lead a trail. If your scout is carrying food, the next order waits until it gets home.</p>' +
        '<p><b>Recruit.</b> Your first delivery calls up to two followers. Use + and − to set the size of each party. If no worker is free, + transfers one from the largest other party. Trips already underway finish first.</p>' +
        '<p><b>Set a fallback.</b> After a discovery, pick a trail under “When food runs out”. One worker per second switches from a depleted insect or plum while that trail has food. Leave workers in place to claim a refill sooner.</p>' +
        '<p><b>Race.</b> Both nests pick from the same stock, one group at a time. Gold feeds adults. Pink feeds brood. Clover refills gradually. Fruit can dry out. Watch for new protein.</p>' +
        '<p><b>Grow.</b> Raise a brood for ' +
        s[15] +
        ' sugar and ' +
        s[16] +
        ' protein. It ties up a nurse for ' +
        s[14] +
        ' seconds. Two new adults mean more carrying capacity and more upkeep. Go 12 seconds without sugar and the colony fails.</p>' +
        '<p class="fact">The mint and red counts show workers out on each trail. Pause to plan. Press B to raise brood, Z to follow your scout, and Space to pause. Colony growth and changing food supplies are compressed for play.</p>',
      [
        ['Back', back],
        ['Biology notes', () => notes(back)],
      ],
    );
  }
  function notes(back) {
    show(
      'Small lives',
      'Field notes   /   What is real?',
      '<p><b>What are they eating?</b> Adult workers use sugars for energy. Growing larvae need protein. The game separates two nutritional needs into counters. Real colonies share and process mixed diets.</p>' +
        '<p><b>Why does a crowd slow down?</b> Black garden ants recruit with scent. Crowding can shift effort toward other sources. We model limited space by making both colonies wait for a turn at the food.</p>' +
        '<p><b>Time flies.</b> Ant development takes weeks, not seconds. The two colonies have equal physical abilities here so that their choices decide the race.</p>',
      [['Back to guide', () => guide(back)]],
    );
  }
  function finish() {
    running = false;
    if (run) {
      soundscape.pause(true);
      run.finish(s);
      return;
    }
    const won = s[2] === 1,
      draw = s[2] === 5;
    if (won) {
      complete = Math.max(complete, level);
      lastMission = Math.min(3, level + 1);
      bests[level] = Math.min(s[0], bests[level] || 1000);
      try {
        localStorage.setItem(storeKey, JSON.stringify({ complete, bests }));
      } catch {}
    }
    soundscape.cue(won ? 'win' : 'loss');
    const reason =
      s[2] === 3
        ? 'Your colony went 12 seconds without sugar.'
        : s[362] === 3
          ? 'The red colony ran out of sugar.'
          : draw
            ? 'Both colonies finished together.'
            : s[2] === 2
              ? 'Dusk fell before either colony met the targets.'
              : level === 3
                ? 'Dusk settled the contest. Both stores count after the targets are met.'
                : won
                  ? 'Your colony reached all targets first.'
                  : 'The red colony reached all targets first.';
    const compare =
      '<hr><p><b class="mint">Home</b> · ' +
      s[3] +
      ' sugar · ' +
      s[4] +
      ' protein · ' +
      s[7] +
      ' broods<br><b class="red">Rival</b> · ' +
      s[363] +
      ' sugar · ' +
      s[364] +
      ' protein · ' +
      s[367] +
      ' broods</p>';
    const limiting = level === 3 ? (won ? 360 : 0) : null;
    const shortage =
      limiting !== null && s[2] !== 3 && s[362] !== 3 && s[2] !== 2 && s[2] !== 5
        ? [
            [7, 8, 'brood'],
            [4, 6, 'protein'],
            [3, 5, 'sugar'],
          ].find(([key, target]) => s[limiting + key] < s[target])
        : null;
    const detail = shortage
      ? '<p><b>' +
        (won ? 'The reds fell short by ' : 'You fell short by ') +
        (s[shortage[1]] - s[limiting + shortage[0]]) +
        ' ' +
        shortage[2] +
        '.</b></p>'
      : '';
    const shares =
      '<p class="fact">Food brought home · <span class="mint">Home</span> / <span class="red">Rival</span><br>' +
      sites
        .map(
          (r, i) =>
            sources[i] +
            ' <span class="mint">' +
            s[r + 12] +
            '</span> / <span class="red">' +
            s[r + 372] +
            '</span>',
        )
        .join('　 ') +
      '</p>';
    const tip = won
      ? level === 3
        ? 'Your nursery is safe for the night. The backyard is the next campaign stage.'
        : 'Try a different opening or take your colony to the next challenge.'
      : s[7] < s[8]
        ? 'Scout a protein source early. Start the nursery as soon as you can still feed the adults.'
        : s[4] < s[6]
          ? 'Try sending a scout to their caterpillar before the reds pick it clean.'
          : s[3] < s[5]
            ? 'Move workers off depleted sources. A steady clover trail can protect your pantry.'
            : 'Move workers to contested food before the red colony settles in.';
    const log = history
      .filter((x) => /brood|dried|opened|hatched/i.test(x[1]))
      .slice(-4)
      .map((a) => fmt(a[0]) + ' · ' + a[1])
      .join('<br>');
    const buttons = [];
    if (won && level < 3) buttons.push(['Next mission →', () => brief(level + 1, 1, (seed + 5) % 22)]);
    buttons.push(
      ['Retry meadow', () => start(level, bonus, seed)],
      ['Campaign', () => brief(lastMission)],
    );
    show(
      draw
        ? 'A photo finish'
        : won
          ? level === 3
            ? 'The grass is yours.'
            : 'Your colony thrives.'
          : s[2] === 4
            ? 'The reds win.'
            : 'A hard season.',
      titles[level] + '   /   ' + fmt(s[0]) + ' elapsed',
      '<p>' +
        reason +
        '</p>' +
        detail +
        compare +
        shares +
        '<p class="fact">' +
        log +
        '</p><hr><p>' +
        tip +
        '</p>',
      buttons,
    );
  }
  let order = null,
    waiting = true;
  function awaken() {
    if (waiting) {
      last = performance.now();
      waiting = false;
    }
  }
  function scout(i, x, y) {
    if (!running) return false;
    steering.clear();
    awaken();
    selected = i;
    dirty = true; // A paused route can change without moving or zooming.
    if (tactical && routeView()) view = i < 0 ? 1 : routeScale();
    if (i >= 0) {
      x = s[sites[i]];
      y = s[sites[i] + 1];
    }
    order = [Math.round(x), Math.round(y)];
    flash((s[109] === 2 ? 'After delivery → ' : 'Scouting → ') + (sources[i] || 'Open ground'));
    update();
    return true;
  }
  function chooseFood(i) {
    if (parties.order(s, i)) return;
    scout(i);
  }
  let aim = -1, pointer = null;
  function preview(i, point = null) {
    aim = i;
    pointer = point;
    if (parties.source >= 0) dirty = true;
  }
  function adjust(delta) {
    if (parties.adjust(s, delta)) dirty = true;
  }
  $('crewFewer').onclick = () => adjust(-1);
  $('crewMore').onclick = () => adjust(1);
  $('pickParty').onclick = () => parties.pick(s);
  $('recallParty').onclick = () => parties.order(s, -1);
  for (const [i, name] of sources.entries()) {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML =
      '<button class="name" id="lead' +
      i +
      '" aria-label="Scout ' +
      name +
      '"><kbd>' +
      (i + 1) +
      '</kbd>' +
      name +
      '</button><span class="arriving" id="incoming' +
      i +
      '"></span><span id="load' +
      i +
      '" class="yield ' +
      (i < 2 ? 'gold' : 'pink') +
      '"></span><button id="minus' +
      i +
      '" aria-label="Recall from ' +
      name +
      '">−</button><span class="worker" id="party' +
      i +
      '"></span><button id="plus' +
      i +
      '" aria-label="Send to ' +
      name +
      '">+</button>';
    $('assign').append(row);
    $('lead' + i).onclick = () => chooseFood(i);
    $('lead' + i).onpointerenter = $('lead' + i).onfocus = () => preview(i);
    $('lead' + i).onpointerleave = $('lead' + i).onblur = () => preview(-1);
    $('minus' + i).onclick = () => enqueue(5 + i);
    $('plus' + i).onclick = () => enqueue(1 + i);
  }
  function enqueue(action) {
    if (!running || queued.length >= 32 || (action === 9 && queued.includes(9))) return false;
    if (action <= 8) parties.cancel();
    queued.push(action);
    soundscape.cue('mark');
    update();
    return true;
  }
  function update() {
    txt('stage', 'Grass 0' + level + ' · Meadow ' + (seed + 1));
    txt('mapTitle', titles[level]);
    txt('clock', fmt(s[1] - s[0]));
    txt('income', '−' + s[23] + ' sugar / min');
    txt('pause', paused ? 'Resume' : 'Pause');
    if (tactical) {
      $('routeView').disabled = selected < 0;
      $('routeView').setAttribute('aria-pressed', String(routeView()));
    }
    txt('zoom', view > 1 ? 'Whole meadow' : 'Follow scout');
    txt(
      'objective',
      level === 3
        ? 'Meet every goal at dusk. If both qualify, the most food wins.'
        : 'Meet all goals at once before the reds do.',
    );
    for (const [base, prefix, bar] of [
      [0, 'a', 'usBar'],
      [360, 'b', 'themBar'],
    ]) {
      let n = 0,
        total = 0;
      for (const [key, target] of [
        [3, 5],
        [4, 6],
        [7, 8],
      ]) {
        const v = s[base + key],
          goal = s[target];
        txt(prefix + key, v);
        txt('g' + target, goal || '—');
        $(prefix + key).className = goal && v >= goal ? (base ? 'red' : 'mint') : '';
        if (goal) {
          total += Math.min(1, v / goal);
          n++;
        }
      }
      $(bar).style.width = (total * 100) / n + '%';
    }
    txt('free', s[24] + ' free');
    // Forecast the actual nutrient constraint, including future brood costs.
    const needed = s[6] + (s[8] - s[7] - Number(!!s[12])) * s[16];
    let carried = 0;
    for (let i = 0; i < s[9]; i++) if (s[108 + i * 8] >= 2) carried += s[107 + i * 8];
    const short = needed - s[4] - carried;
    const proteinLeft = s[74] + s[90];
    const out = short > proteinLeft && s[82] === 0;
    const incoming = grassTraffic(s);
    const contested = sites
      .filter((r, i) => s[r + 2] && s[r + 6] && incoming[i])
      .sort((a, b) => incoming[sites.indexOf(b)] - incoming[sites.indexOf(a)])[0];
    txt(
      'contest',
      out
        ? 'Too little protein left to win · Retry'
        : short > 0 && short >= proteinLeft && s[82]
          ? 'Insects refill in ' + Math.ceil(s[81]) + 's · Need ' + short + ' more protein'
          : contested
            ? sources[sites.indexOf(contested)] +
              ' contested · ' +
              s[contested + 12] +
              ' vs ' +
              s[contested + 372] +
              ' delivered'
            : short > 0
              ? 'Need ' + short + ' more protein including brood'
              : 'Protein secured · Keep bringing sugar',
    );
    const portion = parties.portion(s);
    const choosing = !!portion;
    let note = '';
    $('crewSize').hidden = !choosing;
    txt('pickParty', choosing ? 'Trail (Q)' : 'Select trail (Q)');
    if (portion) {
      const { id, count, total } = portion;
      txt('crewCount', count + ' / ' + total);
      $('crewFewer').disabled = count === 1;
      $('crewMore').disabled = count === total;
      if (pointer) aim = foodUnder(pointer).i;
      const source = sources[id];
      if (aim === id) note = source + ' selected · Click again to cancel';
      else if (aim < 0) note = source + ' selected · ' + (total - count) +
        (total - count === 1 ? ' stays' : ' stay') + ' · [ ] resize · 1–4 send';
      else if (!parties.available(s, aim)) note = sources[aim] +
        (s[sites[aim] + 4] ? ' is empty · Choose another trail' : ' needs a scout delivery first');
      else {
        const there = s[sites[aim] + 5];
        note = source + ' ' + total + '→' + (total - count) + '  /  ' + sources[aim] +
          ' ' + there + '→' + (there + count) + ' · Click to send';
      }
    }
    $('pickParty').setAttribute('aria-pressed', String(choosing));
    $('pickParty').disabled = !sites.some((r) => s[r + 5]);
    $('recallParty').disabled = !choosing;
    for (const [i, r] of sites.entries()) {
      const open = s[r + 4],
        count = s[r + 5];
      $('fallback').options[i + 1].disabled = !open;
      txt('party' + i, open ? count : '·');
      txt('incoming' + i, incoming[i] ? '↗' + incoming[i] : '');
      const note = incoming[i] + ' red heading to ' + sources[i];
      $('incoming' + i).title = note;
      $('lead' + i).parentElement.classList.toggle('picked', parties.source === i);
      $('lead' + i).parentElement.classList.toggle('receiving',
        choosing && aim === i && i !== parties.source && parties.available(s, i));
      $('lead' + i).setAttribute('aria-label', (choosing ? 'Transfer to ' : 'Scout ') + sources[i] +
        ' · ' + note + ' · ' + count + ' assigned');
      txt('load' + i, s[r + 2] ? '+' + Math.min(s[r + 2], s[r + 7]) : '—');
      $('minus' + i).disabled = !count;
      $('plus' + i).disabled = !open || count >= s[9] - 1 - (s[12] ? 1 : 0);
      $('lead' + i).style.color = selected === i ? 'var(--mint)' : '';
      $('lead' + i).title = s[r + 2] + ' left · ' + s[r + 6] + ' traveling';
    }
    const discovered = sites.filter((r) => s[r + 4]);
    txt(
      'orderHelp',
      choosing
        ? note
        : parties.batch
          ? parties.describe() + ' · One worker per ½ second · Esc to stop'
          : $('fallback').value !== '-1'
            ? 'Empty fruit and insect parties move here one per second. Reassign after refills.'
            : !discovered.length
              ? 'Red ↗ counts ants heading to food. Your first delivery recruits followers.'
              : !s[24]
                ? 'All assigned. Use + to transfer a worker from the largest other party.'
                : 'Red ↗ counts ants heading to food. Use + to send a worker or Q to move a party.',
    );
    txt('adults', s[9] + ' adults · ' + s[369] + ' rivals');
    const done = s[7] >= s[8],
      growing = s[12] === 2;
    $('brood').disabled = done || !s[17] || queued.includes(9);
    $('brood').classList.toggle('progress', growing);
    $('brood').style.setProperty('--pct', 100 * (1 - s[13] / s[14]) + '%');
    txt(
      'brood',
      done
        ? 'Brood goal met'
        : growing
          ? 'Hatching in ' + Math.ceil(s[13]) + 's'
          : s[12]
            ? 'Waiting for a nurse'
            : 'Raise brood · ' + s[15] + ' sugar + ' + s[16] + ' protein',
    );
    txt(
      'nurseryHelp',
      done
        ? 'Protect your stores. Keep enough sugar for upkeep.'
        : s[12]
          ? 'One nurse is needed until two new workers hatch.'
          : 'Gain two workers. One nurse leaves the trails for ' + s[14] + ' seconds.',
    );
    const warn = s[3] === 0;
    // A returning scout can unlock a trail after the last load has left.
    const scoutHint = (start, need) => {
      const food = [start, start + 1]
        .filter((i) => s[sites[i] + 2])
        .map((i) => sources[i].toLowerCase());
      return food.length
        ? 'Scout ' + food.join(' or ') + ' for ' + need + '.'
        : need === 'sugar'
          ? 'Clover is regrowing.'
          : 'No insects left here · Check the protein forecast.';
    };
    function firstTrip() {
      if (s[109] === 2) {
        const load = !s[107] ? 'Returning empty' : s[108] < 2 ? 'Sugar on the way' : 'Protein on the way';
        const next = order ? 'Next → ' + (sources[selected] || 'Open ground') : 'Queue your next trip with 1–4';
        return load + ' · ' + next;
      }
      if (s[109] === 1 && sources[s[108]]) return 'Scouting → ' + sources[s[108]] + ' · Click to change course';
      return 'Lead your scout to food · Click or press 1–4';
    }
    let hint =
      out && !warn
        ? 'Protein exhausted · Retry to contest the insects earlier.'
        : warn
          ? 'Starving! Bring sugar home within ' + Math.ceil(s[11]) + 's.'
          : s[0] < until
            ? msg
            : !discovered.length
              ? firstTrip()
              : !s[44] && !s[60]
                ? scoutHint(0, 'sugar')
                : short > 0 && !s[76] && !s[92]
                  ? scoutHint(2, 'protein')
                  : s[17] && !done
                    ? 'Brood available · Grow now or bank food.'
                    : s[24] && discovered.some((r) => s[r + 2])
                      ? 'Assign free workers with +'
                      : s[66] === 1
                        ? 'Plum dries in ' + Math.ceil(s[65]) + 's'
                        : 'Watch the red trails for competition.';
    if (s[0] >= until && !warn && !out) {
      const fallback = sites[Number($('fallback').value)];
      if (!fallback || !s[fallback + 2]) {
        const empty = sites.filter((r, i) => i && s[r + 5] && !s[r + 2]);
        // Prefer stranded workers over a party waiting on scheduled food.
        const r = empty.find((r) => !s[r + 10]) ?? empty[0];
        if (r) {
          const name = sources[sites.indexOf(r)];
          hint = s[r + 10] >= 2
            ? name + ' returns in ' + Math.ceil(s[r + 9]) + 's · Wait or move workers.'
            : name + ' empty · Move workers to another trail.';
        }
      }
    }
    if (waiting) hint = 'WASD to move · Click food or press 1–4 to gather';
    if (paused)
      hint =
        'Paused · ' +
        (queued.length || order || parties.batch ? 'Orders queued' : 'Plan your next move') +
        ' · Space to resume';
    txt('toast', hint);
    $('toast').className = warn ? 'warn' : '';
  }
  // An optional standing order. Issue the same two button commands a player
  // would use, leaving traveling workers and dispatch times to the Rust model.
  let nextTransfer = 0,
    transfer = null;
  function resetTransfer() {
    $('fallback').value = '-1';
    nextTransfer = 0;
    transfer = null;
  }
  $('fallback').onchange = () => {
    record(
      $('fallback').value === '-1'
        ? 'Workers stay on their assigned trails.'
        : 'Empty patches → ' + sources[Number($('fallback').value)] + '. Reassign after refills.',
    );
    update();
  };
  function nextAction() {
    if (transfer) {
      const { from, to } = transfer;
      transfer = null;
      if (s[24] && s[sites[to] + 2]) {
        const note = sources[from] + ' empty → 1 worker to ' + sources[to];
        record(note);
        flash(note, 'mark', 1);
        return to + 1;
      }
      // The last portion vanished between orders. Restore the assignment if possible.
      return s[24] ? from + 1 : 0;
    }
    if (queued.length) return queued.shift();
    if (parties.batch || parties.source >= 0) return parties.next(s);
    const to = Number($('fallback').value),
      r = sites[to];
    if (to < 0 || !s[r + 4] || !s[r + 2] || s[0] < nextTransfer) return 0;
    // Clover replenishes every second, so a brief gap there never releases crews.
    const from = sites.findIndex((a, i) => i > 0 && i !== to && !s[a + 2] && s[a + 5]);
    if (from < 0) return 0;
    transfer = { from, to };
    nextTransfer = s[0] + 1;
    return 5 + from;
  }
  function tick() {
    const old = s;
    const dx = Number(steering.has('d')) - Number(steering.has('a'));
    const dy = Number(steering.has('s')) - Number(steering.has('w'));
    const [x, y] = dx || dy ? grassStride(s, dx, dy) : order && s[109] < 2 ? order : [-1, -1];
    if (x !== -1) order = null;
    const action = nextAction();
    wasm.step(x, y, action);
    if (run) run.step(x, y, action);
    s = read();
    // Step the presentation once per tick, including when several ticks
    // share a repaint. A slow frame must not skip a nest transition.
    visible = transit.frame(s);
    if (parties.source >= 0 && !s[45 + parties.source * 16]) parties.source = -1;
    for (const [i, r] of sites.entries()) {
      if (!old[r + 4] && s[r + 4]) {
        record(sources[i] + ' trail established.');
        if (s[r + 2]) flash(sources[i] + ' trail open · Add workers with +', 'found', 2.3, r);
      }
      if (!old[360 + r + 4] && s[360 + r + 4]) {
        record('Reds reached the ' + sources[i].toLowerCase() + '.');
        soundscape.cue('rival');
      }
      if (r === stockedSite && !s[r + 2]) until = 0;
      if (old[r + 2] && !s[r + 2] && i > 0)
        record(i === 1 && old[r + 9] < 0.1 ? 'The plum dried up.' : sources[i] + ' picked clean.');
      if (!old[r + 2] && s[r + 2] && i > 0) {
        record(sources[i] + ' opened.');
        flash('Fresh food · ' + sources[i], 'found', 2.3, r);
      }
    }
    for (const [b, who] of [
      [360, 'Reds'],
      [0, 'Your colony'],
    ]) {
      if (s[b + 12] && !old[b + 12]) {
        record(who + ' started a brood.');
        soundscape.cue(b ? 'rival' : 'brood');
      }
      if (s[b + 7] > old[b + 7]) {
        record(who + ' hatched two workers.');
        flash(who + ' hatched two workers.', b ? 'rival' : 'hatch', 3);
      }
    }
    if (!s[3] && old[3]) soundscape.cue('warning');
    if (s[2]) {
      update();
      finish();
    }
    dirty = true;
  }
  const tactical = typeof tacticalView === 'function' ? tacticalView(c, () => (dirty = true)) : null;
  // Keep both ends of the last ordered trail in view. The longest trip
  // needs a wider frame. Camera changes never enter the Rust order tape.
  const routeScale = () => selected === 3 ? 1.31 : 1.68;
  const routeView = () => view !== 1 && view !== 2.25;
  const ownWorker = (id) => Number.isInteger(id) && id >= 0 && id < s[9];
  function follow(id) {
    if (!running || dialog.open || !ownWorker(id)) return false;
    followed = id;
    view = 2.25;
    dirty = true;
    update();
    return true;
  }
  // Overlay both paint paths without changing the scout's mint control ring.
  // The badge stays legible on small boards even when a worker is resting.
  const marker = document.createElement('div');
  const badge = document.createElement('span');
  marker.id = 'workerFocus';
  marker.hidden = true;
  Object.assign(marker.style, {
    position: 'absolute', pointerEvents: 'none', transform: 'translate(-50%, -50%)',
    aspectRatio: '1', borderRadius: '50%', border: '2px solid var(--honey)',
    boxShadow: '0 0 0 2px #102821, inset 0 0 0 1px #102821aa',
  });
  Object.assign(badge.style, {
    position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)',
    background: '#102821', color: 'var(--honey)', borderRadius: '12px',
    padding: '2px 7px', whiteSpace: 'nowrap', font: 'bold 13px/1.25 system-ui',
  });
  marker.append(badge);
  $('zoom').before(marker);
  function markFollowed(anchor) {
    marker.hidden = !followed || view !== 2.25 || (tactical && !tactical.marked);
    if (marker.hidden) return;
    const nursing = visible[anchor + 5] === 3;
    const label = (nursing ? 'Nursing · ' : '') + '#' + followed;
    if (badge.textContent !== label) badge.textContent = label;
    marker.style.left = ((visible[anchor] - left) * zoom) / 12 + '%';
    marker.style.top = ((visible[anchor + 1] - top) * zoom) / 8 + '%';
    marker.style.width = 'max(32px, ' + (45 * zoom) / 12 + '%)';
  }
  function render() {
    const w = Math.round(c.clientWidth * Math.min(2, devicePixelRatio)),
      h = Math.round((w * 2) / 3);
    if (w !== c.width || h !== c.height) {
      c.width = w;
      c.height = h;
    }
    const anchor = 104 + followed * 8;
    left = clamp(visible[anchor] - 600 / zoom, 0, 1200 - 1200 / zoom);
    top = clamp(visible[anchor + 1] - 400 / zoom, 0, 800 - 800 / zoom);
    if (tactical && routeView() && selected >= 0) {
      const i = sites[selected];
      left = clamp((s[27] + s[i]) / 2 - 600 / zoom, 0, 1200 - 1200 / zoom);
      top = clamp((s[28] + s[i+1]) / 2 - 400 / zoom, 0, 800 - 800 / zoom);
    }
    g.setTransform(
      (w / 1200) * zoom,
      0,
      0,
      (h / 800) * zoom,
      ((-left * w) / 1200) * zoom,
      ((-top * h) / 800) * zoom,
    );
    if (field.naturalWidth) g.drawImage(field, 0, 0, 1200, 800);
    markFollowed(anchor);
    if (tactical) tactical.draw(g, visible, left, top, zoom, selected);
    else {
      for (const draw of [drawRoutes, drawObjects, drawAnts, drawLight, drawLabels]) {
        g.save();
        draw(g, visible, s[0], zoom, selected);
        g.restore();
      }
    }
    parties.draw(g, visible, zoom);
  }
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.5);
    last = now;
    if (running && !paused && !waiting && !dialog.open) {
      acc += dt * speed * 30;
      while (acc >= 1 && running) {
        tick();
        acc--;
      }
    }
    if (view !== zoom) {
      zoom += clamp(view - zoom, -6 * dt, 6 * dt);
      dirty = true;
    }
    if (dirty) {
      render();
      update();
      dirty = false;
    }
    if (run && running) saveView();
    requestAnimationFrame(frame);
  }
  function foodUnder(e) {
    const rect = c.getBoundingClientRect(),
      x = left + ((e.clientX - rect.left) * 1200) / rect.width / zoom,
      y = top + ((e.clientY - rect.top) * 800) / rect.height / zoom;
    let i = tactical ? tactical.hit(x, y, zoom) : labelHit(x, y, zoom);
    if (i < 0) i = sites.findIndex((r) => Math.hypot(x - s[r], y - s[r + 1]) <= 80);
    return { x, y, i };
  }
  c.onpointermove = (e) => preview(-1, { clientX: e.clientX, clientY: e.clientY });
  c.onpointerleave = () => preview(-1);
  c.onpointerdown = (e) => {
    if (e.button !== 0) return;
    const { x, y, i } = foodUnder(e);
    if (i >= 0 && parties.order(s, i)) return;
    if (i < 0) {
      const route = parties.hit(visible, x, y, zoom);
      if (route >= 0) return parties.pick(s, route);
      if (parties.source >= 0) parties.cancel();
    }
    scout(i, x, y);
  };
  $('pause').onclick = () => {
    steering.clear();
    paused = !paused;
    last = performance.now();
    soundscape.pause(paused);
    update();
  };
  $('speed').onclick = () => {
    speed = speed === 1 ? 2 : speed === 2 && !run ? 4 : speed >= 2 ? 0.5 : 1;
    txt('speed', speed + '×');
  };
  $('reset').onclick = () => (run ? run.retry() : start(level, bonus, seed));
  $('zoom').onclick = () => {
    view = view === 1 ? 2.25 : 1;
    followed = 0;
    dirty = true;
    update();
  };
  if (tactical) {
    $('routeView').onclick = () => {
      view = routeView() ? 1 : routeScale();
      followed = 0;
      dirty = true;
      update();
    };
  }
  $('audio').onclick = () => {
    muted = !muted;
    soundscape.mute(muted);
    txt('audio', muted ? 'Unmute' : 'Mute');
  };
  $('brood').onclick = () => enqueue(9);
  $('help').onclick = () => guide();
  $('map').onclick = () =>
    show(
      'Leave this race?',
      'Campaign',
      '<p>Completed missions stay unlocked. Your current race will end.</p>',
      [
        ['Keep playing', close],
        ['Go to campaign', () => brief(level, bonus, seed)],
      ],
    );
  dialog.oncancel = (e) => {
    e.preventDefault();
    if (running) close();
  };
  window.addEventListener('blur', () => steering.clear());
  window.addEventListener('keyup', (e) => steering.delete(e.key.toLowerCase()));
  window.addEventListener('keydown', (e) => {
    if (!running || dialog.open || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const key = e.key.toLowerCase();
    if (['w', 'a', 's', 'd'].includes(key)) {
      if (paused || e.target.tagName === 'SELECT') return;
      steering.add(key);
      awaken();
      followed = 0;
      if (routeView()) view = 1;
      if (s[109] < 2) order = null;
      if (!order) selected = -1;
      dirty = true;
      e.preventDefault();
      return;
    }
    if (key === ' ' && ['liveMap', 'pickParty', 'recallParty', 'crewFewer', 'crewMore'].includes(e.target.id)) return;
    if (tactical && key === ' ' && ['marks', 'routeView'].includes(e.target.id)) return;
    if (key === 'm' && $('liveMap') && e.target.tagName !== 'SELECT') $('liveMap').click();
    else if (tactical && key === 'r') $('routeView').click();
    else if (key === 'q' && e.target.tagName !== 'SELECT') $('pickParty').click();
    else if ((key === '[' || key === ']') && parties.source >= 0 && e.target.tagName !== 'SELECT')
      adjust(key === '[' ? -1 : 1);
    else if (key === 'x' && e.target.tagName !== 'SELECT') parties.order(s, -1);
    else if (key === 'escape' && parties.cancel()) dirty = true;
    else if (/^[1-4]$/.test(key)) chooseFood(Number(key) - 1);
    else if (key === 'b') $('brood').click();
    else if (key === 'z') $('zoom').click();
    else if (key === 'f' && e.target.tagName !== 'SELECT') follow(0);
    else if (key === ' ' || key === 'escape') $('pause').click();
    else return;
    e.preventDefault();
  });
  window.addEventListener('resize', () => (dirty = true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) steering.clear();
    if (document.hidden && running && !paused && !dialog.open) $('pause').click();
  });
  field.onload = () => (dirty = true);
  // The host persists the Rust order tape separately. Copy pending orders because
  // the local queue is consumed in place and the host may save asynchronously.
  function saveView() {
    run.view({
      speed,
      paused,
      muted,
      zoom,
      view,
      worker: view === 2.25 ? followed : null,
      selected,
      ...(tactical ? { route: routeView(), marked: tactical.marked } : {}),
      fallback: Number($('fallback').value),
      order: order && [...order],
      queued: [...queued],
      parties: parties.save(s),
      nextTransfer,
      transfer: transfer && { ...transfer },
      acc,
      waiting,
    });
  }
  function resume(details) {
    const d = details || {};
    const site = (n) => Number.isInteger(n) && n >= 0 && n < sites.length;
    const open = (n) => site(n) && !!s[sites[n] + 4];
    // Grass has four fixed rows. Their discovery flags and the follow-camera
    // anchor come from the replayed world, never from saved UI strings.
    speed = [0.5, 1, 2].includes(d.speed) ? d.speed : speed;
    muted = d.muted === true;
    selected = site(d.selected) ? d.selected : -1;
    view = d.view === 2.25 ? 2.25 : 1;
    if (tactical) {
      // Restore the lens intent, then let a saved in-flight zoom finish.
      if (d.route === true && selected >= 0) view = routeScale();
      tactical.setMarks(d.marked !== false);
    }
    zoom = Number.isFinite(d.zoom) ? clamp(d.zoom, 1, 2.25) : view;
    followed = view === 2.25 && ownWorker(d.worker) ? d.worker : 0;
    if (open(d.fallback)) $('fallback').value = String(d.fallback);
    if (Array.isArray(d.order) && d.order.length === 2 && d.order.every(Number.isInteger)) {
      const [x, y] = d.order;
      if (x >= 0 && x <= 1200 && y >= 0 && y <= 800) order = [x, y];
    }
    parties.restore(s, d.parties);
    if (Array.isArray(d.queued)) {
      queued = d.queued.slice(0, 32).filter((n) => Number.isInteger(n) && n >= 1 && n <= 9);
    }
    if (Number.isFinite(d.nextTransfer)) nextTransfer = clamp(d.nextTransfer, 0, s[0] + 1);
    if (d.transfer && open(d.transfer.from) && open(d.transfer.to)) {
      transfer = { from: d.transfer.from, to: d.transfer.to };
    }
    if (Number.isFinite(d.acc) && d.acc >= 0 && d.acc < 1) acc = d.acc;
    // A paused first order lives only in the client until the first Rust tick.
    // A fresh race or tick-zero practice still waits for a scout destination.
    waiting = run.tick === 0 && order === null;
    paused = !waiting || d.paused === true;
    soundscape.mute(muted);
    soundscape.pause(paused);
    record(
      waiting
        ? 'Both nests start on your first move. Press Space to ' + (paused ? 'resume.' : 'pause.')
        : 'Race restored · Press Space to resume.',
    );
  }
  if (run) {
    speed = [0.5, 1, 2].includes(run.speed) ? run.speed : 1;
    running = true;
    load(run.level, run.bonus, run.seed);
    if (run.tick > 0) {
      run.replay(wasm);
      s = read();
      transit.reset();
      visible = transit.frame(s);
    }
    resume(run.details);
    txt('map', 'Colony');
    txt('audio', muted ? 'Unmute' : 'Mute');
    txt('speed', speed + '×');
    $('map').onclick = () => {
      steering.clear();
      saveView();
      run.exit();
    };
    // A hosted map can only queue the same legal actions as the trail rows.
    const activeSite = (i) => running && !dialog.open && Number.isInteger(i) && i >= 0 && i < sites.length;
    window.colonyLens = {
      focus: follow,
      crew(i, delta) {
        if (!activeSite(i) || (delta !== 1 && delta !== -1)) return false;
        if ($((delta === 1 ? 'plus' : 'minus') + i).disabled) return false;
        return enqueue((delta === 1 ? 1 : 5) + i);
      },
      scout: (i) => activeSite(i) && !$('lead' + i).disabled && scout(i),
      read: () => ({ worker: view === 2.25 ? followed : null, paused, waiting, known: [0, 1, 2, 3] }),
    };
    if (typeof run.openMap === 'function') {
      const button = document.createElement('button');
      button.id = 'liveMap';
      button.textContent = 'Live map';
      button.title = 'Open the live colony map (M)';
      button.setAttribute('aria-keyshortcuts', 'M');
      button.onclick = () => {
        if (!running || dialog.open) return;
        steering.clear();
        saveView();
        run.openMap();
      };
      $('map').before(button);
      button.parentElement.style.flexWrap = 'wrap';
    }
    $('zoom').title = 'Toggle meadow (Z) or follow scout (F)';
    const enableAudio = (e) => {
      if (!e.isTrusted) return;
      soundscape.start();
      window.removeEventListener('pointerdown', enableAudio, true);
      window.removeEventListener('keydown', enableAudio, true);
    };
    window.addEventListener('pointerdown', enableAudio, true);
    window.addEventListener('keydown', enableAudio, true);
    update();
    window.focus();
    run.ready(s);
    if (s[2]) finish();
  } else {
    brief();
  }
  requestAnimationFrame(frame);
})();
