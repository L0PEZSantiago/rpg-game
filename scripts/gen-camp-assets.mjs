/**
 * Les images du campement, dessinées pixel par pixel puis écrites en SVG pixel-art : la tente, la
 * forge, l'apothicaire, l'atelier d'artificier et la table d'enchantement (bâtis, avec leur artisan
 * au travail, et en ruine), la vieille malle et son icône, le feu de camp, la lisière de sapins, la
 * palissade et le sol, les artisans tels qu'on les croise sur la route (en cage, ou debout), et les
 * pierres de refonte.
 *
 *   node scripts/gen-camp-assets.mjs      (ou : npm run gen:camp)
 *
 * Sorties : assets/sprites/camp/*.svg — une planche par dessin, ses images côte à côte — et
 * assets/Icons/materials/reforge_stone_*.svg.
 * Ne jamais retoucher ces fichiers à la main : on change le dessin ici, et on relance.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = 'assets/sprites/camp'
const INK = '#1a0f08'

/** Un hasard qui se rejoue à l'identique : le même dessin à chaque lancement. */
function dice(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** Une feuille de pixels. Une couleur : '#rrggbb', ou '#rrggbbaa' pour une ombre ou une lueur. */
class Art {
  constructor(width, height) {
    this.w = width
    this.h = height
    this.g = Array.from({ length: height }, () => new Array(width).fill(null))
  }

  px(x, y, color) {
    x = Math.round(x)
    y = Math.round(y)
    if (color && x >= 0 && y >= 0 && x < this.w && y < this.h) this.g[y][x] = color
    return this
  }

  get(x, y) {
    return this.g[y]?.[x] ?? null
  }

  rect(x, y, width, height, color) {
    for (let j = 0; j < height; j += 1) for (let i = 0; i < width; i += 1) this.px(x + i, y + j, color)
    return this
  }

  erase(x, y, width = 1, height = 1) {
    for (let j = 0; j < height; j += 1) for (let i = 0; i < width; i += 1) if (this.g[y + j]?.[x + i] !== undefined) this.g[y + j][x + i] = null
    return this
  }

  /** Remplit, ligne par ligne, de `span(y)` = [x0, x1] avec `paint(x, y)`. */
  rows(y0, y1, span, paint) {
    for (let y = y0; y <= y1; y += 1) {
      const [x0, x1] = span(y)
      for (let x = Math.round(x0); x <= Math.round(x1); x += 1) this.px(x, y, typeof paint === 'function' ? paint(x, y) : paint)
    }
    return this
  }

  ellipse(cx, cy, rx, ry, color) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) this.px(x, y, color)
      }
    }
    return this
  }

  line(x0, y0, x1, y1, color) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let n = 0; n <= steps; n += 1) this.px(x0 + ((x1 - x0) * n) / steps, y0 + ((y1 - y0) * n) / steps, color)
    return this
  }

  /** Un liseré sombre autour de tout ce qui est dessiné (les ombres translucides n'en ont pas). */
  outline(color = INK) {
    const solid = (x, y) => {
      const value = this.get(x, y)
      return Boolean(value) && value.length === 7
    }
    const ring = []
    for (let y = 0; y < this.h; y += 1) {
      for (let x = 0; x < this.w; x += 1) {
        if (solid(x, y)) continue
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) ring.push([x, y])
      }
    }
    for (const [x, y] of ring) this.g[y][x] = color
    return this
  }

  /** Un morceau de la feuille, sur une feuille à sa taille. */
  crop(x, y, width, height) {
    const part = new Art(width, height)
    for (let j = 0; j < height; j += 1) for (let i = 0; i < width; i += 1) part.g[j][i] = this.get(x + i, y + j)
    return part
  }

  /** Pose une autre feuille par-dessus. */
  stamp(other, dx = 0, dy = 0) {
    for (let y = 0; y < other.h; y += 1) for (let x = 0; x < other.w; x += 1) if (other.g[y][x]) this.px(x + dx, y + dy, other.g[y][x])
    return this
  }
}

/** Écrit une planche : les images côte à côte, chaque suite de pixels de même couleur en un rectangle. */
function writeSheet(name, frames, { scale = 4, dir = OUT } = {}) {
  const { w, h } = frames[0]
  const rects = []
  frames.forEach((art, index) => {
    if (art.w !== w || art.h !== h) throw new Error(`${name} : images de tailles différentes`)
    for (let y = 0; y < h; y += 1) {
      let x = 0
      while (x < w) {
        const color = art.g[y][x]
        if (!color) {
          x += 1
          continue
        }
        let run = 1
        while (x + run < w && art.g[y][x + run] === color) run += 1
        const fill = color.length === 9 ? `fill="${color.slice(0, 7)}" fill-opacity="${(Number.parseInt(color.slice(7), 16) / 255).toFixed(2)}"` : `fill="${color}"`
        rects.push(`<rect x="${index * w + x}" y="${y}" width="${run}" height="1" ${fill}/>`)
        x += run
      }
    }
  })
  const total = w * frames.length
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${total * scale}" height="${h * scale}" viewBox="0 0 ${total} ${h}" shape-rendering="crispEdges">${rects.join('')}</svg>\n`
  const target = resolve(ROOT, dir, `${name}.svg`)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, svg)
  return { name, dir, frames: frames.length, width: w, height: h }
}

/* ───────── Couleurs ───────── */

const STONE = { l: '#a39c8f', m: '#7b756d', d: '#57524d', k: '#3a3634' }
const COLD = { l: '#85858d', m: '#65656e', d: '#484851', k: '#2e2e36' }
const WOOD = { l: '#c08a52', m: '#8f5f31', d: '#603c1d', k: '#3d2511' }
const OLD = { l: '#8d7a66', m: '#6a5a4b', d: '#493d33', k: '#2d2520' }
const IRON = { l: '#aab4bf', m: '#69737e', d: '#3b424b' }
const FIRE = { a: '#fff6b8', b: '#ffcf52', c: '#f3852c', d: '#bd3d1c' }
const LEAF = { l: '#8fd06a', m: '#4f9a48', d: '#2f6a37', k: '#1d4628' }
const SKIN = { l: '#f0c39a', d: '#c98f63' }
const SHADOW = '#00000055'

/* ───────── Briques de dessin ───────── */

/** L'ombre au sol d'un bâtiment. */
function groundShadow(art, cx = 32, rx = 29) {
  art.ellipse(cx, 51.5, rx, 3.2, SHADOW)
}

/** Un mur de pierres : des assises de quatre pixels, décalées une sur deux. `top(x)` : la première ligne du mur. */
function stoneWall(art, x0, x1, y1, top, tones, seed) {
  const random = dice(seed)
  const shade = new Map()
  for (let x = x0; x <= x1; x += 1) {
    for (let y = top(x); y <= y1; y += 1) {
      const course = Math.floor(y / 4)
      const offset = course % 2 ? 4 : 0
      const brick = `${course}:${Math.floor((x + offset) / 8)}`
      if (!shade.has(brick)) shade.set(brick, random())
      const joint = y % 4 === 3 || (x + offset) % 8 === 0
      const tone = shade.get(brick)
      art.px(x, y, joint ? tones.k : y % 4 === 0 && tone > 0.35 ? tones.l : tone < 0.22 ? tones.d : tones.m)
    }
  }
}

/** Des planches couchées, de `plank` pixels de haut. */
function planks(art, x, y, width, height, tones, plank = 4) {
  for (let j = 0; j < height; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const edge = j % plank === plank - 1
      art.px(x + i, y + j, edge ? tones.d : j % plank === 0 ? tones.l : tones.m)
    }
  }
}

/** Un poteau debout : clair à gauche, sombre à droite. */
function post(art, x, y0, y1, tones, width = 2) {
  for (let y = y0; y <= y1; y += 1) {
    for (let i = 0; i < width; i += 1) art.px(x + i, y, i === 0 ? tones.l : i === width - 1 ? tones.d : tones.m)
  }
}

/** Un tonneau debout, cerclé de fer. `mark` : une marque noire peinte dessus (la poudre). */
function barrel(art, x, y, { tones = WOOD, mark = false } = {}) {
  const width = 11
  const height = 15
  for (let j = 0; j < height; j += 1) {
    const inset = j === 0 || j === height - 1 ? 2 : j === 1 || j === height - 2 ? 1 : 0
    for (let i = inset; i < width - inset; i += 1) {
      const stave = i % 3 === 2
      art.px(x + i, y + j, i < 2 + inset ? tones.l : i >= width - 2 - inset ? tones.d : stave ? tones.d : tones.m)
    }
  }
  for (const band of [3, height - 4]) art.rect(x, y + band, width, 1, IRON.m).px(x + 1, y + band, IRON.l)
  art.rect(x + 2, y, width - 4, 1, tones.l)
  if (mark) {
    // une flamme noire : la poudre
    art.rect(x + 4, y + 6, 3, 3, INK).px(x + 5, y + 5, INK).px(x + 5, y + 6, FIRE.c)
  }
}

/**
 * Un petit personnage de face, dix pixels de large sur seize de haut.
 *   look : { hair, skin, top, bottom, hood, beard, apron, scarf, goggles }
 *   arms : 'down' (le long du corps) ou 'none' (dessinés à part)
 */
function person(art, x, y, look, arms = 'down') {
  const skin = look.skin ?? SKIN.l
  const hair = look.hood ?? look.hair
  art.rect(x + 2, y, 6, 1, hair).rect(x + 1, y + 1, 8, 1, hair)
  art.rect(x + 2, y + 2, 6, 4, skin).px(x + 1, y + 2, hair).px(x + 8, y + 2, hair)
  if (look.hood) art.px(x + 1, y + 3, hair).px(x + 8, y + 3, hair).px(x + 1, y + 4, hair).px(x + 8, y + 4, hair)
  art.px(x + 3, y + 3, INK).px(x + 6, y + 3, INK)
  art.px(x + 2, y + 5, SKIN.d).px(x + 7, y + 5, SKIN.d)
  if (look.goggles) art.rect(x + 2, y + 3, 6, 1, INK).px(x + 3, y + 3, look.goggles).px(x + 6, y + 3, look.goggles)
  if (look.beard) art.rect(x + 2, y + 4, 6, 2, look.beard).rect(x + 3, y + 6, 4, 1, look.beard).px(x + 4, y + 4, skin).px(x + 5, y + 4, skin)
  // épaules et torse
  art.rect(x + 1, y + 6, 8, 1, look.top).rect(x + 2, y + 7, 6, 5, look.top)
  if (look.beard) art.rect(x + 3, y + 6, 4, 1, look.beard)
  if (look.scarf) art.rect(x + 2, y + 6, 6, 1, look.scarf).px(x + 6, y + 7, look.scarf).px(x + 6, y + 8, look.scarf)
  if (look.apron) art.rect(x + 3, y + 8, 4, 4, look.apron).px(x + 3, y + 7, look.apron).px(x + 6, y + 7, look.apron)
  if (arms === 'down') {
    art.rect(x, y + 7, 2, 3, look.top).rect(x + 8, y + 7, 2, 3, look.top)
    art.rect(x, y + 10, 2, 1, skin).rect(x + 8, y + 10, 2, 1, skin)
  }
  // jambes (une robe tombe d'un seul tenant)
  if (look.dress) art.rect(x + 1, y + 12, 8, 3, look.dress).rect(x + 2, y + 15, 6, 1, look.dress)
  else art.rect(x + 2, y + 12, 3, 3, look.bottom).rect(x + 5, y + 12, 3, 3, look.bottom).px(x + 4, y + 13, INK).px(x + 4, y + 14, INK).rect(x + 2, y + 15, 3, 1, INK).rect(x + 5, y + 15, 3, 1, INK)
}

/** Des flammes : une colonne par pixel de large, plus haute au centre, qui danse d'une image à l'autre. */
function flames(art, x0, x1, base, peak, frame, seed) {
  const centre = (x0 + x1) / 2
  const half = (x1 - x0) / 2
  for (let x = x0; x <= x1; x += 1) {
    const random = dice(seed + x * 31 + frame * 977)
    const shape = 1 - ((x - centre) / (half + 0.5)) ** 2
    const height = Math.max(1, Math.round(peak * shape * (0.62 + random() * 0.5)))
    for (let k = 0; k < height; k += 1) {
      const up = k / Math.max(1, peak)
      const side = Math.abs(x - centre) / (half + 0.5)
      const heat = up * 0.85 + side * 0.75
      art.px(x, base - k, heat < 0.32 ? FIRE.a : heat < 0.62 ? FIRE.b : heat < 0.92 ? FIRE.c : FIRE.d)
    }
  }
}

/** Une touffe d'herbe folle de `height` pixels, plantée en (x, y). */
function weed(art, x, y, height, random) {
  for (let k = 0; k < height; k += 1) art.px(x + (k > 1 && random() < 0.4 ? 1 : 0), y - k, k === height - 1 ? LEAF.l : k % 2 ? LEAF.m : LEAF.d)
  if (height > 2) art.px(x - 1, y - 1, LEAF.d).px(x + 1, y - 2, LEAF.m)
}

/* ───────── Le feu de camp ───────── */

function campfire(frame) {
  const art = new Art(32, 32)
  art.ellipse(16, 27, 13, 3.4, SHADOW)
  // les pierres du fond, les bûches, puis les pierres de devant
  for (const [x, y] of [[8, 21], [13, 20], [19, 20], [23, 21]]) art.rect(x, y, 3, 2, STONE.d).px(x, y, STONE.m)
  art.line(7, 26, 22, 21, WOOD.d).line(7, 25, 22, 20, WOOD.m).line(9, 21, 25, 26, WOOD.d).line(9, 20, 25, 25, WOOD.l)
  art.rect(6, 25, 2, 2, WOOD.l).rect(24, 25, 2, 2, WOOD.l)
  flames(art, 9, 22, 24, 17, frame, 7)
  // le cœur, plus clair, qui bat
  flames(art, 13, 18, 24, 7 + (frame % 2), frame + 3, 19)
  const random = dice(100 + frame * 13)
  for (let n = 0; n < 3; n += 1) art.px(10 + Math.floor(random() * 12), 3 + Math.floor(random() * 6), n === 0 ? FIRE.a : FIRE.c)
  for (const [x, y, wide] of [[4, 25, 4], [8, 27, 4], [13, 28, 5], [19, 27, 4], [24, 25, 4]]) {
    art.rect(x, y, wide, 3, STONE.m).rect(x, y, wide, 1, STONE.l).rect(x, y + 2, wide, 1, STONE.d)
  }
  art.px(10, 26, FIRE.c).px(21, 26, FIRE.c).px(15, 27, FIRE.b)
  return art.outline()
}

/* ───────── La tente ───────── */

function tent(frame) {
  const art = new Art(64, 56)
  groundShadow(art, 31, 29)
  const canvas = { l: '#eadcb6', m: '#cdbb90', d: '#a69368', band: '#a8432e', bandD: '#7c2f20' }
  const apex = { x: 30, y: 11 }
  art.rows(apex.y, 50, (y) => [apex.x - ((y - apex.y) * 26) / 39, apex.x + ((y - apex.y) * 26) / 39], (x, y) => {
    const left = x < apex.x
    if (y >= 43 && y <= 45) return left ? canvas.band : canvas.bandD
    // les coutures, qui suivent la pente
    const slope = Math.abs(x - apex.x) / Math.max(1, y - apex.y)
    if (Math.abs(slope - 0.36) < 0.03) return canvas.d
    return left ? (y % 9 === 0 ? canvas.m : canvas.l) : y % 9 === 0 ? canvas.d : canvas.m
  })
  // l'entrée, un pan relevé
  art.rows(25, 50, (y) => [apex.x - ((y - 25) * 8) / 25, apex.x + ((y - 25) * 8) / 25], (x, y) => (x < apex.x - ((y - 25) * 5) / 25 ? canvas.d : '#21140e'))
  art.line(apex.x, 25, apex.x - 8, 50, canvas.l)
  // lueur d'une lampe à l'intérieur
  art.rect(apex.x + 1, 44 - (frame % 2), 3, 3 + (frame % 2), '#f3852c88').px(apex.x + 2, 45, FIRE.b)
  // le mât et son fanion, qui flotte
  post(art, apex.x, 3, apex.y, WOOD, 2)
  const flag = ['#c9412e', '#e25a3c', '#8e2a1e']
  for (let i = 0; i < 9; i += 1) {
    const wave = Math.round(Math.sin((i + frame * 1.6) * 0.9) * 1.2)
    const height = Math.max(1, 5 - Math.floor(i / 2))
    for (let j = 0; j < height; j += 1) art.px(apex.x + 2 + i, 4 + wave + j + Math.floor((5 - height) / 2), j === 0 ? flag[1] : j === height - 1 ? flag[2] : flag[0])
  }
  // le paquetage : un sac et une couverture roulée
  art.rect(50, 42, 8, 9, WOOD.m).rect(50, 42, 8, 1, WOOD.l).rect(57, 43, 1, 8, WOOD.d).rect(52, 45, 4, 2, WOOD.d).px(53, 45, '#d6b25a')
  art.rect(47, 47, 6, 4, '#4f6fa8').rect(47, 47, 6, 1, '#7c9bd0').px(48, 48, '#2f4674').px(51, 49, '#2f4674')
  // une lanterne sur son piquet
  post(art, 3, 30, 50, WOOD, 2)
  art.rect(1, 25, 6, 1, IRON.d).rect(1, 31, 6, 1, IRON.d).rect(1, 26, 1, 5, IRON.m).rect(6, 26, 1, 5, IRON.m)
  art.rect(2, 26, 4, 5, frame % 2 ? FIRE.b : FIRE.a).px(3, 28, FIRE.c).px(4, 27 + (frame % 2), FIRE.c)
  return art.outline()
}

/* ───────── La forge ───────── */

const SMITH = { hair: '#5a3a22', beard: '#7a4e2a', top: '#8a8f98', apron: '#5b3a1e', bottom: '#3b3f4a' }

function forge(frame) {
  const art = new Art(64, 56)
  groundShadow(art)
  stoneWall(art, 5, 41, 50, () => 24, STONE, 3)
  art.rect(39, 24, 3, 27, STONE.d)
  // le toit de bardeaux
  art.rows(13, 24, (y) => [9 - (y - 13) * 0.6, 37 + (y - 13) * 0.75], (x, y) => (y === 13 ? WOOD.l : (x + (y % 2) * 2) % 4 === 0 ? WOOD.k : y % 2 ? WOOD.d : WOOD.m))
  art.rect(2, 24, 45, 1, WOOD.k)
  // la cheminée
  stoneWall(art, 29, 36, 15, () => 4, STONE, 9)
  art.rect(28, 3, 10, 2, STONE.d).rect(28, 3, 10, 1, STONE.l)
  // l'âtre, sous son arc
  art.rows(31, 50, (y) => (y === 31 ? [14, 25] : y === 32 ? [12, 27] : [11, 28]), '#1c110d')
  for (let x = 10; x <= 29; x += 1) if (!art.get(x, 30) || x > 12) art.px(x, x < 13 || x > 26 ? 31 : 30, STONE.l)
  art.rect(10, 32, 1, 19, STONE.l).rect(29, 32, 1, 19, STONE.d)
  art.rect(12, 47, 16, 4, '#3a1c12').rect(13, 46, 14, 1, FIRE.d)
  flames(art, 13, 26, 47, 10, frame, 41)
  art.rect(11, 33, 18, 2, '#f3852c33')
  // des pinces au mur
  art.rect(34, 28, 1, 8, IRON.d).rect(36, 28, 1, 8, IRON.d).px(35, 31, IRON.m)
  // le forgeron, le bras qui frappe
  person(art, 37, 34, SMITH, 'none')
  art.rect(37, 41, 2, 3, SMITH.top).rect(37, 44, 2, 1, SKIN.l)
  const swing = [[49, 33, 49, 29], [50, 37, 52, 33], [51, 40, 53, 37], [50, 37, 52, 33]][frame % 4]
  art.line(46, 41, swing[0], swing[1], SMITH.top).px(swing[0], swing[1], SKIN.l)
  art.line(swing[0], swing[1], swing[2], swing[3] + 2, WOOD.m).rect(swing[2] - 1, swing[3], 4, 3, IRON.m).rect(swing[2] - 1, swing[3], 4, 1, IRON.l)
  // l'enclume sur son billot
  art.rect(48, 45, 10, 6, WOOD.m).rect(48, 45, 10, 1, WOOD.l).rect(57, 46, 1, 5, WOOD.d).px(51, 48, WOOD.d).px(54, 47, WOOD.d)
  art.rect(46, 40, 14, 2, IRON.m).rect(46, 40, 14, 1, IRON.l).rect(44, 41, 2, 1, IRON.m).rect(50, 42, 7, 2, IRON.d).rect(48, 44, 11, 1, IRON.m)
  if (frame % 4 === 2) {
    // le fer rougi et les étincelles du coup
    art.rect(51, 39, 4, 1, FIRE.b)
    for (const [x, y] of [[49, 36], [57, 37], [47, 38], [58, 35], [55, 34]]) art.px(x, y, FIRE.a)
  } else {
    art.rect(51, 39, 4, 1, FIRE.c)
  }
  return art.outline()
}

function forgeRuin() {
  const art = new Art(64, 56)
  groundShadow(art)
  const random = dice(77)
  // des murs écroulés : une brèche au milieu, des crêtes inégales
  const crest = []
  for (let x = 5; x <= 41; x += 1) {
    const gap = x > 17 && x < 30
    const base = gap ? 43 : x < 18 ? 27 + Math.floor((x - 5) / 4) * 2 : 30 + Math.floor((41 - x) / 3)
    crest[x] = base + (Math.floor(x / 2) % 2 ? 0 : 2) + (random() < 0.3 ? 1 : 0)
  }
  stoneWall(art, 5, 41, 50, (x) => crest[x], COLD, 3)
  art.rect(39, 32, 3, 19, COLD.d)
  // l'âtre froid
  art.rows(40, 50, (y) => (y === 40 ? [22, 26] : [20, 28]), '#15110f')
  art.rect(21, 48, 7, 2, '#4a4a50').px(23, 47, '#6b6b72').px(26, 48, '#6b6b72')
  // la cheminée, cassée à mi-hauteur
  stoneWall(art, 29, 36, 31, (x) => 19 + ((x * 7) % 5), COLD, 9)
  // une poutre tombée, des pierres éboulées
  art.line(8, 49, 30, 37, OLD.d).line(8, 48, 30, 36, OLD.m).line(9, 47, 29, 36, OLD.l)
  for (const [x, y, wide] of [[44, 47, 5], [50, 45, 6], [55, 48, 4], [47, 49, 4], [1, 48, 4], [58, 46, 3]]) {
    art.rect(x, y, wide, 3, COLD.m).rect(x, y, wide, 1, COLD.l).rect(x, y + 2, wide, 1, COLD.d)
  }
  // une toile d'araignée dans l'angle, des herbes folles
  art.line(6, 28, 12, 34, '#c9c9d2aa').line(6, 33, 11, 28, '#c9c9d2aa').px(8, 31, '#e6e6ee')
  for (const [x, height] of [[3, 4], [14, 3], [33, 5], [43, 3], [52, 4], [61, 3], [24, 2]]) weed(art, x, 50, height, random)
  return art.outline()
}

/* ───────── L'apothicaire ───────── */

const HERBALIST = { hood: '#3f7a4a', hair: '#3f7a4a', top: '#5a9a58', dress: '#3f7a4a', scarf: '#d8c27a' }

function apothecary(frame) {
  const art = new Art(64, 56)
  groundShadow(art)
  const plaster = { l: '#e6d8b2', m: '#cdbc90', d: '#a8966a' }
  // le mur de torchis et ses colombages
  art.rect(7, 27, 34, 24, plaster.m)
  for (let y = 27; y <= 50; y += 1) for (let x = 7; x <= 40; x += 1) if ((x * 7 + y * 13) % 23 === 0) art.px(x, y, plaster.d)
  art.rect(7, 27, 34, 1, plaster.l)
  for (const x of [7, 23, 39]) post(art, x, 27, 50, WOOD, 2)
  art.rect(7, 27, 34, 2, WOOD.d).rect(7, 49, 34, 2, WOOD.d).line(25, 48, 38, 30, WOOD.m)
  // le comptoir : une fenêtre sur les fioles
  art.rect(10, 32, 12, 9, '#22150f').rect(10, 36, 12, 1, WOOD.d).rect(9, 41, 14, 2, WOOD.l).rect(9, 43, 14, 1, WOOD.d)
  const vials = ['#e25a5a', '#58a6e8', '#7be07a', '#c38cf0', '#f1c84a']
  vials.forEach((color, index) => art.rect(11 + index * 2, 34, 1, 2, color).px(11 + index * 2, 33, '#e9e4d6'))
  for (const [x, color] of [[11, vials[2]], [14, vials[4]], [17, vials[0]], [20, vials[1]]]) art.rect(x, 38, 2, 3, color).px(x, 37, '#e9e4d6')
  // le toit de chaume
  const straw = ['#e2c268', '#c49d44', '#96742c', '#6d531d']
  art.rows(12, 27, (y) => [14 - (y - 12) * 0.8, 33 + (y - 12) * 0.8], (x, y) => (y === 12 ? straw[3] : y >= 26 ? straw[2 + ((x + y) % 2)] : straw[(x * 3 + Math.floor(y / 3) * 5) % 3]))
  // des bouquets d'herbes qui sèchent sous l'avant-toit
  for (const [x, tall] of [[26, 5], [30, 6], [34, 4]]) {
    art.rect(x, 29, 1, 1, '#d8c27a')
    for (let k = 0; k < tall; k += 1) art.px(x - (k > 1 ? 1 : 0), 30 + k, LEAF.d).px(x, 30 + k, k % 2 ? LEAF.m : LEAF.l).px(x + (k > 1 ? 1 : 0), 30 + k, LEAF.m)
  }
  // un pot de simples devant la porte
  art.rect(1, 46, 5, 5, '#b0623a').rect(1, 46, 5, 1, '#d1855a').rect(5, 47, 1, 4, '#7d3f22')
  for (const [x, y] of [[2, 45], [3, 43], [4, 44], [1, 44], [3, 42]]) art.px(x, y, (x + y) % 2 ? LEAF.l : LEAF.m)
  // l'herboriste, qui remue son chaudron
  person(art, 36, 34, HERBALIST, 'none')
  art.rect(36, 41, 2, 3, HERBALIST.top).rect(36, 44, 2, 1, SKIN.l)
  const stir = [50, 52, 54, 52][frame % 4]
  art.line(45, 41, 47, 39, HERBALIST.top).px(48, 38, SKIN.l).line(48, 37, stir, 40, WOOD.l)
  // le chaudron sur son feu
  art.rows(40, 50, (y) => (y < 42 ? [47, 60] : y > 48 ? [49, 58] : [46, 61]), (x, y) => (x < 49 ? IRON.m : x > 58 ? '#22262c' : IRON.d))
  art.rect(46, 39, 16, 1, IRON.l).rect(47, 40, 14, 2, '#57c765').rect(48, 40, 12, 1, '#8cf08f')
  for (let n = 0; n < 3; n += 1) {
    const random = dice(frame * 17 + n * 5 + 2)
    art.px(49 + Math.floor(random() * 10), 40 + Math.floor(random() * 2), '#d9ffd6')
  }
  art.rect(48, 50, 2, 1, IRON.d).rect(58, 50, 2, 1, IRON.d)
  for (let x = 50; x <= 57; x += 1) art.px(x, 50, (x + frame) % 3 === 0 ? FIRE.a : (x + frame) % 3 === 1 ? FIRE.c : FIRE.b)
  // la vapeur, qui monte
  for (let n = 0; n < 4; n += 1) {
    const y = 36 - ((frame * 2 + n * 4) % 14)
    art.px(51 + ((n * 3 + frame) % 7) + (y % 2), y, y < 28 ? '#bff5c244' : '#bff5c299')
  }
  return art.outline()
}

function apothecaryRuin() {
  const art = new Art(64, 56)
  groundShadow(art)
  const random = dice(31)
  // deux poteaux de travers et une sablière tombée : tout ce qui reste de la cabane
  art.line(9, 50, 12, 30, OLD.m).line(10, 50, 13, 30, OLD.d).line(38, 50, 35, 34, OLD.m).line(39, 50, 36, 34, OLD.d)
  art.line(11, 32, 34, 41, OLD.l).line(11, 33, 34, 42, OLD.d)
  // un reste de clôture
  for (const x of [3, 18, 27, 45, 58]) post(art, x, 42 + (x % 3), 50, OLD, 2)
  art.line(3, 45, 19, 46, OLD.m).line(27, 47, 46, 45, OLD.m).line(46, 46, 58, 49, OLD.d)
  // le chaudron renversé
  art.ellipse(51, 46, 6, 4, COLD.d).ellipse(49, 46, 3, 3, '#17171c').rect(46, 49, 10, 1, COLD.k)
  // le jardin retourné à la friche : hautes herbes, fleurs et champignons
  for (let x = 1; x < 63; x += 2) weed(art, x + (random() < 0.5 ? 0 : 1), 50, 2 + Math.floor(random() * 7), random)
  for (const [x, y, color] of [[6, 41, '#e8e2f2'], [15, 43, '#c38cf0'], [23, 40, '#f1c84a'], [31, 44, '#e8e2f2'], [42, 42, '#c38cf0'], [57, 43, '#f1c84a']]) art.px(x, y, color).px(x, y + 1, LEAF.m)
  for (const x of [21, 34, 60]) art.rect(x, 48, 3, 1, '#c9412e').px(x + 1, 47, '#e25a3c').px(x + 1, 49, '#e9e4d6').px(x + 1, 50, '#e9e4d6')
  return art.outline()
}

/* ───────── L'atelier d'artificier ───────── */

const ARTIFICER = { hair: '#d8732a', top: '#6a4a8a', bottom: '#3b3f4a', scarf: '#c9412e', goggles: '#7fd0ee' }

function workshop(frame) {
  const art = new Art(64, 56)
  groundShadow(art)
  // l'appentis : deux poteaux, un toit de planches en pente
  post(art, 8, 20, 50, WOOD, 2)
  post(art, 44, 15, 50, WOOD, 2)
  art.rows(11, 22, (y) => [3, 50], (x, y) => {
    const top = 17 - (x - 3) * 0.13
    if (y < Math.round(top) || y > Math.round(top) + 4) return null
    return y === Math.round(top) ? WOOD.l : y === Math.round(top) + 4 ? WOOD.k : x % 6 === 0 ? WOOD.d : WOOD.m
  })
  // l'artificier, derrière son établi
  person(art, 22, 23, ARTIFICER, 'none')
  const reach = frame % 2
  art.line(22, 30, 20 - reach, 34, ARTIFICER.top).px(19 - reach, 35, SKIN.l).line(31, 30, 33 + reach, 34, ARTIFICER.top).px(34 + reach, 35, SKIN.l)
  // l'établi et ce qui traîne dessus
  art.rect(12, 36, 30, 3, WOOD.m).rect(12, 36, 30, 1, WOOD.l).rect(12, 38, 30, 1, WOOD.k)
  post(art, 13, 39, 50, WOOD, 2)
  post(art, 39, 39, 50, WOOD, 2)
  art.rect(15, 44, 24, 1, WOOD.d)
  // une bombe dont la mèche crépite
  art.ellipse(27, 33, 2.4, 2.4, '#24242a').px(26, 32, '#5a5a66').line(28, 31, 30, 29, '#b9a27a')
  art.px(30 + (frame % 2), 28 - (frame % 2), frame % 2 ? FIRE.a : FIRE.b).px(31, 29, FIRE.c)
  if (frame % 4 === 3) art.px(29, 27, FIRE.a).px(32, 27, FIRE.c).px(31, 26, '#ffffffaa')
  // une fiole, un maillet
  art.rect(16, 33, 2, 3, '#58a6e8').px(16, 32, '#e9e4d6').rect(36, 34, 4, 2, IRON.m).rect(37, 32, 1, 2, WOOD.l)
  // sous l'établi, une caisse de salpêtre
  art.rect(17, 45, 9, 6, WOOD.m).rect(17, 45, 9, 1, WOOD.l).rect(25, 46, 1, 5, WOOD.d)
  for (const [x, y] of [[18, 44], [20, 43], [22, 44], [24, 44], [21, 44]]) art.px(x, y, (x + y) % 2 ? '#f4f1e6' : '#cfd6dc')
  // les tonneaux de poudre
  barrel(art, 47, 36, { mark: true })
  barrel(art, 53, 38)
  return art.outline()
}

function workshopRuin() {
  const art = new Art(64, 56)
  groundShadow(art)
  const random = dice(53)
  // deux poteaux cassés, les planches du toit à terre
  post(art, 8, 34, 50, OLD, 2)
  art.px(8, 33, OLD.l).px(9, 32, OLD.d)
  post(art, 44, 41, 50, OLD, 2)
  art.line(40, 50, 60, 44, OLD.m).line(40, 49, 60, 43, OLD.l).line(42, 50, 61, 46, OLD.d)
  // l'établi, un pied cassé : le plateau penche
  art.line(12, 38, 40, 45, OLD.l).line(12, 39, 40, 46, OLD.m).line(12, 40, 40, 47, OLD.k)
  post(art, 13, 41, 50, OLD, 2)
  art.rect(37, 47, 2, 4, OLD.d)
  // un tonneau renversé, sa poudre répandue
  art.rows(42, 50, (y) => (y === 42 || y === 50 ? [22, 33] : [20, 35]), (x, y) => (y === 43 ? OLD.l : x % 4 === 0 ? IRON.d : y > 48 ? OLD.d : OLD.m))
  art.ellipse(20, 46, 2, 4, OLD.k)
  for (let n = 0; n < 9; n += 1) art.px(10 + Math.floor(random() * 9), 49 + Math.floor(random() * 2), '#24242a')
  for (const [x, height] of [[2, 4], [16, 2], [30, 3], [47, 5], [55, 3], [61, 4], [36, 2]]) weed(art, x, 50, height, random)
  return art.outline()
}

/* ───────── La table d'enchantement ───────── */

const ENCHANTER = { hair: '#e6e0f2', top: '#5a3fa0', dress: '#3d2a78', scarf: '#e9c46a' }
const ARCANE = { a: '#fff6ff', l: '#e9dcff', m: '#b98cff', d: '#6a3bb8', k: '#3f2177', dull: '#4a4a55' }

/** Un cristal taillé, pointe en haut et en bas, centré en (cx, cy). */
function crystal(art, cx, cy, tones) {
  const halves = [0, 1, 2, 2, 2, 2, 1, 0]
  halves.forEach((half, row) => {
    for (let dx = -half; dx <= half; dx += 1) art.px(cx + dx, cy - 4 + row, dx < 0 ? tones.l : dx === 0 ? (row < 3 ? tones.a : tones.m) : tones.d)
  })
}

/** Un menhir gravé de trois runes ; `lit` : laquelle brille (−1 : aucune, elles sont éteintes). */
function runeStone(art, x, top, bottom, seed, lit) {
  stoneWall(art, x, x + 6, bottom, (column) => top + (column === x || column === x + 6 ? 3 : column === x + 1 || column === x + 5 ? 1 : 0), COLD, seed)
  const glyphs = [[[0, 0], [1, 1], [0, 2], [2, 0]], [[1, 0], [1, 1], [1, 2], [0, 1], [2, 1]], [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]]
  glyphs.forEach((glyph, index) => {
    const color = lit < 0 ? ARCANE.dull : index === lit ? ARCANE.l : ARCANE.d
    for (const [dx, dy] of glyph) art.px(x + 2 + dx, top + 6 + index * 7 + dy, color)
  })
}

function enchanting(frame) {
  const art = new Art(64, 56)
  groundShadow(art)
  // le socle : une dalle ronde, des runes gravées sur sa tranche, qui s'allument tour à tour
  art.rect(6, 46, 52, 5, STONE.m).rect(6, 46, 52, 1, STONE.l).rect(6, 50, 52, 1, STONE.d)
  for (const x of [18, 31, 44]) art.rect(x, 47, 1, 3, STONE.k)
  for (let n = 0; n < 8; n += 1) art.px(9 + n * 6, 48, (n + frame) % 4 === 0 ? ARCANE.l : ARCANE.d)
  // deux menhirs gravés, une tenture tendue de l'un à l'autre, et derrière, un fond de nuit piqué d'étoiles
  const night = dice(83)
  for (let x = 13; x <= 50; x += 1) {
    const sag = Math.round(19 + 5 * (1 - ((x - 31.5) / 19.5) ** 2))
    for (let y = sag; y <= 45; y += 1) art.px(x, y, night() < 0.035 ? '#8f7fd0' : y > 42 ? '#171029' : '#1f1736')
  }
  runeStone(art, 7, 17, 45, 61, frame % 3)
  runeStone(art, 50, 17, 45, 67, (frame + 1) % 3)
  for (let x = 12; x <= 51; x += 1) {
    const sag = Math.round(19 + 5 * (1 - ((x - 31.5) / 19.5) ** 2))
    art.px(x, sag - 2, '#7b5cc4').px(x, sag - 1, '#5a3fa0').px(x, sag, x % 4 === 0 ? '#e9c46a' : '#3d2a78')
    if (x % 8 === 3) art.px(x, sag + 1, '#e9c46a').px(x, sag + 2, '#b98f3c')
  }
  // l'enchanteresse, derrière sa table, une main tendue vers le cristal
  person(art, 16, 24, ENCHANTER, 'none')
  const bob = [0, -1, 0, 1][frame % 4]
  art.rect(16, 31, 2, 3, ENCHANTER.top).rect(16, 34, 2, 1, SKIN.l)
  art.line(25, 31, 29, 29 + bob, ENCHANTER.top).px(30, 28 + bob, SKIN.l)
  // la table : une nappe violette galonnée d'or
  art.rect(24, 38, 28, 3, ENCHANTER.dress).rect(24, 38, 28, 1, '#5a3fa0').rect(24, 40, 28, 1, '#e9c46a')
  for (let x = 25; x <= 50; x += 3) art.px(x, 41, '#e9c46a')
  post(art, 26, 41, 45, WOOD, 2)
  post(art, 48, 41, 45, WOOD, 2)
  // un grimoire ouvert, une bougie
  art.rect(26, 36, 7, 2, '#e9e4d6').rect(26, 37, 7, 1, '#7c2f20').px(29, 36, '#b9a27a').px(27, 36, ARCANE.d).px(31, 36, ARCANE.d)
  art.rect(48, 34, 2, 4, '#e9e4d6').px(49, 34, '#cfc8b4').px(48 + (frame % 2), 32, FIRE.c).px(48, 33, frame % 2 ? FIRE.a : FIRE.b)
  // le cercle de runes sur la nappe, et le cristal qui flotte au-dessus dans son halo
  for (let n = 0; n < 5; n += 1) art.px(36 + n * 2, 38, (n + frame) % 2 ? ARCANE.l : ARCANE.m)
  art.ellipse(40, 29 + bob, 5 + (frame % 2), 6 + (frame % 2), '#4a3590')
  art.ellipse(40, 29 + bob, 3.4, 4.6, '#7b5cc4')
  crystal(art, 40, 29 + bob, ARCANE)
  // trois étincelles tournent autour de lui
  for (let k = 0; k < 3; k += 1) {
    const angle = (frame / 4 + k / 3) * Math.PI * 2
    art.px(40 + Math.cos(angle) * 8, 29 + Math.sin(angle) * 5, k === 0 ? ARCANE.a : ARCANE.l)
  }
  return art.outline()
}

/** Avant l'enchanteresse : un socle nu, un menhir debout aux runes éteintes, l'autre couché dans l'herbe. */
function enchantingRuin() {
  const art = new Art(64, 56)
  groundShadow(art)
  const random = dice(71)
  art.rect(6, 46, 52, 5, OLD.m).rect(6, 46, 52, 1, OLD.l).rect(6, 50, 52, 1, OLD.d)
  for (const x of [18, 31, 44]) art.rect(x, 47, 1, 3, OLD.k)
  for (let n = 0; n < 8; n += 1) art.px(9 + n * 6, 48, ARCANE.dull)
  // une fissure en travers de la dalle
  art.line(27, 46, 30, 48, OLD.k).line(30, 48, 29, 50, OLD.k)
  runeStone(art, 7, 24, 45, 61, -1)
  // l'autre menhir, tombé : couché sur la dalle
  art.rows(40, 45, (y) => (y === 40 || y === 45 ? [36, 55] : [34, 57]), (x, y) => (y === 40 ? COLD.l : y === 45 ? COLD.k : (x + y) % 7 === 0 ? COLD.d : COLD.m))
  for (const x of [40, 46, 52]) art.px(x, 42, ARCANE.dull).px(x + 1, 43, ARCANE.dull)
  // un bout de tenture déchirée, encore accroché
  art.line(13, 26, 18, 31, '#4d3d78').line(13, 27, 17, 31, '#3a2d5c').px(18, 32, '#8f7a4c')
  // un bougeoir renversé
  art.rect(24, 44, 4, 2, IRON.d).px(28, 45, '#cfc8b4').px(29, 45, '#cfc8b4')
  for (const [x, height] of [[2, 4], [15, 3], [22, 2], [33, 4], [47, 2], [60, 4]]) weed(art, x, 50, height, random)
  for (const [x, y] of [[9, 23], [12, 22], [44, 39], [50, 39]]) art.px(x, y, LEAF.m).px(x + 1, y, LEAF.d)
  return art.outline()
}

/* ───────── La vieille malle (l'ancien coffre commun) ───────── */

function trunk(frame) {
  const art = new Art(32, 28)
  art.ellipse(16, 25, 13.5, 2.2, SHADOW)
  // la caisse, puis le couvercle bombé : du vieux bois
  planks(art, 4, 14, 24, 11, OLD, 4)
  art.rows(8, 13, (y) => (y === 8 ? [7, 24] : y === 9 ? [5, 26] : [4, 27]), (x, y) => (y === 8 ? OLD.l : y === 13 ? OLD.k : y === 11 ? OLD.d : y < 11 ? OLD.l : OLD.m))
  // les ferrures, ternies, et une serrure qui ne ferme plus
  for (const x of [4, 15, 26]) {
    for (let y = 8; y <= 24; y += 1) if (art.get(x, y)) art.rect(x, y, 2, 1, IRON.d).px(x, y, IRON.m)
  }
  art.rect(4, 13, 24, 1, IRON.d)
  art.rect(14, 12, 4, 5, '#9a7222').rect(14, 12, 4, 1, '#d9a93c').px(15, 14, INK).px(16, 14, INK).px(15, 15, INK)
  // une toile d'araignée dans un coin, une touffe d'herbe au pied
  art.line(4, 8, 0, 5, '#e9e4d6aa').line(1, 8, 3, 5, '#e9e4d6aa').line(0, 7, 4, 6, '#e9e4d6aa')
  const random = dice(29)
  for (const [x, height] of [[1, 3], [29, 3], [22, 2]]) weed(art, x, 25, height, random)
  // un reflet court encore sur le fer du couvercle
  const glint = 7 + (frame % 4) * 5
  if (art.get(glint, 10)) art.px(glint, 10, '#fff6d8').px(glint + 1, 9, '#fff6d8')
  // un papillon de nuit tourne au-dessus
  const moth = [[22, 3], [24, 4], [22, 5], [20, 4]][frame % 4]
  art.px(moth[0], moth[1], '#e9e4d6').px(moth[0] + (frame % 2 ? 1 : -1), moth[1] - 1, '#b9b2a0')
  return art.outline()
}

/* ───────── Les pierres de refonte ─────────
   Un galet taillé à la couleur de sa rareté, une rune gravée qui luit : un trait de plus par rareté. */

const STONE_TONES = {
  epic: { l: '#d5b8ff', m: '#a468ff', d: '#6a3bb8', k: '#3f2177' },
  legendary: { l: '#ffe0a0', m: '#ffb347', d: '#c47a1c', k: '#7d4a0c' },
  mythic: { l: '#ffb3c8', m: '#ff5d86', d: '#b92f58', k: '#6f1733' },
  unique: { l: '#ffc27a', m: '#ff6a12', d: '#b83c06', k: '#6b2003' },
}
const STONE_RUNES = {
  // un trait et son crochet
  epic: [[8, 4], [8, 5], [8, 6], [8, 7], [8, 8], [8, 9], [9, 5], [10, 6]],
  // deux traits reliés
  legendary: [[7, 4], [7, 5], [7, 6], [7, 7], [7, 8], [7, 9], [10, 4], [10, 5], [10, 6], [10, 7], [10, 8], [10, 9], [8, 6], [9, 7]],
  // un losange
  mythic: [[8, 3], [9, 3], [7, 4], [10, 4], [6, 5], [11, 5], [6, 6], [11, 6], [6, 7], [11, 7], [7, 8], [10, 8], [8, 9], [9, 9], [8, 10], [9, 10]],
  // un œil de braise : le losange, son cœur, ses rayons
  unique: [[8, 3], [9, 3], [7, 4], [10, 4], [6, 5], [11, 5], [6, 6], [11, 6], [6, 7], [11, 7], [7, 8], [10, 8], [8, 9], [9, 9], [8, 6], [9, 6], [8, 5], [9, 7], [4, 6], [13, 6], [8, 11], [9, 1]],
}

function reforgeStone(rarity) {
  const art = new Art(18, 14)
  const tones = STONE_TONES[rarity]
  const spans = { 2: [6, 11], 3: [4, 13], 4: [3, 14], 5: [2, 15], 6: [2, 15], 7: [2, 15], 8: [2, 15], 9: [3, 14], 10: [4, 13], 11: [6, 11] }
  art.rows(2, 11, (y) => spans[y], (x, y) => {
    // (la lumière vient d'en haut à gauche : trois facettes)
    const slope = x + y * 1.4
    return slope < 11 ? tones.l : slope < 21 ? tones.m : tones.d
  })
  art.rows(10, 11, (y) => spans[y], tones.k)
  for (const [x, y] of STONE_RUNES[rarity]) art.px(x, y, '#fff6d8')
  art.outline()
  // deux éclats, hors du galet
  art.px(15, 1, '#fff6d8').px(16, 2, tones.l).px(1, 11, tones.l)
  return art
}

/* ───────── Le décor : sapins, palissade, sol ───────── */

function treeline() {
  const art = new Art(96, 44)
  const pine = (cx, top, height, tones) => {
    for (const shift of [-96, 0, 96]) {
      for (let k = 0; k < height; k += 1) {
        // trois étages qui s'élargissent puis se resserrent
        const tier = (k % Math.ceil(height / 3)) / Math.ceil(height / 3)
        const half = 1 + Math.floor((k / height) * 7 + tier * 4)
        for (let dx = -half; dx <= half; dx += 1) art.px(cx + shift + dx, top + k, dx < -half / 3 ? tones[0] : dx > half / 2 ? tones[2] : tones[1])
      }
    }
  }
  const far = ['#1b2b33', '#15222a', '#0f1a21']
  const near = ['#27463a', '#1c352c', '#13261f']
  for (const [cx, top, height] of [[6, 12, 32], [22, 6, 38], [39, 14, 30], [54, 8, 36], [70, 13, 31], [86, 5, 39]]) pine(cx, top, height, far)
  for (const [cx, top, height] of [[13, 20, 24], [31, 17, 27], [47, 22, 22], [63, 18, 26], [79, 21, 23], [94, 19, 25]]) pine(cx, top, height, near)
  return art
}

function palisade() {
  const art = new Art(16, 26)
  for (const x0 of [0, 8]) {
    const tall = x0 ? 2 : 0
    for (let y = tall; y < 26; y += 1) {
      const point = y - tall
      const inset = point < 3 ? 3 - point : 0
      for (let i = inset; i < 7 - inset; i += 1) art.px(x0 + i, y, i <= inset + 1 ? '#7a5632' : i >= 5 - inset ? '#3a2614' : '#5b3d20')
    }
    art.px(x0 + 3, tall + 8, '#3a2614').px(x0 + 2, tall + 15, '#3a2614')
  }
  art.rect(0, 11, 16, 2, '#c9b07a').rect(0, 12, 16, 1, '#8f7a4c').rect(0, 20, 16, 2, '#c9b07a').rect(0, 21, 16, 1, '#8f7a4c')
  for (let y = 0; y < 26; y += 1) if (!art.get(7, y)) art.px(7, y, y > 3 ? '#1c120a' : null)
  for (let y = 0; y < 26; y += 1) if (!art.get(15, y)) art.px(15, y, y > 5 ? '#1c120a' : null)
  return art
}

function ground() {
  const art = new Art(48, 48)
  const random = dice(5)
  for (let n = 0; n < 26; n += 1) {
    const x = Math.floor(random() * 46)
    const y = Math.floor(random() * 46) + 1
    const kind = random()
    if (kind < 0.55) art.px(x, y, '#3f5f3a').px(x + 1, y - 1, '#52794a').px(x + 1, y, '#2c4a2e')
    else if (kind < 0.8) art.rect(x, y, 2, 1, '#6b6557').px(x, y, '#8a8372')
    else art.px(x, y, '#2a3d2a').px(x + 1, y, '#2a3d2a')
  }
  return art
}

/* ───────── Les artisans sur la route ─────────
   Une case de carte fait 24 pixels : l'artisan y tient debout, de face. */

/** Le corps d'un artisan, sur sa propre feuille (10 × 16). */
function body(look, arms = 'down') {
  const art = new Art(10, 16)
  person(art, 0, 0, look, arms)
  return art
}

/** Pose un corps en (x, y) ; `dip` : il respire, le buste descend d'un pixel sans que les pieds bougent. */
function stand(art, figure, x, y, dip) {
  if (!dip) return art.stamp(figure, x, y)
  return art.stamp(figure.crop(0, 0, 10, 13), x, y + 1).stamp(figure.crop(0, 14, 10, 2), x, y + 14)
}

/** Un artisan libre, qui attend sur la carte : il respire, et la mèche de sa bombe crépite. */
function artisanIdle(look, frame) {
  const art = new Art(24, 24)
  const dip = frame === 1 || frame === 2
  art.ellipse(12, 22.4, 6, 1.3, SHADOW)
  stand(art, body(look), 7, 6, dip)
  if (look.goggles && frame === 2) art.px(10, 10, '#ffffff')
  // une bombe dans la main droite
  const hand = 16 + (dip ? 1 : 0)
  art.rect(17, hand, 3, 3, '#2b2d38').px(17, hand, '#4a4d5c').px(18, hand - 1, '#6a5a4b')
  art.px(19 - (frame % 2), hand - 2, frame % 2 ? FIRE.b : FIRE.c)
  if (frame === 3) art.px(20, hand - 3, FIRE.a)
  return art.outline()
}

/** Un artisan en cage : il tient les barreaux et les secoue. */
function artisanCaged(look, frame) {
  const art = new Art(24, 24)
  art.ellipse(12, 22.6, 10, 1.3, SHADOW)
  // le fond de la cage, sombre : l'artisan s'y détache
  art.rect(4, 4, 16, 16, '#17151d')
  stand(art, body(look, 'none'), 7, 5 + (frame === 2 ? 1 : 0), false)
  // le socle, le chapeau, l'anneau
  art.rect(3, 20, 18, 2, IRON.d).rect(3, 20, 18, 1, IRON.m)
  art.rect(3, 2, 18, 2, IRON.m).rect(3, 2, 18, 1, IRON.l)
  art.rect(10, 0, 4, 2, IRON.d).px(11, 1, IRON.l).px(12, 1, IRON.l)
  // les barreaux
  for (const x of [4, 8, 12, 16, 19]) art.rect(x, 4, 1, 16, x === 12 ? IRON.m : IRON.l).px(x, 4, IRON.d)
  // les mains sur les barreaux : elles montent et descendent
  const grip = 13 - (frame % 2)
  const skin = look.skin ?? SKIN.l
  art.px(8, grip, skin).px(16, grip, skin).px(8, grip + 1, look.top).px(16, grip + 1, look.top)
  art.px(9, grip + 1, look.top).px(15, grip + 1, look.top)
  return art.outline()
}

/**
 * Le cercle de runes de la table d'enchantement, en blanc : l'écran le teinte à la couleur de la
 * pierre (c'est un masque) et le fait tourner. Huit runes sur le pourtour, un cercle pointillé dedans.
 */
function runeRing() {
  const art = new Art(48, 48)
  const white = '#ffffff'
  const glyphs = [
    [[0, -2], [0, -1], [0, 0], [0, 1], [0, 2], [1, -1], [2, 0]],
    [[-1, -2], [-1, -1], [-1, 0], [-1, 1], [-1, 2], [1, -2], [1, -1], [1, 0], [1, 1], [1, 2], [0, 0]],
    [[0, -2], [-1, -1], [1, -1], [-2, 0], [2, 0], [-1, 1], [1, 1], [0, 2]],
    [[-1, -2], [0, -2], [1, -2], [0, -1], [0, 0], [0, 1], [-1, 2], [0, 2], [1, 2]],
    [[-2, -2], [-1, -1], [0, 0], [1, 1], [2, 2], [2, -2], [1, -1], [-1, 1], [-2, 2]],
    [[0, -2], [0, -1], [0, 0], [0, 1], [0, 2], [-1, 0], [-2, 1], [1, 0], [2, 1]],
    [[-1, -2], [0, -2], [1, -2], [-1, -1], [-1, 0], [0, 0], [1, 0], [1, 1], [-1, 2], [0, 2], [1, 2]],
    [[0, -2], [-1, -1], [1, -1], [0, 0], [0, 1], [0, 2]],
  ]
  glyphs.forEach((glyph, index) => {
    const angle = (index / glyphs.length) * Math.PI * 2 - Math.PI / 2
    const cx = 23.5 + Math.cos(angle) * 19.5
    const cy = 23.5 + Math.sin(angle) * 19.5
    for (const [dx, dy] of glyph) art.px(cx + dx, cy + dy, white)
  })
  // entre deux runes, un point ; et le cercle intérieur, en pointillés
  for (let n = 0; n < glyphs.length; n += 1) {
    const angle = ((n + 0.5) / glyphs.length) * Math.PI * 2 - Math.PI / 2
    art.px(23.5 + Math.cos(angle) * 19.5, 23.5 + Math.sin(angle) * 19.5, white)
  }
  for (let n = 0; n < 40; n += 1) {
    if (n % 2) continue
    const angle = (n / 40) * Math.PI * 2
    art.px(23.5 + Math.cos(angle) * 13.5, 23.5 + Math.sin(angle) * 13.5, white)
  }
  return art
}

/** L'enchanteresse sur la route : son bâton à la main, et dans l'autre un cristal éteint qui ne luit plus que par instants. */
function enchanterIdle(frame) {
  const art = new Art(24, 24)
  const dip = frame === 1 || frame === 2
  art.ellipse(12, 22.4, 6, 1.3, SHADOW)
  // le bâton, coiffé d'un croissant
  art.rect(4, 5, 1, 17, WOOD.m).px(4, 5, WOOD.l).px(3, 3, '#e9c46a').px(3, 4, '#e9c46a').px(4, 2, '#e9c46a').px(5, 2, '#e9c46a').px(6, 3, '#b98f3c')
  stand(art, body(ENCHANTER), 7, 6, dip)
  // le cristal dans la main droite : terne, une lueur de temps en temps
  const hand = 15 + (dip ? 1 : 0)
  const alive = frame === 3
  crystal(art, 19, hand, alive ? ARCANE : { a: '#8d8d99', l: '#77778a', m: '#5c5c6c', d: '#44444f' })
  if (alive) art.px(21, hand - 4, ARCANE.a).px(17, hand - 5, ARCANE.l)
  return art.outline()
}

/* ───────── Écriture ───────── */

const sheets = [
  writeSheet('fire', [0, 1, 2, 3, 4, 5].map(campfire)),
  writeSheet('tent', [0, 1, 2, 3].map(tent)),
  writeSheet('forge', [0, 1, 2, 3].map(forge)),
  writeSheet('forge_ruin', [forgeRuin()]),
  writeSheet('apothecary', [0, 1, 2, 3].map(apothecary)),
  writeSheet('apothecary_ruin', [apothecaryRuin()]),
  writeSheet('workshop', [0, 1, 2, 3].map(workshop)),
  writeSheet('workshop_ruin', [workshopRuin()]),
  writeSheet('enchanting', [0, 1, 2, 3].map(enchanting)),
  writeSheet('enchanting_ruin', [enchantingRuin()]),
  writeSheet('rune_ring', [runeRing()]),
  writeSheet('trunk', [0, 1, 2, 3].map(trunk)),
  // la malle seule, pour son onglet
  writeSheet('icon_chest', [trunk(0).crop(0, 4, 32, 23)]),
  // les artisans sur la route : la planche pour la carte, une image pour la fenêtre de dialogue
  writeSheet('artisan_smith', [0, 1, 2, 3].map((frame) => artisanCaged(SMITH, frame))),
  writeSheet('artisan_smith_portrait', [artisanCaged(SMITH, 0)]),
  writeSheet('artisan_herbalist', [0, 1, 2, 3].map((frame) => artisanCaged(HERBALIST, frame))),
  writeSheet('artisan_herbalist_portrait', [artisanCaged(HERBALIST, 0)]),
  writeSheet('artisan_artificer', [0, 1, 2, 3].map((frame) => artisanIdle(ARTIFICER, frame))),
  writeSheet('artisan_artificer_portrait', [artisanIdle(ARTIFICER, 0)]),
  writeSheet('artisan_enchanter', [0, 1, 2, 3].map(enchanterIdle)),
  writeSheet('artisan_enchanter_portrait', [enchanterIdle(3)]),
  writeSheet('treeline', [treeline()]),
  writeSheet('palisade', [palisade()]),
  writeSheet('ground', [ground()]),
  ...Object.keys(STONE_TONES).map((rarity) => writeSheet(`reforge_stone_${rarity}`, [reforgeStone(rarity)], { scale: 8, dir: 'assets/Icons/materials' })),
]
for (const sheet of sheets) console.log(`${sheet.dir}/${sheet.name}.svg  ${sheet.frames} image${sheet.frames > 1 ? 's' : ''} de ${sheet.width}×${sheet.height}`)
