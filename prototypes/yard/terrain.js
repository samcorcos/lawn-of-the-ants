// The immutable lawn is cosmetic. It never reads sites, fog, seed or ant state.
const drawTerrain = (() => {
  const W = 3600,
    H = 2400,
    tau = Math.PI * 2;
  let map;

  function bake() {
    let n = 82411;
    const random = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
    const range = (lo, hi) => lo + random() * (hi - lo);
    const canvas = (w, h) => {
      const el = document.createElement('canvas');
      el.width = w;
      el.height = h;
      return el;
    };
    map = canvas(W, H);
    const g = map.getContext('2d', { alpha: false });
    const patch = canvas(960, 700),
      p = patch.getContext('2d');
    const sx = field.naturalWidth / 1536,
      sy = field.naturalHeight / 1024;
    // Use overlapping crops of the clearing, feathered on all four sides.
    // The four distinct photograph corners only appear at the four outer corners.
    function stamp(x, y, w, h, u, v, a, b, rot = 0, flip = false, feather = 0.21) {
      const pw = Math.min(960, Math.ceil(w)),
        ph = Math.min(700, Math.ceil(h));
      p.globalCompositeOperation = 'source-over';
      p.clearRect(0, 0, pw, ph);
      p.drawImage(field, u * sx, v * sy, a * sx, b * sy, 0, 0, pw, ph);
      p.globalCompositeOperation = 'destination-in';
      for (const axis of [0, 1]) {
        const fade = p.createLinearGradient(0, 0, axis ? 0 : pw, axis ? ph : 0);
        fade.addColorStop(0, 'transparent');
        fade.addColorStop(feather, 'black');
        fade.addColorStop(1 - feather, 'black');
        fade.addColorStop(1, 'transparent');
        p.fillStyle = fade;
        p.fillRect(0, 0, pw, ph);
      }
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      if (flip) g.scale(-1, 1);
      g.drawImage(patch, 0, 0, pw, ph, -w / 2, -h / 2, w, h);
      g.restore();
    }
    g.drawImage(field, 260 * sx, 220 * sy, 976 * sx, 555 * sy, 0, 0, W, H);
    for (let y = 0; y < H + 350; y += 382) {
      for (let x = -50; x < W + 500; x += 555) {
        const a = range(675, 865),
          b = range(474, 575);
        stamp(
          x + range(-55, 55),
          y + range(-36, 36),
          range(835, 960),
          range(575, 690),
          range(220, 1330 - a),
          range(240, 818 - b),
          a,
          b,
          range(-0.21, 0.21) + (random() < 0.5 ? Math.PI : 0),
          random() < 0.5,
          0.16,
        );
      }
    }
    // Build a ragged perimeter with varying depth and scale.
    for (let x = 355; x < W; x += 505) {
      stamp(
        x,
        range(184, 250),
        range(750, 927),
        505,
        range(180, 764),
        0,
        741,
        404,
        range(-0.16, 0.16),
        x > 800 && x < 1400,
      );
      stamp(
        x,
        H - range(162, 236),
        range(755, 935),
        520,
        range(30, 663),
        595,
        717,
        429,
        range(-0.15, 0.15),
        random() < 0.5,
      );
    }
    for (let y = 325; y < H; y += 390) {
      stamp(range(156, 232), y, 517, range(624, 709), 0, range(131, 360), 405, 605, range(-0.17, 0.17));
      stamp(W - range(153, 218), y, 486, 679, 1106, range(96, 289), 430, 600, range(-0.14, 0.14));
    }
    stamp(273, 214, 646, 496, 0, 0, 600, 445);
    stamp(W - 207, 214, 578, 512, 1036, 0, 500, 433);
    stamp(236, H - 216, 636, 555, 0, 499, 606, 525);
    stamp(W - 247, H - 213, 651, 549, 938, 534, 598, 490);
    patch.width = patch.height = 1;

    function tone(x, y, r, ratio, rotation, color) {
      g.save();
      g.translate(x, y);
      g.rotate(rotation);
      g.scale(1, ratio);
      const fill = g.createRadialGradient(0, 0, 0, 0, 0, r);
      fill.addColorStop(0, color);
      fill.addColorStop(1, 'transparent');
      g.fillStyle = fill;
      g.fillRect(-r, -r, 2 * r, 2 * r);
      g.restore();
    }
    // Broad canopy shadows alternate with pools of afternoon sunlight.
    for (let i = 0; i < 66; i++)
      tone(
        random() * W,
        random() * H,
        range(180, 621),
        range(0.16, 0.67),
        range(0.33, 1.09),
        ['#29281e27', '#44292225', '#55752530', '#ffe87a24'][i % 4],
      );
    for (let i = 0; i < 13; i++) tone(170 + i * 162, -20 + i * 125, 440, 0.19, 0.67, '#ffe79016');

    function stone(x, y, r) {
      g.save();
      g.translate(x, y);
      g.scale(r, r * range(0.63, 0.94));
      g.shadowColor = '#2c180c8a';
      g.shadowOffsetX = r * 0.11;
      g.shadowOffsetY = r * 0.18;
      g.shadowBlur = r * 0.22;
      const colors = [
        ['#ffefcd', '#d8af80', '#896344', '#644531'],
        ['#dedcc5', '#ada48c', '#796b5b', '#45372d'],
        ['#dfb184', '#bb885b', '#865536', '#593621'],
      ][Math.floor(random() * 3)];
      const fill = g.createRadialGradient(-0.45, -0.61, 0.07, -0.33, -0.4, 1.62);
      [0, 0.46, 0.74, 1].forEach((v, j) => fill.addColorStop(v, colors[j]));
      g.beginPath();
      const corners = Array.from({ length: 9 }, (_, i) => [
        Math.cos((i * tau) / 9) * range(0.7, 1.14),
        Math.sin((i * tau) / 9) * range(0.71, 1.07),
      ]);
      for (let j = 0; j < 10; j++) {
        let a = corners[j % 9],
          b = corners[(j + 1) % 9],
          mx = (a[0] + b[0]) / 2,
          my = (a[1] + b[1]) / 2;
        if (!j) g.moveTo(mx, my);
        else g.quadraticCurveTo(a[0], a[1], mx, my);
      }
      g.fillStyle = fill;
      g.fill();
      g.shadowColor = 'transparent';
      g.clip();
      for (let k = 0; k < r * 3; k++) {
        g.fillStyle = k % 3 ? '#38201026' : '#fff8dc47';
        g.fillRect(range(-1, 1), range(-1, 1), range(0.014, 0.055), range(0.01, 0.047));
      }
      g.restore();
    }
    function tuft(x, y, h) {
      g.save();
      g.translate(x, y);
      g.rotate(range(-0.6, 0.6));
      for (let i = 0; i < 11; i++) {
        const a = range(-1.4, 1.4),
          d = h * range(0.43, 1),
          w = d * range(0.04, 0.1);
        g.save();
        g.rotate(a);
        const green = g.createLinearGradient(0, 0, 0, -d);
        green.addColorStop(0, '#403904');
        green.addColorStop(0.58, i % 2 ? '#879138' : '#667925');
        green.addColorStop(1, '#d3c85d');
        g.fillStyle = green;
        g.shadowColor = '#2a291656';
        g.shadowBlur = 5;
        g.shadowOffsetX = 6;
        g.shadowOffsetY = 7;
        const tip = range(-0.34, 0.34) * d;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(-w, -0.8 * d, tip, -d);
        g.quadraticCurveTo(w, -0.76 * d, 0, 0);
        g.fill();
        g.shadowColor = 'transparent';
        g.strokeStyle = '#fffdb85a';
        g.lineWidth = 0.75;
        g.stroke();
        g.restore();
      }
      g.restore();
    }
    const clusters = [
      [186, 587, 77],
      [877, 448, 55],
      [1058, 1035, 34],
      [884, 1813, 67],
      [327, 1657, 37],
      [1529, 1573, 66],
      [1542, 294, 102],
      [1850, 883, 41],
      [2176, 1284, 59],
      [2393, 437, 47],
      [2805, 599, 89],
      [3373, 916, 43],
      [2686, 1757, 55],
      [2256, 2120, 87],
      [3101, 2054, 36],
    ];
    for (const [x, y, r] of clusters) {
      tone(x, y, 2.45 * r, 0.67, 0.58, '#50310f78');
      for (let j = 0; j < 30; j++) {
        const a = random() * tau,
          d = range(0.47, 1.86) * r;
        stone(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.73, range(0.023, 0.13) * r);
      }
      tuft(x - r * 0.47, y - r * 0.14, r * range(0.86, 1.86));
      if (random() > 0.25) stone(x, y, r * 0.64);
      if (random() > 0.25) stone(x + r * 0.58, y + r * 0.2, r * 0.32);
      if (r > 60) tuft(x + r * 0.72, y + r * 0.26, r * 0.66);
    }
    for (let i = 0; i < 108; i++) {
      const side = i % 4,
        x = side < 2 ? random() * W : side === 2 ? range(-20, 123) : W - range(-20, 111);
      const y = side >= 2 ? random() * H : side === 0 ? range(-20, 73) : H - range(-20, 77);
      tuft(x, y, range(38, 146));
    }
    for (let i = 0; i < 410; i++) stone(random() * W, random() * H, range(1.4, 5.7));
  }
  return function drawTerrain(ctx, s, t, cam) {
    if (!map) bake();
    const x = Math.max(0, Math.floor(cam.x)),
      y = Math.max(0, Math.floor(cam.y));
    const w = Math.min(W, Math.ceil(cam.x + cam.w)) - x,
      h = Math.min(H, Math.ceil(cam.y + cam.h)) - y;
    if (w > 0 && h > 0) ctx.drawImage(map, x, y, w, h, x, y, w, h);
  };
})();
