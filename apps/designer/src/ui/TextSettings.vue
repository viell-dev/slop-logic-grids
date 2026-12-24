<script setup lang="ts">
import { computed } from "vue";
import type { Ink, TextLook } from "../document/design";
import { isPainted, WHITE } from "../document/inks";
import { LIMITS, slider } from "../tools/limits";
import type { Lands } from "../tools/places";
import type { TextSettings } from "../tools/text";
import ColourLine from "./ColourLine.vue";
import PaintSettings from "./PaintSettings.vue";

/** `placed`: the settings are those of texts that are there, and say nothing about where the next one goes. */
const props = defineProps<{ look: TextSettings; own: readonly Ink[]; placed?: boolean }>();
defineEmits<{ change: [look: Partial<TextSettings>]; turn: [back: boolean] }>();

const LANDS: readonly { lands: Lands; name: string; title: string }[] = [
  { lands: "auto", name: "Auto", title: "A corner or a side when the pointer is near it, otherwise the cell" },
  { lands: "cell", name: "Cell", title: "Always the middle of the cell" },
  { lands: "side", name: "Side", title: "The nearest side" },
  { lands: "corner", name: "Corner", title: "The nearest corner" },
  { lands: "spot", name: "Spot", title: "A small spot inside the cell, toward a corner or a side" },
  { lands: "piece", name: "Piece", title: "A piece of a cell that borders cut" },
  { lands: "free", name: "Free", title: "Anywhere on the sheet, also beside the grid. Alt and a click do the same" },
];
const FACES: readonly { face: TextLook["face"]; name: string }[] = [
  { face: "sans", name: "Sans" },
  { face: "book", name: "Book" },
  { face: "mono", name: "Mono" },
];
const BACKINGS: readonly { backing: TextLook["backing"]; name: string; title: string }[] = [
  { backing: undefined, name: "None", title: "Only the text" },
  { backing: "halo", name: "Halo", title: "An edge around the letters: paper, or dark around light ink" },
  { backing: "disc", name: "Disc", title: "A filled circle behind the text" },
  { backing: "ring", name: "Ring", title: "A circle around the text" },
  { backing: "box", name: "Box", title: "A box behind the text" },
  { backing: "place", name: "Place", title: "The whole place is filled behind the text" },
];
/** On a side and a corner a text always shrinks. */
const canRunOn = computed(() => props.placed || (props.look.lands !== "side" && props.look.lands !== "corner"));
</script>

<template>
  <label v-if="!placed" class="check">
    <input type="checkbox" :checked="look.single" @change="$emit('change', { single: ($event.target as HTMLInputElement).checked, runsOn: undefined })" />
    <span>One character per place</span>
  </label>
  <label v-if="!placed" class="check" title="Each character moves the caret on. A drag out of a place sets the way">
    <input type="checkbox" :checked="look.continues" @change="$emit('change', { continues: ($event.target as HTMLInputElement).checked })" />
    <span>Continue in the next place</span>
  </label>
  <fieldset v-if="!placed" class="segments three">
    <legend>Lands on</legend>
    <label v-for="{ lands, name, title } in LANDS" :key="lands" :title="title">
      <input type="radio" name="lands" :value="lands" :checked="lands === look.lands" @change="$emit('change', { lands })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <label class="slider">
    <span>Size</span><output>{{ look.size.toFixed(2) }} cell</output>
    <input
      type="range"
      aria-label="Size"
      :aria-valuetext="`${look.size.toFixed(2)} cell`"
      v-bind="slider(LIMITS.text.size)"
      :value="look.size"
      @input="$emit('change', { size: Number(($event.target as HTMLInputElement).value) })"
    />
  </label>
  <fieldset v-if="canRunOn" class="segments">
    <legend>Long texts</legend>
    <label title="A text wraps and gets smaller until it fits into its cell"><input type="radio" name="long" :checked="!look.runsOn" @change="$emit('change', { runsOn: undefined })" /><span>Shrink</span></label>
    <label title="A text keeps its size and one line. It begins at the edge of its cell and goes on over the next ones, the way it is turned">
      <input type="radio" name="long" :checked="look.runsOn" @change="$emit('change', { runsOn: true, ...(!placed && { single: false }) })" /><span>Run on</span>
    </label>
  </fieldset>
  <fieldset class="segments three">
    <legend>Face</legend>
    <label v-for="{ face, name } in FACES" :key="face">
      <input type="radio" name="face" :value="face" :checked="face === look.face" @change="$emit('change', { face })" /><span :class="`face-${face}`">{{ name }}</span>
    </label>
  </fieldset>
  <fieldset class="segments">
    <legend>Weight</legend>
    <label><input type="radio" name="weight" :checked="look.weight === 400" @change="$emit('change', { weight: 400 })" /><span>Regular</span></label>
    <label><input type="radio" name="weight" :checked="look.weight === 700" @change="$emit('change', { weight: 700 })" /><span><b>Bold</b></span></label>
  </fieldset>
  <ColourLine :model-value="look.ink" label="Ink" auto :own="own" @update:model-value="$emit('change', { ink: $event })" />
  <fieldset class="segments three">
    <legend>Backing</legend>
    <label v-for="{ backing, name, title } in BACKINGS" :key="name" :title="title">
      <input type="radio" name="backing" :checked="backing === look.backing" @change="$emit('change', { backing })" /><span>{{ name }}</span>
    </label>
  </fieldset>
  <PaintSettings
    v-if="isPainted(look.backing)"
    :paint="look.backingPaint ?? WHITE"
    :facing="look.facing"
    :own="own"
    label="Backing paint"
    name="backing"
    @paint="$emit('change', { backingPaint: $event })"
    @turn="$emit('turn', $event)"
  />
  <label class="slider">
    <span>Turn</span><output>{{ look.turn }}°</output>
    <input
      type="range"
      aria-label="Turn"
      :aria-valuetext="`${look.turn}°`"
      v-bind="slider(LIMITS.text.turn)"
      :value="look.turn"
      @input="$emit('change', { turn: Number(($event.target as HTMLInputElement).value) })"
    />
  </label>
</template>
