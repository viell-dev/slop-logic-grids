/** The same pass decides what the solver may change and what the author sees when inspecting Start. */
import { cellRule, lockKey } from "../document/choices";
import { placeOf, type AnswerKind, type Key, type Lock, type Role } from "../document/design";
import type { DesignDocument } from "../document/document";
import { SHEET } from "../document/inks";
import { fillsPlace, paintOf } from "../document/texts";
import { gridOf, type Cell } from "../geometry/names";
import { contrast, inkOn } from "../sheet/contrast";

export interface LookGroup {
  look: Lock["look"];
  cells: boolean;
  override?: Role;
  /** A look can have both givens and scenery. For instance, only some texts might fit the keypad. */
  fixed: Key[];
  free: Key[];
}

export class StartRules {
  readonly groups = new Map<AnswerKind, Map<string, LookGroup>>();

  constructor(private readonly document: DesignDocument) {
    for (const [kind, tool] of Object.entries(document.play.answers ?? {})) {
      for (const rule of tool.locks ?? []) this.group(kind as AnswerKind, rule).override = rule.role;
    }
  }

  private group(kind: AnswerKind, rule: Lock): LookGroup {
    let groups = this.groups.get(kind);
    if (!groups) this.groups.set(kind, groups = new Map());
    const id = lockKey(rule);
    let group = groups.get(id);
    if (!group) {
      group = { look: rule.look, cells: cellRule(rule.role), fixed: [], free: [] };
      groups.set(id, group);
    }
    return group;
  }

  given(kind: AnswerKind, key: Key, look: Lock["look"], suggested: boolean): boolean {
    const group = this.group(kind, { look, role: "given" });
    const fixed = group.override ? group.override === "given" : suggested;
    (fixed ? group.fixed : group.free).push(key);
    return fixed;
  }

  /**
   * Suggest a stop only if distinct fills account for all blanks. Never split one look by grid or position. As long as
   * nothing is written, dark cells are stops for texts.
   */
  stops(kind: AnswerKind, grids: string[], occupied?: Pick<Set<Cell>, "has">): Set<Cell> {
    const skip = new Set<Cell>();
    const enabled = new Set(grids);
    const fills = new Map<LookGroup, Key[]>();
    const painted = new Set<Cell>();
    for (const [key, mark] of this.document.marks("start")) {
      const look = "text" in mark && fillsPlace(key, mark) ? paintOf(mark).look : mark.look;
      if (!("paint" in look)) continue;
      const cell = placeOf(key);
      if (!enabled.has(gridOf(cell)!) || !this.document.fields.of(cell)?.cells.has(cell) || painted.has(cell)) continue;
      painted.add(cell);
      const group = this.group(kind, { look, role: "skip" });
      if (!fills.has(group)) fills.set(group, []);
      fills.get(group)!.push(key);
    }
    if (!fills.size) return skip;
    const complete = new Set<string>();
    if (occupied) for (const id of grids) {
      const cells = this.document.fields.get(id)!.cells;
      complete.add(id);
      for (const cell of cells) if (!occupied.has(cell) && !painted.has(cell)) {
        complete.delete(id);
        break;
      }
    }
    for (const [group, keys] of fills) {
      const fixed = group.override ? group.override === "skip" : !occupied ? kind === "Write" && isDark(group.look) : keys.every((key) => {
        const cell = placeOf(key);
        return complete.has(gridOf(cell)!) && !occupied.has(cell);
      });
      const list = fixed ? group.fixed : group.free;
      for (const key of keys) {
        list.push(key);
        if (fixed) skip.add(placeOf(key));
      }
    }
    return skip;
  }
}

/** Whether what is written on the sheet could hardly be read on it. */
const isDark = (look: Lock["look"]): boolean => "paint" in look && typeof look.paint === "string" && look.paint !== "auto" && contrast(look.paint, inkOn(SHEET)) < 2;
