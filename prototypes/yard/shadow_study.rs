//! Study only. Ask the regular planner to play the left seat without touching
//! the production Wasm API. Use the same rival and clock as the live skirmish.
#[allow(dead_code)]
mod engine;
mod first_sweep;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;
use engine::{Cmd, WAIT, World};
use std::cell::RefCell;
thread_local! {
    static GAME: RefCell<(World, bool, Vec<f32>)> = RefCell::new((World::skirmish(7),false,Vec::new()));
}

#[unsafe(no_mangle)]
pub extern "C" fn begin(seed: u32) {
    GAME.with_borrow_mut(|g| *g = (World::skirmish(seed), first_sweep::wide(seed), Vec::new()));
}

#[unsafe(no_mangle)]
pub extern "C" fn view() -> *const f32 {
    GAME.with_borrow_mut(|(w, _, v)| {
        *v = w.view(0);
        v.as_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn proposed() -> u64 {
    GAME.with_borrow(|(w, _, _)| {
        let (x, y, a) = rival::decide(&w.view(0), w.elapsed_ticks());
        (x + 1) as u64 | (((y + 1) as u64) << 13) | (u64::from(a) << 26)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn advance(x: i32, y: i32, action: u32) {
    GAME.with_borrow_mut(|(w, wide, _)| {
        let t = w.elapsed_ticks();
        let red: Cmd = if t.is_multiple_of(15) {
            first_sweep::decide(&w.view(1), t, *wide)
        } else {
            WAIT
        };
        w.step_pair((x, y, action), red);
    })
}
