'use strict';

// The atlas reads the journal and local replays independently. A first recorded
// win may be later than the first victory in a journal from an older build.
const Atlas = (() => {
  const food = ['Clover', 'Plum', 'Fly', 'Caterpillar'];
  const result = ['', 'Victory', 'Out of time', 'Starvation', 'Rival victory', 'Draw'];
  const clock = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const number = (n) => String(n).padStart(2, '0');
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(text, fn) {
    const b = el('button', '', text);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }

  // Keep just the positions of our own workers during the final twelve seconds.
  // IDs are stable within one race. Yard opponents have no stable visible IDs.
  function recover(record) {
    const { tape } = record;
    const { level, commands, tick } = tape;
    const wasm = Review.engine(level);
    const start = Math.max(0, tick - 360);
    let s = ReplayMap.seek(wasm, tape, start);
    const base = level < 4 ? 104 : 296;
    const tracks = [];
    function sample() {
      for (let i = 0; i < s[9]; i++) {
        const k = base + i * 8;
        (tracks[i] ??= []).push([s[k], s[k + 1]]);
      }
    }
    sample();
    let next = 0;
    while (commands[next]?.[0] < start) next++;
    for (let t = start; t < tick; t++) {
      const row = commands[next];
      if (row && row[0] === t) {
        wasm.step(row[1], row[2], row[3]);
        next++;
      } else wasm.step(-1, -1, 0);
      if ((tick - t - 1) % 6 === 0) {
        s = ReplayMap.read(wasm, level);
        sample();
      }
    }
    if (!Reel.verify(record, s)) throw Error('Incompatible recording');
    return { s, tracks, base };
  }

  function mapView(parent, level, record, data) {
    const { s, tracks, base } = data;
    const plate = el('div', 'atlasPlate');
    const field = el('canvas');
    field.setAttribute('role', 'img');
    const marker = el('canvas');
    marker.width = 1536;
    marker.height = 1024;
    marker.setAttribute('aria-hidden', 'true');
    Field.draw(field, level, s);
    plate.append(field, marker);
    const aside = el('div', 'atlasNotes');
    const readout = el('div', 'atlasReadout');
    readout.setAttribute('role', 'status');
    // Match the numbers on the player's trail controls, including discoveries
    // made between the worker samples. Build this index only for an open map.
    if (level >= 4 && !data.known) {
      data.known = [...ReplayMap.scan(Review.engine(level), record.tape).discoveries.keys()];
    }
    const site = (i) =>
      level < 4 ? food[i] : food[s[50 + 16 * i]] + ' ' + (data.known.indexOf(i) + 1);
    const controls = el('div', 'atlasToggles');
    const unit = marker.width / (level < 4 ? 1200 : 3600);
    function locate(x, y, label, detail, trace) {
      const c = marker.getContext('2d');
      c.clearRect(0, 0, marker.width, marker.height);
      c.save();
      c.scale(unit, unit);
      c.strokeStyle = '#fff5b5';
      c.lineWidth = 4 / unit;
      c.shadowColor = '#071810';
      c.shadowBlur = 5;
      if (trace) {
        c.beginPath();
        for (const [px, py] of trace) c.lineTo(px, py);
        c.setLineDash([9 / unit, 9 / unit]);
        c.stroke();
      }
      c.setLineDash([]);
      c.beginPath();
      c.arc(x, y, (trace ? 32 : 52) / unit, 0, Math.PI * 2);
      c.stroke();
      c.restore();
      readout.replaceChildren(el('strong', '', label), el('div', '', detail));
    }
    const inspect = (k, label, detail) => locate(s[k], s[k + 1], label, detail);
    controls.append(
      button('Home', () =>
        inspect(
          27,
          'Original nest',
          record.summary.gathered - record.summary.daughterFood + ' food delivered here.',
        ),
      ),
    );
    if (level === 5 && s[557] > 0)
      controls.append(
        button('Daughter', () =>
          inspect(
            555,
            'Daughter nest',
            'Founded at ' + clock(s[557]) + ' · ' + s[558] + ' food delivered here.',
          ),
        ),
      );
    const workers = el('select');
    workers.setAttribute('aria-label', 'Locate a worker in this race');
    workers.append(new Option('Locate worker…', ''));
    for (let id = 0; id < s[9]; id++)
      workers.append(new Option(id ? 'Worker ' + number(id) : 'Scout', String(id)));
    workers.onchange = () => {
      if (!workers.value) return;
      const id = Number(workers.value),
        k = base + 8 * id;
      const state = ['Resting', 'Outbound', 'Returning', 'Nursing', 'Gathering', 'On expedition'][
        s[k + 5]
      ];
      const route = s[k + 4];
      const activity =
        state +
        (route >= 0 ? ' · ' + site(route) : '') +
        (s[k + 3] ? ' · Carrying ' + s[k + 3] : '');
      locate(
        s[k],
        s[k + 1],
        workers.selectedOptions[0].text + ' · ' + activity,
        'Dashes trace up to 12 seconds of movement.',
        tracks[id],
      );
      workers.value = '';
    };
    controls.append(workers);
    const trails = el('div', 'atlasTrails');
    const routes = [];
    for (let i = 0; i < (level < 4 ? 4 : 16); i++) {
      const k = 40 + 16 * i;
      if (s[k + 12] > 0 && (level < 4 || s[k + 4])) routes.push({ i, k, amount: s[k + 12] });
    }
    routes.sort((a, b) => b.amount - a.amount);
    for (const { i, k, amount } of routes) {
      const b = button('', () =>
        inspect(
          k,
          site(i) + ' trail',
          amount +
            ' food delivered · ' +
            s[k + 6] +
            (s[k + 6] === 1 ? ' worker' : ' workers') +
            ' on the trail at the finish.',
        ),
      );
      const scale = el('span');
      scale.style.width = (100 * amount) / routes[0].amount + '%';
      b.append(scale, el('span', '', site(i)), el('b', '', amount));
      trails.append(b);
    }
    const nests =
      level === 5
        ? s[557] > 0
          ? 'Daughter founded at ' + clock(s[557]) + ' · ' + s[558] + ' food'
          : 'Home nest only'
        : 'Home nest';
    aside.append(
      el('small', '', 'At the finish · ' + clock(s[0])),
      el('h3', '', s[9] + ' adults · ' + s[7] + ' broods'),
      el('p', '', nests),
      controls,
      readout,
      el(
        'small',
        '',
        'Food delivered · ' + routes.length + (routes.length === 1 ? ' trail' : ' trails'),
      ),
      trails,
    );
    if (!routes.length) trails.append(el('p', '', 'No deliveries.'));
    controls.firstElementChild.click();
    parent.replaceChildren(plate, aside);
  }

  function open(name, chapters, records) {
    const previous = document.getElementById('colonyAtlas');
    if (previous?.open) return;
    previous?.remove();
    const dialog = el('dialog');
    dialog.id = 'colonyAtlas';
    dialog.setAttribute('aria-labelledby', 'atlasTitle');
    const close = button('Close ×', () => dialog.close());
    close.id = 'atlasClose';
    const heading = el('div');
    const title = el('h2', '', name);
    title.id = 'atlasTitle';
    heading.append(el('small', '', 'Colony atlas'), title);
    const head = el('div', 'atlasHead');
    const sum = (k) => records.reduce((n, r) => n + r[k], 0);
    const stats = el('div', 'atlasStats');
    stats.append(el('small', '', 'Across first wins'));
    for (const [n, label] of [
      [records.length + ' / ' + chapters.length, 'missions'],
      [sum('gathered'), 'food'],
      [sum('broods'), 'broods'],
    ]) {
      const item = el('span');
      item.append(el('b', '', n), label);
      stats.append(item);
    }
    head.append(heading, stats, close);
    const layout = el('div', 'atlasLayout');
    const list = el('div', 'atlasList');
    const detail = el('div', 'atlasDetail');
    const cards = [];
    let pending;
    const buffer = el('canvas');

    function prepare(card) {
      if (card.checked) return;
      card.checked = true;
      if (!card.first) return;
      try {
        card.data = recover(card.first);
        Field.draw(buffer, card.level, card.data.s);
        const thumb = el('canvas');
        thumb.width = 240;
        thumb.height = 160;
        thumb.setAttribute('aria-hidden', 'true');
        thumb.getContext('2d').drawImage(buffer, 0, 0, 240, 160);
        card.badge.replaceWith(thumb);
      } catch {
        card.data = null;
      }
    }
    function select(card) {
      prepare(card);
      if (list.scrollWidth > list.clientWidth)
        list.scrollLeft +=
          card.b.getBoundingClientRect().left - list.getBoundingClientRect().left - 8;
      for (const c of cards) c.b.setAttribute('aria-pressed', String(c === card));
      const { level, r, first, last, data } = card;
      const top = el('div', 'atlasTop');
      const group = el('div');
      group.append(el('small', '', card.region + ' · Mission ' + level), el('h3', '', card.title));
      const actions = el('div', 'atlasActions');
      const view = el('div', 'atlasView');
      const caption = el('p', 'atlasCaption');
      const alt = last && last.checksum !== first?.checksum;
      function watch(record, label) {
        if (!Review.open(record, label, true))
          caption.textContent = 'This recording could not reproduce the race.';
      }
      if (data)
        actions.append(button('▶ First recorded win', () => watch(first, 'First recorded win')));
      if (alt) {
        const latest = button('▶ Latest race', () => watch(last, 'Latest race'));
        actions.append(latest);
        try {
          card.latest ??= recover(last);
          latest.textContent = '▶ Latest · ' + result[last.result];
        } catch {
          latest.disabled = true;
          latest.textContent = 'Latest unavailable';
        }
      }
      top.append(group, actions);
      const shown = data || card.latest;
      if (shown) {
        mapView(view, level, data ? first : last, shown);
        const matches =
          r && data && Object.keys(first.summary).every((k) => first.summary[k] === (r[k] ?? 0));
        caption.textContent =
          (data ? 'First recorded win' : 'Latest race · ' + result[last.result]) +
          ' · ' +
          (r && !matches
            ? 'Journal first win in ' + clock(r.time) + ' with ' + r.gathered + ' food. '
            : '') +
          'Select a nest, worker or trail to locate it on this map.';
      } else {
        const empty = el('div', 'atlasEmpty');
        empty.append(
          el('small', '', r ? 'Journal only' : 'Current mission'),
          el('h3', '', r ? 'First win in ' + clock(r.time) : 'Your next patch of ground'),
          el(
            'p',
            '',
            r
              ? r.gathered + ' food · ' + r.broods + ' broods · ' + r.found + ' mapped sites'
              : card.goal,
          ),
        );
        if (r && level === 5)
          empty.append(
            el(
              'p',
              '',
              r.foundedAt
                ? 'Daughter founded at ' + clock(r.foundedAt) + ' · ' + r.daughterFood + ' food'
                : 'Home nest only',
            ),
          );
        view.append(empty);
        caption.textContent =
          first || last
            ? 'This recording could not reproduce the race.'
            : 'Finish a race with local storage available to add its map here.';
      }
      detail.replaceChildren(top, view, caption);
    }

    for (const [i, [label, region, , goal]] of chapters.entries()) {
      const level = i + 1,
        r = records[i],
        locked = i > records.length;
      const badge = el('span', 'atlasNumber', number(level));
      const text = el('span', 'atlasLabel');
      text.append(
        el('b', '', label),
        el(
          'span',
          '',
          r ? '✓ First win · ' + clock(r.time) : locked ? 'Locked' : 'Current mission',
        ),
      );
      const card = {
        level,
        r,
        badge,
        title: label,
        goal,
        region,
        first: r ? Reel.get(level, 'first') : null,
        last: locked ? null : Reel.get(level, 'last'),
      };
      const b = button('', () => select(card));
      b.disabled = locked;
      card.b = b;
      b.append(badge, text);
      cards.push(card);
      list.append(b);
    }
    layout.append(list, detail);
    dialog.append(
      head,
      layout,
      el(
        'p',
        'atlasFoot',
        'Each mission starts a new colony. These maps show separate races. Worker numbers belong to one race.',
      ),
    );
    document.body.append(dialog);
    dialog.onclose = () => {
      cancelAnimationFrame(pending);
      dialog.remove();
    };
    dialog.showModal();
    const current = cards[records.length];
    select(current?.last ? current : cards[Math.max(0, records.length - 1)]);
    const todo = cards.filter((c) => c.first && !c.checked);
    function next() {
      if (!dialog.open || !todo.length) return;
      prepare(todo.shift());
      if (todo.length) pending = requestAnimationFrame(next);
    }
    pending = requestAnimationFrame(next);
  }
  return { open };
})();
