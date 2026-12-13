import { describe, expect, it } from "vitest";
import type { DigitShading } from "../engine";
import { padShadingKey } from "./pad-shading";

const rule = (digits: number[] | null): DigitShading => ({ rows: [null], columns: [null], digits });

describe("padShadingKey", () => {
  it("has no key for an ordinary digit puzzle", () => {
    expect(padShadingKey(null, 9)).toBeNull();
    expect(padShadingKey(undefined, 9)).toBeNull();
  });

  it("names the linked digits in order", () => {
    const key = padShadingKey(rule([7, 2, 5, 3]), 9);
    expect(key).toEqual({ kind: "digits", digits: new Set([2, 3, 5, 7]), text: "Entering 2, 3, 5 or 7 shades its cell" });
    expect(padShadingKey(rule([2, 4]), 4)?.text).toBe("Entering 2 or 4 shades its cell");
    expect(padShadingKey(rule([1, 9, 6]), 9)?.text).toBe("Entering 1, 6 or 9 shades its cell");
  });

  it("reads naturally for one digit, every digit and none", () => {
    expect(padShadingKey(rule([4]), 4)?.text).toBe("Entering 4 shades its cell");
    expect(padShadingKey(rule([1, 2, 3, 4]), 4)?.text).toBe("Entering any digit shades its cell");
    expect(padShadingKey(rule([]), 4)).toEqual({ kind: "digits", digits: new Set(), text: "No digit shades its cell" });
  });

  it("ignores repeats and digits the board does not have", () => {
    const key = padShadingKey(rule([2, 2, 6, 0]), 4);
    expect(key).toEqual({ kind: "digits", digits: new Set([2]), text: "Entering 2 shades its cell" });
  });

  it("sends independent shading to the shade tool", () => {
    expect(padShadingKey(rule(null), 9)).toEqual({ kind: "independent", text: "Shading is separate: use Shade to mark cells" });
  });
});
