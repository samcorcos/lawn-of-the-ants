'use strict';
const assert = require('node:assert/strict');
const { makeFieldReports } = require('./reports.js');

// Stand-in for play.js redNear. The scout is always slot zero. All remaining
// entries are visible workers, packed anew in each public snapshot.
const redNear = (s, p) =>
  s.enemy.slice(1).filter((r) => r && Math.hypot(p.x - r[0], p.y - r[1]) <= 145).length;
const reports = makeFieldReports(redNear);
const north = [1800, 640],
  center = [1800, 1200],
  south = [1800, 1760];
const none = [null, null, null];
function view(tick, visibility, contacts) {
  const sites = [north, center, south].map(([x, y], i) =>
    visibility[i] === null ? null : { x, y, visible: visibility[i] },
  );
  return { tick, sites, enemy: Array.from({ length: 7 }, (_, i) => contacts[i] ?? null) };
}
function observe(s) {
  reports.update(s);
  return reports.get(s);
}

// Field 2, d=560, scouting south. These public positions straddle the
// instant when Center disappears but a red scout is still visible.
const last = { site: 1, xy: center, strength: 2, tick: 1515 };
const seen = view(1515, [null, true, true], [[1800, 1679], center, center]);
assert.deepEqual(observe(seen), [null, last, null]);
const scout = view(1522, [null, false, true], [[1800, 1716]]);
assert.deepEqual(observe(scout), [null, last, null]);

// Simultaneous sightings, including an edge contact at a fogged center.
// A worker by an uncharted site cannot reveal that site through a pin.
const east = [1945, 1760];
const edge = view(1523, [null, false, false], [[1800, 1058], [1670, 640], east, [1946, 1760]]);
const atSouth = { site: 2, xy: south, strength: 1, tick: 1523 };
assert.deepEqual(observe(edge), [null, last, atSouth]);
const other = view(1524, [true, false, true], [null, south, north, north, south]);
const atNorth = { site: 0, xy: north, strength: 2, tick: 1524 };
const newer = { ...atSouth, strength: 2, tick: 1524 };
const all = observe(other);
assert.deepEqual(all, [atNorth, last, newer]);
all[0].strength = 99;
all[2].xy[1] = -1;
assert.deepEqual(reports.get(other), [atNorth, last, newer]);

// Revisit North without workers. A lone scout there does not refresh it.
// South now has one worker. Its history is independent of Center's.
const refreshed = { ...atSouth, tick: 1525 };
assert.deepEqual(observe(view(1525, [true, false, true], [north, south])), [null, last, refreshed]);
const fog = (tick) => view(tick, [false, false, false], []);
assert.deepEqual(observe(fog(1965)), [null, last, refreshed]);
assert.deepEqual(reports.get(fog(1966)), [null, null, refreshed]);
assert.deepEqual(observe(fog(1966)), [null, null, refreshed]);
assert.deepEqual(observe(fog(1975)), [null, null, refreshed]);
assert.deepEqual(observe(fog(1976)), none);

// A field reset cannot reintroduce a prior sighting.
assert.deepEqual(observe(seen), [null, last, null]);
assert.deepEqual(observe(fog(0)), none);
assert.deepEqual(observe(fog(1516)), none);
console.log('PASS · independent shelter sightings, scout overlap, visibility, expiry and reset');
