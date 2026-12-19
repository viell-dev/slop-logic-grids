/** A sheet that follows changes of grids shows what one shows that is drawn anew, and leaves alone what has not changed. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { TRAYS } from "../document/clueBlocks";
import type { ClueBlock, Grid, GridLook, Key, Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign, newGrid, type Size } from "../document/newDesign";
import { reshape } from "../document/reshape";
import { halfName, spotName } from "../geometry/names";
import { sidesOf } from "../geometry/shape";
import { randomChange } from "../testing/changes";
import { chance } from "../testing/kinds";
import { drawnIn, fakePage } from "../testing/page";
import { clueGripsOf } from "../tools/clues";
import { resized } from "../tools/grid";
import { Sheet } from "./sheet";

afterEach(() => void vi.unstubAllGlobals());

// On dark paper Auto is light, so that a mark shows whether it knows which cells are printed.
const LOOK: GridLook = { dots: true, lines: "dotted", heavyEvery: 2, frame: "heavy", paper: "#22335c" };
const SIZES: Record<string, Size> = { squares: { kind: "square", columns: 5, rows: 4 }, triangles: { kind: "triangle", side: 2 } };

/** A grid with two clue blocks, one with trays and one with lines, a frame and paper, and a smaller grid over one of its corners. */
function design(size: Size): DesignDocument {
  const first = clueGripsOf(new DesignDocument(newDesign(size)).fields.get("g1")!);
  const sides = [first[0]!, first.find(({ axis }) => axis !== first[0]!.axis)!];
  const made = newDesign(size, LOOK, { sides, slots: 2 });
  [...made.grids].slice(1).forEach(([id, block], i) => made.grids.set(id, { ...(block as ClueBlock), look: i ? { lines: "solid", frame: "heavy", paper: "#ffffff" } : TRAYS }));
  made.grids.set("g2", { ...newGrid({ kind: "square", columns: 3, rows: 3 }, LOOK), at: [1.5, 1.5], unit: 0.5 });
  return new DesignDocument(made);
}

/** Draws marks of every kind on cells of the grids and slots of the clue blocks, their sides and corners, and takes a few away. */
function scatter(document: DesignDocument, random: () => number): void {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const ink = () => pick(["auto", "auto", "#c8452f"]);
  const look = {
    fill: () => ({ paint: pick<unknown>(["#1a2030", "#ffffff", "#c8452f80", { split: ["#1a2030", "#ffffff"] }]) }),
    border: () => ({ ink: ink(), width: pick([0.04, 0.12]), dash: pick(["solid", "dashed", "blank"]) }),
    text: () => ({ ink: ink(), size: 0.4, weight: 400, face: "sans", ...pick([{}, { backing: "halo" }, { backing: "disc" }, { backing: "place", backingPaint: pick(["#1a2030", "#ffffff"]) }]) }),
    symbol: () => ({ shape: pick(["chevron", "dot"]), ink: ink(), size: 0.3, line: pick(["cut", "join", "keep"]) }),
  };
  document.edit((draft) => {
    const put = (key: Key, mark: object) => draft.set(pick(["start", "start", "end"]), key, mark as Mark);
    const places: string[] = [];
    for (const { lattice, cells, clues } of document.fields.list) {
      const beside = clues ? [] : lattice.axes.flatMap((axis) => ([1, -1] as const).map((dir) => lattice.step(pick([...cells]), axis, dir)!.cell));
      for (const cell of [...cells, ...beside].filter(() => random() < 0.3)) {
        const [side, corner, spoke] = [pick(sidesOf(lattice, cell)), pick(lattice.corners(cell)), Math.floor(random() * lattice.corners(cell).length * 2)];
        places.push(cell, side, corner);
        const borders = [side, halfName(side, 0), halfName(side, 1)];
        const what = random();
        if (what < 0.2 && !document.get("start", `fill|${cell}`) && !document.get("end", `fill|${cell}`)) put(`fill|${cell}`, { look: look.fill(), from: 0 });
        else if (what < 0.5 && borders.every((place) => !document.get("start", `border|${place}`) && !document.get("end", `border|${place}`))) put(`border|${pick([side, side, ...borders])}`, { look: look.border() });
        else if (what < 0.7) put(`text|${pick([cell, side, corner, spotName(cell, spoke)])}`, { look: look.text(), text: pick(["7", "12"]) });
        else if (what < 0.9) put(`symbol|${pick([cell, side, side, corner])}`, { look: look.symbol(), turn: pick([0, 90, 180]) });
        else put(`area|#${document.nextNumber()}`, { look: { outline: "dashes", ink: ink(), width: 0.04, wash: "#c8452f40" }, cells: [cell, ...(beside.length ? [pick([...cells])] : [])].filter((one, i, all) => all.indexOf(one) === i) });
      }
    }
    if (places.length > 1) put(`line|#${document.nextNumber()}`, { look: { ink: ink(), width: 0.1, dash: "solid", ends: ["none", "none"] }, runs: [[pick(places), pick(places)]] });
    for (const drawing of ["start", "end"] as const) for (const key of [...document.marks(drawing).keys()]) if (random() < 0.15) draft.set(drawing, key, undefined);
  });
}

/** Moves one of the two grids, gives it cells of another size, or both. */
function placed(document: DesignDocument, random: () => number): [string, Grid] {
  const id = random() < 0.5 ? "g1" : "g2";
  const grid = document.grids.get(id) as Grid;
  const at = [Math.round(random() * 8) / 2, Math.round(random() * 8) / 2] as const;
  return [id, { ...grid, ...(random() < 0.7 ? { at } : {}), ...(random() < 0.5 ? { unit: random() < 0.5 ? 0.5 : 1.25 } : {}) }];
}

/** What has been drawn, whatever the order in which blocks that do not overlap were made, and the lines and dots of one path. */
const sorted = (host: HTMLElement) => Object.fromEntries(Object.entries(drawnIn(host)).map(([layer, blocks]) => [layer, blocks.map((block) => {
  if (layer === "printed") return block.replaceAll(/ d="([^"]*)"/g, (_, d: string) => ` d="${d.split(/(?=M)/).sort().join("")}"`);
  return block.includes("data-keys") ? block.split(/(?=<path)/).map((part) => part.replace("</svg>", "")).sort().join("") : block;
}).sort()]));

describe.each(Object.entries(SIZES))("A sheet with %s", (_, size) => {
  it.each(Array.from({ length: 6 }, (_, seed) => seed))("shows after every change of a grid what a new one shows (seed %i)", (seed) => {
    const page = fakePage();
    const random = chance(seed);
    const document = design(size);
    const hosts = [page.host(), page.host()] as const;
    new Sheet(hosts[0], document, ["start", "end"]);
    const steps: string[] = [];
    const compare = () => {
      page.frame();
      const fresh = new Sheet(hosts[1], document, ["start", "end"]);
      expect(sorted(hosts[0]), steps.slice(-3).join("\n")).toEqual(sorted(hosts[1]));
      fresh.dispose();
    };
    for (let i = 0; i < 16; i++) {
      scatter(document, random);
      // Now and then a change of the grid comes in the same frame as marks do.
      if (random() < 0.7) compare();
      const change = random() < 0.25 ? placed(document, random) : randomChange(document, random);
      steps.push(JSON.stringify(change));
      if (change) document.edit((draft) => reshape(document, draft, [change]));
      compare();
      if (random() < 0.3) {
        document.undo();
        steps.push("undo");
        compare();
      }
    }
  });
});

describe.each(Object.entries(SIZES))("A sheet with %s that goes from drawing to drawing", (_, size) => {
  it.each(Array.from({ length: 6 }, (_, seed) => seed))("shows what a new one shows (seed %i)", (seed) => {
    const page = fakePage();
    const random = chance(seed);
    const document = design(size);
    const hosts = [page.host(), page.host()] as const;
    const sheet = new Sheet(hosts[0], document);
    const views = [["start"], ["start", "end"], ["end"]] as const;
    let shown: (typeof views)[number] = views[0];
    const compare = () => {
      const fresh = new Sheet(hosts[1], document, shown);
      expect(sorted(hosts[0]), shown.join(" ")).toEqual(sorted(hosts[1]));
      fresh.dispose();
    };
    for (let i = 0; i < 20; i++) {
      scatter(document, random);
      // Now and then the drawing changes before what was drawn last, or a grid, shows.
      if (random() < 0.3) document.edit((draft) => reshape(document, draft, [placed(document, random)]));
      if (random() < 0.6) page.frame();
      shown = views[Math.floor(random() * 3)]!;
      sheet.show(shown);
      compare();
      scatter(document, random);
      page.frame();
      compare();
    }
  });

  it("shows again what the overlay hid of the drawing that was on top, also when it hides the same of the other one", () => {
    const page = fakePage();
    const document = design(size);
    const [cell] = document.fields.get("g1")!.cells;
    const key = `text|${cell}`;
    for (const drawing of ["start", "end"] as const) document.edit((draft) => draft.set(drawing, key, { look: { ink: "#1a2030", size: 0.5, weight: 400, face: "sans" }, text: drawing } as Mark), null);
    const host = page.host();
    const sheet = new Sheet(host, document, ["start", "end"]);
    const hidden = () => (["start text", "end text"] as const).filter((layer) => drawnIn(host)[layer]?.some((block) => block.includes(" hidden>")));
    sheet.setOverlay([], [key]);
    expect(hidden()).toEqual(["end text"]);
    sheet.show(["start"]);
    sheet.setOverlay([], [key]);
    expect(hidden()).toEqual(["start text"]);
    sheet.show(["start", "end"]);
    sheet.setOverlay([], [key]);
    expect(hidden()).toEqual(["end text"]);
  });

  it("draws only the marks of End when it comes or goes, and what they change", () => {
    const page = fakePage();
    const document = design(size);
    document.edit((draft) => {
      for (const cell of document.fields.get("g1")!.cells) draft.set("start", `text|${cell}`, { look: { ink: "#1a2030", size: 0.5, weight: 400, face: "sans" }, text: "7" } as Mark);
    });
    document.edit((draft) => draft.set("end", "line|#1", { look: { ink: "#c8452f", width: 0.1, dash: "solid", ends: ["none", "none"] }, runs: [["g1/f:0,1", "g1/f:1,1"]] } as unknown as Mark), "end");
    const sheet = new Sheet(page.host(), document);
    const made = vi.spyOn(globalThis.document, "createElementNS");
    sheet.show(["start", "end"]);
    expect(made.mock.calls.length).toBeLessThan(5);
    sheet.show(["start"]);
    expect(made.mock.calls.length).toBeLessThan(5);
  });
});

describe("A grid that is moved", () => {
  it("takes along what is drawn on it, and only its lines and areas are drawn again", () => {
    const page = fakePage();
    const document = design({ kind: "square", columns: 20, rows: 20 });
    document.edit((draft) => {
      for (const cell of document.fields.get("g1")!.cells) draft.set("start", `text|${cell}`, { look: { ink: "auto", size: 0.5, weight: 400, face: "sans" }, text: "7" } as Mark);
      const line = { look: { ink: "auto", width: 0.1, dash: "solid", ends: ["none", "none"] }, runs: [["g1/f:19,3", "g2/f:0,0"]] } as unknown as Mark;
      draft.set("start", "line|#1", line);
    });
    const host = page.host();
    new Sheet(host, document);
    const line = () => drawnIn(host)["start line"]!.join("");
    const [before, texts] = [line(), drawnIn(host)["start text"]!.map((block) => block.replace(/^.*?</, "<"))];
    const made = vi.spyOn(globalThis.document, "createElementNS");
    document.edit((draft) => reshape(document, draft, [["g1", { ...(document.grids.get("g1") as Grid), at: [-30, 2], unit: 0.75 }]]));
    page.frame();
    expect(made.mock.calls.length).toBeLessThan(5);
    expect(line()).not.toBe(before);
    expect(drawnIn(host)["start text"]!.map((block) => block.replace(/^.*?</, "<"))).toEqual(texts);
    expect(drawnIn(host)["start text"]!.every((block) => block.startsWith("translate(-1680px, 112px) scale(0.75) "))).toBe(true);
  });
});

describe("A pull", () => {
  const pulled = (axis: string, lines: number) => {
    const page = fakePage();
    const document = design({ kind: "square", columns: 30, rows: 30 });
    document.edit((draft) => {
      for (const cell of document.fields.get("g1")!.cells) draft.set("start", `text|${cell}`, { look: { ink: "auto", size: 0.5, weight: 400, face: "sans" }, text: "7" } as Mark);
    });
    const host = page.host();
    new Sheet(host, document);
    const made = vi.spyOn(globalThis.document, "createElementNS");
    const { grid, lattice } = document.fields.get("g1")!;
    document.edit((draft) => reshape(document, draft, [["g1", resized(grid, lattice, axis, 1, lines)]]));
    page.frame();
    return made.mock.calls.length;
  };

  it("makes few elements anew, however many there are", () => {
    // The printed lines of the blocks at that side, the frame, and the paper.
    expect(pulled("y", -1)).toBeLessThan(40);
    expect(pulled("x", 1)).toBeLessThan(40);
  });

  it("keeps a frame above the lines of its grid or clue block, and a later one above both", () => {
    const page = fakePage();
    const document = design(SIZES.squares!);
    const host = page.host();
    new Sheet(host, document);
    const { grid, lattice } = document.fields.get("g1")!;
    document.edit((draft) => reshape(document, draft, [["g1", resized(grid as Grid, lattice, "y", 1, 12)]]));
    page.frame();
    const fresh = page.host();
    new Sheet(fresh, document);
    const frames = (blocks: string[]) => blocks.map((block) => (block.includes('stroke-linejoin="miter"') ? "frame" : "lines")).join(" ");
    expect(frames(drawnIn(host).printed!)).toMatch(/^((lines )+frame ?){3}$/);
    expect(frames(drawnIn(host).printed!)).toBe(frames(drawnIn(fresh).printed!));
  });
});
