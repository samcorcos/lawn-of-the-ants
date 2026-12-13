//! Opposite pushes versus all 60 fixed plans. Tuning IDs 0..31 only.
use frontier::{
    Cmd, Mask, World,
    policy::{Plan, Policy, fixed_plans},
};
use std::fmt::Write;
const RIVALS: [&str; 6] = [
    "500-012-early",
    "500-210-early",
    "600-012-early",
    "600-210-early",
    "222-102-fed",
    "222-120-fed",
];
const D: [i32; 3] = [360, 560, 760];
const CHAMPIONS: [&str; 4] = ["330-012-fed", "330-210-fed", "330-021-fed", "330-201-fed"];

#[derive(Clone, Copy, Debug)]
struct Case {
    map: u32,
    d: i32,
    seat: usize,
    mirror: bool,
}
fn play(c: Case, focus: Plan, rival: Plan) -> (u8, u32, bool) {
    assert!(c.map < 32);
    let mut world = World::new(c.map, c.d, c.mirror, true);
    let mut p = Policy::new(focus);
    let mut q = Policy::new(rival);
    let mut clocks = None;
    loop {
        if world.tick == 7200 {
            clocks = Some(world.nursery.ticks);
        }
        let mut orders = [Cmd::Wait; 2];
        if world.tick.is_multiple_of(60) {
            orders[c.seat] = p.decide(&world.view(c.seat, Mask::Blind));
            orders[1 - c.seat] = q.decide(&world.view(1 - c.seat, Mask::Blind));
        }
        if let Some(r) = world.step(orders) {
            let t = world.nursery.ticks;
            let freeze = world.tick == 9000
                && clocks == Some(t)
                && t.iter()
                    .all(|a| a.iter().filter(|&&x| x == 360).count() == 1);
            return (
                (if c.seat == 0 { 1 + r } else { 1 - r }) as u8,
                world.tick,
                freeze,
            );
        }
    }
}

fn run(map: u32, plans: &[Plan], roster: &[&str]) -> String {
    let mut out = String::new();
    let rivals = roster
        .iter()
        .map(|&s| plans.iter().copied().find(|p| p.slug() == s).unwrap())
        .collect::<Vec<_>>();
    for d in D {
        for seat in 0..2 {
            for mirror in [false, true] {
                let c = Case {
                    map,
                    d,
                    seat,
                    mirror,
                };

                for (r, &op) in rivals.iter().enumerate() {
                    for &plan in plans {
                        let (score, tick, freeze) = play(c, plan, op);

                        writeln!(
                            out,
                            "{map},{d},{seat},{},{},{},{score},{tick},{}",
                            u8::from(mirror),
                            roster[r],
                            plan.slug(),
                            u8::from(freeze)
                        )
                        .unwrap();
                    }
                }
            }
        }
    }
    out
}
fn main() {
    let plans = fixed_plans();
    let roster: &[&str] = if std::env::args().nth(1).as_deref() == Some("--champions") {
        &CHAMPIONS
    } else {
        &RIVALS
    };
    let mut files = vec![String::new(); 32];
    std::thread::scope(|scope| {
        for (k, block) in files.chunks_mut(4).enumerate() {
            let p = &plans;
            scope.spawn(move || {
                for (i, f) in block.iter_mut().enumerate() {
                    *f = run((k * 4 + i) as u32, p, roster);
                }
            });
        }
    });
    println!("map,d,seat,mirror,rival,plan,score2,end,freeze");
    for f in files {
        print!("{f}");
    }
}
