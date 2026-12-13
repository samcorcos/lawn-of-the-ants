// Native black-box balance sweep. Compile with rustc --edition 2024 -O balance.rs -o ../balance/run.
// ./run                             Compact paired sweep across 22 timing and priority cases.
// ./run csv [seed_count] [first_seed] [policy|all] [both|left|right] > results.csv
// ./run trace [policy] [level] [trait] [seed] [left|right] => action-by-action audit.
// No access to RNG, rival internals, hidden state or future resource availability.
// Inputs are simultaneous. Scripts may issue one command every half second.
// The shipping rival chooses its own cadence inside decide_for().
#[allow(dead_code)]
mod engine;
#[cfg(test)]
mod layout_study;
mod rival;
use engine::World;
type Input = (i32, i32, u32);
const REST: Input = (-1, -1, 0);
const STRIDE: usize = 360;
const PERIOD: u32 = 15;
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Plan {
    Idle,
    Auto,
    Near,
    Sweet,
    Split,
    Rush,
    Save,
    Grow,
    Delay,
    Hoard,
    Steal,
    Scout,
    Pack,
    Lean,
    Local,
    Forecast,
    Steady,
    Mirror,
}
use Plan::*;
const POLICIES: [Plan; 18] = [
    Idle, Auto, Near, Sweet, Split, Rush, Save, Grow, Delay, Hoard, Steal, Scout, Pack, Lean,
    Local, Forecast, Steady, Mirror,
];
fn parse(name: &str) -> Plan {
    *POLICIES
        .iter()
        .find(|p| format!("{p:?}").eq_ignore_ascii_case(name))
        .expect("unknown policy")
}
fn act(s: &[f32], tick: u32, plan: Plan, right: bool) -> Input {
    if plan == Idle {
        return REST;
    }
    if plan == Mirror {
        return rival::decide_for(s, tick, right);
    }
    // Visible clover capacity persists all game. Steady makes the same
    // decisions as Forecast, but at most once per second.
    if matches!(plan, Forecast | Steady) {
        if plan == Steady && !tick.is_multiple_of(30) {
            return REST;
        }
        let selected = match s[20] as i32 {
            1 if s[43] > 30. => Near,
            1 => Sweet,
            2 if s[21] == 1. => Pack,
            2 => Local,
            _ if s[21] == 2. => Lean,
            _ => Split,
        };
        return act(s, tick, selected, right);
    }
    let (near, far) = if right { (3, 2) } else { (2, 3) };
    let order = match plan {
        Near | Auto => [0, near, 1, far],
        Steal => [far, 1, near, 0],
        Hoard => [near, far, 1, 0],
        Split => [near, 1, 0, far],
        _ => [1, near, 0, far],
    };
    let site = |r: usize, j: usize| s[40 + r * 16 + j] as i32;
    let stock = |r| site(r, 2);
    let discovered = |r| site(r, 4) != 0;
    let allocation = |r| site(r, 5);
    let allowed = |r| match plan {
        Near => r == 0 || r == near,
        Local => r != far,
        Sweet => r == 1 || r == near,
        _ => true,
    };
    let sugar = s[3] as i32;
    let protein = s[4] as i32;
    let broods_left = (s[8] as i32 - s[7] as i32 - i32::from(s[12] != 0.)).max(0);
    let protein_for_mission = broods_left * s[16] as i32 + s[6] as i32;
    let sugar_for_mission = broods_left * s[15] as i32 + s[5] as i32;
    let urgent = sugar < 5;
    let needs_protein = protein < protein_for_mission;
    let time_left = s[1] - s[0];
    // Brood: invest ASAP, wait for safety buffer, wait until late or overproduce.
    let enough = match plan {
        Save => sugar >= s[15] as i32 + 10,
        Delay => sugar >= sugar_for_mission || time_left < (broods_left as f32) * (s[14] + 3.) + 4.,
        Grow | Auto | Near | Sweet | Split => true,
        Lean => time_left < (broods_left as f32) * (s[14] + 5.) + 4.,
        _ => sugar >= s[15] as i32 + 3,
    };
    let want_brood = broods_left > 0 || plan == Grow;
    let try_brood = want_brood && enough && s[17] > 0. && s[12] == 0.;
    // Up to one control per decision, never both.
    if try_brood {
        return (-1, -1, 9);
    }
    if s[109] == 0. {
        let browse = order
            .into_iter()
            .find(|&r| allowed(r) && !discovered(r) && stock(r) > 0);
        let food = if stock(1) > 0 { 1 } else { 0 };
        let hit = match plan {
            Auto => browse,
            _ if urgent && allowed(food) && stock(food) > 0 => Some(food),
            _ => browse.or_else(|| {
                let mut priority = if needs_protein || matches!(plan, Hoard | Steal | Grow) {
                    [near, far, 1, 0]
                } else {
                    [1, 0, near, far]
                };
                if plan == Steal && !urgent {
                    priority.swap(0, 1);
                }
                priority.into_iter().find(|&r| allowed(r) && stock(r) > 0)
            }),
        };
        if let Some(r) = hit {
            return (site(r, 0), site(r, 1), 0);
        }
    }
    if plan == Auto {
        return REST;
    }
    if plan == Scout {
        // Clear default assignment after discovery. A few auto trips may already be in flight.
        for r in 0..4 {
            if allocation(r) > 0 {
                return (-1, -1, 5 + r as u32);
            }
        }
        return REST;
    }
    // Fixed and adaptive allocations, adjusting one worker at a time.
    let mut wanted = [0i32; 4];
    let available = s[24] as i32 + (0..4).map(allocation).sum::<i32>();
    let mut weights = match plan {
        Split => [1, 1, 1, 1],
        Hoard | Steal if !urgent => [1, 2, 4, 4],
        _ if urgent => [4, 6, 0, 0],
        _ => [3, 6, 0, 0],
    };
    if !urgent && (needs_protein || plan == Grow) && !matches!(plan, Split | Hoard | Steal) {
        weights[near] = if sugar > sugar_for_mission { 12 } else { 5 };
        weights[far] = if stock(near) == 0 { 6 } else { 2 };
    }
    if plan == Steal && !urgent {
        weights[far] = 8;
    }
    for _ in 0..available {
        let mut pick = None;
        let mut best = 0;
        for r in order {
            let cap = if r == 0 && matches!(plan, Pack | Lean | Local) {
                available
            } else if r == 0 {
                4
            } else {
                (stock(r) + site(r, 7).max(1) - 1) / site(r, 7).max(1)
            };
            if !allowed(r) || !discovered(r) || wanted[r] >= cap {
                continue;
            }
            let merit = weights[r] * 120 / (wanted[r] + 1);
            if merit > best {
                best = merit;
                pick = Some(r)
            }
        }
        if let Some(r) = pick {
            wanted[r] += 1
        } else {
            break;
        }
    }
    if s[24] > 0.
        && let Some(r) = order
            .into_iter()
            .filter(|&r| wanted[r] > allocation(r))
            .max_by_key(|&r| wanted[r] - allocation(r))
    {
        return (-1, -1, r as u32 + 1);
    }
    if let Some(r) = order
        .into_iter()
        .filter(|&r| wanted[r] < allocation(r))
        .max_by_key(|&r| allocation(r) - wanted[r])
    {
        return (-1, -1, r as u32 + 5);
    }
    REST
}

// Report the earliest sampled state where a player cannot meet the protein goal,
// even if it collects every remaining unit and finishes every current trip.
// Evidence only, deliberately NOT used by any policy.
fn protein_impossible(s: &[f32]) -> bool {
    let future = s[81] >= 0.0 || s[97] >= 0.0;
    if future {
        return false;
    }
    let held = s[104..]
        .as_chunks::<8>()
        .0
        .iter()
        .filter(|a| a[4] == 2. || a[4] == 3.)
        .map(|a| a[3] as i32)
        .sum::<i32>();
    let need =
        (s[8] as i32 - s[7] as i32 - i32::from(s[12] != 0.)).max(0) * s[16] as i32 + s[6] as i32;
    need > (s[4] + s[74] + s[90]) as i32 + held
}

#[derive(Clone, Copy)]
enum Format {
    Table,
    Csv,
    Trace,
}
struct ResultRow {
    result: &'static str,
    locked: bool,
}
fn play(plan: Plan, level: u32, tr: u32, seed: u32, right: bool, format: Format) -> ResultRow {
    let trace = matches!(format, Format::Trace);
    let mut locked = None;
    let mut w = World::new(level, tr, seed);
    let mut tick = 0;
    let mut actions = 0;
    let mut opponent_actions = 0;
    loop {
        let s = w.snapshot();
        let (left, red) = s.split_at(STRIDE);
        let (p, r) = if right { (red, left) } else { (left, red) };
        if locked.is_none() && protein_impossible(p) {
            locked = Some(s[0]);
        }
        let end = s[2] as u32;
        assert!(tick <= 6000, "match did not end");
        if end != 0 {
            let result = match p[2] as u32 {
                1 => "win",
                4 => "loss",
                5 => "draw",
                2 => "timeout",
                3 => "starve",
                _ => panic!("inconsistent terminal result {}", p[2]),
            };
            if trace {
                eprintln!(
                    "OUTCOME {result} at {:.2}s. End code {} and {}",
                    s[0], s[2], red[2]
                );
            }
            if !matches!(format, Format::Table) {
                println!(
                    "{plan:?},{level},{tr},{seed},{},{result},{:.2},{actions},{opponent_actions},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{},{}",
                    if right { "R" } else { "L" },
                    s[0],
                    p[3],
                    p[4],
                    p[7],
                    p[9],
                    p[25],
                    p[26],
                    r[3],
                    r[4],
                    r[7],
                    r[9],
                    r[25],
                    r[26],
                    p[42],
                    p[58],
                    p[74],
                    p[90],
                    locked.unwrap_or(-1.)
                );
            }
            return ResultRow {
                result,
                locked: locked.is_some(),
            };
        }
        let cmd = act(p, tick, plan, right);
        let ai = rival::decide_for(r, tick, !right);
        if cmd != REST {
            actions += 1
        }
        if ai != REST {
            opponent_actions += 1
        }
        if trace && (tick % 150 == 0 || cmd != REST || ai != REST) {
            eprintln!(
                "{:5.1}s | bench S{:3} P{:3} B{} W{} N{} D{} [{}/{}/{}/{}] | foe S{:3} P{:3} B{} W{} | stock [{:3}/{:3}/{:3}/{:3}] | {:?} vs {:?}",
                p[0],
                p[3],
                p[4],
                p[7],
                p[9],
                p[12],
                p[109],
                p[45],
                p[61],
                p[77],
                p[93],
                r[3],
                r[4],
                r[7],
                r[9],
                p[42],
                p[58],
                p[74],
                p[90],
                cmd,
                ai
            );
        }
        for i in 0..PERIOD {
            let (l, r) = if i > 0 {
                (REST, REST)
            } else if right {
                (ai, cmd)
            } else {
                (cmd, ai)
            };
            w.step_pair(l, r);
            tick += 1;
        }
    }
}
fn main() {
    let args = std::env::args().collect::<Vec<_>>();
    let arg =
        |i: usize, fallback: &'static str| args.get(i).map(String::as_str).unwrap_or(fallback);
    let num = |i: usize, def: u32| args.get(i).map(|s| s.parse().unwrap()).unwrap_or(def);
    let mode = arg(1, "summary");
    let csv = mode == "csv";
    if mode == "trace" || csv {
        println!(
            "plan,level,trait,seed,seat,result,seconds,inputs,foe_inputs,sugar,protein,brood,adults,gather_s,gather_p,foe_sugar,foe_protein,foe_brood,foe_adults,foe_gather_s,foe_gather_p,clover,plum,fly,caterpillar,protein_locked_at"
        );
    } else if mode != "summary" {
        panic!("Use summary, csv, or trace");
    }
    if mode == "trace" {
        play(
            parse(arg(2, "rush")),
            num(3, 1),
            num(4, 0),
            num(5, 0),
            arg(6, "left") == "right",
            Format::Trace,
        );
        return;
    }
    let seed_count = num(2, 22);
    let start = num(3, 0);
    assert!(seed_count > 0);
    let filter = arg(4, "all");
    let seats = arg(5, "both");
    assert!(matches!(seats, "left" | "right" | "both"));
    if !csv {
        println!(
            "Wins per {} starts per seat. Left/Right. Within mission: base, pantry, workers.",
            seed_count
        );
        println!(
            "Plan    M1                  M2                  M3                 Timeout  Starve  Draw  Protein-lock"
        );
    }
    for p in POLICIES {
        if filter != "all" && p != parse(filter) {
            continue;
        }
        let mut timeout = 0;
        let mut starve = 0;
        let mut draw = 0;
        let mut lock = 0;
        if !csv {
            print!("{:<8}", format!("{p:?}"))
        }
        for level in 1..=3 {
            for tr in 0..=2 {
                let mut won = [0; 2];
                for seed in start..start.checked_add(seed_count).unwrap() {
                    for right in [false, true] {
                        if right && seats == "left" || !right && seats == "right" {
                            continue;
                        }
                        let row = play(
                            p,
                            level,
                            tr,
                            seed,
                            right,
                            if csv { Format::Csv } else { Format::Table },
                        );
                        match row.result {
                            "win" => won[right as usize] += 1,
                            "timeout" => timeout += 1,
                            "starve" => starve += 1,
                            "draw" => draw += 1,
                            _ => {}
                        }
                        if row.locked {
                            lock += 1;
                        }
                    }
                }
                if !csv {
                    print!("{:2}/{:<2} ", won[0], won[1]);
                }
            }
            if !csv {
                print!("| ");
            }
        }
        if !csv {
            println!("{timeout:5}{starve:8}{draw:6}{lock:10}");
        }
    }
}

#[cfg(test)]
mod campaign_checks {
    use super::*;

    #[test]
    fn player_path_matches_simultaneous_api() {
        for level in 1..=3 {
            for bonus in 0..=2 {
                for seed in 0..22 {
                    let mut session = World::new(level, bonus, seed);
                    let mut scripted = World::new(level, bonus, seed);
                    for tick in 0..=4500 {
                        let mut player = REST;
                        let mut enemy = REST;
                        if tick % PERIOD == 0 {
                            let before = session.snapshot();
                            assert_eq!(before, scripted.snapshot());
                            if before[2] != 0. {
                                break;
                            }
                            player = act(&before[..STRIDE], tick, Forecast, false);
                            enemy = rival::decide_for(&before[STRIDE..], tick, true);
                            let mut masked = before.clone();
                            masked[22] = f32::NAN;
                            masked[22 + STRIDE] = f32::NAN;
                            assert_eq!(player, act(&masked[..STRIDE], tick, Forecast, false));
                            assert_eq!(enemy, rival::decide_for(&masked[STRIDE..], tick, true));
                        }
                        session.step(player.0, player.1, player.2);
                        scripted.step_pair(player, enemy);
                    }
                    assert_ne!(session.snapshot()[2], 0.);
                }
            }
        }
    }
    #[test]
    fn mirrored_starts_balance() {
        for level in 1..=3 {
            for tr in 0..=2 {
                let mut score = 0;
                for seed in 0..22 {
                    match play(Mirror, level, tr, seed, false, Format::Table).result {
                        "win" => score += 1,
                        "loss" => score -= 1,
                        "draw" => {}
                        other => panic!("mirror {other}"),
                    }
                }
                assert_eq!(score, 0);
            }
        }
    }
    #[test]
    fn each_live_campaign_configuration_has_a_winning_script() {
        for (level, bonus) in [(1, 0), (2, 1), (2, 2), (3, 1), (3, 2)] {
            for seed in 0..22 {
                assert!(
                    [
                        Forecast, Lean, Split, Pack, Local, Rush, Steady, Delay, Save, Near, Sweet,
                        Auto, Grow, Hoard, Steal, Scout
                    ]
                    .into_iter()
                    .any(|p| play(p, level, bonus, seed, false, Format::Table).result == "win"),
                    "level {level} bonus {bonus} seed {seed}"
                );
            }
        }
    }
}
