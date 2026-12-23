# Prototype 24 · Prove that a puzzle has one solution

An author can't easily tell whether a puzzle has exactly one solution. The program could prove it,
or show a second solution, if it understood the rules. This is the plan for an engine that does.

## What the engine does

It reads a file with a puzzle and its rules, and answers two questions.

- **Check:** does this answer obey the rules? If not, which rule is broken, and where?
- **Prove:** how many answers are there? It says **none**, **exactly one**, **more than one**, with
  two answers that differ, or **couldn't tell** in the time it was given. The last one is never
  shown as a proof.

Two answers count as different only if a player would see the difference. Things that the rules need
but nobody enters, such as which tent belongs to which tree, don't count.

**How "exactly one" is proven:** the engine finds an answer. Then it searches again, for an answer
that differs from it in at least one thing that the player enters. Only when that search has ruled
out every possibility is the verdict "exactly one". If it is cut short, the verdict is "couldn't
tell".

### An example

This puzzle was made for this plan. It has 4 by 4 cells.

1. Every row and every column has one shaded cell. The other cells hold 1, 2 and 3, each once in
   every row and column.
2. All unshaded cells are connected through their sides.
3. A dot lies between two digits. Their sum is three times their difference.

```text
.   2   .   .
●
.   .   .   .

.   .   . ● .

.   .   .   .
```

It mixes digits, shading and a rule about the whole board, and it has exactly one answer. Without
rule 2 it would have twelve. Rule 3 is a familiar rule in disguise: one digit is twice the other.
Trying every board and asking a solver give the same results, with rule 3 in either wording.

<details>
<summary>The answer</summary>

```text
1 2 3 ■
2 ■ 1 3
■ 3 2 1
3 1 ■ 2
```

</details>

## Decided by the owner

On 22 December 2026 the owner changed the scope, which until then said "no rules it understands, no
solver". Prototype 22 left rules to reconsider ["after authors can draw and players can
play"](./prototype-22.md#16-left-out-and-when-to-reconsider), which is now the case.

- The next goal is to prove that a puzzle has exactly one solution.
- The engine works on rules, not on puzzle types. Authors mix rules as they please, and making many
  rules work together is the main goal.
- It isn't limited to what the designer can draw today. Triangle grids count from the start, and
  nothing may rule out other shapes or more dimensions.
- Prototype 24 is the engine alone, working from files. The panel in the designer is Prototype 25.
- When no existing solver fits, we may take one whose licence allows it, or merge two, and build our
  own on top.
- Hints, scripted rules, help from AI and changes to the player wait.

On 23 December they [agreed to this plan](https://github.com/viell-dev/slop-logic-grids/issues/259),
and decided for Prototype 25 that the panel tells an author when their rule could be a familiar one
in disguise.

Drawing, sharing and playing a puzzle never need a rule. That stays as it is.

## How it works

### 1. A rule is a sentence and a small tree

The sentence is what the player reads. The tree says the same thing in pieces that the engine knows,
such as "every", "the neighbours of", "the sum of", "is connected" and "not".

**The engine only follows the tree and never reads the sentence.** The author chooses the pieces, so
their own words can be in any language. This is rule 3, almost as it will be stored:

```json
{
  "text": "The sum of the two digits at a dot is three times their difference.",
  "each": ["s", ["given", "dot"]],
  "must": ["=",
    ["sum", "x", ["at", "s", "cell"], ["value", "digit", "x"]],
    ["*", 3, ["-",
      ["most", "x", ["at", "s", "cell"], ["value", "digit", "x"]],
      ["least", "x", ["at", "s", "cell"], ["value", "digit", "x"]]]]]
}
```

- **Ready-made rules are made of the same pieces.** They have a name and blanks to fill in, such as
  which marks they read. The file keeps that name and what was filled in, so that a panel can open
  the rule again later. The engine contains no code for a single puzzle type.
- **Every result can be used by another rule.** "Exactly one of these clues is wrong" counts clues
  that fail. "This digit is the size of its area" uses a count as a digit.
- **A rule can be unfinished.** An empty gap can be saved. The engine then names the gap, and proves
  nothing until it is filled in.
- **A rule is data.** It is never run as a program.

I compared two independent designs for this. Both could state the same known puzzles and the same
difficult mixtures. Then an agent that had designed neither used both for rules that neither had
seen. The plan follows the one with shorter rules, which knows a cell from a side and can say so
when they are mixed up. What it couldn't state needs one idea from the other: a general way to say
"everything that can be reached from here", for cells, sides, corners and crossings alike.

### 2. The grid is data too

A grid supplies its places, what touches what, its lines, and its turns and mirror images. No rule
and no solver code knows the shape of a cell. A rule can ask for something that a grid doesn't have,
such as "straight on" in a triangle. The engine then says so and does not guess.

### 3. Checking and solving stay apart

Both read the same stored rules, but the checker works out by itself whether an answer obeys them.
Every answer that the solver finds goes through the checker.

Some rules need a hidden choice, such as who belongs to whom. All rules must then agree on the same
choice, or the checker would accept an impossible answer. The solver hands its choice over with its
answer. For an answer that a person made, the checker asks the solver for one. A check that couldn't
be finished is never reported as a wrong answer.

### 4. The solver starts from BatSat

[BatSat](https://github.com/c-cube/batsat) is a small solver in Rust with an MIT licence. It
searches for a combination of yes and no that obeys a list of conditions. On top of it come our own
methods for what puzzles need: connected cells, loops, areas, and sums. They exist as a trial that
has given no wrong answer so far, on squares and on triangles.

The choice was close. [Pumpkin](https://github.com/ConSol-Lab/Pumpkin) was well ahead on freely
mixed rules until BatSat got arithmetic of its own. Now they are about equal there, BatSat is much
faster on some large boards, and its core is about an eighth of the size to look after. The rest of
the engine only knows a short list of plain conditions that both solvers already read, so Pumpkin
stays the reserve.

How a rule is turned into such conditions matters as much as the solver. "No digit repeats in an
area" can compare every pair of cells, or count each digit once per area. In one puzzle that made
the difference between 223,000 conditions and 5,400. The engine chooses such forms by itself, and
authors never see them.

It runs in the browser, away from the page, with a limit for time and memory, and can be stopped at
any moment. Nothing is sent anywhere.

## The same rule in other words

Authors like to disguise a familiar rule, as in the example. This is what the engine does about it:

- **The verdict doesn't depend on the wording.** The engine follows the stored pieces and never has
  to recognise a rule.
- **For rules about two digits, speed hardly does either.** The engine tries such a rule on every
  pair first and keeps the pairs that work. After that, both wordings are the same list.
- **It can compare two rules.** It looks for an answer that obeys one and breaks the other, in both
  directions. If there is none, they mean the same in that puzzle. If there is one, it shows it.
- **It never swaps an author's rule silently.** Later, the panel tells the author what their rule
  amounts to. The player isn't told, because finding out is part of the puzzle.

Some rules only look the same. "Neighbours on the line differ by at least 5" sounds like "one is
below 5 and one is above 5", but 6 and 2 obey only the second. Others depend on the grid. "Every
block of 2 by 2 cells holds four different digits" means "no digit repeats a king's move away" in a
Sudoku. In a single row there is no such block, so there it means nothing. A comparison is therefore
always about one grid. For rules about the whole board, it can also end in "couldn't tell".

## How we know that it is right

A wrong "exactly one" is the worst thing this engine can do, so most of the work goes into
preventing it.

- **Every piece is tested on tiny boards by trying all answers.** The checker, the solver and the
  verdict must match what that count says, on squares and on triangles. That includes searches that
  are cut short.
- **Every ready-made rule is said in two ways, and compared.** In the trials this found what the
  first test could not. Four rules that together should mean "one loop" also accepted a figure 8.
  The checker and the solver agreed, because both followed the same incomplete rule.
- **A second, unrelated solver judges mixtures** that a program puts together at random. It is used
  in tests only.
- **Known traps get a message.** An empty cell is not a zero. A side is not a cell. A name can't
  mean two things.
- **Existing puzzles by other people are used as tests outside this repository.** Everything in here
  is original.

## Steps

Each step is an issue of [the milestone](https://github.com/viell-dev/slop-logic-grids/milestone/24)
and ends with something that runs. The first goes through all parts at once, so that no part gets
polished before the whole works.

1. **From file to proof.** Three small puzzles: the example above, one on triangles, and one where a
   rule uses the result of another and needs a hidden choice. With all four verdicts, in Node and in
   a browser. The list of puzzles for measuring speed is fixed here, before anyone tunes for it.
2. **Numbers, lines and counting.** All pieces for digits, comparisons, "not" and "exactly one of",
   with the tests on tiny boards and the second solver.
3. **What hangs together.** Connected cells, loops, areas and what can be reached. Fast where a rule
   only requires it, general where another rule uses the result.
4. **Order and shapes.** Runs along a line, what is seen from outside, the order of a path, and
   areas that are copies of each other.
5. **Ready-made rules.** Names, blanks, sentences and messages, and comparing two rules.
6. **The proof.** The evidence below, a report, and a tag.

The code goes into `packages/`. The form of a rule, the grids and the checker are in TypeScript,
like the rest, and the solver is in Rust. The app doesn't depend on either yet.

## Code

| Folder             | Holds                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/rules/`  | The form of a rule and its messages, the grids, the checker, the translation to plain conditions, the ready-made rules, and the verdict. TypeScript |
| `packages/solver/` | The solver: BatSat with our own methods. Rust, built to WebAssembly, and a small module that loads it                                               |

- Only a file in `grids/` knows the shape of a cell. Every test of a piece runs on all grids that it
  makes sense on.
- A piece is written once: what it takes, what it means, and its words. The checker and the
  translation walk the same tree with it.
- The rules package hands the solver a list of plain conditions, and knows nothing else about it. A
  test can put another solver in its place.
- BatSat stays an ordinary dependency until something needs a change in it.
- Rust is only needed to work on the solver. The designer builds without it.

## Finished when

| Goal                            | Evidence                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Its verdicts are right          | On tiny boards, for every piece and every ready-made rule, the verdict matches the number of answers found by trying them all. On generated mixtures of ordinary size, the second solver never disagrees                                                                                                                                                                               |
| Rules mix freely                | At least 16 new original puzzles, each with another combination in which one rule uses the result of another. Together they cover "not", hidden choices, paths, areas, loops, shading and digits. In each, leaving out any one rule changes the number of answers                                                                                                                      |
| It handles what we already have | The original puzzles in `apps/designer/examples` whose scripts prove one solution are written as rules, and the engine agrees with the scripts                                                                                                                                                                                                                                         |
| It knows no puzzle types        | An agent that didn't build it writes the rules of a random sample of existing puzzles that nobody has used before. At least 90% fit: every rule is stated without a new piece, right and wrong boards are told apart, and the verdict is the expected one. The report says what the rest would need                                                                                    |
| It isn't about squares          | The same rules work on squares and triangles wherever they make sense, and some on hexagons and on a grid with layers. Only the grid files know a shape                                                                                                                                                                                                                                |
| It is quick enough              | The fixed list holds mixed puzzles of the sizes that people publish, such as Sudoku mixtures of 9 by 9 and shading or loops of 20 by 20. At least 95% get their verdict within 10 seconds in a browser, counting everything from reading the file. The rest end in "couldn't tell" when their time or memory is used up. It can be stopped at any point, and the page keeps responding |
| It says what is wrong           | Every known trap, every empty gap, and every rule that doesn't fit its grid gives a message. It names the rule, the piece of the rule and, where there is one, the place on the grid                                                                                                                                                                                                   |

Agents can test all of this. The owner's part is to look at the result.

## What could go wrong

- **Size.** "Couldn't tell" will be a real answer. In the trials, 12 kinds of freely mixed puzzles
  of ordinary size, such as a 9 by 9 Sudoku with hidden areas, got their verdict within 10 seconds
  in about 95% of cases. The hardest took 20 seconds, and one still had no verdict after 30. Larger
  puzzles of the hardest kinds will be out of reach. Simpler rules worked on boards of about 1,000
  cells.
- **The trials used puzzles made by programs,** and known types. Authors will think of rules that
  are slow in ways nobody has seen yet.
- **The proof rests on tests.** Anyone can check a second answer. That there is none has to be
  believed, which is why it gets so many tests.
- **The sentence and the tree can say different things.** The engine proves what the tree says, and
  can't notice that the author's words say something else. It can put the tree into a plain sentence
  of its own, for the author to compare with theirs.
- **No author has written rules this way yet.** Whether the pieces make sense to people shows only
  with the panel, so their form may still change in Prototype 25.

## Outside this prototype

- Hints, scripted rules, help from AI and any change to the designer or the player.
- Reading the rules out of the author's text. The author says what they mean, later in a panel.
- Rules about several answers at once ("both digits must stay possible here"), puzzles in stages
  where one answer supplies the next puzzle's clues, and fractions. Each is possible later without
  starting over.

## After it: the panel in Prototype 25

A sketch, to show what the engine is for. The author picks a ready-made rule, and clicks the marks
and cells that it is about. The sentence appears in the rules. **Prove** shows the verdict, and for
"more than one" the two answers with their differences lit up. A few authors will take a rule apart
or build their own.
