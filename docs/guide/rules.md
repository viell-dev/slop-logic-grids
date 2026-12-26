# Rules that the program checks

This guide is for authors who want to know whether their puzzle has exactly one answer. The [first
puzzle](./draw.md#a-first-puzzle) shows the way in short. Drawing, sharing and playing never need
these rules.

Press **Rules** beside Start, End and Play. On the left are the rules in your own words, as the
player reads them. The program can't read those. On the right you tell it what your marks mean.

![The Rules view with a puzzle of digits, cages and black dots. On the right stand a rule for each of them and the verdict: Exactly one answer. It is the one in End. A solver can enter it, and Play says that it is solved.](../images/rules.png)

1. **The player enters** says what goes into the grid: numbers, letters, paint, symbols, a line or
   walls. It comes from End. You can change which numbers there are. As long as End is empty, you
   choose here what goes into the grid, and Play has the tool for it.
2. **Everywhere** holds rules for the whole grid, such as no repeats in rows and columns.
3. **What you drew** lists your marks, sorted by how they look. Click a line, or a mark on the
   sheet, to see the rules that such marks can have. All marks of that line get the rule together.
   The [likeliest ones](#which-rules-come-first) come first.
4. **End tests every rule at once.** If End breaks one, the cells get a red outline, and the rule
   says [what is wrong](#when-a-rule-is-broken). End doesn't have to be finished for that. A rule
   that no answer can obey says so too, even when End is empty.
5. **Prove** looks for a second answer. It says whether there is exactly one, more than one or none,
   and shows you [where to look](#what-to-do-with-the-result). You can go back to the drawing while
   it searches. The result goes away when you change something that it is about, and Undo brings it
   back. Another colour or a new title leaves it.

## What your marks are about

Some marks are about more than the place where they stand:

- **Cages and lines** are about the cells that they cover, and a number inside of a cage belongs to
  it. A line begins at its bulb or ring and ends at its arrow. If both ends look the same, it begins
  where you began to draw it.
- **Signs on a side,** such as `<` or an arrow, are about the two cells beside them, and point to
  one of the two.
- **Heavy lines of the grid,** and borders that divide it, are about the parts between them.
- **Clues beside the grid** are about the cells of their line, seen from there. Several on one line
  can be its runs, in order, and so can several numbers in one clue, such as `3 1`. The paint of a
  clue says which colour it counts. If the clues are runs, a second rule comes along: a line without
  a clue stays empty. Take that out if such a line means something else. It doesn't come along if
  End has something there.
- **A small block of cells** as a symbol shows a shape, which the area around it can have.
- **A number in half of a dark cell** is about the cells that follow, up to the next dark one.
- **A number in a cell** is about its region if there is one in the first cell of each region, and
  otherwise about the cell.

If the program takes your marks for something else, open their line and choose what they are about:

- clues beside the grid: all cells of their line, or only the first ones
- clues that look the same at the left and at the top: they can mean different things
- numbers in cells: the cell, or the region around it
- borders that divide the grid: walls around regions, or single walls
- borders in another look than the walls that the player draws: they can be walls of the answer too

Marks that look the same have the same meaning. If some mean something else, give them another look,
as the player has to tell them apart too. A rule stays with its marks when all of them get another
look, for example another colour.

Most of [the examples](../../apps/designer/examples/) have such rules. Try `one-of-each.json`,
`dots-and-cages.json`, `four-elements.json`, `edge-loop.json` or `split-colour-picture.json`.
Several grids are one puzzle, as in `two-grids.json`: a rule holds in all of them, but a row ends
with its grid. All of them need the same kind of cells. The player doesn't see these rules.

## Which rules come first

The program compares every rule with End, and fills in the numbers that fit. Under a rule it says
how well it fits:

- "Fits all 4, and 9 of 76 other places" is a good sign. End obeys the rule at your four marks, and
  hardly anywhere else.
- "Fits all 4, and every other place too" says little. It would fit wherever the marks were.
- "Fits 5 of 6" can be a slip in your drawing or in End. Point at the rule to see where.
- If there is only one mark of a kind, many rules fit it by chance.

It is only a guess. The program can't know what you mean, so read the sentence before you choose.

## When a rule is broken

The rule says what is wrong with the numbers in End, as in "They add up to 9, not 7." or "There is
more than one 4." Point at that to see the cells, and the clue if it stands beside the grid. Then
End, one of your marks or the rule has a slip. If no other answer obeys the rule either, it says so,
and changing End won't help. Where the cells say enough, such as two stars that touch, it only
counts the places.

If many rules are wrong in the same way, the marks may be [about something
else](#what-your-marks-are-about) than you think.

## Copy a rule

The two sheets beside a rule copy it. If other marks can have the same rule, you choose which: the
rule for black dots is then there for white dots as well, and you only change what differs. Choose
**the same marks** to say something similar about them. A rule that you built opens for that.

## Build your own rule

If no ready-made rule says what you mean, press **Build your own rule** below them. A panel opens
under the puzzle. The pencil beside a rule opens it too, and takes a ready-made rule apart.

- **A rule is a sentence of blocks with gaps,** such as "for every cage, \_\_\_ is \_\_\_". Click a
  gap to fill it, or a block to put something else there. The list on the right has only what fits.
- **Type what you look for,** for example "sum", "odd" or "line ends", or a number. Enter puts it in
  and goes on to the next gap. The arrow keys go through the list, with an explanation below it.
- **Click a mark on the sheet** to put it in. If several things can be said about such marks, only
  those are listed.
- **A word with a dotted line can be exchanged,** such as "is" for "is at least".
- **Delete takes a block out.** Press it again to take out what is around the gap.

Below the blocks stands the whole rule in words, with what End says about it. Read whether that is
what you mean. Every change counts at once. Ctrl+Z takes it back and leads to the gap where you
were. **Done** or Esc closes the panel, and so does Enter when nothing is missing. A rule with gaps
is kept as it is, and **Prove** tells you what is missing.

Solvers like to find a familiar rule behind unusual words, and sometimes an author doesn't notice
that there is one. If your rule comes to the same as a ready-made one, the program tells you: "In
this puzzle, this is the same as: …". That is proven, but only for this grid and these marks. Your
rule stays as it is, and the player learns nothing of it. If the program can't tell within a few
seconds, it says nothing.

The **T** beside a rule puts its sentence into the text for the player, where you can change it.

Open `fireflies.json` for an example. A cell is yellow exactly where a firefly is next to it. No
ready-made rule says that, but blocks do: "For every cell, the cell has shade exactly when at least
one cell next to the cell has firefly."

## What to do with the result

- **Exactly one answer.** Two more things have to be right before somebody else can solve the
  puzzle, because Play compares with End and knows nothing of your rules:
  - **End shows that answer.** If it lacks something or has something else, press **The answer** to
    see the right one on the sheet, and **End** to go back. **Copy the answer to End** puts it
    there. One Undo takes it back.
  - **A solver can enter it.** If not, it says why, for example that the keypad in Play lacks a
    digit. **Open the answer tools** leads to where you can change that.
- **More than one answer.** Press **One answer** and **Another** to see two of them. The cells where
  they differ have an outline. A mark or a rule that only one of them obeys rules the other out.
  **All answers** shows [what is still open](#see-what-is-still-open).
- **No answer.** The program names a few rules that can't hold together. One of them, or one of the
  marks that they are about, has to change. Look first at what has a red outline, as End breaks a
  rule there. Point at one of the rules to see everything that can't go together.
- **Couldn't tell.** The program stops after a minute. You can let it search for 10 minutes, and
  then for an hour. If it has found an answer by then, you can look at it, but there may be others.
  It gets easier when more of the answer is printed in Start.

## See what is still open

Two answers don't tell you what the others have. Press **All answers** to see all of them together:

- A digit, a symbol or a paint **as you know it** is the same in every answer.
- **Small ones** next to each other are what different answers have there. From ten numbers on,
  `3–9` stands for all from 3 to 9.
- Where something can only be there or not, such as a shade, a line or a wall, it is **pale** if
  only some answers have it.
- **×** is a place where nothing stands.
- **?** is a place that the program hasn't finished. There can be more than what you see so far.

So you see where another clue would help. What stands small or pale in two different places needn't
go together, because it can come from two different answers.

If the player enters several things, such as digits and shades, you choose which one to look at. It
takes from less than a second to some minutes. You can stop at any time, and what is there then
stays true. **Go on** adds to it. None of this is part of the drawing, and the player never sees it.

Above **Prove** stands what the rules leave out: marks that no rule speaks about, and numbers that
no rule reads. Such a gap is often why there is more than one answer. Click a mark's name to see the
rules for it. If a rule about cages and their numbers skips a cage without one, it says so.
