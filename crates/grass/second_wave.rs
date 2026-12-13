//! One late scout decision with unchanged rival scripts from commitment.rs.
include!("balance.rs");
const MAPS: [[(i32, i32); 4]; 2] = [
    [(600, 146), (600, 645), (170, 266), (1030, 540)],
    [(600, 334), (600, 688), (258, 235), (942, 235)],
];
const STARTS: [(u32, u32); 5] = [(1, 0), (2, 1), (2, 2), (3, 1), (3, 2)];
const TRAIN: [u32; 4] = [0, 1, 2, 7];
fn target(s: &[f32], i: usize) -> Input {
    (s[40 + i * 16] as i32, s[41 + i * 16] as i32, 0)
}
#[derive(Clone, Copy)]
struct Case {
    map: usize,
    start: (u32, u32),
    right: bool,
    seed: u32,
    open: usize,
}
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
struct View {
    hot: bool,
    first: [u8; 2],
    second: [u8; 2],
    choice_at: u32,
    returned: bool,
}
impl View {
    fn lead(self) -> usize {
        assert_ne!(self.first[0], self.first[1]);
        usize::from(self.first[1] > self.first[0])
    }
    fn busy(self) -> usize {
        match self.second[1].cmp(&self.second[0]) {
            std::cmp::Ordering::Equal => self.lead(),
            std::cmp::Ordering::Less => 0,
            std::cmp::Ordering::Greater => 1,
        }
    }
    fn wave(self) -> usize {
        // Neither trail, original trail alone, or a new trail (possibly both).
        if self.second[1 - self.lead()] > 0 {
            2
        } else {
            usize::from(self.second[self.lead()] > 0)
        }
    }
}
fn run_wave(c: Case, hold: bool, reply: usize) -> (View, bool) {
    let mut world = World::new(c.start.0, c.start.1, c.seed).with_sites(MAPS[c.map]);
    let mut view = View::default();
    let mut first_crew = 0u32;
    let mut inbound = 0u32;
    for t in (0u32..=4500).step_by(15) {
        let mut v = world.snapshot();
        v[22] = f32::NAN;
        v[382] = f32::NAN;
        let (a, b) = v.split_at(360);
        let (own, red) = if c.right { (b, a) } else { (a, b) };
        if own[2] != 0. {
            return (view, own[2] == 1.);
        }
        let counts = [red[46] as u8, red[62] as u8];
        if t == 6 * 30 {
            view.first = counts;
            view.hot = own[43] > 30.;
            assert_eq!(view.lead(), c.open);
        }
        // Audit only. Confirm the original visible workers have finished
        // their first trip before interpreting the later count as new traffic.
        if (6 * 30..=16 * 30).contains(&t) {
            for i in 1..red[9] as usize {
                let state = red[109 + i * 8];
                if t == 6 * 30 && red[108 + i * 8] == c.open as f32 {
                    assert!(state == 1. || state == 2.);
                    first_crew |= 1 << i;
                }
                if state == 2. {
                    inbound |= 1 << i;
                } else if inbound & (1 << i) != 0 {
                    first_crew &= !(1 << i);
                }
            }
        }
        if t == 16 * 30 {
            view.second = counts;
            view.returned = first_crew == 0;
        }
        let ours = if t == 0 {
            target(own, if c.right { 3 } else { 2 })
        } else if !t.is_multiple_of(60) {
            REST
        } else if (18 * 30..=22 * 30).contains(&t)
            && view.choice_at == 0
            && own[109] == 0.
            && own[42] > 0.
            && own[58] > 0.
        {
            view.choice_at = t / 30;
            target(own, reply)
        } else {
            act(own, t, Pack, c.right)
        };
        let mut theirs = if t == 0 {
            target(red, c.open)
        } else {
            rival::decide_for(red, t, !c.right)
        };
        if hold && t < 18 * 30 && red[42 + 16 * c.open] > 0. && theirs == target(red, 1 - c.open) {
            theirs = target(red, c.open);
        }
        if c.right {
            world.step_pair(theirs, ours)
        } else {
            world.step_pair(ours, theirs)
        }
        for _ in 1..15 {
            world.step_pair(REST, REST)
        }
    }
    panic!("mission did not end")
}
#[derive(Clone, Copy)]
struct Row {
    v: View,
    wins: [bool; 2],
}
fn rows(c: Case) -> [Row; 2] {
    let pair = [false, true].map(|hold| {
        let [(v, a), (other, b)] = [0, 1].map(|r| run_wave(c, hold, r));
        assert_eq!(v, other);
        if v.choice_at == 0 {
            assert_eq!(a, b);
        }
        Row { v, wins: [a, b] }
    });
    assert_eq!(pair[0].v.first, pair[1].v.first);
    pair
}
#[derive(Default, Clone, Copy)]
struct Fit {
    early: i32,
    late: [i32; 3],
}
impl Fit {
    fn add(&mut self, row: Row) {
        let d = i32::from(row.wins[1]) - i32::from(row.wins[0]);
        self.early += d;
        self.late[row.v.wave()] += d;
    }
    fn pick(self, v: View, wave: Option<usize>) -> usize {
        let d = wave
            .map(|i| self.late[i])
            .filter(|&d| d != 0)
            .unwrap_or(self.early);
        usize::from(d > 0 || (d == 0 && !v.hot))
    }
}
#[derive(Default, Debug)]
struct Stats {
    follow_first: usize,
    follow_busy: usize,
    avoid_first: usize,
    avoid_busy: usize,
    rerouted: usize,
    follow_gains: usize,
    follow_losses: usize,
    games: usize,
    eligible: usize,
    returned: usize,
    distinguishable: usize,
    both_eligible: usize,
    both_winnable: usize,
    decisive: usize,
    frozen: usize,
    adaptive: usize,
    swapped: usize,
    ceiling: usize,
    seat_wins: [usize; 2],
    changed: usize,
    gain: usize,
    loss: usize,
    reversal: usize,
    visible_reversal: usize,
    stable: usize,
}
impl Stats {
    fn record(&mut self, r: Row, fit: &Fit, swapped_wave: usize, right: bool) {
        let v = r.v;
        self.games += 2;
        let first = v.lead();
        let busy = v.busy();
        self.rerouted += usize::from(first != busy && v.choice_at != 0);
        self.follow_first += usize::from(r.wins[first]);
        self.follow_busy += usize::from(r.wins[busy]);
        self.avoid_first += usize::from(r.wins[1 - first]);
        self.avoid_busy += usize::from(r.wins[1 - busy]);
        self.follow_gains += usize::from(r.wins[busy] && !r.wins[first]);
        self.follow_losses += usize::from(!r.wins[busy] && r.wins[first]);
        let blind = fit.pick(v, None);
        let seen = fit.pick(v, Some(v.wave()));
        let swap = fit.pick(v, Some(swapped_wave));
        let (x, y) = (r.wins[blind], r.wins[seen]);
        self.frozen += usize::from(x);
        self.adaptive += usize::from(y);
        self.seat_wins[usize::from(right)] += usize::from(y);
        self.swapped += usize::from(r.wins[swap]);
        self.ceiling += usize::from(r.wins.contains(&true));
        self.decisive += usize::from(r.wins[0] != r.wins[1]);
        self.gain += usize::from(y && !x);
        self.loss += usize::from(x && !y);
        self.changed += usize::from(blind != seen && v.choice_at != 0);
        self.eligible += usize::from(v.choice_at != 0);
        self.returned += usize::from(v.returned);
    }
}
fn study(map: usize) -> Stats {
    let mut s = Stats::default();
    for start in STARTS {
        let mut fits = [[Fit::default(); 2]; 2];
        for calibration in [true, false] {
            for weather in (0..11).filter(|w| TRAIN.contains(w) == calibration) {
                for open in 0..2 {
                    let mut dirs = Vec::new();
                    for seed in [weather, weather + 11] {
                        for right in [false, true] {
                            let pair = rows(Case {
                                map,
                                start,
                                right,
                                seed,
                                open,
                            });
                            for (index, r) in pair.into_iter().enumerate() {
                                let v = r.v;
                                let fit = &mut fits[usize::from(v.hot)][v.lead()];
                                if calibration {
                                    fit.add(r);
                                    continue;
                                }
                                s.record(r, fit, pair[1 - index].v.wave(), right);
                            }
                            if calibration {
                                continue;
                            }
                            let [a, b] = pair;
                            let changed = a.v.wave() != b.v.wave();
                            s.distinguishable += usize::from(changed);
                            s.both_eligible +=
                                usize::from(changed && a.v.choice_at != 0 && b.v.choice_at != 0);
                            s.both_winnable += usize::from(
                                changed
                                    && a.v.choice_at != 0
                                    && b.v.choice_at != 0
                                    && a.wins.contains(&true)
                                    && b.wins.contains(&true),
                            );
                            if a.wins[0] != a.wins[1] && b.wins == [a.wins[1], a.wins[0]] {
                                s.reversal += 1;
                                if changed {
                                    s.visible_reversal += 1;
                                    dirs.push(a.wins[0]);
                                }
                            }
                        }
                    }
                    s.stable += usize::from(dirs.len() == 4 && dirs.iter().all(|x| *x == dirs[0]));
                }
            }
        }
    }
    s
}
#[test]
fn second_wave() {
    for map in 0..2 {
        let s = study(map);
        assert_eq!(s.games, 1120);
        assert_eq!(s.returned, 560);
        assert_eq!(
            s.follow_first + s.follow_gains,
            s.follow_busy + s.follow_losses
        );
        assert_eq!(s.frozen + s.gain, s.adaptive + s.loss);
        println!("map={map} {s:?}");
    }
}
