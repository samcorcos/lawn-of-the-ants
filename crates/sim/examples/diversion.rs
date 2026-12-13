//! Paired route decisions. Run with cargo run -p lawn-sim --example diversion.
use lawn_ai::{Pilot, Policy};
use lawn_core::{Colony, Memory, Order, TICKS, View};

/// Wait for a second empty group before reacting. A successful shortcut
/// return clears the warning. Quiet ticks and detours give no new evidence.
#[derive(Default)]
struct Confirm {
    warned: bool,
    pilot: Pilot,
}

impl Confirm {
    fn decide(&mut self, mut view: View) -> Order {
        if view.last.shortcut > 0 {
            self.warned = false;
        }
        if view.last.empty > 0 && !self.warned {
            self.warned = true;
            // Suppress the first alarm but keep the baseline countdown running.
            view.last.empty = 0;
        }
        self.pilot.decide(Policy::Reactive, view)
    }
}

fn compare(memory: Memory, start: usize, duration: usize) -> (u16, u16) {
    let mut immediate = Colony::new(memory, start..start + duration);
    let mut delayed = immediate.clone();
    let mut baseline = Pilot::default();
    let mut confirm = Confirm::default();
    for _ in 0..TICKS {
        immediate.step(baseline.decide(Policy::Reactive, immediate.view()));
        delayed.step(confirm.decide(delayed.view()));
    }
    (immediate.view().delivered, delayed.view().delivered)
}

fn main() {
    println!("memory,closure_ticks,confirmed_wins,ties,reactive_wins,net_food_for_confirmation");
    for memory in [Memory::Short, Memory::Long] {
        for duration in [0, 1, 3, 6, 12, 30, 60] {
            let (mut wins, mut ties, mut losses, mut net) = (0, 0, 0, 0);
            for start in 15..=60 {
                let (reactive, confirmed) = compare(memory, start, duration);
                let delta = i32::from(confirmed) - i32::from(reactive);
                net += delta;
                match delta.cmp(&0) {
                    std::cmp::Ordering::Greater => wins += 1,
                    std::cmp::Ordering::Equal => ties += 1,
                    std::cmp::Ordering::Less => losses += 1,
                }
            }
            println!("{memory:?},{duration},{wins},{ties},{losses},{net}");
        }
    }
}
