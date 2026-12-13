// Held WASD only. The caller still sends clicks and waiting ticks as before.
// Read only the scout and observed patches from this seat's Yard snapshot.
function scoutStride(s, dx, dy) {
  if (s[301] >= 2 || (!dx && !dy)) return [-1, -1];
  const x = s[296], y = s[297];
  const clipX = (u) => Math.min(3592, Math.max(8, u));
  const clipY = (v) => Math.min(2392, Math.max(8, v));
  if (clipX(x + dx) === x) dx = 0;
  if (clipY(y + dy) === y) dy = 0;

  // Rust moves floor(160 * 128 / 30) / 128 = 5.328125 pixels per tick.
  // Aim just beyond that, so releasing a key leaves about a pixel of travel.
  const step = dx && dy ? 4 : 6;
  const tx = clipX(x + dx * step), ty = clipY(y + dy * step);

  // Rust rounds distance down in fixed point. Keep a pixel of clearance:
  // even (72, 1) can snap. Empty and remembered sites still attract orders.
  function patch(u, v) {
    for (let r = 40; r < 296; r += 16) {
      if (s[r + 4] && (u - s[r]) ** 2 + (v - s[r + 1]) ** 2 < 73 ** 2) return r;
    }
    return -1;
  }
  const obstacle = patch(tx, ty);
  if (obstacle < 0) return [tx, ty];

  // Slide around the snap circle. Keep roughly one tick of stride, favour
  // forward progress and break equal-angle ties away from the patch centre.
  const cx = s[obstacle], cy = s[obstacle + 1];
  let best = null, score = -Infinity, clearance = -1;
  for (let a = -6; a <= 6; ++a) {
    for (let b = -6; b <= 6; ++b) {
      const d2 = a * a + b * b;
      if (d2 < 29 || d2 > 37) continue;
      const u = x + a, v = y + b;
      if (u !== clipX(u) || v !== clipY(v) || patch(u, v) >= 0) continue;
      const forward = (a * dx + b * dy) / Math.sqrt(d2);
      const gap = (u - cx) ** 2 + (v - cy) ** 2;
      if (forward > score || (forward === score && gap > clearance)) {
        best = [u, v];
        score = forward;
        clearance = gap;
      }
    }
  }
  if (best) return best;

  // Interrupting a click can leave the scout deep inside the circle, where
  // there is no legal nearby stop. Project the intended step onto the nearest
  // safe rim. Generated patches are separated and clear of the yard edges.
  let a = tx - cx, b = ty - cy;
  if (!a && !b) { a = dx; b = dy; }
  const scale = 74 / Math.hypot(a, b);
  const u = clipX(cx + Math.round(a * scale)), v = clipY(cy + Math.round(b * scale));
  return patch(u, v) < 0 ? [u, v] : [-1, -1];
}

if (typeof module !== 'undefined') module.exports = { scoutStride };
