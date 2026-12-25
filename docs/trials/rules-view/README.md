# The Rules view, tested

What [Prototype 25](../../plans/prototype-25.md) set out to show, and what came out, in
December 2026.

**Seven of the eight goals are met,** one of them with an exception that the owner agreed to. An
author gives a drawn puzzle its rules and learns whether it has exactly one answer, and newcomers
manage that with nothing but the program and its help. The owner approved the prototype on 25
December 2026. [Their own try](https://github.com/viell-dev/slop-logic-grids/issues/301) comes
later, so nobody can say yet whether it makes sense to a person.

## The goals

| Goal                        | Evidence                                                                                                                                                                                                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No one has to write a file  | **23 of 24.** So many examples get their rules in the panel, and the verdict is that of the rules written by hand. [One is left out](#the-one-that-is-left-out), as agreed with the owner                                                                         |
| Most authors need no blocks | 21 of the 24 examples need ready-made rules only. The goal was 16                                                                                                                                                                                                 |
| Someone new can do it       | [29 of 30 puzzles](#can-someone-new-do-it) got the right verdict, which is 97%. The goal was 90%. A first round had missed it with 87%                                                                                                                            |
| It makes sense to a person  | **Still open.** The owner [tries it later](https://github.com/viell-dev/slop-logic-grids/issues/301) with a puzzle of their own                                                                                                                                   |
| Suggestions help            | All 54 ready-made rules that our examples with an answer need are among the first three on offer for their mark                                                                                                                                                   |
| It never claims too much    | Every change takes the verdict away, and a rule with a gap proves nothing. Of 476 rules that somebody could take by mistake, the answers of our examples break 289, and [the panel says so for each of them](../../../apps/designer/src/meaning/examples.test.ts) |
| It sees through a disguise  | 19 of [20 familiar rules in other words](../../../crates/engine/tests/engine/disguised.json) are recognised, and none of 20 that only look the same                                                                                                               |
| Nothing else gets worse     | The tests of Designer and Player pass on the website with the engine and on the one without                                                                                                                                                                       |

## Can someone new do it?

Agents took the part of someone who makes puzzles as a hobby. They knew neither the code nor the
engine, and were told to use nothing but the program and its help. They had a mouse, a keyboard and
pictures of the window. Each got five drawn puzzles with their rules in words, had to give the
program these rules, and then say how many answers there are.

All puzzles are new. Another agent made them without knowing the ready-made rules, and found their
answers with a program of its own.

| Round                                                   | Testers | Puzzles | Right verdict  | Goal |
| ------------------------------------------------------- | ------: | ------: | -------------: | ---: |
| First                                                   | 6       | 30      | 26, or 87%     | 90%  |
| Second, after changes, with new testers and new puzzles | 6       | 30      | **29, or 97%** | 90%  |

A right verdict could be luck. So the rules of every tester were checked against all right answers
that are known, and against answers that only break one rule. In both rounds, wherever the verdict
was right, the rules meant what the words said.

**What went wrong:**

- **First round:** two testers gave up on a rule. One couldn't tell the clues at the left from those
  at the top, and one didn't find the end of a line. Two more got a wrong verdict, because the
  program decided something without a word: that nothing is painted in a line without a clue, and
  that `3·1` in one clue is no number.
- **Second round:** one tester gave up on _Latticework_, where shading depends on the cell that is
  mirrored across the middle. It can be built from how many cells lie to the left of one cell and to
  the right of the other, but nobody would think of that. In the file below, that rule isn't the
  tester's. It was built afterwards.

**What the testers stumbled over, and what changed:**

| What happened                                                   | Now                                                      |
| --------------------------------------------------------------- | -------------------------------------------------------- |
| Clues at the left and at the top could only have the same rules | A button tells them apart                                |
| Nobody found the end of a line                                  | "The line ends at …" and "passes through …" are on offer |
| The names of some fields meant nothing to anyone                | They have other names, such as "run number"              |
| The sentence said cell A where the blocks said cell B           | Both use the same letters                                |
| "All cells" and Enter took "all light orange cells"             | Enter takes the closest words                            |
| A block lost its places when it was exchanged                   | It keeps them                                            |
| "Clue (2)" said nothing                                         | Its colour does: "brown clue"                            |

**What stays hard:** the rules that nobody made ready. The testers built 46 rules out of blocks in
the second round and took 56 ready-made ones. The built ones took them longest, and are where they
were unsure. They also missed blocks for a mirrored cell, for triangles that point up or down, and
for a line that turns, and a way to copy a rule. [The list for
later](https://github.com/viell-dev/slop-logic-grids/issues/291) has all of that.

Agents aren't people. They read every word, don't get bored, and can't say whether it is fun. So the
owner's own try is a goal by itself.

### The puzzles of the second round

Open any of them in Designer to see its rules. [A
test](../../../apps/designer/src/meaning/trial.test.ts) proves all of them again with every change.

| Puzzle                                    | Grid      | What is in it                                                                                       | Ready-made rules | Built | Answers |
| ----------------------------------------- | --------- | --------------------------------------------------------------------------------------------------- | ---------------: | ----: | ------- |
| [Afterimage](./puzzles/afterimage.json)   | Triangles | Shading. Clues count neighbours that are like their own cell                                        | 1                | 1     | One     |
| [Aqueduct](./puzzles/aqueduct.json)       | Squares   | Two colours, counted differently above and below than left and right                                | 0                | 3     | One     |
| [Birch Hill](./puzzles/birch-hill.json)   | Squares   | A path that turns at some dots and runs straight at others, depending on the row                    | 6                | 2     | One     |
| [Breakwater](./puzzles/breakwater.json)   | Squares   | Rooms that are as wide as they are high. Clues count the rows of a room                             | 1                | 4     | One     |
| [Clay Tablet](./puzzles/clay-tablet.json) | Squares   | Digits and cages                                                                                    | 2                | 0     | None    |
| [Copper Dust](./puzzles/copper-dust.json) | Squares   | Digits and shading that depend on each other, around the end of a row too                           | 1                | 2     | One     |
| [Eaves](./puzzles/eaves.json)             | Triangles | Every digit exactly twice in a row, and corners with sums                                           | 1                | 3     | None    |
| [Gable](./puzzles/gable.json)             | Squares   | Digits, dots, and corners with the largest sum of two digits                                        | 2                | 1     | One     |
| [Harbour](./puzzles/harbour.json)         | Squares   | A path past dots of three colours. Clues count the cells that it visits in a line                   | 5                | 0     | Several |
| [Hearth](./puzzles/hearth.json)           | Squares   | Two symbols. Corners compare what lies diagonally across                                            | 0                | 3     | One     |
| [Inkwell](./puzzles/inkwell.json)         | Squares   | Digits, lines, and sums between the 1 and the 4                                                     | 3                | 0     | One     |
| [Juniper](./puzzles/juniper.json)         | Squares   | Digits, dots for differences, and lines with digits between their ends                              | 3                | 0     | One     |
| [Lampwick](./puzzles/lampwick.json)       | Squares   | Digits, dots for odd ones, and clues that multiply the first digit by the way to the 4              | 2                | 2     | One     |
| [Latticework](./puzzles/latticework.json) | Squares   | Digits and shading that depend on the mirrored cell                                                 | 2                | 1     | Several |
| [Market Day](./puzzles/market-day.json)   | Squares   | Digits, dots, and clues with the second largest digit around them                                   | 2                | 2     | One     |
| [Paper Kite](./puzzles/paper-kite.json)   | Squares   | Digits, cages, and lines whose first digit is the sum of the others                                 | 3                | 0     | One     |
| [Pinwheel](./puzzles/pinwheel.json)       | Squares   | Two symbols. Corners count neighbours that differ                                                   | 0                | 4     | One     |
| [Plasterwork](./puzzles/plasterwork.json) | Triangles | Every digit exactly twice in a row, dots, and corners with the smallest digit times how many differ | 1                | 2     | One     |
| [Rain Gauge](./puzzles/rain-gauge.json)   | Squares   | Digits, dots for sums, and a weighted sum of two digits beside each line                            | 2                | 1     | Several |
| [Sea Glass](./puzzles/sea-glass.json)     | Squares   | Rooms of 3 to 5 cells. Clues count neighbours in the same room                                      | 1                | 3     | None    |
| [Slate Roof](./puzzles/slate-roof.json)   | Squares   | A loop along the sides, with sides that it can't use                                                | 3                | 0     | Several |
| [Snowlight](./puzzles/snowlight.json)     | Triangles | Shading. Corners compare the triangles that point up and down                                       | 1                | 1     | One     |
| [Stillwater](./puzzles/stillwater.json)   | Squares   | Rooms that aren't rectangles. Clues count the cells above and below in the same room                | 1                | 4     | Several |
| [Stonefruit](./puzzles/stonefruit.json)   | Squares   | Digits, and one shaded cell in every line that is never the largest in its box                      | 3                | 2     | One     |
| [Sundial](./puzzles/sundial.json)         | Squares   | Digits, lines whose ends make up half the sum, and clues that count even neighbours                 | 1                | 2     | Several |
| [Tideline](./puzzles/tideline.json)       | Squares   | Shading around a hole. Clues count the groups in a row                                              | 0                | 2     | One     |
| [Turnstile](./puzzles/turnstile.json)     | Squares   | Digits, rising lines, and corners with the difference of two products                               | 2                | 1     | One     |
| [Understory](./puzzles/understory.json)   | Squares   | Shading, counted beside cells and in lines                                                          | 2                | 0     | None    |
| [Waymark](./puzzles/waymark.json)         | Squares   | Stars in cages and lines                                                                            | 3                | 0     | Several |
| [Windbreak](./puzzles/windbreak.json)     | Squares   | A loop along the sides that turns at every dot                                                      | 2                | 1     | None    |

## The one that is left out

In [cut-out-word-search](../../../apps/designer/examples/cut-out-word-search.json), words from a
list lie on the board in any direction, also slantwise and across each other. The engine can check
it with a file written by hand. The panel can't, as it has no letters, no words and no strokes that
overlap. That would be a good deal of work for a single kind of puzzle. Drawing and playing it works
as ever, and no puzzle needs rules. So the owner [agreed to leave it
out](https://github.com/viell-dev/slop-logic-grids/issues/299).

## Do the sentences say what the rules mean?

A wrong word can turn a rule into its opposite for whoever reads it. [A
table](../../../crates/rules/tests/wordings.json) has 131 rules that use every piece in every way in
which it reads differently, with their sentences and their blocks. Each line was read against its
rule.

**Would the tests notice a wrong word?** To find out, a program broke the code that writes the
sentences and the blocks, one small change at a time. At first, the tests missed 152 of 750 changes,
and among them were some that turn a sentence into its opposite. The table and a few more tests
notice these now. 24 are left. 16 of them don't touch the words, and belong to what [the engine's
own report](../rules-engine/README.md#are-the-verdicts-right) covers. The other 8 change nothing
that a reader would see, as far as reading the code can tell. They are about rules that are nested
too deeply to be read, for example.

## What it can't do

- Shapes in blocks, as on signs that show the shape of an area, work on squares only.
- The program tells an author when a rule is a familiar one in other words, but not when two rules
  are one together.
- "One path" isn't recognised when it is said by counting cells and the lines between them.
- A proof can end without a verdict when its time is up. The author can then give it more. [How long
  proofs take](../rules-engine/README.md#how-fast-is-it) is in the report on the engine.
