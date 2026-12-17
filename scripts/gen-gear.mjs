// node scripts/gen-gear.mjs — aucun fichier externe.
import { mkdirSync, writeFileSync } from 'node:fs'
import { MODELS } from '../src/game/data/gearModels.js'
import { gearPixels } from '../src/ui/heroes/gearArt.js'
import { encodePng } from './pixel-png.mjs'
const folder = new URL('../assets/Icons/gear/', import.meta.url)
mkdirSync(folder, { recursive: true })
const icons = new Set()
const filters = new Set()
for (const [id, name, type, design, , tag] of MODELS) {
  const rarity = id.split('_')[1]
  const model = { type, design, rarity, bossId: rarity === 'mythic' ? tag : null }
  const png = encodePng(48, 48, gearPixels(model))
  const key = png.toString('base64')
  if (icons.has(key)) throw Error('Icône en double pour ' + name)
  icons.add(key)
  writeFileSync(new URL(id + '.png', folder), png)
  if (rarity === 'rare' && !filters.has(type)) {
    filters.add(type)
    writeFileSync(new URL(type + '.png', folder), png)
  }
}
console.log(icons.size, 'icônes de pièces et', filters.size, 'icônes de catégories.')
