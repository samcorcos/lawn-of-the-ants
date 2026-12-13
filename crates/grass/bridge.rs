//! Browser host for the same state transition used by native playtests.
mod engine;
mod rival;

use engine::World;
use std::cell::RefCell;
thread_local! {
    static GAME: RefCell<(World,Vec<f32>)> = RefCell::new((World::new(1,0,1), Vec::new()));
}
#[unsafe(no_mangle)]
pub extern "C" fn reset(level: u32, trait_id: u32, seed: u32) {
    GAME.with_borrow_mut(|(w, _)| *w = World::new(level, trait_id, seed));
}
#[unsafe(no_mangle)]
pub extern "C" fn step(x: i32, y: i32, action: u32) {
    GAME.with_borrow_mut(|(w, _)| w.step(x, y, action));
}
#[unsafe(no_mangle)]
pub extern "C" fn snapshot() -> *const f32 {
    GAME.with_borrow_mut(|(w, v)| {
        *v = w.snapshot();
        assert_eq!(v.len(), 720);
        v.as_ptr()
    })
}
