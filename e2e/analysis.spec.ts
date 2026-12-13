import { expect, test, type Page, type Route } from "@playwright/test";
import { analysisStatus, analyze, makeUniqueFromExample, openApp } from "./helpers";

/**
 * Holds every WebAssembly download until released, so a search is reliably still in flight while
 * the test edits the puzzle or cancels. The engine fetches its module when a worker starts work.
 */
async function gateEngine(page: Page): Promise<{ release: () => void; requested: Promise<void> }> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let markRequested!: () => void;
  const requested = new Promise<void>((resolve) => {
    markRequested = resolve;
  });
  await page.route("**/*.wasm", async (route: Route) => {
    markRequested();
    await released;
    await route.continue();
  });
  return { release, requested };
}

test("the engine loads from the static build under a URL subpath without other origins", async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? "").origin;
  const basePath = new URL(baseURL ?? "").pathname;
  const foreign: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["blob:", "data:"].includes(url.protocol) && url.origin !== origin) foreign.push(request.url());
  });
  const wasm = page.waitForResponse((response) => response.url().endsWith(".wasm"));
  await openApp(page);
  await analyze(page, "multiple");
  const response = await wasm;
  expect(response.status()).toBe(200);
  expect(new URL(response.url()).pathname.startsWith(basePath)).toBe(true);
  expect(response.headers()["content-type"]).toContain("application/wasm");
  expect(foreign).toEqual([]);
});

test("an edit during analysis discards the late result", async ({ page }) => {
  const gate = await gateEngine(page);
  await openApp(page);

  await page.getByTestId("analyze").click();
  await gate.requested;
  await expect(analysisStatus(page)).toContainText("Searching for answers");

  // The example has two answers; the edit makes it unique while the first search is held.
  await makeUniqueFromExample(page);
  await expect(analysisStatus(page)).toContainText("The puzzle changed");
  gate.release();

  // Give a stale reply every chance to arrive; it must never replace the outdated notice.
  await page.waitForTimeout(1_500);
  await expect(analysisStatus(page)).toContainText("The puzzle changed");
  await expect(page.locator("[data-verdict='multiple']")).toHaveCount(0);
  await expect(page.getByTestId("differences")).toHaveCount(0);

  await analyze(page, "unique");
});

test("a cancelled analysis reaches no conclusion and can be run again", async ({ page }) => {
  const gate = await gateEngine(page);
  await openApp(page);

  await page.getByTestId("analyze").click();
  await gate.requested;
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(analysisStatus(page)).toContainText("Analysis cancelled");
  gate.release();
  await page.waitForTimeout(1_000);
  await expect(analysisStatus(page)).toContainText("Analysis cancelled");
  await expect(page.locator("[data-verdict='multiple']")).toHaveCount(0);

  await analyze(page, "multiple");
});
