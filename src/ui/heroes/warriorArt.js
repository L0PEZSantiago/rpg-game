import { HERO_SPRITE_FRAMES } from '../../game/data/heroSprites'
import { CLASS_WEAPON_TYPES } from '../../game/data/weapons'
import { GEAR_BY_ID, migrateGear, selectGear } from '../../game/data/gear'
import { RARITY_RANKING } from '../../game/data/constants'
import { HEADS } from './heads'
import { armorDrawing, cutFor, jewelFor, paint, weaponDrawing } from './gearArt'

// En affichage, ne jamais écrire dans une partie ou dans l'objet d'un allié.
function modelOf(item,slot) {
  if (!item) return null
  const model = GEAR_BY_ID[item.gearId]
  if (model?.slot === slot) return model
  const copy = migrateGear({ kind:'equipment', rarity:'common', ...item, slot }, {})
  return GEAR_BY_ID[copy.gearId] ?? selectGear(copy.weaponType ?? slot,copy.rarity,0)
}

export function heroLook(classId, equipment, banner = 0) {
  const outfit = equipment ?? {}
  const armor = modelOf(outfit.armor,'armor')
  const trinket = modelOf(outfit.trinket,'trinket')
  const held = modelOf(outfit.weapon,'weapon')
  const weaponModel = CLASS_WEAPON_TYPES[classId]?.includes(held?.weaponType) ? held : null
  const grade = RARITY_RANKING.indexOf(armor?.rarity)
  const suit = !armor ? 0 : ['Tissu','Robe','Cuir','Fourrure','Bandelettes'].includes(armor.material) ? 1 : grade>=4 ? 3 : 2
  return { classId, banner, armor, trinket, weaponModel, weapon:weaponModel?.type ?? null,
    blade: RARITY_RANKING.indexOf(weaponModel?.rarity), suit, grade, jewel:RARITY_RANKING.indexOf(trinket?.rarity) }
}

export const warriorLook = (equipment, banner) => heroLook('warrior', equipment, banner)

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

// Pieds en 47, axe du corps en 31. Épaule, poignet et angle de l'arme
// avancent ensemble, y compris au moment du recul et pendant la chute.
const swing = [
  [-1,0,1,-3,115], [-2,-1,-2,-6,139], [-3,-1,-2,-7,154],
  [3,1,8,0,13], [4,1,8,4,-32], [3,1,7,5,-24], [1,0,6,5,21], [0,0,6,5,63],
]
const recoil = [[-3,0,3,3,82], [-4,1,2,4,91], [-2,1,4,6,74], [0,0,6,5,63]]
function pose(action, i, look) {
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
  if(['idle','map-idle','map-walk'].includes(action)) {
    if(['axe','mace','sickle'].includes(look.weapon))frame[2]+=3
  }
  if (action === 'death') frame = [-2,i >= 2 && i < 5 ? 4 : 0,4,5,45]
  if (!effort && !['death','hit'].includes(action)) {
    const strike=action==='attack'
    if (look.weapon==='bow') {
      const draw=strike?[0,1,3,5,5,2,1,0][i]:0
      frame=[-Math.floor(draw/2),bob,front?11:11+draw,3-draw,front?82:90]
    } else if (look.weapon==='instrument') {
      const pluck=strike||action==='cast' ? [0,2,5,3,0,-1,0,1][i] : 0
      frame=[0,bob,front?8:11,3-pluck,front?58:62+pluck*3]
    } else if (['staff','scepter'].includes(look.weapon)) {
      const lift=strike||action==='cast' ? [0,2,4,5,5,3,2,0][i] : 0
      frame=[0,bob,front?11:10+lift,2-lift,front?71:69-(strike?lift*10:lift)]
    } else if (action==='cast') {
      frame[2]+=3
      frame[3]=Math.max(-5,frame[3])
    }
  }
  const [dx,dy,reach,rise,angle] = frame
  const x = 31 + dx
  const y = 30 + dy
  return { x, y, front, step, effort, angle, hand: [x + reach, y + rise], i, action }
}

// Calques de pixels. La couleur de l'aura suit les pixels de la pièce visible,
// sans teinter la peau, le bijou ni les pièces d'une autre rareté.
function surface() {
  const pixels = new Uint32Array(4096)
  const glow = new Uint32Array(4096)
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
  return { pixels, glow, dot, line, rect, shine, aura: (value,color) => { aura = value >= 5 ? (value===6?6:color ?? gems[value]) : 0 } }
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

const sheets = new Map()
// On prépare chaque calque indépendant une fois. Au maximum 246 petits dessins.
function layer(model, draw) {
  if (!sheets.has(model.id)) sheets.set(model.id, { ...draw(model), palette: paint(model) })
  return sheets.get(model.id)
}

function face(g, p, look, palette) {
  if (look.classId === 'warrior') return helmet(g,p,look,palette)
  const head = HEADS[look.classId]
  const { rows, colors } = p.front ? head.front : head.side
  g.aura(0)
  for (const [j,row] of rows.entries()) {
    for(let i=0;i<row.length;i++) {
      if(row[i] === '.') continue
      const color = colors[row.charCodeAt(i)-96]
      g.dot(p.x-12+i, p.y-24+j, color)
    }
  }
}

function wear(g,p,look) {
  const { x, y, front, i } = p
  const { armor, grade } = look
  const hero = HEADS[look.classId]
  const caster = ['mage','healer','necromancer','druid'].includes(look.classId)
  const cut = armor && cutFor(armor.design)
  const long = ['robe','hood','shroud','wrap','silk','crown'].includes(cut)
  const art = armor && layer(armor, armorDrawing)
  const seam = art?.palette.trim ?? hero?.trim ?? gold
  const flash = grade === 4 && i%4
  if (long || caster) {
    const bottom = Math.min(46,y+16)
    for (let v=y+7;v<=bottom;v++) {
      const w = 4+Math.floor((v-y-5)/3)
      const main = long ? art.palette.mid : hero.cloth
      const shade = long ? art.palette.dark : hero.cloth2
      g.rect(x-w,v,2*w+1,1,v===bottom?seam:shade)
      if(v<bottom)g.rect(x-w+1,v,w+3,1,main)
      g.dot(x+(front?0:3),v,seam)
    }
  }
  if (!art) return
  const { mid, dark, gem, light } = art.palette
  g.aura(grade,gem)
  for (let j=0;j<14;j++) {
    for(let k=-9;k<=9;k++) {
      const u=24+k*2
      const v=10+j*2
      const col=art.pixels[v*48+u] || art.pixels[v*48+u+1]
      if (!col || (j<3 && Math.abs(k)<4)) continue
      const sheen=flash && k+Math.floor(j/3)===flash*5-9
      g.dot(x+k,y+j-2,sheen?white:col)
    }
  }
  const twin = [-1,1]
  for(const d of twin) {
    const a = x+6*d
    if (['antler','horn','hell','obsidian','crown'].includes(cut)) {
      g.line(a,y,a+4*d,y-4,mid,2)
      g.line(a+4*d,y-4,a+4*d,y-7,seam,2)
      if(cut==='antler')g.line(a+4*d,y-5,a+2*d,y-7,light)
    }
    if (['fur','hound','scale','bone','crystal'].includes(cut)) {
      for(let j=0;j<3;j++)g.line(a+d*j,y-2,a+d*(j+1),y+2+(j%2),j%2?seam:light,2)
    }
    if(cut==='hound') {
      g.rect(a-2,y-3,5,4,dark)
      g.dot(a-1,y-2,gem)
      g.dot(a+1,y-2,gem)
      g.rect(a-1,y,3,2,mid)
    }
    if (grade>=3 && i%4===1)g.shine(a+d*2,y-3,gem)
  }
  // Les pans colorés distinguent les équipiers sans recolorer le métal.
  const stripe = banners[look.banner]
  if(stripe) g.rect(x-4,y+6,3,6,stripe[0])
  if(grade>=5)for(let j=0;j<3;j++){
    const dx = (j%2?1:-1)*(8+((i+j)%3))
    const yy = y+11-((i*3+j*5)%14)
    g.line(x+dx,yy,x+dx,yy-1,gem)
    if(i===j)g.dot(x+dx,yy,white)
  }
}

function weapon(g, look, x, y, angle, i) {
  if (!look.weaponModel) return
  const art = layer(look.weaponModel, weaponDrawing)
  const c=Math.cos(angle*Math.PI/180), s=Math.sin(angle*Math.PI/180)
  const scale = look.weapon==='bow' ? .59 : look.weapon==='dagger' ? .5 : .55
  const { gem }=art.palette
  g.aura(look.blade,gem)
  for(let dy=-21;dy<=21;dy++)for(let dx=-21;dx<=21;dx++) {
    const u=Math.round((look.weapon==='bow'?20:24)+(dx*s+dy*c)/scale)
    const v=Math.round(art.grip-(dx*c-dy*s)/scale)
    if(u<0||u>=48||v<0||v>=48)continue
    let color=art.pixels[v*48+u]
    if(!color)continue
    if(look.blade===4 && Math.abs(v-7-(i%4)*8)<2)color=white
    g.dot(x+dx,y+dy,color)
  }
  if (look.blade>=3) {
    const h=look.weapon==='instrument'?7:look.weapon==='bow'?11:14
    const px=x+c*h, py=y-s*h
    if(i%4===2)g.shine(px,py,white)
    if(look.blade>=5)for(let j=0;j<3;j++){
      const a=i*Math.PI/2+j*2.1
      g.dot(px+Math.cos(a)*4,py+Math.sin(a)*4,gem)
    }
  }
  g.aura(0)
}

function jewel(g,p,model) {
  if(!model)return
  const shape=jewelFor(model.design)
  const {gem,mid,trim}=paint(model)
  const ring=['ring','signet','braid'].includes(shape)
  const x = ring?p.hand[0]-1:p.front?p.x:p.x-2
  const y = ring?p.hand[1]+1:p.front?p.y+3:p.y+1
  g.aura(0)
  g.rect(x-1,y-1,3,3,black)
  if (ring) {
    g.rect(x-1,y,3,1,trim)
    g.dot(x,y-1,gem)
  } else {
    g.rect(x-1,y,3,1,mid)
    g.dot(x,y-1,trim)
    g.dot(x,y,gem)
    g.dot(x,y+1,gem)
    if(['tooth','teeth','diamond','drop','prism'].includes(shape))g.dot(x,y+2,light)
    if(['star','crown','dogs','idol','heart'].includes(shape))for(const d of [-1,1])g.dot(x+d,y-1,trim)
  }
  if (p.i%4===model.design%4)g.shine(x,y,gem)
}

function drawHero(g, p, look) {
  const { x, y, front, step, effort, angle, hand, i, action } = p
  const { dot, rect, line } = g
  const { suit, grade } = look
  const hero = HEADS[look.classId]
  const color = look.armor && layer(look.armor,armorDrawing).palette
  const base = color ? [color.dark,color.mid,color.light,color.gem,color.dark,color.trim]
    : hero ? [hero.cloth2, hero.cloth, hero.trim, hero.cloth, hero.cloth2, hero.trim] : suits[0]
  const banner = banners[look.banner]
  const palette = banner ? [base[0], base[1], base[2], ...banner, base[5]] : base
  const [shadow,mid,bright,cloth,fold,edge] = palette
  const stride = action === 'attack' && i >= 3 && i <= 5 ? 2 : 0
  g.aura(grade,color?.gem)
  // Cape, revers et bouclier dans le dos.
  const wind = i % 4 < 2 ? 0 : 1
  const hem = suit === 3 ? 14 : 11
  for (let j = 0; j < hem; j++) {
    const left = x-5-Math.floor(j/4)-wind-stride
    rect(left,y+j,front ? 12+Math.floor(j/2) : 6+stride,j === hem-1 ? 2 : 1,fold)
    rect(left+1,y+j,2,1,j === hem-1 ? edge : cloth)
  }
  if (look.classId==='archer') {
    for(let j=0;j<3;j++){
      line(x-5-j,y+6,x-6-j,y-6+j,0xb87840,2)
      line(x-6-j,y-5+j,x-7-j,y-7+j,0xff6750,2)
    }
    rect(x-9,y,5,10,0x743c26)
    rect(x-9,y,5,2,gold)
  }
  if (!front && !hero) {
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
  g.aura(grade,color?.gem)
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
  wear(g,p,look)
  face(g,p,look,palette)
  if (!effort) weapon(g,look,...hand,angle,i)
  // Les poignets recouvrent le manche, puis les épaulières couvrent les bras.
  if (look.weapon==='bow' && action==='attack') {
    const reach=[0,1,2,3,6,9,10,0][i]
    const tx=hand[0]+reach
    line(x+1,hand[1],tx,hand[1],steel)
    line(tx-2,hand[1]-1,tx,hand[1],gold)
    line(tx-2,hand[1]+1,tx,hand[1],gold)
  }
  for (const d of front ? [-1,1] : [1]) {
    const shoulder = x + (front ? 5*d : -2)
    const [hx,hy] = d === 1 ? hand : [x-7,y+5-step]
    const elbow = Math.round((shoulder+hx)/2)
    const ey = Math.round((y+hy)/2)+1
    g.aura(grade,color?.gem)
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
    // Les rivets et les ornements restent lisibles même devant le plastron.
    if(look.armor) {
      const n = look.armor.design
      const cut=cutFor(n)
      if(['stud','bastion','rib','quilt','rings'].includes(cut)) {
        dot(shoulder-1,y+1,n===18?gold:bright)
        dot(shoulder+1,y+1,n===18?gold:bright)
      }
      if(['hood','robe','shroud','wrap','silk'].includes(cut)) {
        rect(shoulder-2,y+2,4,3,fold)
        line(shoulder-2,y+4,shoulder+1,y+4,edge)
      }
      if(['horn','hell','obsidian','antler'].includes(cut)) {
        line(shoulder,y,shoulder+d*5,y-4,bright,2)
        line(shoulder+d*5,y-4,shoulder+d*5,y-7,edge,2)
      }
      if(['fur','hound','scale','bone','crystal'].includes(cut)) {
        for(const v of [-1,0,1])line(shoulder+v*2,y,shoulder+v*2+d,y+3+v%2,v===0?bright:edge,2)
      }
      if(n===3 || n===0)line(shoulder-2,y+1,shoulder+1,y-1,0xb47c59)
      if(n===5)line(shoulder-1,y-1,shoulder+1,y+1,shadow)
    }
    rect(hx-2,hy-1,4,4,black)
    rect(hx-1,hy-1,3,3,suit ? mid : hero?.skin ?? skin)
    rect(hx-1,hy-1,3,1,suit ? bright : 0xffead1)
  }
  g.aura(0)
  jewel(g,p,look.trinket)
}

function effects(g, p, look) {
  const { i, action, x, y } = p
  const magical = ['staff','scepter','instrument'].includes(look.weapon)
  if (magical && (action==='attack'||action==='cast') && i>0 && i<7) {
    const tone=layer(look.weaponModel, weaponDrawing).palette.gem
    const px=x+12+i*2
    const py=y-8-i
    if(look.weapon==='instrument'){
      g.line(px,py,px,py-5,tone,2)
      g.line(px,py-5,px+3,py-4,tone)
      g.rect(px-2,py,3,2,tone)
    }else{
      g.shine(px,py,tone)
      g.line(px-5,py+2,px-1,py,tone)
    }
  }
  if (!magical && look.weapon!=='bow' && action === 'attack' && (i === 3 || i === 4)) {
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
          color = aura === 6 && ember <= 1 ? 0xffb52b : aura===6 ? gems[6] : aura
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

export function heroStrip(look, action) {
  const count = HERO_SPRITE_FRAMES[action]
  const width = count*64
  const rgba = new Uint8ClampedArray(width*64*4)
  for (let i = 0; i < count; i++) {
    const g = surface()
    const frame = pose(action,i,look)
    drawHero(g,frame,look)
    effects(g,frame,look)
    finish(g,frame,rgba,width)
  }
  return { width, height: 64, rgba }
}

export const warriorStrip = heroStrip
