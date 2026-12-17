/** What the designer draws, as plain data. The sheet, the help and the samples turn it into SVG in their own way. */
export interface Shape {
  tag: "path" | "circle" | "rect" | "g" | "text" | "tspan";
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

export const path = (d: string, attributes: Shape["attributes"]): Shape => ({ tag: "path", attributes: { d, ...attributes } });
export const group = (children: readonly Shape[], attributes: Shape["attributes"] = {}): Shape => ({ tag: "g", attributes, children });
