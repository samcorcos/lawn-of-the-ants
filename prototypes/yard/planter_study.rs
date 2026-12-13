//! Founding experiment. Build and interpretation in planter_study.md.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
use engine::{Cmd, WAIT, World};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Plan {
    Home,
    Early,
    Late,
}
use Plan::*;
const PLANS: [Plan; 3] = [Home, Early, Late];
const PERIOD: u32 = 60;

// Fixed scout sweeps use offsets from home, rotated with the seat. They
// deliberately approach the same side of the yard from opposite nests.
// Exchange which seat runs each sweep to visit the other side first.
const DIRECT: [(i32, i32); 12] = [
    (1220, -330),
    (1190, 735),
    (670, 645),
    (50, 360),
    (-320, 0),
    (-55, -475),
    (450, -595),
    (1250, -830),
    (-340, -935),
    (-340, 930),
    (1560, 920),
    (1680, -900),
];
const FLANK: [(i32, i32); 12] = [
    (350, 460),
    (1120, 650),
    (1250, -160),
    (1150, -850),
    (600, -730),
    (90, -470),
    (-360, -90),
    (-210, 720),
    (1450, 960),
    (1650, -940),
    (-340, -925),
    (-340, 900),
];

#[derive(Default)]
struct Pilot {
    next: usize,
    sent: Option<u32>,
}
fn distance(a: (i32, i32), b: (i32, i32)) -> i32 {
    ((a.0 - b.0).pow(2) + (a.1 - b.1).pow(2)).isqrt()
}

impl Pilot {
    // A decision sees only its seat. No seed, slot-specific destinations,
    // opponent state or internal world. All travel uses ordinary commands.
    fn act(&mut self, s: &[f32], plan: Plan, circuit: &[(i32, i32)]) -> Cmd {
        let home = (s[27] as i32, s[28] as i32);
        let dir = if home.0 < 1800 { 1 } else { -1 };
        let local = |x: i32, y: i32| ((x - home.0) * dir, (y - home.1) * dir);
        let sites = s[40..296].as_chunks::<16>().0;
        let point = |p: &[f32; 16]| (p[0] as i32, p[1] as i32);
        let key = |i: usize| local(sites[i][0] as i32, sites[i][1] as i32);

        // The experimental treatment is a single opportunity to dispatch.
        // Prefer the visible/remembered stock with the most distance saved.
        if self.sent.is_none()
            && (plan == Early || (plan == Late && s[7] >= 2.))
            && let Some(i) = (0..2).filter(|i| s[582 + 8 * i] != 0.).max_by_key(|i| {
                let pos = (s[577 + 8 * i] as i32, s[578 + 8 * i] as i32);
                let saving = sites
                    .iter()
                    .filter(|p| p[4] != 0.)
                    .map(|p| {
                        let patch = point(p);
                        (distance(home, patch) - distance(pos, patch)).max(0) * p[2] as i32
                    })
                    .sum::<i32>();
                (saving, local(pos.0, pos.1))
            })
        {
            self.sent = Some(s[30] as u32);
            return (-1, -1, 34 + i as u32);
        }
        if s[17] != 0. && s[3] >= s[15] + 4. {
            return (-1, -1, 33);
        }
        if s[301] == 0.
            && let Some(&(x, y)) = circuit.get(self.next)
        {
            self.next += 1;
            return (home.0 + x * dir, home.1 + y * dir, 0);
        }

        let mut protein = s[6] as i32 - s[4] as i32
            + (s[8] as i32 - s[7] as i32 - i32::from(s[12] != 0.)).max(0) * s[16] as i32;
        for ant in s[296..424].as_chunks::<8>().0 {
            if ant[3] > 0. && ant[4] >= 0. && sites[ant[4] as usize][10] >= 2. {
                protein -= ant[3] as i32;
            }
        }
        let known = || (0..16).filter(|&i| sites[i][4] != 0.);
        let assigned = |i: usize| sites[i][5] as i32;
        let count = s[24] as i32 + known().map(assigned).sum::<i32>();
        let mut quota = if protein <= 0 {
            0
        } else if s[3] < 6. {
            1
        } else {
            (count + 1) / 2
        };
        let score = |i: usize, n: i32| {
            let p = &sites[i];
            let stock = p[2] as i32;
            let load = p[7] as i32;
            let remaining = stock - n * load;

            let mut d = distance(home, point(p));
            if s[553] == 3. {
                d = d.min(distance((s[555] as i32, s[556] as i32), point(p)));
            }
            // Clover replaces a unit every three seconds. Even at zero
            // last-seen stock, leave enough workers for one round trip
            // per two regrown units. A trip can start at either hub.
            let maintain = p[10] == 0. && n < (d + 323) / 324;
            if remaining <= 0 && !maintain {
                return 0;
            }
            let age = (s[0] - p[9]).min(40.) as i32;
            let cost = d + 60 + 40 * p[13] as i32 + 3 * age + 55 * n;
            let fruit = if p[10] == 1. { 2 } else { 1 };
            fruit * remaining.max(1).min(load) * 100000 / (cost * (2 + n))
        };
        let mut want = [0; 16];
        for _ in 0..count {
            let priority = |i: usize| score(i, want[i]) * if sites[i][10] >= 2. { 20 } else { 1 };
            if let Some(i) = known()
                .filter(|&i| sites[i][10] < 2. || quota > 0)
                .filter(|&i| priority(i) > 0)
                .max_by_key(|&i| (priority(i), key(i)))
            {
                want[i] += 1;
                if sites[i][10] >= 2. {
                    quota -= 1;
                }
            }
        }
        if s[24] > 0.
            && let Some(i) = known()
                .filter(|&i| want[i] > assigned(i))
                .max_by_key(|&i| (want[i] - assigned(i), key(i)))
        {
            return (-1, -1, 1 + i as u32);
        }
        if let Some(i) = known()
            .filter(|&i| assigned(i) > want[i])
            .max_by_key(|&i| (assigned(i) - want[i], key(i)))
        {
            return (-1, -1, 17 + i as u32);
        }
        if s[301] == 0.
            && let Some(i) = known()
                .filter(|&i| sites[i][2] > 0. && (sites[i][10] < 2. || protein > 0))
                .max_by_key(|&i| (score(i, 0), key(i)))
        {
            let (x, y) = point(&sites[i]);
            return (x, y, 0);
        }
        WAIT
    }
}

#[derive(Debug, PartialEq, Eq, Default)]
struct ResultRow {
    outcome: u32,
    end_tick: u32,
    sent: Option<u32>,
    founded: u32,
    delivered: u32,
    rejected: u32,
    sugar: u32,
    protein: u32,
    broods: u32,
    orders: Vec<Cmd>,
}

fn play(mut world: World, direct_seat: usize, plans: [Plan; 2]) -> [ResultRow; 2] {
    let mut pilots = [Pilot::default(), Pilot::default()];
    let mut rows = [ResultRow::default(), ResultRow::default()];
    let routes = [DIRECT, FLANK];
    // Rows always in Direct, Flank order, regardless of home position.
    let limit = world.view(0)[1] as u32 * 30;
    for tick in (0..=limit + PERIOD).step_by(PERIOD as usize) {
        let mut views = [world.view(direct_seat), world.view(1 - direct_seat)];
        if views[0][2] != 0. {
            for i in 0..2 {
                let s = &views[i];
                let r = &mut rows[i];
                r.outcome = s[2] as u32;
                r.end_tick = s[30] as u32;
                r.sent = pilots[i].sent;
                r.founded = (s[557] * 30.).round() as u32;
                r.delivered = s[558] as u32;
                r.rejected = s[559] as u32;
                r.sugar = s[3] as u32;
                r.protein = s[4] as u32;
                r.broods = s[7] as u32;
            }
            return rows;
        }
        let mut cmds = [WAIT; 2];
        for i in 0..2 {
            // Remove the option at the command boundary in the matched
            // Home control. Terrain, objective and availability of food
            // remain identical. Nobody sees a hidden site's occupancy.
            if plans[i] == Home {
                views[i][582] = 0.;
                views[i][590] = 0.;
            }
            let cmd = pilots[i].act(&views[i], plans[i], &routes[i]);
            assert!(plans[i] != Home || cmd.2 < 34);
            assert!(cmd.0 < 0 || cmd.2 == 0);
            rows[i].orders.push(cmd);
            cmds[direct_seat ^ i] = cmd;
        }
        world.step_pair(cmds[0], cmds[1]);
        for _ in 1..PERIOD {
            world.step_pair(WAIT, WAIT)
        }
        assert!(tick < limit, "no terminal state")
    }
    unreachable!()
}

// Compare aligned decisions only until one game ends, excluding the
// dispatch itself. A shorter game by itself never counts as a new order.
fn changed(a: &ResultRow, b: &ResultRow) -> i32 {
    a.orders
        .iter()
        .zip(&b.orders)
        .position(|(x, y)| x != y && x.2 < 34 && y.2 < 34)
        .map_or(-1, |n| (n as u32 * PERIOD) as i32)
}

fn main() {
    let args: Vec<_> = std::env::args().collect();
    let arg = |i: usize, d: u32| args.get(i).map_or(d, |x| x.parse().unwrap());
    let start = arg(1, 512);
    let count = arg(2, 64);
    assert!((1..=512).contains(&count) && start.checked_add(count).is_some());
    println!(
        "seed,rule,seat,sweep,plan,opponent,result,end_tick,dispatch_tick,founded_tick,deliveries,rejections,sugar,protein,broods,changed_tick"
    );
    for seed in start..start + count {
        for side in 0..2 {
            let mut baseline = None;
            for relay in [false, true] {
                for a in PLANS {
                    for b in PLANS {
                        let plans = [a, b];
                        let w = if relay {
                            World::relay(seed)
                        } else {
                            World::planter(seed)
                        };
                        let result = play(w, side, plans);
                        if plans == [Home, Home]
                            && let Some(old) = &baseline
                        {
                            assert_eq!(&result, old, "relay changed a no-dispatch control");
                        }
                        for (i, r) in result.iter().enumerate() {
                            let rule = if relay { "relay" } else { "planter" };
                            let sweep = if i == 0 { "direct" } else { "flank" };
                            let delta = baseline
                                .as_ref()
                                .map_or(-1, |old: &[ResultRow; 2]| changed(r, &old[i]));
                            println!(
                                "{seed},{rule},{},{sweep},{:?},{:?},{},{},{},{},{},{},{},{},{},{delta}",
                                side ^ i,
                                plans[i],
                                plans[1 - i],
                                r.outcome,
                                r.end_tick,
                                r.sent.map_or(-1, |n| n as i32),
                                r.founded,
                                r.delivered,
                                r.rejected,
                                r.sugar,
                                r.protein,
                                r.broods
                            );
                        }
                        if baseline.is_none() {
                            baseline = Some(result);
                        }
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod study_tests {
    use super::*;
    #[test]
    fn policy_only_dispatches_after_eligibility_and_delay() {
        let mut s = vec![0.; 6848];
        s[27] = 600.;
        s[28] = 1200.;
        s[576] = 1.;
        s[577] = 1800.;
        s[578] = 840.;
        for p in PLANS {
            let mut pilot = Pilot::default();
            assert_eq!(pilot.act(&s, p, &[]), WAIT);
            s[582] = 1.;
            assert_eq!(pilot.act(&s, p, &[]).2, if p == Early { 34 } else { 0 });
            s[7] = 2.;
            assert_eq!(pilot.act(&s, p, &[]).2, if p == Late { 34 } else { 0 });
            assert_eq!(pilot.act(&s, p, &[]), WAIT);
            s[582] = 0.;
            s[7] = 0.;
        }
    }
    // Regression examples selected after the paired run. Keep them
    // separate from independent evidence for later balance changes.
    #[test]
    fn changing_the_plan_alone_can_make_any_one_of_the_three_win() {
        for (seed, winner) in [(521, Home), (518, Early), (512, Late)] {
            let [_, original] = play(World::planter(seed), 0, [Home, Home]);
            for plan in [Early, Late] {
                let [_, test] = play(World::planter(seed), 0, [Home, plan]);
                assert!(test.founded > 0 && test.delivered > 0);
                assert!(changed(&test, &original) > test.sent.unwrap() as i32);
                assert_eq!(test.outcome, if plan == winner { 1 } else { 4 });
            }
            assert_eq!(original.outcome, if winner == Home { 1 } else { 4 });
        }
    }

    #[test]
    fn removal_controls_match_and_timing_is_repeatable() {
        for side in 0..2 {
            let control = play(World::planter(7), side, [Home, Home]);
            assert_eq!(control, play(World::relay(7), side, [Home, Home]));
            for r in control {
                assert!(r.sent.is_none() && r.founded == 0 && r.delivered == 0);
            }
            let run = || play(World::planter(7), side, [Early, Late]);
            let test = run();
            assert_eq!(test, run());
            for r in test {
                assert!(r.sent.is_none_or(|t| t % PERIOD == 0));
            }
        }
    }
}
