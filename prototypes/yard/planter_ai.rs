//! The rival can pay for a shorter supply line when the visible harvest
//! justifies both the expedition and the missed trips. No map/seed access.
use super::{Command, Point, distance};

/// Bias a first sweep toward the shared frontier before searching the edges.
/// The only goals here are uncharted cells. Passing a patch along the way
/// reveals it to both the worker allocator and the expedition planner.
pub(super) fn frontier(s: &[f32], home: Point, dir: i32) -> Option<Command> {
    let x = 1800;
    // A roaming home is off the middle row. Sweep the nearer end first,
    // testing the actual target cell instead of reflecting about the nest.
    if home.1 != 1200 {
        for y in [900, 1500, 2100, 300] {
            let target = if home.1 < 1200 { y } else { 2400 - y };
            let cell = (target * 2 / 75) * 96 + x * 2 / 75;
            if s[704 + cell as usize] == 0. {
                return Some((x, target, 0));
            }
        }
        return None;
    }
    for y in [900, 1650, 2100, 300] {
        let local = (y * 2 / 75) * 96 + x * 2 / 75;
        let cell = if dir > 0 { local } else { 6143 - local };
        if s[704 + cell as usize] == 0. {
            return Some((x, home.1 + (y - home.1) * dir, 0));
        }
    }
    None
}

/// Expected labor saved in worker-seconds, after allowing for the march,
/// rival harvesting, loads already committed, and increasingly stale news.
fn savings(s: &[f32], home: Point, site: Point, need: [i32; 2]) -> i32 {
    let mut gain = 0;
    let patches = s[40..296].as_chunks::<16>().0;
    for p in patches {
        if p[4] == 0. || p[2] <= 0. {
            continue;
        }
        let point = (p[0] as i32, p[1] as i32);
        let nearer = distance(point, home) - distance(point, site);
        if nearer <= 0 {
            continue;
        }
        let load = (p[7] as i32).max(1);
        let food = usize::from(p[10] >= 2.);
        let remaining = (p[2] as i32).min(need[food].max(0));
        let trips = remaining / load - p[6] as i32 - p[13] as i32;
        let age = (s[0] - p[9]) as i32;
        let fresh = 45 - age.clamp(0, 45);
        gain += trips.max(0) * nearer * 2 * fresh / (108 * 45);
    }
    gain
}

pub(super) fn founding(s: &[f32], home: Point, dir: i32, need: [i32; 2]) -> Option<Command> {
    if s[553] != 0.
        || s[559] != 0.
        || s[3] < s[560] + s[562]
        || s[4] < s[561]
        || need[0] + need[1] < 30
    {
        return None;
    }
    let mut best = None;
    for (i, pot) in s[576..592].as_chunks::<8>().0.iter().enumerate() {
        if pot[0] == 0. || pot[3] != 0. || pot[6] == 0. {
            continue;
        }
        let point = (pot[1] as i32, pot[2] as i32);
        let march = distance(point, home) / 82;
        if s[1] - s[0] < (march + 25) as f32 {
            continue;
        }
        // A recent opposing procession near this planter will probably
        // arrive first. Its destination is hidden, so this may be wrong.
        if s[568] != 0.
            && s[0] - s[571] < 12.
            && s[565] != 4.
            && distance((s[569] as i32, s[570] as i32), point) < 550
        {
            continue;
        }
        // Four seconds of worker time per provision is a planning estimate.
        let cost = (s[560] + s[561]) as i32 * 4 + march * s[563] as i32;
        let net = savings(s, home, point, need) - cost;
        let key = (net, (point.0 - home.0) * dir, (point.1 - home.1) * dir);
        if net > 0 && best.is_none_or(|(old, _)| key > old) {
            best = Some((key, i));
        }
    }
    best.map(|(_, i)| (-1, -1, 34 + i as u32))
}

/// Estimate travel using workers' current dispatch hubs. A worker already at
/// the daughter can start its next trip there. The nearer hub takes the load.
pub(super) fn costs(s: &[f32], home: Point, patches: &[[f32; 16]]) -> [i32; 16] {
    let mut costs = [0; 16];
    let hub = (s[555] as i32, s[556] as i32);
    let at_hub = s[296..424]
        .as_chunks::<8>()
        .0
        .iter()
        .skip(1)
        .filter(|a| a[6] != 0. && a[7] != 0.)
        .count() as i32;
    let total = (s[9] as i32 - 1).max(1);
    for (i, p) in patches.iter().enumerate() {
        if p[4] == 0. {
            continue;
        }
        let target = (p[0] as i32, p[1] as i32);
        let d = distance(home, target);
        let from_hub = distance(hub, target);
        let outbound = (d * (total - at_hub) + from_hub * at_hub) / total;
        costs[i] = (outbound + from_hub.min(d)) / 2;
    }
    costs
}

#[cfg(test)]
mod tests {
    use super::super::decide;
    use super::*;

    // Rotating the board also exchanges the two planter action codes.
    fn candidate(dir: i32, slot: usize) -> Vec<f32> {
        let mut s = vec![0.; 6848];
        s[0] = 30.;
        s[1] = 300.;
        s[3] = 24.;
        s[4] = 6.;
        s[5] = 70.;
        s[6] = 12.;
        s[8] = 3.;
        s[9] = 7.;
        s[15] = 8.;
        s[16] = 6.;
        s[17] = 1.;
        s[24] = 6.;
        s[27] = (1800 - 1200 * dir) as f32;
        s[28] = 1200.;
        s[552] = 1.;
        s[560..564].copy_from_slice(&[10., 4., 6., 3.]);
        let pot = if dir == 1 { 576 } else { 584 };
        s[pot..pot + 7].copy_from_slice(&[1., 1800., (1200 - 360 * dir) as f32, 0., 1., 30., 1.]);
        let patch = 40 + slot * 16;
        s[patch..patch + 12].copy_from_slice(&[
            1800.,
            (1200 - 220 * dir) as f32,
            36.,
            36.,
            1.,
            0.,
            0.,
            4.,
            0.,
            30.,
            1.,
            1.,
        ]);
        s
    }
    #[test]
    fn order_reflects_the_frontier_and_ignores_food_slot() {
        for i in [0, 5, 15] {
            assert_eq!(decide(&candidate(1, i), 900), (-1, -1, 34));
            assert_eq!(decide(&candidate(-1, i), 900), (-1, -1, 35));
        }
    }

    #[test]
    fn rival_consolidates_when_the_shortcut_cannot_pay() {
        // Can't discover, can't pay, already taken, stale, too little food,
        // too many workers in transit, escrow busy or too little time.
        for (field, value) in [
            (576, 0.),
            (3, 15.),
            (579, 2.),
            (0, 90.),
            (42, 8.),
            (46, 8.),
            (553, 1.),
            (1, 48.),
            (582, 0.),
        ] {
            let mut s = candidate(1, 0);
            s[field] = value;
            assert_eq!(decide(&s, 900), (-1, -1, 33), "field {field}");
        }
    }

    #[test]
    fn a_recent_competing_procession_can_reverse_the_choice() {
        let mut s = candidate(1, 0);
        s[568..572].copy_from_slice(&[1., 1900., 940., 27.]);
        assert_eq!(decide(&s, 900), (-1, -1, 33));
        s[571] = 5.;
        assert_eq!(decide(&s, 900), (-1, -1, 34));
    }

    #[test]
    fn a_daughter_changes_trip_costs_only_for_real_workers() {
        let mut s = candidate(1, 0);
        s[553] = 3.;
        s[555] = 1800.;
        s[556] = 840.;
        let cost = |v: &[f32]| costs(v, (600, 1200), v[40..296].as_chunks::<16>().0)[0];
        let first = cost(&s);
        s[303] = 1.; // Scout
        s[311] = 1.; // Empty slot
        assert_eq!(first, cost(&s));
        s[310] = 1.;
        assert!(cost(&s) < first);
        assert!(cost(&s) > 140);
    }

    #[test]
    fn off_center_scout_checks_the_cell_it_actually_visits() {
        for dir in [-1, 1] {
            for y in [690, 1710] {
                let home = (1800 - 1200 * dir, y);
                let mut s = vec![0.; 6848];
                for _ in 0..4 {
                    let (u, v, _) = frontier(&s, home, dir).unwrap();
                    assert_eq!(u, 1800);
                    assert!((0..2400).contains(&v));
                    let cell = 704 + (v * 2 / 75 * 96 + u * 2 / 75) as usize;
                    assert_eq!(s[cell], 0.);
                    s[cell] = 1.;
                }
                assert_eq!(frontier(&s, home, dir), None);
            }
        }
    }

    #[test]
    fn frontier_only_targets_uncharted_ground_under_rotation() {
        let mut l = candidate(1, 0);
        let mut r = candidate(-1, 0);
        for _ in 0..4 {
            let (x, y, _) = frontier(&l, (600, 1200), 1).unwrap();
            assert_eq!(
                frontier(&r, (3000, 1200), -1),
                Some((3600 - x, 2400 - y, 0))
            );
            let cell = ((y * 2 / 75) * 96 + x * 2 / 75) as usize;
            l[704 + cell] = 1.;
            r[704 + 6143 - cell] = 1.;
        }
        assert_eq!(frontier(&l, (600, 1200), 1), None);
        assert_eq!(frontier(&r, (3000, 1200), -1), None);
    }
}
