<script setup>
/**
 * Une épreuve de réflexes jouée dans la scène du combat (voir QTE_RULES dans le moteur) : l'attaque
 * annoncée d'un boss part de lui, sur la scène, et le héros l'esquive sur la scène. Le composant se
 * pose dans `.cb__stage` : il dessine sous les combattants (le sol) et au-dessus d'eux (le ciel), et
 * déplace le héros et le boss eux-mêmes par des variables posées sur la scène (voir CombatScreen).
 *
 *   trial : {
 *     seq                 le numéro de l'épreuve (une nouvelle épreuve : un nouveau composant)
 *     kind                'timing' — le boss prend son élan, son attaque part, un anneau se referme sur le
 *                                    repère du héros : on appuie quand il s'y pose — l'attaque touche à
 *                                    cet instant précis — et le héros esquive
 *                         'arrows' — pluie de météores : quatre couloirs au sol (← ↓ ↑ →). Le héros va là
 *                                    où l'on appuie, toujours, et personne d'autre ne le déplace. Le sol
 *                                    brûle partout sauf sous lui ; chaque météore lui tombe dessus, un
 *                                    seul couloir s'éteint juste avant : on y bondit à l'impact
 *     skill, foe          l'attaque (elle choisit ce qui part du boss) et le boss qui la lance
 *     name                le nom de l'attaque
 *     duration            ce que dure l'épreuve (ms)
 *     phase               la phase du boss (l'anneau se referme plus vite)
 *     arrows, times       ('arrows') le couloir sûr de chaque météore, l'instant du milieu de sa marge
 *     beat, lead          ('arrows') l'écart normal entre deux météores, le temps avant le premier
 *     answered            le joueur a déjà répondu (partie rouverte en pleine épreuve) : on attend seulement
 *   }
 *
 * Événement : `answer` (réponse, seq) — 'perfect' | 'good' | 'miss', ou le nombre de météores esquivés.
 * Une seule fois, un instant après la fin : le verdict se lit avant que le combat reprenne.
 * Clavier : Espace ou Entrée (au bon moment) ; flèches, ZQSD ou WASD (météores).
 * Exposé au parent (les touches de l'épreuve, à la place de la barre d'actions) : press(couloir),
 * strike(), down (couloirs enfoncés), verdict.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { playSfx } from '../audio/sfx.js'
import { ARROW_KEYS, ARROW_LANES, RAIN_STAGE, arrowPlan, judgeHop, judgeTiming, laneBurning, missedArrows, rainStage, timingPlan } from '../fx/reflexTrial.js'

const props = defineProps({
  trial: { type: Object, required: true },
})
const emit = defineEmits(['answer'])

/** Le temps que le verdict reste à l'écran avant que la réponse parte (et que le combat reprenne). */
const VERDICT_MS = 480
/** Ce que le héros met à bondir d'un couloir à l'autre (ms) : assez vif pour suivre deux météores coup sur coup. */
const DASH_MS = 90

const timing = props.trial.kind !== 'arrows'
const plan = timing
  ? timingPlan(props.trial.duration, Math.random, props.trial.phase)
  : arrowPlan({ arrows: props.trial.arrows, times: props.trial.times, beat: props.trial.beat, lead: props.trial.lead })
const rain = timing ? null : rainStage(plan)
/** Ce qui part du boss au « bon moment », selon l'attaque : il charge lui-même, une vague de feu, trois gueules. */
const attack = { cerberus_rush: 'rush', cerberus_inferno: 'wave', cerberus_maw: 'jaws' }[props.trial.skill] ?? 'wave'

/** 'play' pendant l'épreuve, puis le verdict : 'perfect' | 'good' | 'miss' (au bon moment) ou 'done' (météores). */
const verdict = ref(props.trial.answered ? 'wait' : 'play')
/** Météores : une case par météore — vide, 'ok' (esquivé) ou 'hit' (touché). */
const played = reactive([])
/** Par météore : le couloir que le héros a quitté en l'esquivant, et celui où la roche s'est écrasée. */
const leftLane = reactive([])
const landLane = reactive([])
/** Les couloirs dont la touche est enfoncée. */
const down = reactive({})
/** Les couloirs en feu, celui du héros, et si le sol s'est déjà embrasé. */
const burning = reactive(Object.fromEntries(ARROW_LANES.map((lane) => [lane, false])))
const heroLane = ref(rain?.start ?? 'down')
const lit = ref(false)
/** La poussière d'un bond et l'étincelle d'une esquive : { id, x, y }. */
const puff = ref(null)
const flash = ref(null)
/** Vrai quand l'épreuve tourne : la scène et le chronomètre partent à la même image (voir onMounted). */
const running = ref(false)
/** La réponse est partie et le combat n'a pas repris : d'autres jouent encore. */
const waiting = ref(false)
/** Au bon moment : l'attaque est partie du boss ; elle a atteint le héros. */
const loosed = ref(false)
const struckAt = ref(false)
const root = ref(null)
/** L'animation témoin : elle démarre avec tout ce qui est minuté, c'est sur elle que le chronomètre se cale. */
const clockEl = ref(null)
/** La scène, mesurée : sa taille, l'horizon, le héros et le boss au repos (en pixels de la scène). */
const geo = reactive({ ready: false, w: 1, h: 1, horizon: 0.6, ground: 0.9, hero: { x: 0, y: 0, w: 1, h: 1 }, foe: { x: 0, y: 0, w: 1, h: 1 }, lair: { x: 0, y: 0, w: 1, h: 1 }, foeOrigin: null })
let stage = null
let heroEl = null
let foeEl = null
let startedAt = 0
let frame = 0
let timers = []
let sent = false
let pending = null
let effectId = 0
let landed = 0
const motions = []

const dodged = computed(() => played.filter((entry) => entry === 'ok').length)
const VERDICTS = { perfect: 'Parfait', good: 'Amorti', miss: 'Raté' }
const ROTATION = { up: 0, right: 90, down: 180, left: 270 }

const now = () => performance.now() - startedAt
const later = (fn, ms) => {
  const timer = window.setTimeout(fn, Math.max(0, ms))
  timers.push(timer)
  return timer
}
const lerp = (a, b, t) => a + (b - a) * t

/* ── la scène : où sont le sol, le héros, le boss ── */

/** La profondeur d'un point du sol : 0 à l'horizon, 1 au bord de la scène. */
const depthOf = (y) => Math.min(1, Math.max(0, (y - geo.horizon) / Math.max(1, geo.h - geo.horizon)))
/** Le milieu du couloir `index` à la profondeur `depth` : les couloirs s'ouvrent en éventail depuis l'horizon. */
const laneX = (index, depth) => geo.w * lerp(0.5 + (index - 1.5) * 0.16, 0.125 + index * 0.25, depth)
const laneEdge = (index, depth) => geo.w * lerp(0.5 + (index - 2) * 0.16, index * 0.25, depth)
const groundDepth = computed(() => depthOf(geo.ground))
const laneWidth = computed(() => laneEdge(1, groundDepth.value) - laneEdge(0, groundDepth.value))

/** Chaque couloir : où le héros s'y tient, son tracé, ses flammes, ses anneaux, les roches qui y tombent. */
const lanes = computed(() => ARROW_LANES.map((lane, index) => {
  const x = laneX(index, groundDepth.value)
  const fires = [0.16, 0.5, 0.88].map((depth) => {
    const width = (laneEdge(index + 1, depth) - laneEdge(index, depth)) * 0.9
    return { depth, x: laneX(index, depth), y: lerp(geo.horizon, geo.h, depth), width, height: width * 0.46 }
  })
  return {
    lane,
    index,
    x,
    points: [[laneEdge(index, 0), geo.horizon], [laneEdge(index + 1, 0), geo.horizon], [laneEdge(index + 1, 1), geo.h], [laneEdge(index, 1), geo.h]].map((point) => point.join(',')).join(' '),
    fires,
    rings: timing ? [] : plan.arrows.filter((arrow) => arrow.dir === lane),
  }
}))

/**
 * Les roches : chacune vise le héros, là où il se tient, et le suit s'il bouge — jusqu'à ce qu'il
 * l'esquive (elle s'écrase alors sur le couloir qu'il vient de quitter) ou qu'elle touche le sol.
 */
const rocks = computed(() => (timing ? [] : rain.waves.filter((wave) => wave.struck !== null).map((wave) => {
  const lane = landLane[wave.index] ?? (played[wave.index] === 'ok' ? leftLane[wave.index] ?? wave.struck : heroLane.value)
  return { index: wave.index, x: laneX(ARROW_LANES.indexOf(lane), groundDepth.value), landAt: wave.landAt, landed: landLane[wave.index] !== undefined }
})))

/** Mesure la scène, le héros et le boss à leur place de repos (ce qui les déplace est levé le temps de la mesure). */
function measure() {
  if (!stage) return
  stage.classList.add('is-trial-measuring')
  const box = stage.getBoundingClientRect()
  const floor = Number.parseFloat(getComputedStyle(stage).getPropertyValue('--cb-floor')) || 60
  const rect = (el) => {
    const r = el?.getBoundingClientRect()
    return r && r.width ? { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height } : null
  }
  heroEl = stage.querySelector('.ps__actor.is-me [data-fx]') ?? stage.querySelector('[data-fx="player"]')
  foeEl = stage.querySelector(`[data-fx="foe:${props.trial.foe}"]`) ?? stage.querySelector('.ps__actor--foe.is-boss [data-fx]') ?? stage.querySelector('.ps__actor--foe [data-fx]') ?? stage.querySelector('[data-fx="enemy"]')
  const hero = rect(heroEl)
  const foe = rect(foeEl)
  const wrap = foeEl?.closest('.ps__side--foes') ?? foeEl?.closest('.cb__side')
  const outer = wrap?.getBoundingClientRect()
  geo.foeOrigin = outer && foe ? { x: foe.x + foe.w / 2 - (outer.left - box.left), y: foe.y + foe.h - (outer.top - box.top) } : null
  stage.classList.remove('is-trial-measuring')
  geo.w = box.width
  geo.h = box.height
  geo.horizon = (box.height * floor) / 100
  geo.hero = hero ?? { x: box.width * 0.2, y: box.height * 0.6, w: box.width * 0.14, h: box.height * 0.3 }
  geo.foe = foe ?? { x: box.width * 0.6, y: box.height * 0.5, w: box.width * 0.3, h: box.height * 0.4 }
  geo.ground = Math.min(box.height - 4, geo.hero.y + geo.hero.h * 0.97)
  geo.ready = true
  place()
}

/** Pose le boss sur la scène : ses pieds en (`footX`, `footY`), à l'échelle `scale`, en `ms` millisecondes. */
function poseFoe(footX, footY, scale, ms = 420, ease = 'ease') {
  if (!stage || !geo.foeOrigin) return
  stage.style.setProperty('--st-foe-ox', `${Math.round(geo.foeOrigin.x)}px`)
  stage.style.setProperty('--st-foe-oy', `${Math.round(geo.foeOrigin.y)}px`)
  stage.style.setProperty('--st-foe-ms', `${Math.max(0, Math.round(ms))}ms`)
  stage.style.setProperty('--st-foe-ease', ease)
  stage.style.setProperty('--st-foe-x', `${Math.round(footX - (geo.foe.x + geo.foe.w / 2))}px`)
  stage.style.setProperty('--st-foe-y', `${Math.round(footY - (geo.foe.y + geo.foe.h))}px`)
  stage.style.setProperty('--st-foe-s', scale.toFixed(3))
  stage.classList.add('is-trial-away')
}

/**
 * Pose sur la scène ce qui déplace le héros (son couloir) et le boss : il recule sur l'horizon pendant
 * la pluie ; avant une attaque au bon moment, il prend du recul s'il est trop près du héros (sur
 * téléphone ils se touchent presque) — l'attaque a ainsi toujours un trajet qu'on voit venir.
 */
function place() {
  if (!stage || !geo.ready) return
  const footX = geo.foe.x + geo.foe.w / 2
  const footY = geo.foe.y + geo.foe.h
  if (timing) {
    const gap = geo.foe.x - (geo.hero.x + geo.hero.w)
    const scale = gap >= geo.w * 0.34 ? 1 : 0.6
    const x = scale === 1 ? footX : Math.min(geo.w - 6 - (geo.foe.w * scale) / 2, geo.foe.x + geo.foe.w + geo.w * 0.03 - (geo.foe.w * scale) / 2)
    const y = scale === 1 ? footY : footY - (footY - geo.horizon) * 0.42
    geo.lair = { x: x - (geo.foe.w * scale) / 2, y: y - geo.foe.h * scale, w: geo.foe.w * scale, h: geo.foe.h * scale }
    if (scale !== 1 && !loosed.value) poseFoe(x, y, scale)
    return
  }
  const index = ARROW_LANES.indexOf(heroLane.value)
  stage.style.setProperty('--st-hero-x', `${Math.round(laneX(index, groundDepth.value) - (geo.hero.x + geo.hero.w / 2))}px`)
  // (il garde la même taille à l'horizon, en duel comme à plusieurs, sur grand écran comme sur téléphone)
  const wide = Math.min(200, Math.max(130, geo.w * 0.2))
  const scale = Math.min(1.15, wide / Math.max(1, geo.foe.w), (geo.horizon * 0.62) / Math.max(1, geo.foe.h))
  poseFoe(geo.w * 0.5, geo.horizon + geo.h * 0.035, scale)
}

const actorOf = (el) => el?.closest('.ps__actor') ?? el?.closest('.cb__side') ?? null
/** Une animation sur un combattant de la scène, défaite à la fin de l'épreuve. */
function move(el, frames, options) {
  const motion = el?.animate?.(frames, options)
  if (motion) motions.push(motion)
  return motion
}

function shake() {
  move(stage, [{ transform: 'translate(0, 0)' }, { transform: 'translate(-0.35rem, 0.12rem)' }, { transform: 'translate(0.3rem, -0.1rem)' }, { transform: 'translate(-0.15rem, 0)' }, { transform: 'translate(0, 0)' }], { duration: 220, easing: 'ease-out' })
}

/** Le héros encaisse : il blanchit un instant, la scène tremble. */
function hurt() {
  move(actorOf(heroEl), [{ filter: 'brightness(3.2) saturate(0.2)' }, { filter: 'brightness(1.6) sepia(1) saturate(6) hue-rotate(-28deg)' }, { filter: 'none' }], { duration: 340, easing: 'ease-out' })
  shake()
}

/* ── la réponse ── */

function send(value) {
  if (sent) return
  sent = true
  pending = null
  emit('answer', value, props.trial.seq)
  later(() => { waiting.value = true }, 900)
}

/** Le verdict est tombé : il se lit un instant (`hold`), puis la réponse part. */
function conclude(value, hold = VERDICT_MS) {
  pending = { value }
  later(() => send(value), hold)
}

/* ── au bon moment ── */

/** Le héros esquive : un bond de côté, plus ou moins franc. */
function sidestep(clean) {
  const far = geo.hero.w * (clean ? 0.9 : 0.4)
  move(actorOf(heroEl), [
    { transform: 'translate(0, 0)', offset: 0 },
    { transform: `translate(${-far * 0.7}px, ${-geo.hero.h * (clean ? 0.32 : 0.12)}px)`, offset: 0.3 },
    { transform: `translate(${-far}px, 0)`, offset: 0.55 },
    { transform: `translate(${-far}px, 0)`, offset: 0.8 },
    { transform: 'translate(0, 0)', offset: 1 },
  ], { duration: clean ? 620 : 460, easing: 'ease-out' })
}

/** L'attaque arrive sur le héros : s'il n'a pas esquivé, elle le touche. */
function land() {
  if (verdict.value === 'perfect') return
  if (verdict.value === 'good') {
    shake()
    return
  }
  playSfx('crash')
  hurt()
}

/** L'appui du joueur (un seul compte). */
function strike() {
  if (!timing || verdict.value !== 'play' || !running.value) return
  const time = now()
  const result = judgeTiming(time, plan.hitAt)
  verdict.value = result
  playSfx(result === 'miss' ? 'deny' : result === 'perfect' ? 'fx-aegis' : 'fx-clang')
  if (result !== 'miss') {
    sidestep(result === 'perfect')
    effectId += 1
    flash.value = { id: effectId, x: geo.hero.x + geo.hero.w / 2, y: geo.hero.y + geo.hero.h * 0.45 }
  }
  // (raté trop tôt : on voit quand même l'attaque arriver avant que le combat reprenne)
  conclude(result, Math.max(VERDICT_MS, plan.hitAt + 260 - time))
}

/** Le boss charge, puis son attaque part : lui-même (la ruée), ou ce que la scène dessine. */
function stageAttack() {
  const foe = actorOf(foeEl) ?? foeEl
  const charge = move(foe, [{ transform: 'translate(0, 0)' }, { transform: 'translate(0.2rem, 0)' }, { transform: 'translate(-0.12rem, 0.06rem)' }, { transform: 'translate(0, 0)' }], { duration: 240, iterations: Infinity })
  later(() => {
    charge?.cancel()
    loosed.value = true
    playSfx(attack === 'jaws' ? 'hell-jaws' : attack === 'rush' ? 'fx-roar' : 'hell-furnace')
    if (attack !== 'rush') return
    // la ruée : le boss fond sur le héros et l'atteint à l'instant juste — pas avant —, puis reprend sa place
    const footY = geo.foe.y + geo.foe.h
    poseFoe(geo.hero.x + geo.hero.w * 0.8 + geo.foe.w / 2, footY, 1, plan.hitAt - now(), 'cubic-bezier(0.6, 0, 0.95, 0.55)')
    later(() => poseFoe(geo.foe.x + geo.foe.w / 2, footY, 1, 380, 'ease-out'), plan.hitAt + 150 - now())
  }, plan.showAt - now())
  later(() => {
    struckAt.value = true
    land()
  }, plan.hitAt - now())
}

/* ── pluie de météores ── */

/** Le héros bondit dans le couloir `dir` : là où l'on appuie, toujours — même dans le feu. */
function hop(dir) {
  const from = heroLane.value
  if (dir === from) return
  const origin = lanes.value.find((entry) => entry.lane === from)
  effectId += 1
  puff.value = { id: effectId, x: origin.x, y: geo.ground }
  heroLane.value = dir
  place()
}

/** Le météore `index` est joué : esquivé, ou le héros est touché (roche, feu). */
function settle(index, ok) {
  if (played[index] !== undefined) return
  played[index] = ok ? 'ok' : 'hit'
  if (ok) {
    playSfx('whoosh')
    return
  }
  playSfx('crash')
  hurt()
}

/** Une flèche pressée (clavier, couloir touché, touche de la barre) : le héros y va, puis on juge le bond. */
function press(dir) {
  if (timing || verdict.value !== 'play' || !running.value) return
  down[dir] = true
  later(() => { down[dir] = false }, 130)
  const from = heroLane.value
  const result = judgeHop(plan, rain, played, from, dir, now())
  hop(dir)
  if (!result) return
  if (result.ok) leftLane[result.index] = from
  settle(result.index, result.ok)
}

/** Le temps passe : le sol brûle ou retombe, les roches tombent, la pluie finie on rend le compte. */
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
    if (!lit.value && time >= RAIN_STAGE.igniteMs) {
      lit.value = true
      playSfx('hell-embers')
    }
    for (const lane of ARROW_LANES) {
      const on = laneBurning(rain, lane, time)
      if (burning[lane] !== on) burning[lane] = on
    }
    // les roches touchent le sol, là où elles visaient : sur le héros, ou sur le couloir qu'il a quitté à temps
    while (landed < rain.waves.length && time >= rain.waves[landed].landAt) {
      const wave = rain.waves[landed]
      landed += 1
      if (wave.struck === null) continue
      landLane[wave.index] = played[wave.index] === 'ok' ? leftLane[wave.index] ?? wave.struck : heroLane.value
      playSfx('slam')
    }
    // (qui n'a pas bougé à la fin de la marge est touché — et reste où il est : lui seul se déplace)
    for (const index of missedArrows(plan, played, time)) settle(index, false)
    if (landed >= rain.waves.length && plan.arrows.every((arrow) => played[arrow.index] !== undefined) && time >= Math.min(plan.total, rain.waves.at(-1).hitAt + 180)) {
      for (const lane of ARROW_LANES) burning[lane] = false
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

/** Au bon moment : toute la scène est la touche (le pouce n'a pas à viser). */
function onPointer(event) {
  if (!timing) return
  event.preventDefault()
  strike()
}

defineExpose({ press, strike, down, verdict })

onMounted(() => {
  startedAt = performance.now()
  stage = root.value?.parentElement ?? null
  measure()
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('resize', measure)
  // (aucun bouton du combat ne garde le clavier pendant l'épreuve)
  document.activeElement?.blur?.()
  if (verdict.value !== 'play') return
  // L'épreuve part à la première image dessinée. Le chronomètre qui juge se cale sur l'horloge des
  // animations elles-mêmes (elles démarrent une ou plusieurs images après qu'on les a lancées) : ce
  // que l'on voit et ce qui est jugé sont au même instant, à la milliseconde. Un onglet masqué ne
  // dessine rien — l'épreuve attend qu'on y revienne (sinon le moteur tranche à la fin de son temps).
  frame = window.requestAnimationFrame(async () => {
    startedAt = performance.now()
    running.value = true
    await nextTick()
    const witness = clockEl.value?.getAnimations?.()[0]
    try {
      await witness?.ready
    } catch {
      // (animation retirée avant d'avoir démarré : l'épreuve s'en va)
    }
    if (!root.value || !running.value) return
    const origin = Number(witness?.startTime)
    if (Number.isFinite(origin)) startedAt = origin
    playSfx(timing ? 'fx-charge' : 'rumble')
    if (timing) stageAttack()
    frame = window.requestAnimationFrame(tick)
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('resize', measure)
  window.cancelAnimationFrame(frame)
  for (const timer of timers) window.clearTimeout(timer)
  timers = []
  for (const motion of motions) motion.cancel()
  if (stage) {
    stage.classList.remove('is-trial-away', 'is-trial-measuring')
    for (const name of ['--st-hero-x', '--st-foe-x', '--st-foe-y', '--st-foe-s', '--st-foe-ox', '--st-foe-oy', '--st-foe-ms', '--st-foe-ease']) stage.style.removeProperty(name)
  }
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
    class="st"
    :class="[`is-${timing ? 'timing' : 'arrows'}`, { 'is-running': running, 'is-lit': lit, 'is-loosed': loosed, 'is-struck': struckAt }]"
    :data-verdict="verdict"
    :style="{
      '--st-travel': `${timing ? plan.close : plan.travel}ms`,
      '--st-window': `${timing ? plan.endAt - plan.hitAt : plan.window}ms`,
      '--st-dash': `${DASH_MS}ms`,
      '--st-ground': `${geo.ground}px`,
      '--st-lane': `${laneWidth}px`,
    }"
    role="group"
    :aria-label="trial.name"
  >
    <i ref="clockEl" class="st__clock st__timed" aria-hidden="true"></i>
    <!-- ── le sol, sous les combattants ── -->
    <div v-if="!timing && geo.ready" class="st__floor" aria-hidden="true">
      <svg class="st__lanes" :viewBox="`0 0 ${geo.w} ${geo.h}`" preserveAspectRatio="none">
        <polygon v-for="entry in lanes" :key="entry.lane" :points="entry.points" class="st__strip" :class="{ 'is-burning': burning[entry.lane], 'is-held': entry.lane === heroLane && !burning[entry.lane] }" />
      </svg>
      <template v-for="entry in lanes" :key="entry.lane">
        <i
          v-for="fire in entry.fires"
          :key="`${entry.lane}-${fire.depth}`"
          class="st__fire"
          :class="{ 'is-on': burning[entry.lane] }"
          :style="{ left: `${fire.x}px`, top: `${fire.y}px`, width: `${fire.width}px`, height: `${fire.height}px`, animationDelay: `${-fire.depth * 300 - entry.index * 110}ms` }"
        ></i>
        <span class="st__spot" :class="[`is-${entry.lane}`, { 'is-pressed': down[entry.lane] }]" :style="{ left: `${entry.x}px` }">
          <i class="st__slab" :data-state="burning[entry.lane] ? 'hot' : lit ? 'safe' : 'cold'"></i>
          <i class="st__arrow" :style="{ rotate: `${ROTATION[entry.lane]}deg` }"></i>
          <!-- l'anneau de chaque moment où ce couloir devient le seul abri : il se referme sur la dalle -->
          <i
            v-for="arrow in entry.rings"
            :key="`ring-${arrow.index}`"
            class="st__closing st__timed"
            :class="played[arrow.index] ? `is-${played[arrow.index]}` : ''"
            :style="{ animationDelay: `${arrow.at - plan.travel}ms` }"
          ></i>
        </span>
      </template>
      <!-- l'ombre de chaque roche grandit sous le héros jusqu'à l'impact, et le suit s'il bouge -->
      <template v-for="rock in rocks" :key="`shadow-${rock.index}`">
        <i v-if="!rock.landed" class="st__shadow st__timed" :style="{ left: `${rock.x}px`, animationDelay: `${rock.landAt - plan.travel}ms` }"></i>
      </template>
      <i v-if="puff" :key="puff.id" class="st__dust" :style="{ left: `${puff.x}px`, top: `${puff.y}px` }"></i>
    </div>

    <!-- ── le ciel, au-dessus des combattants ── -->
    <div class="st__sky" @pointerdown="onPointer" @contextmenu.prevent>
      <header class="st__head">
        <h2 class="st__name">{{ trial.name }}</h2>
        <!-- un jalon par météore : esquivé, touché, ou encore à venir -->
        <ol v-if="!timing && verdict !== 'wait'" class="st__pips" :aria-label="`${dodged} sur ${plan.arrows.length}`">
          <li v-for="arrow in plan.arrows" :key="arrow.index" :class="played[arrow.index] ? `is-${played[arrow.index]}` : ''"></li>
        </ol>
        <!-- le compte, sous les jalons : au-dessus du boss, jamais sur lui -->
        <p v-if="!timing && verdict === 'done'" class="st__score" role="status"><b>{{ dodged }}</b><span>/ {{ plan.arrows.length }}</span></p>
        <!-- (partie rouverte en pleine épreuve, réponse déjà donnée : on attend que le combat reprenne) -->
        <p v-if="verdict === 'wait' || waiting" class="st__wait" role="status"><i></i><i></i><i></i></p>
      </header>

      <template v-if="!timing && geo.ready && verdict !== 'wait'">
        <!-- chaque couloir se touche sur toute sa hauteur -->
        <span
          v-for="entry in lanes"
          :key="`col-${entry.lane}`"
          class="st__col"
          role="button"
          :aria-label="{ up: 'Haut', left: 'Gauche', right: 'Droite', down: 'Bas' }[entry.lane]"
          :aria-disabled="verdict !== 'play'"
          :style="{ left: `${entry.index * 25}%` }"
          @pointerdown.prevent="press(entry.lane)"
        ></span>
        <!-- chaque roche tombe sur le héros ; esquivée, elle s'écrase sur le couloir qu'il vient de quitter -->
        <template v-for="rock in rocks" :key="`rock-${rock.index}`">
          <i v-if="rock.landed" class="st__burst" :style="{ left: `${rock.x}px` }"></i>
          <i v-else class="st__meteor st__timed" :style="{ left: `${rock.x}px`, animationDelay: `${rock.landAt - plan.travel}ms`, '--st-from-x': `${geo.w * 0.12}px`, '--st-from-y': `${-(geo.ground + geo.h * 0.25)}px` }"></i>
        </template>
      </template>

      <template v-else-if="timing && geo.ready && verdict !== 'wait'">
        <!-- le boss charge : une lueur enfle sur lui, puis l'attaque part -->
        <i class="st__charge" :style="{ left: `${geo.lair.x + geo.lair.w / 2}px`, top: `${geo.lair.y + geo.lair.h * 0.45}px`, width: `${geo.lair.w * 0.9}px`, height: `${geo.lair.w * 0.9}px` }"></i>
        <template v-if="attack === 'wave'">
          <i class="st__wave st__timed" :style="{ left: `${geo.hero.x + geo.hero.w * 0.5}px`, height: `${Math.max(geo.hero.h * 1.7, geo.foe.h * 1.05)}px`, animationDelay: `${plan.showAt}ms`, '--st-from-x': `${geo.lair.x + geo.lair.w * 0.1 - geo.hero.x - geo.hero.w * 0.5}px`, '--st-from-y': `${geo.lair.y + geo.lair.h - geo.ground}px` }"></i>
        </template>
        <template v-else-if="attack === 'jaws'">
          <i
            v-for="n in 3"
            :key="n"
            class="st__jaw st__timed"
            :style="{
              left: `${geo.hero.x + geo.hero.w * 0.72}px`,
              top: `${geo.hero.y + geo.hero.h * (0.12 + n * 0.2)}px`,
              width: `${Math.max(56, geo.hero.w * 0.7)}px`,
              animationDelay: `${plan.showAt}ms`,
              '--st-from-x': `${geo.lair.x + geo.lair.w * (0.1 + n * 0.08) - geo.hero.x - geo.hero.w * 0.72}px`,
              '--st-from-y': `${geo.lair.y + geo.lair.h * (n * 0.28 - 0.2) - geo.hero.y - geo.hero.h * (0.12 + n * 0.2)}px`,
            }"
          ></i>
        </template>
        <template v-else>
          <i v-for="n in 4" :key="n" class="st__trail st__timed" :style="{ left: `${geo.lair.x + geo.lair.w * (0.2 + n * 0.16)}px`, top: `${geo.lair.y + geo.lair.h}px`, animationDelay: `${plan.showAt + n * 60}ms` }"></i>
        </template>
        <!-- le repère sur le héros, et l'anneau qui se referme dessus -->
        <span class="st__aim" :style="{ left: `${geo.hero.x + geo.hero.w / 2}px`, top: `${geo.hero.y + geo.hero.h * 0.5}px`, width: `${Math.max(geo.hero.w, geo.hero.h) * 1.05}px` }">
          <i class="st__target"></i>
          <i class="st__closing st__closing--hero st__timed" :style="{ animationDelay: `${plan.showAt}ms, ${plan.showAt}ms, ${plan.hitAt}ms` }"></i>
          <b v-if="verdict !== 'play'" class="st__word" role="status">{{ VERDICTS[verdict] ?? '' }}</b>
        </span>
      </template>
      <i v-if="flash" :key="flash.id" class="st__spark" :style="{ left: `${flash.x}px`, top: `${flash.y}px` }"></i>
    </div>
  </div>
</template>

<style>
/*
 * (styles non cloisonnés : le composant déplace aussi des éléments de la scène, voir CombatScreen)
 * La racine ne crée pas de plan à elle : ses deux couches se rangent parmi celles de la scène, le sol
 * sous les combattants, le ciel au-dessus.
 */
.st {
  --st-meteor: url('/assets/sprites/trials/meteor.svg');
  --st-flames: url('/assets/sprites/trials/flames.svg');
  --st-burst: url('/assets/sprites/trials/burst.svg');
  --st-shadow: url('/assets/sprites/trials/shadow.svg');
  --st-slab: url('/assets/sprites/trials/slab.svg');
  --st-arrow: url('/assets/sprites/trials/arrow.svg');
  --st-closing: url('/assets/sprites/trials/closing.svg');
  --st-target: url('/assets/sprites/trials/target.svg');
  --st-spark: url('/assets/sprites/trials/spark.svg');
  --st-firewave: url('/assets/sprites/trials/firewave.svg');
  --st-jaw: url('/assets/sprites/trials/jaw.svg');
  --st-dust: url('/assets/sprites/trials/dust.svg');
  position: absolute;
  inset: 0;
  pointer-events: none;
  color: #fff1dc;
  font-family: var(--font-ui, sans-serif);
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}

.st i {
  image-rendering: pixelated;
}

/* l'animation témoin : rien à voir, elle donne l'heure à laquelle tout ce qui est minuté a démarré */
.st__clock {
  position: absolute;
  width: 0;
  height: 0;
  animation: st-clock 600s linear;
}

/* tant que l'épreuve n'a pas démarré, rien de minuté ne bouge : tout part à la même image */
.st:not(.is-running) .st__timed {
  animation: none !important;
}

.st__floor,
.st__sky {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.st__floor {
  z-index: -1;
  animation: st-in 260ms ease-out both;
}

.st__sky {
  z-index: 6;
  pointer-events: auto;
  touch-action: none;
}

.st.is-timing .st__sky {
  cursor: pointer;
}

/* ── l'en-tête : le nom de l'attaque, les jalons ── */
.st__head {
  position: absolute;
  top: clamp(0.5rem, 3%, 1.4rem);
  left: 0;
  right: 0;
  z-index: 3;
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  padding: 0 0.6rem;
  pointer-events: none;
  animation: st-in 260ms ease-out both;
}

.st__name {
  margin: 0;
  color: #ffd27a;
  font: 700 clamp(1.25rem, 4.6vw, 1.9rem) / 1.1 var(--font-heading, serif);
  letter-spacing: 0.04em;
  text-align: center;
  text-shadow: 0 2px 0 #000, 0 0 18px rgba(255, 90, 0, 0.75), 0 0 3px #000;
  text-wrap: balance;
}

.st__pips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.34rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.st__pips li {
  width: 0.72rem;
  height: 0.72rem;
  box-sizing: border-box;
  border: 2px solid rgba(255, 226, 170, 0.75);
  background: rgba(20, 6, 2, 0.7);
  rotate: 45deg;
}

.st__pips li.is-ok {
  border-color: #fff3b0;
  background: #ffd24a;
  box-shadow: 0 0 8px rgba(255, 200, 80, 0.9);
}

.st__pips li.is-hit {
  border-color: #ff9a7a;
  background: #c8261a;
}

.st__wait {
  display: flex;
  gap: 0.4rem;
  margin: 0;
}

.st__wait i {
  width: 0.55rem;
  height: 0.55rem;
  background: #ffd27a;
  animation: st-wait 900ms steps(2) infinite;
}

.st__wait i:nth-child(2) { animation-delay: 300ms; }
.st__wait i:nth-child(3) { animation-delay: 600ms; }

/* ── les couloirs ── */
.st__lanes {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.st__strip {
  fill: rgba(12, 4, 2, 0.34);
  stroke: rgba(255, 190, 110, 0.5);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
  transition: fill 90ms linear;
}

.st__strip.is-burning {
  fill: rgba(255, 92, 20, 0.42);
  stroke: rgba(255, 150, 60, 0.75);
}

.st__strip.is-held {
  fill: rgba(255, 214, 110, 0.16);
}

.st__fire {
  position: absolute;
  translate: -50% -100%;
  background: var(--st-flames) 0 0 / 400% 100% no-repeat;
  opacity: 0;
  scale: 1 0.2;
  transform-origin: 50% 100%;
  transition: opacity 80ms linear, scale 110ms ease-out;
  animation: st-frames-4 420ms steps(4, jump-none) infinite;
}

.st__fire.is-on {
  opacity: 1;
  scale: 1 1;
}

/* la dalle de chaque couloir, sous les pieds du héros : froide, brûlante, sûre */
.st__spot {
  position: absolute;
  top: var(--st-ground);
  width: calc(var(--st-lane) * 0.74);
  aspect-ratio: 30 / 14;
  translate: -50% -52%;
}

.st__slab,
.st__arrow,
.st__shadow,
.st__closing {
  position: absolute;
  display: block;
}

.st__slab {
  inset: 0;
  background: var(--st-slab) 0 0 / 300% 100% no-repeat;
}

.st__slab[data-state='hot'] { background-position-x: 50%; }
.st__slab[data-state='safe'] { background-position-x: 100%; }

.st__arrow {
  top: 50%;
  left: 50%;
  width: 34%;
  aspect-ratio: 15 / 13;
  margin: -15% 0 0 -17%;
  background: var(--st-arrow) center / contain no-repeat;
  opacity: 0.9;
}

.st__spot.is-pressed .st__arrow {
  scale: 0.84;
  opacity: 1;
}

.st__shadow {
  top: var(--st-ground);
  width: calc(var(--st-lane) * 0.92);
  aspect-ratio: 26 / 10;
  translate: -50% -52%;
  background: var(--st-shadow) center / 100% 100% no-repeat;
  opacity: 0;
  transition: left var(--st-dash) ease-out;
  animation: st-shadow var(--st-travel) linear both, st-show var(--st-travel) linear;
  animation-fill-mode: none;
}

/* l'anneau du bon instant : il se referme pendant la chute, touche la dalle au milieu de la marge */
.st__closing {
  top: 50%;
  left: 50%;
  width: 118%;
  aspect-ratio: 1;
  translate: -50% -50%;
  background: var(--st-closing) center / contain no-repeat;
  opacity: 0;
  animation: st-close var(--st-travel) linear forwards, st-show calc(var(--st-travel) + var(--st-window)) linear;
}

.st__floor .st__closing {
  /* (couché sur le sol, comme la dalle : il se pose sur son bord) */
  width: 104%;
  aspect-ratio: 30 / 14;
  background-size: 100% 100%;
}

.st__closing.is-ok,
.st__closing.is-hit {
  animation: none;
  opacity: 0;
}

.st__dust {
  position: absolute;
  width: calc(var(--st-lane) * 0.5);
  aspect-ratio: 18 / 10;
  translate: -50% -80%;
  background: var(--st-dust) 0 0 / 300% 100% no-repeat;
  animation: st-frames-3 260ms steps(3, jump-none) forwards, st-show 260ms linear;
  opacity: 0;
}

/* ── ce qui tombe du ciel ── */
.st__col {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 25%;
}

.st__meteor {
  position: absolute;
  top: var(--st-ground);
  width: calc(var(--st-lane) * 0.46);
  aspect-ratio: 18 / 34;
  margin-left: calc(var(--st-lane) * -0.23);
  background: var(--st-meteor) 0 0 / 300% 100% no-repeat;
  opacity: 0;
  pointer-events: none;
  rotate: 14deg;
  transform-origin: 50% 100%;
  transition: left var(--st-dash) ease-out;
  animation: st-fall var(--st-travel) linear, st-frames-3 240ms steps(3, jump-none) infinite, st-show var(--st-travel) linear;
}

.st__burst {
  position: absolute;
  top: var(--st-ground);
  width: calc(var(--st-lane) * 1.05);
  aspect-ratio: 32 / 24;
  translate: -50% -66%;
  background: var(--st-burst) 0 0 / 500% 100% no-repeat;
  opacity: 0;
  pointer-events: none;
  animation: st-frames-5 380ms steps(5, jump-none) forwards, st-show 380ms linear;
}

.st__score {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 0.5rem;
  margin: 0;
  color: #fff1dc;
  font: 700 clamp(1.1rem, 4vw, 1.5rem) / 1 var(--font-heading, serif);
  text-shadow: 0 2px 0 #000, 0 0 14px rgba(0, 0, 0, 0.9);
  animation: st-pop 260ms cubic-bezier(0.2, 1.4, 0.4, 1) both;
}

.st__score b {
  color: #ffd24a;
  font-size: 2.4em;
}

/* ── au bon moment ── */
.st__charge {
  position: absolute;
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 236, 170, 0.75) 0, rgba(255, 130, 30, 0.5) 34%, rgba(200, 40, 10, 0) 70%);
  mix-blend-mode: screen;
  opacity: 0;
  pointer-events: none;
}

.st.is-running .st__charge {
  animation: st-charge 520ms ease-in-out infinite alternate;
}

.st.is-loosed .st__charge {
  animation: st-out 200ms ease-out forwards;
}

.st__aim {
  position: absolute;
  aspect-ratio: 1;
  translate: -50% -50%;
  pointer-events: none;
}

.st__target {
  position: absolute;
  inset: 0;
  background: var(--st-target) center / contain no-repeat;
  opacity: 0.85;
}

.st[data-verdict='perfect'] .st__target,
.st[data-verdict='good'] .st__target,
.st[data-verdict='miss'] .st__target {
  opacity: 0;
}

/* l'anneau du héros : il se pose exactement sur le cercle du repère à l'instant juste, puis s'éteint */
.st__closing--hero {
  width: 100%;
  animation: st-close-hero var(--st-travel) linear forwards, st-show calc(var(--st-travel) + var(--st-window)) linear, st-late var(--st-window) linear forwards;
}

/* le repère s'allume à l'instant où l'attaque touche */
.st.is-struck .st__target {
  animation: st-flash 200ms ease-out;
}

.st:not([data-verdict='play']) .st__closing--hero {
  animation: none;
  opacity: 0;
}

.st__word {
  position: absolute;
  left: 50%;
  translate: -50% 0;
  white-space: nowrap;
}

.st__word {
  bottom: 100%;
  color: #ffd24a;
  font: 700 clamp(1.4rem, 5vw, 2.1rem) / 1 var(--font-heading, serif);
  text-shadow: 0 2px 0 #000, 0 0 14px rgba(0, 0, 0, 0.9);
  animation: st-pop 240ms cubic-bezier(0.2, 1.4, 0.4, 1) both;
}

.st[data-verdict='miss'] .st__word {
  color: #ff8a6a;
}

.st[data-verdict='good'] .st__word {
  color: #fff1dc;
}

/* la vague de feu du Brasier : petite à la gueule du boss, elle enfle en avançant et atteint le héros quand l'anneau le touche */
.st__wave {
  position: absolute;
  top: var(--st-ground);
  aspect-ratio: 28 / 44;
  translate: -50% -100%;
  background: var(--st-firewave) 0 0 / 300% 100% no-repeat;
  opacity: 0;
  pointer-events: none;
  transform-origin: 50% 100%;
  animation: st-surge var(--st-travel) cubic-bezier(0.5, 0, 0.85, 0.55) forwards, st-frames-3 270ms steps(3, jump-none) infinite, st-show calc(var(--st-travel) + 220ms) linear;
}

/* les trois gueules : elles fondent sur le héros et claquent */
.st__jaw {
  position: absolute;
  aspect-ratio: 30 / 19;
  translate: -50% -50%;
  background: var(--st-jaw) 0 0 / 200% 100% no-repeat;
  opacity: 0;
  pointer-events: none;
  animation: st-sweep var(--st-travel) cubic-bezier(0.5, 0, 0.9, 0.6) forwards, st-snap calc(var(--st-travel) + 160ms) linear forwards, st-show calc(var(--st-travel) + 160ms) linear;
}

/* la ruée : la poussière que le boss soulève en partant */
.st__trail {
  position: absolute;
  top: var(--st-ground);
  width: calc(var(--st-lane) * 0.4);
  aspect-ratio: 18 / 10;
  translate: -50% -90%;
  background: var(--st-dust) 0 0 / 300% 100% no-repeat;
  opacity: 0;
  pointer-events: none;
  animation: st-frames-3 420ms steps(3, jump-none) forwards, st-show 420ms linear;
}

.st__spark {
  position: absolute;
  z-index: 2;
  width: clamp(4rem, 16vw, 7rem);
  aspect-ratio: 1;
  translate: -50% -50%;
  background: var(--st-spark) 0 0 / 400% 100% no-repeat;
  opacity: 0;
  pointer-events: none;
  animation: st-frames-4 320ms steps(4, jump-none) forwards, st-show 320ms linear;
}

/* ── les planches : une image par pas ── */
@keyframes st-frames-3 { to { background-position-x: 100%; } }
@keyframes st-frames-4 { to { background-position-x: 100%; } }
@keyframes st-frames-5 { to { background-position-x: 100%; } }
@keyframes st-snap { 0%, 88% { background-position-x: 0; } 89%, 100% { background-position-x: 100%; } }
@keyframes st-show { from, to { opacity: 1; } }
@keyframes st-clock { from, to { opacity: 0; } }
@keyframes st-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes st-out { to { opacity: 0; } }
@keyframes st-wait { 50% { opacity: 0.25; } }
@keyframes st-pop { from { opacity: 0; scale: 0.6; } to { opacity: 1; scale: 1; } }
@keyframes st-charge { from { opacity: 0.25; scale: 0.7; } to { opacity: 0.95; scale: 1.12; } }
@keyframes st-close { from { scale: 2.9; } to { scale: 1; } }
/* (le cercle du repère fait 12,4 px de rayon sur la planche, l'anneau 19,5 : il finit à cette proportion) */
@keyframes st-close-hero { from { scale: 2.5; } to { scale: 0.62; } }
@keyframes st-late { from { scale: 0.62; opacity: 1; } to { scale: 0.44; opacity: 0; } }
@keyframes st-flash { from { filter: brightness(3); scale: 1.12; } to { filter: none; scale: 1; } }
@keyframes st-shadow { from { scale: 0.16; } to { scale: 1; } }
@keyframes st-fall {
  from { translate: var(--st-from-x) var(--st-from-y); }
  to { translate: 0 -100%; }
}
@keyframes st-surge {
  from { transform: translate(var(--st-from-x, 0), var(--st-from-y, 0)) scale(0.3); }
  to { transform: translate(0, 0) scale(1); }
}

@keyframes st-sweep {
  from { transform: translate(var(--st-from-x, 0), var(--st-from-y, 0)); }
  to { transform: translate(0, 0); }
}

@media (prefers-reduced-motion: reduce) {
  .st__fire,
  .st__charge {
    animation: none;
  }
}
</style>
