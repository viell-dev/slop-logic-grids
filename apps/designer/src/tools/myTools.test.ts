import { describe, expect, it } from "vitest";
import { freeName, LONGEST_NAME, readMyTools, tidy, withTool, writeMyTools } from "./myTools";
import { PICTURE_START, sameSettings, toolsets, type ReadyMade } from "./readyMade";

const wall = (name: string, width = 0.12): ReadyMade => ({ name, tool: "border", settings: { ink: "auto", width, dash: "solid" } });

describe("My tools, as the browser keeps them", () => {
  const every: ReadyMade[] = [
    ...toolsets(PICTURE_START).flatMap(({ name, tools }) => tools.map((ready): ReadyMade => ({ ...ready, name: `${name}: ${ready.name}` }))),
    { name: "Clue", tool: "text", settings: { ink: "#fff8e0", size: 0.45, weight: 700, face: "book", backing: "disc", backingPaint: { split: ["#22335c", "#c8452f"] }, lands: "spot", turn: -90, single: false, continues: true, facing: 135 } },
    { name: "Block", tool: "symbol", settings: { shape: { cells: [[0, 0], [1, 0]] }, ink: "#22335c80", size: 0.8, open: true, line: "join", lands: "piece", turn: 45, aims: false } },
    { name: "Letter", tool: "symbol", settings: { shape: { character: "Å" }, ink: "auto", size: 0.8, line: "cut", lands: "corner", turn: 0, aims: true } },
    { name: "Route", tool: "line", settings: { ink: "#c8452f", width: 0.1, dash: "dotted", ends: ["bulb", "arrow"], apart: true, through: "corner" } },
    { name: "Label", tool: "text", settings: { ink: "auto", size: 0.4, weight: 400, face: "sans", runsOn: true, lands: "free", turn: -90, single: false, continues: false } },
    { name: "Pill", tool: "line", settings: { ink: "auto", width: 0.06, dash: "solid", ends: ["ring", "arrow"], through: "cell", over: 2 } },
    { name: "Region", tool: "area", settings: { outline: "sides", ink: "auto", width: 0.1, round: true, wash: "#2f9c9540", label: false } },
    { name: "Waves", tool: "fill", settings: { paint: { pattern: "dots", ink: "#2f9c95" } } },
  ];

  it("come back as they were, every sort of them", () => {
    const read = readMyTools(writeMyTools(every));
    expect(read.map(({ name }) => name)).toEqual(every.map(({ name }) => name));
    read.forEach((tool, i) => expect(sameSettings(tool, every[i]), tool.name).toBe(true));
  });

  it("are none where there is nothing, or nothing that can be read", () => {
    for (const text of [null, "", "[", "{}", "null", '"tools"', "[1, null, []]"]) expect(readMyTools(text)).toEqual([]);
  });

  it("leave out a tool that is damaged or not known, and keep the others", () => {
    const damaged = [
      { ...wall("No width"), settings: { ink: "auto", dash: "solid" } },
      { ...wall("Not a colour"), settings: { ink: "javascript:1", width: 0.1, dash: "solid" } },
      { ...wall(" ") },
      { name: "Not a tool", tool: "eraser", settings: {} },
      { name: "Not a place", tool: "line", settings: { ink: "auto", width: 0.1, dash: "solid", ends: ["none", "none"], through: "sky" } },
      { ...wall("Wall", 0.3) },
    ];
    expect(readMyTools(JSON.stringify([wall("Wall"), ...damaged, wall("Thin", 0.05)]))).toEqual([wall("Wall"), wall("Thin", 0.05)]);
  });

  it("take in nothing else that is written with them", () => {
    const more = { ...wall("Wall"), run: "x", settings: { ...wall("Wall").settings, onclick: "x" } };
    expect(readMyTools(JSON.stringify([more]))).toEqual([wall("Wall")]);
  });
});

describe("a change of My tools", () => {
  const tools = [wall("A"), wall("B"), wall("C")];
  const names = (list: readonly ReadyMade[]) => list.map(({ name }) => name).join(" ");

  it("puts a new tool last, and one with a name that is there in its place", () => {
    expect(names(withTool(tools, wall("D")))).toBe("A B C D");
    const changed = withTool(tools, wall("B", 0.3));
    expect(names(changed)).toBe("A B C");
    expect(changed[1]).toEqual(wall("B", 0.3));
  });

  it("leaves a tool where it is when it gets another name, also one that another tool had", () => {
    expect(names(withTool(tools, wall("D"), "B"))).toBe("A D C");
    expect(names(withTool(tools, wall("C"), "A"))).toBe("C B");
  });

  it("tidies a name, and counts on where it is taken", () => {
    expect(tidy("  A   long\tname ")).toBe("A long name");
    expect([...tidy("é".repeat(99))]).toHaveLength(LONGEST_NAME);
    const long = "é".repeat(LONGEST_NAME);
    expect(tidy(freeName([wall(long)], long))).toBe(`${"é".repeat(LONGEST_NAME - 2)} 2`);
    expect([freeName(tools, "D"), freeName(tools, "A"), freeName([...tools, wall("A 2")], "A")]).toEqual(["D", "A 2", "A 3"]);
  });
});
