// Paint before ants and labels. A tick is a facing mark, never a route:
// no position history, cargo, destination or inference across lost sight.
function drawContact(g, s, cam) {
  const z = cam.z;
  const rear = 18 * 1.11 * Math.max(0.59, z) + 3; // match drawAnts at whole-yard zoom
  const live = (x, y) =>
    x >= 0 &&
    x < 3600 &&
    y >= 0 &&
    y < 2400 &&
    s[704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5)] === 2;

  // Echo the existing contest alert on the ant itself, only beside a
  // currently visible, stocked patch with our foragers committed to it.
  function contest(x, y) {
    for (let r = 40; r < 296; r += 16) {
      if (!s[r + 4] || !s[r + 11] || !s[r + 2] || !s[r + 6] || !s[r + 13]) continue;
      if ((x - s[r]) ** 2 + (y - s[r + 1]) ** 2 <= 150 ** 2 && live(s[r], s[r + 1])) return true;
    }
    return false;
  }

  for (let a = 424; a < 552; a += 8) {
    if (s[a + 6] !== 1 || s[a + 5] === 3) continue; // match drawAnts, including sparse slots
    const x = s[a],
      y = s[a + 1],
      angle = s[a + 2];
    if (!Number.isFinite(angle) || !live(x, y)) continue;
    if (x < cam.x || x > cam.x + cam.w || y < cam.y || y > cam.y + cam.h) continue;

    const contested = contest(x, y);
    const ticks = new Path2D();
    for (let i = 0; i < (contested ? 2 : 1); i++) {
      const d = rear + 6 * i;
      // Keep the entire brush in sight. Its diameter stays smaller than
      // two fog cells even at the widest zoom, so sample the intervening cells.
      const cx = x - ((d + 2) * Math.cos(angle)) / z;
      const cy = y - ((d + 2) * Math.sin(angle)) / z;
      const r = 7.5 / z;
      if (![cx - r, cx, cx + r].every((u) => live(u, cy - r) && live(u, cy) && live(u, cy + r))) break;
      ticks.moveTo(-d - 4, -4);
      ticks.lineTo(-d, 0);
      ticks.lineTo(-d - 4, 4);
    }
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(1 / z, 1 / z);
    g.lineJoin = g.lineCap = 'round';
    g.setLineDash([]);
    g.globalAlpha *= contested ? 0.94 : 0.76;
    g.lineWidth = 4.4;
    g.strokeStyle = '#351611';
    g.stroke(ticks);
    g.lineWidth = 2.25;
    g.strokeStyle = '#ff9876';
    g.stroke(ticks);
    g.restore();
  }
}
