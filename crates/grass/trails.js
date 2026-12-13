// World-space overlays. Keep the position and hit geometry in a single layout.
const grassMarkers = (() => {
  const titles = ['Clover', 'Split plum', 'Fly', 'Caterpillar'];
  const gold = '#ffca62',
    pink = '#ff969f',
    cream = '#fff5dc';
  const accent = (i) => (i < 2 ? gold : pink);
  const font = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const teams = ['#71f5d3', '#ff927a'];
  const tau = Math.PI * 2;
  const hits = [];
  const size = (z) => Math.pow(Math.max(0.65, z || 1), -0.85);

  function pill(c, x, y, w, h, fill, edge) {
    c.beginPath();
    c.roundRect(x, y, w, h, h / 2);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = edge;
    c.stroke();
  }

  function routes(c, s, t, z, selected) {
    const k = size(z);
    c.save();
    c.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const j = 40 + i * 16;
      const x = s[j],
        y = s[j + 1],
        tint = accent(i);
      const picked = i === selected;
      for (let team = 0; team < 2; team++) {
        const idx = j + 360 * team;
        if (!s[idx + 4]) continue;
        const tint = teams[team];
        const home = team === 0 ? 390 : 810;
        const scent = Math.max(0, Math.min(1, s[idx + 8]));
        const busy = s[idx + 6] > 0;
        const strength = 0.2 + 0.54 * scent + (picked ? 0.22 : 0);
        c.save();
        c.translate(home, 403);
        c.rotate(Math.atan2(y - 403, x - home));
        const end = Math.hypot(x - home, y - 403) - 38;
        c.beginPath();
        c.moveTo(34, 0);
        c.lineTo(end, 0);
        c.strokeStyle = '#281b10';
        c.globalAlpha = strength * 0.32;
        c.lineWidth = (7 + 5 * scent) * k;
        c.stroke();
        c.strokeStyle = tint;
        c.globalAlpha = strength * 0.57;
        c.lineWidth = (4 + 5 * scent) * k;
        c.stroke();
        c.setLineDash([5 * k, 13 * k]);
        c.lineDashOffset = busy ? ((t * 27) % 18) * k : 0;
        c.lineWidth = 2.8 * k;
        c.globalAlpha = strength;
        c.strokeStyle = team === 0 ? '#ccfff0' : '#ffe2d5';
        c.stroke();
        if (busy) {
          c.setLineDash([]);
          const motion = (t * 0.33 + i * 0.17) % 1;
          const a = end - (end - 34) * motion;
          const width = Math.min(a - 34, end - a, 33 * k);
          if (width > 0.5) {
            const glow = c.createLinearGradient(a - width, 0, a + width, 0);
            glow.addColorStop(0, tint + '00');
            glow.addColorStop(0.48, cream);
            glow.addColorStop(1, tint + '00');
            c.strokeStyle = glow;
            c.lineWidth = 4 * k;
            c.beginPath();
            c.moveTo(a - width, 0);
            c.lineTo(a + width, 0);
            c.stroke();
          }
        }
        c.restore();
      }
      if (picked) {
        const r = [58, 67, 52, 62][i];
        c.save();
        c.translate(x, y);
        c.beginPath();
        c.arc(0, 0, r, 0, tau);
        c.fillStyle = tint + '18';
        c.fill();
        c.strokeStyle = '#18241ea8';
        c.lineWidth = 4 * k;
        c.stroke();
        c.strokeStyle = tint;
        c.lineWidth = 2 * k;
        c.stroke();
        c.rotate(t * 0.32);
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
    }
    if (s[18] >= 0 && s[19] >= 0) {
      c.save();
      c.translate(s[18], s[19]);
      c.scale(k, k);
      const wave = (t * 1.25) % 1;
      c.lineWidth = 2;
      c.strokeStyle = 'rgba(255,251,210,' + (1 - wave) + ')';
      c.beginPath();
      c.arc(0, 0, 8 + wave * 14, 0, tau);
      c.stroke();
      c.beginPath();
      c.arc(0, 0, 5, 0, tau);
      c.moveTo(0, -5);
      c.lineTo(0, -30);
      c.lineWidth = 4;
      c.strokeStyle = '#20332b';
      c.stroke();
      c.lineWidth = 1.9;
      c.strokeStyle = cream;
      c.stroke();
      c.beginPath();
      c.moveTo(0, -30);
      c.lineTo(18, -23 + Math.sin(t * 6));
      c.lineTo(0, -16);
      c.closePath();
      c.fillStyle = cream;
      c.fill();
      c.strokeStyle = '#20332b';
      c.stroke();
      c.restore();
    }
    c.restore();
  }

  function worker(c, x) {
    c.save();
    c.translate(x, 0);
    c.rotate(-0.42);
    c.strokeStyle = cream;
    c.fillStyle = cream;
    c.lineWidth = 1.35;
    c.lineCap = 'round';
    for (const side of [-1, 1]) {
      c.beginPath();
      for (let p = -1; p <= 1; p++) {
        c.moveTo(0, p * 1.8);
        c.lineTo(side * 3.8, p * 3.6);
        c.lineTo(side * 6, p * 5);
      }
      c.stroke();
    }
    for (const [y, r] of [
      [-5, 2.3],
      [0, 2.2],
      [5, 3],
    ]) {
      c.beginPath();
      c.arc(0, y, r, 0, tau);
      c.fill();
    }
    c.restore();
  }

  function labels(c, s, t, z, selected) {
    hits.length = 0;
    const k = size(z);
    c.save();
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    for (let i = 0; i < 4; i++) {
      const j = 40 + 16 * i,
        picked = selected === i,
        discovered = !!(s[j + 4] || s[j + 364]);
      const secs = s[j + 9],
        event = s[j + 10];
      const soon = event > 0 && secs >= 0 && secs < 20;
      const x = s[j];
      const y = Math.max(58 * k, s[j + 1] - 88 - (soon ? 10 * k : 0));
      const stock = String(Math.floor(s[j + 2])),
        count = String(s[j + 6]),
        rival = String(s[j + 366] || 0);
      const tint = accent(i);
      c.save();
      c.translate(x, y);
      c.scale(k, k);
      c.font = '650 17px ' + font;
      const titleW = Math.ceil(c.measureText(titles[i]).width);
      c.font = '700 16px ' + font;
      const stockW = Math.ceil(c.measureText(stock).width);
      const workerW = discovered
        ? 52 + Math.ceil(c.measureText(count).width + c.measureText(rival).width)
        : 0;
      const w = 14 + titleW + 15 + 14 + stockW + workerW + 15,
        left = -w / 2;
      c.shadowColor = '#211b0c66';
      c.shadowOffsetY = 3;
      c.shadowBlur = 7;
      c.lineWidth = picked ? 2.2 : 1.1;
      pill(c, left, -19, w, 38, 'rgba(19,32,27,.94)', picked ? tint : '#fffbe64d');
      c.shadowColor = 'transparent';
      c.fillStyle = cream;
      c.font = '650 17px ' + font;
      c.fillText(titles[i], left + 14, 0.5);
      const dot = left + titleW + 33;
      c.beginPath();
      c.arc(dot, 0.5, 4.5, 0, tau);
      c.fillStyle = tint;
      c.fill();
      c.font = '700 16px ' + font;
      c.fillText(stock, dot + 10, 0.5);
      if (discovered) {
        const divider = dot + 10 + stockW + 12;
        c.fillStyle = '#ffffff42';
        c.fillRect(divider, -8, 1, 16);
        worker(c, divider + 17);
        c.fillStyle = teams[0];
        c.fillText(count, divider + 28, 0.5);
        const rx = divider + 28 + c.measureText(count).width;
        c.fillStyle = '#cbd5cd';
        c.fillText('/', rx + 4, 0.5);
        c.fillStyle = teams[1];
        c.fillText(rival, rx + 15, 0.5);
      }
      hits.push([i, x, y, (w * k) / 2, 19 * k]);
      if (soon) {
        const line = ['', 'Dries up', 'Refills', 'Opens'][event] + ' in ' + Math.ceil(secs) + 's';
        c.font = '700 14px ' + font;
        const tw = Math.ceil(c.measureText(line).width) + 25;
        const cue = event === 1 ? '#ffb78b' : '#b7f4bf';
        c.lineWidth = 1.2;
        pill(c, -tw / 2, 22, tw, 25, 'rgba(19,32,27,.96)', cue + '99');
        c.fillStyle = cue;
        c.fillText(line, -tw / 2 + 12.5, 34.5);
        hits.push([i, x, y + 34.5 * k, (tw * k) / 2, 12.5 * k]);
      }
      c.restore();
    }
    for (let team = 0; team < 2; team++) {
      c.save();
      c.translate(team === 0 ? 390 : 810, 317);
      c.scale(k, k);
      c.lineWidth = 1.4;
      c.shadowColor = '#211b0c55';
      c.shadowOffsetY = 3;
      c.shadowBlur = 6;
      pill(c, -47, -17, 94, 34, 'rgba(19,32,27,.94)', teams[team]);
      c.shadowColor = 'transparent';
      c.strokeStyle = teams[team];
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(-32, 5);
      c.lineTo(-32, -2);
      c.lineTo(-26, -7);
      c.lineTo(-20, -2);
      c.lineTo(-20, 5);
      c.closePath();
      c.stroke();
      c.fillStyle = teams[team];
      c.font = '700 16px ' + font;
      c.fillText(team === 0 ? 'Home' : 'Rival', -12, 0.5);
      c.restore();
    }
    c.restore();
  }

  function hit(x, y, z) {
    for (const [i, cx, cy, hw, hh] of hits) {
      if (Math.abs(x - cx) <= hw + 3 * size(z) && Math.abs(y - cy) <= hh + 3 * size(z)) return i;
    }
    return -1;
  }
  return { routes, labels, hit };
})();
function drawRoutes(ctx, s, t, z, selected) {
  grassMarkers.routes(ctx, s, t, z, selected);
}
function drawLabels(ctx, s, t, z, selected) {
  grassMarkers.labels(ctx, s, t, z, selected);
}
function labelHit(x, y, z) {
  return grassMarkers.hit(x, y, z);
}
