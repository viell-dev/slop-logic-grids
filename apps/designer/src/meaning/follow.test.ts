import { describe, expect, it } from "vitest";
import type { Ink, Key, Mark } from "../document/design";
import type { DesignDocument } from "../document/document";
import { cage, digit, documentOf, dot, meaningOf, square, text } from "../testing/meaning";
import { Selecting } from "../tools/select";
import { Studio } from "../ui/studio";
import { changeMeaning } from "./edits";

const [A, B] = ["area|#1", "area|#2"] as [Key, Key];
const MARKS: Record<Key, Mark> = {
  [A]: cage("0,0", "0,1"), [B]: cage("1,0", "2,0"), "text|g1/f:0,0#0": text("3", { size: 0.3 }), "symbol|g1/e:1,1,W": dot(), "symbol|g1/e:2,1,W": dot(),
};
/** Draws two cages and two dots, and gives each sort a rule. */
function ruled(document = documentOf(square(3), {})): DesignDocument {
  document.edit((draft) => { for (const [key, mark] of Object.entries(MARKS)) draft.set("start", key as Key, mark); });
  document.edit((draft) => draft.set("end", "text|g1/f:2,2", digit("1")), "end");
  const { drawn } = meaningOf(document);
  changeMeaning(document, () => ({
    marks: Object.fromEntries(drawn.map(({ id, sort }) => [id, sort])),
    rules: drawn.map(({ id }) => ({ use: "every size", with: { group: ["given", `@${id}`], size: 2 } })),
  }));
  return document;
}
/** The names of all sorts of marks, with how many marks there are, and the colour that a rule looks for. */
const sorts = (document: DesignDocument) => meaningOf(document).drawn.map(({ id, keys, sort }) => [id, keys.length, "ink" in sort.look && sort.look.ink]);
function recolour(document: DesignDocument, ink: Ink, ...keys: Key[]) {
  const select = new Selecting(document);
  select.take(keys);
  select.restyle({ ink: "#123456" });
  select.restyle({ ink });
  select.settle();
}

describe("What is said about some marks", () => {
  const before = [["m1", 2, "auto"], ["m2", 2, "auto"]];

  it("goes along when all of them get another look, at once or one after the other", () => {
    const document = ruled();
    expect(sorts(document)).toEqual(before);
    recolour(document, "#c8452f", A, B);
    expect(sorts(document)).toEqual([["m1", 2, "#c8452f"], ["m2", 2, "auto"]]);
    document.undo();
    expect(sorts(document)).toEqual(before);
    recolour(document, "#c8452f", A);
    expect(sorts(document)).toEqual([["m1", 1, "auto"], ["m3", 1, "#c8452f"], ["m2", 2, "auto"]]);
    recolour(document, "#c8452f", B);
    expect(sorts(document)).toEqual([["m1", 2, "#c8452f"], ["m2", 2, "auto"]]);
  });

  it("goes along when a colour changes everywhere", () => {
    const studio = new Studio();
    studio.create(square(3));
    ruled(studio.document);
    recolour(studio.document, "#c8452f", A, B);
    studio.changeEverywhere("#c8452f", "#2f9c95");
    studio.settleLook();
    expect(sorts(studio.document)).toEqual([["m1", 2, "#2f9c95"], ["m2", 2, "auto"]]);
  });

  it("stays behind when they join others that something else is said about", () => {
    const document = ruled();
    document.edit((draft) => draft.set("start", "symbol|g1/e:1,2,W", dot("#c8452f")));
    changeMeaning(document, (meaning) => ({ ...meaning, marks: { ...meaning.marks, m3: { ...meaning.marks.m2!, look: dot("#c8452f").look } }, rules: [...meaning.rules, { use: "x", with: { y: "@m3" } }] }));
    recolour(document, "#c8452f", "symbol|g1/e:1,1,W", "symbol|g1/e:2,1,W");
    expect(sorts(document)).toEqual([["m1", 2, "auto"], ["m3", 3, "#c8452f"], ["m2", 0, "auto"]]);
  });
});
