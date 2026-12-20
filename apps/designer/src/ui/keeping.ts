/** Keeps the open design in this browser, shortly after every step. */
import type { DesignDocument } from "../document/document";
import { VERSION } from "../document/writeFile";
import { packed, type DesignStore, type Keep } from "./keptDesigns";

export interface Heard {
  /** The browser has the design as it was at some step. */
  kept(): void;
  /** Another tab has changed the design since, so it goes on under another id. */
  copied(): void;
  refused(error: unknown): void;
}

/** So many milliseconds after a step it is kept, together with those that have followed it. */
const WAIT = 200;

/** Calls back when the browser has nothing better to do, or half a second from now. */
const whenIdle = (go: () => void): void => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 500 });
  else setTimeout(go, 20);
};

export class Keeping {
  /** The stamps that this tab has written or opened the design with. */
  private readonly known = new Set<string>();
  /** The id that the design goes on with when another tab has changed it. */
  private copyId = crypto.randomUUID();
  /** The revision that the browser has. */
  private had: number;
  /** The revision that was handed over last. */
  private handed = 0;
  private waiting = false;
  /** How many wait for it, so that it does not wait for anything itself, and what ends the waiting that has begun. */
  private hurries = 0;
  private rush: (() => void) | null = null;
  private last: Promise<void> = Promise.resolve();

  /** `stamp` is the one under which the browser has the design already, if it has it. */
  constructor(private readonly store: DesignStore, private readonly document: DesignDocument, stamp: string | null, private readonly heard: Heard) {
    if (stamp !== null) this.known.add(stamp);
    this.had = document.revision;
  }

  /** Whether a step is not in the browser yet. */
  get behind(): boolean {
    return this.document.revision !== this.had;
  }

  /** Keeps what has changed as soon as the browser is idle. */
  soon(): void {
    if (this.waiting || !this.behind) return;
    this.waiting = true;
    this.last = this.last.then(async () => {
      await this.pause((go) => { setTimeout(go, WAIT); });
      await this.pause(whenIdle);
      this.waiting = false;
      await this.write();
    });
  }

  /** Keeps what has changed at once, as it may be too late afterwards. */
  now(): Promise<void> {
    this.hurries++;
    this.rush?.();
    this.last = this.last.then(() => this.write()).finally(() => { this.hurries--; });
    return this.last;
  }

  /** Hands over what has changed, as this page may be gone before the browser answers. Nothing in here waits for anything. */
  leave(): void {
    if (!this.behind) return;
    const { document, store } = this;
    const mark = this.mark();
    this.handed = document.revision;
    void packed(document.asOfLastStep()).then((design) => store.leave({ ...mark, design })).catch(() => undefined);
    // The page may also stay, and then this tells when the browser refuses.
    void this.now();
  }

  /** Waits until `begin` calls back or somebody hurries, and gives what tells when a few milliseconds have gone since. */
  private pause(begin: (go: () => void) => void): Promise<() => boolean> | null {
    if (this.hurries) return null;
    return new Promise((resolve) => {
      const go = () => {
        const began = performance.now();
        resolve(() => performance.now() - began > 6);
      };
      this.rush = go;
      begin(go);
    });
  }

  /** Hands over the design as the last step left it, one time after another. A stroke in the making is not part of it. */
  private async write(): Promise<void> {
    if (!this.behind) return;
    const { document } = this;
    const { revision } = document;
    const mark = this.mark();
    try {
      const design = await packed(document.asOfLastStep(), () => this.pause(whenIdle));
      // A later one was handed over meanwhile, and this one must not take its place. The next write has all of it.
      if (revision < this.handed) return;
      const id = await this.store.keep({ ...mark, design });
      this.had = revision;
      const copied = id !== document.id;
      if (copied) {
        document.renew(id);
        this.copyId = crypto.randomUUID();
      }
      this.heard.kept();
      if (copied) this.heard.copied();
    } catch (error) {
      // The next step tries again.
      this.heard.refused(error);
    }
  }

  /** A new stamp, and all that the browser needs to find out whether another tab has written since. */
  private mark(): Omit<Keep, "design"> {
    const stamp = crypto.randomUUID();
    this.known.add(stamp);
    return { stamp, known: this.known, copyId: this.copyId, changed: Date.now(), version: VERSION };
  }
}
