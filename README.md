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

| Tool     | Key | Use                                                                                                    |
| -------- | --- | ------------------------------------------------------------------------------------------------------ |
| Select   | V   | Drag a label to move it. Change its color or size in the inspector. Delete removes the selected label. |
| Text     | T   | Click to type or edit. Enter or a click away finishes. Only Select moves labels.                       |
| Fill     | F   | Click or drag to paint. Start on the chosen color to erase.                                            |
| Border   | B   | Trace along edges. Start on the chosen color to erase. Backtracking always erases retraced edges.      |
| Grid     | G   | Drag from blank space to add cells or from a cell to cut cells out. Shift-drag for a rectangle.        |
| Region   | R   | Drag across cells to enclose a group with a dashed outline.                                            |
| Diagonal | D   | Choose a direction and click or drag across cells. Start on the same direction and color to erase.     |
| Hand     | H   | Pan the drawing. You can also hold Space while dragging.                                               |

For Fill and Border, only the first cell or traced edge decides what the whole drag does. Green over
red paints green. Green over green starts an eraser, even if the border widths differ. An erasing
stroke clears every mark it crosses on that layer, even when the color changes. Use the multicolor
swatch to pick a custom color or enter a hex value.

Text snaps to centers, edges and intersections, including beyond the grid. Choose **Corners** for
small clues inside a cell. Each placement mode remembers its last chosen size. Hold Alt for free
placement. With Select, double-click a label to edit it. Try a word, a Chinese character, an arrow
or an emoji. The fonts on your system determine which characters you see.

Pan in any direction. **Home** centers the original rectangle at its starting zoom. **Fit** (Ctrl+0)
frames the grid, added cells and all labels in the current drawing.

Escape cancels an active stroke. Use **Undo** and **Redo** in the top bar to step through changes.
Undo can switch drawings when the edit belongs to the other drawing. The rules are plain text. The
designer never interprets them or checks that the two drawings agree.

## Draw different layouts

- **Picture clues.** With Grid, Shift-drag from above the first column to above the last one to add
  rows for clues. Repeat to the left for row clues. Leave the top-left corner empty. Separate blocks
  align to the same grid even when there is space between them.
- **Irregular word grids.** Cut away cells with Grid and type letters in the remaining cells.
  Removing a cell keeps text and any borders shared with surviving cells. If other marks would be
  lost from either drawing, the editor asks before applying the change.
- **Futoshiki.** Increase the gap between cells with Grid. Use Text to place inequalities midway
  between cells.
- **Killer cages.** Start a region on an ungrouped cell. Drag from an existing region to extend it.
  Shift-drag from inside to subtract cells or from outside to add to the selected region. A cell
  belongs to at most one region per drawing. Place the total separately with Text in Corners mode.
- **Kakuro.** Fill a cell, draw a contrasting diagonal, then put two corner labels on opposite sides
  of the line.

## Keep your work

Choose **Save** to keep an editable JSON file. Depending on the browser, you can choose a local file
or receive a download. **Open** loads a design into the editor. Save before closing the page or
starting something new. The undo history lasts only for the current editing session.

The editor reads version 1 and 2 designer files and saves version 2. Earlier builds cannot open
version 2. Keep a copy of the original file if you need to use it with an earlier build. A design
can add up to 10,000 cells beyond the starting rectangle. The file stores positions up to 1,000
cells in each direction from its top-left corner.

**The file includes the solution** if you created an End drawing. Anyone with the file can see it.
Keep a separate copy of the starting design if you want to share only the puzzle.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
