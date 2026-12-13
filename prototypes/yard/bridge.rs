//! Browser host for the same state transition used by native playtests.
#[cfg(test)]
mod checks;
mod engine;
mod fog;
mod layout;
mod rival;

use engine::World;
use std::cell::RefCell;
thread_local! {
    static GAME: RefCell<(World,Vec<f32>)> = RefCell::new((World::new(7), Vec::new()));
}
#[unsafe(no_mangle)]
pub extern "C" fn reset(seed: u32) {
    GAME.with_borrow_mut(|(w, _)| *w = World::new(seed));
}
#[unsafe(no_mangle)]
pub extern "C" fn step(x: i32, y: i32, action: u32) {
    GAME.with_borrow_mut(|(w, _)| w.step(x, y, action));
}
#[unsafe(no_mangle)]
pub extern "C" fn snapshot() -> *const f32 {
    GAME.with_borrow_mut(|(w, v)| {
        *v = w.view(0);
        assert_eq!(v.len(), 6848);
        v.as_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn reset_planter(seed: u32) {
    GAME.with_borrow_mut(|(w, _)| *w = World::expedition(seed));
}

#[cfg(test)]
mod planter_checks;

#[cfg(all(test, skirmish))]
#[path = "roaming_checks.rs"]
mod roaming_checks;

#[cfg(skirmish)]
mod first_sweep;
#[cfg(skirmish)]
mod skirmish_ai;

// Match setup owns the style bit. The rival never receives a yard number.
#[cfg(skirmish)]
thread_local! {
    static WIDE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

#[cfg(skirmish)]
#[unsafe(no_mangle)]
pub extern "C" fn reset_skirmish(seed: u32) {
    WIDE.set(first_sweep::wide(seed));
    GAME.with_borrow_mut(|(w, _)| *w = World::skirmish(seed));
}

// Only the offline skirmish calls this export. Read the clock from the
// simulation, so pausing or changing speed cannot grant extra decisions.
#[cfg(skirmish)]
#[unsafe(no_mangle)]
pub extern "C" fn step_skirmish(x: i32, y: i32, action: u32) {
    GAME.with_borrow_mut(|(w, _)| {
        let other = if w.elapsed_ticks().is_multiple_of(15) {
            first_sweep::decide(&w.view(1), w.elapsed_ticks(), WIDE.get())
        } else {
            (-1, -1, 0)
        };
        w.step_pair((x, y, action), other);
    });
}
