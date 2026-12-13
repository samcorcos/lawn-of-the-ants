// A fixed overhead lens. The worker layer uses the same x/y transform as the
// board. Nothing in this module can issue orders or advance the game clock.
// A worn shelf of packed soil ends at a recessed tunnel mouth. Keep the
// destination in the middle of the original throat. No worker data enters
// this layer. Both the ant pass and the selection rings are painted above it.
function entranceShelf(seed) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 120;
  const g = tile.getContext('2d');
  g.setTransform(3, 0, 0, 3, 60, 60);
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  // The sunlit slope is open to the lower left. Continue the bank's
  // diagonal shadow across the landing, without drawing a ring around it.
  const floor = g.createLinearGradient(-8, 8, 8, -8);
  floor.addColorStop(0, '#d4b492');
  floor.addColorStop(0.48, '#d0ac89');
  floor.addColorStop(0.69, '#c09974');
  floor.addColorStop(0.84, '#7c593b');
  floor.addColorStop(1, '#604831');
  g.fillStyle = floor;
  g.fillRect(-20, -20, 40, 40);
  for (let i = 0; i < 825; i++) {
    const x = random() * 40 - 20, y = random() * 40 - 20;
    const r = 0.22 + 0.84 * random() ** 6;
    g.fillStyle = 'rgba(54,28,11,' + (0.11 + random() * 0.46) + ')';
    g.beginPath();
    g.ellipse(x - r * 0.36, y + r * 0.34, r * 1.08, r * 0.85, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,221,181,' + (0.08 + random() * 0.39) + ')';
    g.beginPath();
    g.ellipse(x, y, r * 0.84, r * 0.62, 0, 0, Math.PI * 2);
    g.fill();
  }
  // The entrance runs into darkness under the higher rear bank.
  g.globalCompositeOperation = 'destination-in';
  const edge = g.createRadialGradient(0, 0, 16.5, 0, 0, 20);
  edge.addColorStop(0, '#000');
  edge.addColorStop(1, 'transparent');
  g.fillStyle = edge;
  g.fillRect(-20, -20, 40, 40);
  g.globalCompositeOperation = 'destination-out';
  g.translate(2 + random() * 2, -10);
  g.rotate(random() * 0.47 - 0.26);
  g.scale(1.63, 1);
  const hollow = g.createRadialGradient(0, 0, 4.3, 0, 0, 8.3);
  hollow.addColorStop(0, '#000');
  hollow.addColorStop(0.27, 'rgba(0,0,0,0.93)');
  hollow.addColorStop(1, 'transparent');
  g.fillStyle = hollow;
  g.fillRect(-10, -10, 20, 20);
  return tile;
}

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

  const landings = [entranceShelf(67), entranceShelf(74)];
  function draw(g, s, left, top, zoom, selected) {
    // The game reports each delivery point at offset 27 of its colony.
    for (let seat = 0; seat < landings.length; seat++) {
      const i = 360 * seat + 27;
      g.drawImage(landings[seat], s[i] - 20, s[i + 1] - 20, 40, 40);
    }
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
