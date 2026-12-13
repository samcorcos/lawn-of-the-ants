// Common player inputs before the choice in found_choice.md. No future
// orders, outcomes or snapshots. The rival keeps its regular simulation.
const drills = [
  { yard: 104191, at: 540, plan: [
    [0, 1800, 1200, 0],
    [60, -1, -1, 4],
    [120, -1, -1, 5],
    [180, -1, -1, 4],
    [240, -1, -1, 5],
    [300, 1800, 2100, 0],
    [360, -1, -1, 21],
    [420, -1, -1, 20],
    [480, 1800, 300, 0],
  ] },
  { yard: 104027, at: 840, plan: [
    [0, 1800, 1200, 0],
    [60, -1, -1, 11],
    [120, -1, -1, 11],
    [180, -1, -1, 4],
    [240, -1, -1, 4],
    [300, 1800, 300, 0],
    [360, -1, -1, 27],
    [420, -1, -1, 4],
    [480, 1800, 2100, 0],
    [540, -1, -1, 27],
    [600, -1, -1, 4],
    [660, -1, -1, 27],
    [720, -1, -1, 3],
    [780, -1, -1, 20],
  ] },
];

function playOpening(drill, wasm, sample) {
  let next = 0;
  for (let t = 0; t < drill.at; t++) {
    const row = drill.plan[next];
    if (row && row[0] === t) {
      wasm.step_skirmish(row[1], row[2], row[3]);
      next++;
    } else wasm.step_skirmish(-1, -1, 0);
    sample();
  }
}

if (typeof module !== 'undefined') module.exports = { drills };
