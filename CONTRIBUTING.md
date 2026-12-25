# Contributing

Start with the [project milestones](https://github.com/viell-dev/slop-logic-grids/milestones).
Discuss features outside the active milestone and major dependencies in an issue before implementing
them.

## Repository setup

Use the Node.js version in [.nvmrc](./.nvmrc), and install [rustup](https://rustup.rs) for the
[engine](./docs/plans/engine.md). The toolchain file selects Rust and the WebAssembly target. Run
commands from the repository root. The application in [`apps/designer/`](./apps/designer/) opens in
**Player** on the first visit. Use the switch at the top left to draw in **Designer**.

```sh
npm ci --ignore-scripts
npm run dev
```

Vite builds the engine first. That takes about a minute the first time.

### Without the engine

Set the environment variable `VITE_ENGINE` to `off` to leave the engine out of the website. Then you
need no Rust. The Rules view only lists what was drawn. Set it for the build and for the tests,
which skip what asks the engine. CI does the same without Rust.

## Verification

The browser tests run against the production build, so build before you test.

```sh
npm run check:md
npm run typecheck
npm run build
npm exec -- playwright install chromium
npm test
npm run test:e2e
```

CI also runs a selection in Firefox. After building, set the environment variable
`DESIGNER_EXTRA_BROWSERS` to `1` and run the following commands. The full suite includes tests that
need Chromium's debugging or clipboard controls.

```sh
npm exec -- playwright install firefox
npm run test:e2e -- --project=firefox layouts.spec.ts keptGames.spec.ts openToPlay.spec.ts notes.spec.ts player-proof.spec.ts painting.spec.ts meaning.spec.ts building.spec.ts journeys.spec.ts survey.spec.ts correcting.spec.ts
```

Where browser tests fail in CI, the summary of the run offers a file `failed-…` for two weeks. It
has a picture and a trace of each failure. Show a trace with `npx playwright show-trace trace.zip`.

Run `npm run format:md` to format the Markdown files in the root, `docs/`, `crates/` and
`packages/`. Review the resulting diff.

### Engine

These commands test the crates.

```sh
cargo test --locked
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
```

A change to how the engine works also needs the [long tests](./crates/trials/README.md). The engine
as [WebAssembly](./packages/engine/README.md) has tests in Node.js and in two browsers:

```sh
npm exec -- playwright install chromium firefox
npm run test:engine
```

### Random drawings

A test draws small random puzzles with every sort of mark that a rule can read. It adds rules to
them as an author would, and compares the verdict with trying every answer. Every change gets a few
hundred. A change to how marks are read, in `apps/designer/src/meaning/` or the answer tools, needs
more of them. This takes 100 of each sort on each kind of grid, beginning with the number 5000:

```sh
npm run drawings -- 100 5000
```

A drawing with a wrong verdict is printed with its number. The same number gives the same drawing
again, as long as nobody changes how they are made.

### Where things are

The [plan](./docs/plans/prototype-22.md#11-code) says what belongs in which folder of
`apps/designer/src/`. Tests of geometry, strokes and tools run on every grid in
`src/testing/kinds.ts`, so adding a kind there tests it. Browser tests are in `apps/designer/e2e/`
and use real pointer and key events. They draw the sixteen proof puzzles of Prototype 22 from New,
and the six exercises of its plan. Each of these has a script in `apps/designer/examples/` that
finds its one solution and compares End with it.

### Speed

`npm run speed` fills grids of 50 × 50 and 100 × 100 cells with marks and measures how long one
pointer move, one step of zoom, one undo and one step of a pull keep the browser busy. Build first
and leave the computer alone while it runs. It fails above [the limits of the
plan](./docs/plans/drawing-model.md#measuring). It is not part of the checks, because shared
computers are too uneven for it. Run it when you change how the sheet is drawn, and put the numbers
in the pull request.

### Files

[`docs/plans/example-design.json`](./docs/plans/example-design.json) holds every kind of mark on
every kind of place, exactly as **Save** writes it, and a test compares the two. Files need not stay
readable between prototypes yet. The [drawing model](./docs/plans/drawing-model.md#1-the-design)
lists the versions the reader accepts. Raise the version with every change that an older reader
would get wrong.

### Earlier prototypes

Every finished prototype has a tag, such as
[`0.0.0-prototype.21`](https://github.com/viell-dev/slop-logic-grids/tree/0.0.0-prototype.21) with
the previous designer and
[`0.0.0-prototype.20`](https://github.com/viell-dev/slop-logic-grids/tree/0.0.0-prototype.20) with a
rule engine and a player. Their code is not kept on `main`. Check out the tag to run one and follow
the README found there.

## Packages

Package names are provisional. Keep `"private": true` in the root and every npm workspace package,
and `publish = false` in every crate. The MIT source is public. The build produces static files for
local use. Prototype 23 has no public site, GitHub release or registry package. Check name
availability on npm before choosing public package names.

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
