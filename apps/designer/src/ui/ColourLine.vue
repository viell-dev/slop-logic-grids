<script setup lang="ts">
import { computed, inject, ref, useId, watch } from "vue";
import type { Ink } from "../document/design";
import { isOwn, STANDARD } from "../document/inks";
import ColourPicker from "./ColourPicker.vue";
import { EVERYWHERE } from "./everywhere";
import Icon from "./Icon.vue";
import { PIPETTE } from "./pipette";
import { usesWords } from "./words";

/**
 * The same line for every colour setting of every tool: the standard colours, then the design's own. Auto or None comes
 * first where it applies. None is no colour at all. Own colour mixes one or takes its code, and the pipette takes one
 * from the sheet. While one is mixed every change is the line's colour, and it settles once the hand lets go. With Change
 * it everywhere the line's colour changes in the whole design, and the settings that have it follow.
 */
const props = defineProps<{ label: string; modelValue: Ink | undefined; own: readonly Ink[]; auto?: boolean; none?: boolean }>();
const emit = defineEmits<{ "update:modelValue": [ink: Ink | undefined]; settle: [] }>();

const line = useId();
const pipette = inject(PIPETTE, null);
const mixing = ref(false);
/** An own colour of this line that nothing in the design has been drawn with yet, so that it is not on the line. */
const unlisted = computed(() => {
  const ink = props.modelValue;
  return ink && isOwn(ink) && !props.own.includes(ink) ? ink : null;
});

const everywhere = inject(EVERYWHERE, null);
/** How much of the design has the line's colour, while the picker is open to change it. */
const uses = computed(() => {
  const ink = props.modelValue;
  const found = mixing.value && ink && ink !== "auto" ? everywhere?.uses(ink) : undefined;
  return found && found.marks + found.papers + (found.choices ?? 0) ? found : null;
});
/** Whether a change is one of the whole design, and the colour that the last of these gave it. */
const all = ref(false);
let given: Ink | undefined;
// The line has another colour than that, so it shows something else now, and the switch was not meant for it.
watch(() => props.modelValue, (ink) => { if (ink !== given) all.value = false; });
watch([mixing, () => uses.value === null], () => { all.value = false; });

function change(ink: Ink | undefined): void {
  const from = props.modelValue;
  if (!all.value || !uses.value || !from || !ink || ink === "auto") return emit("update:modelValue", ink);
  given = ink;
  everywhere!.change(from, ink);
}
/** A colour that is there to take is taken once, for the line or for the whole design. */
function take(ink: Ink | undefined): void {
  change(ink);
  all.value = false;
  emit("settle");
}
</script>

<template>
  <fieldset class="colours">
    <legend>{{ label }}</legend>
    <div class="line">
      <button
        v-if="auto"
        type="button"
        class="auto"
        title="Black or white, whichever shows on what lies beneath"
        :aria-pressed="modelValue === 'auto'"
        @click="take('auto')"
      ><span aria-hidden="true" />Auto</button>
      <button
        v-if="none"
        type="button"
        class="auto none"
        title="No colour"
        :aria-pressed="modelValue === undefined"
        @click="take(undefined)"
      ><span aria-hidden="true" />None</button>
      <button
        v-for="{ ink, name } in STANDARD"
        :key="ink"
        type="button"
        class="swatch"
        :style="{ background: ink }"
        :aria-label="name"
        :title="name"
        :aria-pressed="ink === modelValue"
        @click="take(ink)"
      />
    </div>
    <div v-if="own.length" class="line">
      <span class="own">This design</span>
      <button
        v-for="ink in own"
        :key="ink"
        type="button"
        class="swatch"
        :style="{ background: ink }"
        :aria-label="ink"
        :title="ink"
        :aria-pressed="ink === modelValue"
        @click="take(ink)"
      />
    </div>
    <div class="line">
      <button
        type="button"
        class="auto mix"
        title="Mix a colour, or type or paste its code"
        :aria-expanded="mixing"
        :aria-pressed="unlisted !== null"
        @click="mixing = !mixing"
      ><span aria-hidden="true" :style="unlisted ? { background: unlisted } : {}" />Own colour</button>
      <button
        v-if="pipette"
        type="button"
        class="auto"
        title="The next click takes a colour from the sheet. Esc puts the pipette away"
        :aria-pressed="pipette.line.value === line"
        @click="pipette.pick(line, take)"
      ><Icon name="pipette" />Pipette</button>
    </div>
    <!-- It keeps its place while nothing has the colour, so that the picker does not move under the hand. -->
    <label v-if="mixing && everywhere" class="check everywhere" title="All that has this colour in the design changes with it, also numbers, clues and paper">
      <input v-model="all" type="checkbox" :disabled="!uses" /><span>Change it everywhere<small>{{ uses ? usesWords(uses) : "Nothing has this colour yet" }}</small></span>
    </label>
    <ColourPicker v-if="mixing" :model-value="modelValue" :label="label" @update:model-value="change($event)" @settle="emit('settle')" />
  </fieldset>
</template>
