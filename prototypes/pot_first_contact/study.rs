//! Paired pot-bend zero-combat first-contact experiment (Test 3 of docs/research/first-encounter.md, #101).
//!
//! Run tests:
//!   rustc --edition=2024 --test -D warnings prototypes/pot_first_contact/study.rs -o target/pot_first_contact/test && ./target/pot_first_contact/test
//! Run full comparison table:
//!   rustc --edition=2024 -O -D warnings prototypes/pot_first_contact/study.rs -o target/pot_first_contact/study && ./target/pot_first_contact/study

mod world;

use world::{
    AntRole, BLUE_BACKUP_POS, BLUE_PROBE_POS, Field, Order, POT_RADIUS_PX, PatchId, PlayerView,
    RED_BACKUP_POS, SCALE, ScoutMode, Seat, SubPos, TICKS_PER_SEC, World, dist_sq_sub,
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
            PolicyKind::ScoutThenAct => "ScoutThenAct(1s)".to_string(),
        }
    }
}

pub trait Controller {
    fn decide(&mut self, view: &PlayerView) -> Vec<Order>;
}

fn mirror_if_red(seat: Seat, px: (i32, i32)) -> SubPos {
    let p = SubPos::from_px(px);
    if seat == Seat::Red { p.mirror_x() } else { p }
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
}

/// 7. TimedSwitch(switch_tick): blind fixed-clock diversion without scouting.
struct TimedSwitchController {
    switch_tick: u32,
    switched: bool,
    empty_known: [bool; 4],
    target_mode: BackupTarget,
}

impl TimedSwitchController {
    fn new(switch_tick: u32, target_mode: BackupTarget) -> Self {
        Self {
            switch_tick,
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
}

/// ScoutThenAct: on first sighting T_0, waits >= 30 ticks (1.0 s), sends scout past the bend
/// under strict PlayerView fog, waits >= 30 ticks after observation, and diverts ONLY if >= 2
/// approaching enemy ants are confirmed behind the bend.
struct ScoutThenActController {
    reaction_delay: u32,
    t0: Option<u32>,
    probe_dispatched: bool,
    reinforcements_seen_tick: Option<u32>,
    diverted: bool,
    empty_known: [bool; 4],
    target_mode: BackupTarget,
}

impl ScoutThenActController {
    fn new(reaction_delay: u32, target_mode: BackupTarget) -> Self {
        Self {
            reaction_delay,
            t0: None,
            probe_dispatched: false,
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
        if self.t0.is_none() && !view.visible_enemies.is_empty() {
            self.t0 = Some(view.tick);
        }

        let mut orders = Vec::new();
        let probe_pos = mirror_if_red(view.seat, BLUE_PROBE_POS);

        if let Some(t0) = self.t0
            && !self.probe_dispatched
            && view.tick >= t0 + self.reaction_delay
        {
            orders.push(Order::MoveScout(probe_pos));
            self.probe_dispatched = true;
        }

        // Only count enemies visible after probe was dispatched (>= 2 enemies confirms Field B).
        if self.probe_dispatched
            && self.reinforcements_seen_tick.is_none()
            && view.visible_enemies.len() >= 2
        {
            self.reinforcements_seen_tick = Some(view.tick);
        }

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
    let mut switched_to_backup = false;

    while !world.is_finished() {
        let view = world.observe(player_seat);
        if first_sight_tick.is_none() && !view.visible_enemies.is_empty() {
            first_sight_tick = Some(view.tick);
        }
        let orders = ctrl.decide(&view);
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

fn print_table(scout_mode: ScoutMode, target_mode: BackupTarget, reaction_delay: u32) {
    println!(
        "\n=== {:?} | {:?} | delay={} ticks ({:.2}s) ===",
        scout_mode,
        target_mode,
        reaction_delay,
        reaction_delay as f64 / 30.0
    );
    println!(
        "{:<20} | {:<18} | {:<18} | {:<6}",
        "Policy", "Field A (Exposed)", "Field B (Reinf)", "Pair"
    );
    println!("{}", "-".repeat(72));
    for kind in all_policies() {
        let a = run_match(
            Field::ExposedForager,
            scout_mode,
            Seat::Blue,
            kind,
            reaction_delay,
            target_mode,
        );
        let b = run_match(
            Field::ReinforcementsNearby,
            scout_mode,
            Seat::Blue,
            kind,
            reaction_delay,
            target_mode,
        );
        let fmt_res = |o: &MatchOutcome| -> String {
            let tag = if o.player_won {
                "WIN "
            } else if o.winner.is_none() {
                "TIE "
            } else {
                "LOSS"
            };
            format!("{tag} t={:4} w={}", o.finish_tick, o.wasted_trips)
        };
        let pair = if a.player_won && b.player_won {
            "PASS"
        } else {
            "FAIL"
        };
        println!(
            "{:<20} | {:<18} | {:<18} | {}",
            kind.label(),
            fmt_res(&a),
            fmt_res(&b),
            pair
        );
    }
    let _ = (
        BLUE_BACKUP_POS,
        RED_BACKUP_POS,
        POT_RADIUS_PX,
        SCALE,
        dist_sq_sub,
    );
}

fn main() {
    for mode in [ScoutMode::DedicatedScout, ScoutMode::HaulerScout] {
        for target_mode in [
            BackupTarget::NorthThenOwnBackup,
            BackupTarget::OwnBackupOnly,
        ] {
            print_table(mode, target_mode, MIN_REACTION_TICKS);
        }
    }
    for delay in [45, 60] {
        print_table(
            ScoutMode::DedicatedScout,
            BackupTarget::OwnBackupOnly,
            delay,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use world::{POT_CLEAR_PX, next_waypoint, segment_clears_pot};

    #[test]
    fn dedicated_scout_own_backup_separates_scout_from_all_fixed_controls() {
        for delay in [30, 45, 60] {
            for kind in all_policies() {
                let a = run_match(
                    Field::ExposedForager,
                    ScoutMode::DedicatedScout,
                    Seat::Blue,
                    kind,
                    delay,
                    BackupTarget::OwnBackupOnly,
                );
                let b = run_match(
                    Field::ReinforcementsNearby,
                    ScoutMode::DedicatedScout,
                    Seat::Blue,
                    kind,
                    delay,
                    BackupTarget::OwnBackupOnly,
                );
                if kind == PolicyKind::ScoutThenAct {
                    assert!(
                        a.player_won && b.player_won,
                        "ScoutThenAct failed at delay={delay}"
                    );
                } else {
                    assert!(
                        !(a.player_won && b.player_won),
                        "Fixed control {:?} unexpectedly beat pair at delay={delay}",
                        kind
                    );
                }
            }
        }
    }

    #[test]
    fn hauler_scout_loses_field_b_when_probing_costs_wave1_pickup() {
        let b = run_match(
            Field::ReinforcementsNearby,
            ScoutMode::HaulerScout,
            Seat::Blue,
            PolicyKind::ScoutThenAct,
            MIN_REACTION_TICKS,
            BackupTarget::OwnBackupOnly,
        );
        assert!(
            !b.player_won,
            "Expected HaulerScout to lose Field B under OwnBackupOnly when Worker 0 loses Wave-1 pickup"
        );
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
            let mut w_a = World::new(Field::ExposedForager, mode, Seat::Blue);
            let mut w_b = World::new(Field::ReinforcementsNearby, mode, Seat::Blue);
            let mut saw_contact = false;
            for _ in 0..500 {
                let va = w_a.observe(Seat::Blue);
                let vb = w_b.observe(Seat::Blue);
                assert_eq!(
                    va, vb,
                    "views diverged at tick {} before handling",
                    w_a.tick
                );
                if !va.visible_enemies.is_empty() {
                    saw_contact = true;
                    break;
                }
                w_a.step();
                w_b.step();
            }
            assert!(saw_contact, "expected first contact T_0 in {:?}", mode);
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
                        let blue = run_match(
                            field,
                            mode,
                            Seat::Blue,
                            kind,
                            MIN_REACTION_TICKS,
                            target_mode,
                        );
                        let red = run_match(
                            field,
                            mode,
                            Seat::Red,
                            kind,
                            MIN_REACTION_TICKS,
                            target_mode,
                        );
                        assert_eq!(
                            blue.player_won, red.player_won,
                            "mirror win mismatch for {:?}",
                            kind
                        );
                        assert_eq!(
                            blue.finish_tick, red.finish_tick,
                            "mirror tick mismatch for {:?}",
                            kind
                        );
                        assert_eq!(blue.player_stored, red.player_stored);
                        assert_eq!(blue.rival_stored, red.rival_stored);
                        assert_eq!(blue.first_sight_tick, red.first_sight_tick);
                        assert_eq!(blue.wasted_trips, red.wasted_trips);
                    }
                }
            }
        }
    }

    #[test]
    fn scout_then_act_respects_reaction_delay() {
        let mut world = World::new(
            Field::ReinforcementsNearby,
            ScoutMode::DedicatedScout,
            Seat::Blue,
        );
        let mut ctrl =
            ScoutThenActController::new(MIN_REACTION_TICKS, BackupTarget::NorthThenOwnBackup);
        let mut t0 = None;
        while !world.is_finished() {
            let view = world.observe(Seat::Blue);
            if t0.is_none() && !view.visible_enemies.is_empty() {
                t0 = Some(view.tick);
            }
            let orders = ctrl.decide(&view);
            if let Some(t) = t0
                && view.tick < t + MIN_REACTION_TICKS
            {
                assert!(
                    orders.is_empty(),
                    "reacted earlier than 1s delay at tick {}",
                    view.tick
                );
            }
            world.apply_orders(Seat::Blue, &orders);
            world.step();
        }
        assert!(t0.is_some());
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
