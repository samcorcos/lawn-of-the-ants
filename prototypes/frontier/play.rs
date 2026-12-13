//! Single-threaded browser ABI for the unmodified frontier experiment.
//! Copy snapshot()..snapshot()+size() before the next call that mutates state.
use frontier::{
    Cmd, Mask, Order, Pixel, View, World,
    policy::{Plan, Policy},
    vision::Sight,
};
use std::{cell::RefCell, fmt::Write};

const HANDOFF: u32 = 720;
const SOUTH: Plan = Plan::Fixed {
    parties: [6, 0, 0],
    sites: [2, 1, 0],
    provision_first: true,
};

fn command(kind: i32, a: i32, b: i32) -> Cmd {
    match (kind, a, b) {
        (1, 0..=3599, 0..=2399) => Cmd::Scout((a, b)),
        (2, 0..=15, 0) => Cmd::Add(a as usize),
        (3, 0..=15, 0) => Cmd::Remove(a as usize),
        (4, 1..=63, 0..=2) => Cmd::Deploy(a as u8, b as usize),
        (5, 1..=63, 0) => Cmd::Return(a as u8),
        (6, 0..=2, 0) => Cmd::Start(a as usize),
        _ => Cmd::Wait,
    }
}

struct Session {
    world: World,
    rival: Policy,
    rival_sight: Mask,
    move_to_center: bool,
    result: Option<i8>,
    fog: [u8; 96 * 64],
    red_nest: Option<Pixel>,
    json: String,
}

impl Session {
    fn new(map: u32, d: i32, rival: i32, opening: i32) -> Self {
        let preset = opening == 1 && matches!(rival, 0 | 1 | 4..=8);
        let plan = match rival {
            2 => Plan::Mobile,
            3 => Plan::Parked,
            _ => Plan::Fixed {
                parties: [if rival == 1 { 6 } else { 5 }, 0, 0],
                sites: [0, 1, 2],
                provision_first: false,
            },
        };
        let d = if !preset && matches!(d, 560 | 760) {
            d
        } else {
            360
        };
        let mut s = Self {
            world: World::new(if preset { 5 } else { map }, d, false, true),
            rival: Policy::new(plan),
            move_to_center: rival == 8,
            rival_sight: if matches!(plan, Plan::Fixed { .. }) {
                Mask::Blind
            } else {
                Mask::Live
            },
            result: None,
            fog: [0; 96 * 64],
            red_nest: None,
            json: String::with_capacity(16384),
        };
        s.observe();
        if preset {
            let mut opening = Policy::new(SOUTH);
            for t in 0..HANDOFF {
                // Before contact, some opponents commit to another shelter.
                // This is a fixed choice, independent of the human's orders.
                if t == 240 && matches!(rival, 4..=7) {
                    s.rival = Policy::new(Plan::Fixed {
                        parties: match rival {
                            4 => [5, 0, 0],
                            5 => [2, 2, 2],
                            _ => [2, 4, 0],
                        },
                        sites: if matches!(rival, 4 | 7) {
                            [1, 0, 2]
                        } else {
                            [0, 1, 2]
                        },
                        provision_first: false,
                    });
                }
                let cmd = if t.is_multiple_of(60) {
                    opening.decide(&s.world.view(0, Mask::Blind))
                } else {
                    Cmd::Wait
                };
                s.advance(cmd);
            }
        }
        s
    }
    fn advance(&mut self, cmd: Cmd) {
        if self.result.is_some() {
            return;
        }
        // Like the opening variants this switch is fixed at field creation.
        // No player input, hidden resource or position triggers it.
        if self.move_to_center && self.world.tick == 840 {
            self.rival = Policy::new(Plan::Fixed {
                parties: [5, 0, 0],
                sites: [1, 0, 2],
                provision_first: false,
            });
        }
        let orders = if self.world.tick.is_multiple_of(60) {
            [
                cmd,
                self.rival.decide(&self.world.view(1, self.rival_sight)),
            ]
        } else {
            [Cmd::Wait; 2]
        };
        self.result = self.world.step(orders);
        self.observe();
    }
    fn observe(&mut self) {
        let v = self.world.view(0, Mask::Live);
        // Idle food workers rest at home, inside its larger sight disc.
        // The nursery hides nurses from surface sight in both directions.
        let sight = Sight::new(
            v.home,
            v.scout,
            std::array::from_fn(|i| (!v.nurse.contains(&(i as u8 + 1))).then_some(v.workers[i])),
        );
        sight.update_fog(&mut self.fog);
        // Replays may advance many ticks between snapshots. Remember the
        // fixed entrance on the first sighting, even without a frame draw.
        if self.red_nest.is_none() {
            self.red_nest = self.world.visible_enemy_nest(0, Mask::Live);
        }
    }
    fn encode(&mut self) -> *const u8 {
        self.json.clear();
        write_snapshot(
            &mut self.json,
            &self.world.view(0, Mask::Live),
            self.result,
            &self.fog,
            self.red_nest,
        )
        .unwrap();
        if let Some([a, b]) = self.world.final_starvation() {
            let [n, c, s] = self.world.nursery.ticks[1];
            self.json.pop();
            write!(
                &mut self.json,
                r#","final":{{"red":[{n},{c},{s}],"starved":[{a},{b}]}}}}"#
            )
            .unwrap();
        }
        self.json.as_ptr()
    }
}

// Only the player's filtered view is available to the serializer.
fn write_snapshot(
    out: &mut String,
    v: &View,
    result: Option<i8>,
    fog: &[u8],
    red_nest: Option<Pixel>,
) -> std::fmt::Result {
    let (hx, hy) = v.home;
    let (sx, sy) = v.scout;
    let [sugar, protein] = v.food;
    write!(out, r#"{{"tick":{},"result":"#, v.tick)?;
    match result {
        Some(r) => write!(out, "{r}")?,
        None => out.push_str("null"),
    }
    write!(
        out,
        r#","home":[{hx},{hy}],"scout":[{sx},{sy}],"busy":{},"returning":{},"cargo":{},"food":[{sugar},{protein}],"workers":["#,
        v.scout_busy, v.scout_returning, v.scout_loaded
    )?;
    for (i, (x, y)) in v.workers.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        let order = match v.orders[i] {
            Order::Food => 0,
            Order::Returning => 1,
            Order::Site(j) => j + 2,
        };
        write!(
            out,
            r#"{{"x":{x},"y":{y},"loaded":{},"order":{order}}}"#,
            v.loaded[i]
        )?;
    }
    out.push_str(r#"],"patches":["#);
    for (i, p) in v.patches.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        if let Some(p) = p {
            let (x, y) = p.pos;
            write!(
                out,
                r#"{{"x":{x},"y":{y},"kind":{},"stock":{},"last":{},"target":{}}}"#,
                p.kind, p.stock, p.last, v.targets[i]
            )?;
        } else {
            out.push_str("null");
        }
    }
    out.push_str(r#"],"sites":["#);
    for (i, (x, y)) in v.sites.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        if v.charted[i] {
            write!(
                out,
                r#"{{"x":{x},"y":{y},"visible":{},"residents":{},"paid":{},"ticks":{},"nurse":{}}}"#,
                v.visible[i], v.residents[i], v.paid[i], v.ticks[i], v.nurse[i]
            )?;
        } else {
            out.push_str("null");
        }
    }
    out.push_str(r#"],"enemy":["#);
    for (i, p) in v.enemy.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        if let Some((x, y)) = p {
            write!(out, "[{x},{y}]")?;
        } else {
            out.push_str("null");
        }
    }
    out.push_str(r#"],"redNest":"#);
    if let Some((x, y)) = red_nest {
        write!(out, "[{x},{y}]")?;
    } else {
        out.push_str("null");
    }
    let visible =
        red_nest.is_some_and(|(x, y)| fog[((y * 2 / 75) * 96 + x * 2 / 75) as usize] == 2);
    write!(out, r#","redNestVisible":{visible},"fog":["#)?;
    for (i, &c) in fog.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push(char::from(b'0' + c));
    }
    out.push_str("]}");
    Ok(())
}

thread_local! {
    static GAME: RefCell<Session> = RefCell::new(Session::new(5,360,0,0));
}
#[unsafe(no_mangle)]
pub extern "C" fn new_game(map: u32, d: i32, rival: i32, opening: i32) {
    GAME.with_borrow_mut(|s| *s = Session::new(map, d, rival, opening));
}
#[unsafe(no_mangle)]
pub extern "C" fn step(kind: i32, a: i32, b: i32) {
    GAME.with_borrow_mut(|s| s.advance(command(kind, a, b)));
}
#[unsafe(no_mangle)]
pub extern "C" fn snapshot() -> *const u8 {
    GAME.with_borrow_mut(Session::encode)
}
#[unsafe(no_mangle)]
pub extern "C" fn size() -> usize {
    GAME.with_borrow(|s| s.json.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_parameters_and_off_cadence_orders_wait() {
        for k in 0..=7 {
            for a in [i32::MIN, -1, i32::MAX] {
                assert_eq!(command(k, a, 0), Cmd::Wait);
            }
            for b in [-1, i32::MAX] {
                assert_eq!(command(k, 1, b), Cmd::Wait);
            }
        }
        for (k, a, b) in [
            (1, 3600, 0),
            (1, 0, 2400),
            (2, 16, 0),
            (3, 16, 0),
            (4, 64, 0),
            (4, 63, 3),
            (5, 0, 0),
            (6, 3, 0),
        ] {
            assert_eq!(command(k, a, b), Cmd::Wait);
        }
        let mut s = Session::new(5, -1, -1, 0);
        s.advance(Cmd::Wait);
        s.advance(Cmd::Scout((100, 100)));
        assert_eq!(s.world.tick, 2);
        assert!(!s.world.view(0, Mask::Live).scout_busy);
    }

    fn args(c: Cmd) -> [i32; 3] {
        match c {
            Cmd::Wait => [0, 0, 0],
            Cmd::Scout((x, y)) => [1, x, y],
            Cmd::Add(i) => [2, i as i32, 0],
            Cmd::Remove(i) => [3, i as i32, 0],
            Cmd::Deploy(ids, i) => [4, ids as i32, i as i32],
            Cmd::Return(ids) => [5, ids as i32, 0],
            Cmd::Start(i) => [6, i as i32, 0],
        }
    }

    #[test]
    fn both_winning_replays_share_the_preset() {
        let mut wins = [Vec::new(), Vec::new()];
        let mut opening = Vec::new();
        for (rival, tape) in wins.iter_mut().enumerate() {
            let plan = if rival == 0 {
                SOUTH
            } else {
                Plan::Fixed {
                    parties: [3, 3, 0],
                    sites: [0, 2, 1],
                    provision_first: true,
                }
            };
            let mut controller = Policy::new(plan);
            let mut s = Session::new(5, 360, rival as i32, 0);
            while s.result.is_none() {
                let t = s.world.tick;
                if t == HANDOFF {
                    let mut preset = Session::new(0, 760, rival as i32, 1);
                    s.encode();
                    preset.encode();
                    assert_eq!(s.json, preset.json);
                    assert_eq!(
                        s.world.view(0, Mask::Live).enemy[1..]
                            .iter()
                            .flatten()
                            .count(),
                        5 + rival
                    );
                    s = preset;
                }
                let cmd = if t.is_multiple_of(60) {
                    controller.decide(&s.world.view(0, Mask::Blind))
                } else {
                    Cmd::Wait
                };
                let [k, a, b] = args(cmd);
                if k != 0 {
                    let record = [t as i32, k, a, b];
                    if t >= HANDOFF {
                        tape.push(record);
                    } else if rival == 0 {
                        opening.push(record);
                    }
                }
                assert_eq!(command(k, a, b), cmd);
                s.advance(command(k, a, b));
            }
            assert_eq!(s.result, Some(1));
            let t = s.world.tick;
            s.advance(Cmd::Wait);
            assert_eq!(s.world.tick, t);
            println!("rival {rival} win tick {t}");
        }
        println!("opening={opening:?}");
        println!("wins={wins:?}");
    }
}

#[cfg(test)]
mod crossing;
