import { test } from 'node:test'
import assert from 'node:assert/strict'
import { useGame, seeded, saved } from './lib/harness.mjs'

const game = useGame()
test('catalogue — 234 modèles distincts et les douze Uniques', () => {
  const { GEAR, RARITY_ORDER, DROPPABLE_WEAPON_TYPES, ENEMY_TEMPLATES } = game.data
  assert.equal(GEAR.length, 246)
  const normalize = s => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '')
  assert.equal(new Set(GEAR.map(g => normalize(g.name))).size, 246)
  for (const key of ['id', 'icon', 'skin']) assert.equal(new Set(GEAR.map(g => g[key])).size, 246, key)
  for (const g of GEAR) {
    assert.match(g.id, /^[a-z0-9_]+$/)
    assert.ok(g.id.startsWith(g.slot + '_' + g.rarity + '_') && g.value > 0 && g.skin)
    if (g.rarity === 'mythic') assert.ok(ENEMY_TEMPLATES[g.bossId]?.isBoss)
  }
  for (const r of RARITY_ORDER) {
    const models = GEAR.filter(g => g.rarity === r)
    for (const type of [...DROPPABLE_WEAPON_TYPES, 'armor', 'trinket']) {
      const byType = models.filter(g => g.type === type)
      assert.equal(byType.length, ['armor', 'trinket'].includes(type) ? 6 : 3)
      const drops = byType.filter(g => g.origin !== 'forge')
      const choices = Array.from({ length: 60 }, (_, i) => game.data.selectGear(type, r, (i + 0.5) / 60))
      for (const g of drops) assert.equal(choices.filter(x => x === g).length, 60 / drops.length)
      for (const g of drops.filter(g => g.bossId)) {
        for (const n of [0, 0.5, 0.999]) assert.equal(game.data.selectGear(type, r, n, g.bossId).bossId, g.bossId)
      }
    }
  }
  assert.equal(GEAR.filter(g => g.rarity === 'unique').length, 12)
  assert.equal(GEAR.filter(g => g.starter).length, 8)
})

test('catalogue — les 44 modèles de forge ne sortent que de leur recette', () => {
  const { data, engine } = game
  const models = new Set()
  for (const c of data.CLASS_DEFINITIONS) {
    for (const recipe of engine.recipesFor(c.id).filter(r => r.result.kind === 'equipment')) {
      const g = data.GEAR_BY_ID[recipe.result.gearId]
      assert.deepEqual([g.origin, g.name, g.rarity, g.slot, g.value, g.icon],
        ['forge', recipe.name, recipe.rarity, recipe.result.slot, recipe.result.value, recipe.result.icon])
      models.add(g.id)
    }
  }
  assert.equal(models.size, 44)
})

test('catalogue — migration stable de la malle, des bourses, de l’étal, des reliques et du sac', () => seeded(143, () => {
  const { data, engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'mage', difficulty: 'normal' })
  const state = engine.currentMapState(run, 'p1')
  const base = { id: 'old', kind: 'equipment', rarity: 'mythic', name: 'Relique mythique: Empereur des os',
    slot: 'weapon', weaponType: 'sword', value: 832, quality: 'perfect', enhancementLevel: 4, defense: 5,
    attack: 93, bonusStats: { apFlat: 1 }, sockets: [{ id: 'p', kind: 'spirit_stone', bonusStats: { hpFlat: 12 } }] }
  state.lootBags = [{ items: [structuredClone(base)] }]
  state.npcs.push({ role: 'wandering_merchant', id: 'merch', stock: [{ ...base, merchantPrice: 217 }] })
  run.world.camp.storage = [structuredClone(base)]
  const old = [
    base, { ...base, id: 'a', name: 'Baton runique', weaponType: 'staff', rarity: 'common' },
    { ...base, id: 'b', name: 'Dague de nuit', weaponType: 'melee', rarity: 'common' },
    { ...base, id: 'c', name: 'Cuir recousu', slot: 'armor', rarity: 'rare' },
    { ...base, id: 'd', name: 'Épée de maître', rarity: 'rare' },
  ]
  run.players.p1.inventory.push(...old)
  const after = engine.hydrateRun(saved(run))
  const map = engine.currentMapState(after, 'p1')
  const items = after.players.p1.inventory.slice(-old.length)
  for (const item of [items[0], map.lootBags[0].items[0], after.world.camp.storage[0], map.npcs.find(n => n.id === 'merch').stock[0]]) {
    assert.equal(item.gearId, 'weapon_mythic_lame_couronne_de_l_empereur')
    for (const key of Object.keys(base).filter(k => k !== 'name')) assert.deepEqual(item[key], base[key])
  }
  assert.equal(items[1].gearId, data.STARTER_GEAR.mage.id)
  assert.equal(items[2].gearId, data.STARTER_GEAR.assassin.id)
  assert.equal(data.GEAR_BY_ID[items[3].gearId].rarity, 'rare')
  assert.notEqual(items[3].name, 'Cuir recousu')
  assert.equal(items[4].gearId, data.forgedGear('sword', 'rare').id)
  assert.deepEqual(saved(engine.hydrateRun(saved(after))), saved(after))
}))

test('catalogue — la transcendance ne contourne jamais une recette de forge', () => seeded(249, () => {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const hero = run.players.p1
  for (const type of ['armor', 'trinket', 'axe']) {
    const model = data.forgedGear(type, 'uncommon')
    const item = data.assignGear({ kind: 'equipment', id: 'test_' + type, rarity: model.rarity,
      slot: model.slot, quality: 'good', enhancementLevel: 5, sockets: [] }, model)
    hero.inventory.push(item)
    for (let n = 0; n < 100 && item.rarity === 'uncommon'; n++) {
      const result = engine.upgradeItemRarity(run, 'p1', item.id)
      assert.ok(result.ok, result.reason)
      if (!result.success) assert.equal(item.gearId, model.id)
    }
    const next = data.GEAR_BY_ID[item.gearId]
    assert.equal(item.rarity, 'rare')
    assert.equal(next.rarity, item.rarity)
    assert.equal(next.type, type)
    assert.notEqual(next.origin, 'forge')
    assert.equal(next.name, item.name)
    assert.equal(next.icon, item.icon)
  }
}))
