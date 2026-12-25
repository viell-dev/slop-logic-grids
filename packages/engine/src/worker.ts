import { loadEngine, type Engine } from "./load.ts";

/** One call at a time. `startEngine` waits for the answer before it sends the next one. */
export type Asked = { name: keyof Engine; args: unknown[] };
export type Heard = { soFar: unknown } | { said: unknown } | { error: unknown };

const engine = fetch(new URL("../dist/engine.wasm", import.meta.url))
  .then((response) => response.arrayBuffer())
  .then(loadEngine);

self.onmessage = async ({ data: { name, args } }: MessageEvent<Asked>) => {
  const tell = (heard: Heard) => self.postMessage(heard);
  const answer = async (): Promise<Heard> => {
    const call = (await engine)[name] as (...args: unknown[]) => unknown;
    // Only a call that has something to tell on its way looks at the last one.
    return { said: call(...args, (soFar: unknown) => tell({ soFar })) };
  };
  tell(await answer().catch((error: unknown) => ({ error })));
};
