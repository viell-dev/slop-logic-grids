/** The puzzles that newcomers gave their rules or put right, as they left them. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DesignDocument } from "../document/document";
import { kindOf } from "../document/design";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { matches, propose } from "../play/proposal";
import { engine, withEngine } from "../testing/engine";
import { meaningOf } from "../testing/meaning";

/** Those with another number of answers than one, as whoever made them found out by trying all. */
const NONE = ["clay-tablet", "eaves", "sea-glass", "understory", "windbreak"];
const MORE = ["harbour", "latticework", "rain-gauge", "slate-roof", "stillwater", "sundial", "waymark"];

describe.each([
  { trial: "rules-view", verdictOf: (name: string) => (NONE.includes(name) ? "none" : MORE.includes(name) ? "more" : "one") },
  { trial: "whole-way", verdictOf: () => "one" },
])("the puzzles of the trial $trial", ({ trial, verdictOf }) => {
  const folder = new URL(`../../../../docs/trials/${trial}/puzzles/`, import.meta.url);
  const names = readdirSync(folder).map((file) => file.replace(".json", ""));
  const textOf = (name: string) => readFileSync(new URL(`${name}.json`, folder), "utf8");

  it.each(names)("%s opens, and saving it gives the same bytes", (name) => {
    expect(writeDesign(readDesign(textOf(name)))).toBe(textOf(name));
  });

  it.runIf(withEngine).each(names)("%s has as many answers as its rules in words say", (name) => {
    const document = new DesignDocument(readDesign(textOf(name)));
    const proof = engine.prove(meaningOf(document).puzzle.file(document.meaning.rules), { ms: 20_000 });
    expect(proof).toMatchObject({ verdict: verdictOf(name) });
  }, 60_000);

  if (trial === "whole-way") it.each(names)("%s takes its answer from a solver, and not without one of its marks", (name) => {
    const document = new DesignDocument(readDesign(textOf(name)));
    const proposal = propose(document);
    expect(proposal.ready).toBe(true);
    const end = [...document.toDesign().end];
    const takes = (marks: typeof end) => {
      const walls = marks.filter(([key]) => proposal.division && kindOf(key) === "border");
      return matches(proposal, new Map(marks.filter((mark) => !walls.includes(mark))), new Map(walls));
    };
    expect(takes(end)).toBe(true);
    for (const mark of end) expect(takes(end.filter((other) => other !== mark)), mark[0]).toBe(false);
  });
});
