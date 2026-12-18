<script setup lang="ts">
import { computed, ref } from "vue";
import type { Ink, Paint } from "../document/design";
import { FACING, SQUARE, splitFrom } from "../document/splits";
import { sliceOutline } from "../geometry/shape";
import ColourLine from "./ColourLine.vue";

/**
 * A paint: one colour, lines or dots of one colour, or two colours split from corner to corner. Fill paints with it and
 * a text stands on it. Going from one kind to another keeps the colours, and the panel remembers the second colour and
 * the pattern for when they come back.
 */
const props = defineProps<{ paint: Paint; facing: number | undefined; own: readonly Ink[]; label: string; name: string }>();
const emit = defineEmits<{ paint: [paint: Paint]; turn: [back: boolean] }>();

type Kind = "solid" | "pattern" | "split";
type Pattern = "hatch" | "cross" | "dots";
const KINDS: readonly { kind: Kind; name: string; title: string }[] = [
  { kind: "solid", name: "Solid", title: "One colour" },
  { kind: "pattern", name: "Pattern", title: "Lines or dots of one colour on a tint of it" },
  { kind: "split", name: "Split", title: "Two colours, split from corner to corner. R turns the split" },
];
const PATTERNS: readonly { pattern: Pattern; name: string; title: string }[] = [
  { pattern: "hatch", name: "Hatch", title: "Slanted lines" },
  { pattern: "cross", name: "Cross", title: "Lines both ways" },
  { pattern: "dots", name: "Dots", title: "A grid of dots" },
];

const kind = computed<Kind>(() => (typeof props.paint === "string" ? "solid" : "split" in props.paint ? "split" : "pattern"));
const first = computed<Ink>(() => (typeof props.paint === "string" ? props.paint : "split" in props.paint ? props.paint.split[0] : props.paint.ink));
const kept = ref<{ second: Ink | null; pattern: Pattern }>({ second: null, pattern: "hatch" });
/** The second colour: the one chosen last, or one that differs from the first. */
const second = computed<Ink>(() => {
  if (typeof props.paint === "object" && "split" in props.paint) return props.paint.split[1];
  return kept.value.second ?? (first.value === "#ffffff" ? "#1a2030" : "#ffffff");
});

function choose(next: Kind) {
  if (next === "solid") emit("paint", first.value);
  else if (next === "pattern") emit("paint", { pattern: kept.value.pattern, ink: first.value });
  else emit("paint", { split: [first.value, second.value] });
}
function setFirst(ink: Ink) {
  if (kind.value === "solid") emit("paint", ink);
  else if (kind.value === "pattern") emit("paint", { pattern: kept.value.pattern, ink });
  else emit("paint", { split: [ink, second.value] });
}
function setSecond(ink: Ink) {
  kept.value.second = ink;
  emit("paint", { split: [first.value, ink] });
}
function setPattern(pattern: Pattern) {
  kept.value.pattern = pattern;
  emit("paint", { pattern, ink: first.value });
}

/** The half of a square that the first colour takes, for the picture on the turn button. */
const half = computed(() => {
  const from = splitFrom(SQUARE, props.facing ?? FACING);
  return sliceOutline(SQUARE, from, (from + 3) % 8).map(([x, y]) => `${x * 16},${y * 16}`).join(" ");
});
</script>

<template>
  <fieldset class="segments three">
    <legend>{{ label }}</legend>
    <label v-for="{ kind: each, name: words, title } in KINDS" :key="each" :title="title">
      <input type="radio" :name="`${name}-kind`" :value="each" :checked="each === kind" @change="choose(each)" /><span>{{ words }}</span>
    </label>
  </fieldset>
  <fieldset v-if="kind === 'pattern'" class="segments three">
    <legend>Pattern</legend>
    <label v-for="{ pattern, name: words, title } in PATTERNS" :key="pattern" :title="title">
      <input
        type="radio"
        :name="`${name}-pattern`"
        :value="pattern"
        :checked="typeof paint === 'object' && 'pattern' in paint && paint.pattern === pattern"
        @change="setPattern(pattern)"
      /><span>{{ words }}</span>
    </label>
  </fieldset>
  <ColourLine :model-value="first" :label="kind === 'split' ? 'First colour' : 'Colour'" :own="own" @update:model-value="setFirst($event!)" />
  <template v-if="kind === 'split'">
    <ColourLine :model-value="second" label="Second colour" :own="own" @update:model-value="setSecond($event!)" />
    <button type="button" class="turn" title="Turn the split (R, and Shift+R back)" @click="emit('turn', $event.shiftKey)">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <rect width="16" height="16" :fill="second" />
        <polygon :points="half" :fill="first" />
      </svg>
      Turn the split
    </button>
  </template>
</template>
