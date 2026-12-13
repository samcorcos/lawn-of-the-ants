// The field owns the clock, visibility and order queue. This view only inspects
// the current public snapshot and sends commands via the field's controls.
const Live = (() => {
  const ui = (name) => document.getElementById('live' + name);
  const dialog = ui(''), canvas = ui('Field'), worker = ui('Worker'), trails = ui('Trails');
  const foods = ['Clover', 'Plum', 'Fly', 'Caterpillar'];
  const rows = new Map();
  let frame, level, lens, last, animation;
  function write(node, value) {
    if (node.textContent !== String(value)) node.textContent = value;
  }
  function makeRow(i, kind, name) {
    const row = document.createElement('div');
    row.className = 'liveRow';
    row.dataset.food = kind < 2 ? 'sugar' : 'protein';
    function control(action, style, label, text) {
      const button = document.createElement('button');
      button.className = 'live' + style;
      button.dataset.site = i;
      button.dataset.action = action;
      button.title = label + name;
      button.setAttribute('aria-label', button.title);
      button.textContent = text;
      button.onclick = () => {
        if (action === 'scout') lens.scout(i);
        else lens.crew(i, action === 'add' ? 1 : -1);
        refresh();
      };
      return button;
    }
    const scout = control('scout', 'Site', 'Send scout to ', '');
    const title = document.createElement('strong'), stock = document.createElement('small');
    title.textContent = name;
    scout.append(title, stock);
    const minus = control('remove', 'Minus', 'Remove a worker from ', '−');
    const plus = control('add', 'Plus', 'Add a worker to ', '+');
    const count = document.createElement('span');
    count.className = 'liveCount';
    row.append(scout, minus, count, plus);
    trails.append(row);
    const result = { row, stock, count, scout, minus, plus, name };
    rows.set(i, result);
    return result;
  }
  function updateTrails(s, yard, known) {
    const doc = frame.contentDocument;
    const visible = known.filter((i) => !yard || s[44 + 16 * i]);
    for (const [i, entry] of rows) {
      if (visible.includes(i)) continue;
      entry.row.remove();
      rows.delete(i);
    }
    for (const i of visible) {
      const j = 40 + 16 * i, kind = yard ? s[j + 10] : i;
      // Match the field's discovery numbers so identical patches are distinct.
      const name = foods[kind] + (yard ? ' ' + (known.indexOf(i) + 1) : '');
      const entry = rows.get(i) || makeRow(i, kind, name);
      const stale = yard && !s[j + 11];
      entry.row.dataset.stale = String(stale);
      const age = stale ? ' · ' + Math.ceil(s[0] - s[j + 9]) + 's ago' : '';
      write(entry.stock, s[j + 2] + (kind < 2 ? ' sugar' : ' protein') + age);
      write(entry.count, s[j + 5]);
      const disabled = (prefix) => doc.getElementById(prefix + i)?.disabled ?? true;
      entry.scout.disabled = disabled(yard ? 'send' : 'lead');
      entry.minus.disabled = disabled('minus');
      entry.plus.disabled = disabled('plus');
    }
  }
  function inspect(s, yard, initialWorker) {
    while (worker.length > s[9]) worker.remove(worker.length - 1);
    while (worker.length < s[9]) {
      const id = worker.length;
      worker.add(new Option(id ? 'Worker ' + id : 'Scout', String(id)));
    }
    if (Number.isInteger(initialWorker) && initialWorker < s[9]) worker.value = String(initialWorker);
    const id = Number(worker.value);
    const a = (yard ? 296 : 104) + id * 8;
    const present = id < s[9] && (!yard || s[a + 6]);
    Field.draw(canvas, level, s, present ? id : null);
    ui('Follow').disabled = !present;
    if (!present) {
      write(ui('Activity'), 'Away');
      return;
    }
    const route = s[a + 4];
    const nest = yard && s[a + 7] ? 'At daughter nest' : 'At home';
    const activity = [nest, 'Outbound', 'Returning', 'Nursing', 'Gathering', 'On expedition'][s[a + 5]] || 'Exploring';
    const destination = rows.has(route) ? ' · ' + rows.get(route).name : '';
    write(ui('Activity'), (!id && !s[a + 5] ? 'Scouting' : activity) + destination);
  }
  function refresh(initialWorker) {
    if (!frame) return;
    const s = frame.contentWindow.state(), yard = level >= 4;
    const { paused, waiting, known } = lens.read();
    const seconds = Math.max(0, Math.ceil(s[1] - s[0]));
    const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    write(ui('Time'), (paused ? 'Paused · ' : '') + clock);
    write(ui('Pause'), paused ? 'Resume' : 'Pause');
    write(ui('Sugar'), s[3]);
    write(ui('Protein'), s[4]);
    write(ui('Broods'), s[7]);
    write(ui('Free'), s[24] + ' free');
    write(ui('Nests'), level === 5 && s[553] === 3
      ? 'Daughter nest · ' + s[558] + ' delivered'
      : s[9] + ' adults in the colony');
    write(ui('Note'), waiting ? 'Choose a food source to send your scout and start the clock.'
      : paused ? 'Plan your orders here. Resume to put them into action.'
      : 'Choose a food source to send your scout. Use − and + to shift workers.');
    updateTrails(s, yard, known);
    inspect(s, yard, initialWorker);
  }
  function tick(now) {
    if (!frame) return;
    if (now - last >= 1000 / 15) {
      last = now;
      refresh();
    }
    animation = requestAnimationFrame(tick);
  }
  function dismiss() {
    if (!frame) return;
    cancelAnimationFrame(animation);
    const target = frame;
    frame = lens = null;
    dialog.close();
    rows.clear();
    trails.replaceChildren();
    worker.replaceChildren();
    if (target.isConnected) {
      target.focus();
      target.contentWindow.focus();
    }
  }
  function open(source, mission, chapter, colonyName) {
    if (frame) return;
    frame = source;
    level = mission;
    lens = frame.contentWindow.colonyLens;
    write(ui('Mission'), 'Live map · ' + chapter);
    write(ui('Title'), colonyName);
    refresh(lens.read().worker ?? 0);
    dialog.showModal();
    last = performance.now();
    animation = requestAnimationFrame(tick);
  }
  ui('Close').onclick = dismiss;
  ui('Pause').onclick = () => {
    frame.contentDocument.getElementById('pause').click();
    refresh();
  };
  ui('Follow').onclick = () => {
    if (lens.focus(Number(worker.value))) dismiss();
  };
  worker.onchange = () => refresh();
  dialog.oncancel = (event) => {
    event.preventDefault();
    dismiss();
  };
  dialog.onkeydown = (event) => {
    if (event.key.toLowerCase() !== 'm' && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) dismiss();
  };
  return { open, dismiss };
})();
