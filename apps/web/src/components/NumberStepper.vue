<script setup lang="ts">
import { useId } from "vue";

const props = withDefaults(
  defineProps<{
    label: string;
    value: number;
    min: number;
    max: number;
    unit?: string;
    disabled?: boolean;
    testId?: string;
  }>(),
  { unit: "", disabled: false, testId: undefined },
);

const emit = defineEmits<{ change: [value: number] }>();
const id = useId();

function step(delta: number): void {
  const next = Math.min(props.max, Math.max(props.min, props.value + delta));
  if (next !== props.value) emit("change", next);
}

function onKeydown(event: KeyboardEvent): void {
  const map: Record<string, number> = {
    ArrowUp: 1,
    ArrowRight: 1,
    ArrowDown: -1,
    ArrowLeft: -1,
    PageUp: 2,
    PageDown: -2,
  };
  if (event.key === "Home") {
    event.preventDefault();
    if (props.value !== props.min) emit("change", props.min);
    return;
  }
  if (event.key === "End") {
    event.preventDefault();
    if (props.value !== props.max) emit("change", props.max);
    return;
  }
  const delta = map[event.key];
  if (delta === undefined) return;
  event.preventDefault();
  step(delta);
}
</script>

<template>
  <div class="stepper" :class="{ 'is-disabled': disabled }">
    <span :id="`${id}-label`" class="stepper__label">{{ label }}</span>
    <div class="stepper__control">
      <button
        type="button"
        class="stepper__button"
        :aria-label="`Decrease ${label.toLowerCase()}`"
        tabindex="-1"
        :disabled="disabled || value <= min"
        @click="step(-1)"
      >
        −
      </button>
      <span
        class="stepper__value"
        role="spinbutton"
        :tabindex="disabled ? -1 : 0"
        :aria-labelledby="`${id}-label`"
        :aria-valuenow="value"
        :aria-valuemin="min"
        :aria-valuemax="max"
        :aria-valuetext="`${value}${unit ? ` ${unit}` : ''}`"
        :aria-disabled="disabled || undefined"
        :data-testid="testId"
        @keydown="onKeydown"
      >
        {{ value }}
      </span>
      <button
        type="button"
        class="stepper__button"
        :aria-label="`Increase ${label.toLowerCase()}`"
        tabindex="-1"
        :disabled="disabled || value >= max"
        @click="step(1)"
      >
        +
      </button>
    </div>
  </div>
</template>
