/** Messages between `runEngine` and the engine worker. */

export interface WorkerRequest {
  id: number;
  /** The request serialized as JSON, exactly as the WebAssembly engine reads it. */
  json: string;
}

export type WorkerReply =
  | { id: number; ok: true; json: string }
  | { id: number; ok: false; message: string };
