//! Optional planter variants. Move existing packages of food, never their
//! coordinates. Only the world sees these swaps before discovery.
use crate::layout::Site;

fn opposite(s: Site) -> Site {
    Site {
        x: 3600 - s.x,
        y: 2400 - s.y,
        ..s
    }
}

fn exchange(sites: &mut [Site; 16], kind: u32, quantity: u32, flank: u32) {
    // Select one of each mirrored pair in geographic order, independent of
    // shuffled IDs. There is always one prize and one flank of each kind.
    let center = sites
        .iter()
        .position(|s| {
            (s.x - 1800).abs() <= 155 && s.y < 1200 && s.kind == kind && s.stock == quantity
        })
        .expect("central prize");
    let edge = sites
        .iter()
        .position(|s| s.x <= 1307 && (s.y - 1200).abs() >= 892 && s.kind == flank)
        .expect("outer pocket");
    let peer = |i: usize| {
        sites
            .iter()
            .position(|&s| s == opposite(sites[i]))
            .expect("mirrored site")
    };
    let other = (peer(center), peer(edge));
    for (i, j) in [(center, edge), other] {
        let (a, b) = (sites[i], sites[j]);
        sites[i] = Site {
            kind: b.kind,
            stock: b.stock,
            ..a
        };
        sites[j] = Site {
            kind: a.kind,
            stock: a.stock,
            ..b
        };
    }
}

/// Apply once to fresh output from layout::sites. Higher numbers are
/// reserved and leave the baseline alone.
pub fn shift(sites: &mut [Site; 16], variant: u32) {
    if matches!(variant, 1 | 3) {
        exchange(sites, 1, 36, 1)
    }
    if matches!(variant, 2 | 3) {
        exchange(sites, 3, 24, 2)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn opening_mirrors_spacing_and_all_food_packages_survive() {
        let packages = |sites: [Site; 16]| {
            let mut items = sites.map(|s| (s.kind, s.stock));
            items.sort();
            items
        };
        for seed in 0..4096 {
            let original = crate::layout::sites(seed);
            for variant in 0..=3u32 {
                let mut shifted = original;
                shift(&mut shifted, variant);
                assert_eq!(packages(original), packages(shifted));
                let changes = original
                    .iter()
                    .zip(&shifted)
                    .filter(|(a, b)| a != b)
                    .count();
                assert_eq!(changes, 4 * variant.count_ones() as usize);
                for (i, s) in shifted.iter().enumerate() {
                    assert_eq!((s.x, s.y), (original[i].x, original[i].y));
                    assert!(shifted.contains(&opposite(*s)));
                    if (s.x - 1800).abs() > 155 && (s.y - 1200).abs() < 892 {
                        assert_eq!(s, &original[i])
                    }
                    for t in &shifted[..i] {
                        assert!((s.x - t.x).pow(2) + (s.y - t.y).pow(2) >= 220 * 220);
                    }
                }
            }
        }
    }
}
