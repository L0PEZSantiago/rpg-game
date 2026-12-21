import { cameraSize, cameraOffset, worldCell } from './camera'
import { TRAP_TIMING } from '../../game/data/traps'
import { biomeFor } from './biomes'
import { hash2, seedFromString } from './noise'
import { ART, renderTerrain, renderVeil } from './terrain'

/**
 * Moteur de rendu Canvas 2D de la grotte.
 *
 * Chaque image est composée dans cet ordre :
 *   1. décor statique (terrain.js, mis en cache tant que la carte ne change pas)
 *   2. reflets de l'eau, entités, ennemis, héros
 *   3. carte de lumière (pénombre + halo de torche + lueurs + brouillard), en « multiply »
 *   4. rappel des entités (lisibilité dans la pénombre), marqueurs, particules, vignette
 *
 * La scène est décrite par un simple objet (voir CaveCanvas.vue) : le moteur ne
 * connaît ni Vue ni les règles du jeu.
 *
 * En exploration, le monde entier défile sous le héros. En spectateur,
 * on garde la vue par partie : la scène n'en décrit qu'une (`scene.part`). Quand ce numéro
 * change sans que la carte change, l'ancienne partie sort par un bord pendant que la nouvelle
 * entre par l'autre, comme une diapositive ; le héros franchit le bord pendant ce temps.
 */

/** Résolution de la carte de lumière, en pixels par case (agrandie avec lissage). */
const LIGHT_RES = 8
/** Le pas de base du héros (WALK_RULES.stepMs), quand la scène ne donne pas le sien. */
const WALK_MS = 253
/** Une image de la marche dure cette part d'un pas : les jambes suivent le sol, à toutes les vitesses. */
const WALK_FRAME_SHARE = 90 / 190
/** Durée du glissement d'une partie de carte à l'autre. */
const SLIDE_MS = 440
/** Nombre de décors gardés en mémoire (les deux parties d'une carte, et un peu de marge). */
const TERRAIN_CACHE = 4
/** Teinte du héros dessiné hors de la carte de lumière (pendant un glissement) : celle de sa torche. */
const TORCHLIT = 'sepia(0.3) saturate(1.3) brightness(0.97)'

const PORTAL_LIGHTS = {
  exit: [90, 170, 255],
  secret: [190, 120, 255],
  hell: [255, 84, 44],
  back: [255, 110, 150],
  camp: [120, 230, 140],
}

const supportsFilter = (() => {
  try {
    return 'filter' in document.createElement('canvas').getContext('2d')
  } catch {
    return false
  }
})()

const SPRITE_FILTERS = {
  hell: 'hue-rotate(150deg) saturate(2.1) brightness(1.05)',
  secret: 'hue-rotate(220deg) saturate(1.35) brightness(1.08)',
  exit: 'saturate(1.1) brightness(1.06)',
  camp: 'hue-rotate(80deg) saturate(1.3) brightness(1.08)',
  return: 'hue-rotate(300deg) saturate(1.7) brightness(1.1)',
}

/* Marqueurs au-dessus des PNJ (o = contour, h = reflet, m = teinte). */
const MARK_TODO = ['.ooo.', 'ohhmo', 'ohmmo', 'ohmmo', 'ohmmo', '.omo.', '.ooo.', 'ohmmo', '.ooo.']
const MARK_DONE = ['.......oo', '......ohmo', '.....ohmo.', 'oo..ohmo..', 'ohmoohmo..', '.ohmhmo...', '..ohmo....', '...oo.....'].map((row) => row.padEnd(10, '.'))

/** Ce qu'un monstre porte au-dessus de la tête : une couronne (élite), un « Z » (il dort), une clé (le geôlier). */
const ENEMY_MARKS = {
  elite: { rows: ['y..y..y', 'yy.y.yy', 'yyyyyyy', 'rrrrrrr'], colors: { y: '#ffd75a', r: '#d9302a' } },
  asleep: { rows: ['zzzzz', '...z.', '..z..', '.z...', 'zzzzz'], colors: { z: '#e6ecff' } },
  jailer: { rows: ['.kk....', 'k..kkkk', 'k..k.k.', '.kk....'], colors: { k: '#ffd75a' } },
  // un monstre furtif surpris de près : un œil
  stealth: { rows: ['.eeeee.', 'e..p..e', '.eeeee.'], colors: { e: '#c9b6ff', p: '#ffffff' } },
  // un dormeur réveillé en sursaut (coup de pioche, explosion) : un point d'exclamation
  alert: { rows: ['.yy.', '.yy.', '.yy.', '.yy.', '....', '.yy.'], colors: { y: '#ffd24a' } },
  // il porte la clé de la porte runique : une rune qui luit
  rune: { rows: ['...c...', '..cwc..', '.c.c.c.', 'cwcwcwc', '.c.c.c.', '..cwc..', '...c...'], colors: { c: '#6fe3ff', w: '#e9fbff' } },
}

/** Les obstacles : durée de leurs animations, en millisecondes (pont-levis qui s'abaisse, herse qui se lève…). */
const GEAR_MS = { drawbridge: 900, slab: 760, rune: 1200, light: 1100, snap: 900, push: 280, rise: 700, burn: 900, build: 600, lift: 1000, sink: 950, chest: 900, reset: 640, flash: 700 }
/** Ceux qui se dessinent au sol, sous les personnages (les autres se tiennent debout). */
const FLOOR_GEARS = new Set(['bridge', 'drawbridge', 'rope', 'ford', 'plate', 'sill'])
/** Les énigmes de blocs : le dallage où ils glissent, la rune qui les ramène, les blocs eux-mêmes (au repos, assis sur une plaque). */
const PUZZLE_ART = {
  paving: '/assets/sprites/obstacles/paving.svg',
  rune: '/assets/sprites/obstacles/rune.svg',
  stone: '/assets/sprites/obstacles/block_stone.svg',
  crate: '/assets/sprites/obstacles/block_crate.svg',
}

/** Outils et bombes : durée d'un coup d'outil, du sursaut d'une ressource frappée, d'une boule de feu, du « ! » d'un réveil. */
const SWING_MS = 260
const WORK_JOLT_MS = 170
const BLAST_MS = 560
/** Le souffle gagne une case de plus toutes les… */
const BLAST_ARM_MS = 70
const WAKE_MS = 1500
/** La lézarde d'un mur fissuré, en pixels d'art : le tronc, puis ses branches. */
const CRACK_TRUNK = [[7, 0], [7, 1], [8, 2], [8, 3], [7, 4], [6, 5], [6, 6], [7, 7], [8, 8], [8, 9], [9, 10], [9, 11], [8, 12], [8, 13], [7, 14], [7, 15]]
const CRACK_BRANCHES = [[5, 5], [4, 6], [3, 7], [3, 8], [9, 7], [10, 7], [11, 8], [12, 9], [12, 10], [10, 12], [11, 13], [5, 12], [6, 13]]
/** Les éclats de pierre au pied d'un mur fissuré : [x, y, largeur, hauteur, couleur] en pixels d'art. */
const CRACK_PEBBLES = [[3, 14, 2, 1, '#a89c88'], [4, 15, 2, 1, '#6a6258'], [10, 15, 2, 1, '#a89c88'], [12, 14, 1, 1, '#8f8576'], [6, 15, 1, 1, '#8f8576']]
/** Les gravats qui restent au pied d'un mur tombé : [x, y, largeur, hauteur, couleur] en pixels d'art. */
const RUBBLE_ART = [
  [0, 12, 3, 3, '#6a6258'], [1, 11, 2, 1, '#8f8576'], [13, 11, 3, 4, '#5f584e'], [12, 13, 2, 2, '#8f8576'],
  [5, 14, 2, 2, '#544d44'], [9, 13, 2, 2, '#6a6258'], [0, 1, 2, 2, '#5f584e'], [14, 0, 2, 3, '#6a6258'], [7, 15, 3, 1, '#8f8576'],
]
/**
 * Ce qui reste d'un mur ordinaire qu'une bombe a abattu : de petites pierres au contour irrégulier,
 * éclairées d'en haut comme les rochers du jeu, sur le pourtour de la case (le milieu reste dégagé :
 * on y marche). Chaque pierre : [x, y, ses rangées], une lettre par pixel d'art —
 * o contour, d ombre, m pierre, l lumière, espace : rien.
 */
const DEBRIS_TONES = { o: '#1d1613', d: '#51463e', m: '#82766a', l: '#b8ab9a' }
const DEBRIS_ART = [
  [0, 10, [' ooo ', 'ollmo', 'olmmdo', 'ommddo', ' oooo ']],
  [10, 11, ['  oo  ', ' olmo ', 'olmmdo', 'omdddo', ' oooo ']],
  [5, 13, [' oo ', 'olmo', 'omdo', ' oo ']],
  [1, 1, [' oo ', 'olmo', 'ommdo', ' ooo ']],
  [11, 2, [' ooo', 'olmo', 'omdo', ' oo ']],
  [7, 0, ['oo', 'lo']],
  [4, 7, ['lo']],
  [12, 8, ['o', 'm']],
  [8, 9, ['mo']],
]
/** Un mur ordinaire s'effondre : ses blocs se détachent et tombent pendant… */
const COLLAPSE_MS = 620
/** Les blocs d'un mur qui s'effondre : [x, y, largeur, hauteur] en pixels d'art, du bas vers le haut. */
const COLLAPSE_BLOCKS = [
  [0, 11, 6, 5], [6, 11, 5, 5], [11, 11, 5, 5],
  [0, 6, 4, 5], [4, 6, 6, 5], [10, 6, 6, 5],
  [0, 0, 6, 6], [6, 0, 5, 6], [11, 0, 5, 6],
]
/** Un mur qui tient : la fine fissure que laisse l'explosion s'efface en… */
const BOUNCE_MS = 1500
/** Cette fissure, en pixels d'art : un trait d'un pixel, qui part du point d'impact. */
const HAIRLINE = [[8, 3], [8, 4], [7, 5], [7, 6], [8, 7], [9, 8], [9, 9], [8, 10], [8, 11], [7, 12], [6, 6], [5, 7], [10, 9], [11, 10]]
/** Les chiffres du compte à rebours d'une mèche (3 × 5). */
const DIGITS = { 1: ['.o.', 'oo.', '.o.', '.o.', 'ooo'], 2: ['oo.', '..o', '.o.', 'o..', 'ooo'], 3: ['oo.', '..o', '.o.', '..o', 'oo.'] }

/** Pièges : durées des transitions, en millisecondes. */
const FLAME_RISE_MS = 150
const FLAME_FALL_MS = 220
const GATE_DROP_MS = 170
const GATE_RISE_MS = 460
const SHAKE_MS = 300
/** Le rocher : durée de sa chute, et d'un pas de sa course (les mêmes que dans le moteur). */
const BOULDER_FALL_MS = TRAP_TIMING.boulderFall
const BOULDER_STEP_MS = TRAP_TIMING.boulderStep

/** Silhouette d'un jet de flammes : hauteur de chacune de ses huit colonnes, en pixels d'art. */
const FLAME_PROFILE = [6, 10, 14, 17, 17, 14, 10, 6]

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)

export function createCaveRenderer(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const light = document.createElement('canvas')
  const lightCtx = light.getContext('2d')
  const fog = document.createElement('canvas')
  const fogCtx = fog.getContext('2d')
  /** Roche brute des zones inexplorées, découpée par le brouillard. */
  const veil = document.createElement('canvas')
  const veilCtx = veil.getContext('2d')
  // le voile de la brume : deux points par case, agrandi en fondu
  const haze = document.createElement('canvas')
  const hazeCtx = haze.getContext('2d')
  let veilTexture = null

  /** Glissement entre deux parties : l'ancienne partie figée, et la nouvelle avant assemblage. */
  const shot = document.createElement('canvas')
  const shotCtx = shot.getContext('2d')
  const stage = document.createElement('canvas')
  const stageCtx = stage.getContext('2d')
  const view = { mapId: null, part: 0 }
  let slide = null
  let lastScene = null

  const images = new Map()
  // Les bandes d'équipement sont recomposées en PNG au changement de tenue.
  // Limiter aussi les copies décodées par le navigateur (16 tenues × 5 gestes).
  const wornImages = new Map()
  const terrains = new Map()
  let terrain = null
  let terrainKey = ''
  let fogKey = ''
  let pixelRatio = 1
  let follow = false
  let offset = { x: 0, y: 0 }
  let tile = 32
  let cols = 0
  let rows = 0
  let lastTime = 0

  /** Position affichée du héros (interpolée entre deux cases). */
  const hero = { x: 0, y: 0, fromX: 0, fromY: 0, toX: 0, toY: 0, start: 0, mapId: null }
  const dust = []
  const embers = []
  let emberDebt = 0
  const flashes = new Map()
  /** Où en est l'animation de chaque piège vu : « case:nature » → { state, prev, since }. */
  const trapFx = new Map()
  /** Poussière, fumée, étincelles des pièges : positions en cases. */
  const puffs = []
  /** Secousse de l'écran quand un mur s'abat : { start, power }. */
  let shake = null
  /** Les rochers en mouvement, tels qu'on les dessine : identifiant → position affichée, chute, chemin roulé. */
  const rocks = new Map()
  const flights = new Map()
  /** Les ressources en vue : « x,y » → coups déjà vus, instant du dernier (c'est ce qui fait voler les éclats). */
  const works = new Map()
  /** Les explosions qu'on anime : identifiant → { start, x, y, cells } ; `blastsSeen` : celles qu'on connaît déjà. */
  const blasts = new Map()
  let blastsSeen = null
  /** Les murs qu'une explosion vient d'abattre ({ x, y, start }), et ceux sur lesquels elle a ricoché ({ x, y, dx, dy, start }). */
  const collapses = []
  const bounces = []
  /** Ce qui arrive aux obstacles (voir `mapState.fx`) : identifiant → { …fx, start } ; `gearFxSeen` : ce qu'on connaît déjà. */
  const gearFx = new Map()
  let gearFxSeen = null
  /** Les monstres : leur dernière marque vue, et l'instant où un dormeur s'est réveillé. */
  const wakes = new Map()
  const stats = { frameMs: 0, frames: 0 }

  let pointer = null

  function image(src) {
    if (!src) return null
    const cache = src.startsWith('data:image/png') ? wornImages : images
    let entry = cache.get(src)
    if (!entry) {
      entry = new Image()
      entry.decoding = 'async'
      entry.src = src
      if (cache === wornImages && cache.size >= 80) cache.delete(cache.keys().next().value)
      cache.set(src, entry)
    }
    return entry.complete && entry.naturalWidth > 0 ? entry : null
  }

  function resize(cssWidth, nextCols, nextRows, dpr = 1, viewportHeight = 0) {
    cols = nextCols
    rows = nextRows
    follow = viewportHeight > 0
    const size = follow ? cameraSize(cssWidth, viewportHeight, dpr) : null
    tile = size?.tile ?? Math.max(8, Math.floor((cssWidth * dpr) / cols))
    const width = size?.width ?? tile * cols
    const height = size?.height ?? tile * rows
    pixelRatio = width / Math.max(1, cssWidth)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    light.width = cols * LIGHT_RES
    light.height = rows * LIGHT_RES
    fog.width = cols
    fog.height = rows
    veil.width = cols * ART
    veil.height = rows * ART
    haze.width = cols * 2
    haze.height = rows * 2
    pointer = null
    fogKey = ''
    return { width: width / tile, height: height / tile }
  }

  /* ───────── Décor statique & brouillard ───────── */
  function syncTerrain(scene) {
    const part = scene.part ?? 0
    let key = `${scene.mapId}:${part}:${cols}x${rows}:`
    let seen = ''
    for (const cell of scene.cells) {
      key += cell.tile
      seen += cell.discovered ? '1' : '0'
    }
    if (key !== terrainKey) {
      terrainKey = key
      let cached = terrains.get(key)
      if (!cached) {
        const tiles = new Map(scene.cells.map((cell) => [cell.y * cols + cell.x, cell.tile]))
        const biome = biomeFor(scene.mapId)
        // la deuxième partie d'une carte a son propre grain de roche
        const seed = seedFromString(part ? `${scene.mapId}#${part}` : scene.mapId)
        cached = {
          terrain: renderTerrain({
            cols,
            rows,
            biome,
            seed,
            tileAt: (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? '#' : (tiles.get(y * cols + x) ?? '#')),
          }),
          veilTexture: renderVeil({ cols, rows, biome, seed }),
        }
        terrains.set(key, cached)
        if (terrains.size > TERRAIN_CACHE) terrains.delete(terrains.keys().next().value)
      }
      terrain = cached.terrain
      veilTexture = cached.veilTexture
      fogKey = ''
    }
    if (seen !== fogKey) {
      fogKey = seen
      fogCtx.clearRect(0, 0, cols, rows)
      fogCtx.fillStyle = '#000'
      for (const cell of scene.cells) {
        if (!cell.discovered) fogCtx.fillRect(cell.x, cell.y, 1, 1)
      }
      // roche brute visible uniquement là où le brouillard est posé
      veilCtx.globalCompositeOperation = 'source-over'
      veilCtx.clearRect(0, 0, veil.width, veil.height)
      veilCtx.imageSmoothingEnabled = true
      veilCtx.drawImage(fog, 0, 0, veil.width, veil.height)
      veilCtx.globalCompositeOperation = 'source-in'
      veilCtx.drawImage(veilTexture, 0, 0)
    }
  }

  /* ───────── Héros : glissement d'une case à l'autre ───────── */
  function syncHero(scene, now) {
    const { x, y } = scene.player
    if (hero.mapId !== scene.mapId) {
      hero.mapId = scene.mapId
      Object.assign(hero, { x, y, fromX: x, fromY: y, toX: x, toY: y, start: 0 })
      dust.length = 0
      embers.length = 0
      return
    }
    if (x !== hero.toX || y !== hero.toY) {
      const step = Math.abs(x - hero.toX) + Math.abs(y - hero.toY) === 1
      hero.fromX = step ? hero.x : x
      hero.fromY = step ? hero.y : y
      hero.toX = x
      hero.toY = y
      hero.start = now
    }
    // (le glissement dure le temps d'un pas : plus court avec un bonus de vitesse de déplacement)
    const t = clamp01((now - hero.start) / (scene.player.stepMs ?? WALK_MS))
    hero.x = hero.fromX + (hero.toX - hero.fromX) * t
    hero.y = hero.fromY + (hero.toY - hero.fromY) * t
  }

  /* ───────── Sprites ───────── */
  /** Dessine une image de planche dans une boîte, sans la déformer, pieds en bas. */
  function stripSprite(list, img, frames, frame, box, extra = {}) {
    const fw = img.naturalWidth / frames
    const fh = img.naturalHeight
    const ratio = Math.min(box.w / fw, box.h / fh)
    const dw = fw * ratio
    const dh = fh * ratio
    list.push({
      img,
      sx: Math.floor(frame % frames) * fw,
      sy: 0,
      sw: fw,
      sh: fh,
      dx: box.x + (box.w - dw) / 2,
      dy: box.y + (box.h - dh),
      dw,
      dh,
      ...extra,
    })
  }

  function cellSprites(list, scene, now) {
    for (const cell of scene.cells) {
      const sprite = cell.sprite
      if (!sprite || !cell.discovered) continue
      const x = cell.x * tile
      const y = cell.y * tile
      const classes = sprite.className ?? ''

      const img = image(sprite.src)
      if (!img) continue
      if (sprite.crop) {
        // prop découpé dans une feuille : [sx, sy, sw, sh], posé au sol
        const [sx, sy, sw, sh] = sprite.crop
        const ratio = Math.min(tile / sw, tile / sh) * 0.96
        list.push({ img, sx, sy, sw, sh, dx: x + (tile - sw * ratio) / 2, dy: y + tile - sh * ratio - tile * 0.04, dw: sw * ratio, dh: sh * ratio })
        continue
      }
      const frames = Math.max(1, sprite.frames ?? 1)
      const frame = sprite.frame ?? Math.floor(now / 120)
      let grow = 1
      let alpha = 1
      let filter = null
      let shift = 0
      if (cell.work && !scene.reducedMotion) {
        // la ressource qu'on vient de frapper tressaute
        const since = now - (works.get(`${cell.x},${cell.y}`)?.at ?? -1e9)
        if (since < WORK_JOLT_MS) shift = Math.round(Math.sin((since / WORK_JOLT_MS) * Math.PI * 3) * tile * 0.06 * (1 - since / WORK_JOLT_MS))
      }
      if (classes.includes('entity-bomb')) {
        grow = classes.includes('is-barrel') ? 1 : 0.86
        // mèche allumée : elle tremble
        if (!scene.reducedMotion) shift = (Math.floor(now / 70) % 2 ? 1 : -1) * Math.max(1, Math.round(tile / ART / 2))
      }
      if (classes.includes('entity-lever')) grow = 1.5
      else if (classes.includes('entity-npc')) {
        grow = 1.15
        if (classes.includes('is-done')) {
          // PNJ qui n'a plus rien à offrir : éteint
          alpha = 0.62
          filter = 'grayscale(0.85) brightness(0.8)'
        }
      }
      else if (classes.includes('entity-trap')) alpha = 0.55
      else if (classes.includes('entity-mound')) {
        // un coffre dort dessous : presque de la couleur du sol, sauf si une chasse au trésor l'a révélé
        if (!classes.includes('is-revealed')) alpha = 0.5
        else if (!scene.reducedMotion && Math.random() < 0.04) puff(cell.x + 0.2 + Math.random() * 0.6, cell.y + 0.4 + Math.random() * 0.3, { vy: -0.6, span: 0.6, color: [255, 226, 120], size: 1 })
      }
      else if (classes.includes('entity-portal')) {
        grow = 1.25
        filter = SPRITE_FILTERS[classes.split(' ').pop()] ?? null
      } else if (classes.includes('opening')) {
        const t = (cell.chestFxFrame ?? 0) / 7
        alpha = t > 0.8 ? 0.8 : 1
      }
      const size = tile * grow
      // une bombe, un tonneau qu'on vient de pousser du pied : il roule de sa case à la suivante
      let ox = 0
      let oy = 0
      const shoved = scene.reducedMotion ? null : gearMoment(cell.x, cell.y, ['shove'], scene.player.stepMs ?? WALK_MS)
      if (shoved?.fx.from) {
        ox = (shoved.fx.from[0] - cell.x) * tile * (1 - shoved.t)
        oy = (shoved.fx.from[1] - cell.y) * tile * (1 - shoved.t)
      }
      stripSprite(list, img, frames, frame, { x: x + (tile - size) / 2 + shift + ox, y: y + (tile - size) / 2 + oy, w: size, h: size }, { alpha, filter })
      // un coffre qui sort du sol : on n'en voit d'abord que le couvercle, puis il monte en tremblant
      const rising = cell.chest && !scene.reducedMotion ? gearMoment(cell.x, cell.y, ['rise'], GEAR_MS.chest) : null
      if (rising) {
        const item = list.at(-1)
        const shown = Math.max(0.04, rising.t)
        const full = item.dh
        item.sh *= shown
        item.dh = full * shown
        item.dy += full * (1 - shown)
        item.dx += Math.round(Math.sin(now / 24) * tile * 0.03 * (1 - rising.t))
      }
    }
    gearSprites(list, scene, now)
  }

  /* ───────── Obstacles à mécanisme ───────── */
  /** La dernière animation de nature `kind` (et `type`, s'il est donné) sur la case (x, y), et où elle en est (0 à 1) ; null si finie. */
  function gearMoment(x, y, kinds, ms, type = null) {
    let found = null
    for (const entry of gearFx.values()) {
      if (entry.x !== x || entry.y !== y || !kinds.includes(entry.kind) || (type && entry.type !== type)) continue
      if (!found || entry.start > found.start) found = entry
    }
    if (!found) return null
    const t = (performance.now() - found.start) / ms
    return t >= 0 && t < 1 ? { t, fx: found } : null
  }

  /** Une image de planche, étirée sur la case (x, y) : les obstacles au sol couvrent toute la case. */
  function drawFrame(img, frames, frame, x, y, alpha = 1, rise = 0) {
    const fw = img.naturalWidth / frames
    ctx.globalAlpha = alpha
    ctx.drawImage(img, Math.floor(frame % frames) * fw, 0, fw, img.naturalHeight, Math.round(x * tile), Math.round(y * tile - rise), tile, tile)
    ctx.globalAlpha = 1
  }

  /** Au sol, sous les personnages : ponts (à bâtir, levis, de cordes), gué comblé, dalle. */
  function drawGearFloor(scene, now) {
    for (const cell of scene.cells) {
      if (!cell.discovered) continue
      // Le sillon de la pierre lourde court jusqu’à sa dalle.
      if (cell.groove) {
        const u = tile / 16
        const cx = (cell.x + 0.5) * tile
        const cy = (cell.y + 0.5) * tile
        for (const [dx, dy] of cell.groove) {
          ctx.save()
          ctx.translate(Math.round(cx), Math.round(cy))
          ctx.rotate(Math.atan2(dy, dx))
          ctx.fillStyle = '#211715'
          ctx.fillRect(-2 * u, -3 * u, 10 * u, 6 * u)
          ctx.fillStyle = '#564237'
          ctx.fillRect(-u, -2 * u, 9 * u, 4 * u)
          ctx.fillStyle = '#bd9256'
          for (const sign of [-1, 1]) ctx.fillRect(2 * u, sign * 2 * u, 6 * u, u)
          ctx.restore()
        }
      }
      // Le dallage d’une énigme limite la course des blocs.
      if (cell.paved) {
        const paving = image(PUZZLE_ART.paving)
        if (paving) drawFrame(paving, 1, 0, cell.x, cell.y)
      }
      // sa rune : éteinte tant que tout est en place ; elle bat dès qu'un bloc a bougé, et éclate quand on la touche
      if (cell.rune) {
        const rune = image(PUZZLE_ART.rune)
        const flash = gearMoment(cell.x, cell.y, ['rune'], GEAR_MS.flash)
        const frame = flash && !scene.reducedMotion ? 3 : cell.rune === 'warm' ? (scene.reducedMotion || Math.floor(now / 420) % 2 ? 1 : 2) : 0
        if (rune) drawFrame(rune, 4, frame, cell.x, cell.y)
      }
      for (const gear of cell.gears ?? []) {
        if (!FLOOR_GEARS.has(gear.kind)) continue
        const img = image(gear.src)
        if (!img) continue
        let frame = 0
        if (gear.kind === 'sill') {
          // le mur à mécanisme, ouvert : son sommet affleure le sol ; il vient de s'y enfoncer, d'un bloc
          drawFrame(img, gear.frames, 0, cell.x, cell.y)
          const sinking = scene.reducedMotion ? null : gearMoment(cell.x, cell.y, ['open'], GEAR_MS.sink, 'secret_wall')
          if (sinking) {
            const biome = biomeFor(scene.mapId)
            const tone = (rgb) => `rgb(${rgb.map((value) => Math.max(0, Math.min(255, Math.round(value)))).join(',')})`
            const x = Math.round(cell.x * tile) + Math.round(Math.sin(now / 21) * tile * 0.02)
            const top = Math.round(cell.y * tile + sinking.t * tile)
            const height = Math.round(cell.y * tile + tile) - top
            ctx.fillStyle = tone(biome.top[0])
            ctx.fillRect(x, top, tile, height)
            ctx.fillStyle = tone(biome.face[1])
            ctx.fillRect(x, top + Math.round(height * 0.55), tile, height - Math.round(height * 0.55))
            ctx.fillStyle = tone(biome.rim)
            ctx.fillRect(x, top, tile, Math.max(1, Math.round(tile / ART)))
          }
          continue
        }
        if (gear.kind === 'bridge') {
          // les planches déjà posées ; le pont fini se pose d'un coup, avec un petit rebond
          frame = gear.open ? 3 : gear.stage
          const built = gear.open ? gearMoment(cell.x, cell.y, ['open'], GEAR_MS.build) : null
          drawFrame(img, gear.frames, frame, cell.x, cell.y, 1, built && !scene.reducedMotion ? Math.sin(built.t * Math.PI) * tile * 0.08 : 0)
          continue
        }
        if (gear.kind === 'drawbridge') {
          // relevé ; il s'abaisse en quatre temps quand on tire le levier
          const lowering = gear.open ? gearMoment(cell.x, cell.y, ['open'], GEAR_MS.drawbridge) : null
          frame = !gear.open ? 0 : lowering && !scene.reducedMotion ? Math.min(3, Math.floor(lowering.t * 4)) : 3
        } else if (gear.kind === 'rope') {
          const snapping = gear.broken ? gearMoment(cell.x, cell.y, ['snap'], GEAR_MS.snap) : null
          frame = !gear.broken ? 0 : snapping && snapping.t < 0.45 && !scene.reducedMotion ? 1 : 2
        } else if (gear.kind === 'plate') {
          frame = gear.down ? 1 : 0
        }
        drawFrame(img, gear.frames, frame, cell.x, cell.y)
      }
    }
  }

  /** Debout, avec les autres images de la carte : brasero, porte runique, herse de pierre, rocher ; et ce qui vient de céder. */
  function gearSprites(list, scene, now) {
    for (const cell of scene.cells) {
      if (!cell.discovered) continue
      const x = cell.x * tile
      const y = cell.y * tile
      for (const gear of cell.gears ?? []) {
        if (FLOOR_GEARS.has(gear.kind) || gear.kind === 'dark') continue
        const img = image(gear.src)
        if (!img) continue
        let frame = 0
        let alpha = 1
        let dx = 0
        let dy = 0
        let grow = 1.05
        if (gear.kind === 'brazier') {
          frame = scene.reducedMotion ? 0 : Math.floor(now / 140)
          grow = 1.1
        } else if (gear.kind === 'rune_door') {
          const opening = gear.open ? gearMoment(cell.x, cell.y, ['open'], GEAR_MS.rune) : null
          if (opening && !scene.reducedMotion) frame = opening.t < 0.65 ? (Math.floor(now / 90) % 2 ? 2 : 1) : 3
          else if (gear.open) frame = 3
          // la clé est gagnée : les runes s'éveillent et battent
          else frame = gear.warm ? (scene.reducedMotion || Math.floor(now / 420) % 2 ? 1 : 2) : 0
          grow = 1.12
        } else if (gear.kind === 'slab') {
          const rising = gear.open ? gearMoment(cell.x, cell.y, ['open'], GEAR_MS.slab) : null
          frame = !gear.open ? 0 : rising && rising.t < 0.5 && !scene.reducedMotion ? 1 : 2
          if (rising && !scene.reducedMotion) dx = Math.round(Math.sin(now / 23) * tile * 0.02)
          grow = 1.12
        } else if (gear.kind === 'rock') {
          // il roule d'une case à la suivante
          const rolling = gearMoment(cell.x, cell.y, ['push'], GEAR_MS.push)
          if (rolling?.fx.from && !scene.reducedMotion) {
            dx = (rolling.fx.from[0] - cell.x) * tile * (1 - rolling.t)
            dy = (rolling.fx.from[1] - cell.y) * tile * (1 - rolling.t)
          }
          grow = 1.08
        }
        const size = tile * grow
        stripSprite(list, img, gear.frames, frame, { x: x + (tile - size) / 2 + dx, y: y + tile - size + dy, w: size, h: size }, { alpha })
      }
      // un bloc : il glisse d'une case à l'autre au pas de celui qui le pousse ou le tire ; la rune le
      // ramène d'un bond. Assis sur une plaque, son signe s'allume.
      if (cell.block) {
        const img = image(PUZZLE_ART[cell.block.kind] ?? PUZZLE_ART.stone)
        if (img) {
          let dx = 0
          let dy = 0
          const moving = scene.reducedMotion ? null : gearMoment(cell.x, cell.y, ['slide'], GEAR_MS.reset)
          if (moving?.fx.from) {
            const back = moving.fx.how === 'reset'
            const t = back ? moving.t * moving.t * (3 - 2 * moving.t) : Math.min(1, (moving.t * GEAR_MS.reset) / (scene.player.stepMs ?? WALK_MS))
            dx = (moving.fx.from[0] - cell.x) * tile * (1 - t)
            dy = (moving.fx.from[1] - cell.y) * tile * (1 - t) - (back ? Math.sin(t * Math.PI) * tile * 0.45 : 0)
          }
          stripSprite(list, img, 2, cell.block.seated ? 1 : 0, { x: x + dx, y: y + dy, w: tile, h: tile }, {})
        }
      }
      // ce qui vient de céder : la grille remonte et s'efface, les ronces et la toile flambent
      if (scene.reducedMotion) continue
      const lifted = gearMoment(cell.x, cell.y, ['clear'], GEAR_MS.rise, 'grate')
      if (lifted && lifted.fx.how === 'lever') {
        const img = image('/assets/sprites/obstacles/grate.svg')
        if (img) stripSprite(list, img, 8, 0, { x, y: y - lifted.t * tile * 0.9, w: tile, h: tile }, { alpha: 1 - lifted.t })
      }
      const burning = gearMoment(cell.x, cell.y, ['clear'], GEAR_MS.burn)
      if (burning && burning.fx.how === 'fire') list.push({ burn: true, x: x + tile / 2, y: y + tile * 0.98, phase: cell.x * 3 + cell.y })
    }
  }

  /** Ce que la télékinésie vient de déplacer : un halo violet qui bat sous l'objet, puis s'éteint. */
  function drawLifts(scene, now) {
    for (const entry of gearFx.values()) {
      if (entry.kind !== 'lift') continue
      const t = (now - entry.start) / GEAR_MS.lift
      if (t >= 1 || t < 0) continue
      const cx = (entry.x + 0.5) * tile
      const cy = (entry.y + 0.72) * tile
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = `rgba(160, 96, 255, ${(1 - t) * 0.55})`
      ctx.beginPath()
      ctx.ellipse(cx, cy, tile * (0.32 + t * 0.2), tile * (0.12 + t * 0.06), 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = `rgba(214, 168, 255, ${(1 - t) * 0.35})`
      ctx.fillRect(Math.round(entry.x * tile), Math.round(entry.y * tile), tile, tile)
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  /** La galerie obscure : une nuit épaisse, que la lumière ne perce pas ; elle se dissipe quand on y porte du feu. */
  function drawDarkness(scene, now) {
    for (const cell of scene.cells) {
      if (!cell.discovered) continue
      for (const gear of cell.gears ?? []) {
        if (gear.kind !== 'dark') continue
        const lit = gear.open ? gearMoment(cell.x, cell.y, ['open'], GEAR_MS.light) : null
        if (gear.open && !lit) continue
        const img = image(gear.src)
        if (!img) continue
        drawFrame(img, gear.frames, scene.reducedMotion ? 0 : Math.floor(now / 260 + cell.x + cell.y), cell.x, cell.y, lit ? 1 - lit.t : 1)
      }
    }
  }

  /** Ce qui vient d'arriver aux obstacles : éclats, flammes, poussière, étincelles. Ce qu'on trouve en arrivant a déjà eu lieu. */
  function syncGearFx(scene, now) {
    const list = scene.fx ?? []
    if (!gearFxSeen) {
      gearFxSeen = new Set(list.map((entry) => entry.id))
      return
    }
    for (const [id, entry] of gearFx) if (now - entry.start > 2500) gearFx.delete(id)
    for (const entry of list) {
      if (gearFxSeen.has(entry.id)) continue
      gearFxSeen.add(entry.id)
      gearFx.set(entry.id, { ...entry, start: now })
      if (scene.reducedMotion) continue
      const { x, y } = entry
      const rise = (count, color, speed = 1.2) => {
        for (let n = 0; n < count; n += 1) puff(x + 0.2 + Math.random() * 0.6, y + 0.3 + Math.random() * 0.5, { vx: (Math.random() - 0.5) * 0.8, vy: -speed - Math.random() * speed, span: 0.5 + Math.random() * 0.5, color, size: n % 3 ? 1 : 2, gravity: -0.2 })
      }
      if (entry.kind === 'clear') {
        if (entry.how === 'fire') rise(26, [255, 150, 60], 1.6)
        else if (entry.type === 'mound') {
          chipBurst(x, y, [134, 96, 60], 22, true)
          rise(12, [255, 226, 120])
        } else if (entry.how === 'lever') chipBurst(x, y, [176, 110, 70], 12)
      } else if (entry.kind === 'open') {
        if (entry.type === 'bridge') chipBurst(x, y, [201, 143, 78], 16, true)
        else if (entry.type === 'drawbridge' || entry.type === 'slab' || entry.type === 'secret_wall') {
          shake = { start: now + (entry.type === 'drawbridge' ? GEAR_MS.drawbridge * 0.8 : 0), power: tile * 0.08 }
          rubbleBurst(x, y)
        } else if (entry.type === 'rune_door') rise(30, [255, 214, 90], 1.4)
        else if (entry.type === 'dark') rise(8, [255, 190, 110], 0.8)
      } else if (entry.kind === 'plank') chipBurst(x, y, [201, 143, 78], 10)
      else if (entry.kind === 'fire') rise(18, [255, 170, 70], 1.8)
      else if (entry.kind === 'key') rise(24, [255, 226, 120], 1)
      else if (entry.kind === 'push' && entry.from) {
        for (let n = 0; n < 10; n += 1) puff(entry.from[0] + 0.5 + (Math.random() - 0.5) * 0.8, entry.from[1] + 0.85, { vx: (Math.random() - 0.5) * 1.4, vy: -0.3 - Math.random() * 0.4, span: 0.5, color: [190, 178, 156], size: 2, gravity: 0.6 })
      } else if (entry.kind === 'slide' && entry.from) {
        const [fx0, fy0] = entry.from
        if (entry.how === 'reset') {
          // la rune le ramène : une traînée de lumière froide de là où il était à sa place
          for (let n = 0; n < 22; n += 1) {
            const t = n / 21
            puff(fx0 + (x - fx0) * t + 0.3 + Math.random() * 0.4, fy0 + (y - fy0) * t + 0.3 + Math.random() * 0.4, { vx: (Math.random() - 0.5) * 0.5, vy: -0.4 - Math.random() * 0.6, span: 0.4 + t * 0.5, color: n % 3 ? [127, 214, 232] : [232, 253, 255], size: n % 4 ? 1 : 2 })
          }
        } else {
          // la pierre frotte le dallage : de la poussière là d'où il part
          for (let n = 0; n < 9; n += 1) puff(fx0 + 0.5 + (Math.random() - 0.5) * 0.8, fy0 + 0.9, { vx: (fx0 - x) * (0.4 + Math.random()) + (Math.random() - 0.5) * 0.6, vy: -0.2 - Math.random() * 0.4, span: 0.45, color: [190, 178, 156], size: n % 3 ? 1 : 2, gravity: 0.6 })
        }
      } else if (entry.kind === 'shove' && entry.from) {
        for (let n = 0; n < 5; n += 1) puff(entry.from[0] + 0.5 + (Math.random() - 0.5) * 0.6, entry.from[1] + 0.9, { vx: (Math.random() - 0.5) * 1.2, vy: -0.2 - Math.random() * 0.3, span: 0.4, color: [190, 178, 156], size: 1, gravity: 0.6 })
      } else if (entry.kind === 'press') {
        // la plaque s'enfonce (ou remonte) : un souffle de poussière sur son pourtour
        for (let n = 0; n < (entry.down ? 12 : 5); n += 1) {
          const angle = (n / (entry.down ? 12 : 5)) * Math.PI * 2
          puff(x + 0.5 + Math.cos(angle) * 0.36, y + 0.55 + Math.sin(angle) * 0.28, { vx: Math.cos(angle) * 0.9, vy: Math.sin(angle) * 0.5 - 0.2, span: 0.4, color: [205, 194, 172], size: n % 2 ? 1 : 2 })
        }
      } else if (entry.kind === 'rise') {
        // un coffre sort du sol : la terre vole, des étincelles montent
        chipBurst(x, y, [134, 96, 60], 22, true)
        rise(16, [255, 226, 120])
        shake = { start: now, power: tile * 0.05 }
      } else if (entry.kind === 'rune') {
        rise(30, [127, 214, 232], 1.3)
      } else if (entry.kind === 'lift') {
        // l'objet flotte d'une case à l'autre : des étincelles violettes tout le long du trajet
        const [fx0, fy0] = entry.from ?? [x, y]
        for (let n = 0; n < 26; n += 1) {
          const t = n / 25
          puff(fx0 + (x - fx0) * t + 0.3 + Math.random() * 0.4, fy0 + (y - fy0) * t + 0.3 + Math.random() * 0.4, { vx: (Math.random() - 0.5) * 0.6, vy: -0.3 - Math.random() * 0.6, span: 0.4 + t * 0.6, color: n % 3 ? [196, 140, 255] : [255, 255, 255], size: n % 4 ? 1 : 2, gravity: -0.2 })
        }
      } else if (entry.kind === 'snap') {
        chipBurst(x, y, [185, 138, 78], 12)
        for (let n = 0; n < 16; n += 1) puff(x + 0.5 + (Math.random() - 0.5) * 0.6, y + 0.6, { vx: (Math.random() - 0.5) * 2.4, vy: -1.4 - Math.random() * 1.6, span: 0.5 + Math.random() * 0.3, color: [170, 214, 240], size: n % 2 ? 1 : 2, gravity: 5 })
      }
    }
  }

  /**
   * L'effort d'un héros : il vient de pousser ou de tirer un bloc (le temps d'un pas), ou il en tient un.
   * Rend { kind: 'push' | 'pull', dx, dy, still } — (dx, dy) : de quel côté est le bloc — ou null.
   */
  function effortOf(actor, scene, now) {
    const pid = actor.ally ? actor.id : scene.player.id
    const span = (actor.stepMs ?? scene.player.stepMs ?? WALK_MS) * 1.15
    let last = null
    for (const entry of gearFx.values()) {
      if (entry.kind !== 'slide' || !entry.from || !pid || entry.pid !== pid || now - entry.start > span) continue
      if (!last || entry.start > last.start) last = entry
    }
    if (last) {
      const dx = Math.sign(last.x - last.from[0])
      const dy = Math.sign(last.y - last.from[1])
      // (celui qui tire recule : le bloc le suit, il lui fait face)
      return last.how === 'pull' ? { kind: 'pull', dx: -dx, dy: -dy } : { kind: 'push', dx, dy }
    }
    const grab = actor.ally ? actor.grab : scene.player.grab
    return grab ? { kind: 'pull', dx: grab.dx, dy: grab.dy, still: true } : null
  }

  function actorSprites(list, scene, now, withHero = true, heroFilter = null) {
    const actors = scene.enemies.map((enemy) => ({ ...enemy, hero: false }))
    // les autres joueurs : chacun le personnage de sa classe (teinté s'il y en a deux de la même)
    for (const ally of scene.allies ?? []) actors.push({ ...ally, hero: true, ally: true })
    if (withHero) actors.push({ hero: true, x: hero.x, y: hero.y, walking: scene.player.walking, stepMs: scene.player.stepMs })
    actors.sort((a, b) => a.y - b.y)
    for (const actor of actors) {
      const cx = (actor.x + 0.5) * tile
      const top = actor.y * tile
      // ombre au sol
      list.push({ shadow: true, x: cx, y: top + tile * 0.88, rx: tile * (actor.hero ? 0.26 : 0.3), ry: tile * 0.1 })
      if (actor.hero) {
        const src = actor.walking ? (actor.walkSrc ?? scene.player.walkSrc) : (actor.idleSrc ?? scene.player.idleSrc)
        let img = image(src)
        if (!img) continue
        let frames = actor.walking ? 6 : 4
        // (les images de la marche défilent au rythme des pas : plus vite avec un bonus de vitesse)
        let frame = Math.floor(now / (actor.walking ? (actor.stepMs ?? WALK_MS) * WALK_FRAME_SHARE : 170))
        // il pousse ou tire un bloc : de profil s'il est à côté (l'image est retournée vers la gauche), de face sinon
        const effort = effortOf(actor, scene, now)
        const sheets = actor.ally ? actor : scene.player
        const strain = effort ? image(effort.dx ? (effort.kind === 'pull' ? sheets.pullSrc : sheets.pushSrc) : sheets.heaveSrc) : null
        if (strain) {
          img = strain
          frames = 6
          frame = effort.still || scene.reducedMotion ? 0 : Math.floor(now / 90)
        }
        const flip = Boolean(strain) && effort.dx < 0
        const size = tile * 2.1
        const bob = actor.walking || scene.reducedMotion ? 0 : Math.round(Math.sin(now / 420) * tile * 0.02)
        const filter = actor.ally ? actor.filter : heroFilter
        // ce qu'il porte de son sort de terrain (ou de celui d'un allié) : furtif, effets pour le prochain combat, compagnon
        const look = actor.ally ? actor : scene.player
        if (look.summon) {
          // son compagnon (squelette, tréant) se tient contre lui, un peu en retrait
          const pet = image(look.summon.src)
          const skeleton = look.summon.kind === 'skeleton' && Math.min(canvas.width, canvas.height) / pixelRatio <= 760
          const petSize = tile * (skeleton ? 1.8 : 1.05)
          // Entre deux héros côte à côte, garder la silhouette de chacun lisible.
          const busy = side => actors.some(other => other !== actor &&
            Math.abs(other.x - actor.x - side) < 0.6 && Math.abs(other.y - actor.y) < 0.65)
          const right = skeleton && busy(-1)
          const behind = right && busy(1)
          const petX = skeleton ? (behind ? 0 : right ? 0.69 : -0.69) : -0.495
          const petY = skeleton ? (behind ? 0.48 : 1.33) : 1
          // (il trottine quand son maître marche : il sautille, ses images défilent plus vite)
          const hop = actor.walking && !scene.reducedMotion ? Math.round(Math.abs(Math.sin(now / 95)) * tile * 0.1) : 0
          if (pet) stripSprite(list, pet, look.summon.frames ?? 4, Math.floor(now / (actor.walking ? 110 : 220)), { x: cx + tile * petX - petSize / 2, y: top + tile * petY - petSize - hop, w: petSize, h: petSize }, {})
        }
        // furtif : on le voit à peine
        stripSprite(list, img, frames, frame, { x: cx - size / 2, y: top - tile * 0.6 + bob, w: size, h: size }, { ...(filter ? { filter } : {}), ...(look.stealth ? { alpha: 0.42 } : {}), ...(flip ? { flip: true } : {}) })
        if (look.auras?.length) list.push({ aura: look.auras, x: cx, y: top, phase: actor.x * 3 + actor.y })
        // il a pris feu dans un jet de flammes : des flammes dansent sur lui tant que la brûlure le suit
        if (actor.ally ? actor.burning : scene.player.burning) list.push({ burn: true, x: cx, y: top + tile * 0.98, phase: actor.x * 3 + actor.y })
        // il frappe une ressource : son outil se lève, puis s'abat
        if (look.swing?.src && !scene.reducedMotion) {
          const t = (now - look.swing.start) / SWING_MS
          const tool = t >= 0 && t < 1 ? image(look.swing.src) : null
          if (tool) list.push({ swing: true, img: tool, x: cx, y: top, dx: look.swing.dx ?? 0, dy: look.swing.dy ?? 0, t })
        }
      } else {
        const img = image(actor.src)
        if (!img) continue
        const frames = Math.max(1, actor.frames ?? 4)
        const frame = Math.floor(now / (actor.walking ? 50 : 240))
        // (un monstre géant — Cerbère — tient plus de deux cases)
        const custom = actor.src?.includes('/sprites/monsters/') || actor.src?.includes('/sprites/cerberus/')
        const size = tile * (custom ? 1.78 : 1.2) * (actor.scale ?? 1)
        const ground = top + tile - size * (custom ? 0.75 : 1)
        // un dormeur est assombri et ne s'anime pas
        stripSprite(list, img, frames, actor.mark === 'asleep' ? 0 : frame, { x: cx - size / 2, y: ground, w: size, h: size }, actor.mark === 'asleep' ? { filter: 'brightness(0.62) saturate(0.6)' } : actor.mark === 'stealth' ? { filter: 'opacity(0.6) saturate(0.35) brightness(1.3)' } : {})
        // un dormeur qui se réveille (bruit, explosion) : un « ! » bondit au-dessus de lui
        const wake = wakes.get(actor.id) ?? { mark: actor.mark, since: -1e9 }
        if (wake.mark === 'asleep' && actor.mark !== 'asleep') wake.since = now
        wake.mark = actor.mark
        wakes.set(actor.id, wake)
        if (now - wake.since < WAKE_MS) list.push({ mark: 'alert', x: cx, y: top + tile - size, phase: 0, pop: (now - wake.since) / WAKE_MS })
        else if (actor.mark && ENEMY_MARKS[actor.mark]) list.push({ mark: actor.mark, x: cx, y: custom ? ground + size * 0.18 : ground, phase: actor.x * 3 + actor.y })
      }
    }
  }

  function drawSprites(list, alphaScale, withShadows) {
    ctx.imageSmoothingEnabled = false
    for (const item of list) {
      if (item.shadow) {
        if (!withShadows) continue
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)'
        ctx.beginPath()
        ctx.ellipse(item.x, item.y, item.rx, item.ry, 0, 0, Math.PI * 2)
        ctx.fill()
        continue
      }
      if (item.burn) {
        const unit = Math.max(1, Math.round(tile / ART))
        const t = performance.now() / 110 + item.phase
        ctx.globalAlpha = alphaScale
        // (assez hautes pour se voir du premier coup d'œil : jusqu'à mi-corps)
        for (let n = 0; n < 6; n += 1) {
          const height = 5 + Math.round((Math.sin(t * 1.3 + n * 2.1) + 1) * 2)
          const fx = Math.round(item.x + (n - 2.5) * unit * 2.2 + Math.sin(t + n * 1.7) * unit * 0.7)
          const base = Math.round(item.y - (n % 3) * unit * 3)
          for (let k = 0; k < height; k += 1) {
            ctx.fillStyle = k < 2 ? '#d9482a' : k < height - 2 ? '#ff9a3c' : '#fff3b0'
            const wide = k < height - 2 ? unit * 3 : k < height - 1 ? unit * 2 : unit
            ctx.fillRect(fx - Math.round(wide / 2), base - (k + 1) * unit, wide, unit)
          }
        }
        continue
      }
      if (item.aura) {
        // ce qu'un héros a préparé pour son prochain combat : un rempart (bulle), un hymne (notes), une seconde vie (auréole)
        const unit = Math.max(1, Math.round(tile / ART))
        const t = performance.now() / 1000 + item.phase
        ctx.globalAlpha = alphaScale
        if (item.aura.includes('shield')) {
          ctx.strokeStyle = `rgba(150, 212, 255, ${0.6 + 0.25 * Math.sin(t * 3)})`
          ctx.lineWidth = unit * 1.5
          ctx.beginPath()
          ctx.ellipse(item.x, item.y + tile * 0.42, tile * 0.44, tile * 0.6, 0, 0, Math.PI * 2)
          ctx.stroke()
        }
        if (item.aura.includes('ward')) {
          ctx.strokeStyle = 'rgba(255, 228, 130, 0.95)'
          ctx.lineWidth = unit
          ctx.beginPath()
          ctx.ellipse(item.x, item.y - tile * 0.2, tile * 0.2, tile * 0.07, 0, 0, Math.PI * 2)
          ctx.stroke()
        }
        if (item.aura.includes('anthem')) {
          for (let n = 0; n < 2; n += 1) {
            const rise = (t * 0.6 + n * 0.5) % 1
            const nx = Math.round(item.x + (n ? 1 : -1) * tile * 0.36)
            const ny = Math.round(item.y + tile * 0.35 - rise * tile * 0.7)
            ctx.globalAlpha = alphaScale * (1 - rise)
            ctx.fillStyle = '#ffd86e'
            ctx.fillRect(nx, ny, unit * 2, unit * 2)
            ctx.fillRect(nx + unit, ny - unit * 4, unit, unit * 4)
            ctx.fillRect(nx + unit, ny - unit * 4, unit * 2, unit)
          }
        }
        ctx.globalAlpha = 1
        continue
      }
      if (item.swing) {
        // l'outil : levé en arrière, puis abattu vers la ressource
        const side = item.dx < 0 ? -1 : 1
        const lift = item.t < 0.4 ? item.t / 0.4 : 1
        const fall = item.t < 0.4 ? 0 : (item.t - 0.4) / 0.6
        const angle = -0.2 - lift * 0.95 + fall * fall * 2.1 + (item.dy > 0 ? 0.45 : item.dy < 0 ? -0.45 : 0)
        const size = tile * 0.84
        ctx.save()
        ctx.globalAlpha = alphaScale < 1 ? alphaScale : 1
        ctx.translate(Math.round(item.x + side * tile * 0.08), Math.round(item.y + tile * 0.5))
        ctx.scale(side, 1)
        ctx.rotate(angle)
        ctx.drawImage(item.img, 0, -size, size, size)
        ctx.restore()
        continue
      }
      if (item.mark) {
        // la marque au-dessus d'un monstre : toujours bien lisible, même hors du halo de la torche
        const mark = ENEMY_MARKS[item.mark]
        const unit = Math.max(1, Math.round(tile / ART)) * (item.pop != null ? 2 : 1)
        const wide = mark.rows[0].length * unit
        // (le « ! » d'un réveil bondit puis retombe ; les autres marques flottent doucement)
        const bob = item.pop != null ? -Math.round(Math.sin(Math.min(1, item.pop * 5) * Math.PI) * unit * 3) : Math.round(Math.sin(performance.now() / 320 + item.phase) * unit * 1.5)
        const gx = Math.round(item.x - wide / 2)
        const gy = Math.round(item.y - mark.rows.length * unit - unit) + bob
        ctx.globalAlpha = 1
        ctx.fillStyle = 'rgba(10, 6, 14, 0.75)'
        ctx.fillRect(gx - unit, gy - unit, wide + unit * 2, mark.rows.length * unit + unit * 2)
        for (let j = 0; j < mark.rows.length; j += 1) {
          for (let i = 0; i < mark.rows[j].length; i += 1) {
            const color = mark.colors[mark.rows[j][i]]
            if (!color) continue
            ctx.fillStyle = color
            ctx.fillRect(gx + i * unit, gy + j * unit, unit, unit)
          }
        }
        continue
      }
      ctx.globalAlpha = (item.alpha ?? 1) * alphaScale
      if (item.filter && supportsFilter) ctx.filter = item.filter
      if (item.flip) {
        // (retournée de gauche à droite, à la même place)
        ctx.save()
        ctx.translate(Math.round(item.dx) + Math.round(item.dw), 0)
        ctx.scale(-1, 1)
        ctx.drawImage(item.img, item.sx, item.sy, item.sw, item.sh, 0, Math.round(item.dy), Math.round(item.dw), Math.round(item.dh))
        ctx.restore()
      } else ctx.drawImage(item.img, item.sx, item.sy, item.sw, item.sh, Math.round(item.dx), Math.round(item.dy), Math.round(item.dw), Math.round(item.dh))
      if (item.filter && supportsFilter) ctx.filter = 'none'
    }
    ctx.globalAlpha = 1
  }

  /* ───────── Lumière ───────── */
  function glow(cx, cy, radius, [r, g, b], strength) {
    const gradient = lightCtx.createRadialGradient(cx, cy, 0, cx, cy, radius)
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${strength})`)
    gradient.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${strength * 0.5})`)
    gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
    lightCtx.fillStyle = gradient
    lightCtx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
  }

  function torchFlicker(now, scene) {
    if (scene.reducedMotion) return 1
    const t = now / 1000
    return 1 + Math.sin(t * 7.3) * 0.028 + Math.sin(t * 13.1 + 1.7) * 0.017 + Math.sin(t * 23.7 + 0.4) * 0.008
  }

  function drawLight(scene, now) {
    const unit = LIGHT_RES
    const [ar, ag, ab] = biomeFor(scene.mapId).ambient
    lightCtx.globalCompositeOperation = 'source-over'
    // la nuit, l'étage retombe dans le noir, à peine bleuté : seule la torche éclaire vraiment
    lightCtx.fillStyle = scene.night ? `rgb(${Math.round(ar * 0.16)}, ${Math.round(ag * 0.2)}, ${Math.round(ab * 0.38)})` : `rgb(${ar}, ${ag}, ${ab})`
    lightCtx.fillRect(0, 0, light.width, light.height)
    lightCtx.globalCompositeOperation = 'lighter'

    // torche du héros : cœur chaud, couronne orangée
    const flicker = torchFlicker(now, scene)
    const hx = (hero.x + 0.5) * unit
    const hy = (hero.y + 0.35) * unit
    const radius = scene.lightRadius * unit * flicker
    const torch = lightCtx.createRadialGradient(hx, hy, 0, hx, hy, radius)
    const power = scene.torchLit ? 1 : 0.9
    torch.addColorStop(0, `rgba(255, 232, 186, ${power})`)
    torch.addColorStop(0.32, `rgba(255, 190, 110, ${0.86 * power})`)
    torch.addColorStop(0.66, `rgba(214, 112, 48, ${0.4 * power})`)
    torch.addColorStop(1, 'rgba(120, 40, 10, 0)')
    lightCtx.fillStyle = torch
    lightCtx.fillRect(hx - radius, hy - radius, radius * 2, radius * 2)
    for (const ally of scene.allies ?? []) {
      // un allié debout porte sa torche ; un corps reste dans la pénombre
      if (!ally.dead) glow((ally.x + 0.5) * unit, (ally.y + 0.35) * unit, scene.lightRadius * unit * 0.75 * flicker, [255, 200, 130], 0.8 * power)
    }

    // lueurs des éléments interactifs : ils restent repérables de loin (de moins loin la nuit)
    const beacon = (cx, cy, radius, color, strength) => glow(cx, cy, radius, color, strength * (scene.night ? 0.45 : 1))
    const pulse = scene.reducedMotion ? 1 : 0.85 + Math.sin(now / 520) * 0.15
    const waterGlow = biomeFor(scene.mapId).water[2]
    for (const cell of scene.cells) {
      if (!cell.discovered) continue
      const cx = (cell.x + 0.5) * unit
      const cy = (cell.y + 0.5) * unit
      if (cell.isExit) beacon(cx, cy, unit * 1.9, PORTAL_LIGHTS.exit, 0.75 * pulse)
      else if (cell.hasPortal) beacon(cx, cy, unit * (cell.portalHell ? 2.6 : 1.9), cell.portalHell ? PORTAL_LIGHTS.hell : PORTAL_LIGHTS.secret, (cell.portalHell ? 0.95 : 0.75) * pulse)
      else if (cell.hasBackPortal) beacon(cx, cy, unit * 1.9, PORTAL_LIGHTS.back, 0.7 * pulse)
      else if (cell.hasCampPortal) beacon(cx, cy, unit * 1.9, PORTAL_LIGHTS.camp, 0.7 * pulse)
      else if (cell.chest || cell.chestFxFrame != null) beacon(cx, cy, unit * 1.2, [255, 205, 110], 0.45)
      else if (cell.clue) beacon(cx, cy, unit * 1.3, [255, 226, 150], 0.5 * pulse)
      else if (cell.npc?.role === 'runic_forge') {
        // la forge runique : la lueur bleutée des runes qui pulse, et la braise du foyer
        beacon(cx, cy, unit * 2.1, [120, 235, 228], 0.5 * pulse)
        beacon(cx, cy + unit * 0.15, unit * 0.9, [255, 170, 80], 0.5)
      }
      else if (cell.npc) beacon(cx, cy, unit * 1.4, [255, 214, 160], 0.4)
      else if (cell.lever) beacon(cx, cy, unit * 1.1, cell.leverActivated ? [110, 230, 120] : [255, 190, 90], 0.42)
      else if (cell.resource && !(cell.resource.type === 'mound' && !cell.resource.revealed)) beacon(cx, cy, unit, [200, 220, 180], 0.22)
      for (const gear of cell.gears ?? []) {
        if (gear.kind === 'brazier') beacon(cx, cy - unit * 0.2, unit * (2.4 + (scene.reducedMotion ? 0 : Math.sin(now / 70 + cell.x) * 0.12)), [255, 160, 70], 0.9)
        else if (gear.kind === 'rune_door' && !gear.open) beacon(cx, cy, unit * 1.3, gear.warm ? [255, 214, 90] : [110, 140, 210], gear.warm ? 0.6 * pulse : 0.25)
      }
      if (cell.enemy) beacon(cx, cy, unit * 1.05, [255, 90, 70], 0.2)
      // un jet de flammes éclaire le couloir ; juste avant, sa grille rougeoie
      if (cell.flame === 'fire') beacon(cx, cy - unit * 0.35, unit * (2.7 + (scene.reducedMotion ? 0 : Math.sin(now / 60 + cell.x) * 0.15)), [255, 160, 70], 0.95)
      else if (cell.flame === 'warn') beacon(cx, cy, unit * 1.2, [255, 110, 40], scene.reducedMotion ? 0.4 : 0.3 + 0.25 * Math.sin(now / 55))
      // l'eau (ou la lave) renvoie un peu de lumière
      if (cell.tile === '~') beacon(cx, cy, unit * 1.3, waterGlow, 0.3)
    }

    // brouillard : les cases inconnues restent noires, bords adoucis par l'agrandissement
    lightCtx.globalCompositeOperation = 'source-over'
    lightCtx.imageSmoothingEnabled = true
    lightCtx.drawImage(fog, 0, 0, light.width, light.height)

    ctx.globalCompositeOperation = 'multiply'
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(light, 0, 0, cols * tile, rows * tile)
    ctx.globalCompositeOperation = 'source-over'
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(veil, 0, 0, cols * tile, rows * tile)

    // voile chaud additif autour de la flamme
    const bloom = ctx.createRadialGradient((hero.x + 0.5) * tile, (hero.y + 0.35) * tile, 0, (hero.x + 0.5) * tile, (hero.y + 0.35) * tile, scene.lightRadius * tile * 0.8 * flicker)
    bloom.addColorStop(0, 'rgba(255, 170, 80, 0.16)')
    bloom.addColorStop(1, 'rgba(255, 120, 40, 0)')
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = bloom
    ctx.fillRect(0, 0, cols * tile, rows * tile)
    ctx.globalCompositeOperation = 'source-over'
  }

  /** Le nom de chaque autre joueur au-dessus de sa tête, et une épée croisée s'il se bat. */
  function drawAllyNames(scene) {
    const allies = scene.allies ?? []
    if (!allies.length) return
    const size = follow ? Math.round(Math.max(tile * 0.22, 13 * pixelRatio)) : Math.max(10, Math.round(tile * 0.3))
    ctx.save()
    ctx.font = `700 ${size}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.lineJoin = 'round'
    for (const ally of allies) {
      const cx = (ally.x + 0.5) * tile
      const y = ally.y * tile - tile * 0.55
      const label = ally.dead ? `✝ ${ally.name}` : ally.fighting ? `⚔ ${ally.name}` : ally.duelling ? `✹ ${ally.name}` : ally.name
      ctx.lineWidth = Math.max(3, size * 0.32)
      ctx.strokeStyle = 'rgba(20, 10, 4, 0.9)'
      ctx.strokeText(label, cx, y)
      ctx.fillStyle = ally.dead ? '#c9c9c9' : ally.fighting ? '#ffb199' : ally.duelling ? '#ffc56b' : ally.color ?? '#f6e2b0'
      ctx.fillText(label, cx, y)
    }
    ctx.restore()
  }

  /* ───────── Eau, marqueurs, particules ───────── */
  function drawWater(scene, now) {
    const px = Math.max(1, Math.round(tile / ART))
    const [r, g, b] = biomeFor(scene.mapId).water[2]
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.55)`
    const t = scene.reducedMotion ? 0 : now / 900
    for (const cell of scene.cells) {
      if (cell.tile !== '~' || !cell.discovered) continue
      for (let i = 0; i < 3; i += 1) {
        const phase = hash2(cell.x, cell.y, i + 3) * Math.PI * 2
        const ox = (hash2(cell.x, cell.y, i + 11) * 0.6 + 0.15 + Math.sin(t + phase) * 0.08) * tile
        const oy = (hash2(cell.x, cell.y, i + 19) * 0.7 + 0.15) * tile
        const length = (2 + Math.round((Math.sin(t * 1.3 + phase) + 1) * 1.5)) * px
        ctx.fillRect(Math.round(cell.x * tile + ox), Math.round(cell.y * tile + oy), length, px)
      }
    }
  }

  function brackets(x, y, color, inset, px) {
    const len = Math.round(tile * 0.24)
    const x0 = x + inset
    const y0 = y + inset
    const x1 = x + tile - inset
    const y1 = y + tile - inset
    ctx.fillStyle = color
    for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
      ctx.fillRect(sx > 0 ? cx : cx - len, sy > 0 ? cy : cy - px, len, px)
      ctx.fillRect(sx > 0 ? cx : cx - px, sy > 0 ? cy : cy - len, px, len)
    }
  }

  /** La brume qui avance : un voile pâle sur les colonnes qu'elle a prises, plus dense vers son front. */
  function drawMist(scene, now) {
    const mist = scene.mist
    if (!mist?.columns?.length) return
    const px = Math.max(1, Math.round(tile / ART))
    const drift = scene.reducedMotion ? 0 : now / 1400
    const front = mist.from === 'right' ? Math.min(...mist.columns) : Math.max(...mist.columns)
    ctx.globalCompositeOperation = 'source-over'
    for (const col of mist.columns) {
      const edge = col === front
      for (let row = 0; row < rows; row += 1) {
        const x = col * tile
        const y = row * tile
        ctx.globalAlpha = 1
        ctx.fillStyle = edge ? 'rgba(196, 188, 226, 0.2)' : 'rgba(176, 168, 210, 0.3)'
        ctx.fillRect(x, y, tile, tile)
        // des volutes qui dérivent lentement
        for (let n = 0; n < 3; n += 1) {
          const seed = hash2(col, row, 11 + n)
          const wave = (seed + drift * (0.6 + n * 0.25)) % 1
          const bx = Math.round(x + wave * tile)
          const by = Math.round(y + hash2(col, row, 31 + n) * (tile - px * 3))
          ctx.fillStyle = `rgba(232, 226, 250, ${0.1 + 0.16 * Math.sin(wave * Math.PI)})`
          ctx.fillRect(bx - px * 3, by, px * 6, px * 2)
        }
      }
    }
    ctx.globalAlpha = 1
  }

  /**
   * La brume qui se referme : un voile gris aux bords fondus sur tout ce qui est hors de la zone claire
   * (un cercle autour du boss, `scene.storm`), des volutes qui dérivent, et le bord de la zone tracé
   * d'un trait pâle qui respire — on sait toujours de quel côté aller.
   */
  function drawHaze(scene, now) {
    const storm = scene.storm
    if (!storm) return
    const px = Math.max(1, Math.round(tile / ART))
    const drift = scene.reducedMotion ? 0 : now / 1900
    const thickAt = (x, y) => clamp01((Math.hypot(x - storm.cx, y - storm.cy) - storm.radius) / 0.9 + 0.35)
    hazeCtx.clearRect(0, 0, haze.width, haze.height)
    for (const cell of scene.cells) {
      if (!cell.discovered) continue
      for (let sy = 0; sy < 2; sy += 1) {
        for (let sx = 0; sx < 2; sx += 1) {
          const thick = thickAt(cell.x + sx * 0.5 - 0.25, cell.y + sy * 0.5 - 0.25)
          if (thick <= 0.02) continue
          hazeCtx.fillStyle = `rgba(150, 160, 184, ${0.56 * thick})`
          hazeCtx.fillRect(cell.x * 2 + sx, cell.y * 2 + sy, 1, 1)
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(haze, 0, 0, cols * tile, rows * tile)
    ctx.imageSmoothingEnabled = false
    for (const cell of scene.cells) {
      if (!cell.discovered) continue
      const thick = thickAt(cell.x, cell.y)
      if (thick <= 0.02) continue
      const x = cell.x * tile
      const y = cell.y * tile
      // des volutes plus claires, qui dérivent lentement
      for (let n = 0; n < 3; n += 1) {
        const wave = (hash2(cell.x, cell.y, 51 + n) + drift * (0.5 + n * 0.3)) % 1
        const bx = Math.round(x + wave * tile)
        const by = Math.round(y + hash2(cell.x, cell.y, 71 + n) * (tile - px * 3))
        ctx.fillStyle = `rgba(226, 232, 244, ${(0.1 + 0.16 * Math.sin(wave * Math.PI)) * thick})`
        ctx.fillRect(bx - px * 3, by, px * 6, px * 2)
      }
    }
    // le bord de la zone claire
    const beat = scene.reducedMotion ? 0.6 : 0.5 + 0.5 * Math.sin(now / 520)
    ctx.save()
    ctx.strokeStyle = `rgba(224, 230, 255, ${0.3 + 0.3 * beat})`
    ctx.lineWidth = Math.max(2, px * 2)
    ctx.setLineDash([px * 6, px * 5])
    ctx.lineDashOffset = scene.reducedMotion ? 0 : -now / 90
    ctx.beginPath()
    ctx.arc((storm.cx + 0.5) * tile, (storm.cy + 0.5) * tile, (storm.radius + 0.5) * tile, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  /**
   * Le champ de vision des monstres : un contour fin autour de la zone qu'ils surveillent (leur case
   * et les voisines où un pas engage le combat). Pâle et discret de loin, il se réchauffe et
   * s'épaissit quand le héros s'approche : on voit où ne pas mettre le pied, sans rien colorier.
   */
  function drawFields(scene, now) {
    const px = Math.max(1, Math.round(tile / ART))
    const watched = (x, y) => {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return false
      const cell = scene.cells[y * cols + x]
      return Boolean(cell && cell.discovered && (cell.inAgro || cell.enemy))
    }
    const beat = scene.reducedMotion ? 0.8 : 0.7 + 0.3 * Math.sin(now / 560)
    ctx.globalCompositeOperation = 'source-over'
    for (const cell of scene.cells) {
      if (!watched(cell.x, cell.y)) continue
      // à quel point le héros est près de cette case : 1 tout contre, 0 à cinq cases et plus
      const close = clamp01(1 - (Math.abs(cell.x - hero.x) + Math.abs(cell.y - hero.y) - 1.5) / 3.5)
      const red = 255
      const green = Math.round(232 - 76 * close)
      const blue = Math.round(190 - 110 * close)
      const x = cell.x * tile
      const y = cell.y * tile
      ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${0.03 + 0.06 * close})`
      ctx.fillRect(x, y, tile, tile)
      // le contour : seulement les côtés qui donnent hors de la zone, coins adoucis
      const width = close > 0.6 ? px * 2 : px
      ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${(0.36 + 0.46 * close) * beat})`
      if (!watched(cell.x, cell.y - 1)) ctx.fillRect(x + px, y, tile - px * 2, width)
      if (!watched(cell.x, cell.y + 1)) ctx.fillRect(x + px, y + tile - width, tile - px * 2, width)
      if (!watched(cell.x - 1, cell.y)) ctx.fillRect(x, y + px, width, tile - px * 2)
      if (!watched(cell.x + 1, cell.y)) ctx.fillRect(x + tile - width, y + px, width, tile - px * 2)
    }
  }

  /** Une colonne de lumière sur un coffre de récompense (cache ouverte, trésor, autel sauvé) : on la voit de loin, même dans le noir. */
  function drawBeacons(scene, now) {
    const px = Math.max(1, Math.round(tile / ART))
    for (const cell of scene.cells) {
      if (!cell.beacon) continue
      const beat = scene.reducedMotion ? 0.8 : 0.65 + 0.35 * Math.sin(now / 300 + cell.x)
      const x = cell.x * tile
      const y = cell.y * tile
      const top = y - tile * 2.6
      const beam = ctx.createLinearGradient(0, top, 0, y + tile * 0.6)
      beam.addColorStop(0, 'rgba(255, 226, 140, 0)')
      beam.addColorStop(0.55, `rgba(255, 226, 140, ${0.34 * beat})`)
      beam.addColorStop(1, `rgba(255, 240, 190, ${0.6 * beat})`)
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = beam
      ctx.fillRect(x + tile * 0.3, top, tile * 0.4, y + tile * 0.6 - top)
      ctx.fillStyle = `rgba(255, 236, 170, ${0.22 * beat})`
      ctx.fillRect(x + tile * 0.12, top + tile * 0.6, tile * 0.76, y - top)
      if (!scene.reducedMotion) {
        // quelques étincelles qui montent
        for (let n = 0; n < 4; n += 1) {
          const rise = ((now / 1400 + hash2(cell.x, cell.y, 90 + n)) % 1)
          ctx.fillStyle = `rgba(255, 248, 210, ${0.9 * (1 - rise)})`
          ctx.fillRect(Math.round(x + tile * (0.25 + 0.5 * hash2(cell.x, cell.y, 95 + n))), Math.round(y + tile * 0.4 - rise * tile * 2.4), px, px)
        }
      }
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  /** Les mâchoires d'un piège refermé sur la jambe d'un joueur : deux rangées de dents d'acier, par-dessus ses pieds. */
  function drawSnares(scene) {
    for (const cell of scene.cells) {
      if (cell.snare !== 'closed' || !cell.discovered) continue
      const x = cell.x * tile
      const y = cell.y * tile
      art(x, y, 3, 11, 10, 1, '#23262b')
      art(x, y, 3, 14, 10, 1, '#23262b')
      art(x, y, 3, 12, 10, 2, '#7d848f')
      for (const ax of [3, 5, 7, 9, 11]) {
        art(x, y, ax, 10, 1, 2, '#d5dae2')
        art(x, y, ax + 1, 14, 1, 1, '#d5dae2')
      }
      art(x, y, 2, 12, 1, 2, '#3c4047')
      art(x, y, 13, 12, 1, 2, '#3c4047')
    }
  }

  function drawMarkers(scene, now) {
    const px = Math.max(1, Math.round(tile / ART))
    const beat = scene.reducedMotion ? 0.5 : (Math.sin(now / 260) + 1) / 2
    for (const cell of scene.cells) {
      if (!cell.discovered) continue
      const x = cell.x * tile
      const y = cell.y * tile

      // mur ouvert par un levier : éclat doré qui retombe
      const key = `${cell.x},${cell.y}`
      if (cell.justOpened && !flashes.has(key)) flashes.set(key, now)
      if (flashes.has(key)) {
        const age = (now - flashes.get(key)) / 1600
        if (age >= 1) {
          if (!cell.justOpened) flashes.delete(key)
        } else {
          ctx.globalCompositeOperation = 'lighter'
          ctx.fillStyle = `rgba(255, 200, 80, ${(1 - age) * 0.7})`
          ctx.fillRect(x, y, tile, tile)
          ctx.globalCompositeOperation = 'source-over'
        }
      }

      // passage vers l'autre partie de la carte : chevron doré qui pointe vers le bord
      if (cell.passage && cell.tile === '.') {
        const dir = cell.passage === 'right' ? 1 : -1
        const nudge = scene.reducedMotion ? 0 : Math.round(beat * 2) * px
        const tipX = Math.round(dir > 0 ? x + tile - px * 4 : x + px * 2) + dir * nudge
        const midY = Math.round(y + tile / 2)
        for (const [color, drop] of [['rgba(20, 10, 4, 0.85)', px], [`rgba(255, 214, 120, ${0.7 + beat * 0.3})`, 0]]) {
          ctx.fillStyle = color
          for (let r = -3; r <= 3; r += 1) {
            ctx.fillRect(tipX - dir * Math.abs(r) * px, midY + r * px + drop, px * 2, px)
          }
        }
      }

      // ce que la télékinésie peut saisir, pendant qu'on choisit : une lueur violette qui bat
      if (cell.lift) {
        ctx.fillStyle = `rgba(170, 110, 255, ${0.12 + beat * 0.16})`
        ctx.fillRect(x, y, tile, tile)
        brackets(x, y, `rgba(214, 168, 255, ${0.75 + beat * 0.25})`, px * 2, px)
      }

      // cible choisie quand plusieurs sont à portée : crochets dorés
      if (cell.targeted) {
        ctx.fillStyle = `rgba(255, 205, 90, ${0.06 + beat * 0.08})`
        ctx.fillRect(x, y, tile, tile)
        brackets(x, y, `rgba(255, 220, 120, ${0.7 + beat * 0.3})`, px * 3, px)
      }

      // PNJ : « ! » doré tant qu'il reste quelque chose à faire, coche verte ensuite
      if (cell.npc && cell.npcMark) {
        const done = cell.npcMark === 'done'
        const glyphRows = done ? MARK_DONE : MARK_TODO
        const unit = px
        const bob = done || scene.reducedMotion ? 0 : Math.round(Math.sin(now / 300 + cell.x) * px * 2)
        const gx = Math.round(x + (tile - glyphRows[0].length * unit) / 2)
        const gy = Math.round(y - glyphRows.length * unit - px) + bob
        for (let j = 0; j < glyphRows.length; j += 1) {
          for (let i = 0; i < glyphRows[j].length; i += 1) {
            const ch = glyphRows[j][i]
            if (ch === '.') continue
            ctx.fillStyle = ch === 'o' ? '#1a0f08' : done ? (ch === 'h' ? '#c9f08a' : '#6fbf3a') : ch === 'h' ? '#fff0b0' : '#f2b233'
            ctx.fillRect(gx + i * unit, gy + j * unit, unit, unit)
          }
        }
      }

      // scintillement discret des objets avec lesquels on peut interagir
      if (!scene.reducedMotion && cell.npcMark !== 'done' && (cell.chest || cell.resource || cell.npc || (cell.lever && !cell.leverActivated))) {
        const cycle = (now / 2400 + hash2(cell.x, cell.y, 5)) % 1
        if (cycle < 0.16) {
          const size = Math.sin((cycle / 0.16) * Math.PI)
          const gx = Math.round(x + tile * 0.76)
          const gy = Math.round(y + tile * 0.22)
          const arm = Math.round(size * px * 3)
          ctx.fillStyle = `rgba(255, 244, 200, ${0.9 * size})`
          ctx.fillRect(gx - arm, gy, arm * 2 + px, px)
          ctx.fillRect(gx, gy - arm, px, arm * 2 + px)
        }
      }

      // éclats d'un coffre qui s'ouvre
      if (cell.chestFxFrame != null) {
        const t = cell.chestFxFrame / 7
        ctx.fillStyle = `rgba(255, 220, 120, ${1 - t})`
        for (let i = 0; i < 8; i += 1) {
          const angle = (i / 8) * Math.PI * 2
          const reach = tile * (0.2 + t * 0.55)
          ctx.fillRect(Math.round(x + tile / 2 + Math.cos(angle) * reach), Math.round(y + tile / 2 + Math.sin(angle) * reach - t * tile * 0.2), px * 2, px * 2)
        }
      }
    }

    // case voisine visée par le pointeur
    const hover = pointer && worldCell(pointer.x, pointer.y, offset, tile, cols, rows)
    if (hover) {
      const cell = scene.cells[hover.y * cols + hover.x]
      const near = Math.abs(hover.x - hero.toX) + Math.abs(hover.y - hero.toY) === 1
      if (cell && near && cell.discovered && cell.tile !== '#') {
        brackets(hover.x * tile, hover.y * tile, 'rgba(255, 214, 120, 0.95)', px, px)
      }
    }
  }

  function drawParticles(scene, now, dt) {
    if (scene.reducedMotion) return
    const px = Math.max(1, Math.round(tile / ART))
    const reach = scene.lightRadius * 1.15

    // poussière en suspension : visible seulement dans le halo
    while (dust.length < 30) {
      dust.push({ x: Math.random() * cols, y: Math.random() * rows, vx: (Math.random() - 0.5) * 0.12, vy: -0.03 - Math.random() * 0.07, phase: Math.random() * 6.28 })
    }
    ctx.globalCompositeOperation = 'lighter'
    for (const mote of dust) {
      mote.x += (mote.vx + Math.sin(now / 1700 + mote.phase) * 0.05) * dt
      mote.y += mote.vy * dt
      if (mote.y < -0.2) mote.y = rows + 0.2
      if (mote.x < -0.2) mote.x = cols + 0.2
      else if (mote.x > cols + 0.2) mote.x = -0.2
      const distance = Math.hypot(mote.x - (hero.x + 0.5), mote.y - (hero.y + 0.5))
      const alpha = clamp01(1 - distance / reach) * (0.3 + 0.25 * Math.sin(now / 600 + mote.phase))
      if (alpha <= 0.02) continue
      ctx.fillStyle = `rgba(255, 226, 180, ${alpha})`
      ctx.fillRect(Math.round(mote.x * tile), Math.round(mote.y * tile), px, px)
    }

    // braises qui s'échappent de la torche
    emberDebt += dt * (scene.torchLit ? 16 : 7)
    while (emberDebt >= 1) {
      emberDebt -= 1
      if (embers.length < 48) {
        embers.push({ x: hero.x + 0.72 + (Math.random() - 0.5) * 0.12, y: hero.y + 0.2, vx: (Math.random() - 0.5) * 0.35, vy: -0.55 - Math.random() * 0.6, life: 0, span: 0.7 + Math.random() * 0.7, phase: Math.random() * 6.28 })
      }
    }
    for (let i = embers.length - 1; i >= 0; i -= 1) {
      const ember = embers[i]
      ember.life += dt
      if (ember.life >= ember.span) {
        embers.splice(i, 1)
        continue
      }
      ember.x += (ember.vx + Math.sin(now / 180 + ember.phase) * 0.25) * dt
      ember.y += ember.vy * dt
      const t = ember.life / ember.span
      const green = Math.round(210 - t * 150)
      ctx.fillStyle = `rgba(255, ${green}, ${Math.round(90 - t * 80)}, ${1 - t * t})`
      ctx.fillRect(Math.round(ember.x * tile), Math.round(ember.y * tile), px, px)
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  /* ───────── Pièges qui vivent ───────── */
  /** Note l'état d'un piège et l'instant où il a changé : c'est ce qui rythme ses animations. */
  function fxState(key, state, now) {
    let entry = trapFx.get(key)
    if (!entry) {
      // vu pour la première fois : il est déjà dans cet état, pas de transition à jouer
      entry = { state, prev: state, since: -1e9 }
      trapFx.set(key, entry)
    } else if (entry.state !== state) {
      entry.prev = entry.state
      entry.state = state
      entry.since = now
      entry.done = false
    }
    return entry
  }

  /** Un rectangle en pixels d'art dans la case dont le coin est (x0, y0). */
  function art(x0, y0, ax, ay, aw, ah, color) {
    const u = tile / ART
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x0 + ax * u), Math.round(y0 + ay * u), Math.max(1, Math.round((ax + aw) * u) - Math.round(ax * u)), Math.max(1, Math.round((ay + ah) * u) - Math.round(ay * u)))
  }

  function puff(x, y, { vx = 0, vy = 0, span = 0.6, color = [200, 190, 170], size = 1, gravity = 0 }) {
    if (puffs.length < 160) puffs.push({ x, y, vx, vy, life: 0, span, color, size, gravity })
  }

  /** Au sol, sous les personnages : la bouche d'un jet de flammes, la dalle et les dents d'une herse. */
  function drawTrapFloor(scene, now) {
    for (const cell of scene.cells) {
      if (!cell.discovered) continue
      const x = cell.x * tile
      const y = cell.y * tile
      if (cell.flame) {
        // une grille de fer sur une fosse, la pierre noircie autour : elle rougeoie avant de cracher
        const blink = scene.reducedMotion ? 0.7 : 0.5 + 0.5 * Math.sin(now / 55)
        const pit = cell.flame === 'fire' ? '#fff2c0' : cell.flame === 'warn' ? `rgba(255, ${Math.round(110 + blink * 70)}, 40, ${0.6 + blink * 0.4})` : '#050302'
        const iron = cell.flame === 'fire' ? '#ffb060' : cell.flame === 'warn' ? '#c8743a' : '#4d3f34'
        art(x, y, 2, 6, 12, 9, 'rgba(0, 0, 0, 0.3)')
        art(x, y, 3, 7, 10, 7, 'rgba(0, 0, 0, 0.28)')
        art(x, y, 4, 7, 8, 7, '#1b1410')
        art(x, y, 4, 7, 8, 1, '#5a493c')
        art(x, y, 5, 8, 6, 5, pit)
        // deux barreaux en travers : trois fentes
        art(x, y, 5, 9, 6, 1, iron)
        art(x, y, 5, 11, 6, 1, iron)
        if (cell.flame === 'idle') {
          // une braise au fond : on sait ce qui dort là-dessous
          const ember = scene.reducedMotion ? 0.5 : 0.35 + 0.25 * Math.sin(now / 420 + cell.x * 2.1)
          art(x, y, 7, 10, 2, 1, `rgba(214, 74, 26, ${ember})`)
          art(x, y, 6, 12, 1, 1, `rgba(214, 74, 26, ${ember * 0.7})`)
        }
      }
      if (cell.snare === 'spent') {
        // un piège à mâchoires déjà déclenché, rouvert : il ne mordra plus
        art(x, y, 3, 8, 10, 1, '#4a4f57')
        art(x, y, 3, 13, 10, 1, '#4a4f57')
        art(x, y, 3, 9, 1, 4, '#3c4047')
        art(x, y, 12, 9, 1, 4, '#3c4047')
        for (const ax of [4, 6, 8, 10]) {
          art(x, y, ax, 7, 1, 1, '#8a9099')
          art(x, y, ax + 1, 14, 1, 1, '#8a9099')
        }
        art(x, y, 7, 10, 2, 2, '#2a2d32')
      }
      if (cell.plate) {
        // la dalle d'un piège (herse, rocher, mâchoires) : presque rien — un joint à peine plus sombre que le sol,
        // qu'on ne remarque qu'en le cherchant. Rien ne signale la case où le mur tombera.
        const seam = 'rgba(0, 0, 0, 0.12)'
        art(x, y, 4, 6, 8, 1, seam)
        art(x, y, 4, 12, 8, 1, seam)
        art(x, y, 4, 7, 1, 5, seam)
        art(x, y, 11, 7, 1, 5, seam)
      }
      if (cell.coopPlate) {
        // la dalle d'une réserve (défi à plusieurs) : elle, on doit la voir — une plaque de bronze sertie
        // dans la pierre, deux empreintes gravées ; elle s'enfonce et luit quand quelqu'un s'y tient
        const down = cell.coopPlate === 'down'
        const top = down ? 6 : 5
        art(x, y, 2, 4, 12, 11, 'rgba(0, 0, 0, 0.34)')
        art(x, y, 3, top, 10, 14 - top, down ? '#7c5f2c' : '#9a773a')
        art(x, y, 3, top, 10, 1, down ? '#a8823f' : '#d2a85a')
        art(x, y, 3, 13, 10, 1, '#4f3b1a')
        if (!down) art(x, y, 3, 14, 10, 1, '#2c2010')
        // deux empreintes de pas
        const glow = scene.reducedMotion ? 0.85 : 0.65 + 0.35 * Math.sin(now / 260)
        const mark = down ? `rgba(150, 226, 255, ${glow})` : '#5b4420'
        for (const ax of [5, 9]) {
          art(x, y, ax, top + 2, 2, 3, mark)
          art(x, y, ax, top + 6, 2, 1, mark)
        }
      }
    }
  }

  /** Le mur d'une herse : un bloc de pierre cerclé de fer, qui tombe d'un coup, tremble, puis remonte. */
  function drawGates(scene, now, alpha) {
    for (const cell of scene.cells) {
      if (!cell.gate || !cell.discovered) continue
      const entry = fxState(`${cell.x},${cell.y}:gate`, cell.gate, now)
      const age = now - entry.since
      const down = cell.gate === 'closed' || cell.gate === 'opening'
      const quick = scene.reducedMotion
      let lift = 0
      let opacity = 1
      if (down) {
        // (la herse d'une réserve retombe aussi après s'être levée : 'spent' → 'closed')
        const fell = entry.prev === 'armed' || entry.prev === 'spent'
        if (fell && !quick && age < GATE_DROP_MS) {
          const t = age / GATE_DROP_MS
          lift = (1 - t * t) * tile
          opacity = Math.min(1, t * 3)
        } else if (fell && !entry.done) {
          // il touche le sol : la poussière vole, l'écran tremble
          entry.done = true
          if (!quick) {
            shake = { start: now, power: tile * 0.07 }
            for (let n = 0; n < 16; n += 1) {
              const side = n % 2 ? 1 : -1
              puff(cell.x + 0.5 + side * Math.random() * 0.5, cell.y + 0.92, { vx: side * (0.5 + Math.random() * 1.4), vy: -0.2 - Math.random() * 0.9, span: 0.5 + Math.random() * 0.5, color: [196, 184, 160], size: Math.random() < 0.3 ? 2 : 1 })
            }
          }
        }
        if (cell.gate === 'opening' && !quick) {
          // il tremble avant de remonter, et s'effrite
          if (Math.random() < 0.25) puff(cell.x + Math.random(), cell.y + 0.1 + Math.random() * 0.5, { vy: 0.6 + Math.random(), span: 0.5, color: [170, 160, 140], gravity: 2 })
        }
      } else if (cell.gate === 'spent' && entry.prev !== 'spent' && entry.prev !== 'armed' && !quick && age < GATE_RISE_MS) {
        const t = age / GATE_RISE_MS
        lift = t * t * tile
        opacity = 1 - t * t
      } else {
        continue
      }
      const jitter = cell.gate === 'opening' && !quick ? Math.round(Math.sin(now / 28) * (tile / ART)) : 0
      const x = cell.x * tile + jitter
      const y = cell.y * tile - lift
      ctx.globalAlpha = opacity * alpha
      // dessus du bloc, puis sa face en moellons
      art(x, y, 0, 0, 16, 16, '#120e0b')
      art(x, y, 1, 1, 14, 6, '#6e665a')
      art(x, y, 1, 1, 14, 1, '#93897a')
      art(x, y, 1, 7, 14, 8, '#3f3932')
      art(x, y, 1, 7, 14, 1, '#57503f')
      art(x, y, 1, 10, 14, 1, '#262019')
      art(x, y, 1, 13, 14, 1, '#262019')
      for (const [ax, ay] of [[6, 8], [11, 8], [4, 11], [9, 11], [6, 14], [11, 14]]) art(x, y, ax, ay, 1, ay === 14 ? 1 : 2, '#262019')
      // cerclages de fer et rivets
      for (const ax of [3, 12]) {
        art(x, y, ax, 1, 1, 14, '#1c1917')
        for (const ay of [2, 8, 13]) art(x, y, ax, ay, 1, 1, '#9a9488')
      }
      ctx.globalAlpha = 1
    }
  }

  /**
   * Les rochers : où en est chacun. Le moteur le déplace d'une case à la fois ; ici il glisse d'une
   * case à l'autre, soulève la poussière, secoue l'écran en touchant le sol, et vole en éclats quand
   * il disparaît de la scène (il s'est fracassé contre une paroi).
   */
  function syncRocks(scene, now) {
    const seen = new Set()
    const calm = scene.reducedMotion
    for (const hazard of scene.hazards ?? []) {
      if (hazard.kind !== 'boulder') continue
      seen.add(hazard.id)
      let rock = rocks.get(hazard.id)
      if (!rock) {
        rock = { x: hazard.x, y: hazard.y, fromX: hazard.x, fromY: hazard.y, toX: hazard.x, toY: hazard.y, start: now, falling: Boolean(hazard.falling), since: hazard.falling ? now : -1e9, dx: hazard.dx, dy: hazard.dy, rolled: 0 }
        rocks.set(hazard.id, rock)
      }
      if (rock.falling && !hazard.falling) {
        rock.falling = false
        if (!calm) {
          shake = { start: now, power: tile * 0.09 }
          for (let n = 0; n < 18; n += 1) {
            const angle = (n / 18) * Math.PI * 2
            puff(rock.x + 0.5 + Math.cos(angle) * 0.3, rock.y + 0.85, { vx: Math.cos(angle) * (0.8 + Math.random()), vy: -0.2 - Math.random() * 0.7, span: 0.5 + Math.random() * 0.4, color: [196, 184, 160], size: Math.random() < 0.3 ? 2 : 1 })
          }
        }
      }
      if (hazard.x !== rock.toX || hazard.y !== rock.toY) {
        Object.assign(rock, { fromX: rock.x, fromY: rock.y, toX: hazard.x, toY: hazard.y, start: now })
      }
      const t = calm ? 1 : clamp01((now - rock.start) / BOULDER_STEP_MS)
      const beforeX = rock.x
      const beforeY = rock.y
      rock.x = rock.fromX + (rock.toX - rock.fromX) * t
      rock.y = rock.fromY + (rock.toY - rock.fromY) * t
      const moved = Math.abs(rock.x - beforeX) + Math.abs(rock.y - beforeY)
      rock.rolled += moved
      if (moved > 0 && !calm && Math.random() < 0.55) {
        // la poussière dans son sillage
        puff(rock.x + 0.5 - rock.dx * 0.45 + (Math.random() - 0.5) * 0.4, rock.y + 0.82 - rock.dy * 0.3, { vx: -rock.dx * 0.5, vy: -0.25 - Math.random() * 0.4, span: 0.4 + Math.random() * 0.3, color: [176, 164, 144] })
      }
    }
    for (const [id, rock] of rocks) {
      if (seen.has(id)) continue
      rocks.delete(id)
      if (calm || rock.x < -1 || rock.x > cols || rock.y < -1 || rock.y > rows) continue
      // fracassé contre la paroi : éclats de pierre et poussière
      shake = { start: now, power: tile * 0.08 }
      const cx = rock.x + 0.5 + rock.dx * 0.35
      const cy = rock.y + 0.5 + rock.dy * 0.35
      for (let n = 0; n < 26; n += 1) {
        const angle = Math.random() * Math.PI * 2
        const speed = 0.8 + Math.random() * 2.4
        const chip = n % 3 === 0
        puff(cx, cy, {
          vx: Math.cos(angle) * speed - rock.dx * 0.8,
          vy: Math.sin(angle) * speed - 0.9,
          span: 0.45 + Math.random() * 0.5,
          color: chip ? [110, 102, 92] : [198, 186, 162],
          size: chip ? 2 : 1,
          gravity: chip ? 4.5 : 0.6,
        })
      }
    }
  }

  // Les chevrons donnent le sens du tir dès le déclic. Pas de marque hors du brouillard exploré.
  function drawArrows(scene, now) {
    const seen = new Set()
    const discovered = (x, y) => x >= 0 && x < cols && y >= 0 && y < rows && scene.cells[y * cols + x]?.discovered
    for (const h of scene.hazards ?? []) {
      if (h.kind !== 'lane' && h.kind !== 'arrow') continue
      const { x, y, dx, dy } = h
      let trail = 0
      if (h.kind === 'arrow') {
        seen.add(h.id)
        const old = flights.get(h.id)
        if (!old || old.x !== x || old.y !== y) flights.set(h.id, { x, y, since: now })
        if (!scene.reducedMotion && discovered(x - dx, y - dy)) {
          trail = 1 - clamp01((now - flights.get(h.id).since) / TRAP_TIMING.arrowStep)
        }
      }
      ctx.save()
      ctx.translate(Math.round((x + 0.5 - dx * trail) * tile), Math.round((y + 0.5 - dy * trail) * tile))
      ctx.rotate(Math.atan2(dy, dx))
      const u = tile / 24
      const rect = (a, b, w, height, color) => {
        ctx.fillStyle = color
        ctx.fillRect(Math.round(a * u), Math.round(b * u), Math.ceil(w * u), Math.ceil(height * u))
      }
      if (h.kind === 'lane') {
        for (let i = 0; i < h.length; i++) {
          if (discovered(x + dx * i, y + dy * i)) {
            ctx.globalAlpha = h.warning ? (scene.reducedMotion ? 0.82 : 0.72 + 0.22 * Math.sin(now / 70)) : 0.4
            rect(-12, -3, 24, 6, '#81331266')
            for (const side of [-1, 1]) {
              rect(-11, side * 4, 17, 1, '#fd942b')
              for (let j = 0; j < 4; j++) rect(4 - j, side * j, 2, 1, '#ffdc78')
            }
            if (!i) {
              rect(-12, -6, 6, 13, '#24151c')
              rect(-11, -5, 4, 11, '#b28962')
              rect(-10, -3, 4, 7, '#22191f')
              rect(-9, -1, 3, 3, '#ff9425')
            }
          }
          ctx.translate(tile, 0)
        }
      } else if (discovered(x, y)) {
        rect(-15, -1, 12, 3, '#ffba4d73')
        rect(-9, -1, 17, 3, '#261826')
        rect(-8, 0, 15, 1, '#ffcd72')
        for (let j = 0; j < 4; j++) rect(4 + j, -4 + j, 2, 9 - j * 2, '#24152a')
        for (const side of [-1, 1]) {
          for (let j = 0; j < 4; j++) {
            rect(-7 - j, side * j, 4, 1, j === 3 ? '#ffddb3' : '#dd3822')
          }
        }
        for (let j = 0; j < 4; j++) rect(5 + j, -3 + j, 1, 7 - j * 2, j === 0 ? '#9ea0bc' : '#fff9e6')
      }
      ctx.restore()
    }
    for (const id of flights.keys()) if (!seen.has(id)) flights.delete(id)
  }

  /** Un rocher : un disque de pierre éclairé d'en haut à gauche, dont le grain défile quand il roule. */
  function drawBoulders(scene, now, alpha) {
    if (!rocks.size) return
    const u = tile / ART
    const dot = Math.max(1, Math.ceil(u))
    for (const rock of rocks.values()) {
      const cellX = Math.round(rock.x)
      const cellY = Math.round(rock.y)
      if (cellX < 0 || cellY < 0 || cellX >= cols || cellY >= rows || !scene.cells[cellY * cols + cellX]?.discovered) continue
      let lift = 0
      let near = 1
      if (rock.falling) {
        // il tombe de plus en plus vite ; son ombre grandit sur le sol
        const t = scene.reducedMotion ? 1 : clamp01((now - rock.since) / BOULDER_FALL_MS)
        lift = (1 - t * t) * tile * 2.4
        near = 0.3 + 0.7 * t
      }
      const cx = (rock.x + 0.5) * tile
      const cy = (rock.y + 0.5) * tile
      ctx.globalAlpha = alpha * 0.5 * near
      ctx.fillStyle = '#000'
      ctx.beginPath()
      ctx.ellipse(cx, cy + tile * 0.36, tile * 0.42 * near, tile * 0.13 * near, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = alpha
      const left = cx - 7 * u
      const top = cy - 7 * u - tile * 0.08 - lift
      const scroll = rock.rolled * 9
      for (let j = 0; j < 14; j += 1) {
        for (let i = 0; i < 14; i += 1) {
          const dx = i - 6.5
          const dy = j - 6.5
          const far = dx * dx + dy * dy
          if (far > 49.5) continue
          let color = '#1d1814'
          if (far <= 38) {
            // le grain de la pierre avance avec elle : c'est ce qui la fait rouler à l'œil
            const gi = ((Math.floor(i - rock.dx * scroll) % 14) + 14) % 14
            const gj = ((Math.floor(j - rock.dy * scroll) % 14) + 14) % 14
            const grain = hash2(gi, gj, 77)
            const lit = (-dx - dy) / 13
            if (grain > 0.87) color = '#3a342d'
            else if (grain < 0.08) color = '#b9ae9c'
            else color = lit > 0.3 ? '#a2988a' : lit > -0.25 ? '#7d7469' : '#554d44'
          }
          ctx.fillStyle = color
          ctx.fillRect(Math.round(left + i * u), Math.round(top + j * u), dot, dot)
        }
      }
    }
    ctx.globalAlpha = 1
  }

  /** Le feu lui-même, par-dessus la pénombre : il éclaire, il ne se laisse pas assombrir. */
  function drawFlames(scene, now) {
    const u = tile / ART
    for (const cell of scene.cells) {
      if (!cell.flame || !cell.discovered) continue
      const entry = fxState(`${cell.x},${cell.y}:flame`, cell.flame, now)
      const age = now - entry.since
      const quick = scene.reducedMotion
      let power = 0
      if (cell.flame === 'fire') power = quick ? 1 : clamp01(age / FLAME_RISE_MS)
      else if (entry.prev === 'fire' && !quick && age < FLAME_FALL_MS) power = 1 - age / FLAME_FALL_MS
      if (cell.flame !== 'fire' && entry.prev === 'fire' && !entry.done) {
        // il s'éteint : un peu de fumée
        entry.done = true
        if (!quick) for (let n = 0; n < 7; n += 1) puff(cell.x + 0.35 + Math.random() * 0.3, cell.y + 0.4 - Math.random() * 0.4, { vx: (Math.random() - 0.5) * 0.3, vy: -0.5 - Math.random() * 0.6, span: 0.7 + Math.random() * 0.5, color: [120, 112, 104], size: 2 })
      }
      const x = cell.x * tile
      const y = cell.y * tile
      if (cell.flame === 'warn' && !quick) {
        // étincelles qui sautent de la grille
        for (let n = 0; n < 3; n += 1) {
          const cycle = (now / 260 + hash2(cell.x, cell.y, n + 31)) % 1
          const ax = 5 + hash2(cell.x + n, cell.y, Math.floor(now / 260) + n) * 6
          ctx.fillStyle = `rgba(255, ${Math.round(200 - cycle * 120)}, 80, ${1 - cycle})`
          ctx.fillRect(Math.round(x + ax * u), Math.round(y + (8 - cycle * 7) * u), Math.max(1, Math.round(u)), Math.max(1, Math.round(u)))
        }
      }
      if (power <= 0) continue
      const t = quick ? 0 : now / 1000
      const base = y + 12 * u
      for (let col = 0; col < 8; col += 1) {
        const flicker = quick ? 0 : Math.sin(t * 19 + col * 1.9 + cell.x) * 1.6 + Math.sin(t * 31 + col * 0.7) * 1.1 + (hash2(col, Math.floor(now / 70), cell.x * 7 + cell.y) - 0.5) * 2.4
        const height = Math.max(0, (FLAME_PROFILE[col] + flicker) * power)
        const cx = x + (4 + col) * u
        const w = Math.max(1, Math.round(x + (5 + col) * u) - Math.round(cx))
        // trois peaux : rouge sombre dehors, orange, cœur clair
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(214, 62, 22, 0.88)'
        ctx.fillRect(Math.round(cx), Math.round(base - height * u), w, Math.round(height * u))
        ctx.globalCompositeOperation = 'lighter'
        ctx.fillStyle = 'rgba(255, 150, 38, 0.9)'
        ctx.fillRect(Math.round(cx), Math.round(base - height * 0.72 * u), w, Math.round(height * 0.72 * u))
        if (col >= 2 && col <= 5) {
          ctx.fillStyle = 'rgba(255, 238, 170, 0.85)'
          ctx.fillRect(Math.round(cx), Math.round(base - height * 0.42 * u), w, Math.round(height * 0.42 * u))
        }
      }
      ctx.globalCompositeOperation = 'source-over'
      if (!quick && cell.flame === 'fire') {
        // langues de feu qui se détachent, braises qui montent
        if (Math.random() < 0.5) puff(cell.x + 0.3 + Math.random() * 0.4, cell.y - 0.2 + Math.random() * 0.3, { vx: (Math.random() - 0.5) * 0.5, vy: -1.4 - Math.random() * 1.2, span: 0.35 + Math.random() * 0.3, color: [255, 170 + Math.round(Math.random() * 60), 60], size: Math.random() < 0.4 ? 2 : 1 })
      }
    }
  }

  /* ───────── Outils, bombes et murs fissurés ───────── */
  /** Des éclats de la couleur `color` giclent de la case (x, y) ; `big` : la ressource a cédé. */
  function chipBurst(x, y, color, count, big = false) {
    const [r, g, b] = color
    for (let n = 0; n < count; n += 1) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * (big ? 2 : 1.3)
      const speed = (big ? 1.2 : 0.9) + Math.random() * (big ? 2.4 : 1.6)
      const shade = 0.7 + Math.random() * 0.5
      puff(x + 0.5 + (Math.random() - 0.5) * 0.3, y + 0.5 + (Math.random() - 0.5) * 0.2, {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.6,
        span: 0.35 + Math.random() * 0.35,
        color: [Math.min(255, Math.round(r * shade)), Math.min(255, Math.round(g * shade)), Math.min(255, Math.round(b * shade))],
        size: n % 3 === 0 ? 2 : 1,
        gravity: 5,
      })
    }
  }

  /** Un mur s'effondre sur la case (x, y) : blocs de pierre et poussière. */
  function rubbleBurst(x, y) {
    for (let n = 0; n < 30; n += 1) {
      const angle = Math.random() * Math.PI * 2
      const speed = 0.6 + Math.random() * 2.6
      const stone = n % 3 !== 0
      puff(x + 0.5 + (Math.random() - 0.5) * 0.5, y + 0.5 + (Math.random() - 0.5) * 0.5, {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1,
        span: 0.5 + Math.random() * 0.6,
        color: stone ? [118, 108, 96] : [206, 194, 170],
        size: stone ? 2 : 1,
        gravity: stone ? 5 : 0.5,
      })
    }
  }

  /** Suit les coups portés aux ressources : à chaque coup des éclats, au dernier une gerbe. */
  function syncWorks(scene, now) {
    const calm = scene.reducedMotion
    const seen = new Set()
    for (const cell of scene.cells) {
      const work = cell.work
      if (!work || !cell.discovered) continue
      const key = `${cell.x},${cell.y}`
      seen.add(key)
      let entry = works.get(key)
      if (!entry) {
        // vue pour la première fois : pas d'éclats pour les coups déjà donnés
        entry = { x: cell.x, y: cell.y, hits: work.hits, crits: work.crits, chips: work.chips, at: -1e9 }
        works.set(key, entry)
        continue
      }
      if (work.hits > entry.hits) {
        entry.at = now
        if (!calm) chipBurst(cell.x, cell.y, work.chips, 9)
      }
      if (work.crits > entry.crits && !calm) {
        // coup heureux : une gerbe dorée
        for (let n = 0; n < 12; n += 1) puff(cell.x + 0.5, cell.y + 0.4, { vx: (Math.random() - 0.5) * 2.6, vy: -1 - Math.random() * 2, span: 0.5 + Math.random() * 0.4, color: [255, 226, 120], size: n % 2 ? 2 : 1, gravity: 3 })
      }
      Object.assign(entry, { hits: work.hits, crits: work.crits, chips: work.chips })
    }
    for (const [key, entry] of works) {
      if (seen.has(key)) continue
      works.delete(key)
      // la ressource a cédé sous le dernier coup
      const cell = scene.cells[entry.y * cols + entry.x]
      if (!calm && cell?.discovered) chipBurst(entry.x, entry.y, entry.chips, 24, true)
    }
  }

  /** Les murs fissurés (une lézarde, de la poussière qui s'en échappe) et les gravats des murs tombés. */
  function drawCracks(scene, now) {
    for (const cell of scene.cells) {
      if (cell.rubble && cell.discovered) {
        // (un mur ordinaire abattu : ses pierres, tournées d'une case à l'autre pour ne pas se répéter)
        // (retournées de gauche à droite une case sur deux, jamais de haut en bas : la lumière vient d'en haut)
        const mirror = hash2(cell.x, cell.y, 4) > 0.5
        for (const [sx, sy, rows] of DEBRIS_ART) {
          rows.forEach((row, dy) => {
            for (let dx = 0; dx < row.length; dx += 1) {
              const color = DEBRIS_TONES[row[dx]]
              if (color) art(cell.x * tile, cell.y * tile, mirror ? 15 - sx - dx : sx + dx, sy + dy, 1, 1, color)
            }
          })
        }
      }
      if (!cell.crack || !cell.discovered) continue
      const x = cell.x * tile
      const y = cell.y * tile
      const entry = fxState(`crack:${cell.x},${cell.y}`, cell.crack, now)
      if (cell.crack === 'broken') {
        if (entry.done === false && entry.prev === 'standing') {
          entry.done = true
          if (!scene.reducedMotion) rubbleBurst(cell.x, cell.y)
        }
        for (const [ax, ay, aw, ah, color] of RUBBLE_ART) art(x, y, ax, ay, aw, ah, color)
        continue
      }
      const flip = hash2(cell.x, cell.y, 9) > 0.5
      const at = (ax) => (flip ? 15 - ax : ax)
      const side = flip ? -1 : 1
      // la lèvre claire de la fente, puis la fente elle-même, plus large en son milieu
      for (const [ax, ay] of CRACK_TRUNK) art(x, y, at(ax) + side * (ay >= 3 && ay <= 12 ? 2 : 1), ay, 1, 1, 'rgba(246, 230, 196, 0.78)')
      for (const [ax, ay] of CRACK_BRANCHES) art(x, y, at(ax), ay - 1, 1, 1, 'rgba(246, 230, 196, 0.4)')
      for (const [ax, ay] of [...CRACK_TRUNK, ...CRACK_BRANCHES]) art(x, y, at(ax), ay, 1, 1, '#070403')
      for (const [ax, ay] of CRACK_TRUNK) if (ay >= 3 && ay <= 12) art(x, y, at(ax) + side, ay, 1, 1, '#070403')
      // derrière, il y a quelque chose : une lueur passe par la fente, par moments
      const glow = scene.reducedMotion ? 0.3 : Math.max(0, Math.sin(now / 620 + hash2(cell.x, cell.y, 5) * 6.28)) * 0.75
      if (glow > 0.02) for (const [ax, ay] of CRACK_TRUNK) if (ay >= 4 && ay <= 11) art(x, y, at(ax) + (ay % 2 ? side : 0), ay, 1, 1, `rgba(255, 204, 110, ${glow.toFixed(2)})`)
      // des éclats de pierre déjà tombés à son pied
      for (const [ax, ay, aw, ah, color] of CRACK_PEBBLES) art(x, y, at(ax) - (flip ? aw - 1 : 0), ay, aw, ah, color)
      if (!scene.reducedMotion) {
        const cycle = (now / 2600 + hash2(cell.x, cell.y, 3)) % 1
        if (cycle < 0.03 && Math.random() < 0.5) {
          puff(cell.x + 0.3 + Math.random() * 0.4, cell.y + 0.3 + Math.random() * 0.5, { vx: (Math.random() - 0.5) * 0.3, vy: 0.4 + Math.random() * 0.5, span: 0.7, color: [222, 208, 178], size: 1, gravity: 1.5 })
        }
      }
    }
  }

  /** Les explosions nouvelles : secousse, murs qui tombent. Celles qu'on trouve en arrivant ont déjà eu lieu. */
  function syncBlasts(scene, now) {
    const list = scene.blasts ?? []
    if (!blastsSeen) {
      blastsSeen = new Set(list.map((blast) => blast.id))
      return
    }
    for (const blast of list) {
      if (blastsSeen.has(blast.id)) continue
      blastsSeen.add(blast.id)
      blasts.set(blast.id, { ...blast, start: now })
      if (scene.reducedMotion) continue
      shake = { start: now, power: tile * 0.16 }
      for (const [bx, by] of blast.broken ?? []) rubbleBurst(bx, by)
      // (le souffle met un instant à gagner le bout de son bras : le mur réagit quand il l'atteint)
      const delay = (wx, wy) => (Math.abs(wx - blast.x) + Math.abs(wy - blast.y)) * BLAST_ARM_MS
      for (const [wx, wy] of blast.walls ?? []) collapses.push({ x: wx, y: wy, start: now + delay(wx, wy), burst: false })
      for (const [wx, wy] of blast.bounced ?? []) bounces.push({ x: wx, y: wy, dx: Math.sign(blast.x - wx), dy: Math.sign(blast.y - wy), start: now + delay(wx, wy), burst: false })
    }
  }

  /**
   * Les murs touchés par une explosion. Celui qui tombe : ses blocs se détachent un à un, du haut
   * vers le bas, et s'écroulent dans la poussière. Celui qui tient : une gerbe d'étincelles au point
   * d'impact, un peu de poussière, et une fine fissure claire qui s'efface.
   */
  function drawWallFx(scene, now) {
    if (!collapses.length && !bounces.length) return
    const calm = scene.reducedMotion
    // (les teintes d'un biome sont des triplets : on en fait des couleurs de pinceau, les trois tons de la paroi et son arête)
    const biome = biomeFor(scene.mapId)
    const tone = (rgb) => `rgb(${rgb.map((value) => Math.max(0, Math.min(255, Math.round(value)))).join(',')})`
    const face = biome.face.map(tone)
    const rim = tone(biome.rim)
    const top = biome.top.map(tone)
    for (let i = collapses.length - 1; i >= 0; i -= 1) {
      const fall = collapses[i]
      // (tant que le souffle n'est pas arrivé, le mur est encore debout, blocs en place)
      const raw = (now - fall.start) / COLLAPSE_MS
      const t = Math.max(0, raw)
      if (t >= 1 || calm) {
        collapses.splice(i, 1)
        continue
      }
      if (raw >= 0 && !fall.burst) {
        fall.burst = true
        rubbleBurst(fall.x, fall.y)
      }
      const x = fall.x * tile
      const y = fall.y * tile
      COLLAPSE_BLOCKS.forEach(([ax, ay, aw, ah], index) => {
        // les blocs du haut partent les premiers ; chacun tombe, s'écarte un peu et pâlit
        const row = Math.floor(index / 3)
        const own = Math.max(0, (t - (2 - row) * 0.12) / (1 - (2 - row) * 0.12))
        if (own >= 1) return
        const side = (index % 3) - 1
        const drop = own * own * 9
        const drift = side * own * 3 + (hash2(fall.x + index, fall.y, 5) - 0.5) * own * 2
        ctx.globalAlpha = 1 - own * own
        // (le dessus de la roche pour les blocs du haut, la paroi pour ceux du bas ; une arête claire, un dessous sombre)
        art(x, y, ax + drift, ay + drop, aw, ah, row === 0 ? face[1] : top[row === 2 ? top.length - 1 : 0])
        art(x, y, ax + drift, ay + drop, aw, 1, row === 0 ? face[2] : rim)
        art(x, y, ax + drift, ay + drop + ah - 1, aw, 1, face[0])
        art(x, y, ax + drift + aw - 1, ay + drop, 1, ah, face[0])
      })
      ctx.globalAlpha = 1
      if (raw >= 0 && Math.random() < 0.5) puff(fall.x + Math.random(), fall.y + 0.4 + Math.random() * 0.6, { vx: (Math.random() - 0.5) * 0.8, vy: -0.2 - Math.random() * 0.5, span: 0.6 + Math.random() * 0.4, color: [196, 184, 162], size: 2, gravity: -0.2 })
    }
    for (let i = bounces.length - 1; i >= 0; i -= 1) {
      const hit = bounces[i]
      const t = (now - hit.start) / BOUNCE_MS
      if (t < 0) continue
      if (t >= 1) {
        bounces.splice(i, 1)
        continue
      }
      const cell = scene.cells[hit.y * cols + hit.x]
      if (!cell?.discovered) continue
      const x = hit.x * tile
      const y = hit.y * tile
      // le point d'impact : le milieu de la face qui regarde l'explosion
      const ix = hit.x + 0.5 + hit.dx * 0.5
      const iy = hit.y + 0.5 + hit.dy * 0.5
      if (!hit.burst) {
        hit.burst = true
        if (!calm) {
          for (let n = 0; n < 16; n += 1) {
            const spread = (Math.random() - 0.5) * 2.4
            puff(ix, iy, { vx: hit.dx * (1 + Math.random() * 2.4) + (hit.dx ? 0 : spread), vy: hit.dy * (1 + Math.random() * 2.4) + (hit.dy ? 0 : spread) - 0.6, span: 0.22 + Math.random() * 0.3, color: n % 3 ? [255, 236, 170] : [255, 255, 255], size: n % 4 === 0 ? 2 : 1, gravity: 4 })
          }
          for (let n = 0; n < 10; n += 1) puff(ix + (Math.random() - 0.5) * 0.5, iy + (Math.random() - 0.5) * 0.5, { vx: hit.dx * 0.5 + (Math.random() - 0.5) * 0.6, vy: hit.dy * 0.4 + 0.2 + Math.random() * 0.5, span: 0.7 + Math.random() * 0.5, color: [206, 194, 170], size: 1, gravity: 1.2 })
        }
      }
      // un éclair blanc sur le mur, très bref : le coup a porté, et n'a rien entamé
      if (t < 0.12) {
        ctx.globalAlpha = (1 - t / 0.12) * 0.55
        art(x, y, 0, 0, 16, 16, '#fff6dc')
      }
      // la fine fissure, tournée vers l'impact, qui pâlit puis disparaît
      const fade = t < 0.25 ? 1 : 1 - (t - 0.25) / 0.75
      const turn = ([ax, ay]) => (hit.dx ? [hit.dx > 0 ? 15 - ay : ay, ax] : [ax, hit.dy > 0 ? 15 - ay : ay])
      ctx.globalAlpha = fade * 0.9
      for (const point of HAIRLINE) {
        const [ax, ay] = turn(point)
        art(x, y, ax, ay, 1, 1, '#f4e6c4')
      }
      ctx.globalAlpha = 1
    }
  }

  /** Le souffle : une boule de feu par case de la croix, du centre vers le bout des bras, puis la fumée. */
  function drawBlasts(scene, now) {
    if (!blasts.size) return
    const px = Math.max(1, Math.round(tile / ART))
    for (const [id, blast] of blasts) {
      const age = now - blast.start
      let alive = false
      for (const [cx, cy] of blast.cells) {
        const reach = Math.abs(cx - blast.x) + Math.abs(cy - blast.y)
        const t = (age - reach * BLAST_ARM_MS) / BLAST_MS
        if (t < 1) alive = true
        if (t < 0 || t >= 1) continue
        const x = cx * tile
        const y = cy * tile
        const grow = scene.reducedMotion ? 1 : 0.5 + 0.7 * (1 - (1 - t) * (1 - t))
        const size = Math.max(px, Math.round((tile * grow) / px) * px)
        const ox = Math.round(x + (tile - size) / 2)
        const oy = Math.round(y + (tile - size) / 2)
        const cut = Math.round(size / 4 / px) * px
        ctx.globalCompositeOperation = 'lighter'
        // orange qui rougit en s'éteignant
        ctx.fillStyle = `rgba(255, ${Math.round(120 + 110 * (1 - t))}, ${Math.round(30 + 150 * Math.max(0, 1 - t * 2.5))}, ${(1 - t) * 0.95})`
        ctx.fillRect(ox + cut, oy, size - cut * 2, size)
        ctx.fillRect(ox, oy + cut, size, size - cut * 2)
        // le cœur, presque blanc
        const core = Math.round((size * 0.6 * (1 - t)) / px) * px
        if (core > 0) {
          ctx.fillStyle = `rgba(255, 250, 222, ${1 - t})`
          ctx.fillRect(Math.round(x + (tile - core) / 2), Math.round(y + (tile - core) / 2), core, core)
        }
        ctx.globalCompositeOperation = 'source-over'
        if (!scene.reducedMotion && Math.random() < 0.55) {
          puff(cx + Math.random(), cy + Math.random(), t < 0.5
            ? { vx: (Math.random() - 0.5) * 2.6, vy: -0.5 - Math.random() * 2, span: 0.3 + Math.random() * 0.3, color: [255, Math.round(170 + Math.random() * 70), 60], size: 2, gravity: 2 }
            : { vx: (Math.random() - 0.5) * 0.6, vy: -0.4 - Math.random() * 0.6, span: 0.7 + Math.random() * 0.5, color: [78, 72, 68], size: 2, gravity: -0.3 })
        }
      }
      if (!alive) blasts.delete(id)
    }
  }

  /** Au-dessus de tout : l'avancée de la récolte d'une ressource, et le compte à rebours d'une mèche. */
  function drawWorks(scene, now) {
    const px = Math.max(1, Math.round(tile / ART))
    for (const cell of scene.cells) {
      if (!cell.discovered) continue
      const x = cell.x * tile
      const y = cell.y * tile
      const work = cell.work
      if (work && (work.progress > 0 || work.busy)) {
        // une jauge qui se remplit le temps de la récolte : dorée tant qu'on y travaille, terne quand on l'a lâchée
        const entry = works.get(`${cell.x},${cell.y}`)
        let shown = work.progress
        if (entry) {
          // (l'avancée arrive par paliers, surtout chez un invité : la jauge la rattrape sans à-coups)
          const from = entry.bar ?? work.progress
          const catchUp = Math.min(1, Math.max(0, now - (entry.barAt ?? now)) / 90)
          shown = work.progress < from || scene.reducedMotion ? work.progress : from + (work.progress - from) * catchUp
          entry.bar = shown
          entry.barAt = now
        }
        const unit = px * 2
        const wide = Math.max(unit * 4, Math.round((tile * 0.8) / px) * px)
        const gx = Math.round(x + (tile - wide) / 2)
        const gy = Math.round(y - px)
        ctx.fillStyle = 'rgba(10, 6, 14, 0.82)'
        ctx.fillRect(gx - px, gy - px, wide + px * 2, unit + px * 2)
        ctx.fillStyle = '#4a3a2a'
        ctx.fillRect(gx, gy, wide, unit)
        const fill = Math.min(wide, Math.max(work.busy ? px : 0, Math.round((wide * shown) / px) * px))
        ctx.fillStyle = work.busy ? '#ffd75a' : '#a8853c'
        ctx.fillRect(gx, gy, fill, unit)
        if (work.busy && fill > 0 && !scene.reducedMotion) {
          // la tête de la jauge scintille tant que l'outil travaille
          ctx.fillStyle = Math.floor(now / 140) % 2 ? '#fff6c8' : '#ffe894'
          ctx.fillRect(gx + fill - px, gy, px, unit)
        }
      }
      const bomb = cell.bomb
      if (bomb) {
        // la mèche : les secondes qu'il reste, dans une pastille qui rougit et bat de plus en plus vite
        const digit = DIGITS[Math.max(1, Math.min(3, bomb.fuse))]
        const unit = px * 2
        const wide = 3 * unit
        const high = 5 * unit
        const pulse = scene.reducedMotion ? 0 : Math.round(Math.abs(Math.sin(now / (bomb.fuse <= 1 ? 90 : 190))) * px * 2)
        const gx = Math.round(x + (tile - wide) / 2)
        const gy = Math.round(y - high - px * 3) - pulse
        ctx.fillStyle = 'rgba(10, 6, 14, 0.86)'
        ctx.fillRect(gx - unit, gy - unit, wide + unit * 2, high + unit * 2)
        ctx.fillStyle = bomb.fuse <= 1 ? '#ff5a3c' : bomb.fuse === 2 ? '#ffa23c' : '#ffd75a'
        for (let j = 0; j < digit.length; j += 1) {
          for (let i = 0; i < 3; i += 1) {
            if (digit[j][i] === 'o') ctx.fillRect(gx + i * unit, gy + j * unit, unit, unit)
          }
        }
        // les étincelles de la mèche
        if (!scene.reducedMotion && Math.random() < 0.5) {
          puff(cell.x + 0.6 + Math.random() * 0.12, cell.y + 0.14, { vx: (Math.random() - 0.5) * 1.2, vy: -0.6 - Math.random(), span: 0.25 + Math.random() * 0.2, color: [255, Math.round(200 + Math.random() * 50), 90], size: 1, gravity: 3 })
        }
      }
    }
  }

  function drawPuffs(scene, dt) {
    if (!puffs.length) return
    const px = Math.max(1, Math.round(tile / ART))
    for (let i = puffs.length - 1; i >= 0; i -= 1) {
      const p = puffs[i]
      p.life += dt
      if (p.life >= p.span || scene.reducedMotion) {
        puffs.splice(i, 1)
        continue
      }
      p.vy += p.gravity * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= 1 - dt * 2.2
      const t = p.life / p.span
      const [r, g, b] = p.color
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(1 - t) * 0.9})`
      ctx.fillRect(Math.round(p.x * tile), Math.round(p.y * tile), px * p.size, px * p.size)
    }
  }

  function drawVignette() {
    const cx = canvas.width / 2
    const cy = canvas.height / 2
    const radius = Math.hypot(cx, cy)
    const gradient = ctx.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius)
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0)')
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0.45)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }

  /* ───────── Image complète ───────── */
  /** Une partie de carte, sans la vignette. `withHero` et `withParticles` : faux pour une image figée. */
  function drawScene(scene, now, dt, withHero, withParticles) {
    syncTerrain(scene)

    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.imageSmoothingEnabled = false
    // Prolonger la roche du brouillard au-delà des bords, sans dupliquer de terrain jouable.
    if (follow) {
      const w = cols * tile
      const h = rows * tile
      for (let y = Math.floor(-offset.y / h) * h; y < canvas.height - offset.y; y += h) {
        for (let x = Math.floor(-offset.x / w) * w; x < canvas.width - offset.x; x += w) {
          if (x || y) ctx.drawImage(veilTexture, x, y, w, h)
        }
      }
      ctx.beginPath()
      ctx.rect(0, 0, w, h)
      ctx.clip()
    }
    ctx.drawImage(terrain, 0, 0, cols * tile, rows * tile)
    drawWater(scene, now)
    syncGearFx(scene, now)
    drawGearFloor(scene, now)
    drawTrapFloor(scene, now)
    drawCracks(scene, now)
    syncWorks(scene, now)
    syncBlasts(scene, now)

    const sprites = []
    cellSprites(sprites, scene, now)
    actorSprites(sprites, scene, now, withHero)
    drawSprites(sprites, 1, true)
    drawGates(scene, now, 1)
    syncRocks(scene, now)
    drawBoulders(scene, now, 1)

    drawLight(scene, now)

    // rappel non éclairé : entités et héros restent lisibles hors du halo
    ctx.globalCompositeOperation = 'source-over'
    drawSprites(sprites, scene.night ? 0.14 : 0.42, false)
    drawDarkness(scene, now)
    drawLifts(scene, now)
    drawGates(scene, now, 0.5)
    drawBoulders(scene, now, 0.5)
    drawArrows(scene, now)
    drawFlames(scene, now)
    drawBlasts(scene, now)
    drawWallFx(scene, now)
    drawFields(scene, now)
    drawHaze(scene, now)
    drawMist(scene, now)
    drawBeacons(scene, now)
    drawSnares(scene)
    drawMarkers(scene, now)
    drawWorks(scene, now)
    drawAllyNames(scene)
    if (withParticles) {
      drawPuffs(scene, dt)
      drawParticles(scene, now, dt)
    }
  }

  function frame(scene, now) {
    if (!cols || !rows || scene.cells.length !== cols * rows) return
    const started = performance.now()
    const dt = Math.min(0.05, lastTime ? (now - lastTime) / 1000 : 0.016)
    lastTime = now

    // Changement de partie sur la même carte : la partie quittée est figée sans le héros (il est
    // en train de passer le bord), puis elle glisse hors de l'écran pendant que la nouvelle entre.
    const part = scene.part ?? 0
    const moved = view.mapId === scene.mapId && view.part !== part
    if (view.mapId !== scene.mapId) slide = null
    if (view.mapId !== scene.mapId || moved) {
      // d'autres cases : les pièges qu'on y voit n'ont pas de transition en cours
      trapFx.clear()
      rocks.clear()
      flights.clear()
      works.clear()
      blasts.clear()
      blastsSeen = null
      collapses.length = 0
      bounces.length = 0
      gearFx.clear()
      gearFxSeen = null
      wakes.clear()
      puffs.length = 0
      shake = null
    }
    if (moved) {
      slide = null
      if (lastScene && lastScene.cells.length === cols * rows && !scene.reducedMotion) {
        drawScene(lastScene, now, 0, false, false)
        if (shot.width !== canvas.width || shot.height !== canvas.height) {
          shot.width = canvas.width
          shot.height = canvas.height
        }
        shotCtx.drawImage(canvas, 0, 0)
        slide = { start: now, dir: part > view.part ? 1 : -1 }
        // (l'image figée a noté les ressources et les explosions de la partie quittée : la nouvelle repart de zéro)
        works.clear()
        blasts.clear()
        blastsSeen = null
        collapses.length = 0
        bounces.length = 0
        gearFx.clear()
        gearFxSeen = null
        wakes.clear()
        puffs.length = 0
      }
      dust.length = 0
      embers.length = 0
      flashes.clear()
    }
    view.mapId = scene.mapId
    view.part = part

    syncHero(scene, now)
    if (slide && slide.start === now && scene.player.x === (slide.dir > 0 ? 0 : cols - 1)) {
      // il entre par le bord qu'il vient de franchir
      hero.fromX = scene.player.x - slide.dir
      hero.x = hero.fromX
      hero.start = now
    }

    // un mur qui s'abat secoue l'écran un instant
    let jolt = null
    if (shake && !slide && !scene.reducedMotion) {
      const t = (now - shake.start) / SHAKE_MS
      if (t >= 1) shake = null
      else if (t >= 0) {
        const fade = (1 - t) * shake.power
        jolt = { x: Math.round(Math.sin(now / 17) * fade), y: Math.round(Math.cos(now / 13) * fade) }
      }
    }
    if (follow) {
      offset = cameraOffset(canvas.width, canvas.height, tile, hero)
      if (jolt) {
        offset.x += jolt.x
        offset.y += jolt.y
      }
      ctx.save()
      ctx.translate(offset.x, offset.y)
    } else if (jolt) {
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.save()
      ctx.translate(jolt.x, jolt.y)
    }
    drawScene(scene, now, dt, !slide, true)
    if (follow || jolt) ctx.restore()

    if (slide) {
      const t = clamp01((now - slide.start) / SLIDE_MS)
      const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2
      const width = canvas.width
      // bord de la nouvelle partie : part du bord de l'écran, finit à sa place
      const edge = Math.round((1 - eased) * width) * slide.dir
      if (stage.width !== width || stage.height !== canvas.height) {
        stage.width = width
        stage.height = canvas.height
      }
      stageCtx.drawImage(canvas, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(shot, edge - slide.dir * width, 0, width, canvas.height)
      ctx.drawImage(stage, edge, 0)
      // le héros par-dessus les deux : il n'est pas coupé au bord qu'il franchit
      const walker = []
      actorSprites(walker, { ...scene, enemies: [], allies: [] }, now, true, TORCHLIT)
      ctx.save()
      ctx.translate(edge, 0)
      drawSprites(walker, 1, true)
      ctx.restore()
      if (t >= 1) slide = null
    }
    drawVignette()
    lastScene = scene

    stats.frames += 1
    stats.frameMs += (performance.now() - started - stats.frameMs) * 0.1
  }

  return {
    resize,
    frame,
    stats,
    /** Case sous le pointeur (coordonnées CSS relatives au canvas). */
    cellAt(offsetX, offsetY, cssWidth, cssHeight) {
      if (!cols || !rows) return null
      return worldCell(offsetX * canvas.width / cssWidth, offsetY * canvas.height / cssHeight, offset, tile, cols, rows)
    },
    setHover(x, y, width, height) {
      pointer = x == null ? null : { x: x * canvas.width / width, y: y * canvas.height / height }
    },
    /** Position affichée du héros, en cases (pour ancrer une bulle de dialogue). */
    heroPosition: () => ({ x: hero.x, y: hero.y }),
    /** Vrai pendant le glissement d'une partie de carte à l'autre. */
    sliding: () => Boolean(slide),
  }
}
