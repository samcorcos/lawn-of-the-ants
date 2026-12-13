//! Compare the same scout with and without a founding order, in both seats.
//! All inputs come from the corresponding seat's filtered observation.
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
use engine::{WAIT, World};

#[derive(Clone, Copy, Debug)]
enum Opponent {
    // Same policy, both planter orders unavailable to this seat.
    Consolidate,
    // Original 4th mission policy facing 5th mission goals.
    Previous,
    // Same policy and capabilities. One match reported from each perspective.
    Mirror,
}

#[derive(Default)]
struct Score {
    end: [u32; 6],
    won: [u32; 2],
    sent: u32,
    settled: u32,
    delivered: u32,
}

fn play(seed: u32, seat: usize, period: u32, other: Opponent, score: &mut Score) {
    let mut w = World::planter(seed);
    let mut sent = false;
    let mut tick = 0;
    loop {
        let a = w.view(seat);
        let mut b = w.view(1 - seat);
        if a[2] != 0. {
            let result = a[2] as usize;
            score.end[result] += 1;
            score.won[seat] += u32::from(result == 1);
            score.sent += u32::from(sent);
            score.settled += u32::from(a[553] == 3.);
            score.delivered += a[558] as u32;
            return;
        }
        assert!(tick <= 30 * a[1] as u32, "missing result on seed {seed}");
        match other {
            Opponent::Consolidate => {
                b[582] = 0.;
                b[590] = 0.;
            }
            Opponent::Previous => b[552] = 0.,
            Opponent::Mirror => {}
        }
        let ours = rival::decide(&a, tick);
        let theirs = rival::decide(&b, tick);
        sent |= matches!(ours.2, 34 | 35);
        if seat == 0 {
            w.step_pair(ours, theirs)
        } else {
            w.step_pair(theirs, ours)
        }
        for _ in 1..period {
            w.step_pair(WAIT, WAIT)
        }
        tick += period;
    }
}

fn main() {
    let args = std::env::args().collect::<Vec<_>>();
    let start: u32 = args.get(1).map_or(448, |n| n.parse().unwrap());
    let count: u32 = args.get(2).map_or(64, |n| n.parse().unwrap());
    assert!(count > 0);
    println!(
        "opponent,ticks,left_wins,right_wins,rival_wins,timeouts,starved,draws,sent,settled,forward_food"
    );
    for period in [15, 60] {
        for other in [Opponent::Consolidate, Opponent::Previous, Opponent::Mirror] {
            let mut score = Score::default();
            for seed in start..start + count {
                for seat in 0..2 {
                    play(seed, seat, period, other, &mut score);
                }
            }
            let [left, right] = score.won;
            let [_, _, timeout, starved, loss, draw] = score.end;
            println!(
                "{other:?},{period},{left},{right},{loss},{timeout},{starved},{draw},{},{},{}",
                score.sent, score.settled, score.delivered
            );
        }
    }
}
