//! Independent Rust first-play experiment. Call step at a fixed 30 Hz.
type Point = (f32, f32);
const NEST: Point = (170., 430.);
const POT: Point = (570., 440.);
const WATER: Point = (745., 265.);
const SOURCES: [Point; 3] = [NEST, (1010., 300.), (900., 630.)];
const BENDS: [Point; 3] = [NEST, (540., 245.), (505., 630.)];
const GOAL: u32 = 40;
const END: u32 = 150 * 30;
const NONE: Point = (-1., -1.);

fn dist(a: Point, b: Point) -> f32 {
    ((a.0 - b.0).powi(2) + (a.1 - b.1).powi(2)).sqrt()
}
fn outside(p: Point, r: f32) -> Point {
    let d = dist(p, POT);
    if d >= r {
        p
    } else if d < 0.001 {
        (POT.0, POT.1 - r)
    } else {
        (POT.0 + (p.0 - POT.0) * r / d, POT.1 + (p.1 - POT.1) * r / d)
    }
}

#[derive(Clone, Copy)]
struct Ant {
    p: Point,
    angle: f32,
    route: usize,
    state: u8,
    load: u8,
    via: bool,
    dest: Point,
}
impl Ant {
    fn start(&mut self, route: usize, state: u8, dest: Point) {
        self.route = route;
        self.state = state;
        self.dest = dest;
        self.via = route > 0
            && if state == 1 {
                self.p.0 < BENDS[route].0 - 5.
            } else {
                self.p.0 > BENDS[route].0 + 5.
            };
    }
    fn walk(&mut self, id: usize) -> bool {
        let lane = if id == 0 {
            0.
        } else {
            (id % 9) as f32 * 3. - 12.
        };
        let mut to = self.dest;
        if self.via {
            to = BENDS[self.route];
            to.1 += lane;
        }
        let speed = if id == 0 {
            184.
        } else {
            111. + ((id * 7) % 17) as f32
        };
        let step = speed / 30.;
        let d = dist(to, self.p);
        if d <= step {
            self.p = to;
            if self.via {
                self.via = false;
                return false;
            }
            return true;
        }
        let (mut dx, mut dy) = ((to.0 - self.p.0) / d, (to.1 - self.p.1) / d);
        let next = (self.p.0 + dx * step, self.p.1 + dy * step);
        // Direct clicks can approach from either side of the pot. Follow its rim
        // until the straight segment is clear again.
        if dist(next, POT) < 134. {
            let x = self.p.0 - POT.0;
            let y = self.p.1 - POT.1;
            let sign = if x * dy - y * dx >= 0. { 1. } else { -1. };
            let len = dist(self.p, POT);
            dx = -sign * y / len;
            dy = sign * x / len;
        }
        self.angle = dy.atan2(dx);
        self.p = (self.p.0 + dx * step, self.p.1 + dy * step);
        false
    }
}
pub struct World {
    ants: [Ant; 19],
    tick: u32,
    food: u32,
    lost: u32,
    policy: usize,
    scent: [f32; 3],
    found: [bool; 3],
    stock: [u32; 3],
}

impl Default for World {
    fn default() -> Self {
        Self::new()
    }
}
impl World {
    pub fn new() -> Self {
        let ants = std::array::from_fn(|i| {
            let angle = i as f32 * 2.4;
            let radius = if i == 0 {
                0.
            } else {
                24. + (i % 3) as f32 * 14.
            };
            Ant {
                p: (NEST.0 + radius * angle.cos(), NEST.1 + radius * angle.sin()),
                angle,
                route: 0,
                state: 0,
                load: 0,
                via: false,
                dest: NONE,
            }
        });
        Self {
            ants,
            tick: 0,
            food: 0,
            lost: 0,
            policy: 3,
            scent: [0.; 3],
            found: [false; 3],
            stock: [0, 30, 30],
        }
    }
    fn weather(&self) -> (usize, f32) {
        let t = self.tick % (46 * 30);
        let (phase, end) = if t < 30 * 30 {
            (0, 30)
        } else if t < 36 * 30 {
            (1, 36)
        } else {
            (2, 46)
        };
        (phase, end as f32 - t as f32 / 30.)
    }
    fn dispatch(&mut self, phase: usize) {
        let mut counts = [0; 3];
        for a in &self.ants[1..] {
            counts[a.route] += 1;
        }
        let mut scores = [0.; 3];
        for r in 1..=2 {
            if !self.found[r] || self.stock[r] == 0 {
                continue;
            }
            let cap = 3 + (self.scent[r] * 15.) as usize;
            if counts[r] >= cap {
                continue;
            }
            if self.policy != 3
                && self.found[self.policy]
                && self.stock[self.policy] > 0
                && self.policy != r
            {
                continue;
            }
            let risk = if r == 1 && phase != 0 && self.policy != 1 {
                0.
            } else {
                1.
            };
            scores[r] = risk * (0.4 + self.scent[r]) * (cap - counts[r]) as f32;
        }
        let r = if scores[1] >= scores[2] { 1 } else { 2 };
        if scores[r] == 0. {
            return;
        }
        if let Some(a) = self.ants[1..].iter_mut().find(|a| a.state == 0) {
            a.start(r, 1, SOURCES[r]);
        }
    }
    pub fn step(&mut self, x: f32, y: f32, action: u32) {
        if self.food >= GOAL || self.tick >= END {
            return;
        }
        if (1..=3).contains(&action) {
            self.policy = action as usize;
        }
        let lead = &mut self.ants[0];
        if x >= 0. && y >= 0. && lead.state < 2 {
            let mut point = outside((x.clamp(10., 1190.), y.clamp(10., 750.)), 140.);
            let mut r = 0;
            for (j, &source) in SOURCES.iter().enumerate() {
                if dist(point, source) < 69. {
                    point = source;
                    r = j;
                    break;
                }
            }
            lead.start(r, 1, point);
        }
        let (phase, _) = self.weather();
        for s in &mut self.scent[1..] {
            *s = (*s - 0.00015).max(0.)
        }
        if phase == 2 {
            self.scent[1] *= 0.98;
        }
        if self.tick.is_multiple_of(22) {
            self.dispatch(phase)
        }
        for (id, a) in self.ants.iter_mut().enumerate() {
            if a.state == 0 {
                continue;
            }
            if phase == 2 && a.state != 3 && dist(a.p, WATER) < 113. {
                self.lost += u32::from(a.load);
                self.stock[a.route] += u32::from(a.load);
                a.load = 0;
                a.start(1, 3, NEST);
            }
            if !a.walk(id) {
                continue;
            }
            let r = a.route;
            if a.state == 1 && r != 0 {
                a.load = self.stock[r].min(if r == 1 { 2 } else { 1 }) as u8;
                self.stock[r] -= u32::from(a.load);
                a.start(r, 2, NEST);
            } else {
                if a.load > 0 {
                    self.food += u32::from(a.load);
                    self.found[r] = true;
                    self.scent[r] = (self.scent[r] + 0.19).min(1.);
                }
                if id > 0 {
                    let angle = id as f32 * 2.4;
                    let radius = 24. + (id % 3) as f32 * 14.;
                    a.p = (NEST.0 + radius * angle.cos(), NEST.1 + radius * angle.sin());
                }
                a.load = 0;
                a.start(0, 0, NONE);
            }
        }
        self.tick += 1;
    }
    pub fn snapshot(&self) -> Vec<f32> {
        let (phase, remaining) = self.weather();
        let end = if self.food >= GOAL {
            1.
        } else if self.tick >= END {
            2.
        } else {
            0.
        };
        let dest = self.ants[0].dest;
        let mut out = vec![
            self.tick as f32 / 30.,
            self.food as f32,
            GOAL as f32,
            phase as f32,
            remaining,
            self.scent[1],
            self.scent[2],
            self.found[1] as u8 as f32,
            self.found[2] as u8 as f32,
            self.policy as f32,
            self.lost as f32,
            end,
            dest.0,
            dest.1,
        ];
        for a in self.ants {
            out.extend([
                a.p.0,
                a.p.1,
                a.angle,
                a.load as f32,
                a.route as f32,
                a.state as f32,
            ]);
        }
        out.extend([self.stock[1] as f32, self.stock[2] as f32]);
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn both_openings_can_win_and_conserve_supplies() {
        for r in [1, 2] {
            let mut w = World::new();
            let p = SOURCES[r];
            w.step(p.0, p.1, 0);
            for t in 1..END {
                let next = if t == 450 { SOURCES[3 - r] } else { NONE };
                w.step(next.0, next.1, 0);
                assert_eq!(
                    w.food
                        + w.stock[1]
                        + w.stock[2]
                        + w.ants.iter().map(|a| u32::from(a.load)).sum::<u32>(),
                    60
                );
                for a in &w.ants {
                    assert!(dist(a.p, POT) > 130.);
                }
            }
            assert!(w.found[1] && w.found[2]);
            assert!(w.food >= GOAL);
            assert_eq!(w.snapshot().len(), 130);
        }
    }
}
