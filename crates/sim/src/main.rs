use lawn_ai::{Pilot, Policy};
use lawn_core::{Colony, Memory, RULES_VERSION, TICKS};
use std::{thread, time::Instant};

const CASES: [(Memory, Policy); 4] = [
    (Memory::Short, Policy::Passive),
    (Memory::Long, Policy::Passive),
    (Memory::Short, Policy::Reactive),
    (Memory::Long, Policy::Reactive),
];
fn play(mut seed: u64, memory: Memory, policy: Policy) -> u64 {
    // SplitMix64 maps a case index to one interruption, shared by all policies.
    seed = seed.wrapping_add(0x9e3779b97f4a7c15);
    seed = (seed ^ (seed >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    seed = (seed ^ (seed >> 27)).wrapping_mul(0x94d049bb133111eb);
    seed ^= seed >> 31;
    let start = 15 + (seed % 46) as usize;
    let length = ((seed >> 32) % 81) as usize;
    let mut colony = Colony::new(memory, start..start + length);
    let mut pilot = Pilot::default();
    for _ in 0..TICKS {
        colony.step(pilot.decide(policy, colony.view()));
    }
    u64::from(colony.view().delivered)
}
fn batch(count: u64, threads: u64) -> [u64; 4] {
    let handles: Vec<_> = (0..threads)
        .map(|i| {
            thread::spawn(move || {
                let mut totals = [0; 4];
                for seed in (i..count).step_by(threads as usize) {
                    for (total, (memory, policy)) in totals.iter_mut().zip(CASES) {
                        *total += play(seed, memory, policy);
                    }
                }
                totals
            })
        })
        .collect();
    let mut out = [0; 4];
    for handle in handles {
        for (a, b) in out.iter_mut().zip(handle.join().unwrap()) {
            *a += b;
        }
    }
    out
}
fn main() {
    let mut args = std::env::args().skip(1);
    let count = args
        .next()
        .map_or(10000, |s| s.parse().expect("positive number of seeds"));
    let workers = args.next().map_or(1, |s| s.parse().expect("worker count"));
    assert!((1..=1_000_000_000).contains(&count) && (1..=128).contains(&workers));
    let now = Instant::now();
    let results = batch(count, workers);
    let seconds = now.elapsed().as_secs_f64();
    println!(
        "rules {RULES_VERSION}, {count} seeds, {workers} threads, {} trials, {:.0} trials/s",
        count * 4,
        count as f64 * 4. / seconds
    );
    for ((m, p), sum) in CASES.into_iter().zip(results) {
        println!(
            "{m:?} {p:?} delivered {sum}, mean {:.2}",
            sum as f64 / count as f64
        );
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pinned_batch() {
        assert_eq!(batch(10000, 1), [1615746, 1494969, 1716595, 1741788]);
    }
    #[test]
    fn same_results_across_workers() {
        assert_eq!(batch(257, 1), batch(257, 4));
    }
}
