// Petits motifs portés par les projectiles ou révélés au moment du choc.
const motifs = {
  claw: '1..1..1/1..1..1/.2.2.2./.2.2.2./..323../...3...',
  knife: '.....1/....12/...12./..12../211.../.2..../3.2...',
  ember: '...2./..22./.23.2/23122/21132/.212.',
  axe: '..3.../.2322./..3122/..3121/.3..1./3.....',
  fang: '11111/21112/.112./.12../.1.../1....',
  skull: '.111./12221/13131/12221/.313./.212.',
  bone: '.1..11/....21/...2../..2.../12..../11....',
  spear: '....11/...121/...12./..3.../.3..../3.....',
  hook: '....12/....12/1...12/12..12/12112./.222..',
  eye: '...2.../.22122./1131311/.22122./...2...',
  net: '1..1..1/.22122./.2.1.2./1112111/.2.1.2./.22122./1..1..1',
  drop: '..2../..2../.122./.122./12223/12223/.233.',
  shard: '...1./..11./.1122/.1222/1223./.23../.2...',
  fist: '..11.../112211./1222221/2222222/.211122/.22222./..333..',
  key: '.11../1..1./1..1./.11../..1../..111/..1.1',
  rune: '..1../.1.1./1.2.1/.121./..2../.121./1.2.1',
  spider: '1.....1/.21112./2122212/..131../2122212/.2...2./1.....1',
  egg: '..1../.121./12222/12232/21232/.222.',
  stone: '..11../.1221./122222/122233/.22333/..333.',
  crown: '1..1..1/11.1.11/1211121/.22322./.11111.',
  note: '..1111/..1221/..1..1/..1.11/.11.22/122...',
  prism: '...1.../..121../.12121./1221221/.12121./..121../...1...',
  sun: '1..1..1/.2.2.2./..111../1213121/..111../.2.2.2./1..1..1',
  hammer: '111111/122221/222222/..3.../..3.../..3...',
  anvil: '1111111/222222./.3222../..23.../.2222../122221.',
  bell: '...1.../..222../.12223./.12223./1222223/1111111/...2...',
}
const palettes = {
  coal: 'fffcbd ff812f a82b2c',
  rust: 'fff6a2 f39445 a74628',
  ash: 'ffd9a8 c48d74 493344',
  moss: 'edffc8 7ec682 24544b',
  lime: 'fcffa5 b9dc35 557621',
  acid: 'e3ff8b 77f15f 216834',
  purple: 'fce1ff c567ff 6234a7',
  violet: 'f2dfff 9367ff 3c2364',
  night: 'cbb9ff 6240a2 180e32',
  teal: 'd8ffea 4dfad4 14727e',
  wine: 'ffcbf0 ef5083 600b4d',
  blood: 'ffe3a2 ff4040 800b23',
  sand: 'fff1d2 e6c385 976343',
  silver: 'ffffff c3d8f8 5a7899',
  ivory: 'fffde3 e1c79f 957467',
  ice: 'ffffff 72e8ff 3555ca',
  gold: 'fffcd8 ffc44f b9501c',
}
export function monsterBrushes({
  at,
  feet,
  chest,
  span,
  bell,
  lerp,
  easeOut,
  rnd,
  sprite,
  stroke,
  cell,
  ring,
  slash,
  burst,
  dome,
  waves,
  spikes,
  streaks,
  puffs,
  pillar,
  glow,
}) {
  return function paint({ move, hue, icon, count: n }, signature) {
    const colors = palettes[hue].split(' ').map((c) => '#' + c)
    const [hi, color, edge] = colors
    const rgb = color
      .slice(1)
      .match(/../g)
      .map((c) => parseInt(c, 16))
    const map = motifs[icon].split('/')
    const palette = { 1: hi, 2: color, 3: edge }
    return (ctx, k, g, s) => {
      const start = chest(g.from)
      const stamp = (p, alpha, scale = 1, flip = false) =>
        sprite(ctx, g, map, palette, p.x, p.y, { alpha, scale, flip })
      const ray = (p, q, ink, a, w = 1) => stroke(ctx, g, p.x, p.y, q.x, q.y, ink, w, a)
      const around = (p, a, r) => ({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r })
      const halo = (p, r, t) =>
        ring(ctx, g, k, t, t + 0.37, p, { rx: r, ry: r * 0.83, color, alpha: 0.92, n: 22 })
      const warm = bell(span(k, 0, 0.45))
      glow(ctx, start.x, start.y, g.L * 0.42, rgb, warm * 0.45)
      if (signature) {
        halo(start, g.from.h * 0.45, 0)
        stamp(at(g.from, 0.5, 0.25), warm, 1.4)
      }
      for (const box of g.to) {
        const c = chest(box),
          floor = feet(box),
          h = box.h
        const self = box === g.from || (box.x === g.from.x && box.y === g.from.y)
        const a = bell(span(k, 0.2, 1))
        const turn = k * Math.PI * 2
        const radius = h * 0.36
        const fade = 1 - span(k, 0.73, 1)
        if (!self) glow(ctx, c.x, c.y, h * 0.46, rgb, a * 0.36)
        switch (move) {
          case 'cut':
          case 'dash':
          case 'bite': {
            if (move === 'dash') waves(ctx, g, k, 0, 0.46, start, c, { n, color, tall: 0.18 })
            for (let j = 0; j < n; j++) {
              const t = 0.16 + (j * 0.32) / n
              if (move === 'bite') {
                const close = easeOut(span(k, t, t + 0.25))
                const x = c.x + (j - (n - 1) / 2) * h * 0.11
                for (const sign of [-1, 1]) {
                  const y = c.y + sign * (1 - close) * radius
                  ray({ x: x - h * 0.05, y: y + sign * h * 0.22 }, { x, y }, color, a, 3)
                  ray({ x: x + h * 0.05, y: y + sign * h * 0.22 }, { x, y }, hi, a, 1)
                }
              } else {
                const dir = j % 2 ? 1 : -1
                slash(
                  ctx,
                  g,
                  k,
                  t,
                  t + 0.42,
                  { x: c.x, y: c.y + h * 0.07 * (j - n / 2) },
                  { r: radius, start: dir * 3.4, end: dir * 0.18, colors, width: 2 },
                )
              }
            }
            break
          }
          case 'shot':
          case 'spin':
          case 'spray':
          case 'rain':
          case 'drain': {
            for (let j = 0; j < n; j++) {
              const t = span(k, 0.05 + (j * 0.42) / n, 0.52 + (j * 0.42) / n)
              if (!t || t >= 1) continue
              const rain = move === 'rain',
                back = move === 'drain'
              const target =
                n === 1 ? c : at(box, 0.18 + 0.64 * rnd(s.seed, j), 0.42 + 0.4 * rnd(s.seed, j + 7))
              const from = rain
                ? { x: target.x + g.dir * h * 0.25, y: box.y - h * 0.18 }
                : back
                  ? target
                  : start
              const to = back ? start : target
              const arc = move === 'spin' ? 0.36 : move === 'spray' || back ? 0.2 + j * 0.02 : 0
              const pos = (u) => ({
                x: lerp(from.x, to.x, u),
                y: lerp(from.y, to.y, u) - h * arc * bell(u),
              })
              for (let m = 1; m <= 6; m++) {
                const p = pos(Math.max(0, t - m * 0.03))
                cell(ctx, g, p.x, p.y, colors[m % 3], m < 4 ? 2 : 1, 1 - m / 7)
              }
              const p = pos(t)
              if (move === 'spin') halo(p, h * 0.12, 0.25 + j * 0.09)
              stamp(
                p,
                bell(t) ** 0.4,
                n === 1 ? 1.55 : 1,
                move === 'spin' ? t % 0.25 > 0.12 : g.dir < 0,
              )
            }
            break
          }
          case 'web':
          case 'chain': {
            const p = around(c, turn, radius * easeOut(span(k, 0.28, 0.7)))
            ray(
              start,
              { x: lerp(start.x, c.x, span(k, 0, 0.34)), y: lerp(start.y, c.y, span(k, 0, 0.34)) },
              hi,
              bell(span(k, 0, 0.6)),
            )
            if (move === 'web') {
              for (let j = 0; j < n; j++) {
                const angle = (j * 2 * Math.PI) / n
                const reach = radius * easeOut(span(k, 0.19, 0.64))
                ray(c, around(c, angle, reach), hi, a)
                for (let l = 1; l < 4; l++)
                  ray(
                    around(c, angle, (reach * l) / 4),
                    around(c, angle + (Math.PI * 2) / n, (reach * l) / 4),
                    color,
                    a,
                  )
              }
            } else {
              for (let j = 0; j < 12; j++) {
                const q = around(c, turn + j * 0.52, radius * (1 - span(k, 0.4, 1) * 0.52))
                cell(ctx, g, q.x, q.y, edge, 3, a)
                cell(ctx, g, q.x, q.y, color, 2, a)
                cell(ctx, g, q.x, q.y, edge, 1, a)
              }
              stamp(p, a)
            }
            break
          }
          case 'slam':
          case 'seal':
          case 'quake':
          case 'rift':
          case 'prison': {
            if (move === 'slam')
              stamp(
                { x: c.x, y: lerp(box.y, c.y, span(k, 0.1, 0.51) ** 2) },
                bell(span(k, 0.03, 0.69)),
                2,
              )
            if (move === 'seal' || move === 'prison')
              for (let j = 0; j < n; j++) halo(c, radius * (1 + j * 0.1), 0.05 + (0.47 * j) / n)
            if (move === 'rift' || move === 'prison')
              spikes(ctx, g, k, 0.16, 1, box, {
                n,
                colors,
                height: move === 'prison' ? 0.85 : 0.59,
              })
            if (move === 'quake' || move === 'rift')
              for (let j = 0; j < n; j++) {
                const t = span(k, 0.1 + (0.38 * j) / n, 0.55 + (0.38 * j) / n)
                const p = at(box, (j + 0.5) / n, 0.93)
                const q = {
                  x: p.x + g.u * (j % 2 ? 2 : -2),
                  y: p.y - h * bell(t) * (0.24 + 0.27 * rnd(s.seed, j)),
                }
                ray(p, q, color, bell(t), 2)
                stamp(q, bell(t))
              }
            halo(floor, radius, 0.41)
            break
          }
          case 'bolt':
          case 'pulse':
          case 'cry': {
            if (move === 'bolt') {
              for (let j = 0; j < n; j++) {
                const t = span(k, 0.05 + (0.45 * j) / n, 0.48 + (0.45 * j) / n)
                let p = start
                for (let m = 1; m <= 10; m++) {
                  const q = {
                    x: lerp(start.x, c.x, m / 10),
                    y:
                      lerp(start.y, c.y, m / 10) +
                      (m === 10 ? 0 : h * (rnd(j + 3, m + Math.floor(t * 5)) - 0.5) * 0.24),
                  }
                  ray(p, q, color, bell(t), 2)
                  ray(p, q, hi, bell(t))
                  p = q
                }
              }
            } else if (move === 'pulse')
              waves(ctx, g, k, 0.07, 0.87, start, c, { n, color, tall: 0.32, jag: 0.025 })
            else for (let j = 0; j < n; j++) halo(c, radius * 1.38, 0.05 + (j * 0.5) / n)
            break
          }
          case 'eclipse':
          case 'hex':
          case 'mist': {
            puffs(ctx, g, s, k, 0.05, 0.97, c, {
              n: n * 3,
              colors: [edge, color, edge],
              size: 5,
              lift: 0.28,
              reach: 0.42,
            })
            if (move === 'eclipse') {
              for (let y = -8; y <= 8; y++) {
                const d = Math.round(Math.sqrt(64 - y * y))
                ray(
                  { x: c.x - d * g.u, y: c.y + y * g.u },
                  { x: c.x + d * g.u, y: c.y + y * g.u },
                  '#0d071e',
                  a * 0.96,
                )
              }
              halo(c, radius * 1.4, 0.33)
            } else if (move === 'hex')
              for (let j = 0; j < n; j++)
                stamp(around(c, turn + (j * Math.PI * 2) / n, radius * (1 - k)), a, 0.8)
            break
          }
          case 'heal':
          case 'wall':
          case 'shell':
          case 'veil': {
            if (move === 'heal') streaks(ctx, g, s, k, 0, 0.95, box, { n: n * 3, colors })
            if (move === 'shell') dome(ctx, g, k, 0.04, 0.96, box, { color, hi, rgb })
            if (move === 'wall') spikes(ctx, g, k, 0.03, 0.96, box, { n, colors, height: 0.67 })
            if (move === 'veil') pillar(ctx, g, k, 0.06, 0.93, box, { rgb, core: hi, edge: color })
            for (let j = 0; j < n; j++) {
              const p = around(c, turn + (j * Math.PI * 2) / n, radius)
              if (move === 'heal') p.y = c.y + h * (0.38 - ((k + j / n) % 1))
              stamp(p, bell(k), 0.82)
            }
            break
          }
        }
        if (!['shot', 'spin', 'spray', 'rain', 'drain', 'slam'].includes(move))
          stamp(c, bell(span(k, 0.31, 0.89)), signature ? 1.7 : 1.13)
        burst(ctx, g, s, k, 0.47, 0.97, c, {
          n: signature ? 19 : 5 + n,
          colors,
          reach: signature ? 0.68 : 0.38,
          size: signature ? 2 : 1,
          gravity: 0.2,
        })
        if (signature && fade > 0) halo(c, radius * 1.42, 0.55)
      }
    }
  }
}
