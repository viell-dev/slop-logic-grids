# Contributing

Start with the [project milestones](https://github.com/viell-dev/slop-logic-grids/milestones).
Discuss features outside the active milestone and major dependencies in an issue before implementing
them.

## Repository setup

Use the Node.js version in [.nvmrc](./.nvmrc) and Rust through rustup. Run commands from the
repository root. The [toolchain file](./rust-toolchain.toml) selects the compiler, components, and
WebAssembly target.

```sh
npm ci --ignore-scripts
npm run dev
```

## Verification

The editor and the Rust engine share puzzle files in `fixtures/`. When changing a rule, cover its
behavior in both runtimes. Run the production build before testing the browser workflow.

```sh
npm run check:md
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
npm run typecheck
npm run build
npm exec -- playwright install chromium
npm test
npm run test:e2e
```

Run `npm run format:md` to format the root, package, and fixture Markdown files. Review the
resulting diff.

## Packages

Package names are provisional. Keep `"private": true` in the root and every npm workspace package.
Use `publish = false` for every Cargo package. The MIT source is public and the site is distributed
as static files. No registry publication is part of the prototype. Check name availability on npm
and crates.io before choosing public package names. The site's branding can be decided separately.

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
