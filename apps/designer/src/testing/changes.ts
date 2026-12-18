/** Changes of grids for tests that make many of them. */
import { blockId, newBlock } from "../document/clueBlocks";
import type { Grid, GridEntry } from "../document/design";
import type { DesignDocument } from "../document/document";
import { slotsInUse } from "../document/reshape";
import { runsOf } from "../geometry/cells";
import { KINDS } from "../geometry/kinds";
import { clueGripsOf } from "../tools/clues";
import { printedOf, resized } from "../tools/grid";

/** A change such as the Grid tool and its panel make, chosen by chance. It is about the grid `g1` and its clue blocks. */
export function randomChange(document: DesignDocument, random: () => number): [string, GridEntry | undefined] | null {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const now = document.grids.get("g1") as Grid;
  const lattice = KINDS[now.kind].lattice("g1/");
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
