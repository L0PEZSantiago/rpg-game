<script setup>
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import RpgButton from './RpgButton.vue'
import { DUELIST, DUEL_RULES } from '../../game/data'
import { DUEL_CELLS, advanceDuel, cellAt, createDuel, drainDuelEvents, mistView, positionOf, ringOf } from '../../game/duel'
import { playSfx } from '../audio/sfx.js'

/**
 * Le Duel des mèches : l'arène, en plein écran. La partie elle-même est dans src/game/duel.js ; ici on
 * la fait avancer au rythme de l'écran, on la dessine, et on lui passe les touches du joueur.
 *
 *   seed, tier : la partie ouverte par le moteur (startDuel)
 *   hero       : { name, idle, walk, death } — les planches du héros (images de 64 × 64 : 4, 6 et 8)
 *   outcome    : null tant que le moteur n'a pas répondu à la fin du duel, puis
 *                { won, rewards: [{ key, label, quantity, style, times }] } — `times` : « Bombe ×4 » plutôt que « 250 Or »
 *
 * Émet `finish(won)` une seule fois, quand la partie est jouée (ou abandonnée), puis `close`.
 *
 * Rien ne couvre l'arène : le tableau des manches est sur le cadre, au-dessus ; la croix et le bouton
 * de bombe sont dessous (téléphone debout) ou de part et d'autre (téléphone couché).
 */
const props = defineProps({
  seed: { type: Number, required: true },
  tier: { type: Number, default: 0 },
  hero: { type: Object, required: true },
  outcome: { type: Object, default: null },
})
const emit = defineEmits(['finish', 'close'])

const R = DUEL_RULES
const ART = '/assets/sprites/duel'
/** Les formes de flamme, dans l'ordre de la planche (scripts/gen-duel-assets.mjs). */
const FLAME_SHAPES = ['center', 'h', 'v', 'left', 'right', 'up', 'down']
const BONUS_ORDER = ['bomb', 'range', 'speed', 'shield']
/** Un personnage tient dans une image de 64 × 64 : ses pieds, et sa hauteur dessinée. */
const FIGURE = { frame: 64, footX: 31.5, footY: 48, tall: 36 }

const stage = ref(null)
const canvas = ref(null)
const pad = ref(null)

/** Ce que montre le cadre : il ne change que lorsque la partie change. */
const hud = reactive({
  round: 1,
  wins: [0, 0],
  banner: '',
  count: '',
  sides: [
    { bomb: R.bombs, range: R.range, speed: 0, shield: false },
    { bomb: R.bombs, range: R.range, speed: 0, shield: false },
  ],
})
/** null tant qu'on joue ; puis 'won' ou 'lost'. */
const ended = ref(null)
const leaving = ref(false)
const padDir = ref(null)

const duel = createDuel({ seed: props.seed, tier: props.tier })
if (import.meta.env.DEV) window.__duel = duel

/* ───────── Les images ───────── */

const sheets = {}

/** Charge une planche. Un SVG est d'abord rendu tel quel sur une toile : ses pixels restent nets à toute taille. */
function loadSheet(key, url, frames) {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      let source = image
      if (url.endsWith('.svg')) {
        source = document.createElement('canvas')
        source.width = image.naturalWidth
        source.height = image.naturalHeight
        source.getContext('2d').drawImage(image, 0, 0)
      }
      sheets[key] = { source, frames, fw: source.width / frames, fh: source.height }
      resolve()
    }
    image.onerror = () => resolve()
    image.src = url
  })
}

function loadSheets() {
  return Promise.all([
    loadSheet('floor', `${ART}/floor.svg`, 2),
    loadSheet('pillar', `${ART}/pillar.svg`, 1),
    loadSheet('crate', `${ART}/crate.svg`, 2),
    loadSheet('frame', `${ART}/frame.svg`, 3),
    loadSheet('bomb', `${ART}/bomb.svg`, 4),
    loadSheet('flame', `${ART}/flame.svg`, FLAME_SHAPES.length * 3),
    loadSheet('bonus', `${ART}/bonus.svg`, 4),
    loadSheet('mist', `${ART}/mist.svg`, 3),
    loadSheet('rival', `${ART}/boutefeu.svg`, 12),
    loadSheet('heroIdle', props.hero.idle, 4),
    loadSheet('heroWalk', props.hero.walk, 6),
    loadSheet('heroDeath', props.hero.death, 8),
  ])
}

/* ───────── Les touches ───────── */

const KEY_DIRS = {
  arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right',
  z: 'up', w: 'up', s: 'down', q: 'left', a: 'left', d: 'right',
}
const BOMB_KEYS = new Set([' ', 'spacebar', 'enter', 'e', 'b'])
/** Les directions tenues au clavier, la dernière pressée en tête. */
let held = []
let bombQueued = false
/** Un appui bref (touche ou croix, relâché avant l'image suivante) vaut quand même un pas. */
let tapped = null

function onKey(event) {
  if (ended.value) return
  const key = event.key.toLowerCase()
  const dir = KEY_DIRS[key]
  const down = event.type === 'keydown'
  if (!dir && !BOMB_KEYS.has(key) && key !== 'escape') return
  // (tant que l'arène est ouverte, ces touches ne vont pas à la carte)
  event.preventDefault()
  event.stopPropagation()
  if (dir) {
    held = held.filter((entry) => entry !== dir)
    if (down) {
      held.unshift(dir)
      if (!event.repeat) tapped = dir
    }
  } else if (down && !event.repeat && key !== 'escape') {
    bombQueued = true
  }
}

function readPad(event) {
  const box = pad.value.getBoundingClientRect()
  const dx = event.clientX - (box.left + box.width / 2)
  const dy = event.clientY - (box.top + box.height / 2)
  if (Math.hypot(dx, dy) < box.width * 0.1) padDir.value = null
  else padDir.value = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
}
function padDown(event) {
  try {
    pad.value.setPointerCapture?.(event.pointerId)
  } catch {
    // (un pointeur déjà relâché : la croix marche quand même, le temps de l'appui)
  }
  readPad(event)
  if (padDir.value) tapped = padDir.value
}
function padMove(event) {
  if (event.buttons || event.pointerType === 'touch') readPad(event)
}
function padUp() {
  padDir.value = null
}
function dropBomb() {
  if (!ended.value) bombQueued = true
}

function currentInput() {
  const dirs = padDir.value ? [padDir.value, ...held] : held
  return { dir: dirs[0] ?? tapped, alt: dirs[1] ?? null, bomb: bombQueued }
}

/* ───────── La boucle ───────── */

let raf = 0
let last = 0
let carry = 0
let shakeUntil = 0
let lastCount = ''
/** Les éclats purement décoratifs : { x, y, since, color }. */
let rings = []
let view = { cell: 32, width: 0, height: 0, dpr: 1 }

function fit() {
  if (!stage.value || !canvas.value) return
  const box = stage.value.getBoundingClientRect()
  const cell = Math.max(12, Math.floor(Math.min(box.width / (R.cols + 2), box.height / (R.rows + 2))))
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  view = { cell, width: cell * (R.cols + 2), height: cell * (R.rows + 2), dpr }
  canvas.value.width = Math.round(view.width * dpr)
  canvas.value.height = Math.round(view.height * dpr)
  canvas.value.style.width = `${view.width}px`
  canvas.value.style.height = `${view.height}px`
}

function hear(event) {
  if (event.type === 'bomb') playSfx('fuse')
  if (event.type === 'boom') {
    playSfx('boom')
    shakeUntil = duel.t + 170
  }
  if (event.type === 'pickup') {
    playSfx('sparkle')
    rings.push({ x: event.x, y: event.y, since: duel.t, color: event.who === 0 ? '255, 240, 184' : '255, 154, 60' })
  }
  if (event.type === 'shield') playSfx('fx-clang')
  if (event.type === 'death') playSfx('crash')
  if (event.type === 'go') playSfx('confirm')
  if (event.type === 'mist') playSfx('whoosh')
  if (event.type === 'roundEnd') playSfx(event.winner === 0 ? 'equip' : 'deny')
  if (event.type === 'match') finish(event.winner === 0)
}

function finish(won) {
  if (ended.value) return
  ended.value = won ? 'won' : 'lost'
  held = []
  padDir.value = null
  emit('finish', won)
}

function syncHud() {
  hud.round = duel.round
  hud.wins[0] = duel.wins[0]
  hud.wins[1] = duel.wins[1]
  duel.actors.forEach((actor, index) => {
    const side = hud.sides[index]
    side.bomb = actor.bombsMax
    side.range = actor.range
    side.speed = actor.speedUps
    side.shield = actor.shield
  })
  let banner = ''
  let count = ''
  if (duel.phase === 'intro') {
    const left = duel.phaseUntil - duel.t
    if (left > 1800) banner = `Manche ${duel.round}`
    else count = String(Math.max(1, Math.ceil(left / 600)))
  } else if (duel.phase === 'play' && duel.t - duel.playSince < 600) {
    banner = 'Feu !'
  } else if (duel.phase === 'over' && duel.roundWinner !== undefined) {
    banner = duel.roundWinner === 0 ? 'Manche gagnée' : duel.roundWinner === 1 ? 'Manche perdue' : 'Manche nulle'
  }
  hud.banner = banner
  hud.count = count
  if (count && count !== lastCount) playSfx('tick')
  lastCount = count
}

function loop(now) {
  raf = requestAnimationFrame(loop)
  const elapsed = Math.min(250, now - (last || now))
  last = now
  if (!ended.value || duel.phase !== 'done') {
    const input = currentInput()
    const before = duel.t
    carry = advanceDuel(duel, carry + elapsed, ended.value ? {} : input)
    if (duel.t !== before) {
      bombQueued = false
      // (l'appui bref est retenu jusqu'à ce que le héros puisse faire son pas)
      if (!duel.actors[0].moving || duel.phase !== 'play') tapped = null
    }
    for (const event of drainDuelEvents(duel)) hear(event)
  }
  syncHud()
  draw(duel.t + (duel.phase === 'done' ? 0 : carry), now)
}

/* ───────── Le dessin ───────── */

function tile(ctx, sheet, frame, x, y, size, alpha = 1) {
  if (!sheet) return
  if (alpha !== 1) ctx.globalAlpha = alpha
  ctx.drawImage(sheet.source, sheet.fw * frame, 0, sheet.fw, sheet.fh, x, y, size, size)
  if (alpha !== 1) ctx.globalAlpha = 1
}

/** Un personnage : ses pieds posés un peu sous le milieu de sa case. */
function figure(ctx, sheet, frame, cx, cy, { flip = false, alpha = 1 } = {}) {
  if (!sheet) return
  const scale = (view.cell * 1.3) / FIGURE.tall
  const size = FIGURE.frame * scale
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(cx, cy + view.cell * 0.34)
  if (flip) ctx.scale(-1, 1)
  ctx.drawImage(sheet.source, sheet.fw * frame, 0, sheet.fw, sheet.fh, -FIGURE.footX * scale, -FIGURE.footY * scale, size, size)
  ctx.restore()
}

function drawActor(ctx, actor, t, clock) {
  const cell = view.cell
  const spot = positionOf(actor, t)
  const cx = (spot.x + 1.5) * cell
  let cy = (spot.y + 1.5) * cell
  const flip = actor.facing === 'left'
  if (!actor.alive) {
    const since = t - actor.diedAt
    if (actor.id === 0) figure(ctx, sheets.heroDeath, Math.min(7, Math.floor(since / 90)), cx, cy)
    else figure(ctx, sheets.rival, 10 + (Math.floor(since / 320) % 2), cx, cy)
    return
  }
  // le vainqueur de la manche saute de joie
  if (duel.phase === 'over' && duel.roundWinner === actor.id) cy -= Math.abs(Math.sin(clock / 130)) * cell * 0.18
  // après un bouclier brisé, il clignote le temps où rien ne le touche
  const alpha = t < actor.graceUntil && Math.floor(clock / 80) % 2 ? 0.35 : 1
  const walking = actor.moving && t < actor.moveEnd
  if (actor.id === 0) {
    if (walking) figure(ctx, sheets.heroWalk, Math.floor(clock / 90) % 6, cx, cy, { flip, alpha })
    else figure(ctx, sheets.heroIdle, Math.floor(clock / 220) % 4, cx, cy, { flip, alpha })
  } else {
    figure(ctx, sheets.rival, walking ? 4 + (Math.floor(clock / 90) % 6) : Math.floor(clock / 220) % 4, cx, cy, { flip, alpha })
  }
  if (actor.shield) {
    const pulse = 0.5 + 0.5 * Math.sin(clock / 160)
    ctx.beginPath()
    ctx.ellipse(cx, cy - cell * 0.12, cell * (0.56 + pulse * 0.04), cell * (0.72 + pulse * 0.04), 0, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(140, 210, 255, ${0.16 + pulse * 0.1})`
    ctx.fill()
    ctx.lineWidth = Math.max(2, cell * 0.06)
    ctx.strokeStyle = `rgba(200, 236, 255, ${0.75 + pulse * 0.25})`
    ctx.stroke()
  }
}

function draw(t, clock) {
  const el = canvas.value
  if (!el) return
  const ctx = el.getContext('2d')
  const cell = view.cell
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, view.width, view.height)
  if (t < shakeUntil) ctx.translate(Math.round(Math.sin(clock / 14) * cell * 0.06), Math.round(Math.cos(clock / 11) * cell * 0.06))

  // le mur d'enceinte, ses torches sur le mur du fond
  const torch = 1 + (Math.floor(clock / 170) % 2)
  for (let y = 0; y < R.rows + 2; y += 1) {
    for (let x = 0; x < R.cols + 2; x += 1) {
      if (x > 0 && y > 0 && x <= R.cols && y <= R.rows) continue
      tile(ctx, sheets.frame, y === 0 && x % 3 === 0 && x > 0 && x <= R.cols ? torch : 0, x * cell, y * cell, cell)
    }
  }
  // le sol
  for (let y = 0; y < R.rows; y += 1) {
    for (let x = 0; x < R.cols; x += 1) tile(ctx, sheets.floor, (x + y) % 2, (x + 1) * cell, (y + 1) * cell, cell)
  }
  // les bonus posés au sol
  for (const bonus of duel.bonuses) {
    const bob = Math.sin(clock / 260 + bonus.x) * cell * 0.05
    const glow = 0.35 + 0.25 * Math.sin(clock / 200 + bonus.y)
    ctx.beginPath()
    ctx.arc((bonus.x + 1.5) * cell, (bonus.y + 1.5) * cell, cell * 0.46, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(255, 224, 140, ${glow})`
    ctx.fill()
    tile(ctx, sheets.bonus, BONUS_ORDER.indexOf(bonus.type), (bonus.x + 1.08) * cell, (bonus.y + 1.08) * cell + bob, cell * 0.84)
  }
  // rangée par rangée : piliers, caisses et bombes, puis les flammes et les combattants
  for (let y = 0; y < R.rows; y += 1) {
    for (let x = 0; x < R.cols; x += 1) {
      const kind = cellAt(duel, x, y)
      if (kind === DUEL_CELLS.pillar) tile(ctx, sheets.pillar, 0, (x + 1) * cell, (y + 1) * cell, cell)
      if (kind === DUEL_CELLS.crate) tile(ctx, sheets.crate, (x * 7 + y * 3) % 5 === 0 ? 1 : 0, (x + 1) * cell, (y + 1) * cell, cell)
    }
    for (const bomb of duel.bombs) {
      if (bomb.y !== y) continue
      // la mèche raccourcit : la bombe bat de plus en plus vite
      const left = bomb.explodeAt - t
      const beat = left > 1300 ? 230 : left > 600 ? 130 : 70
      const swell = left < 600 ? 1.12 : 1.02
      const size = cell * swell
      tile(ctx, sheets.bomb, Math.floor((t - bomb.placedAt) / beat) % 4, (bomb.x + 1.5) * cell - size / 2, (bomb.y + 1.5) * cell - size / 2, size)
    }
    for (const flame of duel.flames) {
      if (flame.y !== y) continue
      const lying = flame.arm === 'left' || flame.arm === 'right'
      const shape = flame.arm === 'center' ? 'center' : flame.tip ? flame.arm : lying ? 'h' : 'v'
      const frame = FLAME_SHAPES.indexOf(shape) * 3 + (Math.floor((t - flame.since) / 90) % 3)
      tile(ctx, sheets.flame, frame, (flame.x + 1) * cell, (flame.y + 1) * cell, cell, Math.min(1, Math.max(0, (flame.until - t) / 140)))
    }
    for (const actor of duel.actors) {
      if (Math.round(positionOf(actor, t).y) === y) drawActor(ctx, actor, t, clock)
    }
  }
  // les éclats d'un bonus ramassé
  rings = rings.filter((ring) => t - ring.since < 380)
  for (const ring of rings) {
    const grown = (t - ring.since) / 380
    ctx.beginPath()
    ctx.arc((ring.x + 1.5) * cell, (ring.y + 1.5) * cell, cell * (0.3 + grown * 0.7), 0, Math.PI * 2)
    ctx.lineWidth = Math.max(2, cell * 0.1 * (1 - grown))
    ctx.strokeStyle = `rgba(${ring.color}, ${1 - grown})`
    ctx.stroke()
  }
  // la brume : les anneaux avalés, et celui qui frémit avant de l'être
  const mist = mistView(duel)
  if (mist.rings > 0 || mist.warning) {
    const drift = Math.floor(clock / 260) % 3
    for (let y = 0; y < R.rows; y += 1) {
      for (let x = 0; x < R.cols; x += 1) {
        const ring = ringOf(x, y)
        if (ring < mist.rings) tile(ctx, sheets.mist, (drift + x + y) % 3, (x + 1) * cell, (y + 1) * cell, cell)
        else if (mist.warning && ring === mist.rings) tile(ctx, sheets.mist, (drift + x + y) % 3, (x + 1) * cell, (y + 1) * cell, cell, 0.22 + 0.2 * Math.sin(clock / 110))
      }
    }
  }
}

/* ───────── Le début et la fin ───────── */

let abandonTimer = 0
function abandon() {
  if (ended.value) return
  if (!leaving.value) {
    // (un second appui confirme : on ne quitte pas l'arène d'un geste de travers)
    leaving.value = true
    abandonTimer = setTimeout(() => (leaving.value = false), 3000)
    return
  }
  finish(false)
}

let observer = null
onMounted(async () => {
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('keyup', onKey, true)
  window.addEventListener('blur', padUp)
  fit()
  observer = new ResizeObserver(fit)
  observer.observe(stage.value)
  await loadSheets()
  raf = requestAnimationFrame(loop)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  clearTimeout(abandonTimer)
  observer?.disconnect()
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('keyup', onKey, true)
  window.removeEventListener('blur', padUp)
  if (import.meta.env.DEV && window.__duel === duel) delete window.__duel
})

const badges = [
  { key: 'bomb', index: 0 },
  { key: 'range', index: 1 },
  { key: 'speed', index: 2 },
  { key: 'shield', index: 3 },
]
const badgeStyle = (index) => ({ backgroundImage: `url('${ART}/bonus.svg')`, backgroundPosition: `${(index / 3) * 100}% 0` })
const badgeText = (side, key) => (key === 'shield' ? '' : key === 'speed' ? (side.speed ? `+${side.speed}` : '') : String(side[key]))
const badgeOn = (side, key) => (key === 'shield' ? side.shield : key === 'speed' ? side.speed > 0 : true)
</script>

<template>
  <div class="mduel" role="dialog" aria-modal="true" :aria-label="DUELIST.title" data-sfx="none">
    <header class="mduel__bar">
      <div class="mduel__side mduel__side--me">
        <span class="mduel__face"><span class="mduel__face-art" :style="{ backgroundImage: `url('${hero.idle}')` }"></span></span>
        <span class="mduel__name">{{ hero.name }}</span>
        <span class="mduel__pips" :aria-label="`${hud.wins[0]} manche(s) gagnée(s)`">
          <i v-for="n in R.roundsToWin" :key="n" class="mduel__pip" :class="{ 'is-lit': hud.wins[0] >= n }"></i>
        </span>
        <span class="mduel__badges">
          <span v-for="badge in badges" :key="badge.key" class="mduel__badge" :class="{ 'is-off': !badgeOn(hud.sides[0], badge.key) }">
            <i class="mduel__badge-art" :style="badgeStyle(badge.index)"></i>
            <b v-if="badgeText(hud.sides[0], badge.key)">{{ badgeText(hud.sides[0], badge.key) }}</b>
          </span>
        </span>
      </div>
      <div class="mduel__mid">
        <strong class="mduel__round">Manche {{ hud.round }}</strong>
        <button v-if="!ended" type="button" class="mduel__quit" :class="{ 'is-armed': leaving }" @click="abandon">{{ leaving ? 'Abandonner ?' : 'Abandonner' }}</button>
      </div>
      <div class="mduel__side mduel__side--foe">
        <span class="mduel__face"><img :src="DUELIST.portrait" alt="" /></span>
        <span class="mduel__name">{{ DUELIST.short }}</span>
        <span class="mduel__pips" :aria-label="`${hud.wins[1]} manche(s) gagnée(s)`">
          <i v-for="n in R.roundsToWin" :key="n" class="mduel__pip" :class="{ 'is-lit': hud.wins[1] >= n }"></i>
        </span>
        <span class="mduel__badges">
          <span v-for="badge in badges" :key="badge.key" class="mduel__badge" :class="{ 'is-off': !badgeOn(hud.sides[1], badge.key) }">
            <i class="mduel__badge-art" :style="badgeStyle(badge.index)"></i>
            <b v-if="badgeText(hud.sides[1], badge.key)">{{ badgeText(hud.sides[1], badge.key) }}</b>
          </span>
        </span>
      </div>
    </header>

    <div ref="stage" class="mduel__stage">
      <div class="mduel__field">
        <canvas ref="canvas" class="mduel__canvas"></canvas>
        <p v-if="hud.count && !ended" :key="hud.count" class="mduel__count" aria-hidden="true">{{ hud.count }}</p>
        <p v-else-if="hud.banner && !ended" :key="hud.banner" class="mduel__banner" role="status">{{ hud.banner }}</p>
      </div>
    </div>

    <div v-if="!ended" class="mduel__pads">
      <div
        ref="pad"
        class="mduel__dpad"
        :data-dir="padDir"
        aria-label="Se déplacer"
        @pointerdown.prevent="padDown"
        @pointermove.prevent="padMove"
        @pointerup="padUp"
        @pointercancel="padUp"
        @lostpointercapture="padUp"
      >
        <i class="mduel__arrow mduel__arrow--up"></i>
        <i class="mduel__arrow mduel__arrow--left"></i>
        <i class="mduel__arrow mduel__arrow--right"></i>
        <i class="mduel__arrow mduel__arrow--down"></i>
      </div>
      <button type="button" class="mduel__bomb" aria-label="Poser une bombe" @pointerdown.prevent="dropBomb">
        <i class="mduel__bomb-art"></i>
      </button>
    </div>

    <section v-if="ended" class="mduel__end" :class="`mduel__end--${ended}`">
      <h2 class="mduel__verdict">{{ ended === 'won' ? 'Victoire' : 'Défaite' }}</h2>
      <div class="mduel__speech">
        <img class="mduel__speech-face" :src="DUELIST.portrait" alt="" />
        <p>{{ ended === 'won' ? DUELIST.win : DUELIST.lose }}</p>
      </div>
      <ul v-if="ended === 'won' && outcome?.won" class="mduel__loot" aria-label="Récompense">
        <li v-for="reward in outcome.rewards" :key="reward.key" class="mduel__reward" :title="reward.label">
          <i class="mduel__reward-art" :style="reward.style"></i>
          <template v-if="reward.times">
            <span>{{ reward.label }}</span>
            <b>×{{ reward.quantity }}</b>
          </template>
          <template v-else>
            <b>{{ reward.quantity }}</b>
            <span>{{ reward.label }}</span>
          </template>
        </li>
      </ul>
      <RpgButton class="mduel__leave" variant="gold" size="lg" :disabled="!outcome" data-sfx="confirm" @click="emit('close')">Reprendre la route</RpgButton>
    </section>
  </div>
</template>

<style scoped>
.mduel {
  --badge: 30px;
  --face: 48px;
  position: fixed;
  inset: 0;
  z-index: 8000;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 8px;
  padding: max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
  background: radial-gradient(ellipse at 50% 40%, #2a1a10 0%, #150c07 60%, #0a0604 100%);
  color: var(--text, #f6e9c8);
  font-family: var(--font-ui);
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}

/* ───────── Le cadre : les deux duellistes, les manches ───────── */

.mduel__bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}

.mduel__side {
  display: grid;
  grid-template-columns: var(--face) minmax(0, 1fr);
  grid-template-areas: 'face name' 'face pips' 'badges badges';
  align-items: center;
  column-gap: 8px;
  row-gap: 2px;
  min-width: 0;
}

.mduel__side--foe {
  grid-template-columns: minmax(0, 1fr) var(--face);
  grid-template-areas: 'name face' 'pips face' 'badges badges';
  justify-items: end;
  text-align: right;
}

.mduel__face {
  grid-area: face;
  position: relative;
  width: var(--face);
  height: var(--face);
  overflow: hidden;
  background: #1d120b;
  box-shadow: 0 0 0 2px var(--gold-lo, #96591a), 0 0 0 4px #000;
}

.mduel__face img {
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
}

/* (la planche du héros a quatre images : on cadre la première sur son buste) */
.mduel__face-art {
  position: absolute;
  left: -62%;
  top: -34%;
  width: 224%;
  height: 224%;
  background-size: 400% 100%;
  background-position: 0 0;
  background-repeat: no-repeat;
  image-rendering: pixelated;
}

.mduel__name {
  grid-area: name;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  font: 700 0.95rem/1.15 var(--font-heading);
  text-overflow: ellipsis;
  white-space: nowrap;
  text-shadow: 0 2px 0 rgba(0, 0, 0, 0.6);
}

.mduel__pips {
  grid-area: pips;
  display: inline-flex;
  gap: 6px;
}

.mduel__pip {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #2a1c12;
  box-shadow: inset 0 0 0 2px #5b3d24;
}

.mduel__pip.is-lit {
  background: radial-gradient(circle at 50% 60%, #fff6cf 0%, #ffd75e 30%, #ff9a2e 62%, #e2491c 100%);
  box-shadow: inset 0 0 0 2px #8f2012, 0 0 10px rgba(255, 154, 46, 0.8);
}

.mduel__badges {
  grid-area: badges;
  display: inline-flex;
  gap: 6px;
  margin-top: 4px;
}

.mduel__badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: calc(var(--badge) + 14px);
  font: 700 0.9rem/1 var(--font-ui);
  font-variant-numeric: tabular-nums;
}

.mduel__badge.is-off {
  opacity: 0.3;
  filter: grayscale(1);
}

.mduel__badge-art,
.mduel__reward-art {
  width: var(--badge);
  height: var(--badge);
  flex: none;
  background-size: 400% 100%;
  background-repeat: no-repeat;
  image-rendering: pixelated;
}

.mduel__mid {
  display: grid;
  justify-items: center;
  gap: 6px;
}

.mduel__round {
  font: 700 1.15rem/1 var(--font-heading);
  color: var(--gold-hi, #f6cd6c);
  text-shadow: 0 2px 0 rgba(0, 0, 0, 0.6);
  white-space: nowrap;
}

.mduel__quit {
  padding: 6px 10px;
  border: 0;
  background: #2a1c12;
  box-shadow: 0 0 0 2px #5b3d24;
  color: var(--text-dim, #d6bc8c);
  font: 600 0.85rem/1 var(--font-ui);
  cursor: pointer;
}

.mduel__quit.is-armed {
  background: #6b1c14;
  box-shadow: 0 0 0 2px var(--danger, #c9482f);
  color: #fff;
}

/* ───────── L'arène ───────── */

.mduel__stage {
  display: grid;
  place-items: center;
  min-height: 0;
  min-width: 0;
}

.mduel__field {
  position: relative;
  line-height: 0;
  box-shadow: 0 0 0 3px #000, 0 0 0 6px var(--gold-lo, #96591a), 0 18px 40px rgba(0, 0, 0, 0.6);
}

.mduel__canvas {
  display: block;
  image-rendering: pixelated;
}

.mduel__count,
.mduel__banner {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: 0;
  pointer-events: none;
  font-family: var(--font-heading);
  font-weight: 900;
  line-height: 1;
  color: #fff6cf;
  text-shadow: 0 3px 0 #8f2012, 0 0 18px rgba(0, 0, 0, 0.9), 0 0 4px #000;
}

.mduel__count {
  font-size: clamp(3.4rem, 18vmin, 8rem);
  animation: duel-count 0.6s ease-out both;
}

.mduel__banner {
  font-size: clamp(1.7rem, 8vmin, 3.6rem);
  animation: duel-banner 0.35s ease-out both;
}

@keyframes duel-count {
  from { opacity: 0; scale: 1.7; }
  25% { opacity: 1; scale: 1; }
  to { opacity: 0.2; scale: 0.85; }
}

@keyframes duel-banner {
  from { opacity: 0; translate: 0 14px; }
  to { opacity: 1; translate: 0 0; }
}

/* ───────── La croix et la bombe (écrans tactiles) ───────── */

.mduel__pads {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 4px 12px 8px;
}

.mduel__dpad {
  position: relative;
  width: min(42vw, 176px);
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(circle, #3b2416 0%, #24150d 70%);
  box-shadow: 0 0 0 3px #5b3d24, 0 0 0 5px #000, inset 0 0 18px rgba(0, 0, 0, 0.6);
  touch-action: none;
}

.mduel__arrow {
  position: absolute;
  width: 0;
  height: 0;
  border: 16px solid transparent;
  opacity: 0.55;
}

.mduel__arrow--up { left: 50%; top: 9%; translate: -50% 0; border-top: 0; border-bottom: 22px solid var(--gold, #e2a93f); }
.mduel__arrow--down { left: 50%; bottom: 9%; translate: -50% 0; border-bottom: 0; border-top: 22px solid var(--gold, #e2a93f); }
.mduel__arrow--left { top: 50%; left: 9%; translate: 0 -50%; border-left: 0; border-right: 22px solid var(--gold, #e2a93f); }
.mduel__arrow--right { top: 50%; right: 9%; translate: 0 -50%; border-right: 0; border-left: 22px solid var(--gold, #e2a93f); }

.mduel__dpad[data-dir='up'] .mduel__arrow--up,
.mduel__dpad[data-dir='down'] .mduel__arrow--down,
.mduel__dpad[data-dir='left'] .mduel__arrow--left,
.mduel__dpad[data-dir='right'] .mduel__arrow--right {
  opacity: 1;
  filter: drop-shadow(0 0 6px rgba(255, 210, 110, 0.9));
}

.mduel__bomb {
  width: min(34vw, 132px);
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #7a2a1c 0%, #4a140e 70%);
  box-shadow: 0 0 0 3px var(--danger, #c9482f), 0 0 0 5px #000, inset 0 0 18px rgba(0, 0, 0, 0.5);
  touch-action: none;
  cursor: pointer;
}

.mduel__bomb:active {
  scale: 0.94;
  filter: brightness(1.25);
}

.mduel__bomb-art {
  display: block;
  width: 72%;
  height: 72%;
  margin: 14%;
  background: url('/assets/sprites/duel/bomb.svg') 0 0 / 400% 100% no-repeat;
  image-rendering: pixelated;
}

@media (hover: none), (pointer: coarse) {
  .mduel__pads {
    display: flex;
  }
}

/* ───────── La fin ───────── */

.mduel__end {
  position: absolute;
  inset: 0;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 16px;
  padding: 20px;
  background: rgba(10, 6, 4, 0.82);
  text-align: center;
  animation: duel-banner 0.4s ease-out both;
  touch-action: auto;
}

.mduel__verdict {
  margin: 0;
  font: 900 clamp(2.4rem, 11vmin, 4.6rem) / 1 var(--font-heading);
  color: #fff6cf;
  text-shadow: 0 3px 0 #8f2012, 0 0 24px rgba(255, 154, 46, 0.7);
}

.mduel__end--lost .mduel__verdict {
  color: #cdbfae;
  text-shadow: 0 3px 0 #2b2725, 0 0 18px rgba(0, 0, 0, 0.9);
}

.mduel__speech {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  max-width: 520px;
  padding: 10px 14px;
  background: #24150d;
  box-shadow: 0 0 0 2px var(--gold-lo, #96591a), 0 0 0 4px #000;
  text-align: left;
}

.mduel__speech-face {
  width: 72px;
  height: 72px;
  image-rendering: pixelated;
}

.mduel__speech p {
  margin: 0;
  font: 500 1.05rem/1.4 var(--font-ui);
}

.mduel__loot {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  max-width: 560px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mduel__reward {
  --badge: 36px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  background: #2f1c11;
  box-shadow: 0 0 0 2px var(--gold-lo, #96591a);
  font: 600 0.95rem/1.2 var(--font-ui);
  animation: duel-reward 0.45s ease-out both;
}

.mduel__reward:nth-child(2) { animation-delay: 0.12s; }
.mduel__reward:nth-child(3) { animation-delay: 0.24s; }
.mduel__reward:nth-child(4) { animation-delay: 0.36s; }
.mduel__reward:nth-child(n + 5) { animation-delay: 0.48s; }

.mduel__reward b {
  font-size: 1.15rem;
  color: var(--gold-hi, #f6cd6c);
}

.mduel__reward-art {
  background-size: contain;
  background-position: center;
}

@keyframes duel-reward {
  from { opacity: 0; scale: 0.6; }
  to { opacity: 1; scale: 1; }
}

/* ───────── Téléphone debout : un cadre plus serré ───────── */

@media (max-width: 560px) {
  .mduel {
    --badge: 26px;
    --face: 40px;
    gap: 6px;
  }

  .mduel__bar {
    gap: 6px;
  }

  .mduel__name {
    font-size: 0.85rem;
  }

  .mduel__badges {
    gap: 4px;
  }

  /* (la place est comptée : le nombre se pose sur le coin de son signe) */
  .mduel__badge {
    position: relative;
    min-width: 0;
    font-size: 0.8rem;
  }

  .mduel__badge b {
    position: absolute;
    right: -2px;
    bottom: -5px;
    text-shadow: 0 0 2px #000, 0 1px 0 #000, 1px 0 0 #000, -1px 0 0 #000, 0 -1px 0 #000;
  }

  .mduel__round {
    font-size: 1rem;
  }

  .mduel__quit {
    padding: 6px 5px;
    font-size: 0.8rem;
  }
}

/* ───────── Téléphone couché : la croix à gauche, la bombe à droite, l'arène entre les deux ───────── */

@media (max-height: 520px) and (orientation: landscape) {
  .mduel {
    --badge: 24px;
    --face: 34px;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 4px 8px;
  }

  .mduel__bar {
    grid-column: 1 / -1;
  }

  .mduel__side {
    grid-template-columns: var(--face) auto auto;
    grid-template-areas: 'face pips badges';
    justify-content: start;
  }

  .mduel__side--foe {
    grid-template-columns: auto auto var(--face);
    grid-template-areas: 'badges pips face';
    justify-content: end;
  }

  /* (couché, le cadre n'a qu'une ligne : les portraits disent qui est qui) */
  .mduel__name {
    display: none;
  }

  .mduel__badges {
    margin-top: 0;
  }

  .mduel__mid {
    grid-auto-flow: column;
    align-items: center;
  }

  .mduel__stage {
    grid-column: 2;
    grid-row: 2;
  }

  .mduel__pads {
    display: contents;
  }

  .mduel__dpad {
    grid-column: 1;
    grid-row: 2;
    align-self: center;
    width: min(24vw, 168px);
    margin-left: 8px;
  }

  .mduel__bomb {
    grid-column: 3;
    grid-row: 2;
    align-self: center;
    width: min(18vw, 124px);
    margin-right: 12px;
  }

  .mduel__end {
    gap: 8px;
    padding: 8px 16px;
  }

  .mduel__speech {
    grid-template-columns: 52px minmax(0, 1fr);
    padding: 6px 10px;
  }

  .mduel__speech-face {
    width: 52px;
    height: 52px;
  }
}

@media (max-height: 520px) and (orientation: landscape) and (hover: hover) and (pointer: fine) {
  .mduel__pads {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mduel__count,
  .mduel__banner,
  .mduel__end,
  .mduel__reward {
    animation: none;
  }
}
</style>
