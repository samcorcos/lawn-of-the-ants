// The field is the game. No browser APIs, timers or rendering in the simulation.
mod nav;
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
const BLACK: Point = (455., 1200.);
#[derive(Clone)]
struct Ant {
    id: usize,
    side: usize,
    b: Body,
    job: i32,
    goal: Point,
    home: Point,
    detour: Option<Point>,
    patch: i32,
    load: i32,
    hp: i32,
    hit: i32,
    duel: bool,
}
impl Ant {
    fn pos(&self) -> Point {
        (self.b.x, self.b.y)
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
            patch: -1,
            load: 0,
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
    supplies: i32,
    total: i32,
    hp: i32,
    brood: i32,
    scout: i32,
    lost: i32,
    known: bool,
}
struct Game {
    legacy_v2: bool,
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
    seen_red: u32,
    contact_tick: u32,
    contact: Option<(usize, Point)>,
}
impl Game {
    fn new(seed: u32, level: u32) -> Self {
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
            (710., 1090., 0, 16),
            (640., 1490., 2, 13),
            (1200., 1520., 1, 28),
            (970., 450., 3, 23),
            (1220., 2040., 0, 25),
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
            seen_red: 0,
            contact_tick: 0,
            contact: None,
        };
        for side in 0..2 {
            g.n[side].hp = 6000;
            for id in 0..9 {
                g.ants.push(Ant::born(id, side, g.homes[side]));
            }
        }
        g.observe();
        g
    }
    fn can_see(&self, s: usize, p: Point) -> bool {
        dist(self.homes[s], p) < 320.
            || self
                .ants
                .iter()
                .any(|a| a.side == s && dist(a.pos(), p) < if a.id == 0 { 360. } else { 235. })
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
        // Prefer a new sighting to a continuing one. When vision breaks,
        // retain the last observed point, never an enemy movement target.
        let mut visible = 0;
        let mut focus = None;
        let mut priority = 0;
        for a in &self.ants {
            if a.side != 1 || !self.can_see(0, a.pos()) {
                continue;
            }
            let bit = 1 << a.id;
            visible |= bit;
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
    ) -> [Option<(i32, Point, i32)>; 28] {
        let mut out = [None; 28];
        if self.end != 0 {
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
            if a.side != 0 || mask & (1 << a.id) == 0 {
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
                7 => Some((7, self.homes[0], -1)),
                _ => None,
            };
        }
        out
    }
    fn issue(&mut self, mask: u32, job: i32, x: f32, y: f32, p: i32) {
        let orders = self.assignments(mask, job, x, y, p);
        for a in self.ants.iter_mut().filter(|a| a.side == 0) {
            if let Some((job, goal, patch)) = orders[a.id] {
                a.order(job, goal, patch);
            }
        }
    }
    fn red(&mut self) {
        let ours = self
            .ants
            .iter()
            .filter(|a| a.side == 1)
            .map(|a| (a.id, a.b.x, a.b.y, a.job, a.load > 0))
            .collect::<Vec<_>>();
        let contacts = self
            .ants
            .iter()
            .filter(|a| a.side == 0 && self.can_see(1, a.pos()))
            .map(Ant::pos)
            .collect::<Vec<_>>();
        let patches = self
            .food
            .iter()
            .enumerate()
            .filter(|(_, f)| f.last[1] >= 0)
            .map(|(i, f)| (i, f.pos.0, f.pos.1, f.memory[1]))
            .collect::<Vec<_>>();
        for (id, job, x, y, p) in rival::plan(
            self.t,
            self.seed,
            self.level,
            &ours,
            &contacts,
            &patches,
            self.n[1].known.then_some(self.homes[0]),
        ) {
            if let Some(a) = self.ants.iter_mut().find(|a| a.side == 1 && a.id == id) {
                a.order(job, (x, y), p);
            }
        }
    }
    // A pair of idle nestmates can pin a retreating worker just outside
    // the entrance. Give it an open approach without moving its neighbors.
    fn retreat_gap(&self, a: &Ant) -> Option<Point> {
        const SPACE: f32 = 25.; // Center separation in nav::advance.
        let pos = a.pos();
        if a.job != 7 || !(HOME_RADIUS..HOME_RADIUS + SPACE).contains(&dist(pos, a.home)) {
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
        let loc: Vec<_> = self.ants.iter().map(|a| (a.side, a.pos())).collect();
        let scout = self
            .ants
            .iter()
            .find(|a| a.id == 0 && a.side == 0)
            .map(Ant::pos);
        let mut damage = vec![0; loc.len()];
        let mut movement = Vec::with_capacity(loc.len());
        for a in &mut self.ants {
            let side = a.side;
            let pos = a.pos();
            let mut goal = a.goal;
            let mut speed = if a.load > 0 {
                86.
            } else if a.id == 0 {
                155.
            } else {
                110.
            };
            if a.job == 4 {
                if let Some(s) = scout {
                    goal = offset(s, 43. + (a.id % 4) as f32 * 14., a.id as f32 * 2.4);
                } else {
                    a.order(7, self.homes[side], -1);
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
                goal = offset(p.pos, 30., a.id as f32 * 2.4);
            }
            if a.job == 3 || a.job == 7 {
                goal = offset(self.homes[side], 44., a.id as f32 * 2.4);
            }
            let mut nearest = None;
            let mut best = if matches!(a.job, 4..=6) {
                167.
            } else if a.job == 0 {
                87.
            } else {
                36.
            };
            for (i, &(s, q)) in loc.iter().enumerate() {
                if side != s {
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
            } else if a.job == 1 && dist(pos, goal) < 14. {
                a.order(0, pos, -1);
            }
            if dist(pos, self.homes[side]) < 155. && self.t % 5 == 0 && !a.duel {
                a.hp = (a.hp + 1).min(100);
            }
            let mut b = a.b;
            b.tx = goal.0;
            b.ty = goal.1;
            b.max = speed;
            movement.push(b);
        }
        if !self.legacy_v2 {
            for (i, b) in movement.iter_mut().enumerate() {
                let gap = self.retreat_gap(&self.ants[i]);
                self.ants[i].detour = gap;
                if let Some(target) = gap {
                    (b.tx, b.ty) = target;
                }
            }
        }
        nav::advance(&mut movement, &self.rocks);
        // A hatch can reuse a lost command slot on this very tick. Expose
        // only our own losses so that selections keep their original members.
        self.fallen = 0;
        for (i, a) in self.ants.iter_mut().enumerate() {
            a.b = movement[i];
            if damage[i] > 0 {
                a.hp -= damage[i];
                a.hit = 7;
            }
            let s = a.side;
            let n = &mut self.n[s];
            if a.hp <= 0 {
                if s == 0 {
                    self.fallen |= 1 << a.id;
                }
                n.lost += 1;
                if a.id == 0 {
                    n.scout = 210;
                }
                continue;
            }
            if a.job == 2 {
                let food = &mut self.food[a.patch as usize];
                if dist(a.pos(), food.pos) <= 62. {
                    if food.stock > 0 {
                        food.stock -= 1;
                        a.load = if food.kind == 1 || food.kind == 3 {
                            2
                        } else {
                            1
                        };
                        a.job = 3;
                        a.goal = self.homes[s];
                    } else {
                        a.order(0, a.pos(), -1);
                    }
                }
            } else if (a.job == 3 || a.job == 7 || a.load > 0)
                && dist(a.pos(), self.homes[s]) < HOME_RADIUS
            {
                n.supplies += a.load;
                n.total += a.load;
                a.load = 0;
                if a.patch >= 0 && self.food[a.patch as usize].memory[s] > 0 {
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
            let n = &mut self.n[s];
            let count = self.ants.iter().filter(|a| a.side == s).count();
            if n.scout > 0 {
                n.scout -= 1;
                if n.scout == 0 {
                    self.ants.push(Ant::born(0, s, self.homes[s]));
                }
            }
            if count < 28 {
                if n.brood == 0 && (n.supplies >= 3 || count < 5) {
                    if n.supplies >= 3 {
                        n.supplies -= 3;
                    }
                    n.brood = if count < 5 { 195 } else { 255 };
                }
                if n.brood > 0 {
                    n.brood -= 1;
                    if n.brood == 0 {
                        if let Some(id) =
                            (1..28).find(|id| !self.ants.iter().any(|a| a.side == s && a.id == *id))
                        {
                            let mut a = Ant::born(id, s, self.homes[s]);
                            if s == 0 {
                                if let Some(p) = self
                                    .ants
                                    .iter()
                                    .filter(|a| {
                                        a.side == s
                                            && a.id != 0
                                            && a.patch >= 0
                                            && self.food[a.patch as usize].memory[s] > 0
                                    })
                                    .min_by_key(|a| {
                                        self.ants
                                            .iter()
                                            .filter(|b| b.side == s && b.patch == a.patch)
                                            .count()
                                    })
                                    .map(|a| a.patch)
                                {
                                    if self
                                        .ants
                                        .iter()
                                        .filter(|b| b.side == s && b.patch == p)
                                        .count()
                                        < 3
                                    {
                                        a.order(2, self.food[p as usize].pos, p);
                                    }
                                }
                            }
                            self.ants.push(a);
                        }
                    }
                }
            } else if n.supplies >= 2 && n.hp < 6000 && self.t % 90 == 0 {
                n.hp = (n.hp + 90).min(6000);
                n.supplies -= 2;
            }
        }
        self.observe();
        if self.n[0].hp <= 0 || self.n[1].hp <= 0 {
            self.end = match (self.n[0].hp <= 0, self.n[1].hp <= 0) {
                (true, true) => 2,
                (true, false) => -1,
                _ => 1,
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
        if matches!(job, 1 | 2 | 5 | 6 | 7) && x.is_finite() && y.is_finite() {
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
        write!(z,r#"{{"tick":{},"end":{},"delivered":{},"lost":{},"brood":{},"respawn":{},"met":{},"first":[{},{}],"ants":["#,self.t,self.end,n.total,n.lost,n.brood,n.scout,self.met,self.first.0,self.first.1).unwrap();
        let mut comma = false;
        for a in &self.ants {
            let red = a.side == 1;
            if red && !self.can_see(0, a.pos()) {
                continue;
            }
            if comma {
                z.push(',');
            }
            comma = true;
            let target = if red { a.pos() } else { a.goal };
            write!(z,r#"{{"id":{},"side":{},"x":{:.2},"y":{:.2},"a":{:.4},"load":{},"hp":{},"job":{},"tx":{:.1},"ty":{:.1},"patch":{},"hit":{},"duel":{}}}"#,a.id,a.side,a.b.x,a.b.y,a.b.a,a.load,a.hp,if red{-1}else{a.job},target.0,target.1,if red{-1}else{a.patch},a.hit,a.duel).unwrap();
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
        z.push_str("]}");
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
pub extern "C" fn init_v2(seed: u32, level: u32) {
    init(seed, level);
    GAME.with_borrow_mut(|g| g.legacy_v2 = true);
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
            for i in 1..9 {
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
        for job in 0..7 {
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
