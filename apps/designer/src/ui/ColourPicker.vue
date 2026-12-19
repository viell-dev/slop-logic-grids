<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { Ink } from "../document/design";
import { readCode } from "../document/inks";
import { codeOf, hsvaOf, type Hsva } from "./colours";

/**
 * An own colour: a field of saturation across and brightness up for the hue, the hue and the opacity, and the code to
 * type or paste. Every change is the line's colour at once. It settles once the hand lets go, or leaves the code.
 */
const props = defineProps<{ modelValue: Ink | undefined; label: string }>();
const emit = defineEmits<{ "update:modelValue": [ink: Ink]; settle: [] }>();

/** Where the picker starts: the line's colour, or a teal when the line has Auto or None. */
const begin = (ink: Ink | undefined): Hsva => (ink && ink !== "auto" ? hsvaOf(ink) : { h: 175, s: 0.7, v: 0.6, a: 1 });
const hsva = ref<Hsva>(begin(props.modelValue));
const code = ref<string>(codeOf(hsva.value));
// A colour chosen elsewhere on the line, or taken by the pipette, shows here too. A grey keeps the hue it had.
watch(() => props.modelValue, (ink) => {
  if (!ink || ink === "auto" || ink === readCode(code.value)) return;
  hsva.value = hsvaOf(ink, hsva.value.h);
  code.value = ink;
});

const clamp = (n: number) => Math.min(1, Math.max(0, n));
function set(change: Partial<Hsva>) {
  hsva.value = { ...hsva.value, ...change };
  code.value = codeOf(hsva.value);
  emit("update:modelValue", code.value as Ink);
}
const valid = computed(() => readCode(code.value) !== null);
function typeCode(text: string) {
  code.value = text;
  const ink = readCode(text);
  if (!ink) return;
  hsva.value = hsvaOf(ink, hsva.value.h);
  emit("update:modelValue", ink);
}

const field = ref<HTMLElement | null>(null);
function pointAt(event: PointerEvent) {
  const box = field.value!.getBoundingClientRect();
  set({ s: clamp((event.clientX - box.left) / box.width), v: clamp(1 - (event.clientY - box.top) / box.height) });
}
function press(event: PointerEvent) {
  if (event.button !== 0) return;
  field.value!.setPointerCapture(event.pointerId);
  pointAt(event);
}
const drag = (event: PointerEvent) => field.value!.hasPointerCapture(event.pointerId) && pointAt(event);
/** The arrows move across the field, by more with Shift. The window's shortcuts do not hear them. */
function key(event: KeyboardEvent) {
  const step = event.shiftKey ? 0.1 : 0.02;
  const way = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] } as Record<string, [number, number]>)[event.key];
  if (!way) return;
  event.preventDefault();
  event.stopPropagation();
  set({ s: clamp(hsva.value.s + way[0]), v: clamp(hsva.value.v + way[1]) });
}
const percent = (n: number) => `${Math.round(n * 100)}%`;
const value = (event: Event) => Number((event.target as HTMLInputElement).value);
</script>

<template>
  <div class="picker">
    <div
      ref="field"
      class="field"
      role="slider"
      tabindex="0"
      :aria-label="`${label}: saturation and brightness`"
      :aria-valuetext="`saturation ${percent(hsva.s)}, brightness ${percent(hsva.v)}`"
      :aria-valuenow="Math.round(hsva.s * 100)"
      :style="{ backgroundColor: `hsl(${hsva.h} 100% 50%)` }"
      @pointerdown="press"
      @pointermove="drag"
      @lostpointercapture="emit('settle')"
      @keydown="key"
      @keyup="emit('settle')"
    >
      <span :style="{ left: percent(hsva.s), top: percent(1 - hsva.v), background: codeOf({ ...hsva, a: 1 }) }" />
    </div>
    <label class="slider">
      <span>Hue</span><output>{{ Math.round(hsva.h) }}°</output>
      <input type="range" class="hue" aria-label="Hue" min="0" max="359" step="1" :value="Math.round(hsva.h)" @input="set({ h: value($event) })" @change="emit('settle')" />
    </label>
    <label class="slider">
      <span>Opacity</span><output>{{ percent(hsva.a) }}</output>
      <input type="range" aria-label="Opacity" min="0" max="100" step="1" :value="Math.round(hsva.a * 100)" @input="set({ a: value($event) / 100 })" @change="emit('settle')" />
    </label>
    <label class="code">
      <span>Code</span>
      <input type="text" spellcheck="false" autocomplete="off" :value="code" :aria-invalid="!valid" @input="typeCode(($event.target as HTMLInputElement).value)" @change="emit('settle')" />
    </label>
  </div>
</template>
