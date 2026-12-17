/**
 * Pierres de refonte et table d'enchantement.
 *
 * Une pierre de refonte défait les bonus aléatoires d'une pièce et en tire de nouveaux. Il en existe
 * une par rareté qui porte de tels bonus (épique, légendaire, mythique, unique) ; elle vaut pour les
 * pièces de sa rareté et en dessous. On en trouve une fois sur vingt sur un boss vaincu et dans un
 * coffre ouvert, à une rareté qui suit le rang de la carte (l'autel assiégé, lui, en donne une à
 * chacun : voir events.test.mjs). Elles servent au campement, à la table d'enchantement : niveau 1,
 * refondre ; niveau 2, garder un bonus ; niveau 3, voir deux tirages et garder le préféré.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

/** Les pierres de refonte de `me`, par rareté (celles qu'il a). */
function stonesOf(me) {
  const { data } = game
  return Object.fromEntries(data.REFORGE_RULES.rarities.map((rarity) => [rarity, me.materials[data.reforgeStoneKey(rarity)] ?? 0]).filter(([, owned]) => owned > 0))
}
const total = (counts) => Object.values(counts).reduce((sum, value) => sum + value, 0)

/** Une pièce d'équipement faite main : forgée +2, une pierre d'esprit sertie, des bonus aléatoires donnés. */
function piece(id, rarity, bonuses = []) {
  return {
    id,
    kind: 'equipment',
    slot: 'trinket',
    name: `Anneau ${id}`,
    rarity,
    attack: 3,
    defense: 2,
    baseAttack: 1,
    baseDefense: 2,
    enhancementLevel: 2,
    quality: 'good',
    value: 100 + bonuses.length * 24,
    sockets: [{ rarity: 'rare', bonusStats: { attackFlat: 2 }, affixes: ['+2 Dégâts'], name: 'Pierre vive' }, null],
    ...(rarity === 'unique' ? { uniqueEffect: { id: 'braise', label: 'Braise vive' } } : {}),
    bonusStats: bonuses.length ? Object.fromEntries(bonuses.map(([key, value]) => [key, value])) : null,
    affixes: bonuses.map(([key, value]) => `+${value} ${key}`),
  }
}

/** Tout ce que la refonte ne doit pas toucher. */
const fixedPart = (item) => JSON.stringify({ ...item, bonusStats: null, affixes: null, value: null })

/** Une campagne dont tout le groupe est au campement, la table d'enchantement au niveau `level`. */
function atTable(level = 1, players = 1) {
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: `Ami ${index + 1}`, classId: 'mage' })
  run.world.camp.buildings.enchanting.level = level
  for (const pid of run.playerOrder) engine.enterHub(run, pid, null)
  return run
}

/** `quantity` pierres de chaque rareté pour `me`. */
function giveStones(me, quantity = 50) {
  const { data } = game
  for (const rarity of data.REFORGE_RULES.rarities) me.materials[data.reforgeStoneKey(rarity)] = quantity
}

test('une pierre de refonte par rareté à bonus aléatoires, et sa rareté suit le rang de la carte', () => {
  const { engine, data } = game
  const rules = data.REFORGE_RULES
  assert.deepEqual([...rules.rarities], ['epic', 'legendary', 'mythic', 'unique'])
  assert.deepEqual([...rules.rarities], Object.keys(data.RARITY_BONUS_RULES), 'les raretés qui portent des bonus aléatoires, et elles seules')
  assert.equal(rules.dropChance, 0.05)
  const labels = rules.rarities.map((rarity) => data.MATERIAL_LABELS[data.reforgeStoneKey(rarity)])
  assert.deepEqual(labels, ['Pierre de refonte épique', 'Pierre de refonte légendaire', 'Pierre de refonte mythique', 'Pierre de refonte unique'])
  // cartes 1 à 3, 4 à 8, 9 à 14, puis 15 et au-delà (il y en a dix-huit)
  assert.equal(data.MAP_ORDER.length, 18)
  const tiers = [
    [[0, 1, 2], { epic: 85, legendary: 15 }],
    [[3, 4, 5, 6, 7], { epic: 55, legendary: 35, mythic: 10 }],
    [[8, 9, 10, 11, 12, 13], { epic: 30, legendary: 40, mythic: 25, unique: 5 }],
    [[14, 15, 16, 17, 40], { epic: 15, legendary: 35, mythic: 35, unique: 15 }],
  ]
  for (const [indexes, weights] of tiers) {
    assert.equal(total(weights), 100)
    for (const index of indexes) assert.deepEqual({ ...data.reforgeWeightsAt(index) }, weights, `carte ${index + 1}`)
  }
  assert.deepEqual({ ...data.reforgeWeightsAt(-1) }, tiers[0][1], 'hors du parcours : comme la première carte')
  // un personnage neuf n'en a aucune ; une sauvegarde d'avant les pierres se charge, et n'en a aucune non plus
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  assert.deepEqual(stonesOf(run.players.p1), {})
  const raw = saved(run)
  for (const rarity of rules.rarities) delete raw.players.p1.materials[data.reforgeStoneKey(rarity)]
  const loaded = engine.hydrateRun(raw)
  for (const rarity of rules.rarities) assert.equal(loaded.players.p1.materials[data.reforgeStoneKey(rarity)], 0)
  assert.deepEqual(campaignProblems(engine, loaded), [])
})

test('un coffre ouvert laisse une pierre de refonte une fois sur vingt, à la rareté de la carte', () => {
  const { engine, data } = game
  const found = {}
  for (const index of [0, 5, 10, 15]) {
    seeded(40 + index, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const me = run.players.p1
      for (const mapId of data.MAP_ORDER.slice(1, index + 1)) engine.navigateToMap(run, 'p1', mapId)
      assert.equal(me.mapId, data.MAP_ORDER[index])
      const state = run.world.maps[me.mapId]
      // (un coffre de récompense : jamais piégé, toujours son butin)
      const chest = { id: 'coffre_test', x: me.position.x, y: me.position.y, opened: false, reward: true }
      state.chests.push(chest)
      const counts = {}
      const tries = 3000
      for (let n = 0; n < tries; n += 1) {
        chest.opened = false
        me.inventory = []
        const before = total(stonesOf(me))
        const opened = engine.openNearbyChest(run, 'p1', chest)
        assert.equal(opened.ok, true)
        const stones = opened.materials.filter((entry) => entry.material.startsWith('reforge_stone_'))
        assert.ok(stones.length <= 1)
        assert.equal(total(stonesOf(me)) - before, stones.length, 'la pierre annoncée est dans la bourse')
        for (const entry of stones) {
          assert.equal(entry.quantity, 1)
          const rarity = entry.material.replace('reforge_stone_', '')
          counts[rarity] = (counts[rarity] ?? 0) + 1
        }
      }
      const rate = total(counts) / tries
      assert.ok(rate > 0.035 && rate < 0.065, `carte ${index + 1} : une fois sur vingt (${(rate * 100).toFixed(1)} %)`)
      const allowed = Object.keys(data.reforgeWeightsAt(index))
      for (const rarity of Object.keys(counts)) assert.ok(allowed.includes(rarity), `carte ${index + 1} : pas de pierre ${rarity}`)
      found[index] = counts
    })
  }
  // la première carte ne donne que de l'épique et du légendaire, surtout de l'épique ; plus loin, tout arrive
  assert.deepEqual(Object.keys(found[0]).sort(), ['epic', 'legendary'])
  assert.ok(found[0].epic > found[0].legendary * 3, JSON.stringify(found[0]))
  assert.deepEqual(Object.keys(found[5]).sort(), ['epic', 'legendary', 'mythic'])
  assert.deepEqual(Object.keys(found[10]).sort(), ['epic', 'legendary', 'mythic', 'unique'])
  assert.ok(found[15].unique > found[10].unique, `l’unique se fait moins rare en fin de parcours (${found[10].unique} puis ${found[15].unique})`)
  assert.ok(found[15].epic < found[0].epic)
})

/** `pid` engage `enemy` et le bat (en trichant sur les points de vie, pas sur les règles). */
function defeat(run, pid, enemy) {
  const { engine, data } = game
  const me = run.players[pid]
  const state = run.world.maps[me.mapId]
  const map = engine.mapOf(run, me.mapId)
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: enemy.x + dx, y: enemy.y + dy }))
    .find((cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles) && !engine.enemyAtPosition(run, cell.x, cell.y, me.mapId))
  assert.ok(beside, 'une case libre à côté')
  me.position = beside
  engine.syncVitals(run, pid, true)
  engine.startCombat(run, pid, enemy)
  assert.ok(engine.combatOf(run, pid), 'le combat est lancé')
  for (let guard = 0; guard < 300 && engine.combatOf(run, pid); guard += 1) {
    const battle = engine.combatOf(run, pid)
    engine.syncVitals(run, pid, true)
    battle.enemyStats = { ...battle.enemyStats, attack: 1 }
    if (battle.actor === 'enemy') {
      engine.runEnemyTurn(run, pid)
      continue
    }
    battle.enemyHp = 1
    battle.enemyEffects = []
    const actor = battle.turnOf ?? pid
    if (!engine.playerNormalAttack(run, actor)?.ok) engine.endPlayerTurn(run, actor)
  }
  assert.equal(engine.combatOf(run, pid), null, 'le combat est terminé')
  assert.equal(enemy.alive, false)
}

test('un boss vaincu laisse une pierre de refonte une fois sur vingt ; un monstre ordinaire, jamais', () => {
  const { engine } = game
  seeded(77, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const me = run.players.p1
    const state = run.world.maps[me.mapId]
    const boss = state.enemies.find((enemy) => enemy.isBoss)
    const grunt = state.enemies.find((enemy) => !enemy.isBoss && !enemy.jailer && enemy.alive)
    for (const enemy of state.enemies) if (enemy !== boss && enemy !== grunt) Object.assign(enemy, { x: -40, y: -40 })
    // (ni montée de niveau, ni sac qui déborde : on ne mesure que le butin)
    const again = (enemy, hp) => {
      Object.assign(enemy, { alive: true, currentHp: hp })
      state.bossDefeated = false
      me.inventory = []
      me.pendingLootModal = null
      me.levelUpModal = null
      me.xp = 0
      me.nextXp = 1e12
    }
    const bossHp = boss.currentHp
    const gruntHp = grunt.currentHp
    const tries = 1500
    let dropped = 0
    for (let n = 0; n < tries; n += 1) {
      again(boss, bossHp)
      const before = total(stonesOf(me))
      defeat(run, 'p1', boss)
      const gained = total(stonesOf(me)) - before
      assert.ok(gained === 0 || gained === 1)
      if (gained) {
        dropped += 1
        // elle est au bilan du combat, avec le reste du butin
        assert.ok(me.pendingLootModal.materials.some((entry) => entry.material.startsWith('reforge_stone_') && entry.quantity === 1))
      }
    }
    const rate = dropped / tries
    assert.ok(rate > 0.033 && rate < 0.07, `une fois sur vingt (${(rate * 100).toFixed(1)} %)`)
    assert.deepEqual(Object.keys(stonesOf(me)).filter((rarity) => !['epic', 'legendary'].includes(rarity)), [], 'première carte : épique ou légendaire')
    const before = total(stonesOf(me))
    for (let n = 0; n < 300; n += 1) {
      again(grunt, gruntHp)
      defeat(run, 'p1', grunt)
    }
    assert.equal(total(stonesOf(me)), before, 'un monstre ordinaire n’en laisse pas')
  })
})

test('à plusieurs, la pierre d’un boss tombe dans son butin, à partager comme le reste', () => {
  const { engine } = game
  seeded(78, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const [ana, bo] = [run.players.p1, run.players.p2]
    const state = run.world.maps[ana.mapId]
    const boss = state.enemies.find((enemy) => enemy.isBoss)
    for (const enemy of state.enemies) if (enemy !== boss) Object.assign(enemy, { x: -40, y: -40 })
    const bossHp = boss.currentHp
    let bags = 0
    for (let n = 0; n < 500; n += 1) {
      Object.assign(boss, { alive: true, currentHp: bossHp })
      state.bossDefeated = false
      state.lootBags = []
      for (const me of [ana, bo]) Object.assign(me, { inventory: [], pendingLootModal: null, levelUpModal: null, xp: 0, nextXp: 1e12 })
      defeat(run, 'p1', boss)
      const bag = (state.lootBags ?? []).find((entry) => Object.keys(entry.materials ?? {}).some((material) => material.startsWith('reforge_stone_')))
      if (!bag) continue
      bags += 1
      assert.deepEqual([stonesOf(ana), stonesOf(bo)], [{}, {}], 'personne ne l’a encore : elle attend dans le butin')
      if (bags === 1) {
        // le premier qui ouvre le butin la prend
        const stone = Object.keys(bag.materials).find((material) => material.startsWith('reforge_stone_'))
        bo.position = { x: bag.x, y: bag.y }
        const taken = engine.takeFromLootBag(run, 'p2', bag.id, 'materials')
        assert.equal(taken.ok, true, taken.reason)
        assert.equal(taken.materials[stone], 1)
        assert.equal(total(stonesOf(bo)), 1)
        assert.deepEqual(stonesOf(ana), {})
        bo.materials[stone] = 0
      }
    }
    assert.ok(bags >= 10 && bags <= 45, `une fois sur vingt (${bags} sur 500)`)
  })
})

test('refondre : les anciens bonus s’effacent, la pièce en reçoit autant que sa rareté en prévoit, la pierre est consommée', () => {
  const { engine, data } = game
  seeded(11, () => {
    const run = atTable(1)
    const me = run.players.p1
    const key = data.reforgeStoneKey
    const pool = new Set(data.EQUIPMENT_BONUS_POOL.map((entry) => entry.key))
    const epic = piece('e1', 'epic', [['maxHpFlat', 20]])
    const rare = piece('r1', 'rare')
    const legendary = piece('l1', 'legendary', [['maxHpFlat', 20], ['attackFlat', 3]])
    const mythic = piece('m1', 'mythic', [['maxHpFlat', 20], ['attackFlat', 3], ['defenseFlat', 2]])
    const unique = piece('u1', 'unique', [['maxHpFlat', 20], ['attackFlat', 3], ['defenseFlat', 2], ['lifeRegenFlat', 2], ['manaRegenFlat', 3]])
    const bare = { ...piece('b1', 'epic'), value: 100 }
    me.inventory = [epic, rare, legendary, mythic, unique, bare, { id: 'p1', kind: 'consumable', name: 'Potion', effect: 'heal', quantity: 1, rarity: 'common' }]

    // les refus ne coûtent rien
    giveStones(me, 0)
    me.materials[key('epic')] = 2
    const before = JSON.stringify([me.materials, me.inventory])
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'rien', 'epic'), { ok: false, reason: 'Objet introuvable.' })
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'p1', 'epic'), { ok: false, reason: 'Objet introuvable.' })
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'r1', 'epic'), { ok: false, reason: 'Cette pièce ne porte pas de bonus à refondre.' })
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'e1', 'rare'), { ok: false, reason: 'Pierre inconnue.' })
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'e1', 'legendary'), { ok: false, reason: 'Tu n’as pas de pierre de refonte légendaire.' })
    // une pierre vaut pour sa rareté et en dessous : pas au-dessus
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'l1', 'epic'), { ok: false, reason: 'Il faut une pierre de refonte légendaire, ou meilleure.' })
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'u1', 'epic'), { ok: false, reason: 'Il faut une pierre de refonte unique, ou meilleure.' })
    // au niveau 1, la table ne sait pas garder un bonus
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'e1', 'epic', 'maxHpFlat'), { ok: false, reason: 'Enchantement : niveau 2 requis.' })
    assert.equal(JSON.stringify([me.materials, me.inventory]), before)
    assert.equal(engine.reforgePlanOf(run, 'p1', 'r1'), null)
    assert.equal(engine.reforgePlanOf(run, 'p1', 'p1'), null)
    assert.deepEqual(engine.reforgePlanOf(run, 'p1', 'l1'), {
      level: 1,
      lines: [{ key: 'maxHpFlat', text: '+20 maxHpFlat' }, { key: 'attackFlat', text: '+3 attackFlat' }],
      stones: [
        { rarity: 'epic', material: key('epic'), owned: 2, fits: false },
        { rarity: 'legendary', material: key('legendary'), owned: 0, fits: true },
        { rarity: 'mythic', material: key('mythic'), owned: 0, fits: true },
        { rarity: 'unique', material: key('unique'), owned: 0, fits: true },
      ],
      canLock: false,
      twoRolls: false,
      pending: null,
    })

    // une pierre épique sur une pièce épique : un bonus neuf, la pierre partie, rien d'autre ne bouge
    const kept = fixedPart(epic)
    const done = engine.reforgeItem(run, 'p1', 'e1', 'epic')
    assert.deepEqual([done.ok, done.itemId, done.stone, done.before, done.choose], [true, 'e1', key('epic'), ['+20 maxHpFlat'], false])
    assert.deepEqual(done.rolls, [epic.affixes])
    assert.equal(me.materials[key('epic')], 1)
    assert.equal(fixedPart(epic), kept, 'ni la forge (+2), ni les pierres serties, ni les statistiques de base')
    assert.deepEqual([Object.keys(epic.bonusStats).length, epic.affixes.length, epic.value], [1, 1, 124])
    assert.match(epic.affixes[0], /^\+\d+ ?%? /)
    assert.ok(me.eventLog.some((line) => line.includes('Refonte : ')))
    assert.equal(me.pendingReforge, undefined)

    // une pièce épique sans bonus (d'avant les bonus aléatoires) en reçoit un, et sa valeur suit
    assert.equal(engine.reforgeItem(run, 'p1', 'b1', 'epic').ok, true)
    assert.deepEqual([bare.affixes.length, bare.value, me.materials[key('epic')]], [1, 124, 0])

    // autant de bonus que la rareté de la pièce en prévoit, tous différents, tirés de la réserve commune
    giveStones(me, 400)
    const seen = { legendary: new Set(), texts: new Set() }
    for (const [item, stone, counts] of [[epic, 'unique', [1]], [legendary, 'legendary', [1, 2]], [legendary, 'mythic', [1, 2]], [mythic, 'mythic', [3]], [mythic, 'unique', [3]], [unique, 'unique', [5]]]) {
      const untouched = fixedPart(item)
      for (let n = 0; n < 60; n += 1) {
        const owned = me.materials[key(stone)]
        const result = engine.reforgeItem(run, 'p1', item.id, stone)
        assert.equal(result.ok, true, result.reason)
        assert.equal(me.materials[key(stone)], owned - 1, 'une pierre par refonte')
        const keys = Object.keys(item.bonusStats)
        assert.ok(counts.includes(keys.length), `${item.rarity} : ${keys.length} bonus`)
        assert.equal(item.affixes.length, keys.length)
        assert.equal(new Set(keys).size, keys.length)
        for (const bonus of keys) assert.ok(pool.has(bonus) && item.bonusStats[bonus] > 0, bonus)
        assert.equal(item.value, 100 + keys.length * 24, 'la valeur suit le nombre de bonus')
        if (item === legendary) seen.legendary.add(keys.length)
        seen.texts.add(item.affixes.join('|'))
      }
      assert.equal(fixedPart(item), untouched, `${item.rarity} : seuls les bonus aléatoires changent`)
    }
    assert.deepEqual([...seen.legendary].sort(), [1, 2], 'une pièce légendaire porte un ou deux bonus')
    assert.ok(seen.texts.size > 100, 'les tirages varient')
    assert.deepEqual(unique.uniqueEffect, { id: 'braise', label: 'Braise vive' }, 'l’effet propre d’une pièce unique reste')

    // une pièce portée se refond aussi, et la vie du héros suit ses nouveaux bonus
    me.inventory = me.inventory.filter((item) => item !== mythic)
    mythic.bonusStats = { maxHpFlat: 900 }
    mythic.affixes = ['+900 PV max']
    me.equipment.trinket = mythic
    engine.syncVitals(run, 'p1', true)
    const high = engine.derivedStats(run, 'p1').maxHp
    assert.equal(me.hp, high)
    assert.equal(engine.reforgeItem(run, 'p1', 'm1', 'mythic').ok, true)
    const low = engine.derivedStats(run, 'p1').maxHp
    assert.ok(low < high - 700, `vie max ${high} puis ${low}`)
    assert.ok(me.hp <= low, 'pas plus de vie que le nouveau maximum')
    assert.deepEqual(campaignProblems(engine, run), [])

    // hors du campement, ou sans la table : rien
    const loaded = engine.hydrateRun(saved(run))
    loaded.world.camp.buildings.enchanting.level = 0
    assert.deepEqual(engine.reforgeItem(loaded, 'p1', 'e1', 'epic'), { ok: false, reason: 'Enchantement : pas encore au campement.' })
    loaded.world.camp.buildings.enchanting.level = 1
    loaded.players.p1.phase = 'exploring'
    assert.deepEqual(engine.reforgeItem(loaded, 'p1', 'e1', 'epic'), { ok: false, reason: 'La table d’enchantement est au campement.' })
  })
})

test('table de niveau 2 : on garde un bonus, les autres sont refondus', () => {
  const { engine, data } = game
  seeded(12, () => {
    const run = atTable(2)
    const me = run.players.p1
    giveStones(me, 200)
    const epic = piece('e1', 'epic', [['maxHpFlat', 20]])
    const legendary = piece('l1', 'legendary', [['critChanceFlat', 0.05], ['attackFlat', 3]])
    const mythic = piece('m1', 'mythic', [['maxHpFlat', 20], ['attackFlat', 3], ['defenseFlat', 2]])
    me.inventory = [epic, legendary, mythic]
    assert.deepEqual(['e1', 'l1', 'm1'].map((id) => engine.reforgePlanOf(run, 'p1', id).canLock), [false, true, true])
    const before = JSON.stringify([me.materials, me.inventory])
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'e1', 'epic', 'maxHpFlat'), { ok: false, reason: 'Cette pièce ne porte qu’un bonus : rien à garder.' })
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'm1', 'mythic', 'dodgeChanceFlat'), { ok: false, reason: 'Ce bonus n’est plus sur la pièce.' })
    assert.equal(JSON.stringify([me.materials, me.inventory]), before)

    // mythique : le bonus gardé reste tel quel, en tête ; les deux autres changent, jamais en double du gardé
    const others = new Set()
    for (let n = 0; n < 60; n += 1) {
      const result = engine.reforgeItem(run, 'p1', 'm1', 'mythic', 'attackFlat')
      assert.deepEqual([result.ok, result.kept], [true, 'attackFlat'])
      assert.deepEqual([Object.keys(mythic.bonusStats)[0], mythic.bonusStats.attackFlat, mythic.affixes[0]], ['attackFlat', 3, '+3 attackFlat'])
      assert.equal(Object.keys(mythic.bonusStats).length, 3)
      assert.equal(mythic.affixes.length, 3)
      others.add(mythic.affixes.slice(1).join('|'))
    }
    assert.ok(others.size > 40, 'les autres bonus sont bien retirés')
    assert.equal(me.materials[data.reforgeStoneKey('mythic')], 140)

    // légendaire : un ou deux bonus, le gardé toujours là
    const counts = new Set()
    for (let n = 0; n < 60; n += 1) {
      assert.equal(engine.reforgeItem(run, 'p1', 'l1', 'legendary', 'critChanceFlat').ok, true)
      assert.deepEqual([legendary.bonusStats.critChanceFlat, legendary.affixes[0]], [0.05, '+0.05 critChanceFlat'])
      counts.add(legendary.affixes.length)
      assert.equal(legendary.value, 100 + legendary.affixes.length * 24)
    }
    assert.deepEqual([...counts].sort(), [1, 2])
    // sans rien garder, tout est refondu comme au niveau 1
    assert.equal(engine.reforgeItem(run, 'p1', 'm1', 'mythic').ok, true)
    assert.equal(me.pendingReforge, undefined, 'un seul tirage au niveau 2')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('table de niveau 3 : deux tirages, on garde le préféré', () => {
  const { engine, data } = game
  seeded(13, () => {
    const run = atTable(3)
    const me = run.players.p1
    giveStones(me, 50)
    const mythic = piece('m1', 'mythic', [['maxHpFlat', 20], ['attackFlat', 3], ['defenseFlat', 2]])
    const epic = piece('e1', 'epic', [['maxHpFlat', 20]])
    me.inventory = [mythic, epic]
    assert.deepEqual(engine.chooseReforge(run, 'p1', 1), { ok: false, reason: 'Aucun tirage à choisir.' })
    assert.equal(engine.reforgePlanOf(run, 'p1', 'm1').twoRolls, true)

    // la pièce porte le premier tirage ; le second attend
    const done = engine.reforgeItem(run, 'p1', 'm1', 'mythic')
    assert.deepEqual([done.ok, done.choose, done.rolls.length], [true, true, 2])
    assert.deepEqual(mythic.affixes, done.rolls[0])
    assert.notDeepEqual(done.rolls[0], done.rolls[1])
    assert.deepEqual(engine.reforgePlanOf(run, 'p1', 'm1').pending, done.rolls)
    assert.equal(engine.reforgePlanOf(run, 'p1', 'e1').pending, null, 'le choix ne concerne que cette pièce')
    assert.equal(me.materials[data.reforgeStoneKey('mythic')], 49)
    // enregistré puis rechargé : le choix est toujours à faire
    const loaded = engine.hydrateRun(saved(run))
    assert.deepEqual(engine.reforgePlanOf(loaded, 'p1', 'm1').pending, done.rolls)
    assert.deepEqual(campaignProblems(engine, loaded), [])
    // il préfère le second : la pièce le porte, sans autre pierre
    const second = me.pendingReforge.rolls[1]
    const chosen = engine.chooseReforge(run, 'p1', 1)
    assert.deepEqual(chosen, { ok: true, itemId: 'm1', kept: 1, affixes: done.rolls[1] })
    assert.deepEqual([mythic.bonusStats, mythic.affixes, mythic.value], [second.bonusStats, done.rolls[1], 100 + 3 * 24])
    assert.equal(me.materials[data.reforgeStoneKey('mythic')], 49)
    assert.equal(me.pendingReforge, undefined)
    assert.equal(engine.reforgePlanOf(run, 'p1', 'm1').pending, null)
    assert.deepEqual(engine.chooseReforge(run, 'p1', 0), { ok: false, reason: 'Aucun tirage à choisir.' })

    // il garde le premier : rien ne bouge
    const again = engine.reforgeItem(run, 'p1', 'm1', 'unique')
    const first = [...mythic.affixes]
    assert.deepEqual(engine.chooseReforge(run, 'p1', 0), { ok: true, itemId: 'm1', kept: 0, affixes: again.rolls[0] })
    assert.deepEqual(mythic.affixes, first)

    // avec un bonus gardé, les deux tirages le portent
    const keep = Object.keys(mythic.bonusStats)[1]
    const value = mythic.bonusStats[keep]
    const locked = engine.reforgeItem(run, 'p1', 'm1', 'mythic', keep)
    assert.equal(locked.ok, true, locked.reason)
    for (const roll of me.pendingReforge.rolls) assert.deepEqual([Object.keys(roll.bonusStats)[0], roll.bonusStats[keep], roll.affixes.length], [keep, value, 3])

    // une nouvelle refonte remplace le choix laissé en suspens
    const other = engine.reforgeItem(run, 'p1', 'e1', 'epic')
    assert.deepEqual([me.pendingReforge.itemId, engine.reforgePlanOf(run, 'p1', 'm1').pending], ['e1', null])
    assert.deepEqual(epic.affixes, other.rolls[0])
    // la pièce a changé entre-temps (transcendée à la forge, par exemple) : plus rien à choisir, et elle garde ce qu'elle porte
    epic.bonusStats = { attackFlat: 9 }
    epic.affixes = ['+9 Dégâts']
    assert.deepEqual(engine.chooseReforge(run, 'p1', 1), { ok: false, reason: 'Cette pièce a changé depuis la refonte.' })
    assert.deepEqual([epic.affixes, me.pendingReforge], [['+9 Dégâts'], undefined])
    // la pièce vendue ou perdue entre-temps : pareil
    engine.reforgeItem(run, 'p1', 'e1', 'epic')
    me.inventory = [mythic]
    assert.equal(engine.chooseReforge(run, 'p1', 1).ok, false)
    // un choix abîmé dans une sauvegarde est oublié
    const raw = saved(run)
    raw.players.p1.pendingReforge = { itemId: 'm1', rolls: [{ affixes: 'beaucoup' }] }
    assert.equal(engine.hydrateRun(raw).players.p1.pendingReforge, undefined)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('à plusieurs : chacun refond ses pièces avec ses pierres, à la table du groupe', () => {
  const { engine, data } = game
  seeded(14, () => {
    const run = atTable(1, 2)
    const [ana, bo] = [run.players.p1, run.players.p2]
    const hers = piece('a1', 'epic', [['maxHpFlat', 20]])
    const his = piece('b1', 'epic', [['maxHpFlat', 20]])
    ana.inventory = [hers]
    bo.inventory = [his]
    giveStones(ana, 0)
    giveStones(bo, 0)
    ana.materials[data.reforgeStoneKey('epic')] = 1
    // les pierres d'une alliée ne comptent pas, sa pièce non plus
    assert.deepEqual(engine.reforgeItem(run, 'p2', 'b1', 'epic'), { ok: false, reason: 'Tu n’as pas de pierre de refonte épique.' })
    assert.deepEqual(engine.reforgeItem(run, 'p1', 'b1', 'epic'), { ok: false, reason: 'Objet introuvable.' })
    assert.equal(engine.reforgeItem(run, 'p1', 'a1', 'epic').ok, true)
    assert.deepEqual([ana.materials[data.reforgeStoneKey('epic')], his.affixes], [0, ['+20 maxHpFlat']])
    // une pierre se donne, comme les autres matériaux
    ana.materials[data.reforgeStoneKey('epic')] = 2
    const given = engine.giveToAlly(run, 'p1', 'p2', { material: data.reforgeStoneKey('epic'), quantity: 1 })
    assert.equal(given.ok, true, given.reason)
    assert.equal(engine.reforgeItem(run, 'p2', 'b1', 'epic').ok, true)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})
