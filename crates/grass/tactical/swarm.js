// Transparent Grass layer. Two instanced profiles, one floating-point pose texture,
// a projected shadow pass and a depth-tested cuticle pass. Coordinates in the
// shared worker study are mm. World positions in the Grass ABI are screen-down.
function createSwarm(canvas, sunlight) {
  'use strict';
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) throw new Error('Worker rendering requires WebGL 2');

  const vertex = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 point;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec2 part;
    uniform highp sampler2D pose;
    uniform int firstRow;
    uniform vec3 camera;
    uniform bool shadowPass;
    out vec3 N, local;
    out vec2 ground;
    flat out vec3 info;
    vec4 readAt(int i) { return texelFetch(pose, ivec2(i, firstRow + gl_InstanceID), 0); }
    void main() {
      vec4 origin = readAt(0), style = readAt(1);
      mat2 rotate = mat2(origin.z, origin.w, -origin.w, origin.z);
      vec3 p = point, n = normal;
      int link = int(part.y);
      if (part.x == 9.) {
        // A soft patch under the tarsus, aligned from ankle to toe. These
        // quads live only in the shadow pass. No offset from the sun.
        vec3 ankle = readAt(link).xyz, toe = readAt(link+2).xyz;
        vec2 axis = toe.xy - ankle.xy;
        vec2 side = normalize(vec2(-axis.y, axis.x));
        float radius = .11 + .08 / camera.z;
        p = vec3(mix(ankle.xy, toe.xy, .5 + .75*point.x) + side*radius*point.y, 0.);
        local = vec3(point.xy, toe.z);
      } else if (link > 0) {
        vec3 a = readAt(link).xyz, b = readAt(link+1).xyz;
        vec3 axis = b-a;
        float invLength = inversesqrt(dot(axis, axis));
        vec3 u = axis * invLength, v = normalize(vec3(-u.y, u.x, 0));
        mat3 basis = mat3(u, v, cross(u,v));
        // Preserve narrow distal segments at map scale.
        float width = 1.0 + .47 / camera.z;
        p = mix(a, b, point.x) + basis * vec3(0, point.yz * width);
        // Loft normals use a unit axial span. Apply the inverse transpose
        // of the link stretch and screen-dependent widening before shading.
        n = basis * vec3(normal.x * width * invLength, normal.yz);
      }
      info = vec3(part.x, style.x, style.y);
      if (part.x == 6.) {
        if (style.y == 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
        // A translucent-looking amber drop or a more irregular protein chip.
        if (style.y > 1.5) {
          p *= vec3(1.14, .84, .93);
          p.y += p.x*.29;
          p.x += abs(p.y)*.24;
        }
        p = vec3(1.881, 0., .71) + p * style.z;
      }
      if (part.x != 9.) local = p;
      N = vec3(rotate * n.xy, n.z);
      const vec2 offset = vec2(-.956, 1.);
      vec2 where = rotate * p.xy;
      // Sample the caster, not its displaced shadow. The two passes must
      // meet the same edge of a blade of grass, even while the camera pans.
      ground = (origin.xy + 6. * where) / vec2(1200., 800.);
      // Ease the soft body contact patch toward the projected silhouette.
      if (shadowPass) where += offset * (part.x == 8. ? .18 : .78 * p.z);
      vec2 screen = ((origin.xy + 6. * where) - camera.xy) * camera.z;
      gl_Position = vec4(screen / vec2(600., -400.) + vec2(-1., 1.), .85 - p.z * .76, 1.);
    }`;
  const fragment = `#version 300 es
    precision highp float;
    in vec3 N, local;
    in vec2 ground;
    uniform sampler2D irradiance;
    flat in vec3 info;
    uniform bool shadowPass;
    out vec4 color;
    float blob(vec2 p, vec2 axes) {
      float d = length(p / axes);
      return 1. - smoothstep(.47, 1.28, d);
    }
    void main() {
      int part = int(info.x);
      float direct = texture(irradiance, ground).r;
      if (shadowPass) {
        // The occlusion under the ant and soft edges supplement the actual
        // projected geometry. MAX blending avoids darkening through every limb.
        float facing = abs(dot(normalize(N), normalize(vec3(.65,-.68,.68))));
        float a = (.15 + .205*smoothstep(.0, .65, facing)) * direct;
        // Thin elevated limbs cast a fainter shadow than grounded legs.
        if (part == 4) {
          a *= 1. - .24 * smoothstep(.21,1.22,local.z);
          a += .23 * (1. - smoothstep(.02,.36,local.z));
        }
        if (part == 9) {
          // Fade with the swing, leaving the ordinary cast shadow in flight.
          float contact = 1. - smoothstep(.015,.18,local.z);
          float weight = max(0., 1. - dot(local.xy, local.xy));
          a = .49 * contact * weight * weight;
        }
        if (part == 8) {
          // Keep a soft, tight contact patch directly under the body. The
          // cast silhouette comes only from the articulated meshes.
          float rear = info.y > .5 ? 1.88 : 1.47;
          float contact = max(blob(local.xy+vec2(rear,0.),vec2(.96,.59)),
                              blob(local.xy-vec2(.66,0.),vec2(1.26,.52)));
          a = .298*contact;
        }
        color = vec4(.125,.061,.032,1.) * a;
        return;
      }
      vec3 n = normalize(N);
      vec3 light = normalize(vec3(.65,-.68,.68));
      vec3 halfway = normalize(light + vec3(0.,0.,1.));
      float sun = max(0.,dot(n,light));
      float fresnel = pow(1. - abs(n.z), 3.);
      float sheen = max(0., dot(n,halfway));
      // Small surface variation tied to the shell, with less contrast
      // when the camera cannot resolve the pattern.
      vec3 cell = fract(floor(local * 41.) * vec3(.1031,.1030,.0973));
      cell += dot(cell, cell.yxz + 33.33);
      float grain = fract((cell.x + cell.y) * cell.z);
      float detail = 1. - smoothstep(.016, .11, fwidth(local.x) + fwidth(local.y));
      grain = mix(.5,grain,detail);
      bool red = info.y > .5;
      vec3 base = red ? vec3(.662,.29,.116) : vec3(.159,.119,.091);
      float gloss = red ? .58 : .65;
      float sky = .61;
      if (part == 1) {
        // Gaster plates meet in fine, overlapping transverse lips.
        float f = fract((local.x - .22*local.y*local.y + .02) * 2.91);
        base = red ? vec3(.366,.139,.068) : vec3(.109,.086,.074);
        gloss = red ? .92 : .77;
        sky = .76;
        base *= (.87 + .13*smoothstep(.0,.14,f));
        base += vec3(.079,.055,.032)*smoothstep(.81,.98,f);
      } else if (part == 2) {
        base = red ? vec3(.498,.187,.068) : vec3(.128,.096,.078);
        gloss = red ? .52 : .58;
      } else if (part == 3) {
        base = vec3(.066,.046,.038);
        gloss = 1.34;
      } else if (part == 4 || part == 5) {
        base = red ? vec3(.602,.262,.109) : vec3(.212,.114,.067);
        gloss = .35;
        sky = .33;
      } else if (part == 6) {
        base = info.z < 1.5 ? vec3(1.,.666,.057) : vec3(.98,.415,.339);
        gloss = 1.28;
      }
      // Warm sun, broad cool sky reflection, sand bounce and a polished glint.
      vec3 c = base * (.33 + .79*sun*direct + .14*n.z);
      // Cool open-sky fill retains the shell and cargo cues in penumbra.
      c += (1.-direct) * ((red || part == 6 ? .42 : .10) * base
                         + vec3(.013,.02,.03)) * max(0.,n.z);
      c += vec3(.086,.047,.021) * (1.-sun) * (1.-abs(n.z));
      c += vec3(.173,.204,.239) * pow(max(dot(n,normalize(vec3(-.18,.48,.92))),0.),14.) * sky;
      c += vec3(1.,.886,.678)*direct*gloss*(.215*pow(sheen,13.) + .82*pow(sheen,71.));
      // The darker shell still catches the sky in open shade.
      c += (1.-direct) * vec3(.43,.49,.58) * gloss * pow(sheen, 16.);
      c += vec3(.22,.212,.20)*fresnel;
      if (!red && (part == 0 || part == 2)) {
        float edge = max(dot(n,normalize(vec3(-.19,.57,.80))),0.);
        c += vec3(.114,.136,.16) * pow(edge, 8.);
      }
      c *= (.932 + .136*grain) * (.65 + .35*smoothstep(.02,.82,local.z));
      color = vec4(c,1.);
    }`;

  const vertices = [],
    indices = [];
  // Rows are [x, half-width, half-depth, centre-z, centre-y]. Dynamic
  // links use x as fractional distance along an articulated bone instead.
  function loft(mat, link, rows, sides = 12) {
    for (let i = 0; i < rows.length; i++) {
      const [x, y, z, cz = 0, cy = 0] = rows[i];
      const a = rows[Math.max(i - 1, 0)],
        b = rows[Math.min(i + 1, rows.length - 1)];
      const start = vertices.length / 8;
      for (let j = 0; j < sides; j++) {
        const theta = (Math.PI * 2 * j) / sides,
          c = Math.cos(theta),
          s = Math.sin(theta);
        const ny = c * z,
          nz = s * y;
        const nx =
          -(
            ((b[1] - a[1]) * c + (b[4] || 0) - (a[4] || 0)) * ny +
            ((b[2] - a[2]) * s + (b[3] || 0) - (a[3] || 0)) * nz
          ) /
          (b[0] - a[0]);
        const d = Math.hypot(nx, ny, nz);
        vertices.push(x, y * c + cy, z * s + cz, nx / d, ny / d, nz / d, mat, link);
        if (i) {
          const u = start + j,
            v = start + ((j + 1) % sides);
          indices.push(u - sides, v - sides, v, u - sides, v, u);
        }
      }
    }
  }
  function oval(mat, x, y, z, rx, ry, rz, n = 8) {
    loft(
      mat,
      0,
      Array.from({ length: n + 1 }, (_, i) => {
        const a = (i / n - 0.5) * 3.117;
        return [x + rx * Math.sin(a), ry * Math.cos(a), rz * Math.cos(a), z, y];
      }),
      n + 2,
    );
  }
  // Profiles reduced from worker/body.py and worker/head.py.
  loft(
    1,
    0,
    [
      [-2.29, 0.018, 0.018, 0.742],
      [-2.19, 0.316, 0.247, 0.83],
      [-2.01, 0.488, 0.397, 0.877],
      [-1.77, 0.53, 0.48, 0.92],
      [-1.48, 0.595, 0.531, 0.96],
      [-1.23, 0.58, 0.503, 0.965],
      [-0.99, 0.46, 0.411, 0.97],
      [-0.84, 0.263, 0.253, 0.91],
      [-0.78, 0.015, 0.015, 0.86],
    ],
    22,
  );
  // One narrow, upright petiolar scale, with the stalk below it.
  loft(0, 0, [
    [-.866, .036, .049, .834],
    [-.769, .072, .055, .832],
    [-.733, .121, .161, .932],
    [-.687, .141, .184, .95],
    [-.643, .119, .147, .925],
    [-.61, .073, .064, .84],
    [-.498, .048, .055, .836],
  ], 8);
  // Antscan 11-32 and 10-19 differ in eye prominence. Keep the black eye
  // nearly flush with the cheek and let the rounder red eye stand proud.
  // Match widths at the eye and 0.15 mm behind it in this overhead view.
  for (const sign of [-1, 1]) oval(3, 1.062, sign * .421, 1.082, .141, .062, .104, 6);
  const black = indices.splice(0);
  loft(0, 0, [
    [-0.6, 0.024, 0.048, 0.84],
    [-0.47, 0.212, 0.205, 0.843],
    [-0.32, 0.26, 0.274, 0.858],
    [-0.21, 0.216, 0.229, 0.842],
    [-0.055, 0.254, 0.307, 0.881],
    [0.117, 0.25, 0.299, 0.924],
    [0.31, 0.325, 0.331, 0.941],
    [0.48, 0.27, 0.294, 0.931],
    [0.642, 0.039, 0.072, 0.95],
  ]);
  const trunk = indices.splice(0);

  // Red worker study. Make room behind the hind coxae for a stalked
  // petiole and a round postpetiole. These are artistic proportions.
  loft(1, 0, [
    [-2.68, .015, .016, .79],
    [-2.57, .23, .22, .86],
    [-2.34, .382, .342, .90],
    [-2.06, .442, .416, .92],
    [-1.81, .439, .421, .937],
    [-1.57, .38, .35, .94],
    [-1.38, .216, .22, .937],
    [-1.31, .064, .074, .912],
  ], 22);
  loft(0, 0, [
    [-1.41, .074, .086, .911],
    [-1.34, .154, .149, .943],
    [-1.26, .191, .192, .945],
    [-1.18, .173, .174, .94],
    [-1.1, .115, .12, .923],
    [-1.049, .069, .073, .91],
    [-1.001, .107, .13, .925],
    [-.933, .143, .172, .953],
    [-.862, .138, .17, .949],
    [-.814, .109, .145, .914],
    [-.748, .075, .085, .828],
    [-.64, .066, .071, .8],
    [-.5, .078, .075, .817],
  ], 10);
  for (const sign of [-1, 1]) {
    oval(3, 1.062, sign * .444, 1.052, .117, .101, .115, 6);
    // Paired propodeal spines angle out and back, above the rear legs.
    loft(0, 0, [
      [-.799, .009, .01, 1.164, sign * .334],
      [-.595, .053, .063, 1.078, sign * .232],
      [-.42, .083, .104, .969, sign * .157],
      [-.33, .044, .062, .923, sign * .133],
    ], 8);
  }
  const red = indices.splice(0);
  loft(
    2,
    0,
    [
      [0.565, 0.019, 0.018, 0.981],
      [0.645, 0.32, 0.245, 0.986],
      [0.778, 0.45, 0.349, 0.975],
      [0.912, 0.486, 0.393, 0.951],
      [1.062, 0.461, 0.4, 0.917],
      [1.26, 0.414, 0.372, 0.864],
      [1.41, 0.357, 0.298, 0.806],
      [1.496, 0.221, 0.164, 0.784],
      [1.54, 0.026, 0.08, 0.766],
    ],
    20,
  );
  for (const sign of [-1, 1]) {
    loft(
      5,
      0,
      [
        [1.35, 0.06, 0.071, 0.707, 0.18 * sign],
        [1.509, 0.097, 0.087, 0.723, 0.163 * sign],
        [1.662, 0.049, 0.06, 0.714, 0.092 * sign],
        [1.712, 0.007, 0.01, 0.709, 0.021 * sign],
      ],
      7,
    );
  }
  oval(6, 0, 0, 0, 0.293, 0.26, 0.234);
  const link = (slot, profile, sides = 6) =>
    loft(4, slot, profile.map(([x, width, depth = width, rise = 0]) => [x, width, depth, rise]), sides);
  for (let i = 0; i < 6; i++) {
    const slot = 2 + i * 6;
    // Spend the femur's radial detail along its length. Flatten its sides,
    // bow the upper edge and seat the narrow tibia inside the rounded knee.
    // Keep the same ankle and toe positions as the tripod solver.
    // Embed the broad coxae under the trunk and narrow the exposed
    // sockets toward the femur. Rear coxae are longer and more swept.
    const pair = i % 3;
    link(slot, [
      [-0.17, 0.064, 0.072],
      [0.23 + pair * 0.045, 0.092 + pair * 0.008, 0.113, 0.012],
      [0.72, 0.063 + pair * 0.006, 0.073, 0.006],
      [1.06, 0.041, 0.044],
    ], 5);
    link(slot + 1, [
      [-0.035, 0.046],
      [0.31, 0.078, 0.096, 0.022],
      [0.77, 0.058, 0.07, 0.012],
      [0.99, 0.052, 0.053],
      [1.054, 0.015],
    ], 5);
    link(slot + 2, [
      [-0.02, 0.04],
      [0.16, 0.036, 0.04, -0.008],
      [0.9, 0.052, 0.054, 0.01],
      [1.02, 0.036],
    ], 4);
    link(slot + 3, [
      [-0.06, 0.035],
      [1.05, 0.026],
    ], 4);
    link(slot + 4, [
      [-0.06, 0.029],
      [1.01, 0.013],
    ], 4);
  }
  for (const first of [38, 42]) {
    link(first, [
      [-0.02, 0.032],
      [1.03, 0.042],
    ]);
    link(first + 1, [
      [-0.04, 0.031],
      [1.05, 0.033],
    ]);
    link(first + 2, [
      [-0.05, 0.033],
      [0.74, 0.042],
      [1.025, 0.021],
    ]);
  }
  // Head capsules, trunks, rigged limbs and cargo share vertices. Each contiguous
  // index range ends with shadow-only body and tarsal contact quads.
  const shared = indices.splice(0), quad = vertices.length / 8;
  for (const [x, y] of [
    [-4, -3],
    [4, -3],
    [4, 3],
    [-4, 3],
  ])
    vertices.push(x, y, 0, 0, 0, 1, 8, 0);
  for (let i = 0; i < 6; i++) {
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
      vertices.push(x, y, 0, 0, 0, 1, 9, 5 + i * 6);
  }
  const contact = [];
  for (let k = quad; k < vertices.length / 8; k += 4)
    contact.push(k, k + 1, k + 2, k, k + 2, k + 3);
  const profiles = [black, red].map((body) => {
    const offset = indices.length * Uint16Array.BYTES_PER_ELEMENT;
    indices.push(...body, ...trunk, ...shared);
    indices.push(...contact);
    return { offset, solid: body.length + trunk.length + shared.length };
  });

  // One row per visible ant, up to the ABI maximum of 32 per side.
  const width = 46,
    data = new Float32Array(64 * width * 4);
  const history = Array.from({ length: 64 }, (_, i) => ({ time: -1, distance: i * 0.373 }));
  const pairs = [
    [0.38, 0.515, 0.434, 0.745, 0.755, 1.18, 1.056, 0.47, 0.91, 0.41, 0.97],
    [-0.04, -0.035, 0.445, 0.835, 0.835, -0.12, 1.48, -0.3, -0.39, 0.92, 1.03],
    [-0.31, -0.463, 0.446, 1.012, 0.996, -1.485, 1.124, -0.44, -0.94, 0.34, 1.23],
  ];
  function joint(k, x, y, z, w = 0) {
    data[k] = x;
    data[k + 1] = y;
    data[k + 2] = z;
    data[k + 3] = w;
  }
  const quietAntennae = typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)');

  // A fast reach, a slower return, then a still interval. Pose is a function
  // of game time and this frame alone, including when rewinding or paused.
  function probe(cycle) {
    const u = cycle - Math.floor(cycle);
    if (u >= 0.66) return 0;
    const f = u < 0.25 ? u / 0.25 : (0.66 - u) / 0.41;
    return f * f * (3 - 2 * f);
  }

  // Small bilateral turn toward a nearby body in front of the worker.
  // Inspect only the visible surface poses supplied by the client. Use a
  // soft boundary and blend groups without locking on to packed Yard IDs.
  function neighborTurn(s, offset, x, y, cos, sin, magnification) {
    let weight = 0.25, across = 0;
    for (let base = 0; base <= 360; base += 360) {
      const end = base + 104 + Math.min(32, s[base + 9]) * 8;
      for (let r = base + 104; r < end; r += 8) {
        if (r === offset || s[r + 5] === 3) continue;
        // At whole-yard zoom the client enlarges workers around their
        // midpoints. Undo that enlargement for sensing distance only.
        let dx = s[r] - x, dy = s[r + 1] - y;
        if (magnification !== 1) {
          const shift = (magnification - 1) * 1.74;
          dx = dx * magnification - shift * (Math.cos(s[r + 2]) - cos);
          dy = dy * magnification - shift * (Math.sin(s[r + 2]) - sin);
        }
        const forward = dx * cos + dy * sin - 18;
        const lateral = dy * cos - dx * sin;
        const falloff = 1 - (forward * forward + lateral * lateral) / (18 * 18);
        if (falloff <= 0) continue;
        weight += falloff * falloff;
        across += falloff * falloff * lateral;
      }
    }
    return across * 0.04 / weight;
  }

  function worker(row, side, i, s, offset, magnification) {
    const x = s[offset],
      y = s[offset + 1],
      angle = s[offset + 2],
      t = s[0];
    const id = side * 32 + i,
      prev = history[id],
      index = row * width * 4;
    const moving = s[offset + 5] === 1 || s[offset + 5] === 2 || !!s.walking?.[offset];
    if (t !== prev.time) {
      const travel = Math.hypot(x - prev.x, y - prev.y);
      // At 30 Hz the fast Grass scout would alias with the studio slow gait.
      // Use a longer step at RTS speed, locked to distance rather than wall time.
      if (t < prev.time || prev.time < 0 || t - prev.time > 0.5) prev.distance = id * 0.373;
      else if (moving) prev.distance += travel / 11.1;
      prev.x = x;
      prev.y = y;
      prev.time = t;
    }
    const load = s[offset + 3];
    joint(index, x, y, Math.cos(angle), Math.sin(angle));
    joint(index + 4, side, load ? (s[offset + 4] < 2 ? 1 : 2) : 0, 0.94 + 0.16 * load);
    for (let j = 0; j < 6; j++) {
      const k = index + 8 + j * 24,
        sign = j < 3 ? 1 : -1;
      const [base, hx, hy, fem, tib, ax, ay, twist, tx, ty, foot] = pairs[j % 3];
      // Same paired tripod and two-link sphere intersection as worker/legs.py.
      const p = ((moving ? prev.distance : 0) + 0.04 + (j % 2) * 0.5) % 1;
      const u = Math.max(0, (p - 0.58) / 0.42),
        lift = (4 * u * (1 - u)) ** 3;
      const fx = ax + 1.85 * (0.29 - p + u ** 3 * (10 + u * (-15 + 6 * u)));
      const fy = ay + 0.046 * lift,
        fz = 0.039 + 0.158 * foot + 0.166 * lift;
      const dx = fx - hx,
        dy = fy - hy,
        dz = fz - 0.509;
      const flat = Math.hypot(dx, dy),
        len = Math.hypot(flat, dz);
      const along = (len * len + fem * fem - tib * tib) / (2 * len);
      const high = Math.sqrt(Math.max(0, fem * fem - along * along));
      const slide = along / len - (high * Math.cos(twist) * dz) / (len * flat);
      const turn = (high * Math.sin(twist)) / flat;
      joint(k, base, sign * 0.15, 0.71);
      joint(k + 4, hx, sign * hy, 0.509);
      joint(
        k + 8,
        hx + dx * slide - dy * turn,
        sign * (hy + dy * slide + dx * turn),
        0.509 + (dz * along + flat * high * Math.cos(twist)) / len,
      );
      joint(k + 12, fx, sign * fy, fz);
      joint(k + 16, fx + tx * 0.245 * foot, sign * (fy + ty * 0.245 * foot), fz - 0.128 * foot);
      joint(k + 20, fx + tx * 0.566 * foot, sign * (fy + ty * 0.566 * foot), 0.013 + 0.166 * lift);
    }
    const still = quietAntennae.matches;
    const turn = still ? 0 : neighborTurn(s, offset, x, y, data[index + 2], data[index + 3], magnification);
    // Grass has a mission number and stable worker IDs. Yard projects only
    // visible rivals into compact slots. Seed those by heading, never by slot.
    const phase = side && !s[20] ? 0.37 + 0.11 * Math.sin(angle) : id * 0.381966;
    const returning = s[offset + 5] === 2;
    for (let j = 0; j < 2; j++) {
      const sign = j ? -1 : 1,
        k = index + 152 + j * 16;
      // Offset each side's rhythm. The flagellum trails the scape, then
      // dips at full extension. Keep the two tips clear of returning loads.
      const cycle = t * (j ? 1.19 : 1.33) + phase + j * 0.43;
      const reach = still ? 0 : probe(cycle);
      const tip = still ? 0 : probe(cycle - 0.085);
      const a = 1.04 - (returning ? 0.16 : 0.38) * reach + sign * 0.3 * turn;
      const b = 0.31 - (returning ? 0.28 : 0.53) * tip + sign * turn;
      const c = b - 0.19 + 0.17 * (reach - tip);
      const dip = (returning ? 0.10 : moving ? 0.24 : 0.33) * tip;
      // Three rigid links. Lower the tip by pitching the two distal links.
      const ex = 1.335 + 0.935 * Math.cos(a),
        ey = 0.175 + 0.935 * Math.sin(a);
      const z1 = 0.058 - dip, z2 = -0.108 - dip;
      const span1 = Math.sqrt(0.458 ** 2 - z1 ** 2);
      const span2 = Math.sqrt(0.466 ** 2 - z2 ** 2);
      const mx = ex + span1 * Math.cos(b), my = ey + span1 * Math.sin(b);
      joint(k, 1.335, sign * 0.175, 1.04);
      joint(k + 4, ex, sign * ey, 1.2);
      joint(k + 8, mx, sign * my, 1.2 + z1);
      joint(k + 12, mx + span2 * Math.cos(c), sign * (my + span2 * Math.sin(c)), 1.2 + z1 + z2);
    }
  }

  let vao,
    program,
    texture,
    camera,
    firstRow,
    shadowPass,
    lost = false;
  function initialize() {
    program = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    camera = gl.getUniformLocation(program, 'camera');
    firstRow = gl.getUniformLocation(program, 'firstRow');
    shadowPass = gl.getUniformLocation(program, 'shadowPass');
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 32, 12 * i);
    }
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, 64);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    // One static world-space sun map. Other boards have no matching
    // geometry and use a neutral white texel, never the meadow's shadows.
    if (sunlight && sunlight.length !== 300 * 200) throw Error('Invalid sunlight map');
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, sunlight ? 300 : 1, sunlight ? 200 : 1,
      0, gl.RED, gl.UNSIGNED_BYTE, sunlight || new Uint8Array([255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, 'irradiance'), 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.clearColor(0, 0, 0, 0);
    // WebGL reports failed allocations through its error flag, not exceptions.
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error('Worker setup failed with WebGL error ' + error);
  }
  function batches(blackCount, count, extra) {
    for (let side = 0; side < profiles.length; side++) {
      const size = side ? count - blackCount : blackCount;
      if (!size) continue;
      const { solid, offset } = profiles[side];
      gl.uniform1i(firstRow, side ? blackCount : 0);
      gl.drawElementsInstanced(gl.TRIANGLES, solid + extra, gl.UNSIGNED_SHORT, offset, size);
    }
  }
  function draw(s, left = 0, top = 0, zoom = 1, magnification = 1) {
    if (lost || gl.isContextLost()) return;
    let count = 0, blackCount = 0;
    for (let side = 0; side < 2; side++) {
      const base = side * 360;
      for (let i = 0; i < Math.min(32, s[base + 9]); i++) {
        const r = base + 104 + i * 8;
        if (
          s[r + 5] === 3 ||
          s[r] < left - 30 ||
          s[r] > left + 1200 / zoom + 30 ||
          s[r + 1] < top - 30 ||
          s[r + 1] > top + 800 / zoom + 30
        )
          continue;
        worker(count++, side, i, s, r, magnification);
      }
      if (!side) blackCount = count;
    }
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!count) return;
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, count, gl.RGBA, gl.FLOAT, data);
    gl.uniform3f(camera, left, top, zoom);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.uniform1i(shadowPass, 1);
    batches(blackCount, count, contact.length);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1i(shadowPass, 0);
    batches(blackCount, count, 0);
  }
  initialize();
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try {
      initialize();
      lost = false;
    } catch (error) {
      lost = true;
      console.warn('Using the Canvas workers.', error);
    }
  });
  return {
    draw,
    get ready() {
      return !lost && !gl.isContextLost();
    },
  };
}
