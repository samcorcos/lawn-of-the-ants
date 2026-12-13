//! Do winning fixed policies in a disjoint pair ever have time to react?
use frontier::{
    Cmd, Mask, Pixel, View, World,
    policy::{Plan, Policy, fixed_plans},
};
use std::fmt::Write;
const NEVER: u32 = 10000;
type Contacts = [Option<Pixel>; 7];
struct Step {
    cmd: Cmd,
    blind: View,
    live: Contacts,
    passive: Contacts,
    guards: [u8; 3],
}
struct Trace<'a> {
    name: &'a str,
    t: Vec<Step>,
}
#[derive(Clone, Copy)]
struct Case {
    map: u32,
    d: i32,
    seat: usize,
    mirror: bool,
}
fn counts(m: Contacts, sites: [Pixel; 3]) -> [u8; 3] {
    sites.map(|(x, y)| {
        m[1..]
            .iter()
            .flatten()
            .filter(|&&(a, b)| ((x - a).pow(2) + (y - b).pow(2)).isqrt() <= 145)
            .count() as u8
    })
}
fn play(c: Case, focus: Plan, rival: Plan) -> Vec<Step> {
    assert!(c.map < 32);
    let mut world = World::new(c.map, c.d, c.mirror, true);
    let mut p = Policy::new(focus);
    let mut q = Policy::new(rival);
    let mut steps = Vec::new();
    loop {
        let mut orders = [Cmd::Wait; 2];
        if world.tick.is_multiple_of(60) {
            let blind = world.view(c.seat, Mask::Blind);
            let cmd = p.decide(&blind);
            let contacts = |mask| {
                let mut enemy = world.view(c.seat, mask).enemy;
                enemy[1..].sort_unstable();
                enemy
            };
            let live = contacts(Mask::Live);
            let passive = contacts(Mask::NoScout);
            let guards = counts(live, blind.sites);
            steps.push(Step {
                cmd,
                blind,
                live,
                passive,
                guards,
            });
            orders[c.seat] = cmd;
            orders[1 - c.seat] = q.decide(&world.view(1 - c.seat, Mask::Blind));
        }
        if let Some(r) = world.step(orders) {
            assert_eq!(r, if c.seat == 0 { 1 } else { -1 });
            break;
        }
    }
    steps
}
fn run(line: &str, plans: &[Plan]) -> String {
    let fields = line.split(',').collect::<Vec<_>>();
    let c = Case {
        map: fields[0].parse().unwrap(),
        d: fields[1].parse().unwrap(),
        seat: fields[2].parse().unwrap(),
        mirror: fields[3] == "1",
    };
    let plan = |s: &str| plans.iter().copied().find(|p| p.slug() == s).unwrap();
    let traces = |i: usize| {
        fields[i + 7]
            .split(':')
            .map(|name| Trace {
                name,
                t: play(c, plan(name), plan(fields[i + 4])),
            })
            .collect::<Vec<_>>()
    };
    let mut out = String::new();
    let x = traces(0);
    let y = traces(1);
    for a in &x {
        for b in &y {
            let mut branch = NEVER;
            let mut raw = NEVER;
            let mut passive = NEVER;
            let mut economics = NEVER;
            let mut coarse = NEVER;
            let mut common = NEVER;
            let mut cue = String::new();
            let mut cmds = String::new();
            for (s, t) in a.t.iter().zip(&b.t) {
                let tick = s.blind.tick;
                if s.live.iter().any(Option::is_some) || t.live.iter().any(Option::is_some) {
                    common = common.min(tick);
                }
                if s.live != t.live {
                    raw = raw.min(tick);
                }
                if s.passive != t.passive {
                    passive = passive.min(tick);
                }
                if s.blind != t.blind {
                    economics = economics.min(tick);
                }
                if s.guards != t.guards && coarse == NEVER {
                    coarse = tick;
                    cue = format!("{:?}|{:?}", s.guards, t.guards).replace(", ", "");
                }
                if s.cmd != t.cmd {
                    branch = tick;
                    cmds = format!("{:?}|{:?}", s.cmd, t.cmd).replace(", ", ":");
                    break;
                }
            }
            writeln!(
                out,
                "{},{},{},{common},{raw},{coarse},{passive},{economics},{branch},{cue},{cmds}",
                fields[..7].join(","),
                a.name,
                b.name
            )
            .unwrap();
        }
    }
    out
}
fn main() {
    let plans = fixed_plans();
    let input = std::fs::read_to_string("target/disjoint.csv").unwrap();
    let lines = input.lines().collect::<Vec<_>>();
    let mut files = vec![String::new(); lines.len()];
    let n = files.len().div_ceil(6).max(1);
    std::thread::scope(|scope| {
        for (k, block) in files.chunks_mut(n).enumerate() {
            let p = &plans;
            let lines = &lines;
            scope.spawn(move || {
                for (i, f) in block.iter_mut().enumerate() {
                    *f = run(lines[k * n + i], p);
                }
            });
        }
    });
    println!(
        "map,d,seat,mirror,rivalA,rivalB,kind,planA,planB,contact,raw,coarse,passive,economics,branch,cue,commands"
    );
    for f in files {
        print!("{f}");
    }
}
