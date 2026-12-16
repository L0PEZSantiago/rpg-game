// Génère les assets pixel-art du thème UI (cadres 9-slice, textures, pictos).
// Aucune dépendance : petit encodeur PNG + dessin procédural sur grille de pixels.
// Usage : node scripts/gen-ui-assets.mjs   →  src/ui/theme/gen/*.png
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/ui/theme/gen')
mkdirSync(OUT, { recursive: true })

/* ───────────── PNG ───────────── */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function encodePng(w, h, rgba) {
  const stride = w * 4 + 1
  const raw = Buffer.alloc(stride * h)
  for (let y = 0; y < h; y += 1) {
    raw[y * stride] = 0
    Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * stride + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

/* ───────────── Bitmap ───────────── */
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 255]
const CLEAR = [0, 0, 0, 0]

class Bmp {
  constructor(w, h) {
    this.w = w
    this.h = h
    this.d = new Uint8Array(w * h * 4)
  }
  set(x, y, c) {
    if (!c || x < 0 || y < 0 || x >= this.w || y >= this.h) return
    const i = (y * this.w + x) * 4
    this.d[i] = c[0]
    this.d[i + 1] = c[1]
    this.d[i + 2] = c[2]
    this.d[i + 3] = c[3] ?? 255
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return CLEAR
    const i = (y * this.w + x) * 4
    return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]]
  }
  opaque(x, y) {
    return this.get(x, y)[3] > 0
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) this.set(x + i, y + j, c)
  }
  each(fn) {
    for (let y = 0; y < this.h; y += 1) for (let x = 0; x < this.w; x += 1) fn(x, y)
  }
  /** Dessine un motif ASCII : `map` = lignes, `pal` = { char: couleur } ('.' = ignoré). */
  stamp(x0, y0, map, pal, { flipX = false, flipY = false } = {}) {
    const rows = map
    const h = rows.length
    const w = rows[0].length
    for (let j = 0; j < h; j += 1) {
      for (let i = 0; i < w; i += 1) {
        const ch = rows[flipY ? h - 1 - j : j][flipX ? w - 1 - i : i]
        if (ch === '.' || ch === ' ') continue
        this.set(x0 + i, y0 + j, ch === '_' ? CLEAR : pal[ch])
      }
    }
  }
  save(name) {
    writeFileSync(path.join(OUT, `${name}.png`), encodePng(this.w, this.h, this.d))
    return this
  }
}

/* ───────────── Bruit & tramage ───────────── */
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** Bruit de valeur périodique (raccord parfait tous les `period` pixels). */
function makeNoise(seed, period) {
  const rnd = mulberry32(seed)
  const grid = Float32Array.from({ length: period * period }, () => rnd())
  const smooth = (t) => t * t * (3 - 2 * t)
  return (x, y, cell) => {
    const n = Math.max(1, Math.round(period / cell))
    const fx = ((((x % period) + period) % period) / period) * n
    const fy = ((((y % period) + period) % period) / period) * n
    const x0 = Math.floor(fx)
    const y0 = Math.floor(fy)
    const tx = smooth(fx - x0)
    const ty = smooth(fy - y0)
    const v = (i, j) => grid[(j % n) * period + (i % n)]
    const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * tx
    const b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * tx
    return a + (b - a) * ty
  }
}
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]
/** Choisit un ton de la palette selon v∈[0,1] avec tramage ordonné. */
function dither(pal, v, x, y, strength = 1) {
  const t = (BAYER[y & 3][x & 3] / 16 - 0.47) * strength
  const idx = Math.round(Math.min(1, Math.max(0, v)) * (pal.length - 1) + t)
  return pal[Math.min(pal.length - 1, Math.max(0, idx))]
}

/* ───────────── Palette ───────────── */
const P = {
  outline: hex('#170c07'),
  // parchemin (sombre → clair)
  parch: ['#a87a45', '#c39a5e', '#d6b47a', '#e4c890', '#efd9a8'].map(hex),
  parchEdge: hex('#7d5630'),
  // bois sombre
  wood: ['#24150d', '#2f1c11', '#3b2416', '#48301d', '#573a24'].map(hex),
  woodLite: ['#4a2e1b', '#5a3922', '#6b452a', '#7c5233', '#8e603d'].map(hex),
  // cuivre / bronze
  copper: { o: hex('#2c1408'), s: hex('#6b3514'), m: hex('#a55a22'), h: hex('#d98b3a'), hh: hex('#f4bd6a') },
  // or / laiton
  gold: { o: hex('#3a1d08'), s: hex('#96591a'), m: hex('#d99a34'), h: hex('#f6cd6c'), hh: hex('#fff0b8') },
  // pierre
  stone: ['#14161b', '#1d2027', '#282c35', '#363b46', '#474d5a', '#5d6472'].map(hex),
  // roche de grotte (fond de page)
  cave: ['#0a0808', '#120e0c', '#1a1411', '#231b16', '#2d231c'].map(hex),
  red: { o: hex('#2a0705'), s: hex('#6e1c14'), m: hex('#a8301f'), h: hex('#d4563a'), hh: hex('#f39a78') },
  green: { o: hex('#0f1a08'), s: hex('#2f4d18'), m: hex('#4f7c28'), h: hex('#7fae43'), hh: hex('#bfe07e') },
  slate: { o: hex('#0c0e12'), s: hex('#2a2f39'), m: hex('#454c5a'), h: hex('#687080'), hh: hex('#98a1b3') },
}

/* ───────────── Briques de dessin ───────────── */
/**
 * Moulure rectangulaire biseautée. `rings` = couleurs de l'extérieur vers
 * l'intérieur pour les côtés éclairés (haut/gauche) ; inversé en bas/droite.
 */
function drawBand(b, inset, rings) {
  const n = rings.length
  const mid = rings[Math.floor(n / 2)]
  b.each((x, y) => {
    const dl = x - inset
    const dr = b.w - 1 - inset - x
    const dt = y - inset
    const db = b.h - 1 - inset - y
    const d = Math.min(dl, dr, dt, db)
    if (d < 0 || d >= n) return
    const lit = dt === d || dl === d
    const shade = db === d || dr === d
    let c
    if (lit && !shade) c = rings[d]
    else if (shade && !lit) c = rings[n - 1 - d]
    else c = d === 0 || d === n - 1 ? rings[0] : mid
    b.set(x, y, c)
  })
}

/** Bossage d'angle riveté (carré arrondi + cabochon). */
function drawBoss(b, x0, y0, s, metal, gem) {
  for (let j = 0; j < s; j += 1) {
    for (let i = 0; i < s; i += 1) {
      const edge = i === 0 || j === 0 || i === s - 1 || j === s - 1
      const corner = (i === 0 || i === s - 1) && (j === 0 || j === s - 1)
      let c
      if (corner) c = CLEAR
      else if (edge) c = metal.o
      else if ((i === 1 && j === s - 2) || (i === s - 2 && j === 1)) c = metal.m
      else if (i === 1 || j === 1) c = metal.h
      else if (i === s - 2 || j === s - 2) c = metal.s
      else c = metal.m
      b.set(x0 + i, y0 + j, c)
    }
  }
  const g = Math.floor(s / 2) - 1
  if (s >= 8) b.rect(x0 + g - 1, y0 + g - 1, 4, 4, metal.s)
  b.set(x0 + g, y0 + g, gem.hh)
  b.set(x0 + g + 1, y0 + g, gem.h)
  b.set(x0 + g, y0 + g + 1, gem.h)
  b.set(x0 + g + 1, y0 + g + 1, gem.s)
}

function fourCorners(b, s, fn) {
  fn(0, 0)
  fn(b.w - s, 0)
  fn(0, b.h - s)
  fn(b.w - s, b.h - s)
}

/* ───────────── Remplissages ───────────── */
function parchmentFill(seed, period, offset) {
  const n = makeNoise(seed, period)
  const speck = makeNoise(seed + 7, period)
  return (x, y, rim = 0) => {
    const u = x - offset
    const v = y - offset
    let val = 0.5 * n(u, v, period / 2) + 0.32 * n(u + 11, v + 5, period / 4) + 0.18 * n(u, v, period / 8)
    val = 0.44 + (val - 0.5) * 0.95 - rim
    let c = dither(P.parch, val, x, y, 0.45)
    if (speck(u * 3 + 1, v * 3 + 2, 2) > 0.95) c = P.parch[1]
    return c
  }
}

function woodFill(seed, period, offset, pal, plank = 12) {
  const n = makeNoise(seed, period)
  return (x, y) => {
    const u = x - offset
    const v = (((y - offset) % period) + period) % period
    const row = Math.floor(v / plank)
    const inRow = v % plank
    if (inRow === plank - 1) return pal[0] // joint
    // fil du bois : bruit étiré horizontalement, décalé par planche
    const grain = n(u * 0.35 + row * 17, v * 2.2 + row * 31, 4)
    const tone = n(u + row * 23, row * 13, period / 2)
    let val = 0.25 + grain * 0.45 + tone * 0.3
    if (inRow === 0) val += 0.16 // arête éclairée
    if (inRow === plank - 2) val -= 0.14
    return dither(pal, val, x, y, 0.7)
  }
}

function stoneFill(seed, period, offset, pal, { veins = true } = {}) {
  const n = makeNoise(seed, period)
  const crack = makeNoise(seed + 3, period)
  return (x, y) => {
    const u = x - offset
    const v = y - offset
    let val = 0.45 * n(u, v, period / 2) + 0.35 * n(u + 9, v + 3, period / 4) + 0.2 * n(u, v, period / 8)
    const k = crack(u, v, period / 4)
    if (veins && Math.abs(k - 0.5) < 0.018) val -= 0.4 // veines / fissures
    return dither(pal, val * 0.95, x, y, 0.9)
  }
}

/* ───────────── Panneaux 9-slice ───────────── */
/**
 * Panneau générique : coin `c` px, bord tuilable `e` px → image (2c+e)².
 * Le remplissage se raccorde parfaitement en mode `round`.
 */
function makePanel({ c, e, inset, rings, fill, rimDepth = 0, boss, studs }) {
  const size = c * 2 + e
  const b = new Bmp(size, size)
  const start = inset + rings.length
  b.each((x, y) => {
    const d = Math.min(x, y, size - 1 - x, size - 1 - y) - start
    if (d < 0) return
    const rim = rimDepth && d < rimDepth ? ((rimDepth - d) / rimDepth) * 0.38 : 0
    b.set(x, y, fill(x, y, rim))
  })
  drawBand(b, inset, rings)
  if (studs) {
    // rivets réguliers le long de la moulure (dans la partie tuilée)
    const r = inset + Math.floor(rings.length / 2)
    for (let t = c + Math.floor(studs.step / 2); t < c + e; t += studs.step) {
      for (const [x, y] of [[t, r], [t, size - 1 - r], [r, t], [size - 1 - r, t]]) {
        b.set(x, y, studs.color)
      }
    }
  }
  if (boss) fourCorners(b, boss.size, (x, y) => drawBoss(b, x, y, boss.size, boss.metal, boss.gem))
  return b
}

// Parchemin encadré de cuivre — panneau de contenu principal
makePanel({
  c: 12,
  e: 48,
  inset: 1,
  rings: [P.copper.o, P.copper.h, P.copper.m, P.copper.s, P.copper.o],
  fill: parchmentFill(11, 48, 12),
  rimDepth: 5,
  boss: { size: 9, metal: P.copper, gem: P.gold },
  studs: { step: 16, color: P.copper.hh },
}).save('panel-parchment')

// Bois sombre cerclé de cuivre — conteneurs, cartes, HUD
makePanel({
  c: 8,
  e: 48,
  inset: 1,
  rings: [P.copper.o, P.copper.h, P.copper.s, P.copper.o],
  fill: woodFill(23, 48, 8, P.wood),
  boss: { size: 6, metal: P.copper, gem: P.gold },
}).save('panel-wood')

// Bois sombre, cadre épais + cabochons — modales
makePanel({
  c: 12,
  e: 48,
  inset: 1,
  rings: [P.copper.o, P.gold.h, P.copper.m, P.copper.s, P.copper.o],
  fill: woodFill(29, 48, 12, P.wood),
  boss: { size: 9, metal: P.gold, gem: P.red },
  studs: { step: 16, color: P.gold.hh },
}).save('panel-wood-ornate')

// Pierre sculptée — barres de HUD, socles
makePanel({
  c: 8,
  e: 48,
  inset: 0,
  rings: [P.outline, P.stone[5], P.stone[2], P.outline],
  fill: stoneFill(31, 48, 8, P.stone.slice(1, 5)),
  boss: { size: 5, metal: P.slate, gem: P.slate },
}).save('panel-stone')

// Cuvette sombre — champs, emplacements, puits de liste, jauges
makePanel({
  c: 4,
  e: 16,
  inset: 0,
  rings: [P.copper.s, P.outline],
  fill: (x, y) => (y < 4 ? hex('#0e0805') : dither([hex('#140c08'), hex('#1b110b')], 0.5, x, y)),
}).save('panel-inset')

// Parchemin nu aux bords déchirés — infobulles, déroulants, toasts
{
  const c = 8
  const e = 32
  const size = c * 2 + e
  const b = new Bmp(size, size)
  const fill = parchmentFill(41, e, c)
  const jag = makeNoise(43, e)
  const cut = (t) => Math.round(jag(t - c, 0, 4) * 2.1 - 0.2) // 0..2 px mangés
  b.each((x, y) => {
    const dx = Math.min(x, size - 1 - x)
    const dy = Math.min(y, size - 1 - y)
    if (dx + dy < 3) return // coins rognés
    if (dy < cut(x) || dx < cut(y + 13)) return
    const d = Math.min(dx, dy)
    b.set(x, y, fill(x, y, d < 5 ? ((5 - d) / 5) * 0.34 : 0))
  })
  // liseré brûlé
  const edge = []
  b.each((x, y) => {
    if (!b.opaque(x, y)) return
    if (!b.opaque(x - 1, y) || !b.opaque(x + 1, y) || !b.opaque(x, y - 1) || !b.opaque(x, y + 1)) edge.push([x, y])
  })
  for (const [x, y] of edge) b.set(x, y, P.parchEdge)
  b.save('panel-scroll')
}

/* ───────────── Boutons 9-slice (c=5 → 16², centre uni étirable) ───────────── */
// Les bandes sont uniformes dans la zone étirée : le bouton reste net à toute taille.
function makeButton(name, metal, tones, { pressed = false, caps = null } = {}) {
  const size = 16
  const b = new Bmp(size, size)
  const last = size - 1
  const rows = pressed
    ? [null, metal.o, metal.s, tones.d, tones.m, ...Array(6).fill(tones.m), tones.m, tones.m, tones.l, metal.h, metal.o]
    : [metal.o, metal.hh, tones.l, tones.l, tones.m, ...Array(6).fill(tones.m), tones.d, metal.s, tones.lip, tones.lip, metal.o]
  const top = pressed ? 1 : 0
  b.each((x, y) => {
    const row = rows[y]
    if (!row) return
    const dx = Math.min(x, last - x)
    if (dx === 0 && (y === top || y === last)) return // coins arrondis
    let col = row
    if (dx === 0) col = metal.o
    else if (row !== metal.o && !caps) {
      const body = y > top + 1 && y < last - (pressed ? 1 : 3)
      if (body && x === 1) col = tones.l
      if (body && x === last - 1) col = tones.d
    }
    b.set(x, y, col)
  })
  if (caps) {
    // ferrures latérales rivetées
    const y0 = top + 1
    const y1 = last - (pressed ? 1 : 3)
    for (const x0 of [1, last - 3]) {
      for (let y = y0; y <= y1; y += 1) {
        b.set(x0, y, caps.h)
        b.set(x0 + 1, y, caps.m)
        b.set(x0 + 2, y, caps.s)
      }
      b.set(x0 + 1, y0 + 1, caps.hh)
      b.set(x0 + 1, y1 - 1, caps.hh)
    }
  }
  return b.save(name)
}
function shade(c, k) {
  return [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k), 255]
}
const tones = (l, m, d, lip) => ({ l: hex(l), m: hex(m), d: hex(d), lip: hex(lip) })
const BTN = {
  wood: [P.copper, tones('#7c5233', '#6b452a', '#573a24', '#2f1c11'), { caps: P.copper }],
  gold: [P.gold, tones('#f6cd6c', '#e2a93f', '#c4872a', '#7a4712'), {}],
  red: [P.red, tones('#c9482f', '#a8301f', '#8a2618', '#4a100c'), {}],
  green: [P.green, tones('#6f9f38', '#4f7c28', '#3f651f', '#1d3310'), {}],
  slate: [P.slate, tones('#5b6372', '#454c5a', '#373d49', '#1b1e25'), {}],
}
for (const [key, [metal, pal, opts]] of Object.entries(BTN)) {
  makeButton(`btn-${key}`, metal, pal, opts)
  makeButton(`btn-${key}-down`, metal, pal, { ...opts, pressed: true })
}

/* ───────────── Médaillon rond (badge d'icône) ───────────── */
function makeMedallion(name, metal, inner) {
  const s = 24
  const b = new Bmp(s, s)
  const cx = (s - 1) / 2
  b.each((x, y) => {
    const dx = x - cx
    const dy = y - cx
    const r = Math.hypot(dx, dy)
    if (r > 11.6) return
    const lightDir = (-dx - dy) / (r || 1) / Math.SQRT2 // +1 = haut-gauche
    let c
    if (r > 10.6) c = metal.o
    else if (r > 7.6) {
      // anneau biseauté
      if (r > 9.6) c = lightDir > 0.25 ? metal.h : lightDir < -0.25 ? metal.s : metal.m
      else if (r > 8.6) c = lightDir > 0.55 ? metal.hh : lightDir < -0.4 ? metal.s : metal.m
      else c = lightDir > 0.2 ? metal.s : lightDir < -0.3 ? metal.h : metal.m
    } else if (r > 6.8) c = metal.o
    else {
      const v = 0.5 + lightDir * -0.25 + (r / 7) * 0.15
      c = dither(inner, v, x, y, 0.8)
    }
    b.set(x, y, c)
  })
  return b.save(name)
}
makeMedallion('medallion', P.copper, [P.wood[0], P.wood[1], P.wood[2], P.wood[3]])
makeMedallion('medallion-gold', P.gold, [P.wood[2], P.wood[3], P.wood[4], P.woodLite[1]])
makeMedallion('medallion-stone', P.slate, [P.stone[0], P.stone[1], P.stone[2], P.stone[3]])

/* ───────────── Socle du pad directionnel (disque 48², croix gravée) ───────────── */
{
  const s = 48
  const b = new Bmp(s, s)
  const c = (s - 1) / 2
  const grain = makeNoise(71, s)
  b.each((x, y) => {
    const dx = x - c
    const dy = y - c
    const r = Math.hypot(dx, dy)
    if (r > 23.6) return
    const light = (-dx - dy) / (r || 1) / Math.SQRT2
    let col
    if (r > 22.6) col = P.copper.o
    else if (r > 19.6) {
      if (r > 21.6) col = light > 0.25 ? P.copper.h : light < -0.25 ? P.copper.s : P.copper.m
      else if (r > 20.6) col = light > 0.5 ? P.copper.hh : light < -0.4 ? P.copper.s : P.copper.m
      else col = light > 0.2 ? P.copper.s : light < -0.3 ? P.copper.h : P.copper.m
    } else if (r > 18.6) col = P.outline
    else {
      const arm = Math.min(Math.abs(dx), Math.abs(dy))
      const inCross = arm < 6.5
      const hub = r < 6.5
      const v = grain(x, y, 12) * 0.5 + (inCross ? 0.55 : 0.12) + (hub ? -0.2 : 0)
      col = dither(P.stone.slice(0, 5), v, x, y, 0.8)
      if (!hub && Math.abs(arm - 6.5) < 0.6) col = P.stone[0] // rainure de la croix
    }
    b.set(x, y, col)
  })
  b.save('pad-base')
}

/* ───────────── Pictos système ───────────── */
{
  // engrenage 16²
  const b = new Bmp(16, 16)
  const c = 7.5
  b.each((x, y) => {
    const dx = x - c
    const dy = y - c
    const r = Math.hypot(dx, dy)
    const a = Math.atan2(dy, dx)
    const tooth = Math.cos(a * 8) > 0.15
    const outer = tooth ? 7.6 : 5.9
    if (r > outer || r < 2.2) return
    const edge = r > outer - 1 || r < 3.2
    const light = (-dx - dy) / (r || 1) / Math.SQRT2
    b.set(x, y, edge ? P.gold.o : light > 0.3 ? P.gold.hh : light < -0.3 ? P.gold.s : P.gold.h)
  })
  b.save('ic-gear')
}

/* ───────────── Tringle de rouleau (3-slice horizontal, h=8) ───────────── */
{
  const cap = 7
  const e = 16
  const b = new Bmp(cap * 2 + e, 8)
  const rodRows = [null, P.outline, P.woodLite[4], P.woodLite[2], P.woodLite[1], P.woodLite[0], P.outline, null]
  for (let x = 3; x < b.w - 3; x += 1) for (let y = 0; y < 8; y += 1) b.set(x, y, rodRows[y])
  const knob = ['.oooo.', 'oHhhmo', 'ohhmso', 'ohmmso', 'ohmsso', 'ommsso', 'omssSo', '.oooo.']
  const pal = { o: P.gold.o, H: P.gold.hh, h: P.gold.h, m: P.gold.m, s: P.gold.s, S: shade(P.gold.s, 0.7) }
  b.stamp(0, 0, knob, pal)
  b.stamp(b.w - 6, 0, knob, pal, { flipX: true })
  b.save('scroll-rod')
}

/* ───────────── Séparateur ornemental (3-slice horizontal, h=7) ───────────── */
{
  const cap = 9
  const e = 14
  const b = new Bmp(cap * 2 + e, 7)
  for (let x = 6; x < b.w - 6; x += 1) {
    b.set(x, 3, P.copper.h)
    b.set(x, 4, P.copper.o)
  }
  const gem = ['...o...', '..oHo..', '.oHhmo.', 'oHhmmso', '.ohmso.', '..oso..', '...o...']
  const pal = { o: P.copper.o, H: P.gold.hh, h: P.gold.h, m: P.gold.m, s: P.gold.s }
  b.stamp(0, 0, gem, pal)
  b.stamp(b.w - 7, 0, gem, pal)
  b.save('divider')
}

/* ───────────── Pictos ───────────── */
function icon(name, map, pal) {
  const b = new Bmp(map[0].length, map.length)
  b.stamp(0, 0, map, pal)
  return b.save(name)
}
const goldPal = { o: P.gold.o, h: P.gold.hh, m: P.gold.h, s: P.gold.m }
const inkPal = { o: hex('#2a1608'), h: hex('#5a3418'), m: hex('#3d2110'), s: hex('#2a1608') }
const CHEVRON = ['ooooooooo', 'ohmmmmmso', '.ohmmmso.', '..ohmso..', '...oso...', '....o....']
icon('ic-chevron', CHEVRON, goldPal)
icon('ic-chevron-ink', CHEVRON, inkPal)
icon(
  'ic-check',
  ['.......oo', '......ohm', '.....ohmo', 'oo..ohmo.', 'ohoohmo..', 'omhhmo...', '.ommo....', '..oo.....'],
  goldPal,
)
// sceau de cire (bouton fermer)
{
  const s = 16
  const b = new Bmp(s, s)
  const cx = (s - 1) / 2
  b.each((x, y) => {
    const dx = x - cx
    const dy = y - cx
    const r = Math.hypot(dx, dy) + (((x * 7 + y * 13) % 5) - 2) * 0.12
    if (r > 7.7) return
    const light = (-dx - dy) / (Math.hypot(dx, dy) || 1) / Math.SQRT2
    let c
    if (r > 6.7) c = P.red.o
    else if (r > 5.2) c = light > 0.3 ? P.red.hh : light < -0.3 ? P.red.s : P.red.h
    else c = light > 0.5 ? P.red.h : P.red.m
    b.set(x, y, c)
  })
  const X = ['h....h', 'oh..ho', '.ohho.', '.hooh.', 'ho..oh', 'o....o']
  b.stamp(5, 5, X, { h: hex('#ffe3c8'), o: P.red.o })
  b.save('ic-seal-close')
}

/* ───────────── Textures tuilables ───────────── */
{
  const s = 96
  const b = new Bmp(s, s)
  const f = stoneFill(53, s, 0, P.cave, { veins: false })
  const big = makeNoise(59, s)
  b.each((x, y) => {
    const c = f(x, y)
    // grands blocs sombres pour casser la répétition
    b.set(x, y, big(x, y, 48) < 0.3 ? P.cave[Math.max(0, P.cave.indexOf(c) - 1)] ?? c : c)
  })
  b.save('tex-cave')
}
{
  const s = 48
  const b = new Bmp(s, s)
  const f = parchmentFill(11, s, 0)
  b.each((x, y) => b.set(x, y, f(x, y)))
  b.save('tex-parchment')
}
{
  const s = 48
  const b = new Bmp(s, s)
  const f = woodFill(23, s, 0, P.wood)
  b.each((x, y) => b.set(x, y, f(x, y)))
  b.save('tex-wood')
}

/* ───────────── Glyphes 16×16 : compétences, passifs, caractéristiques ───────────── */
// Dessinés sur 14×14 ; le contour sombre est ajouté automatiquement (dilatation d'un pixel).
function glyph(name, map, pal, outline = '#1a0f08') {
  const b = new Bmp(16, 16)
  b.stamp(1, 1, map, Object.fromEntries(Object.entries(pal).map(([key, value]) => [key, hex(value)])))
  const edge = hex(outline)
  const ring = []
  b.each((x, y) => {
    if (b.opaque(x, y)) return
    if (b.opaque(x - 1, y) || b.opaque(x + 1, y) || b.opaque(x, y - 1) || b.opaque(x, y + 1)) ring.push([x, y])
  })
  for (const [x, y] of ring) b.set(x, y, edge)
  return b.save(`gl-${name}`)
}

glyph(
  'flame',
  [
    '......m.......',
    '.....mm.......',
    '.....mmm......',
    '....mmmm..m...',
    '...mmhmmm.mm..',
    '..mmmhhmmmmm..',
    '..mmhhhhmmmm..',
    '.smmhhhhhmmms.',
    '.smmhhwwhhmms.',
    '.smmhhwwhhmms.',
    '.ssmmhhhhmmss.',
    '..ssmmhhmmss..',
    '...ssmmmmss...',
    '....ssssss....',
  ],
  { w: '#fff3c4', h: '#ffd24a', m: '#f08a24', s: '#c2401c' },
)
glyph(
  'bolt',
  [
    '.......mmmm...',
    '......mhhm....',
    '.....mhhm.....',
    '....mhhm......',
    '...mhhmmmmm...',
    '..mhhhhhhm....',
    '..mmmmhhm.....',
    '.....mhhm.....',
    '....mhhm......',
    '....mhm.......',
    '...mhm........',
    '...mm.........',
    '..sm..........',
    '..s...........',
  ],
  { h: '#fff6b8', m: '#ffd23a', s: '#d98b1a' },
)
glyph(
  'star',
  [
    '......mm......',
    '......mm......',
    '.....mhhm.....',
    '.....mhhm.....',
    '....mhhhhm....',
    'mmmmhhwwhhmmmm',
    '.mhhhwwwwhhhm.',
    '.smhhwwwwhhms.',
    'ssssmhwwhmssss',
    '....smhhms....',
    '.....smms.....',
    '.....smms.....',
    '......ss......',
    '......ss......',
  ],
  { w: '#fffbe0', h: '#ffe07a', m: '#e2a93f', s: '#96591a' },
)
glyph(
  'boot',
  [
    '....mmmmm.....',
    '....mhhhm.....',
    'ww..mhhmm.....',
    '....mhhmm.....',
    '.ww.mhhmm.....',
    '....mhhmm.....',
    'ww..mhhmmm....',
    '....mhhhmmmm..',
    '.w.mmhhhhhmmm.',
    '...mhhhhhhhhmm',
    '...mmmmmmmmmmm',
    '...sssssssssss',
    '...ss..sss..ss',
    '..............',
  ],
  { w: '#cfe8ff', h: '#c98b54', m: '#8a5630', s: '#4a2c16' },
)
// (deux empreintes de pas : la vitesse de déplacement sur la carte)
glyph(
  'steps',
  [
    '..............',
    '........mm....',
    '.......mhhm...',
    'ww.....mhhm...',
    '.......mhhm...',
    '.ww.....mm....',
    '...mm.........',
    '..mhhm..ss....',
    '..mhhm..ss....',
    '..mhhm........',
    'ww.mm.........',
    '..............',
    '...ss.........',
    '...ss.........',
  ],
  { w: '#cfe8ff', h: '#f3d9a4', m: '#c98b54', s: '#8a5630' },
)
glyph(
  'leaf',
  [
    '.........mmmm.',
    '.......mmhhhm.',
    '.....mmhhhhhm.',
    '....mhhhhhshm.',
    '...mhhhhhshhm.',
    '..mhhhhhshhhm.',
    '..mhhhhshhhm..',
    '.mhhhhshhhhm..',
    '.mhhhshhhhm...',
    '.mhhshhhmm....',
    '.mmshmmmm.....',
    '..smmm........',
    '.s............',
    's.............',
  ],
  { h: '#a8e05a', m: '#5aa02c', s: '#2f6418' },
)
glyph(
  'eye',
  [
    '..............',
    '..............',
    '....ssssss....',
    '..sswwwwwwss..',
    '.swwwmmmmwwws.',
    'swwwmmppmmwwws',
    'swwwmphppmwwws',
    'swwwmmppmmwwws',
    '.swwwmmmmwwws.',
    '..sswwwwwwss..',
    '....ssssss....',
    '..............',
    '..............',
    '..............',
  ],
  { w: '#fdf4dc', m: '#e2a93f', p: '#3a1c08', h: '#fff6c8', s: '#b98a4e' },
)
const DROP = [
  '......mm......',
  '......mm......',
  '.....mhmm.....',
  '.....mhmm.....',
  '....mhhmmm....',
  '....mhmmmm....',
  '...mhhmmmmm...',
  '..mhhmmmmmmm..',
  '..mhmmmmmmms..',
  '..mhmmmmmmms..',
  '..mmmmmmmmss..',
  '...mmmmmmss...',
  '....sssss.....',
  '..............',
]
glyph('blood', DROP, { h: '#ff9a8a', m: '#d8372f', s: '#7d1714' })
glyph('mana', DROP, { h: '#b8e0ff', m: '#3b7fe0', s: '#1b3f8f' })
glyph(
  'moon',
  [
    '.....mmmm.....',
    '...mmhhm......',
    '..mhhhm.......',
    '.mhhhm........',
    '.mhhm.....w...',
    'mhhhm....www..',
    'mhhhm.....w...',
    'mhhhm........m',
    'mhhhhm......mm',
    '.mhhhhm....mm.',
    '.mhhhhhmmmmhm.',
    '..mhhhhhhhhm..',
    '...mmhhhhmm...',
    '.....mmmm.....',
  ],
  { w: '#fffbe0', h: '#e6ecff', m: '#8fa6e8' },
)
glyph(
  'lock',
  [
    '....mmmmmm....',
    '...mhhhhhhm...',
    '..mhm....mhm..',
    '..mh......hm..',
    '..mh......hm..',
    '.mmmmmmmmmmmm.',
    '.mhhhhhhhhhhm.',
    '.mhmmmkkmmmsm.',
    '.mhmmmkkmmmsm.',
    '.mhmmmmkmmmsm.',
    '.mhmmmmkmmmsm.',
    '.mhmmmmmmmmsm.',
    '.mssssssssssm.',
    '.mmmmmmmmmmmm.',
  ],
  { h: '#c9ced8', m: '#7d8594', s: '#4a505c', k: '#1a0f08' },
)
glyph(
  'target',
  [
    '......mm......',
    '....mmmmmm....',
    '...mm.mm.mm...',
    '..mm..mm..mm..',
    '.mm...mm...mm.',
    '.m..........m.',
    'mmmmm.hh.mmmmm',
    'mmmmm.hh.mmmmm',
    '.m..........m.',
    '.mm...mm...mm.',
    '..mm..mm..mm..',
    '...mm.mm.mm...',
    '....mmmmmm....',
    '......mm......',
  ],
  { h: '#ffe07a', m: '#e0584a' },
)
glyph(
  'up',
  [
    '......mm......',
    '.....mhhm.....',
    '....mhhhhm....',
    '...mhhhhhhm...',
    '..mhhhhhhhhm..',
    '.mmmmhhhhmmmm.',
    '....mhhhhm....',
    '....mhhhhm....',
    '....mhhhhm....',
    '....mhhhhm....',
    '....mhhhhm....',
    '....mhhhhm....',
    '....ssssss....',
    '..............',
  ],
  { h: '#d3f08a', m: '#8fc43a', s: '#4a7318' },
)
glyph(
  'plus',
  [
    '.....mmmm.....',
    '.....mhhm.....',
    '.....mhhm.....',
    '.....mhhm.....',
    '.....mhhm.....',
    'mmmmmmhhmmmmmm',
    'mhhhhhhhhhhhhm',
    'mhhhhhhhhhhhhm',
    'mssssmhhmssssm',
    '.....mhhm.....',
    '.....mhhm.....',
    '.....mhhm.....',
    '.....mssm.....',
    '.....mmmm.....',
  ],
  { h: '#b8f5a0', m: '#4fb04a', s: '#2a6a2c' },
)
glyph(
  'shield',
  [
    '.mmmmmmmmmmmm.',
    '.mhhhhhmssssm.',
    '.mhhhhhmssssm.',
    '.mhhwwhmsssm..',
    '.mhhwwhmsssm..',
    '.mhhhhhmsssm..',
    '.mhhhhhmsssm..',
    '.mmmmmmmmmmm..',
    '..mhhhhmsssm..',
    '..mhhhhmssm...',
    '...mhhhmssm...',
    '....mhhmsm....',
    '.....mhmm.....',
    '......mm......',
  ].map((row) => row.slice(0, 14)),
  { w: '#ffffff', h: '#9cc4f0', m: '#e2a93f', s: '#3b6fb8' },
)
// la Provocation du guerrier : un bouclier rouge frappé d'un « ! »
glyph(
  'taunt',
  [
    '.mmmmmmmmmmmm.',
    '.mrrrrrrrrrrm.',
    '.mrrrrwwrrrrm.',
    '.mrrrrwwrrrrm.',
    '.mrrrrwwrrrm..',
    '.mrrrrwwrrrm..',
    '.mrrrrwwrrrm..',
    '.msssswwsssm..',
    '..mssssssssm..',
    '..mssswwssm...',
    '...msswwssm...',
    '....mssssm....',
    '.....msmm.....',
    '......mm......',
  ],
  { w: '#fff3dc', r: '#e0492f', m: '#e2a93f', s: '#a32a1c' },
)
glyph(
  'skull',
  [
    '...mmmmmmmm...',
    '..mhhhhhhhhm..',
    '.mhhhhhhhhhhm.',
    '.mhhhhhhhhhhm.',
    '.mhkkkhhkkkhm.',
    '.mhkkkhhkkkhm.',
    '.mhhkkhhkkhhm.',
    '.mhhhhkkhhhhm.',
    '..mhhhkkhhhm..',
    '..mmhhhhhhmm..',
    '...mhkhkhkm...',
    '...mhkhkhkm...',
    '...mmmmmmmm...',
    '..............',
  ],
  { h: '#f1e6d0', m: '#b9a88a', k: '#2a1608' },
)
glyph(
  'hourglass',
  [
    '.mmmmmmmmmmmm.',
    '.mssssssssssm.',
    '..mhhhhhhhhm..',
    '..mhyyyyyyhm..',
    '...mhyyyyhm...',
    '....mhyyhm....',
    '.....mhym.....',
    '.....mhym.....',
    '....mh.yhm....',
    '...mh..y.hm...',
    '..mh..yyy.hm..',
    '..mhyyyyyyhm..',
    '.mssssssssssm.',
    '.mmmmmmmmmmmm.',
  ],
  { h: '#cfe8ff', m: '#96591a', s: '#e2a93f', y: '#ffd24a' },
)
glyph(
  'orb',
  [
    '....mmmmmm....',
    '..mmhhhhhhmm..',
    '.mhhwwhhhhhhm.',
    '.mhwwhhhhhhsm.',
    'mhhwhhhhhhhssm',
    'mhhhhhhhhhhssm',
    'mhhhhhhhhhsssm',
    'mhhhhhhhhhsssm',
    'mhhhhhhhhssssm',
    '.mhhhhhhsssss.',
    '.mhhhhssssssm.',
    '..mmssssssmm..',
    '....mmmmmm....',
    '..............',
  ].map((row) => row.padEnd(14, '.').slice(0, 14)),
  { w: '#ffffff', h: '#7cc0ff', m: '#1b3f8f', s: '#3b7fe0' },
)

glyph(
  'hammer',
  [
    '..............',
    '...hhhhhhh....',
    '..hmmmmmmmh...',
    '..hmmmmmmmms..',
    '..hmmmmmmmms..',
    '..smmmmmmmss..',
    '...sssbbsss...',
    '......bw......',
    '......bw......',
    '......bw......',
    '......bw......',
    '......bw......',
    '......bw......',
    '......bb......',
  ],
  { h: '#e8eef2', m: '#a9b4bd', s: '#5d6873', w: '#c98a4a', b: '#7a4a22' },
)
glyph(
  'dice',
  [
    '..............',
    '.hhhhhhhhhhhh.',
    '.hmmmmmmmmmms.',
    '.hmkkmmmmkkms.',
    '.hmkkmmmmkkms.',
    '.hmmmmmmmmmms.',
    '.hmmmmkkmmmms.',
    '.hmmmmkkmmmms.',
    '.hmmmmmmmmmms.',
    '.hmkkmmmmkkms.',
    '.hmkkmmmmkkms.',
    '.hmmmmmmmmmms.',
    '.ssssssssssss.',
    '..............',
  ],
  { h: '#fff6dc', m: '#efd9a8', s: '#b98a4e', k: '#3a1d08' },
)
glyph(
  'check',
  [
    '..............',
    '..............',
    '...........hh.',
    '..........hmm.',
    '.........hmms.',
    '........hmms..',
    '.hh....hmms...',
    '.hmh..hmms....',
    '.smmhhmms.....',
    '..smmmms......',
    '...smms.......',
    '....ss........',
    '..............',
    '..............',
  ],
  { h: '#e6ffb0', m: '#8fc43a', s: '#4a7318' },
)
glyph(
  'cross',
  [
    '..............',
    '..hh......hh..',
    '.hmmh....hmmh.',
    '.smmmh..hmmms.',
    '..smmmhhmmms..',
    '...smmmmmms...',
    '....hmmmms....',
    '...hmmmmmmh...',
    '..hmmmssmmmh..',
    '.hmmms..smmmh.',
    '.smms....smms.',
    '..ss......ss..',
    '..............',
    '..............',
  ],
  { h: '#ffb0a0', m: '#d8372f', s: '#7d1714' },
)
glyph(
  'scroll',
  [
    '..............',
    '..hhhhhhhhhh..',
    '.hmmmmmmmmmmh.',
    '.sbbbbbbbbbbs.',
    '..hmmmmmmmmh..',
    '..hmkkkkkkmh..',
    '..hmmmmmmmmh..',
    '..hmkkkkkmmh..',
    '..hmmmmmmmmh..',
    '..hmkkkkkkmh..',
    '.hmmmmmmmmmmh.',
    '.hmmmmmmmmmmh.',
    '.sbbbbbbbbbbs.',
    '..............',
  ],
  { h: '#fff6dc', m: '#efd9a8', s: '#96591a', b: '#b98a4e', k: '#7a4a22' },
)

/* ───────────── Icônes d'objets en SVG pixel-art (assets/Icons) ─────────────
   Remplacent d'anciens pictos vectoriels plats et mal cadrés. Le fichier garde
   son nom : les sauvegardes qui pointent dessus en profitent sans migration.
   Le dessin occupe tout le carré (contour compris) : il est centré d'office. */
const ICONS_OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/Icons')

function pixelSvg(name, map, pal, outline = '#1a0f08') {
  const rows = map.map((row) => row.padEnd(map[0].length, '.'))
  const size = Math.max(rows.length, rows[0].length) + 2
  const b = new Bmp(size, size)
  const x0 = Math.floor((size - rows[0].length) / 2)
  const y0 = Math.floor((size - rows.length) / 2)
  b.stamp(x0, y0, rows, Object.fromEntries(Object.entries(pal).map(([key, value]) => [key, hex(value)])))
  const edge = hex(outline)
  const ring = []
  b.each((x, y) => {
    if (b.opaque(x, y)) return
    if (b.opaque(x - 1, y) || b.opaque(x + 1, y) || b.opaque(x, y - 1) || b.opaque(x, y + 1)) ring.push([x, y])
  })
  for (const [x, y] of ring) b.set(x, y, edge)

  const toHex = (c) => `#${[c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`
  const rects = []
  for (let y = 0; y < size; y += 1) {
    let x = 0
    while (x < size) {
      if (!b.opaque(x, y)) {
        x += 1
        continue
      }
      const color = toHex(b.get(x, y))
      let run = 1
      while (x + run < size && b.opaque(x + run, y) && toHex(b.get(x + run, y)) === color) run += 1
      rects.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${color}"/>`)
      x += run
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${rects.join('')}</svg>\n`
  writeFileSync(path.join(ICONS_OUT, `${name}.svg`), svg)
}

// Pierre d'esprit : gemme taillée, couronne claire et culasse sombre.
pixelSvg(
  'spirit_stone',
  [
    '..............',
    '...hhhhhhhh...',
    '..hwwhhhmmmm..',
    '.hwwhhhhmmmmm.',
    'hhwhhhhhmmmmms',
    'mmmmmmmmssssss',
    '.mhhmmmmmssss.',
    '.mmhhmmmmssss.',
    '..mmhmmmmsss..',
    '..smmhmmssss..',
    '...smmmmsss...',
    '....smmsss....',
    '.....smss.....',
    '......ss......',
  ],
  { w: '#ffffff', h: '#e2ccff', m: '#a46be8', s: '#5b2aa3' },
)

// Éclat de stabilité : un cristal dressé et ses deux petits éclats.
pixelSvg(
  'stability_shard',
  [
    '......hh......',
    '.....hwwm.....',
    '.....hwhm.....',
    '....hwwhms....',
    '....hwhmms....',
    '....hwhmms....',
    '....hwhmms....',
    '.h..hwhmms..h.',
    'hwm.hwhmms.hwm',
    'hwm.hwhmms.hmm',
    'hmm.hhmmms.hms',
    'hms.hmmmms.mms',
    '.ss..smms..ss.',
    '......ss......',
  ],
  { w: '#ffffff', h: '#b8fff6', m: '#4fd0c6', s: '#1c7f86' },
)

// Burin d'esprit : lame d'acier en bas à gauche, manche de bois en haut à droite.
pixelSvg(
  'spirit_chisel',
  [
    '..........bb..',
    '.........bwwb.',
    '........bwwkb.',
    '.......bwwkb..',
    '......bwwkb...',
    '.....ggkkb....',
    '....hggg......',
    '...hwmgs......',
    '..hwmms.......',
    '.hwmms........',
    'hwmms.........',
    'hmms..........',
    'mss...........',
    '..............',
  ],
  { w: '#e2a35c', k: '#9a5a26', b: '#5c3212', g: '#ffd24a', h: '#f2f6fa', m: '#aab6c2', s: '#5d6873' },
)

// Autel lunaire : croissant et étoile au-dessus d'un socle de pierre gravé de runes.
pixelSvg(
  'lunar_altar',
  [
    '.........mmmm.........',
    '.......mhhhm..........',
    '......mhhhm...........',
    '......mhhm.......w....',
    '.....mhhhm......www...',
    '.....mhhhm.......w....',
    '......mhhhm.....m.....',
    '......mhhhhmmmmmm.....',
    '.......mhhhhhhhm......',
    '.........mmmmm........',
    '......................',
    '...aaaaaaaaaaaaaaaa...',
    '...abbbbbbbbbbbbbbc...',
    '....cccccccccccccc....',
    '.....abbbgbbgbbbc.....',
    '.....abbbbggbbbbc.....',
    '.....abbbgbbgbbbc.....',
    '.....abbbbbbbbbbc.....',
    '...aaaaaaaaaaaaaaaa...',
    '..abbbbbbbbbbbbbbbbc..',
    '..cccccccccccccccccc..',
    '......................',
  ],
  { w: '#fffbe0', h: '#e6ecff', m: '#8fa6e8', a: '#c3c9dc', b: '#838ca8', c: '#4c5372', g: '#8ff3ea' },
  '#12101c',
)

console.log(`[gen-ui-assets] écrit dans ${path.relative(process.cwd(), OUT)}`)
