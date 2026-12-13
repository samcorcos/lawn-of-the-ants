//! Controlled timing experiment for the frozen Backyard v1 engine. See cadence.md.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
use engine::{Cmd, WAIT, World};

#[derive(Debug, Clone, Copy, PartialEq)]
enum Plan {
    Ring,
    Sweep,
}
use Plan::*;

// Frozen v1 policies from balance.rs. The harness schedules decisions externally,
// including the Slow (Ring) and Pace (Sweep) variants.
fn path(p: Plan) -> &'static [(i32, i32)] {
    match p {
        Ring => &[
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
        Sweep => &[
            (1220, -330),
            (1190, 735),
            (670, 645),
            (50, 360),
            (-320, 0),
            (-55, -475),
            (450, -595),
            (1250, -830),
        ],
    }
}
#[derive(Default)]
struct Person {
    next: usize,
}
impl Person {
    fn act(&mut self, s: &[f32], p: Plan) -> Cmd {
        let pos = (s[27] as i32, s[28] as i32);
        let sign = if pos.0 < 1800 { 1 } else { -1 };
        let scout_idle = s[301] == 0.;
        let at = |i: usize, j: usize| s[40 + 16 * i + j] as i32;
        let remaining = (s[8] as i32 - s[7] as i32 - i32::from(s[12] != 0.)).max(0);
        let protein = remaining * s[16] as i32 + s[6] as i32 - s[4] as i32;
        if remaining > 0 && s[17] > 0. && s[3] >= s[15] + 4. {
            return (-1, -1, 33);
        }
        let route = path(p);
        if scout_idle && self.next < route.len() {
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
            let quality = if p == Sweep && kind == 1 { 2 } else { 1 };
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
        if scout_idle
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

// Reproduce client.js discover(), next() and tick() in the native harness.
// The front end tracks a remembered patch list in order of discovery.
#[derive(Default)]
struct Fallback {
    known: Vec<usize>,
    pending: Option<usize>,
    queued: u32,
    next: u32,
    moves: u32,
}
impl Fallback {
    fn next(&mut self, s: &[f32], input: u32) -> u32 {
        let site = |i: usize, j: usize| s[40 + 16 * i + j] as u32;
        for i in 0..16 {
            if site(i, 4) > 0 && !self.known.contains(&i) {
                self.known.push(i);
            }
        }
        let to = self.known[0]; // only one patch is known at the start
        debug_assert_eq!(site(to, 10), 0);
        if input != 0 {
            assert_eq!(self.queued, 0);
            self.queued = input;
        }
        if let Some(from) = self.pending.take() {
            if s[24] == 0. {
                return 0;
            }
            if site(to, 2) == 0 {
                return 1 + from as u32;
            }
            self.moves += 1;
            return 1 + to as u32;
        }
        if self.queued != 0 {
            return std::mem::take(&mut self.queued);
        }
        let now = s[30] as u32;
        if site(to, 2) > 0
            && now >= self.next
            && let Some(&from) = self
                .known
                .iter()
                .find(|&&i| i != to && site(i, 10) > 0 && site(i, 5) > 0 && site(i, 2) == 0)
        {
            self.next = now + 30;
            self.pending = Some(from);
            return 17 + from as u32;
        }
        0
    }
}

#[derive(Debug, Default, Clone, Copy, PartialEq)]
struct Trial {
    result: u32,
    tick: u32,
    orders: u32,
    routes: u32,
    moves: u32,
    stranded: u32,
    seen: u32,
    sugar: u32,
    protein: u32,
    broods: u32,
}
fn play(seed: u32, side: usize, plan: Plan, interval: u32, enabled: bool) -> Trial {
    let mut world = World::new(seed);
    let mut player = Person::default();
    let mut fallback = Fallback::default();
    let mut out = Trial::default();
    for tick in 0u32..=7200 {
        let s = world.view(side);
        if s[2] != 0. {
            out.tick = tick;
            out.result = s[2] as u32;
            out.moves = fallback.moves;
            out.seen = (0..16).filter(|i| s[44 + 16 * i] > 0.).count() as u32;
            out.sugar = s[3] as u32;
            out.protein = s[4] as u32;
            out.broods = s[7] as u32;
            return out;
        }
        // Worker assignments, including those still finishing an earlier trip.
        out.stranded += s[40..296]
            .as_chunks::<16>()
            .0
            .iter()
            .filter(|r| r[4] > 0. && r[10] > 0. && r[2] == 0.)
            .map(|r| r[5] as u32)
            .sum::<u32>();
        let mut cmd = if tick.is_multiple_of(interval) {
            player.act(&s, plan)
        } else {
            WAIT
        };
        out.orders += u32::from(cmd != WAIT);
        out.routes += u32::from((1..=32).contains(&cmd.2));
        if enabled {
            cmd.2 = fallback.next(&s, cmd.2);
        }
        let foe = if tick.is_multiple_of(15) {
            rival::decide(&world.view(1 - side), tick)
        } else {
            WAIT
        };
        if side == 0 {
            world.step_pair(cmd, foe)
        } else {
            world.step_pair(foe, cmd)
        }
    }
    panic!("Yard v1 failed to finish")
}

const ARMS: [(u32, bool); 4] = [(15, false), (15, true), (60, false), (60, true)];
fn main() {
    let args = std::env::args().collect::<Vec<_>>();
    let arg = |i: usize, d: u32| args.get(i).map_or(d, |a| a.parse().unwrap());
    let start = arg(1, 128);
    let count = arg(2, 128);
    let csv = args.get(3).is_some_and(|a| a == "csv");
    assert!((1..=512).contains(&count) && start.checked_add(count).is_some());
    if csv {
        println!(
            "plan,seed,side,interval_ticks,fallback,result,time,orders,route_orders,moves,empty_worker_seconds,seen,sugar,protein,broods"
        );
    }
    for plan in [Sweep, Ring] {
        let mut rows = Vec::new();
        for seed in start..start + count {
            for side in 0..2 {
                let arms = ARMS.map(|(interval, enabled)| {
                    let r = play(seed, side, plan, interval, enabled);
                    if csv {
                        println!(
                            "{plan:?},{seed},{side},{interval},{enabled},{},{:.2},{},{},{},{:.2},{},{},{},{}",
                            r.result, r.tick as f32 / 30., r.orders, r.routes, r.moves,
                            r.stranded as f32 / 30., r.seen, r.sugar, r.protein, r.broods
                        );
                    }
                    r
                });
                rows.push(arms);
            }
        }
        if !csv {
            report(plan, &rows);
        }
    }
}
fn report(plan: Plan, rows: &[[Trial; 4]]) {
    println!(
        "{plan:?}  {} seeds, both seats. Last five columns are per-game means.",
        rows.len() / 2
    );
    println!("ticks fallback  left right draws  orders routes  moves  empty(s) patches");
    let n = rows.len() as f64;
    for (j, (interval, enabled)) in ARMS.iter().enumerate() {
        let wins = |side| {
            rows.iter()
                .skip(side)
                .step_by(2)
                .filter(|r| r[j].result == 1)
                .count()
        };
        let draws = rows.iter().filter(|r| r[j].result == 5).count();
        let mean = |f: fn(Trial) -> u32| rows.iter().map(|r| f(r[j]) as f64).sum::<f64>() / n;
        println!(
            "{interval:>5} {enabled:>8} {:>5} {:>5} {draws:>5} {:>7.2} {:>6.2} {:>6.2} {:>9.2} {:>7.2}",
            wins(0),
            wins(1),
            mean(|t| t.orders),
            mean(|t| t.routes),
            mean(|t| t.moves),
            mean(|t| t.stranded) / 30.,
            mean(|t| t.seen)
        );
    }
    for (a, b, name) in [
        (0, 2, "slower off"),
        (1, 3, "slower on"),
        (0, 1, "fast fallback"),
        (2, 3, "slow fallback"),
    ] {
        let gain = |r: &[Trial; 4]| i32::from(r[b].result == 1) - i32::from(r[a].result == 1);
        let gained = rows.iter().filter(|r| gain(r) > 0).count();
        let lost = rows.iter().filter(|r| gain(r) < 0).count();
        // Approximate standard error on independent seed pairs, retaining correlation between seats.
        let maps = rows
            .as_chunks::<2>()
            .0
            .iter()
            .map(|m| (gain(&m[0]) + gain(&m[1])) as f64 / 2.);
        let d = maps.clone().sum::<f64>() / (n / 2.);
        let se = if n > 2. {
            (maps.map(|x| (x - d).powi(2)).sum::<f64>() / ((n / 2. - 1.) * n / 2.)).sqrt()
        } else {
            f64::NAN
        };
        println!(
            "{name:>14}: +{gained} -{lost}   {:+.2} pp, SE {:.2} pp",
            d * 100.,
            se * 100.
        );
    }
}

#[cfg(test)]
mod cadence_tests {
    use super::*;

    #[test]
    fn fallback_respects_manual_orders_transfer_priority_and_cooldown() {
        let mut f = Fallback::default();
        let mut s = vec![0.; 296];
        s[44] = 1.;
        s[42] = 2.;
        assert_eq!(f.next(&s, 0), 0);
        // Observe a finite, depleted site in the second slot.
        s[60] = 1.;
        s[61] = 2.;
        s[66] = 1.;
        s[30] = 1.;
        assert_eq!(f.next(&s, 33), 33);
        s[30] = 2.;
        assert_eq!(f.next(&s, 0), 18);
        s[30] = 3.;
        s[24] = 1.;
        assert_eq!(f.next(&s, 2), 1);
        s[30] = 4.;
        assert_eq!(f.next(&s, 0), 2);
        s[30] = 31.;
        assert_eq!(f.next(&s, 0), 0);
        s[30] = 32.;
        assert_eq!(f.next(&s, 0), 18);
        // Restore the worker if the clover is empty by the second tick.
        s[30] = 33.;
        s[42] = 0.;
        assert_eq!(f.next(&s, 0), 2);
        assert_eq!(f.moves, 1);
        // A renewing source must never trigger automatic withdrawal.
        s[30] = 62.;
        s[42] = 1.;
        s[66] = 0.;
        assert_eq!(f.next(&s, 0), 0);
    }

    #[test]
    fn slow_sweep_can_win_or_lose_because_of_fallback() {
        for (seed, before, after) in [(143, (4, 38), (1, 41)), (227, (1, 41), (4, 36))] {
            let off = play(seed, 0, Sweep, 60, false);
            let on = play(seed, 0, Sweep, 60, true);
            assert_eq!((off.result, off.sugar), before);
            assert_eq!((on.result, on.sugar), after);
            assert!(on.stranded < off.stranded);
        }
    }
}
