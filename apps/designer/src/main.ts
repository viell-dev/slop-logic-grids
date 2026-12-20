import { createApp } from "vue";
import App from "./ui/App.vue";
import { KeptDesigns } from "./ui/keptDesigns";
import { goesOnWith } from "./ui/openTabs";
import "./ui/studio.css";

/** A browser that does not answer in this time does not keep the designer from beginning with a new design. */
const PATIENCE = 3000;

const store = new KeptDesigns();
const late = new Promise<null>((resolve) => { setTimeout(() => resolve(null), PATIENCE); });
const first = await Promise.race([goesOnWith(store), late]);
createApp(App, { store, first }).mount("#app");
