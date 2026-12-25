# Solver

Finds up to two answers to a list of conditions on yes-or-no values and numbers. It knows nothing
about puzzles. [How the engine is put together](../../docs/plans/engine.md) says where it fits.

```rust
use logic_grids_solver::{Condition, Model, solve};

let model = Model {
    bools: 2,
    show: vec![1],
    conditions: vec![Condition::Or(vec![1])],
    ..Model::default()
};
let started = std::time::Instant::now();
let outcome = solve(&model, &|| started.elapsed().as_secs() >= 10)?;
```

Test it with `cargo test -p logic-grids-solver`.

## Answers and limits

[model.rs](./src/model.rs) describes every condition. Literal 1 is the first yes-or-no value, and a
negative literal means the opposite. Numbers, places and states count from zero.

Look at `stopped` first. Only when it is false do the answers prove something: none means
impossible, one means that there is no other, and two means at least two. Only the values listed in
`show` tell two answers apart. In the example the second value can be either, but the answer is
still the only one. To tell answers apart by a number, give its values a literal each.

`stop` is asked often, and the search ends soon after it returns true. It can look at a clock or at
the memory in use. Answers found until then are kept. The solver itself reads no clock and has no
limit for memory. A model that names something it doesn't have is refused.

Factors, targets and the values of a number fit 32 bits. Every step between the least and the
greatest value of a number costs memory. Sums are added up in 128 bits.

## One of many

`solve_any(&model, &literals, &stop)` looks for an answer in which at least one of these literals
holds. It asks about one after the other and keeps what it learns. A question such as "is there
anywhere that these two differ?" falls apart like that. As a single condition it can take a hundred
times as long, because the search wanders between places that have nothing to do with each other.

## Many questions about one model

`solve_each(&model, &questions, &stop, &mut hear)` takes a list of questions: can all literals of
this one hold together? It tells `hear` whatever it finds out, as soon as it does. Each answer to
the model settles every question that holds in it, so there are far fewer searches than questions.
It asks about sixteen open ones at once: is there an answer to any of them? If not, all of them are
settled too.

## What can't be together

`clash(&model, &groups, &stop)` takes groups of literals, all of which are wished to be true. If
they can't be, it names a few that can't all be true. First it leaves out whole groups and then
single literals, one after another, until all that are left are needed. Each step is a search of its
own, but it keeps what the ones before it learned. `least` tells whether it could finish.

## Inside

[encode.rs](./src/encode.rs) translates conditions to clauses and propagators. A propagator either
finds a conflict or forces a literal, giving the assignments that prove it. BatSat uses these
reasons when learning clauses. [schedule.rs](./src/schedule.rs) skips unchanged conditions between
decisions. A full check still runs before accepting an answer. A clause excluding the first visible
assignment starts the second search.

Long work counts its steps in [watch.rs](./src/watch.rs) and passes on that it was stopped. When a
propagator stops halfway, it claims nothing, and the search ends before it believes a result.

The tests enumerate tiny models and check each deduction against its own condition in isolation. For
a count compiled over auxiliary literals, the test checks the bound directly on those literals.
Other tests stop the search at every possible step.
