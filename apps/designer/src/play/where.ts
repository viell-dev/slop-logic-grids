import type { AnswerKind, AnswerPlace, GridEntry } from "../document/design";
import type { DesignDocument } from "../document/document";
import type { Field } from "../geometry/fields";
import { gridOf, type Place } from "../geometry/names";
import type { Proposal } from "./proposal";

export const placeNames: Record<AnswerPlace, string> = {
  cell: "Cells", piece: "Pieces", side: "Sides", corner: "Corners", spot: "Spots", cut: "Cuts through cells",
};

/** Read the effective tool for either panel, including places suggested by End. */
export function whereFor(proposal: Proposal, kind: AnswerKind) {
  const tool = kind === "Write" ? proposal.write : kind === "Divide" ? proposal.division
    : [...proposal.brushes, ...proposal.pens].find((item) => item.name === kind);
  const places: AnswerPlace[] = kind === "Trace" || kind === "Divide"
    ? tool && "sidesOnly" in tool && tool.sidesOnly ? ["side"] : ["side", "cut"]
    : tool && "lands" in tool ? [...tool.lands] : ["cell"];
  return { grids: tool?.grids ?? [], places };
}

/** The order of the design, independent of the order of the answer or of ticking boxes. */
export function gridsFor(document: DesignDocument, kind: AnswerKind, suggested: ReadonlySet<string>): string[] {
  const ids = document.play.answers?.[kind]?.grids;
  const on = ids ? new Set(ids) : suggested;
  return [...document.grids.keys()].filter((id) => on.has(id));
}

/** A stroke in a clue block can reach a side or corner named by the grid or by a neighbouring block. */
export function allowsPlace(grids: string[], field: Field, place: Place): boolean {
  return grids.includes(field.id) && (!field.block || grids.includes(gridOf(place)!));
}

export function gridNames(grids: ReadonlyMap<string, GridEntry>) {
  const names = new Map<string, string>();
  const seen = new Set<string>();
  for (const [id, grid] of grids) {
    const name = grid.kind === "clues" ? grids.get(grid.of)!.name + " · " + grid.name : grid.name;
    let label = name;
    for (let n = 2; seen.has(label); n++) label = name + " (" + n + ")";
    seen.add(label);
    names.set(id, label);
  }
  return names;
}
