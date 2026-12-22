import { ref } from "vue";

type Mode = "play" | "design";
const LAST = "logic-grids/mode";

function first(): Mode {
  const query = new URLSearchParams(location.search);
  if (query.has("play")) return "play";
  if (query.has("design")) return "design";
  try { if (localStorage.getItem(LAST) === "design") return "design"; }
  catch { /* Start in Player when preferences are unavailable. */ }
  return "play";
}

export const mode = ref(first());

export function chooseMode(next: Mode) {
  mode.value = next;
  try { localStorage.setItem(LAST, next); }
  catch { /* The switch still works in this tab. */ }
  // Keep the player's resume key in this history entry, never in the address.
  const query = new URLSearchParams(location.search);
  query.delete("play");
  query.delete("design");
  const address = "?" + next + (query.size ? "&" + query : "");
  if (location.search !== address) history.replaceState(history.state, "", address + location.hash);
}

chooseMode(mode.value);
