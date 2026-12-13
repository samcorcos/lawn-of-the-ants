// A finite list of ordinary scout clicks. The Rust simulation alone decides
// where a click lands, including a snap to food discovered since it was queued.
class ScoutPath {
  constructor() {
    this.reset();
  }
  reset() {
    this.points = [];
    this.inFlight = false;
  }
  save() {
    // The active destination is already in the Rust input history.
    return { points: this.points.map((p) => p.slice()), inFlight: this.inFlight };
  }
  restore(s, d) {
    this.reset();
    if (s[2] || !Array.isArray(d?.points) || d.points.length > 8 ||
        typeof d.inFlight !== 'boolean') return;
    // Reject the whole route rather than silently skipping a bad turn.
    for (const p of d.points) {
      if (!Array.isArray(p) || p.length !== 2 || !Number.isInteger(p[0]) || !Number.isInteger(p[1]) ||
          p[0] < 8 || p[0] > 3592 || p[1] < 8 || p[1] > 2392) return;
    }
    this.points = d.points.map((p) => p.slice());
    this.inFlight = d.inFlight && (s[301] === 1 || s[301] === 2);
  }
  get length() {
    return this.points.length;
  }
  append(x, y) {
    if (this.length >= 8 || !Number.isFinite(x) || !Number.isFinite(y)
      || x < 0 || x > 3600 || y < 0 || y > 2400) return false;
    // Match the engine's margin so the dots land where the scout can walk.
    this.points.push([
      Math.max(8, Math.min(3592, Math.round(x))),
      Math.max(8, Math.min(2392, Math.round(y))),
    ]);
    return true;
  }
  next(s) {
    // Don't interrupt the player's current trip, a wait at a busy patch or
    // even an empty-handed return. Only an idle scout takes the next click.
    if (s[2] || s[301] !== 0) return null;
    this.inFlight = this.length > 0;
    return this.inFlight ? this.points.shift() : null;
  }
  draw(g, s, cam, move = null) {
    if (!this.length && !(this.inFlight && s[301])) return;
    const x = s[296], y = s[297], unit = 1 / cam.z;
    const clear = 32 * Math.max(1, .78 * unit);
    g.save();
    // Keep the route out of the scout's ring, including on a return leg.
    g.beginPath();
    g.rect(0, 0, 3600, 2400);
    g.moveTo(x + clear, y);
    g.arc(x, y, clear, 0, 2 * Math.PI);
    g.clip('evenodd');
    g.beginPath();
    g.moveTo(x, y);
    // An unissued click replaces a walking goal but waits for a return.
    if (s[301] === 2 || (s[301] === 1 && !move)) g.lineTo(s[18], s[19]);
    if (move) g.lineTo(...move);
    for (const point of this.points) g.lineTo(...point);
    g.setLineDash([6 * unit, 6 * unit]);
    g.lineCap = 'round';
    g.lineWidth = 4 * unit;
    g.strokeStyle = '#0e211ed9';
    g.stroke();
    g.lineWidth = 1.6 * unit;
    g.strokeStyle = '#a4f6e0';
    g.stroke();
    g.restore();

    // Current orders already have a flag. Number only the waiting clicks.
    g.save();
    g.setLineDash([]);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold ' + 13 * unit + 'px system-ui';
    g.lineWidth = 2 * unit;
    for (let i = this.length - 1; i >= 0; i--) {
      const [u, v] = this.points[i];
      if (Math.hypot(u - x, v - y) < clear + 12 * unit) continue;
      g.beginPath();
      g.arc(u, v, 10 * unit, 0, 2 * Math.PI);
      g.fillStyle = '#102d29';
      g.fill();
      g.strokeStyle = '#a4f6e0';
      g.stroke();
      g.fillStyle = '#fff7e1';
      g.fillText(String(i + 1), u, v);
    }
    g.restore();
  }
}
if (typeof module !== 'undefined') module.exports = { ScoutPath };
