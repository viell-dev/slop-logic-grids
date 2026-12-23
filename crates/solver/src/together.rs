//! Whether two places lie in one area, for single pairs of places.
//!
//! A wall and the literal of a pair are links of the same kind here. Each joins its two places, or
//! keeps them apart. Only where a wall could be can an area get from one place to the other.
use crate::model::Link;
use crate::propagate::Step;
use crate::watch::{Stopped, Watch};
use std::collections::HashMap;

pub struct Together {
    id: usize,
    /// Two places, and the literal that joins them when it holds and keeps them apart otherwise.
    /// The walls come first.
    links: Vec<Link>,
    walls: usize,
    /// The other side of every link of a place, and its number.
    adj: Vec<Vec<(usize, usize)>>,
}

/// Which places are joined for certain.
struct Joined {
    /// The number of the group of every place.
    group: Vec<usize>,
    /// How far each place is from the first one of its group, the place before it on the way there,
    /// and the literal that joins the two.
    back: Vec<(usize, usize, i32)>,
}

impl Joined {
    /// The literals that join two places of a group.
    fn why(&self, mut a: usize, mut b: usize, why: &mut Vec<i32>) {
        while a != b {
            if self.back[a].0 < self.back[b].0 {
                std::mem::swap(&mut a, &mut b);
            }
            why.push(self.back[a].2);
            a = self.back[a].1;
        }
    }
}

impl Together {
    pub fn new(id: usize, walls: &[Link], pairs: &[Link], places: usize) -> Self {
        let crossed = walls.iter().map(|&(a, b, wall)| (a, b, -wall));
        let links: Vec<_> = crossed.chain(pairs.iter().copied()).collect();
        let mut adj = vec![vec![]; places];
        for (k, &(a, b, _)) in links.iter().enumerate() {
            adj[a].push((b, k));
            adj[b].push((a, k));
        }
        Self {
            id,
            links,
            walls: walls.len(),
            adj,
        }
    }

    pub fn inputs(&self, watch: impl FnMut(i32)) {
        self.links.iter().map(|&(_, _, lit)| lit).for_each(watch);
    }

    /// Goes from place to place through the links that `open` lets through.
    fn walk(&self, open: impl Fn(usize) -> bool) -> Joined {
        let mut group = vec![usize::MAX; self.adj.len()];
        let mut back = vec![(0, 0, 0); self.adj.len()];
        let mut todo = vec![];
        for start in 0..group.len() {
            if group[start] != usize::MAX {
                continue;
            }
            group[start] = start;
            todo.push(start);
            let mut i = 0;
            while i < todo.len() {
                let place = todo[i];
                for &(next, k) in &self.adj[place] {
                    if group[next] == usize::MAX && open(k) {
                        group[next] = start;
                        back[next] = (back[place].0 + 1, place, self.links[k].2);
                        todo.push(next);
                    }
                }
                i += 1;
            }
            todo.clear();
        }
        Joined { group, back }
    }

    pub fn check(
        &self,
        val: &impl Fn(i32) -> i8,
        out: &mut Vec<Step>,
        watch: &Watch,
    ) -> Result<(), Stopped> {
        watch.steps((self.links.len() + self.adj.len()) as u32)?;
        let is: Vec<_> = self.links.iter().map(|&(_, _, lit)| val(lit)).collect();
        let joined = self.walk(|k| is[k] > 0);
        let reach = self.walk(|k| k < self.walls && is[k] >= 0);
        let mut say = |p, why| {
            out.push(Step {
                rule: self.id,
                p,
                why,
            });
        };
        // What keeps two groups apart: a place of each, and the literal of their link.
        let mut apart = HashMap::new();
        for (k, &(a, b, lit)) in self.links.iter().enumerate() {
            let (one, other) = (joined.group[a], joined.group[b]);
            if one != other && is[k] < 0 {
                apart.entry((one, other)).or_insert((a, b, lit));
                apart.entry((other, one)).or_insert((b, a, lit));
            }
        }
        for (k, &(a, b, lit)) in self.links.iter().enumerate() {
            let (one, other) = (joined.group[a], joined.group[b]);
            if one == other {
                if is[k] <= 0 {
                    let mut why = vec![];
                    joined.why(a, b, &mut why);
                    say(lit, why);
                }
            } else if is[k] == 0
                && let Some(&(c, d, kept)) = apart.get(&(one, other))
            {
                let mut why = vec![-kept];
                joined.why(a, c, &mut why);
                joined.why(b, d, &mut why);
                say(-lit, why);
                continue;
            }
            if k >= self.walls && is[k] >= 0 && reach.group[a] != reach.group[b] {
                // The walls around everything that the first place can reach.
                let from = reach.group[a];
                let walls = self.links[..self.walls]
                    .iter()
                    .filter(|&&(c, d, _)| (reach.group[c] == from) != (reach.group[d] == from));
                say(-lit, walls.map(|&(_, _, lit)| -lit).collect());
            }
        }
        Ok(())
    }
}
