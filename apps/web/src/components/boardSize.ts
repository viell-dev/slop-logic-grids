import { MAX_SIDE, MIN_SIDE } from "../model/geometry";

export interface BoardSize {
  width: number;
  height: number;
}

export function validSide(n: number): boolean {
  return Number.isInteger(n) && n >= MIN_SIDE && n <= MAX_SIDE;
}

export function validSize({ width, height }: BoardSize): boolean {
  return validSide(width) && validSide(height);
}
