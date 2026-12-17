import { HERO_SPRITE_FRAMES } from '../../game/data/heroSprites'
import { normalizeWeaponType } from '../../game/data/weapons'
import { RARITY_RANKING } from '../../game/data/constants'

// Les noms des anciennes pièces sont conservés dans les sauvegardes. Une hache
// d'avant les types d'armes se reconnaît avec la même règle que dans l'inventaire.
const rank = item => item ? Math.max(0, RARITY_RANKING.indexOf(item.rarity)) : -1

export function warriorLook(equipment, banner = 0) {
  const { weapon, armor, trinket } = equipment ?? {}
  const type = weapon && normalizeWeaponType({ ...weapon }).weaponType
  const grade = rank(armor)
  const family = !armor ? 0 : grade >= 4 ? 3 : grade >= 2 ? 2 : 1
  // Cuir, acier et armure de parade. Le matériau peut aussi être explicite.
  const suit = grade === 6 ? 3 : /cuir\b|écorce/i.test(armor?.name) ? 1
    : /cristal|ombre/i.test(armor?.name) ? 3 : /plastron|nervur/i.test(armor?.name) ? 2 : family
  return { banner, weapon: weapon ? (type === 'axe' ? 'axe' : 'sword') : null, blade: rank(weapon), suit, grade, jewel: rank(trinket) }
}

const black = 0x170f20
const gold = 0xf6b64d
const light = 0xffefad
const white = 0xfffafa
const skin = 0xffcd93
const steel = 0xe9f3ff
const gems = [0xe8edff, 0x8bee84, 0x50caff, 0xd381ff, 0xffc749, 0xff519c, 0xff5322]
// Ombre, ton moyen, lumière, tissu, revers et galon
const suits = [
  [0x423243, 0x88564a, 0xd19361, 0xc53537, 0x6a202d, 0xffbc66],
  [0x4c2631, 0x9f4e2c, 0xe99847, 0x26b998, 0x125552, 0xffcf70],
  [0x2a3051, 0x677ca1, 0xb9dbef, 0x397bf5, 0x203979, 0xe2faff],
  [0x312341, 0xab5e31, 0xffcb62, 0xbc2a54, 0x611539, 0xffed96],
]
const banners = [null, [0x1de1b6, 0x106654], [0xbb76ff, 0x531d84], [0xffda49, 0x955117]]
const infernal = [0x25172e, 0x4c3956, 0x967893, 0xff5221, 0x8d1d1c, 0xffac37]

// Pieds en 47, axe du corps en 31. Épaule, poignet et angle de l'arme
// avancent ensemble, y compris au moment du recul et pendant la chute.
const swing = [
  [-1,0,1,-3,115], [-2,-1,-2,-6,139], [-3,-1,-2,-7,154],
  [3,1,8,0,13], [4,1,8,4,-32], [3,1,7,5,-24], [1,0,6,5,21], [0,0,6,5,63],
]
const recoil = [[-3,0,3,3,82], [-4,1,2,4,91], [-2,1,4,6,74], [0,0,6,5,63]]
function pose(action, i) {
  const front = ['map-idle','map-walk','map-heave'].includes(action)
  const moving = action.startsWith('map-') && action !== 'map-idle'
  const step = moving ? [-1,0,0,1,0,0][i] : 0
  const bob = moving ? [0,1,0,0,1,0][i] : [0,1,1,0][i % 4]
  const effort = ['map-push','map-pull','map-heave'].includes(action)
  let frame = [0,bob,front ? 8 + step : 7,5 + step,front ? 66 - step * 6 : 58]
  if (action === 'attack') frame = swing[i]
  if (action === 'hit') frame = recoil[i]
  if (action === 'cast') {
    const lift = [0,1,2,3,3,2,1,0][i]
    frame = [0,lift > 1 ? -1 : 0,6 - lift,5 - 4 * lift,63 + lift * 10]
  }
  if (effort) {
    const push = action === 'map-push'
    const lean = front ? 0 : (push ? 3 : -3) + step
    frame = [lean,bob + 2,front ? 6 : 12 - lean,front ? 4 : 1,0]
  }
  if (action === 'death') frame = [-2,i >= 2 && i < 5 ? 4 : 0,4,5,45]
  const [dx,dy,reach,rise,angle] = frame
  const x = 31 + dx
  const y = 30 + dy
  return { x, y, front, step, effort, angle, hand: [x + reach, y + rise], i, action }
}

// Calques de pixels. La couleur de l'aura suit les pixels de la pièce visible,
// sans teinter la peau, le bijou ni les pièces d'une autre rareté.
function surface() {
  const pixels = new Uint32Array(4096)
  const glow = new Uint8Array(4096)
  let aura = 0
  function dot(x, y, color) {
    x = Math.round(x)
    y = Math.round(y)
    if (x < 0 || x >= 64 || y < 0 || y >= 64) return
    const n = y * 64 + x
    pixels[n] = color
    glow[n] = aura
  }
  function rect(x,y,w,h,color) {
    for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) dot(x+k,y+j,color)
  }
  function line(x,y,u,v,color,width = 1) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(u-x),Math.abs(v-y))))
    const d = Math.floor(width / 2)
    for (let n = 0; n <= steps; n++) rect(x-d+(u-x)*n/steps,y-d+(v-y)*n/steps,width,width,color)
  }
  function shine(x,y,color) {
    line(x-1,y,x+1,y,color)
    line(x,y-2,x,y+2,color)
    dot(x,y,white)
  }
  return { pixels, glow, dot, line, rect, shine, aura: value => { aura = value >= 4 ? value : 0 } }
}

function helmet(g, p, look, palette) {
  const { dot, rect, line } = g
  const { x, front, i } = p
  const y = p.y-7
  const { suit, grade } = look
  const [shadow,mid,bright,cloth,fold,edge] = palette
  const accent = grade >= 1 ? gems[grade] : edge
  const visor = suit >= 2
  const metal = !suit ? 0x8e9bb1 : mid
  const rim = !suit ? steel : bright
  // Plumet en crin, puis à ailettes sur la grande armure.
  const sway = i % 4 < 2 ? 0 : 1
  if (suit !== 1) {
    const tail = front ? -3 : -8
    line(x,y-5,x-2,y-9,fold,3)
    line(x-2,y-9,x+tail,y-6+sway,cloth,3)
    line(x-2,y-10,x+tail,y-7+sway,look.banner || grade === 6 ? light : 0xff8065)
    rect(x-1,y-8,3,3,edge)
  }
  rect(x-4,y-5,9,10,shadow)
  rect(x-5,y-3,11,7,metal)
  rect(x-3,y-6,7,6,metal)
  rect(x-4,y-4,9,3,rim)
  line(x-2,y-5,x+1,y-5,edge)
  const face = front ? x : x+2
  rect(face-3,y-1,7,5,visor ? black : skin)
  rect(face-2,y+4,5,1,visor ? shadow : 0xca754d)
  if (front) rect(face-2,y,1,2,visor ? accent : black)
  rect(face+2,y,1,2,visor ? accent : black)
  if (visor) {
    rect(face-3,y+2,7,2,metal)
    for (const n of [-2,0,2]) rect(face+n,y+2,1,2,shadow)
    rect(face,y-1,1,4,rim)
  } else {
    rect(face-1,y+3,2,1,0xa65847)
    if (!front) dot(x+6,y+1,skin)
  }
  for (const d of front ? [-1,1] : [-1]) {
    const a = x+d*5
    rect(a-1,y-2,3,7,shadow)
    rect(a-1,y-2,2,6,metal)
    rect(a-1,y-1,2,2,edge)
    if (suit === 3) {
      for (let j = 0; j < 3; j++) {
        const end = a+d*(4-j)
        line(a,y+1-j,end,y-2-j*3,mid,2)
        line(a,y-j,end,y-3-j*3,edge)
      }
    }
  }
  rect(x-5,y-2,front ? 11 : 12,1,shadow)
  rect(x-4,y-3,front ? 9 : 11,1,edge)
  rect(face-1,y-5,3,4,metal)
  rect(face,y-5,1,4,rim)
  if (suit) {
    rect(face-1,y-4,3,3,shadow)
    dot(face,y-3,accent)
    dot(face,y-4,light)
  }
  if (grade >= 3 && i % 4 === 1) g.shine(x-4,y-4,light)
}

// L'axe du manche part de la paume. Chaque rangée de la lame est tracée
// perpendiculairement à cet axe, pour que le tranchant pivote avec le poignet.
function weapon(g, look, x, y, angle, i) {
  if (!look.weapon) return
  const { blade } = look
  const axe = look.weapon === 'axe'
  const color = blade > 0 ? gems[blade] : steel
  const hot = blade === 6
  const edge = hot ? 0xffc33f : white
  const mid = hot ? 0x4f354b : 0x89a1be
  const trim = blade >= 3 ? color : gold
  const rad = angle * Math.PI / 180
  const a = Math.cos(rad)
  const b = Math.sin(rad)
  const spot = (h,w) => [x + a*h + b*w, y - b*h + a*w]
  const stroke = (h,w,j,v,c,n) => g.line(...spot(h,w),...spot(j,v),c,n)
  g.aura(blade)
  stroke(-3,0,axe ? 15 : 4,0,0x793725,2)
  stroke(-2,0,axe ? 14 : 4,0,0xdb8953)
  stroke(-3,-1,-3,1,trim)
  if (axe) {
    // Fer en croissant, contrepoids et clou central.
    for (let h = 7; h <= 16; h++) {
      const d = Math.abs(h-12)
      const w = 6 - Math.floor(d*d / 10)
      const start = d < 3 ? 0 : d-1
      stroke(h,start,h,w,mid)
      stroke(h,w-1,h,w,color)
      g.dot(...spot(h,w),edge)
    }
    stroke(11,-3,13,-3,mid,3)
    stroke(10,-1,14,-1,trim,2)
    stroke(12,-3,12,4,color)
    stroke(11,0,13,0,black,2)
    g.dot(...spot(12,0),light)
    stroke(15,0,16,0,trim)
  } else {
    stroke(3,0,15,0,mid,3)
    stroke(3,-1,15,-1,edge)
    stroke(3,0,16,0,color)
    stroke(15,0,17,0,edge)
    stroke(2,-3,2,3,trim,2)
    stroke(3,-3,3,3,light)
    for (const n of [-1,1]) stroke(2,n*3,4,n*4,trim)
    stroke(2,0,3,0,black,2)
    g.dot(...spot(3,0),color)
    if (blade >= 2) for (const h of [6,8,10]) g.dot(...spot(h,0),mid)
  }
  if (blade >= 3 && i % 4 === 2) g.shine(...spot(axe ? 12 : 14,axe ? 6 : -1),edge)
  g.aura(0)
}

function warrior(g, p, look) {
  const { x, y, front, step, effort, angle, hand, i, action } = p
  const { dot, rect, line } = g
  const { suit, grade, jewel } = look
  const base = grade === 6 ? infernal : suits[suit]
  const banner = banners[look.banner]
  const palette = banner ? [base[0], base[1], base[2], ...banner, base[5]] : base
  const [shadow,mid,bright,cloth,fold,edge] = palette
  const stride = action === 'attack' && i >= 3 && i <= 5 ? 2 : 0
  g.aura(grade)
  // Cape, revers et bouclier dans le dos.
  const wind = i % 4 < 2 ? 0 : 1
  const hem = suit === 3 ? 14 : 11
  for (let j = 0; j < hem; j++) {
    const left = x-5-Math.floor(j/4)-wind-stride
    rect(left,y+j,front ? 12+Math.floor(j/2) : 6+stride,j === hem-1 ? 2 : 1,fold)
    rect(left+1,y+j,2,1,j === hem-1 ? edge : cloth)
  }
  if (!front) {
    rect(x-8,y,5,10,shadow)
    rect(x-9,y+1,5,7,suit ? bright : 0x8c8290)
    rect(x-8,y+2,3,5,fold)
    dot(x-7,y+4,edge)
  }
  // Il range son arme en travers du dos pour pousser ou tirer des deux mains.
  if (effort) weapon(g, look, x-4,y+7,126,i)
  for (const d of [-1,1]) {
    const foot = 31 + d*(3+stride) + (front ? 0 : 1)
    const floor = 47 - (step === d ? 2 : 0)
    const leg = x+2*d
    line(leg,y+7,foot,floor-1,black,5)
    line(leg,y+7,foot,floor-1,shadow,3)
    rect(foot-1,floor-2,3,3,0x492c31)
    rect(foot-1+(front && d < 0 ? -1 : 0),floor-1,4,2,suit >= 2 ? mid : 0x794435)
    rect(foot-1,floor-3,3,1,suit ? bright : 0xc07b4a)
    if (suit >= 2) rect(foot-1,floor-5,3,2,mid)
  }
  g.aura(grade)
  // Surcot, cuirasse et ceinture.
  rect(x-5,y,11,7,shadow)
  rect(x-4,y,9,7,mid)
  rect(x-3,y+1,6,2,bright)
  const axis = x + (front ? 0 : 2)
  rect(axis-1,y,3,11,cloth)
  if (suit === 1) {
    line(x-4,y+1,x+3,y+7,shadow,2)
    line(x-4,y,x+3,y+6,bright)
  } else if (suit >= 2) {
    for (const d of [-1,1]) line(axis+4*d,y+1,axis,y+4,edge)
    rect(axis-1,y+10,3,1,edge)
    dot(axis,y+11,cloth)
  }
  rect(x-5,y+6,11,2,0x402339)
  rect(axis-1,y+6,3,2,gold)
  dot(axis,y+6,light)
  rect(x-5,y-2,11,2,fold)
  rect(x-4,y-2,9,1,cloth)
  helmet(g,p,look,palette)
  if (!effort) weapon(g,look,...hand,angle,i)
  // Les poignets recouvrent le manche, puis les épaulières couvrent les bras.
  for (const d of front ? [-1,1] : [1]) {
    const shoulder = x + (front ? 5*d : -2)
    const [hx,hy] = d === 1 ? hand : [x-7,y+5-step]
    const elbow = Math.round((shoulder+hx)/2)
    const ey = Math.round((y+hy)/2)+1
    g.aura(grade)
    line(shoulder,y+1,elbow,ey,shadow,4)
    line(elbow,ey,hx,hy,shadow,4)
    line(elbow,ey,hx,hy,mid,2)
    rect(shoulder-2,y-1,5,4,shadow)
    rect(shoulder-2,y-1,5,3,mid)
    rect(shoulder-1,y-1,3,1,bright)
    if (suit >= 2) {
      rect(shoulder-3,y+1,7,2,mid)
      rect(shoulder-3,y+2,7,1,edge)
      rect(shoulder-2,y,4,1,bright)
      if (suit === 3) {
        line(shoulder+d,y,shoulder+d*3,y-3,bright,2)
        dot(shoulder+d*3,y-3,edge)
        dot(shoulder,y+1,gems[grade])
      }
    }
    rect(hx-2,hy-1,4,4,black)
    rect(hx-1,hy-1,3,3,suit ? mid : skin)
    rect(hx-1,hy-1,3,1,suit ? bright : 0xffead1)
  }
  g.aura(0)
  // De profil le bras cache le torse. Le fermoir se lit alors sur l'épaulette.
  if (jewel >= 0) {
    const cx = front ? axis : x-2
    const cy = front ? y+3 : y+1
    rect(cx-1,cy-1,3,3,black)
    dot(cx,cy-1,white)
    rect(cx-1,cy,3,1,gems[jewel])
    dot(cx,cy+1,gems[jewel])
    if (i % 4 === 0) g.shine(cx,cy,gems[jewel])
  }
}

function effects(g, p) {
  const { i, action, x, y } = p
  if (action === 'attack' && (i === 3 || i === 4)) {
    const start = i === 3 ? -1.65 : -.48
    for (let j = 0; j <= 50; j++) {
      const angle = start + (i === 3 ? 1.99 : 1.37) * j/50
      const w = Math.round(Math.sin(Math.PI*j/50)*3)
      for (let k = 0; k <= w; k++) {
        const radius = 23 - k
        g.dot(x+Math.cos(angle)*radius,y+Math.sin(angle)*radius,k ? gold : white)
      }
    }
  }
  if (action === 'cast' && i > 0 && i < 7) {
    for (let n = 0; n < 8; n++) {
      const a = i*.5 + n*Math.PI/4
      g.shine(x+14*Math.cos(a),y+9-i*3+5*Math.sin(a),gold)
    }
  }
  if (action === 'hit' && i < 2) {
    for (const j of [-1,0,1]) g.line(x+10,y+j*4,x+14+i*2,y+7*j,light)
  }
}

// Bordure d'un pixel, lumière derrière le contour, puis rotation de la chute.
function finish(g, p, rgba, width) {
  const { pixels, glow } = g
  const { action, i } = p
  const down = action === 'death'
  const angle = down ? [0,0,0,26,56,90,90,90][i] * Math.PI / 180 : 0
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)
  const offsetX = down ? [0,0,0,0,4,10,10,10][i] : 0
  const flash = (action === 'hit' || down) && !i
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const u = angle ? Math.round(31 + (x-31-offsetX)*cos - (y-47)*sin) : x
      const v = angle ? Math.round(47 + (x-31-offsetX)*sin + (y-47)*cos) : y
      if (u < 1 || v < 1 || u >= 63 || v >= 63) continue
      const n = v*64+u
      let color = pixels[n]
      let alpha = 255
      if (!color) {
        if (pixels[n-1] || pixels[n+1] || pixels[n-64] || pixels[n+64]) color = black
        else {
          const aura = glow[n-2] || glow[n+2] || glow[n-128] || glow[n+128]
          if (!aura) continue
          const ember = (u*5 + v + i*3) % 7
          color = aura === 6 && ember <= 1 ? 0xffb52b : gems[aura]
          alpha = aura === 6 ? 150 + 15*ember : 65 + 12*ember
        }
      }
      const offset = (y*width+i*64+x)*4
      for (let channel = 0; channel < 3; channel++) {
        const value = (color >> (16-8*channel)) & 255
        rgba[offset+channel] = flash ? 152 + value*.4 : value
      }
      rgba[offset+3] = alpha
    }
  }
}

export function warriorStrip(look, action) {
  const count = HERO_SPRITE_FRAMES[action]
  const width = count*64
  const rgba = new Uint8ClampedArray(width*64*4)
  for (let i = 0; i < count; i++) {
    const g = surface()
    const frame = pose(action,i)
    warrior(g,frame,look)
    effects(g,frame)
    finish(g,frame,rgba,width)
  }
  return { width, height: 64, rgba }
}
