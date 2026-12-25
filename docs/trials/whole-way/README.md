# From an idea to a solved puzzle, tested

What [Prototype 26](../../plans/prototype-26.md) set out to show, and what came out, in
December 2026.

**All five goals are met.** Newcomers put 30 broken puzzles right, and others who had nothing but
Player solved every one of them. All of these newcomers were agents. The owner agreed to the plan
and [tries the program later](https://github.com/viell-dev/slop-logic-grids/issues/301), so nobody
can say yet how a person gets on with it.

## The goals

| Goal                          | Evidence                                                                                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An author can repair a puzzle | [**30 of 30**](#can-an-author-repair-a-puzzle) ended up as they were meant to be. The goal was 27                                                                                                                                                                |
| The file works for a solver   | Player accepted the right answer of all 30, and refused each with one wrong or missing mark. Other testers [solved **30 of 30**](#can-a-solver-finish-it). The goal was 90%                                                                                      |
| It never claims too much      | None of the [random comparisons](#are-the-verdicts-right) shows a wrong verdict or a wrong "settled"                                                                                                                                                             |
| It is quick enough to help    | For **39 of the 42** puzzles, everything is known within 10 seconds, in Chromium and in Firefox on a laptop. The goal was 38. Three take longer: one with a loop, one with a snake and one where cells see each other. A search stops at once when it is told to |
| What worked still works       | All tests pass, also on the website without the engine. There, a design with rules can be changed and saved, and keeps them                                                                                                                                      |

## Can an author repair a puzzle?

Six agents took the part of someone who makes puzzles as a hobby. They knew neither the code nor the
engine. They had the program, its help and [the guide](../../guide/draw.md), a mouse, a keyboard and
pictures of the window. Each got five puzzles, and was told that something had gone wrong in each,
but not what. Only the rules in words were surely right.

The puzzles come from the two rounds of [the last trial](../rules-view/README.md), with the rules
that its testers gave them. A program put one mistake into each. In 11 of them, End was empty as
well.

| What was wrong                         | Puzzles | Repaired |
| -------------------------------------- | ------: | -------: |
| Several answers, as a clue was missing | 10      | 10       |
| No answer, as a clue was changed       | 10      | 10       |
| End was wrong                          | 5       | 5        |
| A rule didn't mean what the words say  | 5       | 5        |

A puzzle counts as repaired if

- its rules in words allow exactly one answer. Programs that have nothing to do with the engine
  tried all answers for that,
- End has that answer,
- the rules in the program take that answer, and refuse one that only breaks a single rule, where
  there is one,
- and neither the words nor more than three marks in Start were changed.

So printing the whole answer or taking a rule out doesn't count. Eight of the ten lost clues were
replaced by another one that does the same, as the testers were allowed to.

**The checking program was changed after the results were in,** as it was too narrow in three
places. It didn't know that a new digit in another weight is still a digit, or that a new dot in
another style is still a dot. It also refused every change to the grids, although one tester had
only added a place for clues above. Without these changes, some good repairs would have counted as
bad.

**What helped most** was that Prove outlines the cells that differ, "End has something else in 1
cell", All answers, and Copy the answer to End.

## Can a solver finish it?

Six other agents took the part of someone who likes to solve puzzles. Each got five of the repaired
files in Player, and nothing else. All 30 ended with "Solved!", and nobody opened Help.

Mostly they paused over the words of the rules, which the program can't help with. A few wondered
whether a row without a clue may hold anything. In _Last Orchard_ two numbers stand at a step in the
outline, where they could belong to a row or to a column.

## What they stumbled over

| What happened                                                                                              | Now                                                                    |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Ctrl+A in a number that was being edited selected every mark of the drawing. All six authors ran into that | It takes the number, and the next key replaces it                      |
| "Some places stay empty" sounded like a setting that allows blanks                                         | "Not every place gets one"                                             |
| Player said which grid a tool works on where there is only one                                             | It doesn't say so there                                                |
| "Right-click a clue outside the answer places to cross it out" took a second reading                       | "A right click also crosses out a clue, except where an answer can go" |

**What stays:** a new mark often didn't look like the ones that were there, and then no rule was
about it. The program shows which clues would tell something, but doesn't suggest one that settles
the puzzle. Long rules made of blocks are hard to compare with the words. [The list for
later](https://github.com/viell-dev/slop-logic-grids/issues/350) has all of that.

Agents aren't people. They read every word and don't get bored, and they are quick with small logic
puzzles. The puzzles are small too: most have 4 to 6 cells to a side. So this shows that newcomers
can go the whole way, and not that they would like it.

## Are the verdicts right?

| What was compared                                                                                                                                        | How many | Wrong |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------: | ----: |
| Small drawings that a program made up, with marks, answer tools and rules. The designer read them, and the verdict was compared with trying every answer | 107,800  | 0     |
| What can stand on every place in some answer, compared with trying every answer, also when the search was stopped early                                  | 186,522  | 0     |

The drawings had 77 sorts of marks and kinds of grid, 1,400 drawings for each. For 13 of them the
engine couldn't tell. To see whether such a test notices anything, 23 mistakes were planted in the
code that reads marks. The drawings found 22, and a test of its own finds the last.

Before any of this counted, the drawings had found three real mistakes. The worst gave a wrong
"exactly one", as a run of coloured cells went on across a hole in the grid. All three are fixed.

## What else was tested

- **[Eight whole journeys](../../../apps/designer/e2e/journeys.spec.ts)** in the browser go from an
  empty sheet or an example to a solver who stops halfway, comes back and finishes. Each refuses one
  mistake before it says "Solved!". They pass in Chromium and in Firefox.
- **30 kinds of damaged files:** 12 are refused with a reason. 18 open with everything that is wrong
  in sight, and it can be taken out.
- **Tests that fail by chance:** the whole browser suite ran again and again on a computer with
  three to six times as much to do as it could. Some tests only waited too briefly, but others had
  found mistakes in the program, which are
  [fixed](https://github.com/viell-dev/slop-logic-grids/pull/351). A number changed back while
  somebody typed it, if a proof was running. A slow computer did nothing but draw while a search
  reported its progress. And the last stroke could get lost when a page was loaded again right after
  it. With all of that fixed, the suite passed twelve times out of twelve.

### The puzzles

Open any of them in Designer to see its rules. [A
test](../../../apps/designer/src/meaning/trial.test.ts) proves all of them again with every change,
and checks that each takes its answer and refuses it with a mark missing.

| Puzzle                                          | What was wrong                                                           | What the tester changed                                                                          |
| ----------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| [Afterimage](./puzzles/afterimage.json)         | A rule too many: shaded cells never touch                                | Took it out                                                                                      |
| [Alder Wing](./puzzles/alder-wing.json)         | A rule was also about cells that only touch at a corner                  | Changed it to sides only                                                                         |
| [Aqueduct](./puzzles/aqueduct.json)             | A clue said 6 instead of 5                                               | Put it right                                                                                     |
| [Birch Hill](./puzzles/birch-hill.json)         | A dot was missing                                                        | Put one in another place                                                                         |
| [Breakwater](./puzzles/breakwater.json)         | End lacked a wall                                                        | Copied the answer to End                                                                         |
| [Copper Dust](./puzzles/copper-dust.json)       | End lacked a shaded cell                                                 | Copied the answer to End                                                                         |
| [Hearth](./puzzles/hearth.json)                 | A clue said 1 instead of 0, and End was empty                            | Put it right                                                                                     |
| [Inkwell](./puzzles/inkwell.json)               | A clue said 3 instead of 2                                               | Put it right                                                                                     |
| [Juniper](./puzzles/juniper.json)               | A rule said that digits differ by 1, not by 2                            | Changed the number                                                                               |
| [Lampwick](./puzzles/lampwick.json)             | A dot was missing                                                        | Put one in another place. It looked different, so its rule was copied for it                     |
| [Last Orchard](./puzzles/last-orchard.json)     | A clue was missing                                                       | Found the same one                                                                               |
| [Little Harbour](./puzzles/little-harbour.json) | A clue was missing, and End was empty                                    | Put one beside another row. Also gave the program a rule that it had lacked since the last trial |
| [Mallow Court](./puzzles/mallow-court.json)     | A line was missing, and End was empty                                    | Printed a digit instead                                                                          |
| [Market Awning](./puzzles/market-awning.json)   | A digit in End was wrong                                                 | Copied the answer to End                                                                         |
| [Market Day](./puzzles/market-day.json)         | A dot was missing, and End was empty                                     | Printed a digit instead                                                                          |
| [Paper Kite](./puzzles/paper-kite.json)         | A cage said 8 instead of 7                                               | Put it right                                                                                     |
| [Pinwheel](./puzzles/pinwheel.json)             | A clue said 3 instead of 2, and End was empty                            | Changed another clue, which does as well                                                         |
| [Plasterwork](./puzzles/plasterwork.json)       | A rule took the largest digit instead of the smallest, and End was empty | Changed the word                                                                                 |
| [Pumice Steps](./puzzles/pumice-steps.json)     | A cage said 7 instead of 6, and End was empty                            | Made it 3, which does as well                                                                    |
| [Quarry Gate](./puzzles/quarry-gate.json)       | A clue said 4 instead of 3                                               | Put it right                                                                                     |
| [Snowlight](./puzzles/snowlight.json)           | End had a shaded cell too many                                           | Copied the answer to End                                                                         |
| [Stone Table](./puzzles/stone-table.json)       | A dot was missing, and End was empty                                     | Printed a digit instead                                                                          |
| [Stonefruit](./puzzles/stonefruit.json)         | The rule for one shaded cell in each line was missing                    | Took it from the ready-made ones                                                                 |
| [Tarn Light](./puzzles/tarn-light.json)         | A printed digit was 3 instead of 1                                       | Put it right                                                                                     |
| [The Long Shelf](./puzzles/the-long-shelf.json) | A cage said 5 instead of 6, and End was empty                            | Put it right                                                                                     |
| [The Millpond](./puzzles/the-millpond.json)     | End had a loop that breaks the first rule                                | Copied the answer to End                                                                         |
| [Tideline](./puzzles/tideline.json)             | A clue was missing                                                       | Found the same one                                                                               |
| [Turnstile](./puzzles/turnstile.json)           | A line was missing, and End was empty                                    | Printed a digit instead                                                                          |
| [Upper Landing](./puzzles/upper-landing.json)   | A printed digit was missing                                              | Put two clues above the grid, in a place made for them                                           |
| [Willow Screen](./puzzles/willow-screen.json)   | A clue said 1 instead of 2, and End was empty                            | Put it right                                                                                     |
