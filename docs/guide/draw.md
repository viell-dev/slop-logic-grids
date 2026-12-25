# Draw a puzzle

This guide is for authors. It begins with [a first puzzle](#a-first-puzzle), from an empty sheet to
a file that somebody else can solve. After that you can look up [how to do
something](#how-to-do-something) and how the browser [keeps your work](#keep-your-work). There are
guides of their own for [rules that the program checks](./rules.md) and for [what a solver can
do](./answers.md).

## A first puzzle

![The finished puzzle in the designer: a grid of four by four cells with three given digits and two thermometers. On the right stand its two rules, and below them the verdict: Exactly one answer.](../images/first-puzzle.png)

It has four rows and columns, three given digits and two thermometers. You draw the clues, and the
program finds the answer.

1. **Make the grid.** Choose **Designer** at the top left and press **New**. Drag over the picture
   until it is four cells wide and high, and press **Create**.
2. **Type the given digits.** Beside the tools is the toolset **Number grids**. Press 1 for its
   first tool, **Given digit**. Click the first cell of the second row and type `3`. In the same
   way, put a `2` in the third cell of the third row and a `1` in the first cell of the last row.
   Esc ends the typing.
3. **Draw the thermometers.** Press 6 for **Thermometer**. The bulb goes where you begin. Drag from
   the first cell of the top row to the third one, and then from the last cell of the bottom row up
   to the last cell of the second row.
4. **Say what the signs mean.** Press **Rules** at the top. On the right, the program asks what
   **the player enters**. Choose **numbers**. It takes the digits from 1 to 4, as the grid is four
   cells wide.
5. **Add the two rules.** Under **Everywhere**, press **Add a rule** and choose "No digit repeats in
   a row or column." Then click **Thermometer** under **What you drew** and choose "The digits along
   a thermometer rise."
6. **Press Prove.** It says "Exactly one answer". You haven't drawn that answer yet, so press **Copy
   the answer to End**. Play needs it there to check what a solver enters.
7. **Tell the solver the rules.** Press **Write the rules…** on the left and write them in your own
   words. The program doesn't read these, and the solver sees nothing else. Esc ends the typing.
8. **Try it.** Press **Play** and solve it yourself. **Check** compares your answer with End. Press
   **Start** to get back to your drawing.
9. **Give it away.** Click **Untitled puzzle** at the top and type a name. **Save** writes a file.
   Whoever gets it opens it [in Player](./play.md). They need [Logic Grids on their own
   computer](../../README.md#run-it), and the file contains the answer.

Now change something, for example another digit, and press **Prove** again. If there is more than
one answer, **All answers** shows [where another clue would
help](./rules.md#see-what-is-still-open).

You can do without steps 4 to 6. Then draw the answer yourself: press **End** and type it in with
**Answer digit**. Nobody has checked then whether there is a second one.

## How to do something

**New** (Alt+N) asks for squares or triangles, for a size, typed or dragged over its picture, and
for dots, ruled lines or paper. The grid is a patch on an endless sheet, and you can paint on it,
next to it and around it. It can begin with slots for clues on its sides.

On a Mac, use Option (⌥) for Alt. While typing text, Option with a number key can enter a character
such as a bracket. Click a ready-made tool to change tools while typing.

### Tools

| To do this              | Do this                                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| Pick a ready-made tool  | Choose a toolset beside the tools, then click one of its tools or press its number, with Alt while typing      |
| Keep a tool of your own | Set a tool up, click **Save current as tool** under the toolset and name it. It is then in **My tools**        |
| Look up a tool          | Press F1 or the **?** by the tool's name, again to close it. A narrow window shows it in place of the settings |
| Draw without a mouse    | Move with the arrow keys. Enter starts and ends a stroke. Esc leaves the sheet for Tab, and goes back to it    |

### Paint

| To do this              | Do this                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| Paint cells             | Choose **Fill** (F) and drag over them, or click one                                                         |
| Paint part of a cell    | Hold Shift with **Fill**. A cell that is not cut gives the part at its nearest side                          |
| Paint a pattern         | Choose **Pattern** under **Paint**: hatch, cross-hatch or dots. The lines run on from one cell to the next   |
| Paint two colours       | Choose **Split** and both colours. R turns the split, Shift+R back. Triangles split from a corner to a side  |
| Mix an own colour       | Click **Own colour** under a colour line. Mix it, set its opacity, or type or paste its code                 |
| Take a colour up again  | Click **Pipette**, then the sheet: a cell, half a tile, a line or a number. Esc puts it away                 |
| Put a clue on a colour  | Give a text a disc, box or place **Backing** with any paint of **Fill**. R turns a split, Alt+R while typing |
| Recolour a whole puzzle | Open **Own colour** for a colour it has and switch on **Change it everywhere**. Clues and paper change too   |
| Paint a picture's clues | In **Picture clues** each colour of the cells has a cell and a clue tool, in the order the colours came      |
| Recolour a clue         | Drag **Fill** over clues. The same colour or the right button takes it off and leaves the number             |

### Digits, letters and texts

| To do this               | Do this                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Type digits and letters  | Press 1 for **Given digit** in **Number grids**, click a place and type. The place keeps one character                                      |
| Type a run of digits     | Switch on **Continue in the next place**. The caret moves on, Space skips a place, Enter starts the next line                               |
| Turn the way typing goes | With **Continue**, drag out of the place that way, slantwise too. Arrow keys move and turn the caret                                        |
| Type longer text         | Choose **Text** (T). Enter or a click elsewhere writes it, Shift+Enter breaks the line                                                      |
| Write long labels        | Set **Long texts** to **Run on**. The text then begins at the edge of its cell and goes on over the next ones                               |
| Type on a side or corner | Click near it, or Shift and an arrow. Shift-click writes in a corner of the cell, Alt-click anywhere                                        |
| Edit a text              | Double-click it, with **Text** or **Select**. The panel changes its look meanwhile. Ctrl+A takes the whole text, and Enter or Tab writes it |
| Paste rows of givens     | Click with **Text** and paste. Each line fills a line of cells, and tabs separate places                                                    |
| Type stacks of clues     | With a clue tool of **Picture clues**, click where a stack starts. Space is the next clue, Enter the next line                              |
| Leave out clue numbers   | With a clue tool, press Space in an empty slot. Later, double-click the clue and delete its number                                          |

### Symbols

| To do this              | Do this                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| Place symbols           | Choose **Symbol** (S) and click a place, or drag to stamp each place. The same symbol again erases it    |
| Pick a symbol           | Search the shapes, type any character, or click a block shape together on the 5 × 5 pad                  |
| Aim arrows or chevrons  | They follow the pointer. R turns the next symbol one step, Shift+R turns it back                         |
| Share a side            | Symbols of other shapes, texts, a border and lines share a side. Ctrl keeps a second symbol of one shape |
| Bend a line into a sign | Choose **On a line: Join** for a chevron across a side. The line beneath bends into it                   |

### Lines and borders

| To do this             | Do this                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| Draw a line            | Choose **Line** (L) and drag through cells, slantwise too. Start near a corner or a side to run along those   |
| Grow or close a line   | Drag on from its end, or from its middle for a branch. Coming back to the start closes it                     |
| Give a line its ends   | Pick a bulb, ring, arrow or bar for each end. A thermometer and a route can run through the same cells        |
| Ring several digits    | Set **Cells under the ring** to 2 or 3. It becomes a pill, and an arrow then starts at the edge of the pill   |
| Keep every drag apart  | Switch on **Each drag is its own line**, as for the words of a word search                                    |
| Draw a straight line   | Hold Alt as you drag, from the start or part way. An end near a centre, corner or middle joins it, or is free |
| Join two grids         | Hold Alt and drag a **Line** from one to the other. Its ends follow when a grid is moved                      |
| Trace borders          | Choose **Border** (B) and drag along the sides, from corner to corner                                         |
| Cut a cell into pieces | Hold Shift and trace through the centre, or stop at the middle of a side. **Fill** paints each piece          |

### Cages and regions

| To do this              | Do this                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| Draw a cage or a region | Choose **Area** (A) and drag over cells. Pick dashes or a line inside them, the sides, or none, and a wash   |
| Label a cage            | With **Label** on, type the total after the drag. The next drag writes it, a click only ends the typing      |
| Grow or shrink an area  | Drag out of an area of the same look to grow it. A first step that stays inside takes cells away             |
| Overlap areas           | Another look takes the cells it covers from areas with the same kind of outline. A cage and a region overlap |

### Select and change

| To do this              | Do this                                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- |
| Take a mark again       | Choose **Select** (V) and click it. Alt-click takes the one below, and **Here** lists all marks of the cell |
| Take several marks      | Drag a box around them, or Shift-click each. Double-click takes a border with all that it runs on with      |
| Take all visible marks  | Press Ctrl+A with **Select**. Clues hidden by a change of grid stay where they are                          |
| Take all of one look    | Take one of them and click **Select same look**                                                             |
| Draw more like a mark   | With nothing selected, hold I and click it, or use **Copy a look**. Its tool comes up with that look        |
| Restyle marks           | Set their look in the panel under **Selected**. R turns symbols and splits, Delete takes the marks away     |
| Give marks another look | Select them, hold I and click a mark of that kind that looks as they should                                 |
| Move marks              | Drag what is selected, or press an arrow key. With Alt, texts, symbols and lines leave the grid             |
| Copy marks              | Drag them with Ctrl, or press Ctrl+D for a copy beside them. Again and again it makes a row                 |
| Copy to another place   | Press Ctrl+C or Ctrl+X, point at a cell and press Ctrl+V, also in another design with cells of that shape   |
| Put a mark over another | Select it and click **Bring forward** or **Send back**, or press Page Up or Page Down                       |
| Put marks side by side  | Select one that shares its cell and choose **Side by side**. On a side or corner they stand so already      |

### Erase and take back

| To do this               | Do this                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Take back the last cells | Back up before you let go of the button. What was there before comes back                                  |
| Erase                    | Drag with the right button, or start where the chosen look already is                                      |
| Erase marks of any kind  | Choose **Eraser** (E). A click takes the top mark, a drag all that it passes. Switch off the kinds to keep |
| Drop a stroke            | Press Esc before you let go                                                                                |
| Undo and redo            | Ctrl+Z and Ctrl+Y. A drag is one step                                                                      |

### The sheet and its grids

| To do this              | Do this                                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| Move the sheet          | Hold Space or the middle button and drag, choose **Hand** (H), or turn the wheel                               |
| Zoom                    | Ctrl and the wheel, or + and −. **Fit** (Ctrl+0) shows everything, **Home** the main grid                      |
| Cut cells out of a grid | Choose **Grid** (G) and click or drag over cells. A drag that starts on a cut cell brings cells back           |
| Add or take away lines  | With **Grid**, pull a grip outside a side out or push it in. Nothing that is drawn moves or goes               |
| Change how a grid looks | With **Grid**, pick **Dots**, **Ruled** or **Paper**, then switch the dots, lines, frame or paper on their own |
| Space lines apart       | With **Grid**, drag a grip between two lines across them, or open a gap in the panel and type its size         |
| Put clues beside a grid | With **Grid**, pull a **+ clues** tab out, one slot for each cell of the way. **New** can begin with clues     |
| Change clue slots       | With **Grid**, pull the grip on their outer edge or push it in, or set them in the panel                       |
| Rule or frame clues     | With **Grid**, set their lines, frame and paper in the panel. They count for every clue block of the grid      |
| Add another grid        | With **Grid**, click **Add grid**: other cells, another size. Drag its name to move it, with Alt anywhere      |
| Shape another grid      | With **Grid**, click it, its name or its entry in the panel, where it can be named, sized, placed and removed  |

### The solution

| To do this             | Do this                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| Draw the solution      | Press X, or Alt+X while typing, or click **End**. Start shows beneath it and stays as it is. X goes back |
| Correct a clue later   | Go back to **Start** and correct it there. End shows it corrected, as it holds no copy of it             |
| Check the solution     | In End, the panel counts what End adds by look. A click on a line of that list selects those marks       |
| Drew on the wrong one? | Select it and click **Move to End** or **Move to Start** in the panel                                    |
| See only the solution  | In End, click **Show only what End adds** on the tab above the sheet, and again to see Start             |

### Rules and pictures

| To do this              | Do this                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| Write the rules         | Click **Rules** (U), then **Write the rules…** on the left. Esc or a click elsewhere ends it             |
| Format the rules        | Ctrl+B for bold, Ctrl+I for italics, or the buttons, also for lists. Help for **Rules** shows the signs  |
| Share it as a picture   | Click **Export** (Ctrl+E), choose what the page shows, then **Save PNG**. Esc goes back to drawing       |
| Make a few rules larger | Move **Text size of the rules** in **Export**. They fill more of the room beside the puzzle              |
| Share the solution too  | In **Export**, choose **End** and save a second picture                                                  |
| Put your name on it     | Type it under **By** in **Export**. It follows the title on the picture, and is not in the design's file |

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

[`apps/designer/examples/`](../../apps/designer/examples/) holds designs to open and draw in, such
as grids with gaps and with clue blocks, and the same grids with texts on every sort of place.

**Files need not stay readable while there are prototypes.** So far, the designer reads every file
since Prototype 22 ([more about versions](../../CONTRIBUTING.md#files)). A file with marks that this
version cannot draw yet opens all the same. The designer says how many there are and saves them
unchanged, except that symbols in a cut cell move with its cuts as texts do.
