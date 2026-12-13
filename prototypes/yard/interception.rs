// Append to the unmodified controls in adapt_reserve.rs before its play function.
// See interception.md. Nothing here is linked into the game.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Arm {
    Original,
    MixedOnly,
    Incoming,
    Thirty,
    Arrival,
}
use Arm::*;

// Extrapolate the previous report's age to the earliest plausible arrival.
// No observation made after this decision can influence the projection.
fn on_arrival(v: &[f32], site: usize) -> i32 {
    let b = 576 + site * 8;
    if v[b] == 0. {
        return 0;
    }
    let d = distance(
        (v[27] as i32, v[28] as i32),
        (v[b + 1] as i32, v[b + 2] as i32),
    );
    let march = (d + 81) / 82;
    let mut aged = v.to_owned();
    aged[0] += march as f32;
    available(&aged, site)[0]
}

fn decide(v: &mut [f32], tick: u32, arm: Arm) -> Cmd {
    match arm {
        Original => return order(v, tick, V1),
        MixedOnly => return order(v, tick, Mixed),
        Incoming => return order(v, tick, Cargo),
        Thirty | Arrival => {}
    }
    for i in 0..2 {
        if consider(v, i, Cargo) && !consider(v, i, Mixed) {
            let enough = match arm {
                Thirty => available(v, i)[0] >= 3 * v[560] as i32,
                Arrival => on_arrival(v, i) >= 2 * v[560] as i32,
                _ => unreachable!(),
            };
            if !enough {
                v[582 + i * 8] = 0.;
            }
        }
    }
    order(v, tick, Cargo)
}

fn play(seed: u32, variant: u32, seat: usize, arm: Arm, opponent: Policy) -> String {
    let mut world = World::variant(seed, variant);
    let mut dispatch = [0; 3];
    let mut first = [0; 6];
    for tick in (0..=9000).step_by(60) {
        let v = world.view(seat);
        let mut b = world.view(1 - seat);
        if v[2] != 0. {
            let [at, sugar, projected] = dispatch;
            let [fork, offered, after, protein, stored, incoming] = first;
            return format!(
                "{seed},{variant},{seat},{opponent:?},{arm:?},{},{},{at},{sugar},{projected},{},{},{},{fork},{offered},{after},{protein},{stored},{incoming}",
                v[2], v[30], v[557], v[558], v[559]
            );
        }
        let rival_cmd = order(&mut b, tick, opponent);
        let cmd = decide(&mut v.clone(), tick, arm);
        if matches!(arm, Thirty | Arrival) && first[0] == 0 {
            let old = order(&mut v.clone(), tick, Cargo);
            if old != cmd {
                assert!(matches!(old.2, 34 | 35));
                let i = (old.2 - 34) as usize;
                let [sugar, protein] = available(&v, i);
                assert!(consider(&v, i, Cargo) && !consider(&v, i, Mixed));
                first = [
                    tick as i32,
                    sugar,
                    on_arrival(&v, i),
                    protein,
                    v[4] as i32,
                    carried_protein(&v),
                ];
            }
        }
        if matches!(cmd.2, 34 | 35) {
            let i = (cmd.2 - 34) as usize;
            assert!(v[582 + 8 * i] != 0.);
            dispatch = [tick as i32, available(&v, i)[0], on_arrival(&v, i)];
        }
        let (a, b) = if seat == 0 {
            (cmd, rival_cmd)
        } else {
            (rival_cmd, cmd)
        };
        world.step_pair(a, b);
        for _ in 1..60 {
            world.step_pair(WAIT, WAIT);
        }
    }
    unreachable!()
}

fn main() {
    let seeds = match std::env::args().nth(1).as_deref() {
        Some("cases") => vec![1048, 2407, 2414, 2417],
        Some("held") => (5760..5824).collect(),
        _ => panic!("choose cases or held"),
    };
    println!(
        "seed,map,seat,opponent,arm,result,end_tick,dispatch,sugar,projected,founded,delivered,lost,fork,offered,after,protein,stored,incoming"
    );
    std::thread::scope(|scope| {
        let handles: Vec<_> = (0..4)
            .map(|variant| {
                let seeds = &seeds;
                scope.spawn(move || {
                    let mut rows = Vec::new();
                    for &seed in seeds {
                        for seat in 0..2 {
                            for opponent in [V1, Mixed, Early, Home, Flank] {
                                for arm in [Original, MixedOnly, Incoming, Thirty, Arrival] {
                                    rows.push(play(seed, variant, seat, arm, opponent));
                                }
                            }
                        }
                    }
                    rows.join("\n")
                })
            })
            .collect();
        for h in handles {
            println!("{}", h.join().unwrap());
        }
    });
}

#[cfg(test)]
mod checks {
    use super::*;
    fn fixture() -> Vec<f32> {
        let mut v = vec![0.; 6848];
        v[0] = 30.;
        v[1] = 300.;
        v[3] = 24.;
        v[4] = 10.;
        v[5] = 70.;
        v[6] = 12.;
        v[8] = 3.;
        v[9] = 7.;
        v[15] = 8.;
        v[16] = 6.;
        v[17] = 1.;
        v[24] = 6.;
        v[27] = 600.;
        v[28] = 1200.;
        v[552] = 1.;
        v[560..564].copy_from_slice(&[10., 4., 6., 3.]);
        v[576..583].copy_from_slice(&[1., 1800., 840., 0., 1., 30., 1.]);
        v[40..52].copy_from_slice(&[1800., 980., 36., 36., 1., 0., 0., 4., 0., 30., 1., 1.]);
        v
    }

    #[test]
    fn only_discount_the_incoming_exception() {
        let mut v = fixture();
        assert_eq!(on_arrival(&v, 0), 23);
        assert_eq!(decide(&mut v.clone(), 900, Arrival).2, 34);
        v[49] = 24.;
        v[51] = 0.;
        assert_eq!(available(&v, 0), [31, 0]);
        assert_eq!(on_arrival(&v, 0), 18);
        assert_eq!(decide(&mut v.clone(), 900, Thirty).2, 34);
        assert_eq!(decide(&mut v.clone(), 900, Arrival).2, 33);
        v[56..68].copy_from_slice(&[1800., 600., 8., 8., 1., 0., 0., 2., 0., 30., 2., 1.]);
        assert_eq!(decide(&mut v, 900, Arrival).2, 34);
    }

    #[test]
    fn unreported_stock_and_enemy_route_are_not_evidence() {
        let mut v = fixture();
        v[44] = 0.;
        assert_eq!(on_arrival(&v, 0), 0);
        let before = decide(&mut v.clone(), 900, Arrival);
        v[42] = 300.;
        v[428] = 9.;
        v[22] = 44.;
        assert_eq!(on_arrival(&v, 0), 0);
        assert_eq!(decide(&mut v, 900, Arrival), before);
        let mut v = fixture();
        v[582] = 0.;
        assert_eq!(decide(&mut v, 900, Arrival).2, 33);
    }

    #[test]
    fn identical_projection_can_block_a_win_or_avoid_a_loss() {
        for seat in 0..2 {
            for (seed, tick, launch, stay) in [(5763, "2280", "1", "4"), (5786, "2460", "4", "1")] {
                let baseline = play(seed, 2, seat, Incoming, V1);
                let tested = play(seed, 2, seat, Arrival, V1);
                let a: Vec<_> = baseline.split(',').collect();
                let b: Vec<_> = tested.split(',').collect();
                assert_eq!([a[5], a[7], a[11]], [launch, tick, "36"]);
                assert_eq!([b[5], b[7], b[13], b[15]], [stay, "0", tick, "12"]);
            }
        }
    }

    #[test]
    fn no_late_caravan_on_the_historical_flank_trap() {
        for seat in 0..2 {
            let baseline = play(2417, 3, seat, Incoming, Flank);
            let tested = play(2417, 3, seat, Arrival, Flank);
            let a: Vec<_> = baseline.split(',').collect();
            let b: Vec<_> = tested.split(',').collect();
            assert_eq!([a[5], a[7], a[12]], ["4", "2340", "1"]);
            assert_eq!(
                [b[5], b[7], b[13], b[14], b[15]],
                ["1", "0", "2340", "24", "14"]
            );
        }
    }
}
