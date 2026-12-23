# Puzzles

Every puzzle here is original and has exactly one answer, which the tests of the engine prove. Most
files also hold it, under `answer`. The engine doesn't look at it there. Places that hold a no are
left out.

- The three puzzles beside this file are small, and show what [a file](../../rules/FILE.md) looks
  like.
- `examples/` holds puzzles of [the designer](../../../apps/designer/examples) as rules. A script
  beside each of those proves in its own way that it has one answer. The engine has to come to the
  same one.
- `mixed/` holds puzzles that each mix rules in another way. In each of them, one rule uses what
  comes out of another. Without any one of its rules, a puzzle has more than one answer.

| Puzzle               | What it mixes                                                                           |
| -------------------- | --------------------------------------------------------------------------------------- |
| `count-off`          | A path, digits that are counted along it, cages, and sums beside the grid               |
| `crooked-lines`      | Digits, lines of which one lies, and a rule about the ends of only the others           |
| `dancers`            | Shading, hidden pairs of a shaded and an unshaded cell, digits that add up alike        |
| `fair-islands`       | Connected shading, and islands as large as the difference of their two numbers          |
| `gentle-bends`       | A loop on hexagons, and flowers wherever it doesn't go                                  |
| `heavy-guests`       | Areas by equal digits, and guests who count twice in the size of their area             |
| `inside-is-true`     | A loop, shading inside it, and numbers that are only right inside                       |
| `lamps-in-triangles` | Areas of triangles between walls, one lamp in each, and sizes that differ from the next |
| `never-alike`        | Areas of four cells, their shapes, and sums of digits that are even                     |
| `one-or-the-other`   | Digits, stars, and two rules of which exactly one holds in every row                    |
| `passport`           | A loop that visits every region once, and how long it stays in each                     |
| `ponds`              | A loop, ponds wherever it doesn't go, and numbers that count its turns                  |
| `queens-in-the-hive` | Digits on hexagons, and queens whose digit counts twice                                 |
| `shade-that-counts`  | Shading, digits that count it, and shading that depends on the digit                    |
| `three-floors`       | Digits and lamps on three levels, where a lamp's digit is larger than those below it    |
| `trail-of-numbers`   | A path, its order, and groups of two among the cells that it leaves out                 |
| `two-lies`           | Stars, and numbers of which exactly two are wrong                                       |
