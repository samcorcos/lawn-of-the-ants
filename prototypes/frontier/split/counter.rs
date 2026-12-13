// Follow-up chosen after seeing the tuning results. The fifth order depends
// on our own first completed clock, never on enemy position or opponent type.
include!("study.rs");

#[test]
fn one_blind_strategy_in_both_apparent_exceptions() {
    for (seat, mirror) in [(0, false), (1, true)] {
        let pair = opening(27, 360, seat, mirror, true);
        for (i, mut a) in pair.into_iter().enumerate() {
            assert_eq!(a.reports[0].choose(false), i);
            let mut regrouped = false;
            loop {
                let mut cmds = [Cmd::Wait; 2];
                if a.w.tick % 60 == 0 {
                    let v = a.w.view(seat, Mask::Blind);
                    cmds[seat] = match v.tick {
                        720 => Cmd::Deploy(15, C),
                        780 => Cmd::Deploy(49, N),
                        1200 => Cmd::Start(C),
                        1260 => Cmd::Start(N),
                        _ if !regrouped && v.ticks.contains(&360) => {
                            regrouped = true;
                            let done = v.ticks.iter().position(|&x| x == 360).unwrap();
                            Cmd::Deploy(v.residents[done], 1 - done)
                        }
                        _ => Cmd::Wait,
                    };
                    match cmds[seat] {
                        Cmd::Deploy(mask, j) => assert!(mask > 0 && v.charted[j]),
                        Cmd::Start(j) => assert!(
                            v.residents[j].count_ones() >= 2
                                && !v.paid[j]
                                && v.food[0] >= 8
                                && v.food[1] >= 6
                        ),
                        _ => {}
                    }
                    cmds[1 - seat] = a.r.decide(&a.w.view(1 - seat, Mask::Blind));
                }
                if let Some(r) = a.w.step(cmds) {
                    println!(
                        "seat={seat} mirror={mirror} rival={} t={} clocks={:?}",
                        i + 6,
                        a.w.tick,
                        a.w.nursery.ticks
                    );
                    assert_eq!(r, 1 - 2 * seat as i8);
                    assert!(regrouped);
                    assert_eq!(a.w.nursery.points(seat), 2);
                    break;
                }
            }
        }
    }
}
