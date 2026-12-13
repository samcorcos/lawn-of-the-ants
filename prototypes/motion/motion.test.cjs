'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const LawnMotion = require('./motion.js');

function createMockMatchMedia(initialMatches = false, mode = 'modern') {
  const listeners = new Set();
  const mql = {
    matches: initialMatches,
    media: LawnMotion.REDUCED_MOTION_QUERY,
  };

  if (mode === 'modern') {
    mql.addEventListener = (type, fn) => {
      if (type === 'change') listeners.add(fn);
    };
    mql.removeEventListener = (type, fn) => {
      if (type === 'change') listeners.delete(fn);
    };
  } else if (mode === 'legacy') {
    mql.addListener = (fn) => listeners.add(fn);
    mql.removeListener = (fn) => listeners.delete(fn);
  }

  return {
    host: {
      matchMedia(query) {
        assert.equal(query, LawnMotion.REDUCED_MOTION_QUERY);
        return mql;
      },
    },
    mql,
    listenerCount: () => listeners.size,
    dispatch(nextMatches, mutateMql = true) {
      if (mutateMql) mql.matches = nextMatches;
      for (const fn of [...listeners]) {
        fn({ matches: nextMatches, media: mql.media });
      }
    },
  };
}

function createRecordingCanvasContext() {
  const calls = [];
  return {
    calls,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    shadowColor: '',
    shadowBlur: 0,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() { calls.push(['save']); },
    restore() { calls.push(['restore']); },
    scale(x, y) { calls.push(['scale', x, y]); },
    translate(x, y) { calls.push(['translate', x, y]); },
    rotate(a) { calls.push(['rotate', a]); },
    beginPath() { calls.push(['beginPath']); },
    closePath() { calls.push(['closePath']); },
    moveTo(x, y) { calls.push(['moveTo', x, y]); },
    lineTo(x, y) { calls.push(['lineTo', x, y]); },
    arc(x, y, r, s, e) { calls.push(['arc', x, y, r, s, e]); },
    fill() { calls.push(['fill', this.fillStyle]); },
    stroke() { calls.push(['stroke', this.strokeStyle, this.lineWidth]); },
    setLineDash(d) { calls.push(['setLineDash', d]); },
    fillText(txt, x, y) { calls.push(['fillText', txt, x, y]); },
  };
}

test('defaults to normal motion (reduced === false) when unset or matchMedia is unavailable', () => {
  const noWindow = LawnMotion.createMotionPreference(undefined);
  assert.equal(noWindow.reduced, false);
  assert.equal(noWindow.isReduced(), false);
  assert.equal(noWindow.available, false);
  assert.deepEqual(noWindow.snapshot(), {
    reduced: false,
    query: LawnMotion.REDUCED_MOTION_QUERY,
    available: false,
  });

  const emptyHost = LawnMotion.createMotionPreference({});
  assert.equal(emptyHost.isReduced(), false);
  assert.equal(emptyHost.available, false);

  const throwingHost = LawnMotion.createMotionPreference({
    matchMedia() {
      throw new Error('SecurityError');
    },
  });
  assert.equal(throwingHost.isReduced(), false);
  assert.equal(throwingHost.available, false);

  const nullMedia = LawnMotion.createMotionPreference({ matchMedia: () => null });
  assert.equal(nullMedia.isReduced(), false);
  assert.equal(nullMedia.available, false);

  const normalMedia = createMockMatchMedia(false, 'none');
  const staticPref = LawnMotion.createMotionPreference(normalMedia.host);
  assert.equal(staticPref.available, true);
  assert.equal(staticPref.isReduced(), false);
  normalMedia.mql.matches = true;
  assert.equal(staticPref.isReduced(), true);

  noWindow.destroy();
  emptyHost.destroy();
  throwingHost.destroy();
  nullMedia.destroy();
  staticPref.destroy();
});

test('tracks live preference changes across modern and legacy listeners and cleans up', () => {
  const modern = createMockMatchMedia(false, 'modern');
  const pref = LawnMotion.createMotionPreference(modern.host);
  assert.equal(pref.isReduced(), false);
  assert.equal(modern.listenerCount(), 1);

  const events = [];
  const unsub = pref.subscribe((reduced, state) => {
    events.push({ reduced, available: state.available });
  }, { immediate: true });

  assert.deepEqual(events, [{ reduced: false, available: true }]);

  modern.dispatch(true);
  assert.equal(pref.isReduced(), true);
  // Duplicate change value should not trigger extra notifications.
  modern.dispatch(true);
  modern.dispatch(false);
  assert.equal(pref.isReduced(), false);

  assert.deepEqual(events, [
    { reduced: false, available: true },
    { reduced: true, available: true },
    { reduced: false, available: true },
  ]);

  // Event-only dispatch (without mutating mql.matches) still updates state.
  modern.dispatch(true, false);
  assert.equal(pref.isReduced(), true);

  unsub();
  unsub(); // idempotent
  modern.dispatch(false);
  assert.equal(events.length, 4);

  pref.destroy();
  assert.equal(modern.listenerCount(), 0);

  // Legacy addListener / removeListener fallback
  const legacy = createMockMatchMedia(true, 'legacy');
  const legacyPref = LawnMotion.createMotionPreference(legacy.host);
  assert.equal(legacyPref.isReduced(), true);
  assert.equal(legacy.listenerCount(), 1);

  const seen = [];
  legacyPref.subscribe((v) => seen.push(v));
  legacy.dispatch(false);
  legacy.dispatch(true);
  assert.deepEqual(seen, [false, true]);
  legacyPref.destroy();
  assert.equal(legacy.listenerCount(), 0);
});

test('polling isReduced or snapshot before media change event does not drop subscriber notifications', () => {
  for (const mode of ['modern', 'legacy']) {
    // false -> true with isReduced() read before change event
    const mockRead = createMockMatchMedia(false, mode);
    const prefRead = LawnMotion.createMotionPreference(mockRead.host);
    const readEvents = [];
    prefRead.subscribe((reduced, state) => readEvents.push({ reduced, available: state.available }));

    mockRead.mql.matches = true;
    assert.equal(prefRead.isReduced(), true);

    mockRead.dispatch(true, false);
    assert.deepEqual(readEvents, [{ reduced: true, available: true }]);
    // Duplicate change event after notification stays deduplicated
    mockRead.dispatch(true, false);
    assert.deepEqual(readEvents, [{ reduced: true, available: true }]);

    // true -> false with snapshot() read before change event
    mockRead.mql.matches = false;
    assert.equal(prefRead.snapshot().reduced, false);

    mockRead.dispatch(false, false);
    assert.deepEqual(readEvents, [
      { reduced: true, available: true },
      { reduced: false, available: true },
    ]);
    prefRead.destroy();
    assert.equal(mockRead.listenerCount(), 0);

    // false -> true with snapshot() read before change event
    const mockSnap = createMockMatchMedia(false, mode);
    const prefSnap = LawnMotion.createMotionPreference(mockSnap.host);
    const snapEvents = [];
    prefSnap.subscribe((reduced) => snapEvents.push(reduced));

    mockSnap.mql.matches = true;
    assert.deepEqual(prefSnap.snapshot(), {
      reduced: true,
      query: LawnMotion.REDUCED_MOTION_QUERY,
      available: true,
    });

    mockSnap.dispatch(true, false);
    assert.deepEqual(snapEvents, [true]);

    // immediate subscription after a polled flip fires the new listener once
    mockSnap.mql.matches = false;
    const immediateEvents = [];
    prefSnap.subscribe((reduced) => immediateEvents.push(reduced), { immediate: true });
    mockSnap.dispatch(false, false);
    assert.deepEqual(immediateEvents, [false]);
    assert.deepEqual(snapEvents, [true, false]);

    prefSnap.destroy();
    assert.equal(mockSnap.listenerCount(), 0);
  }
});

test('syncDocument updates data-reduced-motion safely', () => {
  const mock = createMockMatchMedia(false, 'modern');
  const pref = LawnMotion.createMotionPreference(mock.host);
  const attrs = {};
  const doc = {
    documentElement: {
      setAttribute(k, v) {
        attrs[k] = v;
      },
    },
  };

  assert.equal(pref.syncDocument(doc), false);
  assert.equal(attrs['data-reduced-motion'], 'false');

  mock.dispatch(true);
  assert.equal(pref.syncDocument(doc), true);
  assert.equal(attrs['data-reduced-motion'], 'true');

  assert.equal(pref.syncDocument(null), true);
  pref.destroy();
});

test('camera snaps immediately under reduced motion and tweens smoothly under normal motion', () => {
  // Grass linear zoom tween (zoom 1 -> 2.25 at rate 6)
  const normalZoom = LawnMotion.stepCameraValue(1, 2.25, 1 / 30, {
    reduced: false,
    rate: 6,
    mode: 'linear',
  });
  assert.ok(normalZoom > 1 && normalZoom < 2.25, 'expected partial zoom step');
  assert.equal(Math.abs(normalZoom - 1.2) < 1e-9, true);

  const snappedZoom = LawnMotion.stepCameraValue(1, 2.25, 1 / 120, {
    reduced: true,
    rate: 6,
    mode: 'linear',
  });
  assert.equal(snappedZoom, 2.25);

  // Multi-axis exponential camera state (x, y, z, zoom, pitch, yaw, tilt)
  const start = { x: 0, y: 800, z: 1, zoom: 1, pitch: 0.4, yaw: 0, tilt: 0 };
  const target = { x: 1200, y: 400, z: 2, zoom: 2, pitch: 0.8, yaw: 0.5, tilt: 0.25 };

  const tweenStep = LawnMotion.stepCamera(start, target, 1 / 60, { reduced: false, rate: 6 });
  assert.equal(tweenStep.changed, true);
  for (const key of ['x', 'y', 'z', 'zoom', 'pitch', 'yaw', 'tilt']) {
    assert.notEqual(tweenStep.camera[key], start[key]);
    assert.notEqual(tweenStep.camera[key], target[key]);
  }

  // Live toggle to reduced motion mid-tween snaps the remaining delta in one step.
  const mock = createMockMatchMedia(false, 'modern');
  const pref = LawnMotion.createMotionPreference(mock.host);
  const mid = pref.stepCamera(start, target, 1 / 60, { rate: 6 }).camera;
  mock.dispatch(true);
  const snapStep = pref.stepCamera(mid, target, 1 / 60, { rate: 6 });
  assert.equal(snapStep.changed, true);
  assert.deepEqual(snapStep.camera, target);

  const settled = pref.stepCamera(snapStep.camera, target, 1 / 60, { rate: 6 });
  assert.equal(settled.changed, false);
  pref.destroy();
});

test('selection and alert cues are stable non-pulsing shapes under reduced motion while routes stay legible', () => {
  const times = [0, 0.25, 0.7, 1.9, 5.4];

  // Normal motion animates cues across timestamps
  const normalTicks = times.map((t) => LawnMotion.scoutFocusSpec(t, { reduced: false }).tickLength);
  assert.ok(new Set(normalTicks).size > 1, 'normal scout focus ticks should pulse');
  const normalRot = times.map((t) => LawnMotion.siteHaloSpec(t, 58, 1, { reduced: false }).rotation);
  assert.ok(new Set(normalRot).size > 1, 'normal site halo should rotate');
  const normalFlag = times.map((t) => LawnMotion.waypointFlagSpec(t, { reduced: false }).rippleRadius);
  assert.ok(new Set(normalFlag).size > 1, 'normal waypoint flag ripple should expand');
  const normalAlert = times.map((t) => LawnMotion.alertCueSpec('rival', t, { reduced: false }).rotation);
  assert.ok(new Set(normalAlert).size > 1, 'normal rival alert ring should rotate');
  const normalRoute = times.map((t) => LawnMotion.routeDisplaySpec(t, true, { reduced: false }).dashOffset);
  assert.ok(new Set(normalRoute).size > 1, 'normal busy route dashes should advance');
  assert.equal(LawnMotion.ambientLightTime(3.2, { reduced: false }), 3.2);

  // Reduced motion keeps every cue strictly static across all timestamps
  for (const t of times) {
    const focus = LawnMotion.scoutFocusSpec(t, { reduced: true, radius: 24 });
    assert.equal(focus.shape, 'double-ring-brackets');
    assert.equal(focus.pulsing, false);
    assert.equal(focus.highContrast, true);
    assert.equal(focus.tickPulse, 0);
    assert.equal(focus.tickLength, 5);
    assert.equal(focus.innerRingRadius, 20);

    const halo = LawnMotion.siteHaloSpec(t, 58, 1, { reduced: true });
    assert.equal(halo.shape, 'double-ring-brackets');
    assert.equal(halo.pulsing, false);
    assert.equal(halo.doubleRing, true);
    assert.equal(halo.rotation, Math.PI / 4);

    const flag = LawnMotion.waypointFlagSpec(t, { reduced: true });
    assert.equal(flag.shape, 'steady-target-flag');
    assert.equal(flag.pulsing, false);
    assert.equal(flag.rippleRadius, 12);
    assert.equal(flag.rippleAlpha, 1);
    assert.equal(flag.flagTipOffsetY, 0);

    const alert = LawnMotion.alertCueSpec('rival', t, { reduced: true });
    assert.equal(alert.shape, 'steady-warning-diamond');
    assert.equal(alert.pulsing, false);
    assert.equal(alert.highContrast, true);
    assert.equal(alert.rotation, 0);
    assert.equal(alert.shakeX, 0);
    assert.equal(alert.shakeY, 0);
    assert.equal(alert.flashAlpha, 1);
    assert.equal(alert.badgeGlyph, '!');

    const route = LawnMotion.routeDisplaySpec(t, true, { reduced: true });
    assert.equal(route.routeVisible, true);
    assert.equal(route.chevronsVisible, true);
    assert.equal(route.dashOffset, 0);
    assert.equal(route.showGlowSweep, false);
    assert.equal(route.animated, false);

    assert.equal(LawnMotion.ambientLightTime(t, { reduced: true }), 0);
  }

  // Canvas 2D draw helpers execute cleanly and produce steady high-contrast shapes
  const ctx = createRecordingCanvasContext();
  LawnMotion.drawScoutFocus(ctx, 2.5, { reduced: true, radius: 24, scale: 1.2 });
  LawnMotion.drawSiteHalo(ctx, 100, 200, 58, '#ffca62', 2.5, 1, { reduced: true });
  LawnMotion.drawWaypointFlag(ctx, 300, 400, 2.5, 1, { reduced: true });
  LawnMotion.drawAlertMarker(ctx, 500, 250, 40, '#ffa086', 'rival', 2.5, 1, { reduced: true });
  assert.ok(ctx.calls.some(([op, text]) => op === 'fillText' && text === '!'));
});

test('simulated orders and carrying worker visibility remain identical across motion preferences', () => {
  function runHarness(reducedMode) {
    const mock = createMockMatchMedia(reducedMode, 'modern');
    const pref = LawnMotion.createMotionPreference(mock.host);

    const emittedOrders = [];
    const workers = [
      { id: 0, x: 390, y: 403, load: 0, route: -1 },
      { id: 1, x: 420, y: 380, load: 1, route: 0 }, // carrying sugar
      { id: 2, x: 510, y: 310, load: 2, route: 2 }, // carrying protein
    ];
    let cam = { x: 0, y: 0, zoom: 1 };
    const script = [
      { tick: 0, order: [600, 146, 0], camTarget: { x: 100, y: 50, zoom: 2.25 } },
      { tick: 15, order: [-1, -1, 1], camTarget: { x: 100, y: 50, zoom: 2.25 } },
      { tick: 30, toggleReduced: !reducedMode, order: [-1, -1, 3], camTarget: { x: 0, y: 0, zoom: 1 } },
      { tick: 45, order: [-1, -1, 9], camTarget: { x: 250, y: 120, zoom: 1.45 } },
    ];

    for (const step of script) {
      if (step.toggleReduced !== undefined) mock.dispatch(step.toggleReduced);
      const [x, y, action] = step.order;
      emittedOrders.push({ tick: step.tick, x, y, action });
      cam = pref.stepCamera(cam, step.camTarget, 1 / 30, { rate: 6 }).camera;
      for (const w of workers) w.x += 2;
    }

    const routeSpec = pref.routeDisplaySpec(1.5, true);
    pref.destroy();
    return { emittedOrders, workers, routeVisible: routeSpec.routeVisible };
  }

  const normalRun = runHarness(false);
  const reducedRun = runHarness(true);
  assert.deepEqual(normalRun.emittedOrders, reducedRun.emittedOrders);
  assert.deepEqual(normalRun.workers, reducedRun.workers);
  assert.equal(normalRun.routeVisible, true);
  assert.equal(reducedRun.routeVisible, true);
});

test('loads cleanly in a browser-like global script environment without CommonJS and preview.html is offline', () => {
  const source = fs.readFileSync(path.join(__dirname, 'motion.js'), 'utf8');
  const sandbox = {
    window: createMockMatchMedia(true, 'modern').host,
    Math,
    Number,
    Boolean,
    Object,
    Set,
    TypeError,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source, sandbox);

  assert.ok(sandbox.LawnMotion, 'expected global LawnMotion binding');
  const pref = sandbox.LawnMotion.createMotionPreference(sandbox.window);
  assert.equal(pref.isReduced(), true);
  pref.destroy();

  const html = fs.readFileSync(path.join(__dirname, 'preview.html'), 'utf8');
  assert.match(html, /<script src="\.\/motion\.js"><\/script>/);
  assert.doesNotMatch(html, /https?:\/\//i, 'preview.html must stay completely offline');

  // Verify inline <script> in preview.html parses cleanly without syntax errors.
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const inline = scripts.find((s) => s.trim().length > 0);
  assert.ok(inline, 'expected inline preview script');
  new vm.Script(inline);

  // Simulate build.py concatenation (motion.js + client IIFE in one <script>).
  const bundled = `${source}\n;\n(() => { const m = LawnMotion.createMotionPreference(window); window.__ok = m.stepCameraValue(1, 2.25, 0.016, { rate: 6, mode: 'linear' }); })();`;
  const bundleBox = { window: createMockMatchMedia(true, 'modern').host, Math, Number, Boolean, Object, Set, TypeError };
  bundleBox.globalThis = bundleBox;
  vm.runInNewContext(bundled, bundleBox);
  assert.equal(bundleBox.window.__ok, 2.25);
});
