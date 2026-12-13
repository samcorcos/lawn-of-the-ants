//! Is the rival convoy report early enough to change a founding decision?
//! Compile with --cfg skirmish. See convoy_sight.md for the experiment.
#[cfg(not(skirmish))]
compile_error!("Use --cfg skirmish to match the playable skirmish.");
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;
use engine::{Cmd, WAIT, World};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Plan {
    Blind,
    Watch,
    Delay,
    First,
    Home,
}

#[derive(Clone, Copy, Debug)]
enum Red {
    Live,
    First,
    Pace,
}

// Keep visible workers, recent planter visits, ownership, stock and traffic.
// Only remove the separate live convoy marker and its last known position.
fn mask(view: &mut [f32]) {
    view[565..572].copy_from_slice(&[0., -1., -1., 0., -1., -1., -1.]);
}

fn hold(view: &mut [f32], tick: u32) -> Cmd {
    view[582] = 0.;
    view[590] = 0.;
    rival::decide(view, tick)
}

// Local north wins distance ties. A reflected seat reflects the target.
fn nearest(s: &[f32]) -> Option<Cmd> {
    let dir = if s[27] < 1800. { 1 } else { -1 };
    (0..2)
        .filter(|i| s[582 + 8 * i] != 0.)
        .min_by_key(|i| {
            let dx = (s[577 + 8 * i] - s[27]) as i32;
            let dy = (s[578 + 8 * i] - s[28]) as i32;
            (dx * dx + dy * dy, dy * dir)
        })
        .map(|i| (-1, -1, 34 + i as u32))
}

fn dispatch(c: Cmd) -> bool {
    matches!(c.2, 34 | 35)
}

#[derive(Default, Debug, PartialEq, Eq)]
struct Record {
    cue: Option<u32>,
    first_legal: Option<u32>,
    sent: Option<(u32, u32)>,
    fork: Option<(u32, u32, u32)>,
    settled: bool,
    lost: bool,
    result: u32,
    end: u32,
}

fn race(
    seed: u32,
    side: usize,
    red: Red,
    probe: bool,
    plan: Plan,
    prefix: &mut Vec<(Cmd, Cmd)>,
) -> Record {
    let mut w = World::expedition(seed);
    let mut r = Record::default();
    let mut release = None;
    for tick in (0..=9000u32).step_by(15) {
        let mut s = w.view(side);
        if s[2] != 0. {
            r.result = s[2] as u32;
            r.end = s[30] as u32;
            r.settled = s[553] == 3.;
            r.lost = s[559] > 0.;
            if plan == Plan::Watch && r.fork.is_none() {
                assert_eq!(prefix.len(), tick as usize / 15);
            }
            return r;
        }
        if s[568] != 0. {
            r.cue.get_or_insert(tick);
        }
        let other = w.view(1 - side);
        let them = match red {
            Red::Pace if !tick.is_multiple_of(60) => WAIT,
            Red::First if other[559] == 0. && nearest(&other).is_some() => nearest(&other).unwrap(),
            _ => skirmish_ai::decide(&other, tick),
        };
        // Watch and Blind use identical planner code. Verify the exact common
        // order prefix, including Red, at half-second resolution.
        let mut blind = WAIT;
        let mut us = WAIT;
        if tick.is_multiple_of(60) {
            // Same legal ground waypoint for both versions of the pilot.
            // Replace scout travel only. Keep economic orders available.
            let (x, y, px, py) = (s[27] as i32, s[28] as i32, s[296] as i32, s[297] as i32);
            let scout = |c: Cmd| {
                if !probe || r.sent.is_some() || tick >= 50 * 30 || c.0 < 0 {
                    return c;
                }
                let dir = if x < 1800 { 1 } else { -1 };
                let target = (x + 1900 * dir, y - 175 * dir, 0);
                if (px - target.0).abs() < 2 && (py - target.1).abs() < 2 {
                    WAIT
                } else {
                    target
                }
            };
            let informed = scout(rival::decide(&s, tick));
            if nearest(&s).is_some() {
                r.first_legal.get_or_insert(tick);
            }
            mask(&mut s);
            blind = scout(rival::decide(&s, tick));
            us = match plan {
                Plan::Watch => informed,
                Plan::Blind => blind,
                Plan::Delay if dispatch(blind) && tick < *release.get_or_insert(tick + 120) => {
                    hold(&mut s, tick)
                }
                Plan::Delay => blind,
                Plan::Home => hold(&mut s, tick),
                Plan::First if s[559] == 0. => nearest(&s).unwrap_or(blind),
                Plan::First => hold(&mut s, tick),
            };
            if dispatch(us) {
                assert_eq!(s[582 + 8 * (us.2 as usize - 34)], 1.);
                assert!(r.sent.replace((tick, us.2)).is_none());
            }
        }
        if plan == Plan::Blind {
            prefix.push((us, them));
        } else if plan == Plan::Watch && r.fork.is_none() {
            assert_eq!(prefix[tick as usize / 15], (blind, them));
            if us != blind {
                assert!(dispatch(blind) && r.cue.is_some());
                r.fork = Some((tick, blind.2, us.2));
            }
        }
        let (left, right) = if side == 0 { (us, them) } else { (them, us) };
        w.step_pair(left, right);
        for _ in 1..15 {
            w.step_pair(WAIT, WAIT);
        }
    }
    panic!("missing result");
}

fn main() {
    println!(
        "red,seed,seat,plan,probe,first_report,first_legal,sent,site,fork,blind_action,watch_action,settled,lost,result,end"
    );
    for red in [Red::Live, Red::Pace, Red::First] {
        for probe in [false, true] {
            for seed in 60000..60032 {
                for side in 0..2 {
                    let mut prefix = vec![];
                    let mut base = None;
                    for plan in [
                        Plan::Blind,
                        Plan::Watch,
                        Plan::Delay,
                        Plan::First,
                        Plan::Home,
                    ] {
                        if probe && !matches!(plan, Plan::Watch | Plan::Blind) {
                            continue;
                        }
                        let r = race(seed, side, red, probe, plan, &mut prefix);
                        if plan == Plan::Watch && r.fork.is_none() {
                            assert_eq!(base.as_ref(), Some(&r));
                        }
                        let t = |x: Option<u32>| x.map_or(-1, |v| v as i32);
                        let (_, site) = r.sent.unwrap_or_default();
                        let (_, a, b) = r.fork.unwrap_or_default();
                        println!(
                            "{red:?},{seed},{side},{plan:?},{},{},{},{},{site},{},{a},{b},{},{},{},{}",
                            u8::from(probe),
                            t(r.cue),
                            t(r.first_legal),
                            t(r.sent.map(|x| x.0)),
                            t(r.fork.map(|x| x.0)),
                            u8::from(r.settled),
                            u8::from(r.lost),
                            r.result,
                            r.end
                        );
                        if plan == Plan::Blind {
                            base = Some(r);
                        }
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod convoy_tests {
    use super::*;

    #[test]
    fn mask_only_removes_caravan_details() {
        let mut s = World::expedition(60000).view(0);
        s[565..572].fill(1.);
        s[53] = 1.;
        s[582] = 1.;
        let original = s.clone();
        mask(&mut s);
        assert_eq!(&s[..565], &original[..565]);
        assert_eq!(&s[572..], &original[572..]);
        assert_eq!(&s[565..572], &[0., -1., -1., 0., -1., -1., -1.]);
    }

    #[test]
    fn a_warning_can_save_a_settlement_without_winning_the_race() {
        for seat in 0..2 {
            let mut prefix = Vec::new();
            let blind = race(60020, seat, Red::First, false, Plan::Blind, &mut prefix);
            let watch = race(60020, seat, Red::First, false, Plan::Watch, &mut prefix);
            assert_eq!(blind.cue, Some(1980));
            assert_eq!(blind.sent.unwrap().0, 2100);
            assert_eq!(watch.fork, Some((2100, blind.sent.unwrap().1, 33)));
            assert!(blind.lost && watch.settled);
            assert_eq!((blind.result, watch.result), (4, 4));
        }
    }
}
