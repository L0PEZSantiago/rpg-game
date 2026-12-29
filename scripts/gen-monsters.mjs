// node scripts/gen-monsters.mjs — dessin en pixels, sans navigateur
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { encodePng } from './pixel-png.mjs'
import {
  MONSTER_FRAMES as frames,
  MONSTER_SPRITES,
  UNMASKED_CHAMPION,
} from '../src/game/data/monsterSprites.js'
/* ───────────── Bitmap ───────────── */
// Dessin à coordonnées entières. Pas de tracé vectoriel lissé.
const palette = [
  '080c20',
  '171937',
  '293061',
  '3655a1',
  '238fc2',
  '4fd2e0',
  '8fe6ff',
  'edffff',
  '592d53',
  '3063bf',
  '57dffc',
  'ccffff',
  '54353a',
  '986043',
  'd9a350',
  'fff1bb',
  '653897',
  'ad64db',
  'edb2ff',
]

let ox, oy, pixels, offset, mirror
function origin(x, y) {
  ox = x
  oy = y
}
function box(c, x, y, w = 1, h = 1) {
  const color = parseInt(palette[c], 16)
  for (let j = oy + y; j < oy + y + h; j++)
    for (let i = ox + x; i < ox + x + w; i++) {
      if (i < 0 || i > 63 || j < 0 || j > 47) continue
      let at = (j * offset.width + offset.x + (mirror ? 63 - i : i)) * 4
      pixels[at] = color >> 16
      pixels[at + 1] = color >> 8
      pixels[at + 2] = color
      pixels[at + 3] = 255
    }
}
function line(c, x, y, u, v) {
  const n = Math.max(Math.abs(x - u), Math.abs(y - v), 1)
  for (let i = 0; i <= n; i++)
    box(c, Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n))
}
function poly(c, ...p) {
  let ys = p.filter((_, i) => i % 2)
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
    const xs = []
    for (let i = 0; i < p.length; i += 2) {
      let j = (i + 2) % p.length
      if (p[i + 1] > y != p[j + 1] > y)
        xs.push(p[i] + ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]))
    }
    xs.sort((a, b) => a - b)
    for (let i = 0; i < xs.length; i += 2) line(c, Math.round(xs[i]), y, Math.round(xs[i + 1]), y)
  }
  for (let i = 0; i < p.length; i += 2)
    line(c, p[i], p[i + 1], p[(i + 2) % p.length], p[(i + 3) % p.length])
}
function spark(x, y, r = 2) {
  line(5, x - r, y, x + r, y)
  line(6, x, y - r, x, y + r)
  box(7, x, y)
}
function shard(x, y, dx, h, w) {
  poly(0, x - w, y - 2, x + dx, y - h, x + w, y - 2, x, y)
  poly(3, x - w + 1, y - 2, x + dx, y - h + 2, x + w - 1, y - 2, x, y - 1)
  poly(5, x - w + 1, y - 2, x + dx, y - h + 2, x, y - 4)
  line(7, x + dx, y - h + 1, x - w + 1, y - 4)
  line(4, x, y - 2, x + w - 1, y - 3)
}
function stone(x, y, w, h) {
  poly(
    0,
    x - w,
    y + 1,
    x - w + 2,
    y - h + 1,
    x + 1,
    y - h,
    x + w,
    y - h + 3,
    x + w,
    y,
    x + 1,
    y + 2,
  )
  poly(
    2,
    x - w + 1,
    y,
    x - w + 3,
    y - h + 2,
    x + 1,
    y - h + 1,
    x + w - 1,
    y - h + 3,
    x + w - 1,
    y,
    x + 1,
    y + 1,
  )
  poly(4, x - w + 2, y - 2, x - w + 3, y - h + 2, x + 1, y - h + 1, x + 2, y - h + 3)
  line(6, x - w + 3, y - h + 2, x + 1, y - h + 1)
  line(3, x + 2, y - h + 3, x + w - 1, y - h + 3)
}

function golem(mode, i, damage = 0) {
  const front = mode.startsWith('map'),
    walk = mode === 'map-walk',
    dead = mode === 'death'
  const step = walk ? [0, 1, 2, 1, 0, -1, -2, -1][i] : 0
  let x = 32,
    y = 31 + [0, 0, -1, -1, -1, 0, 0, 1][i % 8],
    ax = 0,
    ay = 0,
    lift = 0
  if (walk) y = 31 - Math.abs(step)
  if (mode === 'attack') {
    x += [0, 2, 3, 3, 0, -5, -6, -5, -3, -1][i]
    y += [0, 1, 0, -2, -1, 3, 4, 3, 1, 0][i]
    ax = [0, 1, 3, 2, -4, -5, -5, -5, -3, 0][i]
    ay = [0, -4, -11, -16, -11, 3, 4, 4, 2, 0][i]
  }
  if (mode === 'hit') {
    x += [3, 5, 3, 1, 0][i]
    y += [0, -1, 1, 1, 0][i]
  }
  if (mode === 'cast') lift = [0, 2, 5, 8, 9, 10, 9, 6, 3, 0][i]
  if (dead) y += [0, -2, -1, 1, 4, 7, 10, 12, 14, 16][i]
  origin(32, 45)
  for (let s of [-1, 1]) {
    if ((damage & 2) && s === 1) continue
    let k = Math.min(0, s * step)
    stone(s * 5, k - 4, 4, 5)
    stone(s * 6, k, 5, 5)
    line(1, s * 6 - 4, k + 1, s * 6 + 4, k + 1)
  }
  if (!dead || i < 7) {
    origin(x, y)
    if (!(damage & 4)) for (let s of [-1, 1]) {
      shard(s * 8, 0, s * 6, 14, 4)
      shard(s * 6, -2, s * 2, 15, 4)
    }
    stone(0, 8, 6, 7)
    poly(0, -10, -4, -6, -8, 6, -8, 10, -4, 6, 4, 0, 8, -6, 4)
    poly(2, -9, -4, -5, -7, 5, -7, 9, -4, 5, 3, 0, 6, -5, 3)
    for (let s of [-1, 1]) {
      poly(4, s * 8, -4, s * 6, -6, s, -1, s * 5, 1)
      line(6, s * 8, -4, s * 4, -3)
      line(3, s * 6, 1, s * 2, 5)
    }
    let a = front ? 0 : -2
    poly(0, a - 5, -9, a - 2, -14, a + 3, -13, a + 5, -9, a + 3, -5, a, -3, a - 4, -5)
    poly(3, a - 4, -9, a - 2, -13, a + 2, -12, a + 4, -9, a, -7)
    line(6, a - 2, -13, a + 2, -12)
    poly(1, a - 4, -9, a, -8, a + 4, -9, a, -4)
    line(10, a - 3, -8, a - 1, -7)
    line(11, a + 1, -7, a + 2, -8)
    poly(0, a, -3, a + 4, 0, a, 6, a - 4, 0)
    poly(9, a, -2, a + 3, 0, a, 5, a - 3, 0)
    poly(10, a, -2, a + 2, 0, a, 3, a - 2, 0)
    box(11, a - 1, 0, 3, 2)
    box(7, a, 0)
    if (damage & 4) {
      line(11, a, 2, a + 3, 5)
      line(9, a + 3, 5, a + 1, 8)
      spark(a, 0, 3 + i % 3)
    } else if (i === 2 || lift > 5) spark(a, 0)
  }
  for (let s of [1, -1]) {
    if ((damage & 1) && s === -1) continue
    let fall = dead ? Math.max(0, i - 3) : 0
    origin(x + s * (11 + fall), Math.min(y, 39))
    if (fall < 4) {
      stone(0, 0, 5, 8)
      shard(0, -2, s * 5, 10, 3)
    }
    let u = s * 2 + step + (s === -1 ? ax : 0),
      v = Math.min(45 - oy, 8 - lift + (s === -1 ? ay : 0))
    if (fall < 4) {
      // L'épaule reste reliée au poing, même au point bas de la frappe.
      poly(0, -3, -1, 2, -1, u + 3, v - 4, u - 3, v - 4)
      poly(3, -2, -1, 1, -1, u + 2, v - 5, u - 2, v - 5)
      line(5, -1, 0, u - 1, v - 4)
    }
    stone(u, v, 6, 8)
    for (let j = -1; j <= 1; j++) {
      box(1, u + 2 * j - 1, v - 3, 2, 4)
      box(4, u + 2 * j - 1, v - 3, 1, 3)
      box(6, u + 2 * j - 1, v - 3)
    }
  }
  origin(0, 0)
  if (lift > 3) for (let s of [-1, 1]) shard(x + s * 16, 29 - lift, s * 2, lift, 3)
  if (dead && i >= 5)
    for (let j = -3; j <= 3; j++) shard(32 + j * 4, 46, j, 5 + ((j * j + 10 - i) % 7), 3)
  if (mode === 'attack' && (i === 5 || i === 6)) {
    for (let n = 0; n < 3; n++) line(6, 5 + n * 3, 45, 3 + n * 4, 40 - n - (i % 2) * 3)
  } else if (!dead && i === 5) spark(x + 9, y - 14)
  if (mode === 'hit' && i < 3) spark(x - 9, y - 4, 4 - i)
}

// Chaque matière a cinq niveaux, du creux à l'arête éclairée.
const materials = {
  lava: '421937 832343 c84a38 ff873e ffe994',
  dusk: '241941 492570 8240a5 c56fe7 fbd5ff',
  jade: '0c2731 124553 218579 53dca6 caffea',
  bone: '302339 574054 947778 ccb3a0 fff3d5',
  steel: '172038 323c5a 576e99 88a8cd dbf4ff',
  gold: '381b32 793539 b76435 edab45 fff2a3',
  wine: '2e102d 641439 a52749 ef4e62 ffc7ac',
}
function gem(x, y, r, c) {
  poly(0, x, y - r - 1, x + r + 1, y, x, y + r + 1, x - r - 1, y)
  poly(c, x, y - r, x + r, y, x, y + r, x - r, y)
  line(7, x - r + 1, y, x, y - r + 1)
}
function arcLeg(x, y, k, l, a, b) {
  for (const [color, d] of [
    [0, -1],
    [0, 1],
    [21, 0],
  ]) {
    line(color, x, y + d, k, l + d)
    line(color, k + d, l, a + d, b)
  }
  line(23, x, y - 1, k, l - 1)
  line(22, k, l, a, b - 3)
  box(24, k - 1, l - 1, 2)
}
// Fers et manche tournent ensemble autour du poignet.
function largeHammer(u, v, power) {
  const turn = Math.max(0, power) / 6
  const headX = u + 2 + Math.round(turn * 4)
  const headY = v - 19 + Math.round(turn * 18)
  for (let i = -1; i <= 1; i++) line(i === -1 ? 14 : 12, u + i - 2, v + 2, headX + i, headY)
  const a = turn * 1.35
  const point = (x, y) => [
    headX + Math.round(Math.cos(a) * x - Math.sin(a) * y),
    headY + Math.round(Math.sin(a) * x + Math.cos(a) * y),
  ]
  function plate(c, l, t, r, b) {
    poly(c, ...point(l, t), ...point(r, t), ...point(r, b), ...point(l, b))
  }
  plate(0, -7, -5, 7, 5)
  plate(21, -6, -4, 6, 4)
  plate(22, -6, -4, 6, -3)
  plate(14, -2, -4, 0, 4)
  plate(27, 4, -3, 5, 3)
  line(23, ...point(-6, -4), ...point(5, -4))
}
function scythe(u, v, power) {
  // La pointe recule derrière la tête puis crochète devant le faucheur.
  const a = power * 0.22
  const point = (x, y) => [
    u + Math.round(Math.cos(a) * x - Math.sin(a) * y),
    v + Math.round(Math.sin(a) * x + Math.cos(a) * y),
  ]
  for (let j = -1; j <= 1; j++) line([0, 22, 19][j + 1], ...point(j - 1, 8), ...point(j + 1, -18))
  poly(
    0,
    ...point(-2, -22),
    ...point(8, -20),
    ...point(13, -14),
    ...point(13, -6),
    ...point(8, -14),
    ...point(-2, -16),
  )
  poly(
    21,
    ...point(-1, -21),
    ...point(8, -19),
    ...point(12, -14),
    ...point(12, -9),
    ...point(8, -15),
    ...point(-1, -17),
  )
  line(23, ...point(-1, -21), ...point(8, -19))
  line(27, ...point(8, -16), ...point(12, -9))
  gem(...point(1, -18), 2, 26)
}
function spider(queen, step, power, magic, fall) {
  const r = queen ? 9 : 12
  for (let s of [-1, 1])
    for (let j = 0; j < 4; j++) {
      const dx = (j % 2 ? step : -step) - Math.max(0, fall - j) * 2
      arcLeg(
        s * 4,
        -5 + j * 3,
        s * (14 + j * 3 - Math.min(11, fall)),
        -17 + j * 4 + dx + fall + Math.max(0, power - j),
        s * (12 + j * 4 + dx),
        11 - (j % 2) * 2 - (j === 3 ? power : 0) - fall,
      )
    }
  poly(0, -r, -11, -6, -19, 5, -19, r, -12, r, -3, 0, 4, -r, -4)
  poly(20, 1 - r, -11, -5, -18, 4, -18, r - 1, -12, r - 1, -4, 0, 2, 1 - r, -4)
  for (let s of [-1, 1]) {
    poly(22, s * (r - 1), -10, s * 5, -17, s * 2, -16, s * 6, -11, s * 3, -5)
    line(24, s * 5, -17, s * (r - 2), -12)
    if (queen) {
      poly(14, s * 3, -13, s * 9, -22, s * 8, -13, s * 3, -9)
      line(15, s * 4, -14, s * 9, -22)
    } else {
      for (let j = 0; j < 3; j++) gem(s * (4 + (j % 2) * 3), -14 + j * 4, 2, 27)
    }
  }
  if (queen) {
    for (let s of [-1, 1]) {
      line(14, s * 3, -12, s * 7, -7)
      line(27, s * 9, -3, s * 12, -9)
      gem(s * 12, -10, 2, 26)
    }
    gem(0, -16, 5, 14)
    gem(0, -16, 2, 22)
  } else {
    line(22, 0, -15, 0, -10)
    line(24, -2, -12, 2, -12)
  }
  poly(0, -9, 0, -6, -7, 6, -7, 9, 0, 4, 7, -4, 7)
  for (let s of [-1, 1]) {
    line(23, s, -5, s * 6, -5)
    box(28, s * 3 - 1, -1, 3, 3)
    box(7, s * 3, -1)
    box(27, s * 6, -3, 2, 2)
    poly(23, s * 6, 2, s * 8, 6, s * 3, 10 - power, s * 5, 6)
    if (magic) spark(s * 10, -magic)
    if (queen) line(14, s * 5, -6, s * 10, -13)
  }
}
function monster(id, mode, i) {
  const boss = id.startsWith('boss_'),
    kind = id.replace('boss_', '')
  const front = mode.startsWith('map'),
    walk = mode === 'map-walk'
  let step = walk ? [0, 1, 2, 1, 0, -1, -2, -1][i] : 0
  const power = mode === 'attack' ? [0, -1, -2, -2, 2, 6, 6, 4, 2, 0][i] : 0
  const magic = mode === 'cast' ? [0, 2, 4, 6, 8, 9, 8, 5, 2, 0][i] : 0
  const hit = mode === 'hit' ? [2, 4, 3, 1, 0][i] : 0
  const fall = mode === 'death' ? [0, -1, 1, 3, 6, 9, 12, 16, 20, 23][i] : 0
  const drift = [0, -1, -1, -1, 0, 0, 1, 1][i % 8]
  const float = [
    'void_wraith',
    'void_harbinger',
    'onyx_herald',
    'shadow_monarch',
    'obsidian_archon',
    'mirror_eater',
  ].includes(kind)
  const stride = kind.startsWith('spider_')
    ? 4
    : kind === 'obsidian_reaper' || kind === 'forge_titan'
      ? 3
      : 6
  const x = 32 + Math.min(stride, power) - hit,
    y = 32 + (walk ? -Math.abs(step) : drift) + fall - (float ? 2 - drift : 0)
  const [stoneColor, light] = {
    obsidian_reaper: ['steel', 'wine'],
    void_wraith: ['dusk', 'jade'],
    shadow_stalker: ['wine', 'lava'],
    rune_sentinel: ['bone', 'jade'],
    abyss_crawler: ['jade', 'dusk'],
    webspun_revenant: ['steel', 'bone'],
    ash_colossus: ['steel', 'lava'],
    obsidian_archon: ['dusk', 'lava'],
    forge_titan: ['gold', 'lava'],
    mirror_eater: ['steel', 'jade'],
    crystal_sovereign: ['steel', 'jade'],
    void_harbinger: ['dusk', 'wine'],
    shadow_monarch: ['wine', 'dusk'],
    nether_warlord: ['lava', 'gold'],
    onyx_herald: ['steel', 'gold'],
    spider_matriarch: ['dusk', 'jade'],
    spider_queen: ['wine', 'gold'],
  }[kind]
  palette.splice(19, 10, ...materials[stoneColor].split(' '), ...materials[light].split(' '))
  // 19–23 corps, 24–28 accent
  origin(x, y)
  if (fall >= 16 && float) {
    // L'étoffe s'effiloche en braises, les esprits ne laissent pas de corps.
    origin(32, 45)
    for (let j = -8; j <= 8; j++) {
      const len = (9 - i) * 3
      const top = -Math.floor((j * j + 7 * i) % 9) - (i - 7) * 4
      if (i < 9) line(20, j * 2, 0, j * 2 + drift, -len)
      if (i !== 9 || j % 3 === 0) box(i === 9 ? 25 : 27, j * 2, top)
    }
    return
  }
  if (fall >= 16) {
    origin(32, 45)
    for (let j = -3; j <= 3; j++) {
      const u = j * 4
      poly(0, u - 4, 2, u, -3 + (j % 2), u + 4, 2)
      line(21, u - 2, 0, u, -2)
      box(26, u, 0)
      if (i < 9) box(27, u * 2, 4 - i - ((j * j) % 6))
    }
    return
  }
  if (kind.startsWith('spider_')) {
    origin(x, 36 + fall + Math.min(0, drift))
    spider(kind === 'spider_queen', step, power, magic, fall)
    if (front) {
      box(27, -1, -3, 3, 3)
      line(23, -5, 1, 0, 4)
      line(23, 5, 1, 0, 4)
    }
  } else if (kind === 'abyss_crawler') {
    // Corps bas segmenté. Chaque paire de pattes pousse puis se replie.
    for (let j = -2; j <= 2; j++) {
      const k = [0, 1, 2, 1, 0, -1, -2, -1][(i + j + 8) % 8]
      const h = Math.abs(j) * 2 + (walk ? k : 0)
      origin(x, 38 + fall + drift)
      const reach = j * 7 + (j < 0 ? -2 : 2)
      const foot = walk ? Math.min(0, k) : 0
      arcLeg(j * 5, 0, reach + step, -5 + h, reach + k, 9 + foot - drift)
      origin(x + j * 5, 36 + fall + drift + h)
      poly(0, -7, -1, -6, -8, -4, -13, 2, -9, 5, -3, 4, 2, 0, 5, -6, 4)
      poly(20, -6, 0, -5, -7, -3, -11, 2, -7, 4, -2, 2, 2, -3, 3)
      poly(21, -5, -3, -3, -11, 1, -7, 3, -4, -1, -6)
      line(22, -4, -8, -3, -11)
      line(23, -3, -11, 1, -7)
      line(24, -4, -1, 1, 2)
      box(j === 0 || magic ? 27 : 26, -2, -1, 2, 2)
    }
    origin(x + (front ? 0 : 10), 38 + fall + drift - Math.round(magic / 2))
    poly(0, -9, 0, -5, -7, 5, -7, 9, 0, 3, 7, -3, 7)
    poly(20, -7, -1, -4, -6, 4, -6, 7, -1, 0, -3)
    for (let s of [-1, 1]) {
      line(27, s, -2, s * 6, -4)
      box(28, s * 4, -3)
      const gap = 3 + Math.round(power * 0.7)
      poly(23, s * 5, 1, s * 7, 4, s * gap, 7, s * 5, 4)
      line(26, s * 2, 2, s * 2, 4)
      line(22, s * 5, -5, s * 9, -9)
      box(27, s * 9, -10, 1, 2)
    }
  } else if (kind === 'mirror_eater') {
    for (let j = 0; j < 9; j++) {
      let a = (j * 2 * Math.PI) / 9 + ((front ? -1 : 1) * i * Math.PI) / 36
      let u = Math.round(Math.sin(a) * (17 + magic)),
        v = Math.round(Math.cos(a) * 14) - 3
      poly(0, u - 4, v - 4, u + 3, v - 6, u + 4, v + 3, u - 1, v + 6)
      poly(22, u - 3, v - 3, u + 2, v - 5, u + 3, v + 2, u - 1, v + 5)
      line(7, u - 2, v, u + 2, v - 5)
    }
    poly(0, -13, -4, 0, -18, 13, -4, 8, 6, 0, 11, -8, 6)
    gem(0, -9, 5, 26)
    box(0, -1, -12, 3, 7)
    for (let j = -3; j <= 3; j++) {
      let d = Math.abs(j)
      line(23, j * 3, -4 + d, j * 3, -1 + d)
      line(28, j * 3, 7 - d + power, j * 3, 4 - d + power)
    }
  } else if (['ash_colossus', 'forge_titan', 'rune_sentinel'].includes(kind)) {
    const forge = kind === 'forge_titan',
      rune = kind === 'rune_sentinel'
    for (let s of [-1, 1]) {
      origin(32, 46 + Math.min(0, s * step))
      box(0, s * 6 - 5, -11, 11, 13)
      box(20, s * 6 - 4, -10, 9, 10)
      box(22, s * 6 - 4, -4, 8, 2)
      origin(x, y)
      if (forge) {
        box(0, s * 9 - 3, -22, 7, 17)
        box(21, s * 9 - 2, -21, 5, 12)
        box(27, s * 9 - 2, -20, 5, 2)
        const smoke = (i + 2 + s * 2) % 4
        box(25, s * 9 - 1, -24 + drift, 3, 3)
        box(21, s * 9 + drift, -25 - smoke, 2, 2)
        box(27, s * 9 - 1, -23, 2, 2)
      }
      if (!forge && !rune) poly(20, s * 5, -9, s * 15, -20, s * 14, -6)
      const swing = s === 1 ? (forge ? Math.min(1, power) : Math.min(4, power)) : 0
      const u = s * 13 + step + swing,
        v = 9 - magic - (power < 0 && s === 1 ? -power * 4 : 0)
      line(20, s * 6, -5, u, v - 12)
      line(22, s * 6, -4, u, v - 11)
      box(0, u - 5, v - 16, 11, 18)
      box(20, u - 4, v - 15, 9, 16)
      box(22, u - 4, v - 15, 9, 3)
      line(23, u - 4, v - 15, u + 3, v - 15)
      for (let j = -1; j <= 1; j++) box(21, u + j * 3 - 1, v - 3, 2, 4)
      if (rune) gem(u, v - 8, 3, 27)
      else line(27, u - 4, v - 7, u + 4, v - 9)
      if (forge && s === 1) largeHammer(u, v, power)
    }
    poly(0, -11, -10, 11, -10, 7, 7, 0, 10, -7, 7)
    poly(20, -10, -9, 10, -9, 6, 6, 0, 9, -6, 6)
    for (let s of [-1, 1]) {
      line(22, s * 9, -8, s * 4, -4)
      line(26, s * 9, -6, s * 2, 4)
    }
    if (forge)
      for (let j = -2; j <= 2; j++) {
        box(25, j * 2, -3, 1, 9 - Math.abs(j))
        box(27, j * 2, -2, 1, 7 - Math.abs(j))
        box(28, j * 2, drift, 1, 2)
      }
    else gem(0, 0, 5, 27)
    box(0, -6, -18, 13, 13)
    box(21, -5, -17, 11, 10)
    box(23, -5, -17, 10, 2)
    box(0, -5, -13, 11, 4)
    box(28, front ? -3 : 0, -12, 6, 2)
    if (rune) {
      gem(0, -17, 3, 26)
      line(0, 0, -3, 0, 4)
      line(0, -2, -1, 2, 1)
      line(0, 0, -1, 2, -3)
      for (let s of [-1, 1]) line(28, s * 13, -4, s * 13, 2)
    } else if (!forge) {
      for (let s of [-1, 1]) {
        poly(0, s * 7, -7, s * 11, -18, s * 18, -9, s * 15, -4)
        line(22, s * 8, -7, s * 11, -16)
        line(26, s * 11, -12, s * 15, -8)
        line(21, s * 2, -16, s * 9, -19)
        line(27, s * 7, -17, s * 9, -19)
        line(26, s * 5, 2, s * 3, 6)
      }
      line(25, -2, -3, 1, 1)
      line(28, 1, 1, -1, 4)
    }
  } else {
    // Silhouettes drapées, capuchons et heaumes
    const thief = kind === 'shadow_stalker',
      silk = kind === 'webspun_revenant',
      lord = kind === 'nether_warlord'
    const royal = kind === 'shadow_monarch',
      prism = kind === 'crystal_sovereign',
      herald = kind === 'onyx_herald'
    const veil = kind === 'void_harbinger',
      archon = kind === 'obsidian_archon',
      ghost = kind === 'void_wraith'
    const w = boss ? 11 : 7,
      face = front ? 0 : 2
    for (let s of [-1, 1]) {
      if (!float) {
        origin(32, 46 + Math.min(0, s * step))
        box(0, s * 4 - 2, -11, 5, 13)
        box(21, s * 4 - 1, -7, 3, 7)
        box(20, s * 4 - 2, 0, 7, 2)
      }
      origin(x, y)
      if (veil) {
        // Portail fendu derrière le Précurseur
        for (let j = 0; j < 20; j++) {
          const a = j * 0.15
          const u = Math.round(Math.sin(a) * 16) * s,
            v = Math.round(Math.cos(a) * 17) - 4
          box(20, u - 1, v - 1, 3, 3)
          box(j % 4 === 0 ? 28 : 26, u, v)
        }
        shard(s * 13, 6, s * 5, 10, 3)
      }
      if (herald || archon) {
        for (let j = 0; j < 4; j++) {
          const u = s * (17 + j * 2),
            v = -23 + j * 7 + drift
          poly(0, s * 5, -6, u, v, u - s * 3, v + 9, s * 8, 5)
          line(herald ? 27 : 22, s * 7, -4, u, v)
          line(26, u - s, v + 3, s * 10, 1)
        }
      }
      if (prism)
        for (let j = 0; j < 3; j++) shard(s * (6 + j * 3), 0, s * (2 + j * 2), 25 - j * 4, 5)
      if (ghost) {
        for (let j = 0; j < 3; j++) {
          const u = s * (5 + j * 3)
          line(21, u, 0, u + s * 2, 9 - j * 2)
          line(22, u + s * 2, 9 - j * 2, u + drift, 13 - j * 2)
          box(27, u + drift, 15 - j * 2)
        }
      }
      if (royal || ghost || thief) {
        const tail = thief ? -1 : 12
        poly(19, 0, -8, s * w, -6, s * (w + 6), tail + drift, s * 5, tail - 3, 0, tail)
        line(25, s * w, -3, s * (w + 5), tail - 1 + drift)
      }
      if (lord || archon) {
        poly(0, s * 4, -12, s * 15, -24, s * 13, -11, s * 6, -4)
        line(27, s * 5, -11, s * 14, -22)
        line(21, s * 7, -10, s * 12, -13)
      }
    }
    const hem = thief ? 4 : float ? 13 : 10
    poly(0, -w, -6, w, -6, w + 2, hem, 3, hem - 3, 0, hem + 2, -5, hem - 2, -w - 2, hem)
    poly(20, -w + 1, -5, w - 1, -5, w, hem - 2, 0, hem - 5, 1 - w, hem - 2)
    for (let s of [-1, 1]) {
      line(22, s * 5, -3, s * 8, hem - 3)
      line(26, s * w, -5, s, 3)
      if (float) line(21, s * 4, 6, s * 3 + drift, 14)
      if (silk) for (let j = 0; j < 4; j++) line(27, -7 * s, j * 4 - 5, 8 * s, j * 4 - 1)
      if (lord || royal || herald) {
        poly(0, s * 4, -5, s * 11, -10, s * 16, -4, s * 9, 0)
        line(27, s * 5, -5, s * 11, -9)
        line(22, s * 11, -8, s * 14, -5)
      }
      const swing =
        kind === 'obsidian_reaper'
          ? Math.min(power, -Math.round(power * 0.9))
          : lord || herald
            ? Math.min(2, power)
            : power
      const u = s * (w + 2) + step + (s > 0 ? swing : 0),
        v = 4 - magic - (s > 0 ? power : 0)
      poly(0, s * 6, -6, s * 8, -4, u + 2, v, u - 2, v, s * 5, -2)
      line(21, s * 6, -4, u, v)
      box(0, u - 2, v - 2, 5, 5)
      box(22, u - 1, v - 1, 3, 3)
      if (thief || (lord && s > 0)) {
        const tipX = u + s * (7 + Math.round(power * 0.4)),
          tipY = v - 12 + power * 2
        poly(23, u, v, tipX, tipY, u + s * 6, v - 4 + power)
        line(26, u, v, tipX, tipY)
        line(27, u - 2, v - 2, u + 2, v + 2)
      }
      if (kind === 'obsidian_reaper' && s > 0) scythe(u, v, power)
      if ((silk || herald) && s > 0) {
        line(0, u, v + 9, u + 3, v - 19)
        line(22, u + 1, v + 9, u + 4, v - 19)
        gem(u + 4, v - 17, 4, 27)
      }
      if (ghost || veil)
        for (let j = -1; j <= 1; j++) line(27, u + j * 2, v, u + j * 3, v + 4 + drift)
    }
    gem(0, 1, 3, prism ? 5 : 26)
    poly(0, -8, -8, -6, -15, 0, -20, 6, -16, 8, -7, 0, -3)
    poly(21, -7, -9, -5, -15, 0, -19, 5, -15, 7, -9, 0, -13)
    line(22, -6, -13, 0, -18)
    if (silk) {
      box(27, face - 5, -13, 10, 7)
      box(0, face - 3, -11, 2, 3)
      box(0, face + 2, -11, 2, 3)
    } else if (veil || herald) gem(face, -10, 3, 27)
    else for (let s of [-1, 1]) line(28, face + s, -9, face + s * 4, -10)
    if (royal || prism || herald) {
      for (let j = -2; j <= 2; j++) {
        const c = prism ? 5 : herald ? 14 : 27
        poly(c, j * 3 - 1, -14, j * 4, -21 - (j % 2 === 0 ? 3 : 0), j * 3 + 1, -14)
      }
      gem(0, -16, 2, royal ? 17 : 14)
    }
    if (kind === 'obsidian_reaper') {
      for (const s of [-1, 1]) {
        line(23, s * 5, -13, 0, -15)
        line(26, s * 4, 4, s * 7, 8)
        line(26, s * 4, -10, s, -9)
      }
    }
    if (thief) {
      line(26, -10, -8, -18, -10 + drift)
      line(25, -10, -7, -19, -7 + drift)
      box(19, -4, -7, 11, 3)
      line(22, -4, -7, 4, -6)
    }
    if (ghost) {
      poly(0, -5, -12, 0, -15, 5, -12, 0, -3)
      box(27, -3, -11, 2, 3)
      box(27, 2, -11, 2, 3)
    }
    if (royal) {
      for (let s of [-1, 1]) {
        line(14, s * 3, -5, s * 7, 1)
        line(14, s * 7, 1, s * 5, 9)
        box(27, s * 7, 0, 2, 2)
      }
    }
  }
  origin(x, y)
  if (magic > 1)
    for (let s of [-1, 1]) {
      const radius = Math.ceil(magic / 3)
      const v = -magic * 2 + drift * s
      line(27, s * 12 - radius, v, s * 12 + radius, v)
      line(27, s * 12, v - radius, s * 12, v + radius)
      box(28, s * 12, v)
    }
  if (hit) spark(8, -5, hit)
}
// Deux silhouettes de boss. Les masques et les ornements sont posés pixel par pixel.
// Les membres restent articulés autour de leurs points d'attache.
const ink = {
  '#': 0,
  a: 19,
  b: 20,
  c: 21,
  d: 22,
  e: 23,
  r: 24,
  s: 25,
  t: 26,
  u: 27,
  v: 28,
  w: 7,
  g: 14,
  G: 15,
  m: 13,
  k: 12,
  f: 29,
  h: 30,
  j: 31,
  l: 32,
}
function tile(x, y, rows) {
  for (const [j, row] of rows.entries())
    for (let i = 0; i < row.length; i++) {
      const color = ink[row[i]]
      if (color !== undefined) box(color, x + i, y + j)
    }
}
function disk(c, x, y, r) {
  for (let j = -r; j <= r; j++) {
    const half = Math.floor(Math.sqrt((r + 0.32) ** 2 - j * j))
    box(c, x - half, y + j, 2 * half + 1)
  }
}
function link(x, y, u, v, r, metal) {
  const n = Math.max(Math.abs(x - u), Math.abs(y - v), 1)
  for (let j = 0; j <= n; j++)
    disk(0, x + Math.round(((u - x) * j) / n), y + Math.round(((v - y) * j) / n), r + 1)
  for (let j = 0; j <= n; j++)
    disk(metal, x + Math.round(((u - x) * j) / n), y + Math.round(((v - y) * j) / n), r)
  line(metal + 1, x, y - r + 1, u, v - r + 1)
}
function sealGuardian(mode, i) {
  palette.splice(
    19,
    14,
    ...'222039 46435c 807989 b9bbca f7f0dd 0d2436 105069 138e99 4edac7 c1ffec'.split(' '),
  )
  const front = mode.startsWith('map')
  const walk = mode === 'map-walk'
  const swing = mode === 'attack'
  const cast = mode === 'cast'
  const dead = mode === 'death'
  const bob = [0, -1, -1, -1, 0, 1, 1, 1][i % 8]
  const step = walk ? [0, 1, 2, 1, 0, -1, -2, -1][i] : 0
  const hit = mode === 'hit' ? [2, 4, 3, 1, 0][i] : 0
  const fall = dead ? [0, 0, 2, 4, 7, 10, 13, 16, 19, 22][i] : 0
  const reach = swing ? [0, -2, -4, -4, 2, 9, 10, 7, 3, 0][i] : 0
  const rise = cast ? [0, 2, 5, 8, 11, 12, 10, 7, 4, 0][i] : 0
  const x = 32 - hit + Math.round(reach * 0.36)
  const y = 29 + (walk ? -Math.abs(step) : swing ? [0, 1, 2, 2, -1, -1, 0, 0, 1, 0][i] : bob) + fall
  origin(x, y)
  // Une auréole gravée se défait en fragments à la chute.
  const halo = dead ? Math.max(0, 7 - i) : 8
  if (!dead) {
    for (const s of [-1, 1]) {
      line(13, s, -19, s * 6, -18)
      line(14, s * 6, -18, s * 11, -14)
      line(13, s * 11, -14, s * 14, -7)
    }
  }
  for (let n = 0; n < 16; n++) {
    const a = ((n - 8) * Math.PI) / 11
    const p = Math.round(14 * Math.sin(a)),
      q = -6 - Math.round(13 * Math.cos(a)) - fall
    if (n % 8 >= halo) continue
    for (let j = -2; j <= 2; j++) {
      const angle = a + j * 0.055
      const u = Math.round(Math.sin(angle) * 14),
        v = -6 - Math.round(13 * Math.cos(angle)) - fall
      box(0, u - 1, v - 1, 3, 3)
      box(13, u, v)
    }
    if (n % 2 === 0) gem(p, q, n === 8 ? 3 : 1, n === 8 ? 27 : 14)
  }
  if (dead && i >= 5) {
    origin(32, 45)
    for (const s of [-1, 1]) {
      poly(0, s * 2, 2, s * 8, -4, s * 14, -2, s * 19, 2)
      poly(21, s * 4, 1, s * 8, -3, s * 13, -1, s * 15, 1)
      line(23, s * 8, -3, s * 5, 0)
      for (let j = 0; j < 4; j++) box(27, s * (j * 4 + i), -3 - ((j * 5 + i * 4) % 19))
    }
    if (i < 8) {
      for (const s of [-1, 1]) {
        const dx = s * (i * 2 - 2)
        const dy = -13 + (i - 5) * 5
        poly(0, dx - 4, dy, dx, dy - 5, dx + 5, dy + 2, dx, dy + 3)
        poly(22, dx - 3, dy, dx, dy - 4, dx + 4, dy + 1, dx, dy + 2)
        line(23, dx - 3, dy, dx, dy - 4)
      }
    }
    gem(0, Math.min(-1, -10 + (i - 5) * 3), Math.max(3, 10 - i), i === 9 ? 25 : 27)
    return
  }
  // Grande chape découpée, deux pans brodés.
  const hem = 46 - y
  for (const s of [-1, 1]) {
    const trail = s * (front ? 13 : 12) - (!front ? 3 : 0) + bob
    poly(0, 0, -6, 9 * s, -5, trail, hem - 1, 7 * s, hem - 3, s * 4, hem, 0, hem - 2)
    poly(24, 0, -4, 8 * s, -4, trail - s, hem - 3, 7 * s, hem - 5, 4 * s, hem - 1, 0, hem - 3)
    line(26, 7 * s, 0, trail - 2 * s, hem - 4)
    line(25, s * 3, 2, s * 6, hem - 5)
    const foot = 47 - y - Math.max(0, step * s),
      leg = s * 5 + step
    if (fall < 8) {
      box(0, leg - 3, foot - 6, 7, 7)
      box(20, leg - 2, foot - 5, 5, 5)
      line(22, leg - 2, foot - 2, leg + 1, foot - 2)
      box(13, leg - 2, foot - 4, 5)
    }
  }
  poly(0, -9, -6, 0, -10, 9, -6, 6, 6, 0, 13, -6, 6)
  poly(20, -8, -6, 0, -9, 8, -6, 5, 5, 0, 12, -5, 5)
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j++) line(14, s * 5, 3 + j * 2, 0, 7 + j * 2)
    // Les grandes épaulières dessinent un portique de pierre.
    poly(0, s * 5, -6, s * 10, -12, s * 15, -8, s * 17, -2, s * 11, 0, s * 6, -2)
    poly(21, s * 6, -6, s * 10, -11, s * 14, -8, s * 16, -3, s * 10, -2)
    poly(23, s * 6, -6, s * 10, -11, s * 13, -8, s * 10, -8, s * 8, -5)
    line(14, s * 9, -3, s * 15, -5)
    line(15, s * 10, -4, s * 12, -5)
    const arm = s === 1 ? reach : Math.min(0, -reach)
    const u = s * (13 + Math.floor(rise / 4)) + Math.max(-2, Math.min(7, arm)) + step
    const v =
      3 -
      rise -
      Math.round(arm * 0.22) +
      (s === 1 && swing ? [0, -1, -3, -5, -5, -1, 0, 0, 0, 0][i] : 0)
    link(s * 11, -2, u, v, 2, 19)
    if (s === 1 && reach >= 7) {
      disk(0, u, v, 6)
      disk(26, u, v, 5)
      line(28, u + 4, v - 3, u + 5, v - 1)
      line(27, u - 9, v - 3, u - 3, v - 3)
      line(28, u - 11, v + 2, u - 5, v + 2)
    } else disk(0, u, v, 5)
    disk(20, u, v, 4)
    box(22, u - 3, v - 3, 7, 4)
    box(23, u - 2, v - 3, 4)
    box(14, u - 3, v, 7)
    for (let k = -2; k <= 2; k += 2) box(21, u + k, v + 2, 1, 2)
    gem(u, v - 1, 1, 27)
  }
  // Masque d'ivoire, regard fixe et clé de voûte.
  const face = front ? 0 : 2
  tile(face - 6, -16, [
    '....#####....',
    '..##edGde##..',
    '.#eedgggdee#.',
    '.#eddbgbddc#.',
    '#eddb#u#bdcc#',
    '#dcc##v##ccb#',
    '#dc#######cb#',
    '.#b#vu#uv#b#.',
    '.#c##rtr##b#.',
    '.#dc#rtr#cb#.',
    '..#d#rur#c#..',
    '...#c###c#...',
    '....#####....',
  ])
  const sealX = front ? 0 : 1
  const pulse = rise > 4 || reach > 5 || (!dead && i === 2)
  disk(0, sealX, 2, 7)
  disk(13, sealX, 2, 6)
  disk(14, sealX, 2, 5)
  disk(24, sealX, 2, 4)
  for (const s of [-1, 1]) {
    line(pulse ? 28 : 27, sealX, -2, sealX + 3 * s, 1)
    line(27, sealX + 3 * s, 1, sealX, 4)
    box(15, sealX + s * 5, 2)
  }
  box(pulse ? 7 : 28, sealX, 0, 1, 7)
  box(27, sealX, 1, 1, 2)
  if (rise > 1) for (const s of [-1, 1]) spark(s * 16, -rise - 5, 2)
  if (hit) spark(6, -6, hit)
}
function arenaChampion(mode, i, bare) {
  palette.splice(
    19,
    14,
    ...'371e36 743438 b56538 e9a44e fff2a3 3f1130 881835 c9243e ff5140 ffab61 74383a b6593b ed935d ffcb86'.split(
      ' ',
    ),
  )
  const front = mode.startsWith('map')
  const walk = mode === 'map-walk'
  const swing = mode === 'attack'
  const dead = mode === 'death'
  const bob = [0, -1, -1, 0, 0, 0, 1, 1][i % 8]
  const step = walk ? [0, 1, 2, 1, 0, -1, -2, -1][i] : 0
  const hit = mode === 'hit' ? [2, 4, 3, 1, 0][i] : 0
  const fall = dead ? [0, -1, 0, 2, 4, 7, 9, 10, 11, 11][i] : 0
  const reach = swing ? [0, -2, -4, -3, 1, 3, 3, 3, 1, 0][i] : 0
  const rise = mode === 'cast' ? [0, 2, 4, 7, 10, 11, 10, 7, 3, 0][i] : 0
  const x = 31 + reach - hit
  const y = 30 + (walk ? -Math.abs(step) : swing ? [0, 1, 2, 1, 0, 1, 2, 2, 1, 0][i] : bob) + fall
  origin(x, y)
  // La bannière suit le bassin avec un temps de retard.
  const hem = 47 - y
  const tail = (front ? -9 : -15) - Math.max(reach, 0) + bob
  poly(0, -6, -5, tail, hem - 4, -6, hem - 7, -3, hem - 3, 3, 3)
  poly(25, -6, -4, tail + 2, hem - 6, -6, hem - 9, -3, hem - 5, 1, 2)
  line(27, -6, -4, tail + 3, hem - 7)
  for (const s of [-1, 1]) {
    const foot = hem - Math.max(0, step * s)
    const u = s * (front ? 4 : 6) + step + (s < 0 ? -Math.max(reach, 0) : 0)
    link(s * 3, 3, u, foot - 2, 2, 29)
    box(0, u - 3, foot - 2, 8, 3)
    box(20, u - 2, foot - 2, 6, 2)
    box(22, u + 1, foot - 2, 3)
    if (fall < 6) {
      box(19, u - 2, foot - 7, 5, 5)
      box(21, u - 1, foot - 7, 3, 5)
      line(23, u, foot - 6, u, foot - 4)
      box(22, u - 2, foot - 7, 5)
    }
  }
  // Bras droit et glaive : la lame pivote dans la main, du recul à la détente.
  const u = (front ? 10 : 11) + step + (swing ? [0, -1, 0, 0, -1, 1, 1, 0, 0, 0][i] : 0)
  const v = Math.min(hem - 3, 1 - rise + (swing ? [0, -4, -9, -10, -7, -2, 1, 3, 2, 0][i] : 0))
  link(6, -6, u, v, 3, 29)
  const angle =
    ((swing
      ? [18, 2, -9, -18, 3, 80, 96, 98, 51, 18][i]
      : dead
        ? 18 + fall * 6
        : front
          ? 9
          : 18 - rise * 1.6) *
      Math.PI) /
    180
  const pt = (d, w) => [
    u + Math.round(d * Math.sin(angle) + w * Math.cos(angle)),
    v + Math.round(-d * Math.cos(angle) + w * Math.sin(angle)),
  ]
  poly(0, ...pt(2, -3), ...pt(12, -2), ...pt(16, 0), ...pt(12, 2), ...pt(2, 3))
  poly(2, ...pt(3, -2), ...pt(12, -1), ...pt(15, 0), ...pt(12, 1), ...pt(3, 2))
  poly(6, ...pt(3, -2), ...pt(12, -1), ...pt(15, 0), ...pt(3, 0))
  line(7, ...pt(4, -2), ...pt(13, -1))
  line(22, ...pt(3, -4), ...pt(3, 4))
  line(23, ...pt(4, -3), ...pt(4, 2))
  disk(0, u, v, 3)
  disk(20, u, v, 2)
  box(22, u - 1, v - 1, 3)
  gem(...pt(-4, 0), 1, 22)
  // Cuirasse de bronze, ceinture et lanières grenat.
  poly(0, -9, -7, -3, -10, 5, -10, 9, -7, 6, 4, -6, 4)
  for (const s of [-1, 1]) {
    poly(21, 0, -7, s * 6, -8, s * 8, -6, s * 6, -2, s, -2)
    line(23, s, -6, s * 6, -7)
    line(22, s, -5, s * 5, -6)
    line(20, s * 6, -3, s * 3, -2)
    for (let j = 0; j < 2; j++) line(21 + j, s * 4, -1 + j * 2, s, j * 2)
  }
  box(19, -6, 2, 13, 3)
  box(22, -6, 3, 13)
  for (let j = -2; j <= 2; j++) {
    const h = Math.min(hem - 1, 10 - Math.abs(j) * 2)
    line(25, j * 3, 5, j * 4, h)
    line(27, j * 3 - 1, 5, j * 4 - 1, h)
    box(22, j * 4, h)
  }
  gem(0, 3, 2, 22)
  // Le grand panache de crin marque la première moitié du combat.
  const f = (front ? 0 : 2) + Math.min(4, Math.max(0, fall - 6))
  if (dead) oy += Math.max(0, i - 5)
  if (!bare) {
    const tip = f - (front ? 9 : 15) + bob
    poly(
      0,
      tip,
      -10,
      tip + 2,
      -17,
      f - 7,
      -23,
      f + 2,
      -24,
      f + 6,
      -21,
      f + 4,
      -16,
      f - 4,
      -17,
      tip + 5,
      -15,
    )
    poly(
      25,
      tip + 1,
      -13,
      tip + 3,
      -17,
      f - 7,
      -22,
      f + 2,
      -23,
      f + 5,
      -21,
      f + 3,
      -17,
      f - 4,
      -18,
      tip + 5,
      -16,
    )
    poly(26, tip + 3, -16, f - 6, -22, f + 2, -23, f + 3, -20, f - 5, -19)
    line(27, f - 6, -21, f + 1, -22)
    line(28, f - 3, -22, f, -22)
    tile(f - 6, -19, [
      '....#####....',
      '..##dedcc##..',
      '.#eddddcbbc#.',
      '.#edddccbbc#.',
      '#deeeededddd#',
      '#cbb##d##bcb#',
      '#d#wu#d#uw#c#',
      '.#c##cdc##b#.',
      '.#dc#cdc#cb#.',
      '.#db#c#c#cb#.',
      '..#c#####b#..',
      '...#bcdcb#...',
      '....#####....',
    ])
  } else {
    tile(f - 6, -18, [
      '...##..##....',
      '..#ba##aa###.',
      '.#babaaabb#a#',
      '#a#aaa##aaaa#',
      '#aa##jjjaa#a#',
      '.#ahhjjjhjh#.',
      '.#f##fhh##f#.',
      '.#h#wjhfw#j#.',
      '.#fhjjlhhjf#.',
      '..#afhahfa#..',
      '..#aaeeaaa#..',
      '...#baaab#...',
      '....##a##....',
      '......#......',
    ])
    line(26, f + 3, -13, f + 2, -10)
    line(26, f + 1, -9, f, -8)
  }
  origin(x, y)
  // Épaule articulée et bouclier bombé à motif de soleil.
  disk(0, -7, -5, 5)
  disk(21, -7, -5, 4)
  line(23, -10, -7, -6, -9)
  line(22, -10, -5, -5, -7)
  const sx = -11 + (swing ? Math.round(reach * 0.7) : 0) - step
  const sy = Math.min(hem - 7, 2 - Math.round(rise * 0.42))
  link(-7, -5, sx, sy, 2, 29)
  disk(0, sx, sy, 8)
  disk(21, sx, sy, 7)
  disk(19, sx, sy, 6)
  disk(25, sx, sy, 5)
  for (let n = 0; n < 8; n++) {
    const a = (n * Math.PI) / 4
    const p = Math.round(5 * Math.sin(a)),
      q = Math.round(5 * Math.cos(a))
    line(22, sx, sy, sx + p, sy + q)
    box(q < 1 ? 23 : 21, sx + Math.round(p * 1.4), sy + Math.round(q * 1.4))
  }
  disk(19, sx, sy, 3)
  disk(22, sx, sy, 2)
  box(23, sx - 1, sy - 1, 2)
  if (rise > 4)
    for (const s of [-1, 1]) {
      const b = s * (15 + Math.round(rise / 2))
      line(27, b, 0, b + s * 2, -rise)
      box(23, b + s * 2, -rise - 2)
    }
  if (hit) spark(5, -6, hit)
}

// Le dernier cercle de créatures et les deux souverains des cryptes.
const spiderColors = {
  ashen_spider: ['steel', 'lava', 5],
  crypt_spider: ['bone', 'dusk', 6],
  obsidian_spider: ['dusk', 'lava', 7],
  cave_spider: ['gold', 'jade', 5],
  broodmother_spider: ['wine', 'bone', 8],
}
function lesserSpider(id, mode, i, step, swing, rise, fall, hit, bob) {
  const [body, accent, r] = spiderColors[id]
  palette.splice(19, 10, ...materials[body].split(' '), ...materials[accent].split(' '))
  const front = mode.startsWith('map')
  const lift = Math.max(0, 4 - Math.abs(3 - i) * 2)
  const high = mode === 'attack' ? lift : Math.floor(rise / 2)
  const base = 39 - Math.min(5, r - 5) - high + Math.floor(bob / 2)
  origin(32 + swing - hit, base + Math.min(7, fall))
  const ground = 47 - oy
  if (fall > 7) {
    for (const s of [-1, 1])
      for (let n = 0; n < 4; n++) {
        const u = s * (n * 3 + 1),
          v = ground - 1 - (n % 2) * 2
        line(0, 0, ground - 1, u, v)
        line(21, u, v, u - s * 2, v - 3)
      }
    disk(0, 0, ground - 3, 3)
    disk(20, 0, ground - 3, 2)
    return
  }
  const face = front ? 0 : 4
  for (const s of [-1, 1])
    for (let n = 0; n < 4; n++) {
      const t = (n % 2 ? step : -step) * s
      const spread = id === 'cave_spider' ? 5 : 4
      const span = s * (r + 2 + n * spread)
      const dx = n === 3 && s === 1 ? swing : 0
      const foot = ground - Math.max(0, t) - Math.abs(dx)
      arcLeg(3 * s, 1, span - s * (n + 1), -r + 4 - n * 2 + t + fall, span + s * t, foot)
      if (id === 'obsidian_spider')
        line(27, span - s * 2, -r + 4 - n * 2 + t + fall, span - s * 4, -r + 4 - n * 2 + t + fall)
    }
  disk(0, -face, -r + 1, r + 1)
  disk(20, -face, -r + 1, r)
  disk(21, -face - 1, -r, r - 2)
  for (const s of [-1, 1]) {
    const u = -face + s * (r - 2)
    if (id === 'obsidian_spider') {
      poly(0, u - 4, -3, u + 3 * s, -18, u + 4, -3)
      poly(21, u - 3, -4, u + 3 * s, -16, u + 3, -5)
      line(23, u, -5, u + 3 * s, -16)
    } else if (id === 'broodmother_spider') {
      for (let n = 0; n < 3; n++) gem(u - s * (n % 2) * 4, -15 + n * 5, 2, 27)
    } else if (id === 'ashen_spider') {
      line(27, -face, -4, u, -9)
      box(28, u, -11, 1, 2)
    } else if (id === 'crypt_spider') {
      box(19, u - 1, -8, 2, 3)
      box(27, -face + s, -5, 1, 3)
    } else line(22, -face, -4, u, -6)
  }
  const jaw = face + Math.max(0, swing)
  disk(0, jaw, 1, 6)
  disk(19, jaw, 1, 5)
  for (const s of [-1, 1]) {
    box(27, jaw + 2 * s - 1, -1, 3, 2)
    box(28, jaw + 4 * s, -2)
    const tooth = jaw + s * (3 + Math.max(0, swing))
    poly(23, jaw + s * 3, 2, tooth, 3, jaw + s, Math.min(ground, 6), jaw + 2 * s, 4)
    if (rise > 2) gem(jaw + s * 7, -rise, 1, 27)
  }
  if (hit) spark(jaw, 0, hit)
}
function skullMask(x, y) {
  tile(x - 6, y, [
    '...#######...',
    '..#eeeeedd#..',
    '.#edeeedddc#.',
    '.#dededdcdc#.',
    '.#ddcddcccb#.',
    '.#c###d###b#.',
    '.#d#u#c#u#c#.',
    '.#d###c###c#.',
    '..#edc#cdd#..',
    '...#c###c#...',
    '...#edcdc#...',
    '....#####....',
  ])
}

function courtOfBones(id, mode, i, step, swing, rise, fall, hit, bob) {
  const king = id === 'boss_bone_emperor'
  const front = mode.startsWith('map')
  const x = 32 + swing - hit
  const y = 30 + bob + Math.min(fall, 9) - Math.abs(step)
  origin(x, y)
  palette.splice(
    19,
    10,
    ...materials.bone.split(' '),
    ...materials[king ? 'dusk' : 'jade'].split(' '),
  )
  const foot = 47 - y
  if (fall >= 8) {
    for (const s of [-1, 1]) {
      for (let n = 0; n < 4; n++) {
        const u = s * (n * 4 + 1)
        line(21, u, foot, u + 2, foot - 4)
        box(23, u + 2, foot - 4, 2)
      }
      box(27, s * 9, -i, 1, 2)
    }
    skullMask(0, foot - 11)
    return
  }
  if (king) {
    // Manteau doublé d'améthyste et grand col de côtes dressées.
    for (const s of [-1, 1]) {
      const edge = s * (16 + bob)
      poly(0, 0, -6, s * 14, -6, edge, foot, s * 6, foot - 2, 0, foot)
      poly(24, 0, -6, s * 12, -5, edge - s, foot - 2, s * 6, foot - 4, 0, foot - 2)
      line(26, s * 6, -4, edge - 3 * s, foot - 5)
      line(14, s * 7, -1, s * 7, foot - 2)
      for (let j = 0; j < 3; j++) {
        const tip = s * (10 + j * 3)
        const v = -17 + j * 3 - bob
        poly(0, s * 4, 1, tip - 3 * s, v + 2, tip, v, tip, v + 7, s * 10, -1)
        line(22, s * 8, -3, tip - s, v + 2)
        box(23, tip - s, v + 1, 2)
      }
    }
    disk(0, 0, -2, 9)
    disk(19, 0, -2, 8)
    for (const s of [-1, 1]) for (let j = 0; j < 4; j++) line(22, 0, -2 + j * 2, s * 6, -4 + j * 2)
    box(13, -1, -4, 3, 14)
    gem(0, 2, 3, 27)
    for (const s of [-1, 1]) {
      const u = s * (14 + Math.floor(rise / 4)) + (s > 0 ? swing * 2 : 0) + step
      const v = 3 - rise - (s > 0 ? Math.abs(swing) : 0)
      link(s * 9, -4, u, v, 2, 20)
      disk(0, u, v, 3)
      for (let n = 0; n < 3; n++) box(23, u - 2 + n * 2, v - 1, 1, 3)
      if (s > 0) {
        const dx = u + Math.min(swing, 2)
        const dy = v - 12
        line(0, u, Math.min(foot, v + 10), dx, dy)
        line(14, u + 1, Math.min(foot, v + 10), dx + 1, dy)
        gem(dx, dy, 4, 26)
        gem(dx, dy, 2, 27)
        for (const dir of [-1, 1]) line(23, dx + dir * 2, dy + 5, dx + dir * 5, dy - 1)
      } else if (rise > 1) gem(u, v - 6, 3, 27)
    }
    const f = front ? 0 : 2
    skullMask(f, -15)
    for (let j = -2; j <= 2; j++) {
      const u = f + 3 * j,
        h = j === 0 ? 10 : Math.abs(j) === 1 ? 6 : 8
      poly(0, u - 3, -12, u + j, -13 - h, u + 3, -12)
      poly(14, u - 2, -13, u + j, -11 - h, u + 2, -13)
      line(15, u, -14, u + j, -11 - h)
    }
    box(13, f - 6, -13, 13, 2)
    gem(f, -13, 2, 27)
  } else {
    // Lourde pierre tombale au dos, masque de bronze et lanterne des morts.
    const back = front ? 0 : -6
    poly(0, back - 10, 9, back - 10, -15, back, -23, back + 10, -15, back + 10, 9)
    poly(20, back - 9, 6, back - 9, -14, back, -21, back + 9, -14, back + 9, 6)
    line(22, back - 9, -14, back, -21)
    box(19, back - 1, -19, 3, 9)
    box(19, back - 4, -16, 9, 2)
    box(27, back, -18, 1, 6)
    box(27, back - 3, -15, 7)
    for (const s of [-1, 1]) {
      const u = s * 6 + step,
        v = foot - Math.max(0, step * s)
      link(s * 5, 1, u, v - 4, 3, 19)
      box(0, u - 4, v - 4, 9, 5)
      box(21, u - 3, v - 3, 7, 3)
      box(22, u - 3, v - 3, 5)
    }
    poly(0, -13, -6, 0, -14, 13, -6, 9, 8, 0, 13, -9, 8)
    poly(24, -11, -5, 0, -12, 11, -5, 8, 7, 0, 11, -8, 7)
    for (const s of [-1, 1]) {
      disk(0, s * 10, -4, 6)
      disk(20, s * 10, -4, 5)
      line(22, s * 7, -8, s * 13, -7)
      line(13, s * 7, -3, s * 14, -5)
      const u = s * 14 + (s > 0 ? swing * 2 : 0) + step,
        v = 3 - rise - Math.abs(swing)
      link(s * 11, -2, u, v, 3, 19)
      box(14, u - 3, v - 2, 7)
      if (s < 0) {
        const a = u + bob - 1
        line(14, u, v, a, v + 4)
        disk(0, a, v + 7, 5)
        disk(26, a, v + 7, 4)
        disk(28, a, v + 7, 2)
        box(13, a - 3, v + 3, 7, 2)
        box(14, a - 3, v + 11, 7)
        for (const d of [-1, 1]) box(19, a + d * 3, v + 5, 1, 5)
      } else {
        // Clé monumentale abaissée sur la cible.
        const tip = u + swing,
          vv = v - 12 + 2 * Math.max(swing, 0)
        link(u, v, tip, vv, 1, 20)
        box(14, tip - 2, vv - 2, 7, 2)
        box(14, tip + 2, vv, 2, 4)
        box(14, tip - 1, vv, 2, 2)
        disk(0, u, v + 3, 4)
        disk(14, u, v + 3, 3)
        disk(0, u, v + 3, 1)
      }
      for (let j = 0; j < 4; j++) box(14, s * (2 + j * 2), 3 - j, 2, 2)
    }
    gem(0, 5, 3, 27)
    const c = front ? 0 : 2
    tile(c - 7, -14, [
      '.....#####.....',
      '...##bbbbc##...',
      '..#cddcccbbb#..',
      '.#cdccgbcbbbb#.',
      '.#bbbgGgbbbbb#.',
      '#bccg##gcccbbb#',
      '#ac##uuuuu##ba#',
      '#aa#########aa#',
      '#ab#cgcgcgc#ba#',
      '.#b#c#c#c#c#b#.',
      '..##b#c#c#b##..',
      '....#######....',
    ])
  }
  if (hit) spark(5, -6, hit)
}
function cohort(id, mode, i) {
  const step = mode === 'map-walk' ? [0, 1, 2, 1, 0, -1, -2, -1][i] : 0
  const swing = mode === 'attack' ? [0, -1, -2, -2, 0, 3, 3, 2, 1, 0][i] : 0
  const rise = mode === 'cast' ? [0, 2, 4, 6, 8, 9, 7, 5, 2, 0][i] : 0
  const fall = mode === 'death' ? [0, 0, 1, 2, 3, 5, 7, 8, 10, 12][i] : 0
  const hit = mode === 'hit' ? [2, 4, 3, 1, 0][i] : 0
  const bob = [0, -1, -1, 0, 0, 1, 1, 0][i % 8]
  const front = mode.startsWith('map')
  const args = [id, mode, i, step, swing, rise, fall, hit, bob]
  if (spiderColors[id]) return lesserSpider(...args)
  if (id.startsWith('boss_')) return courtOfBones(...args)
  const dummy = id === 'tutorial_dummy',
    orc = id === 'shrouded_orc',
    mage = id === 'crypt_mage',
    thief = id === 'whisper_thief',
    guard = id === 'bone_guard',
    bandit = id === 'ash_hound'
  const accent = {
    shrouded_orc: 'jade',
    crypt_mage: 'dusk',
    whisper_thief: 'jade',
    bone_guard: 'steel',
    ash_hound: 'lava',
    tutorial_dummy: 'gold',
    crypt_revenant: 'wine',
  }[id]
  palette.splice(
    19,
    10,
    ...materials[dummy || bandit ? 'gold' : 'bone'].split(' '),
    ...materials[accent].split(' '),
  )
  const y = 33 + bob + fall - Math.abs(step)
  origin(32 + swing - hit, y)
  const base = 47 - y
  const headX = front ? 0 : 2
  if (fall >= 8) {
    for (let n = -2; n <= 2; n++) {
      disk(0, n * 5, base - 3, 3)
      disk(20, n * 5, base - 3, 2)
      box(26, n * 5, base - 5)
    }
    if (mage || guard || id === 'crypt_revenant') skullMask(0, base - 11)
    else box(22, -6, base - 6, 13)
    return
  }
  if (dummy) {
    box(0, -2, -9, 5, base + 10)
    box(21, -1, -9, 3, base + 9)
    box(0, -9, base - 2, 19, 3)
    box(21, -8, base - 1, 17)
    const lean = swing * 2 - hit + step + (front ? 0 : 2)
    for (const s of [-1, 1]) {
      const u = lean + s * 13,
        v = -4 + s * swing - rise
      link(0, -3, u, v, 1, 20)
      disk(0, u, v, 3)
      disk(25, u, v, 2)
      line(22, lean, -9, lean + s * 6, -15)
    }
    disk(0, 0, 0, 7)
    disk(22, 0, 0, 6)
    disk(26, 0, 0, 5)
    disk(23, 0, 0, 3)
    disk(26, 0, 0, 2)
    tile(lean - 5, -14, [
      '..#######..',
      '.#eeedddd#.',
      '#edddddddc#',
      '#dd##dd##c#',
      '#dd##dd##c#',
      '. #dcccccb#.',
      '. #c#c#c#b#.',
      '..#######..',
    ])
  } else {
    const w = orc ? 9 : thief ? 4 : 6
    if (!orc) {
      for (const s of [-1, 1]) {
        const edge = (mage ? 11 : 8) * s + bob
        poly(0, 0, -5, s * w, -6, edge, base - 2, s * 3, base, 0, base - 4)
        poly(24, 0, -4, s * (w - 1), -4, edge - s, base - 4, s * 3, base - 2, 0, base - 6)
        line(26, s * 4, -1, edge - 2 * s, base - 5)
      }
    }
    for (const s of [-1, 1]) {
      const u = s * (w - 1) + step,
        v = base - Math.max(0, step * s)
      if (!mage) {
        link(s * 3, 2, u, v - 3, 2, 19)
        box(0, u - 3, v - 2, 7, 3)
        box(21, u - 2, v - 1, 5)
        box(22, u - 2, v - 4, 4)
      }
      const a = s * (w + 3) + (s > 0 ? 2 * swing : 0) + step,
        b = 2 - rise - (s > 0 ? Math.abs(swing) : 0)
      link(s * w, -4, a, b, orc ? 3 : 2, orc ? 25 : 20)
      if (guard && s < 0) {
        disk(0, a, b, 7)
        disk(21, a, b, 6)
        disk(25, a, b, 5)
        gem(a, b, 3, 22)
      } else if ((orc || mage || guard || id === 'crypt_revenant') && s > 0) {
        const u = a + swing + (mage ? 3 : 0),
          v = b - 12 + Math.max(0, 2 * swing)
        line(0, a, b + 7, u, v)
        line(14, a + 1, b + 7, u + 1, v)
        if (orc) {
          poly(0, u - 4, v - 4, u + 5, v - 6, u + 6, v + 4, u - 4, v + 1)
          poly(21, u - 3, v - 3, u + 4, v - 5, u + 5, v + 3, u - 3, v)
          line(23, u + 4, v - 5, u + 5, v + 3)
        } else if (mage) {
          gem(u, v, 4, 26)
          gem(u, v, 2, 28)
        } else if (guard) gem(u, v, 3, 22)
        else {
          poly(0, u - 4, v - 4, u + 4, v - 4, u + 5, v + 4, u - 5, v + 4)
          box(21, u - 3, v - 3, 7, 6)
          box(26, u - 3, v, 7)
        }
      } else if (thief || bandit) {
        const dx = a + s * 7
        poly(0, a - 2, b, a + 2, b, dx, b - 8 + swing)
        line(28, a, b, dx, b - 8 + swing)
        line(22, a - 2, b - 2, a + 2, b + 1)
      }
      if (rise > 2) spark(a, b - 4)
    }
    poly(0, -w - 1, -5, 0, -9, w + 1, -5, w - 1, 5, 0, 8, -w + 1, 5)
    poly(25, -w, -4, 0, -8, w, -4, w - 2, 4, 0, 6, -w + 2, 4)
    for (const s of [-1, 1]) {
      if (!bandit && !orc && !thief && !mage)
        for (let k = 0; k < 3; k++) line(22, s * 4, k * 2 - 3, 0, k * 2 - 1)
      else line(26, s * w, -4, 0, 4)
    }
    box(19, -w, 3, w * 2 + 1, 2)
    gem(0, 4, 1, 14)
    if (orc) {
      tile(headX - 8, -15, [
        '......######.....',
        '....##uuuttt#....',
        '...#uttuuutss#...',
        '##.#tttttttts#.##',
        '#utts##ttt##sstt#',
        '.#ts#GG#t#GG#ss#.',
        '..#stttsssttts#..',
        '...#twstttswts#..',
        '...#tw#####wss#..',
        '...#stwwwwwts#...',
        '....#sstttss#....',
        '.....#######.....',
      ])
      for (let j = 0; j < 3; j++) line(22, -10 + j * 3, -6, -12 + j * 3, -11)
    } else if (thief || bandit) {
      poly(0, headX - 7, -6, headX - 4, -13, headX, -17, headX + 6, -13, headX + 7, -6, headX, -2)
      line(26, headX - 6, -10, headX, -16)
      line(27, headX, -16, headX + 5, -12)
      for (const s of [-1, 1]) line(28, headX + s, -9, headX + s * 4, -10)
      box(25, headX - 5, -7, 11, 3)
      line(27, headX - 5, -7, headX + 5, -6)
      line(26, -4, -7, -13, bob - 5)
      if (bandit) box(22, headX - 5, -13, 11, 2)
    } else {
      skullMask(headX, -15)
      if (mage) {
        poly(0, -9, -11, -6, -17, 1, -21, 6, -17, 9, -11, 0, -14)
        line(26, -7, -13, 1, -20)
        line(27, 1, -20, 6, -15)
        gem(1, -15, 2, 27)
      } else if (guard) {
        box(19, headX - 6, -15, 13, 5)
        box(26, headX - 6, -12, 13, 2)
        box(22, headX - 1, -16, 3, 7)
      } else {
        line(25, -7, -16, 7, -12)
        line(26, -6, -14, 7, -11)
        for (const s of [-1, 1]) line(26, s * 4, -3, s * 12, -8)
      }
    }
  }
  if (hit) spark(5, -6, hit)
}

const cohortIds = new Set([
  'boss_bone_emperor',
  'boss_crypt_warden',
  'ash_hound',
  'shrouded_orc',
  'crypt_mage',
  'bone_guard',
  'whisper_thief',
  'ashen_spider',
  'crypt_spider',
  'obsidian_spider',
  'tutorial_dummy',
  'cave_spider',
  'crypt_revenant',
  'broodmother_spider',
])
// Les planches alternatives gardent le cadrage d'origine, y compris au moment de frapper.
for (let damage = 1; damage < 8; damage++) {
  const dir = new URL('../assets/sprites/monsters/crystal_golem/damage-' + damage + '/', import.meta.url)
  mkdirSync(dir, { recursive: true })
  for (const mode of ['idle', 'attack', 'cast', 'hit']) {
    offset = { x: 0, width: 64 * frames[mode] }
    pixels = Buffer.alloc(offset.width * 64 * 4)
    mirror = true
    for (let i = 0; i < frames[mode]; i++) {
      offset.x = i * 64
      golem(mode, i, damage)
    }
    writeFileSync(new URL(mode + '.png', dir), encodePng(offset.width, 64, pixels))
  }
}

if (!process.argv.includes('--wounds')) for (const set of [...Object.values(MONSTER_SPRITES), UNMASKED_CHAMPION]) {
  const { id } = set
  const dir = new URL('../assets/sprites/monsters/' + id + '/', import.meta.url)
  mkdirSync(dir, { recursive: true })
  for (const [mode, count] of Object.entries(frames)) {
    if (!set[mode]) continue
    offset = { x: 0, width: 64 * count }
    pixels = Buffer.alloc(offset.width * 64 * 4)
    mirror = id === 'crystal_golem' && !mode.startsWith('map')
    for (let i = 0; i < count; i++) {
      offset.x = i * 64
      if (id === 'crystal_golem') golem(mode, i)
      else if (id === 'tutorial_boss') sealGuardian(mode, i)
      else if (id === 'boss_colosseum_champion') arenaChampion(mode, i, set === UNMASKED_CHAMPION)
      else if (cohortIds.has(id)) cohort(id, mode, i)
      else monster(id, mode, i)
    }
    writeFileSync(new URL('..' + set[mode], import.meta.url), encodePng(offset.width, 64, pixels))
  }
}
