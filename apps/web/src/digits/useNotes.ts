import { computed, ref, shallowRef, watch, type Ref } from "vue";
import type { DigitPuzzle } from "../engine";
import { noteCells, type DigitMarks } from "./marks";

const CLEAR_PEER_NOTES = "logic-grids.clear-peer-notes";

function clearNotesPreference(): boolean {
  try {
    return localStorage.getItem(CLEAR_PEER_NOTES) !== "off";
  } catch {
    return true;
  }
}

/** Selection is transient. Only the player's cleanup preference survives a new puzzle. */
export function useNotes(puzzle: Readonly<Ref<DigitPuzzle>>, marks: Readonly<Ref<DigitMarks>>, selected: Ref<number>) {
  const clearPeerNotes = ref(clearNotesPreference());
  watch(clearPeerNotes, (enabled) => {
    try {
      localStorage.setItem(CLEAR_PEER_NOTES, enabled ? "on" : "off");
    } catch {
      // The preference still works for this session when storage is unavailable.
    }
  });

  const noteMode = ref(false);
  const addCells = ref(false);
  // null follows the focused cell. An explicit empty selection means the last cell was deselected.
  const batch = shallowRef<readonly number[] | null>(null);
  const noteSelection = computed(() =>
    noteMode.value ? noteCells(puzzle.value, marks.value, batch.value ?? [selected.value]) : [],
  );

  function singleNote(): void {
    batch.value = null;
    addCells.value = false;
  }

  function selectCell(cell: number): void {
    singleNote();
    selected.value = cell;
  }

  function selectNotes(cells: readonly number[], active: number): void {
    if (!noteMode.value) return;
    batch.value = noteCells(puzzle.value, marks.value, cells);
    selected.value = active;
  }

  function toggleAddCells(): void {
    if (!noteMode.value) return;
    addCells.value = !addCells.value;
  }

  watch(noteMode, singleNote, { flush: "sync" });

  return { noteMode, addCells, noteSelection, clearPeerNotes, selectCell, selectNotes, singleNote, toggleAddCells };
}
