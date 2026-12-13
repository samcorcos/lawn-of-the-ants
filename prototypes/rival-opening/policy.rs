//! Frozen Red-blind opening and allocation policy family for Issue #77.
//!
//! All policies read strictly from a single filtered seat observation (`6848` floats)
//! after [`mask_enemy_data`] scrubs all enemy-derived slots, enforce at most one
//! order every two game seconds (`60` ticks at `30 Hz`), and store zero hidden state
//! across ticks.

pub const VIEW_LEN: usize = 6848;
pub const ORDER_INTERVAL_TICKS: u32 = 60;
pub const WAIT: (i32, i32, u32) = (-1, -1, 0);

pub type Cmd = (i32, i32, u32);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Policy {
    RushHomeBrood,
    StripCentralFruit,
    PushEdgeFood,
}

impl Policy {
    pub const ALL: [Self; 3] = [
        Self::RushHomeBrood,
        Self::StripCentralFruit,
        Self::PushEdgeFood,
    ];

    pub const fn name(self) -> &'static str {
        match self {
            Self::RushHomeBrood => "rush_home_brood",
            Self::StripCentralFruit => "strip_central_fruit",
            Self::PushEdgeFood => "push_edge_food",
        }
    }
}

/// Scrubs enemy-derived observation fields from a `World::view` snapshot so a policy
/// cannot read enemy nest coordinates, visible enemy ants, patch enemy traffic counts,
/// enemy frontier convoys, or enemy planter ownership tags. Preserves own state,
/// own fog, last-seen food reports, and engine-computed legal action availability.
pub fn mask_enemy_data(raw: &[f32]) -> Vec<f32> {
    assert_eq!(raw.len(), VIEW_LEN);
    let mut s = raw.to_vec();
    // Enemy nest coordinates and total visible enemy count.
    s[31] = -1.;
    s[32] = -1.;
    s[33] = 0.;
    // Per-patch visible enemy traffic count (`p[13]`).
    for i in 0..16 {
        s[40 + 16 * i + 13] = 0.;
    }
    // Packed visible enemy ant slots.
    s[424..552].fill(0.);
    // Enemy frontier convoy visibility and last sighting.
    s[565..572].copy_from_slice(&[0., -1., -1., 0., -1., -1., -1.]);
    // Scrub enemy planter ownership tag (`visit.owner == 2.`) while keeping legal `can_send`.
    for i in 0..2 {
        let b = 576 + 8 * i;
        if s[b + 3] == 2. {
            s[b + 3] = 0.;
        }
    }
    s
}

#[inline]
fn dist(a: (i32, i32), b: (i32, i32)) -> i32 {
    let dx = i64::from(a.0 - b.0);
    let dy = i64::from(a.1 - b.1);
    ((dx * dx + dy * dy) as u64).isqrt() as i32
}

#[inline]
fn to_world(home: (i32, i32), wx: i32, wy: i32) -> (i32, i32) {
    let px = if home.0 < 1800 { wx } else { 3600 - wx };
    let py = if home.1 < 1200 { wy } else { 2400 - wy };
    (px, py)
}

#[inline]
fn cell_charted(s: &[f32], x: i32, y: i32) -> bool {
    let col = (x.clamp(0, 3599) * 2 / 75).clamp(0, 95) as usize;
    let row = (y.clamp(0, 2399) * 2 / 75).clamp(0, 63) as usize;
    s[704 + row * 96 + col] != 0.
}

#[derive(Clone, Copy)]
struct Patch {
    slot: usize,
    pos: (i32, i32),
    stock: i32,
    kind: i32,
    load: i32,
    assigned: i32,
    away: i32,
    effective_stock: i32,
    dist_home: i32,
    dist_hub: i32,
    dist_scout: i32,
    tie_key: (i32, i32),
    discovered: bool,
}

fn read_patches(
    s: &[f32],
    home: (i32, i32),
    hub: Option<(i32, i32)>,
    scout: (i32, i32),
) -> Vec<Patch> {
    let dir_x = if home.0 < 1800 { 1 } else { -1 };
    let dir_y = if home.1 < 1200 { 1 } else { -1 };
    let mut outbound_counts = [0i32; 16];
    for ant in s[296..424].as_chunks::<8>().0.iter().skip(1) {
        if ant[6] != 0. && ant[5] == 1. && ant[4] >= 0. {
            let route = ant[4] as usize;
            if route < 16 {
                outbound_counts[route] += 1;
            }
        }
    }
    let mut out = Vec::new();
    for (slot, p) in s[40..296].as_chunks::<16>().0.iter().enumerate() {
        if p[4] == 0. {
            continue;
        }
        let pos = (p[0] as i32, p[1] as i32);
        let stock = p[2] as i32;
        let kind = p[10] as i32;
        let load = (p[7] as i32).max(1);
        let outbound = outbound_counts[slot];
        let effective_stock = if kind == 0 {
            stock
        } else {
            (stock - outbound * load).max(0)
        };
        let d_home = dist(pos, home);
        let d_hub = hub.map_or(d_home, |h| d_home.min(dist(pos, h)));
        out.push(Patch {
            slot,
            pos,
            stock,
            kind,
            load,
            assigned: p[5] as i32,
            away: p[6] as i32,
            effective_stock,
            dist_home: d_home,
            dist_hub: d_hub,
            dist_scout: dist(pos, scout),
            tie_key: ((pos.0 - home.0) * dir_x, (pos.1 - home.1) * dir_y),
            discovered: p[14] != 0.,
        });
    }
    out
}

fn supply_and_need(s: &[f32]) -> ([i32; 2], [i32; 2], i32) {
    let sites = s[40..296].as_chunks::<16>().0;
    let mut supply = [s[3] as i32, s[4] as i32];
    for ant in s[296..424].as_chunks::<8>().0 {
        if ant[6] != 0. && ant[3] > 0. && ant[4] >= 0. {
            let route = ant[4] as usize;
            if route < 16 && sites[route][4] != 0. {
                let is_protein = usize::from(sites[route][10] >= 2.);
                supply[is_protein] += ant[3] as i32;
            }
        }
    }
    let broods_left = (s[8] as i32 - s[7] as i32 - i32::from(s[12] != 0.)).max(0);
    let reserve = (s[9] as i32 / 2).max(6);
    let need_sugar = (s[5] as i32 + broods_left * s[15] as i32 + reserve - supply[0]).max(0);
    let need_protein = (s[6] as i32 + broods_left * s[16] as i32 - supply[1]).max(0);
    (supply, [need_sugar, need_protein], broods_left)
}

fn next_waypoint(s: &[f32], home: (i32, i32), waypoints: &[(i32, i32)]) -> Option<(i32, i32)> {
    for &(wx, wy) in waypoints {
        let (px, py) = to_world(home, wx, wy);
        if !cell_charted(s, px, py) {
            return Some((px, py));
        }
    }
    None
}

fn fallback_explore(s: &[f32], home: (i32, i32), scout: (i32, i32)) -> Option<(i32, i32)> {
    let dir_x = if home.0 < 1800 { 1 } else { -1 };
    let dir_y = if home.1 < 1200 { 1 } else { -1 };
    let mut best = None;
    for gy in (4..61).step_by(6) {
        for gx in (4..93).step_by(6) {
            let col = if dir_x == 1 { gx } else { 95 - gx };
            let row = if dir_y == 1 { gy } else { 63 - gy };
            if s[704 + row * 96 + col] != 0. {
                continue;
            }
            let px = (col as i32 * 75 + 37) / 2;
            let py = (row as i32 * 75 + 37) / 2;
            let score = -dist((px, py), scout) - dist((px, py), home) / 2;
            if best.is_none_or(|(b, _)| score > b) {
                best = Some((score, (px, py)));
            }
        }
    }
    best.map(|(_, pos)| pos)
}

fn maybe_found(
    s: &[f32],
    home: (i32, i32),
    patches: &[Patch],
    need: [i32; 2],
    policy: Policy,
) -> Option<Cmd> {
    if matches!(policy, Policy::RushHomeBrood) {
        return None;
    }
    if s[553] != 0. || s[559] != 0. || s[3] < s[560] + s[562] || s[4] < s[561] {
        return None;
    }
    if need[0] + need[1] < 30 {
        return None;
    }
    let dir_x = if home.0 < 1800 { 1 } else { -1 };
    let dir_y = if home.1 < 1200 { 1 } else { -1 };
    let mut best = None;
    for i in 0..2 {
        let b = 576 + 8 * i;
        if s[b] == 0. || s[b + 6] == 0. {
            continue;
        }
        let pot = (s[b + 1] as i32, s[b + 2] as i32);
        let march = dist(pot, home) / 82;
        if s[1] - s[0] < (march + 25) as f32 {
            continue;
        }
        let mut gain = 0;
        for p in patches {
            if p.effective_stock <= 0 {
                continue;
            }
            let nearer = p.dist_home - dist(p.pos, pot);
            if nearer <= 0 {
                continue;
            }
            let food = usize::from(p.kind >= 2);
            let rem = p.effective_stock.min(need[food]);
            let trips = rem / p.load;
            gain += trips * nearer * 2 / 108;
        }
        let cost = (s[560] + s[561]) as i32 * 4 + march * s[563] as i32;
        let net = gain - cost;
        let key = (net, (pot.0 - home.0) * dir_x, (pot.1 - home.1) * dir_y);
        if net > 0 && best.is_none_or(|(old, _)| key > old) {
            best = Some((key, i));
        }
    }
    best.map(|(_, i)| (-1, -1, 34 + i as u32))
}

fn decide_masked(s: &[f32], tick: u32, policy: Policy, sym_planters: bool) -> Cmd {
    if s[2] != 0. || !tick.is_multiple_of(ORDER_INTERVAL_TICKS) {
        return WAIT;
    }

    let home = (s[27] as i32, s[28] as i32);
    let hub = (s[553] == 3.).then_some((s[555] as i32, s[556] as i32));
    let scout = (s[296] as i32, s[297] as i32);
    let scout_state = s[301] as i32;
    let scout_goal = (s[18] as i32, s[19] as i32);
    let free_workers = s[24] as i32;
    let total_workers = (s[9] as i32 - 1 - i32::from(s[12] != 0.)).max(0);
    let (supply, need, broods_left) = supply_and_need(s);
    let patches = read_patches(s, home, hub, scout);

    let sugar_reserve = match policy {
        Policy::RushHomeBrood => 2,
        _ => (s[9] as i32 / 6).max(3),
    };
    let starving = supply[0] < sugar_reserve;

    if let Some(cmd) = maybe_found(s, home, &patches, need, policy) {
        return cmd;
    }

    if broods_left > 0 && s[17] != 0. && s[3] as i32 >= s[15] as i32 + sugar_reserve {
        return (-1, -1, 33);
    }

    let protein_inflight_or_assigned: i32 = patches
        .iter()
        .filter(|p| p.kind >= 2)
        .map(|p| p.assigned.max(p.away) * p.load)
        .sum();
    let protein_still_needed = (need[1] - protein_inflight_or_assigned).max(0);

    let visible_protein: i32 = patches
        .iter()
        .filter(|p| p.kind >= 2)
        .map(|p| p.effective_stock)
        .sum();
    let visible_sugar: i32 = patches
        .iter()
        .filter(|p| p.kind < 2)
        .map(|p| p.effective_stock)
        .sum();
    let enough_mapped = visible_protein >= need[1]
        && (visible_sugar >= need[0] || patches.iter().any(|p| p.kind == 0));

    let patch_priority = |p: &Patch, for_scout: bool| -> Option<(i32, (i32, i32))> {
        if p.effective_stock <= 0 {
            return None;
        }
        let is_protein = p.kind >= 2;
        if is_protein && need[1] <= 0 {
            return None;
        }
        let d = if for_scout {
            p.dist_scout + p.dist_hub
        } else {
            p.dist_hub * 2
        };
        let is_central = (p.pos.0 - 1800).abs() <= 220;
        let is_edge_far = p.dist_home >= 800
            || p.pos.0 <= 380
            || p.pos.0 >= 3220
            || p.pos.1 <= 450
            || p.pos.1 >= 1950;

        let base_urgency = if starving && !is_protein {
            16
        } else if is_protein && supply[1] < s[16] as i32 && broods_left > 0 {
            11
        } else if is_protein && protein_still_needed > 0 {
            9
        } else if is_protein || (s[3] as i32 >= s[5] as i32 && broods_left == 0) {
            2
        } else {
            8
        };

        let policy_bonus = match policy {
            Policy::RushHomeBrood => {
                let near_bonus = if p.dist_home <= 750 { 2 } else { 0 };
                let load_bonus = if p.load == 4 { 3 } else { 0 };
                base_urgency + near_bonus + load_bonus
            }
            Policy::StripCentralFruit => {
                if is_central && p.kind == 1 {
                    base_urgency + 8
                } else if is_central && p.kind == 3 && protein_still_needed > 0 {
                    base_urgency + 6
                } else if p.load == 4 {
                    base_urgency + 3
                } else {
                    base_urgency
                }
            }
            Policy::PushEdgeFood => {
                if is_edge_far && p.load == 4 {
                    base_urgency + 8
                } else if is_edge_far {
                    base_urgency + 5
                } else if p.load == 4 {
                    base_urgency + 2
                } else {
                    base_urgency
                }
            }
        };

        let load_cap = p.load.min(p.effective_stock);
        let merit = policy_bonus * load_cap * 10_000 / (d + 140 * p.assigned).max(1);
        Some((merit, p.tie_key))
    };

    let best_worker_add = patches
        .iter()
        .filter(|p| {
            if p.effective_stock <= 0 {
                return false;
            }
            if p.kind >= 2 && protein_still_needed <= 0 {
                return false;
            }
            let max_useful = if p.kind == 0 {
                total_workers.max(1)
            } else {
                let by_stock = (p.stock + p.load - 1) / p.load;
                if p.kind >= 2 {
                    by_stock.min((need[1] + p.load - 1) / p.load)
                } else {
                    by_stock
                }
            };
            p.assigned < max_useful
        })
        .filter_map(|p| patch_priority(p, false).map(|k| (k, p.slot)))
        .max_by_key(|&(k, _)| k)
        .map(|(_, slot)| slot);

    if free_workers > 0
        && let Some(slot) = best_worker_add
        && (tick > 0 || scout_state == 2)
    {
        return (-1, -1, 1 + slot as u32);
    }

    if let Some(cut) = patches
        .iter()
        .filter(|p| {
            p.assigned > 0
                && (p.stock <= 0
                    || (p.kind >= 2
                        && (need[1] <= 0 || protein_inflight_or_assigned > need[1] + p.load))
                    || (p.kind != 0 && p.effective_stock <= 0 && p.assigned > p.away))
        })
        .max_by_key(|p| (p.assigned, p.tie_key))
    {
        return (-1, -1, 17 + cut.slot as u32);
    }

    let waypoints: &[(i32, i32)] = match policy {
        Policy::RushHomeBrood => &[
            (1800, 900),
            (1660, 1200),
            (1800, 530),
            (1800, 1500),
            (1200, 1200),
            (600, 1710),
            (230, 1200),
            (1800, 205),
        ],
        Policy::StripCentralFruit => &[
            (1800, 900),
            (1660, 1200),
            (1800, 530),
            (1800, 1500),
            (1800, 205),
            (1800, 1870),
            (1800, 2195),
            (1200, 1200),
            (230, 1200),
        ],
        Policy::PushEdgeFood => &[
            (230, 1200),
            (600, 1710),
            (1200, 1200),
            (1550, 220),
            (1800, 205),
            (1800, 900),
            (1800, 530),
            (2400, 250),
            (3370, 1200),
        ],
    };

    let need_more_protein_mapped = visible_protein < need[1];
    let best_scout_haul = patches
        .iter()
        .filter_map(|p| {
            let (merit, key) = patch_priority(p, true)?;
            if need_more_protein_mapped && !starving && p.kind < 2 {
                return None;
            }
            let haul_ok = match policy {
                Policy::RushHomeBrood => {
                    starving
                        || enough_mapped
                        || (p.kind >= 2 && protein_still_needed > 0 && p.load == 4)
                        || !p.discovered
                }
                Policy::StripCentralFruit => {
                    // Frozen policy limitation: checks only planter slot 0 (north, `s[576]`).
                    // The separate symmetrical control (`sym_planters = true`) checks both
                    // north (`s[576]`) and south (`s[584]`) planter slots.
                    let planter_ready = if sym_planters {
                        s[553] != 0. || s[576] != 0. || s[584] != 0.
                    } else {
                        s[553] != 0. || s[576] != 0.
                    };
                    starving
                        || (planter_ready && (p.pos.0 - 1800).abs() <= 220 && p.load == 4)
                        || enough_mapped
                }
                Policy::PushEdgeFood => {
                    starving
                        || ((p.dist_home >= 750
                            || p.pos.0 <= 380
                            || p.pos.0 >= 3220
                            || p.pos.1 <= 450
                            || p.pos.1 >= 1950)
                            && (p.load == 4 || (p.kind >= 2 && protein_still_needed > 0)))
                        || enough_mapped
                }
            };
            haul_ok.then_some(((merit, key), p.pos))
        })
        .max_by_key(|&(k, _)| k)
        .map(|(_, pos)| pos);

    let desired_scout = if starving {
        best_scout_haul.or_else(|| next_waypoint(s, home, waypoints))
    } else if need_more_protein_mapped {
        next_waypoint(s, home, waypoints)
            .or_else(|| fallback_explore(s, home, scout))
            .or(best_scout_haul)
    } else {
        match policy {
            Policy::RushHomeBrood => best_scout_haul
                .or_else(|| next_waypoint(s, home, waypoints))
                .or_else(|| fallback_explore(s, home, scout)),
            Policy::StripCentralFruit => {
                if s[553] == 3. || enough_mapped {
                    best_scout_haul
                        .or_else(|| next_waypoint(s, home, waypoints))
                        .or_else(|| fallback_explore(s, home, scout))
                } else {
                    next_waypoint(s, home, waypoints)
                        .or(best_scout_haul)
                        .or_else(|| fallback_explore(s, home, scout))
                }
            }
            Policy::PushEdgeFood => best_scout_haul
                .or_else(|| next_waypoint(s, home, waypoints))
                .or_else(|| fallback_explore(s, home, scout)),
        }
    };

    if scout_state < 2
        && let Some((tx, ty)) = desired_scout
        && (scout_state == 0 || dist(scout_goal, (tx, ty)) > 48)
    {
        return (tx, ty, 0);
    }

    if free_workers > 0
        && let Some(slot) = best_worker_add
    {
        return (-1, -1, 1 + slot as u32);
    }

    if free_workers == 0
        && let Some(best_slot) = best_worker_add
    {
        let best_p = patches.iter().find(|p| p.slot == best_slot).unwrap();
        let best_score = patch_priority(best_p, false).map_or(0, |(m, _)| m);
        let worst_assigned = patches
            .iter()
            .filter(|p| p.slot != best_slot && p.assigned > 0)
            .map(|p| (patch_priority(p, false).map_or(0, |(m, _)| m), p.slot))
            .min_by_key(|&(m, _)| m);
        if let Some((worst_m, _)) = worst_assigned
            && best_score > worst_m * 3 / 2
        {
            return (-1, -1, 1 + best_slot as u32);
        }
    }

    WAIT
}

/// Public entry point for the three frozen policies: scrubs all enemy fields from
/// `raw_view` before deciding.
pub fn decide(raw_view: &[f32], tick: u32, policy: Policy) -> Cmd {
    let masked = mask_enemy_data(raw_view);
    decide_masked(&masked, tick, policy, false)
}

/// Separate symmetrical control for `StripCentralFruit` that checks both north (`s[576]`)
/// and south (`s[584]`) planter slots. Kept distinct from the frozen policy so held-out
/// counts are never mixed.
pub fn decide_strip_central_fruit_sym(raw_view: &[f32], tick: u32) -> Cmd {
    let masked = mask_enemy_data(raw_view);
    decide_masked(&masked, tick, Policy::StripCentralFruit, true)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_view() -> Vec<f32> {
        let mut s = vec![0.; VIEW_LEN];
        s[1] = 300.;
        s[3] = 24.;
        s[5] = 70.;
        s[6] = 12.;
        s[8] = 3.;
        s[9] = 7.;
        s[15] = 8.;
        s[16] = 6.;
        s[23] = 14.;
        s[24] = 6.;
        s[27] = 600.;
        s[28] = 690.;
        s[296] = 600.;
        s[297] = 690.;
        s[300] = -1.;
        s[302] = 1.;
        s[552] = 1.;
        s[560..564].copy_from_slice(&[10., 4., 6., 3.]);
        let b = 40;
        s[b..b + 15].copy_from_slice(&[
            880., 690., 14., 14., 1., 0., 0., 2., 0., 0., 0., 1., 0., 0., 0.,
        ]);
        s
    }

    #[test]
    fn order_cadence_capped_at_once_per_two_seconds() {
        let s = sample_view();
        for policy in Policy::ALL {
            for tick in 0..180 {
                let cmd = decide(&s, tick, policy);
                if tick % ORDER_INTERVAL_TICKS != 0 {
                    assert_eq!(cmd, WAIT, "non-multiple of 60 issued order at tick {tick}");
                }
            }
        }
    }

    #[test]
    fn observation_poisoning_enemy_fields_cannot_alter_decision() {
        let clean = sample_view();
        let mut poisoned = clean.clone();
        poisoned[31] = 3000.;
        poisoned[32] = 1710.;
        poisoned[33] = 9.;
        for i in 0..16 {
            poisoned[40 + 16 * i + 13] = 5.;
        }
        for slot in 0..16 {
            let off = 424 + 8 * slot;
            poisoned[off..off + 7].copy_from_slice(&[1800., 1200., 1., 4., -1., 1., 1.]);
        }
        poisoned[565..572].copy_from_slice(&[2., 1800., 900., 1., 1800., 900., 10.]);
        poisoned[576..583].copy_from_slice(&[1., 1800., 840., 2., 1., 5., 0.]);
        poisoned[584..591].copy_from_slice(&[1., 1800., 1560., 2., 1., 5., 0.]);

        for policy in Policy::ALL {
            for tick in [0, 60, 120, 600, 1800] {
                assert_eq!(
                    decide(&clean, tick, policy),
                    decide(&poisoned, tick, policy),
                    "policy {policy:?} differed at tick {tick} under enemy poisoning"
                );
            }
        }
    }

    #[test]
    fn single_orders_are_never_combined_tuples() {
        let mut s = sample_view();
        s[3] = 30.;
        s[4] = 8.;
        s[17] = 1.;
        for policy in Policy::ALL {
            for tick in [0, 60, 120] {
                let (x, y, act) = decide(&s, tick, policy);
                if act == 0 {
                    assert!(
                        (x == -1 && y == -1)
                            || ((0..=3600).contains(&x) && (0..=2400).contains(&y))
                    );
                } else {
                    assert_eq!((x, y), (-1, -1));
                    assert!((1..=35).contains(&act));
                }
            }
        }
    }

    #[test]
    fn symmetrical_strip_control_respects_cadence_and_south_planter() {
        let mut s = sample_view();
        s[24] = 0.; // no free workers, so scout haul decision is exercised
        s[301] = 0.; // scout idle
        // Add a central plum (`load = 4`, `kind = 1`) and a charted protein patch so protein is met.
        let p1 = 40 + 16;
        s[p1..p1 + 15].copy_from_slice(&[
            1800., 1500., 36., 36., 1., 0., 0., 4., 0., 0., 1., 1., 0., 0., 0.,
        ]);
        let p2 = 40 + 32;
        s[p2..p2 + 15].copy_from_slice(&[
            1800., 1200., 24., 24., 1., 0., 0., 4., 0., 0., 3., 1., 0., 0., 0.,
        ]);
        // Only south planter (`s[584]`) is known; north (`s[576]`) is 0.
        s[576] = 0.;
        s[584] = 1.;
        assert_eq!(decide_strip_central_fruit_sym(&s, 15), WAIT);
        // Under enemy poisoning, symmetrical control still produces identical commands.
        let mut poisoned = s.clone();
        poisoned[33] = 5.;
        poisoned[584 + 3] = 2.;
        assert_eq!(
            decide_strip_central_fruit_sym(&s, 60),
            decide_strip_central_fruit_sym(&poisoned, 60)
        );
    }
}
