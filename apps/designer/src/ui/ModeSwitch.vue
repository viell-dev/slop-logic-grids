<script setup lang="ts">
import { chooseMode, mode } from "./mode";
</script>

<template>
  <span class="brand"><img src="/favicon.svg" alt="" width="20" height="20" /><span>Logic Grids</span></span>
  <div class="switch" role="group" aria-label="Mode">
    <button type="button" :aria-pressed="mode === 'play'" @click="chooseMode('play')">Player</button>
    <button type="button" :aria-pressed="mode === 'design'" @click="chooseMode('design')">Designer</button>
  </div>
</template>

<style scoped>
.switch { margin-right: 0.5rem; }
@container top (max-width: 82rem) {
  .brand > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
}
</style>
