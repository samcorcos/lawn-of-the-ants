//! Local-space steering at 30 Hz. Only the static rock visibility graph is
//! cached. No per-ant history survives a call, so slot reuse is harmless.
use std::cell::RefCell;
use std::f32::consts::{PI, TAU};

#[derive(Clone, Copy, Debug)]
pub struct Rock {
    pub x: f32,
    pub y: f32,
    pub r: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Body {
    pub x: f32,
    pub y: f32,
    pub a: f32,
    pub speed: f32,
    pub tx: f32,
    pub ty: f32,
    pub max: f32,
}
#[derive(Clone, Copy, Default)]
struct V(f32, f32);
impl std::ops::Add for V {
    type Output = Self;
    fn add(self, r: Self) -> Self {
        Self(self.0 + r.0, self.1 + r.1)
    }
}
impl std::ops::Sub for V {
    type Output = Self;
    fn sub(self, r: Self) -> Self {
        Self(self.0 - r.0, self.1 - r.1)
    }
}
impl std::ops::Mul<f32> for V {
    type Output = Self;
    fn mul(self, k: f32) -> Self {
        Self(self.0 * k, self.1 * k)
    }
}
impl V {
    fn dot(self, r: Self) -> f32 {
        self.0 * r.0 + self.1 * r.1
    }
    fn sq(self) -> f32 {
        self.dot(self)
    }
    fn len(self) -> f32 {
        self.sq().sqrt()
    }
    fn unit(self) -> Self {
        self * (1. / self.len().max(0.001))
    }
    fn right(self) -> Self {
        Self(-self.1, self.0)
    }
    fn angle(self) -> f32 {
        self.1.atan2(self.0)
    }
    fn direction(a: f32) -> Self {
        let (s, c) = a.sin_cos();
        Self(c, s)
    }
    fn clip(self) -> Self {
        Self(self.0.clamp(12., 3588.), self.1.clamp(12., 2388.))
    }
}
impl Body {
    fn pos(&self) -> V {
        V(self.x, self.y)
    }
}
impl Rock {
    fn pos(&self) -> V {
        V(self.x, self.y)
    }
}

const CLEAR: f32 = 12.;
fn free(a: V, b: V, rocks: &[Rock]) -> bool {
    let dir = b - a;
    let inv = 1. / dir.sq().max(1e-6);
    rocks.iter().all(|r| {
        let c = r.pos() - a;
        let k = c.dot(dir);
        // A crowded worker touching a rock can always leave it.
        if k <= 0. {
            return true;
        }
        (c - dir * (k * inv).min(1.)).sq() >= (r.r + CLEAR - 0.01).powi(2)
    })
}
fn outside(mut p: V, rocks: &[Rock]) -> V {
    p = p.clip();
    for r in rocks {
        let d = p - r.pos();
        let limit = r.r + CLEAR;
        if d.sq() < limit * limit {
            let n = if d.sq() < 1e-6 { V(1., 0.) } else { d.unit() };
            p = (r.pos() + n * limit).clip()
        }
    }
    p
}

#[derive(Default)]
struct Map {
    rocks: Vec<Rock>,
    points: Vec<V>,
    costs: Vec<f32>,
    ends: Vec<(usize, f32)>,
}
thread_local! { static MAP:RefCell<Map>=RefCell::new(Map::default()); }
impl Map {
    fn prepare(&mut self, rocks: &[Rock]) {
        if self.rocks.len() == rocks.len()
            && self
                .rocks
                .iter()
                .zip(rocks)
                .all(|(a, b)| a.x == b.x && a.y == b.y && a.r == b.r)
        {
            return;
        }
        self.rocks = rocks.to_vec();
        self.points.clear();
        for r in rocks {
            // Circumscribed polygons keep adjacent chords outside the rock.
            let count = if r.r > 130. { 16 } else { 10 };
            let radius = (r.r + CLEAR + 5.) / (PI / count as f32).cos();
            for i in 0..count {
                let v = r.pos() + V::direction(TAU * i as f32 / count as f32) * radius;
                if (v - v.clip()).sq() < 0.01
                    && rocks
                        .iter()
                        .all(|q| (v - q.pos()).sq() >= (q.r + CLEAR).powi(2))
                {
                    self.points.push(v);
                }
            }
        }
        let n = self.points.len();
        let mut d = vec![f32::INFINITY; n * n];
        for (i, &a) in self.points.iter().enumerate() {
            d[i * n + i] = 0.;
            for (j, &b) in self.points[..i].iter().enumerate() {
                if free(a, b, rocks) {
                    d[i * n + j] = (a - b).len();
                    d[j * n + i] = d[i * n + j];
                }
            }
        }
        for k in 0..n {
            for i in 0..n {
                let ik = d[i * n + k];
                if !ik.is_finite() {
                    continue;
                }
                for j in 0..n {
                    d[i * n + j] = d[i * n + j].min(ik + d[k * n + j]);
                }
            }
        }
        self.costs = d;
    }
    fn next(&mut self, p: V, g: V, rocks: &[Rock]) -> V {
        if free(p, g, rocks) {
            return g;
        }
        let n = self.points.len();
        self.ends.clear();
        for (i, &v) in self.points.iter().enumerate() {
            if free(g, v, rocks) {
                self.ends.push((i, (v - g).len()));
            }
        }
        let mut best = f32::INFINITY;
        let mut aim = g;
        for (i, &v) in self.points.iter().enumerate() {
            let d = (p - v).len();
            if d < 1. || d + (v - g).len() >= best || !free(p, v, rocks) {
                continue;
            }
            let row = &self.costs[i * n..(i + 1) * n];
            let mut via = f32::INFINITY;
            for &(j, cost) in &self.ends {
                via = via.min(row[j] + cost);
            }
            if d + via < best {
                best = d + via;
                aim = v;
            }
        }
        aim
    }
}

pub fn destination((x, y): (f32, f32), rocks: &[Rock]) -> (f32, f32) {
    let p = outside(V(x, y), rocks);
    (p.0, p.1)
}
// Preview the static route only. Live spacing adapts to passing ants.
pub fn preview(start: (f32, f32), goal: (f32, f32), rocks: &[Rock]) -> Vec<(f32, f32)> {
    MAP.with_borrow_mut(|map| {
        map.prepare(rocks);
        let mut pos = V(start.0, start.1);
        let end = outside(V(goal.0, goal.1), rocks);
        let mut path = vec![start];
        for _ in 0..28 {
            let next = map.next(pos, end, rocks);
            path.push((next.0, next.1));
            if (next - end).sq() < 1. || (next - pos).sq() < 0.01 {
                break;
            }
            pos = next;
        }
        path
    })
}
pub fn advance(bodies: &mut [Body], rocks: &[Rock]) {
    MAP.with_borrow_mut(|map| {
        map.prepare(rocks);
        let mut desired = Vec::with_capacity(bodies.len());
        for b in bodies.iter() {
            let p = b.pos();
            let target = outside(V(b.tx, b.ty), rocks);
            let dist = (p - target).len();
            if b.max <= 0. || dist < 2. {
                desired.push((V::default(), 0.));
                continue;
            }
            let route = (map.next(p, target, rocks) - p).unit();
            desired.push((
                route,
                b.max
                    .min((2. * b.max * 6. * (dist - 1.)).sqrt())
                    .min(dist * 24.),
            ));
        }
        let mut shifts = vec![V::default(); bodies.len()];
        for (i, b) in bodies.iter().enumerate() {
            let (u, max) = desired[i];
            if max == 0. {
                continue;
            }
            for (j, q) in bodies.iter().enumerate() {
                if i == j {
                    continue;
                }
                let sep = q.pos() - b.pos();
                let gap = sep.sq();
                if gap > 100. * 100. {
                    continue;
                }
                let along = sep.dot(u);
                let across = sep.dot(u.right());
                let (v, speed) = desired[j];
                if along > 0. && across.abs() < 32. {
                    let closing = (max - speed * u.dot(v)).max(0.);
                    let horizon = (34. + closing * 0.30).min(100.);
                    if along < horizon {
                        // Opposite streams pass on their respective right.
                        let side = if across > 6. { -1. } else { 1. };
                        let avoid = (1. - along / horizon) * (1. - across.abs() / 32.);
                        shifts[i] = shifts[i] + u.right() * (side * avoid * 1.7);
                    }
                }
                if gap < 30. * 30. {
                    shifts[i] = shifts[i] - sep.unit() * ((30. - gap.sqrt()) * 0.045);
                }
            }
        }
        for (i, b) in bodies.iter_mut().enumerate() {
            if b.max <= 0. {
                b.speed = 0.;
                continue;
            }
            let (route, speed) = desired[i];
            let mut aim_speed = speed;
            if speed > 0. {
                let side = route.right();
                // As a worker reaches its assigned slot, let separation handle
                // the final approach instead of continually steering around it.
                let approach = ((V(b.tx, b.ty) - b.pos()).len() / 160.).min(1.);
                let aim =
                    (route + side * (shifts[i].dot(side).clamp(-1.45, 1.45) * approach)).angle();
                let mut delta = (aim - b.a + PI).rem_euclid(TAU) - PI;
                if delta.abs() > PI - 0.001 {
                    delta = PI;
                }
                b.a = (b.a + delta.clamp(-0.39, 0.39) + PI).rem_euclid(TAU) - PI;
                aim_speed *= (aim - b.a).cos().max(0.);
            }
            let step = b.max.max(b.speed).max(45.) / 5.;
            b.speed += (aim_speed - b.speed).clamp(-step * 2., step);
            let next = outside(b.pos() + V::direction(b.a) * (b.speed / 30.), rocks);
            b.x = next.0;
            b.y = next.1;
        }
        // Resolve residual contact in four bounded passes. Parked bodies
        // do not slide, even in combat, while walkers yield to them.
        for pass in 0..4 {
            shifts.fill(V::default());
            for (i, b) in bodies.iter().enumerate() {
                for (j, q) in bodies[..i].iter().enumerate() {
                    let d = b.pos() - q.pos();
                    if d.sq() >= 25. * 25. {
                        continue;
                    }
                    let axis = if d.sq() < 1e-6 {
                        V::direction((i * 37 + j * 53) as f32)
                    } else {
                        d.unit()
                    };
                    let force = axis * ((25. - d.len()) * 0.46);
                    // Let a parked formation open a gap for a later arrival
                    // whose destination lies beyond it.
                    let left = (V(b.tx, b.ty) - b.pos()).len();
                    let right = (V(q.tx, q.ty) - q.pos()).len();
                    let weight = if pass < 3 && left.min(right) < 42. {
                        ((right - left) / 50.).clamp(-0.65, 0.65)
                    } else {
                        0.
                    };
                    if b.max > 0. {
                        shifts[i] = shifts[i] + force * (1. + weight);
                    }
                    if q.max > 0. {
                        shifts[j] = shifts[j] - force * (1. - weight);
                    }
                }
            }
            for (b, s) in bodies.iter_mut().zip(&shifts) {
                if s.sq() > 1e-8 {
                    let next = outside(b.pos() + *s * (1.8 / s.len().max(1.8)), rocks);
                    b.x = next.0;
                    b.y = next.1;
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    fn yard() -> Vec<Rock> {
        let mut r = vec![Rock {
            x: 1800.,
            y: 1200.,
            r: 305.,
        }];
        for (x, y, z) in [
            (1100., 1100., 135.),
            (1370., 540., 93.),
            (780., 1720., 110.),
            (1550., 1830., 108.),
            (800., 700., 80.),
        ] {
            for x in [x, 3600. - x] {
                r.push(Rock { x, y, r: z });
            }
        }
        r
    }
    fn walker(x: f32, y: f32, tx: f32, ty: f32) -> Body {
        Body {
            x,
            y,
            tx,
            ty,
            max: 110.,
            speed: 0.,
            a: (ty - y).atan2(tx - x),
        }
    }
    fn arrived(b: &Body) -> bool {
        (b.pos() - V(b.tx, b.ty)).len() <= 40.
    }
    #[test]
    fn crossing() {
        let r = yard();
        let mut ants = [walker(455., 1200., 3145., 1200.)];
        for _ in 0..1050 {
            advance(&mut ants, &r);
            for b in ants {
                for stone in &r {
                    assert!((stone.pos() - b.pos()).len() >= stone.r + CLEAR - 0.01);
                }
            }
        }
        assert!(arrived(&ants[0]), "{ants:?}");
    }
    #[test]
    fn turnaround() {
        let mut ants = [walker(450., 1200., 900., 1200.)];
        ants[0].max = 155.;
        for _ in 0..30 {
            advance(&mut ants, &[]);
        }
        let x = ants[0].x;
        ants[0].tx = 400.;
        for _ in 0..60 {
            let old = ants[0];
            advance(&mut ants, &[]);
            let b = ants[0];
            let delta = (b.a - old.a + PI).rem_euclid(TAU) - PI;
            assert!(delta.abs() <= 0.391);
            assert!(b.x <= x + 6.);
            assert!((b.pos() - old.pos()).len() <= 5.18);
        }
        assert!(arrived(&ants[0]), "{ants:?}");
    }
    #[test]
    fn streams() {
        let r = yard();
        let mut ants = vec![];
        for i in 0..15 {
            let y = 1200. + (i % 3) as f32 * 29.;
            let x = 455. + (i / 3) as f32 * 29.;
            ants.push(walker(x, y, 3600. - x, y));
            ants.push(walker(3600. - x, y, x, y));
        }
        let mut min = 100_f32;
        let mut reached = vec![false; ants.len()];
        for _ in 0..1200 {
            advance(&mut ants, &r);
            for (i, b) in ants.iter().enumerate() {
                if arrived(b) {
                    reached[i] = true;
                }
                for q in &ants[..i] {
                    min = min.min((q.pos() - b.pos()).len());
                }
                for stone in &r {
                    assert!((stone.pos() - b.pos()).len() >= stone.r + CLEAR - 0.01);
                }
            }
        }
        let count = reached.iter().filter(|r| **r).count();
        eprintln!("{count} reached, min spacing {min}");

        assert_eq!(count, ants.len());
        assert!(min > 19.);
    }

    #[test]
    fn immobile() {
        let mut w = [
            walker(420., 300., 700., 300.),
            walker(500., 300., 900., 300.),
        ];
        w[1].max = 0.;
        w[1].speed = 100.;
        for _ in 0..140 {
            advance(&mut w, &[]);
            assert_eq!(w[1].x, 500.);
            assert_eq!(w[1].y, 300.);
        }
        assert!(arrived(&w[0]), "{w:?}");
    }
    #[test]
    fn detours() {
        let r = yard();
        let mut seed = 50267u32;
        let mut point = || loop {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            let p = V(
                20. + (seed % 3560) as f32,
                20. + (seed.rotate_left(16) % 2360) as f32,
            );
            if (outside(p, &r) - p).sq() < 0.1 {
                break p;
            }
        };
        let mut arrived_n = 0;
        for _ in 0..120 {
            let (p, g) = (point(), point());
            let mut bodies = [walker(p.0, p.1, g.0, g.1)];
            for _ in 0..1400 {
                advance(&mut bodies, &r);
                if arrived(&bodies[0]) {
                    arrived_n += 1;
                    break;
                }
            }
            if !arrived(&bodies[0]) {
                eprintln!("failed {bodies:?}");
            }
        }
        assert_eq!(arrived_n, 120);
    }

    #[test]
    fn pinch() {
        let rocks = [
            Rock {
                x: 1800.,
                y: 1040.,
                r: 120.,
            },
            Rock {
                x: 1800.,
                y: 1360.,
                r: 120.,
            },
        ];
        let mut ants = vec![];
        for i in 0..28 {
            let y = 1200. + (i % 4) as f32 * 28. - 42.;
            let x = 1040. + (i / 4) as f32 * 28.;
            ants.push(walker(x, y, 3600. - x, y));
            ants.push(walker(3600. - x, y, x, y));
        }
        for q in ants.iter_mut().step_by(2) {
            q.max = 86.;
        }
        let mut reached = vec![false; ants.len()];
        let mut min = 100_f32;
        for _ in 0..1050 {
            advance(&mut ants, &rocks);
            for (i, q) in ants.iter().enumerate() {
                if arrived(q) {
                    reached[i] = true;
                }
                for b in &ants[..i] {
                    min = min.min((q.pos() - b.pos()).len());
                }
                for stone in rocks {
                    assert!((q.pos() - stone.pos()).len() > stone.r + CLEAR - 0.01);
                }
            }
        }
        let count = reached.iter().filter(|r| **r).count();
        eprintln!("pinch: {count}, min separation {min}");

        assert_eq!(count, ants.len());
        assert!(min > 18.);
    }
    #[test]
    fn replay_after_map_change() {
        let course = yard();
        let mut scout = walker(455., 1200., 3145., 1200.);
        // Change the destination to a rock center midway through a route.
        // Neither clipping nor the graph may overwrite the original order.
        let replay = |mut ant: Body| {
            let mut frames = Vec::new();
            for tick in 0..500 {
                if tick == 70 {
                    ant.tx = 1800.;
                }
                advance(std::slice::from_mut(&mut ant), &course);
                frames.push([ant.x, ant.y, ant.a, ant.speed, ant.tx, ant.ty]);
            }
            assert_eq!((ant.tx, ant.ty), (1800., 1200.));
            frames
        };
        let baseline = replay(scout);
        advance(&mut [], &[]);
        assert_eq!(baseline, replay(scout));
        scout.tx = 3000.;
        advance(std::slice::from_mut(&mut scout), &[]);
        assert!(scout.x > 455.);
    }
}
