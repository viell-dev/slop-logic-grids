import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, type Ref } from "vue";
import { boundsOn, gridsOf } from "../document/placing";
import { isArrow } from "../geometry/arrows";
import { toField, toSheet, type Field } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { centreOf } from "../geometry/shape";
import type { Game, Tool } from "../play/game";
import type { Writing } from "../play/notes";
import type { Mode } from "../play/divide";
import { KEYS } from "../play/brushes";
import { answerSelection } from "../sheet/answerSelection";
import { mistakeCovers, mistakeShapes } from "../sheet/mistakes";
import { extentOf } from "../sheet/picture";
import { Sheet } from "../sheet/sheet";
import { UNIT } from "../sheet/units";
import { fromPixel, show, stepZoom, toPixel, wheelZoom, zoomAt, type View, type Size } from "../sheet/view";
import { cellWords } from "./words";
import { keepGame, keepHelpers, keepView, keptView } from "./keptGame";
import { altGr, numberKey } from "./shortcuts";
import type { Helpers } from "../play/guides";

/** Only the shell is reactive. The sheet hears each changed key directly, just as in the designer. */
export function usePlaySheet(game: Game, start: { view: View; size: Size } | undefined, help: Ref<boolean>, shortcuts: Map<string, string>) {
  const byNumber = new Map([...shortcuts].map(([value, digit]) => [digit, value]));
  const host = ref<HTMLElement>();
  const input = ref<HTMLTextAreaElement>();
  const where = ref("");
  const first = keptView(game) ?? start;
  let view = first?.view ?? { x: 0, y: 0, zoom: 1 };
  let size = first?.size ?? { width: 0, height: 0 };
  const zoom = ref(view.zoom);
  const canUndo = ref(false);
  const canRedo = ref(false);
  const selected = ref(0);
  const result = ref(game.result);
  // The fitted picture has its own zoom and position. Only the puzzle's view belongs in the saved game.
  const puzzleView = shallowRef<{ view: View; size: Size }>();
  const active = ref(game.active);
  const choice = ref(game.choice);
  const aim = ref(game.aim);
  const pipette = ref(false);
  const mode = ref(game.divider.mode);
  const pointer = ref<Mode>();
  const writing = ref(game.mode);
  const multiple = ref(game.multipleMode);
  const hidden = ref(game.hideNotes);
  const helpers = ref({ ...game.guides.helpers });
  const used = ref(game.usedUp());
  const saved = ref(true);
  const started = ref(false);
  const { sheet: document } = game;
  let sheet: Sheet;
  let drag: { id: number; field: Field; action: NonNullable<ReturnType<Game["drag"]>> } | undefined;
  let pan: { id: number; at: Point } | undefined;
  let compared: { revision: number; editing: Game["editing"]; outlines: ReturnType<typeof mistakeCovers> } | undefined;

  function showMistakes() {
    if (!game.proposal.ready || !helpers.value.mistakes) {
      if (compared) sheet.setOverlay([]);
      compared = undefined;
      return;
    }
    const { revision } = document;
    const { editing } = game;
    if (compared?.revision === revision && compared.editing === editing) return;
    compared = { revision, editing, outlines: mistakeCovers(game) };
    sheet.setOverlay(mistakeShapes(compared.outlines, view.zoom));
  }

  const setView = (next: View) => {
    if (compared && next.zoom !== view.zoom) sheet.setOverlay(mistakeShapes(compared.outlines, next.zoom));
    view = next;
    zoom.value = next.zoom;
    sheet.setView(view);
    if (game.active && !puzzleView.value) keepView(game, view, size);
  };
  function resize() {
    const { clientWidth: width, clientHeight: height } = host.value!;
    const next = { ...view, x: view.x + Math.round((width - size.width) / 2), y: view.y + Math.round((height - size.height) / 2) };
    size = { width, height };
    setView(next);
  }
  function fit() {
    const grids = puzzleView.value && boundsOn(gridsOf(document));
    setView(show(grids ?? extentOf(document, ["start", "end"]), size));
  }
  function home() {
    const main = document.fields.list[0]!;
    setView(show(boundsOn(puzzleView.value ? [main] : [main, ...main.blocks])!, size, 1));
  }
  function restorePuzzle() {
    if (!puzzleView.value) return;
    ({ view, size } = puzzleView.value);
    puzzleView.value = undefined;
    sheet.pictureOnly(false);
    resize();
  }
  function togglePicture() {
    if (drag || pan || game.result !== "match") return;
    if (puzzleView.value) restorePuzzle();
    else {
      leave();
      puzzleView.value = { view, size };
      sheet.pictureOnly(true);
      fit();
    }
    sheet.setSelection(answerSelection(game, !!puzzleView.value));
    focus();
  }
  const scale = (by: 1 | -1) => setView(zoomAt(view, [size.width / 2, size.height / 2], stepZoom(view.zoom, by)));
  const pixel = (event: MouseEvent): Point => {
    const { left, top } = host.value!.getBoundingClientRect();
    return [event.clientX - left, event.clientY - top];
  };
  function wheel(event: WheelEvent) {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1;
    const [dx, dy] = [event.deltaX * unit, event.deltaY * unit];
    if (event.ctrlKey || event.metaKey) setView(zoomAt(view, pixel(event), wheelZoom(view.zoom, dy, !event.deltaMode && Math.abs(dy) < 50)));
    else if (event.shiftKey && !dx) setView({ ...view, x: view.x - dy });
    else setView({ ...view, x: view.x - dx, y: view.y - dy });
  }

  function refresh(follow = false) {
    writing.value = game.mode;
    multiple.value = game.multipleMode;
    hidden.value = game.hideNotes;
    if (!drag && !pan) {
      showMistakes();
      used.value = game.usedUp();
      started.value = !!(game.marks.size || document.crossed.size || document.crosses.size || document.walls.size || document.notes.size);
      if (game.active) saved.value = keepGame(game);
    }
    active.value = game.active;
    mode.value = game.divider.mode;
    choice.value = game.choice;
    aim.value = game.aim;
    canUndo.value = document.canUndo;
    canRedo.value = document.canRedo;
    selected.value = game.selected.length;
    result.value = game.result;
    sheet.setSelection(answerSelection(game, !!puzzleView.value));
    const { cursor, proposal: { write } } = game;
    if (!cursor || !write || game.active !== "Write") {
      where.value = "";
      return;
    }
    const field = document.fields.of(cursor)!;
    const given = write.given.get(cursor);
    const value = given ? `Given ${given}` : write.skip.has(cursor) ? "Left out" : game.text(cursor) || "Empty";
    where.value = [cellWords(field, cursor), value, selected.value > 1 ? `${selected.value} selected` : ""].filter(Boolean).join(" · ");
    if (follow) {
      const [x, y] = toPixel(view, toSheet(field, centreOf(field.lattice, cursor)));
      const margin = field.unit * UNIT * view.zoom;
      const shift = (p: number, length: number) => {
        const edge = Math.min(margin, length / 2);
        return Math.max(edge, Math.min(length - edge, p)) - p;
      };
      const [dx, dy] = [shift(x, size.width), shift(y, size.height)];
      if (dx || dy) setView({ ...view, x: view.x + dx, y: view.y + dy });
    }
  }

  const focus = () => input.value!.focus({ preventScroll: true });
  function press(event: PointerEvent) {
    if (drag || pan || !event.isPrimary || ![0, 1, 2].includes(event.button)) return;
    focus();
    const at = pixel(event);
    if (event.button === 1) pan = { id: event.pointerId, at };
    else {
      const point = fromPixel(view, at);
      const field = game.active === "Write" ? document.fields.printedAt(point)[0] : document.fields.at(point);
      if (puzzleView.value && field?.block) return;
      if (!field) {
        if (game.active === "Write" && event.button === 0) act(() => game.deselect());
        return;
      }
      const action = game.drag(field, toField(field, point), event.button === 2, event.shiftKey);
      if (!action) return refresh();
      drag = { id: event.pointerId, field, action };
      refresh();
    }
    host.value!.setPointerCapture(event.pointerId);
  }
  function hover(event?: PointerEvent) {
    const point = event && fromPixel(view, pixel(event));
    const field = point && document.fields.printedAt(point)[0];
    const at = point && field && field.lattice.cellAt(toField(field, point));
    const cell = at && field?.cells.has(at) ? at : undefined;
    if (game.guides.hover === cell) return;
    game.guides.hover = cell;
    if (!drag) sheet.setSelection(answerSelection(game));
  }
  function leave() {
    pipette.value = false;
    pointer.value = undefined;
    if (game.guides.hover) hover();
  }
  function move(event: PointerEvent) {
    // A move after a missed release must not extend the stroke. A real pointerup supplies its own last point.
    if (event.type === "pointermove" && event.pointerType === "mouse" && !event.buttons && (drag ?? pan)?.id === event.pointerId) {
      return finish();
    }
    if (!puzzleView.value && helpers.value.pointer) hover(event);
    if (pan?.id === event.pointerId) {
      const at = pixel(event);
      setView({ ...view, x: view.x + at[0] - pan.at[0], y: view.y + at[1] - pan.at[1] });
      pan.at = at;
    } else if (drag?.id === event.pointerId) {
      drag.action.move(toField(drag.field, fromPixel(view, pixel(event))), event.shiftKey);
      refresh();
    } else if (!puzzleView.value && game.active === "Divide") {
      const point = fromPixel(view, pixel(event));
      const field = document.fields.at(point);
      pointer.value = field && game.proposal.division!.grids.includes(field.id)
        ? game.divider.at(field, toField(field, point), event.shiftKey) : undefined;
    } else if (!puzzleView.value && game.brush) {
      const point = fromPixel(view, pixel(event));
      const field = document.fields.at(point);
      pipette.value = !!field && !!game.clue(field, toField(field, point), event.shiftKey);
    }
  }
  function finish(cancel = false) {
    drag?.action.finish(cancel);
    // Keep the picture under the pointer for the entire stroke, even when it changes the answer.
    if (drag) restorePuzzle();
    drag = pan = undefined;
    refresh();
  }
  function release(event: PointerEvent) {
    if (event.pointerId !== (drag ?? pan)?.id) return;
    const cancel = event.type !== "pointerup";
    if (!cancel) move(event);
    finish(cancel);
  }
  function act(work: () => void, follow = false) {
    if (drag || pan) return;
    restorePuzzle();
    work();
    refresh(follow);
  }
  function toggle(name: keyof Helpers) {
    act(() => {
      game.guides.helpers[name] = helpers.value[name] = !helpers.value[name];
      if (name === "pointer") game.guides.hover = undefined;
      keepHelpers(game.guides.helpers);
      focus();
    });
  }
  const history = (action: Parameters<Game["history"]>[0]) => act(() => game.history(action), action === "restart");
  const type = (value: string, event?: MouseEvent | KeyboardEvent) => act(() => {
    game.type(value, event?.ctrlKey ? "Centre" : event?.shiftKey ? "Corner" : game.mode);
  });
  const setMultiple = (event: Event) => act(() => {
    game.setMultipleMode((event.target as HTMLSelectElement).value as Writing);
    focus();
  });
  const clear = (back = false) => act(() => game.clear(back));
  const use = (tool: Tool) => act(() => {
    game.use(tool);
    pipette.value = false;
    pointer.value = undefined;
    focus();
  });
  const pick = (index: number) => act(() => {
    game.pick(index);
    focus();
  });

  /** Composition and dead keys go through the input field, never through key names. */
  function typed(event: Event) {
    if ((event as InputEvent).isComposing) return;
    const field = input.value!;
    if (field.value) type(field.value);
    field.value = "";
  }
  function keydown(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229 || altGr(event)) return;
    const key = event.key;
    const run = (action: () => void) => {
      event.preventDefault();
      action();
    };
    if (key === "Escape") return run(() => {
      if (drag || pan) finish(true);
      else if (puzzleView.value) togglePicture();
      else if (event.target === input.value) host.value!.focus();
      else focus();
    });
    if (key === "F1" && game.active) return run(() => { help.value = !help.value; });
    const digit = numberKey(event);
    const writingHere = event.target === input.value && game.active === "Write";
    if (writingHere && !event.altKey && !event.metaKey) {
      if (key === " " && !event.ctrlKey) return run(() => act(() => game.cycle(event.shiftKey)));
      const choices = game.proposal.write!.choices;
      // On AZERTY the bare 5 key gives “(”. Keep the character if the author put it on the keypad.
      if (key === "Dead") return;
      const stroke = digit && (event.shiftKey || event.ctrlKey || game.mode === "Colour" || !choices.includes(key)) ? digit : key;
      const shortcut = byNumber.get(stroke);
      if (shortcut && (game.mode !== "Colour" || event.shiftKey || event.ctrlKey)) {
        return run(() => type(shortcut, event));
      }
      if (digit && (choices.includes(stroke) || (game.mode === "Colour" && !event.ctrlKey && !event.shiftKey))) {
        return run(() => type(stroke, event));
      }
      const value = [key, key.toUpperCase(), key.toLowerCase()].find((part) => choices.includes(part));
      if (event.ctrlKey && value && !["z", "y", "v", "c", "x", "a"].includes(key.toLowerCase())) {
        return run(() => type(value, event));
      }
      if (event.shiftKey && !event.ctrlKey && value) {
        return run(() => type(value, event));
      }
    }
    if (event.ctrlKey || event.metaKey) {
      if (key === "Enter") return run(() => act(() => game.check()));
      if (key === "0") return run(fit);
      if (key.toLowerCase() === "z") return run(() => history(event.shiftKey ? "redo" : "undo"));
      if (key.toLowerCase() === "y") return run(() => history("redo"));
      return;
    }
    if (event.altKey) {
      const tool = game.tools[Number(digit ?? key) - 1];
      if (tool) return run(() => use(tool));
      return;
    }
    if (key === "Home") return run(home);
    if (event.target !== input.value) return;
    if (game.active !== "Write") {
      if (digit || KEYS.includes(key.toLowerCase())) return run(() => type(digit ?? key));
      if (key === "+" || key === "=" || key === "-") return run(() => scale(key === "-" ? -1 : 1));
      return;
    }
    if (key === "Tab") return run(() => act(() => game.nextEmpty(event.shiftKey), true));
    if (isArrow(key)) return run(() => act(() => game.arrow(key, event.shiftKey), true));
    if (key === "Delete" || key === "Backspace") return run(() => clear(key === "Backspace"));
    if ((key === "+" || key === "=" || key === "-") && !game.proposal.write?.choices.includes(key)) return run(() => scale(key === "-" ? -1 : 1));
  }

  const observer = new ResizeObserver(resize);
  onMounted(() => {
    sheet = new Sheet(host.value!, document, ["start", "end"], true);
    if (first) resize();
    else {
      size = { width: host.value!.clientWidth, height: host.value!.clientHeight };
      fit();
    }
    observer.observe(host.value!);
    refresh();
    focus();
  });
  onDeactivated(() => {
    observer.disconnect();
    if (drag || pan) finish(true);
    leave();
  });
  onActivated(() => {
    observer.observe(host.value!);
    focus();
  });
  onBeforeUnmount(() => {
    observer.disconnect();
    game.guides.hover = undefined;
    drag?.action.finish(true);
    sheet.dispose();
  });
  return {
    host, input, where, zoom, canUndo, canRedo, selected, result, press, move, release, wheel, keydown, typed,
    focus, act, type, clear, history, scale, fit, home, active, use, choice, pick, pipette, mode, pointer, aim,
    writing, multiple, setMultiple, hidden, helpers, used, toggle, leave, saved, started, puzzleView, togglePicture,
  };
}
