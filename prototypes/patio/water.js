// World-space, paint-only effect. The simulation owns the hazard and its timing.
function drawWater(ctx, s, t) {
  const phase = s[3];
  if (phase !== 1 && phase !== 2) return;
  const TAU = Math.PI * 2;
  const wet = phase === 2;
  const radius = 113;
  const pulse = (1 + Math.cos(TAU * s[4])) / 2;
  const fract = v => v - Math.floor(v);
  ctx.save();
  ctx.translate(745, 265);
  ctx.lineCap = 'round';
  const disc = (x, y, r, color) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  };
  const ring = (x, y, w, h, color, weight) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, 0, 0, TAU);
    ctx.stroke();
  };

  // Keep the playable surface legible while matching the radius exactly.
  const wash = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  if (wet) {
    wash.addColorStop(0, 'rgba(13,67,83,.41)');
    wash.addColorStop(.84, 'rgba(18,82,98,.36)');
    wash.addColorStop(.96, 'rgba(36,137,162,.37)');
    wash.addColorStop(1, 'rgba(163,236,255,.43)');
  } else {
    wash.addColorStop(0, 'rgba(255,153,33,.03)');
    wash.addColorStop(.82, 'rgba(255,153,33,.07)');
    wash.addColorStop(1, 'rgba(255,123,17,' + (.22 + .2 * pulse) + ')');
  }
  disc(0, 0, radius, wash);
  if (wet) {
    ring(0, 0, radius, radius, 'rgba(6,70,98,.54)', 3.2);
    ring(0, 0, radius, radius, 'rgba(190,248,255,.88)', 1.6);
    // Rolling shallow ripples. Repeatable positions, independent of frame rate.
    for (let i = 0; i < 32; i++) {
      const angle = i * 2.39996;
      const d = Math.sqrt((i + .5) / 32) * 102;
      const x = d * Math.cos(angle), y = d * Math.sin(angle);
      const life = fract(t * (.86 + .39 * fract(i * .737)) + i * .43);
      const r = .7 + life * 9;
      ctx.globalAlpha = .64 * (1 - life);
      ring(x, y + .9, r, r * .84, '#145269', 1.2);
      ring(x, y, r, r * .84, '#c1f6ff', .95);
      if (life < .32) disc(x + 2, y - 3, 1.7, '#fff');
    }
    ctx.globalAlpha = 1;
  } else {
    const spacing = TAU * radius / 58;
    ctx.setLineDash([.1, spacing - .1]);
    ctx.lineDashOffset = -t * 8;
    ring(0, 0, radius, radius, 'rgba(111,49,7,.83)', 5.8);
    ring(0, 0, radius, radius, '#ffd077', 3.6 + pulse * 1.2);
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
    const r = radius - 9 * fract(-s[4]);
    ring(0, 0, r, r, 'rgba(255,191,86,' + .55 * pulse + ')', 1.2);
  }

  // The head sits just outside the circle. Sweep a fan inside its bounds.
  const hx = -5, hy = -130;
  if (wet) {
    const target = (i, time) => {
      const a = 2.05 * time + (i - 2) * .30;
      const d = 84 + 19 * Math.cos(3.21 * time + i);
      return [Math.cos(a) * d, Math.sin(a) * d];
    };
    for (let i = 0; i < 5; i++) {
      const [x, y] = target(i, t);
      // Quadratic height projects upward on screen, then settles at the target.
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.quadraticCurveTo((hx + x) / 2, (hy + y) / 2 - 35, x, y);
      ctx.strokeStyle = 'rgba(144,219,250,.15)';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(236,252,255,.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      for (let n = 0; n < 13; n++) {
        const f = fract(t * 2.55 + n / 13 + i * .27);
        const px = hx + (x - hx) * f + Math.sin(n * 23 + i) * f * 4;
        const py = hy + (y - hy) * f - 70 * f * (1 - f);
        disc(px, py, .7 + f * .74, 'rgba(235,252,255,.8)');
      }
      for (let j = 0; j < 5; j++) {
        const life = fract(t * 3.8 + j * .2 + i * .137);
        const [sx, sy] = target(i, t - life / 3.8);
        ctx.globalAlpha = 1 - life;
        disc(sx + 9 * life * Math.sin(j * 5), sy - 26 * life * (1 - life), 1.8, '#defaff');
      }
      ctx.globalAlpha = 1;
    }
  } else {
    for (let j = 0; j < 6; j++) {
      const life = fract(t * 1.7 + j / 6);
      const x = hx + 10 * life * Math.sin(j * 2.4);
      const y = hy + 14 * life - 40 * life * (1 - life);
      ctx.globalAlpha = 1 - life * life;
      disc(x, y, 2, '#388daa');
      disc(x - .4, y - .7, 1.3, '#c6f8ff');
    }
  }
  ctx.restore();
}
