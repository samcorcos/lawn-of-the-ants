// The rectangle selects staffed trails. The orders still
// change assignments at home, never a particular ant already on a trip.
const TrailBase = typeof module === 'undefined' ? FieldOrders : require('./skirmish.js').FieldOrders;
class TrailSelection extends TrailBase {
  reset() {
    super.reset();
    this.group = [];
    this.limit = null;
  }
  save(s) {
    const d = super.save(s);
    if (this.group.length) {
      const group = this.sources(s);
      d.source = group[0] ?? -1;
      if (group.length) d.group = group;
    }
    const selected = this.portion(s);
    if (selected && this.limit !== null) d.portion = selected.count;
    if (d.batch?.pending) d.batch.pending = d.batch.pending.map(({ from, left }) => ({ from, left }));
    return d;
  }
  restore(s, d) {
    // The base class restores the frozen sighting, cooldown and any single
    // release awaiting its send. Legacy saves have no group or pending list.
    super.restore(s, d);
    const known = this.known();
    if (d?.group !== undefined) {
      this.source = -1;
      this.batch = null;
      const ids = d.group;
      if (d.batch != null || !Array.isArray(ids) || !ids.length || ids.length > 15 ||
          ids[0] !== d.source || new Set(ids).size !== ids.length) return;
      for (const id of ids) if (!known.includes(id) || !s[45 + id * 16]) return;
      this.group = ids.slice();
      this.source = ids[0];
    } else if (d?.batch?.pending !== undefined) {
      // Restore all or nothing. Never run just the first transfer of a
      // malformed group. A route can lose staff en route, so check counts
      // against the colony limit and let next() handle current staffing.
      const b = this.batch, tail = d.batch.pending;
      this.source = -1;
      this.batch = null;
      if (!b || d.source !== -1 || !Array.isArray(tail) || tail.length > 14) return;
      const used = new Set([b.from, b.to]);
      const pending = [];
      let total = b.left + Number(b.released);
      for (const p of tail) {
        if (!known.includes(p?.from) || used.has(p.from) ||
            !Number.isInteger(p.left) || p.left < 1) return;
        total += p.left;
        used.add(p.from);
        pending.push({ from: p.from, left: p.left });
      }
      if (total <= 15) this.batch = { ...b, pending };
    }
    if (d && Object.hasOwn(d, 'portion')) {
      const selected = this.portion(s);
      // Never turn a corrupt partial selection into a whole-trail order.
      if (!selected || d.batch != null || !Number.isInteger(d.portion) ||
          d.portion < 1 || d.portion > selected.total || d.portion > 15) {
        this.source = -1;
        this.batch = null;
        this.group = [];
        return;
      }
      this.limit = d.portion;
    }
  }
  portion(s) {
    const ids = this.sources(s);
    if (ids.length !== 1) return null;
    const id = ids[0], total = s[45 + 16 * id];
    return { id, total, count: Math.min(total, this.limit ?? total) };
  }
  adjust(s, delta) {
    const selected = this.portion(s);
    if (!selected || (delta !== -1 && delta !== 1)) return false;
    // A dragged group can lose its other trails between UI refreshes.
    // A later recruit on a dropped trail must not expand this order.
    if (this.group.length) this.group = [selected.id];
    this.source = selected.id;
    this.limit = Math.max(1, Math.min(selected.total, selected.count + delta));
    return true;
  }
  multiActive() {
    return this.group.length > 0 || !!this.batch?.pending;
  }
  sources(s) {
    const ids = this.group.length ? this.group : this.source < 0 ? [] : [this.source];
    return ids.filter((i) => s[45 + i * 16] > 0);
  }
  // Own slots 1..15 only. A nurse, a resting ant and a carrier finishing a
  // previously recalled route can't provide a new assignment.
  workers(s, visit) {
    for (let off = 304; off < 424; off += 8) {
      const id = s[off + 4], state = s[off + 5];
      if (s[off + 6] !== 1 || (state !== 1 && state !== 2)
        || !Number.isInteger(id) || id < 0 || id >= 16 || !s[45 + 16 * id]) continue;
      visit(id, s[off], s[off + 1]);
    }
  }
  box(s, x1, y1, x2, y2) {
    const found = new Set();
    this.workers(s, (id, x, y) => {
      if (x >= Math.min(x1, x2) && x <= Math.max(x1, x2)
        && y >= Math.min(y1, y2) && y <= Math.max(y1, y2)) found.add(id);
    });
    // Use the same stable order as Q regardless of drag direction.
    const ids = this.known().filter((i) => found.has(i));
    if (!ids.length) return false;
    this.limit = null;
    this.group = ids;
    this.source = ids[0];
    this.batch = null;
    this.cue((ids.length === 1 ? '1 trail' : ids.length + ' trails') + ' selected · Choose food or recall', 'mark');
    return true;
  }
  pick(s, id) {
    if (id === undefined || (this.known().includes(id) && s[45 + 16 * id])) {
      this.group = [];
      this.limit = null;
    }
    super.pick(s, id);
  }
  cancel() {
    this.limit = null;
    this.group = [];
    return super.cancel();
  }
  order(s, to) {
    if (!this.group.length && this.limit === null) return super.order(s, to);
    const plans = this.sources(s).filter((i) => i !== to)
      .map((from) => ({ from, left: Math.min(s[45 + from * 16], this.limit ?? 15) }));
    if (!plans.length) return this.cancel();
    if (to !== -1 && (!this.known().includes(to) || !this.available(s, to))) {
      this.cue('Picked clean · Choose a stocked patch', 'warning');
      return true;
    }
    this.batch = { ...plans.shift(), to, released: false };
    if (this.group.length) this.batch.pending = plans;
    this.limit = null;
    this.group = [];
    this.source = -1;
    this.wake();
    this.cue((to < 0 ? 'Recall' : 'Redirect') + ' · Trips in progress will finish', 'mark');
    return true;
  }
  next(s) {
    // Delegate every +/- to the ordinary single-trail dispatcher. Its
    // cooldown is shared across the whole formation, including cancellations.
    const b = this.batch;
    const command = super.next(s);
    if (!b?.pending || this.batch) return command;
    // A vanished assignment is safe to skip. Depletion or a newly occupied
    // worker between release and send stops the entire operation.
    if (b.to >= 0 && (!this.available(s, b.to) || (b.released && !s[24]))) return command;
    while (b.pending.length) {
      const next = b.pending.shift();
      if (!s[45 + 16 * next.from]) continue;
      this.batch = { ...next, to: b.to, released: false, pending: b.pending };
      break;
    }
    return command;
  }
  update(s, waiting = 0) {
    if (this.group.length) {
      this.group = this.sources(s);
      this.source = this.group[0] ?? -1;
    }
    const selected = this.portion(s);
    if (selected && this.showPortion) return this.showPortion(selected);
    if (!this.multiActive() && (this.source >= 0 || this.batch || waiting)) return super.update(s, waiting);
    const b = this.batch;
    const count = this.group.length;
    const workers = this.group.reduce((sum, i) => sum + s[45 + i * 16], 0);
    const note = b
      ? this.name(b.from) + ' → ' + (b.to < 0 ? 'Nest' : this.name(b.to)) +
        (b.pending.length ? ' · ' + b.pending.length + ' more' : '') + ' · Esc cancels'
      : count
        ? count + (count === 1 ? ' trail' : ' trails') + ' · ' + workers +
          (workers === 1 ? ' worker' : ' workers') + ' · Click food to redirect · X recalls'
        : 'Drag over workers to select trails · Click food to lead a trip';
    const el = document.getElementById('orderNote');
    if (el.textContent !== note) el.textContent = note;
    document.getElementById('pickCrew').setAttribute('aria-pressed', String(count > 0));
    document.getElementById('releaseCrew').disabled = !count;
    for (const i of this.known())
      document.getElementById('site' + i).classList.toggle('active', this.group.includes(i));
  }
  draw(g, s, cam) {
    if (!this.group.length) return super.draw(g, s, cam);
    const scale = Math.max(1, 0.72 / cam.z);
    g.save();
    this.workers(s, (id, x, y) => {
      if (!this.group.includes(id)) return;
      g.beginPath();
      g.arc(x, y, 19 * scale, 0, Math.PI * 2);
      g.strokeStyle = '#182c23';
      g.lineWidth = 5 * scale;
      g.stroke();
      g.strokeStyle = '#ffdb82';
      g.lineWidth = 2.3 * scale;
      g.stroke();
    });
    g.restore();
  }
}
if (typeof module !== 'undefined') module.exports = { TrailSelection };
