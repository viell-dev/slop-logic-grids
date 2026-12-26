/** The Rules view: from what was drawn to a verdict. The website without the engine lists the marks and says no more. */
import type { Page } from "@playwright/test";
import type { Point } from "../src/geometry/names";
import { expect, test } from "./designer";
import { add, bare, clickAt, offers, open, outlines, panel, prove, puzzle, row, rulesFor, show, undecided, verdict, withEngine, type File } from "./rulesView";

test("the text for the player is written in the view and not beside the tools", async ({ designer, page }) => {
  await expect(page.getByRole("region", { name: "Rules" })).toHaveCount(0);
  await page.keyboard.press("u");
  const text = page.getByRole("complementary", { name: "Rules for the player" });
  await text.getByRole("button", { name: "Write the rules…" }).click();
  await page.keyboard.type("Next to each other: ux12");
  await page.keyboard.press("Escape");
  await expect(text).toContainText("Next to each other: ux12");
  await expect(designer.button("Rules")).toHaveAttribute("aria-pressed", "true");
  await expect(designer.button("Start")).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect(text).toBeHidden();
  await expect(designer.button("Start")).toHaveAttribute("aria-pressed", "true");
  await expect(designer.sheet).toBeFocused();
});

test("the other views, the export and undo work from there", async ({ designer, page }) => {
  await open(designer, puzzle());
  await designer.button("End").click();
  await expect(panel(page)).toBeHidden();
  await expect(designer.button("End")).toHaveAttribute("aria-pressed", "true");
  await designer.button("Rules").click();
  await page.keyboard.press("x");
  await expect(designer.button("End")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Alt+u");
  await designer.button("Export").click();
  await expect(panel(page)).toBeHidden();
  await page.getByRole("complementary", { name: "Export" }).getByRole("button", { name: "Close" }).click();
  await expect(panel(page)).toBeVisible();
  await designer.button("Play").click();
  await expect(page.getByRole("application", { name: "Sheet" })).toBeVisible();
  await designer.button("Rules").click();
  await expect(panel(page)).toBeVisible();
  const zoom = page.getByRole("status", { name: "Zoom" });
  // Until its first frame, the view has no size and the least zoom.
  await expect(zoom).not.toHaveText("5%");
  const before = await zoom.textContent();
  await page.keyboard.press("+");
  await expect(zoom).not.toHaveText(before!);
  await page.keyboard.press("Control+0");
  await expect(zoom).toHaveText(before!);
  // Back at the sheet, it still follows the window.
  await designer.button("Start").click();
  await page.keyboard.press("Control+0");
  await page.setViewportSize({ width: 1280, height: 360 });
  await expect.poll(async () => {
    await page.keyboard.press("Control+0");
    return parseInt((await zoom.textContent())!);
  }).toBeLessThan(90);
});

test("what was drawn is listed by look, and lights up", async ({ designer, page }, info) => {
  await open(designer, puzzle(bare));
  const lines = panel(page).locator(".drawn .row");
  await expect(lines).toHaveText([/^3Cage\s*areas$/, /^2Black dot\s*symbols on sides$/]);
  await expect(outlines(page, "selection")).toHaveCount(0);
  await lines.first().hover();
  // Each area has an outline of its own, and so have the numbers together.
  await expect(outlines(page, "selection")).toHaveCount(4);
  await lines.nth(1).hover();
  await expect(outlines(page, "selection")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("list.png") });
});

test.describe("without the engine", () => {
  test.skip(withEngine);

  test("nothing speaks of checking, and the rules of a file stay in it", async ({ designer, page }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await open(designer, puzzle());
    await expect(panel(page)).toContainText("Write: 1 2 3 4 5");
    await expect(panel(page)).toContainText("3 rules that a program can check");
    await expect(panel(page).getByRole("button")).toHaveCount(0);
    await expect(panel(page).getByRole("spinbutton")).toHaveCount(0);
    expect(JSON.parse((await designer.save()).text).meaning).toEqual((JSON.parse(puzzle()) as File).meaning);
    expect(requests.filter((url) => /wasm|worker/.test(url))).toEqual([]);
  });
});

test.describe("with the engine", () => {
  test.skip(!withEngine);

  test("a puzzle gets its rules with a few clicks, and the verdict that it deserves", async ({ designer, page }, info) => {
    await open(designer, puzzle(bare));
    await expect(prove(page)).toBeDisabled();
    await expect(panel(page).getByLabel("Highest number")).toHaveValue("5");
    await panel(page).getByRole("button", { name: "Add a rule" }).click();
    await add(page, offers(page, "everywhere"), "No digit repeats in a row or column.");
    await expect(rulesFor(page, "everywhere")).toContainText(["End obeys it"]);

    // A click on a mark opens its line.
    await clickAt(page, [1.5, 4]);
    await expect(row(page, "Black dot")).toHaveAttribute("aria-expanded", "true");
    await expect(offers(page, "Black dot").getByRole("listitem").first()).toContainText("Fits both, and");
    await page.screenshot({ path: info.outputPath("offers.png") });
    await add(page, offers(page, "Black dot"), "one digit is 2 times the other");
    await prove(page).click();
    await expect(verdict(page)).toContainText("More than one answer");
    await expect(panel(page)).toContainText("No rule speaks about: cage.");
    await page.screenshot({ path: info.outputPath("more.png") });

    await row(page, "Cage").click();
    await add(page, offers(page, "Cage"), "add up to its number");
    // Every change takes the verdict away.
    await expect(verdict(page)).toBeHidden();
    await prove(page).click();
    await expect(verdict(page)).toContainText("Exactly one answer");
    await expect(verdict(page)).toContainText("It is the one in End.");
    await page.screenshot({ path: info.outputPath("one.png") });

    const { meaning, version } = JSON.parse((await designer.save()).text) as File;
    expect(version).toBe(13);
    expect(meaning!.rules.map(({ use }) => use)).toEqual(["no repeats", "so many times", "add up"]);
    await expect(page.locator(".title small")).toHaveText("Saved");
    // What was proven before a change holds again once it is taken back.
    await page.keyboard.press("Control+z");
    await expect(rulesFor(page, "Cage")).toHaveCount(0);
    await expect(verdict(page)).toContainText("More than one answer");
    await page.keyboard.press("Control+y");
    await expect(rulesFor(page, "Cage")).toHaveCount(1);
    await expect(verdict(page)).toContainText("Exactly one answer");
    // The browser keeps the rules like everything else.
    await expect(page.locator(".title small")).toHaveText("Kept in this browser");
    await page.reload();
    await designer.button("Rules").click();
    await expect(rulesFor(page, "Cage")).toHaveCount(1);
  });

  test("what fits End comes first, with its numbers, and says how much that means", async ({ designer, page }, info) => {
    await open(designer, puzzle((file) => {
      bare(file);
      // A third dot, between 4 and 1, is a slip.
      file.start["symbol|g1/e:2,0,W"] = file.start["symbol|g1/e:4,4,W"]!;
    }));
    await row(page, "Black dot").click();
    const near = offers(page, "Black dot").getByRole("listitem");
    await expect(near).toHaveText([/one digit is 2 times the other\.\s*Fits 2 of 3$/, /at least 2 apart\.\s*Fits 2 of 3$/]);
    await near.first().getByRole("button").hover();
    await expect(outlines(page, "overlay")).toHaveCount(1);
    const others = panel(page).getByRole("list", { name: "Other ready-made rules for Black dot" });
    await expect(others).toBeHidden();
    await panel(page).getByText("2 more that don't fit End").click();
    await expect(others.getByRole("listitem")).toContainText(["End breaks it in 2 places.", "End breaks it in 2 places."]);
    await page.screenshot({ path: info.outputPath("near.png") });

    await designer.button("Start").click();
    await open(designer, puzzle((file) => {
      bare(file);
      delete file.start["symbol|g1/e:4,4,W"];
    }));
    await row(page, "Black dot").click();
    await expect(panel(page)).toContainText("There is only one of these, so many rules fit by chance.");
    await expect(near).toContainText(["Fits here, and", "Fits here, and"]);
    await page.screenshot({ path: info.outputPath("single.png") });
  });

  test("a puzzle can be about walls and areas", async ({ designer, page }, info) => {
    await open(designer, puzzle(bare, "rectangle-division"));
    await expect(panel(page)).toContainText("Walls that divide the grid into areas");
    await panel(page).getByRole("button", { name: "Add a rule" }).click();
    await add(page, offers(page, "everywhere"), "Every area is a rectangle.");
    const numbers = panel(page).locator(".drawn .row");
    await numbers.click();
    const list = panel(page).locator(".drawn .choices");
    await add(page, list, "in every area.");
    await numbers.click();
    await add(page, list, "is how many cells are in its area");
    await prove(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
    await page.screenshot({ path: info.outputPath("areas.png") });
    // Without one of them, the answers differ along some walls.
    await panel(page).locator(".drawn .rule-lines > li").last().getByRole("button", { name: "Remove this rule" }).click();
    await prove(page).click();
    await expect(verdict(page)).toContainText("More than one answer");
    await expect(outlines(page, "selection")).not.toHaveCount(0);
  });

  test("borders in End are a line or walls, as the author says", async ({ designer, page }, info) => {
    await open(designer, puzzle(bare, "edge-loop"));
    await expect(panel(page)).toContainText("Line: along the sides of cells");
    await panel(page).getByRole("button", { name: "Add a rule" }).click();
    await expect(offers(page, "everywhere").getByRole("listitem").first()).toContainText("The line is one loop along the sides of cells.");
    await page.screenshot({ path: info.outputPath("line.png") });
    await panel(page).getByLabel("The borders in End are").selectOption({ label: "walls between areas" });
    await expect(panel(page)).toContainText("Walls that divide the grid into areas");
    await expect(offers(page, "everywhere")).toContainText("Every area is a rectangle.");
    await page.keyboard.press("Control+z");
    await expect(panel(page)).toContainText("Line: along the sides of cells");
  });

  test("printed walls can be a part of the answer, and a block of cells shows the shape of its area", async ({ designer, page }, info) => {
    await open(designer, puzzle(undecided, "perforated-window"));
    await panel(page).getByLabel("The borders in End are").selectOption({ label: "walls between areas" });
    await expect(panel(page)).not.toContainText("are printed.");
    await row(page, "Border").click();
    await page.screenshot({ path: info.outputPath("walls.png") });
    await panel(page).getByRole("button", { name: "They are walls of the answer" }).click();
    await expect(panel(page)).toContainText("4 are printed.");
    await expect(row(page, "Border")).toHaveCount(0);

    await panel(page).getByRole("button", { name: "Add a rule" }).click();
    await add(page, offers(page, "everywhere"), "The number of cells in every area is 4.");
    const lines = panel(page).locator(".drawn .row");
    await expect(lines).toHaveCount(5);
    // The first rule for each is the right one.
    for (const line of await lines.all()) {
      await line.click();
      // Until they are there, the first button is the one for a rule of one's own.
      const list = panel(page).getByRole("list", { name: /^Ready-made rules for/ });
      await list.getByRole("button").first().click();
      await expect(list).toBeHidden();
    }
    await prove(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
    await page.screenshot({ path: info.outputPath("proof.png") });
  });

  test("the heavy lines of a grid make boxes that a rule can be about", async ({ designer, page }, info) => {
    await open(designer, puzzle(bare, "four-elements"));
    await panel(page).getByRole("button", { name: "Add a rule" }).click();
    await add(page, offers(page, "everywhere"), "No symbol repeats in a row or column.");
    await expect(panel(page)).toContainText("No rule speaks about: box.");
    await expect(row(page, "Box")).toContainText("4");
    await row(page, "Box").click();
    // They are no marks, but the boxes light up.
    await expect(outlines(page, "selection")).toHaveCount(4);
    await add(page, offers(page, "Box"), "No symbol repeats in a box.");
    await page.screenshot({ path: info.outputPath("boxes.png") });
    await prove(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
  });

  test("clues beside a picture count its runs, whatever their colour", async ({ designer, page }, info) => {
    await open(designer, puzzle(bare, "split-colour-picture"));
    await expect(panel(page).locator(".enters").getByRole("img")).toHaveCount(4);
    await expect(row(page, "Clue")).toContainText("69");
    await expect(panel(page)).toContainText("Each is about all cells of its line, seen from there.");
    await row(page, "Clue").click();
    const first = offers(page, "Clue").getByRole("listitem").first();
    await expect(first).toContainText("Fits all 69, and");
    await page.screenshot({ path: info.outputPath("clues.png") });
    await add(page, offers(page, "Clue"), "Every clue is the length of a run of its colour, in order along its line.");
    await prove(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
    // Heavy lines that help to count need no rule.
    await expect(panel(page)).not.toContainText("No rule speaks about");
  });

  test("one wrong clue is outlined with its line, also when no answer obeys it", async ({ designer, page }, info) => {
    await open(designer, puzzle((file) => { file.start["text|g1.left/f:0;0"]!.text = "5"; }, "split-colour-picture"));
    const [clues] = await rulesFor(page, "Clue").all();
    await expect(clues!).toContainText("The run for this clue has another length or colour.");
    await expect(outlines(page, "overlay")).toHaveCount(2);
    await page.screenshot({ path: info.outputPath("slip.png") });
    await prove(page).click();
    const blamed = panel(page).getByRole("list", { name: "Rules that can't hold together" }).getByRole("button");
    await expect(blamed).toHaveCount(1);
    await expect(outlines(page, "overlay")).toHaveCount(2);
    await expect(outlines(page, "selection")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("proven.png") });
    // Everything that can't go together shows on demand.
    await blamed.hover();
    await expect(outlines(page, "overlay")).not.toHaveCount(2);
    await page.screenshot({ path: info.outputPath("blamed.png") });
  });

  test("clues that look the same can mean something else at each side", async ({ designer, page }, info) => {
    await open(designer, puzzle(bare, "skyline"));
    await row(page, "Clue").click();
    await add(page, offers(page, "Clue"), "The number of a clue is how many of its digits are larger than all before them.");
    await row(page, "Clue").click();
    await panel(page).getByRole("button", { name: "mean different things" }).click();
    const [left, top] = [row(page, "Left clue"), row(page, "Top clue")];
    await expect(rulesFor(page, "Top clue")).toHaveText(/The number of a top clue is how many of its digits/);
    await expect(rulesFor(page, "Left clue")).toHaveText(/The number of a left clue is how many of its digits/);
    if ((await left.getAttribute("aria-expanded")) !== "true") await left.click();
    await page.screenshot({ path: info.outputPath("sides.png") });
    await panel(page).getByRole("button", { name: "All sides mean the same" }).click();
    await expect(top).toHaveCount(0);
    await expect(rulesFor(page, "Clue")).toHaveCount(1);
  });

  test("marks with the same word go by their colour, if they have two", async ({ designer, page }) => {
    await open(designer, puzzle((file) => {
      bare(file);
      file.looks.rust = { ...file.looks.l1 as object, ink: "#a14a22" };
      file.start["text|g1.top/f:4;0"]!.look = "rust";
    }, "skyline"));
    await row(page, "Brown clue").click();
    await add(page, offers(page, "Brown clue"), "The number of a brown clue is how many of its digits are larger than all before them.");
  });

  test("with clues that are runs, a line without a clue stays empty, by a rule of its own", async ({ designer, page }, info) => {
    await open(designer, puzzle((file) => {
      undecided(file);
      // A row and a column more, without clues. Without a rule about them, their common cell can be anything.
      file.grids.g1!.cells = [0, 1, 2, 3, 4, 5].map((row) => [row, 0, 5]);
    }, "coloured-picture"));
    await panel(page).getByLabel("The player enters").selectOption("paint in cells");
    await row(page, "Clue").click();
    const [runs, empty] = ["Every clue is the length of a run of its colour, in order along its line.", "No cell of a line without a clue has a colour."];
    const offered = offers(page, "Clue").getByRole("button", { name: runs });
    await expect(offered).toContainText(`Adds this too: ${empty}`);
    await page.screenshot({ path: info.outputPath("along.png") });
    await add(page, offers(page, "Clue"), runs);
    await expect(rulesFor(page, "Clue")).toContainText([runs, empty]);
    await expect(panel(page)).not.toContainText("No rule speaks about");
    // Both came in one step.
    await designer.button("Undo").click();
    await expect(rulesFor(page, "Clue")).toHaveCount(0);
    await designer.button("Redo").click();

    await prove(page).click();
    await expect(verdict(page)).toContainText("Exactly one answer");

    // Without the second one, more goes than a player would think, and that is told.
    await rulesFor(page, "Clue").nth(1).getByRole("button", { name: "Remove this rule" }).click();
    await prove(page).click();
    await expect(verdict(page)).toContainText("More than one answer");
    await expect(panel(page)).toContainText("No rule speaks about: line without a clue. That can be why there are several answers.");
    await page.screenshot({ path: info.outputPath("without.png") });
    await panel(page).getByRole("button", { name: "line without a clue", exact: true }).click();
    await add(page, offers(page, "Clue"), empty);
    await expect(panel(page)).not.toContainText("No rule speaks about");
  });

  test("lines without a clue don't have to stay empty where End has something", async ({ designer, page }) => {
    await open(designer, puzzle((file) => {
      bare(file);
      delete file.start["text|g1.left/f:1;0"];
      const picture = ["R.R.R", "RRRRR", ".RRR.", "..T.T", "..TT."];
      for (const [y, row] of picture.entries()) for (const [x, paint] of [...row].entries()) if (paint !== ".") file.end[`fill|g1/f:${x},${y}`] = { look: paint === "R" ? "l3" : "l4" };
    }, "coloured-picture"));
    await row(page, "Clue").click();
    await expect(offers(page, "Clue").getByRole("button", { name: "Every clue is the length" })).toBeVisible();
    await expect(offers(page, "Clue")).not.toContainText("Adds this too");
  });

  test("a wrong rule shows at once where End breaks it, and has no answer", async ({ designer, page }, info) => {
    await open(designer, puzzle());
    const [dots] = await rulesFor(page, "Black dot").all();
    await expect(dots!).toContainText("End obeys it");
    await dots!.getByRole("spinbutton").fill("3");
    await page.keyboard.press("Enter");
    await expect(dots!).toContainText("End breaks it in 2 places.");
    await expect(outlines(page, "overlay")).toHaveCount(2);
    await page.screenshot({ path: info.outputPath("broken.png") });
    await prove(page).click();
    await expect(verdict(page)).toContainText("No answer");
    // The title is no part of the puzzle.
    await page.getByRole("textbox", { name: "Title" }).fill("Another");
    await page.keyboard.press("Enter");
    await expect(verdict(page)).toContainText("No answer");
    await dots!.getByRole("button", { name: "Remove this rule" }).click();
    await expect(verdict(page)).toBeHidden();
    await expect(rulesFor(page, "Black dot")).toHaveCount(0);
  });

  test("a mistake in End is found without a proof", async ({ designer, page }) => {
    await open(designer, puzzle((file) => {
      file.end["text|g1/f:0,0"]!.text = "4";
      file.end["text|g1/f:1,0"]!.text = "2";
    }));
    await expect(rulesFor(page, "Cage")).toContainText(["They add up to 9, not 7."]);
    await expect(rulesFor(page, "Black dot")).toContainText(["End obeys it"]);
    await prove(page).click();
    await expect(verdict(page)).toContainText("End has something else in 2 cells.");
  });

  test("a number that the player can't enter is no part of a verdict", async ({ designer, page }) => {
    await open(designer, puzzle((file) => { file.end["text|g1/f:0,0"]!.text = "7"; }));
    // Without a range from the author, End widens it.
    await expect(rulesFor(page, "Cage")).toContainText(["They add up to 12, not 7."]);
    await panel(page).getByLabel("Highest number").fill("5");
    await page.keyboard.press("Enter");
    const odd = panel(page).getByRole("button", { name: "1 cell has something else." });
    await odd.hover();
    await expect(outlines(page, "overlay")).toHaveCount(1);
    await expect(rulesFor(page, "Cage")).toContainText(["End doesn't tell yet"]);
    await prove(page).click();
    await expect(verdict(page)).toContainText("Exactly one answer");
    await expect(verdict(page)).toContainText("End has something else in 1 cell.");

    // Printed, it is a clue that the rules know nothing of.
    await designer.button("Start").click();
    await open(designer, puzzle((file) => {
      file.start["text|g1/f:0,0"] = { ...file.end["text|g1/f:0,0"]!, text: "7" };
      delete file.end["text|g1/f:0,0"];
      file.meaning!.numbers = { from: 1, to: 5 };
    }));
    await expect(odd).toBeVisible();
    await expect(panel(page)).toContainText("Start has something printed that the player couldn't enter.");
    await expect(prove(page)).toBeDisabled();
  });

  test("an unfinished End counts only where it is filled, and an empty one is no hindrance", async ({ designer, page }) => {
    await open(designer, puzzle((file) => {
      for (const cell of ["1,4", "0,0"]) delete file.end[`text|g1/f:${cell}`];
      file.end["text|g1/f:3,3"]!.text = "2";
    }));
    await expect(rulesFor(page, "Black dot")).toContainText(["End doesn't tell yet"]);
    await expect(rulesFor(page, "Cage")).toContainText(["They add up to 4, not 3."]);

    await designer.button("Start").click();
    await open(designer, puzzle((file) => { file.end = {}; }));
    await expect(prove(page)).toBeDisabled();
    await panel(page).getByLabel("The player enters").selectOption("numbers");
    await expect(panel(page).getByLabel("Highest number")).toHaveValue("5");
    await prove(page).click();
    await expect(verdict(page)).toContainText("Exactly one answer");
    await expect(verdict(page)).toContainText("End is still empty.");
    await panel(page).getByLabel("Highest number").fill("6");
    await page.keyboard.press("Enter");
    await prove(page).click();
    await expect(verdict(page)).toContainText("More than one answer");
    // Play has a key for each of them.
    await designer.button("Play").click();
    await expect(page.getByRole("button", { name: "6", exact: true })).toBeVisible();
  });

  test("a puzzle can have rules and a verdict before it has an End", async ({ designer, page }, info) => {
    await open(designer, puzzle(undecided, "coloured-picture"));
    const enters = panel(page).getByLabel("The player enters");
    await enters.selectOption("walls between areas");
    await expect(panel(page)).toContainText("Walls that divide the grid into areas");
    await panel(page).getByRole("button", { name: "Something else" }).click();
    await enters.selectOption("paint in cells");
    // They are the colours of the clues.
    await expect(panel(page).locator(".enters").getByRole("img")).toHaveCount(2);
    await row(page, "Clue").click();
    await expect(offers(page, "Clue").getByRole("listitem").first()).toContainText("End is still empty, so it can't tell");
    await add(page, offers(page, "Clue"), "Every clue is the length of a run of its colour, in order along its line.");
    await prove(page).click();
    await expect(verdict(page)).toContainText("Exactly one answer");
    await expect(verdict(page)).toContainText("Play has nothing to check yet.");
    await page.screenshot({ path: info.outputPath("empty.png") });
    await copy(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
    await expect(verdict(page)).toContainText("A solver can enter it, and Play says that it is solved.");
    await expect(copy(page)).toHaveCount(0);
    await designer.button("Play").click();
    await expect(page.getByRole("toolbar").or(page.getByRole("complementary")).getByText("Shade").first()).toBeVisible();
  });

  test("the author can say what a mark is about", async ({ designer, page }, info) => {
    await open(designer, puzzle(bare, "crowded-board"));
    await expect(panel(page)).toContainText("Each is about all cells of its line, seen from there.");
    await row(page, "Clue").filter({ hasText: "beside the grid" }).click();
    // No sum of a whole line is as small as these numbers.
    await expect(offers(page, "Clue").getByRole("listitem")).not.toHaveCount(0);
    await expect(offers(page, "Clue")).not.toContainText("add up to its number");
    await panel(page).getByLabel("What Clue is about").selectOption("the first 2 cells");
    await expect(offers(page, "Clue").getByRole("listitem").first()).toContainText("Fits all 4");
    await page.screenshot({ path: info.outputPath("about.png") });
    await add(page, offers(page, "Clue"), "The digits in a clue add up to its number.");
    await expect(panel(page)).toContainText("Each is about the first 2 cells of its line, seen from there.");
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+z");
    await expect(panel(page)).toContainText("Each is about all cells of its line, seen from there.");
  });

  test("a mark stays open when the author takes back what it is about", async ({ designer, page }) => {
    await open(designer, puzzle(bare, "crowded-board"));
    const clue = row(page, "Clue").filter({ hasText: "beside the grid" });
    await clue.click();
    const about = panel(page).getByLabel("What Clue is about");
    await about.selectOption("the first 2 cells");
    await expect(offers(page, "Clue").getByRole("listitem").first()).toContainText("Fits all 4");
    await row(page, "Clue in a ring").click();
    await add(page, offers(page, "Clue in a ring"), "The number on a clue in a ring is the sum of the digits around it.");
    await clue.click();
    await about.selectOption("all cells");
    await expect(offers(page, "Clue").getByRole("listitem")).not.toHaveCount(0);
    await expect(offers(page, "Clue")).not.toContainText("add up to its number");
    await expect(clue).toHaveAttribute("aria-expanded", "true");
    await expect(panel(page).getByRole("alert")).toHaveCount(0);
  });

  /** The marks of End on the sheet, or those of an answer that is there in its place. */
  const answerOn = (page: Page) => page.getByRole("region", { name: "Puzzle" }).locator('[data-layer^="end"] [data-key]');
  /** Their texts. Firefox crashes after a proof when Playwright collects these elements to ask each of them. */
  const textsOn = (page: Page) => page.getByRole("region", { name: "Puzzle" }).evaluate((host) => [...host.querySelectorAll('[data-layer^="end"] [data-key]')].map((mark) => mark.textContent));
  const onSheet = (page: Page, name: string) => panel(page).getByRole("group", { name: "On the sheet" }).getByRole("button", { name, exact: true });
  /** End is empty, but the author has said that digits from 1 to 5 go into it. */
  const withoutEnd = (file: File) => {
    file.end = {};
    file.play = { answers: { Write: { choices: "12345" } } };
    file.meaning!.numbers = { from: 1, to: 5 };
  };
  const copy = (page: Page) => panel(page).getByRole("button", { name: "Copy the answer to End" });
  const clash = (page: Page) => panel(page).getByRole("list", { name: "Rules that can't hold together" });

  test("two answers can be looked at in the place of End, with what tells them apart", async ({ designer, page }, info) => {
    await open(designer, puzzle((file) => {
      const end = { "text|g1/f:0,0": file.end["text|g1/f:0,0"]! };
      withoutEnd(file);
      file.end = end;
      file.meaning!.rules.pop();
    }));
    await prove(page).click();
    await expect(verdict(page)).toContainText("More than one answer");
    const lit = await outlines(page, "selection").count();
    expect(lit).toBeGreaterThan(0);
    await expect(answerOn(page)).toHaveCount(1);
    await onSheet(page, "One answer").click();
    await expect(answerOn(page)).toHaveCount(25);
    await expect(outlines(page, "selection")).toHaveCount(lit);
    const one = await textsOn(page);
    await page.screenshot({ path: info.outputPath("one-of-two.png") });
    await onSheet(page, "Another").click();
    await expect(answerOn(page)).toHaveCount(25);
    expect(await textsOn(page)).not.toEqual(one);
    await page.getByRole("button", { name: "Hide the answer" }).click();
    await expect(answerOn(page)).toHaveCount(0);
    await onSheet(page, "End").click();
    await expect(answerOn(page)).toHaveCount(1);
    // Looking changes nothing.
    await expect(page.locator(".title small")).toHaveText("Saved");
    // A change of the puzzle takes the answers away.
    await onSheet(page, "Another").click();
    await rulesFor(page, "Cage").getByRole("button", { name: "Remove this rule" }).click();
    await expect(answerOn(page)).toHaveCount(1);
  });

  test("the one answer shows where End has something else", async ({ designer, page }) => {
    await open(designer, puzzle());
    await prove(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
    await expect(onSheet(page, "End")).toHaveCount(0);
    const right = await textsOn(page);
    await designer.button("Start").click();
    await open(designer, puzzle((file) => { file.end["text|g1/f:0,0"]!.text = "4"; }));
    await prove(page).click();
    await expect(verdict(page)).toContainText("End has something else in 1 cell.");
    await expect(verdict(page)).toContainText("Play goes by End, so it would refuse this answer.");
    await expect(outlines(page, "selection")).toHaveCount(1);
    expect(await textsOn(page)).not.toEqual(right);
    await onSheet(page, "The answer").click();
    await expect.poll(() => textsOn(page)).toEqual(right);

    // It can be copied there, and undo takes that back.
    await copy(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
    await expect(onSheet(page, "End")).toHaveCount(0);
    await expect.poll(() => textsOn(page)).toEqual(right);
    await page.keyboard.press("Control+z");
    await expect(verdict(page)).toContainText("End has something else in 1 cell.");
    await expect.poll(() => textsOn(page)).not.toEqual(right);
  });

  test("a wrong shade shows although the digit in the same cell is missing", async ({ designer, page }, info) => {
    await open(designer, puzzle((file) => {
      delete file.end["text|g1/f:1,0"];
      file.end["fill|g1/f:1,0"] = { look: Object.entries(file.looks).find(([, look]) => "paint" in look)![0] };
    }, "stonefruit", "../../../docs/trials/rules-view/puzzles"));
    await prove(page).click();
    await expect(verdict(page)).toContainText("End has something else in 1 cell. End lacks something in 1 cell.");
    await page.screenshot({ path: info.outputPath("both.png") });
    await copy(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
  });

  test("a digit that the solver has no key for is named, and leads to the keypad", async ({ designer, page }, info) => {
    await open(designer, puzzle((file) => {
      file.play = { answers: { Write: { choices: "1234" } } };
      file.meaning!.numbers = { from: 1, to: 5 };
    }));
    await prove(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
    await expect(verdict(page)).toContainText("The keypad in Play lacks 5.");
    await expect(verdict(page)).not.toContainText("A solver can enter it");
    await page.screenshot({ path: info.outputPath("keypad.png") });
    await panel(page).getByRole("button", { name: "Open the answer tools" }).click();
    const tools = page.getByRole("region", { name: "Answer tools" });
    await expect(tools).toBeFocused();
    await tools.getByRole("button", { name: "Use characters from End" }).click();
    await show(designer);
    await prove(page).click();
    await expect(verdict(page)).toContainText("A solver can enter it, and Play says that it is solved.");
  });

  test("a rule about marks that the file doesn't know can be removed", async ({ designer, page }, info) => {
    await open(designer, puzzle(undefined).replaceAll("@m1", "@m77"));
    const lost = rulesFor(page, "everywhere").filter({ has: page.locator(".unfinished") });
    await expect(lost).toHaveCount(1);
    await expect(prove(page)).toBeDisabled();
    await page.screenshot({ path: info.outputPath("lost.png") });
    // Whatever is drawn next, that rule isn't about it.
    await designer.button("Start").click();
    await designer.tool("Line").click();
    await designer.drag([[0.5, 0.5], [2.5, 0.5]]);
    await show(designer);
    await expect(lost).toHaveCount(1);
    await lost.getByRole("button", { name: "Remove this rule" }).click();
    await expect(lost).toHaveCount(0);
    await expect(prove(page)).toBeEnabled();
  });

  test("rules stay in sight, or are told about, where the engine can't read the puzzle", async ({ designer, page }, info) => {
    // More cells than the engine takes.
    await open(designer, puzzle((file) => { file.grids.g1!.cells = Array.from({ length: 101 }, (_, row) => [row, 0, 100]); }));
    await expect(panel(page).getByRole("alert")).toContainText("10000 cells");
    const lines = panel(page).locator("[data-rule]");
    await expect(lines).toHaveCount(3);
    await expect(rulesFor(page, "everywhere")).toHaveText("“no repeats”");
    await page.screenshot({ path: info.outputPath("large.png") });
    await rulesFor(page, "everywhere").getByRole("button", { name: "Remove this rule" }).click();
    await expect(lines).toHaveCount(2);

    // Nothing in End tells what the player enters.
    await open(designer, puzzle((file) => { file.end = {}; }));
    await expect(panel(page)).toContainText("3 rules can't be shown until that is clear.");
    await expect(lines).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("unread.png") });
    await panel(page).getByRole("combobox").selectOption("numbers");
    await expect(lines).toHaveCount(3);
    await expect(panel(page)).not.toContainText("can't be shown");
  });

  test("without an answer, a few rules are named that can't hold together", async ({ designer, page }, info) => {
    await open(designer, puzzle((file) => {
      // Both ends of a dot would have to be 2 and 4, next to a 4 in the same row.
      file.start["text|g1/f:0,0"] = { ...file.end["text|g1/f:0,0"]!, text: "4" };
      file.start["symbol|g1/e:2,0,W"] = file.start["symbol|g1/e:4,4,W"]!;
      file.start["symbol|g1/e:3,0,W"] = file.start["symbol|g1/e:4,4,W"]!;
      withoutEnd(file);
    }));
    await prove(page).click();
    await expect(verdict(page)).toContainText("No answer");
    await expect(verdict(page)).toContainText("These rules can't all hold:");
    await expect(clash(page).getByRole("listitem")).toHaveText(["No digit repeats in a row or column.", "Where there is a black dot between two cells, one digit is 2 times the other."]);
    await expect(outlines(page, "selection")).not.toHaveCount(0);
    await page.screenshot({ path: info.outputPath("clash.png") });
    const dots = clash(page).getByRole("button", { name: "black dot" });
    await dots.hover();
    await expect(outlines(page, "overlay")).toHaveCount(2);
    await dots.click();
    await expect(row(page, "Black dot")).toHaveAttribute("aria-expanded", "true");
  });

  test("a rule that no answer can obey says so before there is an End", async ({ designer, page }, info) => {
    await open(designer, puzzle((file) => {
      file.start["text|g1/f:2,2"] = { ...file.end["text|g1/f:2,2"]!, text: "5" };
      file.start["symbol|g1/e:2,2,W"] = file.start["symbol|g1/e:4,4,W"]!;
      withoutEnd(file);
    }));
    await expect(rulesFor(page, "Black dot")).toContainText(["No answer can obey this rule."]);
    await expect(rulesFor(page, "Cage")).toContainText(["End is still empty, so it can't tell"]);
    await rulesFor(page, "Black dot").hover();
    await expect(outlines(page, "overlay")).toHaveCount(1);
    await page.screenshot({ path: info.outputPath("hopeless.png") });
    await prove(page).click();
    await expect(verdict(page)).toContainText("This rule can't hold:");
    await expect(clash(page).getByRole("listitem")).toHaveCount(1);
  });

  test("a rule that End breaks and no other answer obeys says both", async ({ designer, page }) => {
    await open(designer, puzzle((file) => {
      file.start["text|g1/f:2,2"] = { ...file.end["text|g1/f:2,2"]!, text: "5" };
      file.start["symbol|g1/e:2,2,W"] = file.start["symbol|g1/e:4,4,W"]!;
    }));
    const [dots] = await rulesFor(page, "Black dot").all();
    await expect(dots!).toContainText("No other answer obeys it either, so the slip is in Start or in this rule.");
    await expect(dots!.locator(".state").first()).toHaveText("Neither is 2 times the other.");
  });

  test("a cage without a number and marks that no rule reads get a note", async ({ designer, page }, info) => {
    await open(designer, puzzle((file) => {
      const [first] = Object.keys(file.start).filter((key) => key.startsWith("text|"));
      delete file.start[first!];
      file.meaning!.rules = file.meaning!.rules.filter(({ use }) => use !== "so many times");
    }));
    const cages = rulesFor(page, "Cage");
    await expect(cages).toContainText(["1 of 3 cages has no number, and this rule leaves it out."]);
    await expect(cages).toContainText(["End obeys it"]);
    await cages.hover();
    await expect(outlines(page, "overlay")).toHaveCount(1);
    await expect(panel(page)).toContainText("No rule speaks about: black dot.");
    await page.screenshot({ path: info.outputPath("notes.png") });
    // Another rule about the cages doesn't need their numbers.
    await cages.getByRole("button", { name: "Remove this rule" }).click();
    await expect(panel(page)).toContainText("No rule speaks about: black dot, cage.");
    await row(page, "Cage").click();
    await add(page, offers(page, "Cage"), "No digit repeats in a cage.");
    await expect(panel(page)).toContainText("No rule reads the number of: cage.");
  });

  /** Fourteen cells in a row, thirteen numbers, and a cage around any two cells. Nobody finds out quickly that this can't be. */
  const slow = puzzle((file) => {
    file.grids.g1!.cells = [[0, 0, 13]];
    const cells = Array.from({ length: 14 }, (_, i) => `g1/f:${i},0`);
    const pairs = cells.flatMap((a, i) => cells.slice(i + 1).map((b) => [a, b]));
    file.start = Object.fromEntries(pairs.map((cells, i) => [`area|#${i + 1}`, { look: "l1", cells }]));
    file.end = { "text|g1/f:0,0": { look: "l4", text: "1" } };
    file.meaning = {
      marks: { m1: { kind: "area", look: "l1" } },
      rules: [{ use: "no repeats", with: { digit: "@Write", group: ["given", "@m1"] } }],
      numbers: { from: 1, to: 13 },
    };
  });

  test("a proof can be stopped, and says nothing then", async ({ designer, page }) => {
    await open(designer, slow);
    await prove(page).click();
    await expect(panel(page).getByRole("button", { name: /^Stop\s*[1-9] s$/ })).toBeVisible();
    await panel(page).getByRole("button", { name: /^Stop/ }).click();
    await expect(prove(page)).toBeEnabled();
    await expect(verdict(page)).toBeHidden();
  });

  test("a change takes the verdict away, and only undo or a proof brings it back", async ({ designer, page }) => {
    await open(designer, puzzle(({ meaning }) => meaning!.rules.push({ use: "no repeats nearby", with: { digit: "@Write", touch: "by side" } })));
    const remove = (name: string) => rulesFor(page, name).first().getByRole("button", { name: "Remove this rule" }).click();
    const highest = async (number: string) => {
      await panel(page).getByLabel("Highest number").fill(number);
      await page.keyboard.press("Enter");
    };
    const draw = async (view: "Start" | "End", tool: string, at: Point) => {
      await designer.button(view).click();
      await designer.tool(tool).click();
      await designer.drag([at, at], "right");
      await show(designer);
    };
    const undo = () => page.keyboard.press("Control+z");
    const changes: [what: string, does: () => Promise<unknown>][] = [
      ["other numbers", () => highest("6")],
      ["another word in a rule", () => rulesFor(page, "everywhere").getByRole("combobox").selectOption("by side or corner")],
      ["another number in a rule", async () => {
        await rulesFor(page, "Black dot").getByRole("spinbutton").fill("3");
        await page.keyboard.press("Enter");
      }],
      ["a rule less", () => remove("Cage")],
      ["a rule more", async () => {
        await row(page, "Cage").click();
        await add(page, offers(page, "Cage"), "No digit repeats in a cage.");
      }],
    ];
    await prove(page).click();
    await expect(verdict(page)).toContainText("Exactly one answer");
    for (const [what, does] of changes) {
      await does();
      await expect(verdict(page), what).toBeHidden();
      await expect(prove(page), what).toBeEnabled();
      await undo();
      await expect(verdict(page), `${what}, taken back`).toContainText("Exactly one answer");
    }
    // Another proof for the changed puzzle doesn't touch the first one.
    await remove("Cage");
    await prove(page).click();
    await expect(verdict(page)).toContainText("More than one answer");
    await undo();
    await expect(verdict(page)).toContainText("Exactly one answer");
    await draw("Start", "Symbol", [4, 4.5]);
    await expect(verdict(page)).toBeHidden();
    await undo();
    await prove(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
    // What the player reads is nothing that the program proves anything about.
    await rulesFor(page, "Cage").getByRole("button", { name: "Put this sentence into the text for the player" }).click();
    await expect(page.getByRole("complementary", { name: "Rules for the player" })).toContainText("add up to its number");
    await expect(verdict(page)).toContainText("Exactly one answer");
  });

  test("a look at the drawing leaves the verdict, and so does a change that it isn't about", async ({ designer, page }, info) => {
    await open(designer, puzzle());
    await prove(page).click();
    await expect(verdict(page)).toContainText("It is the one in End.");
    for (const view of ["Start", "End", "Play"]) {
      await designer.button(view).click();
      await expect(panel(page)).toHaveCount(0);
      await expect(page.getByText("Exactly one answer")).toBeHidden();
      await show(designer);
      await expect(verdict(page), view).toContainText("Exactly one answer");
    }

    // The dots get another colour, and their rule goes along.
    await designer.button("Start").click();
    await designer.tool("Select").click();
    await designer.drag([[1.5, 4], [1.5, 4]]);
    await page.keyboard.down("Shift");
    await designer.drag([[4, 4.5], [4, 4.5]]);
    await page.keyboard.up("Shift");
    await page.getByRole("group", { name: "Ink", exact: true }).getByRole("button", { name: "Red", exact: true }).click();
    // No rule speaks about this one.
    await designer.tool("Symbol").click();
    await designer.drag([[2.5, 2.5], [2.5, 2.5]]);
    await show(designer);
    await expect(row(page, "dot")).toHaveCount(2);
    await expect(verdict(page)).toContainText("It is the one in End.");
    await page.screenshot({ path: info.outputPath("kept.png") });

    // How End goes with it is worked out again.
    await designer.button("End").click();
    await designer.tool("Text").click();
    await designer.drag([[0.5, 0.5], [0.5, 0.5]]);
    await page.keyboard.type("4");
    await show(designer);
    await expect(verdict(page)).toContainText("End has something else in 1 cell.");
  });

  test("a proof goes on while the author looks at the drawing", async ({ designer, page }) => {
    await open(designer, slow);
    const stop = panel(page).getByRole("button", { name: /^Stop/ });
    await prove(page).click();
    await designer.button("Start").click();
    await expect(panel(page)).toHaveCount(0);
    await page.waitForTimeout(2_100);
    await show(designer);
    await expect(stop).toHaveText(/[2-9] s$/);
    // Not after a change that it is about.
    await designer.button("Start").click();
    await designer.tool("Text").click();
    await designer.drag([[4.5, 0.5], [4.5, 0.5]]);
    await page.keyboard.type("2");
    await show(designer);
    await expect(stop).toBeHidden();
    await expect(verdict(page)).toBeHidden();
    // Another design ends it as well.
    await prove(page).click();
    await expect(stop).toBeVisible();
    await open(designer, puzzle());
    await expect(prove(page)).toBeEnabled();
    await expect(verdict(page)).toBeHidden();
  });

  test("a change ends the proof that is running", async ({ designer, page }) => {
    await open(designer, slow);
    const stop = panel(page).getByRole("button", { name: /^Stop/ });
    await prove(page).click();
    await expect(stop).toBeVisible();
    // The seconds go on beside a number that is being typed, and leave it alone.
    const highest = panel(page).getByLabel("Highest number");
    await highest.fill("14");
    await expect(stop).toHaveText(/[2-9] s$/);
    await expect(highest).toHaveValue("14");
    await page.keyboard.press("Enter");
    await expect(stop).toBeHidden();
    await expect(verdict(page)).toBeHidden();
    // Now there are enough numbers, which shows at once.
    await prove(page).click();
    await expect(verdict(page)).toContainText("More than one answer");
  });

  test("a proof that takes too long is no verdict", async ({ designer, page }) => {
    // In the worker a minute is over after a second.
    await page.route(/worker[^/]*\.js/, async (route) => {
      const response = await route.fetch();
      const body = `{ const now = performance.now.bind(performance); performance.now = () => 60 * now(); }\n${await response.text()}`;
      await route.fulfill({ response, body });
    });
    await open(designer, slow);
    await prove(page).click();
    await expect(verdict(page)).toContainText("Couldn't tell");
    await expect(verdict(page)).toContainText("A minute wasn't enough. That says nothing about the puzzle.");
    await panel(page).getByRole("button", { name: "Search for 10 minutes" }).click();
    await expect(panel(page).getByRole("button", { name: /^Stop/ })).toBeVisible();
    await expect(verdict(page)).toBeHidden();
    await expect(verdict(page)).toContainText("10 minutes weren't enough.", { timeout: 20_000 });
    await expect(panel(page).getByRole("button", { name: "Search for 60 minutes" })).toBeVisible();
  });
});
