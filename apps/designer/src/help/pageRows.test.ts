import { expect, it } from "vitest";
import { drawnFor, layPage } from "../sheet/page";
import type { Shape } from "../sheet/shapes";
import { PAGE_HELP, pagePuzzle } from "./pageRows";

/** What each frame says, and how much wider than high it is. */
const SHOWS: Record<string, [words: string, digits: number, shape: "wide" | "high", also?: "clear" | "larger"][]> = {
  "The rules stand beside the puzzle or below.": [["Trio Rules • Use 1 to 3. • Repeat none.", 3, "wide"], ["Trio Rules • Use 1 to 3. • Repeat none.", 3, "high"]],
  "A few rules can have larger letters.": [["Trio Rules • Use 1 to 3. • Repeat none.", 3, "wide"], ["Trio Rules • Use 1 to 3. • Repeat none.", 3, "wide", "larger"]],
  "The name under By follows the title.": [["Trio", 3, "high"], ["Trio by Alex", 3, "high"]],
  "Start is the puzzle, End the solution.": [["Trio", 3, "high"], ["Trio", 9, "high"]],
  "Without a background, what is behind shows.": [["Trio", 3, "high"], ["Trio", 3, "high", "clear"]],
};
const textsOf = (shapes: readonly Shape[]): string[] => shapes.flatMap((shape) => shape.tag === "text" ? [shape.text ?? shape.children!.map(({ text }) => text).join("")] : textsOf(shape.children ?? []));

it("shows what each caption says, in few words", () => {
  const document = pagePuzzle();
  expect(PAGE_HELP.map(({ caption }) => caption)).toEqual(Object.keys(SHOWS));
  for (const { caption, pages } of PAGE_HELP) {
    expect(caption.split(/\s+/).length, caption).toBeLessThanOrEqual(8);
    const letters: number[] = [];
    const shown = pages.map((settings) => {
      const { shapes, bounds } = drawnFor(document, settings);
      const { words, width, height } = layPage(bounds, document, settings);
      letters.push(Number(words.at(-1)!.attributes["font-size"]));
      const also = settings.background === "none" ? ["clear"] : letters.length > 1 && letters.at(-1)! > letters[0]! && settings.name === "" ? ["larger"] : [];
      return [textsOf(words).join(" "), textsOf(shapes).length, width > height ? "wide" : "high", ...also];
    });
    expect(shown, caption).toEqual(SHOWS[caption]);
  }
});
