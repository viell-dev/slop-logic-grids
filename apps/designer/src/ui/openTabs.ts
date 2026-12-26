/**
 * Which design this tab has open, for when it is loaded again, and which ones other tabs have open. A browser that can do
 * neither only begins with a new design every time.
 */
import type { DesignStore } from "./keptDesigns";

const PLACE = "logic-grids/open";
const LOCK = "logic-grids/open/";

let letGo: (() => void) | null = null;

/** Notes the design that this tab has open. One that the browser does not keep yet, as nothing is drawn, has no id. */
export function openedHere(id: string | null): void {
  try {
    sessionStorage.setItem(PLACE, id ?? "");
  } catch { /* Then the tab begins with a new design when it is loaded again. */ }
  letGo?.();
  letGo = null;
  if (id === null || !("locks" in navigator)) return;
  const held = new Promise<void>((resolve) => { letGo = resolve; });
  // The browser lets go of it when the tab is closed, however that happens.
  navigator.locks.request(LOCK + id, { mode: "shared" }, () => held).catch(() => undefined);
}

/** The design that this tab had open before it was loaded again: null for one that is not kept, and undefined for a tab that is new. */
export function openedBefore(): string | null | undefined {
  try {
    const id = sessionStorage.getItem(PLACE);
    return id === null ? undefined : id || null;
  } catch {
    return undefined;
  }
}

/**
 * The design that a tab begins with. One that is loaded again, or is a duplicate of another, goes on with the design that
 * it had open. A new one takes the design that was changed last, or begins with a new one when there is none or when
 * another tab has that one open.
 */
export async function goesOnWith(store: DesignStore): Promise<Awaited<ReturnType<DesignStore["open"]>> | null> {
  try {
    const before = openedBefore();
    // The store is opened in any case, so that a page that is closed right after the first step can hand it over.
    if (before) return await store.open(before);
    const [last] = await store.list();
    if (before === null) return null;
    return last && !(await openedElsewhere(null)).has(last.id) ? await store.open(last.id) : null;
  } catch {
    // The list of designs says what is wrong with one that does not open.
    return null;
  }
}

/** The ids of the designs that are open in other tabs. */
export async function openedElsewhere(here: string | null): Promise<Set<string>> {
  const open = new Set<string>();
  if (!("locks" in navigator)) return open;
  const { held = [] } = await navigator.locks.query();
  const ids = held.flatMap(({ name }) => (name?.startsWith(LOCK) ? [name.slice(LOCK.length)] : []));
  // This tab holds one of them itself.
  const own = here === null ? -1 : ids.indexOf(here);
  for (const [i, id] of ids.entries()) if (i !== own) open.add(id);
  return open;
}
