<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createCaveRenderer } from './renderer'

/**
 * Vue de la grotte : un canvas 2D animé (décor procédural, lumière de torche,
 * particules) remplaçant l'ancienne grille de boutons.
 *
 * Le composant ne connaît pas les règles du jeu : il affiche les `cells`
 * calculées par l'application et signale la case cliquée.
 */
const props = defineProps({
  mapId: { type: String, required: true },
  cols: { type: Number, required: true },
  rows: { type: Number, required: true },
  /** Cases de la carte, ligne par ligne (tile, discovered, sprite, drapeaux…). */
  cells: { type: Array, required: true },
  /** { x, y, walking, idleSrc, walkSrc } */
  player: { type: Object, required: true },
  /** [{ id, src, frames, x, y, walking }] */
  enemies: { type: Array, default: () => [] },
  /** Rayon du halo de la torche, en cases. */
  lightRadius: { type: Number, default: 2.8 },
  torchLit: { type: Boolean, default: false },
  /** Met le rendu en pause (combat, fenêtre plein écran). */
  paused: { type: Boolean, default: false },
  speech: { type: String, default: '' },
  label: { type: String, default: 'Carte' },
})

const emit = defineEmits(['cell-click'])

const rootRef = ref(null)
const canvasRef = ref(null)
const bubbleStyle = ref({})

let renderer = null
let frameId = null
let observer = null
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')

function fit() {
  const root = rootRef.value
  if (!root || !renderer) return
  renderer.resize(root.clientWidth, props.cols, props.rows, Math.min(window.devicePixelRatio || 1, 2))
}

function loop(now) {
  frameId = requestAnimationFrame(loop)
  if (props.paused || document.hidden) return
  renderer.frame(
    {
      mapId: props.mapId,
      cells: props.cells,
      player: props.player,
      enemies: props.enemies,
      lightRadius: props.lightRadius,
      torchLit: props.torchLit,
      reducedMotion: Boolean(reducedMotion?.matches),
    },
    now,
  )
  if (props.speech) {
    const hero = renderer.heroPosition()
    bubbleStyle.value = {
      left: `${((hero.x + 0.5) / props.cols) * 100}%`,
      top: `${(hero.y / props.rows) * 100}%`,
    }
  }
}

function cellFromEvent(event) {
  const rect = canvasRef.value.getBoundingClientRect()
  return renderer.cellAt(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height)
}

function onClick(event) {
  const cell = cellFromEvent(event)
  if (cell) emit('cell-click', cell)
}

function onPointerMove(event) {
  renderer.setHover(event.pointerType === 'touch' ? null : cellFromEvent(event))
}

onMounted(() => {
  renderer = createCaveRenderer(canvasRef.value)
  if (import.meta.env.DEV) canvasRef.value.__cave = renderer
  fit()
  observer = new ResizeObserver(fit)
  observer.observe(rootRef.value)
  frameId = requestAnimationFrame(loop)
})

watch(() => [props.cols, props.rows], fit)

onBeforeUnmount(() => {
  if (frameId != null) cancelAnimationFrame(frameId)
  observer?.disconnect()
})
</script>

<template>
  <div ref="rootRef" class="cave" :style="{ aspectRatio: `${cols} / ${rows}` }">
    <canvas
      ref="canvasRef"
      class="cave__canvas"
      role="img"
      :aria-label="label"
      @click="onClick"
      @pointermove="onPointerMove"
      @pointerleave="renderer?.setHover(null)"
    ></canvas>
    <Transition name="cave-bubble">
      <p v-if="speech" class="cave__bubble" :style="bubbleStyle">{{ speech }}</p>
    </Transition>
  </div>
</template>

<style>
.cave {
  position: relative;
  width: 100%;
  background: #050403;
  /* arête intérieure du cadre : la grotte semble enchâssée dans le bois */
  box-shadow: 0 0 0 var(--px-ui) #000;
}

.cave::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  box-shadow: inset 0 0 0 var(--px-ui) rgba(0, 0, 0, 0.7), inset 0 0 22px rgba(0, 0, 0, 0.75);
}

.cave__canvas {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
  cursor: pointer;
  touch-action: manipulation;
}

.cave__bubble {
  position: absolute;
  z-index: 2;
  max-width: min(180px, 46%);
  margin: 0;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  background: var(--parchment);
  box-shadow:
    0 0 0 var(--px-ui) var(--ink),
    0 calc(var(--px-ui) * 2) 0 var(--px-ui) rgba(0, 0, 0, 0.45);
  color: var(--ink);
  font: 600 0.78rem/1.25 var(--font-ui);
  text-align: center;
  pointer-events: none;
  translate: -50% calc(-100% - 14px);
}

.cave__bubble::after {
  content: '';
  position: absolute;
  bottom: calc(var(--px-ui) * -3);
  left: 50%;
  width: calc(var(--px-ui) * 3);
  height: calc(var(--px-ui) * 3);
  margin-left: calc(var(--px-ui) * -1.5);
  background: var(--parchment);
  box-shadow: var(--px-ui) var(--px-ui) 0 var(--ink);
  rotate: 45deg;
}

.cave-bubble-enter-active,
.cave-bubble-leave-active {
  transition: opacity 160ms steps(4);
}

.cave-bubble-enter-from,
.cave-bubble-leave-to {
  opacity: 0;
}
</style>
