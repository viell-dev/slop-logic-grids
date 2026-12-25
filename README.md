# Logic Grids

Logic Grids lets you [play](#play) and [draw](#draw) grid puzzles in a desktop browser. You can
invent a puzzle, write its rules in your own words and draw the answer. Press **Play** to try it on
the same sheet. **Check** compares what you drew with the saved answer. It cannot judge another
solution by the rules.

**[Prototype 23](https://github.com/viell-dev/slop-logic-grids/milestone/23) is finished and
unreleased.** It adds [Player](./docs/plans/prototype-23.md) to the [Prototype 22
designer](./docs/plans/prototype-22.md). Open a puzzle file, take notes and return to it later. Your
progress and designs stay in your browser. There is no public site.

**[Prototype 24](./docs/plans/prototype-24.md) is finished too.** It is an engine that reads the
rules of a puzzle from a file and proves whether it has exactly one solution. Read [how to run
it](./crates/cli/README.md) and [how well it works](./docs/trials/rules-engine/README.md).

**[Prototype 25](./docs/plans/prototype-25.md) is finished too.** It puts the engine into the
designer. In [Rules](#rules-that-the-program-can-check) you say what your marks mean, and **Prove**
tells you whether the puzzle has exactly one solution. Choose ready-made rules, or [build your
own](#build-your-own-rule). Read [how newcomers got on with it](./docs/trials/rules-view/README.md).

**[Prototype 26](./docs/plans/prototype-26.md) is in progress.** It smooths the way from a first
idea to a puzzle that somebody else can solve, and tests that way much harder.

![A number puzzle in the designer with a thermometer, three dashed cages, black dots, inequality signs and a ringed number, and the settings for lines beside it](./docs/images/designer.png)

## Run it

Install Node.js at the version in [.nvmrc](./.nvmrc) and [Rust](https://rustup.rs). Run these
commands from the repository root and open the address that Vite prints. The first time takes about
a minute longer, because it builds the engine. To do [without Rust and the
engine](./CONTRIBUTING.md#without-the-engine), set the environment variable `VITE_ENGINE` to `off`.

```sh
npm ci --ignore-scripts
npm run dev
```

The first visit opens **Player**. Switch between **Player** and **Designer** at the top left. The
browser remembers which you used last. Addresses ending in `?play` or `?design` go straight there.
To give someone a puzzle, send them the JSON file. They need their own running copy of Logic Grids.
Your local address works on your computer. Nothing is uploaded. The file contains the answer, so
opening it in **Designer** can give it away.

For static hosting, run `npm run build` and serve `apps/designer/dist/` over HTTP. You can draw and
play on your own computer without an account.

Use a mouse and keyboard with current Chrome, Edge or Firefox on Windows or Linux. The automated
checks run the full suite in Chromium, the engine behind Chrome and Edge, and a selection in
Firefox. Edge itself, Safari and macOS have not been tested.

## Draw

**New** (Alt+N) asks for squares or triangles, for a size, typed or dragged over its picture, and
for dots, ruled lines or paper. The grid is a patch on an endless sheet, and you can paint on it,
next to it and around it. It can begin with slots for clues on its sides.

On a Mac, use Option (⌥) for Alt. While typing text, Option with a number key can enter a character
such as a bracket. Click a ready-made tool to change tools while typing.

| To do this               | Do this                                                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Pick a ready-made tool   | Choose a toolset beside the tools, then click one of its tools or press its number, with Alt while typing      |
| Keep a tool of your own  | Set a tool up, click **Save current as tool** under the toolset and name it. It is then in **My tools**        |
| Paint cells              | Choose **Fill** (F) and drag over them, or click one                                                           |
| Paint part of a cell     | Hold Shift with **Fill**. A cell that is not cut gives the part at its nearest side                            |
| Paint a pattern          | Choose **Pattern** under **Paint**: hatch, cross-hatch or dots. The lines run on from one cell to the next     |
| Paint two colours        | Choose **Split** and both colours. R turns the split, Shift+R back. Triangles split from a corner to a side    |
| Mix an own colour        | Click **Own colour** under a colour line. Mix it, set its opacity, or type or paste its code                   |
| Take a colour up again   | Click **Pipette**, then the sheet: a cell, half a tile, a line or a number. Esc puts it away                   |
| Put a clue on a colour   | Give a text a disc, box or place **Backing** with any paint of **Fill**. R turns a split, Alt+R while typing   |
| Recolour a whole puzzle  | Open **Own colour** for a colour it has and switch on **Change it everywhere**. Clues and paper change too     |
| Paint a picture's clues  | In **Picture clues** each colour of the cells has a cell and a clue tool, in the order the colours came        |
| Recolour a clue          | Drag **Fill** over clues. The same colour or the right button takes it off and leaves the number               |
| Trace borders            | Choose **Border** (B) and drag along the sides, from corner to corner                                          |
| Cut a cell into pieces   | Hold Shift and trace through the centre, or stop at the middle of a side. **Fill** paints each piece           |
| Type digits and letters  | Press 1 for **Given digit** in **Number grids**, click a place and type. The place keeps one character         |
| Type a run of digits     | Switch on **Continue in the next place**. The caret moves on, Space skips a place, Enter starts the next line  |
| Turn the way typing goes | With **Continue**, drag out of the place that way, slantwise too. Arrow keys move and turn the caret           |
| Type longer text         | Choose **Text** (T). Enter or a click elsewhere writes it, Shift+Enter breaks the line                         |
| Write long labels        | Set **Long texts** to **Run on**. The text then begins at the edge of its cell and goes on over the next ones  |
| Type on a side or corner | Click near it, or Shift and an arrow. Shift-click writes in a corner of the cell, Alt-click anywhere           |
| Edit a text              | Double-click it, with **Text** or **Select**. The panel changes its look meanwhile. Enter or Tab writes it     |
| Paste rows of givens     | Click with **Text** and paste. Each line fills a line of cells, and tabs separate places                       |
| Place symbols            | Choose **Symbol** (S) and click a place, or drag to stamp each place. The same symbol again erases it          |
| Pick a symbol            | Search the shapes, type any character, or click a block shape together on the 5 × 5 pad                        |
| Aim arrows or chevrons   | They follow the pointer. R turns the next symbol one step, Shift+R turns it back                               |
| Share a side             | Symbols of other shapes, texts, a border and lines share a side. Ctrl keeps a second symbol of one shape       |
| Bend a line into a sign  | Choose **On a line: Join** for a chevron across a side. The line beneath bends into it                         |
| Draw a line              | Choose **Line** (L) and drag through cells, slantwise too. Start near a corner or a side to run along those    |
| Grow or close a line     | Drag on from its end, or from its middle for a branch. Coming back to the start closes it                      |
| Give a line its ends     | Pick a bulb, ring, arrow or bar for each end. A thermometer and a route can run through the same cells         |
| Ring several digits      | Set **Cells under the ring** to 2 or 3. It becomes a pill, and an arrow then starts at the edge of the pill    |
| Keep every drag apart    | Switch on **Each drag is its own line**, as for the words of a word search                                     |
| Draw a straight line     | Hold Alt as you drag, from the start or part way. An end near a centre, corner or middle joins it, or is free  |
| Draw a cage or a region  | Choose **Area** (A) and drag over cells. Pick dashes or a line inside them, the sides, or none, and a wash     |
| Label a cage             | With **Label** on, type the total after the drag. The next drag writes it, a click only ends the typing        |
| Grow or shrink an area   | Drag out of an area of the same look to grow it. A first step that stays inside takes cells away               |
| Overlap areas            | Another look takes the cells it covers from areas with the same kind of outline. A cage and a region overlap   |
| Take a mark again        | Choose **Select** (V) and click it. Alt-click takes the one below, and **Here** lists all marks of the cell    |
| Take several marks       | Drag a box around them, or Shift-click each. Double-click takes a border with all that it runs on with         |
| Take all visible marks   | Press Ctrl+A with **Select**. Clues hidden by a change of grid stay where they are                             |
| Take all of one look     | Take one of them and click **Select same look**                                                                |
| Draw more like a mark    | With nothing selected, hold I and click it, or use **Copy a look**. Its tool comes up with that look           |
| Restyle marks            | Set their look in the panel under **Selected**. R turns symbols and splits, Delete takes the marks away        |
| Give marks another look  | Select them, hold I and click a mark of that kind that looks as they should                                    |
| Move marks               | Drag what is selected, or press an arrow key. With Alt, texts, symbols and lines leave the grid                |
| Copy marks               | Drag them with Ctrl, or press Ctrl+D for a copy beside them. Again and again it makes a row                    |
| Copy to another place    | Press Ctrl+C or Ctrl+X, point at a cell and press Ctrl+V, also in another design with cells of that shape      |
| Put a mark over another  | Select it and click **Bring forward** or **Send back**, or press Page Up or Page Down                          |
| Put marks side by side   | Select one that shares its cell and choose **Side by side**. On a side or corner they stand so already         |
| Take back the last cells | Back up before you let go of the button. What was there before comes back                                      |
| Erase                    | Drag with the right button, or start where the chosen look already is                                          |
| Erase marks of any kind  | Choose **Eraser** (E). A click takes the top mark, a drag all that it passes. Switch off the kinds to keep     |
| Drop a stroke            | Press Esc before you let go                                                                                    |
| Undo and redo            | Ctrl+Z and Ctrl+Y. A drag is one step                                                                          |
| Move the sheet           | Hold Space or the middle button and drag, choose **Hand** (H), or turn the wheel                               |
| Zoom                     | Ctrl and the wheel, or + and −. **Fit** (Ctrl+0) shows everything, **Home** the main grid                      |
| Cut cells out of a grid  | Choose **Grid** (G) and click or drag over cells. A drag that starts on a cut cell brings cells back           |
| Add or take away lines   | With **Grid**, pull a grip outside a side out or push it in. Nothing that is drawn moves or goes               |
| Change how a grid looks  | With **Grid**, pick **Dots**, **Ruled** or **Paper**, then switch the dots, lines, frame or paper on their own |
| Space lines apart        | With **Grid**, drag a grip between two lines across them, or open a gap in the panel and type its size         |
| Put clues beside a grid  | With **Grid**, pull a **+ clues** tab out, one slot for each cell of the way. **New** can begin with clues     |
| Change clue slots        | With **Grid**, pull the grip on their outer edge or push it in, or set them in the panel                       |
| Rule or frame clues      | With **Grid**, set their lines, frame and paper in the panel. They count for every clue block of the grid      |
| Type stacks of clues     | With a clue tool of **Picture clues**, click where a stack starts. Space is the next clue, Enter the next line |
| Leave out clue numbers   | With a clue tool, press Space in an empty slot. Later, double-click the clue and delete its number             |
| Add another grid         | With **Grid**, click **Add grid**: other cells, another size. Drag its name to move it, with Alt anywhere      |
| Shape another grid       | With **Grid**, click it, its name or its entry in the panel, where it can be named, sized, placed and removed  |
| Join two grids           | Hold Alt and drag a **Line** from one to the other. Its ends follow when a grid is moved                       |
| Draw the solution        | Press X, or Alt+X while typing, or click **End**. Start shows beneath it and stays as it is. X goes back       |
| Correct a clue later     | Go back to **Start** and correct it there. End shows it corrected, as it holds no copy of it                   |
| Check the solution       | In End, the panel counts what End adds by look. A click on a line of that list selects those marks             |
| Drew on the wrong one?   | Select it and click **Move to End** or **Move to Start** in the panel                                          |
| See only the solution    | In End, click **Show only what End adds** on the tab above the sheet, and again to see Start                   |
| Write the rules          | Click **Rules** (U), then **Write the rules…** on the left. Esc or a click elsewhere ends it                   |
| Format the rules         | Ctrl+B for bold, Ctrl+I for italics, or the buttons, also for lists. Help for **Rules** shows the signs        |
| Share it as a picture    | Click **Export** (Ctrl+E), choose what the page shows, then **Save PNG**. Esc goes back to drawing             |
| Make a few rules larger  | Move **Text size of the rules** in **Export**. They fill more of the room beside the puzzle                    |
| Share the solution too   | In **Export**, choose **End** and save a second picture                                                        |
| Put your name on it      | Type it under **By** in **Export**. It follows the title on the picture, and is not in the design's file       |
| Draw without a mouse     | Move with the arrow keys. Enter starts and ends a stroke. Esc leaves the sheet for Tab, and goes back to it    |
| Look up a tool           | Press F1 or the **?** by the tool's name, again to close it. A narrow window shows it in place of the settings |

### Rules that the program can check

Press **Rules** beside Start, End and Play. On the left are the rules in your own words, as the
player reads them. The program can't read those. On the right you tell it what your marks mean.

![The Rules view with a puzzle of digits, cages and black dots. On the right stand a rule for each of them and the verdict: Exactly one answer. It is the one in End.](./docs/images/rules.png)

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

Some marks are about more than the place where they stand:

- **Cages and lines** are about the cells that they cover, and a number inside of a cage belongs to
  it. A line begins at its bulb or ring and ends at its arrow. If both ends look the same, it begins
  where you began to draw it.
- **Signs on a side,** such as `<` or an arrow, are about the two cells beside them, and point to
  one of the two.
- **Heavy lines of the grid,** and borders that divide it, are about the parts between them.
- **Clues beside the grid** are about the cells of their line, seen from there. Several on one line
  can be its runs, in order, and so can several numbers in one clue, such as `3 1`. The paint of a
  clue says which colour it counts. A line without a clue means nothing until you give it a rule,
  for example that it stays empty.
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

Most of [the examples](./apps/designer/examples/) have such rules. Try `one-of-each.json`,
`dots-and-cages.json`, `four-elements.json`, `edge-loop.json` or `split-colour-picture.json`.
Several grids are one puzzle, as in `two-grids.json`: a rule holds in all of them, but a row ends
with its grid. All of them need the same kind of cells. Drawing, sharing and playing never need
these rules, and the player doesn't see them.

#### Which rules come first

The program compares every rule with End, and fills in the numbers that fit. Under a rule it says
how well it fits:

- "Fits all 4, and 9 of 76 other places" is a good sign. End obeys the rule at your four marks, and
  hardly anywhere else.
- "Fits all 4, and every other place too" says little. It would fit wherever the marks were.
- "Fits 5 of 6" can be a slip in your drawing or in End. Point at the rule to see where.
- If there is only one mark of a kind, many rules fit it by chance.

It is only a guess. The program can't know what you mean, so read the sentence before you choose.

#### When a rule is broken

The rule says what is wrong with the numbers in End, as in "They add up to 9, not 7." or "There is
more than one 4." Point at that to see the cells. Then either End or the rule has a slip. Where the
cells say enough, such as two stars that touch, it only counts the places.

If many rules are wrong in the same way, the marks may be [about something
else](#rules-that-the-program-can-check) than you think.

#### Copy a rule

The two sheets beside a rule copy it. If other marks can have the same rule, you choose which: the
rule for black dots is then there for white dots as well, and you only change what differs. Choose
**the same marks** to say something similar about them. A rule that you built opens for that.

#### Build your own rule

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

#### What to do with the result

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
- **No answer.** The program names a few rules that can't hold together. Point at one to see the
  marks that are to blame. One of these rules, or one of these marks, has to change.
- **Couldn't tell.** The program stops after a minute. You can let it search for 10 minutes, and
  then for an hour. If it has found an answer by then, you can look at it, but there may be others.
  It gets easier when more of the answer is printed in Start.

#### See what is still open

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
no rule reads. If a rule about cages and their numbers skips a cage without one, it says so.

## Play

In **Player**, use **Choose a file** or pick a puzzle you have played in this browser. **Open**
(Ctrl+O) at the top left takes you back to the list. Esc returns to the puzzle. If the author still
needs to set up the answer, **Check** says “There is nothing to check.”

In **Designer**, draw the clues in **Start** and the answer in **End**. Press **Play** (Alt+P) from
either drawing to try it on the same sheet. Start stays in place. The tools on the right come from
what End adds. **Start** and **End** take you back to drawing, with the design and its undo history
intact. Switching to **Player** leaves the design behind and returns to your own puzzle there.

Try a file from [`apps/designer/examples/`](./apps/designer/examples/) in **Player**. Looking inside
the file will give away the answer. **Show me** shows how to use the selected tool.

| To try                       | Choose a file                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| A short puzzle               | `binary-strip.json`, `four-elements.json` or `one-star-per-region.json`                       |
| Writing and shading together | `fireflies.json` or `shaded-latin-board.json`                                                 |
| Notes in a Sudoku            | `nine-boxes-play.json`                                                                        |
| A picture in several colours | `split-colour-picture.json` or the larger `up-and-away.json`                                  |
| A picture on triangles       | `three-axis-with-zero.json`                                                                   |
| A loop or a word search      | `edge-loop.json`, `seven-by-seven-loop.json`, `pearl-loop.json` or `cut-out-word-search.json` |
| Dividing a grid into areas   | `rectangle-division.json`                                                                     |

- By default **Write** takes its characters from End. Digits and letters come with the rest of their
  set to keep missing ones a secret. A character in Start that Write could enter is a given and
  stays put. Symbols such as ★ have a number key beside them when a digit is free.
- Use the number row even on keyboards where digits normally need Shift. For example, on a French
  keyboard the 5 key enters 5 and Shift with it writes a corner note. If the keypad offers the
  character on the bare key, that character comes first. If only one case of a letter is offered,
  either case types it.
- A new puzzle starts with nothing selected. Click a cell or press Tab for the first empty one.
- Click or drag to select. Click a selected cell or blank paper to clear the selection. Shift-click
  or Shift-drag to add cells. Start on a selected cell to remove cells instead. With Shift, going
  back over a cell leaves the change in place.
- One cell starts in **Answer**. Set **Several cells** to **Corner** (the default), **Centre** or
  **Answer**. You can also change that choice while several cells are selected. Choose a note mode
  on one cell to use it for any selection until you switch back to **Answer**.
- Space cycles **Answer**, **Corner** and **Centre**. Shift+Space goes back. Hold Shift while typing
  a character or clicking its button for one corner note. From **Answer**, press Shift+Space to
  switch to **Centre**. You can also hold Ctrl while clicking a keypad button for one centre note.
- **Colour** tints the selected cells. A note goes in every selected cell. Repeat to clear it.
  Written notes hide under an answer and return when you clear it. **Delete** and the right button
  erase in the current mode.
- In **Answer**, the same character again clears it. Where longer answers are allowed, keep typing
  to add characters instead. Backspace takes the last one.
- Arrows move, Shift and arrows extend the selection, Tab goes to the next empty cell. Esc leaves
  the sheet for the controls. In shorter windows **How to answer** shows the instructions for the
  selected tool to leave room for the keypad. **Show me** and **Help** (F1) open the same pictures
  for that tool.
- **Shade** colours cells. **Place** puts symbols on the grid. Click or drag to draw. Start on the
  same colour or symbol to erase it. With **Shade**, you can double back to reach another row and
  keep every cell you painted or erased. With **Place**, drag back to take back part of a stroke.
  Undo takes back the whole stroke. When several kinds of places are available, use **Aim at** to
  pick one. **Auto** takes the piece under the pointer in a cut cell. Choose **Cells** for the whole
  cell.
- When there are several choices, click one, press its key (1 to 9, then a to z), or click a clue
  where the pointer becomes a pipette. A tile in two colours is picked up as a whole, the same way
  round. Alt with a number switches tools.
- **Trace** follows the sides from corner to corner. Hold Shift to draw half a side or, where the
  puzzle allows it, cut through a cell. **Connect** joins the cells you drag through. A click alone
  draws nothing. Drag back to take back a turn. In a new stroke, start along a matching line to
  erase it.
- If the author chose **Each drag is its own line**, draw each word in one drag. Words can share
  letters. Draw the same word again in either direction to erase it.
- **Divide** lets you draw borders and paint areas in the same puzzle. Start on a side or corner for
  a border, inside a cell for paint. The pointer changes shape. Press **Border** or **Paint** to use
  just one, and press it again to use both. Shift works as it does for Trace.
- **Auto** gives each new area a colour. You can also keep one colour. Drag out of a painted area to
  grow it, taking over the cells you cross. The right button clears paint inside a cell or marks ✕
  on a side. **Empty** (0) clears paint, drawn borders and crosses.
- Two areas make a border where they touch, even in one colour. Paint beside an empty cell leaves
  that edge undecided. Draw the border yourself or paint the other side. Check compares the borders
  and cuts. You can leave entire areas empty if you draw their borders.
- With Shade, Place, Trace and Connect, the right button marks ✕ for “not here”. Click a side or
  drag to mark sides with Trace or pairs of cells with Connect. Start on a ✕ to clear crosses. An
  answer and a ✕ replace each other. **Empty** (0) clears both for the selected tool. Crosses never
  count when checking. A printed mark that the tool could draw is a given and stays put.
- On the left, **Check** (Ctrl+Enter) and its result sit below the rules. Check compares with the
  saved answer. It knows nothing of the rules. **Tell me when it is solved** announces a match on
  its own and starts off. **Start again** clears answers and notes in one step that you can undo.

After **Solved!**, press **Show the picture alone** to see your drawing without clue blocks, printed
lines, dots, crosses or guides. **Show the whole puzzle** or Esc brings back the view you had. You
can keep drawing or typing. An edit takes you back to the puzzle too.

Right-click a printed clue to cross it out or bring it back. The answer tool takes priority where it
can make a mark. In a clue block, crossing out every clue in a row or column adds a green tick
beside that stack. Only your crossings set the tick. **Hide notes** hides everything you noted
except ✕. Check ignores all notes.

The helpers start off. This browser remembers your switches across puzzles. An amber wash shows the
lines shared by all selected cells. Blue edges follow the pointer. Both can include the region
around the cells. With **Highlight matching digits**, click a given or an answer to see a pink rim
inside every cell with that digit, including visible notes. This works for text too.

**Show mistakes at once** outlines extra marks in red when you finish a stroke or type a character.
For longer text it waits until you leave the cell. It never shows what's missing. In Divide, a
painted area that crosses a border in the saved answer gets one outline around the whole area. You
can split it by drawing a border. Switch this helper on under **Helpers** or after a mismatch under
**Check**. Only Check and **Tell me when it is solved** announce a match.

To offer **Grey out used-up digits**, set **Grey out after** in End under **Answer tools**. Choose
how many times each character can appear, including givens. You can still enter a dimmed character.

The browser keeps answers, notes, selection, view and undo history separate from the design file.
**Player** and **Play** in Designer keep separate games, even for the same file. Trying a design
leaves the list in Player alone. Reload to continue. A change to the grids, Start or available moves
starts a fresh game. Correcting a rule or fixing End keeps your game if the tools, choices and
locked places stay the same. If the browser runs out of space, Play warns you.

Play a puzzle in one **Player** tab at a time. If another tab already has it open, close that tab or
open a different puzzle there, then choose the puzzle here. Each tab can play a different puzzle.
Switching to Designer leaves your game open.

In **Designer**, trying a changed puzzle replaces the previous trial for that design. Deleting the
design removes its trial too. **Undo** in the list brings both back.

### Set up the answer

In End, leave nothing selected to see **Answer tools**. For now it covers text in whole cells,
fills, symbols, areas, borders and lines through touching cells. For a loop you can start anywhere,
go either way and draw it in several strokes. If something is missing, click its reason to select
it. Until everything is covered, you can play without checking. The [player
plan](./docs/plans/prototype-23.md#2-how-the-program-knows-what-a-solver-may-do) explains how the
tools are chosen.

To keep a mark just for yourself, select it in End and tick **Leave out of answer**. For example,
you might write the sum beside a row as a check on your drawing. It stays there when you save. Play
ignores it when choosing tools and checking the answer. If you move it or cut it into pieces, the
mark or its pieces stay out. A copy starts in the answer. Press Esc to see **Answer tools** again.
Click the count of marks left out to select the visible ones and untick the box to put them back.

Give any tool a **Name** to use in Play, including in the pictures and the result of Check. Changing
the name keeps your game and leaves the tool free to follow the drawing.

For **Write**, type the **Characters** together to set the keypad yourself. For example, enter
`1234★` to offer a star even if the answer never uses it. The buttons below show exactly what the
solver will see. A short keypad can give away which digits or letters never occur. **Use characters
from End** goes back to the automatic set. Choose **Length** to allow one character or longer
answers, and **Ignore upper and lower case** to let either case count. **Add Write** offers a keypad
even before you draw an answer. You can play then, but there is nothing to check.

For a drawing tool, set up **Fill**, **Symbol**, **Border** or **Line** as if you were going to
draw. Under **Answer tools**, press **Add to Shade**, for example, to offer that paint without
putting it in End. Press a picture marked **×** to take it off the list. **Use choices from End**
restores the automatic list. You can also add any of these tools or **Divide** to an empty puzzle.

Choose what Check cares about. **Shade** can count any colour as filled. **Place** can ignore which
way a symbol points. **Trace** accepts any border look unless you switch that off. **Connect** can
accept any line look and compare either the cells joined or each whole line. **As drawn** follows
the Line tool's setting for each look. If a line has an arrow or bulb at just one end, you can make
its direction count too.

Open **Where** under a tool to choose which grids or clue blocks take answers. Keep at least one.
**Shade** and **Place** can work on whole cells or on pieces separated by cuts in Start. **Place**
can also use sides, corners and spots. For **Trace** and **Divide** you can turn off cuts through
cells and still draw half sides. If a change puts an answer out of reach, click the reason to find
it on the sheet. **Use grids from End** and **Use places from End** restore those suggestions
separately.

Open **Marks in Start** under a tool and click a count to outline the marks on the sheet. **Given**
keeps them fixed and counts them in the answer. **Scenery** lets the solver draw over them. For
example, if red squares are clues and the solver can also paint red, change the red paint from
**Given** to **Scenery**. The change applies to every mark with that look on the tool's grids.

Under **Cells by colour**, choose **Left out** to keep a tool out of cells of that colour, or
**Open** to let it use them. For example, leave dark squares out of Write in a sum puzzle. **Auto**
follows the drawing again. These choices are separate for each tool.

In the designer, where colours cover the grid or borders split it, **Play** asks once what matters.
Choose **The colours matter** for a picture, **The loop matters** for a loop, or **It divides the
grid** for areas. Change your choice under **Answer tools** in End. Check the area count there,
especially when two areas touch in one colour. **Area** keeps them separate. **Fill** makes them
one. If an area's edge is undecided in End, Play shows the gap and offers to make one area of the
empty cells. Save after answering so that other people can check their answers too.

Before sharing, play the puzzle yourself and press **Check**. Save the design and give the solver
the JSON file to open in **Player** on [their own copy](#run-it). Your progress stays in your
browser. Anyone who wants to see End can open the same file in **Designer**. If Player says a puzzle
needs a newer version, reload the page or update Logic Grids. Files from earlier prototypes may be
incompatible.

## Keep your work

**Your browser keeps every design** from the first change on, as you draw. Close the page whenever
you like, and the designer goes on with the design you changed last. **New** leaves the others as
they are. **Open** (Ctrl+O) lists them, where you can also delete one. Clearing the browser's data
for this site deletes all of them, a browser that runs out of space may do so too, and no other
browser or computer has them. If the browser refuses to keep a design, the bar at the top says **Not
saved** and the status bar says why.

**Save** (Ctrl+S) writes an editable JSON file, to a place you choose or as a download, depending on
the browser. Use it for a backup, or to take a design elsewhere. **Choose a file** in **Open** reads
it again. If you open a file while the browser has another version of the same design, that version
stays in the list as a copy.

A new tab begins with a new design while another tab has the last one open. You can open the same
design in both. If you change it in both, the second one goes on as a copy, so nothing is
overwritten. Undo for drawing lasts until you open or make another design, or close the page. **My
tools** are no part of a design. This browser keeps them in the same way.

[`apps/designer/examples/`](./apps/designer/examples/) holds designs to open and draw in, such as
grids with gaps and with clue blocks, and the same grids with texts on every sort of place. The
browser tests draw the sixteen proof puzzles of Prototype 22 from New, as well as the six exercises
of the plan (layered 5 × 5, split sums, coloured picture, perforated grid, nine boxes, mixed 6 × 6).
Each puzzle has a script beside it that finds its one solution and compares End with it.

**Files need not stay readable while there are prototypes.** Rules that the program can check use
version 13. Leaving marks out of the answer uses version 12. Changing how an answer tool treats
marks in Start uses version 11. Choosing grids or places for an answer tool uses version 10. Custom
drawing choices, comparison switches for drawings and a hand-added Divide use version 9. Tool names
or Write settings alone use version 8. Choices about colours, borders or greying out alone use
version 7. Other designs use version 6 from Prototype 22. The designer reads all eight. A file with
marks that this version cannot draw yet opens all the same. The designer says how many there are and
saves them unchanged, except that symbols in a cut cell move with its cuts as texts do.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
