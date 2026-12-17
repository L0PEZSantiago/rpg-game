<script setup>
import { onBeforeUnmount, reactive, ref } from 'vue'

/**
 * Pad directionnel tactile : un socle de pierre gravé d'une croix et un pommeau
 * qui suit le pouce comme un joystick. La direction est verrouillée sur 4 axes
 * (le jeu se joue case par case) ; maintenir = avancer en continu.
 *
 * Émet `press(dx, dy)` à chaque changement de direction et `release` au relâchement.
 */
const emit = defineEmits(['press', 'release'])

const VECTORS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
const ORDER = ['up', 'right', 'down', 'left']

const baseRef = ref(null)
const direction = ref(null)
const knob = reactive({ x: 0, y: 0 })
const held = ref(false)
let pointerId = null

function setDirection(next) {
  if (next === direction.value) return
  direction.value = next
  if (next) {
    emit('press', ...VECTORS[next])
    navigator.vibrate?.(6)
  } else {
    emit('release')
  }
}

function track(event) {
  const rect = baseRef.value.getBoundingClientRect()
  const vx = event.clientX - (rect.left + rect.width / 2)
  const vy = event.clientY - (rect.top + rect.height / 2)
  const length = Math.hypot(vx, vy)
  const reach = rect.width * 0.26
  const scale = length > reach ? reach / length : 1
  knob.x = vx * scale
  knob.y = vy * scale

  if (length < rect.width * 0.1) {
    setDirection(null)
    return
  }
  // hystérésis : il faut dépasser nettement la diagonale pour changer d'axe
  const horizontal = direction.value === 'left' || direction.value === 'right'
  const bias = direction.value ? (horizontal ? 1.3 : 1 / 1.3) : 1
  if (Math.abs(vx) * bias > Math.abs(vy)) setDirection(vx > 0 ? 'right' : 'left')
  else setDirection(vy > 0 ? 'down' : 'up')
}

function onPointerDown(event) {
  if (pointerId != null) return
  pointerId = event.pointerId
  held.value = true
  baseRef.value.setPointerCapture?.(pointerId)
  track(event)
}

function onPointerMove(event) {
  if (event.pointerId === pointerId) track(event)
}

function reset(event) {
  if (event && event.pointerId !== pointerId) return
  pointerId = null
  held.value = false
  knob.x = 0
  knob.y = 0
  setDirection(null)
}

/**
 * Un doigt qui se lève vaut, pour le navigateur, un « clic » sur ce qui se trouve alors dessous. Si le
 * pas vient d'ouvrir une fenêtre (portail, coffre…), ce clic tombait sur son fond et la refermait
 * aussitôt. Le pad garde ses appuis pour lui : aucun clic n'en sort.
 */
function swallow(event) {
  if (event.cancelable) event.preventDefault()
}

onBeforeUnmount(() => reset())
</script>

<template>
  <div
    ref="baseRef"
    class="rpg-pad"
    :class="{ 'is-held': held }"
    role="group"
    aria-label="Pad de déplacement"
    @pointerdown.prevent="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="reset"
    @pointercancel="reset"
    @lostpointercapture="reset"
    @touchstart="swallow"
    @touchend="swallow"
    @contextmenu.prevent
  >
    <span
      v-for="name in ORDER"
      :key="name"
      class="rpg-pad__arrow"
      :class="[`rpg-pad__arrow--${name}`, direction === name && 'is-active']"
      aria-hidden="true"
    ></span>
    <span class="rpg-pad__knob" :style="{ translate: `${knob.x}px ${knob.y}px` }" aria-hidden="true"></span>
  </div>
</template>

<style>
.rpg-pad {
  --size: clamp(144px, 40vw, 190px);
  --u: calc(var(--size) / 48);
  position: relative;
  flex: none;
  width: var(--size);
  height: var(--size);
  border-radius: 50%;
  background: var(--img-pad-base) center / 100% 100% no-repeat;
  image-rendering: pixelated;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  cursor: pointer;
  filter: drop-shadow(0 calc(var(--u) * 2) 0 rgba(0, 0, 0, 0.45));
}

.rpg-pad__arrow {
  position: absolute;
  top: 50%;
  left: 50%;
  width: calc(var(--u) * 9);
  height: calc(var(--u) * 6);
  margin: calc(var(--u) * -3) 0 0 calc(var(--u) * -4.5);
  background: var(--img-chevron) center / 100% 100% no-repeat;
  opacity: 0.4;
  pointer-events: none;
  transition: opacity 80ms steps(2);
}

.rpg-pad__arrow--up {
  transform: translateY(calc(var(--u) * -13.5)) rotate(180deg);
}

.rpg-pad__arrow--down {
  transform: translateY(calc(var(--u) * 13.5));
}

.rpg-pad__arrow--left {
  transform: translateX(calc(var(--u) * -13.5)) rotate(90deg);
}

.rpg-pad__arrow--right {
  transform: translateX(calc(var(--u) * 13.5)) rotate(-90deg);
}

.rpg-pad__arrow.is-active {
  opacity: 1;
  filter: drop-shadow(0 0 4px rgba(255, 190, 80, 0.95));
}

.rpg-pad__knob {
  position: absolute;
  top: 50%;
  left: 50%;
  width: calc(var(--u) * 18);
  height: calc(var(--u) * 18);
  margin: calc(var(--u) * -9) 0 0 calc(var(--u) * -9);
  background: var(--img-medallion-gold) center / 100% 100% no-repeat;
  pointer-events: none;
  transition: translate 140ms steps(4);
}

.rpg-pad.is-held .rpg-pad__knob {
  transition: none;
  filter: brightness(1.15) drop-shadow(0 0 6px rgba(255, 170, 60, 0.7));
}
</style>
