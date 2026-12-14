// The field is the game. No browser APIs, timers or rendering in the simulation.
#[path = "../nav.rs"]
mod nav;
#[path = "../rival.rs"]
mod rival;
use nav::{Body, Rock};
use std::{cell::RefCell, fmt::Write};
type Point = (f32, f32);
fn dist(a: Point, b: Point) -> f32 {
    ((a.0 - b.0).powi(2) + (a.1 - b.1).powi(2)).sqrt()
}
fn offset(p: Point, r: f32, a: f32) -> Point {
    (p.0 + a.cos() * r, p.1 + a.sin() * r)
}
const HOME_RADIUS: f32 = 82.;
const ENTRY_RADIUS: f32 = 145.;
const LABOR: i32 = 600;
const BLACK: Point = (455., 1200.);
#[derive(Clone)]
struct Ant {
    id: usize,
    side: usize,
    b: Body,
    job: i32,
    goal: Point,
    home: Point,
    branch: bool,
    detour: Option<Point>,
    patch: i32,
    load: i32,
    source: i32,
    hp: i32,
    hit: i32,
    duel: bool,
}
impl Ant {
    fn pos(&self) -> Point {
        (self.b.x, self.b.y)
    }
    fn inside(&self) -> bool {
        matches!(self.job, 8 | 9) && dist(self.pos(), self.home) <= ENTRY_RADIUS
    }
    fn born(id: usize, side: usize, home: Point) -> Self {
        let a = (id as f32) * 2.4 + side as f32 * std::f32::consts::PI;
        let (x, y) = offset(
            home,
            if id == 0 {
                135.
            } else {
                57. + (id % 4) as f32 * 11.
            },
            a,
        );
        Self {
            id,
            side,
            b: Body {
                x,
                y,
                a,
                speed: 0.,
                tx: x,
                ty: y,
                max: 0.,
            },
            job: 0,
            goal: (x, y),
            home,
            detour: None,
            branch: false,
            patch: -1,
            load: 0,
            source: -1,
            hp: 100,
            hit: 0,
            duel: false,
        }
    }
    fn order(&mut self, job: i32, p: Point, patch: i32) {
        self.detour = None;
        self.job = job;
        self.goal = p;
        self.patch = patch;
        if self.load > 0 && job == 2 {
            self.job = 3;
            self.goal = self.home;
        }
    }
}
#[derive(Clone, Copy)]
struct Food {
    pos: Point,
    kind: i32,
    stock: i32,
    last: [i32; 2],
    memory: [i32; 2],
}
#[derive(Default)]
struct Colony {
    // Scenario objective. Committed food stays with this brood while care is paused.
    founder: bool,
    royal: i32,
    supplies: i32,
    total: i32,
    hp: i32,
    brood: i32,
    dig: i32,
    rooms: i32,
    rescue: i32,
    scout: i32,
    lost: i32,
    known: bool,
}
impl Colony {
    fn cap(&self) -> i32 {
        10 + self.rooms * 9
    }
    // Deduct once, when a job has both food and workers. Its counter
    // persists while labor is away. Finishing a room releases its crew.
    fn work(&mut self, count: i32, nurses: i32, diggers: i32) -> bool {
        let living = count - i32::from(self.scout > 0);
        let digging = self.rooms < 2 && diggers > 0;
        let saving = digging && self.dig == 0 && self.supplies < 5;
        if digging && !saving {
            if self.dig == 0 {
                self.supplies -= 5;
            }
            self.dig += diggers;
            if self.dig >= LABOR {
                self.rooms += 1;
                self.dig = 0;
            }
        }
        if self.founder && nurses > 0 && (self.royal > 0 || living >= 12) {
            if self.royal == 0 && self.supplies >= 18 && living >= 12 {
                self.supplies -= 18;
                self.royal = 1;
            }
            if self.royal > 0 {
                self.royal = (self.royal + nurses).min(2401);
            }
        } else if count < self.cap() && nurses > 0 {
            if self.brood == 0 && !saving && self.supplies >= 3 {
                self.supplies -= 3;
                self.brood = LABOR;
            }
            if self.brood > 0 {
                self.brood = (self.brood - nurses).max(0);
                if self.brood == 0 {
                    self.rescue = 0;
                    return true;
                }
            }
        }
        // A stranded queen can rear one worker slowly without food or staff.
        // If the final worker was lost, banked food and a paused brood
        // cannot provide labor. Keep that investment intact for the survivor.
        if count == 1 || (count < 4 && self.supplies < 3 && self.brood == 0) {
            self.rescue += 1;
            if self.rescue >= LABOR {
                self.rescue = 0;
                return true;
            }
        } else {
            self.rescue = 0;
        }
        false
    }
}
mod race;
mod route;
mod settlement;
use settlement::Settlement;
struct Game {
    legacy_v2: bool,
    legacy_v6: bool,
    t: u32,
    seed: u32,
    level: u32,
    ants: Vec<Ant>,
    food: Vec<Food>,
    rocks: Vec<Rock>,
    n: [Colony; 2],
    homes: [Point; 2],
    end: i32,
    text: String,
    met: bool,
    first: Point,
    fallen: u32,
    trail: i32,
    observed: Option<(u32, Point)>,
    daughters: [Settlement; 2],
    alarm: u32,
    exposed: u32,
    route: route::Route,
    last_colony: Option<(u32, Point, i32)>,
    seen_red: u32,
    entrance_sighting: Option<(u32, usize)>,
    contact_tick: u32,
    contact: Option<(usize, Point)>,
}
impl Game {
    fn new(seed: u32, level: u32) -> Self {
        // Keep the habitat identical when replaying with fewer edge caches.
        let lean = seed & (1 << 30) != 0;
        let seed = seed & !(1 << 30);
        let mut state = seed;
        let mut jitter = |r: i32| {
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            ((state >> 8) % (r * 2 + 1) as u32) as f32 - r as f32
        };
        let mut rocks = vec![Rock {
            x: 1800.,
            y: 1200.,
            r: 305.,
        }];
        for (x, y, r) in [
            (1100., 1100., 135.),
            (1370., 540., 93.),
            (780., 1720., 110.),
            (1550., 1830., 108.),
            (800., 700., 80.),
            (380., 360., 86.),
            (500., 2070., 89.),
        ] {
            let x = x + jitter(65);
            let y = y + jitter(60);
            for x in [x, 3600. - x] {
                rocks.push(Rock { x, y, r });
            }
        }
        let mut food = vec![];
        let mut add = |x: f32, y: f32, kind, stock| {
            food.push(Food {
                pos: (x, y),
                kind,
                stock,
                last: [-1; 2],
                memory: [0; 2],
            })
        };
        for (x, y, k, v) in [
            (710., 1090., 0, 14),
            (640., 1490., 2, 9),
            // The opening triangle pays for workers and chambers, but not
            // the entire flight. Seek the smaller flank caches or contest
            // the two long-lived sources on either side of the pot.
            (1200., 1520., 1, 7),
            (970., 450., 3, 6),
            (1220., 2040., 0, 5),
        ] {
            let x = x + jitter(32);
            let y = y + jitter(32);
            for x in [x, 3600. - x] {
                let y = if x > 1800. && (k == 2 || k == 0 && y < 1500.) {
                    y + rival::entrance(seed).1 - 1200.
                } else {
                    y
                };
                add(x, y, k, v);
            }
        }
        add(1800., 688., 1, 60);
        add(1800., 1690., 3, 52);
        // Lean yards have smaller caches at the outer edge. Both sides can see
        // the terrain type. Neither side learns hidden positions or depletion.
        if lean {
            for f in &mut food[6..10] {
                f.stock = 1;
            }
        }

        // Never place a cache under scenery when changing the rival valley.
        for f in &mut food {
            for r in &rocks {
                if dist(f.pos, (r.x, r.y)) < r.r + 85. {
                    f.pos = offset((r.x, r.y), r.r + 85., (f.pos.1 - r.y).atan2(f.pos.0 - r.x));
                }
            }
        }
        let mut g = Self {
            legacy_v2: false,
            legacy_v6: false,
            t: 0,
            homes: [BLACK, rival::entrance(seed)],
            seed,
            level,
            ants: vec![],
            food,
            rocks,
            n: Default::default(),
            end: 0,
            text: String::new(),
            met: false,
            first: (0., 0.),
            fallen: 0,
            trail: -1,
            observed: None,
            daughters: Default::default(),
            last_colony: None,
            route: Default::default(),
            alarm: 0,
            exposed: 0,
            seen_red: 0,
            entrance_sighting: None,
            contact_tick: 0,
            contact: None,
        };
        for side in 0..2 {
            g.n[side].hp = 6000;
            for id in 0..6 {
                g.ants.push(Ant::born(id, side, g.homes[side]));
            }
        }
        g.observe();
        g
    }
    fn can_see(&self, s: usize, p: Point) -> bool {
        dist(self.homes[s], p) < 320.
            || (self.daughters[s].landed && dist(self.daughters[s].pos(s), p) < 210.)
            || self.ants.iter().any(|a| {
                a.side == s && !a.inside() && dist(a.pos(), p) < if a.id == 0 { 360. } else { 235. }
            })
    }
    fn observe(&mut self) {
        for side in 0..2 {
            for i in 0..self.food.len() {
                if self.can_see(side, self.food[i].pos) {
                    self.food[i].last[side] = self.t as i32;
                    self.food[i].memory[side] = self.food[i].stock;
                }
            }
            self.n[side].known |= self.can_see(side, self.homes[1 - side]);
        }
        let other = &self.daughters[1];
        if other.landed && self.can_see(0, other.pos(1)) {
            self.last_colony = Some((self.t, other.pos(1), other.born));
        }
        // Prefer a new sighting to a continuing one. When vision breaks,
        // retain the last observed point, never an enemy movement target.
        let mut visible = 0;
        let mut at_entrance = 0;
        let mut focus = None;
        let mut priority = 0;
        for a in &self.ants {
            if a.side != 1 || a.inside() || !self.can_see(0, a.pos()) {
                continue;
            }
            let bit = 1 << a.id;
            visible |= bit;
            if self.n[0].known && dist(a.pos(), self.homes[1]) < 320. {
                at_entrance += 1;
            }
            let rank = if self.seen_red & bit == 0 {
                3
            } else if self.contact.is_some_and(|(id, _)| id == a.id) {
                2
            } else {
                1
            };
            if rank > priority {
                focus = Some((a.id, a.pos()));
                priority = rank;
            }
        }
        if let Some((id, pos)) = focus {
            if !self.met {
                self.first = pos;
                self.met = true;
            }
            self.contact = Some((id, pos));
            self.contact_tick = self.t;
        }
        self.seen_red = visible;
        // Remember a group we actually saw together. A final glimpse of
        // one straggler as vision closes shouldn't erase that warning.
        if at_entrance > 0
            && self
                .entrance_sighting
                .is_none_or(|(when, n)| at_entrance >= n || self.t - when >= 5 * 30)
        {
            self.entrance_sighting = Some((self.t, at_entrance));
        }
    }
    // Project the order once per selected friendly slot. Keep the formation
    // rank in simulation order, including when a fallen slot is reused.
    fn assignments(
        &self,
        mask: u32,
        job: i32,
        x: f32,
        y: f32,
        p: i32,
    ) -> [Option<(i32, Point, i32)>; 31] {
        let mut out = [None; 31];
        if self.end != 0 || job > 9 {
            return out;
        }
        if job == 2
            && !self
                .food
                .get(p as usize)
                .is_some_and(|f| f.last[0] >= 0 && f.memory[0] > 0)
        {
            return out;
        }
        if matches!(job, 8 | 9) {
            if job == 9 && self.n[0].rooms >= 2 {
                return out;
            }
            let mut assigned = self
                .ants
                .iter()
                .filter(|a| a.side == 0 && !a.branch && a.job == job)
                .count();
            for a in &self.ants {
                if a.side == 0
                    && !a.branch
                    && a.id != 0
                    && mask & (1 << a.id) != 0
                    && a.job != job
                    && assigned < 3
                {
                    out[a.id] = Some((job, a.home, -1));
                    assigned += 1;
                }
            }
            return out;
        }
        let mut center = (x.clamp(20., 3580.), y.clamp(20., 2380.));
        for r in &self.rocks {
            if dist(center, (r.x, r.y)) < r.r + 15. {
                center = offset((r.x, r.y), r.r + 15., (y - r.y).atan2(x - r.x));
            }
        }
        let n = self
            .ants
            .iter()
            .filter(|a| a.side == 0 && mask & (1 << a.id) != 0)
            .count();
        let mut rank = 0;
        for a in &self.ants {
            if a.side != 0 || a.job == 11 || mask & (1 << a.id) == 0 {
                continue;
            }
            let place = if n > 1 {
                offset(center, 19. * (rank as f32).sqrt(), rank as f32 * 2.4)
            } else {
                center
            };
            rank += 1;
            let place = nav::destination(place, &self.rocks);
            out[a.id] = match job {
                0 => Some((0, a.pos(), -1)),
                1 | 5 | 6 => Some((job, place, -1)),
                2 => Some((2, self.food[p as usize].pos, p)),
                4 if a.id != 0 => Some((4, center, -1)),
                7 => Some((7, a.home, -1)),
                _ => None,
            };
        }
        out
    }
    fn issue(&mut self, mask: u32, job: i32, x: f32, y: f32, p: i32) {
        if self.end == 3 && job == 18 && mask == 1 {
            // Take the scenario win into optional continued play. Preserve all
            // workers, losses, resource depletion and rival knowledge.
            self.end = 0;
            self.daughters[0].secured = true;
            self.daughters[1].secured = true;
            return;
        }
        if self.end != 0 {
            return;
        }
        if job == 19 && mask == 1 {
            self.request_route(p, x as usize);
            return;
        }
        if job == 16 {
            if mask == 1
                && let Some(a) = self.ants.iter_mut().find(|a| a.side == 0 && a.id == 0)
            {
                a.order(
                    16,
                    nav::destination((x.clamp(20., 3580.), y.clamp(20., 2380.)), &self.rocks),
                    -1,
                );
            }
            return;
        }
        if job >= 11 {
            self.settle_order(0, mask, job, p);
            return;
        }
        if job == 10 && self.n[0].royal < 2401 {
            if self.end == 0 && self.n[0].rooms >= 1 {
                self.n[0].founder = x > 0.;
            }
            return;
        }
        let orders = self.assignments(mask, job, x, y, p);
        for a in self.ants.iter_mut().filter(|a| a.side == 0) {
            if let Some((job, goal, patch)) = orders[a.id] {
                a.order(job, goal, patch);
            }
        }
    }
    fn staff(&self, side: usize, job: i32) -> i32 {
        self.ants
            .iter()
            .filter(|a| a.side == side && !a.branch && a.job == job && a.inside())
            .count() as i32
    }
    fn red(&mut self) {
        if self.defend_red() {
            return;
        }
        self.red_settlement();
        // Reserve actual workers, starting with the closest idle hands.
        // At low numbers leave enough workers above ground for a food run.
        let workers = self
            .ants
            .iter()
            .filter(|a| a.side == 1 && !a.branch && a.id != 0)
            .count() as i32;
        let n = &self.n[1];
        let nurses = if self.level == 2
            && workers >= 5
            && workers + 1 < n.cap()
            && (n.supplies >= 4 || n.brood > 0)
        {
            if workers >= 8 { 3 } else { 2 }
        } else if self.exposed > self.t
            && workers >= 6
            && workers + 1 < n.cap()
            && (n.supplies >= 3 || n.brood > 0)
        {
            3
        } else if (n.founder || n.royal == 2401) && workers >= 6 {
            3
        } else if workers + 1 >= n.cap() || (workers < 3 && n.brood == 0 && n.supplies < 3) {
            0
        } else if workers >= 10 && self.level > 0 {
            2
        } else {
            1
        };
        let diggers =
            i32::from(workers >= 4 && n.rooms < 2 && (n.dig > 0 || workers + 2 >= n.cap()));
        for (job, slots) in [(8, nurses), (9, diggers)] {
            let mut used = 0;
            for a in self
                .ants
                .iter_mut()
                .filter(|a| a.side == 1 && !a.branch && a.job == job)
            {
                if used >= slots {
                    a.order(0, a.pos(), -1);
                } else {
                    used += 1;
                }
            }
            for _ in used..slots {
                if let Some(a) = self
                    .ants
                    .iter_mut()
                    .filter(|a| {
                        a.side == 1
                            && !a.branch
                            && a.id != 0
                            && a.load == 0
                            && !matches!(a.job, 3 | 7..=9)
                    })
                    .min_by_key(|a| (a.job != 0, a.job == 2, dist(a.home, a.pos()) as u32, a.id))
                {
                    a.order(job, a.home, -1);
                }
            }
        }
        let ours = self
            .ants
            .iter()
            .filter(|a| a.side == 1 && !a.branch && !matches!(a.job, 8 | 9))
            .map(|a| (a.id, a.b.x, a.b.y, a.job, a.load > 0))
            .collect::<Vec<_>>();
        let contacts = self
            .ants
            .iter()
            .filter(|a| a.side == 0 && !a.inside() && self.can_see(1, a.pos()))
            .map(Ant::pos)
            .collect::<Vec<_>>();
        let patches = self
            .food
            .iter()
            .enumerate()
            .filter(|(_, f)| f.last[1] >= 0)
            .map(|(i, f)| (i, f.pos.0, f.pos.1, f.memory[1]))
            .collect::<Vec<_>>();
        // Only the scout can report a staffed bend. One stray worker cannot
        // pull a patrol. Remember public ground, never a hidden moving target.
        if self.level > 0 {
            if let Some((at, p)) = self.observed
                && (self.t - at >= 30 * 45
                    || ours.iter().any(|a| dist((a.1, a.2), p) < 65.)
                        && !contacts.iter().any(|&q| dist(q, p) < 360.))
            {
                self.observed = None;
            }
            if let Some(&(_, x, y, _, _)) = ours.iter().find(|a| a.0 == 0) {
                for bend in [(1800., 700.), (1800., 1700.)] {
                    let seen = contacts
                        .iter()
                        .filter(|&&q| dist(q, bend) < 360. && dist((x, y), q) < 360.)
                        .count();
                    if seen >= 2 {
                        self.observed = Some((self.t, bend));
                    } else if seen == 0
                        && !contacts.iter().any(|&q| dist(q, bend) < 360.)
                        && dist((x, y), bend) < 110.
                        && self.observed.is_some_and(|(_, p)| p == bend)
                    {
                        self.observed = None;
                    }
                }
            }
        }
        let mut patrol = 0;
        for (id, job, x, y, p) in rival::plan(
            self.t,
            self.seed,
            self.level,
            &ours,
            &contacts,
            &patches,
            self.n[1].known.then_some(self.homes[0]),
        ) {
            if let Some(a) = self
                .ants
                .iter_mut()
                .find(|a| a.side == 1 && !a.branch && a.id == id)
            {
                // A scout near the entrance gives Red cause to pull its patrol
                // off the crossing. A feint can buy time for a supply run.
                if !self.legacy_v6 && self.exposed > self.t && id != 0 && matches!(job, 1 | 5 | 6) {
                    a.defend_mouth(self.homes[1]);
                } else if let Some((_, bend)) = self.observed
                    && id != 0
                    && patrol < 4
                    && (job == 6 || matches!(job, 1 | 5) && x <= 2300.)
                    && !contacts.iter().any(|&q| dist(q, self.homes[1]) < 540.)
                {
                    a.order(5, bend, -1);
                    patrol += 1;
                } else {
                    a.order(job, (x, y), p);
                }
            }
        }
    }
    // A pair of idle nestmates can pin a returning worker just outside
    // the entrance. Give it an open approach without moving its neighbors.
    fn retreat_gap(&self, a: &Ant) -> Option<Point> {
        const SPACE: f32 = 25.; // Center separation in nav::advance.
        let pos = a.pos();
        if !matches!(a.job, 3 | 7)
            || !(HOME_RADIUS..HOME_RADIUS + SPACE).contains(&dist(pos, a.home))
        {
            return None;
        }
        let idle = || {
            self.ants
                .iter()
                .filter(|q| q.side == a.side && q.job == 0 && q.b.max == 0. && !q.duel)
        };
        // Keep walking to the gap even as one of the two contacts breaks.
        if let Some(target) = a.detour
            && idle().all(|q| dist(q.pos(), target) >= SPACE)
        {
            return Some(target);
        }
        if idle()
            .filter(|q| dist(q.pos(), pos) < SPACE + 1. && dist(q.pos(), a.home) < HOME_RADIUS)
            .nth(1)
            .is_none()
        {
            return None;
        }
        // Scan both ways along the lip. Aim just inside it, beyond the
        // two-unit stop distance in nav::advance, to avoid cutting through
        // parked workers on the way to the center.
        let angle = (pos.1 - a.home.1).atan2(pos.0 - a.home.0);
        let ring = HOME_RADIUS - 3.;
        for step in 0..=12 {
            for sign in [1., -1.] {
                let target = offset(
                    a.home,
                    ring,
                    angle + sign * step as f32 * std::f32::consts::PI / 12.,
                );
                if idle().all(|q| dist(q.pos(), target) >= SPACE) {
                    return Some(target);
                }
            }
        }
        None
    }
    fn step(&mut self) {
        if self.end != 0 {
            return;
        }
        if self.t % 60 == 0 {
            self.red();
        }
        let loc: Vec<_> = self
            .ants
            .iter()
            .map(|a| (a.side, a.pos(), a.inside()))
            .collect();
        let scout = self
            .ants
            .iter()
            .find(|a| a.id == 0 && a.side == 0)
            .map(Ant::pos);
        let escort_gap = scout.and_then(|scout| {
            self.ants
                .iter()
                .filter(|a| a.side == 0 && a.job == 4)
                .map(|a| dist(a.pos(), scout) as u32)
                .min()
        });
        let mut damage = vec![0; loc.len()];
        let mut movement = Vec::with_capacity(loc.len());
        let mut surface = Vec::with_capacity(loc.len());
        for (index, a) in self.ants.iter_mut().enumerate() {
            if a.inside() {
                a.b.speed = 0.;
                a.b.max = 0.;
                a.duel = false;
                a.hit = 0;
                continue;
            }
            surface.push(index);
            let side = a.side;
            let pos = a.pos();
            let mut goal = a.goal;
            let mut speed: f32 = if a.load > 0 {
                86.
            } else if a.id == 0 {
                155.
            } else {
                110.
            };
            // A click marches the party together. Explicit steering uses job 16.
            if a.side == 0
                && a.id == 0
                && a.job == 1
                && let Some(d) = escort_gap
            {
                speed = speed.min(if d > 135 { 65. } else { 104. });
            }
            if a.job == 4 {
                if let Some(s) = scout {
                    goal = offset(s, 43. + (a.id % 4) as f32 * 14., a.id as f32 * 2.4);
                } else {
                    a.order(7, a.home, -1);
                    goal = a.goal;
                }
            }
            if a.job == 0 {
                speed = 0.;
            }
            if (a.job == 5 || a.job == 6) && dist(pos, goal) < 15. {
                speed = 0.;
            }
            if a.job == 2 && a.patch >= 0 {
                let p = &self.food[a.patch as usize];
                if p.memory[side] == 0 && a.id != 0 {
                    // Turn a depleted column around as soon as a nestmate
                    // sees the empty source. Never read through the fog.
                    a.order(7, a.home, -1);
                } else {
                    goal = offset(p.pos, 30., a.id as f32 * 2.4);
                }
            }
            if a.job == 3 || a.job == 7 {
                goal = offset(a.home, 44., a.id as f32 * 2.4);
            }
            let mut nearest = None;
            let mut best = if matches!(a.job, 4..=6) {
                167.
            } else if a.job == 0 {
                87.
            } else {
                36.
            };
            for (i, &(s, q, inside)) in loc.iter().enumerate() {
                if side != s && !inside {
                    let d = dist(pos, q);
                    if d < best {
                        nearest = Some((i, q));
                        best = d;
                    }
                }
            }
            a.duel = false;
            a.hit = (a.hit - 1).max(0);
            if let Some((j, q)) = nearest {
                if matches!(a.job, 0 | 4..=6) {
                    goal = q;
                    speed = if best > 33. { 110. } else { 0. };
                }
                if best < 42. && a.job != 7 {
                    a.duel = true;
                    if (self.t + a.id as u32 * 7) % 18 == 0 {
                        damage[j] += if a.load > 0 {
                            5
                        } else if a.id == 0 {
                            12
                        } else {
                            15
                        };
                    }
                }
            } else if (a.job == 6 || a.job == 5) && dist(pos, self.homes[1 - side]) < 125. {
                a.duel = true;
                speed = 0.;
                self.n[1 - side].hp = (self.n[1 - side].hp - 1).max(0);
            } else if (a.job == 1 || a.job == 16) && dist(pos, goal) < 14. {
                a.order(0, pos, -1);
            }
            if dist(pos, a.home) < 155. && self.t % 5 == 0 && !a.duel {
                a.hp = (a.hp + 1).min(100);
            }
            let mut b = a.b;
            b.tx = goal.0;
            b.ty = goal.1;
            b.max = speed;
            movement.push(b);
        }
        if !self.legacy_v2 {
            for (&i, b) in surface.iter().zip(&mut movement) {
                let gap = self.retreat_gap(&self.ants[i]);
                self.ants[i].detour = gap;
                if let Some(target) = gap {
                    let a = &self.ants[i];
                    let delta = (target.1 - a.home.1).atan2(target.0 - a.home.0);
                    let rim = offset(a.home, HOME_RADIUS + 25., delta);
                    (b.tx, b.ty) = if a.job == 3 && dist(a.pos(), rim) > 25. {
                        rim
                    } else {
                        target
                    };
                }
            }
        }
        nav::advance(&mut movement, &self.rocks);
        for (i, b) in surface.into_iter().zip(movement) {
            self.ants[i].b = b;
        }
        // A hatch can reuse a lost command slot on this very tick. Expose
        // only our own losses so that selections keep their original members.
        self.fallen = 0;
        for (i, a) in self.ants.iter_mut().enumerate() {
            if damage[i] > 0 {
                a.hp -= damage[i];
                a.hit = 7;
            }
            let s = a.side;
            let n = &mut self.n[s];
            if a.hp <= 0 {
                if s == 0 {
                    self.fallen |= 1 << a.id;
                    if a.id != 0
                        && !a.branch
                        && self.route.target > 0
                        && a.patch == self.route.patch as i32
                        && matches!(a.job, 2 | 3)
                    {
                        self.route.loss(self.t);
                    }
                }
                n.lost += 1;
                if a.id == 0 {
                    n.scout = 210;
                }
                continue;
            }
            if a.job == 11 && dist(a.pos(), a.home) < HOME_RADIUS {
                self.daughters[s].landed = true;
                self.daughters[s].stock += a.load;
                a.load = 0;
                a.order(17, a.pos(), -1);
                continue;
            }
            if a.job == 2 {
                let food = &mut self.food[a.patch as usize];
                if dist(a.pos(), food.pos) <= 62. {
                    if food.stock > 0 {
                        food.stock -= 1;
                        a.source = a.patch;
                        a.load = if food.kind == 1 || food.kind == 3 {
                            2
                        } else {
                            1
                        };
                        a.job = 3;
                        a.goal = a.home;
                    } else if a.id != 0 {
                        a.order(7, a.home, -1);
                    } else {
                        a.order(0, a.pos(), -1);
                    }
                }
            } else if (a.job == 3 || a.job == 7 || a.load > 0)
                && (dist(a.pos(), a.home) < HOME_RADIUS || a.inside())
            {
                if a.branch {
                    self.daughters[s].stock += a.load;
                } else {
                    n.supplies += a.load;
                }
                n.total += a.load;
                if a.id == 0 && s == 0 && a.load > 0 && a.source >= 0 {
                    self.trail = a.source;
                }
                a.load = 0;
                a.source = -1;
                if a.id != 0 && a.patch >= 0 && self.food[a.patch as usize].memory[s] > 0 {
                    a.job = 2;
                    a.goal = self.food[a.patch as usize].pos;
                } else if a.job == 3 || a.job == 7 {
                    a.order(0, a.pos(), -1);
                }
            }
        }
        self.ants.retain(|a| a.hp > 0);
        self.t += 1;
        for s in 0..2 {
            let nurses = self.staff(s, 8);
            let diggers = self.staff(s, 9);
            // Always reserve the scout's bed, including during respawn.
            let count = 1 + self
                .ants
                .iter()
                .filter(|a| a.side == s && a.id != 0)
                .count() as i32;
            let n = &mut self.n[s];
            if n.scout > 0 {
                n.scout -= 1;
                if n.scout == 0 {
                    self.ants.push(Ant::born(0, s, self.homes[s]));
                }
            }
            let rooms = n.rooms;
            // Three additional IDs are reserved for the daughter.
            if n.work(count, nurses, diggers) {
                let id = (1..31)
                    .find(|id| !self.ants.iter().any(|a| a.side == s && a.id == *id))
                    .unwrap();
                self.ants.push(Ant::born(id, s, self.homes[s]));
            }
            if n.rooms != rooms {
                for a in self.ants.iter_mut().filter(|a| a.side == s && a.job == 9) {
                    a.order(0, a.pos(), -1);
                }
            }
            if count == 28 && !n.founder && n.supplies >= 2 && n.hp < 6000 && self.t % 90 == 0 {
                n.hp = (n.hp + 90).min(6000);
                n.supplies -= 2;
            }
        }
        self.settlement_tick(0);
        self.settlement_tick(1);
        self.observe();
        self.maintain_route();
        if self.n[0].hp <= 0 || self.n[1].hp <= 0 {
            self.end = match (self.n[0].hp <= 0, self.n[1].hp <= 0) {
                (true, true) => 2,
                (true, false) => -1,
                _ => 1,
            };
        } else if !self.daughters[0].secured {
            let done = |i: usize| self.daughters[i].born >= 3 && self.retained(i) >= 3;
            self.end = match (done(0), done(1)) {
                (true, true) => 4,
                (true, false) => 3,
                (false, true) => -2,
                _ => 0,
            };
        }
    }
}
impl Game {
    fn write_path(text: &mut String, from: Point, to: Point, rocks: &[Rock]) {
        text.push('[');
        for (i, (u, v)) in nav::preview(from, to, rocks).into_iter().enumerate() {
            if i > 0 {
                text.push(',');
            }
            write!(text, "[{u:.1},{v:.1}]").unwrap();
        }
        text.push(']');
    }
    fn route(&mut self, id: usize, x: f32, y: f32) -> *const u8 {
        self.text.clear();
        if let Some(a) = self.ants.iter().find(|a| a.side == 0 && a.id == id) {
            Self::write_path(&mut self.text, a.pos(), (x, y), &self.rocks);
        } else {
            self.text.push_str("[]");
        }
        self.text.as_ptr()
    }
    fn plan(&mut self, mask: u32, job: i32, x: f32, y: f32, patch: i32) -> *const u8 {
        self.text.clear();
        self.text.push('[');
        if matches!(job, 1 | 2 | 5..=9) && x.is_finite() && y.is_finite() {
            let orders = self.assignments(mask, job, x, y, patch);
            for a in self.ants.iter().filter(|a| a.side == 0) {
                let Some((job, goal, patch)) = orders[a.id] else {
                    continue;
                };
                // Run the carrier's usual return-home override on a stack copy.
                let mut ghost = a.clone();
                ghost.order(job, goal, patch);
                // The committed preview receives the one-decimal view() coordinates.
                let tenth = |v: f32| ((f64::from(v) * 10.).round_ties_even() / 10.) as f32;
                let to = (tenth(ghost.goal.0), tenth(ghost.goal.1));
                if self.text.len() > 1 {
                    self.text.push(',');
                }
                write!(self.text, r#"{{"id":{},"path":"#, a.id).unwrap();
                Self::write_path(&mut self.text, a.pos(), to, &self.rocks);
                self.text.push('}');
            }
        }
        self.text.push(']');
        self.text.as_ptr()
    }
    fn view(&mut self) -> *const u8 {
        let mut z = std::mem::take(&mut self.text);
        z.clear();
        let n = &self.n[0];
        write!(z,r#"{{"tick":{},"end":{},"delivered":{},"lost":{},"brood":{},"respawn":{},"met":{},"first":[{},{}],"nurses":{},"diggers":{},"rooms":{},"dig":{},"cap":{},"trail":{},"founder":{},"royal":{},"ants":["#,self.t,self.end,n.total,n.lost,n.brood,n.scout,self.met,self.first.0,self.first.1,self.staff(0,8),self.staff(0,9),n.rooms,n.dig,n.cap(),self.trail,n.founder,n.royal).unwrap();
        let mut comma = false;
        for a in &self.ants {
            let red = a.side == 1;
            if red && (a.inside() || !self.can_see(0, a.pos())) {
                continue;
            }
            if comma {
                z.push(',');
            }
            comma = true;
            let target = if red { a.pos() } else { a.goal };
            write!(z,r#"{{"id":{},"side":{},"x":{:.2},"y":{:.2},"a":{:.4},"load":{},"hp":{},"job":{},"tx":{:.1},"ty":{:.1},"patch":{},"hit":{},"duel":{},"inside":{},"branch":{},"cargo":{}}}"#,a.id,a.side,a.b.x,a.b.y,a.b.a,a.load,a.hp,if red && a.job!=11{-1}else{a.job},target.0,target.1,if red{-1}else{a.patch},a.hit,a.duel,a.inside(),!red&&a.branch, if red || a.source<0 {-1} else {self.food[a.source as usize].kind}).unwrap();
        }
        write!(z, r#"],"fallen":{},"contact":"#, self.fallen).unwrap();
        if let Some((_, (x, y))) = self.contact {
            write!(z, r#"{{"x":{x:.2},"y":{y:.2}}}"#).unwrap();
        } else {
            z.push_str("null");
        }
        write!(z, r#","contactTick":{},"food":["#, self.contact_tick).unwrap();
        for (i, f) in self.food.iter().enumerate() {
            if i != 0 {
                z.push(',');
            }
            if f.last[0] < 0 {
                z.push_str("null");
                continue;
            }
            write!(
                z,
                r#"{{"x":{},"y":{},"kind":{},"stock":{},"last":{}}}"#,
                f.pos.0, f.pos.1, f.kind, f.memory[0], f.last[0]
            )
            .unwrap();
        }
        z.push_str(r#"],"rocks":["#);
        for (i, r) in self.rocks.iter().enumerate() {
            if i > 0 {
                z.push(',');
            }
            write!(z, r#"{{"x":{},"y":{},"r":{}}}"#, r.x, r.y, r.r).unwrap();
        }
        z.push_str(r#"],"nests":["#);
        for (s, p) in self.homes.iter().enumerate() {
            if s == 1 {
                z.push(',');
                if !self.n[0].known {
                    z.push_str("null");
                    continue;
                }
            }
            let visible = s == 0 || self.can_see(0, *p);
            write!(
                z,
                r#"{{"x":{},"y":{},"hp":{},"stock":{},"count":{}}}"#,
                p.0,
                p.1,
                if visible {
                    (self.n[s].hp + 59) / 60
                } else {
                    -1
                },
                if s == 0 { n.supplies } else { -1 },
                if s == 0 {
                    self.ants.iter().filter(|a| a.side == s).count()
                } else {
                    0
                }
            )
            .unwrap();
        }
        z.push_str("],");
        if let Some((when, count)) = self.entrance_sighting {
            write!(z, r#""entranceReport":{{"seen":{when},"count":{count}}},"#).unwrap();
        }
        if let Some((when, (x, y), born)) = self.last_colony {
            write!(
                z,
                r#""rivalSite":{{"x":{x},"y":{y},"seen":{when},"born":{born}}},"#
            )
            .unwrap();
        } else {
            z.push_str(r#""rivalSite":null,"#);
        }
        if self.end == -2 {
            write!(z, r#""finishSite":{},"#, self.daughters[1].site).unwrap();
        }
        self.route_view(&mut z);
        self.write_settlement(&mut z);
        z.push('}');
        self.text = z;
        self.text.as_ptr()
    }
}
thread_local! {static GAME:RefCell<Game>=RefCell::new(Game::new(0,1));}
#[unsafe(no_mangle)]
pub extern "C" fn init(seed: u32, level: u32) {
    GAME.with_borrow_mut(|g| *g = Game::new(seed, level));
}
#[unsafe(no_mangle)]
pub extern "C" fn init_v6(seed: u32, level: u32) {
    init(seed, level);
    GAME.with_borrow_mut(|g| g.legacy_v6 = true);
}
#[unsafe(no_mangle)]
pub extern "C" fn order(mask: u32, job: i32, x: f32, y: f32, patch: i32) {
    GAME.with_borrow_mut(|g| g.issue(mask, job, x, y, patch));
}
#[unsafe(no_mangle)]
pub extern "C" fn step() {
    GAME.with_borrow_mut(|g| g.step());
}
#[unsafe(no_mangle)]
pub extern "C" fn plan(mask: u32, job: i32, x: f32, y: f32, patch: i32) -> *const u8 {
    GAME.with_borrow_mut(|g| g.plan(mask, job, x, y, patch))
}
#[unsafe(no_mangle)]
pub extern "C" fn preview(id: usize, x: f32, y: f32) -> *const u8 {
    GAME.with_borrow_mut(|g| g.route(id, x, y))
}
#[unsafe(no_mangle)]
pub extern "C" fn view() -> *const u8 {
    GAME.with_borrow_mut(|g| g.view())
}
#[unsafe(no_mangle)]
pub extern "C" fn len() -> usize {
    GAME.with_borrow(|g| g.text.len())
}
#[cfg(test)]
mod gameplay {
    use super::*;
    #[test]
    fn focus_new_sightings_without_following_into_fog() {
        let mut g = Game::new(2026, 1);
        assert_eq!(g.contact, None);
        let red = |g: &mut Game, id, x| {
            let a = g
                .ants
                .iter_mut()
                .find(|a| a.side == 1 && a.id == id)
                .unwrap();
            a.b.x = x;
            a.b.y = BLACK.1;
        };
        red(&mut g, 0, 500.);
        g.observe();
        g.t = 45;
        red(&mut g, 1, 810.);
        g.observe();
        assert_eq!(g.contact, Some((1, (810., BLACK.1))));
        assert_eq!(g.first, (500., BLACK.1));
        g.t = 59;
        red(&mut g, 0, 2000.);
        red(&mut g, 1, 2500.);
        g.observe();
        assert_eq!(g.seen_red, 0);
        assert_eq!(g.contact_tick, 45);
        assert_eq!(g.contact, Some((1, (810., BLACK.1))));
        g.view();
        assert!(g.text.contains(r#""contact":{"x":810.00,"y":1200.00}"#));
    }

    #[test]
    fn a_replacement_in_the_same_tick_is_not_a_survivor() {
        let mut g = Game::new(2026, 1);
        // At tick 1, worker 5 on each side lands its scheduled hit.
        g.t = 1;
        g.n[0].brood = 1;
        g.issue(2, 8, 0., 0., -1);
        for a in &mut g.ants {
            let (x, hp) = match (a.side, a.id) {
                (0, 2) => (1000., 5),
                (1, 5) => (1030., 100),
                (1, 3) => (2500., 5),
                (0, 5) => (2530., 100),
                _ => continue,
            };
            a.b.x = x;
            a.b.y = 1200.;
            a.hp = hp;
        }
        g.step();
        assert_eq!(g.n[0].lost, 1);
        assert_eq!(g.n[1].lost, 1);
        assert!(
            g.ants
                .iter()
                .any(|a| a.side == 0 && a.id == 2 && a.hp == 100)
        );
        g.view();
        assert!(g.text.contains(r#""fallen":4,"#));
        g.step();
        assert_eq!(g.fallen, 0);
    }

    #[test]
    fn preview_matches_issued_orders_without_advancing_or_reassigning() {
        let mut g = Game::new(2026, 1);
        g.ants[2].load = 1;
        g.ants.swap(1, 4); // Formation order need not be ID order.
        for (job, x, y, patch) in [
            (1, 2256., 1200., -1),
            (5, 1800., 1200., -1), // Inside the planter.
            (6, 3145., 1200., -1),
            (7, 0., 0., -1),
            (2, 710., 1097., 0),
        ] {
            g.view();
            let before = g.text.clone();
            g.plan(510, job, x, y, patch);
            let predicted = g.text.clone();
            g.view();
            assert_eq!(g.text, before);
            g.issue(510, job, x, y, patch);
            let mut expected = Vec::new();
            for i in 1..6 {
                let a = &g.ants[i];
                let id = a.id;
                let (tx, ty) = a.goal;
                if job == 2 && id == 2 {
                    assert_eq!((a.job, a.goal, a.patch), (3, BLACK, 0));
                }
                let viewed = |v: f32| format!("{v:.1}").parse::<f32>().unwrap();
                g.route(id, viewed(tx), viewed(ty));
                expected.push(format!(r#"{{"id":{id},"path":{}}}"#, g.text));
            }
            assert_eq!(predicted, format!("[{}]", expected.join(",")));
        }
    }
    #[test]
    fn plans_respect_food_memory_and_ignore_hidden_rivals() {
        let mut g = Game::new(2026, 1);
        for p in [-1, 1, 12] {
            g.plan(2, 2, 0., 0., p);
            assert_eq!(g.text, "[]");
        }
        g.food[0].memory[0] = 0;
        g.plan(2, 2, 0., 0., 0);
        assert_eq!(g.text, "[]");
        g.food[0].memory[0] = 1;
        g.plan(2, 2, 0., 0., 0);
        let remembered = g.text.clone();
        assert_ne!(remembered, "[]");
        g.food[0].stock = 0;
        g.ants.retain(|a| a.side == 0);
        g.plan(2, 2, 0., 0., 0);
        assert_eq!(g.text, remembered);
        g.plan(1 << 27, 1, 300., 400., -1);
        assert_eq!(g.text, "[]");
        g.end = 1;
        g.plan(2, 6, 3145., 1200., -1);
        assert_eq!(g.text, "[]");
    }

    fn blocked_entrance(side: usize, load: i32) -> Game {
        let mut g = Game::new(2026, 1);
        g.t = 1; // No rival replan in this 58-tick fixture.
        g.n[side].brood = 90;
        g.ants.push(Ant::born(7, side, g.homes[side]));
        g.ants
            .retain(|a| a.side == side && matches!(a.id, 2 | 4 | 7));
        for a in &mut g.ants {
            let (dx, dy) = match a.id {
                2 => (53.88, -83.36),
                4 => (55.48, -58.71),
                _ => (31.31, -75.13),
            };
            a.b.x = a.home.0 + dx;
            a.b.y = a.home.1 + dy;
            if a.id == 2 {
                a.order(7, a.home, -1);
                a.load = load;
                a.b.a = 2.3866;
                a.b.speed = if load > 0 { 86. } else { 110. };
            }
        }
        g
    }
    #[test]
    fn retreat_walks_around_idle_nestmates_before_depositing() {
        for side in [0, 1] {
            for load in [0, 1] {
                let mut g = blocked_entrance(side, load);
                let neighbors = [g.ants[1].pos(), g.ants[2].pos()];
                for _ in 0..58 {
                    let last = g.ants[0].pos();
                    g.step();
                    let a = &g.ants[0];
                    assert!(dist(last, a.pos()) < 4.);
                    assert_eq!([g.ants[1].pos(), g.ants[2].pos()], neighbors);
                    let home = dist(a.pos(), a.home) < 82.;
                    assert_eq!(a.job, if home { 0 } else { 7 });
                    assert_eq!(a.load, if home { 0 } else { load });
                    assert_eq!(g.n[side].total, load - a.load);
                    assert_eq!(g.n[side].supplies, load - a.load);
                }
                assert_eq!(g.ants[0].job, 0, "side {side}, load {load}");
            }
        }
    }
    #[test]
    fn retreat_detour_is_local_and_versioned() {
        let mut g = blocked_entrance(0, 1);
        g.legacy_v2 = true;
        for _ in 0..58 {
            g.step();
        }
        assert_eq!(g.ants[0].job, 7);
        assert_eq!(g.n[0].total, 0);
        g.legacy_v2 = false;
        assert!(g.retreat_gap(&g.ants[0]).is_some());
        for job in [0, 1, 2, 4, 5, 6, 8, 9] {
            g.ants[0].job = job;
            assert_eq!(g.retreat_gap(&g.ants[0]), None);
        }
        g.ants[0].job = 7;
        g.ants[1].job = 1;
        assert_eq!(g.retreat_gap(&g.ants[0]), None);
        g.ants[1].job = 0;
        g.ants[1].side = 1;
        assert_eq!(g.retreat_gap(&g.ants[0]), None);
    }
    #[test]
    fn scout_marks_one_trip_and_workers_keep_hauling() {
        for mask in [1, 62] {
            let mut g = Game::new(2026, 1);
            g.issue(mask, 2, 0., 0., 0);
            assert_eq!(g.trail, -1);
            for _ in 0..700 {
                g.step();
            }
            assert_eq!(g.n[0].supplies, if mask == 1 { 1 } else { 14 });
            assert_eq!(g.trail, if mask == 1 { 0 } else { -1 });
            assert!(g.ants.iter().filter(|a| a.side == 0).all(|a| a.job == 0));
        }
    }

    #[test]
    fn work_waits_for_arrival_and_pauses_without_losing_food() {
        let mut g = Game::new(2026, 1);
        let a = &mut g.ants[1];
        a.b.x += 310.;
        a.load = 1;
        g.n[0].supplies = 2;
        g.issue(3, 8, 0., 0., -1);
        assert_eq!(g.ants[0].job, 0);
        assert_eq!(g.staff(0, 8), 0);
        for _ in 0..80 {
            g.step();
            if g.ants[1].inside() {
                break;
            }
            assert_eq!(g.n[0].brood, 0);
            assert_eq!(g.n[0].supplies, 2);
        }
        assert_eq!(g.n[0].brood, 599);
        assert_eq!(g.n[0].supplies, 0);
        assert_eq!(g.n[0].total, 1);
        g.issue(2, 0, 0., 0., -1);
        assert_eq!(g.staff(0, 8), 0);
        g.step();
        assert_eq!(g.n[0].brood, 599);
        g.issue(63, 8, 0., 0., -1);
        assert_eq!(g.staff(0, 8), 3);
        for _ in 0..200 {
            g.step();
        }
        assert_eq!(g.n[0].brood, 0);
        assert!(
            g.ants
                .iter()
                .any(|a| a.side == 0 && a.id == 6 && a.job == 0)
        );
    }

    #[test]
    fn chamber_priority_and_single_payment() {
        let mut g = Game::new(2026, 1);
        g.n[0].supplies = 4;
        g.issue(14, 9, 0., 0., -1);
        g.issue(16, 8, 0., 0., -1);
        g.step();
        assert_eq!((g.n[0].dig, g.n[0].brood, g.n[0].supplies), (0, 0, 4));
        g.n[0].supplies += 4;
        g.step();
        assert_eq!((g.n[0].dig, g.n[0].brood, g.n[0].supplies), (3, 599, 0));
        g.issue(30, 0, 0., 0., -1);
        for _ in 0..20 {
            g.step();
        }
        assert_eq!((g.n[0].dig, g.n[0].brood), (3, 599));
        g.n[0].supplies += 5;
        g.issue(14, 9, 0., 0., -1);
        for _ in 0..220 {
            g.step();
        }
        assert_eq!((g.n[0].dig, g.n[0].cap(), g.n[0].supplies), (0, 19, 5));
        assert_eq!(g.staff(0, 9), 0);
        g.issue(14, 9, 0., 0., -1);
        for _ in 0..200 {
            g.step();
        }
        assert_eq!((g.n[0].dig, g.n[0].cap(), g.n[0].supplies), (0, 28, 0));
        g.issue(14, 9, 0., 0., -1);
        assert_eq!(g.staff(0, 9), 0);
    }

    #[test]
    fn survival_and_housing_never_spend_paused_work() {
        let mut n = Colony {
            brood: 110,
            supplies: 7,
            ..Default::default()
        };
        for _ in 1..LABOR {
            assert!(!n.work(1, 0, 0));
        }
        assert!(n.work(1, 0, 0));
        assert_eq!((n.brood, n.supplies), (110, 7));
        for _ in 0..LABOR {
            assert!(!n.work(n.cap(), 3, 0));
        }
        assert_eq!((n.brood, n.supplies), (110, 7));
        for _ in 0..36 {
            assert!(!n.work(2, 3, 0));
        }
        assert!(n.work(2, 3, 0));
    }
    #[test]
    fn staff_are_off_the_field_until_reassigned() {
        let mut g = Game::new(2026, 1);
        g.t = 1;
        g.ants.retain(|a| a.id == 1);
        g.issue(2, 8, 0., 0., -1);
        let p = g.ants[0].pos();
        g.ants[1].b.x = p.0;
        g.ants[1].b.y = p.1;
        g.ants[1].order(6, BLACK, -1);
        for _ in 0..25 {
            g.step();
        }
        assert_eq!(g.ants[0].hp, 100);
        assert_eq!(g.ants[1].hp, 100);
        assert_eq!(g.ants[1].pos(), p);
        assert!(g.n[0].hp < 6000); // no underground shield
        g.issue(2, 0, 0., 0., -1);
        for _ in 0..25 {
            g.step();
        }
        assert!(g.ants[0].hp < 100);
        assert!(g.ants[1].hp < 100);
    }
    #[test]
    fn rival_can_grow_and_send_a_raid() {
        let mut g = Game::new(2026, 1);
        let mut raid = false;
        for _ in 0..3600 {
            g.step();
            raid |= g
                .ants
                .iter()
                .any(|a| a.side == 1 && a.job == 6 && a.b.x < 1500.);
        }
        assert!(raid);
        assert!(g.n[1].rooms >= 1);
    }
    #[test]
    fn queue_and_replay() {
        let run = || {
            let mut g = Game::new(2026, 1);
            assert!(!g.n[0].known);
            g.issue(14, 2, 0., 0., 0);
            g.issue(1, 1, 1350., 1650., -1);
            assert_eq!(g.ants[1].job, 2);
            for _ in 0..480 {
                g.step()
            }
            assert!(g.n[0].total >= 3);
            assert!(g.ants[0].pos().0 > 1120.);
            g.view();
            g.text
        };
        assert_eq!(run(), run());
    }
}
