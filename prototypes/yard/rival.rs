//! One half-second decision, one command, filtered observations only.
//! Never rely on the arrangement of the food slots, even to break ties.
#[path = "planter_ai.rs"]
mod planter_ai;
type Command = (i32, i32, u32);
const WAIT: Command = (-1, -1, 0);
type Point = (i32, i32);
fn distance(a: Point, b: Point) -> i32 {
    ((a.0 - b.0).pow(2) + (a.1 - b.1).pow(2)).isqrt()
}

// Sweep outward in the colony's local frame. Reward unexplored ground and
// bias toward shared territory, without assuming any patch is actually there.
fn explore(s: &[f32], home: Point, dir: i32) -> Command {
    let scout = (s[296] as i32, s[297] as i32);
    let mut best = i32::MIN;
    let mut target = WAIT;
    for y in (3..62).step_by(5) {
        for x in (3..94).step_by(5) {
            let cell = if dir == 1 {
                y * 96 + x
            } else {
                6143 - (y * 96 + x)
            };
            if s[704 + cell] != 0. {
                continue;
            }
            let px = (x as i32 * 75 + 37) / 2;
            let py = (y as i32 * 75 + 37) / 2;
            let pos = if dir == 1 {
                (px, py)
            } else {
                (3600 - px, 2400 - py)
            };
            let mut gain = 0;
            for dy in -2..=2 {
                for dx in -2..=2 {
                    let n = cell as i32 + dy * 96 * 4 + dx * 4;
                    if (0..6144).contains(&n)
                        && (0..96).contains(&((cell % 96) as i32 + dx * 4))
                        && s[704 + n as usize] == 0.
                    {
                        gain += 1
                    }
                }
            }
            let score =
                gain * 65 - distance(pos, scout) - distance(pos, home) + (pos.0 - home.0) * dir / 3;
            if score > best {
                best = score;
                target = (pos.0, pos.1, 0);
            }
        }
    }
    target
}

pub fn decide(s: &[f32], tick: u32) -> Command {
    if s[2] != 0. || !tick.is_multiple_of(15) {
        return WAIT;
    }
    let home = (s[27] as i32, s[28] as i32);
    let dir = if home.0 < 1800 { 1 } else { -1 };
    let planter = s[552] != 0.;
    let sites = s[40..296].as_chunks::<16>().0;
    let costs = (planter && s[553] == 3.).then(|| planter_ai::costs(s, home, sites));
    let mut supply = [s[3] as i32, s[4] as i32];
    for a in s[296..424].as_chunks::<8>().0 {
        if a[3] > 0. && a[4] >= 0. {
            let p = &sites[a[4] as usize];
            if p[4] != 0. {
                supply[usize::from(p[10] >= 2.)] += a[3] as i32;
            }
        }
    }
    let broods = (s[8] as i32 - s[7] as i32 - i32::from(s[12] != 0.)).max(0);
    let reserve = (s[23] as i32 / 6).max(3);
    let critical = supply[0] < reserve;
    let mut need = [
        s[5] as i32 + broods * s[15] as i32 + reserve - supply[0],
        s[6] as i32 + broods * s[16] as i32 - supply[1],
    ];
    if planter && let Some(command) = planter_ai::founding(s, home, dir, need) {
        return command;
    }
    if broods > 0 && s[17] != 0. && supply[0] >= s[15] as i32 + reserve {
        return (-1, -1, 33);
    }
    let mut desired = [0; 16];
    let mut assigned = [0; 16];
    let mut keys = [(0, 0); 16];
    for (i, p) in sites.iter().enumerate().filter(|(_, p)| p[4] != 0.) {
        assigned[i] = p[5] as i32;
        keys[i] = ((p[0] as i32 - home.0) * dir, (p[1] as i32 - home.1) * dir);
    }
    let workers = assigned.iter().sum::<i32>() + s[24] as i32;
    let mut priority = None;
    for n in 0..workers {
        let mut pick = None;
        for (i, p) in sites.iter().enumerate() {
            if p[4] == 0. || p[2] <= 0. {
                continue;
            }
            let food = usize::from(p[10] >= 2.);
            let load = (p[7] as i32).max(1);
            let stock = p[2] as i32 - desired[i] * load;
            if stock <= 0 || (food == 1 && need[1] <= 0) {
                continue;
            }
            let d = costs
                .as_ref()
                .map_or_else(|| distance(keys[i], (0, 0)), |c| c[i]);
            let urgency = match food {
                0 if critical => 9,
                0 if need[0] <= 0 => 1,
                1 if supply[1] < s[16] as i32 && broods > 0 => 5,
                1 if need[1] * 2 > need[0] => 4,
                _ => 3,
            };
            // Approximate round-trip cost in units of distance, including
            // queue delay, observed competition and stale reports.
            let age = if p[11] != 0. { 0 } else { (s[0] - p[9]) as i32 };
            let cost = d + 45 * desired[i] + 45 * p[13] as i32 + age.clamp(0, 60) * 3;
            let merit = urgency * load.min(stock) * 10000 / cost.max(1);
            let key = (merit, keys[i]);
            if pick.is_none_or(|(old, _, _)| key > old) {
                pick = Some((key, i, food));
            }
        }
        let Some((_, i, food)) = pick else { break };
        if n == 0 {
            priority = Some(i)
        }
        desired[i] += 1;
        need[food] -= sites[i][7] as i32;
    }

    if s[301] == 0. {
        if let Some(i) = priority {
            let p = &sites[i];
            let close_out = need[0] <= 0 && need[1] <= 0 && broods == 0;
            if (critical && p[10] < 2.) || close_out {
                return (p[0] as i32, p[1] as i32, 0);
            }
        }
        if planter && let Some(target) = planter_ai::frontier(s, home, dir) {
            return target;
        }
        let target = explore(s, home, dir);
        if target != WAIT {
            return target;
        }
    }
    let add = (0..16)
        .max_by_key(|&i| (desired[i] - assigned[i], keys[i]))
        .unwrap();
    let cut = (0..16)
        .max_by_key(|&i| (assigned[i] - desired[i], keys[i]))
        .unwrap();
    if s[24] > 0. && desired[add] > assigned[add] {
        return (-1, -1, 1 + add as u32);
    }
    if assigned[cut] > desired[cut] {
        return (-1, -1, 17 + cut as u32);
    }
    WAIT
}

#[cfg(test)]
mod tests {
    use super::*;
    fn view() -> Vec<f32> {
        let mut s = vec![0.; 6848];
        s[3] = 24.;
        s[5] = 40.;
        s[6] = 8.;
        s[8] = 3.;
        s[15] = 8.;
        s[16] = 6.;
        s[24] = 6.;
        s[27] = 600.;
        s[28] = 1200.;
        s[296] = 600.;
        s[297] = 1200.;
        s
    }
    fn patch(s: &mut [f32], id: usize, x: i32) {
        let r = 40 + 16 * id;
        s[r] = x as f32;
        s[r + 1] = 1200.;
        s[r + 2] = 20.;
        s[r + 4] = 1.;
        s[r + 7] = 2.;
    }
    #[test]
    fn exploration_rotates_with_the_view() {
        let mut s = view();
        let (x, y, a) = decide(&s, 0);
        assert!(x > 0 && y > 0 && a == 0);
        s[27] = 3000.;
        s[296] = 3000.;
        assert_eq!(decide(&s, 0), (3600 - x, 2400 - y, 0));
        s[704..].fill(1.);
        assert_eq!(decide(&s, 0), WAIT);
    }
    #[test]
    fn tied_patches_use_geography_not_slot_or_seed() {
        let mut s = view();
        s[301] = 1.;
        s[24] = 1.;
        patch(&mut s, 15, 900);
        patch(&mut s, 0, 300);
        assert_eq!(decide(&s, 15), (-1, -1, 16));
        s[22] = 523.;
        patch(&mut s, 0, 900);
        patch(&mut s, 15, 300);
        assert_eq!(decide(&s, 15), (-1, -1, 1));
        s[44] = 0.;
        assert_eq!(decide(&s, 15), (-1, -1, 16));
        s[282] = 0.;
        assert_eq!(decide(&s, 15), WAIT);
    }
    #[test]
    fn does_not_spend_last_sugar_on_brood() {
        let mut s = view();
        s[4] = 6.;
        s[17] = 1.;
        assert_eq!(decide(&s, 15), (-1, -1, 33));
        s[3] = 8.;
        assert_ne!(decide(&s, 15).2, 33);
    }
}
