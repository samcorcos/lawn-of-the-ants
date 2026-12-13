// Composite the mesh into the existing world canvas before fog and labels.
// The renderer consumes only this tick's public Yard snapshot.
function createYardRenderer(redraw) {
  const layer = document.createElement('canvas');
  let swarm;
  if (!new URLSearchParams(location.search).has('canvas')) {
    try {
      swarm = createSwarm(layer);
      // createSwarm handles rebuilding its own GPU resources first.
      layer.addEventListener('webglcontextlost', () => redraw());
      layer.addEventListener('webglcontextrestored', () => redraw());
    } catch (error) {
      console.warn('Using Canvas workers.', error);
    }
  }
  window.tacticalMode = () => (swarm?.ready ? 'webgl2' : 'canvas');

  // Preserve slots, including holes before the first visible rival. Grass
  // skips state 3 (nursing), so it can also skip absent Yard slots in place.
  const poses = new Float32Array(720);
  poses[9] = poses[369] = 16;
  function project(s, t, size, cam) {
    // Match the swarm's bounds in its own coordinates. The padding keeps
    // legs, cargo and shadows in the pass as the body leaves the camera.
    const left = cam.x / size, top = cam.y / size, z = cam.z * size;
    const right = left + 1200 / z + 30, bottom = top + 800 / z + 30;
    let visible = false;
    poses[0] = t;
    for (let slot = 0; slot < 32; slot++) {
      const a = 296 + 8 * slot;
      const rival = slot >= 16;
      const p = 104 + (rival ? 360 : 0) + 8 * (slot % 16);
      poses[p + 5] = 3;
      if (s[a + 6] !== 1 || s[a + 5] === 3) continue;
      const x = s[a], y = s[a + 1], angle = s[a + 2];
      if (!Number.isFinite(x + y + angle)) continue;
      // Yard uses a centred body, while the mesh origin lies 0.29 mm
      // forward of its midpoint. Preserve absolute positions on camera pans.
      poses[p] = x / size + 1.74 * Math.cos(angle);
      poses[p + 1] = y / size + 1.74 * Math.sin(angle);
      poses[p + 2] = angle;
      if (poses[p] >= left - 30 && poses[p] <= right &&
          poses[p + 1] >= top - 30 && poses[p + 1] <= bottom) visible = true;
      const route = s[a + 4];
      const site = 40 + 16 * route;
      const known = !rival && route >= 0 && route < 16 && s[site + 4] === 1;
      poses[p + 3] = known ? s[a + 3] : 0;
      poses[p + 4] = known ? s[site + 10] : -1;
      poses[p + 5] = s[a + 5];
    }
    return visible;
  }

  function scoutRing(g, s, t, z) {
    if (poses[109] === 3) return;
    const r = 25 * Math.max(1, 0.78 / z);
    g.save();
    g.translate(s[296], s[297]);
    if (yardMotion.reduced) {
      yardMotion.drawScoutFocus(g, t, { scale: Math.max(1, 0.78 / z) });
      g.restore();
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(3.6 * t);
    const glow = g.createRadialGradient(0, 0, r * 0.62, 0, 0, r * 1.28);
    glow.addColorStop(0, 'rgba(91,255,205,0)');
    glow.addColorStop(0.56, 'rgba(91,255,205,' + (0.26 + 0.13 * pulse) + ')');
    glow.addColorStop(1, 'rgba(91,255,205,0)');
    g.fillStyle = glow;
    g.fillRect(-1.3 * r, -1.3 * r, 2.6 * r, 2.6 * r);
    g.beginPath();
    g.arc(0, 0, r, 0, 2 * Math.PI);
    g.strokeStyle = '#0c322ddb';
    g.lineWidth = 4.4 / z;
    g.stroke();
    g.strokeStyle = '#acffe0';
    g.lineWidth = 2.1 / z;
    g.stroke();
    g.restore();
  }

  // The mesh has sugar and protein materials only. Never assign either to an
  // unidentified load. Match the pale, neutral droplet in the Canvas painter.
  function unidentifiedLoads(g, s, size) {
    for (let slot = 0; slot < 32; slot++) {
      const a = 296 + 8 * slot;
      const p = 104 + (slot >= 16 ? 360 : 0) + 8 * (slot % 16);
      if (poses[p + 5] === 3 || poses[p + 4] !== -1 || !s[a + 3]) continue;
      const x = size * (poses[p] + 11.3 * Math.cos(poses[p + 2]));
      const y = size * (poses[p + 1] + 11.3 * Math.sin(poses[p + 2]));
      const r = 3.1 * size;
      const bead = g.createRadialGradient(x + 0.38 * r, y - 0.4 * r, 0, x, y, r);
      bead.addColorStop(0, '#ffffff');
      bead.addColorStop(0.4, '#e1e7e6');
      bead.addColorStop(0.86, '#77878c');
      bead.addColorStop(1, '#344643');
      g.beginPath();
      g.arc(x, y, r, 0, 2 * Math.PI);
      g.fillStyle = bead;
      g.fill();
    }
  }

  return function paint(g, s, t, cam, selected) {
    if (swarm?.ready) {
      try {
        // A 24-unit body becomes 32 Yard pixels, with a floor at map zoom.
        const size = (4 / 3) * Math.max(1, 0.59 / cam.z);
        if (!project(s, t, size, cam)) {
          // Skip both clearing and copying the detached canvas. The scout's
          // ring can still reach into view beyond the mesh and shadow.
          scoutRing(g, s, t, cam.z);
          return;
        }
        const { width, height } = g.canvas;
        if (layer.width !== width) layer.width = width;
        if (layer.height !== height) layer.height = height;
        swarm.draw(poses, cam.x / size, cam.y / size, cam.z * size, size / (4 / 3));
        if (swarm.ready) {
          scoutRing(g, s, t, cam.z);
          g.drawImage(layer, cam.x, cam.y, cam.w, cam.h);
          unidentifiedLoads(g, s, size);
          return;
        }
      } catch (error) {
        swarm = null;
        console.warn('Switching to Canvas workers.', error);
      }
    }
    drawAnts(g, s, t, cam, selected);
  };
}
