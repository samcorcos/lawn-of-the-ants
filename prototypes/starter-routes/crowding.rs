//! Headless shared-source experiment for #32. Time is in half seconds.
//! Both colonies see the four routes. Only returning workers report congestion.
const STOCK: [u32; 4] = [72, 24, 24, 24];
const LOAD: [u32; 4] = [3, 2, 2, 2];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Plan {
    Center,
    Spread,
    Quarter, // Pre-plan one outer trip in four.
    // Number of crowded returns required for one recruitment instead of one per return.
    Read(u32),
}
use Plan::*;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
enum Worker {
    #[default]
    Home,
    Out(usize, u32),
    Back(usize, u32, u32, bool),
}
use Worker::*;
#[derive(Debug, Default, PartialEq, Eq)]
struct Results {
    delivered: [u32; 4],
    waited: u32,
    crowded: u32,
    redirected: u32,
}
impl Results {
    fn total(&self) -> u32 {
        self.delivered.iter().sum()
    }
}
struct Colony {
    plan: Plan,
    ants: Vec<Worker>,
    empty: [bool; 4],
    next: usize,
    launches: u32,
    spill: u32,
    report: Results,
}
impl Colony {
    fn new(plan: Plan, n: usize) -> Self {
        Self {
            plan,
            ants: vec![Home; n],
            empty: [false; 4],
            next: 1,
            launches: 0,
            spill: 0,
            report: Results::default(),
        }
    }
    fn home(&mut self, t: u32) {
        for a in &mut self.ants {
            if let Back(site, eta, cargo, crowded) = *a
                && eta == t
            {
                *a = Home;
                self.report.delivered[site] += cargo;
                if cargo == 0 {
                    self.empty[site] = true;
                }
                if site == 0 && crowded && cargo > 0 {
                    self.report.crowded += 1;
                    if let Read(period) = self.plan
                        && !self.report.crowded.is_multiple_of(period)
                    {
                        self.spill += 1;
                    }
                }
            }
        }
    }
    fn launch(&mut self, t: u32, walk: [u32; 4]) {
        let Some(ant) = self.ants.iter_mut().find(|a| **a == Home) else {
            return;
        };
        let flank = (0..3)
            .map(|i| 1 + (self.next - 1 + i) % 3)
            .find(|&i| !self.empty[i]);
        let scheduled = self.plan == Quarter && (self.launches + 1).is_multiple_of(4);
        let dest = if let Some(i) = flank
            && (scheduled || self.plan == Spread || self.spill > 0 || self.empty[0])
        {
            self.next = 1 + i % 3;
            if self.spill > 0 && !self.empty[0] {
                self.spill -= 1;
                self.report.redirected += 1;
            }
            i
        } else if !self.empty[0] {
            0
        } else {
            return;
        };
        self.launches += 1;
        *ant = Out(dest, t + walk[dest]);
    }
}

#[derive(Clone, Copy)]
struct Field {
    walk: [u32; 4],
    spacing: u32,
    workers: usize,
    last: u32,
}
const BASE: Field = Field {
    walk: [6, 9, 10, 11],
    spacing: 1,
    workers: 8,
    last: 40,
};
fn play(field: Field, plans: [Plan; 2], priority: usize) -> [Results; 2] {
    let mut colonies = plans.map(|p| Colony::new(p, field.workers));
    let mut stock = STOCK;
    let mut ready = [0; 4];
    let mut tie = [priority; 4];
    for t in 0..=field.last {
        for c in &mut colonies {
            c.home(t);
            c.launch(t, field.walk);
        }
        for site in 0..4 {
            // Each wait list is physical. Earliest arrival wins. Simultaneous
            // arrivals alternate priority between seats at that pickup.
            let mut queue = Vec::new();
            let mut size = [0; 2];
            for (seat, c) in colonies.iter_mut().enumerate() {
                for (id, a) in c.ants.iter_mut().enumerate() {
                    if let Out(r, eta) = *a
                        && r == site
                        && eta <= t
                    {
                        if stock[site] == 0 {
                            *a = Back(site, t + field.walk[site], 0, false);
                        } else {
                            queue.push((eta, seat, id));
                            size[seat] += 1;
                        }
                    }
                }
            }
            // Zero spacing removes the central pickup bottleneck while
            // preserving finite stock and the duration of every journey.
            let gap = if site == 0 { field.spacing } else { 1 };
            while ready[site] <= t && !queue.is_empty() {
                let pick = queue
                    .iter()
                    .enumerate()
                    .min_by_key(|(_, (eta, seat, id))| (*eta, *seat ^ tie[site], *id))
                    .unwrap()
                    .0;
                let (eta, seat, id) = queue.swap_remove(pick);
                if queue
                    .iter()
                    .any(|&(arrival, other, _)| arrival == eta && other != seat)
                {
                    tie[site] = 1 - seat;
                }
                let amount = LOAD[site].min(stock[site]);
                stock[site] -= amount;
                ready[site] = t + gap;
                colonies[seat].ants[id] = Back(site, t + field.walk[site], amount, size[seat] > 1);
                size[seat] -= 1;
            }
            for (c, n) in colonies.iter_mut().zip(size) {
                c.report.waited += n;
            }
        }
        for i in 0..4 {
            let mut accounted = stock[i];
            for c in &colonies {
                accounted += c.report.delivered[i];
                for &a in &c.ants {
                    if let Back(site, _, amount, _) = a
                        && site == i
                    {
                        accounted += amount
                    }
                }
            }
            assert_eq!(accounted, STOCK[i]);
        }
    }
    colonies.map(|c| c.report)
}

#[test]
fn removal_and_mirror() {
    for rival in [Center, Spread, Read(2)] {
        for spacing in [0, 1, 2] {
            let f = Field { spacing, ..BASE };
            for priority in [0, 1] {
                if spacing == 0 {
                    assert_eq!(
                        play(f, [Center, rival], priority),
                        play(f, [Read(2), rival], priority)
                    );
                }
                assert_eq!(
                    play(f, [Center, rival], priority),
                    play(f, [Read(1), rival], priority)
                );
                for pilot in [Center, Spread, Quarter, Read(2), Read(3)] {
                    let [a, b] = play(f, [pilot, rival], priority);
                    assert_eq!([b, a], play(f, [rival, pilot], 1 - priority));
                }
            }
        }
    }
}
#[test]
fn delayed_feedback() {
    let mut c = Colony::new(Read(2), 2);
    c.ants[0] = Back(0, 6, 3, true);
    c.home(5);
    c.launch(5, BASE.walk);
    assert_eq!(c.ants[1], Out(0, 11));
    c.home(6);
    c.launch(6, BASE.walk);
    assert_eq!(c.ants[0], Out(1, 15));
    assert_eq!(c.report.delivered, [3, 0, 0, 0]);
}
#[test]
fn study() {
    for (name, field) in [
        ("base", BASE),
        ("early", Field { last: 32, ..BASE }),
        ("late", Field { last: 56, ..BASE }),
        ("sparse", Field { workers: 6, ..BASE }),
        (
            "dense",
            Field {
                workers: 10,
                ..BASE
            },
        ),
        (
            "near",
            Field {
                walk: [6, 7, 8, 9],
                ..BASE
            },
        ),
        (
            "far",
            Field {
                walk: [6, 11, 12, 13],
                ..BASE
            },
        ),
    ] {
        for spacing in [0, 1, 2] {
            for rival in [Spread, Center] {
                print!("{name} spacing={spacing} red={rival:?}");
                for pilot in [Center, Spread, Quarter, Read(2), Read(3)] {
                    let mut sum = [0; 5];
                    for seat in [0, 1] {
                        for priority in [0, 1] {
                            let plans = if seat == 0 {
                                [pilot, rival]
                            } else {
                                [rival, pilot]
                            };
                            let r = play(Field { spacing, ..field }, plans, priority);
                            let p = &r[seat];
                            for (val, x) in sum.iter_mut().zip([
                                p.total(),
                                r[1 - seat].total(),
                                p.waited,
                                p.crowded,
                                p.redirected,
                            ]) {
                                *val += x;
                            }
                        }
                    }
                    print!(" {pilot:?}{sum:?}");
                }
                println!();
            }
        }
    }
}
