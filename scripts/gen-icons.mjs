// Génère les icônes des menus et des talents, en pixel art dessiné par script.
//
//   node scripts/gen-icons.mjs                 → assets/Icons/menu/*.png, assets/Icons/passives/*.png,
//                                                src/ui/icons/generated-icons.js
//   node scripts/gen-icons.mjs --apercu <dossier>  → en plus, des planches agrandies pour relire les dessins
//
// Chaque talent a son icône (voir scripts/icons/passives.mjs) : un motif qui dit l'effet, un petit
// emblème qui le précise, une couronne pour les talents majeurs. Le script refuse un talent sans
// icône, un motif inconnu, ou deux icônes identiques.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { Bitmap, hex } from './icons/pixel.mjs'
import { ICON_SIZE as SIZE, menuBitmap, passiveBitmap } from './icons/compose.mjs'
import { ACCENT, MAIN } from './icons/motifs.mjs'
import { MENU, MENU_HAND_DRAWN } from './icons/menus.mjs'
import { PASSIVE_ICONS } from './icons/passives.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ICONS = path.join(ROOT, 'assets/Icons')

const tree = JSON.parse(readFileSync(path.join(ROOT, 'src/game/skilltree.json'), 'utf8'))
const classesSource = readFileSync(path.join(ROOT, 'src/game/data/classes.js'), 'utf8')
const innateIds = [...classesSource.matchAll(/id: '(innate_[a-z_]+)'/g)].map((match) => match[1])

/* ───────────── Vérifications ───────────── */
const problems = []
const passives = []
for (const entry of tree.passiveTrees) {
  for (const branch of entry.branches) {
    for (const passive of branch.passives) passives.push({ id: passive.id, major: passive.tier === 'major', className: entry.class, branch: branch.id })
  }
}
for (const id of innateIds) passives.push({ id, major: false, innate: true })

for (const passive of passives) {
  const spec = PASSIVE_ICONS[passive.id]
  if (!spec) { problems.push(`talent sans icône : ${passive.id}`); continue }
  const [main, accent] = spec
  if (!MAIN[main]) problems.push(`${passive.id} : motif inconnu « ${main} »`)
  if (accent && !ACCENT[accent]) problems.push(`${passive.id} : emblème inconnu « ${accent} »`)
}
const known = new Set(passives.map((passive) => passive.id))
for (const id of Object.keys(PASSIVE_ICONS)) if (!known.has(id)) problems.push(`icône pour un talent qui n'existe pas : ${id}`)
const recipes = new Map()
for (const [id, spec] of Object.entries(PASSIVE_ICONS)) {
  const key = `${spec[0]}|${spec[2] ?? ''}|${spec[1] ?? ''}`
  if (recipes.has(key)) problems.push(`même dessin pour ${recipes.get(key)} et ${id}`)
  recipes.set(key, id)
}
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}

/* ───────────── Dessin ───────────── */
function writeAll(dir, entries, keep = new Set()) {
  const kept = [...keep].map((name) => [name, readFileSync(path.join(dir, `${name}.png`))])
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const [name, png] of kept) writeFileSync(path.join(dir, `${name}.png`), png)
  const seen = new Map()
  for (const [name, bmp] of entries) {
    if (keep.has(name)) continue
    const png = bmp.png()
    const digest = createHash('sha1').update(bmp.d).digest('hex')
    if (seen.has(digest)) throw new Error(`icônes identiques : ${seen.get(digest)} et ${name}`)
    seen.set(digest, name)
    writeFileSync(path.join(dir, `${name}.png`), png)
  }
}

const passiveEntries = passives.map((passive) => [passive.id, passiveBitmap(PASSIVE_ICONS[passive.id], passive.major)])
const menuEntries = Object.keys(MENU).map((name) => [name, menuBitmap(name)])
writeAll(path.join(ICONS, 'passives'), passiveEntries)
writeAll(path.join(ICONS, 'menu'), menuEntries, MENU_HAND_DRAWN)

const camel = (name) => name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
const generated = `// Généré par scripts/gen-icons.mjs : ne pas modifier à la main.
/** Talents qui ont leur propre icône dans /assets/Icons/passives/<id>.png. */
export const PASSIVE_ICON_IDS = new Set([
${passives.map((passive) => `  '${passive.id}',`).join('\n')}
])

/** Icônes des menus (barre du jeu, menu, écran-titre). */
export const MENU_ICONS = {
${Object.keys(MENU).map((name) => `  ${camel(name)}: '/assets/Icons/menu/${name}.png',`).join('\n')}
}
`
writeFileSync(path.join(ROOT, 'src/ui/icons/generated-icons.js'), generated)
console.log(`${passiveEntries.length} icônes de talent, ${menuEntries.length} icônes de menu.`)

/* ───────────── Planches de relecture ───────────── */
const previewAt = process.argv.indexOf('--apercu')
if (previewAt > 0) {
  const dir = process.argv[previewAt + 1]
  mkdirSync(dir, { recursive: true })
  const K = 4
  const cell = SIZE * K + 12
  const board = (entries, cols, file) => {
    const rows = Math.ceil(entries.length / cols)
    const out = new Bitmap(cols * cell + 12, rows * cell + 12)
    for (let i = 0; i < out.d.length; i += 4) out.d.set(hex('#241a12'), i)
    entries.forEach(([, bmp], i) => out.draw(bmp.scaled(K, hex('#4a3626')), 12 + (i % cols) * cell, 12 + Math.floor(i / cols) * cell))
    writeFileSync(path.join(dir, file), out.png())
  }
  board(menuEntries, 7, 'menus.png')
  for (const entry of tree.passiveTrees) {
    const ids = entry.branches.flatMap((branch) => branch.passives.map((passive) => passive.id))
    board(ids.map((id) => passiveEntries.find(([name]) => name === id)), 9, `talents-${entry.class.normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase()}.png`)
  }
  board(passiveEntries.filter(([id]) => id.startsWith('innate_')), 8, 'talents-innes.png')
  console.log(`planches dans ${dir} : ${readdirSync(dir).join(', ')}`)
}
