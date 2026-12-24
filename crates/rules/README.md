# Rules

Reads a puzzle with its rules from a file, names everything that doesn't fit, and tells what an
answer breaks. It knows nothing about solving. [How the engine is put
together](../../docs/plans/engine.md) says where it fits, and [The file](./FILE.md) describes the
file and every piece that a rule can be made of.

```rust
use logic_grids_rules::{Answer, Puzzle, check};

let puzzle = Puzzle::read(text)?;
let broken = check(&puzzle, &answer, &|| started.elapsed().as_secs() >= 10)?;
for one in &broken {
    println!("{:?}: {:?}", one.what, one.places);
}
```

`Puzzle::read` fails with a list of problems. Each has a sentence for the author, and the way to the
piece where it is. An unfinished rule has gaps, which are told apart from mistakes. `check` stops
when its last argument returns true. Test the crate with `cargo test -p logic-grids-rules`.

## Rules in plain words

`Sentences::read` says every rule in English, made from its pieces. An author can compare that with
their own words, which the engine never looks at:

> For every dot, the difference between the digit of the first cell at the dot and the digit of the
> last cell at the dot is 1.

- **It works while a rule is unfinished**, so it goes by the file. A gap is written as `___`.
- **Names in the file don't show.** A place is called what it is, such as "the cell". Two that could
  be mistaken for each other become "cell A" and "cell B".
- **The names of layers, marks and sets are the author's**, in the singular. "The cells with star"
  sounds best when the layer is called `star`.
- **It never shortens an opposite that isn't the same.** An empty cell has no digit. So "it is not
  so that the digit is 3" and "the digit is not 3" can differ, and only one of them is right there.
- **The sentence of a ready-made rule tells where its blanks are**, so that they can be changed
  right in there.

## Offering ready-made rules

`Offer::all` lists the ready-made rules that can be about a mark, a set or areas, or about what the
player enters. It fills in what is usual. It goes by what a thing is, and never by what the answer
holds. Whether an answer obeys an offered rule is for `check` to say.

## Where things are

| Module    | Holds                                                                                                |
| --------- | ---------------------------------------------------------------------------------------------------- |
| `form/`   | What a puzzle and its rules are made of, and reading them. Names are looked up once, while reading   |
| `grids/`  | One file for each pattern of cells. Nothing else knows the shape of a cell                           |
| `pieces/` | Every piece of a rule: what it takes, what it gives, its words and its meaning                       |
| `walk/`   | Goes through a rule and works out what it means, in one of several modes. `Reads` is one of them     |
| `ready`   | The [ready-made rules](./READY.md) as data, and filling in their blanks                              |
| `say/`    | Puts a rule into plain words. Each piece brings its own                                              |
| `offer`   | Lists the ready-made rules that can be about something                                               |
| `check/`  | The mode of the checker, and `every_answer`, which tries everything and is the yardstick for solving |

A mode says what a yes or no and a number are, and how to work with them. For the checker they are
plain values. The `engine` crate has a mode where they stand for something that the solver has yet
to find.

## Adding a piece

1. Write it once, with its words, in a file of `pieces/`, and add it to the list in `pieces.rs`. Its
   meaning only uses what a mode offers, so that the checker and the solver can't drift apart. A new
   ability goes into every mode.
2. Work out by hand what it gives on the board in `tests/cases/mod.rs`, and add that. A test fails
   until every piece is there.
3. Describe it in [The file](./FILE.md). A test looks for its name there.
4. Let the [random rules](../trials/README.md#how-the-puzzles-are-made) use it. A test there looks
   for it too.

## Limits

A file can come from anyone, so reading it stays cheap. A grid has up to 10,000 cells, a layer up to
1,000 different numbers, and a number goes up to a million. Pieces can lie 40 deep in each other,
and 60 deep when rules ask about each other in a chain. Whoever works a rule out goes as deep as
that, and a thread with little room for it, as in a browser, must not run out. When numbers get too
large for 64 bits, `check` says so and claims nothing.

## Adding a ready-made rule

1. Add it to `src/ready.json`: a sentence, its blanks, and the rule. Whatever has a sensible answer
   in most puzzles gets a `usual` one. If it only holds on one kind of grid, it names that as its
   `grid`.
2. Say it once more in other words, in `tests/engine/ready.json` of the engine. A test compares the
   two. Take a board that is large enough for the odd cases.
3. Add it to [the page](./READY.md). A test fails until it is there.

A file only holds the name and what was filled in. So once files are out there, what a name means
and what is usual never change. A better rule gets a new name.
