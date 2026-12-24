//! Numbers that look random.

/// Always the same numbers, so that the same puzzle always gets the same answers.
pub struct Random(u64);

impl Random {
    #[must_use]
    pub fn new(seed: u64) -> Self {
        Self(seed)
    }
    /// A number from 0 up to and without the end.
    pub fn below(&mut self, end: usize) -> usize {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        let end = u64::try_from(end).unwrap_or(u64::MAX);
        usize::try_from((self.0 >> 32) % end).unwrap_or(0)
    }
    pub fn shuffle<T>(&mut self, list: &mut [T]) {
        for k in (1..list.len()).rev() {
            list.swap(k, self.below(k + 1));
        }
    }
}
