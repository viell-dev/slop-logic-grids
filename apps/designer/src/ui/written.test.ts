import { expect, it } from "vitest";
import { vWritten } from "./written";

/** A field that is bound to a value, which something else on the page can draw again. */
function bound(value: number | string | undefined) {
  const field = Object.assign(new EventTarget(), { value: "" });
  const { created, beforeMount, updated } = vWritten as unknown as Record<"created" | "beforeMount" | "updated", (on: typeof field, value: { value: unknown; oldValue?: unknown }) => void>;
  created(field, { value });
  beforeMount(field, { value });
  return {
    field,
    draw(next: number | string | undefined) { updated(field, { value: next, oldValue: value }); value = next; },
    type(text: string) { field.value = text; field.dispatchEvent(new Event("input")); },
    leave() { field.dispatchEvent(new Event("change")); field.dispatchEvent(new Event("blur")); },
  };
}

it("shows the value, and nothing where there is none", () => {
  expect(bound(13).field.value).toBe("13");
  expect(bound(undefined).field.value).toBe("");
});

it("leaves what is being typed alone, until the field is left", () => {
  const { field, draw, type, leave } = bound(13);
  type("14");
  draw(13);
  expect(field.value).toBe("14");
  // Nobody took the 14, so the field shows what holds.
  leave();
  draw(13);
  expect(field.value).toBe("13");
});

it("shows a value that has changed, also over what is being typed", () => {
  const { field, draw, type } = bound(13);
  type("14");
  draw(9);
  expect(field.value).toBe("9");
});
