//! Experimental only. See adapt_reserve.md. Every order uses one seat's view.
//! Same three founding controls as adapt.rs, same detour as mix_study.rs.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
use engine::{Cmd, WAIT, World};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Policy {
    V1,
    Mixed,
    Pantry,
    Cargo,
    Rich,
    Early,
    Home,
    Flank,
}
use Policy::*;

fn distance(a: (i32, i32), b: (i32, i32)) -> i32 {
    ((a.0 - b.0).pow(2) + (a.1 - b.1).pow(2)).isqrt()
}

// Price the opportunity only at sites already charted. Discount reports that
// haven't been confirmed for 45 seconds, and account for the workers already
// on those routes and opposing harvesters in sight.
fn available(s: &[f32], site: usize) -> [i32; 2] {
    let start = 576 + 8 * site;
    if s[start] == 0. {
        return [0, 0];
    }
    let pot = (s[start + 1] as i32, s[start + 2] as i32);
    let home = (s[27] as i32, s[28] as i32);
    let mut stock = [0; 2];
    for p in s[40..296].as_chunks::<16>().0 {
        if p[4] == 0. {
            continue;
        }
        let point = (p[0] as i32, p[1] as i32);
        if distance(point, pot) * 2 > distance(point, home) {
            continue;
        }
        let free = (p[2] as i32 - (p[6] + p[13]) as i32 * p[7] as i32).max(0);
        let freshness = 45 - ((s[0] - p[9]) as i32).clamp(0, 45);
        stock[usize::from(p[10] >= 2.)] += free * freshness / 45;
    }
    stock
}

// Read packed own-worker slots only. Check the journey, source and load.
// Cargo can inform the plan. The engine still requires cash in the pantry.
fn carried_protein(s: &[f32]) -> i32 {
    let mut incoming = 0;
    for ant in s[296..424].as_chunks::<8>().0 {
        if ant[6] == 0. || ant[5] != 2. || ant[3] <= 0. || !(0.0..16.).contains(&ant[4]) {
            continue;
        }
        let b = 40 + 16 * ant[4] as usize;
        if s[b + 4] != 0. && s[b + 10] >= 2. {
            incoming += ant[3] as i32;
        }
    }
    incoming
}

// Protect the expedition cost plus at least one additional brood while
// growing. Once nursery costs are paid, protect the finishing reserve.
fn coverage(s: &[f32]) -> i32 {
    let unpaid = (s[8] as i32 - s[7] as i32 - i32::from(s[12] != 0.)).max(0);
    s[561] as i32
        + if unpaid > 0 {
            s[16] as i32
        } else {
            s[6] as i32
        }
}

/// A pure filter for already legal sites. Keep the original planner's
/// travel costs, contact checks and alternative-site selection.
pub fn consider(s: &[f32], site: usize, policy: Policy) -> bool {
    if site >= 2 || s[552] == 0. || s[576 + 8 * site] == 0. || s[582 + 8 * site] == 0. {
        return false;
    }
    let [sugar, protein] = available(s, site);
    let cost = s[560] as i32;
    if sugar < 2 * cost {
        return false;
    }
    if protein >= 2 * s[561] as i32 {
        return true;
    }
    let bank = s[4] as i32;
    match policy {
        Pantry => bank >= coverage(s),
        Cargo => bank + carried_protein(s) >= coverage(s),
        Rich => sugar >= 4 * cost && bank + carried_protein(s) >= coverage(s),
        _ => false,
    }
}
// Intercept only scout exploration orders. Keep the player's view,
// worker allocator, brood decisions and expedition scoring unchanged.
// Test six blind waypoints in local coordinates, skipping charted cells.
fn route(s: &[f32], cmd: Cmd) -> Cmd {
    let (x, y, act) = cmd;
    if x < 0
        || act != 0
        || s[40..296]
            .as_chunks::<16>()
            .0
            .iter()
            .any(|p| p[4] != 0. && (p[0] as i32, p[1] as i32) == (x, y))
    {
        return cmd;
    }
    let left = s[27] < 1800.;
    for (x, y) in [
        (250, 300),
        (1250, 300),
        (1800, 900),
        (1800, 1650),
        (1250, 2100),
        (250, 2100),
    ] {
        let local = (y * 2 / 75) * 96 + x * 2 / 75;
        let cell = if left { local } else { 6143 - local };
        if s[704 + cell as usize] == 0. {
            return if left {
                (x, y, 0)
            } else {
                (3600 - x, 2400 - y, 0)
            };
        }
    }
    cmd
}

fn order(s: &mut [f32], tick: u32, policy: Policy) -> Cmd {
    if policy == Flank {
        return route(s, rival::decide(s, tick));
    }
    if policy == V1 || s[553] != 0. {
        return rival::decide(s, tick);
    }
    if policy == Early && s[559] == 0. {
        let dir = if s[27] < 1800. { 1 } else { -1 };
        let best = (0..2).filter(|&i| s[582 + 8 * i] != 0.).max_by_key(|&i| {
            let [sugar, protein] = available(s, i);
            // Break ties by the local direction of the surveyed planter.
            (sugar + protein, (s[578 + 8 * i] as i32 - 1200) * dir)
        });
        if let Some(i) = best {
            return (-1, -1, 34 + i as u32);
        }
    }
    // Supply the original planner only the candidate sites it may choose
    // under this policy. All non-founding decisions remain the same.
    for i in 0..2 {
        let index = 582 + 8 * i;
        if s[index] != 0. && (matches!(policy, Home | Early) || !consider(s, i, policy)) {
            s[index] = 0.;
        }
    }
    rival::decide(s, tick)
}

fn play(
    seed: u32,
    variant: u32,
    seat: usize,
    period: u32,
    policy: Policy,
    opponent: Policy,
) -> String {
    let mut world = World::variant(seed, variant);
    let mut tick = 0;
    let mut dispatch = [0i32; 7];
    let mut theirs_at = 0;
    loop {
        let mut a = world.view(seat);
        let mut b = world.view(1 - seat);
        if a[2] != 0. {
            let [at, sugar, protein, bank, cargo, cover, waiver] = dispatch;
            return format!(
                "{seed},{variant},{seat},{period},{policy:?},{opponent:?},{},{:.2},{at},{sugar},{protein},{bank},{cargo},{cover},{waiver},{theirs_at},{},{},{},{},{},{}",
                a[2], a[0], a[557], b[557], a[558], b[558], a[559], b[559]
            );
        }
        assert!(tick <= 30 * a[1] as u32);
        let ours = order(&mut a, tick, policy);
        if matches!(ours.2, 34 | 35) {
            let site = (ours.2 - 34) as usize;
            let [sugar, protein] = available(&a, site);
            dispatch = [
                tick as i32,
                sugar,
                protein,
                a[4] as i32,
                carried_protein(&a),
                coverage(&a),
                i32::from(!consider(&a, site, Mixed)),
            ];
        }
        let theirs = order(&mut b, tick, opponent);
        if matches!(theirs.2, 34 | 35) {
            theirs_at = tick
        }
        if seat == 0 {
            world.step_pair(ours, theirs)
        } else {
            world.step_pair(theirs, ours)
        }
        for _ in 1..period {
            world.step_pair(WAIT, WAIT)
        }
        tick += period;
    }
}

fn main() {
    let (start, count, arms, periods): (u32, u32, &[Policy], &[u32]) =
        match std::env::args().nth(1).as_deref() {
            Some("cases") => (0, 0, &[V1, Mixed, Cargo], &[15, 60]),
            Some("tune") => (2304, 12, &[Mixed, Pantry, Cargo, Rich], &[15]),
            Some("pantry") => (2400, 32, &[V1, Mixed, Pantry], &[15, 60]),
            Some("cargo") => (2400, 32, &[V1, Mixed, Cargo], &[15, 60]),
            Some("rich") => (2400, 32, &[V1, Mixed, Rich], &[15, 60]),
            _ => panic!("choose tune, pantry, cargo, rich or cases"),
        };
    println!(
        "seed,variant,seat,period,policy,opponent,result,seconds,launch,sugar,protein,bank,cargo,cover,waiver,their_launch,arrival,their_arrival,food,their_food,lost,their_lost"
    );
    // Revisit historical failure cases separately, outside candidate selection.
    if count == 0 {
        for seed in [1025, 1035, 1046, 1048] {
            for variant in 0..4 {
                for seat in 0..2 {
                    for &period in periods {
                        for opponent in [Early, Home] {
                            for &policy in arms {
                                println!("{}", play(seed, variant, seat, period, policy, opponent));
                            }
                        }
                    }
                }
            }
        }
        return;
    }
    std::thread::scope(|scope| {
        let handles: Vec<_> = (0..4)
            .map(|variant| {
                scope.spawn(move || {
                    let mut lines = Vec::new();
                    for seed in start..start + count {
                        for seat in 0..2 {
                            for &period in periods {
                                for opponent in [V1, Mixed, Early, Home, Flank] {
                                    for &policy in arms {
                                        lines.push(play(
                                            seed, variant, seat, period, policy, opponent,
                                        ));
                                    }
                                }
                            }
                        }
                    }
                    lines.join("\n")
                })
            })
            .collect();
        for h in handles {
            println!("{}", h.join().unwrap())
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> Vec<f32> {
        let mut s = vec![0.; 6848];
        s[3] = 30.;
        s[4] = 4.;
        s[5] = 70.;
        s[6] = 12.;
        s[8] = 3.;
        s[16] = 6.;
        s[27] = 600.;
        s[28] = 1200.;
        s[552] = 1.;
        s[560..564].copy_from_slice(&[10., 4., 6., 3.]);
        s[576..583].copy_from_slice(&[1., 1800., 840., 0., 1., 0., 1.]);
        s[40..45].copy_from_slice(&[1800., 660., 36., 36., 1.]);
        s[47] = 4.;
        s[50] = 1.;
        s[56..61].copy_from_slice(&[800., 1500., 4., 10., 1.]);
        s[63] = 2.;
        s[66] = 2.;
        for index in [296, 304, 312] {
            s[index + 3..index + 7].copy_from_slice(&[2., 1., 2., 1.]);
        }
        s
    }

    #[test]
    fn only_verified_returning_protein_qualifies() {
        let s = fixture();
        assert_eq!(carried_protein(&s), 6);
        assert_eq!(available(&s, 0), [36, 0]);
        assert!(consider(&s, 0, Cargo));
        assert!(!consider(&s, 0, Mixed));
        assert!(!consider(&s, 0, Pantry));
        assert!(!consider(&s, 0, Rich));
        for (k, value) in [
            (299, 0.),
            (300, -1.),
            (300, 16.),
            (301, 1.),
            (302, 0.),
            (60, 0.),
            (66, 1.),
        ] {
            let mut changed = s.clone();
            changed[k] = value;
            assert!(!consider(&changed, 0, Cargo), "field {k}");
        }
    }

    #[test]
    fn no_credit_for_opposing_ants_or_unseen_sites() {
        let mut s = fixture();
        s[302] = 0.;
        let original = carried_protein(&s);
        s[427..431].copy_from_slice(&[4., 1., 2., 1.]);
        assert_eq!(carried_protein(&s), original);
        assert!(!consider(&s, 0, Cargo));
        s[302] = 1.;
        s[576] = 0.;
        assert!(!consider(&s, 0, Cargo));
    }

    #[test]
    fn carrying_cannot_bypass_actual_order_eligibility_and_final_reserve() {
        let mut s = fixture();
        s[582] = 0.;
        assert!(!consider(&s, 0, Cargo));
        s[582] = 1.;
        s[7] = 2.;
        s[12] = 1.;
        assert_eq!(coverage(&s), 16);
        assert!(!consider(&s, 0, Cargo));
        s[4] = 10.;
        assert!(consider(&s, 0, Cargo));
        s[42] = 19.;
        assert!(!consider(&s, 0, Cargo));
        s[42] = 20.;
        assert!(consider(&s, 0, Cargo));
    }
}
