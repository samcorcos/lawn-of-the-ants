//! Backyard exploration at 30 Hz. Only the filtered observation crosses the display boundary.
#[path = "founding.rs"]
mod founding;
#[path = "mix.rs"]
mod mix;
use crate::{
    fog::Fog,
    layout::{self, Site},
};
use founding::Frontier;
pub type Cmd = (i32, i32, u32);
pub const WAIT: Cmd = (-1, -1, 0);
const SLOTS: usize = 16;
const NONE: usize = SLOTS;
const DURATION: u32 = 240;
const GOAL: [u32; 3] = [40, 8, 3];
const HZ: u32 = 30;
const SCALE: i32 = 128;

#[derive(Clone, Copy, PartialEq, Eq)]
struct Point(i32, i32);
impl Point {
    const fn px(x: i32, y: i32) -> Self {
        Self(x * SCALE, y * SCALE)
    }
    fn distance(self, to: Self) -> i32 {
        let x = i64::from(to.0 - self.0);
        let y = i64::from(to.1 - self.1);
        ((x * x + y * y) as u64).isqrt() as i32
    }
}
const LOAD: [u32; 4] = [2, 4, 2, 4];
fn site_point(s: &Site) -> Point {
    Point::px(s.x, s.y)
}
fn pixels(p: Point) -> (i32, i32) {
    // Round half-pixel ties to even for rotational symmetry.
    let round = |u: i32| (u + SCALE / 2 - 1 + (u / SCALE) % 2) / SCALE;
    (round(p.0), round(p.1))
}

#[derive(Clone, Copy)]
struct Ant {
    pos: Point,
    goal: Point,
    facing: Point,
    state: u8,
    route: usize,
    cargo: u32,
    forward: bool,
}
impl Ant {
    fn resting(id: usize, nest: Point) -> Self {
        // Low-discrepancy arrangement around the nest; no floating point in movement.
        const RING: [(i32, i32); 12] = [
            (37, 0),
            (-32, -18),
            (18, 32),
            (0, -37),
            (-18, 32),
            (32, -18),
            (-37, 0),
            (32, 18),
            (-18, -32),
            (0, 37),
            (18, -32),
            (-32, 18),
        ];
        let (dx, dy) = RING[id % 12];
        let mult = if id == 0 {
            0
        } else if id <= 12 {
            2
        } else {
            3
        };
        let p = Point::px(
            nest.0 / SCALE + dx * mult / 2,
            nest.1 / SCALE + dy * mult / 2,
        );
        Self {
            pos: p,
            goal: p,
            facing: Point(dx, dy),
            state: 0,
            route: NONE,
            cargo: 0,
            forward: false,
        }
    }
    fn walk(&mut self, speed: i32) -> bool {
        let step = speed * SCALE / (HZ as i32);
        let len = self.pos.distance(self.goal);
        let dx = self.goal.0 - self.pos.0;
        let dy = self.goal.1 - self.pos.1;
        if len > 0 {
            self.facing = Point(dx, dy);
        }
        if len <= step {
            self.pos = self.goal;
            true
        } else {
            self.pos.0 += dx * step / len;
            self.pos.1 += dy * step / len;
            false
        }
    }
}

const COST: [u32; 2] = [8, 6];

const UPKEEP: u32 = 30 * HZ;

struct Colony {
    frontier: Option<Frontier>,
    nest: Point,
    ants: [Ant; 16],
    fog: Fog,
    seen_nest: bool,
    order: [(i32, i32); SLOTS],
    seen: [bool; SLOTS],
    stock: [u32; SLOTS],
    last: [u32; SLOTS],
    deliveries: [u32; SLOTS],
    n: usize,
    food: [u32; 2],
    gathered: [u32; 2],
    debt: u32,
    hungry: u32,
    discovery: [bool; SLOTS],
    target: [usize; SLOTS],
    scent: [u32; SLOTS],
    nursing: u32,
    broods: u32,
    end: u32,
}
impl Colony {
    fn new(nest: Point) -> Self {
        Self {
            nest,
            frontier: None,
            ants: std::array::from_fn(|i| Ant::resting(i, nest)),
            n: 7,
            fog: Fog::new(),
            seen_nest: false,
            order: [(0, 0); SLOTS],
            seen: [false; SLOTS],
            stock: [0; SLOTS],
            last: [0; SLOTS],
            deliveries: [0; SLOTS],
            food: [24, 0],
            gathered: [0; 2],
            debt: 0,
            hungry: 0,
            discovery: [false; SLOTS],
            target: [0; SLOTS],
            scent: [0; SLOTS],
            nursing: 0,
            broods: 0,
            end: 0,
        }
    }
    fn free(&self) -> usize {
        self.n
            - 1
            - usize::from(self.nursing > 0)
            - self.frontier.as_ref().map_or(0, Frontier::reserved)
            - self.target.iter().sum::<usize>()
    }
    fn steal(&mut self, skip: usize) {
        if let Some(i) = (0..SLOTS)
            .filter(|&i| i != skip && self.target[i] > 0)
            .max_by_key(|&i| (self.target[i], self.order[i]))
        {
            self.target[i] -= 1;
        }
    }
    fn assign(&mut self, i: usize) {
        if !self.seen[i] {
            return;
        }
        if self.free() == 0 {
            self.steal(i);
        }
        if self.free() > 0 {
            self.target[i] += 1;
        }
    }
    fn possible(&self) -> bool {
        self.nursing == 0
            && self.broods < GOAL[2]
            && self.n + 2 <= 16
            && self.food[0] >= COST[0]
            && self.food[1] >= COST[1]
    }
    fn orders(&mut self, (x, y, act): Cmd, sites: &[Site; SLOTS]) {
        let a = &mut self.ants[0];
        if x >= 0 && y >= 0 && a.state < 2 {
            a.state = 1;
            a.goal = Point::px(x.clamp(8, 3592), y.clamp(8, 2392));
            // Unknown terrain never snaps, even on top of hidden food.
            a.route = sites
                .iter()
                .enumerate()
                .filter(|(i, _)| self.seen[*i])
                .map(|(i, site)| (site_point(site).distance(a.goal), i))
                .filter(|(d, _)| *d <= 72 * SCALE)
                .min()
                .map_or(NONE, |(_, i)| i);
            if a.route != NONE {
                a.goal = site_point(&sites[a.route]);
            }
        }
        match act {
            1..=16 => self.assign((act - 1) as usize),
            17..=32 => {
                let t = &mut self.target[(act - 17) as usize];
                *t = t.saturating_sub(1);
            }
            34 | 35 => self.dispatch((act - 34) as usize),
            33 if self.possible() => {
                self.food[0] -= COST[0];
                self.food[1] -= COST[1];
                if self.free() == 0 {
                    self.steal(NONE);
                }
                self.nursing = 12 * HZ + 1;
            }
            _ => {}
        }
    }
    fn away(&self) -> [usize; SLOTS] {
        let mut counts = [0; SLOTS];
        for a in &self.ants[1..self.n] {
            if a.route < SLOTS {
                counts[a.route] += 1;
            }
        }
        counts
    }
    fn step(
        &mut self,
        tick: u32,
        sites: &[Site; SLOTS],
        stock: &mut [u32; SLOTS],
        open: &mut [u32; SLOTS],
    ) {
        for s in &mut self.scent {
            *s = s.saturating_sub(1);
        }
        let hub = self.frontier.as_ref().and_then(Frontier::hub);
        let gathering = self.gather();
        if self.nursing == 12 * HZ + 1 {
            if let Some(a) = self.ants[1..self.n].iter_mut().find(|a| a.state == 0) {
                a.state = 3;
                self.nursing -= 1;
            }
        } else if self.nursing > 0 {
            self.nursing -= 1;
            if self.nursing == 0 {
                let nurse = self.ants[1..self.n]
                    .iter_mut()
                    .find(|a| a.state == 3)
                    .unwrap();
                nurse.state = 0;
                if nurse.forward {
                    for i in self.n..self.n + 2 {
                        self.ants[i] = Ant::resting(i, hub.unwrap());
                        self.ants[i].forward = true;
                    }
                }
                self.broods += 1;
                self.n += 2;
            }
        }
        if !gathering && tick.is_multiple_of(14) && self.nursing <= 12 * HZ {
            let counts = self.away();
            let route = (0..SLOTS)
                .filter(|&i| self.stock[i] > 0 && self.target[i] > counts[i])
                .max_by_key(|&i| (self.target[i] - counts[i], self.order[i]));
            if let Some(i) = route {
                let goal = site_point(&sites[i]);
                let origin = |a: &Ant| if a.forward { hub.unwrap() } else { self.nest };
                if let Some(a) = self.ants[1..self.n]
                    .iter_mut()
                    .filter(|a| a.state == 0)
                    .min_by_key(|a| origin(a).distance(goal))
                {
                    a.state = 1;
                    a.route = i;
                    a.goal = goal;
                    a.pos = origin(a);
                }
            }
        }
        for id in 0..self.n {
            let a = &mut self.ants[id];
            if !matches!(a.state, 1 | 2) {
                continue;
            }
            let r = a.route;
            if a.state == 1
                && r < SLOTS
                && stock[r] > 0
                && open[r] > tick
                && a.pos.distance(a.goal) < 24 * SCALE
            {
                continue;
            }
            if !a.walk(if id == 0 {
                160
            } else {
                104 + (id as i32 % 5) * 2
            }) {
                continue;
            }
            if a.state == 1 {
                if r == NONE {
                    a.state = 0;
                    continue;
                }
                a.cargo = LOAD[sites[r].kind as usize].min(stock[r]);
                stock[r] -= a.cargo;
                if a.cargo > 0 {
                    open[r] = tick + 21;
                }
                a.state = 2;
                a.forward = hub.is_some_and(|h| h.distance(a.pos) < self.nest.distance(a.pos));
                a.goal = if a.forward { hub.unwrap() } else { self.nest };
            } else {
                let delivered = a.cargo;
                let forward = a.forward;
                *a = Ant::resting(id, a.goal);
                a.forward = forward;
                if a.forward {
                    self.frontier.as_mut().unwrap().delivered += delivered;
                }
                if delivered > 0 {
                    self.deliveries[r] += delivered;
                    self.food[sites[r].kind as usize / 2] += delivered;
                    self.gathered[sites[r].kind as usize / 2] += delivered;
                    self.scent[r] = (self.scent[r] + 260).min(1000);
                    if !self.discovery[r] {
                        self.discovery[r] = true;
                        self.assign(r);
                        self.assign(r);
                    }
                }
            }
        }
        self.debt += self.n as u32;
        if self.debt >= UPKEEP {
            self.debt -= UPKEEP;
            self.food[0] = self.food[0].saturating_sub(1);
        }
        if self.food[0] == 0 {
            self.hungry += 1;
        } else {
            self.hungry = 0;
        }
    }
}
pub struct World {
    sides: [Colony; 2],
    sites: [Site; SLOTS],
    stock: [u32; SLOTS],
    open: [u32; SLOTS],
    tie: usize,
    tick: u32,
}

impl World {
    #[cfg(skirmish)]
    pub fn elapsed_ticks(&self) -> u32 {
        self.tick
    }

    pub fn new(seed: u32) -> Self {
        Self::from_layout(seed, layout::NESTS, layout::sites(seed))
    }
    fn from_layout(seed: u32, nests: [(i32, i32); 2], sites: [Site; SLOTS]) -> Self {
        let mut w = Self {
            sides: nests.map(|(x, y)| Colony::new(Point::px(x, y))),
            stock: sites.map(|s| s.stock),
            sites,
            open: [0; SLOTS],
            tie: seed as usize & 1,
            tick: 0,
        };
        w.observe();
        w
    }
    fn observe(&mut self) {
        let homes = self.sides.each_ref().map(|s| pixels(s.nest));
        for (seat, s) in self.sides.iter_mut().enumerate() {
            s.fog.begin();
            let (hx, hy) = homes[seat];
            s.fog.reveal(hx, hy, 375);
            for (id, a) in s.ants[..s.n].iter().enumerate() {
                if id != 0 && (a.state == 0 || a.state == 3) {
                    continue;
                }
                let (x, y) = pixels(a.pos);
                s.fog.reveal(x, y, if id == 0 { 410 } else { 155 });
            }
        }
        // Finish both visibility masks before sampling stock or occupation.
        // A daughter nest can illuminate food beyond the scout's sight.
        if self.sides[0].frontier.is_some() {
            self.survey()
        }
        for (seat, s) in self.sides.iter_mut().enumerate() {
            let (rx, ry) = homes[1 - seat];
            s.seen_nest |= s.fog.visible(rx, ry);
            for (i, site) in self.sites.iter().enumerate() {
                if s.fog.visible(site.x, site.y) {
                    // Break ties in local coordinates, independent of slot shuffle.
                    let dir = if seat == 0 { 1 } else { -1 };
                    s.order[i] = (dir * site.x, dir * site.y);
                    s.seen[i] = true;
                    s.stock[i] = self.stock[i];
                    s.last[i] = self.tick;
                }
            }
        }
    }
    pub fn step(&mut self, x: i32, y: i32, action: u32) {
        let other = if self.tick.is_multiple_of(15) && self.sides[0].end == 0 {
            crate::rival::decide(&self.view(1), self.tick)
        } else {
            WAIT
        };
        self.step_pair((x, y, action), other);
    }
    pub fn step_pair(&mut self, left: Cmd, right: Cmd) {
        if self.sides[0].end != 0 {
            return;
        }
        self.sides[0].orders(left, &self.sites);
        self.sides[1].orders(right, &self.sites);
        self.tick += 1;
        if self.tick.is_multiple_of(3 * HZ) {
            for (i, site) in self.sites.iter().enumerate() {
                if site.kind == 0 {
                    self.stock[i] = (self.stock[i] + 1).min(site.stock);
                }
            }
        }
        let first = self.tie ^ (self.tick as usize & 1);
        for i in [first, 1 - first] {
            self.sides[i].step(self.tick, &self.sites, &mut self.stock, &mut self.open);
        }
        if self.sides[0].frontier.is_some() {
            self.advance_convoys()
        }
        self.observe();
        let (goal, duration) = self.objective();
        let [a, b] = self.sides.each_ref().map(|s| {
            if s.hungry >= 20 * HZ {
                3
            } else if s.broods >= goal[2] && s.food[0] >= goal[0] && s.food[1] >= goal[1] {
                1
            } else if self.tick >= duration * HZ {
                2
            } else {
                0
            }
        });
        let (a, b) = match (a, b) {
            (1, 1) => (5, 5),
            (1, 0 | 2) => (1, 4),
            (0 | 2, 1) => (4, 1),
            (0, 3) => (1, 3),
            (3, 0) => (3, 1),
            _ => (a, b),
        };
        self.sides[0].end = a;
        self.sides[1].end = b;
    }
    fn objective(&self) -> ([u32; 3], u32) {
        if self.sides[0].frontier.is_some() {
            (founding::TARGET, founding::SUNSET)
        } else {
            (GOAL, DURATION)
        }
    }
    pub fn view(&self, seat: usize) -> Vec<f32> {
        let (goal, duration) = self.objective();
        let s = &self.sides[seat];
        let enemy = &self.sides[1 - seat];
        let mut v = vec![0.; 6848];
        let (x, y) = if s.ants[0].state == 0 {
            (-1, -1)
        } else {
            pixels(s.ants[0].goal)
        };
        let (nx, ny) = pixels(s.nest);
        let (ex, ey) = if s.seen_nest {
            pixels(enemy.nest)
        } else {
            (-1, -1)
        };
        v[..33].copy_from_slice(&[
            self.tick as f32 / HZ as f32,
            duration as f32,
            s.end as f32,
            s.food[0] as f32,
            s.food[1] as f32,
            goal[0] as f32,
            goal[1] as f32,
            s.broods as f32,
            goal[2] as f32,
            s.n as f32,
            (UPKEEP - s.debt) as f32 / s.n as f32 / HZ as f32,
            20. - s.hungry as f32 / HZ as f32,
            if s.nursing == 0 {
                0.
            } else if s.nursing > 12 * HZ {
                1.
            } else {
                2.
            },
            s.nursing.min(12 * HZ) as f32 / HZ as f32,
            12.,
            COST[0] as f32,
            COST[1] as f32,
            s.possible() as u8 as f32,
            x as f32,
            y as f32,
            if s.frontier.is_some() { 5. } else { 4. },
            seat as f32,
            0.,
            s.n as f32 * 2.,
            s.free() as f32,
            s.gathered[0] as f32,
            s.gathered[1] as f32,
            nx as f32,
            ny as f32,
            s.fog.fraction(),
            self.tick as f32,
            ex as f32,
            ey as f32,
        ]);
        let away = s.away();
        for (i, site) in self.sites.iter().enumerate() {
            if !s.seen[i] {
                continue;
            }
            let off = 40 + i * 16;
            v[off..off + 15].copy_from_slice(&[
                site.x as f32,
                site.y as f32,
                s.stock[i] as f32,
                site.stock as f32,
                1.,
                s.target[i] as f32,
                away[i] as f32,
                LOAD[site.kind as usize] as f32,
                s.scent[i] as f32 / 1000.,
                s.last[i] as f32 / HZ as f32,
                site.kind as f32,
                s.fog.visible(site.x, site.y) as u8 as f32,
                s.deliveries[i] as f32,
                0.,
                s.discovery[i] as u8 as f32,
            ]);
        }
        let mut visible_worker = 0;
        for (side, group) in [s, enemy].into_iter().enumerate() {
            for (id, a) in group.ants[..group.n].iter().enumerate() {
                let (x, y) = pixels(a.pos);
                if side == 1 {
                    // Skirmish reports surface contacts only. Filter before
                    // counting rivals, estimating pressure or packing slots.
                    if (cfg!(skirmish) && a.state == 3) || !s.fog.visible(x, y) {
                        continue;
                    }
                    v[33] += 1.;
                    for (i, site) in self.sites.iter().enumerate() {
                        if s.seen[i] && a.pos.distance(site_point(site)) <= 150 * SCALE {
                            v[40 + 16 * i + 13] += 1.;
                        }
                    }
                }
                // Keep slot 0 for the scout. Pack visible enemy workers so
                // an individual cannot disclose hidden brood counts.
                let slot = if side == 1 && id != 0 {
                    visible_worker += 1;
                    visible_worker
                } else {
                    id
                };
                let off = 296 + 128 * side + 8 * slot;
                if side == 0 && a.forward {
                    v[off + 7] = 1.;
                }
                v[off..off + 7].copy_from_slice(&[
                    x as f32,
                    y as f32,
                    (a.facing.1 as f32).atan2(a.facing.0 as f32),
                    a.cargo as f32,
                    if side == 0 && a.route < SLOTS {
                        a.route as f32
                    } else {
                        -1.
                    },
                    a.state as f32,
                    1.,
                ]);
            }
        }
        if let Some(f) = &s.frontier {
            f.write(s, &mut v)
        }
        s.fog.write(&mut v[704..]);
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn first_haul_must_reach_the_nest_before_recruitment() {
        let mut w = World::new(12);
        let i = w.sides[0].seen.iter().position(|&v| v).unwrap();
        let site = w.sites[i];
        w.step_pair((site.x, site.y, 0), WAIT);
        for _ in 0..150 {
            if w.sides[0].ants[0].state == 2 {
                break;
            }
            w.step_pair(WAIT, WAIT);
        }
        assert_eq!(w.sides[0].ants[0].cargo, 2);
        assert_eq!(w.sides[0].gathered, [0, 0]);
        assert_eq!(w.sides[0].target[i], 0);
        for _ in 0..150 {
            // Trying to retarget while carrying must not discard the return.
            if w.sides[0].ants[0].state == 0 {
                break;
            }
            w.step_pair((3000, 1300, 0), WAIT);
        }
        assert_eq!(w.sides[0].gathered, [2, 0]);
        assert_eq!(w.sides[0].deliveries[i], 2);
        assert_eq!(w.sides[0].target[i], 2);
    }
    #[test]
    fn shared_pickup_cannot_duplicate_the_last_load() {
        let mut winners = [0; 2];
        for priority in 0..2 {
            let mut w = World::new(2);
            w.tie = priority;
            let i = w.sites.iter().position(|p| p.kind == 1).unwrap();
            w.stock[i] = 4;
            for s in &mut w.sides {
                let a = &mut s.ants[0];
                a.pos = site_point(&w.sites[i]);
                a.goal = a.pos;
                a.state = 1;
                a.route = i;
            }
            w.step_pair(WAIT, WAIT);
            assert_eq!(w.stock[i], 0);
            let loads = w.sides.each_ref().map(|s| s.ants[0].cargo);
            assert_eq!(loads[0] + loads[1], 4);
            for seat in 0..2 {
                winners[seat] += loads[seat];
            }
        }
        winners.sort();
        assert_eq!(winners, [4, 4]);
    }
    #[test]
    fn assignment_uses_last_sighting_until_a_worker_gets_close() {
        let mut w = World::new(51);
        let i = w.sites.iter().position(|p| p.kind == 1).unwrap();
        w.sides[0].seen[i] = true;
        w.sides[0].stock[i] = 4;
        w.stock[i] = 0;
        w.step_pair((-1, -1, i as u32 + 1), WAIT);
        for _ in 1..14 {
            w.step_pair(WAIT, WAIT);
        }
        assert_eq!(w.sides[0].away()[i], 1);
        assert_eq!(w.view(0)[42 + 16 * i], 4.);
        for _ in 0..900 {
            w.step_pair(WAIT, WAIT);
            if w.sides[0].stock[i] == 0 {
                break;
            }
        }
        assert_eq!(w.sides[0].stock[i], 0);
        assert_eq!(w.sides[0].gathered, [0, 0]);
    }
    #[cfg(skirmish)]
    #[test]
    fn underground_nurse_is_private_even_under_the_rival_scout() {
        for seat in 0..2 {
            let mut w = World::expedition(7);
            let enemy = 1 - seat;
            let nest = w.sides[enemy].nest;
            w.sides[seat].ants[0].pos = nest;
            w.sides[enemy].food = [24, 6];
            // Put a known patch under the entrance to exercise pressure as
            // well as contact counts and the packed worker slots.
            (w.sites[0].x, w.sites[0].y) = pixels(nest);
            let mut orders = [WAIT; 2];
            orders[enemy] = (-1, -1, 33);
            w.step_pair(orders[0], orders[1]);

            let own = w.view(enemy);
            let seen = w.view(seat);
            assert_eq!(own[304 + 5], 3.); // First worker is nursing.
            assert_eq!(seen[40 + 11], 1.);
            assert_eq!(seen[33], 6.);
            assert_eq!(seen[40 + 13], 6.);
            assert_eq!(&seen[424..426], &own[296..298]); // Scout retains slot zero.
            assert_eq!(&seen[432..434], &own[312..314]); // No nurse-shaped gap.
            assert!(
                seen[424..472]
                    .as_chunks::<8>()
                    .0
                    .iter()
                    .all(|a| a[6] == 1. && a[5] != 3.)
            );
            assert!(seen[472..552].iter().all(|&v| v == 0.));
        }
    }
    #[test]
    fn nursing_locks_one_worker_and_consumes_both_resources() {
        let mut w = World::new(42);
        w.sides[0].food = [24, 6];
        w.step_pair((-1, -1, 33), WAIT);
        let s = &w.sides[0];
        assert_eq!(s.food, [16, 0]);
        assert_eq!(s.free(), 5);
        assert_eq!(s.nursing, 12 * HZ);
        for _ in 0..12 * HZ {
            w.step_pair((-1, -1, 33), WAIT);
        }
        let s = &w.sides[0];
        assert_eq!((s.broods, s.n, s.free()), (1, 9, 8));
    }
}

#[cfg(test)]
#[path = "parity.rs"]
mod parity;
