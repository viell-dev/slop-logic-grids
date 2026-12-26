/** What the Rules view shows: what was drawn, the rules, what End makes of them, and the verdict. */
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { Broken, Fit, Limit, Note, Offers, Phrased, Problem, Problems, Reason } from "@logic-grids/engine";
import type { Key, MeantRule, ReadyRule } from "../document/design";
import type { DesignDocument } from "../document/document";
import { same } from "../document/same";
import { plural } from "../geometry/kinds";
import type { Cell } from "../geometry/names";
import { drawnIn, markLike, marksOfRule, printedIn, type Drawn } from "../meaning/drawn";
import { enteredIn, type Layer } from "../meaning/entered";
import { copyToEnd, hurdlesFor } from "../meaning/handover";
import { marksOf, withAnswer } from "../meaning/onSheet";
import { Puzzle, type Spot, type Values } from "../meaning/puzzle";
import { wordFor } from "../meaning/sorts";
import { drawnFrom, surveyOf } from "../meaning/survey";
import { propose } from "../play/proposal";
import type { Toolset } from "../tools/readyMade";
import { groupOf, type Group } from "./adds";
import type { Proofs } from "./proofs";
import { surveyWords } from "./surveyWords";
import { isBlank, MINUTES, verdictOn, type Verdict } from "./verdict";
import { choiceWords, paintWords, plainColours, toolWords } from "./words";
import { startEngine } from "#engine";

/** Checking is quick, so this only ends a search that would never do. */
const CHECK: Limit = { ms: 5_000 };
/** Whether a rule can hold at all shows quickly or hardly ever. */
const ALONE: Limit = { ms: 1_000 };
/** Whether a rule is a familiar one mostly shows at once. */
const FAMILIAR: Limit = { ms: 5_000 };
/** Up to so many numbers are told, as in `End has 2 and 4 there`. */
const MOST_TOLD = 9;
/** So many different reasons are told where a rule is broken in several places. */
const MOST_REASONS = 3;

/** One line of the list of what was drawn. */
export interface Row extends Drawn { group: Group; word: string }
/** What End says about a rule. */
export type State =
  | { is: "waiting" | "untold" }
  | { is: "open" | "obeyed" | "unfinished" | "wrong"; words: string }
  /**
   * `nearly` when it fits most of the marks, as a slip in End would make it. `why` tells what is wrong in some of the `spots`,
   * and `beyond` that no other answer can obey it either.
   */
  | { is: "broken"; words: string; spots: Spot[]; nearly?: boolean; why?: { words: string; spots: Spot[] }[]; beyond?: true }
  /** No answer can obey it, and End doesn't tell where the slip is. */
  | { is: "hopeless"; words: string; spots: Spot[] };
/** `note` tells what the rule leaves out. `familiar` is a ready-made rule that means the same here as one of the author's own. */
export interface Line { index: number; parts: readonly Phrased[]; state: State; note?: { words: string; spots: Spot[] }; familiar?: string }
/** A ready-made rule that could be added, and one that comes `along` with it, as every player takes that for granted. */
export interface Choice { rule: ReadyRule; parts: readonly Phrased[]; state: State; along?: Choice }
/** What no rule speaks about, with the marks whose rules would do, and what has a number that no rule reads, in words. */
export interface Silent { things: { word: string; about: string }[]; numbers: string[] }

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

export function useRuling(document: DesignDocument, revision: () => number, toolsets: () => readonly Toolset[], proofs: Proofs) {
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
  /** What there is to prove. As long as it is the same, so is what was proven. */
  const question = computed(() => reading.value.puzzle?.question(reading.value.rules) ?? null);
  const proven = computed(() => (question.value === null ? undefined : proofs.all.value.get(question.value)));
  const unproven = computed(() => (proofs.failed.value?.question === question.value ? proofs.failed.value?.why ?? "" : ""));
  /** What was proven about the puzzle as it is, and how End and Play go with that now. */
  const verdict = computed((): Verdict | null => {
    const { puzzle, proposal } = reading.value;
    return proven.value && puzzle ? verdictOn(proven.value, puzzle, (values, isShown) => hurdlesFor(document, proposal, puzzle.entered, values, isShown)) : null;
  });
  /** Which of the answers of the verdict is on the sheet, in the place of End, or what all answers have together. */
  const answer = ref<number | "all" | null>(null);
  /** What is known about all answers, of one of the things that the player enters. */
  const surveyed = computed(() => (question.value === null ? undefined : proofs.surveys.value.get(question.value)));
  const layer = ref(0);
  const survey = computed(() => {
    const { proposal, puzzle } = reading.value;
    const about = puzzle?.entered.layers[layer.value];
    if (answer.value !== "all" || !surveyed.value || !about) return null;
    const found = surveyOf(about, puzzle!.options(surveyed.value.known)[layer.value]!);
    return {
      ...surveyWords(surveyed.value, about, found), same: found.same, never: found.never,
      some: marksOf(document, proposal, about, new Map(found.some.map((place) => [place, true]))),
      several: found.several.map((one) => drawnFrom(document, proposal, about, one)),
    };
  });
  /** What is the same in every answer. It stays the same thing for as long as nothing is new in it. */
  const certain = computed<Values | undefined>((before) => {
    if (!survey.value) return undefined;
    const now = reading.value.puzzle!.entered.layers.map((_, i) => (i === layer.value ? survey.value!.same : new Map()));
    const isSame = before?.length === now.length && now.every((one, i) => one.size === before[i]!.size && [...one].every(([place, value]) => before[i]!.get(place) === value));
    return isSame ? before : now;
  });
  const onSheet = computed(() => {
    const { proposal, puzzle } = reading.value;
    const values = typeof answer.value === "number" ? verdict.value?.answers[answer.value]?.values : certain.value;
    return values && puzzle ? withAnswer(document, proposal, puzzle.entered, values) : document;
  });
  /** So many seconds the engine has been proving something, or going through all answers. */
  const proving = computed(() => (proofs.asked.value === null ? null : proofs.seconds.value));
  /** The marks whose ready-made rules are listed, an empty name for the rules about none, and those rules once they are known. */
  const opened = ref<string | null>(null);
  const choices = shallowRef<Choice[] | null>(null);

  const checker = startEngine?.();
  /** This takes longer than checking, and nothing waits for it. */
  const comparer = startEngine?.();
  let looking: AbortController | undefined;
  let comparing: AbortController | undefined;
  onBeforeUnmount(() => {
    looking?.abort();
    comparing?.abort();
    checker?.close();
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
      states[i] = isUnknown ? { is: "untold" } : found ? brokenAt(puzzle, rules[i]!, found.places, found.why)
        : open.includes(n) ? openIn(puzzle) : { is: "obeyed", words: "✓ End obeys it" };
    }
    return states;
  }

  const watched = computed(() => {
    const { puzzle, rules } = reading.value;
    return puzzle && JSON.stringify([puzzle.file(rules), puzzle.answer()]);
  });
  // A sort of marks that nothing is said about any more can get another name. What is open stays open.
  watch(rows, (now, before) => {
    const was = before.find(({ id }) => id === opened.value);
    if (was) opened.value = now.find(({ sort, keys }) => (was.sort.on === "heavy" ? sort.on === "heavy" : keys.some((key) => was.keys.includes(key))))?.id ?? null;
  });
  // The proof of a puzzle that is no more isn't worth waiting for. That is told when the author is back here.
  watch(question, (now) => { if (proofs.asked.value !== null && proofs.asked.value !== now) proofs.stop(); }, { immediate: true });
  // A change of the title or the text for the player leaves everything as it is.
  watch(watched, () => {
    comparing?.abort();
    void refresh();
  }, { immediate: true });
  watch([watched, proven], () => {
    answer.value = null;
    layer.value = 0;
  });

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
        // Without a sentence, the author still sees which rules there are, and can take them out.
        lines.value = lines.value.map(({ index, parts }) => ({ index, parts: parts.length ? parts : [nameOfRule(rules[index]!)], state: { is: "open", words: "" } }));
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

  /** Tries every rule by itself that End doesn't obey. Where End breaks one is nearer to the slip than all that can't go together. */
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
      if (!spots) continue;
      const now: State = state.is === "broken" ? { ...state, beyond: true } : { is: "hopeless", words: "No answer can obey this rule.", spots };
      lines.value = lines.value.map((line) => (line.index === index ? { ...line, state: now } : line));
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
    const others = found.filter(({ rule }) => !rules.some((other) => same(rule, other)));
    choices.value = others.map((choice) => ({ ...choice, along: others.find((other) => goesAlong(other, choice)) }));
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

  /** Those of some rules that could be added. That something is still missing in one is no hindrance. */
  async function readable(more: readonly MeantRule[]): Promise<MeantRule[]> {
    const { puzzle, rules } = reading.value;
    if (!puzzle || !checker || !more.length) return [];
    const { problems } = await checker.read(puzzle.file([...rules, ...more]));
    return more.filter((_, i) => !problems.some(({ rule, gap }) => rule === rules.length + i && !gap));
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
    if (question.value === null || hindrance.value || proving.value !== null) return;
    await proofs.prove(question.value, minutes);
  }

  /** Shows what all answers have together. The engine begins to find that out as soon as somebody wants to know. */
  async function showAll(): Promise<void> {
    answer.value = "all";
    if (!surveyed.value) await goOn(MINUTES[0]!);
  }
  async function goOn(minutes: number): Promise<void> {
    if (question.value !== null && proving.value === null) await proofs.survey(question.value, minutes);
  }

  /**
   * Puts the only answer into End. That can change what the puzzle is, as when no cell is left empty any more. Then it is
   * proven again, for as long as it took before.
   */
  async function copy(): Promise<void> {
    const { puzzle, proposal } = reading.value;
    const now = proven.value;
    if (!puzzle || now?.proof.verdict !== "one") return;
    copyToEnd(document, proposal, puzzle.entered, puzzle.values(now.proof.answers[0]!));
    await nextTick();
    if (!proven.value) await prove(now.minutes);
  }

  return {
    reading, rows, entered, unread, linesOf, silent, trouble: computed(() => trouble.value || unproven.value), lines, verdict, answer, survey, layer, onSheet, proving, opened, choices, hindrance, open, readable, prove, showAll, goOn, copy,
    stop: proofs.stop,
  };
}

const nameOfRule = (rule: MeantRule): string => ("use" in rule ? `“${rule.use}”` : "A rule of your own");
const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const openIn = (puzzle: Puzzle): State => ({ is: "open", words: isBlank(puzzle) ? "End is still empty, so it can't tell" : "End doesn't tell yet" });

/** What is wrong in the places that break a rule, or else what End has there. */
function brokenAt(puzzle: Puzzle, rule: MeantRule, places: readonly string[], reasons: Broken["why"] = []): State & { is: "broken" } {
  const spots = places.map((place) => puzzle.spot(place));
  if (spots.length > 1) {
    const found = reasons.flatMap((reason, i) => (reason ? [{ words: reason.text, spots: spotsOf(puzzle, reason, spots[i]) }] : []));
    const alike = [...Map.groupBy(found, ({ words }) => words)].map(([words, all]) => ({ words, spots: all.flatMap((one) => one.spots) }));
    return { is: "broken", words: `End breaks it in ${spots.length} places.`, spots, ...(alike.length && { why: alike.slice(0, MOST_REASONS) }) };
  }
  const [reason] = reasons;
  if (reason) return { is: "broken", words: reason.text, spots: spotsOf(puzzle, reason, spots[0]) };
  const spoken = puzzle.layersOf(rule).filter(({ on, numbers }) => on === "cell" && numbers);
  const cells = spots[0]?.cells ?? [];
  const told = spoken.length === 1 ? cells.flatMap((cell) => wordAt(spoken[0]!, cell)) : [];
  const words = told.length && told.length <= MOST_TOLD ? `End has ${new Intl.ListFormat("en").format(told)} there.`
    : cells.length ? "End breaks it in one place." : "End breaks this rule.";
  return { is: "broken", words, spots };
}
/** Where to look for a reason: at what the rule is about, and in there at what is wrong. */
const spotsOf = (puzzle: Puzzle, { places }: Reason, about?: Spot): Spot[] => [...(about ? [about] : []), ...places.map((place) => puzzle.spot(place))];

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
  const areRuns = (id: string) => rules.some((rule) => "use" in rule && Object.hasOwn(NO_RUNS, rule.use) && marksOfRule(rule).includes(id));
  for (const { about, number } of notes) {
    const meant = about === undefined ? null : puzzle.meant(about);
    if (!meant || ("id" in meant && (puzzle.sights.get(meant.id)!.idle || (about !== puzzle.word(meant.id) && !areRuns(meant.id))))) continue;
    const word = "id" in meant ? about! : meant.layer.area ?? meant.layer.word;
    if (number === undefined) silent.things.push({ word, about: "id" in meant ? meant.id : "" });
    else if (number === "number" || number === about) silent.numbers.push(word);
  }
  return silent;
}

/** For the runs of each sort: the rule that a line without a clue has none, and the blank of both with what the player enters. */
const NO_RUNS: Readonly<Record<string, readonly [use: string, blank: string]>> = { runs: ["none in it", "star"], "coloured runs": ["nothing in it", "colour"] };
/** Whether this says that the lines without a clue stay empty, for clues that are runs. It doesn't go along if End has something there. */
function goesAlong({ rule, state }: Choice, { rule: runs }: Choice): boolean {
  const [use, blank] = NO_RUNS[runs.use] ?? [];
  return use === rule.use && same(rule.with[blank!], runs.with[blank!]) && JSON.stringify(rule.with.group).endsWith(` bare"]`) && (state.is === "obeyed" || state.is === "open");
}

/** The marks of a sort, with the texts that belong to them. */
export const keysOf = ({ keys, labels }: Drawn): Key[] => keys.flatMap((key) => (labels.has(key) ? [key, labels.get(key)!] : [key]));
