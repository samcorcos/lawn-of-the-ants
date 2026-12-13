//! Discovery and seat audit for the live roaming skirmish. See roaming_study.md.
#[cfg(not(skirmish))]
compile_error!("Use --cfg skirmish to match the standalone game.");
#[allow(dead_code)]
mod engine;
mod fog;
mod layout;
mod rival;
mod skirmish_ai;

use engine::{Cmd, WAIT, World};

#[derive(Default)]
struct Sight {
    ant: Option<u32>,
    range: Option<i32>,
    nest: Option<u32>,
    entrance_range: Option<i32>,
}

impl Sight {
    fn observe(&mut self, s: &[f32]) {
        let tick = s[30] as u32;
        if s[33] > 0. && self.ant.is_none() {
            self.ant = Some(tick);
            self.range = s[424..552]
                .as_chunks::<8>()
                .0
                .iter()
                .filter(|a| a[6] == 1.)
                .map(|a| {
                    assert_ne!(a[5], 3.);
                    assert_eq!(a[4], -1.);
                    ((s[296] - a[0]).hypot(s[297] - a[1])).round() as i32
                })
                .min();
            assert!(self.range.is_some());
        }
        if s[31] >= 0. && self.nest.is_none() {
            let cell = 704 + (s[31] / 37.5) as usize + 96 * (s[32] / 37.5) as usize;
            assert_eq!(s[cell], 2., "entrance first reported out of sight");
            self.nest = Some(tick);
            self.entrance_range = Some((s[296] - s[31]).hypot(s[297] - s[32]).round() as i32);
        }
    }

    fn row(
        &self,
        seed: u32,
        seat: usize,
        mode: &str,
        s: &[f32],
        opposite_y: i32,
        turn: Option<u32>,
    ) {
        let ticks = |t: Option<u32>| t.map_or(-1, |v| v as i32);
        println!(
            "{seed},{seat},{mode},{},{opposite_y},{},{},{},{},{},{},{}",
            s[28],
            ticks(self.ant),
            self.range.unwrap_or(-1),
            ticks(self.nest),
            self.entrance_range.unwrap_or(-1),
            ticks(turn),
            s[2],
            s[30]
        );
    }
}

// Search one's own latitude first. In the watch run, instead follow
// the first currently visible rival at the fork, if one is visible.
fn sweep(s: &[f32], tick: u32, watch: bool, turn: &mut Option<u32>) -> Cmd {
    let x = 3600 - s[27] as i32;
    let y = s[28] as i32;
    let opposite = 2400 - y;
    match tick {
        0 => return (1800, 1200, 0),
        240 if watch => {
            if let Some(a) = s[424..552].as_chunks::<8>().0.iter().find(|a| a[6] == 1.)
                && (a[1] - opposite as f32).abs() < (a[1] - y as f32).abs()
            {
                *turn = Some(tick);
            }
        }
        240 | 480 => (),
        _ => return WAIT,
    }
    let same = if tick == 480 {
        turn.is_some()
    } else {
        turn.is_none()
    };
    (x, if same { y } else { opposite }, 0)
}

fn race(seed: u32, probe: Option<(usize, bool)>) {
    let mut world = World::skirmish(seed);
    let mut sight = [Sight::default(), Sight::default()];
    let mut turn = None;
    // Sample the actual filtered views every tick, including the first and last.
    for tick in 0..=9000 {
        let views = [world.view(0), world.view(1)];
        for i in 0..2 {
            if tick == 0 {
                assert_eq!(views[i][31..34], [-1., -1., 0.]);
                assert!(views[i][424..552].iter().all(|&x| x == 0.));
            }
            sight[i].observe(&views[i]);
        }
        if views[0][2] != 0. || probe.is_some() && tick == 720 {
            for i in 0..2 {
                // Only the postgame report joins the two seats.
                let mode = match probe {
                    None => "mirror",
                    Some((seat, _)) if i != seat => continue,
                    Some((_, true)) => "watch",
                    _ => "blind",
                };
                sight[i].row(seed, i, mode, &views[i], views[1 - i][28] as i32, turn);
            }
            return;
        }
        let mut cmd = [WAIT; 2];
        if tick % 15 == 0 {
            for i in 0..2 {
                cmd[i] = match probe {
                    Some((seat, watch)) if i == seat => sweep(&views[i], tick, watch, &mut turn),
                    _ => skirmish_ai::decide(&views[i], tick),
                }
            }
        }
        world.step_pair(cmd[0], cmd[1]);
    }
    panic!("race did not end");
}

fn main() {
    println!("seed,seat,mode,home_y,other_y,ant,range,nest,entrance_range,turn,result,end");
    for seed in 81000..81512 {
        race(seed, None);
        for seat in 0..2 {
            race(seed, Some((seat, false)));
            race(seed, Some((seat, true)));
        }
    }
}

#[cfg(test)]
#[test]
fn only_a_live_contact_changes_the_search_order() {
    let mut s = World::skirmish(81000).view(0);
    let x = 3600 - s[27] as i32;
    let y = s[28] as i32;
    s[425] = (2400 - y) as f32;
    let mut turn = None;
    assert_eq!(sweep(&s, 240, true, &mut turn), (x, y, 0));
    s[430] = 1.;
    assert_eq!(sweep(&s, 240, false, &mut turn), (x, y, 0));
    assert_eq!(turn, None);
    assert_eq!(sweep(&s, 240, true, &mut turn), (x, 2400 - y, 0));
    assert_eq!(turn, Some(240));
    assert_eq!(sweep(&s, 480, true, &mut turn), (x, y, 0));
}
