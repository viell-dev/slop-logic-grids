# Logic Grids

Logic Grids is a desktop browser app for drawing grid puzzles of any kind, also ones that no program
knows. You draw the puzzle, write its rules in your own words, and keep it as a file.

**An unreleased prototype in the making.** [Prototype
22](https://github.com/viell-dev/slop-logic-grids/milestone/22) is a new designer, written from the
ground up in small steps. At the moment it makes grids of squares or triangles and paints their
cells. Borders, text, symbols, lines and areas follow, as [the plan](./docs/plans/prototype-22.md)
describes. [Prototype 21](https://github.com/viell-dev/slop-logic-grids/tree/0.0.0-prototype.21) has
text, borders and regions on square grids and can still be run from its tag.

![A turtle painted on a grid of triangles, with help for Fill open beside it](./docs/images/designer.png)

## Run it

Install Node.js at the version in [.nvmrc](./.nvmrc). Run these commands from the repository root
and open the address that Vite prints.

```sh
npm ci --ignore-scripts
npm run dev
```

For static hosting, run `npm run build` and serve `apps/designer/dist/` over HTTP. The designer
works on your own computer without an account or a server. Use a desktop browser with a mouse and a
keyboard.

## Draw

**New** (Alt+N) asks for squares or triangles and for a size. The grid is a patch of dots on an
endless sheet, and you can paint on it, next to it and around it.

| To do this               | Do this                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Paint cells              | Choose **Fill** (F) and drag over them, or click one                                                          |
| Take back the last cells | Back up before you let go of the button. What was there before comes back                                     |
| Erase                    | Drag with the right button, or start on a cell that already has the chosen colour                             |
| Drop a stroke            | Press Esc before you let go                                                                                   |
| Undo and redo            | Ctrl+Z and Ctrl+Y. A drag is one step                                                                         |
| Move the sheet           | Hold Space or the middle button and drag, choose **Hand** (H), or turn the wheel                              |
| Zoom                     | Ctrl and the wheel, or + and −. **Fit** (Ctrl+0) shows everything, **Home** the main grid                     |
| Draw without a mouse     | Tab to the sheet, move with the arrow keys, Enter starts and ends a stroke. Esc leaves the sheet              |
| Look up a tool           | Press F1 or the **?** beside the tool's name. The pictures show the hand, the keys and what they leave behind |

## Keep your work

**Save** (Ctrl+S) writes an editable JSON file, to a place you choose or as a download, depending on
the browser. **Open** (Ctrl+O) reads it again. Designs are not kept in the browser yet, so save
before you close the page. Undo lasts until you open or make another design.

**Files need not stay readable while there are prototypes.** This one writes version 4, and cannot
open the files of earlier prototypes. A file with marks that this version cannot draw yet opens all
the same. The designer says how many there are and saves them unchanged.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
