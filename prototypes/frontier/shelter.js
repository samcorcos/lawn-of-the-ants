// Cosmetic only. Location and visibility belong to the caller. Bake each shelter
// once at double size, using an independent seed so discovery order cannot matter.
const drawShelter = (() => {
  const cache = [],
    radius = 84;
  function bake(index) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 4 * radius;
    const c = tile.getContext('2d');
    c.setTransform(2, 0, 0, 2, 2 * radius, 2 * radius);
    let seed = 6199 + 127 * index;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const range = (a, b) => a + (b - a) * random();
    const tau = 2 * Math.PI;
    function gradient(g, colors) {
      colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
      return g;
    }
    const lin = (x, y, u, v, ...colors) => gradient(c.createLinearGradient(x, y, u, v), colors);
    const rad = (x, y, r, ...colors) => gradient(c.createRadialGradient(x, y, 0, x, y, r), colors);
    function paint(d, color, width) {
      const p = new Path2D(d);
      if (width) {
        c.lineWidth = width;
        c.strokeStyle = color;
        c.stroke(p);
      } else {
        c.fillStyle = color;
        c.fill(p);
      }
      return p;
    }
    function oval(x, y, w, h, color, angle = 0) {
      c.beginPath();
      c.ellipse(x, y, w, h, angle, 0, tau);
      c.fillStyle = color;
      c.fill();
    }
    function cast(d) {
      c.save();
      for (let j = 0; j < 9; j++) {
        c.translate(0.85, 1.25);
        paint(d, '#2815082b');
      }
      c.restore();
    }
    // Grains catch light on one edge. Increase the scale for flakes of clay.
    function chip(x, y, r, light, dark) {
      const h = r * range(0.5, 0.98),
        a = range(-1, 1);
      oval(x + r * 0.4, y + r * 0.66, r * 1.07, h * 1.1, '#21110874', a);
      oval(x, y, r, h, dark, a);
      oval(x - r * 0.17, y - h * 0.28, r * 0.83, h * 0.68, light, a);
    }
    function grit(path, count) {
      c.save();
      c.clip(path);
      for (let i = 0; i < count; i++) {
        const x = range(-61, 61),
          y = range(-54, 10),
          w = 0.2 + 0.99 * random() ** 6;
        oval(x, y, w, w * range(0.34, 0.98), random() < 0.5 ? '#2d140d4a' : '#fff3c64a', range(-1, 1));
      }
      c.restore();
    }
    function clay() {
      const face =
        'M-52 9 L-50 -8 -54 -13 -49 -16 -51 -21 -43 -35 -35 -36 -28 -46 -16 -43 -14 -40 -11 -43 12 -37 14 -32 19 -32 38 -25 37 -20 49 -12 51 -5 45 -3 46 2 32 3 Q11 -20 -29 1 L-37 0 -39 6Z';
      cast(face);
      // Arch of the broken rim over the entrance.
      paint(
        'M-52 9 L-49 16 -37 12 -31 8 Q7 -12 30 11 L44 8 46 2 23 -19 -33 -16Z',
        lin(-44, 0, 43, 0, '#a25230', '#57250d', '#25130c', '#753319', '#512211'),
      );
      paint(face, lin(1, -42, 7, 0, '#fab77a', '#e98a50', '#b95229', '#783016'));
      paint(
        'M-52 9 L-50 -8 -54 -13 -49 -16 -51 -21 -43 -35 -35 -36 -28 -46 -16 -43 -14 -40 -11 -43 12 -37 14 -32 19 -32 38 -25 18 -29 7 -31 -1 -36 -7 -34 -17 -37 -25 -35 -28 -31 -32 -32 -42 -21 -42 -15 -47 -11Z',
        lin(-27, -44, -22, -22, '#ffe2ad', '#fba96f', '#d77844'),
      );
      paint('M-49 4 Q-9 -24 33 -2 L39 -2 Q12 -30 -49 4', '#ffb57670');
      paint('M-30 -33 L-24 -31 -18 -22 -9 -20 -2 -11 -7 -19 -17 -23 -23 -32Z', '#622f2188');
      grit(new Path2D(face), 3100);
      for (let i = 0; i < 30; i++) {
        const x = (random() < 0.5 ? -1 : 1) * range(36, 61);
        chip(x, range(-21, 22), range(0.6, 3.9), '#eb985d', '#9a4621');
      }
    }
    function leaf() {
      const blade =
        'M-50 18 Q-54 -5 -39 -22 L-36 -21 -32 -31 -23 -34 -20 -40 -13 -38 -12 -42 Q13 -55 52 -40 L60 -42 Q45 -34 43 -25 L37 -24 39 -18 30 -13 31 -9 24 -6 Q3 -23 -21 -3 L-31 6Z';
      cast(blade);
      paint('M-48 14 Q-10 -39 24 -6 L31 2 Q2 -14 -26 7Z', lin(3, -22, 4, 4, '#d29334', '#67360e', '#251504'));
      const p = paint(blade, lin(-25, -41, 2, -4, '#fae492', '#cda745', '#967426', '#d8a235', '#91520e'));
      c.save();
      c.clip(p);
      for (let i = 0; i < 9; i++) {
        const t = i / 9,
          x = -57 + 66 * t + 43 * t * t,
          y = 29 - 122 * t + 53 * t * t;
        for (const side of [-1, 1]) {
          const tip = y + side * range(19, 34);
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(x + 6 + side * 8, y + side * 6 - 11 * (1 - t), x + 9 + side * range(8, 17), tip);
          c.strokeStyle = '#57340595';
          c.lineWidth = 1.28;
          c.stroke();
          c.translate(-0.55, -0.65);
          c.strokeStyle = '#fff4aa9e';
          c.lineWidth = 0.84;
          c.stroke();
          c.translate(0.55, 0.65);
        }
      }
      c.restore();
      paint(
        'M-57 29 Q-24 -32 52 -40 Q-25 -36 -60 28 Z',
        lin(-52, 20, 30, -39, '#5c3b11', '#eed379', '#ffe298'),
      );
      paint('M-56 30 Q-23 -31 52 -39', '#4f3008a5', 0.86);
      paint(
        'M-45 9 Q-8 -26 24 -6 L31 2 Q7 -16 -21 0Z',
        lin(10, -14, 11, -4, '#76400e', '#ffe7a1', '#a96520'),
      );
      grit(p, 1750);
    }
    function stone() {
      const stone =
        'M-46 6 Q-55 -1 -52 -17 L-47 -29 -33 -40 Q-21 -49 -4 -47 L17 -43 32 -35 Q52 -29 53 -10 L48 3 35 13 14 -1 Q-5 -12 -26 5Z';
      cast(stone);
      const p = paint(stone, rad(-25, -36, 77, '#e4dbc1', '#b1a993', '#777668', '#4f483e', '#332d28'));
      paint('M-52 -17 L-47 -29 -33 -40 Q-21 -49 -4 -47 L17 -43 27 -37 -10 -39 -31 -30Z', '#ffefd849');
      paint(
        'M-46 6 L-32 -8 -12 -10 16 -5 40 -16 46 -25 53 -10 48 3 35 13 14 -1 Q-5 -12 -26 5Z',
        lin(7, -18, 4, 5, '#33271624', '#211a12bd'),
      );
      paint('M-16 -44 L-7 -36 -14 -21 -26 -17 -28 -10 -24 -16 -13 -20 -5 -35 11 -26 -6 -37Z', '#352c21ab');
      grit(p, 3700);
      // Moss clusters vary from dense shadowed cushions to bright individual tips.
      for (const [x, y, w] of [
        [-39, -19, 15],
        [-28, -30, 11],
        [-43, -6, 9],
        [34, -15, 9],
        [29, -21, 6],
      ]) {
        oval(x + 2, y + 3, w, w * 0.8, '#211d0aa8');
        for (let i = 0; i < 130; i++) {
          const a = random() * tau,
            r = w * Math.sqrt(random());
          const u = x + Math.cos(a) * r,
            v = y + Math.sin(a) * r * 0.8;
          const lit = (u - x + v - y) / w < range(-1, 1);
          chip(u, v, range(0.46, 2.3), lit ? '#a5b74a' : '#647625', lit ? '#50661a' : '#373e11');
        }
      }
    }
    oval(2, 0, 73, 64, rad(2, 0, 65, '#382106ed', '#58311399', '#7d431600'));
    for (let i = 0; i < 630; i++) {
      const a = random() * tau,
        r = 15 + (random() + random()) * 27;
      const x = Math.cos(a) * r,
        y = Math.sin(a) * r * 0.74;
      const lit = random() > 0.35;
      chip(x, y, 0.38 + 2.7 * random() ** 4, lit ? '#d6a264' : '#926237', lit ? '#946236' : '#593417');
    }
    oval(0, 0, 31, 20, rad(0, 0, 25, '#110c07', '#241409', '#3e251100'));
    oval(0, 0, 16, 11, lin(1, -5, 0, 13, '#130c06', '#0b0805', '#39230f'), -0.13);
    [clay, leaf, stone][index]();
    // Match the softness of the photographed terrain when magnified. Scatter
    // small variations across the broad faces to break up the lighting ramps.
    const noise = document.createElement('canvas');
    noise.width = noise.height = tile.width;
    const n = noise.getContext('2d');
    const pixels = n.createImageData(tile.width, tile.height);
    const rgba = pixels.data;
    for (let i = 0; i < rgba.length; i += 4) {
      const light = random() + random() - 1;
      rgba[i] = rgba[i + 1] = rgba[i + 2] = light < 0 ? 0 : 255;
      rgba[i + 3] = Math.abs(light) * 42;
    }
    n.putImageData(pixels, 0, 0);
    c.resetTransform();
    c.globalCompositeOperation = 'source-atop';
    c.drawImage(noise, 0, 0);
    const soft = document.createElement('canvas');
    soft.width = soft.height = tile.width;
    const g = soft.getContext('2d');
    g.filter = 'blur(0.78px)';
    g.drawImage(tile, 0, 0);
    return soft;
  }
  return function drawShelter(ctx, x, y, index) {
    const tile = (cache[index] ??= bake(index));
    ctx.drawImage(tile, x - radius, y - radius, radius * 2, radius * 2);
  };
})();
