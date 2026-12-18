import { expect, it } from "vitest";
import type { Ink } from "../document/design";
import { readCode } from "../document/inks";
import { codeOf, hsvaOf } from "./colours";

it("reads a code as it is typed or pasted", () => {
  expect(readCode("#2F9C95")).toBe("#2f9c95");
  expect(readCode(" 2f9c95 ")).toBe("#2f9c95");
  expect(readCode("#abc")).toBe("#aabbcc");
  expect(readCode("abc8")).toBe("#aabbcc88");
  expect(readCode("#2f9c9580")).toBe("#2f9c9580");
  expect(readCode("#2f9c95ff")).toBe("#2f9c95");
  for (const wrong of ["", "#12", "#12345", "red", "#ggg", "#1234567"]) expect(readCode(wrong)).toBeNull();
});

it("turns codes into hue, saturation, brightness and opacity and back", () => {
  for (const code of ["#2f9c95", "#c8452f", "#1a2030", "#ffffff", "#000000", "#cdc7ba", "#2f6fbf80"] as Ink[]) expect(codeOf(hsvaOf(code))).toBe(code);
  expect(hsvaOf("#ff0000")).toEqual({ h: 0, s: 1, v: 1, a: 1 });
  expect(hsvaOf("#00ff0080").h).toBe(120);
  expect(hsvaOf("#00ff0080").a).toBeCloseTo(0.5, 2);
  // A grey has no hue, so it keeps the one the picker had.
  expect(hsvaOf("#808080", 200).h).toBe(200);
  expect(codeOf({ h: 240, s: 1, v: 1, a: 1 })).toBe("#0000ff");
  expect(codeOf({ h: 60, s: 0.5, v: 1, a: 0.25 })).toBe("#ffff8040");
});
