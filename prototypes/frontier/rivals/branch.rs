//! Witness reproducer, not an adopted policy. The scout trigger must have
//! occurred at least two command opportunities ago.
use frontier::{
    Cmd, Mask, World,
    policy::{Policy, fixed_plans},
};
fn main() {
    let plans = fixed_plans();
    let plan = |s: &str| plans.iter().copied().find(|p| p.slug() == s).unwrap();
    println!("map,d,seat,mirror,rival,mask,pick,tick,cue,score2");
    for flip in [false, true] {
        let a = plan(if flip { "600-012-fed" } else { "600-210-fed" });
        let b = plan(if flip { "330-201-fed" } else { "330-021-fed" });
        for rival in if flip {
            ["500-210-early", "600-210-early"]
        } else {
            ["500-012-early", "600-012-early"]
        } {
            for map in 0..32 {
                for d in [360, 560, 760] {
                    for seat in 0..2 {
                        for mirror in [false, true] {
                            for mask in [Mask::Live, Mask::NoScout, Mask::Blind] {
                                let mut w = World::new(map, d, mirror, true);
                                let mut p = Policy::new(a);
                                let mut q = Policy::new(b);
                                let mut r = Policy::new(plan(rival));
                                let mut history = Vec::new();
                                let mut choice = None;
                                loop {
                                    let mut cmds = [Cmd::Wait; 2];
                                    if w.tick.is_multiple_of(60) {
                                        let v = w.view(seat, mask);
                                        let (x, y) = v.sites[if flip { 2 } else { 0 }];
                                        let guards = v.enemy[1..]
                                            .iter()
                                            .flatten()
                                            .filter(|&&(a, b)| {
                                                ((x - a).pow(2) + (y - b).pow(2)).isqrt() <= 145
                                            })
                                            .count();
                                        history.push(guards);
                                        let blind = w.view(seat, Mask::Blind);
                                        cmds[seat] = match choice {
                                            Some((true, _, _)) => p.decide(&blind),
                                            Some((false, _, _)) => q.decide(&blind),
                                            None => {
                                                let ca = p.decide(&blind);
                                                let cb = q.decide(&blind);
                                                if ca == cb {
                                                    ca
                                                } else {
                                                    let observed = history
                                                        [..history.len().saturating_sub(2)]
                                                        .iter()
                                                        .copied()
                                                        .max()
                                                        .unwrap_or(0);
                                                    choice =
                                                        Some((observed == 5, w.tick, observed));
                                                    if observed == 5 { ca } else { cb }
                                                }
                                            }
                                        };
                                        cmds[1 - seat] = r.decide(&w.view(1 - seat, Mask::Blind));
                                    }
                                    if let Some(z) = w.step(cmds) {
                                        let (pick, tick, cue) = choice.unwrap_or((false, 10000, 0));
                                        println!(
                                            "{map},{d},{seat},{},{rival},{mask:?},{},{tick},{cue},{}",
                                            u8::from(mirror),
                                            if pick { a } else { b }.slug(),
                                            if seat == 0 { 1 + z } else { 1 - z }
                                        );
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
