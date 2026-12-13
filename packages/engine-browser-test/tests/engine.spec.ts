import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  page.on("request", (request) => {
    // Puzzle data must stay in the browser: only static files from the same origin are fetched.
    expect(new URL(request.url()).origin, request.url()).toBe(origin);
    expect(request.method(), request.url()).toBe("GET");
  });
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto("./");
  await expect(page.locator("#status")).toHaveText("Ready");
});

/** Puts solutions in a fixed order so that search order does not matter. */
const sorted = <T>(items: T[]): T[] =>
  [...items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

test("loads the worker and WebAssembly from the URL subpath", async ({ page }) => {
  const wasm = page.waitForResponse((response) => response.url().endsWith(".wasm"));
  await page.evaluate(() =>
    window.harness.engine.runEngine({ op: "solve", puzzle: window.harness.fixtures["unique.json"] }),
  );
  const response = await wasm;
  expect(response.status()).toBe(200);
  expect(new URL(response.url()).pathname).toMatch(/^\/nested\/engine\/assets\/.+\.wasm$/);
});

for (const name of ["multiple.json", "unique.json", "none.json"] as const) {
  test(`solves ${name} like the shared expectation`, async ({ page }) => {
    const { response, want } = await page.evaluate(async (file) => {
      const { engine, fixtures, expected } = window.harness;
      return {
        response: await engine.runEngine({ op: "solve", puzzle: fixtures[file] }),
        want: expected[file]!,
      };
    }, name);
    expect(response.status).toBe(want.status);
    expect("solutions" in response && sorted(response.solutions)).toEqual(sorted(want.solutions));
  });
}

test("the downloadable shape puzzle needs both side clues for uniqueness", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const puzzle = fixtures["turn-the-corner.logic-grid.json"];
    const full = await engine.runEngine({ op: "solve", puzzle });
    if (full.status !== "unique") return [full.status];
    const check = await engine.runEngine({ op: "check", puzzle, answer: full.solutions[0]! });
    const single = [];
    for (const clue of puzzle.edges) {
      const partial = await engine.runEngine({ op: "solve", puzzle: { ...puzzle, edges: [clue] } });
      single.push(partial.status);
    }
    return [full.status, check.status, ...single];
  });
  expect(results).toEqual(["unique", "valid", "multiple", "multiple"]);
});

test("checks answers separately from analysis", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { engine, fixtures, expected } = window.harness;
    const [first, second] = expected["multiple.json"]!.solutions;
    return Promise.all([
      engine.runEngine({ op: "check", puzzle: fixtures["unique.json"], answer: first! }),
      engine.runEngine({ op: "check", puzzle: fixtures["unique.json"], answer: second! }),
    ]);
  });
  expect(results[0]).toEqual({ status: "valid" });
  expect(results[1].status).toBe("invalid");
});

test("reports malformed requests as errors and keeps working", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const broken = { ...fixtures["unique.json"], width: 9 };
    return [
      await engine.runEngine({ op: "solve", puzzle: broken }),
      await engine.runEngine({ op: "solve", puzzle: fixtures["unique.json"] }),
    ];
  });
  expect(results[0]!.status).toBe("error");
  expect(results[1]!.status).toBe("unique");
});

test("cancels before the worker replies, then runs a fresh request", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures, workers } = window.harness;
    const controller = new AbortController();
    const cancelled = engine.runEngine({ op: "solve", puzzle: fixtures["multiple.json"] }, controller.signal);
    controller.abort();
    const outcome = await cancelled.then(
      (response) => ({ resolved: response.status }),
      (error: unknown) => ({ rejected: (error as Error).name }),
    );
    const terminated = workers.at(-1)!.terminated;
    const fresh = await engine.runEngine({ op: "solve", puzzle: fixtures["unique.json"] });
    return { outcome, terminated, fresh: fresh.status, workerCount: workers.length };
  });
  expect(result.outcome).toEqual({ rejected: "AbortError" });
  expect(result.terminated).toBe(true);
  expect(result.fresh).toBe("unique");
  expect(result.workerCount).toBe(2);
});

test("cancels a running search and a newer request still gets its own answer", async ({ page }) => {
  // Warm the actual module. The next request will reuse this worker. Signal receipt on the same
  // channel as the reply so even a fast search cannot deliver its result before the signal.
  await page.evaluate(() =>
    window.harness.engine.runEngine({ op: "solve", puzzle: window.harness.fixtures["unique.json"] }),
  );
  expect(page.workers()).toHaveLength(1);
  await page.workers()[0]!.evaluate(() => {
    const handle = self.onmessage!;
    self.onmessage = (event) => {
      self.postMessage("search-received");
      return handle.call(self, event);
    };
  });
  const result = await page.evaluate(async () => {
    const { engine, fixtures, slow, workers } = window.harness;
    const staleWorker = workers.at(-1)!;
    const controller = new AbortController();
    const started = performance.now();
    staleWorker.worker.addEventListener("message", (event) => {
      if (event.data === "search-received") controller.abort();
    }, { once: true });
    const stale = engine
      .runEngine({ op: "solve", puzzle: slow, limit: Number.MAX_SAFE_INTEGER }, controller.signal)
      .then(
        (response) => ({ resolved: response.status }),
        (error: unknown) => ({ rejected: (error as Error).name }),
      );
    const outcome = await stale;
    const newer = await engine.runEngine({ op: "solve", puzzle: fixtures["multiple.json"] });
    return {
      stale: outcome,
      staleTerminated: staleWorker.terminated,
      newer: newer.status,
      workerCount: workers.length,
      elapsed: performance.now() - started,
    };
  });
  expect(result.stale).toEqual({ rejected: "AbortError" });
  expect(result.staleTerminated).toBe(true);
  expect(result.newer).toBe("multiple");
  expect(result.workerCount).toBe(2);
  expect(result.elapsed).toBeLessThan(10_000);
});

test("reports a search that exhausts its budget as inconclusive", async ({ page }) => {
  const response = await page.evaluate(() =>
    window.harness.engine.runEngine({ op: "solve", puzzle: window.harness.slow, limit: 10_000 }),
  );
  expect(response).toEqual({ status: "inconclusive", solutions: [] });
});

test("a reply from a superseded request never reaches its caller", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { engine, fixtures } = window.harness;
    const outcomes: string[] = [];
    const first = new AbortController();
    const older = engine
      .runEngine({ op: "solve", puzzle: fixtures["multiple.json"] }, first.signal)
      .then(
        (response) => outcomes.push(`older resolved ${response.status}`),
        (error: unknown) => outcomes.push(`older rejected ${(error as Error).name}`),
      );
    first.abort();
    const newer = engine
      .runEngine({ op: "solve", puzzle: fixtures["unique.json"] })
      .then((response) => outcomes.push(`newer resolved ${response.status}`));
    await Promise.all([older, newer]);
    // Give a terminated worker every chance to deliver a late message.
    await new Promise((resolve) => setTimeout(resolve, 500));
    return outcomes;
  });
  expect(result).toEqual(["older rejected AbortError", "newer resolved unique"]);
});
