<script setup lang="ts">
import { computed, ref } from "vue";
import { lockKey, withLocks } from "../document/choices";
import type { AnswerKind, Key, Role, Where } from "../document/design";
import type { LookGroup } from "../play/locks";
import { toolName, type Proposal } from "../play/proposal";
import { thumbOf } from "./sample";
import { Shapes } from "./Shapes";
import { choiceWords, toolWords } from "./words";

const props = defineProps<{ kind: AnswerKind; proposal: Proposal; showing: readonly Key[] | undefined }>();
const emit = defineEmits<{ change: [tool: Where]; show: [keys?: readonly Key[]] }>();
const groups = computed(() => props.proposal.groups.get(props.kind));
const open = ref(false);

function sample({ look }: LookGroup) {
  if ("face" in look) {
    const using = { tool: "text", settings: { ...look, turn: 0, lands: "cell", single: true, continues: false } } as const;
    return { name: toolWords(using) + " · " + Math.round(look.size * 100) + "%", thumb: thumbOf(using) };
  }
  if ("shape" in look) return {
    name: choiceWords({ look }), thumb: thumbOf({ tool: "symbol", settings: { ...look, turn: 0, lands: "cell", aims: false } }),
  };
  if ("paint" in look) return { name: choiceWords(look), thumb: thumbOf({ tool: "fill", settings: look }) };
  const thumb = "ends" in look ? thumbOf({ tool: "line", settings: { ...look, through: "cell" } })
    : thumbOf({ tool: "border", settings: look });
  return { name: choiceWords(look), thumb };
}

const rows = computed(() => open.value && groups.value ? [...groups.value].map(([id, group]) => {
  const { fixed, free, cells, override } = group;
  const labels = cells ? ["Left out", "Open"] : ["Given", "Scenery"];
  const auto = override ? "Auto" : "Auto · " + (fixed.length ? free.length ? "Mixed" : labels[0] : labels[1]);
  return { ...sample(group), id, group, labels, auto };
}).sort((a, b) => Number(a.group.cells) - Number(b.group.cells)) : []);

function change(id: string, group: LookGroup, event: Event) {
  const tool = props.proposal.reading.answers?.[props.kind];
  const locks = (tool?.locks ?? []).filter((item) => lockKey(item) !== id);
  const role = (event.target as HTMLSelectElement).value as Role | "auto";
  if (role !== "auto") locks.push({ look: group.look, role });
  emit("change", withLocks(tool, locks));
}

function toggle(event: Event) {
  open.value = (event.currentTarget as HTMLDetailsElement).open;
  if (!open.value) emit("show");
}
</script>

<template>
  <details v-if="groups?.size" @toggle="toggle">
    <summary :aria-label="'Marks in Start for ' + toolName(proposal, kind)">Marks in Start</summary>
    <p class="note">Click a count to outline those marks. A change applies to the whole look.</p>
    <template v-for="cells in [false, true]" :key="String(cells)">
      <section v-if="rows.some((row) => row.group.cells === cells)">
        <b>{{ cells ? "Cells by colour" : "Printed marks" }}</b>
        <p class="note">{{ cells ? "Leave a colour out to block answers in those cells." : "Givens count towards the answer. You can draw over scenery." }}</p>
        <div v-for="{ id, group, thumb, name, labels, auto } in rows.filter((row) => row.group.cells === cells)" :key="id" class="row">
          <div class="example"><svg :viewBox="thumb.box" aria-hidden="true"><Shapes :shapes="thumb.shapes" /></svg>{{ name }}</div>
          <select :aria-label="(cells ? 'Cells with ' : 'Marks with ') + name" :value="group.override ?? 'auto'" @change="change(id, group, $event)">
            <option value="auto">{{ auto }}</option>
            <option :value="cells ? 'skip' : 'given'">{{ labels[0] }}</option>
            <option :value="cells ? 'open' : 'scenery'">{{ labels[1] }}</option>
          </select>
          <div class="counts">
            <template v-for="(keys, i) of [group.fixed, group.free]" :key="i">
              <button v-if="keys.length" type="button" class="quiet" :aria-pressed="showing === keys"
                :title="showing === keys ? 'Hide outlines' : 'Show on the sheet'" @click="emit('show', keys)">
                {{ keys.length }} {{ labels[i] === "Scenery" ? "as scenery" : labels[i]!.toLowerCase() }}
              </button>
            </template>
            <span v-if="!group.fixed.length && !group.free.length">No matching marks here</span>
          </div>
        </div>
      </section>
    </template>
  </details>
</template>

<style scoped>
details { border-top: 1px solid var(--line); padding-top: 0.375rem; }
summary { cursor: pointer; }
summary::marker { color: var(--end); }
section, .row { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.375rem; margin-top: 0.625rem; }
.example, .counts { display: flex; align-items: center; gap: 0.5rem; overflow-wrap: anywhere; }
svg { flex: 0 0 1.75rem; width: 1.75rem; height: 1.75rem; border-radius: 0.1875rem; background: var(--cream); }
select { min-width: 0; padding: 0.25rem 0.375rem; border: 1px solid var(--edge); border-radius: 0.25rem; background: var(--deep); color: var(--text); font: inherit; }
.note { padding: 0; margin-top: 0.375rem; }
section .note { margin: 0; }
.counts { flex-wrap: wrap; font-size: 0.75rem; color: var(--quiet); }
.counts button { border-color: var(--edge); padding: 0.25rem 0.5rem; }
.counts button[aria-pressed="true"] { color: var(--end); border-color: var(--end); }
</style>
