# Prototype 23 · Play what you drew

The [Prototype 22](./prototype-22.md) designer plus a player. The author presses **Play** and solves
their own puzzle on the same sheet, with the same strokes. The player compares what was added with
what End adds. It knows no rules.

![Solving a digit puzzle](./images/p23-player.png)

**Read Prototype 22's plan first.** This one uses its words, its rules for drawing, its help and
[its drawing model](./drawing-model.md), and only describes what is new. Start when the owner is
satisfied with drawing.

## 1. What this prototype is for

Someone who has never seen a puzzle opens it, understands how to answer, solves it comfortably, and
is told when their answer is the author's.

| Goal                             | Evidence                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Puzzles are played as drawn      | The ten play puzzles in [section 10](#10-proof) are solved with the released player                    |
| The solver knows what to do      | Someone new to an invented puzzle solves it without being told how                                     |
| Solving feels as good as drawing | The owner plays the five scenarios in [section 10](#10-proof) and their findings are handled           |
| Checking is never wrong          | The comparison cases in [section 6](#6-comparing-with-the-authors-answer) all pass, in both directions |
| Nothing leaks by accident        | The author sees exactly what the solver will see, and nothing else from End goes into a solver's file  |

**Outside this prototype:** rules, live conflicts, hints, showing mistakes, several accepted
answers, proving that an answer is unique, timers, scores, accounts, links, phones and touch.

## 2. How the program knows what a solver may do

A drawing does not say how it should be answered. But the author has already shown it, by drawing
End.

> **The solver gets the tools that End was drawn with.** The author sees that list, can change it,
> and can try it at once.

An **answer tool** is one kind of mark with a list of choices. Marks of the same kind are gathered:
three colours of filled cells become one tool, **Shade**, with three colours to pick from. The
proposal is read from the marks themselves, so it also works for marks that were drawn without a
ready-made tool, recoloured, or moved over from Start. A ready-made tool only lends its name.

| End adds | Answer tool | The solver                                 | Compared as                 |
| -------- | ----------- | ------------------------------------------ | --------------------------- |
| Text     | **Write**   | Selects cells, types                       | The text                    |
| Fill     | **Shade**   | Click or drag                              | Which cells, which colour   |
| Symbol   | **Place**   | Click or drag                              | Which places, which symbols |
| Border   | **Trace**   | Drags along sides                          | Which sides                 |
| Line     | **Connect** | Drags through cells                        | Which cells are joined      |
| Area     | **Divide**  | Draws borders, or paints areas to get them | Which sides carry a border  |

**One question, only when the drawing has two meanings.** Colours that cover the whole grid can be a
picture, or a division where the colours mean nothing. Borders that split the grid can be a loop, or
divide it into areas. On the first **Play** of such a design, two small pictures ask which it is:
**The colours matter** (or **The loop matters**), or **It divides the grid**. The second makes it
Divide. The answer is kept and can be changed. When End divides the grid, its borders belong to
Divide. Trace is proposed beside it only for borders in a look of their own. Every border counts for
one of the two, by its look, and never for both.

**Where the solver may answer.** Anywhere of that kind on the grids End draws on, never only in the
right places. Showing which cells take an answer would give a picture puzzle away. A clue block
joins in only when End adds something to it.

**What is locked.** The author decides this by look, not cell by cell, because the solver sees looks
too:

- **A mark in Start that the solver could have made with this tool is a given.** It stays, and it
  counts as part of the answer. The digits printed in Start are the usual case: they are among the
  characters on offer.
- **A given locks its own sort and nothing more.** Beside a given dot a greater-than sign can still
  be placed, as everywhere.
- **Every other mark of that kind in Start is scenery** and can be drawn over. Grey cells that may
  be shaded are the usual case: grey is not among the colours on offer.
- Cells that look a certain way can be **left out**, such as the dark cells of a sum puzzle. This is
  proposed when End fills every cell except those.
- The author can decide otherwise for a look. For Divide, borders printed in Start are proposed as
  given when all of that look lie on End's borders, so that nobody has to draw them again.

**What is locked goes by character or look, never by place.** Locks that followed End from place to
place would say where the answer is not. A mark in End that says the same as the given below it is
that given: it adds nothing and changes nothing. If it is of the same sort and says something else,
the author is told, because no solver could enter it.

## 3. Setting it up

![The author's list of answer tools](./images/p23-setup.png)

**Answer tools** shows in the designer's panel while End is open and nothing is selected. It is
filled in from End, so a simple puzzle needs nothing more than pressing **Play**.

| Setting        | Meaning                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| Name           | What the solver reads, for example "Digit"                                                           |
| Choices        | Characters, colours or symbols on offer. The author can add ones End does not use                    |
| Length         | For Write: one character, or longer answers too. Taken from the texts in End                         |
| Where          | Cells, sides, corners, pieces; which grids; given, scenery and left-out looks, shown over the puzzle |
| Grey out after | Dim a character once it stands this many times, givens included, right or wrong                      |
| Compared as    | The rows in section 6, with their switches                                                           |

- **Spoilers are shown to the author before the solver can see them.** If End uses only 1, 2, 4 and
  7, a keypad with those four gives away that 3 never appears. Propose the natural set (digits 1 to
  9, or from 0 if 0 is used; A to Z). When there is none, list exactly what the solver will see.
  Choices are listed in their natural order, never in the order End used them.
- **Every mark in End has one place to go.** It belongs to exactly one answer tool, or the author
  leaves it out on purpose: "40 of 41 marks in End are covered. One text beside the grid is not."
- **The answer can be reached.** Every covered mark is tried against its tool. Say what cannot be
  entered and why: a locked place, a character not on offer, two texts in one cell.
- **Play without checking** until both are settled. The author can still play. Check says what is
  missing and leads there.
- Say so when Start alone already matches End.
- **A division is settled before it is played.** A painted cell beside an untouched one without a
  border between them leaves open where that area ends. Show those cells, and offer to make one area
  of what is left. Always say how many areas were read from End, so that two that ran together in
  one colour are noticed.
- A puzzle without an End can be played. It has the tools the author adds by hand, and Check says
  that there is nothing to compare.

**Play** is the third position of the switch: Start, End, Play. Trying a puzzle never touches the
design.

## 4. The player

![Tracing a loop, with the pictures for Trace opened](./images/p23-loop.png)

| Part       | Holds                                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| Top bar    | Undo, Redo, **Start again**, title, zoom, Fit, Home. In the designer also Start / End / Play                    |
| Left       | The answer tools with picture and name, notes, the characters or colours of the active tool, helpers, **Check** |
| Sheet      | The puzzle as the author left it, and the solver's marks                                                        |
| Right      | The rules, **How to answer**, the result of the last check                                                      |
| Status bar | Keys and gestures of the active tool                                                                            |

**How to answer** has one short line for each answer tool of this puzzle. **Show me** opens the
picture rows from [the designer's help](./prototype-22.md#help) for just that tool, with the
puzzle's own characters and colours. They are closed until asked for. It is the only instruction the
program writes, and it never says anything about the rules.

### Entering

The strokes are Prototype 22's, with the same code and the same rules: where a drag starts decides,
the same sort is replaced and different things live together, backing up restores, one drag is one
undo, borders and lines do nothing on a click. Alt and Ctrl have no use for drawing here: answers
sit on the grid, one of a sort. Only these differ:

- **Write** selects first. Click, drag or Shift-click to select, then type; the character goes into
  every selected cell. When answers are one character long, typing the same character again clears
  it, and so does Backspace. Longer answers grow until the cursor moves, Backspace takes the last
  character, and a repeated character is simply written twice. Delete clears either.
- Arrow keys move and select only the new cell, Shift and arrows extend, Tab goes to the next empty
  cell. Entering the sheet selects the first empty cell if nothing is selected. Esc leaves the
  sheet, and Tab then goes through the controls.
- Number keys pick a colour or symbol. An arrow that can point several ways is offered once for each
  way. With a pointer alone, the character buttons write into the selection.
- **The right button takes away, and marks "not here" where there is nothing to take.** On an answer
  it erases. On an empty place it puts a ✕. On a ✕ it removes it. Where the drag starts decides for
  all of it.
- Drawing an answer over a ✕ replaces it, as everywhere. Backing up brings it back.
- **Divide** is drawing borders, with painting as a second way to do it. Both are at hand at the
  same time and mix freely: **a drag that starts on a side or corner draws a border, a drag that
  starts inside a cell paints an area.** The shape of the pointer says which it will be. The right
  button follows the same split. Two buttons, Border and Paint, narrow it to one for solvers who
  want that. Where two painted areas touch, the border between them appears by itself. It goes away
  when the cells are repainted, not by erasing it. Tracing along it draws a border of its own there.
  A cut through a cell is always drawn, because painting takes whole cells. Dragging from one area
  into another takes over its cells, as in the designer.

### Notes

Notes are a layer of their own and are **never compared**.

- Corner notes (Shift and a character), centre notes (Ctrl and a character) and colours. Space steps
  through answer, corner and centre for keyboards and browsers that keep Ctrl for themselves. The
  active one is always shown.
- A note goes into every selected cell. If all of them have it, it is removed from all.
- A cell's written notes hide while it holds written text and come back when it is cleared.
- A ✕ belongs to the answer tool it was made with and is stored with it, so a digit does not remove
  the ✕ that says "not shaded", and one cell can hold a ✕ of two tools.
- **A click that the active tool has no use for crosses out the clue under it,** and another brings
  it back. That is any clue while tracing or connecting, and with every tool the clues outside the
  grid and in cells that take no answer.
- **Hide notes** hides all of it except ✕, which would otherwise seem to block or vanish.

### Helpers

Off unless switched on, remembered in the browser, and never part of the puzzle: show every line of
cells through the cell under the pointer, in all directions the grid has; grey out used-up
characters.

### Undo, saving, starting again

- Everything is saved in the browser after each change and comes back on reopening. It belongs to
  the puzzle exactly as the solver sees it, so a changed clue or answer starts fresh.
- **Start again** is one undoable step.
- There is no timer and no progress bar. A count of what is left would tell the solver which cells
  matter.

## 5. Checking

The comparison runs quietly after every change. When it matches, the player says so by itself.
**Check** asks for the state now, and there are exactly three answers:

| State            | What it says                                                                      |
| ---------------- | --------------------------------------------------------------------------------- |
| Match            | **Solved.** This matches the author's answer.                                     |
| No match         | **Not the author's answer yet.** Compared: digits and shading. Notes are ignored. |
| Nothing to match | **There is nothing to check.** The author did not include an answer.              |

- It says "the author's answer", never "wrong". Comparing cannot recognise another valid solution,
  and it must not pretend to.
- It does not say where, how much, or whether the puzzle is merely unfinished. Each of those leaks
  whether a guess is right.
- "Compared" is written from the answer tools, because a stray mark of the right kind blocks a
  match.
- The next change clears an old result.
- After a match, notes hide and input still works. **Show the picture alone** hides clue blocks and
  printed lines.
- A match does not wait for decoration. A division is solved as soon as it is settled, even with
  cells left uncoloured and borders only implied. The player then shows every border in full, in the
  solver's own look and without adding marks to their answer.

## 6. Comparing with the author's answer

Turn the solver's marks and End's marks into the same plain list for each answer tool, then compare
the lists. Never compare drawings. Add Start's givens to both. Use the whole grid, so an extra mark
in an otherwise untouched cell counts. Names include the grid, so the same cell on two grids is
never mixed up. All answer tools must match for **Solved**, and an empty list of tools never does.

| Compared as  | The list                                                                                                                                                                                                                    | Switches                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Text         | place = characters, in Unicode form NFC, without spaces at the ends, characters nobody can see, and the marks that only choose between a plain and a coloured picture. Full-width letters and digits count as ordinary ones | Ignore upper and lower case                                                                                                                  |
| Shade        | slice of a cell = paint. A whole cell is all its slices, a two-colour tile is two halves                                                                                                                                    | Any colour counts as filled                                                                                                                  |
| Place        | place = the set of symbols on it, each with its direction                                                                                                                                                                   | Ignore direction                                                                                                                             |
| Sides        | side or cut = look                                                                                                                                                                                                          | Any look counts (on by default)                                                                                                              |
| Joined cells | the set of joined pairs                                                                                                                                                                                                     | Direction counts, offered only when the lines have an arrow or bulb at one end and read from that end; each line separately; any look counts |
| Division     | the sides inside the grid that carry a border, drawn with Divide or implied by two painted areas, and the cuts drawn with it                                                                                                | –                                                                                                                                            |

| Compared as  | Must be the same                                                                                               | Must differ                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Text         | another font or colour; an emptied cell and an untouched one; a row pasted over its givens; `é` typed two ways | 0 and empty; 07 and 7; a digit and the same digit as a note                                   |
| Shade        | a cell filled whole or as two halves                                                                           | two halves swapped; the other diagonal; white and no fill                                     |
| Place        | placed in another order                                                                                        | one of two symbols on a side missing; an arrow turned the other way                           |
| Sides        | drawn from the other end, in one stroke or ten                                                                 | one side missing; one too many                                                                |
| Joined cells | started elsewhere, drawn backwards, a loop in two strokes                                                      | a turn one cell early; a spare spur; two words drawn as one, when each line counts separately |
| Division     | other colours; borders instead of painted areas; some of each; neighbours in one colour                        | an empty area not closed off; two areas merged; an extra border, also inside an area          |

![The same puzzle solved by painting, by drawing borders, and by both](./images/p23-areas.png)

**Division is all about borders.** The solver has two ways of drawing them. A side carries a border
when one is drawn on it, or when the cells beside it are painted as two different areas. What is
compared is the list of those sides, as for a traced loop, with the cuts through cells among them.
The rim and holes are left out, because they are borders already.

- **An untouched cell is undecided. It is never an area of its own**, so painting up to it makes no
  border. Take three areas of which two are painted. The border between those two is implied, but
  the third needs borders drawn where it touches them. Then the puzzle is solved, and the third can
  stay uncoloured.
- The solver's areas are separate strokes, as in the designer. Two neighbours in the same colour
  stay two areas. The next area gets the next colour by itself. If the solver keeps one colour, each
  new area gets a slightly different shade of it, so the seam stays visible. Colour and shade are
  never compared.
- End can hold areas, borders, or fills that cover the grid. Two areas drawn with Area stay two,
  whatever their colours. Fills know only colour, so touching cells of one colour are one area, and
  the author is told how many were read in case two ran together.

## 7. What the file gains

```ts
interface Play { answers: AnswerTool[]; leftOut: Key[] }         // in the file beside "start" and "end"

interface AnswerTool {
  name: string;
  kind: "write" | "shade" | "place" | "trace" | "connect" | "divide";
  grids: string[];
  on: ("cell" | "side" | "corner" | "piece" | "spot" | "cut")[];
  choices: Choice[];                                              // in their natural order
  given?: Look[]; scenery?: Look[];                               // where the author decided otherwise; in a solver's file always for Divide
  skip: Look[];                                                   // cells with these fills take no answer
  greyAfter?: number;
  long?: true;                                                    // Write: answers may have more than one character
  ignoreCase?: true; anyLook?: true; ignoreDirection?: true; directed?: true; perLine?: true;
}
type Choice = { text: string } | { look: Look; turn?: number; from?: number };

/** What Save for solvers writes. */
interface SolverFile {
  format: "logic-grids-puzzle"; version: 5; id: string; title: string; rules: string;
  grids: Design["grids"]; looks: Design["looks"]; start: Design["start"];
  answers: AnswerTool[];
  check?: string;                                                 // missing when there is no complete answer to compare with
}

/** A game in progress. Kept in the browser, never written into the design. */
interface Progress {
  puzzle: string;                                                 // a hash of everything in the solver's file
  marks: Record<Key, Mark>;                                       // same names and marks as Start and End
  selected: Place[];                                              // the last one has the cursor
  notes: Record<"corner" | "centre" | "colour" | "crossed" | `not-${number}`, Record<Key, Mark>>; // `not-0`: the ✕ of the first answer tool
}
```

The version becomes 5. Files from Prototype 22 open as they are.

The solver's marks use the same names, the same change lists and the same undo as the designer, in
maps of their own. The player cannot write to grids, Start or End.

**Save for solvers** writes a `SolverFile`. Its `check` is one hash made from the puzzle's `id` and
all the lists of section 6, in the order of the answer tools. It is left out when End adds nothing
or the setup is not settled, and Check then says that there is nothing to compare. For Divide the
file lists the given looks, because the player cannot work them out without End. One hash for the
whole answer is much harder to guess than one for each tool. Nothing from End, no left-out marks and
no unused names go with it, and running numbers are written anew, so that a gap in them does not
tell how much End holds. The puzzle can be handed to a tester without handing over the answer. It
keeps an honest solver from stumbling over the solution. It is not protection, since short answers
can be guessed by trying them all. Say so where the button is.

## 8. Opening a puzzle to play

The first screen offers **Design** and **Play a file**. A solver's file opens straight into the
player, without the designer. A design file opened this way shows no End, but the answer is still
inside the file, and the player says so once. There are no links and nothing is uploaded.

**See it as a solver** in the Answer tools panel opens exactly what Save for solvers would hand
over, with no earlier progress.

## 9. Building order

Every slice brings its rows for **Show me**, its part of the proposal, and its part of "every mark
has a place to go". So no slice leaves the author guessing.

| #   | Slice                       | What can be tried at the end                                                                                        | Trial |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | **Play a digit puzzle**     | Press Play in the designer, write digits, be told when it is solved. See which marks in End are covered             | yes   |
| 2   | **Shade and place**         | Solve a picture and a star puzzle on squares and triangles, with ✕ on the right button                              |       |
| 3   | **Trace and connect**       | Solve an edge loop, a pearl loop and a word search                                                                  | yes   |
| 4   | **Divide**                  | Solve one area puzzle by painting, by drawing borders, and by both. Be asked once what the colours or borders mean  |       |
| 5   | **Notes and keeping at it** | Notes in several cells at once, hidden under answers. Close the browser and go on later. Start again. Helpers       | yes   |
| 6   | **The author's side**       | Change names, choices, places and switches. Spoiler check                                                           | yes   |
| 7   | **Hand it to someone**      | Save for solvers, open a file to play, see it as a solver                                                           |       |
| 8   | **Proof**                   | The remaining play puzzles and scenarios, a person new to the puzzle, documentation, the owner's remaining findings | yes   |

If the prototype gets too large, slice 7 moves out first. A person can then be shown the player in
the designer.

## 10. Proof

### Five scenarios

| #   | Scenario                                                                                                                                            | Passes when                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1   | **Sudoku, 9 × 9.** The same note in six cells, a digit over notes, clear it. Reload halfway. Once by keyboard only, once by mouse only              | No click is needed to switch between digits and notes. The notes and the selection's place come back  |
| 2   | **Picture, 15 × 15, one extra colour.** Overshoot by two cells and drag back. Mark empties with the right button                                    | The overshoot is gone, what was under it is back, one undo removes one run, ✕ never affects Check     |
| 3   | **Edge loop, 7 × 7.** Long strokes, back out of a wrong turn without letting go, cross out sides, mouse only                                        | Nothing lights up on hover and no stray marks appear                                                  |
| 4   | **Areas.** Solve by drawing borders only, by painting only, and half and half. Use other colours than the author, and one colour for two neighbours | All are Solved, the last one before everything is coloured. The remaining borders then appear         |
| 5   | **An invented puzzle** with an unusual character and shading, played by someone who has never seen it                                               | They manage without being told how, using the rules and Show me, and understand what Check tells them |

### Ten play puzzles

Original constructions, built on the proof puzzles of Prototype 22 where possible.

| #   | Puzzle              | What it proves                                                                                          |
| --- | ------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | Binary strip        | A missing zero fails even with a pencilled zero                                                         |
| 2   | Symbol Latin square | A changed character fails, a changed font passes                                                        |
| 3   | Run clusters        | One extra shaded cell fails; zero, blank and repeated clues look different                              |
| 4   | Edge loop           | Started elsewhere and drawn backwards passes; one missing side fails                                    |
| 5   | Pearl loop          | Drawn in two strokes passes; crossing to the wrong side fails                                           |
| 6   | One star per region | One moved star fails even though the counts still hold                                                  |
| 7   | Rectangle division  | Borders, painting and a mix pass; an empty area without borders, a merged pair and an extra border fail |
| 8   | Cut-out word search | Highlights that share letters stay separate; reversing one passes; two words drawn as one fail          |
| 9   | Three-axis picture  | Played on triangles with clues in three directions; one wrong triangle fails                            |
| 10  | Shaded Latin board  | Digits and shading must both match; change only one at a time                                           |

For every puzzle keep one answer that must pass, one almost right answer that must not, and one that
only looks different and must pass. Run them without a browser, together with every case in section
6, and play each once in the browser.

## 11. Risks and the cheapest way to find out

| Risk                                                                    | Try first                                                                                              | If it fails                                                              |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Tools taken from End surprise the author                                | Before slice 1: run the proposal on the sixteen proof puzzles as a list, without a player, and read it | Ask once, on the first Play, with the proposal filled in                 |
| "Not the author's answer yet" frustrates when a stray mark is the cause | Scenario 2 with one stray cell                                                                         | The author can allow **Show one difference**                             |
| A ✕ that gives way to every stroke annoys in large pictures             | Slice 2: a 15 × 15 picture with many ✕                                                                 | A drag passes over ✕ unless it starts on one, as many picture players do |
| Border and Paint get in each other's way near the edge of a cell        | Slice 4: the owner solves one area puzzle each way. Start with a side reaching 0.15 into the cell      | The two buttons decide, and starting place does not                      |
| Ctrl and a digit is taken by the browser                                | Slice 5 in Chromium, Firefox and Safari                                                                | Space and the buttons remain                                             |

## 12. Left out, and when to reconsider

| Left out                                                      | Reconsider when                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Several accepted answers, "any" in a cell                     | Authors have puzzles that need them. The lists in section 6 have room    |
| Opening or locking a single cell apart from its look          | A puzzle needs two cells that look the same to behave differently        |
| Clearing notes a new digit rules out                          | Authors can say which cells exclude each other                           |
| Live conflicts, hints, showing where it is wrong              | The program knows rules, or an author asks for it                        |
| Trying out a guess and taking it back as one                  | After the basics; the change lists already make it cheap                 |
| Joining distant places with one or two bridges, moving pieces | A play puzzle needs them. They can be drawn but not yet answered         |
| Colouring the areas left empty once an area puzzle is solved  | The finished picture looks bare in use. It changes nothing about solving |
| Joining two areas by dragging from one into the other         | Taking over cells turns out to be the wrong habit for area puzzles       |
| Replay and solve time                                         | When solved puzzles are stored for players                               |
| Links, accounts, protecting the answer                        | When there is a service                                                  |

## 13. Assumptions

Continues the list in Prototype 22.

| #   | Assumption                                                                               | If not                                                |
| --- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 12  | The solver may answer anywhere on the grid, and the author's tool list decides with what | Section 2; authors mark the cells that take an answer |
| 13  | One correct answer per puzzle                                                            | Section 6 needs several Ends                          |
| 14  | Check never says whether a puzzle is unfinished or contains a mistake, nor where         | Section 5; one switch for the author                  |
| 15  | Drawing over a ✕ replaces it, because drawing over something does so everywhere          | Section 4; a drag passes over ✕                       |
| 16  | The right button erases an answer and marks ✕ on an empty place                          | Section 4; ✕ becomes a tool of its own                |
| 17  | A left click on a side draws no border in the player either                              | A player setting, off by default                      |
| 18  | No timer                                                                                 | A player setting, off by default                      |
| 19  | A copy without the answer can be saved for testers                                       | Slice 7 without it                                    |
