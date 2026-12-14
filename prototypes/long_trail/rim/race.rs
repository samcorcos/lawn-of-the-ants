// Red uses its own observed food, real workers, physical deliveries and common victory rule.
use super::*;
impl Ant {
    pub(super) fn defend_mouth(&mut self, home: Point) {
        let goal = offset(
            home,
            74.,
            std::f32::consts::PI + ((self.id % 7) as f32 - 3.) * 0.46,
        );
        self.order(if dist(self.pos(), home) > 300. { 1 } else { 5 }, goal, -1);
    }
}

impl Game {
    // A scout in sight of the entrance can be followed by a column. Red
    // grows its reserves after discovery, but only mobilizes on fresh evidence.
    pub(super) fn defend_red(&mut self) -> bool {
        if self.level == 0 {
            return false;
        }
        let home = self.homes[1];
        let seen: Vec<Point> = self
            .ants
            .iter()
            .filter(|a| a.side == 0 && !a.inside() && self.can_see(1, a.pos()))
            .map(Ant::pos)
            .collect();
        let close = seen.iter().filter(|&&p| dist(p, home) < 360.).count();
        if close > 0 {
            self.exposed = self.t + 30 * 50;
        }
        if close >= 2 || seen.iter().filter(|&&p| dist(p, home) < 1260.).count() >= 5 {
            self.alarm = self.t + 30 * 12;
        }
        if self.t >= self.alarm {
            return false;
        }
        // The column can feint. These guards consume real labor and take time to walk back.
        for a in self
            .ants
            .iter_mut()
            .filter(|a| a.side == 1 && !a.branch && a.load == 0)
        {
            a.defend_mouth(home);
        }
        true
    }

    pub(super) fn red_settlement(&mut self) {
        let workers = self
            .ants
            .iter()
            .filter(|a| a.side == 1 && !a.branch && a.id != 0)
            .count();
        let n = &mut self.n[1];
        if n.royal < 2401 {
            n.founder = n.rooms >= 1
                && (n.royal > 0
                    || self.exposed <= self.t
                        && workers >= [14, 11, 11][self.level.min(2) as usize]);
            return;
        }
        let d = &self.daughters[1];
        let present: Vec<u32> = self
            .ants
            .iter()
            .filter(|a| settlement::at_home(a, 1))
            .map(|a| 1 << a.id)
            .collect();
        if d.site == 0 {
            if present.len() < 3 || workers < 6 {
                return;
            }
            let best = (10..=11)
                .filter(|&i| self.food[i].last[1] >= 0)
                .max_by_key(|&i| {
                    let f = &self.food[i];
                    let danger = self
                        .ants
                        .iter()
                        .filter(|a| {
                            a.side == 0
                                && !a.inside()
                                && self.can_see(1, a.pos())
                                && dist(a.pos(), f.pos) < 410.
                        })
                        .count() as i32;
                    f.memory[1].min(18) - danger * 7 - (dist(f.pos, self.homes[1]) / 130.) as i32
                });
            if let Some(site) = best {
                self.settle_order(1, present[..3].iter().sum(), 11, site as i32);
            }
            return;
        }
        let site = d.site as usize;
        let branch: Vec<_> = self
            .ants
            .iter()
            .filter(|a| a.side == 1 && a.branch)
            .collect();
        if branch.iter().any(|a| a.job == 11) || d.born >= 3 {
            return;
        }
        let food = &self.food[site];
        let gathering = branch.iter().any(|a| matches!(a.job, 2 | 3));
        if let Some(a) = branch.iter().find(|a| matches!(a.job, 0 | 5) && !a.duel) {
            if !gathering && food.memory[1] > 0 && d.stock < 6 {
                let id = a.id;
                self.ants
                    .iter_mut()
                    .find(|a| a.id == id && a.side == 1)
                    .unwrap()
                    .order(2, food.pos, site as i32);
                return;
            }
            if d.stock >= 3 && branch.iter().filter(|a| a.job == 8).count() < 2 {
                self.settle_order(1, 1 << a.id, 14, -1);
                return;
            }
        }
        if workers >= 6
            && (branch.len() < 2 || (!gathering && d.stock < 3 && self.n[1].supplies >= 3))
            && !present.is_empty()
        {
            self.settle_order(1, present[0], 12, -1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_observed_nursery_reports_persist() {
        let mut g = Game::new(2026, 1);
        g.daughters[1].site = 10;
        g.daughters[1].landed = true;
        g.daughters[1].born = 1;
        g.observe();
        assert_eq!(g.last_colony, None);
        let p = g.daughters[1].pos(1);
        let move_scout = |g: &mut Game, (x, y): Point| {
            let a = g
                .ants
                .iter_mut()
                .find(|a| a.side == 0 && a.id == 0)
                .unwrap();
            a.b.x = x;
            a.b.y = y;
            g.t += 1;
            g.observe();
        };
        move_scout(&mut g, p);
        assert_eq!(g.last_colony, Some((1, p, 1)));
        g.daughters[1].born = 2;
        move_scout(&mut g, BLACK);
        assert_eq!(g.last_colony, Some((1, p, 1)));
    }
    #[test]
    fn losing_sight_keeps_only_the_observed_group() {
        let mut g = Game::new(2026, 1);
        assert!(g.entrance_sighting.is_none());
        let scout = g
            .ants
            .iter()
            .position(|a| a.side == 0 && a.id == 0)
            .unwrap();
        g.ants[scout].b.x = g.homes[1].0;
        g.ants[scout].b.y = g.homes[1].1;
        g.observe();
        let report = g.entrance_sighting.unwrap();
        assert!(report.1 > 1);
        g.ants[scout].b.x = BLACK.0;
        g.ants[scout].b.y = BLACK.1;
        g.ants.retain(|a| a.side == 0 || a.id == 0);
        g.t += 300;
        g.observe();
        assert_eq!(g.entrance_sighting, Some(report));
    }
    #[test]
    fn no_royal_toll_for_an_unused_second_room() {
        let mut g = Game::new(2026, 1);
        g.n[0].rooms = 1;
        g.issue(1, 10, 1., 0., -1);
        g.n[0].supplies = 18;
        g.n[0].work(12, 1, 0);
        assert_eq!((g.n[0].supplies, g.n[0].royal), (0, 2));
    }
}
