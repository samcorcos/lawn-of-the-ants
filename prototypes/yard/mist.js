// The mist is decorative. The simulation filters each seat before rendering.
// These layers are fixed to world coordinates, including while zooming.
const drawFog = (() => {
  const cols = 96,
    rows = 64;
  function layer(scale) {
    const surface = document.createElement('canvas');
    surface.width = cols * scale;
    surface.height = rows * scale;
    return surface.getContext('2d');
  }
  const mask = layer(1);
  const paint = layer(8);
  const cover = layer(8);
  const image = mask.createImageData(cols, rows);
  const memory = new Uint8Array(cols * rows).fill(255);
  let prepared = false;

  // Smoothly interpolated value noise. This seed has no link to game state.
  function grain() {
    let seed = 196829;
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const values = Float32Array.from({ length: 65536 }, random);
    const at = (x, y) => values[(x & 255) + ((y & 255) << 8)];
    const smooth = (u) => u * u * (3 - 2 * u);
    function noise(x, y) {
      const a = Math.floor(x),
        b = Math.floor(y);
      const u = smooth(x - a),
        v = smooth(y - b);
      return (
        (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) +
        (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v
      );
    }
    const { width, height } = paint.canvas;
    const sheet = paint.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (x + y * width) * 4;
        const level =
          noise(x / 89, y / 89) * 0.62 + noise(x / 36, y / 36) * 0.28 + noise(x / 14, y / 14) * 0.1;
        const contour = Math.max(0, 1 - Math.abs(Math.sin(22 * level)) * 6);
        const detail = (random() - 0.5) * 6 + noise(x / 4, y / 4) * 4 + contour * 4;
        sheet.data[i] = 8 + level * 15 + detail;
        sheet.data[i + 1] = 25 + level * 32 + detail;
        sheet.data[i + 2] = 24 + level * 23 + detail;
        sheet.data[i + 3] = 255;
      }
    }
    paint.putImageData(sheet, 0, 0);
    // A sparse survey grid makes distances easier to read in uncharted areas.
    paint.lineWidth = 0.8;
    paint.strokeStyle = '#c6f1bd38';
    paint.beginPath();
    for (let y = 32; y < height; y += 64) {
      for (let x = 32; x < width; x += 64) {
        paint.moveTo(x - 2, y);
        paint.lineTo(x + 2, y);
        paint.moveTo(x, y - 2);
        paint.lineTo(x, y + 2);
      }
    }
    paint.stroke();
    prepared = true;
  }
  function rebuild(s) {
    let changed = false;
    for (let i = 0; i < memory.length; i++) {
      if (memory[i] !== s[704 + i]) {
        memory[i] = s[704 + i];
        changed = true;
      }
    }
    if (!changed) return;
    // Smooth only the mask, never the underlying view or its markers.
    for (let i = 0; i < memory.length; i++) {
      const x = i % cols,
        y = Math.floor(i / cols);
      const l = x ? i - 1 : i,
        r = x < cols - 1 ? i + 1 : i;
      const up = y ? -cols : 0,
        down = y < rows - 1 ? cols : 0;
      const sum =
        memory[l + up] +
        memory[r + up] +
        memory[l + down] +
        memory[r + down] +
        2 * (memory[l] + memory[r] + memory[i + up] + memory[i + down]) +
        4 * memory[i];
      const v = sum / 16;
      image.data[4 * i + 3] = v < 1 ? 255 - 110 * v : 145 * (2 - v);
    }
    mask.putImageData(image, 0, 0);
    const { width, height } = cover.canvas;
    cover.globalCompositeOperation = 'source-over';
    cover.drawImage(paint.canvas, 0, 0);
    cover.globalCompositeOperation = 'destination-in';
    cover.drawImage(mask.canvas, 0, 0, width, height);
  }
  return function drawFog(ctx, s, t, cam) {
    if (!prepared) grain();
    rebuild(s);
    ctx.drawImage(cover.canvas, 0, 0, 3600, 2400);
  };
})();
