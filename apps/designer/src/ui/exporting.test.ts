import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { exportSettings, keepExportSettings, sizesFor } from "./exporting";

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } });
});
afterEach(() => { vi.unstubAllGlobals(); });

const FIRST = { drawing: "start", title: true, name: "", rules: "right", rulesTitle: "Rules", rulesSize: 1, background: "sheet", size: 1 } as const;

it("keeps the settings of every design, and gives a new one the name and the title of the rules that were used last", () => {
  expect(exportSettings("a")).toEqual(FIRST);
  keepExportSettings("a", { ...FIRST, drawing: "end", name: "Alex", rules: "below", rulesTitle: "", rulesSize: 1.4, background: "none", size: 3 });
  keepExportSettings("b", { ...FIRST, rulesSize: 2, name: "Sam", rulesTitle: "How to solve it" });
  expect(exportSettings("a")).toEqual({ drawing: "end", title: true, name: "Alex", rules: "below", rulesTitle: "", rulesSize: 1.4, background: "none", size: 3 });
  expect(exportSettings("c")).toEqual({ ...FIRST, name: "Sam", rulesTitle: "How to solve it" });
});

it("drops the settings of designs that were not exported for long", () => {
  for (let i = 0; i < 205; i++) keepExportSettings(`d${i}`, { ...FIRST, size: 3 });
  keepExportSettings("d5", { ...FIRST, size: 2 });
  expect(exportSettings("d4").size).toBe(1);
  expect(exportSettings("d5").size).toBe(2);
  expect(exportSettings("d204").size).toBe(3);
  expect(Object.keys((JSON.parse([...kept.values()][0]!) as { designs: object }).designs)).toHaveLength(200);
});

it.each(["{", "null", "[]", '{"designs":7}', '{"designs":{"a":{"rulesSize":40}}}', '{"designs":{"a":{"rulesSize":"2"}}}', '{"name":5,"designs":{"a":{"size":9,"rules":"left","title":"yes","name":[]}}}'])("reads %s as far as it makes sense", (text) => {
  kept.set("logic-grids/export/1", text);
  expect(exportSettings("a")).toEqual(FIRST);
  expect(exportSettings("constructor")).toEqual(FIRST);
});

it("works where the browser keeps nothing", () => {
  const refuse = () => { throw new Error("no"); };
  vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse });
  keepExportSettings("a", { ...FIRST, size: 3 });
  expect(exportSettings("a")).toEqual(FIRST);
});

it("offers the sizes that a browser can make, and takes the next smaller one where the chosen one is too large", () => {
  expect(sizesFor({ width: 1000, height: 500 }, 3)).toEqual({ possible: [1, 2, 3], size: 3 });
  expect(sizesFor({ width: 500, height: 6000 }, 3)).toEqual({ possible: [1, 2], size: 2 });
  expect(sizesFor({ width: 500, height: 6000 }, 1)).toEqual({ possible: [1, 2], size: 1 });
  expect(sizesFor({ width: 20_000, height: 10 }, 1)).toEqual({ possible: [], size: null });
});
