// The two fragments share the same food type, yield and click radius.
// Bake once. Keep all highlights and cast shadows out of the fog of war.
function prepareFoodTiles() {
  return Promise.all(FOOD_IMAGES.map(async (png) => {
    if (!png) return null;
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

function foodTile(tiles, p) {
  if (p.kind === 3) return tiles[2];
  if (p.kind === 1) return tiles[Number(p.x >= 1800)];
  return null;
}

function drawFoodTiles(g, view, cam, tiles) {
  for (const p of view.patches) {
    if (!p || !live(view, p)) continue;
    const tile = foodTile(tiles, p);
    if (!tile) continue;
    const spent = p.stock <= 0;
    const image = tile[Number(spent)][Number(cam.z < 0.65)];
    // The larva keeps the original 264-unit stamp with a clear south approach.
    // Center the opaque part of each smaller plum over its collection point.
    const larva = p.kind === 3;
    const width = larva ? 264 : 200;
    const [dx, dy] = larva ? [0, 0] : p.x < 1800 ? [13.24, -12.23] : [-6.7, -0.11];
    g.save();
    g.translate(p.x, p.y);
    if (spent) {
      g.globalAlpha *= 0.53;
      g.scale(0.77, 0.77);
    }
    g.drawImage(image, dx - width / 2, dy - width / 2, width, width);
    g.restore();
  }
}
