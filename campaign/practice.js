'use strict';

// The review host offers this only for a local attempt after Reel.verify.
// Practice owns a separate WASM instance. Only the original prefix is replayed.
const Practice = (() => {
  const results = ['', 'Victory', 'Out of time', 'Starvation', 'Rival victory', 'Draw'];
  const clock = (ticks) => {
    const m = Math.floor(ticks / 1800);
    const seconds = Math.floor(ticks / 30) % 60;
    const fraction = ticks % 30 ? ((ticks % 30) / 30).toFixed(2).slice(1) : '';
    return m + ':' + String(seconds).padStart(2, '0') + fraction;
  };
  function mount(container, record, tick, onExit, known = []) {
    if (
      window.practiceSession ||
      !Tape.validate(record?.tape) ||
      !Number.isInteger(tick) ||
      tick < 0 ||
      tick >= record.tape.tick
    )
      return null;
    const { tape, summary } = record;
    const { level, seed, bonus } = tape;
    const page = scenePage(level);
    if (!page.includes('parent.campaignSession')) return null;
    const source = page.replace('parent.campaignSession', 'parent.practiceSession');
    const start = clock(tick);
    let disposed = false,
      session;
    const root = document.createElement('div');
    root.style.cssText = 'width:100%;height:100dvh;overflow:auto;background:#10231e';
    container.replaceChildren(root);

    function dispose() {
      if (disposed) return;
      Live.dismiss();
      disposed = true;
      if (window.practiceSession === session) window.practiceSession = null;
      root.remove();
    }
    function leave() {
      if (disposed) return;
      dispose();
      onExit();
    }
    function escape(e) {
      if (
        e.key !== 'Escape' ||
        e.repeat ||
        (e.target.ownerDocument?.querySelector('dialog[open]')?.contains(e.target) &&
          !root.contains(e.target))
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      leave();
    }
    root.addEventListener('keydown', escape, true);

    function report(s) {
      Live.dismiss();
      const panel = document.createElement('div');
      panel.id = 'practiceResult';
      panel.style.cssText =
        'width:min(550px,94%);margin:clamp(16px,8vh,110px) auto;padding:clamp(15px,3vw,36px);background:linear-gradient(145deg,#274737,#12251f);border:1px solid var(--border);border-radius:20px';
      panel.innerHTML =
        '<div class="tag">Practice from ' +
        start +
        '</div>' +
        '<h2>' +
        (s ? results[s[2]] : 'Practice unavailable') +
        '</h2>';
      if (s) {
        const table = document.createElement('table');
        table.style.cssText =
          'width:100%;border-collapse:collapse;text-align:right;font-variant-numeric:tabular-nums;font-size:clamp(12px,2vw,15px);margin:18px 0';
        table.innerHTML =
          '<thead><tr><th></th><th>Original</th><th>Practice</th><th>Change</th></tr></thead>';
        const rows = table.createTBody();
        const row = (label, before, after, delta = '—') => {
          const r = rows.insertRow();
          r.style.cssText = 'height:36px;border-bottom:1px solid var(--border)';
          for (const value of [label, before, after, delta]) r.insertCell().textContent = value;
          r.cells[0].style.textAlign = 'left';
          r.cells[2].style.color = 'var(--mint)';
        };
        const change = (n) => (n > 0 ? '+' : '') + n;
        const end = Math.round(s[0] * 30);
        row('Outcome', results[record.result], results[s[2]]);
        row(
          'Elapsed',
          clock(tape.tick),
          clock(end),
          change(Number(((end - tape.tick) / 30).toFixed(2))) + ' s',
        );
        row('Sugar', summary.sugar, s[3], change(s[3] - summary.sugar));
        row('Protein', summary.protein, s[4], change(s[4] - summary.protein));
        row('Broods', summary.broods, s[7], change(s[7] - summary.broods));
        if (level === 5) {
          const founded = (seconds) => (seconds ? clock(Math.round(seconds * 30)) : 'None');
          row('Nest founded', founded(summary.foundedAt), founded(s[557]));
          row('Food via nest', summary.daughterFood, s[558], change(s[558] - summary.daughterFood));
        }
        panel.append(table);
      }
      const note = document.createElement('p');
      note.textContent = s
        ? 'Your journal and original replay are unchanged.'
        : 'The replay could not be restored at this point.';
      note.style.cssText = 'margin:16px 0;color:var(--sub)';
      const actions = document.createElement('div');
      actions.className = 'actions';
      actions.style.flexWrap = 'wrap';
      actions.innerHTML =
        '<button type="button" id="practiceRetry" class="primary">Retry from ' +
        start +
        '</button><button type="button" id="practiceLeave">Back to replay</button>';
      const retry = actions.firstElementChild;
      retry.hidden = !s;
      retry.onclick = launch;
      actions.lastElementChild.onclick = leave;
      panel.append(note, actions);
      root.replaceChildren(panel);
      (s ? retry : actions.lastElementChild).focus();
    }

    function launch() {
      if (disposed) return;
      const frame = document.createElement('iframe');
      frame.id = 'practicePlay';
      frame.title = 'Practice from ' + start + ' · Unsaved';
      frame.style.cssText = 'display:block;border:0;width:100%;height:100dvh';
      const active = () => !disposed && session === run && frame.parentNode === root;
      const run = {
        level,
        seed,
        bonus,
        tick,
        details: { known, following: level >= 4 && tick > 0 },
        speed: 1,
        openMap() {
          if (active()) Live.open(frame, level, "Practice", "Practice colony");
        },
        replay(wasm) {
          try {
            ReplayMap.seek(wasm, tape, tick);
          } catch {
            if (active()) report(null);
          }
        },
        // No input, result, or view is forwarded to the campaign host.
        step() {},
        view() {},
        retry() {
          if (active()) launch();
        },
        exit() {
          if (active()) leave();
        },
        finish(s) {
          if (active()) report(s);
        },
        ready(s) {
          if (!active()) return;
          if (s[20] !== level || s[2] !== 0 || Math.round(s[0] * 30) !== tick) return report(null);
          const doc = frame.contentDocument;
          const title = doc.querySelector('header h1');
          title.innerHTML = 'Practice <em>from ' + start + ' · unsaved</em>';
          const back = doc.getElementById(level < 4 ? 'map' : 'new');
          back.textContent = 'Back to replay';
          back.title = 'Leave practice · Esc';
          const reset = doc.getElementById('reset');
          reset.textContent = 'Retry here';
          reset.title = 'Return to ' + start;
          frame.contentWindow.addEventListener('keydown', escape, true);
          frame.focus();
        },
      };
      session = window.practiceSession = run;
      frame.srcdoc = source;
      root.replaceChildren(frame);
    }
    launch();
    return dispose;
  }
  return { mount };
})();
