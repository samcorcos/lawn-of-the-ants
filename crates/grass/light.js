// Decorative only. All motion uses simulation time, so pause and replay freeze the light.
const drawLight = (() => {
  let blades, glow, pollen;
  function sprite(w, h, paint) {
    const image = document.createElement('canvas');
    image.width = w;
    image.height = h;
    paint(image.getContext('2d'));
    return image;
  }

  function feather(size, color) {
    return sprite(size, size, (g) => {
      const r = size / 2;
      const wash = g.createRadialGradient(r, r, 0, r, r, r);
      wash.addColorStop(0, color);
      wash.addColorStop(1, 'rgba(255,224,145,0)');
      g.fillStyle = wash;
      g.fillRect(0, 0, size, size);
    });
  }

  function prepare() {
    // Draw only the soft cast shadow into a reusable sprite. No live filters.
    blades = sprite(414, 264, (g) => {
      g.shadowOffsetX = 450;
      g.shadowBlur = 14;
      g.shadowColor = 'rgba(23,38,46,.84)';
      g.translate(-450, 0);
      g.beginPath();
      g.moveTo(20, 135);
      g.bezierCurveTo(147, 92, 234, 48, 383, 77);
      g.bezierCurveTo(269, 62, 158, 122, 20, 165);
      g.closePath();
      g.moveTo(22, 155);
      g.bezierCurveTo(123, 129, 200, 165, 270, 227);
      g.bezierCurveTo(205, 184, 116, 148, 22, 178);
      g.closePath();
      g.fill();
    });
    glow = feather(192, '#ffdc8a');
    pollen = feather(40, '#fff8d6');
  }

  // x, y, resting angle, scale, wind phase. Leave the nest and junctions clear.
  const margin = [
    [-75, 44, 0.85, 1.13, 0],
    [-75, 372, 0.26, 0.93, 1.2],
    [302, -68, 0.97, 0.87, 2.7],
    [824, -76, 0.99, 0.94, 3.4],
    [1270, 232, 2.41, 0.9, 4],
    [1270, 655, 3.16, 0.86, 5],
    [520, 870, -1.16, 0.83, 2.2],
    [-51, 730, 0.12, 1.2, 1.7],
  ];

  return function drawLight(ctx, s, t, z = 1) {
    if (!blades) prepare();
    const u = Math.min(1, Math.max(0, (s[0] / (s[1] || 150) - 0.68) / 0.32));
    const dusk = u * u * (3 - 2 * u);
    const breeze = Math.sin(t * 0.89) * 0.032 + Math.sin(t * 0.31) * 0.041;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 1200, 800);
    ctx.clip();
    if (dusk > 0) {
      ctx.fillStyle = '#46355e';
      ctx.globalAlpha = 0.135 * dusk;
      ctx.fillRect(0, 0, 1200, 800);
    }
    for (const [x, y, angle, scale, p] of margin) {
      ctx.save();
      ctx.globalAlpha = 0.165 + 0.03 * Math.sin(t * 0.54 + p) + 0.034 * dusk;
      ctx.translate(x, y);
      ctx.rotate(angle + breeze + 0.031 * Math.sin(t * 1.34 + p));
      ctx.scale(scale * (1 + 0.17 * dusk), scale);
      ctx.drawImage(blades, -20, -150);
      ctx.restore();
    }

    // The low sun catches the upper left, with a smaller drifting pool beyond.
    ctx.globalAlpha = 0.088 + 0.065 * dusk;
    ctx.drawImage(glow, -330 + 40 * Math.sin(t * 0.23), -301, 1140, 925);
    ctx.globalAlpha = 0.055 + 0.021 * Math.sin(t * 0.63);
    ctx.drawImage(glow, 514 + 60 * Math.sin(t * 0.31), 276 + 45 * breeze, 586, 350);

    ctx.fillStyle = '#fff9d5';
    for (let i = 0; i < 24; i++) {
      const p = i * 2.399963;
      const age = (i * 0.618034 + t * (0.057 + 0.016 * Math.cos(p))) % 1;
      const x = ((69 + i * 541.47) % 1200) + 90 * (age - 0.5) + 8 * Math.sin(p + t * 0.9);
      const y = ((i * 301.22) % 800) - 52 * (age - 0.5) + 5 * Math.cos(p + t * 0.65);
      const alpha = Math.sin(age * Math.PI) ** 2 * (0.57 + 0.22 * Math.cos(p + t * 1.7));
      const r = (0.95 + 0.37 * Math.sin(p)) / Math.sqrt(z);
      ctx.globalAlpha = alpha * 0.37;
      ctx.drawImage(pollen, x - 5 * r, y - 5 * r, 10 * r, 10 * r);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
})();
