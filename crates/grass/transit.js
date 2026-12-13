// The simulation exchanges workers with the nest instantly. Keep that economy
// intact, and bridge just the visible step between the entrance and rest ring.
// Feed this view to the field, camera and hit tests only, never to the rules.
class WorkerTransit {
  reset() {
    this.tick = this.raw = this.shown = null;
  }
  frame(s) {
    const tick = Math.round(30 * s[0]);
    const dt = tick - this.tick;
    const raw = this.raw, prev = this.shown;
    if (raw && dt === 0 && raw.every((v, i) => v === s[i])) return prev;
    let visible = s;
    // Never blend missions, rewinds, fast-forward, an unseen hatch or a
    // trip underground. Allow two ticks between repaints at double speed.
    if (raw && dt >= 1 && dt <= 2 && s[20] === raw[20] && s[21] === raw[21] && s[22] === raw[22]) {
      for (const base of [0, 360]) {
        const count = Math.min(s[base + 9], raw[base + 9]);
        for (let id = 0; id < count; id++) {
          const a = base + 104 + 8 * id;
          const state = s[a + 5], was = raw[a + 5];
          if (state === 3 || was === 3) continue;
          // The player's scout always steers immediately. Its only transition
          // is the automatic about-face after picking up a load.
          if (!id && state === 1) continue;
          const leaving = (was === 0 || was === 2) && state === 1;
          const resting = was === 2 && state === 0;
          const pickup = was === 1 && state === 2;
          const settling = prev[a] !== raw[a] || prev[a + 1] !== raw[a + 1];
          if (!leaving && !resting && !pickup && !settling && prev[a + 2] === raw[a + 2]) continue;

          let x = s[a], y = s[a + 1], angle = s[a + 2], walking = false;
          if (id && (leaving || resting || settling)) {
            // Follow the shortest path without overshoot, including an
            // immediate redispatch before the worker reaches its rest spot.
            const dx = x - prev[a], dy = y - prev[a + 1];
            const d = Math.hypot(dx, dy), stride = 5.4 * dt;
            if (d > stride) {
              angle = Math.atan2(dy, dx);
              // Pivot in place while the next stride would point backwards.
              const step = Math.cos(angle - prev[a + 2]) < 0 ? 0 : stride;
              x = prev[a] + dx * step / d;
              y = prev[a + 1] + dy * step / d;
            }
            walking = state === 0 && d > 0;
          }
          // On pickup the simulation still faces the patch for one tick.
          // Begin the shortest turn there. No extra sway or wall-clock motion.
          if (pickup) angle = Math.atan2(s[base + 28] - y, s[base + 27] - x);
          const start = prev[a + 2], delta = angle - start;
          const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
          const limit = (Math.PI / 4) * dt;
          if (Math.abs(turn) > limit) {
            const next = start + Math.sign(turn) * limit;
            angle = Math.atan2(Math.sin(next), Math.cos(next));
          }
          if (!walking && x === s[a] && y === s[a + 1] && angle === s[a + 2]) continue;
          if (visible === s) visible = s.slice();
          visible[a] = x;
          visible[a + 1] = y;
          visible[a + 2] = angle;
          if (walking) (visible.walking ??= new Uint8Array(s.length))[a] = 1;
        }
      }
    }
    this.tick = tick;
    this.raw = s.slice();
    this.shown = visible === s ? this.raw : visible;
    return visible;
  }
}
