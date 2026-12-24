/** What the Rules view shows: what was drawn, the rules, what End makes of them, and the verdict. */
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { Broken, Clash, Fit, Limit, Note, Offers, Phrased, Problem, Problems, Proof } from "@logic-grids/engine";
import type { Key, MeantRule, ReadyRule } from "../document/design";
import type { DesignDocument } from "../document/document";
import { same } from "../document/same";
import { plural } from "../geometry/kinds";
import type { Cell, Place } from "../geometry/names";
import { drawnIn, markLike, marksOfRule, printedIn, type Drawn } from "../meaning/drawn";
import { cellsAt, enteredIn, type Layer, type Value } from "../meaning/entered";
import { withAnswer } from "../meaning/onSheet";
import { Puzzle, type Spot, type Values } from "../meaning/puzzle";
import { wordFor } from "../meaning/sorts";
import { propose } from "../play/proposal";
import type { Toolset } from "../tools/readyMade";
import { groupOf, type Group } from "./adds";
import { choiceWords, paintWords, plainColours, toolWords } from "./words";
import { startEngine } from "#engine";

/** Checking is quick, so this only ends a search that would never do. */
const CHECK: Limit = { ms: 5_000 };
/** Whether a rule can hold at all shows quickly or hardly ever. */
const ALONE: Limit = { ms: 1_000 };
/** Whether a rule is a familiar one mostly shows at once. */
const FAMILIAR: Limit = { ms: 5_000 };
/** Which rules can't hold together is worth waiting for a little, as there is a verdict already. */
const BLAME: Limit = { ms: 20_000 };
/** How long a proof takes at most, in minutes. When one wasn't enough, the author can ask for the next. */
const MINUTES = [1, 10, 60];
/** Up to so many numbers are told, as in `End has 2 and 4 there`. */
const MOST_TOLD = 9;

/** One line of the list of what was drawn. */
export interface Row extends Drawn { group: Group; word: string }
/** What End says about a rule. */
export type State =
  | { is: "waiting" | "untold" }
  | { is: "open" | "obeyed" | "unfinished" | "wrong"; words: string }
  /** `nearly` when it fits most of the marks, as a slip in End would make it. */
  | { is: "broken"; words: string; spots: Spot[]; nearly?: boolean }
  /** No answer can obey it, whatever End says. */
  | { is: "hopeless"; words: string; spots: Spot[] };
/** `note` tells what the rule leaves out. `familiar` is a ready-made rule that means the same here as one of the author's own. */
export interface Line { index: number; parts: readonly Phrased[]; state: State; note?: { words: string; spots: Spot[] }; familiar?: string }
/** A ready-made rule that could be added. */
export interface Choice { rule: ReadyRule; parts: readonly Phrased[]; state: State }
export interface Verdict {
  is: "one" | "more" | "none" | "unknown";
  title: string;
  words: string;
  /** Cells to look at. */
  cells: Cell[];
  /** What the engine found, to look at in the place of End. */
  answers: { name: string; values: Values }[];
  /** Rules that can't hold together, by their position, with the places where they get in each other's way. */
  clash: { index: number; spots: Spot[] }[];
  /** So many minutes could be enough for what couldn't be told. */
  longer?: number;
}
/** What no rule speaks about, and what has a number that no rule reads, in words. */
export interface Silent { things: string[]; numbers: string[] }

const WAITING: State = { is: "waiting" };
const WORDS = { waiting: "…", untold: "Couldn't check End in time" } as const;
export const stateWords = (state: State): string => ("words" in state ? state.words : WORDS[state.is]);

/** A sentence without its blanks. */
export const inWords = (parts: readonly Phrased[]): string => parts.map((part) => (typeof part === "string" ? part : part.text)).join("");

const nameOf = ({ using, name }: Group): string => (using.tool === "text" ? toolWords(using) : name);
/** Marks with the same word go by their colour, where that is what tells them apart. */
function toldApart(rows: Row[]): Row[] {
  const byColour = ({ sort: { on, side, look, ...sort }, parts, group, word }: Row): string => {
    if (group.using.tool === "text") return [side, plainColours(wordFor({ sort: { ...sort, look }, parts }, nameOf(group)))].filter(Boolean).join(" ");
    return "ink" in look && look.ink !== "auto" ? `${plainColours(paintWords(look.ink))} ${word}` : word;
  };
  const alike = Map.groupBy(rows, ({ word }) => word);
  return rows.map((row) => {
    const names = alike.get(row.word)!.map(byColour);
    return names.length > 1 && new Set(names).size === names.length ? { ...row, word: byColour(row) } : row;
  });
}

export type Ruling = ReturnType<typeof useRuling>;

export function useRuling(document: DesignDocument, revision: () => number, toolsets: () => readonly Toolset[]) {
  const reading = computed(() => {
    // The design itself is nothing that Vue sees.
    void revision();
    const proposal = propose(document);
    const marks = document.marks("start");
    const rows = toldApart(drawnIn(document, printedIn(proposal)).map((drawn): Row => {
      const [key, mark] = drawn.keys.length ? [drawn.keys[0]!, marks.get(drawn.keys[0]!)!] : markLike(drawn.sort);
      const group = groupOf(document, drawn.sort, drawn.keys.length ? drawn.keys : [key], mark, toolsets());
      return { ...drawn, group: { ...group, keys: drawn.keys }, word: plainColours(wordFor(drawn, nameOf(group))) };
    }));
    const entered = enteredIn(document, proposal, (choice) => plainColours(choiceWords(choice)));
    const puzzle = "why" in entered ? null : new Puzzle(document, entered, rows);
    return { proposal, rows, entered, puzzle, rules: document.meaning.rules };
  });
  const rows = computed(() => reading.value.rows);
  const unread = computed(() => ("why" in reading.value.entered ? reading.value.entered : null));
  const entered = computed(() => ("why" in reading.value.entered ? null : reading.value.entered));
  /** The rules about some marks, or without a name those about none. A rule about several stands with the first of them. */
  const linesOf = (id?: string): Line[] => lines.value.filter(({ index }) => marksOfRule(reading.value.rules[index] ?? { must: null })[0] === id);
  const silent = shallowRef<Silent>({ things: [], numbers: [] });

  /** What the engine can't do anything with, whatever the rules are, or why the engine itself doesn't answer. */
  const trouble = ref("");
  const lines = shallowRef<Line[]>([]);
  /** The rules that no answer can obey, by their position, with the places where that shows. The others that were tried have none. */
  const hopeless = new Map<number, Spot[] | null>();
  const verdict = shallowRef<Verdict | null>(null);
  /** Which of the answers of the verdict is on the sheet, in the place of End. */
  const answer = ref<number | null>(null);
  watch(verdict, () => { answer.value = null; });
  const onSheet = computed(() => {
    const { proposal, puzzle } = reading.value;
    const found = answer.value === null ? undefined : verdict.value?.answers[answer.value];
    return found && puzzle ? withAnswer(document, proposal, puzzle.entered, found.values) : document;
  });
  /** So many seconds the proof has been running. */
  const proving = ref<number | null>(null);
  /** The marks whose ready-made rules are listed, an empty name for the rules about none, and those rules once they are known. */
  const opened = ref<string | null>(null);
  const choices = shallowRef<Choice[] | null>(null);

  const checker = startEngine?.();
  const prover = startEngine?.();
  /** This takes longer than checking, and nothing waits for it. */
  const comparer = startEngine?.();
  let looking: AbortController | undefined;
  let comparing: AbortController | undefined;
  let running: AbortController | undefined;
  onBeforeUnmount(() => {
    looking?.abort();
    comparing?.abort();
    running?.abort();
    checker?.close();
    prover?.close();
    comparer?.close();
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
    const told = await checker!.check(puzzle.file(sound.map((i) => rules[i]!)), puzzle.answer(), CHECK, signal);
    if ("problems" in told) throw new Error(told.problems.map(({ text }) => text).join(" "));
    const isUnknown = told.verdict === "stopped" || told.verdict === "cannot say";
    const broken = told.verdict === "wrong" ? told.broken ?? [] : [];
    const open = "open" in told ? told.open ?? [] : [];
    for (const [n, i] of sound.entries()) {
      const found = broken.find((one): one is Broken & { rule: number } => "rule" in one && one.rule === n);
      states[i] = isUnknown ? { is: "untold" } : found ? brokenAt(puzzle, rules[i]!, found.places)
        : open.includes(n) ? openIn(puzzle) : { is: "obeyed", words: "✓ End obeys it" };
    }
    return states;
  }

  const watched = computed(() => {
    const { puzzle, rules } = reading.value;
    return puzzle && JSON.stringify([puzzle.file(rules), puzzle.answer()]);
  });
  // A change of the title or the text for the player leaves the verdict as it is.
  watch(watched, () => {
    running?.abort();
    comparing?.abort();
    verdict.value = null;
    void refresh();
  }, { immediate: true });

  function refresh(): Promise<void> {
    const { puzzle, rules } = reading.value;
    trouble.value = "";
    silent.value = { things: [], numbers: [] };
    hopeless.clear();
    if (!checker) return Promise.resolve();
    // Until the engine has answered, a rule keeps its sentence. One that is new has none for that moment.
    lines.value = rules.map((_, index) => ({ index, parts: lines.value[index]?.parts ?? [], state: WAITING }));
    if (!puzzle) return Promise.resolve();
    const file = puzzle.file(rules);
    return look(async (signal) => {
      const [{ problems, notes = [] }, said] = await Promise.all([checker.read(file, signal), checker.say(file, signal)]);
      const general = problems.filter(({ rule }) => rule === undefined);
      if ("problems" in said || general.length) {
        trouble.value = (general.length ? general : problems).map(({ text }) => text).join(" ");
        return;
      }
      lines.value = said.parts.map((parts, index) => ({ index, parts, state: WAITING }));
      silent.value = silentIn(notes, puzzle, rules);
      const states = await judge(rules, problems, signal);
      const leftOut = new Map(notes.map(({ rule, places = [], text }) => [rule, { words: text, spots: places.map((place) => puzzle.spot(place)) }]));
      lines.value = said.parts.map((parts, index) => ({ index, parts, state: states[index]!, note: leftOut.get(index) }));
      void findFamiliar();
      if (opened.value !== null) await fetchChoices(signal);
      await findHopeless(signal);
    });
  }

  /** Tries every rule by itself that End doesn't obey. */
  async function findHopeless(signal: AbortSignal): Promise<void> {
    const { puzzle, rules } = reading.value;
    for (const { index, state } of lines.value) {
      if (state.is !== "open" && state.is !== "broken") continue;
      if (!hopeless.has(index)) {
        const told = await checker!.clash(puzzle!.file([rules[index]!]), ALONE, signal);
        const [found] = "verdict" in told && told.verdict === "none" ? told.rules : [];
        hopeless.set(index, found ? found.places.map((place) => puzzle!.spot(place)) : null);
      }
      const spots = hopeless.get(index);
      if (spots) lines.value = lines.value.map((line) => (line.index === index ? { ...line, state: { is: "hopeless", words: "No answer can obey this rule.", spots } } : line));
    }
  }

  /** The sentences of familiar rules, or null for a rule that isn't one, by the files of just that rule. */
  let familiar = new Map<string, string | null>();
  /** Looks for a ready-made rule behind each of the author's own. If nobody can tell in time, nothing is said. */
  async function findFamiliar(): Promise<void> {
    const { puzzle, rules } = reading.value;
    const { signal } = (comparing = new AbortController());
    const own = lines.value.flatMap(({ index, state }) => {
      const rule = rules[index]!;
      return "use" in rule || state.is === "unfinished" || state.is === "wrong" ? [] : [{ index, file: puzzle!.file([rule]) }];
    });
    familiar = new Map([...familiar].filter(([known]) => own.some(({ file }) => file === known)));
    for (const { index, file } of own) {
      if (!familiar.has(file)) {
        try {
          const told = await comparer!.recognise(file, { rule: 0 }, FAMILIAR, signal);
          familiar.set(file, "verdict" in told && told.verdict === "same" ? inWords(told.offer.parts) : null);
        } catch (error) {
          if (!signal.aborted) trouble.value = wordsOf(error);
          return;
        }
      }
      const words = familiar.get(file);
      if (words) lines.value = lines.value.map((line) => (line.index === index ? { ...line, familiar: words } : line));
    }
  }

  async function fetchChoices(signal: AbortSignal): Promise<void> {
    const { puzzle, rules } = reading.value;
    const about = opened.value;
    if (!puzzle || !checker || about === null) return;
    const lists = await Promise.all(puzzle.about(about || undefined).map(async (question) => {
      const told: Offers | Problems = await checker.offer(puzzle.file([]), { ...question, answer: puzzle.answer() }, CHECK, signal);
      if ("problems" in told) throw new Error(told.problems.map(({ text }) => text).join(" "));
      return told.offers;
    }));
    const found = puzzle.offered(lists).map((offer): Choice => {
      const words = new Set(offer.parts.flatMap((part) => (typeof part === "object" && part.choices ? [part.blank] : [])));
      return { rule: puzzle.keep(offer, words), parts: offer.parts, state: offer.fit ? fitOf(puzzle, offer, offer.fit) : { is: "untold" } };
    });
    choices.value = found.filter(({ rule }) => !rules.some((other) => same(rule, other)));
  }

  /** Opens the ready-made rules about some marks, with an empty name those about none, and with null closes them. */
  function open(about: string | null): void {
    opened.value = about;
    choices.value = null;
    if (about !== null && lines.value.every(({ state }) => state.is !== "waiting")) {
      void look(async (signal) => {
        await fetchChoices(signal);
        await findHopeless(signal);
      });
    }
  }

  /** Why nothing can be proven yet. */
  const hindrance = computed(() => {
    if (unread.value) return "Rules need to know what the player enters.";
    if (entered.value?.layers.some(({ misprinted }) => misprinted.length)) return "Start has something printed that the player couldn't enter.";
    if (!reading.value.rules.length) return "There are no rules yet.";
    const unsound = lines.value.flatMap(({ state }) => (state.is === "unfinished" || state.is === "wrong" ? [state.words] : []));
    return !unsound.length ? "" : unsound.length > 1 ? `${unsound.length} rules aren't finished yet.` : `A rule isn't finished yet. ${unsound[0]}`;
  });

  async function prove(minutes = MINUTES[0]!): Promise<void> {
    const { puzzle, rules } = reading.value;
    if (!puzzle || !prover || hindrance.value || proving.value !== null) return;
    const { signal } = (running = new AbortController());
    verdict.value = null;
    proving.value = 0;
    const timer = setInterval(() => { proving.value!++; }, 1000);
    try {
      const file = puzzle.file(rules);
      const proof = await prover.prove(file, { ms: minutes * 60_000 }, signal);
      if ("problems" in proof) throw new Error(proof.problems.map(({ text }) => text).join(" "));
      if (signal.aborted) return;
      verdict.value = verdictOn(proof, puzzle, minutes);
      if (proof.verdict !== "none") return;
      const told = await prover.clash(file, BLAME, signal);
      if (!signal.aborted && "verdict" in told) verdict.value = { ...verdict.value, ...blameOf(told, puzzle) };
    } catch (error) {
      if (!signal.aborted) trouble.value = wordsOf(error);
    } finally {
      clearInterval(timer);
      proving.value = null;
    }
  }

  return {
    reading, rows, entered, unread, linesOf, silent, trouble, lines, verdict, answer, onSheet, proving, opened, choices, hindrance, open, prove,
    stop: () => running?.abort(),
  };
}

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Whether nothing at all is known about the answer besides what Start has. */
const isBlank = ({ entered: { layers } }: Puzzle): boolean => layers.every((layer) => layer.open.length + layer.printed.size === layer.places.length);
const openIn = (puzzle: Puzzle): State => ({ is: "open", words: isBlank(puzzle) ? "End is still empty, so it can't tell" : "End doesn't tell yet" });

/** What End has in the places that break a rule. */
function brokenAt(puzzle: Puzzle, rule: MeantRule, places: readonly string[]): State & { is: "broken" } {
  const spoken = puzzle.layersOf(rule).filter(({ on, numbers }) => on === "cell" && numbers);
  const spots = places.map((place) => puzzle.spot(place));
  const cells = spots[0]?.cells ?? [];
  const told = spoken.length === 1 ? cells.flatMap((cell) => wordAt(spoken[0]!, cell)) : [];
  const words = spots.length > 1 ? `End breaks it in ${spots.length} places.`
    : told.length && told.length <= MOST_TOLD ? `End has ${new Intl.ListFormat("en").format(told)} there.`
    : cells.length ? "End breaks it in one place." : "End breaks this rule.";
  return { is: "broken", words, spots };
}

/** What End has in a cell, in words, unless it is still missing. */
function wordAt({ names, printed, end, empty }: Layer, cell: Cell): string[] {
  const value = printed.get(cell) ?? end.get(cell);
  if (value === undefined) return empty ? ["nothing"] : [];
  return [names?.[Number(value) - 1] ?? String(value)];
}

/** How a ready-made rule goes with End. Many fit by chance, so it also tells how common that is. */
function fitOf(puzzle: Puzzle, rule: MeantRule, { obeyed, broken, open, places, elsewhere }: Fit): State {
  const all = obeyed + broken;
  if (broken || places.length) {
    const state = brokenAt(puzzle, rule, places);
    const nearly = obeyed >= 2 * broken && places.length === broken;
    return nearly ? { ...state, words: `Fits ${obeyed} of ${all}`, nearly } : state;
  }
  if (!all) return openIn(puzzle);
  if (!elsewhere) return { is: "obeyed", words: `✓ Fits End${open ? " so far" : ""}` };
  const others = elsewhere.obeyed + elsewhere.broken;
  const there = !elsewhere.obeyed ? "no other place" : !elsewhere.broken ? "every other place too" : `${elsewhere.obeyed} of ${others} other places`;
  const here = open ? `${all} so far` : all === 1 ? "here" : all === 2 ? "both" : `all ${all}`;
  return { is: "obeyed", words: `✓ Fits ${here}, and ${there}` };
}

/** What no rule speaks about. Marks that only help the player to count need none. */
function silentIn(notes: readonly Note[], puzzle: Puzzle, rules: readonly MeantRule[]): Silent {
  const silent: Silent = { things: [], numbers: [] };
  /** Whether the clues are runs, as a player then asks what a line without a clue is. */
  const areRuns = (id: string) => rules.some((rule) => "use" in rule && RUNS.has(rule.use) && marksOfRule(rule).includes(id));
  for (const { about, number } of notes) {
    const meant = about === undefined ? null : puzzle.meant(about);
    if (!meant || ("id" in meant && (puzzle.sights.get(meant.id)!.idle || (about !== puzzle.word(meant.id) && !areRuns(meant.id))))) continue;
    const word = "id" in meant ? about! : meant.layer.area ?? meant.layer.word;
    if (number === undefined) silent.things.push(word);
    else if (number === "number" || number === about) silent.numbers.push(word);
  }
  return silent;
}

const RUNS: ReadonlySet<string> = new Set(["runs", "coloured runs"]);

/** Some cells in words. */
const cellsOf = (count: number): string => `${count} ${plural("cell", count)}`;

function verdictOn(proof: Proof, puzzle: Puzzle, minutes: number): Verdict {
  const { grids, layers } = puzzle.entered;
  const [one, other] = proof.answers.map((answer) => puzzle.values(answer));
  /** The cells with a place where two answers differ, out of those that count. */
  const differing = (a: Values, b: Values, counts: (place: Place) => boolean = () => true): Cell[] => {
    const places = layers.flatMap((_, i) => [...new Set([...a[i]!.keys(), ...b[i]!.keys()])]
      .filter((place) => counts(place) && (a[i]!.get(place) ?? false) !== (b[i]!.get(place) ?? false)));
    return [...new Set(places.flatMap((place) => cellsAt(grids, place)))];
  };
  const verdict = { cells: [], answers: [], clash: [] };
  switch (proof.verdict) {
    case "one": {
      const mine = layers.map(({ printed, end }): ReadonlyMap<Place, Value> => new Map([...printed, ...end]));
      const open = new Set(layers.flatMap((layer) => layer.open));
      const odd = layers.flatMap((layer) => layer.odd).flatMap((place) => cellsAt(grids, place));
      const apart = [...new Set([...differing(one!, mine, (place) => !open.has(place)), ...odd])];
      const empty = new Set([...open].flatMap((place) => cellsAt(grids, place))).size;
      const words = !odd.length && isBlank(puzzle) ? "End is still empty." : apart.length ? `But End has something else in ${cellsOf(apart.length)}.`
        : !empty ? "It is the one in End." : `End agrees with it so far. ${cellsOf(empty)} of it ${empty === 1 ? "is" : "are"} still empty.`;
      return { ...verdict, is: "one", title: "Exactly one answer", words, cells: apart, answers: apart.length || empty ? [{ name: "The answer", values: one! }] : [] };
    }
    case "more": {
      const apart = differing(one!, other!);
      const answers = [{ name: "One answer", values: one! }, { name: "Another", values: other! }];
      return { ...verdict, is: "more", title: "More than one answer", words: `Two of them differ in ${cellsOf(apart.length)}.`, cells: apart, answers };
    }
    case "none": return { ...verdict, is: "none", title: "No answer", words: "Nothing obeys all of these rules." };
    case "cannot say": return { ...verdict, is: "unknown", title: "Couldn't tell", words: proof.text };
    case "stopped": {
      const isTime = proof.why === "time";
      const longer = isTime ? MINUTES.find((more) => more > minutes) : undefined;
      const why = !isTime ? "This needs more memory than there is." : minutes === 1 ? "A minute wasn't enough." : `${minutes} minutes weren't enough.`;
      return {
        ...verdict, is: "unknown", title: "Couldn't tell", longer,
        words: `${why} ${one ? "There is an answer, but maybe not only one." : "That says nothing about the puzzle."} It gets easier with more of the answer printed in Start.`,
        answers: one ? [{ name: "The one found", values: one }] : [],
      };
    }
  }
}

/** Which rules are to blame when there is no answer. */
function blameOf(told: Clash, puzzle: Puzzle): Pick<Verdict, "words" | "clash" | "cells"> {
  if (told.verdict !== "none") return { words: "Nothing obeys all of these rules. It would take too long to find out which of them can't go together.", clash: [], cells: [] };
  const clash = told.rules.map(({ rule, places }) => ({ index: rule, spots: places.map((place) => puzzle.spot(place)) }));
  const cells = [...new Set(clash.flatMap(({ spots }) => spots.flatMap((spot) => spot.cells)))];
  const words = !clash.length ? "What is printed in Start can't be part of any answer." : clash.length === 1 ? "This rule can't hold:"
    : `These rules can't all hold:${told.least ? "" : " (There was no time to leave out those that don't matter.)"}`;
  return { words, clash, cells };
}

/** The marks of a sort, with the texts that belong to them. */
export const keysOf = ({ keys, labels }: Drawn): Key[] => keys.flatMap((key) => (labels.has(key) ? [key, labels.get(key)!] : [key]));
