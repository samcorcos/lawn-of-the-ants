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

  carriers(s, withFacing = false) {
    const visible = [];
    for (let a = 424; a < 552; a += 8) {
      if (s[a + 6] !== 1 || !this.live(s, s[a], s[a + 1])) continue;
      if (s[a + 5] !== 2 || !(s[a + 3] > 0)) continue;
      // Only the scout has a stable slot. All other slots are packed afresh.
      const ant = { x: s[a], y: s[a + 1], cargo: s[a + 3], scout: a === 424 };
      if (withFacing) ant.angle = s[a + 2];
      visible.push(ant);
    }
    return visible;
  }

  available(s) {
    return !s[2] && s[301] < 2 && !s[299] && this.carriers(s).length > 0;
  }

  // Test the body at the same reach as a friendly worker. The pale
  // droplet projects beyond the head, along the visible heading only.
  static markerOffset(z) { return Math.max(27, 31 * z); }

  hit(s, x, y, z, markers = false) {
    if (s[2] || s[301] >= 2 || s[299] || ![x, y, z].every(Number.isFinite) ||
        x < 0 || x >= 3600 || y < 0 || y >= 2400 || z <= 0) return null;
    const reach = 19 / Math.min(1, z);
    const scale = Math.max(1, 0.59 / z);
    if (!Number.isFinite(reach)) return null;
    const visible = this.carriers(s, true);
    let found = null;
    for (const a of visible) {
      if (!Number.isFinite(a.angle)) continue;
      const dx = x - a.x, dy = y - a.y;
      const tipX = 22 * scale * Math.cos(a.angle), tipY = 22 * scale * Math.sin(a.angle);
      if (Math.hypot(dx, dy) > reach && Math.hypot(dx - tipX, dy - tipY) > 8 * scale) {
        if (!markers) continue;
        // The entire heading chevron, including its stroke, belongs to the ant.
        const offset = (CarrierWatch.markerOffset(z) + 3) / z;
        if (Math.hypot(dx - offset * Math.cos(a.angle), dy - offset * Math.sin(a.angle)) > 10 / z) continue;
      }
      if (found) return null;
      found = a;
    }
    if (!found || visible.some(a => a !== found && this.matches(a, found, 0))) return null;
    return { ...found, tick: s[30], seat: s[21], pointerX: x, pointerY: y, z, markers };
  }

  // Recheck the pick, including overlaps, against this exact observation.
  // A missed click must not clear an existing pursuit or select a substitute.
  startAt(s, target) {
    if (!target || target.tick !== s[30] || target.seat !== s[21]) return false;
    const fresh = this.hit(s, target.pointerX, target.pointerY, target.z, target.markers);
    if (!fresh || target.angle !== fresh.angle || !this.matches(fresh, target, 0)) return false;
    const visible = this.carriers(s);
    const exact = visible.filter(a => this.matches(a, fresh, 0));
    if (exact.length !== 1) return false;
    this.reset();
    return this.track(s, visible, exact[0]);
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
