//! Paired first-expedition decision test. See found_choice.md.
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
use std::fmt::Write;

#[derive(Default, Debug, PartialEq, Eq, Clone, Copy)]
struct Evidence {
    sugar: u32,
    rival: u32,
    frontier_plum: u32,
}
fn observe(s: &[f32]) -> Evidence {
    let mut e = Evidence {
        sugar: s[3] as u32,
        rival: s[33] as u32,
        frontier_plum: 0,
    };
    for p in s[40..296].as_chunks::<16>().0 {
        // A known plum may have stale stock. Do not query the world to refresh it.
        if p[4] == 0. || p[10] != 1. {
            continue;
        }
        let home = (p[0] - s[27]).hypot(p[1] - s[28]);
        if s[576..592]
            .as_chunks::<8>()
            .0
            .iter()
            .any(|pot| pot[0] != 0. && (p[0] - pot[1]).hypot(p[1] - pot[2]) < home)
        {
            e.frontier_plum = e.frontier_plum.max(p[2] as u32);
        }
    }
    e
}

#[derive(Debug)]
struct Run {
    outcome: u32,
    end: u32,
    at: u32,
    cues: [Evidence; 3],
    shipment: u32,
    sent: bool,
    trace: Vec<[Cmd; 2]>,
}

fn race(seed: u32, seat: usize, pace: u32, delay: Option<u32>) -> Run {
    let mut w = World::skirmish(seed);
    let wide = first_sweep::wide(seed);
    let mut trace = Vec::new();
    let mut cues = [Evidence::default(); 3];
    let mut at = 0;
    let mut shipment = 0;
    let mut sent = false;
    for tick in (0..=9000u32).step_by(15) {
        let mut us = WAIT;
        if tick.is_multiple_of(60) {
            let mut s = w.view(seat);
            if s[2] != 0. {
                return Run {
                    outcome: s[2] as u32,
                    end: s[30] as u32,
                    at,
                    cues,
                    shipment,
                    sent,
                    trace,
                };
            }
            if at == 0 {
                cues.rotate_right(1);
                cues[0] = observe(&s);
            }
            us = if tick == 0 {
                (1800, 1200, 0)
            } else {
                rival::decide(&s, tick)
            };
            if us.2 >= 34 && at == 0 {
                at = tick;
                shipment = us.2;
                assert!(tick >= 120 && s[582 + (shipment as usize - 34) * 8] > 0.);
            }
            // Until the delayed order is due, take ordinary economic actions.
            // The original site must still be legal. Never try a second launch.
            if at != 0 && delay == Some(tick - at) && s[582 + (shipment as usize - 34) * 8] > 0. {
                us = (-1, -1, shipment);
                sent = true;
            } else if at != 0 {
                s[582] = 0.;
                s[590] = 0.;
                us = rival::decide(&s, tick);
                assert!(us.2 < 34);
            }
        }
        let them = if tick.is_multiple_of(pace) {
            first_sweep::decide(&w.view(1 - seat), tick, wide)
        } else {
            WAIT
        };
        trace.push([us, them]);
        let (l, r) = if seat == 0 { (us, them) } else { (them, us) };
        w.step_pair(l, r);
        for _ in 1..15 {
            w.step_pair(WAIT, WAIT)
        }
    }
    panic!("unfinished")
}

fn report(seed: u32) -> String {
    let mut buf = String::new();
    for seat in 0..2 {
        for pace in [15, 60] {
            let go = race(seed, seat, pace, Some(0));
            let stay = race(seed, seat, pace, None);
            let late = race(seed, seat, pace, Some(120));
            assert_eq!(
                (go.at, go.cues, go.shipment),
                (late.at, late.cues, late.shipment)
            );
            if late.sent {
                let i = (late.at + 120) as usize / 15;
                assert_eq!(late.trace[..i], stay.trace[..i]);
                assert_eq!(late.trace[i][1], stay.trace[i][1]);
                assert_eq!(late.trace[i][0].2, go.shipment);
            } else {
                assert_eq!(late.trace, stay.trace);
                assert_eq!((late.outcome, late.end), (stay.outcome, stay.end));
            }
            assert_eq!(
                (go.at, go.cues, go.shipment),
                (stay.at, stay.cues, stay.shipment)
            );
            if go.at == 0 {
                assert_eq!(go.trace, stay.trace);
                assert_eq!((go.outcome, go.end), (stay.outcome, stay.end));
            } else {
                let i = go.at as usize / 15;
                assert_eq!(go.trace[..i], stay.trace[..i]);
                assert_eq!(go.trace[i][1], stay.trace[i][1]);
                assert_ne!(go.trace[i][0], stay.trace[i][0]);
                assert!(go.sent);
            }
            for (i, e) in go.cues.iter().enumerate() {
                writeln!(
                    buf,
                    "{seed},{seat},{pace},{},{},{},{},{},{},{},{},{},{},{}",
                    u8::from(first_sweep::wide(seed)),
                    go.at,
                    i * 2,
                    go.outcome,
                    stay.outcome,
                    late.outcome,
                    u8::from(late.sent),
                    e.sugar,
                    e.frontier_plum,
                    e.rival,
                    go.shipment
                )
                .unwrap();
            }
        }
    }
    buf
}
fn main() {
    let mut a = std::env::args().skip(1);
    let mode = a.next().unwrap();
    if mode == "snapshot" {
        let yard: u32 = a.next().unwrap().parse().unwrap();
        assert!((1..=999999).contains(&yard));
        let seed = yard - 1;
        let r = race(seed, 0, 15, Some(0));
        assert_ne!(r.at, 0, "No launch proposed on this yard");
        let mut world = World::skirmish(seed);
        for &[ours, theirs] in &r.trace[..r.at as usize / 15] {
            world.step_pair(ours, theirs);
            for _ in 1..15 {
                world.step_pair(WAIT, WAIT);
            }
        }
        let view = world.view(0);
        assert_eq!(observe(&view), r.cues[0]);
        println!("{view:?}");
        return;
    }
    if mode == "demo" {
        let yard: u32 = a.next().unwrap().parse().unwrap();
        assert!((1..=999999).contains(&yard));
        let branch = a.next().unwrap();
        let delay = match branch.as_str() {
            "stay" => None,
            "go" => Some(0),
            "late" => Some(120),
            _ => panic!("use stay, go, or late"),
        };
        let r = race(yard - 1, 0, 15, delay);
        let plan: Vec<_> = r
            .trace
            .iter()
            .enumerate()
            .filter_map(|(i, [cmd, _])| {
                let (x, y, act) = *cmd;
                (*cmd != WAIT).then_some(format!("[{},{x},{y},{act}]", i * 15))
            })
            .collect();
        println!(
            r#"{{"yard":{yard},"cadence":60,"branch":"{branch}","at":{},"outcome":{},"end":{},"plan":[{}]}}"#,
            r.at,
            r.outcome,
            r.end,
            plan.join(",")
        );
        return;
    }
    let start: u32 = mode.parse().unwrap();
    let len: usize = a.next().unwrap().parse().unwrap();
    assert!(len > 0 && start < 999999 && len <= 999999 - start as usize);
    let mut results = vec![String::new(); len];
    let chunk = len.div_ceil(4);
    std::thread::scope(|scope| {
        for (i, block) in results.chunks_mut(chunk).enumerate() {
            scope.spawn(move || {
                for (j, b) in block.iter_mut().enumerate() {
                    *b = report(start + (i * chunk + j) as u32)
                }
            });
        }
    });
    println!("seed,seat,pace,wide,at,age,go,stay,late,sent,sugar,frontier_plum,rival,shipment");
    for row in results {
        print!("{row}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unknown_cache_and_unknown_planter_cannot_support_expansion() {
        let mut s = vec![0.; 6848];
        s[27] = 600.;
        s[28] = 690.;
        s[40] = 1800.;
        s[41] = 570.;
        s[42] = 36.;
        s[50] = 1.;
        s[577] = 1800.;
        s[578] = 840.;
        assert_eq!(observe(&s).frontier_plum, 0);
        s[44] = 1.;
        assert_eq!(observe(&s).frontier_plum, 0);
        s[576] = 1.;
        assert_eq!(observe(&s).frontier_plum, 36);
        s[44] = 0.;
        assert_eq!(observe(&s).frontier_plum, 0);
        s[44] = 1.;
        s[40] = 650.;
        assert_eq!(observe(&s).frontier_plum, 0);
    }
    #[test]
    fn paired_openings_and_late_dispatch() {
        for seed in [101000, 101001, 101002] {
            assert_eq!(report(seed).lines().count(), 12);
        }
    }

    #[test]
    fn contrasting_live_examples_still_reverse_after_four_seconds() {
        for (seed, tick, send, stay) in [(104190, 540, 1, 4), (104026, 840, 4, 1)] {
            for (delay, result) in [(Some(0), send), (Some(120), send), (None, stay)] {
                let r = race(seed, 0, 15, delay);
                assert_eq!(
                    (r.at, r.shipment, r.outcome, r.sent),
                    (tick, 35, result, delay.is_some())
                );
            }
        }
    }
}
