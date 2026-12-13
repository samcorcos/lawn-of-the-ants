//! Headless study only. Keep the economic and contact channels distinct.
use super::{
    Cmd, Mask, Order, Patch, Pixel, View,
    labor::{Labor, Pos},
    layout::{Site, roaming},
    nursery::Nursery,
    vision::{self, Sight},
};
use std::array::from_fn;

const SCALE: i32 = 128;
fn precise((x, y): Pixel) -> Pos {
    (x * SCALE, y * SCALE)
}
fn pixel((x, y): Pos) -> Pixel {
    let round = |u: i32| (u + 63 + (u / 128) % 2) / 128;
    (round(x), round(y))
}
fn dist(a: Pos, b: Pos) -> i32 {
    ((i64::from(a.0 - b.0).pow(2) + i64::from(a.1 - b.1).pow(2)) as u64).isqrt() as i32
}
fn location(p: Site) -> Pixel {
    (p.x, p.y)
}

#[derive(Clone, Copy, Default)]
enum Trip {
    #[default]
    Rest,
    Scout(Pos),
    Seek(usize),
    Deliver(usize, u32),
}
#[derive(Clone, Copy)]
struct Ant {
    pos: Pos,
    trip: Trip,
}
impl Ant {
    fn loaded(self) -> bool {
        matches!(self.trip,Trip::Deliver(_,n) if n>0)
    }
    fn route(self) -> Option<usize> {
        match self.trip {
            Trip::Seek(i) | Trip::Deliver(i, _) => Some(i),
            _ => None,
        }
    }
    fn walk(&mut self, goal: Pos, id: usize) -> bool {
        let step = if id == 0 {
            160
        } else {
            104 + (id as i32 % 5) * 2
        } * SCALE
            / 30;
        let len = dist(self.pos, goal);
        if len <= step {
            self.pos = goal;
            return true;
        }
        self.pos.0 += (goal.0 - self.pos.0) * step / len;
        self.pos.1 += (goal.1 - self.pos.1) * step / len;
        false
    }
}

#[derive(Clone)]
struct Pantry {
    home: Pos,
    ants: [Ant; 7],
    labor: Labor,
    keys: [Pixel; 16],
    targets: [u8; 16],
    patches: [Option<Patch>; 16],
    delivered: [bool; 16],
    food: [u32; 2],
    hungry: u32,
    charted: [bool; 3],
}
impl Pantry {
    fn new(home: Pixel, keys: [Pixel; 16]) -> Self {
        let home = precise(home);
        Self {
            home,
            ants: [Ant {
                pos: home,
                trip: Trip::Rest,
            }; 7],
            labor: Labor::with_order(keys),
            keys,
            targets: [0; 16],
            patches: [None; 16],
            delivered: [false; 16],
            food: [24, 0],
            hungry: 0,
            charted: [false; 3],
        }
    }
    fn present(&self, sites: [Pos; 3]) -> [u8; 3] {
        self.labor.residents(
            from_fn(|i| self.ants[i + 1].pos),
            from_fn(|i| self.ants[i + 1].loaded()),
            sites,
        )
    }
    fn add(&mut self, r: usize) {
        if self.patches[r].is_none() {
            return;
        }
        if self.labor.free(&self.targets) == 0 {
            let Some(i) = (0..16)
                .filter(|&i| i != r && self.targets[i] > 0)
                .max_by_key(|&i| (self.targets[i], self.keys[i]))
            else {
                return;
            };
            self.targets[i] -= 1;
        }
        self.targets[r] += 1;
        self.labor.free(&self.targets);
    }
    fn redirect(&mut self, ids: u8, order: Order) {
        if ids > 63 {
            return;
        }
        for id in 1..=6 {
            if ids & (1 << (id - 1)) == 0 {
                continue;
            }
            let ant = self.ants[id];
            // A recall reduced the anonymous target count. Attribute those
            // remaining slots to workers still on the route in ID order.
            let assigned = ant.route().filter(|&r| {
                let earlier = (1..id)
                    .filter(|&i| {
                        self.labor.orders[i - 1] == Order::Food && self.ants[i].route() == Some(r)
                    })
                    .count();
                earlier < usize::from(self.targets[r])
            });
            self.labor.redirect(id, order, assigned, &mut self.targets);
            if !ant.loaded() {
                self.ants[id].trip = Trip::Rest;
            }
        }
    }
    fn issue(&mut self, cmd: Cmd, d: i32) {
        match cmd {
            Cmd::Scout((x, y)) if !matches!(self.ants[0].trip, Trip::Deliver(..)) => {
                let p = (x.clamp(8, 3592), y.clamp(8, 2392));
                let target = precise(p);
                let mut trip = Trip::Scout(target);
                if !vision::shelter_ground(p, d) {
                    let nearest = self
                        .patches
                        .iter()
                        .enumerate()
                        .filter_map(|(i, site)| site.map(|s| (dist(precise(s.pos), target), i)))
                        .min();
                    if let Some((distance, i)) = nearest
                        && distance <= 72 * SCALE
                    {
                        trip = Trip::Seek(i);
                    }
                }
                self.ants[0].trip = trip;
            }
            Cmd::Add(i) if i < 16 => self.add(i),
            Cmd::Remove(i) if i < 16 => self.targets[i] = self.targets[i].saturating_sub(1),
            Cmd::Deploy(ids, i) if i < 3 && self.charted[i] => self.redirect(ids, Order::Site(i)),
            Cmd::Return(ids) => self.redirect(ids, Order::Returning),
            _ => {}
        }
    }
    fn dispatch(&mut self) {
        let idle = (1..=6).find(|&i| {
            matches!(self.ants[i].trip, Trip::Rest) && self.labor.orders[i - 1] == Order::Food
        });
        let Some(id) = idle else { return };
        let mut deficit = self.targets;
        for i in 1..=6 {
            if self.labor.orders[i - 1] == Order::Food
                && let Some(r) = self.ants[i].route()
            {
                deficit[r] = deficit[r].saturating_sub(1);
            }
        }
        if let Some(i) = (0..16)
            .filter(|&i| deficit[i] > 0 && self.patches[i].is_some_and(|p| p.stock > 0))
            .max_by_key(|&i| (deficit[i], self.keys[i]))
        {
            self.ants[id].trip = Trip::Seek(i);
        }
    }
    fn advance(&mut self, tick: u32, sites: [Pos; 3], food: &mut [Site; 16], open: &mut [u32; 16]) {
        if tick.is_multiple_of(14) {
            self.dispatch();
        }
        for id in 0..7 {
            let a = &mut self.ants[id];
            let loaded = a.loaded();
            if id > 0 && !self.labor.advance(id, &mut a.pos, loaded, self.home, sites) {
                continue;
            }
            match a.trip {
                Trip::Rest => {}
                Trip::Scout(goal) => {
                    if a.walk(goal, id) {
                        a.trip = Trip::Rest;
                    }
                }
                Trip::Seek(i) => {
                    let site = &mut food[i];
                    let goal = precise(location(*site));
                    if site.stock > 0 && open[i] > tick && dist(a.pos, goal) < 24 * SCALE {
                        continue;
                    }
                    if a.walk(goal, id) {
                        let n = site.stock.min([2, 4, 2, 4][site.kind as usize]);
                        site.stock -= n;
                        if n > 0 {
                            open[i] = tick + 21;
                        }
                        a.trip = Trip::Deliver(i, n);
                    }
                }
                Trip::Deliver(i, n) => {
                    if a.walk(self.home, id) {
                        a.trip = Trip::Rest;
                        if id > 0 && self.labor.orders[id - 1] == Order::Returning {
                            self.labor.orders[id - 1] = Order::Food;
                        }
                        self.food[food[i].kind as usize / 2] += n;
                        if n > 0 && !self.delivered[i] {
                            self.delivered[i] = true;
                            self.add(i);
                            self.add(i);
                        }
                    }
                }
            }
        }
        self.labor.free(&self.targets);
        if 7 * tick / 900 > 7 * (tick - 1) / 900 {
            self.food[0] = self.food[0].saturating_sub(1);
        }
        self.hungry = if self.food[0] == 0 {
            self.hungry + 1
        } else {
            0
        };
    }
}

#[derive(Clone)]
pub struct World {
    pub tick: u32,
    pub nursery: Nursery,
    pub first_passive: [[Option<u32>; 3]; 2],
    /// Unfiltered observer bits and earliest forager-only contacts for the
    /// experiment observer. Do not pass these or opposing IDs to a policy.
    pub contact_sources: [[u8; 7]; 2],
    pub first_passive_contact: [[Option<u32>; 7]; 2],
    pub coverage: [[u8; 3]; 2],
    sides: [Pantry; 2],
    d: i32,
    sites: [Pos; 3],
    blocking: bool,
    supplies: [Site; 16],
    capacities: [u32; 16],
    open: [u32; 16],
    tie: usize,
    end: Option<i8>,
}
impl World {
    fn starved(&self) -> [bool; 2] {
        self.sides.each_ref().map(|s| s.hungry >= 600)
    }

    /// The post-match report may reveal each colony's outcome only at the end.
    pub fn final_starvation(&self) -> Option<[bool; 2]> {
        self.end.map(|_| self.starved())
    }

    pub fn new(seed: u32, d: i32, mirror: bool, blocking: bool) -> Self {
        assert!(matches!(d, 360 | 560 | 760));
        let (mut homes, mut food) = roaming::generate(seed);
        // Reflect travel north/south without changing the acting seat.
        if mirror {
            for home in &mut homes {
                home.1 = 2400 - home.1;
            }
            for site in &mut food {
                site.y = 2400 - site.y;
            }
        }
        let mut w = Self {
            tick: 0,
            nursery: Nursery::default(),
            first_passive: [[None; 3]; 2],
            coverage: [[0; 3]; 2],
            contact_sources: [[0; 7]; 2],
            first_passive_contact: [[None; 7]; 2],
            sides: from_fn(|i| {
                let sign = 1 - 2 * i as i32;
                Pantry::new(homes[i], food.map(|p| (p.x * sign, p.y * sign)))
            }),
            d,
            sites: vision::sites(d).map(precise),
            blocking,
            supplies: food,
            capacities: food.map(|p| p.stock),
            open: [0; 16],
            tie: seed as usize & 1,
            end: None,
        };
        w.observe();
        w
    }
    fn surface(&self, seat: usize) -> [Option<Pixel>; 7] {
        from_fn(|i| {
            (i == 0 || !self.nursery.nurse[seat].contains(&(i as u8)))
                .then(|| pixel(self.sides[seat].ants[i].pos))
        })
    }
    fn sight(&self, seat: usize) -> Sight {
        let surface = self.surface(seat);
        let side = &self.sides[seat];
        Sight::new(
            pixel(side.home),
            surface[0].unwrap(),
            from_fn(|i| {
                if side.labor.orders[i] == Order::Food
                    && matches!(side.ants[i + 1].trip, Trip::Rest)
                {
                    None
                } else {
                    surface[i + 1]
                }
            }),
        )
    }
    fn observe(&mut self) {
        for seat in 0..2 {
            let sight = self.sight(seat);
            let enemy = self.surface(1 - seat);
            let side = &mut self.sides[seat];
            let passive = |bits: u8| {
                bits != 0
                    && bits & 3 == 0
                    && (0..6).all(|i| bits & (4 << i) == 0 || side.ants[i + 1].route().is_some())
            };
            for (i, p) in enemy.into_iter().enumerate() {
                let bits = p.map_or(0, |p| sight.sources(p));
                self.contact_sources[seat][i] = bits;
                if passive(bits) {
                    self.first_passive_contact[seat][i].get_or_insert(self.tick);
                }
            }
            for (j, p) in self.sites.iter().enumerate() {
                let bits = sight.sources(pixel(*p));
                self.coverage[seat][j] = bits;
                side.charted[j] |= bits != 0;
                if passive(bits) {
                    self.first_passive[seat][j].get_or_insert(self.tick);
                }
            }
            for (i, p) in self.supplies.iter().enumerate() {
                if sight.sources(location(*p)) != 0 {
                    side.patches[i] = Some(Patch {
                        pos: location(*p),
                        kind: p.kind,
                        stock: p.stock,
                        last: self.tick,
                    });
                }
            }
        }
    }
    /// Live entrance sight for the renderer only. The rival's workers,
    /// stores and orders never enter this report or determine visibility.
    pub fn visible_enemy_nest(&self, seat: usize, mask: Mask) -> Option<Pixel> {
        let nest = pixel(self.sides[1 - seat].home);
        self.sight(seat).sees(nest, mask).then_some(nest)
    }
    pub fn view(&self, seat: usize, mask: Mask) -> View {
        let s = &self.sides[seat];
        View {
            tick: self.tick,
            seat,
            home: pixel(s.home),
            scout: pixel(s.ants[0].pos),
            scout_busy: !matches!(s.ants[0].trip, Trip::Rest),
            scout_returning: matches!(s.ants[0].trip, Trip::Deliver(..)),
            scout_loaded: s.ants[0].loaded(),
            workers: from_fn(|i| pixel(s.ants[i + 1].pos)),
            loaded: from_fn(|i| s.ants[i + 1].loaded()),
            orders: s.labor.orders,
            food: s.food,
            patches: s.patches,
            targets: s.targets,
            sites: self.sites.map(pixel),
            charted: s.charted,
            visible: self.coverage[seat].map(|v| v != 0),
            residents: s.present(self.sites),
            paid: self.nursery.paid[seat],
            ticks: self.nursery.ticks[seat],
            nurse: self.nursery.nurse[seat],
            enemy: self.sight(seat).contacts(self.surface(1 - seat), mask),
        }
    }
    pub fn step(&mut self, cmds: [Cmd; 2]) -> Option<i8> {
        if self.end.is_some() {
            return self.end;
        }
        if self.tick.is_multiple_of(60) {
            for (seat, cmd) in cmds.into_iter().enumerate() {
                let side = &mut self.sides[seat];
                if let Cmd::Start(j) = cmd {
                    if j < 3 {
                        self.nursery
                            .fund(seat, j, side.present(self.sites)[j], &mut side.food);
                    }
                } else {
                    side.issue(cmd, self.d);
                }
            }
        }
        self.tick += 1;
        if self.tick.is_multiple_of(90) {
            for (p, &max) in self.supplies.iter_mut().zip(&self.capacities) {
                if p.kind == 0 {
                    p.stock = (p.stock + 1).min(max);
                }
            }
        }
        let first = self.tie ^ (self.tick as usize & 1);
        for seat in [first, 1 - first] {
            self.sides[seat].advance(self.tick, self.sites, &mut self.supplies, &mut self.open);
        }
        self.nursery.resolve(
            self.sides.each_ref().map(|s| s.present(self.sites)),
            self.blocking,
        );
        self.observe();
        self.end = self.nursery.result(self.starved(), self.tick >= 9000);
        self.end
    }
}

#[cfg(test)]
#[path = "economy_tests.rs"]
mod economy_tests;

#[cfg(test)]
#[path = "checks.rs"]
mod checks;
