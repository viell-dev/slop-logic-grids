//! Deductions from a snapshot of the SAT trail. Check in a fixed order
//! so that changing the set of inputs does not reorder unrelated reasons.
use crate::watch::{Stopped, Watch};
use crate::{areas::Areas, graph::Connected, schedule::Due, shapes::Shapes, together::Together};

// Signed, one-based literals. A step says the conjunction of why implies p
// (zero denotes a conflict). The callback returns -1, 0, 1 for false, open, true.
#[derive(Debug, Clone)]
pub struct Step {
    pub rule: usize,
    pub p: i32,
    pub why: Vec<i32>,
}
pub struct Number {
    pub low: i64,
    pub bits: Vec<i32>,
}
impl Number {
    pub fn high(&self) -> i64 {
        self.low + self.bits.len() as i64
    }
    pub fn ge(&self, k: i64, yes: i32) -> i32 {
        if k <= self.low {
            yes
        } else if k > self.high() {
            -yes
        } else {
            self.bits[(k - self.low - 1) as usize]
        }
    }
    pub fn range(&self, val: &impl Fn(i32) -> i8) -> (i64, i64) {
        (
            self.low + self.bits.partition_point(|&b| val(b) > 0) as i64,
            self.low + self.bits.partition_point(|&b| val(b) >= 0) as i64,
        )
    }
}
pub struct Rules {
    pub minima: Vec<[i32; 2]>,
    pub linear: Vec<crate::linear::Linear>,
    pub sums: Vec<(usize, Vec<i32>, i64)>,
    pub ints: Vec<Number>,
    pub connected: Vec<Connected>,
    pub together: Vec<Together>,
    pub areas: Vec<Areas>,
    pub shapes: Vec<Shapes>,
    pub yes: i32,
}
impl Rules {
    pub fn check(
        &mut self,
        val: &impl Fn(i32) -> i8,
        out: &mut Vec<Step>,
        due: &mut Due,
        watch: &Watch,
    ) -> Result<(), Stopped> {
        watch.steps(due.active.len() as u32 + 1)?;
        let (linear, other) = due.active.split_at(self.linear.len());
        let (sums, other) = other.split_at(self.sums.len());
        let (connected, other) = other.split_at(self.connected.len());
        let (together, other) = other.split_at(self.together.len());
        let (areas, shapes) = other.split_at(self.areas.len());
        self.minima.fill([-1; 2]);
        for (i, sum) in self.linear.iter().enumerate() {
            if !linear[i] {
                continue;
            }
            sum.check(val, out, &mut self.minima, watch)?;
            if out.last().is_some_and(|s| s.p == 0) {
                return Ok(());
            }
        }
        // At either tight bound all remaining terms are forced. Keep
        // repeated terms in the count even if they name the same bit.
        for (&(rule, ref xs, k), &run) in self.sums.iter().zip(sums) {
            if !run {
                continue;
            }
            watch.steps(xs.len() as u32)?;
            let mut lo = 0;
            let mut hi = xs.len() as i64;
            for &x in xs {
                match val(x) {
                    1 => lo += 1,
                    -1 => hi -= 1,
                    _ => (),
                }
            }
            if lo < k && k < hi {
                continue;
            }
            let sign = if lo >= k { 1 } else { -1 };
            let why: Vec<_> = xs
                .iter()
                .map(|&x| x * sign)
                .filter(|&p| val(p) > 0)
                .collect();
            if lo > k || hi < k {
                out.push(Step { rule, p: 0, why });
                return Ok(());
            }
            for &x in xs {
                if val(x) == 0 {
                    out.push(Step {
                        rule,
                        p: -sign * x,
                        why: why.clone(),
                    });
                }
            }
        }
        for (g, &run) in self.connected.iter().zip(connected) {
            if !run {
                continue;
            }
            g.check(val, out, watch)?;
            if out.last().is_some_and(|s| s.p == 0) {
                return Ok(());
            }
        }
        for (one, &run) in self.together.iter().zip(together) {
            if run {
                one.check(val, out, watch)?;
            }
        }
        let (inputs, other_inputs) = due.inputs.split_at_mut(self.areas.len());
        let areas = self.areas.iter_mut().zip(areas).zip(inputs);
        for ((a, &run), inputs) in areas {
            if !run {
                continue;
            }
            a.check(val, &self.ints, self.yes, inputs, out, watch)?;
            if out.last().is_some_and(|s| s.p == 0) {
                return Ok(());
            }
        }
        let shapes = self.shapes.iter_mut().zip(shapes).zip(other_inputs);
        for ((one, &run), inputs) in shapes {
            if run {
                one.check(val, inputs, out, watch)?;
            }
        }
        Ok(())
    }
}
