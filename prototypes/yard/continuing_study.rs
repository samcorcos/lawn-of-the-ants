// Isolated milestone experiment. Build the private include as in continuing_study.md.
mod fog;
mod layout;
mod rival;
#[allow(dead_code)]
mod engine {
    include!("target/continuing/engine.rs");
    use super::{Mode, action};
    use Mode::*;
    use std::collections::VecDeque;

    const M1: [u32; 3] = [40, 8, 2];
    const FLAT: [u32; 3] = [110, 18, 4];
    const END: u32 = 360 * HZ;
    #[derive(Default, Clone, Debug, PartialEq)]
    pub struct Phase {
        pub m1: u32,
        pub gathered: [u32; 2],
        pub broods: u32,
        pub traffic: [u32; 16],
        pub first: [u32; 16],
        history: [VecDeque<(u32, u32)>; 16],
        last: [u32; 16],
        pending: bool,
        hatched: bool,
    }
    impl Phase {
        fn update(&mut self, s: &Colony, tick: u32, kinds: &[u32; 16]) -> u32 {
            if self.m1 == 0 {
                if reached(s, M1) {
                    self.m1 = tick;
                    self.gathered = s.gathered;
                    self.broods = s.broods;
                    self.last = s.deliveries;
                }
                return 0;
            }
            // Mark an accepted order before step_pair, so finishing a brood
            // already underway at M1 can never count as a new one.
            self.hatched |= self.pending && s.nursing == 0;
            let mut a = false;
            let mut b = 0;
            for (i, h) in self.history.iter_mut().enumerate() {
                let diff = s.deliveries[i] - self.last[i];
                if diff > 0 {
                    self.last[i] += diff;
                    self.traffic[i] += diff;
                    h.push_back((tick, diff));
                }
                while h.front().is_some_and(|&(t, _)| tick - t >= 60 * HZ) {
                    self.traffic[i] -= h.pop_front().unwrap().1;
                }
                self.first[i] = h.front().map_or(0, |&(t, _)| t);
                a |= kinds[i] != 0
                    && self.traffic[i] >= 20
                    && h.len() >= 4
                    && h.back().unwrap().0 - self.first[i] >= 30 * HZ;
                b += u32::from(self.traffic[i] >= 6);
            }
            if self.hatched && s.gathered[1] - self.gathered[1] >= 6 {
                u32::from(a) + 2 * u32::from(b >= 3)
            } else {
                0
            }
        }
    }
    fn reached(s: &Colony, g: [u32; 3]) -> bool {
        s.food[0] >= g[0] && s.food[1] >= g[1] && s.broods >= g[2]
    }
    // Omniscient audit only. Even giving this seat all remaining protein
    // and every load it is bringing home cannot repair this shortfall.
    fn impossible(w: &World, seat: usize, p: &Phase, mode: Mode) -> (u32, u32, bool) {
        let s = &w.sides[seat];
        let mut stock = w.stock;
        for a in &s.ants[..s.n] {
            if a.cargo > 0 {
                stock[a.route] += a.cargo;
            }
        }
        let paid = s.broods + u32::from(s.nursing > 0);
        let need =
            |g: [u32; 3]| (g[1] + COST[1] * g[2].saturating_sub(paid)).saturating_sub(s.food[1]);
        let missing = match mode {
            Stop => need(M1),
            Plain => need(FLAT),
            _ if p.m1 == 0 => need(M1) + 6,
            _ => 6u32.saturating_sub(s.gathered[1] - p.gathered[1]),
        };
        let mut protein = 0;
        let mut a = false;
        for (i, site) in w.sites.iter().enumerate() {
            if site.kind >= 2 {
                protein += stock[i]
            }
            a |= site.kind != 0 && stock[i] + p.traffic[i] >= 20;
        }
        (protein, missing, !a && mode == OnlyA)
    }
    fn observe(w: &World, ps: &[Phase; 2], i: usize, mode: Mode) -> Vec<f32> {
        let mut v = w.view(i);
        let goal = if mode == Plain { FLAT } else { M1 };
        v[1] = 360.;
        v[5] = goal[0] as f32;
        v[6] = goal[1] as f32;
        v[8] = goal[2] as f32;
        v[37] = ps[1 - i].m1 as f32;
        v
    }
    struct Outcome {
        end: [u32; 2],
        m1: [u32; 2],
        locks: [u32; 2],
        post: [u32; 2],
    }
    type Policy = fn(&[f32], &Phase, Mode, bool) -> Cmd;
    fn race(
        seed: u32,
        variant: u32,
        pace: u32,
        center: usize,
        mode: Mode,
        policy: Policy,
    ) -> Outcome {
        let mut w = World::variant(seed, variant);
        let kinds = w.sites.map(|s| s.kind);
        let total = |lo, hi| {
            w.sites
                .iter()
                .filter(|s| (lo..=hi).contains(&s.kind))
                .map(|s| s.stock)
                .sum::<u32>()
        };
        let (sugar, protein) = (total(1, 1), total(2, 3));
        let mut ps = [Phase::default(), Phase::default()];
        let mut locks = [0; 2];
        let mut cap = [0; 2];
        let mut need = [0; 2];
        let mut dry = [0; 2];
        let mut divergence = [[0; 2]; 2];
        loop {
            let mut cmd = [WAIT; 2];
            if w.tick.is_multiple_of(pace) {
                for (i, p) in ps.iter().enumerate() {
                    let v = observe(&w, &ps, i, mode);
                    cmd[i] = policy(&v, p, mode, i == center);
                    if mode == Both {
                        let post = usize::from(p.m1 != 0);
                        let other = if post == 0 { Stop } else { Plain };
                        let alt = action(&observe(&w, &ps, i, other), p, other, i == center);
                        divergence[post][0] += u32::from(alt != cmd[i]);
                        divergence[post][1] += 1;
                    }
                }
                for (i, p) in ps.iter_mut().enumerate() {
                    p.pending |= p.m1 != 0 && cmd[i].2 == 33 && w.sides[i].possible();
                }
            }
            w.step_pair(cmd[0], cmd[1]);
            let mut result = [0; 2];
            let mut branch = [0; 2];
            for (i, s) in w.sides.iter_mut().enumerate() {
                // Replace only the terminal assessment of this tick.
                s.end = 0;
                branch[i] = ps[i].update(s, w.tick, &kinds);
                let win = match mode {
                    Stop => ps[i].m1 != 0,
                    Plain => reached(s, FLAT),
                    Both => branch[i] != 0,
                    OnlyA => branch[i] & 1 != 0,
                    OnlyB => branch[i] & 2 != 0,
                };
                result[i] = if s.hungry >= 20 * HZ {
                    3
                } else if win {
                    1
                } else if w.tick >= END {
                    2
                } else {
                    0
                };
            }
            if result != [0; 2] {
                let end = match result {
                    [1, 1] => [5, 5],
                    [1, 0 | 2] => [1, 4],
                    [0 | 2, 1] => [4, 1],
                    [0, 3] => [1, 3],
                    [3, 0] => [3, 1],
                    _ => result,
                };
                let (i, j) = (center, 1 - center);
                let post = |k: usize| {
                    if ps[k].m1 != 0 {
                        w.sides[k].gathered[1] - ps[k].gathered[1]
                    } else {
                        0
                    }
                };
                let routes = |k: usize| ps[k].traffic.iter().filter(|&&d| d >= 6).count();
                let [[pre, npre], [after, nafter]] = divergence;
                println!(
                    "{seed},{variant},{pace},{center},{mode:?},{sugar},{protein},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{pre},{npre},{after},{nafter},{},{},{},{}",
                    w.tick,
                    end[i],
                    end[j],
                    ps[i].m1,
                    ps[j].m1,
                    branch[i],
                    branch[j],
                    locks[i],
                    locks[j],
                    dry[i],
                    dry[j],
                    post(i),
                    post(j),
                    routes(i),
                    routes(j),
                    cap[i],
                    need[i],
                    cap[j],
                    need[j]
                );
                return Outcome {
                    end,
                    m1: [ps[0].m1, ps[1].m1],
                    locks,
                    post: [post(0), post(1)],
                };
            }
            for i in 0..2 {
                let (stock, missing, a) = impossible(&w, i, &ps[i], mode);
                if stock < missing && locks[i] == 0 {
                    cap[i] = stock;
                    need[i] = missing;
                    locks[i] = w.tick
                }
                if a && dry[i] == 0 {
                    dry[i] = w.tick
                }
            }
        }
    }
    #[cfg(test)]
    mod milestone_tests {
        use super::*;
        // A legal protein lock under the actual two-second command cap.
        #[test]
        fn banking_protein_before_m1_blocks_both_colonies() {
            fn bank(frame: &[f32], p: &Phase, mode: Mode, center: bool) -> Cmd {
                if frame[0] >= 200. {
                    return action(frame, p, mode, center);
                }
                let mut v = frame.to_vec();
                v[6] = 200.;
                v[8] = 0.;
                if v[3] > 35. {
                    for q in v[40..296].as_chunks_mut::<16>().0 {
                        if q[10] < 2. {
                            q[2] = 0.
                        }
                    }
                }
                crate::rival::decide(&v, v[30] as u32)
            }
            let out = race(3309, 0, 60, 0, Both, bank);
            assert!(out.locks.iter().all(|&t| t > 0));
            assert_eq!(out.locks.into_iter().max(), Some(2709));
            assert_eq!(out.m1, [6781; 2]);
            assert_eq!(out.post, [0; 2]);
            assert_eq!(out.end, [2; 2]);
        }
        #[test]
        fn rival_progress_stays_private() {
            for seat in 0..2 {
                let mut w = World::variant(3300, 0);
                let mut phases = [Phase::default(), Phase::default()];
                phases[1 - seat].m1 = 1;
                let before = observe(&w, &phases, seat, Both);
                assert_eq!(before[37], 1.);
                phases[1 - seat].traffic[2] = 19;
                phases[1 - seat].history[2].push_back((8, 19));
                let hidden = &mut w.sides[1 - seat];
                hidden.food = [100, 23];
                hidden.deliveries[2] = 100;
                hidden.gathered = [100; 2];
                hidden.target[2] = 4;
                let after = observe(&w, &phases, seat, Both);
                assert!(
                    before
                        .iter()
                        .zip(&after)
                        .all(|(l, r)| l.to_bits() == r.to_bits())
                );
                for center in [true, false] {
                    assert_eq!(
                        action(&before, &phases[seat], Both, center),
                        action(&after, &phases[seat], Both, center)
                    )
                }
            }
        }
        #[test]
        fn window_starts_after_milestone_and_requires_a_new_brood() {
            let mut w = World::variant(3300, 0);
            let s = &mut w.sides[0];
            s.food = [40, 8];
            s.broods = 2;
            s.nursing = 1;
            s.deliveries[0] = 10;
            s.gathered = [0, 10];
            let mut p = Phase::default();
            let mut kinds = [1; 16];
            assert_eq!(p.update(s, 10, &kinds), 0);
            s.broods = 3;
            s.nursing = 0;
            s.gathered[1] += 6;
            for t in [11, 12, 13, 14, 910] {
                s.deliveries[0] += 4;
                assert_eq!(p.update(s, t, &kinds), 0);
            }
            assert_eq!(p.traffic[0], 20);
            s.deliveries[0] += 4;
            assert_eq!(p.update(s, 911, &kinds), 0);
            assert!(s.possible()); // Fourth brood, only in this build.
            p.pending = true;
            s.broods = 4;
            s.gathered[1] -= 1;
            assert_eq!(p.update(s, 1272, &kinds), 0);
            s.gathered[1] += 1;
            assert_eq!(p.update(s, 1273, &kinds), 1);
            kinds[0] = 0;
            assert_eq!(p.update(s, 1274, &kinds), 0);
            s.deliveries[1] = 6;
            s.deliveries[2] = 6;
            assert_eq!(p.update(s, 1275, &kinds), 2);
            kinds[0] = 1;
            assert_eq!(p.update(s, 1810, &kinds), 3);
            assert_eq!(p.update(s, 1811, &kinds), 2);
            assert_eq!(p.update(s, 3075, &kinds), 0);
        }
        #[test]
        fn multiple_deliveries_same_tick_are_one_return_time() {
            let mut w = World::variant(3300, 0);
            let s = &mut w.sides[0];
            s.food = [40, 8];
            s.broods = 2;
            let mut p = Phase::default();
            p.update(s, 1, &[1; 16]);
            p.pending = true;
            s.gathered[1] = 6;
            s.broods = 3;
            for t in [2, 902, 903] {
                s.deliveries[0] += 8;
                assert_eq!(p.update(s, t, &[1; 16]), 0);
            }
            s.deliveries[0] += 1;
            assert_eq!(p.update(s, 904, &[1; 16]), 1);
        }
    }
    pub fn run() {
        let count = std::env::args().nth(1).map_or(64, |s| s.parse().unwrap());
        println!(
            "seed,map,pace,center,mode,sugar,protein,end,c,f,mc,mf,bc,bf,lc,lf,ac,af,pc,pf,rc,rf,pre,npre,post,npost,capc,needc,capf,needf"
        );
        std::thread::scope(|scope| {
            for t in 0..3 {
                scope.spawn(move || {
                    for seed in (3300 + t..3300 + count).step_by(3) {
                        for variant in 0..4 {
                            for pace in [15, 60] {
                                for center in 0..2 {
                                    for mode in [Stop, Plain, Both, OnlyA, OnlyB] {
                                        race(seed, variant, pace, center, mode, action);
                                    }
                                }
                            }
                        }
                    }
                });
            }
        });
    }
}
use engine::{Cmd, Phase};
#[derive(Copy, Clone, Debug, PartialEq)]
enum Mode {
    Stop,
    Plain,
    Both,
    OnlyA,
    OnlyB,
}
use Mode::*;
fn main() {
    engine::run()
}
fn route(s: &[f32], cmd: Cmd) -> Cmd {
    let (x, y, act) = cmd;
    if x < 0
        || act != 0
        || s[40..296]
            .as_chunks::<16>()
            .0
            .iter()
            .any(|p| p[4] != 0. && (p[0] as i32, p[1] as i32) == (x, y))
    {
        return cmd;
    }
    let left = s[27] < 1800.;
    for (x, y) in [
        (250, 300),
        (1250, 300),
        (1800, 900),
        (1800, 1650),
        (1250, 2100),
        (250, 2100),
    ] {
        let local = (y * 2 / 75) * 96 + x * 2 / 75;
        let cell = if left { local } else { 6143 - local };
        if s[704 + cell as usize] == 0. {
            return if left {
                (x, y, 0)
            } else {
                (3600 - x, 2400 - y, 0)
            };
        }
    }
    cmd
}
// Only the filtered frame and this colony's history reach the controller.
fn action(frame: &[f32], p: &Phase, mode: Mode, center: bool) -> Cmd {
    let mut v = frame.to_vec();
    let network = !matches!(mode, Plain | Stop);
    let patches = frame[40..296].as_chunks::<16>().0;
    let tick = frame[30] as u32;
    let wants_a = mode == OnlyA || (mode == Both && center);
    let dir = if v[27] < 1800. { 1 } else { -1 };
    let key = |q: &[f32; 16]| {
        let dx = (q[0] - frame[27]) as i32 * dir;
        let dy = (q[1] - frame[28]) as i32 * dir;
        (-(dx * dx + dy * dy), dx, dy)
    };
    let focus = (0..16)
        .filter(|&i| {
            let q = patches[i];
            q[4] > 0. && q[10] != 0. && q[2] + p.traffic[i] as f32 >= 20.
        })
        .max_by_key(|&i| (p.traffic[i], patches[i][2] as u32, key(&patches[i])));
    if network
        && p.m1 == 0
        && wants_a
        && let Some(i) = focus
    {
        // Keep one rich patch intact if a known substitute exists.
        if patches.iter().enumerate().any(|(j, q)| {
            i != j && q[4] > 0. && q[2] >= 4. && (q[10] >= 2.) == (patches[i][10] >= 2.)
        }) {
            v[42 + 16 * i] = 0.;
        }
    }
    if network && p.m1 != 0 {
        let missing = 6u32.saturating_sub(v[26] as u32 - p.gathered[1]);
        v[8] = (p.broods + 1) as f32;
        v[5] = 20.;
        v[6] = v[4] + missing as f32;
        let a = focus.filter(|_| wants_a);
        // Keep a protein route until the fresh requirement is met. Aim at
        // three unfinished patches when there is no credible single route.
        let mut keep = [false; 16];
        if missing > 0
            && let Some(i) = (0..16)
                .filter(|&i| patches[i][10] >= 2. && patches[i][2] > 0.)
                .max_by_key(|&i| (patches[i][7] as u32, key(&patches[i])))
        {
            keep[i] = true;
        }
        if let Some(i) = a {
            keep[i] = true;
        } else {
            let mut needed = 3usize.saturating_sub(p.traffic.iter().filter(|&&d| d >= 6).count());
            for (i, &k) in keep.iter().enumerate() {
                if k && p.traffic[i] < 6 {
                    needed = needed.saturating_sub(1)
                }
            }
            for _ in 0..needed {
                let Some(i) = (0..16)
                    .filter(|&i| !keep[i] && p.traffic[i] < 6 && patches[i][2] > 0.)
                    .max_by_key(|&i| (p.traffic[i], patches[i][2] as u32 >= 6, key(&patches[i])))
                else {
                    break;
                };
                keep[i] = true;
            }
        }
        for (i, q) in patches.iter().enumerate() {
            if !keep[i] && v[3] > 8. {
                v[42 + 16 * i] = 0.;
            }
            if keep[i] && q[10] >= 2. {
                v[6] = v[4] + 24.;
            }
            if keep[i] && a != Some(i) {
                v[42 + 16 * i] =
                    v[42 + 16 * i].min(6u32.saturating_sub(p.traffic[i]) as f32 + missing as f32);
            }
            if a == Some(i) && (p.first[i] == 0 || tick - p.first[i] < 10 * 30) {
                // Avoid a burst of returns that empties the patch too soon.
                v[42 + 16 * i] = v[42 + 16 * i].min(q[7] * 2.);
            }
        }
    }
    let cmd = rival::decide(&v, tick);
    if center { cmd } else { route(frame, cmd) }
}
