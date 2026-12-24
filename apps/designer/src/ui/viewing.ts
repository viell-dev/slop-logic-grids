import { computed, onBeforeUnmount, onMounted, ref, shallowRef, type Ref } from "vue";
import type { Point } from "../geometry/names";
import type { Bounds } from "../geometry/outline";
import { show, stepZoom, wheelZoom, zoomAt, type View } from "../sheet/view";

/**
 * Moves and zooms what a window only shows, with the wheel or a drag. Until somebody does that, all of it stays in sight,
 * also when the window or `bounds` change and `refit` is called.
 */
export function useView(host: Ref<HTMLElement | undefined>, bounds: () => Bounds, most?: number) {
  const view = shallowRef<View>({ zoom: 1, x: 0, y: 0 });
  let byHand = false;
  /** While it is moving, a page can be kept as a picture, as a large one takes long to draw. */
  const moving = ref(false);
  let settled = 0;
  function look(next: View, hand = true) {
    view.value = next;
    byHand = hand;
    moving.value = true;
    settle();
  }
  function settle() {
    clearTimeout(settled);
    settled = window.setTimeout(() => { moving.value = dragged.value !== null; }, 160);
  }
  const size = () => ({ width: host.value!.clientWidth, height: host.value!.clientHeight });
  const fit = () => look(show(bounds(), size(), most), false);
  const refit = () => { if (!byHand && host.value) fit(); };
  function zoom(direction: 1 | -1) {
    const { width, height } = size();
    look(zoomAt(view.value, [width / 2, height / 2], stepZoom(view.value.zoom, direction)));
  }
  /** A pixel of the window. */
  const pixel = ({ clientX, clientY }: MouseEvent): Point => {
    const { left, top } = host.value!.getBoundingClientRect();
    return [clientX - left, clientY - top];
  };
  function wheel(event: WheelEvent) {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size().height : 1;
    const [dx, dy] = [event.deltaX * unit, event.deltaY * unit];
    if (event.ctrlKey || event.metaKey) look(zoomAt(view.value, pixel(event), wheelZoom(view.value.zoom, dy, event.deltaMode === 0 && Math.abs(dy) < 50)));
    else if (event.shiftKey && dx === 0) look({ ...view.value, x: view.value.x - dy });
    else look({ ...view.value, x: view.value.x - dx, y: view.value.y - dy });
  }

  /** Where the pointer was last while it drags. */
  const dragged = ref<Point | null>(null);
  function press(event: PointerEvent) {
    if (event.button === 2) return;
    host.value!.setPointerCapture(event.pointerId);
    dragged.value = [event.clientX, event.clientY];
  }
  function move({ clientX, clientY }: PointerEvent) {
    if (!dragged.value) return;
    const [x, y] = dragged.value;
    dragged.value = [clientX, clientY];
    look({ ...view.value, x: view.value.x + clientX - x, y: view.value.y + clientY - y });
  }
  function release() {
    dragged.value = null;
    settle();
  }

  const observer = new ResizeObserver(refit);
  onMounted(() => {
    observer.observe(host.value!);
    // Vue would make it passive, and then the browser's own page would zoom as well.
    host.value!.addEventListener("wheel", wheel, { passive: false });
    fit();
  });
  onBeforeUnmount(() => {
    observer.disconnect();
    clearTimeout(settled);
  });
  return { view, scale: computed(() => view.value.zoom), moving, dragged, fit, refit, zoom, pixel, press, move, release };
}
