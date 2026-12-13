//! Standalone deterministic neighborhood link vs. migration experiment (#55 / #35).
//!
//! Models a Y-fork from home nest `O` through junction `J` to either an isolated
//! daughter `D` (`O->J = 4s`, `J->D = 5s` vs `12s`) or an empty migrant site `M`
//! (`J->M = 6s`, `O->M = 10s`), plus disconnected and free-pooling controls and
//! a contested last-pickup counterexample with a patch scout and single redirect.

use std::collections::{BTreeMap, BTreeSet};

const OJ_TICKS: u32 = 4;
const JM_TICKS: u32 = 6;
const DAUGHTER_TRIP_TICKS: u32 = 8;
const DAUGHTER_HALF_TRIP: u32 = DAUGHTER_TRIP_TICKS / 2;
const MIGRANT_TRIP_TICKS: u32 = 4;
const MIGRANT_HALF_TRIP: u32 = MIGRANT_TRIP_TICKS / 2;
const BROOD_FOOD_COST: u32 = 4;
const BROOD_MATURE_TICKS: u32 = 12;
const INITIAL_HOME_FOOD: u32 = 7;
const CARRIER_BUDGET: usize = 3;
const DEFAULT_HORIZON: u32 = 60;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Seat {
    Seat0,
    Seat1,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Site {
    Origin,
    Junction,
    Daughter,
    Migrant,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Role {
    Nurse,
    Carrier,
    Gatherer,
    Scout,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum NurseRule {
    /// Strict literal reading of "one nurse per existing nest": only initial
    /// nurses (`O` and `D`) can nurse, and `O` retains its nurse.
    StrictExistingOnly,
    /// `O`'s nurse (or `t=12` hatchling) walks `O->M` (`10s`) only after `O`'s
    /// home brood completes at `t=12`.
    StrictPostHomeWalkToMigrant,
    /// One arriving carrier at `M` switches to Nurse upon arrival (`t=10`),
    /// leaving remaining carriers to gather at `M`.
    PlasticNurseOnMigrantArrival,
    /// Arriving carriers at `M` gather first (`t=10..14`) and one transitions
    /// to Nurse once `M` can start a brood (matches `10 + 4 + 12 = 26s` even for 2 carriers).
    PlasticNurseAfterGather,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ControlMode {
    PhysicalTravel,
    Disconnected,
    FreePooling,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SplitTarget {
    Home,
    Daughter,
    Migrant,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CarrierSplit {
    pub home: usize,
    pub daughter: usize,
    pub migrant: usize,
}

impl CarrierSplit {
    pub fn new(home: usize, daughter: usize, migrant: usize) -> Self {
        assert_eq!(home + daughter + migrant, CARRIER_BUDGET);
        Self {
            home,
            daughter,
            migrant,
        }
    }

    pub fn all_splits() -> Vec<Self> {
        let mut splits = Vec::new();
        for home in 0..=CARRIER_BUDGET {
            for daughter in 0..=(CARRIER_BUDGET - home) {
                let migrant = CARRIER_BUDGET - home - daughter;
                splits.push(Self::new(home, daughter, migrant));
            }
        }
        splits
    }

    fn label(self) -> String {
        format!("(H={}, D={}, M={})", self.home, self.daughter, self.migrant)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TieRule {
    /// Simultaneous claim on the single last shared pickup blocks/contests it:
    /// neither seat gains it on that tick, preserving exact seat symmetry.
    ContestedNoClaim,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SeatConfig {
    pub split: CarrierSplit,
    pub start_delay: u32,
    pub scout_at_migrant: bool,
    pub scout_denies_pickup: bool,
    pub redirect_at_junction: Option<Site>,
    pub allow_migrant_backtrack_to_daughter: bool,
    pub carrier_can_gather_at_daughter: bool,
}

impl SeatConfig {
    pub fn pure(split: CarrierSplit) -> Self {
        Self {
            split,
            start_delay: 0,
            scout_at_migrant: false,
            scout_denies_pickup: false,
            redirect_at_junction: None,
            allow_migrant_backtrack_to_daughter: false,
            carrier_can_gather_at_daughter: false,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ScenarioConfig {
    pub jd_ticks: u32,
    pub daughter_stock: u32,
    pub migrant_stock: u32,
    pub nurse_rule: NurseRule,
    pub control_mode: ControlMode,
    pub tie_rule: TieRule,
    pub horizon: u32,
    pub shared_migrant_patch: bool,
    pub seat0: SeatConfig,
    pub seat1: SeatConfig,
    pub reverse_seat_iteration: bool,
}

impl ScenarioConfig {
    pub fn single_seat(jd_ticks: u32, split: CarrierSplit, nurse_rule: NurseRule) -> Self {
        let seat = SeatConfig::pure(split);
        Self {
            jd_ticks,
            daughter_stock: 100,
            migrant_stock: 100,
            nurse_rule,
            control_mode: ControlMode::PhysicalTravel,
            tie_rule: TieRule::ContestedNoClaim,
            horizon: DEFAULT_HORIZON,
            shared_migrant_patch: false,
            seat0: seat,
            seat1: seat,
            reverse_seat_iteration: false,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum TripPhase {
    Outbound,
    Inbound,
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum WorkerLocation {
    AtNest {
        site: Site,
        nursing_remaining: Option<u32>,
    },
    LocalGather {
        site: Site,
        phase: TripPhase,
        remaining: u32,
        cargo: u32,
    },
    InTransit {
        origin: Site,
        destination: Site,
        final_target: Site,
        remaining: u32,
        cargo: u32,
        scout_returning: bool,
    },
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct Worker {
    id: u32,
    seat: Seat,
    role: Role,
    loc: WorkerLocation,
    depart_tick: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct NestState {
    food: u32,
    brood_started: u32,
    brood_hatched: u32,
}

impl NestState {
    fn new(food: u32) -> Self {
        Self {
            food,
            brood_started: 0,
            brood_hatched: 0,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct SeatState {
    origin: NestState,
    daughter: NestState,
    migrant: NestState,
    daughter_patch: u32,
    private_migrant_patch: u32,
    pooled_food: u32,
    spent_food: u32,
    first_hatch_tick: Option<u32>,
    second_hatch_tick: Option<u32>,
    second_hatch_site: Option<Site>,
    redirect_used: bool,
    scout_signal_tick: Option<u32>,
    order_count: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TraceEvent {
    ScoutSighting {
        tick: u32,
        seat: Seat,
        worker_id: u32,
        site: Site,
        patch_remaining: u32,
    },
    RouteStarted {
        tick: u32,
        seat: Seat,
        worker_id: u32,
        role: Role,
        origin: Site,
        destination: Site,
        final_target: Site,
        cargo: u32,
        timer_ticks: u32,
    },
    RouteArrived {
        tick: u32,
        seat: Seat,
        worker_id: u32,
        role: Role,
        origin: Site,
        site: Site,
        final_target: Site,
        cargo: u32,
    },
    WorkerSpawned {
        tick: u32,
        seat: Seat,
        site: Site,
        worker_id: u32,
    },
    BroodStarted {
        tick: u32,
        seat: Seat,
        site: Site,
        nurse_id: u32,
        hatch_eta_tick: u32,
    },
    BroodHatched {
        tick: u32,
        seat: Seat,
        site: Site,
        new_worker_id: u32,
        hatch_index: u32,
    },
    PickupClaimed {
        tick: u32,
        seat: Seat,
        site: Site,
        worker_id: u32,
        role: Role,
        cargo: u32,
        remaining_patch: u32,
        return_eta_ticks: u32,
    },
    PickupContested {
        tick: u32,
        site: Site,
        patch_remaining: u32,
        contenders: Vec<(Seat, u32)>,
    },
    CargoDeposited {
        tick: u32,
        seat: Seat,
        site: Site,
        worker_id: u32,
        amount: u32,
        nest_food: u32,
    },
    JunctionRedirect {
        tick: u32,
        seat: Seat,
        worker_id: u32,
        from: Site,
        to: Site,
        cargo: u32,
        eta_ticks: u32,
    },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SeatOutcome {
    pub first_hatch_tick: Option<u32>,
    pub second_hatch_tick: Option<u32>,
    pub second_hatch_site: Option<Site>,
    pub order_count: u32,
    pub total_hatched: u32,
    pub origin_food: u32,
    pub daughter_food: u32,
    pub migrant_food: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MatchWinner {
    Seat0,
    Seat1,
    Tie,
    Neither,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SimulationResult {
    pub seat0: SeatOutcome,
    pub seat1: SeatOutcome,
    pub winner: MatchWinner,
    pub trace: Vec<TraceEvent>,
    pub final_digest: u64,
}

struct World {
    config: ScenarioConfig,
    seats: [SeatState; 2],
    shared_migrant_patch: u32,
    workers: Vec<Worker>,
    next_worker_id: u32,
    initial_total_food: u32,
    initial_workers_per_seat: usize,
    trace: Vec<TraceEvent>,
    state_digest: u64,
}

impl World {
    fn new(config: ScenarioConfig) -> Self {
        let mut workers = Vec::new();
        let mut trace = Vec::new();
        let mut next_id = 1u32;

        let mut build_seat =
            |seat: Seat, cfg: &SeatConfig, workers: &mut Vec<Worker>| -> SeatState {
                let mut home_food = INITIAL_HOME_FOOD;
                let mut origin_carriers = Vec::new();

                if cfg.scout_at_migrant {
                    // Count the scout inside the 3-worker mobile budget.
                    let scout_site = if config.control_mode == ControlMode::Disconnected {
                        Site::Origin
                    } else {
                        Site::Migrant
                    };
                    workers.push(Worker {
                        id: next_id,
                        seat,
                        role: Role::Scout,
                        loc: WorkerLocation::AtNest {
                            site: scout_site,
                            nursing_remaining: None,
                        },
                        depart_tick: 0,
                    });
                    next_id += 1;
                }

                // Allocate carriers up to remaining mobile budget (`3 - scout`).
                let mobile_budget = CARRIER_BUDGET - usize::from(cfg.scout_at_migrant);
                let mut to_daughter = cfg.split.daughter;
                let mut to_migrant = cfg.split.migrant;
                // If a scout was budgeted, reduce the non-home or primary target only when
                // explicit split exceeds mobile_budget.
                while to_daughter + to_migrant > mobile_budget {
                    if to_migrant > 0 {
                        to_migrant -= 1;
                    } else if to_daughter > 0 {
                        to_daughter -= 1;
                    }
                }
                let stay_home = mobile_budget - (to_daughter + to_migrant);

                for _ in 0..to_daughter {
                    origin_carriers.push(SplitTarget::Daughter);
                }
                for _ in 0..to_migrant {
                    origin_carriers.push(SplitTarget::Migrant);
                }
                for _ in 0..stay_home {
                    origin_carriers.push(SplitTarget::Home);
                }

                // Origin nurse.
                workers.push(Worker {
                    id: next_id,
                    seat,
                    role: Role::Nurse,
                    loc: WorkerLocation::AtNest {
                        site: Site::Origin,
                        nursing_remaining: None,
                    },
                    depart_tick: 0,
                });
                next_id += 1;

                // Daughter nurse and 8s gatherer.
                workers.push(Worker {
                    id: next_id,
                    seat,
                    role: Role::Nurse,
                    loc: WorkerLocation::AtNest {
                        site: Site::Daughter,
                        nursing_remaining: None,
                    },
                    depart_tick: 0,
                });
                next_id += 1;

                workers.push(Worker {
                    id: next_id,
                    seat,
                    role: Role::Gatherer,
                    loc: WorkerLocation::LocalGather {
                        site: Site::Daughter,
                        phase: TripPhase::Outbound,
                        remaining: DAUGHTER_HALF_TRIP,
                        cargo: 0,
                    },
                    depart_tick: 0,
                });
                next_id += 1;

                // Carriers at origin (each takes 1 food when leaving home if paths exist).
                let mut order_count = 0u32;
                let has_non_home = origin_carriers.iter().any(|t| *t != SplitTarget::Home);
                if has_non_home {
                    order_count += 1;
                }
                for target in origin_carriers {
                    match target {
                        SplitTarget::Home => {
                            workers.push(Worker {
                                id: next_id,
                                seat,
                                role: Role::Carrier,
                                loc: WorkerLocation::AtNest {
                                    site: Site::Origin,
                                    nursing_remaining: None,
                                },
                                depart_tick: 0,
                            });
                        }
                        SplitTarget::Daughter | SplitTarget::Migrant => {
                            let dest_site = match target {
                                SplitTarget::Daughter => Site::Daughter,
                                SplitTarget::Migrant => Site::Migrant,
                                SplitTarget::Home => unreachable!(),
                            };
                            match config.control_mode {
                                ControlMode::Disconnected => {
                                    workers.push(Worker {
                                        id: next_id,
                                        seat,
                                        role: Role::Carrier,
                                        loc: WorkerLocation::AtNest {
                                            site: Site::Origin,
                                            nursing_remaining: None,
                                        },
                                        depart_tick: 0,
                                    });
                                }
                                ControlMode::FreePooling => {
                                    workers.push(Worker {
                                        id: next_id,
                                        seat,
                                        role: Role::Carrier,
                                        loc: WorkerLocation::AtNest {
                                            site: dest_site,
                                            nursing_remaining: None,
                                        },
                                        depart_tick: 0,
                                    });
                                }
                                ControlMode::PhysicalTravel => {
                                    if cfg.start_delay == 0 {
                                        home_food -= 1;
                                        workers.push(Worker {
                                            id: next_id,
                                            seat,
                                            role: Role::Carrier,
                                            loc: WorkerLocation::InTransit {
                                                origin: Site::Origin,
                                                destination: Site::Junction,
                                                final_target: dest_site,
                                                remaining: OJ_TICKS,
                                                cargo: 1,
                                                scout_returning: false,
                                            },
                                            depart_tick: 0,
                                        });
                                        trace.push(TraceEvent::RouteStarted {
                                            tick: 0,
                                            seat,
                                            worker_id: next_id,
                                            role: Role::Carrier,
                                            origin: Site::Origin,
                                            destination: Site::Junction,
                                            final_target: dest_site,
                                            cargo: 1,
                                            timer_ticks: OJ_TICKS,
                                        });
                                    } else {
                                        // Delayed start waits at Origin until start_delay.
                                        workers.push(Worker {
                                            id: next_id,
                                            seat,
                                            role: Role::Carrier,
                                            loc: WorkerLocation::InTransit {
                                                origin: Site::Origin,
                                                destination: Site::Origin,
                                                final_target: dest_site,
                                                remaining: cfg.start_delay,
                                                cargo: 0,
                                                scout_returning: false,
                                            },
                                            depart_tick: cfg.start_delay,
                                        });
                                    }
                                }
                            }
                        }
                    }
                    next_id += 1;
                }

                let pooled_food = if config.control_mode == ControlMode::FreePooling {
                    INITIAL_HOME_FOOD
                } else {
                    0
                };

                SeatState {
                    origin: NestState::new(if config.control_mode == ControlMode::FreePooling {
                        0
                    } else {
                        home_food
                    }),
                    daughter: NestState::new(0),
                    migrant: NestState::new(0),
                    daughter_patch: config.daughter_stock,
                    private_migrant_patch: if config.shared_migrant_patch {
                        0
                    } else {
                        config.migrant_stock
                    },
                    pooled_food,
                    spent_food: 0,
                    first_hatch_tick: None,
                    second_hatch_tick: None,
                    second_hatch_site: None,
                    redirect_used: false,
                    scout_signal_tick: None,
                    order_count,
                }
            };

        let seat0 = build_seat(Seat::Seat0, &config.seat0, &mut workers);
        let seat1 = build_seat(Seat::Seat1, &config.seat1, &mut workers);

        let shared_migrant_patch = if config.shared_migrant_patch {
            config.migrant_stock
        } else {
            0
        };

        let seat_food = |s: &SeatState| -> u32 {
            s.origin.food
                + s.daughter.food
                + s.migrant.food
                + s.pooled_food
                + s.daughter_patch
                + s.private_migrant_patch
        };
        let carrier_food: u32 = workers
            .iter()
            .map(|w| match w.loc {
                WorkerLocation::InTransit { cargo, .. }
                | WorkerLocation::LocalGather { cargo, .. } => cargo,
                WorkerLocation::AtNest { .. } => 0,
            })
            .sum();
        let initial_total_food =
            seat_food(&seat0) + seat_food(&seat1) + shared_migrant_patch + carrier_food;

        // Both seats always start with 1 Origin nurse + 1 Daughter nurse + 1 Daughter gatherer + 3 mobile workers = 6.
        let initial_workers_per_seat = 6;
        assert_eq!(workers.len(), initial_workers_per_seat * 2);

        Self {
            config,
            seats: [seat0, seat1],
            shared_migrant_patch,
            workers,
            next_worker_id: next_id,
            initial_total_food,
            initial_workers_per_seat,
            trace,
            state_digest: 0x9e37_79b9_7f4a_7c15,
        }
    }

    fn seat_idx(seat: Seat) -> usize {
        match seat {
            Seat::Seat0 => 0,
            Seat::Seat1 => 1,
        }
    }

    fn seat_cfg(&self, seat: Seat) -> &SeatConfig {
        match seat {
            Seat::Seat0 => &self.config.seat0,
            Seat::Seat1 => &self.config.seat1,
        }
    }

    fn seat_order(&self) -> [Seat; 2] {
        if self.config.reverse_seat_iteration {
            [Seat::Seat1, Seat::Seat0]
        } else {
            [Seat::Seat0, Seat::Seat1]
        }
    }

    fn nest_mut(seat_state: &mut SeatState, site: Site) -> &mut NestState {
        match site {
            Site::Origin => &mut seat_state.origin,
            Site::Daughter => &mut seat_state.daughter,
            Site::Migrant => &mut seat_state.migrant,
            Site::Junction => unreachable!("junction is not a nest"),
        }
    }

    fn nest_ref(seat_state: &SeatState, site: Site) -> &NestState {
        match site {
            Site::Origin => &seat_state.origin,
            Site::Daughter => &seat_state.daughter,
            Site::Migrant => &seat_state.migrant,
            Site::Junction => unreachable!("junction is not a nest"),
        }
    }

    fn seat_idx_order(&self) -> [usize; 2] {
        if self.config.reverse_seat_iteration {
            [1, 0]
        } else {
            [0, 1]
        }
    }

    fn seat_rank(&self, seat: Seat) -> usize {
        let idx = Self::seat_idx(seat);
        if self.config.reverse_seat_iteration {
            1 - idx
        } else {
            idx
        }
    }

    fn worker_iter_order(&self) -> Vec<usize> {
        let mut order: Vec<usize> = (0..self.workers.len()).collect();
        order.sort_by_key(|&wi| (self.seat_rank(self.workers[wi].seat), self.workers[wi].id));
        order
    }

    fn site_code(site: Site) -> u64 {
        match site {
            Site::Origin => 1,
            Site::Junction => 2,
            Site::Daughter => 3,
            Site::Migrant => 4,
        }
    }

    fn role_code(role: Role) -> u64 {
        match role {
            Role::Nurse => 1,
            Role::Carrier => 2,
            Role::Gatherer => 3,
            Role::Scout => 4,
        }
    }

    fn deposit_food(&mut self, seat: Seat, site: Site, amount: u32) -> u32 {
        let s = &mut self.seats[Self::seat_idx(seat)];
        if self.config.control_mode == ControlMode::FreePooling {
            s.pooled_food += amount;
            s.pooled_food
        } else {
            let nest = Self::nest_mut(s, site);
            nest.food += amount;
            nest.food
        }
    }

    fn try_start_broods(&mut self, tick: u32) {
        let order = self.seat_order();
        for seat in order {
            let idx = Self::seat_idx(seat);
            if self.config.control_mode == ControlMode::FreePooling {
                // Free pooling shares nurses and food across O/D/M for each seat.
                // Start Origin brood first at t=0, then any idle nurse when pool >= 4.
                loop {
                    if self.seats[idx].pooled_food < BROOD_FOOD_COST {
                        break;
                    }
                    let nurse_idx = self.workers.iter().position(|w| {
                        w.seat == seat
                            && w.role == Role::Nurse
                            && matches!(
                                w.loc,
                                WorkerLocation::AtNest {
                                    nursing_remaining: None,
                                    ..
                                }
                            )
                    });
                    let Some(wi) = nurse_idx else {
                        break;
                    };
                    let site = match self.workers[wi].loc {
                        WorkerLocation::AtNest { site, .. } => site,
                        _ => unreachable!(),
                    };
                    self.seats[idx].pooled_food -= BROOD_FOOD_COST;
                    self.seats[idx].spent_food += BROOD_FOOD_COST;
                    Self::nest_mut(&mut self.seats[idx], site).brood_started += 1;
                    let nurse_id = self.workers[wi].id;
                    self.workers[wi].loc = WorkerLocation::AtNest {
                        site,
                        nursing_remaining: Some(BROOD_MATURE_TICKS),
                    };
                    self.trace.push(TraceEvent::BroodStarted {
                        tick,
                        seat,
                        site,
                        nurse_id,
                        hatch_eta_tick: tick + BROOD_MATURE_TICKS,
                    });
                }
                continue;
            }

            // Physical / Disconnected: broods are strictly local to each nest.
            for site in [Site::Origin, Site::Daughter, Site::Migrant] {
                if Self::nest_ref(&self.seats[idx], site).food < BROOD_FOOD_COST {
                    continue;
                }
                // Find an idle nurse at this site; if PlasticNurseAfterGather is active at Migrant,
                // allow one idle Carrier at Migrant to transition to Nurse.
                let nurse_idx = self
                    .workers
                    .iter()
                    .position(|w| {
                        w.seat == seat
                            && w.role == Role::Nurse
                            && matches!(
                                w.loc,
                                WorkerLocation::AtNest {
                                    site: s,
                                    nursing_remaining: None,
                                } if s == site
                            )
                    })
                    .or_else(|| {
                        if site == Site::Migrant
                            && self.config.nurse_rule == NurseRule::PlasticNurseAfterGather
                        {
                            self.workers.iter().position(|w| {
                                w.seat == seat
                                    && w.role == Role::Carrier
                                    && matches!(
                                        w.loc,
                                        WorkerLocation::AtNest {
                                            site: Site::Migrant,
                                            nursing_remaining: None,
                                        }
                                    )
                            })
                        } else {
                            None
                        }
                    });

                let Some(wi) = nurse_idx else {
                    continue;
                };
                self.workers[wi].role = Role::Nurse;
                let nurse_id = self.workers[wi].id;
                Self::nest_mut(&mut self.seats[idx], site).food -= BROOD_FOOD_COST;
                self.seats[idx].spent_food += BROOD_FOOD_COST;
                Self::nest_mut(&mut self.seats[idx], site).brood_started += 1;
                self.workers[wi].loc = WorkerLocation::AtNest {
                    site,
                    nursing_remaining: Some(BROOD_MATURE_TICKS),
                };
                self.trace.push(TraceEvent::BroodStarted {
                    tick,
                    seat,
                    site,
                    nurse_id,
                    hatch_eta_tick: tick + BROOD_MATURE_TICKS,
                });
            }
        }
    }

    fn assign_idle_workers_at_sites(&mut self, tick: u32) {
        let order = self.seat_order();
        for seat in order {
            let idx = Self::seat_idx(seat);
            let cfg = *self.seat_cfg(seat);

            // In FreePooling, idle carriers immediately start 4s trips at Migrant (fastest patch).
            if self.config.control_mode == ControlMode::FreePooling {
                for wi in 0..self.workers.len() {
                    if self.workers[wi].seat == seat
                        && self.workers[wi].role == Role::Carrier
                        && matches!(
                            self.workers[wi].loc,
                            WorkerLocation::AtNest {
                                nursing_remaining: None,
                                ..
                            }
                        )
                    {
                        self.workers[wi].role = Role::Gatherer;
                        self.workers[wi].loc = WorkerLocation::LocalGather {
                            site: Site::Migrant,
                            phase: TripPhase::Outbound,
                            remaining: MIGRANT_HALF_TRIP,
                            cargo: 0,
                        };
                    }
                }
                continue;
            }

            // Scout at Migrant in contested counterexample: signals before junction (`t <= 4`)
            // and optionally denies/claims the 1 last shared pickup at Migrant.
            if cfg.scout_at_migrant
                && self.config.control_mode == ControlMode::PhysicalTravel
                && self.seats[idx].scout_signal_tick.is_none()
            {
                let patch_left = if self.config.shared_migrant_patch {
                    self.shared_migrant_patch
                } else {
                    self.seats[idx].private_migrant_patch
                };
                let scout_idx = self.workers.iter().position(|w| {
                    w.seat == seat
                        && w.role == Role::Scout
                        && matches!(
                            w.loc,
                            WorkerLocation::AtNest {
                                site: Site::Migrant,
                                nursing_remaining: None,
                            }
                        )
                });
                // Scout sees the single contested pickup or rival commitment and reports by t=0.
                if patch_left <= 1 {
                    self.seats[idx].scout_signal_tick = Some(tick);
                    if let Some(wi) = scout_idx {
                        self.trace.push(TraceEvent::ScoutSighting {
                            tick,
                            seat,
                            worker_id: self.workers[wi].id,
                            site: Site::Migrant,
                            patch_remaining: patch_left,
                        });
                    }
                }
                if cfg.scout_denies_pickup
                    && let Some(wi) = scout_idx
                {
                    self.workers[wi].loc = WorkerLocation::LocalGather {
                        site: Site::Migrant,
                        phase: TripPhase::Outbound,
                        remaining: MIGRANT_HALF_TRIP,
                        cargo: 0,
                    };
                }
            }

            // Handle PlasticNurseOnMigrantArrival: first arriving carrier at Migrant becomes Nurse.
            if self.config.nurse_rule == NurseRule::PlasticNurseOnMigrantArrival {
                let has_migrant_nurse = self.workers.iter().any(|w| {
                    w.seat == seat
                        && w.role == Role::Nurse
                        && matches!(
                            w.loc,
                            WorkerLocation::AtNest {
                                site: Site::Migrant,
                                ..
                            }
                        )
                });
                if !has_migrant_nurse
                    && let Some(wi) = self.workers.iter().position(|w| {
                        w.seat == seat
                            && w.role == Role::Carrier
                            && matches!(
                                w.loc,
                                WorkerLocation::AtNest {
                                    site: Site::Migrant,
                                    nursing_remaining: None,
                                }
                            )
                    })
                {
                    self.workers[wi].role = Role::Nurse;
                }
            }

            // Idle carriers at Migrant forage on Migrant's 4s patch if pickups remain.
            let m_patch = if self.config.shared_migrant_patch {
                self.shared_migrant_patch
            } else {
                self.seats[idx].private_migrant_patch
            };
            for wi in 0..self.workers.len() {
                if self.workers[wi].seat != seat || self.workers[wi].role != Role::Carrier {
                    continue;
                }
                match self.workers[wi].loc {
                    WorkerLocation::AtNest {
                        site: Site::Migrant,
                        nursing_remaining: None,
                    } => {
                        if m_patch > 0 {
                            self.workers[wi].loc = WorkerLocation::LocalGather {
                                site: Site::Migrant,
                                phase: TripPhase::Outbound,
                                remaining: MIGRANT_HALF_TRIP,
                                cargo: 0,
                            };
                        } else if cfg.allow_migrant_backtrack_to_daughter
                            && self.config.control_mode == ControlMode::PhysicalTravel
                        {
                            // Carry local store (up to 1) from Migrant back via J to Daughter.
                            let take = if self.seats[idx].migrant.food > 0 {
                                self.seats[idx].migrant.food -= 1;
                                1
                            } else {
                                0
                            };
                            self.workers[wi].loc = WorkerLocation::InTransit {
                                origin: Site::Migrant,
                                destination: Site::Junction,
                                final_target: Site::Daughter,
                                remaining: JM_TICKS,
                                cargo: take,
                                scout_returning: false,
                            };
                            self.trace.push(TraceEvent::RouteStarted {
                                tick,
                                seat,
                                worker_id: self.workers[wi].id,
                                role: self.workers[wi].role,
                                origin: Site::Migrant,
                                destination: Site::Junction,
                                final_target: Site::Daughter,
                                cargo: take,
                                timer_ticks: JM_TICKS,
                            });
                        }
                    }
                    WorkerLocation::AtNest {
                        site: Site::Daughter,
                        nursing_remaining: None,
                    } if cfg.carrier_can_gather_at_daughter
                        && self.seats[idx].daughter_patch > 0 =>
                    {
                        self.workers[wi].loc = WorkerLocation::LocalGather {
                            site: Site::Daughter,
                            phase: TripPhase::Outbound,
                            remaining: DAUGHTER_HALF_TRIP,
                            cargo: 0,
                        };
                    }
                    _ => {}
                }
            }
        }
    }

    fn step_tick(&mut self, tick: u32) {
        let worker_order = self.worker_iter_order();
        let seat_idx_order = self.seat_idx_order();

        // 1. Advance corridor transit and handle junction routing + single redirect.
        let mut transit_deposits: Vec<(Seat, Site, u32, u32)> = Vec::new();
        for &wi in &worker_order {
            let (origin, dest, final_target, rem, cargo, scout_returning) =
                match &self.workers[wi].loc {
                    WorkerLocation::InTransit {
                        origin,
                        destination,
                        final_target,
                        remaining,
                        cargo,
                        scout_returning,
                    } => (
                        *origin,
                        *destination,
                        *final_target,
                        *remaining,
                        *cargo,
                        *scout_returning,
                    ),
                    _ => continue,
                };

            if rem > 1 {
                self.workers[wi].loc = WorkerLocation::InTransit {
                    origin,
                    destination: dest,
                    final_target,
                    remaining: rem - 1,
                    cargo,
                    scout_returning,
                };
                continue;
            }

            let seat = self.workers[wi].seat;
            let idx = Self::seat_idx(seat);
            let cfg = *self.seat_cfg(seat);
            let worker_id = self.workers[wi].id;
            let role = self.workers[wi].role;

            // Delayed start finishes waiting at Origin and enters O->J with 1 food.
            if origin == Site::Origin && dest == Site::Origin {
                let take = if self.seats[idx].origin.food > 0 {
                    self.seats[idx].origin.food -= 1;
                    1
                } else {
                    0
                };
                self.workers[wi].loc = WorkerLocation::InTransit {
                    origin: Site::Origin,
                    destination: Site::Junction,
                    final_target,
                    remaining: OJ_TICKS,
                    cargo: take,
                    scout_returning: false,
                };
                self.trace.push(TraceEvent::RouteStarted {
                    tick,
                    seat,
                    worker_id,
                    role,
                    origin: Site::Origin,
                    destination: Site::Junction,
                    final_target,
                    cargo: take,
                    timer_ticks: OJ_TICKS,
                });
                continue;
            }

            if dest == Site::Junction {
                self.trace.push(TraceEvent::RouteArrived {
                    tick,
                    seat,
                    worker_id,
                    role,
                    origin,
                    site: Site::Junction,
                    final_target,
                    cargo,
                });
                let mut chosen = final_target;
                let redirected = !scout_returning
                    && origin == Site::Origin
                    && self.seats[idx].scout_signal_tick.is_some()
                    && matches!(cfg.redirect_at_junction, Some(redir) if chosen != redir);
                if redirected && let Some(redir) = cfg.redirect_at_junction {
                    chosen = redir;
                    if !self.seats[idx].redirect_used {
                        self.seats[idx].redirect_used = true;
                        self.seats[idx].order_count += 1;
                    }
                }

                let next_ticks = match chosen {
                    Site::Daughter => self.config.jd_ticks,
                    Site::Migrant => JM_TICKS,
                    _ => unreachable!(),
                };
                if redirected {
                    self.trace.push(TraceEvent::JunctionRedirect {
                        tick,
                        seat,
                        worker_id,
                        from: final_target,
                        to: chosen,
                        cargo,
                        eta_ticks: next_ticks,
                    });
                }
                self.workers[wi].loc = WorkerLocation::InTransit {
                    origin: Site::Junction,
                    destination: chosen,
                    final_target: chosen,
                    remaining: next_ticks,
                    cargo,
                    scout_returning,
                };
                self.trace.push(TraceEvent::RouteStarted {
                    tick,
                    seat,
                    worker_id,
                    role,
                    origin: Site::Junction,
                    destination: chosen,
                    final_target: chosen,
                    cargo,
                    timer_ticks: next_ticks,
                });
            } else {
                // Arrived at Daughter or Migrant.
                self.trace.push(TraceEvent::RouteArrived {
                    tick,
                    seat,
                    worker_id,
                    role,
                    origin,
                    site: dest,
                    final_target,
                    cargo,
                });
                if cargo > 0 {
                    transit_deposits.push((seat, dest, worker_id, cargo));
                }
                self.workers[wi].loc = WorkerLocation::AtNest {
                    site: dest,
                    nursing_remaining: None,
                };
            }
        }

        for (seat, site, worker_id, amount) in transit_deposits {
            let nest_food = self.deposit_food(seat, site, amount);
            self.trace.push(TraceEvent::CargoDeposited {
                tick,
                seat,
                site,
                worker_id,
                amount,
                nest_food,
            });
        }

        // 2. Advance local gatherers and collect simultaneous pickup requests symmetrically.
        let mut daughter_pickups: [Vec<usize>; 2] = [Vec::new(), Vec::new()];
        let mut private_migrant_pickups: [Vec<usize>; 2] = [Vec::new(), Vec::new()];
        let mut shared_migrant_pickups: Vec<usize> = Vec::new();
        let mut deposits: Vec<(Seat, Site, u32, u32)> = Vec::new();

        for &wi in &worker_order {
            let (site, phase, rem, cargo) = match &self.workers[wi].loc {
                WorkerLocation::LocalGather {
                    site,
                    phase,
                    remaining,
                    cargo,
                } => (*site, phase.clone(), *remaining, *cargo),
                _ => continue,
            };
            if rem > 1 {
                self.workers[wi].loc = WorkerLocation::LocalGather {
                    site,
                    phase,
                    remaining: rem - 1,
                    cargo,
                };
                continue;
            }
            let seat = self.workers[wi].seat;
            let idx = Self::seat_idx(seat);
            let worker_id = self.workers[wi].id;
            match phase {
                TripPhase::Outbound => match site {
                    Site::Daughter => daughter_pickups[idx].push(wi),
                    Site::Migrant => {
                        if self.config.shared_migrant_patch {
                            shared_migrant_pickups.push(wi);
                        } else {
                            private_migrant_pickups[idx].push(wi);
                        }
                    }
                    _ => unreachable!(),
                },
                TripPhase::Inbound => {
                    if site == Site::Daughter {
                        if cargo > 0 {
                            deposits.push((seat, site, worker_id, cargo));
                        }
                        // Daughter gatherer stays on its standing 8s physical loop.
                        self.workers[wi].loc = WorkerLocation::LocalGather {
                            site: Site::Daughter,
                            phase: TripPhase::Outbound,
                            remaining: DAUGHTER_HALF_TRIP,
                            cargo: 0,
                        };
                    } else if self.workers[wi].role == Role::Scout {
                        // Scout claimed/denied the last pickup and carries it back M->J->D.
                        self.workers[wi].loc = WorkerLocation::InTransit {
                            origin: Site::Migrant,
                            destination: Site::Junction,
                            final_target: Site::Daughter,
                            remaining: JM_TICKS,
                            cargo,
                            scout_returning: true,
                        };
                        self.trace.push(TraceEvent::RouteStarted {
                            tick,
                            seat,
                            worker_id,
                            role: Role::Scout,
                            origin: Site::Migrant,
                            destination: Site::Junction,
                            final_target: Site::Daughter,
                            cargo,
                            timer_ticks: JM_TICKS,
                        });
                    } else {
                        if cargo > 0 {
                            deposits.push((seat, site, worker_id, cargo));
                        }
                        self.workers[wi].loc = WorkerLocation::AtNest {
                            site: Site::Migrant,
                            nursing_remaining: None,
                        };
                    }
                }
            }
        }

        // Resolve pickups in seat_idx_order before depositing or transitioning.
        for idx in seat_idx_order {
            let seat = if idx == 0 { Seat::Seat0 } else { Seat::Seat1 };
            daughter_pickups[idx].sort_by_key(|&wi| self.workers[wi].id);
            for wi in daughter_pickups[idx].drain(..) {
                let take = if self.seats[idx].daughter_patch > 0 {
                    self.seats[idx].daughter_patch -= 1;
                    self.trace.push(TraceEvent::PickupClaimed {
                        tick,
                        seat,
                        site: Site::Daughter,
                        worker_id: self.workers[wi].id,
                        role: self.workers[wi].role,
                        cargo: 1,
                        remaining_patch: self.seats[idx].daughter_patch,
                        return_eta_ticks: DAUGHTER_HALF_TRIP,
                    });
                    1
                } else {
                    0
                };
                self.workers[wi].loc = WorkerLocation::LocalGather {
                    site: Site::Daughter,
                    phase: TripPhase::Inbound,
                    remaining: DAUGHTER_HALF_TRIP,
                    cargo: take,
                };
            }

            private_migrant_pickups[idx].sort_by_key(|&wi| self.workers[wi].id);
            for wi in private_migrant_pickups[idx].drain(..) {
                let take = if self.seats[idx].private_migrant_patch > 0 {
                    self.seats[idx].private_migrant_patch -= 1;
                    self.trace.push(TraceEvent::PickupClaimed {
                        tick,
                        seat,
                        site: Site::Migrant,
                        worker_id: self.workers[wi].id,
                        role: self.workers[wi].role,
                        cargo: 1,
                        remaining_patch: self.seats[idx].private_migrant_patch,
                        return_eta_ticks: MIGRANT_HALF_TRIP,
                    });
                    1
                } else {
                    0
                };
                self.workers[wi].loc = WorkerLocation::LocalGather {
                    site: Site::Migrant,
                    phase: TripPhase::Inbound,
                    remaining: MIGRANT_HALF_TRIP,
                    cargo: take,
                };
            }
        }

        // Resolve shared Migrant patch pickups with strict cross-seat tie symmetry,
        // varying iteration order under `reverse_seat_iteration`.
        if !shared_migrant_pickups.is_empty() {
            shared_migrant_pickups
                .sort_by_key(|&wi| (self.seat_rank(self.workers[wi].seat), self.workers[wi].id));
            let seats_requesting: BTreeSet<Seat> = shared_migrant_pickups
                .iter()
                .map(|&wi| self.workers[wi].seat)
                .collect();
            if seats_requesting.len() > 1
                && shared_migrant_pickups.len() > self.shared_migrant_patch as usize
                && self.config.tie_rule == TieRule::ContestedNoClaim
            {
                let mut contenders: Vec<(Seat, u32)> = shared_migrant_pickups
                    .iter()
                    .map(|&wi| (self.workers[wi].seat, self.workers[wi].id))
                    .collect();
                contenders.sort();
                self.trace.push(TraceEvent::PickupContested {
                    tick,
                    site: Site::Migrant,
                    patch_remaining: self.shared_migrant_patch,
                    contenders,
                });
                for wi in shared_migrant_pickups {
                    self.workers[wi].loc = WorkerLocation::LocalGather {
                        site: Site::Migrant,
                        phase: TripPhase::Inbound,
                        remaining: MIGRANT_HALF_TRIP,
                        cargo: 0,
                    };
                }
            } else {
                for wi in shared_migrant_pickups {
                    let take = if self.shared_migrant_patch > 0 {
                        self.shared_migrant_patch -= 1;
                        self.trace.push(TraceEvent::PickupClaimed {
                            tick,
                            seat: self.workers[wi].seat,
                            site: Site::Migrant,
                            worker_id: self.workers[wi].id,
                            role: self.workers[wi].role,
                            cargo: 1,
                            remaining_patch: self.shared_migrant_patch,
                            return_eta_ticks: MIGRANT_HALF_TRIP,
                        });
                        1
                    } else {
                        0
                    };
                    self.workers[wi].loc = WorkerLocation::LocalGather {
                        site: Site::Migrant,
                        phase: TripPhase::Inbound,
                        remaining: MIGRANT_HALF_TRIP,
                        cargo: take,
                    };
                }
            }
        }

        for (seat, site, worker_id, amount) in deposits {
            let nest_food = self.deposit_food(seat, site, amount);
            self.trace.push(TraceEvent::CargoDeposited {
                tick,
                seat,
                site,
                worker_id,
                amount,
                nest_food,
            });
        }

        // 3. Advance active broods and hatch completions in canonical worker ID order.
        let mut new_hatchlings: Vec<(Seat, Site, u32)> = Vec::new();
        for wi in 0..self.workers.len() {
            if let WorkerLocation::AtNest {
                site,
                nursing_remaining: Some(rem),
            } = self.workers[wi].loc
            {
                if rem <= 1 {
                    self.workers[wi].loc = WorkerLocation::AtNest {
                        site,
                        nursing_remaining: None,
                    };
                    let seat = self.workers[wi].seat;
                    let idx = Self::seat_idx(seat);
                    Self::nest_mut(&mut self.seats[idx], site).brood_hatched += 1;
                    let total_hatched = self.seats[idx].origin.brood_hatched
                        + self.seats[idx].daughter.brood_hatched
                        + self.seats[idx].migrant.brood_hatched;
                    if total_hatched == 1 && self.seats[idx].first_hatch_tick.is_none() {
                        self.seats[idx].first_hatch_tick = Some(tick);
                    } else if total_hatched == 2 && self.seats[idx].second_hatch_tick.is_none() {
                        self.seats[idx].second_hatch_tick = Some(tick);
                        self.seats[idx].second_hatch_site = Some(site);
                    }
                    let new_id = self.next_worker_id;
                    self.next_worker_id += 1;
                    new_hatchlings.push((seat, site, new_id));
                    self.trace.push(TraceEvent::BroodHatched {
                        tick,
                        seat,
                        site,
                        new_worker_id: new_id,
                        hatch_index: total_hatched,
                    });
                } else {
                    self.workers[wi].loc = WorkerLocation::AtNest {
                        site,
                        nursing_remaining: Some(rem - 1),
                    };
                }
            }
        }

        for (seat, site, new_id) in new_hatchlings {
            let walking_nurse = site == Site::Origin
                && self.config.nurse_rule == NurseRule::StrictPostHomeWalkToMigrant
                && self.config.control_mode == ControlMode::PhysicalTravel;
            let role = if walking_nurse {
                Role::Nurse
            } else {
                Role::Carrier
            };
            let loc = if walking_nurse {
                WorkerLocation::InTransit {
                    origin: Site::Origin,
                    destination: Site::Junction,
                    final_target: Site::Migrant,
                    remaining: OJ_TICKS,
                    cargo: 0,
                    scout_returning: false,
                }
            } else {
                WorkerLocation::AtNest {
                    site,
                    nursing_remaining: None,
                }
            };
            self.workers.push(Worker {
                id: new_id,
                seat,
                role,
                loc,
                depart_tick: tick,
            });
            self.trace.push(TraceEvent::WorkerSpawned {
                tick,
                seat,
                site,
                worker_id: new_id,
            });
            if walking_nurse {
                self.trace.push(TraceEvent::RouteStarted {
                    tick,
                    seat,
                    worker_id: new_id,
                    role: Role::Nurse,
                    origin: Site::Origin,
                    destination: Site::Junction,
                    final_target: Site::Migrant,
                    cargo: 0,
                    timer_ticks: OJ_TICKS,
                });
            }
        }

        // 4. Start local broods before dispatching surplus idle carriers to gather.
        self.try_start_broods(tick);
        self.assign_idle_workers_at_sites(tick);
        self.verify_conservation(tick);
        self.mix_digest(tick);
    }

    fn verify_conservation(&self, tick: u32) {
        let mut seen_ids = BTreeSet::new();
        let mut counts = [0usize; 2];
        let mut worker_cargo = 0u32;

        for w in &self.workers {
            assert!(
                seen_ids.insert(w.id),
                "tick {tick}: duplicate worker id {}",
                w.id
            );
            counts[Self::seat_idx(w.seat)] += 1;
            match w.loc {
                WorkerLocation::InTransit { cargo, .. }
                | WorkerLocation::LocalGather { cargo, .. } => {
                    assert!(cargo <= 1, "tick {tick}: invalid cargo {cargo}");
                    worker_cargo += cargo;
                }
                WorkerLocation::AtNest { .. } => {}
            }
        }

        for (idx, seat_state) in self.seats.iter().enumerate() {
            let hatched = seat_state.origin.brood_hatched
                + seat_state.daughter.brood_hatched
                + seat_state.migrant.brood_hatched;
            assert_eq!(
                counts[idx],
                self.initial_workers_per_seat + hatched as usize,
                "tick {tick}: worker conservation failed for seat {idx}"
            );
        }

        let total_food: u32 = self
            .seats
            .iter()
            .map(|s| {
                s.origin.food
                    + s.daughter.food
                    + s.migrant.food
                    + s.pooled_food
                    + s.spent_food
                    + s.daughter_patch
                    + s.private_migrant_patch
            })
            .sum::<u32>()
            + self.shared_migrant_patch
            + worker_cargo;

        assert_eq!(
            total_food, self.initial_total_food,
            "tick {tick}: food conservation failed ({total_food} != {})",
            self.initial_total_food
        );
    }

    fn mix_digest(&mut self, tick: u32) {
        let mut h = self.state_digest ^ (tick as u64).wrapping_mul(0x517c_c1b7_2722_0a95);
        let mut mix = |v: u64| {
            h = h.rotate_left(7) ^ v.wrapping_mul(0x9e37_79b9_7f4a_7c15);
        };

        for s in &self.seats {
            for v in [
                s.origin.food,
                s.origin.brood_started,
                s.origin.brood_hatched,
                s.daughter.food,
                s.daughter.brood_started,
                s.daughter.brood_hatched,
                s.migrant.food,
                s.migrant.brood_started,
                s.migrant.brood_hatched,
                s.pooled_food,
                s.spent_food,
                s.daughter_patch,
                s.private_migrant_patch,
                s.scout_signal_tick.unwrap_or(u32::MAX),
                u32::from(s.redirect_used),
                s.order_count,
            ] {
                mix(v as u64);
            }
        }
        mix(self.shared_migrant_patch as u64);

        let mut canonical_workers: Vec<usize> = (0..self.workers.len()).collect();
        canonical_workers.sort_by_key(|&wi| (self.workers[wi].seat, self.workers[wi].id));
        for wi in canonical_workers {
            let w = &self.workers[wi];
            mix(w.id as u64);
            mix(Self::seat_idx(w.seat) as u64);
            mix(Self::role_code(w.role));
            mix(w.depart_tick as u64);
            match &w.loc {
                WorkerLocation::AtNest {
                    site,
                    nursing_remaining,
                } => {
                    mix(1);
                    mix(Self::site_code(*site));
                    mix(nursing_remaining.unwrap_or(u32::MAX) as u64);
                }
                WorkerLocation::LocalGather {
                    site,
                    phase,
                    remaining,
                    cargo,
                } => {
                    mix(2);
                    mix(Self::site_code(*site));
                    mix(match phase {
                        TripPhase::Outbound => 1,
                        TripPhase::Inbound => 2,
                    });
                    mix(*remaining as u64);
                    mix(*cargo as u64);
                }
                WorkerLocation::InTransit {
                    origin,
                    destination,
                    final_target,
                    remaining,
                    cargo,
                    scout_returning,
                } => {
                    mix(3);
                    mix(Self::site_code(*origin));
                    mix(Self::site_code(*destination));
                    mix(Self::site_code(*final_target));
                    mix(*remaining as u64);
                    mix(*cargo as u64);
                    mix(u64::from(*scout_returning));
                }
            }
        }
        self.state_digest = h;
    }

    fn seat_outcome(&self, idx: usize) -> SeatOutcome {
        let s = &self.seats[idx];
        SeatOutcome {
            first_hatch_tick: s.first_hatch_tick,
            second_hatch_tick: s.second_hatch_tick,
            second_hatch_site: s.second_hatch_site,
            order_count: s.order_count,
            total_hatched: s.origin.brood_hatched
                + s.daughter.brood_hatched
                + s.migrant.brood_hatched,
            origin_food: s.origin.food,
            daughter_food: s.daughter.food,
            migrant_food: s.migrant.food,
        }
    }

    fn run(mut self) -> SimulationResult {
        // Tick 0 setup: start Origin brood (4 food + Origin nurse) and assign any idle roles.
        self.assign_idle_workers_at_sites(0);
        self.try_start_broods(0);
        self.verify_conservation(0);
        self.mix_digest(0);

        for tick in 1..=self.config.horizon {
            self.step_tick(tick);
        }

        let seat0 = self.seat_outcome(0);
        let seat1 = self.seat_outcome(1);
        let winner = match (seat0.second_hatch_tick, seat1.second_hatch_tick) {
            (Some(a), Some(b)) if a < b => MatchWinner::Seat0,
            (Some(a), Some(b)) if b < a => MatchWinner::Seat1,
            (Some(_), Some(_)) => MatchWinner::Tie,
            (Some(_), None) => MatchWinner::Seat0,
            (None, Some(_)) => MatchWinner::Seat1,
            (None, None) => MatchWinner::Neither,
        };

        SimulationResult {
            seat0,
            seat1,
            winner,
            trace: self.trace,
            final_digest: self.state_digest,
        }
    }
}

pub fn simulate(config: ScenarioConfig) -> SimulationResult {
    World::new(config).run()
}

pub fn replay_matches(config: ScenarioConfig) -> bool {
    let first = simulate(config.clone());
    let second = simulate(config);
    first == second
}

#[cfg(not(test))]
fn main() {
    println!("Run with `rustc --edition=2024 --test -D warnings prototypes/neighborhood/link.rs`");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fmt_hatch(o: &SeatOutcome) -> String {
        match (o.second_hatch_tick, o.second_hatch_site) {
            (Some(t), Some(site)) => format!("{t}s @ {site:?}"),
            _ => "None".to_string(),
        }
    }

    fn fmt_trace_event(ev: &TraceEvent) -> String {
        match ev {
            TraceEvent::ScoutSighting {
                tick,
                seat,
                worker_id,
                site,
                patch_remaining,
            } => {
                format!("t={tick:02} {seat:?} w{worker_id} SIGHT {site:?} patch={patch_remaining}")
            }
            TraceEvent::RouteStarted {
                tick,
                seat,
                worker_id,
                role,
                origin,
                destination,
                final_target,
                cargo,
                timer_ticks,
            } => format!(
                "t={tick:02} {seat:?} w{worker_id}({role:?}) ROUTE {origin:?}->{destination:?} (final={final_target:?}) cargo={cargo} timer={timer_ticks}"
            ),
            TraceEvent::RouteArrived {
                tick,
                seat,
                worker_id,
                role,
                origin,
                site,
                final_target,
                cargo,
            } => format!(
                "t={tick:02} {seat:?} w{worker_id}({role:?}) ARRIVE {origin:?}->{site:?} (final={final_target:?}) cargo={cargo}"
            ),
            TraceEvent::JunctionRedirect {
                tick,
                seat,
                worker_id,
                from,
                to,
                cargo,
                eta_ticks,
            } => format!(
                "t={tick:02} {seat:?} w{worker_id} REDIRECT {from:?}->{to:?} cargo={cargo} eta={eta_ticks}"
            ),
            TraceEvent::PickupClaimed {
                tick,
                seat,
                site,
                worker_id,
                role,
                cargo,
                remaining_patch,
                return_eta_ticks,
            } => format!(
                "t={tick:02} {seat:?} w{worker_id}({role:?}) CLAIM {site:?} cargo={cargo} patch_left={remaining_patch} ret_eta={return_eta_ticks}"
            ),
            TraceEvent::PickupContested {
                tick,
                site,
                patch_remaining,
                contenders,
            } => format!(
                "t={tick:02} CONTEST {site:?} patch={patch_remaining} contenders={contenders:?}"
            ),
            TraceEvent::CargoDeposited {
                tick,
                seat,
                site,
                worker_id,
                amount,
                nest_food,
            } => format!(
                "t={tick:02} {seat:?} w{worker_id} UNLOAD {site:?} +{amount} food={nest_food}"
            ),
            TraceEvent::BroodStarted {
                tick,
                seat,
                site,
                nurse_id,
                hatch_eta_tick,
            } => format!(
                "t={tick:02} {seat:?} w{nurse_id} BROOD_START {site:?} hatch_eta={hatch_eta_tick}"
            ),
            TraceEvent::BroodHatched {
                tick,
                seat,
                site,
                new_worker_id,
                hatch_index,
            } => format!("t={tick:02} {seat:?} HATCH#{hatch_index} {site:?} new=w{new_worker_id}"),
            TraceEvent::WorkerSpawned {
                tick,
                seat,
                site,
                worker_id,
            } => format!("t={tick:02} {seat:?} SPAWN {site:?} w{worker_id}"),
        }
    }

    fn contested_baseline(jd_ticks: u32) -> ScenarioConfig {
        ScenarioConfig {
            jd_ticks,
            daughter_stock: 100,
            migrant_stock: 1,
            nurse_rule: NurseRule::PlasticNurseAfterGather,
            control_mode: ControlMode::PhysicalTravel,
            tie_rule: TieRule::ContestedNoClaim,
            horizon: DEFAULT_HORIZON,
            shared_migrant_patch: true,
            seat0: SeatConfig {
                allow_migrant_backtrack_to_daughter: true,
                ..SeatConfig::pure(CarrierSplit::new(0, 0, 3))
            },
            seat1: SeatConfig {
                start_delay: 1,
                allow_migrant_backtrack_to_daughter: true,
                ..SeatConfig::pure(CarrierSplit::new(0, 0, 3))
            },
            reverse_seat_iteration: false,
        }
    }

    #[test]
    fn deterministic_replay_and_controls() {
        // Disconnected maps control -> 44s via Daughter.
        let mut disc = ScenarioConfig::single_seat(
            5,
            CarrierSplit::new(0, 3, 0),
            NurseRule::PlasticNurseAfterGather,
        );
        disc.control_mode = ControlMode::Disconnected;
        let r_disc = simulate(disc.clone());
        assert_eq!(r_disc.seat0.first_hatch_tick, Some(12));
        assert_eq!(r_disc.seat0.second_hatch_tick, Some(44));
        assert_eq!(r_disc.seat0.second_hatch_site, Some(Site::Daughter));
        assert!(replay_matches(disc));

        // Free pooling control -> 16s via Migrant 4s trip + Daughter nurse.
        let mut pool = ScenarioConfig::single_seat(
            5,
            CarrierSplit::new(0, 3, 0),
            NurseRule::PlasticNurseAfterGather,
        );
        pool.control_mode = ControlMode::FreePooling;
        let r_pool = simulate(pool.clone());
        assert_eq!(r_pool.seat0.first_hatch_tick, Some(12));
        assert_eq!(r_pool.seat0.second_hatch_tick, Some(16));
        assert!(replay_matches(pool));

        // Verify removing travel eliminates the J->D = 5s vs 12s distance sensitivity.
        let mut pool_12 = ScenarioConfig::single_seat(
            12,
            CarrierSplit::new(0, 3, 0),
            NurseRule::PlasticNurseAfterGather,
        );
        pool_12.control_mode = ControlMode::FreePooling;
        assert_eq!(
            simulate(pool_12).seat0.second_hatch_tick,
            r_pool.seat0.second_hatch_tick
        );
    }

    #[test]
    fn measure_all_splits_and_nurse_discrepancy() {
        println!("\n=== ALL SPLITS: PlasticNurseAfterGather (matches 21 vs 26 and 28 vs 26) ===");
        let mut summary: BTreeMap<String, (Option<u32>, Option<u32>)> = BTreeMap::new();
        for split in CarrierSplit::all_splits() {
            let r5 = simulate(ScenarioConfig::single_seat(
                5,
                split,
                NurseRule::PlasticNurseAfterGather,
            ));
            let r12 = simulate(ScenarioConfig::single_seat(
                12,
                split,
                NurseRule::PlasticNurseAfterGather,
            ));
            assert!(r5.seat0.order_count <= 1);
            assert!(r12.seat0.order_count <= 1);
            assert_eq!(r5.seat0.first_hatch_tick, Some(12));
            assert_eq!(r12.seat0.first_hatch_tick, Some(12));
            println!(
                "  {:<18} | J->D=5s: {:<16} | J->D=12s: {:<16}",
                split.label(),
                fmt_hatch(&r5.seat0),
                fmt_hatch(&r12.seat0),
            );
            summary.insert(
                split.label(),
                (r5.seat0.second_hatch_tick, r12.seat0.second_hatch_tick),
            );
        }

        // Verify arithmetic predictions under PlasticNurseAfterGather:
        assert_eq!(summary["(H=0, D=3, M=0)"], (Some(21), Some(28)));
        assert_eq!(summary["(H=0, D=0, M=3)"], (Some(26), Some(26)));
        assert_eq!(summary["(H=3, D=0, M=0)"], (Some(44), Some(44)));
        // Note: (H=1, D=2, M=0) ties (H=0, D=3, M=0) at J->D=12s because D gathers 2 food by t=16s.
        assert_eq!(summary["(H=1, D=2, M=0)"], (Some(28), Some(28)));
        // Note: (H=1, D=0, M=2) ties (H=0, D=0, M=3) at 26s under PlasticNurseAfterGather,
        // vs 30s if one carrier switches to nurse immediately upon arrival at t=10s:
        let on_arrival = simulate(ScenarioConfig::single_seat(
            12,
            CarrierSplit::new(1, 0, 2),
            NurseRule::PlasticNurseOnMigrantArrival,
        ));
        assert_eq!(on_arrival.seat0.second_hatch_tick, Some(30));

        // Report strict-nurse discrepancy truthfully (no forced 26s):
        println!("\n=== NURSE DISCREPANCY CHECK (Strict Existing Nurses vs Post-Home Walk) ===");
        let strict_m = simulate(ScenarioConfig::single_seat(
            12,
            CarrierSplit::new(0, 0, 3),
            NurseRule::StrictExistingOnly,
        ));
        let post_home_m = simulate(ScenarioConfig::single_seat(
            12,
            CarrierSplit::new(0, 0, 3),
            NurseRule::StrictPostHomeWalkToMigrant,
        ));
        println!(
            "  StrictExistingOnly (O->M):       {} (M has 0 nurses; falls back to D @ 44s)",
            fmt_hatch(&strict_m.seat0)
        );
        println!(
            "  StrictPostHomeWalk (O->M @ t=12): {} (arrives t=22 -> 22+12=34s, loses to D @ 28s)",
            fmt_hatch(&post_home_m.seat0)
        );
        assert_eq!(strict_m.seat0.second_hatch_tick, Some(44));
        assert_eq!(post_home_m.seat0.second_hatch_tick, Some(34));
    }

    #[test]
    fn mirrored_seats_and_simultaneous_arrivals_are_symmetric() {
        for jd in [5, 12] {
            for split in CarrierSplit::all_splits() {
                let mut cfg =
                    ScenarioConfig::single_seat(jd, split, NurseRule::PlasticNurseAfterGather);
                cfg.shared_migrant_patch = true;
                cfg.migrant_stock = 1; // Contested 1 last pickup on identical simultaneous starts!
                let forward = simulate(cfg.clone());
                cfg.reverse_seat_iteration = true;
                let reversed = simulate(cfg);

                assert_eq!(forward.seat0, forward.seat1, "seat asymmetry for {split:?}");
                assert_eq!(forward.winner, MatchWinner::Tie);
                assert_eq!(
                    forward.final_digest, reversed.final_digest,
                    "iteration order affected outcome"
                );
            }
        }
    }

    #[test]
    fn contested_last_pickup_scout_and_single_redirect() {
        println!(
            "\n=== CONTESTED LAST PICKUP (1 shared pickup at M, delay=1s & both fallbacks held constant) ==="
        );
        for jd in [5u32, 12u32] {
            // Constant across ALL arms:
            //   Seat0: start_delay = 0, allow_migrant_backtrack_to_daughter = true
            //   Seat1: start_delay = 1, allow_migrant_backtrack_to_daughter = true
            let baseline = contested_baseline(jd);

            // 1. No-scout losing start: Seat0 (0,0,3)->M @ t=0 vs Seat1 (0,0,3)->M @ t=1.
            let r_no_scout = simulate(baseline.clone());
            assert_eq!(r_no_scout.seat0.second_hatch_tick, Some(26));
            assert_eq!(
                r_no_scout.seat1.second_hatch_tick,
                Some(if jd == 5 { 38 } else { 44 })
            );
            assert_eq!(r_no_scout.winner, MatchWinner::Seat0);

            // 2. Delayed direct Daughter rush: Seat1 (0,3,0)->D @ t=1 (same 1s delay & fallback).
            let mut delayed_d_rush = baseline.clone();
            delayed_d_rush.seat1.split = CarrierSplit::new(0, 3, 0);
            let r_delayed_rush = simulate(delayed_d_rush);
            if jd == 5 {
                assert_eq!(r_delayed_rush.seat0.second_hatch_tick, Some(26));
                assert_eq!(r_delayed_rush.seat1.second_hatch_tick, Some(22));
                assert_eq!(r_delayed_rush.winner, MatchWinner::Seat1);
            } else {
                assert_eq!(r_delayed_rush.seat0.second_hatch_tick, Some(26));
                assert_eq!(r_delayed_rush.seat1.second_hatch_tick, Some(29));
                assert_eq!(r_delayed_rush.winner, MatchWinner::Seat0);
            }

            // 3. Passive scout + redirect: Seat1 (1 scout at M + 2 carriers @ t=1) redirects J->D.
            let mut passive_scout = baseline.clone();
            passive_scout.seat1 = SeatConfig {
                split: CarrierSplit::new(1, 0, 2),
                scout_at_migrant: true,
                scout_denies_pickup: false,
                redirect_at_junction: Some(Site::Daughter),
                ..baseline.seat1
            };
            let r_passive = simulate(passive_scout);
            assert_eq!(r_passive.seat0.second_hatch_tick, Some(26));
            assert_eq!(
                r_passive.seat1.second_hatch_tick,
                Some(if jd == 5 { 28 } else { 29 })
            );
            assert_eq!(r_passive.seat1.order_count, 2); // 1 initial split + 1 redirect.
            assert_eq!(r_passive.winner, MatchWinner::Seat0);

            // 4. Same active scout WITHOUT redirection: denies 1 shared pickup at M,
            //    carries it M->J->D, while Seat1's 2 carriers walk O->M->J->D (no J redirect).
            let mut active_no_redirect = baseline.clone();
            active_no_redirect.seat1 = SeatConfig {
                split: CarrierSplit::new(1, 0, 2),
                scout_at_migrant: true,
                scout_denies_pickup: true,
                redirect_at_junction: None,
                ..baseline.seat1
            };
            let r_active_no_redir = simulate(active_no_redirect.clone());
            assert_eq!(r_active_no_redir.seat1.order_count, 1);
            if jd == 5 {
                // Denying alone does NOT suffice on J->D=5s: Seat0 33s beats Seat1 34s.
                assert_eq!(r_active_no_redir.seat0.second_hatch_tick, Some(33));
                assert_eq!(r_active_no_redir.seat1.second_hatch_tick, Some(34));
                assert_eq!(r_active_no_redir.winner, MatchWinner::Seat0);
            } else {
                // Denying alone DOES suffice on J->D=12s: Seat1 36s (scout @ 22s + D gatherer @ 24s)
                // beats Seat0's 40s backtrack even without redirecting Seat1's 2 carriers.
                assert_eq!(r_active_no_redir.seat0.second_hatch_tick, Some(40));
                assert_eq!(r_active_no_redir.seat1.second_hatch_tick, Some(36));
                assert_eq!(r_active_no_redir.winner, MatchWinner::Seat1);
            }

            // 5. Same active scout WITH redirection: claims/denies 1 shared pickup at M AND
            //    redirects Seat1's 2 carriers at J->D (`t=5`).
            let mut active_redirect = active_no_redirect.clone();
            active_redirect.seat1.redirect_at_junction = Some(Site::Daughter);
            let r_active_redir = simulate(active_redirect.clone());
            assert_eq!(r_active_redir.seat1.order_count, 2);
            assert_eq!(r_active_redir.winner, MatchWinner::Seat1);
            if jd == 5 {
                assert_eq!(r_active_redir.seat0.second_hatch_tick, Some(33));
                assert_eq!(r_active_redir.seat1.second_hatch_tick, Some(27));
            } else {
                assert_eq!(r_active_redir.seat0.second_hatch_tick, Some(40));
                assert_eq!(r_active_redir.seat1.second_hatch_tick, Some(29));
                assert!(
                    r_active_redir.seat1.second_hatch_tick
                        < r_active_no_redir.seat1.second_hatch_tick
                );
            }

            // Verify mirrored-seat symmetry when Seat0 takes the active scout role instead.
            let mut mirrored = active_redirect.clone();
            std::mem::swap(&mut mirrored.seat0, &mut mirrored.seat1);
            let r_mirrored = simulate(mirrored);
            assert_eq!(r_mirrored.winner, MatchWinner::Seat0);
            assert_eq!(
                r_mirrored.seat0.second_hatch_tick,
                r_active_redir.seat1.second_hatch_tick
            );
            assert_eq!(
                r_mirrored.seat1.second_hatch_tick,
                r_active_redir.seat0.second_hatch_tick
            );

            // 6. Budget check vs undelayed 3-carrier Daughter rush at both distances:
            //    Counting scout in 3-worker budget + 1s delay loses to Seat0's (0,3,0) @ t=0.
            let mut vs_undelayed_d_rush = active_redirect.clone();
            vs_undelayed_d_rush.seat0.split = CarrierSplit::new(0, 3, 0);
            let r_undelayed_rush = simulate(vs_undelayed_d_rush);
            assert_eq!(
                r_undelayed_rush.seat0.second_hatch_tick,
                Some(if jd == 5 { 21 } else { 28 })
            );
            assert_eq!(
                r_undelayed_rush.seat1.second_hatch_tick,
                Some(if jd == 5 { 27 } else { 29 })
            );
            assert_eq!(r_undelayed_rush.winner, MatchWinner::Seat0);

            println!(
                "  J->D={jd:2}s | No-scout (delay=1):          S0={} vs S1={} ({:?})",
                fmt_hatch(&r_no_scout.seat0),
                fmt_hatch(&r_no_scout.seat1),
                r_no_scout.winner
            );
            println!(
                "          | Delayed direct D (delay=1):  S0={} vs S1={} ({:?})",
                fmt_hatch(&r_delayed_rush.seat0),
                fmt_hatch(&r_delayed_rush.seat1),
                r_delayed_rush.winner
            );
            println!(
                "          | Passive scout+redir (d=1):   S0={} vs S1={} ({:?}, orders={})",
                fmt_hatch(&r_passive.seat0),
                fmt_hatch(&r_passive.seat1),
                r_passive.winner,
                r_passive.seat1.order_count
            );
            println!(
                "          | Active scout NO redir (d=1): S0={} vs S1={} ({:?}, orders={})",
                fmt_hatch(&r_active_no_redir.seat0),
                fmt_hatch(&r_active_no_redir.seat1),
                r_active_no_redir.winner,
                r_active_no_redir.seat1.order_count
            );
            println!(
                "          | Active scout+redir (d=1):    S0={} vs S1={} ({:?}, orders={})",
                fmt_hatch(&r_active_redir.seat0),
                fmt_hatch(&r_active_redir.seat1),
                r_active_redir.winner,
                r_active_redir.seat1.order_count
            );
            println!(
                "          | Undelayed D rush vs scout:   S0={} vs S1={} ({:?})",
                fmt_hatch(&r_undelayed_rush.seat0),
                fmt_hatch(&r_undelayed_rush.seat1),
                r_undelayed_rush.winner
            );
            assert!(replay_matches(active_redirect));
        }
    }

    #[test]
    fn pinned_trace_records_sighting_redirect_claim_loads_and_arrivals() {
        let mut cfg = contested_baseline(5);
        cfg.horizon = 35;
        cfg.seat1 = SeatConfig {
            split: CarrierSplit::new(1, 0, 2),
            scout_at_migrant: true,
            scout_denies_pickup: true,
            redirect_at_junction: Some(Site::Daughter),
            ..cfg.seat1
        };
        let res = simulate(cfg.clone());
        let formatted: Vec<String> = res.trace.iter().map(fmt_trace_event).collect();

        let expected = vec![
            "t=00 Seat0 w4(Carrier) ROUTE Origin->Junction (final=Migrant) cargo=1 timer=4",
            "t=00 Seat0 w5(Carrier) ROUTE Origin->Junction (final=Migrant) cargo=1 timer=4",
            "t=00 Seat0 w6(Carrier) ROUTE Origin->Junction (final=Migrant) cargo=1 timer=4",
            "t=00 Seat1 w7 SIGHT Migrant patch=1",
            "t=00 Seat0 w1 BROOD_START Origin hatch_eta=12",
            "t=00 Seat1 w8 BROOD_START Origin hatch_eta=12",
            "t=01 Seat1 w11(Carrier) ROUTE Origin->Junction (final=Migrant) cargo=1 timer=4",
            "t=01 Seat1 w12(Carrier) ROUTE Origin->Junction (final=Migrant) cargo=1 timer=4",
            "t=02 Seat1 w7(Scout) CLAIM Migrant cargo=1 patch_left=0 ret_eta=2",
            "t=04 Seat0 w4(Carrier) ARRIVE Origin->Junction (final=Migrant) cargo=1",
            "t=04 Seat0 w4(Carrier) ROUTE Junction->Migrant (final=Migrant) cargo=1 timer=6",
            "t=04 Seat0 w5(Carrier) ARRIVE Origin->Junction (final=Migrant) cargo=1",
            "t=04 Seat0 w5(Carrier) ROUTE Junction->Migrant (final=Migrant) cargo=1 timer=6",
            "t=04 Seat0 w6(Carrier) ARRIVE Origin->Junction (final=Migrant) cargo=1",
            "t=04 Seat0 w6(Carrier) ROUTE Junction->Migrant (final=Migrant) cargo=1 timer=6",
            "t=04 Seat1 w7(Scout) ROUTE Migrant->Junction (final=Daughter) cargo=1 timer=6",
            "t=04 Seat0 w3(Gatherer) CLAIM Daughter cargo=1 patch_left=99 ret_eta=4",
            "t=04 Seat1 w10(Gatherer) CLAIM Daughter cargo=1 patch_left=99 ret_eta=4",
            "t=05 Seat1 w11(Carrier) ARRIVE Origin->Junction (final=Migrant) cargo=1",
            "t=05 Seat1 w11 REDIRECT Migrant->Daughter cargo=1 eta=5",
            "t=05 Seat1 w11(Carrier) ROUTE Junction->Daughter (final=Daughter) cargo=1 timer=5",
            "t=05 Seat1 w12(Carrier) ARRIVE Origin->Junction (final=Migrant) cargo=1",
            "t=05 Seat1 w12 REDIRECT Migrant->Daughter cargo=1 eta=5",
            "t=05 Seat1 w12(Carrier) ROUTE Junction->Daughter (final=Daughter) cargo=1 timer=5",
            "t=08 Seat0 w3 UNLOAD Daughter +1 food=1",
            "t=08 Seat1 w10 UNLOAD Daughter +1 food=1",
            "t=10 Seat0 w4(Carrier) ARRIVE Junction->Migrant (final=Migrant) cargo=1",
            "t=10 Seat0 w5(Carrier) ARRIVE Junction->Migrant (final=Migrant) cargo=1",
            "t=10 Seat0 w6(Carrier) ARRIVE Junction->Migrant (final=Migrant) cargo=1",
            "t=10 Seat1 w7(Scout) ARRIVE Migrant->Junction (final=Daughter) cargo=1",
            "t=10 Seat1 w7(Scout) ROUTE Junction->Daughter (final=Daughter) cargo=1 timer=5",
            "t=10 Seat1 w11(Carrier) ARRIVE Junction->Daughter (final=Daughter) cargo=1",
            "t=10 Seat1 w12(Carrier) ARRIVE Junction->Daughter (final=Daughter) cargo=1",
            "t=10 Seat0 w4 UNLOAD Migrant +1 food=1",
            "t=10 Seat0 w5 UNLOAD Migrant +1 food=2",
            "t=10 Seat0 w6 UNLOAD Migrant +1 food=3",
            "t=10 Seat1 w11 UNLOAD Daughter +1 food=2",
            "t=10 Seat1 w12 UNLOAD Daughter +1 food=3",
            "t=10 Seat0 w4(Carrier) ROUTE Migrant->Junction (final=Daughter) cargo=1 timer=6",
            "t=10 Seat0 w5(Carrier) ROUTE Migrant->Junction (final=Daughter) cargo=1 timer=6",
            "t=10 Seat0 w6(Carrier) ROUTE Migrant->Junction (final=Daughter) cargo=1 timer=6",
            "t=12 Seat0 w3(Gatherer) CLAIM Daughter cargo=1 patch_left=98 ret_eta=4",
            "t=12 Seat1 w10(Gatherer) CLAIM Daughter cargo=1 patch_left=98 ret_eta=4",
            "t=12 Seat0 HATCH#1 Origin new=w13",
            "t=12 Seat1 HATCH#1 Origin new=w14",
            "t=12 Seat0 SPAWN Origin w13",
            "t=12 Seat1 SPAWN Origin w14",
            "t=15 Seat1 w7(Scout) ARRIVE Junction->Daughter (final=Daughter) cargo=1",
            "t=15 Seat1 w7 UNLOAD Daughter +1 food=4",
            "t=15 Seat1 w9 BROOD_START Daughter hatch_eta=27",
            "t=16 Seat0 w4(Carrier) ARRIVE Migrant->Junction (final=Daughter) cargo=1",
            "t=16 Seat0 w4(Carrier) ROUTE Junction->Daughter (final=Daughter) cargo=1 timer=5",
            "t=16 Seat0 w5(Carrier) ARRIVE Migrant->Junction (final=Daughter) cargo=1",
            "t=16 Seat0 w5(Carrier) ROUTE Junction->Daughter (final=Daughter) cargo=1 timer=5",
            "t=16 Seat0 w6(Carrier) ARRIVE Migrant->Junction (final=Daughter) cargo=1",
            "t=16 Seat0 w6(Carrier) ROUTE Junction->Daughter (final=Daughter) cargo=1 timer=5",
            "t=16 Seat0 w3 UNLOAD Daughter +1 food=2",
            "t=16 Seat1 w10 UNLOAD Daughter +1 food=1",
            "t=20 Seat0 w3(Gatherer) CLAIM Daughter cargo=1 patch_left=97 ret_eta=4",
            "t=20 Seat1 w10(Gatherer) CLAIM Daughter cargo=1 patch_left=97 ret_eta=4",
            "t=21 Seat0 w4(Carrier) ARRIVE Junction->Daughter (final=Daughter) cargo=1",
            "t=21 Seat0 w5(Carrier) ARRIVE Junction->Daughter (final=Daughter) cargo=1",
            "t=21 Seat0 w6(Carrier) ARRIVE Junction->Daughter (final=Daughter) cargo=1",
            "t=21 Seat0 w4 UNLOAD Daughter +1 food=3",
            "t=21 Seat0 w5 UNLOAD Daughter +1 food=4",
            "t=21 Seat0 w6 UNLOAD Daughter +1 food=5",
            "t=21 Seat0 w2 BROOD_START Daughter hatch_eta=33",
            "t=24 Seat0 w3 UNLOAD Daughter +1 food=2",
            "t=24 Seat1 w10 UNLOAD Daughter +1 food=2",
            "t=27 Seat1 HATCH#2 Daughter new=w15",
            "t=27 Seat1 SPAWN Daughter w15",
            "t=28 Seat0 w3(Gatherer) CLAIM Daughter cargo=1 patch_left=96 ret_eta=4",
            "t=28 Seat1 w10(Gatherer) CLAIM Daughter cargo=1 patch_left=96 ret_eta=4",
            "t=32 Seat0 w3 UNLOAD Daughter +1 food=3",
            "t=32 Seat1 w10 UNLOAD Daughter +1 food=3",
            "t=33 Seat0 HATCH#2 Daughter new=w16",
            "t=33 Seat0 SPAWN Daughter w16",
        ];
        assert_eq!(formatted, expected);

        // Pin key J->D=12s active scout without redirect events as well (sighting, claim,
        // scout arrival @ 22s, gatherer @ 24s, hatch @ 36s vs Seat0 backtrack hatch @ 40s).
        let mut no_redir_12 = contested_baseline(12);
        no_redir_12.horizon = 42;
        no_redir_12.seat1 = SeatConfig {
            split: CarrierSplit::new(1, 0, 2),
            scout_at_migrant: true,
            scout_denies_pickup: true,
            redirect_at_junction: None,
            ..no_redir_12.seat1
        };
        let r12 = simulate(no_redir_12);
        let f12: Vec<String> = r12.trace.iter().map(fmt_trace_event).collect();
        for expected_line in [
            "t=00 Seat1 w7 SIGHT Migrant patch=1",
            "t=02 Seat1 w7(Scout) CLAIM Migrant cargo=1 patch_left=0 ret_eta=2",
            "t=10 Seat1 w7(Scout) ROUTE Junction->Daughter (final=Daughter) cargo=1 timer=12",
            "t=11 Seat1 w11(Carrier) ARRIVE Junction->Migrant (final=Migrant) cargo=1",
            "t=11 Seat1 w11(Carrier) ROUTE Migrant->Junction (final=Daughter) cargo=1 timer=6",
            "t=22 Seat1 w7(Scout) ARRIVE Junction->Daughter (final=Daughter) cargo=1",
            "t=22 Seat1 w7 UNLOAD Daughter +1 food=3",
            "t=24 Seat1 w10 UNLOAD Daughter +1 food=4",
            "t=24 Seat1 w9 BROOD_START Daughter hatch_eta=36",
            "t=28 Seat0 w4 UNLOAD Daughter +1 food=4",
            "t=28 Seat0 w2 BROOD_START Daughter hatch_eta=40",
            "t=36 Seat1 HATCH#2 Daughter new=w15",
            "t=40 Seat0 HATCH#2 Daughter new=w16",
        ] {
            assert!(
                f12.iter().any(|l| l == expected_line),
                "missing pinned J->D=12s trace line: {expected_line}"
            );
        }

        // Verify digest explicitly covers worker cargo, routes, and remaining timers.
        let base_world = World::new(cfg.clone());
        let mut cargo_world = World::new(cfg.clone());
        cargo_world.workers[3].loc = WorkerLocation::InTransit {
            origin: Site::Origin,
            destination: Site::Junction,
            final_target: Site::Migrant,
            remaining: OJ_TICKS,
            cargo: 0,
            scout_returning: false,
        };
        let mut route_world = World::new(cfg.clone());
        route_world.workers[3].loc = WorkerLocation::InTransit {
            origin: Site::Origin,
            destination: Site::Junction,
            final_target: Site::Daughter,
            remaining: OJ_TICKS,
            cargo: 1,
            scout_returning: false,
        };
        let mut timer_world = World::new(cfg);
        timer_world.workers[3].loc = WorkerLocation::InTransit {
            origin: Site::Origin,
            destination: Site::Junction,
            final_target: Site::Migrant,
            remaining: OJ_TICKS - 1,
            cargo: 1,
            scout_returning: false,
        };
        let d_base = {
            let mut w = base_world;
            w.mix_digest(0);
            w.state_digest
        };
        let d_cargo = {
            let mut w = cargo_world;
            w.mix_digest(0);
            w.state_digest
        };
        let d_route = {
            let mut w = route_world;
            w.mix_digest(0);
            w.state_digest
        };
        let d_timer = {
            let mut w = timer_world;
            w.mix_digest(0);
            w.state_digest
        };
        assert_ne!(d_base, d_cargo);
        assert_ne!(d_base, d_route);
        assert_ne!(d_base, d_timer);
    }

    #[test]
    fn contested_pickup_resolution_varies_order_and_is_fair() {
        // 1. Simultaneous carrier-vs-carrier contention at t=12 for 1 shared pickup:
        //    reversing seat + pickup resolution order must yield identical fair outcome & digest.
        let mut carrier_tie = ScenarioConfig::single_seat(
            12,
            CarrierSplit::new(0, 0, 3),
            NurseRule::PlasticNurseAfterGather,
        );
        carrier_tie.shared_migrant_patch = true;
        carrier_tie.migrant_stock = 1;
        let fwd = simulate(carrier_tie.clone());
        carrier_tie.reverse_seat_iteration = true;
        let rev = simulate(carrier_tie);
        assert_eq!(fwd.winner, MatchWinner::Tie);
        assert_eq!(fwd.seat0, fwd.seat1);
        assert_eq!(fwd.final_digest, rev.final_digest);
        assert!(fwd.trace.iter().any(|e| matches!(
            e,
            TraceEvent::PickupContested {
                tick: 12,
                site: Site::Migrant,
                patch_remaining: 1,
                contenders,
            } if contenders.len() == 6
        )));
        assert!(!fwd.trace.iter().any(|e| matches!(
            e,
            TraceEvent::PickupClaimed {
                site: Site::Migrant,
                ..
            }
        )));

        // 2. Asymmetric multi-seat contention (Seat0 2 carriers vs Seat1 1 carrier for 2 pickups):
        //    `shared_migrant_pickups.len() == 3 > 2` triggers ContestedNoClaim symmetrically.
        let mut asym = ScenarioConfig {
            jd_ticks: 12,
            daughter_stock: 100,
            migrant_stock: 2,
            nurse_rule: NurseRule::PlasticNurseAfterGather,
            control_mode: ControlMode::PhysicalTravel,
            tie_rule: TieRule::ContestedNoClaim,
            horizon: 30,
            shared_migrant_patch: true,
            seat0: SeatConfig::pure(CarrierSplit::new(0, 1, 2)),
            seat1: SeatConfig::pure(CarrierSplit::new(0, 2, 1)),
            reverse_seat_iteration: false,
        };
        let asym_fwd = simulate(asym.clone());
        asym.reverse_seat_iteration = true;
        let asym_rev = simulate(asym);
        assert_eq!(asym_fwd.final_digest, asym_rev.final_digest);
        assert!(asym_fwd.trace.iter().any(|e| matches!(
            e,
            TraceEvent::PickupContested {
                tick: 12,
                site: Site::Migrant,
                patch_remaining: 2,
                contenders,
            } if contenders.len() == 3
        )));

        // 3. Simultaneous scout-vs-scout contention at t=2 for 1 shared pickup:
        //    both scouts contend at t=2 without either seat getting a seat-index steal.
        let mut scout_tie = ScenarioConfig {
            jd_ticks: 12,
            daughter_stock: 100,
            migrant_stock: 1,
            nurse_rule: NurseRule::PlasticNurseAfterGather,
            control_mode: ControlMode::PhysicalTravel,
            tie_rule: TieRule::ContestedNoClaim,
            horizon: 35,
            shared_migrant_patch: true,
            seat0: SeatConfig {
                split: CarrierSplit::new(1, 0, 2),
                scout_at_migrant: true,
                scout_denies_pickup: true,
                redirect_at_junction: Some(Site::Daughter),
                allow_migrant_backtrack_to_daughter: true,
                ..SeatConfig::pure(CarrierSplit::new(1, 0, 2))
            },
            seat1: SeatConfig {
                split: CarrierSplit::new(1, 0, 2),
                scout_at_migrant: true,
                scout_denies_pickup: true,
                redirect_at_junction: Some(Site::Daughter),
                allow_migrant_backtrack_to_daughter: true,
                ..SeatConfig::pure(CarrierSplit::new(1, 0, 2))
            },
            reverse_seat_iteration: false,
        };
        let scout_fwd = simulate(scout_tie.clone());
        scout_tie.reverse_seat_iteration = true;
        let scout_rev = simulate(scout_tie);
        assert_eq!(scout_fwd.winner, MatchWinner::Tie);
        assert_eq!(scout_fwd.seat0, scout_fwd.seat1);
        assert_eq!(scout_fwd.final_digest, scout_rev.final_digest);
        assert!(scout_fwd.trace.iter().any(|e| matches!(
            e,
            TraceEvent::PickupContested {
                tick: 2,
                site: Site::Migrant,
                patch_remaining: 1,
                contenders,
            } if contenders.len() == 2
        )));
    }

    #[test]
    fn removal_gate_and_simultaneous_t16_arrival() {
        // Verify simultaneous t=16 arrival at Daughter (gatherer 2nd food + carriers arriving at t=16)
        // starts brood on t=16 and hatches at t=28 without a 1-tick off-by-one.
        let r_d12 = simulate(ScenarioConfig::single_seat(
            12,
            CarrierSplit::new(0, 3, 0),
            NurseRule::PlasticNurseAfterGather,
        ));
        assert_eq!(r_d12.seat0.second_hatch_tick, Some(28));
        assert!(r_d12.trace.iter().any(|e| matches!(
            e,
            TraceEvent::BroodStarted {
                tick: 16,
                seat: Seat::Seat0,
                site: Site::Daughter,
                ..
            }
        )));

        // Removal gate: PhysicalTravel reverses winner between J->D=5s and J->D=12s,
        // whereas Disconnected (44s) and FreePooling (16s) are invariant to J->D.
        let phys_d5 = simulate(ScenarioConfig::single_seat(
            5,
            CarrierSplit::new(0, 3, 0),
            NurseRule::PlasticNurseAfterGather,
        ));
        let phys_m5 = simulate(ScenarioConfig::single_seat(
            5,
            CarrierSplit::new(0, 0, 3),
            NurseRule::PlasticNurseAfterGather,
        ));
        let phys_d12 = r_d12;
        let phys_m12 = simulate(ScenarioConfig::single_seat(
            12,
            CarrierSplit::new(0, 0, 3),
            NurseRule::PlasticNurseAfterGather,
        ));
        assert!(phys_d5.seat0.second_hatch_tick < phys_m5.seat0.second_hatch_tick);
        assert!(phys_m12.seat0.second_hatch_tick < phys_d12.seat0.second_hatch_tick);

        // Verify optional Daughter-carrier local gathering leaves pure 3-carrier results invariant.
        let mut d_gather_cfg = ScenarioConfig::single_seat(
            5,
            CarrierSplit::new(0, 3, 0),
            NurseRule::PlasticNurseAfterGather,
        );
        d_gather_cfg.seat0.carrier_can_gather_at_daughter = true;
        assert_eq!(simulate(d_gather_cfg).seat0.second_hatch_tick, Some(21));
    }
}
