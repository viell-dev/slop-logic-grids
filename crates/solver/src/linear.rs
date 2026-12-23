//! Enforce guarded linear upper bounds (two for equality). Reverse
//! negative factors so every threshold consumes positive budget. The
//! guard and minimum contributions of the other terms suffice to prove
//! a cap. If even the minima exceed the budget, the guard must be false.
use crate::encode::Cnf;
use crate::model::{Comparison, Op};
use crate::propagate::{Number, Step};
use crate::watch::{Stopped, Watch};

// A nonnegative multiple of a count of consecutive true thresholds.
// Reversing and negating the thresholds turns x-low into high-x.
struct Term {
    weight: i64,
    first: i32,
    width: i32,
}
impl Term {
    // Each factor has magnitude at most 2^31 and every width fits
    // in i32. Only accumulation across terms needs the wider type.
    fn cost(&self, n: i32) -> i128 {
        i128::from(self.weight * i64::from(n))
    }

    fn bit(&self, n: i32) -> i32 {
        self.first + (n - 1)
    }
    // Each number has its own block of bits. The two orientations use
    // opposite ends of that block. Share these lookups across a check.
    fn minimum(&self, val: &impl Fn(i32) -> i8, cache: &mut [[i32; 2]]) -> i32 {
        if self.width == 1 {
            return i32::from(val(self.first) > 0);
        }
        let key = self.first.unsigned_abs() as usize;
        let s = usize::from(self.first < 0);
        if cache[key][s] >= 0 {
            return cache[key][s];
        }
        let (mut lo, mut hi) = (0, self.width);
        while lo < hi {
            let mid = lo + (hi - lo + 1) / 2;
            if val(self.bit(mid)) > 0 {
                lo = mid;
            } else {
                hi = mid - 1;
            }
        }
        cache[key][s] = lo;
        lo
    }
}

pub struct Linear {
    id: usize,
    guard: i32,
    terms: Vec<Term>,
    limit: i128,
}

impl Linear {
    pub fn inputs(&self, mut watch: impl FnMut(i32)) {
        watch(self.guard);
        for term in &self.terms {
            watch(term.first);
        }
    }

    pub fn post(
        c: &mut Cnf,
        out: &mut Vec<Self>,
        id: usize,
        bits: &[(i64, i32)],
        numbers: &[(i64, &Number)],
        &Comparison { op, target, when }: &Comparison,
    ) -> Result<(), Stopped> {
        let guard = when.unwrap_or(c.yes);
        for sign in [1i128, -1] {
            if (sign == 1 && op == Op::AtLeast) || (sign == -1 && op == Op::AtMost) {
                continue;
            }
            let mut limit = sign * i128::from(target);
            let mut terms = vec![];
            let mut add = |w: i64, low: i64, first: i32, width: i32| {
                let w = sign * i128::from(w);
                limit -= w * i128::from(low);
                if w == 0 || width == 0 {
                    return;
                }
                let first = if w > 0 {
                    first
                } else {
                    limit -= w * i128::from(width);
                    -(first + (width - 1))
                };
                terms.push(Term {
                    weight: i64::try_from(w.abs()).unwrap(),
                    first,
                    width,
                });
            };
            for &(w, p) in bits {
                add(w, 0, p, 1);
            }
            for &(w, x) in numbers {
                add(
                    w,
                    x.low,
                    x.bits.first().copied().unwrap_or(0),
                    x.bits.len() as i32,
                );
            }
            if limit < 0 {
                c.add([-guard])?;
            } else if terms.iter().map(|t| t.cost(t.width)).sum::<i128>() > limit {
                let sum = Self {
                    id,
                    guard,
                    terms,
                    limit,
                };
                if sum.terms.len() == 1
                    || (sum.terms.len() == 2 && sum.terms.iter().any(|t| t.width <= 32))
                {
                    sum.clauses(c)?;
                } else {
                    out.push(sum);
                }
            }
        }
        Ok(())
    }

    // For each threshold on the narrower term forbid the first value
    // of the other term that exceeds the budget. Zero is unconditional.
    fn clauses(&self, c: &mut Cnf) -> Result<(), Stopped> {
        let (a, b) = match &self.terms[..] {
            [a, b] if a.width <= b.width => (Some(a), b),
            [a, b] => (Some(b), a),
            [b] => (None, b),
            _ => unreachable!(),
        };
        for i in 0..=a.map_or(0, |t| t.width) {
            let x = if i == 0 { c.yes } else { a.unwrap().bit(i) };
            let rest = self.limit - a.map_or(0, |t| t.cost(i));
            if rest < 0 {
                c.add([-self.guard, -x])?;
                break;
            }
            let threshold = rest / i128::from(b.weight);
            if threshold < i128::from(b.width) {
                c.add([-self.guard, -x, -b.bit(threshold as i32 + 1)])?;
            }
        }
        Ok(())
    }

    pub fn check(
        &self,
        val: &impl Fn(i32) -> i8,
        out: &mut Vec<Step>,
        cache: &mut [[i32; 2]],
        watch: &Watch,
    ) -> Result<(), Stopped> {
        let active = val(self.guard);
        if active < 0 {
            return Ok(());
        }
        watch.steps(self.terms.len() as u32)?;
        // Each term can consume at most the slack above its current
        // minimum. Only the other minima are needed to justify that cap.
        let spare = self
            .terms
            .iter()
            .fold(self.limit, |left, t| left - t.cost(t.minimum(val, cache)));
        let reason = |skip: Option<usize>, cache: &mut [[i32; 2]]| {
            let mut why = Vec::new();
            if active > 0 {
                why.push(self.guard);
            }
            for (i, t) in self.terms.iter().enumerate() {
                if Some(i) != skip {
                    let n = t.minimum(val, cache);
                    if n > 0 {
                        why.push(t.bit(n));
                    }
                }
            }
            why
        };
        if spare < 0 {
            out.push(Step {
                rule: self.id,
                p: if active == 0 { -self.guard } else { 0 },
                why: reason(None, cache),
            });
        } else if active > 0 {
            for (i, t) in self.terms.iter().enumerate() {
                let min = t.minimum(val, cache);
                // Division of 128-bit values is expensive in Wasm. Most
                // terms can already reach their full width.
                if spare >= t.cost(t.width - min) {
                    continue;
                }
                // 0 <= spare < cost(width - min) fits in i64.
                let cap = min + (spare as i64 / t.weight) as i32;
                let p = -t.bit(cap + 1);
                if val(p) == 0 {
                    watch.steps(self.terms.len() as u32)?;
                    out.push(Step {
                        rule: self.id,
                        p,
                        why: reason(Some(i), cache),
                    });
                }
            }
        }
        Ok(())
    }
}
