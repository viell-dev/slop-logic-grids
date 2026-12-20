/** The designs that this browser keeps, in a database that every tab of the designer shares. */
import type { Design, GridEntry, Key, Mark } from "../document/design";
import { readDesign, wrongVersion } from "../document/readFile";
import { VERSION, writeDesign } from "../document/writeFile";

/** What the list of designs shows of one. It can be read also when the design itself cannot be any more. */
export interface Entry {
  id: string;
  /** New with every write. A tab that finds another one than it wrote itself knows that another tab has written since. */
  stamp: string;
  /** When it was written last, by the clock of the computer. */
  changed: number;
  title: string;
  /** The version of the file format that the design fits. */
  version: number;
  /** Whether it was split off, as another tab or a file went on under its name. */
  copy: boolean;
}

/**
 * A design as the browser gets it: its marks as text, a few hundred at a time. Writing a whole design down as a file does
 * takes too long after every step, and so does handing over tens of thousands of marks for the browser to copy.
 */
export interface Packed extends Omit<Design, "grids" | "start" | "end"> { grids: string; start: string[]; end: string[] }

const PORTION = 500;

/**
 * Packs a design. `pause` waits before the next portion and gives what tells when that one has taken long enough, or
 * gives nothing when there is no time to wait.
 */
export async function packed({ grids, start, end, ...rest }: Design, pause: () => Promise<() => boolean> | null = () => null): Promise<Packed> {
  let over = (): boolean => true;
  const portions = async (marks: ReadonlyMap<Key, Mark>): Promise<string[]> => {
    const all = [...marks];
    const texts: string[] = [];
    for (let i = 0; i < all.length; i += PORTION) {
      if (i && over()) over = (await pause()) ?? (() => true);
      texts.push(JSON.stringify(all.slice(i, i + PORTION)));
    }
    return texts;
  };
  return { ...rest, grids: JSON.stringify([...grids]), start: await portions(start), end: await portions(end) };
}

export const unpacked = ({ grids, start, end, ...rest }: Packed): Design => {
  const marks = (texts: readonly string[]) => new Map(texts.flatMap((text) => JSON.parse(text) as [Key, Mark][]));
  return { ...rest, grids: new Map(JSON.parse(grids) as [string, GridEntry][]), start: marks(start), end: marks(end) };
};

/** One design of a tab to be kept. */
export interface Keep {
  design: Packed;
  stamp: string;
  /** The stamps that the tab knows. Under any other one the design has been changed elsewhere, and goes by `copyId` from now on. */
  known: ReadonlySet<string>;
  copyId: string;
}

export interface DesignStore {
  /** All of them, the last one written first. */
  list(): Promise<Entry[]>;
  /** One of them. An error says why it cannot be opened any more. */
  open(id: string): Promise<{ design: Design; stamp: string }>;
  /** Keeps a design and tells its id, which is another one when it goes on as a copy. */
  keep(keep: Keep): Promise<string>;
  /**
   * Keeps a design that was opened from a file, and tells its stamp. Where another version of it was here, that one stays
   * as a copy.
   */
  keepFile(keep: { design: Design; stamp: string; copyId: string }): Promise<{ stamp: string; split: boolean }>;
  /** Takes one out, and gives what brings it back. */
  remove(id: string): Promise<() => Promise<void>>;
}

const ENTRIES = "entries";
const DESIGNS = "designs";
const GONE = "It is not in this browser any more.";

export class KeptDesigns implements DesignStore {
  private opened: Promise<IDBDatabase> | null = null;

  list(): Promise<Entry[]> {
    return this.run("readonly", async (entries) => {
      const all = (await result(entries.getAll())) as Entry[];
      return all.sort((a, b) => b.changed - a.changed);
    });
  }

  async open(id: string): Promise<{ design: Design; stamp: string }> {
    const [entry, design] = await this.run("readonly", async (entries, designs) =>
      [(await result(entries.get(id))) as Entry | undefined, (await result(designs.get(id))) as Packed | undefined] as const);
    if (!entry || !design) throw new Error(GONE);
    const wrong = wrongVersion(entry.version);
    if (wrong) throw new Error(wrong);
    // It is read as a file is, so that one that is damaged is found out here and not later.
    return { design: readDesign(writeDesign(unpacked(design))), stamp: entry.stamp };
  }

  keep({ design, stamp, known, copyId }: Keep): Promise<string> {
    return this.run("readwrite", async (entries, designs) => {
      const there = (await result(entries.get(design.id))) as Entry | undefined;
      const behind = there !== undefined && !known.has(there.stamp);
      const id = behind ? copyId : design.id;
      put(entries, designs, entryOf({ ...design, id }, stamp, behind || (there?.copy ?? false)), { ...design, id });
      return id;
    });
  }

  async keepFile({ design, stamp, copyId }: { design: Design; stamp: string; copyId: string }): Promise<{ stamp: string; split: boolean }> {
    const own = await packed(design);
    return this.run("readwrite", async (entries, designs) => {
      const there = (await result(entries.get(design.id))) as Entry | undefined;
      const kept = there && ((await result(designs.get(design.id))) as Packed | undefined);
      // Another tab that has the same one open is not behind because of that.
      if (there && kept && there.version === VERSION && writeDesign(unpacked(kept)) === writeDesign(design)) return { stamp: there.stamp, split: false };
      if (there && kept) put(entries, designs, { ...there, id: copyId, copy: true }, { ...kept, id: copyId });
      put(entries, designs, entryOf(own, stamp, false), own);
      return { stamp, split: kept !== undefined };
    });
  }

  async remove(id: string): Promise<() => Promise<void>> {
    const [entry, design] = await this.run("readwrite", async (entries, designs) => {
      const both = [(await result(entries.get(id))) as Entry | undefined, (await result(designs.get(id))) as Packed | undefined] as const;
      entries.delete(id);
      designs.delete(id);
      return both;
    });
    if (!entry || !design) throw new Error(GONE);
    // A tab that has it open may have kept it again, and that one is newer.
    return () => this.run("readwrite", async (entries, designs) => {
      if (!(await result(entries.get(id)))) put(entries, designs, entry, design);
    });
  }

  /** Does some work in one go, with nothing of another tab in between. It counts once the browser has it. */
  private async run<T>(mode: IDBTransactionMode, work: (entries: IDBObjectStore, designs: IDBObjectStore) => Promise<T>): Promise<T> {
    const database = await (this.opened ??= this.connect());
    const transaction = database.transaction([ENTRIES, DESIGNS], mode);
    const ended = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("The browser has stopped the work."));
    });
    const done = work(transaction.objectStore(ENTRIES), transaction.objectStore(DESIGNS)).catch((error: unknown) => {
      // It may have ended already, as it does with the first request that fails.
      try { transaction.abort(); } catch { /* Nothing is left to stop. */ }
      throw error;
    });
    return (await Promise.all([done, ended]))[0];
  }

  private connect(): Promise<IDBDatabase> {
    const lost = () => { this.opened = null; };
    return new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("logic-grids", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(ENTRIES, { keyPath: "id" });
        request.result.createObjectStore(DESIGNS);
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onclose = lost;
        // A later version of the designer in another tab waits until this one lets go.
        database.onversionchange = () => {
          database.close();
          lost();
        };
        resolve(database);
      };
      request.onerror = () => reject(request.error ?? new Error("The browser gives no reason."));
    }).catch((error: unknown) => {
      lost();
      throw error;
    });
  }
}

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const entryOf = ({ id, title }: Packed, stamp: string, copy: boolean): Entry => ({ id, stamp, changed: Date.now(), title, version: VERSION, copy });

function put(entries: IDBObjectStore, designs: IDBObjectStore, entry: Entry, design: Packed): void {
  entries.put(entry);
  designs.put(design, entry.id);
}
