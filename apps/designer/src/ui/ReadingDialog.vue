<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type { DesignDocument } from "../document/document";
import type { Proposal } from "../play/proposal";
import { openAreas } from "../sheet/answerSelection";
import { Shapes } from "./Shapes";

const props = defineProps<{ document: DesignDocument; tools: Proposal }>();
defineEmits<{ close: []; read: [kind: "fills" | "borders", divide: boolean]; review: [finish: boolean] }>();
const question = computed(() => [...props.tools.questions].find((kind) => !props.tools.reading[kind]));
const preview = computed(() => openAreas(props.document, props.tools.division!));
const dialog = ref<HTMLDialogElement>();
onMounted(() => dialog.value?.showModal());
</script>

<template>
  <dialog ref="dialog" aria-labelledby="reading-title" @cancel="$emit('close')">
    <form v-if="question" @submit.prevent>
      <h2 id="reading-title">What should Check compare?</h2>
      <div class="readings">
        <button type="button" @click="$emit('read', question, false)">
          <svg viewBox="0 0 90 60" aria-hidden="true">
            <g v-if="question === 'fills'">
              <path d="M0 0H90V60H0Z" fill="#f3be6c" />
              <path d="M0 0H60V30H30V60H0Z" fill="#7faee8" />
            </g>
            <path v-if="question === 'fills'" d="M30 0V60M60 0V60M0 30H90" stroke="#847f75" />
            <g v-else>
              <path d="M18 0V60M36 0V60M54 0V60M72 0V60M0 20H90M0 40H90" stroke="#847f75" />
              <path d="M18 20H72V40H18Z" stroke="#22559a" stroke-width="4" fill="none" />
            </g>
          </svg>
          {{ question === "fills" ? "The colours matter" : "The loop matters" }}
        </button>
        <button type="button" @click="$emit('read', question, true)">
          <svg v-if="question === 'fills'" viewBox="0 0 90 60" aria-hidden="true">
            <path d="M0 0H90V60H0Z" fill="#9ad6c2" />
            <path d="M0 0H60V30H30V60H0Z" fill="#d5b9ef" />
            <path d="M30 0V60M60 0V60M0 30H90" stroke="#847f75" />
            <path d="M60 0V30H30V60" fill="none" stroke="#22559a" stroke-width="4" />
          </svg>
          <svg v-else viewBox="0 0 90 60" aria-hidden="true">
            <path d="M0 0H90V60H0Z" fill="#9ad6c2" />
            <path d="M18 20H72V40H18Z" fill="#d5b9ef" />
            <path d="M18 0V60M36 0V60M54 0V60M72 0V60M0 20H90M0 40H90" stroke="#847f75" />
            <path d="M18 20H72V40H18Z" stroke="#22559a" stroke-width="4" fill="none" />
          </svg>
          It divides the grid
        </button>
      </div>
      <p>Divide compares the borders between areas. Solvers can draw them or paint the areas in any colours.</p>
      <p class="note">You can change this in End under Answer tools.</p>
      <footer><button type="button" @click="$emit('close')">Cancel</button></footer>
    </form>
    <form v-else-if="tools.division" @submit.prevent>
      <h2 id="reading-title">Where does the area end?</h2>
      <svg class="preview" :viewBox="preview.box" role="img" aria-label="Cells on either side of an open edge in End"><Shapes :shapes="preview.shapes" /></svg>
      <p>End shows {{ tools.division.count }} {{ tools.division.count === 1 ? "area" : "areas" }}. At each red line an area meets an empty cell without a border.</p>
      <p>Draw the missing borders or make one area of the empty cells{{ tools.division.remaining.size > 1 ? " on each grid" : "" }}.</p>
      <footer>
        <button type="button" @click="$emit('review', false)">Edit End</button>
        <button type="button" class="main" @click="$emit('review', true)">Make one area of the rest</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.readings { display: grid; grid-template-columns: 1fr 1fr; gap: 0.625rem; }
.readings button { flex-direction: column; padding: 0.875rem 0.25rem; gap: 0.625rem; border-color: var(--edge); }
svg { width: 5rem; border-radius: 0.1875rem; background: var(--cream); }
.preview { width: 100%; max-height: 36vh; padding: 0.625rem; }
p { line-height: 1.5; }
.note { padding: 0; }
</style>
