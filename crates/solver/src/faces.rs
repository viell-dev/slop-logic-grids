//! Two colours that must each be connected, on a graph that can be drawn without crossings. The
//! solver would find this out only by long search, so it is told: around any face of the drawing,
//! the outer rim included, the colour changes at most twice. If it went a, b, a, b, the path that
//! joins the two a's and the path that joins the two b's would have to cross.
//!
//! `faces` finds the drawing. It guesses that small cycles are faces and what is left is a rim, and
//! then checks that the faces close up to a sphere. If they do not, nothing is claimed.
use crate::watch::{Stopped, Watch};
use std::collections::{BTreeSet, HashMap};

/// Longest cycle that is guessed to be a face.
const LONGEST: usize = 12;

/// The faces of a drawing without crossings, each as its places in order.
pub fn faces(adj: &[Vec<usize>], watch: &Watch) -> Result<Option<Vec<Vec<usize>>>, Stopped> {
    // Optional strengthening only. Avoid quadratic work on dense graphs.
    if adj.len() > 8192 || adj.iter().any(|row| row.len() > 12) {
        return Ok(None);
    }
    let Some(near) = without_dead_ends(adj) else {
        return Ok(None);
    };
    let cycles = short_cycles(&near, watch)?;
    watch.steps(16 * adj.len() as u32)?;
    Ok(close_up(&near, cycles))
}

/// No path between two other places goes through a dead end. What is left must be in one piece.
fn without_dead_ends(adj: &[Vec<usize>]) -> Option<Vec<Vec<usize>>> {
    let places = adj.len();
    let mut near: Vec<BTreeSet<usize>> = adj
        .iter()
        .enumerate()
        .map(|(i, row)| row.iter().copied().filter(|&j| j != i).collect())
        .collect();
    let mut ends: Vec<usize> = (0..places).collect();
    let mut left = places;
    while let Some(v) = ends.pop() {
        if left > 1 && near[v].len() == 1 {
            let next = near[v].pop_first()?;
            let _ = near[next].remove(&v);
            ends.push(next);
            left -= 1;
        }
    }
    let live = near.iter().filter(|n| !n.is_empty()).count();
    (live == left).then(|| near.into_iter().map(|n| n.into_iter().collect()).collect())
}

fn close_up(near: &[Vec<usize>], cycles: Cycles) -> Option<Vec<Vec<usize>>> {
    let places = near.len();
    let live: Vec<usize> = (0..places).filter(|&v| !near[v].is_empty()).collect();
    let edge = |a: usize, b: usize| (a.min(b), a.max(b));
    let mut used: HashMap<(usize, usize), u8> = HashMap::new();
    for &v in &live {
        for &x in &near[v] {
            let _ = used.insert(edge(v, x), 0);
        }
    }
    let around = |cycle: &[usize]| -> Vec<(usize, usize)> {
        (0..cycle.len())
            .map(|i| edge(cycle[i], cycle[(i + 1) % cycle.len()]))
            .collect()
    };
    let mut faces: Vec<Vec<usize>> = vec![];
    for (_, cycle) in cycles {
        let edges = around(&cycle);
        if edges.iter().all(|e| used[e] < 2) {
            for e in &edges {
                *used.get_mut(e).unwrap() += 1;
            }
            faces.push(cycle);
        }
    }
    // What is on one face only is on a rim.
    let rim: Vec<Vec<usize>> = (0..places)
        .map(|v| {
            near[v]
                .iter()
                .copied()
                .filter(|&x| used[&edge(v, x)] == 1)
                .collect()
        })
        .collect();
    if used.values().any(|&n| n == 0) || rim.iter().any(|r| !matches!(r.len(), 0 | 2)) {
        return None;
    }
    let mut seen = vec![false; places];
    for v in live.iter().copied() {
        let mut cycle = vec![];
        let mut at = Some(v).filter(|&v| rim[v].len() == 2 && !seen[v]);
        while let Some(p) = at {
            seen[p] = true;
            cycle.push(p);
            at = rim[p].iter().copied().find(|&x| !seen[x]);
        }
        if !cycle.is_empty() {
            faces.push(cycle);
        }
    }
    // A closed surface around every place, in one piece, without holes: a sphere.
    if live.len() + faces.len() != used.len() + 2 {
        return None;
    }
    let mut turn: HashMap<(usize, usize), Vec<usize>> = HashMap::new();
    for face in &faces {
        let n = face.len();
        for i in 0..n {
            let (a, v, b) = (face[i], face[(i + 1) % n], face[(i + 2) % n]);
            turn.entry((v, a)).or_default().push(b);
            turn.entry((v, b)).or_default().push(a);
        }
    }
    let whole = live
        .first()
        .is_none_or(|&v| reach(v, |p| near[p].clone()) == live.len());
    let round = |&v: &usize| {
        let own = &near[v];
        own.iter().all(|&x| turn[&(v, x)].len() == 2)
            && reach(own[0], |x| turn[&(v, x)].clone()) == own.len()
    };
    (whole && live.iter().all(round)).then_some(faces)
}

/// Cycles with their lengths, the short ones first.
type Cycles = BTreeSet<(usize, Vec<usize>)>;

fn short_cycles(near: &[Vec<usize>], watch: &Watch) -> Result<Cycles, Stopped> {
    let places = near.len();
    let mut cycles = Cycles::new();
    let mut from = vec![usize::MAX; places];
    for v in 0..places {
        for (i, &a) in near[v].iter().enumerate() {
            watch.steps(places as u32)?;
            // The shortest ways from one neighbour to the others, not through `v`.
            from.fill(usize::MAX);
            from[a] = a;
            from[v] = v;
            let (mut layer, mut length) = (vec![a], 2);
            while !layer.is_empty() && length < LONGEST {
                length += 1;
                let mut next = vec![];
                for p in layer {
                    for &x in &near[p] {
                        if from[x] == usize::MAX {
                            from[x] = p;
                            next.push(x);
                        }
                    }
                }
                layer = next;
            }
            for &b in &near[v][i + 1..] {
                if from[b] == usize::MAX {
                    continue;
                }
                let mut cycle = vec![v, b];
                while cycle[cycle.len() - 1] != a {
                    cycle.push(from[cycle[cycle.len() - 1]]);
                }
                // Every cycle is written from its least place towards the smaller neighbour.
                let n = cycle.len();
                let least = (0..n).min_by_key(|&i| cycle[i]).unwrap_or(0);
                cycle.rotate_left(least);
                if cycle[1] > cycle[n - 1] {
                    cycle[1..].reverse();
                }
                let _ = cycles.insert((n, cycle));
            }
        }
    }
    Ok(cycles)
}

fn reach(first: usize, next: impl Fn(usize) -> Vec<usize>) -> usize {
    let mut seen = BTreeSet::from([first]);
    let mut queue = vec![first];
    while let Some(p) = queue.pop() {
        queue.extend(next(p).into_iter().filter(|&x| seen.insert(x)));
    }
    seen.len()
}
