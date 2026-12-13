//! Grass campaign, deterministic 30 Hz. Floating point only crosses the presentation boundary.
const HZ: u32 = 30;
const SCALE: i32 = 256;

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
const NESTS: [Point; 2] = [Point::px(390, 403), Point::px(810, 403)];
const SITES: [Point; 4] = [
    Point::px(600, 146),
    Point::px(600, 645),
    Point::px(170, 266),
    Point::px(1030, 540),
];
const LOAD: [u32; 4] = [2, 3, 2, 2];

#[derive(Clone, Copy)]
struct Ant {
    pos: Point,
    goal: Point,
    facing: Point,
    state: u8,
    route: usize,
    cargo: u32,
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
            route: 4,
            cargo: 0,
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
const CAP: [u32; 4] = [16, 52, 14, 14];
const UPKEEP: u32 = 20 * HZ;
type Move = (i32, i32, u32);
struct Colony {
    nest: Point,
    ants: [Ant; 32],
    n: usize,
    food: [u32; 2],
    gathered: [u32; 2],
    deliveries: [u32; 4],
    debt: u32,
    hungry: u32,
    discovery: [bool; 4],
    target: [usize; 4],
    scent: [u32; 4],
    nursing: u32,
    broods: u32,
    end: u32,
}
impl Colony {
    fn new(nest: Point, bonus: u32) -> Self {
        Self {
            nest,
            ants: std::array::from_fn(|i| Ant::resting(i, nest)),
            n: if bonus == 2 { 9 } else { 7 },
            food: [if bonus == 1 { 22 } else { 12 }, 0],
            gathered: [0; 2],
            deliveries: [0; 4],
            debt: 0,
            hungry: 0,
            discovery: [false; 4],
            target: [0; 4],
            scent: [0; 4],
            nursing: 0,
            broods: 0,
            end: 0,
        }
    }
    fn free(&self) -> usize {
        self.n - 1 - usize::from(self.nursing > 0) - self.target.iter().sum::<usize>()
    }
    fn steal(&mut self, skip: usize) {
        if let Some(i) = (0..4)
            .filter(|&i| i != skip && self.target[i] > 0)
            .max_by_key(|&i| self.target[i])
        {
            self.target[i] -= 1;
        }
    }
    fn assign(&mut self, i: usize) {
        if !self.discovery[i] {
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
        self.nursing == 0 && self.n + 2 <= 32 && self.food[0] >= COST[0] && self.food[1] >= COST[1]
    }
    fn orders(&mut self, (x, y, act): Move, sites: &[Point; 4]) {
        let a = &mut self.ants[0];
        if x >= 0 && y >= 0 && a.state < 2 {
            a.state = 1;
            a.goal = Point::px(x.clamp(8, 1192), y.clamp(8, 792));
            a.route = sites
                .iter()
                .position(|p| p.distance(a.goal) <= 80 * SCALE)
                .unwrap_or(4);
            if a.route < 4 {
                a.goal = sites[a.route];
            }
        }
        match act {
            1..=4 => self.assign((act - 1) as usize),
            5..=8 => {
                let t = &mut self.target[(act - 5) as usize];
                *t = t.saturating_sub(1);
            }
            9 if self.possible() => {
                self.food[0] -= COST[0];
                self.food[1] -= COST[1];
                if self.free() == 0 {
                    self.steal(4);
                }
                self.nursing = 12 * HZ + 1;
            }
            _ => {}
        }
    }
    fn away(&self) -> [usize; 4] {
        let mut counts = [0; 4];
        for a in &self.ants[1..self.n] {
            if a.route < 4 {
                counts[a.route] += 1;
            }
        }
        counts
    }
    fn step(&mut self, tick: u32, sites: &[Point; 4], stock: &mut [u32; 4], open: &mut [u32; 4]) {
        for s in &mut self.scent {
            *s = s.saturating_sub(1);
        }
        if self.nursing == 12 * HZ + 1 {
            if let Some(a) = self.ants[1..self.n].iter_mut().find(|a| a.state == 0) {
                a.state = 3;
                self.nursing -= 1;
            }
        } else if self.nursing > 0 {
            self.nursing -= 1;
            if self.nursing == 0 {
                self.ants[1..self.n]
                    .iter_mut()
                    .find(|a| a.state == 3)
                    .unwrap()
                    .state = 0;
                self.broods += 1;
                self.n += 2;
            }
        }
        if tick.is_multiple_of(14) && self.nursing <= 12 * HZ {
            let counts = self.away();
            let route = (0..4)
                .filter(|&i| stock[i] > 0 && self.target[i] > counts[i])
                .max_by_key(|&i| self.target[i] - counts[i]);
            if let (Some(i), Some(a)) = (
                route,
                self.ants[1..self.n].iter_mut().find(|a| a.state == 0),
            ) {
                a.state = 1;
                a.route = i;
                a.goal = sites[i];
                a.pos = self.nest;
            }
        }
        for id in 0..self.n {
            let a = &mut self.ants[id];
            if a.state == 0 || a.state == 3 {
                continue;
            }
            let r = a.route;
            if a.state == 1
                && r < 4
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
                if r == 4 {
                    a.state = 0;
                    continue;
                }
                a.cargo = LOAD[r].min(stock[r]);
                stock[r] -= a.cargo;
                if a.cargo > 0 {
                    open[r] = tick + 21;
                }
                a.state = 2;
                a.goal = self.nest;
            } else {
                let delivered = a.cargo;
                *a = Ant::resting(id, self.nest);
                if delivered > 0 {
                    self.food[r / 2] += delivered;
                    self.gathered[r / 2] += delivered;
                    self.deliveries[r] += delivered;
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
    sites: [Point; 4],
    sides: [Colony; 2],
    stock: [u32; 4],
    cap: [u32; 4],
    open: [u32; 4],
    level: u32,
    bonus: u32,
    seed: u32,
    tick: u32,
    duration: u32,
    goal: [u32; 3],
    events: [(u32, usize, u32); 5],
}
impl World {
    pub fn new(level: u32, trait_id: u32, seed: u32) -> Self {
        let level = level.clamp(1, 3);
        let bonus = trait_id.min(2);
        let (duration, goal) = match level {
            1 => (110, [28, 0, 1]),
            2 => (130, [30, 4, 2]),
            _ => (150, [15, 8, 3]),
        };
        let shift = (seed % 11) + level * 2;
        // In early heat the plum dries quickly but clover is in bloom.
        let mut cap = CAP;
        let dry = if shift.is_multiple_of(3) {
            cap[0] = 60;
            6 + shift % 4
        } else {
            35 + shift
        };
        let events = [
            (dry, 1, 1),
            (64 + shift, 1, 3),
            (96 + shift, 1, 1),
            (50 + shift, 2, 2),
            (50 + shift, 3, 2),
        ];
        Self {
            sites: SITES,
            sides: NESTS.map(|p| Colony::new(p, bonus)),
            stock: cap,
            cap,
            open: [0; 4],
            level,
            bonus,
            seed,
            tick: 0,
            duration,
            goal,
            events,
        }
    }
    // Used only by the native mirrored-seat layout experiment.
    #[cfg(test)]
    pub(super) fn with_sites(mut self, sites: [(i32, i32); 4]) -> Self {
        assert_eq!(self.tick, 0);
        self.sites = sites.map(|(x, y)| Point::px(x, y));
        self
    }
    pub fn step(&mut self, x: i32, y: i32, action: u32) {
        let other = if self.tick.is_multiple_of(15) && self.sides[0].end == 0 {
            let mut state = [0.; 360];
            self.view(1, &mut state);
            crate::rival::decide(&state, self.tick)
        } else {
            (-1, -1, 0)
        };
        self.step_pair((x, y, action), other);
    }
    pub fn step_pair(&mut self, left: Move, right: Move) {
        if self.sides[0].end != 0 {
            return;
        }
        self.sides[0].orders(left, &self.sites);
        self.sides[1].orders(right, &self.sites);
        self.tick += 1;
        if self.tick.is_multiple_of(HZ) {
            self.stock[0] = (self.stock[0] + 1).min(self.cap[0]);
            for &(sec, i, kind) in &self.events {
                if self.tick == sec * HZ {
                    self.stock[i] = if kind == 1 { 0 } else { self.cap[i] };
                }
            }
        }
        let first = ((self.tick ^ self.seed) & 1) as usize;
        for i in [first, 1 - first] {
            self.sides[i].step(self.tick, &self.sites, &mut self.stock, &mut self.open);
        }
        let dusk = self.tick >= self.duration * HZ;
        let [a, b] = self.sides.each_ref().map(|s| {
            if s.hungry >= 12 * HZ {
                3
            } else if (self.level < 3 || dusk)
                && s.broods >= self.goal[2]
                && s.food[0] >= self.goal[0]
                && s.food[1] >= self.goal[1]
            {
                1
            } else if dusk {
                2
            } else {
                0
            }
        });
        let (a, b) = match (a, b) {
            (1, 1) if self.level == 3 => {
                let score = |s: &Colony| s.food[0] + s.food[1];
                match score(&self.sides[0]).cmp(&score(&self.sides[1])) {
                    std::cmp::Ordering::Greater => (1, 4),
                    std::cmp::Ordering::Less => (4, 1),
                    _ => (5, 5),
                }
            }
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
    fn view(&self, index: usize, v: &mut [f32]) {
        let s = &self.sides[index];
        let seconds = self.tick as f32 / HZ as f32;
        let scout = s.ants[0];
        v[..27].copy_from_slice(&[
            seconds,
            self.duration as f32,
            s.end as f32,
            s.food[0] as f32,
            s.food[1] as f32,
            self.goal[0] as f32,
            self.goal[1] as f32,
            s.broods as f32,
            self.goal[2] as f32,
            s.n as f32,
            (UPKEEP - s.debt) as f32 / s.n as f32 / HZ as f32,
            12. - s.hungry as f32 / HZ as f32,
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
            if scout.state == 0 {
                -1.
            } else {
                scout.goal.0 as f32 / SCALE as f32
            },
            if scout.state == 0 {
                -1.
            } else {
                scout.goal.1 as f32 / SCALE as f32
            },
            self.level as f32,
            self.bonus as f32,
            self.seed as f32,
            s.n as f32 * 60. / 20.,
            s.free() as f32,
            s.gathered[0] as f32,
            s.gathered[1] as f32,
        ]);
        v[27] = (s.nest.0 / SCALE) as f32;
        v[28] = (s.nest.1 / SCALE) as f32;
        let away = s.away();
        for i in 0..4 {
            let off = 40 + 16 * i;
            let (time, kind) = self
                .events
                .iter()
                .find(|&&(t, j, k)| {
                    j == i
                        && t * HZ > self.tick
                        && t <= self.duration
                        && (k != 1 || self.stock[i] > 0)
                })
                .map_or((-1., 0.), |&(t, _, k)| (t as f32 - seconds, k as f32));
            v[off..off + 13].copy_from_slice(&[
                self.sites[i].0 as f32 / SCALE as f32,
                self.sites[i].1 as f32 / SCALE as f32,
                self.stock[i] as f32,
                self.cap[i] as f32,
                s.discovery[i] as u8 as f32,
                s.target[i] as f32,
                away[i] as f32,
                LOAD[i] as f32,
                s.scent[i] as f32 / 1000.,
                time,
                kind,
                if i == 0 { 1. } else { 0. },
                s.deliveries[i] as f32,
            ]);
        }
        for (id, a) in s.ants[..s.n].iter().enumerate() {
            let off = 104 + 8 * id;
            v[off..off + 6].copy_from_slice(&[
                a.pos.0 as f32 / SCALE as f32,
                a.pos.1 as f32 / SCALE as f32,
                (a.facing.1 as f32).atan2(a.facing.0 as f32),
                a.cargo as f32,
                if a.route < 4 { a.route as f32 } else { -1. },
                a.state as f32,
            ]);
        }
    }
    pub fn snapshot(&self) -> Vec<f32> {
        let mut v = vec![0.; 720];
        self.view(0, &mut v[..360]);
        self.view(1, &mut v[360..]);
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const WAIT: Move = (-1, -1, 0);
    #[test]
    #[should_panic]
    fn an_in_progress_game_cannot_be_relocated() {
        let mut w = World::new(1, 0, 0);
        w.step_pair(WAIT, WAIT);
        w.with_sites([(7, 7); 4]);
    }

    #[test]
    fn inaction_never_wins_and_the_end_is_stable() {
        for level in 1..=3 {
            for bonus in 0..=2 {
                let mut w = World::new(level, bonus, 0);
                for _ in 0..w.duration * HZ {
                    w.step(-1, -1, 0);
                }
                let final_state = w.snapshot();
                assert_eq!(final_state.len(), 720);
                assert!(matches!(w.sides[0].end, 3 | 4));
                assert_eq!(w.sides[0].broods, 0);
                assert_eq!(w.sides[0].gathered, [0; 2]);
                w.step(600, 645, 9);
                assert_eq!(final_state, w.snapshot());
            }
        }
    }
    #[test]
    fn simultaneous_arrivals_share_one_load_without_seat_bias() {
        let mut winners = vec![];
        for seed in 0..2 {
            let mut w = World::new(1, 0, seed);
            w.stock[1] = 3;
            let plum = (600, 645, 0);
            w.step_pair(plum, plum);
            for _ in 0..6 * HZ {
                w.step_pair(WAIT, WAIT);
            }
            let loads = w.sides.each_ref().map(|s| s.gathered[0]);
            assert_eq!(loads[0] + loads[1], 3);
            assert_eq!(w.stock[1], 0);
            for s in &w.sides {
                assert_eq!(s.discovery[1], s.gathered[0] > 0);
                assert_eq!(s.target[1], if s.discovery[1] { 2 } else { 0 });
            }
            winners.push(loads[0]);
        }
        winners.sort();
        assert_eq!(winners, [0, 3]);
    }

    #[test]
    fn brood_reserves_one_worker_and_two_resources() {
        let mut w = World::new(1, 0, 0);
        w.sides[0].food = [20, 6];
        w.step_pair((-1, -1, 9), WAIT);
        let s = &w.sides[0];
        assert_eq!(s.food, [12, 0]);
        assert_eq!(s.nursing, 12 * HZ);
        assert_eq!(s.free(), 5);
        for _ in 0..12 * HZ {
            w.step_pair((-1, -1, 9), WAIT);
        }
        let s = &w.sides[0];
        assert_eq!((s.broods, s.n, s.nursing, s.free()), (1, 9, 0, 8));
    }

    #[test]
    fn replay_keeps_workers_and_resources_accounted_for() {
        for seed in [1, 2, 11] {
            let mut w = World::new(3, 2, seed);
            let mut copy = World::new(3, 2, seed);
            for tick in 0..150 * HZ {
                let actions = [(600, 146, 0), (170, 266, 0), (600, 645, 0), (1030, 540, 0)];
                let (x, y, order) = if tick % 180 == 0 {
                    actions[(tick / 180 % 4) as usize]
                } else {
                    (-1, -1, tick % 10)
                };
                w.step(x, y, order);
                copy.step(x, y, order);
                for (available, cap) in w.stock.iter().zip(w.cap) {
                    assert!(*available <= cap);
                }
                for s in &w.sides {
                    assert_eq!(s.n, 9 + s.broods as usize * 2);
                    assert_eq!(
                        s.free() + s.target.iter().sum::<usize>() + usize::from(s.nursing > 0) + 1,
                        s.n
                    );
                    let broods_paid = s.broods + u32::from(s.nursing > 0);
                    assert_eq!(s.food[1] + broods_paid * COST[1], s.gathered[1]);
                    assert!(s.food[0] + broods_paid * COST[0] <= 12 + s.gathered[0]);
                }
                if tick % 30 == 0 {
                    assert_eq!(w.snapshot(), copy.snapshot());
                }
            }
        }
    }
    #[test]
    fn last_day_waits_for_dusk_then_compares_surplus() {
        let mut w = World::new(3, 0, 0);
        w.tick = w.duration * HZ - 2;
        for s in &mut w.sides {
            s.broods = 3;
            s.food = [15, 8];
        }
        w.step_pair(WAIT, WAIT);
        assert_eq!(w.sides[0].end, 0);
        w.sides[0].food[1] += 1;
        w.step_pair(WAIT, WAIT);
        assert_eq!(w.sides.each_ref().map(|s| s.end), [1, 4]);
    }
}
