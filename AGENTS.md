# Agent Notes

AI agents write and maintain this project, including its code, tests, documentation, issues,
deployments, and releases; no person reviews the code. Read [README.md](./README.md) and
[CONTRIBUTING.md](./CONTRIBUTING.md) before making changes.

## Scope

[Prototype 22](https://github.com/viell-dev/slop-logic-grids/milestone/22) is a desktop designer for
grid puzzles in `apps/designer/`. [Its plan](./docs/plans/prototype-22.md) says what it has to do
and in which order it is built. [The drawing model](./docs/plans/drawing-model.md) says how places,
marks, grids, strokes and files work. Read both and the issue before you change anything. They count
over every older document and discussion. Where they contradict themselves or do not work in
practice, choose what fits their principles, change them in the same pull request and say so there.
Changes to scope need an owner decision recorded in an issue.

- A puzzle can use mechanics the application has never seen. The designer draws and never judges: no
  puzzle types, no rules it understands, no solver. Opening a document must never execute its
  contents.
- Every drawing tool follows the same rules on every kind of grid. They live in `document/` and
  `strokes/`, once. A tool file with its own idea of erasing or replacing is a defect.
- Only `geometry/<kind>.ts` knows the shape of a cell or looks inside the name of one. Every test of
  geometry, strokes and tools runs on all the grids in `src/testing/kinds.ts`.
- Vue draws the shell. `sheet/` draws the marks, without Vue.
- A tool is finished when help shows it. The rows of help are data that the tool itself carries out.
- The designer works locally with no private dependencies and no hosted service. It is made for a
  desktop with a mouse and a keyboard.
- Files need not stay readable between prototypes yet. Raise the version in `writeFile.ts` with
  every change that an older reader would get wrong.
- Puzzles in this repository are original. Do not add puzzles, screenshots or layouts from other
  people's games and sites, here or in issues and pull requests.
- [Prototype 23](./docs/plans/prototype-23.md) adds the player to the designer. Read its plan and
  the current [milestone](https://github.com/viell-dev/slop-logic-grids/milestone/23) issue before
  changing it. The player compares marks with the saved answer. It never interprets the rules or
  writes to the design. Keep answer tools and comparison in `play/`, with shared drawing behaviour
  in the same modules as the designer.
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

- Builds before the first stable release are SemVer prereleases: `alpha` while features, formats, or
  workflows still change, `beta` once the agreed stable release goal's features are complete, and
  `rc` only for a build intended to become that exact release. Tags have no `v` prefix.
- Before leaving alpha, agree a stable release goal with the repository owner in a `Needs: Owner`
  issue and link it here.
- A person must use a representative candidate before the first stable release, and again before a
  substantial change to the interface or main workflow is published as stable. Track that request in
  an assigned issue; automated checks and agent review do not replace it.
- Publish only the exact commit whose verification succeeded, then check the published site.
