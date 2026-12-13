import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import multiple from "../../../../fixtures/multiple.json";
import type { WorkerReply, WorkerRequest } from "./protocol.ts";
import { decodePuzzle, disposeEngine, runEngine, type Request } from "./index.ts";

/** Stands in for the browser worker; the test decides when and how it replies. */
class FakeWorker extends EventTarget {
  static instances: FakeWorker[] = [];
  received: WorkerRequest[] = [];
  terminated = false;

  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    super();
    FakeWorker.instances.push(this);
  }

  postMessage(message: WorkerRequest): void {
    this.received.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  reply(reply: WorkerReply): void {
    if (!this.terminated) this.dispatchEvent(new MessageEvent("message", { data: reply }));
  }

  replyJson(value: unknown): void {
    this.reply({ id: this.received.at(-1)!.id, ok: true, json: JSON.stringify(value) });
  }
}

const solve: Request = { op: "solve", puzzle: decodePuzzle(multiple) };
const check: Request = {
  op: "check",
  puzzle: decodePuzzle(multiple),
  answer: { colors: [], edges: [] },
};
const lastWorker = (): FakeWorker => FakeWorker.instances.at(-1)!;

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal("Worker", FakeWorker);
});

afterEach(() => {
  disposeEngine();
  vi.unstubAllGlobals();
});

describe("runEngine", () => {
  it("starts a module worker and sends the request as JSON", async () => {
    const result = runEngine(solve);
    const worker = lastWorker();
    expect(worker.options.type).toBe("module");
    expect(JSON.parse(worker.received[0]!.json)).toEqual(solve);
    worker.replyJson({ status: "none", solutions: [] });
    await expect(result).resolves.toEqual({ status: "none", solutions: [] });
    expect(worker.terminated).toBe(false);
  });

  it("reuses an idle worker", async () => {
    const first = runEngine(solve);
    lastWorker().replyJson({ status: "none", solutions: [] });
    await first;
    const second = runEngine(check);
    expect(FakeWorker.instances).toHaveLength(1);
    lastWorker().replyJson({ status: "valid" });
    await expect(second).resolves.toEqual({ status: "valid" });
  });

  it("runs concurrent requests in separate workers", async () => {
    const first = runEngine(solve);
    const second = runEngine(check);
    expect(FakeWorker.instances).toHaveLength(2);
    FakeWorker.instances[1]!.replyJson({ status: "invalid", message: "No" });
    FakeWorker.instances[0]!.replyJson({ status: "error", message: "Bad" });
    await expect(second).resolves.toEqual({ status: "invalid", message: "No" });
    await expect(first).resolves.toEqual({ status: "error", message: "Bad" });
  });

  it("rejects at once without a worker when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(runEngine(solve, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it("terminates the worker on abort and ignores its late reply", async () => {
    const controller = new AbortController();
    const result = runEngine(solve, controller.signal);
    const worker = lastWorker();
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(worker.terminated).toBe(true);

    const fresh = runEngine(solve);
    expect(lastWorker()).not.toBe(worker);
    lastWorker().replyJson({ status: "none", solutions: [] });
    await expect(fresh).resolves.toEqual({ status: "none", solutions: [] });
  });

  it("rejects with the abort reason the caller supplied", async () => {
    const controller = new AbortController();
    const result = runEngine(solve, controller.signal);
    const reason = new Error("superseded");
    controller.abort(reason);
    await expect(result).rejects.toBe(reason);
  });

  it("does not reject a settled request when aborted later", async () => {
    const controller = new AbortController();
    const result = runEngine(solve, controller.signal);
    lastWorker().replyJson({ status: "none", solutions: [] });
    await expect(result).resolves.toMatchObject({ status: "none" });
    controller.abort();
    expect(lastWorker().terminated).toBe(false);
  });

  it("ignores replies to other requests", async () => {
    const result = runEngine(solve);
    const worker = lastWorker();
    worker.reply({ id: -1, ok: true, json: JSON.stringify({ status: "unique", solutions: [] }) });
    worker.replyJson({ status: "none", solutions: [] });
    await expect(result).resolves.toEqual({ status: "none", solutions: [] });
  });

  it("rejects and discards the worker when the engine fails", async () => {
    const result = runEngine(solve);
    const worker = lastWorker();
    worker.reply({ id: worker.received[0]!.id, ok: false, message: "The puzzle engine failed: trap" });
    await expect(result).rejects.toThrow("The puzzle engine failed: trap");
    expect(worker.terminated).toBe(true);
  });

  it("rejects when the worker cannot start", async () => {
    const result = runEngine(solve);
    const worker = lastWorker();
    worker.dispatchEvent(new Event("error", { cancelable: true }));
    await expect(result).rejects.toThrow("The puzzle engine worker failed");
    expect(worker.terminated).toBe(true);
  });

  it("rejects a response that breaks the contract", async () => {
    const result = runEngine(check);
    lastWorker().replyJson({ status: "unique", solutions: [] });
    await expect(result).rejects.toThrow(/unexpected response/);
    expect(lastWorker().terminated).toBe(true);

    const wrongOp = runEngine(check);
    lastWorker().replyJson({ status: "none", solutions: [] });
    await expect(wrongOp).rejects.toThrow(/cannot have the status "none"/);
  });
});
