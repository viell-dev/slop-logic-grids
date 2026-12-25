# Trials

Tries the engine on puzzles that a program makes up, for as long as you let it. A mistake in the
rules, the translation or the solver shows as soon as two ways to an answer don't agree. Nothing
else depends on this crate.

`cargo test -p logic-grids-trials` compares 300 puzzles, and every change gets that. **Before a
change to the engine or to what is below it is merged, compare many more**, on a computer that can
work undisturbed:

```sh
cargo build --release -p logic-grids-trials
target/release/trials every 600
MINIZINC=/path/to/minizinc target/release/trials judge 600
target/release/trials speed
```

The first two run on all processors for as many seconds as the number says, and end with how often
they saw each verdict. The next number says which puzzle comes first: the same number always makes
the same puzzle. So after a failure, start with the number it names.

## Every answer

`trials every` makes boards of a few cells with random rules, tries every answer with the checker,
and compares:

- the verdict, with and without shorter ways to say rules about few places
- what `judge` says about right answers, and about those with one place changed
- the verdict once more, with a part of one answer printed
- what `possible` says about every place and everything that can stand there, in each of its
  reports, at the end, and when it is stopped somewhere on the way
- when there is no answer, which rules can't hold together: everything else has to break one of
  them, and no rule or place may be named without need
- whether some of the rules mean the same as others

When the rules allow nothing, it takes them away one by one until they allow something.

## MiniZinc

On larger boards there are too many answers to try. There, [MiniZinc](https://www.minizinc.org) is
the judge. `minizinc.rs` writes the rules down for it in the plainest way, and it answers with
solvers that other people made. `trials judge` begins with a board and an answer to it, and prints
more and more of that answer until only one is left. It compares the verdict just before that, just
after, and with one place printed falsely.

It has been used with MiniZinc 2.11.1 and its solver `cp-sat`. Name another solver after the first
puzzle. It also needs the program `timeout`, which is part of Linux.

## How the puzzles are made

`boards.rs` makes the board, its layers and what is printed on it. `writer.rs` writes rules out of
all pieces. Two out of three puzzles have an answer from the start: a rule that this answer breaks
is turned into its opposite, or left out. Otherwise most random rules would contradict each other.

A new piece has to come up in `writer.rs`. A test fails until it does.

## Speed

`trials speed` proves the puzzles of [the speed list](./speed/README.md). `trials possible` takes
those of them that have several answers, and finds out what can stand where.

## Another build

`trials lines` prints random puzzles with what the engine says about each. `trials list` prints the
speed list and the puzzles in `crates/engine/puzzles/` in the same way. The [package for
browsers](../../packages/engine/README.md#building) compares that with the WebAssembly build.
