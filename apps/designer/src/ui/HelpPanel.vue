<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { boundsOn, gridsOf } from "../document/placing";
import { readRules } from "../document/rulesText";
import { toSheet } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { play, pixelOf } from "../help/play";
import { HELP, type Row, type Subject } from "../help/rows";
import { PAGE_HELP, pagePuzzle } from "../help/pageRows";
import { MEANING_HELP, RULES_HELP } from "../help/rulesRows";
import { drawnFor, layPage } from "../sheet/page";
import { gripBounds, gripsOf, isTab } from "../tools/grid";
import { tagOf } from "../tools/tags";
import type { ToolId } from "../tools/toolbox";
import HelpFrame from "./HelpFrame.vue";
import Icon from "./Icon.vue";
import PagePicture from "./PagePicture.vue";
import RulesText from "./RulesText.vue";
import { TOOLS } from "./toolList";
import { startEngine } from "#engine";

/** `instead`: the rules or the page for export show, and no tool is at work. */
const props = defineProps<{ tool: ToolId; instead: "rules" | "export" | null }>();
defineEmits<{ choose: [tool: ToolId]; close: [] }>();

/** The rows shown: those of the active tool or of the rules or the export, which they follow, or those of a subject that is neither. */
const section = ref<Subject | "rules" | "export">(props.instead ?? props.tool);
watch(() => [props.tool, props.instead] as const, ([tool, instead]) => { section.value = instead ?? tool; });
/** Other rows are read from their top, however far the ones before them were scrolled. */
const panel = ref<HTMLElement>();
watch(section, () => panel.value?.scrollTo(0, 0), { flush: "post" });
const MORE = [
  { id: "toolsets", name: "Toolsets", icon: "toolset", key: "1–0" },
  { id: "drawings", name: "Start and End", icon: "end", key: "X" },
  { id: "rules", name: "Rules", icon: "numbers", key: "U" },
  { id: "export", name: "Export", icon: "export", key: "Ctrl+E" },
] as const;
const current = computed(() => [...TOOLS, ...MORE].find(({ id }) => id === section.value)!);
const rows = computed(() => (section.value === "rules" || section.value === "export" ? [] : HELP[section.value]).map((row) => {
  const tool = row.tool ?? (section.value as ToolId);
  const { pictures, document, field, before } = play(tool, row);
  // The grid as it was at first, every clue block there ever was, and where another grid was and went.
  const parts = boundsOn([...before, ...document.fields.list.filter(({ id }) => id !== field.id)])!;
  // The grips and names of Grid stand outside the grids.
  const grips = tool !== "grid" ? [] : row.second
    ? [...before, ...gridsOf(document)].filter(({ block }) => !block).flatMap((one): Point[] => {
      const { left, top, width, height } = tagOf(one, pixelOf(one));
      return [toSheet(one, [left, top]), toSheet(one, [left + width, top + height])];
    })
    : gripsOf(field).filter((grip) => row.tabs || !isTab(grip)).flatMap((grip) => gripBounds(grip, pixelOf(field)));
  const low = (axis: 0 | 1, edge: number) => Math.min(0, edge, ...grips.map((p) => p[axis]), ...reach(row, axis, -1));
  const high = (axis: 0 | 1, edge: number) => Math.max(edge, ...grips.map((p) => p[axis]), ...reach(row, axis, 1));
  const [left, top] = [low(0, parts.left), low(1, parts.top)];
  return { ...row, pictures, bounds: { left, top, width: high(0, parts.right) - left, height: high(1, parts.bottom) - top } };
}));

/** The pages of the export, each laid out with its own settings. */
const pages = computed(() => {
  if (section.value !== "export") return [];
  const puzzle = pagePuzzle();
  return PAGE_HELP.map((row) => ({
    ...row,
    frames: row.pages.map((settings) => {
      const drawn = drawnFor(puzzle, settings);
      return { drawn, page: layPage(drawn.bounds, puzzle, settings), background: settings.background };
    }),
  }));
});

/**
 * A row can draw beyond the edge of its grid, and its frames must show that: how far the hand goes, either way. The margin
 * of a frame is room enough for the hand on the left and at the top of the grid, unless it goes beyond.
 */
const reach = (row: Row, axis: 0 | 1, way: 1 | -1) =>
  row.moves.flatMap(({ way: points }) => points.map((point) => point[axis]).filter((at) => way === 1 || at < 0).map((at) => at + way * 0.35));
</script>

<template>
  <section ref="panel" class="help" aria-label="Help">
    <header>
      <Icon :name="current.icon" />
      <h2>{{ current.name }}</h2>
      <kbd v-if="current.key">{{ current.key }}</kbd>
      <span class="eyebrow">Help</span>
      <button type="button" class="quiet" @click="$emit('close')"><Icon name="close" />Close</button>
    </header>
    <nav aria-label="Help for">
      <button
        v-for="entry in TOOLS"
        :key="entry.id"
        type="button"
        :aria-pressed="entry.id === section"
        @click="entry.id === tool ? (section = tool) : $emit('choose', entry.id)"
      >{{ entry.name }}</button>
      <button v-for="entry in MORE" :key="entry.id" type="button" :aria-pressed="entry.id === section" @click="section = entry.id">{{ entry.name }}</button>
    </nav>
    <ol v-if="section === 'rules'">
      <template v-if="startEngine">
        <li v-for="(row, i) in MEANING_HELP" :key="row.caption">
          <h3><span aria-hidden="true">{{ i + 1 }}</span>{{ row.caption }}</h3>
          <p>{{ row.text }}</p>
        </li>
      </template>
      <li v-for="(row, i) in RULES_HELP" :key="row.caption">
        <h3><span aria-hidden="true">{{ i + 1 + (startEngine ? MEANING_HELP.length : 0) }}</span>{{ row.caption }}<kbd v-for="key in row.keys" :key="key">{{ key }}</kbd></h3>
        <div class="frames rules">
          <div class="typed"><span class="hidden">Typed: </span>{{ row.typed }}</div>
          <div class="formatted"><span class="hidden">Shown: </span><RulesText :blocks="readRules(row.typed)" /></div>
        </div>
      </li>
    </ol>
    <ol v-else-if="section === 'export'">
      <li v-for="(row, i) in pages" :key="row.caption">
        <h3><span aria-hidden="true">{{ i + 1 }}</span>{{ row.caption }}</h3>
        <p class="hidden">{{ row.says }}</p>
        <div class="frames" aria-hidden="true">
          <PagePicture v-for="(frame, n) in row.frames" :key="n" v-bind="frame" class="frame" :class="{ clear: frame.background === 'none' }" />
        </div>
      </li>
    </ol>
    <ol v-else>
      <li v-for="(row, i) in rows" :key="row.caption">
        <h3><span aria-hidden="true">{{ i + 1 }}</span>{{ row.caption }}</h3>
        <p class="hidden">{{ row.says }}</p>
        <div class="frames" :class="{ three: row.pictures.length === 3 }">
          <HelpFrame
            v-for="(picture, n) in row.pictures"
            :key="n"
            :picture="picture"
            :number="n + 1"
            :bounds="row.bounds"
            :look="row.look"
            :pans="section === 'hand'"
          />
        </div>
      </li>
    </ol>
  </section>
</template>
