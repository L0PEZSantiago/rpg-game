/**
 * Les images des épreuves de réflexes jouées dans la scène du combat (Cerbère), dessinées case par
 * case puis écrites en planches SVG pixel-art : le météore et sa traîne, les flammes d'un couloir
 * embrasé, l'éclat d'un impact, l'ombre qui grandit, la dalle et sa flèche, l'anneau qui se referme,
 * l'étincelle d'une esquive, la vague de feu, la gueule ardente, la poussière d'une ruée.
 *
 *   node scripts/gen-trial-assets.mjs      (ou : npm run gen:trials)
 *
 * Sorties : assets/sprites/trials/*.svg — une image par case de la planche, côte à côte.
 * Ne jamais retoucher ces fichiers à la main : on change le dessin ici, et on relance.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = 'assets/sprites/trials'

/** Le feu des Enfers, du plus clair au plus sombre, la roche, la fumée, l'or des repères. */
const INK = {
  w: '#fff6c8', y: '#ffd24a', o: '#ff9a2e', e: '#e0481f', d: '#8f1f12',
  k: '#1c0d0a', r: '#4a2318', s: '#6b3a26', t: '#8f5a3c',
  m: 'rgba(40,24,20,0.7)', n: 'rgba(70,52,46,0.55)',
  g: '#ffe9a8', h: '#c98a1e', i: '#7a4d12',
  c: '#fff1dc', b: '#2a1408',
  x: 'rgba(0,0,0,0.5)', z: 'rgba(0,0,0,0.3)',
  p: '#e9e4d8', q: '#b9b0a2', u: '#3a2620', v: '#5a3a2c', l: '#ff5a2a',
}

/** Une image vide de w × h cases. */
const blank = (w, h) => Array.from({ length: h }, () => new Array(w).fill('.'))
const dot = (grid, x, y, letter) => {
  x = Math.round(x)
  y = Math.round(y)
  if (grid[y] && x >= 0 && x < grid[y].length) grid[y][x] = letter
}
/** Un tirage stable : même dessin à chaque lancement. */
function dice(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function writeSheet(name, frames) {
  const width = frames[0][0].length
  const height = frames[0].length
  const rects = []
  frames.forEach((grid, index) => {
    if (grid.length !== height || grid.some((row) => row.length !== width)) throw new Error(`${name} : image ${index} de taille différente`)
    for (let y = 0; y < height; y += 1) {
      let x = 0
      while (x < width) {
        const letter = grid[y][x]
        if (letter === '.') {
          x += 1
          continue
        }
        if (!INK[letter]) throw new Error(`${name} : lettre « ${letter} » sans couleur`)
        let run = 1
        while (x + run < width && grid[y][x + run] === letter) run += 1
        rects.push(`<rect x="${index * width + x}" y="${y}" width="${run}" height="1" fill="${INK[letter]}"/>`)
        x += run
      }
    }
  })
  const total = width * frames.length
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${total * 8}" height="${height * 8}" viewBox="0 0 ${total} ${height}" shape-rendering="crispEdges">${rects.join('')}</svg>\n`
  const target = resolve(ROOT, OUT, `${name}.svg`)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, svg)
  return `${name}.svg (${frames.length} × ${width}×${height})`
}

/** Une ellipse pleine. */
function ellipse(grid, cx, cy, rx, ry, letter) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) dot(grid, x, y, letter)
    }
  }
}

/** Un anneau (ellipse creuse) d'épaisseur `thick`. */
function ring(grid, cx, cy, rx, ry, thick, letter) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
      const out = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
      const inn = ((x - cx) / Math.max(0.1, rx - thick)) ** 2 + ((y - cy) / Math.max(0.1, ry - thick)) ** 2
      if (out <= 1 && inn > 1) dot(grid, x, y, letter)
    }
  }
}

/** Le liseré sombre d'un pixel autour de ce qui est dessiné. */
function outlined(grid, letter = 'k') {
  const next = grid.map((row) => [...row])
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < grid[y].length; x += 1) {
      if (grid[y][x] !== '.') continue
      if ([grid[y]?.[x - 1], grid[y]?.[x + 1], grid[y - 1]?.[x], grid[y + 1]?.[x]].some((near) => near && near !== '.')) next[y][x] = letter
    }
  }
  return next
}

/* ── le météore : une roche chauffée à blanc par-dessous, une traîne de feu au-dessus ── */
function meteor(frame) {
  const grid = blank(18, 34)
  const roll = dice(11 + frame * 7)
  // la traîne : large près de la roche, effilée vers le haut, qui danse d'une image à l'autre
  for (let y = 2; y < 24; y += 1) {
    const depth = (y - 2) / 22
    const half = 0.6 + depth * 5.2
    const sway = Math.sin(y * 0.7 + frame * 2.1) * (1 - depth) * 1.6
    for (let x = 0; x < 18; x += 1) {
      const off = Math.abs(x - 8.5 - sway)
      if (off > half + (roll() < 0.3 ? 0.8 : 0)) continue
      const core = off / Math.max(0.6, half)
      dot(grid, x, y, core < 0.3 && depth > 0.45 ? 'w' : core < 0.55 && depth > 0.25 ? 'y' : core < 0.85 ? 'o' : 'e')
    }
  }
  // des braises qui s'en détachent
  for (let n = 0; n < 4; n += 1) dot(grid, 3 + roll() * 12, roll() * 10, roll() < 0.5 ? 'o' : 'e')
  // la roche
  ellipse(grid, 8.5, 25.5, 6.4, 6.4, 'r')
  ellipse(grid, 7.5, 24, 4, 3.6, 's')
  dot(grid, 6, 22, 't')
  dot(grid, 7, 22, 't')
  dot(grid, 5, 23, 't')
  // ses fissures de lave, puis son ventre chauffé à blanc
  for (const [x, y] of [[9, 23], [10, 24], [10, 25], [11, 26], [6, 26], [7, 27], [8, 26]]) dot(grid, x, y, frame % 2 ? 'y' : 'o')
  for (let x = 4; x <= 13; x += 1) {
    const edge = Math.sqrt(Math.max(0, 1 - ((x - 8.5) / 6.4) ** 2)) * 6.4
    dot(grid, x, 25.5 + edge, 'y')
    if (edge > 3) dot(grid, x, 24.5 + edge, 'o')
  }
  dot(grid, 8, 31, 'w')
  dot(grid, 9, 31, 'w')
  return outlined(grid)
}

/* ── les flammes d'un couloir embrasé : des langues qui dansent, sans liseré ── */
function flames(frame, { w = 24, h = 18, tall = 1, lean = 0 } = {}) {
  const grid = blank(w, h)
  const roll = dice(41 + frame * 13)
  for (let x = 0; x < w; x += 1) {
    const wave = Math.sin(x * 0.9 + frame * 1.7) * 2.4 + Math.sin(x * 0.37 + frame * 2.9) * 2.2
    const top = Math.max(1, Math.round(h - (h * 0.5 + wave * tall * 1.5 + roll() * 2.5) * Math.min(1, tall)))
    for (let y = top; y < h; y += 1) {
      const depth = (y - top) / Math.max(1, h - top)
      const shift = Math.round(lean * (1 - depth) * (h - y) * 0.18)
      dot(grid, x - shift, y, depth > 0.78 ? 'w' : depth > 0.52 ? 'y' : depth > 0.24 ? 'o' : 'e')
    }
    // des flammèches au-dessus
    if (roll() < 0.22) dot(grid, x, Math.max(0, top - 2 - Math.floor(roll() * 3)), roll() < 0.5 ? 'o' : 'y')
  }
  return grid
}

/* ── l'éclat d'un impact : un cœur blanc qui s'ouvre en couronne de feu, puis fume ── */
function burst(frame) {
  const grid = blank(32, 24)
  const roll = dice(73 + frame * 5)
  const cx = 15.5
  const cy = 15
  const radius = [4, 8, 12, 14, 15][frame]
  const flat = 0.62
  if (frame < 2) {
    ellipse(grid, cx, cy, radius, radius * flat, 'o')
    ellipse(grid, cx, cy, radius * 0.72, radius * 0.72 * flat, 'y')
    ellipse(grid, cx, cy, radius * 0.42, radius * 0.42 * flat, 'w')
  } else {
    ring(grid, cx, cy, radius, radius * flat, [4, 3, 2][frame - 2], frame === 4 ? 'm' : 'o')
    if (frame < 4) ring(grid, cx, cy, radius - 1.5, (radius - 1.5) * flat, 1.6, frame === 2 ? 'y' : 'e')
    if (frame === 2) ellipse(grid, cx, cy, 3.5, 2.2, 'w')
  }
  // les gerbes qui jaillissent vers le haut
  const jets = [[-9, 9], [-4, 13], [1, 15], [6, 12], [10, 8]]
  jets.forEach(([dx, reach], n) => {
    const grown = Math.min(1, (frame + 1) / 3)
    for (let step = 0; step < reach * grown; step += 1) {
      if (frame >= 3 && step < reach * 0.55) continue
      const letter = frame >= 4 ? 'n' : step > reach * 0.7 ? 'e' : step > reach * 0.35 ? 'o' : 'y'
      dot(grid, cx + dx + Math.sin(step * 0.6 + n) * 0.8 + dx * step * 0.03, cy - 1 - step, letter)
      if (frame < 3 && roll() < 0.6) dot(grid, cx + dx + 1 + dx * step * 0.03, cy - 1 - step, letter)
    }
  })
  // des éclats de roche
  for (let n = 0; n < 7; n += 1) {
    const angle = Math.PI * (1.05 + roll() * 0.9)
    const far = radius * (0.7 + roll() * 0.6)
    dot(grid, cx + Math.cos(angle) * far, cy + Math.sin(angle) * far * 0.9, frame >= 3 ? 'm' : 'r')
  }
  return grid
}

/* ── l'ombre d'un météore sur le sol ── */
function shadow() {
  const grid = blank(26, 10)
  ellipse(grid, 12.5, 4.5, 12.5, 4.5, 'z')
  ellipse(grid, 12.5, 4.5, 10, 3.4, 'x')
  return grid
}

/* ── la dalle d'un couloir : froide, brûlante, sûre ── */
function slab(state) {
  const grid = blank(30, 14)
  const rim = { cold: 'v', hot: 'e', safe: 'y' }[state]
  const face = { cold: 'u', hot: 'd', safe: 'h' }[state]
  ellipse(grid, 14.5, 6.5, 14.5, 6.5, 'k')
  ellipse(grid, 14.5, 6, 13.4, 5.4, rim)
  ellipse(grid, 14.5, 6.4, 11.6, 4.3, face)
  if (state === 'safe') ring(grid, 14.5, 6, 13.4, 5.4, 1.1, 'g')
  if (state === 'hot') ring(grid, 14.5, 6, 13.4, 5.4, 1.1, 'o')
  return grid
}

/* ── la flèche d'un couloir, vers le haut (l'écran la tourne) ── */
function arrow() {
  const rows = [
    '......c......',
    '.....ccc.....',
    '....ccccc....',
    '...ccccccc...',
    '..ccccccccc..',
    '.ccccccccccc.',
    '....ccccc....',
    '....ccccc....',
    '....ccccc....',
    '....ccccc....',
    '....ccccc....',
  ]
  const grid = blank(15, 13)
  rows.forEach((row, y) => [...row].forEach((letter, x) => { if (letter !== '.') grid[y + 1][x + 1] = letter }))
  return outlined(grid, 'b')
}

/* ── l'anneau qui se referme sur le bon instant ── */
function closing() {
  const grid = blank(40, 40)
  ring(grid, 19.5, 19.5, 19.5, 19.5, 2.4, 'y')
  ring(grid, 19.5, 19.5, 19.5, 19.5, 0.9, 'g')
  // quatre crans, pour que sa rotation se voie
  for (const [x, y] of [[19, 0], [20, 0], [19, 39], [20, 39], [0, 19], [0, 20], [39, 19], [39, 20]]) dot(grid, x, y, 'w')
  return grid
}

/* ── le repère fixe que l'anneau vient toucher ── */
function target() {
  const grid = blank(40, 40)
  ring(grid, 19.5, 19.5, 12.4, 12.4, 1.5, 'c')
  for (let n = 0; n < 4; n += 1) {
    const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][n]
    for (let step = 14; step < 18; step += 1) {
      dot(grid, 19 + dx * step + (dx ? 0 : 0), 19 + dy * step, 'c')
      dot(grid, 20 + dx * step - (dx ? 0 : 0), 20 + dy * step, 'c')
    }
  }
  return grid
}

/* ── l'étincelle d'une esquive réussie ── */
function spark(frame) {
  const grid = blank(20, 20)
  const reach = [3, 6, 9, 9][frame]
  const from = [0, 1, 4, 7][frame]
  for (let n = 0; n < 8; n += 1) {
    const angle = (Math.PI / 4) * n
    const long = n % 2 ? reach * 0.7 : reach
    for (let step = from; step <= long; step += 1) {
      dot(grid, 9.5 + Math.cos(angle) * step, 9.5 + Math.sin(angle) * step, step > long * 0.6 ? 'y' : 'w')
    }
  }
  if (frame < 2) ellipse(grid, 9.5, 9.5, 2 - frame, 2 - frame, 'w')
  return grid
}

/* ── la vague de feu du Brasier : un mur de flammes couché vers l'avant ── */
const firewave = (frame) => flames(frame + 5, { w: 28, h: 44, tall: 1, lean: 1.6 })

/* ── la gueule ardente (Trois gueules, une proie) : tournée vers la gauche, mâchoires ouvertes puis closes ── */
function jaw(frame) {
  const open = [
    '.........kkkkkkk......',
    '.......kkrrrrrrrkk....',
    '.....kkrrsssrrrrrrk...',
    '...kkrrrsyysrrrrrrrk..',
    '..krrrrrsyosrrrrrrrrk.',
    '.krrrrrrrssrrrrrrrrrk.',
    'krpkpkprrrrrrrrrrrrrrk',
    'kpkpkpkrrrrrrrrrrrrrrk',
    '.k.k.k.kkkrrrrrrrrrrrk',
    '..........kkrrrrrrrrrk',
    '.eo.......kkrrrrrrrrk.',
    'eyoe.....kkrrrrrrrrrk.',
    '.eo...k.k.krrrrrrrrk..',
    '.....kpkpkprrrrrrrk...',
    '....krpkpkprrrrrkk....',
    '.....kkrrrrrrkkk......',
    '.......kkkkkk.........',
  ]
  const shut = [
    '......................',
    '.........kkkkkkk......',
    '.......kkrrrrrrrkk....',
    '.....kkrrsssrrrrrrk...',
    '...kkrrrsyysrrrrrrrk..',
    '..krrrrrsyosrrrrrrrrk.',
    '.krrrrrrrssrrrrrrrrrk.',
    'krrrrrrrrrrrrrrrrrrrrk',
    'kpkpkpkprrrrrrrrrrrrrk',
    'kkpkpkpkrrrrrrrrrrrrrk',
    '.krrrrrrrrrrrrrrrrrrk.',
    '..kkrrrrrrrrrrrrrrrk..',
    '....kkkrrrrrrrrrkkk...',
    '.......kkkkkkkkk......',
    '......................',
    '......................',
    '......................',
  ]
  const grid = (frame ? shut : open).map((row) => [...row])
  // sa crinière de flammes, derrière
  const roll = dice(5 + frame)
  const out = blank(30, 19)
  grid.forEach((row, y) => row.forEach((letter, x) => { if (letter !== '.') out[y + 1][x] = letter }))
  for (let y = 2; y < 16; y += 1) {
    const long = 3 + Math.round(Math.abs(Math.sin(y * 1.3 + frame)) * 5 + roll() * 2)
    for (let step = 0; step < long; step += 1) dot(out, 21 + step, y, step > long * 0.6 ? 'e' : step > long * 0.3 ? 'o' : 'y')
  }
  return out
}

/* ── la poussière d'une course ── */
function dust(frame) {
  const grid = blank(18, 10)
  const puffs = [[[4, 7, 3], [9, 6, 2.5]], [[4, 6, 3.6], [10, 5, 3.2], [14, 7, 2]], [[3, 4, 2.6], [10, 3, 2.8], [15, 5, 2.2]]][frame]
  for (const [x, y, r] of puffs) ellipse(grid, x, y, r, r * 0.8, frame === 2 ? 'n' : 'q')
  if (frame < 2) for (const [x, y, r] of puffs) ellipse(grid, x - 0.6, y - 0.6, r * 0.5, r * 0.4, 'p')
  return grid
}

const written = [
  writeSheet('meteor', [0, 1, 2].map(meteor)),
  writeSheet('flames', [0, 1, 2, 3].map((frame) => flames(frame))),
  writeSheet('burst', [0, 1, 2, 3, 4].map(burst)),
  writeSheet('shadow', [shadow()]),
  writeSheet('slab', ['cold', 'hot', 'safe'].map(slab)),
  writeSheet('arrow', [arrow()]),
  writeSheet('closing', [closing()]),
  writeSheet('target', [target()]),
  writeSheet('spark', [0, 1, 2, 3].map(spark)),
  writeSheet('firewave', [0, 1, 2].map(firewave)),
  writeSheet('jaw', [0, 1].map(jaw)),
  writeSheet('dust', [0, 1, 2].map(dust)),
]
console.log(`${written.length} planches dans ${OUT} :\n  ${written.join('\n  ')}`)
