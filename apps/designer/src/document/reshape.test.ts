/** What happens to the marks when a grid or a clue block changes: they stay with their lines, under the one name that counts. */
import { describe, expect, it } from "vitest";
import { runsOf } from "../geometry/cells";
import type { ClueSide } from "../geometry/clues";
import { KINDS } from "../geometry/kinds";
import { halfName, readPlace, type Place } from "../geometry/names";
import { outlineOf, sidesOf, subtract } from "../geometry/shape";
import { clueGripsOf } from "../tools/clues";
import { printedOf, resized } from "../tools/grid";
import { chance } from "../testing/kinds";
import { blockId, newBlock } from "./clueBlocks";
import { placeOf, type Grid, type GridEntry, type Key, type Mark } from "./design";
import { DesignDocument } from "./document";
import { newDesign, type Size } from "./newDesign";
import { readDesign } from "./readFile";
import { hiddenClues, reshape, slotsInUse, touching } from "./reshape";
import { writeDesign } from "./writeFile";

const TOP: ClueSide = { axis: "y", end: "start" };
const LEFT: ClueSide = { axis: "x", end: "start" };
const squares = (columns: number, rows: number): Size => ({ kind: "square", columns, rows });
const ink = { look: { ink: "#22335c", width: 0.12, dash: "solid" } } as Mark;
const text = (words: string) => ({ look: { size: 0.5, ink: "auto", face: "sans", weight: 400 }, text: words }) as unknown as Mark;

function design(size: Size, sides: readonly ClueSide[], slots: number, marks: Readonly<Record<Key, Mark>> = {}): DesignDocument {
  const document = new DesignDocument(newDesign(size, undefined, { sides, slots }));
  document.edit((draft) => Object.entries(marks).forEach(([key, mark]) => draft.set("start", key, mark)));
  return document;
}
const base = (document: DesignDocument) => KINDS[grid(document).kind].lattice("g1/");
const grid = (document: DesignDocument) => document.grids.get("g1") as Grid;
const set = (document: DesignDocument, ...entries: (readonly [string, GridEntry | undefined])[]) => document.edit((draft) => reshape(document, draft, entries));
const pull = (document: DesignDocument, axis: string, end: 1 | -1, lines: number) => set(document, ["g1", resized(grid(document), base(document), axis, end, lines)]);
function cut(document: DesignDocument, ...cells: string[]): void {
  const left = printedOf(base(document), grid(document));
  for (const cell of cells) if (!left.delete(`g1/${cell}`)) left.add(`g1/${cell}`);
  set(document, ["g1", { ...grid(document), cells: runsOf(base(document), left) }]);
}
const keys = (document: DesignDocument) => [...document.marks("start").keys()].sort();

describe("A change of the grid", () => {
  it("gives a border beside the last stack the name of the next one, and the old name back", () => {
    const document = design(squares(3, 3), [TOP], 2, { "border|g1.top/e:2;0,H": ink, [`border|${halfName("g1.top/e:2;1,H", 1)}`]: ink });
    pull(document, "y", 1, 1);
    // The half keeps its end: outward on the old side, outward on the new one.
    expect(keys(document)).toEqual(["border|g1.top/e:3;0,L", `border|${halfName("g1.top/e:3;1,L", 1)}`].sort());
    pull(document, "y", 1, -1);
    expect(keys(document)).toEqual(["border|g1.top/e:2;0,H", `border|${halfName("g1.top/e:2;1,H", 1)}`].sort());
  });

  it("leaves clues and the borders before their line alone when lines come and go", () => {
    const marks = { "text|g1.top/f:0;0": text("4"), "text|g1.top/f:2;1": text("7"), "border|g1.top/e:2;0,L": ink, "border|g1.top/e:1;1,A": ink };
    const document = design(squares(3, 3), [TOP], 2, marks);
    pull(document, "y", -1, 2);
    pull(document, "x", -1, 3);
    expect(keys(document)).toEqual(Object.keys(marks).sort());
  });

  it("hides the clues of a line that goes, and shows them again with it", () => {
    const document = design(squares(3, 3), [TOP], 2, { "text|g1.top/f:2;0": text("7"), "text|g1.top/f:2;1": text("2"), "text|g1.top/f:1;0": text("1"), "border|g1.top/e:2;0,L": ink });
    pull(document, "y", 1, -1);
    expect(hiddenClues(document)).toBe(2);
    // The border between the last two stacks belongs to the one that is left.
    expect(keys(document)).toContain("border|g1.top/e:1;0,H");
    expect(() => readDesign(writeDesign(document.toDesign()))).not.toThrow();
    pull(document, "y", 1, 1);
    expect(hiddenClues(document)).toBe(0);
    expect(keys(document)).toEqual(["border|g1.top/e:2;0,L", "text|g1.top/f:1;0", "text|g1.top/f:2;0", "text|g1.top/f:2;1"]);
  });

  it("moves the marks at a step to the name that counts there, and back", () => {
    // Between the second and third column, two slots out. A cell cut from the third one lets its stack stand one lower.
    const document = design(squares(3, 3), [TOP], 3, { "border|g1.top/e:1;0,L": ink, "border|g1.top/e:2;1,H": ink });
    cut(document, "f:2,0");
    expect(keys(document)).toEqual(["border|g1.top/e:1;0,L", "border|g1.top/e:2;1,H"]);
    pull(document, "y", 1, 1);
    // The new fourth column is full, so what was the second slot of the third is level with its first.
    expect(keys(document)).toEqual(["border|g1.top/e:1;0,L", "border|g1.top/e:3;0,L"]);
    const { lattice } = document.fields.get("g1.top")!;
    expect(lattice.beside("g1.top/e:3;0,L")).toEqual(["g1.top/f:2;1", "g1.top/f:3;0"]);
  });

  it("keeps one border where two lines have become one", () => {
    const document = design(squares(2, 2), [TOP], 1, { "border|g1.top/e:1;0,H": ink });
    pull(document, "y", 1, -1);
    document.edit((draft) => draft.set("start", "border|g1.top/e:0;0,H", { look: { ...(ink.look as object), width: 0.06 } } as Mark));
    pull(document, "y", 1, 1);
    expect(keys(document).filter((key) => key.endsWith("1;0,L"))).toEqual(["border|g1.top/e:1;0,L"]);
  });

  it("prefers a border that shows to one that was hidden", () => {
    // Both of the last columns go, one comes back, and gets a thin border on its free side.
    const document = design(squares(3, 2), [TOP], 1, { "border|g1.top/e:2;0,L": ink });
    pull(document, "y", 1, -2);
    expect(keys(document)).toEqual(["border|g1.top/e:2;0,L"]);
    pull(document, "y", 1, 1);
    const thin = { look: { ...(ink.look as object), width: 0.06 } } as Mark;
    document.edit((draft) => draft.set("start", "border|g1.top/e:1;0,H", thin));
    pull(document, "y", 1, 1);
    expect([...document.marks("start")]).toEqual([["border|g1.top/e:2;0,L", thin]]);
  });

  it("takes the stops of a line and the marks of End along", () => {
    const document = design(squares(3, 3), [TOP], 2);
    document.edit((draft) => {
      draft.set("end", "line|#1", { look: { ink: "#22335c", width: 0.1 }, runs: [["g1.top/v:2;0,H", "g1.top/v:2;1,H"]] } as unknown as Mark);
      draft.set("end", "text|g1.top/v:2;0,H", text("3"));
    });
    pull(document, "y", 1, 1);
    expect((document.get("end", "line|#1") as unknown as { runs: Place[][] }).runs).toEqual([["g1.top/v:3;0", "g1.top/v:3;1"]]);
    expect([...document.marks("end").keys()]).toContain("text|g1.top/v:3;0");
  });
});

describe("A clue block", () => {
  const marks = {
    "text|g1.top/f:0;1": text("4"), "fill|g1/f:0,0": { look: { paint: "#22335c" } } as Mark,
    "line|#7": { look: { ink: "#22335c", width: 0.1 }, runs: [["g1/f:0,0", "g1.top/f:0;0"]] } as unknown as Mark,
  };

  it("takes every mark that touches it away with it, and Undo brings all back as it was", () => {
    const document = design(squares(3, 3), [TOP, LEFT], 2, marks);
    const before = writeDesign(document.toDesign());
    expect(touching(document, "g1.top")).toBe(2);
    set(document, ["g1.top", undefined]);
    expect(keys(document)).toEqual(["fill|g1/f:0,0"]);
    expect([...document.grids.keys()]).toEqual(["g1", "g1.left"]);
    document.undo();
    // Also the order, which decides what a line of two blocks is called.
    expect([...document.grids.keys()]).toEqual(["g1", "g1.top", "g1.left"]);
    expect(writeDesign(document.toDesign())).toBe(before);
  });

  it("tells how many slots are in use, also by a line that is gone for now and by a mark beside the block", () => {
    const document = design(squares(3, 3), [TOP], 4, { "text|g1.top/f:2;1": text("4"), "border|g1.top/e:0;0,A": ink });
    expect(slotsInUse(document, "g1.top")).toBe(2);
    pull(document, "y", 1, -1);
    expect(slotsInUse(document, "g1.top")).toBe(2);
    document.edit((draft) => draft.set("end", "text|g1.top/f:0;4", text("9")));
    expect(slotsInUse(document, "g1.top")).toBe(4);
    expect(slotsInUse(document, "g1")).toBe(0);
  });

  it("counts the corners of a slot from the same one, whatever side of the grid its stack stands on", () => {
    // The \\ strips of a hexagon begin at its top and at its upper left side, where the slots slant another way. Cuts and
    // spots are counted from the first corner, and must not move when the outline changes.
    for (const end of ["start", "end"] as const) {
      const { lattice, cells, clues } = design({ kind: "triangle", side: 3 }, [{ axis: "q", end }], 2).fields.list[1]!;
      const [x, y] = clues!.outward;
      const outward = [...cells].map((cell) => outlineOf(lattice, cell).findIndex((p, i, ring) => {
        const [dx, dy] = subtract(ring[(i + 1) % 4]!, p);
        return Math.abs(dx * y - dy * x) < 1e-6 && dx * x + dy * y > 0;
      }));
      expect(new Set(outward).size).toBe(1);
      expect(new Set([...cells].map((cell) => outlineOf(lattice, cell).map((p, i, ring) => subtract(ring[(i + 1) % 4]!, p).map((v) => v.toFixed(3)).join()).join(" "))).size).toBe(2);
    }
  });

  it("keeps its names when another one comes to stand beside it", () => {
    // On triangles the first stack of one direction touches the last one of the next.
    const size: Size = { kind: "triangle", side: 2 };
    const document = design(size, [{ axis: "r", end: "start" }], 1);
    const own = document.fields.get("g1.left")!;
    const before = new Map([...own.cells].flatMap((cell) => own.lattice.corners(cell).map((corner) => [corner, own.lattice.point(corner, cell)] as const)));
    const side = { axis: "s", end: "end" } as const;
    set(document, [blockId(document.grids, "g1", "triangle", side), newBlock("g1", "triangle", side, 1, { boxes: "none" })]);
    // The block listed first keeps its names.
    const now = document.fields.get("g1.left")!;
    for (const [corner, point] of before) expect(now.lattice.point(corner, now.lattice.cells(corner)[0]!)).toEqual(point);
  });
});

/** A change such as the Grid tool and its panel make, chosen by chance. */
function randomChange(document: DesignDocument, random: () => number): [string, GridEntry | undefined] | null {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const now = grid(document);
  const lattice = base(document);
  const field = document.fields.get("g1")!;
  const axis = pick(lattice.axes);
  const kind = random();
  if (kind < 0.3) return ["g1", resized(now, lattice, axis, pick([1, -1]), pick([1, 1, 2, -1, -1, -2]))];
  if (kind < 0.65) {
    const cells = printedOf(lattice, now);
    const touched = pick([...cells]);
    const other = pick([touched, ...lattice.axes.flatMap((way) => [1, -1].map((dir) => lattice.step(touched, way, dir as 1 | -1)!.cell))]);
    if (cells.has(other) && cells.size > 1) cells.delete(other);
    else cells.add(other);
    return ["g1", { ...now, cells: runsOf(lattice, cells) }];
  }
  if (kind < 0.75) return ["g1", { ...now, gaps: random() < 0.5 ? [] : [{ axis, before: pick([1, 2, 3]), size: pick([0.3, 1]) }] }];
  if (kind < 0.85 && field.blocks.length) {
    const { id, block } = pick(field.blocks);
    return [id, { ...block!, depth: Math.max(1, slotsInUse(document, id), pick([1, 2, 3])), gap: pick([0, 0.12]), slot: pick([1, 1, 0.5]) }];
  }
  if (kind < 0.9 && field.blocks.length > 1) return [pick(field.blocks).id, undefined];
  const free = clueGripsOf(field).filter((grip) => !grip.block);
  if (!free.length) return null;
  const side = pick(free);
  return [blockId(document.grids, "g1", now.kind, side), newBlock("g1", now.kind, side, pick([1, 2]), { boxes: "none" })];
}

/** Draws borders, texts and a line at places in and beside the clue blocks. */
function scatter(document: DesignDocument, random: () => number): void {
  const blocks = document.fields.get("g1")!.blocks.filter(({ cells }) => cells.size);
  document.edit((draft) => {
    for (const { lattice, cells } of blocks) {
      for (const cell of cells) {
        if (random() < 0.3) draft.set("start", `text|${cell}`, text("1"));
        const corners = lattice.corners(cell);
        const i = Math.floor(random() * 4);
        const side = lattice.side(corners[i]!, corners[(i + 1) % 4]!)!;
        const halves = [0, 1].map((end) => halfName(side, end as 0 | 1));
        if (random() < 0.5 && ![side, ...halves].some((place) => document.get("start", `border|${place}`))) draft.set("start", `border|${random() < 0.7 ? side : halves[0]!}`, ink);
        if (random() < 0.15) draft.set("end", `text|${corners[i]!}`, text("2"));
      }
    }
  });
}

/** Where a side lies on the sheet, whatever its name is. */
function spotOf(document: DesignDocument, side: Place): string | null {
  const field = document.fields.of(side)!;
  const [cell] = field.lattice.beside(side);
  if (!cell) return null;
  return field.lattice.ends(side).map((corner) => field.lattice.point(corner, cell).map((v) => (v + 0).toFixed(6)).join()).sort().join(" ");
}

/** A slot, and which of its sides in the order of its outline. */
interface SlotSide { slot: Place; index: number }
const sidesNow = (document: DesignDocument, slot: Place) => {
  const { lattice } = document.fields.of(slot) ?? {};
  return lattice?.corners(slot).length ? sidesOf(lattice, slot) : [];
};

/** The whole borders that show, each with the side of the slot that it is named after, and those of the other slots beside it. */
function shownBorders(document: DesignDocument): { key: Key; own: SlotSide | undefined; others: SlotSide[] }[] {
  const shown: { key: Key; own: SlotSide | undefined; others: SlotSide[] }[] = [];
  const spots = new Map<string, Key>();
  for (const key of keys(document)) {
    const place = placeOf(key);
    if (!key.startsWith("border|") || readPlace(place)?.kind !== "side") continue;
    const spot = spotOf(document, place);
    if (spot === null) continue;
    // One line on the sheet has one name. The names do not see gaps, which can bring two lines together.
    if (!grid(document).gaps.length) expect(spots.get(spot), `${key} lies on it too`).toBeUndefined();
    spots.set(spot, key);
    const { blocks } = document.fields.get("g1")!;
    const sides = blocks.flatMap(({ lattice }) => lattice.beside(place)).map((slot) => ({ slot, index: sidesNow(document, slot).indexOf(place) }));
    const named = place.replace("/e:", "/f:").replace(/,[ALH]$/, "");
    shown.push({ key, own: sides.find(({ slot }) => slot === named), others: sides.filter(({ slot }) => slot !== named) });
  }
  return shown;
}

describe.each([["squares", squares(4, 4)], ["triangles", { kind: "triangle", side: 2 }]] as const)("Random changes on %s", (_, size) => {
  it.each(Array.from({ length: 5 }, (_, seed) => seed))("leave every mark with a name that counts, one for each line, and can be undone (seed %i)", (seed) => {
    const random = chance(seed);
    const first = clueGripsOf(design(size, [], 1).fields.get("g1")!);
    const document = design(size, [first[0]!, first.find((grip) => grip.axis !== first[0]!.axis)!], 2);
    const steps: string[] = [];
    for (let i = 0; i < 25; i++) {
      scatter(document, random);
      const texts = keys(document).filter((key) => key.startsWith("text|")).length;
      const before = shownBorders(document);
      steps.push(writeDesign(document.toDesign()));
      const change = randomChange(document, random);
      if (!change) continue;
      set(document, change);
      if (change[1]) expect(keys(document).filter((key) => key.startsWith("text|"))).toHaveLength(texts);

      const after = new Set(shownBorders(document).map(({ key }) => key));
      // A border stays at its side of the slot that it is named after, wherever that stands now. When the line of that
      // slot has no stack any more, the border stays with a slot on its other side.
      // Two that meet there become one, and a half stays when it was there first.
      const bordered = ({ slot, index }: SlotSide) => {
        const side = sidesNow(document, slot)[index]!;
        return after.has(`border|${side}`) || [0, 1].some((end) => document.get("start", `border|${halfName(side, end as 0 | 1)}`));
      };
      for (const { key, own, others } of before) {
        if (!own) continue;
        const left = others.filter(({ slot }) => sidesNow(document, slot).length);
        const stays = sidesNow(document, own.slot).length ? bordered(own) : !left.length || left.some(bordered);
        expect(stays, `${key} after ${JSON.stringify(change)}`).toBe(true);
      }
      // Reading a file checks that every name is one that counts.
      expect(() => readDesign(writeDesign(document.toDesign()))).not.toThrow();
    }
    while (steps.length) {
      const wanted = steps.pop()!;
      while (writeDesign(document.toDesign()) !== wanted) expect(document.undo()).not.toBeNull();
    }
  });
});
