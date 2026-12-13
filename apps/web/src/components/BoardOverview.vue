<script setup lang="ts">
import { computed, ref, shallowRef, useId } from "vue";
import type { Point, Rect } from "./boardZoom";

const props = defineProps<{ drawing?: string; grid: Rect }>();
const emit = defineEmits<{ jump: [position: Point] }>();
const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
const visible = shallowRef<Rect | null>(null);
const ratio = computed(() => props.grid.width / props.grid.height);

// The buttons give keyboard users convenient destinations. A tap can land anywhere in the picture.
// Keep very narrow boards useful by offering just one target across their shorter side.
const columns = computed(() => ratio.value < 0.45 ? [""] : ["left", "center", "right"]);
const rows = computed(() => ratio.value > 2.2 ? [""] : ["top", "middle", "bottom"]);
const parts = computed(() => rows.value.flatMap((row, y) => columns.value.map((column, x) => ({
  name: [row, column].filter(Boolean).join(" "),
  x: columns.value.length === 1 ? 0.5 : x / 2,
  y: rows.value.length === 1 ? 0.5 : y / 2,
}))));

function show(rect: Rect): void {
  visible.value = rect;
  dialog.value?.showModal();
}

function jump(event: MouseEvent, part: Point): void {
  const box = (event.currentTarget as HTMLElement).parentElement!.getBoundingClientRect();
  const x = event.detail === 0 ? part.x : (event.clientX - box.left) / box.width;
  const y = event.detail === 0 ? part.y : (event.clientY - box.top) / box.height;
  dialog.value?.close();
  emit("jump", { x: props.grid.x + x * props.grid.width, y: props.grid.y + y * props.grid.height });
}

defineExpose({ show });
</script>

<template>
  <dialog ref="dialog" class="confirm overview" :aria-labelledby="id" @close="visible = null" @keydown.stop>
    <h2 :id="id" class="confirm__title">Board overview</h2>
    <p>Choose an area to see it up close. The outline shows your current view.</p>
    <div
      v-if="visible"
      class="overview__map"
      :style="{
        aspectRatio: ratio,
        width: `min(100%, ${ratio * 52}dvh)`,
        gridTemplateColumns: `repeat(${columns.length}, 1fr)`,
      }"
    >
      <!-- Reuse only the artwork. No copied state, interactive cells or extra tab stops. -->
      <svg :viewBox="`${grid.x} ${grid.y} ${grid.width} ${grid.height}`" aria-hidden="true">
        <use v-if="drawing" :href="`#${drawing}`" />
        <slot v-else />
        <rect class="overview__window" v-bind="visible" vector-effect="non-scaling-stroke" />
      </svg>
      <button
        v-for="part in parts" :key="part.name" type="button" class="overview__part"
        :aria-label="`Go to ${part.name}`" @click="jump($event, part)"
      />
    </div>
    <div class="confirm__actions">
      <button type="button" class="button button--quiet" autofocus @click="dialog?.close()">Cancel</button>
    </div>
  </dialog>
</template>

<style scoped>
.overview { inline-size: min(460px, 94vw); }
.overview__map {
  display: grid;
  position: relative;
  margin: 16px auto;
  background: var(--paper-raised);
  outline: 1px solid var(--hairline);
}
.overview__map svg {
  position: absolute;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;
  overflow: hidden;
}
.overview__window { stroke: var(--blue); stroke-width: 4; fill: var(--blue); fill-opacity: 0.12; }
.overview__part {
  position: relative;
  padding: 0;
  background: transparent;
  border: 0;
  cursor: zoom-in;
}
.overview__part:hover { background: color-mix(in srgb, var(--blue) 10%, transparent); }
.overview__part:focus-visible { outline: 3px dashed var(--blue); outline-offset: -3px; }
@media (forced-colors: active) {
  .overview__window { stroke: Highlight; }
  .overview__part:focus-visible { outline-color: Highlight; }
}
</style>
