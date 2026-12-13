import { expect, type Page } from "@playwright/test";

/** A request the page sent to the engine worker and what became of it. */
interface EngineEntry {
  id: number;
  op: string;
  answer: unknown;
  /** `dropped` means the worker was stopped first, so no reply can arrive. */
  state: "pending" | "replied" | "dropped";
  status: string | null;
}

interface EngineControl {
  entries: EngineEntry[];
  hold: boolean;
  release(): void;
}

/**
 * Records every engine request and its fate. While `hold` is set, requests wait in the page until
 * `release()`, which lets a test edit the marks while a check is still outstanding.
 */
export async function watchEngine(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const entries: EngineEntry[] = [];
    const held: (() => void)[] = [];
    const stopped = new WeakSet<Worker>();
    const listening = new WeakSet<Worker>();
    const owned = new Map<Worker, EngineEntry[]>();
    const control: EngineControl = {
      entries,
      hold: false,
      release: () => {
        for (const send of held.splice(0)) send();
      },
    };
    Object.assign(window, { __engine: control });
    const post = Worker.prototype.postMessage;
    const terminate = Worker.prototype.terminate;
    Worker.prototype.terminate = function (this: Worker): void {
      stopped.add(this);
      for (const entry of owned.get(this) ?? []) if (entry.state === "pending") entry.state = "dropped";
      terminate.call(this);
    };
    Worker.prototype.postMessage = function (this: Worker, message: unknown, ...rest: unknown[]): void {
      const data = message as { id?: unknown; json?: unknown } | null;
      if (typeof data?.id !== "number" || typeof data.json !== "string") {
        Reflect.apply(post, this, [message, ...rest]);
        return;
      }
      const request = JSON.parse(data.json) as { op: string; answer?: unknown };
      const entry: EngineEntry = { id: data.id, op: request.op, answer: request.answer ?? null, state: "pending", status: null };
      entries.push(entry);
      owned.set(this, [...(owned.get(this) ?? []), entry]);
      if (!listening.has(this)) {
        listening.add(this);
        this.addEventListener("message", (event: MessageEvent<{ id: number; ok: boolean; json?: string }>) => {
          const answered = entries.find((item) => item.id === event.data.id);
          if (answered === undefined) return;
          answered.state = "replied";
          answered.status =
            event.data.ok && typeof event.data.json === "string"
              ? (JSON.parse(event.data.json) as { status: string }).status
              : "failed";
        });
      }
      const send = (): void => {
        if (stopped.has(this)) entry.state = "dropped";
        else Reflect.apply(post, this, [message, ...rest]);
      };
      if (control.hold) held.push(send);
      else send();
    } as Worker["postMessage"];
  });
}

export function engineLog(page: Page): Promise<EngineEntry[]> {
  return page.evaluate(() =>
    (window as unknown as { __engine: EngineControl }).__engine.entries.map((entry) => ({ ...entry })),
  );
}

/** The engine requests once every one has been answered or abandoned. */
export async function settledLog(page: Page): Promise<EngineEntry[]> {
  await expect
    .poll(async () => (await engineLog(page)).filter((entry) => entry.state === "pending").length, { timeout: 20_000 })
    .toBe(0);
  return engineLog(page);
}

export async function checks(page: Page): Promise<EngineEntry[]> {
  return (await settledLog(page)).filter((entry) => entry.op === "check");
}

export async function lastCheck(page: Page): Promise<EngineEntry> {
  const all = await checks(page);
  const last = all.at(-1);
  if (last === undefined) throw new Error("No check was sent to the engine");
  return last;
}

export async function holdEngine(page: Page, hold: boolean): Promise<void> {
  await page.evaluate((value) => {
    const control = (window as unknown as { __engine: EngineControl }).__engine;
    control.hold = value;
    if (!value) control.release();
  }, hold);
}
