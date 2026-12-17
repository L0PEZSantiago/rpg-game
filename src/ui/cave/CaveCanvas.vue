<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createCaveRenderer } from './renderer'

/**
 * Vue de la grotte : un canvas 2D animé (décor procédural, lumière de torche,
 * particules) remplaçant l'ancienne grille de boutons.
 *
 * Le composant ne connaît pas les règles du jeu : il affiche les `cells`
 * calculées par l'application et signale la case cliquée.
 *
 * Carte plus large que l'écran (`viewCols` < `cols`) : la carte est découpée en parties de
 * `viewCols` colonnes. Seule celle où se tient le héros est montrée ; quand il passe le bord,
 * la vue glisse vers la partie voisine. La taille du cadre ne change pas.
 */
const props = defineProps({
  follow: Boolean,
  mapId: { type: String, required: true },
  cols: { type: Number, required: true },
  rows: { type: Number, required: true },
  /** Colonnes montrées à la fois. 0 (ou autant que `cols`) : toute la carte. */
  viewCols: { type: Number, default: 0 },
  /** Cases de la carte, ligne par ligne (tile, discovered, sprite, drapeaux…). */
  cells: { type: Array, required: true },
  /** { x, y, walking, idleSrc, walkSrc } */
  player: { type: Object, required: true },
  /** [{ id, src, frames, x, y, walking }] */
  enemies: { type: Array, default: () => [] },
  /** Les autres joueurs sur cette carte : [{ id, name, x, y, walking, fighting, duelling, filter }]. */
  allies: { type: Array, default: () => [] },
  /** Ce qui bouge tout seul sur la carte, hors monstres : [{ kind: 'boulder', id, x, y, dx, dy, falling }]. */
  hazards: { type: Array, default: () => [] },
  /** Les explosions récentes de la carte : [{ id, x, y, cells: [[x, y]…], broken: [[x, y]…] }] ; une nouvelle est animée. */
  blasts: { type: Array, default: () => [] },
  /** Ce qui vient d'arriver aux obstacles : [{ id, kind, type, how, x, y, from }] ; un nouveau est animé. */
  fx: { type: Array, default: () => [] },
  /** La brume qui avance : { from: 'left' | 'right', covered: colonnes couvertes, width: largeur de la carte } ou null. */
  mist: { type: Object, default: null },
  /** Rayon du halo de la torche, en cases. */
  lightRadius: { type: Number, default: 2.8 },
  /** Étage de nuit : tout est noir hors de la torche. */
  night: { type: Boolean, default: false },
  /** La zone claire de la brume qui se referme : { cx, cy, radius } en cases de la carte, ou null. */
  storm: { type: Object, default: null },
  torchLit: { type: Boolean, default: false },
  /** Met le rendu en pause (combat, fenêtre plein écran). */
  paused: { type: Boolean, default: false },
  speech: { type: String, default: '' },
  label: { type: String, default: 'Carte' },
})

const emit = defineEmits(['cell-click', 'viewport'])

const rootRef = ref(null)
const canvasRef = ref(null)
const bubbleStyle = ref({})

let renderer = null
let frameId = null
let observer = null
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')

/** Largeur d'une partie, en colonnes ; la partie où se tient le héros ; sa première colonne. */
const span = computed(() => (props.viewCols > 0 && props.viewCols < props.cols ? props.viewCols : props.cols))
const part = computed(() => {
  const last = Math.max(0, Math.ceil(props.cols / span.value) - 1)
  return Math.min(last, Math.max(0, Math.floor(props.player.x / span.value)))
})
const origin = computed(() => part.value * span.value)

/** Les cases de la partie montrée, numérotées à partir de son bord gauche. */
const viewCells = computed(() => {
  if (span.value === props.cols) return props.cells
  const from = origin.value
  const to = from + span.value
  const open = (x, y) => x >= 0 && x < props.cols && props.cells[y * props.cols + x]?.tile === '.'
  const list = []
  for (const cell of props.cells) {
    if (cell.x < from || cell.x >= to) continue
    // un passage : du sol au bord de la partie, et du sol de l'autre côté
    let passage = null
    if (cell.tile === '.') {
      if (cell.x === to - 1 && open(cell.x + 1, cell.y)) passage = 'right'
      else if (cell.x === from && open(cell.x - 1, cell.y)) passage = 'left'
    }
    list.push({ ...cell, x: cell.x - from, passage })
  }
  return list
})
const viewPlayer = computed(() => (origin.value ? { ...props.player, x: props.player.x - origin.value } : props.player))
const viewEnemies = computed(() => {
  if (span.value === props.cols) return props.enemies
  const from = origin.value
  return props.enemies.filter((enemy) => enemy.x > from - 1 && enemy.x < from + span.value).map((enemy) => ({ ...enemy, x: enemy.x - from }))
})

const viewAllies = computed(() => {
  if (span.value === props.cols) return props.allies
  const from = origin.value
  return props.allies.filter((ally) => ally.x > from - 1 && ally.x < from + span.value).map((ally) => ({ ...ally, x: ally.x - from }))
})

/** Les rochers gardent tous leur place dans la liste (même hors de la partie montrée) : le moteur de rendu
    sait ainsi qu'un rocher sorti de l'écran roule encore, et ne le fait pas voler en éclats au bord. */
const viewHazards = computed(() => (origin.value ? props.hazards.map((hazard) => ({ ...hazard, x: hazard.x - origin.value })) : props.hazards))

/** Les explosions, ramenées aux colonnes de la partie montrée. */
const viewBlasts = computed(() => {
  const from = origin.value
  if (!from) return props.blasts
  const shifted = (cells) => (cells ?? []).map(([x, y]) => [x - from, y])
  return props.blasts.map((blast) => ({ ...blast, x: blast.x - from, cells: shifted(blast.cells), broken: shifted(blast.broken), walls: shifted(blast.walls), bounced: shifted(blast.bounced) }))
})

/** Ce qui arrive aux obstacles, ramené aux colonnes de la partie montrée. */
const viewFx = computed(() => {
  const from = origin.value
  if (!from) return props.fx
  return props.fx.map((entry) => ({ ...entry, x: entry.x - from, ...(entry.from ? { from: [entry.from[0] - from, entry.from[1]] } : {}) }))
})

/** Les colonnes de la partie montrée que la brume couvre (indices de 0 à la largeur de la vue). */
const viewMist = computed(() => {
  const mist = props.mist
  if (!mist || !(mist.covered > 0)) return null
  const from = origin.value ?? 0
  const columns = []
  for (let col = 0; col < span.value; col += 1) {
    const x = col + from
    if (mist.from === 'right' ? x >= mist.width - mist.covered : x < mist.covered) columns.push(col)
  }
  return columns.length ? { columns, from: mist.from } : null
})

function fit() {
  const root = rootRef.value
  if (!root || !renderer) return
  const viewport = renderer.resize(root.clientWidth, span.value, props.rows, Math.min(window.devicePixelRatio || 1, 2), props.follow ? root.clientHeight : 0)
  if (props.follow) emit('viewport', viewport)
}

function loop(now) {
  frameId = requestAnimationFrame(loop)
  if (props.paused || document.hidden) return
  renderer.frame(
    {
      mapId: props.mapId,
      part: part.value,
      cells: viewCells.value,
      player: viewPlayer.value,
      enemies: viewEnemies.value,
      allies: viewAllies.value,
      hazards: viewHazards.value,
      blasts: viewBlasts.value,
      fx: viewFx.value,
      mist: viewMist.value,
      lightRadius: props.lightRadius,
      night: props.night,
      // (ramenée aux colonnes de la partie affichée)
      storm: props.storm ? { cx: props.storm.cx - (origin.value ?? 0), cy: props.storm.cy, radius: props.storm.radius } : null,
      torchLit: props.torchLit,
      reducedMotion: Boolean(reducedMotion?.matches),
    },
    now,
  )
  if (props.speech && !props.follow) {
    const hero = renderer.heroPosition()
    bubbleStyle.value = {
      left: `${((hero.x + 0.5) / span.value) * 100}%`,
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
  if (!cell) return
  // la case cliquée est rendue en colonnes de la carte entière
  let x = cell.x + origin.value
  // toucher le passage sur lequel on se tient, c'est franchir le bord (la case d'après n'est pas à l'écran)
  const passage = viewCells.value[cell.y * span.value + cell.x]?.passage
  if (passage && x === props.player.x && cell.y === props.player.y) x += passage === 'right' ? 1 : -1
  emit('cell-click', { x, y: cell.y })
}

function onPointerMove(event) {
  if (event.pointerType === 'touch') return renderer.setHover(null)
  const rect = canvasRef.value.getBoundingClientRect()
  renderer.setHover(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height)
}

onMounted(() => {
  renderer = createCaveRenderer(canvasRef.value)
  if (import.meta.env.DEV) canvasRef.value.__cave = renderer
  fit()
  observer = new ResizeObserver(fit)
  observer.observe(rootRef.value)
  frameId = requestAnimationFrame(loop)
})

watch(() => [span.value, props.rows], fit)

onBeforeUnmount(() => {
  if (frameId != null) cancelAnimationFrame(frameId)
  observer?.disconnect()
})
</script>

<template>
  <div ref="rootRef" class="cave" :class="{ 'cave--follow': follow }" :style="follow ? null : { aspectRatio: `${span} / ${rows}` }">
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

.cave--follow {
  position: absolute;
  inset: 0;
  height: 100%;
  box-shadow: none;
}

.cave--follow .cave__bubble {
  left: 50%;
  top: calc(50% - max(28px, 5dvh, 4vw));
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
  font: 600 0.86rem/1.25 var(--font-ui);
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
