import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as art from '../../scripts/icons/skills.mjs'
import { useGame } from './lib/harness.mjs'

const game = useGame()

test('chaque compétence et chaque sort de terrain affiche son propre dessin de 48 × 48', async () => {
  const { skillIcon } = await game.load('/src/ui/icons/glyphs.js')
  const seen = new Set()
  for (const cls of game.data.CLASS_DEFINITIONS) {
    const field = game.data.FIELD_SKILLS[cls.id]
    const entries = cls.skills.map(skill => [skill.id, skillIcon(skill, cls.id)])
    entries.push([`field/${cls.id}`, field.icon])
    for (const [id, icon] of entries) {
      assert.equal(icon, `/assets/Icons/skills/${id}.png`, id)
      const png = readFileSync(new URL('../..' + icon, import.meta.url))
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [48, 48], id)
      assert.ok(png.equals(art[cls.id][id].png()), `Relancer scripts/gen-skill-icons.mjs pour ${id}`)
      const signature = png.toString('base64')
      assert.ok(!seen.has(signature), `Dessin en double pour ${id}`)
      seen.add(signature)
    }
  }
})
