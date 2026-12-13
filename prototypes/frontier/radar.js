// Public observations only. A dashed ring records an earlier site report.
function radar(canvas, s, cam, selected, memory) {
  const g = canvas.getContext('2d');
  const ink = '#0a201d',
    mint = '#a6e8ca',
    coral = '#ff9980',
    gold = '#ffda89';
  const tau = 2 * Math.PI;
  g.save();
  g.setTransform(canvas.width / 360, 0, 0, canvas.height / 240, 0, 0);
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  function dot(x, y, r, color, edge, width = 2) {
    g.beginPath();
    g.arc(x, y, r, 0, tau);
    if (color) {
      g.fillStyle = color;
      g.fill();
    }
    if (edge) {
      g.lineWidth = width;
      g.strokeStyle = edge;
      g.stroke();
    }
  }

  // Merge horizontal runs and round shared edges to avoid seams between
  // the 37.5-world-pixel sight cells, even at the edge of a sight disc.
  g.fillStyle = ink;
  g.fillRect(0, 0, 360, 240);
  for (let row = 0; row < 64; row++) {
    const y = Math.round(row * 3.75),
      start = row * 96;
    for (let col = 0; col < 96; ) {
      const shade = s.fog[start + col],
        x = Math.round(col * 3.75);
      do col++;
      while (col < 96 && s.fog[start + col] === shade);
      if (!shade) continue;
      g.fillStyle = shade === 2 ? '#496951' : '#283f34';
      g.fillRect(x, y, Math.round(col * 3.75) - x, Math.round((row + 1) * 3.75) - y);
    }
  }
  g.fillStyle = '#cee5b415';
  for (let x = 30; x < 360; x += 30) g.fillRect(x, 0, 1, 240);
  for (let y = 30; y < 240; y += 30) g.fillRect(0, y, 360, 1);

  const hx = s.home[0] / 10,
    hy = s.home[1] / 10;
  g.strokeStyle = '#a6e8ca9e';
  g.lineWidth = 2;
  g.beginPath();
  for (const patch of s.patches) {
    if (!patch?.target) continue;
    g.moveTo(hx, hy);
    g.lineTo(patch.x / 10, patch.y / 10);
  }
  g.stroke();

  // Keep all four edges visible even at full field zoom. Paint the camera
  // under the markers so a moving border never conceals a contact.
  const left = Math.max(1, cam.x / 10),
    top = Math.max(1, cam.y / 10);
  const w = Math.min(359, (cam.x + cam.w) / 10) - left;
  const h = Math.min(239, (cam.y + cam.h) / 10) - top;
  g.fillStyle = '#fff5bc0a';
  g.fillRect(left, top, w, h);
  g.strokeStyle = '#fff6dc';
  g.strokeRect(left, top, w, h);

  for (const patch of s.patches) {
    if (!patch) continue;
    const sugar = patch.kind < 2,
      hue = sugar ? gold : '#ffb5b0';
    const empty = !patch.stock && patch.kind !== 0;
    const live = patch.last === s.tick;
    g.save();
    g.translate(patch.x / 10, patch.y / 10);
    if (empty) {
      g.rotate(Math.PI / 4);
      g.fillStyle = '#a6ad94';
      g.fillRect(-4, -1, 8, 2);
      g.fillRect(-1, -4, 2, 8);
    } else if (sugar) {
      dot(0, 0, 4.5, live ? hue : ink, live ? ink : hue);
    } else {
      g.rotate(Math.PI / 4);
      g.fillStyle = live ? hue : ink;
      g.strokeStyle = live ? ink : hue;
      g.fillRect(-4, -4, 8, 8);
      g.strokeRect(-4, -4, 8, 8);
    }
    g.restore();
  }

  // The player can pick a single worker or a party. A nurse is underground.
  // Group co-located workers before painting so the selected ring stays clear.
  const parties = new Map();
  s.workers.forEach(({ x, y }, i) => {
    if (s.sites.some((site) => site?.nurse === i + 1)) return;
    const key = y * 3600 + x;
    if (!parties.has(key)) parties.set(key, { x: x / 10, y: y / 10, mask: 0 });
    parties.get(key).mask |= 1 << i;
  });
  const byIcon = (x, y) =>
    Math.hypot(x - hx, y - hy) < 9 ||
    (s.redNest && Math.hypot(x - s.redNest[0] / 10, y - s.redNest[1] / 10) < 10) ||
    s.sites.some((site) => site && Math.hypot(x - site.x / 10, y - site.y / 10) < 10);
  for (const { x, y, mask } of parties.values()) {
    if (selected & mask) dot(x, y, byIcon(x, y) ? 13 : 6, null, gold, 2.5);
    dot(x, y, 3.6, mint, ink, 1.6);
  }
  // Home has a pointed roof to distinguish it from the circular shelters.
  function nest(x, y, color, visible) {
    g.save();
    if (!visible) g.setLineDash([5, 3]);
    g.beginPath();
    g.moveTo(x - 7, y + 6);
    g.lineTo(x - 7, y - 1);
    g.lineTo(x, y - 8);
    g.lineTo(x + 7, y - 1);
    g.lineTo(x + 7, y + 6);
    g.closePath();
    g.fillStyle = ink;
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = color;
    g.stroke();
    g.restore();
  }
  nest(hx, hy, mint, true);
  if (s.redNest) nest(s.redNest[0] / 10, s.redNest[1] / 10, coral, s.redNestVisible);

  const enemies = new Map();
  for (const p of s.enemy) {
    if (!p) continue;
    const [x, y] = p;
    const key = y * 3600 + x;
    if (!enemies.has(key)) enemies.set(key, { x: x / 10, y: y / 10, count: 0 });
    enemies.get(key).count++;
  }
  const sx = s.scout[0] / 10,
    sy = s.scout[1] / 10;
  const atIcon = byIcon(sx, sy);
  if (!atIcon) dot(sx, sy, 4, mint, ink);
  dot(sx, sy, atIcon ? 12 : 8, null, selected ? mint : '#fff6dc', 2.5);

  s.sites.forEach((site, i) => {
    if (!site) return;
    const x = site.x / 10,
      y = site.y / 10;
    const tone = site.ticks === 360 || site.residents ? mint : gold;
    dot(x, y, 9, site.visible ? tone : ink, site.visible ? ink : tone);
    g.font = 'bold 14px sans-serif';
    g.fillStyle = site.visible ? ink : tone;
    g.fillText('NCS'[i], x, y + 1);
    if (site.paid && site.ticks) {
      g.strokeStyle = mint;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, y, 12, -tau / 4, tau * (site.ticks / 360 - 0.25));
      g.stroke();
    }
  });

  for (const marker of memory || []) {
    g.save();
    g.setLineDash([5, 4]);
    dot(marker[0] / 10, marker[1] / 10, 17, null, coral, 3);
    g.restore();
  }

  // Pack only identical live positions. Move badges clear of a shelter
  // label without inferring a particular ant's route or identity.
  for (const { x, y, count } of enemies.values()) {
    const crowded = byIcon(x, y);
    const u = crowded ? x + 14 : x,
      v = crowded ? y - 12 : y;
    dot(u, v, count > 1 ? 8 : 5, coral, ink);
    if (count > 1) {
      g.fillStyle = ink;
      g.font = 'bold 13px sans-serif';
      g.fillText(count, u, v + 1);
    }
  }
  g.restore();
}
