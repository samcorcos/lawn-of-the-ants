'use strict';

// A reel carries inputs and a small public scorecard. Checksums catch corruption
// and rules changes. Only replaying the inputs can check the claimed outcome.
const Reel = (() => {
  const maxBytes = 200000; // 9,000 rows of at most 20 ASCII bytes, plus metadata.
  const seeds = [null, 4, 9, 14, 7, 7];
  const chapter = (n) => Number.isInteger(n) && n >= 1 && n < seeds.length;
  const count = (n) => Number.isInteger(n) && n >= 0 && n <= 1000000;
  const fields = (o, keys) =>
    o &&
    typeof o === 'object' &&
    !Array.isArray(o) &&
    Object.keys(o).length === keys.length &&
    keys.every((key) => Object.hasOwn(o, key));
  const score = [
    'time',
    'sugar',
    'protein',
    'broods',
    'gathered',
    'found',
    'foundedAt',
    'daughterFood',
  ];
  function hash(text) {
    let code = 2166136261;
    for (let i = 0; i < text.length; i++) code = Math.imul(code ^ text.charCodeAt(i), 16777619);
    return (code >>> 0).toString(16).padStart(8, '0');
  }
  function validTape(t) {
    return (
      Tape.validate(t) &&
      t.tick > 0 &&
      chapter(t.level) &&
      t.seed === seeds[t.level] &&
      (t.level === 2 || t.level === 3 ? [1, 2].includes(t.bonus) : t.bonus === 0)
    );
  }
  function validSummary(s, t) {
    return (
      fields(s, score) &&
      s.time === Math.fround(t.tick / 30) &&
      [s.sugar, s.protein, s.broods, s.gathered, s.found, s.daughterFood].every(count) &&
      s.found <= (t.level >= 4 ? 16 : 4) &&
      s.daughterFood <= s.gathered &&
      ((s.foundedAt === 0 && s.daughterFood === 0) ||
        (t.level === 5 && Number.isFinite(s.foundedAt) && s.foundedAt > 0 && s.foundedAt <= s.time))
    );
  }
  const terminal = (result) => Number.isInteger(result) && result >= 1 && result <= 5;
  const checksum = ({ version, tape, result, summary, signature }) =>
    hash(JSON.stringify([version, tape, result, summary, signature]));
  function valid(r) {
    return (
      fields(r, ['version', 'tape', 'result', 'summary', 'signature', 'checksum']) &&
      r.version === 1 &&
      terminal(r.result) &&
      fields(r.tape, ['level', 'bonus', 'seed', 'tick', 'commands']) &&
      validTape(r.tape) &&
      validSummary(r.summary, r.tape) &&
      typeof r.signature === 'string' &&
      /^[0-9a-f]{8}$/.test(r.signature) &&
      r.checksum === checksum(r)
    );
  }
  function encode(record) {
    try {
      if (valid(record)) return JSON.stringify(record);
    } catch {}
    return '';
  }
  function decode(text) {
    if (typeof text !== 'string' || text.length > maxBytes || /[^\x00-\x7f]/.test(text))
      return null;
    try {
      const r = JSON.parse(text);
      if (valid(r)) return r;
    } catch {}
    return null;
  }

  // Imported or previously archived records are for viewing only.
  const pending = new WeakMap();
  function capture(input, s) {
    try {
      if (!validTape(input)) return null;
      const { level, bonus, seed, tick, commands } = input;
      const yard = level >= 4;
      if (
        s.length !== (yard ? 6848 : 720) ||
        !terminal(s[2]) ||
        s[20] !== level ||
        s[21] !== bonus ||
        (yard ? s[30] !== tick || s[552] !== Number(level === 5) : s[22] !== seed)
      )
        return null;
      const snapshot = Array.from(s);
      if (!snapshot.every(Number.isFinite)) return null;
      const tape = {
        level,
        bonus,
        seed,
        tick,
        commands: commands.map(([at, x, y, a]) => [at, x, y, a]),
      };
      let found = 0;
      for (let i = 0; i < (yard ? 16 : 4); i++) if (s[44 + 16 * i]) found++;
      const summary = {
        time: s[0],
        sugar: s[3],
        protein: s[4],
        broods: s[7],
        gathered: s[25] + s[26],
        found,
        foundedAt: level === 5 ? s[557] : 0,
        daughterFood: level === 5 ? s[558] : 0,
      };
      if (!validSummary(summary, tape)) return null;
      const record = {
        version: 1,
        tape,
        result: s[2],
        summary,
        signature: hash(JSON.stringify(snapshot)),
      };
      record.checksum = checksum(record);
      pending.set(record, record.checksum);
      return record;
    } catch {
      return null;
    }
  }
  function verify(record, snapshot) {
    try {
      if (!valid(record)) return false;
      const replay = capture(record.tape, snapshot);
      return (
        replay !== null &&
        replay.signature === record.signature &&
        replay.result === record.result &&
        score.every((k) => replay.summary[k] === record.summary[k])
      );
    } catch {
      return false;
    }
  }

  // One write replaces just one chapter. Remember the observed value at startup
  // so a tab opened before a newer attempt can't silently replace that attempt.
  const key = (level) => 'lawn.reel.1.' + level;
  const observed = new Map();
  for (let level = 1; level < seeds.length; level++) {
    try {
      const raw = localStorage.getItem(key(level));
      if (raw === null || raw.length <= 2 * maxBytes + 32) observed.set(level, raw);
    } catch {}
  }
  function read(raw) {
    if (raw === null) return { first: null, last: null };
    if (raw.length > 2 * maxBytes + 32) return null;
    const pair = JSON.parse(raw);
    return fields(pair, ['first', 'last']) ? pair : null;
  }
  function get(level, which) {
    if (!chapter(level) || (which !== 'first' && which !== 'last')) return null;
    try {
      const r = read(localStorage.getItem(key(level)))?.[which];
      if (valid(r) && r.tape.level === level && (which === 'last' || r.result === 1)) return r;
    } catch {}
    return null;
  }
  function store(record) {
    try {
      if (!pending.has(record) || pending.get(record) !== record.checksum || !valid(record))
        return false;
      const level = record.tape.level;
      const k = key(level);
      const raw = localStorage.getItem(k);
      if (raw !== observed.get(level)) return false;
      const pair = read(raw);
      if (!pair) return false;
      const first = pair.first;
      if (first !== null && (!valid(first) || first.tape.level !== level || first.result !== 1))
        return false;
      if (!first && record.result === 1) pair.first = record;
      pair.last = record;
      const next = JSON.stringify(pair);
      if (localStorage.getItem(k) !== raw) return false;
      localStorage.setItem(k, next);
      observed.set(level, next);
      pending.delete(record);
      return true;
    } catch {
      return false;
    }
  }
  return { maxBytes, capture, verify, encode, decode, get, store };
})();
