mod engine;
use engine::World;
use std::cell::RefCell;
thread_local! {
    static GAME: RefCell<(World, Vec<f32>)> = RefCell::new((World::new(), Vec::new()));
}
#[unsafe(no_mangle)]
pub extern "C" fn reset() {
    GAME.with_borrow_mut(|(w, _)| *w = World::new());
}
#[unsafe(no_mangle)]
pub extern "C" fn step(x: f32, y: f32, action: u32) {
    GAME.with_borrow_mut(|(w, _)| w.step(x, y, action));
}
#[unsafe(no_mangle)]
pub extern "C" fn snapshot() -> *const f32 {
    GAME.with_borrow_mut(|(w, v)| {
        *v = w.snapshot();
        assert_eq!(v.len(), 130);
        v.as_ptr()
    })
}
