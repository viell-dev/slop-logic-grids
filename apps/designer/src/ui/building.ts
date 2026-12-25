/** The workbench where the author builds one rule from blocks: the rule, the block that is selected, and what fits there. */
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { Block, Built, Choice as Word, Fitting, Path } from "@logic-grids/engine";
import type { MeantRule, OwnRule, Tree } from "../document/design";
import type { DesignDocument } from "../document/document";
import { same } from "../document/same";
import { marksOfRule } from "../meaning/drawn";
import { removeRule, setRule } from "../meaning/edits";
import { isEmpty, put, takeOut } from "../meaning/ownRule";
import type { Ruling } from "./ruling";
import { startEngine } from "#engine";

/** What is selected: a block, and maybe one of its own words, which can be exchanged by itself. */
export interface Selected { path: Path; word?: Path }
/** Something that can be put where the selection is. */
export interface Option {
  text: string;
  help?: string;
  group: Group;
  /** The marks that it speaks about. */
  marks: string[];
  /** What the rule gets at this path. Without it, the gap stays as it is, and the next one is selected. */
  part?: { path: Path; tree: Tree };
  /** The same with another word on its block. They are only listed for someone who searches for such a word. */
  alike?: Option[];
}
/** The groups in their order, each with a heading. */
export const GROUPS = {
  leave: "", word: "Instead of this word", number: "A number", name: "Named in this rule", thing: "About the puzzle", piece: "Other blocks",
  part: "Only a part of it", around: "Put it into another block", counted: "A yes counts as 1, a no as 0",
} as const;
type Group = keyof typeof GROUPS;

const NUMBER = /^-?\d{1,6}$/;
const EMPTY: OwnRule = { must: null };

export const startsWith = (path: Path, start: Path): boolean => start.every((step, i) => path[i] === step);
const isAt = (path: Path, other: Path | undefined): boolean => !!other && path.length === other.length && startsWith(path, other);
/** Whether a block has room for one more, but nothing is missing. */
export const isRoom = (block: Block): boolean => "gap" in block && !!block.extra;

/** Every block with what lies in it, in the order of the sentence. */
function* blocksIn(parts: Built["blocks"]): Generator<Block> {
  for (const part of parts) {
    if (typeof part === "string" || !("is" in part)) continue;
    yield part;
    if ("parts" in part) yield* blocksIn(part.parts);
  }
}
/** The words of a block that can be exchanged. */
export const wordsIn = (block: Block): Word[] =>
  ("parts" in block ? block.parts.filter((part): part is Word => typeof part === "object" && "choices" in part && !("is" in part)) : []);

/** What is still missing, as something to select. */
function gapsIn(blocks: Built["blocks"]): (Selected & { optional: boolean })[] {
  return [...blocksIn(blocks)].flatMap((block) => [
    ...("gap" in block && !isRoom(block) ? [{ path: block.path, optional: !!block.optional }] : []),
    ...wordsIn(block).flatMap((word) => ("gap" in word ? [{ path: block.path, word: word.path, optional: false }] : [])),
  ]);
}

/**
 * Where the author goes on after something was put in: to what is missing in there, to what could follow, or to anything
 * that is missing. What was left empty before isn't asked for again.
 */
function nextGap(blocks: Built["blocks"], { path }: Selected): Selected {
  const all = [...blocksIn(blocks)];
  const gaps = gapsIn(blocks);
  const inside = gaps.filter((gap) => startsWith(gap.path, path) && (gap.word || !isAt(gap.path, path)));
  const position = (at: Path) => all.findIndex((block) => isAt(block.path, at));
  const behind = gaps.filter((gap) => position(gap.path) > position(path) && !inside.includes(gap) && (!gap.optional || startsWith(path, gap.path.slice(0, -1))));
  const found = inside.find(({ optional }) => !optional) ?? (path.length ? inside[0] : undefined) ?? behind[0] ?? gaps.find(({ optional }) => !optional);
  return found ? { path: found.path, ...(found.word && { word: found.word }) } : { path };
}

const ORDER = Object.keys(GROUPS);
const inGroups = (options: readonly Option[]): Option[] => options.toSorted((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));

/** The options with all of these words. What is only like them, or explains itself with them, comes in when there is nothing better. */
export function like(options: readonly Option[], wanted: string): Option[] {
  // Someone who types a number means that number, and no text on a clue that has it somewhere.
  if (NUMBER.test(wanted)) return options.filter(({ text }) => text.split(/[\s()]+/).includes(wanted));
  const words = wanted.split(/\s+/).filter(Boolean);
  // With another word on its block, an option only comes in where it hasn't the right ones already, and behind the others.
  const has = (told: (option: Option) => string, before = "") => {
    const isLike = (option: Option) => words.every((word) => (before + told(option).toLowerCase()).includes(before + word));
    const [as, others] = [options.filter(isLike), options.filter((option) => !isLike(option))];
    return inGroups([...as, ...others.flatMap(({ alike = [] }) => alike.filter(isLike))]);
  };
  const begins = has(({ text }) => text, " ");
  if (begins.length) return begins;
  const inside = has(({ text }) => text);
  return inside.length ? inside : has(({ text, help = "" }) => `${text} ${help}`);
}

export type Building = ReturnType<typeof useBuilding>;

export function useBuilding(document: DesignDocument, { reading, rows }: Ruling) {
  /** The position of the rule. One that is new comes behind the others, and is there once something was put in. */
  const index = ref<number | null>(null);
  /** What a new rule begins with. */
  const fresh = shallowRef<OwnRule>(EMPTY);
  const rules = computed(() => reading.value.rules);
  const rule = computed((): MeantRule | null => (index.value === null ? null : rules.value[index.value] ?? fresh.value));
  const isNew = computed(() => index.value === rules.value.length);

  const built = shallowRef<Built | null>(null);
  const selected = shallowRef<Selected | null>(null);
  const fits = shallowRef<{ fits: Fitting[]; number: boolean } | null>(null);
  const search = ref("");
  /** Only what is about these marks, after a click on them. */
  const only = ref<string | null>(null);
  /** The marks of a click that came before the engine said what fits. */
  let early: string | null = null;
  const trouble = ref("");

  const engine = startEngine;
  let builder: ReturnType<NonNullable<typeof engine>> | undefined;
  onBeforeUnmount(() => builder?.close());

  // ---- What the engine says --------------------------------------------------------------------------------------------

  const file = computed(() => {
    const { puzzle } = reading.value;
    return puzzle && rule.value && puzzle.file(isNew.value ? [...rules.value, rule.value] : rules.value);
  });
  /** What the blocks belong to that are there. */
  let shown: string | null = null;
  /** After something was put in, the next gap is selected as soon as the blocks are known. */
  let from: Selected | null = null;
  /** What was selected in each form that the rule had, so that undo leads back to it. */
  const selectedIn = new Map<string, Selected | null>();
  /** The form that the last change in here made, or that is shown. */
  let made = "";
  let isAsking = false;
  let isStale = false;
  /** Asks until there is an answer to the last change. The one before it stays in sight for that moment. */
  async function ask(): Promise<void> {
    isStale = true;
    if (isAsking || !engine) return;
    isAsking = true;
    try {
      builder ??= engine();
      while (isStale) {
        isStale = false;
        await askOnce(builder);
      }
    } catch (error) {
      trouble.value = error instanceof Error ? error.message : String(error);
    } finally {
      isAsking = false;
    }
  }
  async function askOnce(builder: ReturnType<NonNullable<typeof engine>>): Promise<void> {
    const [text, position, form] = [file.value, index.value, JSON.stringify(rule.value)];
    trouble.value = "";
    if (text === null || position === null) return;
    if (shown !== `${position} ${text}`) {
      const told = await builder.build(text, { rule: position });
      if (isStale) return;
      if ("problems" in told) throw new Error(told.problems.map((one) => one.text).join(" "));
      built.value = told;
      shown = `${position} ${text}`;
      if (form !== made && selectedIn.has(form)) select(selectedIn.get(form)!);
      else if (from && (!selected.value || startsWith(selected.value.path, from.path))) select(nextGap(told.blocks, from));
      from = null;
      made = form;
      if (selected.value && ![...blocksIn(told.blocks)].some(({ path }) => isAt(path, selected.value!.path))) select(null);
    }
    selectedIn.set(form, selected.value);
    if (selected.value) {
      const told = await builder.fill(text, { rule: position, path: selected.value.path });
      if (isStale) return;
      // A block that nothing can take the place of can still have words to exchange.
      fits.value = "problems" in told ? { fits: [], number: false } : told;
    }
    const id = early;
    early = null;
    if (id !== null) aim(id);
  }
  watch([file, selected], () => void ask());

  // ---- What fits ---------------------------------------------------------------------------------------------------------

  const block = computed(() => {
    const at = selected.value;
    return (at && built.value && [...blocksIn(built.value.blocks)].find(({ path }) => isAt(path, at.path))) ?? null;
  });
  /** Whether something is missing at the selection, so that the author surely wants to put something there. */
  const isGap = computed(() => {
    const word = block.value && wordsIn(block.value).find(({ path }) => isAt(path, selected.value?.word));
    return !!block.value && "gap" in (word ?? block.value);
  });
  const options = computed((): Option[] => {
    const { puzzle } = reading.value;
    const [at, here] = [selected.value, block.value];
    if (!puzzle || !at || !here || !fits.value) return [];
    const option = (group: Group, text: string, path: Path, part: unknown, help?: string): Option => {
      const tree = puzzle.keepPart(part as Tree);
      return { group, text, ...(help && { help }), part: { path, tree }, marks: marksOfRule({ must: tree }) };
    };
    const word = wordsIn(here).find(({ path }) => isAt(path, at.word));
    const words = word?.choices.filter(({ text }) => !("text" in word) || text !== word.text).map(({ with: tree, text }) => option("word", text, word.path, tree)) ?? [];
    // An empty place for the word itself says all that there is to say.
    const found = word && "gap" in word ? [] : fits.value.fits.map(({ with: tree, text, of, help, alike }) => {
      const group = of === "name" || of === "counted" || of === "part" ? of : text.includes("…") ? "around" : of;
      const others = alike?.map((other) => option(group, other.text, at.path, other.with, help));
      return { ...option(group, text, at.path, tree, help), ...(others && { alike: others }) };
    });
    const leave: Option[] = "gap" in here && here.optional && !here.extra
      ? [{ group: "leave", text: isAt(here.path, ["each"]) ? "Say it once, for the whole puzzle" : "Leave it out", marks: [] }] : [];
    return inGroups([...leave, ...words, ...found]);
  });
  const wantsNumber = computed(() => !!fits.value?.number);
  /** What the author searches for. A number is there as soon as it is typed. */
  const found = computed((): Option[] => {
    const wanted = search.value.trim().toLowerCase();
    const isAbout = ({ marks }: Option) => only.value === null || marks.includes(only.value);
    const list = like(options.value.filter(isAbout), wanted).filter(isAbout);
    const number = wantsNumber.value && NUMBER.test(wanted) && selected.value;
    return number ? [{ group: "number", text: String(Number(wanted)), marks: [], part: { path: number.path, tree: Number(wanted) } }, ...list] : list;
  });

  /** The one that Enter takes: rather what has the words of the author side by side than what has them somewhere. */
  const closest = computed((): number => {
    const wanted = search.value.trim().toLowerCase();
    const first = (is: (text: string) => boolean) => found.value.findIndex(({ text }) => is(text.toLowerCase()));
    return [first((text) => text === wanted), first((text) => ` ${text}`.includes(` ${wanted}`)), 0].find((at) => at >= 0)!;
  });

  // ---- What the author does ------------------------------------------------------------------------------------------------

  function select(next: Selected | null): void {
    selected.value = next;
    fits.value = null;
    search.value = "";
    only.value = null;
  }
  /** The rule as the design will have it. A ready-made one is taken apart with the first change. */
  function own(): OwnRule {
    const now = rule.value!;
    return "use" in now ? reading.value.puzzle!.keepOwn(built.value!.rule as OwnRule) : now;
  }
  function change(next: OwnRule): void {
    made = JSON.stringify(next);
    setRule(document, index.value!, next, rows.value, reading.value.puzzle!.sights);
  }
  function pick({ part }: Option): void {
    const at = selected.value;
    if (!at || !built.value) return;
    const next = part ? put(own(), part.path, part.tree) : own();
    if (same(next, own())) return select(nextGap(built.value.blocks, at));
    from = at;
    // Nothing can be picked for a rule that isn't there any more.
    fits.value = null;
    search.value = "";
    change(next);
  }
  /** Takes out what is selected. Once that is empty, it takes out what is around it. */
  function clear(): void {
    const here = block.value;
    if (!here || isRoom(here)) return;
    const { rule: next, path } = takeOut(own(), here.path, here.extra);
    if (same(next, own())) return;
    select({ path });
    change(next);
  }
  /** Takes what is about some marks. If there is more than one such thing, only these are listed. */
  function aim(id: string): void {
    if (!fits.value && (selected.value ?? from)) {
      early = id;
      return;
    }
    const about = options.value.filter(({ marks }) => marks.includes(id));
    if (about.length === 1) return pick(about[0]!);
    only.value = about.length ? id : null;
  }

  function open(at: number): void {
    index.value = at;
    fresh.value = EMPTY;
    built.value = null;
    shown = null;
    early = null;
    selectedIn.clear();
    made = "";
    select(null);
    from = { path: [] };
  }
  /** Begins a new rule, about some marks or about nothing yet. */
  function begin(about?: string): void {
    open(rules.value.length);
    if (about !== undefined) {
      fresh.value = { each: ["$a", ["given", `@${about}`]], must: null };
      return;
    }
    // First of all comes what the rule is about.
    from = null;
    select({ path: ["each"] });
  }
  function close(): void {
    const at = index.value;
    index.value = null;
    built.value = null;
    const last = at === null ? undefined : rules.value[at];
    if (last && !("use" in last) && isEmpty(last)) removeRule(document, at!);
  }

  /** The rule as it was last. When rules before it come or go, it is still the same one. */
  let mine: MeantRule | undefined;
  watch([rules, index], ([now, at], [then, before]) => {
    if (at === null || at !== before) {
      mine = at === null ? undefined : now[at];
      return;
    }
    // A copy of it can stand elsewhere, and only becomes a rule of its own with the first change.
    if (mine && now.length !== then.length && !same(now[at], mine)) {
      const near = at + now.length - then.length;
      const moved = same(now[near], mine) ? near : now.findIndex((one) => same(one, mine));
      if (moved >= 0) index.value = moved;
    }
    mine = now[index.value!];
  }, { flush: "sync" });

  return { index, rule, isNew, built, selected, block, isGap, search, only, found, closest, wantsNumber, trouble, select, pick, clear, aim, open, begin, close };
}
