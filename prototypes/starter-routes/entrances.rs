//! Isolated red-ant entrance experiment. See entrance_test.md.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Plan {
    Hub,
    Doors,
    Houses,
}
use Plan::*;
#[derive(Clone, Copy, Debug, PartialEq)]
enum Probe {
    Local,
    PoolReports,
    FirstReport,
    NearestReturn,
    CutLink,
}
use Probe::*;

#[derive(Clone, Copy)]
enum Job {
    Idle,
    Out(usize),
    Back(usize, u32),
    Deliver,
    GoHome,
}
use Job::*;
#[derive(Clone, Copy)]
struct Worker {
    door: usize,
    job: Job,
    ready: usize,
    favorite: Option<usize>,
}
#[derive(Debug, Default, PartialEq)]
struct Result {
    peak: usize,
    returns: [u32; 2],
    served: [u32; 2],
    transfers: u32,
    finish: Option<usize>,
}
const REQUEST: u32 = 32;
const LIMIT: usize = 120;

fn run(plan: Plan, probe: Probe, stock: [u32; 2], direction: i32, crossed: bool) -> Result {
    assert_eq!(stock.iter().sum::<u32>(), 72);
    assert!(plan != Houses || !matches!(probe, NearestReturn | PoolReports));
    let threshold = if probe == FirstReport { 1 } else { 2 };
    let doors = [-6 * direction, 6 * direction];
    let sites = if stock[1] == 0 { [0, 0] } else { doors };
    let walk = |d: usize, p: usize| 8 + (doors[d] - sites[p]).unsigned_abs() as usize;
    let crossing = (doors[0] - doors[1]).unsigned_abs() as usize;
    let house = |d: usize| if plan == Houses { d } else { 0 };
    let mut ants: [Worker; 12] = std::array::from_fn(|i| Worker {
        door: if plan == Hub { 0 } else { i % 2 },
        job: Idle,
        ready: 0,
        favorite: None,
    });
    let mut remaining = stock;
    let mut report = [[0usize; 2]; 2]; // Local return trail by doorway and patch.
    let mut empty = [[false; 2]; 2];
    let mut pantry = [0; 2];
    let mut served = [0; 2];
    let mut traffic = [0; 2];
    let mut peak = 0;
    let mut result = Result::default();

    for tick in 0..=500 {
        for a in ants.iter_mut().filter(|a| a.ready == tick) {
            let d = a.door;
            match a.job {
                Out(p) => {
                    let load = remaining[p].min(1);
                    remaining[p] -= load;
                    if plan == Doors && probe == NearestReturn && walk(1 - d, p) < walk(d, p) {
                        a.door = 1 - d
                    }
                    a.job = Back(p, load);
                    a.ready = tick + walk(a.door, p);
                }
                Back(p, load) => {
                    pantry[house(d)] += load;
                    traffic[p] += load;
                    if load > 0 {
                        report[d][p] += 1;
                        a.favorite = Some(p);
                    } else {
                        empty[d][p] = true;
                        a.favorite = None;
                    }
                    a.job = Idle;
                }
                Deliver => {
                    pantry[1 - d] += 1;
                    result.transfers += 1;
                    a.job = GoHome;
                    a.ready = tick + crossing;
                }
                GoHome => a.job = Idle,
                Idle => {}
            }
        }

        // Two simultaneous nursing jobs, one meal each per tick at most.
        for (i, n) in served.iter_mut().enumerate() {
            if *n < REQUEST && pantry[house(i)] > 0 {
                pantry[house(i)] -= 1;
                *n += 1;
            }
        }
        if served == [REQUEST; 2] {
            result.finish.get_or_insert(tick);
        }
        if tick == LIMIT {
            result.served = served;
            result.returns = traffic;
        }
        // Count food at source, on workers, in stores and already fed.
        let loads: u32 = ants
            .iter()
            .map(|a| match a.job {
                Back(_, v) => v,
                Deliver => 1,
                _ => 0,
            })
            .sum();
        assert_eq!(
            remaining.iter().sum::<u32>()
                + loads
                + pantry.iter().sum::<u32>()
                + served.iter().sum::<u32>(),
            72
        );
        if tick >= LIMIT && result.finish.is_some() {
            break;
        }

        let mut departures = 0;
        for (i, a) in ants
            .iter_mut()
            .enumerate()
            .filter(|(_, a)| matches!(a.job, Idle))
        {
            let d = a.door;
            if plan == Houses && probe != CutLink && served[d] == REQUEST && pantry[d] > 0 {
                pantry[d] -= 1;
                a.job = Deliver;
                a.ready = tick + crossing;
                continue;
            }
            let strength = |p: usize| {
                if probe == PoolReports {
                    report[0][p] + report[1][p]
                } else {
                    report[d][p]
                }
            };
            // Two advance workers know the sites. Remaining ants follow a
            // local trail only after that route has had two loaded returns.
            let route = if tick == 0 && i < 2 {
                Some(if stock[1] == 0 {
                    0
                } else if crossed {
                    1 - i
                } else {
                    i
                })
            } else {
                a.favorite.filter(|&p| !empty[d][p]).or_else(|| {
                    (0..2)
                        .filter(|&p| !empty[d][p] && strength(p) >= threshold)
                        .max_by_key(|&p| (strength(p), std::cmp::Reverse(walk(d, p))))
                })
            };
            if let Some(p) = route {
                a.job = Out(p);
                a.ready = tick + walk(d, p);
                departures += 1;
            }
        }
        if departures > peak {
            result.peak = tick;
            peak = departures;
        }
    }
    result
}

fn mirrored(plan: Plan, probe: Probe, stock: [u32; 2]) -> Result {
    let a = run(plan, probe, stock, 1, false);
    assert_eq!(a, run(plan, probe, stock, -1, false));
    println!("{stock:?} {plan:?} {probe:?} {a:?}");
    a
}
#[test]
fn one_prize() {
    let central = [72, 0];
    let one = mirrored(Hub, Local, central);
    let two = mirrored(Doors, Local, central);
    mirrored(Houses, Local, central);
    let shared = mirrored(Doors, PoolReports, central);
    assert!(one.peak < two.peak && one.returns[0] > two.returns[0]);
    assert_eq!(one, shared);
    assert_eq!(one, mirrored(Doors, FirstReport, central));
    assert!(one.finish.unwrap() < two.finish.unwrap());
}
#[test]
fn two_flanks() {
    for stock in [[48, 24], [24, 48], [36, 36]] {
        let one = mirrored(Hub, Local, stock);
        let two = mirrored(Doors, Local, stock);
        let separate = mirrored(Houses, Local, stock);
        let nearest = mirrored(Doors, NearestReturn, stock);
        let cut = mirrored(Houses, CutLink, stock);
        assert!(two.finish.unwrap() < one.finish.unwrap());
        assert!(two.returns.iter().sum::<u32>() > one.returns.iter().sum::<u32>());
        assert_eq!(nearest, two);
        if stock[0] != stock[1] {
            assert!(two.finish.unwrap() < separate.finish.unwrap());
            assert!(separate.transfers >= 8);
            assert_eq!(cut.finish, None);
        } else {
            assert_eq!(two.finish, cut.finish);
        }
    }
}

// Send each scout to the far patch to exercise the return policy.
// With aligned routes the nearest entrance is already the original one.
#[test]
fn crossed_discoveries() {
    for probe in [Local, NearestReturn] {
        let r = run(Doors, probe, [36, 36], 1, true);
        assert_eq!(r, run(Doors, probe, [36, 36], -1, true));
        println!("Crossed discoveries {probe:?} {r:?}");
    }
    assert!(
        run(Doors, NearestReturn, [36, 36], 1, true).finish.unwrap()
            < run(Doors, Local, [36, 36], 1, true).finish.unwrap()
    );
}
