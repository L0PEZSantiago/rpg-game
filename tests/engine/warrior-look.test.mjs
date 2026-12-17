import { Buffer } from 'node:buffer'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { useGame } from './lib/harness.mjs'

const game = useGame()
const art = () => game.load('/src/ui/heroes/warriorArt.js')
const weapon = (weaponType, rarity = 'rare') => ({ kind: 'equipment', slot: 'weapon', weaponType, rarity })

test('Guerrier — les dix bandes sont complètes, chaque pose tient dans sa case', async () => {
  const { warriorLook, warriorStrip } = await art()
  const frames = game.data.HERO_SPRITE_FRAMES
  assert.equal(Object.keys(frames).length, 10)
  for (const gear of [{}, ...['sword', 'axe'].map(type => ({ weapon: weapon(type, 'unique'), armor: { rarity: 'unique' } }))]) {
    for (const [action, count] of Object.entries(frames)) {
      const { rgba, width, height } = warriorStrip(warriorLook(gear), action)
      assert.equal(width, count * 64)
      assert.equal(height, 64)
      assert.equal(rgba.length, width * height * 4)
      for (let frame = 0; frame < count; frame++) {
        let pixels = 0
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            if (!rgba[4 * (y * width + frame * 64 + x) + 3]) continue
            assert.ok(x > 0 && x < 63 && y > 0 && y < 63, action + ' touche le bord')
            pixels++
          }
        }
        assert.ok(pixels > 200, action + ' est vide')
      }
    }
  }
})

test('Guerrier — armes, tenues, bijou et couleurs de groupe sont visibles de face et de profil', async () => {
  const { warriorLook, warriorStrip } = await art()
  for (const action of Object.keys(game.data.HERO_SPRITE_FRAMES)) {
    const draw = (gear, banner) => Buffer.from(warriorStrip(warriorLook(gear, banner), action).rgba).toString('base64')
    const weapons = [draw({}), ...['axe', 'sword'].map(type => draw({ weapon: weapon(type) }))]
    assert.equal(new Set(weapons).size, 3, action)
    const armor = game.data.RARITY_RANKING.map(rarity => draw({ armor: { rarity } }))
    assert.equal(new Set([draw({}), ...armor]).size, 8, action)
    assert.equal(new Set([0, 1, 2, 3].map(rank => draw({}, rank))).size, 4, action)
    assert.ok(draw({ trinket: { rarity: 'epic' } }) !== draw({}), action + ' masque le bijou')
  }
})

test('Guerrier — anciennes armes et sauvegardes lisibles sans modifier un objet', async () => {
  const { warriorLook, warriorStrip } = await art()
  const { wornSprites } = await game.load('/src/ui/heroes/wornSprites.js')
  const axe = Object.freeze({ ...weapon('melee'), name: 'Fendoir des catacombes' })
  assert.equal(warriorLook({ weapon: axe }).weapon, 'axe')
  assert.equal(warriorLook(null).weapon, null)
  for (const file of ['v1-camp-with-return', 'v1-loot-window']) {
    const { player } = JSON.parse(readFileSync(new URL('./fixtures/' + file + '.json', import.meta.url)))
    const before = JSON.stringify(player)
    const look = warriorLook(player.equipment)
    assert.equal(look.weapon, 'sword')
    assert.equal(look.suit, 2)
    assert.ok(warriorStrip(look, 'map-idle').rgba.some(Boolean))
    assert.ok(wornSprites(player) === wornSprites(structuredClone(player)))
    assert.equal(JSON.stringify(player), before)
  }
  assert.deepEqual(Object.keys(wornSprites({ classId: 'mage' })), Object.keys(game.data.heroSprites('mage')))
})
