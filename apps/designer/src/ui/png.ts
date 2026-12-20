import { fileOf } from "../sheet/picture";

/** An SVG of the page as a picture with so many pixels. Throws when the browser cannot make one as large as that. */
export async function pngOf(svg: SVGSVGElement, width: number, height: number): Promise<Blob> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  for (const name of ["class", "style"]) copy.removeAttribute(name);
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  const url = URL.createObjectURL(fileOf(copy));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    Object.assign(canvas, { width, height });
    canvas.getContext("2d")?.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, "image/png"); });
    if (!blob) throw new Error("The browser cannot make a picture as large as this. Try a smaller size");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
