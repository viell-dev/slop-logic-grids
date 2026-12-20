/** When the open design is handed to the browser, and what comes of two tabs that do so with the same one. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Design } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { Keeping, type Heard } from "./keeping";
import { packed, unpacked, type DesignStore, type Keep } from "./keptDesigns";

/** A store as the browser's, where each thing that is asked for is done in its turn and answered later. */
class Memory implements Pick<DesignStore, "keep" | "leave"> {
  readonly designs = new Map<string, { design: Design; stamp: string }>();
  readonly left: Keep[] = [];
  leave(keep: Keep): void { this.left.push(keep); }
  writes = 0;
  full = false;
  keep({ design, stamp, known, copyId }: Keep): Promise<string> {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (this.full) return reject(new Error("It is full."));
        const there = this.designs.get(design.id);
        const id = there && !known.has(there.stamp) ? copyId : design.id;
        this.designs.set(id, { design: unpacked(design), stamp });
        this.writes++;
        resolve(id);
      }, 5);
    });
  }
  marks = () => [...this.designs.values()].map(({ design }) => [...design.start.keys()].map((key) => key.split(":")[1]));
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function tab(store: Memory, design = newDesign({ kind: "square", columns: 4, rows: 4 }), stamp: string | null = null) {
  const document = new DesignDocument(design);
  const heard = { kept: vi.fn(), copied: vi.fn(), refused: vi.fn() } satisfies Heard;
  const keeping = new Keeping(store as unknown as DesignStore, document, stamp, heard);
  document.onTouched(() => keeping.soon());
  const paint = (cell: string) => document.edit((draft) => draft.set("start", `fill|g1/f:${cell}`, { look: { paint: "#22335c" } }));
  return { document, keeping, heard, paint };
}

it("packs a design in portions and unpacks it as it was", async () => {
  const design = { ...newDesign({ kind: "triangle", side: 2 }), title: "“A”\n", colours: ["#22335c" as const] };
  for (let i = 0; i < 1200; i++) design.start.set(`text|#${i}`, { look: { ink: "auto", size: 0.5, weight: 400, face: "sans" }, text: `${i}`, at: `@${i},0` });
  design.end.set("line|#1300", { look: { ink: "auto", width: 0.1, dash: "solid", ends: ["none", "arrow"] }, runs: [["@0,0", "@1,0"]] });
  const pauses = vi.fn(() => Promise.resolve(() => true));
  const text = await packed(design, pauses);
  expect([text.start.length, text.end.length, pauses.mock.calls.length]).toEqual([3, 1, 2]);
  expect(unpacked(text)).toEqual(design);
});

describe("keeping the open design", () => {
  it("takes the steps of a moment together, and no step twice", async () => {
    const store = new Memory();
    const { keeping, heard, paint } = tab(store);
    expect(keeping.behind).toBe(false);
    for (const cell of ["0,0", "1,0", "2,0"]) paint(cell);
    expect(keeping.behind).toBe(true);
    await vi.runAllTimersAsync();
    expect([store.writes, keeping.behind]).toEqual([1, false]);
    expect(store.marks()).toEqual([["0,0", "1,0", "2,0"]]);
    await keeping.now();
    expect([store.writes, heard.kept.mock.calls.length]).toEqual([1, 1]);
  });

  it("leaves out the stroke in the making, as it can still be dropped", async () => {
    const store = new Memory();
    const { document, keeping, paint } = tab(store);
    paint("0,0");
    const draft = document.begin();
    draft.set("start", "fill|g1/f:0,0", undefined);
    draft.set("start", "fill|g1/f:1,0", { look: { paint: "#c8452f" } });
    draft.set("about", "title", "Not yet");
    draft.set("grids", "g1", undefined);
    void keeping.now();
    await vi.runAllTimersAsync();
    expect(store.marks()).toEqual([["0,0"]]);
    const { design } = store.designs.get(document.id)!;
    expect([design.title, [...design.grids.keys()]]).toEqual(["", ["g1"]]);
    draft.commit();
    await vi.runAllTimersAsync();
    expect(store.marks()).toEqual([["1,0"]]);
  });

  it("hands over the last step of a page that closes without waiting for anything, also in the middle of a write", async () => {
    const store = new Memory();
    const { document, keeping, paint } = tab(store);
    paint("0,0");
    void keeping.now();
    await vi.advanceTimersByTimeAsync(1);
    paint("1,0");
    document.begin().set("start", "fill|g1/f:2,0", { look: { paint: "#c8452f" } });
    keeping.leave();
    // No timer runs from here on, only what is done at once.
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(store.writes).toBe(0);
    expect(store.left.map(({ design }) => [...unpacked(design).start.keys()])).toEqual([["fill|g1/f:0,0", "fill|g1/f:1,0"]]);
    // The page stays after all, and the step is kept once more with a stamp that the tab knows.
    await vi.runAllTimersAsync();
    expect(keeping.behind).toBe(false);
    expect(store.marks()).toEqual([["0,0", "1,0"]]);
    expect(store.left[0]!.known.has(store.designs.get(document.id)!.stamp)).toBe(true);
    keeping.leave();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(store.left).toHaveLength(1);
  });

  it("does not put an older state in the place of one that was handed over while it was packing", async () => {
    const store = new Memory();
    const { document, keeping, paint } = tab(store, newDesign({ kind: "square", columns: 30, rows: 30 }));
    const cells = Array.from({ length: 800 }, (_, i) => `${i % 30},${Math.floor(i / 30)}`);
    document.edit((draft) => { for (const cell of cells) draft.set("start", `fill|g1/f:${cell}`, { look: { paint: "#22335c" } }); });
    // It has packed the first portion and waits before the second one.
    await vi.advanceTimersByTimeAsync(225);
    paint("29,29");
    keeping.leave();
    await vi.runAllTimersAsync();
    expect(store.left.map(({ design }) => unpacked(design).start.size)).toEqual([801]);
    expect([store.writes, store.designs.get(document.id)!.design.start.size, keeping.behind]).toEqual([1, 801, false]);
  });

  it("goes on as a copy where another tab has written since, with all that it has asked for", async () => {
    const store = new Memory();
    const first = tab(store);
    first.paint("0,0");
    await vi.runAllTimersAsync();
    const { design, stamp } = store.designs.get(first.document.id)!;
    const second = tab(store, { ...design, start: new Map(design.start) }, stamp);
    second.paint("1,0");
    await vi.runAllTimersAsync();
    // The second step is made before the answer to the first one comes.
    first.paint("2,0");
    void first.keeping.now();
    await vi.advanceTimersByTimeAsync(1);
    first.paint("3,0");
    void first.keeping.now();
    await vi.runAllTimersAsync();
    expect(first.heard.copied).toHaveBeenCalledOnce();
    expect(second.heard.copied).not.toHaveBeenCalled();
    expect(first.document.id).not.toBe(second.document.id);
    expect(store.marks()).toEqual([["0,0", "1,0"], ["0,0", "2,0", "3,0"]]);
    // From now on each writes its own.
    first.paint("0,1");
    second.paint("0,2");
    await vi.runAllTimersAsync();
    expect(store.marks()).toEqual([["0,0", "1,0", "0,2"], ["0,0", "2,0", "3,0", "0,1"]]);
    expect(first.heard.copied).toHaveBeenCalledOnce();
  });

  it("stays behind where the browser refuses, and makes up for it with the next step", async () => {
    const store = new Memory();
    const { keeping, heard, paint } = tab(store);
    store.full = true;
    paint("0,0");
    await vi.runAllTimersAsync();
    expect(keeping.behind).toBe(true);
    expect(heard.refused).toHaveBeenCalledWith(new Error("It is full."));
    store.full = false;
    paint("1,0");
    await vi.runAllTimersAsync();
    expect(keeping.behind).toBe(false);
    expect(store.marks()).toEqual([["0,0", "1,0"]]);
    expect(heard.copied).not.toHaveBeenCalled();
  });
});
