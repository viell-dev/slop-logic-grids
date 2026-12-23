//! Which places hang together for certain, because the walls between them are gone.
use crate::model::Link;

#[derive(Default)]
pub struct Part {
    pub cells: Vec<usize>,
    /// The literals that hold it together.
    pub tree: Vec<i32>,
}

pub struct Parts {
    /// The other side of every link of a place, and its wall.
    pub adj: Vec<Vec<(usize, i32)>>,
    /// Only the first ones are in use. The others keep their memory for the next time.
    pub list: Vec<Part>,
}

impl Parts {
    pub fn new(places: usize, walls: &[Link]) -> Self {
        let mut adj = vec![vec![]; places];
        for &(from, to, wall) in walls {
            adj[from].push((to, wall));
            adj[to].push((from, wall));
        }
        Self {
            adj,
            list: (0..places).map(|_| Part::default()).collect(),
        }
    }

    /// Gives the number of the part that every place is in, and how many there are.
    pub fn find(&mut self, val: &impl Fn(i32) -> i8) -> (Vec<usize>, usize) {
        let mut labels = vec![usize::MAX; self.adj.len()];
        let mut count = 0;
        for root in 0..labels.len() {
            if labels[root] != usize::MAX {
                continue;
            }
            labels[root] = count;
            let Part { cells, tree } = &mut self.list[count];
            cells.clear();
            tree.clear();
            cells.push(root);

            let mut i = 0;
            while i < cells.len() {
                for &(v, w) in &self.adj[cells[i]] {
                    if val(w) < 0 && labels[v] == usize::MAX {
                        labels[v] = count;
                        cells.push(v);
                        tree.push(-w);
                    }
                }
                i += 1;
            }
            count += 1;
        }
        (labels, count)
    }
}
