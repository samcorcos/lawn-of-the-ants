// Adapts the public Frontier view to the Grass worker mesh. Like Yard, this
// board has its own terrain, so the Grass sunlight texture does not apply.
function makeActors(board) {
  const layer = document.createElement('canvas');
  let swarm;
  if (!new URLSearchParams(location.search).has('canvas')) {
    try {
      // Avoid reallocating a default-sized drawing buffer on the first draw.
      layer.width = board.width;
      layer.height = board.height;
      swarm = createSwarm(layer);
    } catch (error) {
      console.warn('Using Canvas workers.', error);
    }
  }

  const poses = new Float32Array(720);
  poses[9] = poses[369] = 7;
  const allies = Array(7),
    rivals = Array(7),
    history = Array(7);
  const mode = () => (swarm?.ready ? 'webgl2' : 'canvas');
  const slot = (red, id) => (red ? 464 : 104) + 8 * id;

  // The scout has a separate report. Worker slots are packed after sight
  // filtering. A cluster can move only if the old and new neighborhoods each
  // have one occupied point with the same count. Reject joins and crossings.
  let report;
  const same = (a, b) => a?.[0] === b?.[0] && a?.[1] === b?.[1];
  function nearby(points, p, scout) {
    // Both endpoints are rounded to pixels. Remove at most one pixel per
    // axis when checking the 30 Hz travel bound from world.rs and labor.rs.
    const limit = (scout ? 160 : 112) / 30;
    const hits = points.filter(
      (q, i) =>
        q &&
        (i === 0) === scout &&
        Math.hypot(Math.max(0, Math.abs(p[0] - q[0]) - 1), Math.max(0, Math.abs(p[1] - q[1]) - 1)) <= limit,
    );
    return hits.length && hits.every((q) => same(q, hits[0])) ? hits : null;
  }
  function observe(tick, points) {
    if (tick === report?.tick && points.every((p, i) => same(p, report.points[i]))) return;
    const headings = points.map((p, i) => {
      if (!p || !report || tick !== report.tick + 1) return null;
      const from = nearby(report.points, p, i === 0);
      if (!from || same(p, from[0])) return null;
      const to = nearby(points, from[0], i === 0);
      // The mesh advances its stride by distance in each draw slot. On a
      // repack, let the new row settle before advancing it from a stale pose.
      if (to?.length !== from.length || !same(from[0], report.points[i])) return null;
      return Math.atan2(p[1] - from[0][1], p[0] - from[0][0]);
    });
    report = { tick, points: points.map((p) => p && p.slice()), headings };
  }

  const samples = Array(14);
  let blending = false,
    visualTick = 0;

  // A whole party can occupy the same simulation point. Leave the scout on
  // its exact point and give overlapping workers separate, selectable places.
  // A nurse leaves a hole in the party rather than renumbering the others.
  function project(s, size, phase, issued) {
    blending = false;
    // Do not wind the stride clock back on resume.
    visualTick = Math.min(s.tick, Math.max(visualTick, s.tick + phase - 1));
    poses[0] = visualTick / 30;
    observe(s.tick, s.enemy);
    // Only explicit movement recipients snap. Staffing and payment commands
    // have no chosen body. Never snap a rival because of a local order.
    const [kind, mask] = issued || [];
    const direct = kind === 1 ? 1 : kind === 4 || kind === 5 ? mask << 1 : 0;
    const forward = s.home[0] < 1800 ? 1 : -1;
    const bearing = forward === 1 ? 0 : Math.PI;
    const nurses = s.sites.reduce((mask, site) => mask | (site?.nurse ? 1 << site.nurse : 0), 0);
    for (const red of [false, true]) {
      const centers = red ? rivals : allies;
      for (let id = 0; id < 7; id++) {
        const p = slot(red, id);
        const index = red ? id + 7 : id;
        const worker = !red && id ? s.workers[id - 1] : null;
        const pos = red ? s.enemy[id] : id ? worker && [worker.x, worker.y] : s.scout;
        if (!pos || (!red && nurses & (1 << id))) {
          centers[id] = null;
          samples[index] = null;
          poses[p + 5] = 3; // Skip before posing or sensing.
          if (!red) history[id] = null;
          continue;
        }
        const [x, y] = pos;
        let cx = x,
          cy = y,
          angle = bearing,
          moving = false;
        const loaded = !red && (id ? worker.loaded : s.cargo);
        if (id) {
          // Fan out a marching party even between chambers. Use the current
          // local count for packed rivals, stable seats for our own party.
          const home = red ? 0 : Math.max(0, 1 - Math.hypot(x - s.home[0], y - s.home[1]) / (120 * size));
          let spread = 0,
            rank = red ? 0 : id - 1;
          for (let k = 1; k < 7; k++) {
            if (k === id || (!red && nurses & (1 << k))) continue;
            const other = red ? s.enemy[k] : s.workers[k - 1];
            if (!other) continue;
            const dx = (red ? other[0] : other.x) - x;
            const dy = (red ? other[1] : other.y) - y;
            const weight = 1 - Math.hypot(dx, dy) / (24 * size);
            spread = Math.max(spread, weight);
            if (red && k < id && weight > 0) rank++;
          }
          let siteWeight = 0;
          for (const site of s.sites) {
            if (!site?.visible) continue;
            siteWeight = Math.max(siteWeight, 1 - Math.hypot(x - site.x, y - site.y) / (105 * size));
          }
          const column = rank < 3 ? -18 : 18;
          const row = [0, -31, 31][rank % 3];
          // Align the home ring with the marching formation so the two
          // rows need not pass through each other during departure.
          const a = Math.atan2(row, -forward * column);
          const group = Math.max(spread, siteWeight) * (1 - home);
          cx +=
            (42 * home * Math.cos(a) + (red ? forward : -forward) * (column * group + 45 * siteWeight)) *
            size;
          cy += (42 * home * Math.sin(a) + row * group) * size;
          if (home) angle = a;
        }
        if (red) {
          moving = report.headings[id] !== null;
          angle = report.headings[id] ?? bearing + Math.PI + 0.34 * Math.sin(cx * 0.07 + cy * 0.043);
        } else {
          const prev = history[id];
          const dt = s.tick - prev?.tick;
          if (prev && dt >= 0 && dt <= 15) {
            const dx = x - prev.x,
              dy = y - prev.y;
            moving = dt ? !!(dx || dy) : prev.moving;
            angle = dx || dy ? Math.atan2(dy, dx) : prev.angle;
          } else if (loaded || (!id && s.returning) || worker?.order === 1) {
            angle = Math.atan2(s.home[1] - y, s.home[0] - x);
          }
          history[id] = { x, y, tick: s.tick, angle, moving };
        }

        // Blend only adjacent, unambiguous public poses. Never predict a
        // destination or carry a contact across a lost or repacked slot.
        const prev = samples[index];
        if (prev?.tick !== s.tick) {
          const continuous =
            phase < 1 &&
            !(direct & (1 << index)) &&
            moving &&
            prev?.tick === s.tick - 1 &&
            prev.size === size &&
            (!red || live(s, prev)) &&
            Math.hypot(cx - prev.cx, cy - prev.cy) < 12;
          samples[index] = {
            tick: s.tick, size, x, y, cx, cy,
            dx: continuous ? prev.cx - cx : 0,
            dy: continuous ? prev.cy - cy : 0,
            // Respond on the very first movement tick, including at phase 0.
            weight: !continuous ? 0 : prev.weight ? 1 : 0.5,
          };
        }
        const sample = samples[index];
        if (phase === 1 || sample.size !== size) sample.weight = 0;
        if (sample.weight && (sample.dx || sample.dy)) {
          const u = sample.weight * (1 - phase);
          cx += sample.dx * u;
          cy += sample.dy * u;
          blending = true;
        }
        centers[id] = [cx, cy];
        // Mesh origin lies 0.29 model units ahead of its visual midpoint.
        poses[p] = cx / size + 1.74 * Math.cos(angle);
        poses[p + 1] = cy / size + 1.74 * Math.sin(angle);
        poses[p + 2] = angle;
        poses[p + 3] = loaded ? 1 : 0;
        poses[p + 4] = 0; // Same amber food bead for every known load.
        poses[p + 5] = loaded ? 2 : moving ? 1 : 0;
      }
    }
  }

  function fallback(ctx, size, red, id, pos) {
    const p = slot(red, id);
    ctx.save();
    ctx.translate(pos[0], pos[1]);
    ctx.rotate(poses[p + 2]);
    ctx.scale(size, size);
    ctx.lineCap = 'round';
    ctx.strokeStyle = red ? '#541d0a' : '#281c13';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const stride = red && poses[p + 5] === 1 ? 2.6 * Math.sin(poses[0] * 42) : 0;
    for (const side of [-1, 1]) {
      for (let j = -1; j <= 1; j++) {
        const step = side * (j ? stride : -stride);
        ctx.moveTo(j * 2, side * 0.8);
        ctx.lineTo(j * 6 + step * 0.45, side * 5);
        ctx.lineTo(j * 10 - 1 + step, side * (j ? 8 : 11));
      }
      ctx.moveTo(8, side * 1.5);
      ctx.lineTo(12, side * 6);
      ctx.lineTo(16, side * 5);
    }
    ctx.stroke();
    function oval(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    const shell = red ? '#ac3914' : '#211914';
    oval(-4, 0, 4, 1, shell);
    oval(-8, 0, 4.6, 3.5, red ? '#751e0d' : '#171413');
    oval(1, 0, 4, 2.2, shell);
    oval(8, 0, 3.6, 3.1, shell);
    oval(-7, -1.4, 1.7, 0.7, '#f4e0be90');
    oval(9, -1, 1.1, 0.7, '#f4e0be8c');
    if (poses[p + 3]) oval(13, 0, 2.4, 2.1, '#d9a543');
    ctx.restore();
  }

  // At whole-field scale each torso projects to just a few pixels. Put a
  // narrow colony-colored backing under the body and rim known loads in gold.
  // Only the current public poses contribute. Full-size ants need no backing.
  function overview(ctx, size, z, cargo) {
    if (z >= 0.8) return;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, (0.8 - z) / 0.25);
    ctx.lineWidth = 1.4 / z;
    for (const red of [false, true]) {
      if (red && cargo) continue;
      const centers = red ? rivals : allies;
      for (let id = 0; id < 7; id++) {
        if (!centers[id]) continue;
        const p = slot(red, id);
        const [x, y] = centers[id];
        const a = poses[p + 2];
        ctx.beginPath();
        if (cargo) {
          if (!poses[p + 3]) continue;
          const d = 12.5 * size;
          ctx.arc(x + d * Math.cos(a), y + d * Math.sin(a), 3.2 / z, 0, 2 * Math.PI);
          ctx.fillStyle = '#ffd45e';
          ctx.strokeStyle = '#3b2113';
        } else {
          const dx = size * Math.cos(a),
            dy = size * Math.sin(a);
          ctx.ellipse(x - 7.5 * dx, y - 7.5 * dy, 6.5 * size, 5.4 * size, a, 0, 2 * Math.PI);
          ctx.moveTo(x + 14 * dx, y + 14 * dy);
          ctx.ellipse(x + 5 * dx, y + 5 * dy, 9 * size, 5 * size, a, 0, 2 * Math.PI);
          ctx.fillStyle = red ? '#ff7252' : '#adefd8';
          ctx.strokeStyle = red ? '#351108' : '#142e28b8';
          if (red) {
            ctx.lineWidth = 4 / z;
            ctx.stroke();
            ctx.lineWidth = 2.3 / z;
            ctx.strokeStyle = '#ff9172';
          }
        }
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawActors(ctx, s, cam, selection, phase = 1, issued) {
    const size = 1.3 * Math.max(1, 0.58 / cam.z);
    project(s, size, phase, issued);
    selection?.();
    overview(ctx, size, cam.z, false);
    if (swarm?.ready) {
      try {
        const { width, height } = ctx.canvas;
        if (layer.width !== width) layer.width = width;
        if (layer.height !== height) layer.height = height;
        swarm.draw(poses, cam.x / size, cam.y / size, cam.z * size, size / 1.3);
        if (swarm.ready) {
          ctx.drawImage(layer, cam.x, cam.y, cam.w, cam.h);
          overview(ctx, size, cam.z, true);
          return;
        }
      } catch (error) {
        swarm = null;
        console.warn('Switching to Canvas workers.', error);
      }
    }
    for (const red of [false, true]) {
      (red ? rivals : allies).forEach((pos, id) => {
        if (pos) fallback(ctx, size, red, id, pos);
      });
    }
    overview(ctx, size, cam.z, true);
  }
  drawActors.reset = () => {
    report = null;
    history.fill(null);
    samples.fill(null);
    blending = false;
    visualTick = 0;
    allies.fill(null);
    rivals.fill(null);
  };
  drawActors.centers = () => allies;
  drawActors.enemyCenters = () => rivals;
  drawActors.mode = mode;
  drawActors.blending = () => blending;
  return drawActors;
}
