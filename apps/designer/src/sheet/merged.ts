/**
 * Fills and borders that are one path each and look the same, drawn as one path for each block of a grid. On a dense
 * grid they are most of the marks, and an element for each would be tens of thousands of them for the browser to keep
 * and to collect. The path lists the keys of its marks in `data-keys`, so that tests still find every mark.
 */
import { kindOf, type Key } from "../document/design";
import { compareKeys } from "../document/writeFile";
import type { Shape } from "./shapes";

const SVG = "http://www.w3.org/2000/svg";

interface Group {
  block: SVGSVGElement;
  attributes: Shape["attributes"];
  /** The marks in the group by their names in the sheet, with their keys and outlines. */
  members: Map<string, { key: Key; d: string }>;
  element: SVGPathElement | null;
}

/**
 * How a mark looks when it can be merged with others: the attributes of its one path apart from the outline. Null when
 * it cannot. Fills never overlap each other, nor do borders, so the order of the marks in a group does not show.
 */
export function mergedLook(key: Key, shapes: readonly Shape[]): string | null {
  const kind = kindOf(key);
  if ((kind !== "fill" && kind !== "border") || /\s/.test(key) || shapes.length !== 1) return null;
  const [shape] = shapes as [Shape];
  if (shape.tag !== "path" || shape.children?.length || shape.text !== undefined || typeof shape.attributes.d !== "string") return null;
  const { d: _, ...rest } = shape.attributes;
  return JSON.stringify(rest);
}

export class MergedPaths {
  private readonly groups = new Map<string, Group>();
  private readonly groupOf = new Map<string, string>();
  private readonly changed = new Set<string>();

  /** Puts a mark in the group of its block and its look, out of any other it was in. */
  put(name: string, key: Key, where: string, block: SVGSVGElement, look: string, shape: Shape): void {
    const id = `${where}\n${look}`;
    if (this.groupOf.get(name) !== id) this.take(name);
    let group = this.groups.get(id);
    if (!group) {
      const { d: _, ...attributes } = shape.attributes;
      group = { block, attributes, members: new Map(), element: null };
      this.groups.set(id, group);
    }
    group.members.set(name, { key, d: String(shape.attributes.d) });
    this.groupOf.set(name, id);
    this.changed.add(id);
  }

  /** Takes a mark out of its group, if it is in one. */
  take(name: string): void {
    const id = this.groupOf.get(name);
    if (id === undefined) return;
    this.groups.get(id)?.members.delete(name);
    this.groupOf.delete(name);
    this.changed.add(id);
  }

  /** Draws the group of a mark again, as when it is hidden or shown. */
  touch(name: string): void {
    const id = this.groupOf.get(name);
    if (id !== undefined) this.changed.add(id);
  }

  /** Draws every group that has changed. Hidden marks keep their keys and leave their outlines out. */
  draw(hidden: ReadonlySet<string>): void {
    for (const id of this.changed) {
      const group = this.groups.get(id);
      if (!group) continue;
      if (!group.members.size) {
        group.element?.remove();
        this.groups.delete(id);
        continue;
      }
      const members = [...group.members].sort(([, a], [, b]) => compareKeys(a.key, b.key));
      let { element } = group;
      if (!element) {
        element = group.element = group.block.ownerDocument.createElementNS(SVG, "path");
        for (const [name, value] of Object.entries(group.attributes)) element.setAttribute(name, String(value));
        group.block.append(element);
      }
      element.setAttribute("d", members.flatMap(([name, { d }]) => (hidden.has(name) ? [] : [d])).join(" "));
      element.setAttribute("data-keys", members.map(([, { key }]) => key).join(" "));
    }
    this.changed.clear();
  }

  clear(): void {
    this.groups.clear();
    this.groupOf.clear();
    this.changed.clear();
  }
}
