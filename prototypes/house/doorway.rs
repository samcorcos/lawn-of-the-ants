//! Standalone deterministic experiment for Issue #54 & Issue #34:
//! "Test whether reading rival traffic changes the decision at the house door."
//!
//! Run with:
//! `rustc --edition=2024 --test -D warnings prototypes/house/doorway.rs -o /tmp/doorway-test-54 && /tmp/doorway-test-54 --nocapture`

#![forbid(unsafe_code)]

use std::collections::VecDeque;

pub const TICKS_PER_SEC: u32 = 10;
pub const CMD_INTERVAL_FAST: u32 = 5; // 0.5 s
pub const CMD_INTERVAL_HUMAN: u32 = 20; // 2.0 s
pub const WORKERS_PER_COLONY: usize = 6;
pub const NUM_OUTDOOR_PATCHES: usize = 3;

// Geometry & travel times (ticks at 10 Hz)
pub const DIST_NEST_TO_DOOR: u32 = 10; // 1.0 s
pub const DIST_DOOR_TO_OUTDOOR: u32 = 20; // 2.0 s
pub const DIST_DOOR_TO_SPILL_EXPOSED: u32 = 20; // 2.0 s outbound
pub const DIST_SPILL_TO_DOOR_EXPOSED_LOADED: u32 = 30; // 3.0 s slowest loaded return to cover
pub const DIST_DOOR_TO_SPILL_SHELTERED: u32 = 65; // 6.5 s slower baseboard detour
pub const DIST_SPILL_TO_DOOR_SHELTERED_LOADED: u32 = 70; // 7.0 s sheltered loaded return

// Traffic-driven household attention (zero timer)
pub const EXPOSED_EXPOSURE_PER_ANT: u32 = 4;
pub const MAX_EXPOSURE_GAIN_PER_TICK: u32 = 32;
pub const ATTENTION_DECAY_PER_TICK: u32 = 8;
pub const WARNING_THRESHOLD: u32 = 120;
pub const WIPE_THRESHOLD: u32 = 1440;
// Worst-case net gain capped at (32 - 8) = 24/tick:
// minimum warning-to-wipe window = (1440 - 120) / 24 = 55 ticks (5.5s).
// Slowest loaded return (30 ticks) + 2s command interval (20 ticks) + pickup (2 ticks) = 52 ticks <= 55 ticks.

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Seat {
    Black = 0,
    Red = 1,
}

impl Seat {
    pub const ALL: [Seat; 2] = [Seat::Black, Seat::Red];

    pub const fn other(self) -> Self {
        match self {
            Seat::Black => Seat::Red,
            Seat::Red => Seat::Black,
        }
    }

    pub const fn idx(self) -> usize {
        self as usize
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PickupPriority {
    BlackFirst,
    RedFirst,
    Alternating,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SimMode {
    FullCleanup,
    NoCleanup,
    SimpleDepletion { calibrated_indoor_stock: u32 },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum PatchId {
    IndoorSpill = 0,
    Outdoor0 = 1,
    Outdoor1 = 2,
    Outdoor2 = 3,
}

impl PatchId {
    pub const ALL: [PatchId; 4] = [
        PatchId::IndoorSpill,
        PatchId::Outdoor0,
        PatchId::Outdoor1,
        PatchId::Outdoor2,
    ];

    pub const fn idx(self) -> usize {
        self as usize
    }

    pub const fn is_indoor(self) -> bool {
        matches!(self, PatchId::IndoorSpill)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum IndoorPath {
    ExposedFloor,
    ShelteredBaseboard,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Assignment {
    IdleAtNest,
    DoorwayScout,
    Outdoor(usize), // 0..3
    Indoor(IndoorPath),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AntPhase {
    AtNest {
        wait_ticks: u32,
    },
    ToDoorway {
        remaining: u32,
    },
    AtDoorwayScout {
        ticks_left: u32,
    },
    ToPatch {
        patch: PatchId,
        path: IndoorPath,
        remaining: u32,
    },
    Queueing {
        patch: PatchId,
        path: IndoorPath,
    },
    ToDoorwayReturn {
        patch: PatchId,
        path: IndoorPath,
        remaining: u32,
        load: u32,
    },
    ToNestReturn {
        source_patch: Option<PatchId>,
        remaining: u32,
        load: u32,
    },
    Retreating {
        remaining: u32,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Ant {
    pub seat: Seat,
    pub id: usize,
    pub assignment: Assignment,
    pub phase: AntPhase,
}

impl Ant {
    pub fn carried_load(&self) -> u32 {
        match self.phase {
            AntPhase::ToDoorwayReturn { load, .. } | AntPhase::ToNestReturn { load, .. } => load,
            _ => 0,
        }
    }

    pub fn is_on_exposed_floor(&self) -> bool {
        match self.phase {
            AntPhase::ToPatch { patch, path, .. }
            | AntPhase::Queueing { patch, path }
            | AntPhase::ToDoorwayReturn { patch, path, .. } => {
                patch.is_indoor() && path == IndoorPath::ExposedFloor
            }
            _ => false,
        }
    }

    pub fn has_doorway_or_indoor_sight(&self) -> bool {
        match self.phase {
            AntPhase::AtNest { .. } => false,
            AntPhase::ToDoorway { .. } => false,
            AntPhase::AtDoorwayScout { .. } => true,
            AntPhase::ToPatch { patch, .. }
            | AntPhase::Queueing { patch, .. }
            | AntPhase::ToDoorwayReturn { patch, .. } => patch.is_indoor(),
            AntPhase::ToNestReturn { .. } | AntPhase::Retreating { .. } => false,
        }
    }

    pub fn has_yard_sight(&self) -> bool {
        !matches!(self.phase, AntPhase::AtNest { .. })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RedColumnCue {
    NoneSeen,
    OutdoorSpread,
    IndoorExposed,
    ShelteredDetour,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct IndoorSnapshot {
    pub spill_stock: u32,
    pub friendly_exposed: u32,
    pub rival_exposed: u32,
    pub attention_warning: bool,
    pub wiped: bool,
    pub sighting_age: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Observation {
    pub tick: u32,
    pub seat: Seat,
    pub own_delivered: u32,
    pub own_indoor_scent: u32,
    pub own_outdoor_scent: u32,
    pub rival_yard_cue: RedColumnCue,
    pub indoor_sight_active: bool,
    pub indoor: Option<IndoorSnapshot>,
    pub outdoor_stock: [Option<u32>; NUM_OUTDOOR_PATCHES],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OpeningPlan {
    WaitAtDoorway,
    ConcentrateIndoorExposed,
    ConcentrateIndoorSheltered,
    ConcentrateIndoorPaced, // 2 exposed (sustainable <= decay) + 4 sheltered
    SpreadOutdoor,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WarningReaction {
    IgnoreWarning,
    DivertOutdoor,
    SwitchSheltered,
    ObserveAndRetreat,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RivalPivot {
    None,
    AfterFirstDeliveryToOutdoor,
    AfterFirstDeliveryToSheltered,
    AfterFirstDeliveryToIndoorExposed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ControllerKind {
    Idle,
    Fixed {
        opening: OpeningPlan,
        warning_reaction: WarningReaction,
        pivot_on_empty_indoor: bool,
    },
    AdaptiveReadRival {
        warning_reaction: WarningReaction,
        fallback_if_blind: OpeningPlan,
        pivot_on_empty_indoor: bool,
    },
    ScriptedRival {
        initial: OpeningPlan,
        pivot: RivalPivot,
        warning_reaction: WarningReaction,
        pivot_on_empty_indoor: bool,
    },
    LosingRecovery {
        initial: OpeningPlan,
        min_eval_tick: u32,
        recovery_plan: OpeningPlan,
        warning_reaction: WarningReaction,
    },
}

#[derive(Clone, Copy, Debug)]
pub struct PolicyController {
    pub kind: ControllerKind,
    pub cmd_interval: u32,
    pub current_plan: Option<OpeningPlan>,
    pub next_cmd_tick: u32,
    pub first_delivery_seen: bool,
    pub pivot_done: bool,
    pub recalled_on_warning: bool,
    pub latched_base_plan: Option<OpeningPlan>,
    pub recovery_triggered: bool,
}

impl PolicyController {
    pub fn new(kind: ControllerKind, cmd_interval: u32) -> Self {
        Self {
            kind,
            cmd_interval: cmd_interval.max(1),
            current_plan: None,
            next_cmd_tick: 0,
            first_delivery_seen: false,
            pivot_done: false,
            recalled_on_warning: false,
            latched_base_plan: None,
            recovery_triggered: false,
        }
    }

    pub fn decide(&mut self, obs: &Observation) -> Option<StandingOrder> {
        if obs.own_delivered > 0 {
            self.first_delivery_seen = true;
        }
        if obs.tick < self.next_cmd_tick {
            return None;
        }

        let desired = match self.kind {
            ControllerKind::Idle => return None,
            ControllerKind::Fixed {
                opening,
                warning_reaction,
                pivot_on_empty_indoor,
            } => {
                let mut plan = opening;
                if let Some(ind) = obs.indoor {
                    plan = apply_standing_indoor_rules(
                        plan,
                        ind,
                        warning_reaction,
                        pivot_on_empty_indoor,
                        &mut self.recalled_on_warning,
                    );
                }
                plan
            }
            ControllerKind::AdaptiveReadRival {
                warning_reaction,
                fallback_if_blind,
                pivot_on_empty_indoor,
            } => {
                // Read rival doorway traffic once and latch the pre-warning base plan so
                // subsequent polls cannot re-flip the base plan without cleanup or depletion.
                let base = if let Some(latched) = self.latched_base_plan {
                    latched
                } else {
                    let chosen = match obs.rival_yard_cue {
                        RedColumnCue::OutdoorSpread => Some(OpeningPlan::ConcentrateIndoorExposed),
                        RedColumnCue::IndoorExposed | RedColumnCue::ShelteredDetour => {
                            Some(OpeningPlan::SpreadOutdoor)
                        }
                        RedColumnCue::NoneSeen => (obs.tick >= 20).then_some(fallback_if_blind),
                    };
                    if let Some(committed) = chosen {
                        self.latched_base_plan = Some(committed);
                        committed
                    } else {
                        OpeningPlan::WaitAtDoorway
                    }
                };

                let mut plan = base;
                if let Some(ind) = obs.indoor {
                    plan = apply_standing_indoor_rules(
                        plan,
                        ind,
                        warning_reaction,
                        pivot_on_empty_indoor,
                        &mut self.recalled_on_warning,
                    );
                }
                plan
            }
            ControllerKind::ScriptedRival {
                initial,
                pivot,
                warning_reaction,
                pivot_on_empty_indoor,
            } => {
                let mut plan = self.current_plan.unwrap_or(initial);
                if self.first_delivery_seen && !self.pivot_done {
                    match pivot {
                        RivalPivot::None => {}
                        RivalPivot::AfterFirstDeliveryToOutdoor => {
                            plan = OpeningPlan::SpreadOutdoor;
                            self.pivot_done = true;
                        }
                        RivalPivot::AfterFirstDeliveryToSheltered => {
                            plan = OpeningPlan::ConcentrateIndoorSheltered;
                            self.pivot_done = true;
                        }
                        RivalPivot::AfterFirstDeliveryToIndoorExposed => {
                            plan = OpeningPlan::ConcentrateIndoorExposed;
                            self.pivot_done = true;
                        }
                    }
                }
                if let Some(ind) = obs.indoor {
                    if ind.attention_warning || ind.wiped {
                        self.recalled_on_warning = true;
                    }
                    if self.recalled_on_warning
                        && !(self.pivot_done
                            && matches!(pivot, RivalPivot::AfterFirstDeliveryToSheltered))
                    {
                        plan = apply_warning_reaction(plan, warning_reaction, ind);
                    }
                    if pivot_on_empty_indoor && ind.spill_stock == 0 {
                        plan = OpeningPlan::SpreadOutdoor;
                    }
                }
                plan
            }
            ControllerKind::LosingRecovery {
                initial,
                min_eval_tick,
                recovery_plan,
                warning_reaction,
            } => {
                // Recovery requires observed rival indoor traffic (doorway cue or live indoor
                // branch sighting); a bare tick threshold with no sighting must never switch.
                let rival_indoor_traffic_seen = matches!(
                    obs.rival_yard_cue,
                    RedColumnCue::IndoorExposed | RedColumnCue::ShelteredDetour
                ) || obs
                    .indoor
                    .is_some_and(|ind| ind.sighting_age == 0 && ind.rival_exposed > 0);
                if obs.tick >= min_eval_tick && rival_indoor_traffic_seen {
                    self.recovery_triggered = true;
                }
                let mut plan = if self.recovery_triggered {
                    recovery_plan
                } else {
                    initial
                };
                if let Some(ind) = obs.indoor {
                    plan = apply_standing_indoor_rules(
                        plan,
                        ind,
                        warning_reaction,
                        true,
                        &mut self.recalled_on_warning,
                    );
                }
                plan
            }
        };

        self.next_cmd_tick = obs.tick + self.cmd_interval;
        if self.current_plan == Some(desired) {
            return None;
        }
        self.current_plan = Some(desired);
        Some(StandingOrder {
            plan: desired,
            recall_exposed_empty: self.recalled_on_warning
                && desired != OpeningPlan::ConcentrateIndoorExposed,
        })
    }
}

fn apply_standing_indoor_rules(
    mut plan: OpeningPlan,
    ind: IndoorSnapshot,
    warning_reaction: WarningReaction,
    pivot_on_empty_indoor: bool,
    recalled_on_warning: &mut bool,
) -> OpeningPlan {
    if ind.attention_warning || ind.wiped {
        *recalled_on_warning = true;
    }
    if *recalled_on_warning {
        plan = apply_warning_reaction(plan, warning_reaction, ind);
    }
    if pivot_on_empty_indoor && ind.spill_stock == 0 {
        plan = OpeningPlan::SpreadOutdoor;
    }
    plan
}

const fn apply_warning_reaction(
    plan: OpeningPlan,
    reaction: WarningReaction,
    ind: IndoorSnapshot,
) -> OpeningPlan {
    match reaction {
        WarningReaction::IgnoreWarning => plan,
        WarningReaction::DivertOutdoor => OpeningPlan::SpreadOutdoor,
        WarningReaction::SwitchSheltered => {
            if ind.spill_stock > 0
                && !matches!(
                    plan,
                    OpeningPlan::SpreadOutdoor | OpeningPlan::WaitAtDoorway
                )
            {
                OpeningPlan::ConcentrateIndoorPaced
            } else {
                OpeningPlan::SpreadOutdoor
            }
        }
        WarningReaction::ObserveAndRetreat => {
            if ind.rival_exposed >= 2 {
                OpeningPlan::SpreadOutdoor
            } else if ind.spill_stock > 0
                && !matches!(
                    plan,
                    OpeningPlan::SpreadOutdoor | OpeningPlan::WaitAtDoorway
                )
            {
                OpeningPlan::ConcentrateIndoorPaced
            } else {
                OpeningPlan::SpreadOutdoor
            }
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StandingOrder {
    pub plan: OpeningPlan,
    pub recall_exposed_empty: bool,
}

#[derive(Clone, Copy, Debug)]
pub struct ScenarioConfig {
    pub seed: u64,
    pub mode: SimMode,
    pub priority: PickupPriority,
    pub horizon: u32,
    pub indoor_stock: u32,
    pub outdoor_stock: [u32; NUM_OUTDOOR_PATCHES],
    pub indoor_load: u32,
    pub outdoor_load: u32,
    pub indoor_pickup_interval: u32,
    pub outdoor_pickup_interval: u32,
    pub warning_threshold: u32,
    pub wipe_threshold: u32,
    pub doorway_scout_per_seat: bool,
    pub blind_observer: Option<Seat>,
}

impl ScenarioConfig {
    pub fn standard(seed: u64, mode: SimMode, priority: PickupPriority) -> Self {
        let mut rng = SplitMix64::new(seed ^ 0x9E37_79B9_7F4A_7C15);
        let indoor_jitter = (rng.next_u64() % 41) as i32 - 20; // -20..=+20
        let outdoor_jitter0 = (rng.next_u64() % 9) as i32 - 4;
        let outdoor_jitter1 = (rng.next_u64() % 9) as i32 - 4;
        let outdoor_jitter2 = (rng.next_u64() % 9) as i32 - 4;
        let indoor_stock = match mode {
            SimMode::SimpleDepletion {
                calibrated_indoor_stock,
            } => (calibrated_indoor_stock as i32 + indoor_jitter / 2).max(20) as u32,
            _ => (220 + indoor_jitter) as u32,
        };
        Self {
            seed,
            mode,
            priority,
            horizon: 900, // 90 seconds
            indoor_stock,
            outdoor_stock: [
                (50 + outdoor_jitter0) as u32,
                (52 + outdoor_jitter1) as u32,
                (54 + outdoor_jitter2) as u32,
            ],
            indoor_load: 4,
            outdoor_load: 3,
            indoor_pickup_interval: 2,
            outdoor_pickup_interval: 2,
            warning_threshold: WARNING_THRESHOLD,
            wipe_threshold: WIPE_THRESHOLD,
            doorway_scout_per_seat: true,
            blind_observer: None,
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct SplitMix64(u64);

impl SplitMix64 {
    pub const fn new(seed: u64) -> Self {
        Self(seed)
    }

    pub fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
}

#[derive(Clone, Debug)]
pub struct World {
    pub cfg: ScenarioConfig,
    pub tick: u32,
    pub ants: Vec<Ant>,
    pub stock: [u32; 4],
    pub delivered: [u32; 2],
    pub indoor_delivered: [u32; 2],
    pub outdoor_delivered: [u32; 2],
    pub wiped_lost: u32,
    pub initial_total_food: u32,
    pub indoor_scent: [u32; 2],
    pub outdoor_scent: [u32; 2],
    pub queues: [VecDeque<(Seat, usize)>; 4],
    pub pickup_cooldown: [u32; 4],
    pub attention: u32,
    pub warning_active: bool,
    pub first_warning_tick: Option<u32>,
    pub first_wipe_tick: Option<u32>,
    pub wipe_count: u32,
    pub orders: [StandingOrder; 2],
    pub last_indoor_snapshot: [Option<IndoorSnapshot>; 2],
    pub last_yard_cue: [RedColumnCue; 2],
    pub max_exposed_observed: u32,
}

impl World {
    pub fn new(cfg: ScenarioConfig, initial_orders: [StandingOrder; 2]) -> Self {
        let stock = [
            cfg.indoor_stock,
            cfg.outdoor_stock[0],
            cfg.outdoor_stock[1],
            cfg.outdoor_stock[2],
        ];
        let initial_total_food: u32 = stock.iter().sum();

        let mut ants = Vec::with_capacity(WORKERS_PER_COLONY * 2);
        for seat in Seat::ALL {
            for id in 0..WORKERS_PER_COLONY {
                let is_blind = cfg.blind_observer == Some(seat);
                let assignment = if is_blind {
                    Assignment::IdleAtNest
                } else if id == 0 && cfg.doorway_scout_per_seat {
                    Assignment::DoorwayScout
                } else {
                    assign_for_plan(initial_orders[seat.idx()].plan, id)
                };
                let phase = if matches!(assignment, Assignment::IdleAtNest) {
                    AntPhase::AtNest { wait_ticks: 0 }
                } else {
                    // Stagger initial dispatch by 2 ticks per worker
                    AntPhase::AtNest {
                        wait_ticks: (id as u32) * 2,
                    }
                };
                ants.push(Ant {
                    seat,
                    id,
                    assignment,
                    phase,
                });
            }
        }

        Self {
            cfg,
            tick: 0,
            ants,
            stock,
            delivered: [0; 2],
            indoor_delivered: [0; 2],
            outdoor_delivered: [0; 2],
            wiped_lost: 0,
            initial_total_food,
            indoor_scent: [0; 2],
            outdoor_scent: [0; 2],
            queues: [
                VecDeque::new(),
                VecDeque::new(),
                VecDeque::new(),
                VecDeque::new(),
            ],
            pickup_cooldown: [0; 4],
            attention: 0,
            warning_active: false,
            first_warning_tick: None,
            first_wipe_tick: None,
            wipe_count: 0,
            orders: initial_orders,
            last_indoor_snapshot: [None; 2],
            last_yard_cue: [RedColumnCue::NoneSeen; 2],
            max_exposed_observed: 0,
        }
    }

    pub fn apply_order(&mut self, seat: Seat, order: StandingOrder) {
        if self.cfg.blind_observer == Some(seat) {
            return;
        }
        self.orders[seat.idx()] = order;
        for ant in &mut self.ants {
            if ant.seat != seat {
                continue;
            }
            let next_assign = if ant.id == 0 && self.cfg.doorway_scout_per_seat {
                // Scout joins work once initial yard observation is settled or keeps scouting
                // Wait: keeping worker 0 as a doorway scout/worker: if order switches, worker 0
                // still passes doorway every trip and acts as sixth worker if desired, or scouts first!
                assign_for_plan(order.plan, ant.id)
            } else {
                assign_for_plan(order.plan, ant.id)
            };
            ant.assignment = next_assign;

            if order.recall_exposed_empty {
                match ant.phase {
                    AntPhase::ToPatch {
                        patch,
                        path: IndoorPath::ExposedFloor,
                        remaining,
                    } if patch.is_indoor() => {
                        let walked = DIST_DOOR_TO_SPILL_EXPOSED.saturating_sub(remaining);
                        let back_to_door = walked.min(DIST_SPILL_TO_DOOR_EXPOSED_LOADED);
                        ant.phase = AntPhase::ToDoorwayReturn {
                            patch,
                            path: IndoorPath::ExposedFloor,
                            remaining: back_to_door,
                            load: 0,
                        };
                    }
                    AntPhase::Queueing {
                        patch,
                        path: IndoorPath::ExposedFloor,
                    } if patch.is_indoor() => {
                        // Remove from indoor queue immediately and return empty
                        self.queues[patch.idx()].retain(|&(s, i)| !(s == seat && i == ant.id));
                        ant.phase = AntPhase::ToDoorwayReturn {
                            patch,
                            path: IndoorPath::ExposedFloor,
                            remaining: DIST_DOOR_TO_SPILL_EXPOSED,
                            load: 0,
                        };
                    }
                    _ => {}
                }
            }
        }
    }

    pub fn in_transit_food(&self) -> u32 {
        self.ants.iter().map(Ant::carried_load).sum()
    }

    pub fn remaining_stock(&self) -> u32 {
        self.stock.iter().sum()
    }

    pub fn assert_invariants(&self) {
        let total = self.delivered[0]
            + self.delivered[1]
            + self.in_transit_food()
            + self.remaining_stock()
            + self.wiped_lost;
        assert_eq!(
            total, self.initial_total_food,
            "food conservation violated at tick {}: accounted {} != initial {}",
            self.tick, total, self.initial_total_food
        );
        for seat in Seat::ALL {
            let count = self.ants.iter().filter(|a| a.seat == seat).count();
            assert_eq!(
                count, WORKERS_PER_COLONY,
                "worker count violated for {seat:?}"
            );
            assert_eq!(
                self.delivered[seat.idx()],
                self.indoor_delivered[seat.idx()] + self.outdoor_delivered[seat.idx()],
                "delivery attribution must partition delivered food for {seat:?}"
            );
        }
    }

    pub fn observe(&self, seat: Seat) -> Observation {
        let indoor_sight = self
            .ants
            .iter()
            .any(|a| a.seat == seat && a.has_doorway_or_indoor_sight());
        let yard_sight = self
            .ants
            .iter()
            .any(|a| a.seat == seat && a.has_yard_sight());

        let indoor = if indoor_sight {
            let friendly_exposed = self
                .ants
                .iter()
                .filter(|a| a.seat == seat && a.is_on_exposed_floor())
                .count() as u32;
            let rival_exposed = self
                .ants
                .iter()
                .filter(|a| a.seat == seat.other() && a.is_on_exposed_floor())
                .count() as u32;
            Some(IndoorSnapshot {
                spill_stock: self.stock[PatchId::IndoorSpill.idx()],
                friendly_exposed,
                rival_exposed,
                attention_warning: self.warning_active,
                wiped: self.wipe_count > 0,
                sighting_age: 0,
            })
        } else {
            self.last_indoor_snapshot[seat.idx()]
        };

        let rival_yard_cue = if yard_sight {
            self.compute_rival_yard_cue(seat)
        } else {
            self.last_yard_cue[seat.idx()]
        };

        let mut outdoor_stock = [None; NUM_OUTDOOR_PATCHES];
        if yard_sight {
            for i in 0..NUM_OUTDOOR_PATCHES {
                outdoor_stock[i] = Some(self.stock[1 + i]);
            }
        }

        Observation {
            tick: self.tick,
            seat,
            own_delivered: self.delivered[seat.idx()],
            own_indoor_scent: self.indoor_scent[seat.idx()],
            own_outdoor_scent: self.outdoor_scent[seat.idx()],
            rival_yard_cue,
            indoor_sight_active: indoor_sight,
            indoor,
            outdoor_stock,
        }
    }

    fn compute_rival_yard_cue(&self, observer: Seat) -> RedColumnCue {
        let rival = observer.other();
        let mut outdoor = 0u32;
        let mut exposed = 0u32;
        let mut sheltered = 0u32;
        for ant in &self.ants {
            if ant.seat != rival {
                continue;
            }
            // Only workers that have physically passed the doorway onto a branch reveal it.
            // Workers still on the identical approach (ToDoorway) or returning to nest
            // (ToNestReturn) never leak their private assignment.
            match ant.phase {
                AntPhase::ToPatch { patch, path, .. }
                | AntPhase::Queueing { patch, path }
                | AntPhase::ToDoorwayReturn { patch, path, .. } => {
                    if patch.is_indoor() {
                        match path {
                            IndoorPath::ExposedFloor => exposed += 1,
                            IndoorPath::ShelteredBaseboard => sheltered += 1,
                        }
                    } else {
                        outdoor += 1;
                    }
                }
                AntPhase::AtNest { .. }
                | AntPhase::ToDoorway { .. }
                | AntPhase::AtDoorwayScout { .. }
                | AntPhase::ToNestReturn { .. }
                | AntPhase::Retreating { .. } => {}
            }
        }
        if exposed >= 2 {
            RedColumnCue::IndoorExposed
        } else if sheltered >= 2 {
            RedColumnCue::ShelteredDetour
        } else if outdoor >= 2 {
            RedColumnCue::OutdoorSpread
        } else {
            self.last_yard_cue[observer.idx()]
        }
    }

    pub fn step(&mut self) {
        // 1. Scent decay every 10 ticks
        if self.tick > 0 && self.tick.is_multiple_of(10) {
            for s in 0..2 {
                self.indoor_scent[s] = self.indoor_scent[s].saturating_sub(1);
                self.outdoor_scent[s] = self.outdoor_scent[s].saturating_sub(1);
            }
        }

        // 2. Advance movement & transitions
        let mut newly_queued: Vec<(PatchId, Seat, usize)> = Vec::new();
        for idx in 0..self.ants.len() {
            let seat = self.ants[idx].seat;
            let id = self.ants[idx].id;
            let assignment = self.ants[idx].assignment;
            let indoor_scent = self.indoor_scent[seat.idx()];
            let outdoor_scent = self.outdoor_scent[seat.idx()];

            match self.ants[idx].phase {
                AntPhase::AtNest { wait_ticks } => {
                    if matches!(assignment, Assignment::IdleAtNest) {
                        continue;
                    }
                    if wait_ticks > 0 {
                        self.ants[idx].phase = AntPhase::AtNest {
                            wait_ticks: wait_ticks - 1,
                        };
                    } else {
                        self.ants[idx].phase = AntPhase::ToDoorway {
                            remaining: DIST_NEST_TO_DOOR,
                        };
                    }
                }
                AntPhase::ToDoorway { remaining } => {
                    if remaining > 1 {
                        self.ants[idx].phase = AntPhase::ToDoorway {
                            remaining: remaining - 1,
                        };
                    } else {
                        match assignment {
                            Assignment::IdleAtNest => {
                                self.ants[idx].phase = AntPhase::ToNestReturn {
                                    source_patch: None,
                                    remaining: DIST_NEST_TO_DOOR,
                                    load: 0,
                                };
                            }
                            Assignment::DoorwayScout => {
                                self.ants[idx].phase = AntPhase::AtDoorwayScout { ticks_left: 12 };
                            }
                            Assignment::Outdoor(p) => {
                                let patch = outdoor_patch_by_idx(p);
                                let boost = if outdoor_scent >= 40 && !self.tick.is_multiple_of(3) {
                                    2
                                } else {
                                    0
                                };
                                self.ants[idx].phase = AntPhase::ToPatch {
                                    patch,
                                    path: IndoorPath::ExposedFloor,
                                    remaining: DIST_DOOR_TO_OUTDOOR.saturating_sub(boost),
                                };
                            }
                            Assignment::Indoor(path) => {
                                let dist = match path {
                                    IndoorPath::ExposedFloor => DIST_DOOR_TO_SPILL_EXPOSED,
                                    IndoorPath::ShelteredBaseboard => DIST_DOOR_TO_SPILL_SHELTERED,
                                };
                                let boost =
                                    u32::from(indoor_scent >= 40 && self.tick.is_multiple_of(4));
                                self.ants[idx].phase = AntPhase::ToPatch {
                                    patch: PatchId::IndoorSpill,
                                    path,
                                    remaining: dist.saturating_sub(boost),
                                };
                            }
                        }
                    }
                }
                AntPhase::AtDoorwayScout { ticks_left } => {
                    if ticks_left > 1 {
                        self.ants[idx].phase = AntPhase::AtDoorwayScout {
                            ticks_left: ticks_left - 1,
                        };
                    } else {
                        // Scout transitions into its assigned colony role after inspecting doorway
                        let next = assign_for_plan(self.orders[seat.idx()].plan, id);
                        self.ants[idx].assignment = next;
                        match next {
                            Assignment::IdleAtNest => {
                                self.ants[idx].phase = AntPhase::AtNest { wait_ticks: 0 };
                            }
                            Assignment::DoorwayScout => {
                                self.ants[idx].phase = AntPhase::AtDoorwayScout { ticks_left: 12 };
                            }
                            Assignment::Outdoor(p) => {
                                self.ants[idx].phase = AntPhase::ToPatch {
                                    patch: outdoor_patch_by_idx(p),
                                    path: IndoorPath::ExposedFloor,
                                    remaining: DIST_DOOR_TO_OUTDOOR,
                                };
                            }
                            Assignment::Indoor(path) => {
                                let dist = match path {
                                    IndoorPath::ExposedFloor => DIST_DOOR_TO_SPILL_EXPOSED,
                                    IndoorPath::ShelteredBaseboard => DIST_DOOR_TO_SPILL_SHELTERED,
                                };
                                self.ants[idx].phase = AntPhase::ToPatch {
                                    patch: PatchId::IndoorSpill,
                                    path,
                                    remaining: dist,
                                };
                            }
                        }
                    }
                }
                AntPhase::ToPatch {
                    patch,
                    path,
                    remaining,
                } => {
                    if remaining > 1 {
                        self.ants[idx].phase = AntPhase::ToPatch {
                            patch,
                            path,
                            remaining: remaining - 1,
                        };
                    } else {
                        self.ants[idx].phase = AntPhase::Queueing { patch, path };
                        newly_queued.push((patch, seat, id));
                    }
                }
                AntPhase::Queueing { .. } => {}
                AntPhase::ToDoorwayReturn {
                    patch,
                    path,
                    remaining,
                    load,
                } => {
                    if remaining > 1 {
                        self.ants[idx].phase = AntPhase::ToDoorwayReturn {
                            patch,
                            path,
                            remaining: remaining - 1,
                            load,
                        };
                    } else {
                        self.ants[idx].phase = AntPhase::ToNestReturn {
                            source_patch: (load > 0).then_some(patch),
                            remaining: DIST_NEST_TO_DOOR,
                            load,
                        };
                    }
                }
                AntPhase::ToNestReturn {
                    source_patch,
                    remaining,
                    load,
                } => {
                    if remaining > 1 {
                        self.ants[idx].phase = AntPhase::ToNestReturn {
                            source_patch,
                            remaining: remaining - 1,
                            load,
                        };
                    } else {
                        if load > 0 {
                            let patch =
                                source_patch.expect("carried load must retain source patch");
                            self.delivered[seat.idx()] += load;
                            if patch.is_indoor() {
                                self.indoor_delivered[seat.idx()] += load;
                                self.indoor_scent[seat.idx()] =
                                    (self.indoor_scent[seat.idx()] + 15).min(100);
                            } else {
                                self.outdoor_delivered[seat.idx()] += load;
                                self.outdoor_scent[seat.idx()] =
                                    (self.outdoor_scent[seat.idx()] + 15).min(100);
                            }
                        }
                        self.ants[idx].phase = AntPhase::AtNest { wait_ticks: 1 };
                    }
                }
                AntPhase::Retreating { remaining } => {
                    if remaining > 1 {
                        self.ants[idx].phase = AntPhase::Retreating {
                            remaining: remaining - 1,
                        };
                    } else {
                        self.ants[idx].phase = AntPhase::AtNest { wait_ticks: 4 };
                    }
                }
            }
        }

        // Deterministically enqueue new arrivals respecting PickupPriority on simultaneous ticks
        for patch in PatchId::ALL {
            let mut arrivals: Vec<(Seat, usize)> = newly_queued
                .iter()
                .filter(|&&(p, _, _)| p == patch)
                .map(|&(_, s, i)| (s, i))
                .collect();
            arrivals.sort_by_key(|&(s, i)| (self.seat_rank(s, patch), i));
            for (s, i) in arrivals {
                self.queues[patch.idx()].push_back((s, i));
            }
        }

        // 3. Service queues (1 worker per interval per patch)
        for patch in PatchId::ALL {
            let p_idx = patch.idx();
            if self.pickup_cooldown[p_idx] > 0 {
                self.pickup_cooldown[p_idx] -= 1;
                continue;
            }
            if let Some((seat, id)) = self.queues[p_idx].pop_front() {
                let ant_idx = self
                    .ants
                    .iter()
                    .position(|a| a.seat == seat && a.id == id)
                    .expect("queued ant exists");
                let path = match self.ants[ant_idx].phase {
                    AntPhase::Queueing { path, .. } => path,
                    _ => IndoorPath::ExposedFloor,
                };
                let max_load = if patch.is_indoor() {
                    self.cfg.indoor_load
                } else {
                    self.cfg.outdoor_load
                };
                let picked = self.stock[p_idx].min(max_load);
                self.stock[p_idx] -= picked;
                let return_dist = if patch.is_indoor() {
                    match path {
                        IndoorPath::ExposedFloor => DIST_SPILL_TO_DOOR_EXPOSED_LOADED,
                        IndoorPath::ShelteredBaseboard => DIST_SPILL_TO_DOOR_SHELTERED_LOADED,
                    }
                } else {
                    DIST_DOOR_TO_OUTDOOR
                };
                self.ants[ant_idx].phase = AntPhase::ToDoorwayReturn {
                    patch,
                    path,
                    remaining: return_dist,
                    load: picked,
                };
                let interval = if patch.is_indoor() {
                    self.cfg.indoor_pickup_interval
                } else {
                    self.cfg.outdoor_pickup_interval
                };
                self.pickup_cooldown[p_idx] = interval.saturating_sub(1);
            }
        }

        // 4. Traffic-driven household attention (only in FullCleanup, zero timer)
        let exposed_ants = self.ants.iter().filter(|a| a.is_on_exposed_floor()).count() as u32;
        if exposed_ants > self.max_exposed_observed {
            self.max_exposed_observed = exposed_ants;
        }
        if matches!(self.cfg.mode, SimMode::FullCleanup) {
            let gain = (exposed_ants * EXPOSED_EXPOSURE_PER_ANT).min(MAX_EXPOSURE_GAIN_PER_TICK);
            if gain >= ATTENTION_DECAY_PER_TICK {
                self.attention =
                    (self.attention + gain - ATTENTION_DECAY_PER_TICK).min(self.cfg.wipe_threshold);
            } else {
                self.attention = self
                    .attention
                    .saturating_sub(ATTENTION_DECAY_PER_TICK - gain);
            }

            if self.attention >= self.cfg.warning_threshold && !self.warning_active {
                self.warning_active = true;
                if self.first_warning_tick.is_none() {
                    self.first_warning_tick = Some(self.tick);
                }
            } else if self.attention < self.cfg.warning_threshold / 2 {
                self.warning_active = false;
            }

            if self.attention >= self.cfg.wipe_threshold {
                self.trigger_wipe();
            }
        }

        // 5. Update dated-memory snapshots for each seat
        for seat in Seat::ALL {
            let obs = self.observe(seat);
            if obs.indoor_sight_active {
                self.last_indoor_snapshot[seat.idx()] = obs.indoor;
            } else if let Some(ref mut snap) = self.last_indoor_snapshot[seat.idx()] {
                snap.sighting_age = snap.sighting_age.saturating_add(1);
            }
            if obs.rival_yard_cue != RedColumnCue::NoneSeen {
                self.last_yard_cue[seat.idx()] = obs.rival_yard_cue;
            }
        }

        self.tick += 1;
        self.assert_invariants();
    }

    fn seat_rank(&self, seat: Seat, patch: PatchId) -> u8 {
        match self.cfg.priority {
            PickupPriority::BlackFirst => seat.idx() as u8,
            PickupPriority::RedFirst => 1 - seat.idx() as u8,
            PickupPriority::Alternating => {
                if (self.tick as usize + patch.idx()).is_multiple_of(2) {
                    seat.idx() as u8
                } else {
                    1 - seat.idx() as u8
                }
            }
        }
    }

    fn trigger_wipe(&mut self) {
        self.wipe_count += 1;
        if self.first_wipe_tick.is_none() {
            self.first_wipe_tick = Some(self.tick);
        }
        // Erase indoor scent and remaining spill stock (strictly conserved in wiped_lost)
        self.indoor_scent = [0; 2];
        let spilled = self.stock[PatchId::IndoorSpill.idx()];
        self.stock[PatchId::IndoorSpill.idx()] = 0;
        self.wiped_lost += spilled;

        // Clear indoor queue for exposed ants (sheltered ants on baseboard edge remain safe!)
        let mut kept_queue = VecDeque::new();
        for (seat, id) in self.queues[PatchId::IndoorSpill.idx()].drain(..) {
            let is_exposed = self
                .ants
                .iter()
                .find(|a| a.seat == seat && a.id == id)
                .is_some_and(Ant::is_on_exposed_floor);
            if !is_exposed {
                kept_queue.push_back((seat, id));
            }
        }
        self.queues[PatchId::IndoorSpill.idx()] = kept_queue;

        // Exposed workers drop carried loads into wiped_lost and retreat to cover (disrupted recovery)
        for ant in &mut self.ants {
            if ant.is_on_exposed_floor() {
                let dropped = ant.carried_load();
                self.wiped_lost += dropped;
                ant.phase = AntPhase::Retreating {
                    remaining: DIST_SPILL_TO_DOOR_EXPOSED_LOADED + DIST_NEST_TO_DOOR + 110,
                };
            }
        }

        self.attention = 0;
        self.warning_active = false;
    }
}

fn outdoor_patch_by_idx(idx: usize) -> PatchId {
    match idx % NUM_OUTDOOR_PATCHES {
        0 => PatchId::Outdoor0,
        1 => PatchId::Outdoor1,
        _ => PatchId::Outdoor2,
    }
}

fn assign_for_plan(plan: OpeningPlan, worker_id: usize) -> Assignment {
    match plan {
        OpeningPlan::WaitAtDoorway => {
            if worker_id == 0 {
                Assignment::DoorwayScout
            } else {
                Assignment::IdleAtNest
            }
        }
        OpeningPlan::ConcentrateIndoorExposed => Assignment::Indoor(IndoorPath::ExposedFloor),
        OpeningPlan::ConcentrateIndoorSheltered => {
            Assignment::Indoor(IndoorPath::ShelteredBaseboard)
        }
        OpeningPlan::ConcentrateIndoorPaced => {
            if worker_id < 2 {
                Assignment::Indoor(IndoorPath::ExposedFloor)
            } else {
                Assignment::Indoor(IndoorPath::ShelteredBaseboard)
            }
        }
        OpeningPlan::SpreadOutdoor => Assignment::Outdoor(worker_id % NUM_OUTDOOR_PATCHES),
    }
}

#[derive(Clone, Copy, Debug)]
pub struct MatchResult {
    pub black_food: u32,
    pub red_food: u32,
    pub black_indoor: u32,
    pub red_indoor: u32,
    pub wiped_lost: u32,
    pub wipe_count: u32,
    pub first_warning_tick: Option<u32>,
    pub first_wipe_tick: Option<u32>,
    pub black_initial_choice: Option<OpeningPlan>,
    pub red_initial_choice: Option<OpeningPlan>,
}

impl MatchResult {
    pub fn winner(&self) -> Option<Seat> {
        if self.black_food > self.red_food {
            Some(Seat::Black)
        } else if self.red_food > self.black_food {
            Some(Seat::Red)
        } else {
            None
        }
    }
}

pub fn run_match_with_switch_log(
    cfg: ScenarioConfig,
    mut black_ctrl: PolicyController,
    mut red_ctrl: PolicyController,
    tracked_seat: Seat,
    switch_after_tick: u32,
) -> (MatchResult, Option<(u32, u32, u32)>) {
    let init_black = initial_order_for_controller(black_ctrl.kind);
    let init_red = initial_order_for_controller(red_ctrl.kind);

    let mut world = World::new(cfg, [init_black, init_red]);
    let mut black_initial_choice = None;
    let mut red_initial_choice = None;
    let mut switch_snapshot: Option<(u32, u32, u32)> = None;

    for _ in 0..cfg.horizon {
        let obs_b = world.observe(Seat::Black);
        let obs_r = world.observe(Seat::Red);

        if let Some(order) = black_ctrl.decide(&obs_b) {
            if black_initial_choice.is_none()
                && order.plan != OpeningPlan::WaitAtDoorway
                && world.first_warning_tick.is_none()
            {
                black_initial_choice = Some(order.plan);
            }
            if tracked_seat == Seat::Black
                && world.tick >= switch_after_tick
                && switch_snapshot.is_none()
            {
                switch_snapshot = Some((
                    world.tick,
                    world.delivered[Seat::Black.idx()],
                    world.delivered[Seat::Red.idx()],
                ));
            }
            world.apply_order(Seat::Black, order);
        }
        if let Some(order) = red_ctrl.decide(&obs_r) {
            if red_initial_choice.is_none()
                && order.plan != OpeningPlan::WaitAtDoorway
                && world.first_warning_tick.is_none()
            {
                red_initial_choice = Some(order.plan);
            }
            if tracked_seat == Seat::Red
                && world.tick >= switch_after_tick
                && switch_snapshot.is_none()
            {
                switch_snapshot = Some((
                    world.tick,
                    world.delivered[Seat::Red.idx()],
                    world.delivered[Seat::Black.idx()],
                ));
            }
            world.apply_order(Seat::Red, order);
        }

        world.step();
    }

    (
        MatchResult {
            black_food: world.delivered[Seat::Black.idx()],
            red_food: world.delivered[Seat::Red.idx()],
            black_indoor: world.indoor_delivered[Seat::Black.idx()],
            red_indoor: world.indoor_delivered[Seat::Red.idx()],
            wiped_lost: world.wiped_lost,
            wipe_count: world.wipe_count,
            first_warning_tick: world.first_warning_tick,
            first_wipe_tick: world.first_wipe_tick,
            black_initial_choice: black_initial_choice.or(black_ctrl.current_plan),
            red_initial_choice: red_initial_choice.or(red_ctrl.current_plan),
        },
        switch_snapshot,
    )
}

fn initial_order_for_controller(kind: ControllerKind) -> StandingOrder {
    StandingOrder {
        plan: match kind {
            ControllerKind::Fixed { opening, .. } => opening,
            ControllerKind::LosingRecovery { initial, .. } => initial,
            ControllerKind::AdaptiveReadRival { .. } => OpeningPlan::WaitAtDoorway,
            ControllerKind::ScriptedRival { initial, .. } => initial,
            ControllerKind::Idle => OpeningPlan::WaitAtDoorway,
        },
        recall_exposed_empty: false,
    }
}

pub fn run_match(
    cfg: ScenarioConfig,
    black_ctrl: PolicyController,
    red_ctrl: PolicyController,
) -> MatchResult {
    run_match_with_switch_log(cfg, black_ctrl, red_ctrl, Seat::Black, u32::MAX).0
}

const RIVAL_CASES: [(OpeningPlan, RivalPivot, WarningReaction); 4] = [
    (
        OpeningPlan::SpreadOutdoor,
        RivalPivot::None,
        WarningReaction::SwitchSheltered,
    ),
    (
        OpeningPlan::SpreadOutdoor,
        RivalPivot::AfterFirstDeliveryToIndoorExposed,
        WarningReaction::SwitchSheltered,
    ),
    (
        OpeningPlan::ConcentrateIndoorExposed,
        RivalPivot::None,
        WarningReaction::IgnoreWarning,
    ),
    (
        OpeningPlan::ConcentrateIndoorExposed,
        RivalPivot::AfterFirstDeliveryToSheltered,
        WarningReaction::SwitchSheltered,
    ),
];

fn run_for_reader(
    cfg: ScenarioConfig,
    reader_seat: Seat,
    reader_ctrl: PolicyController,
    rival_ctrl: PolicyController,
) -> (MatchResult, bool, i32) {
    let res = match reader_seat {
        Seat::Black => run_match(cfg, reader_ctrl, rival_ctrl),
        Seat::Red => run_match(cfg, rival_ctrl, reader_ctrl),
    };
    let won = res.winner() == Some(reader_seat);
    let (reader_food, rival_food) = match reader_seat {
        Seat::Black => (res.black_food, res.red_food),
        Seat::Red => (res.red_food, res.black_food),
    };
    (res, won, reader_food as i32 - rival_food as i32)
}

fn matched_rival_ctrl(
    r_init: OpeningPlan,
    r_pivot: RivalPivot,
    r_warn: WarningReaction,
) -> PolicyController {
    PolicyController::new(
        ControllerKind::ScriptedRival {
            initial: r_init,
            pivot: r_pivot,
            warning_reaction: r_warn,
            pivot_on_empty_indoor: true,
        },
        CMD_INTERVAL_HUMAN,
    )
}

pub fn measure_mean_indoor_yield(seeds: &[u64], mode: SimMode, priority: PickupPriority) -> f64 {
    let mut total_indoor_yield: u64 = 0;
    let mut count: u64 = 0;
    for &seed in seeds {
        let cfg = ScenarioConfig::standard(seed, mode, priority);
        for &(r_init, r_pivot, r_warn) in &RIVAL_CASES {
            for reader_seat in Seat::ALL {
                let arms = [
                    ControllerKind::AdaptiveReadRival {
                        warning_reaction: WarningReaction::ObserveAndRetreat,
                        fallback_if_blind: OpeningPlan::SpreadOutdoor,
                        pivot_on_empty_indoor: true,
                    },
                    ControllerKind::Fixed {
                        opening: OpeningPlan::ConcentrateIndoorExposed,
                        warning_reaction: WarningReaction::ObserveAndRetreat,
                        pivot_on_empty_indoor: true,
                    },
                    ControllerKind::Fixed {
                        opening: OpeningPlan::SpreadOutdoor,
                        warning_reaction: WarningReaction::ObserveAndRetreat,
                        pivot_on_empty_indoor: true,
                    },
                ];
                for kind in arms {
                    let (res, _, _) = run_for_reader(
                        cfg,
                        reader_seat,
                        PolicyController::new(kind, CMD_INTERVAL_HUMAN),
                        matched_rival_ctrl(r_init, r_pivot, r_warn),
                    );
                    total_indoor_yield += u64::from(res.black_indoor + res.red_indoor);
                    count += 1;
                }
            }
        }
    }
    total_indoor_yield as f64 / count as f64
}

#[derive(Clone, Copy, Debug)]
pub struct CalibrationFit {
    pub calibrated_indoor_stock: u32,
    pub cal_full_mean_indoor: f64,
    pub cal_simple_mean_indoor: f64,
}

/// Fits and verifies ordinary depletion indoor stock on separate calibration seeds (disjoint from
/// evaluation seeds) so realized mean total indoor yield matches FullCleanup.
pub fn calibrate_simple_depletion(cal_seeds: &[u64], priority: PickupPriority) -> CalibrationFit {
    let cal_full_mean_indoor = measure_mean_indoor_yield(cal_seeds, SimMode::FullCleanup, priority);

    let mut lo: u32 = 20;
    let mut hi: u32 = 240;
    while lo + 1 < hi {
        let mid = (lo + hi) / 2;
        let y = measure_mean_indoor_yield(
            cal_seeds,
            SimMode::SimpleDepletion {
                calibrated_indoor_stock: mid,
            },
            priority,
        );
        if y < cal_full_mean_indoor {
            lo = mid;
        } else {
            hi = mid;
        }
    }

    let y_lo = measure_mean_indoor_yield(
        cal_seeds,
        SimMode::SimpleDepletion {
            calibrated_indoor_stock: lo,
        },
        priority,
    );
    let y_hi = measure_mean_indoor_yield(
        cal_seeds,
        SimMode::SimpleDepletion {
            calibrated_indoor_stock: hi,
        },
        priority,
    );
    let (calibrated_indoor_stock, cal_simple_mean_indoor) =
        if (y_lo - cal_full_mean_indoor).abs() <= (y_hi - cal_full_mean_indoor).abs() {
            (lo, y_lo)
        } else {
            (hi, y_hi)
        };

    CalibrationFit {
        calibrated_indoor_stock,
        cal_full_mean_indoor,
        cal_simple_mean_indoor,
    }
}

#[derive(Clone, Debug)]
pub struct SuiteMetrics {
    pub mode_name: &'static str,
    pub total_runs: usize,
    pub adaptive_wins: usize,
    pub adaptive_losses: usize,
    pub adaptive_ties: usize,
    pub fixed_indoor_wins: usize,
    pub fixed_outdoor_wins: usize,
    pub fixed_indoor_ignore_wins: usize,
    pub best_response_vs_outdoor_is_indoor: usize,
    pub best_response_vs_outdoor_total: usize,
    pub best_response_vs_indoor_is_outdoor: usize,
    pub best_response_vs_indoor_total: usize,
    pub contested_indoor_total: usize,
    pub fixed_indoor_recall_contested_wins: usize,
    pub fixed_indoor_ignore_contested_wins: usize,
    pub cmd_fast_wins: usize,
    pub cmd_human_wins: usize,
    pub cmd_total: usize,
    pub adaptive_margin_sum: i64,
    pub fixed_indoor_margin_sum: i64,
    pub fixed_outdoor_margin_sum: i64,
    pub fixed_indoor_ignore_margin_sum: i64,
    pub mean_indoor_yield: f64,
    pub per_case_adapt_wins: [usize; 4],
    pub per_case_fixed_in_wins: [usize; 4],
    pub per_case_fixed_out_wins: [usize; 4],
    pub per_case_total: [usize; 4],
    pub best_openings_per_case: Vec<OpeningPlan>,
}

pub fn evaluate_suite(
    mode: SimMode,
    mode_name: &'static str,
    eval_seeds: &[u64],
    priority: PickupPriority,
) -> SuiteMetrics {
    let mut m = SuiteMetrics {
        mode_name,
        total_runs: 0,
        adaptive_wins: 0,
        adaptive_losses: 0,
        adaptive_ties: 0,
        fixed_indoor_wins: 0,
        fixed_outdoor_wins: 0,
        fixed_indoor_ignore_wins: 0,
        best_response_vs_outdoor_is_indoor: 0,
        best_response_vs_outdoor_total: 0,
        best_response_vs_indoor_is_outdoor: 0,
        best_response_vs_indoor_total: 0,
        contested_indoor_total: 0,
        fixed_indoor_recall_contested_wins: 0,
        fixed_indoor_ignore_contested_wins: 0,
        cmd_fast_wins: 0,
        cmd_human_wins: 0,
        cmd_total: 0,
        adaptive_margin_sum: 0,
        fixed_indoor_margin_sum: 0,
        fixed_outdoor_margin_sum: 0,
        fixed_indoor_ignore_margin_sum: 0,
        mean_indoor_yield: 0.0,
        per_case_adapt_wins: [0; 4],
        per_case_fixed_in_wins: [0; 4],
        per_case_fixed_out_wins: [0; 4],
        per_case_total: [0; 4],
        best_openings_per_case: Vec::new(),
    };
    let mut total_indoor_yield: u64 = 0;
    let mut yield_count: u64 = 0;

    // Hold standing response (ObserveAndRetreat + pivot_on_empty_indoor = true) identical
    // across Adaptive, FixedIndoor, and FixedOutdoor so ONLY the opening choice varies.
    let matched_warning = WarningReaction::ObserveAndRetreat;

    for &seed in eval_seeds {
        let cfg = ScenarioConfig::standard(seed, mode, priority);
        for (case_idx, &(r_init, r_pivot, r_warn)) in RIVAL_CASES.iter().enumerate() {
            for reader_seat in Seat::ALL {
                m.total_runs += 1;
                m.per_case_total[case_idx] += 1;

                let (res_adapt, adapt_won, margin_adapt) = run_for_reader(
                    cfg,
                    reader_seat,
                    PolicyController::new(
                        ControllerKind::AdaptiveReadRival {
                            warning_reaction: matched_warning,
                            fallback_if_blind: OpeningPlan::SpreadOutdoor,
                            pivot_on_empty_indoor: true,
                        },
                        CMD_INTERVAL_HUMAN,
                    ),
                    matched_rival_ctrl(r_init, r_pivot, r_warn),
                );
                m.adaptive_margin_sum += i64::from(margin_adapt);
                match res_adapt.winner() {
                    Some(s) if s == reader_seat => {
                        m.adaptive_wins += 1;
                        m.per_case_adapt_wins[case_idx] += 1;
                    }
                    Some(_) => m.adaptive_losses += 1,
                    None => m.adaptive_ties += 1,
                }

                let (res_in, in_won, margin_in) = run_for_reader(
                    cfg,
                    reader_seat,
                    PolicyController::new(
                        ControllerKind::Fixed {
                            opening: OpeningPlan::ConcentrateIndoorExposed,
                            warning_reaction: matched_warning,
                            pivot_on_empty_indoor: true,
                        },
                        CMD_INTERVAL_HUMAN,
                    ),
                    matched_rival_ctrl(r_init, r_pivot, r_warn),
                );
                m.fixed_indoor_margin_sum += i64::from(margin_in);
                if in_won {
                    m.fixed_indoor_wins += 1;
                    m.per_case_fixed_in_wins[case_idx] += 1;
                }

                let (res_out, out_won, margin_out) = run_for_reader(
                    cfg,
                    reader_seat,
                    PolicyController::new(
                        ControllerKind::Fixed {
                            opening: OpeningPlan::SpreadOutdoor,
                            warning_reaction: matched_warning,
                            pivot_on_empty_indoor: true,
                        },
                        CMD_INTERVAL_HUMAN,
                    ),
                    matched_rival_ctrl(r_init, r_pivot, r_warn),
                );
                m.fixed_outdoor_margin_sum += i64::from(margin_out);
                if out_won {
                    m.fixed_outdoor_wins += 1;
                    m.per_case_fixed_out_wins[case_idx] += 1;
                }

                total_indoor_yield += u64::from(
                    res_adapt.black_indoor
                        + res_adapt.red_indoor
                        + res_in.black_indoor
                        + res_in.red_indoor
                        + res_out.black_indoor
                        + res_out.red_indoor,
                );
                yield_count += 3;

                let best_open = if margin_in >= margin_out {
                    OpeningPlan::ConcentrateIndoorExposed
                } else {
                    OpeningPlan::SpreadOutdoor
                };
                m.best_openings_per_case.push(best_open);

                if r_init == OpeningPlan::SpreadOutdoor {
                    m.best_response_vs_outdoor_total += 1;
                    if best_open == OpeningPlan::ConcentrateIndoorExposed {
                        m.best_response_vs_outdoor_is_indoor += 1;
                    }
                } else {
                    m.best_response_vs_indoor_total += 1;
                    if best_open == OpeningPlan::SpreadOutdoor {
                        m.best_response_vs_indoor_is_outdoor += 1;
                    }
                }

                // Warning reaction ablation on FixedIndoor (varying ONLY IgnoreWarning vs ObserveAndRetreat)
                let (_, ignore_won, margin_ignore) = run_for_reader(
                    cfg,
                    reader_seat,
                    PolicyController::new(
                        ControllerKind::Fixed {
                            opening: OpeningPlan::ConcentrateIndoorExposed,
                            warning_reaction: WarningReaction::IgnoreWarning,
                            pivot_on_empty_indoor: true,
                        },
                        CMD_INTERVAL_HUMAN,
                    ),
                    matched_rival_ctrl(r_init, r_pivot, r_warn),
                );
                m.fixed_indoor_ignore_margin_sum += i64::from(margin_ignore);
                if ignore_won {
                    m.fixed_indoor_ignore_wins += 1;
                }

                let is_contested_indoor = r_init == OpeningPlan::ConcentrateIndoorExposed
                    || matches!(r_pivot, RivalPivot::AfterFirstDeliveryToIndoorExposed);
                if is_contested_indoor {
                    m.contested_indoor_total += 1;
                    if in_won {
                        m.fixed_indoor_recall_contested_wins += 1;
                    }
                    if ignore_won {
                        m.fixed_indoor_ignore_contested_wins += 1;
                    }
                }

                // 0.5s vs 2.0s command interval comparison
                m.cmd_total += 1;
                let (_, fast_won, _) = run_for_reader(
                    cfg,
                    reader_seat,
                    PolicyController::new(
                        ControllerKind::AdaptiveReadRival {
                            warning_reaction: matched_warning,
                            fallback_if_blind: OpeningPlan::SpreadOutdoor,
                            pivot_on_empty_indoor: true,
                        },
                        CMD_INTERVAL_FAST,
                    ),
                    matched_rival_ctrl(r_init, r_pivot, r_warn),
                );
                if fast_won {
                    m.cmd_fast_wins += 1;
                }
                if adapt_won {
                    m.cmd_human_wins += 1;
                }
            }
        }
    }
    m.mean_indoor_yield = total_indoor_yield as f64 / yield_count as f64;
    m
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn idle_safety_zero_timer_interruption() {
        let cfg = ScenarioConfig {
            horizon: 10_000,
            doorway_scout_per_seat: false,
            ..ScenarioConfig::standard(1, SimMode::FullCleanup, PickupPriority::Alternating)
        };
        let idle = StandingOrder {
            plan: OpeningPlan::SpreadOutdoor,
            recall_exposed_empty: false,
        };
        let mut world = World::new(
            ScenarioConfig {
                blind_observer: Some(Seat::Black),
                ..cfg
            },
            [idle, idle],
        );
        // Make Red also idle
        for ant in &mut world.ants {
            ant.assignment = Assignment::IdleAtNest;
            ant.phase = AntPhase::AtNest { wait_ticks: 0 };
        }
        for _ in 0..10_000 {
            world.step();
        }
        assert_eq!(world.attention, 0);
        assert_eq!(world.first_warning_tick, None);
        assert_eq!(world.first_wipe_tick, None);
        assert_eq!(world.wipe_count, 0);
        assert_eq!(world.wiped_lost, 0);
    }

    #[test]
    fn traffic_throttling_changes_cleanup_timing_no_fixed_timer() {
        // 2 exposed ants: gain = 8 == decay 8 -> never triggers warning or wipe.
        let mut cfg =
            ScenarioConfig::standard(7, SimMode::FullCleanup, PickupPriority::Alternating);
        cfg.horizon = 1500;
        let mut world_sparse = World::new(
            cfg,
            [
                StandingOrder {
                    plan: OpeningPlan::ConcentrateIndoorExposed,
                    recall_exposed_empty: false,
                },
                StandingOrder {
                    plan: OpeningPlan::SpreadOutdoor,
                    recall_exposed_empty: false,
                },
            ],
        );
        // Keep only 2 Black ants indoor exposed; send other 4 Black ants outdoors
        for ant in &mut world_sparse.ants {
            if ant.seat == Seat::Black && ant.id >= 2 {
                ant.assignment = Assignment::Outdoor(ant.id % 3);
            }
        }
        for _ in 0..cfg.horizon {
            world_sparse.step();
        }
        assert_eq!(
            world_sparse.wipe_count, 0,
            "sparse 2-ant traffic must not wipe"
        );

        // 6 exposed ants vs 12 exposed ants: warning and wipe must scale with traffic, not a timer.
        let res_6 = run_match(
            cfg,
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::IgnoreWarning,
                    pivot_on_empty_indoor: false,
                },
                CMD_INTERVAL_HUMAN,
            ),
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::SpreadOutdoor,
                    warning_reaction: WarningReaction::IgnoreWarning,
                    pivot_on_empty_indoor: false,
                },
                CMD_INTERVAL_HUMAN,
            ),
        );
        let res_12 = run_match(
            cfg,
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::IgnoreWarning,
                    pivot_on_empty_indoor: false,
                },
                CMD_INTERVAL_HUMAN,
            ),
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::IgnoreWarning,
                    pivot_on_empty_indoor: false,
                },
                CMD_INTERVAL_HUMAN,
            ),
        );
        let w6 = res_6
            .first_wipe_tick
            .expect("6 exposed ants ignoring warning wipe");
        let w12 = res_12
            .first_wipe_tick
            .expect("12 exposed ants ignoring warning wipe");
        assert!(
            w12 + 30 < w6,
            "12-ant traffic ({w12}) must trigger wipe substantially earlier than 6-ant traffic ({w6})"
        );
    }

    #[test]
    fn warning_to_wipe_window_allows_slowest_loaded_return_plus_2s_cmd_interval() {
        let cfg = ScenarioConfig::standard(11, SimMode::FullCleanup, PickupPriority::Alternating);
        let max_exposed = (WORKERS_PER_COLONY * 2) as u32;
        let max_gain = (max_exposed * EXPOSED_EXPOSURE_PER_ANT).min(MAX_EXPOSURE_GAIN_PER_TICK);
        let max_net_per_tick = max_gain - ATTENTION_DECAY_PER_TICK;
        let min_window_ticks = (cfg.wipe_threshold - cfg.warning_threshold) / max_net_per_tick;
        let required_ticks = DIST_SPILL_TO_DOOR_EXPOSED_LOADED + CMD_INTERVAL_HUMAN;
        assert!(
            min_window_ticks > required_ticks,
            "min window {min_window_ticks} ticks must exceed slowest loaded return + 2s cmd ({required_ticks} ticks)"
        );

        // Empirical worst-case test: 12 exposed ants with 2.0s command interval and automatic recall
        let res = run_match(
            cfg,
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::DivertOutdoor,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::DivertOutdoor,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
        );
        assert!(res.first_warning_tick.is_some());
        assert_eq!(
            res.wipe_count, 0,
            "both sides using 2.0s standing recall must reach cover without triggering wipe"
        );
        assert_eq!(res.wiped_lost, 0);
    }

    #[test]
    fn withdrawal_with_carried_load_conserves_mass() {
        // Case A: standing recall during return preserves carried loads to nest
        let cfg = ScenarioConfig::standard(19, SimMode::FullCleanup, PickupPriority::BlackFirst);
        let mut world = World::new(
            cfg,
            [
                StandingOrder {
                    plan: OpeningPlan::ConcentrateIndoorExposed,
                    recall_exposed_empty: false,
                },
                StandingOrder {
                    plan: OpeningPlan::SpreadOutdoor,
                    recall_exposed_empty: false,
                },
            ],
        );
        while world
            .ants
            .iter()
            .filter(|a| a.seat == Seat::Black)
            .map(Ant::carried_load)
            .sum::<u32>()
            == 0
            && world.tick < 200
        {
            world.step();
        }
        let carried_at_recall: u32 = world
            .ants
            .iter()
            .filter(|a| a.seat == Seat::Black)
            .map(Ant::carried_load)
            .sum();
        assert!(carried_at_recall > 0, "must have carried food in transit");
        world.apply_order(
            Seat::Black,
            StandingOrder {
                plan: OpeningPlan::SpreadOutdoor,
                recall_exposed_empty: true,
            },
        );
        for _ in 0..80 {
            world.step();
        }
        assert!(world.delivered[Seat::Black.idx()] >= carried_at_recall);
        assert_eq!(world.wiped_lost, 0);

        // Case B: ignoring warning until wipe drops exposed loads into wiped_lost with exact conservation
        let res_wipe = run_match(
            cfg,
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::IgnoreWarning,
                    pivot_on_empty_indoor: false,
                },
                CMD_INTERVAL_HUMAN,
            ),
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::IgnoreWarning,
                    pivot_on_empty_indoor: false,
                },
                CMD_INTERVAL_HUMAN,
            ),
        );
        assert!(res_wipe.wipe_count >= 1);
        assert!(res_wipe.wiped_lost > 0);
    }

    #[test]
    fn moving_observers_at_ticks_3_and_5_cannot_distinguish_unseen_rival_branch() {
        // Both colonies have active moving observers approaching the doorway (ticks 0..=10)
        // BEFORE any worker reaches the doorway and physically turns onto a branch.
        let cfg = ScenarioConfig::standard(31, SimMode::FullCleanup, PickupPriority::Alternating);
        let rival_plans = [
            OpeningPlan::SpreadOutdoor,
            OpeningPlan::ConcentrateIndoorExposed,
            OpeningPlan::ConcentrateIndoorSheltered,
        ];

        for observer_kind in [
            ControllerKind::AdaptiveReadRival {
                warning_reaction: WarningReaction::ObserveAndRetreat,
                fallback_if_blind: OpeningPlan::SpreadOutdoor,
                pivot_on_empty_indoor: true,
            },
            ControllerKind::Fixed {
                opening: OpeningPlan::ConcentrateIndoorExposed,
                warning_reaction: WarningReaction::ObserveAndRetreat,
                pivot_on_empty_indoor: true,
            },
        ] {
            let mut pre_turn_traces: Vec<Vec<(Observation, Option<StandingOrder>)>> = Vec::new();
            let mut post_turn_cues: Vec<RedColumnCue> = Vec::new();

            for &r_plan in &rival_plans {
                let mut black_ctrl = PolicyController::new(observer_kind, CMD_INTERVAL_HUMAN);
                let mut world = World::new(
                    cfg,
                    [
                        initial_order_for_controller(observer_kind),
                        StandingOrder {
                            plan: r_plan,
                            recall_exposed_empty: false,
                        },
                    ],
                );
                let mut trace = Vec::new();
                for t in 0..=20 {
                    let obs = world.observe(Seat::Black);
                    let dec = black_ctrl.decide(&obs);
                    if t == 3 || t == 5 {
                        // Moving observer is genuinely outside its nest with yard sight active.
                        assert!(
                            obs.outdoor_stock[0].is_some(),
                            "moving observer must have active yard sight at tick {t}"
                        );
                        assert_eq!(
                            obs.rival_yard_cue,
                            RedColumnCue::NoneSeen,
                            "rival has not turned past doorway at tick {t}, cue must be NoneSeen"
                        );
                    }
                    if t <= 10 {
                        trace.push((obs, dec));
                    }
                    if t == 20 {
                        post_turn_cues.push(obs.rival_yard_cue);
                    }
                    world.step();
                }
                pre_turn_traces.push(trace);
            }

            // Ticks 0..=10 (including ticks 3 and 5) must be struct-identical across all rival branches.
            assert_eq!(
                pre_turn_traces[0], pre_turn_traces[1],
                "moving observer observations & decisions at ticks 0..=10 (incl. 3 & 5) leaked rival indoor vs outdoor"
            );
            assert_eq!(
                pre_turn_traces[0], pre_turn_traces[2],
                "moving observer observations & decisions at ticks 0..=10 (incl. 3 & 5) leaked rival sheltered vs outdoor"
            );
            // Once rival workers physically pass the doorway onto a branch, the cue reveals it.
            assert_eq!(
                post_turn_cues,
                vec![
                    RedColumnCue::OutdoorSpread,
                    RedColumnCue::IndoorExposed,
                    RedColumnCue::ShelteredDetour,
                ]
            );
        }
    }

    #[test]
    fn final_indoor_units_preserve_patch_attribution_and_scent() {
        // Stock 67 yields 16 * 4 + 3 = 67: the final 3 indoor units (< indoor_load 4) must still
        // count as indoor_delivered and indoor_scent, never outdoor, even if redirected mid-return.
        let mut cfg = ScenarioConfig::standard(
            77,
            SimMode::SimpleDepletion {
                calibrated_indoor_stock: 67,
            },
            PickupPriority::BlackFirst,
        );
        cfg.indoor_stock = 67;
        cfg.outdoor_stock = [0, 0, 0];
        cfg.doorway_scout_per_seat = false;
        cfg.horizon = 300;

        let mut world = World::new(
            cfg,
            [
                StandingOrder {
                    plan: OpeningPlan::ConcentrateIndoorExposed,
                    recall_exposed_empty: false,
                },
                StandingOrder {
                    plan: OpeningPlan::SpreadOutdoor,
                    recall_exposed_empty: false,
                },
            ],
        );

        let mut redirected = false;
        for _ in 0..cfg.horizon {
            if !redirected && world.stock[PatchId::IndoorSpill.idx()] == 0 {
                // Redirect Black to outdoor while the final 3-unit indoor load is returning.
                world.apply_order(
                    Seat::Black,
                    StandingOrder {
                        plan: OpeningPlan::SpreadOutdoor,
                        recall_exposed_empty: false,
                    },
                );
                redirected = true;
            }
            world.step();
        }
        assert!(redirected, "indoor stock 67 must be fully picked up");
        assert_eq!(world.delivered[Seat::Black.idx()], 67);
        assert_eq!(world.indoor_delivered[Seat::Black.idx()], 67);
        assert_eq!(world.outdoor_delivered[Seat::Black.idx()], 0);
        assert_eq!(world.outdoor_scent[Seat::Black.idx()], 0);
        assert!(world.indoor_scent[Seat::Black.idx()] > 0);
    }

    #[test]
    fn blind_observer_unchanged_when_unseen_rival_orders_mutate() {
        let cfg_base = ScenarioConfig {
            blind_observer: Some(Seat::Black),
            doorway_scout_per_seat: false,
            ..ScenarioConfig::standard(31, SimMode::FullCleanup, PickupPriority::Alternating)
        };
        let rival_plans = [
            OpeningPlan::SpreadOutdoor,
            OpeningPlan::ConcentrateIndoorExposed,
            OpeningPlan::ConcentrateIndoorSheltered,
        ];

        let mut traces: Vec<Vec<(Observation, Option<StandingOrder>)>> = Vec::new();
        for &r_plan in &rival_plans {
            let mut world = World::new(
                cfg_base,
                [
                    StandingOrder {
                        plan: OpeningPlan::SpreadOutdoor,
                        recall_exposed_empty: false,
                    },
                    StandingOrder {
                        plan: r_plan,
                        recall_exposed_empty: false,
                    },
                ],
            );
            let mut black_ctrl = PolicyController::new(
                ControllerKind::AdaptiveReadRival {
                    warning_reaction: WarningReaction::SwitchSheltered,
                    fallback_if_blind: OpeningPlan::SpreadOutdoor,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            );
            let mut trace = Vec::new();
            for t in 0..300 {
                if t == 100 {
                    world.apply_order(
                        Seat::Red,
                        StandingOrder {
                            plan: OpeningPlan::ConcentrateIndoorExposed,
                            recall_exposed_empty: false,
                        },
                    );
                }
                let obs = world.observe(Seat::Black);
                let dec = black_ctrl.decide(&obs);
                trace.push((obs, dec));
                world.step();
            }
            traces.push(trace);
        }

        assert_eq!(
            traces[0], traces[1],
            "blind observer observations & decisions must be identical when unseen rival mutates"
        );
        assert_eq!(
            traces[0], traces[2],
            "blind observer observations & decisions must be identical across sheltered vs outdoor"
        );
    }

    #[test]
    fn mirrored_seats_and_pickup_priorities_hold_symmetry() {
        let mut cfg =
            ScenarioConfig::standard(42, SimMode::FullCleanup, PickupPriority::Alternating);
        cfg.horizon = 900;

        let ctrl_in = || {
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::SwitchSheltered,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            )
        };
        let ctrl_out = || {
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::SpreadOutdoor,
                    warning_reaction: WarningReaction::SwitchSheltered,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            )
        };

        // Mirrored seats under Alternating priority
        let a = run_match(cfg, ctrl_in(), ctrl_out());
        let b = run_match(cfg, ctrl_out(), ctrl_in());
        assert_eq!(a.black_food, b.red_food);
        assert_eq!(a.red_food, b.black_food);

        // Swapped seats + swapped explicit pickup priority
        let cfg_b_prio = ScenarioConfig {
            priority: PickupPriority::BlackFirst,
            ..cfg
        };
        let cfg_r_prio = ScenarioConfig {
            priority: PickupPriority::RedFirst,
            ..cfg
        };
        let p1 = run_match(cfg_b_prio, ctrl_in(), ctrl_in());
        let p2 = run_match(cfg_r_prio, ctrl_in(), ctrl_in());
        assert_eq!(p1.black_food, p2.red_food);
        assert_eq!(p1.red_food, p2.black_food);
    }

    #[test]
    fn pre_warning_decision_reverses_and_rival_pivot_plus_recovery_work() {
        let cfg = ScenarioConfig::standard(101, SimMode::FullCleanup, PickupPriority::Alternating);

        // 1. Rival turns toward 3 outdoor patches -> Black reads cue before warning & concentrates indoors to win.
        let vs_outdoor = run_match(
            cfg,
            PolicyController::new(
                ControllerKind::AdaptiveReadRival {
                    warning_reaction: WarningReaction::SwitchSheltered,
                    fallback_if_blind: OpeningPlan::SpreadOutdoor,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
            PolicyController::new(
                ControllerKind::ScriptedRival {
                    initial: OpeningPlan::SpreadOutdoor,
                    pivot: RivalPivot::None,
                    warning_reaction: WarningReaction::SwitchSheltered,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
        );
        assert_eq!(
            vs_outdoor.black_initial_choice,
            Some(OpeningPlan::ConcentrateIndoorExposed)
        );
        assert_eq!(vs_outdoor.winner(), Some(Seat::Black));

        // 2. Rival turns across exposed indoor floor -> Black reads cue before warning & spreads outside to win.
        let vs_indoor = run_match(
            cfg,
            PolicyController::new(
                ControllerKind::AdaptiveReadRival {
                    warning_reaction: WarningReaction::SwitchSheltered,
                    fallback_if_blind: OpeningPlan::SpreadOutdoor,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
            PolicyController::new(
                ControllerKind::ScriptedRival {
                    initial: OpeningPlan::ConcentrateIndoorExposed,
                    pivot: RivalPivot::None,
                    warning_reaction: WarningReaction::IgnoreWarning,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
        );
        assert_eq!(
            vs_indoor.black_initial_choice,
            Some(OpeningPlan::SpreadOutdoor)
        );
        assert_eq!(vs_indoor.winner(), Some(Seat::Black));

        // 3. Rival pivots after first delivery (IndoorExposed -> ShelteredDetour)
        let vs_pivot = run_match(
            cfg,
            PolicyController::new(
                ControllerKind::AdaptiveReadRival {
                    warning_reaction: WarningReaction::SwitchSheltered,
                    fallback_if_blind: OpeningPlan::SpreadOutdoor,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
            PolicyController::new(
                ControllerKind::ScriptedRival {
                    initial: OpeningPlan::ConcentrateIndoorExposed,
                    pivot: RivalPivot::AfterFirstDeliveryToSheltered,
                    warning_reaction: WarningReaction::SwitchSheltered,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
        );
        assert_eq!(vs_pivot.winner(), Some(Seat::Black));

        // 4. Losing side recovers without reflex clicks (2.0s command interval) ONLY in response
        // to observed rival indoor traffic:
        // Recovering side starts slow on Concentrating Sheltered while rival grabs early Exposed Indoor lead,
        // then pivots at/after tick 120 ONLY when rival indoor traffic is observed at the doorway/indoor branch.
        // Compare directly against:
        //   (a) no_sighting controls (identical colony + tick >= 120 with no rival indoor sighting -> never switches)
        //   (b) no_switch control (rival indoor traffic is sighted, but controller does not switch -> loses)
        for recovering_seat in Seat::ALL {
            let rec_ctrl = || {
                PolicyController::new(
                    ControllerKind::LosingRecovery {
                        initial: OpeningPlan::ConcentrateIndoorSheltered,
                        min_eval_tick: 120,
                        recovery_plan: OpeningPlan::SpreadOutdoor,
                        warning_reaction: WarningReaction::IgnoreWarning,
                    },
                    CMD_INTERVAL_HUMAN,
                )
            };
            let noswitch_ctrl = || {
                PolicyController::new(
                    ControllerKind::LosingRecovery {
                        initial: OpeningPlan::ConcentrateIndoorSheltered,
                        min_eval_tick: u32::MAX,
                        recovery_plan: OpeningPlan::SpreadOutdoor,
                        warning_reaction: WarningReaction::IgnoreWarning,
                    },
                    CMD_INTERVAL_HUMAN,
                )
            };
            let rival_ctrl = || {
                PolicyController::new(
                    ControllerKind::ScriptedRival {
                        initial: OpeningPlan::ConcentrateIndoorExposed,
                        pivot: RivalPivot::None,
                        warning_reaction: WarningReaction::IgnoreWarning,
                        pivot_on_empty_indoor: true,
                    },
                    CMD_INTERVAL_HUMAN,
                )
            };

            let (recovery, switch_snap) = match recovering_seat {
                Seat::Black => {
                    run_match_with_switch_log(cfg, rec_ctrl(), rival_ctrl(), Seat::Black, 120)
                }
                Seat::Red => {
                    run_match_with_switch_log(cfg, rival_ctrl(), rec_ctrl(), Seat::Red, 120)
                }
            };
            let (switch_tick, rec_at_switch, riv_at_switch) = switch_snap
                .expect("recovery switch must trigger when rival indoor traffic is seen");
            let deficit = riv_at_switch as i32 - rec_at_switch as i32;
            assert!(
                deficit > 0,
                "recovering side {recovering_seat:?} must be in an actual food deficit at switch tick {switch_tick}: rec={rec_at_switch}, riv={riv_at_switch}"
            );

            // no_sighting control A: identical colony with Idle rival (no doorway/indoor cue, tick >= 120) -> must NOT switch.
            let idle_rival = || PolicyController::new(ControllerKind::Idle, CMD_INTERVAL_HUMAN);
            let (no_sighting_idle, no_sighting_idle_switch) = match recovering_seat {
                Seat::Black => {
                    run_match_with_switch_log(cfg, rec_ctrl(), idle_rival(), Seat::Black, 120)
                }
                Seat::Red => {
                    run_match_with_switch_log(cfg, idle_rival(), rec_ctrl(), Seat::Red, 120)
                }
            };
            assert!(
                no_sighting_idle_switch.is_none(),
                "no_sighting (Idle rival) must NOT switch at tick >= 120 ({recovering_seat:?}): {no_sighting_idle_switch:?}"
            );
            assert_eq!(
                no_sighting_idle.winner(),
                Some(recovering_seat),
                "no_sighting control stays on ConcentrateIndoorSheltered vs Idle rival ({recovering_seat:?})"
            );

            // no_sighting control B: identical colony with SpreadOutdoor rival (no indoor rival sighting, tick >= 120) -> must NOT switch.
            let outdoor_rival = || {
                PolicyController::new(
                    ControllerKind::ScriptedRival {
                        initial: OpeningPlan::SpreadOutdoor,
                        pivot: RivalPivot::None,
                        warning_reaction: WarningReaction::IgnoreWarning,
                        pivot_on_empty_indoor: true,
                    },
                    CMD_INTERVAL_HUMAN,
                )
            };
            let (_, no_sighting_out_switch) = match recovering_seat {
                Seat::Black => {
                    run_match_with_switch_log(cfg, rec_ctrl(), outdoor_rival(), Seat::Black, 120)
                }
                Seat::Red => {
                    run_match_with_switch_log(cfg, outdoor_rival(), rec_ctrl(), Seat::Red, 120)
                }
            };
            assert!(
                no_sighting_out_switch.is_none(),
                "no_sighting (SpreadOutdoor rival) must NOT switch at tick >= 120 ({recovering_seat:?}): {no_sighting_out_switch:?}"
            );

            // no_sighting control C: identical world observations from the live rival match, with
            // doorway/indoor rival sightings masked out -> identical colony must NOT switch at tick >= 120.
            {
                let mut world = World::new(
                    cfg,
                    [
                        initial_order_for_controller(rec_ctrl().kind),
                        initial_order_for_controller(rival_ctrl().kind),
                    ],
                );
                if recovering_seat == Seat::Red {
                    world = World::new(
                        cfg,
                        [
                            initial_order_for_controller(rival_ctrl().kind),
                            initial_order_for_controller(rec_ctrl().kind),
                        ],
                    );
                }
                let mut live_rec = rec_ctrl();
                let mut masked_rec = rec_ctrl();
                let mut live_riv = rival_ctrl();
                let mut live_switched = false;
                let mut masked_switched = false;
                for _ in 0..cfg.horizon {
                    let obs_rec = world.observe(recovering_seat);
                    let obs_riv = world.observe(recovering_seat.other());
                    if let Some(order) = live_rec.decide(&obs_rec) {
                        if order.plan == OpeningPlan::SpreadOutdoor {
                            live_switched = true;
                        }
                        world.apply_order(recovering_seat, order);
                    }
                    let mut obs_masked = obs_rec;
                    obs_masked.rival_yard_cue = RedColumnCue::NoneSeen;
                    if let Some(ref mut ind) = obs_masked.indoor {
                        ind.rival_exposed = 0;
                    }
                    if let Some(order) = masked_rec.decide(&obs_masked)
                        && order.plan == OpeningPlan::SpreadOutdoor
                    {
                        masked_switched = true;
                    }
                    if let Some(order) = live_riv.decide(&obs_riv) {
                        world.apply_order(recovering_seat.other(), order);
                    }
                    world.step();
                }
                assert!(
                    live_switched,
                    "live recovery controller must switch when rival indoor traffic is sighted ({recovering_seat:?})"
                );
                assert!(
                    !masked_switched,
                    "masked no_sighting controller must NOT switch even with tick >= 120 ({recovering_seat:?})"
                );
            }

            let no_switch = match recovering_seat {
                Seat::Black => run_match(cfg, noswitch_ctrl(), rival_ctrl()),
                Seat::Red => run_match(cfg, rival_ctrl(), noswitch_ctrl()),
            };
            let (rec_final, riv_final_with_switch) = match recovering_seat {
                Seat::Black => (recovery.black_food, recovery.red_food),
                Seat::Red => (recovery.red_food, recovery.black_food),
            };
            let (nosw_final, riv_final_no_switch) = match recovering_seat {
                Seat::Black => (no_switch.black_food, no_switch.red_food),
                Seat::Red => (no_switch.red_food, no_switch.black_food),
            };
            println!(
                "Recovery test ({recovering_seat:?}, seed={}): switch_tick={switch_tick}, rec={rec_at_switch}, riv={riv_at_switch}, deficit={deficit} | with_switch=({rec_final}, {riv_final_with_switch}) | no_switch=({nosw_final}, {riv_final_no_switch}) | no_sighting_switched=false",
                cfg.seed,
            );
            assert!(
                no_switch.winner() != Some(recovering_seat),
                "no_switch control must not win when staying on failing initial route ({recovering_seat:?}): {no_switch:?}"
            );
            assert_eq!(
                recovery.winner(),
                Some(recovering_seat),
                "losing side ({recovering_seat:?}) recovering via standing orders (2s cmd interval) must win: {recovery:?}"
            );
            assert!(
                rec_final > nosw_final,
                "recovery switch must improve score ({rec_final} > {nosw_final})"
            );
        }
    }

    #[test]
    fn adaptive_latches_first_pre_warning_decision_without_cleanup() {
        // Rival starts SpreadOutdoor then pivots to ConcentrateIndoorExposed after first delivery,
        // in NoCleanup mode (so no attention warning or wipe ever occurs).
        // AdaptiveReadRival must latch its initial pre-warning choice (ConcentrateIndoorExposed)
        // and must NOT re-flip its base plan to SpreadOutdoor when the rival later pivots.
        let cfg = ScenarioConfig::standard(101, SimMode::NoCleanup, PickupPriority::Alternating);
        let mut adaptive = PolicyController::new(
            ControllerKind::AdaptiveReadRival {
                warning_reaction: WarningReaction::ObserveAndRetreat,
                fallback_if_blind: OpeningPlan::SpreadOutdoor,
                pivot_on_empty_indoor: true,
            },
            CMD_INTERVAL_HUMAN,
        );
        let mut rival = PolicyController::new(
            ControllerKind::ScriptedRival {
                initial: OpeningPlan::SpreadOutdoor,
                pivot: RivalPivot::AfterFirstDeliveryToIndoorExposed,
                warning_reaction: WarningReaction::SwitchSheltered,
                pivot_on_empty_indoor: true,
            },
            CMD_INTERVAL_HUMAN,
        );
        let mut world = World::new(
            cfg,
            [
                initial_order_for_controller(adaptive.kind),
                initial_order_for_controller(rival.kind),
            ],
        );

        let mut issued_plans_before_depletion = Vec::new();
        let mut saw_outdoor_cue = false;
        let mut saw_indoor_exposed_cue = false;
        let mut saw_indoor_cue_before_depletion = false;
        for _ in 0..cfg.horizon {
            let obs_b = world.observe(Seat::Black);
            let obs_r = world.observe(Seat::Red);
            let spill_nonempty = world.stock[PatchId::IndoorSpill.idx()] > 0;
            if obs_b.rival_yard_cue == RedColumnCue::OutdoorSpread {
                saw_outdoor_cue = true;
            }
            if obs_b.rival_yard_cue == RedColumnCue::IndoorExposed {
                saw_indoor_exposed_cue = true;
                if spill_nonempty {
                    saw_indoor_cue_before_depletion = true;
                }
            }
            if let Some(order) = adaptive.decide(&obs_b) {
                if spill_nonempty {
                    issued_plans_before_depletion.push((world.tick, order.plan));
                }
                world.apply_order(Seat::Black, order);
            }
            if let Some(order) = rival.decide(&obs_r) {
                world.apply_order(Seat::Red, order);
            }
            world.step();
        }
        assert!(saw_outdoor_cue, "must observe initial OutdoorSpread cue");
        assert!(
            saw_indoor_exposed_cue && saw_indoor_cue_before_depletion,
            "rival must later pivot to IndoorExposed while spill stock is still > 0 in NoCleanup"
        );
        assert_eq!(
            adaptive.latched_base_plan,
            Some(OpeningPlan::ConcentrateIndoorExposed),
            "AdaptiveReadRival must latch its first pre-warning base decision"
        );
        // After WaitAtDoorway -> ConcentrateIndoorExposed, no re-flip to SpreadOutdoor may occur
        // while indoor stock remains > 0 and no cleanup warning occurred.
        assert!(
            !issued_plans_before_depletion
                .iter()
                .any(|&(_, p)| p == OpeningPlan::SpreadOutdoor),
            "AdaptiveReadRival must not re-flip base plan on rival pivot without cleanup/depletion: {issued_plans_before_depletion:?}"
        );
    }

    #[test]
    fn smallest_no_win_counterexample_when_window_too_short() {
        // Issue #34 Section 5 counterexample: if warning-to-wipe window is shorter than
        // slowest loaded return (30 ticks) + 2s command interval (20 ticks), BOTH choices fail:
        // going indoors gets wiped even with standing recall, while staying outside loses to a
        // rival who grabs early indoor loads + contests outdoor.
        let mut broken_cfg =
            ScenarioConfig::standard(101, SimMode::FullCleanup, PickupPriority::Alternating);
        broken_cfg.warning_threshold = 200;
        broken_cfg.wipe_threshold = 320; // gap = 120 -> at 12 ants (20/tick) = 6 ticks (0.6s)!

        let res_indoor_recall = run_match(
            broken_cfg,
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::DivertOutdoor,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
            PolicyController::new(
                ControllerKind::Fixed {
                    opening: OpeningPlan::ConcentrateIndoorExposed,
                    warning_reaction: WarningReaction::IgnoreWarning,
                    pivot_on_empty_indoor: true,
                },
                CMD_INTERVAL_HUMAN,
            ),
        );
        assert!(
            res_indoor_recall.wipe_count >= 1 && res_indoor_recall.wiped_lost > 100,
            "counterexample: short window wipes even a recalling colony ({res_indoor_recall:?})"
        );
    }

    #[test]
    fn ablation_and_rejection_thresholds_report() {
        let cal_seeds: Vec<u64> = (1000..1020).collect();
        let eval_seeds: Vec<u64> = (2000..2040).collect();

        let cal = calibrate_simple_depletion(&cal_seeds, PickupPriority::Alternating);
        assert!(
            (cal.cal_full_mean_indoor - cal.cal_simple_mean_indoor).abs() <= 5.0,
            "calibrated SimpleDepletion realized indoor yield ({:.2}) must match FullCleanup ({:.2}) on cal_seeds",
            cal.cal_simple_mean_indoor,
            cal.cal_full_mean_indoor,
        );

        let full = evaluate_suite(
            SimMode::FullCleanup,
            "FullCleanup",
            &eval_seeds,
            PickupPriority::Alternating,
        );
        let no_cleanup = evaluate_suite(
            SimMode::NoCleanup,
            "NoCleanup",
            &eval_seeds,
            PickupPriority::Alternating,
        );
        let simple_dep = evaluate_suite(
            SimMode::SimpleDepletion {
                calibrated_indoor_stock: cal.calibrated_indoor_stock,
            },
            "SimpleDepletion",
            &eval_seeds,
            PickupPriority::Alternating,
        );

        let total = full.total_runs as f64;
        let matching_with_depletion = full
            .best_openings_per_case
            .iter()
            .zip(simple_dep.best_openings_per_case.iter())
            .filter(|(a, b)| a == b)
            .count();
        let depletion_match_pct = (matching_with_depletion as f64 / total) * 100.0;

        let adapt_pct = (full.adaptive_wins as f64 / total) * 100.0;
        let fixed_in_pct = (full.fixed_indoor_wins as f64 / total) * 100.0;
        let fixed_out_pct = (full.fixed_outdoor_wins as f64 / total) * 100.0;
        let fixed_in_ignore_pct = (full.fixed_indoor_ignore_wins as f64 / total) * 100.0;
        let fixed_dom_pct = fixed_in_pct.max(fixed_out_pct);

        let warn_gap_pct = fixed_in_pct - fixed_in_ignore_pct;
        let warn_contested_retreat_pct = (full.fixed_indoor_recall_contested_wins as f64
            / full.contested_indoor_total as f64)
            * 100.0;
        let warn_contested_ignore_pct = (full.fixed_indoor_ignore_contested_wins as f64
            / full.contested_indoor_total as f64)
            * 100.0;
        let warn_contested_gap_pct = warn_contested_retreat_pct - warn_contested_ignore_pct;

        let cmd_fast_pct = (full.cmd_fast_wins as f64 / full.cmd_total as f64) * 100.0;
        let cmd_human_pct = (full.cmd_human_wins as f64 / full.cmd_total as f64) * 100.0;
        let cmd_drop_pct = cmd_fast_pct - cmd_human_pct;

        println!(
            "=== ISSUE #54 HOUSE DOORWAY ABLATION REPORT (SWAPPED SEATS, MATCHED STANDING RESPONSE) ==="
        );
        println!(
            "Calibration (disjoint seeds 1000..1020): calibrated_indoor_stock = {} | FullCleanup realized indoor mean = {:.2} | SimpleDepletion realized indoor mean = {:.2}",
            cal.calibrated_indoor_stock, cal.cal_full_mean_indoor, cal.cal_simple_mean_indoor
        );
        for m in [&full, &no_cleanup, &simple_dep] {
            println!(
                "{:<16} | runs={:<3} | adapt={:.1}% (margin {:+.1}) | fixed_in={:.1}% (margin {:+.1}) | fixed_out={:.1}% (margin {:+.1}) | fixed_in_ignore={:.1}% (margin {:+.1}) | indoor_mean={:.2} | rev_vs_out={}/{} | rev_vs_in={}/{}",
                m.mode_name,
                m.total_runs,
                m.adaptive_wins as f64 / m.total_runs as f64 * 100.0,
                m.adaptive_margin_sum as f64 / m.total_runs as f64,
                m.fixed_indoor_wins as f64 / m.total_runs as f64 * 100.0,
                m.fixed_indoor_margin_sum as f64 / m.total_runs as f64,
                m.fixed_outdoor_wins as f64 / m.total_runs as f64 * 100.0,
                m.fixed_outdoor_margin_sum as f64 / m.total_runs as f64,
                m.fixed_indoor_ignore_wins as f64 / m.total_runs as f64 * 100.0,
                m.fixed_indoor_ignore_margin_sum as f64 / m.total_runs as f64,
                m.mean_indoor_yield,
                m.best_response_vs_outdoor_is_indoor,
                m.best_response_vs_outdoor_total,
                m.best_response_vs_indoor_is_outdoor,
                m.best_response_vs_indoor_total,
            );
        }
        for i in 0..4 {
            println!(
                "FullCleanup case {i} ({:?}, {:?}, {:?}): adapt={}/{} | fixed_in={}/{} | fixed_out={}/{}",
                RIVAL_CASES[i].0,
                RIVAL_CASES[i].1,
                RIVAL_CASES[i].2,
                full.per_case_adapt_wins[i],
                full.per_case_total[i],
                full.per_case_fixed_in_wins[i],
                full.per_case_total[i],
                full.per_case_fixed_out_wins[i],
                full.per_case_total[i],
            );
        }
        let adapt_mean_margin = full.adaptive_margin_sum as f64 / total;
        let fixed_in_mean_margin = full.fixed_indoor_margin_sum as f64 / total;
        let fixed_out_mean_margin = full.fixed_outdoor_margin_sum as f64 / total;
        let fixed_beats_or_ties_adapt = fixed_in_pct >= adapt_pct
            && fixed_in_mean_margin >= adapt_mean_margin
            || fixed_out_pct >= adapt_pct && fixed_out_mean_margin >= adapt_mean_margin;

        println!(
            "Rejection check 1a (Full vs SimpleDepletion best-opening match): {matching_with_depletion}/{} ({depletion_match_pct:.1}% vs >=90% reject)",
            full.total_runs
        );
        println!(
            "Rejection check 1b (Matched fixed-opening dominance in FullCleanup): max(fixed_in={fixed_in_pct:.1}%, fixed_out={fixed_out_pct:.1}%) = {fixed_dom_pct:.1}% (margin {:+.2}) vs adapt={adapt_pct:.1}% (margin {:+.2}) (>75% or fixed>=adapt reject)",
            fixed_in_mean_margin.max(fixed_out_mean_margin),
            adapt_mean_margin,
        );
        println!(
            "Rejection check 2  (Warning recall vs ignore gap on matched FixedIndoor): overall={warn_gap_pct:.1}% ({fixed_in_pct:.1}% vs {fixed_in_ignore_pct:.1}%), contested_indoor={warn_contested_gap_pct:.1}% ({warn_contested_retreat_pct:.1}% vs {warn_contested_ignore_pct:.1}%, <5% reject)"
        );
        println!(
            "Rejection check 3  (0.5s vs 2.0s command interval): fast={cmd_fast_pct:.1}%, human={cmd_human_pct:.1}% (drop={cmd_drop_pct:.1}%)"
        );

        let reject_depletion = depletion_match_pct >= 90.0;
        let reject_fixed = fixed_dom_pct > 75.0 || fixed_beats_or_ties_adapt;
        let reject_warning = warn_contested_gap_pct < 5.0;
        let reject_apm = cmd_drop_pct > 5.0;
        println!(
            "Gate flags -> reject_depletion={reject_depletion}, reject_fixed={reject_fixed}, reject_warning={reject_warning}, reject_apm={reject_apm}"
        );
        if reject_fixed {
            println!(
                "NEGATIVE RESULT: Under matched standing response, swapped seats, and doorway-only observation, FixedIndoor ({fixed_in_pct:.1}% win, {fixed_in_mean_margin:+.2} mean margin) beats/ties Adaptive ({adapt_pct:.1}% win, {adapt_mean_margin:+.2} mean margin) and best opening reverses in only {}/{} vs indoor rivals -> reject_fixed={reject_fixed}.",
                full.best_response_vs_indoor_is_outdoor, full.best_response_vs_indoor_total
            );
        }

        // Verify pickup-priority consistency across BlackFirst & RedFirst (both seats swapped)
        for (prio_name, prio) in [
            ("BlackFirst", PickupPriority::BlackFirst),
            ("RedFirst", PickupPriority::RedFirst),
        ] {
            let p_full = evaluate_suite(SimMode::FullCleanup, prio_name, &eval_seeds[..10], prio);
            println!(
                "Priority {:<10} | runs={:<3} | adapt={:.1}% | fixed_in={:.1}% | fixed_out={:.1}% | fixed_in_ignore={:.1}%",
                prio_name,
                p_full.total_runs,
                p_full.adaptive_wins as f64 / p_full.total_runs as f64 * 100.0,
                p_full.fixed_indoor_wins as f64 / p_full.total_runs as f64 * 100.0,
                p_full.fixed_outdoor_wins as f64 / p_full.total_runs as f64 * 100.0,
                p_full.fixed_indoor_ignore_wins as f64 / p_full.total_runs as f64 * 100.0,
            );
        }

        assert_eq!(full.total_runs, 320);
        assert!(
            !reject_apm,
            "human-paced 2.0s command interval must not collapse vs 0.5s"
        );
    }
}
