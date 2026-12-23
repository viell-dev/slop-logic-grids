import type { Conditions } from "./conditions.ts";

// Keep validation and copying in one pass so even a very long list can be
// interrupted. Each tuple has fixed arity, each list starts with its length.
// The matching reader lives in model.rs.
export function pack(model: Conditions, poll: () => void, exhausted: () => never): Int32Array {
  let words = new Int32Array(1024);
  let length = 0;
  let context = "conditions";
  function invalid(message: string): never {
    throw new TypeError(`${context}: ${message}`);
  }
  function put(n: number) {
    if ((length & 8191) === 0) poll();
    if (length === words.length) {
      if (length === 1 << 27) exhausted();
      const larger = new Int32Array(length * 2);
      larger.set(words);
      words = larger;
    }
    words[length++] = n;
  }
  function number(n: number, min = -2147483648, max = 2147483647) {
    if (!Number.isInteger(n) || n < min || n > max) invalid(`expected an integer in [${min}, ${max}]`);
    put(n);
  }
  function tuple(values: unknown[], size: number) {
    if (!Array.isArray(values) || values.length !== size) invalid(`expected ${size} entries`);
  }
  function list(values: unknown[]) {
    if (!Array.isArray(values)) invalid("expected an array");
    number(values.length, 0);
  }
  function literal(p: number) {
    if (p === 0) invalid("zero literal");
    number(p, -model.bools, model.bools);
  }
  function literals(values: number[]) {
    list(values);
    for (const p of values) literal(p);
  }
  function integer(i: number) {
    number(i, 0, model.ints.length - 1);
  }
  function comparison(op: string, k: number, guard: number) {
    put(op === "=" ? 0 : op === "<=" ? -1 : op === ">=" ? 1 : invalid("unknown comparison"));
    number(k);
    number(guard, -model.bools, model.bools);
  }
  number(model.bools, 0);
  list(model.ints);
  let variables = model.bools;
  for (const range of model.ints) {
    tuple(range, 2);
    number(range[0]);
    number(range[1], range[0]);
    variables += range[1] - range[0];
  }
  list(model.show);
  for (const p of model.show) number(p, 1, model.bools);
  list(model.rules);
  for (const [i, rule] of model.rules.entries()) {
    context = `rule ${i}`;
    if (!Array.isArray(rule)) invalid("expected a condition");
    switch (rule[0]) {
      case "or":
        tuple(rule, 2);
        put(0);
        literals(rule[1]);
        break;
      case "count":
        tuple(rule, 5);
        put(1);
        literals(rule[1]);
        comparison(rule[2], rule[3], rule[4]);
        break;
      case "sum":
        tuple(rule, 6);
        put(2);
        list(rule[1]);
        for (const term of rule[1]) {
          tuple(term, 2);
          number(term[0]);
          literal(term[1]);
        }
        list(rule[2]);
        for (const term of rule[2]) {
          tuple(term, 2);
          number(term[0]);
          integer(term[1]);
        }
        comparison(rule[3], rule[4], rule[5]);
        break;
      case "is":
        tuple(rule, 4);
        put(3);
        literal(rule[1]);
        integer(rule[2]);
        number(rule[3]);
        break;
      case "different":
        tuple(rule, 2);
        put(4);
        list(rule[1]);
        for (const id of rule[1]) integer(id);
        break;
      case "machine": {
        tuple(rule, 3);
        put(5);
        literals(rule[1]);
        const { next, start, accept } = rule[2];
        list(next);
        for (const pair of next) {
          tuple(pair, 2);
          number(pair[0], -1, next.length - 1);
          number(pair[1], -1, next.length - 1);
        }
        number(start, 0, next.length - 1);
        list(accept);
        for (const state of accept) number(state, 0, next.length - 1);
        break;
      }
      case "connected":
        tuple(rule, 3);
        put(6);
        literals(rule[1]);
        list(rule[2]);
        for (const edge of rule[2]) {
          tuple(edge, 2);
          number(edge[0], 0, rule[1].length - 1);
          number(edge[1], 0, rule[1].length - 1);
        }
        break;
      case "loop":
      case "areas":
      case "totals": {
        const tag = rule[0] === "loop" ? 7 : rule[0] === "areas" ? 8 : 9;
        tuple(rule, tag - 4);
        put(tag);
        number(rule[1], 0);
        if (rule[0] === "loop" && rule[1] >= 2 ** 27) exhausted();
        list(rule[2]);
        for (const edge of rule[2]) {
          tuple(edge, 3);
          number(edge[0], 0, rule[1] - 1);
          number(edge[1], 0, rule[1] - 1);
          literal(edge[2]);
        }
        if (rule[0] === "loop") break;
        if (rule[0] === "totals") {
          tuple(rule[3], rule[1]);
          for (const id of rule[3]) integer(id);
        }
        const targets = rule[0] === "areas" ? rule[3] : rule[4];
        tuple(targets, rule[1]);
        for (const id of targets) {
          if (id === null) put(-1);
          else integer(id);
        }
        break;
      }
      default:
        invalid("unknown condition");
    }
  }
  // Two watch lists and a reason alone cost over 32 bytes per variable.
  if (variables >= 2 ** 25) exhausted();
  return words.subarray(0, length);
}
