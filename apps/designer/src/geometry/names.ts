/**
 * How places are spelled. Every kind of grid names its cells `f:…`, its sides `e:…` and its corners `v:…`, and only
 * the file of that kind reads what follows. Spokes, parts and spots are the cell's name with another letter in front
 * and numbers behind, the same for every kind, so they are put together and taken apart here. Half of a side is the
 * side's name with `h` in front and the number of the end it reaches behind.
 */

export type Place = string;
export type Cell = string;
export type Side = string;
export type Corner = string;
export type Point = readonly [x: number, y: number];

/** The largest number a file may hold, also inside a name. */
export const LIMIT = 1_000_000;

export type Spelled =
  | { kind: "cell"; cell: Cell }
  | { kind: "spot"; cell: Cell; spoke: number }
  | { kind: "spoke"; cell: Cell; spoke: number }
  | { kind: "part"; cell: Cell; first: number; last: number }
  | { kind: "side"; name: Side }
  | { kind: "half"; side: Side; end: 0 | 1 }
  | { kind: "corner"; name: Corner }
  | { kind: "free"; at: Point };

/** `g1` of `g1/f:3,4`, or null for a point that belongs to no grid. */
export function gridOf(place: Place): string | null {
  const slash = place.indexOf("/");
  return slash < 0 ? null : place.slice(0, slash);
}

const letterAt = (place: Place): number => place.indexOf("/") + 1;

function relettered(cell: Cell, letter: string): string {
  const at = letterAt(cell);
  return cell.slice(0, at) + letter + cell.slice(at + 1);
}

export const spokeName = (cell: Cell, spoke: number): Place => `${relettered(cell, "r")},${spoke}`;
export const spotName = (cell: Cell, spoke: number): Place => `${cell}#${spoke}`;
export const partName = (cell: Cell, first: number, last: number): Place =>
  `${relettered(cell, "p")},${first}-${last}`;
/** The half of a side between its middle and one of its ends, counted as the lattice lists them. */
export const halfName = (side: Side, end: 0 | 1): Place => `${relettered(side, "h")},${end}`;
/** The same place on another cell, for a name that has a cell in it. */
export function onCell(place: Place, cell: Cell): Place {
  const read = readPlace(place);
  switch (read?.kind) {
    case "cell": return cell;
    case "spot": return spotName(cell, read.spoke);
    case "spoke": return spokeName(cell, read.spoke);
    case "part": return partName(cell, read.first, read.last);
    default: return place;
  }
}
export const freeName = ([x, y]: Point): Place => `@${number(x)},${number(y)}`;

/** A number without noise from the arithmetic before it, and without a minus in front of zero. */
export const number = (value: number): number => Math.round(value * 1e4) / 1e4 || 0;

/** Whether a file can hold the numbers of a name. Far enough beyond its grid, the name of a place passes the limit. */
export function withinLimit(place: Place): boolean {
  const numbers = place.slice(letterAt(place)).match(/\d+/g) ?? [];
  return numbers.every((digits) => digits.length <= 7 && Number(digits) <= LIMIT);
}

/** Whole numbers have one spelling: no sign on zero, no leading zeros, nothing beyond the limit. */
export function readInteger(text: string): number | null {
  if (!/^(0|-?[1-9]\d{0,6})$/.test(text)) return null;
  const value = Number(text);
  return Math.abs(value) <= LIMIT ? value : null;
}

/** Takes a name apart, or gives null when it is not spelled like one. Whether its grid has such a place is not asked. */
export function readPlace(place: Place): Spelled | null {
  if (place.startsWith("@")) {
    const [x, y, ...rest] = place.slice(1).split(",").map(Number);
    if (x === undefined || y === undefined || rest.length || !(Math.abs(x) <= LIMIT && Math.abs(y) <= LIMIT)) return null;
    return freeName([x, y]) === place ? { kind: "free", at: [x, y] } : null;
  }
  const at = letterAt(place);
  if (place[at + 1] !== ":") return null;
  const behind = (mark: string): [string, string] => {
    const cut = place.lastIndexOf(mark);
    return [place.slice(0, cut), place.slice(cut + 1)];
  };
  switch (place[at]) {
    case "e": return { kind: "side", name: place };
    case "h": {
      const [name, text] = behind(",");
      return text === "0" || text === "1" ? { kind: "half", side: relettered(name, "e"), end: text === "0" ? 0 : 1 } : null;
    }
    case "v": return { kind: "corner", name: place };
    case "f": {
      if (!place.includes("#")) return { kind: "cell", cell: place };
      const [cell, text] = behind("#");
      const spoke = readInteger(text);
      return spoke === null ? null : { kind: "spot", cell, spoke };
    }
    case "r": {
      const [name, text] = behind(",");
      const spoke = readInteger(text);
      return spoke === null ? null : { kind: "spoke", cell: relettered(name, "f"), spoke };
    }
    case "p": {
      const [name, text] = behind(",");
      const [first, last] = text.split("-").map(readInteger);
      if (first === null || first === undefined || last === null || last === undefined) return null;
      return partName(relettered(name, "f"), first, last) === place
        ? { kind: "part", cell: relettered(name, "f"), first, last }
        : null;
    }
    default: return null;
  }
}
