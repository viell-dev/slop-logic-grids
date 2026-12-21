<template>
  <main class="welcome">
    <div>
      <h1><img src="/favicon.svg" alt="" width="44" height="44" />Logic Grids</h1>
      <slot>
        <nav aria-label="Choose a side">
          <a v-for="side of ['design', 'play']" :key="side" :href="'?' + side" :class="side" :aria-labelledby="side" :aria-describedby="side + '-about'">
            <svg viewBox="-32 -24 224 144" aria-hidden="true">
              <g stroke="#c6c2b9" fill="none">
                <path d="M0 0H160V96H0ZM32 0V96M64 0V96M96 0V96M128 0V96M0 32H160M0 64H160" />
              </g>
              <g fill="#282d36">
                <g v-for="row in 4" :key="row">
                  <circle v-for="dot in 6" :key="dot" :cx="(dot-1)*32" :cy="(row-1)*32" r="2" />
                </g>
                <text x="16" y="22">1</text>
                <text x="80" y="22">2</text>
                <text x="48" y="54">2</text>
                <text x="112" y="54">0</text>
                <text x="16" y="86">3</text>
                <text x="144" y="86">2</text>
              </g>
              <path v-if="side === 'play'" d="M0 32H64V0H128V32H160V96H96V64H32V96H0Z" fill="none" stroke="#2867b2" stroke-linejoin="round" stroke-width="4" />
              <rect v-else x="31" y="31" width="34" height="34" rx="3" fill="#ffbc51" fill-opacity=".15" stroke="#c87807" stroke-width="2" />
            </svg>
            <strong :id="side">{{ side === "play" ? "Play" : "Design" }}</strong>
            <span :id="side + '-about'">{{ side === "play" ? "Open a puzzle or carry on solving." : "Draw a puzzle and its answer." }}</span>
          </a>
        </nav>
      </slot>
    </div>
  </main>
</template>

<style scoped>
.welcome { display: grid; place-items: center; min-height: 100vh; padding: 2rem 1rem; }
.welcome > div { width: min(100%, 40rem); }
h1 { display: flex; align-items: center; gap: 0.375rem; margin: 0 0 1.5rem -0.5rem; font-size: 1.75rem; letter-spacing: -0.03em; }
nav { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr)); gap: 1.25rem; }
a { --accent: var(--start); display: grid; padding: 0.75rem; border: 1px solid var(--edge); border-radius: 0.75rem; background: var(--panel); text-decoration: none; }
a.play { --accent: #9dc8ff; }
a:hover, a:focus-visible { background: var(--raised); border-color: var(--accent); outline-color: var(--accent); }
svg { display: block; width: 100%; background: var(--sheet); border-radius: 0.375rem; }
text { font: 600 17px "Segoe UI", system-ui, sans-serif; text-anchor: middle; }
strong { margin: 1rem 0.5rem 0.25rem; color: var(--accent); font-size: 1.375rem; }
span { margin: 0 0.5rem 0.625rem; color: var(--text); font-size: 0.875rem; }
</style>
