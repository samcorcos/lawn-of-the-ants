'use strict';

// Shared reduced-motion preference, camera-snap, and stable-cue helper for
// both the Grass (crates/grass) and Backyard (prototypes/yard) clients.
// Zero dependencies; works as a browser <script> global or Node CommonJS module.
const LawnMotion = (() => {
  const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
  const TAU = Math.PI * 2;
  const CAMERA_KEYS = ['x', 'y', 'z', 'zoom', 'pitch', 'yaw', 'tilt'];

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function defaultHost() {
    if (typeof window !== 'undefined') return window;
    if (typeof globalThis !== 'undefined') return globalThis;
    return null;
  }

  function resolveMediaQuery(host) {
    if (!host || typeof host.matchMedia !== 'function') return null;
    try {
      const mql = host.matchMedia(REDUCED_MOTION_QUERY);
      return mql && typeof mql === 'object' ? mql : null;
    } catch {
      return null;
    }
  }

  /**
   * Step a scalar camera property toward its target.
   * Snaps immediately when reduced-motion is active; otherwise interpolates.
   */
  function stepCameraValue(current, target, dt, options = {}) {
    if (!Number.isFinite(target)) return current;
    if (!Number.isFinite(current) || options.reduced) return target;
    if (!Number.isFinite(dt) || dt <= 0) return current;

    const rate = Number.isFinite(options.rate) ? Math.max(0, options.rate) : 6;
    const mode = options.mode === 'linear' ? 'linear' : 'exp';
    const snapEpsilon = Number.isFinite(options.snapEpsilon) ? Math.max(0, options.snapEpsilon) : 1e-4;

    if (mode === 'linear') {
      const delta = target - current;
      const step = rate * dt;
      return Math.abs(delta) <= step ? target : current + clamp(delta, -step, step);
    }

    const alpha = 1 - Math.exp(-rate * dt);
    const next = current + (target - current) * alpha;
    return Math.abs(target - next) <= snapEpsilon ? target : next;
  }

  /**
   * Advance camera state (`x`, `y`, `z`, `zoom`, `pitch`, `yaw`, `tilt`, plus
   * any finite numeric keys present on `target`).
   */
  function stepCamera(current, target, dt, options = {}) {
    const base = current && typeof current === 'object' ? current : {};
    const next = { ...base };
    if (!target || typeof target !== 'object') return { camera: next, changed: false };

    const keys = new Set(CAMERA_KEYS);
    for (const k of Object.keys(target)) {
      if (Number.isFinite(target[k])) keys.add(k);
    }

    let changed = false;
    for (const key of keys) {
      if (!Number.isFinite(target[key])) continue;
      const prev = base[key];
      const value = stepCameraValue(prev, target[key], dt, options);
      next[key] = value;
      if (value !== prev) changed = true;
    }
    return { camera: next, changed };
  }

  /**
   * Scout focus ring around the active/ringed worker.
   * Normal: outer ring + pulsing cardinal ticks.
   * Reduced: crisp double ring + static corner brackets (zero pulse).
   */
  function scoutFocusSpec(t, options = {}) {
    const reduced = Boolean(options.reduced);
    const radius = Number.isFinite(options.radius) ? options.radius : 24;
    const time = Number.isFinite(t) ? t : 0;

    if (reduced) {
      return {
        reduced: true,
        shape: 'double-ring-brackets',
        ringRadius: radius,
        innerRingRadius: Math.max(8, radius - 4),
        tickLength: 5,
        tickPulse: 0,
        rotation: 0,
        fillAlpha: 0.18,
        strokeWidthScale: 1.15,
        pulsing: false,
        highContrast: true,
      };
    }

    const pulse = 0.55 * Math.cos(time * 4);
    return {
      reduced: false,
      shape: 'ring-pulsing-ticks',
      ringRadius: radius,
      innerRingRadius: null,
      tickLength: 4.3 + pulse,
      tickPulse: pulse,
      rotation: 0,
      fillAlpha: 0.15,
      strokeWidthScale: 1,
      pulsing: true,
      highContrast: false,
    };
  }

  /**
   * Food-source selection halo (`grassMarkers.routes` / `yardMarkers.halo`).
   * Normal: circle + rotating outer arcs (`t * 0.32`).
   * Reduced: steady double ring + fixed 45-degree corner brackets.
   */
  function siteHaloSpec(t, radius = 58, k = 1, options = {}) {
    const reduced = Boolean(options.reduced);
    const time = Number.isFinite(t) ? t : 0;
    const scale = Number.isFinite(k) && k > 0 ? k : 1;

    if (reduced) {
      return {
        reduced: true,
        shape: 'double-ring-brackets',
        radius,
        innerRadius: Math.max(12, radius - 4 * scale),
        outerRadius: radius + 5 * scale,
        rotation: Math.PI / 4,
        arcSpan: 0.36,
        doubleRing: true,
        pulsing: false,
        highContrast: true,
      };
    }

    return {
      reduced: false,
      shape: 'rotating-arcs',
      radius,
      innerRadius: null,
      outerRadius: radius + 5 * scale,
      rotation: time * 0.32,
      arcSpan: 0.32,
      doubleRing: false,
      pulsing: true,
      highContrast: false,
    };
  }

  /**
   * Scout order destination flag (`grassMarkers.routes` / `yardMarkers.flag`).
   * Normal: expanding/fading ripple wave + oscillating flag tip.
   * Reduced: steady concentric target ring + steady pennant flag.
   */
  function waypointFlagSpec(t, options = {}) {
    const reduced = Boolean(options.reduced);
    const time = Number.isFinite(t) ? t : 0;

    if (reduced) {
      return {
        reduced: true,
        shape: 'steady-target-flag',
        rippleRadius: 12,
        rippleAlpha: 1,
        innerDotRadius: 5,
        flagTipOffsetY: 0,
        pulsing: false,
        highContrast: true,
      };
    }

    const wave = (time * 1.25) % 1;
    return {
      reduced: false,
      shape: 'ripple-wave-flag',
      rippleRadius: 8 + wave * 14,
      rippleAlpha: 1 - wave,
      innerDotRadius: 5,
      flagTipOffsetY: Math.sin(time * 6),
      pulsing: true,
      highContrast: false,
    };
  }

  /**
   * Alert / expedition / rival warning cue (`planterLayer.labels`, starvation,
   * rival sightline, low-sugar risk).
   * Normal: rotating arcs on active caravans (`t * 0.52`).
   * Reduced: static high-contrast diamond/bracket shape + steady `!` or `◆` badge.
   */
  function alertCueSpec(kind, t, options = {}) {
    const reduced = Boolean(options.reduced);
    const time = Number.isFinite(t) ? t : 0;
    const stale = Boolean(options.stale);
    const isWarning = kind === 'rival' || kind === 'warning' || kind === 'starving' || kind === 'risk' || kind === 'contested';

    if (reduced) {
      return {
        reduced: true,
        kind: kind || 'warning',
        shape: isWarning ? 'steady-warning-diamond' : 'steady-brackets',
        rotation: 0,
        shakeX: 0,
        shakeY: 0,
        flashAlpha: 1,
        pulsing: false,
        highContrast: true,
        doubleBorder: true,
        badgeGlyph: kind === 'expedition' ? '◆' : '!',
      };
    }

    const rotating = (kind === 'rival' || kind === 'expedition') && !stale;
    return {
      reduced: false,
      kind: kind || 'warning',
      shape: rotating ? 'rotating-ring' : 'badge',
      rotation: rotating ? time * 0.52 : 0,
      shakeX: 0,
      shakeY: 0,
      flashAlpha: 1,
      pulsing: rotating,
      highContrast: false,
      doubleBorder: false,
      badgeGlyph: isWarning ? '!' : '◆',
    };
  }

  /**
   * Route / caravan line presentation.
   * Keeps routes, scent strength, and active traffic legible in both modes while
   * suppressing marching dash offsets and traveling glow sweeps when reduced.
   */
  function routeDisplaySpec(t, busy, options = {}) {
    const reduced = Boolean(options.reduced);
    const active = Boolean(busy);
    const time = Number.isFinite(t) ? t : 0;
    const k = Number.isFinite(options.k) && options.k > 0 ? options.k : 1;
    const dashPeriod = Number.isFinite(options.dashPeriod) && options.dashPeriod > 0 ? options.dashPeriod : 18;
    const speed = Number.isFinite(options.speed) ? options.speed : 27;

    if (reduced) {
      return {
        reduced: true,
        routeVisible: true,
        dashOffset: 0,
        showGlowSweep: false,
        glowPhase: 0,
        chevronsVisible: active,
        animated: false,
      };
    }

    return {
      reduced: false,
      routeVisible: true,
      dashOffset: active ? ((time * speed) % dashPeriod) * k : 0,
      showGlowSweep: active,
      glowPhase: active ? (time * 0.33) % 1 : 0,
      chevronsVisible: false,
      animated: active,
    };
  }

  /**
   * Freeze decorative ambient light drift (grass shadow breeze, pollen twinkle)
   * when reduced motion is active, without affecting simulation time or dusk.
   */
  function ambientLightTime(t, options = {}) {
    return options.reduced ? 0 : (Number.isFinite(t) ? t : 0);
  }

  // --- Optional Canvas 2D stable-shape renderers ---

  function drawScoutFocus(ctx, t, options = {}) {
    const spec = scoutFocusSpec(t, options);
    const r = spec.ringRadius;
    const accent = options.color || '#9bfff0';
    const edge = options.edgeColor || '#102727';

    ctx.save();
    if (options.scale && options.scale !== 1) ctx.scale(options.scale, options.scale);

    ctx.fillStyle = `rgba(131, 255, 224, ${spec.fillAlpha})`;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = edge;
    ctx.lineWidth = 4.55 * spec.strokeWidthScale;
    ctx.stroke();

    if (!spec.reduced) {
      ctx.shadowColor = '#26ebcb';
      ctx.shadowBlur = 5;
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.3 * spec.strokeWidthScale;
    ctx.stroke();
    ctx.shadowBlur = 0;

    if (spec.innerRingRadius) {
      ctx.beginPath();
      ctx.arc(0, 0, spec.innerRingRadius, 0, TAU);
      ctx.strokeStyle = '#ffffffcc';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    for (let k = 0; k < 4; k++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(r + 0.7, 0);
      ctx.lineTo(r + 0.7 + spec.tickLength, 0);
      ctx.strokeStyle = edge;
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = '#baffed';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
    return spec;
  }

  function drawSiteHalo(ctx, x, y, radius, color, t, k = 1, options = {}) {
    const spec = siteHaloSpec(t, radius, k, options);
    const cream = options.bracketColor || '#fff5dc';
    const edge = options.edgeColor || '#18241eab';

    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.arc(0, 0, spec.radius, 0, TAU);
    ctx.fillStyle = (color || '#ffca62') + '18';
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 4 * k;
    ctx.stroke();
    ctx.strokeStyle = color || '#ffca62';
    ctx.lineWidth = (spec.doubleRing ? 2.4 : 2) * k;
    ctx.stroke();

    if (spec.doubleRing && spec.innerRadius) {
      ctx.beginPath();
      ctx.arc(0, 0, spec.innerRadius, 0, TAU);
      ctx.strokeStyle = cream;
      ctx.lineWidth = 1.4 * k;
      ctx.stroke();
    }

    ctx.rotate(spec.rotation);
    ctx.lineCap = 'round';
    const halfSpan = spec.arcSpan / 2;
    for (let q = 0; q < 4; q++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.arc(0, 0, spec.outerRadius, -halfSpan, halfSpan);
      ctx.strokeStyle = edge;
      ctx.lineWidth = 4.8 * k;
      ctx.stroke();
      ctx.strokeStyle = cream;
      ctx.lineWidth = 3 * k;
      ctx.stroke();
    }
    ctx.restore();
    return spec;
  }

  function drawWaypointFlag(ctx, x, y, t, k = 1, options = {}) {
    const spec = waypointFlagSpec(t, options);
    const cream = options.creamColor || '#fff5dc';
    const flagFill = options.flagColor || '#71f5d3';
    const ink = options.edgeColor || '#20332b';

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);

    if (spec.reduced) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.arc(0, 0, spec.rippleRadius, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = cream;
      ctx.stroke();
    } else {
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(255,251,210,${spec.rippleAlpha})`;
      ctx.beginPath();
      ctx.arc(0, 0, spec.rippleRadius, 0, TAU);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, spec.innerDotRadius, 0, TAU);
    ctx.moveTo(0, -spec.innerDotRadius);
    ctx.lineTo(0, -31);
    ctx.lineWidth = 4;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.lineWidth = 1.9;
    ctx.strokeStyle = cream;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -31);
    ctx.lineTo(19, -24 + spec.flagTipOffsetY);
    ctx.lineTo(0, -16);
    ctx.closePath();
    ctx.fillStyle = flagFill;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.stroke();

    ctx.restore();
    return spec;
  }

  function drawAlertMarker(ctx, x, y, radius, color, kind, t, k = 1, options = {}) {
    const spec = alertCueSpec(kind, t, options);
    const ink = options.edgeColor || '#12201b';
    const strokeColor = color || '#ffa086';

    ctx.save();
    if (options.stale) ctx.setLineDash([4 * k, 5 * k]);

    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + spec.rotation;
      ctx.moveTo(x + Math.cos(a - 0.45) * radius, y + Math.sin(a - 0.45) * radius);
      ctx.arc(x, y, radius, a - 0.45, a + 0.45);
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5 * k;
    ctx.stroke();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.3 * k;
    ctx.stroke();

    if (spec.reduced && spec.doubleBorder) {
      ctx.setLineDash([]);
      const bx = x;
      const by = y - radius - 12 * k;
      const d = 10 * k;
      ctx.beginPath();
      ctx.moveTo(bx, by - d);
      ctx.lineTo(bx + d, by);
      ctx.lineTo(bx, by + d);
      ctx.lineTo(bx - d, by);
      ctx.closePath();
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.lineWidth = 2 * k;
      ctx.strokeStyle = strokeColor;
      ctx.stroke();

      ctx.fillStyle = '#fff5dc';
      ctx.font = `700 ${Math.round(12 * k)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.badgeGlyph, bx, by + 0.5 * k);
    }

    ctx.restore();
    return spec;
  }

  /**
   * Create a live reduced-motion preference tracker bound to `host.matchMedia`.
   * Safe when `host`, `matchMedia`, `addEventListener`, or `addListener` is absent.
   */
  function createMotionPreference(host = defaultHost()) {
    const mql = resolveMediaQuery(host);
    const listeners = new Set();
    let lastMqlMatches = Boolean(mql && mql.matches);
    let current = lastMqlMatches;
    let listenerMode = null;

    function buildState(reduced) {
      return {
        reduced,
        query: REDUCED_MOTION_QUERY,
        available: Boolean(mql),
      };
    }

    function publish(next) {
      const normalized = Boolean(next);
      if (normalized === current) return false;
      current = normalized;
      const state = buildState(current);
      for (const fn of [...listeners]) {
        fn(current, state);
      }
      return true;
    }

    function syncFromMql() {
      if (!mql) return current;
      const next = Boolean(mql.matches);
      if (next !== lastMqlMatches) {
        lastMqlMatches = next;
        publish(next);
      }
      return current;
    }

    function snapshot() {
      return buildState(syncFromMql());
    }

    function onMediaChange(event) {
      const hasEventMatches = event && typeof event.matches === 'boolean';
      const next = hasEventMatches ? event.matches : Boolean(mql && mql.matches);
      if (mql && typeof mql.matches === 'boolean') {
        lastMqlMatches = Boolean(mql.matches);
      }
      publish(next);
    }

    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onMediaChange);
        listenerMode = 'event';
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(onMediaChange);
        listenerMode = 'legacy';
      }
    }

    function isReduced() {
      return syncFromMql();
    }

    function subscribe(listener, options = {}) {
      if (typeof listener !== 'function') {
        throw new TypeError('Motion preference listener must be a function');
      }
      if (options && options.immediate) {
        const state = snapshot();
        listeners.add(listener);
        listener(state.reduced, state);
      } else {
        listeners.add(listener);
      }
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        listeners.delete(listener);
      };
    }

    function syncDocument(doc = typeof document !== 'undefined' ? document : null) {
      const reduced = isReduced();
      if (doc && doc.documentElement && typeof doc.documentElement.setAttribute === 'function') {
        doc.documentElement.setAttribute('data-reduced-motion', reduced ? 'true' : 'false');
      }
      return reduced;
    }

    function destroy() {
      if (mql) {
        if (listenerMode === 'event' && typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', onMediaChange);
        } else if (listenerMode === 'legacy' && typeof mql.removeListener === 'function') {
          mql.removeListener(onMediaChange);
        }
      }
      listenerMode = null;
      listeners.clear();
    }

    return {
      query: REDUCED_MOTION_QUERY,
      available: Boolean(mql),
      get reduced() {
        return isReduced();
      },
      isReduced,
      snapshot,
      subscribe,
      syncDocument,
      destroy,
      stepCameraValue: (cur, tgt, dt, opts = {}) =>
        stepCameraValue(cur, tgt, dt, { ...opts, reduced: opts.reduced ?? isReduced() }),
      stepCamera: (cur, tgt, dt, opts = {}) =>
        stepCamera(cur, tgt, dt, { ...opts, reduced: opts.reduced ?? isReduced() }),
      scoutFocusSpec: (t, opts = {}) =>
        scoutFocusSpec(t, { ...opts, reduced: opts.reduced ?? isReduced() }),
      siteHaloSpec: (t, r, k, opts = {}) =>
        siteHaloSpec(t, r, k, { ...opts, reduced: opts.reduced ?? isReduced() }),
      waypointFlagSpec: (t, opts = {}) =>
        waypointFlagSpec(t, { ...opts, reduced: opts.reduced ?? isReduced() }),
      alertCueSpec: (kind, t, opts = {}) =>
        alertCueSpec(kind, t, { ...opts, reduced: opts.reduced ?? isReduced() }),
      routeDisplaySpec: (t, busy, opts = {}) =>
        routeDisplaySpec(t, busy, { ...opts, reduced: opts.reduced ?? isReduced() }),
      ambientLightTime: (t, opts = {}) =>
        ambientLightTime(t, { ...opts, reduced: opts.reduced ?? isReduced() }),
      drawScoutFocus: (ctx, t, opts = {}) =>
        drawScoutFocus(ctx, t, { ...opts, reduced: opts.reduced ?? isReduced() }),
      drawSiteHalo: (ctx, x, y, r, color, t, k, opts = {}) =>
        drawSiteHalo(ctx, x, y, r, color, t, k, { ...opts, reduced: opts.reduced ?? isReduced() }),
      drawWaypointFlag: (ctx, x, y, t, k, opts = {}) =>
        drawWaypointFlag(ctx, x, y, t, k, { ...opts, reduced: opts.reduced ?? isReduced() }),
      drawAlertMarker: (ctx, x, y, r, color, kind, t, k, opts = {}) =>
        drawAlertMarker(ctx, x, y, r, color, kind, t, k, { ...opts, reduced: opts.reduced ?? isReduced() }),
    };
  }

  return {
    REDUCED_MOTION_QUERY,
    createMotionPreference,
    stepCameraValue,
    stepCamera,
    scoutFocusSpec,
    siteHaloSpec,
    waypointFlagSpec,
    alertCueSpec,
    routeDisplaySpec,
    ambientLightTime,
    drawScoutFocus,
    drawSiteHalo,
    drawWaypointFlag,
    drawAlertMarker,
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = LawnMotion;
} else if (typeof globalThis !== 'undefined') {
  globalThis.LawnMotion = LawnMotion;
}
