//! Isolated frontier experiment. All public observations belong to the acting seat.
pub mod labor;
pub mod nursery;
pub mod vision;
pub use labor::Order;
pub use vision::{Mask, Pixel};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cmd {
    Wait,
    Scout(Pixel),
    Add(usize),
    Remove(usize),
    Deploy(u8, usize), // bits for worker IDs 1..6, site index 0..3
    Return(u8),
    Start(usize),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Patch {
    pub pos: Pixel,
    pub kind: u32,  // sugar 0/1, protein 2/3
    pub stock: u32, // last seen
    pub last: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct View {
    pub tick: u32,
    pub seat: usize,
    pub home: Pixel,
    pub scout: Pixel,
    pub scout_loaded: bool,
    pub scout_busy: bool,
    pub scout_returning: bool,
    pub workers: [Pixel; 6],
    pub loaded: [bool; 6],
    pub orders: [Order; 6],
    pub food: [u32; 2],
    pub patches: [Option<Patch>; 16],
    pub targets: [u8; 16],
    pub sites: [Pixel; 3], // North, Center, South
    pub charted: [bool; 3],
    pub visible: [bool; 3], // actual economic visibility, unmasked
    pub residents: [u8; 3], // arrival bitsets
    pub paid: [bool; 3],
    pub ticks: [u16; 3],
    pub nurse: [u8; 3],
    pub enemy: [Option<Pixel>; 7], // visible only. slot 0 scout
}

#[cfg(skirmish)]
#[path = "target/layout.rs"]
pub mod layout;
#[cfg(skirmish)]
mod world;
#[cfg(skirmish)]
pub use world::World;

#[cfg(skirmish)]
pub mod policy;
