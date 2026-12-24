# Ready-made rules

A rule in [the file](./FILE.md) can use one of these instead of its own `each` and `must`. `with`
says what goes into the blanks:

```json
{ "use": "in order", "with": { "digit": "digit", "line": ["given", "thermometer"] } }
```

- **A blank takes** the name of a layer, mark, set or areas, or a tree that gives places or a
  number. Such a tree can't use the names from inside of the rule.
- **A blank can be left out** if something is usual there. Of several choices, the first one is
  usual.
- **Clues can be left out.** Where a rule reads a number that is written on items, an item without
  that number has no clue, and the rule says nothing about it.
- **A layer of names** is one whose numbers only stand for something, such as symbols or colours.
- **Everything else works as for other rules.** It can have a `text`, a `name` or a `claim`, and
  others can ask where it holds.
- **They are made of the same pieces** as any other rule. If none of them fits, write your own.

## Numbers

| Name                     | What it says                                                                                  | Blanks                                                                                                                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no repeats`             | No **digit** repeats in a **group**.                                                          | `digit`: a layer of numbers or names on the cells<br>`group`: places that have cells, usually `["lines","any"]`                                                                                      |
| `no repeats nearby`      | Two cells that touch **touch** never have the same **digit**.                                 | `digit`: a layer of numbers or names on the cells<br>`touch`: how they touch: `by side or corner` or `by side`                                                                                       |
| `add up`                 | The **digit**s in a **group** add up to its **sum**.                                          | `digit`: a layer of numbers on the cells<br>`group`: items that have cells<br>`sum`: a number that is written on the items                                                                           |
| `multiply`               | The **digit**s in a **group** multiplied give its **product**.                                | `digit`: a layer of numbers on the cells<br>`group`: items that have cells<br>`product`: a number that is written on the items                                                                       |
| `add up around`          | The number on a **clue** is the sum of the **digit**s around it.                              | `clue`: a mark with numbers on the sides or corners<br>`digit`: a layer of numbers on the cells                                                                                                      |
| `all the same`           | The **digit**s in a **group** are all the same.                                               | `digit`: a layer of numbers or names on the cells<br>`group`: places that have cells                                                                                                                 |
| `never three alike`      | Three cells next to each other in a line never have the same **digit**.                       | `digit`: a layer of numbers or names on the cells                                                                                                                                                    |
| `as often as`            | In every **group**, **digit** **one** is there as often as **other**.                         | `group`: places that have cells, usually `["lines","any"]`<br>`digit`: a layer of numbers on the cells<br>`one`: a number, usually `0`<br>`other`: a number, usually `1`                             |
| `start is the sum`       | The number at the start of a **line** is the sum of the **digit**s after it.                  | `digit`: a layer of numbers on the cells<br>`line`: lines that begin with several cells                                                                                                              |
| `first is the sum`       | The first **digit** on a **line** is the sum of the others.                                   | `digit`: a layer of numbers on the cells<br>`line`: items that have cells in order                                                                                                                   |
| `in order`               | The **digit**s along a **line** **rise**.                                                     | `digit`: a layer of numbers on the cells<br>`line`: items that have cells in order<br>`rise`: what they do: `rise` or `never fall`                                                                   |
| `points to`              | Every **sign** points to the **smaller** of its two **digit**s.                               | `sign`: items of two cells in order<br>`smaller`: which one: `smaller` or `larger`<br>`digit`: a layer of numbers on the cells                                                                       |
| `far apart`              | Two **digit**s that follow each other on a **line** are at least **far** apart.               | `digit`: a layer of numbers on the cells<br>`line`: items that have cells in order<br>`far`: a number, usually `5`                                                                                   |
| `between the ends`       | The **digit**s on a **line** lie between the two at its ends.                                 | `digit`: a layer of numbers on the cells<br>`line`: items that have cells in order                                                                                                                   |
| `same both ways`         | The **digit**s on a **line** read the same in both directions.                                | `digit`: a layer of numbers or names on the cells<br>`line`: items that have cells in order                                                                                                          |
| `without a gap`          | The **digit**s in a **group** follow each other without a gap or repeat, in any order.        | `digit`: a layer of numbers on the cells<br>`group`: places that have cells                                                                                                                          |
| `differ by`              | **where** there is a **dot** between two cells, their **digit**s differ by **difference**.    | `where`: whether it can be so elsewhere too: `where` or `exactly where`<br>`dot`: a mark on the sides<br>`digit`: a layer of numbers on the cells<br>`difference`: a number, usually `1`             |
| `at least apart`         | Where there is a **dot** between two cells, their **digit**s are at least **far** apart.      | `dot`: a mark on the sides<br>`digit`: a layer of numbers on the cells<br>`far`: a number, usually `2`                                                                                               |
| `so many times`          | **where** there is a **dot** between two cells, one **digit** is **times** times the other.   | `where`: whether it can be so elsewhere too: `where` or `exactly where`<br>`dot`: a mark on the sides<br>`digit`: a layer of numbers on the cells<br>`times`: a number, usually `2`                  |
| `two add up`             | **where** there is a **dot** between two cells, their **digit**s add up to **sum**.           | `where`: whether it can be so elsewhere too: `where` or `exactly where`<br>`dot`: a mark on the sides<br>`digit`: a layer of numbers on the cells<br>`sum`: a number                                 |
| `even or odd`            | Every **place** has an **even** **digit**.                                                    | `place`: cells<br>`even`: which numbers: `even` or `odd`<br>`digit`: a layer of numbers on the cells                                                                                                 |
| `visible from the start` | The **number** of a **line** is how many of its **digit**s are larger than all before them.   | `number`: a number that is written on the items<br>`line`: items that have cells in order<br>`digit`: a layer of numbers on the cells                                                                |
| `sum between`            | The **sum** of a **line** is the sum of its **digit**s between the **one** and the **other**. | `sum`: a number that is written on the items<br>`line`: items that have cells in order<br>`digit`: a layer of numbers on the cells<br>`one`: a number, usually `1`<br>`other`: a number, usually `9` |

**Lines that begin with several cells** are items of a set, such as arrows with room for two digits
in their ring. `cells` are those of the line in order, and `number of start cells` is how many of
the first ones hold the number together. Its digits are read as they stand on the page, from left to
right and from the top down, whichever way the line goes. This is an arrow for "12" in the first two
cells of a row, and one for a single digit:

```json
[
  { "cells": ["f:0,0", "f:1,0", "f:2,0", "f:3,0"], "number of start cells": 2 },
  { "cells": ["f:0,2", "f:1,2", "f:2,2"], "number of start cells": 1 }
]
```

## Shading

| Name                        | What it says                                                                                                            | Blanks                                                                                                                                             |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `never touch`               | Two cells with **star** never touch **touch**.                                                                          | `star`: a layer of yes or no on the cells<br>`touch`: how they touch: `by side` or `by side or corner`                                             |
| `in one piece`              | The cells **which** **star** are in one piece.                                                                          | `which`: which cells: `with` or `without`<br>`star`: a layer of yes or no on the cells                                                             |
| `never all around a corner` | The cells around a corner never all **have** **star**.                                                                  | `have`: which cells: `have` or `lack`<br>`star`: a layer of yes or no on the cells                                                                 |
| `count around`              | The number on a **clue** is how many cells that touch it **touch** have **star**.                                       | `clue`: a mark with numbers on the cells<br>`touch`: how they touch: `by side or corner` or `by side`<br>`star`: a layer of yes or no on the cells |
| `count beside`              | The number on a **clue** is how many of the cells around it have **star**.                                              | `clue`: a mark with numbers on the sides or corners<br>`star`: a layer of yes or no on the cells                                                   |
| `count in it`               | The **number** of a **group** is how many of its cells have **star**.                                                   | `number`: a number that is written on the items<br>`group`: items that have cells<br>`star`: a layer of yes or no on the cells                     |
| `so many in each`           | In every **group**, the number of cells with **star** is **number**.                                                    | `group`: places that have cells, usually `["lines","any"]`<br>`star`: a layer of yes or no on the cells<br>`number`: a number, usually `1`         |
| `cells in sight`            | The number on a **clue** is how many cells it sees along the lines, with its own. A cell with **star** blocks the view. | `clue`: a mark with numbers on the cells<br>`star`: a layer of yes or no on the cells                                                              |
| `runs`                      | Every **clue** is the length of a run of cells with **star**, in order along its line.                                  | `clue`: clues in order along a line<br>`star`: a layer of yes or no on the cells                                                                   |
| `coloured runs`             | Every **clue** is the length of a run of its **colour**, in order along its line.                                       | `clue`: coloured clues in order along a line<br>`colour`: a layer of numbers or names on the cells                                                 |
| `none in it`                | No cell of a **group** has **star**.                                                                                    | `group`: items without a number<br>`star`: a layer of yes or no on the cells                                                                       |
| `nothing in it`             | No cell of a **group** has a **colour**.                                                                                | `group`: items without a number<br>`colour`: a layer that can leave cells empty                                                                    |

**Clues in order along a line** are items of a set, one for every number that is printed beside a
line. `cells` are those of the line, seen from the clue. `number` is how long the run is,
`run number` says that it is the first, second or later run on the line, and `number of runs` is how
many there are. Coloured clues also have a `clue colour`, the number of that colour in the layer.
This is the clue "2 1" for a line with four cells, and a clue for a line without any run:

```json
[
  { "cells": ["f:0,0", "f:1,0", "f:2,0", "f:3,0"], "number": 2, "run number": 1, "number of runs": 2 },
  { "cells": ["f:0,0", "f:1,0", "f:2,0", "f:3,0"], "number": 1, "run number": 2, "number of runs": 2 },
  { "cells": ["f:0,1", "f:1,1", "f:2,1", "f:3,1"], "number": 0, "run number": 0, "number of runs": 0 }
]
```

Runs of different colours can touch. Between two runs of the same colour, there is a gap. A clue
whose `number` or `clue colour` is `null` stands for a run of any length or colour. About a line
without a clue, neither rule says anything. If it has no run, `none in it` or `nothing in it` says
so.

## Lines

| Name                    | What it says                                                                        | Blanks                                                                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `one loop`              | The **line** is one loop from cell to cell.                                         | `line`: a layer of yes or no on the inner sides                                                                                                                                |
| `one loop around cells` | The **line** is one loop along the sides of cells.                                  | `line`: a layer of yes or no on the sides                                                                                                                                      |
| `one path`              | The **line** is one path from cell to cell, with two ends.                          | `line`: a layer of yes or no on the inner sides                                                                                                                                |
| `passes`                | The **line** **passes** **place**.                                                  | `line`: a layer of yes or no on the inner sides<br>`passes`: whether it does: `passes through every` or `never passes through a`<br>`place`: cells, usually `["every","cell"]` |
| `turns or not`          | The **line** **turns** every **place**.                                             | `line`: a layer of yes or no on the inner sides<br>`turns`: what it does there: `turns at` or `goes straight through`<br>`place`: cells                                        |
| `turns beside`          | The **line** **turns** the cells before and after every **place**.                  | `line`: a layer of yes or no on the inner sides<br>`turns`: what it does there: `turns in at least one of` or `goes straight through both of`<br>`place`: cells                |
| `never uses`            | The **line** never uses a side with a **cross**.                                    | `line`: a layer of yes or no on any sides<br>`cross`: a mark on the sides                                                                                                      |
| `count the sides`       | The number on a **clue** is how many of its sides the **line** uses.                | `clue`: a mark with numbers on the cells<br>`line`: a layer of yes or no on the sides                                                                                          |
| `ends at`               | The **line** ends at every **place**.                                               | `line`: a layer of yes or no on the inner sides<br>`place`: cells                                                                                                              |
| `count the visits`      | The **number** of a **group** is how many of its cells the **line** passes through. | `number`: a number that is written on the items<br>`group`: items that have cells<br>`line`: a layer of yes or no on the inner sides                                           |

## Areas and marks

| Name                        | What it says                                                                      | Blanks                                                                                                                                                                                                             |
| --------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `size of the area`          | The number on a **clue** is how many cells are in its **room**.                   | `clue`: a mark with numbers on the cells<br>`room`: areas                                                                                                                                                          |
| `shape of the area`         | Every **clue** shows the shape of its **room**, which may be **how**.             | `clue`: a mark with a shape on the cells<br>`room`: areas<br>`how`: how the shape may lie: `turned or flipped` or `turned` or `moved`                                                                              |
| `shapes on both sides`      | Every **dot** lies between two **room**s that **have**, however they are **how**. | `dot`: a mark on the sides<br>`room`: areas<br>`have`: what it says about them: `have the same shape` or `have different shapes`<br>`how`: what doesn't change a shape: `turned or flipped` or `turned` or `moved` |
| `rectangles`                | Every **room** is a rectangle.                                                    | `room`: areas                                                                                                                                                                                                      |
| `every size`                | The number of cells in every **group** is **size**.                               | `group`: places that have cells<br>`size`: a number                                                                                                                                                                |
| `one in each`               | There is exactly one **clue** in every **group**.                                 | `clue`: a mark on the cells, or a layer of numbers<br>`group`: places that have cells, usually `["lines","any"]`                                                                                                   |
| `neighbours differ in size` | Two **room**s with the same number of cells never share a side.                   | `room`: areas                                                                                                                                                                                                      |

`rectangles` can only be used on a grid of squares.
