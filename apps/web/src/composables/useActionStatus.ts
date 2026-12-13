import { nextTick, ref, watch } from "vue";
import type { TaskState } from "./useEngineTask";

/** Reveal feedback for an explicit button press, never for a stroke or an automatic check. */
export function useActionStatus(phase: () => TaskState["phase"]) {
  const status = ref<HTMLElement | null>(null);
  let pending: { focus: Element | null; top: number } | null = null;

  function reveal(): void {
    status.value?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  async function afterAction(): Promise<void> {
    // The first update can already be the verdict, for example on an incomplete board.
    await nextTick();
    reveal();
    pending = status.value && phase() === "running"
      ? { focus: document.activeElement, top: status.value.getBoundingClientRect().top }
      : null;
  }

  watch(phase, (next) => {
    if (pending === null || next === "running") return;
    const { focus, top } = pending;
    pending = null;
    if (next === "idle" || next === "outdated") return;
    // Compare before Vue replaces the busy message. A user who moved back to the board or
    // scrolled away in either the page or the side panel should stay where they are.
    if (status.value && document.activeElement === focus && status.value.getBoundingClientRect().top === top) {
      void nextTick(reveal);
    }
  });

  return { status, afterAction };
}
