/** The puzzles that newcomers gave their rules, as they left them. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DesignDocument } from "../document/document";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { engine, withEngine } from "../testing/engine";
import { meaningOf } from "../testing/meaning";

const folder = new URL("../../../../docs/trials/rules-view/puzzles/", import.meta.url);
const names = readdirSync(folder).map((file) => file.replace(".json", ""));
const textOf = (name: string) => readFileSync(new URL(`${name}.json`, folder), "utf8");

/** Those with another number of answers than one, as whoever made them found out by trying all. */
const NONE = ["clay-tablet", "eaves", "sea-glass", "understory", "windbreak"];
const MORE = ["harbour", "latticework", "rain-gauge", "slate-roof", "stillwater", "sundial", "waymark"];

describe("the puzzles of the trial", () => {
  it.each(names)("%s opens, and saving it gives the same bytes", (name) => {
    expect(writeDesign(readDesign(textOf(name)))).toBe(textOf(name));
  });

  it.runIf(withEngine).each(names)("%s has as many answers as its rules in words say", (name) => {
    const document = new DesignDocument(readDesign(textOf(name)));
    const proof = engine.prove(meaningOf(document).puzzle.file(document.meaning.rules), { ms: 20_000 });
    expect(proof).toMatchObject({ verdict: NONE.includes(name) ? "none" : MORE.includes(name) ? "more" : "one" });
  }, 60_000);
});
