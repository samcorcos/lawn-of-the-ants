// One-shot changes to an existing party. The Rust model owns every ant.
// At most one ordinary + or - may enter the command tape per tick.
class GrassParties {
  constructor(names, notify) {
    this.names = names;
    this.notify = notify;
    this.reset();
  }
  reset() {
    this.source = -1;
    this.batch = null;
    this.due = 0;
    this.limit = null;
  }
  save(s) {
    const d = { source: this.source, batch: this.batch && { ...this.batch }, due: this.due };
    if (this.source >= 0 && this.limit !== null) {
      if (s && !s[45 + 16 * this.source]) d.source = -1;
      else d.portion = s ? this.portion(s).count : this.limit;
    }
    return d;
  }
  restore(s, d) {
    this.reset();
    const known = (i) => Number.isInteger(i) && i >= 0 && i < 4 && s[44 + 16 * i];
    const b = d?.batch;
    if (Number.isInteger(d?.due)) this.due = Math.max(0, Math.min(Math.round(s[0] * 30) + 15, d.due));
    // An invalid cap must not turn into a full transfer or a pending send.
    if (d && Object.hasOwn(d, 'portion')) {
      if (!known(d.source) || b != null || !Number.isInteger(d.portion) ||
          d.portion < 1 || d.portion >= s[9] || d.portion > s[45 + 16 * d.source]) return;
      this.limit = d.portion;
    }
    if (known(d?.source) && s[45 + d.source * 16]) this.source = d.source;
    else if (known(b?.from) && (known(b.to) || b.to === -1) && b.to !== b.from &&
        Number.isInteger(b.left) && b.left >= 0 && b.left < s[9] &&
        typeof b.released === 'boolean' && (b.left || b.released) && (b.to >= 0 || !b.released)) {
      this.batch = { from: b.from, to: b.to, left: b.left, released: b.released };
    }
  }
  portion(s) {
    const id = this.source;
    if (id < 0) return null;
    const total = s[45 + 16 * id];
    return total ? { id, total, count: Math.min(total, this.limit ?? total) } : null;
  }
  adjust(s, delta) {
    const p = this.portion(s);
    if (!p || (delta !== 1 && delta !== -1)) return false;
    this.limit = Math.max(1, Math.min(p.total, p.count + delta));
    return true;
  }
  cancel() {
    if (!this.batch && this.source < 0) return false;
    this.batch = null;
    this.source = -1;
    this.limit = null;
    this.notify('Cancelled · Orders already sent still stand');
    return true;
  }
  pick(s, i) {
    const active = [0, 1, 2, 3].filter((j) => s[45 + j * 16]);
    if (!active.length) {
      this.notify('Bring food home to establish a trail first');
      return;
    }
    if (i === undefined) i = active[(active.indexOf(this.source) + 1) % active.length];
    if (!active.includes(i)) return;
    this.batch = null;
    this.source = i;
    this.limit = null;
    this.notify(this.names[i] + ' selected · Choose an open trail or X to recall');
  }
  hit(s, x, y, zoom) {
    let best = 19 / Math.min(zoom, 1.4), id = -1;
    for (let a = 112; a < 104 + 8 * s[9]; a += 8) {
      const i = s[a + 4];
      if (i < 0 || !s[45 + i * 16] || ![1, 2].includes(s[a + 5])) continue;
      const dist = Math.hypot(s[a] - x, s[a + 1] - y);
      if (dist < best) {
        id = i;
        best = dist;
      }
    }
    return id;
  }
  available(s, i) {
    return s[44 + 16 * i] && (!i || s[42 + 16 * i] > 0);
  }
  order(s, to) {
    const from = this.source;
    if (from < 0) return false;
    if (from === to) return this.cancel();
    if (to >= 0 && !this.available(s, to)) {
      this.notify(s[44 + 16 * to] ? 'Empty · Choose another trail' : 'Scout that food first · Esc to release selection');
      return true;
    }
    // Snapshot the number requested. Later recruitment cannot enlarge it.
    const left = this.portion(s)?.count;
    this.source = -1;
    this.limit = null;
    if (left) {
      this.batch = { from, to, left, released: false };
      this.notify(this.describe() + ' · Workers finish their trips');
    }
    return true;
  }
  describe() {
    const b = this.batch;
    return this.names[b.from] + ' → ' + (b.to < 0 ? 'Nest' : this.names[b.to]);
  }
  next(s) {
    const b = this.batch;
    if (!b) return 0;
    // Reload, recruitment and a newly staffed nursery can change availability.
    if (b.to >= 0 && !this.available(s, b.to)) {
      this.batch = null;
      this.notify('Destination empty · Stopped transfer');
      return b.released && s[24] ? 1 + b.from : 0;
    }
    if (b.released) {
      if (!s[24]) {
        this.batch = null;
        this.notify('No free worker · Check your parties');
        return 0;
      }
      b.released = false;
      if (!b.left) this.batch = null;
      return b.to + 1;
    }
    const tick = Math.round(s[0] * 30);
    if (tick < this.due) return 0;
    if (!s[45 + 16 * b.from]) {
      this.batch = null;
      return 0;
    }
    this.due = tick + 15;
    b.left--;
    if (b.to >= 0) b.released = true;
    else if (!b.left) this.batch = null;
    return 5 + b.from;
  }
  draw(ctx, s, zoom) {
    if (this.source < 0) return;
    ctx.save();
    for (let a = 112; a < 104 + s[9] * 8; a += 8) {
      if (s[a + 4] !== this.source || ![1, 2].includes(s[a + 5])) continue;
      ctx.beginPath();
      ctx.arc(s[a], s[a + 1], 18, 0, 2 * Math.PI);
      ctx.lineWidth = 5 / zoom;
      ctx.strokeStyle = '#132419';
      ctx.stroke();
      ctx.lineWidth = 2.4 / zoom;
      ctx.strokeStyle = '#ffcf74';
      ctx.stroke();
    }
    ctx.restore();
  }
}

// Grass is fully visible. Report travelers heading to food separately from
// ants returning home. Do not use the opponent's queued assignments.
function grassTraffic(s) {
  const counts = [0, 0, 0, 0];
  for (let a = 464; a < 464 + s[369] * 8; a += 8) {
    const i = s[a + 4];
    if (i >= 0 && s[a + 5] === 1) counts[i]++;
  }
  return counts;
}

if (typeof module !== 'undefined') module.exports = { GrassParties, grassTraffic };
