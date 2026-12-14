// Static art only. No locations, stock or counts are retained between views.
const drawResources = (() => {
  const mounds = [], food = [], radii = [96, 96, 109, 126];
  const clamp = a => Math.max(0, Math.min(1, a));
  function ease(a) { a = clamp(a); return a * a * (3 - 2 * a); }
  function surface(size) {
    return Object.assign(document.createElement('canvas'), { width: size, height: size });
  }

  // Prefilter the granular texture at map scale to avoid sparkle on pans.
  function atlas(tile) {
    const far = surface(tile.width / 3), g = far.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(tile, 0, 0, far.width, far.height);
    return [tile, far];
  }

  // Bake a miniature heightfield once per soil. The spoil is highest at the
  // crown. A lower, worn saddle opens toward the central feeding grounds.
  function mound(side) {
    const n = 576, half = n / 2, size = n * n;
    const tile = surface(n), ctx = tile.getContext('2d');
    const rgba = ctx.createImageData(n, n);
    const h = new Float32Array(size), pigment = new Float32Array(size);
    const alpha = new Float32Array(size);
    let seed = side ? 1039 : 7247;
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const noise = Float32Array.from({ length: 65536 }, () => rand() - 0.5);
    function field(x, y) {
      const i = Math.floor(x), j = Math.floor(y);
      const u = ease(x - i), v = ease(y - j), p = i + j * 256;
      return (noise[p] * (1 - u) + noise[p + 1] * u) * (1 - v) +
        (noise[p + 256] * (1 - u) + noise[p + 257] * u) * v;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i - half, y = j - half, p = j * n + i;
      const r = Math.sqrt(x * x + y * y);
      if (r >= half - 2) continue;
      const lumps = field(i / 43, j / 43), grain = field(i / 7, j / 7);
      const d = r + 24 * lumps + 4 * grain;
      const road = ease(((side ? -x : x) / (r + 1) - .69) * 3.1);
      const crest = 101 + 45 * field(i / 72, j / 72);
      const slope = ease((d - 45) / (crest - 45));
      const fall = ease((d - crest) / 121);
      // Leave a walkable landing across the delivery point. The dark
      // tunnel is recessed against the far bank, behind a waiting ant.
      const u = x * .84 + (side ? -6 : 6), v = (y + 39) * 1.24;
      const mouth = Math.sqrt(u * u + v * v) + 7 * field(i / 17, j / 17) + grain * 3;
      const lip = ease((mouth - 28) / 11);
      const rough = (.12 + .88 * slope) * (1 - road * .84);
      h[p] = ((30 + slope * (46 - road * 34)) +
        rough * (19 * lumps + 4.8 * grain + 10 * field(i / 16, j / 16))) * (1 - fall) * lip;
      pigment[p] = (.085 + .915 * ease((mouth - 28) / 11)) *
        (1 + .27 * grain + .22 * lumps + .24 * (rand() - .5));
      alpha[p] = 1 - ease((d - 145) / 83);
    }

    // Clods and sand grains share a depth buffer with the loose earth.
    for (let k = 0; k < 9600; k++) {
      const a = rand() * Math.PI * 2, r = 46 + (rand() + rand()) * 95;
      const x = Math.round(half + Math.cos(a) * r), y = Math.round(half + Math.sin(a) * r);
      if ((side ? -1 : 1) * Math.cos(a) > .77 && rand() < .88) continue;
      if (y < half && r < 82 && Math.abs(x - half) < 46) continue;
      const width = 1 + 6 * rand() ** 4, depth = width * (.53 + .57 * rand());
      const z = h[y * n + x] - width * .14, tint = .63 + .67 * rand();
      const extent = Math.ceil(Math.max(width, depth));
      for (let j = -extent; j <= extent; j++) for (let i = -extent; i <= extent; i++) {
        const q = 1 - (i / width) ** 2 - (j / depth) ** 2;
        if (q < 0) continue;
        const p = (j + y) * n + x + i;
        const top = z + width * (.77 + .15 * rand()) * Math.sqrt(q);
        if (top <= h[p]) continue;
        h[p] = top;
        alpha[p] = 1;
        pigment[p] = tint;
      }
    }
    // Scan from the upper right along the sun rays. Height remaining
    // above a surface determines the cast shadow and its penumbra.
    const ray = new Float32Array(size);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const p = j * n + i;
      const above = ray[p - n + 1] - 1.48;
      ray[p] = Math.max(h[p], above);
      const shade = ease((above - h[p]) / 4);
      if (!alpha[p] && !shade) continue;
      const dx = (h[p + 1] - h[p - 1]) * .5;
      const dy = (h[p + n] - h[p - n]) * .5;
      const diffuse = clamp((1.16 - dx + dy) * .55 / Math.sqrt(1 + dx * dx + dy * dy));
      const light = (.42 + diffuse * .85 * (1 - shade)) * pigment[p];
      const a = alpha[p], b = shade * (1 - a) * .53, k = 1 / (a + b);
      const out = rgba.data;
      out[p*4] = (a * light * (side ? 203 : 199) + b * 41) * k;
      out[p*4+1] = (a * light * (side ? 122 : 161) + b * 27) * k;
      out[p*4+2] = (a * light * (side ? 74 : 115) + b * 21) * k;
      out[p*4+3] = 255 * (a + b);
    }
    ctx.putImageData(rgba, 0, 0);
    return atlas(tile);
  }

  // Reuse the yard's clover, plum, fly and larva without its nest overlays.
  // Stamp one item at the tile center. Mirror the light toward the east.
  function source(kind, empty) {
    const tile = surface(528), g = tile.getContext('2d');
    const row = new Float32Array(296);
    row[27] = row[28] = row[31] = -1000;
    row[40] = row[41] = 132;
    row[42] = empty ? 0 : 1;
    row[44] = row[51] = 1;
    row[50] = kind;
    g.setTransform(-2, 0, 0, 2, tile.width, 0);
    drawObjects(g, row, 0, { x: 0, y: 0, w: 264, h: 264, z: 2 }, -1);
    if (!empty) {
      g.resetTransform();
      g.globalCompositeOperation = 'source-atop';
      g.drawImage(mottle ??= pigment(), 0, 0);
    }
    return atlas(tile);
  }

  // One pigment texture for the food art. Avoid reading back the rendered
  // leaves, wings and pulp from the GPU when revealing new resource types.
  let mottle;
  function pigment() {
    const tile = surface(528), g = tile.getContext('2d');
    const image = g.createImageData(528, 528), data = image.data;
    let seed = 5031;
    const rand = () => (seed = Math.imul(16807, seed) >>> 0) / 4294967296 - .5;
    for (let y = 0; y < 528; y++) for (let x = 0; x < 528; x++) {
      const p = (y * 528 + x) * 4;
      const amount = .14 + .00067 * (y - x) + rand() * .28;
      data[p] = amount > 0 ? 52 : 255;
      data[p + 1] = amount > 0 ? 34 : 240;
      data[p + 2] = amount > 0 ? 15 : 200;
      data[p + 3] = Math.abs(amount) * 255;
    }
    g.putImageData(image, 0, 0);
    return tile;
  }

  return function drawResources(g, s, cam, t) {
    // Precompute both palettes before the first frame. First contact with
    // the rival nest must not hitch while generating its height field.
    if (!mounds.length) mounds.push(mound(0), mound(1));
    const far = cam.z < .75 ? 1 : 0;
    const visible = (p, r) => p && p.x + r > cam.x && p.y + r > cam.y &&
      p.x - r < cam.x + cam.w && p.y - r < cam.y + cam.h;
    for (let i = 0; i < s.nests.length; i++) {
      const nest = s.nests[i];
      if (!visible(nest, 210)) continue;
      const growth = nest.hp < 0 ? 0 : clamp((nest.count - 8) / 20);
      const radius = 145 + 50 * growth;
      g.drawImage(mounds[i][far], nest.x - radius, nest.y - radius, 2 * radius, 2 * radius);
    }
    // The first three hatches expand the mound. Later births after a win
    // do not keep enlarging the image beyond the nursery's sight radius.
    const nursery = (d, side) => {
      if (!d) return;
      const r = 98 + 9 * Math.min(3, d.born);
      if (!visible(d, r)) return;
      g.save();
      if (side && d.seen !== s.tick) g.globalAlpha *= .58;
      g.drawImage(mounds[side][far], d.x - r, d.y - r, 2 * r, 2 * r);
      g.restore();
    };
    if (s.outpost?.landed) nursery(s.outpost, 0);
    nursery(s.rivalSite, 1); // Only the last sighting, never the game state.
    for (const p of s.food) {
      if (!visible(p, 140)) continue;
      const spent = p.stock <= 0, key = 2 * p.kind + Number(spent);
      const r = radii[p.kind];
      const remembered = p.last !== s.tick;
      g.save();
      if (remembered) g.globalAlpha *= .52;
      g.drawImage((food[key] ??= source(p.kind, spent))[far], p.x - r, p.y - r, r * 2, r * 2);
      g.restore();
    }
  };
})();

// Screen-space report above the fog. A scout must revisit the nursery to
// refresh the count. Point the label away from the nearby food source.
function drawRivalNursery(g, s, cam, tag) {
  const d = s.rivalSite;
  if (!d || d.x < cam.x - 125 || d.y < cam.y - 125 ||
      d.x > cam.x + cam.w + 125 || d.y > cam.y + cam.h + 125) return;
  const live = d.seen === s.tick;
  const north = d.y < 1200;
  const gap = Math.max(24, 66 * cam.z);
  const q = screen(d.x, d.y);
  const bottom = q.y + (north ? gap + 28 : -gap - (live ? 0 : 16));
  g.save();
  const label = s.outpost.secured ? 'Red nursery' : 'Red nursery · ' + d.born + '/3';
  tag(d, (q.y - bottom) / cam.z, label, live ? scarlet : '#f1c0ac');
  const w = g.measureText(label).width + 20;
  if (!live) {
    g.font = '500 12px system-ui';
    g.fillStyle = '#0c1a16e6';
    g.beginPath();
    g.roundRect(q.x - w / 2, bottom - 7, w, 23, 6);
    g.fill();
    g.fillStyle = '#f5e8d7';
    g.fillText('Seen ' + clock(s.tick - d.seen) + ' ago', q.x, bottom + 10);
  }
  if (!s.outpost.secured) {
    const unit = (w - 20) / 3;
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i < d.born ? (live ? scarlet : '#f1c0ac') : '#5d5f53';
      g.fillRect(q.x - w / 2 + 12 + i * unit, bottom - 5, unit - 4, 2);
    }
  }
  g.restore();
}
