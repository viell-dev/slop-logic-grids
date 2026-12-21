<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { Drawing } from "../document/document";
import { readRules } from "../document/rulesText";
import { answerRows } from "../help/answerRows";
import type { Game } from "../play/game";
import type { Size, View } from "../sheet/view";
import HelpFrame from "./HelpFrame.vue";
import Icon from "./Icon.vue";
import { usePlaySheet } from "./playSheet";
import RulesText from "./RulesText.vue";

const props = defineProps<{ game: Game; start: { view: View; size: Size } }>();
defineEmits<{ leave: [drawing: Drawing, setup?: boolean] }>();
const { game } = props;
const { write, ready } = game.proposal;
const choices = write?.choices ?? [];
const digits = choices.every((key) => /^[0-9]$/.test(key));
// Only the complete sets use a telephone layout. The author sees the choices in their original order.
const sequence = choices.join("");
const withZero = sequence === "0123456789";
const keypad = withZero ? [...choices.slice(1), "0"] : choices;
const phone = withZero || sequence === "123456789";
const rules = readRules(game.sheet.rules);
const help = ref(false);
const report = ref<HTMLElement>();
const rows = computed(() => write ? answerRows(write) : []);
const {
  host, input, where, zoom, canUndo, canRedo, selected, result, press, move, release, wheel, keydown, typed,
  focus, act, type, clear, history, scale, fit, home,
} = usePlaySheet(game, props.start, help);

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
  <div class="studio player" :class="{ 'with-help': help }" @keydown="keydown">
    <header class="top" @mousedown.prevent>
      <span class="brand"><img src="/favicon.svg" alt="" width="20" height="20" />Logic Grids</span>
      <button type="button" class="only-icon" aria-label="Undo" title="Undo (Ctrl+Z)" :disabled="!canUndo" @click="history('undo')"><Icon name="undo" /></button>
      <button type="button" class="only-icon" aria-label="Redo" title="Redo (Ctrl+Y)" :disabled="!canRedo" @click="history('redo')"><Icon name="redo" /></button>
      <button type="button" :disabled="!canUndo" @click="history('restart')"><Icon name="restart" />Start again</button>
      <span class="title"><strong>{{ game.sheet.title || "Untitled puzzle" }}</strong></span>
      <span class="drawings" role="group" aria-label="Drawing">
        <button type="button" class="start" aria-pressed="false" @click="$emit('leave', 'start')"><Icon name="start" />Start</button>
        <button type="button" class="end" aria-pressed="false" @click="$emit('leave', 'end')"><Icon name="end" />End</button>
        <button type="button" class="play" aria-pressed="true" @click="focus"><Icon name="play" />Play</button>
      </span>
      <span class="rule" />
      <button type="button" class="only-icon" aria-label="Zoom out" title="Zoom out (-)" @click="scale(-1)"><Icon name="minus" /></button>
      <output class="zoom" aria-label="Zoom">{{ Math.round(zoom * 100) }}%</output>
      <button type="button" class="only-icon" aria-label="Zoom in" title="Zoom in (+)" @click="scale(1)"><Icon name="plus" /></button>
      <button type="button" title="Show everything (Ctrl+0)" @click="fit"><Icon name="fit" /><span>Fit</span></button>
      <button type="button" title="Show the main grid (Home)" @click="home"><Icon name="home" /><span>Home</span></button>
      <button type="button" title="Help (F1)" :disabled="!write" :aria-expanded="help" @click="help = !help"><Icon name="help" /><span>Help</span></button>
    </header>

    <aside class="panel puzzle" aria-label="Puzzle">
      <section class="instructions">
        <h2><span class="eyebrow">Rules</span></h2>
        <div v-if="rules.length" class="formatted"><RulesText :blocks="rules" /></div>
        <p v-else class="note">No rules written yet.</p>
      </section>
      <section ref="report" class="comparison">
        <button type="button" class="main" title="Check (Ctrl+Enter)" aria-keyshortcuts="Control+Enter" @mousedown.prevent @click="check"><Icon name="check" />Check</button>
        <div role="status" aria-live="polite">
          <div v-if="result" class="result" :class="result">
            <template v-if="result === 'match'">
              <strong><Icon name="check" /> Solved!</strong>
              <p>This matches the saved answer.</p>
            </template>
            <template v-else-if="result === 'different'">
              <strong>This does not match the saved answer.</strong>
              <p>Compared: {{ digits ? "digits" : "text" }}.</p>
              <p class="note">It may be unfinished. Or the end state may need correcting.</p>
            </template>
            <template v-else>
              <strong>There is nothing to check.</strong>
              <p>{{ game.proposal.missing.size ? "Some marks in End cannot be entered." : "There is no saved answer to compare." }}</p>
              <button type="button" class="quiet" @click="$emit('leave', 'end', true)">See answer tools in End</button>
            </template>
          </div>
          <p v-else class="note">Press Check to compare with the saved answer.</p>
        </div>
      </section>
    </aside>

    <main
      ref="host" class="sheet" tabindex="-1" role="application" aria-label="Sheet" aria-describedby="playing-where"
      @pointerdown="press" @pointermove="move" @pointerup="release" @pointercancel="release" @lostpointercapture="release"
      @mousedown.prevent @contextmenu.prevent @wheel="wheel"
    >
      <textarea
        ref="input" class="caret-field" tabindex="-1" aria-label="Write in the selection" aria-describedby="playing-where" rows="1"
        autocomplete="off" autocapitalize="off" spellcheck="false" @input="typed" @compositionend="typed"
      />
    </main>

    <aside class="panel tools" aria-label="Answer tools">
      <section>
        <h2><span class="eyebrow">How to answer</span></h2>
        <template v-if="write">
          <p><b>Write</b> · Select cells, then type {{ write.long ? "one or more characters" : "one character" }} or use the buttons.</p>
          <p><b>Right button</b> · Erase what you wrote.</p>
          <button type="button" class="quiet" :aria-expanded="help" title="Picture help for Write (F1)" @mousedown.prevent @click="help = !help"><Icon name="help" />Show me</button>
        </template>
        <p v-else>No answer tools yet. Write in a cell in End to try it here.</p>
      </section>
      <section v-if="write">
        <h2><span class="eyebrow">Answer with</span></h2>
        <button type="button" class="tool" aria-pressed="true" @click="focus">
          <span aria-hidden="true">{{ keypad.filter((c) => c.trim()).slice(0, 2).join(" ") }}</span> Write
        </button>
        <h2><span class="eyebrow">{{ digits ? "Digits" : "Characters" }}</span></h2>
        <div class="keypad" :class="{ phone }" @mousedown.prevent>
          <button v-for="key in keypad" :key="key" type="button" :class="{ zero: withZero && key === '0' }" :disabled="!selected" @click="type(key)">{{ key === " " ? "␣" : key }}</button>
        </div>
        <div class="erase" @mousedown.prevent>
          <button v-if="write.long" type="button" class="quiet" aria-label="Backspace" title="Remove the last character" :disabled="!selected" @click="clear(true)">⌫</button>
          <button type="button" class="quiet" title="Delete answers in selected cells" :disabled="!selected" @click="clear()">Delete</button>
        </div>
      </section>
      <section v-if="ready">
        <h2><span class="eyebrow">Helpers</span></h2>
        <label @mousedown.prevent><input v-model="auto" type="checkbox" role="switch" />Tell me when it is solved</label>
      </section>
    </aside>

    <section v-if="help" class="panel help" aria-label="Help">
      <header><Icon name="text" /><h2>Write</h2><button type="button" class="quiet" @click="help = false; focus()"><Icon name="close" />Close</button></header>
      <ol>
        <li v-for="(row, i) of rows" :key="row.caption">
          <h3><span aria-hidden="true">{{ i + 1 }}</span>{{ row.caption }}</h3>
          <p class="hidden">{{ row.says }}</p>
          <div class="frames" :class="{ three: row.pictures.length === 3 }">
            <HelpFrame v-for="(picture, n) in row.pictures" :key="n" :picture="picture" :number="n + 1" :bounds="{ left: 0, top: 0, width: 2, height: 1 }" />
          </div>
        </li>
      </ol>
    </section>

    <footer class="status">
      <div v-if="write" class="hints">
        <span class="hint"><kbd>Click</kbd> or drag to select</span>
        <span class="hint"><kbd>Shift</kbd> add cells</span>
        <span class="hint"><kbd>Arrows</kbd> move</span>
        <span class="hint"><kbd>Tab</kbd> next empty</span>
        <span class="hint"><kbd>Right button</kbd> erase</span>
        <span class="hint"><kbd>Esc</kbd> leave sheet</span>
      </div>
      <strong class="drawing">Play</strong>
      <span id="playing-where" aria-live="polite">{{ where }}</span>
    </footer>
  </div>
</template>

<style scoped>
.studio.player { --rail: 0px; --toolset: min(17.5rem, 22vw); --aside: min(16rem, 22vw); }
.player > .puzzle { grid-area: toolset; display: flex; flex-direction: column; border: 0; border-right: 1px solid var(--line); }
.instructions { overflow-y: auto; min-height: 6rem; }
.puzzle .comparison { flex: none; border: 0; }
.comparison .main { min-height: 2.125rem; }
@media (max-width: 79rem) {
  .studio.player.with-help { --aside: min(26.25rem, 48vw); }
}
.title strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drawings .play[aria-pressed], .drawings .play[aria-pressed]:hover { color: var(--ink); background: #9dc8ff; border-color: #9dc8ff; }
.drawing { color: #9dc8ff; margin-left: auto; }
.tools h2:not(:first-child) { margin-top: 0.5rem; }
.tool { border-color: var(--start); background: #3a3325; justify-content: flex-start; font-weight: 600; }
.tool span { min-width: 2.75rem; padding: 0.125rem; border-radius: 0.1875rem; background: var(--cream); color: #22559a; }
.keypad { display: grid; grid-template-columns: repeat(auto-fit, minmax(2.6rem, 1fr)); gap: 0.3125rem; }
.keypad button { min-height: 2.625rem; padding: 0; border-color: var(--edge); background: #2c323b; font-size: 1.125rem; font-weight: 600; }
.keypad button:hover:not(:disabled) { background: var(--edge); }
.keypad.phone { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.keypad .zero { grid-column: 2; }
.erase { display: flex; gap: 0.3125rem; }
.erase button { flex: 1; min-height: 2rem; }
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
