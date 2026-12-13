//! One public action every two seconds. Only the experiment harness selects
//! the contact mask. This planner never sees the mask, seed or opponent plan.
//!
//! The opening surveys from the near flank toward the far one. Early fixed
//! parties can leave as soon as their own site is charted. Provisioned parties
//! wait for both bills plus four sugar. The same worker allocator and emergency
//! scout carry apply throughout. A parked scout holds the center after the
//! survey except for food emergencies and searches for missing protein.
//!
//! Mobile and parked use the same reserve rule. A filtered worker within
//! 145 px counts as pressure for up to six seconds. A passing forager may look
//! like a guard. Two spare workers cannot overcome every opposing party.
//! Once paid, a site can stay contested to dusk. The planner has no access to
//! the blocking flag, incoming rivals' destinations, nurses or private clocks.
use crate::{Cmd, Order, Pixel, View};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Plan {
    Mobile,
    Parked,
    Fixed {
        parties: [u8; 3],
        sites: [usize; 3],
        provision_first: bool,
    },
}

impl Plan {
    pub fn slug(self) -> String {
        match self {
            Self::Mobile => "mobile".into(),
            Self::Parked => "parked".into(),
            Self::Fixed {
                parties: [a, b, c],
                sites: [i, j, k],
                provision_first,
            } => format!(
                "{a}{b}{c}-{i}{j}{k}-{}",
                if provision_first { "fed" } else { "early" }
            ),
        }
    }
}

pub fn fixed_plans() -> Vec<Plan> {
    let mut plans = Vec::new();
    for parties in [[5, 0, 0], [6, 0, 0], [3, 3, 0], [2, 2, 0], [2, 2, 2]] {
        for sites in [
            [0, 1, 2],
            [0, 2, 1],
            [1, 0, 2],
            [1, 2, 0],
            [2, 0, 1],
            [2, 1, 0],
        ] {
            for provision_first in [false, true] {
                plans.push(Plan::Fixed {
                    parties,
                    sites,
                    provision_first,
                });
            }
        }
    }
    plans
}

fn distance(a: Pixel, b: Pixel) -> i32 {
    ((a.0 - b.0).pow(2) + (a.1 - b.1).pow(2)).isqrt()
}

#[cfg(all(test, frontier_signals))]
#[path = "signals.rs"]
mod signals;

#[cfg_attr(all(test, frontier_signals), derive(Clone))]
pub struct Policy {
    #[cfg(all(test, frontier_signals))]
    focus: Option<signals::Focus>,
    plan: Plan,
    // Own ground and food commands. A returning scout must not be retargeted.
    destination: Option<Pixel>,
    last_visit: [u32; 3],
    // Filtered workers near each marker, never hidden nurses or enemy points.
    reports: [(u8, u32); 3],
    provisioned: bool,
}

impl Policy {
    pub fn new(plan: Plan) -> Self {
        Self {
            #[cfg(all(test, frontier_signals))]
            focus: None,
            plan,
            destination: None,
            last_visit: [0; 3],
            reports: [(0, 0); 3],
            provisioned: false,
        }
    }

    fn observe(&mut self, v: &View) -> [u8; 3] {
        if !v.scout_busy || v.scout_returning {
            self.destination = None;
        }
        for (i, &pos) in v.sites.iter().enumerate() {
            if distance(v.scout, pos) < 90 {
                self.last_visit[i] = v.tick;
            }
        }
        if matches!(self.plan, Plan::Fixed { .. }) {
            return [0; 3];
        }
        let mut seen = [0; 3];
        for &ant in v.enemy[1..].iter().flatten() {
            let i = (0..3).min_by_key(|&i| distance(ant, v.sites[i])).unwrap();
            if distance(ant, v.sites[i]) <= 145 {
                seen[i] += 1;
            }
        }
        for (i, r) in self.reports.iter_mut().enumerate() {
            if seen[i] > 0 {
                *r = (seen[i], v.tick);
            } else if v.tick >= r.1 + 180 {
                *r = (0, 0);
            }
        }
        self.reports.map(|r| r.0)
    }

    // Every fixed party has a predeclared route and payment order. A banked
    // site's party reinforces the first unfinished destination in that order.
    // No contact signal or knowledge of the rival's funding can alter this.
    fn intentions(&mut self, v: &View, pressure: [u8; 3]) -> ([usize; 3], [u8; 3]) {
        #[cfg(all(test, frontier_signals))]
        if let Some(focus) = self.focus.as_mut() {
            return focus.intentions(v, pressure, self.provisioned);
        }
        let mut desired = [0; 3];
        if let Plan::Fixed {
            parties,
            sites,
            provision_first,
        } = self.plan
        {
            if (!provision_first || self.provisioned)
                && let Some(&next) = sites.iter().find(|&&i| v.ticks[i] < 360)
            {
                for (i, n) in sites.into_iter().zip(parties) {
                    desired[if v.ticks[i] == 360 { next } else { i }] += n;
                }
            }
            return (sites, desired);
        }
        // Two pairs leave two foragers in reserve. Prefer nearby uncontested
        // ground before payment. Protect a paid clock, especially near hatch.
        let mut sites = [0, 1, 2];
        sites.sort_by_key(|&i| {
            distance(v.home, v.sites[i]) / 10 + 45 * i32::from(pressure[i])
                - 150 * i32::from(v.paid[i])
                - i32::from(v.ticks[i])
        });
        let banked = v.ticks.iter().filter(|&&t| t == 360).count();
        // Guard one area while at least two foragers race for the first
        // protein. A second pair may depart once that first bill is covered.
        let waiting = !v.paid.contains(&true) && v.food[1] < 6;
        let mut spare = 2;
        for &i in sites
            .iter()
            .filter(|&&i| v.ticks[i] < 360 && v.charted[i])
            .take(if waiting {
                1
            } else {
                2_usize.saturating_sub(banked)
            })
        {
            let extra = spare.min(pressure[i]);
            desired[i] = 2 + extra;
            spare -= extra;
        }
        (sites, desired)
    }

    fn scout(&mut self, v: &View, dst: Pixel) -> Option<Cmd> {
        if v.scout_returning
            || self.destination == Some(dst)
            || dst == v.scout && v.sites.contains(&dst)
        {
            return None;
        }
        self.destination = Some(dst);
        Some(Cmd::Scout(dst))
    }

    pub fn decide(&mut self, v: &View) -> Cmd {
        if !v.tick.is_multiple_of(60) || v.tick >= 9000 {
            return Cmd::Wait;
        }
        let pressure = self.observe(v);
        let bills = 2_u32.saturating_sub(v.paid.iter().filter(|&&p| p).count() as u32);
        let sugar = 8 * bills;
        let protein = 6 * bills;
        self.provisioned |= v.food[0] >= sugar + 4 && v.food[1] >= protein;
        let (sites, desired) = self.intentions(v, pressure);
        let mut assigned = [0_u8; 3];
        for &order in &v.orders {
            if let Order::Site(i) = order {
                assigned[i] += 1;
            }
        }
        let idle = 6 - assigned.iter().sum::<u8>();
        if v.food[0] >= 8 && v.food[1] >= 6 {
            for i in sites {
                if desired[i] < 2 || v.paid[i] {
                    continue;
                }
                if v.residents[i].count_ones() >= 2 {
                    return Cmd::Start(i);
                }
                if matches!(self.plan, Plan::Fixed { .. }) {
                    break;
                }
            }
        }
        // The same navigation policy surveys the near shelter, middle and
        // far shelter before holding or patrolling. Only march on charted cells.
        let home_order = if v.home.1 <= 1200 {
            [0, 1, 2]
        } else {
            [2, 1, 0]
        };
        let uncharted = home_order.into_iter().find(|&i| !v.charted[i]);
        let need_protein = v.food[1] < protein;
        let need_sugar = v.food[0] < sugar + 6;
        let safety = v.food[0] <= 5;
        let food = |kind: usize, origin: Pixel| {
            v.patches
                .iter()
                .enumerate()
                .filter_map(|(i, p)| {
                    let p = (*p)?;
                    if p.stock == 0 || usize::from(p.kind >= 2) != kind {
                        return None;
                    }
                    let load = if p.kind % 2 == 0 { 2 } else { 4 };
                    let cost = distance(origin, p.pos)
                        + distance(v.home, p.pos)
                        + i32::from(v.targets[i]) * 75;
                    let key = (cost / load.min(p.stock as i32), p.pos);
                    Some((key, i, p.pos))
                })
                .min()
        };
        // A full deployment still has a way to pay. The scout carries missing
        // stores personally, even if that means abandoning surveillance.
        let scarce = if safety {
            Some(0)
        } else if need_protein && idle < 2 {
            Some(1)
        } else if need_sugar && idle == 0 {
            Some(0)
        } else {
            None
        };
        if let Some(kind) = scarce
            && let Some((_, _, pos)) = food(kind, v.scout)
            && let Some(cmd) = self.scout(v, pos)
        {
            return cmd;
        }
        if let Some(i) = uncharted
            && self.destination.is_none()
            && let Some(cmd) = self.scout(v, v.sites[i])
        {
            return cmd;
        }
        for i in sites {
            if desired[i] <= assigned[i] || !v.charted[i] {
                continue;
            }
            let mut candidates = [0, 1, 2, 3, 4, 5];
            // Send the shortest actual trip. A carrier must deposit first.
            candidates.sort_by_key(|&j| {
                let eta = if v.loaded[j] {
                    distance(v.workers[j], v.home) + distance(v.home, v.sites[i])
                } else {
                    distance(v.workers[j], v.sites[i])
                };
                (eta, j)
            });
            let mut mask = 0;
            let mut remaining = assigned;
            for j in candidates {
                if let Order::Site(from) = v.orders[j] {
                    if remaining[from] <= desired[from] || v.nurse[from] == (j + 1) as u8 {
                        continue;
                    }
                    remaining[from] -= 1;
                }
                mask |= 1_u8 << j;
                remaining[i] += 1;
                if remaining[i] >= desired[i] {
                    break;
                }
            }
            if mask != 0 {
                return Cmd::Deploy(mask, i);
            }
        }
        // Retain extra guards on active clocks. Release a paid-off party if
        // no current destination needs its labor and provisions are scarce.
        if need_protein || need_sugar {
            for i in sites {
                if v.ticks[i] == 360 && assigned[i] > 0 {
                    let mut mask = 0;
                    for (j, &o) in v.orders.iter().enumerate() {
                        if o == Order::Site(i) {
                            mask |= 1 << j;
                        }
                    }
                    return Cmd::Return(mask);
                }
            }
        }
        // Keep one clover line while the remaining workers find protein.
        if idle > 0 {
            let mut crews = [0_u8; 2];
            for (i, p) in v.patches.iter().enumerate() {
                if let Some(p) = p
                    && p.stock > 0
                {
                    crews[usize::from(p.kind >= 2)] += v.targets[i];
                }
            }
            let food_kind = if safety || crews[0] == 0 && (idle > 1 || !need_protein) {
                0
            } else if need_protein && crews[1] < idle {
                1
            } else if need_sugar && crews[0] < idle {
                0
            } else {
                2
            };
            if food_kind < 2
                && let Some((_, i, _)) = food(food_kind, v.home)
                && v.targets[i] < idle
            {
                let total = v.targets.iter().sum::<u8>();
                if total >= idle && crews.iter().sum::<u8>() < idle {
                    // Adding to a full roster steals from the largest route,
                    // which need not be the depleted one.
                    if let Some(r) = (0..16)
                        .find(|&r| v.targets[r] > 0 && v.patches[r].is_some_and(|p| p.stock == 0))
                    {
                        return Cmd::Remove(r);
                    }
                }
                if total < idle || crews[food_kind] == 0 || safety || food_kind == 1 && crews[0] > 1
                {
                    return Cmd::Add(i);
                }
            }
        }
        if v.scout_busy || self.destination.is_some() {
            return Cmd::Wait;
        }
        if let Some(i) = uncharted {
            return self.scout(v, v.sites[i]).unwrap_or(Cmd::Wait);
        }
        // Search beyond the three markers when a necessary supply is
        // unknown or depleted. Skip surveyed food to avoid snapping.
        if need_protein && food(1, v.home).is_none() {
            let north = if v.home.1 < 1200 { 200 } else { 2200 };
            let edges = [(1800, north), (1800, 2400 - north), (v.home.0, 1200)];
            let pos = edges.into_iter().find(|&p| {
                distance(v.scout, p) > 90
                    && v.patches.iter().flatten().all(|q| distance(p, q.pos) > 72)
            });
            if let Some(p) = pos {
                return self.scout(v, p).unwrap_or(Cmd::Wait);
            }
        }
        let goal = if self.plan == Plan::Mobile {
            home_order
                .into_iter()
                .min_by_key(|&i| self.last_visit[i])
                .unwrap()
        } else {
            1
        };
        self.scout(v, v.sites[goal]).unwrap_or(Cmd::Wait)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Patch;

    fn charted() -> View {
        let home = (600, 690);
        View {
            tick: 600,
            seat: 0,
            home,
            scout: (1800, 1200),
            scout_loaded: false,
            scout_busy: false,
            scout_returning: false,
            workers: [home; 6],
            loaded: [false; 6],
            orders: [Order::Food; 6],
            food: [24, 12],
            patches: [None; 16],
            targets: [0; 16],
            sites: crate::vision::sites(560),
            charted: [true; 3],
            visible: [false, true, false],
            residents: [0; 3],
            paid: [false; 3],
            ticks: [0; 3],
            nurse: [0; 3],
            enemy: [None; 7],
        }
    }

    #[test]
    fn fixed_controls_are_unique_and_ignore_all_contacts() {
        let plans = fixed_plans();
        let slugs = plans
            .iter()
            .map(|p| p.slug())
            .collect::<std::collections::BTreeSet<_>>();
        assert_eq!(slugs.len(), 60);
        for plan in plans {
            let mut v = charted();
            let a = Policy::new(plan).decide(&v);
            v.enemy.fill(Some(v.sites[1]));
            assert_eq!(a, Policy::new(plan).decide(&v));
            let Plan::Fixed { parties, sites, .. } = plan else {
                unreachable!()
            };
            assert_eq!(a, Cmd::Deploy((1 << parties[0]) - 1, sites[0]));
        }
    }

    #[test]
    fn funding_and_deployment_are_separate_and_in_fixed_order() {
        let plan = Plan::Fixed {
            parties: [3, 3, 0],
            sites: [0, 1, 2],
            provision_first: true,
        };
        let mut v = charted();
        let mut p = Policy::new(plan);
        v.food[1] = 11;
        assert!(!matches!(p.decide(&v), Cmd::Deploy(..)));
        v.tick += 60;
        v.food[1] = 12;
        assert_eq!(p.decide(&v), Cmd::Deploy(7, 0));
        v.orders[..3].fill(Order::Site(0));
        v.tick += 60;
        assert_eq!(p.decide(&v), Cmd::Deploy(56, 1));
        v.orders[3..].fill(Order::Site(1));
        v.residents[1] = 56;
        v.tick += 60;
        assert_eq!(p.decide(&v), Cmd::Wait);
        v.residents[0] = 7;
        v.tick += 60;
        assert_eq!(p.decide(&v), Cmd::Start(0));
        v.paid[0] = true;
        v.food = [16, 6];
        v.tick += 60;
        assert_eq!(p.decide(&v), Cmd::Start(1));
        v.paid[1] = true;
        v.ticks[0] = 360;
        v.food = [8, 0];
        v.tick += 360;
        assert_eq!(p.decide(&v), Cmd::Deploy(7, 1));
    }

    #[test]
    fn only_seen_workers_draw_a_reserve_and_reports_expire() {
        let mut v = charted();
        v.paid = [true, true, false];
        v.nurse = [1, 3, 0];
        v.residents = [3, 12, 0];
        v.enemy[0] = Some(v.sites[0]);
        for i in 0..4 {
            v.orders[i] = Order::Site(i / 2);
            v.workers[i] = v.sites[i / 2];
        }
        let mut p = Policy::new(Plan::Mobile);
        assert!(!matches!(p.decide(&v), Cmd::Deploy(..)));
        for site in [0, 1] {
            let mut p = Policy::new(Plan::Mobile);
            v.enemy[1] = Some(v.sites[site]);
            v.tick = 600;
            assert_eq!(p.decide(&v), Cmd::Deploy(16, site));
            v.enemy[1] = None;
            v.tick += 120;
            assert_eq!(p.decide(&v), Cmd::Deploy(16, site));
            v.tick += 60;
            assert!(!matches!(p.decide(&v), Cmd::Deploy(..)));
        }
    }

    #[test]
    fn no_off_cadence_or_uncharted_orders() {
        let mut v = charted();
        for plan in fixed_plans()
            .into_iter()
            .chain([Plan::Mobile, Plan::Parked])
        {
            v.tick = 601;
            let mut p = Policy::new(plan);
            assert_eq!(p.decide(&v), Cmd::Wait);
            v.tick = 9000;
            assert_eq!(p.decide(&v), Cmd::Wait);
            v.tick = 0;
            v.charted = [false; 3];
            assert_eq!(p.decide(&v), Cmd::Scout(v.sites[0]));
        }
    }

    #[test]
    fn scout_rescues_full_dispatch_and_can_retry_after_empty_return() {
        let mut v = charted();
        v.orders.fill(Order::Site(0));
        v.food = [4, 0];
        v.patches[5] = Some(Patch {
            pos: (760, 710),
            kind: 0,
            stock: 14,
            last: v.tick,
        });
        let mut p = Policy::new(Plan::Fixed {
            parties: [6, 0, 0],
            sites: [0, 1, 2],
            provision_first: false,
        });
        let rescue = Cmd::Scout((760, 710));
        assert_eq!(p.decide(&v), rescue);
        v.tick += 60;
        v.scout_busy = true;
        v.scout_returning = true;
        assert_eq!(p.decide(&v), Cmd::Wait);
        v.tick += 60;
        v.scout_busy = false;
        v.scout_returning = false;
        v.scout = v.home;
        assert_eq!(p.decide(&v), rescue);
    }
}
