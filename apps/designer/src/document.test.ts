import { describe, expect, it } from "vitest";
import { type Design, FORMAT, newDesign, parseDesign, serializeDesign } from "./document.ts";

function sample(): Design {
  const doc = newDesign(3, 2);
  doc.title = "  Ünïcode 🧩 title\t";
  doc.rules = "Line one\r\n\n  indented — “quoted” 漢字​ ";
  doc.start.fills["0,0"] = "#112233";
  doc.start.fills["2,1"] = "#abcdef";
  doc.start.borders["h,0,0"] = { color: "#000000", width: 0.1 };
  doc.start.borders["h,2,2"] = { color: "#000000", width: 0.1 };
  doc.start.borders["v,3,1"] = { color: "#ff0000", width: 0.05 };
  doc.start.labels.push({ id: "a", x: -0.5, y: 2.75, text: " 1 ", color: "#333333", size: 0.6 });
  doc.end = { fills: { "1,1": "#00ff00" }, borders: {}, labels: [] };
  doc.end.labels.push({ id: "a", x: 10.25, y: -3, text: "", color: "#333333", size: 1 });
  return doc;
}

function withFile(change: (file: Record<string, unknown>) => void): string {
  const file = JSON.parse(serializeDesign(sample())) as Record<string, unknown>;
  change(file);
  return JSON.stringify(file);
}

describe("newDesign", () => {
  it("creates an untitled, empty design without an end state", () => {
    expect(newDesign(5, 7)).toEqual({
      title: "Untitled puzzle",
      rules: "",
      cols: 5,
      rows: 7,
      start: { fills: {}, borders: {}, labels: [] },
      end: null,
    });
  });

  it.each([0, 101, 2.5, Number.NaN, Number.POSITIVE_INFINITY, -1])(
    "rejects dimension %s",
    (size) => {
      expect(() => newDesign(size, 3)).toThrow(Error);
      expect(() => newDesign(3, size)).toThrow(Error);
    },
  );

  it("accepts the dimension limits", () => {
    expect(newDesign(1, 100).rows).toBe(100);
  });
});

describe("serializeDesign and parseDesign", () => {
  it("round-trips all data, Unicode and whitespace exactly", () => {
    const doc = sample();
    const text = serializeDesign(doc);
    expect(parseDesign(text)).toEqual(doc);
    expect(serializeDesign(parseDesign(text))).toBe(text);
  });

  it("writes a format marker and only the design's data", () => {
    const doc = sample() as Design & { extra?: string };
    doc.extra = "not data";
    (doc.start.labels[0] as Record<string, unknown>).selected = true;
    const file = JSON.parse(serializeDesign(doc)) as Record<string, unknown>;
    expect(Object.keys(file).sort()).toEqual(
      ["cols", "end", "format", "rows", "rules", "start", "title", "version"].sort(),
    );
    expect(file.format).toBe(FORMAT);
    expect(JSON.stringify(file)).not.toContain("selected");
  });

  it("keeps a null end state", () => {
    const doc = newDesign(2, 2);
    expect(parseDesign(serializeDesign(doc)).end).toBeNull();
  });

  it("refuses to serialize invalid data", () => {
    const doc = sample();
    doc.start.fills["3,0"] = "#000000";
    expect(() => serializeDesign(doc)).toThrow(/invalid cell/);
  });

  it("normalizes colors to lowercase", () => {
    const doc = sample();
    doc.start.fills["0,0"] = "#ABCDEF";
    expect(parseDesign(serializeDesign(doc)).start.fills["0,0"]).toBe("#abcdef");
  });
});

describe("parseDesign rejects malformed files", () => {
  const cases: [string, string][] = [
    ["non-JSON", "{nope"],
    ["a non-object", "[]"],
    ["null", "null"],
    ["a missing marker", withFile((f) => delete f.format)],
    ["another format", withFile((f) => (f.format = "something-else"))],
    ["another version", withFile((f) => (f.version = 2))],
    ["a fractional size", withFile((f) => (f.cols = 2.5))],
    ["an oversized grid", withFile((f) => (f.rows = 101))],
    ["a string size", withFile((f) => (f.cols = "3"))],
    ["a missing title", withFile((f) => delete f.title)],
    ["non-text rules", withFile((f) => (f.rules = 5))],
    ["a missing start", withFile((f) => delete f.start)],
    ["an undefined end", withFile((f) => delete f.end)],
  ];
  it.each(cases)("rejects %s", (_name, raw) => {
    expect(() => parseDesign(raw)).toThrow(Error);
  });

  function drawing(change: (start: Record<string, any>) => void): string {
    return withFile((f) => change(f.start as Record<string, any>));
  }

  const drawingCases: [string, string][] = [
    ["a fill outside the grid", drawing((d) => (d.fills["3,0"] = "#000000"))],
    ["a fill below the grid", drawing((d) => (d.fills["0,2"] = "#000000"))],
    ["a negative fill", drawing((d) => (d.fills["-1,0"] = "#000000"))],
    ["a non-canonical fill key", drawing((d) => (d.fills["01,0"] = "#000000"))],
    ["a bad fill color", drawing((d) => (d.fills["0,0"] = "red"))],
    ["a short fill color", drawing((d) => (d.fills["0,0"] = "#fff"))],
    ["a horizontal edge past the right", drawing((d) => (d.borders["h,3,0"] = { color: "#000000", width: 0.1 }))],
    ["a horizontal edge below the grid", drawing((d) => (d.borders["h,0,3"] = { color: "#000000", width: 0.1 }))],
    ["a vertical edge past the right", drawing((d) => (d.borders["v,4,0"] = { color: "#000000", width: 0.1 }))],
    ["a vertical edge past the bottom", drawing((d) => (d.borders["v,0,2"] = { color: "#000000", width: 0.1 }))],
    ["an unknown edge kind", drawing((d) => (d.borders["d,0,0"] = { color: "#000000", width: 0.1 }))],
    ["a zero border width", drawing((d) => (d.borders["h,0,0"] = { color: "#000000", width: 0 }))],
    ["a huge border width", drawing((d) => (d.borders["h,0,0"] = { color: "#000000", width: 5 }))],
    ["a border without color", drawing((d) => (d.borders["h,0,0"] = { width: 0.1 }))],
    ["labels that are not a list", drawing((d) => (d.labels = {}))],
    ["a label that is not an object", drawing((d) => (d.labels = ["x"]))],
    ["duplicate label ids", drawing((d) => d.labels.push({ ...d.labels[0] }))],
    ["an empty label id", drawing((d) => (d.labels[0].id = ""))],
    ["a far-away label", drawing((d) => (d.labels[0].x = 1e6))],
    ["a non-numeric label position", drawing((d) => (d.labels[0].y = "1"))],
    ["a zero label size", drawing((d) => (d.labels[0].size = 0))],
    ["a huge label size", drawing((d) => (d.labels[0].size = 100))],
    ["a non-text label", drawing((d) => (d.labels[0].text = 1))],
    ["a bad label color", drawing((d) => (d.labels[0].color = "#12345g"))],
  ];
  it.each(drawingCases)("rejects %s", (_name, raw) => {
    expect(() => parseDesign(raw)).toThrow(Error);
  });

  it("rejects non-finite numbers written as JSON overflow", () => {
    const raw = serializeDesign(sample()).replace('"x": -0.5', '"x": 1e999');
    expect(() => parseDesign(raw)).toThrow(/x/);
  });

  it("does not let __proto__ keys reach the prototype", () => {
    const raw = serializeDesign(sample()).replace('"fills": {', '"fills": {"__proto__": "#000000",');
    expect(() => parseDesign(raw)).toThrow(/invalid cell/);
  });

  it("validates the end drawing too", () => {
    const raw = withFile((f) => ((f.end as Record<string, any>).fills["9,9"] = "#000000"));
    expect(() => parseDesign(raw)).toThrow(/end\.fills/);
  });
});
