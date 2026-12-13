//! Optional fifth mission. A convoy consumes provisions and reserves labor
//! before it leaves. Last sight, never actual hidden occupation, gates orders.
use super::*;

pub(super) const TARGET: [u32; 3] = [70, 12, 3];
pub(super) const SUNSET: u32 = 300;
const PROVISIONS: [u32; 2] = [10, 4];
const FLOOR: u32 = 6;
const CREW: usize = 3;
const MARCH_SPEED: i32 = 82;

#[derive(Clone, Copy, Default)]
struct Visit {
    tick: Option<u32>,
    owner: u8,
}

#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
enum Phase {
    Home,
    Gathering,
    March,
    Settled,
    Retreat,
}

#[derive(Clone, Copy)]
pub(super) struct Frontier {
    sites: [Point; 2],
    visits: [Visit; 2],
    phase: Phase,
    target: Option<usize>,
    leader: Ant,
    established: u32,
    pub(super) delivered: u32,
    attempts_lost: u32,
    last_enemy: Option<(Point, u32)>,
    visible_enemy: u8,
    relay: bool,
}

impl Frontier {
    fn new(seed: u32, home: Point, relay: bool) -> Self {
        let dx = match (seed / 2) % 3 {
            0 => -90,
            1 => 0,
            _ => 90,
        };
        Self::with_offset(dx, home, relay)
    }
    fn with_offset(dx: i32, home: Point, relay: bool) -> Self {
        Self {
            sites: [Point::px(1800 + dx, 840), Point::px(1800 - dx, 1560)],
            visits: [Visit::default(); 2],
            phase: Phase::Home,
            target: None,
            leader: Ant::resting(0, home),
            established: 0,
            delivered: 0,
            attempts_lost: 0,
            last_enemy: None,
            visible_enemy: 0,
            relay,
        }
    }
    fn crew(&self) -> usize {
        if self.relay { 0 } else { CREW }
    }
    fn travelling(&self) -> bool {
        matches!(self.phase, Phase::Gathering | Phase::March | Phase::Retreat)
    }
    pub(super) fn hub(&self) -> Option<Point> {
        (self.phase == Phase::Settled).then_some(self.leader.pos)
    }
    fn occupied(&self, i: usize) -> bool {
        self.phase == Phase::Settled && self.target == Some(i)
    }
    pub(super) fn reserved(&self) -> usize {
        if self.travelling() { self.crew() } else { 0 }
    }
    fn can_send(&self, i: usize, c: &Colony) -> bool {
        self.phase == Phase::Home
            && self.visits[i].tick.is_some()
            && self.visits[i].owner == 0
            && c.food[0] >= PROVISIONS[0] + FLOOR
            && c.food[1] >= PROVISIONS[1]
            && c.n > self.crew() + usize::from(c.nursing > 0)
    }
    fn observe(&mut self, fog: &mut Fog, enemy: Self, tick: u32) {
        if let Some(h) = self.hub() {
            let (x, y) = pixels(h);
            fog.reveal(x, y, 310);
        }
        if self.travelling() {
            let (x, y) = pixels(self.leader.pos);
            fog.reveal(x, y, 155);
        }
        for (i, p) in self.sites.iter().enumerate() {
            let (x, y) = pixels(*p);
            if fog.visible(x, y) {
                self.visits[i] = Visit {
                    tick: Some(tick),
                    owner: if self.occupied(i) {
                        1
                    } else if enemy.occupied(i) {
                        2
                    } else {
                        0
                    },
                };
            }
        }
        let (x, y) = pixels(enemy.leader.pos);
        self.visible_enemy = 0;
        if enemy.travelling() && fog.visible(x, y) {
            self.last_enemy = Some((enemy.leader.pos, tick));
            self.visible_enemy = enemy.phase as u8;
        }
    }
    pub(super) fn write(&self, c: &Colony, v: &mut [f32]) {
        let (x, y) = pixels(self.leader.pos);
        let progress = self.target.map_or(0., |i| {
            let site = self.sites[i];
            1. - self.leader.pos.distance(site) as f32 / c.nest.distance(site) as f32
        });
        let (ex, ey, et) = self.last_enemy.map_or((-1, -1, -1.), |(p, t)| {
            let (x, y) = pixels(p);
            (x, y, t as f32 / HZ as f32)
        });
        v[552..572].copy_from_slice(&[
            1.,
            self.phase as u8 as f32,
            self.target.map_or(-1., |i| i as f32),
            x as f32,
            y as f32,
            self.established as f32 / HZ as f32,
            self.delivered as f32,
            self.attempts_lost as f32,
            PROVISIONS[0] as f32,
            PROVISIONS[1] as f32,
            FLOOR as f32,
            self.crew() as f32,
            progress.clamp(0., 1.),
            self.visible_enemy as f32,
            if self.visible_enemy > 0 {
                ex as f32
            } else {
                -1.
            },
            if self.visible_enemy > 0 {
                ey as f32
            } else {
                -1.
            },
            u8::from(self.last_enemy.is_some()) as f32,
            ex as f32,
            ey as f32,
            et,
        ]);
        for (i, visit) in self.visits.iter().enumerate() {
            if let Some(t) = visit.tick {
                let (x, y) = pixels(self.sites[i]);
                let b = 576 + i * 8;
                v[b..b + 7].copy_from_slice(&[
                    1.,
                    x as f32,
                    y as f32,
                    visit.owner as f32,
                    u8::from(c.fog.visible(x, y)) as f32,
                    t as f32 / HZ as f32,
                    u8::from(self.can_send(i, c)) as f32,
                ]);
            }
        }
    }
}

impl Colony {
    pub(super) fn dispatch(&mut self, i: usize) {
        let Some(f) = self.frontier.as_ref() else {
            return;
        };
        if !f.can_send(i, self) {
            return;
        }
        let needed = f.crew().saturating_sub(self.free());
        for _ in 0..needed {
            self.steal(NONE)
        }
        self.food[0] -= PROVISIONS[0];
        self.food[1] -= PROVISIONS[1];
        let f = self.frontier.as_mut().unwrap();
        f.phase = Phase::Gathering;
        f.target = Some(i);
        f.leader = Ant::resting(0, self.nest);
        f.leader.goal = f.sites[i];
    }
    // An escort can join only at home and only after its last delivery.
    // Gathering outranks dispatch, so a busy trail cannot starve the caravan.
    pub(super) fn gather(&mut self) -> bool {
        let Some(f) = &mut self.frontier else {
            return false;
        };
        if f.phase != Phase::Gathering {
            return false;
        }
        let mut missing = f.crew() - self.ants[1..self.n].iter().filter(|a| a.state == 4).count();
        for a in &mut self.ants[1..self.n] {
            if missing == 0 {
                break;
            }
            if a.state == 0 {
                a.state = 4;
                missing -= 1;
            }
        }
        if missing > 0 {
            return true;
        }
        f.phase = Phase::March;
        for a in &mut self.ants[1..self.n] {
            if a.state == 4 {
                a.state = 5;
            }
        }
        false
    }
    fn advance(&mut self) -> Option<usize> {
        let f = self.frontier.as_mut()?;
        if !matches!(f.phase, Phase::March | Phase::Retreat) {
            return None;
        }
        let arrived = f.leader.walk(MARCH_SPEED);
        let dir = if f.leader.facing.0 < 0 { -1 } else { 1 };
        for (a, (dx, dy)) in self.ants[1..self.n]
            .iter_mut()
            .filter(|a| a.state == 5)
            .zip([(-18, 14), (-18, -14), (-37, 0)])
        {
            a.pos = Point(
                f.leader.pos.0 + dx * SCALE * dir,
                f.leader.pos.1 + dy * SCALE * dir,
            );
            a.facing = f.leader.facing;
        }
        if !arrived {
            return None;
        }
        if f.phase == Phase::Retreat {
            f.phase = Phase::Home;
            f.target = None;
            self.release_escorts(false);
            None
        } else {
            f.target
        }
    }
    fn release_escorts(&mut self, forward: bool) {
        let origin = self.frontier.unwrap().leader.pos;
        for (id, a) in self.ants[..self.n].iter_mut().enumerate() {
            if a.state == 5 {
                *a = Ant::resting(id, origin);
                a.forward = forward;
            }
        }
    }
}

impl World {
    /// Skirmish layout v2. Yard 8 remains the original fixed practice race.
    /// The campaign and all existing expedition recordings still use v1.
    #[cfg(skirmish)]
    #[allow(dead_code)]
    pub fn skirmish(seed: u32) -> Self {
        if seed == 7 {
            return Self::expedition(seed);
        }
        Self::roaming_yard(seed, layout::roaming::generate(seed))
    }

    #[cfg(all(test, skirmish))]
    #[allow(dead_code)]
    pub fn placed_skirmish(seed: u32, south: [bool; 2]) -> Self {
        Self::roaming_yard(seed, layout::roaming::placed(seed, south))
    }

    #[cfg(skirmish)]
    fn roaming_yard(seed: u32, (nests, sites): ([(i32, i32); 2], [Site; SLOTS])) -> Self {
        let mut world = Self::from_layout(seed, nests, sites);
        // Both planters on the midline. The two home rows can coincide.
        for c in &mut world.sides {
            c.frontier = Some(Frontier::with_offset(0, c.nest, false));
        }
        world.observe();
        world
    }

    /// Yard 8 (seed 7) keeps the reference layout. New yards can put
    /// richer caches on the edges. No variant bit crosses the fog boundary.
    #[allow(dead_code)]
    pub fn expedition(seed: u32) -> Self {
        Self::variant(seed, (seed ^ 7).wrapping_mul(0x9e37_79b9) >> 30)
    }
    pub fn variant(seed: u32, variant: u32) -> Self {
        let mut world = Self::planter(seed);
        super::mix::shift(&mut world.sites, variant);
        world.stock = world.sites.map(|s| s.stock);
        world.observe();
        world
    }
    pub fn planter(seed: u32) -> Self {
        Self::frontier(seed, false)
    }
    // Control for paired experiments. A supply packet still takes time to
    // reach the hub, but no workers have to leave their jobs to escort it.
    #[allow(dead_code)]
    pub fn relay(seed: u32) -> Self {
        Self::frontier(seed, true)
    }
    fn frontier(seed: u32, relay: bool) -> Self {
        let mut w = Self::new(seed);
        for c in &mut w.sides {
            c.frontier = Some(Frontier::new(seed, c.nest, relay))
        }
        w.observe();
        w
    }
    pub(super) fn survey(&mut self) {
        let views = self.sides.each_ref().map(|s| s.frontier.unwrap());
        for (i, c) in self.sides.iter_mut().enumerate() {
            c.frontier
                .as_mut()
                .unwrap()
                .observe(&mut c.fog, views[1 - i], self.tick);
        }
    }
    pub(super) fn advance_convoys(&mut self) {
        let [a, b] = &mut self.sides;
        let arrivals = [a.advance(), b.advance()];
        // A tie denies both colonies the site. No hidden seat priority.
        for (i, arrived) in arrivals.iter().enumerate() {
            let Some(site) = *arrived else { continue };
            let blocked =
                arrivals[1 - i] == Some(site) || self.sides[1 - i].frontier.unwrap().occupied(site);
            let c = &mut self.sides[i];
            let f = c.frontier.as_mut().unwrap();
            if blocked {
                f.phase = Phase::Retreat;
                f.attempts_lost += 1;
                f.leader.goal = c.nest;
            } else {
                f.phase = Phase::Settled;
                f.established = self.tick;
                c.release_escorts(true);
            }
        }
    }
}

#[cfg(test)]
#[test]
fn unexplored_variants_share_the_same_opening_view_and_orders() {
    for seed in 0..64 {
        let base = World::planter(seed);
        for v in 0..4 {
            let variant = World::variant(seed, v);
            for seat in 0..2 {
                let a = base.view(seat);
                let b = variant.view(seat);
                assert!(a == b, "seed {seed}, variant {v}, seat {seat}");
                assert_eq!(crate::rival::decide(&a, 0), crate::rival::decide(&b, 0));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ready(seed: u32) -> World {
        let mut world = World::planter(seed);
        for c in &mut world.sides {
            c.food = [24, 8];
            c.frontier.as_mut().unwrap().visits[0].tick = Some(0);
        }
        world
    }
    const SEND: Cmd = (-1, -1, 34);

    #[test]
    fn ties_turn_back_both_caravans_and_never_refund_provisions() {
        // Seed 2 puts the planter exactly halfway between both nests.
        let mut world = ready(2);
        world.step_pair(SEND, SEND);
        for _ in 0..18 * HZ {
            world.step_pair(WAIT, WAIT)
        }
        for s in &world.sides {
            let f = s.frontier.unwrap();
            assert!(f.phase == Phase::Retreat);
            assert_eq!(f.attempts_lost, 1);
            assert_eq!(s.free(), 3);
        }
        for _ in 0..18 * HZ {
            world.step_pair(WAIT, WAIT)
        }
        for s in &world.sides {
            let f = s.frontier.unwrap();
            assert!(f.phase == Phase::Home);
            assert_eq!(s.free(), 6);
            assert_eq!(s.food, [14 - world.tick * 7 / UPKEEP, 4]);
            assert!(s.ants[..s.n].iter().all(|a| a.state == 0 && !a.forward));
        }
    }

    #[test]
    fn losing_a_contested_site_is_local_and_the_crew_walks_home() {
        for seed in [0, 4] {
            let mut world = ready(seed);
            world.step_pair(SEND, SEND);
            for _ in 0..18 * HZ {
                world.step_pair(WAIT, WAIT)
            }
            let winner = usize::from(seed == 4);
            assert!(world.sides[winner].frontier.unwrap().occupied(0));
            let loser = &world.sides[1 - winner];
            let f = loser.frontier.unwrap();
            assert!(f.phase == Phase::Retreat);
            assert_eq!(f.attempts_lost, 1);
            assert_eq!(f.visits[0].owner, 2);
            assert_eq!(
                loser.ants[..loser.n]
                    .iter()
                    .filter(|a| a.state == 5)
                    .count(),
                3
            );
            for _ in 0..18 * HZ {
                world.step_pair(WAIT, WAIT)
            }
            let loser = &world.sides[1 - winner];
            assert_eq!(loser.free(), 6);
            assert_eq!(loser.food, [14 - world.tick * 7 / UPKEEP, 4]);
            assert_eq!(world.view(1 - winner)[582], 0.);
        }
    }

    #[test]
    fn nursing_at_the_daughter_keeps_both_new_workers_there() {
        let mut world = ready(2);
        world.sides[0].food = [40, 12];
        world.step_pair(SEND, WAIT);
        for _ in 0..18 * HZ {
            world.step_pair(WAIT, WAIT)
        }
        let hub = world.sides[0].frontier.unwrap().hub().unwrap();
        assert!(world.sides[0].ants[1].forward);
        world.step_pair((-1, -1, 33), WAIT);
        for _ in 0..12 * HZ {
            world.step_pair(WAIT, WAIT)
        }
        let s = &world.sides[0];
        assert_eq!(s.broods, 1);
        assert!(
            s.ants[7..9]
                .iter()
                .all(|a| a.forward && a.pos.distance(hub) < 80 * SCALE)
        );
        assert!(
            s.ants[4..7]
                .iter()
                .all(|a| !a.forward && a.pos.distance(s.nest) < 80 * SCALE)
        );
    }

    #[test]
    fn the_hub_updates_visible_food_without_a_scout() {
        let mut world = ready(2);
        world.step_pair(SEND, WAIT);
        for _ in 0..18 * HZ {
            world.step_pair(WAIT, WAIT)
        }
        let p = world.sides[0].frontier.unwrap().hub().unwrap();
        let (x, y) = pixels(p);
        world.sites[0].x = x + 230;
        world.sites[0].y = y;
        world.stock[0] = 2;
        world.observe();
        let v = world.view(0);
        assert_eq!((v[44], v[51], v[42]), (1., 1., 2.));
        world.stock[0] = 0;
        world.observe();
        assert_eq!(world.view(0)[42], 0.);
    }
}
