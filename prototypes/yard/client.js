const yardMotion = LawnMotion.createMotionPreference();
(() => {
  const run = window.expedition;
  const querySeed = new URLSearchParams(location.search).get('planter');
  const planter = run
    ? run.level === 5
    : querySeed !== null || document.documentElement.hasAttribute('data-planter');
  const practice = !run && document.documentElement.hasAttribute('data-crews');
  const skirmish = !run && document.documentElement.hasAttribute('data-skirmish');
  const match = skirmish && window.yardMatch;
  // The HUD, shared links and menu all use one-based numbers. Only the
  // skirmish rolls a new layout. Yard 8 is the original practice race.
  function freshSeed(previous) {
    const draw = new Uint32Array(1);
    let n;
    do {
      n = crypto.getRandomValues(draw)[0] % 999999;
    } while (n === 7 || n === previous);
    return n;
  }
  function skirmishSeed() {
    const yard = match ? match.yard : new URLSearchParams(location.search).get('yard');
    return /^[1-9][0-9]{0,5}$/.test(yard) ? Number(yard) - 1 : freshSeed(match?.seed);
  }
  const backToCampaign = match ? [['Back to campaign', match.exit, 'exitMatch']] : [];
  const victoryKey = skirmish ? 'yard-skirmish-wins-1' : practice ? 'yard-crew-wins-1' : planter ? 'yard-planter-wins-1' : 'yard-wins-1';
  const planters = [576, 584];
  const directions = ['North', 'South'];
  const $ = (id) => document.getElementById(id),
    txt = (id, v) => {
      if ($(id).textContent !== String(v)) $(id).textContent = v;
    };
  const board = $('board'),
    g = board.getContext('2d'),
    mini = $('mini'),
    m = mini.getContext('2d'),
    dlg = $('dialog');
  const clamp = (n, l, h) => Math.min(h, Math.max(l, n)),
    fmt = (n) => Math.floor(Math.ceil(n) / 60) + ':' + String(Math.ceil(n) % 60).padStart(2, '0');
  const sites = Array.from({ length: 16 }, (_, i) => 40 + 16 * i),
    names = ['Clover', 'Split plum', 'Fly', 'Caterpillar'];
  const rawSnapshot = () => {
    const p = wasm.snapshot();
    return new Float32Array(wasm.memory.buffer, p, 6848).slice();
  };
  const read = () => surfaceView(rawSnapshot());
  let s = read(),
    seed = skirmish ? skirmishSeed() : /^\d{1,6}$/.test(querySeed) ? Number(querySeed) : 7,
    known = [],
    keys = new Set(),
    orders = [],
    move = null,
    selected = -1,
    firstContact = null;
  let waiting = true,
    paused = false,
    running = false,
    speed = 1,
    muted = false,
    following = false,
    clean = false,
    worker = 0,
    dirty = true;
  let last = performance.now(),
    acc = 0,
    tip = '',
    until = 0,
    transfer = null,
    nextTransfer = 0,
    highest = 0;
  let cam = { x: 0, y: 800, w: 1200, h: 800, z: 1 },
    drag = null;
  if (run) {
    document.body.classList.add('campaignOrders');
    $('command').hidden = false;
  }
  const fieldControls = skirmish || !!run;
  const watch = fieldControls ? new CarrierWatch() : null;
  let carrierPointer = null;
  const route = fieldControls ? new ScoutPath() : null;
  const tactics = fieldControls ? new TrailSelection({
    name, known: () => known, wake: awaken,
    cue(...args) {
      dirty = true;
      cue(...args);
    },
  }) : null;
  // The camera already snaps to its target. Refresh cues even during pause
  // without changing the camera, command buffer or simulation clock.
  yardMotion.syncDocument();
  yardMotion.subscribe(() => {
    yardMotion.syncDocument();
    dirty = true;
  });
  const plan = practice ? new CrewPlan() : null;
  const crewUI = plan
    ? new CrewUI(plan, {
        state: () => s,
        name,
        log(msg) {
          dirty = true;
          log(msg);
        },
        wake() {
          awaken();
          dirty = true;
        },
      })
    : null;
  const levels = [1 / 3, 0.65, 1, 1.45, 2];
  window.state = () => s.slice();
  window.camera = () => ({ ...cam });
  try {
    if (!run) highest = Number(localStorage.getItem(victoryKey)) || 0;
  } catch {}
  // A campaign retry starts a fresh frame. Keep the audio mix outside the
  // simulation and journal, and honor a saved mute in older expeditions.
  const audioKey = 'yard-audio-1';
  const soundMix = $('soundMix');
  function applySound(remember) {
    soundscape.mix(soundMix.value);
    soundscape.mute(muted);
    txt('sound', muted ? 'Unmute' : 'Mute');
    if (remember) {
      try {
        localStorage.setItem(audioKey, JSON.stringify({ muted, mix: soundMix.value }));
      } catch {} // Standalone retries still retain the current controls in memory.
      saveView();
    }
  }
  try {
    const prefs = JSON.parse(localStorage.getItem(audioKey));
    if (['all', 'ambience', 'cues'].includes(prefs?.mix)) soundMix.value = prefs.mix;
    muted = prefs?.muted === true;
  } catch {}
  if (run?.details?.muted === true) muted = true;
  applySound(false);

  function viewport(x, y, z) {
    const w = 1200 / z,
      h = 800 / z;
    cam = { x: clamp(x, 0, 3600 - w), y: clamp(y, 0, 2400 - h), w, h, z };
    dirty = true;
  }
  // Use the same margin across each edge. Crossing between the two HUD
  // panels must not jerk the camera up and down while a worker walks past.
  function followWorker(z = cam.z) {
    const slot = 296 + 8 * worker,
      x = s[slot],
      y = s[slot + 1];
    center(x, y, z);
    const bounds = board.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const worldPerPixel = cam.h / bounds.height;
    const top =
      Math.max($('area').getBoundingClientRect().bottom, $('controls').getBoundingClientRect().bottom) -
      bounds.top;
    const bottom = bounds.bottom - $('toast').getBoundingClientRect().top;
    // The 24-unit ring also has moving ticks and a minimum screen size.
    const radius = Math.max(32 * Math.max(1, 0.78 / cam.z), worker ? 22 * worldPerPixel : 0);
    const badge = worker ? 14 * worldPerPixel : 0;
    const above = Math.min(cam.h / 2, radius + top * worldPerPixel + badge);
    const below = Math.min(cam.h / 2, radius + bottom * worldPerPixel);
    cam.x = clamp(cam.x, x + radius - cam.w, x - radius);
    cam.y = clamp(cam.y, y + below - cam.h, y - above);
  }
  function center(x, y, z = cam.z) {
    viewport(x - 600 / z, y - 400 / z, z);
  }
  function pan(x, y) {
    following = false;
    center(x, y);
  }
  function zoom(dir, u = 0.5, v = 0.5) {
    const z = levels[clamp(levels.indexOf(cam.z) + dir, 0, levels.length - 1)];
    if (following) followWorker(z);
    else
      center(cam.x + cam.w * u + ((0.5 - u) * 1200) / z, cam.y + cam.h * v + ((0.5 - v) * 800) / z, z);
  }
  function log(msg) {
    txt('log', fmt(Math.floor(s[0])) + ' · ' + msg);
  }
  function cue(msg, sound = 'found', duration = 3) {
    log(msg);
    tip = msg;
    until = s[0] + duration;
    soundscape.cue(sound);
  }
  function show(title, sub, html, buttons) {
    keys.clear();
    txt('title', title);
    txt('eyebrow', sub);
    $('copy').innerHTML = html;
    $('actions').replaceChildren();
    for (const [label, fn, id] of buttons) {
      const b = document.createElement('button');
      if (id) b.id = id;
      b.textContent = label;
      if (!$('actions').childElementCount) b.className = 'main';
      b.onclick = fn;
      $('actions').append(b);
    }
    if (!dlg.open) dlg.showModal();
  }
  function newYard(label) {
    return skirmish
      ? [label, () => start(freshSeed(seed)), 'freshYard']
      : [label, () => brief(seed + 1)];
  }
  function chooseYard() {
    const form = document.createElement('form');
    form.id = 'chooseYard';
    form.innerHTML =
      '<label for="yardNumber">Yard number</label>' +
      '<input id="yardNumber" required pattern="[1-9][0-9]{0,5}" placeholder="1–999999" title="Enter a yard from 1 to 999999">' +
      '<button type="submit">Play yard</button>';
    form.onsubmit = (event) => {
      event.preventDefault();
      start(Number($('yardNumber').value) - 1);
    };
    const starts = document.createElement('div');
    starts.id = 'decisionStarts';
    starts.setAttribute('aria-label', 'Practice a decision');
    drills.forEach((scene, index) => {
      const button = document.createElement('button');
      button.id = 'drill' + (index + 1);
      button.textContent = (scene.title || 'Settle ' + (index + 1)) + ' · ' + fmt(scene.at / 30);
      button.onclick = () => start(scene.yard - 1, scene);
      starts.append(button);
    });
    $('copy').append(form, starts);
  }
  function close() {
    last = performance.now();
    dlg.close();
    dirty = true;
  }
  function reset(n) {
    aim = -1;
    aimedPoint = null;
    tactics?.reset();
    watch?.reset();
    route?.reset();
    plan?.reset();
    seed = n;
    if (skirmish) {
      if (match) match.seed = seed;
      wasm.reset_skirmish(seed);
      if (!drill) match?.begin?.(seed);
    } else if (planter) wasm.reset_planter(seed);
    else wasm.reset(seed);
    s = read();
    selected = -1;
    firstContact = null;
    known = [];
    orders = [];
    move = null;
    transfer = null;
    nextTransfer = 0;
    $('scroll').replaceChildren();
    $('fallback').innerHTML = '<option value="-1">Keep workers</option>';
    tip = '';
    until = 0;
    paused = false;
    following = false;
    worker = 0;
    running = false;
    waiting = true;
    acc = 0;
    keys.clear();
    drag = null;
    center(s[27], s[28], 1);
    discover();
    log('Your first order starts both colonies.');
    update();
  }
  let drill = null;
  function start(n, scene = null) {
    drill = scene;
    reset(n);
    close();
    running = true;
    if (run) return;
    if (drill) {
      // Reconstruct discovery order and last sightings from each legal view.
      // Skip playback sounds, notifications and UI work until takeover.
      const seen = new Set();
      playOpening(drill, wasm, () => {
        s = read();
        if (tactics.observe(s) && firstContact === null) firstContact = s[0];
        for (const i of sites.keys()) if (s[sites[i] + 4]) seen.add(i);
      });
      discover([...seen]);
      waiting = false;
      paused = true;
      if (drill.camera) center(...drill.camera);
      else center(1800, 1200, levels[0]);
      log(drill.message || 'Practice · Found a second nest or keep the crew at home?');
      update();
      // The opening can reveal enough food to overflow the list. Keep
      // the prompt's named patch visible without moving it on later orders.
      if (known.includes(drill.focusFood))
        $('site' + drill.focusFood).scrollIntoView({ block: 'center' });
    } else if (tactics) {
      following = true;
      followWorker();
    }
    soundscape.start();
    soundscape.pause(paused);
    soundscape.cue('mark');
  }
  // Only the Rust input stream advances the world. Pending commands and the
  // second half of an automatic transfer still belong to the next tick.
  function saveView() {
    if (!run || !running) return;
    run.view(viewDetails());
  }
  function viewDetails() {
    return {
      speed,
      paused,
      muted,
      waiting,
      cam: { ...cam },
      following,
      worker: following ? worker : null,
      selected,
      known: known.slice(),
      firstContact,
      fallback: Number($('fallback').value),
      orders: orders.slice(),
      move: move && move.slice(),
      acc,
      fieldOrders: tactics.save(s),
      scoutPath: route.save(),
      carrierWatch: watch.save(s),
      clean,
      nextTransfer,
      transfer: transfer && { ...transfer },
    };
  }
  function ownWorker(id) {
    return Number.isInteger(id) && id >= 0 && id < 16 && id < s[9] && s[302 + 8 * id] === 1;
  }
  function clearInput() {
    keys.clear();
    if (drag?.box) dirty = true;
    if (drag && board.hasPointerCapture(drag.id)) board.releasePointerCapture(drag.id);
    drag = null;
  }
  function mountLens() {
    const open = () => running && !s[2] && !dlg.open;
    // Use the row controls so map orders have exactly the same availability,
    // buffering and pause semantics as an order issued on the field.
    function press(prefix, i) {
      if (!open() || !known.includes(i)) return false;
      const button = $(prefix + i);
      if (button.disabled) return false;
      const count = orders.length;
      button.click();
      return prefix === 'send' || orders.length > count;
    }
    window.colonyLens = {
      focus(id) {
        if (!open() || !ownWorker(id)) return false;
        clearInput();
        worker = id;
        following = true;
        followWorker(2);
        saveView();
        return true;
      },
      crew(i, delta) {
        if (delta !== 1 && delta !== -1) return false;
        return press(delta === 1 ? 'plus' : 'minus', i);
      },
      scout(i) {
        return press('send', i);
      },
      read() {
        return { worker: following ? worker : null, paused, waiting, known: known.slice() };
      },
    };
    const host = run || match;
    if (typeof host?.openMap !== 'function') return;
    const button = document.createElement('button');
    button.id = 'liveMap';
    button.textContent = 'Live map';
    button.title = 'Open the live colony map · M';
    button.setAttribute('aria-keyshortcuts', 'M');
    button.onclick = () => {
      if (!open()) return;
      clearInput();
      saveView();
      host.openMap();
    };
    $('new').before(button);
  }
  function restoreView(d, resume, rate) {
    if (resume) {
      waiting = false;
      paused = true;
      // Keep discovery numbering, but only show sites in this seat's view.
      const order = Array.isArray(d.known) ? d.known.slice(0, sites.length) : [];
      discover(order.filter((i) => Number.isInteger(i) && i >= 0 && i < sites.length));
      if (Number.isFinite(d.firstContact)) firstContact = clamp(d.firstContact, 0, s[0]);
      if (Number.isFinite(d.acc) && d.acc >= 0 && d.acc < 1) acc = d.acc;
      if (Number.isInteger(d.nextTransfer)) nextTransfer = clamp(d.nextTransfer, 0, s[30] + 30);
      if (known.includes(d.transfer?.from) && known.includes(d.transfer?.to))
        transfer = { from: d.transfer.from, to: d.transfer.to };
      log('Expedition restored · Press Space to resume.');
    }
    tactics.restore(s, d.fieldOrders);
    route.restore(s, d.scoutPath);
    if (d.clean === true) $('cleanView').click();
    if (known.includes(d.selected)) selected = d.selected;
    if (known.includes(d.fallback)) $('fallback').value = String(d.fallback);
    if (Array.isArray(d.orders))
      orders = d.orders
        .slice(0, 40)
        .filter(
          (a) =>
            a === 33 ||
            (Number.isInteger(a) && a >= 1 && a <= 32 && known.includes((a - 1) % 16)) ||
            (planter && (a === 34 || a === 35) && s[planters[a - 34]] === 1),
        );
    if (Array.isArray(d.move) && d.move.length === 2 && d.move.every(Number.isInteger))
      move = d.move.some((n) => n < 0)
        ? [-1, -1]
        : [Math.min(d.move[0], 3600), Math.min(d.move[1], 2400)];
    if (!move && !route.length && !route.inFlight) watch.restore(s, d.carrierWatch);
    if (!resume && d.paused === true) paused = true;
    if (!resume && (d.waiting === false || move || orders.length || route.length || tactics.batch || watch.active)) {
      waiting = false;
      paused = true;
    }
    const c = d.cam;
    if (levels.includes(c?.z) && Number.isFinite(c.x) && Number.isFinite(c.y)) viewport(c.x, c.y, c.z);
    following = d.following === true;
    if (following && ownWorker(d.worker)) worker = d.worker;
    speed = [0.5, 1, 2].includes(rate) ? rate : 1;
    txt('speed', speed + '×');
    soundscape.pause(paused);
    update();
    if (following) followWorker();
  }
  function mount() {
    start(run.seed);
    if (run.tick) {
      run.replay(wasm);
      s = read();
    }
    restoreView(run.details ?? {}, run.tick > 0, run.speed);
    txt('new', 'Colony');
    $('new').onclick = () => {
      saveView();
      running = false;
      run.exit();
    };
    $('reset').onclick = () => {
      applySound(true);
      running = false;
      run.retry();
    };
    mountLens();
    window.focus();
    run.ready(s);
    saveView();
  }
  function brief(n = seed) {
    if (tactics) return start(n);
    reset(n);
    if (planter)
      return show(
        practice ? 'The planters · Crew test' : 'The planters',
        'Backyard   /   Yard ' + (seed + 1) + '   ·   ' + fmt(s[1]),
        (practice
          ? '<p><b>Try a crew order.</b> Start in Manual, then switch modes under the map. Set a crew size once or keep a trail staffed while you scout. Use + or − to take that trail back.</p>'
          : '') +
          `<p>Beat the reds to <b>${s[8]} broods</b>, <span class="gold">${s[5]} sugar</span> and <span class="pink">${s[6]} protein</span>. Keep your workers close or risk a second nest to shorten your busiest trails.</p>
        <p><b>Explore the middle of the yard.</b> Find a planter, then choose <b>Found here</b> to send ${s[563]} workers with ${s[560]} sugar and ${s[561]} protein. The first colony to arrive claims it. If the reds get there first or tie you, your workers walk home empty.</p>
        <p class="note">Both nests share a pantry. You can win from home alone. On new maps the richest food may be at the edges.</p>`,
        [
          ['Explore →', () => start(n), 'begin'],
          ['New yard', () => brief(n + 1)],
          ['Guide', () => guide(() => brief(n))],
        ],
      );
    show(
      'Into the backyard',
      'Expedition   /   Yard ' + (seed + 1) + '   ·   ' + fmt(s[1]),
      '<p>Your colony knows one clover patch. Somewhere beyond it, the reds are hunting for the same food. <b>Both nests start on your first order.</b></p>' +
        '<p>Click the clover to lead your first trail. Then push into the dark with <b>WASD</b> or a click. Your scout can find richer food toward the middle. Press <b>Space</b> to pause and plan.</p>' +
        '<p>Be first to raise <b>' +
        s[8] +
        ' broods</b> and still have <span class="gold">' +
        s[5] +
        ' sugar</span> and <span class="pink">' +
        s[6] +
        ' protein</span>. Your home patch alone cannot feed that many.</p>' +
        '<p class="note">Click the field map to look around. Press F to follow your scout. A remembered patch may already be empty. Learn at ½× opens a gentler map, Yard 44.' +
        (highest ? ' · ' + highest + ' wins' : '') +
        '</p>',
      [
        ['Explore →', () => start(n), 'begin'],
        [
          'Learn at ½×',
          () => {
            speed = 0.5;
            txt('speed', '½×');
            start(43);
          },
          'learn',
        ],
        ['New yard', () => brief(n + 1)],
        ['Guide', () => guide(() => brief(n))],
      ],
    );
  }
  function guide(back = close) {
    show(
      tactics && planter ? 'The race for the planters' : 'Out on the lawn',
      'Field guide   /   Exploration',
      (tactics
        ? '<p><b>Win the yard.</b> Raise three broods and stock ' + s[5] + ' sugar and ' + s[6] + ' protein before red. WASD skirts known food. Click a patch to collect it. Your scout carries a load home before accepting the next trip.</p>' +
          '<p><b>Plan a search.</b> Shift-click open ground to queue up to eight stops. The scout finishes its trip first. Shift-click food sends a worker instead. Take over with WASD or click a new destination. Esc cancels a crew order first, then clears waiting stops.</p>' +
          '<p><b>Track a carrier.</b> While a loaded red is visible, press L to send your scout after it. You give up scouting elsewhere. The scout stops if it loses the trail. Steer, click a destination or press L again to take over.</p>' +
          '<p><b>Select several trails.</b> Drag a box around workers or press Shift+Q for all working trails on screen. Each ringed crew includes the whole trail. Click or right-click food to redirect the group. Middle-drag or hold Alt while dragging to pan.</p>' +
          '<p><b>Split a trail.</b> Select one trail, then use the − and + beside Select trail or the bracket keys [ ] to choose how many workers move. Hover over food to preview both assignments. Your carriers finish their trips first.</p>' +
          '<p><b>Move a crew.</b> Click a working ant or press Q to cycle staffed trails. Click a different food source or its name. X recalls the selected crew. Escape cancels remaining changes. Workers finish their trips. One assignment moves every half second. With no selection, right-click food to add one worker.</p>' +
          '<details><summary>Field note · Can ants read a rival’s trail?</summary><p class="note">A scent trail can give away a food source. In a lab test, black garden ants followed a mix of six species’ trail scents farther than their own scent alone. In this yard you follow a visible carrier. Lose sight of it and your scout stops. Try the same sighting twice. What did you miss while following?</p></details>' +
          '<p><b>Watch red.</b> Chevrons show facing. A double mark means a rival is near stocked food on a trail you are using. Press R to inspect a sighting for up to 15 seconds. Trail a carrier to an entrance. Counts at the red nest cover only nearby ants in sight.</p>' +
          '<p><b>Clean view.</b> Press V to hide routes, labels and chevrons. A pale ring marks your destination. Press V again to restore the overlays.</p>'
        : '') +
        '<p><b>Explore.</b> Click open ground or steer with WASD. Use arrow keys to pan. The wheel changes scale. F follows the scout. Click the field map to look ahead without revealing new ground.</p>' +
        '<p><b>Read the map.</b> Gold circles mean sugar. Pink diamonds mean protein. Hollow marks are memories. Only your ants reveal current stock and passing reds. Click a food name to locate it when no trail is selected.</p>' +
        '<p><b>Recruit.</b> Click food or ↗ to lead a trip. A first delivery calls up to two workers. Shift-click a food source or use + to send a worker directly. Use − to recall one. If all are assigned, + borrows from the largest other party. Trips finish before reassignment.</p>' +
        (skirmish ? '' : practice
          ? '<p><b>Crew orders.</b> Manual sends one worker at a time. Bulk adjusts one trail once with the workers free now. Hold refills a crew when new workers arrive. Neither helper pulls workers from another route. They adjust one assignment per half second.</p><p><b>Change your mind.</b> A direct + or − releases only that trail. Release keeps its workers. Zero recalls them after their trips. Switching modes cancels all plans. Stale sightings can still attract workers until an ant spots the empty patch. Watch sugar when new workers go to protein.</p>'
          : '<p><b>Delegate.</b> Choose a known fallback under Empty trails to move crews from depleted fruit and insects, one worker per second. Clover grows back slowly. Other sources can be picked clean by either colony.</p>') +
        '<p><b>Grow.</b> B spends ' +
        s[15] +
        ' sugar and ' +
        s[16] +
        ' protein. Nursing takes ' +
        s[14] +
        ' seconds. Two new workers help forage but increase upkeep. Twenty seconds at zero sugar ends a colony.</p>' +
        (planter
          ? `<p><b>Expand or stay.</b> Scout the middle for planters. Found one daughter nest by sending ${s[563]} workers, ${s[560]} sugar and ${s[561]} protein. Keep ${s[562]} sugar in reserve. Workers finish their trips first. If the reds arrive first, you lose the provisions. On a tie both crews retreat empty.</p>
        <p><b>Two nests, one pantry.</b> Shorter return trips can repay the cost if food remains near the new nest. You can also win by investing everything at home. Press 1 or 2 to inspect a known planter, G to locate the caravan or daughter, H for home.</p>
        <details><summary>Field note · How does a new nest begin?</summary>
          <p class="note">European red ant colonies (<i>Myrmica rubra</i>) can spread by budding. A queen and workers move together. Black garden ant queens (<i>Lasius niger</i>) start without workers. Both sides use budding here so you can compare routes. The shared pantry and costs simplify real colony life.</p>
        </details>`
          : ''),
      [['Back', back]],
    );
  }
  function finish() {
    running = false;
    // The historical recording checksum includes all original Rust slots.
    // No rendering or player controls consume this raw snapshot.
    if (run) return run.finish(rawSnapshot());
    if (match) match.closeMap();
    const won = s[2] === 1;
    if (won && !drill && (!match?.recordWin || match.recordWin())) {
      try {
        // A second tab may have completed a different race since launch.
        highest = Math.max(highest, Number(localStorage.getItem(victoryKey)) || 0);
      } catch {}
      highest++;
      try {
        localStorage.setItem(victoryKey, String(highest));
      } catch {}
    }
    const spent = known
      .filter((i) => s[sites[i] + 12] > 0)
      .sort((i, j) => s[sites[j] + 12] - s[sites[i] + 12]);
    const best = spent[0];
    const why = won
      ? s[7] >= s[8] && s[3] >= s[5] && s[4] >= s[6]
        ? 'You finished the nursery and stocked the nest first.'
        : 'The reds ran out of sugar.'
      : [
          '',
          '',
          'Dusk fell before either colony was ready.',
          'Your colony spent twenty seconds without sugar.',
          'The reds finished their nursery and gathered the reserves first.',
          'Both colonies reached the goal together.',
        ][s[2]];
    const hint =
      s[7] < s[8]
        ? 'Search for pink food near the middle. Assign workers with + while your scout keeps exploring.'
        : 'Look for plum. A long trail to rich fruit can pay more than waiting at the clover.';
    show(
      won
        ? 'The yard is yours.'
        : s[2] === 5
          ? 'A dead heat.'
          : s[2] === 4
            ? 'The reds win.'
            : 'A lean season.',
      'Yard ' + (seed + 1) + '   /   ' + fmt(s[0]) + ' elapsed',
      '<p>' +
        why +
        '</p><p><b>' +
        s[7] +
        ' broods</b> · ' +
        s[3] +
        ' sugar · ' +
        s[4] +
        ' protein</p>' +
        '<p>You charted ' +
        Math.round(100 * s[29]) +
        '% of the backyard, found ' +
        known.length +
        ' food patches and supplied the nest from ' +
        spent.length +
        '. ' +
        (firstContact === null
          ? 'You never saw the reds.'
          : 'First contact came at ' + fmt(firstContact) + '.') +
        '</p>' +
        (best !== undefined
          ? '<p class="note">Your busiest trail was ' +
            name(best) +
            ' with ' +
            s[sites[best] + 12] +
            ' delivered.</p>'
          : '') +
        '<p>' +
        (planter
          ? expeditionResult(won)
          : won
            ? 'Try a fresh yard or replay this one with a different opening.'
            : hint) +
        '</p>',
      [
        [drill ? 'Retry decision' : 'Replay this yard', () => start(seed, drill)],
        newYard('New yard →'),
        ...backToCampaign,
      ],
    );
    if (skirmish) chooseYard();
    if (plan) {
      const cost = document.createElement('p');
      cost.className = 'note';
      cost.id = 'crewReport';
      cost.textContent = plan.summary(name);
      $('copy').append(cost);
    }
  }
  function expeditionResult(won) {
    if (s[553] === 3)
      return `You settled the ${directions[s[554]].toLowerCase()} planter at ${fmt(s[557])}. Workers delivered ${s[558]} food through the daughter nest. The expedition cost ${s[560]} sugar and ${s[561]} protein.`;
    if (s[553] === 1 || s[553] === 2)
      return 'Your expedition was still on its way when the race ended. Start earlier or keep your crew gathering supplies at home.';
    if (s[559])
      return 'The expedition was turned back at a contested planter. Next time, check the rival route or keep your provisions at home.';
    return won
      ? 'One nest was enough. Try a daughter nest while the central patches are still rich.'
      : 'You kept your workers at home. A daughter nest can shorten long trips to the middle.';
  }
  function name(i) {
    return names[s[sites[i] + 10]] + ' ' + (known.indexOf(i) + 1);
  }
  function discover(order = null) {
    for (const i of order ? [...order, ...sites.keys()] : sites.keys()) {
      const r = sites[i];
      if (!s[r + 4] || known.includes(i)) continue;
      known.push(i);
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML =
        '<button class="site" id="site' +
        i +
        '">' +
        name(i) +
        '<span id="data' +
        i +
        '"></span></button>' +
        '<button class="send" id="send' +
        i +
        '" aria-label="Scout ' +
        name(i) +
        '">↗</button>' +
        '<button id="minus' +
        i +
        '" aria-label="Recall from ' +
        name(i) +
        '">−</button>' +
        '<span class="n" id="num' +
        i +
        '"></span><button id="plus' +
        i +
        '" aria-label="Send worker to ' +
        name(i) +
        '">+</button>';
      $('scroll').prepend(row);
      crewUI?.add(i, row);
      if (tactics) {
        const site = $('site' + i);
        site.onpointerenter = site.onfocus = () => preview(i);
        site.onpointerleave = site.onblur = () => preview(-1);
      }
      $('site' + i).onclick = () => {
        if (tactics?.order(s, i)) return;
        selected = i;
        pan(s[r], s[r + 1]);
      };
      $('send' + i).onclick = () => steer(s[r], s[r + 1], i);
      $('minus' + i).onclick = () => action(17 + i);
      $('plus' + i).onclick = () => action(1 + i);
      $('fallback').add(new Option('→ ' + name(i), i));
      if (s[0] > 0 && !order) {
        cue('Found ' + name(i) + ' · ' + s[r + 2] + (s[r + 10] < 2 ? ' sugar' : ' protein'));
        $('scroll').scrollTop = 0;
      }
    }
  }
  function awaken() {
    if (waiting) {
      waiting = false;
      last = performance.now();
    }
  }
  function steer(x, y, i = -1) {
    if (!running) return;
    awaken();
    watch?.reset();
    route?.reset();
    selected = i;
    move = [Math.round(x), Math.round(y)];
    dirty = true;
    if (s[301] === 2) cue('Next trip queued · Scout returning', 'mark', 1.6);
    else soundscape.cue('mark');
  }
  function action(a) {
    if (!running || orders.length >= 40 || (a === 33 && orders.includes(33))) return;
    if (a >= 34 && (!planter || !s[planters[a - 34] + 6] || orders.some((a) => a >= 34))) return;
    awaken();
    if (plan && a >= 1 && a <= 32 && plan.release((a - 1) % 16)) {
      cue('Target released · Manual control', 'mark', 2);
    }
    if (a <= 32) tactics?.cancel();
    orders.push(a);
    dirty = true;
    soundscape.cue('mark');
  }
  function next() {
    if (transfer !== null) {
      const { from, to } = transfer;
      transfer = null;
      if (s[24] && s[sites[to] + 2]) {
        log(name(from) + ' empty → one worker to ' + name(to));
        return to + 1;
      }
      return s[24] ? from + 1 : 0;
    }
    if (orders.length) return orders.shift();
    // Pause fallback while selecting or moving a staffed trail. Leave the
    // original campaign fallback active between manual orders.
    if (skirmish || tactics?.batch || tactics?.source >= 0) return tactics.next(s);
    const to = Number($('fallback').value);
    if (to < 0 || !s[sites[to] + 2] || s[30] < nextTransfer) return 0;
    const from = known.find((i) => i !== to && s[sites[i] + 10] && s[sites[i] + 5] && !s[sites[i] + 2]);
    if (from === undefined) return 0;
    transfer = { from, to };
    nextTransfer = s[30] + 30;
    return from + 17;
  }
  const axis = (a, b) => Number(keys.has(a)) - Number(keys.has(b));
  function tick() {
    const old = s;
    let [x, y] = [-1, -1];
    if (s[301] < 2) {
      const dx = axis('d', 'a'),
        dy = axis('s', 'w');
      if (dx || dy) {
        if (tactics) [x, y] = scoutStride(s, dx, dy);
        else {
          x = clamp(s[296] + dx * 105, 8, 3592);
          y = clamp(s[297] + dy * 105, 8, 2392);
        }
        move = null;
      } else if (move) {
        [x, y] = move;
        move = null;
      } else if (watch?.active) {
        const stride = watch.next(s);
        if (stride) [x, y] = stride;
        if (!watch.active) cue(watch.reason, 'mark');
      } else if (route) {
        const leg = route.next(s);
        if (leg) [x, y] = leg;
      }
    }
    // WebAssembly coerces coordinates to i32. Log exactly those integers.
    x = Math.trunc(x);
    y = Math.trunc(y);
    // In crew tests the old two-step fallback never runs. A direct
    // worker, nursery or expedition command always owns this tick.
    const automatic = plan && !orders.length ? plan.next(s, known) : 0;
    const assigned = automatic ? plan.target((automatic - 1) % 16) : null;
    const a = plan ? orders.shift() ?? automatic : next();
    if (skirmish) {
      wasm.step_skirmish(x, y, a);
      if (!drill) match?.step?.(x, y, a);
    } else wasm.step(x, y, a);
    if (run) run.step(x, y, a);
    s = read();
    if (watch?.active && !watch.observe(s)) cue(watch.reason, 'mark');
    plan?.update(old, s, automatic);
    discover();
    for (const i of known) {
      const r = sites[i];
      if (s[r + 14] && !old[r + 14]) cue(name(i) + ' · First delivery home', 'found', 2);
      if (!s[r + 2] && old[r + 2] && s[r + 10] && s[r + 5])
        cue(name(i) + ' picked clean · Redirect workers', 'warning', 2);
    }
    const contact = tactics ? tactics.observe(s) : s[33];
    if (firstContact === null && contact) {
      firstContact = s[0];
      cue(tactics && s[31] < 0
        ? 'Red spotted · Trail a loaded red to find an entrance · R to locate'
        : 'Red ants in sight · Watch their route', 'rival');
    }
    if (old[31] < 0 && s[31] >= 0) cue('Red nest located', 'rival');
    if (!old[12] && s[12]) cue('A nurse leaves the trails', 'brood');
    if (s[7] > old[7]) cue('Two new workers · Choose their trail', 'hatch');
    if (old[3] && !s[3]) soundscape.cue('warning');
    if (planter) expeditionCue(old, a);
    if (automatic) {
      const i = (automatic - 1) % 16;
      const delta = automatic <= 16 ? '+1' : '−1';
      log(
        (plan.mode === 'bulk' ? 'Bulk' : 'Target') +
          ' · ' +
          delta +
          ' ' +
          name(i) +
          ' · ' +
          s[sites[i] + 5] +
          ' / ' +
          assigned,
      );
      crewUI.flash(i);
    }
    if (s[2]) finish();
    dirty = true;
  }
  function expeditionCue(old, action) {
    const found = planters.findIndex((r) => s[r] && !old[r]);
    if (action >= 34 && !s[553]) cue('Dispatch failed · Check supplies and planter status', 'warning');
    else if (s[553] !== old[553]) {
      if (s[553] === 1) cue('Workers are gathering at home · Provisions spent', 'mark');
      else if (s[553] === 2) cue('Caravan underway · Press G to locate', 'found');
      else if (s[553] === 3) cue('Daughter nest settled · Press G to locate', 'hatch', 5);
      else if (s[553] === 4)
        cue(
          s[planters[s[554]] + 3] === 2
            ? 'The reds got there first · Crew returning empty'
            : 'Tied at the planter · Both crews retreat empty',
          'rival',
          5,
        );
      else cue('Expedition home · Workers available again', 'mark');
    } else if (s[565] && !old[565]) cue('Rival caravan spotted · Check their route', 'rival');
    else if (found >= 0) cue(directions[found] + ' planter discovered · Inspect the site', 'found');
    else if (s[558] && !old[558]) cue('First delivery to the daughter nest', 'found');
  }
  function updatePlanters() {
    const queued = orders.find((a) => a >= 34);
    const mission = s[553];
    const expense = `${s[563]} workers · ${s[560]} sugar · ${s[561]} protein`;
    const pct = Math.round(s[564] * 100) + '%';
    const status = [
      'Optional',
      'Gathering',
      'Marching · ' + pct,
      'Settled · ' + fmt(s[557]),
      'Returning',
    ][mission];
    const knownSite = planters.some((r) => s[r]);
    const needs =
      s[3] < s[560] + s[562]
        ? `Need ${s[560] + s[562]} sugar`
        : s[4] < s[561]
          ? `Need ${s[561]} protein`
          : 'Crew busy';
    txt('dispatchStatus', queued ? 'Queued' : status);
    txt(
      'provisions',
      queued
        ? 'Orders take effect when play resumes.'
        : mission === 3
          ? `${s[558]} food delivered · Shared pantry`
          : mission === 4
            ? 'Lost the site · Provisions spent'
            : mission === 2
              ? 'Press G to locate the caravan.'
              : mission === 1
                ? 'Waiting for workers to return home.'
                : knownSite
                  ? expense
                  : 'Scout the middle for a shorter route.',
    );
    $('daughter').hidden = !mission;
    txt('daughter', mission === 3 ? 'Daughter' : 'Caravan');
    for (const [i, r] of planters.entries()) {
      const owner = s[r + 3];
      const current = s[r + 4];
      const button = $('found' + i);
      const active = mission && s[554] === i;
      const occupied =
        owner === 1
          ? 'Daughter'
          : current
            ? 'Rival nest'
            : 'Rival · ' + Math.ceil(s[0] - s[r + 5]) + 's ago';
      const age = Math.ceil(s[0] - s[r + 5]) + 's ago';
      const condition = !s[r]
        ? 'Uncharted'
        : owner
          ? occupied
          : current
            ? 'Open · in sight'
            : 'Open · ' + age;
      $('look' + i).disabled = !s[r];
      $('look' + i).classList.toggle('active', Boolean(active));
      txt(i ? 'south' : 'north', condition);
      txt(
        'found' + i,
        !s[r]
          ? 'Scout first'
          : owner
            ? 'Claimed'
            : queued
              ? queued === 34 + i
                ? 'Queued'
                : '—'
              : mission
                ? active
                  ? status
                  : '—'
                : s[r + 6]
                  ? 'Found here'
                  : needs,
      );
      button.disabled = !!queued || !s[r + 6] || orders.length >= 40;
      const why = `Send ${expense}. Keep ${s[562]} sugar in reserve. First arrival claims the planter.`;
      if (button.title !== why) button.title = why;
    }
  }
  // Hover is presentation only. It never changes a route, starts the
  // clock, stores a location in a save or reveals a hidden rival.
  let aim = -1, aimedPoint = null;
  function preview(id, point = null) {
    aimedPoint = point;
    if (aim !== id && tactics.source >= 0) dirty = true;
    aim = id;
    const picked = tactics.portion(s);
    if (picked) previewNote(picked);
  }
  function previewNote({ id, count, total }) {
    const keep = total - count;
    const from = name(id) + '  ·  ' + total + '→' + keep;
    if (aim === id) return txt('orderNote', name(id) + ' · Click again to cancel');
    if (!known.includes(aim)) return txt('orderNote', name(id) + ' · ' + keep + (keep === 1 ? ' stays' : ' stay') + ' · Choose food');
    const r = sites[aim];
    if (!tactics.available(s, aim)) return txt('orderNote', name(id) + ' · ' + name(aim) + ' empty');
    const traffic = !s[r + 11] ? ' · Seen ' + Math.ceil(s[0] - s[r + 9]) + 's ago' : s[r + 13] ? ' · ' + s[r + 13] + ' red' : '';
    txt('orderNote', from + '   /   ' + name(aim) + '  ·  ' + s[r + 5] + '→' + (s[r + 5] + count) + traffic);
  }
  function showPortion(picked) {
    const { id, total, count } = picked;
    $('crewSize').hidden = false;
    txt('crewCount', count + ' / ' + total);
    $('crewFewer').disabled = count === 1;
    $('crewMore').disabled = count === total;
    $('releaseCrew').disabled = false;
    $('pickCrew').setAttribute('aria-pressed', 'true');
    for (const i of known) $('site' + i).classList.toggle('active', id === i);
    previewNote(picked);
  }
  function markSplit() {
    const picked = tactics.portion(s);
    if (!picked) return;
    // Re-hit the last pointer position after a pan or a moving camera.
    // Sidebar focus stays attached to its named patch even off screen.
    if (aimedPoint && !drag) {
      const [u, v] = relative(aimedPoint, board);
      const id = foodAt(cam.x + u * cam.w, cam.y + v * cam.h);
      if (aim !== id) {
        aim = id;
        previewNote(picked);
      }
    }
    if (clean || !known.includes(aim) || aim === picked.id || !tactics.available(s, aim)) return;
    // Show changes at the two food sites. A straight line between them
    // would imply carriers can bypass delivery at the nest.
    for (const [i, sign, color] of [[picked.id, '−', '#ffdb82'], [aim, '+', '#94efd5']]) {
      const r = sites[i];
      const x = s[r], y = s[r + 1];
      if (x < cam.x || y < cam.y || x > cam.x + cam.w || y > cam.y + cam.h) continue;
      g.save();
      g.translate(x, y);
      g.scale(1 / cam.z, 1 / cam.z);
      const radius = Math.max(22, 50 * cam.z);
      if (!s[r + 11]) g.setLineDash([6, 4]);
      g.beginPath();
      g.arc(0, 0, radius, 0, 2 * Math.PI);
      g.lineWidth = 5;
      g.strokeStyle = '#10221e';
      g.stroke();
      g.lineWidth = 2;
      g.strokeStyle = color;
      g.stroke();
      g.setLineDash([]);
      g.translate((x > cam.x + cam.w / 2 ? -1 : 1) * (radius + 12), 0);
      g.beginPath();
      g.roundRect(-18, -12, 36, 24, 7);
      g.fillStyle = '#10221e';
      g.fill();
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = color;
      g.font = 'bold 15px system-ui';
      g.fillText(sign + picked.count, 0, 0);
      g.restore();
    }
  }
  function adjustCrew(delta) {
    if (tactics.adjust(s, delta)) dirty = true;
  }
  function update() {
    if (planter) updatePlanters();
    txt('clock', fmt(s[1] - s[0]));
    txt('pause', paused ? 'Resume' : 'Pause');
    txt('yard', 'Yard ' + (seed + 1) + ' · ' + Math.round(cam.z * 100) + '%');
    const tracking = worker ? 'Worker ' + workerNumber() : 'Scout view';
    txt('terrain', following ? tracking : cam.z === levels[0] ? 'Whole yard' : 'The backyard');
    $('follow').classList.toggle('active', following && !worker);
    $('zoomIn').disabled = cam.z === 2;
    $('zoomOut').disabled = cam.z === levels[0];
    txt('explored', Math.round(s[29] * 100) + '% charted');
    for (const [id, k, goal, goalId] of [
      ['sugar', 3, 5, 'sGoal'],
      ['protein', 4, 6, 'pGoal'],
      ['broods', 7, 8, 'bGoal'],
    ]) {
      txt(id, s[k]);
      txt(goalId, ' / ' + s[goal]);
      $(id).style.color = s[k] >= s[goal] ? 'var(--mint)' : '';
    }
    txt(
      'goal',
      planter
        ? 'Race the reds · Upkeep ' + s[23] + ' sugar/min'
        : 'Beat the reds to all three goals. Upkeep ' + s[23] + ' sugar/min.',
    );
    txt(
      'found',
      known.length + ' found' + ($('scroll').scrollHeight > $('scroll').clientHeight ? ' · Scroll' : ''),
    );
    txt('free', s[24] + ' free · ' + s[9] + ' adults');
    txt(
      'brood',
      s[7] >= s[8]
        ? 'Nursery complete'
        : s[12] === 2
          ? 'Hatching in ' + Math.ceil(s[13]) + 's'
          : s[12]
            ? 'Waiting for a nurse'
            : 'Raise brood · ' + s[15] + ' sugar + ' + s[16] + ' protein',
    );
    $('brood').disabled = !s[17] || orders.includes(33);
    const reserved = planter && s[553] && s[553] !== 3 ? s[563] : 0;
    const crew = s[9] - 1 - Number(!!s[12]) - reserved;
    for (const i of known) {
      const r = sites[i];
      txt(
        'data' + i,
        s[r + 2] +
          ' ' +
          (s[r + 10] < 2 ? 'sugar' : 'protein') +
          (s[r + 11]
            ? s[r + 13]
              ? ' · ' + s[r + 13] + ' red'
              : ' · in sight'
            : ' · ' + Math.ceil(s[0] - s[r + 9]) + 's ago'),
      );
      $('site' + i).classList.toggle('active', selected === i);
      txt('num' + i, s[r + 5]);
      $('minus' + i).disabled = !s[r + 5];
      $('plus' + i).disabled = (!s[r + 2] && s[r + 10] !== 0) || s[r + 5] >= crew;
    }
    crewUI?.render(s);
    if (tactics) {
      if (!tactics.portion(s)) $('crewSize').hidden = true;
      tactics.update(s, route?.length);
    }
    if (watch) {
      const button = $('shadow');
      button.disabled = !watch.active && !watch.available(s);
      button.setAttribute('aria-pressed', String(watch.active));
      txt('shadow', watch.active ? 'Stop tracking (L)' : 'Track carrier (L)');
      if (watch.active && tactics.source < 0 && !tactics.batch)
        txt('orderNote', 'Following red · WASD takes over · F to see your scout');
      else if (!button.disabled && tactics.source < 0 && !tactics.batch && !route.length && !watch.active)
        txt('orderNote', 'Right-click a carrier to follow · L nearest');
    }
    const contest = known.find((i) => liveContest(s, sites[i]));
    const report = tactics?.report(s);
    const alert = planter && s[565]
      ? 'Rival caravan in sight'
      : s[33] && contest !== undefined
        ? 'Reds at ' + name(contest)
        : tactics
          ? report?.text
          : s[33] && s[33] + ' red ant' + (s[33] === 1 ? '' : 's') + ' in sight';
    txt('alert', alert ? alert + (tactics ? ' · Locate (R)' : ' · Locate →') : '');
    txt(
      'tip',
      known.length === 1
        ? 'Click clover to recruit. Scout into the dark to find protein.'
        : 'Click a name to locate. Shift-click food or use + to send a worker. ↗ sends your scout.',
    );
    let hint = waiting
      ? route ? 'WASD to scout · Shift-click ground to plan a search'
        : tactics ? 'WASD to scout · Click clover to lead a food run' : 'Click clover or explore the dark to begin'
      : !s[3]
        ? 'Starving · Get sugar home within ' + Math.ceil(s[11]) + 's'
        : s[0] < until
          ? tip
          : s[17]
            ? 'Brood available · Press B to invest'
            : !known.some((i) => s[sites[i] + 10] >= 2)
              ? 'Scout for protein · Try the center of the yard'
              : s[24]
                ? 'Assign free workers with +'
                : s[301] === 2
                  ? 'Scout returning · Click to queue its next trip'
                  : 'Explore new ground or contest the red trails';
    if (paused) hint = drill && s[30] === drill.at && !orders.length && !watch.active && !tactics.batch && !move
      ? (drill.prompt || 'Settle south or keep gathering?') + ' · Space to resume'
      : 'Paused · Give orders, then press Space';
    if (paused && drill && tactics.source >= 0)
      hint = 'Choose food for this crew · Esc to clear selection';
    $('toast').classList.toggle('decision', !!drill && paused && s[30] === drill.at);
    txt('toast', hint);
  }
  const liveWorkers =
    typeof createYardRenderer === 'function'
      ? createYardRenderer(() => (dirty = true))
      : drawAnts;
  const objects = typeof nestTile !== 'undefined'
    ? (g, s, t, cam, selected) => drawObjects(g, s, t, cam, selected, nestTile)
    : drawObjects;
  const cleanPainters = [
    drawTerrain,
    (g, s, t, cam, selected) => drawPlanter(g, s, t, cam, selected, true),
    objects,
    liveWorkers,
    drawFog,
    (g, s, t, cam) => drawDestination(g, s, cam),
  ];
  const painters = planter
    ? [
        drawTerrain,
        drawPlanter,
        drawRoutes,
        objects,
        ...(tactics ? [(g, s, t, cam) => drawContact(g, s, cam)] : []),
        liveWorkers,
        drawFog,
        drawLabels,
        drawPlanterLabels,
      ]
    : [drawTerrain, drawRoutes, objects, ...(tactics ? [(g, s, t, cam) => drawContact(g, s, cam)] : []), liveWorkers, drawFog, drawLabels];
  function workerNumber() {
    return String(worker).padStart(2, '0');
  }
  // Draw in CSS pixels above terrain labels, even for an idle worker in
  // a cluster or a nurse currently inside the nest.
  function drawWorkerLock() {
    const slot = 296 + 8 * worker;
    const pixel = cam.w / board.clientWidth;
    const radius = Math.max(18, (25 * Math.max(1, 0.78 / cam.z)) / pixel);
    g.save();
    g.translate(s[slot], s[slot + 1]);
    g.scale(pixel, pixel);
    g.beginPath();
    g.arc(0, 0, radius, 0, 2 * Math.PI);
    g.lineWidth = 5;
    g.strokeStyle = '#0e211e';
    g.stroke();
    g.lineWidth = 2;
    g.strokeStyle = '#94efd5';
    g.stroke();
    g.beginPath();
    g.arc(0, -radius, 12, 0, 2 * Math.PI);
    g.fillStyle = '#0e211e';
    g.fill();
    g.stroke();
    g.fillStyle = '#fff7e1';
    g.font = 'bold 13px system-ui';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(workerNumber(), 0, -radius);
    g.restore();
  }
  function draw() {
    const w = Math.round(board.clientWidth * Math.min(devicePixelRatio, 2)),
      h = Math.round((w * 2) / 3);
    if (w !== board.width) {
      board.width = w;
      board.height = h;
    }
    const { x, y } = cam;
    g.setTransform(w / cam.w, 0, 0, h / cam.h, (-x * w) / cam.w, (-y * h) / cam.h);
    // The terrain is bounded. Clear the previous frame from any safe margin
    // outside the yard, leaving the worker and its selection ring intact.
    if (x < 0 || y < 0 || x + cam.w > 3600 || y + cam.h > 2400) {
      g.fillStyle = '#112320';
      g.fillRect(x, y, cam.w, cam.h);
    }
    if (field.naturalWidth) {
      for (const f of clean ? cleanPainters : painters) {
        g.save();
        f(g, s, s[0], cam, selected);
        g.restore();
      }
    }
    if (!clean) route?.draw(g, s, cam, move);
    if (tactics && !clean) {
      const report = tactics.report(s);
      if (!watch.active) drawSighting(g, report, cam);
      if (tactics.source < 0 && watch.available(s))
        drawCarriers(g, cam, watch.carriers(s, true), carrierAtPointer(), watch.active ? watch : null, report, s[30]);
    }
    tactics?.draw(g, s, cam);
    if (tactics && tactics.source >= 0) markSplit();
    if (watch?.active && !clean) {
      // observe() already matched this tick against live, unambiguous sightings.
      g.save();
      g.lineWidth = 2.5 / cam.z;
      g.strokeStyle = '#ffae86';
      g.setLineDash([7 / cam.z, 4 / cam.z]);
      g.beginPath();
      g.arc(watch.x, watch.y, Math.max(26, 16 / cam.z), 0, 2 * Math.PI);
      g.stroke();
      g.restore();
    }
    if (drag?.box && drag.panned) {
      const [u, v, w, h] = boxBounds(drag);
      g.save();
      g.fillStyle = '#98ffce23';
      g.fillRect(u, v, w - u, h - v);
      for (const [color, width] of [['#061d17', 4], ['#a4ffd8', 2]]) {
        g.strokeStyle = color;
        g.lineWidth = width * cam.w / board.clientWidth;
        g.strokeRect(u, v, w - u, h - v);
      }
      g.restore();
    }
    if (following && worker && board.clientWidth) drawWorkerLock();
    drawMini(m, s, cam);
    if (planter) drawPlanterMini(m, s, cam);
  }
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.5);
    last = now;
    if (running && !dlg.open) {
      if (!paused && !waiting) {
        acc += dt * 30 * speed;
        while (running && acc >= 1) {
          tick();
          acc--;
        }
      }
      const dx = axis('arrowright', 'arrowleft'),
        dy = axis('arrowdown', 'arrowup');
      if (dx || dy) pan(cam.x + cam.w * (0.5 + dt * dx), cam.y + cam.h * (0.5 + dt * dy));
    }
    if (dirty) {
      update();
      if (following && !(drag?.box && drag.panned)) followWorker();
      draw();
      dirty = false;
      saveView();
    }
    requestAnimationFrame(frame);
  }
  function relative(e, canvas) {
    const b = canvas.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
  }
  // Measure in viewport coordinates until release. The clamped edges prevent
  // pointer capture outside the board from selecting off-screen workers.
  function boxBounds(d) {
    const r = board.getBoundingClientRect();
    const x = (p) => cam.x + cam.w * clamp((p - r.left) / r.width, 0, 1);
    const y = (p) => cam.y + cam.h * clamp((p - r.top) / r.height, 0, 1);
    return [x(d.x), y(d.y), x(d.endX), y(d.endY)];
  }
  function selectBox(bounds) {
    if (!tactics.box(s, ...bounds)) cue('No working trail here · Select ants carrying or seeking food', 'mark');
    dirty = true;
  }
  board.onpointerdown = (e) => {
    if (drag || (e.button !== 0 && !(fieldControls && e.button === 1))) return;
    if (e.button === 1) e.preventDefault();
    hoverCarrier(null);
    board.setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      panOnly: e.button === 1 || (fieldControls && e.altKey),
      box: fieldControls && e.button === 0 && !e.altKey,
      x: e.clientX,
      y: e.clientY,
      cx: cam.x + cam.w / 2,
      cy: cam.y + cam.h / 2,
      panned: false,
    };
  };
  function foodAt(x, y) {
    const label = clean ? -1 : labelHit(x, y, cam);
    return label >= 0 ? label :
      known.find((j) => Math.hypot(x - s[sites[j]], y - s[sites[j] + 1]) <= 72) ?? -1;
  }
  function carrierAtPointer() {
    if (!watch || !carrierPointer || !running || tactics.source >= 0 || clean) return null;
    const [u, v] = relative(carrierPointer, board);
    return watch.hit(s, cam.x + u * cam.w, cam.y + v * cam.h, cam.z, true);
  }
  function hoverCarrier(e) {
    if (!watch) return;
    const before = carrierAtPointer();
    carrierPointer = e && { clientX: e.clientX, clientY: e.clientY };
    const after = carrierAtPointer();
    if (before?.x !== after?.x || before?.y !== after?.y) dirty = true;
  }
  board.onpointerleave = () => {
    hoverCarrier(null);
    if (tactics) preview(-1);
  };
  board.onpointermove = (e) => {
    if (!drag) hoverCarrier(e);
    if (tactics && !drag && tactics.source >= 0) {
      const [u, v] = relative(e, board);
      preview(foodAt(cam.x + u * cam.w, cam.y + v * cam.h), { clientX: e.clientX, clientY: e.clientY });
    }
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 5) drag.panned = true;
    if (drag.box && drag.panned) {
      drag.endX = e.clientX;
      drag.endY = e.clientY;
      dirty = true;
    } else if (drag.panned)
      pan(drag.cx - (dx * cam.w) / board.clientWidth, drag.cy - (dy * cam.h) / board.clientHeight);
  };
  board.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    const gesture = drag;
    drag = null;
    const rect = board.getBoundingClientRect();
    if (e.clientX >= rect.left && e.clientX < rect.right && e.clientY >= rect.top && e.clientY < rect.bottom)
      hoverCarrier(e);
    if (gesture.box && (gesture.panned || Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) > 5)) {
      selectBox(boxBounds({ ...gesture, endX: e.clientX, endY: e.clientY }));
      return;
    }
    if (gesture.panned || gesture.panOnly) return;
    const [u, v] = relative(e, board),
      x = cam.x + u * cam.w,
      y = cam.y + v * cam.h;
    const i = foodAt(x, y);
    if (i < 0 && (x < 0 || y < 0 || x > 3600 || y > 2400)) return;
    if (tactics && !e.shiftKey) {
      if (i >= 0 && tactics.order(s, i)) return;
      if (i < 0) {
        const crew = tactics.hit(s, x, y, cam.z);
        if (crew >= 0) return tactics.pick(s, crew);
      }
    }
    if (i < 0 && e.shiftKey && route && running) {
      if (route.append(x, y)) {
        watch.reset();
        awaken();
        soundscape.cue('mark');
      } else cue('Route full · Up to eight waiting waypoints', 'warning');
      dirty = true;
      return;
    }
    if (i >= 0 && e.shiftKey) {
      if (!$('plus' + i).disabled) {
        action(i + 1);
        selected = i;
        cue('Sending a worker to ' + name(i), 'mark', 1.2);
      }
    } else if (i >= 0) steer(s[sites[i]], s[sites[i] + 1], i);
    else steer(x, y);
  };
  if (tactics) {
    $('alert').title = 'Center on red or the last sighting within 15 seconds (R)';
    $('alert').setAttribute('aria-keyshortcuts', 'R');
    tactics.showPortion = showPortion;
    $('crewFewer').onclick = () => adjustCrew(-1);
    $('crewMore').onclick = () => adjustCrew(1);
    $('pickCrew').onclick = () => {
      tactics.pick(s);
      // Keep the destination under the pointer. The order strip names the selected trail.
    };
    $('releaseCrew').onclick = () => tactics.order(s, -1);
    $('cleanView').onclick = () => {
      clean = !clean;
      document.body.classList.toggle('clean', clean);
      $('cleanView').classList.toggle('active', clean);
      $('cleanView').setAttribute('aria-pressed', String(clean));
      dirty = true;
    };
    board.oncontextmenu = (e) => {
      e.preventDefault();
      const [u, v] = relative(e, board);
      const x = cam.x + u * cam.w, y = cam.y + v * cam.h;
      const i = foodAt(x, y);
      if (running && tactics.source < 0 && watch.startAt(s, watch.hit(s, x, y, cam.z, !clean))) {
        beginPursuit();
        return;
      }
      if (i >= 0 && tactics.order(s, i)) return;
      if (i >= 0) $('plus' + i).click();
    };
  }
  board.onpointercancel = board.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) {
      drag = null;
      dirty = true;
    }
  };
  board.onwheel = (e) => {
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1 : -1, ...relative(e, board));
  };
  function look(e) {
    const [u, v] = relative(e, mini);
    pan(u * 3600, v * 2400);
  }
  mini.onpointerdown = (e) => {
    mini.setPointerCapture(e.pointerId);
    look(e);
  };
  mini.onpointermove = (e) => {
    if (mini.hasPointerCapture(e.pointerId)) look(e);
  };
  $('zoomIn').onclick = () => zoom(1);
  $('zoomOut').onclick = () => zoom(-1);
  $('follow').onclick = () => {
    following = !following || worker !== 0;
    worker = 0;
    if (following) followWorker(Math.max(1, cam.z));
    else viewport(cam.x, cam.y, cam.z);
    dirty = true;
  };
  $('home').onclick = () => {
    following = false;
    center(s[27], s[28], 1);
  };
  if (planter) {
    document.title = practice ? 'Lawn of the Ants · Crew test' : 'Lawn of the Ants · The planters';
    document.body.classList.add('expanding');
    $('planters').hidden = false;
    txt('chapter', skirmish ? 'Skirmish' : practice ? 'Crew test' : 'The planters');
    txt('home', 'Home');
    $('daughter').onclick = () => {
      if (s[553]) {
        following = false;
        center(s[555], s[556], 1);
      }
    };
    for (const [i, r] of planters.entries()) {
      $('look' + i).onclick = () => {
        if (s[r]) {
          following = false;
          center(s[r + 1], s[r + 2], 1);
        }
      };
      $('found' + i).onclick = () => action(34 + i);
    }
  }
  $('brood').onclick = () => action(33);
  $('alert').onclick = () => {
    if (planter && s[565]) return pan(s[566], s[567]);
    const site = known.find((i) => liveContest(s, sites[i]));
    if (site !== undefined) {
      pan(s[sites[site]], s[sites[site] + 1]);
      return;
    }
    if (tactics) {
      const report = tactics.report(s);
      if (report) pan(report.x, report.y);
      return;
    }
    for (let r = 424; r < 552; r += 8)
      if (s[r + 6]) {
        pan(s[r], s[r + 1]);
        return;
      }
  };
  $('fallback').onchange = () => {
    dirty = true;
    log(
      $('fallback').value === '-1'
        ? 'Workers keep their assignments.'
        : 'Depleted trails will switch to ' + name(Number($('fallback').value)) + '.',
    );
  };
  $('pause').onclick = () => {
    paused = !paused;
    last = performance.now();
    soundscape.pause(paused);
    dirty = true;
  };
  $('speed').onclick = () => {
    speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
    txt('speed', speed + '×');
    dirty = true;
  };
  $('guide').onclick = () => guide();
  $('reset').onclick = () => start(seed, drill);
  function saveMatch() {
    const error = match.save(viewDetails(), s);
    if (!error) return;
    const notice = document.createElement('p');
    notice.setAttribute('role', 'alert');
    notice.textContent = error;
    $('copy').prepend(notice);
    $('saveMatch').disabled = true;
    $('actions').firstElementChild.focus();
  }
  $('new').onclick = () => {
    const canSave = match?.save && !drill;
    show(
      match ? 'Leave this skirmish?' : 'Start a fresh yard?',
      skirmish ? 'Yard ' + (seed + 1) : 'New expedition',
      canSave
        ? '<p>Save this race separately from the campaign. A new save replaces the previous skirmish. Other exits discard the current run.</p>'
        : '<p>The current race will end. Food and landmarks on your field map will be forgotten.</p>',
      [
        ['Keep exploring', close],
        ...(canSave ? [['Save & leave', saveMatch, 'saveMatch']] : []),
        newYard('New yard'),
        ...backToCampaign,
      ],
    );
    if (skirmish) chooseYard();
  };
  $('sound').onclick = () => {
    muted = !muted;
    applySound(true);
  };
  soundMix.onchange = () => applySound(true);
  dlg.oncancel = (e) => {
    e.preventDefault();
    if (running) close();
  };
  window.addEventListener('keydown', (e) => {
    if (
      !running ||
      dlg.open ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.target === soundMix ||
      (tactics && e.target === $('alert') && e.key === ' ') ||
      ((e.target === $('sound') || e.target === $('liveMap')) && e.key === ' ') ||
      (e.target.tagName === 'SELECT' && (practice || e.key.startsWith('Arrow')))
    )
      return;
    const key = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      if (e.repeat && !keys.has(key)) return;
      keys.add(key);
      if (key.length === 1) {
        route?.reset();
        watch?.reset();
        worker = 0;
        following = true;
        awaken();
        selected = -1;
        dirty = true;
      }
    } else if (!e.repeat) {
      if (drag?.box && key === 'escape') clearInput();
      else if (fieldControls && e.shiftKey && key === 'q')
        selectBox([cam.x, cam.y, cam.x + cam.w, cam.y + cam.h]);
      else if (watch && key === 'l') $('shadow').click();
      else if (tactics && key === 'v') $('cleanView').click();
      else if (tactics && key === 'r') $('alert').click();
      else if (tactics && key === 'q') $('pickCrew').click();
      else if (tactics && (key === '[' || key === ']')) adjustCrew(key === '[' ? -1 : 1);
      else if (tactics && key === 'x') tactics.order(s, -1);
      else if (tactics && key === 'escape' && tactics.cancel()) dirty = true;
      else if (key === 'escape' && watch?.active) $('shadow').click();
      else if (key === 'escape' && route?.length) {
        route.reset();
        cue('Waypoints cleared · Current trip continues', 'mark');
        dirty = true;
      }
      else if (key === 'b') $('brood').click();
      else if (key === 'f') $('follow').click();
      else if (key === 'm' && $('liveMap') && e.target.tagName !== 'SELECT') $('liveMap').click();
      else if (key === 'h') $('home').click();
      else if (planter && key === 'g') $('daughter').click();
      else if (planter && (key === '1' || key === '2')) $('look' + (Number(key) - 1)).click();
      else if (key === ' ' || key === 'escape') $('pause').click();
      else if (key === '-' || key === '=') zoom(key === '-' ? -1 : 1);
      else return;
    }
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('resize', () => (dirty = true));
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running && !paused && !dlg.open) $('pause').click();
    if (document.hidden) saveView();
  });
  field.onload = () => (dirty = true);
  if (liveWorkers === drawAnts) window.tacticalMode = () => 'canvas';
  if (typeof nestTile !== 'undefined') nestTile.onload = () => (dirty = true);
  function beginPursuit() {
    awaken();
    keys.clear();
    move = null;
    selected = -1;
    route.reset();
    worker = 0;
    following = true;
    followWorker(Math.max(0.65, cam.z));
    cue('Tracking a red carrier · L to stop', 'mark');
    dirty = true;
  }
  if (fieldControls) {
    const shadow = document.createElement('button');
    shadow.id = 'shadow';
    shadow.title = 'L follows the nearest visible carrier. Right-click a carrier to pick one. Stops on lost contact.';
    shadow.setAttribute('aria-keyshortcuts', 'L');
    shadow.onclick = () => {
      if (!running) return;
      if (watch.active) {
        watch.reset();
        cue('Stopped tracking', 'mark');
      } else if (watch.start(s)) {
        beginPursuit();
      }
      dirty = true;
    };
    $('cleanView').before(shadow);
    txt('panHelp', 'WASD Scout · Drag Select · Middle drag Pan · Space Pause');
    $('pickCrew').title = 'Q cycles trails · Shift+Q selects working trails on screen';
    $('pickCrew').setAttribute('aria-keyshortcuts', 'Q Shift+Q');
    // Starting on the lawn bypasses the normal start button gesture.
    window.addEventListener('pointerdown', soundscape.start, { once: true });
    window.addEventListener('keydown', soundscape.start, { once: true });
  }
  if (run) mount();
  else {
    const choice = skirmish && (document.documentElement.dataset.decision || new URLSearchParams(location.search).get('decision'));
    if (choice && /^[1-9]$/.test(choice) && drills[Number(choice) - 1]) {
      const scene = drills[Number(choice) - 1];
      start(scene.yard - 1, scene);
    } else if (match?.resume) {
      const { seed: savedSeed, tick, details } = match.resume;
      start(savedSeed);
      if (!match.replay(wasm, read)) return;
      s = read();
      restoreView(details, tick > 0, details.speed);
      paused = true;
      soundscape.pause(true);
      dirty = true;
    } else brief();
    if (match) {
      txt('new', 'Menu');
      mountLens();
      window.focus();
    }
  }
  requestAnimationFrame(frame);
})();
