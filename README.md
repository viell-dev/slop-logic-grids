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

## Try a six-cell puzzle

Choose **Worked example** in **Design**. The top left cell is blue. Adjacent cells must alternate
between blue and yellow, even across borders. Each region needs three cells. The link between the
two cells in the left column fixes that side open.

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

Start with **Blank board** to make your own puzzle, up to eight rows and eight columns. In
**Design**, use **Answer** to choose what players must solve. The same choice determines which
differences count when checking uniqueness.

| Answer mode | What makes an answer complete                                        |
| ----------- | -------------------------------------------------------------------- |
| Colors      | Every active cell has a color.                                       |
| Borders     | Every shared side is open or a border. Unmarked sides count as open. |
| Both        | Players color the cells and divide the board into regions.           |

If switching modes would remove clues, rules or play marks, the editor lists them first. Choose
**Cancel** to keep them or **Switch and remove** to continue. **Undo** restores the previous mode
and its contents.

### Place clues

The two tool rows work independently. Choose a tool and select either a cell or the line between two
cells. The editor shows only the tools that apply to the current answer mode.

- Use **Cells** (keys 1–4) to set or erase fixed colors or to cut out and restore cells. Cutting
  removes clues on the cell and its sides. Use **Undo** to recover them. In **Borders** mode, turn
  on **Cut / restore** before changing the board shape.
- Use **Sides** (keys 5–8) to place clues. **Border / open** cycles through a fixed border, a fixed
  open side, and neither. **Same color** (=) and **Different colors** (≠) constrain the two cells
  even across a border. Select the same relation again to remove it. **Clear side** removes both
  kinds of clue.

Try a row of three cells in **Colors** mode. Leave **Alternating colors** off. Make the first cell
blue, require the first two cells to match, and require the last two to differ. The only answer is
blue, blue, yellow. Erase the blue clue and the colors can also be reversed. Turn on alternation and
the first pair makes the puzzle impossible.

### Play and share

Switch to **Play** to try your puzzle with the clues locked. When solving colors, select cells to
cycle through blue, yellow, and blank. When solving borders, select shared sides to draw or remove
borders. A border must separate regions even when their size is unrestricted. Choose **Check
answer** to test your work.

With the board focused, move with the arrow keys. Use Shift with an arrow to focus a side. Press
Space or Enter to act on the selection. In **Design**, use B or O on a side to fix a border or
opening, S or D for a color relation, and Delete to clear the side. See **Keyboard controls** below
the board for more shortcuts.

The browser saves one local draft, including play marks. **Save file** downloads the [puzzle
definition](./packages/puzzle/README.md) without those marks or the solver's answers. Save a copy
before opening another puzzle or clearing site data. **Open file** starts the imported puzzle in
Play mode. The import limit is 256 KiB. Undo history lasts only until the page reloads.

New boards use file version 2. Version 1 files and drafts from the first prototype still use both
colors and borders. They keep their version until you add a color relation or change the answer
mode. Older copies of the app cannot read version 2 files.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
