import { readFileSync } from "node:fs";
import { newDesign } from "../src/document/newDesign";
import { readDesign } from "../src/document/readFile";
import { writeDesign } from "../src/document/writeFile";
import { expect, test } from "./designer";
import { fill, text } from "./marks";

const example = (name: string) => readFileSync(new URL(`../examples/${name}.json`, import.meta.url), "utf8");

test("one file to solve under Play or to see and edit under Design", async ({ designer, page }, info) => {
  const { button, sheet } = designer;
  const design = newDesign({ kind: "square", columns: 3, rows: 1 });
  design.title = "In order";
  design.rules = "Write the first two letters together.";
  design.end.set("text|g1/f:0,0", text("AB"));
  design.end.set("text|g1/f:2,0", text("Working"));
  design.play = { leftOut: ["text|g1/f:2,0"] };
  const file = writeDesign(design);
  await page.goto("./");
  await expect(page.getByRole("link", { name: "Design" })).toHaveAttribute("href", "?design");
  await expect(page.getByRole("link", { name: "Play" })).toHaveAttribute("href", "?play");
  await page.screenshot({ path: info.outputPath("welcome.png") });
  await page.getByRole("link", { name: "Play" }).click();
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
  await page.keyboard.type("AB");
  await button("Check").click();
  await expect(page.getByText("Solved!")).toBeVisible();

  await page.goto("./");
  await page.getByRole("link", { name: "Design" }).click();
  await expect(sheet).toBeVisible();
  await button("Open").click();
  await expect(page.getByRole("dialog")).toContainText("Nothing yet");
  await designer.chooseFile(file);
  await expect(designer.message()).toContainText("Opened");
  await button("End").click();
  await expect(sheet).toContainText("Working");
  await page.getByLabel("Title", { exact: true }).fill("Changed");
  await page.keyboard.press("Enter");
  await button("Play").click();
  await expect(sheet).toContainText("AB");
  await button("Start").click();
  expect(readDesign((await designer.save()).text).title).toBe("Changed");
  await page.goto("./?play");
  await expect(page.getByRole("listitem").locator("strong")).toHaveText(["Changed"]);
});

test("go straight to Play and resume with the view, answer and undo history", async ({ designer, page }, info) => {
  const { button, sheet } = designer;
  await page.goto("./?play");
  await designer.chooseFile(example("nine-boxes-play"));
  await expect(sheet).toBeVisible();
  await designer.expectMarks([...readDesign(example("nine-boxes-play")).start.keys()]);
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
  await button("Puzzles").click();
  await designer.chooseFile(example("four-elements"));
  await expect(sheet).toBeVisible();
  await button("Puzzles").click();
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
    [example("nine-boxes"), null],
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
    await button("Puzzles").click();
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
  await page.keyboard.press("8");
  await expect(designer.button("Undo")).toBeEnabled();
});
