import { decodeResponse, hintIssue } from "@logic-grids/puzzle";
import type {
  CheckRequest,
  CheckResponse,
  ErrorResponse,
  HintRequest,
  HintResponse,
  Request,
  Response,
  SolveRequest,
  SolveResponse,
} from "@logic-grids/puzzle";
import type { WorkerReply, WorkerRequest } from "./protocol.ts";

export type * from "@logic-grids/puzzle";
export {
  activeCells,
  allDigitGroups,
  ANSWER_MODES,
  answerModeOf,
  areasOf,
  authorHintProblem,
  chainsOf,
  countCells,
  countsOf,
  decodeAnswer,
  decodeDigitPuzzle,
  decodeDocument,
  decodePuzzle,
  differencesOf,
  DIGIT_BOXES,
  DIGIT_PUZZLE_VERSION,
  DIGIT_PUZZLE_VERSIONS,
  DIGIT_SIZES,
  digitGroupsOf,
  digitShadingOf,
  DOCUMENT_VERSIONS,
  formatAnswer,
  formatDigitPuzzle,
  formatDocument,
  formatPuzzle,
  HINT_TECHNIQUES,
  hintIssue,
  HINTS_UNAVAILABLE_WITH_SHADING,
  internalEdges,
  isDigitPuzzle,
  LEGACY_MAX_DIMENSION,
  MAX_AUTHOR_HINT_LENGTH,
  MAX_AUTHOR_HINTS,
  MAX_CHAINS,
  MAX_COUNT,
  MAX_COUNTS,
  MAX_DIFFERENCE,
  MAX_DIGIT,
  MAX_DIGIT_GROUPS,
  MAX_DIMENSION,
  MAX_INKS,
  MAX_PATH_CELLS,
  MAX_REGION_SIZE,
  MAX_RUN_LENGTH,
  MAX_RUNS_PER_LINE,
  MAX_TILES,
  MAX_TITLE_LENGTH,
  MIN_DIGIT_GROUP_CELLS,
  MIN_PATH_CELLS,
  NO_HINT_REASONS,
  parseRuleJson,
  PUZZLE_VERSION,
  PUZZLE_VERSIONS,
  regionShapeOf,
  relationsOf,
  reviewRuleProposal,
  runsOf,
  shapesOf,
  TILE_BACKGROUND,
  TILE_KINDS,
  tileRunsOf,
} from "@logic-grids/puzzle";

const createWorker = (): Worker =>
  new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "puzzle-engine" });

/** A worker that finished its last request and can take the next one. */
let idleWorker: Worker | undefined;
let nextId = 1;

const statusesFor: Record<Request["op"], ReadonlySet<Response["status"]>> = {
  solve: new Set(["none", "unique", "multiple", "inconclusive", "error"]),
  check: new Set(["valid", "invalid", "error"]),
  hint: new Set(["hint", "no-hint", "error"]),
};

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("The engine request was aborted", "AbortError");
}

/**
 * Runs one engine request in a background worker.
 *
 * Resolves with the engine's response, including `{ status: "error" }` for a malformed request.
 * Rejects with `signal.reason` (normally a `DOMException` named `AbortError`) when `signal` aborts
 * first; the worker running the request is terminated, so its result can never arrive. Rejects with
 * an `Error` when the engine cannot load or fails unexpectedly. Every call settles exactly once.
 *
 * Concurrent calls run in separate workers. Abort superseded requests to stop their search.
 */
export function runEngine(
  request: SolveRequest,
  signal?: AbortSignal,
): Promise<SolveResponse | ErrorResponse>;
export function runEngine(
  request: CheckRequest,
  signal?: AbortSignal,
): Promise<CheckResponse | ErrorResponse>;
export function runEngine(
  request: HintRequest,
  signal?: AbortSignal,
): Promise<HintResponse | ErrorResponse>;
export function runEngine(request: Request, signal?: AbortSignal): Promise<Response>;
export function runEngine(request: Request, signal?: AbortSignal): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortReason(signal));
      return;
    }

    let message: WorkerRequest;
    try {
      // Serializing here also accepts reactive proxies, which `postMessage` cannot clone.
      message = { id: nextId++, json: JSON.stringify(request) };
    } catch (error) {
      reject(error);
      return;
    }

    const worker = idleWorker ?? createWorker();
    idleWorker = undefined;

    const settle = (reusable: boolean): void => {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      worker.removeEventListener("messageerror", onMessageError);
      signal?.removeEventListener("abort", onAbort);
      if (reusable && idleWorker === undefined) {
        idleWorker = worker;
      } else {
        worker.terminate();
      }
    };

    function onMessage(event: MessageEvent<WorkerReply>): void {
      const reply = event.data;
      if (reply.id !== message.id) return;
      if (!reply.ok) {
        settle(false);
        reject(new Error(reply.message));
        return;
      }
      let response: Response;
      try {
        response = decodeResponse(JSON.parse(reply.json));
        if (!statusesFor[request.op].has(response.status)) {
          throw new Error(`A ${request.op} request cannot have the status "${response.status}"`);
        }
        if (request.op === "hint" && response.status === "hint") {
          // Compare with the board as sent: the caller's object may have changed since.
          const issue = hintIssue(JSON.parse(message.json) as HintRequest, response);
          if (issue !== undefined) throw new Error(issue);
        }
      } catch (error) {
        settle(false);
        reject(
          new Error(
            `The puzzle engine sent an unexpected response: ${error instanceof Error ? error.message : String(error)}`,
            { cause: error },
          ),
        );
        return;
      }
      settle(true);
      resolve(response);
    }

    function onError(event: Event): void {
      event.preventDefault();
      settle(false);
      const text = (event as Partial<ErrorEvent>).message;
      const detail = typeof text === "string" && text !== "" ? `: ${text}` : "";
      reject(new Error(`The puzzle engine worker failed${detail}`));
    }

    function onMessageError(): void {
      settle(false);
      reject(new Error("The puzzle engine worker sent a message that could not be read"));
    }

    function onAbort(): void {
      settle(false);
      reject(abortReason(signal!));
    }

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.addEventListener("messageerror", onMessageError);
    signal?.addEventListener("abort", onAbort, { once: true });
    worker.postMessage(message);
  });
}

/** Terminates the idle worker, if any. Running requests are unaffected; abort them to stop them. */
export function disposeEngine(): void {
  idleWorker?.terminate();
  idleWorker = undefined;
}
