import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { paced } from "./paced";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** Which reports are shown when one comes every 50 ms and a drawing takes so long. */
function shownOf(reports: number, drawing: number): number[] {
  const shown: number[] = [];
  const show = paced<number>((report) => shown.push(report), (then) => setTimeout(then, drawing));
  for (let report = 0; report < reports; report++) {
    show(report);
    vi.advanceTimersByTime(50);
  }
  return shown;
}

it("shows the first report at once, and then a few in a second", () => {
  expect(shownOf(20, 0)).toEqual([0, 5, 10, 15]);
});

it("leaves the page as much time as it took to draw", () => {
  // It draws for 600 ms and rests for 600 ms.
  expect(shownOf(50, 600)).toEqual([0, 24, 48]);
});
