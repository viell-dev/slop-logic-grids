# Agent Notes

AI agents write and maintain this project, including its code, tests, documentation, issues,
deployments, and releases; no person reviews the code. Read [README.md](./README.md) and
[CONTRIBUTING.md](./CONTRIBUTING.md) before making changes.

## Scope

[Prototype 21](https://github.com/viell-dev/slop-logic-grids/milestone/21) starts over with a
desktop drawing application in `apps/designer/`. Make inventing and revising a grid puzzle
comfortable. Use [the editing evaluation](https://github.com/viell-dev/slop-logic-grids/issues/66)
to judge progress. Record material decisions on the relevant issue or pull request. Changes to scope
need an owner decision recorded in an issue.

The next work is planned in [Prototype 22](./docs/plans/prototype-22.md), a new designer, and
[Prototype 23](./docs/plans/prototype-23.md), its player. Read the plan and the issue before
starting on either. Everything else in this section describes Prototype 21 and is rewritten with the
first slice of Prototype 22. Where the two differ, the plan counts for new work.

- A puzzle can use mechanics the application has never seen. Give authors control of placement,
  appearance, written instructions and the start and end drawings. Never require a particular
  alphabet, puzzle type or rule interpretation. Opening a document must never execute its contents.
- Use grid geometry to help authors draw. Keep marks separately editable when they overlap. The
  first cell or traced edge starts an eraser only if its color matches the chosen ink. Retracing a
  border erases those edges. Backing up while painting cells restores the previous fills. Respect
  normal text editing and input method composition. Select moves labels. Leaving a text field
  finishes the edit without starting another one.
- Keep the alignment lattice independent of the visible cells. Grid shape and spacing are shared
  across both drawings. Keep their marks independent and preserve coordinates when the grid changes.
- Keep the file envelope independent of grid geometry. Each grid kind owns its addresses, adjacency,
  placement and mark validation. Keep square-specific assumptions out of the shared format so that
  triangular, hexagonal and higher-dimensional grids can use different coordinates and layers.
- The designer works locally with no private dependencies, solver or hosted service. Prioritize
  desktop use. The previous application in `apps/web/`, its engine, formats and tests are
  references. Evaluate ideas on their merits. There is no parity or migration requirement.
- Develop the player after the editing workflow is satisfactory. Begin with the written rules and
  compare a submission to the author's supplied solution. Visual rule building, lightweight coding,
  automated solving and uniqueness checks are later, optional work.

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
