//! Does an early sighting help an active economy choose where to scout or settle?
//! Baseline uses v2 at 1dafe25. See roaming_value.md before testing a later opening.
#[cfg(not(skirmish))]
compile_error!("Use --cfg skirmish for the live skirmish observations");
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;
use engine::{Cmd, WAIT, World};
use std::fmt::Write;

const GLIMPSE: u32 = 240;

#[derive(Debug, Copy, Clone, PartialEq, Eq)]
enum Plan {
    Ordinary,
    OrdinaryAll,
    Center,
    CenterAll,
    Home,
    Near,
    Far,
    Contest,
    Avoid,
}
use Plan::*;

#[derive(Debug, Copy, Clone, PartialEq, Eq)]
enum Fork {
    Control,
    Scout8,
    Scout12,
    Settle,
}
use Fork::*;

// Keep terrain, sightings of food, observed ownership and all legal actions.
// Remove direct reports of moving rivals and the position of their entrance.
fn hide(s: &mut [f32]) {
    s[31..33].fill(-1.);
    s[33] = 0.;
    s[424..552].fill(0.);
    s[565..572].copy_from_slice(&[0., -1., -1., 0., -1., -1., -1.]);
    for p in s[40..296].as_chunks_mut::<16>().0 {
        p[13] = 0.;
    }
}

// True means the first visible rival is on our own half (north or south).
fn cue(s: &[f32]) -> Option<bool> {
    s[424..552]
        .as_chunks::<8>()
        .0
        .iter()
        .find(|a| a[6] == 1.)
        .map(|a| (a[1] < 1200.) == (s[28] < 1200.))
}

fn own_side(plan: Plan, near: Option<bool>) -> bool {
    match plan {
        Far => false,
        Contest => near.unwrap_or(true),
        Avoid => !near.unwrap_or(false),
        _ => true,
    }
}

// Change a single order. At a settlement fork keep the planner's launch time
// and require both planters to be known and legal. Never resurrect a failed trip.
fn redirect(s: &[f32], tick: u32, usual: Cmd, fork: Fork, own: bool) -> Option<Cmd> {
    let north = own == (s[28] < 1200.);
    match fork {
        Scout8 | Scout12 if tick == (if fork == Scout8 { GLIMPSE } else { 360 }) && s[301] < 2. => {
            Some((1800, if north { 300 } else { 2100 }, 0))
        }
        Settle
            if tick >= GLIMPSE
                && matches!(usual.2, 34 | 35)
                && s[582] > 0.
                && s[590] > 0.
                && s[559] == 0. =>
        {
            Some((-1, -1, if north { 34 } else { 35 }))
        }
        _ => None,
    }
}

#[derive(Debug, PartialEq, Eq)]
struct Run {
    outcome: u32,
    end: u32,
    orders: u32,
    clue: Option<bool>,
    change: Option<u32>,
    // Includes both players, so the fork checks cover the opponent as well.
    trace: Vec<[Cmd; 2]>,
}

fn race(seed: u32, seat: usize, pace: u32, fork: Fork, plan: Plan) -> Run {
    let mut w = World::skirmish(seed);
    let mut clue = None;
    let mut orders = 0;
    let mut change = None;
    let mut trace = vec![];
    for tick in (0..=9000u32).step_by(15) {
        let mut us = WAIT;
        if tick.is_multiple_of(60) {
            let mut s = w.view(seat);
            if s[2] != 0. {
                return Run {
                    outcome: s[2] as u32,
                    end: s[30] as u32,
                    orders,
                    clue,
                    change,
                    trace,
                };
            }
            // Log the same cue for fixed plans but never give it to their decisions.
            if tick == GLIMPSE {
                clue = cue(&s)
            }
            if !matches!(plan, OrdinaryAll | CenterAll) {
                hide(&mut s);
            }
            if plan == Home {
                s[582] = 0.;
                s[590] = 0.;
            }
            us = if tick == 0 && !matches!(plan, Ordinary | OrdinaryAll) {
                (1800, 1200, 0)
            } else {
                rival::decide(&s, tick)
            };
            let report = if matches!(plan, Contest | Avoid) {
                clue
            } else {
                None
            };
            if change.is_none()
                && let Some(cmd) = redirect(&s, tick, us, fork, own_side(plan, report))
            {
                us = cmd;
                change = Some(tick);
            }
            if us != WAIT {
                orders += 1;
            }
        }
        let other = if tick.is_multiple_of(pace) {
            skirmish_ai::decide(&w.view(1 - seat), tick)
        } else {
            WAIT
        };
        trace.push([us, other]);
        let pair = if seat == 0 { (us, other) } else { (other, us) };
        w.step_pair(pair.0, pair.1);
        for _ in 1..15 {
            w.step_pair(WAIT, WAIT);
        }
    }
    panic!("unfinished race")
}

fn report(seed: u32, seat: usize, pace: u32) -> String {
    let mut out = String::new();
    let mut record = |fork, plan| {
        let r = race(seed, seat, pace, fork, plan);
        writeln!(
            out,
            "{seed},{seat},{pace},{fork:?},{plan:?},{},{},{},{},{}",
            r.outcome,
            r.end,
            r.orders,
            r.clue.map_or(-1, i32::from),
            r.change.map_or(-1, |x| x as i32)
        )
        .unwrap();
        r
    };
    for plan in [Ordinary, OrdinaryAll, CenterAll, Home] {
        record(Control, plan);
    }
    let center = record(Control, Center);
    for fork in [Scout8, Scout12, Settle] {
        let near = record(fork, Near);
        let far = record(fork, Far);
        assert_eq!(near.change, far.change);
        assert_eq!(near.clue, center.clue);
        assert_eq!(far.clue, center.clue);
        if let Some(tick) = near.change {
            let i = tick as usize / 15;
            for r in [&near, &far] {
                assert_eq!(r.trace[..i], center.trace[..i]);
                assert_eq!(r.trace[i][1], center.trace[i][1]);
            }
            assert_ne!(near.trace[i][0], far.trace[i][0]);
        } else {
            assert_eq!(near, center);
            assert_eq!(far, center);
        }
        for plan in [Contest, Avoid] {
            let watched = record(fork, plan);
            let fixed = if own_side(plan, center.clue) {
                &near
            } else {
                &far
            };
            assert_eq!(&watched, fixed);
        }
    }
    out
}

fn main() {
    let seeds = match std::env::args().nth(1).as_deref() {
        Some("pilot") => 82000..82032,
        Some("overlap") => 84000..84128,
        Some("check") => 91000..91128,
        _ => panic!("Choose pilot, overlap or check"),
    };
    println!("seed,seat,pace,fork,plan,outcome,end,orders,near_cue,decision");
    for seed in seeds {
        for seat in 0..2 {
            for pace in [15, 60] {
                print!("{}", report(seed, seat, pace));
            }
        }
    }
}

#[cfg(test)]
mod value_tests {
    use super::*;

    #[test]
    fn cue_requires_visibility_and_mask_preserves_options() {
        let mut s = World::skirmish(82000).view(0);
        s[425] = 2400. - s[28];
        assert_eq!(cue(&s), None);
        s[430] = 1.;
        assert_eq!(cue(&s), Some(false));
        s[31..34].copy_from_slice(&[600., 690., 1.]);
        s[53] = 2.;
        s[565..572].fill(1.);
        s[582] = 1.;
        let before = s.clone();
        hide(&mut s);
        assert_eq!(cue(&s), None);
        assert_eq!(&s[31..34], &[-1., -1., 0.]);
        assert_eq!(s[53], 0.);
        assert_eq!(&s[565..572], &[0., -1., -1., 0., -1., -1., -1.]);
        for (i, (a, b)) in before.iter().zip(s).enumerate() {
            if !(31..34).contains(&i)
                && !(424..552).contains(&i)
                && !(565..572).contains(&i)
                && i != 53
            {
                assert_eq!(*a, b);
            }
        }
    }

    #[test]
    fn missing_contact_uses_near_and_a_loaded_scout_keeps_its_order() {
        for plan in [Contest, Avoid] {
            assert!(own_side(plan, None));
        }
        let mut s = World::skirmish(82001).view(0);
        s[28] = 690.;
        assert_eq!(
            redirect(&s, GLIMPSE, WAIT, Scout8, false),
            Some((1800, 2100, 0))
        );
        assert_eq!(redirect(&s, GLIMPSE, WAIT, Scout12, false), None);
        s[301] = 2.;
        assert_eq!(redirect(&s, 360, WAIT, Scout12, false), None);
    }

    #[test]
    fn settlement_requires_two_legal_options_and_a_real_launch() {
        let mut s = World::skirmish(82002).view(0);
        s[28] = 1710.;
        s[582] = 1.;
        let cmd = (-1, -1, 34);
        assert_eq!(redirect(&s, 600, cmd, Settle, true), None);
        s[590] = 1.;
        assert_eq!(redirect(&s, 600, WAIT, Settle, true), None);
        assert_eq!(redirect(&s, 600, cmd, Settle, true), Some((-1, -1, 35)));
        s[559] = 1.;
        assert_eq!(redirect(&s, 600, cmd, Settle, true), None);
    }

    #[test]
    fn matched_traces() {
        assert_eq!(report(82000, 0, 15).lines().count(), 17);
        assert_eq!(report(82000, 1, 60).lines().count(), 17);
    }
}
