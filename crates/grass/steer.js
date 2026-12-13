// Grass has four visible food sites. Any command within 80 px of a site
// becomes a pickup, even if the site is empty. Reserve that for clicks/1–4.
// Emit the same integer waypoints the click handler records on the tape.
function grassStride(s, dx, dy) {
  if (s[109] >= 2 || !(dx || dy)) return [-1, -1];
  const x = s[104], y = s[105];
  const clipX = (v) => Math.min(1192, Math.max(8, v));
  const clipY = (v) => Math.min(792, Math.max(8, v));
  if (clipX(x + dx) === x) dx = 0;
  if (clipY(y + dy) === y) dy = 0;

  // Rust advances floor(160 * 256 / 30) / 256 pixels per tick. An integer
  // destination just ahead limits coasting after release to about one pixel.
  const step = dx && dy ? 4 : 5.83;
  const u = clipX(Math.round(x + dx * step)), v = clipY(Math.round(y + dy * step));
  function patch(a, b) {
    for (let r = 40; r < 104; r += 16) {
      if ((a - s[r]) ** 2 + (b - s[r + 1]) ** 2 <= 80 ** 2) return r;
    }
    return -1;
  }
  const site = patch(u, v);
  if (site < 0) return [u, v];

  // Slide along the rim, favoring the requested heading. On a head-on
  // approach deterministic iteration order chooses a side and stays on it.
  let best = null, score = -Infinity;
  const ix = Math.round(x), iy = Math.round(y);
  for (let a = ix - 6; a <= ix + 6; ++a) {
    for (let b = iy - 6; b <= iy + 6; ++b) {
      const length = Math.hypot(a - x, b - y);
      if (length < 5 || length > 6.3 || a !== clipX(a) || b !== clipY(b) || patch(a, b) >= 0) continue;
      const forward = ((a - x) * dx + (b - y) * dy) / length;
      if (forward > score) {
        best = [a, b];
        score = forward;
      }
    }
  }
  if (best) return best;

  // Interrupting an existing click can leave the scout inside a pickup
  // circle. The closest legal stop lies back at the rim. The four Grass
  // circles are disjoint and clear of the world bounds.
  const cx = s[site], cy = s[site + 1];
  const angle = Math.atan2(v - cy, u - cx);
  return [Math.round(cx + 81 * Math.cos(angle)), Math.round(cy + 81 * Math.sin(angle))];
}

if (typeof module !== 'undefined') module.exports = { grassStride };
