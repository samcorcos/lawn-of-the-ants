//! The food engine owns cargo. These orders direct individual workers after
//! any loaded trip, while reserving capacity as soon as an order is given.
pub type Pos = (i32, i32); // 128 units per pixel
const STEP: i32 = 460; // 108 px/s at 30 Hz, truncated once

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Order {
    #[default]
    Food,
    Returning,
    Site(usize),
}

#[derive(Clone, Debug, Default)]
pub struct Labor {
    pub orders: [Order; 6],
    // Break equal-size food ties in seat-relative geography, as in Yard.
    order: [Pos; 16],
}

impl Labor {
    pub fn with_order(order: [Pos; 16]) -> Self {
        Self {
            order,
            ..Self::default()
        }
    }

    /// Capacity is available immediately on recall. The recalled ant is not.
    pub fn free(&self, targets: &[u8; 16]) -> usize {
        let reserved = self
            .orders
            .iter()
            .filter(|o| matches!(o, Order::Site(_)))
            .count();
        let food = targets.iter().map(|&n| usize::from(n)).sum::<usize>();
        self.orders
            .len()
            .checked_sub(reserved + food)
            .expect("worker overbooking")
    }

    /// IDs are 1..=6. Only pass an assigned route if this worker still
    /// occupies one of its food targets. A cargo route alone is insufficient.
    pub fn redirect(
        &mut self,
        id: usize,
        to: Order,
        assigned_route: Option<usize>,
        targets: &mut [u8; 16],
    ) {
        assert!((1..=6).contains(&id));
        assert!(matches!(to, Order::Returning | Order::Site(0..=2)));
        let old = self.orders[id - 1];
        let free = self.free(targets);
        // Changing or cancelling a shelter order never charges a second
        // assignment, even if the carrier still has the old cargo route.
        if !matches!(old, Order::Site(_)) {
            let assigned = assigned_route.filter(|&i| old == Order::Food && targets[i] > 0);
            if let Some(i) = assigned {
                targets[i] -= 1;
            } else if free == 0 && matches!(to, Order::Site(_)) {
                // At most five others can have reservations, so some food
                // trail must have capacity to reclaim.
                let i = (0..16)
                    .max_by_key(|&i| (targets[i], self.order[i]))
                    .unwrap();
                targets[i] -= 1;
            }
        }
        self.orders[id - 1] = to;
        self.free(targets); // Check conservation even in optimized runs.
    }

    /// True delegates this tick to the food engine. It settles cargo exactly
    /// once, then clears it. Empty workers pivot immediately.
    pub fn advance(
        &mut self,
        id: usize,
        position: &mut Pos,
        loaded: bool,
        home: Pos,
        sites: [Pos; 3],
    ) -> bool {
        let order = &mut self.orders[id - 1];
        if loaded {
            return true;
        }
        let goal = match *order {
            Order::Site(i) => sites[i],
            Order::Returning => home,
            Order::Food => return true,
        };
        let dx = goal.0 - position.0;
        let dy = goal.1 - position.1;
        let d2 = (i64::from(dx).pow(2) + i64::from(dy).pow(2)) as u64;
        if d2 <= (STEP * STEP) as u64 {
            *position = goal;
            if *order == Order::Returning {
                *order = Order::Food;
            }
        } else {
            // Ceiling prevents snapping to a point just outside one step.
            // Signed division truncates toward zero in either direction.
            let length = (d2 - 1).isqrt() as i32 + 1;
            position.0 += dx * STEP / length;
            position.1 += dy * STEP / length;
        }
        false
    }

    /// Exact arrivals only. Passing through another shelter does not count.
    pub fn residents(&self, positions: [Pos; 6], loaded: [bool; 6], sites: [Pos; 3]) -> [u8; 3] {
        let mut masks = [0; 3];
        for (i, order) in self.orders.iter().enumerate() {
            if let Order::Site(site) = *order
                && !loaded[i]
                && positions[i] == sites[site]
            {
                masks[site] |= 1 << i;
            }
        }
        masks
    }
}

#[cfg(test)]
mod tests {
    use super::{Labor, Order::*, Pos, STEP};
    const HOME: Pos = (0, 0);
    const SITES: [Pos; 3] = [(2 * STEP, 0), (2 * STEP, STEP), (-STEP, 0)];

    #[test]
    fn carrier_preserves_cargo_and_pays_once_across_reroutes() {
        let mut l = Labor::default();
        let mut t = [0; 16];
        t[4] = 2;
        t[6] = 3;
        l.redirect(1, Site(0), Some(4), &mut t);
        l.redirect(1, Site(1), Some(4), &mut t);
        l.redirect(1, Site(1), Some(4), &mut t);
        assert_eq!((t[4], t[6], l.free(&t)), (1, 3, 1));

        let mut pos = (STEP, 0);
        assert!(l.advance(1, &mut pos, true, HOME, SITES));
        assert_eq!(pos, (STEP, 0));
        // Food engine deposits and requests two recruits from free capacity.
        pos = HOME;
        t[4] += l.free(&t).min(2) as u8;
        assert_eq!(l.free(&t), 0);
        assert!(!l.advance(1, &mut pos, false, HOME, SITES));
        assert_eq!(l.orders[0], Site(1));
        assert!(pos.0 > 0 && pos.1 > 0);
    }

    #[test]
    fn recalled_carrier_reclaims_largest_trail_by_local_geography() {
        for (a, b) in [(0, 15), (15, 0)] {
            let mut keys = [(0, 0); 16];
            keys[a] = (300, 100);
            keys[b] = (300, 99);
            keys[7] = (400, 100);
            let mut l = Labor::with_order(keys);
            let mut t = [0; 16];
            l.redirect(6, Site(2), None, &mut t);
            t[a] = 2;
            t[b] = 2;
            t[7] = 1;
            l.redirect(1, Site(0), None, &mut t);
            assert_eq!((t[a], t[b], t[7]), (1, 2, 1));
            assert_eq!(l.orders[5], Site(2));
            assert_eq!(l.free(&t), 0);
            l.redirect(1, Returning, None, &mut t);
            l.redirect(1, Returning, None, &mut t);
            assert_eq!(l.free(&t), 1);
            t[7] += 1;
            l.redirect(1, Site(2), None, &mut t);
            assert_eq!((t[b], t[7], l.free(&t)), (2, 1, 0));
        }
    }

    #[test]
    fn resident_on_arrival_leaves_immediately_and_returns_before_dispatch() {
        let mut l = Labor::default();
        let mut t = [0; 16];
        let mut pos = [HOME; 6];
        for id in 1..=6 {
            l.redirect(id, Site((id - 1) / 2), None, &mut t);
            assert_eq!(l.free(&t) + id, 6);
        }
        for _ in 0..3 {
            for (i, p) in pos.iter_mut().enumerate() {
                assert!(!l.advance(i + 1, p, false, HOME, SITES));
            }
        }
        assert_eq!(l.residents(pos, [false; 6], SITES), [3, 12, 48]);
        assert_eq!(l.residents(pos, [true; 6], SITES), [0; 3]);
        l.redirect(1, Returning, None, &mut t); // nurse recalled
        l.redirect(2, Site(1), None, &mut t);
        assert_eq!(l.residents(pos, [false; 6], SITES), [0, 12, 48]);
        assert_eq!(l.free(&t), 1);
        assert!(!l.advance(2, &mut pos[1], false, HOME, SITES));
        assert_eq!(l.residents(pos, [false; 6], SITES), [0, 14, 48]);
        assert!(!l.advance(1, &mut pos[0], false, HOME, SITES));
        assert_eq!(pos[0], (STEP, 0));
        assert_eq!(l.orders[0], Returning);
        assert!(!l.advance(1, &mut pos[0], false, HOME, SITES));
        assert_eq!(pos[0], HOME);
        assert_eq!(l.orders[0], Food);
        assert!(l.advance(1, &mut pos[0], false, HOME, SITES));
    }

    #[test]
    fn mirrored_walks_keep_the_speed_cap_even_at_distance_rounding_ties() {
        let mut l = Labor::default();
        let mut t = [0; 16];
        l.redirect(1, Site(0), None, &mut t);
        l.redirect(2, Site(1), None, &mut t);
        for goal in [(460, 1), (460, 0), (920, 2), (3600 * 128, 2400 * 128)] {
            let sites = [goal, (-goal.0, -goal.1), HOME];
            let (mut a, mut b) = (HOME, HOME);
            for i in 0..1300 {
                let prev = a;
                l.advance(1, &mut a, false, HOME, sites);
                l.advance(2, &mut b, false, HOME, sites);
                assert_eq!(a, (-b.0, -b.1));
                assert!((a.0 - prev.0).pow(2) + (a.1 - prev.1).pow(2) <= STEP * STEP);
                if goal == (460, 1) && i == 0 {
                    assert_ne!(a, goal);
                }
                if a == goal {
                    break;
                }
            }
            assert_eq!(a, goal);
        }
    }

    #[test]
    #[should_panic(expected = "worker overbooking")]
    fn overbooking_is_a_failure_even_with_overflow_checks_off() {
        Labor::default().free(&[1; 16]);
    }
}
