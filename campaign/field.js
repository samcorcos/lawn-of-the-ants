// A field plate drawn from a single public frame. Seeking never consults a
// later frame or a previously explored map. Only the decorative paper is cached.
const Field = (() => {
  const W = 768,
    H = 512,
    TAU = 2 * Math.PI;
  const ink = '#0c201d',
    cream = '#fff4cf',
    jade = '#71f4d3',
    coral = '#ff8a70';
  const gold = '#ffca65',
    rose = '#ffadb7';
  const food = ['Clover', 'Plum', 'Fly', 'Caterpillar'];
  let paper;
  const mask = document.createElement('canvas');
  mask.width = 96;
  mask.height = 64;
  const fog = mask.getContext('2d');
  const cells = fog.createImageData(96, 64);

  function disk(c, x, y, r, fill, edge, width = 1) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = width;
      c.stroke();
    }
  }

  function line(c, x, y, u, v, color, width = 1) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  // Ink contours, stipple and engraved leaves are cosmetic and invariant
  // across layouts. They do not encode resource abundance or paths.
  function engrave() {
    const sheet = document.createElement('canvas');
    sheet.width = W * 2;
    sheet.height = H * 2;
    const c = sheet.getContext('2d');
    let seed = 149;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const grain = c.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const a = x + 28 * Math.sin(y / 51) + 6 * Math.sin((x - y) / 18);
        const b = y + 19 * Math.cos(x / 84) + 6 * Math.cos((x + y) / 29);
        const slope =
          Math.sin(a / 122) +
          Math.cos(b / 87) +
          0.31 * Math.sin((a + b) / 53) +
          0.18 * Math.cos((a - 2 * b) / 46);
        const contour = Math.max(0, 1 - Math.abs(Math.sin(slope * 11)) * 6);
        const edge = Math.hypot(x / W - 0.5, y / H - 0.5);
        const v = slope * 4 + (rnd() - 0.5) * 10 + contour * 19 - edge * 46;
        const i = 4 * (x + y * W);
        grain.data[i] = 58 + v;
        grain.data[i + 1] = 97 + v;
        grain.data[i + 2] = 76 + v * 0.69;
        grain.data[i + 3] = 255;
      }
    }
    const grainSheet = document.createElement('canvas');
    grainSheet.width = W;
    grainSheet.height = H;
    grainSheet.getContext('2d').putImageData(grain, 0, 0);
    c.scale(2, 2);
    c.drawImage(grainSheet, 0, 0);
    for (let i = 0; i < 90; i++) {
      const side = i % 4,
        x = side < 2 ? W * side : W * rnd(),
        y = side < 2 ? H * rnd() : H * (side - 2);
      c.save();
      c.translate(x, y);
      c.rotate([1.57, -1.57, 3.14, 0][side] + (rnd() - 0.5) * 1.7);
      const k = 0.22 + rnd() * 0.85;
      c.scale(k, k);
      c.fillStyle = i % 2 ? '#112a21b5' : '#63925b41';
      c.strokeStyle = '#adc57f40';
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(0, 8);
      c.bezierCurveTo(-22, -30, 6, -67, 21, -105);
      c.bezierCurveTo(29, -62, 30, -27, 0, 8);
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(0, 5);
      c.quadraticCurveTo(6, -50, 21, -105);
      c.stroke();
      for (let n = 0; n < 9; n++) {
        const u = n / 9,
          v = -10 - u * 88,
          p = 2 + u * 16;
        const w = 12 * Math.sin((0.2 + u * 0.8) * Math.PI);
        line(c, p, v, p + w, v - w * 1.7, '#cee19040', 0.65);
        line(c, p, v, p - w * 0.9, v - w * 1.3, '#cee19040', 0.65);
      }
      c.restore();
    }
    for (let n = 0; n < 290; n++) {
      const x = rnd() * W,
        y = rnd() * H;
      for (let i = 0; i < 5; i++)
        disk(c, x + 14 * rnd(), y + 7 * rnd(), 0.2 + rnd() * 0.96, i % 2 ? '#19302365' : '#d2dc9035');
    }
    return sheet;
  }

  function ground(c, s, yard) {
    paper ||= engrave();
    c.drawImage(paper, 0, 0, W, H);
    if (yard) {
      for (let i = 0; i < 6144; i++) {
        const p = i * 4;
        cells.data[p] = 9;
        cells.data[p + 1] = 28;
        cells.data[p + 2] = 27;
        cells.data[p + 3] = [228, 112, 0][s[704 + i]];
      }
      fog.putImageData(cells, 0, 0);
      c.drawImage(mask, 0, 0, W, H);
    }
    for (let x = 64; x < W; x += 64)
      for (let y = 64; y < H; y += 64) {
        line(c, x - 3, y, x + 3, y, '#f1ecc336', 0.8);
        line(c, x, y - 3, x, y + 3, '#f1ecc336', 0.8);
      }
    c.save();
    c.translate(W - 37, 44);
    disk(c, 0, 0, 15, null, '#fef1c268');
    c.fillStyle = '#f8edc0ce';
    c.font = 'bold 11px Georgia';
    c.textAlign = 'center';
    c.fillText('N', 0, -22);
    c.fill(new Path2D('M0 -18 L5 0 L0 -3 L-5 0Z M0 17 L-3 1 L0 4 L3 1Z'));
    line(c, -19, 0, 19, 0, '#f1efc7bb');
    c.restore();
  }

  function flow(c, from, to, color, t, load, active) {
    c.save();
    const a = Math.min(1, (active ? 0.72 : 0.18) + load * 0.42);
    c.globalAlpha = a;
    line(c, ...from, ...to, ink, 6 + load * 3);
    c.globalAlpha = a * 0.35;
    line(c, ...from, ...to, color, 5 + load * 2);
    c.globalAlpha = a;
    c.setLineDash([6, 7]);
    c.lineDashOffset = active ? -((t * 27) % 13) : 0;
    line(c, ...from, ...to, color, 1.9);
    c.restore();
  }

  // Small natural history illustrations keep a renewable blossom distinct
  // from a finite cache, even at the same remaining quantity.
  function icon(c, kind) {
    c.save();
    if (kind === 0) {
      for (let j = 0; j < 3; j++) {
        c.rotate(TAU / 3);
        c.fillStyle = '#a1d96c';
        c.fill(new Path2D('M0 0 C-11 -5 -5 -11 0 -8 C5 -11 11 -5 0 0'));
        line(c, 0, 0, 0, -7, '#456644');
      }
      disk(c, 0, 0, 2.1, cream);
    } else if (kind === 1) {
      line(c, 0, -2, 3, -9, '#c7d58c', 2);
      disk(c, 0, 1, 8, '#993769', '#fc91a5');
      disk(c, 0, 1, 5.5, '#ffaf66');
      c.fillStyle = '#8d4733';
      c.beginPath();
      c.ellipse(0, 1, 2.6, 4, 0.36, 0, TAU);
      c.fill();
    } else if (kind === 2) {
      c.rotate(-0.58);
      for (const side of [-1, 1]) {
        c.fillStyle = '#caeee1';
        c.beginPath();
        c.ellipse(side * 4, 1, 3.2, 6, -side * 0.48, 0, TAU);
        c.fill();
        disk(c, side * 2.3, -5.6, 2.3, '#ff8f75');
      }
      disk(c, 0, 5, 3.6, '#339a91', ink);
      disk(c, 0, -1, 4.5, '#81d8d4', ink);
    } else if (kind === 3) {
      for (let j = 0; j < 7; j++) {
        const a = j * 0.62 - 0.42,
          x = 6 * Math.cos(a),
          y = 6 * Math.sin(a) - 1;
        disk(c, x, y, 3.75, j === 6 ? '#ffcf63' : '#aed65b', ink, 0.7);
        disk(c, x - 1, y - 1, 1, j === 6 ? ink : '#f9ffc4');
      }
    } else {
      c.fillStyle = '#cc7247';
      c.fill(new Path2D('M-8 -3H8L6 8H-6Z'));
      line(c, -9, -3, 9, -3, '#ffc090', 3);
      disk(c, -3, -7, 3.5, '#a0c778');
      disk(c, 3, -7, 3, '#6bb88b');
    }
    c.restore();
  }

  function ant(c, x, y, a, shade, load, size, scout) {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.scale(size, size);
    if (scout) {
      const halo = c.createRadialGradient(0, 0, 4, 0, 0, 24);
      halo.addColorStop(0, '#baffe295');
      halo.addColorStop(1, '#42ffd000');
      disk(c, 0, 0, 24, halo);
      disk(c, 0, 0, 10, ink, jade, 1.7);
    }
    for (const side of [-1, 1]) {
      for (let i = -1; i <= 1; i++) line(c, i, 0, 4 * i, side * 4, shade, 1.25);
      line(c, 3, 0, 7, side * 3, shade, 0.9);
    }
    disk(c, -3.5, 0, 3, shade, ink, 0.8);
    disk(c, 0.5, 0, 2, shade, ink, 0.7);
    disk(c, 4, 0, 2.3, shade, ink, 0.65);
    if (load) disk(c, 8, 0, 3.1, load, ink, 0.8);
    c.restore();
  }

  function pin(c, p, scale) {
    const { x, y, color, r, kind, age } = p;
    c.save();
    c.translate(x, y);
    if (age !== null) {
      c.globalAlpha = 0.83;
      c.setLineDash([3, 3]);
    }
    disk(c, 0, 0, r, '#10281ff2', color, 1.6);
    c.setLineDash([]);
    if (kind === 'nest') {
      for (let i = 0; i < 3; i++) {
        c.rotate(TAU / 3);
        line(c, 0, 0, 0, -r * 0.64, color, 1.6);
        disk(c, 0, -r * 0.59, r * 0.15, ink, color, 1.5);
      }
      disk(c, 0, 0, r * 0.25, color);
    } else if (kind === 'march') {
      c.strokeStyle = color;
      c.lineWidth = 1.7;
      c.stroke(new Path2D('M-5 -4L0 0L-5 4 M1 -4L6 0L1 4'));
    } else {
      c.scale(scale, scale);
      icon(c, kind);
    }
    c.restore();
  }

  // Choose the least crowded placement around each point. Static landmark
  // positions have priority so moving ants don't shuffle the text around.
  function annotate(c, places, yard, traffic, scout, selected) {
    const boxes = places.map((p) => [p.x, p.y, p.r + 3, p.r + 3]);
    boxes.push([W - 37, 39, 22, 29], [...scout, 12, 12]);
    const size = yard ? 13 : 15;
    for (const { x, y, r, color, name, age } of places) {
      const note = age === null ? '' : age + 's ago';
      c.font = '650 ' + size + 'px system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const hw = Math.ceil(c.measureText(name).width / 2) + 8,
        hh = note ? 18 : 13;
      let best = Infinity,
        cx,
        cy;
      const side = x < W / 2 ? -1 : 1;
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [side, 0],
        [-side, 0],
        [side, -1],
        [side, 1],
        [-side, -1],
        [-side, 1],
      ]) {
        const u = Math.min(W - hw - 4, Math.max(hw + 4, x + dx * (r + hw + 5)));
        const v = Math.min(H - hh - 4, Math.max(hh + 4, y + dy * (r + hh + 5)));
        // Keep the live selection ring and its ant clear of label backgrounds.
        // Other workers may pass behind labels without moving them.
        if (
          selected &&
          Math.abs(u - selected.x) < hw + selected.r + 4 &&
          Math.abs(v - selected.y) < hh + selected.r + 4
        )
          continue;
        let cost = 0;
        for (const [a, b, w, h] of boxes) {
          cost += Math.max(0, w + hw + 2 - Math.abs(u - a)) * Math.max(0, h + hh + 2 - Math.abs(v - b));
        }
        // Avoid active routes as a whole. Drawing a worker should never
        // cover the remaining stock on a label it happens to pass.
        for (const [px, py] of traffic) {
          if (Math.abs(px - u) < hw + 6 && Math.abs(py - v) < hh + 5) cost += 12;
        }
        if (cost < best) {
          best = cost;
          cx = u;
          cy = v;
        }
        if (!cost) break;
      }
      boxes.push([cx, cy, hw, hh]);
      const a = Math.atan2(cy - y, cx - x);
      line(c, x + r * Math.cos(a), y + r * Math.sin(a), cx, cy, color, 1.2);
      c.beginPath();
      c.roundRect(cx - hw, cy - hh, 2 * hw, 2 * hh, 7);
      c.fillStyle = '#0b211ef5';
      c.fill();
      c.strokeStyle = color + '85';
      c.lineWidth = 1;
      if (note) c.setLineDash([3, 3]);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = color;
      c.fillText(name, cx, cy + (note ? -7 : 0));
      if (note) {
        c.font = '12px system-ui, sans-serif';
        c.fillStyle = '#e0e4cf';
        c.fillText(note, cx, cy + 7);
      }
    }
  }

  function draw(canvas, level, s, worker = null) {
    if (canvas.width !== W * 2) canvas.width = W * 2;
    if (canvas.height !== H * 2) canvas.height = H * 2;
    const c = canvas.getContext('2d');
    c.save();
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.lineCap = c.lineJoin = 'round';
    const yard = level >= 4,
      planter = level === 5,
      unit = W / (yard ? 3600 : 1200);
    const at = (i) => [s[i] * unit, s[i + 1] * unit];
    const t = s[0],
      home = at(27),
      scout = at(yard ? 296 : 104);
    const seenAt = (x, y) => s[704 + Math.floor(x / 37.5) + 96 * Math.floor(y / 37.5)] === 2;
    const places = [],
      traffic = [];
    const add = ([x, y], kind, name, color, r, age = null) =>
      places.push({ x, y, kind, name, color, r, age });
    ground(c, s, yard);
    add(home, 'nest', planter && s[553] === 1 ? 'Home · Gathering' : 'Home', jade, yard ? 16 : 24);
    if (!yard) add(at(387), 'nest', 'Red nest', coral, 24);
    else if (s[31] >= 0 && s[32] >= 0)
      add(at(31), 'nest', seenAt(s[31], s[32]) ? 'Red nest' : 'Red nest · mapped', coral, 16);

    if (planter) {
      for (const j of [576, 584]) {
        if (!s[j]) continue;
        const prefix = j === 576 ? 'North' : 'South',
          owner = s[j + 3];
        add(
          at(j + 1),
          4,
          prefix + ' · ' + ['Planter', 'Daughter', 'Rival'][owner],
          [gold, jade, coral][owner],
          13,
          s[j + 4] ? null : Math.ceil(t - s[j + 5]),
        );
      }
      if (s[553] === 2 || s[553] === 4) {
        const dest = 576 + 8 * s[554];
        if (s[553] === 4 || s[dest])
          flow(c, at(555), s[553] === 4 ? home : at(dest + 1), gold, t, 0.5, true);
        add(at(555), 'march', s[553] === 2 ? 'Expedition' : 'Returning', gold, 11);
      }
      if (s[565])
        add(
          at(566),
          'march',
          ['', 'Reds gathering', 'Red expedition', '', 'Reds returning'][s[565]],
          coral,
          11,
        );
      else if (s[568] && !seenAt(s[569], s[570]))
        add(at(569), 'march', 'Red expedition', coral, 10, Math.ceil(t - s[571]));
    }
    for (let i = 0; i < (yard ? 16 : 4); i++) {
      const j = 40 + 16 * i;
      // Grass stock is public even before the first worker earns a route.
      if (yard && !s[j + 4]) continue;
      const kind = yard ? s[j + 10] : i,
        point = at(j),
        stale = yard && !s[j + 11];
      add(
        point,
        kind,
        food[kind] + ' · ' + s[j + 2],
        kind < 2 ? gold : rose,
        yard ? 12 : 21,
        stale ? Math.ceil(t - s[j + 9]) : null,
      );
      for (let side = 0; side < (yard ? 1 : 2); side++) {
        const b = j + 360 * side;
        if (!s[b + 5] && !s[b + 6] && s[b + 8] < 0.035) continue;
        let nest = side ? 387 : 27;
        if (planter && s[553] === 3) {
          const distance = (k) => (s[j] - s[k]) ** 2 + (s[j + 1] - s[k + 1]) ** 2;
          if (distance(555) < distance(27)) nest = 555;
        }
        const [x, y] = at(nest),
          dx = point[0] - x,
          dy = point[1] - y;
        const steps = Math.ceil(Math.hypot(dx, dy) / 10);
        if (s[b + 5] || s[b + 6])
          for (let j = 0; j < steps; j++) traffic.push([x + (dx * j) / steps, y + (dy * j) / steps]);
        flow(c, point, [x, y], side ? coral : jade, t, s[b + 8], !!s[b + 6]);
      }
    }
    if (s[18] >= 0 && s[19] >= 0) {
      c.setLineDash([2, 5]);
      line(c, ...scout, ...at(18), cream, 1.3);
      c.setLineDash([]);
      disk(c, ...at(18), 4, null, cream, 1.4);
    }

    for (const p of places) pin(c, p, yard ? 0.95 : 1.6);
    let focus, selected;
    for (let side = 1; side >= 0; side--) {
      const base = yard ? 296 + 128 * side : 104 + 360 * side;
      for (let i = (yard ? 16 : s[9 + 360 * side]) - 1; i >= 0; i--) {
        const a = base + 8 * i;
        if (yard && !s[a + 6]) continue;
        const state = s[a + 5],
          route = s[a + 4];
        const chosen = side === 0 && worker === i;
        if (!chosen && (state === 3 || (state === 0 && i !== 0))) continue;
        const kind = route < 0 ? -1 : yard ? s[50 + 16 * route] : route;
        const load = s[a + 3] ? (kind < 0 ? cream : kind < 2 ? gold : rose) : null;
        if (chosen) {
          const [x, y] = at(a);
          selected = { x, y, r: yard ? 10.5 : 15, angle: s[a + 2], load };
        } else if (!i && !side) focus = [s[a + 2], load];
        else ant(c, ...at(a), s[a + 2], side ? coral : jade, load, yard ? 0.68 : 0.98, false);
      }
    }
    annotate(c, places, yard, traffic, scout, selected);
    if (focus) ant(c, ...scout, focus[0], jade, focus[1], 1.15, true);
    if (selected) {
      const { x, y, r, angle, load } = selected;
      disk(c, x, y, r, ink, ink, 4);
      disk(c, x, y, r, null, '#ffda82', 2);
      ant(c, x, y, angle, jade, load, yard ? 0.94 : 1.2, false);
    }
    c.restore();
    canvas.setAttribute(
      'aria-label',
      places.map((p) => p.name + (p.age === null ? '' : ' seen ' + p.age + ' seconds ago')).join(', '),
    );
  }
  return { draw };
})();
