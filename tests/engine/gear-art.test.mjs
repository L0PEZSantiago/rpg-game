import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { encodePng } from '../../scripts/pixel-png.mjs'
import { useGame } from './lib/harness.mjs'

const game = useGame()
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

test('catalogue — chaque icône existe, est distincte et se régénère à l’identique', async () => {
  const { gearPixels } = await game.load('/src/ui/heroes/gearArt.js')
  const seen = new Map()
  for (const g of game.data.GEAR) {
    const png = readFileSync(new URL('../..' + g.icon, import.meta.url))
    const hash = digest(png)
    assert.ok(!seen.has(hash), g.id + ' / ' + seen.get(hash))
    seen.set(hash, g.id)
    if (g.rarity !== 'unique') assert.deepEqual(png, encodePng(48, 48, gearPixels(g)), g.id)
  }
})

test('catalogue — chaque pièce portée se distingue de face et de profil sur chaque classe compatible', async () => {
  const { heroLook, heroStrip } = await game.load('/src/ui/heroes/warriorArt.js')
  const { GEAR, CLASS_WEAPON_TYPES, HERO_SPRITE_FRAMES } = game.data
  for (const [id, weapons] of Object.entries(CLASS_WEAPON_TYPES)) {
    const seen = new Map()
    for (const g of GEAR) {
      const equipment = { [g.slot]: { gearId: g.id } }
      const look = heroLook(id, equipment)
      if (g.weaponType && !weapons.includes(g.weaponType)) {
        assert.equal(look.weapon, null)
        continue
      }
      assert.equal((g.weaponType ? look.weaponModel : look[g.slot])?.id, g.id)
      for (const action of ['idle', 'map-idle']) {
        const { width, rgba } = heroStrip(look, action)
        assert.equal(width, 64 * HERO_SPRITE_FRAMES[action])
        assert.equal(rgba.length, width * 64 * 4)
        const key = action + g.slot + digest(rgba)
        assert.ok(!seen.has(key), [id, action, g.id, seen.get(key)].join(' / '))
        seen.set(key, g.id)
      }
    }
  }
})
