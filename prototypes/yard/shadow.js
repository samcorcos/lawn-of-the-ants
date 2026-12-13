// The caller applies each order to the normal scout input
// and resets on manual movement. No waypoint survives a lost sighting.
class CarrierWatch {
  constructor() {
    this.reset();
  }

  get x() { return this.target?.x; }
  get y() { return this.target?.y; }

  reset() {
    this.active = false;
    this.reason = '';
    this.target = null;
    this.previous = [];
    this.nest = false;
    this.seat = this.tick = null;
  }

  stop(reason) {
    this.reset();
    this.reason = reason;
    return false;
  }

  live(s, x, y) {
    return x >= 0 && x < 3600 && y >= 0 && y < 2400 &&
      s[704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5)] === 2;
  }

  carriers(s) {
    const visible = [];
    for (let a = 424; a < 552; a += 8) {
      if (s[a + 6] !== 1 || !this.live(s, s[a], s[a + 1])) continue;
      if (s[a + 5] !== 2 || !(s[a + 3] > 0)) continue;
      // Only the scout has a stable slot. All other slots are packed afresh.
      visible.push({ x: s[a], y: s[a + 1], cargo: s[a + 3], scout: a === 424 });
    }
    return visible;
  }

  available(s) {
    return !s[2] && s[301] < 2 && !s[299] && this.carriers(s).length > 0;
  }

  start(s) {
    this.reset();
    if (!this.available(s)) return false;
    const d2 = a => (a.x - s[296]) ** 2 + (a.y - s[297]) ** 2;
    const visible = this.carriers(s);
    visible.sort((a, b) => d2(a) - d2(b) || a.x - b.x || a.y - b.y);
    return this.track(s, visible, visible[0]);
  }

  track(s, visible, target) {
    this.previous = visible;
    this.target = target;
    this.seat = s[21];
    this.tick = s[30];
    this.nest = this.live(s, s[31], s[32]);
    this.active = true;
    return true;
  }

  // A replay must reconstruct the exact observation before the watch can
  // resume. Never persist packed slots, prior crowds or a steering order.
  savedContact(s, d) {
    if (!d || d.seat !== s[21] || d.tick !== s[30] || !Number.isInteger(d.tick) ||
        d.nest !== this.live(s, s[31], s[32]) || s[2] || s[301] >= 2 || s[299]) return null;
    const visible = this.carriers(s);
    const matches = visible.filter(a => this.matches(a, d, 0));
    return matches.length === 1 ? { visible, target: matches[0] } : null;
  }

  save(s) {
    if (!this.active) return null;
    const d = { seat: this.seat, tick: this.tick, nest: this.nest, ...this.target };
    return this.savedContact(s, d) ? d : null;
  }

  restore(s, d) {
    this.reset();
    const contact = this.savedContact(s, d);
    return contact ? this.track(s, contact.visible, contact.target) : false;
  }

  // Test continuity in both directions. Even one remaining carrier can
  // be ambiguous when two previously visible workers converge. Allow for
  // the rounding of both endpoints of each 30 Hz step to whole pixels.
  matches(a, b, elapsed) {
    if (a.scout !== b.scout || a.cargo !== b.cargo) return false;
    if (!elapsed) return a.x === b.x && a.y === b.y;
    const dx = Math.max(0, Math.abs(a.x - b.x) - 1);
    const dy = Math.max(0, Math.abs(a.y - b.y) - 1);
    return Math.hypot(dx, dy) <= (a.scout ? 160 : 112) / 30;
  }

  // Called immediately after a simulation tick, before drawing a ring.
  // next() also checks, so pausing or drawing twice needs no special case.
  observe(s) {
    if (!this.active) return false;
    if (s[2] || s[21] !== this.seat) return this.stop('Watch ended');
    if (s[301] >= 2 || s[299]) return this.stop('Scout returning');
    const nest = this.live(s, s[31], s[32]);
    if (nest && !this.nest) return this.stop('Red nest in sight');
    const elapsed = s[30] - this.tick;
    if (elapsed !== 0 && elapsed !== 1) return this.stop('Carrier lost');
    const visible = this.carriers(s);
    const possible = visible.filter(a => this.matches(this.target, a, elapsed));
    if (!possible.length) return this.stop('Carrier lost');
    if (possible.length !== 1 ||
        this.previous.some(a => a !== this.target && this.matches(a, possible[0], elapsed))) {
      return this.stop('Carriers crossed');
    }
    return this.track(s, visible, possible[0]);
  }

  next(s) {
    if (!this.observe(s)) return null;
    const x = s[296], y = s[297];
    let dx = this.target.x - x, dy = this.target.y - y;
    const close = Math.hypot(dx, dy) <= 56;
    if (close && s[301] === 0) return [-1, -1];

    // WAIT leaves a click in progress. Halt explicitly, except inside a
    // known patch where a click on our feet would collect food. There the
    // ordinary steering helper can step out toward the nearest safe rim.
    let inside = false;
    for (let r = 40; r < 296; r += 16) {
      if (!s[r + 4] || (x - s[r]) ** 2 + (y - s[r + 1]) ** 2 >= 73 ** 2) continue;
      inside = true;
      dx = x - s[r];
      dy = y - s[r + 1];
      if (!dx && !dy) dx = 1;
      break;
    }
    if (close && !inside) return [x, y];

    // Same eight directions as WASD. No prediction or destination order.
    const angle = Math.atan2(dy, dx);
    const stride = typeof module === 'undefined' ? scoutStride : require('./skirmish_steer.js').scoutStride;
    const [u, v] = stride(s, Math.round(Math.cos(angle)), Math.round(Math.sin(angle)));
    if (u < 0 || v < 0 || (u === x && v === y) || Math.hypot(u - x, v - y) > (inside ? 75 : 6.1)) {
      this.stop('Path blocked');
      return null;
    }
    return [u, v];
  }
}

if (typeof module !== 'undefined') module.exports = { CarrierWatch };
