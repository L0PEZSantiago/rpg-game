import { monsterBrushes } from './monsterDraw.js'
import { MONSTER_SCORES } from './monsterScores.js'
/**
 * Animations des compétences en combat, dessinées en gros pixels sur un canevas posé sur la scène.
 * Rien à charger : tout est dessiné ici, comme les bruitages sont synthétisés dans audio/sfx.js.
 *
 *   SKILL_FX[id]            ce que joue une compétence de classe : { fx, sound, aim, stance }
 *   fxForSkill(skill)       la même chose pour n'importe quelle compétence (les compétences du bestiaire ont leur propre partition)
 *   createFxPlayer(canvas)  le lecteur : play(nom, géométrie), renderAt(nom, géométrie, k), clear()
 *
 * Géométrie : { from: boîte, to: [boîtes] } en pixels CSS du canevas ; une boîte = { x, y, w, h },
 * le carré où se tient un combattant (pieds en bas). `aim` dit où va l'effet : 'foe' (la cible),
 * 'self' (le lanceur), 'ally' / 'allies' (ceux qu'il soigne), 'both' (la cible, et un retour sur lui).
 * `stance` : le lanceur s'élance ('attack') ou incante ('cast').
 */

const TAU = Math.PI * 2
const clamp01 = (value) => Math.min(1, Math.max(0, value))
/** La part de `k` écoulée entre `a` et `b` : 0 avant, 1 après. */
const span = (k, a, b) => clamp01((k - a) / (b - a))
const lerp = (a, b, t) => a + (b - a) * t
const easeOut = (t) => 1 - (1 - t) ** 3
const easeIn = (t) => t * t
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
/** Monte puis redescend : 0 → 1 → 0. */
const bell = (t) => Math.sin(Math.PI * clamp01(t))

/** Un nombre entre 0 et 1, toujours le même pour une graine et un rang donnés. */
function rnd(seed, index) {
  const value = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453
  return value - Math.floor(value)
}

/* ───────── repères sur un combattant ───────── */
const at = (box, fx, fy) => ({ x: box.x + box.w * fx, y: box.y + box.h * fy })
const chest = (box) => at(box, 0.5, 0.6)
const head = (box) => at(box, 0.5, 0.26)
const feet = (box) => at(box, 0.5, 0.93)
const crown = (box) => at(box, 0.5, 0.1)

/* ───────── pinceaux ───────── */
/** Un carré de `size` gros pixels, calé sur la grille. */
function cell(ctx, g, x, y, color, size = 1, alpha = 1) {
  if (alpha <= 0.02) return
  const u = g.u
  const side = Math.max(1, Math.round(size)) * u
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.fillStyle = color
  ctx.fillRect(Math.round((x - side / 2) / u) * u, Math.round((y - side / 2) / u) * u, side, side)
}

/** Un petit dessin fait de lettres (une couleur par lettre, « . » = vide), centré sur (x, y). */
function sprite(ctx, g, map, palette, x, y, { flip = false, scale = 1, alpha = 1 } = {}) {
  if (alpha <= 0.02) return
  const u = g.u * scale
  const rows = map.length
  const cols = map[0].length
  const x0 = Math.round((x - (cols * u) / 2) / g.u) * g.u
  const y0 = Math.round((y - (rows * u) / 2) / g.u) * g.u
  ctx.globalAlpha = Math.min(1, alpha)
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const color = palette[map[row][flip ? cols - 1 - col : col]]
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(x0 + col * u, y0 + row * u, u, u)
    }
  }
}

/** Une lueur douce, ajoutée à ce qui est déjà dessiné. */
function glow(ctx, x, y, radius, rgb, alpha) {
  if (alpha <= 0.02 || radius <= 0) return
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius)
  light.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.min(1, alpha)})`)
  light.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`)
  const before = ctx.globalCompositeOperation
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = 1
  ctx.fillStyle = light
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  ctx.globalCompositeOperation = before
}

/** Une ligne de gros pixels. */
function stroke(ctx, g, x1, y1, x2, y2, color, size = 1, alpha = 1) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / g.u))
  for (let i = 0; i <= steps; i += 1) cell(ctx, g, lerp(x1, x2, i / steps), lerp(y1, y2, i / steps), color, size, alpha)
}

/* ───────── petits dessins ───────── */
const ARROW = ['......h..', '.f....hh.', 'fssssshhh', '.f....hh.', '......h..']
const DAGGER = ['.g.....', 'hgbbbbB', '.g.....']
const THORN = ['TT....', 'TTTTtt', 'TT....']
const BONE = ['w.....w', 'wWWWWWw', 'w.....w']
const NOTE = ['..nnn', '..n.n', '..n..', '..n..', 'nnn..', 'nnn..', '.n...']
const STAR = ['..y..', '.yYy.', 'yYYYy', '.yYy.', '..y..']
const ZED = ['zzzzz', '...z.', '..z..', '.z...', 'zzzzz']
const SKULL = ['.wwwww.', 'wwwwwww', 'wKKwKKw', 'wKKwKKw', 'wwwKwww', '.wwwww.', '.wKwKw.']
const PLUS = ['..p..', '..p..', 'ppppp', '..p..', '..p..']
const LEAF = ['..lL', '.lLL', 'lLL.', 'll..']
const FLAME = ['..o..', '.oO..', '.oOo.', 'oOYOo', 'oOYOo', '.oOo.']
const DROP = ['.r.', 'rRr', 'rRr', '.r.']
const SHIELD = ['sssssss', 'sSSgSSs', 'sSSgSSs', 'sgggggs', 'sSSgSSs', '.sSgSs.', '..sgs..', '...s...']
const CHEVRON = ['..c..', '.ccc.', 'cc.cc', 'c...c']
const EXCLAIM = ['wrrw', 'wrrw', 'wrrw', '.rr.', '....', '.rr.', '.rr.']

/* ───────── briques d'animation ───────── */
/** Un projectile de `from` à `to` entre `a` et `b` ; `draw(x, y, t)` dessine sa tête, `trail` sa traîne. */
function fly(ctx, g, k, a, b, from, to, { arc = 0, ease = (t) => t, draw, trail = null }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  const e = ease(t)
  const point = (v) => ({ x: lerp(from.x, to.x, v), y: lerp(from.y, to.y, v) - Math.sin(Math.PI * v) * arc })
  if (trail) {
    for (let i = trail.n; i >= 1; i -= 1) {
      const back = e - i * (trail.gap ?? 0.035)
      if (back <= 0) continue
      const p = point(back)
      const wobble = trail.wobble ? Math.sin((back * 9 + i) * 3) * g.u * trail.wobble : 0
      cell(ctx, g, p.x, p.y + wobble, trail.colors[i % trail.colors.length], trail.size ?? 1, (1 - i / (trail.n + 1)) * (trail.alpha ?? 0.9))
    }
  }
  const p = point(e)
  draw(p.x, p.y, t)
}

/** Des éclats qui jaillissent de `p` entre `a` et `b`. */
function burst(ctx, g, s, k, a, b, p, { n = 10, colors, reach = 0.45, size = 1, gravity = 0, id = 0, flat = 0.85, cone = null }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  for (let i = 0; i < n; i += 1) {
    const angle = cone ? cone[0] + rnd(s.seed, id * 97 + i) * (cone[1] - cone[0]) : rnd(s.seed, id * 97 + i) * TAU
    const speed = 0.35 + rnd(s.seed, id * 131 + i) * 0.65
    const far = easeOut(t) * g.L * reach * speed
    cell(ctx, g, p.x + Math.cos(angle) * far, p.y + Math.sin(angle) * far * flat + gravity * g.L * t * t, colors[i % colors.length], size, 1 - t * t)
  }
}

/** Un anneau qui s'élargit autour de `p`. */
function ring(ctx, g, k, a, b, p, { rx, ry, color, size = 1, from = 0.15, n = 30, alpha = 1 }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  const grow = lerp(from, 1, easeOut(t))
  for (let i = 0; i < n; i += 1) {
    const angle = (i / n) * TAU
    cell(ctx, g, p.x + Math.cos(angle) * rx * grow, p.y + Math.sin(angle) * ry * grow, color, size, (1 - t) * alpha)
  }
}

/** Un coup de lame : un croissant qui balaie de l'angle `start` à `end` autour de `c`. */
function slash(ctx, g, k, a, b, c, { r, start, end, colors, width = 2, squash = 0.9 }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  const sweep = easeOut(span(t, 0, 0.55))
  const fade = 1 - span(t, 0.5, 1)
  const steps = Math.max(8, Math.round((Math.abs(end - start) * r) / g.u))
  const reached = Math.round(steps * sweep)
  for (let i = 0; i <= reached; i += 1) {
    const angle = lerp(start, end, i / steps)
    // la lame est plus épaisse au milieu de sa course
    const thick = Math.max(1, Math.round(width * bell(i / steps) + 0.4))
    const tail = 0.35 + 0.65 * (i / Math.max(1, reached))
    for (let w = 0; w < thick; w += 1) {
      const radius = r - w * g.u
      cell(ctx, g, c.x + Math.cos(angle) * radius, c.y + Math.sin(angle) * radius * squash, colors[Math.min(colors.length - 1, w)], 1, fade * tail)
    }
  }
}

/** Des particules qui montent autour d'une boîte ; `draw(i, x, y, alpha, t)` dessine chacune. */
function rise(ctx, g, s, k, a, b, box, { n = 8, height = 0.8, sway = 0.05, id = 0, base = 0.95, draw }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  for (let i = 0; i < n; i += 1) {
    const delay = rnd(s.seed, id * 53 + i) * 0.45
    const life = span(t, delay, delay + 0.55)
    if (life <= 0 || life >= 1) continue
    const x = box.x + box.w * (0.12 + 0.76 * rnd(s.seed, id * 71 + i)) + Math.sin(life * TAU + i) * box.w * sway
    const y = box.y + box.h * base - easeOut(life) * box.h * height
    draw(i, x, y, bell(life), life)
  }
}

/** Une coupole qui se referme autour d'une boîte, du sol vers le sommet, puis brille. */
function dome(ctx, g, k, a, b, box, { color, hi, rgb, fill = 0.16 }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  const c = at(box, 0.5, 0.56)
  const rx = box.w * 0.46
  const ry = box.h * 0.5
  const built = easeOut(span(t, 0, 0.55))
  const fade = 1 - span(t, 0.75, 1)
  const n = Math.max(24, Math.round((TAU * rx) / g.u))
  for (let i = 0; i < n; i += 1) {
    const angle = (i / n) * TAU
    // se construit depuis le bas : on ne dessine que ce qui est sous la ligne qui monte
    const high = (1 - Math.sin(angle)) / 2
    if (1 - high > built) continue
    cell(ctx, g, c.x + Math.cos(angle) * rx, c.y - Math.sin(angle) * ry, i % 7 === 0 ? hi : color, 1, fade)
  }
  // le reflet qui passe, et le voile
  const glint = span(t, 0.45, 0.8)
  if (glint > 0 && glint < 1) {
    for (let i = 0; i < 5; i += 1) cell(ctx, g, c.x - rx * 0.5 + i * g.u + glint * rx * 0.3, c.y - ry * 0.45 - i * g.u + glint * ry * 0.2, hi, 1, bell(glint))
  }
  glow(ctx, c.x, c.y, Math.max(rx, ry) * 1.15, rgb, fill * built * fade + 0.3 * bell(span(t, 0.4, 0.75)))
}

/** Des volutes épaisses qui enflent autour de `p` (fumée, miasme, poison). */
function puffs(ctx, g, s, k, a, b, p, { n = 7, colors, reach = 0.32, size = 3, id = 0, lift = 0.12, hi = null }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  for (let i = 0; i < n; i += 1) {
    const angle = rnd(s.seed, id * 41 + i) * TAU
    const far = easeOut(t) * g.L * reach * (0.3 + rnd(s.seed, id * 67 + i) * 0.7)
    const swell = Math.max(1, Math.round(size * (0.5 + bell(t) * 0.8) * (0.6 + rnd(s.seed, id * 89 + i) * 0.6)))
    const x = p.x + Math.cos(angle) * far
    const y = p.y + Math.sin(angle) * far * 0.7 - t * g.L * lift
    cell(ctx, g, x, y, colors[i % colors.length], swell, bell(t) * 0.9)
    // un reflet sur chaque volute : elle se lit même sur un sprite sombre
    if (hi && swell > 1) cell(ctx, g, x - g.u, y - g.u, hi, 1, bell(t) * 0.8)
  }
}

/** Des pointes qui sortent du sol sous une boîte, l'une après l'autre. */
function spikes(ctx, g, k, a, b, box, { n = 5, colors, height = 0.62 }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  const ground = box.y + box.h * 0.96
  for (let i = 0; i < n; i += 1) {
    const out = easeOut(span(t, i * 0.09, i * 0.09 + 0.3)) * (1 - easeIn(span(t, 0.72, 1)))
    if (out <= 0) continue
    const x = box.x + box.w * (0.12 + (0.76 * i) / (n - 1))
    const tall = box.h * height * (0.6 + 0.4 * Math.abs(Math.sin(i * 2.3))) * out
    const rows = Math.max(1, Math.round(tall / g.u))
    for (let row = 0; row < rows; row += 1) {
      const wide = Math.max(1, Math.round(3 * (1 - row / rows)))
      cell(ctx, g, x, ground - row * g.u, colors[row % 3 === 0 ? 1 : 0], wide, 1)
    }
  }
}

/** Des ondes en arc qui avancent de `from` vers `to` (cri, musique, discorde). */
function waves(ctx, g, k, a, b, from, to, { n = 3, color, jag = 0, size = 1, tall = 0.22 }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  const dir = Math.sign(to.x - from.x) || g.dir
  for (let i = 0; i < n; i += 1) {
    const life = span(t, i * 0.16, i * 0.16 + 0.6)
    if (life <= 0 || life >= 1) continue
    const x = lerp(from.x, to.x, life)
    const y = lerp(from.y, to.y, life)
    const half = g.L * tall * (0.5 + life * 0.7)
    const rows = Math.max(3, Math.round(half / g.u))
    for (let row = -rows; row <= rows; row += 1) {
      const bend = Math.cos((row / rows) * (Math.PI / 2)) * g.L * 0.07
      const zig = jag ? (row % 2 ? 1 : -1) * g.u * jag : 0
      cell(ctx, g, x + dir * bend + zig, y + row * g.u, color, size, bell(life) * 0.95)
    }
  }
}

/** Des traits verticaux qui filent dans la colonne d'une boîte (téléportation, lumière). */
function streaks(ctx, g, s, k, a, b, box, { n = 9, colors, up = true, id = 0, long = 0.3 }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  for (let i = 0; i < n; i += 1) {
    const delay = rnd(s.seed, id * 37 + i) * 0.5
    const life = span(t, delay, delay + 0.5)
    if (life <= 0 || life >= 1) continue
    const x = box.x + box.w * (0.14 + 0.72 * rnd(s.seed, id * 59 + i))
    const travel = box.h * 0.95 * life
    const y = up ? box.y + box.h * 0.98 - travel : box.y - box.h * 0.1 + travel
    const rows = Math.max(2, Math.round((box.h * long * (0.5 + rnd(s.seed, id * 83 + i))) / g.u))
    for (let row = 0; row < rows; row += 1) cell(ctx, g, x, y + (up ? row : -row) * g.u, colors[i % colors.length], 1, bell(life) * (1 - row / rows))
  }
}

/** Une colonne de lumière qui tombe sur une boîte. */
function pillar(ctx, g, k, a, b, box, { rgb, core, edge, width = 0.42 }) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  const fall = easeIn(span(t, 0, 0.3))
  const fade = 1 - span(t, 0.6, 1)
  const cx = box.x + box.w / 2
  const half = (box.w * width * (0.6 + 0.4 * bell(span(t, 0, 0.5)))) / 2
  const top = box.y - box.h * 0.9
  const bottom = lerp(top, box.y + box.h * 0.96, fall)
  ctx.globalAlpha = 0.55 * fade
  ctx.fillStyle = edge
  ctx.fillRect(Math.round((cx - half) / g.u) * g.u, top, Math.round((half * 2) / g.u) * g.u, bottom - top)
  ctx.globalAlpha = 0.9 * fade
  ctx.fillStyle = core
  ctx.fillRect(Math.round((cx - half * 0.45) / g.u) * g.u, top, Math.max(g.u, Math.round((half * 0.9) / g.u) * g.u), bottom - top)
  glow(ctx, cx, box.y + box.h * 0.6, box.h * 0.75, rgb, 0.55 * fade * fall)
}

/** L'éclair blanc d'un impact. */
function flash(ctx, g, k, a, b, p, rgb, radius = 0.5) {
  const t = span(k, a, b)
  if (t <= 0 || t >= 1) return
  glow(ctx, p.x, p.y, g.L * radius * (0.6 + t * 0.6), rgb, 0.85 * (1 - t))
}

/* ───────── palettes ───────── */
const STEEL = ['#f4f7ff', '#b9c4dd', '#7c88a8']
const FIRE = ['#fff3b0', '#ffc24a', '#ff8a2e', '#d9482a']
const ARCANE = ['#f1e6ff', '#c79bff', '#8f6cff', '#5fd8ff']
const NATURE = ['#e6ffb8', '#9be35a', '#4fae3c', '#2f7a34']
const VENOM = ['#e9ffb0', '#a6e04a', '#5fae2e', '#7a4fb0']
const BLOOD = ['#ffd0c8', '#ff5a4a', '#c8241e', '#7a1414']
const SHADOW = ['#d9c8ff', '#8a63c9', '#4a2f7a', '#1c1230']
const BONEWHITE = ['#fffbe8', '#e6dcbf', '#a89c7c']
const HOLY = ['#ffffff', '#fff3b0', '#ffd75a', '#f0a830']
const GOLD = ['#fff6c8', '#ffd75a', '#e0a02c']
const ICE = ['#f2fbff', '#a9dcff', '#5fa8f0', '#2f6fd0']

const arrowPalette = (tip, fletch) => ({ h: tip, s: '#b08a56', f: fletch })
const DAGGER_PAL = { h: '#7a5230', g: '#e0a02c', b: '#b9c4dd', B: '#f4f7ff' }

/* ───────── les animations ───────── */
const iceColors = ['#479dd8', '#95efff', '#ffffff']
function icicle(ctx, g, x, y, dx, dy, alpha) {
  for (let i = 0; i < 3; i++) {
    stroke(ctx, g, x + (i - 1) * g.u, y, x + dx, y + dy, iceColors[i], 1, alpha)
  }
}

// La base en schiste se fend puis des arêtes de glace jaillissent en biais.
function frozenRock(ctx, g, x, y, height, opacity) {
  const rows = Math.max(1, Math.round(height / g.u))
  const width = Math.max(1, Math.min(4, Math.round(rows / 4)))
  for (let j = 0; j < rows; j++) {
    const ratio = j / rows
    const radius = Math.round(width * (1 - ratio))
    const cx = x + g.dir * j * g.u * 0.32
    const left = cx - radius * g.u
    const right = cx + radius * g.u
    const py = y - j * g.u
    stroke(ctx, g, left, py, right, py, ratio < 0.32 ? '#45435a' : '#3274ad', 1, opacity)
    if (radius) stroke(ctx, g, left, py, cx, py, ratio < 0.32 ? '#797683' : '#56d5ef', 1, opacity)
    cell(ctx, g, left, py, ratio < 0.32 ? '#bcb1a3' : '#e3ffff', 1, opacity)
  }
}

const FX = {
  iceSlam: {
    ms: 800,
    draw(ctx, k, g, s) {
      const start = feet(g.from)
      flash(ctx, g, k, 0.14, 0.53, chest(g.from), [125, 232, 255], 0.55)
      for (const box of g.to) {
        const end = feet(box)
        for (let i = 0; i <= 8; i++) {
          const t = span(k, 0.47 + i * 0.032, 0.74 + i * 0.032)
          if (t <= 0 || t >= 1) continue
          const length = box.h * (0.25 + rnd(s.seed, i) * 0.42) * easeOut(span(t, 0, 0.46))
          const base = { x: lerp(start.x, end.x, i / 8), y: lerp(start.y, end.y, i / 8) }
          frozenRock(ctx, g, base.x, base.y, length, 1 - span(t, 0.5, 1))
          burst(ctx, g, s, t, 0, 1, base, {
            n: 5, colors: ['#dcc5a6', '#655c64', '#b5c5d1'], id: i + 1,
            cone: [-2.9, -0.3], reach: 0.28, gravity: 0.2,
          })
        }
        burst(ctx, g, s, k, 0.68, 1, end, { n: 20, colors: iceColors, reach: 0.65, gravity: 0.15 })
      }
    },
  },
  frostShell: {
    ms: 800,
    draw(ctx, k, g) {
      const p = chest(g.from)
      for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12
        const r = g.from.h * (0.29 + 0.14 * easeOut(k))
        const x = Math.cos(a) * r
        const y = Math.sin(a) * r
        icicle(ctx, g, p.x + x, p.y + y, x * 0.42, y * 0.42, bell(k))
        stroke(ctx, g, p.x + x, p.y + y, p.x + r * Math.cos(a + TAU / 12), p.y + r * Math.sin(a + TAU / 12), iceColors[1], 1, bell(k))
      }
    },
  },
  hailstorm: {
    ms: 800,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        for (let i = 0; i < 16; i++) {
          const t = span(k, i * 0.04, 0.35 + i * 0.04)
          const p = at(box, rnd(s.seed, i), 0.6 + rnd(s.seed, i + 17) * 0.36)
          const h = box.h * (1 - t)
          icicle(ctx, g, p.x - h * 0.32, p.y - h, g.u * 2, g.u * 5, bell(t))
          if (t > 0.8 && t < 1) cell(ctx, g, p.x, p.y, '#ffffff', 3)
        }
      }
    },
  },
  /* ── mage ── */
  /** Éclair runique : un orbe violet qui file en zigzag, puis un cercle de runes. */
  arcBolt: {
    ms: 700,
    draw(ctx, k, g, s) {
      const from = chest(g.from)
      for (const box of g.to) {
        const to = chest(box)
        fly(ctx, g, k, 0.05, 0.42, from, to, {
          trail: { n: 9, colors: [ARCANE[3], ARCANE[1], ARCANE[2]], wobble: 2.2, gap: 0.04 },
          draw: (x, y, t) => {
            // l'éclair : une ligne brisée qui relie le lanceur à l'orbe
            let px = from.x
            let py = from.y
            const joints = 6
            for (let i = 1; i <= joints; i += 1) {
              const nx = lerp(from.x, x, i / joints)
              const ny = lerp(from.y, y, i / joints) + (i === joints ? 0 : (rnd(s.seed, i + Math.floor(t * 12) * 7) - 0.5) * g.L * 0.14)
              stroke(ctx, g, px, py, nx, ny, i % 2 ? ARCANE[3] : ARCANE[0], 1, 0.85)
              px = nx
              py = ny
            }
            glow(ctx, x, y, g.L * 0.28, [150, 120, 255], 0.85)
            cell(ctx, g, x, y, ARCANE[1], 4)
            cell(ctx, g, x, y, ARCANE[0], 2)
          },
        })
        flash(ctx, g, k, 0.4, 0.62, to, [170, 140, 255], 0.55)
        // le cercle de runes : des losanges qui tournent
        const spin = span(k, 0.4, 1)
        if (spin > 0 && spin < 1) {
          for (let i = 0; i < 8; i += 1) {
            const angle = (i / 8) * TAU + spin * 2.2
            const radius = g.L * (0.12 + 0.2 * easeOut(spin))
            cell(ctx, g, to.x + Math.cos(angle) * radius, to.y + Math.sin(angle) * radius * 0.8, i % 2 ? ARCANE[3] : ARCANE[0], i % 2 ? 1 : 2, 1 - spin)
          }
        }
        burst(ctx, g, s, k, 0.42, 0.9, to, { n: 10, colors: [ARCANE[3], ARCANE[0], ARCANE[1]], reach: 0.42 })
      }
    },
  },
  /** Téléportation : le lanceur se dissout en traits de lumière, un anneau se referme. */
  teleport: {
    ms: 850,
    draw(ctx, k, g, s) {
      const box = g.from
      const c = at(box, 0.5, 0.56)
      streaks(ctx, g, s, k, 0, 0.85, box, { n: 14, colors: [ARCANE[3], ARCANE[0], ARCANE[1]], up: true, long: 0.35 })
      const close = span(k, 0.1, 0.7)
      if (close > 0 && close < 1) {
        const shrink = 1 - easeIn(close)
        for (let i = 0; i < 26; i += 1) {
          const angle = (i / 26) * TAU + close * 3
          cell(ctx, g, c.x + Math.cos(angle) * box.w * 0.48 * shrink, c.y + Math.sin(angle) * box.h * 0.5 * shrink, i % 3 ? ARCANE[3] : ARCANE[0], 1, 0.4 + 0.6 * close)
        }
      }
      flash(ctx, g, k, 0.62, 0.95, c, [140, 220, 255], 0.7)
      burst(ctx, g, s, k, 0.66, 1, c, { n: 12, colors: [ARCANE[0], ARCANE[3]], reach: 0.5, id: 2 })
    },
  },
  /** Flammes ardentes : une boule de feu, une explosion, des flammes qui restent aux pieds. */
  fireball: {
    ms: 950,
    draw(ctx, k, g, s) {
      const from = chest(g.from)
      for (const box of g.to) {
        const to = chest(box)
        fly(ctx, g, k, 0.04, 0.4, from, to, {
          arc: g.L * 0.08,
          trail: { n: 10, colors: [FIRE[1], FIRE[2], FIRE[3], '#5a3a2a'], size: 2, wobble: 1, gap: 0.035 },
          draw: (x, y) => {
            glow(ctx, x, y, g.L * 0.3, [255, 150, 60], 0.85)
            cell(ctx, g, x, y, FIRE[2], 4)
            cell(ctx, g, x, y, FIRE[1], 2)
            cell(ctx, g, x + g.dir * g.u, y, FIRE[0], 1)
          },
        })
        flash(ctx, g, k, 0.38, 0.62, to, [255, 190, 90], 0.75)
        burst(ctx, g, s, k, 0.4, 0.85, to, { n: 16, colors: FIRE, reach: 0.55, size: 2 })
        burst(ctx, g, s, k, 0.42, 0.95, to, { n: 8, colors: ['#5a3a2a', '#3a2a22'], reach: 0.4, size: 2, gravity: -0.25, id: 3 })
        // les flammes qui restent
        const linger = span(k, 0.45, 1)
        if (linger > 0 && linger < 1) {
          for (let i = 0; i < 5; i += 1) {
            const x = box.x + box.w * (0.2 + i * 0.15)
            const lick = 0.8 + 0.4 * Math.sin(linger * 18 + i * 2)
            sprite(ctx, g, FLAME, { o: FIRE[3], O: FIRE[2], Y: FIRE[0] }, x, box.y + box.h * (0.9 - 0.05 * lick), { alpha: bell(linger) })
          }
        }
      }
    },
  },
  /** Sommeil arcanique : une poussière de lune qui descend en spirale, puis des « Z ». */
  sleepSpell: {
    ms: 1050,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const top = crown(box)
        const fall = span(k, 0, 0.6)
        if (fall > 0 && fall < 1) {
          for (let i = 0; i < 16; i += 1) {
            const life = span(fall, i * 0.04, i * 0.04 + 0.5)
            if (life <= 0 || life >= 1) continue
            const angle = life * 5 + i * 0.9
            const radius = box.w * 0.42 * (1 - life * 0.6)
            cell(ctx, g, top.x + Math.cos(angle) * radius, box.y - box.h * 0.25 + life * box.h * 0.7, i % 3 ? '#a9b8ff' : '#f1f3ff', 1, bell(life))
          }
        }
        glow(ctx, top.x, head(box).y, g.L * 0.5, [120, 130, 255], 0.35 * bell(span(k, 0.15, 0.9)))
        for (let i = 0; i < 3; i += 1) {
          const life = span(k, 0.35 + i * 0.16, 0.8 + i * 0.1)
          if (life <= 0 || life >= 1) continue
          sprite(ctx, g, ZED, { z: i === 2 ? '#f1f3ff' : '#a9b8ff' }, top.x + g.dir * -1 * box.w * (0.1 + i * 0.13) * easeOut(life) + box.w * 0.12, top.y - box.h * (0.02 + 0.3 * easeOut(life)) - i * g.u * 2, { scale: 1 + i * 0.5, alpha: bell(life) })
        }
      }
    },
  },

  /* ── druide ── */
  /** Dard épineux : trois épines coup sur coup, des feuilles à l'impact. */
  thornShot: {
    ms: 700,
    draw(ctx, k, g, s) {
      const from = chest(g.from)
      for (const box of g.to) {
        const to = chest(box)
        for (let i = 0; i < 3; i += 1) {
          const lane = (i - 1) * g.L * 0.07
          fly(ctx, g, k, 0.02 + i * 0.1, 0.36 + i * 0.1, { x: from.x, y: from.y + lane }, { x: to.x, y: to.y + lane }, {
            trail: { n: 4, colors: [NATURE[2], NATURE[3]], gap: 0.05 },
            draw: (x, y) => sprite(ctx, g, THORN, { T: NATURE[2], t: NATURE[0] }, x, y, { flip: g.dir < 0 }),
          })
          burst(ctx, g, s, k, 0.36 + i * 0.1, 0.8 + i * 0.07, { x: to.x, y: to.y + lane }, { n: 5, colors: [NATURE[1], NATURE[2], NATURE[0]], reach: 0.3, id: i + 1, gravity: 0.2 })
        }
      }
    },
  },
  /** Regermination : des feuilles et des pousses qui montent autour de celui qui est soigné. */
  regrowth: {
    ms: 950,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        glow(ctx, c.x, c.y, g.L * 0.6, [120, 230, 110], 0.4 * bell(k))
        rise(ctx, g, s, k, 0, 1, box, {
          n: 10,
          height: 0.85,
          sway: 0.07,
          draw: (i, x, y, alpha) => (i % 3 === 0 ? sprite(ctx, g, PLUS, { p: NATURE[0] }, x, y, { alpha }) : sprite(ctx, g, LEAF, { l: NATURE[2], L: NATURE[1] }, x, y, { alpha, flip: i % 2 === 0 })),
        })
        ring(ctx, g, k, 0.05, 0.6, feet(box), { rx: box.w * 0.5, ry: box.h * 0.1, color: NATURE[1] })
      }
    },
  },
  /** Écorce de guerre : des plaques d'écorce montent du sol et se referment sur le lanceur. */
  barkskin: {
    ms: 950,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const cx = box.x + box.w / 2
        const up = easeOut(span(k, 0, 0.5))
        const fade = 1 - span(k, 0.78, 1)
        for (const side of [-1, 1]) {
          // chaque plaque part du côté, monte, puis se serre contre le corps
          const hug = easeInOut(span(k, 0.35, 0.7))
          const x = cx + side * box.w * lerp(0.5, 0.3, hug)
          const rows = Math.round((box.h * 0.7 * up) / g.u)
          for (let row = 0; row < rows; row += 1) {
            const y = box.y + box.h * 0.95 - row * g.u
            const wide = 3 - (row > rows * 0.8 ? 1 : 0)
            for (let col = 0; col < wide; col += 1) {
              cell(ctx, g, x + side * col * g.u, y, (row + col) % 4 === 0 ? '#4a321c' : col === 0 ? '#9a6b3c' : '#7a5230', 1, fade)
            }
          }
        }
        ring(ctx, g, k, 0, 0.45, feet(box), { rx: box.w * 0.52, ry: box.h * 0.09, color: '#9a6b3c' })
        burst(ctx, g, s, k, 0.55, 0.95, chest(box), { n: 8, colors: [NATURE[1], NATURE[2]], reach: 0.4, gravity: 0.15 })
        glow(ctx, cx, chest(box).y, g.L * 0.5, [150, 200, 90], 0.3 * bell(span(k, 0.5, 0.95)))
      }
    },
  },
  /** Douce pourriture : un nuage vert et mauve qui enfle sur la cible, des bulles qui crèvent. */
  rot: {
    ms: 950,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        puffs(ctx, g, s, k, 0, 0.9, c, { n: 11, colors: [VENOM[2], VENOM[3], '#3f6b24'], reach: 0.4, size: 5, hi: VENOM[0] })
        rise(ctx, g, s, k, 0.1, 1, box, {
          n: 9,
          height: 0.6,
          id: 4,
          draw: (i, x, y, alpha, life) => {
            if (life > 0.82) burst(ctx, g, s, life, 0.82, 1, { x, y }, { n: 4, colors: [VENOM[0]], reach: 0.08, id: 10 + i })
            else cell(ctx, g, x, y, i % 2 ? VENOM[1] : VENOM[0], i % 3 === 0 ? 2 : 1, alpha)
          },
        })
      }
    },
  },

  /* ── assassin ── */
  /** Estoc d'ombre : une traînée sombre, puis un trait blanc qui transperce la cible. */
  shadowStab: {
    ms: 560,
    draw(ctx, k, g, s) {
      const from = chest(g.from)
      for (const box of g.to) {
        const to = chest(box)
        const dash = span(k, 0, 0.4)
        if (dash > 0 && dash < 1) {
          const tip = lerp(from.x, to.x, easeOut(dash))
          for (let i = 0; i < 12; i += 1) cell(ctx, g, tip - g.dir * i * g.u * 2.5, from.y + (i % 2 ? g.u : -g.u), i < 3 ? SHADOW[1] : SHADOW[2], i < 4 ? 2 : 1, (1 - i / 12) * 0.9)
        }
        const pierce = span(k, 0.3, 0.75)
        if (pierce > 0 && pierce < 1) {
          const reach = box.w * 0.55 * easeOut(span(pierce, 0, 0.4))
          stroke(ctx, g, to.x - g.dir * reach, to.y, to.x + g.dir * reach, to.y, '#ffffff', 1, 1 - span(pierce, 0.45, 1))
          stroke(ctx, g, to.x - g.dir * reach * 0.7, to.y + g.u, to.x + g.dir * reach * 0.7, to.y + g.u, SHADOW[0], 1, 0.8 * (1 - span(pierce, 0.45, 1)))
        }
        flash(ctx, g, k, 0.32, 0.55, to, [200, 170, 255], 0.35)
        burst(ctx, g, s, k, 0.34, 0.9, to, { n: 8, colors: [SHADOW[0], SHADOW[1], '#ffffff'], reach: 0.36 })
      }
    },
  },
  /** Pas de l'ombre : de la fumée noire, et deux reflets du lanceur qui glissent de côté. */
  fade: {
    ms: 850,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = at(box, 0.5, 0.6)
        puffs(ctx, g, s, k, 0, 0.9, c, { n: 12, colors: [SHADOW[2], SHADOW[3], SHADOW[1]], reach: 0.44, size: 5, lift: 0.05, hi: SHADOW[0] })
        for (const side of [-1, 1]) {
          const slide = span(k, 0.1, 0.8)
          if (slide <= 0 || slide >= 1) continue
          const x = c.x + side * box.w * 0.42 * easeOut(slide)
          // une silhouette : une tête et un corps en traits verticaux
          for (let row = 0; row < 9; row += 1) {
            const wide = row < 2 ? 1 : 2
            cell(ctx, g, x, box.y + box.h * 0.3 + row * g.u * 2.2, SHADOW[1], wide, bell(slide) * 0.55)
          }
        }
        streaks(ctx, g, s, k, 0.15, 0.95, box, { n: 6, colors: [SHADOW[0], SHADOW[1]], long: 0.18, id: 5 })
      }
    },
  },
  /** Rupture artérielle : deux entailles rouges en croix, le sang qui gicle puis retombe. */
  rupture: {
    ms: 780,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        const r = box.h * 0.36
        const cut = (a, b, flip) => {
          const t = span(k, a, b)
          if (t <= 0 || t >= 1) return
          const reach = easeOut(span(t, 0, 0.4))
          const fade = 1 - span(t, 0.5, 1)
          const x1 = c.x - r * flip
          const x2 = lerp(x1, c.x + r * flip, reach)
          const y2 = lerp(c.y - r * 0.8, c.y + r * 0.8, reach)
          stroke(ctx, g, x1, c.y - r * 0.8, x2, y2, BLOOD[1], 2, fade)
          stroke(ctx, g, x1, c.y - r * 0.8 - g.u, x2, y2 - g.u, '#ffffff', 1, fade * 0.9)
        }
        cut(0.02, 0.5, g.dir)
        cut(0.16, 0.66, -g.dir)
        burst(ctx, g, s, k, 0.22, 0.95, c, { n: 14, colors: [BLOOD[1], BLOOD[2], BLOOD[3]], reach: 0.5, gravity: 0.55, cone: [Math.PI * 1.1, Math.PI * 1.9] })
        rise(ctx, g, s, k, 0.3, 1, box, { n: 5, height: -0.35, base: 0.6, id: 6, draw: (i, x, y, alpha) => sprite(ctx, g, DROP, { r: BLOOD[2], R: BLOOD[1] }, x, y, { alpha }) })
      }
    },
  },
  /** Éventail de lames : cinq dagues partent en éventail et se rejoignent sur la cible. */
  bladeFan: {
    ms: 880,
    draw(ctx, k, g, s) {
      const from = chest(g.from)
      for (const box of g.to) {
        const to = chest(box)
        for (let i = 0; i < 5; i += 1) {
          const lane = i - 2
          const start = 0.02 + i * 0.07
          fly(ctx, g, k, start, start + 0.36, from, { x: to.x, y: to.y + lane * g.L * 0.05 }, {
            arc: -lane * g.L * 0.16,
            trail: { n: 3, colors: [STEEL[1], STEEL[2]], gap: 0.06 },
            draw: (x, y) => sprite(ctx, g, DAGGER, DAGGER_PAL, x, y, { flip: g.dir < 0 }),
          })
          burst(ctx, g, s, k, start + 0.36, start + 0.62, { x: to.x, y: to.y + lane * g.L * 0.05 }, { n: 4, colors: [STEEL[0], GOLD[1]], reach: 0.22, id: i + 1 })
        }
        flash(ctx, g, k, 0.4, 0.8, to, [220, 230, 255], 0.3)
      }
    },
  },

  /* ── guerrier ── */
  /** Entaille lourde : un grand croissant d'acier qui s'abat, des étincelles. */
  heavySlash: {
    ms: 620,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        const flip = g.dir
        slash(ctx, g, k, 0.02, 0.85, { x: c.x - flip * box.w * 0.05, y: c.y }, {
          r: box.h * 0.52,
          start: flip > 0 ? -Math.PI * 0.85 : -Math.PI * 0.15,
          end: flip > 0 ? Math.PI * 0.25 : Math.PI * 0.75,
          colors: ['#ffffff', STEEL[1], STEEL[2]],
          width: 4,
        })
        flash(ctx, g, k, 0.22, 0.5, c, [240, 245, 255], 0.5)
        burst(ctx, g, s, k, 0.26, 0.9, c, { n: 12, colors: [GOLD[0], GOLD[1], '#ffffff'], reach: 0.5, gravity: 0.3 })
      }
    },
  },
  /** Posture de défense : un grand bouclier d'acier se dresse devant le lanceur. */
  bulwark: {
    ms: 850,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const rise01 = easeOut(span(k, 0, 0.35))
        const fade = 1 - span(k, 0.8, 1)
        const x = box.x + box.w * (0.5 + g.dir * 0.3)
        const y = lerp(box.y + box.h * 1.05, box.y + box.h * 0.6, rise01)
        sprite(ctx, g, SHIELD, { s: STEEL[2], S: STEEL[1], g: GOLD[1] }, x, y, { scale: 2, alpha: fade })
        // le choc du bouclier planté au sol
        ring(ctx, g, k, 0.3, 0.7, { x, y: box.y + box.h * 0.95 }, { rx: box.w * 0.4, ry: box.h * 0.07, color: '#c9b48a' })
        burst(ctx, g, s, k, 0.32, 0.7, { x, y: box.y + box.h * 0.93 }, { n: 8, colors: ['#c9b48a', '#8a7a5c'], reach: 0.25, flat: 0.4 })
        const shine = span(k, 0.4, 0.75)
        if (shine > 0 && shine < 1) stroke(ctx, g, x - g.u * 5, y + g.u * 6 - shine * g.u * 14, x + g.u * 5, y - g.u * 4 - shine * g.u * 14, '#ffffff', 1, bell(shine) * 0.9)
        glow(ctx, x, y, g.L * 0.35, [150, 190, 255], 0.35 * bell(span(k, 0.3, 0.9)))
      }
    },
  },
  /** Brise rempart : une charge en traînée de poussière, un choc en anneau, des étoiles. */
  charge: {
    ms: 820,
    draw(ctx, k, g, s) {
      const from = feet(g.from)
      for (const box of g.to) {
        const to = chest(box)
        const run = span(k, 0, 0.42)
        if (run > 0 && run < 1) {
          const tip = lerp(from.x, to.x, easeIn(run))
          for (let i = 0; i < 10; i += 1) {
            const back = tip - g.dir * i * g.u * 3
            cell(ctx, g, back, from.y - (i % 3) * g.u, i % 2 ? '#c9b48a' : '#8a7a5c', 2 + (i % 2), (1 - i / 10) * 0.8)
            cell(ctx, g, back, to.y - g.L * 0.1 + (i % 4) * g.u * 2, '#ffffff', 1, (1 - i / 10) * 0.7)
          }
        }
        flash(ctx, g, k, 0.4, 0.62, to, [255, 240, 200], 0.6)
        ring(ctx, g, k, 0.4, 0.8, to, { rx: box.w * 0.55, ry: box.h * 0.45, color: '#fff6c8', size: 2, n: 22 })
        burst(ctx, g, s, k, 0.42, 0.9, to, { n: 10, colors: ['#c9b48a', '#ffffff', GOLD[1]], reach: 0.5 })
        for (let i = 0; i < 3; i += 1) {
          const pop = span(k, 0.5 + i * 0.06, 1)
          if (pop <= 0 || pop >= 1) continue
          const angle = -Math.PI / 2 + (i - 1) * 0.8
          sprite(ctx, g, STAR, { y: GOLD[1], Y: GOLD[0] }, head(box).x + Math.cos(angle) * box.w * 0.3 * easeOut(pop), head(box).y + Math.sin(angle) * box.h * 0.22 * easeOut(pop), { alpha: 1 - pop })
        }
      }
    },
  },
  /** Provocation : deux coups sur le bouclier, le cri part vers les ennemis, un cercle rouge au sol et un « ! » sur la tête. */
  taunt: {
    ms: 900,
    draw(ctx, k, g) {
      for (const box of g.to) {
        const mouth = head(box)
        const feet = at(box, 0.5, 0.96)
        // les deux coups sur le bouclier
        flash(ctx, g, k, 0.02, 0.2, chest(box), [255, 240, 200], 0.3)
        flash(ctx, g, k, 0.2, 0.38, chest(box), [255, 240, 200], 0.3)
        // le cri, tourné vers les ennemis
        waves(ctx, g, k, 0.22, 1, mouth, { x: mouth.x + g.dir * box.w * 1.1, y: mouth.y }, { n: 4, color: '#d9482a', size: 1, tall: 0.2, jag: 0.5 })
        waves(ctx, g, k, 0.3, 1, mouth, { x: mouth.x + g.dir * box.w * 0.9, y: mouth.y + box.h * 0.12 }, { n: 3, color: '#ff8a4a', size: 1, tall: 0.12 })
        // le cercle au sol : c'est lui qu'on vise
        ring(ctx, g, k, 0.15, 0.95, feet, { rx: box.w * 0.75, ry: box.h * 0.13, color: '#d9482a', size: 1, n: 26 })
        ring(ctx, g, k, 0.3, 1, feet, { rx: box.w * 0.55, ry: box.h * 0.09, color: '#ff8a4a', size: 1, n: 20 })
        // le « ! » qui jaillit au-dessus de sa tête
        const pop = span(k, 0.25, 0.95)
        if (pop > 0 && pop < 1) sprite(ctx, g, EXCLAIM, { r: '#ff5a3c', w: '#fff0e0' }, mouth.x, mouth.y - box.h * (0.22 + 0.1 * easeOut(pop)), { alpha: pop < 0.75 ? 1 : (1 - pop) * 4, scale: 1 })
        glow(ctx, mouth.x, chest(box).y, g.L * 0.55, [255, 90, 50], 0.3 * bell(k))
      }
    },
  },

  /* ── archer ── */
  /** Tir perçant : une flèche très rapide qui traverse la cible dans un trait blanc. */
  piercingShot: {
    ms: 560,
    draw(ctx, k, g, s) {
      const from = at(g.from, 0.5, 0.5)
      for (const box of g.to) {
        const to = at(box, 0.5, 0.5)
        const beyond = { x: to.x + g.dir * box.w * 0.7, y: to.y }
        fly(ctx, g, k, 0.02, 0.4, from, beyond, {
          trail: { n: 14, colors: ['#ffffff', STEEL[0], STEEL[1]], gap: 0.02, alpha: 0.8 },
          draw: (x, y) => sprite(ctx, g, ARROW, arrowPalette(STEEL[0], '#d9482a'), x, y, { flip: g.dir < 0 }),
        })
        // le trait blanc qui reste un instant après le passage de la flèche
        const line = span(k, 0.2, 0.9)
        if (line > 0 && line < 1) stroke(ctx, g, to.x - g.dir * box.w * 0.6, to.y, to.x + g.dir * box.w * 0.6, to.y, '#ffffff', 1, (1 - line) * 0.9)
        flash(ctx, g, k, 0.26, 0.5, to, [255, 255, 255], 0.4)
        burst(ctx, g, s, k, 0.28, 0.8, to, { n: 10, colors: ['#ffffff', STEEL[1]], reach: 0.45, size: 2, cone: g.dir > 0 ? [-0.6, 0.6] : [Math.PI - 0.6, Math.PI + 0.6] })
      }
    },
  },
  /** Flèche vénéneuse : une flèche à pointe verte qui goutte, une éclaboussure de poison. */
  venomArrow: {
    ms: 780,
    draw(ctx, k, g, s) {
      const from = at(g.from, 0.5, 0.5)
      for (const box of g.to) {
        const to = chest(box)
        fly(ctx, g, k, 0.03, 0.42, from, to, {
          arc: g.L * 0.06,
          trail: { n: 7, colors: [VENOM[1], VENOM[2]], gap: 0.045, wobble: 1.5 },
          draw: (x, y) => sprite(ctx, g, ARROW, arrowPalette(VENOM[1], VENOM[2]), x, y, { flip: g.dir < 0 }),
        })
        burst(ctx, g, s, k, 0.42, 0.95, to, { n: 14, colors: [VENOM[0], VENOM[1], VENOM[2]], reach: 0.42, gravity: 0.4 })
        puffs(ctx, g, s, k, 0.42, 1, to, { n: 5, colors: [VENOM[2], '#3f6b24'], reach: 0.22, size: 3, id: 2 })
      }
    },
  },
  /** Barrage de flèches : une pluie de flèches tombe du ciel sur la cible. */
  arrowRain: {
    ms: 1050,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        for (let i = 0; i < 12; i += 1) {
          const start = 0.02 + rnd(s.seed, i) * 0.5
          const x = box.x + box.w * (0.08 + 0.84 * rnd(s.seed, 20 + i))
          const land = { x, y: box.y + box.h * (0.55 + 0.4 * rnd(s.seed, 40 + i)) }
          const sky = { x: x - g.dir * g.L * 0.5, y: box.y - box.h * 0.9 }
          fly(ctx, g, k, start, start + 0.26, sky, land, {
            ease: easeIn,
            trail: { n: 4, colors: ['#ffffff', STEEL[1]], gap: 0.06, alpha: 0.6 },
            draw: (px, py) => {
              // la flèche pique vers le bas : une hampe en biais
              for (let j = 0; j < 8; j += 1) cell(ctx, g, px - g.dir * j * g.u * 0.7, py - j * g.u * 1.5, j === 0 ? '#ffffff' : j === 1 ? STEEL[0] : j >= 6 ? '#d9482a' : '#c9a36a', j <= 1 ? 2 : 1)
            },
          })
          burst(ctx, g, s, k, start + 0.26, start + 0.52, land, { n: 6, colors: ['#c9b48a', '#ffffff', '#8a7a5c'], reach: 0.2, size: 2, id: i + 1, flat: 0.5 })
        }
      }
    },
  },
  /** Mise en joue : un viseur doré se resserre sur l'œil du tireur, puis brille. */
  focusAim: {
    ms: 820,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const eye = at(box, 0.5 + g.dir * 0.06, 0.3)
        const tight = easeInOut(span(k, 0, 0.6))
        const fade = 1 - span(k, 0.8, 1)
        const radius = lerp(box.w * 0.55, box.w * 0.16, tight)
        const turn = (1 - tight) * 1.6
        for (let i = 0; i < 24; i += 1) {
          if (i % 6 === 0) continue
          const angle = (i / 24) * TAU + turn
          cell(ctx, g, eye.x + Math.cos(angle) * radius, eye.y + Math.sin(angle) * radius, i % 2 ? GOLD[1] : GOLD[0], 1, fade)
        }
        for (let i = 0; i < 4; i += 1) {
          const angle = (i / 4) * TAU + turn
          stroke(ctx, g, eye.x + Math.cos(angle) * radius * 0.6, eye.y + Math.sin(angle) * radius * 0.6, eye.x + Math.cos(angle) * radius * 1.3, eye.y + Math.sin(angle) * radius * 1.3, GOLD[1], 1, fade)
        }
        flash(ctx, g, k, 0.58, 0.9, eye, [255, 230, 120], 0.35)
        burst(ctx, g, s, k, 0.6, 1, eye, { n: 8, colors: GOLD, reach: 0.3 })
      }
    },
  },

  /* ── nécromancien ── */
  /** Piques osseuses : des pointes d'os sortent du sol sous la cible. */
  boneSpikes: {
    ms: 820,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        spikes(ctx, g, k, 0, 1, box, { n: 6, colors: [BONEWHITE[1], BONEWHITE[0], BONEWHITE[2]], height: 0.66 })
        burst(ctx, g, s, k, 0.18, 0.7, feet(box), { n: 10, colors: ['#8a7a5c', BONEWHITE[2]], reach: 0.35, flat: 0.5, gravity: -0.1 })
        flash(ctx, g, k, 0.2, 0.5, chest(box), [240, 235, 210], 0.35)
        for (let i = 0; i < 3; i += 1) {
          const start = 0.3 + i * 0.08
          fly(ctx, g, k, start, start + 0.45, chest(box), { x: chest(box).x + (i - 1) * box.w * 0.5, y: box.y + box.h * 0.2 }, {
            arc: g.L * 0.2,
            draw: (x, y, t) => sprite(ctx, g, BONE, { w: BONEWHITE[1], W: BONEWHITE[0] }, x, y, { alpha: 1 - t, flip: i === 0 }),
          })
        }
      }
    },
  },
  /** Drain vital : des orbes rouges quittent la cible et rejoignent le lanceur. */
  lifeDrain: {
    ms: 1050,
    draw(ctx, k, g, s) {
      const home = chest(g.from)
      for (const box of g.to) {
        const victim = chest(box)
        glow(ctx, victim.x, victim.y, g.L * 0.45, [200, 40, 70], 0.4 * bell(span(k, 0, 0.7)))
        for (let i = 0; i < 9; i += 1) {
          const start = 0.02 + i * 0.07
          fly(ctx, g, k, start, start + 0.42, { x: victim.x, y: victim.y + (rnd(s.seed, i) - 0.5) * box.h * 0.4 }, home, {
            arc: (rnd(s.seed, 30 + i) - 0.3) * g.L * 0.5,
            ease: easeInOut,
            trail: { n: 5, colors: [BLOOD[2], SHADOW[1]], gap: 0.05, size: 2 },
            draw: (x, y) => {
              glow(ctx, x, y, g.L * 0.12, [255, 70, 90], 0.7)
              cell(ctx, g, x, y, BLOOD[2], 3)
              cell(ctx, g, x, y, BLOOD[1], 2)
              cell(ctx, g, x - g.u * 0.5, y - g.u * 0.5, BLOOD[0], 1)
            },
          })
        }
      }
      glow(ctx, home.x, home.y, g.L * 0.5, [255, 90, 110], 0.45 * bell(span(k, 0.4, 1)))
      rise(ctx, g, s, k, 0.5, 1, g.from, { n: 5, height: 0.5, id: 7, draw: (i, x, y, alpha) => sprite(ctx, g, PLUS, { p: BLOOD[0] }, x, y, { alpha }) })
    },
  },
  /** Serment des morts : des flammes violettes entourent le lanceur, un crâne apparaît au-dessus. */
  deadOath: {
    ms: 980,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        rise(ctx, g, s, k, 0, 1, box, {
          n: 9,
          height: 0.75,
          sway: 0.04,
          draw: (i, x, y, alpha) => sprite(ctx, g, FLAME, { o: SHADOW[2], O: SHADOW[1], Y: SHADOW[0] }, x, y, { alpha }),
        })
        ring(ctx, g, k, 0, 0.5, feet(box), { rx: box.w * 0.5, ry: box.h * 0.1, color: SHADOW[1] })
        const show = span(k, 0.25, 0.95)
        if (show > 0 && show < 1) {
          const top = crown(box)
          sprite(ctx, g, SKULL, { w: BONEWHITE[0], K: SHADOW[3] }, top.x, top.y - box.h * 0.1 * easeOut(show), { scale: 1.5, alpha: bell(show) })
        }
        glow(ctx, chest(box).x, chest(box).y, g.L * 0.6, [150, 90, 230], 0.4 * bell(k))
      }
    },
  },
  /** Peste sépulcrale : un miasme violet tournoie sur la cible, des mouches, un crâne. */
  plague: {
    ms: 1050,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        puffs(ctx, g, s, k, 0, 0.95, c, { n: 12, colors: [SHADOW[2], '#3f4a2a', SHADOW[1], '#5a6b2e'], reach: 0.42, size: 5, hi: '#c8e060' })
        // les mouches : de petits points qui tournent vite
        const buzz = span(k, 0.1, 1)
        if (buzz > 0 && buzz < 1) {
          for (let i = 0; i < 9; i += 1) {
            const angle = buzz * (9 + i) + i * 1.7
            const radius = box.w * (0.2 + 0.22 * rnd(s.seed, 60 + i))
            cell(ctx, g, c.x + Math.cos(angle) * radius, c.y + Math.sin(angle * 1.3) * radius * 0.8, i % 2 ? '#1c1230' : '#c8e060', 1, bell(buzz))
          }
        }
        const show = span(k, 0.3, 0.95)
        if (show > 0 && show < 1) sprite(ctx, g, SKULL, { w: '#c8e060', K: SHADOW[3] }, c.x, box.y + box.h * 0.25 - box.h * 0.08 * show, { scale: 1.4, alpha: bell(show) * 0.9 })
      }
    },
  },

  /* ── barde ── */
  /** Vive harmonie : des notes dorées volent vers la cible, des notes vertes soignent le barde. */
  harmony: {
    ms: 980,
    draw(ctx, k, g, s) {
      const from = head(g.from)
      for (const box of g.to) {
        const to = chest(box)
        for (let i = 0; i < 5; i += 1) {
          const start = 0.02 + i * 0.08
          fly(ctx, g, k, start, start + 0.4, from, to, {
            arc: g.L * (0.1 + 0.08 * Math.sin(i * 2)),
            trail: { n: 3, colors: [GOLD[1], GOLD[2]], gap: 0.05 },
            draw: (x, y) => sprite(ctx, g, NOTE, { n: i % 2 ? GOLD[0] : GOLD[1] }, x, y + Math.sin(k * 30 + i) * g.u),
          })
          burst(ctx, g, s, k, start + 0.4, start + 0.62, to, { n: 4, colors: GOLD, reach: 0.24, id: i + 1 })
        }
      }
      rise(ctx, g, s, k, 0.35, 1, g.from, { n: 6, height: 0.7, id: 9, draw: (i, x, y, alpha) => sprite(ctx, g, i % 2 ? NOTE : PLUS, { n: NATURE[1], p: NATURE[0] }, x, y, { alpha }) })
      glow(ctx, chest(g.from).x, chest(g.from).y, g.L * 0.5, [120, 230, 110], 0.3 * bell(span(k, 0.35, 1)))
    },
  },
  /** Discordance : des ondes brisées, violettes, frappent la cible ; des notes fausses éclatent. */
  discord: {
    ms: 920,
    draw(ctx, k, g, s) {
      const from = head(g.from)
      for (const box of g.to) {
        const to = head(box)
        waves(ctx, g, k, 0, 0.75, from, to, { n: 4, color: '#c05cff', jag: 1.5, size: 1, tall: 0.24 })
        waves(ctx, g, k, 0.06, 0.8, from, to, { n: 3, color: '#ff5a8a', jag: 1, size: 1, tall: 0.15 })
        const shake = span(k, 0.45, 1)
        if (shake > 0 && shake < 1) {
          for (let i = 0; i < 4; i += 1) {
            const jitter = Math.sin(shake * 40 + i * 2) * g.u * 2
            sprite(ctx, g, NOTE, { n: i % 2 ? '#c05cff' : '#ff5a8a' }, box.x + box.w * (0.2 + i * 0.2) + jitter, box.y + box.h * (0.25 + 0.12 * (i % 2)) - shake * box.h * 0.1, { alpha: 1 - shake, flip: i % 2 === 0 })
          }
        }
        burst(ctx, g, s, k, 0.5, 1, to, { n: 10, colors: ['#c05cff', '#ff5a8a', '#1c1230'], reach: 0.42 })
      }
    },
  },
  /** Note acérée : une grande note file droit et tranche la cible. */
  sharpNote: {
    ms: 660,
    draw(ctx, k, g, s) {
      const from = head(g.from)
      for (const box of g.to) {
        const to = chest(box)
        fly(ctx, g, k, 0.03, 0.4, from, to, {
          trail: { n: 8, colors: ['#9be8ff', '#5fa8f0'], gap: 0.03 },
          draw: (x, y) => sprite(ctx, g, NOTE, { n: '#e8fbff' }, x, y, { scale: 2 }),
        })
        slash(ctx, g, k, 0.36, 1, to, { r: box.h * 0.4, start: g.dir > 0 ? -Math.PI * 0.75 : -Math.PI * 0.25, end: g.dir > 0 ? Math.PI * 0.15 : Math.PI * 0.85, colors: ['#ffffff', '#9be8ff'], width: 3 })
        burst(ctx, g, s, k, 0.4, 0.95, to, { n: 8, colors: ['#e8fbff', '#9be8ff'], reach: 0.4 })
      }
    },
  },
  /** Marche héroïque : trois coups de tambour font vibrer le sol, des notes rouge et or montent. */
  march: {
    ms: 1050,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const ground = feet(box)
        for (let beat = 0; beat < 3; beat += 1) {
          ring(ctx, g, k, beat * 0.24, beat * 0.24 + 0.34, ground, { rx: box.w * 0.6, ry: box.h * 0.12, color: beat % 2 ? GOLD[1] : '#ff8a4a', size: 2, n: 24 })
          flash(ctx, g, k, beat * 0.24, beat * 0.24 + 0.18, ground, [255, 190, 90], 0.3)
        }
        rise(ctx, g, s, k, 0.1, 1, box, { n: 8, height: 0.85, draw: (i, x, y, alpha) => sprite(ctx, g, i % 3 === 0 ? CHEVRON : NOTE, { n: i % 2 ? GOLD[1] : '#ff8a4a', c: '#ffd75a' }, x, y, { alpha }) })
      }
    },
  },

  /* ── guérisseur ── */
  /** Main secourable : un rayon doré descend sur celui qu'on soigne, des croix montent. */
  mend: {
    ms: 950,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        pillar(ctx, g, k, 0, 0.85, box, { rgb: [255, 230, 140], core: 'rgba(255, 252, 225, 0.95)', edge: 'rgba(255, 215, 90, 0.8)', width: 0.34 })
        rise(ctx, g, s, k, 0.2, 1, box, { n: 7, height: 0.8, draw: (i, x, y, alpha) => sprite(ctx, g, PLUS, { p: i % 2 ? HOLY[1] : '#b8ffb0' }, x, y, { alpha }) })
        ring(ctx, g, k, 0.25, 0.8, feet(box), { rx: box.w * 0.5, ry: box.h * 0.1, color: HOLY[2] })
      }
    },
  },
  /** Châtiment : une colonne de lumière blanche frappe l'ennemi, une croix éclate. */
  smite: {
    ms: 780,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        pillar(ctx, g, k, 0, 0.8, box, { rgb: [255, 245, 190], core: 'rgba(255, 255, 255, 1)', edge: 'rgba(255, 225, 120, 0.9)', width: 0.5 })
        const cross = span(k, 0.28, 0.85)
        if (cross > 0 && cross < 1) {
          const arm = box.w * 0.42 * easeOut(span(cross, 0, 0.4))
          stroke(ctx, g, c.x - arm, c.y, c.x + arm, c.y, '#ffffff', 2, 1 - cross)
          stroke(ctx, g, c.x, c.y - arm * 1.2, c.x, c.y + arm * 0.8, '#ffffff', 2, 1 - cross)
        }
        burst(ctx, g, s, k, 0.3, 0.95, feet(box), { n: 14, colors: HOLY, reach: 0.5, flat: 0.5, gravity: -0.15 })
      }
    },
  },
  /** Purification : des fumées d'ombre s'arrachent de chaque allié et se dissipent dans un éclat de lumière. */
  purify: {
    ms: 1000,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        rise(ctx, g, s, k, 0, 0.6, box, { n: 9, height: 1.05, sway: 0.12, base: 0.8, draw: (i, x, y, alpha) => cell(ctx, g, x, y, SHADOW[1 + (i % 3)], 2, alpha) })
        glow(ctx, c.x, c.y, g.L * 0.5, [255, 250, 220], 0.55 * bell(span(k, 0.35, 0.8)))
        ring(ctx, g, k, 0.4, 0.95, c, { rx: box.w * 0.55, ry: box.h * 0.45, color: '#ffffff', size: 2, n: 26 })
        burst(ctx, g, s, k, 0.45, 1, c, { n: 12, colors: HOLY, reach: 0.42, gravity: -0.2, id: 3 })
      }
    },
  },
  /** Cercle de soins : un cercle d'or s'ouvre sous chaque allié, des étincelles montent. */
  healCircle: {
    ms: 1050,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const ground = feet(box)
        ring(ctx, g, k, 0, 0.6, ground, { rx: box.w * 0.62, ry: box.h * 0.13, color: HOLY[2], size: 2, n: 28 })
        ring(ctx, g, k, 0.12, 0.75, ground, { rx: box.w * 0.48, ry: box.h * 0.1, color: '#b8ffb0', n: 24 })
        glow(ctx, ground.x, ground.y, g.L * 0.55, [255, 225, 120], 0.4 * bell(k))
        rise(ctx, g, s, k, 0.15, 1, box, { n: 9, height: 0.9, draw: (i, x, y, alpha) => (i % 3 === 0 ? sprite(ctx, g, PLUS, { p: '#b8ffb0' }, x, y, { alpha }) : cell(ctx, g, x, y, i % 2 ? HOLY[1] : HOLY[0], 1, alpha)) })
      }
    },
  },

  /* ── ce que font les ennemis (et tout ce qui n'a pas son animation à lui) ── */
  /** Un coup de griffes : trois entailles en biais. */
  strike: {
    ms: 520,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        const t = span(k, 0, 0.8)
        if (t > 0 && t < 1) {
          const reach = easeOut(span(t, 0, 0.45))
          const fade = 1 - span(t, 0.5, 1)
          for (let i = -1; i <= 1; i += 1) {
            const x1 = c.x + g.dir * box.w * 0.3 + i * box.w * 0.14
            const y1 = c.y - box.h * 0.32
            stroke(ctx, g, x1, y1, lerp(x1, x1 - g.dir * box.w * 0.5, reach), lerp(y1, y1 + box.h * 0.6, reach), i === 0 ? '#ffffff' : '#ffd0c8', i === 0 ? 2 : 1, fade)
          }
        }
        flash(ctx, g, k, 0.2, 0.5, c, [255, 220, 200], 0.35)
        burst(ctx, g, s, k, 0.24, 0.95, c, { n: 8, colors: ['#ffffff', '#ffb0a0', BLOOD[1]], reach: 0.4, gravity: 0.3 })
      }
    },
  },
  /** Un sort d'ombre : un orbe noir cerclé de violet. */
  darkBolt: {
    ms: 680,
    draw(ctx, k, g, s) {
      const from = chest(g.from)
      for (const box of g.to) {
        const to = chest(box)
        fly(ctx, g, k, 0.05, 0.44, from, to, {
          trail: { n: 8, colors: [SHADOW[1], SHADOW[2], SHADOW[3]], size: 2, gap: 0.04 },
          draw: (x, y) => {
            glow(ctx, x, y, g.L * 0.24, [130, 70, 210], 0.7)
            cell(ctx, g, x, y, SHADOW[1], 4)
            cell(ctx, g, x, y, SHADOW[3], 2)
          },
        })
        flash(ctx, g, k, 0.42, 0.66, to, [160, 100, 240], 0.5)
        burst(ctx, g, s, k, 0.44, 0.95, to, { n: 12, colors: [SHADOW[0], SHADOW[1], SHADOW[3]], reach: 0.45, size: 2 })
      }
    },
  },
  /** Un rugissement : des anneaux rouges autour de celui qui se renforce. */
  roar: {
    ms: 850,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        for (let i = 0; i < 3; i += 1) ring(ctx, g, k, i * 0.15, i * 0.15 + 0.5, c, { rx: box.w * 0.6, ry: box.h * 0.5, color: i % 2 ? '#ff8a4a' : '#d9482a', n: 26 })
        rise(ctx, g, s, k, 0.1, 1, box, { n: 6, height: 0.8, draw: (i, x, y, alpha) => sprite(ctx, g, CHEVRON, { c: '#ff8a4a' }, x, y, { alpha }) })
        glow(ctx, c.x, c.y, g.L * 0.6, [230, 70, 50], 0.4 * bell(k))
      }
    },
  },
  /** Un crachat de venin. */
  venomSpit: {
    ms: 740,
    draw(ctx, k, g, s) {
      const from = head(g.from)
      for (const box of g.to) {
        const to = chest(box)
        fly(ctx, g, k, 0.04, 0.42, from, to, {
          arc: g.L * 0.14,
          trail: { n: 6, colors: [VENOM[1], VENOM[2]], gap: 0.05, wobble: 1 },
          draw: (x, y) => {
            cell(ctx, g, x, y, VENOM[2], 3)
            cell(ctx, g, x, y, VENOM[0], 1)
          },
        })
        burst(ctx, g, s, k, 0.42, 0.95, to, { n: 12, colors: [VENOM[0], VENOM[1], VENOM[2]], reach: 0.4, gravity: 0.45 })
        puffs(ctx, g, s, k, 0.44, 1, to, { n: 5, colors: [VENOM[2], '#3f6b24'], reach: 0.2, size: 3, id: 2 })
      }
    },
  },
  /** Un bouclier magique : une coupole bleue se referme. */
  shieldUp: {
    ms: 850,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        dome(ctx, g, k, 0, 1, box, { color: ICE[1], hi: '#ffffff', rgb: [110, 180, 255] })
        burst(ctx, g, s, k, 0.5, 0.95, crown(box), { n: 8, colors: [ICE[0], ICE[1]], reach: 0.3 })
      }
    },
  },
  /** Des soins sombres : une lumière verte monte du sol. */
  darkMend: {
    ms: 880,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        glow(ctx, c.x, c.y, g.L * 0.6, [90, 220, 140], 0.45 * bell(k))
        streaks(ctx, g, s, k, 0, 0.9, box, { n: 9, colors: ['#b8ffb0', '#5fdc8a'], long: 0.22 })
        rise(ctx, g, s, k, 0.15, 1, box, { n: 6, height: 0.8, id: 3, draw: (i, x, y, alpha) => sprite(ctx, g, PLUS, { p: '#b8ffb0' }, x, y, { alpha }) })
      }
    },
  },
  /** Une malédiction : un crâne violet et son miasme s'abattent sur la cible. */
  hex: {
    ms: 900,
    draw(ctx, k, g, s) {
      const from = head(g.from)
      for (const box of g.to) {
        const to = head(box)
        fly(ctx, g, k, 0.03, 0.45, from, to, {
          arc: g.L * 0.18,
          trail: { n: 7, colors: [SHADOW[1], SHADOW[2]], size: 2, gap: 0.045 },
          draw: (x, y) => sprite(ctx, g, SKULL, { w: SHADOW[0], K: SHADOW[3] }, x, y),
        })
        puffs(ctx, g, s, k, 0.42, 1, chest(box), { n: 10, colors: [SHADOW[2], SHADOW[1], SHADOW[3]], reach: 0.38, size: 5, hi: SHADOW[0] })
        ring(ctx, g, k, 0.44, 0.95, chest(box), { rx: box.w * 0.5, ry: box.h * 0.45, color: SHADOW[1], n: 22 })
      }
    },
  },
  /** Un coup qui assomme : un choc, puis des étoiles qui tournent. */
  stunHit: {
    ms: 780,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        flash(ctx, g, k, 0.05, 0.4, c, [255, 245, 200], 0.6)
        ring(ctx, g, k, 0.05, 0.5, c, { rx: box.w * 0.5, ry: box.h * 0.42, color: '#fff6c8', size: 2, n: 20 })
        burst(ctx, g, s, k, 0.08, 0.7, c, { n: 10, colors: ['#ffffff', GOLD[1], '#c9b48a'], reach: 0.48 })
        const turn = span(k, 0.25, 1)
        if (turn > 0 && turn < 1) {
          for (let i = 0; i < 3; i += 1) {
            const angle = (i / 3) * TAU + turn * 6
            sprite(ctx, g, STAR, { y: GOLD[1], Y: GOLD[0] }, head(box).x + Math.cos(angle) * box.w * 0.3, crown(box).y + Math.sin(angle) * box.h * 0.06, { alpha: 1 - span(turn, 0.7, 1) })
          }
        }
      }
    },
  },
  /** Un souffle de terreur : des ondes sombres et un regard qui glace. */
  dread: {
    ms: 900,
    draw(ctx, k, g, s) {
      const from = head(g.from)
      for (const box of g.to) {
        const to = head(box)
        waves(ctx, g, k, 0, 0.75, from, to, { n: 4, color: SHADOW[1], jag: 1, tall: 0.26 })
        streaks(ctx, g, s, k, 0.4, 1, box, { n: 8, colors: [SHADOW[1], '#5f6bd0'], up: false, long: 0.2 })
        glow(ctx, to.x, chest(box).y, g.L * 0.55, [90, 60, 190], 0.4 * bell(span(k, 0.35, 1)))
      }
    },
  },
  /** Cerbère — triple morsure : trois claquements de mâchoires, l'un après l'autre, et le sang. */
  tripleBite: {
    ms: 950,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const spots = [at(box, 0.3, 0.34), at(box, 0.68, 0.5), at(box, 0.46, 0.72)]
        spots.forEach((p, i) => {
          const a = 0.04 + i * 0.25
          const t = span(k, a, a + 0.24)
          if (t > 0 && t < 1) {
            // deux rangées de crocs qui se referment
            const gap = (1 - Math.min(1, t * 2.2)) * g.L * 0.16
            const fade = 1 - span(t, 0.65, 1)
            for (let j = -2; j <= 2; j += 1) {
              cell(ctx, g, p.x + j * g.u * 3, p.y - gap - g.u, BONEWHITE[0], 2, fade)
              cell(ctx, g, p.x + j * g.u * 3, p.y - gap - g.u * 3, BONEWHITE[1], 2, fade)
              cell(ctx, g, p.x + j * g.u * 3 + g.u, p.y + gap + g.u, BONEWHITE[0], 2, fade)
              cell(ctx, g, p.x + j * g.u * 3 + g.u, p.y + gap + g.u * 3, BONEWHITE[1], 2, fade)
            }
          }
          flash(ctx, g, k, a + 0.1, a + 0.3, p, [255, 226, 205], 0.36)
          burst(ctx, g, s, k, a + 0.1, a + 0.55, p, { n: 7, colors: BLOOD, reach: 0.3, size: 2, gravity: 0.5, id: i })
        })
      }
    },
  },
  /** Cerbère — souffle infernal : une gueule crache un torrent de flammes. */
  hellBreath: {
    ms: 1050,
    draw(ctx, k, g, s) {
      const from = head(g.from)
      glow(ctx, from.x, from.y, g.L * 0.42, [255, 140, 50], 0.6 * bell(span(k, 0, 0.6)))
      for (const box of g.to) {
        const to = chest(box)
        waves(ctx, g, k, 0, 0.7, from, to, { n: 5, color: FIRE[2], jag: 1, size: 2, tall: 0.2 })
        waves(ctx, g, k, 0.05, 0.75, from, to, { n: 4, color: FIRE[1], size: 1, tall: 0.12 })
        flash(ctx, g, k, 0.4, 0.75, to, [255, 170, 70], 0.8)
        burst(ctx, g, s, k, 0.4, 0.95, to, { n: 18, colors: FIRE, reach: 0.55, size: 2, gravity: -0.3 })
        streaks(ctx, g, s, k, 0.5, 1, box, { n: 9, colors: [FIRE[2], FIRE[3]], up: true, long: 0.25 })
      }
    },
  },
  /** Cerbère — brasier des trois gueules : trois torrents à la fois, puis une colonne de feu. */
  hellInferno: {
    ms: 1300,
    draw(ctx, k, g, s) {
      const from = head(g.from)
      glow(ctx, from.x, from.y, g.L * 0.6, [255, 120, 40], 0.75 * bell(span(k, 0, 0.55)))
      for (const box of g.to) {
        const to = chest(box)
        for (const lift of [-0.18, 0, 0.18]) {
          waves(ctx, g, k, 0, 0.6, { x: from.x, y: from.y + g.L * lift }, { x: to.x, y: to.y + g.L * lift * 0.5 }, { n: 4, color: lift ? FIRE[2] : FIRE[0], jag: 1, size: 2, tall: 0.14 })
        }
        pillar(ctx, g, k, 0.45, 1, box, { rgb: [255, 150, 60], core: FIRE[0], edge: FIRE[2], width: 0.62 })
        flash(ctx, g, k, 0.42, 0.8, to, [255, 200, 110], 1)
        burst(ctx, g, s, k, 0.45, 1, to, { n: 22, colors: FIRE, reach: 0.7, size: 2, gravity: -0.35 })
        burst(ctx, g, s, k, 0.5, 1, to, { n: 8, colors: ['#5a3a2a', '#3a2a22'], reach: 0.5, size: 2, gravity: -0.25, id: 4 })
      }
    },
  },
  /** Cerbère — hurlement des trois gueules : trois ondes rouges qui s'élargissent, et la peur qui retombe. */
  hellHowl: {
    ms: 1000,
    draw(ctx, k, g, s) {
      const mouth = head(g.from)
      for (let i = 0; i < 3; i += 1) {
        ring(ctx, g, k, i * 0.14, 0.55 + i * 0.14, mouth, { rx: g.L * (0.5 + i * 0.25), ry: g.L * (0.3 + i * 0.14), color: i === 1 ? FIRE[2] : BLOOD[1], size: 2, n: 26 })
      }
      for (const box of g.to) {
        waves(ctx, g, k, 0.1, 0.8, mouth, head(box), { n: 4, color: BLOOD[2], jag: 1, tall: 0.26 })
        streaks(ctx, g, s, k, 0.45, 1, box, { n: 8, colors: [BLOOD[2], SHADOW[1]], up: false, long: 0.2 })
        glow(ctx, head(box).x, chest(box).y, g.L * 0.55, [200, 50, 40], 0.4 * bell(span(k, 0.4, 1)))
      }
    },
  },
  /** Cerbère — chaînes ardentes : des maillons rougis s'enroulent autour de la cible. */
  hellChains: {
    ms: 950,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        for (let i = 0; i < 3; i += 1) {
          ring(ctx, g, k, 0.08 * i, 0.55 + 0.12 * i, at(box, 0.5, 0.35 + i * 0.2), { rx: box.w * 0.46, ry: box.h * 0.07, color: i === 1 ? FIRE[2] : STEEL[2], size: 2, from: 0.85, n: 22 })
        }
        flash(ctx, g, k, 0.3, 0.6, c, [255, 150, 70], 0.5)
        burst(ctx, g, s, k, 0.35, 0.9, c, { n: 10, colors: [FIRE[1], FIRE[2], STEEL[1]], reach: 0.35, size: 2, gravity: 0.4 })
      }
    },
  },
  /** Cerbère — pluie de cendres : des braises tombent de la voûte, la fumée aveugle. */
  ashRain: {
    ms: 1100,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        streaks(ctx, g, s, k, 0, 0.85, box, { n: 14, colors: [FIRE[2], '#8a8580', FIRE[3], '#5a5550'], up: false, long: 0.32 })
        puffs(ctx, g, s, k, 0.3, 1, head(box), { n: 9, colors: ['#6a6460', '#4a4542', '#8a8580'], reach: 0.4, size: 5, hi: '#b0a8a0' })
        burst(ctx, g, s, k, 0.45, 0.95, feet(box), { n: 10, colors: FIRE, reach: 0.4, size: 2, gravity: -0.2 })
        glow(ctx, chest(box).x, chest(box).y, g.L * 0.5, [255, 120, 50], 0.35 * bell(span(k, 0.2, 0.9)))
      }
    },
  },
  /** Cerbère — trois gueules, une proie : les trois mâchoires se referment en même temps. */
  hellMaw: {
    ms: 950,
    draw(ctx, k, g, s) {
      for (const box of g.to) {
        const c = chest(box)
        const t = span(k, 0.05, 0.4)
        if (t > 0) {
          const gap = (1 - Math.min(1, t * 1.6)) * g.L * 0.3
          const fade = 1 - span(k, 0.6, 0.9)
          for (const lift of [-0.26, 0, 0.26]) {
            for (let j = -3; j <= 3; j += 1) {
              cell(ctx, g, c.x + j * g.u * 3, c.y + box.h * lift - gap - g.u * 2, BONEWHITE[0], 2, fade)
              cell(ctx, g, c.x + j * g.u * 3 + g.u, c.y + box.h * lift + gap + g.u * 2, BONEWHITE[0], 2, fade)
            }
          }
        }
        flash(ctx, g, k, 0.3, 0.6, c, [255, 220, 200], 0.7)
        burst(ctx, g, s, k, 0.32, 0.9, c, { n: 18, colors: BLOOD, reach: 0.55, size: 2, gravity: 0.5 })
        ring(ctx, g, k, 0.3, 0.75, c, { rx: box.w * 0.55, ry: box.h * 0.45, color: BLOOD[1], size: 2, n: 24 })
      }
    },
  },
}

/** Gestes du bestiaire, à la cadence des planches. */
const paintMonster = monsterBrushes({at,feet,chest,span,bell,lerp,easeOut,rnd,sprite,stroke,cell,ring,slash,burst,dome,waves,spikes,streaks,puffs,pillar,glow})
const byMonster = {}
const cerberus = {}
for (const [id,score] of Object.entries(MONSTER_SCORES)){
 const self=['heal','shell','cry','veil','wall'].includes(score.move)
 const attack=['cut','bite','dash','slam','spin'].includes(score.move)||id==='guardian_slam'
 const key='monster-'+id
 FX[key]={ms:800,draw:paintMonster(score,score.signature)}
 const table=id.startsWith('cerberus_')||id==='hell_verdict'?cerberus:byMonster
 table[id]=Object.freeze({fx:key,sound:key,aim:self?'self':'foe',stance:attack?'attack':'cast'})
}

// Une exécution reprend le geste de la classe et brise le cercle de posture à l'impact.
const finishers = {
  warrior: ['heavySlash', '#ffc56b', 'fx-slash'],
  assassin: ['shadowStab', '#ff5681', 'fx-stab'],
  archer: ['piercingShot', '#c4eb6b', 'fx-arrow'],
  mage: ['arcBolt', '#8ccaff', 'fx-zap'],
  druid: ['thornShot', '#73e588', 'fx-thorn'],
  necromancer: ['boneSpikes', '#bf91ff', 'fx-bones'],
  bard: ['sharpNote', '#ff89da', 'fx-note'],
  healer: ['smite', '#ffe795', 'fx-smite'],
}
for (const [id, [gesture, color]] of Object.entries(finishers)) {
  FX['finish_' + id] = {
    ms: 760,
    draw(ctx, k, g, s) {
      FX[gesture].draw(ctx, k, g, s)
      for (const box of g.to) {
        const p = chest(box)
        ring(ctx, g, k, 0, .48, p, { rx:box.h*.12, ry:box.h*.12, from:4, color, size:2 })
        flash(ctx, g, k, .37, .65, p, [255, 223, 173], .7)
        burst(ctx, g, s, k, .4, 1, p, { n:28, colors:['#fff9ce',color,'#f9a144'], reach:.88, size:2, gravity:.46 })
      }
    },
  }
}

export function tacticFx(choice, classId) {
  if (choice === 'execute' && finishers[classId]) return { fx:'finish_' + classId, sound:finishers[classId][2] }
  const effects = {
    barrel: ['fireball', 'fx-fire'], pillar: ['iceSlam', 'slam'], crystal: ['arcBolt', 'fx-zap'],
    heal: ['mend','fx-mend'], guard: ['bulwark','fx-clang'],
  }
  const [fx, sound] = effects[choice] ?? ['heavySlash','fx-slash']
  return { fx, sound }
}

export const FX_NAMES = Object.keys(FX)
export const fxDuration = (name) => FX[name]?.ms ?? 0

/* ───────── quelle animation pour quelle compétence ───────── */
const spec = (fx, sound, aim = 'foe', stance = 'cast') => Object.freeze({ fx, sound, aim, stance })

/** Chaque compétence de classe a son animation et son bruitage à elle. */
export const SKILL_FX = Object.freeze({
  mage_arc_burst: spec('arcBolt', 'fx-zap'),
  mage_nova: spec('teleport', 'fx-warp', 'self'),
  mage_flameburst: spec('fireball', 'fx-fire'),
  mage_entropy_mark: spec('sleepSpell', 'fx-sleep'),

  druid_thorn: spec('thornShot', 'fx-thorn'),
  // (à plusieurs, le soin va à l'allié choisi : l'animation se joue sur celui qui est soigné)
  druid_regrowth: spec('regrowth', 'fx-grow', 'ally'),
  druid_barkskin: spec('barkskin', 'fx-bark', 'self'),
  druid_rot: spec('rot', 'fx-rot'),

  assassin_shadow_stab: spec('shadowStab', 'fx-stab', 'foe', 'attack'),
  assassin_fade: spec('fade', 'fx-fade', 'self'),
  assassin_rupture: spec('rupture', 'fx-rip', 'foe', 'attack'),
  assassin_blade_fan: spec('bladeFan', 'fx-knives'),

  warrior_slash: spec('heavySlash', 'fx-slash', 'foe', 'attack'),
  warrior_bulwark: spec('bulwark', 'fx-clang', 'self'),
  warrior_charge: spec('charge', 'fx-charge', 'foe', 'attack'),
  warrior_taunt: spec('taunt', 'fx-taunt', 'self'),

  archer_precise_shot: spec('piercingShot', 'fx-arrow'),
  archer_venom_arrow: spec('venomArrow', 'fx-venom'),
  archer_rain: spec('arrowRain', 'fx-volley'),
  archer_focus: spec('focusAim', 'fx-aim', 'self'),

  necro_bone_spike: spec('boneSpikes', 'fx-bones'),
  necro_drain: spec('lifeDrain', 'fx-drain'),
  necro_skeleton_oath: spec('deadOath', 'fx-oath', 'self'),
  necro_plague: spec('plague', 'fx-plague'),

  bard_harmony: spec('harmony', 'fx-chord', 'both'),
  bard_discord: spec('discord', 'fx-discord'),
  bard_note_sharp: spec('sharpNote', 'fx-note'),
  bard_march: spec('march', 'fx-drums', 'self'),

  healer_mend: spec('mend', 'fx-mend', 'ally'),
  healer_smite: spec('smite', 'fx-smite'),
  healer_purify: spec('purify', 'fx-purify', 'allies'),
  healer_circle: spec('healCircle', 'fx-circle', 'allies'),
})

/** Les attaques d'un boss qui a ses propres animations (Cerbère). */
export const BOSS_FX = Object.freeze({
  ...cerberus,
  cerberus_bite: spec('tripleBite', 'fx-rip', 'foe', 'attack'),
  cerberus_breath: spec('hellBreath', 'fx-fire'),
  cerberus_inferno: spec('hellInferno', 'hell-furnace'),
  cerberus_howl: spec('hellHowl', 'fx-dread'),
  cerberus_chains: spec('hellChains', 'fx-clang'),
  cerberus_ashfall: spec('ashRain', 'hell-embers'),
  cerberus_maw: spec('hellMaw', 'hell-jaws', 'foe', 'attack'),
})

export const MONSTER_FX = Object.freeze({
  ...byMonster,
  golem_slam: spec('iceSlam', 'ice-slam', 'foe', 'attack'),
  golem_shell: spec('frostShell', 'ice-shell', 'self'),
  shard_barrage: spec('hailstorm', 'ice-hail'),
})

const GENERIC = Object.freeze({
  strike: spec('strike', 'fx-claw', 'foe', 'attack'),
  magic: spec('darkBolt', 'fx-dark'),
  stun: spec('stunHit', 'fx-charge', 'foe', 'attack'),
  buff: spec('roar', 'fx-roar', 'self'),
  shield: spec('shieldUp', 'fx-shield', 'self'),
  guard: spec('bulwark', 'fx-clang', 'self'),
  heal: spec('darkMend', 'fx-grow', 'self'),
  drain: spec('lifeDrain', 'fx-drain'),
  poison: spec('venomSpit', 'fx-spit'),
  bleed: spec('rupture', 'fx-rip', 'foe', 'attack'),
  burn: spec('fireball', 'fx-fire'),
  curse: spec('hex', 'fx-hex'),
  sleep: spec('sleepSpell', 'fx-sleep'),
  fear: spec('dread', 'fx-dread'),
  flee: spec('teleport', 'fx-warp', 'self'),
  both: spec('harmony', 'fx-chord', 'both'),
})

/** Les effets génériques servent de secours aux compétences non répertoriées. */
export function fxForSkill(skill) {
  if (!skill) return null
  if (SKILL_FX[skill.id]) return SKILL_FX[skill.id]
  if (MONSTER_FX[skill.id]) return MONSTER_FX[skill.id]
  if (BOSS_FX[skill.id]) return BOSS_FX[skill.id]
  const status = skill.statusEffect?.kind
  switch (skill.effect) {
    case 'heal':
      return GENERIC.heal
    case 'shield':
      return GENERIC.shield
    case 'guard':
      return GENERIC.guard
    case 'buff':
      return GENERIC.buff
    case 'lifesteal':
      return GENERIC.drain
    case 'flee':
      return GENERIC.flee
    case 'heal_and_damage':
      return GENERIC.both
    case 'sleep_cast':
      return GENERIC.sleep
    case 'dot':
      return GENERIC[skill.dotKind] ?? GENERIC.curse
    case 'debuff':
      return status === 'sleep' ? GENERIC.sleep : status === 'fear' ? GENERIC.fear : status === 'stun' ? GENERIC.stun : GENERIC.curse
    case 'control':
      return GENERIC.stun
    default:
      if (status === 'stun' || status === 'topple') return GENERIC.stun
      return skill.isMagic || (skill.manaCost ?? 0) >= 14 ? GENERIC.magic : GENERIC.strike
  }
}

/* ───────── le lecteur ───────── */
/** Complète une géométrie : sens de l'action, taille du gros pixel, longueur de référence. */
function prepare(geometry) {
  const from = geometry.from
  const to = geometry.to?.length ? geometry.to : [from]
  const tall = (from.h + to.reduce((sum, box) => sum + box.h, 0)) / (to.length + 1)
  const dx = to[0].x + to[0].w / 2 - (from.x + from.w / 2)
  return {
    from,
    to,
    dir: Math.abs(dx) > 1 ? Math.sign(dx) : (geometry.dir ?? 1),
    u: Math.max(2, Math.min(7, Math.round(tall / 32))),
    L: tall,
  }
}

export function createFxPlayer(canvas) {
  const ctx = canvas.getContext('2d')
  let active = []
  let raf = 0
  let seeds = 1
  let size = { w: 0, h: 0 }

  function fit() {
    const rect = canvas.getBoundingClientRect()
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.max(1, Math.round(rect.width * ratio))
    const h = Math.max(1, Math.round(rect.height * ratio))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.imageSmoothingEnabled = false
    size = { w: rect.width, h: rect.height }
  }

  function paint(item, k) {
    ctx.save()
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    item.fx.draw(ctx, clamp01(k), item.g, item)
    ctx.restore()
  }

  function frame(now) {
    raf = 0
    fit()
    ctx.clearRect(0, 0, size.w, size.h)
    active = active.filter((item) => now - item.start < item.fx.ms)
    for (const item of active) paint(item, (now - item.start) / item.fx.ms)
    if (active.length) raf = requestAnimationFrame(frame)
  }

  return {
    /** Lance une animation ; rend sa durée en millisecondes (0 si elle n'existe pas). */
    play(name, geometry) {
      const fx = FX[name]
      if (!fx || !geometry?.from) return 0
      active.push({ fx, g: prepare(geometry), start: performance.now(), seed: (seeds += 1) * 7.31 })
      if (!raf) raf = requestAnimationFrame(frame)
      return fx.ms
    },
    /** Dessine une image figée d'une animation (aperçus, vérifications) : `k` de 0 à 1. */
    renderAt(name, geometry, k, seed = 3.7) {
      const fx = FX[name]
      if (!fx) return false
      fit()
      paint({ fx, g: prepare(geometry), seed }, k)
      return true
    },
    get busy() {
      return active.length > 0
    },
    clear() {
      active = []
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      fit()
      ctx.clearRect(0, 0, size.w, size.h)
    },
  }
}
