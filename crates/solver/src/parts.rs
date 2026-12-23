//! Which places hang together for certain, because the walls between them are gone. It remembers the
//! last check, so that a condition can skip what nothing has changed for.
use crate::model::Link;

#[derive(Default)]
pub struct Part {
    pub cells: Vec<usize>,
    /// The literals that hold it together.
    pub tree: Vec<i32>,
}

pub struct Parts {
    pub walls: Vec<Link>,
    /// The other side of every link of a place, and its wall.
    pub adj: Vec<Vec<(usize, i32)>>,
    /// What every wall was at the last check.
    pub seen: Vec<i8>,
    /// The number of the part that every place is in.
    pub at: Vec<usize>,
    /// Only the first ones are in use. The others keep their memory for the next time.
    list: Vec<Part>,
    count: usize,
    /// The places at which something is different from the check before.
    pub changed: Set,
    moved: bool,
}

impl Parts {
    pub fn new(places: usize, walls: Vec<Link>) -> Self {
        let mut adj = vec![vec![]; places];
        for &(from, to, wall) in &walls {
            adj[from].push((to, wall));
            adj[to].push((from, wall));
        }
        Self {
            seen: vec![0; walls.len()],
            walls,
            adj,
            at: vec![],
            list: (0..places).map(|_| Part::default()).collect(),
            count: 0,
            changed: Set::new(places),
            moved: true,
        }
    }

    pub fn list(&self) -> &[Part] {
        &self.list[..self.count]
    }

    /// Takes note of a wall that may have changed.
    pub fn look(&mut self, wall: usize, val: &impl Fn(i32) -> i8) {
        let (from, to, lit) = self.walls[wall];
        let now = val(lit);
        let was = std::mem::replace(&mut self.seen[wall], now);
        if was != now {
            self.moved |= was < 0 || now < 0;
            self.changed.insert(from);
            self.changed.insert(to);
        }
    }
    /// Finds the parts again if a wall is gone, or back. Tells whether there was one.
    pub fn find(&mut self, val: &impl Fn(i32) -> i8) -> bool {
        if !std::mem::take(&mut self.moved) {
            return false;
        }
        let at = &mut self.at;
        at.clear();
        at.resize(self.adj.len(), usize::MAX);
        self.count = 0;
        for root in 0..at.len() {
            if at[root] != usize::MAX {
                continue;
            }
            at[root] = self.count;
            let Part { cells, tree } = &mut self.list[self.count];
            cells.clear();
            tree.clear();
            cells.push(root);

            let mut i = 0;
            while i < cells.len() {
                for &(next, wall) in &self.adj[cells[i]] {
                    if val(wall) < 0 && at[next] == usize::MAX {
                        at[next] = self.count;
                        cells.push(next);
                        tree.push(-wall);
                    }
                }
                i += 1;
            }
            self.count += 1;
        }
        true
    }
}

/// The last look at something.
pub struct Look {
    /// Nothing followed from it, and nothing that it depended on has changed since.
    pub quiet: bool,
    /// It depended on these places, with all that touches them.
    pub on: Set,
}

impl Look {
    /// Nobody has looked yet.
    pub fn new(places: usize) -> Self {
        Self {
            quiet: false,
            on: Set::new(places),
        }
    }
    pub fn wake(&mut self, changed: &Set) {
        self.quiet &= !self.on.meets(changed);
    }
}

/// A set of small numbers, such as places.
pub struct Set(Vec<u64>);

impl Set {
    /// An empty one for numbers below `end`.
    pub fn new(end: usize) -> Self {
        Self(vec![0; end.div_ceil(64)])
    }
    pub fn clear(&mut self) {
        self.0.fill(0);
    }
    pub fn insert(&mut self, k: usize) {
        self.0[k / 64] |= 1 << (k % 64);
    }
    pub fn extend(&mut self, all: &[usize]) {
        for &k in all {
            self.insert(k);
        }
    }
    pub fn remove(&mut self, k: usize) {
        self.0[k / 64] &= !(1 << (k % 64));
    }
    pub fn contains(&self, k: usize) -> bool {
        self.0[k / 64] & 1 << (k % 64) != 0
    }
    pub fn meets(&self, other: &Self) -> bool {
        self.0.iter().zip(&other.0).any(|(a, b)| a & b != 0)
    }
    /// The smallest comes first.
    pub fn iter(&self) -> impl Iterator<Item = usize> {
        self.0.iter().enumerate().flat_map(|(i, &word)| {
            let rest = std::iter::successors(Some(word), |bits| Some(bits & bits.checked_sub(1)?));
            rest.take_while(|&bits| bits != 0)
                .map(move |bits| i * 64 + bits.trailing_zeros() as usize)
        })
    }
}
