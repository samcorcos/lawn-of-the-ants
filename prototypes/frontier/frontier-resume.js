// Embed as a classic script after play.js. No storage, listeners, or UI.
// v1 saves only player commands and presentation choices. All discoveries,
// reports, victory and rewind opportunities are recomputed by the game.
(() => {
  'use strict';
  // Compatibility check on the bundled engine bytes, not authentication.
  let fingerprint = 2166136261;
  for (const byte of bytes) fingerprint = Math.imul(fingerprint ^ byte, 16777619) >>> 0;

  const cameraData = ({ x, y, z }, follow) => ({ x, y, z, follow });
  window.frontierSave = () => {
    if (!s || !paint) return null;
    return {
      version: 1,
      engine: fingerprint,
      startArgs: startArgs.slice(),
      tick: s.tick,
      subTick: s.result === null ? acc : 0,
      orders: Array.from(orders, ([t, cmd]) => [t, ...cmd]),
      pending: pending ? pending.cmd.slice() : null,
      camera: cameraData(cam, follow),
      overview: beforeMap ? cameraData(beforeMap.cam, beforeMap.follow) : null,
      selection: selected,
      speed,
    };
  };

  function requireValid(ok) {
    if (!ok) throw new Error('Invalid field save');
  }
  // Only plain JSON data from a local file. Do not invoke accessors, coerce
  // strings, or copy arbitrary properties into the engine or the page.
  function value(obj, key) {
    const d = Object.getOwnPropertyDescriptor(obj, key);
    requireValid(d && d.enumerable && Object.hasOwn(d, 'value'));
    return d.value;
  }
  function fields(obj, keys) {
    requireValid(obj && typeof obj === 'object' && !Array.isArray(obj));
    requireValid(Reflect.ownKeys(obj).length === keys.length);
    return keys.map((k) => value(obj, k));
  }
  function items(v, n, convert) {
    requireValid(Array.isArray(v) && v.length === n && Reflect.ownKeys(v).length === n + 1);
    return Array.from({ length: n }, (_, i) => convert(value(v, i)));
  }
  function integer(v, max, min = 0) {
    requireValid(Number.isInteger(v) && v >= min && v <= max);
    return v;
  }
  const nums = (v, n) => items(v, n, (x) => integer(x, 9000));
  function checkCamera(raw) {
    const [x, y, z, follow] = fields(raw, ['x', 'y', 'z', 'follow']);
    requireValid(Number.isFinite(z) && z >= 1 / 3 && z <= 2.25 && typeof follow === 'boolean');
    const w = 1200 / z,
      h = 800 / z;
    requireValid(Number.isFinite(x) && x >= 0 && x <= 3600 - w);
    requireValid(Number.isFinite(y) && y >= 0 && y <= 2400 - h);
    return { cam: { x, y, z, w, h }, follow };
  }
  function command(cmd) {
    const [k, a, b] = cmd;
    requireValid(
      (k === 1 && a < 3600 && b < 2400) ||
        ((k === 2 || k === 3) && a < 16 && !b) ||
        (k === 4 && a > 0 && a < 64 && b < 3) ||
        (k === 5 && a > 0 && a < 64 && !b) ||
        (k === 6 && a < 3 && !b),
    );
    return cmd;
  }
  function parse(data) {
    const [version, id, start, tick, tape, queued, camera, overview, selection, speed, subTick = 0] = fields(data, [
      'version',
      'engine',
      'startArgs',
      'tick',
      'orders',
      'pending',
      'camera',
      'overview',
      'selection',
      'speed',
      ...(Object.hasOwn(data, 'subTick') ? ['subTick'] : []),
    ]);
    requireValid(Number.isFinite(subTick) && subTick >= 0 && subTick < 1000);
    requireValid(version === 1 && id === fingerprint);
    const args = nums(start, 4);
    const [map, gap, rival, opening] = args;
    requireValid(
      (opening === 1 && map === 5 && gap === 360 && contactPlans.includes(rival)) ||
        (opening === 0 && map < 32 && [360, 560, 760].includes(gap) && rival === 2),
    );
    const first = opening ? 720 : 0;
    integer(tick, 9000, first);
    requireValid(Array.isArray(tape) && tape.length <= Math.ceil((tick - first) / 60));
    let prev = first - 1;
    const history = items(tape, tape.length, (row) => {
      const [t, ...cmd] = nums(row, 4);
      requireValid(t > prev && t < tick && t % 60 === 0);
      prev = t;
      return [t, command(cmd)];
    });
    requireValid([0.5, 1, 2].includes(speed));
    return {
      args,
      first,
      tick,
      history,
      speed,
      subTick,
      queued: queued === null ? null : command(nums(queued, 3)),
      selection: integer(selection, 63),
      camera: checkCamera(camera),
      overview: overview === null ? null : checkCamera(overview),
    };
  }

  // Check every order against that moment's public view. A queued scout may
  // begin returning before the next beat. The regular UI rechecks it then.
  function validateTarget(view, [k, a, b], queued) {
    requireValid(view.result === null);
    if (k === 1 && !queued) requireValid(!view.returning);
    if (k === 2 || k === 3) requireValid(view.patches[a]);
    if (k === 4) requireValid(view.sites[b]);
    if (k === 6) {
      const p = view.sites[a];
      requireValid(p && !p.paid && count(p.residents) >= 2);
      if (!queued) requireValid(view.food[0] >= 8 && view.food[1] >= 6);
    }
  }
  function preflight(save) {
    // Invalid saves, including ones that run past a terminal tick, never
    // touch the current game. Only the player's bounded commands are replayed.
    const trial = new WebAssembly.Instance(simulation).exports;
    trial.new_game(...save.args);
    let t = save.first;
    function until(at) {
      for (; t < at; t++) trial.step(0, 0, 0);
      const ptr = trial.snapshot();
      const state = JSON.parse(decoder.decode(new Uint8Array(trial.memory.buffer, ptr, trial.size())));
      requireValid(state.tick === at);
      return state;
    }
    for (const [at, cmd] of save.history) {
      validateTarget(until(at), cmd, false);
      trial.step(...cmd);
      t++;
    }
    const end = until(save.tick);
    if (save.queued) validateTarget(end, save.queued, true);
  }

  // Recreate command text from game data, never from file-provided HTML.
  function description(cmd) {
    const [k, a, b] = cmd;
    if (k === 1) {
      const i = s.sites.findIndex((p) => p && p.x === a && p.y === b);
      return i < 0 ? 'Scout the marked spot' : 'Scout ' + names[i];
    }
    if (k === 2 || k === 3)
      return (k === 2 ? 'Add to ' : 'Remove from ') + foods[s.patches[a].kind] + ' ' + (a + 1);
    if (k === 4) return count(a) + ' to ' + names[b];
    if (k === 5) return 'Recall ' + count(a) + ' to forage';
    return 'Raise brood at ' + names[a];
  }
  window.frontierRestore = (data) => {
    if (!s || !paint) return false;
    let save;
    try {
      save = parse(data);
      preflight(save);
    } catch {
      return false;
    }
    start(save.args);
    orders = new Map(save.history);
    while (s.tick < save.tick) {
      const previous = s;
      const cmd = orders.get(s.tick);
      if (cmd) lastCommand = { at: s.tick, cmd, label: description(cmd) };
      engine.step(...(cmd || wait));
      s = read();
      readProgress(previous, false);
      observe(false);
    }
    pending = save.queued && { cmd: save.queued, label: description(save.queued) };
    ({ cam, follow } = save.camera);
    beforeMap = save.overview;
    selected = save.selection;
    speed = save.speed;
    acc = save.subTick;
    if (s.result !== null) {
      sound.mute(true);
      try {
        finish();
      } finally {
        sound.mute(muted);
      }
    }
    dirty = true;
    render();
    return true;
  };
})();
