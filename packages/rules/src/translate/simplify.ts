import type { Condition, Conditions } from "@logic-grids/solver";
import type { Distinct, Halves, Literal } from "./model.ts";

/**
 * Leaves out the half of a helper's meaning that nothing leans on. A condition leans on "when the helper is true, …"
 * where a true helper helps to satisfy it, and on the other half where a false one does. What the player sees stays the
 * same, because a helper can always be given the value that a left-out half asks for.
 */
export function halve({ rules, show }: Conditions, helpers: ReadonlyMap<Literal, Halves>): Condition[] {
  const owner = new Map<Condition, Literal>();
  for (const [lit, halves] of helpers) for (const half of halves) for (const condition of half) owner.set(condition, lit);
  const kept = new Set<Condition>();
  const wanted = new Set<Literal>();
  const queue: Condition[] = [];
  const lean = (lit: Literal) => {
    if (wanted.has(lit)) return;
    wanted.add(lit);
    queue.push(...(helpers.get(Math.abs(lit))?.[lit > 0 ? 0 : 1] ?? []));
  };
  const keep = (condition: Condition) => {
    if (kept.has(condition)) return;
    kept.add(condition);
    const self = owner.get(condition);
    for (const lit of leansOn(condition)) if (Math.abs(lit) !== self) lean(lit);
  };
  for (const lit of show) { lean(lit); lean(-lit); }
  for (const condition of rules) if (!owner.has(condition)) keep(condition);
  while (queue.length) keep(queue.pop()!);
  return rules.filter((condition) => kept.has(condition));
}

/** The literals that help to satisfy a condition when they are true. */
function leansOn(condition: Condition): Literal[] {
  switch (condition[0]) {
    case "or": return condition[1];
    case "count": {
      const [, list, op, , when] = condition;
      return [...(op === "<=" ? [] : list), ...(op === ">=" ? [] : list.map((lit) => -lit)), ...(when ? [-when] : [])];
    }
    case "sum": {
      const [, list, , op, , when] = condition;
      const up = list.map(([times, lit]) => (times > 0 ? lit : -lit));
      return [...(op === "<=" ? [] : up), ...(op === ">=" ? [] : up.map((lit) => -lit)), ...(when ? [-when] : [])];
    }
    case "is": return [condition[1], -condition[1]];
    case "different": return [];
    case "machine": case "connected": return condition[1].flatMap((lit) => [lit, -lit]);
    case "loop": case "areas": case "totals": return condition[2].flatMap(([, , lit]) => [lit, -lit]);
  }
}

/**
 * Works out what is certain before the search starts, and says the rest more plainly. A helper that must be true
 * disappears from the conditions that wait for it, and numbers get narrower ranges.
 */
export function settle(conditions: Conditions, distincts: readonly Distinct[]): Conditions {
  const ints = conditions.ints.map(([low, high]): [number, number] => [low, high]);
  const certain = new Map<number, boolean>();
  /** Which condition a rewritten one comes from. */
  const origin = new Map<Condition, Condition>();
  let moved = true;
  let clash = false;

  const known = (lit: Literal): boolean | undefined => {
    const value = certain.get(Math.abs(lit));
    return value === undefined ? undefined : value === lit > 0;
  };
  const say = (lit: Literal) => {
    const before = known(lit);
    if (before === false) clash = true;
    if (before !== undefined) return;
    certain.set(Math.abs(lit), lit > 0);
    moved = true;
  };
  const narrow = (int: number, low: number, high: number) => {
    const range = ints[int]!;
    if (low <= range[0] && high >= range[1]) return;
    range[0] = Math.max(range[0], low);
    range[1] = Math.min(range[1], high);
    moved = true;
    if (range[0] > range[1]) clash = true;
  };
  /** Gives what is left of a condition, or null when it holds in any case. */
  const reduce = (condition: Condition): Condition | null => {
    if (condition[0] === "or") {
      const list = condition[1];
      if (list.some((lit) => known(lit) === true)) return null;
      const left = list.filter((lit) => known(lit) === undefined);
      if (left.length === 0) clash = true;
      if (left.length === 1) say(left[0]!);
      return left.length < 2 ? null : left.length === list.length ? condition : ["or", left];
    }
    if (condition[0] === "sum") {
      const [, list, terms, op, to, when] = condition;
      if (when && known(when) === false) return null;
      const guard = when && known(when) ? 0 : when;
      const left = list.filter(([, lit]) => known(lit) === undefined);
      const rest = list.reduce((sum, [times, lit]) => sum - (known(lit) ? times : 0), to);
      let [low, high] = [0, 0];
      for (const [times] of left) { low += Math.min(0, times); high += Math.max(0, times); }
      for (const [times, int] of terms) {
        const [a, b] = ints[int]!;
        low += Math.min(times * a, times * b);
        high += Math.max(times * a, times * b);
      }
      const always = op === "<=" ? high <= rest : op === ">=" ? low >= rest : low === rest && high === rest;
      if (always) return null;
      const never = op === "<=" ? low > rest : op === ">=" ? high < rest : rest < low || rest > high;
      if (never) { if (guard) say(-guard); else clash = true; return null; }
      const [only] = terms;
      if (!guard && !left.length && terms.length === 1 && Math.abs(only![0]) === 1) {
        const [times, int] = only!;
        if (op === "=") narrow(int, rest * times, rest * times);
        else if ((op === "<=") === times > 0) narrow(int, -Infinity, rest * times);
        else narrow(int, rest * times, Infinity);
        return null;
      }
      return left.length === list.length && guard === when ? condition : ["sum", left, terms, op, rest, guard];
    }
    if (condition[0] === "is") {
      const [, lit, int, value] = condition;
      const [low, high] = ints[int]!;
      if (value < low || value > high) { say(-lit); return null; }
      if (low === high) { say(lit); return null; }
      if (known(lit) === true) { narrow(int, value, value); return null; }
      if (known(lit) === false && value === low) { narrow(int, low + 1, high); return null; }
      if (known(lit) === false && value === high) { narrow(int, low, high - 1); return null; }
    }
    return condition;
  };

  let { rules } = conditions;
  while (moved && !clash) {
    moved = false;
    const next: Condition[] = [];
    for (const condition of rules) {
      const left = reduce(condition);
      if (!left) continue;
      if (left !== condition) origin.set(left, origin.get(condition) ?? condition);
      next.push(left);
    }
    rules = next;
  }
  // Conditions that contradict each other stay as they were, and the solver finds that at once.
  if (clash) return conditions;

  // The solver has a rule of its own for numbers that all differ. It takes the place of the counts for every value.
  const replaced = new Set<Condition>();
  const whole = distincts.filter(({ lit }) => lit === 1 || known(lit) === true);
  for (const { says } of whole) for (const condition of says) replaced.add(condition);
  rules = rules.filter((condition) => !replaced.has(origin.get(condition) ?? condition));
  rules = joinSums(rules);
  for (const { ints: list } of whole) rules.push(["different", [...list]]);
  for (const [lit, on] of certain) rules.push(["or", [on ? lit : -lit]]);
  return { ...conditions, ints, rules };
}

/** "At most" and "at least" of the same sum become "is". */
function joinSums(rules: readonly Condition[]): Condition[] {
  const sums = new Map<string, Extract<Condition, [string, unknown, unknown, unknown, unknown, unknown]>>();
  const flipped = { "<=": ">=", ">=": "<=", "=": "=" } as const;
  const out: Condition[] = [];
  for (const condition of rules) {
    if (condition[0] !== "sum") { out.push(condition); continue; }
    const [, list, terms, op, to, when] = condition;
    const flip = (list[0]?.[0] ?? terms[0]?.[0] ?? 1) < 0;
    const same: Extract<Condition, ["sum", ...unknown[]]> = flip
      ? ["sum", list.map(([t, lit]) => [-t, lit]), terms.map(([t, int]) => [-t, int]), flipped[op], -to, when]
      : ["sum", list, terms, op, to, when];
    const key = `${same[1].join(" ")}|${same[2].join(" ")}|${same[4]}|${same[5]}`;
    const other = sums.get(key);
    if (!other) { sums.set(key, same); out.push(same); } else if (other[3] !== same[3]) other[3] = "=";
  }
  return out;
}
