// All marks, including radar and past food sightings, use the left seat's view.
function makeField(canvas, mini, tiles) {
  const g = canvas.getContext('2d', { alpha: false });
  function sizeBoard() {
    const w = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2));
    const h = Math.round(w / 1.5);
    if (w !== canvas.width) canvas.width = w;
    if (h !== canvas.height) canvas.height = h;
    return w;
  }
  sizeBoard();
  const actors = makeActors(canvas);
  const world = new Float32Array(704 + 6144);
  const tags = [],
    bodies = [];
  const tau = Math.PI * 2;
  const mint = '#9df2ce',
    amber = '#ffda89',
    coral = '#ff9273';
  function arc(x, y, r, color, width, amount = 1) {
    g.beginPath();
    g.arc(x, y, r, -1.57, -1.57 + tau * amount);
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
  function line(x, y, u, v, z, color) {
    g.save();
    g.setLineDash([7 / z, 5 / z]);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.lineWidth = 4 / z;
    g.strokeStyle = '#1e2a20a0';
    g.stroke();
    g.lineWidth = 2 / z;
    g.strokeStyle = color;
    g.stroke();
    g.restore();
  }
  function badge(cam, label, x, y, color, hit, side = 0) {
    const { z } = cam;
    g.save();
    g.scale(1 / z, 1 / z);
    g.font = '600 15px system-ui';
    const w = g.measureText(label).width + 22,
      h = 29;
    const x0 = x * z - w / 2 + side * (w / 2 + 24),
      y0 = y * z - h / 2;
    // Keep the whole hit rectangle clear of the displayed formations. Try a
    // fixed alternate position rather than dragging the label with a worker.
    const gap = Math.max(34, 58 * z);
    const alternate = side ? [x0 + side * gap, y0] : [x0, y0 - gap];
    const candidates = [[x0, y0], alternate];
    // If a column covers the approach, try the opposite side of Center
    // before shifting the badge sideways over a neighboring food patch.
    if (hit.site === 1) candidates.push(
      [x0, y0 + 2 * (66 * z + 19)],
      [x0 - w / 2 - Math.max(60, 85 * z), y0],
    );
    if (hit.patch != null && !side) {
      // Try the opposite edge of a cache when the nearer shelter or its
      // label occupies the usual spot above the food.
      const below = y0 + 2 * (59 * z + 16);
      candidates.push([x0, below], [x0, below + gap]);
    }
    const position = candidates.find(
      ([left, top]) =>
        left + w > cam.x * z &&
        left < cam.x * z + 1200 &&
        top + h > cam.y * z &&
        top < cam.y * z + 800 &&
        // Keep the bottom-left quarter clear for the inset map when zoomed.
        (cam.w >= 3599 || left >= cam.x * z + 300 || top + h <= cam.y * z + 600) &&
        !bodies.some(([u, v, r]) => u + r > left && u - r < left + w && v + r > top && v - r < top + h) &&
        !tags.some((t) => t.x < left + w && t.x + t.w > left && t.y < top + h && t.y + t.h > top),
    );
    if (!position) {
      g.restore();
      return;
    }
    const [left, top] = position;
    tags.push({ x: left, y: top, w, h, hit });
    g.fillStyle = '#101d19ed';
    g.strokeStyle = color;
    g.lineWidth = 1.4;
    g.beginPath();
    g.roundRect(left, top, w, h, 8);
    g.fill();
    g.stroke();
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, left + w / 2, top + h / 2);
    g.restore();
  }
  function paint(s, cam, selected, pending, drag, memory, phase, issued) {
    const w = sizeBoard();
    const { x, y, z } = cam;
    const k = w / cam.w;
    tags.length = 0;
    g.setTransform(k, 0, 0, k, -x * k, -y * k);
    world.fill(0, 0, 704);
    world.set(s.home, 27);
    // Give the terrain renderer only the currently seen entrance.
    if (s.redNestVisible) world.set(s.redNest, 31);
    else world[31] = world[32] = -1;
    world.set(s.fog, 704);
    s.patches.forEach((p, i) => {
      if (!p || (tiles && foodTile(tiles, p))) return;
      const j = 40 + 16 * i;
      world.set([p.x, p.y, p.stock, 0, 1], j);
      world[j + 10] = p.kind;
      world[j + 11] = live(s, p) ? 1 : 0;
    });
    if (field.naturalWidth) drawTerrain(g, world, 0, cam);
    drawObjects(g, world, s.tick / 30, cam);
    if (tiles) drawFoodTiles(g, s, cam, tiles);
    s.sites.forEach((p, i) => {
      if (p) drawShelter(g, p.x, p.y, i);
    });
    drawFog(g, world, 0, cam);
    if (s.redNest) {
      g.save();
      if (!s.redNestVisible) g.setLineDash([6 / z, 6 / z]);
      arc(...s.redNest, Math.max(66, 20 / z), coral, 2.5 / z);
      g.restore();
    }
    for (const a of s.workers) {
      const t = s.sites[a.order - 2];
      if (t && (a.x !== t.x || a.y !== t.y)) {
        if (a.loaded) line(a.x, a.y, ...s.home, z, '#92efbdac');
        line(...(a.loaded ? s.home : [a.x, a.y]), t.x, t.y, z, '#92efbdac');
      }
    }
    if (pending) {
      const [type, a, b] = pending.cmd;
      if (type === 1) {
        line(...s.scout, a, b, z, amber);
        arc(a, b, 13 / z, amber, 2 / z);
      }
      if (type === 4 || type === 5) {
        const dest = type === 4 ? [s.sites[b].x, s.sites[b].y] : s.home;
        s.workers.forEach((p, i) => {
          if (!(a & (1 << i))) return;
          const origin = p.loaded ? s.home : [p.x, p.y];
          if (p.loaded) line(p.x, p.y, ...s.home, z, amber);
          line(...origin, ...dest, z, amber);
        });
      }
    }
    s.sites.forEach((p, i) => {
      if (!p) return;
      const r = Math.max(70, 32 / z);
      const active = p.ticks === 360 || p.residents;
      const stalledHere = p.nurse && blocked[i] && count(p.residents) >= 2;
      const color = stalledHere ? coral : active ? mint : redNear(s, p) ? coral : amber;
      arc(p.x, p.y, r, '#15221bba', 6 / z);
      arc(p.x, p.y, r, color, 2 / z);
      if (p.ticks) arc(p.x, p.y, r + 5 / z, stalledHere ? coral : mint, 5 / z, p.ticks / 360);
    });
    for (const marker of memory || []) {
      // A report marks the shelter, never a presumed current ant position.
      g.save();
      g.setLineDash([6 / z, 5 / z]);
      arc(...marker, Math.max(70, 32 / z) + 11 / z, coral, 3 / z);
      g.restore();
    }
    const selection = () =>
      actors.centers().forEach((a, i) => {
        if (!a || (i && !(selected & (1 << (i - 1))))) return;
        const active = selected ? i > 0 : i === 0;
        const r = Math.max(23, (i ? 12 : 15) / z);
        arc(...a, r, '#0e241cd9', (active ? 6 : 4) / z);
        arc(...a, r, active ? mint : '#ffde91', (active ? 3 : 1.8) / z);
      });
    actors(g, s, cam, z < 0.8 ? selection : null, phase, issued);
    if (z >= 0.8) selection();
    const rivalScout = actors.enemyCenters()[0];
    if (rivalScout && z < 0.8) {
      // Four open corners distinguish a sighting from our selection ring.
      const [x, y] = rivalScout;
      g.save();
      g.translate(x, y);
      g.scale(1 / z, 1 / z);
      g.beginPath();
      for (const dx of [-1, 1]) {
        for (const dy of [-1, 1]) {
          g.moveTo(6 * dx, 13 * dy);
          g.lineTo(13 * dx, 13 * dy);
          g.lineTo(13 * dx, 6 * dy);
        }
      }
      g.lineWidth = 5;
      g.strokeStyle = '#271811';
      g.stroke();
      g.lineWidth = 2.5;
      g.strokeStyle = coral;
      g.stroke();
      g.restore();
    }
    bodies.length = 0;
    for (const p of [...actors.centers(), ...actors.enemyCenters()]) {
      if (p) bodies.push([p[0] * z, p[1] * z, Math.max(18, 25 * z)]);
    }
    s.sites.forEach((p, i) => {
      if (!p) return;
      const n = redNear(s, p);
      const title = names[i] + (n ? '  ·  ' + nearLabel(s, p, n) : p.ticks === 360 ? '  ✓' : '');
      const center = i === 1;
      badge(
        cam,
        title,
        center ? p.x : p.x - 52,
        center ? p.y - 66 - 19 / z : p.y,
        n ? coral : p.residents ? mint : amber,
        { site: i },
        center ? 0 : -1,
      );
    });
    if (s.redNest) {
      const [x, y] = s.redNest;
      badge(cam, s.redNestVisible ? 'Red nest' : 'Red nest · in fog', x - 55, y, coral, { redNest: true }, -1);
    }
    badge(cam, 'Home', s.home[0] + 45, s.home[1], mint, { home: true }, 1);
    // The larger shelter hit zone at wide zoom can cover nearby food.
    // Keep the whole food tag clear of that zone even under remembered fog.
    for (const site of s.sites) {
      if (site) bodies.push([site.x * z, site.y * z, Math.max(72 * z, 34)]);
    }
    s.patches.forEach((p, i) => {
      if (!p || (!p.stock && !p.target)) return;
      const color = live(s, p) ? (p.kind < 2 ? amber : '#ffb3a8') : '#c4cec3';
      // At field scale the two food sources flanking Center compete for the
      // same space as its badge. Place live IDs beside their own food.
      const center = s.sites[1];
      if (z < 0.8 && center && p.y === center.y && Math.abs(p.x - center.x) < 200 && live(s, p)) {
        const side = Math.sign(p.x - center.x);
        const x = p.x + side * Math.max(0, 70 - 20 / z);
        return badge(cam, foods[p.kind] + ' ' + (i + 1), x, p.y, color, { patch: i }, side);
      }
      const dy = p.y < 112 ? 1 : -1;
      badge(
        cam,
        foods[p.kind] + ' ' + (i + 1) + ' · ' + p.stock + (live(s, p) ? '' : ' seen'),
        p.x,
        p.y + dy * (59 + 16 / z),
        color,
        { patch: i },
      );
    });
    if (drag?.box && drag.moved) {
      g.fillStyle = '#9df2ce25';
      g.strokeStyle = mint;
      g.lineWidth = 1.6 / z;
      g.beginPath();
      g.rect(drag.x, drag.y, drag.u - drag.x, drag.v - drag.y);
      g.fill();
      g.stroke();
    }
    radar(mini, s, cam, selected, memory);
  }
  paint.hit = (x, y, z) =>
    tags.find((t) => x * z >= t.x && x * z <= t.x + t.w && y * z >= t.y && y * z <= t.y + t.h)?.hit;
  paint.centers = actors.centers;
  paint.mode = actors.mode;
  paint.blending = actors.blending;
  paint.resetActors = actors.reset;
  return paint;
}
