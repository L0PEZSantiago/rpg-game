// Deux entrées en phase. Les poses et les particules sont fonction du temps :
// une image sautée ne retarde ni le rugissement ni le retour au combat.
import { CINEMATIC_SHOTS, closeUpTimings } from './bossCinematic.js'

const root = '/assets/sprites/cerberus/'
export const awakeningArt = {
  head: root + 'watch.png',
  mask: root + 'cerberus-cine-eye-3.png',
  rise2: root + 'rise-2.png',
  rise3: root + 'rise-3.png',
}
const { sin, cos, PI, round, floor, abs, min, max } = Math
const sides = [-1, 1]
const clamp = (x) => max(0, min(1, x))
const ramp = (t, start, end) => clamp((t - start) / (end - start))
const smooth = (x) => x * x * (3 - 2 * x)
const ease = (t, start, end) => smooth(ramp(t, start, end))
const noise = (i) => (((sin(453.34 * i + 1.93) * 9347.82) % 1) + 1) % 1
const [, wake, roar, name, out] = CINEMATIC_SHOTS.map((s) => s.at)

// Chute, effort, arrêt sur la tension des chaînes, extension brutale et retombée.
export function awakeningPose(t) {
  if (t < wake) return round(4 * ease(t, 0, 1200) + 2 * ease(t, 1400, 2650))
  if (t < roar) return 6
  if (t < roar + 620) return 7 + round(5 * ramp(t, roar, roar + 620))
  if (t < roar + 930) return 12 + round(5 * ramp(t, roar + 620, roar + 930))
  if (t < roar + 1570) return 17 + round(6 * ease(t, roar + 930, roar + 1570))
  return 22 + round(0.5 + 0.5 * sin(t * 0.006))
}

export function paintAwakening(canvas, art, phase) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const last = phase === 2
  const eyes = closeUpTimings(last ? 3 : 1)
  const gold = last ? '#ffcf6a' : '#ffe6ad',
    hot = last ? '#ff531c' : '#f6a05c',
    dark = '#0a0813'
  const f = (c, x, y, w = 1, h = 1) => {
    ctx.fillStyle = c
    ctx.fillRect(round(x), round(y), round(w), round(h))
  }
  function line(c, x, y, u, v, size = 1) {
    const n = max(1, abs(round(u - x)), abs(round(v - y)))
    ctx.fillStyle = c
    for (let i = 0; i <= n; i++)
      ctx.fillRect(round(x + ((u - x) * i) / n), round(y + ((v - y) * i) / n), size, size)
  }
  function disc(c, x, y, r) {
    for (let k = -floor(r); k <= r; k++) {
      const a = round(Math.sqrt(r * r - k * k))
      f(c, x - a, y + k, a * 2 + 1)
    }
  }
  function glow(x, y, r, c, a = 1) {
    if (a <= 0 || r <= 0) return
    ctx.save()
    ctx.globalAlpha *= clamp(a)
    ctx.globalCompositeOperation = 'lighter'
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, c)
    g.addColorStop(1, c + '00')
    f(g, x - r, y - r, 2 * r, 2 * r)
    ctx.restore()
  }
  function band(img, i, w, h, x, y, scale, flip = false) {
    if (!img?.naturalWidth) return
    ctx.save()
    ctx.translate(round(x), round(y))
    if (flip) ctx.scale(-1, 1)
    ctx.drawImage(
      img,
      w * i,
      0,
      w,
      h,
      round((-w * scale) / 2),
      round((-h * scale) / 2),
      round(w * scale),
      round(h * scale),
    )
    ctx.restore()
  }
  function arc(cx, y, w, h, progress, bright) {
    const color = bright ? gold : '#a4452f'
    for (let i = 0; i < 130; i++) {
      const a = (PI * 2 * i) / 130
      f(color, cx + cos(a) * w, y + sin(a) * h, 2)
      if (i % 5 === 0) {
        const u = cos(a),
          v = sin(a)
        line(
          color,
          cx + u * (w + 1),
          y + v * (h + 1),
          cx + u * (w + 2 + progress * 4),
          y + v * (h + 2 + progress * 4),
        )
      }
    }
  }
  // Nefs brisées, rangées de piliers et branches de l'arche en contre-jour.
  function ruins(cx, ground, w, h, zoom, near, lit) {
    const pitch = (near ? 113 : 39) * zoom
    const color = near ? '#0c0914' : last ? '#3b1323' : '#222036'
    for (let j = 0; j <= w / pitch / 2; j++) {
      for (const s of sides) {
        const x = round(cx + s * ((near ? 94 : 49) * zoom + j * pitch))
        const width = round((near ? 12 : 5) * zoom)
        const y = near ? -10 : round(ground - h * (0.32 + 0.34 * noise(j * 7 + s)))
        f(color, x - width, y, width * 2, ground - y)
        for (let k = 0; k < 6; k++) {
          const spike = round(noise(j * 15 + k + 3) * h * 0.16)
          f(color, x - width + (k * width) / 3, y - spike, round(width / 3 + 1), spike + 1)
        }
        for (let k = 0; k < 5; k++) {
          const a = x + s * (width + k * 1.1)
          f(color, a - 2, ground - k * 6, 5, 6 * k)
        }
        for (let k = 0; k < 4; k++) {
          f(color, x - width - 3, y + 8 + k * 21, 2 * width + 6, 3)
          f(dark, x - width - 3, y + 10 + k * 21, 2 * width + 6)
        }
        if (near) {
          f('#261627', x - s * (width - 1), 0, 3, ground)
          f('#4a2732', x - s * width, 0, 1, ground)
          for (let k = 0; k < 18; k++) {
            const a = k / 17
            f(
              color,
              x - s * (width + a * 29 * zoom) - 5,
              round(ground * 0.5 * (1 - Math.sqrt(a))) - h * 0.16,
              10,
              h * 0.19,
            )
          }
        }
        if (lit > 0) {
          ctx.globalAlpha = lit
          f('#ad4429', x - s * width, y + 8, 1, ground - y - 9)
          for (let k = 0; k < 5; k++) f(hot, x - width + 2 + (k % 2) * 2, ground - 8 - 7 * k, 1, 4)
          ctx.globalAlpha = 1
        }
      }
    }
  }
  function sky(w, h, cx, ground, t, z, fire) {
    const bg = ctx.createLinearGradient(0, 0, 0, ground)
    bg.addColorStop(0, last ? '#110919' : '#080914')
    bg.addColorStop(0.52, last ? '#5e1529' : '#302743')
    bg.addColorStop(1, last ? '#e65327' : '#995036')
    f(bg, 0, 0, w, h)
    glow(cx, ground - h * 0.28, h * 0.68, last ? '#e12a0a' : '#e48230', fire * 0.9)
    const r = h * (last ? 0.165 : 0.112) * z,
      y = ground - h * (last ? 0.4 : 0.46) * z
    glow(cx, y, r * 2.35, last ? '#ec4210' : '#ed915b', 0.42 + fire * 0.44)
    for (let j = 0; j < 90; j++) {
      const a = (j * 2 * PI) / 90
      const tail = 1.07 + noise(j) * (0.14 + fire * 0.6)
      line(
        last ? '#e25225' : '#a85343',
        cx + cos(a) * r,
        y + sin(a) * r,
        cx + cos(a) * r * tail,
        y + sin(a) * r * tail,
      )
    }
    disc(gold, cx, y, r + 1)
    disc(last ? '#200b18' : '#10101e', cx + 1, y - 1, r - 1)
    if (last) arc(cx, y, r * 1.24, r * 1.24, fire, true)
    for (let j = 0; j < 75; j++) {
      const x = ((noise(j + 24) * (w + 82) + t * (0.003 + 0.003 * noise(j))) % (w + 82)) - 52
      const v = noise(j + 101) * ground
      ctx.globalAlpha = 0.16
      f(dark, x, v, 5 + noise(4 * j) * 46, 1 + noise(j) * 3)
      ctx.globalAlpha = 1
    }
    ruins(cx, ground, w, h, z, false, fire)
    ruins(cx, ground, w, h, z, true, fire)
    f('#160e19', 0, ground, w, h - ground)
    for (let k = 0; k < 90; k++) {
      const y = noise(k + 2) ** 2 * (h - ground)
      const x = cx + (noise(k + 103) - 0.5) * w * 1.2
      f(k % 4 ? '#271320' : '#45232a', x, ground + y, w * noise(k) * 0.13, 1 + floor(y / 28))
    }
    for (let k = 0; k < 5; k++) {
      const y = round(ground + 4 + (k * (h - ground)) / 5)
      f(dark, 0, y, w, 2)
      f('#512331', 0, y - 1, w)
      f('#7b392c', cx - w * 0.21, y - 1, w * 0.42)
    }
  }
  // Les maillons se tendent, se séparent et tombent suivant une trajectoire balistique.
  function shackles(cx, ground, w, h, t, z, behind) {
    const breakTime = roar + 650,
      tension = ease(t, roar, breakTime)
    const elapsed = max(0, (t - breakTime) * 0.001)
    if (elapsed > 1.3) return
    for (const s of sides) {
      const length = w * 0.56
      const startX = cx + s * (behind ? 15 : 18) * z
      const startY = ground - (behind ? 22 : 14) * z
      const endY = behind ? ground - h * 0.58 : ground + h * 0.09
      for (let i = 0; i < length / 6; i++) {
        const a = (i * 6) / length
        const speed = noise(i * 4 + s * 9)
        const x = startX + s * (i * 6 + elapsed * (40 + speed * 81))
        const y =
          startY +
          (endY - startY) * a +
          sin(a * PI) * h * 0.16 * (1 - tension) +
          elapsed * (elapsed * 170 - 88 * speed)
        const b = (i + floor(elapsed * speed * 12)) % 2 === 0
        const u = b ? 4 : 3,
          v = b ? 2 : 1
        f(dark, x - u - 1, y - v - 1, u * 2 + 3, v * 2 + 3)
        f(tension > 0.7 ? hot : '#755062', x - u, y - v, u * 2 + 1, v * 2 + 1)
        f(dark, x - u + 1, y - v + 1, u * 2 - 1, v * 2 - 1)
        f(tension > 0.7 ? gold : '#c09278', x - u + 1, y - v, 3)
      }
    }
  }
  function molten(cx, ground, h, t, fire) {
    // Trois gerbes se déploient de part et d'autre du disque noir.
    for (const s of sides)
      for (let k = 0; k < 3; k++) {
        const reach = fire * h * (0.43 + 0.13 * k)
        for (let j = 0; j < 70; j++) {
          const a = j / 70
          const x = cx + s * (a * reach + 0.03 * h) - (s < 0 ? 3 : 0)
          const y =
            ground - h * (0.18 + fire * (a * (0.36 - 0.1 * k) + sin(a * PI) * (0.24 - k * 0.05)))
          const height =
            fire *
            (1 - a) *
            (0.22 * h) *
            (1 + 0.3 * sin(t * 0.012 + j * 0.4) + 0.24 * noise(j + floor(t / 94)))
          f('#7c1620', x, y - height * 0.4, 4, height)
          f('#ed3d13', x, y - height * 0.36, 4, height * 0.62)
          f('#ff9026', x, y - height * 0.3, 4, height * 0.28)
          f('#ffe28a', x, y - height * 0.26, 4, height * 0.07)
          if (j % 3 === 0) f(gold, x + s * 3, y - height * 0.4 - noise(j + (t % 3)) * 7, 2)
        }
      }
  }

  function gaze(w, h, t) {
    const u = t - wake
    const portrait = h > w
    const cx = w / 2
    f('#0e0913', 0, 0, w, h)
    const open = (i) => ramp(u, eyes[i].delay, eyes[i].delay + eyes[i].duration)
    const progress = ease(u, 0, roar - wake)
    const focus = (x, y, p) => {
      const pulse = Math.exp(-(((p - 0.8) * 10) ** 2))
      glow(x, y, h * 0.36, '#ff4409', 0.43 * p + pulse * 0.44)
      if (pulse > 0.03) {
        ctx.globalAlpha = pulse
        f('#ffa04e', x - w * 0.24, y, w * 0.48)
        f('#fffec9', x - w * 0.09, y, w * 0.18, 2)
        ctx.globalAlpha = 1
      }
    }
    if (!last) {
      const scale = max(w / 127, h / 74) * (1.12 + 0.32 * progress)
      const x = cx + scale * (5 - 9 * progress),
        y = h * 0.51
      glow(cx, h * 0.42, h * 0.86, '#a74633', 0.68)
      band(art.head, round(open(0) * 11), 96, 80, x, y, scale)
      focus(x - 6 * scale, y - (5 + open(0) * 2) * scale, open(0))
      // Les éclats du collier défilent devant la caméra.
      for (let i = 0; i < 18; i++) {
        const v = (i / 18 + progress * 0.27) % 1
        const x = w * v,
          y = h * (0.71 + 0.2 * sin(v * PI))
        f(dark, x - 8, y, 17, 7)
        f('#55323a', x - 6, y, 12, 2)
        if (i % 2) f(hot, x - 5, y, 6)
      }
    } else {
      // Plans latéraux, puis arrivée du masque central.
      const z = portrait ? w / 167 : h / 105
      for (const s of sides) {
        const idx = s === 1 ? 1 : 0
        const x = cx + s * (portrait ? w * 0.245 : w * 0.328),
          y = h * (portrait ? 0.32 : 0.44)
        const p = open(idx)
        ctx.save()
        ctx.beginPath()
        ctx.rect(s < 0 ? 0 : cx, 0, cx, h)
        ctx.clip()
        band(art.head, round(p * 11), 96, 80, x, y, z, s < 0)
        ctx.restore()
        focus(x - s * z * 6, y - z * (5 + p * 2), p)
      }
      const middle = ctx.createLinearGradient(cx - w * 0.1, 0, cx + w * 0.1, 0)
      middle.addColorStop(0, '#0e091300')
      middle.addColorStop(0.5, '#0e0913')
      middle.addColorStop(1, '#0e091300')
      f(middle, cx - w * 0.1, 0, w * 0.2, h)
      const p = open(2)
      const scale = (portrait ? w / 104 : h / 90) * (0.82 + 0.44 * progress)
      const y = h * (portrait ? 0.9 - 0.25 * progress : 1.28 - 0.7 * ease(u, 650, 1630))
      glow(cx, y, scale * 58, '#b52e0a', p * 0.9)
      band(art.mask, round(p * 5), 96, 72, cx, y, scale)
      for (const s of sides) focus(cx + s * scale * 14, y - scale * 3, p)
    }
    ctx.globalAlpha = 0.72 * (1 - progress)
    f('#050412', 0, 0, w, h)
    ctx.globalAlpha = 1
  }
  function debris(cx, ground, w, h, t, fire) {
    const explosion = ramp(t, roar + 650, roar + 2250)
    for (let i = 0; i < 96; i++) {
      const k = noise(i + 1),
        q = noise(i + 4)
      const x = (k * w + sin(t * 0.001 + i) * 6 + w) % w
      const y = ((((q + t * (last ? -0.00019 : 0.00011) * (1 + noise(i))) % 1) + 1) % 1) * h
      f(i % 4 === 0 ? gold : hot, x, y, 1, i % 3 === 0 ? 2 : 1)
      if (i % 2) continue
      const angle = noise(i * 13) * PI * 2
      const dist = h * (0.16 + noise(i * 4) * 0.36)
      const a = last ? 1 - ramp(t, 0, 3100) * 0.62 : 1
      const b = explosion * (1.9 + noise(i) * 1.5)
      const u = cx + cos(angle) * dist * (a + b)
      const v =
        ground +
        sin(angle) * dist * (0.42 + b) -
        h * (0.05 + q * 0.17 + b * 0.23) +
        explosion ** 2 * ground
      if ((last && t < wake) || fire > 0.04) {
        const block = 2 + floor(noise(i + 6) * 4)
        f(dark, u, v, block, block + 1)
        f(hot, u, v, block - 1)
      }
    }
  }
  return function draw(t) {
    // La résolution répond au cadre entre les bandes, indépendamment du DPR.
    const ratio = canvas.clientWidth / max(1, canvas.clientHeight)
    const h = ratio < 1 ? 280 : 180,
      w = max(2, round(h * ratio))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.imageSmoothingEnabled = false
    const rise = t - roar
    const impact = rise - 650
    const shock = clamp(1 - abs(impact) / 520)
    const fire = ease(impact, -50, 600)
    const title = ease(t, name - 300, name + 950)
    const z =
      t < wake ? 0.87 + 0.32 * ease(t, 0, wake) : 1.23 - 0.25 * ease(rise, 520, 1410) - title * 0.13
    const cx = w * 0.5 + round(shock * 3 * sin(t * 0.126))
    const ground = round(h * (0.793 - 0.306 * title) + shock * 4 * sin(t * 0.153))
    if (t >= wake && t < roar) {
      gaze(w, h, t)
      for (let i = 0; i < 46; i++) {
        const x = noise(i) * w,
          y = h * (1 - ((noise(i + 9) + t * 0.00023) % 1))
        f(i % 2 ? hot : gold, x, y, 1, 2)
      }
    } else {
      sky(w, h, cx, ground, t, z, fire)
      const scale = min(w / 85, h / 108) * z
      const radius = min(w * 0.38, h * 0.46) * z
      if (!last) shackles(cx, ground, w, h, t, scale, true)
      if (last && fire > 0) molten(cx, ground, h, t, fire)
      if (!last && fire > 0) {
        for (const s of sides) {
          const x = cx + s * min(h * 0.49, w * 0.36) * fire,
            y = ground - h * (0.23 + fire * 0.06)
          ctx.globalAlpha = 0.68 * fire
          band(art.head, 9 + round(2 * sin(t * 0.01)), 96, 80, x, y, min(w / 238, h / 158), s < 0)
          ctx.globalAlpha = 1
          glow(x, y, h * 0.24, '#fa5629', 0.23)
        }
      }
      glow(cx, ground - 11, radius * 1.52, '#ff420a', 0.19 + fire * 0.48)
      for (let k = 0; k < 2; k++) {
        const r = radius * (0.75 + 0.17 * k)
        ctx.globalAlpha = 0.56
        arc(cx, ground, r, r * 0.18, fire, fire > 0.5)
        ctx.globalAlpha = 1
      }
      // Cœur de braise, visible à travers la cendre.
      const pulse = max(0, 1 - min(abs(t - 950), abs(t - 1800)) / 330)
      const pose = awakeningPose(t)
      band(art[last ? 'rise3' : 'rise2'], pose, 80, 80, cx, ground - 34 * scale, scale)
      if (!last) shackles(cx, ground, w, h, t, scale, false)
      if (t < wake) {
        ctx.globalAlpha = 0.3 + ease(t, 1600, wake) * 0.4
        f('#080414', 0, 0, w, h)
        ctx.globalAlpha = 1
        glow(cx, ground - 5 * scale, h * 0.25, '#fe5610', pulse)
      }
      if (impact > 0 && impact < 1200) {
        for (let i = 0; i < 3; i++) {
          const u = ramp(impact, 130 * i, 900 + 130 * i)
          if (u > 0 && u < 1) {
            ctx.globalAlpha = 1 - u
            arc(cx, ground, w * 0.9 * u, h * 0.32 * u, 1, true)
          }
        }
        ctx.globalAlpha = 1
      }
      debris(cx, ground, w, h, t, fire)
      glow(cx, ground - h * 0.19, h * 0.85, '#ffbd6e', max(0, 1 - abs(impact - 30) / 210) * 0.86)
    }
    const shade = ctx.createRadialGradient(
      w / 2,
      h * 0.46,
      h * 0.13,
      w / 2,
      h * 0.46,
      Math.hypot(w * 0.5, h * 0.6),
    )
    shade.addColorStop(0, '#05030a00')
    shade.addColorStop(1, '#04020cda')
    f(shade, 0, 0, w, h)
    // Un temps de noir entre la révélation et le premier appui des pattes.
    const black = max(
      1 - ramp(t, 0, 520),
      1 - ramp(abs(t - wake), 0, 240),
      1 - ramp(abs(t - roar), 70, 325),
      ramp(t, out, out + 550),
    )
    if (black > 0) {
      ctx.globalAlpha = black
      f('#000', 0, 0, w, h)
      ctx.globalAlpha = 1
    }
  }
}
