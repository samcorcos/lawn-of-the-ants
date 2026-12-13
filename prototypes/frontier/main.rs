//! frontier plans
//! frontier tune [0/1] [mobile+parked] > tuning.csv
//! frontier run tune tuning.csv [0/1] [mobile+parked]
//! frontier run test tuning.csv test-ids.txt [0/1] [mobile+parked]
//! frontier replay MAP D RIVAL SEAT MIRROR VARIANT [FIXED_PLAN]
//!
//! Map IDs are raw roaming seeds. Seed 7 has no Yard practice exception.
//! Shards are zero-based. Concatenate all tuning shards (headers allowed).
//! Score shards each emit the #82 v1 header. Keep only one when joining.
//! The test file contains 128 distinct unsigned IDs separated by whitespace.
//! Freeze code, rival suite and tuning results before supplying that file.
use frontier::{
    Cmd, Mask, World,
    policy::{Plan, Policy, fixed_plans},
};
use std::{
    collections::{BTreeMap, BTreeSet},
    env, fs,
};

const SPACING: [i32; 3] = [360, 560, 760];
const VARIANTS: [&str; 6] = [
    "live",
    "no_scout",
    "blind",
    "fixed",
    "open_live",
    "open_blind",
];
const TUNING: &str = "d,plan,rivals,games,score2";
const HEADER: &str = "split,map,d,rival,seat,mirror,variant,score2,freeze";
const TUNE: u32 = 32;
const DUSK: u32 = 9000;
type Clocks = [[u16; 3]; 2];

#[derive(Clone, Copy)]
struct Game {
    map: u32,
    d: i32,
    seat: usize,
    mirror: bool,
    rival: Plan,
    focal: Plan,
    mask: Mask,
    blocking: bool,
}

impl Game {
    fn variant(self, name: &str) -> Self {
        let mask = match name {
            "live" | "open_live" => Mask::Live,
            "no_scout" => Mask::NoScout,
            "blind" | "fixed" | "open_blind" => Mask::Blind,
            _ => panic!("unknown variant {name}"),
        };
        Self {
            mask,
            blocking: !name.starts_with("open_"),
            focal: if name == "fixed" {
                self.focal
            } else {
                Plan::Mobile
            },
            ..self
        }
    }
}

// Capture all six clocks immediately before the last 1,800 steps. They
// never decrease. A final-tick tiebreak victory can still be a 1–1 freeze.
fn freeze(tick: u32, before: Option<Clocks>, after: Clocks) -> bool {
    tick == DUSK
        && before == Some(after)
        && after
            .iter()
            .all(|sites| sites.iter().filter(|&&t| t == 360).count() == 1)
}

fn score2(winner: i8, seat: usize) -> u8 {
    assert!((-1..=1).contains(&winner) && seat < 2);
    (1 + if seat == 0 { winner } else { -winner }) as u8
}

enum Mode<'a> {
    Batch,
    Record(&'a mut Vec<[Cmd; 2]>),
    Replay(&'a [[Cmd; 2]]),
}

#[derive(Debug, PartialEq, Eq)]
struct Outcome {
    score: u8,
    frozen: bool,
    tick: u32,
    passive: [Option<u32>; 3],
    digest: u64,
}

// Check replay consistency within this build. Hash both filtered views
// and unfiltered observer provenance every tick. Only trace sees the latter.
// Replay consumes only the recorded input pairs and never calls decide().
#[derive(Default)]
struct Trace {
    contacts: [[u8; 7]; 2],
    coverage: [[u8; 3]; 2],
    residents: [[u8; 3]; 2],
    points: [u8; 2],
}

impl Trace {
    fn sample(&mut self, world: &World, masks: [Mask; 2], hash: &mut u64, emit: bool) {
        for (seat, mask) in masks.into_iter().enumerate() {
            let v = world.view(seat, mask);
            let sources = world.coverage[seat];
            let contacts = world.contact_sources[seat];
            for byte in format!("{v:?}{sources:?}{contacts:?}").bytes() {
                *hash = (*hash ^ u64::from(byte)).wrapping_mul(0x100000001b3);
            }
            let count = v.enemy.iter().flatten().count();
            let points = world.nursery.points(seat);
            if emit
                && (world.tick.is_multiple_of(60)
                    || contacts != self.contacts[seat]
                    || sources != self.coverage[seat]
                    || v.residents != self.residents[seat]
                    || points != self.points[seat])
            {
                println!(
                    "event {} seat={seat} contacts={count} residents={:?} points={points} clocks={:?} coverage={sources:?} contact_sources={contacts:?} reports={:?}",
                    world.tick, v.residents, v.ticks, v.enemy
                );
            }
            self.contacts[seat] = contacts;
            self.coverage[seat] = sources;
            self.residents[seat] = v.residents;
            self.points[seat] = points;
        }
    }
}

fn play(g: Game, mut mode: Mode<'_>) -> Outcome {
    let mut world = World::new(g.map, g.d, g.mirror, g.blocking);
    let plans = [0, 1].map(|i| if i == g.seat { g.focal } else { g.rival });
    let mut actors = plans.map(Policy::new);
    let mut masks = plans.map(|p| match p {
        Plan::Mobile | Plan::Parked => Mask::Live,
        _ => Mask::Blind,
    });
    masks[g.seat] = g.mask;
    let mut before = None;
    let mut trace = Trace::default();
    let mut digest = 0xcbf29ce484222325;
    let emit = matches!(mode, Mode::Replay(_));
    let debug = !matches!(mode, Mode::Batch);
    if debug {
        trace.sample(&world, masks, &mut digest, emit);
    }
    loop {
        let t = world.tick;
        assert!(t < DUSK, "world missed dusk");
        if t == DUSK - 1800 {
            before = Some(world.nursery.ticks);
        }
        let mut orders = [Cmd::Wait; 2];
        if t.is_multiple_of(60) {
            if let Mode::Replay(tape) = mode {
                orders = tape[(t / 60) as usize];
                println!("orders {t} left={:?} right={:?}", orders[0], orders[1]);
            } else {
                for seat in 0..2 {
                    orders[seat] = actors[seat].decide(&world.view(seat, masks[seat]));
                }
                if let Mode::Record(ref mut tape) = mode {
                    tape.push(orders);
                }
            }
        }
        let result = world.step(orders);
        if debug {
            trace.sample(&world, masks, &mut digest, emit);
        }
        if let Some(winner) = result {
            if let Mode::Replay(tape) = mode {
                assert_eq!(tape.len(), (t / 60 + 1) as usize);
                println!("first_passive {:?}", world.first_passive);
                println!("first_passive_contact {:?}", world.first_passive_contact);
            }
            return Outcome {
                score: score2(winner, g.seat),
                frozen: freeze(world.tick, before, world.nursery.ticks),
                tick: world.tick,
                passive: world.first_passive[g.seat],
                digest,
            };
        }
    }
}

fn plan(name: &str) -> Plan {
    match name {
        "mobile" => Plan::Mobile,
        "parked" => Plan::Parked,
        _ => fixed_plans()
            .into_iter()
            .find(|p| p.slug() == name)
            .unwrap_or_else(|| panic!("unknown plan {name}")),
    }
}

fn replay(args: &[String]) {
    assert!(matches!(args.len(), 6 | 7));
    let fixed = args[5] == "fixed";
    assert_eq!(
        fixed,
        args.len() == 7,
        "provide a fixed plan only for fixed"
    );
    let focal = if fixed { plan(&args[6]) } else { Plan::Mobile };
    assert!(!fixed || !matches!(focal, Plan::Mobile | Plan::Parked));
    let g = Game {
        map: args[0].parse().unwrap(),
        d: args[1].parse().unwrap(),
        rival: plan(&args[2]),
        seat: args[3].parse().unwrap(),
        mirror: match args[4].as_str() {
            "0" => false,
            "1" => true,
            _ => panic!("mirror must be 0 or 1"),
        },
        focal,
        mask: Mask::Blind,
        blocking: true,
    }
    .variant(&args[5]);
    assert!(SPACING.contains(&g.d) && g.seat < 2);
    let mut tape = Vec::new();
    let actual = play(g, Mode::Record(&mut tape));
    println!("replay v1 {}", args.join(" "));
    let replayed = play(g, Mode::Replay(&tape));
    assert_eq!(actual, replayed, "ordered replay diverged");
    println!("verified {actual:?}");
}

struct Batch {
    part: usize,
    parts: usize,
    rivals: Vec<Plan>,
    suite: String,
}
impl Batch {
    fn parse(args: &[String]) -> Self {
        assert!(args.len() <= 2, "expected [INDEX/COUNT] [RIVAL+RIVAL]");
        let (i, n) = args
            .first()
            .map_or("0/1", String::as_str)
            .split_once('/')
            .unwrap();
        let (part, parts) = (i.parse().unwrap(), n.parse().unwrap());
        assert!(part < parts, "invalid shard index");
        let suite = args
            .get(1)
            .cloned()
            .unwrap_or_else(|| "mobile+parked".into());
        let rivals: Vec<_> = suite.split('+').map(plan).collect();
        assert_eq!(
            rivals.len(),
            suite.split('+').collect::<BTreeSet<_>>().len(),
            "duplicate rival"
        );
        Self {
            part,
            parts,
            rivals,
            suite,
        }
    }
    fn owns(&self, index: usize) -> bool {
        index % self.parts == self.part
    }
    fn games(&self) -> usize {
        TUNE as usize * 4 * self.rivals.len()
    }

    fn cases(&self, map: u32, d: i32, focal: Plan, mut visit: impl FnMut(Game)) {
        for &rival in &self.rivals {
            for seat in 0..2 {
                for mirror in [false, true] {
                    visit(Game {
                        map,
                        d,
                        rival,
                        seat,
                        mirror,
                        focal,
                        mask: Mask::Blind,
                        blocking: true,
                    });
                }
            }
        }
    }

    fn tune(&self) {
        println!("{TUNING}");
        let plans = fixed_plans();
        for (k, d) in SPACING.into_iter().enumerate() {
            for (i, &p) in plans.iter().enumerate() {
                if !self.owns(k * plans.len() + i) {
                    continue;
                }
                let mut sum = 0usize;
                for map in 0..TUNE {
                    self.cases(map, d, p, |game| {
                        sum += play(game, Mode::Batch).score as usize
                    });
                }
                println!("{d},{},{},{},{sum}", p.slug(), self.suite, self.games());
            }
        }
    }

    // Require all candidates, exactly once, with the same opponents. Resolve
    // ties by frozen plan order rather than file order or holdout performance.
    fn winners(&self, csv: &str) -> [Plan; 3] {
        let mut scores = BTreeMap::new();
        for row in csv.lines().filter(|&row| row != TUNING) {
            let fields: Vec<_> = row.split(',').collect();
            let [d, name, suite, games, score] = fields.as_slice() else {
                panic!("bad tuning row")
            };
            assert_eq!(*suite, self.suite);
            assert_eq!(games.parse::<usize>().unwrap(), self.games());
            let score = score.parse::<usize>().unwrap();
            assert!(score <= self.games() * 2);
            assert!(
                scores
                    .insert((d.parse::<i32>().unwrap(), name.to_string()), score)
                    .is_none(),
                "duplicate candidate"
            );
        }
        let plans = fixed_plans();
        let winners = SPACING.map(|d| {
            plans
                .iter()
                .rev()
                .copied()
                .max_by_key(|p| {
                    scores
                        .remove(&(d, p.slug()))
                        .expect("incomplete tuning matrix")
                })
                .unwrap()
        });
        assert!(scores.is_empty(), "unexpected tuning candidates");
        winners
    }

    fn run(&self, split: &str, maps: &[u32], winners: [Plan; 3]) {
        println!("{HEADER}");
        for (d, fixed) in SPACING.into_iter().zip(winners) {
            let mut covered = [0usize; 3];
            let mut observed = 0;
            for (i, &map) in maps.iter().enumerate() {
                if !self.owns(i) {
                    continue;
                }
                self.cases(map, d, fixed, |case| {
                    for variant in VARIANTS {
                        let game = case.variant(variant);
                        let r = play(game, Mode::Batch);
                        if variant == "live" {
                            observed += 1;
                            for (n, tick) in covered.iter_mut().zip(r.passive) {
                                *n += usize::from(tick.is_some());
                            }
                        }
                        println!(
                            "{split},{map},{d},{},{},{},{variant},{},{}",
                            game.rival.slug(),
                            game.seat,
                            u8::from(game.mirror),
                            r.score,
                            u8::from(r.frozen)
                        );
                    }
                });
            }
            eprintln!(
                "d={d} fixed={} live_focal_cases={observed} forager_only_by_site={covered:?}",
                fixed.slug()
            );
        }
    }
}

fn test_maps(input: &str) -> Vec<u32> {
    let ids: Vec<_> = input
        .split_whitespace()
        .map(|s| s.parse::<u32>().unwrap())
        .collect();
    assert_eq!(ids.len(), 128, "need exactly 128 fresh test IDs");
    assert!(ids.iter().all(|&id| id >= TUNE), "test IDs overlap tuning");
    assert_eq!(
        ids.iter().collect::<BTreeSet<_>>().len(),
        ids.len(),
        "duplicate map"
    );
    ids
}

fn main() {
    let args: Vec<_> = env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("plans") if args.len() == 1 => {
            for p in fixed_plans() {
                println!("{} {p:?}", p.slug());
            }
        }
        Some("replay") => replay(&args[1..]),
        Some("tune") => Batch::parse(&args[1..]).tune(),
        Some("run") if args.len() >= 3 => {
            let split = &args[1];
            let extra = match split.as_str() {
                "tune" => 3,
                "test" if args.len() >= 4 => 4,
                _ => panic!("expected run tune CSV or run test CSV TEST_IDS"),
            };
            let batch = Batch::parse(&args[extra..]);
            let fixed = batch.winners(&fs::read_to_string(&args[2]).unwrap());
            let maps = if split == "tune" {
                (0..TUNE).collect()
            } else {
                test_maps(&fs::read_to_string(&args[3]).unwrap())
            };
            batch.run(split, &maps, fixed);
        }
        _ => panic!("expected plans, tune, run or replay. See main.rs for arguments"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn freeze_requires_every_clock_to_stall_until_dusk() {
        let start = [[360, 7, 0], [1, 0, 360]];
        assert!(freeze(9000, Some(start), start));
        assert!(!freeze(8999, Some(start), start));
        let mut progress = start;
        progress[1][1] += 1;
        assert!(!freeze(9000, Some(start), progress));
        let no_score = [[1; 3]; 2];
        assert!(!freeze(9000, Some(no_score), no_score));
        assert_eq!([-1, 0, 1].map(|w| score2(w, 0)), [0, 1, 2]);
        assert_eq!([-1, 0, 1].map(|w| score2(w, 1)), [2, 1, 0]);
    }

    #[test]
    fn all_paired_controls_within_each_shard() {
        let batch = Batch::parse(&[]);
        let mut cases = BTreeSet::new();
        let fixed = fixed_plans()[0];
        batch.cases(0, 560, fixed, |g| {
            assert!(cases.insert((g.rival.slug(), g.seat, g.mirror)));
            let [live, partial, blind, locked, open, deleted] = VARIANTS.map(|v| g.variant(v));
            assert_eq!(live.mask, Mask::Live);
            assert_eq!(partial.mask, Mask::NoScout);
            assert_eq!(blind.mask, Mask::Blind);
            assert_eq!(locked.mask, Mask::Blind);
            assert_eq!(locked.focal, fixed);
            assert_eq!(open.mask, live.mask);
            assert_eq!(deleted.mask, blind.mask);
            assert!(live.blocking && blind.blocking && !open.blocking && !deleted.blocking);
        });
        assert_eq!(cases.len(), 8);
        let shards = [0, 1, 2].map(|i| Batch::parse(&[format!("{i}/3")]));
        for i in 0..128 {
            assert_eq!(shards.iter().filter(|s| s.owns(i)).count(), 1);
        }
    }

    #[test]
    fn synthetic_tuning_ties_and_integrity() {
        let batch = Batch::parse(&[]);
        let plans = fixed_plans();
        let mut rows = Vec::new();
        for (i, d) in SPACING.into_iter().enumerate() {
            for (j, p) in plans.iter().enumerate().rev() {
                let score = usize::from(j == i || j == i + 1);
                rows.push(format!("{d},{},mobile+parked,256,{score}", p.slug()));
            }
        }
        let csv = rows.join("\n");
        assert_eq!(batch.winners(&csv), [plans[0], plans[1], plans[2]]);
        for invalid in [
            format!("{csv}\n{}", rows[0]),
            rows[1..].join("\n"),
            csv.replace("256,", "255,"),
        ] {
            assert!(std::panic::catch_unwind(|| batch.winners(&invalid)).is_err());
        }
    }

    #[test]
    fn reject_leaks_and_duplicate_ids_before_any_simulation() {
        let mut ids: Vec<_> = (0..128).map(|i| (u32::MAX - i).to_string()).collect();
        assert_eq!(test_maps(&ids.join("\n")).len(), 128);
        ids[0] = ids[1].clone();
        assert!(std::panic::catch_unwind(|| test_maps(&ids.join("\n"))).is_err());
        ids[0] = "31".into();
        assert!(std::panic::catch_unwind(|| test_maps(&ids.join("\n"))).is_err());
    }
}
