# The speed list

These puzzles decide whether the engine is fast enough. The list was written down before anyone made
the engine faster, so that it can't be picked to look good. Puzzles are never taken off it, and a
puzzle that is too slow stays on it as too slow.

There are fourteen mixtures of rules in sizes that people really publish, with three puzzles each. A
program made them: it planted a random answer, read clues from it, and took clues away while one
answer was left. Nothing in them comes from another puzzle. Every puzzle is measured in three
states:

- **one**: as it is.
- **more**: without the clues that `states.json` names, usually one, so that it has several answers.
- **none**: with one false given.

That makes 126 measurements. A mixture joins this folder in the step that adds the last piece it
needs.

| Mixture         | Board        | What its rules mix                                    | Step |
| --------------- | ------------ | ----------------------------------------------------- | ---: |
| `doubled`       | 9×9          | Digits, hidden cells that count twice, cages          | 1    |
| `lies`          | 9×9          | Digits, and one cage, one dot and one arrow that lie  | 2    |
| `area-sums`     | 9×9          | Digits, areas that the player finds, sums over them   | 3    |
| `snake`         | 9×9          | Digits, a snake, one unknown sum that all boxes share | 3    |
| `tri-areas`     | 81 triangles | Areas that the player finds, their sums and sizes     | 3    |
| `tri-infection` | 81 triangles | Digits in regions, something that spreads along them  | 3    |
| `loop-sides`    | 20×20        | One loop along the sides, clues that count sides      | 3    |
| `islands`       | 20×20        | Connected shading, islands of a given size            | 3    |
| `sizes-shades`  | 10×10        | Areas by size, shading, areas seen in a line          | 4    |
| `loop-runs`     | 10×10        | A loop, digits that count along it, sums outside      | 4    |
| `pairs`         | 10×10        | Hidden pairs, and what one of a pair sees             | 4    |
| `seen-sums`     | 9×9          | Shading, digits, sums of what a cell sees             | 4    |
| `outside`       | 8×8          | Shading, digits, one clue that reads two things       | 4    |
| `tri-path`      | 81 triangles | A path, the order along it, regions, sums outside     | 4    |

## Measuring

```sh
cargo build --release -p logic-grids-trials
target/release/trials speed
```

The clock runs from the puzzle in memory to the verdict, with the translation, the solver and the
checker on one thread. The limit is 10 seconds each. `trials speed 60 loop` gives 60 seconds, and
only takes the puzzles with `loop` in their name. Compare only runs on the same computer, with
nothing else running.

`trials possible` measures something else with the 42 puzzles that have several answers: how long it
takes to know what each place holds in some of them. The goal is that this is known for at least 38
of them within the limit, in a browser.

The goal of the proofs is a verdict within the limit for at least 95% of them in a browser, where
everything is slower, and never a wrong one. There the clock also runs while the file is read, and
on the way to the worker and back:

```sh
target/release/trials list > list.jsonl
npm run build -w @logic-grids/engine
LIST="$PWD/list.jsonl" npm run speed -w @logic-grids/engine
```
