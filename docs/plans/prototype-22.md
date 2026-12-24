# Prototype 22 · Draw any grid puzzle

A desktop designer built from the ground up. It keeps what worked in Prototype 21 (a full-window
drawing application where an author can put anything anywhere, write the rules in plain text, and
draw a Start and an End) and replaces the drawing tools, the grid and the file underneath them.

![The designer with a thermometer being drawn](./images/p22-designer.png)

**Read this first, then the issue you are working on.** This document owns how the designer behaves.
[The drawing model](./drawing-model.md) owns the technical side: places, marks, grids and the file.
The [milestone](https://github.com/viell-dev/slop-logic-grids/milestone/22) owns progress. When a
decision changes, change it here in the same pull request. [Prototype 23](./prototype-23.md) adds
the player.

## 1. What this prototype is for

An author can draw a puzzle the program has never seen, correct it as easily as they drew it, and
draw its solution on top. Nothing is checked, solved or interpreted.

It is done when all of these hold:

| Goal                            | Evidence                                                                                                                                                  |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unfamiliar puzzles can be drawn | The sixteen proof puzzles in [section 14](#14-proof) are drawn with the released tools, saved and reopened.                                               |
| Drawing is faster               | The six exercise drawings stay under the action limits in [section 14](#14-proof).                                                                        |
| The tools behave alike          | One set of tests runs the rules in [section 5](#5-how-every-drawing-tool-behaves) against every drawing tool.                                             |
| It explains itself              | Every tool has picture help from the slice that adds it, and someone new draws a puzzle with Help alone.                                                  |
| It is not a square-only tool    | The same tool code draws on squares, triangles, spaced grids and clue blocks, and the tests run on all of them.                                           |
| It stays quick                  | On a dense 50 × 50 grid a pointer move costs under 8 ms and a zoom step under 16 ms at the median, [measured as described](./drawing-model.md#measuring). |
| It feels right                  | The repository owner has tried the builds named in [section 13](#13-building-order) and their findings are handled.                                       |

**Outside this prototype:** playing, checking an answer, rules the program understands, solving,
accounts, sharing, phones and touch.

## 2. What changes from Prototype 21

| Prototype 21                                                             | Prototype 22                                                                                   |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Every label costs three actions: click, type, Enter                      | Click and type. With **Continue in the next place** the caret moves on by itself               |
| Most dots, rings, arrows and bulbs are typed characters that sit crooked | Real drawn shapes, and line ends that belong to the line                                       |
| Each tool has hidden modes and its own meaning for Shift and Alt         | One set of rules for every drawing tool                                                        |
| The panel changes the last label when you meant the next one             | The panel says **Next mark** or **Selected**, never both                                       |
| Select restyles one label or region at a time and copies nothing         | Select moves, copies and restyles any marks, also many at once, and lists what lies at a place |
| A side has one good spot for a clue, exactly in the middle               | Several clues on one side or corner make room for each other                                   |
| End is a separate copy of Start                                          | End is drawn on top of Start, so correcting a clue corrects both                               |
| Clue areas are ordinary cells the author cuts, spaces and aligns         | Clue blocks belong to the lines they describe and follow them                                  |
| A grid always prints all its lines                                       | A grid is dots on an endless sheet. Lines, frame and paper are parts you add, for clues too    |
| Square arithmetic in every module                                        | Tools ask the grid. Only one file per grid kind knows its shape                                |

## 3. Words in the interface

Use these words and no others.

| Word       | Meaning                                                     |
| ---------- | ----------------------------------------------------------- |
| Sheet      | The endless page                                            |
| Grid       | A patch of cells on the sheet. There can be several         |
| Clue block | Slots beyond the ends of a grid's lines, one stack per line |
| Mark       | One drawn thing: text, symbol, fill, border, line or area   |
| Tool       | What the pointer does                                       |
| Toolset    | A named list of ready-made tools                            |
| Start, End | The puzzle as given, and the solved puzzle                  |

## 4. The screen

| Part       | 1440 × 900 | 1280 × 720 | Holds                                                                                                                                  |
| ---------- | ---------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Top bar    | 44 high    | 44 high    | Toolset button, New, Open, Save, Export, Undo, Redo, title and save state, **Start / End**, zoom, Fit, Home, **Help**                  |
| Tool rail  | 58 wide    | 54 wide    | The ten tools with name and key, always all of them                                                                                    |
| Toolset    | 184 wide   | 168 wide   | Toolset menu, its ready-made tools as picture and name, the first ten with a number key. The toolset button folds it away entirely     |
| Sheet      | the rest   | the rest   | The drawing, nothing floating over it except End's tab                                                                                 |
| Panel      | 280 wide   | 256 wide   | **Next mark**, or **Selected** with **Here**, or **Grid**. Scrolls on its own                                                          |
| Status bar | 26 high    | 26 high    | What click, drag, right button and the modifier keys do in this tool, and where the pointer is. A key without a use here is not listed |

No maximum width. The sheet takes everything that is left. Small grids are not stretched: 100% is 56
px for a cell, which is the first view. **Fit** shows everything on the sheet and stops at 140%.
**Home** shows the main grid. Free zoom goes further. Only the toolset list and the colour picker
open over anything, and both stay inside the window. Help, when it is open, stands to the right of
the panel.

The top of the panel always shows a live sample of exactly what the next mark will look like. With
Select and nothing selected, the panel shows the grid, and in End what End adds in its place. When
the window is narrow the status bar drops its last hints. Help has them all. A message takes
priority over hints and can wrap to another line. Long tool names can wrap beside their pictures.

Keep Prototype 21's dark shell, light sheet and restrained accent colour. Amber belongs to Start,
teal to End.

### Help

![Help open to the right of the settings, showing the active tool](./images/p22-help.png)

**Still pictures with a short text beside them.** Each thing a tool can do is one row: a caption of
at most eight words and two to four frames that show the hand, the keys held and what is on the
grid. No video, no animation, no page of prose. The picture at the top of [section
5](#5-how-every-drawing-tool-behaves) is made this way and is the model.

- **Closed until asked for.** One click on the **?** beside the tool's name, or F1, opens the rows
  for that tool. Another click closes them, and so does **Close**, which stays in sight while the
  rows scroll. Nothing ever opens help by itself.
- Open, it stands to the right of the panel, so that the author can read a row, change a setting and
  try it on the drawing at the same time. It is about 420 px wide, more in a wide window so that its
  pictures are larger, and a little less in a small one. In a window up to 1264 px wide it takes the
  place of the panel, as the drawing would not have enough room beside both.
- It follows the active tool, and the rows of another tool start at their top. A list at the top
  leads to every other tool, the grid, Start and End, the rules, and the export.
- The tool's own stroke comes first. The common rules follow and look the same for every tool,
  because they are the same.
- **The frames are drawn by the designer itself.** A row is data: a small starting grid, the path of
  the hand, the keys, a caption. The strokes of section 5 run along that path and the sheet draws
  each frame. A row can therefore never show something the tool no longer does, and its last frame
  is also a test.
- A tool is not finished without its rows. They arrive in the same slice.
- Each row has a text for screen readers that says what happens from frame to frame.

## 5. How every drawing tool behaves

**The tools behaving alike matters more than any single tool being clever.** Text, Symbol, Fill,
Border, Line and Area follow the rules below on every kind of grid. Wherever a rule makes sense it
applies. The exceptions are listed, each with its reason. Add one only when the common rule makes no
sense for a tool, never because another rule would be a little handier there.

![What the hand does and what appears](./images/p22-gestures.png)

1. **The tool decides the kind of place, the pointer picks which one.**
2. **Where a drag starts decides the whole drag.**
   - Nothing of this sort there: draw.
   - The same sort in the same look: erase.
   - The same sort in another look (colour, width, pattern, direction): replace.
3. **Only the same sort of thing is replaced.** Two fills, two cages, two walls, or a white dot and
   a black dot cannot exist together, so the new one takes the place. Different things always live
   together: a thermometer, a cage, a wall, a greater-than sign and a dot can share one side. The
   same holds when marks are moved or pasted. **Ctrl keeps both** where a place can hold two.
4. **Backing up takes it back,** one step at a time, and brings back whatever was there before the
   drag. An erasing drag that backs up restores too.
5. **The right button erases** what this tool draws, whatever its look, one mark at each place.
6. **Shift is finer, Alt is off the grid, Ctrl keeps both.**
   - Shift lets the tool use parts of a cell: the middles, the spots and the pieces.
   - Alt places without snapping: a text, a symbol, or a line in one straight piece. The tools that
     draw on cells and sides have nothing to do there and ignore it.
   - Ctrl adds a mark where it would otherwise replace one. Fill and Border ignore it: a cell has
     one paint, which may be a tile of two colours, and a side has one line.
7. **A drag is one undo step.** Esc during a drag drops it.
8. **What a click would place shows faintly first.** A tool that does nothing on a click shows
   nothing until it draws.
9. **Drawing never selects.** Settings stay as they are until the author changes them. Only a double
   click on a text does, for as long as it is edited.
10. **Nothing is refused.** Every place on the sheet takes marks, on the grid, in a hole or outside.

Space-drag and middle-drag pan. The wheel scrolls, Shift-wheel scrolls sideways, Ctrl-wheel and
pinch zoom at the pointer.

### Things that are joined up

Borders, lines and areas are made of joined pieces, so for them the **first step** decides and not
the pressed point.

- It runs along something of the same sort: rule 2 applies to that. The same look is erased, another
  look is replaced.
- It leaves what is there: the drawing goes on from that point. A line of the same look continues
  from its end or branches from its middle, and an area of the same look grows into the new cell. In
  another look a new line or area begins.

Backing up to where the drag started takes the first step back, and what it decided with it. The
next step decides again.

### What is the same sort

![One side with several things on it](./images/p22-together.png)

| Tool   | Replaces                                                                            | Lives together                                   |
| ------ | ----------------------------------------------------------------------------------- | ------------------------------------------------ |
| Fill   | Any fill. A cell, or a piece of a cut cell, has one paint, which may be two colours |                                                  |
| Border | Any border. A side has one line                                                     |                                                  |
| Text   | Any text at that place                                                              |                                                  |
| Symbol | In a cell any symbol. On a side or corner the same shape                            | A dot and a greater-than sign on one side        |
| Line   | A line with the same ends and dashes, on the stretch they share                     | A thermometer and a route through the same cells |
| Area   | An area with the same kind of outline, in the cells they share                      | A dashed cage across a solid region              |

**Several clues on one side or corner make room for each other.** Texts and symbols there stand side
by side along the side and shrink when they get too many. The faint preview shows the new
arrangement before the click. In a cell they lie over each other instead, because a digit on a shape
is the common case. With a mark selected that shares its place, the panel can switch that place
between **Side by side** and **Over each other**. What comes to the place later does as the marks
that are there.

### The exceptions

| Tool                                    | Differs in                                                                             | Why                                                                |
| --------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Text                                    | A press does not erase or replace. It puts the caret there, and typing replaces        | Letters come from the keyboard, and a click must be harmless       |
| Border, Line                            | A click draws nothing                                                                  | One side or one point is not a stroke, and stray clicks are common |
| Select                                  | Ctrl copies during a drag. What a copy lands on is replaced                            | Two marks on a place come from drawing them, and a copy from Ctrl  |
| Line with **Each drag is its own line** | Never goes on from another line. Erases only when exactly the same line is drawn again | Two words in a word search share letters and must stay two         |

### Numbers behind the feel

Distances are fractions of a cell's **width**, the widest circle that fits in it. They then feel the
same at any zoom and on every shape. On a square the width is the side.

| What                                 | Value                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Click or drag                        | Under 4 px of travel is a click                                                                                                                                                                                                                                                                                                          |
| Between two pointer events           | The path is a straight line. Everything it crosses counts, in order, however briefly. [Work the crossings out](./drawing-model.md#7-strokes-and-changes) and do not look at points along the way                                                                                                                                         |
| Painting cells (Fill, Area)          | Takes each cell as soon as the path enters it, so the cells of one drag share sides. A path exactly through a corner, as a keyboard slant goes, passes the cells round it the shorter way, of two ways the one with the cell whose name sorts first. On a cut cell, or with Shift, Fill takes each piece the same way, one step for each |
| Painting other places (Symbol, Text) | Takes each place the pointer lands on, one step for each, and only places of the sort where the drag starts, so a stamp along a row of cells passes the sides between them by. In a gap between cells the pointer is on the line, so a cell, a piece or a spot takes nothing there                                                       |
| Tracing sides (Border)               | The first 0.35 of the nearest side's length belongs to one corner, the last 0.35 to the other, the stretch between to its middle. A side is drawn on arriving at a corner from its middle                                                                                                                                                |
| Reach of a trace                     | 0.35 from a side. Further inside a cell the trace waits. Once a drag has been at a corner, a trace that comes out of the cell elsewhere goes round it the shorter way, so one drag draws one line                                                                                                                                        |
| Tracing a line (Line)                | Takes the cell the pointer is in, or the nearest corner or middle of a side. Where places of one sort meet at a point only, as cells round a corner or the corners across a square, it takes none within 0.28 of that point, so diagonals are clean. **Auto** picks the sort where the drag starts, as Landing on Auto does              |
| Ends of a straight piece (Line, Alt) | Within 0.15 of a centre, corner or middle of a side of a printed cell: that stop, on whichever grid is there. Otherwise a free point                                                                                                                                                                                                     |
| Landing on **Auto**                  | Within 0.22 of a corner: the corner. Within 0.2 of a side: the side. Otherwise the cell, or the piece of a cut cell. With Shift, the nearest spot, 0.6 of the way from the centre to a corner or the middle of a side                                                                                                                    |
| The finer stops (Shift)              | Within 0.2 of a side the same as without Shift, but the middle of a side counts only nearer to the side than to the cuts from the centre to its corners. Elsewhere a corner from halfway out to it, or the centre                                                                                                                        |
| Shift during a drag                  | Counts from the moment it is pressed until the drag ends, so letting go never strands a cut. A cell taken whole before stays whole, so backing up takes it back whole                                                                                                                                                                    |
| Starting just outside a grid         | Reaches the rim from 0.2 cell away                                                                                                                                                                                                                                                                                                       |

**Where the pointer is decides the stop, and nothing else does.** No tool remembers how it got
there. A path walked back then passes the same stops in reverse, however fast the hand moves, and
every step cancels. A rule that also looked at the last stop was tried first. It left marks behind
on 10 to 27% of random paths out and back. This one left none on 66,000, half of them with Shift
([what was tried](./drawing-model.md#10-what-has-been-tried)).

Prototype 21's border and fill feel was approved in use. Its [stroke
tests](https://github.com/viell-dev/slop-logic-grids/blob/0.0.0-prototype.21/apps/designer/src/strokes.test.ts)
describe it case by case. Rewrite them against the new interface. Where a case disagrees with this
section, this section counts. These differences are known and meant:

- A border of another width replaces instead of erasing.
- Backing up puts back what was there before the drag, older borders and erased cells alike.
- A side is drawn and taken back at the same point, 0.35 of its length from the corner.
- A path straight through the middle of a cell waits there and then goes round the cell to where it
  comes out. Of two equal ways it takes the one past the corner whose name sorts first, so cutting
  back from corner to opposite corner may draw the other half instead of taking back. Going back
  near the sides takes back.
- A side pressed in its middle is drawn towards whichever corner the trace reaches, also when it
  goes back past the press to the other corner.
- Fill paints holes too, because every place takes marks.

## 6. The tools

| Tool     | Lands on                                       | Click                                         | Drag                                          | With Shift                                         | With Alt                                                |
| -------- | ---------------------------------------------- | --------------------------------------------- | --------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------- |
| Select V | Any mark                                       | Takes the top mark                            | Moves the mark it starts on, or draws a box   | Click adds or removes. Drag always draws a box     | Click takes the mark below. Drag moves without snapping |
| Text T   | Cell, side, corner, spot, piece, free, or Auto | Puts the caret there                          | With Continue, sets the way typing goes       | Spots in a cell                                    | A free text on the sheet                                |
| Symbol S | Cell, side, corner, spot, piece, free, or Auto | Places, replaces or erases one                | Stamps every place passed                     | Spots in a cell                                    | Free                                                    |
| Fill F   | Cells and pieces                               | Fills, replaces or clears one                 | Paints every cell passed                      | The piece of the cell under the pointer            | –                                                       |
| Border B | Sides                                          | –                                             | Traces from corner to corner                  | May also walk through the middle of a cell         | –                                                       |
| Line L   | Cells, corners, or the middles of sides        | –                                             | Traces through places, diagonals included     | May stop on cells, corners and middles in one line | One straight piece from press to release                |
| Area A   | Cells                                          | A one-cell area, or takes the cell out of one | Draws an area, grows one, or takes cells out  | –                                                  | –                                                       |
| Eraser E | Any mark                                       | Erases the top mark                           | Erases what it passes over, piece by piece    | –                                                  | –                                                       |
| Grid G   | Grids                                          | Cuts or restores a cell                       | Shapes the grid, see [section 7](#7-the-grid) | –                                                  | Moves a grid without snapping                           |
| Hand H   | The sheet                                      | –                                             | Pans                                          | –                                                  | –                                                       |

A box in Select can start on a fill, on an area or on the paint of a clue, as these cover so much
that it could otherwise start nowhere. Only a drag that starts on something smaller, or on a mark
that is already selected, moves it.

### Text

The caret **is** the preview. It is a thin outline of the place with a blinking bar and a small
arrow that shows which way typing goes. Before a click puts it down, a fainter outline shows the
place that a click would take. Nothing of the caret lies on what is typed: once a text stands there,
waiting or written, the arrow goes, and on any place smaller than a cell the outline goes round the
text instead.

**One character per place** is a switch, on in the digit and letter tools of the toolsets. Text on
the rail starts with it off. **Continue in the next place** is a second switch below it, off at
first.

The caret moves only by a click or a key, never by pointing. A click puts it on one place, and it
stays there until a key or another click moves it or the typing ends. This is the answer of section
15 to typing where the pointer is, which the owner chose after trying it in slice 3
([#117](https://github.com/viell-dev/slop-logic-grids/issues/117)).

| Moment               | One character per place                                                               | Longer text                                                  |
| -------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Nothing typed yet    | A click puts the caret on the place                                                   | The same                                                     |
| A character is typed | It is written and the caret stays. The place keeps it, and more are ignored           | It waits at the caret                                        |
| … with Continue      | It is written and the caret moves on one place                                        | The same as without                                          |
| Space                | Leaves the place as it is. With Continue it skips a place                             | A space. In a clue block with Continue: the next clue        |
| Enter or Tab         | Ends the typing. With Continue, Enter starts the next line and Tab moves on one place | Writes it and ends the typing. With Continue: the next place |
| … in a clue block    | With Continue, Tab goes to the next clue and Enter to the next line                   | The same                                                     |
| Arrow key            | Moves one place and turns the writing direction                                       | Writes it and moves one place                                |
| A click elsewhere    | Puts the caret there at once. Where nothing lands, it ends the typing                 | Writes it, then the same                                     |

- Without Continue a place keeps the character written there until Backspace or Delete clears it, so
  a key pressed by mistake afterwards changes nothing and is no shortcut either. The caret then
  shows no bar, and the status bar says why the key did nothing. Since a click on the next place
  moves the caret there, a given costs a click and its character. The owner asked for both after the
  check of click-to-type ([#117](https://github.com/viell-dev/slop-logic-grids/issues/117)).
- Nothing typed is ever thrown away. Esc writes it and ends the typing, as Enter does. Undo removes
  it, one place at a time, and ends the typing. A paste is one undo step.
- What Space, Enter and Tab do to stacks of clues is in [Clue blocks](#clue-blocks).
- With Continue, Backspace takes back the place written last in the run and clears it. Otherwise,
  and with nothing written in the run, it clears the caret's place, as Delete always does.
- When keys move the caret, the sheet scrolls to show it and the status bar says where it went.
- A click puts the caret down writing the way the interface reads: left to right, and right to left
  once an interface reads that way. Only a drag with Continue and the arrow keys turn it, so a way
  chosen for one run does not carry over to the next. A click on the caret leaves it as it is.
- With Continue a **drag** out of a place puts the caret there and points it the way the drag goes,
  along the line that runs most nearly that way. Where no line runs within 37° of a slant, as across
  the corners of squares, the caret goes slantwise from cell to cell across their corners instead.
  That reaches eight ways on squares and six on triangles. A slanted run's next line starts in the
  cell below where it began. Without Continue a drag counts as a click. Writing into several places
  at once is left out.
- The right button erases the last text on each place it passes, of the sort where it starts: cells
  and their pieces, sides, corners or spots. One over a row of cells passes the sides between them
  by.
- **Shift and an arrow** go to the nearest place of any sort that way: a spot, a side, a corner or
  the next cell. Two arrows held together go slantwise the same way a drag does: along a line of
  cells that runs that way, or else across corners, so that every way can be reached.
- With Continue a run skips holes and ends where its line of cells ends. The caret then goes to the
  next line, below where the run began, as Enter does. In End, typing also skips the places whose
  text belongs to Start, and the lines that Start has filled. A small label in the corner of a cell
  does not count as its text.
- A run into a cut cell takes first the piece that it meets first, and goes on from the piece that
  lies furthest ahead. Typing to the right through a cell cut from the upper left to the lower right
  fills the lower piece, then the upper one, then the next cell, cut or not. On a piece Enter with
  Continue goes to the next piece of the same cell ahead, then past the cells that are not cut to
  the next cut cell, with one character per place too. **Piece** on a cell that is not cut lands on
  the whole cell.
- Typing on an occupied place replaces what is there. Shift-Enter breaks the line. Ctrl-click starts
  a second text beside the first, and Alt-click a free text, also when the click ends the typing.
- **Double-click edits a text, its words and its look.** It takes the text nearest to the pointer,
  which is selected while it is edited: the panel says **Selected** and changes the look of this one
  text, also between two keys. The settings for the next text stay as they were. The words and each
  change of the look are undo steps of their own. The owner asked for this during slice 8. Typing a
  new text selects nothing.
- Pasting several lines fills one line each. Tabs separate places, and an empty one between two tabs
  keeps its place. Pasted characters keep their columns, holes included, so a whole row can be
  pasted in End over its givens, and what falls on a hole or past the end of a line is left out. In
  longer text a paste without tabs is part of the text. The caret stays where it was, or with
  Continue goes on to where the paste ends.
- A free text keeps its size on the sheet: the size times the unit of the grid it was typed over.
  With Continue, Enter goes on one line below it, as a text of its own.
- Texts on a side or a corner stand in a row, along the side or from left to right, and shrink
  together when the row is longer than 0.9 of the side. The printed lines and borders there stop
  short of them, so no line runs through a clue.
- **Long texts** shrink into their cell, or they **run on**, as the names along the rows and columns
  of a logic grid do. A text that runs on keeps its size, begins at the edge of its cell and goes on
  over the next ones, upwards if it is turned by -90°. The owner asked for this in Prototype 25
  ([#323](https://github.com/viell-dev/slop-logic-grids/issues/323)).
- Settings: one character per place, continue in the next place, lands on, size, long texts, weight,
  face (Sans, Book, Mono), backing (None, Halo, Disc, Ring, Box, Place), the backing's paint, turn,
  ink. **Lands on** has **Free** as well, which does what Alt does, for Text and for Symbol. A
  number in a ring is one mark. A halo is an edge of paper around the letters, or a dark one around
  ink too light to show on paper.
- Any Unicode text. Characters that also exist as a colour emoji, such as arrows, are drawn as plain
  text in the chosen ink unless the author typed the emoji form. Long text wraps, then shrinks to
  fit, unless it runs on.
- While the caret shows, every character is text and never a shortcut, Space included, so the middle
  button pans meanwhile. A click on a control, such as another colour for the next clue, changes
  nothing about that. Only a control that was reached with Tab keeps its keys. Enter in a field of
  the panel keeps what was typed there, and the keys belong to the tools again. Once the typing
  ends, the single-letter keys work again until the next click. The arrow keys and Enter on the
  sheet put the caret down where the pointer is, or on the first cell. Alt with a number picks a
  ready-made tool even then, and writes the text first. From one text tool to another the caret
  stays where it is. On a Mac the caret keeps Option with a number to type characters such as
  brackets. Click the ready-made tool instead.
- Input methods and dead keys work. Take the guards from Prototype 21's input field and write the
  tests it lacks. The field has no visible box.

### Symbol

![Placing a greater-than sign on a side](./images/p22-symbols.png)

- Shapes drawn as outlines, so they are centred and look the same everywhere: dot, square, diamond,
  triangle, star, cross, tick, arrow, chevron, bar, plus, slash, half disc, hexagon, pentagon,
  heart, eye, flag, bolt. Each can be **open**, which fills it with the paper behind it, so a wall
  does not show through. Search by name.
- **Any character** can be used as a symbol too.
- **Block shape:** a 5 × 5 pad where the author clicks cells to make a small polyomino. The file
  stores the cells, not a picture. It is the last entry of the shape list.
- **Aim with the pointer** turns arrows and chevrons toward the side the pointer is on. **R** turns
  the next symbol one step further and keeps that turn while aiming, so a sign can point inward. One
  step goes to the next corner or middle of a side: 45° on squares, 60° on triangles. On a side it
  flips the sign. Any other angle can be typed.
- On a side the line under a symbol is interrupted, **joined** to it, or left alone. Joined, the
  line itself bends into a greater-than sign, as Prototype 21's notches did. On a corner the lines
  that meet there are interrupted or left alone.

### Fill

![A solid colour, a pattern and two colours](./images/p22-fill.png)

Paint is a solid colour, a pattern (hatch, cross-hatch, dots) or **two colours** split corner to
corner, either way. A triangle is split from a corner to the middle of the side across. The panel
offers **Solid**, **Pattern** and **Split**, and Split has a colour line for each colour and a
button that turns the split.

- **R turns the split** to the next one of the cell under the pointer, clockwise, and Shift+R turns
  it back: four ways on squares, six on triangles. Fill keeps the way the first colour faces, and
  each cell takes the split that faces most nearly that way, so a row of triangles that point up and
  down shows one direction.
- Coloured picture puzzles use such tiles in the picture and behind their clue numbers, so the
  backing of a text takes the same paints as Fill. A backing of the whole place is split as a tile
  of its cell. A disc or a box is split through its middle the way the split of the text's cell
  faces, or a square's where the text stands on a side, a corner or the free sheet. R turns it as
  well while no caret takes the keys. While one does, Alt+R turns the split of the text that is
  being typed.
- A text with a backing of the whole place colours its cell like a fill: under the printed lines and
  borders, and over a fill that is already there. It needs no characters, so a clue can be only its
  colour.
- **Fill changes the colour of such a text**, as that is the paint that shows in its place. The same
  paint again, or the right button, takes it off and leaves the number. A clue without a number goes
  with its paint. A fill that lies under the text stays as it was. At first Fill painted under the
  clue, where nothing of it showed.

With Shift, Fill paints the piece of the cell between the cuts drawn in it. Without cuts it paints
the wedge between the centre and the nearest side.

### Colours

![The pipette taking a colour from a two-colour tile](./images/p22-colours.png)

Many picture puzzles are made for their colours, so an own colour has to be as easy to use as a
standard one. Every colour setting in every tool is the same line:

- **The standard colours**, with **Auto** or **None** in front where it applies.
- **This design:** the design's own colours, in the order in which they were first drawn with. They
  are the same in every tool, so a colour mixed for a cell is at hand for its clue. One that nothing
  uses any more stays until the design is closed, and is not saved.
- **Own colour** opens a picker under the line with a field, the hue, the opacity, and a code to
  type or paste. The field has saturation across and brightness up. A code has three, four, six or
  eight hex digits, with or without `#`. Every change is the line's colour at once. Until something
  is drawn with it, the colour shows on the **Own colour** button and not yet under **This design**.
  Paper belongs to the design, so the grid shows it while it is mixed. Letting go keeps it, as one
  colour of the design and one step to undo.
- **Change it everywhere** stands above the open picker, with the number of marks and papers that
  have the line's colour. Without any it is greyed out. While it is on, mixing recolours all of them
  in Start and End, cells and clues alike, also in patterns and two-colour paints. The sheet shows
  it at once, and it is one undo step when the hand lets go. A colour that is only passed on the way
  stays as it is. A click on a swatch or with the pipette changes the colour once and switches it
  off again, so that the next click is for the line alone. The settings of the tools, **Picture
  clues** and the design's own colours change with it, and go back with undo. **My tools** keep
  their colours, as they belong to no design. Changed into a colour that the design has already, the
  two are one, and only undo can tell them apart again.
- **The pipette** takes a colour from the sheet. The next click takes the one under the pointer for
  this line, draws nothing and puts the pipette away. It takes what lies on top: one half of a
  two-colour tile, the ink of a number, a line, the paper. The colour and its code show beside the
  pointer before the click. In End it takes colours of Start as well. Enter takes the colour at the
  keyboard's cursor. Esc, the right button or another tool puts it away.

How own colours, clues and toolsets fit together best has to be found by trying ([section
15](#15-risks-and-the-cheapest-way-to-find-out)).

### Border and cuts

![Cutting a cell in two](./images/p22-cuts.png)

Solid, dashed, dotted or **blank**, any width and ink. A border takes the place of the printed line
on its side, the frame included, and a blank one leaves the side empty.

With Shift held the trace may also step on the **centre of a cell** and the **middles of its
sides**. Corner, centre, opposite corner is a diagonal cut. An X, a Y or a straight cut through the
middle work the same way, on any cell shape. The middle of a side is then a stop like a corner, so a
border can go from it to a corner and draw half the side, and half of a cut cell can be boxed in.
Text, Symbol and Fill land on the piece under the pointer as soon as a cell is cut, without Shift.

One spoke alone divides nothing and may stay as it is. A cut always goes through the centre. That
one rule covers split clues, quartered cells and walls through the middle of a corridor, and needs
nothing special per grid.

### Line

One drag is one line, however many corners it has. Width, dash, ink, and an end at each side: none,
bulb, ring, arrow or bar. A line that returns to its start closes. Erasing a stretch in the middle
leaves two lines, and the cut sides have no bulb or arrow.

A bulb or a ring covers one, two or three cells, for a number of several digits, and becomes a pill
over more than one. The arrow of such a line leaves the rim of the pill, and all of it is one line,
drawn in one drag. The owner asked for this in Prototype 25
([#322](https://github.com/viell-dev/slop-logic-grids/issues/322)). How much it covers is a setting
of the tool and of a line that is selected. A line that covers another number of cells replaces one
that it runs along, as another ink does.

**Runs through** picks the stops: the centres of cells, the corners, or the middles of sides. On
**Auto** the press decides: near a corner the line runs through corners, near a side through
middles, and otherwise through centres. Cells that touch at a corner are joined, so a line goes
slantwise. A drag that leaves a line of the same look goes on from its end, or else branches from
the stop it leaves. Only the first run has the line's two ends, and a branch ends plainly. A closed
line has no ends, so going on past where it closed starts a branch.

Alt counts from the moment it is pressed, as Shift does. Held from the press, a line is one straight
piece from press to release. Pressed during a drag, the line goes on in a straight piece from the
last stop the trace reached. Letting go of Alt keeps the piece, and the trace goes on from its end,
so one drag can mix traced and straight stretches and stays one line with one pair of ends. The
owner asked for this after using Alt
([#91](https://github.com/viell-dev/slop-logic-grids/issues/91)). An end that lands on a stop
belongs to the line, also on another grid, and follows when that grid is moved. Stops that the piece
runs exactly through belong to it as well, so it is the same line as one traced through them. They
are the stops of the sorts its ends land on, of printed cells, so a piece between two centres does
not take the corners between them. Until the button is let go, the piece follows the pointer, and
its first stretch decides as in a trace: it goes on from the end of a line of the same look, erases
along one, and replaces one of another look.

**Each drag is its own line** keeps every drag apart, as word searches need. It is part of the
line's look and not of the tool's mood, so a highlight stays apart whatever is drawn later. Whether
a drag draws exactly the same line as another, either way round, is known only when it ends, so the
same look erases both or another look replaces the old one then.

### Area

A set of cells drawn as one thing: a cage, a region, a tinted patch. Outline (inset dashes, inset
line, along the sides, or none), round corners, wash, ink. A round one over two cells is a pill.

Area takes whole cells, also on a cut cell, so Shift does not make it finer. A click on an area of
the same look takes the cell out of it, and anywhere else draws an area of one cell. A drag that
starts in an area of the same look decides with its first step: out of the area it grows it, and
inside it takes cells out. An erasing drag takes its cells from every area with the same kind of
outline, whatever their look, as an erasing Line does. A drag that comes back to the cell it was
pressed in is a click there.

The dashes and the line lie 0.1 of a cell inside the rim of the cells. Round corners turn in an arc
of the widest circle that fits in a cell, less that inset. The wash covers the cells and lies under
the fills, so a shaded cell shows in a tinted region.

With **Label** on, the caret waits in the corner of the area's first cell in reading order, wherever
the drag began. It shows an empty box there. As the eyes are where the drag ended, words beside the
pointer ask for the total until something is typed, and the status bar lists the keys for it
meanwhile. Type the total and go on: the next drag draws the next area, a click only ends the
typing. Tab takes the caret, with what was typed, to the next corner where the area's outer wall
turns outward, clockwise, and Shift+Tab takes it back. The label is an ordinary text that can be
moved on its own. It stands on the spot towards the upper left corner of the cell, in the area's ink
at 0.3 of a cell. Where another mark stands on that corner, it moves clear of it toward the middle
of the cell. Its halo parts the outline beneath, round corners included, and so do the marks on the
sides and corners of the area that interrupt the lines there. Several characters wait at the caret
as with Text's **One character per place** off, until Enter, Esc or the next press writes them.
**Label** is on at first, because cages with totals are the common case.

### Select

![The third mark down, selected and recoloured](./images/p22-select.png)

- A click takes the top mark, Alt-click the one below, and after the last one the top one again. The
  panel lists everything **Here**, top first: all marks on the cell, and those on its sides and
  corners that are under the pointer. A click in the list picks one, Shift-click adds one.
- The outline of what is selected goes around the shape of each mark, outside it, so that it hides
  nothing. Marks of one kind that touch have one outline together.
- A box takes the marks whose middle lies in it, and lines and areas only whole.
- The panel edits only the selection, and shows the settings of the first mark. What the author sets
  becomes the same for all of them, and everything else of each stays. One pull of a slider is one
  undo step. For several kinds together the panel has a button for each kind, which selects only
  that. **Select same look** takes every mark that looks the same.
- A change that would hide a clue without its number, because nothing but its paint shows, leaves
  that clue as it was. The status bar says how many.
- R turns each symbol by a step of its own place, and each paint of two colours.
- Drag to move by whole steps, Ctrl-drag to copy. Arrow keys nudge, Delete takes the marks away.
  What a moved mark lands on follows the same rule as drawing. With Alt lines, symbols and texts go
  off the grid. Paint, borders and areas have to stay on it, and a selection with one of them goes
  by steps.
- Ctrl+C, Ctrl+X and Ctrl+V copy, cut and paste, also from one window or design to another. A paste
  puts the first cell of the marks, counted from the top left, where the pointer is, or the cursor
  of the keyboard while that shows. With neither on the sheet they go beside where they came from.
  It works with every tool and takes up Select, so that the copies can be moved at once. Marks go to
  the grid they came from, or else to one of the same kind, the one at the pointer first. What has
  no place there, such as a clue for a side without clues, is left out, and the status bar says how
  many.
- **Duplicate** (Ctrl+D) puts a copy beside the marks: to the right, beneath, to the left or above,
  the nearest place that is free. The copy is selected, so pressing it again makes a row.
- An undo selects again what the step it takes back had changed.
- A double click goes into a mark. The words of a text are edited, as with Text. On an area it is
  the label in its corner, or a new one. On a border it selects all that runs on from it in the same
  look. Area has no double click of its own, as its first click already draws or erases.
- With the keyboard the arrows move a cursor from cell to cell, with Shift also to corners and
  sides. Enter takes the top mark there, and again the one below. From then on the arrows move what
  is selected. Esc selects nothing, and the arrows move the cursor again.
- **Bring forward** (Page Up) and **Send back** (Page Down) go past the next thing that covers some
  of the same sheet, also a printed line or in End a mark of Start, so that each press shows. With
  nothing left there the status bar says so. A thermometer that was brought over a route still lies
  under the digits, also under those that are written later.
- **Side by side / Over each other** for [marks that share a place](#what-is-the-same-sort), **Move
  to End**, **Move to Start**.
- [Copy a look](#copying-a-look) gives what is selected the look of another mark.

### Eraser

The right button of a drawing tool erases only what that tool draws. The Eraser takes marks of every
kind, also several on one place.

- A click takes the top mark, the whole of it. A faint outline shows it before, and the status bar
  names it. Clicking on takes the marks below one after the other.
- A drag rubs out what the pointer passes over: the sides of a border, the stretches of a line from
  stop to stop, the cells of an area, the piece of a cell that is painted, and whole texts and
  symbols. What is left of a line or an area stays.
- A drag along a border leaves alone the ones that only end there, so that a wall comes out without
  the walls that meet it.
- Backing up brings back what the last step took, as with every tool that draws. One drag is one
  undo step, and Esc drops it.
- The panel has a switch for each kind: texts, symbols, fills, borders, lines and areas. The Eraser
  passes over a kind that is switched off as if it were not there, so a click takes the top one of
  the other marks. A coloured clue is a text.
- With the keyboard the arrows move a cursor as for Select, and Enter takes the top mark there.

### Copying a look

Every tool that draws, and Select, has **Copy a look** in its panel. The next click on a mark then
takes its whole look and draws nothing. The [pipette](#colours) takes a single colour.

- Holding **I** does the same while no caret shows, for as many clicks as it is held.
- It takes the look of the mark on top, in End also of one of Start. Where marks of that kind are
  selected, they get the look, as one undo step. They stay where they are and keep the way they
  point, but two colours are split as they are on the mark. Selected marks of other kinds stay as
  they are.
- Otherwise the tool that draws such marks is taken up, with that look and turned as the mark is, so
  that the next mark is another one like it. So it is too for a click on one of the marks that are
  selected. What a mark does not tell stays as the tool has it, such as whether typing goes on in
  the next place. Where marks land also stays, as long as this one could have been put there with
  it.
- A faint outline shows the mark before the click, and words beside the pointer say which of the two
  it will be: “Give 2 lines this look” or “Draw like this line”.
- A text that is being edited gets the look of another text, and typing goes on afterwards, as it
  does with the pipette.
- Esc, the right button, the button in the panel or another tool puts it away. A click where there
  is no mark changes nothing, and it waits for the next one.
- With the keyboard the arrows move a cursor as for Select, and Enter takes the look of the top mark
  there.

### Ready-made tools

A ready-made tool is one of the rail tools with its settings filled in, plus a name. **It is data,
never code**, so it can never do something the rail cannot.

| Toolset         | Ready-made tools                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Basics          | Digit, letter, small number, fill, wall, thin line, dot, cage                                                                         |
| Number grids    | Given digit, answer digit, small number, wall, cage, thermometer, arrow, white dot, black dot, greater than, ringed number, dark cell |
| Picture clues   | Three colours as cell and as clue, ruled out, half cell, half clue, wall                                                              |
| Loops and walls | Wall, loop, cross, white pearl, black pearl, area number, dashed guide, shaded cell                                                   |
| Words           | Letter, block, cut block, clue text, bent arrow, highlight, long label                                                                |

Slice 5 brought **Number grids** and **Picture clues**, the two that its trial needed. The other
three came with the proof puzzles, as the trial showed that the toolsets get used. The designer
opens with **Number grids** listed.

In Number grids the digits land in cells, small and ringed numbers where the pointer is, and the
dots and the greater-than sign on sides. A thermometer is a sand line with a bulb, and an arrow a
grey line from a ring. **Letter** has **Continue** on, so a word is typed in one go. A loop is blue,
as answers are, and shows over black and white pearls when it is drawn in End. A highlight is
see-through and keeps every drag apart, so words that share letters stay several and show where they
cross. The bent arrow is the character ↳, which R turns. The other way round is ↴, typed in its
place.

Several toolsets can have a tool that draws the same. Where a mark goes by the name of such a tool,
as in **Here**, it is the name in the toolset that the column lists.

**Picture clues follows the colours of the design.** It starts with navy, red and teal. When a
design is opened, it lists the colours that its cells are painted with, in their order, filled up to
three with those. A clue that fills its slot counts as a painted cell. While the design is open, a
new colour takes the place of the first of navy, red and teal that nothing is painted with, and once
those are in use it joins at the end. It stays until the design is closed, so no colour that is in
use moves under the hand. Each colour has its cell and then its clue, a number on a slot filled with
the colour, numbered in that order, and their number keys follow it. Then come ruled out (a grey
cross), a half cell and a half clue in the first two colours, and a wall. This is a first attempt at
making colourful pictures comfortable.

At first a new colour always joined at the end, and only fills counted. The [split-colour
picture](#sixteen-proof-puzzles) showed what that costs: for two colours of one's own the half cell
and the half clue stayed navy and red, and a clue forgot its colour at its next number key.

Taking up a ready-made tool chooses its rail tool and sets every setting as the ready-made tool has
it. Once a setting changes, it is the rail tool with other settings and no longer shows as chosen.
The first ten tools of the list have the keys 1 to 9 and 0, also while the column is folded. While
the caret shows, a number is text and takes up a tool with Alt, and the keys in the column say so.
With large letters the column shows the pictures and keys without the names.

**A wrong number key loses nothing.** When another tool is taken up while the caret shows, what was
typed is written and the caret goes. The next text tool brings it back behind what was typed last,
as long as nothing was pressed on the sheet and nothing changed in between. Putting the pipette away
brings it back too, so a colour can be taken from the sheet in the middle of a stack.

Switching toolset changes the list and nothing else: no mark, no rail tool, no setting.

**My tools** is a toolset of one's own. **Save current as tool**, at the foot of the column, keeps
the tool in use with its settings there, under a name that is typed in place. It begins with the
look in words, such as “Dashed red line”. They work as other ready-made tools do, with number keys
in the order in which they were saved.

- While a saved tool is in use as it was saved, the column has **Rename** and **Remove** for it.
  With another setting changed it has **Update** instead, which saves the settings under the same
  name.
- A name that another tool already has turns **Save** and **Rename** into **Replace**.
- They are kept in this browser and not in the design. Another window has them at once. What cannot
  be read is left out, and the rest is there. Where the browser refuses to keep anything, they last
  until the page is closed, and the status bar says so.

## 7. The grid

![Adding a column; the clue block follows](./images/p22-grid.png)

- **New** asks for cells (Squares or Triangles, each with a picture), a size, one of the three
  [looks](#looks) that have a name, and optional clue blocks with a number of slots. **Dots** is
  chosen at first. The size can be typed or dragged over a picker, which shows the grid in the
  chosen look with the dashed rim of Grid round it. Triangles make a six-sided grid with a side
  length. The picker counts squares from its upper left corner and triangles from its middle, and a
  drag beyond it goes on at the same scale.
- **Resize from any side.** Each side has a grip. Pull out to add lines, push in to remove them.
  Nothing already drawn moves. A new line takes its cells within the lines of the other directions
  that reach the grid along a side, so on triangles the two sides beside it grow longer. Pushing in
  stops at the last line.
- **Cut cells** by dragging on them, restore them by dragging from outside. The first cell decides,
  as everywhere, and the right button only cuts. The frame follows every edge, so a hole gets its
  rim without drawing it. Marks in removed cells stay where they are. A grid keeps at least one
  cell.
- **Grid shows the shape.** While it is chosen, a dashed rim shows the printed cells over any look,
  so a hole shows on a grid of dots too, and a click shows what it would cut or bring back.
- **Space between lines.** As in a spreadsheet, the frame has a grip between every two lines, beyond
  the end where the lines begin. Drag it across them to open a gap there, or open one in the panel
  and type its size. Each gap has its own size, in any direction the grid has lines. A border at a
  gap is one border shown on both edges. A symbol sits in the middle of the gap, and the pointer
  anywhere inside the gap is on that side. A gap belongs to its lines: when they are taken away it
  waits, and when they come back it is there again, so nothing that is drawn moves.
- **Add grid** puts another one to the right of everything, level with the first. Its window is that
  of **New** with a size for the cells, where 1 is the usual size, and without the looks: it takes
  the look of the grid that was shaped before.
- **Each grid has a name tag** at its upper left corner while Grid is chosen. Dragging the tag moves
  the grid with everything on it, and a line that ends there follows. A free mark belongs to the
  sheet and stays. The move goes in half cells and half rows of the first other grid, from corner to
  corner, so that grids of one size can share their lines. With Alt it goes anywhere.
- **One grid is shaped at a time.** It has the filled tag, the grips and the panel. A click on
  another grid, on its clues or on its tag chooses that one and cuts nothing. The panel lists the
  grids, names them, sets the size of their cells, places them by two numbers without a pointer, and
  takes one away with everything that touches it. The last one stays.
- **A line joins two grids** with Alt, in one straight piece from a place on one to a place on the
  other. It can also be the last stretch of a trace, which by itself stays on the grid it started
  on.

### Clue blocks

Pull the **+ clues** tab on a side. An arrow along the lines shows which lines it will describe. A
press gives every line one slot, and each slot's length that it is pulled out adds one. A clue block
belongs to the lines that end there and follows them when the grid changes. Its slots are ordinary
places: every tool works in them.

- **Deeper or shallower.** A clue block has a grip on its outer edge. Pushing it in stops at the
  outermost slot in use, and takes away a block with nothing in it. The panel lists the blocks, sets
  their slots and their space to the grid, and can take one away with everything in it. A click of
  Grid on a block chooses it there. Grid prints no cell under clues, but in a notch a click brings
  back the cell that was cut out.
- **Lines that go take their clues along.** The clues hide, the status bar says how many, and they
  come back with the line. A border between two stacks stays with the line that is left.
- **Type in reading order, from where you click.** A click puts the caret on the slot it is on. With
  Continue, as in the clue tools of **Picture clues**, Space goes to the next slot: on the left and
  on top toward the grid, on the right and below away from it. So three clues are typed from three
  slots out, and none of them moves.
- **Clues make room.** Where no slot is left toward the grid, the clues that are there move out for
  the next one. A stack can therefore also be begun at the grid, without knowing how many clues it
  has. The block gets deeper when a stack needs it.
- **Enter goes to the next line** and begins as far out as this one began. A line that has clues
  begins with its first. Enter again leaves a line empty. The next line is the one with the next
  number: the row below, and the column or slanted strip to the right.
- **Gaps are allowed**, as a stack may have fewer clues than there are slots. **Close the gaps** in
  the panel moves the clues of every line of the block up against the grid, in one step.
- The switch **Clues make room** is on by default. Off, no clue ever moves by itself, and from the
  last slot Space goes to the next line.
- Slots can be longer than a cell, for words.
- Between two clues that fill their slots a narrow strip of paper is left, so two clues of one
  colour stay two clues, with and without lines between them.

At first a click landed on the slot against the clues, however far out it was, and every stack ended
against the grid. The owner wanted to begin three slots out for three clues and not to have the
place chosen for them ([#162](https://github.com/viell-dev/slop-logic-grids/issues/162)).

While clues make room, typing follows these rules:

- Space or Tab behind the last clue goes to the next slot, and opens one where none is left. An open
  slot is part of the preview. It closes again when nothing is typed in it, so an unused Space is no
  step to undo. Space in an empty slot passes it by, as long as the block has another that way,
  unless the clue needs no number.
- **A clue can go without its number** where its backing fills the place, as in the clue tools of
  **Picture clues**. Space or Tab in an empty slot leaves the colour there and goes on. Enter does
  not, so an empty line stays empty. A double click and Backspace take the number out of a clue that
  has one, and one more Backspace the clue. Picture puzzles use this for a colour that stands alone,
  and for tiles in two colours.
- With one character per place the caret waits behind the clue it wrote, and the next character gets
  a slot of its own.
- A click just beyond the block lands there too, and the block gets deeper once something is typed.
- What lies in a slot moves with it: symbols, cuts and the texts on its pieces, in Start and End.
  Where every slot of a block is painted, they stay painted.
- In End clues make no room. They would push the clues of Start, which End leaves as they are, so a
  slot is typed in like any cell.
- Backspace or Delete takes a clue away, and those beyond it close up, as far as the next empty
  slot. The caret waits in an open slot where the clue was, so the next thing typed takes its place.
  Backspace in an empty slot goes back to the clue before.
- A pasted list fills stacks: spaces or tabs separate the clues, and each line of the list goes to
  the next line of the grid. An empty line leaves one empty. One line of clues begins at the caret,
  as typing does. In a longer list each stack ends against the grid, as its length is known.
- A deeper block can get in the way of other stacks at an inner corner. Their clues hide as when it
  is pulled, and the status bar says how many. Where the line that is typed in would find no room
  itself, nothing is added and the status bar says so.

![Typing clues in the third direction of a triangle grid](./images/p22-triangles.png)

On triangles lines end in three directions, and a slot is a slanted box in the direction of its
line. A side already used by one direction is not offered to another: there is a tab only where more
than half of the lines would find room for their clues. At an inner corner, such as a notch, two
stacks can still meet. A stack that would lie on a cell or on another stack where it is drawn, gaps
included, is left out, and the block's tab says which line has none.

### Looks

![The same puzzle as Dots, Ruled and Paper](./images/p22-looks.png)

The barest grid is dots where things snap. Everything else is a part that can be switched on its
own:

| Part  | Choices for a grid                     | Choices for its clue blocks |
| ----- | -------------------------------------- | --------------------------- |
| Dots  | on, off                                |                             |
| Lines | none, dotted, solid; heavier every _n_ | none, dotted, solid         |
| Frame | none, thin, heavy, corners             | none, thin, heavy, corners  |
| Paper | none or a colour                       | none or a colour            |

The Grid panel sets them for the grid that Grid shapes, each change one step to undo. The choices
for clue blocks apply to every clue block of that grid:

- Their lines lie only between two slots, as those of a grid lie between two cells. The line between
  two stacks is heavier where that between their lines of the grid is.
- Their frame goes round each block.
- Paper alone stands under each clue as a tray. With lines or a frame it fills the block.

At first clue blocks had one choice for all of this: no boxes, trays or boxes. The owner asked for
lines and a frame of their own ([#162](https://github.com/viell-dev/slop-logic-grids/issues/162)).
The picture above still lists the trays as clue boxes.

Three settings of these parts have a name. They are starting points, not modes, and how often lines
are heavier stays when one is chosen:

- **Dots:** only the dots. Clues stand on the sheet.
- **Ruled:** solid lines, every few of them heavier if wanted, and a heavy frame. Clues stand on the
  sheet.
- **Paper:** dotted lines, a heavy frame, cream paper and clue trays.

A printed line can also be hidden or replaced one side at a time with Border. Outside the grid and
in empty clue slots the snapping places show faintly while editing and never in an export.

## 8. Start and End

![Drawing the solution](./images/p22-end.png)

- A mark belongs to Start or to End. Start shows Start. End shows both, with Start locked.
- The switch at the top goes from one to the other, and so does X, or Alt+X while typing. The sheet
  stays where it is and nothing is selected afterwards. New and opened designs show Start.
- **End only adds.** Its tools draw, erase and replace End's own marks and no others, and where a
  drag starts is judged by them. A cell cut in Start has its pieces in End too. Correct a clue in
  Start and it is corrected in End, because End holds no copy of it. A click of Select or the Eraser
  on a mark of Start says whose it is.
- **Saying what Start already says writes nothing,** so pasting a whole row over its givens does no
  harm, and the status bar says so. A text says its words, whatever its look, and where its backing
  fills the place also that paint. Every other mark says its whole look. A given that is put into
  Start later leaves End's mark where it is, so it can be tried and taken out again.
- Paint from End lies under the clues and lines from End over the symbols. A shaded cell never hides
  its number, and a loop is visible across the discs it passes.
- End cannot be mistaken for Start: teal frame with a hatched top edge, a tab that says which
  drawing is on top, the switch, and the word in the status bar.
- **What End adds** lists the additions by look, by where they lie and by count, for example "38
  navy cells", below the settings of every tool. It catches a stray mark at once, as a click on a
  line selects what it counts. It is also what Prototype 23 builds the answer from. A mark that says
  the same as a given put below it later adds nothing and is counted apart. If the two differ, the
  list says so. **Show only what End adds** hides Start for a moment.
- Drew on the wrong one? Select and **Move to End** or **Move to Start**. The marks take the place
  of the same sort of mark there, as if they were drawn there. That drawing shows from then on, with
  them still selected. It is one step, and undo and redo go to the drawing where the marks are.
- One undo history for both. Undoing a change in the other drawing switches to it and says so. The
  title, the grids and a colour that is changed everywhere belong to the whole design, and can be
  changed and undone in either.

## 9. Files, rules and export

- **Every change is kept in this browser** shortly after it happens, without the stroke in the
  making. Nobody has to think of it: the bar at the top says that the design is kept, or that the
  browser refuses to. Leaving asks only then, or in the middle of a stroke.
- The designer goes on with the design that was changed last, or after a reload with the one that
  the tab had open. It begins with a new one when there is none, or when another tab has that one
  open.
- **Open** lists those designs with a picture, the last one changed first, and opens files. A design
  can be deleted there, and brought back as long as the list shows. **New** never discards anything.
  A new design in which nothing was changed leaves nothing behind.
- The same design open in two tabs never overwrites itself: the tab that is behind goes on as a copy
  and says so. A file that is opened is kept as well, and where another version of it is in the
  list, that one stays there as a copy.
- **Save** writes one readable JSON file with the title, rules, own colours, grids, Start and End.
- A file from a later version, a damaged file or an unknown grid kind is refused with a reason and
  leaves the open design untouched. Opening a file never runs anything from it.
- **Files need not stay readable from one prototype to the next,** nor from one slice to the next.
  That is promised only once the project aims for its first release, 0.1.0. Until then, when a
  change makes the file better, change it and raise its version. A file from before is refused with
  the message that an earlier prototype made it, and the puzzle is drawn again. Keep reading old
  files only where that costs nothing. A design kept in the browser that no longer opens stays in
  the list with the same message until the author deletes it. Files from Prototypes 1 to 21 are not
  opened.

[The drawing model](./drawing-model.md) defines the file, with [an example](./example-design.json)
that holds every kind of mark.

### The rules

The rules are written in the panel, and [since Prototype 25](./prototype-25.md) in a view of their
own. They show formatted, and a click on them opens the text as it was typed. Buttons for bold,
italics and the two lists put the signs in, as do Ctrl+B and Ctrl+I. The same key ends bold or
italics again behind the words. Enter goes on with a list, and in an empty item it ends the list.
Esc or a click elsewhere shows the rules formatted again, and all that was written until then is one
step of Undo.

They use **a small part of CommonMark**: paragraphs, bold, italics, bulleted and numbered lists, and
the backslash that turns a sign back into a character. One line break stays a line break. Every
other sign stays as typed, so a rule may start with `>` or `#`, and headings, quotes, links,
pictures and HTML do nothing. Bold and italics still work beside them. Use a tested CommonMark
parser with the rest switched off, and build the text from what it returns, never from HTML. The
rows in Help show the signs that are typed, and beside them what the same code makes of those.

The program reads the formatting and nothing more. It never interprets a rule.

### Export

![The page as it will be exported, with the rules beside the puzzle](./images/p22-export.png)

**Export** (Ctrl+E) opens a preview in the place of the tools and the sheet. It shows the page
exactly as the picture will be, without anything that only helps editing, and the panel holds its
settings. **Save PNG** writes it, Esc or **Close** goes back to the tool that was active.

The bar at the top stays: the title can still be typed there, Start and End choose the drawing, and
zoom and Fit act on the page. A drag moves the page. Until somebody moves or zooms it, all of it
stays in sight. The toolset button and **Home** have nothing to act on and are left out.

| Setting                | Choices                                              |
| ---------------------- | ---------------------------------------------------- |
| Drawing                | Start, End                                           |
| Title                  | on, off                                              |
| By                     | the author's name, empty at first                    |
| Rules                  | none, right of the puzzle, below it                  |
| Title of the rules     | "Rules", can be changed or emptied                   |
| Text size of the rules | 0.8 to 2 times the usual size, 1 at first            |
| Background             | the sheet's colour, white, none                      |
| Size                   | once at first, twice or three times, with its pixels |

- **The name** follows the title as "by …", in smaller letters on the same base line. If both do not
  fit on one line, it gets a line of its own under the title. Without a title or a name it is left
  out.
- **Rules on the right** start level with the top of the drawing, and their title stands above them
  on the base line of the puzzle's title. Without a puzzle title it stands at the height where that
  would be.
- **Rules below** move there with their title. The left edges of both titles and of the rules line
  up.
- **Few rules can be larger.** Their column stays as wide, so they take up more of the room beside
  the puzzle or below it. Their title grows with them until it is as large as that of the puzzle.
- **On a white page** halos and open symbols are white as well. Without a background the preview
  shows small squares where the picture is see-through.
- **No side can have more than 16,384 pixels,** as browsers do not promise larger pictures. Sizes
  that would give more are not offered, and the panel says why.
- **The file** has the puzzle's title as its name, followed by "(End)" for the solution.

The page is cut to what is drawn. Its measures are in sheet units, so grids with other cell sizes do
not change it, and at size one a unit is 56 px whatever the zoom. Rules on the right form a column
up to seven units wide, rules below are as wide as the drawing and at least seven units, and their
letters are a quarter of a unit high at their usual size. The first time they stand on the right, or
nowhere when there are none. After that a design keeps its last settings in this browser, and a new
one starts with the name and the title of the rules that were used last. The name goes into the
picture and not into the file.

## 10. Grids of other shapes

Triangle picture puzzles are the first other kind the project wants after its first release, and
grids with more dimensions come after that. These two prototypes must not close that door. So:

- Prototype 22 runs on squares and triangles from its first slice, and authors can make both.
- Only one file per kind knows a cell's shape. Everything else asks the grid ([what each kind
  supplies](./drawing-model.md#5-what-each-kind-of-grid-supplies)).
- Every test of a drawing tool runs on every kind in one list. Adding a kind to the list tests it.

![The same strokes on four kinds of grid](./images/geometry.png)

A throwaway test ran one implementation of the drawing code on four kinds: squares, triangles, two
stacked layers, and the unfolded surface of a cube. Layers and folded surfaces stay outside both
prototypes. They are evidence that the split holds. Hexagons were then added in forty lines without
changing anything else.

## 11. Code

A new application in `apps/designer/`, Vue, TypeScript and Vite as before. Vue draws the shell. It
does not draw marks and does not watch the document.

| Part        | Owns                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------ |
| `geometry/` | `Lattice`, one file per kind, gaps, clue blocks, pieces, finding the place under the pointer. Pure functions |
| `document/` | The design in memory, every change to it, what replaces what, undo, reading and writing files                |
| `strokes/`  | The paint and trace machines. One draft per drag                                                             |
| `tools/`    | One file per rail tool: which machine, which places, what it writes. Ready-made tools as data                |
| `sheet/`    | Drawing marks as SVG, the view, preview, caret, handles                                                      |
| `help/`     | The rows as data, and drawing their frames with `strokes/` and `sheet/`                                      |
| `ui/`       | Top bar, rail, toolset list, panels, status bar                                                              |

The rules of section 5 live in `document/` and `strokes/`, once. A tool file that contains its own
idea of erasing or replacing is a defect.

Take from the [Prototype 21
tag](https://github.com/viell-dev/slop-logic-grids/tree/0.0.0-prototype.21/apps/designer):

- **As it is:** `jsonFields.ts`.
- **Adapted:** `contrast.ts` and `colour.ts`, which read six digits only, so mix a see-through
  colour with the paint below it first; zooming at the pointer from `canvasView.ts`; the composition
  guards, text measuring and pointer capture inside `DrawingCanvas.vue`; the event and file helpers
  in `designer-e2e/helpers.ts`.
- **As a specification only:** the stroke tests, the region outline tests, and `strokes.spec.ts`,
  `border-gestures.spec.ts` and `text-input.spec.ts`.

Everything else is written new.

## 12. Keyboard and accessibility

- Every tool and every command in the top bar has a key, shown where the command is. Shortcuts never
  fire while a text field or the caret has the keyboard. New, Open, Save, Export and Show everything
  (Alt+N, Ctrl+O, Ctrl+S, Ctrl+E and Ctrl+0) are exceptions, and the first four keep what was typed.
  So are Alt with a number (except while typing on a Mac) and Alt+X on the sheet, but never while an
  input method is composing. A switch or a slider that has the keyboard keeps Space and the arrows
  and leaves letters and Undo to the tools. The rules field has its own two keys for bold and
  italics.
- With the sheet focused, arrow keys move a visible cursor. Enter starts and ends a stroke, so Fill,
  Border, Line and Area can be drawn without a pointer. Two arrows held together go slantwise, to a
  place at most 37° off that way, and the opposite arrow always goes back. Border's cursor stands on
  corners, with Shift also on middles and centres, and its strokes cut where they go. Esc leaves the
  sheet, and Tab then goes through the controls. Esc goes back from there, and so does an arrow key
  while nothing has the keyboard, as after New.
- The status bar says in words where the cursor is and what is there, and announces it politely.
- Ink is checked against what is under it. **Auto** picks black or white part by part. Tools, Start
  and End, and selection differ by shape or text as well as colour. Interface text meets 4.5 : 1.
- Respect reduced motion and the browser's font size up to 200% without losing controls.

## 13. Building order

Each slice is one issue, ends in something that can be opened and tried, brings the help rows for
what it adds, and leaves `main` able to draw, save and reopen. **Trial** marks the builds the owner
is asked to use, in an issue that says what to look at. Go on with independent work while waiting.
Expect to iterate: a finding about feel outranks the next slice.

| #   | Slice                                   | What can be tried at the end                                                                                                                                             | Trial |
| --- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| 1   | **A clean start that can paint**        | Open a square or a triangle grid, pan, zoom, paint cells, back up, undo, save, reopen. Help shows the rows for Fill                                                      |       |
| 2   | **Borders and cuts**                    | Trace, erase and replace borders. Cut a cell in two and paint its pieces. Draw in an example with gaps and clue blocks                                                   | yes   |
| 3   | **Typing**                              | Type a Sudoku's givens, two totals in a cut cell, and clues in three directions, without opening a field                                                                 | yes   |
| 4   | **Symbols and lines**                   | Put a dot and a greater-than sign on the same side. Draw a thermometer, an arrow and a closed loop                                                                       |       |
| 5   | **Areas, colours and ready-made tools** | Draw labelled cages from a toolset, over everything from slice 4. Paint a small picture in own colours and two-colour tiles, and take a colour up again with the pipette | yes   |
| 6   | **Shape the grid**                      | Pull sides, cut holes, open gaps, switch looks                                                                                                                           |       |
| 7   | **Clue blocks and several grids**       | Pull out clue blocks, type stacks in reading order, add a second grid and join the two with a line                                                                       | yes   |
| 8   | **Select and revise**                   | Pick the third mark down, recolour all thermometers, change a colour everywhere, move and copy, erase by kind, save a tool of one's own                                  |       |
| 9   | **Start, End and keeping work**         | Draw a solution over the puzzle, correct a clue, see what End adds, close the browser and find it again                                                                  | yes   |
| 10  | **Rules and export**                    | Write rules with bold words and a list, and see the page with the rules beside or below the puzzle before exporting it                                                   |       |
| 11  | **Proof**                               | The remaining proof puzzles, the six exercises, speed, documentation, the owner's remaining findings                                                                     | yes   |

**Slice 1 in detail.** Two pull requests.

1. Remove `apps/web`, `packages`, `crates`, `e2e`, `examples`, the Rust toolchain, the reference
   scripts and fixtures, and the CI jobs that only serve them. Prototype 21's designer still runs
   after it. The job that stays also reads `packages/*/package.json`, so change that step too. The
   ruleset for `main` requires checks by name: record the required names first and change them
   together with the workflow.
2. Replace `apps/designer` with the new one, once it can paint on both grids, undo, save and reopen.
   Rewrite the scope in `AGENTS.md`, `README.md` and `CONTRIBUTING.md` with it. It also says there
   that files need not stay readable between prototypes yet.

Both earlier prototypes stay reachable by tag.

**Slices 2 and 3 decide the prototype.** Do not start on toolsets or panels before strokes and
typing feel right on squares _and_ triangles.

Draw each proof puzzle as soon as the tools for it exist, not at the end. Slice 11 is for what is
left.

## 14. Proof

### Tests

- Run every rule of section 5 against every drawing tool from one table of tools, with the listed
  exceptions as entries in that table. Include two of the same sort, two of different sorts and Ctrl
  for each.
- Run every geometry and stroke test on squares, triangles, a grid with gaps and a clue block from
  one list of kinds, plus two stacked layers as a kind that only tests use.
- Run every help row and compare its last frame with the expected marks.
- Drive gestures in the browser with real pointer and key events, including fast drags, a release
  outside the window, Esc during a drag, and an input method composing text.
- Save, reopen and compare every proof puzzle. Save twice and compare the files. Try damaged files.
- Measure speed on generated 50 × 50 and 100 × 100 grids. The limits in section 1 are for 50 × 50.
  At 100 × 100 no pointer move, zoom step or undo may take longer than 100 ms. Where a pull adds or
  takes away lines or clue slots, the grid itself is worked out again: that step may take 75 ms at
  50 × 50 and 200 ms at 100 × 100, at the median. A step of moving a whole grid may take 75 ms and
  100 ms.

### Six exercises against Prototype 21

Draw each from New with ideal aim and count. An action is a click, a drag or a key press. Count
pointing separately where a tool aims without a click, as both numbers belong in the result. Keep
the finished drawing and the script that draws it in the repository, so that the count can be
repeated. The estimate is from paper, the limit is a ceiling. The last column is what the browser
test counts. None of the six needs pointing without a click.

| Exercise                                                                                                                                                                            | Prototype 21 | Estimate | Limit | Counted |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -----------: | -------: | ----: | ------: |
| Layered 5 × 5: four cages with totals, four letters and four dots on sides, three ringed numbers, a grey cell with four chevrons, two thermometers, a bent line, clues on two sides | 178          | 81       | 100   | 67      |
| Split sums 5 × 5: fourteen dark cells, nine cuts, thirteen totals                                                                                                                   | 84           | 46       | 60    | 52      |
| Coloured picture 5 × 5: two clue blocks, two clue colours, sixteen numbers                                                                                                          | 100          | 53       | 65    | 47      |
| Perforated grid: nine holes, walls with a diamond on each, sixteen small clues                                                                                                      | 185          | 89       | 100   | 75      |
| 9 × 9 with 25 givens and boxes                                                                                                                                                      | 87           | 59       | 60    | 60      |
| Mixed 6 × 6: corner numbers, arrows, a path, inequality signs, a cage, a fill, then End and a correction                                                                            | 86           | 49       | 60    | 55      |

The 9 × 9 estimate was 29 and its limit 40 while typing went where the pointer was. Since the caret
moves only by a click or a key ([#117](https://github.com/viell-dev/slop-logic-grids/issues/117)),
each given takes a click and its digit, and one Esc ends the typing before the boxes are drawn.

### Sixteen proof puzzles

Original constructions, each chosen for something that breaks editors. Solve or derive the clues
properly so that Start and End agree. A check script belongs with each file.

| #   | Puzzle               | What it proves                                                                                                                      |
| --- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Binary strip         | Zero is a value. Small candidates beside an entry                                                                                   |
| 2   | Symbol Latin square  | Four unusual Unicode characters, pasted as a row and undone once                                                                    |
| 3   | Skyline              | Clues on all four sides with empty slots that stay put when the grid is resized                                                     |
| 4   | Gutter inequalities  | Two gaps of different size, signs in both directions, no digit lands in a gap                                                       |
| 5   | Two cage styles      | Solid and dashed cages that cross; move a label without moving its outline                                                          |
| 6   | Shaded Latin square  | Fill under text, replace and back up                                                                                                |
| 7   | Edge loop            | A closed border, crosses on sides, numbers in cells                                                                                 |
| 8   | Pearl loop           | A closed line through centres, visible over black and white discs                                                                   |
| 9   | Diagonal sums        | Cut dark cells with two totals, edited one at a time                                                                                |
| 10  | Rectangle division   | Six areas, two touching ones of equal size                                                                                          |
| 11  | Cut-out word search  | An irregular outline, three highlights that share letters and stay three, a separate word bank                                      |
| 12  | Split-colour picture | Two-colour tiles in both directions, own colours, clue chips in one and in two colours, a heavier line every five                   |
| 13  | Perforated window    | Offset holes, walls, diamonds on them, block shapes                                                                                 |
| 14  | Crowded Latin board  | One side with a thermometer, a cage, a wall, a greater-than sign and a dot. Ringed numbers on corners, totals on every side, a pill |
| 15  | Three-axis picture   | A triangle hexagon with clues in three directions and an empty line                                                                 |
| 16  | Two grids            | Two grids of different cell size with a line drawn between them                                                                     |

## 15. Risks and the cheapest way to find out

| Risk                                                                                           | Try first                                                                                | If it fails                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Typing where the pointer is feels uncanny                                                      | Slice 3: the owner types 25 givens and one clue block before any panel is built          | The caret moves only by click or key. Everything else stays. Taken after the slice 3 trial, [#117](https://github.com/viell-dev/slop-logic-grids/issues/117) |
| "Shift is finer" is too abstract                                                               | Slice 2: cut cells and fill pieces before any explanation exists                         | Show the extra stops already on hover while Shift is held                                                                                                    |
| "The same sort" surprises: something stays or goes when the author expected the other          | Slice 4: two dots, then a dot and a sign, on one side. Slice 5: two cages that cross     | The preview shows what would be replaced, struck through                                                                                                     |
| Clues that make room look untidy beside single ones                                            | Slice 4: ten sides with one clue and two with several                                    | The first clue stays in the middle and others go next to it                                                                                                  |
| Help rows explain the gestures but not when to use a tool                                      | Slice 5: someone new copies a small puzzle with Help alone                               | Add one row per toolset that shows a finished clue being made                                                                                                |
| A **Picture clues** list that follows the design's colours gets long or changes under the hand | Slice 5: the owner draws a picture with five own colours, two-colour tiles and its clues | One cell and one clue tool, and the colour line picks what they paint                                                                                        |
| The toolset becomes a second toolbar to manage                                                 | Slice 5: two fixed toolsets, no saving. Watch which list the owner reaches for           | Fold ready-made tools into the panel of each rail tool                                                                                                       |
| Triangles drift out of step while squares are polished                                         | The shared list of kinds in every test                                                   | Stop and repair before the next slice                                                                                                                        |

## 16. Left out, and when to reconsider

| Left out                                              | Reconsider when                                                                           |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Hexagons, layered or folded grids in the interface    | Someone designs a puzzle for one. Each kind is one more file in `geometry/`               |
| Inserting or removing a line in the middle of a grid  | Sides and Select are not enough. It needs a rule for every mark that crosses the new line |
| End removing or changing something from Start         | A real puzzle's solution takes something away                                             |
| Rectangle and flood fill                              | Painting large areas turns out slow in use                                                |
| Saving several marks as one stamp                     | Copy and block shapes are not enough                                                      |
| Lines of cells with their own width, merged cells     | A puzzle needs them and gaps or long slots will not do                                    |
| Curves, pictures, freehand                            | Authors ask; none of the proof puzzles needs them                                         |
| Turning or mirroring a selection or a grid            | After the player                                                                          |
| Files that every later version can read               | The project starts aiming for 0.1.0                                                       |
| Headings, links and pictures in the rules             | Authors miss them                                                                         |
| Palettes to keep or share, and colours from a picture | Authors of picture puzzles ask for them                                                   |
| Sharing toolsets, links, accounts, phones and touch   | When the project gets a service or a mobile goal                                          |
| Rules the program understands                         | After authors can draw and players can play                                               |

## 17. Decided with the owner

Answers from 17 December 2026, recorded in
[#106](https://github.com/viell-dev/slop-logic-grids/issues/106). A finding from a trial can still
change any of them. Numbers 20 and 21 are how this plan takes up what the owner added while reading.
Numbers 26 to 28 are the owner's answers to the slice 5 trial in
[#132](https://github.com/viell-dev/slop-logic-grids/issues/132), number 29 is a finding from slice
7 in [#94](https://github.com/viell-dev/slop-logic-grids/issues/94), numbers 30 to 32 are the
answers to its trial in [#162](https://github.com/viell-dev/slop-logic-grids/issues/162), and number
33 is from the last trial in [#189](https://github.com/viell-dev/slop-logic-grids/issues/189).
Number 11 was changed after someone new had drawn with Help alone in
[#142](https://github.com/viell-dev/slop-logic-grids/issues/142).

| #   | Decision                                                                                                                                                                                                                                                                                                                                                 | Where              |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 1   | Typing starts where the pointer is, without a click. The owner expects that it may feel odd and judges it in slice 3. If it does, a click places the caret. After slice 3 the owner chose the click, with a caret that stays on its place unless **Continue in the next place** is on ([#117](https://github.com/viell-dev/slop-logic-grids/issues/117)) | Section 6, Text    |
| 2   | Backing up puts back what was there before the drag, older borders and erased cells alike                                                                                                                                                                                                                                                                | Section 5, rule 4  |
| 3   | A border with another width or dash is replaced, like one with another colour                                                                                                                                                                                                                                                                            | Section 5, rule 2  |
| 4   | Colour never makes a different sort, shape and kind of outline do. White and black dots replace each other, a dot and a sign do not                                                                                                                                                                                                                      | Section 5, sorts   |
| 5   | End only adds to Start                                                                                                                                                                                                                                                                                                                                   | Section 8          |
| 6   | Toolsets and own tools are included, kept in the browser, without sharing                                                                                                                                                                                                                                                                                | Section 6          |
| 7   | New offers Triangles                                                                                                                                                                                                                                                                                                                                     | Section 7          |
| 8   | Prototype 20's application, engine and checks leave `main`, as does Prototype 21's code; tags keep both                                                                                                                                                                                                                                                  | Slice 1            |
| 9   | Files need not stay readable between prototypes until the project aims for 0.1.0                                                                                                                                                                                                                                                                         | Section 9          |
| 10  | Snapping dots can be part of the finished look, not only an editing help                                                                                                                                                                                                                                                                                 | Section 7, Looks   |
| 11  | Help opens to the right of the panel, so that it can be read while drawing and while changing a setting. At first it took the panel's place                                                                                                                                                                                                              | Section 4, Help    |
| 20  | Own colours are as close at hand as the standard ones, with a pipette on every colour line. How they work with toolsets is tried out                                                                                                                                                                                                                     | Section 6, Colours |
| 21  | Export opens a preview in which the rules can be added beside or below the puzzle under a title of their own, and the author's name after the puzzle's title. The rules may use a small part of CommonMark                                                                                                                                               | Section 9          |
| 26  | **Picture clues** keeps following the colours of the design: a picture has a set palette, rarely of more than eight colours                                                                                                                                                                                                                              | Section 6          |
| 27  | The rail has the raw tools and the toolset the common ones. The toolset folds away from a button in the top bar and keeps no bar of its own                                                                                                                                                                                                              | Section 4          |
| 28  | A rail tool keeps the settings a ready-made tool gave it until they are changed                                                                                                                                                                                                                                                                          | Section 6          |
| 29  | A picture's clue fills its slot with its colour, squares and slanted slots alike, instead of standing on a box. Its number can be left out                                                                                                                                                                                                               | Sections 6 and 7   |
| 30  | A stack of clues begins on the slot that is clicked and may have gaps. Clues move out by themselves only where no slot is left                                                                                                                                                                                                                           | Section 7          |
| 31  | Fill changes the colour of a clue that fills its slot, and a wrong number key in a stack of clues does not lose the place                                                                                                                                                                                                                                | Section 6          |
| 32  | Clue blocks have lines, a frame and paper of their own                                                                                                                                                                                                                                                                                                   | Section 7, Looks   |
| 33  | On the exported page the rules have a text size of their own, so that a few of them can be larger. A picture is saved at size one unless somebody chooses a larger one                                                                                                                                                                                   | Section 9          |

Numbers 12 to 19 and 22 to 25 are in [Prototype 23](./prototype-23.md#13-decided-with-the-owner).
