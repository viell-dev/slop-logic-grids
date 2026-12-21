import { createApp } from "vue";
import Welcome from "./ui/Welcome.vue";
import { KeptDesigns } from "./ui/keptDesigns";
import { goesOnWith } from "./ui/openTabs";
import "./ui/studio.css";

/** A browser that does not answer in this time does not keep the designer from beginning with a new design. */
const PATIENCE = 3000;

// Ordinary links work on a static host. Only Design restores an editor or installs its shortcuts.
const side = new URLSearchParams(location.search);
if (side.has("play")) {
  const { default: Puzzles } = await import("./ui/Puzzles.vue");
  createApp(Puzzles).mount("#app");
} else if (side.has("design")) {
  const { default: App } = await import("./ui/App.vue");
  const store = new KeptDesigns();
  const late = new Promise<null>((resolve) => { setTimeout(() => resolve(null), PATIENCE); });
  const first = await Promise.race([goesOnWith(store), late]);
  createApp(App, { store, first }).mount("#app");
} else {
  createApp(Welcome).mount("#app");
}
