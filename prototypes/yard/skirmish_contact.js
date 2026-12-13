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
      if (!liveContest(s, r)) continue;
      if ((x - s[r]) ** 2 + (y - s[r + 1]) ** 2 <= 150 ** 2) return true;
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

// One field annotation for the observed worker. This HUD pass runs above the
// decorative mist so the first glimpse at the edge of sight remains legible.
// A stale report loses its cargo flag and brackets immediately. No track,
// extrapolation or hidden worker data is available to this painter.
function drawSighting(g, report, cam) {
  if (!report || report.nest) return;
  const { x, y } = report;
  if (x < cam.x || x >= cam.x + cam.w || y < cam.y || y >= cam.y + cam.h) return;
  const live = report.at !== undefined;
  const radius = live ? Math.max(19, 22 * cam.z) : 10;
  const label = live ? (report.loaded ? 'Carrier' : 'Red') : report.text;
  const accent = live ? '#ff9980' : '#ebc3a7';
  g.save();
  g.translate(x, y);
  g.scale(1 / cam.z, 1 / cam.z);
  g.lineCap = 'round';
  g.beginPath();
  if (live) {
    for (const dx of [-1, 1]) {
      for (const dy of [-1, 1]) {
        g.moveTo(dx * (radius - 8), dy * radius);
        g.lineTo(dx * radius, dy * radius);
        g.lineTo(dx * radius, dy * (radius - 8));
      }
    }
  } else {
    g.setLineDash([3, 5]);
    g.arc(0, 0, radius, 0, Math.PI * 2);
  }
  g.lineWidth = 5;
  g.strokeStyle = '#281910e0';
  g.stroke();
  g.lineWidth = 2.4;
  g.strokeStyle = accent;
  g.stroke();
  g.setLineDash([]);
  g.font = '700 16px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const half = Math.ceil(g.measureText(label).width / 2) + 9;
  const middle = Math.max(half - (x - cam.x) * cam.z, Math.min(0, (cam.x + cam.w - x) * cam.z - half));
  // Food badges, nests and planter reports are already on the canvas.
  // In a crowd, keep the brackets and let the HUD carry the text.
  const side = radius + half + 5;
  const position = [[middle, -radius - 30], [middle, radius + 4], [side, -13], [-side, -13]]
    .find(([dx, dy]) => {
      const u = x + dx / cam.z, v = y + (dy + 13) / cam.z;
      const hw = half / cam.z, hh = 13 / cam.z;
      return u - hw >= cam.x && u + hw <= cam.x + cam.w &&
        v - hh >= cam.y && v + hh <= cam.y + cam.h &&
        !yardMarkers.occupied(u, v, hw + 3 / cam.z, hh + 3 / cam.z);
    });
  if (!position) {
    g.restore();
    return;
  }
  const [offset, top] = position;
  g.fillStyle = '#2c1b16ef';
  g.beginPath();
  g.roundRect(offset - half, top, 2 * half, 26, 6);
  g.fill();
  g.fillStyle = accent;
  g.fillText(label, offset, top + 12);
  g.restore();
}
