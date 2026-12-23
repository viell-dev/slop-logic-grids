import { startEngine } from "../src/index.ts";

declare global {
  interface Window { engine: ReturnType<typeof startEngine> }
}
window.engine = startEngine();
