import { loadEngine, type Engine } from "./load.ts";

/** One call at a time. `startEngine` waits for the answer before it sends the next one. */
export type Asked = { name: keyof Engine; args: unknown[] };
export type Heard = { said: unknown } | { error: unknown };

const engine = fetch(new URL("../dist/engine.wasm", import.meta.url))
  .then((response) => response.arrayBuffer())
  .then(loadEngine);

self.onmessage = async ({ data: { name, args } }: MessageEvent<Asked>) => {
  const answer = async (): Promise<Heard> => {
    const call = (await engine)[name] as (...args: unknown[]) => unknown;
    return { said: call(...args) };
  };
  self.postMessage(await answer().catch((error: unknown) => ({ error })));
};
