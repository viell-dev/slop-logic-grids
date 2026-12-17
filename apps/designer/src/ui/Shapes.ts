import { h, type FunctionalComponent, type VNode } from "vue";
import type { Shape } from "../sheet/shapes";

const node = (shape: Shape): VNode => h(shape.tag, shape.attributes, shape.text ?? shape.children?.map(node));

/** Draws shapes inside an SVG of the interface. The sheet itself does not use it. */
export const Shapes: FunctionalComponent<{ shapes: readonly Shape[] }> = ({ shapes }) => shapes.map(node);
Shapes.props = ["shapes"];
