(() => {
  const $ = (id) => document.getElementById(id);
  const chapters = [
    [
      'First light',
      'A patch of grass',
      'Lead your ringed scout with WASD. Click food to collect it. Bring home sugar and protein to open two trails, then press Q to shift a crew as the reds arrive.',
      'Raise one brood and store 28 sugar before the reds. Clover is in bloom. The plum dries in 8 seconds.',
      4,
    ],
    [
      'The rush',
      'A patch of grass',
      'The reds rush the plum. Contest it, or cross to their side for protein while their workers are busy. Both colonies start with the same advantage.',
      'Raise two broods and hold 30 sugar and 4 protein before the reds.',
      9,
    ],
    [
      'Nightfall',
      'A patch of grass',
      'Bigger colonies eat more. Grow early to claim more food or wait to save on upkeep. Both colonies start with the same advantage.',
      'At dusk, have three broods, 15 sugar and 8 protein. If both qualify, the larger pantry wins.',
      14,
    ],
    [
      'Into the backyard',
      'The backyard',
      'Only clover is mapped. Shift-click clover to send a worker or open ground to queue a search. Press L to trail a visible red carrier. Drag across workers and click food to move their crews.',
      'Find enough food for three broods, 40 sugar and 8 protein before the reds. Press F to follow your scout.',
      7,
    ],
    [
      'The planters',
      'The backyard',
      'Race from home or send three workers to a planter near the middle of the yard. A daughter nest shortens nearby trips. Both nests share one pantry. If the reds arrive first, you lose the provisions.',
      'Raise three broods and store 70 sugar and 12 protein before the reds. You have five minutes. Founding a nest is optional.',
      7,
    ],
  ];
  Review.setup(chapters.map(([title]) => title));
  const key = 'lawn.expedition.1';
  const validSpeed = (s) => [0.5, 1, 2].includes(s);
  const defaultBook = () => ({
    version: 2,
    name: 'Bramble Hill',
    level: 1,
    speed: 1,
    records: [],
    saves: Array(chapters.length).fill(null),
  });
  let storeOK = true,
    warning = '',
    active = null,
    bonus = 0,
    level = 1;
  function checksum(body) {
    let code = 2166136261;
    for (let i = 0; i < body.length; i++) code = Math.imul(code ^ body.charCodeAt(i), 16777619);
    return (code >>> 0).toString(16);
  }
  function decode(raw) {
    if (!raw || raw.length > 2000000) return null;
    try {
      const { version, data, sum } = JSON.parse(raw);
      if (version !== 1 || typeof data !== 'string' || checksum(data) !== sum) return null;
      const v = JSON.parse(data);
      // Keep the storage key and checksum envelope. Upgrade in memory so an
      // untouched journal can still be read by the four-chapter playtest.
      if (v.version === 1) {
        if (
          !Array.isArray(v.saves) ||
          v.saves.length !== 4 ||
          !Array.isArray(v.records) ||
          v.records.length > 4 ||
          v.level > 4
        )
          return null;
        v.saves.push(null);
        v.version = 2;
        if (v.records.length === 4 && v.level === 4 && v.saves[3] === null) v.level = 5;
      }
      if (
        v.version !== 2 ||
        typeof v.name !== 'string' ||
        v.name.length > 32 ||
        !validSpeed(v.speed) ||
        !Array.isArray(v.records) ||
        v.records.length > chapters.length ||
        !v.records.every(
          (r, i) =>
            r?.level === i + 1 &&
            (r.level !== 5 ||
              (Number.isFinite(r.foundedAt) &&
                r.foundedAt >= 0 &&
                r.foundedAt <= r.time &&
                Number.isInteger(r.daughterFood) &&
                r.daughterFood >= 0 &&
                r.daughterFood <= r.gathered &&
                (r.foundedAt > 0 || r.daughterFood === 0))) &&
            ['time', 'sugar', 'protein', 'broods', 'gathered', 'found'].every(
              (k) => Number.isFinite(r[k]) && r[k] >= 0,
            ),
        ) ||
        !Number.isInteger(v.level) ||
        v.level < 1 ||
        v.level > Math.min(chapters.length, v.records.length + 1) ||
        !Array.isArray(v.saves) ||
        v.saves.length !== chapters.length
      )
        return null;
      for (const [i, item] of v.saves.entries()) {
        if (item === null) continue;
        if (
          i > v.records.length ||
          !Tape.validate(item?.tape) ||
          item.tape.level !== i + 1 ||
          item.tape.seed !== chapters[i][4] ||
          !(i === 1 || i === 2 ? [1, 2] : [0]).includes(item.tape.bonus) ||
          !item.details ||
          typeof item.details !== 'object' ||
          Array.isArray(item.details)
        )
          return null;
      }
      return v;
    } catch {
      return null;
    }
  }
  let checkpoint = null;
  function restore() {
    try {
      checkpoint = localStorage.getItem(key);
      const latest = decode(checkpoint);
      if (latest) return latest;
      const old = decode(localStorage.getItem(key + '.old'));
      if (old) {
        warning = 'Recovered the last valid checkpoint.';
        return old;
      }
      if (checkpoint !== null) {
        warning = 'Unreadable save kept intact. Playing in memory.';
        storeOK = false;
      }
    } catch {
      storeOK = false;
      warning = 'Storage unavailable. This game lasts until you close the tab.';
    }
    return defaultBook();
  }
  const book = restore();
  let prior = JSON.stringify(book),
    lastWrite = 0;
  function sessionOnly(reason) {
    storeOK = false;
    warning = reason;
    $('saveInfo').textContent = 'Session only';
    $('warning').textContent = warning;
    if ($('result').open) $('caption').textContent = warning;
  }
  function stale() {
    sessionOnly('Another tab changed this save. This tab will not save. Reload for the latest journal.');
  }
  window.addEventListener('storage', (event) => {
    if (storeOK && (event.key === key || event.key === null) && event.newValue !== checkpoint) stale();
  });
  function persist({ rotate = true } = {}) {
    if (!storeOK) return;
    try {
      const data = JSON.stringify(book);
      if (data === prior) return;
      const raw = JSON.stringify({ version: 1, data, sum: checksum(data) });
      // An older tab can navigate away before receiving the storage event.
      const previous = localStorage.getItem(key);
      if (previous !== checkpoint) {
        stale();
        return;
      }
      if (rotate && decode(previous)) localStorage.setItem(key + '.old', previous);
      localStorage.setItem(key, raw);
      checkpoint = raw;
      prior = data;
      lastWrite = performance.now();
    } catch {
      sessionOnly('Could not save. Keep this tab open to retain progress.');
    }
  }
  // A valid checksum does not guarantee that today's rules can replay an old race.
  // Restore only a strict prefix of this attempt, never another chapter or opening.
  function earlierAttempt(index, tape) {
    if (!storeOK) return null;
    try {
      const slot = decode(localStorage.getItem(key + '.old'))?.saves[index];
      const old = slot?.tape;
      if (!old || old.tick >= tape.tick || old.bonus !== tape.bonus) return null;
      const prefix = tape.commands.filter((row) => row[0] < old.tick);
      return JSON.stringify(old.commands) === JSON.stringify(prefix) ? slot : null;
    } catch {
      return null;
    }
  }
  const time = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const progress = () => book.records.length + ' of ' + chapters.length + ' missions cleared';
  const expansion = (row) =>
    row.foundedAt > 0
      ? 'Daughter nest founded at ' +
        time(row.foundedAt) +
        '. It received ' +
        row.daughterFood +
        ' of ' +
        row.gathered +
        ' food.'
      : 'No daughter nest founded. All deliveries went home.';
  const name = () => {
    book.name = $('name').value.trim() || 'Bramble Hill';
    $('name').value = book.name;
  };
  function render(chapter) {
    level = chapter;
    book.level = level;
    const [title, , story, objective] = chapters[level - 1],
      save = book.saves[level - 1];
    bonus = save?.tape.bonus ?? (level === 2 || level === 3 ? 1 : 0);
    $('status').textContent = progress();
    $('mission').textContent = title;
    $('name').value = book.name;
    $('story').textContent = story;
    $('objective').textContent = objective;
    $('saveInfo').textContent = storeOK
      ? 'Saved on this device · Each mission starts with fresh supplies'
      : 'Session only';
    $('warning').textContent = warning;
    $('chapters').replaceChildren();
    chapters.forEach(([label, region], i) => {
      const b = document.createElement('button');
      b.innerHTML =
        '<span>' +
        (book.records[i] ? '✓' : i + 1) +
        '</span><div><small>' +
        region +
        '</small><b>' +
        label +
        '</b></div>';
      b.disabled = i > book.records.length;
      b.setAttribute('aria-current', i === level - 1 ? 'step' : 'false');
      b.onclick = () => {
        name();
        render(i + 1);
        persist();
      };
      $('chapters').append(b);
    });
    $('choices').replaceChildren();
    const choice = (label, selected, fn) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.setAttribute('aria-pressed', selected);
      b.onclick = fn;
      $('choices').append(b);
    };
    function configure() {
      $('choices').replaceChildren();
      if (save) return;
      const speedLabel = document.createElement('small');
      speedLabel.textContent = 'Pace';
      $('choices').append(speedLabel);
      for (const rate of [0.5, 1, 2])
        choice(rate === 0.5 ? '½×' : rate + '×', book.speed === rate, () => {
          book.speed = rate;
          configure();
          persist();
        });
      if (level === 2 || level === 3) {
        choice('+10 sugar', bonus === 1, () => {
          bonus = 1;
          configure();
        });
        choice('+2 workers', bonus === 2, () => {
          bonus = 2;
          configure();
        });
      }
    }
    configure();
    $('launch').textContent = save
      ? 'Resume →'
      : book.records[level - 1]
        ? 'Play again →'
        : 'Start mission →';
    $('aside').textContent = save
      ? save.tape.tick || save.details.order || save.details.move || save.details.orders?.length || save.details.scoutPath?.points?.length
        ? 'Paused at ' + time(save.tape.tick / 30) + ' · Space to resume'
        : save.details.paused
          ? 'Choose an opening move, then press Space.'
          : 'Your first move starts the clock.'
      : level === 5
        ? 'Each mission starts with a fresh nest.'
        : level === 4
          ? 'Only workers reveal new ground.'
          : 'Your first order starts the clock.';
    $('menu').hidden = false;
  }
  function detach() {
    Live.dismiss();
    active = null;
    window.campaignSession = null;
    $('stage').replaceChildren();
  }
  function leave() {
    persist();
    detach();
    render(level);
    $('launch').focus();
  }
  function start(fresh = false) {
    name();
    detach();
    const index = level - 1,
      chapter = chapters[index],
      slot = (!fresh && book.saves[index]) || {
        tape: Tape.create(level, bonus, chapter[4]),
        details: {},
      };
    const tape = slot.tape;
    book.saves[index] = slot;
    book.level = level;
    $('menu').hidden = true;
    const frame = document.createElement('iframe');
    frame.id = 'play';
    frame.title = chapter[0] + ' · ' + book.name;
    const session = {
      level,
      seed: tape.seed,
      bonus: tape.bonus,
      tick: tape.tick,
      details: slot.details,
      speed: validSpeed(slot.details.speed) ? slot.details.speed : book.speed,
      openMap() {
        if (active === session) Live.open(frame, level, chapter[0], book.name);
      },
      replay(wasm) {
        Tape.replay(tape, wasm);
      },
      step(x, y, action) {
        if (active === session) Tape.step(tape, x, y, action);
      },
      view(details) {
        if (active !== session) return;
        const changed = slot.details.paused !== details.paused;
        slot.details = details;
        if (validSpeed(details.speed)) book.speed = details.speed;
        if (changed || performance.now() - lastWrite >= 1000) persist();
      },
      ready(s) {
        if (active !== session) return;
        if (s[20] !== level || (level === 5 && s[552] !== 1) || Math.abs(s[0] * 30 - tape.tick) > 0.01) {
          const backup = earlierAttempt(index, tape);
          book.saves[index] = backup;
          if (storeOK)
            warning = backup
              ? 'This attempt was incompatible. Resume from the earlier checkpoint.'
              : 'This attempt was incompatible. Start the mission again. Other missions are unchanged.';
          persist({ rotate: false });
          leave();
          return;
        }
        frame.focus();
      },
      retry() {
        if (active === session) start(true);
      },
      exit() {
        if (active === session) leave();
      },
      finish(s) {
        if (active !== session) return;
        Live.dismiss();
        active = null;
        const won = s[2] === 1;
        const row = {
          level,
          time: s[0],
          sugar: s[3],
          protein: s[4],
          broods: s[7],
          gathered: s[25] + s[26],
          found: Array.from({ length: level >= 4 ? 16 : 4 }, (_, i) => s[44 + 16 * i]).filter(Boolean)
            .length,
        };
        if (level === 5) {
          row.foundedAt = s[557];
          row.daughterFood = s[558];
        }
        if (won && !book.records[index]) book.records.push(row);
        book.saves[index] = null;
        book.level = won ? Math.min(chapters.length, level + 1) : level;
        persist();
        $('caption').textContent = storeOK ? book.name + ' · ' + progress() : warning;
        $('outcome').textContent = won
          ? level === 5
            ? row.foundedAt > 0
              ? 'Two nests thriving'
              : 'Home nest thriving'
            : level === 4
              ? 'Backyard secured'
              : chapter[0] + ' cleared'
          : s[2] === 5
            ? 'A dead heat'
            : s[2] === 3
              ? 'The pantry ran dry'
              : s[2] === 4
                ? 'The reds win'
                : 'Out of time';
        $('report').textContent =
          'In ' +
          time(s[0]) +
          ' your colony gathered ' +
          row.gathered +
          ' food. You mapped ' +
          row.found +
          (row.found === 1 ? ' trail.' : ' trails.');
        if (level < 4) {
          const why =
            s[2] === 3
              ? 'Your colony went 12 seconds without sugar.'
              : s[362] === 3
                ? 'The red colony ran out of sugar.'
                : s[2] === 5
                  ? 'Both colonies tied.'
                  : s[2] === 2
                    ? 'Neither colony met the targets by dusk.'
                    : level === 3
                      ? 'At dusk, reserves break ties between qualifying colonies.'
                      : won
                        ? 'You met all targets first.'
                        : 'The reds met all targets first.';
          $('report').textContent +=
            ' ' +
            why +
            ' The reds finished with ' +
            s[363] +
            ' sugar, ' +
            s[364] +
            ' protein and ' +
            s[367] +
            ' broods.';
        }
        if (level === 5) {
          $('report').textContent += ' Dusk at ' + time(s[1]) + '. ' + expansion(row);
          if (s[559] > 0)
            $('report').textContent += ' An expedition was turned back at a contested planter.';
        }
        $('figures').replaceChildren();
        for (const [label, value] of [
          ['Sugar', row.sugar + ' / ' + s[5]],
          ['Protein', row.protein + ' / ' + s[6]],
          ['Broods', row.broods + ' / ' + s[8]],
        ]) {
          const d = document.createElement('div');
          d.innerHTML = '<dt>' + label + '</dt><dd>' + value + '</dd>';
          $('figures').append(d);
        }
        $('decision').textContent = won
          ? level === chapters.length
            ? 'The garden is still in development. This is the last playable mission for now. ' +
              (row.foundedAt > 0
                ? 'Can you win again using only your home nest?'
                : 'Try founding a daughter nest on your next run.')
            : 'Next up · ' +
              chapters[level][0] +
              '. Your colony keeps its journal. Both nests begin the next race with fresh supplies.'
          : s[7] < s[8]
            ? 'Secure a protein trail early enough for the nurse to finish every brood.'
            : s[4] < s[6]
              ? 'The reserves need more protein. Arrive at the insect patches before the reds.'
              : 'Try moving a crew from an empty trail to a productive sugar source.';
        $('next').hidden = !won || level === chapters.length;
        $('next').onclick = () => {
          $('result').close();
          detach();
          render(level + 1);
          $('launch').focus();
        };
        $('replay').onclick = () => {
          $('result').close();
          start(true);
        };
        $('return').onclick = () => {
          $('result').close();
          detach();
          render(book.level);
        };
        const recording = Reel.capture(tape, s);
        const archived = recording && storeOK && Reel.store(recording);
        $('watch').hidden = !recording;
        $('archiveStatus').textContent = !recording
          ? 'This race could not be recorded.'
          : archived
            ? ''
            : 'Replay available until you leave this result.';
        $('watch').onclick = () => Review.open(recording, 'Your race', true);
        $('result').showModal();
      },
    };
    active = session;
    window.campaignSession = session;
    frame.srcdoc = scenePage(level);
    $('stage').append(frame);
    persist();
  }
  // The unranked match owns no journal slot, archive or campaign unlock.
  // A separate, explicit checkpoint reuses only the input format of mission 5.
  // Never feed this recording to the campaign opponent or journal.
  function matchNotice(text) {
    $('matchWarning').hidden = !text;
    $('matchWarning').textContent = text;
  }
  function savedMatch() {
    try {
      const save = MatchSave.load();
      $('resumeMatch').hidden = !save;
      if (save) {
        $('resumeMatch').textContent = 'Resume yard ' + (save.tape.seed + 1);
        $('resumeMatch').title = 'Continue the saved skirmish, paused at ' + Math.floor(save.tape.tick / 30) + ' seconds';
      }
      matchNotice('');
      return save;
    } catch {
      $('resumeMatch').hidden = true;
      matchNotice('Skirmish save unavailable. Any existing copy was left intact.');
      return undefined;
    }
  }
  savedMatch();
  window.addEventListener('storage', (event) => {
    if (!window.yardMatch && (event.key === null || event.key === MatchSave.key)) savedMatch();
  });
  $('resumeMatch').onclick = () => launchMatch(null, true);
  let lastSkirmishSeed;
  $('fieldPractice').onclick = () => $('situations').showModal();
  $('closeSituations').onclick = () => $('situations').close();
  for (const button of $('situations').querySelectorAll('[data-scene]')) {
    button.onclick = () => {
      $('situations').close();
      launchMatch(button.dataset.scene);
    };
  }
  $('skirmish').onclick = () => launchMatch();
  function launchMatch(decision, resume = false) {
    if (active || window.yardMatch) return;
    const checkpoint = savedMatch();
    if (resume && !checkpoint) return;
    // A malformed slot may be replaced only after an explicit confirmation.
    let damaged;
    if (checkpoint === undefined) {
      try {
        damaged = localStorage.getItem(MatchSave.key);
      } catch {}
    }
    let tape, continuing = false;
    const frame = document.createElement('iframe');
    frame.id = 'match';
    frame.title = 'Backyard skirmish · Separate race';
    const match = {
      yard: new URLSearchParams(location.search).get('yard'),
      seed: lastSkirmishSeed,
      resume: resume && { seed: checkpoint.tape.seed, tick: checkpoint.tape.tick, details: checkpoint.details },
      begin(seed) {
        continuing = false;
        tape = Tape.create(5, 0, seed);
      },
      step(x, y, a) {
        Tape.step(tape, x, y, a);
      },
      replay(wasm, read) {
        try {
          Tape.replay(checkpoint.tape, { step: wasm.step_skirmish });
          if (!MatchSave.matches(checkpoint, read())) throw Error();
          continuing = true;
          tape = checkpoint.tape;
          return true;
        } catch {
          match.exit();
          matchNotice('Skirmish replay differs from its save. The original was kept.');
          return false;
        }
      },
      recordWin() {
        // An explicit checkpoint stays available after a loss. A victory
        // consumes only this exact run, never a later save in another tab.
        if (!continuing) return true;
        try {
          return MatchSave.retire(checkpoint.raw);
        } catch {
          return false;
        }
      },
      save(details, s) {
        if (window.yardMatch !== match || (checkpoint === undefined && typeof damaged !== 'string'))
          return 'Storage unavailable. Keep playing here.';
        if (damaged !== undefined && !window.confirm('Replace the unreadable skirmish save with this yard?'))
          return;
        try {
          MatchSave.write(tape, details, s, checkpoint?.raw ?? damaged ?? null);
        } catch {
          return 'Could not save. Check browser storage or changes in another tab. You can keep playing.';
        }
        match.exit(true);
      },
      openMap() {
        if (frame.isConnected) Live.open(frame, 5, 'Skirmish', book.name);
      },
      closeMap() {
        if (frame.isConnected) Live.dismiss();
      },
      exit(saved = false) {
        if (window.yardMatch !== match) return;
        Live.dismiss();
        lastSkirmishSeed = match.seed;
        window.yardMatch = null;
        frame.remove();
        $('menu').hidden = false;
        savedMatch();
        const focusSave = (saved === true || resume) && !$('resumeMatch').hidden;
        $(focusSave ? 'resumeMatch' : decision ? 'fieldPractice' : 'skirmish').focus();
      },
    };
    window.yardMatch = match;
    $('menu').hidden = true;
    const template = decision
      ? scenes[6].replace(' data-skirmish>', ' data-skirmish data-decision="' + decision + '">')
      : scenes[6];
    frame.srcdoc = template.replace('@@HABITAT@@', scenes[0]);
    $('stage').append(frame);
    frame.focus();
  }
  $('launch').onclick = () => start();
  $('name').onchange = () => {
    name();
    persist();
  };
  $('atlas').onclick = () => Atlas.open(book.name, chapters, book.records);
  $('journal').onclick = () => {
    name();
    persist();
    $('bookName').textContent = book.name;
    $('records').replaceChildren();
    for (const [i, [title]] of chapters.entries()) {
      const r = book.records[i],
        save = book.saves[i],
        p = document.createElement('p');
      p.textContent =
        title +
        ' · ' +
        (r
          ? 'First win in ' + time(r.time) + ' · ' + r.broods + ' broods · ' + r.gathered + ' food'
          : i === book.records.length
            ? 'Current frontier'
            : 'Locked');
      if (r?.level === 5) p.textContent += ' · ' + expansion(r);
      if (save) p.textContent += ' · Saved at ' + time(save.tape.tick / 30);
      $('records').append(p);
      Review.archive(p, i + 1);
    }
    $('fileError').textContent = '';
    $('book').showModal();
  };
  $('back').onclick = () => $('book').close();
  $('result').oncancel = (e) => {
    e.preventDefault();
    $('return').click();
  };
  window.addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) persist();
  });
  render(book.level);
  if (scenes[5]) Review.example(scenes[5]);
})();
