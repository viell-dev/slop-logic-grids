import type { Answer, Comparison, Condition, Conditions, Link } from "../src/index.ts";

function component(root: number, edges: number[][]): Set<number> {
  const reached = new Set([root]);
  for (const point of reached) {
    for (const edge of edges) {
      if (point === edge[0]) reached.add(edge[1]!);
      if (point === edge[1]) reached.add(edge[0]!);
    }
  }
  return reached;
}

function holds(rule: Condition, { bools, ints }: Answer) {
  function on(p: number) {
    return (bools[Math.abs(p) - 1] === "1") === (p > 0);
  }
  function compare(value: number, op: Comparison, k: number, guard: number) {
    if (guard && !on(guard)) return true;
    return op === "=" ? value === k : op === "<=" ? value <= k : value >= k;
  }
  switch (rule[0]) {
    case "or":
      return rule[1].some(on);
    case "count":
      return compare(rule[1].filter(on).length, rule[2], rule[3], rule[4]);
    case "sum": {
      const bits = rule[1].reduce((s, [w, p]) => s + (on(p) ? w : 0), 0);
      const values = rule[2].reduce((s, [w, i]) => s + w * ints[i]!, 0);
      return compare(bits + values, rule[3], rule[4], rule[5]);
    }
    case "is":
      return on(rule[1]) === (ints[rule[2]] === rule[3]);
    case "different":
      return new Set(rule[1].map((i) => ints[i])).size === rule[1].length;
    case "machine": {
      const { next, start, accept } = rule[2];
      let state = start;
      for (const p of rule[1]) {
        state = next[state]![Number(on(p))]!;
        if (state < 0) return false;
      }
      return accept.includes(state);
    }
    case "connected": {
      const live = rule[1].map(on);
      const edges = rule[2].filter(([a, b]) => live[a] && live[b]);
      return !live.includes(true) || component(live.indexOf(true), edges).size === live.filter(Boolean).length;
    }
    case "loop": {
      const edges = rule[2].filter(([, , p]) => on(p));
      if (!edges.length) return false;
      const group = component(edges[0]![0], edges);
      const ends = edges.flatMap(([a, b]) => [a, b]);
      return ends.every((i) => group.has(i) && ends.filter((j) => j === i).length === 2);
    }
    case "areas":
    case "totals": {
      const open = rule[2].filter(([, , p]) => !on(p));
      const targets = rule[0] === "areas" ? rule[3] : rule[4];
      return targets.every((id, i) => {
        const part = component(i, open);
        if (rule[0] === "areas") {
          if (rule[2].some(([a, b, p]) => on(p) && part.has(a) && part.has(b))) return false;
          return id === null || ints[id] === part.size;
        }
        return id === null || ints[id] === [...part].reduce((s, v) => s + ints[rule[3][v]!]!, 0);
      });
    }
  }
}

export function enumerate(model: Conditions) {
  const valid = new Set<string>();
  const visible = new Set<string>();
  function visit(answer: Answer) {
    const domain = model.ints[answer.ints.length];
    if (domain) {
      for (let i = domain[0]; i <= domain[1]; i++) {
        visit({ bools: answer.bools, ints: [...answer.ints, i] });
      }
    } else if (model.rules.every((r) => holds(r, answer))) {
      valid.add(JSON.stringify(answer));
      visible.add(show(model, answer));
    }
  }
  for (let i = 0; i < 2 ** model.bools; i++) {
    visit({ bools: model.bools ? i.toString(2).padStart(model.bools, "0") : "", ints: [] });
  }
  return { valid, count: Math.min(2, visible.size) };
}

export function show(model: Conditions, answer: Answer) {
  return model.show.map((p) => answer.bools[p - 1]).join("");
}

export function* models(): Generator<Conditions> {
  let seed = 140791;
  function pick(n: number) {
    seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
    return Math.floor(seed / 2 ** 32 * n);
  }
  const literal = () => (1 + pick(4)) * (pick(2) ? 1 : -1);
  const guard = () => pick(2) ? literal() : 0;
  const op = () => (["<=", ">=", "="] as const)[pick(3)]!;
  const target = () => pick(3) ? pick(3) : null;
  const integer = () => pick(3);
  const list = <T>(n: number, f: () => T) => Array.from({ length: n }, f);
  for (let i = 0; i < 1200; i++) {
    const rules: Condition[] = [];
    const size = 1 + pick(6);
    for (let j = 0; j < size; j++) {
      const ps = list(pick(7), literal);
      const edges: Link[] = list(pick(6), () => [pick(4), pick(4), literal()]);
      switch (pick(11)) {
        case 0: rules.push(["or", ps]); break;
        case 1: rules.push(["count", list(pick(16), literal), op(), pick(6), guard()]); break;
        case 2:
          rules.push(["sum", ps.map<[number,number]>((p) => [pick(7) - 3, p]),
            list<[number,number]>(pick(6), () => [pick(7) - 3, integer()]), op(), pick(7) - 3, guard()]);
          break;
        case 3: rules.push(["is", literal(), integer(), pick(6) - 2]); break;
        case 4: rules.push(["different", list(pick(4), integer)]); break;
        case 5:
          rules.push(["machine", ps, {
            next: list(3, () => [pick(4) - 1, pick(4) - 1]), start: pick(3), accept: [pick(3)],
          }]);
          break;
        case 6: {
          const links = edges.filter(([a, b]) => a < ps.length && b < ps.length);
          rules.push(["connected", ps, links.map(([a, b]) => [a, b])]);
          break;
        }
        case 7: rules.push(["loop", 5, edges]); break;
        case 8: rules.push(["sum", list<[number,number]>(12, () => [1, literal()]), [], "=", pick(13), 0]); break;
        default:
          rules.push(["areas", 4, edges, list(4, target)]);
          rules.push(["totals", 4, edges, list(4, integer), list(4, target)]);
      }
    }
    yield {
      bools: 5, show: [1, 2, 3, 4, 5].filter(() => pick(2)), rules,
      ints: list(3, () => {
        const low = pick(5) - 2;
        return [low, low + pick(3)];
      }),
    };
  }
}
