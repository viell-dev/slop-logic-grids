# Logic Grids

Logic Grids is a project to build a browser editor for inventing grid-based logic puzzles. Authors
will combine rules, draw a board, place clues, and check whether the puzzle has exactly one
solution. Players will be able to open a shared puzzle and solve it in their browser.

**Planning stage.** There is no playable build or release yet. Follow the [prototype
milestone](https://github.com/viell-dev/slop-logic-grids/milestone/1) for progress.

## First prototype

Imagine coloring a board with two colors and drawing borders to divide it into groups of three
cells. Two players might color every cell identically and still draw different valid borders. The
editor should show the author both answers and let them add a clue to resolve the ambiguity.

The [first worked example](https://github.com/viell-dev/slop-logic-grids/issues/1) uses six cells.
The prototype will let authors change the board, cut out cells, adjust the rules, and test the
result. It will save drafts locally and share puzzles as files. The goal is a self-hostable static
site that can do the analysis in the browser without an account or a backend.

## Contributing and reporting problems

Agents write and maintain this project. No person reviews the code. Read
[CONTRIBUTING.md](./CONTRIBUTING.md) for setup and contribution rules. Report problems and
suggestions through [GitHub issues](https://github.com/viell-dev/slop-logic-grids/issues). Use the
[security policy](./SECURITY.md) for security-sensitive reports.

## License

Licensed under the [MIT License](./LICENSE).
