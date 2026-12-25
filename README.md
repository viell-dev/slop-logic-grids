# Logic Grids

Logic Grids is a program for grid puzzles in a desktop browser. **Draw** a puzzle and let the
program find out whether it has exactly one answer. **Play** puzzles that somebody else has drawn.
Nothing is uploaded, and there is no account.

![A number puzzle in the designer with a thermometer, three dashed cages, black dots, inequality signs and a ringed number, and the settings for lines beside it](./docs/images/designer.png)

| Guide                                                                   | For                                                                                              |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [Solve a puzzle](./docs/guide/play.md)                                  | Everybody who was sent a puzzle, or wants to try [an example](./docs/guide/play.md#more-puzzles) |
| [Draw a puzzle](./docs/guide/draw.md)                                   | Authors: a first puzzle from an empty sheet to a file, and then every tool                       |
| [Rules that the program checks](./docs/guide/rules.md)                  | Authors who want to know whether their puzzle has exactly one answer                             |
| [What a solver can do and what Check compares](./docs/guide/answers.md) | Authors who want to change the tools that a solver gets                                          |

**It is a prototype.** There is no stable release and no public site, and a new version may not open
older files. [Prototype 25](./docs/plans/prototype-25.md) is the last one that is finished.
[Prototype 26](./docs/plans/prototype-26.md) is in progress and smooths the way from a first idea to
a puzzle that somebody else can solve.

## Run it

Install Node.js at the version in [.nvmrc](./.nvmrc) and [Rust](https://rustup.rs). Run these
commands from the repository root and open the address that Vite prints. The first time takes about
a minute longer, because it builds the engine. To do [without Rust and the
engine](./CONTRIBUTING.md#without-the-engine), set the environment variable `VITE_ENGINE` to `off`.

```sh
npm ci --ignore-scripts
npm run dev
```

The first visit opens **Player**. Switch between **Player** and **Designer** at the top left. The
browser remembers which you used last. Addresses ending in `?play` or `?design` go straight there.
To give someone a puzzle, send them the JSON file. They need their own running copy of Logic Grids.
Your local address works on your computer. Nothing is uploaded. The file contains the answer, so
opening it in **Designer** can give it away.

For static hosting, run `npm run build` and serve `apps/designer/dist/` over HTTP. You can draw and
play on your own computer without an account.

Use a mouse and keyboard with current Chrome, Edge or Firefox on Windows or Linux. The automated
checks run the full suite in Chromium, the engine behind Chrome and Edge, and a selection in
Firefox. Edge itself, Safari and macOS have not been tested.

## Draw

[Draw a puzzle](./docs/guide/draw.md) begins with a small number puzzle and has a table of how to do
what. In the program, press F1 for help with the tool that you hold.

### Rules that the program can check

You say what your marks mean, with ready-made rules or with rules that you build from blocks. Then
**Prove** looks for a second answer. The [guide](./docs/guide/rules.md) shows how, and a report
tells [how newcomers got on with it](./docs/trials/rules-view/README.md).

The engine that does this also [works without the designer](./crates/cli/README.md). Read [how it
works](./crates/engine/README.md) and [how well](./docs/trials/rules-engine/README.md).

## Play

[Solve a puzzle](./docs/guide/play.md) goes through a first puzzle and every tool. **Check**
compares what you enter with the author's answer. It can't judge another answer by the rules.

### Set up the answer

Play takes its tools from what the author draws as the answer. [What can be
changed](./docs/guide/answers.md) is mostly for unusual puzzles.

## Keep your work

Your browser keeps every design and every puzzle that you play.
[Save](./docs/guide/draw.md#keep-your-work) writes a file, for a backup or for somebody else.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
