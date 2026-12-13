// Work in world pixels. Lighting turns around the ant as its heading changes.
// Cache only cuticle shading. Legs, jaws and feelers are articulated in world time.
function drawAnts(ctx, s, t, cam) {
  // Preserve recognizable silhouettes even when viewing the whole yard.
  const z = cam.z;
  const scale = Math.max(1, 0.59 / z);
  const screenSize = z * scale;
  const far = Math.min(1, Math.max(0, (1 - z) * 1.5));
  const tau = 2 * Math.PI;
  const cache = (drawAnts.cache ||= { bodies: [], poses: [] });
  const circle = (g, x, y, rx, ry = rx, rot = 0) => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, tau);
    g.fill();
  };
  function paintBody(heading, rival) {
    const slot = ((Math.round((heading / tau) * 32) % 32) + 32) % 32;
    const id = slot + (rival ? 32 : 0);
    if (cache.bodies[id]) return cache.bodies[id];
    const canvas = document.createElement('canvas');
    canvas.width = 170;
    canvas.height = 70;
    const g = canvas.getContext('2d');
    g.setTransform(5, 0, 0, 5, 85, 35);
    const a = -2.35 - (slot * tau) / 32;
    const x = Math.cos(a),
      y = Math.sin(a);
    const shell = (cx, cy, rx, ry, light, mid) => {
      g.save();
      g.translate(cx, cy);
      g.scale(rx, ry);
      const grad = g.createRadialGradient(0.44 * x, 0.44 * y, 0, 0, 0, 1);
      if (rival) {
        // The rust abdomen has darker plates than the orange head and thorax.
        const chestnut = cx < -2;
        grad.addColorStop(0, '#fff3c6');
        grad.addColorStop(0.12, chestnut ? '#ffae61' : '#ffcf74');
        grad.addColorStop(0.34, chestnut ? '#db4313' : '#ff661b');
        grad.addColorStop(0.65, chestnut ? '#9d240c' : '#d53a09');
        grad.addColorStop(0.91, '#701908');
        grad.addColorStop(1, '#3a1308');
      } else {
        grad.addColorStop(0, light);
        grad.addColorStop(0.12, '#897461');
        grad.addColorStop(0.34, mid);
        grad.addColorStop(0.65, '#191412');
        grad.addColorStop(0.91, '#09070a');
        grad.addColorStop(1, '#3c2720');
      }
      g.fillStyle = grad;
      circle(g, 0, 0, 1);
      g.clip();
      // Narrow sky reflection grazes one edge.
      g.lineWidth = 0.073;
      g.strokeStyle = 'rgba(212,224,227,.46)';
      g.beginPath();
      g.arc(0, 0, 0.92, a - 0.79, a + 0.46);
      g.stroke();
      g.restore();
    };

    shell(-8.65, 0, 6.86, 4.76, '#dac7a9', '#453c36');
    g.save();
    g.beginPath();
    g.ellipse(-8.65, 0, 6.86, 4.76, 0, 0, tau);
    g.clip();
    // Overlapping abdominal plates and sparse fine gold setae.
    for (const [ax, depth] of [
      [-13, 1.9],
      [-10.8, 2.4],
      [-7.8, 2.8],
    ]) {
      g.beginPath();
      g.moveTo(ax + depth, -5.2);
      g.quadraticCurveTo(ax - depth, 0, ax + depth, 5.2);
      g.strokeStyle = 'rgba(5,4,4,.78)';
      g.lineWidth = 0.62;
      g.stroke();
      g.translate(0.42, 0);
      g.strokeStyle = 'rgba(236,200,141,.34)';
      g.lineWidth = 0.32;
      g.stroke();
      g.translate(-0.42, 0);
    }
    g.beginPath();
    for (let j = 0; j < 70; ++j) {
      const hx = -9.2 + 6.2 * Math.sin(j * 9.27);
      const hy = 4.6 * Math.sin(j * 3.53);
      g.moveTo(hx, hy);
      g.lineTo(hx - 0.72, hy * 1.07);
    }
    g.lineWidth = 0.17;
    g.strokeStyle = '#ecd8b449';
    g.stroke();
    g.restore();

    shell(-1.53, 0, 1.52, 1.68, '#bf946b', '#523020');
    shell(0.51, 0, 1.87, 2.42, '#b9865e', '#442a22');
    shell(2.81, 0, 1.75, 2.56, '#b27d50', '#512d22');
    shell(5.06, 0, 2.76, 3.27, '#e0b78c', '#472e25');
    shell(7.65, 0, 1.07, 1.59, '#8a5c37', '#452d20');
    shell(11.46, 0, 4.17, 4.41, '#e3d2b1', '#403632');
    for (const side of [-1, 1]) {
      g.fillStyle = '#0a0a0c';
      circle(g, 11.63, side * 3.65, 1.52, 1.0, -side * 0.15);
      g.fillStyle = '#5f6669';
      circle(g, 11.63 + x * 0.37, side * 3.65 + y * 0.3, 0.97, 0.54);
      g.fillStyle = '#fff7d9';
      circle(g, 11.63 + x * 0.72, side * 3.65 + y * 0.5, 0.39, 0.27);
      g.fillStyle = '#341708';
      circle(g, 14.22, side * 1.64, 0.82, 0.56);
    }
    cache.bodies[id] = canvas;
    return canvas;
  }

  function focus() {
    const r = 24;
    const focusScale = Math.max(1, 0.78 / screenSize);
    if (yardMotion.reduced) return yardMotion.drawScoutFocus(ctx, t, { radius: r, scale: focusScale });
    ctx.save();
    ctx.scale(focusScale, focusScale);
    ctx.fillStyle = 'rgba(131,255,224,.15)';
    circle(ctx, 0, 0, r);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, tau);
    ctx.strokeStyle = '#102727ed';
    ctx.lineWidth = 4.55;
    ctx.stroke();
    ctx.shadowColor = '#26ebcb';
    ctx.shadowBlur = 5;
    ctx.strokeStyle = '#9bfff0';
    ctx.lineWidth = 2.3;
    ctx.stroke();
    ctx.shadowBlur = 0;
    for (let k = 0; k < 4; ++k) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(r + 0.7, 0);
      ctx.lineTo(r + 5 + 0.55 * Math.cos(t * 4), 0);
      ctx.strokeStyle = '#102727';
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = '#baffed';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function food(kind) {
    // Load type is deliberately withheld on rival carriers.
    const protein = kind === 2 || kind === 3;
    const r = protein ? 5.89 : 5.37;
    ctx.fillStyle = '#36130a7a';
    circle(ctx, 1.2, 2.4, r, 0.83 * r);
    const g = ctx.createRadialGradient(-2, -2, 0.1, 0, 0, r);
    const colors =
      kind < 0
        ? ['#ffffff', '#f0eee9', '#a8b9b8', '#415256', '#e4f3ea']
        : protein
          ? ['#ffe0cf', '#ff9887', '#ee4c53', '#8a2c2d', '#fe8a73']
          : ['#fffbd3', '#ffd347', '#f59b00', '#ac4e05', '#ffe685'];
    [0, 0.28, 0.66, 0.92, 1].forEach((p, i) => g.addColorStop(p, colors[i]));
    ctx.fillStyle = g;
    if (protein) {
      ctx.beginPath();
      ctx.moveTo(-4, -3.7);
      ctx.lineTo(0.6, -5.55);
      ctx.quadraticCurveTo(4.3, -4.8, 5.83, -0.35);
      ctx.lineTo(4.4, 3.14);
      ctx.quadraticCurveTo(-2, 8.6, -5.5, 1.63);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffb7a6';
      ctx.lineWidth = 0.73;
      ctx.beginPath();
      ctx.moveTo(-3.7, 1.7);
      ctx.quadraticCurveTo(0.6, 1.43, 2.65, -3.5);
      ctx.stroke();
    } else {
      circle(ctx, 0, 0, r);
      ctx.fillStyle = kind < 0 ? '#f7ffffcb' : '#fff8a4cb';
      circle(ctx, 1.93, 2.48, 1.94, 0.68, -0.62);
    }
    ctx.fillStyle = '#fff8e9ed';
    circle(ctx, -2.12, -2.38, 1.53, 0.84, -0.71);
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Draw the local scout last. Rival rows may be sparse; the count does
  // not identify which slots are visible. Discard poses on loss of sight.
  for (let sideIndex = 1; sideIndex >= 0; --sideIndex) {
    const rival = sideIndex === 1;
    for (let i = 15; i >= 0; --i) {
      const slot = sideIndex * 16 + i;
      const off = 296 + slot * 8;
      if (s[off + 6] !== 1 || s[off + 5] === 3) {
        cache.poses[slot] = null;
        continue;
      }
      const x = s[off],
        y = s[off + 1],
        a = s[off + 2];
      const load = s[off + 3],
        route = s[off + 4];
      if (!Number.isFinite(x + y + a)) continue;
      const pad = 36 / Math.min(1, z);
      if (x < cam.x - pad || x > cam.x + cam.w + pad || y < cam.y - pad || y > cam.y + cam.h + pad)
        continue;
      const pose = (cache.poses[slot] ||= { x, y, a, t, phase: i * 2.39, amp: 0 });
      if (t < pose.t) {
        pose.phase = i * 2.39;
        pose.amp = 0;
      } else if (t > pose.t) {
        const dt = Math.min(0.1, t - pose.t);
        const travelled = Math.hypot(x - pose.x, y - pose.y);
        const turn = Math.abs(Math.sin((a - pose.a) * 0.5)) * 8;
        const d = Math.min(travelled + turn, dt * 165);
        pose.phase += (d * tau) / 16.8;
        pose.amp += (Math.min(1, d / (dt * 22)) - pose.amp) * (1 - Math.exp(-dt * 28));
      }
      pose.x = x;
      pose.y = y;
      pose.a = a;
      pose.t = t;
      const amp = pose.amp;
      const wave = Math.sin(pose.phase),
        step = Math.cos(pose.phase);
      ctx.save();
      ctx.translate(x, y);
      const size = scale * (rival ? 1.11 : 1);
      ctx.scale(size, size);
      if (!rival && i === 0) focus();
      if (far > 0) {
        // A fine sand-colored edge keeps dark workers distinct on loam.
        ctx.fillStyle = 'rgba(255,248,206,' + 0.51 * far + ')';
        circle(ctx, 0, 0, 17.7, 6.9, a);
      }
      // Two broad soft penumbras plus a tight shell contact shadow.
      for (const [d, alpha] of [
        [2.55, 0.13],
        [1.66, 0.23],
        [0.82, 0.34],
      ]) {
        ctx.fillStyle = 'rgba(35,17,9,' + alpha + ')';
        circle(ctx, d, d * 1.13, 15.64, 0.52 * d + 3.45, a);
      }
      ctx.rotate(a);
      const legs = new Path2D(),
        femurs = new Path2D();
      for (const side of [-1, 1]) {
        for (let k = -1; k <= 1; ++k) {
          // Front + rear legs sync with the contralateral middle leg.
          const p = side * (k === 0 ? -1 : 1);
          const advance = p * wave * amp;
          const lift = Math.max(0, p * step) * amp;
          const root = 2.73 + 2.41 * k;
          const kneeX = root + k * 3.12 + 1.04 + 1.43 * advance;
          const kneeY = side * (6.41 - 0.58 * lift);
          const heelX = 1.56 + k * (k < 0 ? 11.69 : 10.01) + 3.3 * advance;
          const heelY = side * ((k ? 9.43 : 11.23) - 1.72 * lift);
          femurs.moveTo(root, side * 1.32);
          femurs.lineTo(kneeX, kneeY);
          legs.moveTo(root, side * 1.32);
          legs.lineTo(kneeX, kneeY);
          legs.lineTo(heelX, heelY);
          legs.lineTo(heelX + (k === 0 ? -0.74 : 1.46 * k), heelY + side * 1.6);
        }
      }
      ctx.save();
      ctx.translate(1.1 * Math.cos(a) + 1.25 * Math.sin(a), 1.25 * Math.cos(a) - 1.1 * Math.sin(a));
      ctx.strokeStyle = '#2a110c58';
      ctx.lineWidth = 1.65;
      ctx.stroke(legs);
      ctx.restore();
      ctx.strokeStyle = rival ? '#5e1b0b' : '#170e0d';
      ctx.lineWidth = 1.18 + 0.49 * far;
      ctx.stroke(legs);
      ctx.lineWidth = 1.93;
      ctx.stroke(femurs);
      ctx.strokeStyle = rival ? '#f37b26' : '#6b3c24';
      ctx.lineWidth = 0.68;
      ctx.stroke(femurs);
      ctx.rotate(0.026 * amp * wave);
      for (const side of [-1, 1]) {
        const sweep = Math.sin(t * 6.61 + i * 2.56 + side * 1.75);
        ctx.strokeStyle = rival ? '#6d250f' : '#361907';
        ctx.lineWidth = 0.82;
        ctx.beginPath();
        ctx.moveTo(13, side * 1.77);
        ctx.lineTo(15.2 + 0.88 * sweep, side * (6.54 + sweep));
        ctx.quadraticCurveTo(18, side * (8.82 + 1.4 * sweep), 20.87, side * (7.05 + 2.12 * sweep));
        ctx.stroke();
        ctx.fillStyle = '#50301c';
        circle(ctx, 20.87, side * (7.05 + 2.12 * sweep), 0.8, 0.52);
        ctx.strokeStyle = '#24130e';
        ctx.lineWidth = 1.22;
        ctx.beginPath();
        ctx.moveTo(14, side * 2);
        ctx.quadraticCurveTo(17.86, side * 2.5, 16.77, side * 0.38);
        ctx.stroke();
      }
      ctx.drawImage(paintBody(a, rival), -17, -7, 34, 14);
      if (load > 0) {
        ctx.translate(19.82, 0.32 * amp * wave);
        ctx.rotate(-a);
        const site = 40 + route * 16;
        const kind = !rival && route >= 0 && route < 16 && s[site + 4] === 1 ? s[site + 10] : -1;
        ctx.scale(1 + far * 0.21, 1 + far * 0.21);
        food(kind);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}
