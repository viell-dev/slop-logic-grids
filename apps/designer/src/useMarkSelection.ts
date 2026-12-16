import { computed, shallowRef } from "vue";
import type { Point, Rect } from "./canvasView";
import type { Drawing, Layout } from "./document";
import { hitsAt, inMarquee, markId, selectionTargets, type Mark } from "./selection";

type SelectionSource = { drawing: Drawing; layout: Layout; cols: number; rows: number; marks: Mark[] };

/** A box drag is a preview until release. Selection itself never enters the drawing or its history. */
export function useMarkSelection(
  source: SelectionSource,
  scale: () => number,
  labelBoxes: () => { id: string; box: Rect }[],
  apply: (marks: Mark[]) => void,
) {
  const targets = computed(() => selectionTargets(source.drawing, source, scale(), labelBoxes()));
  const drag = shallowRef<{ box: Rect; add: boolean } | null>(null);
  const marquee = computed(() => drag.value?.box ?? null);
  const visible = computed(() => {
    if (!drag.value) return source.marks;
    const inside = inMarquee(targets.value, drag.value.box);
    if (!drag.value.add) return inside;
    const original = new Set(source.marks.map(markId));
    return [...source.marks, ...inside.filter((mark) => !original.has(markId(mark)))];
  });
  const selectedIds = computed(() => new Set(visible.value.map(markId)));
  const outlines = computed(() => {
    if (!selectedIds.value.size) return [];
    return targets.value.filter((target) => selectedIds.value.has(markId(target)));
  });

  // Plain clicks at the same spot can reach a mark covered by a different layer.
  let previous: Point | null = null;
  function click(point: Point, toggle: boolean): void {
    const hits = hitsAt(targets.value, point);
    const first = hits[0];
    if (!first) {
      previous = null;
      if (!toggle) apply([]);
      return;
    }
    if (toggle) {
      previous = null;
      const key = markId(first);
      apply(selectedIds.value.has(key)
        ? source.marks.filter((mark) => markId(mark) !== key)
        : [...source.marks, first]);
      return;
    }
    const current = source.marks[0];
    const repeat = previous && Math.hypot(point.x - previous.x, point.y - previous.y) < 4;
    const index = repeat && current && source.marks.length === 1
      ? hits.findIndex((mark) => markId(mark) === markId(current)) : -1;
    previous = point;
    apply([hits[index + 1] ?? first]);
  }

  function boxTo(from: Point, to: Point, add: boolean): void {
    previous = null;
    const box = {
      x: Math.min(from.x, to.x), y: Math.min(from.y, to.y),
      width: Math.abs(from.x - to.x), height: Math.abs(from.y - to.y),
    };
    drag.value = { box, add };
  }

  function finish(): void {
    if (drag.value) apply(visible.value);
    drag.value = null;
  }

  function cancel(): void {
    drag.value = null;
  }

  return { marquee, selectedIds, outlines, click, boxTo, finish, cancel };
}
