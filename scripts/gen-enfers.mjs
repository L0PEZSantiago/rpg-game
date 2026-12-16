// npm run gen:enfers — pixel art original, sans paquet de dessin.
// Repère du combat : 64 x 64, pieds à y=47. Les cinématiques ont leur propre cadrage.
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { encodePng } from './pixel-png.mjs'
import { CERBERUS_FORMS, MONSTER_FRAMES } from '../src/game/data/monsterSprites.js'

const round = Math.round,
  { sin, PI } = Math
function sheet(path, w, h, n, paint) {
  const data = Buffer.alloc(w * n * h * 4)
  for (let i = 0; i < n; i++) {
    function rect(c, x, y, width = 1, height = 1) {
      const rgba = (parseInt(c, 16) * 256 + 255) >>> 0
      for (let v = Math.max(0, round(y)); v < Math.min(h, round(y + height)); v++)
        for (let u = Math.max(0, round(x)); u < Math.min(w, round(x + width)); u++)
          data.writeUInt32BE(rgba, 4 * (v * w * n + i * w + u))
    }
    function line(c, x, y, a, b, size = 1) {
      const d = Math.max(1, Math.abs(a - x), Math.abs(b - y))
      for (let j = 0; j <= d; j++) rect(c, x + ((a - x) * j) / d, y + ((b - y) * j) / d, size, size)
    }
    function poly(c, ...p) {
      const ys = p.filter((_, k) => k % 2)
      for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
        const xs = []
        for (let j = 0; j < p.length; j += 2) {
          const x1 = p[j],
            y1 = p[j + 1],
            x2 = p[(j + 2) % p.length],
            y2 = p[(j + 3) % p.length]
          if (y1 > y !== y2 > y) xs.push(round(x1 + ((x2 - x1) * (y - y1)) / (y2 - y1)))
        }
        xs.sort((a, b) => a - b)
        for (let j = 0; j < xs.length; j += 2) rect(c, xs[j], y, xs[j + 1] - xs[j] + 1)
      }
      for (let j = 0; j < p.length; j += 2)
        line(c, p[j], p[j + 1], p[(j + 2) % p.length], p[(j + 3) % p.length])
    }
    function oval(c, x, y, a, b = a) {
      for (let v = -b; v <= b; v++) {
        const d = round(Math.sqrt(1 - (v * v) / (b * b)) * a)
        rect(c, x - d, y + v, 2 * d + 1)
      }
    }
    function at(x, y, sign = 1) {
      const xy = (p) => p.map((v, k) => (k % 2 ? y + v : x + v * sign))
      return {
        r: (c, u, v, a = 1, b = 1) => rect(c, x + u * sign - (sign < 0 ? a - 1 : 0), y + v, a, b),
        l: (c, ...p) => line(c, ...xy(p)),
        p: (c, ...p) => poly(c, ...xy(p)),
        o: (c, u, v, a, b) => oval(c, x + sign * u, y + v, a, b),
      }
    }
    paint({ rect, line, poly, oval, at }, i, n)
  }
  mkdirSync(dirname('.' + path), { recursive: true })
  writeFileSync('.' + path, encodePng(w * n, h, data))
}

const ink = '0b0816',
  shade = '221827',
  fur = '403044',
  rim = '735062',
  silver = 'ad8691',
  ember = 'a42927',
  flame = 'fb5922',
  light = 'ffb332',
  fire = 'ffed94',
  white = 'fff4d0',
  bone = 'ddb67c',
  brass = 'a4582f',
  gold = 'efa642'
const sides = [-1, 1]
function blaze(d, x, y, h, i) {
  for (let j = 0; j < h; j++) {
    const dx = round(sin((j + i) * 0.86) * (j / h) * 2)
    const w = Math.min(3, Math.floor((h - j) * 0.37))
    d.rect(j > h * 0.55 ? flame : ember, x + dx - w, y - j, w * 2 + 1)
    if (w > 0) d.rect(j > h * 0.5 ? light : flame, x + dx - w + 1, y - j, w * 2 - 1)
    if (j < h * 0.55) d.rect(j < h * 0.35 ? fire : light, x + dx, y - j)
  }
}

// Têtes latérales de profil. Les mâchoires ont chacune leur temps de morsure.
function profile(d, x, y, s, wake, jaw, i) {
  const { r, l, p, o } = d.at(x, y, s)
  p(
    ink,
    -8,
    -4,
    -7,
    -13,
    0,
    -8,
    4,
    -7,
    7,
    -2,
    11,
    -1,
    10,
    4,
    4,
    5,
    0,
    9,
    -7,
    8,
    -11,
    5,
    -8,
    4,
    -11,
    0,
  )
  p(fur, -7, -5, -6, -10, -1, -6, 3, -5, 6, -1, 9, 0, 9, 2, 2, 3, -4, 7, -8, 5, -6, 2, -9, 1)
  p(shade, -6, -9, -5, -5, -2, -5)
  l(rim, -7, -12, -2, -7)
  p(rim, -4, -5, 3, -6, 5, -2, 0, -3)
  p(ink, -5, -5, -2, -2, 4, -2, 2, 0, -3, 1)
  l(wake ? flame : ember, -3, -3, 2, -1)
  if (wake) r(fire, 0, -2, 2, 1)
  p(ink, -1, 3, 7, 3, 9, 5 + jaw, 6, 6 + jaw, 0, 6 + jaw, -3, 3)
  l(wake ? flame : ember, 0, 4, 6, 4 + jaw)
  if (jaw) l(light, 1, 4, 5, 3 + jaw)
  l(rim, 2, 6 + jaw, 7, 5 + jaw)
  p(ink, 3, -1, 11, 0, 10, 3, 1, 3)
  r(rim, 3, 0, 5, 2)
  r(shade, 4, 1, 4)
  r(silver, 8, 0, 2)
  r(white, 6, 3, 1, 2)
  r(bone, 2, 3)
  r(white, 7, 4 + jaw)
  if (wake) {
    l(flame, -6, 1, -4, 3)
    l(light, -6, 3, -7, 5)
    blaze(d, x - s * 3, y - 6, 4 + (i % 3), i)
  }
}

// Masque central, cornes annelées, sourcils plongeants, truffe et doubles canines.
function alphaHead(d, x, y, jaw, phase, i, down, turn) {
  const { r, o, p } = d.at(x, y)
  o(ink, 0, 0, 11, 9)
  o(fur, 0, -1, 9, 7)
  for (const s of sides) {
    const { p, l, r } = d.at(x, y, s)
    p(ink, 5, -5, 12, -10, 11, -2, 9, 0, 13, 5, 9, 5, 10, 9, 4, 7)
    p(fur, 7, -4, 11, -8, 9, -1, 7, 0, 10, 4, 7, 3, 8, 7, 4, 4)
    p(ink, 2, -6, 6, -11, 9, -15, 8, -7, 5, -3)
    p(brass, 3, -6, 8, -13, 7, -7, 5, -4)
    l(bone, 4, -7, 8, -13)
    l(white, 7, -12, 8, -14)
    l(ink, 5, -8, 7, -7)
    l(ink, 4, -6, 6, -5)
    l(rim, 1, -5, 4, -4)
    p(ink, 1, -1, 8, -4, 6, 0, 3, 2, 1, 1)
    l(down ? rim : flame, 2, 0, 7, -3)
    if (!down) {
      l(fire, 2, 0, 5, -1)
      r(white, 4, -1)
    }
    l(rim, 8, -1, 5, 2)
    l(phase > 1 ? flame : brass, 9, 2, 7, 4)
  }
  p(ink, -6, 5, 5, 5, 5, 8 + jaw, 3, 10 + jaw, -3, 10 + jaw, -5, 8 + jaw)
  r(ember, -4, 6, 9, 2 + jaw)
  if (!down) {
    r(flame, -3, 7, 7, 1 + jaw)
    r(light, -2, 7 + jaw, 5)
    if (jaw > 1) r(fire, -1, 6 + jaw, 3)
  }
  for (const s of sides) {
    const { r, p } = d.at(x + turn, y, s)
    p(shade, 0, -2, 3, 2, 6, 3, 6, 5, 2, 6, 0, 5)
    p(rim, 1, 1, 5, 3, 5, 4, 1, 3)
    p(white, 3, 5, 5, 5, 4, 8)
    r(bone, 1, 6)
    r(white, 2, 8 + jaw)
  }
  r(ink, turn - 3, 2, 7, 2)
  r(ink, turn - 2, 4, 5)
  r(rim, turn - 2, 2, 3)
  p(phase > 1 ? flame : brass, 0, -8, -1, -5, 0, -2, 1, -5)
  r(fire, 0, -6, 1, 2)
}

function hound(phase, pose, ground = 47, center = 32) {
  return (d, i, n) => {
    const wave = (2 * PI * i) / n,
      walk = pose === 'map-walk',
      front = pose.startsWith('map')
    const rising = pose === 'rise'
    const lift = rising
      ? [0, 0, 0, 1, 1, 2, 3, 4, 5, 5, 4, 3, 5, 8, 12, 16, 19, 20, 19, 18, 17, 16, 15, 15][i]
      : 0
    const down = (rising && i < 10) || pose === 'wounded' || pose === 'fall' || pose === 'death'
    const bite = pose === 'attack' ? [0, -1, -2, -1, 1, 2, 2, 1, 0, 0][i] : 0
    const casting = pose === 'cast' || pose === 'roar'
    const surge = rising
      ? Math.max(0, Math.min(5, lift - 12))
      : casting
        ? round(3 * sin((PI * i) / n))
        : 0
    const hit = pose === 'hit' ? [0, 3, 2, 1, 0][i] : 0
    const fall = rising
      ? 10 - Math.round(lift * 0.72)
      : pose === 'wounded'
        ? 5
        : down
          ? round((10 * i) / (n - 1))
          : 0
    const low = rising ? Math.min(1, Math.max(0, (lift - 7) / 9)) : down ? i / (n - 1) : 0
    const stride = walk ? round(3 * sin(wave)) : 0
    const x = center + bite - hit + (front || bite > 0 ? 0 : 1)
    const y =
      ground -
      28 +
      round(sin(wave + (front ? 1.8 : 0))) +
      fall -
      (surge ? 1 : 0) +
      Math.abs(bite) +
      hit
    const heat = phase + surge
    const yaw = front || bite > 0 ? 0 : 1
    const lean = rising ? 2 - Math.round(lift * 0.44) : pose === 'roar' ? -4 : 0
    const mid = y + lean
    const { oval, rect, line } = d
    // Contre-jour et crinière de flammes
    if (!down)
      for (let k = -4; k <= 4; k++) {
        let height = round((heat + 2) * 1.6 + sin(wave + k * 2) * 2)
        if (phase === 1 && Math.abs(k) > 1 && !casting) continue
        const bottom = mid - 4 + Math.abs(k) * 2
        blaze(d, x + k * 5, bottom, Math.min(bottom, height + (phase === 3 ? 8 : 4)), i + k * 2)
      }
    oval(ink, x, y + 12, 21, Math.min(14, ground - y - 12))
    oval(shade, x, y + 12, 19, Math.min(13, ground - y - 12))
    for (const s of sides) {
      const { p, l } = d.at(x, y, s)
      p(ink, 0, 9, 10, 3, 20, 6, 24, 14, 20, 13, 22, 17, 13, 16, 6, 19, 0, 18)
      p(fur, 1, 10, 11, 5, 18, 6, 21, 12, 17, 11, 19, 15, 12, 14, 6, 17)
      l(rim, 15, 7, 20, 11)
      const footX = center + s * (12 + round(low * 5)) + stride * s + (s > 0 ? bite : 0)
      const footY = ground - Math.max(0, stride * s) - (s === 1 && bite < 0 ? 3 : 0)
      const a = footX - x,
        b = footY - y
      d.poly(
        ink,
        x + s * 6,
        y + 11,
        x + s * 17,
        y + 9,
        x + a + s * 4,
        y + b - 1,
        x + a - s * 5,
        y + b - 1,
      )
      d.poly(
        fur,
        x + s * 9,
        y + 13,
        x + s * 16,
        y + 11,
        x + a + s * 3,
        y + b - 3,
        x + a - s * 3,
        y + b - 3,
      )
      const paw = d.at(footX, footY, s)
      paw.p(ink, -6, 0, -5, -5, -2, -7, 4, -6, 7, -2, 7, 0)
      paw.p(fur, -4, -1, -3, -5, 2, -5, 5, -2, 5, -1)
      paw.r(ink, -5, -8, 10, 3)
      paw.r(brass, -4, -8, 8, 2)
      paw.r(gold, -3, -8, 4)
      for (let k = -2; k <= 4; k += 3) {
        paw.r(ink, k - 1, -3, 2, 3)
        paw.r(bone, k, -2, 2)
        paw.r(white, k + 1, -1)
      }
      const awake = rising
        ? phase >= (s > 0 ? 2 : 3) && i >= (s > 0 ? 7 : 10)
        : phase >= (s > 0 ? 2 : 3) && !down
      const snap = pose === 'attack' ? Math.max(0, 4 - Math.abs(i - (s === 1 ? 4 : 6)) * 2) : surge
      const hx = x + s * (15 + (front ? 0 : 1)) + yaw,
        hy =
          y +
          5 +
          (rising ? Math.round(2 * Math.sin(wave * 2 + s)) : 0) +
          (awake ? -2 : 1) +
          round(sin(wave + s)) -
          (casting ? 2 : 0) +
          lean
      profile(d, hx, hy, s, awake, snap, i)
      // Collier clouté et chaîne brisée.
      const collar = d.at(hx, hy + 8, s)
      collar.l(ink, -7, -1, 5, 2)
      collar.l(brass, -7, 0, 5, 3)
      collar.l(gold, -7, 1, 5, 4)
      for (let j = 0; j < 3; j++) collar.r(white, -4 + j * 4, 2 + j)
      const links = Math.max(0, 4 - phase)
      for (let j = 0; j < links; j++) {
        const u = hx + s * (5 + j * 2),
          v = Math.min(ground - 3, hy + 13 + j * 3)
        oval(ink, u, v, 2, 2)
        rect(silver, u - 1, v - 1, 2, 1)
        rect(rim, u + 1, v, 1, 2)
      }
    }
    if (phase === 3 && !down) {
      for (const s of sides) {
        const sigil = d.at(x, y, s)
        sigil.l(ember, 6, 13, 13, 17)
        sigil.l(flame, 7, 13, 13, 16)
        sigil.l(light, 11, 15, 12, 17)
        blaze(d, x + s * 18, y + 15, 6 + (i % 3), i)
      }
    }
    const chestY = Math.min(ground - 5, y + 17)
    for (const s of sides) {
      const { p, l, r } = d.at(x, chestY, s)
      p(ink, 0, 5, 10, -4, 8, -9, 0, -3)
      l(brass, 0, 2, 10, -6)
      l(gold, 0, 1, 10, -7)
      for (let j = 0; j < 3; j++) r(white, 2 + j * 3, -1 - j * 2)
    }
    oval(ink, x, chestY + 1, 4, 4)
    oval(gold, x, chestY + 1, 3, 3)
    oval(ember, x, chestY + 1, 2, 2)
    rect(down ? rim : fire, x, chestY - 1, 1, 4)
    alphaHead(
      d,
      x + yaw,
      mid,
      down ? 0 : Math.max(surge, Math.max(0, bite), phase === 3 ? 1 : 0),
      phase,
      i,
      down,
      yaw,
    )
    if (heat > 2 && !down)
      for (let j = 0; j < 7; j++) {
        const py = mid + 8 - ((i * 3 + j * 5) % 24)
        if (py > 0) rect(j % 2 ? light : flame, center + (j % 2 ? 1 : -1) * (20 + j), py)
      }
  }
}

// L'éveil est une montée en vingt-quatre poses. Les antérieurs s'écartent,
// l'épaule pousse d'abord, les trois cous se détendent l'un après l'autre.
for (const phase of [2, 3]) {
  sheet('/assets/sprites/cerberus/rise-' + phase + '.png', 80, 80, 24, hound(phase, 'rise', 74, 40))
}

// Profil de la gueule qui s'éveille. Le museau et la mâchoire sont articulés
// indépendamment de la paupière. Les deux côtés du plan III se font face.
sheet('/assets/sprites/cerberus/watch.png', 96, 80, 12, (d, i) => {
  const jaw = [0, 0, 0, 0, 1, 1, 2, 3, 5, 7, 9, 10][i]
  const { p, l, r } = d.at(0, -Math.floor(jaw / 3))
  p(ink, 0, 8, 7, 11, 4, 0, 34, 13, 48, 17, 64, 32, 89, 37, 94, 44, 90, 52, 61, 57, 38, 77, 0, 79)
  p(shade, 0, 13, 15, 19, 10, 5, 32, 15, 45, 19, 65, 35, 85, 40, 78, 50, 59, 48, 39, 75, 0, 82)
  p(fur, 7, 2, 29, 14, 39, 23, 26, 21, 17, 17)
  p(ink, 12, 8, 23, 15, 28, 21, 18, 18)
  p(rim, 29, 14, 47, 18, 63, 33, 40, 25, 22, 25, 36, 21)
  p(fur, 19, 28, 40, 24, 71, 37, 51, 43, 43, 54, 30, 62, 38, 47, 23, 52, 32, 43, 12, 47)
  p(ink, 18, 21, 32, 29, 55, 34, 46, 41, 38, 41, 26, 35, 30, 34)
  p(brass, 23, 20, 41, 27, 51, 32, 34, 28)
  p(rim, 39, 19, 59, 30, 45, 25)
  p(shade, 4, 20, 25, 28, 13, 29, 26, 35, 7, 37, 15, 32, 0, 35)
  p(rim, 54, 34, 77, 39, 84, 47, 64, 43, 48, 46, 52, 40)
  p(ink, 77, 38, 90, 38, 94, 41, 90, 48, 80, 46)
  l(silver, 80, 39, 89, 39)
  r(fur, 86, 42, 4, 2)
  p(ink, 33, 48, 53, 48, 88, 47, 90, 53 + jaw, 82, 60 + jaw, 51, 62 + jaw, 36, 55 + jaw)
  p(ember, 43, 52, 58, 50, 85, 49, 82, 52 + jaw, 61, 55 + jaw)
  if (jaw > 1) p(flame, 55, 53, 78, 51, 80, 51 + jaw, 61, 54 + jaw)
  l(rim, 48, 58 + jaw, 83, 56 + jaw)
  for (const x of [51, 58, 64, 71, 79]) {
    const h = x === 79 || x === 51 ? 9 : 4
    p(bone, x, 48, x + 4, 48, x + 1, 48 + h)
    l(white, x, 48, x + 1, 46 + h)
    p(white, x + 1, 56 + jaw, x + 3, 53 + jaw, x + 4, 56 + jaw)
  }
  // Une entaille brûlante sous l'arcade.
  const k = [0, 0, 0, 1, 1, 2, 3, 5, 6, 6, 5, 4][i]
  l(i < 3 ? rim : ember, 30, 31, 50, 36)
  if (k) {
    p(flame, 30, 30, 51, 35, 44, 35 + k, 39, 34 + k)
    p(fire, 34, 32, 48, 35, 43, 34 + k, 40, 34 + k)
    r(ink, 42, 34, 1, k)
    r(white, 39, 34, 2, Math.min(k, 3))
  }
  for (let j = 0; j < 4; j++) {
    const x = 6 + j * 5,
      y = 52 + j * 4
    p(i < 5 ? rim : flame, x, y, x + 12, y - 5, x + 4, y + 1, x - 5, y + 7)
    if (i >= 6) l(light, x, y, x + 6, y - 2)
  }
})

// Les yeux s'ouvrent en six poses au rythme du montage.
function closeUp(phase) {
  return (d, i) => {
    const { rect, poly, oval } = d
    oval(ink, 48, 57, 51, 51)
    oval(shade, 48, 55, 43, 47)
    for (let j = -2; j <= 2; j++) blaze(d, 48 + j * 8, 20, 13 + i + (j % 2) * 2, i + j)
    for (const s of sides) {
      const { p, l, r } = d.at(48, 34, s)
      p(ink, 14, -16, 26, -32, 37, -34, 29, -25, 26, -12, 16, -7)
      p(brass, 16, -16, 26, -30, 34, -33, 27, -25, 24, -14, 19, -9)
      l(white, 23, -25, 33, -32)
      l(bone, 16, -16, 21, -23)
      l(shade, 19, -21, 25, -18)
      p(ink, 22, -9, 44, -26, 38, -3, 47, 19, 34, 13, 40, 28, 21, 24, 15, 4)
      p(fur, 24, -9, 41, -21, 36, -4, 32, -1, 42, 15, 30, 9, 34, 21, 19, 11)
      p(rim, 27, -10, 38, -18, 30, -9, 29, -4)
      p(fur, 0, -10, 13, -19, 23, -12, 29, -9, 20, -7, 29, -3, 15, 17, 0, 13)
      p(rim, 3, -8, 14, -15, 21, -10, 13, -11, 6, -6)
      p(ink, 3, 4, 10, -2, 27, -8, 24, 0, 14, 7, 8, 7)
      l(ember, 3, 0, 25, -9)
      const k = [0, 0, 1, 2, 4, 3][i]
      if (k) {
        p(flame, 6, 3, 22, -5, 19, k - 2, 11, k + 2)
        p(fire, 8, 3, 21, -4, 16, k - 1, 11, k)
        r(white, 13, -1, 4, k + 1)
        r(ink, 14, -2, 1, k + 3)
        if (i > 2) l(light, 20, -1, 26 + k * 3, -1)
      } else l(rim, 7, 4, 23, -3)
      p(shade, 6, 9, 23, 3, 15, 10, 29, 6, 20, 16, 12, 22)
      l(phase === 3 ? flame : brass, 24, 8, 16, 14)
      p(rim, 2, 10, 11, 11, 20, 18, 15, 22, 3, 20)
      p(ink, 0, 20, 20, 19, 19, 26, 0, 35)
      p(white, 12, 23, 17, 22, 14, 32)
      p(bone, 6, 24, 9, 24, 7, 28)
    }
    poly(flame, 48, 11, 44, 21, 48, 29, 52, 21)
    rect(fire, 47, 16, 3, 8)
    poly(ink, 37, 48, 43, 45, 53, 45, 59, 48, 55, 55, 48, 58, 41, 55)
    rect(rim, 42, 47, 10, 2)
    rect(silver, 43, 47, 5)
    rect(ember, 41, 62, 15, 6)
    rect(flame, 44, 64, 9, 4)
  }
}
for (const [idx, art] of CERBERUS_FORMS.entries()) {
  const phase = idx + 1
  for (const [pose, n] of Object.entries(MONSTER_FRAMES))
    sheet(art[pose], 64, 64, n, hound(phase, pose))
  const cine = '/assets/sprites/cerberus/cerberus-cine-'
  if (phase !== 3) sheet(cine + 'wounded-' + phase + '.png', 64, 64, 6, hound(phase, 'wounded', 60))
  if (phase !== 1) {
    sheet(cine + 'eye-' + phase + '.png', 96, 72, 6, closeUp(phase))
    sheet(cine + 'roar-' + phase + '.png', 80, 84, 6, hound(phase, 'roar', 78, 40))
  }
}
sheet('/assets/sprites/cerberus/cerberus-cine-fall.png', 64, 64, 6, hound(3, 'fall', 60))

// Chaque feuillage a son propre profil. Les racines marquent la case à récolter.
const trees = {
  cavern: ['15252a', '1c4438', '326349', '629348', 'a5c955', 'e6e783'],
  ember: ['281829', '632532', 'a94227', 'db7023', 'ffa93a', 'ffe894'],
  crypt: ['131829', '263044', '335066', '528183', '78b69b', 'c8f3bc'],
  crystal: ['121630', '1f3262', '235790', '389cc2', '66e5e9', 'defcfa'],
  obsidian: ['161325', '352247', '503776', '8358a8', 'cb85d9', 'ffb5ce'],
  web: ['1b1a2e', '353453', '4a506d', '73899d', 'acbdcc', 'fff3d4'],
  hell: ['200c24', '56152e', '9b1931', 'de282f', 'ff6932', 'ffcd55'],
}
function canopy(biome) {
  const colors = trees[biome]
  return (d) => {
    const { rect: r, line: l, poly: p, oval: o } = d
    const [outline, deep, base, lit, leaf, hi] = colors
    const bark = '442939',
      warm = '875042',
      edge = 'd68650'
    o(ink, 15, 29, 10, 1)
    p(
      ink,
      4,
      29,
      11,
      26,
      13,
      22,
      10,
      18,
      4,
      13,
      8,
      11,
      15,
      17,
      17,
      9,
      20,
      10,
      19,
      17,
      27,
      11,
      27,
      16,
      19,
      22,
      20,
      26,
      26,
      29,
      19,
      29,
      16,
      30,
      11,
      29,
    )
    p(bark, 8, 28, 13, 26, 14, 21, 7, 14, 15, 19, 18, 12, 17, 20, 25, 15, 18, 22, 19, 27, 23, 28)
    l(warm, 12, 27, 16, 22, 2)
    l(warm, 14, 21, 9, 14, 2)
    l(edge, 13, 21, 14, 24)
    l(edge, 14, 24, 10, 28)
    l(edge, 18, 26, 19, 28)
    l(ink, 15, 29, 17, 24)
    l(ink, 16, 22, 18, 20)
    l(warm, 20, 28, 23, 29)
    let seed = 127
    const rand = (limit) => {
      seed = (seed * 16807) % 2147483647
      return seed % limit
    }
    function clump(x, y, a, b) {
      o(outline, x, y, a + 1, b + 1)
      o(deep, x, y, a, b)
      for (let j = 0; j < a * 3; j++) {
        const u = x + rand(a * 2 - 1) - a + 1,
          v = y + rand(b + 2) - 1
        if (Math.abs(x - u) + Math.abs(y - v) < a + 2) r(rand(3) ? base : deep, u, v, 2, 2)
      }
      o(base, x, y - 1, a - 1, b - 1)
      for (let j = 0; j < a + 1; j++) {
        const u = rand(a * 2 - 2) - a + 1
        o(lit, x + u, y - b + rand(b) + 1, 1 + rand(2), 1)
      }
      for (let j = 0; j < a; j++) {
        const u = rand(a * 2 - 2) - a + 1
        const v = y - b + rand(3) + Math.floor(Math.abs(u) * 0.4)
        r(leaf, x + u, v, 2)
        r(lit, x + u + 1, v + 1)
      }
      r(hi, x - 2, y - b, 2)
      r(leaf, x - 3, y - b + 1, 2)
    }
    if (biome === 'crypt' || biome === 'web') {
      for (const s of sides) {
        const t = d.at(16, 19, s)
        t.p(ink, 0, 1, 7, -4, 9, -14, 11, -7, 14, -10, 13, -5, 9, -2, 8, 0, 4, 0)
        t.l(warm, 4, -1, 10, -6)
      }
      for (const args of [
        [6, 13, 4, 3],
        [24, 12, 5, 4],
        [12, 8, 5, 3],
        [20, 5, 4, 3],
        [14, 14, 5, 4],
      ])
        clump(...args)
      for (const x of [3, 6, 9, 21, 24, 27]) {
        const len = 2 + rand(6)
        r(deep, x, 15, 1, len)
        r(lit, x, 15, 1, len - 1)
        r(leaf, x, 14 + len)
      }
      if (biome === 'web') {
        l(hi, 4, 14, 14, 19)
        l(leaf, 5, 15, 9, 19)
        l(leaf, 9, 19, 13, 17)
        l(hi, 20, 13, 26, 7)
        l(leaf, 21, 15, 27, 10)
      }
    } else if (biome === 'crystal' || biome === 'obsidian') {
      for (const [x, y, a, b] of [
        [4, 15, 4, 9],
        [26, 13, 4, 10],
        [9, 9, 5, 10],
        [21, 6, 5, 13],
        [15, 1, 6, 15],
        [15, 11, 5, 10],
      ]) {
        const u = Math.max(1, x - a),
          v = Math.min(30, x + a),
          t = round(b * 0.6)
        p(ink, x, y, v, y + t, x, y + b, u, y + t)
        p(base, x, y + 2, v - 1, y + t, x, y + b - 1, u + 1, y + t)
        p(lit, x, y + 2, x, y + b - 2, u + 1, y + t)
        l(leaf, x, y + 2, u + 1, y + t)
        r(hi, x, y + 2, 1, 3)
      }
    } else if (biome === 'hell') {
      for (const [x, y] of [
        [5, 17],
        [24, 16],
        [11, 12],
        [20, 9],
        [15, 16],
      ]) {
        blaze(d, x, y, 7 + (x % 4), x)
        clump(x, y, 4, 3)
      }
      l(flame, 15, 19, 17, 23)
      l(light, 17, 23, 15, 26)
    } else {
      for (const args of [
        [21, 16, 5, 4],
        [8, 15, 6, 4],
        [25, 12, 4, 4],
        [15, 13, 6, 5],
        [9, 8, 4, 3],
        [20, 8, 6, 4],
        [14, 6, 5, 4],
      ])
        clump(...args)
      if (biome === 'ember') {
        l(brass, 17, 23, 23, 17)
        r(fire, 6, 11, 2)
        r(flame, 9, 16, 2)
        r(light, 23, 23, 2)
        r(leaf, 4, 26)
        r(lit, 22, 29, 2)
      }
    }
  }
}
for (const name of Object.keys(trees))
  sheet('/assets/world/tree-' + name + '.png', 32, 32, 1, canopy(name))

// Coffre bombé en planches et ferrures rivetées. Son socle reste fixe quand le couvercle bascule.
function chest(reward) {
  const [wood, dark, high, metal, glint, gem] = reward
    ? ['245170', '142138', '409898', 'ffd46b', 'fffbad', '66faff']
    : ['8b3c23', '46202a', 'd36527', 'f5a53a', 'ffec94', 'ff4541']
  return (d, i) => {
    const { rect: r, line: l, poly: p, oval: o } = d
    const gap = [0, 0, 2, 5, 8, 10, 10, 10][i]
    const top = 7 - Math.min(5, gap)
    const bottom = 17 - gap
    o(ink, 16, 28, 14, 1)
    // fond et doublure
    r(ink, 2, 14, 28, 14)
    r(dark, 4, 15, 24, 12)
    r(wood, 4, 19, 24, 6)
    r(high, 4, 19, 24)
    r(dark, 5, 22, 22)
    if (gap) {
      r(ink, 3, top + 3, 26, 16 - top)
      r(brass, 4, top + 4, 24, 13 - top)
      r(dark, 5, top + 5, 22, 12 - top)
      if (gap > 2) {
        for (let j = 0; j < 7; j++) {
          const y = 16 - ((j * 5 + i) % 3)
          o(brass, 6 + j * 3, y, 2, 1)
          r(metal, 5 + j * 3, y - 1, 3)
          r(glint, 5 + j * 3, y - 1)
        }
        r(fire, 6, 16, 20)
      }
    }
    p(ink, 2, bottom, 2, top + 4, 6, top, 25, top, 29, top + 4, 29, bottom)
    p(wood, 4, bottom - 1, 4, top + 4, 7, top + 1, 24, top + 1, 27, top + 4, 27, bottom - 1)
    r(high, 6, top + 2, 20, 2)
    r(dark, 4, top + 5, 24)
    for (const x of [5, 23]) {
      r(ink, x - 1, top + 3, 5, Math.max(1, bottom - top - 2))
      r(brass, x, top + 2, 3, Math.max(1, bottom - top - 2))
      r(metal, x, top + 2, 2, Math.max(1, bottom - top - 2))
      r(glint, x, top + 2, 2)
      r(ink, x - 1, 18, 5, 9)
      r(brass, x, 18, 3, 8)
      r(metal, x, 19, 2, 6)
      r(glint, x, 19)
      r(dark, x + 1, 23)
    }
    r(ink, 2, 17, 28, 2)
    r(metal, 3, 17, 26)
    r(glint, 4, 17, 6)
    r(brass, 3, 25, 26, 2)
    r(metal, 3, 25, 26)
    r(glint, 5, 25, 3)
    r(ink, 4, 27, 5, 2)
    r(ink, 23, 27, 5, 2)
    if (!gap) {
      r(brass, 4, 15, 24, 2)
      r(metal, 4, 15, 24)
      r(glint, 5, 15, 8)
    } else if (gap > 4) {
      for (const x of [9, 16, 23]) {
        const y = 13 - ((x + i) % 6)
        r(glint, x - 1, y, 3)
        r(white, x, y - 1, 1, 3)
      }
    }
    const y = gap ? 20 : i === 1 ? 15 : 16
    p(ink, 11, y - 2, 14, y - 4, 17, y - 4, 20, y - 2, 20, y + 3, 16, y + 6, 11, y + 3)
    p(metal, 12, y - 1, 15, y - 3, 18, y - 2, 19, y + 2, 16, y + 4, 12, y + 2)
    r(glint, 13, y - 1, 2)
    if (reward) {
      p(ink, 13, y, 16, y - 2, 18, y, 16, y + 3)
      r(gem, 15, y - 1, 2, 3)
      r(white, 15, y - 1)
      for (const x of [4, 27]) {
        r(metal, x, top - 1, 1, 4)
        r(glint, x, top - 1)
      }
    } else {
      r(ink, 15, y, 2, 3)
      r(ink, 14, y, 4, 2)
      r(gem, 15, y)
    }
  }
}
for (const reward of [false, true]) {
  const path = '/assets/world/' + (reward ? 'reliquary' : 'treasure-chest')
  sheet(path + '.png', 32, 32, 1, chest(reward))
  sheet(path + '-opening.png', 32, 32, 8, chest(reward))
  sheet(path + '-open.png', 32, 32, 1, (d) => chest(reward)(d, 7))
}
