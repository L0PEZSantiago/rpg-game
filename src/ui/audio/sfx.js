import { MONSTER_SCORES } from '../fx/monsterScores.js'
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
import { iceSamples } from './ice.js'
import { reactive, watch } from 'vue'

const STORAGE_KEY = 'voile-brise.audio'

function loadPrefs() {
  // hors navigateur (tests du moteur) : pas de réglage enregistré à lire
  if (typeof window === 'undefined') return { sfx: true, music: true }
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

/** Note qui enfle puis retombe (bourdon, rugissement) : le sommet arrive à `peak` de sa durée. */
function swell({ type = 'sine', from, to = from, at = 0, dur = 1, gain = 0.1, peak = 0.6 }) {
  const start = ctx.currentTime + at
  const osc = ctx.createOscillator()
  const env = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(from, start)
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur)
  env.gain.setValueAtTime(0.0001, start)
  env.gain.exponentialRampToValueAtTime(gain, start + dur * peak)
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

const iceBuffers = new Map()
function playIce(gesture) {
  if (!iceBuffers.has(gesture)) {
    const samples = iceSamples(gesture)
    const buffer = ctx.createBuffer(1, samples.length, 44100)
    buffer.copyToChannel(samples, 0)
    iceBuffers.set(gesture, buffer)
  }
  const source = ctx.createBufferSource()
  source.buffer = iceBuffers.get(gesture)
  source.connect(out)
  source.start()
}

// Le coup sans compétence suit la matière et le geste de la créature.
export const MONSTER_STRIKES = Object.freeze({
  ash_hound: 'fx-claw', shrouded_orc: 'fx-slash', crypt_mage: 'fx-dark',
  bone_guard: 'fx-bones', obsidian_reaper: 'fx-slash', whisper_thief: 'fx-stab',
  ashen_spider: 'fangs', crypt_spider: 'fangs', obsidian_spider: 'fangs',
  cave_spider: 'fangs', broodmother_spider: 'fangs', abyss_crawler: 'fangs',
  boss_spider_matriarch: 'heavy-fangs', boss_spider_queen: 'heavy-fangs',
  boss_ash_colossus: 'stone-blow', boss_bone_emperor: 'fx-bones',
  boss_obsidian_archon: 'fx-fire', boss_mirror_eater: 'mirror-crack',
  boss_cerberus: 'heavy-fangs', tutorial_dummy: 'fx-bark', tutorial_boss: 'fx-clang',
  void_wraith: 'fx-fade', crystal_golem: 'stone-blow', shadow_stalker: 'fx-rip',
  rune_sentinel: 'stone-blow', boss_crystal_sovereign: 'mirror-crack',
  boss_void_harbinger: 'fx-dark', boss_colosseum_champion: 'fx-slash',
  boss_shadow_monarch: 'fx-dark', boss_nether_warlord: 'fx-slash',
  boss_onyx_herald: 'fx-clang', boss_forge_titan: 'forge-blow',
  boss_crypt_warden: 'fx-clang', crypt_revenant: 'fx-bones', webspun_revenant: 'fx-dark',
})

function bite(heavy) {
  noise({ from: 450, to: 1850, dur: 0.29, gain: 0.15 })
  for (const at of [0.31, 0.37]) {
    noise({ from: 2700, to: 320, dur: 0.11, gain: 0.22, at })
    tone({ type: 'triangle', from: heavy ? 142 : 320, to: heavy ? 53 : 110, dur: 0.13, gain: 0.15, at })
  }
  if (heavy) swell({ type: 'sawtooth', from: 107, to: 54, dur: 0.55, gain: 0.08, peak: 0.51 })
}

const RECIPES = {
  'fangs': () => bite(false),
  'heavy-fangs': () => bite(true),
  'stone-blow': () => {
    noise({ from: 170, to: 850, dur: 0.36, gain: 0.22 })
    tone({ type: 'sine', from: 138, to: 41, at: 0.38, dur: 0.26, gain: 0.29 })
    for (const at of [0.38, 0.414, 0.49]) noise({ from: 870, to: 175, at, dur: 0.15, gain: 0.24 })
  },
  'forge-blow': () => {
    noise({ from: 390, to: 1750, dur: 0.38, gain: 0.18 })
    noise({ from: 3600, to: 420, at: 0.39, dur: 0.19, gain: 0.22 })
    tone({ type: 'sine', from: 108, to: 45, at: 0.39, dur: 0.31, gain: 0.26 })
    for (const from of [420, 1153, 2410]) tone({ from, at: 0.4, dur: 0.4, gain: 0.056 })
  },
  'mirror-crack': () => {
    noise({ from: 800, to: 2300, dur: 0.34, gain: 0.13 })
    for (let i = 0; i < 12; i++) {
      noise({ from: 3600 - i * 120, to: 980, q: 7, at: 0.31 + i * 0.017, dur: 0.11, gain: 0.14 })
    }
  },
  'ice-slam': () => playIce('slam'),
  'ice-shell': () => playIce('shell'),
  'ice-hail': () => playIce('hail'),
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
  /** hache dans le bois : un « tchac » mat, puis le bois qui résonne */
  chop: () => {
    noise({ from: 1400, to: 380, dur: 0.07, gain: 0.16, q: 0.9 })
    tone({ type: 'triangle', from: 210, to: 120, dur: 0.11, gain: 0.16 })
    tone({ type: 'sine', from: 96, to: 70, at: 0.02, dur: 0.12, gain: 0.1 })
  },
  /** pioche sur la roche : un « tink » clair, des gravats qui retombent */
  pick: () => {
    tone({ type: 'square', from: 1850, to: 1500, dur: 0.05, gain: 0.07 })
    tone({ type: 'triangle', from: 2900, to: 2500, dur: 0.09, gain: 0.05 })
    noise({ from: 3400, to: 900, dur: 0.06, gain: 0.12, q: 1.3 })
    noise({ from: 700, to: 300, at: 0.07, dur: 0.12, gain: 0.04, q: 0.8 })
  },
  /** pelle dans la terre : un coup sourd, la terre qui retombe */
  dig: () => {
    tone({ type: 'sine', from: 150, to: 70, dur: 0.1, gain: 0.16 })
    noise({ from: 900, to: 220, dur: 0.14, gain: 0.12, q: 0.7 })
    noise({ from: 500, to: 180, at: 0.1, dur: 0.12, gain: 0.05, q: 0.8 })
  },
  /** une planche qu'on pose : deux coups de maillet sur du bois */
  plank: () => {
    tone({ type: 'triangle', from: 320, to: 180, dur: 0.07, gain: 0.16 })
    noise({ from: 1800, to: 500, dur: 0.05, gain: 0.1, q: 1 })
    tone({ type: 'triangle', from: 300, to: 170, at: 0.13, dur: 0.07, gain: 0.13 })
    noise({ from: 1600, to: 450, at: 0.13, dur: 0.05, gain: 0.08, q: 1 })
  },
  /** un pont de cordes cède : la corde claque, les lattes tombent à l'eau */
  snap: () => {
    tone({ type: 'sawtooth', from: 900, to: 140, dur: 0.09, gain: 0.12 })
    noise({ from: 4200, to: 700, dur: 0.07, gain: 0.14, q: 1.2 })
    noise({ from: 700, to: 200, at: 0.22, dur: 0.3, gain: 0.1, q: 0.6 })
  },
  /** herbe coupée : un froissement bref */
  cut: () => {
    noise({ from: 5200, to: 1900, dur: 0.09, gain: 0.07, q: 0.8 })
    noise({ from: 2400, to: 900, at: 0.04, dur: 0.08, gain: 0.04, q: 1 })
  },
  /** la ressource cède : tout le butin tombe */
  harvest: () => {
    noise({ from: 900, to: 240, dur: 0.18, gain: 0.12, q: 0.7 })
    ;[659.25, 880, 1174.66].forEach((freq, index) => tone({ from: freq, at: 0.06 + index * 0.05, dur: 0.16, gain: 0.06 }))
  },
  /** mèche allumée : elle crépite */
  fuse: () => {
    noise({ from: 5200, to: 3600, dur: 0.28, gain: 0.07, q: 2.2 })
    noise({ from: 2600, to: 4800, at: 0.12, dur: 0.22, gain: 0.05, q: 2.6 })
    tone({ type: 'sawtooth', from: 1200, to: 1900, dur: 0.12, gain: 0.02 })
  },
  /** la mèche raccourcit d'une seconde */
  fuse_tick: () => {
    noise({ from: 4600, to: 3000, dur: 0.07, gain: 0.05, q: 2.4 })
    tone({ type: 'square', from: 980, to: 760, dur: 0.05, gain: 0.04 })
  },
  /** explosion : le coup sourd, le souffle, les gravats */
  boom: () => {
    tone({ type: 'sine', from: 150, to: 28, dur: 0.6, gain: 0.5 })
    tone({ type: 'triangle', from: 90, to: 34, at: 0.02, dur: 0.5, gain: 0.25 })
    noise({ from: 2600, to: 120, dur: 0.55, gain: 0.32, q: 0.5 })
    noise({ from: 900, to: 220, at: 0.12, dur: 0.7, gain: 0.14, q: 0.6 })
    noise({ from: 3200, to: 1200, at: 0.3, dur: 0.4, gain: 0.04, q: 1.4 })
  },
  /** un mur fissuré s'effondre : la pierre roule */
  rubble: () => {
    noise({ from: 700, to: 150, at: 0.1, dur: 0.6, gain: 0.16, q: 0.6 })
    tone({ type: 'sine', from: 70, to: 40, at: 0.1, dur: 0.5, gain: 0.16 })
    ;[0.22, 0.34, 0.43, 0.55].forEach((at, index) => noise({ from: 1500 - index * 200, to: 500, at, dur: 0.06, gain: 0.07, q: 1.4 }))
  },
  /** l'explosion ricoche sur un mur qui tient : un coup de métal, clair, qui résonne */
  ricochet: () => {
    noise({ from: 5200, to: 2200, dur: 0.05, gain: 0.14, q: 1.6 })
    tone({ type: 'square', from: 1480, to: 1440, dur: 0.07, gain: 0.07 })
    tone({ type: 'triangle', from: 987, to: 968, dur: 0.55, gain: 0.13 })
    tone({ type: 'sine', from: 2637, to: 2590, dur: 0.42, gain: 0.07 })
    tone({ type: 'sine', from: 3951, to: 3890, at: 0.01, dur: 0.3, gain: 0.04 })
    tone({ type: 'sine', from: 180, to: 120, dur: 0.12, gain: 0.12 })
  },
  /** un bloc qu'on pousse ou qu'on tire : la pierre racle le dallage, un coup sourd quand il s'arrête */
  scrape: () => {
    noise({ from: 420 + Math.random() * 120, to: 260, dur: 0.24, gain: 0.11, q: 2.2 })
    noise({ from: 1500, to: 900, dur: 0.2, gain: 0.03, q: 1.4 })
    tone({ type: 'sine', from: 64, to: 48, at: 0.2, dur: 0.1, gain: 0.12 })
  },
  /** une plaque de pression qui s'enfonce : un déclic de pierre, puis le mécanisme qui s'arme dessous */
  click: () => {
    tone({ type: 'square', from: 520, to: 300, dur: 0.04, gain: 0.08 })
    noise({ from: 2400, to: 900, dur: 0.05, gain: 0.1, q: 1.2 })
    tone({ type: 'sine', from: 140, to: 90, at: 0.05, dur: 0.14, gain: 0.14 })
  },
  /** un dormeur se réveille en sursaut */
  startle: () => {
    tone({ type: 'square', from: 620, to: 930, dur: 0.08, gain: 0.06 })
    tone({ type: 'square', from: 930, to: 1240, at: 0.08, dur: 0.1, gain: 0.06 })
  },
  /** étincelles : gain, récompense */
  sparkle: () => {
    ;[783.99, 987.77, 1174.66, 1567.98].forEach((freq, index) => tone({ from: freq, at: index * 0.055, dur: 0.2, gain: 0.06 }))
  },

  /* ── compétences en combat : un bruitage par animation (voir ui/fx/skillFx.js) ── */
  /** éclair runique : un claquement électrique, puis les runes qui tintent */
  'fx-zap': () => {
    noise({ from: 5200, to: 1800, dur: 0.12, gain: 0.09, q: 2.5 })
    tone({ type: 'sawtooth', from: 1400, to: 320, dur: 0.16, gain: 0.07 })
    tone({ type: 'square', from: 2200, to: 900, at: 0.05, dur: 0.09, gain: 0.03 })
    tone({ from: 660, to: 990, at: 0.26, dur: 0.22, gain: 0.05 })
  },
  /** téléportation : une montée qui file, puis un « pop » */
  'fx-warp': () => {
    tone({ type: 'sine', from: 220, to: 1760, dur: 0.45, gain: 0.09 })
    noise({ from: 600, to: 5200, dur: 0.45, gain: 0.05, q: 1.5 })
    tone({ from: 1320, to: 660, at: 0.5, dur: 0.2, gain: 0.07 })
  },
  /** boule de feu : le souffle, l'explosion, le crépitement */
  'hell-furnace': () => {
    swell({ from: 44, to: 136, dur: 0.62, gain: 0.16, peak: 0.6 })
    noise({ from: 210, to: 1650, dur: 0.45, gain: 0.28 })
    noise({ from: 2400, to: 105, at: 0.37, dur: 0.52, gain: 0.36 })
  },
  'hell-embers': () => {
    for (let i = 0; i < 7; i++) {
      noise({ from: 2200 + i * 300, to: 180, at: i * 0.09, dur: 0.18, gain: 0.13 })
      tone({ type: 'sine', from: 125, to: 43, at: i * 0.09 + 0.12, dur: 0.14, gain: 0.12 })
    }
  },
  'hell-jaws': () => {
    swell({ type: 'sawtooth', from: 62, to: 36, dur: 0.52, gain: 0.08, peak: 0.6 })
    noise({ from: 1450, to: 280, at: 0.31, dur: 0.19, q: 0.6, gain: 0.38 })
    tone({ type: 'sine', from: 180, to: 47, at: 0.32, dur: 0.29, gain: 0.27 })
  },
  'fx-fire': () => {
    noise({ from: 500, to: 1800, dur: 0.32, gain: 0.08, q: 0.8 })
    noise({ from: 2400, to: 300, at: 0.34, dur: 0.4, gain: 0.14, q: 0.6 })
    tone({ type: 'sine', from: 140, to: 50, at: 0.34, dur: 0.3, gain: 0.2 })
    noise({ from: 3400, to: 1200, at: 0.55, dur: 0.3, gain: 0.04, q: 2 })
  },
  /** sommeil : une berceuse qui descend */
  'fx-sleep': () => {
    ;[880, 698.46, 587.33, 440].forEach((freq, index) => tone({ type: 'sine', from: freq, at: index * 0.16, dur: 0.4, gain: 0.07 }))
    noise({ from: 900, to: 400, dur: 0.7, gain: 0.02, q: 0.6 })
  },
  /** épines : trois sifflements secs, trois chocs */
  'fx-thorn': () => {
    for (let i = 0; i < 3; i += 1) {
      noise({ from: 2600, to: 4200, at: i * 0.07, dur: 0.05, gain: 0.06, q: 3 })
      tone({ from: 300, to: 160, at: 0.24 + i * 0.07, dur: 0.06, gain: 0.08 })
    }
  },
  /** soin de la nature : un arpège qui monte, un bruissement de feuilles */
  'fx-grow': () => {
    ;[392, 493.88, 587.33, 783.99].forEach((freq, index) => tone({ from: freq, at: index * 0.09, dur: 0.3, gain: 0.07 }))
    noise({ from: 1800, to: 3600, dur: 0.5, gain: 0.03, q: 1.2 })
  },
  /** écorce : le bois qui craque, puis deux coups sourds */
  'fx-bark': () => {
    tone({ type: 'sawtooth', from: 90, to: 140, dur: 0.3, gain: 0.07 })
    noise({ from: 700, to: 300, dur: 0.3, gain: 0.07, q: 3 })
    for (const at of [0.34, 0.46]) {
      tone({ type: 'sine', from: 180, to: 90, at, dur: 0.09, gain: 0.2 })
      noise({ from: 1200, at, dur: 0.04, gain: 0.06 })
    }
  },
  /** pourriture : des bulles qui crèvent, un sifflement */
  'fx-rot': () => {
    for (let i = 0; i < 6; i += 1) tone({ type: 'sine', from: 180 + i * 35, to: 420 + i * 40, at: i * 0.11 + Math.random() * 0.03, dur: 0.07, gain: 0.08 })
    noise({ from: 1500, to: 600, dur: 0.7, gain: 0.04, q: 0.8 })
  },
  /** estoc : un sifflement bref, une pointe d'acier */
  'fx-stab': () => {
    noise({ from: 1200, to: 5200, dur: 0.1, gain: 0.08, q: 2.5 })
    tone({ type: 'square', from: 2400, to: 1600, at: 0.14, dur: 0.05, gain: 0.05 })
    noise({ from: 4200, at: 0.14, dur: 0.05, gain: 0.08, q: 3 })
  },
  /** pas de l'ombre : un souffle qui s'éteint */
  'fx-fade': () => {
    noise({ from: 2800, to: 300, dur: 0.5, gain: 0.08, q: 1.2 })
    tone({ type: 'sine', from: 320, to: 110, dur: 0.45, gain: 0.07 })
  },
  /** entailles : deux coups de lame, puis le sang */
  'fx-rip': () => {
    noise({ from: 1500, to: 5000, dur: 0.09, gain: 0.09, q: 2 })
    noise({ from: 1500, to: 5000, at: 0.14, dur: 0.09, gain: 0.09, q: 2 })
    noise({ from: 700, to: 200, at: 0.26, dur: 0.18, gain: 0.1, q: 0.7 })
  },
  /** éventail de lames : cinq sifflements, cinq tintements */
  'fx-knives': () => {
    for (let i = 0; i < 5; i += 1) {
      noise({ from: 3000, to: 6000, at: i * 0.06, dur: 0.05, gain: 0.05, q: 4 })
      tone({ type: 'square', from: 2000 + i * 120, at: 0.32 + i * 0.06, dur: 0.04, gain: 0.035 })
    }
  },
  /** entaille lourde : la lame fend l'air, frappe, l'acier résonne */
  'fx-slash': () => {
    noise({ from: 500, to: 3200, dur: 0.16, gain: 0.12, q: 1.2 })
    tone({ type: 'sine', from: 130, to: 60, at: 0.14, dur: 0.2, gain: 0.2 })
    tone({ from: 1480, at: 0.15, dur: 0.3, gain: 0.05 })
    noise({ from: 3800, at: 0.14, dur: 0.06, gain: 0.08 })
  },
  /** bouclier planté au sol : le choc sourd, le métal qui sonne */
  'fx-clang': () => {
    noise({ from: 400, to: 1200, dur: 0.22, gain: 0.05 })
    tone({ type: 'sine', from: 110, to: 50, at: 0.26, dur: 0.22, gain: 0.25 })
    tone({ type: 'square', from: 620, at: 0.26, dur: 0.35, gain: 0.04 })
    tone({ from: 930, at: 0.26, dur: 0.45, gain: 0.06 })
    noise({ from: 3000, at: 0.26, dur: 0.05, gain: 0.08 })
  },
  /** charge : les pas qui martèlent, le choc, les étoiles */
  'fx-charge': () => {
    for (let i = 0; i < 4; i += 1) tone({ type: 'sine', from: 90, to: 60, at: i * 0.07, dur: 0.06, gain: 0.14 })
    noise({ from: 300, to: 1500, dur: 0.3, gain: 0.07, q: 0.8 })
    tone({ type: 'sine', from: 150, to: 40, at: 0.33, dur: 0.3, gain: 0.3 })
    noise({ from: 1800, to: 300, at: 0.33, dur: 0.25, gain: 0.14, q: 0.7 })
    tone({ from: 1568, at: 0.5, dur: 0.12, gain: 0.04 })
    tone({ from: 2093, at: 0.58, dur: 0.14, gain: 0.04 })
  },
  /** provocation : deux coups sur le bouclier, puis le cri qui gronde */
  'fx-taunt': () => {
    for (const at of [0, 0.16]) {
      tone({ type: 'sine', from: 140, to: 70, at, dur: 0.1, gain: 0.22 })
      tone({ type: 'square', from: 560, at, dur: 0.12, gain: 0.04 })
      noise({ from: 2600, at, dur: 0.04, gain: 0.07 })
    }
    tone({ type: 'sawtooth', from: 150, to: 110, at: 0.3, dur: 0.45, gain: 0.1 })
    tone({ type: 'sawtooth', from: 226, to: 160, at: 0.3, dur: 0.45, gain: 0.06 })
    noise({ from: 700, to: 1400, at: 0.3, dur: 0.45, gain: 0.06, q: 0.9 })
  },
  /** tir perçant : la corde, le sifflement, la flèche qui se plante */
  'fx-arrow': () => {
    tone({ from: 220, to: 330, dur: 0.07, gain: 0.1 })
    noise({ from: 2500, to: 6000, at: 0.03, dur: 0.12, gain: 0.07, q: 3 })
    tone({ type: 'sine', from: 240, to: 110, at: 0.2, dur: 0.08, gain: 0.18 })
    noise({ from: 1500, at: 0.2, dur: 0.04, gain: 0.07 })
  },
  /** flèche vénéneuse : la corde, puis une éclaboussure qui siffle */
  'fx-venom': () => {
    tone({ from: 200, to: 300, dur: 0.07, gain: 0.1 })
    noise({ from: 2000, to: 4500, at: 0.03, dur: 0.16, gain: 0.06, q: 2.5 })
    noise({ from: 900, to: 250, at: 0.3, dur: 0.16, gain: 0.1, q: 0.8 })
    noise({ from: 4200, to: 2600, at: 0.4, dur: 0.3, gain: 0.03, q: 2 })
  },
  /** barrage de flèches : le sifflement de la volée, puis les flèches qui se plantent une à une */
  'fx-volley': () => {
    noise({ from: 5200, to: 2400, dur: 0.4, gain: 0.05, q: 3 })
    for (let i = 0; i < 8; i += 1) {
      const at = 0.28 + i * 0.07 + Math.random() * 0.03
      tone({ type: 'sine', from: 260 - i * 8, to: 120, at, dur: 0.06, gain: 0.12 })
      noise({ from: 1700, at, dur: 0.03, gain: 0.05 })
    }
  },
  /** mise en joue : le viseur qui se règle, puis une note claire */
  'fx-aim': () => {
    for (let i = 0; i < 4; i += 1) tone({ type: 'square', from: 900 + i * 220, at: i * 0.11, dur: 0.03, gain: 0.04 })
    tone({ from: 1975.5, at: 0.5, dur: 0.3, gain: 0.07 })
    tone({ from: 2637, at: 0.52, dur: 0.3, gain: 0.04 })
  },
  /** piques osseuses : le sol qui gronde, les os qui claquent */
  'fx-bones': () => {
    noise({ from: 200, to: 500, dur: 0.35, gain: 0.1, q: 0.7 })
    for (let i = 0; i < 6; i += 1) {
      const at = 0.05 + i * 0.07
      noise({ from: 2600 + Math.random() * 1200, at, dur: 0.03, gain: 0.09, q: 4 })
      tone({ type: 'square', from: 520 + Math.random() * 200, to: 300, at, dur: 0.03, gain: 0.04 })
    }
  },
  /** drain vital : une aspiration qui enfle, puis la vie qui revient */
  'fx-drain': () => {
    noise({ from: 300, to: 2400, dur: 0.6, gain: 0.07, q: 1.5 })
    tone({ type: 'sine', from: 90, to: 180, dur: 0.6, gain: 0.12 })
    tone({ type: 'sawtooth', from: 220, to: 440, at: 0.5, dur: 0.3, gain: 0.04 })
    tone({ from: 587.33, at: 0.72, dur: 0.22, gain: 0.05 })
  },
  /** serment des morts : un chœur grave, un murmure */
  'fx-oath': () => {
    for (const freq of [98, 146.83, 196]) tone({ type: 'sawtooth', from: freq, to: freq * 1.02, dur: 0.75, gain: 0.04 })
    noise({ from: 2400, to: 1200, dur: 0.7, gain: 0.03, q: 2 })
    tone({ type: 'sine', from: 65, dur: 0.7, gain: 0.14 })
  },
  /** peste : un bourdonnement de mouches sur une note grave */
  'fx-plague': () => {
    tone({ type: 'sawtooth', from: 210, to: 190, dur: 0.8, gain: 0.03 })
    tone({ type: 'square', from: 420, to: 380, dur: 0.8, gain: 0.015 })
    noise({ from: 3800, to: 2200, dur: 0.8, gain: 0.03, q: 5 })
    tone({ type: 'sine', from: 70, to: 55, dur: 0.8, gain: 0.12 })
  },
  /** vive harmonie : un accord majeur égrené au luth */
  'fx-chord': () => {
    ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => tone({ from: freq, at: index * 0.08, dur: 0.35, gain: 0.08 }))
    tone({ type: 'sine', from: 261.63, dur: 0.5, gain: 0.07 })
  },
  /** discordance : des notes qui se heurtent, puis le vacarme qui retombe */
  'fx-discord': () => {
    tone({ type: 'sawtooth', from: 440, dur: 0.5, gain: 0.05 })
    tone({ type: 'sawtooth', from: 466.16, dur: 0.5, gain: 0.05 })
    tone({ type: 'square', from: 622.25, dur: 0.5, gain: 0.03 })
    tone({ type: 'sawtooth', from: 880, to: 830, at: 0.1, dur: 0.4, gain: 0.03 })
    noise({ from: 2600, to: 900, at: 0.45, dur: 0.25, gain: 0.06 })
  },
  /** note acérée : une corde aiguë, puis le tranchant */
  'fx-note': () => {
    tone({ from: 1318.5, dur: 0.25, gain: 0.1 })
    tone({ from: 2637, dur: 0.12, gain: 0.04 })
    noise({ from: 2000, to: 5200, at: 0.24, dur: 0.1, gain: 0.08, q: 2 })
  },
  /** marche héroïque : trois coups de tambour, deux notes de fanfare */
  'fx-drums': () => {
    for (let beat = 0; beat < 3; beat += 1) {
      tone({ type: 'sine', from: 150, to: 60, at: beat * 0.25, dur: 0.16, gain: 0.28 })
      noise({ from: 900, to: 300, at: beat * 0.25, dur: 0.08, gain: 0.08 })
    }
    tone({ from: 392, at: 0.6, dur: 0.14, gain: 0.07 })
    tone({ from: 523.25, at: 0.72, dur: 0.3, gain: 0.08 })
  },
  /** main secourable : un carillon chaud qui monte */
  'fx-mend': () => {
    ;[523.25, 659.25, 783.99].forEach((freq, index) => tone({ type: 'sine', from: freq, at: index * 0.1, dur: 0.5, gain: 0.08 }))
    tone({ from: 1046.5, at: 0.34, dur: 0.5, gain: 0.07 })
    noise({ from: 4200, to: 6500, at: 0.1, dur: 0.5, gain: 0.02, q: 3 })
  },
  /** châtiment : la foudre de lumière, une cloche claire */
  'fx-smite': () => {
    noise({ from: 6000, to: 800, dur: 0.18, gain: 0.14, q: 0.8 })
    tone({ type: 'sine', from: 160, to: 45, at: 0.02, dur: 0.35, gain: 0.26 })
    tone({ from: 1568, at: 0.05, dur: 0.5, gain: 0.07 })
    tone({ from: 2349.3, at: 0.05, dur: 0.4, gain: 0.04 })
  },
  /** égide : une nappe qui scintille, un tintement */
  'fx-aegis': () => {
    for (const freq of [392, 587.33, 783.99]) tone({ type: 'sine', from: freq, to: freq * 1.01, dur: 0.7, gain: 0.05 })
    noise({ from: 3000, to: 6000, dur: 0.6, gain: 0.02, q: 3 })
    tone({ from: 1174.66, at: 0.5, dur: 0.4, gain: 0.07 })
  },
  /** purification : un souffle sombre qui s'efface, puis un carillon clair */
  'fx-purify': () => {
    tone({ type: 'sawtooth', from: 220, to: 110, dur: 0.3, gain: 0.04 })
    noise({ from: 900, to: 5200, at: 0.1, dur: 0.45, gain: 0.04, q: 2 })
    ;[659.25, 880, 1318.5].forEach((freq, index) => tone({ type: 'sine', from: freq, at: 0.32 + index * 0.08, dur: 0.45, gain: 0.07 }))
  },
  /** cercle de soins : un grand arpège qui s'ouvre */
  'fx-circle': () => {
    ;[392, 493.88, 587.33, 783.99, 987.77].forEach((freq, index) => tone({ type: index % 2 ? 'sine' : 'triangle', from: freq, at: index * 0.09, dur: 0.45, gain: 0.07 }))
    noise({ from: 3600, to: 6500, dur: 0.8, gain: 0.02, q: 3 })
    tone({ type: 'sine', from: 196, dur: 0.8, gain: 0.07 })
  },
  /** coup de griffes d'un monstre : trois déchirures */
  'fx-claw': () => {
    for (let i = 0; i < 3; i += 1) noise({ from: 1800, to: 4200, at: i * 0.045, dur: 0.07, gain: 0.08, q: 2 })
    tone({ type: 'sine', from: 170, to: 80, at: 0.12, dur: 0.12, gain: 0.16 })
  },
  /** sort d'ombre : un souffle grave, un éclat étouffé */
  'fx-dark': () => {
    tone({ type: 'sawtooth', from: 160, to: 80, dur: 0.3, gain: 0.07 })
    noise({ from: 700, to: 1600, dur: 0.3, gain: 0.06, q: 1 })
    tone({ type: 'sine', from: 120, to: 40, at: 0.3, dur: 0.28, gain: 0.22 })
    noise({ from: 1400, to: 300, at: 0.3, dur: 0.22, gain: 0.09, q: 0.8 })
  },
  /** rugissement d'un monstre qui se renforce */
  'fx-roar': () => {
    tone({ type: 'sawtooth', from: 110, to: 70, dur: 0.6, gain: 0.1 })
    tone({ type: 'sawtooth', from: 165, to: 95, dur: 0.6, gain: 0.05 })
    noise({ from: 500, to: 1400, dur: 0.6, gain: 0.08, q: 0.7 })
  },
  /* ── cinématique d'un boss (ui/fx/bossCinematic.js) ── */
  /** l'air qui s'alourdit : un bourdon grave qui enfle */
  'cine-drone': () => {
    swell({ from: 55, to: 62, dur: 2.8, gain: 0.2, peak: 0.75 })
    swell({ type: 'sawtooth', from: 55.6, to: 82, dur: 2.8, gain: 0.03, peak: 0.8 })
    noise({ from: 90, to: 260, dur: 2.6, gain: 0.05, q: 0.6 })
  },
  /** un battement de cœur, lourd */
  'cine-heart': () => {
    tone({ type: 'sine', from: 72, to: 38, dur: 0.22, gain: 0.36 })
    tone({ type: 'sine', from: 62, to: 34, at: 0.2, dur: 0.3, gain: 0.26 })
  },
  /** des maillons qui cèdent */
  'cine-chains': () => {
    ;[0, 0.13, 0.31].forEach((at, index) => {
      noise({ from: 3400 - index * 300, to: 1700, at, dur: 0.09, gain: 0.08, q: 4 })
      tone({ type: 'square', from: 560 - index * 60, to: 190, at, dur: 0.1, gain: 0.04 })
    })
  },
  /** l'œil qui s'ouvre : un éclat aigu sur un coup sourd */
  'cine-glint': () => {
    tone({ from: 1760, to: 2640, dur: 0.5, gain: 0.05 })
    tone({ type: 'sine', from: 3520, at: 0.02, dur: 0.35, gain: 0.02 })
    tone({ type: 'sine', from: 92, to: 44, dur: 0.5, gain: 0.26 })
  },
  'cine-inhale': () => {
    swell({ from: 44, to: 108, dur: 1.65, gain: 0.2, peak: 0.88 })
    noise({ from: 180, to: 1450, dur: 1.72, gain: 0.08, q: 1.5 })
  },
  'cine-shatter': () => {
    tone({ type: 'sine', from: 142, to: 32, dur: 0.65, gain: 0.37 })
    noise({ from: 2700, to: 185, dur: 0.38, gain: 0.29, q: 0.8 })
    for (const [j, hz] of [387, 672, 995, 1285, 561, 827].entries()) {
      tone({ type: 'sine', at: j * 0.066, from: hz, to: hz * 0.97, dur: 0.49, gain: 0.08 })
    }
  },
  'cine-pack': () => {
    for (const [at, hz] of [[0, 173], [0.27, 207]]) {
      swell({ from: hz, to: hz * 1.5, dur: 1.25, at, gain: 0.09, peak: 0.75 })
      swell({ from: hz * 1.5, to: hz * 0.87, dur: 1.5, at: at + 1, gain: 0.08, peak: 0.15 })
    }
  },
  'cine-choir': () => {
    for (const hz of [73.42, 110, 146.83, 174.61, 220, 293.66]) {
      swell({ type: 'triangle', from: hz * 0.987, to: hz, dur: 3.2, gain: 0.043, peak: 0.33 })
      swell({ from: hz, to: hz * 1.009, dur: 3, gain: 0.031, peak: 0.4 })
    }
  },
  /** le rugissement des trois gueules, l’une après l’autre */
  'cine-roar': () => {
    ;[[128, 60, 0], [152, 70, 0.12], [176, 82, 0.24]].forEach(([from, to, at]) => {
      swell({ type: 'sawtooth', from, to, at, dur: 1.5, gain: 0.09, peak: 0.25 })
      swell({ type: 'square', from: from / 2, to: to / 2, at, dur: 1.5, gain: 0.035, peak: 0.25 })
    })
    noise({ from: 380, to: 1900, dur: 0.5, gain: 0.1, q: 0.6 })
    noise({ from: 1900, to: 500, at: 0.5, dur: 1.1, gain: 0.08, q: 0.6 })
  },
  /** le volcan qui éclate */
  'cine-erupt': () => {
    tone({ type: 'sine', from: 96, to: 27, dur: 1.3, gain: 0.42 })
    noise({ from: 220, to: 60, dur: 1.5, gain: 0.22, q: 0.5 })
    noise({ from: 2600, to: 500, at: 0.1, dur: 1.0, gain: 0.05, q: 1 })
  },
  /** le carton du titre : un glas */
  'cine-toll': () => {
    ;[[49, 3.2, 0.12], [98, 3.0, 0.2], [116.5, 2.4, 0.07], [147, 2.2, 0.06], [196, 1.8, 0.05], [246, 1.4, 0.03]].forEach(([freq, dur, gain]) => tone({ type: 'sine', from: freq, dur, gain }))
    noise({ from: 900, to: 300, dur: 0.08, gain: 0.05, q: 1 })
  },
  /** le coup de grâce : un choc sec, un cri qui se brise */
  'cine-blow': () => {
    tone({ type: 'sine', from: 140, to: 34, dur: 0.5, gain: 0.42 })
    noise({ from: 2400, to: 300, dur: 0.25, gain: 0.16, q: 0.7 })
    swell({ type: 'sawtooth', from: 190, to: 70, at: 0.12, dur: 1.1, gain: 0.07, peak: 0.15 })
  },
  /** un regard qui s'éteint : une plainte qui descend */
  'cine-whimper': () => {
    swell({ type: 'triangle', from: 330, to: 150, dur: 0.75, gain: 0.07, peak: 0.2 })
    swell({ type: 'sine', from: 165, to: 80, dur: 0.75, gain: 0.08, peak: 0.2 })
  },
  /** le brasier qui retombe : un souffle qui s'éloigne */
  'cine-calm': () => {
    noise({ from: 900, to: 140, dur: 2.2, gain: 0.07, q: 0.6 })
    swell({ type: 'sine', from: 70, to: 46, dur: 2.2, gain: 0.12, peak: 0.1 })
  },
  /** le silence après lui : un accord clair, tenu */
  'cine-rest': () => {
    ;[[196, 0], [246.9, 0.12], [293.7, 0.24], [392, 0.4]].forEach(([freq, at]) => swell({ type: 'sine', from: freq, at, dur: 2.6, gain: 0.05, peak: 0.12 }))
  },
  /** crachat de venin : le jet, l'éclaboussure */
  'fx-spit': () => {
    noise({ from: 2200, to: 900, dur: 0.1, gain: 0.08, q: 1.5 })
    tone({ type: 'sine', from: 600, to: 250, dur: 0.1, gain: 0.06 })
    noise({ from: 900, to: 250, at: 0.3, dur: 0.16, gain: 0.1, q: 0.8 })
  },
  /** bouclier magique : un bourdon qui monte, un tintement de verre */
  'fx-shield': () => {
    tone({ type: 'sine', from: 220, to: 440, dur: 0.4, gain: 0.08 })
    tone({ from: 330, to: 660, dur: 0.4, gain: 0.04 })
    tone({ from: 1318.5, at: 0.42, dur: 0.4, gain: 0.07 })
    tone({ from: 1975.5, at: 0.44, dur: 0.3, gain: 0.03 })
  },
  /** malédiction : trois notes mineures qui tombent, un sifflement */
  'fx-hex': () => {
    ;[622.25, 587.33, 466.16].forEach((freq, index) => tone({ from: freq, to: freq * 0.97, at: index * 0.14, dur: 0.3, gain: 0.06 }))
    noise({ from: 3000, to: 1200, at: 0.35, dur: 0.4, gain: 0.04, q: 2 })
    tone({ type: 'sine', from: 80, dur: 0.6, gain: 0.1 })
  },
  /** terreur : un grondement qui enfle, un cri lointain */
  'fx-dread': () => {
    tone({ type: 'sine', from: 60, to: 90, dur: 0.7, gain: 0.18 })
    tone({ type: 'sawtooth', from: 880, to: 620, at: 0.15, dur: 0.5, gain: 0.03 })
    tone({ type: 'sawtooth', from: 932, to: 640, at: 0.15, dur: 0.5, gain: 0.03 })
    noise({ from: 1200, to: 500, dur: 0.7, gain: 0.05, q: 1 })
  },
}

// Une amorce de matière et un impact calé sur la gestuelle de chaque sort.
const resonance = { coal:116,rust:153,ash:185,moss:285,lime:730,acid:810,purple:247,violet:194,night:93,teal:440,wine:182,blood:128,sand:310,silver:1720,ivory:540,ice:1260,gold:655 }
for (const [id, {move,hue,icon,sound,count,signature}] of Object.entries(MONSTER_SCORES)) {
 const base = RECIPES[sound]
 if(!base) throw Error('Timbre manquant pour '+id)
 RECIPES['monster-'+id]=()=>{
   base()
   const hz=resonance[hue]
   const gain=signature?0.15:0.095
   const impact=move==='rain'?.39:move==='dash'?.34:.32
   if(signature) swell({from:45,to:92,dur:.68,gain:.14,peak:.5})
   if(['slam','quake','rift','prison','dash'].includes(move)){
    tone({type:'sine',from:115+hz*.06,to:43,at:impact,dur:.28,gain:gain*1.6})
    noise({from:620+hz,to:135,at:impact,dur:.34,gain:gain*2})
   }
   if(icon==='bell'||icon==='anvil'||icon==='key'){
    for(const ratio of [1,2.38,4.11])tone({type:'sine',from:(icon==='bell'?154:281)*ratio,at:impact,dur:.46,gain:gain/ratio})
   }
   if(['drain','heal','hex','eclipse','veil'].includes(move)){
    const up=move==='heal'||move==='drain'
    swell({type:'triangle',from:up?hz*.4:hz,to:up?hz:hz*.27,at:.1,dur:.64,gain,peak:.65})
   }
   if(icon==='net'||icon==='spider'||icon==='egg'){
    for(let i=0;i<6;i++)noise({from:3100,to:800+i*120,at:.16+i*.06,dur:.07,q:4,gain})
   }
   for(let j=0;j<count;j++){
    const at=impact+j*.32/count
    const f=hz*(1+j*.14)
    if(move==='bite'||move==='cut')noise({from:1800+f,to:305,at,dur:.085,q:1.6,gain:gain*1.5})
    else if(move==='bolt')noise({from:3900,to:f*.4,at,dur:.09,q:2,gain:gain*1.6})
    else noise({from:f*2.7,to:f*.62,at,dur:Math.min(.25,.68/count),q:1.9,gain:gain*1.5})
   }
 }
}

/** Les noms de tous les bruitages (pour vérifier qu'une animation en demande un qui existe). */
export const SFX_NAMES = Object.freeze(Object.keys(RECIPES))

const lastPlayed = new Map()

/** Écoute isolée du bestiaire. Couper un essai ne modifie ni le réglage
 * du joueur ni les autres sons déjà en cours. */
export function previewSfx(name) {
  const recipe = RECIPES[name]
  if (!recipe || !audio()) return null
  if (ctx.state === 'suspended') void ctx.resume()
  const main = out
  const channel = ctx.createGain()
  channel.connect(main)
  // Les recettes programment toutes leurs sources pendant cet appel.
  try {
    out = channel
    recipe()
  } finally {
    out = main
  }
  return () => {
    channel.gain.setTargetAtTime(0, ctx.currentTime, 0.003)
    window.setTimeout(() => channel.disconnect(), 24)
  }
}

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
