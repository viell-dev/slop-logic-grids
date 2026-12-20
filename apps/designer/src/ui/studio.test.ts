import { afterEach, describe, expect, it, vi } from "vitest";
import { gridPanel } from "../tools/grid";
import { saveFile, type FileHandle } from "./files";
import { changeLook } from "./gridEdits";
import { Studio } from "./studio";

vi.mock("./files", async (actual) => ({ ...(await actual<typeof import("./files")>()), saveFile: vi.fn() }));
vi.mock("../tools/grid", async (actual) => {
  const real = await actual<typeof import("../tools/grid")>();
  return { ...real, gridPanel: vi.fn(real.gridPanel) };
});
const saves = vi.mocked(saveFile);

type Saved = Awaited<ReturnType<typeof saveFile>>;
const HANDLE = { name: "chosen.json" } as FileHandle;

/** A file window that stays open until the test closes it. */
function fileWindow() {
  let choose!: (saved: Saved) => void;
  saves.mockReturnValueOnce(new Promise<Saved>((resolve) => (choose = resolve)));
  return (saved: Saved) => choose(saved);
}

const fills = (studio: Studio) => [...studio.document.toDesign().start.keys()].filter((key) => key.startsWith("fill|"));

afterEach(() => {
  saves.mockReset();
  vi.unstubAllGlobals();
});

describe("the Grid panel", () => {
  it("counts the cells of a grid when the grid changes, not after every mark drawn on it", () => {
    const studio = new Studio();
    studio.create({ kind: "square", columns: 50, rows: 50 });
    const panel = studio.state.grid;
    const counted = vi.mocked(gridPanel).mock.calls.length;
    const cells = [...studio.document.fields.list[0]!.cells].slice(0, 20);
    for (const cell of cells) studio.document.edit((draft) => draft.set("start", `fill|${cell}`, { look: { paint: "#22335c" } }));
    expect(vi.mocked(gridPanel).mock.calls.length).toBe(counted);
    expect(studio.state.grid).toBe(panel);
    studio.editGrid(changeLook({ frame: "heavy" }));
    expect(studio.state.grid?.look.frame).toBe("heavy");
    studio.document.undo();
    expect(studio.state.grid?.look.frame).toBe(panel?.look.frame);
  });
});

describe("saving", () => {
  it("leaves a design alone that was opened while an earlier one was being saved", async () => {
    const studio = new Studio();
    studio.setTitle("First");
    const choose = fileWindow();
    const saving = studio.save();
    studio.create({ kind: "square", columns: 3, rows: 3 });
    choose({ name: "First.json", handle: HANDLE });
    await saving;
    expect(studio.state.file).toBe("");
    expect(studio.state.changed).toBe(false);
    saves.mockResolvedValueOnce({ name: "Untitled puzzle.json" });
    await studio.save();
    expect(saves.mock.calls[1]![2]).toBeUndefined();
  });

  it("starts a second save when the first has ended, and sends it to the file the first one chose", async () => {
    const studio = new Studio();
    const choose = fileWindow();
    void studio.save();
    studio.setTitle("Later");
    saves.mockResolvedValueOnce({ name: "chosen.json", handle: HANDLE });
    const second = studio.save();
    await Promise.resolve();
    expect(saves).toHaveBeenCalledTimes(1);
    choose({ name: "chosen.json", handle: HANDLE });
    await second;
    expect(saves).toHaveBeenCalledTimes(2);
    expect(saves.mock.calls[1]![2]).toBe(HANDLE);
    expect(saves.mock.calls[1]![0]).toContain('"title": "Later"');
    expect(studio.state.changed).toBe(false);
  });

  it("goes on after a save that failed", async () => {
    const studio = new Studio();
    saves.mockRejectedValueOnce(new Error("The disk is full."));
    await studio.save();
    expect(studio.state.message).toBe("The file was not saved. The disk is full.");
    saves.mockResolvedValueOnce({ name: "a.json" });
    await studio.save();
    expect(studio.state.message).toBe("Saved as a.json");
  });
});

describe("a stroke of the keyboard", () => {
  it("is kept when the title changes, as a step of its own", () => {
    const studio = new Studio();
    studio.sheetKey("Enter", false);
    studio.setTitle("Kept");
    expect(fills(studio)).toHaveLength(1);
    studio.undo();
    expect(studio.state.title).toBe("");
    expect(fills(studio)).toHaveLength(1);
  });

  it("counts as unsaved work, so leaving asks first", async () => {
    const studio = new Studio();
    studio.sheetKey("Enter", false);
    expect(studio.state.changed).toBe(false);
    expect(studio.unsaved).toBe(true);
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    expect(await studio.mayLeave()).toBe(false);
    expect(confirm).toHaveBeenCalledOnce();
    expect(fills(studio)).toHaveLength(1);
  });
});
