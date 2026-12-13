// The two fragments share the same food type, yield and click radius.
// Bake once. Keep all highlights and cast shadows out of the fog of war.
function preparePlums() {
  return Promise.all(['PLUM_SKIN', 'PLUM_WEDGE'].map(async (png) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + png;
    await image.decode();
    return [false, true].map((spent) => {
      const tile = document.createElement('canvas');
      tile.width = tile.height = image.width;
      const g = tile.getContext('2d');
      g.shadowColor = 'rgba(51,24,9,0.62)';
      g.shadowOffsetX = -10;
      g.shadowOffsetY = 13;
      g.shadowBlur = 11;
      if (spent) g.filter = 'grayscale(86%) sepia(55%) brightness(70%)';
      g.drawImage(image, 0, 0);
      const far = document.createElement('canvas');
      far.width = far.height = 198;
      const d = far.getContext('2d');
      d.imageSmoothingQuality = 'high';
      d.drawImage(tile, 0, 0, far.width, far.height);
      return [tile, far];
    });
  }));
}

function drawPlums(g, view, cam, tiles) {
  for (const p of view.patches) {
    if (!p || p.kind !== 1 || !live(view, p)) continue;
    const spent = p.stock <= 0;
    const image = tiles[Number(p.x >= 1800)][Number(spent)][Number(cam.z < 0.65)];
    // Orient the heavier side away from the shelter. Fit the 65 px food radius.
    const width = spent ? 154 : 200;
    // Center the opaque mass, so carriers stop on the fragment itself.
    const [dx, dy] = p.x < 1800 ? [13.24, -12.23] : [-6.7, -0.11];
    g.save();
    if (spent) g.globalAlpha *= 0.53;
    g.translate(p.x, p.y);
    g.scale(width / 200, width / 200);
    g.drawImage(image, dx - 100, dy - 100, 200, 200);
    g.restore();
  }
}
