//! Isolated 30 Hz fork fixture. No campaign or yard state is imported.
//! Both sides have one scout at the fork and six stable, local hauler IDs.
//! The idle scout only observes. No score is attached to scout time.
//! Grouping and crack turnbacks are game hypotheses, not biological claims.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Start {
    A,
    B,
    Low,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Arm {
    Crew,
    Waypoint,
    Grouped,
    Escort,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Route {
    Clover,
    Crack,
    Rim,
}
use Route::*;
impl Route {
    fn length(self) -> u32 {
        [30, 75, 105][self as usize]
    }
    fn source(self, seat: usize) -> usize {
        match self {
            Clover => seat,
            Crack => 2,
            Rim => 3,
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Order {
    pub count: usize,
    pub route: Route,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum State {
    Home,
    Nursing,
    Approach,
    Waiting,
    Out,
    Back,
    Return,
}
use State::*;
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Worker {
    pub id: usize,
    pub route: Route,
    pub state: State,
    pub left: u32,
    pub cargo: u32,
    pub pending: Option<Route>,
    arrived: u32,
    group: bool,
    spent: bool,
}
impl Worker {
    fn enter(&mut self, route: Route) {
        self.route = route;
        self.state = Out;
        self.left = route.length();
        // A fallback via clover must preserve orders for the next trip.
        if self.pending.is_none() {
            self.group = false;
        }
        self.spent = false;
    }
    fn resume(&mut self) {
        if self.cargo == 0 && self.route != Clover {
            self.enter(Clover);
        } else {
            self.state = Return;
            self.left = 45;
        }
    }
    fn near(&self) -> bool {
        match self.state {
            Approach | Back => self.left < 15,
            Out => self.route.length() - self.left < 15,
            Return => 45 - self.left < 15,
            Waiting => true,
            _ => false,
        }
    }
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Side {
    pub ants: [Worker; 6],
    pub scout: State,
    pub sugar: u32,
    pub protein: u32,
    pub debt: u32,
    pub adults: u32,
    pub nursing: u32,
    pub brood: u32,
    pub starved: u32,
    pub delivered: u32,
    pub first_delivery: u32,
    pub clover: u32,
    pub turns: u32,
    pub busy: u32,
    pub orders: u32,
    pub next_order: u32,
    scout_left: u32,
    scout_route: Route,
    next_dispatch: u32,
    empty: u32,
    paid: u32,
    initial: u32,
}
impl Side {
    fn new(start: Start, ours: bool) -> Self {
        let initial = if ours && start == Start::Low { 5 } else { 14 };
        let ants = std::array::from_fn(|id| {
            let mut w = Worker {
                id,
                route: Clover,
                state: Approach,
                left: if id < 3 { 6 } else { 36 },
                cargo: 0,
                pending: None,
                arrived: 0,
                group: false,
                spent: false,
            };
            if !ours && id < 4 {
                w.enter(if start == Start::B && id != 0 {
                    Rim
                } else {
                    Crack
                });
            }
            w
        });
        Self {
            ants,
            scout: Waiting,
            sugar: initial,
            protein: 6,
            debt: 0,
            adults: 7,
            nursing: 0,
            brood: 0,
            starved: 0,
            delivered: 0,
            first_delivery: 0,
            clover: 0,
            turns: 0,
            busy: 0,
            orders: 0,
            next_order: 0,
            scout_left: 0,
            scout_route: Clover,
            next_dispatch: 0,
            empty: 0,
            paid: 0,
            initial,
        }
    }
    fn available(&self) -> u32 {
        if self.orders >= 2 || self.scout != Waiting {
            u32::MAX
        } else {
            self.next_order
        }
    }
    // Prefer a worker already waiting at the fork, then the next outbound
    // arrival, then idle, returning and committed workers. A pending route
    // never changes a current load or teleports a worker off a branch.
    fn order(&mut self, cmd: Order, arm: Arm, tick: u32) {
        if tick < self.available() || !matches!(cmd.count, 2 | 3 | 6) {
            return;
        }
        let mut ids = [0, 1, 2, 3, 4, 5];
        ids.sort_unstable_by_key(|&i| {
            let w = &self.ants[i];
            let priority = match w.state {
                Waiting => 0,
                Approach => 1,
                Home => 2,
                Return => 3,
                Back => 4,
                Out => 5,
                Nursing => 6,
            };
            (priority, w.left, i)
        });
        self.orders += 1;
        self.next_order = tick + 60;
        // Replacing an incomplete group releases the old wait. Unselected
        // workers retain their own assignments and continue individually.
        for w in &mut self.ants {
            w.group = false;
        }
        for i in ids.into_iter().take(cmd.count) {
            let w = &mut self.ants[i];
            if w.state == Nursing {
                continue;
            }
            w.pending = Some(cmd.route);
            w.group = matches!(arm, Arm::Grouped | Arm::Escort);
        }
        for w in &mut self.ants {
            if w.state == Waiting && !w.group {
                w.enter(w.route);
            }
        }
    }
    fn walk(&mut self, arm: Arm, tick: u32) {
        let adults_during_tick = self.adults;
        // Escort duty ends on reaching the source. The unladen scout
        // still walks back before it can lead another group.
        if arm == Arm::Escort && (self.scout == Out || self.ants.iter().any(|w| w.group)) {
            self.busy += 1;
        }
        if self.scout != Waiting {
            self.scout_left -= 1;
            if self.scout_left == 0 {
                match self.scout {
                    Out => {
                        self.scout = Back;
                        self.scout_left = self.scout_route.length();
                    }
                    Back => self.scout = Waiting,
                    _ => unreachable!(),
                }
            }
        }
        if self.nursing > 0 {
            self.nursing -= 1;
            if self.nursing == 0 {
                self.brood = tick;
                self.adults += 2;
                self.ants
                    .iter_mut()
                    .find(|w| w.state == Nursing)
                    .unwrap()
                    .state = Home;
            }
        }
        for w in &mut self.ants {
            if w.state == Out && w.left == 1 {
                w.arrived = tick;
            }
            w.left = w.left.saturating_sub(1);
            if w.left > 0 {
                continue;
            }
            match w.state {
                Approach => {
                    if arm != Arm::Crew
                        && let Some(r) = w.pending.take()
                    {
                        w.route = r;
                    }
                    if w.group {
                        w.state = Waiting;
                    } else {
                        w.enter(w.route);
                    }
                }
                Back => w.resume(),
                Return => {
                    if w.cargo > 0 {
                        self.sugar += w.cargo;
                        self.delivered += w.cargo;
                        if self.first_delivery == 0 {
                            self.first_delivery = tick;
                        }
                        if w.route == Clover {
                            self.clover += w.cargo;
                        }
                        w.cargo = 0;
                    }
                    if w.spent && w.route != Clover {
                        w.route = Clover;
                        w.spent = false;
                    }
                    w.state = Home;
                }
                _ => {}
            }
        }
        self.debt += adults_during_tick;
        if self.debt >= 600 {
            self.debt -= 600;
            if self.sugar > 0 {
                self.sugar -= 1;
                self.paid += 1;
            }
        }
        if self.protein >= 6
            && self.sugar >= 8
            && let Some(w) = self.ants.iter_mut().find(|w| w.state == Home)
        {
            self.sugar -= 8;
            self.protein -= 6;
            self.nursing = 360;
            w.pending = None;
            w.group = false;
            w.state = Nursing;
        }
        self.empty = if self.sugar == 0 { self.empty + 1 } else { 0 };
        if self.empty >= 360 {
            self.starved = tick;
        }
        if tick >= self.next_dispatch
            && let Some(w) = self
                .ants
                .iter_mut()
                .find(|w| w.state == Home && (!w.spent || w.pending.is_some()))
        {
            if arm == Arm::Crew
                && let Some(route) = w.pending.take()
            {
                w.route = route;
            }
            w.spent = false;
            w.state = Approach;
            w.left = 45;
            self.next_dispatch = tick + 14;
        }
        // Pending workers are excluded immediately if reserved for nursing.
        if self.ants.iter().any(|w| w.group)
            && self.ants.iter().all(|w| !w.group || w.state == Waiting)
        {
            for w in &mut self.ants {
                if w.group {
                    if let Some(route) = w.pending.take() {
                        w.route = route;
                    }
                    w.enter(w.route);
                    if arm == Arm::Escort {
                        self.scout = Out;
                        self.scout_route = w.route;
                        self.scout_left = w.route.length();
                    }
                }
            }
        }
    }
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct View {
    pub tick: u32,
    pub red: [usize; 3],
    pub sugar: u32,
    pub delivered: u32,
    pub orders: u32,
    pub next_order: u32,
    pub stock: [Option<u32>; 3],
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct World {
    pub tick: u32,
    pub sides: [Side; 2],
    pub stock: [u32; 4],
    pub arm: Arm,
    ready: [u32; 4],
    tie: usize,
    turnbacks: bool,
    fork: [[usize; 3]; 2],
}
impl World {
    pub fn new(start: Start, arm: Arm, own: usize, tie: usize, turnbacks: bool) -> Self {
        assert!(own < 2);
        let mut w = Self {
            tick: 0,
            sides: std::array::from_fn(|i| Side::new(start, i == own)),
            stock: [24, 24, 24, 16],
            arm,
            ready: [0; 4],
            tie: tie & 1,
            turnbacks,
            fork: [[0; 3]; 2],
        };
        w.cross();
        w
    }
    // This snapshot includes queues, assignments, clocks and observation
    // history. It is deliberately local to this test, not a campaign save.
    pub fn save(&self) -> Self {
        self.clone()
    }
    pub fn load(saved: &Self) -> Self {
        saved.clone()
    }
    pub fn view(&self, seat: usize) -> View {
        let s = &self.sides[seat];
        let sees = s.scout == Waiting
            || (s.scout == Out && s.scout_route.length() - s.scout_left < 15)
            || (s.scout == Back && s.scout_left < 15)
            || s.ants.iter().any(Worker::near);
        let mut stock = [None; 3];
        for w in &s.ants {
            if (w.state == Out && w.left == 0) || (w.state == Back && w.left == w.route.length()) {
                stock[w.route as usize] = Some(self.stock[w.route.source(seat)]);
            }
        }
        View {
            tick: self.tick,
            red: if sees { self.fork[1 - seat] } else { [0; 3] },
            sugar: s.sugar,
            delivered: s.delivered,
            orders: s.orders,
            next_order: s.available(),
            stock,
        }
    }
    pub fn done(&self) -> bool {
        self.tick >= 900 || self.sides.iter().any(|s| s.starved > 0)
    }
    pub fn outcome(&self, seat: usize) -> i32 {
        let score = |s: &Side| (s.starved == 0, s.brood != 0, s.delivered);
        score(&self.sides[seat]).cmp(&score(&self.sides[1 - seat])) as i32
    }
    pub fn step(&mut self, orders: [Option<Order>; 2]) {
        if self.done() {
            return;
        }
        for (s, cmd) in self.sides.iter_mut().zip(orders) {
            if let Some(c) = cmd {
                s.order(c, self.arm, self.tick);
            }
        }
        self.tick += 1;
        for s in &mut self.sides {
            s.walk(self.arm, self.tick);
        }
        self.cross();
        for site in 0..4 {
            self.pickup(site);
        }
    }
    fn cross(&mut self) {
        self.fork = [[0; 3]; 2];
        for (seat, s) in self.sides.iter().enumerate() {
            for w in &s.ants {
                if w.state == Out && w.near() {
                    self.fork[seat][w.route as usize] += 1;
                }
            }
        }
        if !self.turnbacks {
            return;
        }
        for (seat, s) in self.sides.iter_mut().enumerate() {
            if self.fork[1 - seat][1] < self.fork[seat][1] + 2 {
                continue;
            }
            // The scout contributes no weight to the crossing. If its
            // entire escort turns, it follows them back the distance walked.
            if s.scout == Out && s.scout_route == Crack && Crack.length() - s.scout_left < 15 {
                s.scout_left = Crack.length() - s.scout_left;
                s.scout = if s.scout_left == 0 { Waiting } else { Back };
            }
            for w in &mut s.ants {
                if w.state == Out && w.route == Crack && w.near() {
                    s.turns += 1;
                    w.left = Crack.length() - w.left;
                    w.state = Back;
                    if w.left == 0 {
                        w.resume();
                    }
                }
            }
        }
    }
    fn pickup(&mut self, site: usize) {
        // FIFO by arrival time. Equal arrivals use the pinned priority
        // and then the stable worker ID, independent of traversal order.
        let mut first = None;
        for (seat, s) in self.sides.iter().enumerate() {
            for w in &s.ants {
                if w.state == Out && w.left == 0 && w.route.source(seat) == site {
                    let key = (w.arrived, seat ^ self.tie, w.id);
                    first = Some(first.map_or(key, |old: (u32, usize, usize)| old.min(key)));
                }
            }
        }
        if let Some((_, priority, id)) = first
            && self.tick >= self.ready[site]
            && self.stock[site] > 0
        {
            let w = &mut self.sides[priority ^ self.tie].ants[id];
            w.cargo = self.stock[site].min(if site == 2 { 3 } else { 2 });
            self.stock[site] -= w.cargo;
            self.ready[site] = self.tick + 21;
            w.state = Back;
            w.left = w.route.length();
            w.spent = self.stock[site] == 0;
        }
        if self.stock[site] == 0 {
            for (seat, s) in self.sides.iter_mut().enumerate() {
                for w in &mut s.ants {
                    if w.state == Out && w.left == 0 && w.route.source(seat) == site {
                        w.state = Back;
                        w.left = w.route.length();
                        w.spent = true;
                    }
                }
            }
        }
    }
    pub fn check(&self) {
        let mut cargo = 0;
        let mut delivered = 0;
        for s in &self.sides {
            assert_eq!(s.adults, 7 + 2 * u32::from(s.brood > 0));
            assert_eq!(
                s.ants.iter().filter(|w| w.state == Nursing).count(),
                usize::from(s.nursing > 0)
            );
            assert_eq!(
                s.sugar + s.paid + 8 * u32::from(s.protein == 0),
                s.initial + s.delivered
            );
            assert!(s.debt < 600 && s.orders <= 2);
            for (id, w) in s.ants.iter().enumerate() {
                assert_eq!(w.id, id);
                if w.cargo != 0 {
                    assert!(matches!(w.state, Back | Return));
                }
                cargo += w.cargo;
            }
            delivered += s.delivered;
        }
        assert_eq!(cargo + delivered + self.stock.iter().sum::<u32>(), 88);
    }
}
