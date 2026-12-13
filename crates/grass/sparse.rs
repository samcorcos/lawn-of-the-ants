//! Native, fixed-order probes of the five hosted campaign grass starts.
//! One click means one issued command. Tape entries use half seconds.
#[allow(dead_code)]
#[path = "engine.rs"]
mod engine;
#[path = "rival.rs"]
mod rival;
use engine::World;
type Start = (u32, u32, u32);
const STARTS: [Start; 5] = [(1, 0, 4), (2, 1, 9), (2, 2, 9), (3, 1, 14), (3, 2, 14)];
type Plan = Vec<(u32, u8)>;
// 1..4 scout, 5..8 add crew, 9 brood, 10..13 fallback, 14..17 remove crew.
#[derive(Default)]
struct Fallback {
    to: Option<usize>,
    next: f64,
    pending: Option<usize>,
    transfers: u32,
}
impl Fallback {
    fn order(&mut self, v: &[f32], cmd: u32) -> u32 {
        let Some(to) = self.to else {
            return cmd;
        };
        if let Some(src) = self.pending.take() {
            assert_eq!(cmd, 0);
            if v[24] == 0. {
                return 0;
            }
            if v[42 + 16 * to] > 0. {
                self.transfers += 1;
                return 1 + to as u32;
            }
            return 1 + src as u32;
        }
        if cmd != 0 || v[44 + 16 * to] == 0. || v[42 + 16 * to] == 0. || f64::from(v[0]) < self.next
        {
            return cmd;
        }
        if let Some(src) = (1..4).find(|&i| i != to && v[42 + 16 * i] == 0. && v[45 + 16 * i] > 0.)
        {
            self.next = f64::from(v[0]) + 1.;
            self.pending = Some(src);
            return 5 + src as u32;
        }
        0
    }
}
fn play(start: Start, plan: &[(u32, u8)]) -> Option<(Vec<f32>, u32)> {
    let (l, b, s) = start;
    let mut w = World::new(l, b, s);
    let mut fallback = Fallback::default();
    let mut pos = 0;
    let mut scout = None;
    for t in 0..4500 {
        let now = plan.get(pos).filter(|(at, _)| *at * 15 == t);
        if now.is_none() && fallback.to.is_none() && scout.is_none() {
            w.step(-1, -1, 0);
            continue;
        }
        let v = w.snapshot();
        if v[2] != 0. {
            break;
        }
        let mut cmd = 0;
        if let Some(&(_, a)) = now {
            pos += 1;
            match a {
                1..=4 => {
                    if scout.is_some() {
                        return None;
                    }
                    scout = Some(40 + 16 * (a - 1) as usize)
                }
                5..=8 => {
                    let i = 40 + 16 * (a - 5) as usize;
                    if v[i + 4] == 0. || v[i + 5] >= v[9] - 1. - f32::from(v[12] != 0.) {
                        return None;
                    }
                    cmd = (a - 4) as u32
                }
                9 => {
                    if v[17] == 0. || v[7] >= v[8] {
                        return None;
                    }
                    cmd = 9
                }
                10..=13 => {
                    let i = (a - 10) as usize;
                    if v[44 + 16 * i] == 0. {
                        return None;
                    }
                    fallback.to = Some(i)
                }
                14..=17 => {
                    let i = (a - 14) as usize;
                    if v[45 + 16 * i] == 0. {
                        return None;
                    }
                    cmd = 5 + i as u32;
                }
                _ => unreachable!(),
            }
        }
        let (x, y) = if v[109] < 2.
            && let Some(i) = scout.take()
        {
            (v[i] as i32, v[i + 1] as i32)
        } else {
            (-1, -1)
        };
        if fallback.pending.is_some() && cmd != 0 {
            return None;
        }
        w.step(x, y, fallback.order(&v, cmd));
    }
    let v = w.snapshot();
    (pos == plan.len() && v[2] == 1.).then_some((v, fallback.transfers))
}

fn witnesses() {
    let plans: [Plan; 5] = [
        vec![(0, 1), (6, 3), (10, 5), (12, 5), (32, 9), (34, 5), (36, 5)],
        vec![
            (0, 1),
            (10, 3),
            (12, 10),
            (18, 4),
            (20, 7),
            (34, 9),
            (66, 9),
        ],
        vec![
            (0, 2),
            (10, 3),
            (12, 6),
            (14, 6),
            (18, 1),
            (28, 4),
            (30, 5),
            (32, 10),
            (34, 9),
            (66, 9),
        ],
        vec![
            (0, 3),
            (8, 2),
            (10, 7),
            (12, 7),
            (14, 7),
            (18, 1),
            (20, 9),
            (28, 4),
            (30, 5),
            (34, 5),
            (46, 9),
            (48, 1),
            (50, 17),
            (60, 1),
            (118, 7),
            (120, 3),
            (122, 8),
            (128, 9),
            (134, 17),
            (148, 6),
            (150, 6),
            (154, 6),
            (156, 2),
        ],
        vec![
            (0, 2),
            (10, 3),
            (11, 6),
            (13, 6),
            (17, 1),
            (18, 7),
            (19, 7),
            (20, 7),
            (21, 7),
            (26, 15),
            (27, 4),
            (28, 5),
            (30, 5),
            (31, 5),
            (32, 5),
            (34, 5),
            (49, 5),
            (72, 1),
            (119, 7),
            (120, 14),
            (121, 3),
            (123, 14),
            (124, 7),
            (125, 14),
            (126, 7),
            (128, 8),
            (131, 8),
            (133, 5),
            (135, 5),
            (140, 5),
            (141, 16),
            (147, 6),
            (149, 6),
            (158, 6),
            (175, 5),
            (178, 15),
            (180, 15),
            (182, 5),
            (191, 9),
            (225, 9),
            (259, 9),
        ],
    ];
    for (start, p) in STARTS.into_iter().zip(plans) {
        let (v, x) = play(start, &p).unwrap();
        let no_fallback: Plan = p.iter().copied().filter(|(_, a)| *a != 10).collect();
        let deleted = (1..p.len())
            .filter(|&i| {
                let mut q = p.clone();
                q.remove(i);
                play(start, &q).is_some()
            })
            .count();
        println!(
            "{start:?}: {} commands, {} sec win. Idle tail {:.2} sec. Transfers {x}. Win without fallback {}. Single deletions that still win {deleted}.",
            p.len(),
            v[0],
            v[0] - p.last().unwrap().0 as f32 / 2.,
            play(start, &no_fallback).is_some()
        );
    }
}

// A player opens one source of each food. Add no discretionary orders.
// Count every press to raise a brood at the next whole second, and
// optionally one fallback selection as soon as its route has opened.
fn routine(start: Start, first: u8, second: u8, when: u32, to: Option<usize>) -> (bool, u32, u32) {
    let mut w = World::new(start.0, start.1, start.2);
    let mut waiting = Some(first);
    let mut fallback = Fallback::default();
    let mut inputs = 2;
    for t in 0..4500 {
        if t == when * 30 {
            waiting = Some(second)
        }
        let v = w.snapshot();
        if v[2] != 0. {
            break;
        }
        let mut cmd = 0;
        if t % 30 == 0 && t > 0 && t != when * 30 {
            if v[17] > 0. && v[7] < v[8] && fallback.pending.is_none() {
                cmd = 9;
                inputs += 1;
            } else if let Some(i) = to
                && fallback.to.is_none()
                && v[44 + 16 * i] > 0.
            {
                fallback.to = Some(i);
                inputs += 1;
            }
        }
        let (x, y) = if v[109] < 2.
            && let Some(i) = waiting.take()
        {
            let j = 40 + 16 * (i - 1) as usize;
            (v[j] as i32, v[j + 1] as i32)
        } else {
            (-1, -1)
        };
        w.step(x, y, fallback.order(&v, cmd));
    }
    (w.snapshot()[2] == 1., inputs, fallback.transfers)
}
fn routines() {
    for start in STARTS {
        let mut counts = [0; 3];
        let mut wins = [0; 3];
        let mut used = [0; 3];
        for i in 1..=4 {
            for j in 1..=4 {
                if (i < 3) == (j < 3) {
                    continue;
                }
                for t in 3..=12 {
                    for (k, to) in [None, Some((i - 1) as usize), Some((j - 1) as usize)]
                        .into_iter()
                        .enumerate()
                    {
                        let (won, n, moves) = routine(start, i, j, t, to);
                        counts[k] += 1;
                        used[k] += usize::from(moves > 0);
                        if won {
                            wins[k] += 1;
                            println!("{start:?} {i} {j} {t} {to:?} {n}");
                        }
                    }
                }
            }
        }
        println!("{start:?} attempts {counts:?} transferred {used:?} wins {wins:?}");
    }
}

type Action = (i32, i32, u32);
const WAIT: Action = (-1, -1, 0);
fn site(v: &[f32], i: usize) -> Action {
    (v[40 + 16 * i] as i32, v[41 + 16 * i] as i32, 0)
}
fn apply(w: &mut World, a: Action) {
    w.step(a.0, a.1, a.2)
}
fn trial(start: (u32, u32, u32), a: Action, delay: u32, b: Action) -> bool {
    let (l, bonus, seed) = start;
    let mut w = World::new(l, bonus, seed);
    for t in 0..4500 {
        if t == 0 {
            apply(&mut w, a)
        } else if t == delay {
            apply(&mut w, b)
        } else {
            apply(&mut w, WAIT)
        }
    }
    let end = w.snapshot();
    assert_ne!(end[2], 0.);
    if end[2] == 1. {
        println!(
            "WIN {start:?} {a:?} {delay} {b:?} time={} rival={}",
            end[0], end[362]
        );
        true
    } else {
        false
    }
}
fn sweep() {
    for start in STARTS {
        let (l, bonus, seed) = start;
        let mut counts = [0; 4];
        let mut wins = 0;
        for i in 0..=4 {
            let mut w = World::new(l, bonus, seed);
            // i=4 also checks a delayed first scouting order, even though the real
            // clock waits for the player. No other input can open a second trail.
            let first = if i == 4 { WAIT } else { site(&w.snapshot(), i) };
            apply(&mut w, first);
            for t in 1..=4500 {
                let v = w.snapshot();
                if v[2] != 0. {
                    if i != 4 {
                        counts[0] += 1;
                        wins += usize::from(v[2] == 1.)
                    }
                    break;
                }
                // An input during a return is queued to the first idle tick.
                if v[109] != 2. {
                    for j in 0..4 {
                        counts[if i == 4 { 3 } else { 1 }] += 1;
                        wins += usize::from(trial(start, first, t, site(&v, j)));
                    }
                }
                if i != 4 && v[44 + i * 16] > 0. {
                    for cmd in [i as u32 + 1, i as u32 + 5, 9] {
                        if cmd == 9 && v[17] == 0. {
                            continue;
                        }
                        counts[2] += 1;
                        wins += usize::from(trial(start, first, t, (-1, -1, cmd)));
                    }
                    // Fallback is inert with only its own destination discovered.
                    assert!((0..4).all(|j| j == i || v[44 + j * 16] == 0.));
                }
                apply(&mut w, WAIT)
            }
        }
        println!("{start:?} one, scout, order, delayed = {counts:?} wins={wins}");
    }
}

fn main() {
    witnesses();
    routines();
    if std::env::args().any(|a| a == "--all-ticks") {
        sweep()
    }
}
