// One instance per field. Call update on every public view, even if another
// contact has priority in the HUD. Only the observed count and the shelter's
// location survive. A sighting is not a count of guards or a predicted route.
function makeFieldReports(countNear = redNear) {
  let reports = [];
  let lastTick = -1;

  function previous(s, p, site) {
    const r = reports[site];
    if (!p || !r || p.x !== r.xy[0] || p.y !== r.xy[1]) return null;
    const age = s.tick - r.tick;
    return age >= 0 && age <= 450 ? r : null;
  }

  function update(s) {
    if (s.tick < lastTick) reports = [];
    lastTick = s.tick;
    reports = s.sites.map((p, site) => {
      if (!p) return null;
      // Workers at the edge can be visible while the center is in fog.
      const strength = countNear(s, p);
      if (strength) return { site, xy: [p.x, p.y], strength, tick: s.tick };
      // Retire the marker when the center is revisited without a sighting.
      // This does not establish that the entire 145 px neighborhood is clear.
      return p.visible ? null : previous(s, p, site);
    });
  }

  // Age zero means seen now. Label older reports as past observations.
  function get(s) {
    return s.sites.map((p, site) => {
      const r = previous(s, p, site);
      return r && { ...r, xy: r.xy.slice() };
    });
  }

  return { update, get };
}

if (typeof module !== 'undefined') module.exports = { makeFieldReports };
