/**
 * La rareté « Unique » : l'arsenal flamboyant des Enfers. Au-dessus du mythique, couleur de lave,
 * cinq bonus, forgeable jusqu'à +10 — et seul Cerbère en laisse : une pièce par joueur présent, pour
 * sa classe, avec un cœur brumeux. Jamais tirée ailleurs, jamais atteinte par transcendance.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
const CLASSES = ['warrior', 'assassin', 'archer', 'mage', 'druid', 'necromancer', 'bard', 'healer']
const pngSize = (file) => {
  const bytes = readFileSync(file)
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}

/** Lance `body` avec un tirage au sort forcé (`value` pour chaque tirage). */
function withRandom(value, body) {
  const random = Math.random
  Math.random = () => value
  try {
    return body()
  } finally {
    Math.random = random
  }
}

/** Une campagne solo (classe au choix) avec une pièce unique dans le sac, et de quoi forger sans compter. */
function withRelic(classId = 'warrior', slot = 'weapon') {
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId, difficulty: 'normal' })
  const me = run.players.p1
  const relic = engine.buildUniqueItem(run, 'p1', slot)
  me.inventory.push(relic)
  me.gold = 1_000_000
  for (const material of ['ore', 'boss_shard', 'obsidian_fragment', 'stability_shard']) me.materials[material] = 500
  return { run, me, relic }
}

test('la rareté Unique : au-dessus du mythique, couleur de lave, hors du tirage', () => {
  const { data } = game
  const unique = data.RARITIES.unique
  assert.deepEqual([unique.id, unique.label], ['unique', 'Unique'])
  // un orange vif : beaucoup de rouge, un vert moyen, presque pas de bleu
  const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(unique.color.slice(at, at + 2), 16))
  assert.ok(red >= 240 && green >= 70 && green <= 150 && blue <= 60, `orange de lave : ${unique.color}`)
  assert.ok(unique.powerMultiplier > data.RARITIES.mythic.powerMultiplier)
  assert.ok(unique.valueMultiplier > data.RARITIES.mythic.valueMultiplier)
  assert.equal(data.UNIQUE_RARITY, 'unique')
  assert.ok(!data.RARITY_ORDER.includes('unique'), 'elle ne se tire pas et ne se transcende pas')
  assert.deepEqual(data.RARITY_RANKING, [...data.RARITY_ORDER, 'unique'], 'mais elle se classe après le mythique')
  assert.equal(data.EQUIPMENT_RARITY_DROP_WEIGHTS.unique, undefined, 'aucun poids dans le butin ordinaire')

  // meilleure que le mythique, à qualité égale
  for (const table of [data.WEAPON_ATTACK_RANGES, data.ARMOR_DEFENSE_RANGES, data.TRINKET_STAT_RANGES]) {
    for (const quality of ['poor', 'good', 'perfect']) {
      assert.ok(table.unique[quality][0] > table.mythic[quality][1], `${quality} : ${table.unique[quality]} contre ${table.mythic[quality]}`)
    }
  }
  assert.ok(data.ARMOR_PERFECT_ATTACK_BONUS.unique > data.ARMOR_PERFECT_ATTACK_BONUS.mythic)
  assert.deepEqual(data.RARITY_BONUS_RULES.unique, { min: 5, max: 5 }, 'cinq bonus')
  assert.equal(data.RARITY_BONUS_RULES.mythic.max, 3)
  assert.deepEqual([data.SOCKET_RULES_BY_RARITY.unique.min, data.SOCKET_RULES_BY_RARITY.unique.max, data.SOCKET_CAP_BY_RARITY.unique], [3, 3, 3])
})

test('l’arsenal flamboyant : une arme par type manié, une armure, deux bijoux — chacun son dessin', () => {
  const { data } = game
  const gear = data.UNIQUE_GEAR
  const wielded = new Set(Object.values(data.CLASS_WEAPON_TYPES).flat())
  for (const type of wielded) assert.ok(gear.weapon[type], `une arme unique de type ${type}`)
  for (const type of Object.keys(gear.weapon)) assert.ok(data.WEAPON_TYPES[type], `${type} est un type d’arme connu`)
  assert.equal(gear.armor.length, 1)
  assert.equal(gear.trinket.length, 2)
  const all = [...Object.values(gear.weapon), ...gear.armor, ...gear.trinket]
  assert.equal(new Set(all.map((entry) => entry.name)).size, all.length, 'pas deux pièces du même nom')
  assert.equal(new Set(all.map((entry) => entry.icon)).size, all.length, 'pas deux pièces avec le même dessin')
  for (const entry of all) {
    assert.match(entry.name, /^\S+ flamboyante? des Enfers$/, entry.name)
    assert.match(entry.icon, /^\/assets\/Icons\/unique\/[a-z]+\.png$/)
    const file = `.${entry.icon}`
    assert.ok(existsSync(file), `${entry.icon} existe`)
    assert.deepEqual(pngSize(file), [48, 48], `${entry.icon} : 48×48 comme les autres icônes d’armes`)
  }
  // les noms que l'on a demandés
  assert.equal(gear.armor[0].name, 'Armure flamboyante des Enfers')
  assert.equal(gear.weapon.sword.name, 'Épée flamboyante des Enfers')
  assert.equal(gear.weapon.dagger.name, 'Dague flamboyante des Enfers')
  assert.equal(gear.weapon.instrument.name, 'Luth flamboyant des Enfers')
})

test('une pièce unique : pour la classe de celui qui la reçoit, cinq bonus, trois châsses, jamais de piètre qualité', () => {
  const { engine, data } = game
  seeded(11, () => {
    for (const classId of CLASSES) {
      const run = engine.createRun({ name: 'Ana', classId, difficulty: 'normal' })
      const slots = new Set()
      const types = new Set()
      const qualities = new Set()
      for (let n = 0; n < 60; n += 1) {
        const item = engine.buildUniqueItem(run, 'p1')
        slots.add(item.slot)
        qualities.add(item.quality)
        assert.deepEqual([item.kind, item.rarity], ['equipment', 'unique'])
        assert.ok(data.canWield(classId, item), `${classId} peut manier ${item.name}`)
        assert.equal(item.affixes.length, 5, 'cinq bonus')
        assert.equal(Object.keys(item.bonusStats).length, 5, 'cinq bonus différents')
        assert.equal(item.sockets.length, 3)
        assert.match(item.icon, /\/assets\/Icons\/unique\//)
        assert.ok(item.value > 0)
        if (item.slot === 'weapon') {
          types.add(item.weaponType)
          assert.equal(item.name, data.UNIQUE_GEAR.weapon[item.weaponType].name)
          assert.equal(item.icon, data.UNIQUE_GEAR.weapon[item.weaponType].icon)
          const [low, high] = [data.WEAPON_ATTACK_RANGES.unique.good[0], data.WEAPON_ATTACK_RANGES.unique.perfect[1]]
          assert.ok(item.attack >= low && item.attack <= high, `attaque ${item.attack}`)
        } else {
          assert.ok(data.UNIQUE_GEAR[item.slot].some((entry) => entry.name === item.name && entry.icon === item.icon))
          assert.equal(item.weaponType, undefined)
        }
        if (item.slot === 'armor') assert.ok(item.defense >= data.ARMOR_DEFENSE_RANGES.unique.good[0])
      }
      assert.deepEqual([...slots].sort(), ['armor', 'trinket', 'weapon'], `${classId} : arme, armure ou bijou`)
      assert.deepEqual([...types].sort(), [...data.CLASS_WEAPON_TYPES[classId]].sort(), `${classId} : tous ses types d’armes, et eux seuls`)
      assert.ok(!qualities.has('poor'), 'jamais de piètre qualité')
      assert.deepEqual([...qualities].sort(), ['good', 'perfect'])
      // on peut l'équiper, et elle compte
      const weapon = engine.buildUniqueItem(run, 'p1', 'weapon')
      run.players.p1.inventory.push(weapon)
      const before = engine.derivedStats(run, 'p1').attack
      assert.equal(engine.equipItem(run, 'p1', weapon.id).ok, true)
      assert.ok(engine.derivedStats(run, 'p1').attack > before, `${classId} frappe plus fort avec ${weapon.name}`)
      assert.deepEqual(campaignProblems(engine, run), [])
    }
  })
})

test('ses bonus sont plus forts que ceux d’une pièce mythique', () => {
  const { engine, data } = game
  assert.ok(engine.UNIQUE_RULES.bonusScale > 1.15)
  // (à tirage égal — le plus haut de chaque bonus — et à niveau égal)
  const { run } = withRelic()
  const item = withRandom(0.999999, () => engine.buildUniqueItem(run, 'p1', 'armor'))
  let better = 0
  for (const [key, value] of Object.entries(item.bonusStats)) {
    const bonus = data.EQUIPMENT_BONUS_POOL.find((entry) => entry.key === key)
    const top = bonus.percent ? Number.parseFloat((bonus.max * 1.15).toFixed(3)) : Math.round(bonus.max * 1.15 * (1 + run.players.p1.level * 0.02))
    // (les tout petits bonus entiers s'arrondissent au même chiffre : jamais moins, presque toujours plus)
    assert.ok(value >= top, `${bonus.label} : ${value} contre ${top} au mieux sur du mythique`)
    if (value > top) better += 1
  }
  assert.ok(better >= 3, `${better} bonus sur cinq dépassent le meilleur tirage mythique`)
})

test('forge : une pièce unique monte jusqu’à +10, les autres s’arrêtent à +5', () => {
  const { engine, data } = game
  const { run, me, relic } = withRelic('warrior', 'weapon')
  assert.equal(engine.maxEnhancementLevel(relic), 10)
  for (const rarity of data.RARITY_ORDER) assert.equal(engine.maxEnhancementLevel({ rarity }), 5, rarity)
  const base = relic.attack
  const rates = []
  for (let level = 0; level < 10; level += 1) {
    const info = engine.upgradeCostInfo(run, 'p1', relic.id)
    assert.ok(info, `+${level} → +${level + 1} : un coût`)
    assert.equal(info.canAfford, true)
    rates.push(info.successRate)
    const gold = me.gold
    const stock = { ...me.materials }
    const done = withRandom(0, () => engine.upgradeItem(run, 'p1', relic.id, false))
    assert.deepEqual([done.ok, done.success, done.newLevel], [true, true, level + 1])
    assert.equal(me.gold, gold - info.goldCost, 'l’or est dépensé')
    for (const [material, quantity] of Object.entries(info.materials)) assert.equal(me.materials[material], stock[material] - quantity, `${material} dépensé`)
    assert.equal(relic.attack, base + 2 * (level + 1), 'deux points d’attaque par palier')
  }
  assert.equal(relic.enhancementLevel, 10)
  assert.equal(engine.itemDisplayName(relic), `${relic.name} +10`)
  assert.equal(engine.upgradeCostInfo(run, 'p1', relic.id), null, 'plus rien à améliorer')
  const over = engine.upgradeItem(run, 'p1', relic.id, false)
  assert.equal(over.ok, false)
  assert.match(over.reason, /\+10/)
  // de plus en plus risqué, de plus en plus cher
  for (let n = 1; n < rates.length; n += 1) assert.ok(rates[n] <= rates[n - 1], `taux : ${rates.join(', ')}`)
  assert.ok(rates.at(-1) <= 0.3 && rates.at(-1) > 0)

  // une pièce mythique s'arrête toujours à +5
  const mythic = { id: 'm1', kind: 'equipment', slot: 'weapon', weaponType: 'sword', name: 'Lame', rarity: 'mythic', quality: 'good', attack: 30, defense: 0, value: 100, enhancementLevel: 5, baseAttack: 20, baseDefense: 0 }
  me.inventory.push(mythic)
  assert.equal(engine.upgradeCostInfo(run, 'p1', mythic.id), null)
  assert.match(engine.upgradeItem(run, 'p1', mythic.id, false).reason, /\+5/)
})

test('forge d’une pièce unique : un échec la fait reculer et ne rend rien ; deux éclats de stabilité à partir de +5', () => {
  const { engine } = game
  const { run, me, relic } = withRelic('mage', 'weapon')
  const base = relic.attack
  for (let level = 0; level < 7; level += 1) withRandom(0, () => engine.upgradeItem(run, 'p1', relic.id, false))
  assert.equal(relic.enhancementLevel, 7)
  // raté, sans protection : -1, tout est dépensé
  const info = engine.upgradeCostInfo(run, 'p1', relic.id)
  const gold = me.gold
  const shards = me.materials.boss_shard
  const failed = withRandom(0.999999, () => engine.upgradeItem(run, 'p1', relic.id, false))
  assert.deepEqual([failed.ok, failed.success, failed.newLevel], [true, false, 6])
  assert.equal(relic.attack, base + 12)
  assert.equal(me.gold, gold - info.goldCost)
  assert.equal(me.materials.boss_shard, shards - info.materials.boss_shard)
  // raté, protégé : le niveau tient, et il en coûte deux éclats de stabilité
  assert.equal(engine.stabilityShardCost(relic), 2, 'deux éclats à partir de +5')
  const stock = me.materials.stability_shard
  const kept = withRandom(0.999999, () => engine.upgradeItem(run, 'p1', relic.id, true))
  assert.deepEqual([kept.success, kept.protectedByShard, kept.newLevel], [false, true, 6])
  assert.equal(me.materials.stability_shard, stock - 2)
  me.materials.stability_shard = 1
  assert.match(engine.upgradeItem(run, 'p1', relic.id, true).reason, /2× Éclat de stabilité/)
  // en dessous de +5, un seul
  const fresh = engine.buildUniqueItem(run, 'p1', 'armor')
  me.inventory.push(fresh)
  for (let level = 0; level < 3; level += 1) withRandom(0, () => engine.upgradeItem(run, 'p1', fresh.id, false))
  assert.equal(engine.stabilityShardCost(fresh), 1)
  assert.equal(fresh.defense, fresh.baseDefense + 6, 'une armure gagne deux points de défense par palier')
})

test('rien ne mène à l’Unique par la forge : ni une pièce mythique +5, ni une pièce unique', () => {
  const { engine } = game
  const { run, me, relic } = withRelic()
  me.materials.misty_heart = 9
  const mythic = { id: 'm1', kind: 'equipment', slot: 'armor', name: 'Cuirasse', rarity: 'mythic', quality: 'good', attack: 0, defense: 30, value: 100, enhancementLevel: 5, baseAttack: 0, baseDefense: 20 }
  me.inventory.push(mythic)
  assert.equal(engine.rarityUpgradeCostInfo(run, 'p1', mythic.id), null)
  assert.equal(engine.upgradeItemRarity(run, 'p1', mythic.id).ok, false)
  assert.equal(mythic.rarity, 'mythic')
  for (let level = 0; level < 10; level += 1) {
    withRandom(0, () => engine.upgradeItem(run, 'p1', relic.id, false))
    assert.equal(engine.rarityUpgradeCostInfo(run, 'p1', relic.id), null, `unique +${level + 1} : pas de transcendance`)
    assert.equal(engine.upgradeItemRarity(run, 'p1', relic.id).ok, false)
  }
  assert.equal(relic.rarity, 'unique')
  assert.equal(me.materials.misty_heart, 9, 'aucun cœur brumeux dépensé')
})

test('le butin ordinaire ne donne jamais d’Unique : coffres mythiques, boss et monstres', () => {
  const { engine, data } = game
  seeded(5, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const me = run.players.p1
    const mapId = data.MAP_ORDER.at(-1)
    engine.navigateToMap(run, 'p1', mapId)
    const state = run.world.maps[mapId]
    const rarities = new Set()
    for (let n = 0; n < 150; n += 1) {
      const chest = { id: `c${n}`, x: me.position.x, y: me.position.y, opened: false, rarityBias: 'mythic', reward: true }
      state.chests.push(chest)
      const opened = engine.openNearbyChest(run, 'p1', chest)
      assert.equal(opened.ok, true, opened.reason)
      for (const item of opened.loots ?? []) rarities.add(item.rarity)
      me.inventory = []
    }
    assert.ok(rarities.has('mythic'), `les coffres donnent du mythique : ${[...rarities].join(', ')}`)
    assert.ok(!rarities.has('unique'), 'jamais d’Unique')
  })
})

test('une pièce unique se vend et se recycle mieux qu’une mythique ; elle traverse une sauvegarde', () => {
  const { engine } = game
  seeded(3, () => {
    const { run, me, relic } = withRelic('bard', 'weapon')
    const twin = { ...relic, id: 'twin', rarity: 'mythic' }
    assert.ok(engine.sellValueForItem(relic) > engine.sellValueForItem(twin))
    for (let level = 0; level < 7; level += 1) withRandom(0, () => engine.upgradeItem(run, 'p1', relic.id, false))
    const loaded = engine.hydrateRun(saved(run))
    const again = loaded.players.p1.inventory.find((item) => item.id === relic.id)
    assert.deepEqual(saved(again), saved(relic), 'la pièce, son +7, ses bonus et son dessin')
    assert.deepEqual(campaignProblems(engine, loaded), [])
    // recyclée : beaucoup de matériaux, et toujours des éclats de boss
    const shards = me.materials.boss_shard
    const ore = me.materials.ore
    const recycled = engine.recycleItem(run, 'p1', relic.id)
    assert.equal(recycled.ok, true, recycled.reason)
    assert.ok(me.materials.boss_shard > shards, 'des éclats de boss')
    assert.ok(me.materials.ore >= ore + 10, 'au moins dix minerais')
    assert.ok(!me.inventory.some((item) => item.id === relic.id))
  })
})
