/** What is shown stays for so many milliseconds at least. */
const PAUSE = 250;

const onceDrawn = (then: () => void) => requestAnimationFrame(() => setTimeout(then));

/**
 * Shows reports that come faster than anyone could read them, and leaves out those that come too soon. A report stays for
 * as long as it took to draw, so that a slow computer has time left for everything else on the page.
 */
export function paced<T>(show: (report: T) => void, drawn: (then: () => void) => unknown = onceDrawn): (report: T) => void {
  let next = 0;
  return (report) => {
    const from = performance.now();
    if (from < next) return;
    next = Infinity;
    show(report);
    drawn(() => {
      const now = performance.now();
      next = now + Math.max(PAUSE, now - from);
    });
  };
}
