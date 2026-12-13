// Optional client-side orders. The engine still owns recruitment, reservations,
// travel, and stock. A plan receives only this seat's filtered observation.
class CrewPlan {
  constructor() {
    this.mode = 'manual';
    this.reset();
  }

  reset() {
    this.goals = Array(16).fill(null);
    this.batch = null;
    this.lastTick = -1;
    this.slots = new Uint8Array(16);
    this.slotTicks = new Uint32Array(16);
    this.protein = new Set();
  }

  setMode(mode) {
    if (!['manual', 'bulk', 'hold'].includes(mode)) return false;
    this.clear();
    this.mode = mode;
    return true;
  }

  target(i) {
    return Number.isInteger(i) && i >= 0 && i < 16 ? this.goals[i] : null;
  }

  release(i) {
    if (this.target(i) === null) return false;
    this.goals[i] = null;
    if (this.batch?.i === i) this.batch = null;
    return true;
  }

  clear() {
    this.goals.fill(null);
    this.batch = null;
  }

  depleted(s, i) {
    const r = 40 + 16 * i;
    return s[r + 10] > 0 && s[r + 2] === 0;
  }

  // The first successful return can create two assignments after a recall.
  // Count our own travelers only. The scout is outside the worker count.
  awaitingFirstTrip(s, i) {
    const r = 40 + 16 * i;
    return !s[r + 14] && (s[r + 6] > 0 || (s[300] === i && s[301] > 0));
  }

  set(s, i, goal) {
    if (this.mode === 'manual' || s[2] || !Number.isInteger(i) || i < 0 || i >= 16 ||
        !Number.isInteger(goal) || goal < 0 || goal > 12) return false;
    const r = 40 + 16 * i;
    if (!s[r + 4] || (goal > 0 && this.depleted(s, i))) return false;
    const assigned = s[r + 5];
    if (goal === 0 && !assigned && !(this.mode === 'hold' && this.awaitingFirstTrip(s, i))) {
      return this.release(i);
    }
    if (this.mode === 'bulk') {
      const left = goal - assigned;
      if (!left || left > s[24]) return false;
      // Only the latest valid bulk order remains. Never switch direction
      // or spend workers that were not available when the order was given.
      this.clear();
      this.batch = { i, left };
    }
    this.goals[i] = goal;
    return true;
  }

  refresh(s) {
    if (this.batch) {
      const { i, left } = this.batch;
      const delta = this.goals[i] - s[45 + 16 * i];
      if (!left || Math.sign(left) !== Math.sign(delta) ||
          (left > 0 && (!s[24] || this.depleted(s, i)))) this.release(i);
    } else if (this.mode === 'hold') {
      for (let i = 0; i < 16; i++) {
        if (this.goals[i] === null) continue;
        if (this.depleted(s, i)) this.goals[i] = 0;
        if (!this.goals[i] && !s[45 + 16 * i] && !this.awaitingFirstTrip(s, i)) this.release(i);
      }
    }
  }

  // The host drains direct orders first. Free labor (24) already excludes
  // the nurse and caravan. Never use the engine's implicit steal-on-plus.
  next(s, known) {
    const tick = s[30];
    if (this.mode === 'manual' || s[2] || tick % 15 || tick === this.lastTick) return 0;
    this.refresh(s);
    let add = 0, cut = 0, shortage = 0, excess = 0;
    for (const i of known) {
      const goal = this.target(i);
      if (goal === null || !s[44 + 16 * i]) continue;
      const delta = goal - s[45 + 16 * i];
      // Strict comparison leaves ties in discovery order.
      if (delta > shortage) {
        shortage = delta;
        add = 1 + i;
      } else if (-delta > excess) {
        excess = -delta;
        cut = 17 + i;
      }
    }
    const action = s[24] > 0 && add ? add : cut;
    if (action) {
      this.lastTick = tick;
      if (this.batch) this.batch.left -= Math.sign(this.batch.left);
    }
    return action;
  }

  stale(s, i) {
    const r = 40 + 16 * i;
    return s[r + 10] > 0 && !s[r + 11] && Math.round((s[0] - s[r + 9]) * 30) > 450;
  }

  risk(s, i) {
    // At the current population, 30 seconds of upkeep costs one sugar per adult.
    return this.target(i) > 0 && s[3] <= s[9] && (s[50 + 16 * i] >= 2 || this.stale(s, i));
  }

  status(s, i) {
    const goal = this.target(i);
    if (goal === null) return '';
    const r = 40 + 16 * i;
    if (goal < s[r + 5]) return 'Recalling after trip';
    if (goal === 0 && this.awaitingFirstTrip(s, i)) return 'Waiting for return';
    if (this.stale(s, i)) return 'Last seen ' + Math.floor(s[0] - s[r + 9]) + 's ago';
    if (goal === s[r + 5]) return 'Holding';
    return s[24] ? 'Adding workers' : 'Waiting for worker';
  }

  update(old, s, automaticAction) {
    // One call per completed 30 Hz step. Count assigned slots, not individual
    // worker identities or walking time. Tag a helper addition by its sighting
    // at issue. Releasing an order leaves those assignments in place. Debit
    // tagged slots first on a decline. A simultaneous first delivery can add
    // up to two recruits and hide a decline, so discount both potential grants.
    for (let i = 0; i < 16; i++) {
      const auto = automaticAction === i + 1;
      if (!auto && !this.slots[i]) continue;
      const r = 40 + 16 * i;
      const protein = old[r + 10] >= 2;
      const tagged = auto && old[r + 4] && old[24] > 0 && (protein || this.stale(old, i));
      const grants = s[r + 14] && !old[r + 14] ? 2 : 0;
      const removed = Math.max(0, old[r + 5] + Number(auto) + grants - s[r + 5]);
      this.slots[i] = Math.max(0, this.slots[i] + Number(Boolean(tagged)) - removed);
      if (tagged && protein) this.protein.add(i);
      this.slotTicks[i] += this.slots[i];
    }
    this.refresh(s);
  }

  summary(name = (i) => 'Trail ' + (i + 1)) {
    const rows = [];
    for (let i = 0; i < 16; i++) {
      if (!this.slotTicks[i]) continue;
      const seconds = this.slotTicks[i] / 30;
      rows.push(name(i) + ' (' + (this.protein.has(i) ? 'protein' : 'stale sighting') + ') ' +
        (seconds < 0.1 ? 'under 0.1' : seconds.toFixed(1)));
    }
    return rows.length
      ? 'Worker-seconds assigned by crew orders · ' + rows.join(' · ')
      : 'No tracked crew time on protein or stale sightings.';
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { CrewPlan };
