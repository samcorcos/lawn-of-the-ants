// Sun from upper right. Obstacles are fixed for a match. Only cache art,
// independent of what the scout knows about the rest of the field.
const drawLand = (() => {
  const tiles = [];
  const tau = Math.PI * 2;
  const unit = (x) => Math.max(0, Math.min(1, x));
  const mix = (a, b, t) => a + (b - a) * t;
  function bake(r, index) {
    let seed = 3117 + index * 571;
    const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const range = (a, b) => mix(a, b, rand());
    const pot = index === 0,
      density = pot ? 1.5 : 1.65;
    const size = Math.ceil(r * 1.52),
      tile = document.createElement('canvas');
    tile.width = tile.height = Math.ceil(size * 2 * density);
    const g = tile.getContext('2d');
    g.setTransform(density, 0, 0, density, tile.width / 2, tile.height / 2);
    function spot(x, y, w, h, color, a = 0) {
      g.beginPath();
      g.ellipse(x, y, w, h, a, 0, tau);
      g.fillStyle = color;
      g.fill();
    }
    function stops(gradient, ...colors) {
      colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c));
      return gradient;
    }
    function shade(x, y, radius, alpha) {
      const glow = g.createRadialGradient(x, y, radius * 0.82, x, y, radius);
      glow.addColorStop(0, 'rgba(26,13,7,' + alpha + ')');
      glow.addColorStop(1, '#1a0d0700');
      spot(x, y, radius, radius, glow);
    }
    shade(-r * 0.21, r * 0.23, r * 1.09, 0.46);
    shade(-r * 0.06, r * 0.08, r * 1.08, 0.5);
    shade(0, 0, r * 1.15, 0.23);

    // A small height field, shaded once. Use the same grit for roughness,
    // surface relief and pigment so highlights follow individual grains.
    const grid = Float32Array.from({ length: 65536 }, () => rand() - 0.5);
    function noise(x, y) {
      const i = Math.floor(x),
        j = Math.floor(y),
        u = x - i,
        v = y - j;
      const a = (j << 8) & 65280,
        b = (a + 256) & 65280,
        l = i & 255,
        h = (i + 1) & 255;
      const tx = u * u * (3 - 2 * u);
      return mix(mix(grid[a + l], grid[a + h], tx), mix(grid[b + l], grid[b + h], tx), v * v * (3 - 2 * v));
    }
    const n = 2 * Math.ceil((r + 2) * density),
      half = n / 2;
    const image = g.createImageData(n, n),
      data = image.data;
    const height = new Float32Array(n * n);
    const sand = range(-19, 12),
      cool = range(-12, 10);
    const vein = range(-0.91, 1.12),
      lineOffset = range(-0.72, 0.72);
    const planes = Array.from({ length: 9 }, (_, i) => {
      const angle = (tau * (i + range(-0.31, 0.31))) / 9;
      return [Math.cos(angle), Math.sin(angle), range(0.835, 1.01)];
    });
    // A missing fragment and a smaller nick on opposite sides of the roll.
    function nick(x, y, u, v, d) {
      const dx = x - u * r,
        dy = y - v * r;
      return Math.max(0, 1 - (Math.abs(dx + 0.32 * dy) + Math.abs(dy - 0.13 * dx)) / d);
    }
    for (let j = 1; j < n - 1; j++) {
      const y = (j - half) / density;
      for (let i = 1; i < n - 1; i++) {
        const x = (i - half) / density;
        const k = j * n + i,
          p = 4 * k;
        const d = Math.sqrt(x * x + y * y);
        if (d >= r) continue;
        const slab = noise(x / 45, y / 45),
          mottled = noise(x / 12, y / 12),
          rough = noise(x / 3, y / 3);
        const speckle = rand() - 0.5;
        const grain = rough + speckle * 0.58;
        let h, color;
        if (pot) {
          const dist = d + 0.96 * rough + 1.3 * mottled;
          const wall = dist - r * 0.747;
          if (wall < 0) {
            // The lip casts a displaced shadow over the sunken soil.
            const light = unit((r * 0.715 - Math.hypot(x + 29, y - 34) + 5 * mottled) / 15);
            const depth = unit(-wall / 19);
            color = (48 + slab * 29 + mottled * 30 + grain * 55) * (0.4 + light * 0.6) * (0.6 + depth * 0.4);
            h = 7 * slab + 6 * mottled + 3 * grain;
            data[p] = color;
            data[p + 1] = color * 0.78;
            data[p + 2] = color * 0.59;
          } else {
            const lip = unit((dist - r * 0.82) / (0.18 * r));
            const crown = Math.sqrt(Math.max(0, 1 - (lip * 2 - 1) ** 2));
            const bevel = unit(wall / 22);
            const scar =
              nick(x, y, -0.71, -0.72, 34) + nick(x, y, 0.93, 0.36, 24) + nick(x, y, 0.28, -0.75, 22);
            const chipped = unit((scar - 0.14) * 3.7 + grain * 0.43 + mottled * 0.54);
            const line = Math.sin(dist * 1.52 + slab * 1.5);
            h =
              9 +
              37 * bevel +
              17 * crown -
              0.89 * Math.sin(wall * 0.56) * bevel +
              line * 0.15 +
              grain * (0.47 + 1.4 * chipped) +
              (1.1 * slab + 0.86 * mottled) -
              chipped * 15;
            const salt = Math.max(0, slab + 0.67 * mottled + 0.28 * grain - 0.31);
            color = 150 + slab * 21 + mottled * 15 + grain * 36 + line * 2 + lip * 27 + chipped * 34;
            const ao = 0.39 + 0.61 * unit(wall / 25);
            data[p] = ao * (color + salt * 28);
            data[p + 1] = ao * (color * 0.535 + salt * 79 + chipped * 11);
            data[p + 2] = ao * (color * 0.36 + salt * 96 + chipped * 9);
          }
        } else {
          let cut = 0;
          for (let j = 0; j < planes.length; j++) {
            const face = planes[j];
            cut = Math.max(cut, (face[0] * x + face[1] * y) / face[2]);
          }
          const a = (d * 0.6 + cut * 0.4) / r + 0.044 * slab + 0.043 * mottled + 0.012 * rough;
          if (a > 1) continue;
          const rise = Math.sqrt(1 - a * a);
          const quartz = unit(0.55 - 9 * Math.abs((vein * x + y) / r + slab * 0.17 - lineOffset));
          const fold = noise((x - 0.42 * y) / 19, (y + 0.42 * x) / 63);
          h =
            r * (0.61 * rise + 0.135 * slab + 0.058 * fold + 0.022 * mottled) + 0.87 * rough + 0.21 * speckle;
          const moss = unit(7 * (fold + 0.75 * slab + 0.44 * mottled + 0.28 * rough - 0.5));
          color = 107 + sand + 40 * slab + 31 * mottled + 44 * grain + quartz * 71 + 35 * rise + fold * 25;
          color = mix(color, 99 + 97 * grain, moss);
          data[p] = color;
          data[p + 1] = color * 0.91 + cool * 0.42 + 13 * moss;
          data[p + 2] = color * 0.79 + cool - 27 * moss;
        }
        height[k] = h;
        data[p + 3] = 255;
      }
    }
    for (let k = n; k < n * (n - 1); k++) {
      const p = k * 4;
      if (!data[p + 3]) continue;
      const dx = (height[k - 1] - height[k + 1]) * 0.5 * density,
        dy = (height[k - n] - height[k + n]) * 0.5 * density;
      const sun = Math.max(0, (0.73 + 0.45 * dx - 0.52 * dy) / Math.sqrt(1 + dx * dx + dy * dy));
      const light = 0.51 + 0.78 * sun;
      data[p] *= light;
      data[p + 1] *= light;
      data[p + 2] *= 0.07 + 0.93 * light;
    }
    const surface = document.createElement('canvas');
    surface.width = surface.height = n;
    surface.getContext('2d').putImageData(image, 0, 0);
    g.drawImage(surface, -half / density, -half / density, n / density, n / density);

    function pebble(x, y, w, fresh) {
      const a = rand() * tau;
      spot(x - w * 0.19, y + w * 0.31, w * 1.06, w * 0.76, '#23140780', a);
      const color = stops(
        g.createRadialGradient(x + w * 0.28, y - w * 0.42, 0, x, y, w * 1.16),
        ...(fresh ? ['#dfc6a1', '#ae9577', '#63503e'] : ['#76604c', '#453428', '#201912']),
      );
      g.beginPath();
      const sy = range(0.52, 0.96);
      for (let i = 0; i < 9; i++) {
        const b = (i * tau) / 9,
          len = w * range(0.6, 1.16);
        g.lineTo(x + len * Math.cos(b), y + sy * len * Math.sin(b));
      }
      g.closePath();
      g.fillStyle = color;
      g.fill();
    }
    const count = pot ? 1450 : Math.round(r * 0.54);
    for (let i = 0; i < count; i++) {
      const a = rand() * tau,
        d = r * (pot ? 0.705 * Math.sqrt(rand()) : range(0.94, 1.12));
      const x = d * Math.cos(a),
        y = d * Math.sin(a);
      pebble(
        x,
        y,
        range(0.58, 1.65) + rand() ** 6 * (pot ? 7 : 2.9),
        pot ? rand() < 0.09 && Math.hypot(x + 28, y - 34) < 210 : rand() < 0.77,
      );
    }
    if (pot) {
      function leaf(x, y, a, len) {
        const w = len * range(0.17, 0.28);
        g.save();
        g.translate(x, y);
        g.rotate(a);
        const p = new Path2D();
        p.moveTo(0, 0);
        p.bezierCurveTo(len * 0.28, -0.3 * w, len * 0.45, -2 * w, len, 0);
        p.bezierCurveTo(0.6 * len, 1.35 * w, len * 0.42, w, 0, 0);
        g.save();
        g.translate(4 * (Math.sin(a) - Math.cos(a)), 4 * (Math.sin(a) + Math.cos(a)));
        g.fillStyle = '#1314049c';
        g.fill(p);
        g.restore();
        g.fillStyle = stops(
          g.createLinearGradient(0, -w, 0, w),
          '#435522',
          '#8e9f3c',
          '#abc15c',
          '#607322',
          '#303e11',
        );
        g.fill(p);
        g.clip(p);
        g.fillStyle = stops(g.createLinearGradient(0, 0, len, 0), '#0e200cc9', '#12320851', '#e8d76126');
        g.fillRect(0, -w, len, w * 2);
        for (let i = 0; i < 200; i++) {
          spot(
            range(0, len),
            range(-w, w),
            range(0.35, 1.25),
            0.52,
            rand() < 0.6 ? '#293a1335' : '#ffe97440',
          );
        }
        g.strokeStyle = '#e7ea8950';
        g.lineWidth = 0.69;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(len, 0);
        for (let i = 1; i < 9; i++) {
          for (const side of [-1, 1]) {
            const u = len * i * 0.1;
            g.moveTo(u, 0);
            g.quadraticCurveTo(u + 0.16 * len, w * side * 0.22, u + 0.22 * len, w * side);
          }
        }
        g.stroke();
        g.restore();
      }
      for (const [x, y, w] of [
        [-92, -43, 95],
        [72, 93, 74],
        [107, -74, 84],
        [-30, 37, 109],
        [8, -143, 56],
      ]) {
        shade(x - w * 0.15, y + w * 0.16, w * 0.95, 0.39);
        const a = rand() * tau;
        for (let i = 0; i < 12; i++)
          leaf(x, y, a + 2.4 * i + range(-0.16, 0.16), w * range(0.78, 1.17) * (1 - i * 0.061));
      }
    }
    return { tile, size };
  }
  return function drawLand(g, s, cam, t) {
    drawTerrain(g, s, t, cam);
    for (let i = 0; i < s.rocks.length; i++) {
      const { x, y, r } = s.rocks[i],
        pad = r * 1.53;
      // Bake offscreen obstacles on the first draw too, avoiding a pause in mid-scout.
      if (tiles[i]?.r !== r) tiles[i] = { r, ...bake(r, i) };
      if (x + pad < cam.x || y + pad < cam.y || x - pad > cam.x + cam.w || y - pad > cam.y + cam.h) continue;
      const { tile, size } = tiles[i];
      g.drawImage(tile, x - size, y - size, 2 * size, 2 * size);
    }
  };
})();
