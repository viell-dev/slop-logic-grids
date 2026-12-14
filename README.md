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

Start with the blank 9 × 9 grid, or choose **New** and enter 1 to 100 columns and rows. Set the
dimensions before you draw. Name the design in the top bar.

1. Choose **Border** and drag from one intersection to the next. Keep holding the mouse button and
   turn a corner. Retrace any part you want to erase. A single click leaves the grid alone.
2. Choose **Text**, click the middle of the border, type `V` and press Enter. In **Rules**, explain
   what you mean. For example, “Numbers on either side of a V differ by at least five.” You can
   change that meaning without touching the drawing.
3. Choose **Fill**, pick a color and drag from an empty cell. Back up while painting to restore the
   previous fills. Release to keep the stroke as one undo step.
4. Choose **Copy Start to End**. Add the answers to **End** and switch back to **Start** to inspect
   what a player would see. The drawings are independent. They share the title, grid size and rules.

## Tools and corrections

| Tool   | Key | Use                                                                                                                    |
| ------ | --- | ---------------------------------------------------------------------------------------------------------------------- |
| Select | V   | Drag a label to move it. Change its color or size in the inspector. Delete removes the selected label.                 |
| Text   | T   | Type or paste a label. Snap to a cell, edge, corner or aligned position outside the grid. Hold Alt for free placement. |
| Fill   | F   | Click to toggle a cell. Drag from an empty cell to paint or a filled cell to erase.                                    |
| Border | B   | Trace an empty edge to draw or an existing border to erase. Backtracking always erases the retraced edges.             |
| Hand   | H   | Pan the drawing. You can also hold Space while dragging.                                                               |

For Fill and Border, the first cell or edge determines what the whole drag does. Any color counts.
An erasing stroke never adds marks, even when crossing a gap or doubling back. Use the multicolor
swatch to pick a custom color or enter a hex value.

Double-click a label to edit it. Changing its size also sets the size for new labels. Simply
selecting a label leaves that setting alone. Try a word, a Chinese character, an arrow or an emoji.
The fonts on your system determine which characters you see. To stack more clues, zoom out with the
wheel and click beyond the edge of the paper. The paper grows to include the new text. Choose
**Fit** to bring the whole drawing back into view.

Escape cancels an active stroke. Use **Undo** and **Redo** in the top bar to step through changes.
Undo can switch drawings when the edit belongs to the other drawing. The rules are plain text. The
designer never interprets them or checks that the two drawings agree.

## Keep your work

Choose **Save** to keep an editable JSON file. Depending on the browser, you can choose a local file
or receive a download. **Open** loads a design into the editor. Save before closing the page or
starting something new. The undo history lasts only for the current editing session.

**The file includes the solution** if you created an End drawing. Anyone with the file can see it.
Keep a separate copy of the starting design if you want to share only the puzzle.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
