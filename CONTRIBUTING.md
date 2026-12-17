# Contributing

Start with the [project milestones](https://github.com/viell-dev/slop-logic-grids/milestones).
Discuss features outside the active milestone and major dependencies in an issue before implementing
them.

## Repository setup

Use the Node.js version in [.nvmrc](./.nvmrc). Run commands from the repository root. The [desktop
designer](./apps/designer/) is the active application.

```sh
npm ci --ignore-scripts
npm run dev
```

## Verification

Run the production build before testing the browser workflow. Exercise drawing with actual pointer
gestures. Check the result of correcting a stroke and the contents of the reopened file. Record
editing friction separately from automated results in the [evaluation
issue](https://github.com/viell-dev/slop-logic-grids/issues/66).

```sh
npm run check:md
npm run typecheck
npm run build
npm exec -- playwright install chromium
npm test
npm run test:e2e
```

Run `npm run format:md` to format the Markdown files in the root and in `docs/`. Review the
resulting diff.

### Earlier prototypes

Every finished prototype has a tag, such as
[`0.0.0-prototype.20`](https://github.com/viell-dev/slop-logic-grids/tree/0.0.0-prototype.20) with
its rule engine and player. Their code is not kept on `main`. Check out the tag to run one and
follow the README found there.

## Packages

Package names are provisional. Keep `"private": true` in the root and every npm workspace package.
The MIT source is public and the site is distributed as static files. No registry publication is
part of the prototype. Check name availability on npm before choosing public package names. The
site's branding can be decided separately.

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
