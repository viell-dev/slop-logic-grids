import { createApp, defineAsyncComponent, defineComponent, h, KeepAlive } from "vue";
import { mode } from "./ui/mode";
import { KeptDesigns } from "./ui/keptDesigns";
import { goesOnWith } from "./ui/openTabs";
import "./ui/studio.css";

/** A browser that does not answer in this time does not keep the designer from beginning with a new design. */
const PATIENCE = 3000;

const Player = defineAsyncComponent(() => import("./ui/Puzzles.vue"));
const Designer = defineAsyncComponent(async () => {
  const { default: App } = await import("./ui/App.vue");
  const store = new KeptDesigns();
  const late = new Promise<null>((resolve) => { setTimeout(() => resolve(null), PATIENCE); });
  const first = await Promise.race([goesOnWith(store), late]);
  return defineComponent({ render: () => h(App, { store, first }) });
});

// Keep both undo histories in this tab, with only the active side in the page.
createApp({
  render: () => h(KeepAlive, null, { default: () => h(mode.value === "play" ? Player : Designer) }),
}).mount("#app");
