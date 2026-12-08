<script setup>
/**
 * Une épreuve de réflexes, par-dessus le combat (voir QTE_RULES dans le moteur) : l'attaque annoncée
 * d'un boss part, et la réponse du joueur décide de ce qu'il encaisse.
 *
 *   trial : {
 *     seq                 le numéro de l'épreuve (une nouvelle épreuve : un nouveau composant)
 *     kind                'timing' — un cercle se referme sur une cible, on appuie quand il la touche
 *                         'arrows' — une flèche par météore défile vers un repère, on presse la même
 *     name                le nom de l'attaque
 *     duration            ce que dure l'épreuve (ms)
 *     arrows, beat, lead  ('arrows') les flèches, l'écart entre deux, le temps avant la première
 *     answered            le joueur a déjà répondu (partie rouverte en pleine épreuve) : on attend seulement
 *   }
 *   touch : montrer la croix de flèches à l'écran (téléphone, tablette)
 *
 * Événement : `answer` — 'perfect' | 'good' | 'miss', ou le nombre de météores esquivés. Une seule fois.
 * Clavier : Espace ou Entrée (au bon moment) ; flèches, ZQSD ou WASD (météores).
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { playSfx } from '../audio/sfx.js'
import { ARROW_KEYS, arrowPlan, judgeArrow, judgeTiming, missedArrows, timingPlan } from '../fx/reflexTrial.js'

const props = defineProps({
  trial: { type: Object, required: true },
  touch: { type: Boolean, default: false },
})
const emit = defineEmits(['answer'])

const timing = props.trial.kind !== 'arrows'
const plan = timing ? timingPlan(props.trial.duration) : arrowPlan({ arrows: props.trial.arrows, beat: props.trial.beat, lead: props.trial.lead })
/** 'play' pendant l'épreuve, puis le verdict : 'perfect' | 'good' | 'miss' (au bon moment) ou 'done' (météores). */
const verdict = ref(props.trial.answered ? 'wait' : 'play')
/** Météores : une case par flèche — vide, 'ok' (esquivé) ou 'hit' (touché). */
const played = reactive([])
const struck = ref(0)
const pressed = ref('')
/** Vrai quand l'épreuve tourne : l'écran et le chronomètre partent à la même image (voir onMounted). */
const running = ref(false)
const button = ref(null)
let startedAt = 0
let frame = 0
let timers = []
let sent = false

const dodged = computed(() => played.filter((entry) => entry === 'ok').length)
const VERDICTS = { perfect: 'Parfait', good: 'Amorti', miss: 'Raté' }
const ROTATION = { up: 0, right: 90, down: 180, left: 270 }
const PAD = ['up', 'left', 'right', 'down']
const PAD_LABEL = { up: 'Haut', left: 'Gauche', right: 'Droite', down: 'Bas' }

/** Chaque météore tombe à un endroit différent (toujours les mêmes : pas de hasard à l'écran). */
const meteors = timing
  ? []
  : plan.arrows.map((arrow) => ({
      ...arrow,
      style: {
        '--from': `${12 + ((arrow.index * 37) % 70)}%`,
        '--to': `${22 + ((arrow.index * 23) % 52)}%`,
        animationDelay: `${Math.max(0, arrow.at - 900)}ms`,
      },
    }))

const now = () => performance.now() - startedAt

function send(value) {
  if (sent) return
  sent = true
  emit('answer', value)
}

/** Au bon moment : l'appui du joueur (un seul compte). */
function strike() {
  if (!timing || verdict.value !== 'play') return
  const result = judgeTiming(now(), plan.hitAt)
  verdict.value = result
  playSfx(result === 'miss' ? 'deny' : result === 'perfect' ? 'fx-aegis' : 'fx-clang')
  send(result)
}

function settle(index, ok) {
  played[index] = ok ? 'ok' : 'hit'
  if (ok) {
    playSfx('whoosh')
  } else {
    struck.value += 1
    playSfx('crash')
  }
}

/** Météores : une direction pressée (clavier, croix à l'écran). */
function press(dir) {
  if (timing || verdict.value !== 'play') return
  pressed.value = dir
  timers.push(window.setTimeout(() => { if (pressed.value === dir) pressed.value = '' }, 140))
  const result = judgeArrow(plan, played, dir, now())
  if (result) settle(result.index, result.ok)
}

/** Le temps passe : les flèches qu'on a laissé filer sont manquées ; la pluie finie, on rend le compte. */
function tick() {
  if (verdict.value !== 'play') return
  const time = now()
  if (timing) {
    if (time > plan.endAt) {
      verdict.value = 'miss'
      playSfx('deny')
      send('miss')
      return
    }
  } else {
    for (const index of missedArrows(plan, played, time)) settle(index, false)
    if (plan.arrows.every((arrow) => played[arrow.index] !== undefined)) {
      verdict.value = 'done'
      send(dodged.value)
      return
    }
  }
  frame = window.requestAnimationFrame(tick)
}

function onKey(event) {
  if (verdict.value !== 'play') return
  if (timing) {
    if (event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) strike()
    return
  }
  const dir = ARROW_KEYS[event.key] ?? ARROW_KEYS[String(event.key).toLowerCase()]
  if (!dir) return
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) press(dir)
}

onMounted(() => {
  startedAt = performance.now()
  window.addEventListener('keydown', onKey, true)
  if (verdict.value !== 'play') return
  if (timing) button.value?.focus({ preventScroll: true })
  // L'épreuve part à la première image dessinée : le cercle, les flèches et le chronomètre démarrent
  // ensemble. Un onglet masqué ne dessine rien — elle attend qu'on y revienne (et si l'on ne revient
  // pas, le moteur tranche à la fin de son temps).
  frame = window.requestAnimationFrame(() => {
    startedAt = performance.now()
    running.value = true
    playSfx(timing ? 'fx-charge' : 'rumble')
    frame = window.requestAnimationFrame(tick)
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  window.cancelAnimationFrame(frame)
  for (const timer of timers) window.clearTimeout(timer)
  timers = []
})
</script>

<template>
  <div
    class="rt"
    :class="[`is-${trial.kind === 'arrows' ? 'arrows' : 'timing'}`, { 'is-touch': touch, 'is-running': running }]"
    :data-verdict="verdict"
    :style="timing ? { '--hit': `${plan.hitAt}ms`, '--tail': `${plan.endAt - plan.hitAt}ms` } : { '--travel': `${plan.travel}ms` }"
    role="dialog"
    aria-modal="true"
    :aria-label="trial.name"
  >
    <i :key="struck" class="rt__veil" :class="{ 'is-struck': struck > 0 }" aria-hidden="true"></i>

    <!-- la pluie : un météore par flèche, qui s'écrase quand elle atteint le repère -->
    <div v-if="!timing && verdict !== 'wait'" class="rt__sky" aria-hidden="true">
      <i v-for="meteor in meteors" :key="meteor.index" class="rt__meteor" :class="{ 'is-ok': played[meteor.index] === 'ok', 'is-hit': played[meteor.index] === 'hit' }" :style="meteor.style"></i>
    </div>

    <div class="rt__box">
      <h2 class="rt__name">{{ trial.name }}</h2>

      <!-- (partie rouverte en pleine épreuve, réponse déjà donnée : on attend que le combat reprenne) -->
      <p v-if="verdict === 'wait'" class="rt__count" role="status">…</p>

      <!-- au bon moment : le cercle se referme sur la cible -->
      <button v-else-if="timing" ref="button" type="button" class="rt__target" :disabled="verdict !== 'play'" @pointerdown.prevent="strike">
        <i class="rt__ring" aria-hidden="true"></i>
        <i class="rt__core" aria-hidden="true"></i>
        <span class="rt__label">
          <template v-if="verdict === 'play'">Parer<kbd class="rt__key">Espace</kbd></template>
          <template v-else>{{ VERDICTS[verdict] ?? '…' }}</template>
        </span>
      </button>

      <!-- pluie de météores : les flèches défilent vers le repère -->
      <template v-else>
        <div class="rt__lane" aria-hidden="true">
          <i class="rt__mark"></i>
          <span
            v-for="arrow in plan.arrows"
            :key="arrow.index"
            class="rt__arrow"
            :class="{ 'is-ok': played[arrow.index] === 'ok', 'is-hit': played[arrow.index] === 'hit' }"
            :style="{ animationDelay: `${arrow.at - plan.travel}ms` }"
          >
            <svg viewBox="0 0 24 24" :style="{ transform: `rotate(${ROTATION[arrow.dir]}deg)` }"><path d="M12 2l9 10h-5.5v10h-7V12H3z" /></svg>
          </span>
        </div>
        <p class="rt__count" role="status">
          <b>{{ dodged }}</b> / {{ plan.arrows.length }}
        </p>
        <div class="rt__pad">
          <button
            v-for="dir in PAD"
            :key="dir"
            type="button"
            class="rt__pad-key"
            :class="[`is-${dir}`, { 'is-down': pressed === dir }]"
            :aria-label="PAD_LABEL[dir]"
            :disabled="verdict !== 'play'"
            @pointerdown.prevent="press(dir)"
          >
            <svg viewBox="0 0 24 24" :style="{ transform: `rotate(${ROTATION[dir]}deg)` }" aria-hidden="true"><path d="M12 2l9 10h-5.5v10h-7V12H3z" /></svg>
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.rt {
  position: fixed;
  inset: 0;
  /* au-dessus du combat (160), sous la cinématique d'un boss (400) */
  z-index: 300;
  display: grid;
  place-items: center;
  overflow: hidden;
  color: #fff1dc;
  font-family: var(--font-ui, sans-serif);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.rt__veil {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at 50% 55%, rgba(34, 7, 0, 0.74), rgba(8, 2, 0, 0.93));
  animation: rt-veil-in 220ms ease-out both;
}

.rt__veil.is-struck {
  animation: rt-struck 380ms ease-out both;
}

.rt__box {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 1rem;
  width: min(92vw, 34rem);
}

.rt__name {
  margin: 0;
  color: #ffd27a;
  font: 700 clamp(1.3rem, 4.6vw, 2rem) / 1.15 var(--font-heading, serif);
  letter-spacing: 0.03em;
  text-align: center;
  text-shadow: 0 2px 0 #000, 0 0 18px rgba(255, 90, 0, 0.7);
  text-wrap: balance;
  animation: rt-rise 320ms ease-out both;
}

/* tant que l'épreuve n'est pas partie, rien ne bouge : l'écran et le chronomètre démarrent à la même image */
.rt:not(.is-running) .rt__ring,
.rt:not(.is-running) .rt__arrow,
.rt:not(.is-running) .rt__meteor {
  animation-play-state: paused;
}

/* ── au bon moment ── */
.rt__target {
  position: relative;
  display: grid;
  place-items: center;
  width: min(52vw, 13rem);
  aspect-ratio: 1;
  border: 0;
  padding: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.rt__target:focus-visible {
  outline: none;
}

.rt__core {
  position: absolute;
  inset: 22%;
  border: 0.28rem solid #ffd27a;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 150, 40, 0.5), rgba(120, 20, 0, 0.55));
  box-shadow: 0 0 1.4rem rgba(255, 110, 20, 0.7), inset 0 0 1rem rgba(255, 220, 140, 0.35);
}

.rt__ring {
  position: absolute;
  inset: 22%;
  border: 0.34rem solid #fff3c4;
  border-radius: 50%;
  box-shadow: 0 0 1rem rgba(255, 200, 90, 0.9);
  /* il arrive sur la cible à l'instant --hit, puis se referme et s'éteint */
  animation: rt-close var(--hit) linear both, rt-fade var(--tail) linear var(--hit) forwards;
}

.rt__label {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 0.3rem;
  font: 700 1.15rem/1 var(--font-heading, serif);
  text-shadow: 0 2px 0 #000;
}

.rt__key {
  border: 1px solid rgba(255, 226, 170, 0.6);
  border-radius: 0.2rem;
  padding: 0.12rem 0.4rem;
  background: rgba(0, 0, 0, 0.45);
  color: #ffe2aa;
  font: 600 0.8rem/1.2 var(--font-ui, sans-serif);
}

.rt.is-touch .rt__key {
  display: none;
}

.rt[data-verdict='perfect'] .rt__core {
  border-color: #b9ffb0;
  background: radial-gradient(circle, rgba(170, 255, 150, 0.7), rgba(20, 90, 20, 0.6));
  box-shadow: 0 0 2rem rgba(150, 255, 130, 0.9);
  animation: rt-pop 360ms ease-out both;
}

.rt[data-verdict='good'] .rt__core {
  border-color: #ffe08a;
  box-shadow: 0 0 1.8rem rgba(255, 210, 110, 0.9);
  animation: rt-pop 360ms ease-out both;
}

.rt[data-verdict='miss'] .rt__core {
  border-color: #ff8a70;
  background: radial-gradient(circle, rgba(255, 90, 60, 0.6), rgba(90, 0, 0, 0.7));
  animation: rt-shake 320ms linear both;
}

.rt:not([data-verdict='play']) .rt__ring {
  animation-play-state: paused;
  opacity: 0.35;
}

/* ── pluie de météores ── */
.rt__sky {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.rt__meteor {
  position: absolute;
  top: -12%;
  left: var(--from);
  width: clamp(1rem, 3.4vw, 1.7rem);
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(circle at 60% 60%, #fff6c4, #ffb42a 35%, #e8400a 65%, #5c1a08);
  box-shadow: 0 0 1.2rem rgba(255, 110, 20, 0.9), -0.6rem -1.4rem 1.2rem rgba(255, 90, 0, 0.5), -1.1rem -2.6rem 1.6rem rgba(255, 60, 0, 0.3);
  opacity: 0;
  animation: rt-fall 900ms cubic-bezier(0.5, 0, 0.9, 0.6) both;
}

.rt__meteor.is-ok {
  filter: saturate(0.5) brightness(0.8);
}

.rt__lane {
  position: relative;
  width: 100%;
  height: clamp(4rem, 15vw, 5.2rem);
  overflow: hidden;
  border: 0.18rem solid #8a3a12;
  background: linear-gradient(180deg, rgba(40, 10, 2, 0.9), rgba(90, 24, 6, 0.85) 50%, rgba(40, 10, 2, 0.9));
  box-shadow: inset 0 0 1.2rem rgba(0, 0, 0, 0.7), 0 0 1.4rem rgba(255, 80, 0, 0.35);
}

.rt__mark {
  position: absolute;
  top: 8%;
  bottom: 8%;
  left: 20%;
  width: clamp(3rem, 12vw, 4.2rem);
  translate: -50% 0;
  border: 0.22rem solid #ffd27a;
  border-radius: 0.3rem;
  background: rgba(255, 190, 80, 0.12);
  box-shadow: 0 0 1rem rgba(255, 190, 80, 0.6);
}

.rt__arrow {
  position: absolute;
  top: 50%;
  left: 100%;
  display: grid;
  place-items: center;
  width: clamp(2.5rem, 10vw, 3.5rem);
  aspect-ratio: 1;
  translate: -50% -50%;
  /* 100 % → 20 % (le repère) en --travel, puis elle continue de filer : une course et demie */
  animation: rt-scroll calc(var(--travel) * 1.5) linear both;
}

.rt__arrow svg,
.rt__pad-key svg {
  width: 82%;
  height: 82%;
  fill: #ffe9b8;
  stroke: #3a1206;
  stroke-width: 1.4;
  stroke-linejoin: round;
  filter: drop-shadow(0 0 0.35rem rgba(255, 140, 30, 0.9));
}

.rt__arrow.is-ok {
  animation: rt-arrow-ok 300ms ease-out both;
}

.rt__arrow.is-ok svg {
  fill: #b9ffb0;
  filter: drop-shadow(0 0 0.5rem rgba(140, 255, 120, 0.95));
}

.rt__arrow.is-hit {
  animation: rt-arrow-hit 320ms ease-out both;
}

.rt__arrow.is-hit svg {
  fill: #ff7a5c;
  filter: drop-shadow(0 0 0.5rem rgba(255, 60, 30, 0.95));
}

.rt__count {
  margin: 0;
  font: 700 1.1rem/1 var(--font-heading, serif);
  color: #ffe2aa;
  text-shadow: 0 2px 0 #000;
}

.rt__count b {
  color: #b9ffb0;
  font-size: 1.5rem;
}

/* la croix de flèches : toujours cliquable, grande sous le pouce sur téléphone */
.rt__pad {
  display: grid;
  grid-template-areas: '. up .' 'left . right' '. down .';
  gap: 0.3rem;
  justify-content: center;
}

.rt__pad-key {
  display: grid;
  place-items: center;
  width: clamp(3.4rem, 17vw, 4.4rem);
  aspect-ratio: 1;
  border: 0.16rem solid #b46a2a;
  border-radius: 0.5rem;
  padding: 0;
  background: linear-gradient(180deg, #5a2a12, #2e1206);
  box-shadow: 0 0.25rem 0 #1a0803, 0 0 0.8rem rgba(255, 90, 0, 0.25);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.rt__pad-key.is-up { grid-area: up; }
.rt__pad-key.is-left { grid-area: left; }
.rt__pad-key.is-right { grid-area: right; }
.rt__pad-key.is-down { grid-area: down; }

.rt__pad-key.is-down,
.rt__pad-key:active {
  translate: 0 0.2rem;
  border-color: #ffd27a;
  box-shadow: 0 0.05rem 0 #1a0803, 0 0 1rem rgba(255, 190, 80, 0.7);
}

.rt:not(.is-touch) .rt__pad-key {
  width: 2.9rem;
}

/* téléphone couché : la piste à gauche, la croix à droite */
@media (orientation: landscape) and (max-height: 520px) {
  .rt__box {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 1.2rem;
    row-gap: 0.4rem;
    width: min(94vw, 46rem);
  }

  .rt__name {
    grid-column: 1 / -1;
    font-size: 1.25rem;
  }

  .rt.is-timing .rt__box {
    grid-template-columns: 1fr;
  }

  .rt__target {
    width: min(44vh, 11rem);
  }

  .rt__pad {
    grid-row: 2 / span 2;
    grid-column: 2;
  }

  .rt__pad-key {
    width: clamp(3rem, 15vh, 3.8rem);
  }
}

@keyframes rt-veil-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes rt-struck {
  0% { background: radial-gradient(ellipse at 50% 55%, rgba(255, 60, 0, 0.55), rgba(120, 10, 0, 0.9)); }
  100% { background: radial-gradient(ellipse at 50% 55%, rgba(34, 7, 0, 0.74), rgba(8, 2, 0, 0.93)); }
}

@keyframes rt-rise {
  from { opacity: 0; translate: 0 0.6rem; }
  to { opacity: 1; translate: 0 0; }
}

@keyframes rt-close {
  from { scale: 2.5; opacity: 0.25; }
  to { scale: 1; opacity: 1; }
}

@keyframes rt-fade {
  from { scale: 1; opacity: 1; }
  to { scale: 0.72; opacity: 0; }
}

@keyframes rt-pop {
  0% { scale: 1; }
  40% { scale: 1.16; }
  100% { scale: 1; }
}

@keyframes rt-shake {
  0%, 100% { translate: 0 0; }
  20% { translate: -0.4rem 0; }
  40% { translate: 0.4rem 0; }
  60% { translate: -0.25rem 0; }
  80% { translate: 0.25rem 0; }
}

@keyframes rt-scroll {
  from { left: 100%; }
  to { left: -20%; }
}

@keyframes rt-arrow-ok {
  from { left: 20%; opacity: 1; scale: 1; }
  to { left: 20%; opacity: 0; scale: 1.5; translate: -50% -130%; }
}

@keyframes rt-arrow-hit {
  from { left: 20%; opacity: 1; scale: 1.2; }
  to { left: 12%; opacity: 0; scale: 0.7; }
}

@keyframes rt-fall {
  0% { opacity: 0; top: -12%; left: var(--from); }
  12% { opacity: 1; }
  92% { opacity: 1; top: 58%; left: var(--to); scale: 1; }
  100% { opacity: 0; top: 62%; left: var(--to); scale: 2.4; }
}
</style>
