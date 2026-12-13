// The minimap and main camera share the same filtered observation.
// The canvas spans the whole world, so pointer mapping needs no margins.
const drawMini = (() => {
  const map = document.createElement('canvas');
  map.width = 96;
  map.height = 64;
  const surface = map.getContext('2d');
  const pixels = surface.createImageData(96, 64);
  const fill = [
    [16, 35, 33],
    [48, 76, 61],
    [104, 128, 80],
  ];
  const green = '#8affe1',
    coral = '#ff7456',
    ink = '#0a221c';
  function backdrop(ctx, s) {
    for (let i = 0; i < 96 * 64; i++) {
      const color = fill[s[704 + i]];
      for (let j = 0; j < 3; j++) pixels.data[i * 4 + j] = color[j];
      pixels.data[i * 4 + 3] = 255;
    }
    surface.putImageData(pixels, 0, 0);
    ctx.drawImage(map, 0, 0, 450, 300);
    ctx.beginPath();
    for (let x = 37.5; x < 450; x += 37.5) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 300);
    }
    for (let y = 37.5; y < 300; y += 37.5) {
      ctx.moveTo(0, y);
      ctx.lineTo(450, y);
    }
    ctx.strokeStyle = '#a5d09e1b';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  return function drawMini(ctx, s, cam) {
    ctx.save();
    ctx.setTransform(ctx.canvas.width / 450, 0, 0, ctx.canvas.height / 300, 0, 0);
    ctx.lineJoin = 'round';
    backdrop(ctx, s);
    function circle(x, y, r, color, border, width) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      if (color) {
        ctx.fillStyle = color;
        ctx.fill();
      }
      if (border) {
        ctx.lineWidth = width;
        ctx.strokeStyle = border;
        ctx.stroke();
      }
    }
    function nest(x, y, tint) {
      ctx.save();
      ctx.translate(x / 8, y / 8);
      ctx.beginPath();
      ctx.moveTo(-8, 6);
      ctx.lineTo(-8, -1);
      ctx.lineTo(0, -8);
      ctx.lineTo(8, -1);
      ctx.lineTo(8, 6);
      ctx.closePath();
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.strokeStyle = tint;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    const sx = s[296] / 8,
      sy = s[297] / 8;
    for (let i = 40; i < 296; i += 16) {
      if (!s[i + 4]) continue;
      const x = s[i] / 8,
        y = s[i + 1] / 8;
      if (s[i + 5]) {
        ctx.beginPath();
        const home = s[552] ? yardMarkers.returnNest(s, i) : 27;
        ctx.moveTo(s[home] / 8, s[home + 1] / 8);
        ctx.lineTo(x, y);
        ctx.strokeStyle = '#95ffcf90';
        ctx.lineWidth = 1.7;
        ctx.stroke();
      }
      const live = s[i + 11];
      const tone = s[i + 10] < 2 ? '#ffd175' : '#ffb2b0';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      if (!s[i + 2] && s[i + 10] !== 0) {
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(4, 0);
        ctx.moveTo(0, -4);
        ctx.lineTo(0, 4);
        ctx.strokeStyle = '#b1bca6';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (s[i + 10] < 2) {
        circle(0, 0, 5, live ? tone : ink, live ? ink : tone, 2);
      } else {
        ctx.fillStyle = live ? tone : ink;
        ctx.fillRect(-4.5, -4.5, 9, 9);
        ctx.strokeStyle = live ? ink : tone;
        ctx.lineWidth = 2;
        ctx.strokeRect(-4.5, -4.5, 9, 9);
      }
      ctx.restore();
    }
    // Individual opposing ants appear only while observed.
    for (let j = 304; j < 552; j += 8) {
      if (!s[j + 6]) continue;
      if (j < 424 && !s[j + 5]) continue;
      circle(s[j] / 8, s[j + 1] / 8, j < 424 ? 2.2 : 3.6, j < 424 ? green : coral, ink, 1);
    }
    nest(s[27], s[28], green);
    if (s[31] >= 0 && s[32] >= 0) nest(s[31], s[32], coral);
    if (s[18] >= 0 && s[19] >= 0) {
      const x = s[18] / 8,
        y = s[19] / 8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(x, y);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#fffbe0';
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.setLineDash([]);
      circle(x, y, 4, null, '#fffbe0', 1.5);
    }
    const atHome = Math.hypot(sx - s[27] / 8, sy - s[28] / 8) < 9;
    circle(sx, sy, atHome ? 13 : 8, null, green, 2.4);
    if (!atHome) circle(sx, sy, 4, green, ink, 1.3);
    ctx.strokeStyle = '#fffbe7';
    ctx.lineWidth = 2.2;
    const x = Math.max(cam.x / 8, 1.5),
      y = Math.max(cam.y / 8, 1.5);
    ctx.strokeRect(
      x,
      y,
      Math.min((cam.x + cam.w) / 8, 448.5) - x,
      Math.min((cam.y + cam.h) / 8, 298.5) - y,
    );
    ctx.restore();
  };
})();
