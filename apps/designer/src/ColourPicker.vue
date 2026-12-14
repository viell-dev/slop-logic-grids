<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from "vue";
import { hexToHsv, hsvToHex, parseHex } from "./colour";

const props = defineProps<{ color: string; active: boolean }>();
const emit = defineEmits<{ change: [color: string]; finish: [] }>();

const titleId = useId();
const dialog = useTemplateRef<HTMLDialogElement>("dialog");
const plane = useTemplateRef<HTMLDivElement>("plane");

// The draft lives here until Apply, so Cancel and Esc leave the design untouched.
const hue = ref(0);
const saturation = ref(0);
const value = ref(0);
const hexText = ref("");

const hex = computed(() => hsvToHex({ h: hue.value, s: saturation.value, v: value.value }));
const hexValid = computed(() => parseHex(hexText.value) !== null);
const original = computed(() => parseHex(props.color) ?? "#000000");

function open(): void {
  const start = hexToHsv(original.value);
  hue.value = start.h;
  saturation.value = start.s;
  value.value = start.v;
  hexText.value = original.value;
  dialog.value?.showModal();
}

/** Moves the draft within the saturation/value square; the typed hex follows. */
function setPlane(s: number, v: number): void {
  saturation.value = Math.min(1, Math.max(0, s));
  value.value = Math.min(1, Math.max(0, v));
  hexText.value = hex.value;
}

function setHue(event: Event): void {
  hue.value = Number((event.target as HTMLInputElement).value);
  hexText.value = hex.value;
}

function onHexInput(): void {
  const parsed = parseHex(hexText.value);
  if (!parsed) return;
  const next = hexToHsv(parsed);
  // Greys and black have no hue (and black no saturation): keep the ones in use.
  if (next.s > 0) hue.value = next.h;
  if (next.v > 0) saturation.value = next.s;
  value.value = next.v;
}

function pointAt(event: PointerEvent): void {
  const box = plane.value!.getBoundingClientRect();
  setPlane((event.clientX - box.left) / box.width, 1 - (event.clientY - box.top) / box.height);
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return;
  plane.value!.setPointerCapture(event.pointerId);
  plane.value!.focus();
  pointAt(event);
}

function onPointerMove(event: PointerEvent): void {
  if (plane.value!.hasPointerCapture(event.pointerId)) pointAt(event);
}

const planeSteps: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

function onPlaneKey(event: KeyboardEvent): void {
  const step = planeSteps[event.key];
  if (!step) return;
  event.preventDefault();
  const amount = event.shiftKey ? 0.1 : 0.01;
  setPlane(saturation.value + step[0] * amount, value.value + step[1] * amount);
}

function apply(): void {
  if (!hexValid.value) return;
  emit("change", hex.value);
  emit("finish");
  dialog.value?.close();
}

const percent = (fraction: number): number => Math.round(fraction * 100);
</script>

<template>
  <button
    class="swatch custom"
    :class="{ on: active }"
    type="button"
    aria-label="Custom colour"
    aria-haspopup="dialog"
    :title="active ? `Custom colour ${original}` : 'Custom colour'"
    @click="open"
  >
    <span v-if="active" class="current" :style="{ background: original }" />
  </button>

  <dialog ref="dialog" class="dialog colour-dialog" :aria-labelledby="titleId">
    <form @submit.prevent="apply">
      <h2 :id="titleId" class="dialog-title">Custom colour</h2>
      <div
        ref="plane"
        class="plane"
        role="slider"
        tabindex="0"
        aria-label="Saturation and brightness"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="percent(saturation)"
        :aria-valuetext="`Saturation ${percent(saturation)}%, brightness ${percent(value)}%`"
        :style="{ backgroundColor: `hsl(${hue} 100% 50%)` }"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @keydown="onPlaneKey"
      >
        <span class="thumb" :style="{ left: `${saturation * 100}%`, top: `${(1 - value) * 100}%`, background: hex }" />
      </div>
      <input class="hue" type="range" min="0" max="360" step="1" :value="Math.round(hue)" aria-label="Hue" @input="setHue" />
      <div class="entry">
        <input
          v-model="hexText"
          class="hex"
          type="text"
          maxlength="7"
          spellcheck="false"
          autocomplete="off"
          aria-label="Hex colour"
          :aria-invalid="!hexValid"
          @input="onHexInput"
        />
        <div class="preview" role="img" :aria-label="`New ${hex}, current ${original}`">
          <span :style="{ background: hex }" title="New" />
          <span :style="{ background: original }" title="Current" />
        </div>
      </div>
      <div class="dialog-actions">
        <button class="btn" type="button" @click="dialog?.close()">Cancel</button>
        <button class="btn primary" type="submit" :disabled="!hexValid">Apply</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.current {
  position: absolute;
  inset: 22%;
  border: 1px solid rgb(255 255 255 / 0.7);
  border-radius: 2px;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.35);
}

.colour-dialog {
  width: min(280px, calc(100vw - 24px));
  max-height: calc(100vh - 24px);
  overflow: auto;
}

.plane {
  position: relative;
  aspect-ratio: 1.4;
  max-height: calc(100vh - 230px);
  min-height: 80px;
  border: 1px solid var(--divider);
  border-radius: var(--radius);
  background-image: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent);
  cursor: crosshair;
  touch-action: none;
  user-select: none;
}

.thumb {
  position: absolute;
  width: 14px;
  height: 14px;
  margin: -7px 0 0 -7px;
  border: 2px solid #fff;
  border-radius: 50%;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.5);
  pointer-events: none;
}

.hue {
  height: 14px;
  margin: 0;
  border: 1px solid var(--divider);
  border-radius: var(--radius);
  background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
  appearance: none;
}

.hue::-webkit-slider-thumb {
  box-sizing: border-box;
  width: 8px;
  height: 12px;
  border: 2px solid #fff;
  border-radius: 2px;
  background: transparent;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.5);
  appearance: none;
}

.hue::-moz-range-thumb {
  box-sizing: border-box;
  width: 8px;
  height: 12px;
  border: 2px solid #fff;
  border-radius: 2px;
  background: transparent;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.5);
}

.entry {
  display: flex;
  gap: 8px;
}

.hex {
  flex: 1;
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--divider);
  border-radius: var(--radius);
  background: var(--chrome);
  font-variant-numeric: tabular-nums;
}

.hex[aria-invalid="true"] {
  border-color: var(--danger);
}

.preview {
  display: flex;
  width: 72px;
  overflow: hidden;
  border: 1px solid var(--divider);
  border-radius: var(--radius);
}

.preview span {
  flex: 1;
}

.btn:disabled {
  opacity: 0.5;
}
</style>
