// Same yard, same command stream. Branch workers walk with their actual cargo.
// The first three provisions are part of the queen's original 18-food budget.
use super::*;

#[derive(Default)]
pub(super) struct Settlement {
    pub site: i32, // 0 until departure, then public food index 10 or 11
    pub landed: bool,
    pub secured: bool,
    pub stock: i32,
    pub born: i32,
    brood: i32,
    sent: i32,
    started: u32,
}
impl Settlement {
    pub fn pos(&self, side: usize) -> Point {
        let (x, y) = self.west();
        (if side == 1 { 3600. - x } else { x }, y)
    }
    fn west(&self) -> Point {
        if self.site == 10 {
            (1540., 814.)
        } else {
            (1505., 1560.)
        }
    }
}
pub(super) fn at_home(a: &Ant, side: usize) -> bool {
    a.side == side
        && a.id != 0
        && !a.branch
        && !a.duel
        && a.load == 0
        && matches!(a.job, 0 | 5 | 8)
        && dist(a.pos(), a.home) < 156.
}
impl Game {
    pub fn retained(&self, side: usize) -> usize {
        self.ants.iter().filter(|a| at_home(a, side)).count()
    }
    pub fn settle_order(&mut self, side: usize, mask: u32, job: i32, p: i32) {
        if self.n[side].royal < 2401 {
            return;
        }
        let d = &mut self.daughters[side];
        if job == 11 || job == 12 {
            let depart = job == 11;
            if depart {
                if d.site != 0 || !matches!(p, 10 | 11) || self.food[p as usize].last[side] < 0 {
                    return;
                }
            } else if d.site == 0 {
                return;
            }
            let need = if depart { 3 } else { 1 };
            let chosen = |a: &Ant| at_home(a, side) && mask & (1 << a.id) != 0;
            if mask.count_ones() as usize != need
                || self.ants.iter().filter(|a| chosen(a)).count() != need
                || self
                    .ants
                    .iter()
                    .filter(|a| a.side == side && !a.branch && a.id != 0)
                    .count()
                    < need + 3
            {
                return;
            }
            if depart {
                d.site = p;
                d.started = self.t;
            }
            for a in self.ants.iter_mut().filter(|a| chosen(a)) {
                let amount = if d.sent < 3 {
                    1
                } else {
                    let food = self.n[side].supplies.min(3);
                    self.n[side].supplies -= food;
                    food
                };
                d.sent += 1;
                a.branch = true;
                a.home = d.pos(side);
                a.load = amount;
                a.order(11, a.home, -1);
            }
        } else if d.landed && matches!(job, 13..=15) {
            // Recall, assign a nurse, or release a nurse. Each order covers one ant.
            if mask.count_ones() != 1 {
                return;
            }
            let nurses = self
                .ants
                .iter()
                .filter(|a| a.side == side && a.branch && a.job == 8)
                .count();
            if let Some(a) = self
                .ants
                .iter_mut()
                .find(|a| a.side == side && a.branch && a.job != 11 && mask & (1 << a.id) != 0)
            {
                match job {
                    13 => {
                        a.branch = false;
                        a.home = self.homes[side];
                        a.order(7, a.home, -1);
                    }
                    14 if nurses < 3 && a.load == 0 => a.order(8, a.home, -1),
                    15 if a.job == 8 => a.order(0, a.pos(), -1),
                    _ => {}
                }
            }
        }
    }
    pub fn settlement_tick(&mut self, side: usize) {
        if self.n[side].royal < 2401 {
            return;
        }
        self.n[side].founder = false;
        let d = &mut self.daughters[side];
        if !d.landed {
            return;
        }
        // The first arriving group splits into nurse, gatherer and guard.
        // Subsequent jobs are explicit. Never override a player's recall.
        let patch = &self.food[d.site as usize];
        let mut nurse = self
            .ants
            .iter()
            .any(|a| a.side == side && a.branch && a.job == 8);
        let mut gatherer = self
            .ants
            .iter()
            .any(|a| a.side == side && a.branch && a.patch >= 0);
        for a in self
            .ants
            .iter_mut()
            .filter(|a| a.side == side && a.branch && a.job == 17)
        {
            if !nurse {
                a.order(8, a.home, -1);
                nurse = true;
            } else if !gatherer && patch.memory[side] > 0 {
                a.order(2, patch.pos, d.site);
                gatherer = true;
            } else {
                a.order(
                    5,
                    offset(
                        a.home,
                        95.,
                        toward(side, if d.site == 10 { -0.47 } else { 0.47 }),
                    ),
                    -1,
                );
            }
        }
        let nurses = self
            .ants
            .iter()
            .filter(|a| a.side == side && a.branch && a.job == 8 && a.inside())
            .count() as i32;
        if nurses == 0
            || (!d.secured && d.born >= 3)
            || self
                .ants
                .iter()
                .filter(|a| a.side == side && a.id != 0)
                .count()
                >= 30
        {
            return;
        }
        if d.stock >= 3 && d.brood == 0 {
            d.stock -= 3;
            d.brood = LABOR;
        }
        if d.brood == 0 {
            return;
        }
        d.brood = (d.brood - nurses).max(0);
        if d.brood == 0 {
            let Some(id) =
                (1..31).find(|&id| !self.ants.iter().any(|a| a.side == side && a.id == id))
            else {
                d.brood = 1;
                return;
            };
            d.born += 1;
            let mut worker = Ant::born(id, side, d.pos(side));
            worker.branch = true;
            worker.order(
                5,
                offset(d.pos(side), 110., toward(side, (d.born as f32 - 2.) * 1.1)),
                -1,
            );
            self.ants.push(worker);
        }
    }
    pub fn write_settlement(&self, z: &mut String) {
        let side = 0;
        let d = &self.daughters[side];
        let available = self
            .ants
            .iter()
            .filter(|a| at_home(a, side))
            .fold(0u32, |m, a| m | (1 << a.id));
        let (x, y) = if d.site > 0 { d.pos(side) } else { (0., 0.) };
        write!(z,r#""depart":{},"outpost":{{"site":{},"x":{},"y":{},"landed":{},"stock":{},"brood":{},"born":{},"started":{},"secured":{}}}"#,available,d.site,x,y,d.landed,d.stock,d.brood,d.born,d.started,d.secured).unwrap();
    }
}

fn toward(side: usize, angle: f32) -> f32 {
    if side == 1 {
        std::f32::consts::PI - angle
    } else {
        angle
    }
}
