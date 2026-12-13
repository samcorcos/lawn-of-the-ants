//! Compare the planter rival with and without a contested personal trip.
//! Run as described in skirmish_study.md. Only filtered views reach the pilots.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;
use engine::{Cmd, WAIT, World};
use std::fmt::Write;

#[derive(Debug, Clone, Copy)]
enum Opponent {
    V1,
    Home,
    Flank,
}
use Opponent::*;

// Keep a home-only colony on its own side first. The other script goes to
// the outer pockets and claims the first legal planter, nearest first.
fn fixed(s: &mut [f32], tick: u32, other: Opponent, next: &mut usize) -> Cmd {
    if matches!(other, V1) {
        return rival::decide(s, tick);
    }
    let dir = if s[27] < 1800. { 1 } else { -1 };
    let (x, y) = (s[27] as i32, s[28] as i32);
    if matches!(other, Flank)
        && s[559] == 0.
        && let Some(i) = (0..2).filter(|i| s[582 + 8 * i] != 0.).min_by_key(|i| {
            let dx = s[577 + 8 * i] as i32 - x;
            let dy = s[578 + 8 * i] as i32 - y;
            (dx * dx + dy * dy, dy * dir)
        })
    {
        return (-1, -1, 34 + i as u32);
    }
    s[582] = 0.;
    s[590] = 0.;
    let cmd = rival::decide(s, tick);
    let path = match other {
        Home => [
            (260, -520),
            (480, 0),
            (260, 590),
            (1220, -330),
            (1190, 735),
            (1250, -830),
        ],
        Flank => [
            (350, 460),
            (1120, 650),
            (1250, -160),
            (1150, -850),
            (600, -730),
            (90, -470),
        ],
        V1 => unreachable!(),
    };
    if s[301] == 0.
        && cmd.2 != 33
        && let Some(&(dx, dy)) = path.get(*next)
    {
        *next += 1;
        return (x + dx * dir, y + dy * dir, 0);
    }
    cmd
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
struct Fork {
    tick: u32,
    before: Cmd,
    after: Cmd,
    slot: usize,
    kind: u32,
    stock: u32,
    near: u32,
    distance: i32,
    scout_seen: bool,
    patch_seen: bool,
    workers: u32,
}
impl Fork {
    fn at(s: &[f32], other: &[f32], tick: u32, before: Cmd, after: Cmd) -> Self {
        let (x, y, a) = after;
        assert_eq!(a, 0);
        let (slot, p) = s[40..296]
            .as_chunks::<16>()
            .0
            .iter()
            .enumerate()
            .find(|(_, p)| p[4] > 0. && p[0] as i32 == x && p[1] as i32 == y)
            .expect("Changed order must name a known patch");
        assert!(p[11] > 0. && p[13] > 0. && p[10] > 0. && p[2] > 0.);
        let dx = x - s[296] as i32;
        let dy = y - s[297] as i32;
        Self {
            tick,
            before,
            after,
            slot,
            kind: p[10] as u32,
            stock: p[2] as u32,
            near: p[13] as u32,
            distance: (dx * dx + dy * dy).isqrt(),
            // Audit only, after both orders. A person in the other seat
            // may see the patch but miss the scout issuing the challenge.
            scout_seen: other[430] != 0.,
            patch_seen: other[51 + 16 * slot] != 0.,
            workers: other[46 + 16 * slot] as u32,
        }
    }
}

#[derive(Debug, PartialEq)]
struct ResultRow {
    result: u32,
    end: u32,
    food: [u32; 16],
    changes: u32,
}
fn play(
    seed: u32,
    map: u32,
    seat: usize,
    opponent: Opponent,
    limit: u32,
    history: &mut Vec<(Cmd, Cmd)>,
) -> (Option<Fork>, ResultRow) {
    let mut w = World::variant(seed, map);
    let mut next = 0;
    let mut first = None;
    let mut changes = 0;
    for tick in (0..=9000).step_by(15) {
        let s = w.view(seat);
        if s[2] != 0. {
            let food = std::array::from_fn(|slot| s[52 + 16 * slot] as u32);
            return (
                first,
                ResultRow {
                    result: s[2] as u32,
                    end: s[30] as u32,
                    food,
                    changes,
                },
            );
        }
        let theirs = fixed(&mut w.view(1 - seat), tick, opponent, &mut next);
        let old = rival::decide(&s, tick);
        if limit == 0 {
            history.push((old, theirs));
        } else if first.is_none() {
            assert_eq!(history[tick as usize / 15], (old, theirs));
        }
        let ours = if changes < limit {
            skirmish_ai::decide(&s, tick)
        } else {
            old
        };
        if ours != old {
            changes += 1;
            let f = Fork::at(&s, &w.view(1 - seat), tick, old, ours);
            if first.is_none() {
                first = Some(f);
            }
        }
        let (l, r) = if seat == 0 {
            (ours, theirs)
        } else {
            (theirs, ours)
        };
        w.step_pair(l, r);
        for _ in 1..15 {
            w.step_pair(WAIT, WAIT);
        }
    }
    unreachable!()
}

fn trial(seed: u32, map: u32, seat: usize, opponent: Opponent) -> String {
    let mut history = Vec::new();
    let (_, base) = play(seed, map, seat, opponent, 0, &mut history);
    let (first, full) = play(seed, map, seat, opponent, u32::MAX, &mut history);
    let mut text = format!(
        "{seed},{map},{seat},{opponent:?},{},{},{},{},{}",
        base.result, base.end, full.result, full.end, full.changes
    );
    if let Some(f) = first {
        let (once, one) = play(seed, map, seat, opponent, 1, &mut history);
        assert_eq!(once, first);
        let (x, y, act) = f.before;
        write!(
            text,
            ",{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}",
            one.result,
            one.end,
            f.tick,
            x,
            y,
            act,
            f.after.0,
            f.after.1,
            f.kind,
            f.stock,
            f.near,
            f.distance,
            base.food[f.slot],
            one.food[f.slot],
            full.food[f.slot],
            u32::from(f.scout_seen),
            u32::from(f.patch_seen),
            f.workers
        )
        .unwrap();
    } else {
        assert_eq!(base, full);
        write!(
            text,
            ",{},{},-1,-1,-1,0,-1,-1,0,0,0,0,0,0,0,0,0,0",
            base.result, base.end
        )
        .unwrap();
    }
    text
}
fn main() {
    let mut args = std::env::args().skip(1).map(|s| s.parse::<u32>().unwrap());
    let first = args.next().unwrap_or(8064);
    let count = args.next().unwrap_or(64);

    println!(
        "seed,map,seat,opponent,base,base_end,full,full_end,changes,once,once_end,fork,old_x,old_y,old_cmd,x,y,kind,stock,near,distance,base_food,once_food,full_food,seen_scout,seen_patch,workers"
    );
    std::thread::scope(|scope| {
        let jobs: Vec<_> = (0..4)
            .map(|map| {
                scope.spawn(move || {
                    let mut lines = Vec::new();
                    for seed in first..first + count {
                        for seat in 0..2 {
                            for opponent in [V1, Home, Flank] {
                                lines.push(trial(seed, map, seat, opponent));
                            }
                        }
                    }
                    lines.join("\n")
                })
            })
            .collect();
        for job in jobs {
            println!("{}", job.join().unwrap());
        }
    });
}

#[cfg(test)]
mod checks {
    use super::*;

    #[test]
    fn one_extra_load_can_help_or_hurt() {
        for seat in 0..2 {
            for (seed, before, after, near, seen) in [(8065, 4, 1, 2, false), (8072, 1, 4, 1, true)]
            {
                let mut history = Vec::new();
                let (_, base) = play(seed, 0, seat, Flank, 0, &mut history);
                let (first, one) = play(seed, 0, seat, Flank, 1, &mut history);
                let (again, full) = play(seed, 0, seat, Flank, u32::MAX, &mut history);
                assert_eq!(first, again);
                let f = first.unwrap();
                assert_eq!((f.tick, f.stock, f.kind, f.near), (1665, 32, 1, near));
                assert_eq!((f.scout_seen, f.patch_seen), (seen, true));
                assert_eq!(base.result, before);
                assert_eq!(one.result, after);
                assert_eq!(base.food[f.slot] + 4, one.food[f.slot]);
                assert_eq!(one, full);
            }
        }
    }
}
