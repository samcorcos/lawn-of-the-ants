'use strict';
// node anatomy.cjs [path/to/swarm.js]
// Capture the mesh uploads and one standing pose per species. No GPU required.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const source = readFileSync(process.argv[2] || join(__dirname, 'swarm.js'), 'utf8');
const draws = [];
let vertices, indices, pose, stride;
const gl = new Proxy({
  NO_ERROR: 0, getError: () => 0, isContextLost: () => false,
  getProgramParameter: () => true, getShaderParameter: () => true,
  bufferData(target, data) {
    if (data instanceof Float32Array) vertices = data;
    if (data instanceof Uint16Array) indices = data;
  },
  texSubImage2D(...args) { stride = args[4] * 4; pose = args.at(-1); },
  drawElementsInstanced(mode, count, type, offset) {
    const first = offset / indices.BYTES_PER_ELEMENT;
    draws.push(indices.subarray(first, first + count));
  },
}, { get: (obj, key) => obj[key] ?? (() => {}) });

const swarm = Function(source + '\nreturn createSwarm;')()({
  getContext: () => gl, addEventListener() {},
});
const state = new Float32Array(720);
state[9] = state[369] = 1;
swarm.draw(state);
assert(vertices.every(Number.isFinite) && pose.every(Number.isFinite));
assert(indices.every(i => i < vertices.length / 8));

// A vertical ray through the hip must meet trunk triangles above and below it.
function inside(trunk, [x, y, z]) {
  let above = false, below = false;
  for (const [a, b, c] of trunk) {
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1];
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-10) continue;
    const r = ((x - a[0]) * vy - (y - a[1]) * vx) / det;
    const s = ((y - a[1]) * ux - (x - a[0]) * uy) / det;
    if (r < 0 || s < 0 || r + s > 1) continue;
    const hit = a[2] * (1 - r - s) + b[2] * r + c[2] * s;
    above ||= hit > z;
    below ||= hit < z;
  }
  return above && below;
}

// The final two batches are the solid profiles, excluding the shadow quads.
assert(draws.length >= 2);
for (const [species, batch] of draws.slice(-2).entries()) {
  const points = Array.from(batch, i => vertices.subarray(i * 8, i * 8 + 8));
  const trunk = [];
  for (let i = 0; i < points.length; i += 3) {
    if (points[i][6] === 0) trunk.push(points.slice(i, i + 3));
  }
  for (let leg = 0; leg < 6; leg++) {
    const link = 2 + leg * 6;
    const offset = species * stride + link * 4;
    const base = points.filter(p => p[7] === link);
    assert(inside(trunk, pose.subarray(offset, offset + 3)), `Detached hip ${species}/${leg}`);
    assert(base.some(p => p[0] < 0) && base.some(p => p[0] > 1), 'Coxa must overlap both joints');
  }

  // Antscan 11-32 and 10-19. Compare each eye with its cheek 0.15 mm behind it.
  const head = points.filter(p => p[6] === 2);
  for (const sign of [-1, 1]) {
    const eye = points.filter(p => p[6] === 3 && sign * p[1] > 0)
      .reduce((a, b) => sign * a[1] > sign * b[1] ? a : b);
    const x = eye[0] - 0.15;
    const left = Math.max(...head.map(p => p[0]).filter(u => u <= x));
    const right = Math.min(...head.map(p => p[0]).filter(u => u >= x));
    const cheek = u => Math.max(...head.filter(p => p[0] === u).map(p => sign * p[1]));
    const t = left === right ? 0 : (x - left) / (right - left);
    const ratio = sign * eye[1] / ((1 - t) * cheek(left) + t * cheek(right));
    assert(Math.abs(ratio - [0.993, 1.120][species]) < 0.02, `Eye prominence ${species}/${sign}: ${ratio}`);
  }
}
console.log('PASS · finite worker meshes, 12 embedded hips and four eye profiles');
