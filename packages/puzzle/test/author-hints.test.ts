import { describe, expect, it } from "vitest";
import {
  accepted,
  authorHintCases,
  digitGroupCases,
  digitRunCases,
  digits,
  modes,
  puzzleFiles,
  readFixtureText,
  tiles,
} from "./fixtures.ts";
import {
  authorHintProblem,
  DIGIT_PUZZLE_VERSIONS,
  decodeDigitPuzzle,
  decodeDocument,
  decodePuzzle,
  decodeRequest,
  DOCUMENT_VERSIONS,
  formatDocument,
  isDigitPuzzle,
  MAX_AUTHOR_HINT_LENGTH,
  MAX_AUTHOR_HINTS,
  type DigitPuzzle,
  type PuzzleDocument,
} from "../src/index.ts";

const c = (...points: number[]): string => String.fromCodePoint(...points);
const lone = (unit: number): string => String.fromCharCode(unit);

/** The code points with the Unicode `White_Space` property, from PropList.txt. */
const WHITE_SPACE = [
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004,
  0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
];
const BOM = 0xfeff;

/** The `version N with two hints` case for each version: a small valid puzzle with two hints. */
const withHints = (version: number): Record<string, unknown> => {
  const entry = authorHintCases.find((candidate) => candidate.name === `version ${version} with two hints`);
  if (!entry) throw new Error(`No hinted puzzle of version ${version}`);
  return structuredClone(entry.puzzle);
};

/** The same puzzle without its hints. */
const withoutHints = (version: number): Record<string, unknown> => {
  const { authorHints: _, ...rest } = withHints(version);
  return rest;
};

/** The puzzle with `hints` as its `authorHints`, placed after the title. */
const hinted = (version: number, hints: unknown): Record<string, unknown> => ({
  ...withHints(version),
  authorHints: hints,
});

/** The decoder for the puzzle's own family, which must agree with `decodeDocument`. */
const familyDecoder = (input: Record<string, unknown>): ((input: unknown) => PuzzleDocument) =>
  (DIGIT_PUZZLE_VERSIONS as readonly unknown[]).includes(input.version) ? decodeDigitPuzzle : decodePuzzle;

const problemsOf = (decode: () => unknown): string => {
  try {
    decode();
  } catch (error) {
    return (error as Error).message;
  }
  return "";
};

/** A board answer the request schema accepts for the puzzle: its family's empty answer. */
const emptyAnswer = (document: PuzzleDocument) =>
  isDigitPuzzle(document) ? { colors: [], edges: [], digits: [] } : { colors: [], edges: [] };

const hasShading = (document: PuzzleDocument): boolean =>
  document.version === 13 && document.rules.shading !== null;

describe("authorHintProblem", () => {
  it("exports the limits", () => {
    expect(MAX_AUTHOR_HINTS).toBe(16);
    expect(MAX_AUTHOR_HINT_LENGTH).toBe(500);
  });

  it("accepts 1 to 500 Unicode scalar values with something other than whitespace", () => {
    for (const text of [
      "?",
      "x".repeat(500),
      c(0x1f600).repeat(500),
      `e${c(0x301)}`.repeat(250),
      "  padded  ",
      "line one\nline two",
      `${c(BOM)}A`,
      c(0x200b),
      c(0x180e),
      c(0),
      "<script>alert(1)</script>",
    ]) {
      expect(authorHintProblem(text), JSON.stringify(text)).toBeNull();
    }
  });

  it("counts Unicode scalar values, not UTF-16 code units or graphemes", () => {
    expect(authorHintProblem(c(0x1f600).repeat(501))).toBe("The hint is longer than 500 characters");
    expect(authorHintProblem(`${`e${c(0x301)}`.repeat(250)}e`)).toBe(
      "The hint is longer than 500 characters",
    );
    expect(authorHintProblem("x".repeat(501))).toBe("The hint is longer than 500 characters");
  });

  it("refuses empty text", () => {
    expect(authorHintProblem("")).toBe("The hint is empty");
  });

  it("refuses text made only of White_Space and byte order marks, but not either beside text", () => {
    for (const point of [...WHITE_SPACE, BOM]) {
      const name = `U+${point.toString(16).toUpperCase().padStart(4, "0")}`;
      expect(authorHintProblem(c(point)), name).toBe("The hint contains only whitespace");
      expect(authorHintProblem(c(point, point, 0x20)), name).toBe("The hint contains only whitespace");
      expect(authorHintProblem(c(point) + "x" + c(point)), name).toBeNull();
    }
    expect(authorHintProblem(c(...WHITE_SPACE, BOM))).toBe("The hint contains only whitespace");
  });

  it("treats every other code point as visible", () => {
    const blank = new Set([...WHITE_SPACE, BOM]);
    const wrong: string[] = [];
    for (let point = 0; point <= 0x10ffff; point++) {
      if (point >= 0xd800 && point <= 0xdfff) continue;
      if ((authorHintProblem(c(point)) === null) === blank.has(point)) wrong.push(point.toString(16));
    }
    expect(wrong).toEqual([]);
  });

  it("refuses unpaired surrogates anywhere", () => {
    for (const text of [
      lone(0xd800),
      lone(0xdfff),
      `Fine${lone(0xd83d)}`,
      `${lone(0xde00)}${lone(0xd83d)}`,
      `${c(0x1f600)}${lone(0xdc00)} text`,
    ]) {
      expect(authorHintProblem(text)).toBe("The hint contains an unpaired surrogate");
    }
  });
});

describe("the shared author hint fixture", () => {
  it("covers every version, both outcomes, and has unique names", () => {
    const versions = new Set(authorHintCases.map(({ puzzle }) => puzzle.version));
    expect([...versions].sort((a, b) => Number(a) - Number(b))).toEqual([...DOCUMENT_VERSIONS]);
    for (const outcome of [true, false]) {
      const covered = new Set(
        authorHintCases.filter(({ valid }) => valid === outcome).map(({ puzzle }) => puzzle.version),
      );
      expect(covered.size, `valid: ${outcome}`).toBe(DOCUMENT_VERSIONS.length);
    }
    expect(new Set(authorHintCases.map(({ name }) => name)).size).toBe(authorHintCases.length);
    expect(readFixtureText("author-hints.json").isWellFormed()).toBe(true);
  });

  it.each(authorHintCases)("decodes $name with every decoder that reads its version", (entry) => {
    const { puzzle, valid } = entry;
    const problems = problemsOf(() => decodeDocument(puzzle));
    expect(problems === "", problems).toBe(valid);
    expect(problemsOf(() => familyDecoder(puzzle)(puzzle))).toBe(problems);
    const solve = problemsOf(() => decodeRequest({ op: "solve", puzzle }));
    expect(solve === "", solve).toBe(valid);
    if (!valid) return;

    const document = decodeDocument(puzzle);
    expect(document.authorHints).toEqual(puzzle.authorHints);
    expect(document.version).toBe(puzzle.version);
    const check = decodeRequest({ op: "check", puzzle, answer: emptyAnswer(document) });
    expect(check.puzzle).toEqual(document);
    if (isDigitPuzzle(document) && !hasShading(document)) {
      expect(decodeRequest({ op: "hint", puzzle, entries: [] }).puzzle).toEqual(document);
    }
  });

  it.each(authorHintCases.filter(({ valid }) => valid))("round trips $name exactly", ({ puzzle }) => {
    const document = decodeDocument(puzzle);
    const text = formatDocument(document);
    expect(JSON.parse(text)).toEqual(puzzle);
    const again = decodeDocument(JSON.parse(text));
    expect(again).toEqual(document);
    expect(formatDocument(again)).toBe(text);
  });
});

describe("written hints in every version", () => {
  it.each([...DOCUMENT_VERSIONS])("version %i writes the hints after the title, one per line", (version) => {
    const plain = formatDocument(decodeDocument(withoutHints(version)));
    const text = formatDocument(decodeDocument(withHints(version)));
    const hints = withHints(version).authorHints as string[];
    const lines = text.split("\n");
    expect(lines[2]).toMatch(/^ {2}"title": /);
    expect(lines.slice(3, 5 + hints.length)).toEqual([
      '  "authorHints": [',
      ...hints.map((hint, index) => `    ${JSON.stringify(hint)}${index < hints.length - 1 ? "," : ""}`),
      "  ],",
    ]);
    // Removing the hint block leaves exactly the text of the same puzzle without hints.
    expect([...lines.slice(0, 3), ...lines.slice(5 + hints.length)].join("\n")).toBe(plain);
    expect(JSON.parse(text).version).toBe(version);
  });

  it.each([...DOCUMENT_VERSIONS])("version %i omits the field when there are no hints", (version) => {
    const document = decodeDocument(withoutHints(version));
    expect("authorHints" in document).toBe(false);
    expect(document.version).toBe(version);
    const text = formatDocument(document);
    expect(text).not.toContain("authorHints");
    expect(formatDocument({ ...document, authorHints: [] })).toBe(text);
    expect(formatDocument({ ...document, authorHints: undefined })).toBe(text);
  });

  it.each([...DOCUMENT_VERSIONS])("version %i keeps hints literally and in order", (version) => {
    const hints = [
      "  leading and trailing  ",
      "same",
      "same",
      "Windows\r\nline\tbreaks\n",
      `${c(BOM)}${c(0x3000)}wide`,
      '<img src=x onerror="alert(1)"> & \\ "',
      c(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467),
    ];
    const input = hinted(version, hints);
    const document = decodeDocument(input);
    expect(document.authorHints).toEqual(hints);
    expect(document.authorHints).not.toBe(input.authorHints);
    const reread = decodeDocument(JSON.parse(formatDocument(document)));
    expect(reread.authorHints).toEqual(hints);
  });

  it.each([...DOCUMENT_VERSIONS])("version %i accepts the limits", (version) => {
    const longest = Array.from({ length: MAX_AUTHOR_HINTS }, (_, index) =>
      c(0x1f600 + index).repeat(MAX_AUTHOR_HINT_LENGTH),
    );
    for (const hints of [["x"], longest]) {
      const document = decodeDocument(hinted(version, hints));
      expect(document.authorHints).toEqual(hints);
      expect(decodeDocument(JSON.parse(formatDocument(document)))).toEqual(document);
    }
  });

  const failures: Array<[string, unknown, string]> = [
    ["an empty list", [], "- authorHints: Expected at least one hint; omit authorHints when there are none"],
    [
      "17 hints",
      Array.from({ length: 17 }, (_, index) => `Hint ${index}`),
      "- authorHints: Expected at most 16 hints, but found 17",
    ],
    ["an empty hint", ["Fine", ""], "- authorHints[1]: The hint is empty"],
    ["501 characters", ["ok", "ok", "x".repeat(501)], "- authorHints[2]: The hint is longer than 500 characters"],
    ["only whitespace", [`${c(0x85)}${c(BOM)} `], "- authorHints[0]: The hint contains only whitespace"],
    ["a lone high surrogate", ["Fine", `Hint ${lone(0xd800)}`], "- authorHints[1]: The hint contains an unpaired surrogate"],
    ["a lone low surrogate", [lone(0xdc00)], "- authorHints[0]: The hint contains an unpaired surrogate"],
    ["a number", ["Fine", "Fine", "Fine", 3], "- authorHints[3]: Expected string"],
    ["null in the list", [null], "- authorHints[0]: Expected string"],
    ["null", null, "- authorHints: Expected array"],
    ["a string", "Hint", "- authorHints: Expected array"],
    ["undefined", undefined, "- authorHints: Expected array"],
  ];

  it.each([...DOCUMENT_VERSIONS])("version %i refuses malformed hints with their index", (version) => {
    for (const [name, hints, problem] of failures) {
      const input = hinted(version, hints);
      const message = problemsOf(() => decodeDocument(input));
      expect(message, name).toBe(`Invalid puzzle:\n${problem}`);
      expect(problemsOf(() => familyDecoder(input)(input)), name).toBe(message);
      expect(problemsOf(() => decodeRequest({ op: "solve", puzzle: input })), name).toContain(
        problem.replace("- authorHints", "- puzzle.authorHints"),
      );
    }
  });

  it.each([...DOCUMENT_VERSIONS])("version %i reports every bad hint at once", (version) => {
    const message = problemsOf(() => decodeDocument(hinted(version, ["", "fine", " ", "x".repeat(501)])));
    expect(message).toBe(
      [
        "Invalid puzzle:",
        "- authorHints[0]: The hint is empty",
        "- authorHints[2]: The hint contains only whitespace",
        "- authorHints[3]: The hint is longer than 500 characters",
      ].join("\n"),
    );
  });

  it.each([...DOCUMENT_VERSIONS])("version %i refuses other names and places for hints", (version) => {
    for (const key of ["authorHint", "hints", "AuthorHints"]) {
      const { authorHints, ...rest } = withHints(version);
      expect(problemsOf(() => decodeDocument({ ...rest, [key]: authorHints }))).toBe(
        `Invalid puzzle:\n- ${key}: Expected no excess property`,
      );
    }
    const nested = withoutHints(version);
    nested.rules = { ...(nested.rules as object), authorHints: ["In the rules"] };
    expect(problemsOf(() => decodeDocument(nested))).toBe(
      "Invalid puzzle:\n- rules.authorHints: Expected no excess property",
    );
  });

  it("keeps hints in check and hint requests", () => {
    const hints = ["First", "first", " Second "];
    const color = hinted(2, hints);
    const check = decodeRequest({ op: "check", puzzle: color, answer: { colors: [], edges: [] } });
    expect(check.puzzle.authorHints).toEqual(hints);
    const digit = hinted(12, hints);
    const request = decodeRequest({ op: "hint", puzzle: digit, entries: [], limit: 10 });
    expect(request.puzzle.authorHints).toEqual(hints);
    expect(problemsOf(() => decodeRequest({ op: "hint", puzzle: hinted(12, [""]), entries: [] }))).toContain(
      "- puzzle.authorHints[0]: The hint is empty",
    );
  });
});

describe("files without written hints", () => {
  it.each(puzzleFiles)("%s keeps its exact canonical text", (name) => {
    const text = readFixtureText(name);
    const document = decodeDocument(JSON.parse(text));
    expect("authorHints" in document).toBe(false);
    expect(formatDocument(document)).toBe(text);
  });

  it("decode and format without the field in every older fixture", () => {
    const documents: unknown[] = [
      ...accepted.map(({ input }) => input),
      ...[...modes, ...tiles].map(({ puzzle }) => puzzle),
      ...[...digits, ...digitGroupCases, ...digitRunCases].map(({ puzzle }) => puzzle as DigitPuzzle),
    ];
    for (const input of documents) {
      const document = decodeDocument(input);
      expect("authorHints" in document).toBe(false);
      const text = formatDocument(document);
      expect(text).not.toContain("authorHints");
      expect(decodeDocument(JSON.parse(text))).toEqual(document);
    }
  });
});
