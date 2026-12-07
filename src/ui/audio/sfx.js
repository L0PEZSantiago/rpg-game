/**
 * Bruitages d'interface synthétisés (WebAudio) : rien à charger, rien à
 * licencier. Sons courts et feutrés — toc de bois, parchemin, cordes pincées.
 *
 *   playSfx('click')              jouer un son
 *   installUiSfx()                brancher les sons automatiques (clics,
 *                                 fenêtres qui s'ouvrent/se ferment, focus manette)
 *   audioPrefs.sfx / .music       réglages persistés (lus aussi par App.vue)
 *
 * Un élément peut choisir son son avec data-sfx="confirm" (ou "none").
 */
import { reactive, watch } from 'vue'

const STORAGE_KEY = 'voile-brise.audio'

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return { sfx: saved.sfx !== false, music: saved.music !== false }
  } catch {
    return { sfx: true, music: true }
  }
}

export const audioPrefs = reactive(loadPrefs())

watch(audioPrefs, (prefs) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ sfx: prefs.sfx, music: prefs.music }))
  } catch {
    // stockage indisponible : le réglage vaut pour la session
  }
})

let ctx = null
let out = null
let noiseBuffer = null

function audio() {
  if (ctx) return ctx
  const Ctor = window.AudioContext ?? window.webkitAudioContext
  if (!Ctor) return null
  try {
    ctx = new Ctor()
  } catch {
    return null
  }
  const soften = ctx.createBiquadFilter()
  soften.type = 'lowpass'
  soften.frequency.value = 5200
  out = ctx.createGain()
  out.gain.value = 0.55
  out.connect(soften).connect(ctx.destination)
  return ctx
}

/** Note à décroissance rapide (glisse de `from` à `to`). */
function tone({ type = 'triangle', from, to = from, at = 0, dur = 0.08, gain = 0.1 }) {
  const start = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const env = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(from, start)
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur)
  env.gain.setValueAtTime(0.0001, start)
  env.gain.exponentialRampToValueAtTime(gain, start + 0.005)
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  osc.connect(env).connect(out)
  osc.start(start)
  osc.stop(start + dur + 0.02)
}

/** Souffle filtré (froissement, frottement) dont la couleur glisse de `from` à `to`. */
function noise({ from, to = from, at = 0, dur = 0.1, gain = 0.06, q = 1.1 }) {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  }
  const start = ctx.currentTime + at
  const source = ctx.createBufferSource()
  const filter = ctx.createBiquadFilter()
  const env = ctx.createGain()
  source.buffer = noiseBuffer
  filter.type = 'bandpass'
  filter.Q.value = q
  filter.frequency.setValueAtTime(from, start)
  if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, start + dur)
  env.gain.setValueAtTime(0.0001, start)
  env.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.02, dur / 3))
  env.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  source.connect(filter).connect(env).connect(out)
  source.start(start)
  source.stop(start + dur + 0.02)
}

const RECIPES = {
  /** focus qui se déplace (manette, clavier) */
  move: () => tone({ from: 640, to: 560, dur: 0.035, gain: 0.05 }),
  /** case, médaillon */
  tick: () => tone({ from: 760, to: 990, dur: 0.05, gain: 0.08 }),
  /** bouton : toc de bois */
  click: () => {
    tone({ type: 'sine', from: 220, to: 120, dur: 0.07, gain: 0.17 })
    noise({ from: 1900, dur: 0.03, gain: 0.05 })
  },
  /** validation : deux cordes pincées */
  confirm: () => {
    tone({ from: 523.25, dur: 0.16, gain: 0.09 })
    tone({ from: 783.99, at: 0.07, dur: 0.24, gain: 0.09 })
  },
  /** onglet : page tournée */
  tab: () => {
    noise({ from: 1300, to: 3200, dur: 0.07, gain: 0.07 })
    tone({ from: 700, dur: 0.03, gain: 0.04 })
  },
  /** fenêtre : parchemin déroulé / roulé */
  open: () => {
    noise({ from: 500, to: 2600, dur: 0.16, gain: 0.07 })
    tone({ type: 'sine', from: 150, to: 195, dur: 0.1, gain: 0.08 })
  },
  close: () => {
    noise({ from: 2400, to: 450, dur: 0.12, gain: 0.06 })
    tone({ type: 'sine', from: 175, to: 110, dur: 0.09, gain: 0.08 })
  },
  /** refus */
  deny: () => {
    tone({ type: 'square', from: 196, dur: 0.08, gain: 0.04 })
    tone({ type: 'square', from: 147, at: 0.09, dur: 0.13, gain: 0.04 })
  },
  /** pièce d'équipement : tintement de métal */
  equip: () => {
    noise({ from: 3600, dur: 0.04, gain: 0.07 })
    tone({ type: 'square', from: 1180, dur: 0.13, gain: 0.03 })
    tone({ from: 1770, dur: 0.22, gain: 0.045 })
  },
  /** dés qui roulent */
  dice: () => {
    noise({ from: 2200 + Math.random() * 900, dur: 0.025, gain: 0.07, q: 3 })
    tone({ type: 'sine', from: 300 + Math.random() * 120, to: 200, dur: 0.03, gain: 0.05 })
  },
  /** pas sur la pierre */
  step: () => {
    noise({ from: 320 + Math.random() * 140, to: 180, dur: 0.07, gain: 0.05, q: 0.8 })
  },
  /** coup dans le vide */
  whoosh: () => noise({ from: 900, to: 2800, dur: 0.16, gain: 0.07, q: 2 }),
  /** jet de flammes qui s'allume : un souffle qui gronde */
  flame: () => {
    noise({ from: 420, to: 1500, dur: 0.38, gain: 0.07, q: 0.7 })
    noise({ from: 2600, to: 900, at: 0.05, dur: 0.3, gain: 0.03, q: 1.4 })
  },
  /** brûlure : crépitement sec */
  burn: () => {
    noise({ from: 3200, to: 700, dur: 0.22, gain: 0.09, q: 1.2 })
    tone({ type: 'sawtooth', from: 260, to: 90, dur: 0.16, gain: 0.05 })
  },
  /** mur de pierre qui s'abat : choc sourd, puis la poussière */
  slam: () => {
    tone({ type: 'sine', from: 120, to: 38, dur: 0.32, gain: 0.3 })
    tone({ type: 'square', from: 70, to: 40, dur: 0.12, gain: 0.08 })
    noise({ from: 260, to: 90, dur: 0.3, gain: 0.16, q: 0.6 })
    noise({ from: 1800, to: 500, at: 0.08, dur: 0.35, gain: 0.04, q: 0.9 })
  },
  /** rocher qui se décroche de la voûte : un grondement qui enfle */
  rumble: () => {
    noise({ from: 90, to: 240, dur: 0.6, gain: 0.14, q: 0.7 })
    tone({ type: 'sine', from: 62, to: 44, dur: 0.55, gain: 0.18 })
  },
  /** rocher qui roule : un coup sourd à chaque case */
  roll: () => {
    noise({ from: 150 + Math.random() * 60, to: 90, dur: 0.16, gain: 0.1, q: 0.9 })
    tone({ type: 'sine', from: 72, to: 50, dur: 0.12, gain: 0.11 })
  },
  /** rocher qui se fracasse contre la paroi */
  crash: () => {
    tone({ type: 'sine', from: 110, to: 36, dur: 0.4, gain: 0.3 })
    noise({ from: 900, to: 160, dur: 0.45, gain: 0.2, q: 0.6 })
    noise({ from: 2600, to: 700, at: 0.05, dur: 0.3, gain: 0.06, q: 1.2 })
  },
  /** mur de pierre qui se relève : la pierre frotte la pierre */
  grind: () => {
    noise({ from: 180, to: 320, dur: 0.5, gain: 0.1, q: 1.6 })
    tone({ type: 'sine', from: 55, to: 80, dur: 0.45, gain: 0.12 })
  },
  /** étincelles : gain, récompense */
  sparkle: () => {
    ;[783.99, 987.77, 1174.66, 1567.98].forEach((freq, index) => tone({ from: freq, at: index * 0.055, dur: 0.2, gain: 0.06 }))
  },
}

const lastPlayed = new Map()

export function playSfx(name) {
  const recipe = RECIPES[name]
  if (!recipe || !audioPrefs.sfx || !audio()) return
  const now = performance.now()
  if (now - (lastPlayed.get(name) ?? -1000) < 45) return
  lastPlayed.set(name, now)
  try {
    if (ctx.state === 'suspended') void ctx.resume()
    recipe()
  } catch {
    // jamais bloquant
  }
}

/* ───────── sons automatiques ───────── */
const WINDOWS = '.overlay-meta, .idm-overlay, .rpg-modal, .overlay-end'
/** Fenêtres qui ont déjà leur propre son d'ouverture (échantillon joué par App.vue). */
const OWN_OPEN_SOUND = '.inventory-modal, .npc-modal, .loot-modal, .levelup-modal'
const CLICKABLE = 'button, [role="button"], [role="option"], a[href], label.rpg-check'

function clickSound(target) {
  const el = target instanceof Element ? target.closest(CLICKABLE) : null
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return ''
  const scope = el.closest('[data-sfx]')
  if (scope) return scope.dataset.sfx === 'none' ? '' : scope.dataset.sfx
  if (el.matches('.rpg-modal__close')) return '' // le son de fermeture suffit
  if (el.closest('.rpg-pad')) return ''
  if (el.matches('.rpg-tab, .tree__tab, [role="tab"]')) return 'tab'
  if (el.matches('.rpg-slot, .rpg-node')) return 'tick'
  return 'click'
}

function isWindow(node) {
  return node.nodeType === 1 && node.matches(WINDOWS)
}

let installed = false

export function installUiSfx() {
  if (installed || typeof document === 'undefined') return () => {}
  installed = true
  let quietUntil = 0

  const onClick = (event) => {
    const name = clickSound(event.target)
    if (name) playSfx(name)
  }

  const onFocus = (event) => {
    const el = event.target
    if (!(el instanceof Element) || performance.now() < quietUntil) return
    if (el.matches(CLICKABLE) && el.matches(':focus-visible')) playSfx('move')
  }

  const observer = new MutationObserver((records) => {
    let opened = null
    let closed = false
    for (const record of records) {
      for (const node of record.addedNodes) if (isWindow(node)) opened = node
      for (const node of record.removedNodes) if (isWindow(node)) closed = true
    }
    if (!opened && !closed) return
    quietUntil = performance.now() + 220
    if (opened) {
      if (!opened.querySelector(OWN_OPEN_SOUND)) playSfx('open')
    } else {
      playSfx('close')
    }
  })

  document.addEventListener('click', onClick, true)
  document.addEventListener('focusin', onFocus)
  observer.observe(document.body, { childList: true, subtree: true })

  return () => {
    installed = false
    document.removeEventListener('click', onClick, true)
    document.removeEventListener('focusin', onFocus)
    observer.disconnect()
  }
}
