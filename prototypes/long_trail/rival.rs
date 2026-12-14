// The rival has no world handle. Its scout can lose the race to find a nest.
// The seed only selects a route around the pot. All decisions use public
// terrain, remembered food, visible ants and the rival's own workforce.
type Ant = (usize, f32, f32, i32, bool);
type Point = (f32, f32);
type Order = (usize, i32, f32, f32, i32);
pub fn entrance(seed: u32) -> Point {
    // The opening yard is fixed. Fresh games hide the entrance along a different path.
    let y = if seed == 2026 || seed == 0 {
        1200.
    } else {
        [690., 910., 1200., 1490., 1640.][(seed as usize / 2) % 5]
    };
    (3145., y)
}

fn d(a: Point, b: Point) -> f32 {
    (a.0 - b.0).hypot(a.1 - b.1)
}
fn pos(a: &Ant) -> Point {
    (a.1, a.2)
}
fn go(id: usize, job: i32, p: Point) -> Order {
    (id, job, p.0, p.1, -1)
}

pub fn plan(
    t: u32,
    seed: u32,
    strength: u32,
    red: &[Ant],
    enemies: &[Point],
    patches: &[(usize, f32, f32, i32)],
    enemy_home: Option<Point>,
) -> Vec<Order> {
    let base = entrance(seed);
    let level = strength.min(2) as usize;
    let seconds = t / 30;
    let cycle = [68, 58, 50][level];
    let wave = seconds / cycle;
    let phase = seconds % cycle;
    let lane = if (seed ^ wave) & 1 == 0 { 1. } else { -1. };
    let crossing = (1800., 1200. + lane * 500.);
    let trail = (1230., 1200. + lane * 340.);
    let mut orders = Vec::with_capacity(red.len());
    let nearby = |p: Point, r: f32| enemies.iter().filter(|&&e| d(e, p) < r).count();
    let alarm = nearby(base, 535.);
    let mut workers: Vec<_> = red.iter().copied().filter(|a| a.0 != 0).collect();
    let n = workers.len();
    // Pull the column home together if outmatched. Reaching the line ends
    // the retreat even when the advance has moved out of sight.
    let mass = enemies.len() >= (10 + n / 10);
    let withdrawing = workers.iter().any(|a| a.3 == 1 && a.1 < 2450.);
    let gather_at_nest = mass || (wave > 0 && phase >= 14 && phase + 10 < cycle && withdrawing);
    if level == 2 && gather_at_nest {
        for a in workers {
            if a.4 || matches!(a.3, 3 | 7) || (a.3 == 2 && alarm < 3) {
                continue;
            }
            let wait = (3070., base.1 + ((a.0 % 5) as f32 - 2.) * 35.);
            orders.push(go(a.0, if d(pos(&a), base) > 250. { 1 } else { 5 }, wait));
        }
        return orders;
    }
    // Scout independently of the column. Check the far food routes and
    // continue looking along the west edge until an entrance is observed.
    if let Some(a) = red
        .iter()
        .find(|a| a.0 == 0 && !a.4 && !matches!(a.3, 3 | 7))
    {
        let p = match phase {
            0..=9 => crossing,
            10..=15 => trail,
            _ if enemy_home.is_none() => (345., 1200. + lane * 200.),
            _ if nearby(pos(a), 230.) > 0 => (1490., 1200. - lane * 410.),
            _ if phase + 12 >= cycle => (2010., 1200. - lane * 470.),
            _ => (990., 1200. - lane * 330.),
        };
        if d(pos(a), p) > 30. {
            orders.push(go(0, 1, p));
        }
    }
    // Retain carriers and established trails first. Leave a minimum garrison
    // even during a push. A mass incursion can draw foragers off their routes.
    let reserve = (1 + n / 6 + alarm).min(n);
    let quota = if alarm >= 3 {
        n / 4
    } else {
        (n / 2 + usize::from(level == 0)).min(8)
    };
    let sources: Vec<_> = patches.iter().filter(|p| p.3 > 0).collect();
    let quota = if sources.is_empty() {
        0
    } else {
        quota.min(n.saturating_sub(reserve))
    };
    workers.sort_by_key(|a| (!a.4 && !matches!(a.3, 3 | 7), a.3 != 2, a.3 != 0, a.0));
    let mut field = vec![];
    let mut on_food = 0;
    for a in workers {
        if a.4 || matches!(a.3, 3 | 7) {
            on_food += 1;
            continue;
        }
        if on_food < quota {
            if a.3 != 2 {
                let cost = |p: &&(usize, f32, f32, i32)| {
                    let q = (p.1, p.2);
                    let risk = nearby(q, 250.) as f32 * 240.;
                    let score =
                        d(base, q) + 0.45 * d(pos(&a), q) + risk + if p.3 < 3 { 200. } else { 0. };
                    (score as u32, p.0)
                };
                let mut ranked = sources.clone();
                ranked.sort_by_key(cost);
                // Prefer short round trips, split a minority off when the
                // second route is competitive. Unknown food stays unknown.
                let second = ranked.len() > 1
                    && cost(&ranked[1]).0 < cost(&ranked[0]).0 + 425
                    && a.0 % 3 == 0;
                let p = ranked[usize::from(second)];
                orders.push((a.0, 2, p.1, p.2, p.0 as i32));
            }
            on_food += 1;
        } else {
            field.push(a);
        }
    }
    // Sorting by ID normally keeps the same guards at the entrance. In an
    // emergency, use the closest available ants instead of distant raiders.
    field.sort_by_key(|a| {
        (
            if alarm > 0 {
                d(pos(a), base) as u32 / 100
            } else {
                0
            },
            a.0,
        )
    });
    let guards = reserve.min(field.len());
    let size = field.len() - guards;
    let opening = wave == 0;
    let rally = phase < 14;
    let fallback = phase + 10 >= cycle;
    let sortie = if opening {
        [2, 3, 4][level]
    } else {
        [4, 7, 10][level] + wave.min(5) as usize
    };
    let push = sortie.min(size);
    let retreat = nearby(crossing, 280.) > push + 1 && rally;
    for (rank, a) in field.into_iter().enumerate() {
        let (job, p) = if rank < guards {
            let anchor = match rank % 3 {
                0 => (3020., base.1),
                1 => (2940., base.1 + 270.),
                _ => (2910., base.1 - 190.),
            };
            let contact = enemies
                .iter()
                .copied()
                .filter(|&e| d(e, base) < 535.)
                .min_by_key(|&e| d(e, base) as u32);
            (5, contact.unwrap_or(anchor))
        } else if rank >= guards + push || fallback || retreat {
            let p = (2300., 1200. - lane * 330.);
            (if d(pos(&a), p) > 200. { 1 } else { 5 }, p)
        } else if rally {
            (5, crossing)
        } else if opening {
            // Challenge the trail first. No entrance assault in the opener.
            let goal = if phase < 32 {
                trail
            } else {
                (930., 1200. + lane * 225.)
            };
            (6, goal)
        } else if let Some(home) = enemy_home {
            (6, home)
        } else {
            // A worker patrol can find the entrance after losing the scout.
            (6, (590., 1200. + lane * 120.))
        };
        orders.push(go(a.0, job, p));
    }
    orders
}

#[cfg(test)]
mod tests {
    use super::*;
    fn team() -> Vec<Ant> {
        (0..9).map(|i| (i, 3145., 1200., 0, false)).collect()
    }
    #[test]
    fn initial_roles() {
        let orders = plan(0, 12, 1, &team(), &[], &[(3, 2890., 1090., 10)], None);
        assert_eq!(orders.len(), 9);
        assert_eq!(orders.iter().filter(|o| o.1 == 2 && o.4 == 3).count(), 4);
        assert!(orders.iter().any(|o| o.1 == 5 && o.2 > 2800.));
        assert!(orders.iter().all(|o| o.1 != 6));
    }
    #[test]
    fn guard_home_even_when_the_column_leaves() {
        let entrance = Some((470., 1150.));
        let intruders = [(3000., 1230.), (3030., 1220.), (3050., 1190.)];
        let orders = plan(80 * 30, 0, 2, &team(), &intruders, &[], entrance);
        assert!(orders.iter().filter(|o| o.1 == 5 && o.2 > 2900.).count() >= 5);
        let survivor = plan(80 * 30, 0, 2, &team()[1..2], &[], &[], entrance);
        assert_eq!(survivor[0].1, 5);
        assert!(survivor[0].2 > 2900.);
        let before = plan(59 * 30, 0, 2, &team(), &[], &[], entrance);
        assert!(
            !before
                .iter()
                .any(|o| o.1 == 6 && (o.2, o.3) == entrance.unwrap())
        );
    }
    #[test]
    fn no_interruption_or_hidden_target() {
        let mut ants = team();
        ants[2].4 = true;
        ants[3].3 = 2;
        ants[4].3 = 3;
        let known = (440., 1240.);
        for home in [None, Some(known)] {
            let orders = plan(30 * 80, 12, 1, &ants, &[], &[(5, 2250., 1580., 12)], home);
            assert!(orders.iter().all(|o| ![2, 3, 4].contains(&o.0)));
            assert_eq!(
                orders.iter().any(|o| o.1 == 6 && (o.2, o.3) == known),
                home.is_some()
            );
        }
    }
}
