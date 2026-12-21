import { choiceKey, paintChoice } from "../document/choices";
import type { DrawingChoice, DrawingKind } from "../document/design";
import { lineLook } from "../tools/line";
import { symbolMark } from "../tools/symbol";
import type { Using } from "../tools/toolbox";
import { grouped } from "./paths";
import type { Proposal } from "./proposal";

/** Use the tool in hand without drawing a sample into End. Take only the look, never its placement settings. */
function next(using: Using): { kind: DrawingKind; choice: DrawingChoice } | undefined {
  switch (using.tool) {
    case "fill": return { kind: "Shade", choice: paintChoice(using.settings, using.settings.facing) };
    case "symbol": return { kind: "Place", choice: symbolMark(using.settings) };
    case "border": return { kind: "Trace", choice: { ...using.settings } };
    case "line": return { kind: "Connect", choice: lineLook(using.settings) };
  }
}

const effective = (proposal: Proposal, item: DrawingChoice) =>
  "ends" in item ? grouped(item, proposal.reading.answers?.Connect?.perLine) : item;

/** Editing the palette under a grouping override must not change what “As drawn” will do later. */
function choicesFor(proposal: Proposal, kind: DrawingKind, choices: DrawingChoice[]) {
  return proposal.reading.answers?.[kind]?.choices ?? (kind === "Connect" ? [...proposal.lineLooks.values()] : choices);
}

export function withoutChoice(proposal: Proposal, kind: DrawingKind, choices: DrawingChoice[], remove: DrawingChoice) {
  const key = choiceKey(remove);
  return choicesFor(proposal, kind, choices).filter((item) => choiceKey(effective(proposal, item)) !== key);
}

export function offer(proposal: Proposal, using: Using | null) {
  const pending = using && next(using);
  if (!pending) return;
  const { kind, choice } = pending;
  const tool = [...proposal.brushes, ...proposal.pens].find((item) => item.name === kind);
  const shown = effective(proposal, choice);
  const present = tool?.choices.some((item) => choiceKey(item) === choiceKey(shown));
  const choices = choicesFor(proposal, kind, tool?.choices ?? []);
  // A symbol can contain a block of cells still being edited in the designer.
  const added = JSON.parse(JSON.stringify(choice)) as DrawingChoice;
  return { kind, choice: shown, present, adding: !tool, choices: [...choices, added] };
}

export function suggested(proposal: Proposal, kind: DrawingKind) {
  return kind === "Shade" || kind === "Place" ? proposal.suggestedBrushes.has(kind) : proposal.suggestedPens.has(kind);
}
