# Logic Grids

Logic Grids is a desktop browser app for drawing grid puzzles. Put a character on a border, shade a
cell, or stack clues outside the grid. Write the rules in your own words and draw the completed
puzzle alongside the starting position. You can invent a puzzle even if no software knows how to
solve it.

**Unreleased prototype.** [Prototype 21](https://github.com/viell-dev/slop-logic-grids/milestone/21)
focuses on designing puzzles. The player and automated checking are outside this prototype. The
[earlier
prototypes](https://github.com/viell-dev/slop-logic-grids/tree/c54848e050360df7c17ebfe58a7b57393b3bd506)
use a different file format. Keep those files and browser drafts separate.

## Run locally

Install Node.js at the version in [.nvmrc](./.nvmrc). Run these commands from the repository root
and open the local address printed by Vite.

```sh
npm ci --ignore-scripts
npm run dev
```

For static hosting, run `npm run build` and serve `apps/designer/dist/` over HTTP. The designer
works locally without an account or API. Use a desktop browser with a mouse and keyboard.

## Draw your first puzzle

Start with the blank 9 × 9 grid, or choose **New** and enter 1 to 100 columns and rows. This gives
you a starting rectangle on a continuous sheet. You can reshape it with **Grid** at any time. Name
the design in the top bar.

1. Choose **Border** and drag from one intersection to the next. Keep holding the mouse button and
   turn a corner. Retrace any part you want to erase. A single click leaves the grid alone.
2. Choose **Text**, click the middle of the border, type `V` and press Enter. In **Rules**, explain
   what you mean. For example, “Numbers on either side of a V differ by at least five.” You can
   change that meaning without touching the drawing.
3. Choose **Fill**, pick a color and drag from an empty cell. Back up while painting to restore the
   previous fills. Release to keep the stroke as one undo step.
4. Choose **Copy Start to End**. Add the answers to **End** and switch back to **Start** to inspect
   what a player would see. The drawings share the title, rules, grid shape and cell spacing. Each
   has its own marks, including regions.

## Tools and corrections

| Tool   | Key | Use                                                                                                        |
| ------ | --- | ---------------------------------------------------------------------------------------------------------- |
| Select | V   | Click a mark or drag a box around several. Shift-click adds or removes one. Delete removes selected marks. |
| Text   | T   | Click to type or edit. Enter or a click away finishes. Only Select moves labels.                           |
| Fill   | F   | Click or drag to paint. Start on the chosen color to erase.                                                |
| Border | B   | Trace along edges. Hold Shift to include diagonals. Backtrack to erase.                                    |
| Grid   | G   | Drag from blank space to add cells or from a cell to cut cells out. Shift-drag for a rectangle.            |
| Region | R   | Drag across cells to enclose a group with a dashed outline.                                                |
| Hand   | H   | Pan the drawing. You can also hold Space while dragging.                                                   |

For Fill and Border, only the first cell or traced edge decides what the whole drag does. Green over
red paints green. Green over green starts an eraser, even if the border widths differ. An erasing
stroke clears every mark it crosses on that layer, even when the color changes. Use the multicolor
swatch to pick a custom color or enter a hex value.

You can draw on the blank sheet around the grid. A fill, border, region or split there leaves the
underlying grid unchanged. These tools skip holes you cut inside the starting rectangle. Text and
lines can cross holes.

Pan in any direction. **Home** centers the original rectangle at its starting zoom. **Fit** (Ctrl+0)
frames the grid and all marks in the current drawing.

Escape cancels an active stroke. Use **Undo** and **Redo** in the top bar to step through changes.
Undo can switch drawings when the edit belongs to the other drawing. The rules are plain text. The
designer never interprets them or checks that the two drawings agree.

### Select and remove marks

Click a mark with **Select**. Click the same spot again to reach a mark underneath. Shift-click to
add or remove a mark. You can still drag a label directly to move it and double-click to edit it.

Drag a box to select several marks. Start away from a label, or hold Shift to add a box to your
selection even when starting over text. The box picks up labels, fills and splits by their centers
and borders by their midpoints. Both ends of a line or all cell centers of a region must be inside.

Check the highlighted marks and counts in the inspector. To keep all the fills in a mixed selection,
for example, click the × beside the fill count. Press Delete or Backspace to remove the remaining
selection from the current drawing. The grid and the other drawing stay intact. One **Undo**
restores the whole edit. Escape cancels a box in progress or clears a finished selection.

### Place text

**Standard** snaps to centers, edges and intersections. In a split cell, click the half you want to
label. Click close to a grid line to put text on the edge. **Corners** centers a small label in one
quarter of a cell. **Clue** puts it just inside a corner or the middle of a side, clearing the
dashes behind it. Each placement remembers its own size. Hold Alt for free placement.

With **Select**, double-click a label to edit it. Try a word, a Chinese character, an arrow or an
emoji. The fonts on your system determine which characters you see.

New text and regions use **Auto ink**. A label switches between black and white as its background
changes. A single region outline can use both colors where it crosses different fills. Choose a
swatch to keep a fixed color.

### Choose a border

- **Edges** (B) traces ordinary borders. Hold Shift and drag from one intersection to the opposite
  corner of a cell to split it. Continue along straight edges or diagonals in the same stroke.
- **Split** (D) traces diagonals from corner to corner in either direction. To repeat one slope,
  choose **Rising** or **Falling** and click or sweep through cell interiors. Start on the same
  slope and color to erase. **Label halves** switches to Text.
- **Notch** replaces a straight edge with a chevron. Point near an edge to preview it. Click once,
  sweep between edge midpoints or start at a corner to trace a connected path. A matching notch
  fades under the pointer. Start there to erase. Backtrack to remove the last section.
- **Line** draws a translucent stroke behind the grid and text. Drag between cell centers, or hold
  Alt for free endpoints. Lines can cross. To remove a line, click it in Line mode or retrace it in
  the same color in either direction.

## Draw different layouts

- **Picture clues.** With **Grid → Cells**, Shift-drag a rectangle above the grid for clues. Repeat
  to the left. Choose **Grid → Spacing**, click the boundary between the clues and the puzzle, then
  adjust **Extra space**. This inserts up to three cells of space at that boundary. The clues stay
  aligned and the cells keep their size. **Reset** removes the extra space at the chosen boundary.
- **Irregular word grids.** Cut away cells with Grid and type letters in the remaining cells.
  Removing a cell keeps text and any borders shared with surviving cells. If other marks would be
  lost from either drawing, the editor asks before applying the change.
- **Futoshiki.** Increase **Gap** to shrink every cell inside its square. Use Text to place
  inequalities midway between cells.
- **Killer cages.** Start a region on a free cell or drag from a region to extend it. Cross another
  region to take cells from it. Back up before releasing to return them. To start inside another
  region, choose **New region** first. Shift-drag from an occupied cell to subtract, or from a free
  cell to add to the selection. **Add corner clue** lets you place a total. It stays independently
  editable when the cage changes.
- **Kakuro.** Fill a cell, use **Border → Split** to draw a contrasting diagonal, then choose
  **Label halves**. Click one triangle, type and press Enter. Repeat for the other triangle.

## Keep your work

Choose **Save** to keep an editable JSON file. Depending on the browser, you can choose a local file
or receive a download. **Open** loads a design into the editor. Save before closing the page or
starting something new. The undo history lasts only for the current editing session.

The editor opens versions 1, 2 and 3 and always saves version 3. **Keep a copy before saving an
older design** if you still need it in an earlier build. Save can overwrite the opened file and
older builds cannot open version 3. The file identifies the grid geometry separately. The designer
currently edits square cells. A design can add up to 10,000 cells beyond the starting rectangle. The
file stores positions up to 1,000 cells in each direction from its top-left corner.

**The file includes the solution** if you created an End drawing. Anyone with the file can see it.
Keep a separate copy of the starting design if you want to share only the puzzle.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
