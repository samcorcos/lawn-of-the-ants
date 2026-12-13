//! Skirmish only. Match setup picks a style once. The pilot never sees the seed.

/// One fair bit from a separate SplitMix64 stream. Match geography, tie breaks
/// and slot shuffling use different inputs. Yard 8 keeps the original rival.
pub fn wide(seed: u32) -> bool {
    if seed == 7 {
        return false;
    }
    let mut n = (0x38bd_b58b_687e_d927 ^ u64::from(seed)).wrapping_add(0x9e37_79b9_7f4a_7c15);
    n = (n ^ (n >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    n = (n ^ (n >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    (n ^ (n >> 31)) & 1 != 0
}

pub fn decide(s: &[f32], tick: u32, wide: bool) -> (i32, i32, u32) {
    // The wider sweep checks the outer fringe of the common frontier.
    // This is an order toward ground. It cannot target unseen food.
    if wide && tick == 0 && s[30] == 0. && s[2] == 0. && s[552] != 0. && s[28] != 1200. {
        return (
            if s[27] < 1800. { 1550 } else { 2050 },
            if s[28] < 1200. { 220 } else { 2180 },
            0,
        );
    }
    crate::skirmish_ai::decide(s, tick)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::World;

    #[test]
    fn numbered_yards_retain_their_original_draw() {
        assert_eq!(
            [7, 26, 28, 97000, 97001, 97005].map(wide),
            [false, true, true, true, false, true]
        );
    }

    #[test]
    fn original_yard_and_ordinary_rival_are_preserved() {
        assert!(!wide(7));
        for seat in 0..2 {
            let classic = World::skirmish(7).view(seat);
            assert_eq!(
                decide(&classic, 0, true),
                crate::skirmish_ai::decide(&classic, 0)
            );
            let s = World::skirmish(97000).view(seat);
            assert_eq!(decide(&s, 0, false), crate::skirmish_ai::decide(&s, 0));
            for t in [1, 15, 30] {
                assert_eq!(decide(&s, t, true), crate::skirmish_ai::decide(&s, t));
            }
        }
    }

    #[test]
    fn wide_sweep_depends_only_on_own_home() {
        for left in [false, true] {
            for right in [false, true] {
                let homes = [left, right];
                let world = World::placed_skirmish(97000, homes);
                for (seat, south) in homes.into_iter().enumerate() {
                    let s = world.view(seat);
                    let expected = (
                        if seat == 0 { 1550 } else { 2050 },
                        if south { 2180 } else { 220 },
                        0,
                    );
                    assert_eq!(decide(&s, 0, true), expected);
                }
            }
        }
    }
}
