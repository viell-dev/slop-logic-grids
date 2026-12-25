# Agent Notes

AI agents write and maintain this project, including its code, tests, documentation, issues,
deployments, and releases; no person reviews the code. Read [README.md](./README.md) and
[CONTRIBUTING.md](./CONTRIBUTING.md) before making changes.

## Scope

Logic Grids is a desktop puzzle player and designer in `apps/designer/`. The first visit opens
Player. Designer's Play tries the current design separately. Read the [designer
plan](./docs/plans/prototype-22.md), [drawing model](./docs/plans/drawing-model.md), [player
plan](./docs/plans/prototype-23.md) and the issue before changing them. They take precedence over
older documents and discussions. Where they contradict themselves or do not work in practice, choose
what fits their principles, change them in the same pull request and say so there. Changes to scope
need an owner decision recorded in an issue.

- A puzzle can use mechanics the application has never seen, and the designer knows no puzzle types.
  Opening a document must never execute its contents.
- Rules are always optional, both the written ones for the player and those for the engine. Drawing,
  saving, sharing, exporting and playing work without either. Nothing may demand them or call a
  puzzle incomplete because they are missing. The [owner
  requires](https://github.com/viell-dev/slop-logic-grids/issues/299) this of the designer.
- Only the Rules view judges a puzzle. Nothing of that shows while an author draws, not even with a
  switch, as the [owner decided](./docs/plans/prototype-26.md#decided-by-the-owner). The website
  must also build, work and pass its tests without the engine, with `VITE_ENGINE=off`. Import the
  engine through `#engine` only.
- `meaning/` turns a drawing into a file for the engine. Which rules there are, what fits into a
  blank and how a rule reads in words come from the engine. Don't make a second list in TypeScript.
- The engine in `crates/` works on rules and never on puzzle types. It reads its own files and knows
  nothing of drawings. A rule is data. Read [how the engine is put together](./docs/plans/engine.md)
  and [what it can say](./docs/plans/prototype-24.md) before changing it. A wrong "exactly one" is
  its worst defect, so every piece of a rule is tested against trying all answers, on squares and on
  triangles.
- The engine can be used without the website. All of it is Rust, in several crates. A thin wrapper
  crate adds a browser, a command line or C. Don't write a part of it in TypeScript, and don't put
  anything about browsers into the crates that it wraps.
- No crate or npm package is published while the project makes prototypes.
- Every drawing tool follows the same rules on every kind of grid. They live in `document/` and
  `strokes/`, once. A tool file with its own idea of erasing or replacing is a defect.
- Only `geometry/<kind>.ts` knows the shape of a cell or looks inside the name of one. Every test of
  geometry, strokes and tools runs on all the grids in `src/testing/kinds.ts`.
- `testing/random/` draws random puzzles and says itself what their marks mean, so that the designer
  is compared with something. It has its own geometry and its own words for every rule, and only
  `judge.ts` in there asks `meaning/` and the engine. Add every new sort of mark that a rule can
  read, and every new ready-made rule, there too.
- Vue draws the shell. `sheet/` draws the marks, without Vue.
- A tool is finished when help shows it. The rows of help are data that the tool itself carries out.
- The designer works locally with no private dependencies and no hosted service. It is made for a
  desktop with a mouse and a keyboard.
- Files need not stay readable between prototypes yet. Raise the version in `writeFile.ts` with
  every change that an older reader would get wrong.
- Puzzles in this repository are original. Do not add puzzles, screenshots or layouts from other
  people's games and sites, here or in issues and pull requests.
- The player compares marks with the saved answer. It never interprets the rules or writes to the
  design. Keep answer tools and comparison in `play/`, with shared drawing behaviour in the same
  modules as the designer.
- Earlier prototypes are reachable by tag only. There is no parity or migration requirement.

## Repository workflow

- Branch from `main` with a short kebab-case name. Require pull requests and passing checks on
  `main` with no bypass. Use **rebase and merge** to keep history linear.
- Every change gets relevant tests and CI, and the author reviews the complete diff after the checks
  pass. Record verification evidence and remaining limits in the pull request.
- Every issue and pull request gets one `Type:` label and at most one `Status:` label.
  `Needs: Owner` marks requests only the repository owner can answer, and `Needs: Human` marks
  requests any suitable person can answer; use at most one, and assign the person asked.
  [.github/labels.json](./.github/labels.json) defines the labels; when it changes, update the
  repository's labels to match.

## Releases

- Prototypes [23](https://github.com/viell-dev/slop-logic-grids/milestone/23),
  [24](https://github.com/viell-dev/slop-logic-grids/milestone/24),
  [25](https://github.com/viell-dev/slop-logic-grids/milestone/25) and
  [26](https://github.com/viell-dev/slop-logic-grids/milestone/26) are local prototypes. They have a
  tag, without a public site or prerelease, as the [owner
  decided](https://github.com/viell-dev/slop-logic-grids/issues/219#issuecomment-7957611078) for
  Prototype 23.
- Builds before the first stable release are SemVer prereleases: `alpha` while features, formats, or
  workflows still change, `beta` once the agreed stable release goal's features are complete, and
  `rc` only for a build intended to become that exact release. Tags have no `v` prefix.
- Before leaving alpha, agree a stable release goal with the repository owner in a `Needs: Owner`
  issue and link it here.
- A person must use a representative candidate before the first stable release, and again before a
  substantial change to the interface or main workflow is published as stable. Track that request in
  an assigned issue; automated checks and agent review do not replace it.
- Publish only the exact commit whose verification succeeded, then verify the published result.
