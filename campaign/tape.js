'use strict';

// One row per non-idle tick. Tick numbers start at zero; tick is the next step.
const Tape = (() => {
  const limits = [0, 110 * 30, 130 * 30, 150 * 30, 240 * 30, 300 * 30];
  const inside = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  function validInput(level, x, y, action) {
    const yard = level >= 4;
    return (
      inside(action, level === 5 ? 35 : yard ? 33 : 9) &&
      ((x === -1 && y === -1) || (inside(x, yard ? 3600 : 1200) && inside(y, yard ? 2400 : 800)))
    );
  }

  function validate(tape) {
    try {
      if (!tape || typeof tape !== 'object' || Array.isArray(tape)) return false;
      const { level, bonus, seed, tick, commands } = tape;
      const yard = level >= 4;
      if (
        !inside(level, limits.length - 1) ||
        level === 0 ||
        !inside(bonus, yard ? 0 : 2) ||
        !inside(seed, yard ? 999999 : 21) ||
        !inside(tick, limits[level]) ||
        !Array.isArray(commands) ||
        commands.length > tick
      )
        return false;
      let previous = -1;
      for (const row of commands) {
        if (!Array.isArray(row) || row.length !== 4) return false;
        const [at, x, y, action] = row;
        if (
          !inside(at, tick - 1) ||
          at <= previous ||
          !validInput(level, x, y, action) ||
          (x === -1 && action === 0)
        )
          return false;
        previous = at;
      }
      return true;
    } catch {
      return false;
    }
  }

  function create(level, bonus, seed) {
    const tape = { level, bonus, seed, tick: 0, commands: [] };
    if (!validate(tape)) throw new RangeError('Invalid starting conditions');
    return tape;
  }

  function step(tape, x, y, action) {
    if (tape.tick >= limits[tape.level] || !Number.isFinite(x) || !Number.isFinite(y))
      throw new RangeError('Invalid step');
    const yard = tape.level >= 4;
    // WASM receives i32 positions. Pointer capture may end outside the board.
    // Rust ignores movement if either coordinate is negative, and clips the far edge.
    x = Math.trunc(x) || 0;
    y = Math.trunc(y) || 0;
    if (x < 0 || y < 0) x = y = -1;
    x = Math.min(x, yard ? 3600 : 1200);
    y = Math.min(y, yard ? 2400 : 800);
    if (!validInput(tape.level, x, y, action)) throw new RangeError('Invalid command');
    if (x !== -1 || action !== 0) tape.commands.push([tape.tick, x, y, action]);
    tape.tick++;
  }

  function replay(tape, wasm) {
    if (!validate(tape)) throw new RangeError('Invalid replay');
    let i = 0;
    for (let t = 0; t < tape.tick; t++) {
      const row = tape.commands[i];
      if (row && row[0] === t) {
        wasm.step(row[1], row[2], row[3]);
        i++;
      } else {
        wasm.step(-1, -1, 0);
      }
    }
  }

  return { create, validate, step, replay };
})();
