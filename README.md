# Logic Grids

Logic Grids is a browser editor for designing and playing grid-based logic puzzles. Combine rules,
draw a board, place clues, and check whether your puzzle has exactly one solution. Send a puzzle
file to a friend to play without an account.

**Unreleased prototype.** The puzzle format and controls can change. Follow the [project
milestones](https://github.com/viell-dev/slop-logic-grids/milestones) for progress.

## Run locally

Install Node.js at the version in [.nvmrc](./.nvmrc) and Rust through rustup. In a checkout of this
repository, run the following commands and open the local address printed by Vite.

```sh
npm ci --ignore-scripts
npm run dev
```

For static hosting, run `npm run build` and serve the contents of `apps/web/dist/` over HTTP. Keep
the asset paths intact and serve WebAssembly files as `application/wasm`. The browser runs the
solver locally in a worker. No API server or database is required.

## Start a puzzle

Choose **New**, pick a blank board or a worked example, and choose **Start designing**. The dialog
names the draft it will replace. Use **Undo** in **Design** to bring it back before you reload.
**Other draft** switches between the two drafts the browser keeps for you.

A template gives you a board and some initial rules. In **Design**, use **Show first** to move
**Board**, **Digits** or **Runs** to the top of the settings. You can change that order while
working on a puzzle. Your clues, current cell, play marks and analysis stay in place. The tool order
is a local preference and stays out of the puzzle file.

On a large display the board can grow to fit a dense puzzle and its clue margins. Small grids stay
compact. Dismiss the message after opening a file to give a tall board more room.

## Review rule changes

You can ask someone with a local copy of Logic Grids, including a coding agent, to prepare a set of
rule changes for a digit grid. Save the puzzle first. Give them that file and describe the rule. For
example, “Take the top left cell in each box. All those digits must differ. Do the same for every
other position in the box.”

1. Keep the saved puzzle open. In **Design**, choose **Review rule changes** and select the proposal
   file. If you have edited the design since saving it, ask for a new proposal using the latest
   file.
2. Compare **Current** and **Proposed**. On a phone, switch between the two views. Pick a new group
   to see its cells. Check any notes from the person or tool that prepared the proposal. **Analyze
   proposal** checks how many solutions the new rules allow without revealing an answer.
3. **Cancel** leaves the puzzle alone. **Apply changes** makes one edit you can undo. Use the
   ordinary group and run editors to make corrections, then **Save file** to share the puzzle.

The proposal includes the original puzzle and any written hints. Share it as carefully as the puzzle
itself. Your play marks stay in the browser. The saved puzzle contains only the design, and the
player needs no authoring tools.

To try this yourself, open [Same seat](./examples/rule-proposals/offsets.logic-grid.json) with
**Open file**. From the repository root, run these commands and choose the resulting `changes.json`
in **Review rule changes**. Use a fresh output name if you already have that file.

```sh
cd examples/rule-proposals
node ../../scripts/rules.mjs propose offsets.logic-grid.json offsets.plan.json > changes.json
```

The original has five solutions. Adding the four groups leaves one. See the [local tool
guide](./packages/puzzle/README.md#rule-proposals) for the available changes and a shading example.

## Write and read hints

In **Design**, choose **Write author hints**. Add one suggestion per page, starting with a small
nudge. Move pages up or down and use **Preview** to try the sequence. Saving the whole list takes
one undo step. Each puzzle can have up to 16 pages of 500 characters each.

In **Play**, try **Reveal hint 1 of 3** on **Even picture**. The first page suggests where to look.
You can stop there, reveal another page or use **Earlier** and **Later** to reread only the pages
you've opened. Reading a hint leaves your moves and the result of **Check answer** alone. The pages
start hidden again when you leave Play, switch drafts, reload or open a file.

The author writes these hints in advance, so they may suggest a move you've already made. If you
edit the puzzle later, check that your advice still applies. Anyone with the file can read all the
pages as plain text. To share with older players that reject the `authorHints` field, remove all
pages and save a copy.

## Combine digit and picture clues

Try **New** → [**Even picture**](./examples/even-picture.logic-grid.json) → **Start designing**,
then choose **Play**. Enter digits as in a small Sudoku. Each 2 or 4 shades its cell. Numbers beside
a row describe consecutive shaded cells from left to right. Read columns from top to bottom. Row 3
needs two separate shaded cells (`1 1`), while row 4 needs two together (`2`).

Build the same puzzle in **Design** in three steps.

1. Start with **Mini Sudoku**. Give A1 a 1, C1 a 4 and C2 a 1. You can also paste `1.4...1.........`
   into **Grid as text** and choose **Use this grid**.
2. Choose **Runs** under **Show first**, then **Add run clues**. Enter `1 1` for row 3, `2` for row
   4 and `2` for column D. Leave the other lines blank. A blank gives no clue. A `0` requires the
   whole line to stay clear.
3. Choose **Even digits**. The preview shades C1 because it already holds a 4. **Save**, then
   **Analyze puzzle**. There is one solution. Remove any one of the three clues and analyze again to
   see two answers. Try `3` in column D instead. Every column contains 2 and 4 exactly once, so it
   cannot have three shaded cells.

With **Shade by digit**, you can choose any nonempty set of digits. In **Play**, look for the
striped keys on the number pad. Entering one of those digits shades its cell. In [Prime
time](./examples/prime-time.logic-grid.json), the striped keys are the primes 2, 3, 5 and 7. The
starting digits allow 284 Sudoku solutions. Just one also fits the picture clues.

Choose **Shading is its own answer** to let players shade independently of the digits. In **Play**,
press S or choose the shade tool, then click a cell or press Space to cycle through shaded, clear
and undecided. Mark every cell, including the givens. Changing a shade leaves digits and notes
alone. Either kind of shading turns off the automatic **Hint** button because the current deductions
use only digit rules. Written hints still work.

You can also start with **Picture puzzle** on a 4 × 4 or 9 × 9 board. Choose **Add digits** when you
start, or draw the picture first and choose **Digits** and **Add digits to a copy**. The copy starts
with independent shading and 2 × 2 or 3 × 3 boxes. The original draft keeps its marks. Copying works
on a full board with a **Colors** answer and no other rules or clues besides two-color runs. You can
add custom digit groups. Region borders, cutouts and multicolor tiles cannot yet share a board with
digits.

## Play Sudoku

Choose **New** → [**Morning squares**](./examples/morning-squares.logic-grid.json) → **Start
designing**, then **Play**. Each row, column and 3 × 3 box needs every digit from 1 to 9 once.
Select a cell, then type a digit or tap the number pad. The starting digits, called givens, are
locked.

- Use the arrow keys to move. Delete, Backspace or 0 clears an editable cell.
- A number on the pad turns gray once it appears nine times on the board, or four times on a 4 × 4
  board. Givens and entries count, even if they conflict. Notes don't count. You can still use the
  key.
- Watch for repeated digits as you play. **Check answer** reports conflicts and empty cells. The
  browser checks a completed grid automatically. Notes never count toward the answer.

### Pencil in possibilities

Choose **Notes** or press N. If two cells could each hold 2 or 7, drag across both and press 2,
then 7. For cells farther apart, select the first, turn on **Add cells** and tap the others. Tap a
selected cell again to take it out. Givens and filled cells stay untouched.

On the keyboard, hold Shift and use the arrows to extend a selection. With **Add cells** on, move
with the arrows and press Space to add or remove a cell. Choose **Single cell** or press Escape to
return to the focused cell.

Pressing a digit adds its note wherever it's missing. If every selected cell already has the note,
pressing the digit removes it from all of them. **Erase** clears the selected notes. Each action
takes one **Undo**. Turn **Notes** off to enter an answer.

By default, entering a 2 removes penciled 2s from the same row, column, box and any custom group
containing that cell. Only enabled rules count. The same applies when a **Hint** places a digit.
**Undo** restores the entry and all affected notes together. To keep managing notes yourself, switch
off **Auto-clear matching notes** in Play. Your browser remembers that choice for future moves
across puzzles.

### Ask for one move

Choose **Hint** in **Play** to fill one empty cell and see why that digit belongs there. The hint
uses the starting digits and your entries. It ignores pencil marks, so leaving a possibility out of
your notes cannot force a move. Use the **Show** link to return to the cell. **Undo** takes back the
digit and restores any notes it replaced.

The player looks for three kinds of deduction, in order.

1. **Only one digit fits a cell** (a naked single). In a row of four with 1, 2 and 3 already placed,
   the last cell needs 4.
2. **Only one cell can hold a digit** (a hidden single). Open [One
   place](./examples/one-place.logic-grid.json) and look for the 3 on the main diagonal. This works
   because the diagonal must contain all four digits. A shorter group can leave some digits out.
3. **One choice leads to a contradiction.** In [The other
   choice](./examples/the-other-choice.logic-grid.json), every open cell initially has at least two
   candidates. Try **Hint** to see how testing a candidate can rule it out. The puzzle has three
   solutions, but some digits are the same in all three.

If your entries leave no way to finish, the player tells you and leaves the grid alone. It also
leaves the grid alone when it can't confirm a solution within the search limit or these techniques
don't find a move.

### Make your own

Switch to **Design**. Choose **Blank 9 × 9** and enter the givens in the grid, or paste a whole
puzzle into **Grid as text**. Use a dot or 0 for each blank. Spaces and line breaks are optional.
Choose **Use this grid**, then **Analyze puzzle** to see how many solutions the givens allow.

Try removing the 4 in C1, the third cell in the top row of **Morning squares**. The puzzle now has
two answers. Compare the highlighted cells, then undo the edit. Change the 1 in F1 to 7 instead.
None of the givens repeat in a row, column or box, but there is no way to finish the puzzle.

For a smaller example, open [Four corners](./examples/four-corners.logic-grid.json). Use digits 1–4
in each row, column and 2 × 2 box. In **Design**, turn off the boxes to make a Latin square. Only
the rows and columns must now have distinct digits. The same givens allow a second answer.

### Choose cells that must have different digits

In **Design**, add a group and select its cells. They can be anywhere on the grid, and the same cell
can belong to several groups. Digits cannot repeat within a group. On a 9 × 9 board a group of nine
cells needs every digit, while a pair simply needs two different digits. You can use up to 64 groups
on one board.

- [Three and two](./examples/three-and-two.logic-grid.json) has a group of three and a pair. They
  share B2. With the pair removed there are two answers. Undo to bring the pair back and check which
  answer survives.
- [Four hooks](./examples/four-hooks.logic-grid.json) uses four irregular groups in place of
  standard boxes. Try turning on the boxes as well. Each set of rules works on its own, but the
  givens leave no way to satisfy both.
- [Crossing nine](./examples/crossing-nine.logic-grid.json) adds both diagonals to classic Sudoku.
  At E5, press I to inspect the two groups in turn. Use the group key to see all the cells in a
  group. Exploring a group leaves your notes and entries intact.

Pasting new givens on a board of the same size keeps its groups and run clues. A paste that changes
the size discards them after a warning. **Undo** brings back the old board and its rules.

## Try a six-cell puzzle

On a color or region board, choose **Worked example** in **Design**. The top left cell is blue.
Adjacent cells must alternate between blue and yellow, even across borders. Each region needs three
cells. The link between the two cells in the left column fixes that side open.

1. Choose **Analyze puzzle**. The colors are forced, but either middle cell can complete the left
   region. Compare the two answers to see which borders differ.
2. Select **Border / open**. Click the side between the top left and top middle cells twice to turn
   it into a link. Analyze again. Now the top middle cell must join the left region, so there is
   exactly one answer.
3. Use **Cut / restore** on the bottom right cell. Five cells cannot form groups of three.

Each region consists of cells connected through open sides. A border must separate different
regions. A cutout removes a cell and its connections. If a search reaches its limit, the result is
inconclusive. Finding one answer alone does not establish uniqueness.

## Design and play

Choose **New** and enter the number of columns and rows, or pick a common size. Color, region and
picture puzzles can be any rectangle from 1 × 1 to 25 × 25. Choose **Resize board** under **Board**
to change both dimensions in one edit. Cells, clues and play marks keep their positions from the top
left. The editor lists any work that would be cropped. **Undo** brings it back.

On boards wider or taller than eight cells, the view controls appear when there’s room to zoom in.
Choose **Board overview** and tap the part you want to work on, or use **Zoom in** for smaller
steps. Turn on **Pan** to drag without marking cells or pinch with two fingers to zoom. **Fit
board** shows the whole puzzle again. Point to a cell or move to it with the keyboard to read its
full row and column clues. Moving around never splits the puzzle or changes where a line starts.

In **Design**, use **Answer** to choose what players must solve. The same choice determines which
differences count when checking uniqueness.

| Answer mode | What makes an answer complete                                     |
| ----------- | ----------------------------------------------------------------- |
| Colors      | Every active cell has a color or tile value.                      |
| Borders     | Paint, drawn lines and fixed clues divide the board into regions. |
| Both        | Players fill the cells and divide the board into regions.         |

If switching modes would remove clues, rules or play marks, the editor lists them first. Choose
**Cancel** to keep them or **Switch and remove** to continue. **Undo** restores the previous mode
and its contents.

### Move between the board, rules and clues

Press Tab from the board to reach **Analyze puzzle** in **Design** or **Check answer** in **Play**.
The button and its result sit beside the board on a wide screen and just below it on a phone in
portrait orientation. During analysis the same button lets you cancel and try again. On a narrow
screen, follow the link below the controls to read the rules or change the settings. **Back to
board** returns to the cell, side or clue you last used.

Try [A shared step](./examples/shared-step.logic-grid.json). Choose **Path conditions** below the
board, then **Show** on the second entry. Follow the highlighted path on the board. Select **Path
condition #2** below the board to go straight back to that entry, or use the × beside it to stop
highlighting. The **Shapes** and **Counts** buttons work the same way when those clues are present.
You can also press I on a cell to inspect its shape and cycle through the counts and conditions that
cross it. Inspecting clues leaves your answer and undo history alone.

### Place clues

The two tool rows work independently. Choose a tool and select either a cell or the line between two
cells. The editor shows only the tools that apply to the current answer mode.

- Use **Cells** to set or erase fixed colors, cut out and restore cells (keys 1–4), or give a region
  its area (9) or shape (H). Cutting removes clues on the cell and its sides. Use **Undo** to
  recover them. In **Borders** mode, turn on **Cut / restore** before changing the board shape.
- Use **Sides** (keys 5–8 and 0) to place clues. **Border / open** cycles through a fixed border, a
  fixed open side, and neither. **Same color** (=) and **Different colors** (≠) constrain the two
  cells even across a border. Select the same relation again to remove it. **Area difference**
  compares region sizes. **Clear side** removes every clue on the side.

Try a row of three cells in **Colors** mode. Leave **Alternating colors** off. Make the first cell
blue, require the first two cells to match, and require the last two to differ. The only answer is
blue, blue, yellow. Erase the blue clue and the colors can also be reversed. Turn on alternation and
the first pair makes the puzzle impossible.

### Count colors along a line or path

In **Colors** or **Both**, a count asks for exactly that many cells of one color. A number in the
margin counts the active cells in the entire row or column, skipping any holes. A path counts the
cells it visits. A cell shared by two paths counts once for each. A path can cross a side without
giving it a border or a color relation.

In **Design**, choose **Add count** under **Color counts**. Select a row or column, or choose
**Path** and drag through cells that share a side. You can also tap the cells in order. With the
keyboard, press C on the first cell, use Shift+Arrow to extend the path and Backspace to shorten it.
Pick the color and number. A path can turn and share stretches with another path. It can visit each
cell only once. Cutting out a cell or shrinking the board removes any path that loses a cell.
**Undo** restores the whole path.

The **Count key** below the board lists every clue in order. In **Design**, use it to edit or remove
one clue at a time. In **Play**, it tracks how many cells match and how many are blank. Use **Show**
or press I on a cell to inspect the clues through it without changing your marks. Where several
numbers share a margin or a starting cell, **Show** brings the selected number into view. On a board
with runs, the symbols show which counts refer to ink and which refer to background.

Open [One crossing](./examples/one-crossing.logic-grid.json). Row 1 needs exactly one blue cell. A1
is already blue, so B1 and C1 must be yellow. Follow the ≠ clue from B1 to B2. What color does that
force at B2? The path needs exactly one blue cell too. Use that to finish the bottom row.

In **Design**, move the row count to the other end and change the path to a dashed line. Analyze
again. The answer stays the same. Now shorten the path by one cell so it ends at C1. The puzzle has
two answers because C2 can be either color.

In [Around the bend](./examples/around-the-bend.logic-grid.json), two paths share C1 and C2. One
counts blue cells and the other counts yellow cells. Look at the = between A1 and B1. Can those two
cells be blue if the top row only allows one blue cell? The count on column B applies to B1 and B3
even though the center is missing.

### Compare steps along a path

Open [At least one repeat](./examples/one-repeat.logic-grid.json). Try blue, yellow, blue. The color
changes at both steps, which is the one pattern this clue rules out. Change just the last cell to
yellow. The second step now repeats a color and the answer works. All blue works too.

In **Design**, choose **Add condition** under **Path conditions**, or press P on the first cell.
Draw a path as you would for a count. Set the comparison for each step to **Same** or **Different**.
To make the example above, draw through all three cells and choose **Different** for all steps.
Choose **Every step**, then **False**. This rules out a color change at both steps together.
Requiring a repeat at each step would leave only two answers.

| Comparisons  | To make the statement true | To make the statement false |
| ------------ | -------------------------- | --------------------------- |
| Every step   | Every step must match.     | At least one must miss.     |
| At least one | At least one must match.   | Every step must miss.       |

In **Play**, try blue, blue and leave the last cell blank. The first pair already guarantees a
repeat, so the path is satisfied. With blue, yellow instead, the last cell still matters. The
feedback on a path uses just the colors you can see. **Check answer** checks the whole puzzle.

Try [A shared step](./examples/shared-step.logic-grid.json). A1 accounts for the only blue cell in
row 1. In row 2 you need two blue cells. Which of the three possible positions for yellow would make
all three comparisons on the solid path match? Which would make every comparison on the dashed path
miss? The two paths cross B1–B2 in opposite directions. Each uses that step as part of its own
condition.

The **Path condition key** below the board lists every comparison, including the ones that would
cover another clue on the board. A crowded cell can show a path number in place of its requirement.
In **Design**, **Reverse** keeps each comparison with its pair of cells, so the path reads the other
way and the same answers still work.

### Give a region its area

In **Borders** or **Both**, a number in a cell tells you how many cells belong to its region,
including the numbered cell. A region can contain several numbers if they all agree. Regions without
numbers can be any size the other rules allow. Two regions of the same size can touch.

Choose **Area size** (9) in **Design** and select a cell, or focus the cell and press A. Enter a
number from 1 to 64 and press Enter. To edit the number, select it again with the same tool. Choose
**Remove** to clear just the number. A color clue on that cell stays in place. If you also set a
fixed size or shape for every region, each number must agree with it.

Open [Around the gap](./examples/around-the-gap.logic-grid.json). The 3 in A1 and the 2 in B1 cannot
share a region. The center is missing, so each region can grow in only one direction from those
cells. Try painting the regions, then reset and solve again by drawing just the borders.

In **Design**, change the 3 in C3 to a 2. **Analyze puzzle** now shows two ways to pair C3 with
another cell. Change the 2 to a 4 and no solution remains. **Undo** twice to get the original puzzle
back.

For a larger puzzle, try [Four from the top](./examples/four-from-the-top.logic-grid.json). All four
numbers are different, so they must belong to four separate regions. Their areas add up to all 16
cells. Which cells in the bottom row must belong to the region of seven?

### Compare the regions on a shared side

A number on a side tells you how many more cells the larger region has than the smaller one. A 2
could mean regions of one and three cells, or two and four. Either side can have the larger region.

Try a board of just two cells in **Borders**. Choose **Area difference** (0) and select the line
between them, or focus the side and press G. Enter `0` and analyze the puzzle. Both answers work.
With the side open, both cells belong to the same region. With a border, each cell belongs to a
separate region of size one. Fix the side to a border if you want to require separate regions of
equal size.

In [Zero, one, two](./examples/zero-one-two.logic-grid.json), start by drawing borders at the 1 and
the 2. Those regions have different sizes, so each pair must be separated. Can you decide whether
the 0 also needs a border? In **Design**, change the 2 to a 3 and compare the two answers. Change it
to a 4 and the puzzle has no answer.

### Give every region the same shape

In **Borders** or **Both**, draw a template for the regions. Each cell in the template must connect
to the others through shared sides. Players can move the shape and turn it in quarter turns, but
they cannot flip it over. The template sets the number of cells in a region. If you also set a fixed
region size, both rules must hold.

Try a blank board with three columns and two rows in **Borders**. Set **Fixed region size** to
three. Two straight rows are a valid answer. Choose **Draw region shape**. Fill three corners of a
two by two square to make an L. Tap or drag to fill cells, starting on a filled cell to erase. With
a keyboard, use the arrows and Space. Choose **Use shape** to apply the whole drawing in one undo
step.

1. Analyze the puzzle. There are two ways to fit a pair of Ls on the board.
2. Fix A1–B1 open. Only one answer remains. In **Play**, paint A1, B1 and A2 one color and the other
   three cells another. The second L is a half turn from the first.
3. Back in **Design**, fix B1–C1 open too. All three top cells must now belong to one region, so no
   L can fit. Remove the shape rule and the two straight rows work again.

For a puzzle where the direction of the bend matters, download [Turn the
corner](./examples/turn-the-corner.logic-grid.json) and choose **Open file**. Divide the board
around the missing center into six copies of the four-cell shape. You can rotate it. A mirror image
would give you different answers. Try removing either side clue in **Design** and check whether the
answer is still unique.

### Give one region a shape

In **Borders** or **Both**, choose **Cell shape** and select a cell to draw the shape of the region
containing it. The cell can be anywhere inside the shape. You can turn the shape in quarter turns,
but you cannot flip it over. Two cells with matching shapes can belong to the same region. Regions
without a shape clue still follow the other rules.

The **Shape key** below the board shows each letter's shape at full size, its allowed turns and the
cells that carry it. Choose **Show A on the board** to highlight all the A clues, or focus a cell
and press I to read its shape without changing your marks. In **Design**, use the key to edit a clue
at a particular cell or focus the cell and press S.

Open [Double bend](./examples/double-bend.logic-grid.json). A1 and C2 each belong to a three-cell L.
At A1 the missing center leaves just one way to make the L. Which way can the L at C2 turn without
using a cell from the first one? Try painting both Ls and then drawing the borders around the
remaining cells.

In **Design**, change the L at C2 to a straight line of three cells and analyze again. The two
answers differ only on the side between A3 and B3. To decide between them, give A2–A3 an area
difference of 1, then try 2. Which value puts A3 and B3 in the same region?

[Two elbows](./examples/two-elbows.logic-grid.json) combines a three-cell L, a four-cell L, an area
number and a size difference. Try moving the short arm of the four-cell L to its other side. The
mirror image makes the puzzle impossible even though the number of cells stays the same.

### Read row and column clues

Open [Little key](./examples/little-key.logic-grid.json) to try a five-by-five picture puzzle. Each
number is the length of one continuous stretch of ink. Read the clues beside a row from left to
right and the clues above a column from top to bottom. Leave a gap between stretches. A cutout
breaks a stretch and never needs a mark.

Try placing ink in A1. The first row can still hold its pair of ink cells, but column A must be
empty. Undo that mark. Now look at column C. Its clues are 1 and 3. The single cell, a gap and the
three-cell stretch take all five spaces. That gives you a starting point for the other lines.

To make your own, start with **New** → **Picture puzzle**, or turn on **Row and column runs** with
**Colors** or **Both** selected. Choose **Draw picture** and paint the ink you want players to find.
The clues update as you draw. On larger boards, choose **Overview** and tap anywhere in the picture
for a closer view. **Fit** returns to the starting scale. If a long clue starts with an ellipsis,
move to a cell on that line to read the full clue below the drawing.

Try a frame on a 20 × 15 board. Its top and bottom clues should each read 20, its outer columns 15
and the other lines `1 1`. Apply the clues and analyze the puzzle to check whether just one picture
fits. **Use clues** saves the drawing in your local draft, so you can keep drawing after a reload.
Only the clues go into the file. Replacing the puzzle or editing the clues by hand clears the
working picture.

To enter or adjust clues directly, choose **Edit run clues**. Type `2 1` for two ink cells together
and a single ink cell later in the line. On lines of ten cells or more, `12` means twelve. On
shorter lines it means one then two. A space, comma or period separates runs on any line. Type `0`
for a line without ink. Leave a field empty to let the player use any pattern on that line. Enter
moves to the next line. Choose **Save clues** to apply the changes together.

You can also select a clue beside the board to edit that line. Ctrl+Enter or ⌘+Enter saves the whole
set. **Ink is stored as** chooses which of the two cell colors appears black. Changing it reverses
the roles of the existing colors. Turning runs off removes the line clues and shows the stored
colors again. **Undo** brings the clues back.

In **Design**, change just column C and analyze after each edit. The original 1 then 3 has one
answer. Reversing the order to 3 then 1 gives two. Splitting the same four cells into 2 then 2
leaves no answer. The order and grouping of the runs matter even when the ink total stays the same.

### Use solid and split tiles

Open [Twin sails](./examples/twin-sails.logic-grid.json). Each letter identifies a whole square. W
is solid white. A and B use the same two inks, with the diagonal running in opposite directions.
Changing an ink changes the look of every tile that uses it. The letters in the clues and the
solution stay the same.

The top row calls for two separate runs of one W each. Side by side they would make a run of two, so
the middle cell must be background. The bottom row needs one A followed by one B. Different tiles
can touch. Look at column B to decide whether there is a gap between them.

A hole interrupts a run and takes no tile. A background mark also breaks a run, but it answers a
cell. White can be a tile in its own right. Erasing a mark leaves the value undecided.

To make your own puzzle, choose **Colors** or **Both** and turn on **Multicolor tiles**. This
replaces the two-color clues and rules. In **Both**, region clues and borders stay in place.

1. Choose **Edit palette**. Set a background and up to eight inks. Give each tile a solid fill or
   split it diagonally and choose an ink for each half. Up to 26 tiles can share these inks. Two
   tiles with different letters still count separately when they look alike.
2. Choose **Edit tile clues** or select a clue beside the board. Type `1W 1W` for two separate
   whites, `2W` for a continuous pair, or `AB` for an A followed by a B. Type `0` for a line with no
   tiles. Leave the field empty to give no clue. Press Enter to advance. You can copy rows to
   columns or the other way around, then edit individual lines.
3. Use **Fixed tile** to place a given, including a fixed background. To remove a tile from the
   palette, first replace it in every clue and clear any cells fixed to it.

Try [Cross stitch](./examples/cross-stitch.logic-grid.json). Its five rows and five columns use the
same sequence of clues. In **Design**, swap just the first two column clues and analyze again. Now
there are two answers. Start from the original and swap the first and fourth column clues instead.
The totals for each tile still match, yet there is no answer.

### Combine rules on one board

In [A stitch apart](./examples/a-stitch-apart.logic-grid.json), the A fixed at C1 starts a run of
two. C1 and C2 must both be A. Do they belong to the same region? B1 needs a region of two. It
cannot join A1, which needs three, and B2 is a hole. Joining C1 completes B1's region. That forces a
border between C1 and C2. The run continues across it.

Remove the fixed A and compare the two answers. Only the tiles change. Undo, then remove the area
number at C3 and compare again. This time only the borders change.

Open [Two elbows](./examples/two-elbows.logic-grid.json) in **Design**. Switch to **Both**, enable
**Alternating colors** and ask for three blue cells along A1 → B1 → C1 → C2 → D2. The path crosses
the size difference at C1–C2. Change the count to two and analyze again. Every cell changes color
and every border stays put.

In [Bend and count](./examples/bend-and-count.logic-grid.json), divide six cells into two Ls and put
ink in one cell of each row. Look at the side between A1 and B1. The link keeps those cells in the
same region. The ≠ mark requires different colors. Both clues can hold because the runs describe the
cell colors and the Ls describe the borders.

In **Design**, choose **Border / open** and click A1–B1 once to remove the link. Analyze the puzzle.
The two answers have different borders. Undo that change, choose **Different colors** and click
A1–B1 again to remove just the ≠ mark. This time the two answers put the ink in different cells.
**Clear side** would remove both clues.

In [Three in one](./examples/three-in-one.logic-grid.json), three clues share the side between A1
and B1. The border separates the regions. The 0 makes their sizes equal, so the 2 in A1 tells you
the size of B1's region as well. The = mark makes the two cells the same color. Which two cells in
the top row must be ink?

Try removing just the 0 with **Area difference** and **Remove**. The puzzle now has two solutions
with different borders. Undo that change and remove just the = mark. This time the two solutions
have different ink patterns.

### Play

Switch to **Play** to try your puzzle with the clues locked. In **Colors** and **Both** without run
clues, select cells to cycle through blue, yellow, and blank. In **Both**, select shared sides to
draw or remove borders. Cell colors and borders count separately in this mode. Choose **Check
answer** to test your work.

With two-color run clues, choose **Ink** (1), **Background** (2) or **Erase** (3). Tap one cell or
drag across several. Right-click or drag with the right mouse button to mark background. Starting on
your current mark erases just that kind of mark. Escape cancels a stroke and **Undo** reverses the
whole stroke. Erasing leaves a cell undecided. A background mark rules out ink there.

Each line's feedback considers only its own clue and the marks on that line. A check mark means the
ink fits if all blanks are background. An exclamation mark means the clue is impossible with the
current marks. Otherwise, a clued line still needs more ink.

For two-color runs in **Colors** with every row and column clued, you can leave the background
unmarked. When your ink matches all the runs, the app checks that picture against every rule. Use
**Check answer** for a puzzle that needs no ink. If a line has no clue, or the puzzle uses **Both**,
mark each active cell explicitly.

With multicolor tiles, select a letter in the palette or pick a tile directly from a run clue. Tap
or drag across cells to place it. Keys 1–9 select the first nine tiles in palette order, 0 selects
background and E selects the eraser. Undo reverses a whole stroke.

When every line has a tile clue, you can leave the background unmarked in both **Colors** and
**Both**. After a move completes all the runs, the app checks the tiles and any borders together. It
reads the remaining blanks as background for that check and leaves your marks alone. Use **Check
answer** to check an untouched puzzle. If any line has no clue, mark every active cell, including
the background, before checking.

With the board focused, move with the arrow keys. Use Shift with an arrow to focus a side. Press
Space or Enter to act on the selection. In **Design**, use B or O on a side to fix a border or
opening, S or D for a color relation, and Delete to clear the side. See **Keyboard controls** below
the board for more shortcuts.

### Paint or draw regions

In **Borders**, try a two by two board with a region size of two. Paint the top row blue and the
bottom row yellow. Where the colors meet, they imply a border. You can enter the same answer by
leaving the board blank and drawing a line between the rows, or by painting all four cells blue and
drawing that line. Only the division into regions counts toward uniqueness.

Choose **Border** (1), a paint (2–5), **Erase paint** (6), or **Erase borders** (7). Tap to make a
single mark or drag to paint several cells or trace a divider around corners. **Undo** reverses a
whole stroke. A drawn border appears as a heavy line. Erase the paint and the line stays. Erase the
line and any change of paint still separates the regions.

With the border tool, start on a drawn line to erase as you drag. Press Escape to cancel a stroke.
On a touch screen, swipe outside the board to scroll the page. If your browser forces a system color
palette, the tools and painted cells show B, Y, T or C for blue, yellow, teal or coral.

Unmarked sides count as open. If a row reads blue, blank, yellow, the middle cell could belong to
either side. Paint it or draw a line to show which. A line with an open path around it cannot
separate two regions.

Once you draw or imply a border or paint every cell, the app checks your work automatically after
each stroke it can interpret. You can also use **Check answer**, including when your answer leaves
every side open.

### Save and share

The browser saves two local drafts, one for digits and one for colors and regions. Each keeps its
own play marks. **Save file** downloads the [puzzle definition](./packages/puzzle/README.md) without
those marks or the solver's answers. Save a copy before opening another puzzle or clearing site
data. **Open file** chooses the matching draft and starts a fresh attempt in **Play**. To undo an
import, switch to **Design** and choose **Undo**. The puzzle import limit is 1 MiB. Undo history
lasts only until the page reloads.

New color and region puzzles use file version 10. A side, run length or number of runs on one line
greater than eight upgrades the file to version 14. Digit puzzles start at version 11 and move to
version 12 when you add a custom group or version 13 when you add shading. You can still open files
and drafts from earlier prototypes. They keep their version until an edit needs a newer one.
Removing a rule keeps the newer version. Older copies of the app cannot read newer file versions.

| First version | Feature                          |
| ------------- | -------------------------------- |
| 2             | Answer modes and color relations |
| 3             | One shape for every region       |
| 4             | Row and column runs              |
| 5             | Area numbers                     |
| 6             | Area differences                 |
| 7             | Shape clues in individual cells  |
| 8             | Color counts                     |
| 9             | Path conditions                  |
| 10            | Runs of solid or split tiles     |
| 11            | Sudoku and Latin squares         |
| 12            | Custom digit groups              |
| 13            | Digit grids with run clues       |
| 14            | Larger boards and longer runs    |

The editor saves template cells in row order, so their order in a file can change without changing
the shape. It saves paths in the order you drew them.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
