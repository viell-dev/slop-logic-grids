import { Fields } from "../geometry/fields";
import { withinLimit, type Place } from "../geometry/names";
import { keyOf, placeOf, withLeftOut, type BorderMark, type Design, type GridEntry, NO_MEANING, type Ink, type Key, type Mark, type MarkKind, type Meaning, type Play } from "./design";
import { inksOfGrid, inksOfMark, isOwn } from "./inks";
import { answerInks } from "./choices";
import { same } from "./same";
import { startSays } from "./says";

/** A game's notes, crosses and Divide borders travel through history but never into a design. */
export interface Notes { corner?: string[]; centre?: string[]; colour?: Ink }
export interface Maps {
  grids: GridEntry; start: Mark; end: Mark; about: string; play: Play; meaning: Meaning;
  crosses: true; walls: BorderMark; notes: Notes; crossed: true;
}
export type MapName = keyof Maps;
export type Drawing = "start" | "end";

/** One value before and after. Every edit is a list of these, and nothing else changes a design. */
export interface Change<M extends MapName = MapName> {
  map: M;
  key: string;
  before: Maps[M] | undefined;
  after: Maps[M] | undefined;
}

/** What has another value than before. The new value is in the document. */
export interface Touched { map: MapName; key: string }

/**
 * A change in the making. Its values count at once, so that what is drawn shows while the pointer is down. They are kept
 * as one step of the history, or dropped as if nothing had happened.
 */
export interface Draft {
  get<M extends MapName>(map: M, key: string): Maps[M] | undefined;
  set<M extends MapName>(map: M, key: string, value: Maps[M] | undefined): void;
  /** How many values have been set. Going back to a length puts back what was there at that moment. */
  readonly length: number;
  rewind(length: number): void;
  /**
   * Work that a drag can do only once it has ended, as comparing a whole line with the others. It runs when the draft is
   * kept, as part of it, and not when it is dropped.
   */
  settle(work: () => void): void;
  commit(): void;
  drop(): void;
}

/**
 * What an edit has changed, and the drawing it was made in. Grids, colours and the title belong to the design, and to
 * neither. Marks that were moved to the other drawing are in `to` afterwards.
 */
interface Step { changes: Change[]; drawing: Drawing | null; to: Drawing | null }
export interface PlayHistory { steps: Change[][]; position: number; running: number }

export class DesignDocument {
  private name: string;
  private readonly maps: { [M in MapName]: Map<string, Maps[M]> };
  private readonly ownColours: Ink[];
  private readonly past: Step[] = [];
  private readonly future: Step[] = [];
  private readonly listeners = new Set<(touched: readonly Touched[]) => void>();
  private draft: Draft | null = null;
  /** What the draft in the making has changed, with the values from before. */
  private making: readonly { map: MapName; key: string; value: Maps[MapName] | undefined }[] = [];
  /** The keys with a number after `~`, by drawing and the key without it: the few places with more than one mark of a kind. */
  private readonly numbered = new Map<string, Set<Key>>();
  /** The lines, areas and free marks of each drawing, which have a number in place of a place. */
  private readonly loose: Record<Drawing, Set<Key>> = { start: new Set(), end: new Set() };
  private placed: Fields | null = null;
  /** The fields as they were lately. A drag on a grid goes back to those it started from before every step. */
  private lately: readonly Fields[] = [];
  /** The order of the grids and clue blocks. One that is taken away comes back in its old place, as names depend on it. */
  private readonly listed = new Map<string, number>();
  private running: number;
  /** Goes up with every step that is kept, undone or redone. */
  revision = 0;
  /** Hears how many marks of End a step has left out, as Start says the same. */
  onLeftOut: ((marks: number) => void) | null = null;

  constructor(design: Design, play?: PlayHistory) {
    this.name = design.id;
    this.maps = {
      grids: new Map(design.grids),
      start: new Map(design.start),
      end: new Map(design.end),
      about: new Map([["title", design.title], ["rules", design.rules]]),
      play: new Map(design.play ? [["settings", design.play]] : []),
      meaning: new Map(design.meaning ? [["all", design.meaning]] : []),
      crosses: new Map(),
      walls: new Map(),
      notes: new Map(),
      crossed: new Map(),
    };
    for (const id of this.maps.grids.keys()) this.listed.set(id, this.listed.size);
    for (const drawing of ["start", "end"] as const) for (const key of this.maps[drawing].keys()) this.number(drawing, key, true);
    this.ownColours = [...design.colours];
    this.noteColours([...this.maps.grids.values()].flatMap(inksOfGrid));
    this.noteColours([...this.maps.start.values(), ...this.maps.end.values()].flatMap(inksOfMark));
    if (design.play) this.noteColours(answerInks(design.play));
    const numbers = [...this.maps.start.keys(), ...this.maps.end.keys()].map((key) => Number(/\|#(\d+)$/.exec(key)?.[1] ?? 0));
    this.running = numbers.reduce((a, b) => Math.max(a, b), 0);
    if (play) {
      if (!Number.isSafeInteger(play.position) || play.position < 0 || play.position > play.steps.length ||
          !Number.isSafeInteger(play.running) || play.running < this.running) throw new Error("Unreadable play history");
      this.running = play.running;
      for (const changes of play.steps.slice().reverse()) {
        for (const change of changes) {
          if (!["end", "crosses", "walls", "notes", "crossed"].includes(change.map)) throw new Error("Unknown play change");
        }
        this.future.push({ changes, drawing: "end", to: "end" });
      }
      while (this.past.length < play.position) this.redo();
    }
  }

  /** A game starts empty. Its undo steps also describe the current drawing, without a second copy of the marks. */
  playHistory(): PlayHistory {
    const steps = [...this.past, ...this.future.slice().reverse()].map((step) => step.changes);
    return { steps, position: this.past.length, running: this.running };
  }

  get id(): string { return this.name; }
  get title(): string { return this.maps.about.get("title") ?? ""; }
  get rules(): string { return this.maps.about.get("rules") ?? ""; }
  get play(): Play { return this.maps.play.get("settings") ?? {}; }
  get meaning(): Meaning { return this.maps.meaning.get("all") ?? NO_MEANING; }
  get notes(): ReadonlyMap<Place, Notes> { return this.maps.notes; }
  get crossed(): ReadonlyMap<Key, true> { return this.maps.crossed; }
  get walls(): ReadonlyMap<Key, BorderMark> { return this.maps.walls; }
  get crosses(): ReadonlyMap<string, true> { return this.maps.crosses; }
  get grids(): ReadonlyMap<string, GridEntry> { return this.maps.grids; }
  get colours(): readonly Ink[] { return this.ownColours; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  /** What stands for the step that an undo would take back, to remember something about it. */
  get lastStep(): object | undefined { return this.past.at(-1); }
  marks(drawing: Drawing): ReadonlyMap<Key, Mark> { return this.maps[drawing]; }
  /** The lines, areas and free marks, which can lie anywhere. Where another mark is, its name says. */
  anywhere(drawing: Drawing): ReadonlySet<Key> { return this.loose[drawing]; }

  /** The marks of one kind on one place: the first one, then the others in the order of their numbers. */
  at(drawing: Drawing, kind: MarkKind, place: Place): Key[] {
    const key = keyOf(kind, place);
    const first = this.maps[drawing].has(key) ? [key] : [];
    const more = this.numbered.size ? this.numbered.get(`${drawing} ${key}`) : undefined;
    return more ? [...first, ...[...more].sort((a, b) => numberOf(a) - numberOf(b))] : first;
  }

  /** Where the grids and clue blocks lie, worked out again only when one of them changes. */
  get fields(): Fields {
    if (!this.placed) {
      this.placed = new Fields(this.maps.grids, this.lately);
      this.lately = [this.placed, ...this.lately].slice(0, 3);
    }
    return this.placed;
  }

  get<M extends MapName>(map: M, key: string): Maps[M] | undefined {
    return this.maps[map].get(key);
  }

  /**
   * One of the design's own colours gives its place in their list to another that is not there yet, when it is changed in
   * the whole design. Otherwise a new colour goes to the end, and one that nothing uses any more stays.
   */
  turnColour(from: Ink, to: Ink): void {
    const at = this.ownColours.indexOf(from);
    if (at >= 0 && isOwn(to) && !this.ownColours.includes(to)) this.ownColours[at] = to;
  }

  /** A number for a line, an area or a free mark. It is not used again while the design is open. */
  nextNumber(): number {
    return ++this.running;
  }

  /** Calls back with what has another value, also while a draft is in the making. */
  onTouched(listener: (touched: readonly Touched[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Begins a change of a drawing, or with null of the design as a whole, which belongs to neither drawing. One that moves
   * marks to the other drawing ends there.
   */
  begin(drawing: Drawing | null = "start", to = drawing): Draft {
    this.draft?.drop();
    const log: { map: MapName; key: string; value: Maps[MapName] | undefined }[] = [];
    const settling: (() => void)[] = [];
    const close = () => {
      if (this.draft !== draft) return;
      this.draft = null;
      this.making = [];
    };
    const draft: Draft = {
      get: (map, key) => this.get(map, key),
      set: (map, key, value) => {
        // A mark goes only where a file can name it, so that a saved design always opens again.
        if (value !== undefined && (map === "start" || map === "end") && !withinLimit(placeOf(key))) return;
        const value0 = this.get(map, key);
        if (value === value0) return;
        log.push({ map, key, value: value0 });
        this.write(map, key, value);
        this.tell([{ map, key }]);
      },
      get length() {
        return log.length;
      },
      rewind: (length) => {
        const undone = log.splice(length).reverse();
        for (const { map, key, value } of undone) this.write(map, key, value);
        if (undone.length) this.tell(undone);
      },
      settle: (work) => {
        settling.push(work);
      },
      commit: () => {
        for (const work of settling.splice(0)) work();
        const out = drawing === "end" || to === "end" ? this.leaveOut(draft, log.filter(({ map }) => map === "end")) : 0;
        // A later mark at a vacated place must not inherit the decision. Undo restores both together.
        const play = this.maps.play.get("settings");
        if (play?.leftOut && log.some(({ map }) => map === "end")) {
          const kept = play.leftOut.filter((key) => this.maps.end.has(key));
          if (kept.length !== play.leftOut.length) draft.set("play", "settings", withLeftOut(play, kept));
        }
        close();
        const first = new Map<string, Change>();
        for (const { map, key, value } of log) {
          const name = `${map} ${key}`;
          if (!first.has(name)) first.set(name, { map, key, before: value, after: this.get(map, key) });
        }
        log.length = 0;
        const changes = [...first.values()].filter((change) => !same(change.before, change.after));
        if (changes.length) this.keep({ changes, drawing, to });
        if (out) this.onLeftOut?.(out);
      },
      drop: () => {
        draft.rewind(0);
        close();
      },
    };
    this.draft = draft;
    this.making = log;
    return draft;
  }

  /** Makes an edit that needs no draft. */
  edit(write: (draft: Draft) => void, drawing?: Drawing | null): void {
    const draft = this.begin(drawing);
    write(draft);
    draft.commit();
  }

  /** Takes back the last step and tells which drawing it was made in, if it belongs to one. */
  undo(): Drawing | null {
    return this.replay(this.past, this.future, "before");
  }

  /** Does a step again and tells which drawing it ends in, if it belongs to one. */
  redo(): Drawing | null {
    return this.replay(this.future, this.past, "after");
  }

  /** Goes on under another id, as a copy of the design that it was. */
  renew(id: string): void {
    this.name = id;
  }

  /** The design without what is in the making. */
  asOfLastStep(): Design {
    const design = this.toDesign();
    for (const { map, key, value } of this.making.toReversed()) {
      if (map === "crosses" || map === "walls" || map === "notes" || map === "crossed") continue;
      if (map === "play") {
        if (value) design.play = value as Play;
        else delete design.play;
      } else if (map === "meaning") {
        if (value) design.meaning = value as Meaning;
        else delete design.meaning;
      } else if (map === "about") design[key as "title" | "rules"] = (value as string | undefined) ?? "";
      else if (value === undefined) design[map].delete(key);
      else (design[map] as Map<string, unknown>).set(key, value);
    }
    // A grid that comes back is in its old place, as names depend on it.
    if (this.making.some(({ map }) => map === "grids")) design.grids = new Map([...design.grids].sort(([a], [b]) => this.listed.get(a)! - this.listed.get(b)!));
    return design;
  }

  toDesign(): Design {
    const { play } = this;
    const meaning = this.maps.meaning.get("all");
    return {
      id: this.id,
      title: this.title,
      rules: this.rules,
      ...(Object.keys(play).length ? { play } : {}),
      ...(meaning && { meaning }),
      colours: [...this.ownColours],
      grids: new Map(this.maps.grids),
      start: new Map(this.maps.start),
      end: new Map(this.maps.end),
    };
  }

  /**
   * End only adds to Start. What a change of End has written and Start says already is taken out again, whichever tool
   * wrote it. One that was there before and did not change stays, so that a given can be tried beneath it.
   */
  private leaveOut(draft: Draft, log: readonly { key: Key; value: unknown }[]): number {
    const before = new Map([...log].reverse().map(({ key, value }) => [key, value]));
    let out = 0;
    for (const [key, value] of before) {
      const mark = this.maps.end.get(key);
      if (!mark || same(mark, value) || !startSays(this, key, mark)) continue;
      draft.set("end", key, undefined);
      out++;
    }
    return out;
  }

  private keep(step: Step): void {
    this.past.push(step);
    this.future.length = 0;
    for (const { map, after } of step.changes) {
      if (map === "play" && after) this.noteColours(answerInks(after as Play));
      if (!after || (map !== "grids" && map !== "start" && map !== "end")) continue;
      this.noteColours(map === "grids" ? inksOfGrid(after as GridEntry) : inksOfMark(after as Mark));
    }
    this.revision++;
    this.tell([]);
  }

  private replay(from: Step[], to: Step[], side: "before" | "after"): Drawing | null {
    this.draft?.drop();
    const step = from.pop();
    if (!step) return null;
    to.push(step);
    for (const change of step.changes) this.write(change.map, change.key, change[side]);
    this.revision++;
    this.tell(step.changes);
    return side === "before" ? step.drawing : step.to;
  }

  private write<M extends MapName>(map: M, key: string, value: Maps[M] | undefined): void {
    const returns = map === "grids" && value !== undefined && !this.maps.grids.has(key);
    if (value === undefined) this.maps[map].delete(key);
    else this.maps[map].set(key, value);
    if (returns) this.list(key);
    if (map === "grids") this.placed = null;
    if (map === "start" || map === "end") this.number(map, key, value !== undefined);
  }

  /** Puts a grid or clue block that has just been added where it stood before, or a new one at the end. */
  private list(id: string): void {
    const { grids } = this.maps;
    if (!this.listed.has(id)) this.listed.set(id, this.listed.size);
    const place = (one: string) => this.listed.get(one)!;
    const entries = [...grids].sort(([a], [b]) => place(a) - place(b));
    if (entries.at(-1)![0] === id) return;
    grids.clear();
    for (const [one, grid] of entries) grids.set(one, grid);
  }

  private number(drawing: Drawing, key: Key, there: boolean): void {
    if (key.includes("|#")) {
      if (there) this.loose[drawing].add(key);
      else this.loose[drawing].delete(key);
      return;
    }
    const tilde = key.lastIndexOf("~");
    if (tilde < 0) return;
    const name = `${drawing} ${key.slice(0, tilde)}`;
    const keys = this.numbered.get(name) ?? new Set();
    if (there) keys.add(key);
    else keys.delete(key);
    if (keys.size) this.numbered.set(name, keys);
    else this.numbered.delete(name);
  }

  private noteColours(inks: readonly Ink[]): void {
    for (const ink of inks) if (isOwn(ink) && !this.ownColours.includes(ink)) this.ownColours.push(ink);
  }

  private tell(touched: readonly Touched[]): void {
    for (const listener of this.listeners) listener(touched);
  }
}

const numberOf = (key: Key): number => Number(key.slice(key.lastIndexOf("~") + 1));
