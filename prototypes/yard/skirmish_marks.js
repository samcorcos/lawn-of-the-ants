// Clean view replaces the flag after fog. Only the scout's own current
// order crosses that layer, including a click into uncharted ground.
function drawDestination(g, s, cam) {
  const x = s[18],
    y = s[19];
  if (!(x >= 0 && x <= 3600 && y >= 0 && y <= 2400)) return;

  // Leave the existing scout ring, antennae and cargo unobstructed on
  // approach. Held WASD places its goal only one stride ahead.
  const scale = 1 / cam.z;
  const gap = Math.hypot(x - s[296], y - s[297]) - 32 * Math.max(1, 0.78 * scale);
  if (gap <= 12 * scale) return;

  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.globalAlpha *= Math.min(1, (gap / scale - 12) / 18);
  g.beginPath();
  g.arc(0, 0, 10, 0, 2 * Math.PI);
  g.lineWidth = 4.5;
  g.strokeStyle = '#102727cc';
  g.stroke();
  g.lineWidth = 2.25;
  g.strokeStyle = '#fffbe0';
  g.stroke();
  g.restore();
}
