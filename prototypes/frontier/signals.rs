//! Opt-in tuning diagnostic. Each pair has one map, seat and reflection.
//! World and opponent state are only available to the offline evaluator.
use super::{Plan, Policy, fixed_plans};
use crate::{Cmd, Mask, View, World};

#[derive(Clone, Default)]
pub(super) struct Focus {
    target: Option<usize>,
    diverted: bool,
}

impl Focus {
    // Keep Mobile's survey and foraging. Concentrate on the far shelter
    // after charting it. Divert at most once per hatch before paying.
    pub(super) fn intentions(
        &mut self,
        v: &View,
        pressure: [u8; 3],
        provisioned: bool,
    ) -> ([usize; 3], [u8; 3]) {
        let mut order = if v.home.1 <= 1200 {
            [2, 1, 0]
        } else {
            [0, 1, 2]
        };
        if self.target.is_some_and(|i| v.ticks[i] == 360) {
            *self = Self::default();
        }
        let mut i = *self
            .target
            .get_or_insert_with(|| order.into_iter().find(|&k| v.ticks[k] < 360).unwrap());
        if !self.diverted
            && !v.paid[i]
            && pressure[i] >= 5
            && let Some(other) = order
                .into_iter()
                .find(|&k| k != i && v.charted[k] && v.ticks[k] < 360 && pressure[k] < 4)
        {
            self.target = Some(other);
            i = other;
            self.diverted = true;
        }
        order.sort_by_key(|&k| k != i);
        let mut want = [0; 3];
        let funded = provisioned && (v.paid[i] || v.food[1] >= 6) && v.food[0] >= 12;
        want[i] = 5 + u8::from(funded && pressure[1] > 0);
        let next = order[1];
        if v.paid[i] && !v.ticks.contains(&360) && v.charted[next] {
            let keep = 2 + u8::from(pressure[i] > 0);
            want[next] = want[i] - keep;
            want[i] = keep;
        }
        (order, want)
    }
}

#[derive(Clone)]
struct Game {
    world: World,
    seat: usize,
    actors: [Policy; 2],
    mask: Mask,
}

impl Game {
    fn pair(map: u32, d: i32, seat: usize, mirror: bool, focus: bool) -> [Self; 2] {
        assert!(map < 32);
        // Frozen winners from the ordinary Mobile + Parked tuning matrix.
        let opening = match d {
            360 | 560 => Plan::Fixed {
                parties: [5, 0, 0],
                sites: [0, 1, 2],
                provision_first: false,
            },
            760 => Plan::Fixed {
                parties: [2, 2, 2],
                sites: [1, 0, 2],
                provision_first: true,
            },
            _ => unreachable!(),
        };
        [Plan::Mobile, Plan::Parked].map(|rival| {
            let mut actors = [Policy::new(rival), Policy::new(rival)];
            actors[seat] = Policy::new(if focus { Plan::Mobile } else { opening });
            actors[seat].focus = focus.then(Focus::default);
            Self {
                world: World::new(map, d, mirror, true),
                seat,
                actors,
                mask: Mask::Blind,
            }
        })
    }

    fn view(&self, mask: Mask) -> View {
        self.world.view(self.seat, mask)
    }

    // One decision interval, optionally substituting a single direct order.
    fn advance(&mut self, direct: Option<Cmd>) -> (Cmd, Option<u32>) {
        let mut orders = [0, 1].map(|k| {
            self.actors[k].decide(&self.world.view(
                k,
                if k == self.seat {
                    self.mask
                } else {
                    Mask::Live
                },
            ))
        });
        if let Some(cmd) = direct {
            orders[self.seat] = cmd
        }
        for i in 0..60 {
            let end = self
                .world
                .step(if i == 0 { orders } else { [Cmd::Wait; 2] });
            if let Some(w) = end {
                let score = 1 + if self.seat == 0 { w } else { -w };
                return (orders[self.seat], Some(score as u32));
            }
        }
        (orders[self.seat], None)
    }

    fn finish(mut self, mut direct: Option<Cmd>) -> (u32, u32, bool) {
        let mut before = None;
        loop {
            if self.world.tick == 7200 {
                before = Some(self.world.nursery.ticks);
            }
            if let Some(score) = self.advance(direct.take()).1 {
                let end = self.world.nursery.ticks;
                let frozen = self.world.tick == 9000
                    && before == Some(end)
                    && end
                        .iter()
                        .all(|row| row.iter().filter(|&&t| t == 360).count() == 1);
                return (score, self.world.tick, frozen);
            }
        }
    }

    fn fork(&self, switch: Option<Plan>) -> Self {
        let mut g = self.clone();
        if let Some(p) = switch {
            assert!(matches!(p, Plan::Fixed { .. }));
            g.actors[g.seat].plan = p;
            g.actors[g.seat].focus = None;
        }
        g
    }
}

fn advance_both(pair: &mut [Game; 2]) -> bool {
    let [(a, x), (b, y)] = pair.each_mut().map(|g| g.advance(None));
    assert_eq!(a, b);
    x.is_none() && y.is_none()
}

// Scores doubled, summed across both opponents. An oracle selecting a
// different continuation for each rival cannot score more than four.
fn bounds(pair: &[Game; 2], menu: &[Plan]) -> [u32; 3] {
    let mut best = [0; 2];
    let mut joint = 0;
    let mut unchanged = 0;
    for change in std::iter::once(None).chain(menu.iter().copied().map(Some)) {
        let scores = pair.each_ref().map(|g| g.fork(change).finish(None).0);
        let total = scores[0] + scores[1];
        if change.is_none() {
            unchanged = total;
        }
        joint = joint.max(total);
        best = [0, 1].map(|k| best[k].max(scores[k]));
        if joint == 4 {
            break;
        }
    }
    [unchanged, joint, best[0] + best[1]]
}

fn first_report(mut pair: [Game; 2], menu: &[Plan]) -> Option<[u32; 3]> {
    loop {
        if pair[0].view(Mask::Blind) != pair[1].view(Mask::Blind) {
            return None;
        }
        if pair[0].view(Mask::Live).enemy != pair[1].view(Mask::Live).enemy {
            return Some(bounds(&pair, menu));
        }
        if !advance_both(&mut pair) {
            return None;
        }
    }
}

#[test]
fn tune_only() {
    let mut menu = fixed_plans();
    menu.retain(|p| {
        matches!(
            p,
            Plan::Fixed {
                provision_first: false,
                ..
            }
        )
    });
    assert_eq!(menu.len(), 30);
    let mut grand = [[0u32; 7]; 2];
    for d in [360, 560, 760] {
        for (index, focus) in [false, true].into_iter().enumerate() {
            let mut row = [0; 7];
            for map in 0..32 {
                for seat in 0..2 {
                    for mirror in [false, true] {
                        let pair = Game::pair(map, d, seat, mirror, focus);
                        for game in &pair {
                            for (k, mask) in [Mask::Live, Mask::NoScout, Mask::Blind]
                                .into_iter()
                                .enumerate()
                            {
                                let (score, _, freeze) = Game {
                                    mask,
                                    ..game.clone()
                                }
                                .finish(None);
                                row[k] += score;
                                row[3] += u32::from(k == 0 && freeze);
                            }
                        }
                        if let Some([stay, joint, oracle]) = first_report(pair, &menu) {
                            assert_eq!(
                                joint, oracle,
                                "map {map} d {d} seat {seat} mirror {mirror} focus {focus}"
                            );
                            row[4] += 1;
                            row[5] += stay;
                            row[6] += joint;
                        }
                    }
                }
            }
            println!("focus={focus} d={d} live,no_scout,blind,freezes,pairs,stay,shared={row:?}");
            for (out, n) in grand[index].iter_mut().zip(row) {
                *out += n;
            }
        }
    }
    assert_eq!(
        grand,
        [
            [1163, 1163, 1163, 12, 384, 1163, 1466],
            [1440, 1440, 1440, 0, 382, 1432, 1528]
        ]
    );
}

#[test]
fn one_order_beats_the_menu() {
    let mut pair = Game::pair(23, 760, 1, false, false);
    for tick in (0..=1260).step_by(60) {
        assert_eq!(pair[0].view(Mask::NoScout), pair[1].view(Mask::NoScout));
        if tick < 1260 {
            assert!(advance_both(&mut pair));
        }
    }
    let enemy = pair.each_ref().map(|g| g.view(Mask::Live).enemy);
    assert_eq!(enemy.map(|e| e[0]), [Some((1800, 880)), Some((1800, 1200))]);
    let menu = fixed_plans();
    assert_eq!(bounds(&pair, &menu), [2, 2, 4]);
    let switch = |slug: &str| {
        let plan = menu.iter().find(|p| p.slug() == slug).unwrap();
        pair.each_ref().map(|g| g.fork(Some(*plan)).finish(None).0)
    };
    assert_eq!(switch("500-102-early"), [2, 0]);
    assert_eq!(switch("330-102-early"), [0, 2]);
    // Both focal copies would wait. Substitution leaves no spurious
    // scout target in policy memory.
    assert_eq!(
        pair.each_ref().map(|g| g.clone().advance(None).0),
        [Cmd::Wait; 2]
    );
    let result = pair.map(|g| g.finish(Some(Cmd::Deploy(51, 2))));
    println!("Deploy(51,2), then resume: {result:?}");
    assert_eq!(result, [(2, 2318, false); 2]);
}
