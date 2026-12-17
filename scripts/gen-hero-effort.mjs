/**
 * Les héros qui poussent et qui tirent un bloc : trois planches par classe, tirées de ses planches
 * existantes (assets/sprites/heroes/<classe>/), image par image, point par point.
 *
 *   map-push  (6)  de profil, penché en avant, le bras tendu : il pousse un bloc qui est à sa droite
 *   map-pull  (6)  de profil, penché en arrière, le bras tendu : il tire un bloc qui est à sa droite
 *   map-heave (6)  de face, ramassé sur lui-même : il pousse ou tire vers le haut ou vers le bas
 *
 * (Vers la gauche, l'écran retourne l'image.) Le profil vient de `idle` (le combat), la face de
 * `map-walk` (la carte) : mêmes couleurs, mêmes proportions que le personnage qu'on connaît.
 *
 *   node scripts/gen-hero-effort.mjs      (ou : npm run gen:effort)
 *
 * Ne jamais retoucher ces fichiers à la main : on change le geste ici, et on relance.
 */
import { Buffer } from 'node:buffer'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import { encodePng } from './pixel-png.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CLASSES = ['mage', 'druid', 'assassin', 'warrior', 'archer', 'necromancer', 'bard', 'healer']
const SIZE = 64
const FRAMES = 6
const OUTLINE = [26, 15, 8, 255]
const SWEAT = [168, 220, 255, 255]
const DUST = [196, 184, 160, 255]

/** Lit un PNG en couleurs vraies avec transparence (8 bits, non entrelacé) : { width, height, rgba }. */
function decodePng(file) {
  const bytes = readFileSync(file)
  let at = 8
  let width = 0
  let height = 0
  const parts = []
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at)
    const type = bytes.toString('ascii', at + 4, at + 8)
    const data = bytes.subarray(at + 8, at + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error(`${file} : il faut un PNG 8 bits RGBA non entrelacé`)
    } else if (type === 'IDAT') parts.push(data)
    at += 12 + length
  }
  const raw = inflateSync(Buffer.concat(parts))
  const stride = width * 4
  const rgba = new Uint8Array(stride * height)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x += 1) {
      const left = x >= 4 ? rgba[y * stride + x - 4] : 0
      const up = y ? rgba[(y - 1) * stride + x] : 0
      const corner = y && x >= 4 ? rgba[(y - 1) * stride + x - 4] : 0
      let guess = 0
      if (filter === 1) guess = left
      else if (filter === 2) guess = up
      else if (filter === 3) guess = (left + up) >> 1
      else if (filter === 4) {
        const p = left + up - corner
        const pa = Math.abs(p - left)
        const pb = Math.abs(p - up)
        const pc = Math.abs(p - corner)
        guess = pa <= pb && pa <= pc ? left : pb <= pc ? up : corner
      }
      rgba[y * stride + x] = (line[x] + guess) & 255
    }
  }
  return { width, height, rgba }
}

/** L'image `index` d'une planche : une grille de points [r, v, b, a] (null = vide). */
function frameOf(sheet, index) {
  const grid = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null))
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const at = (y * sheet.width + index * SIZE + x) * 4
      if (sheet.rgba[at + 3] > 24) grid[y][x] = [sheet.rgba[at], sheet.rgba[at + 1], sheet.rgba[at + 2], 255]
    }
  }
  return grid
}

/** Le cadre du personnage dans une image : { top, bottom, left, right }. */
function boundsOf(grid) {
  const box = { top: SIZE, bottom: 0, left: SIZE, right: 0 }
  grid.forEach((row, y) => row.forEach((point, x) => {
    if (!point) return
    box.top = Math.min(box.top, y)
    box.bottom = Math.max(box.bottom, y)
    box.left = Math.min(box.left, x)
    box.right = Math.max(box.right, x)
  }))
  return box
}

const blank = () => Array.from({ length: SIZE }, () => new Array(SIZE).fill(null))
const put = (grid, x, y, color) => {
  if (grid[y]?.[x] !== undefined) grid[y][x] = color
}
const luma = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11

/** La couleur la plus fréquente parmi les points que `keep` retient ; null s'il n'y en a pas. */
function commonColor(grid, keep) {
  const seen = new Map()
  grid.forEach((row, y) => row.forEach((point, x) => {
    if (!point || !keep(point, x, y)) return
    const key = point.join()
    seen.set(key, (seen.get(key) ?? 0) + 1)
  }))
  const best = [...seen].sort((a, b) => b[1] - a[1])[0]
  return best ? best[0].split(',').map(Number) : null
}

/** Penche le personnage : ses pieds ne bougent pas, sa tête part de `lean` points (vers la droite si positif) et s'abaisse de `dip`. */
function leaned(grid, box, lean, dip) {
  const out = blank()
  const tall = Math.max(1, box.bottom - box.top)
  for (let y = box.top; y <= box.bottom; y += 1) {
    const high = (box.bottom - y) / tall
    // (les jambes restent presque droites : c'est le buste qui se penche)
    const shift = Math.round(lean * Math.max(0, high - 0.18) / 0.82)
    const drop = Math.round(dip * high)
    for (let x = 0; x < SIZE; x += 1) if (grid[y][x]) put(out, x + shift, y + drop, grid[y][x])
  }
  return out
}

/** Le bras tendu vers le bloc : il part de l'épaule (le bord droit du buste) et dépasse d'au moins `min` points, jusqu'à `reach` au moins. */
function arm(grid, box, min, target, sleeve, hand) {
  const shoulder = boundsOf(grid).top + Math.round((box.bottom - box.top) * 0.42)
  let from = 0
  for (let x = SIZE - 1; x >= 0; x -= 1) {
    if (grid[shoulder][x] || grid[shoulder + 1][x]) {
      from = x
      break
    }
  }
  const reach = Math.max(from + min, target)
  // (il part de l'intérieur du buste, pour ne jamais flotter à côté)
  for (let x = from - 2; x <= reach; x += 1) {
    const color = x >= reach - 1 ? hand : sleeve
    put(grid, x, shoulder, color)
    put(grid, x, shoulder + 1, color)
    if (x > from) {
      put(grid, x, shoulder - 1, OUTLINE)
      put(grid, x, shoulder + 2, OUTLINE)
    }
  }
  put(grid, reach + 1, shoulder, OUTLINE)
  put(grid, reach + 1, shoulder + 1, OUTLINE)
}

/** Des gouttes de sueur qui partent de la tête, du côté `side` (-1 : derrière lui, 1 : devant). */
function sweat(grid, side, step) {
  const box = boundsOf(grid)
  const x = (side < 0 ? box.left - 2 : box.right + 2) + side * step
  put(grid, x, box.top + 3 - step, SWEAT)
  put(grid, x + side * 2, box.top + 6 - step, SWEAT)
}

/** Un peu de poussière sous le pied qui force. */
function dust(grid, box, x, step) {
  put(grid, x - step, box.bottom, DUST)
  put(grid, x - step - 2, box.bottom - 1 - step, DUST)
}

/** La peau : claire, chaude, ni dorée ni blanche. */
const skin = ([r, g, b]) => r > 195 && g > 130 && g < 220 && b >= 90 && b < 195 && r > g && g > b && r - b > 30

/** De profil : `lean` points de penchant, le bras jusqu'au bloc. */
function profile(sheet, lean, { pull }) {
  const frames = []
  // (les couleurs de la manche et de la main : celles de sa première image, les mêmes pour toute la planche)
  const first = frameOf(sheet, 0)
  const frame = boundsOf(first)
  const sleeve = commonColor(first, (point, x, y) => y > frame.top + (frame.bottom - frame.top) * 0.45 && y < frame.top + (frame.bottom - frame.top) * 0.7 && luma(point) > 60 && !skin(point)) ?? [150, 150, 160, 255]
  const hand = commonColor(first, skin) ?? sleeve.map((value, at) => (at < 3 ? Math.min(255, value + 50) : value))
  for (let index = 0; index < FRAMES; index += 1) {
    const source = frameOf(sheet, [0, 1, 2, 3, 2, 1][index])
    const box = boundsOf(source)
    // l'effort : il s'arc-boute, se détend un peu, recommence
    const strain = [0, 1, 2, 1, 0, 1][index]
    const grid = leaned(source, box, lean + (pull ? -strain : strain), pull ? 1 : 2 + (strain > 1 ? 1 : 0))
    // (le bloc est à sa droite, au bord de sa case : la main s'y pose, à la même place sur toutes les images)
    arm(grid, box, pull ? 6 : 5, Math.round((box.left + box.right) / 2) + (pull ? 13 : 0), [...sleeve.slice(0, 3), 255], [...hand.slice(0, 3), 255])
    if (index % 3 === 1) sweat(grid, pull ? 1 : -1, index === 4 ? 1 : 0)
    if (index % 2 === 0) dust(grid, box, pull ? box.right + 1 : box.left - 1, index === 2 ? 1 : 0)
    frames.push(grid)
  }
  return frames
}

/** De face : il se ramasse (le buste se tasse), puis pousse sur ses jambes. */
function heave(sheet) {
  const frames = []
  for (let index = 0; index < FRAMES; index += 1) {
    const source = frameOf(sheet, index)
    const box = boundsOf(source)
    const tall = box.bottom - box.top + 1
    const squash = [3, 4, 3, 2, 3, 4][index]
    const grid = blank()
    for (let y = 0; y < tall - squash; y += 1) {
      const from = box.top + Math.round((y * (tall - 1)) / Math.max(1, tall - squash - 1))
      for (let x = 0; x < SIZE; x += 1) if (source[from]?.[x]) put(grid, x, box.top + squash + y, source[from][x])
    }
    if (index % 3 === 1) {
      sweat(grid, -1, index === 4 ? 1 : 0)
      sweat(grid, 1, index === 4 ? 1 : 0)
    }
    if (index % 2 === 0) {
      dust(grid, box, box.left - 1, 0)
      put(grid, box.right + 2, box.bottom, DUST)
    }
    frames.push(grid)
  }
  return frames
}

function writeStrip(file, frames) {
  const rgba = new Uint8Array(SIZE * FRAMES * SIZE * 4)
  frames.forEach((grid, index) => grid.forEach((row, y) => row.forEach((point, x) => {
    if (point) rgba.set(point, (y * SIZE * FRAMES + index * SIZE + x) * 4)
  })))
  writeFileSync(file, encodePng(SIZE * FRAMES, SIZE, rgba))
}

for (const classId of CLASSES) {
  const folder = resolve(ROOT, 'assets/sprites/heroes', classId)
  const side = decodePng(resolve(folder, 'idle.png'))
  const front = decodePng(resolve(folder, 'map-walk.png'))
  writeStrip(resolve(folder, 'map-push.png'), profile(side, 4, { pull: false }))
  writeStrip(resolve(folder, 'map-pull.png'), profile(side, -4, { pull: true }))
  writeStrip(resolve(folder, 'map-heave.png'), heave(front))
}
console.log(`[gen-hero-effort] trois planches (pousser, tirer, de face) pour ${CLASSES.length} classes, dans assets/sprites/heroes`)
