/** What the designer draws, as plain data. The sheet, the help and the samples turn it into SVG in their own way. */
export interface Shape {
  tag: "path" | "circle" | "rect" | "g" | "mask" | "text" | "tspan";
  attributes: Readonly<Record<string, string | number>>;
  children?: readonly Shape[];
  /** What a text or a line of one says. It is set as text and never read as markup. */
  text?: string;
}

const SVG = "http://www.w3.org/2000/svg";

export function toElement(shape: Shape): SVGElement {
  const element = document.createElementNS(SVG, shape.tag);
  for (const [name, value] of Object.entries(shape.attributes)) element.setAttribute(name, String(value));
  if (shape.text !== undefined) element.textContent = shape.text;
  for (const child of shape.children ?? []) element.append(toElement(child));
  return element;
}

/** Whether two lists of shapes make the same elements, which may differ only in their attributes. */
const sameBuild = (before: readonly Shape[], after: readonly Shape[]): boolean =>
  before.length === after.length && before.every((shape, i) => {
    const other = after[i]!;
    return shape.tag === other.tag && shape.text === other.text && sameBuild(shape.children ?? [], other.children ?? []);
  });

function update(element: Element, before: Shape, after: Shape): void {
  for (const name of Object.keys(before.attributes)) if (!(name in after.attributes)) element.removeAttribute(name);
  for (const [name, value] of Object.entries(after.attributes)) if (before.attributes[name] !== value) element.setAttribute(name, String(value));
  after.children?.forEach((child, i) => update(element.children[i]!, before.children![i]!, child));
}

/**
 * The element of a mark: its shape when it has one, and otherwise a group of its shapes. Most marks have one, and on a
 * large grid the groups they need not have are thousands of elements for the browser to keep and to collect.
 */
export function markElement(shapes: readonly Shape[]): SVGElement {
  if (shapes.length === 1) return toElement(shapes[0]!);
  const element = document.createElementNS(SVG, "g");
  element.append(...shapes.map(toElement));
  return element;
}

/**
 * Brings the element of a mark that was made from some shapes up to date with others, when they make the same
 * elements. Tells whether it could. A text that only changes its ink is then not laid out again by the browser.
 */
export function patch(element: Element, before: readonly Shape[], after: readonly Shape[]): boolean {
  if (!sameBuild(before, after)) return false;
  if (after.length === 1) update(element, before[0]!, after[0]!);
  else after.forEach((shape, i) => update(element.children[i]!, before[i]!, shape));
  return true;
}

export const path = (d: string, attributes: Shape["attributes"]): Shape => ({ tag: "path", attributes: { d, ...attributes } });
export const group = (children: readonly Shape[], attributes: Shape["attributes"] = {}): Shape => ({ tag: "g", attributes, children });
