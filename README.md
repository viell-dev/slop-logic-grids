# Logic Grids

Logic Grids is a browser editor for designing and playing grid-based logic puzzles. Combine rules,
draw a board, place clues, and check whether your puzzle has exactly one solution. Send a puzzle
file to a friend to play without an account.

**Unreleased prototype.** The puzzle format and controls can change. Follow the [prototype
milestone](https://github.com/viell-dev/slop-logic-grids/milestone/1) for progress.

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
2. Click the side between the top left and top middle cells twice to turn it into a link. Analyze
   again. Now the top middle cell must join the left region, so there is exactly one answer.
3. Use **Cut / restore** on the bottom right cell. Five cells cannot form groups of three.

Each region consists of cells connected through open sides. A border must separate different
regions. A cutout removes a cell and its connections. If a search reaches its limit, the result is
inconclusive. Finding one answer alone does not establish uniqueness.

## Design and play

Start with **Blank board** to make your own puzzle. Choose a color tool and select cells to place
clues. Click a shared side to cycle through fixed border, fixed open, and no clue. Use **Undo** to
reverse a design edit. The prototype supports up to eight rows and eight columns. Even with both
rules off, every active cell needs a color and every border must separate regions.

Switch to **Play** to try your puzzle with the clues locked. Select cells to cycle through blue,
yellow, and blank. Select shared sides to draw or remove borders. Unmarked sides are open. Choose
**Check answer** to test your work.

With the board focused, move with the arrow keys. Use Shift with an arrow to focus a side. Press
Space or Enter to act on the selection. See **Keyboard controls** below the board for shortcuts.

The browser saves one local draft, including play marks. **Save file** downloads the [puzzle
definition](./packages/puzzle/README.md) without those marks or the solver's answers. Save a copy
before opening another puzzle or clearing site data. **Open file** starts the imported puzzle in
Play mode. The import limit is 256 KiB. Undo history lasts only until the page reloads.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
