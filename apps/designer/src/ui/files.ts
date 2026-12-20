/** Opens and saves files on this computer, with the browser's file window where it has one. */
interface FileHandle {
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string | Blob): Promise<void>; close(): Promise<void> }>;
}
interface PickerWindow {
  showOpenFilePicker?: (options: object) => Promise<FileHandle[]>;
  showSaveFilePicker?: (options: object) => Promise<FileHandle>;
}

/** A kind of file, as the browser's file window names it. */
export interface FileKind { description: string; accept: Record<string, string[]> }
const DESIGN: FileKind = { description: "Logic Grids design", accept: { "application/json": [".json"] } };
export const PNG: FileKind = { description: "Picture", accept: { "image/png": [".png"] } };
const cancelled = (error: unknown) => error instanceof DOMException && error.name === "AbortError";
/** The browser opens its file window only for a while after a click or a key, and making a large picture can take longer. */
const tooLate = (error: unknown) => error instanceof DOMException && error.name === "SecurityError";

export interface OpenedFile { name: string; text: string; handle?: FileHandle }

/** Lets the person choose a file. Gives null when none is chosen. */
export async function openFile(): Promise<OpenedFile | null> {
  const picker = (window as PickerWindow).showOpenFilePicker;
  if (picker) {
    try {
      const [handle] = await picker({ types: [DESIGN] });
      return handle ? { name: handle.name, text: await (await handle.getFile()).text(), handle } : null;
    } catch (error) {
      if (cancelled(error)) return null;
      throw error;
    }
  }
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  const file = await new Promise<File | null>((resolve) => {
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null));
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
  return file ? { name: file.name, text: await file.text() } : null;
}

/** Writes to the file used before, to a chosen one, or as a download. Gives null when none is chosen. */
export async function saveFile(
  data: string | Blob,
  suggested: string,
  handle?: FileHandle,
  kind: FileKind = DESIGN,
): Promise<{ name: string; handle?: FileHandle } | null> {
  const picker = (window as PickerWindow).showSaveFilePicker;
  if (handle ?? picker) {
    try {
      const target = handle ?? (await picker!({ suggestedName: suggested, types: [kind] }));
      const stream = await target.createWritable();
      await stream.write(data);
      await stream.close();
      return { name: target.name, handle: target };
    } catch (error) {
      if (cancelled(error)) return null;
      if (handle || !tooLate(error)) throw error;
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: Object.keys(kind.accept)[0]! }));
  link.download = suggested;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return { name: suggested };
}

/** A file name from the title, in any script, without the characters that some systems do not allow. */
export function fileName(title: string, ending = ".json"): string {
  const name = title.normalize("NFC").replace(/[\p{Cc}<>:"/\\|?*]+/gu, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "");
  return `${name.slice(0, 80) || "Untitled puzzle"}${ending}`;
}

export type { FileHandle };
