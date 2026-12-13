# Contributing

Start with the [prototype tracker](https://github.com/viell-dev/slop-logic-grids/issues/1). Discuss
features outside the milestone and major dependencies in an issue before implementing them.

## Repository setup

Use the Node.js version in [.nvmrc](./.nvmrc) and run the checks from the repository root.

```sh
npm ci --ignore-scripts
npm run check:md
```

Run `npm run format:md` to format the root Markdown files. Review the resulting diff. The repository
currently contains project guidance and these checks. There is no application to run yet.

The npm workspace reserves `apps/` for the Vue, TypeScript, and Vite application and `packages/` for
shared modules such as the Effect Schema document decoder. Add the Cargo workspace with the first
Rust engine crate under `crates/`. Run WebAssembly in a worker. Keep shared example files in
`fixtures/` so changes to a rule can be checked in both runtimes in one pull request.

## Pull requests

Use a task branch from `main` and submit a pull request. CI must pass before merge. Review the whole
diff for correctness, accessibility, privacy, and agreement with the documentation. The author
reviews every change after verification; request an independent review when complexity or
sensitivity warrants it.

Every issue and pull request uses one `Type:` label and at most one `Status:` label. `Needs: Owner`
and `Needs: Human` identify required action and are mutually exclusive. The catalog is
[.github/labels.json](./.github/labels.json).

Agent-authored issues, pull requests, and reviews must prominently disclose the authoring and
submitting agent, model and harness, and the owner's actual review status. Use an
`Assisted-by: <model> via <harness>` commit trailer for agent work.

Contributions are provided under the MIT License, unless explicitly stated otherwise. Keep
third-party license notices when incorporating existing work.
