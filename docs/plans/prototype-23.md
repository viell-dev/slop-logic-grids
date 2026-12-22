# Prototype 23 · Play what you drew

The [Prototype 22](./prototype-22.md) designer plus a player. The author presses **Play** and solves
their own puzzle on the same sheet, with the same strokes. The player compares what was added with
what End adds. It knows no rules.

![Solving a digit puzzle](./images/p23-player.png)

**Read Prototype 22's plan first.** This one uses its words, its rules for drawing, its help and
[its drawing model](./drawing-model.md), and only describes what is new.

## 1. What this prototype is for

Someone who has never seen a puzzle opens it, understands how to answer, solves it comfortably, and
is told when their answer is the author's.

| Goal                             | Evidence                                                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Puzzles are played as drawn      | The ten play puzzles in [section 10](#10-proof) are solved with the prototype                                                 |
| The solver knows what to do      | Someone new to an invented puzzle solves it without being told how                                                            |
| Solving feels as good as drawing | The owner plays the five scenarios in [section 10](#10-proof) and their findings are handled                                  |
| Checking is never wrong          | The comparison cases in [section 6](#6-comparing-with-the-authors-answer) all pass, in both directions                        |
| The solution stays out of sight  | A puzzle opened to play shows nothing of End except its answer tools, what Check says, and the helpers the solver switched on |

**Outside this prototype:** rules, live conflicts, hints, several accepted answers, proving that an
answer is unique, timers, scores, accounts, links, phones and touch.

## 2. How the program knows what a solver may do

A drawing does not say how it should be answered. But the author has already shown it, by drawing
End.

> **The solver gets the tools that End was drawn with.** The author sees that list, can change it,
> and can try it at once.

An **answer tool** is one kind of mark with a list of choices. Marks of the same kind are gathered:
three colours of filled cells become one tool, **Shade**, with three colours to pick from. A tile of
two colours is one more choice, and the same tile turned is another. The proposal is read from the
marks themselves, so it also works for marks that were drawn without a ready-made tool, recoloured,
or moved over from Start. A ready-made tool only lends its name.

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
divide it into areas. On the first **Play** of such a design in the designer, two small pictures ask
which it is: **The colours matter** (or **The loop matters**), or **It divides the grid**. The
second makes it Divide. The answer is kept and can be changed. When End divides the grid, its
borders belong to Divide. Trace is proposed beside it only for borders in a look of their own. Every
border counts for one of the two, by its look, and never for both.

The choice for fills and the choice for borders are each made once per design. A border drawing
splits a grid when it increases the number of connected areas, counting pieces of cut cells and
leaving holes out. Where End already paints areas, a separate border look that runs entirely inside
them goes to Trace. Cuts and looks that run between areas belong to Divide.

**Where the solver may answer.** By default, anywhere of that kind on the grids End draws on,
including a clue block if End adds something to it. The author can choose grids and kinds of places.
Picking individual cells would give a picture puzzle away.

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

Changing one setting leaves the others following the drawing. For example, renaming Write to
**Element** still lets a fifth symbol drawn in End join the four already on the keypad. Typing the
characters into **Characters** sets that list until **Use characters from End** is pressed. **Add
Write** starts with 1 to 9 on the grids, leaving clue blocks alone when there is no written answer.
Checking, givens, matching highlights and greying out all use the same choice about upper and lower
case. Each character is compared with one character, even where changing case would spell it with
two letters.

For a drawing choice, set up Fill, Symbol, Border or Line and press **Add** in the panel. This
offers the look without drawing an example into End. Take out a choice with **×**. As with the
keypad, the first edit sets the whole list until **Use choices from End**. With no example in End,
an added tool starts on the grids, leaving clue blocks alone. Shade and Place begin on whole cells.
**Add Divide** offers borders and paint together.

Under **Where**, choose at least one grid or clue block for the tool. Shade and Place can work on
whole cells and on pieces separated by cuts in Start. Place also offers sides, corners and spots.
Trace and Divide always allow sides, including half sides. The author can turn off cuts through
cells. **Use grids from End** and **Use places from End** restore each suggestion independently. An
answer outside these choices appears among the marks still to cover.

**Marks in Start** lists each look on the tool's grids. Click a count to outline the corresponding
marks beneath End. They stay locked to the designer while End is open. **Auto** can give two counts
for one look, for example when only some texts fit the keypad. **Given** or **Scenery** applies to
the whole look, as in **Select same look**. A change to Write affects every text of that look,
whatever it says. A fixed piece of paint also prevents painting over it with a whole tile.

**Cells by colour** lets Write, Shade, Place and Connect leave out cells with a particular fill or
open them again. This includes a backing that fills the whole cell. Sides and corners belong to more
than one cell and stay available. Trace and Divide take borders. For Divide, a border made given
counts in both answers and in the area count, even where End paints across it.

Select marks in End and tick **Leave out of answer** to keep them in the drawing alone. A sum beside
a row, for example, no longer needs a tool. **Answer tools** counts the marks still to answer and
lists those left out separately. Click their count to select the visible ones again. Moving a mark,
making room for a clue or changing a grid keeps that choice with the mark. When a mark splits, all
its pieces keep the choice. Copies start in the answer. A solver's extra entry still counts, even at
a place where the author left something out.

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
  Choices are listed in their natural order, never by where End uses them. Colours go as on the
  colour line, standard ones first, then those of **This design**, then two-colour tiles.
- **Every mark in End has one place to go.** It belongs to exactly one answer tool, or the author
  leaves it out on purpose: "40 of 41 marks in End are covered. One text beside the grid is not."
- **The answer can be reached.** Every covered mark is tried against its tool. Say what cannot be
  entered and why: a locked place, a character not on offer, two texts in one cell.
- **Play without checking** until both are settled. The author can still play, and Check says what
  is missing and leads there. All of this belongs to the designer. Opened [in
  Player](#8-opening-a-puzzle-to-play), the same puzzle asks nothing and explains nothing about End:
  Check says that there is nothing to check, and where the question from section 2 is still open the
  solver gets the plain reading, the colours or the loop.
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

![Early sketch of tracing a loop, with the pictures for Trace opened](./images/p23-loop.png)

The [first trial](https://github.com/viell-dev/slop-logic-grids/issues/192) changed the layout. The
loop and picture sketches show the earlier positions of the controls.

| Part       | Holds                                                                                                                             |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Top bar    | Player / Designer, Open in Player, Undo, Redo, **Start again**, title, zoom, Fit, Home, Help. In Designer also Start / End / Play |
| Left       | The rules, then the **Check** button together with its result                                                                     |
| Sheet      | The puzzle as the author left it, and the solver's marks                                                                          |
| Right      | **How to answer**, the answer tools with picture and name, notes, the active tool's choices and keys, helpers                     |
| Status bar | Keys and gestures of the active tool                                                                                              |

**How to answer** has a short line for each answer tool of this puzzle and one for the right button.
In a short window it shows only the selected tool's instructions and the right button. The tool
buttons can share a row to leave room for the keypad and **Delete**. **Show me** and **Help** (F1)
open the same [picture rows](./prototype-22.md#help), with the puzzle's own characters and colours.
When there are several tools, **How to answer** says that help follows the selected tool. The
pictures are closed until asked for. This is the only instruction the program writes, and it never
says anything about the rules.

### Entering

The strokes are Prototype 22's, with the same code and the same rules: where a drag starts decides,
the same sort is replaced and different things live together, backing up restores, one drag is one
undo, borders and lines do nothing on a click. Alt and Ctrl have no use for drawing here: answers
sit on the grid, one of a sort. Only these differ:

- **Write** selects first. Click or drag to select. A click on a selected cell or blank paper clears
  the selection. With Shift, a click or drag starting in the selection removes cells. Starting
  outside it adds cells. Doubling back with Shift keeps every change. An ordinary drag still backs
  up. A given can take the cursor and show guides without taking input.
- In **Answer**, typing writes an answer in every selected cell, in one undo step. See
  [Notes](#notes) for the other modes. When answers are one character long, typing the same
  character again clears it, and so does Backspace. Longer answers grow until the cursor moves,
  Backspace takes the last character, and a repeated character is simply written twice. **Delete**
  erases in the current mode.
- On the keypad the full set of digits runs from 1 to 9 in three rows. When 0 is also offered, it
  sits below 8. Other sets flow in the order offered. Give symbols such as ★ the spare digit keys in
  order from 1 to 9, then 0, skipping digits the puzzle uses. Show each key with its symbol.
- A new game starts with nothing selected. A selection can look like part of the puzzle. Tab or an
  arrow selects the first empty cell. After that, arrow keys move and select only the new cell,
  Shift and arrows extend, Tab goes to the next empty cell. Esc leaves the sheet, and Tab then goes
  through the controls.
- **Shade** keeps every cell painted or erased on a left drag, including when the solver doubles
  back to reach another row. One undo restores everything under the stroke. The right button still
  backs up. This follows the [picture
  trial](https://github.com/viell-dev/slop-logic-grids/issues/212#issuecomment-7947676809).
- **Trace** goes from corner to corner. Shift adds the centres of cells and the middles of sides,
  for cuts and half sides. Two halves cover the same ground as a whole side. **Connect** goes
  through the centres of touching cells, including cells that meet at a corner. A line with a free
  end, a jump or stops of another kind is left for the author to fix.
- With **Each drag is its own line**, Connect keeps each drag separate and compares the whole path.
  A word can share letters or a stretch with another word. Retracing the whole word erases that word
  alone. Other lines compare the pairs they join, however many strokes it took. **As drawn** uses
  this setting from each look. **Joined cells** or **Each line** overrides it for the whole tool,
  for drawing and checking alike. Either direction counts unless the author asks to compare
  direction. Then read from the end with the arrow or bulb, whichever way the tool draws it. The
  other pieces of a line keep their look and direction when the solver erases a stretch.

### Picking a colour or symbol

- **Colours and symbols on offer have keys, printed on them:** 1 to 9, then a to z. Any beyond these
  35 are picked in the panel or from a clue. The first choice is **Empty**, on 0. It clears what the
  active tool put on a place, answers and ✕ alike, and nothing of other tools or notes. A tool with
  a single choice needs none of this. The letters are free because only Write types characters, so
  the active tool decides what a key means. Alt with a number picks an answer tool. An arrow that
  can point several ways is offered once for each way. With a pointer alone, the character buttons
  write into the selection.
- **A click on a clue takes what it shows.** If it is among the choices of the active tool, that
  choice becomes the active one. Shade looks at the paint behind the clue first, a two-colour tile
  as a whole with its colours and its direction, and then at a coloured ink. Place looks for the
  symbol and its direction. The pointer turns into a pipette where a click would take something, and
  the click does nothing else. This works wherever the active tool cannot answer, such as in clue
  blocks and beside the grid. Write has nothing to pick up.
- When Shade or Place offers several kinds of places, **Aim at** lets the solver pick one. With
  **Auto**, a cut cell takes an answer on the piece under the pointer if pieces are allowed. Choose
  **Cells** to reach the whole cell instead. The game remembers this choice for each tool.
- Where Place offers spots as well as other places, Shift with **Auto** reaches the spots. A given
  and an answer on the same side or corner stand beside one another. Each has room even when it is
  the first symbol of its drawing there.
- An erased cut can leave two painted halves behind. If the halves make a whole colour or a
  two-colour tile, Shade offers that choice. A part that cannot be entered needs a cut in Start. The
  author sees it in the list of marks still to cover.

### The right button and erasing

- **The right button marks ✕, "not here":** not shaded, no symbol, no border, not joined. A drag
  that starts on a ✕ removes them, any other puts one at every place it passes. Givens stay as they
  are. On a side or corner that can hold several symbols a ✕ stands for all of them: it replaces
  every symbol the solver put there, and cannot be placed beside a given one. With Connect a ✕ says
  that two cells are not joined. A right drag from one cell to the other sets it, and so does a
  click within 0.2 of the side between them. At a corner, where several pairs meet, a click does
  nothing. With Trace, right-click a side within the same reach or drag along it. A right drag with
  Shift can also cross out cuts. Backing up all the way leaves no click behind.
- **An answer and a ✕ replace each other,** as two fills do. Backing up brings back what was there
  except on a left drag with Shade.
- **Answers are erased with the left button,** by starting on the same one, as in the designer, or
  with **Empty**.
- **Where "not here" means nothing, the right button erases,** as in the designer. That is so for
  typed characters, answers or notes, whichever is being written, for colour notes and for painted
  areas.

### Dividing

**Divide** is drawing borders, with painting as a second way to do it. Both are at hand at the same
time and mix freely: **a drag that starts on a side or corner draws a border, a drag that starts
inside a cell paints an area.** The shape of the pointer says which it will be. The right button
follows the same split: on a side it marks ✕, inside a cell it clears the paint. Two buttons, Border
and Paint, narrow it to one for solvers who want that. Where two painted areas touch, the border
between them appears by itself. It goes away when the cells are repainted, not by erasing it.
Tracing along it draws a border of its own there. A ✕ cannot stand on it, and one that was there
goes when the border appears, as part of the same stroke. A cut through a cell is always drawn,
because painting takes whole cells. Dragging from one area into another takes over its cells, as in
the designer.

The pointer reaches 0.15 of a cell's width in from a side. Shift starts a border for a cut, even
from a cell centre. **Paint** alone always paints. **Empty** (0) clears by the same starting rule.
**Auto** (1) goes on to the next colour for a new area. Keys 2 to 7 keep a colour. A border that
painting makes is thin until the solver draws over it or a check announces a match.

### Notes

Notes are a layer of their own and are **never compared**.

- Following the [notes
  trial](https://github.com/viell-dev/slop-logic-grids/issues/199#issuecomment-7920223238),
  **Answer** for one cell has a separate **Several cells** choice. It starts in **Corner** and can
  be changed to **Centre** or **Answer**, including on the selection itself. Choosing a note mode
  for one cell uses it for any selection until the solver goes back to **Answer**. Starting again
  resets both choices.
- Space steps through **Answer**, **Corner** and **Centre** on the same selection. Shift+Space goes
  the other way. **Colour** has its own keys. Space from there goes back to **Answer**. The active
  mode is always shown. Hold Shift or Ctrl while typing a character or clicking its button for one
  corner or centre note respectively, where the browser allows it. Show Shift+Space from Answer for
  Centre in the hints. Browsers reserve some Ctrl combinations, including Ctrl+W to close a tab.
- Use the number row by position for digits, symbol shortcuts, colours and Alt with a tool number.
  For an unmodified answer the character on the key takes priority if offered. This keeps é on a
  French keypad. If only one case of a letter is offered, typing either case chooses that key. This
  does not change how Check compares answers.
- A note goes into every selected cell. If all of them have it, it is removed from all.
- A cell's written notes hide while it holds written text and come back when it is cleared.
- A ✕ belongs to the answer tool it was made with and is stored with it, so a digit does not remove
  the ✕ that says "not shaded", and one cell can hold a ✕ of two tools.
- **A right click on a clue crosses it out,** and another brings it back. That works on clues
  outside the grid and in cells that take no answer, and on any clue while tracing or connecting.
  Where the active tool can mark a side, a click within its reach of that side marks ✕ there
  instead: 0.2 for Trace and Connect, and for Divide the reach that the pointer shows.
- Try a green tick beside a stack when the solver has crossed out all its clues. Use the gap to the
  grid if there is room. Uncrossing one removes the tick. It says only what the solver has marked.
- **Hide notes** hides all of it except ✕, which would otherwise seem to block or vanish.

### Helpers

![A picture puzzle with the lines through the pointer, keys on the colours, and a clue being clicked](./images/p23-picture.png)

Each is a switch, off until the solver turns it on, remembered in the browser for all puzzles, and
never part of the puzzle.

| Helper                          | What it does                                                                                                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Lines through my selection**  | An amber wash over what **all** selected cells have in common. One cell: every line of cells through it. Several in one row: that row and no column. Nothing shared: nothing |
| **Lines through the pointer**   | Thin blue lines along both edges of every line of cells through the cell under the pointer                                                                                   |
| **With the region around it**   | Adds the region to both, for example a 3 × 3 box. Offered only when the puzzle has regions                                                                                   |
| **Highlight matching text**     | On a single given or answer, a pink rim inside each cell with the same text, including visible corner and centre notes                                                       |
| **Grey out used-up characters** | Dims a character that stands as often as the author set                                                                                                                      |
| **Tell me when it is solved**   | Says **Solved!** by itself as soon as the answer matches, and nothing before that                                                                                            |
| **Show mistakes at once**       | Marks what the saved answer does not have, see [checking](#5-checking)                                                                                                       |

- A helper with nothing to work with in this puzzle is not shown. Only Write has a selection, and
  only characters are greyed out. The switch uses the tool's own word, such as digits.
- Lines run in all directions the grid has and on through the clues at their ends. Wash and lines
  differ in shape as well as colour, so both can show at once.
- The last two need a saved answer that can be compared. Without one they cannot be switched on.
- **A region** is found by walking from cell to cell without crossing a border in Start or one of
  the heavier printed lines. An area outlined on its sides counts like a border. The puzzle has
  regions when that gives at least two. This needs no rules. Where a heavier line every five is only
  there for counting, the solver leaves the switch off.

### Undo, saving, starting again

- Everything is saved in the browser after each change and comes back on reopening. It belongs to
  the design, its grids, Start and answer tools, with everything those settle: the choices and what
  is locked. A changed clue therefore starts fresh. A corrected rule does not, nor does a corrected
  End that leaves the choices and locks as they were.
- **Start again** is one undoable step.
- The browser keeps the steps, the undo position, selection, cursor, tool choices and view. Opening
  Play again does not repeat an old Check against a possibly corrected End. If a browser cannot save
  a step, Play warns the solver and keeps working.
- There is no timer. It puts people under pressure who came to think. There is no progress bar
  either. A count of what is left would tell the solver which cells matter.

## 5. Checking

**Check is a button** (Ctrl+Enter). Nothing is compared, and nothing hints at the answer, until it
is pressed or the solver has switched on a helper that does. There are exactly three answers:

| State            | What it says                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------- |
| Match            | **Solved!** This matches the saved answer.                                                                       |
| No match         | **This does not match the saved answer.** Compared: digits and shading. Notes are ignored. It may be unfinished. |
| Nothing to match | **There is nothing to check.** The puzzle has no saved answer that can be compared.                              |

- Only in the designer, a mismatch adds “Or the end state may need correcting.”
- A puzzle has one correct answer, but the program cannot tell whether the author found it. So it
  speaks of the saved answer and never calls the solver's wrong.
- Other ways to draw the same answer do match, as [section 6](#6-comparing-with-the-authors-answer)
  lists.
- It does not say where, how much, or whether the puzzle is merely unfinished. Each of those tells
  whether a guess is right, and a solver who wants that has a helper for it.
- "Compared" is written from the answer tools, because a stray mark of the right kind blocks a
  match.
- The next change clears an old result.
- **Only Check and Tell me when it is solved can say that a puzzle is solved.** What follows a match
  happens then and not before: notes hide, and input still works.
- **Show the picture alone** fits the grids without their clue blocks, printed lines, frames or
  dots. Crosses, the selection and guides disappear too. The grids keep their paper, the marks drawn
  on them in Start and the solver's own work. **Show the whole puzzle** or Esc returns to the
  previous view. Editing does too, once the stroke ends, so the picture stays under the pointer.
  Looking at the picture changes neither the saved view nor the undo history.
- A match does not wait for decoration. A division matches once every border is settled, even with
  cells left uncoloured and borders only implied. The player then shows every border in full, in the
  solver's own look and without adding marks to their answer.

**Show mistakes at once** works for every answer tool, because it uses the lists of section 6: **a
mistake is something in the solver's list that is not in the author's.**

- What is missing is never shown, and ✕ and notes never count. An answer that is only unfinished
  therefore shows nothing: symbols on one place are looked at one by one, and where each line counts
  separately a stretch of one of the author's lines is no mistake. It changes nothing else on the
  sheet and never says that the puzzle is solved.
- It compares when a stroke ends or a character is written. A longer text is compared when the
  cursor leaves it. Changing tools or leaving Answer also finishes the text.
- A mismatch offers the same switch as Helpers. Turning it on leaves the result in place.
- The mark gets a red outline with pink behind it, the same for a digit, a cell, a symbol, a border
  and a line. The outline matters because red may be one of the puzzle's colours.
- In Divide a border that the author does not have is outlined, drawn or implied. Painting cells as
  one area also says that they belong together. If the author keeps some of them apart, the whole
  area is outlined, and not the place. Borders the solver has drawn split a painted area first, so a
  division that matches is never outlined.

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

Slice 4 introduced version 7 with the two optional choices in
[`play`](./drawing-model.md#1-the-design). Slice 5 added optional `greyAfter` there. Slice 6 adds
version 8 for names and Write settings, version 9 for drawing choices and comparisons, version 10
for grids and places, version 11 for the treatment of looks in Start and version 12 for marks left
out of the answer. One tool collects all marks of its kind. Only the author's changes are saved
under that tool's name in `answers`, so drawing more of End can still change the rest. The [drawing
model](./drawing-model.md#1-the-design) gives the exact fields for each tool. Here is the outline.

```ts
type Kind = "Write" | "Shade" | "Place" | "Trace" | "Connect" | "Divide";
interface Play {
  fills?: "shade" | "divide"; borders?: "trace" | "divide"; greyAfter?: number;
  answers?: Partial<Record<Kind, AnswerTool>>;
  leftOut?: Key[];
}

interface AnswerTool {
  name?: string;
  grids?: string[];
  on?: ("cell" | "side" | "corner" | "piece" | "spot" | "cut")[];
  choices?: string | Choice[];                                    // a string of keys for Write
  locks?: { look: string; role: "given" | "scenery" | "skip" | "open" }[];
  long?: boolean;                                                 // Write: answers may have more than one character
  added?: boolean;                                                // Divide without an example in End
  ignoreCase?: boolean; anyLook?: boolean; ignoreDirection?: boolean; directed?: boolean; perLine?: boolean;
}
type Choice = { look: string; turn?: number; facing?: number };   // look id, symbol turn or tile direction in degrees
```

[Progress](../../apps/designer/src/play/game.ts) lives only in the browser. The
[key](../../apps/designer/src/play/progress.ts) includes the design id and a hash of the grids,
Start and effective answer tools, including choices and locks. The undo steps reconstruct the answer
and notes without a second copy of either.

Only one **Player** tab at a time can save under a given key. It takes a browser lock before reading
progress and keeps it until the tab closes or opens a different puzzle. Another tab stays on the
list and says how to continue. Switching to Designer or looking at the list leaves the game open. If
the browser refuses locks, the solver can play with the warning that progress is unsaved.

**Play** in Designer keeps one trial and view per design. Trying a changed puzzle replaces an
incompatible trial. Deleting the design removes both and Undo in the list restores them. A one-time
cleanup removes old trials for deleted designs and for earlier versions of the same puzzle. It
leaves Player's games alone.

Without any settings, the file stays at version 6. [Files from Prototype 22 need not
open](./prototype-22.md#9-files-rules-and-export), but they still do. There is one kind of file for
the designer and the player.

`leftOut` names marks of End. Running numbers are written anew on saving, so rewrite these names
with them, and drop those whose mark is gone. Colours in answer tools count as used, and **Change it
everywhere** changes them there too. Two choices that become the same are one. When two looks become
one, matching decisions stay and conflicting decisions return to **Auto**.

The solver's marks use the same names, the same change lists and the same undo as the designer, in
maps of their own. The player cannot write to grids, Start or End.

## 8. Opening a puzzle to play

The first visit opens **Player**. A switch at the top left changes between **Player** and
**Designer**. The browser remembers which was used last. The addresses ending in `?play` and
`?design` still go straight to that side. This replaces the opening choice after the [Fireflies
trial](https://github.com/viell-dev/slop-logic-grids/issues/213#issuecomment-7948395207).

**Switching sides leaves each puzzle where it was.** Each side keeps its own sheet, undo history,
notes and view, even when the same file is opened on both sides.

- **Player** opens a file or continues a puzzle played here. **Open** (Ctrl+O) at the left returns
  to the list. Esc goes back to the current game. Reloading resumes it. The list keeps a copy of the
  puzzle under the same key as the solver's progress. A correction that keeps the game replaces that
  copy. The page shows nothing of End and offers no Start / End switch. Player can say that the file
  is too old or needs a newer version. Other file errors stay general because the reader's
  explanation can include text from End.
- **Designer** has its own list of designs and its own Start / End / Play switch. **Play** tries the
  current design on its sheet. This never adds a puzzle to Player or changes a game there. Older
  builds kept one shared list. Those entries and saves stay in Player.

The [prototype runs
locally](https://github.com/viell-dev/slop-logic-grids/issues/219#issuecomment-7957611078). Send the
puzzle file to a solver who can [run their own copy](../../README.md#run-it). The `?play` address
opens the list without passing on a puzzle or anyone's progress. Whoever wants to see the solution
opens the file in Designer. The file holds it in readable form, and the player does not pretend
otherwise. This keeps an honest solver from stumbling over the solution, and that is all it has to
do for now. Nothing is uploaded.

## 9. Building order

Every slice brings its rows for **Show me**, its part of the proposal, and its part of "every mark
has a place to go". So no slice leaves the author guessing.

Choose a puzzle for each trial that can comfortably be solved with the tools available in that
build. Printed marks in the examples should be described as printed, especially when they look like
notes a solver might expect to change.

| #   | Slice                       | What can be tried at the end                                                                                                                      | Trial |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | **Play a digit puzzle**     | Press Play in the designer, write digits, press Check or be told when it is solved. See which marks in End are covered                            | yes   |
| 2   | **Shade and place**         | Solve a picture and a star puzzle on squares and triangles, with ✕ on the right button, keys for the colours, and clicks on clues                 |       |
| 3   | **Trace and connect**       | Solve an edge loop, a pearl loop and a word search                                                                                                | yes   |
| 4   | **Divide**                  | Solve one area puzzle by painting, by drawing borders, and by both. Be asked once what the colours or borders mean                                |       |
| 5   | **Notes and keeping at it** | Notes in several cells at once, hidden under answers. Close the browser and go on later. Start again. Lines through the selection and the pointer | yes   |
| 6   | **The author's side**       | Change names, choices, places and switches. Spoiler check                                                                                         | yes   |
| 7   | **Open it to play**         | Open a file on the Play side without meeting the solution. Show mistakes at once, for every answer tool                                           |       |
| 8   | **Proof**                   | The remaining play puzzles and scenarios, a person new to the puzzle, documentation, the owner's remaining findings                               | yes   |

The owner [skipped the slice 6
trial](https://github.com/viell-dev/slop-logic-grids/issues/207#issuecomment-7924856587) on build
`7790b65` and asked to continue.

## 10. Proof

The [evidence for the five
goals](https://github.com/viell-dev/slop-logic-grids/issues/105#issuecomment-7949388713) includes
browser solves of all ten puzzles. The first Fireflies solver finished and understood **Check**,
using **Show mistakes at once** to resolve questions about the rules. A first solve with only the
rules and **Show me** remains unverified. The owner [ended human
testing](https://github.com/viell-dev/slop-logic-grids/issues/105#issuecomment-7957695514) with this
limit recorded.

### Five scenarios

| #   | Scenario                                                                                                                                                                                                        | Passes when                                                                                                                                                            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Sudoku, 9 × 9.** The same note in six cells, a digit over notes, clear it. Reload halfway. Both line helpers and regions on. Once by keyboard only, once by mouse only                                        | No click is needed to switch between digits and notes. The notes and the selection's place come back. The wash for three cells in one row covers the row and no column |
| 2   | **Picture, 15 × 15, with own colours and two-colour tiles.** Pick colours by key and by clicking clues. Double back and turn into the next row. Mark empties with the right button and cross out finished clues | Every painted cell stays painted. One undo restores the old tile and crosses. ✕ never affects Check                                                                    |
| 3   | **Edge loop, 7 × 7.** Long strokes, back out of a wrong turn without letting go, cross out sides, mouse only, all helpers off                                                                                   | Nothing lights up on hover and no stray marks appear                                                                                                                   |
| 4   | **Areas.** Solve by drawing borders only, by painting only, and half and half. Use other colours than the author, and one colour for two neighbours                                                             | All are Solved, the last one before everything is coloured. The remaining borders then appear                                                                          |
| 5   | **An invented puzzle** with an unusual character and shading, played by someone who has never seen it                                                                                                           | They manage without being told how, using the rules and Show me, and understand what Check tells them                                                                  |

The [browser trials](../../apps/designer/e2e/player-proof.spec.ts) open [Up and
away](../../apps/designer/examples/up-and-away.json) for scenario 2 and
[Fireflies](../../apps/designer/examples/fireflies.json) for scenario 5. The first doubles back over
a two-colour tile and a cross, undoes and redoes the run, crosses out a row of clues and finishes
the picture. The second uses the ★ button, the 1 key and Shade and tries Check with one light
missing.

The [owner's first
solve](https://github.com/viell-dev/slop-logic-grids/issues/213#issuecomment-7948160691) was by
someone new to this puzzle. They understood Check and used **Show mistakes at once** to settle
questions about the rules. That leaves open whether the rules and **Show me** alone suffice. The
rules now say exactly one firefly in each row and column, that light can overlap and that some cells
may stay dark.

The [picture proof](../../apps/designer/examples/up-and-away.test.ts) and the [Fireflies
proof](../../apps/designer/examples/fireflies.test.ts) work from the clues alone, then compare the
one solution they find with End. These scripts run only in tests.

### Ten play puzzles

Original constructions, built on the proof puzzles of Prototype 22 where possible.

The [file tests](../../apps/designer/src/play/proof.test.ts) check that every puzzle below and every
trial file opens ready to check, accepts the author's answer and saves unchanged. Both edge loops
have **The loop matters** saved so the solver never needs to choose. The [opening
tests](../../apps/designer/e2e/openToPlay.spec.ts) check what the solver sees when the author leaves
a choice open, and that the solution stays out of the page.

[Binary strip](../../apps/designer/examples/binary-strip.json) and the symbol Latin square [Four
elements](../../apps/designer/examples/four-elements.json) have [writing
tests](../../apps/designer/src/play/game.test.ts) and [browser
solves](../../apps/designer/e2e/play.spec.ts). A pencilled zero leaves the answer unfinished and has
no outline. A changed character gets an outline around that character alone.

[Nine boxes for Play](../../apps/designer/examples/nine-boxes-play.json) keeps the 25 clues of the
[exercise](../../apps/designer/examples/nine-boxes.json) and adds its [unique
answer](../../apps/designer/examples/nine-boxes.test.ts). The [notes
trial](../../apps/designer/e2e/notes.spec.ts) covers scenario 1 and crossing out a stack in
scenario 2. Set `DESIGNER_EXTRA_BROWSERS=1` to run the keyboard trial in Firefox and WebKit too.
WebKit is useful evidence for Safari, which still needs a check on an Apple device.

[Split-colour picture](../../apps/designer/examples/split-colour-picture.json), [One star per
region](../../apps/designer/examples/one-star-per-region.json) and [Three-axis picture with a
zero](../../apps/designer/examples/three-axis-with-zero.json) have [comparison and stroke
tests](../../apps/designer/src/play/brushes.test.ts) and [browser
solves](../../apps/designer/e2e/shade-place.spec.ts). The latter also try the turn of scenario 2 on
a 15 × 15 sheet.

The [mistake trials](../../apps/designer/e2e/mistakes.spec.ts) cover every answer tool. For Shade
and Place, the [comparison tests](../../apps/designer/src/play/brushes.test.ts) check the extra
shaded cell, the tile turned the other way, the star in its new place and the triangle painted the
wrong colour. Nothing shows at the empty place a star came from.

[Seven by seven loop](../../apps/designer/examples/seven-by-seven-loop.json) is the mouse trial in
scenario 3. In the [mouse
trial](https://github.com/viell-dev/slop-logic-grids/issues/196#issuecomment-7915271037), the line
followed the hand and backing up worked. Dots alone made it hard to see where to put crosses, so the
example now has dotted grid lines. It has no printed crosses. [Its
proof](../../apps/designer/examples/seven-by-seven-loop.test.ts) settles every side using only the
numbers and the rule that a dot has two lines or none. [Edge
loop](../../apps/designer/examples/edge-loop.json), [Pearl
loop](../../apps/designer/examples/pearl-loop.json) and [Cut-out word
search](../../apps/designer/examples/cut-out-word-search.json) have [comparison and stroke
tests](../../apps/designer/src/play/paths.test.ts). The [browser
solves](../../apps/designer/e2e/trace-connect.spec.ts) include all four.

Show mistakes at once leaves a missing side alone, outlines a spare side or a wrong join, and
outlines a whole highlight that joins parts of two words. Even if every pair belongs to some word,
that highlight belongs to none. In [Divide](../../apps/designer/src/play/division.test.ts) a painted
area can cross a hidden border. The tests check that the outline follows the solver's paint, shrinks
as drawn borders split it and disappears when the division matches.

The [Rectangle division](../../apps/designer/examples/rectangle-division.json) [browser
solves](../../apps/designer/e2e/divide.spec.ts) cover scenario 4. In the file tests, leaving an area
empty and open gets no outline. Joining two rectangles with paint outlines the joined area. Drawing
the missing border through that paint clears the outline. A spare border gets an outline of its own.

[Shaded Latin board](../../apps/designer/examples/shaded-latin-board.json) has a [unique
solution](../../apps/designer/examples/shaded-latin-board.test.ts). The [browser
solve](../../apps/designer/e2e/player-proof.spec.ts) checks one cell twice. With the right shading
and a wrong digit, only the digit gets an outline. With the right digit and the shading missing,
nothing does. Both fail Check. The file tests also check that extra shading outlines just that cell.

| #   | Puzzle               | What it proves                                                                                                    |
| --- | -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 1   | Binary strip         | A missing zero fails even with a pencilled zero                                                                   |
| 2   | Symbol Latin square  | A changed character fails, a changed font passes                                                                  |
| 3   | Split-colour picture | One extra shaded cell fails, and so does a tile turned the other way; a click on a clue takes its tile            |
| 4   | Edge loop            | Started elsewhere and drawn backwards passes; one missing side fails                                              |
| 5   | Pearl loop           | Drawn in two strokes passes; crossing to the wrong side fails                                                     |
| 6   | One star per region  | One moved star fails even though the counts still hold                                                            |
| 7   | Rectangle division   | Borders, painting and a mix pass; an empty area without borders, a merged pair and an extra border fail           |
| 8   | Cut-out word search  | Highlights that share letters stay separate; reversing one passes; two words drawn as one fail                    |
| 9   | Three-axis picture   | Played on triangles with clues in three directions, among them a zero and an empty line; one wrong triangle fails |
| 10  | Shaded Latin board   | Digits and shading must both match; change only one at a time                                                     |

For every puzzle keep one answer that must pass, one almost right answer that must not, and one that
only looks different and must pass. Run them without a browser, together with every case in section
6, and play each once in the browser. Say for the almost right answer what **Show mistakes at once**
must outline. That is nothing when it only lacks something, as for any unfinished answer.

## 11. Risks and the cheapest way to find out

| Risk                                                                                    | Try first                                                                                              | If it fails                                                                           |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Tools taken from End surprise the author                                                | Before slice 1: run the proposal on the sixteen proof puzzles as a list, without a player, and read it | Ask once, on the first Play, with the proposal filled in                              |
| "This does not match" frustrates when a stray mark is the cause                         | Scenario 2 with one stray cell                                                                         | The result offers to switch on **Show mistakes at once**                              |
| In large pictures a stroke that replaces ✕, or a ✕ that replaces answers, destroys work | Slice 2: a 15 × 15 picture with many ✕                                                                 | A drag passes over the other kind unless it starts on one, as in many picture players |
| Wash and lines are lost on a colourful puzzle                                           | Slice 5: both on the split-colour picture                                                              | The wash becomes an outline too, in its own colour and width                          |
| Border and Paint get in each other's way near the edge of a cell                        | Slice 4 tests all three solves at a reach of 0.15. Include scenario 4 in the slice 5 owner trial       | The two buttons decide, and starting place does not                                   |
| Ctrl and a digit is taken by the browser                                                | Slice 5 in Chromium, Firefox and Safari                                                                | Space and the buttons remain                                                          |

## 12. Left out, and when to reconsider

| Left out                                                              | Reconsider when                                                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Several accepted answers, "any" in a cell                             | Authors have puzzles that need them. The lists in section 6 have room    |
| Opening or locking a single cell apart from its look                  | A puzzle needs two cells that look the same to behave differently        |
| Clearing notes a new digit rules out                                  | Authors can say which cells exclude each other                           |
| Live conflicts, hints                                                 | The program knows rules                                                  |
| Choosing what the left and the right button do, as in a paint program | ✕ on the right is in the way, or pictures want a colour on each button   |
| A timer                                                               | Someone asks for it. It would be a switch, off by default                |
| Authors switching a helper off for their puzzle                       | Authors ask for it                                                       |
| Trying out a guess and taking it back as one                          | After the basics; the change lists already make it cheap                 |
| Joining distant places with one or two bridges, moving pieces         | A play puzzle needs them. They can be drawn but not yet answered         |
| Colouring the areas left empty once an area puzzle is solved          | The finished picture looks bare in use. It changes nothing about solving |
| Joining two areas by dragging from one into the other                 | Taking over cells turns out to be the wrong habit for area puzzles       |
| Replay and solve time                                                 | When solved puzzles are stored for players                               |
| Links, accounts, files that do not hold the answer                    | When there is a service                                                  |

In the [notes
trial](https://github.com/viell-dev/slop-logic-grids/issues/199#issuecomment-7920223238) the owner
suggested a separate colour for “not here” in pictures. When revisiting mouse buttons, try it in
place of ✕, keeping it distinct from the paper and leaving **Empty** available to erase.

## 13. Decided with the owner

Answers from 17 December 2026, recorded in
[#106](https://github.com/viell-dev/slop-logic-grids/issues/106). They continue the list in
[Prototype 22](./prototype-22.md#17-decided-with-the-owner), and a finding from a trial can still
change any of them. Numbers 22 to 25 are how this plan takes up what the owner added while reading.

| #   | Decision                                                                                                                                                | Where              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 12  | The solver may answer anywhere on the grid, with the tools End was drawn with. Authors mark no cells. Once the program knows rules it can work out more | Section 2          |
| 13  | One correct answer per puzzle for now. It can be reached and drawn in different ways                                                                    | Section 6          |
| 14  | Check says that something does not match the saved answer, never that it is wrong, and not where                                                        | Section 5          |
| 15  | Drawing over a ✕ replaces it, wherever a ✕ has a meaning                                                                                                | Section 4          |
| 16  | The right button marks ✕ and removes it. Answers are erased with the left button. Choosing what each button does may come later                         | Section 4          |
| 17  | A left click on a side draws no border in the player either. Borders are dragged                                                                        | Section 4          |
| 18  | No timer. An option later, off by default                                                                                                               | Section 12         |
| 19  | One kind of file. Opened under Play it cannot be edited and does not show the solution, opened under Design it can be edited, played and looked at      | Section 8          |
| 22  | Check is pressed by hand. A switch makes the player say by itself when the puzzle is solved                                                             | Sections 4 and 5   |
| 23  | Mistakes can be shown at once, as a switch that is off                                                                                                  | Section 5          |
| 24  | Colours and symbols have keys, as far as keys go, and a click on a clue takes what it shows                                                             | Section 4          |
| 25  | Lines through several selected cells show only what the cells share. The pointer has lines of its own, and regions can join in                          | Section 4, Helpers |
