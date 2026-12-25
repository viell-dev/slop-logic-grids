# The file

A puzzle and its rules are one JSON file. It holds nothing but data, and it can be saved while a
rule is unfinished.

```json
{
  "version": 1,
  "grid": { "kind": "square", "wide": 4, "high": 4 },
  "layers": { "digit": { "on": "cell", "from": 1, "to": 3, "empty": true } },
  "marks": { "dot": { "on": "side", "at": ["e:0,1,N", "e:3,2,W"] } },
  "known": { "digit": { "f:1,0": 2 } },
  "rules": [
    {
      "text": "A dot lies between two digits that differ by one.",
      "each": ["s", ["given", "dot"]],
      "must": ["=", 1, ["apart",
        ["value", "digit", ["first", ["at", "s", "cell"]]],
        ["value", "digit", ["last", ["at", "s", "cell"]]]]]
    }
  ]
}
```

| Part     | Holds                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------- |
| `grid`   | The `kind` of cells, and which of them there are                                                  |
| `layers` | What the solution consists of. The player enters it, except for hidden layers                     |
| `marks`  | Things printed on places, with or without a number, such as dots and clues                        |
| `sets`   | Printed groups of places, such as cages, thermometers, or the row that an outside clue belongs to |
| `areas`  | Groups of cells that depend on the answer, such as those between the walls that the player draws  |
| `known`  | What is printed of the solution already, by layer and place                                       |
| `rules`  | A list of rules                                                                                   |

Anything else at the top, such as a `title`, is ignored. Further down, it gets a message. Layers,
marks, sets and areas have names, and no two of them share one. Places have
[names](#names-of-places), such as `f:1,0` for a cell, `e:1,0,W` for a side and `v:1,0` for a
corner.

## What is on the board

**A grid** is `square`, `triangle` or `hexagon`. It is a board of the usual form with `wide` and
`high`, or a list `cells` of stretches `[line, first, last]`. The usual form of triangles is one
large triangle, or its lowest rows. That of hexagons is a large hexagon with `wide` cells in its
middle row. With `levels`, there are so many of these boards, each right below the one before. `cut`
names cells that are missing.

**A layer** says where it lies with `on`: on every `cell`, `side`, `corner`, `inner side` or
`inner corner`, once for the whole `puzzle`, or on each of some marks or items, as
`{ "given": "dot" }`. It holds yes or no, unless it says which numbers: `from` and `to`, or a list
`values`. If the numbers only stand for something, as with symbols, colours or letters, there are
`names` instead, such as `["sun", "moon"]`: the first one is 1, and so on. With `"empty": true` a
place may stay without a number. `"hidden": true` is for something that the rules need and nobody
enters, such as which tent belongs to which tree. Answers that differ only there count as one.

**A mark** lies `on` a cell, side or corner. `at` lists the places, or gives a number for each. A
mark can also show a `shape`, as a list of stretches like the `cells` of a grid. Only the form of
these cells matters, so they needn't be on the board.

**A set** is a list of items. An item has its places in order as `cells`, `sides`, `corners` or
`directions`, or several of these, and any numbers under names of their own, such as `"sum": 12`, or
`null` as long as there is none. A rule of your own that reads a number has to leave out the items
without it, as with `["where", "x", ["given", "cage"], ["has", "sum", "x"]]`.

**Areas** say which neighbours belong together, with at most one of these:

- `walls`: those without a wall between them. It names a layer of yes or no on the inner sides. A
  wall that ends inside of an area is an error, also when no rule asks about the areas.
- `same`: those with the same value, as `["c", tree]`. The tree gives the value of the cell `c`.
- `join`: the two cells of a side for which something holds, as `["s", tree]`.

`of` says which cells lie in areas at all, as `["c", tree]`. All of them do without it.

### Names of places

| Place  | `square`             | `triangle`                      | `hexagon`                         | Between two levels |
| ------ | -------------------- | ------------------------------- | --------------------------------- | ------------------ |
| Cell   | `f:1,0`              | `f:1,0,L`, `f:1,0,R`            | `f:1,0`                           |                    |
| Side   | `e:1,0,N`, `e:1,0,W` | `e:1,0,N`, `e:1,0,W`, `e:1,0,E` | `e:1,0,W`, `e:1,0,NW`, `e:1,0,NE` | `e:1,0,U/1`        |
| Corner | `v:1,0`              | `v:1,0`                         | `v:1,0,N`, `v:1,0,S`              |                    |

Squares and triangles are named as [in the designer](../../docs/plans/drawing-model.md#2-places).

- **Squares** count columns, then rows. `N` is the side above a cell, and `W` the one to its left.
- **Hexagons** stand on a corner. They count steps to the right, then steps down to the right. A
  cell names its left side `W` and the upper two `NW` and `NE`. `N` is its top corner, and `S` its
  bottom one. The other sides and corners have their names from its neighbours.
- **Items** are called like their set, with their position in it, as `cage 1`. A layer on the whole
  puzzle has the one place `the puzzle`.
- **On several levels** a name ends with the level, as `f:1,0/2`. The top one is 0. The side to the
  cell above is `U`, so `e:1,0,U/2` lies between `f:1,0/1` and `f:1,0/2`. It has no corners.

Cells form lines, and there is a direction for each way along them:

| Grid                     | Lines                                  | Directions                                                        |
| ------------------------ | -------------------------------------- | ----------------------------------------------------------------- |
| `square`                 | `row`, `column`                        | `right`, `left`, `down`, `up`                                     |
| `triangle`, `hexagon`    | `row`, `falling strip`, `rising strip` | `right`, `left`, `down right`, `up left`, `up right`, `down left` |
| With more than one level | `pillar` as well                       | `below` and `above` as well                                       |

Cells on two levels touch only when one is right above the other. Shapes are turned and flipped
within their levels, so a pillar never has the same shape as a row.

## Rules

| Part    | Holds                                                                                  |
| ------- | -------------------------------------------------------------------------------------- |
| `text`  | What the player reads, in any language. The engine never looks at it                   |
| `each`  | For which places the rule is said, as `["c", places]`. The rule calls each of them `c` |
| `must`  | What has to hold                                                                       |
| `name`  | What other rules call it                                                               |
| `claim` | With `true` it doesn't have to hold. Other rules can ask where it does                 |

Instead of `each` and `must`, a rule can `use` the name of a [ready-made rule](./READY.md), and fill
in its blanks `with` something.

What holds is written as a tree: `[piece, ...parts]`. A part is another tree, a number, `true` or
`false`, the name of a place, or `null` where something is still missing. If a piece can do without
the part, `null` is the same as leaving it out.

A place is never taken for another kind of place, and a number never for a yes or no. The other way
around works: a yes counts as 1, and a no as 0.

**A number can be missing**, as in an empty cell. It isn't a zero. Whatever is calculated from it is
missing too, and no comparison with it holds, not even "is not". A place can be missing as well, as
the first of no places. Nothing holds there, and it has no number.

**`first` and `last` take a list that doesn't depend on the answer.** For any other list, such as
the shaded cells of a row, say `["where", "x", places, ["=", 1, ["position", "x", places]]]`
instead. That is a list of one place.

### Places

A list of places keeps its order, also when the answer decides which places are in it. The cells of
a board come row by row, each from left to right. The sides and corners at a cell go around it
clockwise, and so do the cells at a corner. On squares they begin with the upper side and the upper
left corner or cell. The sides to the cells above and below come last.

| Piece                                       | Gives                                                                               |
| ------------------------------------------- | ----------------------------------------------------------------------------------- |
| `["every", kind]`                           | Every `cell`, `side`, `corner`, `inner side`, `inner corner` or `direction`         |
| `["lines", family]`                         | The lines of a family, such as `row`, or of `any`                                   |
| `["given", name]`                           | The places of a mark, or the items of a set                                         |
| `["at", place, kind]`                       | The places at a place, or those of a line, an item or an area                       |
| `["at", cell, "cell", how]`                 | The cells that touch a cell `by side`, `by side or corner` or `only by corner`      |
| `["where", "x", places, holds]`             | Those for which something holds                                                     |
| `["areas", name]`                           | Every area, once                                                                    |
| `["area", name, cell]`                      | The cells in the area of a cell                                                     |
| `["about", rule]`                           | What another rule speaks about                                                      |
| `["first", places]`, `["last", places]`     | One place                                                                           |
| `["before", place, places]`, `["after", …]` | The part of a list on one side of a place                                           |
| `["while", "x", places, holds]`             | The first places, as long as something holds                                        |
| `["direction", name]`                       | A direction, such as `right`                                                        |
| `["ray", cell, direction, kind]`            | What one passes when looking from a cell: every `cell` or `side`, the nearest first |
| `["reach", "a", "b", places, holds, how]`   | Everything reached from some places by steps from `a` to `b`                        |
| `["opposite", place, around]`               | What lies straight across a cell, side or corner                                    |

A line runs straight on through a cell when it takes two opposite sides. Nothing lies opposite
across a triangle, or across a corner where three hexagons meet. Hexagons also never touch only by a
corner. A rule that asks for any of this gets a message.

There is no piece for a run of equal cells. It begins at a cell that differs from the one before it,
and goes on while the cells are the same. A line goes on behind a hole in the grid, and a run
doesn't, so a rule also has to ask whether two cells touch.

### Numbers

| Piece                                            | Gives                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| `["value", name, place]`                         | What a layer holds there, or the number of a mark or an item       |
| `["count", "x", places, holds]`                  | How many places there are. What has to hold can be left out        |
| `["sum", "x", places, number]`                   | The sum of a number over places                                    |
| `["product", "x", places, number]`               | Their product                                                      |
| `["least", "x", places, number]`, `["most", …]`  | The smallest or largest                                            |
| `["different", "x", places, number]`             | How many different numbers there are                               |
| `["digits", "x", places, number]`                | The digits from 0 to 9, read as one number                         |
| `["+", a, b, …]`, `["-", a, b]`, `["*", a, b]`   | Plus, minus, times                                                 |
| `["apart", a, b]`                                | How far two numbers are apart                                      |
| `["whole", a, b]`, `["rest", a, b]`              | How often `b` goes into `a`, and what is left. `b` has to be fixed |
| `["either", holds, a, b]`                        | `a` if something holds, and `b` otherwise                          |
| `["position", place, places]`                    | The position in a list, from 1                                     |
| `["steps", "a", "b", places, holds, place, how]` | The fewest steps from some places to another one                   |

Along a path, `steps` counts from 0 at its start. A number that is carried along a path is a layer
of its own, with a rule about neighbours, of which one is a step further than the other.

### Yes or no

| Piece                                         | Holds when                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------------- |
| `=`, `!=`, `<`, `<=`, `>`, `>=`               | Two numbers compare like that. `=` and `!=` also compare two yes or no          |
| `["and", a, b, …]`, `["or", …]`, `["not", a]` | As the word says                                                                |
| `["if", a, b]`                                | `b` holds, or `a` doesn't                                                       |
| `["all", "x", places, holds]`, `["some", …]`  | Something holds for every place, or for at least one                            |
| `["distinct", "x", places, number]`           | No two numbers are the same, and none is missing                                |
| `["has", name, place]`                        | There is a number of that layer or on that item, or that mark                   |
| `["in", place, places]`                       | A place is one of those                                                         |
| `["connected", "x", places, holds, how]`      | The places for which something holds are in one piece, or there are none        |
| `["same shape", places, places, how]`         | Two groups of cells look the same when `moved`, `turned` or `turned or flipped` |
| `["shape on", places, mark, how]`             | A group of cells looks like the shape on that mark, in the same three ways      |
| `["holds", rule, place]`                      | Another rule holds for that place, or at all if it is about the whole puzzle    |

There is no piece for a loop. It is a line in one piece where two sides or none meet at every
corner.

`how` says in which way places touch each other. Cells touch `by side`, unless it says
`by side or corner`. Corners touch `along a side`. Sides can touch in two ways, so a rule has to say
which: `at a corner`, as a line that runs around cells, or `at a cell`, as a line that runs from
cell to cell.
