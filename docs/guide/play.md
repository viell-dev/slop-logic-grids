# Solve a puzzle

This guide is for solvers. It opens and solves [a first puzzle](#a-first-puzzle) step by step. Then
it goes through [every tool](#the-tools).

## A first puzzle

![A puzzle in Player, half solved. The rules stand on the left with Check below them, the sheet in the middle, and the keypad on the right.](../images/first-solve.png)

1. **Open it.** Start [Logic Grids](../../README.md#run-it) and choose **Player** at the top left.
   Press **Choose a file** and take the file that you were sent. You can use
   [two-thermometers.json](./two-thermometers.json) for this guide.
2. **Read the rules** on the left. Here, every row and column holds the digits from 1 to 4, and
   digits rise from the bulb of a thermometer.
3. **Enter a digit.** Click the bulb in the top left corner. Three digits have to rise from there,
   so it is a 1 or a 2, and the column has a 1 already. Press `2`. The rest of that thermometer is 3
   and 4. The arrow keys take you there.
4. **Take a note.** Suppose that you aren't sure about a cell. Press Space and then every digit that
   it could be. They stand in its corner. Space twice more leads back to answers. A note hides under
   an answer, and Check ignores it.
5. **Take something back.** The same digit again clears it. Ctrl+Z undoes a step.
6. **Press Check** whenever you like. It compares what you entered with the author's answer. "It may
   be unfinished" means that something is still missing or wrong. When everything is right, it says
   "Solved!".

You can close the page at any time. The puzzle is in the list of Player when you come back, with all
that you entered.

## More puzzles

Try a file from [`apps/designer/examples/`](../../apps/designer/examples/) in **Player**. Looking
inside the file will give away the answer. **Show me** shows how to use the selected tool.

| To try                       | Choose a file                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| A short puzzle               | `binary-strip.json`, `four-elements.json` or `one-star-per-region.json`                       |
| Writing and shading together | `fireflies.json` or `shaded-latin-board.json`                                                 |
| Notes in a Sudoku            | `nine-boxes-play.json`                                                                        |
| A picture in several colours | `split-colour-picture.json` or the larger `up-and-away.json`                                  |
| A picture on triangles       | `three-axis-with-zero.json`                                                                   |
| A loop or a word search      | `edge-loop.json`, `seven-by-seven-loop.json`, `pearl-loop.json` or `cut-out-word-search.json` |
| Dividing a grid into areas   | `rectangle-division.json`                                                                     |

## Open, check and start again

- In **Player**, use **Choose a file** or pick a puzzle you have played in this browser. **Open**
  (Ctrl+O) at the top left takes you back to the list. Esc returns to the puzzle. If the author
  still needs to set up the answer, **Check** says “There is nothing to check.”
- On the left, **Check** (Ctrl+Enter) and its result sit below the rules. Check compares with the
  saved answer. It knows nothing of the rules. **Tell me when it is solved** announces a match on
  its own and starts off. **Start again** clears answers and notes in one step that you can undo.
- After **Solved!**, press **Show the picture alone** to see your drawing without clue blocks,
  printed lines, dots, crosses or guides. **Show the whole puzzle** or Esc brings back the view you
  had. You can keep drawing or typing. An edit takes you back to the puzzle too.

## The tools

The author decides which tools there are. **Show me** has pictures for the one that you have chosen.

### Every tool

- When there are several choices, click one, press its key (1 to 9, then a to z), or click a clue
  where the pointer becomes a pipette. A tile in two colours is picked up as a whole, the same way
  round. Alt with a number switches tools.
- With Shade, Place, Trace and Connect, the right button marks ✕ for “not here”. Click a side or
  drag to mark sides with Trace or pairs of cells with Connect. Start on a ✕ to clear crosses. An
  answer and a ✕ replace each other. **Empty** (0) clears both for the selected tool. Crosses never
  count when checking. A printed mark that the tool could draw is a given and stays put.
- Right-click a printed clue to cross it out or bring it back. The answer tool takes priority where
  it can make a mark. In a clue block, crossing out every clue in a row or column adds a green tick
  beside that stack. Only your crossings set the tick. **Hide notes** hides everything you noted
  except ✕. Check ignores all notes.

### Write

- By default **Write** takes its characters from End. Digits and letters come with the rest of their
  set to keep missing ones a secret. A character in Start that Write could enter is a given and
  stays put. Symbols such as ★ have a number key beside them when a digit is free.
- A new puzzle starts with nothing selected. Click a cell or press Tab for the first empty one.
- Click or drag to select. Click a selected cell or blank paper to clear the selection. Shift-click
  or Shift-drag to add cells. Start on a selected cell to remove cells instead. With Shift, going
  back over a cell leaves the change in place.
- In **Answer**, the same character again clears it. Where longer answers are allowed, keep typing
  to add characters instead. Backspace takes the last one.
- Arrows move, Shift and arrows extend the selection, Tab goes to the next empty cell. Esc leaves
  the sheet for the controls. In shorter windows **How to answer** shows the instructions for the
  selected tool to leave room for the keypad. **Show me** and **Help** (F1) open the same pictures
  for that tool.
- Use the number row even on keyboards where digits normally need Shift. For example, on a French
  keyboard the 5 key enters 5 and Shift with it writes a corner note. If the keypad offers the
  character on the bare key, that character comes first. If only one case of a letter is offered,
  either case types it.

Notes and colours:

- One cell starts in **Answer**. Set **Several cells** to **Corner** (the default), **Centre** or
  **Answer**. You can also change that choice while several cells are selected. Choose a note mode
  on one cell to use it for any selection until you switch back to **Answer**.
- Space cycles **Answer**, **Corner** and **Centre**. Shift+Space goes back. Hold Shift while typing
  a character or clicking its button for one corner note. From **Answer**, press Shift+Space to
  switch to **Centre**. You can also hold Ctrl while clicking a keypad button for one centre note.
- **Colour** tints the selected cells. A note goes in every selected cell. Repeat to clear it.
  Written notes hide under an answer and return when you clear it. **Delete** and the right button
  erase in the current mode.

### Shade and Place

**Shade** colours cells. **Place** puts symbols on the grid. Click or drag to draw. Start on the
same colour or symbol to erase it. With **Shade**, you can double back to reach another row and keep
every cell you painted or erased. With **Place**, drag back to take back part of a stroke. Undo
takes back the whole stroke. When several kinds of places are available, use **Aim at** to pick one.
**Auto** takes the piece under the pointer in a cut cell. Choose **Cells** for the whole cell.

### Trace and Connect

- **Trace** follows the sides from corner to corner. Hold Shift to draw half a side or, where the
  puzzle allows it, cut through a cell. **Connect** joins the cells you drag through. A click alone
  draws nothing. Drag back to take back a turn. In a new stroke, start along a matching line to
  erase it.
- If the author chose **Each drag is its own line**, draw each word in one drag. Words can share
  letters. Draw the same word again in either direction to erase it.

### Divide

- **Divide** lets you draw borders and paint areas in the same puzzle. Start on a side or corner for
  a border, inside a cell for paint. The pointer changes shape. Press **Border** or **Paint** to use
  just one, and press it again to use both. Shift works as it does for Trace.
- **Auto** gives each new area a colour. You can also keep one colour. Drag out of a painted area to
  grow it, taking over the cells you cross. The right button clears paint inside a cell or marks ✕
  on a side. **Empty** (0) clears paint, drawn borders and crosses.
- Two areas make a border where they touch, even in one colour. Paint beside an empty cell leaves
  that edge undecided. Draw the border yourself or paint the other side. Check compares the borders
  and cuts. You can leave entire areas empty if you draw their borders.

## Helpers

The helpers start off. This browser remembers your switches across puzzles. An amber wash shows the
lines shared by all selected cells. Blue edges follow the pointer. Both can include the region
around the cells. With **Highlight matching digits**, click a given or an answer to see a pink rim
inside every cell with that digit, including visible notes. This works for text too.

**Show mistakes at once** outlines extra marks in red when you finish a stroke or type a character.
For longer text it waits until you leave the cell. It never shows what's missing. In Divide, a
painted area that crosses a border in the saved answer gets one outline around the whole area. You
can split it by drawing a border. Switch this helper on under **Helpers** or after a mismatch under
**Check**. Only Check and **Tell me when it is solved** announce a match.

## Where your answers are kept

The browser keeps answers, notes, selection, view and undo history separate from the design file.
**Player** and **Play** in Designer keep separate games, even for the same file. Trying a design
leaves the list in Player alone. Reload to continue. A change to the grids, Start or available moves
starts a fresh game. Correcting a rule or fixing End keeps your game if the tools, choices and
locked places stay the same. If the browser runs out of space, Play warns you.

Play a puzzle in one **Player** tab at a time. If another tab already has it open, close that tab or
open a different puzzle there, then choose the puzzle here. Each tab can play a different puzzle.
Switching to Designer leaves your game open.
