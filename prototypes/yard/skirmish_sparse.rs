//! Fixed order experiment for the standalone planter race.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;
use engine::{Cmd, WAIT, World};
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Action {
    Go(i32, i32),
    Add(i32),
    Fetch(i32),
    Found,
    Brood,
}
use Action::*;
const CLOVER: i32 = 0;
const PLUM: i32 = 1;
const FLY: i32 = 2;
const CAT: i32 = 3;
type Script = Vec<(u32, Action)>;
fn expansion() -> Script {
    vec![
        (0, Go(100, -500)),
        (1, Add(CLOVER)),
        (2, Add(FLY)),
        (3, Add(FLY)),
        (4, Go(1200, -560)),
        (5, Add(FLY)),
        (6, Add(FLY)),
        (11, Go(1160, 900)),
        (15, Found),
        (18, Fetch(CAT)),
        (19, Add(CAT)),
        (20, Add(PLUM)),
        (31, Add(CAT)),
        (43, Add(PLUM)),
        (45, Go(0, -1000)),
        (47, Add(PLUM)),
        (49, Add(CLOVER)),
        (53, Fetch(FLY)),
        (61, Add(PLUM)),
    ]
}
fn order(s: &[f32], a: Action) -> Cmd {
    let dir = if s[27] < 1800. { 1 } else { -1 };
    let (x, y) = if s[553] == 3. {
        (s[555] as i32, s[556] as i32)
    } else {
        (s[27] as i32, s[28] as i32)
    };
    match a {
        Go(dx, dy) => (s[27] as i32 + dx * dir, s[28] as i32 + dy * dir, 0),
        Found => {
            if s[582 + 8 * s[21] as usize] > 0. {
                (-1, -1, 34 + s[21] as u32)
            } else {
                WAIT
            }
        }
        Brood => {
            if s[17] > 0. {
                (-1, -1, 33)
            } else {
                WAIT
            }
        }
        Add(k) | Fetch(k) => {
            let patches = s[40..296].as_chunks::<16>().0;
            let Some((i, p)) = patches
                .iter()
                .enumerate()
                .filter(|(_, p)| p[4] > 0. && p[2] > 0. && p[10] == k as f32)
                .min_by_key(|(_, p)| {
                    let (dx, dy) = (p[0] as i32 - x, p[1] as i32 - y);
                    (dx * dx + dy * dy, dir * dx, dir * dy)
                })
            else {
                return WAIT;
            };
            if matches!(a, Fetch(_)) {
                return (p[0] as i32, p[1] as i32, 0);
            }
            let crew = s[9]
                - 1.
                - f32::from(s[12] != 0.)
                - if matches!(s[553] as i32, 1 | 2 | 4) {
                    s[563]
                } else {
                    0.
                };
            if p[5] < crew {
                (-1, -1, i as u32 + 1)
            } else {
                WAIT
            }
        }
    }
}
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Pilot {
    Fixed,
    Asap,
    Expert,
    NoBrood,
    Home,
    SkipBrood,
    Three,
    Local,
    Slow,
    Four,
}
use Pilot::*;
#[derive(Debug, Default)]
struct Race {
    result: u32,
    other: u32,
    end: u32,
    sugar: u32,
    protein: u32,
    broods: u32,
    scouts: u32,
    total: u32,
    last: u32,
    changed: u32,
    skipped: u32,
}
fn race(
    seed: u32,
    side: usize,
    challenger: bool,
    pilot: Pilot,
    orders: &[(u32, Action)],
    trace: bool,
) -> Race {
    let mut w = World::expedition(seed);
    let mut r = Race::default();
    let mut queued = None;
    for tick in (0..=9000).step_by(15) {
        let s = w.view(side);
        let e = w.view(1 - side);
        if s[2] != 0. {
            r.result = s[2] as u32;
            r.other = e[2] as u32;
            r.end = s[30] as u32;
            r.sugar = s[3] as u32;
            r.protein = s[4] as u32;
            r.broods = s[7] as u32;
            return r;
        }
        let base = rival::decide(&e, tick);
        let them = if challenger {
            skirmish_ai::decide(&e, tick)
        } else {
            base
        };
        r.changed += u32::from(them != base);
        if trace && them != base {
            println!("altered rival order tick={tick} {base:?} -> {them:?}");
        }
        let mut us = match pilot {
            Expert => rival::decide(&s, tick),
            Local | Slow | Four => {
                if pilot != Local && tick % 60 != 0 {
                    WAIT
                } else {
                    let mut local = s.clone();
                    // Hide opponent ants, nest and convoy observations. Preserve real
                    // patch reports and legal actions, including planter eligibility.
                    local[31..33].fill(-1.);
                    local[33] = 0.;
                    local[424..552].fill(0.);
                    local[565..572].copy_from_slice(&[0., -1., -1., 0., -1., -1., -1.]);
                    for patch in local[40..296].as_chunks_mut::<16>().0 {
                        patch[13] = 0.;
                    }
                    // After four trips the planner may only delegate or raise brood.
                    // Tell its scheduler the scout is occupied without altering World.
                    if pilot == Four && r.scouts >= 4 && local[301] == 0. {
                        local[301] = 1.;
                    }
                    let chosen = rival::decide(&local, tick);
                    if pilot == Four && r.scouts >= 4 {
                        assert_eq!(chosen.0, -1);
                    }
                    chosen
                }
            }
            NoBrood => {
                let mut masked = s.clone();
                masked[17] = 0.;
                rival::decide(&masked, tick)
            }
            Home => {
                assert!(
                    s[40..296]
                        .as_chunks::<16>()
                        .0
                        .iter()
                        .all(|p| p[4] == 0. || p[10] == 0.)
                );
                if tick == 0 {
                    order(&s, Add(CLOVER))
                } else {
                    WAIT
                }
            }
            _ => {
                let action = orders
                    .iter()
                    .find(|(sec, _)| sec * 30 == tick)
                    .map(|&(_, a)| a)
                    .or_else(|| {
                        (pilot == Asap && tick % 30 == 0 && s[553] == 3. && s[17] > 0.)
                            .then_some(Brood)
                    });
                if let Some(a) = action {
                    let c = order(&s, a);
                    r.skipped += u32::from(c == WAIT);
                    if trace {
                        println!("{:.1} {a:?} {c:?}", s[0]);
                    }
                    c
                } else {
                    WAIT
                }
            }
        };
        if matches!(pilot, NoBrood | SkipBrood) {
            assert_ne!(us.2, 33)
        }
        if us != WAIT {
            r.total += 1;
            r.last = tick;
            if us.0 >= 0 {
                r.scouts += 1;
            }
        }
        if us.0 >= 0 && s[301] == 2. {
            queued = Some(us);
            us = WAIT;
        }
        if us.0 >= 0 {
            queued = None;
        }
        if s[301] < 2.
            && let Some(c) = queued.take()
        {
            us.0 = c.0;
            us.1 = c.1;
        }
        if side == 0 {
            w.step_pair(us, them)
        } else {
            w.step_pair(them, us)
        }
        // The browser sends a queued destination on the first eligible tick.
        for _ in 1..15 {
            let resume = if queued.is_some() && w.view(side)[301] < 2. {
                queued.take().unwrap()
            } else {
                WAIT
            };
            if side == 0 {
                w.step_pair(resume, WAIT)
            } else {
                w.step_pair(WAIT, resume)
            }
        }
    }
    panic!("missing result")
}
fn sparse() -> Script {
    vec![
        (0, Go(100, -500)),
        (1, Add(CLOVER)),
        (2, Add(FLY)),
        (3, Add(FLY)),
        (4, Go(1200, -560)),
        (5, Add(FLY)),
        (6, Add(FLY)),
        (12, Go(1160, 900)),
        (15, Found),
        (16, Add(CAT)),
        (17, Fetch(CAT)),
        (26, Add(PLUM)),
        (28, Brood),
        (43, Add(PLUM)),
        (45, Brood),
        (47, Go(0, -1000)),
        (54, Add(FLY)),
        (58, Brood),
        (60, Add(PLUM)),
    ]
}
fn timing() {
    let p = sparse();
    let mut trials = 0;
    let mut results = [0; 4];
    for i in 1..p.len() {
        for delta in [-1, 1] {
            let mut q = p.clone();
            q[i].0 = q[i].0.saturating_add_signed(delta);
            if q.windows(2).any(|w| w[0].0 >= w[1].0) {
                continue;
            }
            let [a, b] = [false, true].map(|alt| race(7, 0, alt, Fixed, &q, false));
            if a.skipped > 0 || b.skipped > 0 {
                continue;
            }
            let k = usize::from(a.result == 1) + 2 * usize::from(b.result == 1);
            if k >= 2 {
                println!("timing win {:?} to {}", p[i], q[i].0);
            }
            results[k] += 1;
            trials += 1;
        }
    }
    println!("timing {trials} [neither,V1 only,new only,both] {results:?}");
}
fn main() {
    timing();
    for pilot in [
        Home, SkipBrood, NoBrood, Three, Fixed, Asap, Expert, Local, Slow, Four,
    ] {
        let mut p = if pilot == Asap { expansion() } else { sparse() };
        if pilot == SkipBrood {
            p.retain(|(_, a)| *a != Brood);
        }
        if pilot == Three {
            p.retain(|(sec, a)| *sec <= 12 || !matches!(a, Go(..) | Fetch(_)));
        }
        for alt in [false, true] {
            let initial = race(7, 0, alt, pilot, &p, pilot == Fixed);
            println!("{pilot:?} candidate={alt} {initial:?}");
            let mut results = [0; 6];
            let mut wins = [0; 2];
            let mut starvation = 0;
            let mut skipped = 0;
            let mut counts = Vec::new();
            let mut scouts = Vec::new();
            let mut changed = 0;
            for seed in 14400..14432 {
                for (side, won) in wins.iter_mut().enumerate() {
                    let r = race(seed, side, alt, pilot, &p, false);
                    results[r.result as usize] += 1;
                    *won += u32::from(r.result == 1);
                    starvation += u32::from(r.other == 3);
                    skipped += u32::from(r.skipped > 0);
                    changed += u32::from(r.changed > 0);
                    counts.push(r.total);
                    scouts.push(r.scouts);
                }
            }
            counts.sort_unstable();
            scouts.sort_unstable();
            println!(
                "held {pilot:?} {alt} outcomes={results:?} seats={wins:?} rival_starved={starvation} skipped={skipped} median={}/{} scouts={}/{} changes={changed}",
                counts[31], counts[32], scouts[31], scouts[32]
            );
        }
    }
}
