//! Native check for the moving-red drill on map 5. No other maps accepted.
use frontier::{
    Cmd::{self, Add, Deploy, Scout, Start, Wait},
    Mask::{self, Blind, Live, NoScout},
    View,
    policy::Policy,
};

const HOME_SCRIPT: [(u32, Cmd); 9] = [
    (0, Scout((1800, 1560))),
    (60, Add(15)),
    (180, Add(10)),
    (240, Scout((1800, 840))),
    (300, Add(10)),
    (360, Add(10)),
    (420, Add(10)),
    (480, Add(10)),
    (540, Scout((1800, 1200))),
];

// The real browser session drives both decisions and observation masks.
// Begin at the nest rather than skipping the common prefix in the tests.
use super::Session;
struct Drill {
    session: Session,
    opening: Policy,
}
impl Drill {
    fn new(move_red: bool) -> Self {
        Self {
            session: Session::new(5, 360, if move_red { 8 } else { 0 }, 0),
            opening: Policy::new(super::SOUTH),
        }
    }
    fn view(&self, mask: Mask) -> View {
        self.session.world.view(0, mask)
    }
    fn step(&mut self, cmd: Cmd) -> Option<i8> {
        let t = self.session.world.tick;
        let c = if t < 720 && t.is_multiple_of(60) {
            let v = self.view(Blind);
            let action = self.opening.decide(&v);
            assert_eq!(
                action,
                HOME_SCRIPT
                    .iter()
                    .find_map(|&(tick, c)| (t == tick).then_some(c))
                    .unwrap_or(Wait)
            );
            action
        } else {
            cmd
        };
        self.session.advance(c);
        self.session.result
    }
}

#[test]
fn first_difference_from_the_nest() {
    let mut a = Drill::new(false);
    let mut b = Drill::new(true);
    let mut first = [None; 4];
    for t in 0..=1321 {
        let diffs = [
            a.view(Live) != b.view(Live),
            a.view(NoScout) != b.view(NoScout),
            t % 60 == 0 && a.view(NoScout) != b.view(NoScout),
            a.view(Blind) != b.view(Blind),
        ];
        for (s, diff) in first.iter_mut().zip(diffs) {
            if diff {
                s.get_or_insert(t);
            }
        }
        if let Some((_, y)) = [
            (840, 840),
            (841, 844),
            (870, 948),
            (900, 1056),
            (940, 1199),
            (941, 1200),
        ]
        .into_iter()
        .find(|&(k, _)| k == t)
        {
            for (drill, yy) in [(&a, 840), (&b, y)] {
                let v = drill.view(Live);
                assert_eq!(v.scout, (1800, 1200));
                assert_eq!(
                    v.enemy[1..].iter().flatten().copied().collect::<Vec<_>>(),
                    vec![(1800, yy); 5]
                );
                if t == 900 {
                    assert_eq!(drill.view(NoScout).enemy, [None; 7]);
                }
            }
        }
        let c = match t {
            720 => Deploy(7, 0),
            780 => Deploy(56, 2),
            1320 => Start(0),
            _ => Wait,
        };
        assert_eq!(a.step(c), None);
        assert_eq!(b.step(c), None);
    }
    assert_eq!(first, [Some(841), Some(909), Some(1020), Some(1321)]);
}

#[derive(Clone, Copy)]
struct Orders {
    leave: u32,
    south: u32,
    mask: u8,
    // None holds North. Some(leave) orders Center without first going north.
    turn: Option<u32>,
    pay: u32,
    pay_south: u32,
}
const BASE: Orders = Orders {
    leave: 720,
    south: 780,
    mask: 7,
    turn: None,
    pay: 1320,
    pay_south: 1380,
};
type ResultPair = [(i8, u32); 2];
const HOLD: ResultPair = [(1, 1740), (-1, 1860)];
const TURN: ResultPair = [(-1, 1860), (1, 1740)];

fn compare(o: Orders) -> ResultPair {
    [false, true].map(|moving| {
        let mut g = Drill::new(moving);
        for t in 0..9000 {
            let c = if o.turn == Some(t) {
                Deploy(o.mask, 1)
            } else if t == o.leave {
                Deploy(o.mask, 0)
            } else if t == o.south {
                Deploy(63 ^ o.mask, 2)
            } else if t == o.pay {
                Start(usize::from(o.turn.is_some()))
            } else if t == o.pay_south {
                Start(2)
            } else {
                Wait
            };
            match c {
                Deploy(_, i) => assert!(g.view(Blind).charted[i]),
                Start(i) => {
                    let v = g.view(Blind);
                    if v.paid[i]
                        || v.food[0] < 8
                        || v.food[1] < 6
                        || v.residents[i].count_ones() < 2
                    {
                        return (-2, t); // illegal payment, separate from a loss
                    }
                }
                _ => {}
            }
            if let Some(result) = g.step(c) {
                return (result, g.session.world.tick);
            }
        }
        unreachable!()
    })
}

#[test]
fn departure_and_redirect_windows() {
    for leave in (720..=900).step_by(60) {
        let o = Orders {
            leave,
            south: leave + 60,
            ..BASE
        };
        assert_eq!(compare(o), HOLD);
        for t in (900.max(leave + 120)..=1200).step_by(60) {
            assert_eq!(compare(Orders { turn: Some(t), ..o }), TURN);
        }
        assert_eq!(
            compare(Orders {
                turn: Some(1260),
                ..o
            }),
            [(-2, 1320); 2]
        );
    }
    // Waiting for red to move before issuing any orders still wins.
    for south in [720, 780, 960] {
        let o = Orders {
            leave: 900,
            south,
            ..BASE
        };
        assert_eq!(compare(o), HOLD);
        assert_eq!(
            compare(Orders {
                turn: Some(900),
                ..o
            }),
            TURN
        );
    }
    // At 960 workers 1 and 3 are loaded. Only worker 2 arrives by 1320.
    for first in [None, Some(960)] {
        let o = Orders {
            leave: 960,
            south: 1020,
            turn: first,
            ..BASE
        };
        assert_eq!(compare(o), [(-2, 1320); 2]);
        let pay = if first.is_some() { 1500 } else { 1560 };
        assert_eq!(
            compare(Orders { pay, ..o }),
            if first.is_some() {
                [(-1, 1860), (0, 1860)]
            } else {
                [(-1, 1860); 2]
            }
        );
    }
}

#[test]
fn payment_controls() {
    // One earlier blind order bypasses this particular dilemma.
    assert_eq!(compare(Orders { pay: 1080, ..BASE }), [(1, 1740); 2]);
    for pay in (1140..=1380).step_by(60) {
        for pay_south in [1380, 1440] {
            if pay_south <= pay {
                continue;
            }
            let win = (1, pay_south + 360);
            let lose = (-1, 1860);
            let o = Orders {
                pay,
                pay_south,
                ..BASE
            };
            assert_eq!(compare(o), [win, lose]);
            for t in (900..=1200.min(pay - 120)).step_by(60) {
                assert_eq!(compare(Orders { turn: Some(t), ..o }), [lose, win]);
            }
        }
    }
}

#[test]
fn direct_assignments() {
    for (leave, n) in (720..=1200).step_by(60).zip([12, 6, 2, 2, 0, 0, 0, 0, 0]) {
        let mut viable = vec![];
        for mask in (1u8..63).filter(|m| m.count_ones() == 3) {
            let o = Orders {
                leave,
                south: leave + 60,
                mask,
                ..BASE
            };
            if compare(o)[0].0 == 1
                && compare(Orders {
                    turn: Some(leave),
                    ..o
                })[1]
                    .0
                    == 1
            {
                viable.push(mask);
            }
        }
        assert_eq!(viable.len(), n);
        if leave == 900 {
            assert_eq!(viable, [7, 35]);
        }
    }
}
