// A fixed overhead lens. The worker layer uses the same x/y transform as the
// board. Nothing in this module can issue orders or advance the game clock.
function tacticalView(board, redraw) {
  const surface = board.parentElement;
  const glLayer = document.createElement('canvas');
  glLayer.id = 'swarm';
  glLayer.setAttribute('aria-hidden', 'true');
  Object.assign(glLayer.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  board.after(glLayer);

  const lightMap = 'SUNLIGHT_BYTES';
  const sunlight = Uint8Array.from(atob(lightMap), (c) => c.charCodeAt(0));
  let swarm;
  const initialize = () => {
    swarm = null;
    try {
      if (!new URLSearchParams(location.search).has('canvas')) swarm = createSwarm(glLayer, sunlight);
    } catch (error) {
      console.warn('Using the Canvas workers.', error);
    }
    glLayer.style.visibility = swarm ? 'visible' : 'hidden';
    redraw();
  };
  initialize();
  const workerRenderer = swarm;
  glLayer.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    swarm = null;
    glLayer.style.visibility = 'hidden';
    redraw();
  });
  glLayer.addEventListener('webglcontextrestored', () => {
    // A restored context can still fail to rebuild shaders or buffers.
    swarm = workerRenderer?.ready ? workerRenderer : null;
    glLayer.style.visibility = swarm ? 'visible' : 'hidden';
    redraw();
  });
  window.tacticalMode = () => (swarm ? 'webgl2' : 'canvas');

  const depleted = ['PLUM_BYTES', 'FLY_BYTES', 'LARVA_BYTES'].map((bytes) => {
    const image = new Image();
    image.onload = redraw;
    image.src = 'data:image/jpeg;base64,' + bytes;
    return image;
  });
  let marked = true;
  const toggle = document.createElement('button');
  toggle.id = 'marks';
  const route = document.createElement('button');
  route.id = 'routeView';
  route.title = 'Frame the last trail you ordered (R)';
  route.setAttribute('aria-keyshortcuts', 'R');
  route.textContent = 'Trail';
  route.disabled = true;
  toggle.title = 'Toggle field markings (V)';
  toggle.setAttribute('aria-keyshortcuts', 'V');
  const setMarks = (show) => {
    marked = show;
    toggle.textContent = show ? 'Hide marks' : 'Show marks';
    toggle.setAttribute('aria-pressed', String(show));
    for (const el of surface.querySelectorAll('.overlay, #toast, #zoom'))
      el.style.visibility = show ? '' : 'hidden';
    redraw();
  };
  toggle.onclick = () => setMarks(!marked);
  document.getElementById('map').before(route, toggle);
  setMarks(true);
  window.addEventListener('keydown', (e) => {
    if (
      e.key.toLowerCase() !== 'v' ||
      e.repeat ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      document.querySelector('dialog[open]') ||
      e.target.tagName === 'SELECT'
    )
      return;
    toggle.click();
  });

  function draw(g, s, left, top, zoom, selected) {
    // Empty windows were rendered with the same geometry, lighting and camera.
    // Clover remains rooted while nectar refills.
    for (let i = 1; i < 4; i++) {
      const j = 40 + i * 16;
      const patch = depleted[i - 1];
      if (s[j + 2] === 0 && patch.naturalWidth) g.drawImage(patch, s[j] - 100, s[j + 1] - 80, 190, 175);
    }
    g.save();
    if (marked) {
      drawRoutes(g, s, s[0], zoom, selected);
      const x = s[104],
        y = s[105];
      g.beginPath();
      g.arc(x, y, 22, 0, Math.PI * 2);
      g.lineWidth = 4 / zoom;
      g.strokeStyle = '#0c332ec9';
      g.stroke();
      g.lineWidth = 2 / zoom;
      g.strokeStyle = '#a1ffde';
      g.stroke();
    }
    if (swarm) {
      if (glLayer.width !== board.width) glLayer.width = board.width;
      if (glLayer.height !== board.height) glLayer.height = board.height;
      swarm.draw(s, left, top, zoom);
    } else drawAnts(g, s, s[0], zoom, selected, false);
    if (marked) drawLabels(g, s, s[0], zoom, selected);
    g.restore();
  }
  return {
    draw,
    hit: (x, y, z) => (marked ? labelHit(x, y, z) : -1),
    get marked() {
      return marked;
    },
    setMarks,
  };
}
