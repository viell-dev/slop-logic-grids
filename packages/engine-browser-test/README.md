# Engine worker browser tests

These tests build a small page around `apps/web/src/engine` with the application's Vite settings,
serve the static output under a URL subpath with `e2e/static-server.mjs`, and drive it in Chromium.
They cover loading the worker and WebAssembly without a development server, the shared fixtures,
answer checks, malformed requests, cancellation before and during a search, and a fresh request
after cancellation.

Run them from the repository root after building the engine:

```sh
npm run build:wasm
npm run test:browser -w @logic-grids/engine-browser-test
```

`npm run test:e2e` runs them after the application's own browser tests.
