// One-shot changes to an existing trail. Only the ordinary +/- commands
// reach Rust. Each carrier still finishes its journey before taking a new job.
class FieldOrders {
  constructor({ name, cue, wake, known }) {
    this.name = name;
    this.cue = cue;
    this.wake = wake;
    this.known = known;
    this.reset();
  }
  reset() {
    this.source = -1;
    this.batch = null;
    this.due = 0;
    this.sighting = null;
  }
  // Only store the last observed point. Never serialize the HUD text or
  // counts. A live report is recalculated from the restored player's view.
  save(s) {
    const r = this.report(s) && this.sighting;
    return {
      source: this.source, batch: this.batch && { ...this.batch }, due: this.due,
      mark: r && { x: r.x, y: r.y, at: r.at, nest: r.nest },
    };
  }
  restore(s, saved) {
    this.reset();
    const known = this.known();
    const b = saved?.batch, r = saved?.mark;
    if (known.includes(saved?.source) && s[45 + 16 * saved.source]) this.source = saved.source;
    else if (b && known.includes(b.from) && (b.to === -1 || known.includes(b.to)) &&
        b.from !== b.to && Number.isInteger(b.left) && b.left >= 0 && b.left <= 15 &&
        typeof b.released === 'boolean' && (b.left || b.released) && !(b.released && b.to < 0)) {
      this.batch = { from: b.from, to: b.to, left: b.left, released: b.released };
    }
    if (Number.isInteger(saved?.due)) this.due = Math.max(0, Math.min(s[30] + 15, saved.due));
    if (r && Number.isInteger(r.at) && r.at >= 0 && r.at < s[30] && s[30] - r.at <= 450 &&
        Number.isInteger(r.x) && r.x >= 0 && r.x < 3600 && Number.isInteger(r.y) && r.y >= 0 && r.y < 2400 &&
        s[704 + 96 * Math.floor(r.y / 37.5) + Math.floor(r.x / 37.5)] &&
        (!r.nest || (r.x === s[31] && r.y === s[32]))) {
      this.sighting = { x: r.x, y: r.y, at: r.at, nest: r.nest === true };
    }
    this.observe(s);
  }
  // Packed red slots can change identity each tick. Remember one place,
  // never a worker or a predicted destination. Observation costs no orders.
  observe(s) {
    const live = (x, y) =>
      x >= 0 && y >= 0 && x < 3600 && y < 2400 &&
      s[704 + 96 * Math.floor(y / 37.5) + Math.floor(x / 37.5)] === 2;
    const x = s[31], y = s[32], nest = live(x, y);
    let seen = 0, outward = 0, target = -1;
    for (let i = 424; i < 552; i += 8) {
      if (!s[i + 6] || s[i + 5] === 3 || !live(s[i], s[i + 1])) continue;
      if (target < 0 || (s[i + 3] && !s[target + 3])) target = i;
      if (!nest) {
        seen++;
        continue;
      }
      const dx = s[i] - x, dy = s[i + 1] - y;
      if (dx * dx + dy * dy > 180 ** 2) continue;
      seen++;
      const angle = s[i + 2];
      // Allow for the f32 angle at a perpendicular crossing.
      if (s[i + 5] === 1 && dx * Math.cos(angle) + dy * Math.sin(angle) > 0.001) outward++;
    }
    // An empty visible entrance should not steal Locate from a live
    // surface contact elsewhere. Keep explicit local counts otherwise.
    if (nest && !seen && target >= 0) {
      this.sighting = { at: s[30], nest: false, x: s[target], y: s[target + 1],
        text: 'Red nest · 0 seen · Red spotted elsewhere' };
    } else if (nest || target >= 0) {
      this.sighting = {
        at: s[30], nest, x: nest ? x : s[target], y: nest ? y : s[target + 1],
        text: nest
          ? 'Red nest · ' + seen + ' seen · ' + outward + ' heading out'
          : seen + (seen === 1 ? ' red' : ' reds') + ' in sight',
      };
    }
    if (target >= 0 && !this.sighting.nest) this.sighting.loaded = !!s[target + 3];
    return target >= 0;
  }
  report(s) {
    const r = this.sighting;
    if (!r) return null;
    const ticks = s[30] - r.at;
    if (ticks < 0 || ticks > 15 * 30) return null;
    if (!ticks) return r;
    const text = (r.nest ? 'Red nest seen ' : 'Red last seen ') + Math.ceil(ticks / 30) + 's ago';
    return { x: r.x, y: r.y, nest: r.nest, text };
  }
  cancel() {
    if (this.source < 0 && !this.batch) return false;
    this.source = -1;
    this.batch = null;
    this.cue('Cancelled · Orders already sent still stand', 'mark');
    return true;
  }
  pick(s, id) {
    const crews = this.known().filter((i) => s[45 + i * 16]);
    if (!crews.length) {
      this.cue('Assign a worker with + or bring home a first load', 'mark');
      return;
    }
    if (id === undefined) id = crews[(crews.indexOf(this.source) + 1) % crews.length];
    if (!crews.includes(id)) return;
    this.batch = null;
    this.source = id;
    this.cue(this.name(id) + ' selected · Choose another food source', 'mark');
  }
  // Hit-test only friendly, visible working ants. A carrier finishing a
  // recalled route cannot be used to claim a second set of assignments.
  hit(s, x, y, z) {
    let id = -1, reach = 19 / Math.min(1, z);
    for (let off = 304; off < 424; off += 8) {
      const i = s[off + 4];
      if (!s[off + 6] || i < 0 || !s[45 + i * 16]) continue;
      const dist = Math.hypot(s[off] - x, s[off + 1] - y);
      if (dist < reach) {
        reach = dist;
        id = i;
      }
    }
    return id;
  }
  order(s, to) {
    const from = this.source;
    if (from < 0) return false;
    if (to === from) {
      this.cancel();
      return true;
    }
    if (to >= 0 && !this.available(s, to)) {
      this.cue('Picked clean · Choose a stocked patch', 'warning');
      return true;
    }
    const left = s[45 + 16 * from];
    this.source = -1;
    if (left) {
      this.wake();
      this.batch = { from, to, left, released: false };
      this.cue((to < 0 ? 'Recall' : 'Redirect') + ' · Trips in progress will finish', 'mark');
    }
    return true;
  }
  available(s, i) {
    const b = 40 + 16 * i;
    return s[b + 4] && (s[b + 2] > 0 || s[b + 10] === 0);
  }
  next(s) {
    const b = this.batch;
    if (!b) return 0;
    // Never steal from unrelated trails. A first delivery or a nurse can
    // claim the capacity between the two commands.
    if (b.to >= 0 && !this.available(s, b.to)) {
      this.batch = null;
      this.cue('Destination empty · Transfer stopped', 'warning');
      return b.released && s[24] && this.available(s, b.from) ? 1 + b.from : 0;
    }
    if (b.released) {
      this.batch = null;
      if (!s[24]) {
        this.cue('No free worker · Check assignments', 'warning');
        return 0;
      }
      if (b.left) {
        b.released = false;
        this.batch = b;
      }
      return 1 + b.to;
    }
    if (s[30] < this.due) return 0;
    if (!s[45 + 16 * b.from]) {
      this.batch = null;
      return 0;
    }
    this.due = s[30] + 15;
    b.left--;
    if (b.to >= 0) b.released = true;
    else if (!b.left) this.batch = null;
    return 17 + b.from;
  }
  update(s, waiting = 0) {
    const id = this.source;
    if (id >= 0 && !s[45 + id * 16]) this.source = -1;
    const b = this.batch;
    const note = this.source >= 0
      ? this.name(id) + ' × ' + s[45 + id * 16] + ' · Click another food source to move crew · Esc cancels'
      : b
        ? this.name(b.from) + ' → ' + (b.to < 0 ? 'Nest' : this.name(b.to)) + ' · Esc cancels'
        : waiting
          ? waiting + (waiting === 1 ? ' waypoint' : ' waypoints') + ' queued · Esc clears the route · WASD takes over'
          : 'Click a worker to select its trail · Right-click food to send one worker';
    const el = document.getElementById('orderNote');
    if (el.textContent !== note) el.textContent = note;
    document.getElementById('pickCrew').setAttribute('aria-pressed', String(this.source >= 0));
    document.getElementById('releaseCrew').disabled = this.source < 0;
    for (const i of this.known())
      document.getElementById('site' + i).classList.toggle('active', this.source === i);
  }
  draw(g, s, cam) {
    const id = this.source;
    if (id < 0) return;
    g.save();
    for (let off = 304; off < 424; off += 8) {
      if (!s[off + 6] || s[off + 4] !== id) continue;
      const scale = Math.max(1, 0.72 / cam.z);
      g.beginPath();
      g.arc(s[off], s[off + 1], 19 * scale, 0, Math.PI * 2);
      g.strokeStyle = '#182c23';
      g.lineWidth = 5 * scale;
      g.stroke();
      g.strokeStyle = '#ffdb82';
      g.lineWidth = 2.3 * scale;
      g.stroke();
    }
    g.restore();
  }
}
if (typeof module !== 'undefined') module.exports = { FieldOrders };
