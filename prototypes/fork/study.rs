//! Isolated 30-second fork test. Run with --rows for every matched trial.
#[cfg(test)]
mod tests;
mod world;
use Arm::{Crew, Escort, Grouped, Waypoint};
use Route::{Clover, Crack, Rim};
use Start::{A, B, Low};
use world::{Arm, Order, Route, Start, View, World};
const ARMS: [Arm; 4] = [Crew, Waypoint, Grouped, Escort];
const STARTS: [Start; 3] = [A, B, Low];
const SIZES: [usize; 3] = [2, 3, 6];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Plan {
    Stay,
    Send(Route, usize, bool),
    Split(Route, usize, bool),
    Read(usize),
    Hide(usize),
    Flip(usize),
    Repair(usize),
    Respond(usize),
}
use Plan::*;
fn plans() -> Vec<Plan> {
    let mut plans = vec![Stay];
    for wait in [false, true] {
        for route in [Crack, Rim] {
            for n in SIZES {
                plans.extend([Send(route, n, wait), Split(route, n, wait)]);
            }
        }
    }
    for n in SIZES {
        plans.extend([Read(n), Hide(n), Flip(n), Repair(n), Respond(n)]);
    }
    plans
}
fn other(r: Route) -> Route {
    match r {
        Crack => Rim,
        Rim => Crack,
        Clover => unreachable!(),
    }
}
fn crowded(v: &View) -> Route {
    if v.red[1] > v.red[2] { Crack } else { Rim }
}
fn count(v: &View, r: Route) -> usize {
    v.red[if r == Crack { 1 } else { 2 }]
}
#[derive(Default)]
struct Pilot {
    first: Option<Order>,
    wait: bool,
    repair: bool,
    respond: bool,
    contact: Option<u32>,
    initial: Option<u32>,
    change: Option<u32>,
}
impl Pilot {
    fn player(plan: Plan, mut v: View) -> Self {
        if matches!(plan, Hide(_)) {
            v.red = [0; 3];
        }
        let (route, n, wait) = match plan {
            Stay => return Self::default(),
            Send(r, n, w) | Split(r, n, w) => (r, n, w),
            Read(n) | Hide(n) | Respond(n) => (other(crowded(&v)), n, v.sugar < 8),
            Flip(n) | Repair(n) => (crowded(&v), n, v.sugar < 8),
        };
        Self {
            first: Some(Order { route, count: n }),
            wait,
            repair: matches!(plan, Repair(_) | Split(..)),
            respond: matches!(plan, Respond(_)),
            ..Self::default()
        }
    }
    fn step(&mut self, v: &View) -> Option<Order> {
        let first = self.first?;
        if self.initial.is_none() {
            if self.wait && v.delivered == 0 {
                return None;
            }
            self.initial = Some(v.tick);
            return Some(first);
        }
        // Four opening workers have cleared sight after the first 15 ticks.
        // Never infer a counter from its planned dispatch or the rival setting.
        if v.tick >= 15 && count(v, first.route) >= 2 && self.contact.is_none() {
            self.contact = Some(v.tick);
        }
        if self.change.is_none()
            && (self.repair || self.respond && self.contact.is_some())
            && v.tick >= v.next_order
        {
            self.change = Some(v.tick);
            return Some(Order {
                route: other(first.route),
                ..first
            });
        }
        None
    }
    fn red(&mut self, v: &View, match_turn: bool) -> Option<Order> {
        if self.contact.is_none() && v.red[1] + v.red[2] > 0 {
            self.contact = Some(v.tick);
            self.first = Some(Order {
                route: crowded(v),
                count: 2,
            });
        }
        if match_turn && self.first.is_some() && self.initial.is_none() && v.tick >= v.next_order {
            self.initial = Some(v.tick);
            return self.first;
        }
        None
    }
}
#[derive(Clone, Copy, Debug)]
struct Case {
    arm: Arm,
    start: Start,
    seat: usize,
    tie: usize,
    contact: bool, // Turnbacks only. Pickup queues and observations always remain.
    counter: bool,
    plan: Plan,
}
impl Case {
    fn world(self) -> World {
        World::new(self.start, self.arm, self.seat, self.tie, self.contact)
    }
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct ResultRow {
    outcome: i32,
    margin: i32,
    delivered: u32,
    clover: u32,
    first_delivery: u32,
    brood: u32,
    red_brood: u32,
    starved: u32,
    red_starved: u32,
    turns: u32,
    red_turns: u32,
    busy: u32,
    orders: u32,
    red_orders: u32,
    first: Option<u32>,
    saw_turn: Option<u32>,
    counter: Option<u32>,
    saw_reply: Option<u32>,
    change: Option<u32>,
}
fn commands(c: Case, w: &World, us: &mut Pilot, red: &mut Pilot) -> [Option<Order>; 2] {
    let mut cmd = [None; 2];
    cmd[c.seat] = us.step(&w.view(c.seat));
    cmd[1 - c.seat] = red.red(&w.view(1 - c.seat), c.counter);
    cmd
}
fn run(c: Case) -> ResultRow {
    let mut w = c.world();
    let mut us = Pilot::player(c.plan, w.view(c.seat));
    let mut red = Pilot::default();
    let mut reload = None;
    while !w.done() {
        if w.tick == 45 {
            let saved = w.save();
            let copy = World::load(&saved);
            assert_eq!(w, copy);
            reload = Some(copy);
        }
        let cmd = commands(c, &w, &mut us, &mut red);
        w.step(cmd);
        if let Some(copy) = &mut reload {
            copy.step(cmd);
        }
    }
    w.check();
    assert_eq!(w, reload.unwrap());
    let (x, y) = (&w.sides[c.seat], &w.sides[1 - c.seat]);
    assert_eq!(
        x.orders,
        u32::from(us.initial.is_some()) + u32::from(us.change.is_some())
    );
    assert_eq!(y.orders, u32::from(red.initial.is_some()));
    if let (Some(a), Some(b)) = (us.initial, us.change) {
        assert!(b >= a + 60);
    }
    if us.wait {
        assert_eq!(us.initial, Some(111));
    }
    let row = ResultRow {
        outcome: w.outcome(c.seat),
        margin: x.delivered as i32 - y.delivered as i32,
        delivered: x.delivered,
        clover: x.clover,
        first_delivery: x.first_delivery,
        brood: x.brood,
        red_brood: y.brood,
        starved: x.starved,
        red_starved: y.starved,
        turns: x.turns,
        red_turns: y.turns,
        busy: x.busy,
        orders: x.orders,
        red_orders: y.orders,
        first: us.initial,
        saw_turn: red.contact,
        counter: red.initial,
        saw_reply: us.contact,
        change: us.change,
    };
    if x.starved == 0 && y.starved == 0 {
        let expected = (x.brood != 0).cmp(&(y.brood != 0)).then(row.margin.cmp(&0)) as i32;
        assert_eq!(row.outcome, expected);
    }
    row
}
// Equal views and player decisions until branch contact. Compare the realms
// before a hidden diversion has physically reached the fork.
fn visibility() {
    for arm in ARMS {
        for seat in 0..2 {
            for tie in 0..2 {
                for start in STARTS {
                    let mut a = World::new(start, arm, seat, tie, true);
                    let mut b = World::new(start, arm, seat, tie, true);
                    let mut p = Pilot::player(Respond(3), a.view(seat));
                    let mut q = Pilot::player(Respond(3), b.view(seat));
                    let mut ra = Pilot::default();
                    let mut rb = Pilot::default();
                    for _ in 0..36 {
                        let v = a.view(seat);
                        let u = b.view(seat);
                        assert_eq!(v, u);
                        let x = p.step(&v);
                        let y = q.step(&u);
                        assert_eq!(x, y);
                        let mut cmd = [None; 2];
                        cmd[seat] = x;
                        cmd[1 - seat] = ra.red(&a.view(1 - seat), false);
                        a.step(cmd);
                        cmd[1 - seat] = rb.red(&b.view(1 - seat), true);
                        b.step(cmd);
                    }
                    if arm == Waypoint && start != Low {
                        assert_eq!(rb.initial, Some(6));
                    }
                }
                let mut a = World::new(A, arm, seat, tie, true).view(seat);
                let mut b = World::new(B, arm, seat, tie, true).view(seat);
                assert_ne!(a.red, b.red);
                let mut p = Pilot::player(Hide(3), a.clone());
                let mut q = Pilot::player(Hide(3), b.clone());
                a.red = [0; 3];
                b.red = [0; 3];
                assert_eq!(a, b);
                assert_eq!(p.step(&a), q.step(&b));
            }
        }
    }
}
type Panel = [ResultRow; 4];
fn wins(rows: &Panel) -> bool {
    rows.iter().all(|x| x.outcome == 1)
}
fn loses(rows: &Panel) -> bool {
    rows.iter().all(|x| x.outcome == -1)
}
fn flip(before: &Panel, after: &Panel) -> bool {
    loses(before) && wins(after)
}
#[derive(Default)]
struct Score {
    w: u32,
    d: u32,
    l: u32,
    pairs: u32,
    split: u32,
    seat: u32,
    failed: u32,
    brood_tie: u32,
    starved: u32,
}
impl Score {
    fn add(&mut self, p: &Panel) {
        self.pairs += 1;
        let code = p.map(|r| r.outcome);
        self.split += u32::from(code[0] != code[1] || code[2] != code[3]);
        self.seat += u32::from(code[0] != code[3] || code[1] != code[2]);
        for r in p {
            self.w += u32::from(r.outcome > 0);
            self.d += u32::from(r.outcome == 0);
            self.l += u32::from(r.outcome < 0);
            self.failed += u32::from(r.brood == 0);
            self.brood_tie += u32::from((r.brood == 0) == (r.red_brood == 0));
            self.starved += u32::from(r.starved > 0 || r.red_starved > 0);
        }
    }
}
fn summarize(all: &[(Case, Panel)], contact: bool) {
    let get = |arm, plan, start, counter| {
        &all.iter()
            .find(|(c, _)| {
                c.arm == arm
                    && c.contact == contact
                    && c.start == start
                    && c.counter == counter
                    && c.plan == plan
            })
            .unwrap()
            .1
    };
    let mut total = Score::default();
    for (_, p) in all.iter().filter(|(c, _)| c.contact == contact) {
        total.add(p);
    }
    println!(
        "contact={contact} {} panels W/D/L={}/{}/{} brood_tie={} player_miss={} starved={} priority_flip={} mirrored_diff={}",
        total.pairs,
        total.w,
        total.d,
        total.l,
        total.brood_tie,
        total.failed,
        total.starved,
        total.split,
        total.seat
    );
    for arm in ARMS {
        let mut summary = Score::default();
        let mut wait = [0; 3];
        let mut swap = [0; 2];
        let mut two_step = [0; 2];
        let mut response = [0; 4];
        let mut robust = [0; 4];
        let mut fixed = [0; 4];
        let mut observed = [0; 2];
        let mut red_sent = 0;
        let mut reverse = [0; 4];
        let mut universal = vec![];
        for plan in plans() {
            let mut swept = true;
            let mut tally = Score::default();
            for start in STARTS {
                for counter in [false, true] {
                    let p = get(arm, plan, start, counter);
                    summary.add(p);
                    tally.add(p);
                    swept &= wins(p);
                    for (i, old) in ARMS.into_iter().enumerate() {
                        let q = get(old, plan, start, counter);
                        if p.iter().zip(q).all(|(a, b)| a.orders <= b.orders) {
                            robust[i] += u32::from(flip(q, p));
                            if matches!(plan, Send(..) | Split(..) | Stay) {
                                fixed[i] += u32::from(flip(q, p));
                            }
                        }
                        if p.iter().zip(q).all(|(a, b)| b.orders <= a.orders) {
                            reverse[i] += u32::from(flip(p, q));
                        }
                    }
                    match plan {
                        Send(r, n, true) if start == Low => {
                            let now = get(arm, Send(r, n, false), start, counter);
                            let k = if flip(now, p) {
                                0
                            } else if flip(p, now) {
                                1
                            } else {
                                2
                            };
                            wait[k] += 1;
                        }
                        Send(Crack, n, w) if start == A => {
                            let a_rim = get(arm, Send(Rim, n, w), A, counter);
                            let b_rim = get(arm, Send(Rim, n, w), B, counter);
                            let b = get(arm, plan, B, counter);
                            if flip(p, a_rim) && flip(b_rim, b) {
                                swap[0] += 1;
                            }
                            if flip(a_rim, p) && flip(b, b_rim) {
                                swap[1] += 1;
                            }
                        }
                        Split(Crack, n, w) if start == A => {
                            let a_rim = get(arm, Split(Rim, n, w), A, counter);
                            let b_rim = get(arm, Split(Rim, n, w), B, counter);
                            let b = get(arm, plan, B, counter);
                            two_step[0] += u32::from(flip(p, a_rim) && flip(b_rim, b));
                            two_step[1] += u32::from(flip(a_rim, p) && flip(b, b_rim));
                        }
                        Repair(n) => {
                            let q = get(arm, Flip(n), start, counter);
                            response[0] += u32::from(flip(q, p));
                            response[1] += u32::from(flip(p, q));
                        }
                        Respond(n) => {
                            let q = get(arm, Read(n), start, counter);
                            observed[usize::from(counter)] +=
                                p.iter().map(|r| u32::from(r.change.is_some())).sum::<u32>();
                            red_sent += p
                                .iter()
                                .map(|r| u32::from(r.counter.is_some()))
                                .sum::<u32>();
                            response[2] += u32::from(flip(q, p));
                            response[3] += u32::from(flip(p, q));
                        }
                        _ => {}
                    }
                }
            }
            if swept {
                universal.push(plan);
            }
            if contact
                || matches!(
                    plan,
                    Read(3) | Hide(3) | Respond(3) | Split(Crack, 3, false)
                )
            {
                print!(" {arm:?} {plan:?} {}/{}/{} ", tally.w, tally.d, tally.l);
                for counter in [false, true] {
                    for start in STARTS {
                        let p = get(arm, plan, start, counter);
                        print!("{:+}/{:+} ", p[0].margin, p[1].margin);
                    }
                }
                println!();
            }
        }
        println!(
            "{arm:?} totals={}/{}/{} A-low wait +/-/other={wait:?} A/B swap pred/opp={swap:?} fixed splits={two_step:?} correction then response +/-={response:?} gain vs C/W/G/E={robust:?} fixed={fixed:?} reverse={reverse:?} response_hold_counter={observed:?} red_sent={red_sent} universal={universal:?}",
            summary.w, summary.d, summary.l
        );
    }
}
fn main() {
    println!(
        "Each plan: W/D/L then sugar margins by pickup priority for hold A/B/Low, match A/B/Low. true in Send/Split waits for first delivery. contact enables turnbacks."
    );
    visibility();
    let raw = std::env::args().any(|v| v == "--rows");
    let mut all = vec![];
    for contact in [true, false] {
        for arm in ARMS {
            for start in STARTS {
                for counter in [false, true] {
                    for plan in plans() {
                        let base = Case {
                            arm,
                            start,
                            seat: 0,
                            tie: 0,
                            contact,
                            counter,
                            plan,
                        };
                        let panel: Panel = std::array::from_fn(|i| {
                            let c = Case {
                                seat: i / 2,
                                tie: i % 2,
                                ..base
                            };
                            let r = run(c);
                            if raw
                                || (contact
                                    && counter
                                    && start == A
                                    && i == 0
                                    && plan == Split(Crack, 3, false))
                            {
                                println!("{c:?} {r:?}");
                            }
                            r
                        });
                        assert_eq!(panel[0], panel[3]);
                        assert_eq!(panel[1], panel[2]);
                        all.push((base, panel));
                    }
                }
            }
        }
    }
    for contact in [true, false] {
        summarize(&all, contact);
    }
}
