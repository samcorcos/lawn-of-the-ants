//! Compare a single scouting order in two copies of the same match.
//! See revisit.md for the prerequisites, commands and limits.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
use engine::{Cmd, WAIT, World};

// Same Center circuit as balance.rs, with the normal rival managing workers.
const PATH: [(i32, i32); 8] = [
    (1410, 0),
    (1280, -660),
    (610, -620),
    (130, -350),
    (-380, 210),
    (110, 590),
    (750, 670),
    (1440, 480),
];
fn act(view: &[f32], tick: u32, next: &mut usize) -> Cmd {
    let base = rival::decide(view, tick);
    if view[301] != 0. || base.2 == 33 || *next >= PATH.len() {
        return base;
    }
    let sign = if view[27] < 1800. { 1 } else { -1 };
    let (x, y) = PATH[*next];
    *next += 1;
    (view[27] as i32 + x * sign, view[28] as i32 + y * sign, 0)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Fork {
    tick: u32,
    slot: usize,
    stale_ticks: u32,
    stock: i32,
    kind: i32,
    patch: (i32, i32),
    explore: Cmd,
    recheck: Cmd,
}
fn distance(a: (i32, i32), b: (i32, i32)) -> i32 {
    ((a.0 - b.0).pow(2) + (a.1 - b.1).pow(2)).isqrt()
}
fn branch(view: &[f32], tick: u32, explore: Cmd, min_age: u32) -> Option<Fork> {
    let (x, y, action) = explore;
    if x < 0 || y < 0 || action != 0 || view[301] != 0. {
        return None;
    }
    let cell = (y * 2 / 75 * 96 + x * 2 / 75) as usize;
    if view[704 + cell] != 0. {
        return None;
    }
    let scout = (view[296] as i32, view[297] as i32);
    let sign = if view[27] < 1800. { 1 } else { -1 };
    let sites = view[40..296].as_chunks::<16>().0;
    let known = |p: &&[f32; 16]| p[4] != 0.;
    let unsnapped = |point| {
        sites
            .iter()
            .filter(known)
            .all(|p| distance(point, (p[0] as i32, p[1] as i32)) > 72)
    };
    if !unsnapped((x, y)) {
        return None;
    }
    sites
        .iter()
        .enumerate()
        .filter_map(|(slot, p)| {
            if p[4] == 0. || p[11] != 0. || p[2] <= 0. || p[10] == 0. {
                return None;
            }
            let stale_ticks = tick.saturating_sub((p[9] * 30.).round() as u32);
            if stale_ticks < min_age {
                return None;
            }
            let patch = (p[0] as i32, p[1] as i32);
            let d = distance(scout, patch);
            if d < 420 || distance((x, y), patch) < 450 {
                return None;
            }
            // Enter the sight radius from the near side. No direct pickup.
            let rx = patch.0 + (scout.0 - patch.0) * 250 / d;
            let ry = patch.1 + (scout.1 - patch.1) * 250 / d;
            if !unsnapped((rx, ry)) {
                return None;
            }
            Some((
                (d, sign * patch.0, sign * patch.1),
                Fork {
                    tick,
                    slot,
                    stale_ticks,
                    stock: p[2] as i32,
                    kind: p[10] as i32,
                    patch,
                    explore,
                    recheck: (rx, ry, 0),
                },
            ))
        })
        .min_by_key(|v| v.0)
        .map(|v| v.1)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Outcome {
    result: u32,
    tick: u32,
    stores: [i32; 3],
    first_refresh: Option<(u32, i32)>,
}
fn play(
    seed: u32,
    seat: usize,
    recheck: bool,
    trace: bool,
    min_age: u32,
    prefix: &mut Vec<(Cmd, Cmd)>,
) -> (Option<Fork>, Outcome) {
    let mut w = World::new(seed);
    let mut next = 0;
    let mut selected: Option<Fork> = None;
    let mut first_refresh = None;
    for tick in (0..=7200).step_by(15) {
        let v = w.view(seat);
        if let Some(f) = selected {
            let offset = 40 + f.slot * 16;
            if v[offset + 9] * 30. > f.tick as f32 && first_refresh.is_none() {
                first_refresh = Some((v[30] as u32, v[offset + 2] as i32));
            }
        }
        if v[2] != 0. {
            return (
                selected,
                Outcome {
                    result: v[2] as u32,
                    tick: v[30] as u32,
                    stores: [v[3] as i32, v[4] as i32, v[7] as i32],
                    first_refresh,
                },
            );
        }
        let ai = rival::decide(&w.view(1 - seat), tick);
        let mut cmd = act(&v, tick, &mut next);
        if selected.is_none() {
            if recheck {
                assert_eq!(prefix[(tick / 15) as usize], (cmd, ai));
            } else {
                prefix.push((cmd, ai));
            }
        }
        if selected.is_none()
            && let Some(f) = branch(&v, tick, cmd, min_age)
        {
            selected = Some(f);
            if recheck {
                cmd = f.recheck;
            }
        }
        if trace && (cmd != WAIT || ai != WAIT) {
            println!("t={tick} seat={seat} revisit={recheck} own={cmd:?} rival={ai:?}");
        }
        let (a, b) = if seat == 0 { (cmd, ai) } else { (ai, cmd) };
        w.step_pair(a, b);
        for _ in 1..15 {
            w.step_pair(WAIT, WAIT);
        }
    }
    panic!("match exceeded deadline")
}
fn main() {
    let args: Vec<_> = std::env::args().collect();
    let parse = |i, default| {
        args.get(i)
            .map(|a: &String| a.parse::<u32>().unwrap())
            .unwrap_or(default)
    };
    let count = parse(1, 128);
    let start = parse(2, 0);
    let mode = args.get(3).map_or("summary", String::as_str);
    assert!(count > 0 && matches!(mode, "summary" | "detail" | "trace"));
    let min_age = parse(4, 15);
    assert!((1..=240).contains(&min_age));
    let mut outcomes = [[[0u32; 6]; 6]; 2];
    let mut absent = [0; 2];
    let mut refreshed = [0; 2];
    let mut earlier = [0; 2];
    let mut lower = [0; 2];
    for seed in start..start.checked_add(count).unwrap() {
        for seat in 0..2 {
            let mut prefix = Vec::new();
            let [a, b] = [false, true]
                .map(|flag| play(seed, seat, flag, mode == "trace", min_age * 30, &mut prefix));
            assert_eq!(a.0, b.0);
            let Some(f) = a.0 else {
                assert_eq!(a.1, b.1);
                absent[seat] += 1;
                continue;
            };
            let (x, y) = (a.1, b.1);
            outcomes[seat][x.result as usize][y.result as usize] += 1;
            if let Some((when, stock)) = y.first_refresh {
                earlier[seat] += u32::from(x.first_refresh.is_none_or(|(t, _)| when < t));
                lower[seat] += u32::from(stock < f.stock);
                refreshed[seat] += 1;
            }
            if mode != "summary" {
                println!("seed={seed} seat={seat} {f:?} explore={x:?} revisit={y:?}");
            }
        }
    }
    for seat in 0..2 {
        println!(
            "seat={seat} maps={count} no_fork={} revisit_refresh={} earlier={} lower={}",
            absent[seat], refreshed[seat], earlier[seat], lower[seat]
        );
        for (i, row) in outcomes[seat].iter().enumerate().skip(1) {
            println!("explore={i} revisit=1..5 {:?}", &row[1..]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_exploration_order_can_win_or_lose() {
        for (seed, target, stock, results) in [
            (115, (1741, 1156, 0), 4, [4, 1]),
            (144, (1669, 1177, 0), 20, [1, 4]),
        ] {
            for seat in 0..2 {
                let mut prefix = Vec::new();
                let [a, b] =
                    [false, true].map(|flag| play(seed, seat, flag, false, 450, &mut prefix));
                assert_eq!(a.0, b.0);
                let f = a.0.unwrap();
                assert_eq!(f.tick, 915);
                if seat == 0 {
                    assert_eq!(f.explore, (1350, 1870, 0));
                    assert_eq!(f.recheck, target);
                }
                assert_eq!(b.1.first_refresh.unwrap().1, stock);
                assert_eq!([a.1.result, b.1.result], results);
            }
        }
    }
}
