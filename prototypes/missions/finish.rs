//! Deterministic starter campaign victory reducer (*Lasius niger* and *Myrmica rubra*).
//!
//! Enforces the regional capstone rules from `docs/design.md` and `#32` over a stream
//! of confirmed mission events without inventing live species stats or movement rules:
//!
//! - **First planter is never a campaign win:** `PlanterSettled` unlocks post-planter
//!   progression as a milestone and leaves campaign victory `Pending`.
//! - **Prerequisites before capstone:** Both a species-matching `BranchSatisfied` and
//!   first `PlanterSettled` must hold before capstone progress can qualify; a missing
//!   branch supplied only after a claimed recovery cannot retroactively award victory.
//! - **Black path (*Lasius niger* — The living highway):** Requires a satisfied Black
//!   branch, first planter settlement, daughter nests provisioned in two distinct
//!   additional yards (excluding both the initial yard and planter yard) before a
//!   non-zero-duration seasonal route closure starts (`SeasonalClosureStarted` at
//!   `start_tick` followed by `SeasonalClosureEnded` at `end_tick > start_tick`), and
//!   new brood reared (`new_brood > 0`) in **both** of those same closure-bound yards
//!   after that closure ends (providing confirmed survival and reproduction for the same
//!   qualifying closure before any subsequent closure replaces it). Pre-closure
//!   stockpiles, mid-closure brood, and yards from different closures do not combine.
//! - **Red path (*Myrmica rubra* — Many doors):** Requires a satisfied Red branch,
//!   first planter settlement, loss of the busiest active original-yard entrance under
//!   confirmed recent traffic snapshots (`EntranceTrafficObserved` updates each
//!   entrance's recent snapshot idempotently rather than accumulating lifetime totals;
//!   `worker_trips > 0` equal to the highest active original-yard traffic at the moment
//!   of loss, ignoring unused or lower-traffic decoys), and confirmed continued brood
//!   deliveries (`units > 0`) across three distinct yards concurrently spanning at least
//!   [`RED_SEASON_TICKS`] ticks after the loss tick with no per-yard gap exceeding
//!   [`RED_MAX_DELIVERY_GAP`] ticks. Loss-tick bursts, short bursts, gapped bookends,
//!   and non-overlapping staggered runs do not count.
//! - **Same-tick order invariance & ties:** Events sharing a tick resolve in a
//!   deterministic canonical phase order so same-tick permutations produce identical
//!   outcomes and seat views. The earliest tick with at least one valid capstone
//!   completion sets the finish tick; multiple seats completing on that same tick share
//!   victory via `FinishOutcome::Tie`. Later ticks cannot alter the result.
//!
//! # Consuming results without exposing hidden rival locations
//!
//! - Read per-seat details only for the owning local seat via [`CampaignFinish::seat_view`],
//!   which uses only that seat's own confirmed history plus the public finish outcome.
//! - Read cross-seat / spectator / HUD state only via [`CampaignFinish::public_status`].
//!   [`PublicCampaignStatus`] exposes only [`FinishOutcome`] and coarse public milestone
//!   flags ([`PublicSeatMilestone`]: `seat`, `species`, `planter_settled`, `finished`),
//!   never exposing `YardId`, `EntranceId`, branch choice, traffic totals, or private
//!   yard counts under fog of war.
//!
//! # Reproduction
//!
//! ```sh
//! rustfmt --edition 2024 --check prototypes/missions/finish.rs
//! rustc --edition=2024 --test -D warnings prototypes/missions/finish.rs -o /tmp/finish-test && /tmp/finish-test
//! ```

#![forbid(unsafe_code)]
#![deny(clippy::float_arithmetic)]

use std::collections::{BTreeMap, BTreeSet};

pub type Tick = u64;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct SeatId(pub u8);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct YardId(pub u16);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct EntranceId(pub u16);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Species {
    BlackGarden,
    EuropeanRed,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum BlackBranch {
    ConcentrateAtChoke,
    SpreadAcrossSmallSources,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum RedBranch {
    SingleHub,
    LocalEntrances,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum SatisfiedBranch {
    Black(BlackBranch),
    Red(RedBranch),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SeatConfig {
    pub seat: SeatId,
    pub species: Species,
    pub initial_yard: YardId,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ConfirmedEvent {
    pub tick: Tick,
    pub seat: SeatId,
    pub kind: MissionEventKind,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MissionEventKind {
    BranchSatisfied(SatisfiedBranch),
    PlanterSettled {
        yard: YardId,
    },
    StockpileRecorded {
        yard: YardId,
        units: u32,
    },
    DaughterProvisioned {
        yard: YardId,
    },
    SeasonalClosureStarted,
    SeasonalClosureEnded,
    BroodReared {
        yard: YardId,
        new_brood: u32,
    },
    EntranceOpened {
        yard: YardId,
        entrance: EntranceId,
    },
    EntranceTrafficObserved {
        yard: YardId,
        entrance: EntranceId,
        worker_trips: u32,
    },
    EntranceLost {
        yard: YardId,
        entrance: EntranceId,
    },
    BroodDelivered {
        yard: YardId,
        units: u32,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Winner {
    pub seat: SeatId,
    pub species: Species,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum FinishOutcome {
    Pending,
    Victory { winner: Winner, tick: Tick },
    Tie { winners: Vec<Winner>, tick: Tick },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RemainingObstacle {
    SatisfyBranch,
    SettleFirstPlanter,
    BlackProvisionAdditionalYards { remaining: usize },
    BlackSurviveSeasonalClosure,
    BlackRearPostClosureBrood { remaining_yards: usize },
    RedLoseBusiestOriginalEntrance,
    RedSustainThreeYardRecovery { remaining_yards: usize },
    Completed,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SeatProgressView {
    pub seat: SeatId,
    pub species: Species,
    pub branch_satisfied: bool,
    pub planter_settled: bool,
    pub closure_traversed: bool,
    pub busiest_original_entrance_lost: bool,
    pub completed_capstone_yards: usize,
    pub required_capstone_yards: usize,
    pub remaining_obstacle: RemainingObstacle,
    pub outcome: FinishOutcome,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PublicSeatMilestone {
    pub seat: SeatId,
    pub species: Species,
    pub planter_settled: bool,
    pub finished: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PublicCampaignStatus {
    pub outcome: FinishOutcome,
    pub milestones: Vec<PublicSeatMilestone>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ReducerError {
    EmptySeats,
    DuplicateSeat(SeatId),
    UnknownSeat(SeatId),
    NonMonotonicTick { current: Tick, received: Tick },
}

const BLACK_REQUIRED_ADDITIONAL_YARDS: usize = 2;
const RED_REQUIRED_RECOVERY_YARDS: usize = 3;
/// Minimum concurrent post-loss seasonal span (in ticks) required across three
/// distinct yards for the European red ant capstone.
pub const RED_SEASON_TICKS: Tick = 30;
/// Maximum allowed gap (in ticks) between confirmed deliveries in a single yard
/// during a qualifying European red ant recovery season.
pub const RED_MAX_DELIVERY_GAP: Tick = 10;

#[derive(Clone, Debug, PartialEq, Eq)]
struct ActiveClosure {
    start_tick: Tick,
    eligible_yards: BTreeSet<YardId>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct EndedClosure {
    eligible_yards: BTreeSet<YardId>,
    brood_yards: BTreeSet<YardId>,
}

/// Canonical same-tick sort key so any permutation of events sharing a tick
/// produces an identical state transition sequence.
fn canonical_event_key(kind: &MissionEventKind) -> (u8, u16, u16, u32) {
    match *kind {
        MissionEventKind::BranchSatisfied(branch) => {
            let code = match branch {
                SatisfiedBranch::Black(BlackBranch::ConcentrateAtChoke) => 0,
                SatisfiedBranch::Black(BlackBranch::SpreadAcrossSmallSources) => 1,
                SatisfiedBranch::Red(RedBranch::SingleHub) => 2,
                SatisfiedBranch::Red(RedBranch::LocalEntrances) => 3,
            };
            (0, code, 0, 0)
        }
        MissionEventKind::PlanterSettled { yard } => (1, yard.0, 0, 0),
        MissionEventKind::EntranceOpened { yard, entrance } => (2, yard.0, entrance.0, 0),
        MissionEventKind::EntranceTrafficObserved {
            yard,
            entrance,
            worker_trips,
        } => (3, yard.0, entrance.0, worker_trips),
        MissionEventKind::EntranceLost { yard, entrance } => (4, yard.0, entrance.0, 0),
        MissionEventKind::SeasonalClosureEnded => (5, 0, 0, 0),
        MissionEventKind::DaughterProvisioned { yard } => (6, yard.0, 0, 0),
        MissionEventKind::SeasonalClosureStarted => (7, 0, 0, 0),
        MissionEventKind::BroodReared { yard, new_brood } => (8, yard.0, 0, new_brood),
        MissionEventKind::BroodDelivered { yard, units } => (9, yard.0, 0, units),
        MissionEventKind::StockpileRecorded { yard, units } => (10, yard.0, 0, units),
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct SeatState {
    config: SeatConfig,
    branch_satisfied: bool,
    planter_yard: Option<YardId>,
    // Black path state
    provisioned_additional_yards: BTreeSet<YardId>,
    active_closure: Option<ActiveClosure>,
    ended_closure: Option<EndedClosure>,
    // Red path state
    original_entrances: BTreeMap<EntranceId, u32>,
    lost_entrances: BTreeSet<EntranceId>,
    busiest_entrance_loss_tick: Option<Tick>,
    post_loss_deliveries: BTreeMap<YardId, BTreeSet<Tick>>,
    // Public finish state
    finished_tick: Option<Tick>,
}

impl SeatState {
    fn new(config: SeatConfig) -> Self {
        Self {
            config,
            branch_satisfied: false,
            planter_yard: None,
            provisioned_additional_yards: BTreeSet::new(),
            active_closure: None,
            ended_closure: None,
            original_entrances: BTreeMap::new(),
            lost_entrances: BTreeSet::new(),
            busiest_entrance_loss_tick: None,
            post_loss_deliveries: BTreeMap::new(),
            finished_tick: None,
        }
    }

    fn planter_settled(&self) -> bool {
        self.planter_yard.is_some()
    }

    fn prerequisites_met(&self) -> bool {
        self.branch_satisfied && self.planter_settled()
    }

    fn is_additional_yard(&self, yard: YardId) -> bool {
        yard != self.config.initial_yard && self.planter_yard != Some(yard)
    }

    fn qualifying_closure_traversed(&self) -> bool {
        self.active_closure.is_none()
            && self
                .ended_closure
                .as_ref()
                .is_some_and(|c| c.eligible_yards.len() >= BLACK_REQUIRED_ADDITIONAL_YARDS)
    }

    fn post_closure_brood_count(&self) -> usize {
        self.ended_closure
            .as_ref()
            .map_or(0, |c| c.brood_yards.len())
    }

    /// Computes maximal continuous service intervals `[start, end]` for a single yard
    /// where consecutive delivery ticks are at most `RED_MAX_DELIVERY_GAP` apart.
    fn yard_continuous_intervals(ticks: &BTreeSet<Tick>) -> Vec<(Tick, Tick)> {
        let mut intervals = Vec::new();
        let mut iter = ticks.iter().copied();
        let Some(mut start) = iter.next() else {
            return intervals;
        };
        let mut end = start;
        for t in iter {
            if t - end <= RED_MAX_DELIVERY_GAP {
                end = t;
            } else {
                intervals.push((start, end));
                start = t;
                end = t;
            }
        }
        intervals.push((start, end));
        intervals
    }

    /// Returns the maximum number of distinct yards (capped at
    /// `RED_REQUIRED_RECOVERY_YARDS`) that concurrently sustain continuous post-loss
    /// deliveries across at least `RED_SEASON_TICKS`.
    fn red_concurrent_season_yards(&self) -> usize {
        if self.busiest_entrance_loss_tick.is_none() {
            return 0;
        }
        let yard_intervals: Vec<Vec<(Tick, Tick)>> = self
            .post_loss_deliveries
            .values()
            .map(Self::yard_continuous_intervals)
            .collect();
        let mut best = 0usize;
        for intervals in &yard_intervals {
            for &(w_start, w_end) in intervals {
                if w_end.saturating_sub(w_start) < RED_SEASON_TICKS {
                    continue;
                }
                let required_end = w_start.saturating_add(RED_SEASON_TICKS);
                let count = yard_intervals
                    .iter()
                    .filter(|yi| yi.iter().any(|&(s, e)| s <= w_start && e >= required_end))
                    .count();
                best = best.max(count);
            }
        }
        best.min(RED_REQUIRED_RECOVERY_YARDS)
    }

    fn apply_event(&mut self, tick: Tick, kind: MissionEventKind) {
        match kind {
            MissionEventKind::BranchSatisfied(branch) => match (self.config.species, branch) {
                (Species::BlackGarden, SatisfiedBranch::Black(_))
                | (Species::EuropeanRed, SatisfiedBranch::Red(_)) => {
                    self.branch_satisfied = true;
                }
                _ => {}
            },
            MissionEventKind::PlanterSettled { yard } => {
                // Only the first planter settlement locks in `planter_yard`; it never wins.
                if self.planter_yard.is_none() {
                    self.planter_yard = Some(yard);
                }
            }
            MissionEventKind::StockpileRecorded { .. } => {
                // Early or pre-closure stockpiles never directly satisfy regional capstones.
            }
            MissionEventKind::DaughterProvisioned { yard } => {
                if self.config.species == Species::BlackGarden
                    && self.prerequisites_met()
                    && self.is_additional_yard(yard)
                {
                    self.provisioned_additional_yards.insert(yard);
                }
            }
            MissionEventKind::SeasonalClosureStarted => {
                if self.config.species == Species::BlackGarden
                    && self.prerequisites_met()
                    && self.active_closure.is_none()
                {
                    // Starting a new closure supersedes any incomplete prior closure epoch
                    // so yards/brood from different closures can never be combined.
                    self.ended_closure = None;
                    self.active_closure = Some(ActiveClosure {
                        start_tick: tick,
                        eligible_yards: self.provisioned_additional_yards.clone(),
                    });
                }
            }
            MissionEventKind::SeasonalClosureEnded => {
                if self.config.species == Species::BlackGarden
                    && self.prerequisites_met()
                    && let Some(active) = self.active_closure.take()
                    && tick > active.start_tick
                {
                    self.ended_closure = Some(EndedClosure {
                        eligible_yards: active.eligible_yards,
                        brood_yards: BTreeSet::new(),
                    });
                }
            }
            MissionEventKind::BroodReared { yard, new_brood } => {
                if self.config.species == Species::BlackGarden
                    && self.prerequisites_met()
                    && self.active_closure.is_none()
                    && new_brood > 0
                    && self.is_additional_yard(yard)
                    && let Some(ended) = self.ended_closure.as_mut()
                    && ended.eligible_yards.contains(&yard)
                {
                    ended.brood_yards.insert(yard);
                }
            }
            MissionEventKind::EntranceOpened { yard, entrance } => {
                if self.config.species == Species::EuropeanRed
                    && yard == self.config.initial_yard
                    && !self.lost_entrances.contains(&entrance)
                {
                    self.original_entrances.entry(entrance).or_insert(0);
                }
            }
            MissionEventKind::EntranceTrafficObserved {
                yard,
                entrance,
                worker_trips,
            } => {
                if self.config.species == Species::EuropeanRed
                    && yard == self.config.initial_yard
                    && let Some(traffic) = self.original_entrances.get_mut(&entrance)
                {
                    // Confirmed recent traffic snapshot: idempotent update rather than
                    // lifetime accumulation.
                    *traffic = worker_trips;
                }
            }
            MissionEventKind::EntranceLost { yard, entrance } => {
                if self.config.species == Species::EuropeanRed
                    && yard == self.config.initial_yard
                    && let Some(lost_traffic) = self.original_entrances.get(&entrance).copied()
                {
                    let max_traffic = self.original_entrances.values().copied().max().unwrap_or(0);
                    self.original_entrances.remove(&entrance);
                    self.lost_entrances.insert(entrance);
                    // Only losing an active highest-traffic original entrance after branch
                    // and planter prerequisites counts; unused or lower-traffic decoys are ignored.
                    if self.prerequisites_met() && lost_traffic > 0 && lost_traffic == max_traffic {
                        self.busiest_entrance_loss_tick.get_or_insert(tick);
                    }
                }
            }
            MissionEventKind::BroodDelivered { yard, units } => {
                if self.config.species == Species::EuropeanRed
                    && self.prerequisites_met()
                    && let Some(loss_tick) = self.busiest_entrance_loss_tick
                    && tick > loss_tick
                    && units > 0
                {
                    self.post_loss_deliveries
                        .entry(yard)
                        .or_default()
                        .insert(tick);
                }
            }
        }

        if self.finished_tick.is_none() && self.capstone_satisfied() {
            self.finished_tick = Some(tick);
        }
    }

    fn capstone_satisfied(&self) -> bool {
        if !self.prerequisites_met() {
            return false;
        }
        match self.config.species {
            Species::BlackGarden => {
                self.qualifying_closure_traversed()
                    && self.post_closure_brood_count() >= BLACK_REQUIRED_ADDITIONAL_YARDS
            }
            Species::EuropeanRed => {
                self.busiest_entrance_loss_tick.is_some()
                    && self.red_concurrent_season_yards() >= RED_REQUIRED_RECOVERY_YARDS
            }
        }
    }

    fn remaining_obstacle(&self) -> RemainingObstacle {
        if !self.branch_satisfied {
            return RemainingObstacle::SatisfyBranch;
        }
        if !self.planter_settled() {
            return RemainingObstacle::SettleFirstPlanter;
        }
        match self.config.species {
            Species::BlackGarden => {
                if self.provisioned_additional_yards.len() < BLACK_REQUIRED_ADDITIONAL_YARDS {
                    RemainingObstacle::BlackProvisionAdditionalYards {
                        remaining: BLACK_REQUIRED_ADDITIONAL_YARDS
                            - self.provisioned_additional_yards.len(),
                    }
                } else if !self.qualifying_closure_traversed() {
                    RemainingObstacle::BlackSurviveSeasonalClosure
                } else if self.post_closure_brood_count() < BLACK_REQUIRED_ADDITIONAL_YARDS {
                    RemainingObstacle::BlackRearPostClosureBrood {
                        remaining_yards: BLACK_REQUIRED_ADDITIONAL_YARDS
                            - self.post_closure_brood_count(),
                    }
                } else {
                    RemainingObstacle::Completed
                }
            }
            Species::EuropeanRed => {
                if self.busiest_entrance_loss_tick.is_none() {
                    RemainingObstacle::RedLoseBusiestOriginalEntrance
                } else {
                    let completed = self.red_concurrent_season_yards();
                    if completed < RED_REQUIRED_RECOVERY_YARDS {
                        RemainingObstacle::RedSustainThreeYardRecovery {
                            remaining_yards: RED_REQUIRED_RECOVERY_YARDS - completed,
                        }
                    } else {
                        RemainingObstacle::Completed
                    }
                }
            }
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct SeatSlot {
    committed: SeatState,
    current: SeatState,
    current_tick_events: Vec<MissionEventKind>,
}

impl SeatSlot {
    fn new(config: SeatConfig) -> Self {
        let state = SeatState::new(config);
        Self {
            committed: state.clone(),
            current: state,
            current_tick_events: Vec::new(),
        }
    }

    fn commit_tick(&mut self) {
        if !self.current_tick_events.is_empty() {
            self.committed = self.current.clone();
            self.current_tick_events.clear();
        }
    }

    fn apply_on_tick(&mut self, tick: Tick, kind: MissionEventKind) {
        self.current_tick_events.push(kind);
        self.current_tick_events.sort_by_key(canonical_event_key);
        // Deduplicate identical same-tick events (in particular closure markers)
        // before resolving any prior interval so duplicate ends/starts cannot
        // synthesize a spurious empty epoch or suppress a valid restart.
        self.current_tick_events.dedup();
        let mut next = self.committed.clone();
        // A closure that starts and ends on the same tick with no prior open closure is
        // an empty epoch [t, t] and must be harmless in every same-tick permutation
        // rather than leaving a phantom active closure when End sorts before Start.
        let has_end = self
            .current_tick_events
            .iter()
            .any(|k| matches!(k, MissionEventKind::SeasonalClosureEnded));
        let has_start = self
            .current_tick_events
            .iter()
            .any(|k| matches!(k, MissionEventKind::SeasonalClosureStarted));
        let has_empty_epoch = self.committed.active_closure.is_none() && has_end && has_start;

        for &ev_kind in &self.current_tick_events {
            match ev_kind {
                MissionEventKind::SeasonalClosureEnded
                | MissionEventKind::SeasonalClosureStarted
                    if has_empty_epoch => {}
                _ => next.apply_event(tick, ev_kind),
            }
        }
        self.current = next;
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CampaignFinish {
    current_tick: Tick,
    seats: BTreeMap<SeatId, SeatSlot>,
    finish_tick: Option<Tick>,
    winners: BTreeSet<Winner>,
}

impl CampaignFinish {
    pub fn new(seats: impl IntoIterator<Item = SeatConfig>) -> Result<Self, ReducerError> {
        let mut seat_map = BTreeMap::new();
        for config in seats {
            if seat_map.contains_key(&config.seat) {
                return Err(ReducerError::DuplicateSeat(config.seat));
            }
            seat_map.insert(config.seat, SeatSlot::new(config));
        }
        if seat_map.is_empty() {
            return Err(ReducerError::EmptySeats);
        }
        Ok(Self {
            current_tick: 0,
            seats: seat_map,
            finish_tick: None,
            winners: BTreeSet::new(),
        })
    }

    pub fn reduce(
        seats: impl IntoIterator<Item = SeatConfig>,
        events: impl IntoIterator<Item = ConfirmedEvent>,
    ) -> Result<Self, ReducerError> {
        let mut reducer = Self::new(seats)?;
        for event in events {
            reducer.apply(event)?;
        }
        Ok(reducer)
    }

    pub fn apply(&mut self, event: ConfirmedEvent) -> Result<(), ReducerError> {
        if event.tick < self.current_tick {
            return Err(ReducerError::NonMonotonicTick {
                current: self.current_tick,
                received: event.tick,
            });
        }
        if !self.seats.contains_key(&event.seat) {
            return Err(ReducerError::UnknownSeat(event.seat));
        }

        if event.tick > self.current_tick {
            // First valid finish wins; advancing past `finish_tick` freezes the outcome
            // while still updating `current_tick` for monotonicity enforcement.
            if self.finish_tick.is_none() {
                for slot in self.seats.values_mut() {
                    slot.commit_tick();
                }
            }
            self.current_tick = event.tick;
        }

        if let Some(done_tick) = self.finish_tick
            && event.tick > done_tick
        {
            return Ok(());
        }

        let slot = self
            .seats
            .get_mut(&event.seat)
            .expect("seat membership checked above");
        slot.apply_on_tick(event.tick, event.kind);

        let winner = Winner {
            seat: slot.current.config.seat,
            species: slot.current.config.species,
        };
        if slot.current.finished_tick == Some(event.tick) {
            self.finish_tick.get_or_insert(event.tick);
            self.winners.insert(winner);
        } else if self.finish_tick == Some(event.tick) {
            self.winners.remove(&winner);
            if self.winners.is_empty() {
                self.finish_tick = None;
            }
        }
        Ok(())
    }

    pub fn outcome(&self) -> FinishOutcome {
        match (self.finish_tick, self.winners.len()) {
            (None, _) | (_, 0) => FinishOutcome::Pending,
            (Some(tick), 1) => FinishOutcome::Victory {
                winner: *self.winners.iter().next().expect("len == 1"),
                tick,
            },
            (Some(tick), _) => FinishOutcome::Tie {
                winners: self.winners.iter().copied().collect(),
                tick,
            },
        }
    }

    /// Returns progress details for `seat` only, safe for that seat's own UI/AI.
    pub fn seat_view(&self, seat: SeatId) -> Option<SeatProgressView> {
        let state = &self.seats.get(&seat)?.current;
        let (completed_capstone_yards, required_capstone_yards) = match state.config.species {
            Species::BlackGarden => (
                state.post_closure_brood_count(),
                BLACK_REQUIRED_ADDITIONAL_YARDS,
            ),
            Species::EuropeanRed => (
                state.red_concurrent_season_yards(),
                RED_REQUIRED_RECOVERY_YARDS,
            ),
        };
        Some(SeatProgressView {
            seat,
            species: state.config.species,
            branch_satisfied: state.branch_satisfied,
            planter_settled: state.planter_settled(),
            closure_traversed: state.qualifying_closure_traversed(),
            busiest_original_entrance_lost: state.busiest_entrance_loss_tick.is_some(),
            completed_capstone_yards,
            required_capstone_yards,
            remaining_obstacle: state.remaining_obstacle(),
            outcome: self.outcome(),
        })
    }

    /// Returns cross-seat status without exposing hidden yard IDs, entrance IDs,
    /// traffic counts, uncompleted branch progress, or private event timing/counts.
    pub fn public_status(&self) -> PublicCampaignStatus {
        let milestones = self
            .seats
            .values()
            .map(|slot| {
                let state = &slot.current;
                PublicSeatMilestone {
                    seat: state.config.seat,
                    species: state.config.species,
                    planter_settled: state.planter_settled(),
                    finished: state.finished_tick.is_some(),
                }
            })
            .collect();
        PublicCampaignStatus {
            outcome: self.outcome(),
            milestones,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const S0: SeatId = SeatId(0);
    const S1: SeatId = SeatId(1);
    const Y0: YardId = YardId(0);
    const Y1: YardId = YardId(1);
    const Y2: YardId = YardId(2);
    const Y3: YardId = YardId(3);
    const Y4: YardId = YardId(4);
    const Y5: YardId = YardId(5);
    const E_MAIN: EntranceId = EntranceId(1);
    const E_DECOY: EntranceId = EntranceId(2);
    const E_OTHER_YARD: EntranceId = EntranceId(3);

    fn ev(tick: Tick, seat: SeatId, kind: MissionEventKind) -> ConfirmedEvent {
        ConfirmedEvent { tick, seat, kind }
    }

    fn black_seat(seat: SeatId, initial_yard: YardId) -> SeatConfig {
        SeatConfig {
            seat,
            species: Species::BlackGarden,
            initial_yard,
        }
    }

    fn red_seat(seat: SeatId, initial_yard: YardId) -> SeatConfig {
        SeatConfig {
            seat,
            species: Species::EuropeanRed,
            initial_yard,
        }
    }

    fn push_deliveries(
        events: &mut Vec<ConfirmedEvent>,
        seat: SeatId,
        yards: &[YardId],
        ticks: &[Tick],
        units: u32,
    ) {
        for &tick in ticks {
            for &yard in yards {
                events.push(ev(
                    tick,
                    seat,
                    MissionEventKind::BroodDelivered { yard, units },
                ));
            }
        }
    }

    #[test]
    fn planter_only_settlement_never_wins_either_path() {
        let black = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::ConcentrateAtChoke,
                    )),
                ),
                ev(
                    20,
                    S0,
                    MissionEventKind::StockpileRecorded {
                        yard: Y0,
                        units: 5_000,
                    },
                ),
                ev(30, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(
                    35,
                    S0,
                    MissionEventKind::StockpileRecorded {
                        yard: Y1,
                        units: 5_000,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(black.outcome(), FinishOutcome::Pending);
        assert!(black.seat_view(S0).unwrap().planter_settled);

        let red = CampaignFinish::reduce(
            [red_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
                ),
                ev(
                    12,
                    S0,
                    MissionEventKind::EntranceOpened {
                        yard: Y0,
                        entrance: E_MAIN,
                    },
                ),
                ev(
                    15,
                    S0,
                    MissionEventKind::EntranceTrafficObserved {
                        yard: Y0,
                        entrance: E_MAIN,
                        worker_trips: 250,
                    },
                ),
                ev(
                    20,
                    S0,
                    MissionEventKind::StockpileRecorded {
                        yard: Y0,
                        units: 5_000,
                    },
                ),
                ev(30, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ],
        )
        .unwrap();
        assert_eq!(red.outcome(), FinishOutcome::Pending);
        assert!(red.seat_view(S0).unwrap().planter_settled);
    }

    #[test]
    fn red_unused_and_low_traffic_decoys_do_not_satisfy_busiest_loss() {
        // Case 1: 0-worker decoy entrance lost.
        let zero_decoy = CampaignFinish::reduce(
            [red_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(
                        RedBranch::LocalEntrances,
                    )),
                ),
                ev(
                    11,
                    S0,
                    MissionEventKind::EntranceOpened {
                        yard: Y0,
                        entrance: E_MAIN,
                    },
                ),
                ev(
                    12,
                    S0,
                    MissionEventKind::EntranceOpened {
                        yard: Y0,
                        entrance: E_DECOY,
                    },
                ),
                ev(
                    15,
                    S0,
                    MissionEventKind::EntranceTrafficObserved {
                        yard: Y0,
                        entrance: E_MAIN,
                        worker_trips: 120,
                    },
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(
                    25,
                    S0,
                    MissionEventKind::EntranceLost {
                        yard: Y0,
                        entrance: E_DECOY,
                    },
                ),
                ev(
                    30,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y0,
                        units: 20,
                    },
                ),
                ev(
                    31,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y1,
                        units: 20,
                    },
                ),
                ev(
                    32,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y2,
                        units: 20,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(zero_decoy.outcome(), FinishOutcome::Pending);
        assert!(
            !zero_decoy
                .seat_view(S0)
                .unwrap()
                .busiest_original_entrance_lost
        );

        // Case 2: lower-traffic decoy entrance lost, plus non-original-yard entrance lost.
        let low_decoy = CampaignFinish::reduce(
            [red_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
                ),
                ev(
                    11,
                    S0,
                    MissionEventKind::EntranceOpened {
                        yard: Y0,
                        entrance: E_MAIN,
                    },
                ),
                ev(
                    12,
                    S0,
                    MissionEventKind::EntranceOpened {
                        yard: Y0,
                        entrance: E_DECOY,
                    },
                ),
                ev(
                    15,
                    S0,
                    MissionEventKind::EntranceTrafficObserved {
                        yard: Y0,
                        entrance: E_MAIN,
                        worker_trips: 120,
                    },
                ),
                ev(
                    16,
                    S0,
                    MissionEventKind::EntranceTrafficObserved {
                        yard: Y0,
                        entrance: E_DECOY,
                        worker_trips: 15,
                    },
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(
                    24,
                    S0,
                    MissionEventKind::EntranceOpened {
                        yard: Y1,
                        entrance: E_OTHER_YARD,
                    },
                ),
                ev(
                    25,
                    S0,
                    MissionEventKind::EntranceLost {
                        yard: Y1,
                        entrance: E_OTHER_YARD,
                    },
                ),
                ev(
                    26,
                    S0,
                    MissionEventKind::EntranceLost {
                        yard: Y0,
                        entrance: E_DECOY,
                    },
                ),
                ev(
                    30,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y0,
                        units: 20,
                    },
                ),
                ev(
                    31,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y1,
                        units: 20,
                    },
                ),
                ev(
                    32,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y2,
                        units: 20,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(low_decoy.outcome(), FinishOutcome::Pending);
        assert!(
            !low_decoy
                .seat_view(S0)
                .unwrap()
                .busiest_original_entrance_lost
        );
    }

    #[test]
    fn repeated_events_and_non_additional_yards_do_not_satisfy_distinct_yards() {
        // Black: repeated brood events in Y2, plus brood in Y0 (initial) and Y1 (planter).
        let black = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::SpreadAcrossSmallSources,
                    )),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y0 }),
                ev(22, S0, MissionEventKind::DaughterProvisioned { yard: Y1 }),
                ev(23, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    31,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y0,
                        new_brood: 10,
                    },
                ),
                ev(
                    32,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y1,
                        new_brood: 10,
                    },
                ),
                ev(
                    33,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 10,
                    },
                ),
                ev(
                    33,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 10,
                    },
                ),
                ev(
                    34,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 10,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(black.outcome(), FinishOutcome::Pending);
        assert_eq!(black.seat_view(S0).unwrap().completed_capstone_yards, 1);

        // Red: repeated brood deliveries across a full season in only Y0 and Y1 after busiest loss.
        let mut red_events = vec![
            ev(
                10,
                S0,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
            ),
            ev(
                11,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                12,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 90,
                },
            ),
            ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ev(
                25,
                S0,
                MissionEventKind::EntranceLost {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                30,
                S0,
                MissionEventKind::BroodDelivered {
                    yard: Y0,
                    units: 10,
                },
            ),
        ];
        push_deliveries(&mut red_events, S0, &[Y0, Y1], &[30, 40, 50, 60], 10);
        let red = CampaignFinish::reduce([red_seat(S0, Y0)], red_events).unwrap();
        assert_eq!(red.outcome(), FinishOutcome::Pending);
        assert_eq!(red.seat_view(S0).unwrap().completed_capstone_yards, 2);
    }

    #[test]
    fn pre_closure_stockpile_and_pre_loss_deliveries_do_not_count() {
        // Black: stockpiles and brood events before closure ends do not satisfy post-closure brood.
        let black = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::ConcentrateAtChoke,
                    )),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(22, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(
                    23,
                    S0,
                    MissionEventKind::StockpileRecorded {
                        yard: Y2,
                        units: 999,
                    },
                ),
                ev(
                    24,
                    S0,
                    MissionEventKind::StockpileRecorded {
                        yard: Y3,
                        units: 999,
                    },
                ),
                ev(
                    25,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 12,
                    },
                ),
                ev(26, S0, MissionEventKind::SeasonalClosureStarted),
                // Mid-closure brood before closure finishes also does not count as post-closure.
                ev(
                    27,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 12,
                    },
                ),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                // Only one yard rears new brood after closure.
                ev(
                    35,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 8,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(black.outcome(), FinishOutcome::Pending);
        assert_eq!(black.seat_view(S0).unwrap().completed_capstone_yards, 1);

        // Daughter yard provisioned only after the closure ended must still traverse a closure.
        let late_provision = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::ConcentrateAtChoke,
                    )),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                ev(32, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(
                    35,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 8,
                    },
                ),
                ev(
                    36,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 8,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(late_provision.outcome(), FinishOutcome::Pending);
        assert_eq!(
            late_provision.seat_view(S0).unwrap().remaining_obstacle,
            RemainingObstacle::BlackSurviveSeasonalClosure
        );

        // Red: deliveries across 3 yards before losing busiest entrance do not count as recovery.
        let mut red_events = vec![
            ev(
                10,
                S0,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::LocalEntrances)),
            ),
            ev(
                11,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                12,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 75,
                },
            ),
            ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
        ];
        push_deliveries(&mut red_events, S0, &[Y0, Y1, Y2], &[21, 25, 29], 30);
        red_events.push(ev(
            30,
            S0,
            MissionEventKind::EntranceLost {
                yard: Y0,
                entrance: E_MAIN,
            },
        ));
        // Post-loss only 2 yards sustain a full season.
        push_deliveries(&mut red_events, S0, &[Y0, Y1], &[31, 41, 51, 61], 10);
        let red = CampaignFinish::reduce([red_seat(S0, Y0)], red_events).unwrap();
        assert_eq!(red.outcome(), FinishOutcome::Pending);
        assert_eq!(red.seat_view(S0).unwrap().completed_capstone_yards, 2);
    }

    #[test]
    fn missing_yard_or_missing_branch_stays_pending() {
        let black_missing_yard = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::ConcentrateAtChoke,
                    )),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    35,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(black_missing_yard.outcome(), FinishOutcome::Pending);
        assert_eq!(
            black_missing_yard.seat_view(S0).unwrap().remaining_obstacle,
            RemainingObstacle::BlackProvisionAdditionalYards { remaining: 1 }
        );

        let black_wrong_branch = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(22, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    35,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ),
                ev(
                    36,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 5,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(black_wrong_branch.outcome(), FinishOutcome::Pending);
        assert_eq!(
            black_wrong_branch.seat_view(S0).unwrap().remaining_obstacle,
            RemainingObstacle::SatisfyBranch
        );

        let mut red_events = vec![
            ev(
                10,
                S0,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::LocalEntrances)),
            ),
            ev(
                11,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                12,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 50,
                },
            ),
            ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ev(
                25,
                S0,
                MissionEventKind::EntranceLost {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
        ];
        push_deliveries(&mut red_events, S0, &[Y0, Y1], &[30, 40, 50, 60], 8);
        let red_missing_yard = CampaignFinish::reduce([red_seat(S0, Y0)], red_events).unwrap();
        assert_eq!(red_missing_yard.outcome(), FinishOutcome::Pending);
        assert_eq!(
            red_missing_yard.seat_view(S0).unwrap().remaining_obstacle,
            RemainingObstacle::RedSustainThreeYardRecovery { remaining_yards: 1 }
        );
    }

    #[test]
    fn both_honest_wins_succeed() {
        let black = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::SpreadAcrossSmallSources,
                    )),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(22, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(23, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    35,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 4,
                    },
                ),
                ev(
                    42,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 6,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(
            black.outcome(),
            FinishOutcome::Victory {
                winner: Winner {
                    seat: S0,
                    species: Species::BlackGarden,
                },
                tick: 42,
            }
        );
        assert_eq!(
            black.seat_view(S0).unwrap().remaining_obstacle,
            RemainingObstacle::Completed
        );

        let mut red_events = vec![
            ev(
                10,
                S1,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
            ),
            ev(
                11,
                S1,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                12,
                S1,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_DECOY,
                },
            ),
            ev(
                15,
                S1,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 100,
                },
            ),
            ev(
                16,
                S1,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_DECOY,
                    worker_trips: 25,
                },
            ),
            ev(20, S1, MissionEventKind::PlanterSettled { yard: Y1 }),
            // Losing the decoy first leaves busiest entrance intact.
            ev(
                22,
                S1,
                MissionEventKind::EntranceLost {
                    yard: Y0,
                    entrance: E_DECOY,
                },
            ),
            ev(
                28,
                S1,
                MissionEventKind::EntranceLost {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
        ];
        push_deliveries(&mut red_events, S1, &[Y0, Y1, Y2], &[30, 40, 50, 60], 12);
        let red = CampaignFinish::reduce([red_seat(S1, Y0)], red_events).unwrap();
        assert_eq!(
            red.outcome(),
            FinishOutcome::Victory {
                winner: Winner {
                    seat: S1,
                    species: Species::EuropeanRed,
                },
                tick: 60,
            }
        );
        assert_eq!(
            red.seat_view(S1).unwrap().remaining_obstacle,
            RemainingObstacle::Completed
        );
    }

    #[test]
    fn same_tick_tie_shares_victory_independent_of_event_order() {
        let setup = [black_seat(S0, Y0), red_seat(S1, Y3)];
        let mut base_events = vec![
            ev(
                10,
                S0,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                    BlackBranch::ConcentrateAtChoke,
                )),
            ),
            ev(
                10,
                S1,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::LocalEntrances)),
            ),
            ev(
                12,
                S1,
                MissionEventKind::EntranceOpened {
                    yard: Y3,
                    entrance: E_MAIN,
                },
            ),
            ev(
                15,
                S1,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y3,
                    entrance: E_MAIN,
                    worker_trips: 60,
                },
            ),
            ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ev(20, S1, MissionEventKind::PlanterSettled { yard: Y4 }),
            ev(22, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
            ev(23, S0, MissionEventKind::DaughterProvisioned { yard: Y5 }),
            ev(25, S0, MissionEventKind::SeasonalClosureStarted),
            ev(
                25,
                S1,
                MissionEventKind::EntranceLost {
                    yard: Y3,
                    entrance: E_MAIN,
                },
            ),
            ev(30, S0, MissionEventKind::SeasonalClosureEnded),
            ev(
                32,
                S0,
                MissionEventKind::BroodReared {
                    yard: Y2,
                    new_brood: 5,
                },
            ),
        ];
        push_deliveries(&mut base_events, S1, &[Y3, Y4, Y5], &[35, 45, 55], 10);
        push_deliveries(&mut base_events, S1, &[Y3, Y4], &[65], 10);

        let mut forward = base_events.clone();
        forward.push(ev(
            65,
            S0,
            MissionEventKind::BroodReared {
                yard: Y5,
                new_brood: 5,
            },
        ));
        forward.push(ev(
            65,
            S1,
            MissionEventKind::BroodDelivered {
                yard: Y5,
                units: 10,
            },
        ));

        let mut reversed_final_tick = base_events.clone();
        reversed_final_tick.push(ev(
            65,
            S1,
            MissionEventKind::BroodDelivered {
                yard: Y5,
                units: 10,
            },
        ));
        reversed_final_tick.push(ev(
            65,
            S0,
            MissionEventKind::BroodReared {
                yard: Y5,
                new_brood: 5,
            },
        ));

        let expected = FinishOutcome::Tie {
            winners: vec![
                Winner {
                    seat: S0,
                    species: Species::BlackGarden,
                },
                Winner {
                    seat: S1,
                    species: Species::EuropeanRed,
                },
            ],
            tick: 65,
        };
        assert_eq!(
            CampaignFinish::reduce(setup, forward).unwrap().outcome(),
            expected
        );
        assert_eq!(
            CampaignFinish::reduce(setup, reversed_final_tick)
                .unwrap()
                .outcome(),
            expected
        );

        // If S1 finishes one tick later (66 instead of 65), S0 wins outright.
        let mut s0_first = base_events;
        s0_first.push(ev(
            65,
            S0,
            MissionEventKind::BroodReared {
                yard: Y5,
                new_brood: 5,
            },
        ));
        s0_first.push(ev(
            66,
            S1,
            MissionEventKind::BroodDelivered {
                yard: Y5,
                units: 10,
            },
        ));
        assert_eq!(
            CampaignFinish::reduce(setup, s0_first).unwrap().outcome(),
            FinishOutcome::Victory {
                winner: Winner {
                    seat: S0,
                    species: Species::BlackGarden,
                },
                tick: 65,
            }
        );
    }

    #[test]
    fn non_monotonic_tick_is_rejected() {
        let mut finish = CampaignFinish::new([black_seat(S0, Y0)]).unwrap();
        finish
            .apply(ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }))
            .unwrap();
        assert_eq!(
            finish.apply(ev(10, S0, MissionEventKind::SeasonalClosureStarted)),
            Err(ReducerError::NonMonotonicTick {
                current: 20,
                received: 10,
            })
        );
    }

    #[test]
    fn public_status_hides_rival_locations_and_private_yard_progress() {
        let world_a = CampaignFinish::reduce(
            [black_seat(S0, Y0), red_seat(S1, Y3)],
            [
                ev(
                    10,
                    S1,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
                ),
                ev(
                    11,
                    S1,
                    MissionEventKind::EntranceOpened {
                        yard: Y3,
                        entrance: EntranceId(11),
                    },
                ),
                ev(
                    12,
                    S1,
                    MissionEventKind::EntranceTrafficObserved {
                        yard: Y3,
                        entrance: EntranceId(11),
                        worker_trips: 40,
                    },
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(20, S1, MissionEventKind::PlanterSettled { yard: Y4 }),
                ev(
                    25,
                    S1,
                    MissionEventKind::EntranceLost {
                        yard: Y3,
                        entrance: EntranceId(11),
                    },
                ),
                ev(
                    30,
                    S1,
                    MissionEventKind::BroodDelivered {
                        yard: Y3,
                        units: 10,
                    },
                ),
            ],
        )
        .unwrap();

        // Rival S1 is at completely different yard/entrance IDs and has 2 recovery yards instead of 1.
        let world_b = CampaignFinish::reduce(
            [black_seat(S0, Y0), red_seat(S1, YardId(99))],
            [
                ev(
                    10,
                    S1,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(
                        RedBranch::LocalEntrances,
                    )),
                ),
                ev(
                    11,
                    S1,
                    MissionEventKind::EntranceOpened {
                        yard: YardId(99),
                        entrance: EntranceId(77),
                    },
                ),
                ev(
                    12,
                    S1,
                    MissionEventKind::EntranceTrafficObserved {
                        yard: YardId(99),
                        entrance: EntranceId(77),
                        worker_trips: 900,
                    },
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(
                    20,
                    S1,
                    MissionEventKind::PlanterSettled { yard: YardId(88) },
                ),
                ev(
                    25,
                    S1,
                    MissionEventKind::EntranceLost {
                        yard: YardId(99),
                        entrance: EntranceId(77),
                    },
                ),
                ev(
                    28,
                    S1,
                    MissionEventKind::BroodDelivered {
                        yard: YardId(99),
                        units: 10,
                    },
                ),
                ev(
                    30,
                    S1,
                    MissionEventKind::BroodDelivered {
                        yard: YardId(88),
                        units: 10,
                    },
                ),
            ],
        )
        .unwrap();

        assert_eq!(world_a.public_status(), world_b.public_status());
        assert_eq!(world_a.seat_view(S0), world_b.seat_view(S0));
    }

    #[test]
    fn public_status_ignores_unequal_private_event_counts_and_ticks() {
        let setup = [black_seat(S0, Y0), red_seat(S1, Y3)];

        // World A: matched public milestones (both seats settle planters at tick 20),
        // minimal private rival activity (1 event at tick 10).
        let world_a = CampaignFinish::reduce(
            setup,
            [
                ev(
                    10,
                    S1,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(20, S1, MissionEventKind::PlanterSettled { yard: Y4 }),
            ],
        )
        .unwrap();

        // World B: identical public milestones, but rival S1 generates many private events
        // extending to a much later tick (tick 42).
        let world_b = CampaignFinish::reduce(
            setup,
            [
                ev(
                    10,
                    S1,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(
                        RedBranch::LocalEntrances,
                    )),
                ),
                ev(
                    11,
                    S1,
                    MissionEventKind::EntranceOpened {
                        yard: Y3,
                        entrance: E_MAIN,
                    },
                ),
                ev(
                    12,
                    S1,
                    MissionEventKind::EntranceTrafficObserved {
                        yard: Y3,
                        entrance: E_MAIN,
                        worker_trips: 75,
                    },
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(20, S1, MissionEventKind::PlanterSettled { yard: Y4 }),
                ev(
                    25,
                    S1,
                    MissionEventKind::EntranceLost {
                        yard: Y3,
                        entrance: E_MAIN,
                    },
                ),
                ev(
                    30,
                    S1,
                    MissionEventKind::BroodDelivered {
                        yard: Y3,
                        units: 10,
                    },
                ),
                ev(
                    35,
                    S1,
                    MissionEventKind::EntranceTrafficObserved {
                        yard: Y3,
                        entrance: E_DECOY,
                        worker_trips: 15,
                    },
                ),
                ev(
                    42,
                    S1,
                    MissionEventKind::BroodDelivered {
                        yard: Y4,
                        units: 12,
                    },
                ),
            ],
        )
        .unwrap();

        // World C: zero private rival events after matched public milestones, plus a lone
        // private rival event at tick 99.
        let world_c = CampaignFinish::reduce(
            setup,
            [
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(20, S1, MissionEventKind::PlanterSettled { yard: Y4 }),
                ev(
                    99,
                    S1,
                    MissionEventKind::StockpileRecorded {
                        yard: Y3,
                        units: 500,
                    },
                ),
            ],
        )
        .unwrap();

        assert_eq!(world_a.public_status(), world_b.public_status());
        assert_eq!(world_b.public_status(), world_c.public_status());
        assert_eq!(world_a.seat_view(S0), world_b.seat_view(S0));
        assert_eq!(world_b.seat_view(S0), world_c.seat_view(S0));
    }

    #[test]
    fn red_duplicate_traffic_snapshot_does_not_inflate_decoy_past_busiest() {
        // Exact scenario from review: E_MAIN has 100 trips, E_DECOY reports 60 trips twice.
        let mut events = vec![
            ev(
                10,
                S0,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
            ),
            ev(
                11,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                12,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_DECOY,
                },
            ),
            ev(
                15,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 100,
                },
            ),
            ev(
                16,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_DECOY,
                    worker_trips: 60,
                },
            ),
            // Duplicate 60-trip report on same and later ticks must be idempotent.
            ev(
                16,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_DECOY,
                    worker_trips: 60,
                },
            ),
            ev(
                17,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_DECOY,
                    worker_trips: 60,
                },
            ),
            ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ev(
                25,
                S0,
                MissionEventKind::EntranceLost {
                    yard: Y0,
                    entrance: E_DECOY,
                },
            ),
        ];
        push_deliveries(&mut events, S0, &[Y0, Y1, Y2], &[30, 40, 50, 60], 10);

        let decoy_lost = CampaignFinish::reduce([red_seat(S0, Y0)], events).unwrap();
        assert_eq!(decoy_lost.outcome(), FinishOutcome::Pending);
        assert!(
            !decoy_lost
                .seat_view(S0)
                .unwrap()
                .busiest_original_entrance_lost
        );

        // Conversely, when a newer snapshot legitimately shifts traffic so E_DECOY becomes
        // busier (E_MAIN drops from 100 to 30 while E_DECOY rises to 60), losing E_DECOY counts.
        let mut shifted_events = vec![
            ev(
                10,
                S0,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::LocalEntrances)),
            ),
            ev(
                11,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                12,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_DECOY,
                },
            ),
            ev(
                15,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 100,
                },
            ),
            ev(
                18,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 30,
                },
            ),
            ev(
                18,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_DECOY,
                    worker_trips: 60,
                },
            ),
            ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ev(
                25,
                S0,
                MissionEventKind::EntranceLost {
                    yard: Y0,
                    entrance: E_DECOY,
                },
            ),
        ];
        push_deliveries(
            &mut shifted_events,
            S0,
            &[Y0, Y1, Y2],
            &[30, 40, 50, 60],
            10,
        );

        let shifted = CampaignFinish::reduce([red_seat(S0, Y0)], shifted_events).unwrap();
        assert_eq!(
            shifted.outcome(),
            FinishOutcome::Victory {
                winner: Winner {
                    seat: S0,
                    species: Species::EuropeanRed,
                },
                tick: 60,
            }
        );
    }

    #[test]
    fn red_burst_and_gapped_deliveries_fail_while_sustained_season_succeeds() {
        let base = vec![
            ev(
                10,
                S0,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
            ),
            ev(
                11,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                12,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 100,
                },
            ),
            ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ev(
                25,
                S0,
                MissionEventKind::EntranceLost {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
        ];

        // 1. One unit at each of three yards on the loss tick itself must fail.
        let mut loss_tick_burst = base.clone();
        push_deliveries(&mut loss_tick_burst, S0, &[Y0, Y1, Y2], &[25], 1);
        let res_loss_burst = CampaignFinish::reduce([red_seat(S0, Y0)], loss_tick_burst).unwrap();
        assert_eq!(res_loss_burst.outcome(), FinishOutcome::Pending);
        assert_eq!(
            res_loss_burst
                .seat_view(S0)
                .unwrap()
                .completed_capstone_yards,
            0
        );

        // 2. Short post-loss burst (< RED_SEASON_TICKS) must fail.
        let mut short_burst = base.clone();
        push_deliveries(
            &mut short_burst,
            S0,
            &[Y0, Y1, Y2],
            &[26, 27, 28, 29, 30],
            50,
        );
        let res_short = CampaignFinish::reduce([red_seat(S0, Y0)], short_burst).unwrap();
        assert_eq!(res_short.outcome(), FinishOutcome::Pending);

        // 3. Bookend deliveries at start and end of season with gap > RED_MAX_DELIVERY_GAP fail.
        let mut gapped = base.clone();
        push_deliveries(
            &mut gapped,
            S0,
            &[Y0, Y1, Y2],
            &[26, 26 + RED_SEASON_TICKS],
            10,
        );
        let res_gapped = CampaignFinish::reduce([red_seat(S0, Y0)], gapped).unwrap();
        assert_eq!(res_gapped.outcome(), FinishOutcome::Pending);

        // 4. Staggered non-overlapping 30-tick yard runs must fail.
        let mut staggered = base.clone();
        push_deliveries(&mut staggered, S0, &[Y0], &[30, 40, 50, 60], 10);
        push_deliveries(&mut staggered, S0, &[Y1], &[65, 75, 85, 95], 10);
        push_deliveries(&mut staggered, S0, &[Y2], &[100, 110, 120, 130], 10);
        let res_staggered = CampaignFinish::reduce([red_seat(S0, Y0)], staggered).unwrap();
        assert_eq!(res_staggered.outcome(), FinishOutcome::Pending);

        // 5. Y2 interrupted mid-season recovers and sustains a full concurrent season -> succeeds.
        let mut recovered = base;
        push_deliveries(&mut recovered, S0, &[Y0, Y1, Y2], &[30], 10);
        // Y2 drops out across 40..59 (gap > 10), then resumes [60, 70, 80, 90].
        push_deliveries(&mut recovered, S0, &[Y0, Y1], &[40, 50], 10);
        push_deliveries(&mut recovered, S0, &[Y0, Y1, Y2], &[60, 70, 80, 90], 10);
        let res_recovered = CampaignFinish::reduce([red_seat(S0, Y0)], recovered).unwrap();
        assert_eq!(
            res_recovered.outcome(),
            FinishOutcome::Victory {
                winner: Winner {
                    seat: S0,
                    species: Species::EuropeanRed,
                },
                tick: 90,
            }
        );
    }

    #[test]
    fn black_cannot_combine_yards_from_different_closures_or_zero_tick_closure() {
        // Exact counterexample from review:
        // Provision Y2, end closure A, rear in Y2, provision Y3, end closure B, rear only in Y3.
        let mixed_closures = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::ConcentrateAtChoke,
                    )),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    32,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ),
                ev(35, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(40, S0, MissionEventKind::SeasonalClosureStarted),
                ev(45, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    50,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 5,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(mixed_closures.outcome(), FinishOutcome::Pending);
        assert_eq!(
            mixed_closures
                .seat_view(S0)
                .unwrap()
                .completed_capstone_yards,
            1
        );
        assert_eq!(
            mixed_closures.seat_view(S0).unwrap().remaining_obstacle,
            RemainingObstacle::BlackRearPostClosureBrood { remaining_yards: 1 }
        );

        // Even if both Y2 and Y3 were provisioned before Closure A, rearing Y2 after A
        // and Y3 only after B does not satisfy either closure.
        let split_brood_across_closures = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::SpreadAcrossSmallSources,
                    )),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(22, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    32,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ),
                ev(40, S0, MissionEventKind::SeasonalClosureStarted),
                ev(45, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    50,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 5,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(
            split_brood_across_closures.outcome(),
            FinishOutcome::Pending
        );
        assert_eq!(
            split_brood_across_closures
                .seat_view(S0)
                .unwrap()
                .completed_capstone_yards,
            1
        );

        // Zero-tick closure (start and end on the same tick) must not qualify.
        let zero_tick_closure = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::ConcentrateAtChoke,
                    )),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(22, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(25, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    30,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ),
                ev(
                    31,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 5,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(zero_tick_closure.outcome(), FinishOutcome::Pending);
        assert!(!zero_tick_closure.seat_view(S0).unwrap().closure_traversed);

        // Mid-closure provisioning (after start, before end) does not qualify for that closure.
        let mid_closure_provision = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::ConcentrateAtChoke,
                    )),
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(27, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    35,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ),
                ev(
                    36,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 5,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(mid_closure_provision.outcome(), FinishOutcome::Pending);
        assert!(
            !mid_closure_provision
                .seat_view(S0)
                .unwrap()
                .closure_traversed
        );
    }

    fn all_permutations<T: Clone>(items: &[T]) -> Vec<Vec<T>> {
        fn heap<T: Clone>(k: usize, buf: &mut [T], out: &mut Vec<Vec<T>>) {
            if k == 1 {
                out.push(buf.to_vec());
                return;
            }
            for i in 0..k {
                heap(k - 1, buf, out);
                if k.is_multiple_of(2) {
                    buf.swap(i, k - 1);
                } else {
                    buf.swap(0, k - 1);
                }
            }
        }
        let mut out = Vec::new();
        let mut buf = items.to_vec();
        if !buf.is_empty() {
            heap(buf.len(), &mut buf, &mut out);
        }
        out
    }

    #[test]
    fn same_tick_permutations_produce_identical_outcomes() {
        // Red: on tick 25, E_DECOY (60) is lost, E_MAIN (100) is observed, and PlanterSettled
        // + BranchSatisfied arrive on the same tick. Regardless of order, E_DECOY must NOT
        // be called busiest.
        let red_tick25 = vec![
            ev(
                25,
                S0,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::SingleHub)),
            ),
            ev(25, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ev(
                25,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                25,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 100,
                },
            ),
            ev(
                25,
                S0,
                MissionEventKind::EntranceLost {
                    yard: Y0,
                    entrance: E_DECOY,
                },
            ),
        ];
        let red_setup = [
            ev(
                10,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_DECOY,
                },
            ),
            ev(
                12,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_DECOY,
                    worker_trips: 60,
                },
            ),
        ];
        for perm in all_permutations(&red_tick25) {
            let mut events = red_setup.clone().to_vec();
            events.extend(perm);
            push_deliveries(&mut events, S0, &[Y0, Y1, Y2], &[30, 40, 50, 60], 10);
            let res = CampaignFinish::reduce([red_seat(S0, Y0)], events).unwrap();
            assert_eq!(res.outcome(), FinishOutcome::Pending);
            assert!(!res.seat_view(S0).unwrap().busiest_original_entrance_lost);
        }

        // Black: same-tick prerequisite + provision + closure start on tick 20, and same-tick
        // closure end + brood reared on tick 30 must agree across all permutations.
        let black_tick20 = vec![
            ev(
                20,
                S0,
                MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                    BlackBranch::ConcentrateAtChoke,
                )),
            ),
            ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ev(20, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
            ev(20, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
            ev(20, S0, MissionEventKind::SeasonalClosureStarted),
        ];
        let black_tick30 = vec![
            ev(30, S0, MissionEventKind::SeasonalClosureEnded),
            ev(
                30,
                S0,
                MissionEventKind::BroodReared {
                    yard: Y2,
                    new_brood: 5,
                },
            ),
            ev(
                30,
                S0,
                MissionEventKind::BroodReared {
                    yard: Y3,
                    new_brood: 5,
                },
            ),
        ];
        let expected_black = FinishOutcome::Victory {
            winner: Winner {
                seat: S0,
                species: Species::BlackGarden,
            },
            tick: 30,
        };
        for p20 in all_permutations(&black_tick20) {
            let mut events = p20;
            events.extend(black_tick30.clone());
            let res = CampaignFinish::reduce([black_seat(S0, Y0)], events).unwrap();
            assert_eq!(res.outcome(), expected_black);
        }
        for p30 in all_permutations(&black_tick30) {
            let mut events = black_tick20.clone();
            events.extend(p30);
            let res = CampaignFinish::reduce([black_seat(S0, Y0)], events).unwrap();
            assert_eq!(res.outcome(), expected_black);
        }
    }

    #[test]
    fn missing_branch_supplied_after_claimed_recovery_does_not_win() {
        // Black: recovery steps occur without BranchSatisfied; supplying the branch at tick 50
        // cannot retroactively award victory.
        let black = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(22, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(25, S0, MissionEventKind::SeasonalClosureStarted),
                ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    35,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ),
                ev(
                    42,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 5,
                    },
                ),
                ev(
                    50,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::ConcentrateAtChoke,
                    )),
                ),
            ],
        )
        .unwrap();
        assert_eq!(black.outcome(), FinishOutcome::Pending);
        assert_eq!(
            black.seat_view(S0).unwrap().remaining_obstacle,
            RemainingObstacle::BlackProvisionAdditionalYards { remaining: 2 }
        );

        // Red: entrance loss and full seasonal deliveries occur before BranchSatisfied;
        // supplying the branch at tick 70 cannot retroactively award victory.
        let mut red_events = vec![
            ev(
                11,
                S0,
                MissionEventKind::EntranceOpened {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
            ev(
                12,
                S0,
                MissionEventKind::EntranceTrafficObserved {
                    yard: Y0,
                    entrance: E_MAIN,
                    worker_trips: 100,
                },
            ),
            ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
            ev(
                25,
                S0,
                MissionEventKind::EntranceLost {
                    yard: Y0,
                    entrance: E_MAIN,
                },
            ),
        ];
        push_deliveries(&mut red_events, S0, &[Y0, Y1, Y2], &[30, 40, 50, 60], 10);
        red_events.push(ev(
            70,
            S0,
            MissionEventKind::BranchSatisfied(SatisfiedBranch::Red(RedBranch::LocalEntrances)),
        ));
        let red = CampaignFinish::reduce([red_seat(S0, Y0)], red_events).unwrap();
        assert_eq!(red.outcome(), FinishOutcome::Pending);
        assert!(!red.seat_view(S0).unwrap().busiest_original_entrance_lost);
        assert_eq!(
            red.seat_view(S0).unwrap().remaining_obstacle,
            RemainingObstacle::RedLoseBusiestOriginalEntrance
        );
    }

    #[test]
    fn zero_length_closure_recovery_succeeds_across_both_permutations() {
        // Exact counterexample from review:
        // Prerequisites, provision Y2 at 21, zero-length closure (End + Start at 25 in either
        // order), provision Y3 at 26, start at 30, end at 40, rear in both at 41.
        for tick25_pair in [
            [
                MissionEventKind::SeasonalClosureEnded,
                MissionEventKind::SeasonalClosureStarted,
            ],
            [
                MissionEventKind::SeasonalClosureStarted,
                MissionEventKind::SeasonalClosureEnded,
            ],
        ] {
            let mut finish = CampaignFinish::reduce(
                [black_seat(S0, Y0)],
                [
                    ev(
                        10,
                        S0,
                        MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                            BlackBranch::ConcentrateAtChoke,
                        )),
                    ),
                    ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                    ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                    ev(25, S0, tick25_pair[0]),
                    ev(25, S0, tick25_pair[1]),
                ],
            )
            .unwrap();

            assert_eq!(finish.outcome(), FinishOutcome::Pending);
            let mid_view = finish.seat_view(S0).unwrap();
            assert!(!mid_view.closure_traversed);
            assert_eq!(
                mid_view.remaining_obstacle,
                RemainingObstacle::BlackProvisionAdditionalYards { remaining: 1 }
            );

            for event in [
                ev(26, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(30, S0, MissionEventKind::SeasonalClosureStarted),
                ev(40, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    41,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ),
                ev(
                    41,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 5,
                    },
                ),
            ] {
                finish.apply(event).unwrap();
            }

            assert_eq!(
                finish.outcome(),
                FinishOutcome::Victory {
                    winner: Winner {
                        seat: S0,
                        species: Species::BlackGarden,
                    },
                    tick: 41,
                }
            );
            assert_eq!(
                finish.seat_view(S0).unwrap().remaining_obstacle,
                RemainingObstacle::Completed
            );
        }

        // Empty epoch [25, 25] is also harmless to an already-completed prior closure [15, 20].
        for tick25_pair in [
            [
                MissionEventKind::SeasonalClosureEnded,
                MissionEventKind::SeasonalClosureStarted,
            ],
            [
                MissionEventKind::SeasonalClosureStarted,
                MissionEventKind::SeasonalClosureEnded,
            ],
        ] {
            let res = CampaignFinish::reduce(
                [black_seat(S0, Y0)],
                [
                    ev(
                        10,
                        S0,
                        MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                            BlackBranch::SpreadAcrossSmallSources,
                        )),
                    ),
                    ev(12, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                    ev(13, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                    ev(14, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                    ev(15, S0, MissionEventKind::SeasonalClosureStarted),
                    ev(20, S0, MissionEventKind::SeasonalClosureEnded),
                    ev(
                        22,
                        S0,
                        MissionEventKind::BroodReared {
                            yard: Y2,
                            new_brood: 4,
                        },
                    ),
                    ev(25, S0, tick25_pair[0]),
                    ev(25, S0, tick25_pair[1]),
                    ev(
                        28,
                        S0,
                        MissionEventKind::BroodReared {
                            yard: Y3,
                            new_brood: 4,
                        },
                    ),
                ],
            )
            .unwrap();
            assert_eq!(
                res.outcome(),
                FinishOutcome::Victory {
                    winner: Winner {
                        seat: S0,
                        species: Species::BlackGarden,
                    },
                    tick: 28,
                }
            );
        }

        // Contrast: when a prior closure [15, ...] IS already open, End + Start on tick 25
        // closes [15, 25] and starts [25, ...] in either same-tick permutation.
        for tick25_pair in [
            [
                MissionEventKind::SeasonalClosureEnded,
                MissionEventKind::SeasonalClosureStarted,
            ],
            [
                MissionEventKind::SeasonalClosureStarted,
                MissionEventKind::SeasonalClosureEnded,
            ],
        ] {
            let res = CampaignFinish::reduce(
                [black_seat(S0, Y0)],
                [
                    ev(
                        10,
                        S0,
                        MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                            BlackBranch::ConcentrateAtChoke,
                        )),
                    ),
                    ev(12, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                    ev(13, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                    ev(15, S0, MissionEventKind::SeasonalClosureStarted),
                    ev(20, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                    ev(25, S0, tick25_pair[0]),
                    ev(25, S0, tick25_pair[1]),
                    ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                    ev(
                        31,
                        S0,
                        MissionEventKind::BroodReared {
                            yard: Y2,
                            new_brood: 5,
                        },
                    ),
                    ev(
                        31,
                        S0,
                        MissionEventKind::BroodReared {
                            yard: Y3,
                            new_brood: 5,
                        },
                    ),
                ],
            )
            .unwrap();
            assert_eq!(
                res.outcome(),
                FinishOutcome::Victory {
                    winner: Winner {
                        seat: S0,
                        species: Species::BlackGarden,
                    },
                    tick: 31,
                }
            );
        }
    }

    #[test]
    fn duplicate_same_tick_closure_markers_preserve_restart_and_empty_epoch_semantics() {
        let duplicated_pairs: &[&[MissionEventKind]] = &[
            &[
                MissionEventKind::SeasonalClosureEnded,
                MissionEventKind::SeasonalClosureEnded,
                MissionEventKind::SeasonalClosureStarted,
            ],
            &[
                MissionEventKind::SeasonalClosureEnded,
                MissionEventKind::SeasonalClosureStarted,
                MissionEventKind::SeasonalClosureStarted,
            ],
            &[
                MissionEventKind::SeasonalClosureEnded,
                MissionEventKind::SeasonalClosureEnded,
                MissionEventKind::SeasonalClosureStarted,
                MissionEventKind::SeasonalClosureStarted,
            ],
        ];

        // 1. Review counterexample & all permutations with duplicated markers:
        // Prerequisites + Y2 & Y3 provisioned, start closure at 15, end + restart at 25
        // (with End and/or Start duplicated in any same-tick order), both brood at 26.
        // Must remain Pending without awarding premature victory, and the next real
        // closure end at 30 + brood at 31 must complete Black victory.
        for markers in duplicated_pairs {
            for perm in all_permutations(markers) {
                let mut events = vec![
                    ev(
                        10,
                        S0,
                        MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                            BlackBranch::ConcentrateAtChoke,
                        )),
                    ),
                    ev(12, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                    ev(13, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                    ev(14, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                    ev(15, S0, MissionEventKind::SeasonalClosureStarted),
                ];
                for &kind in &perm {
                    events.push(ev(25, S0, kind));
                }
                events.push(ev(
                    26,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ));
                events.push(ev(
                    26,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 5,
                    },
                ));

                let mut finish = CampaignFinish::reduce([black_seat(S0, Y0)], events).unwrap();
                assert_eq!(finish.outcome(), FinishOutcome::Pending);
                let mid_view = finish.seat_view(S0).unwrap();
                assert!(!mid_view.closure_traversed);
                assert_eq!(
                    mid_view.remaining_obstacle,
                    RemainingObstacle::BlackSurviveSeasonalClosure
                );

                for next_ev in [
                    ev(30, S0, MissionEventKind::SeasonalClosureEnded),
                    ev(
                        31,
                        S0,
                        MissionEventKind::BroodReared {
                            yard: Y2,
                            new_brood: 5,
                        },
                    ),
                    ev(
                        31,
                        S0,
                        MissionEventKind::BroodReared {
                            yard: Y3,
                            new_brood: 5,
                        },
                    ),
                ] {
                    finish.apply(next_ev).unwrap();
                }
                assert_eq!(
                    finish.outcome(),
                    FinishOutcome::Victory {
                        winner: Winner {
                            seat: S0,
                            species: Species::BlackGarden,
                        },
                        tick: 31,
                    }
                );
                assert_eq!(
                    finish.seat_view(S0).unwrap().remaining_obstacle,
                    RemainingObstacle::Completed
                );
            }
        }

        // 2. Without a prior open closure, duplicated End/Start markers on tick 25 still
        // collapse to a harmless empty epoch [25, 25] across all permutations.
        for markers in duplicated_pairs {
            for perm in all_permutations(markers) {
                let mut events = vec![
                    ev(
                        10,
                        S0,
                        MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                            BlackBranch::SpreadAcrossSmallSources,
                        )),
                    ),
                    ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                    ev(21, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ];
                for &kind in &perm {
                    events.push(ev(25, S0, kind));
                }
                let mut finish = CampaignFinish::reduce([black_seat(S0, Y0)], events).unwrap();
                assert_eq!(finish.outcome(), FinishOutcome::Pending);
                assert!(!finish.seat_view(S0).unwrap().closure_traversed);
                assert_eq!(
                    finish.seat_view(S0).unwrap().remaining_obstacle,
                    RemainingObstacle::BlackProvisionAdditionalYards { remaining: 1 }
                );

                for next_ev in [
                    ev(26, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                    ev(30, S0, MissionEventKind::SeasonalClosureStarted),
                    ev(40, S0, MissionEventKind::SeasonalClosureEnded),
                    ev(
                        41,
                        S0,
                        MissionEventKind::BroodReared {
                            yard: Y2,
                            new_brood: 5,
                        },
                    ),
                    ev(
                        41,
                        S0,
                        MissionEventKind::BroodReared {
                            yard: Y3,
                            new_brood: 5,
                        },
                    ),
                ] {
                    finish.apply(next_ev).unwrap();
                }
                assert_eq!(
                    finish.outcome(),
                    FinishOutcome::Victory {
                        winner: Winner {
                            seat: S0,
                            species: Species::BlackGarden,
                        },
                        tick: 41,
                    }
                );
            }
        }

        // 3. Duplicate single closure markers (Start+Start or End+End) remain idempotent.
        let dup_single = CampaignFinish::reduce(
            [black_seat(S0, Y0)],
            [
                ev(
                    10,
                    S0,
                    MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                        BlackBranch::ConcentrateAtChoke,
                    )),
                ),
                ev(12, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(13, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                ev(14, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                ev(15, S0, MissionEventKind::SeasonalClosureStarted),
                ev(15, S0, MissionEventKind::SeasonalClosureStarted),
                ev(25, S0, MissionEventKind::SeasonalClosureEnded),
                ev(25, S0, MissionEventKind::SeasonalClosureEnded),
                ev(
                    26,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y2,
                        new_brood: 5,
                    },
                ),
                ev(
                    26,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 5,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(
            dup_single.outcome(),
            FinishOutcome::Victory {
                winner: Winner {
                    seat: S0,
                    species: Species::BlackGarden,
                },
                tick: 26,
            }
        );

        // 4. Duplicated empty-epoch markers at tick 25 also leave an already-completed
        // prior closure [15, 20] intact across all permutations.
        for markers in duplicated_pairs {
            for perm in all_permutations(markers) {
                let mut events = vec![
                    ev(
                        10,
                        S0,
                        MissionEventKind::BranchSatisfied(SatisfiedBranch::Black(
                            BlackBranch::SpreadAcrossSmallSources,
                        )),
                    ),
                    ev(12, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                    ev(13, S0, MissionEventKind::DaughterProvisioned { yard: Y2 }),
                    ev(14, S0, MissionEventKind::DaughterProvisioned { yard: Y3 }),
                    ev(15, S0, MissionEventKind::SeasonalClosureStarted),
                    ev(20, S0, MissionEventKind::SeasonalClosureEnded),
                    ev(
                        22,
                        S0,
                        MissionEventKind::BroodReared {
                            yard: Y2,
                            new_brood: 4,
                        },
                    ),
                ];
                for &kind in &perm {
                    events.push(ev(25, S0, kind));
                }
                events.push(ev(
                    28,
                    S0,
                    MissionEventKind::BroodReared {
                        yard: Y3,
                        new_brood: 4,
                    },
                ));
                let res = CampaignFinish::reduce([black_seat(S0, Y0)], events).unwrap();
                assert_eq!(
                    res.outcome(),
                    FinishOutcome::Victory {
                        winner: Winner {
                            seat: S0,
                            species: Species::BlackGarden,
                        },
                        tick: 28,
                    }
                );
            }
        }
    }
}
