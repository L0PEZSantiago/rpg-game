<script setup>
import { computed, useId } from 'vue'
import { chartBounds, chartPaths, chartPins } from './atlas'

const props = defineProps({
  cols: { type: Number, required: true },
  rows: { type: Number, required: true },
  cells: { type: Array, required: true },
  hero: { type: Object, required: true },
  party: { type: Array, required: true },
  expanded: Boolean,
  viewport: { type: Object, default: null },
})
const uid = useId()
const paths = computed(() => chartPaths(props.cells))
const bounds = computed(() => chartBounds(props.cols, props.rows, props.hero.x, props.expanded))
const pins = computed(() => chartPins(props.party, bounds.value, props.rows))
</script>

<template>
  <svg class="map-chart" :viewBox="`${bounds.left} 0 ${bounds.width} ${rows}`" aria-hidden="true">
    <defs>
      <pattern :id="uid + '-stone'" width="2" height="2" patternUnits="userSpaceOnUse">
        <rect width="2" height="2" fill="#242332" />
        <path d="M0 .2h.7m.5 1h.65" stroke="#57505a" stroke-width=".14" />
      </pattern>
      <pattern :id="uid + '-path'" width="1" height="1" patternUnits="userSpaceOnUse">
        <rect width="1" height="1" fill="#826443" />
        <rect x=".03" y=".03" width=".94" height=".94" fill="#b08b5e" />
        <path d="M.12.16h.4" stroke="#dbb279" stroke-width=".07" />
      </pattern>
      <radialGradient :id="uid + '-fog'" r="68%">
        <stop stop-color="#293b42" />
        <stop offset="1" stop-color="#0b1019" />
      </radialGradient>
    </defs>
    <rect :x="bounds.left" :width="bounds.width" :height="rows" :fill="`url(#${uid}-fog)`" />
    <!-- Rose gravée dans le fond. Elle s’efface sous le relevé des cases découvertes. -->
    <g :transform="`translate(${bounds.left + bounds.width / 2} ${rows / 2})`" fill="none" stroke="#d4b77a" stroke-width=".08" opacity=".27">
      <circle r="3.7" />
      <circle r="3.36" stroke-dasharray=".1 .34" stroke-width=".25" />
      <path v-for="i in 8" :key="i" :transform="`rotate(${i * 45}) scale(${i % 2 ? .66 : 1})`"
        d="M-.62-1.05 0-4.9 .62-1.05 0-.62Z M0-.62V-4.9" />
      <circle r=".6" />
    </g>
    <g shape-rendering="crispEdges">
      <path :d="paths.rock" :fill="`url(#${uid}-stone)`" />
      <path :d="paths.floor" stroke="#ebbf76" stroke-width=".27" :fill="`url(#${uid}-path)`" paint-order="stroke" />
      <path :d="paths.water" fill="#316884" stroke="#4d89a6" stroke-width=".1" />
    </g>
    <g stroke="#191119" stroke-linejoin="round" stroke-width=".17">
      <path :d="paths.portal" fill="#81baff" />
      <path :d="paths.chest" fill="#ffcc5d" />
      <path :d="paths.npc" fill="#b9ff91" />
      <path :d="paths.enemy" fill="#ff6047" />
    </g>
    <rect v-if="viewport" :x="hero.x + .5 - viewport.width / 2" :y="hero.y + .5 - viewport.height / 2"
      :width="viewport.width" :height="viewport.height" stroke="#ffe2a3" stroke-width="1.5"
      vector-effect="non-scaling-stroke" fill="#ffdb8d" fill-opacity=".09" />
    <g v-for="m in pins" :key="m.pid" :transform="`translate(${m.cx} ${m.cy})`"
      :fill="m.color" stroke="#120e12" stroke-width=".18">
      <path v-if="m.side" :transform="`scale(${m.side} 1)`" d="M.6 0L-.5-.8V.8Z" />
      <path v-else-if="m.state === 'dead'" d="M-.2-.7h.4v.3h.4v.4h-.4v.7h-.4V0h-.4v-.4h.4Z" />
      <circle v-else r=".61" />
    </g>
    <g :transform="`translate(${hero.x + .5} ${hero.y + .5})`">
      <circle r=".88" fill="#231821" stroke="#ffda82" stroke-width=".12" />
      <path d="M0-1.08.23-.26 1.03 0 .23.26 0 1.08-.23.26-1.03 0-.23-.26Z" fill="#fff9cd" />
      <path d="M0-.92V0H.89L.2-.2ZM0 .92V0H-.89L-.2.2Z" fill="#f3a83c" />
    </g>
  </svg>
</template>

<style>
.map-chart {
  display: block;
  width: 100%;
  max-height: 55dvh;
  background: #101520;
  pointer-events: none;
}
</style>
