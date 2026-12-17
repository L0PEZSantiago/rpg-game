/**
 * Les images de l'exploration, dessinées case par case puis écrites en SVG pixel-art :
 * les outils de la ceinture (un par rang), la bombe, le salpêtre, et ce qu'on pose sur la carte
 * (paroi de salpêtre, tonneau de poudre, bombe dont la mèche crépite), puis les ressources de
 * région : champignons, gemmes, cristal de brume, os anciens, soie royale ; la ration de route et la
 * loupe de sertisseur ; enfin les obstacles
 * (éboulis, ronces, toile, grille, gué, tertre, ponts, galerie obscure, brasero, porte runique,
 * herse de pierre, dalle, rocher lourd), la bourse, et les énigmes de blocs (bloc de pierre, grosse
 * caisse, plaque ronde, plaque lourde, dallage, rune de retour, mur à mécanisme ouvert).
 *
 *   node scripts/gen-explore-assets.mjs      (ou : npm run gen:explore)
 *
 * Sorties : assets/Icons/tools/*.svg, assets/Icons/materials/*.svg, assets/Icons/field/telekinesis.png, assets/sprites/explore/*.svg,
 *           assets/sprites/obstacles/*.svg
 * Ne jamais retoucher ces fichiers à la main : on change le dessin ici, et on relance.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Buffer } from 'node:buffer'
import { deflateSync } from 'node:zlib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUTLINE = '#1a0f08'

/**
 * Écrit un dessin (ou une planche de plusieurs images côte à côte) en SVG.
 *   frames  : une liste de dessins, chacun une liste de lignes de même largeur ('.' = vide)
 *   palette : lettre → couleur
 *   outline : un liseré d'un pixel autour du dessin (false : aucun)
 */
function writeSheet(file, frames, palette, { outline = OUTLINE, scale = 8 } = {}) {
  const pad = outline ? 1 : 0
  const width = Math.max(...frames.flatMap((rows) => rows.map((row) => row.length))) + pad * 2
  const height = Math.max(...frames.map((rows) => rows.length)) + pad * 2
  const rects = []
  frames.forEach((rows, index) => {
    const grid = Array.from({ length: height }, () => new Array(width).fill(null))
    rows.forEach((row, y) => {
      ;[...row].forEach((letter, x) => {
        if (letter === '.' || letter === ' ') return
        if (!palette[letter]) throw new Error(`${file} : lettre « ${letter} » sans couleur`)
        grid[y + pad][x + pad] = palette[letter]
      })
    })
    if (outline) {
      const ring = []
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          if (grid[y][x]) continue
          if (grid[y]?.[x - 1] || grid[y]?.[x + 1] || grid[y - 1]?.[x] || grid[y + 1]?.[x]) ring.push([x, y])
        }
      }
      for (const [x, y] of ring) grid[y][x] = outline
    }
    for (let y = 0; y < height; y += 1) {
      let x = 0
      while (x < width) {
        const color = grid[y][x]
        if (!color) {
          x += 1
          continue
        }
        let run = 1
        while (x + run < width && grid[y][x + run] === color) run += 1
        rects.push(`<rect x="${index * width + x}" y="${y}" width="${run}" height="1" fill="${color}"/>`)
        x += run
      }
    }
  })
  const total = width * frames.length
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${total * scale}" height="${height * scale}" viewBox="0 0 ${total} ${height}" shape-rendering="crispEdges">${rects.join('')}</svg>\n`
  const target = resolve(ROOT, file)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, svg)
}

/**
 * Écrit un dessin en PNG (les icônes des sorts de terrain sont des PNG de 48 × 48) : chaque case du
 * dessin devient un carré de `scale` pixels. Même dessin, même palette que writeSheet, liseré compris.
 */
function writePng(file, rows, palette, { outline = OUTLINE, scale = 3 } = {}) {
  const pad = outline ? 1 : 0
  const width = rows[0].length + pad * 2
  const height = rows.length + pad * 2
  const grid = Array.from({ length: height }, () => new Array(width).fill(null))
  rows.forEach((row, y) => [...row].forEach((letter, x) => {
    if (letter === '.') return
    if (!palette[letter]) throw new Error(`${file} : lettre « ${letter} » sans couleur`)
    grid[y + pad][x + pad] = palette[letter]
  }))
  if (outline) {
    const ring = []
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      if (!grid[y][x] && (grid[y][x - 1] || grid[y][x + 1] || grid[y - 1]?.[x] || grid[y + 1]?.[x])) ring.push([x, y])
    }
    for (const [x, y] of ring) grid[y][x] = outline
  }
  const w = width * scale
  const h = height * scale
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y += 1) {
    raw[y * (w * 4 + 1)] = 0
    for (let x = 0; x < w; x += 1) {
      const color = grid[Math.floor(y / scale)][Math.floor(x / scale)]
      if (!color) continue
      const at = y * (w * 4 + 1) + 1 + x * 4
      raw[at] = parseInt(color.slice(1, 3), 16)
      raw[at + 1] = parseInt(color.slice(3, 5), 16)
      raw[at + 2] = parseInt(color.slice(5, 7), 16)
      raw[at + 3] = 255
    }
  }
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (bytes) => {
    let c = 0xffffffff
    for (const byte of bytes) c = table[(c ^ byte) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(4)
    head.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const tail = Buffer.alloc(4)
    tail.writeUInt32BE(crc(body))
    return Buffer.concat([head, body, tail])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const target = resolve(ROOT, file)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]))
}

/* ───────── Les outils : le même dessin à chaque rang, la tête change de matière ───────── */

const HANDLE = { w: '#c98f4e', k: '#8a5524', b: '#5a3413' }
// tête : clair, moyen, sombre ; `r` : la rune, qui ne se voit qu'au dernier rang
const HEADS = [
  { h: '#cfc7b6', m: '#958d7f', s: '#5f594f', r: '#958d7f' }, // de fortune : pierre taillée
  { h: '#f2f6fa', m: '#aab6c2', s: '#5d6873', r: '#aab6c2' }, // fer
  { h: '#c0a9f5', m: '#6a48c2', s: '#2f1f63', r: '#6a48c2' }, // obsidienne
  { h: '#c9fff8', m: '#45d2c8', s: '#16727a', r: '#ffd24a' }, // runique
]

const TOOL_ART = {
  // manche en diagonale, fer en arc au sommet
  pickaxe: [
    '................',
    '....hhhhhh......',
    '..hhmmmmmmhh....',
    '.hmss..skwmmh...',
    '.ss.....kwbmmh..',
    '.......kwb.smh..',
    '......kwb...mrh.',
    '.....kwb....mmh.',
    '....kwb.....smh.',
    '...kwb.......mh.',
    '..kwb........ms.',
    '.kwb.........ss.',
    '.kb..........s..',
    '................',
  ],
  // large fer en éventail, à gauche du manche
  axe: [
    '................',
    '.....hhhh....k..',
    '...hhmmmmh..kwk.',
    '..hmmmmmmmhkwb..',
    '.hmmmmmrmmmwb...',
    '.hmmmmmmmmwbs...',
    '.hmmmmmmmwbms...',
    '..smmmmmwbmms...',
    '...sssskwbss....',
    '......kwb.......',
    '.....kwb........',
    '....kwb.........',
    '...kwb..........',
    '..kwb...........',
    '..kb............',
    '................',
  ],
  // lame en croissant, manche court
  sickle: [
    '................',
    '.....hhhhhh.....',
    '...hhmmmmmmhh...',
    '..hmmsss.ssmmh..',
    '.hms.......smmh.',
    '.hs.........mrh.',
    '.s..........mmh.',
    '............mmh.',
    '...........smm..',
    '..........kkss..',
    '.........kwb....',
    '........kwb.....',
    '.......kwb......',
    '......kwb.......',
    '......kb........',
    '................',
  ],
  // fer en bêche au bout du manche, poignée en haut : pour les coffres enfouis
  shovel: [
    '................',
    '...........kkk..',
    '..........kwwwk.',
    '...........kwb..',
    '..........kwb...',
    '.........kwb....',
    '........kwb.....',
    '.......kwb......',
    '....hhkwb.......',
    '...hmmmmh.......',
    '..hmmrmmms......',
    '..hmmmmmms......',
    '..hmmmmms.......',
    '...smmmss.......',
    '....ssss........',
    '................',
  ],
}

for (const [tool, art] of Object.entries(TOOL_ART)) {
  HEADS.forEach((head, index) => writeSheet(`assets/Icons/tools/${tool}_${index + 1}.svg`, [art], { ...HANDLE, ...head }))
}

/* ───────── La bombe ───────── */

const BOMB = { d: '#15151c', m: '#3b3f52', h: '#9aa1bb', s: '#23253a', k: '#7a7f93', f: '#c9a56a', y: '#ffb52e', o: '#fff3b0', e: '#e0562a' }
const BOMB_BODY = [
  '.....kkk........',
  '....ddddd.......',
  '..dddmmmddd.....',
  '.ddmhhmmmmdd....',
  '.dmhhmmmmmmd....',
  'ddmhmmmmmmmdd...',
  'ddmmmmmmmmsdd...',
  'ddmmmmmmmssdd...',
  '.dmmmmmmsssd....',
  '.ddmmmssssdd....',
  '..dddsssddd.....',
  '....ddddd.......',
]
// la mèche et son étincelle : quatre images, l'étincelle crépite
const FUSES = [
  ['..........y.....', '.........yoy....', '........f.y.....', '.......f........', '......f.........'],
  ['.........e.y....', '..........o.....', '........fy......', '.......f........', '......f.........'],
  ['..........o.....', '........eyoye...', '........f.o.....', '.......f........', '......f.........'],
  ['...........e....', '.........yo.....', '........fe......', '.......f........', '......f.........'],
]
writeSheet('assets/Icons/tools/bomb.svg', [[...FUSES[0], ...BOMB_BODY]], BOMB)
writeSheet('assets/sprites/explore/bomb.svg', FUSES.map((fuse) => [...fuse, ...BOMB_BODY]), BOMB)

/* ───────── Le salpêtre : le matériau, puis la paroi qu'on gratte ───────── */

const SALT = { w: '#ffffff', h: '#f4f1d8', m: '#d3cfa9', s: '#9a9672', g: '#6f6b55' }
writeSheet(
  'assets/Icons/materials/saltpeter.svg',
  [[
    '......hh........',
    '.....hwwm.......',
    '.....hwmm...h...',
    '....hwwmms.hwm..',
    '....hwmmmshwmm..',
    '..h.hwmmmshwmms.',
    '.hwmhwmmmshmmms.',
    '.hwmmhmmmsmmmss.',
    '.hmmshmmssmmss..',
    '..sss.ssss.sss..',
  ]],
  SALT,
)
// sur la carte : une croûte de cristaux au pied de la paroi (un cristal scintille par moments)
const SALT_CRUST = [
  '................',
  '................',
  '......h.........',
  '.....hwm....h...',
  '..h..hwm...hwm..',
  '.hwm.hmms..hwm..',
  '.hwmshmmshhhmms.',
  '.hmmshmmshwmmms.',
  'ghmmsmmsshwmmssg',
  'gsmssmssshmmsssg',
  '.ggsssgsssssggg.',
  '...ggg.ggggg....',
]
const SALT_GLINT = [...SALT_CRUST]
SALT_GLINT[1] = '......w.........'
SALT_GLINT[2] = '.....www....w...'
// (huit images : le cristal ne scintille que sur la dernière, une fois par seconde environ)
writeSheet('assets/sprites/explore/saltpeter.svg', [...Array.from({ length: 7 }, () => SALT_CRUST), SALT_GLINT], SALT)

/* ───────── Le tonneau de poudre ───────── */

const BARREL = { w: '#b9793c', k: '#8a5524', b: '#5a3413', i: '#59606f', j: '#8d95a6', d: '#15151c', f: '#c9a56a', r: '#c8362a', p: '#f0d9a8' }
writeSheet(
  'assets/sprites/explore/barrel.svg',
  [[
    '.......f........',
    '......f.........',
    '....kkdkkkk.....',
    '..kkwwwwwwkkk...',
    '.jjjjjjjjjjjji..',
    '.kwwkwwwwkwwkb..',
    'kwwwkpppwkwwwkb.',
    'kwwwkprpwkwwwkb.',
    'kwwwkpppwkwwwkb.',
    '.kwwkwwwwkwwkb..',
    '.jjjjjjjjjjjji..',
    '..kkwwwwwwkkb...',
    '....kkkkkkbb....',
  ]],
  BARREL,
)

/* ───────── Les ressources de région : le matériau (icône), puis ce qu'on récolte sur la carte ─────────
 * Sur la carte, une planche de huit images comme le salpêtre : sept au repos, la dernière s'anime
 * (un éclat, une spore, un fil qui luit) — un battement par seconde environ. */

/** Une planche de huit images : `still` sept fois, puis `lit` (les lignes qu'on change, par rang). */
function pulse(still, lit) {
  const last = [...still]
  for (const [row, line] of Object.entries(lit)) last[Number(row)] = line
  return [...Array.from({ length: 7 }, () => still), last]
}
/** Vérifie qu'un dessin est bien large de seize cases partout : une ligne trop courte décalerait tout. */
function sized(name, rows) {
  rows.forEach((row, index) => {
    if (row.length !== 16) throw new Error(`${name}, ligne ${index} : ${row.length} cases au lieu de 16`)
  })
  return rows
}

// Champignons de grotte : chapeaux violets tachetés, pieds crème
const SHROOM = { p: '#b98ad0', q: '#8455a2', r: '#573070', d: '#f4dcff', w: '#f3e9d2', s: '#c4b28c', g: '#2c2536', y: '#fff7c2' }
writeSheet(
  'assets/Icons/materials/mushroom.svg',
  [sized('mushroom', [
    '................',
    '.....pppp.......',
    '...ppdppqq......',
    '..pdppppqqr.....',
    '..ppppdqqqr.pp..',
    '..qqqqqqrrrpdqq.',
    '...rrwwsr.pppqqr',
    '.....wws..qqqrrr',
    '.....wws...wws..',
    '.....wws...wws..',
    '....wwwss.wwss..',
    '................',
  ])],
  SHROOM,
)
/* ───────── La ration de route et la loupe de sertisseur ───────── */

// Ration de route : une miche entamée et un morceau de fromage, sur un linge noué
const RATION = { b: '#e8b96a', c: '#c98f3f', d: '#8f5a22', m: '#f6e3b0', y: '#f7d44c', o: '#d9a520', l: '#e9e4d4', s: '#b9b19c', r: '#b8463a' }
writeSheet(
  'assets/Icons/materials/ration.svg',
  [sized('ration', [
    '................',
    '....bbbbbb......',
    '...bbcbbcbb.....',
    '..bbcbbcbbcb....',
    '..bccccccccd.yy.',
    '..cmmmmmmccdyyyo',
    '..cmmmmmmcdyyoyo',
    '..dccccccddyyyoo',
    '.lldddddddooooo.',
    '.lsllllrllllsll.',
    '..sslllrrlllss..',
    '................',
  ])],
  RATION,
)

// Loupe de sertisseur : un cercle de fer, un verre bleuté, un manche de fer forgé
const LOUPE = { i: '#aab4c8', j: '#6f7a92', k: '#454d61', g: '#bfe6f5', h: '#ffffff', e: '#8fc7e0', w: '#8a5a2c', x: '#5e3a18' }
writeSheet(
  'assets/Icons/materials/jeweler_loupe.svg',
  [sized('jeweler_loupe', [
    '....iiiii.......',
    '..iijjjjjii.....',
    '.ijjgggggjji....',
    '.ijghhgggejj....',
    '.ijghgggeejj....',
    '.ijgggggeejj....',
    '.ijggggeeejk....',
    '.ijjgeeeejjk....',
    '..kjjjjjjjkk....',
    '....kkkkkkjjw...',
    '..........kwwx..',
    '...........wwxx.',
  ])],
  LOUPE,
)

// Fragment d'obsidienne (l'image de la recette qui en fond dans les runes) : un éclat violet et ses débris
const OBSIDIAN = { a: '#e2c4ff', b: '#b06cf0', c: '#7a3fc4', d: '#4b2486', w: '#ffffff' }
writeSheet(
  'assets/Icons/materials/obsidian_fragment.svg',
  [sized('obsidian_fragment', [
    '..........aa....',
    '.........abbc...',
    '........awbbc...',
    '.......abwbcc...',
    '......abbbbcd...',
    '.....abbbbccd...',
    '....abbbbbccd...',
    '.a..abbbbccdd.b.',
    'abc.bbbbcccd.bcd',
    'bcd.bbccccdd.ccd',
    '.cddbcccdddddcd.',
    '..dddddddddddd..',
  ])],
  OBSIDIAN,
)

const SHROOM_PATCH = sized('mushroom (carte)', [
  '................',
  '................',
  '......pppp......',
  '....ppdppqq.....',
  '...pdppppqqr....',
  '...ppppdqqqr.pp.',
  '.pp.qqqwsrr.pdqq',
  'pdqq...ws..ppqqr',
  'pqqr...ws..qwsrr',
  '.ws...wwss..ws..',
  '.wss.gggggg.wss.',
  '..ggg......ggg..',
])
// (une spore monte, les taches s'éclairent)
writeSheet('assets/sprites/explore/mushroom.svg', pulse(SHROOM_PATCH, {
  0: '.......y........',
  3: '....ppyppqq.....',
  4: '...pyppppqqr....',
  5: '...ppppyqqqr.pp.',
  6: '.pp.qqqwsrr.pyqq',
  7: 'pyqq...ws..ppqqr',
}), SHROOM)

// Gemmes : une pierre taillée, puis la roche où elles affleurent
const GEM = { a: '#c6f7ee', b: '#62d8c6', c: '#2f9f95', e: '#1b6a6c', w: '#ffffff', r: '#8d919e', t: '#636774', u: '#3e414b' }
writeSheet(
  'assets/Icons/materials/gem.svg',
  [sized('gem', [
    '................',
    '....aaaaaaa.....',
    '...awabbbbbc....',
    '..aawbbbbbbcc...',
    '.aaabbbbbbbccc..',
    '.bbbbbbbbbcccc..',
    '..bbbbbbbcccc...',
    '...bbbbbcccc....',
    '....bbbccce.....',
    '.....bccee......',
    '......cee.......',
    '.......e........',
  ])],
  GEM,
)
const GEM_ROCK = sized('gem_vein (carte)', [
  '................',
  '.....rrrr.......',
  '...rrrttrrr.....',
  '..rrtabtttrr....',
  '.rrttbbctttrr...',
  '.rtttbcttabttr..',
  'rrttttttabbcttr.',
  'rtabttttbbccttu.',
  'rtbbctttccctuuu.',
  'rttccttttttttuu.',
  '.uutttttttuuuu..',
  '...uuuuuuuu.....',
])
writeSheet('assets/sprites/explore/gem_vein.svg', pulse(GEM_ROCK, {
  2: '...rrrwtrrr.....',
  3: '..rrtwwwttrr....',
  4: '.rrttbwctttrr...',
  5: '.rtttbcttwbttr..',
}), GEM)

// Cristal de brume : des aiguilles pâles, la brume à leur pied
const MIST = { w: '#ffffff', h: '#e2f2ff', m: '#abcef1', s: '#7098c9', g: '#4a6a9c', v: '#cdd6e4', x: '#9aa6b8' }
writeSheet(
  'assets/Icons/materials/mist_crystal.svg',
  [sized('mist_crystal', [
    '.......h........',
    '......hwm.......',
    '......hwm...h...',
    '..h...hwms.hwm..',
    '.hwm..hmms.hwm..',
    '.hwm.hhmmshhmms.',
    '.hmmshwmmshwmms.',
    '.hmmshwmmshmmss.',
    '.smsshmmssmmssg.',
    '..gss.gsss.gssg.',
    '................',
    '................',
  ])],
  MIST,
)
const MIST_SPIRE = sized('mist_crystal (carte)', [
  '.......h........',
  '......hwm.......',
  '......hwm...h...',
  '..h...hwms.hwm..',
  '.hwm..hmms.hwm..',
  '.hwm.hhmmshhmms.',
  '.hmmshwmmshwmms.',
  '.hmmshwmmshmmss.',
  '.smsshmmssmmssg.',
  'vvgssvgsssvgssgv',
  '.vvxvvvvxvvvvxv.',
  '...vv..vvv..vv..',
])
// (un éclat court sur l'aiguille, la brume glisse d'une case)
writeSheet('assets/sprites/explore/mist_crystal.svg', pulse(MIST_SPIRE, {
  0: '......whw.......',
  1: '.....whwmw......',
  2: '......hwm...w...',
  9: 'vgssvvgsssvgssvv',
  10: 'vvxvvvvxvvvvxvv.',
  11: '..vv..vvv..vv...',
}), MIST)

// Os anciens : un os, puis un tas d'ossements coiffé d'un crâne
const BONE = { w: '#f7f0dd', h: '#e2d6b6', m: '#bdaf8b', s: '#8f8266', k: '#3b3428', e: '#9fe0ff' }
writeSheet(
  'assets/Icons/materials/ancient_bone.svg',
  [sized('ancient_bone', [
    '................',
    '..ww.......hh...',
    '.wwhw.....hwwh..',
    '.whhhh...hhwhm..',
    '..hhhmh.hhhmm...',
    '...mhhmhhhmm....',
    '....mhhhhmm.....',
    '...hhhmhhhm.....',
    '..hwhhm.mhhh....',
    '.hwwhm...mhhhs..',
    '.hwhm.....mhhs..',
    '..mm.......sss..',
  ])],
  BONE,
)
const BONE_HEAP = sized('bone_pile (carte)', [
  '................',
  '................',
  '.......hhh......',
  '......hwwwh.....',
  '.....hwkwkwh....',
  '..ww.hwwwwwh.hh.',
  '.whhh.hwkwh.hwwh',
  '..hhmhhmmmhhhmh.',
  '.hhmmhhhhmmhmm..',
  'hwhmhhmmhhmhhhs.',
  'hhmmsshhmmsshmss',
  '.sss..ssss..sss.',
])
// (une lueur passe dans les orbites du crâne)
writeSheet('assets/sprites/explore/bone_pile.svg', pulse(BONE_HEAP, {
  4: '.....hwewewh....',
}), BONE)

// Soie royale : un écheveau sur son fuseau, puis le cocon dans sa toile
const SILK = { w: '#ffffff', h: '#f0ebf8', m: '#d0c5e5', s: '#9e90c1', v: '#6b5b95', k: '#8a6238', j: '#5a3f22', t: '#bdb5cf' }
writeSheet(
  'assets/Icons/materials/queen_silk.svg',
  [sized('queen_silk', [
    '.......kk.......',
    '.......kj.......',
    '....hhhwwhhh....',
    '...hwwhhmmmhs...',
    '..hwhhmmhhmmss..',
    '..hhmmhhmmhhms..',
    '..hmhhmmhhmmss..',
    '..hhmmhhmmhmss..',
    '...hmhhmmhmss...',
    '....ssmmmsss....',
    '.......kj.......',
    '.......jj.......',
  ])],
  SILK,
)
const COCOON = sized('silk_cocoon (carte)', [
  't......tt......t',
  '.t....thht....t.',
  '..t..thwwht..t..',
  '...tthwwhhmtt...',
  '....hwwhhmms....',
  '....hwhhmmms....',
  '....hhhmmmss....',
  '....hhmmhmss....',
  '....hmmhmmss....',
  '.....mmmmss.....',
  '..t...ssss...t..',
  '.t..t......t..t.',
])
// (les fils de la toile luisent, le cocon se soulève à peine)
writeSheet('assets/sprites/explore/silk_cocoon.svg', pulse(COCOON, {
  0: 'w......ww......w',
  1: '.w....whhw....w.',
  2: '..w..thwwht..w..',
  4: '....hwwwhmms....',
  5: '....hwwhmmms....',
  10: '..w...ssss...w..',
  11: '.w..w......w..w.',
}), SILK)

/* ───────── Les obstacles de la carte (assets/sprites/obstacles) ─────────
 * Ceux qu'on dégage à l'outil sont dessinés comme les ressources (planche de huit images) ; ceux qui
 * ont un mécanisme ont une image par état, rangées côte à côte : l'écran choisit laquelle montrer.
 * Les ponts existent en deux sens : `_h` (on traverse de gauche à droite) et `_v` (de haut en bas). */

/** Une grille vide de seize cases de côté, de quoi y peindre, et ses lignes. */
const blank = () => Array.from({ length: 16 }, () => new Array(16).fill('.'))
function paint(grid, x, y, w, h, letter) {
  for (let row = y; row < y + h; row += 1) {
    for (let col = x; col < x + w; col += 1) {
      if (grid[row]?.[col] !== undefined) grid[row][col] = letter
    }
  }
  return grid
}
const lines = (grid) => grid.map((row) => row.join(''))
/** Le même dessin tourné d'un quart de tour. */
const turned = (rows) => Array.from({ length: 16 }, (_, y) => rows.map((row) => row[y]).join(''))
/** Écrit la planche d'un pont dans ses deux sens. */
function writeBothWays(name, frames, palette) {
  writeSheet(`assets/sprites/obstacles/${name}_h.svg`, frames, palette, { outline: false })
  writeSheet(`assets/sprites/obstacles/${name}_v.svg`, frames.map(turned), palette, { outline: false })
}

// Éboulis : un tas de blocs tombés de la voûte (un caillou roule par moments)
const STONE = { w: '#efe7d6', h: '#c4baa9', t: '#948b7d', u: '#625a50', k: '#3a342d', m: '#5f8a4a' }
const RUBBLE_HEAP = sized('rubble', [
  '................',
  '......hhh.......',
  '.....httth..hh..',
  '....htttuk.httu.',
  '..hhkttuukhtttuk',
  '.htthkuukhhttuuk',
  'htttuukhtthkuuk.',
  'httuukhttttukhhu',
  'tttuukhtttuukhtu',
  'ktuuukttuuukkttu',
  '.kkukkkuukkk.kuk',
  '................',
])
writeSheet('assets/sprites/obstacles/rubble.svg', pulse(RUBBLE_HEAP, {
  0: '.......w........',
  1: '......hwh.......',
}), STONE)

// Ronces : un fourré d'épines, quelques baies rouges (une feuille frémit)
const THORN = { g: '#2f5a2a', l: '#4f8a3a', y: '#8fbf5a', t: '#d9d2b0', r: '#c8362a', k: '#1d3319' }
const BRAMBLE_BUSH = sized('brambles', [
  '..t....g....t...',
  '.gl...gl..t.gl..',
  '..gly.kg.lgg.g.t',
  't.kgl.gly.kgrg..',
  '.gg.kglkg.lgkgl.',
  'glrg.kgg.kgly.gt',
  '.kgly.kglgk.gkg.',
  'tgkg.lgkrgkgl.kg',
  '.glkgkg.kglkgyg.',
  'gkg.gklgkg.gkgkt',
  '.gkgkg.kgkgkg.g.',
  '..k.gk.gk.kg.k..',
])
writeSheet('assets/sprites/obstacles/brambles.svg', pulse(BRAMBLE_BUSH, {
  1: '.gy...gy..t.gy..',
  4: '.gg.kgykg.ygkgy.',
  8: '.gykgkg.kgykgyg.',
}), THORN)

// Toile géante : tendue d'un mur à l'autre (un fil luit)
const WEB = { w: '#ffffff', s: '#cfd2dc', d: '#8f93a3' }
const WEB_NET = sized('web', [
  's......d.......s',
  '.s.....d......s.',
  '..s..ddsdd...s..',
  '...sd..s..d.s...',
  '...ds.dsd..sd...',
  '..d..sd.dsd..d..',
  'dddssssswsssssdd',
  '..d..sd.dsd..d..',
  '...ds.dsd..sd...',
  '...sd..s..d.s...',
  '..s..ddsdd...s..',
  '.s.....d......s.',
  's......d.......s',
])
writeSheet('assets/sprites/obstacles/web.svg', pulse(WEB_NET, {
  5: '..d..sw.wsd..d..',
  6: 'dddssswwwwwsssdd',
  7: '..d..sw.wsd..d..',
}), WEB)

// Grille rouillée : des barreaux de fer scellés dans la pierre (un reflet court sur un barreau)
const IRON = { i: '#4a4f5c', j: '#8d95a6', o: '#b4622e', w: '#e9eef8' }
function grate(glint) {
  const grid = blank()
  paint(grid, 0, 1, 16, 2, 'i')
  paint(grid, 0, 13, 16, 2, 'i')
  for (const x of [1, 4, 7, 10, 13]) {
    paint(grid, x, 3, 1, 10, 'j')
    paint(grid, x + 1, 3, 1, 10, 'i')
  }
  for (const [x, y] of [[1, 5], [5, 9], [8, 6], [10, 11], [13, 4], [5, 13], [11, 1], [2, 14]]) grid[y][x] = 'o'
  if (glint) paint(grid, 7, 4, 1, 3, 'w')
  return lines(grid)
}
writeSheet('assets/sprites/obstacles/grate.svg', [...Array.from({ length: 7 }, () => grate(false)), grate(true)], IRON)

// Gué : quelques pierres au bord de l'eau, là où l'on peut en entasser d'autres ; puis le gué comblé
const FORD = { s: '#a9a498', t: '#7d786d', k: '#4c4841', r: '#cfe9ff' }
const FORD_SITE = sized('ford', [
  '................',
  '................',
  '.ss.............',
  'sttk......rr....',
  '.kk..ss.........',
  '....sttk........',
  '.....kk....rrr..',
  '.ss.............',
  'sttk..ss........',
  '.kk..sttk.......',
  '......kk..rr....',
  '..ss............',
  '.sttk...........',
  '..kk.....rrr....',
  '................',
  '................',
])
writeSheet('assets/sprites/obstacles/ford.svg', pulse(FORD_SITE, {
  3: 'sttk.......rr...',
  6: '.....kk.....rrr.',
  10: '......kk...rr...',
  13: '..kk......rrr...',
}), FORD, { outline: false })
writeSheet('assets/sprites/obstacles/ford_done.svg', [sized('ford_done', [
  '................',
  '..sss....ssss...',
  '.sttts..stttts..',
  '.sttttk.sttttk..',
  '..kkkk...kkkk.ss',
  'ss....sss....stt',
  'tts..sttts...ktk',
  'ttk.sttttts...k.',
  'kk..sttttttk....',
  '.....kkkkkk..ss.',
  '.sss........stts',
  'sttts..sss..sttk',
  'stttk.sttts..kk.',
  '.kkk..stttk.....',
  '.......kkk......',
  '................',
])], FORD, { outline: false })

// Terre retournée : un tertre bas, presque de la couleur du sol — un coffre dort dessous
const EARTH = { e: '#6b4a2c', f: '#8a633c', d: '#4b3320', p: '#9a9082', g: '#5f8a4a' }
writeSheet('assets/sprites/obstacles/mound.svg', [sized('mound', [
  '................',
  '......ff........',
  '....fffeef..g...',
  '...feeeeeeefg...',
  '..feepeeeedeee..',
  '.deeeeedeeepeed.',
  '..dddeeeeedddd..',
])], EARTH, { outline: false })

// Pont à bâtir : les pieux des deux rives, puis les planches qu'on pose (0, 2, 4, puis le pont entier)
const PLANK = { w: '#c98f4e', k: '#8a5524', b: '#5a3413', p: '#e6d3a3' }
function bridge(boards) {
  const grid = blank()
  // le tracé des planches à venir
  if (boards < 5) for (let x = 2; x < 14; x += 2) paint(paint(grid, x, 3, 1, 1, 'p'), x, 12, 1, 1, 'p')
  const starts = [0, 3, 6, 10, 13]
  const widths = [3, 3, 4, 3, 3]
  for (let n = 0; n < boards; n += 1) {
    paint(grid, starts[n], 3, widths[n], 10, 'w')
    paint(grid, starts[n] + widths[n] - 1, 3, 1, 10, 'k')
    paint(grid, starts[n], 3, widths[n], 1, 'k')
    paint(grid, starts[n], 12, widths[n], 1, 'k')
    paint(paint(grid, starts[n] + 1, 5, 1, 1, 'b'), starts[n] + 1, 10, 1, 1, 'b')
  }
  // les cordes qui tiennent le tout, une fois le pont fini
  if (boards === 5) paint(paint(grid, 0, 2, 16, 1, 'p'), 0, 13, 16, 1, 'p')
  for (const x of [0, 14]) for (const y of [1, 13]) paint(grid, x, y, 2, 2, 'b')
  return lines(grid)
}
writeBothWays('bridge', [0, 2, 4, 5].map(bridge), PLANK)

// Pont-levis : un tablier ferré, relevé contre la rive d'en face, qui s'abaisse en quatre temps
const DECK = { w: '#a8733a', k: '#6f4420', b: '#5a3413', i: '#59606f', j: '#aab2c4', d: '#2c2f3a' }
function drawbridge(length) {
  const grid = blank()
  const x0 = 16 - length
  paint(grid, x0, 2, length, 12, 'w')
  for (let x = x0 + 2; x < 16; x += 3) paint(grid, x, 2, 1, 12, 'k')
  paint(paint(grid, x0, 4, length, 1, 'i'), x0, 11, length, 1, 'i')
  paint(paint(grid, x0, 2, length, 1, 'k'), x0, 13, length, 1, 'k')
  paint(grid, x0, 2, 1, 12, 'b')
  // les chaînes : tendues tant que le tablier n'est pas à plat (doublées : elles se voient de loin)
  if (length < 16) {
    for (let x = x0 - 1; x >= Math.max(0, x0 - 4); x -= 1) {
      const step = x0 - 1 - x
      paint(paint(grid, x, 2 + step, 1, 2, 'j'), x, 12 - step, 1, 2, 'j')
    }
  }
  // le treuil, sur la rive où il est scellé
  paint(paint(grid, 13, 0, 3, 2, 'd'), 13, 14, 3, 2, 'd')
  return lines(grid)
}
// (relevé, il occupe encore près de la moitié de la case : on le voit du premier coup d'œil)
writeBothWays('drawbridge', [7, 10, 13, 16].map(drawbridge), DECK)

// Pont de cordes : entier, qui cède, rompu (il ne supporte qu'un passage)
const ROPE = { p: '#d8c08a', w: '#b98a4e', k: '#7a5526', b: '#5a3413' }
function ropeBridge(state) {
  const grid = blank()
  if (state === 0) {
    paint(paint(grid, 0, 4, 16, 1, 'p'), 0, 11, 16, 1, 'p')
    for (const x of [0, 3, 6, 9, 12]) paint(paint(grid, x, 5, 2, 6, 'w'), x, 10, 2, 1, 'k')
  } else if (state === 1) {
    // il cède : les cordes pendent, les lattes du milieu tombent
    for (let x = 0; x < 16; x += 1) {
      const sag = x < 4 || x > 11 ? 0 : x < 6 || x > 9 ? 1 : 2
      paint(paint(grid, x, 4 + sag, 1, 1, 'p'), x, 11 + sag, 1, 1, 'p')
    }
    for (const x of [0, 13]) paint(paint(grid, x, 5, 2, 6, 'w'), x, 10, 2, 1, 'k')
    paint(grid, 5, 8, 2, 4, 'w')
    paint(grid, 9, 9, 2, 4, 'k')
  } else {
    // rompu : il n'en reste que les bouts
    for (let n = 0; n < 4; n += 1) {
      for (const y of [4, 11]) paint(paint(grid, n, y + n, 1, 1, 'p'), 15 - n, y + n, 1, 1, 'p')
    }
    paint(paint(grid, 0, 5, 1, 4, 'w'), 15, 5, 1, 4, 'w')
  }
  for (const x of [0, 14]) for (const y of [2, 12]) paint(grid, x, y, 2, 2, 'b')
  return lines(grid)
}
writeBothWays('rope', [0, 1, 2].map(ropeBridge), ROPE)

// Galerie obscure : une nuit épaisse qui roule sur elle-même (quatre images)
const NIGHT = { d: '#06040b', v: '#241a3d', p: '#4a3878' }
function darkness(frame) {
  const grid = paint(blank(), 0, 0, 16, 16, 'd')
  for (let n = 0; n < 16; n += 1) {
    if ((n * 7 + frame * 3) % 5 === 0) grid[0][n] = '.'
    if ((n * 3 + frame * 2) % 5 === 1) grid[15][n] = '.'
    if ((n * 5 + frame) % 6 === 2) grid[n][0] = '.'
    if ((n * 9 + frame * 4) % 6 === 3) grid[n][15] = '.'
  }
  for (let n = 0; n < 7; n += 1) grid[(2 + n * 3 + frame) % 14 + 1][(3 + n * 5 + frame * 2) % 14 + 1] = 'v'
  grid[(5 + frame * 3) % 12 + 2][(9 + frame * 5) % 12 + 2] = 'p'
  return lines(grid)
}
writeSheet('assets/sprites/obstacles/dark.svg', [0, 1, 2, 3].map(darkness), NIGHT, { outline: false })

// Brasero : une vasque de fer sur trois pieds, des braises, une flamme qui danse (quatre images)
const FIRE = { i: '#4a4f5c', j: '#8d95a6', d: '#23252e', e: '#d9482a', o: '#ff9a3c', y: '#ffd24a', w: '#fff3b0' }
const BOWL = [
  '..jjjjjjjjjjj...',
  '..ieoeyeoeoei...',
  '...iiiiiiiii....',
  '....diiiiid.....',
  '.....d.i.d......',
  '....d..i..d.....',
  '...dd.ddd.dd....',
]
const FLAMES = [
  ['................', '.......y........', '......yoy.......', '.....yowoy.y....', '....yoowwoy.....', '....owwywoo.....', '...eoowwooe.....'],
  ['........y.......', '.......yo.......', '......yowy......', '....y.owwoy.....', '....yowwwoy.....', '....oowywoo.....', '...eoowwooe.....'],
  ['................', '......y.........', '......oy..y.....', '.....yowy.......', '....yowwoy......', '....owwwyoo.....', '...eoowwooe.....'],
  ['.........y......', '.......y.o......', '......yoyo......', '.....yowwy......', '....yoowwoy.....', '....owywwoo.....', '...eoowwooe.....'],
]
writeSheet('assets/sprites/obstacles/brazier.svg', FLAMES.map((flame) => sized('brazier', [...flame, ...BOWL])), FIRE)

// Porte runique : runes froides, runes qui s'éveillent (deux images), puis l'arche ouverte
const RUNE = { h: '#b9b0a2', t: '#8f877b', u: '#5f5850', d: '#34384a', e: '#262938', c: '#7f8fb0', y: '#ffd24a', w: '#fff7c2' }
const GLYPH = [[8, 4], [7, 5], [9, 5], [6, 6], [10, 6], [7, 7], [9, 7], [8, 8], [8, 9], [8, 10], [6, 10], [10, 10], [7, 11], [9, 11], [8, 12]]
function runeDoor(state) {
  const grid = paint(blank(), 1, 0, 14, 16, 't')
  paint(paint(grid, 1, 0, 14, 1, 'h'), 1, 0, 1, 16, 'h')
  paint(grid, 14, 1, 1, 15, 'u')
  if (state === 'open') {
    // l'arche seule : on voit le sol au travers
    paint(grid, 3, 2, 10, 14, '.')
    paint(paint(grid, 2, 2, 1, 14, 'u'), 13, 2, 1, 14, 'h')
    return lines(grid)
  }
  paint(grid, 3, 2, 10, 14, 'd')
  paint(paint(grid, 3, 2, 10, 1, 'e'), 7, 3, 1, 13, 'e')
  const ink = state === 'cold' ? 'c' : 'y'
  for (const [x, y] of GLYPH) grid[y][x] = ink
  if (state === 'hot') for (const [x, y] of [[8, 4], [8, 8], [8, 9], [8, 10]]) grid[y][x] = 'w'
  return lines(grid)
}
writeSheet('assets/sprites/obstacles/rune_door.svg', ['cold', 'warm', 'hot', 'open'].map(runeDoor), RUNE)

// Herse de pierre : baissée, à mi-course, levée (il n'en reste que le linteau)
function slab(rows) {
  const grid = paint(blank(), 1, 0, 14, 16, 't')
  paint(paint(grid, 1, 0, 1, 16, 'h'), 14, 0, 1, 16, 'u')
  paint(paint(grid, 1, 5, 14, 1, 'u'), 1, 10, 14, 1, 'u')
  paint(paint(grid, 6, 6, 4, 4, 'u'), 7, 7, 2, 2, 'k')
  paint(grid, 1, 0, 14, 1, 'h')
  const kept = lines(grid).slice(0, rows)
  // ses dents, en bas
  kept.push('.k.k.k.k.k.k.k..')
  return kept
}
writeSheet('assets/sprites/obstacles/slab.svg', [15, 8, 3].map(slab), STONE)

// Dalle : une pierre plate qu'un poids enfonce (levée, puis enfoncée)
function plate(down) {
  const grid = paint(blank(), 3, 4, 10, 9, 'k')
  paint(grid, 3, down ? 4 : 3, 10, 9, down ? 'u' : 't')
  if (!down) paint(paint(grid, 3, 3, 10, 1, 'h'), 3, 3, 1, 9, 'h')
  const top = down ? 6 : 5
  paint(paint(grid, 5, top, 6, 1, 'k'), 5, top + 4, 6, 1, 'k')
  paint(paint(grid, 5, top, 1, 5, 'k'), 10, top, 1, 5, 'k')
  paint(grid, 7, top + 2, 2, 1, down ? 'k' : 'h')
  return lines(grid)
}
writeSheet('assets/sprites/obstacles/plate.svg', [false, true].map(plate), STONE, { outline: false })

// Rocher lourd : un bloc rond, moussu, bien plus gros que les éboulis
writeSheet('assets/sprites/obstacles/rock.svg', [sized('rock', [
  '................',
  '.....hhhhhh.....',
  '...hhhttttthh...',
  '..hhtttttttttu..',
  '.hhtttthtttttuu.',
  '.htttthhtttttuu.',
  'hhtttttttttttuuk',
  'htttttttttkttuuk',
  'httmttttttkktuuk',
  'htmmmtttttttuuuk',
  '.tummtttttttuuk.',
  '.uuttttttttuuuk.',
  '..uuuttttuuuuk..',
  '...kuuuuuuukk...',
  '.....kkkkkk.....',
])], STONE)

/* ───────── Blocs à pousser, plaques de pression, rune, dallage (les énigmes de blocs) ───────── */

// Bloc de pierre : un cube taillé, gravé d'un signe — qui s'allume quand il pèse sur une plaque
const CARVED = { ...STONE, c: '#8fe3f2', g: '#d8fbff' }
const STONE_BLOCK = sized('block_stone', [
  '................',
  '..hhhhhhhhhhhh..',
  '.hwwwwwwwwwwwwh.',
  '.hwhhhhhhhhhhwt.',
  '.hwhhhhhhhhhhht.',
  '.hhhhhhhhhhhhtt.',
  '.tttttttttttttu.',
  '.tuuuuuuuuuuutu.',
  '.tuttttkktttutu.',
  '.tutttkttktttuu.',
  '.tutttkttkttutu.',
  '.tuttttkktttutu.',
  '.tuuuuuuuuuuutu.',
  '.ttttttttttttuu.',
  '.uuuuuuuuuuuuuk.',
  '..kkkkkkkkkkkk..',
])
const lit = (rows, changes) => rows.map((row, index) => changes[index] ?? row)
writeSheet('assets/sprites/obstacles/block_stone.svg', [STONE_BLOCK, lit(STONE_BLOCK, {
  8: '.tuttttcctttutu.',
  9: '.tutttcggctttuu.',
  10: '.tutttcggcttutu.',
  11: '.tuttttcctttutu.',
})], CARVED)
// (seul, pour le bouton d'action : « tenir ce bloc »)
writeSheet('assets/sprites/obstacles/block_stone_icon.svg', [STONE_BLOCK], CARVED)

// Grosse caisse : des planches croisées, des coins de fer
const CRATE = { w: '#c98f4e', k: '#8a5524', b: '#5a3413', p: '#e6d3a3', i: '#59606f', j: '#aab2c4', y: '#ffd24a' }
const BIG_CRATE = sized('block_crate', [
  '................',
  '.jjkkkkkkkkkkjj.',
  '.jwppppppppppwj.',
  '.kwpwwwwwwwwpwk.',
  '.kwpwwwwwwwwpwk.',
  '.jjkkkkkkkkkkjj.',
  '.iikkkkkkkkkkii.',
  '.ikwwkwwwwkwwki.',
  '.kwkwwkwwkwwkwk.',
  '.kwwkwwkkwwkwwk.',
  '.kwwwkkwwkkwwwk.',
  '.kwwkwwkkwwkwwk.',
  '.kwkwwkwwkwwkwk.',
  '.ikwwkwwwwkwwki.',
  '.iibbbbbbbbbbii.',
  '................',
])
writeSheet('assets/sprites/obstacles/block_crate.svg', [BIG_CRATE, lit(BIG_CRATE, {
  1: '.yykkkkkkkkkkyy.',
  5: '.yykkkkkkkkkkyy.',
})], CRATE)
writeSheet('assets/sprites/obstacles/block_crate_icon.svg', [BIG_CRATE], CRATE)

// Plaque ronde : un disque de pierre, qu'un bloc enfonce — ou quelqu'un, quand on est plusieurs (levée, enfoncée)
function roundPlate(down) {
  const grid = blank()
  const cy = down ? 8.5 : 7.5
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const far = Math.hypot(x - 7.5, (y - cy) * 1.15)
      // son épaisseur, dessous
      if (!down && Math.hypot(x - 7.5, (y - cy - 1.4) * 1.15) <= 5.6) grid[y][x] = 'k'
      if (far > 5.6) continue
      grid[y][x] = down ? 'u' : far > 4.6 ? (x + y < 15 ? 'h' : 'u') : 't'
      if (far > 2.4 && far <= 3.3) grid[y][x] = 'k'
      if (far <= 1) grid[y][x] = down ? 'k' : 'h'
    }
  }
  return lines(grid)
}
writeSheet('assets/sprites/obstacles/plate_round.svg', [false, true].map(roundPlate), STONE, { outline: false })

// Plaque lourde : un socle carré à coins de fer, creusé à la taille d'un bloc — rien d'autre ne l'enfonce
const SOCKET = { ...STONE, i: '#4a4f5c', j: '#aab2c4' }
function heavyPlate(down) {
  const top = down ? 3 : 2
  const grid = paint(blank(), 2, 3, 12, 11, 'k')
  paint(grid, 2, top, 12, 11, down ? 'u' : 't')
  if (!down) paint(paint(grid, 2, top, 12, 1, 'h'), 2, top, 1, 11, 'h')
  // le creux où le bloc s'assoit
  paint(grid, 4, top + 2, 8, 7, 'k')
  paint(grid, 5, top + 3, 6, 5, down ? 'k' : 'u')
  // les coins de fer
  for (const [x, y] of [[2, top], [12, top], [2, top + 9], [12, top + 9]]) {
    paint(grid, x, y, 2, 2, 'i')
    grid[y][x] = 'j'
  }
  return lines(grid)
}
writeSheet('assets/sprites/obstacles/plate_heavy.svg', [false, true].map(heavyPlate), SOCKET, { outline: false })

// Dallage : des dalles jointoyées posées sur le sol de la région, là où les blocs glissent
// (des joints sombres et des arêtes claires, à demi transparents : la couleur du sol passe au travers)
const PAVING = { a: 'rgba(22,15,10,0.5)', b: 'rgba(255,244,220,0.2)', c: 'rgba(22,15,10,0.18)' }
function paving() {
  const grid = paint(blank(), 0, 0, 16, 16, 'c')
  for (const y of [0, 8]) paint(grid, 0, y, 16, 1, 'a')
  paint(paint(grid, 0, 1, 1, 7, 'a'), 8, 1, 1, 7, 'a')
  paint(paint(grid, 4, 9, 1, 7, 'a'), 12, 9, 1, 7, 'a')
  // l'arête claire de chaque dalle, sous le joint et à sa droite
  for (const [x, y, w] of [[1, 1, 7], [9, 1, 7], [0, 9, 4], [5, 9, 7], [13, 9, 3]]) paint(grid, x, y, w, 1, 'b')
  for (const [x, y] of [[1, 2], [9, 2], [5, 10], [13, 10], [0, 10]]) paint(grid, x, y, 1, 5, 'b')
  return lines(grid)
}
writeSheet('assets/sprites/obstacles/paving.svg', [paving()], PAVING, { outline: false })

// Rune de retour : un disque gravé d'une flèche qui tourne sur elle-même — éteinte, tiède, vive, éclatante
const RETURN_RUNE = { d: '#34384a', e: '#262938', s: '#4a5068', c: '#6f7d9c', y: '#7fd6e8', w: '#e8fdff', g: 'rgba(127,214,232,0.35)' }
function returnRune(state) {
  const grid = blank()
  const ink = { cold: 'c', warm: 'y', hot: 'w', flash: 'w' }[state]
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const far = Math.hypot(x - 7.5, (y - 8) * 1.1)
      if (state === 'flash' && far <= 7.6) grid[y][x] = 'g'
      if (state === 'hot' && far > 6 && far <= 6.9) grid[y][x] = 'g'
      if (far <= 6) grid[y][x] = far > 5 ? (x + y < 15 ? 's' : 'e') : 'd'
      // l'anneau de la flèche, ouvert en haut à droite
      const open = x >= 8 && y <= 6
      if (far > 2.3 && far <= 3.5 && !open) grid[y][x] = ink
    }
  }
  // la pointe de la flèche
  for (const [x, y] of [[8, 4], [9, 4], [10, 4], [10, 5], [10, 6], [9, 5]]) grid[y][x] = ink
  if (state !== 'cold') grid[8][7] = grid[8][8] = ink
  return lines(grid)
}
writeSheet('assets/sprites/obstacles/rune.svg', ['cold', 'warm', 'hot', 'flash'].map(returnRune), RETURN_RUNE, { outline: false })
// (seule, pour le bouton d'action : « ramener les blocs »)
writeSheet('assets/sprites/obstacles/rune_icon.svg', [returnRune('warm')], RETURN_RUNE, { outline: false })

// Mur à mécanisme, une fois ouvert : il s'est enfoncé dans le sol, on marche sur son sommet
function sunkWall() {
  const grid = paint(blank(), 0, 3, 16, 10, 't')
  paint(paint(grid, 0, 3, 16, 1, 'h'), 0, 12, 16, 1, 'k')
  paint(paint(grid, 0, 4, 16, 1, 'u'), 0, 11, 16, 1, 'u')
  for (const x of [5, 11]) paint(grid, x, 5, 1, 6, 'u')
  paint(grid, 0, 8, 16, 1, 'u')
  for (const x of [2, 8, 14]) paint(grid, x, 9, 1, 2, 'u')
  return lines(grid)
}
writeSheet('assets/sprites/obstacles/secret_sill.svg', [sunkWall()], STONE, { outline: false })

// Planche : l'icône du bouton « Bâtir le pont »
writeSheet('assets/sprites/obstacles/plank.svg', [sized('plank', [
  '................',
  '............kk..',
  '..........kkwwk.',
  '........kkwwwbk.',
  '......kkwwwbwk..',
  '....kkwwbwwwk...',
  '..kkwwwwwwkk....',
  '.kwbwwwwkk......',
  '.kwwwbkk........',
  '..kkkk..........',
])], PLANK)

// Bourse : quelques pièces dans un sac de cuir (une pièce brille)
const PURSE = { l: '#b9793c', m: '#8a5524', d: '#5a3413', s: '#e6d3a3', y: '#ffd24a', o: '#c9922e', w: '#fff7c2' }
const PURSE_BAG = sized('purse', [
  '................',
  '......s..s......',
  '.......ss.......',
  '.....mllllm.....',
  '......dssd......',
  '.....llllllm....',
  '....lllllllmm...',
  '...llllyllllmd..',
  '...lllyoyllmmd..',
  '...llllyllmmmd..',
  '....lllllmmmd.yo',
  '.....mmmmmdd.yoy',
  '..............o.',
])
writeSheet('assets/sprites/obstacles/purse.svg', pulse(PURSE_BAG, {
  7: '...llllwllllmd..',
  8: '...lllwywllmmd..',
  10: '....lllllmmmd.wo',
}), PURSE)

// Télékinésie (le sort de terrain du mage) : un coffre soulevé dans une lueur violette, des étincelles
// (quatorze cases de côté, plus le liseré : seize, soit 48 pixels)
writePng('assets/Icons/field/telekinesis.png', [
  'w...........w.',
  '....kkkkkk....',
  '...kyyyyyyk..w',
  '...kykyykyk...',
  '...kbbbybbk...',
  '...kbbyyybk...',
  '...kbbbybbk...',
  '....kkkkkk....',
  'w.............',
  '.pp........pp.',
  '..ppv....vpp..',
  '....pvvvvp...w',
  '..ppvvvvvvpp..',
  '.p...vvvv...p.',
], { k: '#5a3413', y: '#ffd24a', b: '#b9793c', p: '#d6a8ff', v: '#8a4fd8', w: '#ffffff' })

console.log('[gen-explore-assets] écrit dans assets/Icons/tools, assets/Icons/materials, assets/Icons/field, assets/sprites/explore, assets/sprites/obstacles')
