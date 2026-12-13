// Compile against the unchanged Frontier skirmish library. Tuning map 5 only.
use frontier::{
    Cmd, Mask, World,
    policy::{Plan, Policy},
};
fn plan(parties: [u8; 3], sites: [usize; 3], provision_first: bool) -> Policy {
    Policy::new(Plan::Fixed {
        parties,
        sites,
        provision_first,
    })
}
fn replay(first: usize, script: bool) -> (i8, u32) {
    let mut w = World::new(5, 360, false, true);
    let mut p = plan([6, 0, 0], [2, 1, 0], true);
    let mut r = plan([5, 0, 0], [0, 1, 2], false);
    for tick in 0..9000 {
        if tick == 240 {
            r = plan([3, 2, 0], [first, 1 - first, 2], false);
        }
        if tick == 720 {
            p = plan([2, 2, 2], [2, 1, 0], false);
        }
        let mut cmd = [Cmd::Wait; 2];
        if tick % 60 == 0 {
            let v = w.view(0, Mask::Blind);
            cmd[0] = if script && tick >= 720 {
                match tick {
                    720 => Cmd::Deploy(5, 2),
                    780 => Cmd::Deploy(58, 1),
                    1020 => Cmd::Start(2),
                    1260 => Cmd::Start(1),
                    1380 => Cmd::Deploy(5, 1),
                    _ => Cmd::Wait,
                }
            } else {
                p.decide(&v)
            };
            cmd[1] = r.decide(&w.view(1, Mask::Blind));
            for (seat, c) in cmd.iter().copied().enumerate() {
                let own = w.view(seat, Mask::Blind);
                match c {
                    Cmd::Deploy(mask, i) => assert!(own.charted[i] && (1..=63).contains(&mask)),
                    Cmd::Start(i) => assert!(
                        own.charted[i]
                            && !own.paid[i]
                            && own.residents[i].count_ones() >= 2
                            && own.food[0] >= 8
                            && own.food[1] >= 6
                    ),
                    _ => {}
                }
            }
        }
        if let Some(result) = w.step(cmd) {
            assert_eq!(w.nursery.points(if script { 0 } else { 1 }), 2);
            return (result, w.tick);
        }
    }
    unreachable!()
}
#[test]
fn five_workers_and_a_forager() {
    for first in [0, 1] {
        assert_eq!(replay(first, false), (-1, [1840, 1617][first]));
        assert_eq!(replay(first, true), (1, [1734, 1776][first]));
    }
}
