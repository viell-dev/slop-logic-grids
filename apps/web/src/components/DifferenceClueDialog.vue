<script setup lang="ts">
import type { EdgeState } from "../model/geometry";
import NumberClueDialog, { type NumberReading } from "./NumberClueDialog.vue";

const props = defineProps<{
  /** The side's name, such as `A1–B1`. */
  side: string;
  /** The difference the side already gives, or `null` for a new clue. */
  difference: number | null;
  /** The side's fixed state, which the difference works with but never changes. */
  fixed: EdgeState | null;
  /** The size every region must have, from the region size or shape rule, if any. */
  regionSize: number | null;
  /** How many active cells the board has. */
  active: number;
  min: number;
  max: number;
}>();
const emit = defineEmits<{ save: [difference: number]; remove: []; cancel: [] }>();

const cells = (count: number): string => `${count} ${count === 1 ? "cell" : "cells"}`;

/**
 * Says what the number requires with the side's fixed state, and warns about a value that leaves no
 * answer. Such values are still saved; the puzzle settings repeat the warning.
 */
function describe(difference: number): NumberReading {
  if (difference === 0) {
    if (props.fixed === "border") return { tone: "ok", text: "With the fixed border, two separate regions of equal size." };
    if (props.fixed === "open") return { tone: "ok", text: "With the fixed open side, both cells share one region." };
    return { tone: "ok", text: "One region holding both cells, or two regions of equal size." };
  }
  if (props.fixed === "open") {
    return { tone: "warn", text: "The side is fixed open, so both cells share a region and no answer can satisfy this." };
  }
  if (props.regionSize !== null) {
    return { tone: "warn", text: `Every region has ${cells(props.regionSize)}, so no answer can satisfy this.` };
  }
  if (difference > props.active - 2) {
    return {
      tone: "warn",
      text: `The board has only ${props.active} active cells, so no two regions can differ by ${difference}.`,
    };
  }
  return { tone: "ok", text: `Two separate regions, one with ${cells(difference)} more than the other.` };
}
</script>

<template>
  <NumberClueDialog
    :title="`Area difference on ${side}`"
    icon="difference"
    help="Enter the difference in region sizes. A 0 allows one shared region or two equal regions. To require two regions, add a fixed border here. Other clues on this side stay as they are."
    field-label="Difference in cells"
    :value="difference"
    :suggested="null"
    :min="min"
    :max="max"
    noun="difference"
    unit="cells"
    fewer-label="One cell less"
    more-label="One cell more"
    :describe="describe"
    test-id="difference"
    @save="emit('save', $event)"
    @remove="emit('remove')"
    @cancel="emit('cancel')"
  />
</template>
