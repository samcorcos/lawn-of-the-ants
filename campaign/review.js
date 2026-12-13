'use strict';

function scenePage(level) {
  const index = level >= 4 ? 2 : 1;
  return scenes[index].replace('@@HABITAT@@', scenes[0]).replace('@@ENGINE@@', scenes[index + 2]);
}

const Review = (() => {
  const $ = (id) => document.getElementById(id);
  const modal = $('review');
  const slider = $('scrubber');
  const hz = 30;
  const time = (t) => Math.floor(t / (60 * hz)) + ':' + String(Math.floor(t / hz) % 60).padStart(2, '0');
  const stamp = (t) => time(t) + '.' + Math.floor((t % hz) / 3);
  const modules = new Map();
  let titles, current, frame, dispose;
  function engine(level) {
    const index = level >= 4 ? 4 : 3;
    if (!modules.has(index)) {
      const bytes = Uint8Array.from(atob(scenes[index]), (c) => c.charCodeAt(0));
      modules.set(index, new WebAssembly.Module(bytes));
    }
    return new WebAssembly.Instance(modules.get(index)).exports;
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = null;
    $('filmPlay').textContent = 'Play';
  }
  function draw(n) {
    const c = current,
      { tape, wasm } = c;
    n = Math.max(0, Math.min(tape.tick, Math.floor(n)));
    if (c.tick === n) return;
    let s;
    if (c.tick === null || n < c.tick) {
      s = ReplayMap.seek(wasm, tape, n);
      c.next = tape.commands.findIndex((a) => a[0] >= n);
      if (c.next < 0) c.next = tape.commands.length;
    } else {
      for (let tick = c.tick; tick < n; tick++) {
        const row = tape.commands[c.next];
        if (row && row[0] === tick) {
          wasm.step(row[1], row[2], row[3]);
          c.next++;
        } else wasm.step(-1, -1, 0);
      }
      s = ReplayMap.read(wasm, tape.level);
    }
    c.tick = n;
    Field.draw($('field'), tape.level, s);
    slider.value = n;
    slider.setAttribute('aria-valuetext', stamp(n) + ' of ' + stamp(tape.tick));
    $('elapsed').textContent = stamp(n) + ' / ' + stamp(tape.tick);
    $('sugar').textContent = s[3];
    $('protein').textContent = s[4];
    $('broods').textContent = s[7];
    const pos = (300 * n) / tape.tick;
    for (const id of ['x1', 'x2']) $('needle').setAttribute(id, pos);
    const selected = c.events.findLastIndex((item) => item.tick <= n);
    if (c.selected !== selected) {
      c.selected = selected;
      const list = $('moments');
      const active = list.children[selected];
      list.querySelector('[aria-current]')?.removeAttribute('aria-current');
      if (active) {
        active.setAttribute('aria-current', 'true');
        if (!list.matches(':focus-within')) {
          const y = active.offsetTop;
          if (y < list.scrollTop || y + active.offsetHeight > list.scrollTop + list.clientHeight)
            list.scrollTop = y - list.clientHeight / 2;
        }
      }
    }
    $('branch').disabled = n === tape.tick;
    $('practiceNote').textContent =
      n === tape.tick
        ? 'Choose an earlier moment to try a different plan.'
        : 'Practice only. Your journal and original race stay unchanged.';
  }
  function seek(n) {
    stop();
    draw(n);
  }
  $('filmPlay').onclick = () => {
    if (frame != null) return stop();
    if (current.tick === current.tape.tick) draw(0);
    let last = performance.now(),
      clock = current.tick;
    function advance(now) {
      clock += (Math.max(0, Math.min(250, now - last)) * current.speed * hz) / 1000;
      last = now;
      draw(clock);
      if (current.tick === current.tape.tick) return stop();
      frame = requestAnimationFrame(advance);
    }
    $('filmPlay').textContent = 'Pause';
    frame = requestAnimationFrame(advance);
  };
  $('filmSpeed').onclick = () => {
    current.speed = current.speed === 4 ? 0.5 : current.speed * 2;
    $('filmSpeed').textContent = current.speed + '×';
  };
  slider.oninput = () => seek(Number(slider.value));
  $('graph').onclick = (e) => {
    const r = $('graph').getBoundingClientRect();
    seek(Math.round((current.tape.tick * (e.clientX - r.left)) / r.width));
  };
  function graph(samples, duration) {
    const max = Math.max(1, ...samples.map((a) => Math.max(a.sugar, a.protein)));
    for (const [id, key] of [
      ['carbs', 'sugar'],
      ['meat', 'protein'],
    ]) {
      $(id).setAttribute(
        'd',
        samples
          .map((a, i) => (i ? 'L' : 'M') + (300 * a.tick) / duration + ',' + (67 - (64 * a[key]) / max))
          .join(' '),
      );
    }
  }
  function show(record, source, own, wasm, analysis, at = 0) {
    if (!Reel.verify(record, analysis.final)) throw Error('Result mismatch');
    const { events, samples } = analysis,
      { tape } = record;
    current = {
      record,
      tape,
      wasm,
      events,
      own,
      discoveries: analysis.discoveries,
      tick: null,
      speed: 2,
    };
    $('reviewSource').textContent =
      source +
      '  /  ' +
      ['', 'Victory', 'Time expired', 'Starvation', 'Rival victory', 'Draw'][record.result];
    $('reviewTitle').textContent = titles[tape.level - 1];
    $('reviewError').textContent = '';
    $('filmSpeed').textContent = '2×';
    $('try').hidden = !own;
    $('saveReplay').hidden = !own;
    slider.max = tape.tick;
    $('moments').replaceChildren(
      ...events.map(({ tick, label, kind }) => {
        const b = document.createElement('button'),
          mark = document.createElement('span');
        b.dataset.kind = kind;
        mark.textContent = stamp(tick);
        b.append(mark, label);
        b.onclick = () => seek(tick);
        return b;
      }),
    );
    graph(samples, tape.tick);
    modal.showModal();
    $('moments').scrollTop = 0;
    seek(at);
  }
  function open(record, source, own) {
    if (!record || modal.open) return false;
    try {
      const wasm = engine(record.tape.level);
      show(record, source, own, wasm, ReplayMap.scan(wasm, record.tape));
      return true;
    } catch {
      if (modal.open) modal.close();
      const msg = $('result').open ? 'archiveStatus' : 'fileError';
      $(msg).textContent = 'This recording could not reproduce the race. Your missions are unchanged.';
      return false;
    }
  }
  function archive(parent, level) {
    const first = Reel.get(level, 'first'),
      last = Reel.get(level, 'last');
    const group = document.createElement('span');
    group.className = 'savedRaces';
    for (const [r, label] of [
      [last, 'Latest race'],
      [first, 'First recorded win'],
    ]) {
      if (!r || (r === first && r.checksum === last?.checksum)) continue;
      const b = document.createElement('button');
      b.textContent = '▶ ' + label;
      b.setAttribute('aria-label', 'Watch ' + titles[level - 1] + ' · ' + label);
      b.onclick = () => open(r, label, true);
      group.append(b);
    }
    if (group.childElementCount) parent.append(group);
  }
  $('saveReplay').onclick = () => {
    if (!current?.own) return;
    const text = Reel.encode(current.record);
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.download = 'lawn-mission-' + current.tape.level + '-' + current.record.checksum + '.json';
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  $('loadRace').onclick = () => $('raceFile').click();
  $('raceFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    $('fileError').textContent = '';
    let rec;
    try {
      if (file.size <= Reel.maxBytes) rec = Reel.decode(await file.text());
    } catch {}
    if (!$('book').open || modal.open) return;
    if (rec) open(rec, 'Imported replay · View only', false);
    else $('fileError').textContent = 'Choose an unmodified replay JSON file, up to 200 KB.';
  };
  function back() {
    dispose?.();
    dispose = null;
    $('sandbox').hidden = true;
    $('viewer').hidden = false;
    modal.classList.remove('practicing');
    $('branch').focus();
  }
  $('branch').onclick = () => {
    if (!current?.own || current.tick === current.tape.tick || dispose) return;
    stop();
    modal.classList.add('practicing');
    $('viewer').hidden = true;
    $('sandbox').hidden = false;
    const known = [...current.discoveries]
      .filter(([, tick]) => tick <= current.tick)
      .map(([site]) => site);
    dispose = Practice.mount($('sandbox'), current.record, current.tick, back, known);
    if (!dispose) {
      back();
      $('reviewError').textContent = 'Could not start practice.';
    }
  };
  modal.oncancel = (e) => {
    if (dispose) {
      e.preventDefault();
      back();
    }
  };
  $('closeReview').onclick = () => modal.close();
  modal.onclose = () => {
    if (modal.open) return;
    stop();
    if (dispose) back();
    current = null;
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  // The optional separate practice build contains a short scripted loss.
  // The campaign never imports it as a result or a saved attempt.
  function example(tape) {
    const wasm = engine(tape.level);
    const analysis = ReplayMap.scan(wasm, tape);
    const record = Reel.capture(tape, analysis.final);
    const turn = 31 * hz;
    $('example').hidden = false;
    $('example').onclick = () => example(tape);
    show(record, 'Try to save the colony · Scripted race', true, wasm, analysis, turn);
  }
  return {
    setup: (labels) => {
      titles = labels;
    },
    open,
    engine,
    archive,
    example,
  };
})();
