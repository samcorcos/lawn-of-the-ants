// Skirmish only. The rectangle selects staffed TRAILS. The orders still
// change assignments at home, never a particular ant already on a trip.
const TrailBase = typeof module === 'undefined' ? FieldOrders : require('./skirmish.js').FieldOrders;
class TrailSelection extends TrailBase {
  reset() {
    super.reset();
    this.group = [];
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
    this.group = ids;
    this.source = ids[0];
    this.batch = null;
    this.cue((ids.length === 1 ? '1 trail' : ids.length + ' trails') + ' selected · Choose food or recall', 'mark');
    return true;
  }
  pick(s, id) {
    if (id === undefined || (this.known().includes(id) && s[45 + 16 * id])) this.group = [];
    super.pick(s, id);
  }
  cancel() {
    this.group = [];
    return super.cancel();
  }
  order(s, to) {
    if (!this.group.length) return super.order(s, to);
    const plans = this.sources(s).filter((i) => i !== to)
      .map((from) => ({ from, left: s[45 + from * 16] }));
    if (!plans.length) return this.cancel();
    if (to !== -1 && (!this.known().includes(to) || !this.available(s, to))) {
      this.cue('Picked clean · Choose a stocked patch', 'warning');
      return true;
    }
    this.group = [];
    this.source = -1;
    this.batch = { ...plans.shift(), to, released: false, pending: plans };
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
