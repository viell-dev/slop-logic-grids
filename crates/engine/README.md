# Engine

Proves how many answers a puzzle has: none, exactly one, or more. Also names rules that can't hold
together, and tells whether two rules mean the same. When it can't tell, it says why. [How the
engine is put together](../../docs/plans/engine.md) says where it fits.

```rust
use logic_grids_engine::rules::Puzzle;
use logic_grids_engine::{Verdict, prove};

let puzzle = Puzzle::read(text)?;
let started = std::time::Instant::now();
match prove(&puzzle, &|| started.elapsed().as_secs() >= 10) {
    Verdict::None => println!("It has no answer."),
    Verdict::One(answer) => println!("This is the only answer: {answer:?}"),
    Verdict::More(one, other) => println!("Both of these are right: {one:?} {other:?}"),
    Verdict::Unknown { why, .. } => println!("Nobody knows: {why:?}"),
}
```

`judge` tells whether an answer that somebody made is right, also when the rules need choices that
the player never sees. The crates [`rules`](../rules/README.md) and [`solver`](../solver/README.md)
come with this one, as modules. The puzzles in [`puzzles/`](./puzzles/README.md) show what a file
looks like. Test the crate with `cargo test -p logic-grids-engine`.

## What stands where in some answer

`possible` goes through every place that isn't printed, and tells for everything that its layer can
hold whether some answer has it there. So it shows what all answers have in common, and where they
differ. That says more than the two answers of `prove`.

- **It tells what it knows while it works.** Every report stays true, also when it is stopped after
  that. What nobody knows yet is marked as such, so an unfinished search never looks like a result.
- **What can be there was seen** in a whole answer that the checker confirmed. What can't be is
  proven.
- **Two of these at different places needn't go together.** They can come from two answers.
- A place that stays empty in some answer has that as one more possibility.
- If the puzzle has no answer, every place ends with nothing.

## Rules that can't hold together

When a puzzle has no answer, `clash` names a few rules that can't all hold, with the places where
they get in each other's way. Leaving out any of these rules, or even any of these places, would
give the others room. There can be other groups like that in the same puzzle, and it isn't always
the smallest one. What is printed of the solution holds in any case. If it is impossible already, no
rule is named. A rule about areas never names a place, because without an answer there are no areas.

Finding out which rules can be left out takes several proofs. When there is no time for that,
`least` is false, and the rules that are named still can't all hold.

To learn whether one rule can hold at all, make a `claim` of the others.

## Two rules in other words

`compare` tells whether two rules, or two groups of rules, mean the same in a puzzle. It looks for
an answer that obeys one and breaks the other, in both directions.

- **It leaves out all other rules**, unless they are `granted`. Otherwise nothing could ever tell
  two rules apart in a puzzle with only one answer.
- **What is printed of the solution counts**, and can hide a difference. `Puzzle::unprinted` takes
  it away. The JSON call always does.
- **It is only about this grid and these marks.** Two rules can be the same on one board and not on
  another.
- **A hidden layer counts like any other.** Two rules are only the same if they agree on every
  hidden choice.
- When only one direction has an example, the other wording is the stricter one: whoever obeys it
  obeys both.
- A rule compared with none at all tells whether it says anything that the `granted` rules don't.

## Familiar rules in disguise

`recognise` looks for a ready-made rule that means the same as a rule of the author. The same limits
hold: it is only about this puzzle, and no other rule counts.

- **What it names is proven**, just as with `compare`. If several rules mean the same, it names one
  with the usual choices.
- **It only looks among rules about the same things**: the marks, sets, layers and areas that the
  author's rule names. For the numbers in it, it tries those that the rule names, and all that make
  sense in the puzzle.
- **A rule that forbids nothing, or everything, is not familiar.** Otherwise it would be the same as
  any other one that doesn't matter in this puzzle.
- One rule can't be recognised in two rules of the author that only mean it together.

Hundreds of rules can come into question. Most are ruled out by a few answers that the checker sees
in another way than the author's rule does. The solver only compares the rest. That mostly takes
less than a second, also on boards of nine by nine. It can take forever if one has to count to see
that two rules are the same. "One path" and "in one piece, with one more cell than there are lines"
are such a pair. So give it a few seconds, and say nothing when they are over.

## As JSON

The module `json` offers the same with text in and JSON out. The [command](../cli/README.md) and the
[WebAssembly](../wasm/README.md) build pass on what it says.

| Call        | Says                                                                                      |
| ----------- | ----------------------------------------------------------------------------------------- |
| `read`      | `problems`, which is empty if the file can be used, and then also `notes`                 |
| `say`       | `rules` lists a plain sentence for every rule. `areas` has some for the areas, by name    |
| `offer`     | `offers` lists the ready-made rules that can be about something in the puzzle             |
| `build`     | A `rule` in its own words, and its `blocks`                                               |
| `fill`      | `fits` lists what can go into a gap of a rule. `number` tells whether any number can      |
| `prove`     | A `verdict`: `none`, `one` or `more`. `answers` holds what was found, up to two           |
| `possible`  | A `verdict`: `known`. `layers` holds what stands on each place in some answer             |
| `clash`     | A `verdict`: `none` with the `rules` that can't hold together, or `some`                  |
| `check`     | A `verdict`: `right`, `wrong` or `open`. `broken` lists the broken rules, with the places |
| `compare`   | A `verdict`: `same` or `different`. `one` and `other` hold what tells the rules apart     |
| `recognise` | A `verdict`: `same` with an `offer`, the familiar rule, or `different`                    |

- An answer is written like `known` in [the file](../rules/FILE.md):
  `{"digit": {"f:0,0": 3}, "shade": {"f:0,0": true}}`. `check` also takes one without the hidden
  layers and without what is printed. Where it leaves out a yes or no, that is a no. If a number is
  missing that has to be there, `broken` names the `layer` with the `places`. If there are hidden
  layers, `broken` goes by the choices that the answer holds there. It is left out when a hidden
  layer isn't named.
- A broken rule can have `why`, with what is wrong at its first six `places`, in the same order:
  `{"rule": 0, "places": ["cage 1"], "why": [{"text": "They add up to 6, not 10.", "places": []}]}`.
  Its own `places` show where, such as the two cells with the same number. Of a rule about the whole
  puzzle there is one reason. It is `null` where nothing can be told that isn't clear from the
  `places`, and `why` is left out if that is so everywhere.
- An unfinished answer has `null` where nothing is known yet: `{"digit": {"f:0,0": null}}`. As long
  as there are any that the player sees, `check` never says `right`. `broken` lists what is wrong
  already, however the answer goes on. `open` lists the positions of the rules that nobody can tell
  yet, and is the verdict if nothing is wrong so far.
- In what `possible` says, `layers` names every place that isn't printed, by its layer:
  `{"digit": {"f:0,0": {"can": [1, 3], "open": [2]}, "f:1,0": {"can": [null, 2]}}}`. `can` lists
  what stands there in some answer, and `null` stands for an empty place. `open` lists what nobody
  knows yet. A place without `open` is finished, and the verdict is `known` when all of them are.
  Hidden layers are left out. The caller can get the same `layers` while it works.
- `say` also works for unfinished rules. What is missing, or doesn't fit, is written as `___`.
  `parts` holds every sentence again as a list. In that of a ready-made rule, each blank stands on
  its own: `{"blank": "times", "text": "2", "number": true}`. `number` says that any number can go
  in there. If only some things can, `choices` lists them.
- `offer` takes a question with the name of a mark, a set or areas: `{"about": "cage"}`. With
  `"ordered": true` it also lists rules about the order of the cells, as on a line. Without a name,
  it lists rules about what the player enters. Every offer has `use` and `with` as in the file, and
  the `parts` of its sentence. The rules in the file make no difference.
- With an `answer` in the question, finished or not, `offer` puts those first [that it seems to
  mean](../rules/README.md#offering-ready-made-rules), and fills in the numbers that fit. A rule can
  come several times if several choices fit. Each has a `fit`: at how many places the rule is
  `obeyed`, `broken` and still `open`, and the `places` where it is broken. A rule about the whole
  puzzle counts as one place and names none. `elsewhere` tells how often it would be `obeyed` and
  `broken` if the same marks lay in other places. There is no `fit` if nobody could tell.
- `build` takes a question with the position of a rule, `{"rule": 2}`. The rule can be unfinished.
  If it is a ready-made one, `rule` holds the `each` and `must` that it stands for. `blocks` lists
  what the rule consists of, one after the other. Each is one of these:
  - Text, such as `" among "`, or `{"name": "cell A"}` where a place gets a name.
  - A word that can be exchanged, with the `path` to it in the rule:
    `{"path": ["must", 0], "text": "is", "choices": [{"with": "=", "text": "is"}, …]}`. If nothing
    is chosen yet, it has a `gap` instead of the `text`, which says what is missing.
  - A part of the rule, with its `path`. It `is` a `number`, a `truth`, a `place` or `places`, or a
    `value` if it can be a number or a truth. If more lies in it, `parts` lists that. Otherwise it
    has a `number`, or a `text`, maybe with `choices`, or a `gap`. With `"optional": true` nothing
    has to go into the gap. With `"extra": true` the part can be taken out of the list it is in.
    Mostly there is a sentence of `help` with the `parts`. Those of `each` begin with "for every".
- `fill` takes a question with a path as well: `{"rule": 2, "path": ["must", 1]}`. Each of `fits`
  has the `text` on its block, what it stands for in the file as `with`, and mostly a sentence of
  `help`. If it takes in what stands there now, that is `…` in the text. The likeliest come first.
  `of` sorts them into a `name`, a `part` of what stands there now, a `thing` in the puzzle, another
  `piece`, and what is `counted`: a truth in place of a number. If a word on the block can be
  exchanged, `alike` lists what it says then, such as `"___ is more than ___"` with `"___ is ___"`.
  Each has a `text` and a `with`, and an author who searches for one can get it.
- In what `clash` says, each of the `rules` is written like the `broken` ones of `check`:
  `{"rule": 2, "places": ["f:0,0"]}`. `least` tells whether all of them are needed.
- `compare` takes a question with the positions of the rules:
  `{"one": [2], "other": [3, 4], "granted": [0]}`. `granted` can be left out. In what it says, `one`
  is an answer that obeys only the first wording. It is `null` if it is proven that there is none,
  and missing if nobody could tell. `other` is the same for the second wording.
- `recognise` takes a question with the position of a rule, `{"rule": 2}`. The `offer` is written
  like those of `offer`.
- `notes` are about what could be a slip, though nothing is wrong. Each has a `text`. With a `rule`
  and `places` it tells that the rule leaves these out, because they lack a number that others have.
  With `about` it names a layer, mark, set or areas that no rule speaks about. If only the number on
  it is never read, there is the name of the `number` too, which for a mark is that of the mark.
  With only a `rule` it is about a claim that changes nothing.
- Every call can say `problems` instead, if the file or the answer doesn't fit. Each has a `text`.
  In a rule it also has the position of the `rule` and the `path` to the piece. A piece that is
  still missing has `gap`.
- The verdict can also be `stopped`, or `cannot say` with a `text` and the position of the `rule`.
  Neither says anything about the puzzle.

## How a verdict comes about

1. `translate` goes through the rules and turns them into plain conditions for the solver. It uses
   the same meanings of pieces as the checker does. A yes or no is a value that the solver has yet
   to find, or already certain.
2. The solver looks for an answer, and then for one that looks different to the player.
3. The checker, which knows nothing about conditions, looks at every answer that was found.

If the checker refuses an answer, the engine has a mistake, and it panics instead of giving a
verdict. That catches conditions that allow too much. Conditions that forbid too much would hide an
answer, which only tests can find.

## Where things are

| Module                  | Holds                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `prove.rs`              | The verdict, and judging a single answer                                                   |
| `possible.rs`           | What stands on each place in some answer                                                   |
| `clash.rs`              | Which rules can't hold together                                                            |
| `compare.rs`            | Whether two rules mean the same                                                            |
| `recognise.rs`          | Which ready-made rule means the same as a rule of the author                               |
| `translate/open.rs`     | The mode in which a yes or no and a number stand for something that the solver has to find |
| `translate/builder.rs`  | The conditions made so far, and helper values. The same thing is never said twice          |
| `translate/pairs.rs`    | Rules about one or two places. They become lists of the pairs that are forbidden           |
| `translate/webs.rs`     | What hangs together. It uses the solver's fast conditions for areas wherever a rule allows |
| `translate/shapes.rs`   | Comparing the shapes of areas, for which the solver has a condition of its own             |
| `translate/simplify.rs` | Leaves out what nothing needs, and works out what is certain before the search starts      |

## What makes a rule fast or slow

- A rule in other words often becomes the same conditions, so the author's choice of words matters
  little. A test compares some. But a rule that follows from the others can help a slow proof, such
  as "every piece has four cells" when the shapes already say so.
- Areas are fast when a rule asks for their size, for a sum over them, or whether things are in one
  piece. To compare two particular cells, every area has to be named by its first cell, which is
  slower.
- `same shape` is fast when it compares areas, with each other or with a printed shape: the solver
  has its own condition for that. Between two other groups that both depend on the answer, such as
  the shaded cells of two areas, it is only fast enough on boards of about five by five.
- Numbers go up to a billion, one number can have up to 100,000 values, and there can be up to two
  million conditions. A rule that needs more is named in the verdict, and nothing is claimed.
