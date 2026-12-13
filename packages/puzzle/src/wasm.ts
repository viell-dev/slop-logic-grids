/**
 * The engine's WebAssembly interface. The module has no imports and exchanges UTF-8 JSON:
 *
 * - `alloc(len) -> ptr` reserves `len` bytes for a request, or returns 0 when it refuses the size;
 * - `run(ptr, len) -> outPtr` consumes that buffer and returns the response's address;
 * - `result_len() -> len` gives the response's length in bytes.
 *
 * The response stays valid until the next call into the module.
 */
interface EngineExports {
  memory: WebAssembly.Memory;
  alloc(len: number): number;
  run(ptr: number, len: number): number;
  result_len(): number;
}

export interface WasmEngine {
  /** Sends one request as JSON text and returns the response JSON text. */
  call(requestJson: string): string;
}

function engineExports(instance: WebAssembly.Instance): EngineExports {
  const { memory, alloc, run, result_len } = instance.exports;
  if (
    !(memory instanceof WebAssembly.Memory) ||
    typeof alloc !== "function" ||
    typeof run !== "function" ||
    typeof result_len !== "function"
  ) {
    throw new Error(
      "The puzzle engine module does not export memory, alloc, run and result_len as expected",
    );
  }
  return {
    memory,
    alloc: alloc as EngineExports["alloc"],
    run: run as EngineExports["run"],
    result_len: result_len as EngineExports["result_len"],
  };
}

/** Compiles (if needed) and instantiates the engine module. */
export async function instantiateEngine(
  source: BufferSource | WebAssembly.Module,
): Promise<WasmEngine> {
  const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
  const imports = WebAssembly.Module.imports(module);
  if (imports.length > 0) {
    const names = imports.map(({ module: from, name }) => `${from}.${name}`).join(", ");
    throw new Error(`The puzzle engine module must not have imports, but it imports ${names}`);
  }
  const exports = engineExports(await WebAssembly.instantiate(module, {}));
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });

  return {
    call(requestJson) {
      const input = encoder.encode(requestJson);
      const ptr = exports.alloc(input.length) >>> 0;
      if (ptr === 0) {
        return JSON.stringify({
          status: "error",
          message: `The engine refused a request of ${input.length} bytes as too large`,
        });
      }
      // Read `memory.buffer` after each call: growing memory replaces the buffer.
      new Uint8Array(exports.memory.buffer, ptr, input.length).set(input);
      const outPtr = exports.run(ptr, input.length) >>> 0;
      const outLen = exports.result_len() >>> 0;
      return decoder.decode(new Uint8Array(exports.memory.buffer, outPtr, outLen));
    },
  };
}
