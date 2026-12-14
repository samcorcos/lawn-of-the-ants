//! Deterministic 30 Hz zero-combat pot-bend world for the Test 3 first-contact control (#101).
//!
//! Coordinates use integer subpixels (`SCALE = 128` subpixels/px) and integer Euclidean rounding
//! so left-right mirroring (`x -> -x`) is bit-exact and free of floating-point drift.

pub const SCALE: i64 = 128;
pub const TICKS_PER_SEC: u32 = 30;
pub const MAX_TICKS: u32 = 3600; // 120 s cap

pub const EMPTY_STEP: i64 = (110 * SCALE) / 30; // 469 subpixels/tick (~109.9 px/s)
pub const LADEN_STEP: i64 = (86 * SCALE) / 30; // 366 subpixels/tick (~85.8 px/s)

pub const SIGHT_PX: i64 = 235;
pub const SIGHT_SQ_SUB: i128 = (SIGHT_PX * SCALE) as i128 * (SIGHT_PX * SCALE) as i128;

pub const POT_RADIUS_PX: i64 = 300;
pub const POT_CLEAR_PX: i64 = 315;

pub const ARRIVE_PX: i64 = 14;
pub const TARGET_FOOD: u32 = 12;

pub const BLUE_NEST: (i32, i32) = (-850, 0);
pub const RED_NEST: (i32, i32) = (850, 0);

pub const SOUTH_RICH_POS: (i32, i32) = (0, -385);
pub const NORTH_PATCH_POS: (i32, i32) = (0, 430);
pub const BLUE_BACKUP_POS: (i32, i32) = (-250, 950);
pub const RED_BACKUP_POS: (i32, i32) = (250, 950);

pub const SOUTH_RICH_STOCK: u32 = 14;
pub const NORTH_PATCH_STOCK: u32 = 10;
pub const BACKUP_STOCK: u32 = 24;

pub const BLUE_WATCH_POS: (i32, i32) = (-200, -365);
pub const BLUE_PROBE_POS: (i32, i32) = (175, -355);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Seat {
    Blue,
    Red,
}

impl Seat {
    pub fn other(self) -> Self {
        match self {
            Seat::Blue => Seat::Red,
            Seat::Red => Seat::Blue,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Field {
    /// One exposed Red carrier crosses near the bend; Red's other 5 workers harvest NorthPatch.
    ExposedForager,
    /// Identical at T_0 inside Blue's fog; 4 Red reinforcements approach behind the bend.
    ReinforcementsNearby,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ScoutMode {
    /// 6 haulers + 1 non-hauling scout (matches #98 Long Trail).
    DedicatedScout,
    /// 6 workers total; probing past the bend pulls Worker 0 off food hauling.
    HaulerScout,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum PatchId {
    SouthRich = 0,
    NorthPatch = 1,
    BlueBackup = 2,
    RedBackup = 3,
}

impl PatchId {
    pub const ALL: [PatchId; 4] = [
        PatchId::SouthRich,
        PatchId::NorthPatch,
        PatchId::BlueBackup,
        PatchId::RedBackup,
    ];

    pub fn index(self) -> usize {
        self as usize
    }

    pub fn mirror(self) -> Self {
        match self {
            PatchId::SouthRich => PatchId::SouthRich,
            PatchId::NorthPatch => PatchId::NorthPatch,
            PatchId::BlueBackup => PatchId::RedBackup,
            PatchId::RedBackup => PatchId::BlueBackup,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SubPos {
    pub x: i64,
    pub y: i64,
}

impl SubPos {
    pub const fn from_px(px: (i32, i32)) -> Self {
        Self {
            x: px.0 as i64 * SCALE,
            y: px.1 as i64 * SCALE,
        }
    }

    pub const fn to_px(self) -> (i32, i32) {
        (
            round_div(self.x, SCALE) as i32,
            round_div(self.y, SCALE) as i32,
        )
    }

    pub const fn mirror_x(self) -> Self {
        Self {
            x: -self.x,
            y: self.y,
        }
    }
}

pub const fn round_div(num: i64, den: i64) -> i64 {
    if num >= 0 {
        (num + den / 2) / den
    } else {
        -((-num + den / 2) / den)
    }
}

pub fn dist_sq_sub(a: SubPos, b: SubPos) -> i128 {
    let dx = (b.x - a.x) as i128;
    let dy = (b.y - a.y) as i128;
    dx * dx + dy * dy
}

pub fn isqrt_i128(n: i128) -> i64 {
    if n <= 0 {
        return 0;
    }
    let mut x = (n as f64).sqrt() as i128;
    while (x + 1) * (x + 1) <= n {
        x += 1;
    }
    while x * x > n {
        x -= 1;
    }
    x as i64
}

/// Returns true iff the closed segment `a..b` stays outside the pot clearance circle (`POT_CLEAR_PX`).
pub fn segment_clears_pot(a: SubPos, b: SubPos) -> bool {
    let r_sub = POT_CLEAR_PX as i128 * SCALE as i128;
    let r_sq = r_sub * r_sub;
    let abx = (b.x - a.x) as i128;
    let aby = (b.y - a.y) as i128;
    let ab_sq = abx * abx + aby * aby;
    if ab_sq == 0 {
        return dist_sq_sub(a, SubPos { x: 0, y: 0 }) >= r_sq;
    }
    // Closest point parameter t = clamp((-a . ab) / |ab|^2, 0, 1) without float rounding drift.
    let neg_a_dot_ab = -(a.x as i128) * abx - (a.y as i128) * aby;
    let min_dist_sq = if neg_a_dot_ab <= 0 {
        (a.x as i128) * (a.x as i128) + (a.y as i128) * (a.y as i128)
    } else if neg_a_dot_ab >= ab_sq {
        (b.x as i128) * (b.x as i128) + (b.y as i128) * (b.y as i128)
    } else {
        // |a x b|^2 / |ab|^2
        let cross = (a.x as i128) * (b.y as i128) - (a.y as i128) * (b.x as i128);
        // Compare cross^2 >= r_sq * ab_sq directly below.
        return cross * cross >= r_sq * ab_sq;
    };
    min_dist_sq >= r_sq
}

/// 12 symmetric ring vertices around the pot (`30 deg` apart, `R = 340 px`).
pub const POT_RING_VERTICES: [(i32, i32); 12] = [
    (340, 0),
    (294, 170),
    (170, 294),
    (0, 340),
    (-170, 294),
    (-294, 170),
    (-340, 0),
    (-294, -170),
    (-170, -294),
    (0, -340),
    (170, -294),
    (294, -170),
];

/// Computes the next subpixel waypoint from `pos` toward `goal` avoiding the pot circle.
pub fn next_waypoint(pos: SubPos, goal: SubPos) -> SubPos {
    if segment_clears_pot(pos, goal) {
        return goal;
    }
    let clear_sq = (POT_CLEAR_PX * SCALE) as i128 * (POT_CLEAR_PX * SCALE) as i128;
    // If `pos` is within clearance due to step truncation, steer to the closest ring vertex first.
    if dist_sq_sub(pos, SubPos { x: 0, y: 0 }) < clear_sq {
        let mut best_v = SubPos::from_px(POT_RING_VERTICES[0]);
        let mut best_d2 = i128::MAX;
        for &px in &POT_RING_VERTICES {
            let v = SubPos::from_px(px);
            let d2 = dist_sq_sub(pos, v);
            if d2 < best_d2 {
                best_d2 = d2;
                best_v = v;
            }
        }
        return best_v;
    }
    // Shortest path over the 12-vertex pot ring + start + goal (14 nodes, Dijkstra).
    let mut nodes = [SubPos { x: 0, y: 0 }; 14];
    nodes[0] = pos;
    for (i, &px) in POT_RING_VERTICES.iter().enumerate() {
        nodes[i + 1] = SubPos::from_px(px);
    }
    nodes[13] = goal;

    let mut dist = [i64::MAX; 14];
    let mut prev = [usize::MAX; 14];
    let mut used = [false; 14];
    dist[0] = 0;

    for _ in 0..14 {
        let mut u = usize::MAX;
        for i in 0..14 {
            if !used[i] && dist[i] < i64::MAX && (u == usize::MAX || dist[i] < dist[u]) {
                u = i;
            }
        }
        if u == usize::MAX || u == 13 {
            break;
        }
        used[u] = true;
        for v in 0..14 {
            if used[v] || u == v {
                continue;
            }
            if segment_clears_pot(nodes[u], nodes[v]) {
                let edge = isqrt_i128(dist_sq_sub(nodes[u], nodes[v]));
                let cand = dist[u].saturating_add(edge);
                if cand < dist[v] {
                    dist[v] = cand;
                    prev[v] = u;
                }
            }
        }
    }

    if prev[13] == usize::MAX {
        return goal;
    }
    let mut cur = 13;
    while prev[cur] != 0 && prev[cur] != usize::MAX {
        cur = prev[cur];
    }
    nodes[cur]
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AntRole {
    Hauler,
    DedicatedScout,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AntJob {
    Gather(PatchId),
    ReturnHome,
    MoveTo(SubPos),
    Hold(SubPos),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Ant {
    pub id: usize,
    pub seat: Seat,
    pub role: AntRole,
    pub pos: SubPos,
    pub carrying: bool,
    pub job: AntJob,
    pub assigned_patch: Option<PatchId>,
    pub delay_ticks: u32,
    pub wasted_empty_trips: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Patch {
    pub id: PatchId,
    pub pos: SubPos,
    pub stock: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Order {
    SetHaulerPatch { worker_id: usize, patch: PatchId },
    MoveScout(SubPos),
    HoldScout(SubPos),
}

/// Strict current-seat observation. Contains zero opponent goals, orders, clocks, or hidden stocks.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PlayerView {
    pub tick: u32,
    pub seat: Seat,
    pub nest: SubPos,
    pub stored: u32,
    pub target_food: u32,
    pub own_ants: Vec<OwnAntView>,
    pub visible_patches: Vec<VisiblePatchView>,
    pub visible_enemies: Vec<VisibleEnemyView>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OwnAntView {
    pub id: usize,
    pub role: AntRole,
    pub pos_px: (i32, i32),
    pub carrying: bool,
    pub assigned_patch: Option<PatchId>,
    pub returning_empty: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VisiblePatchView {
    pub id: PatchId,
    pub pos_px: (i32, i32),
    pub stock: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VisibleEnemyView {
    pub pos_px: (i32, i32),
    pub carrying: bool,
}

#[derive(Clone, Debug)]
pub struct World {
    pub tick: u32,
    pub scout_mode: ScoutMode,
    pub player_seat: Seat,
    pub stored: [u32; 2],
    pub patches: [Patch; 4],
    pub ants: Vec<Ant>,
    pub winner: Option<Seat>,
}

fn seat_idx(seat: Seat) -> usize {
    match seat {
        Seat::Blue => 0,
        Seat::Red => 1,
    }
}

fn maybe_mirror(px: (i32, i32), mirrored: bool) -> SubPos {
    let p = SubPos::from_px(px);
    if mirrored { p.mirror_x() } else { p }
}

impl World {
    pub fn new(field: Field, scout_mode: ScoutMode, player_seat: Seat) -> Self {
        let mirrored = player_seat == Seat::Red;
        let player_nest = Self::static_nest_pos(player_seat);
        let rival_seat = player_seat.other();
        let rival_nest = Self::static_nest_pos(rival_seat);

        let patches = [
            Patch {
                id: PatchId::SouthRich,
                pos: SubPos::from_px(SOUTH_RICH_POS),
                stock: SOUTH_RICH_STOCK,
            },
            Patch {
                id: PatchId::NorthPatch,
                pos: SubPos::from_px(NORTH_PATCH_POS),
                stock: NORTH_PATCH_STOCK,
            },
            Patch {
                id: PatchId::BlueBackup,
                pos: SubPos::from_px(BLUE_BACKUP_POS),
                stock: BACKUP_STOCK,
            },
            Patch {
                id: PatchId::RedBackup,
                pos: SubPos::from_px(RED_BACKUP_POS),
                stock: BACKUP_STOCK,
            },
        ];

        let mut ants = Vec::new();
        let mut next_id = 0usize;

        // Player ants: 6 haulers starting at player's nest, spaced slightly in departure.
        for idx in 0..6 {
            let offset_x = if mirrored { -idx * 8 } else { idx * 8 };
            ants.push(Ant {
                id: next_id,
                seat: player_seat,
                role: AntRole::Hauler,
                pos: SubPos::from_px((player_nest.to_px().0 + offset_x, 0)),
                carrying: false,
                job: AntJob::Gather(PatchId::SouthRich),
                assigned_patch: Some(PatchId::SouthRich),
                delay_ticks: 0,
                wasted_empty_trips: 0,
            });
            next_id += 1;
        }

        if scout_mode == ScoutMode::DedicatedScout {
            ants.push(Ant {
                id: next_id,
                seat: player_seat,
                role: AntRole::DedicatedScout,
                pos: maybe_mirror((-450, -250), mirrored),
                carrying: false,
                job: AntJob::Hold(maybe_mirror(BLUE_WATCH_POS, mirrored)),
                assigned_patch: None,
                delay_ticks: 0,
                wasted_empty_trips: 0,
            });
            next_id += 1;
        }

        // Rival Worker 0 starts ahead on the SouthRich line so it crosses near the bend
        // carrying food around T_0 ~= 190..220 identically in both Field A and Field B.
        ants.push(Ant {
            id: next_id,
            seat: rival_seat,
            role: AntRole::Hauler,
            pos: maybe_mirror((580, -120), mirrored),
            carrying: false,
            job: AntJob::Gather(PatchId::SouthRich),
            assigned_patch: Some(PatchId::SouthRich),
            delay_ticks: 0,
            wasted_empty_trips: 0,
        });
        next_id += 1;

        // Rival Workers 1..=4 depart after a 90-tick wave stagger so they remain deep in fog at T_0.
        let flank_patch = match field {
            Field::ExposedForager => PatchId::NorthPatch,
            Field::ReinforcementsNearby => PatchId::SouthRich,
        };
        for idx in 0..4 {
            let offset_x = if mirrored { idx * 10 } else { -idx * 10 };
            ants.push(Ant {
                id: next_id,
                seat: rival_seat,
                role: AntRole::Hauler,
                pos: SubPos::from_px((rival_nest.to_px().0 + offset_x, 0)),
                carrying: false,
                job: AntJob::Gather(flank_patch),
                assigned_patch: Some(flank_patch),
                delay_ticks: 90,
                wasted_empty_trips: 0,
            });
            next_id += 1;
        }

        // Rival Worker 5 always harvests NorthPatch from t = 0.
        ants.push(Ant {
            id: next_id,
            seat: rival_seat,
            role: AntRole::Hauler,
            pos: rival_nest,
            carrying: false,
            job: AntJob::Gather(PatchId::NorthPatch),
            assigned_patch: Some(PatchId::NorthPatch),
            delay_ticks: 0,
            wasted_empty_trips: 0,
        });

        Self {
            tick: 0,
            scout_mode,
            player_seat,
            stored: [0, 0],
            patches,
            ants,
            winner: None,
        }
    }

    pub const fn static_nest_pos(seat: Seat) -> SubPos {
        match seat {
            Seat::Blue => SubPos::from_px(BLUE_NEST),
            Seat::Red => SubPos::from_px(RED_NEST),
        }
    }

    pub fn nest_pos(&self, seat: Seat) -> SubPos {
        Self::static_nest_pos(seat)
    }

    pub fn observe(&self, seat: Seat) -> PlayerView {
        let mut own_ants = Vec::new();
        let mut viewers = Vec::new();
        for ant in &self.ants {
            if ant.seat == seat {
                viewers.push(ant.pos);
                own_ants.push(OwnAntView {
                    id: ant.id,
                    role: ant.role,
                    pos_px: ant.pos.to_px(),
                    carrying: ant.carrying,
                    assigned_patch: ant.assigned_patch,
                    returning_empty: !ant.carrying && matches!(ant.job, AntJob::ReturnHome),
                });
            }
        }

        let is_visible = |p: SubPos| viewers.iter().any(|&v| dist_sq_sub(v, p) <= SIGHT_SQ_SUB);

        let mut visible_patches = Vec::new();
        for patch in &self.patches {
            if is_visible(patch.pos) {
                visible_patches.push(VisiblePatchView {
                    id: patch.id,
                    pos_px: patch.pos.to_px(),
                    stock: patch.stock,
                });
            }
        }

        let mut visible_enemies = Vec::new();
        for ant in &self.ants {
            if ant.seat != seat && is_visible(ant.pos) {
                visible_enemies.push(VisibleEnemyView {
                    pos_px: ant.pos.to_px(),
                    carrying: ant.carrying,
                });
            }
        }
        visible_enemies.sort_by_key(|e| (e.pos_px.0, e.pos_px.1, e.carrying));

        PlayerView {
            tick: self.tick,
            seat,
            nest: self.nest_pos(seat),
            stored: self.stored[seat_idx(seat)],
            target_food: TARGET_FOOD,
            own_ants,
            visible_patches,
            visible_enemies,
        }
    }

    pub fn apply_orders(&mut self, seat: Seat, orders: &[Order]) {
        for &order in orders {
            match order {
                Order::SetHaulerPatch { worker_id, patch } => {
                    if let Some(ant) = self
                        .ants
                        .iter_mut()
                        .find(|a| a.seat == seat && a.id == worker_id)
                    {
                        ant.assigned_patch = Some(patch);
                        if !ant.carrying {
                            ant.job = AntJob::Gather(patch);
                        }
                    }
                }
                Order::MoveScout(dest) => {
                    if let Some(ant) = self.ants.iter_mut().find(|a| a.seat == seat && a.id == 6) {
                        ant.job = AntJob::Hold(dest);
                    } else if self.scout_mode == ScoutMode::HaulerScout
                        && let Some(ant) =
                            self.ants.iter_mut().find(|a| a.seat == seat && a.id == 0)
                    {
                        ant.job = AntJob::MoveTo(dest);
                    }
                }
                Order::HoldScout(dest) => {
                    if let Some(ant) = self
                        .ants
                        .iter_mut()
                        .find(|a| a.seat == seat && a.role == AntRole::DedicatedScout)
                    {
                        ant.job = AntJob::Hold(dest);
                    }
                }
            }
        }
    }

    pub fn step(&mut self) {
        if self.winner.is_some() {
            return;
        }
        self.tick += 1;

        let blue_nest = self.nest_pos(Seat::Blue);
        let red_nest = self.nest_pos(Seat::Red);
        let arrive_sq = (ARRIVE_PX * SCALE) as i128 * (ARRIVE_PX * SCALE) as i128;

        for idx in 0..self.ants.len() {
            if self.ants[idx].delay_ticks > 0 {
                self.ants[idx].delay_ticks -= 1;
                continue;
            }
            let seat = self.ants[idx].seat;
            let nest = if seat == Seat::Blue {
                blue_nest
            } else {
                red_nest
            };
            let carrying = self.ants[idx].carrying;
            let job = self.ants[idx].job;
            let goal = match job {
                AntJob::Gather(pid) => self.patches[pid.index()].pos,
                AntJob::ReturnHome => nest,
                AntJob::MoveTo(p) | AntJob::Hold(p) => p,
            };

            let pos = self.ants[idx].pos;
            let step_len = if carrying { LADEN_STEP } else { EMPTY_STEP };
            if dist_sq_sub(pos, goal) > arrive_sq {
                let wp = next_waypoint(pos, goal);
                let dx = wp.x - pos.x;
                let dy = wp.y - pos.y;
                let d_sub = isqrt_i128((dx as i128) * (dx as i128) + (dy as i128) * (dy as i128));
                if d_sub <= step_len {
                    self.ants[idx].pos = wp;
                } else if d_sub > 0 {
                    self.ants[idx].pos = SubPos {
                        x: pos.x + (dx * step_len) / d_sub,
                        y: pos.y + (dy * step_len) / d_sub,
                    };
                }
            } else {
                self.ants[idx].pos = goal;
            }

            // Enforce pot boundary clearance (radial slide out of POT_CLEAR_PX).
            let clear_sub = POT_CLEAR_PX * SCALE;
            let clear_sq = (clear_sub as i128) * (clear_sub as i128);
            let p_now = self.ants[idx].pos;
            let r2 = dist_sq_sub(p_now, SubPos { x: 0, y: 0 });
            if r2 < clear_sq && r2 > 0 {
                let r = isqrt_i128(r2);
                self.ants[idx].pos = SubPos {
                    x: (p_now.x * (clear_sub + 4)) / r,
                    y: (p_now.y * (clear_sub + 4)) / r,
                };
            }

            // Arrival / pickup / dropoff resolution.
            let new_pos = self.ants[idx].pos;
            if dist_sq_sub(new_pos, goal) <= arrive_sq {
                match job {
                    AntJob::Gather(pid) => {
                        let p = &mut self.patches[pid.index()];
                        if p.stock > 0 {
                            p.stock -= 1;
                            self.ants[idx].carrying = true;
                            self.ants[idx].job = AntJob::ReturnHome;
                        } else {
                            // Patch stripped! Non-adaptive haulers walk home empty, recording a wasted trip.
                            self.ants[idx].wasted_empty_trips += 1;
                            if self.ants[idx].seat != self.player_seat {
                                // Rival adapts locally upon discovering the empty patch on site.
                                let fallback = if self.ants[idx].seat == Seat::Blue {
                                    PatchId::BlueBackup
                                } else {
                                    PatchId::RedBackup
                                };
                                let next_patch =
                                    if self.patches[PatchId::NorthPatch.index()].stock > 0 {
                                        PatchId::NorthPatch
                                    } else {
                                        fallback
                                    };
                                self.ants[idx].assigned_patch = Some(next_patch);
                                self.ants[idx].job = AntJob::Gather(next_patch);
                            } else {
                                self.ants[idx].job = AntJob::ReturnHome;
                            }
                        }
                    }
                    AntJob::ReturnHome => {
                        if self.ants[idx].carrying {
                            self.ants[idx].carrying = false;
                            self.stored[seat_idx(seat)] += 1;
                        }
                        if let Some(pid) = self.ants[idx].assigned_patch {
                            self.ants[idx].job = AntJob::Gather(pid);
                        }
                    }
                    AntJob::MoveTo(_) => {
                        if let Some(pid) = self.ants[idx].assigned_patch {
                            self.ants[idx].job = AntJob::Gather(pid);
                        }
                    }
                    AntJob::Hold(_) => {}
                }
            }
        }

        // Simultaneous victory check at tick end.
        let p_idx = seat_idx(self.player_seat);
        let r_idx = seat_idx(self.player_seat.other());
        let p_done = self.stored[p_idx] >= TARGET_FOOD;
        let r_done = self.stored[r_idx] >= TARGET_FOOD;
        self.winner = match (p_done, r_done) {
            (true, false) => Some(self.player_seat),
            (false, true) => Some(self.player_seat.other()),
            (true, true) => {
                // Both reached target on exact same tick -> draw represented by None until tick cap,
                // wait: distinguish true simultaneous tie by stopping with winner = None if both done!
                None
            }
            (false, false) => None,
        };
    }

    pub fn is_finished(&self) -> bool {
        let p_done = self.stored[seat_idx(self.player_seat)] >= TARGET_FOOD;
        let r_done = self.stored[seat_idx(self.player_seat.other())] >= TARGET_FOOD;
        p_done || r_done || self.tick >= MAX_TICKS
    }
}
