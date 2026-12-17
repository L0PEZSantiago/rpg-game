/**
 * Les images du Duel des mèches, dessinées pixel par pixel puis écrites en SVG pixel-art : le
 * Boutefeu (dans l'arène, sur la carte, en portrait), le sol, les piliers, les caisses, le mur
 * d'enceinte et ses torches, la bombe, les flammes, les quatre bonus et la brume.
 *
 *   node scripts/gen-duel-assets.mjs      (ou : npm run gen:duel)
 *
 * Sorties : assets/sprites/duel/*.svg — une planche par dessin, ses images côte à côte.
 * Ne jamais retoucher ces fichiers à la main : on change le dessin ici, et on relance.
 *
 * Le Boutefeu tient dans une image de 64 × 64, les pieds à la ligne 48, comme les héros
 * (assets/sprites/heroes) : l'arène les dessine tous à la même échelle.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = 'assets/sprites/duel'
const INK = '#1a0f08'
const TILE = 32

/** Un hasard qui se rejoue à l'identique : le même dessin à chaque lancement. */
function dice(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** Un bruit fixe par pixel (0 à 1). */
function grain(x, y, seed = 0) {
  let n = (Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1274126177, 2246822519) ^ Math.imul(seed + 3266489917, 374761393)) >>> 0
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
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

  ellipse(cx, cy, rx, ry, color) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) this.px(x, y, typeof color === 'function' ? color(x, y) : color)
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

  crop(x, y, width, height) {
    const part = new Art(width, height)
    for (let j = 0; j < height; j += 1) for (let i = 0; i < width; i += 1) part.g[j][i] = this.get(x + i, y + j)
    return part
  }

  stamp(other, dx = 0, dy = 0) {
    for (let y = 0; y < other.h; y += 1) for (let x = 0; x < other.w; x += 1) if (other.g[y][x]) this.px(x + dx, y + dy, other.g[y][x])
    return this
  }

  /** Change chaque couleur pleine par `change(couleur)`. */
  recolor(change) {
    for (let y = 0; y < this.h; y += 1) for (let x = 0; x < this.w; x += 1) if (this.g[y][x]?.length === 7) this.g[y][x] = change(this.g[y][x])
    return this
  }
}

/** Mélange deux couleurs '#rrggbb' : `share` de la seconde. */
function mix(a, b, share) {
  const part = (color, at) => Number.parseInt(color.slice(at, at + 2), 16)
  return `#${[1, 3, 5].map((at) => Math.round(part(a, at) * (1 - share) + part(b, at) * share).toString(16).padStart(2, '0')).join('')}`
}

/** Écrit une planche : les images côte à côte, chaque suite de pixels de même couleur en un rectangle. */
function writeSheet(name, frames, { scale = 4 } = {}) {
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
  const target = resolve(ROOT, OUT, `${name}.svg`)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, svg)
  return { name, frames: frames.length, width: w, height: h }
}

/* ───────── Couleurs ───────── */

const STONE = { a: '#8b8378', l: '#6f685f', m: '#57514b', d: '#403b38', k: '#2a2726' }
const SLAB = { l: '#5d554e', m: '#4c4540', d: '#3b3532', k: '#2b2725' }
const WOOD = { a: '#d6a468', l: '#b98450', m: '#8f5f31', d: '#603c1d', k: '#3d2511' }
const IRON = { a: '#c2c7d3', l: '#8a90a0', m: '#5b6070', d: '#3a3d4a', k: '#22242d' }
const FIRE = { a: '#fff6cf', b: '#ffd75e', c: '#ff9a2e', d: '#e2491c', k: '#8f2012' }
const LEATHER = { l: '#a8703f', m: '#7d4f2a', d: '#573419', k: '#38210f' }
const SKIN = { l: '#e8b58a', m: '#cf9468', d: '#a86d47' }
const GINGER = { l: '#e98a2f', m: '#c5621b', d: '#8f4012' }
const RED = { l: '#d9483b', m: '#a92a25', d: '#761a1a' }
const CLOTH = { l: '#d9c79a', m: '#b39c6c', d: '#857248' }
const SLATE = { l: '#4c5264', m: '#383d4c', d: '#262a36' }
const SHADOW = '#00000055'

/* ───────── L'arène ───────── */

/** Le sol : des dalles disjointes, usées. Deux variantes, posées en damier. */
function floorTile(variant) {
  const art = new Art(TILE, TILE)
  const tone = variant ? SLAB.m : SLAB.l
  art.rect(0, 0, TILE, TILE, tone)
  // les joints : une croix décalée selon la variante
  const cutX = variant ? 19 : 13
  const cutY = variant ? 14 : 18
  for (let n = 0; n < TILE; n += 1) {
    art.px(n, 0, SLAB.k).px(0, n, SLAB.k)
    art.px(n, cutY, SLAB.d)
    if (n < cutY) art.px(cutX, n, SLAB.d)
    else art.px(TILE - cutX, n, SLAB.d)
  }
  for (let y = 1; y < TILE; y += 1) {
    for (let x = 1; x < TILE; x += 1) {
      if (art.get(x, y) !== tone) continue
      const noise = grain(x, y, 11 + variant * 7)
      if (noise > 0.93) art.px(x, y, mix(tone, '#ffffff', 0.1))
      else if (noise < 0.09) art.px(x, y, mix(tone, '#000000', 0.16))
    }
  }
  // un liseré clair sous chaque joint : la dalle a de l'épaisseur
  for (let x = 1; x < TILE; x += 1) {
    if (art.get(x, 1) !== SLAB.d) art.px(x, 1, mix(tone, '#ffffff', 0.12))
    if (art.get(x, cutY + 1) !== SLAB.d) art.px(x, cutY + 1, mix(tone, '#ffffff', 0.1))
  }
  // traces de suie
  const random = dice(40 + variant * 9)
  for (let n = 0; n < 3; n += 1) {
    const x = 4 + Math.floor(random() * 22)
    const y = 4 + Math.floor(random() * 22)
    art.px(x, y, SLAB.k).px(x + 1, y, SLAB.d).px(x, y + 1, SLAB.d)
  }
  return art
}

/** Un pilier : un bloc de pierre taillée, vu de haut et de face, une rune de braise sur le dessus. */
function pillarTile() {
  const art = new Art(TILE, TILE)
  art.rect(1, 29, 30, 3, SHADOW)
  // le dessus
  art.rect(2, 1, 28, 14, STONE.l)
  art.rect(2, 1, 28, 1, STONE.a).rect(2, 1, 1, 14, STONE.a)
  art.rect(29, 2, 1, 13, STONE.m)
  for (let y = 2; y < 15; y += 1) for (let x = 3; x < 29; x += 1) if (grain(x, y, 5) > 0.9) art.px(x, y, STONE.a)
  // la rune : un cercle et une flamme, en creux, où couve une braise
  art.ellipse(16, 8, 6, 4.2, STONE.d).ellipse(16, 8, 4.4, 2.8, STONE.l)
  art.px(16, 6, FIRE.d).px(15, 7, FIRE.d).px(16, 7, FIRE.c).px(17, 7, FIRE.d).px(15, 8, FIRE.c).px(16, 8, FIRE.b).px(17, 8, FIRE.c).px(16, 9, FIRE.d).px(15, 9, FIRE.k).px(17, 9, FIRE.k)
  // la face
  art.rect(2, 15, 28, 14, STONE.m)
  art.rect(2, 15, 28, 1, STONE.d)
  for (let y = 16; y < 29; y += 1) {
    for (let x = 2; x < 30; x += 1) {
      const course = Math.floor((y - 16) / 5)
      const joint = (y - 16) % 5 === 4 || (x + course * 7) % 14 === 0
      if (joint) art.px(x, y, STONE.d)
      else if (grain(x, y, 8) > 0.9) art.px(x, y, STONE.l)
      else if (x > 26) art.px(x, y, STONE.d)
    }
  }
  art.rect(2, 28, 28, 1, STONE.k)
  return art.outline(STONE.k)
}

/** Une caisse de poudre (variante 0) ou un tonneau (variante 1). */
function crateTile(variant) {
  const art = new Art(TILE, TILE)
  art.rect(2, 29, 28, 3, SHADOW)
  if (variant === 0) {
    art.rect(3, 4, 26, 25, WOOD.m)
    // les planches
    for (let y = 5; y < 28; y += 1) {
      for (let x = 4; x < 28; x += 1) {
        const plank = (x - 4) % 6
        art.px(x, y, plank === 5 ? WOOD.d : plank === 0 ? WOOD.l : grain(x, y, 3) > 0.86 ? WOOD.d : WOOD.m)
      }
    }
    // le cadre et sa traverse
    art.rect(3, 4, 26, 3, WOOD.l).rect(3, 26, 26, 3, WOOD.d).rect(3, 4, 3, 25, WOOD.l).rect(26, 4, 3, 25, WOOD.d)
    art.rect(3, 4, 26, 1, WOOD.a)
    for (let n = 0; n < 19; n += 1) art.rect(6 + n, 7 + n, 3, 1, WOOD.l).px(6 + n, 8 + n, WOOD.k)
    // les coins ferrés
    for (const [x, y] of [[3, 4], [25, 4], [3, 25], [25, 25]]) art.rect(x, y, 4, 4, IRON.m).px(x + 1, y + 1, IRON.a).px(x + 2, y + 2, IRON.d)
    // la flamme noire : de la poudre
    art.rect(14, 13, 5, 6, INK).px(16, 11, INK).px(16, 12, INK).px(15, 12, INK).px(16, 15, FIRE.c).px(16, 16, FIRE.b).px(15, 17, FIRE.d).px(17, 17, FIRE.d)
  } else {
    // un tonneau debout : des douves bombées, deux cercles de fer
    for (let y = 4; y < 29; y += 1) {
      const bulge = Math.round(2.6 * Math.sin(((y - 4) / 24) * Math.PI))
      const x0 = 7 - bulge
      const x1 = 24 + bulge
      for (let x = x0; x <= x1; x += 1) {
        const stave = (x - 4) % 5
        const side = (x - x0) / (x1 - x0)
        art.px(x, y, stave === 0 ? WOOD.d : side < 0.22 ? WOOD.l : side > 0.8 ? WOOD.d : grain(x, y, 4) > 0.88 ? WOOD.l : WOOD.m)
      }
      if (y === 9 || y === 10 || y === 22 || y === 23) for (let x = x0; x <= x1; x += 1) art.px(x, y, y % 2 ? IRON.l : IRON.d)
    }
    art.ellipse(15.5, 5, 8.6, 2.2, WOOD.l).ellipse(15.5, 5, 6.6, 1.4, WOOD.d)
    art.px(14, 15, INK).rect(13, 16, 5, 4, INK).px(15, 14, INK).px(15, 17, FIRE.c).px(15, 18, FIRE.b)
  }
  return art.outline(WOOD.k)
}

/** Le mur d'enceinte : des assises de pierre sombre (0), ou une torche qui brûle (1 et 2). */
function wallTile(kind) {
  const art = new Art(TILE, TILE)
  art.rect(0, 0, TILE, TILE, STONE.d)
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      const course = Math.floor(y / 8)
      const joint = y % 8 === 7 || (x + course * 9) % 16 === 0
      if (joint) art.px(x, y, STONE.k)
      else if (y % 8 === 0) art.px(x, y, STONE.m)
      else if (grain(x, y, 21) > 0.92) art.px(x, y, STONE.m)
      else if (grain(x, y, 22) < 0.06) art.px(x, y, STONE.k)
    }
  }
  if (kind > 0) {
    // l'applique et sa flamme
    art.rect(14, 16, 4, 9, IRON.d).rect(13, 14, 6, 3, IRON.m).px(14, 14, IRON.a).rect(15, 25, 2, 3, IRON.k)
    const tall = kind === 1 ? 9 : 8
    for (let k = 0; k < tall; k += 1) {
      const half = Math.max(0, Math.round(2.6 * (1 - k / tall) + (kind === 1 ? 0 : k % 2 ? -0.4 : 0.4)))
      const lean = kind === 1 ? 0 : k > 4 ? 1 : 0
      for (let i = -half; i <= half; i += 1) art.px(16 + i + lean, 13 - k, Math.abs(i) < half * 0.5 && k < tall * 0.6 ? FIRE.b : k > tall * 0.7 ? FIRE.d : FIRE.c)
    }
    art.px(16, 12, FIRE.a).px(15, 12, FIRE.a)
    // la lueur sur la pierre
    for (let y = 2; y < 22; y += 1) for (let x = 6; x < 27; x += 1) if (art.get(x, y) === STONE.d && Math.hypot(x - 16, y - 10) < 9 - (kind === 2 ? 1 : 0)) art.px(x, y, mix(STONE.d, FIRE.c, 0.22))
  }
  return art
}

/* ───────── La bombe et ses flammes ───────── */

/** La bombe : un boulet de fer noir, sa mèche qui crépite ; elle enfle d'une image à l'autre. */
function bombFrame(frame) {
  const art = new Art(TILE, TILE)
  const big = frame % 2 === 1
  const r = big ? 10 : 9
  art.ellipse(16, 28.5, r, 2.4, SHADOW)
  art.ellipse(16, 19, r, r, (x, y) => {
    const light = Math.hypot(x - 12, y - 15)
    if (light < 2.2) return IRON.a
    if (light < 5) return IRON.m
    if (Math.hypot(x - 16, y - 19) > r - 2 && x + y > 38) return IRON.k
    return big && frame === 3 ? mix(IRON.d, FIRE.d, 0.28) : IRON.d
  })
  // le col et la mèche
  art.rect(14, 8 - (big ? 1 : 0), 5, 3, IRON.m).rect(14, 8 - (big ? 1 : 0), 5, 1, IRON.l)
  const top = 7 - (big ? 1 : 0)
  art.px(16, top, CLOTH.m).px(17, top - 1, CLOTH.m).px(18, top - 2, CLOTH.l).px(19, top - 2, CLOTH.m).px(20, top - 3, CLOTH.d)
  // l'étincelle
  const sx = 21
  const sy = top - 4
  const spark = [
    [[0, 0, FIRE.a], [-1, 0, FIRE.b], [1, 0, FIRE.b], [0, -1, FIRE.b], [0, 1, FIRE.c]],
    [[0, 0, FIRE.a], [-1, -1, FIRE.c], [1, 1, FIRE.c], [1, -1, FIRE.b], [-1, 1, FIRE.d], [2, -2, FIRE.c]],
    [[0, 0, FIRE.b], [-2, 0, FIRE.c], [2, 0, FIRE.c], [0, -2, FIRE.c], [0, 1, FIRE.d], [1, -1, FIRE.a]],
    [[0, 0, FIRE.a], [-1, 0, FIRE.a], [1, 0, FIRE.a], [0, -1, FIRE.a], [0, 1, FIRE.b], [-2, -2, FIRE.c], [2, -2, FIRE.c], [2, 1, FIRE.d]],
  ][frame]
  const body = art.outline(IRON.k)
  for (const [dx, dy, color] of spark) body.px(sx + dx, sy + dy, color)
  return body
}

/** Les formes de flamme, dans l'ordre de la planche : le centre, un bras couché, un bras debout, puis les quatre bouts. */
const FLAME_SHAPES = ['center', 'h', 'v', 'left', 'right', 'up', 'down']
const FLAME_FRAMES = 3

/**
 * Une flamme. Le bras couvre toute la largeur de la case pour se raccorder à ses voisines ; un bout
 * s'arrondit aux trois quarts ; le centre déborde en étoile.
 */
function flameFrame(shape, frame) {
  const art = new Art(TILE, TILE)
  const mid = (TILE - 1) / 2
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      // `across` : l'écart à l'axe du bras (0 au milieu, 1 au bord de la flamme) ; `open` : sa demi-largeur ici
      let across
      const wobble = (grain(x >> 1, y >> 1, frame * 17 + 3) - 0.5) * 3 + Math.sin((x + y) / 3 + frame * 2.1) * 1.2
      if (shape === 'center') {
        const cross = Math.min(Math.abs(x - mid), Math.abs(y - mid))
        const round = Math.hypot(x - mid, y - mid)
        across = Math.min(cross / (11 + wobble), round / (15.5 + wobble))
      } else {
        const lying = shape === 'h' || shape === 'left' || shape === 'right'
        const side = lying ? Math.abs(y - mid) : Math.abs(x - mid)
        let along = lying ? x : y
        if (shape === 'left' || shape === 'up') along = TILE - 1 - along
        // (un bout : `along` vaut 0 côté bombe ; la flamme s'éteint vers la case 24)
        let open = 10.5 + wobble
        if (shape !== 'h' && shape !== 'v') open *= Math.sqrt(Math.max(0, 1 - (along / (25 + wobble)) ** 2))
        across = open > 0.5 ? side / open : 9
      }
      if (across > 1) continue
      art.px(x, y, across < 0.26 ? FIRE.a : across < 0.5 ? FIRE.b : across < 0.78 ? FIRE.c : across < 0.93 ? FIRE.d : FIRE.k)
    }
  }
  return art
}

/* ───────── Les bonus ───────── */

/** Un bonus : un sceau de pierre cerclé à sa couleur, son signe au milieu. */
function bonusFrame(type) {
  const art = new Art(TILE, TILE)
  const rim = { bomb: ['#9aa3b8', '#5b6478'], range: ['#ffb347', '#c9601c'], speed: ['#8fe07a', '#3f9a4a'], shield: ['#8fd3ff', '#3a78c9'] }[type]
  art.ellipse(16, 28.5, 10, 2.2, SHADOW)
  art.ellipse(15.5, 15.5, 13.4, 13.4, rim[1]).ellipse(15.5, 15.5, 12.2, 12.2, rim[0]).ellipse(15.5, 15.5, 10.4, 10.4, '#2c2622').ellipse(15.5, 15.5, 9.4, 9.4, '#3a322c')
  for (let n = 0; n < 5; n += 1) art.px(7 + n, 6 - Math.min(n, 2) + (n > 2 ? n - 2 : 0), '#ffffff')
  if (type === 'bomb') {
    art.ellipse(14.5, 18, 5, 5, (x, y) => (Math.hypot(x - 12.5, y - 16) < 1.6 ? IRON.a : IRON.l))
    art.rect(13, 11, 4, 2, IRON.l).px(15, 10, CLOTH.l).px(16, 9, CLOTH.l).px(17, 8, FIRE.b).px(18, 7, FIRE.a)
    // le « + »
    art.rect(20, 14, 5, 1, FIRE.b).rect(22, 12, 1, 5, FIRE.b)
  }
  if (type === 'range') {
    // une flamme, et deux flèches qui s'écartent
    for (let k = 0; k < 9; k += 1) {
      const half = Math.round(2.4 * Math.sin(((k + 1) / 10) * Math.PI))
      for (let i = -half; i <= half; i += 1) art.px(15.5 + i, 20 - k, Math.abs(i) < half * 0.5 && k < 6 ? FIRE.b : FIRE.c)
    }
    art.px(15, 19, FIRE.a).px(16, 19, FIRE.a).px(15, 18, FIRE.a)
    for (const side of [-1, 1]) {
      const tip = 15.5 + side * 8.5
      art.rect(Math.min(tip, tip - side * 3), 16, 4, 1, FIRE.a).px(tip - side, 15, FIRE.a).px(tip - side, 17, FIRE.a).px(tip - side * 2, 14, FIRE.a).px(tip - side * 2, 18, FIRE.a)
    }
  }
  if (type === 'speed') {
    // une botte ailée
    art.rect(13, 9, 5, 9, LEATHER.l).rect(13, 9, 5, 2, CLOTH.l).rect(13, 17, 9, 4, LEATHER.l).rect(13, 21, 10, 1, LEATHER.k).rect(17, 9, 1, 8, LEATHER.d).px(21, 17, LEATHER.m)
    for (const [x, y, wide] of [[7, 10, 6], [8, 12, 5], [9, 14, 4]]) art.rect(x, y, wide, 1, '#ffffff').px(x, y + 1, '#cfe8ff')
  }
  if (type === 'shield') {
    for (let y = 8; y < 24; y += 1) {
      const half = y < 15 ? 6 : Math.max(0, Math.round(6 * (1 - ((y - 15) / 9) ** 1.6)))
      for (let i = -half; i <= half; i += 1) art.px(15.5 + i, y, Math.abs(i) === half || y === 8 ? '#e9f6ff' : i < 0 ? '#5aa6f0' : '#3a78c9')
    }
    art.rect(15, 10, 1, 11, '#e9f6ff').rect(11, 13, 9, 1, '#e9f6ff').px(15, 13, FIRE.b).px(16, 13, FIRE.b)
  }
  return art.outline('#161210')
}

/* ───────── La brume ───────── */

/** La brume qui avale l'arène : des volutes pâles, translucides, qui dérivent d'une image à l'autre. */
function mistFrame(frame) {
  const art = new Art(TILE, TILE)
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      const drift = x + frame * 5
      const wave = Math.sin(drift / 5.1 + y / 7) + Math.sin(y / 3.7 - drift / 9) + Math.sin((drift + y) / 6.3)
      const thick = (wave + 3) / 6
      const speck = grain(x, y, frame * 13 + 1)
      const alpha = Math.round(120 + thick * 105 + (speck > 0.92 ? 20 : 0))
      const tone = thick > 0.62 ? '#e9e2ff' : thick > 0.38 ? '#bfb2e6' : '#8f7fc4'
      art.px(x, y, `${tone}${Math.min(255, alpha).toString(16).padStart(2, '0')}`)
    }
  }
  return art
}

/* ───────── Le Boutefeu ───────── */

/**
 * Fulbert le Boutefeu, de face, dans une image de 64 × 64 (pieds à la ligne 48, comme les héros) :
 * chapeau de cuir à large bord, une mèche lente glissée dans le ruban, grosse moustache rousse,
 * foulard rouge, pourpoint de cuir barré d'une cartouchière de bombes, une bombe allumée à la main.
 *
 *   bob        le buste descend d'un pixel
 *   left/right la jambe levée de tant de pixels
 *   swing      le balancement des bras (−1, 0, 1)
 *   spark      l'image de l'étincelle (0 à 3)
 *   blink      il cligne des yeux
 */
function boutefeu({ bob = 0, left = 0, right = 0, swing = 0, spark = 0, blink = false, bomb = true } = {}) {
  const art = new Art(64, 64)
  const ox = 21
  const oy = 13 + bob
  const at = (x, y, w, h, color) => art.rect(ox + x, oy + y, w, h, color)
  const dot = (x, y, color) => art.px(ox + x, oy + y, color)
  art.ellipse(31.5, 48.6, 10, 2.2, SHADOW)

  // les jambes et les bottes (elles ne suivent pas le buste)
  const leg = (x, lift, dark) => {
    const top = 13 + 26
    art.rect(ox + x, top + bob, 5, 6 - lift - bob, dark ? SLATE.d : SLATE.m).rect(ox + x, top + bob, 1, 6 - lift - bob, dark ? SLATE.m : SLATE.l)
    const boot = 13 + 31 - lift
    art.rect(ox + x - 1, boot, 6, 4, LEATHER.d).rect(ox + x - 1, boot, 6, 1, LEATHER.l).rect(ox + x - 1, boot + 4, 7, 1, LEATHER.k).px(ox + x, boot + 2, LEATHER.m)
  }
  leg(5, left, false)
  leg(11, right, true)

  // le buste : pourpoint de cuir, ceinture, cartouchière
  at(4, 15, 13, 11, LEATHER.m)
  at(4, 15, 2, 11, LEATHER.l)
  at(15, 15, 2, 11, LEATHER.d)
  for (let n = 0; n < 11; n += 1) dot(10, 15 + n, n % 3 === 1 ? LEATHER.k : LEATHER.d)
  at(4, 25, 13, 2, LEATHER.k)
  at(9, 25, 3, 2, '#e9c46a')
  dot(10, 25, '#fff1b8')
  for (let n = 0; n < 10; n += 1) at(5 + n, 16 + Math.round(n * 0.85), 2, 2, LEATHER.k)
  for (const [x, y] of [[6, 17], [10, 20], [13, 23]]) {
    at(x, y, 3, 3, IRON.d)
    dot(x, y, IRON.a)
    dot(x + 2, y - 1, FIRE.c)
  }

  // les bras : manches de toile, gros gants
  const arm = (x, shift, shade) => {
    at(x, 15 + shift, 3, 8, shade ? CLOTH.d : CLOTH.m)
    at(x, 15 + shift, 1, 8, shade ? CLOTH.m : CLOTH.l)
    at(x, 22 + shift, 3, 3, LEATHER.k)
    dot(x + 1, 22 + shift, LEATHER.d)
  }
  arm(1, swing, false)
  arm(17, -swing, true)
  // les épaulettes de cuir
  at(1, 14, 4, 2, LEATHER.l)
  at(16, 14, 4, 2, LEATHER.d)

  // le foulard rouge
  at(5, 13, 11, 2, RED.m)
  at(5, 13, 11, 1, RED.l)
  at(12, 15, 2, 3, RED.m)
  dot(13, 17, RED.d)

  // la tête
  at(6, 6, 9, 8, SKIN.l)
  at(13, 7, 2, 6, SKIN.m)
  dot(5, 9, SKIN.m)
  dot(15, 9, SKIN.d)
  // suie sur la joue
  dot(13, 10, '#6b5546')
  dot(7, 8, '#8a6a52')
  if (blink) {
    at(8, 9, 2, 1, SKIN.d)
    at(12, 9, 2, 1, SKIN.d)
  } else {
    at(8, 8, 2, 2, '#ffffff')
    at(12, 8, 2, 2, '#ffffff')
    dot(9, 9, INK)
    dot(12, 9, INK)
  }
  // sourcils roux, nez, moustache en guidon
  at(7, 7, 3, 1, GINGER.d)
  at(12, 7, 3, 1, GINGER.d)
  dot(10, 10, SKIN.d)
  dot(11, 10, SKIN.d)
  at(6, 11, 9, 1, GINGER.l)
  at(5, 12, 4, 1, GINGER.m)
  at(12, 12, 4, 1, GINGER.m)
  dot(4, 11, GINGER.m)
  dot(16, 11, GINGER.m)
  dot(4, 10, GINGER.l)
  dot(16, 10, GINGER.l)
  at(9, 12, 3, 1, '#5a2a1a')
  at(8, 13, 5, 1, GINGER.d)

  // le chapeau : calotte, ruban rouge, large bord
  at(8, -1, 5, 1, LEATHER.m)
  at(7, 0, 7, 1, LEATHER.m)
  at(6, 1, 9, 3, LEATHER.m)
  at(6, 1, 2, 3, LEATHER.l)
  at(13, 1, 2, 3, LEATHER.d)
  at(6, 4, 9, 1, RED.m)
  dot(9, 4, '#e9c46a')
  at(2, 5, 17, 1, LEATHER.l)
  at(3, 6, 15, 1, LEATHER.k)
  dot(1, 5, LEATHER.m)
  dot(19, 5, LEATHER.d)
  // la mèche lente dans le ruban : un tison qui luit
  dot(15, 3, CLOTH.m)
  dot(16, 2, CLOTH.m)
  dot(17, 1, CLOTH.d)
  dot(18, 0, spark % 2 ? FIRE.b : FIRE.c)

  const figure = art.outline()
  if (spark % 2) figure.px(ox + 19, oy - 1, FIRE.d)

  // une bombe allumée dans la main, côté gauche de l'image
  if (bomb) {
    const hx = ox - 3
    const hy = oy + 21 + swing
    const ball = new Art(64, 64)
    ball.ellipse(hx + 2, hy + 3, 3.4, 3.4, (x, y) => (x <= hx + 1 && y <= hy + 2 ? IRON.l : IRON.d))
    ball.px(hx + 1, hy + 1, IRON.a).rect(hx + 1, hy - 1, 3, 1, IRON.m).px(hx + 3, hy - 2, CLOTH.m).px(hx + 4, hy - 3, CLOTH.l)
    ball.outline(IRON.k)
    const flick = [[[5, -4, FIRE.a], [5, -5, FIRE.b]], [[5, -4, FIRE.b], [6, -5, FIRE.c], [4, -5, FIRE.c]], [[5, -4, FIRE.a], [6, -4, FIRE.b], [5, -6, FIRE.c]], [[5, -4, FIRE.b], [4, -4, FIRE.c], [6, -6, FIRE.d]]][spark % 4]
    for (const [dx, dy, color] of flick) ball.px(hx + dx, hy + dy, color)
    figure.stamp(ball)
    // le gant par-dessus
    figure.rect(ox + 1, oy + 22 + swing, 2, 2, LEATHER.k)
  }
  return figure
}

/** Battu : assis par terre, noir de suie, les yeux ronds, le chapeau qui fume. */
function boutefeuDown(frame) {
  const up = boutefeu({ bomb: false, blink: false })
  const soot = (color) => mix(color, '#241f1c', 0.72)
  const art = new Art(64, 64)
  art.ellipse(31.5, 48.6, 12, 2.4, SHADOW)
  // le haut du corps, tel quel mais noirci, descendu au sol
  const top = up.crop(18, 8, 28, 32).recolor(soot)
  art.stamp(top, 18, 8 + 9)
  // les jambes étalées devant lui
  art.rect(20, 45, 10, 4, soot(SLATE.m)).rect(33, 45, 10, 4, soot(SLATE.d))
  art.rect(16, 43, 5, 6, soot(LEATHER.d)).rect(42, 43, 5, 6, soot(LEATHER.d)).rect(16, 43, 5, 1, soot(LEATHER.l)).rect(42, 43, 5, 1, soot(LEATHER.l))
  art.outline()
  // les yeux, tout ronds et tout blancs
  art.rect(29, 30, 2, 2, '#ffffff').rect(33, 30, 2, 2, '#ffffff').px(30, 31, INK).px(33, 31, INK)
  // la fumée du chapeau
  const smoke = frame ? [[31, 14], [32, 12], [30, 10], [31, 8], [33, 6]] : [[32, 15], [31, 13], [33, 11], [32, 9], [30, 7]]
  smoke.forEach(([x, y], n) => art.px(x, y, n < 2 ? '#8c8580cc' : n < 4 ? '#8c858099' : '#8c858055').px(x + 1, y, n < 3 ? '#6e686599' : '#6e686544'))
  return art
}

/* ───────── Écriture ───────── */

const idle = [0, 1, 2, 3].map((frame) => boutefeu({ bob: frame === 1 || frame === 2 ? 1 : 0, spark: frame, blink: frame === 3 }))
const walk = [
  { bob: 0, left: 2, right: 0, swing: -1 },
  { bob: 1, left: 1, right: 0, swing: 0 },
  { bob: 0, left: 0, right: 0, swing: 1 },
  { bob: 0, left: 0, right: 2, swing: 1 },
  { bob: 1, left: 0, right: 1, swing: 0 },
  { bob: 0, left: 0, right: 0, swing: -1 },
].map((pose, frame) => boutefeu({ ...pose, spark: frame }))

/** Les formes de flamme, dans l'ordre de la planche (voir FLAME_SHAPES dans DuelArena.vue). */
const flames = FLAME_SHAPES.flatMap((shape) => Array.from({ length: FLAME_FRAMES }, (_, frame) => flameFrame(shape, frame)))

const sheets = [
  // dans l'arène : au repos (4), en marche (6), battu (2)
  writeSheet('boutefeu', [...idle, ...walk, boutefeuDown(0), boutefeuDown(1)]),
  // sur la carte : au repos, à la taille des autres personnages ; et son portrait pour la fenêtre de dialogue
  writeSheet('boutefeu_map', idle.map((art) => art.crop(6, 0, 52, 52))),
  writeSheet('boutefeu_portrait', [idle[0].crop(13, 8, 38, 38)]),
  writeSheet('floor', [floorTile(0), floorTile(1)]),
  writeSheet('pillar', [pillarTile()]),
  writeSheet('crate', [crateTile(0), crateTile(1)]),
  writeSheet('frame', [wallTile(0), wallTile(1), wallTile(2)]),
  writeSheet('bomb', [0, 1, 2, 3].map(bombFrame)),
  writeSheet('flame', flames),
  writeSheet('bonus', ['bomb', 'range', 'speed', 'shield'].map(bonusFrame)),
  writeSheet('mist', [0, 1, 2].map(mistFrame)),
]

for (const sheet of sheets) console.log(`${OUT}/${sheet.name}.svg — ${sheet.frames} image(s) de ${sheet.width} × ${sheet.height}`)
