/** Changes of a rule in its own words, part by part. The way to a part is the same as in what the engine says about it. */
import type { Path } from "@logic-grids/engine";
import type { OwnRule, Tree } from "../document/design";

/** For which places the rule is said. */
const EACH = "each";

function changed(tree: Tree, [step, ...rest]: Path, part: Tree): Tree {
  if (step === undefined) return part;
  const list = Array.isArray(tree) ? tree : [];
  const at = Number(step);
  return Array.from({ length: Math.max(list.length, at + 1) }, (_, i) => (i === at ? changed(list[i] ?? null, rest, part) : list[i] ?? null));
}

/** Puts something into the place of a part, or of a gap. */
export function put(rule: OwnRule, [root, ...path]: Path, part: Tree): OwnRule {
  if (root !== EACH) return { ...rule, must: changed(rule.must, path, part) };
  const each = changed(rule.each ?? null, path, part);
  return Array.isArray(each) ? { ...rule, each: each as OwnRule["each"] } : withoutEach(rule);
}

/** Without its places, nothing has their name any more. */
function withoutEach({ each, must }: OwnRule): OwnRule {
  const empty = (tree: Tree): Tree => (tree === each?.[0] ? null : Array.isArray(tree) ? tree.map(empty) : tree);
  return { must: empty(must) };
}

export function partAt(rule: OwnRule, [root, ...path]: Path): Tree {
  let part: Tree = (root === EACH ? rule.each : rule.must) ?? null;
  for (const step of path) part = (Array.isArray(part) ? part[Number(step)] : null) ?? null;
  return part;
}

/** Takes a part out, or without one there what the gap belongs to. With `extra`, its place goes as well. */
export function takeOut(rule: OwnRule, path: Path, extra = false): { rule: OwnRule; path: Path } {
  const around = path.slice(0, -1);
  const list = partAt(rule, around);
  if (extra && Array.isArray(list)) return { rule: put(rule, around, list.filter((_, i) => i !== path.at(-1))), path: around };
  if (partAt(rule, path) !== null) return { rule: put(rule, path, null), path };
  return around.length ? { rule: put(rule, around, null), path: around } : { rule, path };
}

/** A rule that nothing has been put into yet. */
export const isEmpty = ({ each, must }: OwnRule): boolean => !each && must === null;
