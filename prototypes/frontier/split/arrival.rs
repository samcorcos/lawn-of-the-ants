// Tuning-only. See arrival.md. Build as a standalone rustc --test target.
// Blue uses the actual worker, scout, food and nursery controls via Policy.
use frontier::{
    Cmd, Mask, View, World,
    policy::{Plan, Policy},
};
const NORTH: usize = 0;
const CENTER: usize = 1;
const SOUTH: usize = 2;
const CHECK: u32 = 1200;
#[derive(Clone, Copy)]
struct Field {
    map: u32,
    gap: i32,
    seat: usize,
    mirror: bool,
    first: usize,
}
#[derive(Clone, Copy)]
enum Reply {
    WaitAfterHandoff,
    KeepPairs,
    Commit(usize),
    Opening,
    Count(Mask),
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Outcome {
    result: i8,
    tick: u32,
    double: bool,
    freeze: bool,
    first_reaction: Option<u32>,
}
fn fixed(parties: [u8; 3], sites: [usize; 3], provision_first: bool) -> Policy {
    Policy::new(Plan::Fixed {
        parties,
        sites,
        provision_first,
    })
}
fn center_workers(v: &View) -> usize {
    // Exclude the scout, workers in transit off the marker and hidden nurses.
    v.enemy[1..]
        .iter()
        .filter(|&&pos| pos == Some(v.sites[CENTER]))
        .count()
}
fn destination(n: usize) -> usize {
    if n >= 3 { NORTH } else { CENTER }
}

// One opportunity to change red's plan. Pressure is local to a paid site.
// The order of consideration is fixed at field creation.
fn defend(v: &View, first: usize) -> Option<Policy> {
    if v.ticks.contains(&360) {
        return None;
    }
    for i in [first, 1 - first] {
        if !v.paid[i] || v.residents[i].count_ones() < 2 {
            continue;
        }
        let (x, y) = v.sites[i];
        if v.enemy[1..]
            .iter()
            .flatten()
            .any(|&(a, b)| (a - x).pow(2) + (b - y).pow(2) <= 145 * 145)
        {
            return Some(fixed([4, 2, 0], [i, 1 - i, SOUTH], false));
        }
    }
    None
}
fn check_order(v: &View, c: Cmd) {
    match c {
        Cmd::Deploy(mask, i) => assert!((1..=63).contains(&mask) && v.charted[i]),
        Cmd::Start(i) => assert!(
            !v.paid[i] && v.food[0] >= 8 && v.food[1] >= 6 && v.residents[i].count_ones() >= 2
        ),
        _ => (),
    }
}
#[derive(Default)]
struct Record {
    blinded: Vec<View>,
    counts: [usize; 2],
}
fn play(
    f: Field,
    react: bool,
    reply: Reply,
    decision: u32,
    mut history: Option<&mut Record>,
) -> Outcome {
    let Field {
        map,
        gap,
        seat,
        mirror,
        first,
    } = f;
    let mut world = World::new(map, gap, mirror, true);
    let mut blue = fixed([6, 0, 0], [SOUTH, CENTER, NORTH], true);
    let mut red = fixed([5, 0, 0], [NORTH, CENTER, SOUTH], false);
    let mut first_reaction = None;
    let mut opening = 0;
    let mut late = None;
    for t in 0..9000 {
        if t <= decision
            && let Some(log) = history.as_mut()
        {
            log.blinded.push(world.view(seat, Mask::Blind));
            if t == decision {
                log.counts =
                    [Mask::Live, Mask::NoScout].map(|m| center_workers(&world.view(seat, m)));
            }
        }
        if t == 7200 {
            late = Some(world.nursery.ticks);
        }
        let mut orders = [Cmd::Wait; 2];
        if t % 60 == 0 {
            if t == 240 {
                red = fixed([2, 4, 0], [first, 1 - first, SOUTH], false);
            }
            if t == 720 {
                blue = fixed([2, 2, 2], [SOUTH, CENTER, NORTH], false);
                if matches!(reply, Reply::Opening) {
                    opening = center_workers(&world.view(seat, Mask::Live));
                }
            }
            // Both sides observe the same pre-step world. No reading pending orders.
            if react
                && first_reaction.is_none()
                && let Some(p) = defend(&world.view(1 - seat, Mask::Live), first)
            {
                red = p;
                first_reaction = Some(t);
            }
            if t == decision {
                let site = match reply {
                    Reply::Count(mask) => {
                        Some(destination(center_workers(&world.view(seat, mask))))
                    }
                    Reply::Opening => Some(destination(opening)),
                    Reply::Commit(i) => Some(i),
                    _ => None,
                };
                if let Some(i) = site {
                    blue = fixed([2, 4, 0], [SOUTH, i, 1 - i], false);
                }
            }
            let bv = world.view(seat, Mask::Blind);
            let rv = world.view(1 - seat, Mask::Blind);
            if t < 720 || !matches!(reply, Reply::WaitAfterHandoff) {
                orders[seat] = blue.decide(&bv);
            }
            orders[1 - seat] = red.decide(&rv);
            check_order(&bv, orders[seat]);
            check_order(&rv, orders[1 - seat]);
        }
        if let Some(z) = world.step(orders) {
            let a = world.nursery.points(seat);
            let b = world.nursery.points(1 - seat);
            return Outcome {
                result: if seat == 0 { z } else { -z },
                tick: world.tick,
                double: a >= 2,
                freeze: world.tick == 9000 && late == Some(world.nursery.ticks) && a == 1 && b == 1,
                first_reaction,
            };
        }
    }
    unreachable!()
}
fn fields() -> impl Iterator<Item = Field> {
    (0..32).flat_map(|map| {
        [360, 560, 760].into_iter().flat_map(move |gap| {
            [0, 1].into_iter().flat_map(move |seat| {
                [false, true].into_iter().map(move |mirror| Field {
                    map,
                    gap,
                    seat,
                    mirror,
                    first: 0,
                })
            })
        })
    })
}
#[test]
fn map_12_opposite_choices_without_a_blind_clue() {
    let mut histories = [Record::default(), Record::default()];
    for (first, history) in histories.iter_mut().enumerate() {
        let field = Field {
            map: 12,
            gap: 360,
            seat: 0,
            mirror: false,
            first,
        };
        let run = |reply| play(field, true, reply, CHECK, None);
        let live = play(field, true, Reply::Count(Mask::Live), CHECK, Some(history));
        assert_eq!(live, run(Reply::Count(Mask::NoScout)));
        assert_eq!(live, run(Reply::Commit(first)));
        assert_eq!(
            (live.result, live.tick, live.double, live.first_reaction),
            (1, 2700, true, Some(1560))
        );
        let wrong = run(Reply::Commit(1 - first));
        assert_eq!((wrong.result, wrong.tick, wrong.freeze), (0, 9000, true));
        let idle = run(Reply::WaitAfterHandoff);
        assert_eq!(
            (idle.result, idle.tick, idle.first_reaction),
            (-1, 9000, None)
        );
        assert_eq!(history.counts, [[4, 4], [2, 2]][first]);
    }
    assert_eq!(histories[0].blinded.len(), CHECK as usize + 1);
    assert_eq!(histories[0].blinded, histories[1].blinded);
}
// Wins, draws, losses, wins with two hatches, one-each dusk freezes.
fn results(reaction: bool, reply: Reply, tick: u32) -> [usize; 5] {
    let mut counts = [0; 5];
    for mut f in fields() {
        for first in [0, 1] {
            f.first = first;
            let e = play(f, reaction, reply, tick, None);
            counts[(1 - e.result) as usize] += 1;
            counts[3] += usize::from(e.result == 1 && e.double);
            counts[4] += usize::from(e.freeze);
        }
    }
    counts
}
#[test]
fn pressure_and_mask_controls() {
    assert_eq!(
        results(false, Reply::KeepPairs, CHECK),
        [719, 0, 49, 456, 0]
    );
    assert_eq!(
        results(true, Reply::KeepPairs, CHECK),
        [610, 8, 150, 417, 10]
    );
    assert_eq!(
        results(false, Reply::Count(Mask::Live), CHECK),
        [757, 0, 11, 728, 40]
    );
    assert_eq!(
        results(true, Reply::Opening, CHECK),
        [723, 30, 15, 600, 168]
    );
    for mask in [Mask::Live, Mask::NoScout] {
        assert_eq!(
            results(true, Reply::Count(mask), CHECK),
            [747, 8, 13, 683, 85]
        );
    }
}
#[test]
fn fixed_destinations_and_timing() {
    assert_eq!(
        results(true, Reply::Commit(NORTH), CHECK),
        [684, 43, 41, 476, 291]
    );
    assert_eq!(
        results(true, Reply::Commit(CENTER), CHECK),
        [679, 72, 17, 484, 284]
    );
    // One order slot later the conditional rule loses to always choosing Center.
    let score = |reply| {
        let [w, d, ..] = results(true, reply, CHECK + 60);
        2 * w + d
    };
    assert_eq!(score(Reply::Count(Mask::Live)), 1339);
    assert_eq!(score(Reply::Commit(CENTER)), 1432);
}

// Count paired reversals only when every non-contact field matched through the
// decision. Matching the count rule is evaluated separately from existence.
#[test]
fn matched_reversals() {
    let mut totals = [0usize; 5];
    for field in fields() {
        let mut histories = [Record::default(), Record::default()];
        let live = [0, 1].map(|first| {
            play(
                Field { first, ..field },
                true,
                Reply::Count(Mask::Live),
                CHECK,
                Some(&mut histories[first]),
            )
        });
        for h in &histories {
            assert_eq!(h.blinded.len(), CHECK as usize + 1);
        }
        if histories[0].blinded != histories[1].blinded {
            continue;
        }
        totals[0] += 1;
        let branch = |site| {
            [0, 1].map(|first| {
                play(
                    Field { first, ..field },
                    true,
                    Reply::Commit(site),
                    CHECK,
                    None,
                )
            })
        };
        let north = branch(NORTH);
        let center = branch(CENTER);
        for (i, pass) in [
            ((|x: Outcome| x.double) as fn(Outcome) -> bool),
            |x: Outcome| x.result == 1,
        ]
        .into_iter()
        .enumerate()
        {
            let a = north.map(pass);
            let b = center.map(pass);
            if a[0] != a[1] && a[0] == b[1] && a[1] == b[0] {
                totals[1 + i * 2] += 1;
                totals[2 + i * 2] += usize::from(live.into_iter().all(pass));
            }
        }
    }
    assert_eq!(totals, [376, 214, 191, 36, 26]);
}
