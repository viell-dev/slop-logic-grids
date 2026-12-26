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
  changed: number;
  /** What the page that gave it writes, as a later one may be the one that keeps it. */
  version: number;
}

export interface DesignStore {
  /** All of them, the last one written first. */
  list(): Promise<Entry[]>;
  /** One of them. An error says why it cannot be opened any more. */
  open(id: string): Promise<{ design: Design; stamp: string }>;
  /** Keeps a design and tells its id, which is another one when it goes on as a copy. */
  keep(keep: Keep): Promise<string>;
  /** Hands over a design of a page that may be gone before anything is answered. Whoever uses the store next keeps it. */
  leave(keep: Keep): void;
  /** Whether a design can be handed over, as the browser has opened the store. */
  readonly ready: boolean;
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
/**
 * What closing pages have handed over. Nothing that works on it waits for the page in the middle, or a page that closes
 * during one of its own writes would stand in its own way.
 */
const LEFT = "left";
/**
 * Under which keys closing pages leave their designs as text, which they try first. A browser with too much to do drops
 * what a page has asked of the database just before it closed, but not this. It only has room for a few million characters.
 */
const textKeys = (database: string) => `${database}/left/`;
const GONE = "It is not in this browser any more.";

type Work<T> = (entries: IDBObjectStore, designs: IDBObjectStore) => Promise<T>;

export class KeptDesigns implements DesignStore {
  private opened: Promise<IDBDatabase> | null = null;
  private database: IDBDatabase | null = null;

  constructor(private readonly name = "logic-grids") {}

  /** Play keeps a snapshot under the key of the game. A correction replaces it without changing the design's own id. */
  async keepPuzzle(id: string, design: Design): Promise<void> {
    const snapshot = await packed(design);
    const entry = { id, title: design.title, stamp: crypto.randomUUID(), changed: Date.now(), version: VERSION, copy: false };
    return this.run(async (entries, designs) => put(entries, designs, entry, snapshot));
  }

  list(): Promise<Entry[]> {
    return this.run(async (entries) => {
      const all = (await result(entries.getAll())) as Entry[];
      return all.sort((a, b) => b.changed - a.changed);
    });
  }

  async open(id: string): Promise<{ design: Design; stamp: string }> {
    const [entry, design] = await this.run(async (entries, designs) =>
      [(await result(entries.get(id))) as Entry | undefined, (await result(designs.get(id))) as Packed | undefined] as const);
    if (!entry || !design) throw new Error(GONE);
    const wrong = wrongVersion(entry.version);
    if (wrong) throw wrong;
    // It is read as a file is, so that one that is damaged is found out here and not later.
    return { design: readDesign(writeDesign(unpacked(design))), stamp: entry.stamp };
  }

  keep(keep: Keep): Promise<string> {
    return this.run((entries, designs) => take(entries, designs, keep));
  }

  get ready(): boolean {
    return this.database !== null;
  }

  leave(keep: Keep): void {
    try {
      localStorage.setItem(textKeys(this.name) + keep.stamp, JSON.stringify({ ...keep, known: [...keep.known] }));
    } catch {
      if (this.database) atOnce(this.database, (left) => left.add(keep));
    }
  }

  async keepFile({ design, stamp, copyId }: { design: Design; stamp: string; copyId: string }): Promise<{ stamp: string; split: boolean }> {
    const own = await packed(design);
    return this.run(async (entries, designs) => {
      const there = (await result(entries.get(design.id))) as Entry | undefined;
      const kept = there && ((await result(designs.get(design.id))) as Packed | undefined);
      // Another tab that has the same one open is not behind because of that.
      if (there && kept && !wrongVersion(there.version) && writeDesign(unpacked(kept)) === writeDesign(design)) return { stamp: there.stamp, split: false };
      if (there && kept) put(entries, designs, { ...there, id: copyId, copy: true }, { ...kept, id: copyId });
      put(entries, designs, { id: own.id, stamp, changed: Date.now(), title: own.title, version: VERSION, copy: false }, own);
      return { stamp, split: kept !== undefined };
    });
  }

  async remove(id: string): Promise<() => Promise<void>> {
    const [entry, design] = await this.run(async (entries, designs) => {
      const both = [(await result(entries.get(id))) as Entry | undefined, (await result(designs.get(id))) as Packed | undefined] as const;
      entries.delete(id);
      designs.delete(id);
      return both;
    });
    if (!entry || !design) throw new Error(GONE);
    // A tab that has it open may have kept it again, and that one is newer.
    return () => this.run(async (entries, designs) => {
      if (!(await result(entries.get(id)))) put(entries, designs, entry, design);
    });
  }

  /** Keeps what closed pages have left, and then does some work. */
  private async run<T>(work: Work<T>): Promise<T> {
    const database = await (this.opened ??= this.connect());
    // Where there is no room for it, it waits. The designs can still be read and deleted.
    await takeLeft(database).catch(() => undefined);
    return inOneGo(database, work);
  }

  private connect(): Promise<IDBDatabase> {
    const lost = () => {
      this.opened = null;
      this.database = null;
    };
    return new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(ENTRIES, { keyPath: "id" });
        request.result.createObjectStore(DESIGNS);
        request.result.createObjectStore(LEFT, { keyPath: "stamp" });
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onclose = lost;
        // A later version of the designer in another tab waits until this one lets go.
        database.onversionchange = () => {
          database.close();
          lost();
        };
        this.database = database;
        resolve(database);
      };
      request.onerror = () => reject(request.error ?? new Error("The browser gives no reason."));
    }).catch((error: unknown) => {
      lost();
      throw error;
    });
  }
}

/** Does some work with nothing of another tab in between. It counts once the browser has it. */
async function inOneGo<T>(database: IDBDatabase, work: Work<T>): Promise<T> {
  const transaction = database.transaction([ENTRIES, DESIGNS], "readwrite");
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

/** Keeps the designs that closed pages have left. */
async function takeLeft(database: IDBDatabase): Promise<void> {
  const left = (await result(atOnce(database, (all) => all.getAll()))) as Keep[];
  const texts = leftAsText(textKeys(database.name));
  if (!left.length && !texts.size) return;
  await inOneGo(database, async (entries, designs) => {
    // One page can have left a design more than once, as it may stay after all.
    for (const keep of [...left, ...texts.values()].sort((a, b) => a.changed - b.changed)) await take(entries, designs, keep);
  });
  for (const key of texts.keys()) localStorage.removeItem(key);
  if (left.length) atOnce(database, (all) => left.forEach(({ stamp }) => all.delete(stamp)));
}

/** The designs that closed pages have left as text, by their keys. */
function leftAsText(prefix: string): Map<string, Keep> {
  try {
    return new Map(Object.keys(localStorage).filter((key) => key.startsWith(prefix)).map((key) => {
      const keep = JSON.parse(localStorage.getItem(key)!) as Omit<Keep, "known"> & { known: string[] };
      return [key, { ...keep, known: new Set(keep.known) }];
    }));
  } catch {
    // The browser gives no access to it, so nothing was left there either.
    return new Map();
  }
}

const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Asks for something of what closing pages have left, and leaves the rest to the browser. */
function atOnce<T>(database: IDBDatabase, ask: (left: IDBObjectStore) => T): T {
  const transaction = database.transaction(LEFT, "readwrite");
  const asked = ask(transaction.objectStore(LEFT));
  transaction.commit();
  return asked;
}

/** Keeps a design under its own id or, where another tab has written since, as a copy. It tells which. */
async function take(entries: IDBObjectStore, designs: IDBObjectStore, { design, stamp, known, copyId, changed, version }: Keep): Promise<string> {
  const there = (await result(entries.get(design.id))) as Entry | undefined;
  // Two tabs can find the same one that a closed page has left.
  if (there?.stamp === stamp) return design.id;
  const behind = there !== undefined && !known.has(there.stamp);
  const own = behind ? { ...design, id: copyId } : design;
  put(entries, designs, { id: own.id, stamp, changed, title: own.title, version, copy: behind || (there?.copy ?? false) }, own);
  return own.id;
}

function put(entries: IDBObjectStore, designs: IDBObjectStore, entry: Entry, design: Packed): void {
  entries.put(entry);
  designs.put(design, entry.id);
}
