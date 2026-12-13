<script setup lang="ts">
import { onMounted, ref, useId } from "vue";
import AppIcon from "./AppIcon.vue";

defineProps<{
  title: string;
  intro: string;
  items: readonly string[];
  note: string;
  confirmLabel: string;
}>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();

const id = useId();
const dialog = ref<HTMLDialogElement | null>(null);
let answered = false;

// A modal dialog keeps the rest of the page inert, so nothing it describes can change while it is open.
onMounted(() => dialog.value?.showModal());

function answer(confirmed: boolean): void {
  if (answered) return;
  answered = true;
  // Closing first returns focus to the control that opened the dialog.
  dialog.value?.close();
  if (confirmed) emit("confirm");
  else emit("cancel");
}
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-body`"
    data-testid="confirm-dialog"
    @cancel.prevent="answer(false)"
    @close="answer(false)"
  >
    <h2 :id="`${id}-title`" class="confirm__title"><AppIcon name="alert" /> {{ title }}</h2>
    <div :id="`${id}-body`" class="confirm__body">
      <p>{{ intro }}</p>
      <ul>
        <li v-for="item in items" :key="item">{{ item }}</li>
      </ul>
      <p class="hint">{{ note }}</p>
    </div>
    <div class="confirm__actions">
      <button type="button" class="button button--quiet" autofocus @click="answer(false)">Cancel</button>
      <button type="button" class="button button--danger" @click="answer(true)">{{ confirmLabel }}</button>
    </div>
  </dialog>
</template>
