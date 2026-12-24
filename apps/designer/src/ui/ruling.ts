/** What the Rules view shows: what was drawn, the rules, what End makes of them, and the verdict. */
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { Broken, Limit, Offers, Phrased, Problem, Problems, Proof } from "@logic-grids/engine";
import type { Key, MeantRule } from "../document/design";
import type { DesignDocument } from "../document/document";
import { same } from "../document/same";
import { plural } from "../geometry/kinds";
import type { Cell } from "../geometry/names";
import { drawnIn, markLike, marksOfRule, printedIn, type Drawn } from "../meaning/drawn";
import { enteredIn, type Entered } from "../meaning/entered";
import { Puzzle, type Spot } from "../meaning/puzzle";
import { propose } from "../play/proposal";
import type { Toolset } from "../tools/readyMade";
import { groupOf, type Group } from "./adds";
import { startEngine } from "#engine";

/** Checking is quick, so this only ends a search that would never do. */
const CHECK: Limit = { ms: 5_000 };
const PROVE: Limit = { ms: 60_000 };
/** Up to so many numbers are told, as in `End has 2 and 4 there`. */
const MOST_TOLD = 9;

/** One line of the list of what was drawn. */
export interface Row extends Drawn { group: Group; word: string }
/** What End says about a rule. */
export type State =
  | { is: "waiting" | "obeyed" | "open" | "untold" }
  | { is: "unfinished" | "wrong"; words: string }
  | { is: "broken"; words: string; spots: Spot[] };
export interface Line { index: number; parts: readonly Phrased[]; state: State }
/** A ready-made rule that could be added. */
export interface Choice { rule: MeantRule; parts: readonly Phrased[]; state: State }
export interface Verdict {
  is: "one" | "more" | "none" | "unknown";
  title: string;
  words: string;
  /** Cells to look at. */
  cells: Cell[];
}

const WAITING: State = { is: "waiting" };
/** The best first. */
const ORDER: State["is"][] = ["obeyed", "open", "untold", "waiting", "unfinished", "broken", "wrong"];

export function useRuling(document: DesignDocument, revision: () => number, toolsets: () => readonly Toolset[]) {
  const reading = computed(() => {
    // The design itself is nothing that Vue sees.
    void revision();
    const proposal = propose(document);
    const marks = document.marks("start");
    const rows = drawnIn(document, printedIn(proposal)).map((drawn): Row => {
      const [key, mark] = drawn.keys.length ? [drawn.keys[0]!, marks.get(drawn.keys[0]!)!] : markLike(drawn.sort);
      const group = groupOf(document, drawn.sort, drawn.keys.length ? drawn.keys : [key], mark, toolsets());
      return { ...drawn, group: { ...group, keys: drawn.keys }, word: group.name.charAt(0).toLowerCase() + group.name.slice(1) };
    });
    const entered = enteredIn(document, proposal);
    const puzzle = "why" in entered ? null : new Puzzle(document, entered, rows);
    return { proposal, rows, entered, puzzle, rules: document.meaning.rules };
  });
  const rows = computed(() => reading.value.rows);
  const unread = computed(() => ("why" in reading.value.entered ? reading.value.entered : null));
  const entered = computed(() => ("why" in reading.value.entered ? null : reading.value.entered));
  /** The rules about some marks, or without a name those about none. A rule about several stands with the first of them. */
  const linesOf = (id?: string): Line[] => lines.value.filter(({ index }) => marksOfRule(reading.value.rules[index]?.with ?? {})[0] === id);
  const silent = computed(() => {
    const spoken = new Set(reading.value.rules.flatMap((rule) => marksOfRule(rule.with)));
    return rows.value.filter(({ id }) => !spoken.has(id));
  });

  /** What the engine can't do anything with, whatever the rules are, or why the engine itself doesn't answer. */
  const trouble = ref("");
  const lines = shallowRef<Line[]>([]);
  const verdict = shallowRef<Verdict | null>(null);
  /** So many seconds the proof has been running. */
  const proving = ref<number | null>(null);
  /** The marks whose ready-made rules are listed, an empty name for the rules about none, and those rules once they are known. */
  const opened = ref<string | null>(null);
  const choices = shallowRef<Choice[] | null>(null);

  const checker = startEngine?.();
  const prover = startEngine?.();
  let looking: AbortController | undefined;
  let running: AbortController | undefined;
  onBeforeUnmount(() => {
    looking?.abort();
    running?.abort();
    checker?.close();
    prover?.close();
  });

  /** Runs something that the next change ends. */
  async function look(run: (signal: AbortSignal) => Promise<void>): Promise<void> {
    looking?.abort();
    const { signal } = (looking = new AbortController());
    try {
      await run(signal);
    } catch (error) {
      if (!signal.aborted) trouble.value = wordsOf(error);
    }
  }

  /** What End says about each of some rules. */
  async function judge(rules: readonly MeantRule[], problems: readonly Problem[], signal: AbortSignal): Promise<State[]> {
    const { puzzle } = reading.value;
    const states = rules.map((_, i): State => {
      const problem = problems.find(({ rule }) => rule === i);
      return !problem ? WAITING : { is: problem.gap ? "unfinished" : "wrong", words: problem.text };
    });
    const sound = rules.flatMap((_, i) => (states[i] === WAITING ? [i] : []));
    if (!puzzle || !sound.length) return states;
    const { end, open, odd, misprinted, empty } = puzzle.entered;
    const told = await checker!.check(puzzle.file(sound.map((i) => rules[i]!)), puzzle.answer(end), CHECK, signal);
    if ("problems" in told) throw new Error(told.problems.map(({ text }) => text).join(" "));
    const whole = !odd.length && !misprinted.length && (empty || !open.length);
    for (const [n, i] of sound.entries()) {
      if (told.verdict === "right") states[i] = { is: "obeyed" };
      else if (told.verdict !== "wrong" || !told.broken) states[i] = { is: "untold" };
      else {
        const broken = told.broken.find((one): one is Broken & { rule: number } => "rule" in one && one.rule === n);
        states[i] = (broken && brokenAt(puzzle, broken.places, whole)) ?? { is: whole ? "obeyed" : "open" };
      }
    }
    return states;
  }

  const watched = computed(() => {
    const { puzzle, rules } = reading.value;
    return puzzle && JSON.stringify([puzzle.file(rules), puzzle.answer(puzzle.entered.end)]);
  });
  // A change of the title or the text for the player leaves the verdict as it is.
  watch(watched, () => {
    running?.abort();
    verdict.value = null;
    void refresh();
  }, { immediate: true });

  function refresh(): Promise<void> {
    const { puzzle, rules } = reading.value;
    trouble.value = "";
    if (!checker) return Promise.resolve();
    // Until the engine has answered, a rule keeps its sentence. One that is new has none for that moment.
    lines.value = rules.map((_, index) => ({ index, parts: lines.value[index]?.parts ?? [], state: WAITING }));
    if (!puzzle) return Promise.resolve();
    const file = puzzle.file(rules);
    return look(async (signal) => {
      const [{ problems }, said] = await Promise.all([checker.read(file, signal), checker.say(file, signal)]);
      const general = problems.filter(({ rule }) => rule === undefined);
      if ("problems" in said || general.length) {
        trouble.value = (general.length ? general : problems).map(({ text }) => text).join(" ");
        return;
      }
      lines.value = said.parts.map((parts, index) => ({ index, parts, state: WAITING }));
      const states = await judge(rules, problems, signal);
      lines.value = said.parts.map((parts, index) => ({ index, parts, state: states[index]! }));
      if (opened.value !== null) await fetchChoices(signal);
    });
  }

  async function fetchChoices(signal: AbortSignal): Promise<void> {
    const { puzzle, rules } = reading.value;
    const about = opened.value;
    if (!puzzle || !checker || about === null) return;
    const told: Offers | Problems = await checker.offer(puzzle.file([]), puzzle.about(about || undefined), signal);
    if ("problems" in told) throw new Error(told.problems.map(({ text }) => text).join(" "));
    const { problems } = await checker.read(puzzle.file(told.offers), signal);
    const states = await judge(told.offers, problems, signal);
    const found = told.offers.map((offer, i): Choice => {
      const words = new Set(offer.parts.flatMap((part) => (typeof part === "object" && part.choices ? [part.blank] : [])));
      return { rule: puzzle.keep(offer, words), parts: offer.parts, state: states[i]! };
    });
    choices.value = found
      .filter(({ rule }) => !rules.some((other) => same(rule, other)))
      .sort((a, b) => ORDER.indexOf(a.state.is) - ORDER.indexOf(b.state.is));
  }

  /** Opens the ready-made rules about some marks, with an empty name those about none, and with null closes them. */
  function open(about: string | null): void {
    opened.value = about;
    choices.value = null;
    if (about !== null && lines.value.every(({ state }) => state.is !== "waiting")) void look(fetchChoices);
  }

  /** Why nothing can be proven yet. */
  const hindrance = computed(() => {
    if (unread.value) return "Rules need to know what the player enters.";
    if (entered.value?.misprinted.length) return "A printed number is none that the player can enter.";
    if (!reading.value.rules.length) return "There are no rules yet.";
    const unsound = lines.value.filter(({ state }) => state.is === "unfinished" || state.is === "wrong").length;
    return unsound ? `${unsound === 1 ? "A rule isn't" : `${unsound} rules aren't`} finished yet.` : "";
  });

  async function prove(): Promise<void> {
    const { puzzle, rules } = reading.value;
    if (!puzzle || !prover || hindrance.value || proving.value !== null) return;
    const { signal } = (running = new AbortController());
    verdict.value = null;
    proving.value = 0;
    const timer = setInterval(() => { proving.value!++; }, 1000);
    try {
      const proof = await prover.prove(puzzle.file(rules), PROVE, signal);
      if ("problems" in proof) throw new Error(proof.problems.map(({ text }) => text).join(" "));
      if (!signal.aborted) verdict.value = verdictOn(proof, puzzle);
    } catch (error) {
      if (!signal.aborted) trouble.value = wordsOf(error);
    } finally {
      clearInterval(timer);
      proving.value = null;
    }
  }

  return {
    reading, rows, entered, unread, linesOf, silent, trouble, lines, verdict, proving, opened, choices, hindrance, open, prove,
    stop: () => running?.abort(),
  };
}

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * What End has in the places that break a rule. As long as cells of End are empty, a place counts only when it has several
 * cells and all of them are filled, as a rule about one cell can also look at others.
 */
function brokenAt(puzzle: Puzzle, places: readonly string[], whole: boolean): State | undefined {
  const { printed, end } = puzzle.entered;
  const at = (cell: Cell) => printed.get(cell) ?? end.get(cell);
  const spots = places.map((place) => puzzle.spot(place)).filter(({ cells }) => whole || (cells.length > 1 && cells.every((cell) => at(cell) !== undefined)));
  if (!spots.length) return whole ? { is: "broken", words: "End breaks this rule.", spots } : undefined;
  const [{ cells }] = spots as [Spot];
  const told = cells.map((cell) => at(cell) ?? "nothing").map(String);
  const words = spots.length > 1 ? `End breaks it in ${spots.length} places.`
    : told.length && told.length <= MOST_TOLD ? `End has ${new Intl.ListFormat("en").format(told)} there.` : "End breaks it in one place.";
  return { is: "broken", words, spots };
}

const differing = (one: ReadonlyMap<Cell, number>, other: ReadonlyMap<Cell, number>, cells: readonly Cell[]): Cell[] =>
  cells.filter((cell) => one.get(cell) !== other.get(cell));
const cellsOf = (count: number): string => `${count} ${plural("cell", count)}`;

function verdictOn(proof: Proof, puzzle: Puzzle): Verdict {
  const { printed, end, open, odd, empty, cells }: Entered = puzzle.entered;
  const [one, other] = proof.answers.map((answer) => puzzle.numbers(answer));
  switch (proof.verdict) {
    case "one": {
      const mine = new Map([...printed, ...end]);
      const apart = differing(one!, mine, empty ? cells : cells.filter((cell) => mine.has(cell) || odd.includes(cell)));
      const words = apart.length ? `But End has something else in ${cellsOf(apart.length)}.`
        : !open.length || empty ? "It is the one in End." : `End agrees with it so far. ${cellsOf(open.length)} of it ${open.length === 1 ? "is" : "are"} still empty.`;
      return { is: "one", title: "Exactly one answer", words, cells: apart };
    }
    case "more": {
      const apart = differing(one!, other!, cells);
      return { is: "more", title: "More than one answer", words: `Two of them differ in ${cellsOf(apart.length)}.`, cells: apart };
    }
    case "none": return { is: "none", title: "No answer", words: "Nothing obeys all of these rules.", cells: [] };
    case "cannot say": return { is: "unknown", title: "Couldn't tell", words: proof.text, cells: [] };
    case "stopped": return {
      is: "unknown", title: "Couldn't tell", cells: [],
      words: `${proof.why === "time" ? "A minute wasn't enough." : "This needs more memory than there is."} That says nothing about the puzzle.`,
    };
  }
}

/** The marks of a sort, with the texts that belong to them. */
export const keysOf = ({ keys, labels }: Drawn): Key[] => keys.flatMap((key) => (labels.has(key) ? [key, labels.get(key)!] : [key]));
