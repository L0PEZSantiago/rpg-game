// Motifs principaux des icônes de talent : chacun se dessine sur une toile de 18 × 18
// (pixels 1 à 16, le bord est réservé au contour). `m` remplace la matière principale.
//
// Repères : le centre de la zone utile est (9, 9) ; un disque de rayon 7,5 la remplit.

/* ───────────── Pièces communes ───────────── */

/** Lame en diagonale, pointe en haut à droite, garde et poignée en bas à gauche. */
function diagBlade(s, { blade = 'steel', guard = 'gold', grip = 'leather', tip = [15, 2], base = [5, 12], width = 2.4, guardSpan = 3 } = {}) {
  const [tx, ty] = tip
  const [bx, by] = base
  const dx = tx - bx
  const dy = ty - by
  const len = Math.hypot(dx, dy)
  const ux = dx / len
  const uy = dy / len
  const nx = -uy
  const ny = ux
  const h = width / 2
  s.poly(blade, [
    [bx + nx * h, by + ny * h],
    [tx - ux * 1.5 + nx * h, ty - uy * 1.5 + ny * h],
    [tx + ux * 0.6, ty + uy * 0.6],
    [tx - ux * 1.5 - nx * h, ty - uy * 1.5 - ny * h],
    [bx - nx * h, by - ny * h],
  ])
  s.line(guard, bx - nx * guardSpan, by - ny * guardSpan, bx + nx * guardSpan, by + ny * guardSpan, 1.6)
  s.line(grip, bx - ux * 1, by - uy * 1, bx - ux * 3.2, by - uy * 3.2, 1.6)
  s.disc(guard, bx - ux * 4.2, by - uy * 4.2, 1.1)
}

function heartShape(s, mat, cx = 9, cy = 9, k = 1) {
  s.disc(mat, cx - 3.3 * k, cy - 2.6 * k, 3.6 * k)
  s.disc(mat, cx + 3.3 * k, cy - 2.6 * k, 3.6 * k)
  s.poly(mat, [[cx - 6.9 * k, cy - 1.8 * k], [cx + 6.9 * k, cy - 1.8 * k], [cx, cy + 6.8 * k]])
}

function shieldShape(s, mat, x0 = 2, y0 = 2, w = 14, h = 15) {
  const mid = x0 + w / 2
  s.poly(mat, [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h * 0.5], [mid, y0 + h], [x0, y0 + h * 0.5]])
}

function dropShape(s, mat, cx = 9, cy = 10.5, r = 5) {
  s.disc(mat, cx, cy, r)
  s.poly(mat, [[cx - r * 0.8, cy - r * 0.55], [cx, cy - r * 2.1], [cx + r * 0.8, cy - r * 0.55]])
}

function starShape(s, mat, cx, cy, ro, ri, points = 5, rot = -Math.PI / 2) {
  const pts = []
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 ? ri : ro
    const a = rot + (i * Math.PI) / points
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  s.poly(mat, pts)
}

function arrowShape(s, { from, to, shaft = 'wood', head = 'steel', fletch = 'red', width = 1.3 }) {
  const [x0, y0] = from
  const [x1, y1] = to
  const len = Math.hypot(x1 - x0, y1 - y0)
  const ux = (x1 - x0) / len
  const uy = (y1 - y0) / len
  const nx = -uy
  const ny = ux
  s.line(shaft, x0, y0, x1 - ux * 2, y1 - uy * 2, width)
  s.poly(head, [[x1 + ux * 0.8, y1 + uy * 0.8], [x1 - ux * 3 + nx * 2.2, y1 - uy * 3 + ny * 2.2], [x1 - ux * 2.2, y1 - uy * 2.2], [x1 - ux * 3 - nx * 2.2, y1 - uy * 3 - ny * 2.2]])
  s.poly(fletch, [[x0 + ux * 3.4, y0 + uy * 3.4], [x0 + nx * 2.2 + ux * 0.6, y0 + ny * 2.2 + uy * 0.6], [x0 - ux * 0.6, y0 - uy * 0.6], [x0 - nx * 2.2 + ux * 0.6, y0 - ny * 2.2 + uy * 0.6]])
}

function skullShape(s, mat = 'bone', cx = 9, cy = 8) {
  s.disc(mat, cx, cy, 6)
  s.rect(mat, cx - 3.5, cy + 3, 7, 4)
  s.disc('hole', cx - 2.4, cy + 0.6, 1.6)
  s.disc('hole', cx + 2.4, cy + 0.6, 1.6)
  s.rect('hole', cx - 0.5, cy + 3, 1, 1)
  s.rect('hole', cx - 2, cy + 6, 1, 1)
  s.rect('hole', cx, cy + 6, 1, 1)
  s.rect('hole', cx + 2, cy + 6, 1, 1)
}

function bookShape(s, cover = 'crimson', page = 'paper', x0 = 3, y0 = 2, w = 12, h = 14) {
  s.rect(page, x0 + 1, y0 + 1, w, h)
  s.rect(cover, x0, y0, w, h)
  s.rect(cover, x0 - 1, y0 + 1, 2, h - 2)
  s.rect(page, x0 + 1, y0 + h, w - 1, 1)
}

/* ───────────── Motifs ───────────── */
export const MAIN = {
  /* armes */
  sword: (s, m = 'steel') => diagBlade(s, { blade: m, tip: [15, 2], base: [5.5, 11.5] }),
  dagger: (s, m = 'steel') => {
    diagBlade(s, { blade: m, tip: [14, 3], base: [7, 10], width: 2.8, guardSpan: 2.6, grip: 'dark' })
  },
  twin_daggers: (s, m = 'violet') => {
    diagBlade(s, { blade: m, tip: [14.5, 2.5], base: [7.5, 9.5], width: 2.2, guardSpan: 2.2, grip: 'dark' })
    const t = new Map()
    // seconde lame, en miroir
    const tmp = s.constructor ? new s.constructor(s.w, s.h) : null
    diagBlade(tmp, { blade: m, tip: [14.5, 2.5], base: [7.5, 9.5], width: 2.2, guardSpan: 2.2, grip: 'dark' })
    for (let y = 0; y < s.h; y += 1) for (let x = 0; x < s.w; x += 1) { const c = tmp.get(x, y); if (c && !s.get(s.w - 1 - x, y)) t.set(`${s.w - 1 - x},${y}`, c) }
    for (const [key, c] of t) { const [x, y] = key.split(',').map(Number); s.set(x, y, c) }
  },
  crossed_swords: (s, m = 'steel') => {
    const tmp = new s.constructor(s.w, s.h)
    diagBlade(tmp, { blade: m, tip: [15, 2], base: [5.5, 11.5], width: 2.2 })
    for (let y = 0; y < s.h; y += 1) for (let x = 0; x < s.w; x += 1) { const c = tmp.get(x, y); if (c) s.set(s.w - 1 - x, y, c) }
    diagBlade(s, { blade: m, tip: [15, 2], base: [5.5, 11.5], width: 2.2 })
  },
  axe: (s, m = 'steel') => {
    s.line('wood', 3, 16, 12, 3, 1.8)
    s.poly(m, [[9, 2], [13, 1], [16, 4], [16.5, 9], [13, 8], [11, 6]])
    s.thin('white', 15, 3, 16, 7)
    s.rect('iron', 10, 3, 3, 3)
  },
  hammer: (s, m = 'iron') => {
    s.line('wood', 3, 15.5, 10, 6.5, 2)
    s.poly(m, [[6, 4], [11, 0.8], [16.5, 7], [12, 10.5]])
    s.line('steel', 7.5, 3.8, 11, 1.5, 1)
  },
  mace: (s, m = 'gold') => {
    s.line('wood', 3, 16, 10, 7, 2)
    s.disc(m, 11.5, 5.5, 4.4)
    for (const [x, y] of [[11.5, 0.6], [16.4, 5.5], [11.5, 10.4], [6.6, 5.5], [15, 2], [15, 9], [8, 2]]) s.disc(m, x, y, 1)
    s.rect('glint', 10, 4, 1, 1)
  },
  bow: (s, m = 'wood') => {
    s.ring(m, 3, 9, 10.5, 12.6)
    s.cut((c) => c.rect('#', 0, 0, 3, 18))
    s.thin('white', 3, 1, 3, 16)
    arrowShape(s, { from: [1.5, 9], to: [15.5, 9], width: 1.2 })
  },
  arrow: (s) => {
    s.line('wood', 3, 15, 12, 6, 1.8)
    s.poly('steel', [[16.5, 1.5], [9.5, 4], [12, 6], [14, 8.5]])
    s.poly('red', [[1, 12], [4, 11], [5, 14], [6, 17], [3, 15], [1, 17]])
    s.thin('white', 13, 4, 15, 3)
  },
  volley: (s) => {
    for (const [x, y] of [[0, 0], [5, -2], [10, 1]]) {
      s.line('wood', 1 + x, 2 + y, 5 + x, 12 + y, 1.2)
      s.poly('steel', [[6 + x, 15.5 + y], [3 + x, 11 + y], [5 + x, 11.5 + y], [7 + x, 10.2 + y]])
      s.poly('red', [[0.5 + x, 0.5 + y], [2.6 + x, 1 + y], [2 + x, 4 + y], [0.4 + x, 3.2 + y]])
    }
    s.cut((c) => c.rect('#', 0, 17, 18, 1))
  },
  scythe: (s, m = 'steel') => {
    s.line('wood', 5, 16.5, 11, 1.5, 1.6)
    s.poly(m, [[10.5, 1.5], [16.5, 4], [16, 9], [14, 5.5], [10, 4]])
    s.thin('white', 12, 2, 16, 4)
  },
  staff: (s, m = 'purple') => {
    s.line('wood', 4, 16.5, 11, 6.5, 1.8)
    s.ring('gold', 12, 5.5, 2.8, 4.2)
    s.disc(m, 12, 5.5, 2.8)
    s.rect('glint', 11, 4, 1, 1)
  },
  wand: (s, m = 'cyan') => {
    s.line('dark', 3, 16, 11, 8, 1.6)
    starShape(s, m, 12, 6, 5, 2.2, 4, 0)
    s.rect('glint', 12, 5, 1, 1)
  },
  whetstone: (s, m = 'steel') => {
    s.rect('stone', 1, 12, 16, 5)
    diagBlade(s, { blade: m, tip: [15, 3], base: [7.5, 10], width: 2.4, guardSpan: 2.4, grip: 'dark' })
    for (const [x, y] of [[3, 9], [5, 7], [2, 6], [13, 9]]) s.set(x, y, 'spark')
  },
  slash: (s, m = 'blood') => {
    for (const k of [-4, 0, 4]) s.poly(m, [[3 + k, 15], [14 + k, 2], [15 + k, 2.8], [5 + k, 15.6]])
  },
  fist: (s, m = 'flesh') => {
    s.rect(m, 3, 5, 11, 8)
    s.rect('leather', 4, 13, 9, 4)
    for (const x of [3, 6, 9, 12]) s.rect(m, x, 3, 3, 3)
    s.rect(m, 1, 8, 3, 4)
    for (const x of [5, 8, 11]) s.thin(`${m === 'flesh' ? 'bronze' : 'iron'}`, x, 3, x, 6)
  },
  claw: (s, m = 'bone') => {
    s.ellipse('leather', 9, 12, 6, 4.5)
    for (const x of [4.5, 9, 13.5]) s.poly(m, [[x - 1.6, 9], [x + 1.6, 9], [x + 0.5, 2], [x - 0.6, 3.5]])
  },
  /* défense */
  shield: (s, m = 'blue') => {
    shieldShape(s, 'steel', 2, 1, 14, 16)
    shieldShape(s, m, 4, 3, 10, 12)
    s.rect('gold', 8, 3, 2, 11)
    s.rect('gold', 4, 7, 10, 2)
  },
  shield_round: (s, m = 'wood') => {
    s.disc('iron', 9, 9, 7.6)
    s.disc(m, 9, 9, 6.2)
    s.disc('iron', 9, 9, 2.2)
    s.rect('glint', 8, 8, 1, 1)
    for (const [x, y] of [[9, 3], [9, 15], [3, 9], [15, 9]]) s.set(x, y, 'steel')
  },
  tower_shield: (s, m = 'red') => {
    s.rect('iron', 3, 1, 12, 16)
    s.rect(m, 5, 3, 8, 12)
    s.rect('gold', 8, 4, 2, 10)
    s.rect('gold', 6, 7, 6, 2)
  },
  shield_rune: (s, m = 'purple') => {
    shieldShape(s, 'dark', 2, 1, 14, 16)
    shieldShape(s, m, 4, 3, 10, 12)
    s.thin('azure', 9, 5, 9, 12)
    s.thin('azure', 7, 7, 9, 5)
    s.thin('azure', 9, 9, 11, 11)
  },
  shield_pierced: (s, m = 'iron') => {
    shieldShape(s, m, 2, 2, 12, 14)
    s.thin('hole', 8, 4, 6, 8)
    s.thin('hole', 6, 8, 8, 11)
    s.thin('hole', 8, 11, 7, 14)
    diagBlade(s, { blade: 'steel', tip: [16, 1.5], base: [11, 7], width: 2, guardSpan: 2, grip: 'dark' })
  },
  shield_broken: (s, m = 'steel') => {
    shieldShape(s, m, 2, 1, 14, 16)
    s.cut((c) => c.poly('#', [[8, 0], [11, 0], [9, 6], [11, 10], [8, 18], [7, 18], [9, 10], [7, 6]]))
  },
  helmet: (s, m = 'steel') => {
    s.ellipse(m, 9, 8, 7, 6.5)
    s.rect(m, 2, 8, 14, 7)
    s.rect('hole', 4, 8, 10, 2)
    s.rect('hole', 8, 10, 2, 4)
    s.rect('red', 8, 0.5, 2, 3)
  },
  horned_helm: (s, m = 'iron') => {
    s.poly('bone', [[1, 1], [4, 7], [6, 6]])
    s.poly('bone', [[17, 1], [14, 7], [12, 6]])
    s.ellipse(m, 9, 9, 6, 6)
    s.rect(m, 3, 9, 12, 7)
    s.rect('hole', 5, 9, 8, 2)
    s.rect('hole', 8, 11, 2, 4)
  },
  chestplate: (s, m = 'steel') => {
    s.poly(m, [[2, 3], [6, 1], [9, 3], [12, 1], [16, 3], [15, 9], [13, 16], [5, 16], [3, 9]])
    s.thin('white', 9, 4, 9, 14)
    s.rect('gold', 4, 12, 10, 1)
  },
  cloak: (s, m = 'shadow') => {
    s.disc(m, 9, 5, 4.4)
    s.poly(m, [[5, 5], [13, 5], [16.5, 16.5], [1.5, 16.5]])
    s.ellipse('hole', 9, 6, 2.4, 2.8)
    s.thin('gold', 9, 9, 9, 15)
  },
  hood: (s, m = 'shadow') => {
    s.disc(m, 9, 8, 7)
    s.poly(m, [[2, 9], [16, 9], [16.5, 16.5], [1.5, 16.5]])
    s.ellipse('void', 9, 10, 4, 4.6)
    s.rect('ruby', 6, 9, 2, 1)
    s.rect('ruby', 10, 9, 2, 1)
  },
  mask: (s, m = 'shadow') => {
    // visage encapuchonné, le bas caché par un foulard, deux yeux qui guettent
    s.disc(m, 9, 8, 7.4)
    s.rect('flesh', 4, 6, 10, 4)
    s.rect('pupil', 5, 7, 3, 2)
    s.rect('pupil', 10, 7, 3, 2)
    s.rect('eye', 6, 7, 1, 1)
    s.rect('eye', 11, 7, 1, 1)
    s.poly('crimson', [[2, 10], [16, 10], [15, 16.5], [3, 16.5]])
    s.thin('blood', 4, 12, 14, 12)
  },
  bubble: (s, m = 'cyan') => {
    // dôme protecteur posé sur le sol, avec ses reflets
    s.rect('stone', 1, 14, 16, 3)
    s.ring(m, 9, 14, 6.2, 8)
    s.cut((c) => c.rect('#', 0, 14, 18, 4))
    s.rect('stone', 1, 14, 16, 3)
    s.thin('white', 4, 9, 6, 6)
    s.thin('white', 7, 5, 8, 5)
    starShape(s, m, 9, 10.5, 2.6, 1, 4, 0)
  },
  bubble_cracked: (s, m = 'purple') => {
    s.ring(m, 9, 9, 5.8, 7.6)
    s.cut((c) => c.poly('#', [[12, 0], [15, 2], [11, 8], [17, 9], [17, 12], [10, 9]]))
    s.poly('fire', [[16, 1], [10, 9], [12, 10], [6, 17], [10.5, 9.5], [8.5, 8.5]])
  },
  wall: (s, m = 'stone') => {
    s.rect(m, 1, 5, 16, 12)
    for (const x of [1, 5, 9, 13]) s.rect(m, x, 2, 3, 3)
    for (let y = 8; y < 17; y += 3) s.thin('dark', 1, y, 16, y)
    for (const [x, y] of [[4, 6], [10, 6], [7, 9], [13, 9], [4, 12], [10, 12], [7, 15], [13, 15]]) s.thin('dark', x, y, x, y + 1)
  },
  anvil: (s, m = 'iron') => {
    s.poly(m, [[1, 4], [16, 4], [16, 7], [12, 8], [11, 11], [6, 11], [5, 8], [1, 6]])
    s.rect(m, 4, 13, 10, 3)
    s.rect(m, 6, 11, 6, 2)
    s.thin('steel', 2, 4, 15, 4)
    s.set(8, 2, 'spark')
    s.set(11, 1, 'spark')
    s.set(13, 2, 'spark')
  },
  chain_broken: (s, m = 'iron') => {
    s.ring(m, 5, 6, 2.2, 3.8)
    s.ring(m, 13, 12, 2.2, 3.8)
    s.cut((c) => c.rect('#', 7, 7, 4, 4))
    s.line(m, 3, 14, 6, 11, 1.4)
    s.line(m, 15, 4, 12, 7, 1.4)
    for (const [x, y] of [[9, 8], [10, 10], [8, 10]]) s.set(x, y, 'spark')
  },
  chain: (s, m = 'bone') => {
    s.ring(m, 5, 5, 1.8, 3.6)
    s.ring(m, 9, 9, 1.8, 3.6)
    s.ring(m, 13, 13, 1.8, 3.6)
  },
  /* corps et vie */
  heart: (s, m = 'red') => {
    heartShape(s, m)
    s.rect('glint', 4, 5, 2, 1)
  },
  heart_beat: (s, m = 'red') => {
    heartShape(s, m)
    s.thin('white', 1, 9, 5, 9)
    s.thin('white', 5, 9, 7, 5)
    s.thin('white', 7, 5, 9, 12)
    s.thin('white', 9, 12, 11, 8)
    s.thin('white', 11, 8, 16, 8)
  },
  heart_plus: (s, m = 'red') => {
    heartShape(s, m)
    s.rect('white', 8, 3, 2, 8)
    s.rect('white', 5, 6, 8, 2)
  },
  heart_pierced: (s, m = 'red') => {
    heartShape(s, m, 9, 10, 0.9)
    diagBlade(s, { blade: 'steel', tip: [16, 1.5], base: [7, 10], width: 1.8, guardSpan: 2, grip: 'dark' })
  },
  heart_arrow: (s, m = 'red') => {
    heartShape(s, m, 9, 10, 0.9)
    arrowShape(s, { from: [1.5, 16], to: [16, 1.5], width: 1 })
  },
  heart_broken: (s, m = 'red') => {
    heartShape(s, m)
    s.cut((c) => {
      c.thin('#', 9, 3, 7, 7)
      c.thin('#', 7, 7, 10, 10)
      c.thin('#', 10, 10, 8, 16)
    })
  },
  blood_drop: (s, m = 'blood') => {
    dropShape(s, m, 9, 11, 5.6)
    s.rect('glint', 6, 9, 1, 2)
  },
  skull: (s, m = 'bone') => skullShape(s, m, 9, 7.5),
  skull_flame: (s, m = 'emerald') => {
    starShape(s, m, 9, 6, 7, 4, 6, -Math.PI / 2)
    s.disc(m, 9, 7, 5)
    skullShape(s, 'bone', 9, 9)
  },
  fang: (s, m = 'bone') => {
    // deux crocs qui perlent de sang
    s.poly(m, [[1.5, 1.5], [7.5, 1.5], [6, 8], [4, 14], [2.5, 8]])
    s.poly(m, [[10.5, 1.5], [16.5, 1.5], [15.5, 8], [14, 14], [12, 8]])
    s.rect('crimson', 1, 1, 16, 2)
    dropShape(s, 'blood', 4.2, 15.4, 1.3)
    dropShape(s, 'blood', 14, 15.4, 1.3)
  },
  bone: (s, m = 'bone') => {
    s.line(m, 4, 14, 14, 4, 2.6)
    for (const [x, y] of [[2.6, 13.6], [4.4, 15.4], [13.6, 2.6], [15.4, 4.4]]) s.disc(m, x, y, 2)
  },
  tombstone: (s, m = 'stone') => {
    s.disc(m, 9, 7, 6)
    s.rect(m, 3, 7, 12, 8)
    s.rect('moss', 1, 15, 16, 2)
    s.rect('dark', 8, 5, 2, 6)
    s.rect('dark', 6, 7, 6, 2)
  },
  eye: (s, m = 'emerald') => {
    s.ellipse('white', 9, 9, 7.8, 4.8)
    s.disc(m, 9, 9, 3.4)
    s.disc('pupil', 9, 9, 1.6)
    s.rect('glint', 7, 7, 1, 1)
  },
  evil_eye: (s, m = 'purple') => {
    s.ellipse(m, 9, 9, 8, 5.6)
    s.ellipse('lime', 9, 9, 5, 3.6)
    s.ellipse('void', 9, 9, 1, 3.4)
    for (const x of [3, 7, 11, 15]) s.thin(m, x, 2, x - 1, 0)
  },
  beast_eye: (s, m = 'amber') => {
    s.poly('dark', [[0.5, 9], [5, 4], [13, 4], [17.5, 9], [13, 14], [5, 14]])
    s.ellipse(m, 9, 9, 5.8, 4.4)
    s.ellipse('pupil', 9, 9, 1.1, 3.8)
    s.rect('glint', 6, 7, 1, 1)
  },
  hand_glow: (s, m = 'leaf') => {
    // paume ouverte d'où monte une lueur
    starShape(s, m, 9, 4.5, 4.4, 1.8, 4, 0)
    s.rect('flesh', 4, 10, 9, 5)
    for (const x of [4, 6, 8, 10]) s.rect('flesh', x, 8, 2, 2)
    s.rect('flesh', 13, 9, 2, 3)
    s.rect('cloth', 5, 15, 7, 2)
    s.rect('glint', 9, 4, 1, 1)
  },
  /* magie */
  flask: (s, m = 'mana') => {
    s.rect('wood', 7, 1, 4, 2)
    s.rect('white', 6, 3, 6, 1)
    s.rect('white', 7, 4, 4, 3)
    s.disc('white', 9, 11, 6)
    s.disc(m, 9, 11.4, 4.8)
    s.rect('glint', 6, 9, 1, 2)
  },
  potion: (s, m = 'red') => {
    s.rect('cloth', 7, 1, 4, 2)
    s.rect('paper', 6, 3, 6, 1)
    s.poly('white', [[7, 4], [11, 4], [15, 15], [3, 15]])
    s.poly(m, [[5.5, 9], [12.5, 9], [14.4, 14.6], [3.6, 14.6]])
    s.rect('white', 3, 15, 12, 1)
    s.rect('glint', 7, 6, 1, 2)
  },
  drop: (s, m = 'mana') => {
    dropShape(s, m, 9, 11, 5.6)
    s.rect('glint', 6, 9, 1, 2)
    s.rect('glint', 7, 8, 1, 1)
  },
  orb: (s, m = 'blue') => {
    s.rect('gold', 4, 14, 10, 3)
    s.disc(m, 9, 8, 6.6)
    s.disc('white', 9, 8, 2.2)
    s.disc(m, 9.8, 8.8, 2.4)
    s.rect('glint', 6, 4, 2, 2)
  },
  crystal: (s, m = 'cyan') => {
    s.poly(m, [[9, 0.5], [14, 6], [12, 16.5], [6, 16.5], [4, 6]])
    s.thin('white', 9, 2, 7, 15)
    s.poly(m, [[2, 9], [4.5, 12], [3.5, 16.5], [1, 16.5]])
    s.poly(m, [[16, 10], [17, 16.5], [14, 16.5]])
  },
  rune: (s, m = 'stone') => {
    s.poly(m, [[5, 1], [13, 1], [16, 6], [14, 16], [4, 16], [2, 6]])
    s.thin('azure', 9, 3, 9, 14)
    s.thin('azure', 9, 6, 12, 4)
    s.thin('azure', 9, 9, 6, 7)
    s.thin('azure', 9, 11, 12, 13)
  },
  book: (s, m = 'crimson') => {
    bookShape(s, m, 'paper', 3, 1, 12, 15)
    s.ring('gold', 9, 8.5, 2, 3.4)
    s.rect('gold', 8, 8, 2, 2)
  },
  book_open: (s, m = 'blue') => {
    s.poly(m, [[0.5, 7], [9, 9], [17.5, 7], [17.5, 16], [9, 17], [0.5, 16]])
    s.poly('paper', [[1.5, 5], [8.5, 7], [8.5, 15], [1.5, 13.5]])
    s.poly('paper', [[16.5, 5], [9.5, 7], [9.5, 15], [16.5, 13.5]])
    for (const y of [8, 10, 12]) { s.thin('dark', 3, y - 1, 7, y); s.thin('dark', 11, y, 15, y - 1) }
    starShape(s, 'azure', 9, 3, 3, 1.2, 4, 0)
  },
  scroll: (s, m = 'paper') => {
    s.rect(m, 4, 3, 11, 12)
    s.ellipse('wood', 4, 9, 2, 7)
    s.ellipse('wood', 15, 9, 2, 7)
    s.rect(m, 5, 2, 9, 1)
    for (const y of [5, 8, 11]) s.thin('dark', 7, y, 12, y)
    s.disc('red', 12, 13, 1.8)
  },
  quill: (s, m = 'white') => {
    s.rect('ink', 1, 12, 6, 5)
    s.rect('dark', 1, 11, 6, 1)
    s.poly(m, [[17, 0.5], [12, 1.5], [7, 6], [5, 11], [9, 9], [15, 5]])
    s.thin('slate', 8, 7, 11, 7)
    s.thin('slate', 11, 4, 14, 4)
    s.thin('bone', 16, 1, 4, 12)
  },
  wizard_hat: (s, m = 'blue') => {
    s.poly(m, [[10, 0.5], [14, 11], [4, 11], [7, 4]])
    s.ellipse(m, 9, 13, 8, 2.8)
    s.rect('gold', 5, 10, 9, 1)
    starShape(s, 'sun', 9, 6.5, 2.2, 1, 5)
  },
  candle: (s, m = 'bone') => {
    s.rect(m, 3, 8, 4, 8)
    s.rect(m, 11, 6, 4, 10)
    s.rect('iron', 1, 15, 16, 2)
    s.poly('fire', [[5, 3], [6.5, 7], [3.5, 7]])
    s.poly('fire', [[13, 1], [14.5, 5], [11.5, 5]])
    s.set(5, 6, 'spark')
    s.set(13, 4, 'spark')
  },
  cauldron: (s, m = 'iron') => {
    s.ellipse(m, 9, 11, 8, 5.5)
    s.ellipse('lime', 9, 7, 6.5, 1.6)
    s.rect(m, 1, 6, 16, 1)
    s.disc('lime', 6, 3, 1.4)
    s.disc('lime', 11, 2, 1)
    s.rect(m, 3, 15, 2, 2)
    s.rect(m, 13, 15, 2, 2)
  },
  sparkle: (s, m = 'sun') => {
    starShape(s, m, 7, 8, 7, 2, 4, 0)
    starShape(s, m, 14, 3, 3.2, 1, 4, 0)
    starShape(s, m, 14, 14, 2.6, 1, 4, 0)
    s.rect('glint', 7, 8, 1, 1)
  },
  fountain: (s, m = 'mana') => {
    s.ellipse('stone', 9, 14, 8, 3)
    s.rect('stone', 7, 8, 4, 6)
    s.ellipse('stone', 9, 8, 5, 1.6)
    s.line(m, 9, 7, 9, 1.5, 2)
    s.thin(m, 8, 2, 4, 6)
    s.thin(m, 10, 2, 14, 6)
    s.ellipse(m, 9, 13.5, 5.6, 1.4)
  },
  wave: (s, m = 'teal') => {
    s.poly(m, [[0.5, 16.5], [0.5, 10], [4, 5], [9, 2.5], [14, 4], [16, 8], [12, 6.5], [10, 9], [12.5, 11], [17.5, 10], [17.5, 16.5]])
    s.thin('white', 5, 5, 9, 3)
    s.thin('white', 1, 13, 5, 12)
  },
  swirl: (s, m = 'cyan') => {
    s.ring(m, 9, 9, 5, 7.2)
    s.cut((c) => c.poly('#', [[9, 9], [18, 4], [18, 0], [12, 0]]))
    s.ring(m, 9, 9, 1, 3)
    s.poly(m, [[11, 0.5], [16.5, 1.5], [13, 6]])
  },
  /* éléments */
  flame: (s, m = 'fire') => {
    s.poly(m, [[9, 0.5], [13, 5], [15, 10], [13.5, 15], [9, 16.8], [4.5, 15], [3, 10], [5.5, 6], [7, 8.5]])
    s.poly('sun', [[9, 7], [11.5, 11], [10.5, 15], [7.5, 15], [6.5, 12]])
  },
  bolt: (s, m = 'sun') => {
    s.poly(m, [[11, 0.5], [3.5, 10], [8.5, 10], [6, 17], [14.5, 7], [9.5, 7], [13, 0.5]])
  },
  sun: (s, m = 'sun') => {
    starShape(s, 'orange', 9, 9, 8.4, 5, 8, 0)
    s.disc(m, 9, 9, 4.8)
    s.rect('glint', 7, 7, 1, 1)
  },
  sunrise: (s, m = 'sun') => {
    s.rect('dark', 1, 12, 16, 5)
    s.thin('moss', 1, 12, 16, 12)
    for (let i = 0; i < 7; i += 1) {
      const a = Math.PI + (i * Math.PI) / 6
      s.line('orange', 9 + Math.cos(a) * 6, 12 + Math.sin(a) * 6, 9 + Math.cos(a) * 8.4, 12 + Math.sin(a) * 8.4, 1.4)
    }
    s.disc(m, 9, 12, 4.8)
    s.cut((c) => c.rect('#', 0, 12, 18, 6))
    s.rect('dark', 1, 12, 16, 5)
  },
  moon: (s, m = 'bone') => {
    s.disc(m, 9, 9, 7.4)
    s.cut((c) => c.disc('#', 12.5, 6.5, 6))
    s.set(13, 13, 'spark')
    s.set(15, 9, 'spark')
  },
  star: (s, m = 'gold') => {
    starShape(s, m, 9, 9.6, 8.4, 3.6, 5)
    s.rect('glint', 8, 6, 1, 2)
  },
  burst: (s, m = 'fire') => {
    starShape(s, m, 9, 9, 8.4, 3.6, 8, Math.PI / 8)
    starShape(s, 'sun', 9, 9, 4.6, 2.2, 8, 0)
  },
  wind: (s, m = 'cyan') => {
    s.line(m, 1, 5, 11, 5, 1.6)
    s.ring(m, 11.5, 3.5, 1, 2.4)
    s.cut((c) => c.rect('#', 9, 0, 3, 4))
    s.line(m, 1, 9, 14, 9, 1.6)
    s.ring(m, 14, 11.5, 1, 2.5)
    s.cut((c) => c.rect('#', 11, 11, 3, 5))
    s.line(m, 4, 13, 9, 13, 1.6)
  },
  feather: (s, m = 'white') => {
    s.poly(m, [[16, 1], [11, 1.5], [5, 7], [3, 13], [8, 12], [14, 6]])
    s.thin('bone', 15, 2, 2, 16)
    s.thin('slate', 6, 8, 9, 8)
    s.thin('slate', 9, 5, 12, 5)
  },
  leaf: (s, m = 'leaf') => {
    s.poly(m, [[2, 16], [3, 8], [7, 3], [16, 1], [14, 9], [9, 14]])
    s.thin('moss', 2, 16, 13, 4)
    s.thin('moss', 7, 10, 5, 7)
    s.thin('moss', 10, 8, 11, 12)
  },
  sprout: (s, m = 'leaf') => {
    s.ellipse('wood', 9, 15, 7, 2.2)
    s.line('green', 9, 15, 9, 7, 1.4)
    s.ellipse(m, 5, 6, 4, 2.6)
    s.ellipse(m, 13, 4.5, 4, 2.8)
  },
  tree: (s, m = 'leaf') => {
    s.rect('wood', 7, 10, 4, 7)
    s.disc(m, 9, 7, 6.4)
    s.disc(m, 4.5, 9.5, 3.4)
    s.disc(m, 13.5, 9.5, 3.4)
    s.rect('sun', 6, 5, 1, 1)
    s.rect('sun', 11, 8, 1, 1)
  },
  flower: (s, m = 'pink') => {
    s.line('green', 9, 9, 9, 17, 1.4)
    s.ellipse('leaf', 12, 14, 3, 1.4)
    for (let i = 0; i < 5; i += 1) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
      s.disc(m, 9 + Math.cos(a) * 3.8, 7 + Math.sin(a) * 3.8, 2.6)
    }
    s.disc('sun', 9, 7, 2)
  },
  acorn: (s, m = 'bronze') => {
    s.ellipse(m, 9, 11, 5, 5.6)
    s.ellipse('wood', 9, 6, 6.6, 3.6)
    s.line('wood', 9, 3, 11, 0.5, 1.4)
    s.thin('leather', 4, 7, 14, 7)
  },
  thorns: (s, m = 'green') => {
    s.line(m, 2, 16, 15, 2, 1.8)
    for (const [x, y, dx, dy] of [[5, 13, -2, -2], [8, 10, 2, 2], [11, 6, -2, -2], [13, 4, 2, 2]]) s.poly(m, [[x, y], [x + dx * 1.6, y + dy * 0.4], [x + dx * 0.4, y + dy * 1.6]])
    s.ellipse('leaf', 12, 11, 3, 1.6)
  },
  paw: (s, m = 'leather') => {
    s.ellipse(m, 9, 12, 5, 4.2)
    for (const [x, y] of [[3, 7], [6.5, 3.6], [11.5, 3.6], [15, 7]]) s.ellipse(m, x, y, 2, 2.4)
    s.rect('bone', 2, 5, 1, 1)
    s.rect('bone', 16, 5, 1, 1)
  },
  stone: (s, m = 'stone') => {
    s.poly(m, [[2, 9], [5, 3], [11, 2], [16, 7], [16, 14], [10, 16.5], [3, 15]])
    s.thin('dark', 7, 5, 9, 10)
    s.thin('dark', 9, 10, 13, 12)
    s.ellipse('moss', 6, 14, 3, 1.4)
  },
  /* musique */
  note: (s, m = 'gold') => {
    s.ellipse(m, 6, 14, 3.4, 2.6)
    s.rect(m, 8, 2, 2, 12)
    s.poly(m, [[9, 1], [15, 4], [15, 8], [10, 5.5]])
  },
  notes: (s, m = 'gold') => {
    s.ellipse(m, 4.5, 14, 3, 2.3)
    s.ellipse(m, 13.5, 12, 3, 2.3)
    s.rect(m, 6, 3, 2, 11)
    s.rect(m, 15, 1, 2, 11)
    s.poly(m, [[6, 3], [17, 1], [17, 4], [6, 6]])
  },
  lute: (s, m = 'wood') => {
    s.line('leather', 9, 7, 15, 1, 2.2)
    s.rect('dark', 14, 0.5, 3, 2)
    s.ellipse(m, 7, 11.5, 5.6, 5.2)
    s.disc('hole', 7.5, 11, 1.6)
    s.thin('paper', 4, 14, 13, 4)
  },
  harp: (s, m = 'gold') => {
    s.poly(m, [[3, 16], [3, 2], [5, 1], [8, 4], [12, 6], [15, 7], [16, 9], [5, 16]])
    s.cut((c) => c.poly('#', [[5, 14], [5, 4], [8, 6], [12, 8], [14, 9]]))
    for (const x of [6, 8, 10, 12]) s.thin('white', x, 14, x, 5 + (x - 5) * 0.4)
  },
  drum: (s, m = 'red') => {
    s.rect(m, 2, 6, 14, 9)
    s.ellipse('paper', 9, 6, 7, 2.6)
    for (const x of [3, 7, 11, 15]) s.thin('gold', x, 8, x + (x < 9 ? 2 : -2), 14)
    s.line('wood', 2, 0.5, 7, 5, 1.4)
    s.line('wood', 16, 0.5, 11, 5, 1.4)
  },
  horn: (s, m = 'bone') => {
    // cor de guerre qui s'évase vers le pavillon, bagues d'or
    s.line(m, 1.5, 15, 5, 13, 1.6)
    s.line(m, 5, 13, 9, 10, 2.6)
    s.line(m, 9, 10, 12, 6.5, 3.6)
    s.line(m, 12, 6.5, 14, 3.5, 4.8)
    s.ellipse('hole', 14.6, 2.8, 2.2, 1.3)
    s.line('gold', 4, 12, 6, 15, 1)
    s.line('gold', 9, 8, 11.5, 11.5, 1)
    s.rect('gold', 1, 14, 2, 2)
  },
  bell: (s, m = 'gold') => {
    s.disc(m, 9, 6, 5)
    s.poly(m, [[4, 6], [14, 6], [16, 14], [2, 14]])
    s.rect(m, 1, 13, 16, 2)
    s.disc('bronze', 9, 16, 1.4)
    s.ring('bronze', 9, 1.5, 0.6, 1.6)
    s.rect('glint', 6, 5, 1, 3)
  },
  banner: (s, m = 'crimson') => {
    s.line('wood', 3, 1, 3, 17, 1.6)
    s.poly(m, [[4, 2], [16, 2], [16, 12], [10, 9.5], [4, 12]])
    starShape(s, 'gold', 10, 6, 2.6, 1.1, 5)
    s.disc('gold', 3, 1, 1)
  },
  /* temps et mesure */
  hourglass: (s, m = 'sun') => {
    s.rect('wood', 2, 1, 14, 2)
    s.rect('wood', 2, 15, 14, 2)
    s.poly('white', [[4, 3], [14, 3], [10, 9], [14, 15], [4, 15], [8, 9]])
    s.poly(m, [[6, 4], [12, 4], [9, 8]])
    s.poly(m, [[5, 14], [13, 14], [9, 11]])
    s.thin(m, 9, 9, 9, 12)
  },
  clock: (s, m = 'bronze') => {
    s.disc(m, 9, 9, 7.8)
    s.disc('paper', 9, 9, 6)
    s.thin('ink', 9, 9, 9, 4)
    s.thin('ink', 9, 9, 12, 11)
    for (const [x, y] of [[9, 4], [14, 9], [9, 14], [4, 9]]) s.set(x, y, 'ink')
    s.set(9, 4, 'red')
  },
  scale: (s, m = 'gold') => {
    s.rect(m, 8, 2, 2, 13)
    s.rect(m, 4, 15, 10, 2)
    s.rect(m, 2, 4, 14, 1)
    s.thin(m, 3, 5, 1, 10)
    s.thin(m, 3, 5, 5, 10)
    s.thin(m, 15, 5, 13, 10)
    s.thin(m, 15, 5, 17, 10)
    s.ellipse(m, 3, 10.5, 2.8, 1.2)
    s.ellipse(m, 15, 10.5, 2.8, 1.2)
    s.disc('ruby', 9, 2, 1.2)
  },
  anchor: (s, m = 'iron') => {
    s.ring(m, 9, 8, 6, 7.8)
    s.cut((c) => c.rect('#', 0, 0, 18, 10))
    s.poly(m, [[0.5, 11], [3.5, 8], [4.5, 12]])
    s.poly(m, [[17.5, 11], [14.5, 8], [13.5, 12]])
    s.ring(m, 9, 2.6, 0.8, 2.2)
    s.rect(m, 8, 4, 2, 11)
    s.rect(m, 5, 6, 8, 2)
  },
  /* richesses et objets */
  coin: (s, m = 'gold') => {
    // une pile de pièces (tranche cuivrée, face dorée) et une grande pièce debout
    for (const y of [14, 11, 8]) {
      s.rect('bronze', 1, y, 10, 2)
      s.ellipse(m, 6, y, 5, 1.7)
    }
    s.disc(m, 12.5, 7, 4.8)
    s.ring('bronze', 12.5, 7, 2.6, 3.4)
    s.rect('bronze', 12, 5, 1, 4)
    s.rect('glint', 10, 4, 1, 1)
  },
  purse: (s, m = 'leather') => {
    s.ellipse(m, 9, 11.5, 7, 5.4)
    s.poly(m, [[5, 5], [13, 5], [11, 8], [7, 8]])
    s.rect('gold', 6, 7, 6, 1)
    s.disc('gold', 9, 12, 2)
    s.rect('amber', 8, 11, 2, 2)
  },
  crown: (s, m = 'gold') => {
    s.poly(m, [[1, 6], [5, 10], [9, 3], [13, 10], [17, 6], [15, 15], [3, 15]])
    s.rect(m, 3, 13, 12, 3)
    s.disc('ruby', 9, 11, 1.4)
    s.disc('azure', 5, 13, 1)
    s.disc('azure', 13, 13, 1)
    for (const [x, y] of [[1, 6], [9, 3], [17, 6]]) s.disc(m, x, y, 1.2)
  },
  amulet: (s, m = 'teal') => {
    s.ring('gold', 9, 4, 4.4, 5.4)
    s.cut((c) => c.rect('#', 0, 5, 18, 13))
    s.thin('gold', 4, 5, 6, 8)
    s.thin('gold', 14, 5, 12, 8)
    s.poly('gold', [[9, 7], [14, 11], [9, 17], [4, 11]])
    s.poly(m, [[9, 8.6], [12.4, 11.2], [9, 15.2], [5.6, 11.2]])
    s.set(8, 10, 'glint')
  },
  mortar: (s, m = 'stone') => {
    s.ellipse(m, 9, 11, 7.5, 5.5)
    s.cut((c) => c.rect('#', 0, 0, 18, 8))
    s.rect(m, 1, 8, 16, 2)
    s.ellipse('leaf', 7, 8, 4, 1.4)
    s.line('wood', 10, 9, 15, 1, 2)
    s.ellipse('leaf', 5, 6, 2, 1)
  },
  hawk: (s, m = 'bronze') => {
    // tête de faucon de profil : bec crochu, œil perçant, gorge claire
    s.disc(m, 8, 7, 5.8)
    s.poly(m, [[2.5, 8], [12, 9], [10, 17], [3, 17]])
    s.poly('bone', [[7, 10], [12, 9.5], [10, 17], [6, 17]])
    s.poly('amber', [[12, 4.5], [16.8, 6.5], [16.5, 10], [14, 8.5], [12, 8.5]])
    s.thin('dark', 13, 8, 15, 8)
    s.disc('sun', 10, 5.5, 1.6)
    s.set(10, 5, 'pupil')
    s.thin('dark', 7, 4, 12, 4)
  },
  cross: (s, m = 'gold') => {
    s.rect(m, 7, 1, 4, 16)
    s.rect(m, 2, 5, 14, 4)
    s.disc('white', 9, 7, 1.6)
  },
  target: (s, m = 'red') => {
    s.disc(m, 9, 9, 7.8)
    s.disc('white', 9, 9, 5.6)
    s.disc(m, 9, 9, 3.6)
    s.disc('white', 9, 9, 1.6)
  },
  crosshair: (s, m = 'red') => {
    s.ring(m, 9, 9, 5, 6.6)
    s.rect(m, 8, 0.5, 2, 6)
    s.rect(m, 8, 12, 2, 5.5)
    s.rect(m, 0.5, 8, 6, 2)
    s.rect(m, 12, 8, 5.5, 2)
    s.rect('glint', 8, 8, 2, 2)
  },
  /* jambes et vitesse */
  boot: (s, m = 'leather') => {
    s.poly(m, [[4, 1], [11, 1], [11, 9], [15, 10.5], [16.5, 15], [3, 15], [3, 9]])
    s.rect('bronze', 4, 1, 7, 2)
    s.rect('dark', 3, 15, 14, 2)
  },
  boot_wing: (s, m = 'leather') => {
    s.poly(m, [[5, 2], [11, 2], [11, 9], [15, 10.5], [16.5, 15], [4, 15], [4, 9]])
    s.rect('dark', 4, 15, 13, 2)
    s.poly('white', [[4, 4], [0.5, 1], [0.5, 4], [1.5, 6], [0.5, 8], [4, 9]])
    s.thin('slate', 1, 5, 3, 5)
  },
}

/* ───────────── Petits emblèmes (toile de 10 × 10, pixels 1 à 8) ───────────── */
export const ACCENT = {
  up: (s) => s.poly('green', [[5, 0.6], [9.4, 5.2], [6.6, 5.2], [6.6, 9.4], [3.4, 9.4], [3.4, 5.2], [0.6, 5.2]]),
  down: (s) => s.poly('red', [[5, 9.4], [9.4, 4.8], [6.6, 4.8], [6.6, 0.6], [3.4, 0.6], [3.4, 4.8], [0.6, 4.8]]),
  plus: (s) => { s.rect('green', 4, 1, 2, 8); s.rect('green', 1, 4, 8, 2) },
  one: (s) => { s.rect('gold', 4, 1, 2, 8); s.rect('gold', 3, 2, 1, 2); s.rect('gold', 2, 8, 6, 1) },
  star: (s) => starShape(s, 'gold', 5, 5.4, 4.6, 2, 5),
  sword: (s) => { s.line('steel', 2, 8, 8.5, 1.5, 1.6); s.line('gold', 1.5, 5.5, 4.5, 8.5, 1.2) },
  dagger: (s) => { s.line('violet', 3, 7, 8.6, 1.4, 1.8); s.line('gold', 2, 5.5, 4.5, 8, 1.1); s.line('dark', 1, 9, 2.5, 7.5, 1) },
  arrow: (s) => arrowShape(s, { from: [1.2, 8.8], to: [8.8, 1.2], width: 1, fletch: 'green' }),
  hammer: (s) => { s.line('wood', 1.5, 8.5, 6, 4, 1.4); s.poly('iron', [[4, 2.5], [6.5, 0.5], [9.5, 4], [7, 6]]) },
  shield: (s) => { shieldShape(s, 'steel', 1, 1, 8, 8.6); shieldShape(s, 'blue', 3, 3, 4, 4.6) },
  heart: (s) => s.art(1, 1, ['.rr..rr.', 'rrrrrrrr', 'rrrrrrrr', 'rrrrrrrr', '.rrrrrr.', '..rrrr..', '...rr...'], { r: 'red' }),
  blood: (s) => dropShape(s, 'blood', 5, 6, 3.2),
  drop: (s) => dropShape(s, 'mana', 5, 6, 3.2),
  poison: (s) => dropShape(s, 'emerald', 5, 6, 3.2),
  skull: (s) => { s.disc('bone', 5, 4.4, 3.8); s.rect('bone', 3, 6, 4, 3); s.rect('hole', 3, 4, 1, 2); s.rect('hole', 6, 4, 1, 2) },
  eye: (s) => { s.ellipse('white', 5, 5, 4.6, 3); s.disc('emerald', 5, 5, 2); s.rect('pupil', 4, 4, 2, 2) },
  bolt: (s) => s.poly('sun', [[6, 0.5], [1.5, 5.5], [4.5, 5.5], [3, 9.5], [8.5, 4], [5.5, 4], [7.5, 0.5]]),
  flame: (s) => s.art(1, 1, ['...f....', '...ff...', '..fff.f.', '.fffffff', '.ffyyfff', 'fffyyyff', 'ffyyyyff', '.ffyyff.'], { f: 'fire', y: 'sun' }),
  leaf: (s) => { s.poly('leaf', [[1, 9], [1.6, 4.5], [4.5, 1.6], [9, 1], [8, 5.5], [4.6, 8.4]]); s.thin('moss', 1, 9, 7, 3) },
  note: (s) => { s.ellipse('gold', 3.5, 7.4, 2.4, 1.8); s.rect('gold', 5, 1, 1, 6); s.poly('gold', [[5, 1], [8.6, 2.6], [8.6, 4.6], [6, 3]]) },
  rune: (s) => s.art(1, 1, ['.ssssss.', 'sssaasss', 'ssasassa', 'ssaasass', 'ssasssss', 'ssassass', 'sssaasss', '.ssssss.'].map((r) => r.slice(0, 8)), { s: 'slate', a: 'azure' }),
  sun: (s) => s.art(1, 1, ['r..r..r', '.r.r.r.', '..ooo..', 'rrooorr', '..ooo..', '.r.r.r.', 'r..r..r'], { r: 'orange', o: 'sun' }),
  moon: (s) => { s.disc('bone', 5, 5, 4.2); s.cut((c) => c.disc('#', 7, 3.4, 3.4)) },
  paw: (s) => s.art(1, 1, ['..p..p..', '.pp..pp.', 'p......p', 'pp.pp.pp', '..pppp..', '.pppppp.', '.pppppp.', '..pppp..'], { p: 'leather' }),
  feather: (s) => s.art(1, 1, ['.....www', '...wwwwb', '..wwwwbw', '.wwwwbww', '.wwwbww.', '.wwbww..', '.bbww...', 'b.......'], { w: 'white', b: 'bone' }),
  boot: (s) => { s.poly('leather', [[2, 0.6], [6, 0.6], [6, 5], [9, 6], [9.4, 9], [1.4, 9], [1.4, 5]]); s.rect('dark', 1, 8, 9, 1) },
  wind: (s) => s.art(1, 1, ['....cc..', 'ccccc.c.', '......c.', 'ccccccc.', '........', '.ccccc..', '......c.', '....cc..'], { c: 'cyan' }),
  swirl: (s) => s.art(1, 1, ['..ggg.g.', '.g...gg.', 'g...ggg.', 'g.......', 'g......g', '.g....g.', '..gggg..', '........'], { g: 'green' }),
  hourglass: (s) => { s.rect('wood', 1, 1, 8, 1); s.rect('wood', 1, 8, 8, 1); s.poly('sun', [[2, 2], [8, 2], [5, 5], [8, 8], [2, 8], [5, 5]]) },
  crown: (s) => { s.poly('gold', [[0.6, 2], [3, 4.5], [5, 0.6], [7, 4.5], [9.4, 2], [8.6, 7.4], [1.4, 7.4]]); s.rect('ruby', 4, 5, 2, 1) },
}
