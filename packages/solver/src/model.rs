//! Input in the same order as the tuples in conditions.ts. All indices and
//! lengths are checked by pack.ts before the host calls the Wasm module.
pub type Link = (usize, usize, i32);
pub type Terms = Vec<(i64, i32)>;

#[derive(Debug)]
pub struct Model {
    pub bools: i32,
    pub ints: Vec<(i64, i64)>,
    pub show: Vec<i32>,
    pub rules: Vec<Condition>,
}

#[derive(Debug)]
pub struct Comparison {
    pub op: &'static str,
    pub target: i64,
    pub guard: i32,
}

#[derive(Debug)]
pub enum Condition {
    Or(Vec<i32>),
    Count(Vec<i32>, Comparison),
    Sum(Terms, Vec<(i64, usize)>, Comparison),
    Is(i32, usize, i64),
    Different(Vec<usize>),
    Machine(Vec<i32>, Vec<[i32; 2]>, usize, Vec<usize>),
    Connected(Vec<i32>, Vec<(usize, usize)>),
    Loop(usize, Vec<Link>),
    Areas(Vec<Link>, Vec<Option<usize>>),
    Totals(Vec<Link>, Vec<usize>, Vec<Option<usize>>),
}

#[cfg(target_arch = "wasm32")]
pub struct Reader<'a>(pub &'a [i32]);

#[cfg(target_arch = "wasm32")]
impl Reader<'_> {
    fn word(&mut self) -> i32 {
        let (&first, rest) = self.0.split_first().unwrap();
        self.0 = rest;
        first
    }
    fn index(&mut self) -> usize {
        self.word() as usize
    }
    fn number(&mut self) -> i64 {
        i64::from(self.word())
    }
    fn list<T>(&mut self, mut read: impl FnMut(&mut Self) -> T) -> Vec<T> {
        (0..self.index())
            .map(|i| {
                crate::tick(i);
                read(self)
            })
            .collect()
    }
    fn comparison(&mut self) -> Comparison {
        Comparison {
            op: match self.word() {
                -1 => "<=",
                0 => "=",
                1 => ">=",
                _ => unreachable!(),
            },
            target: self.number(),
            guard: self.word(),
        }
    }
    fn rule(&mut self) -> Condition {
        use Condition::{Areas, Connected, Count, Different, Is, Loop, Machine, Or, Sum, Totals};
        match self.word() {
            0 => Or(self.list(Self::word)),
            1 => Count(self.list(Self::word), self.comparison()),
            2 => Sum(
                self.list(|r| (r.number(), r.word())),
                self.list(|r| (r.number(), r.index())),
                self.comparison(),
            ),
            3 => Is(self.word(), self.index(), self.number()),
            4 => Different(self.list(Self::index)),
            5 => Machine(
                self.list(Self::word),
                self.list(|r| [r.word(), r.word()]),
                self.index(),
                self.list(Self::index),
            ),
            6 => Connected(self.list(Self::word), self.list(|r| (r.index(), r.index()))),
            kind @ 7..=9 => {
                let n = self.index();
                let links = self.list(|r| (r.index(), r.index(), r.word()));
                if kind == 7 {
                    return Loop(n, links);
                }
                let amounts = (kind == 9).then(|| (0..n).map(|_| self.index()).collect());
                let targets = (0..n).map(|_| usize::try_from(self.word()).ok()).collect();
                match amounts {
                    None => Areas(links, targets),
                    Some(values) => Totals(links, values, targets),
                }
            }
            _ => unreachable!(),
        }
    }
    pub fn model(&mut self) -> Model {
        Model {
            bools: self.word(),
            ints: self.list(|r| (r.number(), r.number())),
            show: self.list(Self::word),
            rules: self.list(Self::rule),
        }
    }
}
