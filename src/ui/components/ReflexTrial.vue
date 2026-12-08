<script setup>
/**
 * Une épreuve de réflexes, par-dessus le combat (voir QTE_RULES dans le moteur) : l'attaque annoncée
 * d'un boss part, et la réponse du joueur décide de ce qu'il encaisse. Elle a son propre décor, opaque :
 * rien du combat ne transparaît tant qu'elle dure.
 *
 *   trial : {
 *     seq                 le numéro de l'épreuve (une nouvelle épreuve : un nouveau composant)
 *     kind                'timing' — la cible charge, un cercle surgit et se referme sur elle : on appuie quand il la touche
 *                         'arrows' — les météores tombent dans quatre couloirs (← ↓ ↑ →) vers une ligne :
 *                                    on presse la flèche d'un météore quand il est sur la ligne
 *     name                le nom de l'attaque
 *     duration            ce que dure l'épreuve (ms)
 *     phase               la phase du boss (le cercle se referme plus vite)
 *     arrows, times       ('arrows') la flèche de chaque météore, l'instant où il est sur la ligne
 *     beat, lead          ('arrows') l'écart normal entre deux météores, le temps avant le premier
 *     answered            le joueur a déjà répondu (partie rouverte en pleine épreuve) : on attend seulement
 *   }
 *   touch : écran tactile — chaque couloir porte une grande touche sous le pouce
 *
 * Événement : `answer` (réponse, seq) — 'perfect' | 'good' | 'miss', ou le nombre de météores esquivés.
 * Une seule fois, un instant après la fin : le verdict se lit avant que le combat reprenne.
 * Clavier : Espace ou Entrée (au bon moment) ; flèches, ZQSD ou WASD (météores).
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { playSfx } from '../audio/sfx.js'
import { ARROW_KEYS, ARROW_LANES, arrowPlan, judgeArrow, judgeTiming, missedArrows, timingPlan } from '../fx/reflexTrial.js'

const props = defineProps({
  trial: { type: Object, required: true },
  touch: { type: Boolean, default: false },
})
const emit = defineEmits(['answer'])

/** Le temps que le verdict reste à l'écran avant que la réponse parte (et que le combat reprenne). */
const VERDICT_MS = 480

const timing = props.trial.kind !== 'arrows'
const plan = timing
  ? timingPlan(props.trial.duration, Math.random, props.trial.phase)
  : arrowPlan({ arrows: props.trial.arrows, times: props.trial.times, beat: props.trial.beat, lead: props.trial.lead })
/** 'play' pendant l'épreuve, puis le verdict : 'perfect' | 'good' | 'miss' (au bon moment) ou 'done' (météores). */
const verdict = ref(props.trial.answered ? 'wait' : 'play')
/** Météores : une case par météore — vide, 'ok' (esquivé) ou 'hit' (touché). */
const played = reactive([])
const struck = ref(0)
/** Les couloirs dont la touche est enfoncée, et le dernier éclat de chacun ({ id, kind }). */
const down = reactive({})
const sparks = reactive({})
/** Vrai quand l'épreuve tourne : l'écran et le chronomètre partent à la même image (voir onMounted). */
const running = ref(false)
/** La réponse est partie et le combat n'a pas repris : d'autres jouent encore. */
const waiting = ref(false)
const root = ref(null)
const field = ref(null)
let startedAt = 0
let frame = 0
let timers = []
let sent = false
let pending = null
let sparkId = 0

const dodged = computed(() => played.filter((entry) => entry === 'ok').length)
const VERDICTS = { perfect: 'Parfait', good: 'Amorti', miss: 'Raté' }
const ROTATION = { up: 0, right: 90, down: 180, left: 270 }
const LANE_LABEL = { up: 'Haut', left: 'Gauche', right: 'Droite', down: 'Bas' }
const ARROW_PATH = 'M12 2l9 10h-5.5v10h-7V12H3z'
/** Les météores de chaque couloir. */
const lanes = Object.fromEntries(ARROW_LANES.map((lane) => [lane, timing ? [] : plan.arrows.filter((arrow) => arrow.dir === lane)]))

const now = () => performance.now() - startedAt
const later = (fn, ms) => {
  const timer = window.setTimeout(fn, ms)
  timers.push(timer)
  return timer
}

function send(value) {
  if (sent) return
  sent = true
  pending = null
  emit('answer', value, props.trial.seq)
  later(() => { waiting.value = true }, 900)
}

/** Le verdict est tombé : il se lit un instant, puis la réponse part. */
function conclude(value) {
  pending = { value }
  later(() => send(value), VERDICT_MS)
}

/** Au bon moment : l'appui du joueur (un seul compte). */
function strike() {
  if (!timing || verdict.value !== 'play' || !running.value) return
  const result = judgeTiming(now(), plan.hitAt)
  verdict.value = result
  playSfx(result === 'miss' ? 'deny' : result === 'perfect' ? 'fx-aegis' : 'fx-clang')
  conclude(result)
}

function shake() {
  field.value?.animate?.(
    [{ transform: 'translate(0, 0)' }, { transform: 'translate(-0.35rem, 0.12rem)' }, { transform: 'translate(0.3rem, -0.1rem)' }, { transform: 'translate(-0.15rem, 0)' }, { transform: 'translate(0, 0)' }],
    { duration: 220, easing: 'ease-out' },
  )
}

function settle(index, ok) {
  played[index] = ok ? 'ok' : 'hit'
  sparkId += 1
  sparks[plan.arrows[index].dir] = { id: sparkId, kind: ok ? 'ok' : 'hit' }
  if (ok) {
    playSfx('whoosh')
  } else {
    struck.value += 1
    playSfx('crash')
    shake()
  }
}

/** Météores : une flèche pressée (clavier, couloir touché). */
function press(dir) {
  if (timing || verdict.value !== 'play' || !running.value) return
  down[dir] = true
  later(() => { down[dir] = false }, 130)
  const result = judgeArrow(plan, played, dir, now())
  if (result) settle(result.index, result.ok)
}

/** Le temps passe : les météores qu'on a laissé passer touchent ; la pluie finie, on rend le compte. */
function tick() {
  if (verdict.value !== 'play') return
  const time = now()
  if (timing) {
    if (time > plan.endAt) {
      verdict.value = 'miss'
      playSfx('deny')
      conclude('miss')
      return
    }
  } else {
    for (const index of missedArrows(plan, played, time)) settle(index, false)
    if (plan.arrows.every((arrow) => played[arrow.index] !== undefined)) {
      verdict.value = 'done'
      conclude(dodged.value)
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

/** Au bon moment : tout l'écran est la touche (le pouce n'a pas à viser). */
function onPointer(event) {
  if (!timing) return
  event.preventDefault()
  strike()
}

onMounted(() => {
  startedAt = performance.now()
  window.addEventListener('keydown', onKey, true)
  // (aucun bouton du combat ne garde le clavier pendant l'épreuve)
  root.value?.focus?.({ preventScroll: true })
  if (verdict.value !== 'play') return
  // L'épreuve part à la première image dessinée : le cercle, les météores et le chronomètre démarrent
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
  // (retirée avant que le verdict ait fini de se lire : la réponse part quand même)
  if (pending && !sent) {
    sent = true
    emit('answer', pending.value, props.trial.seq)
  }
})
</script>

<template>
  <div
    ref="root"
    class="rt"
    :class="[`is-${timing ? 'timing' : 'arrows'}`, { 'is-touch': touch, 'is-running': running }]"
    :data-verdict="verdict"
    :style="timing
      ? { '--show': `${plan.showAt}ms`, '--close': `${plan.close}ms`, '--hit': `${plan.hitAt}ms`, '--tail': `${plan.endAt - plan.hitAt}ms` }
      : { '--travel': `${plan.travel}ms` }"
    role="dialog"
    aria-modal="true"
    :aria-label="trial.name"
    tabindex="-1"
    @pointerdown="onPointer"
    @contextmenu.prevent
  >
    <i class="rt__sky" aria-hidden="true"></i>
    <i :key="struck" class="rt__flash" :class="{ 'is-struck': struck > 0 }" aria-hidden="true"></i>

    <header class="rt__head">
      <h2 class="rt__name">{{ trial.name }}</h2>
      <!-- un jalon par météore : esquivé, touché, ou encore à venir -->
      <ol v-if="!timing && verdict !== 'wait'" class="rt__pips" :aria-label="`${dodged} sur ${plan.arrows.length}`">
        <li v-for="arrow in plan.arrows" :key="arrow.index" :class="played[arrow.index] ? `is-${played[arrow.index]}` : ''"></li>
      </ol>
    </header>

    <!-- (partie rouverte en pleine épreuve, réponse déjà donnée : on attend que le combat reprenne) -->
    <p v-if="verdict === 'wait'" class="rt__wait" role="status"><i></i><i></i><i></i></p>

    <!-- au bon moment : la cible charge, le cercle surgit et se referme sur elle -->
    <div v-else-if="timing" class="rt__duel">
      <div class="rt__target">
        <i class="rt__ring" aria-hidden="true"></i>
        <i class="rt__core" aria-hidden="true"></i>
        <span class="rt__label" role="status">{{ verdict === 'play' ? 'Parer' : VERDICTS[verdict] ?? '' }}</span>
      </div>
      <kbd v-if="verdict === 'play'" class="rt__key">Espace</kbd>
      <p v-else-if="waiting" class="rt__wait" role="status"><i></i><i></i><i></i></p>
    </div>

    <!-- pluie de météores : quatre couloirs, une ligne -->
    <div v-else ref="field" class="rt__field">
      <div
        v-for="lane in ARROW_LANES"
        :key="lane"
        class="rt__lane"
        :class="[`is-${lane}`, { 'is-pressed': down[lane] }]"
        role="button"
        :aria-label="LANE_LABEL[lane]"
        :aria-disabled="verdict !== 'play'"
        @pointerdown.prevent="press(lane)"
      >
        <span class="rt__fall" aria-hidden="true">
          <i class="rt__goal">
            <svg viewBox="0 0 24 24" :style="{ transform: `rotate(${ROTATION[lane]}deg)` }"><path :d="ARROW_PATH" /></svg>
          </i>
          <span
            v-for="arrow in lanes[lane]"
            :key="arrow.index"
            class="rt__rail"
            :class="played[arrow.index] ? `is-${played[arrow.index]}` : ''"
            :style="{ animationDelay: `${arrow.at - plan.travel}ms` }"
          >
            <i class="rt__meteor">
              <s class="rt__tail"></s>
              <b class="rt__rock">
                <svg viewBox="0 0 24 24" :style="{ transform: `rotate(${ROTATION[lane]}deg)` }"><path :d="ARROW_PATH" /></svg>
              </b>
            </i>
          </span>
          <i v-if="sparks[lane]" :key="sparks[lane].id" class="rt__spark" :class="`is-${sparks[lane].kind}`"></i>
        </span>
        <span class="rt__pad" aria-hidden="true">
          <svg viewBox="0 0 24 24" :style="{ transform: `rotate(${ROTATION[lane]}deg)` }"><path :d="ARROW_PATH" /></svg>
        </span>
      </div>
      <p v-if="verdict === 'done'" class="rt__score" role="status">
        <b>{{ dodged }}</b><span>/ {{ plan.arrows.length }}</span>
        <span v-if="waiting" class="rt__wait"><i></i><i></i><i></i></span>
      </p>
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
  grid-template-rows: auto minmax(0, 1fr);
  justify-items: center;
  gap: 0.9rem;
  box-sizing: border-box;
  padding: max(1.1rem, env(safe-area-inset-top)) max(0.75rem, env(safe-area-inset-right)) max(0.9rem, env(safe-area-inset-bottom)) max(0.75rem, env(safe-area-inset-left));
  overflow: hidden;
  outline: none;
  color: #fff1dc;
  font-family: var(--font-ui, sans-serif);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  animation: rt-in 200ms ease-out;
}

.rt.is-timing {
  cursor: pointer;
}

/* ── le décor : un ciel d'enfer, opaque ── */
.rt__sky {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background:
    radial-gradient(95% 55% at 50% -10%, rgba(255, 98, 16, 0.4), rgba(122, 24, 4, 0.2) 55%, transparent 100%),
    radial-gradient(70% 45% at 50% 108%, rgba(160, 36, 4, 0.35), transparent 100%),
    linear-gradient(180deg, #2b0903 0%, #170502 55%, #080201 100%);
}


.rt__flash {
  position: absolute;
  inset: 0;
  /* un coup reçu rougit les bords de l'écran : le centre, où tombent les météores, reste lisible */
  background: radial-gradient(ellipse at 50% 50%, rgba(255, 60, 0, 0) 38%, rgba(255, 56, 0, 0.6) 100%);
  opacity: 0;
  pointer-events: none;
}

.rt__flash.is-struck {
  animation: rt-struck 340ms ease-out both;
}

/* ── l'en-tête : le nom de l'attaque, un jalon par météore ── */
.rt__head {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 0.65rem;
  min-width: 0;
}

.rt__name {
  margin: 0;
  color: #ffd27a;
  font: 700 clamp(1.35rem, 5vw, 2rem) / 1.1 var(--font-heading, serif);
  letter-spacing: 0.04em;
  text-align: center;
  text-shadow: 0 2px 0 #000, 0 0 18px rgba(255, 90, 0, 0.7);
  text-wrap: balance;
}

.rt__pips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.42rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rt__pips li {
  width: 0.62rem;
  height: 0.62rem;
  border: 1px solid rgba(255, 214, 150, 0.6);
  background: rgba(255, 214, 150, 0.08);
  rotate: 45deg;
  transition: background 120ms, border-color 120ms, scale 160ms;
}

.rt__pips li.is-ok {
  border-color: #eaffe4;
  background: #b4ffa8;
  box-shadow: 0 0 0.45rem rgba(150, 255, 130, 0.85);
}

.rt__pips li.is-hit {
  border-color: #ff8a70;
  background: #c8240e;
  scale: 0.78;
}

/* tant que l'épreuve n'est pas partie, rien ne bouge : l'écran et le chronomètre démarrent à la même image */
.rt:not(.is-running) .rt__ring,
.rt:not(.is-running) .rt__rail {
  animation-play-state: paused;
}

/* trois points qui battent : d'autres jouent encore */
.rt__wait {
  display: flex;
  justify-content: center;
  gap: 0.4rem;
  margin: 0;
  align-self: center;
}

.rt__wait i {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: #ffd27a;
  animation: rt-dot 900ms ease-in-out infinite;
}

.rt__wait i:nth-child(2) { animation-delay: 150ms; }
.rt__wait i:nth-child(3) { animation-delay: 300ms; }

/* ── au bon moment ── */
.rt__duel {
  position: relative;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 1.4rem;
}

.rt__target {
  position: relative;
  display: grid;
  place-items: center;
  width: min(62vw, 44vh, 15rem);
  aspect-ratio: 1;
}

.rt__core {
  position: absolute;
  inset: 24%;
  border: 0.28rem solid #ffd27a;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 150, 40, 0.5), rgba(120, 20, 0, 0.55));
  box-shadow: 0 0 1.4rem rgba(255, 110, 20, 0.7), inset 0 0 1rem rgba(255, 220, 140, 0.35);
}

/* la cible charge tant que rien n'est joué */
.rt[data-verdict='play'] .rt__core {
  animation: rt-charge 560ms ease-in-out infinite alternate;
}

.rt__ring {
  position: absolute;
  inset: 24%;
  border: 0.34rem solid #fff3c4;
  border-radius: 50%;
  box-shadow: 0 0 1rem rgba(255, 200, 90, 0.9);
  /* il surgit à l'instant --show, touche la cible à --hit, puis se referme et s'éteint */
  animation: rt-close var(--close) linear var(--show) both, rt-fade var(--tail) linear var(--hit) forwards;
}

.rt__label {
  position: relative;
  font: 700 1.2rem/1 var(--font-heading, serif);
  letter-spacing: 0.04em;
  text-shadow: 0 2px 0 #000;
}

.rt__key {
  border: 1px solid rgba(255, 226, 170, 0.6);
  border-radius: 0.25rem;
  padding: 0.2rem 0.7rem;
  background: rgba(0, 0, 0, 0.45);
  color: #ffe2aa;
  font: 600 0.9rem/1.3 var(--font-ui, sans-serif);
}

.rt.is-touch .rt__key {
  display: none;
}

.rt[data-verdict='perfect'] .rt__core {
  border-color: #b9ffb0;
  background: radial-gradient(circle, rgba(170, 255, 150, 0.7), rgba(20, 90, 20, 0.6));
  box-shadow: 0 0 2.2rem rgba(150, 255, 130, 0.95);
  animation: rt-pop 360ms ease-out both;
}

.rt[data-verdict='good'] .rt__core {
  border-color: #ffe08a;
  box-shadow: 0 0 1.9rem rgba(255, 210, 110, 0.95);
  animation: rt-pop 360ms ease-out both;
}

.rt[data-verdict='miss'] .rt__core {
  border-color: #ff8a70;
  background: radial-gradient(circle, rgba(255, 90, 60, 0.6), rgba(90, 0, 0, 0.7));
  animation: rt-shake 320ms linear both;
}

.rt:not([data-verdict='play']) .rt__ring {
  animation-play-state: paused;
  opacity: 0.3;
}

/* ── pluie de météores ── */
.rt__field {
  --cell: clamp(3rem, 16vw, 4.25rem);
  /* la place sous la ligne : le météore qu'on laisse passer s'y écrase */
  --below: calc(var(--cell) * 0.55);
  --pad: clamp(3.6rem, 19vw, 4.6rem);
  position: relative;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-self: center;
  width: min(100%, 27rem);
  height: min(100%, 38rem);
  border: solid rgba(255, 140, 60, 0.4);
  border-width: 0 1px 1px;
  border-image: linear-gradient(180deg, rgba(255, 140, 60, 0), rgba(255, 140, 60, 0.45) 30%) 1;
  background: linear-gradient(180deg, rgba(70, 16, 4, 0), rgba(70, 16, 4, 0.5));
}

/* sur téléphone, les touches sont tout en bas de l'écran, sous le pouce */
.rt.is-touch .rt__field {
  align-self: end;
  height: 100%;
}

.rt__lane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  cursor: pointer;
  transition: background 90ms;
}

.rt__lane + .rt__lane {
  border-left: 1px solid;
  border-image: linear-gradient(180deg, rgba(255, 140, 60, 0), rgba(255, 140, 60, 0.2) 30%) 1;
}

.rt__lane.is-pressed {
  background: linear-gradient(180deg, rgba(255, 170, 70, 0), rgba(255, 170, 70, 0.16));
}

.rt[data-verdict='done'] .rt__lane {
  opacity: 0.3;
  transition: opacity 240ms;
}

.rt__fall {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  /* les météores naissent en fondu, tout en haut */
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 16%);
  mask-image: linear-gradient(to bottom, transparent 0, #000 16%);
}

/* la ligne : là où le météore doit être quand on presse sa flèche */
.rt__fall::after {
  content: '';
  position: absolute;
  right: 0;
  bottom: calc(var(--below) + var(--cell) / 2);
  left: 0;
  height: 2px;
  translate: 0 50%;
  background: rgba(255, 196, 110, 0.5);
  box-shadow: 0 0 0.6rem rgba(255, 130, 30, 0.8);
}

.rt__goal,
.rt__meteor,
.rt__spark {
  position: absolute;
  bottom: 0;
  left: 50%;
  width: var(--cell);
  aspect-ratio: 1;
  translate: -50% 0;
}

.rt__goal,
.rt__spark {
  bottom: var(--below);
}

.rt__goal {
  z-index: 1;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  border: 0.18rem solid rgba(255, 228, 176, 0.9);
  border-radius: 50%;
  background: rgba(20, 5, 1, 0.82);
  box-shadow: 0 0 0.8rem rgba(255, 170, 60, 0.4), inset 0 0 0.7rem rgba(255, 170, 60, 0.28);
  transition: scale 80ms, border-color 80ms, background 80ms;
}

.rt__goal svg {
  width: 58%;
  height: 58%;
  fill: none;
  stroke: rgba(255, 228, 176, 0.6);
  stroke-width: 1.7;
  stroke-linejoin: round;
}

.rt__lane.is-pressed .rt__goal {
  border-color: #fff;
  background: rgba(120, 50, 10, 0.85);
  scale: 0.92;
}

/* le rail d'un météore : il descend toute la hauteur du couloir, et le météore qu'il porte arrive sur la ligne */
.rt__rail {
  position: absolute;
  inset: 0 0 var(--below);
  z-index: 2;
  translate: 0 -100%;
  /* du haut du couloir à la ligne en --travel, puis il continue sur sa lancée */
  animation: rt-fall calc(var(--travel) * 1.3) linear both;
  pointer-events: none;
}

.rt__rail.is-ok,
.rt__rail.is-hit {
  animation-play-state: paused;
}

.rt__tail {
  position: absolute;
  bottom: 55%;
  left: 50%;
  width: 68%;
  height: 230%;
  translate: -50% 0;
  border-radius: 50% 50% 42% 42% / 92% 92% 8% 8%;
  background: linear-gradient(to top, rgba(255, 184, 70, 0.9), rgba(255, 96, 0, 0.5) 34%, rgba(255, 60, 0, 0));
  filter: blur(2px);
}

.rt__rock {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: radial-gradient(circle at 50% 36%, #6a2c12 0%, #2c1006 58%, #140502 100%);
  box-shadow: 0 0 0 0.16rem #ff8f24, 0 0 0.9rem 0.2rem rgba(255, 96, 0, 0.75), inset 0 -0.35rem 0.6rem rgba(255, 120, 24, 0.5);
}

.rt__rock svg,
.rt__pad svg {
  width: 58%;
  height: 58%;
  fill: #fff3d0;
  stroke: #2a0d03;
  stroke-width: 1.2;
  stroke-linejoin: round;
}

.rt__rail.is-ok .rt__tail,
.rt__rail.is-hit .rt__tail {
  opacity: 0;
}

.rt__rail.is-ok .rt__rock {
  animation: rt-dodge 260ms ease-out both;
}

.rt__rail.is-hit .rt__rock {
  animation: rt-crash 320ms ease-out both;
}

.rt__spark {
  z-index: 3;
  border-radius: 50%;
  pointer-events: none;
}

.rt__spark.is-ok {
  border: 0.2rem solid #d9ffd2;
  box-shadow: 0 0 1.1rem rgba(150, 255, 130, 0.95), inset 0 0 0.8rem rgba(150, 255, 130, 0.7);
  animation: rt-spark 320ms ease-out both;
}

.rt__spark.is-hit {
  background: radial-gradient(circle, rgba(255, 240, 200, 0.95), rgba(255, 70, 10, 0.85) 45%, rgba(160, 10, 0, 0) 72%);
  animation: rt-spark 360ms ease-out both;
}

/* la touche d'un couloir : seulement sur écran tactile (au clavier, la cible porte déjà la flèche) */
.rt__pad {
  display: none;
}

.rt.is-touch .rt__pad {
  display: grid;
  place-items: center;
  height: var(--pad);
  margin: 0.3rem 0.3rem 0.45rem;
  border: 0.16rem solid #b46a2a;
  border-radius: 0.6rem;
  background: linear-gradient(180deg, #5a2a12, #2e1206);
  box-shadow: 0 0.25rem 0 #1a0803, 0 0 0.8rem rgba(255, 90, 0, 0.25);
}

.rt.is-touch .rt__lane.is-pressed .rt__pad {
  translate: 0 0.2rem;
  border-color: #ffd27a;
  box-shadow: 0 0.05rem 0 #1a0803, 0 0 1rem rgba(255, 190, 80, 0.7);
}

/* le compte, la pluie finie */
.rt__score {
  position: absolute;
  inset: 26% 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: center;
  gap: 0.5rem;
  margin: 0;
  font: 700 1.6rem/1 var(--font-heading, serif);
  color: #ffe2aa;
  text-shadow: 0 2px 0 #000;
  animation: rt-pop 320ms ease-out both;
}

.rt__score b {
  color: #b9ffb0;
  font-size: 3.6rem;
}

.rt__score .rt__wait {
  flex-basis: 100%;
  margin-top: 0.9rem;
}

/* écran bas (téléphone couché) : le nom et les jalons sur une ligne, les couloirs larges */
@media (max-height: 520px) {
  .rt {
    gap: 0.4rem;
    padding-top: max(0.45rem, env(safe-area-inset-top));
    padding-bottom: max(0.4rem, env(safe-area-inset-bottom));
  }

  .rt__head {
    grid-auto-flow: column;
    align-items: center;
    gap: 1rem;
  }

  .rt__name {
    font-size: 1.15rem;
  }

  .rt__field {
    --cell: clamp(2.5rem, 13vh, 3.3rem);
    --pad: clamp(2.6rem, 15vh, 3.3rem);
    width: min(100%, 46rem);
  }

  .rt__duel {
    grid-auto-flow: column;
    gap: 1.6rem;
  }

  .rt__score {
    inset: 14% 0 auto;
  }
}

@keyframes rt-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes rt-struck {
  0% { opacity: 1; }
  100% { opacity: 0; }
}

@keyframes rt-dot {
  0%, 100% { opacity: 0.25; scale: 0.8; }
  40% { opacity: 1; scale: 1.15; }
}

@keyframes rt-charge {
  from { scale: 1; filter: brightness(0.9); }
  to { scale: 1.06; filter: brightness(1.25); }
}

@keyframes rt-close {
  0% { scale: 2.7; opacity: 0; }
  14% { opacity: 1; }
  100% { scale: 1; opacity: 1; }
}

@keyframes rt-fade {
  from { scale: 1; opacity: 1; }
  to { scale: 0.74; opacity: 0; }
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

@keyframes rt-fall {
  from { translate: 0 -100%; }
  to { translate: 0 30%; }
}

@keyframes rt-dodge {
  0% { scale: 1; opacity: 1; filter: brightness(1); }
  30% { scale: 1.2; opacity: 1; filter: brightness(1.9) hue-rotate(70deg); }
  100% { scale: 0.5; opacity: 0; filter: brightness(1.4) hue-rotate(70deg); }
}

@keyframes rt-crash {
  0% { scale: 1; opacity: 1; filter: brightness(1.6); }
  100% { scale: 1.9; opacity: 0; filter: brightness(2.4); }
}

@keyframes rt-spark {
  0% { scale: 0.7; opacity: 1; }
  100% { scale: 1.75; opacity: 0; }
}
</style>
