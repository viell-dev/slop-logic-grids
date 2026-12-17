import type { FillMark, Paint } from "../document/design";
import { fillAt, setFill, type Edit } from "../document/fills";
import { startsErasing } from "../document/rules";
import type { Place } from "../geometry/names";
import { PaintStroke } from "../strokes/paint";
import type { DrawingTool, Ground, Keys } from "./tool";

/** Puts a paint on cells. */
export function fillTool(settings: { paint: Paint }): DrawingTool {
  const next = (): FillMark => ({ look: { paint: settings.paint } });
  const read = ({ document, drawing }: Ground) => {
    const marks = document.marks(drawing);
    return (key: string) => marks.get(key);
  };
  const erases = (ground: Ground, place: Place, keys: Keys) =>
    keys.erase || startsErasing(fillAt(read(ground), ground.field.lattice, place), next());
  const write = (ground: Ground, place: Place, erase: boolean): Edit[] =>
    setFill(read(ground), ground.field.lattice, place, erase ? undefined : next());

  return {
    aim: ({ field }, at) => field.lattice.cellAt(at),
    click: (ground, place, keys) => write(ground, place, erases(ground, place, keys)),
    start(ground, draft, press, keys) {
      let erase: boolean | null = null;
      return new PaintStroke(draft, ground.field.lattice, press, (place) => {
        erase ??= erases(ground, place, keys);
        for (const { key, value } of write(ground, place, erase)) draft.set(ground.drawing, key, value);
      });
    },
    sample: next,
  };
}
