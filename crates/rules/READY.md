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
- **Everything else works as for other rules.** It can have a `text`, a `name` or a `claim`, and
  others can ask where it holds.
- **They are made of the same pieces** as any other rule. If none of them fits, write your own.

## Numbers

| Name                     | What it says                                                                                  | Blanks                                                                                                                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no repeats`             | No **digit** repeats in a **group**.                                                          | `digit`: a layer of numbers on the cells<br>`group`: places that have cells, usually `["lines","any"]`                                                                                               |
| `no repeats nearby`      | Two cells that touch **touch** never have the same **digit**.                                 | `digit`: a layer of numbers on the cells<br>`touch`: how they touch: `by side or corner` or `by side`                                                                                                |
| `add up`                 | The **digit**s in a **group** add up to its **sum**.                                          | `digit`: a layer of numbers on the cells<br>`group`: items that have cells<br>`sum`: a number that is written on the items                                                                           |
| `first is the sum`       | The first **digit** on a **line** is the sum of the others.                                   | `digit`: a layer of numbers on the cells<br>`line`: items that have cells in order                                                                                                                   |
| `in order`               | The **digit**s along a **line** **rise**.                                                     | `digit`: a layer of numbers on the cells<br>`line`: items that have cells in order<br>`rise`: what they do: `rise` or `never fall`                                                                   |
| `far apart`              | Two **digit**s that follow each other on a **line** are at least **far** apart.               | `digit`: a layer of numbers on the cells<br>`line`: items that have cells in order<br>`far`: a number, usually `5`                                                                                   |
| `between the ends`       | The **digit**s on a **line** lie between the two at its ends.                                 | `digit`: a layer of numbers on the cells<br>`line`: items that have cells in order                                                                                                                   |
| `same both ways`         | The **digit**s on a **line** read the same in both directions.                                | `digit`: a layer of numbers on the cells<br>`line`: items that have cells in order                                                                                                                   |
| `without a gap`          | The **digit**s in a **group** follow each other without a gap or repeat, in any order.        | `digit`: a layer of numbers on the cells<br>`group`: places that have cells                                                                                                                          |
| `differ by`              | **where** there is a **dot** between two cells, their **digit**s differ by **difference**.    | `where`: whether it can be so elsewhere too: `where` or `exactly where`<br>`dot`: a mark on the sides<br>`digit`: a layer of numbers on the cells<br>`difference`: a number, usually `1`             |
| `so many times`          | **where** there is a **dot** between two cells, one **digit** is **times** times the other.   | `where`: whether it can be so elsewhere too: `where` or `exactly where`<br>`dot`: a mark on the sides<br>`digit`: a layer of numbers on the cells<br>`times`: a number, usually `2`                  |
| `two add up`             | **where** there is a **dot** between two cells, their **digit**s add up to **sum**.           | `where`: whether it can be so elsewhere too: `where` or `exactly where`<br>`dot`: a mark on the sides<br>`digit`: a layer of numbers on the cells<br>`sum`: a number                                 |
| `even or odd`            | Every **place** has an **even** **digit**.                                                    | `place`: cells<br>`even`: which numbers: `even` or `odd`<br>`digit`: a layer of numbers on the cells                                                                                                 |
| `visible from the start` | The **number** of a **line** is how many of its **digit**s are larger than all before them.   | `number`: a number that is written on the items<br>`line`: items that have cells in order<br>`digit`: a layer of numbers on the cells                                                                |
| `sum between`            | The **sum** of a **line** is the sum of its **digit**s between the **one** and the **other**. | `sum`: a number that is written on the items<br>`line`: items that have cells in order<br>`digit`: a layer of numbers on the cells<br>`one`: a number, usually `1`<br>`other`: a number, usually `9` |

## Shading

| Name                        | What it says                                                                                                            | Blanks                                                                                                                                             |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `never touch`               | Two cells with **star** never touch **touch**.                                                                          | `star`: a layer of yes or no on the cells<br>`touch`: how they touch: `by side` or `by side or corner`                                             |
| `in one piece`              | The cells **which** **star** are in one piece.                                                                          | `which`: which cells: `with` or `without`<br>`star`: a layer of yes or no on the cells                                                             |
| `never all around a corner` | The cells around a corner never all **have** **star**.                                                                  | `have`: which cells: `have` or `lack`<br>`star`: a layer of yes or no on the cells                                                                 |
| `count around`              | The number on a **clue** is how many cells that touch it **touch** have **star**.                                       | `clue`: a mark with numbers on the cells<br>`touch`: how they touch: `by side or corner` or `by side`<br>`star`: a layer of yes or no on the cells |
| `count in it`               | The **number** of a **group** is how many of its cells have **star**.                                                   | `number`: a number that is written on the items<br>`group`: items that have cells<br>`star`: a layer of yes or no on the cells                     |
| `so many in each`           | In every **group**, the number of cells with **star** is **number**.                                                    | `group`: places that have cells, usually `["lines","any"]`<br>`star`: a layer of yes or no on the cells<br>`number`: a number, usually `1`         |
| `cells in sight`            | The number on a **clue** is how many cells it sees along the lines, with its own. A cell with **star** blocks the view. | `clue`: a mark with numbers on the cells<br>`star`: a layer of yes or no on the cells                                                              |

## Lines

| Name                    | What it says                                               | Blanks                                                                                                                                                                         |
| ----------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `one loop`              | The **line** is one loop from cell to cell.                | `line`: a layer of yes or no on the inner sides                                                                                                                                |
| `one loop around cells` | The **line** is one loop along the sides of cells.         | `line`: a layer of yes or no on the sides                                                                                                                                      |
| `one path`              | The **line** is one path from cell to cell, with two ends. | `line`: a layer of yes or no on the inner sides                                                                                                                                |
| `passes`                | The **line** **passes** **place**.                         | `line`: a layer of yes or no on the inner sides<br>`passes`: whether it does: `passes through every` or `never passes through a`<br>`place`: cells, usually `["every","cell"]` |
| `turns or not`          | The **line** **turns** every **place**.                    | `line`: a layer of yes or no on the inner sides<br>`turns`: what it does there: `turns at` or `goes straight through`<br>`place`: cells                                        |

## Areas and marks

| Name                        | What it says                                                    | Blanks                                                                                                           |
| --------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `size of the area`          | The number on a **clue** is how many cells are in its **room**. | `clue`: a mark with numbers on the cells<br>`room`: areas                                                        |
| `every size`                | The number of cells in every **group** is **size**.             | `group`: places that have cells<br>`size`: a number                                                              |
| `one in each`               | There is exactly one **clue** in every **group**.               | `clue`: a mark on the cells, or a layer of numbers<br>`group`: places that have cells, usually `["lines","any"]` |
| `neighbours differ in size` | Two **room**s with the same number of cells never share a side. | `room`: areas                                                                                                    |
