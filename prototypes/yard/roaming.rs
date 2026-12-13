//! Skirmish geography. Each of four possible entrances has the same starting
//! food budget. Choosing the occupied entrances changes no food or slot IDs.
use super::{Draw, Site};

type Layout = ([(i32, i32); 2], [Site; 16]);

pub(crate) fn generate(seed: u32) -> Layout {
    // Separate the two occupancy draws from geography and slot shuffling.
    let mut homes = Draw(0xd842_238a_f8b1_f1d3 ^ u64::from(seed));
    placed(seed, [homes.below(2) != 0, homes.below(2) != 0])
}

pub(crate) fn placed(seed: u32, south: [bool; 2]) -> Layout {
    let nests = std::array::from_fn(|i| {
        (
            if i == 0 { 600 } else { 3000 },
            if south[i] { 1710 } else { 690 },
        )
    });
    let mut draw = Draw(u64::from(seed));

    // Build the northwest opening first. Even the closest fly stays beyond
    // scout vision. Keep the eastern side of the belt open for central food.
    let mut local = |points: &[(i32, i32)], jitter, kind, base| {
        let (dx, dy) = points[draw.below(points.len() as u32) as usize];
        Site {
            x: 600 + dx + draw.jitter(jitter),
            y: 690 + dy + draw.jitter(jitter),
            kind,
            stock: base + 2 * draw.below(3),
        }
    };
    let clover = local(
        &[
            (280, 0),
            (198, 198),
            (0, 280),
            (-198, 198),
            (-280, 0),
            (-198, -198),
            (0, -280),
            (198, -198),
        ],
        14,
        0,
        12,
    );
    let fly = local(
        &[
            (620, 0),
            (515, 325),
            (-435, 335),
            (-410, -405),
            (-275, -495),
            (235, -510),
            (485, -340),
        ],
        20,
        2,
        8,
    );

    // Alternate the richest fruit between the flanks and the shared front.
    // If the fly blocks one equatorial pocket, the other is always clear.
    let rich_edge = draw.below(2) == 1;
    let mut pockets = [230 + draw.jitter(60), 1200 + draw.jitter(75)];
    draw.shuffle(&mut pockets);
    let plum = Site {
        x: pockets
            .into_iter()
            .find(|x| (*x - fly.x).pow(2) + (1200 - fly.y).pow(2) >= 260 * 260)
            .unwrap(),
        y: 1200,
        kind: 1,
        stock: if rich_edge { 36 } else { 16 },
    };

    // Both north/south and east/west reflection preserve all caches.
    // Keep the two planter rims at y=840 and y=1560 clear of food.
    let mut prizes = [
        (1, if rich_edge { 16 } else { 36 }),
        (3, 24),
        if draw.below(2) == 0 { (3, 20) } else { (1, 28) },
    ];
    draw.shuffle(&mut prizes);
    let front = |x, y, (kind, stock)| Site { x, y, kind, stock };
    let half = [
        clover,
        fly,
        Site {
            y: 2400 - clover.y,
            ..clover
        },
        Site {
            y: 2400 - fly.y,
            ..fly
        },
        plum,
        front(1800, 205 + draw.jitter(45), prizes[0]),
        front(1800, 530 + draw.jitter(45), prizes[1]),
        front(1660 + draw.jitter(15), 1200, prizes[2]),
    ];
    let mut all = std::array::from_fn(|i| {
        let s = half[i % 8];
        if i < 8 { s } else { s.opposite() }
    });
    Draw(0x4f81_cdb0_e15b_2af3 ^ u64::from(seed)).shuffle(&mut all);
    (nests, all)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn distance_sq(s: Site, x: i32, y: i32) -> i32 {
        (s.x - x).pow(2) + (s.y - y).pow(2)
    }

    #[test]
    fn nest_choices_do_not_change_food_slots_or_reveal_an_opponent_by_reflection() {
        let mut counts = [0; 4];
        for seed in (0..4096).chain([u32::MAX]) {
            let (homes, sites) = generate(seed);
            assert_eq!(generate(seed), (homes, sites));
            let south = homes.map(|(_, y)| y == 1710);
            counts[usize::from(south[0]) + 2 * usize::from(south[1])] += 1;
            for seat in 0..2 {
                let mut alt = south;
                alt[1 - seat] = !alt[1 - seat];
                let (other, caches) = placed(seed, alt);
                assert_eq!(caches, sites);
                assert_eq!(other[seat], homes[seat]);
                assert_eq!(other[1 - seat].0, homes[1 - seat].0);
                assert_eq!(other[1 - seat].1, 2400 - homes[1 - seat].1);
            }
        }
        assert!(counts.into_iter().all(|n| (900..1150).contains(&n)));
    }

    #[test]
    fn mirrored_supplies_clear_nests_planters_and_each_other() {
        let mut rich = [false; 2];
        for seed in (0..4096).chain([u32::MAX]) {
            let (_, sites) = generate(seed);
            for (i, &s) in sites.iter().enumerate() {
                assert!((130..=3470).contains(&s.x) && (130..=2270).contains(&s.y));
                assert!(sites.contains(&Site { x: 3600 - s.x, ..s }));
                assert!(sites.contains(&Site { y: 2400 - s.y, ..s }));
                for y in [840, 1560] {
                    assert!(distance_sq(s, 1800, y) >= 240 * 240);
                }
                for t in &sites[..i] {
                    assert!(distance_sq(s, t.x, t.y) >= 220 * 220);
                }
                if s.kind == 1 && s.stock == 36 {
                    rich[usize::from((s.x - 1800).abs() <= 155)] = true;
                }
            }
            assert_eq!(
                sites
                    .iter()
                    .filter(|s| s.kind == 1 && s.stock == 36)
                    .count(),
                2
            );
            assert!(
                sites
                    .iter()
                    .any(|s| s.kind == 3 && s.stock == 24 && (s.x - 1800).abs() <= 155)
            );
            for x in [600, 3000] {
                for y in [690, 1710] {
                    let d = |s: &Site| distance_sq(*s, x, y);
                    let mut near = sites.iter().filter(|s| d(s) <= 445 * 445);
                    let first = near.next().unwrap();
                    assert_eq!(first.kind, 0);
                    assert!((250 * 250..=310 * 310).contains(&d(first)));
                    assert_eq!(near.next(), None);
                    assert!(
                        sites
                            .iter()
                            .any(|s| s.kind == 2 && (460 * 460..=700 * 700).contains(&d(s)))
                    );
                    let protein: u32 = sites
                        .iter()
                        .filter(|s| s.kind >= 2 && d(s) < 1000 * 1000)
                        .map(|s| s.stock)
                        .sum();
                    assert!(protein < 26);
                }
            }
        }
        assert_eq!(rich, [true, true]);
    }
}
