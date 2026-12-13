//! Reversible staffing preferences on the frozen Backyard v1 engine. See crew.md.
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
    fn act(&mut self, s: &[f32], p: Plan, pins: &mut Pins, mode: Mode) -> Cmd {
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
        let planned = |i: usize| {
            if matches!(mode, Mode::Sparse | Mode::Serial)
                && pins.count[i].is_some()
                && at(i, 10) > 0
                && at(i, 2) == 0
            {
                0
            } else {
                pins.count[i].unwrap_or(at(i, 5))
            }
        };
        let skip = |i: usize| {
            mode == Mode::Sparse
                && planned(i) > 0
                && want[i] > 0
                && (planned(i) - want[i]).abs() < 2
        };
        let shortage = known
            .iter()
            .copied()
            .filter(|&i| !skip(i) && want[i] > planned(i))
            .max_by_key(|&i| want[i] - planned(i));
        let excess = known
            .iter()
            .copied()
            .filter(|&i| !skip(i) && want[i] < planned(i))
            .max_by_key(|&i| planned(i) - want[i]);
        if let Some(i) = if free > 0 {
            shortage.or(excess)
        } else {
            excess.or(shortage.filter(|_| !matches!(mode, Mode::Manual | Mode::Bulk)))
        } {
            if mode == Mode::Manual {
                return (-1, -1, i as u32 + if want[i] > planned(i) { 1 } else { 17 });
            }
            pins.edit(s, mode, i, want[i]);
            return WAIT;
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

#[derive(Debug, Clone, Copy, PartialEq)]
enum Mode {
    Manual,
    Bulk,
    Single,
    Pin,
    Once,
    Rest,
    Sparse,
    Serial,
}
// The only proposed client behavior. The Person controller above stands in for
// player choices. The client sees only explicit edits and this seat's site data.
#[derive(Default)]
struct Pins {
    known: Vec<usize>,
    count: [Option<i32>; 16],
    batch: Option<(usize, i32)>,
    edits: u32,
    moves: u32,
}
impl Pins {
    // Single and Bulk are deliberately limited to the most recent order.
    // Replacing it leaves the previous crew at its current assignment.
    fn edit(&mut self, s: &[f32], mode: Mode, i: usize, mut goal: i32) {
        assert!(s[44 + 16 * i] > 0.);
        self.edits += 1;
        if matches!(mode, Mode::Single | Mode::Bulk) {
            self.count.fill(None);
        }
        if mode == Mode::Bulk {
            let assigned = s[45 + 16 * i] as i32;
            // One directional batch, limited to today's free workers. An
            // interruption cannot turn this into an endless refill order.
            goal = goal.min(assigned + s[24] as i32);
            self.batch = None;
            if goal == assigned {
                return;
            }
            self.batch = Some((i, goal - assigned));
        }
        self.count[i] = Some(goal);
    }
    // Check after each tick, including between permitted helper actions.
    fn finish_batch(&mut self, s: &[f32]) {
        if let Some((i, left)) = self.batch {
            let assigned = s[45 + 16 * i] as i32;
            let delta = self.count[i].unwrap() - assigned;
            let exhausted = s[50 + 16 * i] > 0. && s[42 + 16 * i] == 0.;
            if left == 0
                || left.signum() != delta.signum()
                || (left > 0 && (s[24] == 0. || exhausted))
            {
                self.count[i] = None;
                self.batch = None;
            }
        }
    }
    fn observe(&mut self, s: &[f32]) {
        for i in 0..16 {
            if s[44 + 16 * i] > 0. && !self.known.contains(&i) {
                self.known.push(i);
            }
        }
    }
    fn next(&mut self, s: &[f32], mode: Mode) -> u32 {
        if mode == Mode::Bulk {
            self.finish_batch(s);
            let Some((i, left)) = self.batch else {
                return 0;
            };
            self.batch = Some((i, left - left.signum()));
            self.moves += 1;
            return i as u32 + if left > 0 { 1 } else { 17 };
        }
        let assigned = |i: usize| s[45 + 16 * i] as i32;
        let empty = |i: usize| s[50 + 16 * i] > 0. && s[42 + 16 * i] == 0.;
        if mode == Mode::Once {
            for &i in &self.known {
                if self.count[i] == Some(assigned(i)) {
                    self.count[i] = None;
                }
            }
        }
        let delta = |i: usize| {
            if self.count[i].is_some()
                && matches!(
                    mode,
                    Mode::Single | Mode::Rest | Mode::Sparse | Mode::Serial
                )
                && empty(i)
            {
                -assigned(i)
            } else {
                self.count[i].unwrap_or(assigned(i)) - assigned(i)
            }
        };
        let cut = self
            .known
            .iter()
            .copied()
            .filter(|&i| delta(i) < 0)
            .min_by_key(|&i| delta(i));
        let add = self
            .known
            .iter()
            .copied()
            .filter(|&i| delta(i) > 0)
            .min_by_key(|&i| -delta(i));
        if s[24] > 0.
            && let Some(i) = add
        {
            self.moves += 1;
            return 1 + i as u32;
        }
        if let Some(i) = cut {
            self.moves += 1;
            return 17 + i as u32;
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
fn play(seed: u32, side: usize, plan: Plan, interval: u32, mode: Mode) -> Trial {
    let mut world = World::new(seed);
    let mut player = Person::default();
    let mut pins = Pins::default();
    let mut out = Trial::default();
    for tick in 0u32..=7200 {
        let s = world.view(side);
        if s[2] != 0. {
            out.tick = tick;
            out.result = s[2] as u32;
            out.moves = pins.moves;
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
        if mode != Mode::Manual {
            pins.observe(&s);
            pins.finish_batch(&s);
        }
        let before = pins.edits;
        let mut cmd = if tick.is_multiple_of(interval) {
            player.act(&s, plan, &mut pins, mode)
        } else {
            WAIT
        };
        out.orders += u32::from(cmd != WAIT || before != pins.edits);
        out.routes += u32::from((1..=32).contains(&cmd.2) || before != pins.edits);
        if mode != Mode::Manual
            && tick.is_multiple_of(15)
            && cmd.2 == 0
            && (cmd == WAIT || !matches!(mode, Mode::Sparse | Mode::Serial))
        {
            cmd.2 = pins.next(&s, mode);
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

fn main() {
    let args = std::env::args().collect::<Vec<_>>();
    let start: u32 = args.get(1).map_or(256, |v| v.parse().unwrap());
    let count: u32 = args.get(2).map_or(64, |v| v.parse().unwrap());
    assert!((1..=128).contains(&count) && start.checked_add(count).is_some());
    assert!(args.len() <= 3 || (args.len() == 4 && args[3] == "crew"));
    println!(
        "plan,seed,side,interval_ticks,mode,result,time,orders,route_orders,moves,empty_worker_seconds,seen,sugar,protein,broods"
    );
    for plan in [Sweep, Ring] {
        for seed in start..start + count {
            for side in 0..2 {
                let modes: &[Mode] = if args.get(3).is_some_and(|x| x == "crew") {
                    &[Mode::Manual, Mode::Bulk, Mode::Single, Mode::Rest]
                } else {
                    &[
                        Mode::Manual,
                        Mode::Pin,
                        Mode::Once,
                        Mode::Rest,
                        Mode::Sparse,
                        Mode::Serial,
                    ]
                };
                for &mode in modes {
                    for interval in [15, 60] {
                        let r = play(seed, side, plan, interval, mode);
                        println!(
                            "{plan:?},{seed},{side},{interval},{mode:?},{},{:.2},{},{},{},{:.2},{},{},{},{}",
                            r.result,
                            r.tick as f32 / 30.,
                            r.orders,
                            r.routes,
                            r.moves,
                            r.stranded as f32 / 30.,
                            r.seen,
                            r.sugar,
                            r.protein,
                            r.broods
                        );
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod test_standing {
    use super::*;
    #[test]
    fn discovery_breaks_ties_and_unpinned_routes_are_untouched() {
        let mut s = vec![0.; 296];
        let mut pins = Pins::default();
        s[44 + 16 * 5] = 1.;
        s[42 + 16 * 5] = 3.;
        pins.observe(&s);
        s[44] = 1.;
        s[42] = 3.;
        s[24] = 1.;
        pins.observe(&s);
        pins.count[0] = Some(2);
        pins.count[5] = Some(2);
        assert_eq!(pins.next(&s, Mode::Rest), 6);
        s[24] = 0.;
        s[45 + 16 * 5] = 5.;
        pins.count[5] = None;
        assert_eq!(pins.next(&s, Mode::Rest), 0);
        pins.count[5] = Some(5);
        s[42 + 16 * 5] = 0.;
        assert_eq!(pins.next(&s, Mode::Rest), 0); // renewable
        s[50 + 16 * 5] = 1.;
        assert_eq!(pins.next(&s, Mode::Rest), 22); // observed exhausted fruit
    }
    #[test]
    fn bulk_is_capped_does_not_resume_or_reverse() {
        let mut s = vec![0.; 296];
        let mut pins = Pins::default();
        s[44] = 1.;
        s[42] = 4.;
        s[24] = 1.;
        pins.observe(&s);
        pins.edit(&s, Mode::Bulk, 0, 4);
        assert_eq!(pins.count[0], Some(1));
        assert_eq!(pins.next(&s, Mode::Bulk), 1);
        // Simulate extra workers becoming available after this batch.
        s[45] = 1.;
        s[24] = 3.;
        assert_eq!(pins.next(&s, Mode::Bulk), 0);
        assert_eq!(pins.count[0], None);
        pins.edit(&s, Mode::Bulk, 0, 3);
        assert_eq!(pins.next(&s, Mode::Bulk), 1);
        // An automatic recruitment overshoots the last goal.
        s[45] = 4.;
        assert_eq!(pins.next(&s, Mode::Bulk), 0);
        s[45] = 1.;
        assert_eq!(pins.next(&s, Mode::Bulk), 0);
    }
    #[test]
    fn latest_target_replaces_the_old_one_only_in_single_mode() {
        for mode in [Mode::Single, Mode::Rest] {
            let mut s = vec![0.; 296];
            let mut pins = Pins::default();
            s[44] = 1.;
            s[60] = 1.;
            s[42] = 10.;
            s[58] = 5.;
            pins.observe(&s);
            pins.edit(&s, mode, 0, 2);
            // No free labor yet, then the second route is selected.
            assert_eq!(pins.next(&s, mode), 0);
            pins.edit(&s, mode, 1, 1);
            s[24] = 2.;
            assert_eq!(
                pins.next(&s, mode),
                if mode == Mode::Single { 2 } else { 1 }
            );
            s[61] = 1.;
            assert_eq!(
                pins.next(&s, mode),
                if mode == Mode::Single { 0 } else { 1 }
            );
            // Both standing modes restore the latest target when labor returns.
            s[61] = 0.;
            s[45] = 2.;
            assert_eq!(pins.next(&s, mode), 2);
        }
    }
    #[test]
    fn the_same_map_rewards_different_staffing_controls_by_opening() {
        for (plan, expected) in [
            (Sweep, [(1, 41), (1, 40), (4, 37)]),
            (Ring, [(4, 31), (4, 34), (1, 40)]),
        ] {
            let actual = [Mode::Bulk, Mode::Single, Mode::Rest].map(|mode| {
                let t = play(344, 0, plan, 60, mode);
                (t.result, t.sugar)
            });
            assert_eq!(actual, expected);
        }
    }
    #[test]
    fn improved_and_adverse() {
        for (seed, before, after) in [(257, (4, 32), (1, 41)), (273, (1, 43), (4, 27))] {
            let a = play(seed, 0, Sweep, 60, Mode::Manual);
            let b = play(seed, 0, Sweep, 60, Mode::Rest);
            assert_eq!((a.result, a.sugar), before);
            assert_eq!((b.result, b.sugar), after);
            assert!(b.routes < a.routes);
        }
    }
}
