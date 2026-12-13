//! Two-second decision experiment. Run only commitment_matrix as documented.
//! The included balance harness makes the ordinary Pack allocation available.
include!("balance.rs");

const MAPS: [[(i32, i32); 4]; 2] = [
    [(600, 146), (600, 645), (170, 266), (1030, 540)],
    [(600, 334), (600, 688), (258, 235), (942, 235)],
];
const STARTS: [(u32, u32); 5] = [(1, 0), (2, 1), (2, 2), (3, 1), (3, 2)];
const SECOND: u32 = 30;
const CHOOSE: u32 = 6 * SECOND;
const RELEASE: u32 = 18 * SECOND;
const TRAIN: [u32; 4] = [0, 1, 2, 7];
fn target(s: &[f32], i: usize) -> Input {
    (s[40 + i * 16] as i32, s[41 + i * 16] as i32, 0)
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
struct Cue {
    hot: bool,
    // Same worker counts shown on the red trails in trails.js.
    traffic: usize,
}
fn observe(own: &[f32], clover: f32, plum: f32) -> Cue {
    Cue {
        hot: own[43] > 30.,
        traffic: if clover > plum {
            0
        } else if plum > clover {
            1
        } else {
            2
        },
    }
}

#[derive(Clone, Copy)]
struct Case {
    map: usize,
    start: (u32, u32),
    right: bool,
    seed: u32,
    open: usize,
    hold: bool,
}
struct Run {
    cue: Cue,
    won: bool,
    redirected: bool,
}
fn paired_run(c: Case, reply: usize) -> Run {
    let mut world = World::new(c.start.0, c.start.1, c.seed).with_sites(MAPS[c.map]);
    let mut cue = None;
    let mut redirected = false;
    for t in (0u32..=4500).step_by(15) {
        let mut v = world.snapshot();
        v[22] = f32::NAN;
        v[382] = f32::NAN;
        let (a, b) = v.split_at(360);
        let (own, red) = if c.right { (b, a) } else { (a, b) };
        if own[2] != 0. {
            return Run {
                cue: cue.unwrap(),
                won: own[2] == 1.,
                redirected,
            };
        }
        let ours = if t == 0 {
            target(own, if c.right { 3 } else { 2 })
        } else if t == CHOOSE {
            assert_eq!(own[109], 0.);
            cue = Some(observe(own, red[46], red[62]));
            // A dry plum is unavailable to both branches.
            target(own, if own[58] > 0. { reply } else { 0 })
        } else if t > CHOOSE && t.is_multiple_of(2 * SECOND) {
            act(own, t, Pack, c.right)
        } else {
            REST
        };
        let mut theirs = if t == 0 {
            target(red, c.open)
        } else {
            rival::decide_for(red, t, !c.right)
        };
        // Keep the rival on its original sugar trail while stocked. Do not
        // delay protein, brood, allocation orders or any emergency after depletion.
        if c.hold && t < RELEASE && red[42 + 16 * c.open] > 0. && theirs == target(red, 1 - c.open)
        {
            theirs = target(red, c.open);
            redirected = true;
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
    cue: Cue,
    wins: [bool; 2],
    redirected: [bool; 2],
}
fn replies(c: Case) -> Row {
    let runs = [paired_run(c, 0), paired_run(c, 1)];
    assert_eq!(runs[0].cue, runs[1].cue);
    Row {
        cue: runs[0].cue,
        redirected: runs.each_ref().map(|r| r.redirected),
        wins: runs.map(|r| r.won),
    }
}

// A positive score favors plum. Tie-break with clover in heat or plum otherwise.
#[derive(Default, Clone, Copy)]
struct Counts {
    all: i32,
    seen: [i32; 3],
}
impl Counts {
    fn fit(&mut self, row: Row) {
        let d = i32::from(row.wins[1]) - i32::from(row.wins[0]);
        self.all += d;
        self.seen[row.cue.traffic] += d;
    }
    fn choice(&self, cue: Cue, blind: bool) -> usize {
        let d = self.seen[cue.traffic];
        let delta = if blind || d == 0 { self.all } else { d };
        usize::from(delta > 0 || (delta == 0 && !cue.hot))
    }
}

#[derive(Debug, Default)]
struct Totals {
    games: usize,
    changed: usize,
    visible: usize,
    blind: usize,
    cue: usize,
    better: usize,
    worse: usize,
    changed_plan: usize,
    flexible: usize,
    cue_seats: [usize; 2],
    neither: usize,
    one: usize,
    shared: usize,
    swap: usize,
    stable: usize,
    refit_blind: usize,
    refit_cue: usize,
}
impl Totals {
    fn record(&mut self, r: Row, fit: &Counts, side: bool, open: usize) {
        self.games += 2;
        self.changed += r.redirected.into_iter().filter(|&x| x).count();
        self.visible += usize::from(r.cue.traffic == open);
        let blind = fit.choice(r.cue, true);
        let adapt = fit.choice(r.cue, false);
        let (x, y) = (r.wins[blind], r.wins[adapt]);
        self.changed_plan += usize::from(blind != adapt);
        self.blind += usize::from(x);
        self.cue += usize::from(y);
        self.cue_seats[usize::from(side)] += usize::from(y);
        self.better += usize::from(y && !x);
        self.worse += usize::from(x && !y);
        self.flexible += usize::from(r.wins.contains(&true));
    }
}
// Train only on four complete weather families. A change of pickup
// priority must not move an otherwise identical weather case into validation.
fn calibrate(map: usize, start: (u32, u32), hold: bool) -> [Counts; 2] {
    let mut fit = [Counts::default(); 2];
    for weather in TRAIN {
        for seed in [weather, weather + 11] {
            for right in [false, true] {
                for open in [0, 1] {
                    let row = replies(Case {
                        map,
                        start,
                        right,
                        seed,
                        open,
                        hold,
                    });
                    fit[usize::from(row.cue.hot)].fit(row);
                }
            }
        }
    }
    fit
}

fn evaluate(map: usize) -> [Totals; 2] {
    let mut totals = [Totals::default(), Totals::default()];
    for start in STARTS {
        let fits = [false, true].map(|hold| calibrate(map, start, hold));
        for weather in (0..11).filter(|s| !TRAIN.contains(s)) {
            let mut directions = [Vec::new(), Vec::new()];
            for seed in [weather, weather + 11] {
                for right in [false, true] {
                    let mut cues = [Cue::default(); 2];
                    for (k, hold) in [false, true].into_iter().enumerate() {
                        let t = &mut totals[k];
                        let decisions=[0,1].map(|open|{
                            let row=replies(Case{map,start,right,seed,open,hold});
                            if hold {assert_eq!(row.cue,cues[open]);}else{cues[open]=row.cue;}
                            let heat=usize::from(row.cue.hot);
                            // The test pilot cannot know whether the opponent
                            // will stay committed. Use the SAME fit in both arms.
                            let fit=&fits[1][heat];
                            t.record(row,fit,right,open);
                            let refit=&fits[k][heat];
                            t.refit_blind+=usize::from(row.wins[refit.choice(row.cue,true)]);
                            t.refit_cue+=usize::from(row.wins[refit.choice(row.cue,false)]);
                            let baseline=fit.choice(row.cue,true);
                            let observed=fit.choice(row.cue,false);
                            if baseline!=observed && row.wins[baseline]!=row.wins[observed]{
                                println!("change {map} {hold} {start:?} seed={seed} right={right} open={open} hot={heat} from={baseline} to={observed} win={}",row.wins[observed]);
                            }
                            row.wins
                        });
                        match decisions.map(|r| r.contains(&true)) {
                            [false, false] => t.neither += 1,
                            [true, true] => {
                                if (0..2).any(|i| decisions[0][i] && decisions[1][i]) {
                                    t.shared += 1
                                } else {
                                    t.swap += 1;
                                    directions[k].push(decisions[0][0])
                                }
                            }
                            _ => t.one += 1,
                        }
                    }
                }
            }
            for (k, d) in directions.into_iter().enumerate() {
                if d.len() == 4 && d.iter().all(|value| *value == d[0]) {
                    println!(
                        "robust counter {start:?} weather={weather} arm={k} match={}",
                        d[0]
                    );
                    totals[k].stable += 1;
                }
            }
        }
    }
    totals
}
#[test]
fn commitment_matrix() {
    for map in 0..2 {
        for (k, t) in evaluate(map).into_iter().enumerate() {
            assert_eq!(t.games, 560);
            assert_eq!(t.neither + t.one + t.shared + t.swap, 140);
            assert_eq!(t.blind + t.better, t.cue + t.worse);
            println!("map={map} hold={} {t:?}", k == 1);
        }
    }
}
