/**
 * Icônes dessinées par script (scripts/gen-icons.mjs) : chaque talent a la sienne, chaque entrée
 * des menus aussi. Ces tests relisent les fichiers sur le disque : présents, à jour avec les dessins
 * (sinon : « node scripts/gen-icons.mjs »), tous différents, et chaque icône de menu sert quelque part.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { menuBitmap, passiveBitmap } from '../../scripts/icons/compose.mjs'
import { ACCENT, MAIN } from '../../scripts/icons/motifs.mjs'
import { MENU, MENU_HAND_DRAWN } from '../../scripts/icons/menus.mjs'
import { PASSIVE_ICONS } from '../../scripts/icons/passives.mjs'
import { MENU_ICONS, PASSIVE_ICON_IDS } from '../../src/ui/icons/generated-icons.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const tree = JSON.parse(readFileSync(path.join(ROOT, 'src/game/skilltree.json'), 'utf8'))
const classesSource = readFileSync(path.join(ROOT, 'src/game/data/classes.js'), 'utf8')
const innateIds = [...classesSource.matchAll(/id: '(innate_[a-z_]+)'/g)].map((match) => match[1])

const treePassives = tree.passiveTrees.flatMap((entry) =>
  entry.branches.flatMap((branch) => branch.passives.map((passive) => ({ ...passive, className: entry.class }))))
const allIds = [...treePassives.map((passive) => passive.id), ...innateIds]
const majorIds = new Set(treePassives.filter((passive) => passive.tier === 'major').map((passive) => passive.id))

function pngSize(file) {
  const head = readFileSync(file).subarray(0, 24)
  assert.equal(head.subarray(1, 4).toString('latin1'), 'PNG', `${file} est un PNG`)
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) }
}

test('chaque talent des huit arbres, et chaque talent inné, a son icône de 24 × 24 sur le disque', () => {
  assert.equal(treePassives.length, 216, '8 classes × 3 branches × 9 talents')
  assert.equal(innateIds.length, 8, 'un talent inné par classe')
  const dir = path.join(ROOT, 'assets/Icons/passives')
  for (const id of allIds) {
    assert.ok(PASSIVE_ICONS[id], `${id} a un dessin`)
    const [main, accent] = PASSIVE_ICONS[id]
    assert.ok(MAIN[main], `${id} : motif « ${main} » connu`)
    if (accent) assert.ok(ACCENT[accent], `${id} : emblème « ${accent} » connu`)
    const file = path.join(dir, `${id}.png`)
    assert.ok(existsSync(file), `${file} existe`)
    assert.deepEqual(pngSize(file), { width: 24, height: 24 }, id)
  }
  assert.deepEqual([...PASSIVE_ICON_IDS].sort(), [...allIds].sort(), 'le jeu connaît exactement ces talents')
  assert.deepEqual(readdirSync(dir).sort(), allIds.map((id) => `${id}.png`).sort(), 'aucun fichier en trop')
})

test('les fichiers sont à jour avec les dessins (sinon : node scripts/gen-icons.mjs)', () => {
  for (const id of allIds) {
    const expected = passiveBitmap(PASSIVE_ICONS[id], majorIds.has(id)).png()
    const actual = readFileSync(path.join(ROOT, `assets/Icons/passives/${id}.png`))
    assert.ok(expected.equals(actual), `assets/Icons/passives/${id}.png ne correspond plus à son dessin`)
  }
  for (const name of Object.keys(MENU)) {
    if (MENU_HAND_DRAWN.has(name)) continue // dessinée à la main : le générateur la garde telle quelle
    const expected = menuBitmap(name).png()
    const actual = readFileSync(path.join(ROOT, `assets/Icons/menu/${name}.png`))
    assert.ok(expected.equals(actual), `assets/Icons/menu/${name}.png ne correspond plus à son dessin`)
  }
})

test('deux talents n’ont jamais la même icône ; un talent majeur porte une couronne', () => {
  const seen = new Map()
  for (const id of allIds) {
    const bmp = passiveBitmap(PASSIVE_ICONS[id], majorIds.has(id))
    const digest = createHash('sha1').update(bmp.d).digest('hex')
    assert.ok(!seen.has(digest), `${seen.get(digest)} et ${id} ont la même icône`)
    seen.set(digest, id)
  }
  assert.equal(majorIds.size, 24, 'un talent majeur au bout de chaque branche')
  for (const id of majorIds) {
    const crowned = passiveBitmap(PASSIVE_ICONS[id], true)
    const plain = passiveBitmap(PASSIVE_ICONS[id], false)
    assert.notDeepEqual(crowned.d, plain.d, `${id} : la couronne se voit`)
    // la couronne est dorée, dans le coin haut gauche
    let gold = 0
    for (let y = 0; y < 9; y += 1) {
      for (let x = 0; x < 10; x += 1) {
        const i = (y * 24 + x) * 4
        if (crowned.d[i + 3] && crowned.d[i] > 180 && crowned.d[i + 1] > 120 && crowned.d[i + 2] < 120) gold += 1
      }
    }
    assert.ok(gold >= 8, `${id} : couronne dorée en haut à gauche (${gold} pixels dorés)`)
  }
})

test('chaque icône de menu existe et sert : barre du jeu, volet du téléphone, menu, écran-titre, en-têtes', () => {
  const sources = ['src/App.vue', 'src/ui/screens/TitleScreen.vue', 'src/ui/screens/InventoryPanel.vue', 'src/ui/screens/SkillsPanel.vue',
    'src/ui/screens/PassiveTree.vue', 'src/ui/screens/CharacterSheet.vue', 'src/ui/screens/QuestJournal.vue']
    .map((file) => readFileSync(path.join(ROOT, file), 'utf8')).join('\n')
  assert.deepEqual(Object.keys(MENU_ICONS).length, Object.keys(MENU).length)
  for (const [key, src] of Object.entries(MENU_ICONS)) {
    const file = path.join(ROOT, src.replace(/^\//, ''))
    assert.ok(existsSync(file), `${src} existe`)
    const size = pngSize(file)
    const name = src.split('/').pop().replace('.png', '')
    if (MENU_HAND_DRAWN.has(name)) assert.ok(size.width === size.height && size.width >= 24 && size.width <= 48, `${key} : carrée, ${size.width} px`)
    else assert.deepEqual(size, { width: 24, height: 24 }, key)
    assert.ok(sources.includes(`MENU_ICONS.${key}`), `l’icône « ${key} » sert dans un menu`)
  }
  // la barre du jeu : chaque entrée prend son icône dans MENU_ICONS (sauf « Héros », qui montre la classe)
  const app = readFileSync(path.join(ROOT, 'src/App.vue'), 'utf8')
  const dock = app.slice(app.indexOf('const dockActions = computed'), app.indexOf('const dockGroupView'))
  for (const id of ['inventory', 'skills', 'passives', 'stats', 'quests', 'coop', 'menu', 'gear']) {
    const entry = dock.slice(dock.indexOf(`id: '${id}'`), dock.indexOf(`id: '${id}'`) + 160)
    assert.match(entry, /icon: MENU_ICONS\.[a-zA-Z]+/, `entrée « ${id} » de la barre`)
  }
  const title = readFileSync(path.join(ROOT, 'src/ui/screens/TitleScreen.vue'), 'utf8')
  const more = title.slice(title.indexOf('const moreActions'), title.indexOf('const moreActions') + 900)
  for (const id of ['campaigns', 'coop', 'tutorial', 'lore', 'history']) {
    const entry = more.slice(more.indexOf(`id: '${id}'`), more.indexOf(`id: '${id}'`) + 120)
    assert.match(entry, /icon: MENU_ICONS\.[a-zA-Z]+/, `médaillon « ${id} » de l’écran-titre`)
  }
})

test('le générateur garde les icônes de menu dessinées à la main', () => {
  for (const name of MENU_HAND_DRAWN) {
    assert.ok(MENU[name], `${name} est une entrée de menu`)
    const file = path.join(ROOT, `assets/Icons/menu/${name}.png`)
    assert.ok(existsSync(file), `${file} existe`)
    assert.ok(!menuBitmap(name).png().equals(readFileSync(file)), `${name} : c'est bien le dessin à la main, pas celui du script`)
  }
})
