//! Paired pot-bend zero-combat first-contact experiment (Test 3 of docs/research/first-encounter.md, #101).
//!
//! Run tests:
//!   rustc --edition=2024 --test -D warnings prototypes/pot_first_contact/study.rs -o target/pot_first_contact/test && ./target/pot_first_contact/test
//! Run full comparison table:
//!   rustc --edition=2024 -O -D warnings prototypes/pot_first_contact/study.rs -o target/pot_first_contact/study && ./target/pot_first_contact/study

mod world;

use world::{
    AntRole, Field, Order, POT_RADIUS_PX, PatchId, PlayerView, SIGHT_PX, ScoutMode, Seat,
    TARGET_FOOD, TICKS_PER_SEC, World,
};

pub const MIN_REACTION_TICKS: u32 = TICKS_PER_SEC; // 1.0 s human-paced reaction delay at 30 Hz

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BackupTarget {
    NorthThenOwnBackup,
    OwnBackupOnly,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PolicyKind {
    AlwaysHold,
    FixedEscort,
    PermanentBlob,
    BlindSplit,
    AutoLocalReaction,
    BlindRush,
    TimedSwitch(u32),
    ScoutThenAct,
}

impl PolicyKind {
    pub fn label(self) -> String {
        match self {
            PolicyKind::AlwaysHold => "AlwaysHold".to_string(),
            PolicyKind::FixedEscort => "FixedEscort(2,6s)".to_string(),
            PolicyKind::PermanentBlob => "PermanentBlob(3)".to_string(),
            PolicyKind::BlindSplit => "BlindSplit(3+3)".to_string(),
            PolicyKind::AutoLocalReaction => "AutoLocalReaction".to_string(),
            PolicyKind::BlindRush => "BlindRush".to_string(),
            PolicyKind::TimedSwitch(t) => format!("TimedSwitch({t})"),
            PolicyKind::ScoutThenAct => "ScoutThenAct".to_string(),
        }
    }
}

pub trait Controller {
    fn decide(&mut self, view: &PlayerView) -> Vec<Order>;
    fn cue_tick(&self) -> Option<u32>;
}

fn own_backup_patch(seat: Seat) -> PatchId {
    match seat {
        Seat::Blue => PatchId::BlueBackup,
        Seat::Red => PatchId::RedBackup,
    }
}

fn patch_known_empty(empty_known: &[bool; 4], pid: PatchId) -> bool {
    empty_known[pid.index()]
}

fn update_empty_memory(view: &PlayerView, empty_known: &mut [bool; 4]) {
    for vp in &view.visible_patches {
        if vp.stock == 0 {
            empty_known[vp.id.index()] = true;
        }
    }
}

fn best_fallback_patch(seat: Seat, target_mode: BackupTarget, empty_known: &[bool; 4]) -> PatchId {
    let own_backup = own_backup_patch(seat);
    match target_mode {
        BackupTarget::OwnBackupOnly => own_backup,
        BackupTarget::NorthThenOwnBackup => {
            if !patch_known_empty(empty_known, PatchId::NorthPatch) {
                PatchId::NorthPatch
            } else {
                own_backup
            }
        }
    }
}

/// 1. AlwaysHold: stays on SouthRich until a friendly ant directly observes SouthRich == 0.
#[derive(Default)]
struct AlwaysHoldController {
    empty_known: [bool; 4],
    switched_to_backup: bool,
    target_mode: Option<BackupTarget>,
}

impl AlwaysHoldController {
    fn new(target_mode: BackupTarget) -> Self {
        Self {
            target_mode: Some(target_mode),
            ..Default::default()
        }
    }
}

impl Controller for AlwaysHoldController {
    fn decide(&mut self, view: &PlayerView) -> Vec<Order> {
        update_empty_memory(view, &mut self.empty_known);
        let mode = self.target_mode.unwrap_or(BackupTarget::NorthThenOwnBackup);
        let mut orders = Vec::new();
        if self.empty_known[PatchId::SouthRich.index()] {
            let fallback = best_fallback_patch(view.seat, mode, &self.empty_known);
            for ant in &view.own_ants {
                if ant.role == AntRole::Hauler && ant.assigned_patch != Some(fallback) {
                    orders.push(Order::SetHaulerPatch {
                        worker_id: ant.id,
                        patch: fallback,
                    });
                }
            }
            self.switched_to_backup = true;
        }
        orders
    }

    fn cue_tick(&self) -> Option<u32> {
        None
    }
}

/// 2. FixedEscort: at first contact + reaction delay, pulls 2 haulers to escort at the bend for 180 ticks.
struct FixedEscortController {
    reaction_delay: u32,
    t0: Option<u32>,
    escort_until: Option<u32>,
    empty_known: [bool; 4],
    target_mode: BackupTarget,
}

impl FixedEscortController {
    fn new(reaction_delay: u32, target_mode: BackupTarget) -> Self {
        Self {
            reaction_delay,
            t0: None,
            escort_until: None,
            empty_known: [false; 4],
            target_mode,
        }
    }
}

impl Controller for FixedEscortController {
    fn decide(&mut self, view: &PlayerView) -> Vec<Order> {
        update_empty_memory(view, &mut self.empty_known);
        if self.t0.is_none() && !view.visible_enemies.is_empty() {
            self.t0 = Some(view.tick);
        }
        let mut orders = Vec::new();
        if let Some(t0) = self.t0
            && self.escort_until.is_none()
            && view.tick >= t0 + self.reaction_delay
        {
            // Pull 2 haulers off the SouthRich trail for 180 ticks (6 s) before returning them.
            let own_backup = own_backup_patch(view.seat);
            for ant in view
                .own_ants
                .iter()
                .filter(|a| a.role == AntRole::Hauler)
                .take(2)
            {
                orders.push(Order::SetHaulerPatch {
                    worker_id: ant.id,
                    patch: own_backup,
                });
            }
            self.escort_until = Some(view.tick + 180);
        } else if let Some(until) = self.escort_until
            && view.tick == until
        {
            let patch = if self.empty_known[PatchId::SouthRich.index()] {
                best_fallback_patch(view.seat, self.target_mode, &self.empty_known)
            } else {
                PatchId::SouthRich
            };
            for ant in view
                .own_ants
                .iter()
                .filter(|a| a.role == AntRole::Hauler)
                .take(2)
            {
                orders.push(Order::SetHaulerPatch {
                    worker_id: ant.id,
                    patch,
                });
            }
        }
        if self.empty_known[PatchId::SouthRich.index()] {
            let fallback = best_fallback_patch(view.seat, self.target_mode, &self.empty_known);
            for ant in &view.own_ants {
                if ant.role == AntRole::Hauler && ant.assigned_patch != Some(fallback) {
                    orders.push(Order::SetHaulerPatch {
                        worker_id: ant.id,
                        patch: fallback,
                    });
                }
            }
        }
        orders
    }

    fn cue_tick(&self) -> Option<u32> {
        self.t0
    }
}

/// 3. PermanentBlob: permanently assigns 3 haulers away from the rich line at T_0 + delay.
struct PermanentBlobController {
    reaction_delay: u32,
    t0: Option<u32>,
    blob_sent: bool,
    empty_known: [bool; 4],
    target_mode: BackupTarget,
}

impl PermanentBlobController {
    fn new(reaction_delay: u32, target_mode: BackupTarget) -> Self {
        Self {
            reaction_delay,
            t0: None,
            blob_sent: false,
            empty_known: [false; 4],
            target_mode,
        }
    }
}

impl Controller for PermanentBlobController {
    fn decide(&mut self, view: &PlayerView) -> Vec<Order> {
        update_empty_memory(view, &mut self.empty_known);
        if self.t0.is_none() && !view.visible_enemies.is_empty() {
            self.t0 = Some(view.tick);
        }
        let mut orders = Vec::new();
        if let Some(t0) = self.t0
            && !self.blob_sent
            && view.tick >= t0 + self.reaction_delay
        {
            let own_backup = own_backup_patch(view.seat);
            for ant in view
                .own_ants
                .iter()
                .filter(|a| a.role == AntRole::Hauler)
                .take(3)
            {
                orders.push(Order::SetHaulerPatch {
                    worker_id: ant.id,
                    patch: own_backup,
                });
            }
            self.blob_sent = true;
        }
        if self.empty_known[PatchId::SouthRich.index()] {
            let fallback = best_fallback_patch(view.seat, self.target_mode, &self.empty_known);
            for ant in &view.own_ants {
                if ant.role == AntRole::Hauler && ant.assigned_patch != Some(fallback) {
                    orders.push(Order::SetHaulerPatch {
                        worker_id: ant.id,
                        patch: fallback,
                    });
                }
            }
        }
        orders
    }

    fn cue_tick(&self) -> Option<u32> {
        self.t0
    }
}

/// 4. BlindSplit (3+3): splits 3 haulers to SouthRich and 3 to Backup from t = 0.
struct BlindSplitController {
    initialized: bool,
    empty_known: [bool; 4],
    target_mode: BackupTarget,
}

impl BlindSplitController {
    fn new(target_mode: BackupTarget) -> Self {
        Self {
            initialized: false,
            empty_known: [false; 4],
            target_mode,
        }
    }
}

impl Controller for BlindSplitController {
    fn decide(&mut self, view: &PlayerView) -> Vec<Order> {
        update_empty_memory(view, &mut self.empty_known);
        let mut orders = Vec::new();
        if !self.initialized {
            let fallback = best_fallback_patch(view.seat, self.target_mode, &self.empty_known);
            for ant in view
                .own_ants
                .iter()
                .filter(|a| a.role == AntRole::Hauler)
                .skip(3)
            {
                orders.push(Order::SetHaulerPatch {
                    worker_id: ant.id,
                    patch: fallback,
                });
            }
            self.initialized = true;
        } else if self.empty_known[PatchId::SouthRich.index()] {
            let fallback = best_fallback_patch(view.seat, self.target_mode, &self.empty_known);
            for ant in &view.own_ants {
                if ant.role == AntRole::Hauler && ant.assigned_patch != Some(fallback) {
                    orders.push(Order::SetHaulerPatch {
                        worker_id: ant.id,
                        patch: fallback,
                    });
                }
            }
        }
        orders
    }

    fn cue_tick(&self) -> Option<u32> {
        Some(0)
    }
}

/// 5/6. AutoLocalReaction / BlindRush: diverts outbound haulers off SouthRich upon first sighting T_0
/// without scouting past the pot bend to verify whether reinforcements exist.
struct ImmediateDivertController {
    reaction_delay: u32,
    t0: Option<u32>,
    diverted: bool,
    empty_known: [bool; 4],
    target_mode: BackupTarget,
}

impl ImmediateDivertController {
    fn new(reaction_delay: u32, target_mode: BackupTarget) -> Self {
        Self {
            reaction_delay,
            t0: None,
            diverted: false,
            empty_known: [false; 4],
            target_mode,
        }
    }
}

impl Controller for ImmediateDivertController {
    fn decide(&mut self, view: &PlayerView) -> Vec<Order> {
        update_empty_memory(view, &mut self.empty_known);
        if self.t0.is_none() && !view.visible_enemies.is_empty() {
            self.t0 = Some(view.tick);
        }
        let mut orders = Vec::new();
        if let Some(t0) = self.t0
            && !self.diverted
            && view.tick >= t0 + self.reaction_delay
        {
            let fallback = best_fallback_patch(view.seat, self.target_mode, &self.empty_known);
            for ant in &view.own_ants {
                if ant.role == AntRole::Hauler {
                    orders.push(Order::SetHaulerPatch {
                        worker_id: ant.id,
                        patch: fallback,
                    });
                }
            }
            self.diverted = true;
        }
        if self.diverted {
            let fallback = best_fallback_patch(view.seat, self.target_mode, &self.empty_known);
            for ant in &view.own_ants {
                if ant.role == AntRole::Hauler && ant.assigned_patch != Some(fallback) {
                    orders.push(Order::SetHaulerPatch {
                        worker_id: ant.id,
                        patch: fallback,
                    });
                }
            }
        }
        orders
    }

    fn cue_tick(&self) -> Option<u32> {
        self.t0
    }
}

/// 7. TimedSwitch(switch_tick): blind fixed-clock diversion without scouting.
struct TimedSwitchController {
    switch_tick: u32,
    cue_tick: Option<u32>,
    switched: bool,
    empty_known: [bool; 4],
    target_mode: BackupTarget,
}

impl TimedSwitchController {
    fn new(switch_tick: u32, target_mode: BackupTarget) -> Self {
        Self {
            switch_tick,
            cue_tick: None,
            switched: false,
            empty_known: [false; 4],
            target_mode,
        }
    }
}

impl Controller for TimedSwitchController {
    fn decide(&mut self, view: &PlayerView) -> Vec<Order> {
        update_empty_memory(view, &mut self.empty_known);
        let mut orders = Vec::new();
        if !self.switched
            && !self.empty_known[PatchId::SouthRich.index()]
            && view.tick >= self.switch_tick
        {
            self.cue_tick = Some(view.tick);
        }
        if view.tick >= self.switch_tick || self.empty_known[PatchId::SouthRich.index()] {
            let fallback = best_fallback_patch(view.seat, self.target_mode, &self.empty_known);
            for ant in &view.own_ants {
                if ant.role == AntRole::Hauler && ant.assigned_patch != Some(fallback) {
                    orders.push(Order::SetHaulerPatch {
                        worker_id: ant.id,
                        patch: fallback,
                    });
                }
            }
            self.switched = true;
        }
        orders
    }

    fn cue_tick(&self) -> Option<u32> {
        self.cue_tick
    }
}

/// ScoutThenAct: retains the watch post at (-200, -365) (covering SouthRich within sight 235),
/// waits for the two-rival cue (visible_enemies.len() >= 2), waits reaction_delay ticks, and
/// diverts haulers to best_fallback_patch (laden workers finish their trip and change their next trip).
struct ScoutThenActController {
    reaction_delay: u32,
    reinforcements_seen_tick: Option<u32>,
    diverted: bool,
    empty_known: [bool; 4],
    target_mode: BackupTarget,
}

impl ScoutThenActController {
    fn new(reaction_delay: u32, target_mode: BackupTarget) -> Self {
        Self {
            reaction_delay,
            reinforcements_seen_tick: None,
            diverted: false,
            empty_known: [false; 4],
            target_mode,
        }
    }
}

impl Controller for ScoutThenActController {
    fn decide(&mut self, view: &PlayerView) -> Vec<Order> {
        update_empty_memory(view, &mut self.empty_known);
        if self.reinforcements_seen_tick.is_none() && view.visible_enemies.len() >= 2 {
            self.reinforcements_seen_tick = Some(view.tick);
        }

        let mut orders = Vec::new();
        if let Some(seen_tick) = self.reinforcements_seen_tick
            && !self.diverted
            && view.tick >= seen_tick + self.reaction_delay
        {
            let fallback = best_fallback_patch(view.seat, self.target_mode, &self.empty_known);
            for ant in &view.own_ants {
                if ant.role == AntRole::Hauler {
                    orders.push(Order::SetHaulerPatch {
                        worker_id: ant.id,
                        patch: fallback,
                    });
                }
            }
            self.diverted = true;
        } else if self.empty_known[PatchId::SouthRich.index()] || self.diverted {
            let fallback = best_fallback_patch(view.seat, self.target_mode, &self.empty_known);
            for ant in &view.own_ants {
                if ant.role == AntRole::Hauler && ant.assigned_patch != Some(fallback) {
                    orders.push(Order::SetHaulerPatch {
                        worker_id: ant.id,
                        patch: fallback,
                    });
                }
            }
        }
        orders
    }

    fn cue_tick(&self) -> Option<u32> {
        self.reinforcements_seen_tick
    }
}

fn make_controller(
    kind: PolicyKind,
    reaction_delay: u32,
    target_mode: BackupTarget,
) -> Box<dyn Controller> {
    match kind {
        PolicyKind::AlwaysHold => Box::new(AlwaysHoldController::new(target_mode)),
        PolicyKind::FixedEscort => {
            Box::new(FixedEscortController::new(reaction_delay, target_mode))
        }
        PolicyKind::PermanentBlob => {
            Box::new(PermanentBlobController::new(reaction_delay, target_mode))
        }
        PolicyKind::BlindSplit => Box::new(BlindSplitController::new(target_mode)),
        PolicyKind::AutoLocalReaction => {
            Box::new(ImmediateDivertController::new(reaction_delay, target_mode))
        }
        PolicyKind::BlindRush => Box::new(ImmediateDivertController::new(0, target_mode)),
        PolicyKind::TimedSwitch(t) => Box::new(TimedSwitchController::new(t, target_mode)),
        PolicyKind::ScoutThenAct => {
            Box::new(ScoutThenActController::new(reaction_delay, target_mode))
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MatchOutcome {
    pub winner: Option<Seat>,
    pub player_won: bool,
    pub finish_tick: u32,
    pub player_stored: u32,
    pub rival_stored: u32,
    pub first_sight_tick: Option<u32>,
    pub cue_tick: Option<u32>,
    pub order_tick: Option<u32>,
    pub wasted_trips: u32,
    pub switched_to_backup: bool,
}

pub fn run_match(
    field: Field,
    scout_mode: ScoutMode,
    player_seat: Seat,
    kind: PolicyKind,
    reaction_delay: u32,
    target_mode: BackupTarget,
) -> MatchOutcome {
    let mut world = World::new(field, scout_mode, player_seat);
    let mut ctrl = make_controller(kind, reaction_delay, target_mode);
    let mut first_sight_tick = None;
    let mut order_tick = None;
    let mut switched_to_backup = false;

    while !world.is_finished() {
        let view = world.observe(player_seat);
        if first_sight_tick.is_none() && !view.visible_enemies.is_empty() {
            first_sight_tick = Some(view.tick);
        }
        let orders = ctrl.decide(&view);
        if order_tick.is_none() && !orders.is_empty() {
            order_tick = Some(view.tick);
        }
        for o in &orders {
            if let Order::SetHaulerPatch { patch, .. } = o
                && *patch != PatchId::SouthRich
            {
                switched_to_backup = true;
            }
        }
        world.apply_orders(player_seat, &orders);
        world.step();
    }

    let p_idx = if player_seat == Seat::Blue { 0 } else { 1 };
    let r_idx = 1 - p_idx;
    let wasted_trips: u32 = world
        .ants
        .iter()
        .filter(|a| a.seat == player_seat)
        .map(|a| a.wasted_empty_trips)
        .sum();

    MatchOutcome {
        winner: world.winner,
        player_won: world.winner == Some(player_seat),
        finish_tick: world.tick,
        player_stored: world.stored[p_idx],
        rival_stored: world.stored[r_idx],
        first_sight_tick,
        cue_tick: ctrl.cue_tick(),
        order_tick,
        wasted_trips,
        switched_to_backup,
    }
}

fn all_policies() -> Vec<PolicyKind> {
    let mut list = vec![
        PolicyKind::AlwaysHold,
        PolicyKind::FixedEscort,
        PolicyKind::PermanentBlob,
        PolicyKind::BlindSplit,
        PolicyKind::AutoLocalReaction,
        PolicyKind::BlindRush,
    ];
    for t in [150, 300, 450, 580, 750, 900] {
        list.push(PolicyKind::TimedSwitch(t));
    }
    list.push(PolicyKind::ScoutThenAct);
    list
}

fn outcomes_mirror_match(blue: &MatchOutcome, red: &MatchOutcome) -> bool {
    blue.player_won == red.player_won
        && blue.finish_tick == red.finish_tick
        && blue.player_stored == red.player_stored
        && blue.rival_stored == red.rival_stored
        && blue.first_sight_tick == red.first_sight_tick
        && blue.cue_tick == red.cue_tick
        && blue.order_tick == red.order_tick
        && blue.wasted_trips == red.wasted_trips
        && blue.switched_to_backup == red.switched_to_backup
}

fn fmt_opt_tick(t: Option<u32>) -> String {
    match t {
        Some(v) => format!("{v:>4}"),
        None => "   -".to_string(),
    }
}

fn print_table(scout_mode: ScoutMode, target_mode: BackupTarget, reaction_delay: u32) {
    println!(
        "\n=== {:?} | {:?} | delay={} ticks ({:.2}s) ===",
        scout_mode,
        target_mode,
        reaction_delay,
        reaction_delay as f64 / 30.0
    );
    println!(
        "{:<18} | {:<32} | {:<32} | {:<4} | Seats",
        "Policy", "Field A (Exposed)", "Field B (Reinf)", "Pair"
    );
    println!("{}", "-".repeat(102));
    for kind in all_policies() {
        let a_blue = run_match(
            Field::ExposedForager,
            scout_mode,
            Seat::Blue,
            kind,
            reaction_delay,
            target_mode,
        );
        let a_red = run_match(
            Field::ExposedForager,
            scout_mode,
            Seat::Red,
            kind,
            reaction_delay,
            target_mode,
        );
        let b_blue = run_match(
            Field::ReinforcementsNearby,
            scout_mode,
            Seat::Blue,
            kind,
            reaction_delay,
            target_mode,
        );
        let b_red = run_match(
            Field::ReinforcementsNearby,
            scout_mode,
            Seat::Red,
            kind,
            reaction_delay,
            target_mode,
        );
        assert!(
            outcomes_mirror_match(&a_blue, &a_red) && outcomes_mirror_match(&b_blue, &b_red),
            "Seat asymmetry detected for {:?} / {:?} / {:?} / delay={}",
            scout_mode,
            target_mode,
            kind,
            reaction_delay
        );
        let fmt_res = |o: &MatchOutcome| -> String {
            let tag = if o.player_won {
                "WIN "
            } else if o.winner.is_none() {
                "TIE "
            } else {
                "LOSS"
            };
            format!(
                "{tag} t={:4} c={} o={} w={}",
                o.finish_tick,
                fmt_opt_tick(o.cue_tick),
                fmt_opt_tick(o.order_tick),
                o.wasted_trips
            )
        };
        let pair = if a_blue.player_won && b_blue.player_won {
            "PASS"
        } else {
            "FAIL"
        };
        println!(
            "{:<18} | {:<32} | {:<32} | {:<4} | B=R",
            kind.label(),
            fmt_res(&a_blue),
            fmt_res(&b_blue),
            pair
        );
    }
}

fn main() {
    println!(
        "# Pot-Bend First-Contact Control (POT_RADIUS_PX={POT_RADIUS_PX}, SIGHT_PX={SIGHT_PX}, TARGET_FOOD={TARGET_FOOD})"
    );
    for mode in [ScoutMode::DedicatedScout, ScoutMode::HaulerScout] {
        for target_mode in [
            BackupTarget::NorthThenOwnBackup,
            BackupTarget::OwnBackupOnly,
        ] {
            for delay in [30, 45, 60] {
                print_table(mode, target_mode, delay);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use world::{
        AntJob, POT_CLEAR_PX, SCALE, SubPos, dist_sq_sub, next_waypoint, segment_clears_pot,
    };

    #[test]
    fn dedicated_scout_own_backup_separates_scout_from_all_fixed_controls() {
        for seat in [Seat::Blue, Seat::Red] {
            for delay in [30, 45, 60] {
                for kind in all_policies() {
                    let a = run_match(
                        Field::ExposedForager,
                        ScoutMode::DedicatedScout,
                        seat,
                        kind,
                        delay,
                        BackupTarget::OwnBackupOnly,
                    );
                    let b = run_match(
                        Field::ReinforcementsNearby,
                        ScoutMode::DedicatedScout,
                        seat,
                        kind,
                        delay,
                        BackupTarget::OwnBackupOnly,
                    );
                    if kind == PolicyKind::ScoutThenAct {
                        assert!(
                            a.player_won && b.player_won,
                            "ScoutThenAct failed at seat={:?} delay={delay}",
                            seat
                        );
                        assert_eq!(a.cue_tick, None);
                        assert!(b.cue_tick.is_some());
                        assert_eq!(b.order_tick, b.cue_tick.map(|c| c + delay));
                    } else {
                        assert!(
                            !(a.player_won && b.player_won),
                            "Fixed control {:?} unexpectedly beat pair at seat={:?} delay={delay}",
                            kind,
                            seat
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn hauler_scout_without_watch_post_misses_cue_and_ties_always_hold() {
        for seat in [Seat::Blue, Seat::Red] {
            for delay in [30, 45, 60] {
                for target_mode in [
                    BackupTarget::NorthThenOwnBackup,
                    BackupTarget::OwnBackupOnly,
                ] {
                    for field in [Field::ExposedForager, Field::ReinforcementsNearby] {
                        let scout = run_match(
                            field,
                            ScoutMode::HaulerScout,
                            seat,
                            PolicyKind::ScoutThenAct,
                            delay,
                            target_mode,
                        );
                        let hold = run_match(
                            field,
                            ScoutMode::HaulerScout,
                            seat,
                            PolicyKind::AlwaysHold,
                            delay,
                            target_mode,
                        );
                        assert_eq!(scout.cue_tick, None);
                        assert_eq!(scout, hold);
                        if field == Field::ReinforcementsNearby
                            && target_mode == BackupTarget::OwnBackupOnly
                        {
                            assert!(!scout.player_won);
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn third_north_patch_lets_always_hold_and_timed_switch_pass() {
        for kind in [PolicyKind::AlwaysHold, PolicyKind::TimedSwitch(580)] {
            let a = run_match(
                Field::ExposedForager,
                ScoutMode::DedicatedScout,
                Seat::Blue,
                kind,
                MIN_REACTION_TICKS,
                BackupTarget::NorthThenOwnBackup,
            );
            let b = run_match(
                Field::ReinforcementsNearby,
                ScoutMode::DedicatedScout,
                Seat::Blue,
                kind,
                MIN_REACTION_TICKS,
                BackupTarget::NorthThenOwnBackup,
            );
            assert!(
                a.player_won && b.player_won,
                "Expected {:?} to pass with NorthPatch escape",
                kind
            );
        }
    }

    #[test]
    fn no_ant_ever_penetrates_terracotta_pot() {
        let pot_sq = (POT_RADIUS_PX * SCALE) as i128 * (POT_RADIUS_PX * SCALE) as i128;
        for field in [Field::ExposedForager, Field::ReinforcementsNearby] {
            for mode in [ScoutMode::DedicatedScout, ScoutMode::HaulerScout] {
                for kind in all_policies() {
                    let mut world = World::new(field, mode, Seat::Blue);
                    let mut ctrl =
                        make_controller(kind, MIN_REACTION_TICKS, BackupTarget::NorthThenOwnBackup);
                    while !world.is_finished() {
                        for ant in &world.ants {
                            let d2 = dist_sq_sub(ant.pos, SubPos { x: 0, y: 0 });
                            assert!(
                                d2 >= pot_sq,
                                "ant {} penetrated pot at tick {}: {:?}",
                                ant.id,
                                world.tick,
                                ant.pos
                            );
                        }
                        let view = world.observe(Seat::Blue);
                        let orders = ctrl.decide(&view);
                        world.apply_orders(Seat::Blue, &orders);
                        world.step();
                    }
                }
            }
        }
    }

    #[test]
    fn pre_contact_observations_are_bit_identical_between_fields() {
        for mode in [ScoutMode::DedicatedScout, ScoutMode::HaulerScout] {
            let mut seat_t0 = Vec::new();
            let mut seat_first_enemy_px = Vec::new();
            for seat in [Seat::Blue, Seat::Red] {
                let mut w_a = World::new(Field::ExposedForager, mode, seat);
                let mut w_b = World::new(Field::ReinforcementsNearby, mode, seat);
                let mut hist_a = Vec::new();
                let mut hist_b = Vec::new();
                let mut saw_contact = false;
                for _ in 0..500 {
                    let va = w_a.observe(seat);
                    let vb = w_b.observe(seat);
                    let contact = !va.visible_enemies.is_empty();
                    hist_a.push(va);
                    hist_b.push(vb);
                    if contact {
                        saw_contact = true;
                        break;
                    }
                    w_a.step();
                    w_b.step();
                }
                assert!(
                    saw_contact,
                    "expected first contact T_0 in {:?} for {:?}",
                    mode, seat
                );
                assert_eq!(
                    hist_a, hist_b,
                    "public histories diverged through T_0 in {:?} for {:?}",
                    mode, seat
                );
                let last = hist_a.last().unwrap();
                assert_eq!(
                    last.visible_enemies.len(),
                    1,
                    "expected singleton first contact at T_0={} in {:?} ({:?}): {:?}",
                    last.tick,
                    mode,
                    seat,
                    last.visible_enemies
                );
                assert!(
                    last.visible_enemies[0].carrying,
                    "expected loaded rival worker at T_0={} in {:?} ({:?}), saw {:?}",
                    last.tick, mode, seat, last.visible_enemies[0]
                );
                seat_t0.push(last.tick);
                seat_first_enemy_px.push(last.visible_enemies[0].pos_px);
            }
            assert_eq!(seat_t0[0], seat_t0[1]);
            assert_eq!(
                seat_first_enemy_px[1],
                (-seat_first_enemy_px[0].0, seat_first_enemy_px[0].1)
            );
        }
    }

    #[test]
    fn seat_swapped_mirrors_match_bit_for_bit() {
        for field in [Field::ExposedForager, Field::ReinforcementsNearby] {
            for mode in [ScoutMode::DedicatedScout, ScoutMode::HaulerScout] {
                for kind in all_policies() {
                    for target_mode in [
                        BackupTarget::NorthThenOwnBackup,
                        BackupTarget::OwnBackupOnly,
                    ] {
                        for delay in [30, 45, 60] {
                            let blue = run_match(field, mode, Seat::Blue, kind, delay, target_mode);
                            let red = run_match(field, mode, Seat::Red, kind, delay, target_mode);
                            assert!(
                                outcomes_mirror_match(&blue, &red),
                                "mirror mismatch for {:?} {:?} {:?} {:?} delay={}: blue={:?} red={:?}",
                                field,
                                mode,
                                kind,
                                target_mode,
                                delay,
                                blue,
                                red
                            );
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn scout_then_act_respects_reaction_delay() {
        for seat in [Seat::Blue, Seat::Red] {
            for delay in [30, 45, 60] {
                let mut world =
                    World::new(Field::ReinforcementsNearby, ScoutMode::DedicatedScout, seat);
                let mut ctrl = ScoutThenActController::new(delay, BackupTarget::NorthThenOwnBackup);
                let mut cue_tick = None;
                let mut first_order_tick = None;
                while !world.is_finished() {
                    let view = world.observe(seat);
                    if cue_tick.is_none() && view.visible_enemies.len() >= 2 {
                        cue_tick = Some(view.tick);
                    }
                    let orders = ctrl.decide(&view);
                    if let Some(c) = cue_tick
                        && view.tick < c + delay
                    {
                        assert!(
                            orders.is_empty(),
                            "reacted earlier than {} delay at tick {} (cue={})",
                            delay,
                            view.tick,
                            c
                        );
                    } else if cue_tick.is_none() {
                        assert!(
                            orders.is_empty(),
                            "issued order before two-rival cue at tick {}",
                            view.tick
                        );
                    }
                    if first_order_tick.is_none() && !orders.is_empty() {
                        first_order_tick = Some(view.tick);
                    }
                    world.apply_orders(seat, &orders);
                    world.step();
                }
                let c = cue_tick.expect("expected two-rival cue in Field B");
                assert_eq!(ctrl.cue_tick(), Some(c));
                assert_eq!(first_order_tick, Some(c + delay));
            }
        }
    }

    #[test]
    fn rival_fallback_is_independent_of_unseen_north_patch_stock() {
        let make_world = |north_stock: u32| {
            let mut w = World::new(
                Field::ReinforcementsNearby,
                ScoutMode::DedicatedScout,
                Seat::Blue,
            );
            // Keep NorthPatch strictly outside Red sight.
            w.ants.retain(|a| {
                !(a.seat == Seat::Red && a.assigned_patch == Some(PatchId::NorthPatch))
            });
            w.patches[PatchId::SouthRich.index()].stock = 0;
            w.patches[PatchId::NorthPatch.index()].stock = north_stock;
            if let Some(red_worker) = w.ants.iter_mut().find(|a| a.seat == Seat::Red) {
                red_worker.pos = SubPos::from_px(world::SOUTH_RICH_POS);
                red_worker.carrying = false;
                red_worker.job = AntJob::Gather(PatchId::SouthRich);
                red_worker.assigned_patch = Some(PatchId::SouthRich);
                red_worker.delay_ticks = 0;
            }
            w
        };

        let mut w_full = make_world(10);
        let mut w_empty = make_world(0);
        assert!(
            w_full
                .observe(Seat::Red)
                .visible_patches
                .iter()
                .all(|p| p.id != PatchId::NorthPatch)
        );
        w_full.step();
        w_empty.step();

        let red_snapshot = |w: &World| -> Vec<_> {
            w.ants
                .iter()
                .filter(|a| a.seat == Seat::Red)
                .map(|a| (a.id, a.assigned_patch, a.job, a.pos, a.wasted_empty_trips))
                .collect()
        };
        assert_eq!(red_snapshot(&w_full), red_snapshot(&w_empty));

        // Once a Red worker locally observes NorthPatch at stock == 0, future discovery falls back to RedBackup.
        if let Some(red_worker) = w_empty.ants.iter_mut().find(|a| a.seat == Seat::Red) {
            red_worker.pos = SubPos::from_px(world::NORTH_PATCH_POS);
            red_worker.carrying = false;
            red_worker.job = AntJob::Gather(PatchId::NorthPatch);
            red_worker.assigned_patch = Some(PatchId::NorthPatch);
        }
        w_empty.step();
        assert!(w_empty.rival_empty_known[PatchId::NorthPatch.index()]);
        if let Some(red_worker) = w_empty.ants.iter_mut().find(|a| a.seat == Seat::Red) {
            red_worker.pos = SubPos::from_px(world::SOUTH_RICH_POS);
            red_worker.carrying = false;
            red_worker.job = AntJob::Gather(PatchId::SouthRich);
            red_worker.assigned_patch = Some(PatchId::SouthRich);
        }
        w_empty.step();
        let adapted = w_empty.ants.iter().find(|a| a.seat == Seat::Red).unwrap();
        assert_eq!(adapted.assigned_patch, Some(PatchId::RedBackup));
    }

    #[test]
    fn waypoint_graph_routes_around_pot_without_clipping() {
        let a = SubPos::from_px((-400, 0));
        let b = SubPos::from_px((400, 0));
        assert!(!segment_clears_pot(a, b));
        let wp = next_waypoint(a, b);
        assert!(segment_clears_pot(a, wp));
        let clear_sq = (POT_CLEAR_PX * SCALE) as i128 * (POT_CLEAR_PX * SCALE) as i128;
        assert!(dist_sq_sub(wp, SubPos { x: 0, y: 0 }) >= clear_sq);
    }
}
