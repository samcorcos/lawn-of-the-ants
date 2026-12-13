'use strict';
// A local, read-only regression case. Only the bounded stdin bytes are data.
// Both source directories and the built WASM file must be trusted.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

function campaign() {
  const root = process.env.CAMPAIGN_DIR || path.resolve(__dirname, '../../campaign');
  const source = ['tape.js', 'reel.js', 'replay_map.js']
    .map((name) => fs.readFileSync(path.join(root, name), 'utf8'))
    .join('\n;\n');
  // No journal or browser storage. Never evaluate anything from the recording.
  return vm.runInNewContext(source + '\n;({Tape, Reel, ReplayMap})');
}

const instantiate = (bytes) => new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
function yard() {
  return instantiate(fs.readFileSync(process.env.YARD_WASM || path.join(__dirname, 'target/yard.wasm')));
}

// Same filtered-view Home control as adapt.rs. The player's seat always has
// the original rules and can still found a daughter. No opponent export.
function homeAdapter() {
  const source = fs.readFileSync(path.join(__dirname, 'bridge.rs'), 'utf8') + `
#[unsafe(no_mangle)]
pub extern "C" fn step_home(tick: u32, x: i32, y: i32, action: u32) {
    GAME.with_borrow_mut(|(world, _)| {
        let other = if tick.is_multiple_of(15) {
            let mut v = world.view(1);
            v[582] = 0.;
            v[590] = 0.;
            rival::decide(&v, tick)
        } else {
            engine::WAIT
        };
        world.step_pair((x, y, action), other);
    });
}
`;
  return instantiate(execFileSync('rustc', [
    '--edition=2024', '-O', '-C', 'strip=debuginfo', '--crate-type=cdylib',
    '--target=wasm32-unknown-unknown', '-', '-o', '-',
  ], { cwd: __dirname, input: source, stdio: 'pipe', timeout: 60000, maxBuffer: 5000000 }));
}

const results = ['unfinished', 'victory', 'timeout', 'starvation', 'rival victory', 'draw'];
function score(s) {
  return {
    tick: s[30], result: results[s[2]], sugar: s[3], protein: s[4], broods: s[7],
    daughterFood: s[558],
  };
}

function timings(tape) {
  const counts = { movement: 0, assign: 0, recall: 0, brood: 0, expedition: 0 };
  let previous = -1;
  let quiet = 0;
  for (const [tick, x, , action] of tape.commands) {
    quiet = Math.max(quiet, tick - previous - 1);
    previous = tick;
    if (x >= 0) counts.movement++;
    if (action > 0) {
      const kind = action <= 16 ? 'assign' : action <= 32 ? 'recall' :
        action === 33 ? 'brood' : 'expedition';
      counts[kind]++;
    }
  }
  return {
    activeTicks: tape.commands.length,
    first: tape.commands[0]?.[0] ?? null,
    last: tape.commands.at(-1)?.[0] ?? null,
    longestQuietTicks: Math.max(quiet, tape.tick - previous - 1),
    counts,
  };
}

// States are sampled after each step. Command tick t can first affect state
// t + 1. A simultaneous order is therefore the next one, never the previous.
function annotate(events, commands) {
  let i = 0;
  return events.map(({ tick, kind, label }) => {
    while (i < commands.length && commands[i][0] < tick) i++;
    return {
      tick, kind, label,
      ticksSinceOrder: i ? tick - commands[i - 1][0] : null,
      ticksToNextOrder: i < commands.length ? commands[i][0] - tick : null,
    };
  });
}

function compare(api, record, frozen) {
  const { tape } = record;
  const control = homeAdapter();
  // The local checkout must reproduce this exact race with its regular
  // opponent before it can contribute an experimental result.
  if (!api.Reel.verify(record, api.ReplayMap.seek(control, tape, tape.tick))) {
    throw new Error('mismatched adapter');
  }
  const reset = tape.level === 4 ? 'reset' : 'reset_planter';
  frozen[reset](tape.seed);
  control[reset](tape.seed);
  function view(engine) {
    const pointer = engine.snapshot();
    return new Float32Array(engine.memory.buffer, pointer, 6848);
  }
  let tick = 0;
  let firstVisibleDifference = null;
  let observed = view(control);
  api.Tape.replay(tape, { step(x, y, action) {
    // Stop on the earlier finish. Never fabricate an order after the tape.
    if (observed[2]) return;
    control.step_home(tick, x, y, action);
    observed = view(control);
    tick++;
    if (firstVisibleDifference === null) {
      frozen.step(x, y, action);
      const v = view(frozen);
      if (Buffer.compare(new Uint8Array(v.buffer, v.byteOffset, v.byteLength),
          new Uint8Array(observed.buffer, observed.byteOffset, observed.byteLength))) {
        firstVisibleDifference = tick;
      }
    }
  } });
  if (observed[30] !== tick || observed[20] !== tape.level) throw new Error('clock mismatch');
  return {
    policy: 'Home · fixed orders, no player adaptation',
    firstVisibleDifference,
    unusedCommandTicks: tape.commands.filter(([at]) => at >= tick).length,
    ...score(observed),
  };
}

function analyze(api, text, withHome = false) {
  const record = api.Reel.decode(text);
  if (!record || ![4, 5].includes(record.tape.level)) throw new Error('invalid yard record');
  const frozen = yard();
  const { events, final } = api.ReplayMap.scan(frozen, record.tape);
  if (!api.Reel.verify(record, final)) throw new Error('finish mismatch');
  const report = {
    mission: record.tape.level,
    verified: true,
    ticksPerSecond: 30,
    v1: score(final),
    timing: timings(record.tape),
    observations: annotate(events, record.tape.commands),
  };
  if (withHome) report.comparison = compare(api, record, frozen);
  return report;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--home')) {
    throw new Error('invalid option');
  }
  const api = campaign();
  let text = '';
  for await (const chunk of process.stdin) {
    if (text.length + chunk.length > api.Reel.maxBytes) throw new Error('oversized input');
    // Preserve high bytes for the campaign's ASCII check.
    text += chunk.toString('latin1');
  }
  const report = analyze(api, text, args.length === 1);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

module.exports = { campaign, yard, analyze };
if (require.main === module) {
  main().catch(() => {
    // Never echo untrusted input, local paths, command rows or compiler output.
    console.error('No report. Check the mission 4 or 5 replay, matching Yard build and local tools.');
    process.exitCode = 1;
  });
}
