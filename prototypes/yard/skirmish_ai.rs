//! Experimental planter rival. A nearby race for a first load can interrupt
//! exploration. Discovery and all standing crew changes still go through Yard.
pub fn decide(s: &[f32], tick: u32) -> (i32, i32, u32) {
    let usual = crate::rival::decide(s, tick);
    // Keep scouting until a convoy has committed. An early dash home
    // can otherwise hide the second planter and its food from the planner.
    if s[552] == 0.
        || s[553] == 0.
        || s[2] != 0.
        || !tick.is_multiple_of(15)
        || usual.2 >= 33
        || s[301] == 2.
        || s[300] >= 0.
        || s[3] <= s[15]
    {
        return usual;
    }
    let dir = if s[27] < 1800. { 1 } else { -1 };
    let unpaid = (s[8] - s[7] - f32::from(s[12] != 0.)).max(0.);
    let patches = s[40..296].as_chunks::<16>().0;
    patches
        .iter()
        .filter_map(|p| {
            // Require a live sighting of both the patch and an opponent. Leave
            // enough stock for each visible rival to take a load before us.
            if p[4] == 0.
                || p[11] == 0.
                || p[13] == 0.
                || p[10] == 0.
                || p[14] != 0.
                || p[2] < (1. + p[13]) * p[7]
                || (p[10] >= 2. && s[4] >= s[6] + unpaid * s[16])
            {
                return None;
            }
            let (x, y) = (p[0] as i32, p[1] as i32);
            let d2 = (x - s[296] as i32).pow(2) + (y - s[297] as i32).pow(2);
            // Restrict pursuit to the scout's sight radius. Break distance
            // ties by local geography so the slot shuffle cannot pick a side.
            (d2 <= 410 * 410).then_some(((-d2, dir * x, dir * y), (x, y, 0)))
        })
        .max_by_key(|&(key, _)| key)
        .map_or(usual, |(_, order)| order)
}

#[cfg(test)]
mod tests {
    use super::decide;

    fn encounter(dir: i32, slot: usize) -> Vec<f32> {
        let mut s = vec![0.; 6848];
        s[0] = 30.;
        s[1] = 300.;
        s[3] = 24.;
        s[5] = 70.;
        s[6] = 12.;
        s[8] = 3.;
        s[9] = 7.;
        s[15..17].copy_from_slice(&[8., 6.]);
        s[18..21].copy_from_slice(&[1800., (1200 - 300 * dir) as f32, 5.]);
        s[23..25].copy_from_slice(&[14., 3.]);
        s[27..29].copy_from_slice(&[(1800 - 1200 * dir) as f32, 1200.]);
        s[30] = 900.;
        s[33] = 1.;
        s[296..303].copy_from_slice(&[(1800 - 100 * dir) as f32, 1200., 0., 0., -1., 1., 1.]);
        s[424..431].copy_from_slice(&[1800., 1200., 0., 0., -1., 1., 1.]);
        s[552..554].copy_from_slice(&[1., 2.]);
        s[560..564].copy_from_slice(&[10., 4., 6., 3.]);
        let b = 40 + 16 * slot;
        s[b..b + 16].copy_from_slice(&[
            1800.,
            (1200 + 150 * dir) as f32,
            24.,
            24.,
            1.,
            0.,
            0.,
            4.,
            0.,
            30.,
            3.,
            1.,
            0.,
            1.,
            0.,
            0.,
        ]);
        s
    }
    #[test]
    fn visible_opponent_changes_an_exploration_order() {
        let mut s = encounter(1, 0);
        assert_ne!(crate::rival::decide(&s, 900), (1800, 1350, 0));
        assert_eq!(decide(&s, 900), (1800, 1350, 0));
        s[33] = 0.;
        s[424..432].fill(0.);
        s[53] = 0.;
        assert_eq!(decide(&s, 900), crate::rival::decide(&s, 900));
    }

    #[test]
    fn a_visible_rival_beside_a_stale_patch_is_not_a_live_report() {
        let mut s = encounter(1, 0);
        s[40..42].copy_from_slice(&[2110., 1200.]);
        s[424] = 2050.;
        s[49] = 24.;
        s[51] = 0.;
        assert_eq!(decide(&s, 900), crate::rival::decide(&s, 900));
        s[49] = 30.;
        s[51] = 1.;
        s[296] = 1720.;
        assert_eq!(decide(&s, 900), (2110, 1200, 0));
    }

    #[test]
    fn preserve_normal_commands_when_the_dash_is_disabled_or_wasteful() {
        for (field, value) in [
            (552, 0.), // earlier mission
            (553, 0.), // still searching for a planter
            (2, 1.),   // ended
            (3, 8.),   // preserve food collection
            (300, 0.), // already walking to a discovered patch
            (301, 2.), // returning
            (42, 4.),  // last load is contested
            (50, 0.),  // renewing clover
            (54, 1.),  // first load already returned
            (4, 30.),  // pantry covers remaining brood and reserve
        ] {
            let mut s = encounter(1, 0);
            s[field] = value;
            assert_eq!(
                decide(&s, 900),
                crate::rival::decide(&s, 900),
                "field {field}"
            );
        }
        let mut s = encounter(1, 0);
        assert_eq!(decide(&s, 901), (-1, -1, 0));
        s[4] = 6.;
        s[17] = 1.;
        assert_eq!(decide(&s, 900), (-1, -1, 33));
    }

    #[test]
    fn mirrored_contests_break_distance_ties_without_slot_order() {
        for dir in [-1, 1] {
            for i in [0, 5, 15] {
                let mut s = encounter(dir, i);
                let j = 15 - i;
                s.copy_within(40 + i * 16..56 + i * 16, 40 + j * 16);
                s[41 + j * 16] = (1200 - 150 * dir) as f32;
                assert_eq!(decide(&s, 900), (1800, 1200 + 150 * dir, 0));
            }
        }
    }
}
