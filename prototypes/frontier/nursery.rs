//! Paid clocks for the three-shelter experiment. Each bitmask contains
//! workers physically at one shelter. Bit zero denotes worker 1.
const WORKERS: u8 = 0b11_1111;
const HATCH: u16 = 360;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Nursery {
    pub paid: [[bool; 3]; 2],
    pub ticks: [[u16; 3]; 2],
    /// Zero means no nurse. Worker IDs are local to each seat.
    pub nurse: [[u8; 3]; 2],
}

impl Nursery {
    /// A separate start order uses the pre-move pantry and residents.
    /// Nurses are assigned only once both seats have moved.
    pub fn fund(&mut self, seat: usize, site: usize, residents: u8, pantry: &mut [u32; 2]) -> bool {
        if seat >= 2
            || site >= 3
            || residents & !WORKERS != 0
            || residents.count_ones() < 2
            || self.paid[seat][site]
            || pantry[0] < 8
            || pantry[1] < 6
        {
            return false;
        }
        pantry[0] -= 8;
        pantry[1] -= 6;
        self.paid[seat][site] = true;
        true
    }

    /// Resolve one tick after movement and deliveries. Impossible arrival
    /// sets indicate a simulator error. Validate both seats before mutation.
    pub fn resolve(&mut self, residents: [[u8; 3]; 2], blocking: bool) {
        let mut guards = [[0; 3]; 2];
        let mut nurses = [[0; 3]; 2];
        for (seat, sites) in residents.iter().enumerate() {
            let mut used = 0;
            for (site, &mask) in sites.iter().enumerate() {
                assert_eq!(mask & !WORKERS, 0, "unknown worker");
                assert_eq!(mask & used, 0, "worker at multiple shelters");
                used |= mask;
                let count = mask.count_ones();
                guards[seat][site] = count;
                // Unfunded or completed parties keep all their guards.
                // A lone worker also guards, even if previously nursing.
                if self.paid[seat][site] && self.ticks[seat][site] < HATCH && count >= 2 {
                    let id = self.nurse[seat][site];
                    nurses[seat][site] = if id != 0 && mask & (1 << (id - 1)) != 0 {
                        id
                    } else {
                        mask.trailing_zeros() as u8 + 1
                    };
                    guards[seat][site] -= 1;
                }
            }
        }
        // Compare one snapshot. A released nurse only affects the next tick.
        self.nurse = nurses;
        for (seat, row) in self.nurse.iter_mut().enumerate() {
            for (site, nurse) in row.iter_mut().enumerate() {
                if *nurse != 0 && (!blocking || guards[seat][site] > guards[1 - seat][site]) {
                    self.ticks[seat][site] += 1;
                    if self.ticks[seat][site] == HATCH {
                        *nurse = 0;
                    }
                }
            }
        }
    }

    pub fn points(&self, seat: usize) -> u8 {
        self.ticks[seat].iter().filter(|&&t| t == HATCH).count() as u8
    }

    /// +1 left, -1 right, 0 draw. An unfinished game has no winner.
    pub fn result(&self, starved: [bool; 2], dusk: bool) -> Option<i8> {
        if starved[0] || starved[1] {
            return Some(i8::from(starved[1]) - i8::from(starved[0]));
        }
        let won = [self.points(0) >= 2, self.points(1) >= 2];
        if won[0] || won[1] {
            return Some(i8::from(won[0]) - i8::from(won[1]));
        }
        dusk.then(|| {
            let score = |seat: usize| {
                let partial: u16 = self.ticks[seat].iter().filter(|&&t| t < HATCH).sum();
                (self.points(seat), partial)
            };
            score(0).cmp(&score(1)) as i8
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn payment_is_atomic_and_once_per_seat_and_site() {
        let mut n = Nursery::default();
        for (side, site, mask, stock) in [
            (2, 0, 3, [8, 6]),
            (0, 3, 3, [8, 6]),
            (1, 2, 0, [8, 6]),
            (0, 1, 32, [8, 6]),
            (0, 1, 67, [8, 6]),
            (0, 1, 3, [7, 6]),
            (1, 1, 3, [8, 5]),
        ] {
            let mut pantry = stock;
            assert!(!n.fund(side, site, mask, &mut pantry));
            assert_eq!(pantry, stock);
            assert_eq!(n, Nursery::default());
        }
        let mut pantry = [16, 12];
        assert!(n.fund(0, 1, 48, &mut pantry));
        assert_eq!(pantry, [8, 6]);
        assert_eq!(n.nurse, [[0; 3]; 2]);
        assert!(!n.fund(0, 1, 3, &mut pantry));
        assert_eq!(pantry, [8, 6]);
        assert!(n.fund(0, 2, 3, &mut pantry));
        assert_eq!(pantry, [0, 0]);
    }

    #[test]
    fn nurses_stay_if_present_and_paid_clocks_survive_withdrawal() {
        let mut n = Nursery::default();
        assert!(n.fund(0, 0, 48, &mut [8, 6]));
        for (mask, id, ticks) in [
            (48, 5, 1),
            (49, 5, 2), // Lower-ID arrival leaves the incumbent in place.
            (33, 1, 3), // Worker 5 left. Worker 1 takes over.
            (1, 0, 3),
            (0, 0, 3),
            (40, 4, 4),
        ] {
            n.resolve([[mask, 0, 0], [0; 3]], true);
            assert_eq!(n.nurse[0][0], id);
            assert_eq!(n.ticks[0][0], ticks);
            assert!(n.paid[0][0]);
        }
    }

    #[test]
    fn unfunded_lone_and_released_workers_guard_without_nursing() {
        let mut n = Nursery::default();
        assert!(n.fund(0, 0, 3, &mut [8, 6]));
        n.resolve([[3, 0, 0], [1, 0, 0]], true);
        assert_eq!(n.ticks[0][0], 0); // One helper vs one unfunded guard.
        assert!(n.fund(1, 0, 3, &mut [8, 6]));
        n.resolve([[3, 0, 0], [3, 0, 0]], true);
        assert_eq!(n.nurse, [[1, 0, 0]; 2]);
        n.resolve([[3, 0, 0], [1, 0, 0]], true);
        assert_eq!(n.nurse[1][0], 0);
        assert_eq!(n.ticks, [[0; 3]; 2]);
        n.ticks[0][0] = 359;
        n.resolve([[7, 0, 0], [3, 0, 0]], true);
        assert_eq!(n.points(0), 1);
        assert_eq!(n.nurse[0][0], 0);
        n.resolve([[7, 0, 0], [15, 0, 0]], true);
        assert_eq!(n.ticks[1][0], 0); // Released nurse now guards, 3 vs 3.
        n.resolve([[0; 3], [3, 0, 0]], true);
        assert_eq!(n.ticks[1][0], 1);
        assert!(!n.fund(0, 0, 3, &mut [8, 6]));
        assert_eq!(n.ticks[0][0], HATCH);
    }

    #[test]
    fn simultaneous_second_hatches_draw_even_if_partial_clocks_differ() {
        let mut n = Nursery {
            paid: [[true; 3]; 2],
            ticks: [[360, 359, 17], [360, 0, 359]],
            ..Nursery::default()
        };
        assert_eq!(n.result([false; 2], false), None);
        n.resolve([[0, 12, 0], [0, 0, 12]], true);
        assert_eq!(n.ticks, [[360, 360, 17], [360, 0, 360]]);
        assert_eq!(n.result([false; 2], false), Some(0));
        assert_eq!(n.result([false; 2], true), Some(0));
    }

    #[test]
    fn deletion_removes_only_contest_and_keeps_attendance_and_costs() {
        let mut n = Nursery::default();
        for seat in 0..2 {
            assert!(n.fund(seat, 0, 3, &mut [8, 6]));
            assert!(n.fund(seat, 1, 12, &mut [8, 6]));
        }
        for _ in 0..359 {
            n.resolve([[3, 4, 48], [3, 12, 48]], false);
        }
        assert_eq!(n.ticks, [[359, 0, 0], [359, 359, 0]]);
        n.resolve([[3, 4, 48], [3, 12, 48]], false);
        assert_eq!(n.ticks, [[360, 0, 0], [360, 360, 0]]);
        assert_eq!(n.result([false; 2], false), Some(-1));
        assert_eq!(n.result([false, true], true), Some(1));
        assert_eq!(n.result([true; 2], true), Some(0));
    }

    #[test]
    fn dusk_prefers_points_then_total_unfinished_work() {
        let mut n = Nursery {
            paid: [[true; 3]; 2],
            ..Nursery::default()
        };
        for (ticks, winner) in [
            ([[360, 0, 0], [359, 359, 359]], 1),
            ([[360, 101, 101], [201, 360, 0]], 1),
            ([[360, 101, 100], [201, 360, 0]], 0),
            ([[100, 101, 0], [102, 100, 0]], -1),
        ] {
            n.ticks = ticks;
            assert_eq!(n.result([false; 2], false), None);
            assert_eq!(n.result([false; 2], true), Some(winner));
            assert_eq!(n.result([true, false], true), Some(-1));
        }
    }

    #[test]
    fn impossible_residency_fails_before_either_seat_changes() {
        for bad in [[2, 3, 0], [0, 0, 64]] {
            let mut n = Nursery::default();
            assert!(n.fund(0, 0, 3, &mut [8, 6]));
            let before = n.clone();
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                n.resolve([[3, 0, 0], bad], true)
            }));
            assert!(result.is_err());
            assert_eq!(n, before);
        }
    }
}
