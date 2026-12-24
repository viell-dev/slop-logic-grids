# The rules engine, tested

What [Prototype 24](../../plans/prototype-24.md) set out to show, and what came out, in
December 2026. [The engine](../../plans/engine.md) says how it is put together.

**Every goal is met.** The engine reads the rules of a puzzle from a file and proves whether it has
exactly one answer. In none of these tests did it give a wrong proof.

## The goals

| Goal                            | Evidence                                                                                                                                                                                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Its verdicts are right          | Every piece and every ready-made rule is tested on small boards by trying all answers. 677,735 verdicts about random puzzles were the same as when trying every answer, and 9,055 about larger ones the same as from a second solver. [No verdict was wrong](#are-the-verdicts-right) |
| Rules mix freely                | [17 new puzzles](../../../crates/engine/puzzles/README.md) that each mix rules in another way. Without any one of its rules, each has more than one answer                                                                                                                            |
| It handles what we already have | All 24 examples of the designer whose scripts prove one answer are written as rules. The engine finds the same answers                                                                                                                                                                |
| It knows no puzzle types        | [49 of 50 puzzles](#puzzles-that-it-had-never-seen) that nobody had tried before fit, which is 98%. The goal was 90%                                                                                                                                                                  |
| It isn't about squares          | The random puzzles are on squares, triangles, hexagons and several levels, and so are the mixed ones. Only the files in `grids/` know a shape                                                                                                                                         |
| It is quick enough              | 125 of the 126 measurements on [the speed list](../../../crates/trials/speed/README.md) end within 10 seconds in a browser, which is 99%. The goal was 95%. [How fast it is](#how-fast-is-it)                                                                                         |
| It says what is wrong           | [74 broken files](../../../crates/rules/tests/messages.json), each with its message and the place that the message names                                                                                                                                                              |

## Are the verdicts right?

A program made random puzzles with rules out of all pieces, on [boards of a few
cells](../../../crates/trials/README.md). For each, the engine's verdict was compared with what
trying every answer gives. On boards up to 8 by 8, there are too many answers for that. There,
[MiniZinc](https://www.minizinc.org) had to agree, with a solver that other people made.

| Compared with | None    | Exactly one | More than one | Couldn't tell | Wrong |
| ------------- | ------: | ----------: | ------------: | ------------: | ----: |
| Every answer  | 149,534 | 44,990      | 483,211       | 2,683         | 0     |
| MiniZinc      | 377     | 3,807       | 4,871         | 264           | 0     |

"Couldn't tell" means that time ran out, or that numbers grew too large. It is never shown as a
proof. MiniZinc had no verdict 195 times, because its time ran out or it failed. Those aren't
counted here.

The same files gave the same results in the ordinary build and in WebAssembly, for all 170 puzzles
that were tried in both.

**Would the tests notice a mistake?** To find out, a program broke the crates `engine` and `rules`
on purpose, one small change at a time, 2,067 times. The tests noticed 1,802 of these. Some of the
other 265 could have led to a wrong verdict or a wrong board, and there are tests for these now. 56
only change how a rule reads in English, which is [left for Prototype
25](https://github.com/viell-dev/slop-logic-grids/issues/295). The rest make the engine slower or
change nothing, as far as reading the code and at least 690 random puzzles for each of them can
tell.

## Puzzles that it had never seen

Two agents that hadn't built the engine each took 25 existing puzzles that nobody had tried with it.
They wrote the rules with nothing but the documentation, and a program of their own that checks the
same rules. Then they compared the two, on right and on wrong answers. Half of the puzzles were
variants of Sudoku, and the others were of 25 different types.

- **49 of 50 fit.** Every rule could be stated, the engine told right answers from wrong ones, and
  its verdict was the expected one. Five of these needed a trick, such as numbers in place of a line
  that the player would draw.
- **One was too slow.** Its verdict took 8 to 11 seconds. In it, five given shapes can lie anywhere
  on the board.
- **One hides cells from the player** until they have entered digits. The engine has no words for
  that. It counts as a fit because it doesn't change which answer is right.
- **One mistake came to light.** The check called a right answer wrong if it left out a place where
  nothing goes. This is fixed.

The boards were mostly small, so this shows what the engine can state, not how fast it is. What the
agents missed is [a list for Prototype
25](https://github.com/viell-dev/slop-logic-grids/issues/291).

## How fast is it?

The speed list has 42 puzzles in the sizes that people publish, such as digits on 9 by 9 cells, and
shading and loops on 20 by 20. Each is measured with one answer, with several, and with none. The
clock includes reading the file, and the way to the worker and back.

| On a laptop | Within 10 seconds | Half take at most | 95% take at most |
| ----------- | ----------------: | ----------------: | ---------------: |
| Chromium    | 125 of 126        | 0.2 seconds       | 3.5 seconds      |
| Firefox     | 125 of 126        | 0.3 seconds       | 3.7 seconds      |

In both, the same puzzle ran out of time. It has several answers, and mixes shading, digits and sums
of what a cell sees. One more came close to the limit in Firefox, with 9,998 milliseconds. The page
keeps working during a proof, and can end it at any time.

**What is slow:**

- Digits together with a snake, or with sums of what a cell sees: up to 10 seconds on 9 by 9 cells.
- Digits that count along a loop or a path: up to 6 seconds on 81 triangles or 10 by 10 squares.
- Several given shapes that may lie anywhere: about 10 seconds for five of them on 7 by 6 cells.
- Bad luck. The same puzzle can take a second or a quarter of a minute, depending on the order of
  the search.

## Would several workers be faster?

A proof uses one thread. Two ways to use more were tried on a computer with six cores, on the 15
measurements of the speed list that take one thread longest: from 1 to 6 seconds. Nothing of this is
built in.

- **Race:** every thread proves the whole puzzle, and each searches in another order. The first
  verdict counts.
- **Share:** the puzzle is cut into 8 to 10 parts, one for every value of a cell, or for every way
  to fill in three sides. The threads take one part after another. This was done with four choices
  of a random place on every layer that the player fills in.

| Times as fast as one thread | 2 threads | 4 threads | 6 threads | Slower than one thread, with 4 |
| --------------------------- | --------: | --------: | --------: | -----------------------------: |
| Race, half reach at least   | 1.2       | 1.5       | 1.6       | 1 of 15                        |
| Share, half reach at least  | 0.9       | 1.2       | 1.3       | 25 of 100                      |

**It isn't worth it now.** Four workers need four times the memory, and usually save a third of the
time. Sharing is worse, because a proof learns from every dead end, and each part has to learn it
again. Cut at a bad place, a puzzle took five times as long.

A race does help when a search is unlucky. The same puzzle took from 1.2 to 17 seconds, depending
only on the order. So if puzzles of real authors run out of time later, a race is the first thing to
try. It needs no change to the engine but a number that sets the order.
