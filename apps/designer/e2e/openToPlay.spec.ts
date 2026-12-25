import { readFileSync } from "node:fs";
import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { VERSION, writeDesign } from "../src/document/writeFile";
import { expect, test } from "./designer";
import { fill, text } from "./marks";

const example = (name: string) => readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8");

test("the first visit opens Player, the last mode sticks and a direct address wins", async ({ page }, info) => {
  // This fresh page has never opened the designer fixture or set a mode.
  await page.goto("./");
  const player = page.getByRole("button", { name: "Player", exact: true });
  const designer = page.getByRole("button", { name: "Designer", exact: true });
  await expect(player).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Choose a file…" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("first.png") });
  await designer.click();
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeVisible();
  await page.goto("./");
  await expect(designer).toHaveAttribute("aria-pressed", "true");
  await page.goto("./?play");
  await expect(player).toHaveAttribute("aria-pressed", "true");
  await page.goto("./?design");
  await expect(designer).toHaveAttribute("aria-pressed", "true");
  await player.click();
  await page.goto("./");
  await expect(player).toHaveAttribute("aria-pressed", "true");
});

test("the switch works without a saved preference or a puzzle to take across", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } });
  });
  await page.goto("./");
  await page.getByRole("button", { name: "Designer", exact: true }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Check", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Player", exact: true }).click();
  await expect(page.getByText("Puzzles you open to play will appear here.")).toBeVisible();
  await expect(page.getByRole("application", { name: "Sheet" })).toHaveCount(0);
});

test("the same file has separate histories in Player and the designer's Play", async ({ designer, page }, info) => {
  const { button, sheet } = designer;
  const design = newDesign({ kind: "square", columns: 3, rows: 1 });
  design.title = "In order";
  design.rules = "Write the first two letters together.";
  design.end.set("text|g1/f:0,0", text("AB"));
  design.end.set("text|g1/f:2,0", text("Working"));
  design.play = { leftOut: ["text|g1/f:2,0"] };
  const file = writeDesign(design);
  await button("Player").click();
  await expect(page.getByText("Puzzles you open to play will appear here.")).toBeVisible();
  await designer.chooseFile(file);
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Alt+x");
  await page.keyboard.press("Alt+p");
  await button("Show me").click();
  await expect(page.getByRole("region", { name: "Help" })).toBeVisible();
  await designer.expectMarks([]);
  expect(await page.content()).not.toContain("Working");
  await expect(page.locator("body")).not.toContainText("Working");
  await expect(page.locator(".drawings, .studio:not(.player), a")).toHaveCount(0);
  await button("Check").click();
  await expect(page.locator(".result")).toContainText("It may be unfinished.");
  await expect(page.locator(".result")).not.toContainText("end state");
  await page.keyboard.press("Tab");
  await page.keyboard.type("AB");
  await button("Check").click();
  await expect(page.getByText("Solved!")).toBeVisible();

  await button("Designer").click();
  await expect(sheet).toBeVisible();
  await button("Open").click();
  await expect(page.getByRole("dialog")).toContainText("Nothing yet");
  await designer.chooseFile(file);
  await expect(designer.message()).toContainText("Opened");
  await button("End").click();
  await expect(sheet).toContainText("Working");
  await page.getByLabel("Title", { exact: true }).fill("Changed");
  await page.keyboard.press("Enter");
  await page.screenshot({ path: info.outputPath("designer.png") });
  await button("Play").click();
  await expect(button("Designer")).toHaveAttribute("aria-pressed", "true");
  await expect(sheet).not.toContainText("AB");
  await expect(button("Undo")).toBeDisabled();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("B");
  await button("Player").click();
  await expect(sheet).toContainText("AB");
  await expect(page.locator("body")).not.toContainText("Working");
  await expect(button("End")).toHaveCount(0);
  await button("Undo").click();
  await expect(sheet).toHaveText("A");
  await button("Designer").click();
  await expect(sheet).toHaveText("B");
  await button("Start").click();
  expect(readDesign((await designer.save()).text).title).toBe("Changed");
  await button("Player").click();
  await page.reload();
  await expect(sheet).toHaveText("A");
  await page.keyboard.press("Control+o");
  await expect(page.getByRole("listitem").locator("strong")).toHaveText(["In order"]);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveText("A");
  await button("Redo").click();
  await expect(sheet).toHaveText("AB");
  await button("Designer").click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Changed");
  await button("Play").click();
  await expect(sheet).toHaveText("B");
});

test("a puzzle without any rules, written or for the engine, is drawn, saved, opened and solved", async ({ designer, page }) => {
  const { button, sheet } = designer;
  await designer.create("Squares", { Columns: 3, Rows: 1 });
  await button("End").click();
  await designer.tool("Text").click();
  await designer.drag([[0.5, 0.5]]);
  await page.keyboard.type("7");
  // A look at Rules asks for nothing, and leaves nothing behind.
  await button("Rules").click();
  await expect(page.getByRole("button", { name: "Write the rules…" })).toBeVisible();
  await button("End").click();
  const { text: file } = await designer.save();
  const { rules, meaning } = readDesign(file);
  expect({ rules, meaning }).toEqual({ rules: "", meaning: undefined });

  const solve = async () => {
    await expect(page.getByRole("complementary", { name: "Puzzle" })).toContainText("This puzzle comes without written rules.");
    await expect(sheet).toHaveText("");
    await designer.drag([[0.5, 0.5]]);
    await page.keyboard.type("7");
    await button("Check").click();
    await expect(page.getByText("Solved!", { exact: true })).toBeVisible();
  };
  await button("Play").click();
  await solve();
  await button("Player").click();
  await designer.chooseFile(file);
  await solve();
});

test("go straight to Play and resume with the view, answer and undo history", async ({ designer, page }, info) => {
  const { button, sheet } = designer;
  await page.goto("./?play");
  await designer.chooseFile(example("nine-boxes-play"));
  await expect(sheet).toBeVisible();
  await designer.expectMarks([...readDesign(example("nine-boxes-play")).start.keys()]);
  await page.keyboard.press("Tab");
  await page.keyboard.press("3");
  await expect(button("Undo")).toBeEnabled();
  await page.screenshot({ path: info.outputPath("play.png") });
  await button("Zoom out").click();
  const view = await designer.view();
  const answer = await designer.marks();
  await page.reload();
  await expect(sheet).toBeVisible();
  await designer.expectMarks(answer);
  await expect.poll(() => designer.view()).toEqual(view);
  await button("Open").click();
  await designer.chooseFile(example("four-elements"));
  await expect(sheet).toBeVisible();
  await button("Open").click();
  await expect(page.getByRole("listitem").locator("strong")).toHaveText(["Four elements", "Nine boxes for Play"]);
  await page.screenshot({ path: info.outputPath("puzzles.png") });
  await page.getByRole("button", { name: /Nine boxes/ }).click();
  await designer.expectMarks(answer);
  await button("Undo").click();
  await designer.expectMarks([...readDesign(example("nine-boxes-play")).start.keys()]);
});

test("an open question, an uncovered answer or an empty puzzle reveals nothing about setup", async ({ designer, page }) => {
  const { button } = designer;
  const colours = newDesign({ kind: "square", columns: 2, rows: 1 });
  colours.end.set("fill|g1/f:0,0", fill("#c8452f"));
  colours.end.set("fill|g1/f:1,0", fill("#2f6fbf"));
  const missing = newDesign({ kind: "square", columns: 2, rows: 1 });
  missing.end.set("text|g1/f:1,0", text("9"));
  missing.play = { answers: { Write: { choices: "12" } } };
  const loop = readDesign(example("seven-by-seven-loop"));
  delete loop.play;
  const cases = [
    [writeDesign(loop), "Trace"],
    [writeDesign(colours), "Shade"],
    [writeDesign(missing), "Write"],
    [example("perforated-grid"), null],
  ] as const;
  await page.goto("./?play");
  for (const [file, tool] of cases) {
    await designer.chooseFile(file);
    await expect(button("Check")).toBeVisible();
    if (tool) await expect(button(tool)).toBeVisible();
    else await expect(page.getByText("No answer tools yet.")).toBeVisible();
    await expect(page.locator("dialog, .drawings")).toHaveCount(0);
    await expect(page.getByRole("switch", { name: "Tell me when it is solved" })).toHaveCount(0);
    await expect(page.getByRole("switch", { name: "Show mistakes at once" })).toHaveCount(0);
    await button("Check").click();
    await expect(page.locator(".result")).toHaveText("There is nothing to check.");
    await expect(page.locator("body")).not.toContainText(/\bEnd\b/);
    await button("Open").click();
  }
});

test("the picture keeps givens, hides clue trays and their marks, and never replaces the saved view", async ({ designer, page }) => {
  const { button, sheet } = designer;
  const design = newDesign({ kind: "square", columns: 3, rows: 1 }, { dots: true, lines: "none", frame: "none", paper: "#ffffff" },
    { sides: [{ axis: "y", end: "start" }], slots: 2 });
  const slots = ["g1.top/f:0;0", "g1.top/f:1;0", "g1.top/f:1;1"];
  design.start.set("line|#1", { runs: [slots], look: { ink: "auto", width: 0.1, dash: "solid", ends: ["none", "none"] } });
  design.start.set("area|#2", { cells: slots, look: { outline: "sides", wash: "#e07a1f", ink: "auto", width: 0.1 } });
  design.start.set("text|g1/f:0,0", text("1"));
  design.end.set("text|g1/f:1,0", text("2"));
  await page.goto("./?play");
  await designer.chooseFile(writeDesign(design));
  const clues = sheet.locator('[data-layer="start line"] [data-key]:visible, [data-layer="start area"] [data-key]:visible, [data-layer="start wash"] [data-key]:visible');
  const paper = sheet.locator('[data-layer="paper"] svg:visible');
  const alone = button("Show the picture alone");
  await expect(clues).toHaveCount(3);
  await expect(paper).toHaveCount(2);
  await page.keyboard.press("Tab");
  await page.keyboard.press("2");
  await expect(alone).toHaveCount(0);
  await page.keyboard.press("Control+Enter");
  await button("Zoom out").click();
  const before = await designer.view();
  await alone.click();
  await expect(clues).toHaveCount(0);
  await expect(paper).toHaveCount(1);
  await expect(sheet.getByText("1", { exact: true })).toBeVisible();
  await expect(sheet.getByText("2", { exact: true })).toBeVisible();
  await expect(sheet.locator('[data-layer="selection"] path')).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(clues).toHaveCount(3);
  await alone.click();
  await page.keyboard.press("3");
  await expect(clues).toHaveCount(3);
  await expect(sheet.getByText("3", { exact: true })).toBeVisible();
  await expect(page.getByText("Solved!")).toHaveCount(0);
  await button("Undo").click();
  await button("Check").click();
  await alone.click();
  await page.reload();
  await expect(sheet).toBeVisible();
  await expect.poll(() => designer.view()).toEqual(before);
  await expect(paper).toHaveCount(2);
  await expect(alone).toHaveCount(0);
});

test("Player explains incompatible versions without showing anything from the file", async ({ designer, page }, info) => {
  await designer.button("Player").click();
  const alert = page.getByRole("alert");
  const secret = "unpublished answer";
  for (const [version, message] of [
    [VERSION + 1, "Reload the page or update Logic Grids"],
    [5, "An earlier prototype"],
    [secret, "Could not open this puzzle"],
    [VERSION, "Could not open this puzzle"],
  ] as const) {
    const design = JSON.parse(example("nine-boxes-play"));
    await designer.chooseFile(JSON.stringify({ ...design, version, title: secret, end: { [secret]: {} } }));
    await expect(alert).toContainText(message);
    expect(await page.content()).not.toContain(secret);
    if (version === VERSION + 1) await page.screenshot({ path: info.outputPath("newer-file.png") });
  }
});

test("a broken file stays private and blocked storage does not prevent playing", async ({ designer, page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { get() { throw new Error("blocked"); } });
  });
  await page.goto("./?play");
  await designer.chooseFile('{"end": "private text"');
  await expect(page.getByRole("alert")).toContainText("Could not open");
  expect(await page.content()).not.toContain("private text");
  await designer.chooseFile(example("nine-boxes-play"));
  await expect(page.getByRole("alert")).toContainText("Open the file again");
  await page.keyboard.press("Tab");
  await page.keyboard.press("8");
  await expect(designer.button("Undo")).toBeEnabled();
});
