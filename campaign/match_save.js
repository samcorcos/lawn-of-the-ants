'use strict';

// One explicit, unranked slot. Never persist a world, rival state or fog map.
// The checksum detects accidental damage. Only replay can check compatibility.
const MatchSave = (() => {
  const key = 'lawn.skirmish.v3';
  const version = 3;
  const maxChars = 220000; // 9,000 input rows plus bounded UI state.
  const fields = (o, keys) =>
    o && typeof o === 'object' && !Array.isArray(o) &&
    Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

  function hash(values) {
    let code = 2166136261;
    for (let i = 0; i < values.length; i++) {
      const n = typeof values === 'string' ? values.charCodeAt(i) : values[i];
      code = Math.imul(code ^ n, 16777619);
    }
    return (code >>> 0).toString(16).padStart(8, '0');
  }

  function validTape(t) {
    return fields(t, ['level', 'bonus', 'seed', 'tick', 'commands']) &&
      Tape.validate(t) && t.level === 5 && t.bonus === 0 && t.seed <= 999998 && t.tick < 9000;
  }

  // The field client validates its own camera, orders and route against the
  // replayed observation. Here limit metadata to small, finite JSON values.
  function small(value, depth = 0) {
    if (value === null || typeof value === 'boolean' || Number.isFinite(value)) return true;
    if (typeof value === 'string') return value.length <= 256;
    if (typeof value !== 'object' || depth > 6) return false;
    if (Array.isArray(value))
      return value.length <= 64 && value.every((item) => small(item, depth + 1));
    if (Object.prototype.toString.call(value) !== '[object Object]') return false;
    const keys = Object.keys(value);
    return keys.length <= 64 && keys.every((k) => small(value[k], depth + 1));
  }

  function validDetails(d) {
    return d && typeof d === 'object' && !Array.isArray(d) && small(d) &&
      JSON.stringify(d).length <= 16384;
  }

  function stampOf(tape, s) {
    // The view comes from a child frame, so instanceof Float32Array is unreliable.
    if (!ArrayBuffer.isView(s) || Object.prototype.toString.call(s) !== '[object Float32Array]' ||
        s.length !== 6848 || s[2] !== 0 || s[20] !== 5 || s[21] !== 0 ||
        s[30] !== tape.tick || s[552] !== 1 || !s.every(Number.isFinite)) return null;
    return hash(new Uint8Array(s.buffer, s.byteOffset, s.byteLength));
  }

  function matches(save, s) {
    return !!save && validTape(save.tape) && typeof save.stamp === 'string' &&
      save.stamp === stampOf(save.tape, s);
  }

  function decode(raw) {
    if (typeof raw !== 'string' || raw.length > maxChars) throw Error('Invalid skirmish save');
    const entry = JSON.parse(raw);
    if (!fields(entry, ['version', 'tape', 'details', 'stamp', 'sum']) ||
        entry.version !== version || !validTape(entry.tape) || !validDetails(entry.details) ||
        typeof entry.stamp !== 'string' || !/^[0-9a-f]{8}$/.test(entry.stamp))
      throw Error('Incompatible skirmish save');
    const { tape, details, stamp, sum } = entry;
    if (hash(JSON.stringify({ version, tape, details, stamp })) !== sum)
      throw Error('Damaged skirmish save');
    return { tape, details, stamp, raw };
  }

  function load() {
    const raw = localStorage.getItem(key);
    return raw === null ? null : decode(raw);
  }

  function write(tape, details, s, expectedRaw) {
    if (!validTape(tape) || !validDetails(details)) throw Error('Invalid skirmish checkpoint');
    const stamp = stampOf(tape, s);
    if (!stamp) throw Error('Skirmish is finished or out of sync');
    const data = { version, tape, details, stamp };
    const raw = JSON.stringify({ ...data, sum: hash(JSON.stringify(data)) });
    const save = decode(raw);
    // An old tab may try to save before its storage event arrives.
    if (localStorage.getItem(key) !== expectedRaw) throw Error('Skirmish changed in another tab');
    localStorage.setItem(key, raw);
    return save;
  }

  function retire(expectedRaw) {
    if (typeof expectedRaw !== 'string' || localStorage.getItem(key) !== expectedRaw) return false;
    localStorage.removeItem(key);
    return true;
  }

  return { load, write, matches, retire, key };
})();
