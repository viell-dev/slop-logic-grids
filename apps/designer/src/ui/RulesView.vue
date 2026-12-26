<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { Key, MeantRule } from "../document/design";
import type { DesignDocument, Drawing } from "../document/document";
import { toSheet } from "../geometry/fields";
import { plural } from "../geometry/kinds";
import { gridOf, type Cell } from "../geometry/names";
import { outlinesOf } from "../geometry/outline";
import { addRule, beginWith, bringTogether, changeMeaning, countAsWalls, ENTRIES, fillIn, removeRule, setNumbers, setSubject, tellApart, type Entry } from "../meaning/edits";
import { MOST_NUMBERS } from "../document/readFile";
import { marksOfRule } from "../meaning/drawn";
import { cellsAt, layerWords, type Layer } from "../meaning/entered";
import type { Spot } from "../meaning/puzzle";
import type { Subject } from "../meaning/sight";
import { toolName } from "../play/proposal";
import { HIGHLIGHT } from "../sheet/overlay";
import { marksAt } from "../sheet/hits";
import { surveyShapes } from "../sheet/surveyShapes";
import { extentOf } from "../sheet/picture";
import { sceneOf } from "../sheet/scene";
import { covered, coveredBy, outlineShapes } from "../sheet/selected";
import { Sheet } from "../sheet/sheet";
import { UNIT } from "../sheet/units";
import { fromPixel } from "../sheet/view";
import type { Toolset } from "../tools/readyMade";
import AnswerSample from "./AnswerSample.vue";
import BuildPanel from "./BuildPanel.vue";
import { useBuilding, type Option } from "./building";
import { useCopying } from "./copying";
import Icon from "./Icon.vue";
import type { Proofs } from "./proofs";
import RuleList from "./RuleList.vue";
import RulesPanel from "./RulesPanel.vue";
import { inWords, keysOf, useRuling, type Choice, type Line, type Row } from "./ruling";
import { thumbOf } from "./sample";
import { counted } from "./selected";
import { Shapes } from "./Shapes";
import { useView } from "./viewing";
import { vWritten } from "./written";
import { startEngine } from "#engine";

/**
 * The rules of the puzzle: on the left as the player reads them, and on the right what is entered and what the marks mean.
 * A website that is built without the engine only lists the marks. `revision` tells when the design has changed.
 */
const props = defineProps<{ document: DesignDocument; revision: number; rules: string; toolsets: readonly Toolset[]; proofs: Proofs }>();
const emit = defineEmits<{ write: [rules: string]; done: []; read: [kind: "fills" | "borders", divide: boolean]; setup: [] }>();
const zoomed = defineModel<number>("zoom", { required: true });

const ruling = useRuling(props.document, () => props.revision, () => props.toolsets, props.proofs);
const { reading, rows, entered, unread, linesOf, silent, trouble, lines, verdict, answer, survey, layer, onSheet, proving, opened, choices, hindrance } = ruling;
const building = useBuilding(props.document, ruling);
const editing = building.index;
const copies = useCopying(props.document, ruling);
const { copying } = copies;

// ---- The sheet ---------------------------------------------------------------------------------------------------------

/** How near a click has to come to something thin, in pixels, and how far it may move and still be a click. */
const REACH = 4;
const RED = "#d61636";
const PINK = "#ffd1df";

const host = ref<HTMLElement>();
const visible = ref(true);
const shown = computed((): Drawing[] => (visible.value ? ["start", "end"] : ["start"]));
const { view, scale, dragged, fit, zoom, pixel, press, move, release } = useView(host, () => extentOf(props.document, ["start", "end"]));
watch(scale, (now) => { zoomed.value = now; }, { immediate: true });

let sheet: Sheet | undefined;
let from: readonly [number, number] | undefined;
function layOut() {
  sheet?.dispose();
  sheet = new Sheet(host.value!, onSheet.value, shown.value);
  sheet.setView(view.value);
  outline();
}
onMounted(layOut);
watch(onSheet, layOut);
onBeforeUnmount(() => sheet?.dispose());
watch(view, (now) => sheet?.setView(now));
watch(shown, (now) => {
  sheet?.show(now);
  outline();
});

function onPress(event: PointerEvent) {
  from = event.button === 0 ? pixel(event) : undefined;
  press(event);
}
function onRelease(event: PointerEvent) {
  release();
  const at = pixel(event);
  if (from && Math.hypot(at[0] - from[0], at[1] - from[1]) < REACH) openAt(at);
  from = undefined;
}
/** A click on a mark opens its line. */
function openAt(at: readonly [number, number]) {
  const { under } = marksAt(props.document, sceneOf(props.document, shown.value), "start", fromPixel(view.value, [...at]), REACH / (UNIT * view.value.zoom));
  const row = under.map((key) => rows.value.find((one) => keysOf(one).includes(key))).find((one) => one !== undefined);
  if (!row) return;
  if (editing.value !== null) return building.aim(row.id);
  lookUp(row.id);
}
/** Opens the rules for some marks, or with an empty name those for the whole grid, wherever the list stands. */
function lookUp(id: string) {
  if (startEngine && !unread.value) ruling.open(id);
  document.getElementById(`drawn-${id}`)?.scrollIntoView({ block: "nearest" });
}

// ---- What lights up ----------------------------------------------------------------------------------------------------

/** What the pointer or the keyboard is on in the panel, as marks, and where something is wrong. */
const pointed = shallowRef<{ rows: Row[]; wrong: readonly Spot[] } | null>(null);
const point = (row: Row | null, wrong: readonly Spot[] | null = null) => {
  pointed.value = row || wrong ? { rows: row ? [row] : [], wrong: wrong ?? [] } : null;
};
const rowsOf = (ids: readonly string[]) => rows.value.filter(({ id }) => ids.includes(id));
/** The rule on the workbench, as the list on the right has it. */
const edited = computed(() => lines.value.find(({ index }) => index === editing.value));
/** The marks of a line that is open, or of the rule that is being built, stay lit. */
const lit = computed(() => pointed.value?.rows ?? rowsOf(building.rule.value ? marksOfRule(building.rule.value) : [opened.value ?? ""]));
/** What the verdict is about, unless End breaks one of the rules that can't hold. That is nearer to the slip. */
const judged = computed(() => {
  const { cells = [], clash = [] } = verdict.value ?? {};
  return clash.some(({ index }) => lines.value[index]?.state.is === "broken") ? [] : cells;
});
/** Otherwise everything shows where End breaks a rule, or what the verdict is about. */
const broken = computed(() => {
  if (pointed.value) return pointed.value.wrong;
  if (editing.value === null && (opened.value || judged.value.length)) return [];
  const told = editing.value === null ? lines.value : edited.value ? [edited.value] : [];
  return told.flatMap(({ state }) => ("spots" in state ? state.spots : []));
});
const marked = computed(() => (pointed.value || opened.value || editing.value !== null || answer.value === "all" ? [] : judged.value));
/** What all answers have together, as far as it isn't the same in each of them. */
const spread = computed(() => (survey.value && visible.value ? surveyShapes(sceneOf(onSheet.value, shown.value), survey.value) : []));

const around = (cells: readonly Cell[]) => {
  const field = cells.length ? props.document.fields.get(gridOf(cells[0]!)!) : undefined;
  return field ? [covered([{ loops: outlinesOf(field.lattice, cells).map((loop) => loop.map(({ point }) => toSheet(field, point))) }])] : [];
};
const covers = computed(() => {
  void props.revision;
  const keys = lit.value.flatMap(keysOf);
  const marksIn = (some: readonly Key[]) => (some.length ? coveredBy(sceneOf(props.document, shown.value), "start", some) : []);
  return {
    // The heavier lines of a grid are no marks, so the boxes between them light up.
    lit: [
      ...marksIn(keys),
      ...lit.value.flatMap((row) => (row.keys.length ? [] : row.parts ?? [])).flatMap(around),
    ],
    marked: around(marked.value),
    broken: broken.value.flatMap(({ cells, keys, apart }) => [...around(cells), ...(apart ? marksIn(keys) : [])]),
  };
});
function outline() {
  const one = 1 / (UNIT * view.value.zoom);
  sheet?.setSelection([...covers.value.lit, ...covers.value.marked].flatMap((cover) => outlineShapes(cover, one, false, HIGHLIGHT)));
  sheet?.setOverlay([...spread.value, ...covers.value.broken.flatMap((cover) => outlineShapes(cover, one, false, RED, PINK))]);
}
watch([covers, spread, scale], outline);

// ---- The panel ---------------------------------------------------------------------------------------------------------

const upper = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const thumbs = computed(() => new Map(rows.value.map(({ id, group: { using, text } }) => [id, thumbOf(using, text && [...text].length <= 2 ? text : undefined)])));
const nameOf = ({ id, word }: Row) => upper(reading.value.puzzle?.word(id) ?? word);
const countOf = ({ keys, parts }: Row) => parts?.length ?? keys.length;
/** How rules read some marks, where that isn't plain: a sentence around what each is about, which the author can choose in an open line. */
interface Told { before: string; subject?: Subject; subjects: readonly Subject[]; after: string }
const listed = computed(() => rows.value.map((row) => ({ row, told: sightWords(row) })));
function sightWords({ id, keys, sort: { kind } }: Row): Told | null {
  const sight = reading.value.puzzle?.sights.get(id);
  if (!sight) return null;
  const { way, lost, subject, subjects, alike, told, joined, unread } = sight;
  const some = lost === keys.length ? (lost === 1 ? "It" : "They") : `${lost} of them`;
  const why = way === "place" || way === "cells" ? `as ${lost === 1 ? "it lies" : "they lie"} beside the grid` : "as it isn't clear which cells are meant";
  const missing = [
    lost ? `${some} ${lost === 1 ? "tells" : "tell"} a rule nothing, ${why}.` : "",
    joined ? `“${joined}” is read as several clues, one for each number.` : "",
    unread ? `${quoted(unread)} ${unread.length === 1 ? "isn't a number" : "aren't numbers"}, so to a rule ${unread.length === 1 ? "it is a clue" : "they are clues"} without one.` : "",
  ].filter(Boolean).join(" ");
  const isPlain = subject === (kind === "border" ? "region" : "self") && opened.value !== id;
  if (subject !== undefined && !isPlain) return { before: kind === "border" ? "They are" : "Each is about", subject, subjects, after: `${way === "along" ? " of its line, seen from there" : ""}. ${missing}` };
  const words = way === "points" ? "Each is about the two cells beside it." : way === "after" ? "Each is about the cells that follow it."
    : opened.value !== id ? "" : alike ? "Each begins where you began to draw it." : told ? `Each ${told === "arrow" ? "ends" : "begins"} at its ${told}.` : "";
  return words || missing ? { before: lost === keys.length ? missing : `${words} ${missing}`, subjects: [], after: "" } : null;
}
const inList = (words: readonly string[]) => upper(new Intl.ListFormat("en").format(words));
/** A few texts of clues, and how many more there are. */
const quoted = (texts: string[]) =>
  new Intl.ListFormat("en").format([...texts.slice(0, 3).map((text) => `“${text}”`), ...(texts.length > 3 ? [`${texts.length - 3} more`] : [])]);
function subjectWords({ sort: { kind } }: Row, subject: Subject): string {
  if (kind === "border") return subject === "self" ? "single walls" : "walls around regions";
  if (typeof subject === "number") return subject === 1 ? "the first cell" : `the first ${subject} cells`;
  return { line: "all cells", self: "the cell that it stands in", region: "the region around it" }[subject];
}
const choose = (row: Row, { subjects }: Told, event: Event) => setSubject(props.document, row, subjects[(event.target as HTMLSelectElement).selectedIndex]!, subjects[0]!);
/** The names of the answer tools, as End and Play have them, with what Write offers. */
const tools = computed(() => {
  const { proposal } = reading.value;
  const { write, brushes, pens, division } = proposal;
  return [
    ...(write ? [`${toolName(proposal, "Write")}: ${write.choices.join(" ")}`] : []),
    ...[...brushes, ...pens].map(({ name }) => toolName(proposal, name)),
    ...(division ? [toolName(proposal, "Divide")] : []),
  ];
});

/** The layer that the author can change right here: what is written, if it has more than one thing to choose from. */
const isWritten = ({ tool, numbers }: Layer) => tool === "Write" && !!numbers;
const written = computed(() => entered.value?.layers.find(isWritten));
/** How much of a layer is printed. Where something can't be, nothing is printed. */
function printedWords({ printed, places, numbers }: Layer): string {
  const count = [...printed.values()].filter((value) => value !== false).length;
  return !count ? "" : numbers ? `${count} of ${counted(places.length, "cell")} ${count === 1 ? "is" : "are"} printed.` : `${count} ${count === 1 ? "is" : "are"} printed.`;
}

/** What End can be read as in two ways, as long as the author hasn't said which one they mean. */
const READINGS = {
  fills: { asks: "The paint in End is", plain: "colours in cells", areas: "areas of cells" },
  borders: { asks: "The borders in End are", plain: "a line along sides", areas: "walls between areas" },
};
const divides = (kind: keyof typeof READINGS) => reading.value.proposal.reading[kind] === "divide";

/** Whether Play can only know from the design's settings what to offer, as End has nothing written yet. */
const keypad = computed(() => !reading.value.proposal.written);
const range = computed(() => {
  const { numbers, names } = written.value ?? {};
  return numbers && !names && numbers.at(-1)! - numbers[0]! === numbers.length - 1 ? { from: numbers[0]!, to: numbers.at(-1)! } : null;
});
function setRange(end: "from" | "to", event: Event) {
  const input = event.target as HTMLInputElement;
  const next = { ...range.value!, [end]: input.valueAsNumber };
  const possible = Number.isInteger(input.valueAsNumber) && next.from >= 0 && next.from <= next.to && next.to - next.from < MOST_NUMBERS;
  if (possible) setNumbers(props.document, next, keypad.value);
  else input.value = String(range.value![end]);
}
/** As long as End is empty, the author says here what goes into it. */
const begin = (event?: Event) => beginWith(props.document, event && (event.target as HTMLSelectElement).value as Entry);
/** The cells with something that the player couldn't enter. */
const odd = computed(() => {
  const { grids, layers } = entered.value!;
  return [...new Set(layers.flatMap((layer) => [...layer.misprinted, ...layer.odd]).flatMap((place) => cellsAt(grids, place)))];
});
const pointAtOdd = () => { pointed.value = { rows: [], wrong: odd.value.map((cell) => ({ cells: [cell], keys: [] })) }; };
const mayBeEmpty = (event: Event) => changeMeaning(props.document, ({ empty: _, ...meaning }) => ({ ...meaning, ...((event.target as HTMLInputElement).checked && { empty: true as const }) }));

/** Printed walls in another look than those in End can be walls of the answer too. */
const canBeWalls = ({ id, sort: { kind, on }, keys }: Row) =>
  opened.value === id && kind === "border" && on !== "heavy" && !!keys.length && !!entered.value?.layers.some(({ area }) => area !== undefined);
function makeWalls(row: Row) {
  ruling.open(null);
  point(null);
  countAsWalls(props.document, row);
}

/** Puts End on the sheet, or one of the answers that the engine found, or what all answers have together. */
function look(at: number | "all" | null) {
  if (at === "all") void ruling.showAll();
  else answer.value = at;
  visible.value = true;
}
/** What the player enters, to look at one of them in all answers. */
const layers = computed(() => (survey.value && entered.value ? entered.value.layers.map(({ word }) => upper(plural(word, 2))) : []));
const toggle = (about: string) => ruling.open(opened.value === about ? null : about);
function add({ rule, along }: Choice) {
  ruling.open(null);
  point(null);
  addRule(props.document, rule, rows.value, reading.value.puzzle!.sights, ...(along ? [along.rule] : []));
}
function remove({ index }: Line) {
  point(null);
  if (index === editing.value) building.close();
  removeRule(props.document, index);
}
/** Copies a rule. Where it can be about several things, the first click asks for which, and another one doesn't any more. */
async function copy({ index }: Line) {
  if (copying.value?.index === index) return copies.stop();
  const at = await copies.begin(index);
  if (at !== null) await leadTo(at, true);
}
const copyAs = ({ index }: Line, other?: MeantRule) => leadTo(copies.finish(other ?? reading.value.rules[index]!), !other);
/** Goes on at a copy. One that says the same again is there to be changed. */
async function leadTo(index: number, isSame: boolean) {
  ruling.open(null);
  point(null);
  await nextTick();
  if (isSame && own.value.has(index)) return building.open(index);
  const line = document.querySelector<HTMLElement>(`[data-rule="${index}"]`);
  line?.querySelector<HTMLElement>("button[data-edit]")?.focus();
}
/** Puts the sentence of a rule on a line of its own at the end of the text for the player. */
function quote(line: Line) {
  emit("write", [props.rules, inWords(line.parts)].filter((text) => text.trim()).join("\n"));
  emit("done");
}

// ---- The workbench -----------------------------------------------------------------------------------------------------

/** The puzzle has less room while a rule is built, and all of it stays in sight. */
watch(() => editing.value !== null, () => void nextTick(fit));
function build(row: Row | null) {
  ruling.open(null);
  point(null);
  building.begin(row?.id);
}
function edit({ index }: Line) {
  ruling.open(null);
  point(null);
  building.open(index);
}
/** The keyboard goes on at the line of the rule. */
async function finish() {
  const index = editing.value;
  building.close();
  point(null);
  await nextTick();
  document.querySelector<HTMLElement>(`[data-rule="${index}"] button[data-edit]`)?.focus();
}
const pointAt = (option: Option | null) => { pointed.value = option?.marks.length ? { rows: rowsOf(option.marks), wrong: [] } : null; };
const own = computed(() => new Set(reading.value.rules.flatMap((rule, index) => ("use" in rule ? [] : [index]))));

/** What a list of rules asks for. `row` are the marks that it is about. */
const changes = (row: Row | null) => ({
  fill: ({ index }: Line, blank: string, value: string | number) => fillIn(props.document, index, blank, value),
  remove, add, edit, quote, copy, copyAs, build: () => build(row), point: (wrong: Spot[] | null) => point(wrong && row, wrong),
});
/** The rules that can't hold together, with their sentences. A click opens the marks that one is about. */
const clash = computed(() => (verdict.value?.clash ?? []).map(({ index, spots }) => ({
  index, spots, words: inWords(lines.value[index]!.parts),
})));
const openRule = (index: number) => ruling.open(marksOfRule(reading.value.rules[index]!)[0] ?? "");

/** The first Esc closes what is open in the view, and tells so. */
function escape(): boolean {
  if (editing.value !== null) return void finish(), true;
  if (copying.value) return copies.stop(), true;
  if (opened.value === null) return false;
  ruling.open(null);
  return true;
}
defineExpose({ fit, zoom, escape, isBuilding: computed(() => editing.value !== null) });
</script>

<template>
  <div class="rules-view" :class="{ building: editing !== null }">
    <aside class="panel for-player" aria-label="Rules for the player">
      <h2 class="hidden">Rules for the player</h2>
      <RulesPanel :rules="rules" @write="$emit('write', $event)" @done="$emit('done')" />
      <p class="note">This is what the player reads.<template v-if="startEngine"> The program can't read it. What it checks stands on the right.</template></p>
    </aside>

    <div class="stage">
      <div
        ref="host"
        class="drawn-puzzle"
        :class="{ dragged: dragged !== null }"
        role="region"
        aria-label="Puzzle"
        @pointerdown="onPress"
        @pointermove="move"
        @pointerup="onRelease"
        @pointercancel="release"
        @contextmenu.prevent
      />
      <button type="button" class="answer" :aria-pressed="visible" @click="visible = !visible">{{ visible ? "Hide the answer" : "Show the answer" }}</button>
      <BuildPanel v-if="editing !== null" :building="building" :line="edited" @done="finish" @point="pointAt" />
    </div>

    <aside class="panel meaning" aria-label="What it means">
      <div class="lists">
        <h2 class="hidden">What it means</h2>
        <section class="enters">
          <h3 class="eyebrow">The player enters</h3>
          <template v-if="startEngine">
            <label v-for="kind in reading.proposal.questions" :key="kind" class="reading">
              {{ READINGS[kind].asks }}
              <select :value="divides(kind)" @change="$emit('read', kind, ($event.target as HTMLSelectElement).value === 'true')">
                <option :value="false">{{ READINGS[kind].plain }}</option>
                <option :value="true">{{ READINGS[kind].areas }}</option>
              </select>
            </label>
          </template>
          <template v-if="startEngine && entered">
            <template v-for="layer in entered.layers" :key="layer.tool">
              <p v-if="isWritten(layer) && range" class="range">
                {{ upper(layer.word) }}s from
                <input type="number" step="1" min="0" aria-label="Lowest number" v-written="range.from" @change="setRange('from', $event)" /> to
                <input type="number" step="1" min="0" aria-label="Highest number" v-written="range.to" @change="setRange('to', $event)" />
              </p>
              <p v-else-if="layer.looks" class="looks">
                {{ plural(upper(layer.word), 2) }}: <AnswerSample v-for="(choice, i) in layer.looks" :key="i" :choice="choice" />
              </p>
              <p v-else>{{ layerWords(layer) }}</p>
              <label v-if="isWritten(layer)" class="check"><input type="checkbox" :checked="layer.empty" @change="mayBeEmpty" /><span>Cells may stay empty</span></label>
              <p v-else-if="layer.empty" class="why">Not every place gets one.</p>
              <p v-if="printedWords(layer)" class="why">{{ printedWords(layer) }}</p>
              <button v-if="isWritten(layer) && document.meaning.numbers && !keypad" type="button" class="quiet small" @click="setNumbers(document, undefined, false)">Read from End again</button>
            </template>
            <p v-if="odd.length" class="warn">
              <button type="button" @pointerenter="pointAtOdd" @pointerleave="point(null)" @focus="pointAtOdd" @blur="point(null)">
                {{ counted(odd.length, "cell") }} {{ odd.length === 1 ? "has" : "have" }} something else.
              </button>
            </p>
            <button v-if="!reading.proposal.total" type="button" class="quiet small" @click="begin()">Something else</button>
          </template>
          <template v-else>
            <p v-for="tool in tools" :key="tool">{{ tool }}</p>
            <p v-if="unread && (startEngine || !tools.length)" class="why">{{ startEngine ? unread.why : "Nothing yet. This is read from End." }}</p>
            <label v-if="startEngine && unread?.nothing" class="reading">
              The player enters
              <select @change="begin">
                <option value="" selected disabled>…</option>
                <option v-for="(words, entry) in ENTRIES" :key="entry" :value="entry">{{ words }}</option>
              </select>
            </label>
            <p v-if="startEngine && unread && reading.rules.length" class="why">{{ counted(reading.rules.length, "rule") }} can't be shown until that is clear.</p>
          </template>
        </section>

        <p v-if="trouble" class="trouble" role="alert">{{ trouble }}</p>

        <section v-if="startEngine && entered" class="everywhere-rules">
          <h3 class="eyebrow">Everywhere</h3>
          <RuleList :lines="linesOf()" :open="opened === ''" :choices="choices" about="everywhere" :own="own" :editing="editing" :copying="copying" v-on="changes(null)" />
          <button type="button" class="add" :aria-expanded="opened === ''" @click="toggle('')"><Icon name="plus" />Add a rule</button>
        </section>

        <section class="drawn">
          <h3 class="eyebrow">What you drew</h3>
          <p v-if="!rows.length" class="why">Nothing in Start needs a rule.</p>
          <ul v-else>
            <li v-for="{ row, told } in listed" :id="`drawn-${row.id}`" :key="row.id">
              <component
                :is="startEngine && entered ? 'button' : 'div'"
                class="row"
                v-bind="startEngine && entered ? { type: 'button', 'aria-expanded': opened === row.id } : {}"
                @click="startEngine && entered && toggle(row.id)"
                @pointerenter="point(row)"
                @pointerleave="point(null)"
                @focus="point(row)"
                @blur="point(null)"
              >
                <svg class="thumb" :viewBox="thumbs.get(row.id)!.box" aria-hidden="true"><Shapes :shapes="thumbs.get(row.id)!.shapes" /></svg><b>{{ countOf(row) }}</b><span>{{ nameOf(row) }}</span><small>{{ row.group.what }}</small>
              </component>
              <p v-if="told" class="why">
                {{ told.before }}
                <select v-if="told.subject !== undefined && opened === row.id" :aria-label="`What ${nameOf(row)} is about`" @change="choose(row, told, $event)">
                  <option v-for="subject in told.subjects" :key="subject" :selected="subject === told.subject">{{ subjectWords(row, subject) }}</option>
                </select><template v-else-if="told.subject !== undefined">{{ subjectWords(row, told.subject) }}</template>{{ told.after }}
              </p>
              <button v-if="canBeWalls(row)" type="button" class="quiet small" title="The areas end at them, and the player can't remove them" @click="makeWalls(row)">
                {{ countOf(row) === 1 ? "It is a wall" : "They are walls" }} of the answer
              </button>
              <template v-if="opened === row.id">
                <button v-if="row.sides" type="button" class="quiet small" @click="tellApart(document, row, rows)">{{ inList(row.sides) }} mean different things</button>
                <button v-else-if="row.sort.side" type="button" class="quiet small" @click="bringTogether(document, row)">All sides mean the same</button>
              </template>
              <RuleList v-if="startEngine && entered" :lines="linesOf(row.id)" :open="opened === row.id" :choices="choices" :about="nameOf(row)" :single="countOf(row) === 1" :own="own" :editing="editing" :copying="copying" v-on="changes(row)" />
            </li>
          </ul>
          <p v-if="!startEngine && reading.rules.length" class="why">
            This design also has {{ counted(reading.rules.length, "rule") }} that a program can check. This website was built without that. They stay in the file.
          </p>
        </section>
      </div>

      <section v-if="startEngine" class="prove">
        <div v-if="verdict" class="verdict" :class="verdict.is" role="status">
          <strong>{{ verdict.title }}</strong>
          <span v-if="verdict.words">{{ verdict.words }}{{ proving === null ? "" : " Looking for those that can't go together …" }}</span>
          <ul v-if="verdict.checks.length">
            <li v-for="{ isRight, words } in verdict.checks" :key="words" :class="{ right: isRight }"><Icon :name="isRight ? 'check' : 'warning'" /><span>{{ words }}</span></li>
          </ul>
        </div>
        <template v-if="reading.rules.length">
          <p v-if="silent.things.length" class="why silent" :class="{ cause: verdict?.is === 'more' }">
            No rule speaks about: <template v-for="({ word, about }, i) in silent.things" :key="word">{{ i ? ", " : "" }}<button type="button" title="Show the rules for it" @click="lookUp(about)">{{ word }}</button></template>.{{ verdict?.is === "more" ? " That can be why there are several answers." : "" }}
          </p>
          <p v-if="silent.numbers.length" class="why">No rule reads the number of: {{ silent.numbers.join(", ") }}.</p>
        </template>
        <button v-if="verdict?.copies" type="button" class="quiet" title="Undo takes it back" @click="ruling.copy()">Copy the answer to End</button>
        <button v-if="verdict?.setup" type="button" class="quiet" title="Shows End with what the solver can enter" @click="$emit('setup')">Open the answer tools</button>
        <ul v-if="clash.length" class="clash" aria-label="Rules that can't hold together">
          <li v-for="{ index, spots, words } in clash" :key="index">
            <button type="button" class="quiet" @click="openRule(index)" @pointerenter="point(null, spots)" @pointerleave="point(null)" @focus="point(null, spots)" @blur="point(null)">{{ words }}</button>
          </li>
        </ul>
        <div v-if="verdict?.answers.length" class="found" role="group" aria-label="On the sheet">
          <button type="button" :aria-pressed="answer === null" @click="look(null)">End</button>
          <button v-for="({ name }, i) in verdict.answers" :key="i" type="button" :aria-pressed="answer === i" @click="look(i)">{{ name }}</button>
          <button v-if="verdict.hasMore" type="button" :aria-pressed="answer === 'all'" title="Shows what is the same in every answer, and what isn't" @click="look('all')">All answers</button>
        </div>
        <div v-if="survey" class="survey">
          <div v-if="layers.length > 1" class="found" role="group" aria-label="What to look at in all answers">
            <button v-for="(words, i) in layers" :key="i" type="button" :aria-pressed="layer === i" @click="layer = i">{{ words }}</button>
          </div>
          <p :role="proving === null ? 'status' : undefined">{{ survey.words }}</p>
          <p v-if="survey.signs" class="why">{{ survey.signs }}</p>
          <button v-if="proving === null && survey.longer" type="button" class="quiet" @click="ruling.goOn(survey.longer)">{{ survey.goesOn }}</button>
        </div>
        <p v-if="hindrance" class="why">{{ hindrance }}</p>
        <button v-if="proving === null && verdict?.longer" type="button" class="quiet" @click="ruling.prove(verdict.longer)">Search for {{ verdict.longer }} minutes</button>
        <button v-if="proving === null" type="button" class="main" :disabled="hindrance !== ''" title="Finds out whether the puzzle has exactly one answer" @click="ruling.prove()">Prove</button>
        <button v-else type="button" class="quiet" @click="ruling.stop()">Stop<span class="seconds">{{ proving }} s</span></button>
      </section>
    </aside>
  </div>
</template>

<style>
/* It lies over the tools, the sheet and the panel, which stay as they are beneath it. */
.rules-view {
  grid-row: 1; grid-column: 1 / 5; z-index: 1; position: relative; min-height: 0; background: var(--shell);
  display: grid; grid-template-columns: clamp(12rem, 20vw, 19rem) minmax(0, 1fr) clamp(17.5rem, 26vw, 24rem);

  > .panel { grid-area: auto; min-height: 0; }
  > .for-player { border-right: 1px solid var(--line); border-left: 0; }
  .rules textarea { min-height: 16rem; max-height: none; }

  .stage { position: relative; display: grid; grid-template-rows: minmax(0, 1fr) auto; min-width: 0; min-height: 0; }
  .drawn-puzzle { overflow: hidden; background: var(--sheet); contain: strict; cursor: grab; touch-action: none; user-select: none; }
  .drawn-puzzle.dragged { cursor: grabbing; }
  .answer { position: absolute; top: 0; left: 50%; translate: -50%; border-radius: 0 0 0.375rem 0.375rem; background: #17403e; white-space: nowrap; }
  .answer:hover { background: #23615d; }

  /* Prove stays in sight however long the lists above it are. */
  .meaning { display: flex; flex-direction: column; overflow: hidden; }
  .lists { position: relative; flex: 1; min-height: 0; overflow-y: auto; }
  .meaning section { display: grid; gap: 0.5rem; padding: 0.75rem 0.875rem; border-bottom: 1px solid var(--line); }
  .meaning ul { display: grid; gap: 0.25rem; list-style: none; }
  .meaning :is(input[type="number"], select) { padding: 0.0625rem 0.25rem; border: 1px solid var(--edge); border-radius: 0.1875rem; background: var(--deep); color: var(--text); font: inherit; }
  .meaning input[type="number"] { width: 3.5rem; }
  .small { justify-self: start; padding: 0.0625rem 0.375rem; font-size: 0.75rem; }
  .warn button { padding: 0; color: #ffcf85; text-align: left; }
  .trouble { padding: 0.75rem 0.875rem; border-bottom: 1px solid var(--line); color: #ff9a8d; }

  .row { display: flex; align-items: center; justify-content: flex-start; gap: 0.5rem; width: 100%; padding: 0.25rem 0.375rem; border-radius: 0.25rem; text-align: left; }
  .row b { min-width: 1.25rem; font-variant-numeric: tabular-nums; }
  .row span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .row small { color: var(--quiet); }
  .row[aria-expanded="true"] { background: #3a3325; }
  .add { justify-self: start; border: 1px dashed var(--edge); }
  .add .icon { width: 0.875rem; height: 0.875rem; }

  .rule-lines > li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.125rem 0.25rem; padding: 0.375rem 0.25rem 0.375rem 0.5rem; border-left: 2px solid var(--edge); }
  .rule-lines > li:hover { background: var(--raised); }
  .rule-lines > .editing { border-color: var(--start); background: var(--raised); }
  .rule-lines .does { display: flex; align-self: start; }
  .rule-lines .only-icon { padding: 0.0625rem; color: var(--quiet); }
  .rule-lines .icon { width: 0.875rem; height: 0.875rem; }
  .drawn .rule-lines { margin-left: 1.125rem; }
  .drawn li > .small { margin: 0.25rem 0 0.125rem 0.375rem; }
  .sentence { line-height: 1.6; overflow-wrap: anywhere; }
  .state { grid-column: 1 / -1; color: var(--quiet); }
  .copies { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.25rem; margin-block: 0.125rem; font-size: 0.75rem; }
  .reasons { grid-column: 1 / -1; display: grid; justify-items: start; }
  .reasons button { padding: 0 0.375rem; border: 0; border-left: 2px solid #ff9a8d; border-radius: 0; background: none; color: #ffc4bc; font-size: smaller; text-align: left; }
  .reasons button:hover { background: var(--raised); color: var(--text); }
  .state.obeyed { color: #7fd69a; }
  .state:is(.broken, .wrong, .hopeless) { color: #ff9a8d; }
  .state:is(.unfinished, .nearly, .left-out) { color: #ffcf85; }
  .state.familiar { color: #9cc8f5; }
  .choices { margin: 0.25rem 0 0.25rem 0.5rem; }
  .choices > * + * { margin-top: 0.375rem; }
  .choices summary { padding: 0.25rem 0; color: var(--quiet); cursor: pointer; }
  .choices summary:hover { color: var(--text); }
  .looks { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; }
  .looks svg { width: 1.375rem; height: 1.375rem; }
  .choices .own { display: flex; align-items: center; gap: 0.375rem; border-style: dashed; border-color: var(--edge); background: none; }
  .choices .along { color: var(--quiet); }
  .choices button:not(.own) { display: grid; place-content: start; gap: 0.125rem; width: 100%; padding: 0.375rem 0.5rem; border-color: var(--line); background: var(--deep); text-align: left; }

  .prove { flex: none; border-top: 1px solid var(--line); border-bottom: 0; background: var(--deep); }
  .prove > button { padding-block: 0.5rem; }
  .silent.cause { color: #ffcf85; }
  .silent button { display: inline; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; }
  .silent button:hover { color: var(--text); }
  /* With large letters, these rules leave room for the lists above them. */
  .clash { max-height: min(9rem, 16vh); overflow-y: auto; }
  .clash button { justify-content: flex-start; width: 100%; padding: 0.25rem 0.5rem; border: 0; border-left: 2px solid #ff9a8d; border-radius: 0; text-align: left; }
  .found { display: flex; flex-wrap: wrap; gap: 0.25rem; }
  .found button { flex: 1 0 auto; padding-inline: 0.5rem; }
  .found [aria-pressed="true"] { border-color: var(--end); background: var(--end); color: var(--ink); }
  .survey { display: grid; gap: 0.25rem; }
  .seconds { min-width: 2.5rem; color: var(--quiet); font-variant-numeric: tabular-nums; text-align: right; }
  .verdict { display: grid; gap: 0.125rem; padding: 0.5rem 0.625rem; border-left: 4px solid var(--quiet); border-radius: 0.1875rem; background: var(--raised); }
  .verdict strong { font-size: 1rem; }
  .verdict.one { border-color: #5fc27e; }
  .verdict li { display: flex; gap: 0.375rem; color: #ffcf85; }
  .verdict li.right { color: #7fd69a; }
  .verdict .icon { flex: none; width: 0.875rem; height: 1.25em; }
  .verdict:is(.more, .none) { border-color: #ff9a8d; }
}
/* A narrow window has no room for the text of the player beside the blocks. */
@media (max-width: 60rem) {
  .rules-view.building { grid-template-columns: minmax(0, 1fr) clamp(17.5rem, 26vw, 24rem); }
  .rules-view.building > .for-player { display: none; }
}
@media (max-width: 79rem) {
  .with-help .rules-view { grid-column: 1 / 4; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); }
  .with-help .rules-view > .meaning { display: none; }
}
</style>
