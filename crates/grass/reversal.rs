//! Native-only placement study. Compile as a test binary and run only
//! reversal_ with one test thread. Including the original harness keeps the scripts identical.
include!("balance.rs");

type Sites = [(i32, i32); 4];
const STARTS: [(u32, u32); 5] = [(1, 0), (2, 1), (2, 2), (3, 1), (3, 2)];
const PLANS: [Plan; 3] = [Split, Pack, Near];
const SAMPLE: [u32; 4] = [0, 1, 2, 7];
const ORIGINAL: Sites = [(600, 146), (600, 645), (170, 266), (1030, 540)];
// Clover and plum on the bisector, two matching insect finds in the grass.
fn sites(index: usize) -> Sites {
    let (clover, plum) = [(334, 688), (244, 569), (122, 464)][index / 3];
    let (x, y) = [(258, 235), (453, 139), (126, 650)][index % 3];
    [(600, clover), (600, plum), (x, y), (1200 - x, y)]
}

#[derive(Default, Debug)]
struct Tally {
    both_empty: u32,
    one_empty: [u32; 2],
    overlap: u32,
    swapped: u32,
    unique: u32,
    wins: [[[u32; 2]; 3]; 2],
    by_level: [u32; 3],
    flips: [[u32; 3]; 3],
    seat_disagreement: u32,
    pairs: u32,
}
fn run(
    sites: Sites,
    seed: u32,
    start: (u32, u32),
    right: bool,
    opening: usize,
    policy: Plan,
    interval: u32,
) -> bool {
    let mut w = World::new(start.0, start.1, seed).with_sites(sites);
    for t in (0u32..=4500).step_by(15) {
        let mut state = w.snapshot();
        state[22] = f32::NAN;
        state[382] = f32::NAN;
        let (a, b) = state.split_at_mut(360);
        let (own, enemy) = if right { (b, a) } else { (a, b) };
        if own[2] != 0. {
            return own[2] == 1.;
        }
        // Same one-second observation delay on both cadences. Availability
        // masking here changes only the test pilot's decision.
        if policy == Near && own[3] < own[15] + 10. {
            own[17] = 0.;
        }
        let cmd = if t >= 30 && (t - 30).is_multiple_of(interval) {
            act(own, t, policy, right)
        } else {
            REST
        };
        let other = if t == 0 {
            (
                enemy[40 + 16 * opening] as i32,
                enemy[41 + 16 * opening] as i32,
                0,
            )
        } else {
            rival::decide_for(enemy, t, !right)
        };
        if t == 30 {
            assert_eq!(enemy[108], opening as f32);
        }
        if right {
            w.step_pair(other, cmd)
        } else {
            w.step_pair(cmd, other)
        }
        for _ in 1..15 {
            w.step_pair(REST, REST)
        }
    }
    panic!("unfinished at dusk")
}
fn evaluate(sites: Sites, seeds: &[u32], interval: u32) -> Tally {
    let mut total = Tally::default();
    for &seed in seeds {
        for start in STARTS {
            let mut last = [0u8; 2];
            for right in [false, true] {
                let mut masks = [0u8; 2];
                for (opening, mask) in masks.iter_mut().enumerate() {
                    for (p, policy) in PLANS.into_iter().enumerate() {
                        if run(sites, seed, start, right, opening, policy, interval) {
                            total.wins[opening][p][usize::from(right)] += 1;
                            *mask |= 1 << p;
                        }
                    }
                }
                if right && masks != last {
                    total.seat_disagreement += 1;
                }
                last = masks;
                total.pairs += 1;
                let [c, p] = masks;
                match (c, p) {
                    (0, 0) => total.both_empty += 1,
                    (0, _) => total.one_empty[0] += 1,
                    (_, 0) => total.one_empty[1] += 1,
                    (a, b) if a & b != 0 => total.overlap += 1,
                    _ => {
                        println!(
                            "counter level={} bonus={} seed={seed} right={right} masks={masks:?}",
                            start.0, start.1
                        );
                        total.swapped += 1;
                        total.by_level[start.0 as usize - 1] += 1;
                        if c.is_power_of_two() && p.is_power_of_two() {
                            total.unique += 1;
                            total.flips[c.trailing_zeros() as usize]
                                [p.trailing_zeros() as usize] += 1;
                        }
                    }
                }
            }
        }
    }
    total
}
#[test]
fn reversal_search() {
    let mut best = None;
    for i in 0..9 {
        let t = evaluate(sites(i), &SAMPLE, 30);
        println!("{i} {t:?}");
        // Prefer more disjoint replies, then closer seat totals, then lower ID.
        let gap = t
            .wins
            .iter()
            .flatten()
            .map(|pair| pair[0].abs_diff(pair[1]))
            .sum::<u32>();
        let key = (t.swapped, std::cmp::Reverse(gap), std::cmp::Reverse(i));
        best = Some(best.map_or(key, |old| key.max(old)));
    }
    println!("best = {best:?}");
}

// Freeze the pilot winner before examining the remaining timing cases.
#[test]
fn reversal_validation() {
    let holdout: Vec<_> = (0..22).filter(|seed| !SAMPLE.contains(seed)).collect();
    let release: Vec<_> = (0..22).collect();
    let chosen = sites(0);
    println!("chosen 1s held out {:?}", evaluate(chosen, &holdout, 30));
    println!(
        "original 1s held out {:?}",
        evaluate(ORIGINAL, &holdout, 30)
    );
    println!("original 1s pilot {:?}", evaluate(ORIGINAL, &SAMPLE, 30));
    for (name, map) in [("chosen", chosen), ("original", ORIGINAL)] {
        println!("{name} 2s all {:?}", evaluate(map, &release, 60));
    }
    // Move both shared sources and both insects by small symmetric offsets.
    // Each fresh geometry sees identical weather and both pickup priorities.
    for (offset, seed) in [(-16, 3), (16, 4), (-8, 5), (8, 6), (-24, 8), (24, 9)] {
        let mut map = chosen;
        map[0].1 += offset;
        map[1].1 -= offset;
        map[2].0 += offset;
        map[3].0 -= offset;
        println!(
            "offset={offset} 1s {:?}",
            evaluate(map, &[seed, seed + 11], 30)
        );
    }
}
