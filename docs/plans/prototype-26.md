# Prototype 26 · From an idea to a solved puzzle

With [Prototype 25](./prototype-25.md) an author can draw a puzzle, give it rules and prove it. Each
part works, but the way through all of them has gaps. **In Prototype 26 an author gets from "more
than one answer" to exactly one, and hands over a file that somebody else can finish.** Along the
way, that whole journey gets tested much harder.

**It is finished.** [What came out](../trials/whole-way/README.md) has the evidence for every goal.

## Decided by the owner

On 25 December 2026 the owner [agreed to this
plan](https://github.com/viell-dev/slop-logic-grids/issues/329), without one of its parts:

- **No verdict shows while the author draws,** not even with a switch. Authors draw first and give
  the rules afterwards. While they draw, they may weigh up several ideas or be halfway through a
  change, and nothing should judge that. Only Rules judges a puzzle, as in Prototype 25.

## What happened before

Two agents went the whole way separately, in the program of Prototype 25. No verdict about the
number of answers was wrong. This is what went wrong around it:

**When the puzzle goes to a solver**

- End can lack a cell without the author noticing the consequence. A solver who leaves that cell
  empty is told "Solved!". One who fills it in correctly isn't.
- Rules says "Exactly one answer. It is the one in End", while the keypad in Play lacks a digit of
  that answer. End warns about this, but Rules doesn't, and in Play there is then nothing to check.
- The verdict doesn't mention a wrong shade in End when the digit in the same cell is missing
  ([#327](https://github.com/viell-dev/slop-logic-grids/issues/327)).
- The one answer that was found can't be copied into End. The author has to enter it again by hand.

**While the author works on it**

- After "More than one answer" you see two answers and where they differ. Where they agree, you
  don't know whether all others agree too.
- The proof is thrown away when you look at Start, even if you change nothing there.
- A rule built from blocks fails with "End breaks this rule", and you have to work out the numbers
  yourself.
- A damaged rule stops Prove and appears in no list
  ([#328](https://github.com/viell-dev/slop-logic-grids/issues/328)).
- 31 of the 33 examples open without rules, although our tests have the rules for 24 of these.

## What an author can do afterwards

The order is the order of value.

### 1. Hand over a puzzle that works

After Prove, Rules answers three separate questions instead of mixing them:

1. **How many answers are there?**
2. **Does End show the right one?** What is missing and what is wrong are both named.
3. **Can a solver enter it and get "Solved!"?** If not, it says what is in the way, such as a digit
   that the keypad lacks, and leads to where that is set.

**Copy the answer to End** does what it says, for a puzzle with exactly one answer. One Undo takes
it back. Nothing here prevents saving, sharing or playing, and a puzzle without rules is never told
that something is missing.

### 2. Keep the proof

Leave Rules to edit the drawing and come back: if nothing changed that the proof is about, it is
still there. A running proof goes on meanwhile. A change that matters takes it away, and Undo brings
it back. Comparing with End and with the keypad is always done afresh.

### 3. See what is still open

Take a small puzzle: digits from 1 to 5, none twice in a row or column, a thermometer and four dots.
It has five answers. Today you see two of them. With a switch in Rules you would see this, where a
single digit is the same in every answer:

|       |         |       |       |           |
| :---: | :-----: | :---: | :---: | :-------: |
| **1** | 2 3     | 3 4   | 3 5   | 2 3 4 5   |
| 3 5   | 1 2     | 4 5   | 2 4   | 1 2 3 4 5 |
| **4** | 3 5     | **2** | **1** | 3 5       |
| **2** | 4 5     | 1 3 5 | 3 5   | 1 4 5     |
| 3 5   | 1 3 4 5 | 1 3   | 2 4   | 1 2 4     |

So you see where a clue would help. Printing a 5 in the fourth row, second column, leaves exactly
one answer here.

- You choose what to look at: digits, shading, or lines and walls. "Empty" can be one of the
  possibilities.
- A place shows what is proven, and looks different while it is still being worked out. An
  unfinished search never passes as a result.
- Two possibilities in different cells needn't go together. The program says so.
- This is for the author. It is never part of the drawing, and the player never sees it.

### 4. Correct a rule more easily

- The common rules show the numbers: "The digits add up to 75, not 74."
- A rule can be copied, and changed for other marks.
- After Undo you are back in the gap that you were filling.
- The examples come with their rules, so there is something to look at and to change.

## Can the engine do the third part?

Probably. I tried it in a copy outside the repository, on the 42 puzzles of our speed list, on a
laptop, and not in a browser yet.

| Puzzles with several answers        | Everything known within 10 seconds        |
| ----------------------------------- | ----------------------------------------- |
| Most clues are there                | 40 of 42, half of them within 0.9 seconds |
| Only a third of the clues are there | 17 of 23. Five more have no answer at all |

With most clues in place, about nine out of ten places were settled. With a third, usually none
were. **So it helps when a puzzle is nearly finished, and says little about an empty board.**

## Testing and hardening

This runs along with the steps. Each item has an end, and nobody looks for more cases after that.

- **From the drawing to the rules.** The engine was compared with trying every answer, for 677,735
  random puzzles. The step before it, which turns a drawing into rules, was only tested with our own
  puzzles. A mistake there would give a wrong "exactly one" just the same. So a program draws random
  small puzzles from a description, and the verdict has to be the one that trying every answer gives
  for the description. _Ends after 100,000 puzzles without a wrong verdict, in which every sort of
  mark that rules can read, on squares and on triangles, occurs at least 1,000 times._
- **What is still open** is compared in the same way, for every place and every possibility, also
  when the search was stopped early.
- **Eight whole journeys in the browser,** from drawing to a solver who stops halfway, comes back
  and finishes: a new number puzzle, a changed example, digits with shading, a loop, walls between
  areas, two grids, a rule made of blocks, and a puzzle without any rules. _Each ends with the right
  answer accepted and one with a single mistake refused, in Chromium and Firefox._
- **Damaged files.** A list of 30 kinds. _Each is refused with a reason, or opens with everything
  that is wrong in sight and removable. No rule attaches itself to another mark._
- **Tests that fail by chance.** One of my new tests did so twice in two days. It is fixed, but
  others may be as weak. _The whole browser suite runs ten times on an overloaded computer, every
  failure is explained and fixed, and failed checks keep their pictures
  ([#232](https://github.com/viell-dev/slop-logic-grids/issues/232))._

## Finished when

| Goal                          | Evidence                                                                                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An author can repair a puzzle | New testers get 30 puzzles with something wrong, the rules that were meant, and what they may change: 10 have several answers, 10 none, 5 a wrong End, 5 a wrong rule. At least 27 end up as they were meant to be. A program checks that, so printing the whole answer or deleting a rule doesn't count |
| The file works for a solver   | Player accepts the right answer of **every** repaired puzzle, and refuses one with a single mistake. Other testers who have nothing but Player solve at least 90% of them                                                                                                                                |
| It never claims too much      | None of the random comparisons shows a wrong verdict or a wrong "settled"                                                                                                                                                                                                                                |
| It is quick enough to help    | For at least 90% of the 42 puzzles with most of their clues, everything is known within 10 seconds, in Chromium and in Firefox on a laptop. Stop works at once. The others are reported too                                                                                                              |
| What worked still works       | All tests pass, also on the website without the engine. There, a design with rules can be changed and saved without losing them                                                                                                                                                                          |

The owner's own try ([#301](https://github.com/viell-dev/slop-logic-grids/issues/301)) can come at
any time. What they find then comes first.

## Steps

Each is an issue of [the milestone](https://github.com/viell-dev/slop-logic-grids/milestone/26), and
ends with something that runs. The testing and hardening runs along with them.

1. **Hand over a puzzle that works**
   ([#330](https://github.com/viell-dev/slop-logic-grids/issues/330)), with
   [#327](https://github.com/viell-dev/slop-logic-grids/issues/327) and
   [#328](https://github.com/viell-dev/slop-logic-grids/issues/328)
2. **Keep the proof** ([#331](https://github.com/viell-dev/slop-logic-grids/issues/331))
3. **See what is still open** ([#332](https://github.com/viell-dev/slop-logic-grids/issues/332)):
   first in the engine, then on the sheet
4. **Correct a rule more easily**
   ([#333](https://github.com/viell-dev/slop-logic-grids/issues/333)), and rules for the examples
5. **The proof** ([#334](https://github.com/viell-dev/slop-logic-grids/issues/334)): a short guide
   for authors and one for solvers
   ([#237](https://github.com/viell-dev/slop-logic-grids/issues/237)), the trial, and a report

For the testing and hardening there are
[#335](https://github.com/viell-dev/slop-logic-grids/issues/335),
[#336](https://github.com/viell-dev/slop-logic-grids/issues/336),
[#337](https://github.com/viell-dev/slop-logic-grids/issues/337) and
[#338](https://github.com/viell-dev/slop-logic-grids/issues/338).

## Not in this prototype

- **Hints for the solver, and how hard a puzzle is.** Both need steps as a person would make them.
  That would come next, as "what is still open" is a first piece of it.
- **Judging a solver's answer by the rules** instead of by End. That changes what Player promises,
  and would need the engine to play.
- **Playing with the keyboard alone**
  ([#228](https://github.com/viell-dev/slop-logic-grids/issues/228)), apart from writing. It is
  worthwhile, but it is a prototype's worth of work for five tools, and has little to do with this
  one.
- **More blocks** ([#291](https://github.com/viell-dev/slop-logic-grids/issues/291)), such as the
  mirrored cell. The last trial reached 29 of 30 puzzles without them.
- **Housekeeping** ([#222](https://github.com/viell-dev/slop-logic-grids/issues/222),
  [#234](https://github.com/viell-dev/slop-logic-grids/issues/234),
  [#235](https://github.com/viell-dev/slop-logic-grids/issues/235),
  [#236](https://github.com/viell-dev/slop-logic-grids/issues/236),
  [#238](https://github.com/viell-dev/slop-logic-grids/issues/238)) can be done beside it at any
  time. It isn't needed to finish.
