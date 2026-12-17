/** Reads an own property, so nothing inherited from a prototype is ever taken for data. */
export function field(source: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(source, key) ? source[key] : undefined;
}

export function asObject(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${name} must be an object.`);
  }
  return value as Record<string, unknown>;
}

export function readList(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${name} must be a list.`);
  }
  return value;
}

export function readString(value: unknown, name: string): string {
  if (typeof value !== "string") {
    throw new Error(`${name} must be text.`);
  }
  return value;
}

export function readNumber(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${name} must be a number from ${min} to ${max}.`);
  }
  return value;
}

export function readChoice<const Choice extends string>(
  value: unknown,
  name: string,
  choices: readonly Choice[],
): Choice {
  const choice = choices.find((item) => item === value);
  if (choice === undefined) {
    throw new Error(`${name} must be ${choices.map((item) => `"${item}"`).join(" or ")}.`);
  }
  return choice;
}
