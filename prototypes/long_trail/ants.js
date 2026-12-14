// Visible surface workers only. The Grass mesh has a fixed 1200 × 800
// projection. Fit the whole viewport inside it, clipping the excess in 2D.
function makeColonyRenderer(canvas) {
  const history = new Map(),
    poses = new Float32Array(720);
  const body = 1.74,
    leader = body * 1.14;
  const tau = 2 * Math.PI;
  const fallbackOnly = new URLSearchParams(location.search).get('canvas') === '1';
  function layer() {
    const surface = document.createElement('canvas');
    return { surface, swarm: createSwarm(surface) };
  }
  let group, detail;
  if (!fallbackOnly && typeof createSwarm === 'function') {
    try {
      group = layer();
      detail = layer();
    } catch (error) {
      console.warn('Using painted workers', error);
    }
  }

  function bearing(ant, s) {
    if (!ant.duel) return ant.a;
    // Parked opponents can grapple while navigation holds their feet still.
    // Face only a nearby visible body. A nest attack can have no such target.
    let rival;
    let reach = 48;
    for (const other of s.ants) {
      if (other.side === ant.side || other.hp <= 0) continue;
      const gap = Math.hypot(other.x - ant.x, other.y - ant.y);
      if (gap < reach) {
        rival = other;
        reach = gap;
      }
    }
    if (!rival) return ant.a;
    const direction = Math.atan2(rival.y - ant.y, rival.x - ant.x);
    const brace = Math.sin(((s.tick + 7 * ant.id) * tau) / 18);
    return direction + (ant.side ? -1 : 1) * (0.085 * brace + (ant.hit || 0) * 0.016);
  }

  function pose(ant, s) {
    const tick = s.tick;
    const key = ant.side * 32 + ant.id;
    const last = history.get(key);
    const dt = tick - last?.tick;
    if (dt === 0 && last.x === ant.x && last.y === ant.y) return last;
    const dist = last ? Math.hypot(ant.x - last.x, ant.y - last.y) : 0;
    const adjacent = dt > 0 && dt <= 4 && dist <= 12 * dt + 1;
    const walking = adjacent && dist > 0.001;
    let angle = bearing(ant, s);
    if (adjacent) {
      const turn = Math.atan2(Math.sin(angle - last.angle), Math.cos(angle - last.angle));
      const cap = (Math.PI / 4) * dt;
      angle = last.angle + Math.max(-cap, Math.min(cap, turn));
    }
    const scale = ant.id ? body : leader;
    const step = adjacent ? last.step + dist / (11.1 * scale) : key * 0.373;
    const next = { x: ant.x, y: ant.y, angle, tick, step, walking, scale };
    history.set(key, next);
    return next;
  }

  function clear(tick) {
    poses[0] = tick / 30;
    poses[20] = 1;
    for (const base of [0, 360]) {
      poses[base + 9] = 0;
      for (let j = base + 109; j < base + 360; j += 8) poses[j] = 3;
    }
  }
  function put(ant, p, kind) {
    const base = ant.side * 360,
      n = base + 104 + 8 * ant.id;
    poses[base + 9] = Math.max(poses[base + 9], ant.id + 1);
    // The anatomical origin is ahead of the jaw-to-gaster midpoint.
    const offset = ant.side ? 2.9 : 1.74;
    poses[n] = p.x / p.scale + offset * Math.cos(p.angle);
    poses[n + 1] = p.y / p.scale + offset * Math.sin(p.angle);
    poses[n + 2] = p.angle;
    poses[n + 3] = ant.load;
    poses[n + 4] = kind;
    poses[n + 5] = p.walking ? (ant.load ? 2 : 1) : 0;
  }
  function project(g, layer, x, y, width, scale, pixels) {
    const { surface, swarm } = layer;
    const u = Math.max(1, Math.min(800, Math.ceil(pixels / 3)));
    if (surface.width !== 3 * u) {
      surface.width = 3 * u;
      surface.height = 2 * u;
    }
    swarm.draw(poses, x / scale, y / scale, (1200 * scale) / width);
    if (!swarm.ready) throw Error('Worker context unavailable');
    g.drawImage(surface, x, y, width, (width * 2) / 3);
  }

  function painted(g, ant, p, kind, time) {
    const red = ant.side,
      ink = red ? '#511b0b' : '#241c16';
    const c = Math.cos(p.angle),
      d = Math.sin(p.angle);
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.angle);
    g.scale(p.scale, p.scale);
    g.lineCap = g.lineJoin = 'round';
    function oval(x, y, w, h, fill) {
      g.fillStyle = fill;
      g.beginPath();
      g.ellipse(x, y, w, h, 0, 0, tau);
      g.fill();
    }
    function shell(x, w, h, bright, middle, dark) {
      const u = (c - d) * 0.35,
        v = -(c + d) * 0.35;
      const coat = g.createRadialGradient(x + w * u, h * v, 0, x, 0, w);
      coat.addColorStop(0, bright);
      coat.addColorStop(0.23, middle);
      coat.addColorStop(1, dark);
      oval(x, 0, w, h, coat);
    }
    oval(2.4 * (d - c), 2.4 * (d + c), 12, 3.5, 'rgba(44,21,7,.32)');
    g.strokeStyle = ink;
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? 1 : -1,
        pair = i % 3;
      const phase = p.walking ? (p.step + 0.04 + (i % 2) * 0.5) % 1 : 0.29;
      const u = Math.max(0, (phase - 0.58) / 0.42);
      const stride = 11.1 * (0.29 - phase + u ** 3 * (10 + u * (-15 + 6 * u)));
      const x = [8, 1, -8][pair] + stride,
        y = [6, 9, 7][pair] * side;
      g.beginPath();
      g.moveTo(3 - 2 * pair, 0);
      g.lineTo([6, -1, -5][pair] + stride * 0.5, side * 5.5);
      g.lineTo(x, y);
      g.lineWidth = 0.88;
      g.stroke();
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + [3, -1, -4][pair], y + side * 2.1);
      g.lineWidth = 0.55;
      g.stroke();
    }
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(8, side);
      g.lineTo(14, 5 * side);
      g.lineTo(18, side * (3.6 + 1.4 * Math.sin(time * 5 + ant.id + side)));
      g.lineWidth = 0.65;
      g.stroke();
    }
    oval(-2, 0, 5, 1, ink);
    shell(-7.2, 5, 3.65, red ? '#e78f56' : '#948171', red ? '#853415' : '#322d28', '#140e0a');
    shell(1.3, 3.7, 2.1, red ? '#ffb265' : '#a69984', red ? '#ba4b1b' : '#332921', ink);
    shell(8.2, 3.3, 3.05, red ? '#ee9156' : '#a5907b', red ? '#9f3213' : '#2b2725', ink);
    for (const side of [-1, 1]) oval(8.8, side * 2.65, 0.75, 0.52, '#110f09');
    if (ant.load) shell(13, 2.35, 1.95, '#fff4ae', kind >= 2 ? '#db9570' : '#ffbf34', '#682f0b');
    g.restore();
  }

  // Keep small silhouettes readable against the soil at field scale.
  function distant(g, visible, z) {
    if (z >= 0.8) return;
    g.save();
    g.globalAlpha *= Math.min(1, (0.8 - z) / 0.35);
    for (const { ant, p, kind } of visible) {
      const c = Math.cos(p.angle),
        d = Math.sin(p.angle);
      function spot(offset, w, h, color) {
        g.fillStyle = color;
        g.beginPath();
        g.ellipse(p.x + c * offset, p.y + d * offset, w, h, p.angle, 0, tau);
        g.fill();
      }
      const shade = ant.side ? '#86230c' : '#191815';
      spot(-7 * p.scale, 5.7 * p.scale, 3.2 * p.scale + 1.3 / z, shade);
      spot(5 * p.scale, 7.1 * p.scale, 2.6 * p.scale + 1 / z, shade);
      if (ant.load) spot(13.8 * p.scale, 2.25 / z, 2.25 / z, kind >= 2 ? '#f49a76' : '#ffda59');
    }
    g.restore();
  }

  function draw(g, s, cam, t) {
    const visible = [],
      seen = new Set();
    clear(s.tick);
    for (const ant of s.ants) {
      if (ant.hp <= 0) continue;
      const p = pose(ant, s);
      seen.add(ant.side * 32 + ant.id);
      if (
        ant.x < cam.x - 55 ||
        ant.y < cam.y - 55 ||
        ant.x > cam.x + cam.w + 55 ||
        ant.y > cam.y + cam.h + 55
      )
        continue;
      const kind = ant.cargo === undefined ? s.food[ant.patch]?.kind ?? 0 : Math.max(0, ant.cargo);
      visible.push({ ant, p, kind });
      if (ant.id) put(ant, p, kind);
    }
    for (const key of history.keys()) if (!seen.has(key)) history.delete(key);
    if (!visible.length) return;
    distant(g, visible, cam.z);
    if (group?.swarm.ready && detail?.swarm.ready) {
      try {
        const ratio = canvas.width / cam.w;
        const span = Math.max(cam.w, cam.h * 1.5);
        if (poses[9] || poses[369]) project(g, group, cam.x, cam.y, span, body, span * ratio);
        // Render scouts with the same geometry in smaller, higher-scale
        // windows. Their actual positions drive stance, regardless of pan.
        for (const { ant, p, kind } of visible)
          if (!ant.id) {
            clear(s.tick);
            put(ant, p, kind);
            project(g, detail, p.x - 78, p.y - 52, 156, leader, 156 * ratio);
          }
        return;
      } catch (error) {
        group = null;
        console.warn('Switching to painted workers', error);
      }
    }
    for (const { ant, p, kind } of visible) painted(g, ant, p, kind, t);
  }
  draw.mode = () => (group?.swarm.ready && detail?.swarm.ready ? 'webgl2' : 'canvas');
  draw.reset = () => history.clear();
  return draw;
}
