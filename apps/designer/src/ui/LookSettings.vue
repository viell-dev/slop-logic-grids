<script setup lang="ts">
import type { Ink } from "../document/design";
import type { DrawingToolId, Settings, Using } from "../tools/toolbox";
import AreaSettings from "./AreaSettings.vue";
import BorderSettings from "./BorderSettings.vue";
import LineSettings from "./LineSettings.vue";
import PaintSettings from "./PaintSettings.vue";
import SymbolSettings from "./SymbolSettings.vue";
import TextSettings from "./TextSettings.vue";

/** The settings of a tool that draws: for its next mark, or with `placed` for marks that are there. */
defineProps<{ using: Using; own: readonly Ink[]; placed?: boolean }>();
defineEmits<{ change: [look: Partial<Settings[DrawingToolId]>]; turn: [back: boolean] }>();
</script>

<template>
  <PaintSettings
    v-if="using.tool === 'fill'"
    :paint="using.settings.paint"
    :facing="using.settings.facing"
    :own="own"
    label="Paint"
    name="fill"
    @paint="$emit('change', { paint: $event })"
    @turn="$emit('turn', $event)"
  />
  <BorderSettings v-else-if="using.tool === 'border'" :look="using.settings" :own="own" @change="$emit('change', $event)" />
  <TextSettings v-else-if="using.tool === 'text'" :look="using.settings" :own="own" :placed="placed" @change="$emit('change', $event)" @turn="$emit('turn', $event)" />
  <SymbolSettings v-else-if="using.tool === 'symbol'" :look="using.settings" :own="own" :placed="placed" @change="$emit('change', $event)" />
  <LineSettings v-else-if="using.tool === 'line'" :look="using.settings" :own="own" :placed="placed" @change="$emit('change', $event)" />
  <AreaSettings v-else :look="using.settings" :own="own" :placed="placed" @change="$emit('change', $event)" />
</template>
