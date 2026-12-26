import type { Directive } from "vue";

/** The fields that somebody is typing in. */
const typing = new WeakSet<HTMLInputElement>();

/**
 * What stands in a field that is only read once it is left. Vue writes a bound `value` anew whenever anything in the
 * component changes, also over what is being typed. This leaves it alone, unless the value itself has changed.
 */
export const vWritten: Directive<HTMLInputElement, string | number | null | undefined> = {
  // It has to hear of a change before the component does, which may put the old value back.
  created(field) {
    field.addEventListener("input", () => typing.add(field));
    for (const end of ["change", "blur"]) field.addEventListener(end, () => typing.delete(field));
  },
  beforeMount: (field, { value }) => { field.value = String(value ?? ""); },
  updated(field, { value, oldValue }) {
    const text = String(value ?? "");
    if (field.value !== text && (value !== oldValue || !typing.has(field))) field.value = text;
  },
};
