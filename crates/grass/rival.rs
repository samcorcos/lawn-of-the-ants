//! Opponent uses only its own observation. One order per decision, same as the player.
//! Level 1 builds around renewable clover. Level 2 rushes the plum. Level 3
//! also hedges against an exhausted patch and reacts to loads in transit.
type Command = (i32, i32, u32);
const WAIT: Command = (-1, -1, 0);

pub fn decide(state: &[f32], tick: u32) -> Command {
    decide_for(state, tick, true)
}

pub fn decide_for(s: &[f32], tick: u32, right_side: bool) -> Command {
    let level = s[20] as u32;
    let cadence = match level {
        1 => 60,
        2 => 30,
        _ => 15,
    };
    if s[2] != 0. || !tick.is_multiple_of(cadence) {
        return WAIT;
    }
    let sugar = s[3] as i32;
    let remaining = (s[8] as i32 - s[7] as i32 - i32::from(s[12] != 0.)).max(0);
    let mut protein_needed = (s[6] as i32 + remaining * s[16] as i32 - s[4] as i32).max(0);
    let mut inbound_sugar = 0;
    for ant in s[104..].as_chunks::<8>().0.iter().take(s[9] as usize) {
        if ant[4] == 0. || ant[4] == 1. {
            inbound_sugar += ant[3] as i32;
        } else if ant[4] >= 2. && level >= 3 {
            protein_needed = (protein_needed - ant[3] as i32).max(0);
        }
    }
    let reserve = (s[23] as i32 / 10).max(2);
    if remaining > 0 && s[17] != 0. && sugar + inbound_sugar >= s[15] as i32 + reserve {
        return (-1, -1, 9);
    }

    let site = |i: usize| &s[40 + i * 16..56 + i * 16];
    let known = |i| site(i)[4] != 0.;
    let stock = |i| site(i)[2] as i32;
    let assigned = |i| site(i)[5] as i32;
    // The first colony tries a new route only after its opening brood
    // or when danger of starvation forces it off the clover.
    let critical = sugar + inbound_sugar < reserve;
    let rich = (level >= 2 || s[7] > 0. || critical) && stock(1) > 0;
    let first = usize::from(rich);
    let home_protein = if right_side { 3 } else { 2 };
    let alternate = 5 - home_protein;
    let protein = if stock(home_protein) > 0 {
        home_protein
    } else {
        alternate
    };
    let needs_protein = protein_needed > 0 && stock(protein) > 0;
    let sugar_open = known(0) || (known(1) && stock(1) > 0);
    let mut desired = [0_i32; 4];
    let workers = (s[9] as i32 - 1 - i32::from(s[12] != 0.)).max(0);
    if needs_protein && known(protein) {
        let limit = if critical { 1 } else { (workers / 3).max(1) };
        let load = (site(protein)[7] as i32).max(1);
        desired[protein] = limit.min((protein_needed + load - 1) / load);
    }
    let carriers = workers - desired[protein];
    let best_known = if known(first) { first } else { 1 - first };
    if sugar_open {
        desired[best_known] = carriers;
        if best_known == 1 && known(0) && level >= 3 {
            // A drying line attracts empty returns. Keep the shorter backup supplied.
            let plum = ((stock(1) + 2) / 3)
                .min((carriers - 1).max(1))
                .min(carriers);
            desired[1] = plum;
            desired[0] = carriers - plum;
        }
    }

    // The scout must complete its own trip to open a route. Never interrupt
    // a return, or assume that issuing a destination already unlocked it.
    if s[109] == 0. {
        let target = if !sugar_open || (critical && !known(first)) {
            first
        } else if needs_protein && !known(protein) {
            protein
        } else if !known(first) {
            first
        } else if !known(0) {
            0
        } else if needs_protein && !critical {
            protein
        } else {
            first
        };
        if stock(target) > 0 {
            return (site(target)[0] as i32, site(target)[1] as i32, 0);
        }
    }
    let shortage = (0..4).max_by_key(|&i| desired[i] - assigned(i)).unwrap();
    let excess = (0..4).max_by_key(|&i| assigned(i) - desired[i]).unwrap();
    let action = if desired[shortage] > assigned(shortage) && s[24] > 0. {
        1 + shortage as u32
    } else if assigned(excess) > desired[excess] {
        5 + excess as u32
    } else {
        0
    };
    (-1, -1, action)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn opening() -> [f32; 360] {
        let mut s = [0.; 360];
        s[3] = 12.;
        s[8] = 1.;
        s[9] = 7.;
        s[15] = 8.;
        s[16] = 6.;
        s[20] = 3.;
        s[23] = 23.;
        s[24] = 6.;
        for i in 0..4 {
            let off = 40 + 16 * i;
            s[off] = 100. + i as f32;
            s[off + 1] = 400.;
            s[off + 2] = 14.;
        }
        s
    }

    #[test]
    fn responds_to_stock_and_ignores_future_events() {
        let mut s = opening();
        assert_eq!(decide(&s, 0), (101, 400, 0));
        s[22] = 101.;
        s[65] = 1.;
        s[66] = 1.;
        assert_eq!(decide(&s, 0), (101, 400, 0));
        s[58] = 0.;
        assert_eq!(decide(&s, 0), (100, 400, 0));
    }

    #[test]
    fn scouts_the_near_protein_then_the_alternative() {
        let mut s = opening();
        s[60] = 1.;
        assert_eq!(decide(&s, 15), (103, 400, 0));
        assert_eq!(decide_for(&s, 15, false), (102, 400, 0));
        s[90] = 0.;
        assert_eq!(decide(&s, 15), (102, 400, 0));
    }

    #[test]
    fn retains_a_sugar_buffer_before_raising_brood() {
        let mut s = opening();
        s[17] = 1.;
        s[4] = 6.;
        assert_eq!(decide(&s, 30), (-1, -1, 9));
        s[3] = 8.;
        assert_ne!(decide(&s, 30).2, 9);
        s[107] = 3.;
        s[108] = 1.;
        s[109] = 2.;
        assert_eq!(decide(&s, 30), (-1, -1, 9));
    }
}
