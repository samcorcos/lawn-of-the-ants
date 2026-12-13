//! Baselines only. No seed, future weather, or private simulation state.
use lawn_core::{Order, View};

#[derive(Clone, Copy, Debug)]
pub enum Policy {
    Passive,
    Reactive,
}

#[derive(Default)]
pub struct Pilot {
    remaining: u8,
}
impl Pilot {
    pub fn decide(&mut self, policy: Policy, view: View) -> Order {
        if matches!(policy, Policy::Reactive) && view.last.empty > 0 {
            self.remaining = 12;
        }
        if self.remaining > 0 {
            self.remaining -= 1;
            Order::Divert
        } else {
            Order::FollowTrail
        }
    }
}
