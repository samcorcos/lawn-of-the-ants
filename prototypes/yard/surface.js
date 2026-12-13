// The legacy Yard snapshot includes nursing ants at the nest. Remove them
// from the player's owned display copy only. Leave the engine, opponent and
// recorded inputs alone. The skirmish engine already omits underground ants.
function surfaceView(s) {
  let hidden = false;
  for (let a = 424; a < 552; a += 8) {
    if (!s[a + 6] || s[a + 5] !== 3) continue;
    hidden = true;
    s[33]--;
    // Nurses enter from rest at whole pixels. Subtract their exact pressure
    // instead of recounting moving ants from rounded display coordinates.
    for (let r = 40; r < 296; r += 16) {
      if (s[r + 4] && s[r + 13] && (s[a] - s[r]) ** 2 + (s[a + 1] - s[r + 1]) ** 2 <= 150 ** 2)
        s[r + 13]--;
    }
    s.fill(0, a, a + 8);
  }
  if (!hidden) return s;

  // Slot zero is reserved for the rival scout even when it is out of sight.
  // Leave no gaps or stale trailing records that disclose hidden workers.
  let next = 432;
  for (let a = 432; a < 552; a += 8) {
    if (!s[a + 6]) continue;
    if (next !== a) s.copyWithin(next, a, a + 8);
    next += 8;
  }
  s.fill(0, next, 552);
  return s;
}

// A rival near a remembered patch can still be visible. Only draw attention
// to the patch itself when we can confirm stock and have travelers there.
function liveContest(s, r) {
  if (!s[r + 4] || !s[r + 11] || !s[r + 2] || !s[r + 6] || !s[r + 13]) return false;
  const x = s[r], y = s[r + 1];
  return x >= 0 && x < 3600 && y >= 0 && y < 2400 &&
    s[704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5)] === 2;
}

if (typeof module !== 'undefined') module.exports = { surfaceView, liveContest };
