//! A two-route experiment. One tick is a second in this experiment only.
#![forbid(unsafe_code)]
#![deny(clippy::float_arithmetic)]

pub const RULES_VERSION: u32 = 1;
pub const TICKS: usize = 120;
const WORKERS: u8 = 12;
const THRESHOLD: u32 = 1 << 15;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Memory {
    Short,
    Long,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Returns {
    pub shortcut: u8,
    pub empty: u8,
    pub detour: u8,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct View {
    pub delivered: u16,
    pub failed: u16,
    pub last: Returns,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Order {
    FollowTrail,
    Divert,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Colony {
    blocked: std::ops::Range<usize>,
    decay: u32,
    tick: usize,
    scent: u32,
    idle: u8,
    due: [Returns; 11],
    probe_at: usize,
    view: View,
}

impl Colony {
    pub fn new(memory: Memory, blocked: std::ops::Range<usize>) -> Self {
        Self {
            blocked,
            // Q16 retention per tick, approximate half-lives of 6 and 24 ticks.
            decay: match memory {
                Memory::Short => 58386,
                Memory::Long => 63670,
            },
            tick: 0,
            scent: 2 * THRESHOLD,
            idle: WORKERS,
            due: [Returns::default(); 11],
            probe_at: 0,
            view: View::default(),
        }
    }
    pub fn view(&self) -> View {
        self.view
    }

    /// An order is chosen from the previous tick's observations.
    pub fn step(&mut self, order: Order) {
        let t = self.tick;
        assert!(t < TICKS, "trial is complete");
        let r = std::mem::take(&mut self.due[t % 11]);
        self.view.last = r;
        self.view.delivered += u16::from(r.shortcut + r.detour);
        self.view.failed += u16::from(r.empty);
        self.idle += r.shortcut + r.detour + r.empty;
        self.scent = ((u64::from(self.scent) * u64::from(self.decay)) >> 16) as u32
            + u32::from(r.shortcut) * (THRESHOLD / 2);
        let dispatch = self.idle.min(3);
        self.idle -= dispatch;
        let direct = if order == Order::Divert {
            0
        } else if self.scent >= THRESHOLD {
            dispatch
        } else if dispatch > 0 && t >= self.probe_at {
            self.probe_at = t + 15;
            dispatch.min(2)
        } else {
            0
        };
        let arrival = &mut self.due[(t + 6) % 11];
        if self.blocked.contains(&(t + 3)) {
            arrival.empty += direct;
        } else {
            arrival.shortcut += direct;
        }
        self.due[(t + 10) % 11].detour += dispatch - direct;
        self.tick += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn harvest(memory: Memory, end: usize) -> u16 {
        let mut c = Colony::new(memory, 40..end);
        for _ in 0..TICKS {
            c.step(Order::FollowTrail);
            assert_eq!(
                c.idle
                    + c.due
                        .iter()
                        .map(|r| r.shortcut + r.empty + r.detour)
                        .sum::<u8>(),
                WORKERS
            );
        }
        c.view().delivered
    }
    #[test]
    fn conditions_reverse_the_preference() {
        use Memory::*;
        assert_eq!(harvest(Short, 40), 228);
        assert!(harvest(Short, 70) < harvest(Long, 70));
        assert!(harvest(Short, 120) > harvest(Long, 120));
    }
    #[test]
    fn no_advance_warning() {
        let mut a = Colony::new(Memory::Short, 3..20);
        let mut b = Colony::new(Memory::Short, 20..30);
        for _ in 0..6 {
            a.step(Order::FollowTrail);
            b.step(Order::FollowTrail);
            assert_eq!(a.view(), b.view());
        }
        a.step(Order::FollowTrail);
        b.step(Order::FollowTrail);
        assert_ne!(a.view(), b.view());
    }
}
