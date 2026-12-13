/**
 * Read a proposal, plan or base file without silently dropping instructions. JSON.parse checks
 * the grammar, but keeps only the last copy of a repeated key. Check keys in the original text
 * before using the result. A quoted string is one token even when it contains braces or quotes.
 */
export function parseRuleJson(text: string): unknown {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // Syntax errors from some runtimes include excerpts of the input.
    throw new Error("The file is not valid JSON.");
  }
  const keys: Set<string>[] = [];
  for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}[\]]/gu)) {
    const part = token[0];
    if (part === "{" || part === "[") {
      if (keys.length >= 64) throw new Error("The file has more than 64 levels of nesting.");
      keys.push(new Set());
    } else if (part === "}" || part === "]") {
      keys.pop();
    } else if (token[1]) {
      // Compare decoded names so that "\u006fp" and "op" count as the same key.
      const name = JSON.parse(part.slice(0, -1)) as string;
      const object = keys.at(-1)!;
      if (object.has(name)) {
        const before = text.slice(0, token.index);
        const line = before.split("\n").length;
        const column = before.length - before.lastIndexOf("\n");
        const key = JSON.stringify(name).slice(0, 60);
        throw new Error(`Repeated key ${key} at line ${line}, column ${column}.`);
      }
      object.add(name);
    }
  }
  return value;
}
