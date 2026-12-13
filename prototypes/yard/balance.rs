//! Deterministic paired exploratory benchmarks. No seed or full world passed to either decision function.
//! rustc -O --edition 2024 balance.rs -o /tmp/yard-check
//! /tmp/yard-check [seed count] [first seed] [policy or all] [summary|csv|trace]
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
use engine::{Cmd, WAIT, World};

#[derive(Debug, Clone, Copy, PartialEq)]
enum Plan {
    Idle,
    Clover,
    Tour,
    Ring,
    Center,
    North,
    South,
    Raid,
    Slow,
    Sweep,
    Pace,
    Steady,
    Calm,
    Mirror,
}
use Plan::*;
const PLANS: [Plan; 14] = [
    Idle, Clover, Tour, Ring, Center, North, South, Raid, Slow, Sweep, Pace, Steady, Calm, Mirror,
];

// Each route is a blind circuit in coordinates relative to the player's nest.
// Observe resources while moving. No layout lookup or slot-based guesses.
fn path(p: Plan) -> &'static [(i32, i32)] {
    match p {
        Ring | Slow => &[
            (480, 0),
            (260, -520),
            (-350, -460),
            (-390, 370),
            (260, 590),
            (840, 460),
            (1320, 0),
            (1150, -630),
            (700, -840),
        ],
        North => &[
            (310, -640),
            (1050, -650),
            (1500, -390),
            (1210, 370),
            (720, 680),
            (160, 450),
            (-400, 0),
        ],
        South => &[
            (310, 640),
            (1050, 650),
            (1500, 390),
            (1210, -370),
            (720, -680),
            (160, -450),
            (-400, 0),
        ],
        Sweep | Pace | Steady | Calm => &[
            (1220, -330),
            (1190, 735),
            (670, 645),
            (50, 360),
            (-320, 0),
            (-55, -475),
            (450, -595),
            (1250, -830),
        ],
        Raid => &[
            (2450, 0),
            (1910, -620),
            (1220, -520),
            (1110, 420),
            (710, 650),
            (220, 580),
            (140, -530),
        ],
        _ => &[
            (1410, 0),
            (1280, -660),
            (610, -620),
            (130, -350),
            (-380, 210),
            (110, 590),
            (750, 670),
            (1440, 480),
        ],
    }
}
#[derive(Default)]
struct Person {
    next: usize,
}
impl Person {
    fn act(&mut self, s: &[f32], tick: u32, p: Plan) -> Cmd {
        if p == Mirror {
            return rival::decide(s, tick);
        }
        if p == Idle
            || p == Steady && !tick.is_multiple_of(30)
            || matches!(p, Slow | Pace | Calm) && !tick.is_multiple_of(60)
        {
            return WAIT;
        }
        let pos = (s[27] as i32, s[28] as i32);
        let sign = if pos.0 < 1800 { 1 } else { -1 };
        let scout_idle = s[301] == 0.;
        let at = |i: usize, j: usize| s[40 + 16 * i + j] as i32;
        let remaining = (s[8] as i32 - s[7] as i32 - i32::from(s[12] != 0.)).max(0);
        let protein = remaining * s[16] as i32 + s[6] as i32 - s[4] as i32;
        if !matches!(p, Clover | Tour) && remaining > 0 && s[17] > 0. && s[3] >= s[15] + 4. {
            return (-1, -1, 33);
        }
        let route = path(p);
        if p != Clover && scout_idle && self.next < route.len() {
            let (x, y) = route[self.next];
            self.next += 1;
            return (pos.0 + x * sign, pos.1 + y * sign, 0);
        }
        // Estimate remaining demand after inbound loads using only our own ants.
        let mut inbound = [0; 16];
        for ant in s[296..424].as_chunks::<8>().0 {
            if ant[6] > 0. && ant[4] >= 0. && ant[3] > 0. {
                inbound[ant[4] as usize] += ant[3] as i32;
            }
        }
        let mut known: Vec<_> = (0..16).filter(|&i| at(i, 4) > 0).collect();
        known.sort_unstable_by_key(|&i| ((at(i, 0) - pos.0) * sign, (at(i, 1) - pos.1) * sign));
        let need = protein
            - known
                .iter()
                .filter(|&&i| at(i, 10) >= 2)
                .map(|&i| inbound[i])
                .sum::<i32>();
        let mut want = [0i32; 16];
        let mut protein_quota = if need <= 0 {
            0
        } else if s[3] < 6. {
            1
        } else {
            (s[9] as i32 / 2).max(2)
        };
        let score = |i: usize, already: i32| {
            let kind = at(i, 10);
            let stock = at(i, 2);
            let load = at(i, 7).max(1);
            if (kind != 0 && stock <= already * load) || (kind == 0 && already >= 3) {
                return 0;
            }
            let near = ((at(i, 0) - pos.0).abs() + (at(i, 1) - pos.1).abs()).max(1);
            let freshness = if stock == 0 { 1 } else { 4 };
            let quality = if matches!(p, Center | Sweep | Pace | Steady | Calm) && kind == 1 {
                2
            } else {
                1
            };
            quality * freshness * load * 100000 / (near * (already + 2))
        };
        let free = s[24] as i32;
        let count = free + known.iter().map(|&i| at(i, 5)).sum::<i32>();
        for _ in 0..count {
            let mut best = None;
            let mut high = 0;
            for &i in &known {
                let kind = at(i, 10);
                let is_p = kind >= 2;
                if is_p && protein_quota <= 0 {
                    continue;
                }
                if p == Clover && kind != 0 {
                    continue;
                }
                let merit = score(i, want[i]) * if is_p { 20 } else { 1 };
                if merit > high {
                    high = merit;
                    best = Some(i);
                }
            }
            if let Some(i) = best {
                want[i] += 1;
                if at(i, 10) >= 2 {
                    protein_quota -= 1;
                }
            } else {
                break;
            }
        }
        if matches!(p, Steady | Calm) {
            let choice = known
                .iter()
                .copied()
                .filter(|&i| {
                    want[i] > at(i, 5)
                        && (free > 0
                            || want[i] > 1 && at(i, 5) == 0
                            || known
                                .iter()
                                .any(|&j| at(j, 2) == 0 && at(j, 10) != 0 && at(j, 5) > 0))
                })
                .max_by_key(|&i| want[i] - at(i, 5));
            if let Some(i) = choice {
                return (-1, -1, i as u32 + 1);
            }
        } else if p != Tour || tick < 60 {
            let shortage = known
                .iter()
                .copied()
                .filter(|&i| want[i] > at(i, 5))
                .max_by_key(|&i| want[i] - at(i, 5));
            if free > 0
                && let Some(i) = shortage
            {
                return (-1, -1, i as u32 + 1);
            }
            if let Some(i) = known
                .iter()
                .copied()
                .filter(|&i| want[i] < at(i, 5))
                .max_by_key(|&i| at(i, 5) - want[i])
            {
                return (-1, -1, i as u32 + 17);
            }
        }
        if !matches!(p, Clover | Tour)
            && scout_idle
            && let Some(i) = known
                .iter()
                .copied()
                .filter(|&i| at(i, 2) > 0 && (need > 0 || at(i, 10) < 2))
                .max_by_key(|&i| score(i, 0) * (if at(i, 10) >= 2 { 2 } else { 1 }))
        {
            return (at(i, 0), at(i, 1), 0);
        }
        WAIT
    }
}
#[derive(Default)]
struct Row {
    result: usize,
    time: f32,
    seen: usize,
    first_contact: Option<f32>,
    enemy_nest: bool,
    inputs: u32,
    food: [i32; 3],
    foe: [i32; 3],
    fog: f32,
}
fn play(seed: u32, p: Plan, side: usize, trace: bool) -> Row {
    let mut actor = Person::default();
    let mut w = World::new(seed);
    let mut row = Row::default();
    for tick in (0..=12000).step_by(15) {
        let s = w.view(side);
        let t = w.view(1 - side);
        if s[33] > 0. && row.first_contact.is_none() {
            row.first_contact = Some(s[0]);
        }
        if s[31] >= 0. {
            row.enemy_nest = true;
        }
        if s[2] != 0. {
            row.result = s[2] as usize;
            row.time = s[0];
            row.seen = (0..16).filter(|&i| s[44 + 16 * i] != 0.).count();
            row.fog = s[29];
            row.food = [s[3] as i32, s[4] as i32, s[7] as i32];
            row.foe = [t[3] as i32, t[4] as i32, t[7] as i32];
            return row;
        }
        let cmd = actor.act(&s, tick, p);
        let ai = rival::decide(&t, tick);
        if trace && (tick % 150 == 0 || cmd != WAIT || ai != WAIT) {
            eprintln!(
                "{:5.1}s S{:3} P{:3} B{} :: S{:3} P{:3} B{} {:?} vs {:?} seen {} foe {}",
                s[0],
                s[3],
                s[4],
                s[7],
                t[3],
                t[4],
                t[7],
                cmd,
                ai,
                (0..16).filter(|&i| s[44 + 16 * i] > 0.).count(),
                s[33]
            );
        }
        if cmd != WAIT {
            row.inputs += 1;
        }
        for st in 0..15 {
            let (a, b) = if st > 0 {
                (WAIT, WAIT)
            } else if side == 0 {
                (cmd, ai)
            } else {
                (ai, cmd)
            };
            w.step_pair(a, b);
        }
    }
    panic!("no end")
}
fn main() {
    let args = std::env::args().collect::<Vec<_>>();
    let arg = |i: usize, d: &'static str| args.get(i).map(String::as_str).unwrap_or(d);
    let count: u32 = arg(1, "12").parse().unwrap();
    let start: u32 = arg(2, "0").parse().unwrap();
    assert!(count > 0);
    let filter = arg(3, "all");
    let mode = arg(4, "summary");
    assert!(
        matches!(mode, "summary" | "trace" | "csv"),
        "Expected summary, csv or trace"
    );
    assert!(
        filter == "all"
            || PLANS
                .iter()
                .any(|p| filter.eq_ignore_ascii_case(&format!("{p:?}"))),
        "Unknown policy"
    );
    let csv = mode == "csv";
    if csv {
        println!(
            "policy,seed,side,result,time,seen,contact,nest,inputs,sugar,protein,broods,rival_s,rival_p,rival_b,fog"
        )
    } else {
        println!(
            "Wins per {count} seed(s) per side; other columns pool both seats. Contact is sampled every 0.5s.\nPolicy   Left Right Loss Timeout Starve Draw Contact Nest   Mean sec Sites Inputs"
        )
    }
    let mut beat = vec![false; count as usize];
    for p in PLANS {
        if filter != "all" && !filter.eq_ignore_ascii_case(&format!("{p:?}")) {
            continue;
        }
        let mut wins = [0; 2];
        let mut end = [0; 6];
        let (mut contact, mut nest, mut time, mut seen, mut actions) = (0, 0, 0., 0, 0);
        for seed in start..start + count {
            for (side, won) in wins.iter_mut().enumerate() {
                let r = play(seed, p, side, mode == "trace");
                if r.result == 1 {
                    *won += 1;
                    if side == 0 && p != Mirror {
                        beat[(seed - start) as usize] = true
                    }
                }
                end[r.result] += 1;
                if r.first_contact.is_some() {
                    contact += 1
                }
                if r.enemy_nest {
                    nest += 1
                }
                time += r.time;
                seen += r.seen;
                actions += r.inputs;
                if csv {
                    println!(
                        "{p:?},{seed},{side},{},{:.2},{},{},{},{},{},{},{},{},{},{},{:.3}",
                        r.result,
                        r.time,
                        r.seen,
                        r.first_contact.unwrap_or(-1.),
                        r.enemy_nest,
                        r.inputs,
                        r.food[0],
                        r.food[1],
                        r.food[2],
                        r.foe[0],
                        r.foe[1],
                        r.foe[2],
                        r.fog
                    )
                }
            }
        }
        let n = 2. * count as f32;
        if !csv {
            println!(
                "{:<8}{:4}{:6}{:5}{:8}{:7}{:5}{:8}{:5}{:11.1}{:6.1}{:7.1}",
                format!("{p:?}"),
                wins[0],
                wins[1],
                end[4],
                end[2],
                end[3],
                end[5],
                contact,
                nest,
                time / n,
                seen as f32 / n,
                actions as f32 / n
            );
        }
    }
    if !csv && filter == "all" {
        println!(
            "No winning non-mirror script as left player on seeds {:?}",
            (start..start + count)
                .filter(|i| !beat[(i - start) as usize])
                .collect::<Vec<_>>()
        );
    }
}
