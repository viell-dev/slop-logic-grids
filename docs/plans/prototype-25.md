# Prototype 25 · Give a puzzle its rules

[Prototype 24](./prototype-24.md) proves whether a puzzle has exactly one solution, but only from a
file that somebody writes by hand. In Prototype 25 an author does all of it in the designer: draw
the puzzle, say what its marks mean, press **Prove**.

## Decided by the owner

On 24 December 2026:

- **Rules is a view beside Start, End and Play.**
  - **On the left** is the text for the player. It leaves the settings of Start and End and is
    written here.
  - **On the right** is what the player enters, in short. Below it come the rules for everywhere,
    what was drawn, and Prove at the bottom.
  - **At the bottom of the drawing area** a panel opens to build a rule. The puzzle is fitted above
    it. When the rule is done, the panel closes, the puzzle is fitted again, and the rule stands on
    the right as a short sentence.
- **The website can be built without the engine.** Then the right side only lists what was drawn, as
  a reminder of what the text has to explain. It has no rules, no checks and no Prove.
- **The owner tries the prototype and approves it before it is finished.** On 25 December they
  approved it and put off the try, which [is still
  open](https://github.com/viell-dev/slop-logic-grids/issues/301) and holds nothing up.
- **No puzzle needs rules,** neither the written ones nor those for the engine. That is a
  requirement of the designer. Without rules, others can hardly play a puzzle, but that is up to the
  author. So the example `cut-out-word-search` may [stay without rules in the
  panel](../trials/rules-view/README.md#the-one-that-is-left-out).

The owner [agreed to the rest of this
plan](https://github.com/viell-dev/slop-logic-grids/issues/293) on the same day.

## What the author does

The example is [Crowded board](../../apps/designer/examples/crowded-board.json), a small number
puzzle of ours with a thermometer, a dashed cage, a black dot and more.

1. **They draw it,** and its answer in End, as today.
2. **They open Rules,** a new view beside Start, End and Play. On the right it already says what the
   player enters, because the designer works that out from End today: digits from 1 to 5.
3. **Below that is what they drew,** sorted by look: 1 thermometer, 1 dashed cage with a number, 1
   black dot. Pointing at a line lights up its marks on the sheet.
4. **They click on the thermometer.** The panel offers the ready-made rules that can be about a
   line, those that fit End first. They pick "The digits along it rise". What the rule has to know,
   such as which digits, is filled in already.
5. **End tests the rule at once.** If the answer that they drew breaks it, the rule says so and the
   cells light up: "End has 2 and 4 there." So a wrong meaning shows before anything is proven.
6. **They press Prove.** The page keeps working, and they can stop it. Then it says one of these:
   - **Exactly one answer.** If it isn't the one in End, it shows both.
   - **More than one.** It shows two on the sheet, with the differences lit up.
   - **None.** It names a few rules that can't all hold together, if it finds them in time.
   - **Couldn't tell,** because the time was up. This is never shown as a proof.

As soon as the drawing or a rule changes, the verdict is gone.

## Which rules it suggests

When the author opens a kind of mark, the engine has already tried every ready-made rule for it on
End.

- **Those that fit come first.** Beside each it says how often it fits, and how often the same rule
  would fit elsewhere on the board: "fits all 4, and 9 of 76 other places". What fits everywhere
  says nothing about the marks, so it comes last.
- **Numbers are filled in from End,** as in "differ by 2".
- **One that nearly fits says so,** as in "fits 5 of 6". That often is a slip in the drawing or in
  End.
- **Nothing is ever chosen for the author.** A rule that was suggested because it fits End passes
  the test with End in any case, so that test can't find a wrong choice any more. Only the author
  knows what the marks mean.

I tried this on our own puzzles: 24 kinds of marks whose rule is a ready-made one.

|                          | Kinds of marks | Rules that fit End     | The author's rule comes first |
| ------------------------ | -------------: | ---------------------: | ----------------------------: |
| The mark occurs once     | 5              | 6.4 of 10.8 on average | 3 of 5                        |
| It occurs more than once | 19             | 2.3 of 10.3 on average | 18 of 19                      |

The author's rule was always among those that fit. So a suggestion is worth a lot when a mark occurs
several times, and little when it occurs once. The panel has to say which of the two it is.

**It doesn't work out rules of blocks from End.** When so many of a few ready-made rules already fit
by chance, a search through everything that blocks can say would find any number of them.

## When something doesn't fit

| What is wrong                                                                 | When it shows                                                                                                         |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| End breaks a rule                                                             | At once, and after every change of the drawing or the rule. The places light up, and the rule says what End has there |
| A rule can't hold in this puzzle at all, whatever the answer                  | As soon as the engine can tell, also when End is still empty                                                          |
| Rules don't go together                                                       | Prove: no answer                                                                                                      |
| A rule is missing or too weak                                                 | Prove: more than one answer. A mark without a rule is named before that                                               |
| A rule fits End and gives exactly one answer, but isn't what the author means | Never. Only the author can notice, by reading the sentence                                                            |

## Rules that nobody made ready

The author takes a ready-made rule apart, or starts with an empty one, and the panel at the bottom
opens. There the rule is made of blocks with gaps, as in Scratch. A gap only offers what fits into
it. The program says the whole rule in a plain sentence, so that the author can see whether it says
what they mean.

The marks that the rule is about are lit on the sheet, and End tests the rule while it is built.

A rule can stay half built. It is saved that way, and Prove says which gap is empty.

## A familiar rule in disguise

While the author works, the engine compares their own rules with the ready-made ones about the same
marks. If two mean the same in this puzzle, the panel says so: "In this puzzle, this is the same as:
one digit is twice the other." It never changes the rule, and the player is never told.

If the engine can't tell in a few seconds, the panel says nothing.

## From the drawing to the rules

This is the hard part, because a drawing holds shapes and not meanings. I compared the 24 examples
of the designer that have exactly one answer with the rules that I wrote for them by hand.

| What a rule needs                              | Where it comes from                                     | In the examples |
| ---------------------------------------------- | ------------------------------------------------------- | --------------: |
| What the player enters                         | From End, as the designer reads it for Play today       | 20              |
| Dots, pearls, coloured cells, numbers in cells | All marks with one look on one kind of place            | 8               |
| Which cells a sign points at                   | The symbol and the way it is turned                     | 2               |
| Cells in order                                 | The line through them                                   | 2               |
| A group of cells, with its number              | The area, and the text in one of its cells              | 3               |
| Boxes                                          | The heavy lines of the grid                             | 2               |
| A number beside the grid                       | The row or column that it stands at, seen from there    | 2               |
| Several numbers beside the grid, one per run   | The clue blocks of the designer, in order               | 4               |
| Numbers in half a cell                         | The cells that follow, up to a dark one                 | 2               |
| Words, or shapes printed beside the grid       | Not from the drawing. The author has to say it in rules | 2               |

An example can be in several rows. Three of the other four have no answer in End yet, so there the
author says what the player enters. The fourth is the word search, whose answer is drawn with lines
in any direction.

- **A group of marks is a look on a kind of place.** A mark that is drawn later belongs to it at
  once. If two equal dots mean different things, the author gives some of them another look. The
  player has to tell them apart as well.
- **The author can correct what the panel read** where marks can be about several things: how far a
  number outside looks, whether a number in a cell is about its region, and whether borders are
  walls around regions. The rest shows in the drawing. A cage has the number in its corner, or the
  only one inside of it. A line begins at its bulb or ring and ends at its arrow. If both ends look
  the same, it begins where it was drawn from, and the panel says so.
- **A ring or a bulb over several cells holds one number,** which is read as it stands on the page.
  The arrows of a puzzle can have one and two digits in their rings: they are one group, and one
  ready-made rule is about all of them.
- **Nothing in the drawing changes.** What marks mean is stored beside them in the file of the
  design. A design without it stays complete.

## Decisions, and why

1. **The drawing tools go away in Rules.** The sheet only shows, and a click on a mark opens its
   line on the right.
2. **The text for the player stays the author's own.** The program can't read it, so it can't check
   that it says the same as the rules. A button puts the program's sentence into the text, for those
   who want that.
3. **Play doesn't change.** It still compares with End. Judging a player's answer by the rules is
   possible after this, and belongs to a later prototype.
4. **Drawing, sharing and playing never need a rule,** in words or for the engine. Only the Rules
   view judges anything. The engine is loaded when somebody opens it, which is a download of 0.5
   megabytes.
5. **One setting decides about the engine when the website is built:** `VITE_ENGINE`, which is on
   unless it says `off`.
   - It isn't a path to the WebAssembly file. That file and the code that calls it belong together,
     and a path would let one be older than the other.
   - With `off`, no part of the engine is in the website, and building it needs no Rust. Without the
     setting and without Rust, the build stops and names both ways on. It never leaves the engine
     out quietly.
   - A design with rules can still be opened, changed and saved there. Its rules stay in the file,
     and the view says that they are there.
   - The view only knows the calls of the engine: read a file, say its rules in words, offer rules
     for a mark, show a rule as blocks, tell what fits into a gap, check End, prove, name rules that
     can't hold together, and compare. Whatever answers these could take its place later.
6. **What is about rules stays in Rust, and what is about the drawing stays in the designer.** The
   designer turns a drawing into a file for the engine. Which rules and blocks there are, what fits
   into a gap and how a rule reads in words all come from the engine, so there is no second list of
   them in TypeScript. The website stays one package beside the one for the engine, because nothing
   else uses its parts yet. The list of what was drawn belongs to the designer, so it is there
   without the engine too.
7. **The whole way comes first,** with few rules and one kind of mark. Then the rest is added to
   something that runs.

## What the engine gets

Only what the panel needs. [What authors
missed](https://github.com/viell-dev/slop-logic-grids/issues/291) is the list to choose from.

- **What there is to choose from:** all ready-made rules and blocks, with what each gap takes and
  what fits into this one.
- **Notes** beside problems: a cage without a number, or a mark that no rule reads.
- **Several grids** in one file.
- **More ready-made rules,** first of all the numbers beside a picture puzzle. Four examples need
  them, and nobody should have to build that from blocks.
- **Names for parts of a rule,** steps such as a knight's move, and slanted directions.
- **Which rules can't hold together,** for the verdict "none".

## Steps

Each is an issue of [the milestone](https://github.com/viell-dev/slop-logic-grids/milestone/25), and
ends with something that runs.

1. **From a drawing to a verdict.** The view with its two sides, the setting to leave the engine
   out, dots and cages, three ready-made rules, End as a test, Prove and Stop.
2. **Everything that is drawn.** The table above, all ready-made rules with those that fit End
   first, and corrections by the author.
3. **Answers that help.** Two answers on the sheet, rules that can't hold together, notes, and what
   to do when the time runs out.
4. **Rules from blocks,** in the panel at the bottom.
5. **Familiar rules in disguise.**
6. **The proof.** The evidence below and a report. Then the owner tries it, and only after they
   approve it comes the tag.

## Finished when

| Goal                        | Evidence                                                                                                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No one has to write a file  | All 24 examples get their rules in the panel. The verdict is that of the rules written by hand                                                                             |
| Most authors need no blocks | At least 16 of the 24 are done with ready-made rules only. With those of today it would be 8                                                                               |
| Someone new can do it       | Agents that know neither the code nor the engine get a drawn puzzle with its rules in words, and only the help. In at least 90% of 30 puzzles they reach the right verdict |
| It makes sense to a person  | The owner gives rules to a puzzle of their own, says where they got stuck, and approves the prototype                                                                      |
| Suggestions help            | Where a mark occurs more than once in our puzzles, the author's rule is among the first three in at least 90%                                                              |
| It never claims too much    | Tests show that every change takes the verdict away, that half-built rules prove nothing, and that a wrong meaning of a mark is found by End wherever End breaks it        |
| It sees through a disguise  | Of 20 rules in other words, at least 90% are recognised. Of 20 that only look the same, none is                                                                            |
| Nothing else gets worse     | The tests of the designer and the player pass, also on the website without the engine                                                                                      |

Agents can do all of it but the fourth row. Every step ends with something that runs, so the owner
can try it earlier too.

This also covers what is left of #17 and #57, which ask for clues on the board that rules can refer
to, and for rules about chosen cells.

## What could go wrong

- **Blocks may be too hard.** Of the 75 rules that I built by hand for our puzzles, half have up to
  8 pieces, and the longest has 41. If the agents already fail with 20, more ready-made rules help
  authors more than better blocks.
- **A rule and the text can say different things.** The engine proves the rule. The panel shows both
  side by side, but only the author can compare them.
- **End can fit a wrong rule.** One answer that obeys a rule doesn't show that the rule is what the
  author means.
- **Finding a disguise may take too long** on large boards. Then it works for rules about a few
  cells, which are the ones that authors disguise most.
- **Reading the drawing can fail quietly.** A cage whose number stands somewhere else has none. That
  is what the notes are for.

## Not in this prototype

Hints, a language for writing rules, scripts, help from AI, judging the player's answer by the
rules, rules in the text for the player, and publishing anything. A language for rules would be
another view of the same blocks, so nothing here gets in its way.
