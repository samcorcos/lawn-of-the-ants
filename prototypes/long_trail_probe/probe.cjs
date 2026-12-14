#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const MAP_WIDTH = 3600;
const MAP_HEIGHT = 2400;
const SCOUT_SIGHT = 360;
const WORKER_SIGHT = 235;
// In prototypes/long_trail/game.rs:
// - 167. is the ant-to-opponent chase/aggro radius for jobs 4..=6 (strict `< 167.`).
// - 125. is the ant-to-enemy-entrance siege radius for jobs 5..=6 (strict `< 125.`).
const ENGAGE_RANGE = 167;
const OPPONENT_ENGAGE_RANGE = 167;
const SIEGE_RANGE = 125;
const DEFAULT_STALL_TICKS = 90;
const DEFAULT_PARTY_SIZE = 5;
const DEFAULT_RESERVE_MIN = 3;
const DEFAULT_MAX_TICKS = 15000;
const DEFAULT_SAMPLE_EVERY = 30;

const SELECTION_COMPARISON_NOTE =
  'Approximate manual comparison: CLI worker selection order differs from manual mouse/drag selection in field.js; use orderTape for exact rounded replay.';

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function round2(n) {
  return Math.round(n * 100) / 100;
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

function hasMaskBit(mask, id) {
  return typeof mask === 'number' && id >= 0 && id < 31 && ((mask >>> id) & 1) !== 0;
}

/**
 * Player-view-only order planner.
 * - Assigns reserve workers to visibly discovered food patches (never hidden food).
 * - Steers the scout along map-geometry waypoints until nests[1] becomes non-null.
 * - Once nests[1] is visibly discovered and enough workers exist to keep a reserve,
 *   dispatches a party of 4-6 workers (job 6) to the discovered entrance coordinates.
 * - Retires fallen attacker slots (via `fallen` bitmask or fallback slot state)
 *   so same-tick or subsequent newborns hatching into reused IDs rejoin reserves.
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
    this.activePartyIds = new Set();
    this.retiredPartyIds = new Set();
    this.attackIssuedTick = null;
    this.discoveredEntrance = null;
    this.ordersIssued = [];
    this.orderTape = [];
  }

  _retireFallenPartySlots(state, myWorkers) {
    if (this.attackIssuedTick === null || state.tick <= this.attackIssuedTick) {
      return;
    }
    const workerById = new Map(myWorkers.map((w) => [w.id, w]));
    for (const id of [...this.activePartyIds]) {
      const ant = workerById.get(id);
      const fellViaBitmask = hasMaskBit(state.fallen, id);
      const missingOrDead = !ant || ant.hp <= 0;
      const slotReusedOrLeftAttack = ant && ant.job !== 6;
      if (fellViaBitmask || missingOrDead || slotReusedOrLeftAttack) {
        this.activePartyIds.delete(id);
        this.retiredPartyIds.add(id);
      }
    }
  }

  decideOrders(state) {
    const orders = [];
    if (state.end) return orders;

    const myAnts = (state.ants || []).filter((a) => a.side === 0);
    const scout = myAnts.find((a) => a.id === 0);
    const workers = myAnts.filter((a) => a.id !== 0);
    const home = state.nests?.[0] || { x: 455, y: 1200 };
    const nest1 = state.nests?.[1] ?? null;

    // Retire any fallen attacker slot before assigning reserves so replacements
    // (including same-tick hatches via `fallen`) rejoin reserve foraging/defense.
    this._retireFallenPartySlots(state, workers);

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
          x: Math.round(nextTarget.x),
          y: Math.round(nextTarget.y),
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
        x: Math.round(hold.x),
        y: Math.round(hold.y),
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
      this.activePartyIds = new Set(chosen);
      this.attackIssuedTick = state.tick;
      orders.push({
        tick: state.tick,
        mask: workerBitmask(chosen),
        job: 6,
        x: Math.round(this.discoveredEntrance.x),
        y: Math.round(this.discoveredEntrance.y),
        patch: -1,
        reason: 'dispatch_attack_party',
      });
    }

    // 3. Keep reserve workers (including retired-slot newborns) harvesting
    // visible food patches or guarding home.
    const reserveWorkers = workers.filter((a) => !this.activePartyIds.has(a.id));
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
          x: Math.round(homeThreat.x),
          y: Math.round(homeThreat.y),
          patch: -1,
          reason: 'reserve_home_defense',
        });
      }
    } else {
      for (const f of visibleFood) {
        const current = patchLoad.get(f.index) || 0;
        const need = Math.max(0, 3 - current);
        if (need === 0) continue;
        const idle = reserveWorkers
          .filter(
            (w) =>
              w.job === 0 &&
              w.load === 0 &&
              !orders.some((o) => hasMaskBit(o.mask, w.id))
          )
          .sort((a, b) => dist(a, f) - dist(b, f) || a.id - b.id);
        if (idle.length === 0) break;
        const batch = idle.slice(0, need);
        patchLoad.set(f.index, current + batch.length);
        orders.push({
          tick: state.tick,
          mask: workerBitmask(batch.map((w) => w.id)),
          job: 2,
          x: Math.round(f.x),
          y: Math.round(f.y),
          patch: f.index,
          reason: 'reserve_forage',
        });
      }
    }

    for (const o of orders) {
      const rounded = { ...o, x: Math.round(o.x), y: Math.round(o.y) };
      this.ordersIssued.push(rounded);
      this.orderTape.push([
        rounded.tick,
        rounded.mask,
        rounded.job,
        rounded.x,
        rounded.y,
        rounded.patch,
      ]);
    }
    return orders;
  }
}

/**
 * Observe a sequence of player-view frames (measuring every frame) and produce
 * exact visibility-aware siege metrics, outcome classification, and an
 * output-downsampled trace.
 *
 * Strictly player-view only:
 * - Entrance HP is recorded ONLY when nests[1] is non-null and hp >= 0.
 *   Otherwise recorded as null (never equated with healthy or carried forward).
 * - Uninterrupted no-new-low and no-decrease intervals strictly break on any
 *   sight gap (even 1 tick) or when no party attacker remains in siege (< 125)
 *   or opponent (< 167) contact.
 * - Worker slot reuse is retired via `fallen` bitmask (including same-tick
 *   replacements) and fallback slot-reappearance checks; attackers are never
 *   counted before `attackStartTick`.
 */
function observeTrace(frames, options = {}) {
  const stallThresholdTicks = options.stallThresholdTicks ?? DEFAULT_STALL_TICKS;
  const sampleEvery = options.sampleEvery ?? 1;
  const orderTicks = options.orderTicks ? new Set(options.orderTicks) : new Set();
  const explicitPartyIds = options.partyIds ? new Set(options.partyIds) : null;
  const attackStartTick = options.attackStartTick ?? null;

  const dispatchedPartyIds = new Set();
  const activePartyIds = new Set();
  const retiredPartyIds = new Set();
  let partyActivated = false;
  let partyActivationTick = null;

  const samples = [];
  const noNewLowIntervals = [];
  const noDecreaseIntervals = [];
  const engagementSightGaps = [];
  const visibleProgressEvents = [];

  let discovered = false;
  let discoveryTick = null;
  let entrancePos = null;
  let lastKnownHp = null;
  let lastSeenTick = null;
  let initialVisibleHp = null;
  let minObservedHp = null;
  let minEntranceDistObserved = null;
  let everSawParty = false;
  let hadSiegeArrival = false;
  let hadOpponentContact = false;
  let hadPartyPresence = false;
  let terminalEnd = 0;
  let victoryObserved = false;
  let victoryTick = null;
  let activeNoNewLow = null;
  let activeNoDecrease = null;
  let openSightGap = null;

  const sortedFrames = [...frames].sort((a, b) => a.tick - b.tick);

  function closeActiveNoNewLow() {
    if (!activeNoNewLow) return;
    const durationTicks = activeNoNewLow.lastTick - activeNoNewLow.startTick;
    if (durationTicks > 0) {
      noNewLowIntervals.push({
        startTick: activeNoNewLow.startTick,
        endTick: activeNoNewLow.lastTick,
        durationTicks,
        hp: activeNoNewLow.endHp,
        maxVisibleEnemies: activeNoNewLow.maxVisibleEnemies,
        maxPartyNearOpponent: activeNoNewLow.maxPartyNearOpponent,
        maxPartyInSiege: activeNoNewLow.maxPartyInSiege,
        minPartyInSiege: activeNoNewLow.minPartyInSiege,
        hadPriorSiegeArrival: activeNoNewLow.hadPriorSiegeArrival,
        hadPriorProgress: activeNoNewLow.hadPriorProgress,
        hadDefendingContact: activeNoNewLow.hadDefendingContact,
        hadRenewedProgressAfter: false,
      });
    }
    activeNoNewLow = null;
  }

  function closeActiveNoDecrease() {
    if (!activeNoDecrease) return;
    const durationTicks = activeNoDecrease.lastTick - activeNoDecrease.startTick;
    if (durationTicks > 0) {
      noDecreaseIntervals.push({
        startTick: activeNoDecrease.startTick,
        endTick: activeNoDecrease.lastTick,
        durationTicks,
        startHp: activeNoDecrease.startHp,
        endHp: activeNoDecrease.lastHp,
      });
    }
    activeNoDecrease = null;
  }

  function closeOpenSightGap(nextVisibleTick) {
    if (!openSightGap) return;
    engagementSightGaps.push({
      startTick: openSightGap.startTick,
      endTick: openSightGap.lastUnseenTick,
      lastVisibleTick: openSightGap.lastVisibleTick,
      nextVisibleTick,
      unseenFrames: openSightGap.unseenFrames,
      unseenTicks: openSightGap.lastUnseenTick - openSightGap.startTick + 1,
      gapSpanTicks:
        openSightGap.lastVisibleTick !== null && nextVisibleTick !== null
          ? nextVisibleTick - openSightGap.lastVisibleTick
          : openSightGap.lastUnseenTick - openSightGap.startTick + 1,
    });
    openSightGap = null;
  }

  for (let frameIdx = 0; frameIdx < sortedFrames.length; frameIdx++) {
    const frame = sortedFrames[frameIdx];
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
      if (initialVisibleHp === null) {
        initialVisibleHp = recordedHp;
        minObservedHp = recordedHp;
      } else if (recordedHp < minObservedHp) {
        visibleProgressEvents.push({
          tick,
          fromHp: minObservedHp,
          toHp: recordedHp,
        });
        minObservedHp = recordedHp;
      }
      lastKnownHp = recordedHp;
      lastSeenTick = tick;
    }

    const frameEnd = frame.end ?? 0;
    if (frameEnd !== 0 && terminalEnd === 0) {
      terminalEnd = frameEnd;
    }
    if (frameEnd === 1 || (frameEnd === 0 && visible && recordedHp === 0)) {
      if (terminalEnd !== 2 && terminalEnd !== -1) {
        victoryObserved = true;
        if (victoryTick === null) victoryTick = tick;
      }
    }

    // Track party slots ONLY at or after attackStartTick; retire fallen/reused slots.
    const friendlyWorkers = ants.filter((a) => a.side === 0 && a.id !== 0);
    const workerById = new Map(friendlyWorkers.map((w) => [w.id, w]));
    const canTrackParty = attackStartTick === null || tick >= attackStartTick;

    if (canTrackParty) {
      if (explicitPartyIds) {
        if (!partyActivated) {
          const anyDispatchedJob6 = [...explicitPartyIds].some(
            (id) => workerById.get(id)?.job === 6
          );
          if (anyDispatchedJob6) {
            partyActivated = true;
            partyActivationTick = tick;
            for (const id of explicitPartyIds) {
              dispatchedPartyIds.add(id);
              const ant = workerById.get(id);
              if (ant && ant.hp > 0 && ant.job === 6) {
                activePartyIds.add(id);
                everSawParty = true;
              } else {
                retiredPartyIds.add(id);
              }
            }
          }
        } else {
          for (const id of [...activePartyIds]) {
            const ant = workerById.get(id);
            const fellViaBitmask = tick > partyActivationTick && hasMaskBit(frame.fallen, id);
            const missingOrDead = !ant || ant.hp <= 0;
            const slotReusedOrLeftAttack = ant && ant.job !== 6;
            if (fellViaBitmask || missingOrDead || slotReusedOrLeftAttack) {
              activePartyIds.delete(id);
              retiredPartyIds.add(id);
            }
          }
        }
      } else {
        // Retire previously active slots that fell or stopped having job 6.
        for (const id of [...activePartyIds]) {
          const ant = workerById.get(id);
          const fellViaBitmask = hasMaskBit(frame.fallen, id);
          const missingOrDead = !ant || ant.hp <= 0;
          const slotReusedOrLeftAttack = ant && ant.job !== 6;
          if (fellViaBitmask || missingOrDead || slotReusedOrLeftAttack) {
            activePartyIds.delete(id);
            retiredPartyIds.add(id);
          }
        }
        // Register new job=6 attackers unless already retired.
        for (const w of friendlyWorkers) {
          if (
            w.hp > 0 &&
            w.job === 6 &&
            !retiredPartyIds.has(w.id) &&
            !hasMaskBit(frame.fallen, w.id)
          ) {
            dispatchedPartyIds.add(w.id);
            activePartyIds.add(w.id);
            everSawParty = true;
            if (partyActivationTick === null) partyActivationTick = tick;
          }
        }
      }
    }

    const aliveParty = friendlyWorkers.filter(
      (a) => activePartyIds.has(a.id) && a.hp > 0
    );
    const partyAlive = aliveParty.length;
    const reserveCount = friendlyWorkers.filter(
      (a) => !activePartyIds.has(a.id) && a.hp > 0
    ).length;

    const visibleEnemies = ants.filter(
      (e) => e.side === 1 && (e.hp === undefined || e.hp > 0)
    );

    let partyInSightRange = 0;
    let partyInSiegeRange = 0;
    let partyNearOpponent = 0;
    let partyDueling = 0;
    let visibleEnemiesNearEntrance = 0;
    let closestEntranceDist = null;
    let closestOpponentDist = null;

    for (const a of aliveParty) {
      if (entrancePos) {
        const d = dist(a, entrancePos);
        if (closestEntranceDist === null || d < closestEntranceDist) {
          closestEntranceDist = d;
        }
        if (d < WORKER_SIGHT) partyInSightRange++;
        if (d < SIEGE_RANGE) partyInSiegeRange++;
      }
      if (a.duel) partyDueling++;

      let nearestEnemyForAnt = Infinity;
      for (const e of visibleEnemies) {
        const de = dist(a, e);
        if (de < nearestEnemyForAnt) nearestEnemyForAnt = de;
        if (closestOpponentDist === null || de < closestOpponentDist) {
          closestOpponentDist = de;
        }
      }
      if (nearestEnemyForAnt < OPPONENT_ENGAGE_RANGE) {
        partyNearOpponent++;
      }
    }

    if (closestEntranceDist !== null) {
      if (
        minEntranceDistObserved === null ||
        closestEntranceDist < minEntranceDistObserved
      ) {
        minEntranceDistObserved = closestEntranceDist;
      }
    }

    if (entrancePos) {
      for (const e of visibleEnemies) {
        if (dist(e, entrancePos) < WORKER_SIGHT) {
          visibleEnemiesNearEntrance++;
        }
      }
    }

    if (partyInSiegeRange > 0) hadSiegeArrival = true;
    if (partyNearOpponent > 0) hadOpponentContact = true;

    const partyEngaged = partyInSiegeRange > 0 || partyNearOpponent > 0;
    if (partyEngaged) hadPartyPresence = true;

    const attackActive =
      hadPartyPresence ||
      (everSawParty && (attackStartTick === null || tick >= attackStartTick));

    if (visible) {
      if (openSightGap) {
        closeOpenSightGap(tick);
      }
    } else if (hadPartyPresence && partyAlive > 0 && !victoryObserved && frameEnd === 0) {
      if (!openSightGap) {
        openSightGap = {
          startTick: tick,
          lastUnseenTick: tick,
          lastVisibleTick: lastSeenTick,
          unseenFrames: 1,
        };
      } else {
        openSightGap.lastUnseenTick = tick;
        openSightGap.unseenFrames += 1;
      }
    } else if (openSightGap && partyAlive === 0) {
      // Party died while sight was open; discard trailing post-wipe unseen gap
      // only if the gap started when they routed/died; keep earlier mid-fight gaps.
      if (openSightGap.startTick === tick) {
        openSightGap = null;
      }
    }

    // Sight alone cannot identify an emergency hatch; require observable party
    // contact (< 167 px from an active party attacker to a visible opponent)
    // rather than sight of a distant red bystander near the entrance.
    const defendingContactNow = partyNearOpponent > 0;

    if (visible && partyEngaged) {
      const priorProgress =
        initialVisibleHp !== null &&
        minObservedHp !== null &&
        minObservedHp < initialVisibleHp;

      if (!activeNoNewLow) {
        activeNoNewLow = {
          startTick: tick,
          lastTick: tick,
          baselineMinHp: minObservedHp,
          endHp: recordedHp,
          maxVisibleEnemies: visibleEnemiesNearEntrance,
          maxPartyNearOpponent: partyNearOpponent,
          maxPartyInSiege: partyInSiegeRange,
          minPartyInSiege: partyInSiegeRange,
          hadPriorSiegeArrival: hadSiegeArrival,
          hadPriorProgress: priorProgress,
          hadDefendingContact: defendingContactNow,
        };
      } else if (recordedHp < activeNoNewLow.baselineMinHp) {
        closeActiveNoNewLow();
        activeNoNewLow = {
          startTick: tick,
          lastTick: tick,
          baselineMinHp: minObservedHp,
          endHp: recordedHp,
          maxVisibleEnemies: visibleEnemiesNearEntrance,
          maxPartyNearOpponent: partyNearOpponent,
          maxPartyInSiege: partyInSiegeRange,
          minPartyInSiege: partyInSiegeRange,
          hadPriorSiegeArrival: hadSiegeArrival,
          hadPriorProgress: true,
          hadDefendingContact: defendingContactNow,
        };
      } else {
        activeNoNewLow.lastTick = tick;
        activeNoNewLow.endHp = recordedHp;
        activeNoNewLow.maxVisibleEnemies = Math.max(
          activeNoNewLow.maxVisibleEnemies,
          visibleEnemiesNearEntrance
        );
        activeNoNewLow.maxPartyNearOpponent = Math.max(
          activeNoNewLow.maxPartyNearOpponent,
          partyNearOpponent
        );
        activeNoNewLow.maxPartyInSiege = Math.max(
          activeNoNewLow.maxPartyInSiege,
          partyInSiegeRange
        );
        activeNoNewLow.minPartyInSiege = Math.min(
          activeNoNewLow.minPartyInSiege,
          partyInSiegeRange
        );
        activeNoNewLow.hadPriorSiegeArrival =
          activeNoNewLow.hadPriorSiegeArrival || hadSiegeArrival;
        activeNoNewLow.hadDefendingContact =
          activeNoNewLow.hadDefendingContact || defendingContactNow;
      }

      if (!activeNoDecrease) {
        activeNoDecrease = {
          startTick: tick,
          lastTick: tick,
          startHp: recordedHp,
          lastHp: recordedHp,
        };
      } else if (recordedHp < activeNoDecrease.lastHp) {
        closeActiveNoDecrease();
        activeNoDecrease = {
          startTick: tick,
          lastTick: tick,
          startHp: recordedHp,
          lastHp: recordedHp,
        };
      } else {
        activeNoDecrease.lastTick = tick;
        activeNoDecrease.lastHp = recordedHp;
      }
    } else {
      closeActiveNoNewLow();
      closeActiveNoDecrease();
    }

    const isLastFrame = frameIdx === sortedFrames.length - 1;
    const keepSample =
      sampleEvery <= 1 ||
      frameIdx === 0 ||
      isLastFrame ||
      tick % sampleEvery === 0 ||
      frameEnd !== 0 ||
      orderTicks.has(tick);

    if (keepSample) {
      samples.push({
        tick,
        discovered,
        visible,
        hp: recordedHp,
        partyAlive,
        reserveCount,
        partyInSightRange,
        partyInSiegeRange,
        partyNearOpponent,
        partyEngaged,
        closestEntranceDist:
          closestEntranceDist !== null ? round2(closestEntranceDist) : null,
        closestOpponentDist:
          closestOpponentDist !== null ? round2(closestOpponentDist) : null,
        partyDueling,
        visibleEnemiesNearEntrance,
        attackActive,
        end: frameEnd,
      });
    }
  }

  closeActiveNoNewLow();
  closeActiveNoDecrease();
  if (openSightGap) {
    closeOpenSightGap(null);
  }

  for (const iv of noNewLowIntervals) {
    iv.hadRenewedProgressAfter = visibleProgressEvents.some(
      (ev) => ev.tick > iv.endTick
    );
  }

  const longestVisibleNoNewLowInterval = noNewLowIntervals.reduce(
    (max, iv) => Math.max(max, iv.durationTicks),
    0
  );
  const longestVisibleNoDecreaseInterval = noDecreaseIntervals.reduce(
    (max, iv) => Math.max(max, iv.durationTicks),
    0
  );
  const qualifyingStallIntervals = noNewLowIntervals.filter(
    (iv) =>
      iv.durationTicks >= stallThresholdTicks &&
      iv.hadPriorSiegeArrival &&
      iv.hadPriorProgress &&
      iv.hadDefendingContact
  );
  const hasRepeatedInterruptionCycle =
    qualifyingStallIntervals.length >= 2 &&
    qualifyingStallIntervals.some((iv, idx) => {
      if (idx >= qualifyingStallIntervals.length - 1) return false;
      const next = qualifyingStallIntervals[idx + 1];
      return visibleProgressEvents.some(
        (ev) => ev.tick > iv.endTick && ev.tick <= next.startTick
      );
    });

  const lastSample = samples[samples.length - 1] || null;
  const visibleSamples = samples.filter((s) => s.visible);
  const unseenAfterDiscoverySamples = samples.filter(
    (s) => s.discovered && !s.visible
  );

  const classificationInput = {
    terminalEnd,
    victoryObserved,
    discovered,
    everSawParty,
    hadSiegeArrival,
    hadOpponentContact,
    hadPartyPresence,
    engagementSightGaps,
    hasRepeatedInterruptionCycle,
    lastSample,
  };
  const expeditionOutcome = classifyExpeditionOutcome(classificationInput);
  const terminalMatchOutcome = classifyTerminalMatchOutcome(classificationInput);
  const outcome = classifyOutcome(classificationInput);

  const finalPartyIds = explicitPartyIds
    ? [...explicitPartyIds].sort((a, b) => a - b)
    : [...dispatchedPartyIds].sort((a, b) => a - b);

  return {
    outcome,
    expeditionOutcome,
    terminalMatchOutcome,
    terminalEnd,
    discovered,
    discoveryTick,
    entrancePos,
    victoryObserved,
    victoryTick,
    partyIds: finalPartyIds,
    activePartyIds: [...activePartyIds].sort((a, b) => a - b),
    retiredPartyIds: [...retiredPartyIds].sort((a, b) => a - b),
    hadSiegeArrival,
    hadOpponentContact,
    hadPartyPresence,
    minEntranceDistObserved:
      minEntranceDistObserved !== null ? round2(minEntranceDistObserved) : null,
    lastKnownHp,
    lastSeenTick,
    measuredFrameCount: sortedFrames.length,
    sampleCount: samples.length,
    visibleSampleCount: visibleSamples.length,
    unseenAfterDiscoveryCount: unseenAfterDiscoverySamples.length,
    longestVisibleNoNewLowInterval,
    longestVisibleNoDecreaseInterval,
    stallThresholdTicks,
    visibleProgressEvents,
    noNewLowIntervals,
    noDecreaseIntervals,
    qualifyingStallIntervals,
    engagementSightGaps,
    finalState: lastSample
      ? {
          tick: lastSample.tick,
          visible: lastSample.visible,
          hp: lastSample.hp,
          partyAlive: lastSample.partyAlive,
          reserveCount: lastSample.reserveCount,
          partyInSiegeRange: lastSample.partyInSiegeRange,
          partyNearOpponent: lastSample.partyNearOpponent,
          closestEntranceDist: lastSample.closestEntranceDist,
          closestOpponentDist: lastSample.closestOpponentDist,
          end: lastSample.end,
        }
      : null,
    samples,
  };
}

function classifyTerminalMatchOutcome({ terminalEnd, victoryObserved }) {
  if (terminalEnd === 2) {
    return 'draw';
  }
  if (terminalEnd === -1) {
    return 'home_loss';
  }
  if (victoryObserved || terminalEnd === 1) {
    return 'victory';
  }
  return null;
}

function classifyExpeditionOutcome({
  terminalEnd,
  victoryObserved,
  discovered,
  everSawParty,
  hadSiegeArrival,
  hadOpponentContact,
  engagementSightGaps,
  hasRepeatedInterruptionCycle,
  lastSample,
}) {
  if (terminalEnd === 2) {
    return 'draw';
  }
  if (victoryObserved || terminalEnd === 1) {
    return 'victory';
  }
  if (!discovered) {
    return 'visibility_gap';
  }
  const partyAliveAtEnd = lastSample ? lastSample.partyAlive > 0 : false;
  const partyEngagedAtEnd = lastSample
    ? lastSample.partyInSiegeRange > 0 || lastSample.partyNearOpponent > 0
    : false;
  const visibleAtEnd = lastSample ? lastSample.visible : false;

  if (!everSawParty) {
    return 'not_dispatched';
  }
  if (!partyAliveAtEnd) {
    return hadSiegeArrival ? 'failed_attack' : 'failed_approach';
  }
  if (engagementSightGaps.length > 0) {
    return 'visibility_gap';
  }
  if (!visibleAtEnd && partyAliveAtEnd) {
    return 'visibility_gap';
  }
  if (hadSiegeArrival && !partyEngagedAtEnd) {
    return 'failed_attack';
  }
  if (!hadSiegeArrival && hadOpponentContact && !partyEngagedAtEnd) {
    return 'failed_approach';
  }
  if (hasRepeatedInterruptionCycle) {
    return 'repeated_interruption';
  }
  return 'unresolved_fight';
}

function classifyOutcome(params) {
  const expeditionOutcome = classifyExpeditionOutcome(params);
  const terminalMatchOutcome = classifyTerminalMatchOutcome(params);

  if (terminalMatchOutcome === 'draw' || terminalMatchOutcome === 'victory') {
    return terminalMatchOutcome;
  }
  if (
    expeditionOutcome === 'failed_attack' ||
    expeditionOutcome === 'failed_approach'
  ) {
    return expeditionOutcome;
  }
  if (terminalMatchOutcome === 'home_loss') {
    return 'home_loss';
  }
  return expeditionOutcome;
}

/**
 * Hand-computed observation fixture covering a sight gap during an active
 * attack.
 *
 * Hand computation:
 * - Entrance at (3145, 1200) is known; party IDs [4, 5, 6, 7, 8] engage.
 * - tick 100: visible, hp=90, 5 in siege range (<125) -> baseline hp=90
 * - tick 130: visible, hp=88, 5 in siege range -> damage (90->88), noDmg resets to 130
 * - tick 160: visible, hp=88, 5 in siege range -> 30 ticks without damage [130..160]
 * - tick 190: UNSEEN (hp=-1 -> null), 4 alive out of sight -> closes [130..160] (30t)
 * - tick 220: UNSEEN (hp=-1 -> null), 4 alive out of sight
 * - tick 250: visible, hp=88, 4 in siege range -> sight gap closed; fresh baseline at 250
 * - tick 280: visible, hp=88, 4 in siege range -> 30 ticks without damage [250..280]
 * - tick 310: visible, hp=85, 4 in siege range -> damage (88->85), closes [250..280] (30t)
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
    { id: 3, side: 0, x: 560, y: 1220, hp: 100, job: 2, tx: 640, ty: 1490, patch: 2, load: 0, hit: 0, duel: false },
  ];
  const makeFrame = (tick, hp, partyIds, px, py) => ({
    tick,
    end: 0,
    fallen: 0,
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

function runProbeLoop(w, options = {}) {
  const seed = options.seed ?? 2026;
  const level = options.level ?? 1;
  const partySize = options.partySize ?? DEFAULT_PARTY_SIZE;
  const reserveMin = options.reserveMin ?? DEFAULT_RESERVE_MIN;
  const maxTicks = options.maxTicks ?? DEFAULT_MAX_TICKS;
  const sampleEvery = options.sampleEvery ?? DEFAULT_SAMPLE_EVERY;
  const stallThresholdTicks =
    options.stallThresholdTicks ?? options.stallTicks ?? DEFAULT_STALL_TICKS;

  const decoder = new TextDecoder();
  w.init(seed, level);
  const controller = new ProbeController({ partySize, reserveMin });
  const frames = [];
  const orderTicks = new Set();

  for (let tick = 0; tick <= maxTicks; tick++) {
    let state = readWasmView(w, decoder);
    const issued = controller.decideOrders(state);
    if (issued.length > 0) {
      orderTicks.add(state.tick);
      for (const o of issued) {
        w.order(o.mask, o.job, Math.round(o.x), Math.round(o.y), o.patch);
      }
      // Re-read view() post-order so the current tick reflects issued jobs.
      state = readWasmView(w, decoder);
    }
    frames.push(state);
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
    sampleEvery,
    orderTicks,
  });

  return {
    seed,
    level,
    partySize,
    reserveMin,
    maxTicks,
    sampleEvery,
    attackIssuedTick: controller.attackIssuedTick,
    ordersCount: controller.ordersIssued.length,
    orderTape: controller.orderTape,
    selectionComparisonNote: SELECTION_COMPARISON_NOTE,
    ...analysis,
  };
}

function runWasmProbe(wasmPath, options = {}) {
  const absPath = path.resolve(wasmPath);
  const module = new WebAssembly.Module(fs.readFileSync(absPath));
  const w = new WebAssembly.Instance(module).exports;
  return {
    wasmPath: absPath,
    ...runProbeLoop(w, options),
  };
}

function formatJsonReport(report) {
  return JSON.stringify(report, null, 2);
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
    stallThresholdTicks: DEFAULT_STALL_TICKS,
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
    else if (arg === '--stall-ticks') opts.stallThresholdTicks = Number(argv[++i]);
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
    '  --sample-every <int>  Output trace sampling cadence in ticks (default: 30; measured every tick)',
    '  --stall-ticks <int>   Min visible no-new-low ticks per stall (default: 90)',
    '  --json                Emit full JSON summary including sampled trace & rounded orderTape',
    '  --self-test           Run author-written synthetic observation & order tests',
    '',
    'Suggested in-game reproduction (The-Long-Trail.html, approximate comparison):',
    '  Note: CLI worker selection order differs from manual mouse selection in field.js;',
    '  use orderTape from --json to replay the exact CLI orders.',
    '  1. Start Wild difficulty on the default yard (seed 2026).',
    '  2. Left-click the nearby starting clover and fly patches to send 3+3 workers foraging.',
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
  assert.equal(sightGap.longestVisibleNoNewLowInterval, 30);
  assert.equal(sightGap.longestVisibleNoDecreaseInterval, 30);
  assert.equal(sightGap.engagementSightGaps.length, 1);
  assert.equal(sightGap.outcome, 'visibility_gap');

  // Verify controller never attacks while nests[1] is null
  const ctrl = new ProbeController({ partySize: 5, reserveMin: 3 });
  const blindState = {
    tick: 0,
    end: 0,
    fallen: 0,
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
    `Outcome: ${report.outcome} (expedition=${report.expeditionOutcome}, match=${report.terminalMatchOutcome ?? 'ongoing'}, end=${report.terminalEnd})`,
    `Seed/Level: ${report.seed} / ${report.level} | Party size: ${report.partySize} (reserve >= ${report.reserveMin})`,
    `Discovery tick: ${report.discoveryTick ?? 'never'} | Attack tick: ${report.attackIssuedTick ?? 'not_dispatched'}`,
    `Longest uninterrupted visible no-new-low interval: ${report.longestVisibleNoNewLowInterval} ticks (threshold ${report.stallThresholdTicks})`,
    `Longest uninterrupted visible no-decrease stretch: ${report.longestVisibleNoDecreaseInterval} ticks`,
    `Qualifying stalls: ${report.qualifyingStallIntervals.length} | Engagement sight gaps: ${report.engagementSightGaps.length}`,
    `Min entrance dist: ${report.minEntranceDistObserved ?? 'none'} px | Measured ticks: ${report.measuredFrameCount} (output samples: ${report.sampleCount})`,
  ];
  if (report.finalState) {
    lines.push(
      `Final state @ tick ${report.finalState.tick}: visible=${report.finalState.visible}, hp=${report.finalState.hp}, partyAlive=${report.finalState.partyAlive}, inSiege(<125)=${report.finalState.partyInSiegeRange}, nearOpponent(<167)=${report.finalState.partyNearOpponent}, reserve=${report.finalState.reserveCount}`
    );
  }
  lines.push(`Note: ${report.selectionComparisonNote}`);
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
      console.log(formatJsonReport(report));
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
  OPPONENT_ENGAGE_RANGE,
  SIEGE_RANGE,
  DEFAULT_STALL_TICKS,
  DEFAULT_PARTY_SIZE,
  DEFAULT_RESERVE_MIN,
  DEFAULT_MAX_TICKS,
  DEFAULT_SAMPLE_EVERY,
  SELECTION_COMPARISON_NOTE,
  HAND_COMPUTED_SIGHT_GAP_FIXTURE,
  ProbeController,
  buildScoutWaypoints,
  clearOfRocks,
  observeTrace,
  classifyOutcome,
  classifyExpeditionOutcome,
  classifyTerminalMatchOutcome,
  readWasmView,
  runProbeLoop,
  runWasmProbe,
  runSelfTest,
  parseCliArgs,
  formatJsonReport,
  formatHelp,
  formatSummary,
};
