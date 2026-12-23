//! Places that may hang together.

/// Two linked places, and whether the link joins them. Places are numbered by their position in a
/// list.
#[derive(Clone, Debug)]
pub struct WebLink<T> {
    pub a: usize,
    pub b: usize,
    pub joined: T,
}

/// The first place of the part of every place.
pub fn firsts(size: usize, links: impl Iterator<Item = (usize, usize)>) -> Vec<usize> {
    let mut next = vec![vec![]; size];
    for (a, b) in links {
        next[a].push(b);
        next[b].push(a);
    }
    let mut first = vec![usize::MAX; size];
    let mut open = vec![];
    for start in 0..size {
        if first[start] < usize::MAX {
            continue;
        }
        first[start] = start;
        open.push(start);
        while let Some(one) = open.pop() {
            for &other in &next[one] {
                if first[other] == usize::MAX {
                    first[other] = start;
                    open.push(other);
                }
            }
        }
    }
    first
}
