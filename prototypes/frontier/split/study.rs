// Split defense. Compile against the unmodified skirmish crate. Tuning only.
use frontier::{
    Cmd, Mask, View, World,
    policy::{Plan, Policy, fixed_plans},
};
const N: usize = 0;
const C: usize = 1;
const S: usize = 2;
fn fixed(parties: [u8; 3], sites: [usize; 3], provision_first: bool) -> Plan {
    Plan::Fixed {
        parties,
        sites,
        provision_first,
    }
}

// Record only observations available to a player at the two-second cadence.
// Last sighting at each marker (including seen empty) expires after six seconds.
#[derive(Default)]
struct Reports([Option<(u32, usize)>; 2]);
impl Reports {
    fn see(&mut self, v: &View) {
        for i in [N, C] {
            if !v.charted[i] {
                continue;
            }
            let (x, y) = v.sites[i];
            let n = v.enemy[1..]
                .iter()
                .flatten()
                .filter(|&&(a, b)| (a - x).pow(2) + (b - y).pow(2) <= 145 * 145)
                .count();
            if v.visible[i] || n > 0 {
                self.0[i] = Some((v.tick, n));
            }
        }
    }
    fn choose(&self, presence_only: bool) -> usize {
        let [n, c] = self.0.map(|r| {
            r.filter(|(t, _)| 720 - *t <= 180)
                .map(|(_, n)| if presence_only { n.min(1) } else { n })
        });
        match (n, c) {
            (Some(a), Some(b)) if a > b => C,
            (Some(3..), None) => C, // At least half the work force at North.
            _ => N,                 // Tie, no reports, or no strong reason to switch.
        }
    }
}
struct Start {
    w: World,
    r: Policy,
    reports: [Reports; 3],
}
fn opening(map: u32, d: i32, seat: usize, mirror: bool, audit: bool) -> [Start; 2] {
    let mut actors = [N, C].map(|_| Policy::new(fixed([6, 0, 0], [S, C, N], true)));
    let mut pair = [N, C].map(|_| Start {
        w: World::new(map, d, mirror, true),
        r: Policy::new(fixed([5, 0, 0], [N, C, S], false)),
        reports: Default::default(),
    });
    for t in 0..=720 {
        if audit {
            assert_eq!(
                pair[0].w.view(seat, Mask::Blind),
                pair[1].w.view(seat, Mask::Blind)
            );
        }
        for (i, Start { w, r, reports }) in pair.iter_mut().enumerate() {
            if t == 240 {
                *r = Policy::new(fixed([2, 4, 0], [i, 1 - i, S], false));
            }
            if audit && t % 60 == 0 && t >= 540 {
                for (report, mask) in
                    reports
                        .iter_mut()
                        .zip([Mask::Live, Mask::NoScout, Mask::Blind])
                {
                    report.see(&w.view(seat, mask));
                }
            }
            if t == 720 {
                continue;
            }
            let mut cmds = [Cmd::Wait; 2];
            if t % 60 == 0 {
                cmds[seat] = actors[i].decide(&w.view(seat, Mask::Blind));
                cmds[1 - seat] = r.decide(&w.view(1 - seat, Mask::Blind));
            }
            assert!(w.step(cmds).is_none());
        }
    }
    pair
}
#[derive(Clone, Copy)]
enum Reply {
    Split(usize),
    Both,
    Auto(Plan),
}
impl Reply {
    fn name(self) -> String {
        match self {
            Self::Split(N) => "North".into(),
            Self::Split(_) => "Center".into(),
            Self::Both => "Both".into(),
            Self::Auto(p) => p.slug(),
        }
    }
    fn command(self, v: &View, p: &mut Policy) -> Option<Cmd> {
        let cmd = match (self, v.tick) {
            (Self::Split(i), 720) => Cmd::Deploy(15, i),
            (Self::Split(_), 780) => Cmd::Deploy(48, S),
            (Self::Split(i), 1080) => Cmd::Start(i),
            (Self::Split(_), 1440) => Cmd::Start(S),
            (Self::Split(i), 1800) => Cmd::Deploy(48, i),
            (Self::Both, 720) => Cmd::Deploy(56, C),
            (Self::Both, 780) => Cmd::Deploy(7, N),
            (Self::Both, 1320) => Cmd::Start(N),
            (Self::Both, 1380) => Cmd::Start(C),
            (Self::Auto(_), _) => return Some(p.decide(v)),
            _ => Cmd::Wait,
        };
        match cmd {
            Cmd::Deploy(_, i) if !v.charted[i] => None,
            Cmd::Start(i)
                if v.paid[i]
                    || v.residents[i].count_ones() < 2
                    || v.food[0] < 8
                    || v.food[1] < 6 =>
            {
                None
            }
            _ => Some(cmd),
        }
    }
}
fn play(mut start: Start, seat: usize, reply: Reply) -> (u32, bool, u32, bool, bool) {
    let w = &mut start.w;
    let mut p = Policy::new(if let Reply::Auto(p) = reply {
        p
    } else {
        Plan::Parked
    });
    let mut before = None;
    let mut skipped = false;
    loop {
        let t = w.tick;
        if t == 7200 {
            before = Some(w.nursery.ticks);
        }
        let mut cmds = [Cmd::Wait; 2];
        if t % 60 == 0 {
            let v = w.view(seat, Mask::Blind);
            if let Some(cmd) = reply.command(&v, &mut p) {
                cmds[seat] = cmd;
            } else {
                skipped = true;
            }
            cmds[1 - seat] = start.r.decide(&w.view(1 - seat, Mask::Blind));
        }
        if let Some(r) = w.step(cmds) {
            let after = w.nursery.ticks;
            let frozen = w.tick == 9000
                && before == Some(after)
                && after
                    .iter()
                    .all(|row| row.iter().filter(|&&n| n == 360).count() == 1);
            return (
                (1 + if seat == 0 { r } else { -r }) as u32,
                frozen,
                w.tick,
                skipped,
                w.nursery.points(seat) == 2,
            );
        }
    }
}
fn main() {
    let mut plans = vec![Reply::Split(N), Reply::Split(C), Reply::Both];
    plans.extend(fixed_plans().into_iter().map(Reply::Auto));
    for i in [N, C] {
        for (a, b) in [(S, 1 - i), (1 - i, S)] {
            plans.push(Reply::Auto(fixed([4, 2, 0], [i, a, b], false)));
        }
    }
    println!(
        "map,d,seat,mirror,rival,live,presence,passive,blind,plan,score,frozen,t,skipped,hatched"
    );
    for map in 0..32 {
        for d in [360, 560, 760] {
            for seat in [0, 1] {
                for mirror in [false, true] {
                    let mut decisions = [[0; 4]; 2];
                    for (j, &plan) in plans.iter().enumerate() {
                        let pair = opening(map, d, seat, mirror, j == 0);
                        for (i, start) in pair.into_iter().enumerate() {
                            if j == 0 {
                                let [v, passive, blind] = &start.reports;
                                decisions[i] = [
                                    v.choose(false),
                                    v.choose(true),
                                    passive.choose(false),
                                    blind.choose(false),
                                ];
                            }
                            let [live, presence, passive, blind] = decisions[i];
                            let (score, frozen, t, skipped, hatched) = play(start, seat, plan);
                            if (map, d, seat, mirror) == (5, 360, 0, false) && j < 3 {
                                assert!(!skipped);
                                assert_eq!(live, i);
                                assert_eq!(score, if i == j || j == 2 { 2 } else { 0 });
                            }
                            println!(
                                "{map},{d},{seat},{mirror},{},{live},{presence},{passive},{blind},{},{score},{frozen},{t},{skipped},{hatched}",
                                i + 6,
                                plan.name()
                            );
                        }
                    }
                }
            }
        }
    }
}
