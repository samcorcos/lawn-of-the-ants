// Compare the first legal carrier watch to leaving the scout with the planner.
// Build shadow_study.rs for wasm32-unknown-unknown first. See shadow_study.md.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { CarrierWatch } = require('./shadow.js');
const wasm = new WebAssembly.Instance(new WebAssembly.Module(
  fs.readFileSync(path.join(__dirname, 'target/shadow.wasm')))).exports;
function view() {
  const p = wasm.view();
  return new Float32Array(wasm.memory.buffer, p, 6848);
}

function run(yard, policy, at = 0) {
  const watch = new CarrierWatch();
  const plan = [];
  wasm.begin(yard - 1);
  let contact, reason, nest = 0, endWatch;
  let s = view();
  while (!s[2] && s[30] < 9000) {
    const t = s[30];
    if (s[31] >= 0 && !nest) nest = t;
    const opportunity = !contact && !nest && t <= 1200 && t % 60 === 0 && watch.available(s);
    if (opportunity) {
      contact = { at:t, yard, sugar:s[3], protein:s[4], x:s[296], y:s[297], plan:plan.slice() };
      if (policy === 'watch') {
        assert.equal(at, t);
        assert(watch.start(s));
      }
    }
    let x = -1, y = -1, a = 0;
    if (t === 0) [x,y] = [1800,1200];
    else if (t % 60 === 0) {
      const cmd = wasm.proposed();
      x = Number(cmd & 8191n) - 1;
      y = Number((cmd >> 13n) & 8191n) - 1;
      a = Number(cmd >> 26n);
    }
    if (watch.active) {
      [x,y] = watch.next(s) || [-1,-1];
    }
    if (x >= 0 || a) plan.push([t,x,y,a]);
    wasm.advance(x,y,a);
    if ((t + 1) % 60 !== 0 && !watch.active) {
      // Finish the two-second block with no new orders. Terminal worlds ignore waits.
      for (let j = t + 1; j % 60; ++j) wasm.advance(-1,-1,0);
    }
    s = view();
    if (watch.active) watch.observe(s);
    if (watch.reason && !reason) { reason = watch.reason; endWatch = s[30]; }
    if (!contact && (s[30] > 1200 || nest)) return null;
  }
  return { contact, endWatch, reason, nest, result:s[2], end:s[30], plan };
}
// Independently replay both complete input tapes in the shipping skirmish Wasm.
// Include the wait ticks between decisions and fail if the finish moved.
function verify(w, yard, branch) {
  w.reset_skirmish(yard - 1);
  let next = 0;
  for (let t = 0; t < branch.end; t++) {
    const cmd = branch.plan[next];
    if (cmd && cmd[0] === t) {
      w.step_skirmish(cmd[1], cmd[2], cmd[3]);
      next++;
    } else w.step_skirmish(-1, -1, 0);
  }
  assert.equal(next, branch.plan.length);
  const ptr = w.snapshot();
  const s = new Float32Array(w.memory.buffer, ptr, 6848);
  assert.equal(s[30], branch.end);
  assert.equal(s[2], branch.result);
}
const live = new WebAssembly.Instance(new WebAssembly.Module(
  fs.readFileSync(path.join(__dirname, 'target/skirmish.wasm')))).exports;
const first = Number(process.argv[2] || 1);
const count = Number(process.argv[3] || 1);
for (let yard = first; yard < first+count; yard++) {
  const control = run(yard, 'control');
  if (!control) continue;
  const track = run(yard, 'watch', control.contact.at);
  assert.deepEqual(track.contact, control.contact);
  verify(live, yard, track);
  verify(live, yard, control);
  const {contact, ...follow} = track;
  const {contact: _, ...stay} = control;
  if (count === 1) console.log(JSON.stringify({contact,follow,stay}));
  else {
    const {at,sugar,protein} = contact;
    console.log([yard,at,sugar,protein,track.reason,track.endWatch,track.nest,control.nest,
      track.result,control.result,track.end,control.end].join(','));
  }
}
