<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { Drawing } from "../document/document";
import { readRules } from "../document/rulesText";
import AnswerSample from "./AnswerSample.vue";
import { choiceWords } from "./words";
import { KEYS } from "../play/brushes";
import { directionHelp } from "../play/paths";
import { gridNames, placeNames, whereFor } from "../play/where";
import { answerRows, brushRows } from "../help/answerRows";
import { divideRows, pathRows } from "../help/pathRows";
import { WASHES, type Mode } from "../play/divide";
import type { Game, Tool } from "../play/game";
import { keypadFor, toolName } from "../play/proposal";
import { COLOURS, MODES, WRITING } from "../play/notes";
import type { Size, View } from "../sheet/view";
import HelpFrame from "./HelpFrame.vue";
import Icon from "./Icon.vue";
import ModeSwitch from "./ModeSwitch.vue";
import { usePlaySheet } from "./playSheet";
import { altName } from "./shortcuts";
import RulesText from "./RulesText.vue";

const props = defineProps<{ game: Game; designerView?: { view: View; size: Size }; unlisted?: boolean }>();
const emit = defineEmits<{ leave: [view: Drawing | "rules", setup?: boolean]; open: [] }>();
const { game } = props;
const { write, brushes, pens, ready } = game.proposal;
const settings = game.proposal.reading.answers;
const drawing = [...brushes, ...pens];
const several = game.tools.length > 1;
const choices = write?.choices ?? [];
const digits = choices.every((key) => /^[0-9]$/.test(key));
const { keypad, phone, withZero, shortcuts } = keypadFor(choices);
const nameOf = (kind?: Tool) => kind ? toolName(game.proposal, kind) : "";
const rules = readRules(game.sheet.rules);
const help = ref(false);
const report = ref<HTMLElement>();
const list = new Intl.ListFormat("en");
const compared = list.format(game.tools.map((kind) => {
  const custom = game.proposal.reading.answers?.[kind]?.name;
  if (custom) return custom;
  switch (kind) {
    case "Write": return digits ? "digits" : "text";
    case "Shade": return "shading";
    case "Place": return "symbols";
    case "Trace": return "sides";
    case "Connect": return pens.some((pen) => pen.name === "Connect" && pen.choices.some((item) => item.apart)) ? "lines" : "joined cells";
    case "Divide": return game.proposal.division?.sidesOnly ? "area borders" : "area borders and cuts";
  }
}));
const {
  host, input, where, zoom, canUndo, canRedo, selected, result, press, move, release, wheel, keydown, typed,
  focus, act, type, clear, history, scale, fit, home, active, use, choice, pick, pipette, mode, pointer, aim,
  writing, multiple, setMultiple, hidden, helpers, used, toggle, leave, saved, started, puzzleView, togglePicture,
} = usePlaySheet(game, props.designerView, help, shortcuts);
function keys(event: KeyboardEvent) {
  if (!props.designerView && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
    event.preventDefault();
    emit("open");
  } else keydown(event);
}
const regions = game.active && game.guides.hasRegions;
const guides = [
  ...(write ? [{ name: "selection", label: "Lines through my selection" } as const] : []),
  { name: "pointer", label: "Lines through the pointer" } as const,
  ...(regions ? [{ name: "regions", label: "With the region around it" } as const] : []),
  ...(write ? [{ name: "matching", label: digits ? "Highlight matching digits" : "Highlight matching text" } as const] : []),
  ...(write?.greyAfter ? [{ name: "grey", label: "Grey out used-up " + (digits ? "digits" : "characters") } as const] : []),
  ...(ready ? [{ name: "mistakes", label: "Show mistakes at once" } as const] : []),
];
const dividing = computed(() => active.value === "Divide");
const names = gridNames(game.sheet.grids);
const onlyGrid = [...game.sheet.grids].filter(([, grid]) => grid.kind !== "clues").map(([id]) => id);
/** Where the tool works, unless it is the only grid and nothing else. */
const gridList = computed(() => {
  if (!active.value) return "";
  const { grids } = whereFor(game.proposal, active.value);
  if (onlyGrid.length === 1 && grids.length === 1 && grids[0] === onlyGrid[0]) return "";
  return list.format(grids.map((id) => names.get(id)!));
});
function aimAt(event: Event) {
  act(() => {
    game.aimAt((event.target as HTMLSelectElement).value);
    focus();
  });
}
function narrow(to: Mode) {
  act(() => {
    game.divider.mode = mode.value === to ? null : to;
    focus();
  });
}
const brush = computed(() => drawing.find(({ name }) => name === active.value));
const pen = computed(() => pens.find(({ name }) => name === active.value));
const apart = computed(() => pen.value?.name === "Connect" && pen.value.choices[choice.value - 1]?.apart);
const rows = computed(() => {
  if (dividing.value) return divideRows(game.proposal.division?.sidesOnly);
  const tool = brush.value;
  if (tool) return "lands" in tool
    ? brushRows(aim.value ? game.brush! : tool, game.sheet.fields.list.some((field) => field.block))
    : pathRows(tool, choice.value);
  return write ? answerRows(write) : [];
});
const preview = (name: string) => {
  const tool = drawing.find((one) => one.name === name)!;
  return tool.choices[name === active.value && choice.value ? choice.value - 1 : 0]!;
};
const places = (lands: Set<string>) => list.format([...lands].map((land) => land + "s"));

const setting = "logic-grids.tell-when-solved";
function readSetting() {
  try { return localStorage.getItem(setting) === "yes"; }
  catch { return false; }
}
const auto = ref(ready && readSetting());
game.tellWhenSolved(auto.value);
watch(auto, (on) => {
  act(() => game.tellWhenSolved(on));
  try { localStorage.setItem(setting, on ? "yes" : "no"); }
  catch { /* The switch still works for this game. */ }
});

function showResult() {
  if (result.value) {
    help.value = false;
    void nextTick(() => report.value?.scrollIntoView({ block: "nearest" }));
  }
}
watch(result, showResult);
function check() {
  act(() => game.check());
  showResult();
}
</script>

<template>
  <div class="studio player" :class="{ 'with-help': help }" @keydown="keys">
    <header class="top" @mousedown.prevent>
      <ModeSwitch />
      <button v-if="!designerView" type="button" title="Open (Ctrl+O)" aria-keyshortcuts="Control+O" @click="$emit('open')"><Icon name="open" />Open</button>
      <button type="button" class="only-icon" aria-label="Undo" title="Undo (Ctrl+Z)" :disabled="!canUndo" @click="history('undo')"><Icon name="undo" /></button>
      <button type="button" class="only-icon" aria-label="Redo" title="Redo (Ctrl+Y)" :disabled="!canRedo" @click="history('redo')"><Icon name="redo" /></button>
      <button type="button" :disabled="!started" @click="history('restart')"><Icon name="restart" />Start again</button>
      <h1 class="title"><strong>{{ game.sheet.title || "Untitled puzzle" }}</strong></h1>
      <span v-if="designerView" class="drawings" role="group" aria-label="Drawing">
        <button type="button" class="start" aria-pressed="false" @click="$emit('leave', 'start')"><Icon name="start" />Start</button>
        <button type="button" class="end" aria-pressed="false" @click="$emit('leave', 'end')"><Icon name="end" />End</button>
        <button type="button" class="to-rules" aria-pressed="false" @click="$emit('leave', 'rules')"><Icon name="numbers" />Rules</button>
        <button type="button" class="play" aria-pressed="true" @click="focus"><Icon name="play" />Play</button>
      </span>
      <span class="rule" />
      <button type="button" class="only-icon" aria-label="Zoom out" title="Zoom out (-)" @click="scale(-1)"><Icon name="minus" /></button>
      <output class="zoom" aria-label="Zoom">{{ Math.round(zoom * 100) }}%</output>
      <button type="button" class="only-icon" aria-label="Zoom in" title="Zoom in (+)" @click="scale(1)"><Icon name="plus" /></button>
      <button type="button" title="Show everything (Ctrl+0)" @click="fit"><Icon name="fit" /><span>Fit</span></button>
      <button type="button" title="Show the main grid (Home)" @click="home"><Icon name="home" /><span>Home</span></button>
      <button type="button" title="Help (F1)" :disabled="!active" :aria-expanded="help" @click="help = !help"><Icon name="help" /><span>Help</span></button>
    </header>

    <main>
      <aside class="panel puzzle" aria-label="Puzzle">
        <section class="instructions">
          <h2><span class="eyebrow">Rules</span></h2>
          <div v-if="rules.length" class="formatted"><RulesText :blocks="rules" /></div>
          <p v-else class="note">This puzzle comes without written rules.</p>
        </section>
        <section ref="report" class="comparison">
          <button type="button" class="main" title="Check (Ctrl+Enter)" aria-keyshortcuts="Control+Enter" @mousedown.prevent @click="check"><Icon name="check" />Check</button>
          <div role="status" aria-live="polite">
            <div v-if="result" class="result" :class="result">
              <template v-if="result === 'match'">
                <strong><Icon name="check" /> Solved!</strong>
                <p>This matches the saved answer.</p>
                <button type="button" class="quiet" @mousedown.prevent @click="togglePicture">
                  {{ puzzleView ? "Show the whole puzzle" : "Show the picture alone" }}
                </button>
              </template>
              <template v-else-if="result === 'different'">
                <strong>This does not match the saved answer.</strong>
                <p>Compared: {{ compared }}. Notes are ignored.</p>
                <p class="note">It may be unfinished.<template v-if="designerView"> Or the end state may need correcting.</template></p>
                <button v-if="!helpers.mistakes" type="button" class="quiet" @mousedown.prevent @click="toggle('mistakes')">Show mistakes at once</button>
              </template>
              <template v-else>
                <strong>There is nothing to check.</strong>
                <template v-if="designerView">
                  <p v-if="game.proposal.missing.size">{{ game.proposal.missing.keys().next().value }}.</p>
                  <p v-else>There is no saved answer to compare.</p>
                  <button type="button" class="quiet" @click="$emit('leave', 'end', true)">See answer tools in End</button>
                </template>
              </template>
            </div>
            <p v-else class="note">Press Check to compare with the saved answer.</p>
          </div>
        </section>
        <p v-if="!saved" role="alert">This browser could not save your progress. Keep this tab open.</p>
        <p v-else-if="unlisted" role="alert">This browser could not keep the puzzle. Open the file again to continue.</p>
      </aside>

      <div
        ref="host" class="sheet" :class="{ picking: pipette, painting: pointer === 'Paint', tracing: pointer === 'Border' }" tabindex="-1" role="application" aria-label="Sheet" aria-describedby="playing-where"
        @pointerdown="press" @pointermove="move" @pointerup="release" @pointercancel="release" @lostpointercapture="release"
        @mousedown.prevent @contextmenu.prevent @wheel="wheel" @pointerleave="leave"
      >
        <textarea
          ref="input" class="caret-field" tabindex="-1" :aria-label="brush || dividing ? 'Choose ' + nameOf(active) : 'Write in the selection'" aria-describedby="playing-where" rows="1"
          autocomplete="off" autocapitalize="off" spellcheck="false" @input="typed" @compositionend="typed"
        />
      </div>

      <aside class="panel tools" aria-label="Answer tools">
        <section>
          <h2><span class="eyebrow">How to answer</span></h2>
          <template v-if="active">
            <p v-if="write" :class="{ inactive: active !== 'Write' }"><b>{{ nameOf("Write") }}</b> ·
              <template v-if="keypad.length === 1 && shortcuts.size">Select a cell, then press <kbd>{{ shortcuts.get(keypad[0]!) }}</kbd> or click {{ keypad[0] }}.</template>
              <template v-else>Select cells, then type {{ write.long ? "one or more characters" : "one character" }} or use the buttons.</template>{{ game.proposal.reading.answers?.Write?.ignoreCase ? " Upper and lower case both count." : "" }}
            </p>
            <p v-for="tool in brushes" :key="tool.name" :class="{ inactive: active !== tool.name }"><b>{{ nameOf(tool.name) }}</b> · Click or drag {{ tool.name === 'Shade' ? 'to colour' : 'to put symbols on' }} {{ places(tool.lands) }}.</p>
            <p v-for="tool in pens" :key="tool.name" :class="{ inactive: active !== tool.name }"><b>{{ nameOf(tool.name) }}</b> · {{ tool.name === 'Trace' ? 'Drag along sides from corner to corner.' : 'Drag from cell to cell.' }}</p>
            <p v-if="game.proposal.division" :class="{ inactive: !dividing }"><b>{{ nameOf("Divide") }}</b> · Drag along sides to draw borders. Start inside to paint. Two areas make a border where they meet.</p>
            <p v-if="dividing"><b>Right button</b> · Mark ✕ on a side or clear paint inside a cell.</p>
            <p v-else-if="pen"><b>Right button</b> · Click a side or drag to mark ✕ {{ active === 'Trace' ? 'on sides' : 'between cells' }}. Start on a ✕ to clear it.</p>
            <p v-else-if="brush"><b>Right button</b> · Mark ✕ for “not here”. Start on a ✕ to clear it.</p>
            <p v-else><b>Right button</b> · Erase or cross out a clue.</p>
            <p v-if="pen" class="note">Right-click a clue to cross it out. Close to a side, the side takes priority.</p>
            <p v-else-if="brush && game.sheet.marks('start').size" class="note">A right click also crosses out a clue, except where an answer can go.</p>
            <p v-if="several" class="note">Help follows the selected tool.</p>
            <button type="button" class="quiet" :aria-expanded="help" :title="'Picture help for ' + nameOf(active) + ' (F1)'" @mousedown.prevent @click="help = !help"><Icon name="help" />Show me</button>
          </template>
          <p v-else>No answer tools yet.<template v-if="designerView"> Draw the answer in End to try its tools here.</template></p>
        </section>
        <section v-if="active">
          <h2 v-if="several"><span class="eyebrow">Answer with</span></h2>
          <div class="tool-list" :class="{ several }">
            <button v-for="(tool, i) of game.tools" :key="tool" type="button" class="tool" :aria-label="nameOf(tool)" :aria-pressed="active === tool" @click="use(tool)">
              <span v-if="tool === 'Write'" aria-hidden="true">{{ keypad.filter((c) => c.trim()).slice(0, 2).join(" ") }}</span>
              <span v-else-if="tool === 'Divide'" aria-hidden="true"><Icon name="area" /></span>
              <span v-else-if="tool === active && !choice" aria-hidden="true">Empty</span>
              <AnswerSample v-else :choice="preview(tool)" />
              {{ nameOf(tool) }} <kbd v-if="several">{{ altName }}+{{ i + 1 }}</kbd>
            </button>
          </div>
          <p v-if="gridList" class="note">{{ nameOf(active) }} works on {{ gridList }}.</p>
          <template v-if="dividing">
            <div class="picks" @mousedown.prevent>
              <button type="button" :aria-pressed="mode === 'Border'" @click="narrow('Border')"><Icon name="border" />Border</button>
              <button type="button" :aria-pressed="mode === 'Paint'" @click="narrow('Paint')"><Icon name="fill" />Paint</button>
            </div>
            <p class="note">{{ mode ? mode + " only. Press again to use both." : "Both on. Choose one to use it alone." }}</p>
            <div v-if="mode === 'Border'" class="picks" @mousedown.prevent>
              <button type="button" aria-label="Empty" :aria-pressed="!choice" @click="pick(0)">Empty <kbd>0</kbd></button>
              <button type="button" aria-label="Draw" :aria-pressed="!!choice" @click="pick(1)">Draw <kbd>1</kbd></button>
            </div>
            <template v-else>
              <h2><span class="eyebrow">Area colour</span></h2>
              <div class="picks washes" @mousedown.prevent>
                <button type="button" aria-label="Empty" title="Clear paint or drawn borders (0)" :aria-pressed="!choice" @click="pick(0)">Empty <kbd>0</kbd></button>
                <button type="button" aria-label="Auto" title="Next colour for each new area (1)" :aria-pressed="choice === 1" @click="pick(1)">Auto <kbd>1</kbd></button>
                <button v-for="([name, ink], i) in WASHES" :key="name" type="button" :aria-label="name" :title="name" :aria-pressed="choice === i + 2" @click="pick(i + 2)">
                  <span class="wash" :style="{ background: ink }"></span><kbd>{{ i + 2 }}</kbd>
                </button>
              </div>
            </template>
            <p v-if="mode !== 'Paint'" class="note">Draw over a border to erase it. Hold Shift {{ game.proposal.division?.sidesOnly ? "for half sides" : "to cut through cells" }}.</p>
            <p v-if="mode !== 'Border'" class="note">Drag out of an area to grow it. Drag within it to erase.</p>
          </template>
          <template v-else-if="brush">
            <template v-if="brush.choices.length > 1">
              <h2><span class="eyebrow">{{ pen ? "Looks" : active === "Shade" ? "Colours" : "Symbols" }}</span></h2>
              <div class="picks" @mousedown.prevent>
                <button type="button" aria-label="Empty" title="Empty (0)" :aria-pressed="choice === 0" @click="pick(0)">Empty <kbd>0</kbd></button>
                <button v-for="(item, i) of brush.choices" :key="i" type="button" :title="choiceWords(item)" :aria-label="choiceWords(item)" :aria-pressed="choice === i + 1" @click="pick(i + 1)">
                  <AnswerSample :choice="item" /><kbd v-if="KEYS[i + 1]">{{ KEYS[i + 1] }}</kbd>
                </button>
              </div>
              <p v-if="!pen" class="note">Press a key or click a clue to pick its {{ active === "Shade" ? "colour" : "symbol" }}.</p>
            </template>
            <p v-else-if="!choice">Empty · Press 1 to draw again.</p>
            <template v-if="'lands' in brush">
              <p v-if="brush.name === 'Shade' && settings?.Shade?.anyLook">Any colour counts as filled.</p>
              <p v-if="brush.name === 'Place' && settings?.Place?.ignoreDirection">The direction of a symbol does not matter.</p>
              <label v-if="brush.lands.size > 1" class="multiple">Aim at
                <select :value="aim ?? 'auto'" @change="aimAt">
                  <option value="auto">Auto</option>
                  <option v-for="land of brush.lands" :key="land" :value="land">{{ placeNames[land] }}</option>
                </select>
              </label>
              <p v-if="!aim && brush.lands.has('spot') && brush.lands.size > 1">Hold Shift for spots.</p>
              <p v-if="brush.lands.has('piece') && brush.lands.has('cell') && !aim" class="note">Auto takes a piece where there are cuts. Aim at Cells for the whole cell.</p>
              <p class="note">Start on the same {{ active === "Shade" ? "colour" : "symbol" }} to erase it.</p>
            </template>
            <template v-else>
              <p v-if="brush.name === 'Trace' && brush.sidesOnly">Hold Shift for half sides. Stay on the grid lines.</p>
              <p v-else-if="brush.name === 'Trace' && brush.cuts">Hold Shift to cut through a cell or draw half a side.</p>
              <p v-if="brush.name === 'Trace' && settings?.Trace?.anyLook === false">The look of each border counts.</p>
              <p v-if="brush.name === 'Connect' && settings?.Connect?.anyLook">Any line look counts.</p>
              <p v-if="directionHelp(brush, choice)">{{ directionHelp(brush, choice) }}</p>
              <p v-if="apart">Each drag is a separate line. Draw the whole line again to erase it.</p>
              <p v-else-if="choice" class="note">{{ brush.choices.length === 1 ? "Drag along a line you drew to erase it." : "Start along a matching line to erase it." }}</p>
              <p class="note">Drag back without letting go to take back a turn.</p>
            </template>
          </template>
          <template v-else-if="write">
            <div role="group" aria-label="Write as" class="modes" @mousedown.prevent>
              <button v-for="item of MODES" :key="item" type="button" :aria-pressed="writing === item" @click="act(() => { game.setMode(item); focus(); })">{{ item }}</button>
            </div>
            <label v-if="selected <= 1 && writing === 'Answer'" class="multiple">
              Several cells
              <select :value="multiple" @change="setMultiple">
                <option v-for="item of WRITING" :key="item">{{ item }}</option>
              </select>
            </label>
            <p v-else class="note multiple">{{ selected > 1 ? writing + " in " + selected + " cells" : writing + " for one or several cells" }}</p>
            <p class="note"><kbd>Space</kbd> cycles modes. <kbd>Shift+Space</kbd> goes back.</p>
            <div v-if="writing === 'Colour'" class="picks colours" @mousedown.prevent>
              <button v-for="([name, ink], i) in COLOURS" :key="name" type="button" :aria-label="name" :title="name" :disabled="!selected" @click="type(String(i + 1))">
                <span class="wash" :style="{ background: ink }"></span><kbd>{{ i + 1 }}</kbd>
              </button>
            </div>
            <div v-else class="keypad" :class="{ phone }" @mousedown.prevent>
              <button v-for="key in keypad" :key="key" type="button" :class="{ zero: withZero && key === '0', used: used.has(key) }"
                :aria-keyshortcuts="shortcuts.get(key)" :disabled="!selected" @click="type(key, $event)">
                {{ key === " " ? "␣" : key }}<kbd v-if="shortcuts.has(key)" aria-hidden="true">{{ shortcuts.get(key) }}</kbd>
              </button>
            </div>
          </template>
          <div class="erase" @mousedown.prevent>
            <template v-if="active === 'Write'">
              <button v-if="write?.long && writing === 'Answer'" type="button" class="quiet" aria-label="Backspace" title="Remove the last character" :disabled="!selected" @click="clear(true)">⌫</button>
              <button type="button" class="quiet" title="Delete in the current mode" :disabled="!selected" @click="clear()">Delete</button>
            </template>
            <button type="button" class="quiet" :aria-pressed="hidden" @click="act(() => { game.hideNotes = !hidden; focus(); })">Hide notes</button>
          </div>
        </section>
        <section v-if="active">
          <h2><span class="eyebrow">Helpers</span></h2>
          <label v-for="guide of guides" :key="guide.name" @mousedown.prevent>
            <input type="checkbox" role="switch" :checked="helpers[guide.name]" @change="toggle(guide.name)" />{{ guide.label }}
          </label>
          <label v-if="ready" @mousedown.prevent><input v-model="auto" type="checkbox" role="switch" />Tell me when it is solved</label>
          <p v-if="ready && helpers.mistakes" class="note">Red outlines show what the saved answer doesn't have. Missing marks stay hidden.</p>
        </section>
      </aside>

      <section v-if="help" :key="active" class="panel help" aria-label="Help">
        <header><Icon :name="dividing ? 'area' : active === 'Trace' ? 'border' : active === 'Connect' ? 'line' : active === 'Write' ? 'text' : active === 'Shade' ? 'fill' : 'symbol'" /><h2>{{ nameOf(active) }}</h2><button type="button" class="quiet" @click="help = false; focus()"><Icon name="close" />Close</button></header>
        <nav v-if="several" class="compact" aria-label="Answer with">
          <button v-for="tool of game.tools" :key="tool" type="button" :aria-pressed="active === tool" @click="use(tool)">{{ nameOf(tool) }}</button>
        </nav>
        <ol>
          <li v-for="(row, i) of rows" :key="row.caption">
            <h3><span aria-hidden="true">{{ i + 1 }}</span>{{ row.caption }}</h3>
            <p class="hidden">{{ row.says }}</p>
            <div class="frames" :class="{ three: row.pictures.length === 3 }">
              <HelpFrame v-for="(picture, n) in row.pictures" :key="n" :picture="picture" :number="n + 1" :bounds="{ left: 0, top: 0, width: pen || dividing ? 3 : 2, height: pen || dividing ? 2 : 1 }" />
            </div>
          </li>
        </ol>
      </section>
    </main>

    <footer class="status">
      <div v-if="puzzleView" class="hints">
        <span class="hint"><kbd>Esc</kbd> show the whole puzzle</span>
        <span class="hint">You can still change your answer.</span>
      </div>
      <div v-else-if="dividing" class="hints">
        <span class="hint"><kbd>Drag</kbd> {{ mode || "border or paint" }}</span>
        <span v-if="mode !== 'Paint'" class="hint"><kbd>Shift</kbd> {{ game.proposal.division?.sidesOnly ? "half sides" : "cuts" }}</span>
        <span class="hint"><kbd>Right button</kbd> ✕ or clear paint</span>
      </div>
      <div v-else-if="brush" class="hints">
        <span v-if="pen" class="hint"><kbd>Drag</kbd> {{ active === "Trace" ? "along sides" : "through cells" }}</span>
        <span v-else class="hint"><kbd>Click</kbd> or drag to {{ active?.toLowerCase() }}</span>
        <span v-if="brush.name === 'Trace'" class="hint"><kbd>Shift</kbd> {{ brush.sidesOnly ? "half sides" : "cuts" }}</span>
        <span class="hint"><kbd>Right button</kbd> ✕</span>
        <span v-if="brush.choices.length > 1" class="hint"><kbd>0</kbd> empty</span>
        <span class="hint"><kbd>Esc</kbd> leave sheet</span>
      </div>
      <div v-else-if="write" class="hints">
        <span class="hint"><kbd>Click</kbd> or drag to select</span>
        <span class="hint"><kbd>Shift+drag</kbd> add or remove</span>
        <span class="hint"><kbd>Shift+{{ digits ? "digit" : "key" }}</kbd> corner</span>
        <span class="hint"><kbd>Shift+Space</kbd> centre from Answer</span>
        <span class="hint"><kbd>Arrows</kbd> move</span>
        <span class="hint"><kbd>Tab</kbd> next empty</span>
        <span class="hint"><kbd>Esc</kbd> leave sheet</span>
      </div>
      <strong class="drawing">Play</strong>
      <span id="playing-where" aria-live="polite">{{ puzzleView ? "Picture alone" : where }}</span>
    </footer>
  </div>
</template>

<style scoped>
.studio.player { --rail: 0px; --toolset: min(17.5rem, 22vw); --aside: min(16rem, 22vw); }
.player .puzzle { grid-area: toolset; display: flex; flex-direction: column; border: 0; border-right: 1px solid var(--line); }
.instructions { overflow-y: auto; min-height: 6rem; }
.puzzle .comparison { flex: none; border: 0; }
.comparison .main { min-height: 2.125rem; }
.comparison .quiet { min-height: 2rem; }
.help nav.compact { display: none; }
@media (max-width: 79rem) {
  .help nav.compact { display: flex; }
  .studio.player.with-help { --aside: min(26.25rem, 48vw); }
}
.title { font: inherit; }
.title strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drawings .play[aria-pressed], .drawings .play[aria-pressed]:hover { color: var(--ink); background: #9dc8ff; border-color: #9dc8ff; }
.drawing { color: #9dc8ff; }
.tools h2:not(:first-child) { margin-top: 0.5rem; }
.picking :deep(.cover) { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M2 22l2-6 10-10 4 4-10 10zM12 6l5-5a4 4 0 015 5l-5 5z' fill='white' stroke='%231a2030' stroke-width='2'/%3E%3C/svg%3E") 2 22, crosshair; }
.tool { justify-content: flex-start; font-weight: 600; white-space: normal; }
.tool, .player p, .help h2, .help nav button { overflow-wrap: anywhere; }
.tracing :deep(.cover) { cursor: crosshair; }
.painting :deep(.cover) { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M2 21Q4 19 4 16Q4 11 9 13L18 2Q23 0 22 5L12 16Q12 22 2 21Z' fill='white' stroke='%231a2030' stroke-width='2'/%3E%3Cpath d='M4 20L7 14L11 17Z' fill='%232f6fbf'/%3E%3C/svg%3E") 2 21, cell; }
.wash { width: 1.375rem; height: 1.375rem; border-radius: 0.25rem; }
.tool kbd { margin-left: auto; }
.picks { display: grid; grid-template-columns: repeat(auto-fit, minmax(4.4rem, 1fr)); gap: 0.375rem; }
.picks button, .tool { min-height: 2.625rem; padding: 0.375rem 0.5rem; border-color: var(--edge); }
.picks button { justify-content: space-between; }
.washes { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.washes button { padding: 0.25rem; gap: 0.125rem; justify-content: center; }
.washes button:nth-child(-n+2) { flex-direction: column; font-size: 0.75rem; }
@media (max-width: 70rem) {
  .washes { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .washes button { grid-column: span 2; }
  .washes button:nth-child(-n+2) { grid-column: span 3; flex-direction: row; gap: 0.5rem; }
}
.picks button[aria-pressed="true"], .tool[aria-pressed="true"] { border-color: var(--start); background: #3a3325; }
.picks button[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--start); }
.tool span { min-width: 2.75rem; padding: 0.125rem; border-radius: 0.1875rem; background: var(--cream); color: #22559a; }
.keypad { display: grid; grid-template-columns: repeat(auto-fit, minmax(2.6rem, 1fr)); gap: 0.3125rem; }
.keypad button { min-height: 2.625rem; padding: 0; border-color: var(--edge); background: #2c323b; font-size: 1.125rem; font-weight: 600; }
.keypad button:hover:not(:disabled) { background: var(--edge); }
.keypad.phone { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.keypad:has(kbd) { grid-template-columns: repeat(auto-fit, minmax(3.75rem, 1fr)); }
.keypad kbd { font-size: 0.6875rem; }
.keypad .zero { grid-column: 2; }
.keypad button.used { color: #9199a3; background: var(--deep); border-color: var(--line); }
.modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.25rem; }
.modes button { border-color: var(--edge); min-height: 1.875rem; }
.modes button[aria-pressed="true"] { border-color: var(--start); color: var(--start); background: #3a3325; }
.multiple { display: flex; align-items: center; min-height: 1.75rem; }
.multiple select { flex: 1; min-width: 0; padding: 0.1875rem; border: 1px solid var(--edge); border-radius: 0.25rem; background: var(--deep); color: var(--text); font: inherit; }
.picks.colours { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.tool-list { display: grid; gap: inherit; }
@media (max-height: 60rem) {
  .panel.tools > section { padding-block: 0.5rem; gap: 0.3125rem; }
  .tools .inactive { display: none; }
  .keypad button, .tool { min-height: 2rem; }
  .tool-list.several { grid-template-columns: repeat(auto-fit, minmax(min(6.125rem, 100%), 1fr)); }
  .several .tool {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.125rem 0.375rem;
    padding: 0.25rem;
    justify-items: start;
    text-align: left;
  }
  .several .tool > :first-child { grid-row: span 2; min-width: 1.75rem; }
  .several .tool kbd { margin-left: 0; }
}
.erase { display: flex; gap: 0.3125rem; }
.erase button { flex: 1 1 auto; min-height: 2rem; padding-inline: 0.25rem; }
.erase button[aria-pressed="true"] { border-color: var(--start); color: var(--start); }
.tools label { display: flex; gap: 0.5rem; align-items: center; cursor: pointer; }
.tools input { flex: none; appearance: none; margin: 0; padding: 2px; width: 1.75rem; border: 1px solid var(--quiet); border-radius: 1rem; background: var(--deep); cursor: pointer; }
.tools input::before { content: ""; display: block; width: 0.625rem; height: 0.625rem; border-radius: 50%; background: var(--quiet); }
.tools input:checked { background: var(--start); border-color: var(--start); }
.tools input:checked::before { margin-left: auto; background: var(--ink); }
.formatted, .result { padding: 0.625rem; line-height: 1.55; border: 1px solid var(--line); border-radius: 0.375rem; background: var(--deep); }
.panel > section { gap: 0.5rem; }
.result { display: grid; gap: 0.375rem; }
.result strong { display: flex; align-items: center; gap: 0.3125rem; }
.result.match { border-color: var(--end); }
.match strong { color: var(--end); font-size: 1rem; }
.different strong { color: var(--start); }
.note { padding: 0; color: var(--quiet); font-size: 0.75rem; }
</style>
