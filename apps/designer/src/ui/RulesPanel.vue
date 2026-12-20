<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from "vue";
import { readRules } from "../document/rulesText";
import Icon from "./Icon.vue";
import RulesText from "./RulesText.vue";
import { emphasise, listed, nextItem, type Change } from "./signs";

/**
 * The rules of the puzzle, formatted, or as they were typed while somebody writes them. `write` gives the text that is
 * there now, shortly after it was typed, and `done` tells that the writing has ended.
 */
const props = defineProps<{ rules: string }>();
const emit = defineEmits<{ write: [rules: string]; done: [] }>();

/** So many milliseconds after the last key the text is given. */
const WAIT = 300;

const section = ref<HTMLElement>();
const field = ref<HTMLTextAreaElement>();
const edit = ref<HTMLButtonElement>();
const writing = ref(false);
const blocks = computed(() => readRules(props.rules));
let timer: ReturnType<typeof setTimeout> | undefined;
/** What the field held when the text was given last. Opening and leaving it changes nothing, whatever line ends a file has. */
let given = "";

async function open(): Promise<void> {
  // Words that were selected to copy them do not open the text.
  if (writing.value || !(getSelection()?.isCollapsed ?? true)) return;
  writing.value = true;
  await nextTick();
  const text = field.value!;
  text.value = props.rules;
  given = text.value;
  text.focus();
  text.setSelectionRange(text.value.length, text.value.length);
}
function give(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!field.value || field.value.value === given) return;
  given = field.value.value;
  emit("write", given);
}
function typed(): void {
  clearTimeout(timer);
  timer = setTimeout(give, WAIT);
}
function leave(event: FocusEvent): void {
  // The button that opens the field goes away with the keyboard, before the field is there.
  if (!field.value || section.value?.contains(event.relatedTarget as Node | null)) return;
  give();
  // Another window has the keyboard, and the field gets it back with this one.
  if (document.activeElement === field.value) return;
  writing.value = false;
  emit("done");
}
onBeforeUnmount(() => clearTimeout(timer));

/** Puts it in as if it was typed, so that the field can undo it. */
function put({ from, to, text, select }: Change): void {
  const at = field.value!;
  at.focus();
  at.setSelectionRange(from, to);
  if (from !== to || text) {
    const done = text ? document.execCommand("insertText", false, text) : document.execCommand("delete");
    if (!done) at.setRangeText(text);
  }
  at.setSelectionRange(...select);
  typed();
}
const set = (kind: "bold" | "italic") => put(emphasise(field.value!.value, field.value!.selectionStart, field.value!.selectionEnd, kind));
const list = (ordered: boolean) => put(listed(field.value!.value, field.value!.selectionStart, field.value!.selectionEnd, ordered));

function onKeydown(event: KeyboardEvent): void {
  const { value, selectionStart, selectionEnd } = field.value!;
  if (event.isComposing) return;
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (key === "b" || key === "i")) {
    event.preventDefault();
    set(key === "b" ? "bold" : "italic");
  } else if (key === "enter" && !event.shiftKey && selectionStart === selectionEnd) {
    const next = nextItem(value, selectionStart);
    if (!next) return;
    event.preventDefault();
    put(next);
  } else if (key === "escape") {
    event.preventDefault();
    field.value!.blur();
    void nextTick(() => edit.value?.focus());
  }
}
</script>

<template>
  <section ref="section" class="rules" aria-labelledby="rules-title" @focusout="writing && leave($event)">
    <h3>
      <span id="rules-title" class="eyebrow">Rules</span>
      <!-- The buttons leave the keyboard to the field, with what is selected in it. -->
      <span v-if="writing" class="signs" role="group" aria-label="Formatting" @mousedown.prevent>
        <button type="button" class="only-icon" aria-label="Bold" title="Bold (Ctrl+B)" @click="set('bold')"><Icon name="bold" /></button>
        <button type="button" class="only-icon" aria-label="Italics" title="Italics (Ctrl+I)" @click="set('italic')"><Icon name="italics" /></button>
        <button type="button" class="only-icon" aria-label="List" title="List" @click="list(false)"><Icon name="bullets" /></button>
        <button type="button" class="only-icon" aria-label="Numbered list" title="Numbered list" @click="list(true)"><Icon name="numbers" /></button>
      </span>
      <button v-else-if="blocks.length" ref="edit" type="button" class="quiet" @click="open">Edit</button>
    </h3>
    <textarea v-if="writing" ref="field" aria-label="Rules" rows="6" placeholder="What has to be done, and what each sign means" @input="typed" @keydown="onKeydown" />
    <div v-else-if="blocks.length" class="formatted" title="Click to edit" @click="open"><RulesText :blocks="blocks" /></div>
    <button v-else ref="edit" type="button" class="write" @click="open">Write the rules…</button>
  </section>
</template>
