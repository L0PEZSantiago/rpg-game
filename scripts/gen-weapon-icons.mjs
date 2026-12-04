/**
 * Icônes des types d'armes, en pixel-art 16 × 16 (contour noir, trois tons par matière),
 * dans le style du Kyrise's 16x16 RPG Icon Pack dont viennent l'épée, le bâton et l'arc.
 *
 *   node scripts/gen-weapon-icons.mjs
 *
 * Chaque grille se lit comme l'image : une lettre par pixel, « . » pour le vide.
 * Sortie : assets/Icons/weapons/<type>.svg
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../assets/Icons/weapons')

const PALETTE = {
  k: '#000000',
  // bois
  W: '#9b6742',
  w: '#714627',
  x: '#4c2e19',
  // acier
  S: '#e6e6e6',
  s: '#b3b3b3',
  t: '#848484',
  u: '#4a4a4a',
  // or
  G: '#ffd145',
  g: '#cb8f18',
  h: '#79420c',
  // os
  B: '#f1e8d0',
  b: '#cdbf9c',
  // améthyste
  P: '#b765f0',
  p: '#6f2bb0',
  q: '#3f1670',
  // cordes
  y: '#f3e9c0',
}

const ICONS = {
  axe: [
    '........kkkk....',
    '.......kSSSSkk..',
    '..kk...ksssSSSk.',
    '.kWwk..ktsssSSk.',
    '.kwWwkkkttssSSk.',
    '..kwWwtttttsSSk.',
    '...kwWwkkktsSk..',
    '....kwWwk.kkk...',
    '.....kwWwk......',
    '......kwWwk.....',
    '.......kwWwk....',
    '........kwWwk...',
    '.........kwWwk..',
    '..........kwWwk.',
    '...........kwWk.',
    '............kkk.',
  ],
  dagger: [
    '................',
    '................',
    '..kk............',
    '..kSk...........',
    '..kSSk..........',
    '..ksSSk.........',
    '...ksSSk........',
    '....ksSSk.kkk...',
    '.....ksSskGGk...',
    '......ksthGgk...',
    '.......khGgk....',
    '......kGGkwk....',
    '......kGgkwWk...',
    '.......kkkxwWk..',
    '..........kxwk..',
    '...........kk...',
  ],
  sickle: [
    '....kkkkkk......',
    '..kkSSSSSSkk....',
    '.kSSssttksSSk...',
    'kSSstkkk.kksSk..',
    'kSstk......ksk..',
    'kSsk........kk..',
    'kSsk............',
    'kSssk...........',
    '.kSssk..........',
    '..kstskk........',
    '...kkgGgk.......',
    '.....kwWwk......',
    '......kwWwk.....',
    '.......kwWwk....',
    '........kwWk....',
    '.........kkk....',
  ],
  scepter: [
    '..kkkkk.........',
    '.kBBBBBk........',
    '.kBkBkBk........',
    '.kBBBBbk........',
    '..kBkBkkk.......',
    '..kkkkgGgk......',
    '.....kgGgk......',
    '......kpPpk.....',
    '.......kpPpk....',
    '........kpPpk...',
    '.........kpPpk..',
    '..........kpPpk.',
    '...........kgGgk',
    '............kgGk',
    '.............kkk',
    '................',
  ],
  instrument: [
    '............kkk.',
    '...........kxWwk',
    '..........kWwxk.',
    '.........kWwk...',
    '........kWwk....',
    '....kkkkWwk.....',
    '..kkWWWywk......',
    '.kWWWwywwk......',
    'kWWwkywwwk......',
    'kWwkxkwwwk......',
    'kWwwywwwxk......',
    'kWwywwwxxk......',
    '.kwwwwxxk.......',
    '..kxxxxk........',
    '...kkkk.........',
    '................',
  ],
  mace: [
    '...kk.kk........',
    '..kSSkSSk.......',
    '.kSSsssSSk......',
    'kSSsssttk.......',
    'kSsssttuSk......',
    '.kssttuuSk......',
    'kSSttuukk.......',
    'kSkkuukWk.......',
    '.k..kkwWwk......',
    '.....kxwWwk.....',
    '......kxwWwk....',
    '.......kxwWwk...',
    '........kxwWwk..',
    '.........kxwWwk.',
    '..........kxwWk.',
    '...........kkk..',
  ],
}

mkdirSync(OUT, { recursive: true })
for (const [name, rows] of Object.entries(ICONS)) {
  if (rows.length !== 16 || rows.some((row) => row.length !== 16)) {
    throw new Error(`${name} : la grille doit faire 16 × 16 (lignes : ${rows.map((row) => row.length).join(',')})`)
  }
  const rects = []
  rows.forEach((row, y) => {
    // les pixels voisins de même couleur fusionnent en un seul rectangle
    for (let x = 0; x < 16; ) {
      const letter = row[x]
      let width = 1
      while (x + width < 16 && row[x + width] === letter) width += 1
      if (letter !== '.') {
        if (!PALETTE[letter]) throw new Error(`${name} : couleur inconnue « ${letter} »`)
        rects.push(`<rect x="${x}" y="${y}" width="${width}" height="1" fill="${PALETTE[letter]}"/>`)
      }
      x += width
    }
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects.join('')}</svg>\n`
  writeFileSync(resolve(OUT, `${name}.svg`), svg)
  console.log('écrit', `${name}.svg`, `${rects.length} rectangles`)
}
