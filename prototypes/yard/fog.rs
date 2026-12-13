//! One colony's map. Live vision resets every tick. Charted ground persists.
//! Each 37.5px cell is visible if its center falls inside any allied sight disc.
const COLS: usize = 96;
const ROWS: usize = 64;
const WIDTH: i32 = 3600;
const HEIGHT: i32 = 2400;
// Quarter-pixel arithmetic represents every cell center exactly.
const CELL: i32 = 150;
const HALF: i32 = CELL / 2;

#[derive(Clone)]
pub struct Fog {
    live: [u128; ROWS],
    charted: [u128; ROWS],
}

impl Default for Fog {
    fn default() -> Self {
        Self::new()
    }
}

impl Fog {
    pub fn new() -> Self {
        Self {
            live: [0; ROWS],
            charted: [0; ROWS],
        }
    }

    pub fn begin(&mut self) {
        self.live.fill(0);
    }

    pub fn reveal(&mut self, x: i32, y: i32, r: i32) {
        if !(0..WIDTH).contains(&x) || !(0..HEIGHT).contains(&y) || r < 0 {
            return;
        }
        let (x, y, r) = (4 * x, 4 * y, 4 * r.min(WIDTH + HEIGHT));
        let first = ((y - r + HALF - 1).max(0) / CELL) as usize;
        let end = (((y + r + HALF) / CELL) as usize).min(ROWS);
        for row in first..end {
            // A disc intersects each grid row in one contiguous span.
            let dy = row as i32 * CELL + HALF - y;
            let dx = (r * r - dy * dy).isqrt();
            let left = (x - dx + HALF - 1).max(0) / CELL;
            let right = ((x + dx + HALF) / CELL).min(COLS as i32);
            let span = (1u128 << right) - (1u128 << left);
            self.live[row] |= span;
            self.charted[row] |= span;
        }
    }

    pub fn visible(&self, x: i32, y: i32) -> bool {
        if !(0..WIDTH).contains(&x) || !(0..HEIGHT).contains(&y) {
            return false;
        }
        let row = (4 * y / CELL) as usize;
        self.live[row] & (1u128 << (4 * x / CELL)) != 0
    }

    pub fn fraction(&self) -> f32 {
        let known: u32 = self.charted.iter().map(|row| row.count_ones()).sum();
        known as f32 / (ROWS * COLS) as f32
    }

    pub fn write(&self, dst: &mut [f32]) {
        assert_eq!(dst.len(), ROWS * COLS);
        for (row, output) in dst.as_chunks_mut::<COLS>().0.iter_mut().enumerate() {
            output.fill(0.);
            let mut known = self.charted[row];
            while known != 0 {
                let col = known.trailing_zeros() as usize;
                output[col] = if self.live[row] & (1u128 << col) == 0 {
                    1.
                } else {
                    2.
                };
                known &= known - 1;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vision_is_private_and_exploration_survives_a_move() {
        let mut home = Fog::new();
        home.reveal(600, 1200, 375);
        let explored = home.fraction();
        assert!(explored > 0. && explored < 0.1);
        let mut away = Fog::new();
        away.reveal(3000, 1200, 375);
        assert!(home.visible(600, 1200) && !away.visible(600, 1200));
        assert_eq!(away.fraction(), explored);
        home.begin();
        assert!(!home.visible(600, 1200));
        assert_eq!(home.fraction(), explored);
        home.reveal(1800, 1200, 410);
        let mut dst = [-1.; ROWS * COLS];
        home.write(&mut dst);
        assert_eq!(dst[32 * COLS + 16], 1.);
        assert_eq!(dst[32 * COLS + 48], 2.);
        assert_eq!(dst[32 * COLS + 80], 0.);
        assert!(home.fraction() > explored);
    }

    #[test]
    fn spans_match_disc_union_including_clipped_edges() {
        let mut f = Fog::new();
        let discs = [
            (0, 0, 155),
            (3599, 2399, 410),
            (600, 1200, 375),
            (634, 1321, 155),
            (100, 2000, 0),
            (3599, 0, 155),
        ];
        for &(x, y, r) in &discs {
            f.reveal(x, y, r)
        }
        let mut out = [-1.; ROWS * COLS];
        f.write(&mut out);
        for (i, &cell) in out.iter().enumerate() {
            let x = (i % COLS) as i32 * CELL + HALF;
            let y = (i / COLS) as i32 * CELL + HALF;
            let expected = discs
                .iter()
                .any(|&(a, b, r)| (4 * a - x).pow(2) + (4 * b - y).pow(2) <= (4 * r).pow(2));
            assert_eq!(f.visible(x / 4, y / 4), expected);
            assert_eq!(cell, if expected { 2. } else { 0. });
        }
        assert!(!f.visible(-1, 0) && !f.visible(WIDTH, HEIGHT));
    }
}
