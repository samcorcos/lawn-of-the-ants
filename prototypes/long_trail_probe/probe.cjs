#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const MAP_WIDTH = 3600;
const MAP_HEIGHT = 2400;
const SCOUT_SIGHT = 360;
const WORKER_SIGHT = 235;
const ENGAGE_RANGE = 167;
const SIEGE_RANGE = 125;
const DEFAULT_STALL_TICKS = 90;
const DEFAULT_PARTY_SIZE = 5;
const DEFAULT_RESERVE_MIN = 3;
const DEFAULT_MAX_TICKS = 15000;
const DEFAULT_SAMPLE_EVERY = 30;

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clampPoint(p) {
  return {
    x: Math.max(40, Math.min(MAP_WIDTH - 40, p.x)),
    y: Math.max(40, Math.min(MAP_HEIGHT - 40, p.y)),
  };
}

function clearOfRocks(p, rocks, margin = 35) {
  let out = clampPoint(p);
  for (const r of rocks || []) {
    const dx = out.x - r.x;
    const dy = out.y - r.y;
    const d = Math.hypot(dx, dy);
    const limit = r.r + margin;
    if (d < limit) {
      const angle = d < 1e-3 ? 0 : Math.atan2(dy, dx);
      out = clampPoint({
        x: r.x + Math.cos(angle) * limit,
        y: r.y + Math.sin(angle) * limit,
      });
    }
  }
  return out;
}

/**
 * Generate a player-view-only scout sweep across the yard using map bounds and
 * static rock geometry. Never reads or infers hidden rival coordinates.
 */
function buildScoutWaypoints(state) {
  const rocks = state.rocks || [];
  const home = state.nests?.[0] || { x: 455, y: 1200 };
  const goEastFromTop = home.y <= MAP_HEIGHT / 2;
  const raw = goEastFromTop
    ? [
        { x: 1180, y: 720 },
        { x: 1800, y: 700 },
        { x: 2480, y: 700 },
        { x: 3140, y: 690 },
        { x: 3140, y: 1180 },
        { x: 3140, y: 1640 },
        { x: 2660, y: 1680 },
        { x: 2660, y: 720 },
        { x: 3320, y: 1200 },
      ]
    : [
        { x: 1180, y: 1680 },
        { x: 1800, y: 1700 },
        { x: 2480, y: 1700 },
        { x: 3140, y: 1640 },
        { x: 3140, y: 1180 },
        { x: 3140, y: 690 },
        { x: 2660, y: 720 },
        { x: 2660, y: 1680 },
        { x: 3320, y: 1200 },
      ];
  return raw.map((p) => clearOfRocks(p, rocks));
}

function workerBitmask(ids) {
  let mask = 0;
  for (const id of ids) {
    if (id >= 0 && id < 31) {
      mask |= 1 << id;
    }
  }
  return mask >>> 0;
}

/**
 * Player-view-only order planner.
 * - Assigns reserve workers to visibly discovered food patches (never hidden food).
 * - Steers the scout along map-geometry waypoints until nests[1] becomes non-null.
 * - Once nests[1] is visibly discovered and enough workers exist to keep a reserve,
 *   dispatches a party of 4-6 workers to the discovered entrance coordinates.
 */
class ProbeController {
  constructor(options = {}) {
    this.partySize = options.partySize ?? DEFAULT_PARTY_SIZE;
    if (this.partySize < 4 || this.partySize > 6) {
      throw new RangeError(`partySize must be between 4 and 6, got ${this.partySize}`);
    }
    this.reserveMin = options.reserveMin ?? DEFAULT_RESERVE_MIN;
    if (this.reserveMin < 1) {
      throw new RangeError(`reserveMin must be >= 1, got ${this.reserveMin}`);
    }
    this.waypoints = null;
    this.waypointIndex = 0;
    this.scoutHoldIssued = false;
    this.partyIds = null;
    this.attackIssuedTick = null;
    this.discoveredEntrance = null;
    this.ordersIssued = [];
  }

  decideOrders(state) {
    const orders = [];
    if (state.end) return orders;

    const myAnts = (state.ants || []).filter((a) => a.side === 0);
    const scout = myAnts.find((a) => a.id === 0);
    const workers = myAnts.filter((a) => a.id !== 0);
    const home = state.nests?.[0] || { x: 455, y: 1200 };
    const nest1 = state.nests?.[1] ?? null;

    if (!this.waypoints) {
      this.waypoints = buildScoutWaypoints(state);
    }

    if (nest1 && !this.discoveredEntrance) {
      this.discoveredEntrance = { x: nest1.x, y: nest1.y };
    }

    // 1. Scout toward eastern search waypoints while entrance is undiscovered.
    if (!this.discoveredEntrance && scout) {
      const target = this.waypoints[this.waypointIndex];
      if (dist(scout, target) <= 70 && this.waypointIndex < this.waypoints.length - 1) {
        this.waypointIndex++;
      }
      const nextTarget = this.waypoints[this.waypointIndex];
      const needsMove =
        scout.job === 0 ||
        dist({ x: scout.tx, y: scout.ty }, nextTarget) > 20;
      if (needsMove) {
        orders.push({
          tick: state.tick,
          mask: 1,
          job: 1,
          x: nextTarget.x,
          y: nextTarget.y,
          patch: -1,
          reason: 'scout_sweep',
        });
      }
    } else if (this.discoveredEntrance && scout && !this.scoutHoldIssued) {
      // Pull the scout back to a safe mid-yard staging point so attack-party
      // sight alone determines whether the entrance remains observed.
      const hold = clearOfRocks({ x: 1800, y: 700 }, state.rocks);
      orders.push({
        tick: state.tick,
        mask: 1,
        job: 1,
        x: hold.x,
        y: hold.y,
        patch: -1,
        reason: 'scout_clear_entrance',
      });
      this.scoutHoldIssued = true;
    }

    // 2. Dispatch attack party of 4-6 unloaded workers ONLY after nests[1] is
    // visibly discovered and enough workers exist to keep the reserve.
    const unloadedWorkers = workers.filter((a) => a.load === 0);
    if (
      this.discoveredEntrance &&
      this.partyIds === null &&
      workers.length >= this.partySize + this.reserveMin &&
      unloadedWorkers.length >= this.partySize
    ) {
      const candidates = [...unloadedWorkers].sort((a, b) => {
        const aIdle = a.job === 0 ? 0 : 1;
        const bIdle = b.job === 0 ? 0 : 1;
        if (aIdle !== bIdle) return aIdle - bIdle;
        return b.hp - a.hp || b.id - a.id;
      });
      const chosen = candidates.slice(0, this.partySize).map((a) => a.id);
      this.partyIds = new Set(chosen);
      this.attackIssuedTick = state.tick;
      orders.push({
        tick: state.tick,
        mask: workerBitmask(chosen),
        job: 6,
        x: this.discoveredEntrance.x,
        y: this.discoveredEntrance.y,
        patch: -1,
        reason: 'dispatch_attack_party',
      });
    }

    // 3. Keep reserve workers harvesting visible food patches or guarding home.
    const partySet = this.partyIds || new Set();
    const reserveWorkers = workers.filter((a) => !partySet.has(a.id));
    const visibleFood = (state.food || [])
      .map((f, index) => (f ? { ...f, index } : null))
      .filter((f) => f !== null && f.stock > 0)
      .sort((a, b) => dist(home, a) - dist(home, b));

    const patchLoad = new Map();
    for (const f of visibleFood) patchLoad.set(f.index, 0);
    for (const w of reserveWorkers) {
      if ((w.job === 2 || w.job === 3) && patchLoad.has(w.patch)) {
        patchLoad.set(w.patch, patchLoad.get(w.patch) + 1);
      }
    }

    // Defend home if any visible rival is threatening the player nest.
    const homeThreat = (state.ants || []).find(
      (a) => a.side === 1 && dist(a, home) <= 450
    );
    if (homeThreat) {
      const defenders = reserveWorkers.filter(
        (w) => w.job === 0 && w.load === 0
      );
      if (defenders.length > 0) {
        orders.push({
          tick: state.tick,
          mask: workerBitmask(defenders.map((w) => w.id)),
          job: 5,
          x: homeThreat.x,
          y: homeThreat.y,
          patch: -1,
          reason: 'reserve_home_defense',
        });
      }
    } else {
      for (const f of visibleFood) {
        const current = patchLoad.get(f.index) || 0;
        const need = Math.max(0, 3 - current);
        if (need === 0) continue;
        const idle = reserveWorkers.filter(
          (w) =>
            w.job === 0 &&
            w.load === 0 &&
            !orders.some((o) => (o.mask & (1 << w.id)) !== 0)
        );
        if (idle.length === 0) break;
        const batch = idle.slice(0, need);
        patchLoad.set(f.index, current + batch.length);
        orders.push({
          tick: state.tick,
          mask: workerBitmask(batch.map((w) => w.id)),
          job: 2,
          x: f.x,
          y: f.y,
          patch: f.index,
          reason: 'reserve_forage',
        });
      }
    }

    for (const o of orders) this.ordersIssued.push(o);
    return orders;
  }
}

/**
 * Observe a sequence of player-view frames and produce exact visibility-aware
 * siege metrics and outcome classification.
 *
 * Strictly player-view only:
 * - Entrance HP is recorded ONLY when nests[1] is non-null and hp >= 0.
 *   Otherwise recorded as null (never equated with healthy or carried forward).
 * - Uninterrupted no-damage intervals strictly break on any sight gap or when
 *   no party attacker remains in engage range.
 */
function observeTrace(frames, options = {}) {
  const stallThresholdTicks = options.stallThresholdTicks ?? DEFAULT_STALL_TICKS;
  const explicitPartyIds = options.partyIds ? new Set(options.partyIds) : null;
  const trackedPartyIds = new Set(explicitPartyIds || []);
  const attackStartTick = options.attackStartTick ?? null;

  const samples = [];
  const noDamageIntervals = [];
  const engagementSightGaps = [];

  let discovered = false;
  let discoveryTick = null;
  let entrancePos = null;
  let lastKnownHp = null;
  let lastSeenTick = null;
  let everSawParty = explicitPartyIds ? explicitPartyIds.size > 0 : false;
  let hadPartyPresence = false;
  let victoryObserved = false;
  let victoryTick = null;
  let activeNoDmg = null;
  let openSightGap = null;

  const sortedFrames = [...frames].sort((a, b) => a.tick - b.tick);

  function closeActiveNoDmg() {
    if (!activeNoDmg) return;
    const durationTicks = activeNoDmg.lastTick - activeNoDmg.startTick;
    if (durationTicks > 0) {
      noDamageIntervals.push({
        startTick: activeNoDmg.startTick,
        endTick: activeNoDmg.lastTick,
        durationTicks,
        hp: activeNoDmg.endHp,
        maxVisibleEnemies: activeNoDmg.maxVisibleEnemies,
        minPartyInSiege: activeNoDmg.minPartyInSiege,
      });
    }
    activeNoDmg = null;
  }

  function closeOpenSightGap(nextVisibleTick) {
    if (!openSightGap) return;
    engagementSightGaps.push({
      startTick: openSightGap.startTick,
      endTick: openSightGap.lastUnseenTick,
      lastVisibleTick: openSightGap.lastVisibleTick,
      nextVisibleTick,
      unseenTicks: openSightGap.lastUnseenTick - openSightGap.startTick,
      gapSpanTicks:
        openSightGap.lastVisibleTick !== null && nextVisibleTick !== null
          ? nextVisibleTick - openSightGap.lastVisibleTick
          : openSightGap.lastUnseenTick - openSightGap.startTick,
    });
    openSightGap = null;
  }

  for (const frame of sortedFrames) {
    const tick = frame.tick;
    const ants = frame.ants || [];
    const nest1 = frame.nests?.[1] ?? null;

    if (nest1) {
      if (!discovered) {
        discovered = true;
        discoveryTick = tick;
      }
      entrancePos = { x: nest1.x, y: nest1.y };
    }

    const visible = Boolean(
      nest1 && typeof nest1.hp === 'number' && nest1.hp >= 0
    );
    const recordedHp = visible ? nest1.hp : null;

    if (visible) {
      lastKnownHp = recordedHp;
      lastSeenTick = tick;
    }

    if (frame.end === 1 || frame.end === 2 || (visible && recordedHp === 0)) {
      victoryObserved = true;
      if (victoryTick === null) victoryTick = tick;
    }

    if (!explicitPartyIds) {
      for (const a of ants) {
        if (a.side === 0 && a.id !== 0 && (a.job === 5 || a.job === 6)) {
          trackedPartyIds.add(a.id);
          everSawParty = true;
        }
      }
    }

    const aliveParty = ants.filter(
      (a) => a.side === 0 && trackedPartyIds.has(a.id) && a.hp > 0
    );
    const partyAlive = aliveParty.length;
    const reserveCount = ants.filter(
      (a) => a.side === 0 && a.id !== 0 && !trackedPartyIds.has(a.id) && a.hp > 0
    ).length;

    let partyInSightRange = 0;
    let partyInEngageRange = 0;
    let partyInSiegeRange = 0;
    let partyDueling = 0;
    let visibleEnemiesNearEntrance = 0;

    if (entrancePos) {
      for (const a of aliveParty) {
        const d = dist(a, entrancePos);
        if (d <= WORKER_SIGHT) partyInSightRange++;
        if (d <= ENGAGE_RANGE) partyInEngageRange++;
        if (d <= SIEGE_RANGE) partyInSiegeRange++;
        if (a.duel) partyDueling++;
      }
      for (const e of ants) {
        if (e.side === 1 && dist(e, entrancePos) <= WORKER_SIGHT) {
          visibleEnemiesNearEntrance++;
        }
      }
    }

    const partyPresent = partyInEngageRange > 0;
    if (partyPresent) hadPartyPresence = true;

    const attackActive =
      hadPartyPresence ||
      (everSawParty && (attackStartTick === null || tick >= attackStartTick));

    if (visible) {
      if (openSightGap) {
        closeOpenSightGap(tick);
      }
    } else if (hadPartyPresence && partyAlive > 0 && !victoryObserved) {
      if (!openSightGap) {
        openSightGap = {
          startTick: tick,
          lastUnseenTick: tick,
          lastVisibleTick: lastSeenTick,
        };
      } else {
        openSightGap.lastUnseenTick = tick;
      }
    } else if (openSightGap && partyAlive === 0) {
      // Party died while sight was open; discard trailing post-wipe unseen gap
      // only if the gap started when they routed/died; keep earlier mid-fight gaps.
      if (openSightGap.startTick === tick) {
        openSightGap = null;
      }
    }

    if (visible && partyPresent) {
      if (!activeNoDmg) {
        activeNoDmg = {
          startTick: tick,
          lastTick: tick,
          startHp: recordedHp,
          endHp: recordedHp,
          maxVisibleEnemies: visibleEnemiesNearEntrance,
          minPartyInSiege: partyInSiegeRange,
        };
      } else if (recordedHp < activeNoDmg.endHp) {
        closeActiveNoDmg();
        activeNoDmg = {
          startTick: tick,
          lastTick: tick,
          startHp: recordedHp,
          endHp: recordedHp,
          maxVisibleEnemies: visibleEnemiesNearEntrance,
          minPartyInSiege: partyInSiegeRange,
        };
      } else {
        activeNoDmg.lastTick = tick;
        activeNoDmg.endHp = recordedHp;
        activeNoDmg.maxVisibleEnemies = Math.max(
          activeNoDmg.maxVisibleEnemies,
          visibleEnemiesNearEntrance
        );
        activeNoDmg.minPartyInSiege = Math.min(
          activeNoDmg.minPartyInSiege,
          partyInSiegeRange
        );
      }
    } else {
      closeActiveNoDmg();
    }

    samples.push({
      tick,
      discovered,
      visible,
      hp: recordedHp,
      partyAlive,
      reserveCount,
      partyInSightRange,
      partyInEngageRange,
      partyInSiegeRange,
      partyPresent,
      partyDueling,
      visibleEnemiesNearEntrance,
      attackActive,
      end: frame.end ?? 0,
    });
  }

  closeActiveNoDmg();
  if (openSightGap) {
    closeOpenSightGap(null);
  }

  const longestVisibleNoDamageInterval = noDamageIntervals.reduce(
    (max, iv) => Math.max(max, iv.durationTicks),
    0
  );
  const qualifyingStallIntervals = noDamageIntervals.filter(
    (iv) => iv.durationTicks >= stallThresholdTicks
  );

  const lastSample = samples[samples.length - 1] || null;
  const visibleSamples = samples.filter((s) => s.visible);
  const unseenAfterDiscoverySamples = samples.filter(
    (s) => s.discovered && !s.visible
  );

  const outcome = classifyOutcome({
    victoryObserved,
    discovered,
    everSawParty,
    hadPartyPresence,
    engagementSightGaps,
    qualifyingStallIntervals,
    lastSample,
  });

  return {
    outcome,
    discovered,
    discoveryTick,
    entrancePos,
    victoryObserved,
    victoryTick,
    partyIds: [...trackedPartyIds].sort((a, b) => a - b),
    hadPartyPresence,
    lastKnownHp,
    lastSeenTick,
    visibleSampleCount: visibleSamples.length,
    unseenAfterDiscoveryCount: unseenAfterDiscoverySamples.length,
    longestVisibleNoDamageInterval,
    stallThresholdTicks,
    noDamageIntervals,
    qualifyingStallIntervals,
    engagementSightGaps,
    finalState: lastSample
      ? {
          tick: lastSample.tick,
          visible: lastSample.visible,
          hp: lastSample.hp,
          partyAlive: lastSample.partyAlive,
          reserveCount: lastSample.reserveCount,
          partyInEngageRange: lastSample.partyInEngageRange,
          partyInSiegeRange: lastSample.partyInSiegeRange,
          end: lastSample.end,
        }
      : null,
    samples,
  };
}

function classifyOutcome({
  victoryObserved,
  discovered,
  everSawParty,
  hadPartyPresence,
  engagementSightGaps,
  qualifyingStallIntervals,
  lastSample,
}) {
  if (victoryObserved) {
    return 'victory';
  }
  if (!discovered) {
    return 'visibility_gap';
  }
  const partyAliveAtEnd = lastSample ? lastSample.partyAlive > 0 : false;
  const partyInRangeAtEnd = lastSample
    ? lastSample.partyInEngageRange > 0
    : false;
  const visibleAtEnd = lastSample ? lastSample.visible : false;

  if (everSawParty && !partyAliveAtEnd) {
    return 'failed_attack';
  }
  if (engagementSightGaps.length > 0) {
    return 'visibility_gap';
  }
  if (everSawParty && !visibleAtEnd && partyAliveAtEnd) {
    return 'visibility_gap';
  }
  if (hadPartyPresence && !partyInRangeAtEnd) {
    return 'failed_attack';
  }
  if (qualifyingStallIntervals.length >= 2) {
    return 'repeated_interruption';
  }
  return 'unresolved_fight';
}

/**
 * Hand-computed observation fixture covering a sight gap during an active
 * attack.
 *
 * Hand computation:
 * - Entrance at (3145, 1200) is known; party IDs [4, 5, 6, 7, 8] engage.
 * - tick 100: visible, hp=90, 5 in range -> baseline hp=90
 * - tick 130: visible, hp=88, 5 in range -> damage (90->88), noDmg resets to 130
 * - tick 160: visible, hp=88, 5 in range -> 30 ticks without damage [130..160]
 * - tick 190: UNSEEN (hp=-1 -> null), 4 alive out of sight -> closes [130..160] (30t)
 * - tick 220: UNSEEN (hp=-1 -> null), 4 alive out of sight
 * - tick 250: visible, hp=88, 4 in range -> sight gap closed; fresh baseline at 250
 * - tick 280: visible, hp=88, 4 in range -> 30 ticks without damage [250..280]
 * - tick 310: visible, hp=85, 4 in range -> damage (88->85), closes [250..280] (30t)
 *
 * Expected summary:
 * - Recorded hp series: [90, 88, 88, null, null, 88, 88, 85]
 * - Longest uninterrupted visible interval without damage: 30 ticks
 *   (MUST NOT bridge across the 190..220 sight gap to report 90 or 120 ticks)
 * - engagementSightGaps: 1 gap (ticks 190..220, lastVisible=160, nextVisible=250)
 * - outcome: 'visibility_gap'
 */
const HAND_COMPUTED_SIGHT_GAP_FIXTURE = (() => {
  const entrance = { x: 3145, y: 1200 };
  const partyAt = (ids, x, y) =>
    ids.map((id, i) => ({
      id,
      side: 0,
      x: x + i * 6,
      y,
      hp: 100,
      job: 6,
      tx: entrance.x,
      ty: entrance.y,
      patch: -1,
      load: 0,
      hit: 0,
      duel: true,
    }));
  const reserve = [
    { id: 1, side: 0, x: 520, y: 1180, hp: 100, job: 2, tx: 710, ty: 1090, patch: 0, load: 0, hit: 0, duel: false },
    { id: 2, side: 0, x: 540, y: 1200, hp: 100, job: 2, tx: 710, ty: 1090, patch: 0, load: 1, hit: 0, duel: false },
    { id: 3, side: 0, x: 560, y: 1220, hp: 100, job: 2, tx: 640, ty: 1490, patch: 1, load: 0, hit: 0, duel: false },
  ];
  const makeFrame = (tick, hp, partyIds, px, py) => ({
    tick,
    end: 0,
    ants: [...reserve, ...partyAt(partyIds, px, py)],
    nests: [
      { x: 455, y: 1200, hp: 100, stock: 6, count: reserve.length + partyIds.length },
      { x: entrance.x, y: entrance.y, hp, stock: -1, count: 0 },
    ],
  });
  return [
    makeFrame(100, 90, [4, 5, 6, 7, 8], 3050, 1200),
    makeFrame(130, 88, [4, 5, 6, 7, 8], 3050, 1200),
    makeFrame(160, 88, [4, 5, 6, 7, 8], 3050, 1200),
    makeFrame(190, -1, [4, 5, 6, 7], 2840, 1200),
    makeFrame(220, -1, [4, 5, 6, 7], 2860, 1200),
    makeFrame(250, 88, [4, 5, 6, 7], 3055, 1200),
    makeFrame(280, 88, [4, 5, 6, 7], 3055, 1200),
    makeFrame(310, 85, [4, 5, 6, 7], 3055, 1200),
  ];
})();

function readWasmView(exports, decoder = new TextDecoder()) {
  const ptr = exports.view();
  const byteLength = exports.len();
  const bytes = new Uint8Array(exports.memory.buffer, ptr, byteLength);
  return JSON.parse(decoder.decode(bytes));
}

function runWasmProbe(wasmPath, options = {}) {
  const seed = options.seed ?? 2026;
  const level = options.level ?? 1;
  const partySize = options.partySize ?? DEFAULT_PARTY_SIZE;
  const reserveMin = options.reserveMin ?? DEFAULT_RESERVE_MIN;
  const maxTicks = options.maxTicks ?? DEFAULT_MAX_TICKS;
  const sampleEvery = options.sampleEvery ?? DEFAULT_SAMPLE_EVERY;
  const stallThresholdTicks = options.stallThresholdTicks ?? DEFAULT_STALL_TICKS;

  const absPath = path.resolve(wasmPath);
  const module = new WebAssembly.Module(fs.readFileSync(absPath));
  const w = new WebAssembly.Instance(module).exports;
  const decoder = new TextDecoder();

  w.init(seed, level);
  const controller = new ProbeController({ partySize, reserveMin });
  const frames = [];

  for (let tick = 0; tick <= maxTicks; tick++) {
    const state = readWasmView(w, decoder);
    const issued = controller.decideOrders(state);
    for (const o of issued) {
      w.order(o.mask, o.job, o.x, o.y, o.patch);
    }
    if (tick % sampleEvery === 0 || state.end !== 0 || issued.length > 0) {
      frames.push(state);
    }
    if (state.end !== 0) {
      break;
    }
    if (tick < maxTicks) {
      w.step();
    }
  }

  const analysis = observeTrace(frames, {
    partyIds: controller.partyIds ? [...controller.partyIds] : undefined,
    attackStartTick: controller.attackIssuedTick,
    stallThresholdTicks,
  });

  return {
    wasmPath: absPath,
    seed,
    level,
    partySize,
    reserveMin,
    maxTicks,
    sampleEvery,
    attackIssuedTick: controller.attackIssuedTick,
    ordersCount: controller.ordersIssued.length,
    ...analysis,
  };
}

function parseCliArgs(argv) {
  const opts = {
    wasm: null,
    seed: 2026,
    level: 1,
    partySize: DEFAULT_PARTY_SIZE,
    reserveMin: DEFAULT_RESERVE_MIN,
    maxTicks: DEFAULT_MAX_TICKS,
    sampleEvery: DEFAULT_SAMPLE_EVERY,
    stallTicks: DEFAULT_STALL_TICKS,
    json: false,
    selfTest: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--self-test') opts.selfTest = true;
    else if (arg === '--wasm') opts.wasm = argv[++i];
    else if (arg === '--seed') opts.seed = Number(argv[++i]);
    else if (arg === '--level') opts.level = Number(argv[++i]);
    else if (arg === '--party-size') opts.partySize = Number(argv[++i]);
    else if (arg === '--reserve-min') opts.reserveMin = Number(argv[++i]);
    else if (arg === '--max-ticks') opts.maxTicks = Number(argv[++i]);
    else if (arg === '--sample-every') opts.sampleEvery = Number(argv[++i]);
    else if (arg === '--stall-ticks') opts.stallTicks = Number(argv[++i]);
    else if (!arg.startsWith('-') && !opts.wasm) opts.wasm = arg;
    else throw new Error(`Unknown or incomplete argument: ${arg}`);
  }
  return opts;
}

function formatHelp() {
  return [
    'Usage:',
    '  node prototypes/long_trail_probe/probe.cjs --wasm /path/to/game.wasm [options]',
    '  node prototypes/long_trail_probe/probe.cjs --self-test',
    '',
    'Options:',
    '  --wasm <path>         Explicit local path to compiled Long Trail game.wasm',
    '  --seed <int>          Match seed (default: 2026)',
    '  --level <int>         Rival level 0=Calm, 1=Wild, 2=Hard (default: 1)',
    '  --party-size <4..6>   Attack party worker count (default: 5)',
    '  --reserve-min <int>   Minimum reserve workers kept home/foraging (default: 3)',
    '  --max-ticks <int>     Tick budget at 30 Hz (default: 15000)',
    '  --sample-every <int>  View sampling cadence in ticks (default: 30)',
    '  --stall-ticks <int>   Min visible no-damage ticks per stall (default: 90)',
    '  --json                Emit full JSON summary',
    '  --self-test           Run author-written synthetic observation & order tests',
    '',
    'Suggested in-game reproduction (The-Long-Trail.html):',
    '  1. Start Wild difficulty on the default yard (seed 2026).',
    '  2. Left-click the two nearby clover patches to send 3+3 workers foraging.',
    '  3. Select scout (1) and steer east around the planter until the red entrance',
    '     is visibly sighted, then pull the scout back to mid-yard.',
    '  4. Select 5 workers (leaving >=3 harvesting/at home) and right-click the',
    '     discovered red entrance to order an attack.',
    '  5. Keep camera on the entrance and watch whether all 5 hold siege range',
    '     (<125) or stall across multiple emergency spawns without HP dropping.',
  ].join('\n');
}

function runSelfTest() {
  // Verify hand-computed sight-gap fixture inline
  const sightGap = observeTrace(HAND_COMPUTED_SIGHT_GAP_FIXTURE, {
    partyIds: [4, 5, 6, 7, 8],
    stallThresholdTicks: 90,
  });
  assert.deepEqual(
    sightGap.samples.map((s) => s.hp),
    [90, 88, 88, null, null, 88, 88, 85]
  );
  assert.equal(sightGap.longestVisibleNoDamageInterval, 30);
  assert.equal(sightGap.engagementSightGaps.length, 1);
  assert.equal(sightGap.outcome, 'visibility_gap');

  // Verify controller never attacks while nests[1] is null
  const ctrl = new ProbeController({ partySize: 5, reserveMin: 3 });
  const blindState = {
    tick: 0,
    end: 0,
    ants: [
      { id: 0, side: 0, x: 590, y: 1200, hp: 100, job: 0, tx: 590, ty: 1200, patch: -1, load: 0 },
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((id) => ({
        id,
        side: 0,
        x: 500 + id * 5,
        y: 1200,
        hp: 100,
        job: 0,
        tx: 500,
        ty: 1200,
        patch: -1,
        load: 0,
      })),
    ],
    food: [{ x: 710, y: 1090, kind: 0, stock: 16, last: 0 }, null],
    rocks: [{ x: 1800, y: 1200, r: 305 }],
    nests: [{ x: 455, y: 1200, hp: 100, stock: 0, count: 9 }, null],
  };
  const blindOrders = ctrl.decideOrders(blindState);
  assert.equal(blindOrders.some((o) => o.job === 6), false);
  assert.equal(ctrl.partyIds, null);
  return { sightGapOutcome: sightGap.outcome, passed: true };
}

function formatSummary(report) {
  const lines = [
    `Outcome: ${report.outcome}`,
    `Seed/Level: ${report.seed} / ${report.level} | Party size: ${report.partySize} (reserve >= ${report.reserveMin})`,
    `Discovery tick: ${report.discoveryTick ?? 'never'} | Attack tick: ${report.attackIssuedTick ?? 'not_dispatched'}`,
    `Longest uninterrupted visible no-damage interval: ${report.longestVisibleNoDamageInterval} ticks (threshold ${report.stallThresholdTicks})`,
    `Qualifying stalls: ${report.qualifyingStallIntervals.length} | Engagement sight gaps: ${report.engagementSightGaps.length}`,
  ];
  if (report.finalState) {
    lines.push(
      `Final state @ tick ${report.finalState.tick}: visible=${report.finalState.visible}, hp=${report.finalState.hp}, partyAlive=${report.finalState.partyAlive}, inEngage=${report.finalState.partyInEngageRange}, inSiege=${report.finalState.partyInSiegeRange}, reserve=${report.finalState.reserveCount}`
    );
  }
  return lines.join('\n');
}

if (require.main === module) {
  try {
    const opts = parseCliArgs(process.argv.slice(2));
    if (opts.help) {
      console.log(formatHelp());
      process.exit(0);
    }
    if (opts.selfTest) {
      const res = runSelfTest();
      console.log('SELF-TEST OK:', JSON.stringify(res));
      process.exit(0);
    }
    if (!opts.wasm) {
      console.error('Error: missing --wasm <path/to/game.wasm> (or pass --self-test).\n');
      console.error(formatHelp());
      process.exit(2);
    }
    const report = runWasmProbe(opts.wasm, opts);
    if (opts.json) {
      const { samples, ...summary } = report;
      console.log(JSON.stringify({ ...summary, sampleCount: samples.length }, null, 2));
    } else {
      console.log(formatSummary(report));
    }
  } catch (err) {
    console.error(err.message || err);
    process.exit(1);
  }
}

module.exports = {
  MAP_WIDTH,
  MAP_HEIGHT,
  SCOUT_SIGHT,
  WORKER_SIGHT,
  ENGAGE_RANGE,
  SIEGE_RANGE,
  DEFAULT_STALL_TICKS,
  DEFAULT_PARTY_SIZE,
  DEFAULT_RESERVE_MIN,
  HAND_COMPUTED_SIGHT_GAP_FIXTURE,
  ProbeController,
  buildScoutWaypoints,
  clearOfRocks,
  observeTrace,
  classifyOutcome,
  readWasmView,
  runWasmProbe,
  runSelfTest,
  parseCliArgs,
  formatHelp,
  formatSummary,
};
