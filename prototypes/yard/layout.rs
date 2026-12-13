//! Paired food caches in a 3600 × 2400 backyard. Only the world sees this table.
#[cfg(skirmish)]
#[path = "roaming.rs"]
pub(crate) mod roaming;

pub const NESTS: [(i32, i32); 2] = [(600, 1200), (3000, 1200)];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Site {
    pub x: i32,
    pub y: i32,
    pub kind: u32,
    pub stock: u32,
}

impl Site {
    fn opposite(self) -> Self {
        Self {
            x: 3600 - self.x,
            y: 2400 - self.y,
            ..self
        }
    }
}

// SplitMix64 keeps the same integer sequence on native and wasm targets.
struct Draw(u64);

impl Draw {
    fn below(&mut self, limit: u32) -> u32 {
        self.0 = self.0.wrapping_add(0x9e3779b97f4a7c15);
        let mut n = self.0;
        n = (n ^ (n >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        n = (n ^ (n >> 27)).wrapping_mul(0x94d049bb133111eb);
        ((n ^ (n >> 31)) % u64::from(limit)) as u32
    }

    fn shuffle<T>(&mut self, items: &mut [T]) {
        for i in (1..items.len()).rev() {
            items.swap(i, self.below(i as u32 + 1) as usize);
        }
    }

    fn jitter(&mut self, radius: i32) -> i32 {
        self.below((2 * radius + 1) as u32) as i32 - radius
    }
}

pub fn sites(seed: u32) -> [Site; 16] {
    let mut draw = Draw(u64::from(seed));
    let mut half = Vec::with_capacity(8);
    let (home_x, home_y) = NESTS[0];

    // Only nectar is initially visible. A sweep around home finds a fly,
    // but even stripping both local insects cannot pay for three broods
    // and the final reserve. Both seats have a reason to scout farther.
    let directions = [
        (280, 0),
        (198, 198),
        (0, 280),
        (-198, 198),
        (-280, 0),
        (-198, -198),
        (0, -280),
        (198, -198),
    ];
    let (dx, dy) = directions[draw.below(8) as usize];
    half.push(Site {
        x: home_x + dx + draw.jitter(14),
        y: home_y + dy + draw.jitter(14),
        kind: 0,
        stock: 12 + 2 * draw.below(3),
    });
    let fly_directions = [
        (620, 0),
        (485, 340),
        (210, 580),
        (-180, 550),
        (-410, 405),
        (-410, -405),
        (-180, -550),
        (210, -580),
        (485, -340),
    ];
    let (dx, dy) = fly_directions[draw.below(fly_directions.len() as u32) as usize];
    half.push(Site {
        x: home_x + dx + draw.jitter(32),
        y: home_y + dy + draw.jitter(32),
        kind: 2,
        stock: 8 + 2 * draw.below(3),
    });

    // Rich, short-lived opportunities on a shared front. Alternate which
    // resource is close to the direct line between nests.
    let mut prizes = [
        (1, 36),
        (3, 24),
        if draw.below(2) == 0 { (3, 20) } else { (1, 28) },
    ];
    draw.shuffle(&mut prizes);
    for ((kind, stock), y) in prizes.into_iter().zip([190, 555, 920]) {
        half.push(Site {
            x: 1800 + draw.jitter(155),
            y: home_y - y + draw.jitter(38),
            kind,
            stock,
        });
    }

    // Pick three widely separated flanks. At most one of the six
    // candidate pockets can overlap the opening fly. Keep a fallback
    // pocket on each edge so map generation never needs a retry loop.
    let mut pockets = [
        (230, 225),
        (725, 225),
        (1220, 225),
        (230, 2175),
        (725, 2175),
        (1220, 2175),
    ];
    draw.shuffle(&mut pockets);
    let mut supplies = [
        (0, 8),
        (1, 12 + draw.below(3) * 4),
        (2, 6 + draw.below(3) * 2),
    ];
    draw.shuffle(&mut supplies);
    for (x, y) in pockets {
        let x = x + draw.jitter(87);
        let y = y + draw.jitter(83);
        if half
            .iter()
            .any(|s| (s.x - x).pow(2) + (s.y - y).pow(2) < 280 * 280)
        {
            continue;
        }
        let (kind, stock) = supplies[half.len() - 5];
        half.push(Site { x, y, kind, stock });
        if half.len() == 8 {
            break;
        }
    }
    debug_assert_eq!(half.len(), 8);
    let mut all = std::array::from_fn(|i| {
        let site = half[i % 8];
        if i < 8 { site } else { site.opposite() }
    });
    // Do not expose a geographic order or a predictable paired slot.
    Draw(u64::from(seed) ^ 0xd1b54a32d192ed03).shuffle(&mut all);
    all
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn layouts_are_reproducible_but_ids_do_not_encode_pairs() {
        assert_eq!(sites(u32::MAX), sites(u32::MAX));
        assert_ne!(sites(11), sites(33));
        let mut partners = [false; 16];
        for seed in 0..1024 {
            let layout = sites(seed);
            let paired = layout
                .iter()
                .position(|s| *s == layout[0].opposite())
                .unwrap();
            partners[paired] = true;
        }
        assert!(partners[1..].iter().all(|found| *found));
    }

    #[test]
    fn every_yard_has_a_fair_opening_and_a_contested_middle() {
        for seed in 0..4096 {
            let layout = sites(seed);
            for (i, s) in layout.iter().enumerate() {
                assert!(layout.contains(&s.opposite()));
                assert!((130..=3470).contains(&s.x) && (130..=2270).contains(&s.y));
                for t in &layout[..i] {
                    assert!((s.x - t.x).pow(2) + (s.y - t.y).pow(2) >= 220 * 220);
                }
            }
            for (x, y) in NESTS {
                let d = |s: &Site| (s.x - x).pow(2) + (s.y - y).pow(2);
                let mut nearby = layout.iter().filter(|s| d(s) <= 445 * 445);
                let first = nearby.next().unwrap();
                assert!(d(first) <= 340 * 340 && first.kind == 0);
                assert_eq!(nearby.next(), None);
                assert!(
                    layout
                        .iter()
                        .any(|s| s.kind == 2 && (460 * 460..=700 * 700).contains(&d(s)))
                );
                let safe_protein: u32 = layout
                    .iter()
                    .filter(|s| s.kind >= 2 && d(s) < 1000 * 1000)
                    .map(|s| s.stock)
                    .sum();
                assert!(safe_protein < 26);
            }
            for resource in [1, 3] {
                assert!(
                    layout
                        .iter()
                        .any(|s| s.kind == resource && (s.x - 1800).abs() <= 155 && s.stock >= 20)
                );
            }
        }
    }
}
