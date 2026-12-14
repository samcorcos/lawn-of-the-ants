// One standing instruction. Never steal active workers or spend the last idle hand.
use super::*;

#[derive(Default)]
pub(super) struct Route {
    pub(super) patch: usize,
    pub(super) target: usize,
    last_loss: Option<u32>,
    stopped: bool,
}

impl Game {
    pub(super) fn request_route(&mut self, patch: i32, target: usize) {
        if target == 0 {
            self.route = Route::default();
        } else if let Some(f) = self.food.get(patch as usize)
            && f.last[0] >= 0
            && f.memory[0] > 0
            && target <= 30
        {
            let keep =
                self.route.target > 0 && self.route.patch == patch as usize && !self.route.stopped;
            self.route = Route {
                patch: patch as usize,
                target,
                last_loss: if keep { self.route.last_loss } else { None },
                stopped: false,
            };
        }
    }
    pub(super) fn maintain_route(&mut self) {
        let r = &self.route;
        if r.target == 0 {
            return;
        }
        let f = &self.food[r.patch];
        if f.memory[0] == 0 {
            self.route = Route::default();
            return;
        }
        if r.stopped || self.t % 30 != 0 {
            return;
        }
        let hauling = self
            .ants
            .iter()
            .filter(|a| {
                a.side == 0
                    && !a.branch
                    && a.id != 0
                    && a.patch == r.patch as i32
                    && matches!(a.job, 2 | 3)
            })
            .count();
        if hauling >= r.target {
            return;
        }
        let mut idle = self
            .ants
            .iter_mut()
            .filter(|a| a.job == 0 && settlement::at_home(a, 0));
        if let Some(a) = idle.next()
            && idle.next().is_some()
        {
            a.order(2, f.pos, r.patch as i32);
        }
    }
    pub(super) fn route_view(&self, z: &mut String) {
        let r = &self.route;
        if r.target == 0 {
            z.push_str(r#""route":null,"#);
        } else {
            write!(
                z,
                r#""route":{{"patch":{},"target":{},"stopped":{}}},"#,
                r.patch, r.target, r.stopped
            )
            .unwrap();
        }
    }
}

impl Route {
    pub(super) fn loss(&mut self, tick: u32) {
        if self.last_loss.is_some_and(|last| tick - last <= 30 * 20) {
            self.stopped = true;
        }
        self.last_loss = Some(tick);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserve_reserve_and_stop_after_two_losses() {
        let mut g = Game::new(2026, 1);
        g.issue(1, 19, 4., 0., 10);
        assert_eq!(g.route.target, 0);
        g.issue(1 << 1, 8, 0., 0., -1);
        g.issue(1, 19, 5., 0., 0);
        for t in [30, 60, 90, 120] {
            g.t = t;
            g.maintain_route();
        }
        assert_eq!(
            g.ants
                .iter()
                .filter(|a| a.side == 0 && a.patch == 0)
                .count(),
            3
        );
        assert_eq!(g.staff(0, 8), 1);
        assert_eq!(g.retained(0), 2);
        for _ in 0..2 {
            let a = g
                .ants
                .iter_mut()
                .find(|a| a.side == 0 && a.patch == 0)
                .unwrap();
            a.b.x = 830.;
            a.hp = 0;
            g.step();
        }
        assert!(g.route.stopped);
        g.issue(1, 19, 2., 0., 0);
        assert!(!g.route.stopped);
        g.food[0].memory[0] = 0;
        g.maintain_route();
        assert_eq!(g.route.target, 0);
    }
}
