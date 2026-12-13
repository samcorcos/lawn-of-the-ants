//! Adversarial Red-blind opening and allocation study against Yard v3 (`fd4c672`).
//!
//! Stages alongside a read-only `fd4c672:prototypes/yard` snapshot to evaluate
//! `Policy::{RushHomeBrood, StripCentralFruit, PushEdgeFood}` at <= 1 order per
//! 2 game seconds (`60` ticks) against unchanged `first_sweep` at live `15`-tick
//! (`0.5 s`) cadence.

#[cfg(not(skirmish))]
compile_error!("Compile with --cfg skirmish against the fd4c672 Yard snapshot.");

#[allow(dead_code)]
mod engine;
#[allow(dead_code)]
mod first_sweep;
#[allow(dead_code)]
mod fog;
#[allow(dead_code)]
mod layout;
#[allow(dead_code)]
mod policy;
#[allow(dead_code)]
mod rival;
#[allow(dead_code)]
mod skirmish_ai;

use engine::{Cmd, WAIT, World};
use policy::{Policy, mask_enemy_data};
use std::time::Instant;

pub const PILOT_START: u32 = 110_000;
pub const PILOT_COUNT: u32 = 64;
pub const HELD_START: u32 = 120_000;
pub const HELD_COUNT: u32 = 256;
pub const SYM_START: u32 = 130_000;
pub const SYM_COUNT: u32 = 256;

pub type Tape = Vec<(u32, Cmd, Cmd)>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    WinFinish,
    WinOpponentStarved,
    DrawSimultaneous,
    DrawTimeout,
    DrawMutualStarve,
    LossOpponentFinish,
    LossStarved,
}

impl Outcome {
    pub fn classify(ours: f32, theirs: f32) -> Self {
        match (ours as u32, theirs as u32) {
            (1, 3) => Self::WinOpponentStarved,
            (1, _) => Self::WinFinish,
            (5, 5) => Self::DrawSimultaneous,
            (2, 2) => Self::DrawTimeout,
            (3, 3) => Self::DrawMutualStarve,
            (4, 1) => Self::LossOpponentFinish,
            (3, _) => Self::LossStarved,
            other => panic!("unexpected terminal pair ({}, {})", other.0, other.1),
        }
    }

    pub fn points(self) -> f64 {
        match self {
            Self::WinFinish | Self::WinOpponentStarved => 1.0,
            Self::DrawSimultaneous | Self::DrawTimeout | Self::DrawMutualStarve => 0.5,
            Self::LossOpponentFinish | Self::LossStarved => 0.0,
        }
    }

    pub fn is_win(self) -> bool {
        matches!(self, Self::WinFinish | Self::WinOpponentStarved)
    }

    pub fn is_loss(self) -> bool {
        matches!(self, Self::LossOpponentFinish | Self::LossStarved)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct MatchSummary {
    pub seed: u32,
    pub seat: usize,
    pub policy_name: &'static str,
    pub wide: bool,
    pub outcome: Outcome,
    pub end_tick: u32,
    pub our_orders: u32,
    pub our_food: [u32; 2],
    pub our_broods: u32,
    pub our_settled: bool,
    pub opp_food: [u32; 2],
    pub opp_broods: u32,
    pub opp_settled: bool,
    pub opp_attempts_lost: u32,
    pub state_hash: u64,
}

/// FNV-1a 64-bit canonical hash over both seat views at match end.
fn canonical_view_hash(w: &World) -> u64 {
    let mut h = 0xcbf2_9ce4_8422_2325u64;
    for seat in 0..2 {
        for v in w.view(seat) {
            for b in v.to_bits().to_le_bytes() {
                h ^= u64::from(b);
                h = h.wrapping_mul(0x0000_0100_0000_01b3);
            }
        }
    }
    h
}

#[derive(Clone, Copy)]
enum Competitor {
    Simple(Policy),
    StripCentralFruitSym,
    RivalMasked05s,
    RivalMasked2s,
}

impl Competitor {
    fn name(self) -> &'static str {
        match self {
            Self::Simple(p) => p.name(),
            Self::StripCentralFruitSym => "strip_central_fruit_sym",
            Self::RivalMasked05s => "rival_masked_05s",
            Self::RivalMasked2s => "rival_masked_2s",
        }
    }

    fn decide(self, s: &[f32], tick: u32) -> Cmd {
        match self {
            Self::Simple(p) => policy::decide(s, tick, p),
            Self::StripCentralFruitSym => policy::decide_strip_central_fruit_sym(s, tick),
            Self::RivalMasked05s => {
                let masked = mask_enemy_data(s);
                rival::decide(&masked, tick)
            }
            Self::RivalMasked2s => {
                if tick.is_multiple_of(policy::ORDER_INTERVAL_TICKS) {
                    let masked = mask_enemy_data(s);
                    rival::decide(&masked, tick)
                } else {
                    WAIT
                }
            }
        }
    }
}

fn play_match_with(seed: u32, seat: usize, comp: Competitor) -> (MatchSummary, Tape) {
    let mut w = World::skirmish(seed);
    let wide = first_sweep::wide(seed);
    let mut our_orders = 0u32;
    let mut tape = Vec::new();

    for tick in (0..=9000u32).step_by(15) {
        let s = w.view(seat);
        let e = w.view(1 - seat);
        if s[2] != 0. {
            let summary = MatchSummary {
                seed,
                seat,
                policy_name: comp.name(),
                wide,
                outcome: Outcome::classify(s[2], e[2]),
                end_tick: s[30] as u32,
                our_orders,
                our_food: [s[3] as u32, s[4] as u32],
                our_broods: s[7] as u32,
                our_settled: s[553] == 3.,
                opp_food: [e[3] as u32, e[4] as u32],
                opp_broods: e[7] as u32,
                opp_settled: e[553] == 3.,
                opp_attempts_lost: e[559] as u32,
                state_hash: canonical_view_hash(&w),
            };
            return (summary, tape);
        }

        let us = comp.decide(&s, tick);
        if us != WAIT {
            our_orders += 1;
        }
        let them = first_sweep::decide(&e, tick, wide);
        if us != WAIT || them != WAIT {
            tape.push((tick, us, them));
        }

        let (left, right) = if seat == 0 { (us, them) } else { (them, us) };
        w.step_pair(left, right);
        for _ in 1..15 {
            w.step_pair(WAIT, WAIT);
        }
    }
    panic!("match did not terminate by tick 9000 for seed {seed} seat {seat}");
}

pub fn play_match(seed: u32, seat: usize, policy: Policy) -> (MatchSummary, Tape) {
    play_match_with(seed, seat, Competitor::Simple(policy))
}

pub fn replay_tape(seed: u32, seat: usize, tape: &[(u32, Cmd, Cmd)]) -> (Outcome, u32, u64) {
    let mut w = World::skirmish(seed);
    let mut idx = 0usize;
    for tick in 0..=9000u32 {
        let s = w.view(seat);
        let e = w.view(1 - seat);
        if s[2] != 0. {
            return (
                Outcome::classify(s[2], e[2]),
                s[30] as u32,
                canonical_view_hash(&w),
            );
        }
        let (us, them) = if idx < tape.len() && tape[idx].0 == tick {
            let entry = tape[idx];
            idx += 1;
            (entry.1, entry.2)
        } else {
            (WAIT, WAIT)
        };
        let (left, right) = if seat == 0 { (us, them) } else { (them, us) };
        w.step_pair(left, right);
    }
    panic!("replay did not terminate");
}

#[derive(Default)]
struct Stats {
    wins: u32,
    win_starve: u32,
    draws_simul: u32,
    draws_timeout: u32,
    draws_starve: u32,
    losses: u32,
    loss_starve: u32,
    seat_wins: [u32; 2],
    seat_draws: [u32; 2],
    seat_losses: [u32; 2],
    map_scores: Vec<f64>,
    map_sweeps: u32,
    map_splits: u32,
    map_swept: u32,
    end_ticks: Vec<u32>,
    win_ticks: Vec<u32>,
    orders: Vec<u32>,
    our_settled: u32,
    opp_settled: u32,
    opp_lost_exp: u32,
}

fn evaluate_range(comp: Competitor, start: u32, count: u32, label: &str) {
    let t0 = Instant::now();
    let mut rows: Vec<[MatchSummary; 2]> = Vec::with_capacity(count as usize);

    std::thread::scope(|scope| {
        let threads = 4usize;
        let chunk = (count as usize).div_ceil(threads);
        let handles: Vec<_> = (0..threads)
            .map(|tid| {
                let lo = start + (tid * chunk) as u32;
                let hi = (lo + chunk as u32).min(start + count);
                scope.spawn(move || {
                    let mut local = Vec::new();
                    for seed in lo..hi {
                        let (r0, _) = play_match_with(seed, 0, comp);
                        let (r1, _) = play_match_with(seed, 1, comp);
                        local.push([r0, r1]);
                    }
                    local
                })
            })
            .collect();
        for h in handles {
            rows.extend(h.join().unwrap());
        }
    });

    let elapsed = t0.elapsed().as_secs_f64();
    let mut st = Stats::default();
    for pair in &rows {
        let mut map_pts = 0.0;
        for r in pair {
            map_pts += r.outcome.points();
            match r.outcome {
                Outcome::WinFinish => {
                    st.wins += 1;
                    st.seat_wins[r.seat] += 1;
                    st.win_ticks.push(r.end_tick);
                }
                Outcome::WinOpponentStarved => {
                    st.wins += 1;
                    st.win_starve += 1;
                    st.seat_wins[r.seat] += 1;
                    st.win_ticks.push(r.end_tick);
                }
                Outcome::DrawSimultaneous => {
                    st.draws_simul += 1;
                    st.seat_draws[r.seat] += 1;
                }
                Outcome::DrawTimeout => {
                    st.draws_timeout += 1;
                    st.seat_draws[r.seat] += 1;
                }
                Outcome::DrawMutualStarve => {
                    st.draws_starve += 1;
                    st.seat_draws[r.seat] += 1;
                }
                Outcome::LossOpponentFinish => {
                    st.losses += 1;
                    st.seat_losses[r.seat] += 1;
                }
                Outcome::LossStarved => {
                    st.losses += 1;
                    st.loss_starve += 1;
                    st.seat_losses[r.seat] += 1;
                }
            }
            st.end_ticks.push(r.end_tick);
            st.orders.push(r.our_orders);
            st.our_settled += u32::from(r.our_settled);
            st.opp_settled += u32::from(r.opp_settled);
            st.opp_lost_exp += u32::from(r.opp_attempts_lost > 0);
        }
        let m_avg = map_pts / 2.0;
        st.map_scores.push(m_avg);
        if (m_avg - 1.0).abs() < 1e-9 {
            st.map_sweeps += 1;
        } else if m_avg == 0.0 {
            st.map_swept += 1;
        } else {
            st.map_splits += 1;
        }
    }

    let n_maps = st.map_scores.len() as f64;
    let mean = st.map_scores.iter().sum::<f64>() / n_maps;
    let var = st
        .map_scores
        .iter()
        .map(|&x| (x - mean) * (x - mean))
        .sum::<f64>()
        / (n_maps - 1.0);
    let se = (var / n_maps).sqrt();
    let ci95 = 1.96 * se;

    st.end_ticks.sort_unstable();
    st.win_ticks.sort_unstable();
    st.orders.sort_unstable();
    let percentile = |v: &[u32], num: usize, den: usize| -> f64 {
        if v.is_empty() {
            0.0
        } else {
            f64::from(v[v.len() * num / den]) / 30.0
        }
    };
    let draws = st.draws_simul + st.draws_timeout + st.draws_starve;
    println!(
        "[{label}] policy={} maps={} matches={} | W/D/L={}/{}/{} (win_opp_starve={}, loss_starve={}, draws: simul={} timeout={} starve={}) | score={:.2}% +/- {:.2}% (SE={:.2}%) | seat0={}/{}/{} seat1={}/{}/{} | map_2W/split/2L={}/{}/{} | end_p25/p50/p75={:.1}/{:.1}/{:.1}s win_p50={:.1}s med_orders={} | settled(us/opp)={}/{} opp_lost={} | wall={:.2}s",
        comp.name(),
        count,
        count * 2,
        st.wins,
        draws,
        st.losses,
        st.win_starve,
        st.loss_starve,
        st.draws_simul,
        st.draws_timeout,
        st.draws_starve,
        mean * 100.0,
        ci95 * 100.0,
        se * 100.0,
        st.seat_wins[0],
        st.seat_draws[0],
        st.seat_losses[0],
        st.seat_wins[1],
        st.seat_draws[1],
        st.seat_losses[1],
        st.map_sweeps,
        st.map_splits,
        st.map_swept,
        percentile(&st.end_ticks, 1, 4),
        percentile(&st.end_ticks, 1, 2),
        percentile(&st.end_ticks, 3, 4),
        percentile(&st.win_ticks, 1, 2),
        st.orders[st.orders.len() / 2],
        st.our_settled,
        st.opp_settled,
        st.opp_lost_exp,
        elapsed,
    );
}

type EmptyTripInfo = (u32, usize, (i32, i32));

#[derive(Default)]
struct MissedOpportunities {
    empty_trips: [u32; 2],
    unexploited_rich_ticks: [u32; 2],
    retreated_expedition: [bool; 2],
    first_retreat_tick: [Option<u32>; 2],
    first_empty_trip: [Option<EmptyTripInfo>; 2],
}

fn trace_match(seed: u32, seat: usize, policy: Policy, print_tape: bool) {
    let mut w = World::skirmish(seed);
    let wide = first_sweep::wide(seed);
    let mut missed = MissedOpportunities::default();
    let mut prev_away_empty = [[0i32; 16]; 2];
    let mut prev_state = [[0u8; 16]; 2];
    let mut prev_route = [[-1i32; 16]; 2];
    let mut tape = Vec::new();

    println!(
        "=== VISIBLE TRACE seed={seed} seat={seat} policy={} opp_wide={wide} ===",
        policy.name()
    );
    for tick in (0..=9000u32).step_by(15) {
        let s = w.view(seat);
        let e = w.view(1 - seat);

        // Track missed opportunities across both seats for diagnostic annotation.
        for (idx, v) in [(0, &s), (1, &e)] {
            if v[559] > 0. && !missed.retreated_expedition[idx] {
                missed.retreated_expedition[idx] = true;
                missed.first_retreat_tick[idx] = Some(tick);
            }
            // Count workers returning with 0 cargo (wasted empty trip to depleted site).
            for (ant_id, ant) in v[296..424].as_chunks::<8>().0.iter().enumerate().skip(1) {
                if ant[6] == 0. {
                    continue;
                }
                let state = ant[5] as u8;
                let route = ant[4] as i32;
                let cargo = ant[3] as i32;
                if prev_state[idx][ant_id] == 1 && state == 2 && cargo == 0 && route >= 0 {
                    missed.empty_trips[idx] += 1;
                    if missed.first_empty_trip[idx].is_none() {
                        let r = route as usize;
                        let pos = (v[40 + 16 * r] as i32, v[40 + 16 * r + 1] as i32);
                        missed.first_empty_trip[idx] = Some((tick, r, pos));
                    }
                }
                prev_state[idx][ant_id] = state;
                prev_route[idx][ant_id] = route;
            }
            let _ = &mut prev_away_empty[idx];
            // Count ticks where a known load=4 patch with >=16 stock has 0 assigned workers.
            let has_idle_rich = v[40..296]
                .as_chunks::<16>()
                .0
                .iter()
                .any(|p| p[4] != 0. && p[7] == 4. && p[2] >= 16. && p[5] == 0.);
            if has_idle_rich {
                missed.unexploited_rich_ticks[idx] += 15;
            }
        }

        if s[2] != 0. {
            println!(
                "END tick={} ({:.1}s) outcome={:?} hash={:#018x}",
                s[30] as u32,
                s[30] / 30.0,
                Outcome::classify(s[2], e[2]),
                canonical_view_hash(&w),
            );
            println!(
                "  US:  food=({},{}) broods={} n={} settled={} lost={} | empty_trips={} first_empty={:?} idle_rich_ticks={}",
                s[3] as u32,
                s[4] as u32,
                s[7] as u32,
                s[9] as u32,
                s[553] == 3.,
                s[559] as u32,
                missed.empty_trips[0],
                missed.first_empty_trip[0],
                missed.unexploited_rich_ticks[0],
            );
            println!(
                "  RED: food=({},{}) broods={} n={} settled={} lost={} | empty_trips={} first_empty={:?} retreat_tick={:?} idle_rich_ticks={}",
                e[3] as u32,
                e[4] as u32,
                e[7] as u32,
                e[9] as u32,
                e[553] == 3.,
                e[559] as u32,
                missed.empty_trips[1],
                missed.first_empty_trip[1],
                missed.first_retreat_tick[1],
                missed.unexploited_rich_ticks[1],
            );
            if print_tape {
                println!("--- REPRODUCIBLE COMMAND TAPE (len={}) ---", tape.len());
                for (t, us, them) in &tape {
                    println!("  tick={t:4} us={us:?} red={them:?}");
                }
            }
            return;
        }

        let us = policy::decide(&s, tick, policy);
        let them = first_sweep::decide(&e, tick, wide);
        if us != WAIT || them != WAIT {
            tape.push((tick, us, them));
        }

        // Print player's filtered view separately from omniscient observer diagnostics.
        let notable_us = us.2 >= 33 || (us != WAIT && tick <= 360);
        let notable_red = them.2 >= 33;
        let notable_red_visible = s[33] > 0. && tick % 180 == 0;
        let phase_change = tick % 300 == 0 || s[553] == 4. || e[553] == 4.;
        let should_log = notable_us || notable_red || notable_red_visible || phase_change;

        let (left, right) = if seat == 0 { (us, them) } else { (them, us) };
        w.step_pair(left, right);
        let s_after = w.view(seat);
        let e_after = w.view(1 - seat);

        if should_log {
            let mut live_patches = Vec::new();
            let mut last_known_patches = Vec::new();
            for (i, p) in s[40..296].as_chunks::<16>().0.iter().enumerate() {
                if p[4] == 0. || p[2] <= 0. {
                    continue;
                }
                let entry = format!(
                    "s{i}@({},{})k{}={}/{}",
                    p[0] as i32, p[1] as i32, p[10] as i32, p[2] as i32, p[5] as i32
                );
                if p[11] != 0. {
                    live_patches.push(entry);
                } else {
                    last_known_patches.push(entry);
                }
            }
            let us_effect = order_effect(us, &s, &s_after);
            let red_effect = order_effect(them, &e, &e_after);
            println!(
                "[PLAYER]   t={:4} ({:5.1}s) | food=({:2},{:2}) br={} nurs={} n={:2} free={} ph={} vis_red={} cmd={:?}{} | live=[{}] | last_known=[{}]",
                tick,
                f64::from(tick) / 30.0,
                s[3] as u32,
                s[4] as u32,
                s[7] as u32,
                s[12] as u32,
                s[9] as u32,
                s[24] as u32,
                s[553] as u32,
                s[33] as u32,
                us,
                us_effect,
                live_patches.join(" "),
                last_known_patches.join(" "),
            );
            println!(
                "[OBSERVER] t={:4} ({:5.1}s) | RED food=({:2},{:2}) br={} nurs={} ph={} lost={} vis_us={} convoy_vis={} convoy_last=({},({},{})@{:.1}s) cmd={:?}{}",
                tick,
                f64::from(tick) / 30.0,
                e[3] as u32,
                e[4] as u32,
                e[7] as u32,
                e[12] as u32,
                e[553] as u32,
                e[559] as u32,
                e[33] as u32,
                e[565] as u32,
                e[568] as u32,
                e[569] as i32,
                e[570] as i32,
                e[571],
                them,
                red_effect,
            );
        }

        for _ in 1..15 {
            w.step_pair(WAIT, WAIT);
        }
    }
}

fn find_notable_traces() {
    // 1. Find a held-out failure for StripCentralFruit where BOTH our failure is clear
    //    (e.g. lost planter race / missed timing) AND Red has a recognizable missed opportunity.
    let mut failure_with_red_miss = None;
    let mut biggest_red_miss_win = None;

    for seed in HELD_START..HELD_START + HELD_COUNT {
        for seat in 0..2 {
            let (summary, _) = play_match(seed, seat, Policy::StripCentralFruit);
            if summary.outcome.is_loss()
                && summary.opp_attempts_lost > 0
                && failure_with_red_miss.is_none()
            {
                failure_with_red_miss = Some((seed, seat));
            }
            if summary.outcome.is_win()
                && summary.opp_attempts_lost > 0
                && biggest_red_miss_win.is_none()
            {
                biggest_red_miss_win = Some((seed, seat));
            }
        }
        if failure_with_red_miss.is_some() && biggest_red_miss_win.is_some() {
            break;
        }
    }

    if let Some((seed, seat)) = failure_with_red_miss {
        println!(
            ">>> TRACE 1: First held-out loss with opp_attempts_lost > 0 (not globally ranked) <<<"
        );
        trace_match(seed, seat, Policy::StripCentralFruit, true);
    }
    if let Some((seed, seat)) = biggest_red_miss_win {
        println!(
            "\n>>> TRACE 2: First held-out win with opp_attempts_lost > 0 (not globally ranked) <<<"
        );
        trace_match(seed, seat, Policy::StripCentralFruit, false);
    }
}

fn order_effect(cmd: Cmd, before: &[f32], after: &[f32]) -> &'static str {
    match cmd.2 {
        33 => {
            if before[12] == 0. && after[12] > 0. {
                " [BROOD_STARTED]"
            } else {
                " [BROOD_IGNORED]"
            }
        }
        34 | 35 => {
            if before[553] == 0. && after[553] > 0. {
                " [FOUND_STARTED]"
            } else {
                " [FOUND_IGNORED]"
            }
        }
        _ => "",
    }
}

fn main() {
    let mode = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "pilot".to_string());
    match mode.as_str() {
        "pilot" => {
            evaluate_range(
                Competitor::RivalMasked05s,
                PILOT_START,
                PILOT_COUNT,
                "pilot",
            );
            evaluate_range(Competitor::RivalMasked2s, PILOT_START, PILOT_COUNT, "pilot");
            for policy in Policy::ALL {
                evaluate_range(
                    Competitor::Simple(policy),
                    PILOT_START,
                    PILOT_COUNT,
                    "pilot",
                );
            }
        }
        "held" => {
            evaluate_range(Competitor::RivalMasked05s, HELD_START, HELD_COUNT, "held");
            evaluate_range(Competitor::RivalMasked2s, HELD_START, HELD_COUNT, "held");
            for policy in Policy::ALL {
                evaluate_range(Competitor::Simple(policy), HELD_START, HELD_COUNT, "held");
            }
        }
        "sym" => {
            evaluate_range(
                Competitor::Simple(Policy::StripCentralFruit),
                SYM_START,
                SYM_COUNT,
                "sym_new",
            );
            evaluate_range(
                Competitor::StripCentralFruitSym,
                SYM_START,
                SYM_COUNT,
                "sym_new",
            );
        }
        "trace" => find_notable_traces(),
        other => panic!("unknown mode {other}; use pilot, held, sym, or trace"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pilot_and_held_ranges_are_disjoint_from_each_other_and_history() {
        const {
            assert!(
                PILOT_START + PILOT_COUNT <= HELD_START || HELD_START + HELD_COUNT <= PILOT_START
            );
            assert!(HELD_START + HELD_COUNT <= SYM_START || SYM_START + SYM_COUNT <= HELD_START);
            assert!(HELD_COUNT >= 256);
            assert!(SYM_COUNT >= 256);
            // Disjoint from 0..=4095, 8064..=8127, 10000..=60031, 82000..=97511.
            assert!(PILOT_START >= 100_000);
            assert!(HELD_START >= 100_000);
            assert!(SYM_START >= 100_000);
        }
    }

    #[test]
    fn observation_poisoning_against_live_world_state() {
        // 1. Changing hidden rival home row & unseen ants leaves filtered view and decision identical.
        // 2. Poisoning every masked enemy slot (enemy nest, visible enemies, patch traffic,
        //    convoy reports, enemy planter ownership tag) across live states yields identical commands.
        let seed = PILOT_START + 3;
        for seat in 0..2 {
            let base = World::placed_skirmish(seed, [false, false]);
            let alt_enemy_home = World::placed_skirmish(seed, [seat == 1, seat == 0]);
            let v_base = base.view(seat);
            let v_alt = alt_enemy_home.view(seat);
            assert_eq!(v_base, v_alt);

            let mut poisoned = v_base.clone();
            poisoned[31..33].copy_from_slice(&[2999., 1700.]);
            poisoned[33] = 6.;
            for i in 0..16 {
                poisoned[40 + 16 * i + 13] = 4.;
            }
            poisoned[424..431].copy_from_slice(&[1800., 1200., 0., 2., -1., 1., 1.]);
            poisoned[565..572].copy_from_slice(&[2., 1800., 840., 1., 1800., 840., 2.]);
            poisoned[576..583].copy_from_slice(&[1., 1800., 840., 2., 1., 5., 1.]);
            for policy in Policy::ALL {
                for tick in [0, 60, 180] {
                    assert_eq!(
                        policy::decide(&v_base, tick, policy),
                        policy::decide(&poisoned, tick, policy)
                    );
                }
            }
        }
    }

    #[test]
    fn cadence_cap_and_seat_rotation_symmetry() {
        for seed in [PILOT_START, PILOT_START + 7] {
            let world = World::placed_skirmish(seed, [false, true]);
            let left = world.view(0);
            let right = world.view(1);
            for policy in Policy::ALL {
                let (lx, ly, la) = policy::decide(&left, 0, policy);
                let (rx, ry, ra) = policy::decide(&right, 0, policy);
                assert_eq!(la, ra);
                if la == 0 && lx >= 0 {
                    assert_eq!((3600 - lx, 2400 - ly), (rx, ry));
                }
            }
        }
    }

    #[test]
    fn command_tape_reproduces_exact_outcome_and_hash() {
        let seed = HELD_START + 5;
        for policy in Policy::ALL {
            let (summary, tape) = play_match(seed, 0, policy);
            for &(tick, us, _) in &tape {
                if us != WAIT {
                    assert!(
                        tick.is_multiple_of(policy::ORDER_INTERVAL_TICKS),
                        "order at tick {tick} violated 2s cadence"
                    );
                }
            }
            let (outcome, end_tick, hash) = replay_tape(seed, 0, &tape);
            assert_eq!(outcome, summary.outcome);
            assert_eq!(end_tick, summary.end_tick);
            assert_eq!(hash, summary.state_hash);
        }
    }

    #[test]
    fn pinned_seed_120002_command_tape_matches_and_replays() {
        let csv = include_str!("tape_120002.csv");
        let parsed: Tape = csv
            .lines()
            .skip(1)
            .filter(|l| !l.trim().is_empty())
            .map(|line| {
                let cols: Vec<i32> = line.split(',').map(|s| s.parse().unwrap()).collect();
                assert_eq!(cols.len(), 7);
                (
                    cols[0] as u32,
                    (cols[1], cols[2], cols[3] as u32),
                    (cols[4], cols[5], cols[6] as u32),
                )
            })
            .collect();
        assert_eq!(parsed.len(), 161);

        let (summary, live_tape) = play_match(120_002, 0, Policy::StripCentralFruit);
        assert_eq!(live_tape, parsed);
        assert_eq!(summary.outcome, Outcome::LossOpponentFinish);
        assert_eq!(summary.end_tick, 3304);
        assert_eq!(summary.state_hash, 0xa208_ab63_b656_5759);
        assert!(summary.our_settled);
        assert!(!summary.opp_settled);
        assert_eq!(summary.opp_attempts_lost, 1);

        let (outcome, end_tick, hash) = replay_tape(120_002, 0, &parsed);
        assert_eq!(outcome, summary.outcome);
        assert_eq!(end_tick, summary.end_tick);
        assert_eq!(hash, summary.state_hash);
    }
}
