// The only map information in this layer comes from the current seat's view.
// Cache the painted pill positions so hit tests match the visible labels.
const yardMarkers = (() => {
  const names = ['Clover', 'Split plum', 'Fly', 'Caterpillar'];
  const tints = ['#ffcb61', '#ffcb61', '#ffa4b2', '#ffa4b2'];
  const cream = '#fff5dc',
    mint = '#71f5d3',
    coral = '#ff927a';
  const family = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const tau = 2 * Math.PI;
  const hits = [],
    overlays = [];
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  // The line shows the return trip. New loads go to the nearer active nest.
  function returnNest(s, j) {
    if (!s[552] || s[553] !== 3) return 27;
    const distance = (i) => (s[j] - s[i]) ** 2 + (s[j + 1] - s[i + 1]) ** 2;
    return distance(555) < distance(27) ? 555 : 27;
  }

  function routes(c, s, t, cam) {
    const k = Math.pow(cam.z, -0.63);
    for (let i = 0; i < 16; i++) {
      const j = 40 + 16 * i;
      if (!s[j + 4]) continue;
      const scent = clamp(s[j + 8], 0, 1),
        busy = s[j + 6] > 0;
      if (!busy && !s[j + 5] && scent < 0.035) continue;
      const home = returnNest(s, j),
        dx = s[j] - s[home],
        dy = s[j + 1] - s[home + 1];
      const end = Math.hypot(dx, dy) - 40;
      if (end <= 40) continue;
      const strength = clamp(0.18 + 0.55 * scent + (busy ? 0.22 : 0), 0, 1);
      c.save();
      c.translate(s[home], s[home + 1]);
      c.rotate(Math.atan2(dy, dx));
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(40, 0);
      c.lineTo(end, 0);
      c.strokeStyle = '#13281d';
      c.globalAlpha = strength * 0.32;
      c.lineWidth = (6 + 5 * scent) * k;
      c.stroke();
      c.strokeStyle = mint;
      c.globalAlpha = strength * 0.58;
      c.lineWidth = (3 + 5 * scent) * k;
      c.stroke();
      c.setLineDash([5 * k, 13 * k]);
      const traffic = yardMotion.routeDisplaySpec(t, busy, { k });
      c.lineDashOffset = traffic.dashOffset;
      c.lineWidth = 2.75 * k;
      c.globalAlpha = strength;
      c.strokeStyle = '#dffff4';
      c.stroke();
      if (traffic.chevronsVisible) {
        // The return hub is left in this local frame. Keep the cue inside
        // the trail, clear of both the nest and the food.
        const mid = (40 + end) / 2;
        const d = Math.min(7 * k, (end - 40) / 3);
        c.setLineDash([]);
        c.beginPath();
        c.moveTo(mid + d, -d);
        c.lineTo(mid - d, 0);
        c.lineTo(mid + d, d);
        c.strokeStyle = '#13281d';
        c.lineWidth = 5 * k;
        c.stroke();
        c.strokeStyle = cream;
        c.lineWidth = 2.5 * k;
        c.stroke();
      }
      if (traffic.showGlowSweep) {
        c.setLineDash([]);
        const middle = end - ((t * 135) % (end - 40));
        const width = Math.min(middle - 40, end - middle, 34 * k);
        if (width > 0.5) {
          const glow = c.createLinearGradient(middle - width, 0, middle + width, 0);
          glow.addColorStop(0, mint + '00');
          glow.addColorStop(0.45, cream);
          glow.addColorStop(1, mint + '00');
          c.strokeStyle = glow;
          c.lineWidth = 4 * k;
          c.beginPath();
          c.moveTo(middle - width, 0);
          c.lineTo(middle + width, 0);
          c.stroke();
        }
      }
      c.restore();
    }
  }

  function halo(c, x, y, kind, t, k) {
    const r = [59, 65, 54, 62][kind];
    if (yardMotion.reduced) return yardMotion.drawSiteHalo(c, x, y, r, tints[kind], t, k);
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.strokeStyle = '#18241eab';
    c.lineWidth = 4 * k;
    c.stroke();
    c.strokeStyle = tints[kind];
    c.lineWidth = 2 * k;
    c.stroke();
    c.rotate(t * 0.32);
    c.lineCap = 'round';
    c.strokeStyle = cream;
    c.lineWidth = 3 * k;
    for (let q = 0; q < 4; q++) {
      c.rotate(Math.PI / 2);
      c.beginPath();
      c.arc(0, 0, r + 5 * k, -0.16, 0.16);
      c.stroke();
    }
    c.restore();
  }

  function pill(c, w, h, edge, stale) {
    c.save();
    c.shadowColor = '#211b0c60';
    c.shadowOffsetY = 2;
    c.shadowBlur = 6;
    c.beginPath();
    c.roundRect(-w / 2, -h / 2, w, h, h / 2);
    c.fillStyle = stale ? 'rgba(29,38,36,.88)' : 'rgba(18,32,27,.95)';
    c.fill();
    c.shadowColor = 'transparent';
    c.lineWidth = edge ? 1.8 : 1;
    if (stale) c.setLineDash([4, 4]);
    c.strokeStyle = edge || (stale ? '#e0dfcf99' : '#fffbe64d');
    c.stroke();
    c.restore();
  }

  function labels(c, s, t, cam, selected) {
    hits.length = overlays.length = 0;
    // The camera tools grow when the expedition starts. Use their rendered
    // bounds in world units, so the same placement works after a resize.
    if (s[552]) {
      const board = c.canvas.getBoundingClientRect();
      if (board.width && board.height) {
        const sx = cam.w / board.width,
          sy = cam.h / board.height;
        for (const id of ['area', 'controls', 'toast']) {
          const rect = document.getElementById(id)?.getBoundingClientRect();
          if (!rect?.width) continue;
          overlays.push([
            cam.x + (rect.x - board.x + rect.width / 2) * sx,
            cam.y + (rect.y - board.y + rect.height / 2) * sy,
            (rect.width * sx) / 2,
            (rect.height * sy) / 2,
          ]);
        }
      }
    }
    const z = cam.z,
      compact = z < 0.68,
      k = (compact ? 0.87 : 1) / z;
    const inside = (x, y) => x >= cam.x && x <= cam.x + cam.w && y >= cam.y && y <= cam.y + cam.h;
    const centerX = (x, w) => clamp(x, cam.x + (w / 2 + 5) * k, cam.x + cam.w - (w / 2 + 5) * k);
    const above = (y) => {
      const offset = 62 + 26 * k;
      return y - offset < cam.y + 22 * k ? y + offset : y - offset;
    };
    c.save();
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    // Draw the selected site last, so its label also wins hit-test ties.
    for (let pass = 0; pass <= 16; pass++) {
      if (pass < 16 && pass === selected) continue;
      const i = pass === 16 ? selected : pass;
      if (!Number.isInteger(i) || i < 0 || i >= 16) continue;
      const j = 40 + i * 16;
      if (!s[j + 4]) continue;
      const x = s[j],
        y = s[j + 1],
        kind = s[j + 10];
      const picked = i === selected,
        stale = !s[j + 11];
      if (picked) halo(c, x, y, kind, t, Math.pow(z, -0.63));
      if (!inside(x, y)) continue;
      const tint = tints[kind];
      const name = compact && !picked ? '' : names[kind];
      const stock = String(s[j + 2]);
      const age = Math.max(0, Math.ceil(s[0] - s[j + 9]));
      // No pressure estimate on remembered stock. The count covers only
      // observed rivals near food on a trail with our own workers in transit.
      const nearby = liveContest(s, j) ? s[j + 13] + ' red' : '';
      const note = stale ? (compact ? 'seen ' + age + 's' : 'seen ' + age + 's ago') : nearby;
      const count = s[j + 6] ? String(s[j + 6]) : '';
      c.font = '650 16px ' + family;
      const nw = name ? Math.ceil(c.measureText(name).width) + 13 : 0;
      c.font = '700 16px ' + family;
      const sw = Math.ceil(c.measureText(stock).width);
      const cw = count ? Math.ceil(c.measureText(count).width) + 28 : 0;
      c.font = '550 14px ' + family;
      const aw = note ? Math.ceil(c.measureText(note).width) + 9 : 0;
      const w = 37 + nw + sw + cw + aw,
        h = compact ? 31 : 36;
      let cx = centerX(x, w),
        cy = above(y);
      // At lawn scale the pill above a cache can obscure an entire planter.
      // Try the other three sides using only the player's known landmarks.
      if (s[552]) {
        const hw = (w / 2 + 4) * k,
          hh = (h / 2 + 4) * k;
        const clear = (u, v) =>
          u >= cam.x + hw &&
          u <= cam.x + cam.w - hw &&
          v >= cam.y + hh &&
          v <= cam.y + cam.h - hh &&
          !occupied(u, v, hw, hh) &&
          [576, 584].every(
            (b) => !s[b] || Math.abs(s[b + 1] - u) > hw + 80 || Math.abs(s[b + 2] - v) > hh + 80,
          );
        if (!clear(cx, cy)) {
          const free = [
            [cx, 2 * y - cy],
            [x + hw + 68, y],
            [x - hw - 68, y],
          ].find(([u, v]) => clear(u, v));
          if (free) [cx, cy] = free;
        }
      }
      c.save();
      c.translate(cx, cy);
      c.scale(k, k);
      pill(c, w, h, picked ? tint : null, stale);
      let pen = -w / 2 + 12;
      c.font = '650 16px ' + family;
      c.fillStyle = stale ? '#d5d8cc' : cream;
      if (name) c.fillText(name, pen, 0.5);
      pen += nw;
      c.beginPath();
      c.arc(pen + 4, 0, 4.2, 0, tau);
      c.fillStyle = tint;
      c.fill();
      pen += 13;
      c.font = '700 16px ' + family;
      c.fillText(stock, pen, 0.5);
      pen += sw;
      if (note) {
        c.fillStyle = nearby ? coral : '#d5d8cc';
        c.font = '550 14px ' + family;
        c.fillText(note, pen + 9, 0.5);
        pen += aw;
      }
      if (count) {
        c.fillStyle = '#ffffff3d';
        c.fillRect(pen + 8, -8, 1, 16);
        c.fillStyle = mint;
        for (const [a, r] of [
          [-5, 2.3],
          [0, 2],
          [5, 3],
        ]) {
          c.beginPath();
          c.arc(pen + 18, a, r, 0, tau);
          c.fill();
        }
        c.strokeStyle = mint;
        c.lineWidth = 1.3;
        c.beginPath();
        for (const d of [-1, 1])
          for (let b = -1; b <= 1; b++) {
            c.moveTo(pen + 18, b * 2);
            c.lineTo(pen + 18 + d * 5, b * 5);
          }
        c.stroke();
        c.font = '700 16px ' + family;
        c.fillText(count, pen + 28, 0.5);
      }
      hits.push([i, cx, cy, (w * k) / 2, (h * k) / 2]);
      c.restore();
    }
    // Never infer the second nest by reflecting the home coordinates.
    for (const index of [27, 31]) {
      const x = s[index],
        y = s[index + 1];
      if (x < 0 || y < 0 || !inside(x, y)) continue;
      const color = index === 27 ? mint : coral;
      const cx = centerX(x, 92);
      let cy = above(y);
      if (s[552]) {
        // Keep nest badges off the clickable food counts, even at whole-yard zoom.
        const free = [cy, 2 * y - cy].find(v =>
          v >= cam.y + 18 * k && v <= cam.y + cam.h - 18 * k && !occupied(cx, v, 48 * k, 18 * k));
        if (free === undefined) continue;
        cy = free;
        overlays.push([cx, cy, 46 * k, 17 * k]);
      }
      c.save();
      c.translate(cx, cy);
      c.scale(k, k);
      pill(c, 92, 33, color, false);
      c.strokeStyle = color;
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(-32, 5);
      c.lineTo(-32, -2);
      c.lineTo(-26, -7);
      c.lineTo(-20, -2);
      c.lineTo(-20, 5);
      c.closePath();
      c.stroke();
      c.fillStyle = color;
      c.font = '700 16px ' + family;
      c.fillText(index === 27 ? 'Home' : 'Rival', -12, 0.5);
      c.restore();
    }
    // A scout can be sent into unknown ground, so its order must survive fog.
    // Held steering puts the waypoint under the scout every tick.
    const gap = Math.hypot(s[18] - s[296], s[19] - s[297]);
    if (s[18] >= 0 && s[19] >= 0 && gap > 32 * Math.max(1, 0.78 / cam.z) + 12 / cam.z)
      yardMotion.drawWaypointFlag(c, s[18], s[19], t, k);
    c.restore();
  }

  function hit(x, y, cam) {
    const padding = 3 / cam.z;
    for (let n = hits.length - 1; n >= 0; n--) {
      const [i, cx, cy, hw, hh] = hits[n];
      if (Math.abs(x - cx) <= hw + padding && Math.abs(y - cy) <= hh + padding) return i;
    }
    return -1;
  }
  // Share the current badge bounds to keep planter annotations off food labels.
  function occupied(x, y, hw, hh) {
    return (
      hits.some(([, u, v, w, h]) => Math.abs(x - u) < hw + w && Math.abs(y - v) < hh + h) ||
      overlays.some(([u, v, w, h]) => Math.abs(x - u) < hw + w && Math.abs(y - v) < hh + h)
    );
  }
  return { routes, labels, hit, occupied, reserve: (...box) => overlays.push(box), returnNest };
})();
function drawRoutes(ctx, s, t, cam) {
  yardMarkers.routes(ctx, s, t, cam);
}
function drawLabels(ctx, s, t, cam, selected) {
  yardMarkers.labels(ctx, s, t, cam, selected);
}
function labelHit(x, y, cam) {
  return yardMarkers.hit(x, y, cam);
}
