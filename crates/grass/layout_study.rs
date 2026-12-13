//! Test-only replay matrix for review #13. Nothing below runs in a game.
use super::{Input, Plan, REST, act, engine::World, rival};

const STARTS: [(u32, u32); 5] = [(1, 0), (2, 1), (2, 2), (3, 1), (3, 2)];
const PLANS: [Plan; 3] = [Plan::Split, Plan::Pack, Plan::Near];
const LAYOUTS: [[(i32, i32); 4]; 2] = [
    [(600, 55), (600, 403), (170, 266), (1030, 540)],
    [(240, 625), (960, 181), (540, 298), (660, 508)],
];

#[derive(Clone, Copy)]
struct Trial {
    layout: usize,
    level: u32,
    bonus: u32,
    seed: u32,
    right: bool,
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Scout {
    Active,
    Park,
    Fixed,
}
use Scout::*;

fn pilot(s: &[f32], t: u32, right: bool, plan: Plan, mode: Scout) -> Input {
    // Start one second late so the other scout's direction is already visible.
    if t == 0 || !t.is_multiple_of(30) {
        return REST;
    }
    let mut v = [0.; 360];
    v.copy_from_slice(s);
    // Keep the Near policy on clover and its own insect. Retain ten sugar
    // through each brood purchase. The plum stays strictly off limits.
    if plan == Plan::Near && v[3] < v[15] + 10. {
        v[17] = 0.;
    }
    let discovered = |i: usize| s[44 + 16 * i] != 0.;
    let two = (0..4).filter(|&r| discovered(r)).count() >= 2;
    let original = act(&v, t, plan, right);
    let cmd = if two && mode != Active && original.0 >= 0 {
        // Park can spend the freed order on workers. Fixed still sends the
        // scout on the opened sugar route (clover first) whenever food is available.
        if mode == Fixed
            && let Some(i) = (0..2).find(|&i| discovered(i) && s[42 + 16 * i] > 0.)
        {
            (s[40 + 16 * i] as i32, s[41 + 16 * i] as i32, 0)
        } else {
            v[109] = 1.; // Tell only the pilot the scout cannot be ordered.
            act(&v, t, plan, right)
        }
    } else {
        original
    };
    if plan == Plan::Near {
        assert_ne!((cmd.0, cmd.1), (s[56] as i32, s[57] as i32));
        assert_eq!(s[60], 0.);
    }
    cmd
}

fn play(case: Trial, opening: usize, plan: Plan, mode: Scout) -> bool {
    let Trial {
        layout,
        level,
        bonus,
        seed,
        right,
    } = case;
    let initial = || {
        let w = World::new(level, bonus, seed);
        match LAYOUTS.get(layout) {
            Some(&sites) => w.with_sites(sites),
            None => w,
        }
    };
    let mut w = initial();
    let mut tape = Vec::new();
    let mut terminal = None;
    for t in (0..=4500).step_by(15) {
        let mut state = w.snapshot();
        state[22] = f32::NAN;
        state[382] = f32::NAN;
        let (a, b) = state.split_at(360);
        let (s, r) = if right { (b, a) } else { (a, b) };
        if s[2] != 0. {
            terminal = Some(w.snapshot());
            break;
        }
        let ours = pilot(s, t, right, plan, mode);
        let theirs = if t == 0 {
            let i = 40 + 16 * opening;
            (r[i] as i32, r[i + 1] as i32, 0)
        } else {
            rival::decide_for(r, t, !right)
        };
        if t == 30 {
            // The evaluator verifies the choice is visible. Neither policy
            // reads the other colony's observation or the opponent setting.
            assert_eq!(r[108], opening as f32);
        }
        let pair = if right {
            (theirs, ours)
        } else {
            (ours, theirs)
        };
        tape.push(pair);
        advance(&mut w, pair);
    }
    let end = terminal.expect("deadline");
    let mut replay = initial();
    for pair in tape {
        advance(&mut replay, pair)
    }
    assert_eq!(end, replay.snapshot());
    end[360 * usize::from(right) + 2] == 1.
}
fn advance(w: &mut World, (left, right): (Input, Input)) {
    w.step_pair(left, right);
    for _ in 1..15 {
        w.step_pair(REST, REST)
    }
}

#[test]
fn layouts_keep_all_patches_reachable_by_either_scout() {
    for layout in LAYOUTS {
        for (i, (x, y)) in layout.into_iter().enumerate() {
            let mut w = World::new(1, 1, 0).with_sites(layout);
            w.step_pair((x, y, 0), (x, y, 0));
            let s = w.snapshot();
            for seat in [0, 360] {
                assert_eq!(s[seat + 108], i as f32);
                assert_eq!(
                    &s[seat + 40 + 16 * i..seat + 42 + 16 * i],
                    &[x as f32, y as f32]
                );
            }
        }
    }
}

#[test]
fn rival_opening_flips_the_only_winning_reply() {
    let case = Trial {
        layout: 1,
        level: 3,
        bonus: 1,
        seed: 5,
        right: true,
    };
    let wins = |opening| PLANS.map(|p| play(case, opening, p, Active));
    assert_eq!(wins(0), [true, false, false]);
    assert_eq!(wins(1), [false, true, false]);
}

#[test]
#[ignore = "11,880 mirrored matches and full terminal replays"]
fn mirrored_layouts() {
    for (layout, label) in ["Central plum", "Split protein", "Original"]
        .into_iter()
        .enumerate()
    {
        let mut wins = [[[[0; 2]; 3]; 3]; 2];
        let mut flipped = 0;
        let mut transitions = [[0; 3]; 3];
        let mut examples = 0;
        let mut paired = [[0; 2]; 2];
        let mut phase = [[0; 3]; 3];
        let mut flank_only = 0;
        for (level, bonus) in STARTS {
            for seed in 0..22 {
                for right in [false, true] {
                    let case = Trial {
                        layout,
                        level,
                        bonus,
                        seed,
                        right,
                    };
                    let mut replies = [0u8; 2];
                    for (opening, group) in wins.iter_mut().enumerate() {
                        for (p, plan) in PLANS.into_iter().enumerate() {
                            let won = [Active, Park, Fixed].map(|m| play(case, opening, plan, m));
                            for (m, win) in won.into_iter().enumerate() {
                                group[p][m][usize::from(right)] += usize::from(win);
                            }
                            if won[0] {
                                replies[opening] |= 1 << p;
                                phase[level as usize - 1][p] += 1;
                            }
                            if p < 2 {
                                for m in 1..3 {
                                    if won[m] != won[0] {
                                        paired[m - 1][usize::from(!won[0])] += 1;
                                    }
                                }
                            }
                        }
                        if replies[opening] == 4 {
                            flank_only += 1;
                        }
                    }
                    if replies[0] != 0 && replies[1] != 0 && replies[0] & replies[1] == 0 {
                        flipped += 1;
                        if replies[0].is_power_of_two() && replies[1].is_power_of_two() {
                            transitions[replies[0].trailing_zeros() as usize]
                                [replies[1].trailing_zeros() as usize] += 1;
                            if examples < 4 {
                                println!(
                                    "level={level} bonus={bonus} seed={seed} right={right} masks={replies:?}"
                                );
                                examples += 1;
                            }
                        }
                    }
                }
            }
        }
        println!("{label} active,park,fixed wins [left,right] per 110 starts");
        for (o, group) in wins.iter().enumerate() {
            for (p, plan) in PLANS.into_iter().enumerate() {
                println!("{o} {plan:?}: {:?}", group[p]);
            }
        }
        println!("active wins by mission {phase:?}, flank alone {flank_only}");
        println!("active gained/lost vs park and fixed {paired:?}");
        println!("disjoint counters {flipped}/220, unique swaps {transitions:?}");
    }
}
