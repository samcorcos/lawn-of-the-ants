//! Does a contested pickup change which follow-up order wins?
//! Native-only test. The left player runs the campaign's actual World::step.
//! Swap roles using the same rival policy on the opposite side.
include!("balance.rs");

#[derive(Clone, Copy, Debug)]
struct Probe {
    level: u32,
    bonus: u32,
    schedule: u32,
    right: bool,
    opener: usize,
    second: usize,
    second_at: u32,
}

fn destination(s: &[f32], i: usize) -> Input {
    (s[40 + 16 * i] as i32, s[41 + 16 * i] as i32, 0)
}

impl Probe {
    fn launch(&self, flip: bool) -> World {
        World::new(self.level, self.bonus, self.schedule + 11 * u32::from(flip))
    }
    fn run(&self, w: &mut World, t: u32, us: Input) {
        for k in t..t + 60 {
            let m = if k == t { us } else { REST };
            if self.right {
                let them = if k % 15 == 0 {
                    rival::decide_for(&w.snapshot()[..360], k, false)
                } else {
                    REST
                };
                w.step_pair(them, m);
            } else {
                w.step(m.0, m.1, m.2);
            }
        }
    }
    fn own(&self, w: &World) -> Vec<f32> {
        let mut s = w.snapshot();
        if self.right {
            s.rotate_left(360);
        }
        s[22] = 0.;
        s[382] = 0.;
        s
    }
    fn opening(&self, w: &mut World, t: u32) {
        let s = self.own(w);
        let m = match t {
            0 => destination(&s, self.opener),
            n if n == self.second_at => destination(&s, self.second),
            _ => REST,
        };
        if m != REST {
            assert!(s[109] < 2.);
        }
        self.run(w, t, m);
    }
    fn race(&self, flip: bool, when: u32, order: Input) -> i32 {
        let mut w = self.launch(flip);
        for t in (0..when / 60 * 60).step_by(60) {
            self.opening(&mut w, t);
        }
        if when % 60 != 0 {
            assert!(!self.right && when > self.second_at + 60);
            for _ in 0..when % 60 {
                w.step(-1, -1, 0);
            }
        }
        self.run(&mut w, when, order);
        for t in (when + 60..4560).step_by(60) {
            let s = self.own(&w);
            if s[2] != 0. {
                return s[2] as i32;
            }
            let m = act(&s[..360], t, Pack, self.right);
            self.run(&mut w, t, m);
        }
        unreachable!();
    }
}

fn choices(s: &[f32]) -> Vec<Input> {
    let mut actions = vec![REST];
    for i in 0..4 {
        let site = &s[40 + 16 * i..];
        if s[109] < 2. && site[2] > 0. {
            actions.push(destination(s, i));
        }
        if site[4] > 0. && site[5] < s[9] - 1. - f32::from(s[12] > 0.) {
            actions.push((-1, -1, 1 + i as u32));
        }
        if site[5] > 0. {
            actions.push((-1, -1, 5 + i as u32));
        }
    }
    if s[17] > 0. && s[7] < s[8] {
        actions.push((-1, -1, 9));
    }
    actions
}
fn traffic(s: &[f32]) -> [i32; 4] {
    std::array::from_fn(|i| s[406 + 16 * i] as i32)
}

fn wins(p: Probe, t: u32, a: &[f32], b: &[f32]) -> ([Vec<Input>; 2], usize) {
    let mut winners = [vec![], vec![]];
    let mut races = 0;
    let allowed = choices(b);
    for m in choices(a).into_iter().filter(|m| allowed.contains(m)) {
        for (i, row) in winners.iter_mut().enumerate() {
            if p.race(i == 1, t, m) == 1 {
                row.push(m);
            }
            races += 1;
        }
    }
    (winners, races)
}

#[test]
fn counterplay() {
    // Neither, one priority only, both with a common reply, incompatible replies.
    let mut counts = [[0usize; 4]; 3];
    let mut races = 0;
    for (level, bonus) in [(1, 0), (2, 1), (2, 2), (3, 1), (3, 2)] {
        let c = &mut counts[(level - 1) as usize];
        for schedule in [0, 1, 2, 7] {
            for right in [false, true] {
                let opener = usize::from(level != 1);
                let near = if right { 3 } else { 2 };
                for second in [1 - opener, near, 5 - near] {
                    for second_at in [180, 240] {
                        let p = Probe {
                            level,
                            bonus,
                            schedule,
                            right,
                            opener,
                            second,
                            second_at,
                        };
                        let mut w = [p.launch(false), p.launch(true)];
                        for t in (0..=720).step_by(60) {
                            let [a, b] = w.each_ref().map(|game| p.own(game));
                            if t >= second_at + 120 {
                                let (responses, n) = wins(p, t, &a, &b);
                                races += n;
                                let count = responses.iter().filter(|v| !v.is_empty()).count();
                                let reversal = count == 2
                                    && !responses[0].iter().any(|m| responses[1].contains(m));
                                c[count + usize::from(reversal)] += 1;
                                if reversal {
                                    println!(
                                        "{p:?} tick {t} traffic {:?} {:?} wins {responses:?}",
                                        traffic(&a),
                                        traffic(&b)
                                    );
                                }
                            }
                            for game in &mut w {
                                p.opening(game, t);
                            }
                        }
                    }
                }
            }
        }
    }
    println!("races {races} counts {counts:?}");
    assert_eq!(counts, [[198, 48, 114, 0], [669, 49, 0, 2], [720, 0, 0, 0]]);
}

#[test]
fn counterplay_window() {
    let p = Probe {
        level: 2,
        bonus: 2,
        schedule: 7,
        right: false,
        opener: 1,
        second: 0,
        second_at: 180,
    };
    let mut worlds = [p.launch(false), p.launch(true)];
    let mut switches = vec![];
    let mut signal = vec![];
    for t in 0..=510 {
        let [a, b] = worlds.each_ref().map(|w| p.own(w));
        if (340..=380).contains(&t) && [traffic(&a)[1], traffic(&b)[1]] == [5, 6] {
            signal.push(t);
        }
        if t == 360 {
            assert_eq!(
                [a[3], b[3], a[62], b[62], a[58], b[58]],
                [18., 15., 2., 1., 28., 28.]
            );
        }
        if t >= 240 {
            let (responses, _) = wins(p, t, &a, &b);
            if responses.iter().all(|r| !r.is_empty()) {
                println!("tick {t} {responses:?}");
                if responses[0].contains(&(-1, -1, 6))
                    && responses[1].contains(&(-1, -1, 2))
                    && !responses[0].iter().any(|m| responses[1].contains(m))
                {
                    switches.push(t);
                }
            }
        }
        for w in &mut worlds {
            let m = match t {
                0 => destination(&a, 1),
                180 => destination(&a, 0),
                _ => REST,
            };
            w.step(m.0, m.1, m.2);
        }
    }
    assert_eq!(signal, (356..364).collect::<Vec<_>>());
    assert_eq!(switches, [360, 361, 362]);
}

#[test]
fn counterplay_fixed() {
    // Playback does not consult the state to choose or time any input.
    let plum = (600, 645, 0);
    let clover = (600, 146, 0);
    let fly = (170, 266, 0);
    let more = (-1, -1, 1);
    let recall = (-1, -1, 6);
    let brood = (-1, -1, 9);
    let plan = [
        (0, plum),
        (6, clover),
        (15, plum),
        (19, more),
        (21, fly),
        (23, more),
        (25, fly),
        (27, recall),
        (31, brood),
        (33, clover),
        (37, more),
        (43, more),
        (45, brood),
        (53, clover),
        (55, recall),
        (59, clover),
        (61, (-1, -1, 3)),
        (63, (-1, -1, 3)),
        (75, plum),
        (79, (-1, -1, 2)),
        (81, plum),
    ];
    assert!(plan.windows(2).all(|p| p[1].0 >= p[0].0 + 2));
    for seed in [7, 18] {
        let mut w = World::new(2, 2, seed);
        let mut i = 0;
        for t in 0..3900 {
            let mut m = REST;
            if let Some(&(sec, order)) = plan.get(i)
                && t == sec * 30
            {
                let s = w.snapshot();
                assert_eq!(s[2], 0.);
                assert!(choices(&s).contains(&order));
                m = order;
                i += 1;
            }
            w.step(m.0, m.1, m.2);
        }
        let s = w.snapshot();
        println!("seed {seed} final time {:.3} s", s[0]);
        assert_eq!(i, plan.len());
        assert_eq!(s[2], 1.);
    }
}
