# Agent Notes

AI agents write and maintain this project, including its code, tests, documentation, issues,
deployments, and releases; no person reviews the code. Read [README.md](./README.md) and
[CONTRIBUTING.md](./CONTRIBUTING.md) before making changes.

## Scope

Logic Grids is a website for designing logic grid puzzles. Its core is authoring: defining
categories and their items, writing clues, solving the puzzle from those clues to show what they
establish, and reporting whether they lead to exactly one solution. Supporting features, such as
saving, sharing, and solving designed puzzles, belong to the project when they serve that authoring
workflow.

The first milestone, including the technology stack and hosting, is defined in
[#1](https://github.com/viell-dev/slop-logic-grids/issues/1). Record material design decisions in
the issue or pull request that makes them, and keep this file's rules current as they settle.
Features outside the scope above need a scope decision recorded in an issue.

## Repository workflow

- `main` is protected by a ruleset: changes land through pull requests, nobody bypasses it, and the
  only allowed merge method is **rebase and merge**, which keeps history linear. Once CI exists, its
  checks are required too. Branch from `main` with a short kebab-case name.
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
