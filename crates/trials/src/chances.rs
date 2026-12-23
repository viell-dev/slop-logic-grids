//! Dice that fall the same way for the same seed, so that a puzzle that fails can be made again.

pub struct Chances(u64);

impl Chances {
    #[must_use]
    pub fn new(seed: u64) -> Self {
        Self(seed)
    }
    /// The generator `SplitMix64`, which is in the public domain.
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut mixed = self.0;
        mixed = (mixed ^ (mixed >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        mixed = (mixed ^ (mixed >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        mixed ^ (mixed >> 31)
    }
    /// A number from 0 up to, but not including, `end`.
    pub fn below(&mut self, end: usize) -> usize {
        let end = u64::try_from(end).expect("a small number");
        usize::try_from(self.next() % end).expect("it is smaller still")
    }
    /// Yes in so many of a hundred cases.
    pub fn percent(&mut self, cases: usize) -> bool {
        self.below(100) < cases
    }
    pub fn pick<'a, T>(&mut self, list: &'a [T]) -> &'a T {
        &list[self.below(list.len())]
    }
    /// Keeps each one in so many of a hundred cases.
    pub fn some<T: Clone>(&mut self, list: &[T], cases: usize) -> Vec<T> {
        let kept = list.iter().filter(|_| self.percent(cases));
        kept.cloned().collect()
    }
}
