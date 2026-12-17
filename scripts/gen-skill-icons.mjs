// node scripts/gen-skill-icons.mjs [dossier pour la planche de contrôle]
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { Bitmap, hex } from './icons/pixel.mjs'
import { mage, druid, assassin, warrior, archer, necromancer, bard, healer } from './icons/skills.mjs'

const root = fileURLToPath(new URL('../assets/Icons/skills/', import.meta.url))
const rows = [mage, druid, assassin, warrior, archer, necromancer, bard, healer]
const preview = new Bitmap(5 * 60, rows.length * 60)
const seen = new Set()
for (const [y, icons] of rows.entries()) {
  for (const [x, [id, bitmap]] of Object.entries(icons).entries()) {
    const png = bitmap.png()
    const signature = png.toString('base64')
    if (seen.has(signature)) throw Error('Icône en double pour ' + id)
    seen.add(signature)
    const file = join(root, id + '.png')
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, png)
    preview.draw(bitmap, 6 + x * 60, 6 + y * 60)
  }
}
const out = process.argv[2]
if (out) {
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'planche.png'), preview.scaled(2, hex('#291a1a')).png())
}
console.log(seen.size + ' icônes de compétences')
