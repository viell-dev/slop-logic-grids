<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { DesignDocument } from "../document/document";
import { readRules } from "../document/rulesText";
import type { Point } from "../geometry/names";
import { drawnFor, layPage } from "../sheet/page";
import { UNIT } from "../sheet/units";
import { show, stepZoom, wheelZoom, zoomAt, type View } from "../sheet/view";
import { MOST_PIXELS, RULES_SIZE, sizesFor, type ExportSettings } from "./exporting";
import { fileName, PNG, saveFile } from "./files";
import Icon from "./Icon.vue";
import PagePicture from "./PagePicture.vue";
import { pngOf } from "./png";

/**
 * The page as it will be exported, in the place of the tools and the sheet, and its settings in the panel. `revision`
 * tells when the design has changed.
 */
const props = defineProps<{ document: DesignDocument; revision: number; title: string; rules: string; settings: ExportSettings }>();
const emit = defineEmits<{ change: [settings: Partial<ExportSettings>]; say: [words: string]; close: [] }>();
const zoomed = defineModel<number>("zoom", { required: true });

const hasRules = computed(() => readRules(props.rules).length > 0);
// Only these two settings change the drawing, and a large one takes a while to make.
const drawing = computed(() => props.settings.drawing);
const background = computed(() => props.settings.background);
const drawn = computed(() => {
  // The design itself is nothing that Vue sees.
  void props.revision;
  return drawnFor(props.document, { drawing: drawing.value, background: background.value });
});
const page = computed(() => layPage(drawn.value.bounds, { title: props.title, rules: props.rules }, props.settings));
const sizes = computed(() => sizesFor(page.value, props.settings.size));

const DRAWINGS = [{ drawing: "start", name: "Start" }, { drawing: "end", name: "End" }] as const;
const RULES = [{ rules: "none", name: "None" }, { rules: "right", name: "Right" }, { rules: "below", name: "Below" }] as const;
const BACKGROUNDS = [{ background: "sheet", name: "Sheet" }, { background: "white", name: "White" }, { background: "none", name: "None" }] as const;
const SIZES = [1, 2, 3] as const;

// ---- Moving and zooming the page ---------------------------------------------------------------------------------------

const host = ref<HTMLElement>();
const view = shallowRef<View>({ zoom: 1, x: 0, y: 0 });
/** Whether somebody has moved or zoomed the page. As long as nobody has, all of it stays in sight. */
let moved = false;
/** While it is moving the page is kept as a picture, like the sheet, as a large one takes long to draw. Afterwards it is drawn sharp. */
const moving = ref(false);
let settled = 0;
const look = (next: View, byHand = true) => {
  view.value = next;
  zoomed.value = next.zoom;
  moved = byHand;
  moving.value = true;
  settle();
};
function settle() {
  clearTimeout(settled);
  settled = window.setTimeout(() => { moving.value = dragged.value !== null; }, 160);
}
const windowSize = () => ({ width: host.value!.clientWidth, height: host.value!.clientHeight });
const fit = () => look(show({ left: 0, top: 0, right: page.value.width / UNIT, bottom: page.value.height / UNIT }, windowSize(), 1), false);
function zoom(direction: 1 | -1) {
  const { width, height } = windowSize();
  look(zoomAt(view.value, [width / 2, height / 2], stepZoom(view.value.zoom, direction)));
}
function onWheel(event: WheelEvent) {
  event.preventDefault();
  const size = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? windowSize().height : 1;
  const [dx, dy] = [event.deltaX * size, event.deltaY * size];
  const { left, top } = host.value!.getBoundingClientRect();
  const at: Point = [event.clientX - left, event.clientY - top];
  if (event.ctrlKey || event.metaKey) look(zoomAt(view.value, at, wheelZoom(view.value.zoom, dy, event.deltaMode === 0 && Math.abs(dy) < 50)));
  else if (event.shiftKey && dx === 0) look({ ...view.value, x: view.value.x - dy });
  else look({ ...view.value, x: view.value.x - dx, y: view.value.y - dy });
}
/** Where the pointer was last while it drags the page. */
const dragged = ref<Point | null>(null);
function onPress(event: PointerEvent) {
  if (event.button === 2) return;
  host.value!.setPointerCapture(event.pointerId);
  dragged.value = [event.clientX, event.clientY];
}
function onMove({ clientX, clientY }: PointerEvent) {
  if (!dragged.value) return;
  const [x, y] = dragged.value;
  dragged.value = [clientX, clientY];
  look({ ...view.value, x: view.value.x + clientX - x, y: view.value.y + clientY - y });
}
function onRelease() {
  dragged.value = null;
  settle();
}
const refit = () => { if (!moved) fit(); };
watch(page, (now, before) => { if (now.width !== before.width || now.height !== before.height) refit(); });
const observer = new ResizeObserver(refit);
onMounted(() => {
  observer.observe(host.value!);
  // Vue would make it passive, and then the browser's own page would zoom as well.
  host.value!.addEventListener("wheel", onWheel, { passive: false });
  fit();
});
onBeforeUnmount(() => {
  observer.disconnect();
  clearTimeout(settled);
});

// ---- Saving ------------------------------------------------------------------------------------------------------------

const picture = ref<InstanceType<typeof PagePicture>>();
const saving = ref(false);
async function save() {
  const { size } = sizes.value;
  if (saving.value || size === null) return;
  saving.value = true;
  try {
    const { width, height } = page.value;
    const blob = await pngOf(picture.value!.$el as SVGSVGElement, width * size, height * size);
    const saved = await saveFile(blob, fileName(props.title, props.settings.drawing === "end" ? " (End).png" : ".png"), undefined, PNG);
    if (saved) emit("say", `Saved as ${saved.name}`);
  } catch (error) {
    emit("say", `The picture was not saved. ${error instanceof Error ? error.message : ""}`);
  } finally {
    saving.value = false;
  }
}
const written = (event: Event) => (event.target as HTMLInputElement).value;

defineExpose({ fit, zoom, save });
</script>

<template>
  <div
    ref="host"
    class="page-view"
    :class="{ dragged: dragged !== null }"
    role="region"
    aria-label="Page"
    @pointerdown="onPress"
    @pointermove="onMove"
    @pointerup="onRelease"
    @pointercancel="onRelease"
  >
    <div
      class="paper"
      :class="{ clear: settings.background === 'none' }"
      :style="{ width: `${page.width * view.zoom}px`, height: `${page.height * view.zoom}px`, transform: `translate(${view.x}px, ${view.y}px)`, willChange: moving ? 'transform' : 'auto' }"
    />
    <PagePicture
      ref="picture"
      :drawn="drawn"
      :page="page"
      :background="settings.background"
      :width="page.width"
      :height="page.height"
      :style="{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, willChange: moving ? 'transform' : 'auto' }"
    />
  </div>
  <aside class="panel" aria-label="Export">
    <section>
      <h2><span class="eyebrow">Export</span></h2>
      <fieldset class="segments">
        <legend>Drawing</legend>
        <label v-for="{ drawing, name } in DRAWINGS" :key="drawing">
          <input type="radio" name="page-drawing" :checked="drawing === settings.drawing" @change="$emit('change', { drawing })" /><span>{{ name }}</span>
        </label>
      </fieldset>
      <label class="check">
        <input type="checkbox" :checked="settings.title" @change="$emit('change', { title: ($event.target as HTMLInputElement).checked })" /><span>Title</span>
      </label>
      <p v-if="settings.title && !title.trim()" class="why">This design has no title yet. You can type one in the bar at the top.</p>
      <div class="fields">
        <label title="Stands behind the title, and is in no file of the design">
          By<input :value="settings.name" placeholder="Your name" autocomplete="off" :disabled="!settings.title || !title.trim()" @input="$emit('change', { name: written($event) })" />
        </label>
      </div>
      <fieldset class="segments three">
        <legend>Rules</legend>
        <label v-for="{ rules: where, name } in RULES" :key="where">
          <input
            type="radio"
            name="page-rules"
            :checked="where === (hasRules ? settings.rules : 'none')"
            :disabled="!hasRules && where !== 'none'"
            @change="$emit('change', { rules: where })"
          /><span>{{ name }}</span>
        </label>
      </fieldset>
      <p v-if="!hasRules" class="why">This design has no rules yet. Close the export to write them in the panel.</p>
      <template v-else-if="settings.rules !== 'none'">
        <div class="fields">
          <label>Title of the rules<input :value="settings.rulesTitle" autocomplete="off" @input="$emit('change', { rulesTitle: written($event) })" /></label>
        </div>
        <label class="slider">
          <span>Text size of the rules</span><output>{{ settings.rulesSize.toFixed(1) }}×</output>
          <input
            type="range"
            aria-label="Text size of the rules"
            :aria-valuetext="`${settings.rulesSize.toFixed(1)} times`"
            v-bind="RULES_SIZE"
            :value="settings.rulesSize"
            @input="$emit('change', { rulesSize: Number(written($event)) })"
          />
        </label>
      </template>
      <fieldset class="segments three">
        <legend>Background</legend>
        <label v-for="{ background, name } in BACKGROUNDS" :key="background">
          <input type="radio" name="page-background" :checked="background === settings.background" @change="$emit('change', { background })" /><span>{{ name }}</span>
        </label>
      </fieldset>
      <fieldset class="segments three">
        <legend>Size<output v-if="sizes.size">{{ page.width * sizes.size }} × {{ page.height * sizes.size }} pixels</output></legend>
        <label v-for="size in SIZES" :key="size">
          <input type="radio" name="page-size" :checked="size === sizes.size" :disabled="!sizes.possible.includes(size)" @change="$emit('change', { size })" /><span>{{ size }}×</span>
        </label>
      </fieldset>
      <p v-if="sizes.possible.length < SIZES.length" class="why">No side of a picture can have more than {{ MOST_PIXELS.toLocaleString("en") }} pixels.</p>
      <div class="do">
        <button type="button" class="main" :disabled="saving || sizes.size === null" @click="save"><Icon name="save" />{{ saving ? "Saving…" : "Save PNG" }}</button>
        <button type="button" class="quiet" @click="$emit('close')"><Icon name="close" />Close</button>
      </div>
    </section>
  </aside>
</template>
