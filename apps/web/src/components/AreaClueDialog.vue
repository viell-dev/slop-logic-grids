<script setup lang="ts">
import NumberClueDialog, { type NumberReading } from "./NumberClueDialog.vue";

const props = defineProps<{
  /** The cell's coordinate, such as `B2`. */
  cell: string;
  /** The size the cell already gives, or `null` for a new clue. */
  size: number | null;
  /** A size to offer for a new clue, such as the global region size. */
  suggested: number | null;
  /** How many active cells the board has, which no region can exceed. */
  active: number;
  min: number;
  max: number;
}>();
const emit = defineEmits<{ save: [size: number]; remove: []; cancel: [] }>();

/** A size the board cannot hold is still saved, so the warning explains why no answer will exist. */
function describe(size: number): NumberReading {
  if (size > props.active) {
    return { tone: "warn", text: `The board has only ${props.active} active cells, so no answer can satisfy this.` };
  }
  return {
    tone: "ok",
    text: `The region containing ${props.cell} has ${size === 1 ? "only this cell" : `${size} cells, ${props.cell} included`}.`,
  };
}
</script>

<template>
  <NumberClueDialog
    :title="`Area size at ${cell}`"
    icon="area"
    :help="`The number counts every active cell in the region that contains ${cell}, including ${cell} itself. Holes count for nothing. Color clues on the cell stay as they are.`"
    field-label="Cells in the region"
    :value="size"
    :suggested="suggested"
    :min="min"
    :max="max"
    noun="size"
    unit="cells"
    fewer-label="One cell fewer"
    more-label="One cell more"
    :describe="describe"
    test-id="area"
    @save="emit('save', $event)"
    @remove="emit('remove')"
    @cancel="emit('cancel')"
  />
</template>
