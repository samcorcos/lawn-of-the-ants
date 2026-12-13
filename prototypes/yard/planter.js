// Live artwork uses only this seat's view. Remembered sightings are labels,
// never a substitute for visible terrain, workers or a moving expedition.
function drawPlanter(g, s, t, cam, selected, clean = false) {
  if (s[552]) planterLayer.paint(g, s, t, cam, clean);
}

function drawPlanterLabels(g, s, t, cam) {
  if (s[552]) planterLayer.labels(g, s, t, cam);
}

function drawPlanterMini(m, s) {
  if (s[552]) planterLayer.mini(m, s);
}

const planterLayer = (() => {
  const tau = 2 * Math.PI;
  const colors = ['#ffcc85', '#81f9d7', '#ffa086'];
  const ink = '#12201b';
  const tiles = new Map();

  // Bake each discovered planter once per construction state. The artwork
  // seed changes its leaves and chips without reading the scenario seed.
  function clay(i, dug) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 576;
    const c = tile.getContext('2d');
    c.setTransform(2.4, 0, 0, 2.4, 288, 288);
    let seed = 35167 + i;
    const unit = () => (seed = Math.imul(48271, seed) >>> 0) / 4294967296;
    const ramp = (g, ...stops) => {
      stops.forEach((color, index) => g.addColorStop(index / (stops.length - 1), color));
      return g;
    };
    const light = (r, ...stops) => ramp(c.createLinearGradient(-r, -r, r, r), ...stops);
    function oval(x, y, w, h, color, angle = 0) {
      c.beginPath();
      c.ellipse(x, y, w, h, angle, 0, tau);
      c.fillStyle = color;
      c.fill();
    }
    function edge(x, y, r, from, to, color, width) {
      c.beginPath();
      c.arc(x, y, r, from, to);
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke();
    }
    function grit(radius, width, count) {
      for (let j = 0; j < count; j++) {
        const a = unit() * tau;
        const d = radius + unit() * width;
        const x = d * Math.cos(a),
          y = d * Math.sin(a);
        const w = 0.5 + unit() ** 3 * 3.9;
        oval(x + w * 0.32, y + w * 0.38, w * 1.15, w * 0.92, '#1e0f09bd', a);
        oval(x, y, w, w * 0.79, `hsl(${18 + unit() * 18} 37% ${17 + unit() * 28}%)`, a);
        oval(x - w * 0.33, y - w * 0.39, w * 0.56, w * 0.27, '#ffcf917b', a);
      }
    }
    c.save();
    c.translate(8, 15);
    c.scale(1, 0.94);
    oval(
      0,
      0,
      105,
      105,
      ramp(c.createRadialGradient(0, 0, 47, 0, 0, 105), '#241306cb', '#271508a9', '#27150800'),
    );
    c.restore();
    // Sloped pot wall and projecting lip.
    oval(0, 15, 72, 66, light(53, '#914326', '#b14f2b', '#562419'));
    oval(0, 9, 74, 69, '#401b16');
    oval(0, 5, 77, 72, light(54, '#f39854', '#bb532a', '#7a301e'));
    c.save();
    c.scale(1, 0.93);
    oval(0, 0, 77, 77, light(54, '#ffd597', '#f5a76c', '#da7243', '#ffb677'));
    edge(0, 0, 76, 2.6, 5.35, '#fff0bfce', 2);
    edge(0, 0, 73, 0, tau, '#ffdeaf6a', 1.5);
    oval(0, 0, 64, 64, light(48, '#572316', '#89381d', '#d67a4b', '#ffc482'));
    edge(0, 0, 65, 0, tau, '#ffd5a574', 1.4);
    // Pores and a small irregular notch on the outer rim.
    for (let j = 0; j < 1200; j++) {
      const a = unit() * tau,
        d = 58 + unit() * 18;
      oval(
        d * Math.cos(a),
        d * Math.sin(a),
        0.3 + unit() * 0.69,
        0.19 + unit() * 0.35,
        unit() < 0.5 ? '#ffd29887' : '#74351c5d',
        a,
      );
    }
    c.save();
    c.rotate(i ? 2.73 : -0.6);
    const nick = new Path2D('M66 -9 L71 -4 L77 -5 L77 7 L68 3 L62 6 L66 -2 Z');
    c.fillStyle = '#7f3622';
    c.fill(nick);
    c.translate(-1, -2);
    c.strokeStyle = '#ffe2ad';
    c.lineWidth = 1.5;
    c.stroke(nick);
    c.restore();
    oval(1, 4, 59, 59, light(50, '#140f06', '#59341f', '#885337'));
    grit(2, 54, 1190);
    oval(
      1,
      4,
      59,
      59,
      ramp(c.createRadialGradient(20, 19, 26, 11, 12, 72), '#29130700', '#2913073d', '#1d0c03ca'),
    );
    c.restore();

    // Two rosettes with curled, waxy margins. A tiny drop catches the
    // same upper-left key light as the ceramic and the flowerpot soil.
    function rosette(x, y, size, rotation) {
      c.save();
      c.translate(x, y);
      c.scale(size, size);
      oval(6, 9, 47, 43, ramp(c.createRadialGradient(6, 9, 20, 6, 9, 47), '#170e04cb', '#25180300'));
      const leaf = new Path2D('M-3 0 C-4 -11 -27 -18 0 -45 C26 -22 6 -16 4 -2 Z');
      const cool = i === 0;
      for (let j = 0; j < 24; j++) {
        const a = rotation + 2.39996 * j,
          w = (1 - j / 27) * (0.9 + unit() * 0.23);
        c.save();
        c.rotate(a);
        c.scale(w, w);
        c.fillStyle = '#152814aa';
        c.translate(2, 4);
        c.fill(leaf);
        c.translate(-2, -4);
        const lit = Math.sin(a) - Math.cos(a) < 0;
        const grad = c.createLinearGradient(lit ? -13 : 13, -8, lit ? 13 : -13, -36);
        c.fillStyle = cool
          ? ramp(grad, '#233b23', '#45935d', '#b9e098', '#6db284')
          : ramp(grad, '#3e4415', '#89a12a', '#dcea83', '#77933c');
        c.fill(leaf);
        c.strokeStyle = cool ? '#c1f5bac7' : '#fff097bc';
        c.lineWidth = 1.1;
        c.stroke(leaf);
        c.fillStyle = '#21311c4a';
        c.fill(new Path2D('M-3 -2 Q-1 -21 0 -43 Q5 -17 4 -2 Z'));
        c.fillStyle = '#f7ffe3ab';
        c.fill(new Path2D('M-8 -21 Q-9 -33 0 -44 Q-8 -33 -8 -21'));
        c.restore();
      }
      oval(
        -18,
        -9,
        4.8,
        4.6,
        ramp(c.createRadialGradient(-18, -9, 0, -18, -9, 5), '#d2f0b154', '#417f52b3', '#f1f5c8'),
      );
      oval(-19, -11, 1.7, 1.2, '#ffffff', -0.65);
      c.restore();
    }
    const side = i ? 1 : -1;
    rosette(side * 33, -32, 1.02, i);
    rosette(-side * 37, -27, 0.49, -i);
    rosette(-side * 48, 5, 0.36, 1.3);
    if (dug) {
      grit(15, 10, 280);
      oval(0, 0, 17, 14, light(12, '#230d06', '#9c643a', '#ffbd78'));
      oval(0, -1, 15, 12, light(12, '#0b0805', '#1f1107', '#5f3013'));
      grit(15, 3, 37);
    }
    return tile;
  }

  function paint(c, s, t, cam, clean) {
    for (let i = 0; i < 2; i++) {
      const b = 576 + i * 8,
        x = s[b + 1],
        y = s[b + 2];
      if (
        !s[b] ||
        !s[b + 4] ||
        x < cam.x - 120 ||
        x > cam.x + cam.w + 120 ||
        y < cam.y - 120 ||
        y > cam.y + cam.h + 120
      )
        continue;
      const dug = !!s[b + 3],
        key = i + 2 * Number(dug);
      if (!tiles.has(key)) tiles.set(key, clay(i, dug));
      c.drawImage(tiles.get(key), x - 120, y - 120, 240, 240);
    }
    // A travelling party carries amber provisions. The rear party leaves
    // empty-handed after losing a site. Rival supplies require both the
    // marching party and the individual carrier to be in the current view.
    for (let j = 304; j < 552; j += 8) {
      const rival = j >= 424;
      if (s[rival ? 565 : 553] !== 2 || s[j + 6] !== 1 || s[j + 5] !== 5) continue;
      const scale = Math.max(1, 0.59 / cam.z) * (rival ? 1.11 : 1);
      const x = s[j] + Math.cos(s[j + 2]) * 20 * scale;
      const y = s[j + 1] + Math.sin(s[j + 2]) * 20 * scale;
      c.save();
      c.translate(x, y);
      c.scale(scale, scale);
      const amber = c.createRadialGradient(-2, -2, 0, -2, -2, 8);
      for (const [offset, color] of [
        [0, '#ffffe8'],
        [0.32, '#ffdd6c'],
        [0.75, '#ee9128'],
        [1, '#974815'],
      ])
        amber.addColorStop(offset, color);
      c.fillStyle = amber;
      c.beginPath();
      c.arc(0, 0, 5.25, 0, tau);
      c.fill();
      c.strokeStyle = '#59320c';
      c.lineWidth = 0.84;
      c.stroke();
      c.restore();
    }
    // Only the player's own dispatch has a known destination. Never infer
    // the opposing caravan's route from a glimpse of its escort.
    if (!clean && (s[553] === 2 || s[553] === 4)) {
      const b = 576 + 8 * s[554],
        returning = s[553] === 4;
      if (!returning && !s[b]) return;
      c.save();
      c.beginPath();
      c.moveTo(s[555], s[556]);
      c.lineTo(returning ? s[27] : s[b + 1], returning ? s[28] : s[b + 2]);
      c.lineCap = 'round';
      c.setLineDash([4 / cam.z, 9 / cam.z]);
      c.lineDashOffset = yardMotion.routeDisplaySpec(t, true, {
        k: 1 / cam.z,
        dashPeriod: 13,
        speed: -18,
      }).dashOffset;
      c.lineWidth = 4 / cam.z;
      c.strokeStyle = '#173523a0';
      c.stroke();
      c.lineWidth = 2 / cam.z;
      c.strokeStyle = '#ffde8d';
      c.stroke();
      c.restore();
    }
  }

  function markers(s) {
    const places = [];
    for (let i = 0; i < 2; i++) {
      const b = 576 + 8 * i;
      if (!s[b]) continue;
      const owner = s[b + 3];
      const name =
        (i ? 'South' : 'North') + (owner === 1 ? ' · Daughter' : owner === 2 ? ' · Rival' : '');
      places.push({
        x: s[b + 1],
        y: s[b + 2],
        color: colors[owner],
        name,
        age: s[b + 4] ? null : Math.ceil(s[0] - s[b + 5]),
        pot: true,
      });
    }
    if (s[553] === 2 || s[553] === 4) {
      places.push({
        x: s[555],
        y: s[556],
        kind: 'expedition',
        color: colors[1],
        name: s[553] === 2 ? 'Expedition' : 'Returning',
        age: null,
      });
    }
    if (s[565]) {
      places.push({
        x: s[566],
        y: s[567],
        kind: 'rival',
        color: colors[2],
        name: s[565] === 1 ? 'Reds gathering' : s[565] === 2 ? 'Red expedition' : 'Reds returning',
        age: null,
      });
    } else if (s[568]) {
      const x = s[569],
        y = s[570];
      // If the last known patch of ground is in view and empty, no ghost.
      const cell = Math.floor((x * 96) / 3600) + Math.floor((y * 64) / 2400) * 96;
      if (x >= 0 && y >= 0 && s[704 + cell] !== 2)
        places.push({ x, y, color: colors[2], name: 'Reds', age: Math.ceil(s[0] - s[571]) });
    }
    return places;
  }

  function labels(c, s, t, cam) {
    const k = (cam.z < 0.68 ? 0.87 : 1) / cam.z;
    const places = markers(s);
    const boxes = [];
    const block = (x, y, r) => boxes.push([x, y, r, r]);
    for (const p of places) block(p.x, p.y, p.pot ? 65 : 24);
    for (let j = 40; j < 296; j += 16) if (s[j + 4] && s[j + 11]) block(s[j], s[j + 1], 53);
    for (const j of [27, 31]) if (s[j] >= 0) block(s[j], s[j + 1], 68 + 34 * k);
    block(s[296], s[297], 28);
    c.save();
    c.lineJoin = 'round';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 15px system-ui, sans-serif';
    for (const p of places) {
      const { x, y, color, name, age, pot } = p;
      const stale = age !== null;
      if (x < cam.x || y < cam.y || x > cam.x + cam.w || y > cam.y + cam.h) continue;
      const cue = p.kind ? yardMotion.alertCueSpec(p.kind, t) : null;
      // Include the badge when measuring the label so it respects occupied
      // food controls and never floats over an unrelated target.
      const prefix = cue?.doubleBorder ? cue.badgeGlyph + ' ' : '';
      const text = stale ? name + ' · ' + age + 's ago' : prefix + name;
      const w = Math.ceil(c.measureText(text).width) + 24;
      const hw = (w * k) / 2,
        hh = 15 * k;
      const radius = pot ? 79 : 42 + 7 * k;
      c.save();
      if (stale) c.setLineDash([4 * k, 5 * k]);
      c.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * tau) / 4 + (cue?.rotation ?? 0);
        const margin = radius * 0.47 + 3 * k;
        if (yardMarkers.occupied(x + Math.cos(a) * radius, y + Math.sin(a) * radius, margin, margin))
          continue;
        c.moveTo(x + Math.cos(a - 0.45) * radius, y + Math.sin(a - 0.45) * radius);
        c.arc(x, y, radius, a - 0.45, a + 0.45);
      }
      c.strokeStyle = ink;
      c.lineWidth = 5 * k;
      c.stroke();
      c.strokeStyle = color;
      c.lineWidth = 2.3 * k;
      c.stroke();
      c.restore();

      // Pack annotation boxes around both the artwork and the tappable
      // food labels. On a congested map the ring is still readable alone.
      let label = null;
      for (const [dx, dy] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ]) {
        const u = x + dx * (radius + hw + 8 * k),
          v = y + dy * (radius + hh + 7 * k);
        if (u - hw < cam.x || u + hw > cam.x + cam.w || v - hh < cam.y || v + hh > cam.y + cam.h)
          continue;
        if (yardMarkers.occupied(u, v, hw + 5 * k, hh + 4 * k)) continue;
        if (
          boxes.some(
            ([cx, cy, a, b]) => Math.abs(cx - u) < a + hw + 4 * k && Math.abs(cy - v) < b + hh + 4 * k,
          )
        )
          continue;
        label = [u, v];
        break;
      }
      if (!label) continue;
      const [u, v] = label;
      boxes.push([u, v, hw, hh]);
      yardMarkers.reserve(u, v, hw, hh);
      c.save();
      const theta = Math.atan2(v - y, u - x);
      c.beginPath();
      c.moveTo(x + Math.cos(theta) * radius, y + Math.sin(theta) * radius);
      c.lineTo(u, v);
      c.strokeStyle = color;
      c.lineWidth = 1.6 * k;
      c.stroke();
      c.translate(u, v);
      c.scale(k, k);
      c.beginPath();
      c.roundRect(-w / 2, -15, w, 30, 7);
      c.fillStyle = ink;
      c.fill();
      if (stale) c.setLineDash([4, 4]);
      c.lineWidth = 1.7;
      c.strokeStyle = color;
      c.stroke();
      c.fillStyle = stale ? '#e4e3d8' : color;
      c.fillText(text, 0, 0.5);
      c.restore();
    }
    // Keep the final red carrier caption off entrances and visible food.
    for (const place of places) if (place.pot) yardMarkers.reserve(place.x, place.y, 70, 70);
    for (let j = 40; j < 296; j += 16)
      if (s[j + 4] && s[j + 11]) yardMarkers.reserve(s[j], s[j + 1], 52, 52);
    c.restore();
  }

  function mini(m, s) {
    m.save();
    m.setTransform(m.canvas.width / 450, 0, 0, m.canvas.height / 300, 0, 0);
    m.lineJoin = 'round';
    for (const { x, y, color, pot, age } of markers(s)) {
      m.save();
      m.translate(x / 8, y / 8);
      m.beginPath();
      if (pot) {
        m.moveTo(-7, -4);
        m.lineTo(7, -4);
        m.lineTo(4, 6);
        m.lineTo(-4, 6);
        m.closePath();
        m.moveTo(-9, -5);
        m.lineTo(9, -5);
      } else {
        m.arc(0, 0, 6.5, 0, tau);
      }
      if (pot) {
        m.fillStyle = ink;
        m.fill();
      }
      if (age !== null) m.setLineDash([4, 3]);
      m.lineWidth = 4;
      m.strokeStyle = ink;
      m.stroke();
      m.lineWidth = 2.4;
      m.strokeStyle = color;
      m.stroke();
      m.restore();
    }
    m.restore();
  }
  return { paint, labels, mini };
})();
