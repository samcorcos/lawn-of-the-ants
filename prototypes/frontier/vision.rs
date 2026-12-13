//! Instantaneous Yard sight. Keep chart history in the world and pass
//! filtered contacts to policies. Use unmasked observer bits for evidence.
pub type Pixel = (i32, i32);
const CELL: i32 = 150; // quarter pixels
const SCOUT: u8 = 2;
const RADII: [i32; 8] = [375, 410, 155, 155, 155, 155, 155, 155];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mask {
    Live,
    NoScout,
    Blind,
}

pub fn sites(d: i32) -> [Pixel; 3] {
    [(1800, 1200 - d), (1800, 1200), (1800, 1200 + d)]
}

/// Test before food snapping even on uncharted ground.
pub fn shelter_ground(p: Pixel, d: i32) -> bool {
    sites(d).contains(&p)
}

#[inline]
fn inside((x, y): Pixel) -> bool {
    (0..3600).contains(&x) && (0..2400).contains(&y)
}

#[derive(Clone, Copy, Debug)]
pub struct Sight {
    x: [i32; 8],
    y: [i32; 8],
}
impl Sight {
    /// None removes a nurse's disc without shifting other worker IDs.
    pub fn new(home: Pixel, scout: Pixel, workers: [Option<Pixel>; 6]) -> Self {
        // Sentinel outside all sight radii. Even the maximum squared
        // distance with this sentinel fits in i32.
        let mut s = Self {
            x: [-2048; 8],
            y: [-2048; 8],
        };
        let observers = [Some(home), Some(scout)].into_iter().chain(workers);
        for (i, pos) in observers.enumerate() {
            if let Some((x, y)) = pos.filter(|p| inside(*p)) {
                s.x[i] = 4 * x;
                s.y[i] = 4 * y;
            }
        }
        s
    }
    /// Low to high bits: home, scout, six workers in stable ID order.
    #[inline]
    pub fn sources(&self, p: Pixel) -> u8 {
        if !inside(p) {
            return 0;
        }
        let x = 4 * p.0 / CELL * CELL + CELL / 2;
        let y = 4 * p.1 / CELL * CELL + CELL / 2;
        let mut bits = 0;
        for (i, radius) in RADII.iter().enumerate() {
            let dx = self.x[i] - x;
            let dy = self.y[i] - y;
            bits |= u8::from(dx * dx + dy * dy <= (4 * radius).pow(2)) << i;
        }
        bits
    }

    /// Only mask rival reports. Terrain and food always use full sight.
    #[inline]
    pub fn sees(&self, p: Pixel, mask: Mask) -> bool {
        match mask {
            Mask::Live => self.sources(p) != 0,
            Mask::NoScout => self.sources(p) & !SCOUT != 0,
            Mask::Blind => false,
        }
    }
    /// Slot zero is always reserved for the rival scout. Pass None for
    /// nurses. Pack workers after filtering to hide unseen IDs and counts.
    pub fn contacts(&self, enemy: [Option<Pixel>; 7], mask: Mask) -> [Option<Pixel>; 7] {
        let mut out = [None; 7];
        if mask == Mask::Blind {
            return out;
        }
        out[0] = enemy[0].filter(|p| self.sees(*p, mask));
        let mut next = 1;
        for &p in enemy[1..].iter().flatten() {
            if self.sees(p, mask) {
                out[next] = Some(p);
                next += 1;
            }
        }
        out
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ground_bypass_is_exact() {
        for d in [360, 560, 760] {
            for (x, y) in sites(d) {
                assert!(shelter_ground((x, y), d));
                assert!(!shelter_ground((x - 1, y), d));
                assert!(!shelter_ground((x, y + 1), d));
            }
        }
        assert!(!shelter_ground((1800, 840), 560));
    }

    #[test]
    fn yard_row_spans_match_at_both_edges_of_every_cell() {
        let observers = [
            (0, 0),
            (3599, 2399),
            (600, 1200),
            (634, 1321),
            (3599, 0),
            (0, 2399),
            (1800, 1200),
            (1949, 1499),
        ];
        let sight = Sight::new(
            observers[0],
            observers[1],
            std::array::from_fn(|i| Some(observers[i + 2])),
        );
        // Independent integer span calculation from Yard Fog::reveal.
        for row in 0..64 {
            let mut expected = [0u8; 96];
            for (i, (x, y)) in observers.iter().enumerate() {
                let dy = row * 150 + 75 - 4 * y;
                let remaining = (4 * RADII[i]).pow(2) - dy * dy;
                if remaining < 0 {
                    continue;
                }
                let dx = remaining.isqrt();
                let left = (4 * x - dx + 74).max(0) / 150;
                let right = ((4 * x + dx + 75) / 150).min(96);
                for bits in &mut expected[left as usize..right as usize] {
                    *bits |= 1 << i;
                }
            }
            let bounds = |n: i32| [(n * 150 + 3) / 4, ((n + 1) * 150 - 1) / 4];
            for (col, bits) in expected.into_iter().enumerate() {
                for x in bounds(col as i32) {
                    for y in bounds(row) {
                        assert_eq!(sight.sources((x, y)), bits, "at {x},{y}");
                    }
                }
            }
        }
        for p in [
            (-1, 0),
            (0, -1),
            (3600, 2399),
            (3599, 2400),
            (i32::MAX, i32::MIN),
        ] {
            assert_eq!(sight.sources(p), 0);
        }
    }

    #[test]
    fn no_scout_keeps_independent_coverage() {
        let mut workers = [None; 6];
        workers[5] = Some((1800, 1200));
        let s = Sight::new((1200, 1200), (1500, 1200), workers);
        for (p, bits) in [
            ((1200, 1200), 3),
            ((1800, 1200), 130),
            ((1930, 1200), 128),
            ((1500, 900), 2),
            ((3100, 690), 0),
        ] {
            assert_eq!(s.sources(p), bits);
            assert_eq!(s.sees(p, Mask::Live), bits != 0);
            assert_eq!(s.sees(p, Mask::NoScout), bits & !2 != 0);
            assert!(!s.sees(p, Mask::Blind));
        }
        workers[5] = None;
        let nursing = Sight::new((1200, 1200), (1500, 1200), workers);
        assert_eq!(nursing.sources((1800, 1200)), 2);
    }

    #[test]
    fn hidden_workers_cannot_change_reports_or_leave_holes() {
        let s = Sight::new((600, 690), (1800, 1200), [None; 6]);
        let hidden = Some((3200, 1800));
        let home = Some((601, 691));
        let far = Some((1810, 1200));
        let sparse = [hidden, None, None, far, None, home, None];
        let dense = [hidden, far, hidden, hidden, hidden, hidden, home];
        for enemy in [sparse, dense] {
            assert_eq!(
                s.contacts(enemy, Mask::Live),
                [None, far, home, None, None, None, None]
            );
            assert_eq!(
                s.contacts(enemy, Mask::NoScout),
                [None, home, None, None, None, None, None]
            );
            assert_eq!(s.contacts(enemy, Mask::Blind), [None; 7]);
        }
        let mut visible = dense;
        visible[0] = home;
        assert_eq!(s.contacts(visible, Mask::NoScout)[..2], [home, home]);
        assert_eq!(s.contacts([home; 7], Mask::Live), [home; 7]);
    }
}
