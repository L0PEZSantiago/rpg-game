import { createApp } from 'vue'
import BossCinematic from '../../src/ui/components/BossCinematic.vue'
import { createFxPlayer, fxDuration } from '../../src/ui/fx/skillFx.js'
import { previewSfx } from '../../src/ui/audio/sfx.js'

const get = (id) => document.getElementById(id)
const { monsters, images, heroes, cinematicImages } = JSON.parse(get('data').textContent)
const grid = get('grid')
const modal = document.querySelector('dialog')
const scene = get('scene')
const ctx = scene.getContext('2d')
const fx = createFxPlayer(get('fx'))
const forms = get('forms')
const skills = get('skills')
const sheets = new Map()
const cards = new Map()
let filter = 'all'
let results = []
let current
let skillIndex = 0
let sound = true
let stopSound
let motion
let auto
let timer

// Cadre une fois les bandes entières, sans modifier l'ancrage en cours de geste.
async function decode([path, src]) {
  const img = new Image()
  img.src = src
  await img.decode()
  const size = img.naturalHeight
  const frames = img.naturalWidth / size
  if (!Number.isInteger(frames)) throw Error(path)
  const tmp = document.createElement('canvas')
  tmp.width = img.naturalWidth
  tmp.height = size
  const g = tmp.getContext('2d')
  g.drawImage(img, 0, 0)
  const rgba = g.getImageData(0, 0, tmp.width, size).data
  let left = size,
    right = 0,
    top = size,
    bottom = 0
  for (let n = 0; n < rgba.length / 4; n++) {
    if (rgba[n * 4 + 3] < 80) continue
    const y = Math.floor(n / tmp.width)
    left = Math.min(left, n % size)
    right = Math.max(right, (n % size) + 1)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y + 1)
  }
  sheets.set(path, {
    img,
    size,
    frames,
    cx: (right + left) / 2,
    bottom,
    w: right - left,
    h: bottom - top,
  })
}

function paint(g, strip, frame, x, y, scale, flip, filter, base = strip) {
  g.save()
  g.imageSmoothingEnabled = false
  if (filter) g.filter = filter
  g.translate(x, y)
  if (flip) g.scale(-1, 1)
  const side = Math.round(base.size * scale)
  g.drawImage(
    strip.img,
    (frame % strip.frames) * strip.size,
    0,
    strip.size,
    strip.size,
    -Math.round(base.cx * scale),
    -Math.round(base.bottom * scale),
    side,
    side,
  )
  g.restore()
}

function makeCard(m) {
  const button = document.createElement('button')
  button.className = m.boss ? 'card boss' : 'card'
  button.dataset.monster = m.id
  button.setAttribute('aria-haspopup', 'dialog')
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 110
  const g = canvas.getContext('2d')
  const strip = sheets.get(m.idle)
  const scale = Math.min(120 / strip.w, (m.boss ? 97 : 84) / strip.h)
  const title = document.createElement('strong')
  title.textContent = m.name
  const meta = document.createElement('span')
  meta.textContent =
    (m.boss ? 'Boss · ' : '') +
    m.skills.length +
    (m.skills.length === 1 ? ' compétence' : ' compétences')
  button.append(canvas, title, meta)
  button.onclick = () => show(m)
  const draw = (frame) => {
    g.clearRect(0, 0, 128, 110)
    g.fillStyle = '#090c18aa'
    g.fillRect(32, 99, 64, 4)
    g.fillRect(41, 103, 46, 2)
    paint(g, strip, frame, 64, 101, scale, false, m.filter)
  }
  draw(0)
  cards.set(m, { button, draw })
}

const normalize = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('’', "'")
function populate() {
  const q = normalize(get('search').value.trim())
  results = monsters.filter((m) => {
    if (
      (filter === 'boss' && !m.boss) ||
      (filter === 'normal' && m.boss) ||
      (filter === 'zone' && !m.trial)
    )
      return false
    return [m.name, m.normal.name, ...m.skills.map((s) => s.name)].some((t) =>
      normalize(t).includes(q),
    )
  })
  grid.replaceChildren(...results.map((m) => cards.get(m).button))
  get('empty').hidden = results.length !== 0
  const total = results.reduce((sum, m) => sum + m.skills.length, 0)
  get('summary').textContent =
    results.length +
    (results.length === 1 ? ' monstre' : ' monstres') +
    ' · ' +
    total +
    (total === 1 ? ' compétence' : ' compétences')
  for (const b of document.querySelectorAll('[data-filter]'))
    b.setAttribute('aria-pressed', b.dataset.filter === filter)
}

// Crypte en pixels, peinte une fois derrière les deux combattants.
function crypt() {
  const c = document.createElement('canvas')
  c.width = scene.width
  c.height = scene.height
  const g = c.getContext('2d')
  function rect(color, x, y, w, h) {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  rect('#090e1b', 0, 0, 240, 100)
  for (let j = 0; j < 10; j++) {
    for (let i = 0; i < 17; i++) {
      const x = i * 16 - 8 * (j % 2)
      rect(['#182034', '#161e30', '#141c2c'][(j + i * i) % 3], x, j * 8, 15, 7)
      rect('#212c40', x, j * 8, 14, 1)
    }
  }
  for (const x of [2, 86, 170]) {
    for (let d = 0; d < 2; d++) {
      const r = 32 - d * 5
      for (let j = 0; j <= r; j++) {
        const a = Math.round(Math.sqrt(r * r - j * j))
        rect(d ? '#0c111f' : '#283348', x + 34 - a, 36 - j, 2 * a + 1, 48 + j)
      }
    }
    for (let j = 0; j < 7; j++) {
      rect('#131b2b', x + 9 + j * 3, 40 + j * 2, 51 - j * 6, 1)
      rect('#080c17', x + 12 + j * 7, 33, 2, 47)
    }
  }
  for (const x of [78, 162]) {
    rect('#0b1120', x - 6, 0, 13, 80)
    for (let j = 0; j < 9; j++) {
      rect('#253146', x - 5, j * 9, 11, 8)
      rect('#344156', x - 4, j * 9, 2, 8)
    }
    for (const y of [0, 30, 72]) {
      rect('#101524', x - 9, y, 19, 7)
      rect('#40475b', x - 8, y + 1, 17, 3)
    }
    const glow = g.createRadialGradient(x, 32, 1, x, 32, 32)
    glow.addColorStop(0, '#ffb9469c')
    glow.addColorStop(1, '#ff813500')
    rect(glow, x - 32, 0, 64, 64)
    rect('#140f19', x - 2, 34, 5, 12)
    rect('#b26e39', x - 4, 35, 9, 2)
  }
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 11; i++) {
      const x = i * 25 - (j % 2) * 13
      rect(['#293145', '#242b3d', '#232c3d'][(i + j * 2) % 3], x, 78 + j * 6, 24, 5)
      rect('#394356', x, 78 + j * 6, 24, 1)
      rect('#191e2f', x + 6, 80 + j * 6, 4, 1)
    }
  }
  return c
}
const backdrop = crypt()
function drawStage(now) {
  ctx.drawImage(backdrop, 0, 0)
  for (const x of [78, 162]) {
    const f = Math.floor(now / 140 + x) % 3
    ctx.fillStyle = '#fe812c'
    ctx.fillRect(x - 2, 27 + f, 5, 8 - f)
    ctx.fillRect(x - 1 + f, 25 + f, 1, 6)
    ctx.fillStyle = '#fff4a8'
    ctx.fillRect(x - 1, 31 - f, 3, 4 + f)
  }
  const elapsed = motion ? now - motion.start : Infinity
  const idle = sheets.get(current.forms?.[forms.selectedIndex] ?? current.idle)
  const frame = Math.floor(now / 170)
  const active = elapsed >= 0 && elapsed < 800
  const phase = current.forms ? forms.selectedIndex : 0
  const height =
    current.id === 'boss_cerberus'
      ? 68 + phase * 4
      : current.id === 'crystal_golem'
        ? 59
        : current.boss
          ? 61
          : 46
  const base = sheets.get(current.idle)
  const scale = Math.min(height / base.h, (current.boss ? 100 : 84) / base.w)
  const poses = current.phaseActions?.[phase] ?? current
  const strip = active ? sheets.get(poses[motion.skill.stance]) : idle
  const targets = current.trial && motion?.skill.id === current.trial ? [60, 22, 100] : [50]
  const hitFrame = motion ? Math.floor((elapsed - motion.impact) / 62) : -1
  ctx.fillStyle = '#060b16cc'
  ctx.fillRect(152, 82, 60, 4)
  for (const [index, x] of targets.entries()) {
    const hero = heroes[index]
    const heroIdle = sheets.get(hero.idle)
    const hit = sheets.get(hero.hit)
    const reacts = hitFrame >= 0 && hitFrame < hit.frames
    ctx.fillRect(x - 14, 82, 28, 4)
    paint(
      ctx,
      reacts ? hit : heroIdle,
      reacts ? hitFrame : frame,
      x,
      84,
      Math.min(44 / heroIdle.h, (targets.length > 1 ? 34 : 50) / heroIdle.w),
      false,
      null,
      heroIdle,
    )
  }
  paint(
    ctx,
    strip,
    active && strip !== idle ? Math.floor(elapsed / 80) : frame,
    182,
    84,
    scale,
    true,
    current.filter,
    base,
  )
  return { h: idle.h * scale, w: idle.w * scale, targets }
}

function silence() {
  stopSound?.()
  stopSound = null
}
function reset() {
  clearTimeout(timer)
  auto = false
  get('all').textContent = 'Tout jouer'
  motion = null
  silence()
  fx.clear()
}
function play(i, sequence = false) {
  reset()
  skillIndex = i
  get('again').disabled = false
  const skill = current.skills[i] ?? current.normal
  // La vague de roche atteint le héros après le dernier pic. Les sorts
  // défensifs et les soins ne le font jamais reculer.
  const impact =
    skill.aim === 'self'
      ? Infinity
      : skill.fx === 'iceSlam'
        ? 580
        : skill.fx === 'hailstorm'
          ? 250
          : skill.fx
            ? fxDuration(skill.fx) * 0.53
            : 395
  motion = { skill, impact, start: performance.now() }
  for (const button of skills.children)
    button.classList.toggle('chosen', button.dataset.skill === skill.id)
  const dims = drawStage(motion.start)
  const scale = scene.getBoundingClientRect().width / scene.width
  const box = (x, w, h) => ({
    x: (x - w / 2) * scale,
    y: (84 - h) * scale,
    w: w * scale,
    h: h * scale,
  })
  const from = box(182, dims.w, dims.h)
  const targets = dims.targets.map((x) => box(x, dims.targets.length > 1 ? 32 : 40, 44))
  if (sound) {
    stopSound = previewSfx(skill.sound)
    if (!stopSound) {
      sound = false
      get('sound').textContent = 'Muet'
      get('sound').setAttribute('aria-pressed', false)
    }
  }
  if (skill.fx) fx.play(skill.fx, { from, dir: -1, to: skill.aim === 'self' ? [from] : targets })
  if (sequence) {
    auto = true
    get('all').textContent = 'Arrêter'
    const button = skills.children[i]
    if (
      button.offsetTop < skills.scrollTop ||
      button.offsetTop + button.offsetHeight > skills.scrollTop + skills.clientHeight
    ) {
      skills.scrollTop = button.offsetTop
    }
    timer = setTimeout(
      () => {
        if (i < current.skills.length) play(i + 1, true)
        else reset()
      },
      Math.max(fxDuration(skill.fx), 800) + 360,
    )
  }
}
function show(m) {
  reset()
  current = m
  skillIndex = 0
  get('name').textContent = m.name
  get('index').textContent = results.indexOf(m) + 1 + ' / ' + results.length
  get('rule').hidden = !m.rule
  get('rule').textContent = m.rule ? '✦ Zone · ' + m.rule : ''
  get('awaken').hidden = m.id !== 'boss_cerberus'
  forms.hidden = !m.forms
  forms.replaceChildren(...(m.phases ?? []).map((name) => new Option(name)))
  skills.replaceChildren(
    ...[...m.skills, m.normal].map((skill, i) => {
      const b = document.createElement('button')
      b.dataset.skill = skill.id
      b.textContent = skill.name
      if (m.trial === skill.id) b.classList.add('trial')
      const q = normalize(get('search').value.trim())
      if (q && normalize(skill.name).includes(q)) b.classList.add('match')
      b.onclick = () => play(i)
      return b
    }),
  )
  get('again').disabled = true
  if (!modal.open) {
    modal.showModal()
    cancelAnimationFrame(animation)
    animation = requestAnimationFrame(animate)
  }
  modal.scrollTop = skills.scrollTop = 0
  drawStage(performance.now())
}
function move(delta) {
  show(results[(results.indexOf(current) + delta + results.length) % results.length])
}
let animation
let lastDraw = 0
function animate(now) {
  if (!modal.open) return
  if (get('movie').childElementCount) {
    animation = requestAnimationFrame(animate)
    return
  }
  const acting = motion && now - motion.start < Math.max(800, fxDuration(motion.skill.fx))
  if (now - lastDraw >= (acting ? 30 : 80)) {
    drawStage(now)
    lastDraw = now
  }
  animation = requestAnimationFrame(animate)
}

function previewPhase(phase) {
  reset()
  forms.selectedIndex = phase
  const holder = get('movie')
  const focus = document.activeElement
  const controls = [...modal.children].filter((el) => el !== holder)
  for (const el of controls) el.inert = true
  function done() {
    app.unmount()
    for (const el of controls) el.inert = false
    focus?.focus({ preventScroll: true })
  }
  const scene = {
    phase,
    of: 3,
    panels: phase === 2 ? 3 : 1,
    name: current.name,
    title: current.phases[phase],
    awakening: true,
    images: cinematicImages,
    sound,
    text: current.transitions[phase],
    closeUp: { src: cinematicImages.mask, w: 96, h: 72, eyes: 34 },
    roar: { src: images[current.forms[phase]], w: 64, h: 64, ground: 48 },
    wounded: { src: images[current.forms[phase - 1]], w: 64, h: 64, ground: 48 },
  }
  const app = createApp(BossCinematic, { scene, onDone: done, onSkip: done })
  app.mount(holder)
}

async function start() {
  get('wake2').onclick = () => previewPhase(1)
  get('wake3').onclick = () => previewPhase(2)
  await Promise.all(Object.entries(images).map(decode))
  monsters.forEach(makeCard)
  get('search').oninput = populate
  for (const button of document.querySelectorAll('[data-filter]')) {
    button.onclick = () => {
      filter = button.dataset.filter
      populate()
    }
  }
  populate()
  get('prev').onclick = () => move(-1)
  get('next').onclick = () => move(1)
  get('close').onclick = () => modal.close()
  get('again').onclick = () => play(skillIndex)
  get('all').onclick = () => (auto ? reset() : play(0, true))
  forms.onchange = reset
  get('sound').onclick = () => {
    sound = !sound
    if (!sound) silence()
    get('sound').textContent = sound ? 'Son ✓' : 'Muet'
    get('sound').setAttribute('aria-pressed', sound)
  }
  modal.onclose = () => {
    if (!modal.open) reset()
  }
  modal.onclick = (event) => {
    const r = modal.getBoundingClientRect()
    if (
      event.target === modal &&
      (event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom)
    )
      modal.close()
  }
  modal.onkeydown = (event) => {
    if (get('movie').childElementCount || event.target === forms) return
    if (event.key === 'ArrowLeft') move(-1)
    if (event.key === 'ArrowRight') move(1)
    if (/^[1-9]$/.test(event.key) && +event.key <= current.skills.length + 1) play(+event.key - 1)
  }
  let frame = 0
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setInterval(() => {
      if (modal.open || document.hidden) return
      frame++
      for (const m of results) {
        const { button, draw } = cards.get(m)
        const r = button.getBoundingClientRect()
        if (r.bottom > 0 && r.top < innerHeight) draw(frame)
      }
    }, 180)
  }
  const initial = monsters.find((m) => m.id === location.hash.slice(1))
  if (initial) show(initial)
}
start().catch((error) => {
  get('summary').textContent = 'Impossible de charger le bestiaire.'
  console.error(error)
})
