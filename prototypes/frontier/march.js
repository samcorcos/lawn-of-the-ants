// Workers marching together occupy one world point. The renderer fans them
// out. Keep only consecutive public observations, never packed worker IDs.
function makeMarchReport() {
  let previous = [],
    tick;
  function unique(points, p) {
    // Maximum worker speed is 112 px/s. Rounding both ends permits four
    // pixels per axis at 30 Hz. Include singletons when rejecting crossings.
    const near = points.filter((q) => Math.abs(q.x - p.x) <= 4 && Math.abs(q.y - p.y) <= 4);
    return near.length === 1 ? near[0] : null;
  }

  return function update(s) {
    if (s.tick !== tick + 1) previous = [];
    tick = s.tick;
    const points = [];
    for (const p of s.enemy.slice(1)) {
      if (!p) continue;
      const same = points.find((q) => q.x === p[0] && q.y === p[1]);
      if (same) same.strength++;
      else points.push({ x: p[0], y: p[1], strength: 1, travel: 0 });
    }
    const rows = s.sites.filter(Boolean).map((p) => p.y);
    const reports = [];
    for (const p of points) {
      const { x, y, strength } = p;
      if (
        strength < 2 ||
        Math.abs(x - 1800) > 24 ||
        y <= Math.min(...rows) ||
        y >= Math.max(...rows) ||
        rows.includes(y)
      )
        continue;
      const from = unique(previous, p);
      if (!from || from.strength !== strength || from.x !== x || unique(points, from) !== p) continue;
      const dy = y - from.y;
      if (!dy) continue;
      p.travel = dy * from.travel > 0 ? dy + from.travel : dy;
      if (Math.abs(p.travel) >= 45) {
        reports.push({ xy: [x, y], strength, direction: dy > 0 ? 'south' : 'north' });
      }
    }
    previous = points;
    return reports.length === 1 ? reports[0] : null;
  };
}

// The scout is the only individually identifiable opponent. Count
// uninterrupted travel, never infer its origin or destination under fog.
function makeScoutReport() {
  let tick,
    previous,
    heading,
    distance = 0;
  return function update(view) {
    const p = view.enemy[0];
    const from = view.tick === tick + 1 && previous;
    previous = p;
    tick = view.tick;
    if (!p || !from) {
      distance = 0;
      return null;
    }
    const dx = p[0] - from[0];
    const dy = p[1] - from[1];
    if (!(dx || dy) || Math.max(Math.abs(dx), Math.abs(dy)) > 6) {
      distance = 0;
      return null;
    }
    const vertical = Math.abs(dy) >= Math.abs(dx);
    const next = vertical ? (dy > 0 ? 'south' : 'north') : dx > 0 ? 'east' : 'west';
    distance = (heading === next ? distance : 0) + Math.abs(vertical ? dy : dx);
    heading = next;
    return distance >= 45 ? heading : null;
  };
}

if (typeof module !== 'undefined') module.exports = { makeMarchReport, makeScoutReport };
