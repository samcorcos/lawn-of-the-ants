// Cache the yard's four food types and two distinct mounds at two resolutions.
// The cache never contains world locations or any information from previous views.
const drawObjects = (() => {
  const tau = Math.PI * 2,
    sin = Math.sin,
    cos = Math.cos;
  const images = [];
  let c,
    seed = 1729;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const r = (a, b) => a + rand() * (b - a),
    pick = (colors) => colors[Math.floor(rand() * colors.length)];
  function pose(x = 0, y = 0, a = 0, sx = 1, sy = sx) {
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.scale(sx, sy);
  }
  const end = () => c.restore();
  function grad(g, colors) {
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  }
  const rad = (x, y, d, ...colors) => grad(c.createRadialGradient(x, y, 0, x, y, d), colors);
  const lin = (x, y, u, v, ...colors) => grad(c.createLinearGradient(x, y, u, v), colors);
  function fill(color) {
    c.fillStyle = color;
    c.fill();
  }
  function ink(color, w = 1) {
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke();
  }
  function oval(x, y, a, b, color, angle = 0) {
    c.beginPath();
    c.ellipse(x, y, a, b, angle, 0, tau);
    fill(color);
  }
  const dot = (x, y, d, color) => oval(x, y, d, d, color);
  const line = (x, y, u, v, col, w) => {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    ink(col, w);
  };
  function arc(x, y, d, a, b, col, w) {
    c.beginPath();
    c.arc(x, y, d, a, b);
    ink(col, w);
  }
  function blob(x, y, w, h, amt, col, n = 14) {
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n,
        d = r(1 - amt, 1 + amt);
      c.lineTo(x + cos(a) * w * d, y + sin(a) * h * d);
    }
    c.closePath();
    fill(col);
  }
  function shadow(x, y, w, h, a = 0.74) {
    pose(x, y, 0, 1, h / w);
    dot(0, 0, w, rad(0, 0, w, 'rgba(42,22,6,' + a + ')', 'rgba(51,25,5,' + a * 0.68 + ')', '#38200100'));
    end();
  }
  function dew(x, y, d, color = '#f8c122') {
    oval(x + 0.27 * d, y + 0.36 * d, d, d * 0.92, '#56200473');
    dot(x, y, d, rad(x - d * 0.25, y - d * 0.34, d * 1.38, '#fff5ba', '#ffd777', color, '#9a4510'));
    arc(x, y, d * 0.77, 0.35, 1.5, '#fff0abbb', 0.15 * d);
    oval(x - 0.37 * d, y - 0.45 * d, d * 0.31, d * 0.18, '#fffef5', -0.68);
    dot(x + 0.11 * d, y - 0.61 * d, d * 0.088, 'white');
  }
  function nest() {
    shadow(3, 6, 94, 78, 0.68);
    pose(0, 0, -0.15, 1, 0.81);
    dot(0, 0, 87, rad(0, 0, 87, '#221506', '#54321a', '#8f5024', '#8c562fd2', '#9b673000'));
    // Aggregate size and brightness vary independently over the excavated lip.
    for (let n = 0; n < 2650; n++) {
      const a = r(0, tau),
        d = 16 + (rand() + rand()) * 32 + 6 * sin(a * 5) + 3 * cos(a * 7);
      const x = d * cos(a),
        y = d * sin(a),
        s = 0.42 + Math.pow(rand(), 3) * (n < 1400 ? 6.4 : 3.3);
      if (d < 16 || (d > 60 && rand() < 0.32)) continue;
      const ridge = 1 - Math.min(1, Math.abs(d - 36) / 21);
      const L = 20 + r(-12, 16) + ridge * 12 + (cos(a) + sin(a)) * (d < 36 ? 6 : -7);
      const col = 'hsl(' + r(21, 39) + ' ' + r(30, 65) + '% ' + L + '%)';
      oval(x + s * 0.36, y + s * 0.65, s * 1.13, s * 0.85, '#31160486');
      blob(x, y, s, s * r(0.67, 1.1), 0.22, col, 7);
      blob(
        x - s * 0.28,
        y - s * 0.37,
        s * 0.56,
        s * 0.29,
        0.29,
        'rgba(255,212,148,' + r(0.12, 0.58) + ')',
        6,
      );
      if (s > 2.2) line(x - s * 0.63, y - s * 0.63, x + s * 0.06, y - s * 0.76, '#ffdfa076', 0.65);
    }
    for (let i = 0; i < 150; i++) {
      const a = r(0, tau),
        d = r(62, 103);
      oval(
        d * cos(a),
        d * sin(a),
        r(0.5, 2.7),
        r(0.5, 1.8),
        pick(['#633d20aa', '#3c230fa4', '#af7542cc', '#facd7faa']),
        a,
      );
    }
    blob(0, 0, 20, 18, 0.12, lin(-12, -12, 14, 16, '#301605', '#4f260d', '#c47d37'), 28);
    blob(-1, -1, 17, 15, 0.08, rad(-6, -5, 27, '#0b0805', '#100b06', '#351809', '#714020'), 27);
    for (let i = 0; i < 65; i++) {
      const a = r(0.25, 2.65),
        d = r(15, 21);
      dot(cos(a) * d, sin(a) * d, r(0.3, 1.3), pick(['#4d2917', '#916032', '#dfa656', '#261608']));
    }
    end();
  }

  function cloverLeaf(a, size) {
    pose(0, 0, a, size / 36);
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-35, -16, -14, -42, 0, -32);
    c.bezierCurveTo(11, -44, 37, -18, 0, 0);
    c.closePath();
    fill(lin(-16, -10, 14, -22, '#12441e', '#35832f', '#82b73a', '#4e9227'));
    ink('#203f186e', 1);
    pose();
    c.clip();
    for (let i = 0; i < 2; i++) {
      if (i) c.scale(-1, 1);
      if (i) (c.fillStyle = '#1e451c32'), c.fillRect(0, -39, 21, 40);
      for (let j = 0; j < 11; j++) {
        let y = -1.6 - j * 2.8;
        c.beginPath();
        c.moveTo(0, y);
        c.quadraticCurveTo(7, y - 2, 18, y - 16);
        ink('#d9ff974d', 0.58);
        c.beginPath();
        c.moveTo(0.6, y + 0.8);
        c.quadraticCurveTo(7, y - 1, 18, y - 15);
        ink('#173e1948', 0.5);
      }
      c.beginPath();
      c.moveTo(0, -24);
      c.bezierCurveTo(7, -18, 10, -18, 17, -20);
      c.lineTo(16, -17);
      c.bezierCurveTo(10, -16, 6, -14, 0, -21);
      fill('#dae88c8a');
    }
    for (let i = 0; i < 140; i++)
      dot(r(-15, 15), r(-36, 0), r(0.12, 0.74), pick(['#152b1944', '#efff9333', '#f8fa7f22']));
    end();
    line(0, -1, 0, -31, '#dcf49088', 0.83);
    end();
  }
  function clover() {
    for (let [x, y, h] of [
      [-48, 13, 36],
      [27, -40, 31],
      [43, 21, 40],
      [-24, -41, 29],
      [-7, 42, 30],
    ]) {
      shadow(x + 10, y + 13, h * 1.55, h * 1.32, 0.53);
      line(1, 3, x, y, '#24451a', 3);
      line(0, 2, x - 1, y - 1, '#a5bb4b', 1);
      pose(x, y, r(0, tau), 1, 0.94);
      for (let i = 0; i < 3; i++) cloverLeaf((i * tau) / 3, h * r(0.93, 1.07));
      dot(0, 0, 5, rad(0, 0, 5, '#203913', '#2a330400'));
      end();
    }
    shadow(6, 10, 43, 43);
    dot(-2, 0, 29, '#825814');
    for (let i = 0; i < 75; i++) {
      let a = i * 2.39996,
        d = Math.sqrt(1 - i / 75) * 26;
      const x = cos(a) * d,
        y = sin(a) * d;
      pose(x, y, a + Math.PI / 2 + r(-0.17, 0.17), r(0.82, 1.14));
      oval(0.7, 1, 4.7, 8.5, '#623a1ba0');
      oval(0, 0, 4.25, 8.3, lin(0, -8, 0, 8, '#fffef1', '#fff9db', '#eddbaf', '#b58253'));
      c.beginPath();
      c.moveTo(0, 6);
      c.quadraticCurveTo(-2, -2, 0.7, -6);
      ink('#be8c4255', 1.1);
      oval(-1, -4, 1.35, 3.9, '#fffefa');
      end();
    }
    dew(-6, -3, 6);
    dew(7, 8, 5);
    dew(10, -8, 3.6);
    dew(-15, 11, 2.9);
  }
  function plum() {
    shadow(10, 14, 86, 81);
    for (let i = 0; i < 18; i++) {
      const d = r(60, 86),
        a = r(0, tau),
        x = d * cos(a),
        y = d * sin(a),
        w = r(0.8, 5.6);
      dot(x, y, w, '#801732a3');
      dot(x - 0.27 * w, y - 0.43 * w, w * 0.37, '#ffccb580');
    }
    pose(0, 0, -0.4, 1, 0.94);
    // Stem, plum skin and dusty bloom.
    c.beginPath();
    c.moveTo(0, -53);
    c.quadraticCurveTo(-7, -80, 17, -88);
    ink('#442416', 5);
    ink('#9c602c', 2);
    oval(1, 1, 62, 70, rad(-27, -32, 110, '#bb779e', '#8c2954', '#510e30', '#310e24', '#1f1521'));
    ink('#491532', 1.7);
    for (let i = 0; i < 2200; i++) {
      const a = r(0, tau),
        d = Math.sqrt(rand());
      dot(
        d * cos(a) * 61,
        d * sin(a) * 69,
        r(0.15, 1.12),
        pick(['#fde2bf3d', '#12042155', '#cec2ff46', '#c5667a48']),
      );
    }
    oval(-37, -40, 14, 6, '#efc9f462', -0.83);
    // The exposed split is a ragged oval with longitudinal fibers.
    blob(
      -2,
      -3,
      53,
      59,
      0.046,
      rad(-3, -4, 63, '#61101c', '#d44232', '#ff975c', '#ffe398', '#f77652', '#c12c43', '#690d31'),
      83,
    );
    ink('#f5a08a94', 1.2);
    pose();
    c.clip();
    for (let i = 0; i < 620; i++) {
      let a = r(0, tau),
        d = r(0.19, 1.04),
        x = -2 + 54 * d * cos(a),
        y = -3 + 61 * d * sin(a);
      line(
        x,
        y,
        x * 0.8 + r(-4, 4),
        y * 0.77 + r(-3, 3),
        pick(['#fff1aa4a', '#ac0c2142', '#e8542343', '#80172125']),
        r(0.22, 1.6),
      );
      if (i % 2)
        oval(x, y, r(0.4, 2.9), r(0.32, 1.28), pick(['#fff5bbc5', '#fcdf9866', '#a1123230']), a);
    }
    end();
    // Single deeply pitted stone, nestled into dark ruby pulp.
    oval(0, -2, 19, 33, rad(-8, -6, 35, '#982413', '#8c2019', '#940a1ba0', '#b4431510'));
    pose(-3, -3, 0.15);
    c.beginPath();
    c.moveTo(0, -29);
    c.bezierCurveTo(25, -10, 15, 23, 2, 25);
    c.bezierCurveTo(-13, 27, -25, 4, 0, -29);
    fill(lin(-16, 0, 16, 0, '#813c23', '#eeb471', '#b36a31', '#88451b', '#501e14'));
    ink('#881c19', 1.5);
    pose();
    c.clip();
    for (let i = 0; i < 190; i++) {
      const x = r(-14, 15),
        y = r(-29, 28);
      oval(x, y, r(0.4, 1.7), r(1.3, 4.5), '#51240f96', -0.25);
      dot(x + 0.9, y + 2, 0.65, '#f7b669d6');
    }
    end();
    end();
    for (let [x, y, d] of [
      [-33, -18, 5],
      [-43, 1, 2],
      [15, -39, 3],
      [30, 25, 4.6],
      [37, 30, 2.4],
      [-18, 36, 2],
    ])
      dew(x, y, d, '#e7653b');
    arc(-4, 2, 62, 3.51, 3.93, '#fffded95', 1.8);
    end();
  }
  function fly() {
    pose(0, 0, -0.76);
    shadow(3, 8, 35, 56);
    // Six crooked legs with paired distal hooks.
    for (let side of [-1, 1]) {
      pose(0, 0, 0, side, 1);
      for (let j = 0; j < 3; j++) {
        const kneeX = [24, 30, 26][j],
          kneeY = [-18, 1, 14][j];
        const tipX = [21, 39, 21][j],
          tipY = [-35, -9, 33][j];
        for (let pass = 0; pass < 2; pass++) {
          pose(pass ? 0 : 3, pass ? 0 : 3);
          const dark = pass ? '#221a23' : '#3417024a';
          line(7, -15 + j * 11, kneeX, kneeY, dark, 3.1);
          line(kneeX, kneeY, tipX, tipY, dark, 1.87);
          c.beginPath();
          c.moveTo(tipX, tipY);
          c.quadraticCurveTo(tipX - 3, tipY - 7, tipX - 9, tipY - 6);
          ink(dark, 1.13);
          if (pass) line(8, -16 + j * 11, kneeX, kneeY - 0.92, '#aaa9848f', 0.86);
          end();
        }
      }
      end();
    }
    oval(0, 19, 12.6, 20, lin(-12, 19, 12, 20, '#0c1216', '#225c51', '#318674', '#154343', '#0b1518'));
    for (let i = 0; i < 4; i++) {
      const t = i * 7 + 9,
        w = i === 3 ? 10 : 12;
      c.beginPath();
      c.moveTo(-w, t);
      c.quadraticCurveTo(0, t + 6, w, t);
      ink('#101920', 2);
      ink('#93b38a77', 0.75);
    }
    for (let side of [-1, 1]) {
      pose(side * 8, -4, -side * 0.61, side, 1);
      // One translucent forewing on either side.
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(14, 8, 18, 48, 3, 53);
      c.bezierCurveTo(-9, 54, -10, 26, -4, 7);
      c.closePath();
      fill(lin(-7, 0, 12, 5, '#f7ffff5c', '#b3e0fc88', '#ffebdfab', '#9ff8f392', '#fff9dbb9'));
      ink('#382f28c9', 1.1);
      pose();
      c.clip();
      for (let [u, v] of [
        [10, 45],
        [-6, 34],
        [0, 52],
        [6, 55],
        [11, 24],
      ])
        line(1, 2, u, v, '#4a463bc5', 0.73);
      for (let [x, y, u, v] of [
        [-4, 24, 5, 22],
        [7, 31, 15, 28],
        [3, 37, -8, 44],
        [0, 15, 8, 7],
      ])
        line(x, y, u, v, '#5e573fc2', 0.85);
      line(-11, 20, 12, 44, '#fffcee66', 6);
      line(-11, 26, 12, 50, '#fffcee80', 1.8);
      end();
      end();
    }
    oval(0, -25, 13, 11, '#191b20');
    for (let side of [-1, 1]) {
      const x = side * 8;
      oval(x, -27, 6.7, 9.1, rad(x - 2, -31, 13, '#fb9f71', '#a83a21', '#451112', '#210f10'));
      for (let j = -4; j <= 4; j++)
        for (let i = -2; i <= 2; i++) dot(x + i * 1.8 + (j % 2) * 0.5, -27 + 1.8 * j, 0.42, '#150c1266');
      dot(x - 1, -31, 1.4, '#ffe8bcbe');
      line(2 * side, -32, 5 * side, -39, '#25141c', 1.4);
    }
    oval(0, -7, 15.9, 16.5, rad(-6, -13, 25, '#b6faf1', '#1b9f9f', '#116962', '#072331', '#080d15'));
    for (let i = 0; i < 37; i++) {
      let a = (tau * i) / 37,
        d = r(10, 15);
      line(d * cos(a), -7 + d * sin(a), (d + 4) * cos(a), -5 + (d + 4) * sin(a), '#0f161bd6', 0.68);
    }
    for (let j = -1; j <= 1; j++) line(j * 5, -20, j * 6, -2, '#04121f75', 1.4);
    oval(-5, -14, 3.75, 1.65, '#f3ffeeaa', -0.72);
    end();
  }
  function caterpillar() {
    // Overlapping, subtly graduated segments and low lateral prolegs.
    let body = [];
    for (let i = 0; i < 13; i++) {
      const a = -1.25 - i * 0.343;
      const x = 39 * cos(a),
        y = 39 * sin(a),
        d = 14 + Math.sin((i * Math.PI) / 12) * 5;
      body.push([x, y, a, d]);
      shadow(x + 6, y + 9, d * 1.6, d * 1.68, 0.64);
    }
    for (let [x, y, a, d] of body) {
      pose(x, y, a);
      for (let side of [-1, 1]) oval(d * side, 0, 5, 4, '#714318');
      oval(0, 0, d + 1.6, d * 0.8, '#394813');
      const u = -cos(a) - sin(a),
        v = sin(a) - cos(a);
      oval(
        0,
        0,
        d,
        d * 0.77,
        rad(u * d * 0.44, v * d * 0.27, d * 1.6, '#e3f78c', '#a6d62c', '#68aa28', '#398220', '#2b4a12'),
      );
      for (let side of [-1, 1]) {
        line(d * side * 0.73, -d * 0.47, d * side * 0.74, d * 0.46, '#94461686', 5.3);
        line(d * side * 0.73, -d * 0.47, d * side * 0.74, d * 0.46, '#ffbd27', 3.6);
        line(d * side * 0.65, -d * 0.42, d * side * 0.66, d * 0.41, '#fff198', 1);
        dot(d * side * 0.82, 0, 1.8, '#4d2514');
        dot(d * side * 0.82, 0.3, 0.74, '#ffda76');
      }
      for (let k = 0; k < 60; k++) {
        let p = r(-d * 0.69, d * 0.69),
          q = r(-d * 0.47, d * 0.5);
        dot(p, q, r(0.22, 0.91), pick(['#fffdb779', '#2e510e54', '#ade83889']));
      }
      oval(u * d * 0.41, v * d * 0.26, 3.9, 2.1, '#ffffeaa3', -a - 0.3);
      for (let j = -1; j <= 1; j++) dot(1 + j * 5, -3, 1.22, '#578110ab');
      end();
    }
    const [x, y, a] = body[12];
    pose(x, y, a);
    oval(0, -5, 13.6, 12, rad(4, -9, 18, '#ffffac', '#b7d52e', '#528014', '#34511a'));
    for (let s of [-1, 1]) {
      oval(s * 7, -11, 2.7, 3.4, '#221e0d');
      dot(s * 7, -12, 1, '#fff5c4');
      line(s, -16, 3 * s, -19, '#733d1d', 2.2);
    }
    end();
  }
  function bake(paint, isFood) {
    const side = 264,
      density = 2.25;
    const image = document.createElement('canvas');
    image.width = image.height = side * density;
    c = image.getContext('2d');
    c.setTransform(density, 0, 0, density, image.width / 2, image.height / 2);
    c.lineCap = c.lineJoin = 'round';
    paint();
    const variants = [image];
    if (isFood) {
      const dry = document.createElement('canvas');
      dry.width = dry.height = image.width;
      const d = dry.getContext('2d');
      d.filter = 'grayscale(86%) sepia(55%) brightness(70%)';
      d.drawImage(image, 0, 0);
      variants.push(dry);
    }
    // A prefiltered atlas keeps legs and leaf edges from flickering on camera pans.
    const distant = variants.map((source) => {
      const tile = document.createElement('canvas');
      tile.width = tile.height = side * 0.75;
      const d = tile.getContext('2d');
      d.imageSmoothingQuality = 'high';
      d.drawImage(source, 0, 0, tile.width, tile.height);
      return tile;
    });
    return [variants, distant];
  }

  function glint(x, y, t) {
    const g = 0.5 + 0.5 * sin(t * 2.8 + x * 0.013 + y * 0.019);
    c.globalAlpha *= 0.35 + g * 0.58;
    c.fillStyle = rad(x, y, 17 + g * 5, '#fffbe4', '#ffc81267', '#ffa60000');
    c.fillRect(x - 24, y - 24, 48, 48);
    line(x - 3 - g * 4, y, x + 3 + g * 4, y, '#fffee0', 1.2);
    line(x, y - 3 - g * 6, x, y + 3 + g * 6, '#fffee0', 1.2);
  }

  return function drawObjects(ctx, s, t, cam, selected, nestTile) {
    if (!images.length) {
      [clover, plum, fly, caterpillar, nest, nest].forEach((p, i) => images.push(bake(p, i < 4)));
    }
    c = ctx;
    const far = cam.z < 0.65 ? 1 : 0;
    function stamp(kind, x, y, spent) {
      if (x < cam.x - 150 || y < cam.y - 150 || x > cam.x + cam.w + 150 || y > cam.y + cam.h + 150)
        return;
      // Small angular variations stop repeats looking stamped while keeping
      // every painted shadow aligned with the sun to within a few degrees.
      const angle = kind < 4 ? 0.13 * sin(0.061 * x + 0.024 * y) : 0;
      const w = spent ? 203 : 264;
      pose(x, y, angle);
      if (spent) c.globalAlpha *= 0.53;
      const image = kind >= 4 && nestTile?.naturalWidth ? nestTile : images[kind][far][spent ? 1 : 0];
      c.drawImage(image, -w / 2, -w / 2, w, w);
      if (kind === 0 && !spent) glint(-8, -6, yardMotion.ambientLightTime(t) + 0.003 * x);
      end();
    }

    for (let i = 0; i < 16; i++) {
      const a = 40 + i * 16;
      // Last-seen quantities belong to the map and labels. Never draw hidden
      // food, even if it has a remembered position or was visible last frame.
      if (s[a + 4] !== 1 || s[a + 11] !== 1) continue;
      const kind = s[a + 10];
      if (Number.isInteger(kind) && kind >= 0 && kind < 4) stamp(kind, s[a], s[a + 1], s[a + 2] <= 0);
    }
    const seat = s[21] === 1 ? 1 : 0;
    stamp(4 + seat, s[27], s[28], false);
    const rx = s[31],
      ry = s[32];
    if (rx >= 0 && ry >= 0 && rx < 3600 && ry < 2400) {
      const cell = Math.floor((ry * 64) / 2400) * 96 + Math.floor((rx * 96) / 3600);
      if (s[704 + cell] === 2) stamp(5 - seat, rx, ry, false);
    }
  };
})();
