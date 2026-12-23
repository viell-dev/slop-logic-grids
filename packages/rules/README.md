# The rules engine

It reads a puzzle with its rules from a file and tells whether it has no answer, exactly one, or
more. When it runs out of time it says so. The [plan](../../docs/plans/prototype-24.md) explains why
it is made this way.

```sh
npm run build:solver
node packages/rules/scripts/prove.ts packages/rules/puzzles/dots-and-shade.json
```

The three puzzles in [`puzzles/`](./puzzles/) show what a file looks like, and
[`src/form/file.ts`](./src/form/file.ts) describes every part of it.

## Where things are

| Folder           | Holds                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| `src/form/`      | The file, and reading it. Every problem names the rule, and the way to the piece where it is    |
| `src/grids/`     | One file for each kind of grid. Nothing else knows the shape of a cell                          |
| `src/pieces/`    | Every piece of a rule: what it takes, what it gives, its words and its meaning                  |
| `src/walk/`      | Goes through a rule and works out what it means, in one of two modes                            |
| `src/check/`     | The first mode. It works out whether an answer obeys the rules, and knows nothing about solving |
| `src/translate/` | The second mode. It turns the rules into plain conditions for the [solver](../solver/)          |
| `src/prove.ts`   | The verdict. The checker looks at every answer that the solver finds                            |
| `speed/`         | The [puzzles that decide whether it is fast enough](./speed/README.md)                          |

## Adding a piece

1. Write it once, in a file of `src/pieces/`. Its meaning only uses what a mode offers, so that the
   checker and the translation can't drift apart. A new ability goes into both modes.
2. Work out by hand what it gives on the board in `tests/pieces.test.ts`, and add that. A test fails
   until every piece is there.
3. Let `tests/randomPuzzle.ts` use it. It writes random rules on tiny boards, and the tests compare
   the engine with trying every answer.

A number can be missing, as in an empty cell. It is not a zero: whatever is calculated from it is
missing too, and no comparison with it holds, not even "is not".

## Tests

`npm run test:rules` compares 300 random puzzles. Before a change to the translation or the solver
is merged, compare many more. This runs on twelve processors for ten minutes:

```sh
seq 12 | xargs -P 12 -I{} node packages/rules/scripts/random.ts {} 600 12
```

A puzzle that fails is named by its number. `compare` in `tests/tryEverything.ts` makes the same one
again.
