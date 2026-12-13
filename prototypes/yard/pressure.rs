//! One selected yard. See pressure.md for controls, limitations and timing.
#[cfg(not(skirmish))]
compile_error!("compile with --cfg skirmish");
#[allow(dead_code)]
mod engine;
mod first_sweep;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;
use engine::{Cmd, WAIT, World};

const YARD: u32 = 162761;
const AT: u32 = 2460;
const RESUME: u32 = 2820;
// Internal slots, in discovery order. The UI shows Caterpillar 5, Split plum 6, Clover 10.
const BOTH: &[usize] = &[3, 14];
const CLOVER: Option<usize> = Some(13);

fn advance(w: &mut World, tick: u32, cmd: Cmd, tape: &mut Vec<String>) {
    if cmd != WAIT {
        let (x, y, a) = cmd;
        tape.push(format!("[{tick},{x},{y},{a}]"));
    }
    let red = if tick.is_multiple_of(15) {
        first_sweep::decide(&w.view(1), tick, first_sweep::wide(YARD - 1))
    } else {
        WAIT
    };
    w.step_pair(cmd, red);
}

fn opening(delay: u32, tape: &mut Vec<String>) -> World {
    assert!(delay <= 120);
    let mut w = World::skirmish(YARD - 1);
    for t in 0..AT + delay {
        let cmd = if t == 0 {
            (1800, 1200, 0)
        } else if t < AT && t.is_multiple_of(60) {
            rival::decide(&w.view(0), t)
        } else {
            WAIT
        };
        advance(&mut w, t, cmd, tape);
    }
    w
}

fn available(s: &[f32], i: usize) -> bool {
    let k = 40 + 16 * i;
    s[k + 4] != 0. && (s[k + 2] > 0. || s[k + 10] == 0.)
}

// Replay the ordinary minus/plus commands. Recheck availability after every
// release, as FieldOrders does. A carrier already dispatched keeps its load.
fn race(delay: u32, sources: &[usize], target: Option<usize>, tape: &mut Vec<String>) -> [u32; 5] {
    let mut w = opening(delay, tape);
    let s = w.view(0);
    let mut t = AT + delay;
    'group: for &i in sources {
        for _ in 0..s[45 + 16 * i] as usize {
            let now = w.view(0);
            if now[45 + 16 * i] == 0. {
                break;
            }
            if target.is_some_and(|j| !available(&now, j)) {
                break 'group;
            }
            advance(&mut w, t, (-1, -1, 17 + i as u32), tape);
            t += 1;
            let due = t + 14;
            if let Some(j) = target {
                let next = w.view(0);
                if next[24] == 0. {
                    break 'group;
                }
                if !available(&next, j) {
                    if available(&next, i) {
                        advance(&mut w, t, (-1, -1, 1 + i as u32), tape);
                        t += 1;
                    }
                    break 'group;
                }
                advance(&mut w, t, (-1, -1, 1 + j as u32), tape);
                t += 1;
            }
            while t < due {
                advance(&mut w, t, WAIT, tape);
                t += 1;
            }
        }
    }
    assert!(t <= RESUME);
    for tick in t..=9000 {
        let mut cmd = WAIT;
        if tick >= RESUME && tick.is_multiple_of(60) {
            let v = w.view(0);
            if v[2] != 0. {
                return [2, 30, 3, 4, 7].map(|k| v[k] as u32);
            }
            cmd = rival::decide(&v, tick);
        }
        advance(&mut w, tick, cmd, tape);
    }
    panic!("unfinished skirmish")
}

fn main() {
    let args: Vec<_> = std::env::args().skip(1).collect();
    let choices = [
        ("both", BOTH),
        ("caterpillar", &BOTH[..1]),
        ("plum", &BOTH[1..]),
        ("stay", &[]),
    ];
    if args.first().is_some_and(|a| a == "demo") {
        let (name, crews) = choices
            .into_iter()
            .find(|(n, _)| Some(*n) == args.get(1).map(String::as_str))
            .expect("choose both, caterpillar, plum or stay");
        let delay = args.get(2).map_or(0, |v| v.parse().unwrap());
        let mut tape = vec![];
        let [outcome, end, ..] = race(delay, crews, CLOVER, &mut tape);
        let plan = tape.join(",");
        println!(
            r#"{{"yard":{YARD},"at":{AT},"delay":{delay},"resume":{RESUME},"branch":"{name}","outcome":{outcome},"end":{end},"plan":[{plan}]}}"#
        );
        return;
    }
    let all = args == ["--all"];
    assert!(
        all || args.is_empty(),
        "usage: pressure [--all | demo CHOICE [DELAY]]"
    );
    let mut losses = vec![];
    let mut singles = 0;
    println!("delay choice outcome end sugar protein broods");
    for delay in 0..=120 {
        let s = opening(delay, &mut vec![]).view(0);
        for &i in BOTH {
            let k = 40 + 16 * i;
            assert!(s[k + 11] > 0. && s[k + 13] > 0. && s[k + 6] > 0. && s[k + 2] > 0.);
        }
        assert_eq!([3, 14, 13].map(|i| s[45 + 16 * i]), [2., 4., 0.]);
        for (name, crews) in choices {
            if name != "both" && delay % 60 != 0 {
                continue;
            }
            let [result, end, sugar, protein, broods] = race(delay, crews, CLOVER, &mut vec![]);
            if name == "both" && result != 1 {
                losses.push(delay);
            }
            if delay % 60 == 0 {
                println!("{delay} {name} {result} {end} {sugar} {protein} {broods}");
                assert_eq!(
                    (result, end),
                    if name == "both" { (1, 3589) } else { (4, 3626) }
                );
            }
        }
        if all {
            for i in 0..16 {
                if s[45 + 16 * i] == 0. {
                    continue;
                }
                for dest in (0..16)
                    .filter(|&j| j != i && available(&s, j))
                    .map(Some)
                    .chain([None])
                {
                    let result = race(delay, &[i], dest, &mut vec![])[0];
                    assert_ne!(result, 1, "single won at +{delay}: {i} to {dest:?}");
                    singles += 1;
                }
            }
        }
    }
    println!("Group losses at delays {losses:?}");
    assert_eq!(losses, [97, 98, 99, 112, 113, 114]);
    if all {
        println!("{singles} single choices, zero wins");
        assert_eq!(singles, 5338);
    }
}
