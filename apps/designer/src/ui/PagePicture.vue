<script setup lang="ts">
import { inkOfPage, type Drawn, type Page, type PageSettings } from "../sheet/page";
import { Shapes } from "./Shapes";

/** A page as it is exported. The picture is made from this very element, so that it shows the same. */
defineProps<{ drawn: Drawn; page: Page; background: PageSettings["background"] }>();
</script>

<template>
  <svg xmlns="http://www.w3.org/2000/svg" :viewBox="`0 0 ${page.width} ${page.height}`">
    <rect v-if="inkOfPage(background)" :width="page.width" :height="page.height" :fill="inkOfPage(background)!" />
    <g :transform="`translate(${page.at[0]} ${page.at[1]})`"><Shapes :shapes="drawn.shapes" /></g>
    <Shapes :shapes="page.words" />
  </svg>
</template>
