// Petit moteur de pixel art pour les icônes : on remplit des formes avec des « matières »,
// puis chaque pixel prend la teinte claire, moyenne ou sombre de sa matière selon ses voisins
// (lumière venue d'en haut à gauche). Un contour sombre entoure la silhouette.
// Aucune dépendance : encodeur PNG maison (zlib de Node).
import { Buffer } from 'node:buffer'
import { deflateSync } from 'node:zlib'

/* ───────────── PNG ───────────── */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

/** RGBA (Uint8Array w*h*4) → PNG. */
export function encodePng(w, h, rgba) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(w, 0)
  header.writeUInt32BE(h, 4)
  header[8] = 8
  header[9] = 6
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y += 1) {
    raw[y * (w * 4 + 1)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 255]

/* ───────────── Matières : [clair, moyen, ombre, creux] ───────────── */
export const OUTLINE = '#1a0f08'
export const MAT = {
  steel: ['#f2f6fb', '#bcc8d6', '#7d8aa0', '#4b5469'],
  iron: ['#a9b2bf', '#79828f', '#535a66', '#363b45'],
  gold: ['#fff1a8', '#f2c14e', '#c27f22', '#7f4a12'],
  bronze: ['#f3c48a', '#c98a4b', '#8e5629', '#5a3216'],
  wood: ['#c98f56', '#9a6333', '#6b3f1d', '#45260f'],
  leather: ['#b67a4a', '#8a5531', '#61391e', '#3f2311'],
  paper: ['#fbf0d0', '#e8d29c', '#c4a468', '#8f7240'],
  red: ['#ff8a7a', '#e0413a', '#a3221f', '#641314'],
  crimson: ['#ff6e86', '#c81f45', '#8a1030', '#560a1e'],
  blood: ['#ff6a5c', '#c41e1e', '#861212', '#520a0a'],
  blue: ['#bfe6ff', '#4fa6ef', '#2765c2', '#173b7c'],
  mana: ['#d9f3ff', '#62c2ff', '#2a7fe0', '#174a96'],
  cyan: ['#d4fffb', '#5fe0d6', '#259e9f', '#12595f'],
  green: ['#d7f7a0', '#7fcf4a', '#3f8f2a', '#21541a'],
  leaf: ['#c4f08c', '#6ab83c', '#367d26', '#1d4a17'],
  moss: ['#b9d68a', '#7d9c4d', '#4e6b2c', '#2e4319'],
  purple: ['#e7c4ff', '#a86be8', '#6b37b5', '#3e1d72'],
  violet: ['#d8b4ff', '#8b55d6', '#55309a', '#311a5e'],
  shadow: ['#8a7bb0', '#54487a', '#342b52', '#1e1833'],
  bone: ['#fffbea', '#e9dcb8', '#b8a678', '#7c6c46'],
  flesh: ['#ffd9b3', '#eaa877', '#b8744a', '#7d4a2c'],
  fire: ['#fff3b0', '#ffb43a', '#e8641c', '#a8301a'],
  sun: ['#fffde0', '#ffe066', '#f5a623', '#b5651d'],
  orange: ['#ffd29a', '#f39a3c', '#c0621f', '#7c3a12'],
  white: ['#ffffff', '#e8ecf2', '#b9c1cf', '#7f889a'],
  stone: ['#c9c2b4', '#958c7c', '#685f52', '#433c33'],
  slate: ['#a3aec2', '#6f7b93', '#4a5469', '#2e3545'],
  dark: ['#6b5a74', '#43384d', '#2b2233', '#1a1420'],
  cloth: ['#f0b9a0', '#c96a4e', '#923d2e', '#5e231b'],
  teal: ['#b8f5e0', '#3fbf9a', '#1f7d68', '#114a3e'],
  pink: ['#ffd1ea', '#f07ab8', '#b8417f', '#7a2152'],
  emerald: ['#c9ffd9', '#3fd47a', '#1f8f4c', '#11552c'],
  amber: ['#ffe9a8', '#f5b833', '#bd7714', '#7a460b'],
  ink: ['#5a4a6a', '#3a2d45', '#251c2e', '#150f1a'],
}

/** Matières « plates » : une seule teinte, sans ombrage (reflets, yeux, gemmes minuscules). */
export const FLAT = {
  glint: '#ffffff',
  spark: '#fff7c2',
  eye: '#fff4d6',
  pupil: '#1a0f08',
  hole: '#2a1a12',
  ember: '#ffcf4a',
  ruby: '#ff3d5a',
  azure: '#7fd4ff',
  lime: '#b6ff6a',
  void: '#140c1c',
}

/**
 * Toile de matières. Chaque pixel reçoit un nom de matière (ou rien).
 * Les formes s'empilent : la dernière posée l'emporte.
 */
export class Sheet {
  constructor(w, h = w) {
    this.w = w
    this.h = h
    this.cells = new Array(w * h).fill(null)
  }
  set(x, y, mat) {
    x = Math.round(x)
    y = Math.round(y)
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return
    this.cells[y * this.w + x] = mat
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null
    return this.cells[y * this.w + x]
  }
  /** Remplit chaque pixel dont le centre vérifie `inside(cx, cy)`. */
  fill(mat, inside) {
    for (let y = 0; y < this.h; y += 1) {
      for (let x = 0; x < this.w; x += 1) if (inside(x + 0.5, y + 0.5)) this.set(x, y, mat)
    }
    return this
  }
  rect(mat, x, y, w, h) {
    for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) this.set(x + i, y + j, mat)
    return this
  }
  disc(mat, cx, cy, r) {
    return this.fill(mat, (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r)
  }
  ellipse(mat, cx, cy, rx, ry) {
    return this.fill(mat, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1)
  }
  ring(mat, cx, cy, r0, r1) {
    return this.fill(mat, (x, y) => {
      const d = (x - cx) ** 2 + (y - cy) ** 2
      return d <= r1 * r1 && d >= r0 * r0
    })
  }
  /** Polygone (liste de [x, y]) — règle pair-impair sur le centre des pixels. */
  poly(mat, points) {
    return this.fill(mat, (x, y) => {
      let inside = false
      for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
        const [xi, yi] = points[i]
        const [xj, yj] = points[j]
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
      }
      return inside
    })
  }
  /** Trait épais de (x0, y0) à (x1, y1) : distance au segment ≤ largeur / 2. */
  line(mat, x0, y0, x1, y1, width = 1) {
    const r = width / 2
    return this.fill(mat, (x, y) => {
      const dx = x1 - x0
      const dy = y1 - y0
      const len = dx * dx + dy * dy || 1
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / len))
      return (x - (x0 + t * dx)) ** 2 + (y - (y0 + t * dy)) ** 2 <= r * r + 0.01
    })
  }
  /** Ligne d'un pixel (Bresenham) : traits fins, cordes, fissures. */
  thin(mat, x0, y0, x1, y1) {
    x0 = Math.round(x0)
    y0 = Math.round(y0)
    x1 = Math.round(x1)
    y1 = Math.round(y1)
    let dx = Math.abs(x1 - x0)
    let dy = -Math.abs(y1 - y0)
    const sx = x0 < x1 ? 1 : -1
    const sy = y0 < y1 ? 1 : -1
    let err = dx + dy
    for (;;) {
      this.set(x0, y0, mat)
      if (x0 === x1 && y0 === y1) break
      const e2 = 2 * err
      if (e2 >= dy) { err += dy; x0 += sx }
      if (e2 <= dx) { err += dx; y0 += sy }
    }
    return this
  }
  /** Motif ASCII : chaque caractère renvoie à une matière de `key` ('.' = rien, '_' = efface). */
  art(x0, y0, rows, key) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i += 1) {
        const ch = row[i]
        if (ch === '.' || ch === ' ') continue
        if (ch === '_') this.set(x0 + i, y0 + j, null)
        else this.set(x0 + i, y0 + j, key[ch])
      }
    })
    return this
  }
  /** Efface ce qu'une forme couvrirait : `sheet.cut((s) => s.disc(…))`. */
  cut(draw) {
    const mask = new Sheet(this.w, this.h)
    draw(mask, '#cut')
    mask.cells.forEach((cell, i) => { if (cell) this.cells[i] = null })
    return this
  }
  /** Copie miroir horizontale (symétrie gauche-droite). */
  mirrorX() {
    for (let y = 0; y < this.h; y += 1) {
      for (let x = 0; x < this.w / 2; x += 1) {
        const left = this.get(x, y)
        if (left) this.set(this.w - 1 - x, y, left)
      }
    }
    return this
  }
}

/** Les matières `mat` peuvent être une clé de MAT, de FLAT, ou une couleur '#rrggbb' directe. */
function swatch(mat) {
  if (!mat) return null
  if (MAT[mat]) return { ramp: MAT[mat].map(hex) }
  if (FLAT[mat]) return { flat: hex(FLAT[mat]) }
  if (mat.startsWith('#')) return { flat: hex(mat) }
  throw new Error(`matière inconnue : ${mat}`)
}

/**
 * Teinte chaque pixel : bord haut/gauche éclairé, bord bas/droite dans l'ombre,
 * coin bas-droit dans le creux ; l'intérieur garde la teinte moyenne.
 */
export function shade(sheet) {
  const out = new Uint8Array(sheet.w * sheet.h * 4)
  for (let y = 0; y < sheet.h; y += 1) {
    for (let x = 0; x < sheet.w; x += 1) {
      const mat = sheet.get(x, y)
      const sw = swatch(mat)
      if (!sw) continue
      let color
      if (sw.flat) color = sw.flat
      else {
        const lit = sheet.get(x, y - 1) !== mat || sheet.get(x - 1, y) !== mat
        const down = sheet.get(x, y + 1) !== mat
        const right = sheet.get(x + 1, y) !== mat
        if (down && right) color = sw.ramp[3]
        else if (down || right) color = sw.ramp[2]
        else if (lit) color = sw.ramp[0]
        else color = sw.ramp[1]
      }
      out.set(color, (y * sheet.w + x) * 4)
    }
  }
  return out
}

/** Bitmap RGBA simple, pour composer les calques. */
export class Bitmap {
  constructor(w, h = w) {
    this.w = w
    this.h = h
    this.d = new Uint8Array(w * h * 4)
  }
  static fromSheet(sheet) {
    const b = new Bitmap(sheet.w, sheet.h)
    b.d = shade(sheet)
    return b
  }
  alpha(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0
    return this.d[(y * this.w + x) * 4 + 3]
  }
  put(x, y, c) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return
    this.d.set(c, (y * this.w + x) * 4)
  }
  /** Contour d'un pixel autour de la silhouette (4-voisinage, ou 8 avec `diagonal`). */
  outlined(color = OUTLINE, { diagonal = false } = {}) {
    const b = new Bitmap(this.w, this.h)
    b.d = this.d.slice()
    const edge = hex(color)
    for (let y = 0; y < this.h; y += 1) {
      for (let x = 0; x < this.w; x += 1) {
        if (this.alpha(x, y)) continue
        const near = this.alpha(x - 1, y) || this.alpha(x + 1, y) || this.alpha(x, y - 1) || this.alpha(x, y + 1)
          || (diagonal && (this.alpha(x - 1, y - 1) || this.alpha(x + 1, y - 1) || this.alpha(x - 1, y + 1) || this.alpha(x + 1, y + 1)))
        if (near) b.put(x, y, edge)
      }
    }
    return b
  }
  /** Pose `other` en (dx, dy) par-dessus (pixels opaques seulement). */
  draw(other, dx, dy) {
    for (let y = 0; y < other.h; y += 1) {
      for (let x = 0; x < other.w; x += 1) {
        if (!other.alpha(x, y)) continue
        const i = (y * other.w + x) * 4
        this.put(x + dx, y + dy, other.d.subarray(i, i + 4))
      }
    }
    return this
  }
  /** Pixels opaques : boîte englobante, pour centrer. */
  bounds() {
    let left = this.w
    let top = this.h
    let right = -1
    let bottom = -1
    for (let y = 0; y < this.h; y += 1) {
      for (let x = 0; x < this.w; x += 1) {
        if (!this.alpha(x, y)) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
    return right < 0 ? null : { left, top, right, bottom, w: right - left + 1, h: bottom - top + 1 }
  }
  png() {
    return encodePng(this.w, this.h, this.d)
  }
  /** Agrandissement entier (aperçus). */
  scaled(k, background = null) {
    const b = new Bitmap(this.w * k, this.h * k)
    for (let y = 0; y < b.h; y += 1) {
      for (let x = 0; x < b.w; x += 1) {
        const i = (Math.floor(y / k) * this.w + Math.floor(x / k)) * 4
        const a = this.d[i + 3]
        if (a) b.put(x, y, this.d.subarray(i, i + 4))
        else if (background) b.put(x, y, background)
      }
    }
    return b
  }
}

/** Dessine un calque : `draw(sheet)` puis ombrage et contour. */
export function layer(size, draw, { outline = OUTLINE, diagonal = false } = {}) {
  const sheet = new Sheet(size)
  draw(sheet)
  const bmp = Bitmap.fromSheet(sheet)
  return outline ? bmp.outlined(outline, { diagonal }) : bmp
}

/** Recentre un calque dans une toile `size` (au pixel près, léger biais vers le haut). */
export function centered(bmp, size = bmp.w) {
  const box = bmp.bounds()
  const out = new Bitmap(size)
  if (!box) return out
  const dx = Math.floor((size - box.w) / 2) - box.left
  const dy = Math.floor((size - box.h) / 2) - box.top
  return out.draw(bmp, dx, dy)
}
