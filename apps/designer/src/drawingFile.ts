import { asObject, field, readString } from "./jsonFields";

export const FORMAT = "logic-grids-design";
export const FORMAT_VERSION = 3;

type Details = { title: string; rules: string };
type Fields = Record<string, unknown>;

/** A geometry owns both the grid description and the marks on it. The envelope never
 * interprets coordinate counts, face addresses, edge directions or drawing layers.
 */
export type GridCodec<Kind extends string, Content extends object> = {
  readonly kind: Kind;
  read(grid: Fields, start: unknown, end: unknown): Content;
  write(content: Content): { grid: { kind: Kind }; start: unknown; end: unknown };
};

function details(source: Fields): Details {
  return {
    title: readString(field(source, "title"), "title"),
    rules: readString(field(source, "rules"), "rules"),
  };
}

/** Only trusted readers supplied by the editor can be selected by the file. */
export function readFile<Content extends object>(
  raw: string,
  codecs: readonly GridCodec<string, Content>[],
  legacy?: (file: Fields, version: 1 | 2) => Content,
): Details & Content {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("The file is not valid JSON.");
  }
  const file = asObject(value, "The file");
  if (field(file, "format") !== FORMAT) {
    throw new Error("The file is not a Logic Grids design.");
  }
  const version = field(file, "version");
  if (legacy && (version === 1 || version === 2)) return { ...details(file), ...legacy(file, version) };
  if (version !== FORMAT_VERSION) {
    const expected = legacy ? `1 to ${FORMAT_VERSION}` : FORMAT_VERSION;
    throw new Error(`Unsupported design version; expected ${expected}.`);
  }
  const info = details(file);
  const grid = asObject(field(file, "grid"), "grid");
  const kind = field(grid, "kind");
  const codec = codecs.find((candidate) => candidate.kind === kind);
  if (!codec) {
    const known = codecs.map((candidate) => `"${candidate.kind}"`).join(", ");
    throw new Error(`Unsupported grid kind; expected ${known}.`);
  }
  return { ...info, ...codec.read(grid, field(file, "start"), field(file, "end")) };
}

export function writeFile<Content extends object>(doc: Details & Content, codec: GridCodec<string, Content>): string {
  const file = {
    format: FORMAT,
    version: FORMAT_VERSION,
    ...details(asObject(doc, "The design")),
    ...codec.write(doc),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}
