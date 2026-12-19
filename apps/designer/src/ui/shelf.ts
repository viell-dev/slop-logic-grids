import type { ReadyMade } from "../tools/readyMade";
import { readMyTools, writeMyTools } from "../tools/myTools";

/** Where the browser keeps My tools. Another way to write them down would have another name. */
const PLACE = "logic-grids/my-tools/1";

/**
 * Keeps My tools in this browser. Other windows keep theirs in the same place, so it is read anew before each change. A
 * browser can refuse to keep anything, and then the tools last as long as the page is open.
 */
export class Shelf {
  private refused = false;
  private tools: ReadyMade[] = [];

  /** The tools as they are now. */
  read(): ReadyMade[] {
    if (this.refused) return this.tools;
    try {
      this.tools = readMyTools(localStorage.getItem(PLACE));
    } catch {
      this.refused = true;
    }
    return this.tools;
  }

  /** Changes the tools, and tells whether the browser keeps them. */
  change(next: (tools: readonly ReadyMade[]) => ReadyMade[]): boolean {
    this.tools = next(this.read());
    try {
      localStorage.setItem(PLACE, writeMyTools(this.tools));
      this.refused = false;
    } catch {
      this.refused = true;
    }
    return !this.refused;
  }
}
