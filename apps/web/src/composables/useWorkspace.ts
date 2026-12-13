import { inject, type InjectionKey, type Ref } from "vue";
import type { DigitPuzzle } from "../engine";
import type { Layout } from "../model/starters";

export type DraftSlot = "grid" | "digits";

/** Editor preferences and document actions belong to the workspace, never to a puzzle. */
interface Workspace {
  layout: Ref<Layout>;
  fileSelection: Ref<number>;
  titles: Record<DraftSlot, string>;
  chooseStarter: (source?: DigitPuzzle) => void;
}

export const workspaceKey: InjectionKey<Workspace> = Symbol("workspace");

export function useWorkspace(): Workspace {
  const workspace = inject(workspaceKey);
  if (!workspace) throw new Error("Missing puzzle workspace");
  return workspace;
}
