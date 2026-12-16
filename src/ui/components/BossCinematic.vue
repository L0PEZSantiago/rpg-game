<script setup>
/**
 * La cinématique d'un boss : une courte scène entre deux bandes noires, en quatre plans (le déroulé et
 * ses bruitages sont dans fx/bossCinematic.js). Deux scènes : il change de phase, ou il meurt.
 *
 *   scene : {
 *     kind                   'phase' (par défaut) ou 'death'
 *     name, title, text      le boss, le titre du carton, la phrase qui l'accompagne
 *     phase, of              la phase qui s'ouvre (0 = la première) et leur nombre ; à sa mort, sa dernière phase
 *     wounded, roar          { src, w, h, ground } : l'ancienne allure qui chancelle, la nouvelle qui rugit   (phase)
 *     stand, fall            { src, w, h, ground } : debout sous le dernier coup, puis il s'effondre         (death)
 *     closeUp                { src, w, h, eyes } : le gros plan (une tête dont l'œil s'ouvre — ou se ferme)
 *     panels                 combien de têtes dans le gros plan (1, ou 3 côte à côte)
 *     backdrop               'volcano' ou '' : le décor du plan large
 *   }
 *
 * Événements : `skip` (le joueur la passe : bouton ou Échap), `done` (elle est finie).
 * Les planches sont des bandes de six images ; `w`, `h`, `ground` et `eyes` sont en points du dessin.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { awakeningArt, paintAwakening } from '../fx/cerberusAwakening.js'
import { audioPrefs, previewSfx, playSfx } from '../audio/sfx.js'
import { cinematicPlan, closeUpTimings } from '../fx/bossCinematic.js'

const props = defineProps({
  scene: { type: Object, required: true },
})
const emit = defineEmits(['skip', 'done'])

const death = computed(() => props.scene.kind === 'death')
const shot = ref(props.scene.kind === 'death' ? 'blow' : 'fall')
const calm = ref(false)
const skipButton = ref(null)
let timers = []
const awakening = ref(false)
const sceneCanvas = ref(null)
let animation = 0
const voices = []

function playAwakening(plan) {
  const sources = props.scene.images ?? awakeningArt
  const images = Object.fromEntries(Object.entries(sources).map(([key, url]) => {
    const img = new Image()
    img.src = url
    return [key,img]
  }))
  const draw = paintAwakening(sceneCanvas.value,images,props.scene.phase)
  const origin = performance.now()
  let last = -Infinity, cue = 0, index = 0
  function frame(now) {
    const elapsed = Math.max(0, now-origin)
    if(elapsed >= plan.total) return
    while(plan.shots[index+1]?.at <= elapsed) index++
    shot.value=plan.shots[index].id
    while(plan.cues[cue]?.at<=elapsed){
      const sound=plan.cues[cue++]
      if(elapsed-sound.at<250 && (props.scene.sound ?? audioPrefs.sfx)) {
        try {
          const stop = previewSfx(sound.sfx)
          if(stop)voices.push(stop)
        } catch { /* Le refus de l'audio ne doit pas figer la scène. */ }
      }
    }
    if(now-last>=1000/32){
       draw(elapsed)
       last=now
    }
    animation=requestAnimationFrame(frame)
  }
  animation=requestAnimationFrame(frame)
}

/**
 * Le décor du plan large. Changement de phase : l'ancienne phase jusqu'au rugissement, puis la nouvelle.
 * Mort : sa dernière phase jusqu'à la chute, puis le calme (le volcan retombe).
 */
const setPhase = computed(() => {
  if (death.value) return shot.value === 'blow' || shot.value === 'dusk' ? props.scene.phase : 0
  return shot.value === 'fall' || shot.value === 'wake' ? Math.max(0, props.scene.phase - 1) : props.scene.phase
})
/** (pas de retour à la ligne juste avant un deux-points ou un point d'exclamation) */
const sentence = computed(() => String(props.scene.text ?? '').replace(/ ([:;!?])/g, ' $1'))

/** Une bête posée sur la ligne du sol, au milieu de l'image. */
function beastStyle(art) {
  return {
    backgroundImage: `url('${art.src}')`,
    width: `calc(${art.w} * var(--u))`,
    height: `calc(${art.h} * var(--u))`,
    left: `calc(50% - ${art.w / 2} * var(--u))`,
    top: `calc(var(--ground) - ${art.ground} * var(--u))`,
  }
}

/** Les têtes du gros plan : celles des côtés ouvrent l'œil d'abord, celle du milieu en dernier. */
const panels = computed(() => {
  const count = Math.max(1, props.scene.panels ?? 1)
  const timings = closeUpTimings(count, death.value ? 'death' : 'phase')
  const order = count === 3 ? [0, 2, 1] : Array.from({ length: count }, (_, index) => index)
  const art = props.scene.closeUp
  return Array.from({ length: count }, (_, index) => {
    const timing = timings[order.indexOf(index)]
    return {
      key: index,
      style: { '--open-delay': `${timing.delay}ms`, '--open-dur': `${timing.duration}ms` },
      eye: {
        backgroundImage: `url('${art.src}')`,
        aspectRatio: `${art.w} / ${art.h}`,
        '--eyes': `${((art.eyes ?? art.h / 2) / art.h) * 100}%`,
      },
    }
  })
})

/** Des étincelles soufflées par le rugissement, chacune dans sa direction (toujours les mêmes : pas de hasard à l'écran). */
const sparks = Array.from({ length: 22 }, (_, index) => {
  const angle = -Math.PI * (0.08 + ((index * 0.37) % 0.84))
  const reach = 34 + ((index * 17) % 40)
  return {
    '--x': `${(Math.cos(angle) * reach * 1.25).toFixed(1)}cqw`,
    '--y': `${(Math.sin(angle) * reach).toFixed(1)}cqh`,
    animationDelay: `${((index * 0.13) % 1.3).toFixed(2)}s`,
    animationDuration: `${(0.9 + ((index * 7) % 6) * 0.12).toFixed(2)}s`,
  }
})

const embers = computed(() => 8 + setPhase.value * 5)

function onKey(event) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  emit('skip')
}

onMounted(() => {
  calm.value = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const plan = cinematicPlan({ kind: death.value ? 'death' : 'phase', panels: props.scene.panels ?? 1, calm: calm.value })
  shot.value = plan.shots[0].id
  if (props.scene.awakening && !calm.value && !death.value) {
    awakening.value=true
    playAwakening(plan)
  } else {
    for (const step of plan.shots.slice(1)) timers.push(window.setTimeout(() => { shot.value = step.id }, step.at))
    for (const cue of plan.cues) {
      if (props.scene.sound === false) continue
      timers.push(window.setTimeout(() => playSfx(cue.sfx), cue.at))
    }
  }
  // Même quand un onglet est masqué et que ses images s'arrêtent.
  timers.push(window.setTimeout(() => emit('done'), plan.total))
  window.addEventListener('keydown', onKey, true)
  skipButton.value?.focus({ preventScroll: true })
})

onBeforeUnmount(() => {
  cancelAnimationFrame(animation)
  for(const stop of voices)stop()
  for (const timer of timers) window.clearTimeout(timer)
  timers = []
  window.removeEventListener('keydown', onKey, true)
})
</script>

<template>
  <div class="bc" :class="{ 'bc--awakening': awakening }" :data-kind="death ? 'death' : 'phase'" :data-shot="shot" :data-phase="scene.phase" :data-calm="calm || null" :data-panels="panels.length" role="dialog" aria-modal="true" :aria-label="`${scene.name} : ${scene.title}`">
    <div class="bc__frame">
      <canvas v-if="scene.awakening && !death" ref="sceneCanvas" v-show="awakening" class="bc__awakening" aria-hidden="true"></canvas>
      <template v-if="!awakening">
      <!-- plan large : le décor, la bête, ce que soulève son cri -->
      <div class="bc__shake">
        <div class="bc__cam">
          <div v-if="scene.backdrop === 'volcano'" class="cb__volcano bc__set" :data-phase="setPhase" aria-hidden="true">
            <i class="cb__volcano-plume"></i>
            <i class="cb__volcano-ridge"></i>
            <i class="cb__volcano-flows"></i>
            <i class="cb__volcano-burst"></i>
            <i class="cb__volcano-lava"></i>
            <i v-for="n in embers" :key="n" class="cb__ember" :style="{ left: `${(n * 37) % 100}%`, animationDelay: `${(n * 0.43) % 4}s`, animationDuration: `${3.2 + ((n * 7) % 5) * 0.5}s` }"></i>
          </div>
          <div v-else class="bc__set bc__set--stone" aria-hidden="true"></div>
          <i class="bc__rays" aria-hidden="true"></i>
          <template v-if="death">
            <div class="bc__beast bc__beast--stand" :style="beastStyle(scene.stand)" aria-hidden="true"></div>
            <div class="bc__beast bc__beast--drop" :style="beastStyle(scene.fall)" aria-hidden="true"></div>
          </template>
          <template v-else>
            <div class="bc__beast bc__beast--wounded" :style="beastStyle(scene.wounded)" aria-hidden="true"></div>
            <div class="bc__beast bc__beast--roar" :style="beastStyle(scene.roar)" aria-hidden="true"></div>
          </template>
          <i v-for="n in 3" :key="`ring${n}`" class="bc__ring" :style="{ '--ring': n - 1 }" aria-hidden="true"></i>
          <i v-for="(spark, index) in sparks" :key="`spark${index}`" class="bc__spark" :style="spark" aria-hidden="true"></i>
        </div>
      </div>
      <i class="bc__dim" aria-hidden="true"></i>

      <!-- gros plan : l'œil s'ouvre -->
      <div class="bc__close" aria-hidden="true">
        <div v-for="panel in panels" :key="panel.key" class="bc__panel" :style="panel.style">
          <div class="bc__zoom">
            <div class="bc__eye" :style="panel.eye"></div>
          </div>
        </div>
      </div>

      </template>
      <i class="bc__vignette" aria-hidden="true"></i>
      <i class="bc__pulse" aria-hidden="true"></i>
      <i class="bc__shade" aria-hidden="true"></i>

      <!-- le carton : le nom de la phase, la vie qui revient -->
      <div class="bc__card">
        <p class="bc__kicker">{{ death ? 'Victoire' : `Phase ${scene.phase + 1} sur ${scene.of}` }}</p>
        <h2 class="bc__title">{{ scene.title }}</h2>
        <i class="bc__rule" aria-hidden="true"></i>
        <p class="bc__name">{{ scene.name }}</p>
        <div class="bc__life" aria-hidden="true"><i></i></div>
        <p v-if="sentence" class="bc__text">{{ sentence }}</p>
      </div>

      <i class="bc__flash" aria-hidden="true"></i>
      <i class="bc__cut" aria-hidden="true"></i>
      <i class="bc__black" aria-hidden="true"></i>
    </div>

    <div class="bc__bar bc__bar--top" aria-hidden="true"></div>
    <div class="bc__bar bc__bar--bottom">
      <button ref="skipButton" type="button" class="bc__skip" data-sfx="tick" @click.stop="emit('skip')">
        Passer<kbd class="bc__key">Échap</kbd>
      </button>
    </div>
  </div>
</template>

<style>
/* (le décor volcanique vient de CombatScreen.vue : mêmes classes `cb__volcano…`, même image) */
.bc {
  /* l'épaisseur des bandes noires ; plus hautes sur un écran debout, pour garder une image large */
  --bar: 12vh;
  /* de combien la caméra remonte pour le carton : la bête au-dessus, le texte en dessous */
  --lift: -7%;
  /* à sa mort : de combien elle s'approche du corps, et le remonte */
  --rest-zoom: 1.4;
  --rest-lift: -24%;
  position: fixed;
  inset: 0;
  z-index: 400;
  overflow: hidden;
  background: #000;
  color: #f4dcc0;
  animation: bc-in 0.45s ease both;
}

.bc__frame {
  /* un point du dessin de la bête, et la ligne où elle pose les pattes */
  --u: min(0.6cqh, 1.05cqw);
  --ground: 78%;
  position: absolute;
  inset: 0;
  overflow: hidden;
  container-type: size;
}

.bc__frame > *,
.bc__shake > *,
.bc__cam > * {
  position: absolute;
}

.bc__shake,
.bc__cam,
.bc__dim,
.bc__close,
.bc__vignette,
.bc__pulse,
.bc__shade,
.bc__flash,
.bc__cut,
.bc__black {
  inset: 0;
}

.bc__dim,
.bc__vignette,
.bc__pulse,
.bc__shade,
.bc__flash,
.bc__cut,
.bc__black {
  pointer-events: none;
}

/* ── plan large ── */
.bc__cam {
  isolation: isolate;
  transform-origin: 50% 66%;
}

.bc__set {
  --cb-floor: 64%;
  inset: 0;
}

.bc__set--stone {
  z-index: -2;
  background:
    linear-gradient(180deg, transparent 0 64%, #1b1512 64%, #0b0807 100%),
    linear-gradient(180deg, #050406 0%, #17121a 40%, #2b2028 64%);
}

.bc__beast {
  background-repeat: no-repeat;
  background-size: 600% 100%;
  image-rendering: pixelated;
  transform-origin: 50% 100%;
}

.bc__beast--wounded {
  filter: saturate(0.72) brightness(0.8);
  animation: bc-strip 1.5s steps(6) infinite, bc-sway 2.8s ease-in-out both;
}

.bc__beast--roar {
  display: none;
  filter: drop-shadow(0 0 2.6cqh rgba(255, 120, 40, 0.75));
  animation: bc-strip 0.6s steps(6) infinite, bc-rear 0.55s cubic-bezier(0.2, 1.5, 0.4, 1) both;
}

/* les rayons derrière lui, quand il rugit */
.bc__rays {
  left: 50%;
  top: calc(var(--ground) - 44 * var(--u));
  z-index: -1;
  width: 170cqmax;
  height: 170cqmax;
  margin: -85cqmax 0 0 -85cqmax;
  background: repeating-conic-gradient(rgba(255, 200, 100, 0.16) 0 5deg, transparent 5deg 16deg);
  -webkit-mask-image: radial-gradient(circle, #000 0, transparent 60%);
  mask-image: radial-gradient(circle, #000 0, transparent 60%);
  opacity: 0;
}

/* l'onde de son cri */
.bc__ring {
  left: 50%;
  top: calc(var(--ground) - 46 * var(--u));
  width: 20cqh;
  height: 20cqh;
  margin: -10cqh 0 0 -10cqh;
  border: 0.6cqh solid rgba(255, 226, 160, 0.9);
  border-radius: 50%;
  opacity: 0;
}

.bc__spark {
  left: 50%;
  top: calc(var(--ground) - 40 * var(--u));
  width: calc(var(--px-ui) * 2);
  height: calc(var(--px-ui) * 2);
  background: #ffd98a;
  box-shadow: 0 0 6px #ff8a2e;
  opacity: 0;
}

/* ── gros plan ── */
.bc__close {
  display: none;
  top: var(--bar);
  bottom: var(--bar);
  gap: 0.7cqw;
  background: radial-gradient(ellipse at 50% 50%, #2c0b08 0%, #090303 72%);
}

.bc__panel {
  --zoom: max(82cqw, 138cqh);
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  container-type: size;
}

.bc__zoom {
  position: absolute;
  inset: 0;
  animation: bc-push 2.3s linear both;
}

.bc__eye {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--zoom);
  background-repeat: no-repeat;
  background-size: 600% 100%;
  image-rendering: pixelated;
  transform: translate(-50%, calc(var(--eyes) * -1));
  animation:
    bc-open var(--open-dur) steps(5, end) var(--open-delay) both,
    bc-lit 0.45s ease-out calc(var(--open-delay) + var(--open-dur) * 0.5) both;
}

/* la lueur qui monte dans le cadre quand le regard s'allume */
.bc__panel::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at 50% 50%, rgba(255, 150, 60, 0.42), transparent 68%);
  mix-blend-mode: screen;
  animation: bc-heat 0.5s ease-out calc(var(--open-delay) + var(--open-dur) * 0.75) both;
}

/* trois têtes : trois tranches, en biais */
.bc[data-panels='3'] .bc__close {
  grid-template-columns: 1fr 1.2fr 1fr;
}

.bc[data-panels='3'] .bc__panel {
  --zoom: max(200cqw, 133cqh);
  clip-path: polygon(7% 0, 100% 0, 93% 100%, 0 100%);
  animation: bc-slice 0.4s cubic-bezier(0.2, 0.8, 0.2, 1) calc(var(--open-delay) - 150ms) both;
}

.bc[data-panels='3'] .bc__panel:first-child .bc__zoom {
  transform: scaleX(-1);
}

.bc[data-panels='3'] .bc__panel:not(:nth-child(2)) .bc__eye {
  top: 54%;
}

/* ── voiles ── */
.bc__dim {
  background: #000;
  opacity: 0;
}

.bc__vignette {
  background: radial-gradient(ellipse at 50% 56%, transparent 36%, rgba(0, 0, 0, 0.8) 100%);
}

.bc__pulse {
  background: radial-gradient(ellipse at 50% 60%, rgba(180, 20, 10, 0.5), rgba(60, 0, 0, 0.75) 100%);
  opacity: 0;
}

.bc__shade {
  background: linear-gradient(180deg, transparent 22%, rgba(0, 0, 0, 0.5) 52%, rgba(0, 0, 0, 0.9) 100%);
  opacity: 0;
}

.bc__flash {
  background: radial-gradient(circle at 50% 56%, #fff6d8, #ffb04a 45%, #c2340e 100%);
  opacity: 0;
}

.bc__cut,
.bc__black {
  background: #000;
  opacity: 0;
}

/* ── le carton ── */
.bc__card {
  left: 50%;
  bottom: calc(var(--bar) + 4.5cqh);
  display: none;
  justify-items: center;
  gap: 0.45rem;
  width: min(94cqw, 60rem);
  transform: translateX(-50%);
  text-align: center;
}

.bc__kicker {
  margin: 0;
  color: var(--gold-hi);
  font: 700 0.9rem/1.2 var(--font-ui);
  letter-spacing: 0.22em;
  text-transform: uppercase;
  animation: bc-rise 0.6s ease-out 0.15s both;
}

.bc__title {
  margin: 0;
  color: #fff1c2;
  font: 700 clamp(1.7rem, 5.2cqw, 3.2rem) / 1.05 var(--font-heading);
  letter-spacing: 0.06em;
  text-shadow: 0 0 22px rgba(255, 120, 30, 0.8), 0 2px 0 #2a0a06;
  text-transform: uppercase;
  text-wrap: balance;
  animation: bc-title 1.2s cubic-bezier(0.2, 0.7, 0.2, 1) 0.3s both;
}

/* un filet d'or qui se trace depuis le milieu, un losange au centre */
.bc__rule {
  position: relative;
  width: min(70cqw, 26rem);
  height: var(--px-ui);
  margin: 0.25rem 0;
  background: linear-gradient(90deg, transparent, var(--gold-hi) 18%, var(--gold-glint) 50%, var(--gold-hi) 82%, transparent);
  animation: bc-rule 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) 0.95s both;
}

.bc__rule::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(var(--px-ui) * 4);
  height: calc(var(--px-ui) * 4);
  background: var(--gold-glint);
  transform: translate(-50%, -50%) rotate(45deg);
}

.bc__name {
  margin: 0;
  color: #e9c9a0;
  font: 600 1rem/1.25 var(--font-ui);
  letter-spacing: 0.04em;
  animation: bc-rise 0.6s ease-out 1.2s both;
}

.bc__life {
  width: min(78cqw, 30rem);
  height: calc(var(--px-ui) * 7);
  margin-top: 0.2rem;
  border: var(--px-ui) solid #120504;
  outline: var(--px-ui) solid var(--gold-lo);
  background: #1c0707;
  overflow: hidden;
  animation: bc-rise 0.5s ease-out 1.3s both;
}

.bc__life i {
  display: block;
  height: 100%;
  background: linear-gradient(180deg, #ff7a5a 0 30%, #d42a22 30% 70%, #8a1414 70%);
  transform-origin: 0 50%;
  animation: bc-fill 1.2s cubic-bezier(0.3, 0.6, 0.2, 1) 1.3s both;
}

.bc__text {
  max-width: 34rem;
  margin: 0;
  color: #f0d8bc;
  font: 500 1rem/1.4 var(--font-ui);
  text-wrap: balance;
  animation: bc-rise 0.7s ease-out 2s both;
}

/* ── bandes noires ── */
.bc__bar {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 2;
  height: var(--bar);
  background: #000;
}

.bc__bar--top {
  top: 0;
  animation: bc-bar-top 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.bc__bar--bottom {
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 1rem;
  box-sizing: border-box;
  padding: 0 1.2rem;
  animation: bc-bar-bottom 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.bc .bc__skip {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  flex: none;
  min-height: 2.6rem;
  padding: 0.4rem 1.1rem;
  border: var(--px-ui) solid rgba(246, 205, 108, 0.75);
  border-radius: 0;
  background: rgba(24, 9, 6, 0.85);
  color: #f6e3b4;
  font: 700 0.95rem/1 var(--font-ui);
  cursor: pointer;
}

.bc .bc__skip:hover,
.bc .bc__skip:focus-visible {
  background: #5a1a0c;
  outline: none;
  filter: none;
}

.bc__key {
  padding: 0.15rem 0.4rem;
  border: 1px solid rgba(246, 205, 108, 0.45);
  color: #cdb68f;
  font: 600 0.8rem/1 var(--font-ui);
}

/* ── les plans ── */
/* 1. il chancelle : la caméra avance, la salle s'assombrit, un cœur bat */
.bc[data-shot='fall'] .bc__cam {
  animation: bc-cam-fall 2.8s linear both;
}

.bc[data-shot='fall'] .bc__dim {
  animation: bc-dim 2.7s ease-in both;
}

.bc[data-shot='fall'] .bc__pulse {
  animation: bc-heart 2.7s linear both;
}

/* 2. gros plan */
.bc[data-shot='wake'] .bc__shake {
  visibility: hidden;
}

.bc[data-shot='wake'] .bc__close {
  display: grid;
}

.bc[data-shot='wake'] .bc__cut {
  animation: bc-cut 0.32s linear both;
}

/* 3. il rugit */
.bc[data-shot='roar'] .bc__beast--wounded,
.bc[data-shot='name'] .bc__beast--wounded,
.bc[data-shot='out'] .bc__beast--wounded {
  display: none;
}

.bc[data-shot='roar'] .bc__beast--roar,
.bc[data-shot='name'] .bc__beast--roar,
.bc[data-shot='out'] .bc__beast--roar {
  display: block;
}

.bc[data-shot='roar'] .bc__cam {
  animation: bc-cam-roar 2.4s cubic-bezier(0.1, 0.7, 0.2, 1) both;
}

.bc[data-shot='roar'] .bc__shake {
  animation: bc-shake 1.3s linear 0.08s both;
}

.bc[data-shot='roar'] .bc__flash {
  animation: bc-flash 0.9s ease-out both;
}

.bc[data-shot='roar'] .bc__ring {
  animation: bc-ring 1s cubic-bezier(0.1, 0.6, 0.3, 1) calc(0.05s + var(--ring) * 0.28s) forwards;
}

.bc[data-shot='roar'] .bc__spark,
.bc[data-shot='name'] .bc__spark {
  animation: bc-spark 1.2s ease-out infinite;
}

.bc[data-shot='roar'] .bc__rays,
.bc[data-shot='name'] .bc__rays,
.bc[data-shot='out'] .bc__rays {
  opacity: 1;
  animation: bc-spin 46s linear infinite, bc-rays-in 0.8s ease-out both;
}

/* 4. le carton */
.bc[data-shot='name'] .bc__cam,
.bc[data-shot='out'] .bc__cam {
  animation: bc-cam-name 3.6s ease-out both;
}

.bc[data-shot='name'] .bc__beast--roar,
.bc[data-shot='out'] .bc__beast--roar {
  animation: bc-strip 0.9s steps(6) infinite;
}

.bc[data-shot='name'] .bc__shade,
.bc[data-shot='out'] .bc__shade {
  opacity: 1;
  animation: bc-fade-in 0.8s ease-out both;
}

.bc[data-shot='name'] .bc__card,
.bc[data-shot='out'] .bc__card {
  display: grid;
}

/* fondu au noir */
.bc[data-shot='out'] .bc__black {
  opacity: 1;
  animation: bc-fade-in 0.5s ease-in both;
}

/* ── sa mort ── */
.bc__beast--stand {
  filter: drop-shadow(0 0 2.6cqh rgba(255, 120, 40, 0.75));
  animation: bc-strip 0.5s steps(6) infinite, bc-stagger 1.9s ease-out both;
}

.bc__beast--drop {
  display: none;
  animation: bc-open 1.5s steps(5, end) 0.25s both;
}

/* 1. le dernier coup : un éclair, tout tremble, il vacille */
.bc[data-shot='blow'] .bc__cam {
  animation: bc-cam-blow 1.9s cubic-bezier(0.1, 0.7, 0.2, 1) both;
}

.bc[data-shot='blow'] .bc__shake {
  animation: bc-shake 1.2s linear both;
}

.bc[data-shot='blow'] .bc__flash {
  animation: bc-flash 0.8s ease-out both;
}

.bc[data-shot='blow'] .bc__pulse {
  animation: bc-pang 1.9s linear both;
}

/* 2. gros plan : les regards s'éteignent (la même planche, à l'envers), puis la tête passe dans l'ombre */
.bc[data-shot='dusk'] .bc__shake {
  visibility: hidden;
}

.bc[data-shot='dusk'] .bc__close {
  display: grid;
}

.bc[data-shot='dusk'] .bc__cut {
  animation: bc-cut 0.32s linear both;
}

.bc[data-kind='death'] .bc__eye {
  animation:
    bc-open var(--open-dur) steps(5, end) var(--open-delay) both reverse,
    bc-dusk 0.7s ease-in calc(var(--open-delay) + var(--open-dur) * 0.7) both;
}

.bc[data-kind='death'] .bc__panel::after {
  animation: bc-heat 0.7s ease-in calc(var(--open-delay) + var(--open-dur) * 0.2) both reverse;
}

.bc[data-kind='death'][data-panels='3'] .bc__panel {
  animation-delay: 0s;
}

/* 3. il s'effondre : la poussière se lève quand il touche le sol, le volcan retombe */
.bc[data-shot='drop'] .bc__beast--stand,
.bc[data-shot='rest'] .bc__beast--stand,
.bc[data-kind='death'][data-shot='out'] .bc__beast--stand {
  display: none;
}

.bc[data-shot='drop'] .bc__beast--drop,
.bc[data-shot='rest'] .bc__beast--drop,
.bc[data-kind='death'][data-shot='out'] .bc__beast--drop {
  display: block;
}

.bc[data-shot='drop'] .bc__cam {
  animation: bc-cam-drop 2.7s ease-out both;
}

.bc[data-shot='drop'] .bc__shake {
  animation: bc-thud 0.5s linear 1.25s both;
}

.bc[data-shot='drop'] .bc__ring {
  top: calc(var(--ground) - 3 * var(--u));
  border-color: rgba(190, 170, 150, 0.7);
  animation: bc-dust 1.2s ease-out calc(1.25s + var(--ring) * 0.16s) forwards;
}

/* 4. le silence : le carton, sa barre de vie qui se vide */
.bc[data-shot='rest'] .bc__cam,
.bc[data-kind='death'][data-shot='out'] .bc__cam {
  animation: bc-cam-rest 3.6s ease-out both;
}

.bc[data-shot='rest'] .bc__shade,
.bc[data-kind='death'][data-shot='out'] .bc__shade {
  opacity: 1;
  animation: bc-fade-in 0.8s ease-out both;
}

.bc[data-shot='rest'] .bc__card,
.bc[data-kind='death'][data-shot='out'] .bc__card {
  display: grid;
}

.bc[data-kind='death'] .bc__life i {
  animation: bc-drain 1.5s cubic-bezier(0.3, 0.6, 0.2, 1) 1.2s both;
}

.bc[data-kind='death'] .bc__title {
  text-shadow: 0 0 22px rgba(255, 214, 150, 0.55), 0 2px 0 #2a0a06;
}

/* ── écran debout : bandes plus hautes, les trois têtes l'une sous l'autre ── */
@media (orientation: portrait) {
  .bc {
    --bar: 15vh;
    --lift: -14%;
    --rest-zoom: 1.15;
    --rest-lift: -20%;
  }

  .bc[data-panels='3'] .bc__close {
    grid-template-columns: none;
    grid-template-rows: 1fr 1.15fr 1fr;
    gap: 0.9cqh;
  }

  .bc[data-panels='3'] .bc__panel {
    clip-path: polygon(0 9%, 100% 0, 100% 91%, 0 100%);
  }

  .bc[data-panels='3'] .bc__panel:not(:nth-child(2)) .bc__eye {
    top: 50%;
  }

  .bc__bar--bottom {
    flex-direction: column;
    justify-content: center;
    gap: 0.5rem;
    text-align: center;
  }

  .bc__key {
    display: none;
  }
}

/* petit téléphone debout : la phrase reste au journal, la bête garde sa place au-dessus du carton */
@media (orientation: portrait) and (max-height: 700px) {
  .bc__text {
    display: none;
  }
}

/* écran bas (téléphone couché) : le carton se resserre, la phrase reste au journal */
@media (max-height: 520px) {
  .bc__card {
    bottom: calc(var(--bar) + 2cqh);
    gap: 0.25rem;
  }

  .bc__title {
    font-size: clamp(1.5rem, 9cqh, 2.2rem);
  }

  .bc__rule {
    margin: 0.1rem 0;
  }

  .bc__text {
    display: none;
  }

  .bc .bc__skip {
    min-height: 2.2rem;
  }
}

@media (hover: none) {
  .bc__key {
    display: none;
  }
}

/* La scène de Cerbère est cadrée entre les bandes. Le titre reste en HTML. */
.bc--awakening .bc__awakening {
  left: 0;
  top: var(--bar);
  width: 100%;
  height: calc(100% - var(--bar) * 2);
  image-rendering: pixelated;
}
.bc--awakening .bc__card { gap: .28rem; bottom: calc(var(--bar) + 3cqh); }
.bc--awakening .bc__shade {
  background: linear-gradient(transparent 41%, #08040dcf 62%, #050209 91%);
}
.bc--awakening .bc__text { animation-delay: .95s; }
@media (max-height: 580px) {
  .bc--awakening .bc__card { gap: .2rem; bottom: calc(var(--bar) + 2cqh); }
  .bc--awakening .bc__title { font-size: clamp(1.35rem,7cqh,2.1rem); }
  .bc--awakening .bc__life { margin-top: 0; height: 9px; }
  .bc--awakening .bc__text { display: none; }
}

/* la scène s'efface pour rendre le combat */
.bc-fade-leave-active {
  transition: opacity 0.35s ease;
}

.bc-fade-leave-to {
  opacity: 0;
}

@keyframes bc-in {
  from { opacity: 0; }
}

@keyframes bc-bar-top {
  from { transform: translateY(-100%); }
}

@keyframes bc-bar-bottom {
  from { transform: translateY(100%); }
}

@keyframes bc-strip {
  from { background-position: 0 0; }
  to { background-position: 120% 0; }
}

@keyframes bc-open {
  from { background-position: 0 0; }
  to { background-position: 100% 0; }
}

@keyframes bc-lit {
  from { filter: brightness(0.5) saturate(0.8); }
}

@keyframes bc-heat {
  from { opacity: 0; }
}

@keyframes bc-push {
  from { scale: 1; }
  to { scale: 1.1; }
}

@keyframes bc-slice {
  from { opacity: 0; translate: 0 -6%; }
}

@keyframes bc-sway {
  0%, 100% { rotate: 0deg; }
  30% { rotate: -1.4deg; }
  65% { rotate: 1.1deg; }
}

@keyframes bc-rear {
  from { translate: 0 9%; scale: 0.88; }
}

@keyframes bc-cam-fall {
  from { transform: scale(1.02); }
  to { transform: scale(1.15); }
}

@keyframes bc-cam-roar {
  from { transform: scale(1.46) translateY(5%); }
  to { transform: scale(1.16); }
}

/* (elle recule et remonte : la bête au-dessus du carton ; le bas de l'image est sous la bande noire) */
@keyframes bc-cam-name {
  from { transform: scale(1.16); }
  to { transform: scale(1) translateY(var(--lift)); }
}

@keyframes bc-dim {
  to { opacity: 0.22; }
}

@keyframes bc-heart {
  0%, 30%, 100% { opacity: 0; }
  35% { opacity: 0.6; }
  42% { opacity: 0.25; }
  46% { opacity: 0.5; }
  58%, 62% { opacity: 0; }
  67% { opacity: 0.7; }
  74% { opacity: 0.3; }
  78% { opacity: 0.6; }
  92% { opacity: 0; }
}

@keyframes bc-cut {
  0%, 35% { opacity: 1; }
  100% { opacity: 0; }
}

@keyframes bc-flash {
  from { opacity: 0.96; }
  to { opacity: 0; }
}

@keyframes bc-shake {
  0% { translate: 0 0; }
  8% { translate: -1.4cqw 0.9cqh; }
  16% { translate: 1.2cqw -1cqh; }
  24% { translate: -1cqw -0.6cqh; }
  32% { translate: 0.9cqw 0.7cqh; }
  42% { translate: -0.7cqw 0.4cqh; }
  52% { translate: 0.5cqw -0.4cqh; }
  64% { translate: -0.35cqw 0.2cqh; }
  78% { translate: 0.2cqw -0.15cqh; }
  100% { translate: 0 0; }
}

@keyframes bc-ring {
  from { opacity: 0.95; scale: 0.3; }
  to { opacity: 0; scale: 8; }
}

@keyframes bc-spark {
  from { opacity: 1; translate: 0 0; }
  to { opacity: 0; translate: var(--x) var(--y); }
}

@keyframes bc-spin {
  to { rotate: 360deg; }
}

@keyframes bc-rays-in {
  from { opacity: 0; }
}

@keyframes bc-fade-in {
  from { opacity: 0; }
}

@keyframes bc-rise {
  from { opacity: 0; translate: 0 0.6rem; }
}

@keyframes bc-title {
  from { opacity: 0; filter: blur(8px); scale: 1.2; }
}

@keyframes bc-rule {
  from { scale: 0 1; }
}

@keyframes bc-fill {
  from { transform: scaleX(0); }
}

@keyframes bc-stagger {
  0% { rotate: 0deg; filter: brightness(2.4) drop-shadow(0 0 2.6cqh rgba(255, 120, 40, 0.75)); }
  12% { rotate: -5deg; translate: -3% 0; }
  30% { rotate: 4deg; translate: 2% 0; filter: brightness(1) drop-shadow(0 0 2.6cqh rgba(255, 120, 40, 0.75)); }
  55% { rotate: -2.5deg; translate: -1% 0; }
  80% { rotate: 1.5deg; }
  100% { rotate: 0deg; translate: 0 0; filter: brightness(0.8) saturate(0.8); }
}

@keyframes bc-cam-blow {
  from { transform: scale(1.5) translateY(4%); }
  to { transform: scale(1.22); }
}

@keyframes bc-pang {
  0%, 38%, 100% { opacity: 0; }
  46% { opacity: 0.65; }
  56% { opacity: 0.25; }
  62% { opacity: 0.5; }
  80% { opacity: 0; }
}

@keyframes bc-dusk {
  to { filter: brightness(0.3) saturate(0.5); }
}

@keyframes bc-cam-drop {
  from { transform: scale(1.3) translateY(2%); }
  to { transform: scale(1.14); }
}

@keyframes bc-thud {
  0%, 100% { translate: 0 0; }
  20% { translate: 0 1.2cqh; }
  45% { translate: 0 -0.6cqh; }
  70% { translate: 0 0.3cqh; }
}

@keyframes bc-dust {
  from { opacity: 0.8; scale: 0.6 0.16; }
  to { opacity: 0; scale: 6.5 1.3; }
}

/* (la caméra s'approche du corps et le remonte au-dessus du carton) */
@keyframes bc-cam-rest {
  from { transform: scale(1.14); }
  to { transform: translateY(var(--rest-lift)) scale(var(--rest-zoom)); }
}

@keyframes bc-drain {
  to { transform: scaleX(0); }
}

/* mouvement réduit : le carton seul, immobile */
.bc[data-calm] *,
.bc[data-calm] *::after {
  animation: none !important;
}

.bc[data-calm] .bc__rays,
.bc[data-calm] .bc__spark,
.bc[data-calm] .bc__ring {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .bc,
  .bc__bar {
    animation: none;
  }
}
</style>
