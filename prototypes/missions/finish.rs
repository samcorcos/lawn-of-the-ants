//! Deterministic starter campaign victory reducer (*Lasius niger* and *Myrmica rubra*).
//!
//! Enforces the regional capstone rules from `docs/design.md` and `#32` over a stream
//! of confirmed mission events without inventing live species stats or movement rules:
//!
//! - **First planter is never a campaign win:** `PlanterSettled` unlocks post-planter
//!   progression as a milestone and leaves campaign victory `Pending`.
//! - **Black path (*Lasius niger* — The living highway):** Requires a satisfied Black
//!   branch, first planter settlement, daughter nests provisioned in two distinct
//!   additional yards (excluding both the initial yard and planter yard), survival
//!   across a post-planter seasonal route closure (`SeasonalClosureStarted` followed by
//!   `SeasonalClosureEnded`), and new brood reared (`new_brood > 0`) in both distinct
//!   additional yards after the closure ends. Pre-closure stockpiles and pre-closure
//!   brood do not count.
//! - **Red path (*Myrmica rubra* — Many doors):** Requires a satisfied Red branch,
//!   first planter settlement, loss of the busiest active original-yard entrance
//!   (`worker_trips > 0` and equal to the highest active traffic in the original yard at
//!   the moment of loss, ignoring unused or lower-traffic decoys), and sustained brood
//!   deliveries (`units > 0`) across three distinct yards after that loss. Pre-loss
//!   deliveries do not count.
//! - **First valid finish & same-tick ties:** The earliest tick with at least one valid
//!   capstone completion sets the finish tick; multiple seats completing on that same
//!   tick share victory via `FinishOutcome::Tie`. Later ticks cannot alter the result.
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
//! rustc --edition=2024 --test prototypes/missions/finish.rs -o /tmp/finish-test && /tmp/finish-test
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
    pub current_tick: Tick,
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

#[derive(Clone, Debug, PartialEq, Eq)]
struct SeatState {
    config: SeatConfig,
    branch_satisfied: bool,
    planter_yard: Option<YardId>,
    // Black path state
    provisioned_additional_yards: BTreeSet<YardId>,
    closure_active: bool,
    closure_survived_yards: BTreeSet<YardId>,
    post_closure_brood_yards: BTreeSet<YardId>,
    // Red path state
    original_entrances: BTreeMap<EntranceId, u32>,
    busiest_original_entrance_lost: bool,
    post_loss_recovery_yards: BTreeSet<YardId>,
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
            closure_active: false,
            closure_survived_yards: BTreeSet::new(),
            post_closure_brood_yards: BTreeSet::new(),
            original_entrances: BTreeMap::new(),
            busiest_original_entrance_lost: false,
            post_loss_recovery_yards: BTreeSet::new(),
            finished_tick: None,
        }
    }

    fn planter_settled(&self) -> bool {
        self.planter_yard.is_some()
    }

    fn is_additional_yard(&self, yard: YardId) -> bool {
        yard != self.config.initial_yard && self.planter_yard != Some(yard)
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
                    && self.planter_settled()
                    && self.is_additional_yard(yard)
                {
                    self.provisioned_additional_yards.insert(yard);
                }
            }
            MissionEventKind::SeasonalClosureStarted => {
                if self.config.species == Species::BlackGarden && self.planter_settled() {
                    self.closure_active = true;
                }
            }
            MissionEventKind::SeasonalClosureEnded => {
                if self.config.species == Species::BlackGarden
                    && self.planter_settled()
                    && self.closure_active
                {
                    self.closure_active = false;
                    self.closure_survived_yards
                        .extend(self.provisioned_additional_yards.iter().copied());
                }
            }
            MissionEventKind::BroodReared { yard, new_brood } => {
                if self.config.species == Species::BlackGarden
                    && self.planter_settled()
                    && new_brood > 0
                    && self.is_additional_yard(yard)
                    && self.closure_survived_yards.contains(&yard)
                {
                    self.post_closure_brood_yards.insert(yard);
                }
            }
            MissionEventKind::EntranceOpened { yard, entrance } => {
                if self.config.species == Species::EuropeanRed && yard == self.config.initial_yard {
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
                    *traffic = traffic.saturating_add(worker_trips);
                }
            }
            MissionEventKind::EntranceLost { yard, entrance } => {
                if self.config.species == Species::EuropeanRed
                    && yard == self.config.initial_yard
                    && let Some(lost_traffic) = self.original_entrances.get(&entrance).copied()
                {
                    let max_traffic = self.original_entrances.values().copied().max().unwrap_or(0);
                    self.original_entrances.remove(&entrance);
                    // Only losing an active highest-traffic original entrance after planter
                    // settlement counts; unused or lower-traffic decoys are ignored.
                    if self.planter_settled() && lost_traffic > 0 && lost_traffic == max_traffic {
                        self.busiest_original_entrance_lost = true;
                    }
                }
            }
            MissionEventKind::BroodDelivered { yard, units } => {
                if self.config.species == Species::EuropeanRed
                    && self.planter_settled()
                    && self.busiest_original_entrance_lost
                    && units > 0
                {
                    self.post_loss_recovery_yards.insert(yard);
                }
            }
        }

        if self.finished_tick.is_none() && self.capstone_satisfied() {
            self.finished_tick = Some(tick);
        }
    }

    fn capstone_satisfied(&self) -> bool {
        if !self.branch_satisfied || !self.planter_settled() {
            return false;
        }
        match self.config.species {
            Species::BlackGarden => {
                self.post_closure_brood_yards.len() >= BLACK_REQUIRED_ADDITIONAL_YARDS
            }
            Species::EuropeanRed => {
                self.busiest_original_entrance_lost
                    && self.post_loss_recovery_yards.len() >= RED_REQUIRED_RECOVERY_YARDS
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
                } else if self.closure_survived_yards.len() < BLACK_REQUIRED_ADDITIONAL_YARDS {
                    RemainingObstacle::BlackSurviveSeasonalClosure
                } else if self.post_closure_brood_yards.len() < BLACK_REQUIRED_ADDITIONAL_YARDS {
                    RemainingObstacle::BlackRearPostClosureBrood {
                        remaining_yards: BLACK_REQUIRED_ADDITIONAL_YARDS
                            - self.post_closure_brood_yards.len(),
                    }
                } else {
                    RemainingObstacle::Completed
                }
            }
            Species::EuropeanRed => {
                if !self.busiest_original_entrance_lost {
                    RemainingObstacle::RedLoseBusiestOriginalEntrance
                } else if self.post_loss_recovery_yards.len() < RED_REQUIRED_RECOVERY_YARDS {
                    RemainingObstacle::RedSustainThreeYardRecovery {
                        remaining_yards: RED_REQUIRED_RECOVERY_YARDS
                            - self.post_loss_recovery_yards.len(),
                    }
                } else {
                    RemainingObstacle::Completed
                }
            }
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct CampaignFinish {
    current_tick: Tick,
    seats: BTreeMap<SeatId, SeatState>,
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
            seat_map.insert(config.seat, SeatState::new(config));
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
        self.current_tick = event.tick;

        // First valid finish wins; events on strictly later ticks cannot join a tie or
        // overwrite the outcome, while events on the exact `finish_tick` still resolve.
        if let Some(done_tick) = self.finish_tick
            && event.tick > done_tick
        {
            return Ok(());
        }

        let seat_state = self
            .seats
            .get_mut(&event.seat)
            .expect("seat membership checked above");
        seat_state.apply_event(event.tick, event.kind);

        if seat_state.finished_tick == Some(event.tick) {
            self.finish_tick.get_or_insert(event.tick);
            self.winners.insert(Winner {
                seat: seat_state.config.seat,
                species: seat_state.config.species,
            });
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
        let state = self.seats.get(&seat)?;
        let (completed_capstone_yards, required_capstone_yards) = match state.config.species {
            Species::BlackGarden => (
                state.post_closure_brood_yards.len(),
                BLACK_REQUIRED_ADDITIONAL_YARDS,
            ),
            Species::EuropeanRed => (
                state.post_loss_recovery_yards.len(),
                RED_REQUIRED_RECOVERY_YARDS,
            ),
        };
        Some(SeatProgressView {
            seat,
            species: state.config.species,
            branch_satisfied: state.branch_satisfied,
            planter_settled: state.planter_settled(),
            closure_traversed: state.closure_survived_yards.len()
                >= BLACK_REQUIRED_ADDITIONAL_YARDS,
            busiest_original_entrance_lost: state.busiest_original_entrance_lost,
            completed_capstone_yards,
            required_capstone_yards,
            remaining_obstacle: state.remaining_obstacle(),
            outcome: self.outcome(),
        })
    }

    /// Returns cross-seat status without exposing hidden yard IDs, entrance IDs,
    /// traffic counts, or uncompleted branch progress.
    pub fn public_status(&self) -> PublicCampaignStatus {
        let milestones = self
            .seats
            .values()
            .map(|state| PublicSeatMilestone {
                seat: state.config.seat,
                species: state.config.species,
                planter_settled: state.planter_settled(),
                finished: state.finished_tick.is_some(),
            })
            .collect();
        PublicCampaignStatus {
            current_tick: self.current_tick,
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

        // Red: repeated brood deliveries in only Y0 and Y1 after busiest loss.
        let red = CampaignFinish::reduce(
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
                ev(
                    30,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y0,
                        units: 10,
                    },
                ),
                ev(
                    31,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y1,
                        units: 10,
                    },
                ),
                ev(
                    32,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y1,
                        units: 10,
                    },
                ),
            ],
        )
        .unwrap();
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
        let red = CampaignFinish::reduce(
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
                    MissionEventKind::EntranceTrafficObserved {
                        yard: Y0,
                        entrance: E_MAIN,
                        worker_trips: 75,
                    },
                ),
                ev(20, S0, MissionEventKind::PlanterSettled { yard: Y1 }),
                ev(
                    21,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y0,
                        units: 30,
                    },
                ),
                ev(
                    22,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y1,
                        units: 30,
                    },
                ),
                ev(
                    23,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y2,
                        units: 30,
                    },
                ),
                ev(
                    30,
                    S0,
                    MissionEventKind::EntranceLost {
                        yard: Y0,
                        entrance: E_MAIN,
                    },
                ),
                // Post-loss only 2 yards deliver so far.
                ev(
                    31,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y0,
                        units: 10,
                    },
                ),
                ev(
                    32,
                    S0,
                    MissionEventKind::BroodDelivered {
                        yard: Y1,
                        units: 10,
                    },
                ),
            ],
        )
        .unwrap();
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

        let red_missing_yard = CampaignFinish::reduce(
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
                ev(
                    30,
                    S0,
                    MissionEventKind::BroodDelivered { yard: Y0, units: 8 },
                ),
                ev(
                    31,
                    S0,
                    MissionEventKind::BroodDelivered { yard: Y1, units: 8 },
                ),
            ],
        )
        .unwrap();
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

        let red = CampaignFinish::reduce(
            [red_seat(S1, Y0)],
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
                ev(
                    33,
                    S1,
                    MissionEventKind::BroodDelivered {
                        yard: Y0,
                        units: 12,
                    },
                ),
                ev(
                    37,
                    S1,
                    MissionEventKind::BroodDelivered {
                        yard: Y1,
                        units: 12,
                    },
                ),
                ev(
                    50,
                    S1,
                    MissionEventKind::BroodDelivered {
                        yard: Y2,
                        units: 12,
                    },
                ),
            ],
        )
        .unwrap();
        assert_eq!(
            red.outcome(),
            FinishOutcome::Victory {
                winner: Winner {
                    seat: S1,
                    species: Species::EuropeanRed,
                },
                tick: 50,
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
        let base_events = vec![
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
            ev(
                32,
                S1,
                MissionEventKind::BroodDelivered {
                    yard: Y3,
                    units: 10,
                },
            ),
            ev(
                35,
                S1,
                MissionEventKind::BroodDelivered {
                    yard: Y4,
                    units: 10,
                },
            ),
        ];

        let mut forward = base_events.clone();
        forward.push(ev(
            60,
            S0,
            MissionEventKind::BroodReared {
                yard: Y5,
                new_brood: 5,
            },
        ));
        forward.push(ev(
            60,
            S1,
            MissionEventKind::BroodDelivered {
                yard: Y5,
                units: 10,
            },
        ));

        let mut reversed_final_tick = base_events.clone();
        reversed_final_tick.push(ev(
            60,
            S1,
            MissionEventKind::BroodDelivered {
                yard: Y5,
                units: 10,
            },
        ));
        reversed_final_tick.push(ev(
            60,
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
            tick: 60,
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

        // If S1 finishes one tick later (61 instead of 60), S0 wins outright.
        let mut s0_first = base_events;
        s0_first.push(ev(
            60,
            S0,
            MissionEventKind::BroodReared {
                yard: Y5,
                new_brood: 5,
            },
        ));
        s0_first.push(ev(
            61,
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
                tick: 60,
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
}
