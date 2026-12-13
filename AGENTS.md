# Agent Notes

AI agents write and maintain this project, including its code, tests, documentation, issues,
deployments, and releases; no person reviews the code. Read [README.md](./README.md) and
[CONTRIBUTING.md](./CONTRIBUTING.md) before making changes.

## Scope

Support authoring, checking, sharing, and playing custom grid-based logic puzzles. Authors should be
able to combine rules without editing application code. The [project
milestones](https://github.com/viell-dev/slop-logic-grids/milestones) group the issues that define
each prototype and its acceptance cases. Record material design decisions in the relevant issue or
pull request. Features outside the project scope need a scope decision recorded in an issue.

- Keep puzzle definitions portable and distinct from play state. Loading a puzzle must never execute
  author-supplied code.
- Give shared boundaries a single identity. Keep adjacency and membership independent of rendering
  coordinates. Fixed clues, submitted answers, and scratch marks have different roles even when
  attached to the same element.
- Count distinct answers using the puzzle's answer variables, including borders where applicable.
  Ignore internal solver labels. Report incomplete searches as inconclusive.
- Keep one Rust implementation of rule semantics for native and browser use. Test both against
  shared files. The editor and player must work without private dependencies or a hosted API.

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
