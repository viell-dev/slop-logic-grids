# Engine

Proves how many answers a puzzle has: none, exactly one, or more. When it can't tell, it says why.
[How the engine is put together](../../docs/plans/engine.md) says where it fits.

```rust
use logic_grids_engine::rules::Puzzle;
use logic_grids_engine::{Verdict, prove};

let puzzle = Puzzle::read(text)?;
let started = std::time::Instant::now();
match prove(&puzzle, &|| started.elapsed().as_secs() >= 10) {
    Verdict::None => println!("It has no answer."),
    Verdict::One(answer) => println!("This is the only answer: {answer:?}"),
    Verdict::More(one, other) => println!("Both of these are right: {one:?} {other:?}"),
    Verdict::Unknown { why, .. } => println!("Nobody knows: {why:?}"),
}
```

`judge` tells whether an answer that somebody made is right, also when the rules need choices that
the player never sees. The crates [`rules`](../rules/README.md) and [`solver`](../solver/README.md)
come with this one, as modules. Three small puzzles in [`puzzles/`](./puzzles/) show what a file
looks like. Test the crate with `cargo test -p logic-grids-engine`.

## How a verdict comes about

1. `translate` goes through the rules and turns them into plain conditions for the solver. It uses
   the same meanings of pieces as the checker does. A yes or no is a value that the solver has yet
   to find, or already certain.
2. The solver looks for an answer, and then for one that looks different to the player.
3. The checker, which knows nothing about conditions, looks at every answer that was found.

If the checker refuses an answer, the engine has a mistake, and it panics instead of giving a
verdict. That catches conditions that allow too much. Conditions that forbid too much would hide an
answer, which only tests can find.

## Where things are

| Module                  | Holds                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `prove.rs`              | The verdict, and judging a single answer                                                   |
| `translate/open.rs`     | The mode in which a yes or no and a number stand for something that the solver has to find |
| `translate/builder.rs`  | The conditions made so far, and helper values. The same thing is never said twice          |
| `translate/pairs.rs`    | Rules about one or two places. They become lists of the pairs that are forbidden           |
| `translate/webs.rs`     | What hangs together. It uses the solver's fast conditions for areas wherever a rule allows |
| `translate/simplify.rs` | Leaves out what nothing needs, and works out what is certain before the search starts      |

## What makes a rule fast or slow

- A rule in other words often becomes the same conditions, so the author's choice of words matters
  little. A test compares some.
- Areas are fast when a rule asks for their size, for a sum over them, or whether things are in one
  piece. To compare two particular cells, every area has to be named by its first cell, which is
  slower.
- `same shape` between two groups that both depend on the answer is only fast enough on boards of
  about five by five. Printed shapes are fine on larger ones.
- Numbers go up to a billion, one number can have up to 100,000 values, and there can be up to two
  million conditions. A rule that needs more is named in the verdict, and nothing is claimed.
