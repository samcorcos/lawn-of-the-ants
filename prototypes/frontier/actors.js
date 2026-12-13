// Adapts the public Frontier view to the Grass worker mesh. Like Yard, this
// board has its own terrain, so the Grass sunlight texture does not apply.
function makeActors() {
  const layer = document.createElement('canvas');
  let swarm;
  if (!new URLSearchParams(location.search).has('canvas')) {
    try {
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

  // A whole party can occupy the same simulation point. Leave the scout on
  // its exact point and give overlapping workers separate, selectable places.
  // A nurse leaves a hole in the party rather than renumbering the others.
  function project(s, size) {
    poses[0] = s.tick / 30;
    observe(s.tick, s.enemy);
    const forward = s.home[0] < 1800 ? 1 : -1;
    const bearing = forward === 1 ? 0 : Math.PI;
    const nurses = s.sites.reduce((mask, site) => mask | (site?.nurse ? 1 << site.nurse : 0), 0);
    for (const red of [false, true]) {
      const centers = red ? rivals : allies;
      for (let id = 0; id < 7; id++) {
        const p = slot(red, id);
        const worker = !red && id ? s.workers[id - 1] : null;
        const pos = red ? s.enemy[id] : id ? worker && [worker.x, worker.y] : s.scout;
        if (!pos || (!red && nurses & (1 << id))) {
          centers[id] = null;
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

  function drawActors(ctx, s, cam) {
    const size = 1.3 * Math.max(1, 0.58 / cam.z);
    project(s, size);
    if (swarm?.ready) {
      try {
        const { width, height } = ctx.canvas;
        if (layer.width !== width) layer.width = width;
        if (layer.height !== height) layer.height = height;
        swarm.draw(poses, cam.x / size, cam.y / size, cam.z * size, size / 1.3);
        if (swarm.ready) {
          ctx.drawImage(layer, cam.x, cam.y, cam.w, cam.h);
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
  }
  drawActors.reset = () => {
    report = null;
    history.fill(null);
    allies.fill(null);
    rivals.fill(null);
  };
  drawActors.centers = () => allies;
  drawActors.enemyCenters = () => rivals;
  drawActors.mode = mode;
  return drawActors;
}
