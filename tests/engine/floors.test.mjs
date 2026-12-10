/**
 * Étages vivants : chaque carte du parcours tire ses modificateurs (brume épaisse, nuit, monstres
 * enragés, sol piégé, terre maudite, filon riche, marchand égaré), a au moins un piège, et cache
 * souvent un coffre derrière un mur qu'un levier fait s'ouvrir. Rien de tout cela au tutoriel ni
 * dans les zones secrètes ; jamais de modificateur difficile sur la première carte.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, openPlan, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

const game = useGame()
const key = (cell) => `${cell.x},${cell.y}`

/** Une campagne (solo, ou à `players`) qui a visité dans l'ordre les `count` premières cartes. */
function campaignThrough(count, players = 1) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: `Ami ${index + 1}`, classId: ['mage', 'archer', 'druid'][index - 1] })
  for (const mapId of data.MAP_ORDER.slice(1, count)) {
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  }
  return run
}

/** Ana seule sur la carte `index` du parcours, avec exactement ces modificateurs. */
function floorWith(index, modifiers, seed = 5) {
  const { engine, data } = game
  return seeded(seed, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const mapId = data.MAP_ORDER[index]
    if (index > 0) engine.navigateToMap(run, 'p1', mapId)
    run.world.maps[mapId].modifiers = [...modifiers]
    return { run, mapId, state: run.world.maps[mapId], me: run.players.p1 }
  })
}

/** Une campagne dont la carte `index` a tiré `modifier` à sa création (on cherche une graine qui le donne). */
function drawn(index, modifier) {
  const { engine, data } = game
  for (let seed = 1; seed <= 400; seed += 1) {
    const found = seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const mapId = data.MAP_ORDER[index]
      if (index > 0) engine.navigateToMap(run, 'p1', mapId)
      return run.world.maps[mapId].modifiers.includes(modifier) ? { run, mapId, state: run.world.maps[mapId], me: run.players.p1, seed } : null
    })
    if (found) return found
  }
  throw new Error(`aucune graine ne donne « ${modifier} » sur la carte ${index + 1}`)
}

/** Les cases découvertes autour de (x, y) sur un étage remis à zéro, avec ce rayon demandé. */
function revealed(run, mapId, at, radius) {
  const state = run.world.maps[mapId]
  state.discovered = []
  game.engine.revealAround(run, mapId, at.x, at.y, radius)
  return state.discovered.length
}

/** Une case de sol à trois cases au moins de tous les bords : les rayons s'y comptent sans rognure. */
function openCell(run, mapId) {
  const state = run.world.maps[mapId]
  for (let y = 4; y < state.tiles.length - 4; y += 1) {
    for (let x = 4; x < 12; x += 1) if (state.tiles[y][x] === '.') return { x, y }
  }
  return { x: 6, y: 5 }
}

/** Ana tue `enemy` (points de vie ramenés à 1 avant chaque coup) ; rend l'or gagné. */
function killFor(run, enemy) {
  const { engine } = game
  const me = run.players.p1
  const before = me.gold
  engine.syncVitals(run, 'p1', true)
  engine.startCombat(run, 'p1', enemy)
  for (let guard = 0; guard < 60 && engine.combatOf(run, 'p1'); guard += 1) {
    const battle = engine.combatOf(run, 'p1')
    engine.syncVitals(run, 'p1', true)
    if (battle.actor === 'enemy') {
      engine.runEnemyTurn(run, 'p1')
      continue
    }
    battle.enemyHp = 1
    if (!engine.playerNormalAttack(run, 'p1')?.ok) engine.endPlayerTurn(run, 'p1')
  }
  assert.equal(enemy.alive, false, 'le monstre est tombé')
  return me.gold - before
}

test('modificateurs : un ou deux par étage du parcours ; jamais de difficile sur la première carte ; aucun ailleurs', () => {
  const { engine, data } = game
  const ids = Object.keys(engine.FLOOR_MODIFIERS)
  assert.deepEqual(ids.sort(), ['cursed', 'enraged', 'lost_merchant', 'night', 'rich_vein', 'stalkers', 'thick_mist', 'trapped'])
  for (const entry of Object.values(engine.FLOOR_MODIFIERS)) assert.ok(entry.name && entry.text && typeof entry.hard === 'boolean', `${entry.id} : un nom, une phrase, difficile ou non`)
  const trials = 70
  let firstWith = 0
  let later = 0
  let two = 0
  const seen = new Set()
  for (let seed = 1; seed <= trials; seed += 1) {
    seeded(seed, () => {
      const run = campaignThrough(data.MAP_ORDER.length)
      data.MAP_ORDER.forEach((mapId, index) => {
        const mods = run.world.maps[mapId].modifiers
        assert.ok(Array.isArray(mods), `${mapId} : une liste`)
        assert.equal(new Set(mods).size, mods.length, `${mapId} : pas deux fois le même`)
        for (const id of mods) assert.ok(engine.FLOOR_MODIFIERS[id], `${mapId} : « ${id} » existe`)
        assert.deepEqual(engine.floorModifiersOf(run, mapId).map((entry) => entry.id), mods)
        if (index === 0) {
          assert.ok(mods.length <= 1, 'première carte : un au plus')
          assert.ok(mods.every((id) => !engine.FLOOR_MODIFIERS[id].hard), `première carte : jamais de difficile (${mods})`)
          if (mods.length) firstWith += 1
          return
        }
        assert.ok(mods.length === 1 || mods.length === 2, `${mapId} : un ou deux modificateurs (${mods.length})`)
        later += 1
        if (mods.length === 2) two += 1
        for (const id of mods) seen.add(id)
      })
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(firstWith > trials * 0.15 && firstWith < trials * 0.47, `première carte : un modificateur doux dans ${firstWith} campagnes sur ${trials}`)
  assert.ok(two > later * 0.27 && two < later * 0.43, `deux modificateurs sur ${Math.round((two / later) * 100)} % des étages`)
  assert.equal(seen.size, ids.length, `tous les modificateurs sortent (${[...seen].join(', ')})`)

  // ni le tutoriel ni les zones secrètes, dessinées ou générées
  seeded(3, () => {
    const run = campaignThrough(6)
    for (const mapId of Object.keys(data.MAPS).filter((id) => !data.MAP_ORDER.includes(id))) {
      engine.navigateToMap(run, 'p1', mapId)
      assert.deepEqual(run.world.maps[mapId].modifiers, [], `${mapId} : aucun modificateur`)
      assert.deepEqual(run.world.maps[mapId].cacheLevers, [], `${mapId} : pas de cache secrète`)
    }
    const dungeon = engine.generateProceduralSecretDungeon(run, 'p1')
    engine.navigateToMap(run, 'p1', dungeon)
    assert.deepEqual(run.world.maps[dungeon].modifiers, [])
    assert.deepEqual(engine.floorModifiersOf(run, 'carte_inconnue'), [])
  })
})

test('nuit : on découvre moins loin sans torche, et une torche n’y éclaire que 7 pas au lieu de 14', () => {
  const { engine } = game
  const count = (modifiers, radius) => {
    const { run, mapId } = floorWith(3, modifiers)
    return revealed(run, mapId, openCell(run, mapId), radius)
  }
  const plain = count([], 2)
  const torch = count([], 3)
  assert.ok(torch > plain, 'la torche fait voir plus loin')
  assert.ok(count(['night'], 2) < plain, 'nuit, sans torche : on ne voit qu’à un pas')
  assert.equal(count(['night'], 3), torch, 'nuit, avec torche : la torche rend toute la vue')
  assert.equal(count(['thick_mist'], 2), plain, 'hors de la brume, on voit comme d’ordinaire')
  assert.equal(engine.FLOOR_RULES.nightTorchBurn, 2)

  /** Ana fait un pas sur une case libre voisine, puis revient : deux pas sans rien déclencher. */
  const pace = (run, me, state) => {
    const portals = [state.exit, state.secretPortal, state.backPortal, state.campPortal].filter(Boolean)
    const free = (x, y) => state.tiles[y]?.[x] === '.' && !engine.enemyAtPosition(run, x, y, me.mapId) && ![...state.traps, ...portals].some((entry) => entry.x === x && entry.y === y)
    const step = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => free(me.position.x + dx, me.position.y + dy))
    assert.ok(step, 'une case libre à côté')
    return step
  }
  // une torche : 14 pas de lumière d'ordinaire, 7 la nuit — c'est ce que disent le journal et le compteur
  for (const [modifiers, steps] of [[[], 14], [['night'], 7]]) {
    const { run, me, state } = floorWith(3, modifiers)
    for (const enemy of state.enemies) enemy.alive = false
    state.event = null
    me.inventory.push({ id: 'torche_essai', kind: 'consumable', name: 'Torche runique', effect: 'vision_boost', quantity: 1, rarity: 'common', value: 30 })
    assert.equal(engine.torchStepsLeft(run, 'p1'), 0)
    assert.equal(engine.useConsumable(run, 'p1', 'torche_essai').ok, true)
    assert.equal(engine.torchStepsLeft(run, 'p1'), steps, `${modifiers.join('+') || 'étage ordinaire'} : ${steps} pas de lumière`)
    assert.match(me.eventLog[0], new RegExp(`Torche allumée : ${steps} pas de lumière`))
    const [dx, dy] = pace(run, me, state)
    let walked = 0
    for (let guard = 0; guard < 40 && engine.torchStepsLeft(run, 'p1') > 0; guard += 1) {
      const back = guard % 2 === 1
      assert.equal(engine.attemptMove(run, 'p1', back ? -dx : dx, back ? -dy : dy).ok, true)
      walked += 1
      assert.equal(engine.torchStepsLeft(run, 'p1'), steps - walked)
    }
    assert.equal(walked, steps, `la torche s’éteint au bout de ${steps} pas`)
    assert.equal(me.visionBoostSteps, 0)
  }
  // la torche ne passe jamais sous zéro
  const { run, me, state } = floorWith(3, ['night'])
  for (const enemy of state.enemies) enemy.alive = false
  me.visionBoostSteps = 1
  const [dx, dy] = pace(run, me, state)
  engine.attemptMove(run, 'p1', dx, dy)
  assert.equal(me.visionBoostSteps, 0)
  assert.equal(engine.torchStepsLeft(run, 'p1'), 0)
})

test('nuit et monstres furtifs : ce qui est loin ne se voit plus ; une torche porte plus loin', () => {
  const { engine } = game
  const rules = engine.FLOOR_RULES
  assert.deepEqual([rules.nightSight, rules.nightTorchSight, rules.stalkerSight, rules.stalkerTorchSight], [1, 3, 1, 2])
  /** Ana au milieu d'un étage entièrement connu ; `seen(dx, dy)` : voit-elle un monstre posé là, par rapport à elle ? */
  const setup = (modifiers, torch = 0, players = 1) => {
    const { run, mapId, state, me } = floorWith(2, modifiers)
    if (players > 1) engine.addPlayer(run, { name: 'Bo', classId: 'mage', join: 'p1' })
    state.modifiers = [...modifiers]
    state.event = null
    me.visionBoostSteps = torch
    const map = engine.mapOf(run, mapId)
    state.discovered = []
    for (let y = 0; y < map.height; y += 1) for (let x = 0; x < map.width; x += 1) state.discovered.push(`${x},${y}`)
    me.position = { x: 6, y: 5 }
    const enemy = state.enemies.find((entry) => !entry.isBoss)
    const seen = (dx, dy) => {
      enemy.x = me.position.x + dx
      enemy.y = me.position.y + dy
      return engine.enemyInSight(run, 'p1', enemy)
    }
    return { run, mapId, state, me, enemy, seen }
  }

  // un étage ordinaire : on voit tout ce qui se tient sur une case connue, et rien ailleurs
  const plain = setup([])
  assert.equal(engine.monsterSightOf(plain.run, 'p1'), null)
  assert.ok(plain.seen(1, 0) && plain.seen(5, 4) && plain.seen(-5, -4), 'partout où la carte est connue')
  plain.state.discovered = plain.state.discovered.filter((cell) => cell !== '9,5')
  assert.equal(plain.seen(3, 0), false, 'pas sur une case inconnue')
  assert.equal(plain.seen(2, 0), true)

  // la nuit : à un pas (diagonales comprises) ; à trois avec une torche
  const night = setup(['night'])
  assert.equal(engine.monsterSightOf(night.run, 'p1'), 1)
  assert.deepEqual([night.seen(1, 0), night.seen(0, -1), night.seen(1, 1), night.seen(-1, 1)], [true, true, true, true], 'à un pas')
  assert.deepEqual([night.seen(2, 0), night.seen(0, 2), night.seen(2, 2), night.seen(-3, 1)], [false, false, false, false], 'pas plus loin')
  const torch = setup(['night'], 6)
  assert.equal(engine.monsterSightOf(torch.run, 'p1'), 3)
  assert.deepEqual([torch.seen(3, 0), torch.seen(3, 3), torch.seen(-2, 3), torch.seen(4, 0), torch.seen(0, -4)], [true, true, true, false, false], 'la torche porte à trois cases')
  // une case inconnue reste inconnue, même à portée
  night.state.discovered = night.state.discovered.filter((cell) => cell !== '7,5')
  assert.equal(night.seen(1, 0), false)

  // un monstre furtif : à un pas, deux avec une torche — les autres monstres de l'étage se voient de loin
  const stalk = setup(['stalkers'])
  assert.equal(engine.monsterSightOf(stalk.run, 'p1'), null, 'la vue elle-même ne change pas')
  assert.equal(stalk.seen(4, 0), true, 'un monstre ordinaire se voit de loin')
  stalk.enemy.stealth = true
  assert.deepEqual([stalk.seen(1, 0), stalk.seen(1, 1), stalk.seen(2, 0), stalk.seen(0, -2)], [true, true, false, false], 'furtif : à un pas')
  const lit = setup(['stalkers'], 5)
  lit.enemy.stealth = true
  assert.deepEqual([lit.seen(2, 0), lit.seen(2, 2), lit.seen(3, 0)], [true, true, false], 'furtif, torche allumée : à deux cases')
  // la nuit, un furtif reste à un pas même si la torche porte à trois pour les autres
  const dark = setup(['night', 'stalkers'], 5)
  assert.equal(dark.seen(3, 0), true)
  dark.enemy.stealth = true
  assert.deepEqual([dark.seen(2, 0), dark.seen(3, 0)], [true, false])
  // un autre modificateur ne change rien à la vue
  assert.equal(engine.monsterSightOf(setup(['enraged', 'cursed', 'trapped']).run, 'p1'), null)

  // à plusieurs : la torche d'un allié éclaire le monstre qui se tient tout contre lui, et un combat se voit de loin
  const duo = setup(['night'], 0, 2)
  const bo = duo.run.players.p2
  bo.position = { x: 12, y: 5 }
  assert.equal(duo.seen(5, 0), true, 'tout contre Bo (11,5)')
  assert.equal(duo.seen(5, 1), true, 'en diagonale de Bo')
  assert.equal(duo.seen(4, 0), false, 'à deux cases de Bo, à quatre d’Ana')
  bo.dead = true
  assert.equal(duo.seen(5, 0), false, 'un allié à terre n’éclaire rien')
  bo.dead = false
  duo.enemy.x = 11
  duo.enemy.y = 5
  engine.startCombat(duo.run, 'p2', duo.enemy)
  assert.ok(engine.combatOf(duo.run, 'p2'))
  bo.position = { x: 14, y: 9 }
  assert.equal(engine.enemyInSight(duo.run, 'p1', duo.enemy), true, 'un monstre aux prises avec un allié se voit')

  // dans la brume qui avance (l'événement), un monstre ne se voit qu'à un pas — même sur un étage ordinaire
  const creeping = setup([])
  creeping.state.event = { kind: 'mist', status: 'active', steps: 0, covered: 4, from: 'left' }
  assert.equal(creeping.seen(-3, 0), false, 'dans la brume (colonne 3), à trois cases')
  assert.equal(creeping.seen(2, 0), true, 'hors de la brume')
  creeping.me.position = { x: 4, y: 5 }
  assert.equal(creeping.seen(-1, 0), true, 'dans la brume, à un pas')
  assert.equal(creeping.seen(-2, 0), false)
  creeping.state.event.status = 'done'
  assert.equal(creeping.seen(-2, 0), true, 'la brume dissipée, on revoit')
})

test('les annonces d’étage et d’événement tiennent en une ligne du journal', () => {
  const { engine } = game
  for (const modifier of Object.values(engine.FLOOR_MODIFIERS)) {
    const line = `Étage — ${modifier.name} : ${modifier.text}`
    assert.ok(line.length <= 170, `${modifier.id} : ${line.length} caractères`)
  }
  for (const event of Object.values(engine.FLOOR_EVENTS)) {
    const line = `Événement — ${event.name} : ${event.text}`
    assert.ok(line.length <= 170, `${event.id} : ${line.length} caractères`)
  }
  // la nuit et la brume disent ce qu'elles cachent
  assert.match(engine.FLOOR_MODIFIERS.night.text, /monstres ne se voient qu’à un pas/)
  assert.match(engine.FLOOR_MODIFIERS.night.text, /7 pas au lieu de 14/)
  assert.match(engine.FLOOR_MODIFIERS.thick_mist.text, /zone claire/)
  assert.match(engine.FLOOR_MODIFIERS.stalkers.text, /invisibles/)
})

test('monstres enragés : plus forts (pas les boss), et leur butin vaut plus', () => {
  const { engine } = game
  const stats = (modifiers, boss) => {
    const { run, state } = floorWith(4, modifiers)
    const enemy = state.enemies.find((entry) => entry.alive && Boolean(entry.isBoss) === boss)
    engine.syncVitals(run, 'p1', true)
    engine.startCombat(run, 'p1', enemy)
    return engine.combatOf(run, 'p1').enemyStats
  }
  const calm = stats([], false)
  const angry = stats(['enraged'], false)
  assert.equal(angry.maxHp, Math.floor(calm.maxHp * 1.15), 'points de vie : +15 %')
  assert.equal(angry.attack, Math.floor(calm.attack * 1.12), 'attaque : +12 %')
  assert.ok(angry.maxHp > calm.maxHp && angry.attack > calm.attack)
  assert.deepEqual(stats(['enraged'], true), stats([], true), 'le boss garde son réglage')
  assert.deepEqual(stats(['thick_mist', 'cursed'], false), calm, 'les autres modificateurs ne touchent pas aux monstres')

  // l'or : +15 % par modificateur difficile, et +35 % de plus pour un monstre enragé
  const gold = (modifiers) => {
    const { run, state } = floorWith(4, modifiers)
    return killFor(run, state.enemies.find((entry) => entry.alive && !entry.isBoss))
  }
  const base = gold([])
  assert.ok(base > 0)
  assert.equal(gold(['rich_vein', 'lost_merchant']), base, 'les modificateurs doux ne paient pas plus')
  const near = (value, factor, label) => assert.ok(Math.abs(value - base * factor) <= 1, `${label} : ${value} or pour ${base} d’ordinaire (×${factor} attendu)`)
  near(gold(['thick_mist']), 1.15, 'un modificateur difficile')
  near(gold(['thick_mist', 'cursed']), 1.3, 'deux modificateurs difficiles')
  near(gold(['enraged']), 1.15 * 1.35, 'monstres enragés')
})

test('terre maudite : aucun soin hors combat sur l’étage ; en combat et au campement, si', () => {
  const { engine } = game
  const potion = (me) => {
    const item = { id: `potion_${me.inventory.length}`, kind: 'consumable', name: 'Potion de soin', effect: 'heal_50', quantity: 3, rarity: 'common', value: 20 }
    me.inventory.push(item)
    return item
  }
  for (const cursed of [false, true]) {
    const { run, me, state } = floorWith(5, cursed ? ['cursed'] : [])
    const item = potion(me)
    const fire = { id: 'feu', kind: 'consumable', name: 'Feu de camp', effect: 'campfire', quantity: 1, rarity: 'common', value: 20 }
    const elixir = { id: 'mana', kind: 'consumable', name: 'Élixir de mana', effect: 'mana_60', quantity: 1, rarity: 'common', value: 20 }
    me.inventory.push(fire, elixir)
    me.hp = 10
    me.mana = 0
    const label = cursed ? 'terre maudite' : 'étage ordinaire'
    // en exploration
    const drunk = engine.useConsumable(run, 'p1', item.id)
    assert.equal(drunk.ok, !cursed, `${label} : potion hors combat`)
    if (cursed) {
      assert.match(drunk.reason, /Terre maudite/)
      assert.equal(me.hp, 10, 'rien n’est soigné, rien n’est consommé')
      assert.equal(item.quantity, 3)
      assert.equal(engine.useConsumable(run, 'p1', fire.id).ok, false, 'le feu de camp non plus')
      assert.match(engine.healAtNpc(run, 'p1').reason, /Terre maudite/)
    }
    assert.equal(engine.useConsumable(run, 'p1', elixir.id).ok, true, `${label} : le mana n’est pas un soin`)
    // en combat : les potions prennent toujours
    me.hp = 10
    const enemy = state.enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', enemy)
    const battle = engine.combatOf(run, 'p1')
    battle.actor = 'player'
    battle.playerAp = 6
    assert.equal(engine.useConsumable(run, 'p1', item.id).ok, true, `${label} : potion en combat`)
    assert.ok(me.hp > 10)
    run.combats.length = 0
    // au campement : on se soigne comme partout
    me.hp = 10
    engine.enterHub(run, 'p1', me.mapId)
    assert.equal(engine.useConsumable(run, 'p1', item.id).ok, true, `${label} : potion au campement`)
  }
})

test('filon riche, marchand égaré, sol piégé : ce que l’étage reçoit à sa création', () => {
  const { engine, data } = game
  // filon riche : chaque ressource donne deux fois plus — celles du plan comme le salpêtre posé au hasard
  const rich = drawn(2, 'rich_vein')
  const defs = new Map(data.MAPS[rich.mapId].resources.map((resource) => [resource.id, resource]))
  // (ce que la carte dessine, le salpêtre, et les ressources de la région posées au hasard)
  const regional = (resource) => data.REGIONAL_NODES.find((rule) => rule.type === resource.type)?.charges
  const planned = (resource) => (resource.type === 'saltpeter' ? data.SALTPETER_RULES.charges : regional(resource) ?? Math.max(1, defs.get(resource.id).charges ?? 1))
  // (les obstacles qu'on dégage — éboulis, ronces, tertres — ne sont pas des filons ; ceux des zones : voir obstacles.test.mjs)
  const veins = (state) => state.resources.filter((resource) => !data.OBSTACLE_WORKS[resource.type] && !resource.zone)
  assert.ok(veins(rich.state).length > 0)
  for (const resource of veins(rich.state)) {
    assert.equal(resource.charges, planned(resource) * 2, `${resource.id} : charges doublées`)
  }
  // un étage ordinaire garde les charges du plan
  const plain = seeded(11, () => {
    for (let guard = 0; guard < 80; guard += 1) {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      engine.navigateToMap(run, 'p1', rich.mapId)
      if (!run.world.maps[rich.mapId].modifiers.includes('rich_vein')) return run.world.maps[rich.mapId]
    }
    return null
  })
  for (const resource of veins(plain)) assert.equal(resource.charges, resource.type === 'saltpeter' || regional(resource) ? planned(resource) : defs.get(resource.id).charges ?? resource.charges)

  // marchand égaré : un marchand ambulant est là, sur du sol qu'on rejoint
  const lost = drawn(3, 'lost_merchant')
  const merchants = lost.state.npcs.filter((npc) => npc.role === 'wandering_merchant')
  assert.equal(merchants.length, 1, 'un marchand ambulant, un seul')
  assert.ok(walkSteps(game, lost.run, lost.mapId, lost.state.start).has(key(merchants[0])), 'on peut le rejoindre')
  assert.ok(engine.getWanderingMerchantStock(lost.run, 'p1', merchants[0].id).length > 0, 'il a de quoi vendre')

  // sol piégé : les pièges vivants que la carte peut porter, et des chausse-trapes en plus
  let trappedTraps = 0
  let trappedFloors = 0
  let plainTraps = 0
  let plainFloors = 0
  for (let seed = 1; seed <= 60; seed += 1) {
    seeded(seed, () => {
      const run = campaignThrough(8)
      for (const mapId of data.MAP_ORDER.slice(1, 8)) {
        const state = run.world.maps[mapId]
        if (state.modifiers.includes('trapped')) {
          trappedFloors += 1
          trappedTraps += state.traps.length
          const kinds = new Set(state.traps.map((trap) => trap.type))
          assert.ok(kinds.has('spike'), `${mapId} : des chausse-trapes`)
          assert.ok(kinds.size >= 3, `${mapId} : au moins trois sortes de pièges (${[...kinds]})`)
          assert.ok(state.traps.filter((trap) => trap.type === 'gate').length <= 1 && state.traps.filter((trap) => trap.type === 'boulder').length <= 1)
        } else {
          plainFloors += 1
          plainTraps += state.traps.length
        }
      }
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(trappedFloors >= 20, `${trappedFloors} étages piégés vus`)
  assert.ok(trappedTraps / trappedFloors > (plainTraps / plainFloors) * 1.8, `pièges par étage : ${(trappedTraps / trappedFloors).toFixed(1)} piégé, ${(plainTraps / plainFloors).toFixed(1)} ordinaire`)
})

test('chaque carte du parcours a au moins un piège', () => {
  const { data } = game
  for (let seed = 1; seed <= 25; seed += 1) {
    seeded(seed, () => {
      const run = campaignThrough(data.MAP_ORDER.length)
      for (const mapId of data.MAP_ORDER) assert.ok(run.world.maps[mapId].traps.length >= 1, `${mapId}, graine ${seed} : au moins un piège`)
    })
  }
})

test('l’étage s’annonce à chacun en arrivant, et ses modificateurs sont les mêmes pour tous', () => {
  const { engine, data } = game
  seeded(8, () => {
    const run = campaignThrough(4, 2)
    const mapId = data.MAP_ORDER[3]
    const mods = engine.floorModifiersOf(run, mapId)
    assert.ok(mods.length >= 1)
    for (const pid of run.playerOrder) {
      const log = engine.playerOf(run, pid).eventLog
      for (const entry of mods) {
        assert.equal(log.filter((line) => line.includes(`Étage — ${entry.name} : ${entry.text}`)).length, 1, `${pid} : « ${entry.name} » annoncé une fois`)
      }
    }
    // un troisième joueur qui rejoint le groupe : la carte grandit, ses modificateurs restent, il est prévenu
    const before = [...run.world.maps[mapId].modifiers]
    const cy = engine.addPlayer(run, { name: 'Cy', classId: 'archer', join: 'p1' })
    assert.equal(cy.mapId, mapId)
    assert.deepEqual(run.world.maps[mapId].modifiers, before)
    for (const entry of mods) assert.ok(cy.eventLog.some((line) => line.includes(`Étage — ${entry.name}`)), `Cy lit « ${entry.name} »`)
    // un détour par le campement ne répète pas l'annonce
    const length = run.players.p1.eventLog.length
    engine.enterHub(run, 'p1', mapId)
    engine.startNextLevel(run, 'p1')
    const written = run.players.p1.eventLog.slice(0, run.players.p1.eventLog.length - length)
    assert.equal(written.filter((line) => line.includes('Étage — ')).length, 0)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('les modificateurs et la cache secrète survivent à un chargement ; une ancienne sauvegarde se charge sans', () => {
  const { engine, data } = game
  seeded(12, () => {
    const run = campaignThrough(6)
    const loaded = engine.hydrateRun(saved(run))
    for (const mapId of data.MAP_ORDER.slice(0, 6)) {
      assert.deepEqual(loaded.world.maps[mapId].modifiers, run.world.maps[mapId].modifiers, `${mapId} : mêmes modificateurs`)
      assert.deepEqual(saved(loaded.world.maps[mapId].cacheLevers), saved(run.world.maps[mapId].cacheLevers), `${mapId} : même cache`)
    }
    assert.deepEqual(saved(engine.hydrateRun(saved(loaded))), saved(loaded), 'un second chargement ne change rien')

    // une sauvegarde d'avant : ni modificateurs ni cache, et un identifiant inconnu est écarté
    const old = saved(run)
    for (const state of Object.values(old.world.maps)) {
      delete state.modifiers
      delete state.cacheLevers
    }
    old.world.maps[data.MAP_ORDER[2]].modifiers = ['enraged', 'modificateur_disparu']
    const resumed = engine.hydrateRun(old)
    assert.ok(resumed, 'la sauvegarde se charge')
    assert.deepEqual(resumed.world.maps[data.MAP_ORDER[1]].modifiers, [])
    assert.deepEqual(resumed.world.maps[data.MAP_ORDER[1]].cacheLevers, [])
    assert.deepEqual(resumed.world.maps[data.MAP_ORDER[2]].modifiers, ['enraged'])
    assert.deepEqual(campaignProblems(engine, resumed), [])
    // la carte suivante, nouvelle, tire ses modificateurs
    engine.navigateToMap(resumed, 'p1', data.MAP_ORDER[6])
    assert.ok(resumed.world.maps[data.MAP_ORDER[6]].modifiers.length >= 1)
  })
})

test('cache secrète : un levier ouvre une niche dans un mur, un coffre y attend — jamais un raccourci', () => {
  const { engine, data } = game
  const drawnMaps = data.MAP_ORDER.filter((mapId) => !(data.MAPS[mapId].levers ?? []).length)
  assert.ok(drawnMaps.length >= 8, 'la plupart des cartes n’ont pas de leviers dessinés')
  let floors = 0
  let caches = 0
  let opened = 0
  let buried = 0
  for (let seed = 1; seed <= 30; seed += 1) {
    seeded(seed, () => {
      const run = campaignThrough(data.MAP_ORDER.length)
      for (const mapId of data.MAP_ORDER) {
        const state = run.world.maps[mapId]
        const map = engine.mapOf(run, mapId)
        const label = `${mapId}, graine ${seed}`
        if ((data.MAPS[mapId].levers ?? []).length) {
          assert.deepEqual(state.cacheLevers, [], `${label} : la carte garde ses leviers dessinés, sans cache en plus`)
          continue
        }
        floors += 1
        assert.ok(state.cacheLevers.length <= 1)
        const lever = state.cacheLevers[0]
        if (!lever) continue
        caches += 1
        const niche = lever.cache
        assert.equal(state.levers[lever.id], false, `${label} : levier pas encore tiré`)
        assert.deepEqual(lever.opensWalls, lever.buried ? [] : [niche])
        if (lever.buried) buried += 1
        // le levier : sur du sol libre, qu'on rejoint à pied, loin de la niche
        const reach = walkSteps(game, run, mapId, state.start)
        assert.ok(reach.has(key(lever)), `${label} : on rejoint le levier`)
        const others = [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.resources, ...state.traps, ...state.enemies.filter((enemy) => enemy.alive)].filter(Boolean).map(key)
        assert.ok(!others.includes(key(lever)), `${label} : le levier seul sur sa case`)
        // (obstacles ouverts : un éboulis posé devant la niche reste une entrée)
        const doors = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => openPlan(state)[niche.y + dy]?.[niche.x + dx] === '.')
        if (lever.buried) {
          // un coffre enfoui : sous une dalle, sur du sol libre qu'on rejoint à pied, loin du levier
          assert.ok(reach.has(key(niche)), `${label} : on rejoint la dalle`)
          assert.ok(!others.includes(key(niche)), `${label} : rien sur la dalle`)
          assert.ok(Math.abs(niche.x - lever.x) + Math.abs(niche.y - lever.y) >= 3, `${label} : le levier n’est pas sur le coffre`)
        } else {
          // une niche : un mur, pas au bord, qui ne touche le sol que d'un côté
          assert.equal(state.tiles[niche.y][niche.x], '#', `${label} : la niche est encore un mur`)
          assert.ok(niche.x >= 1 && niche.y >= 1 && niche.x < 14 && niche.y < map.height - 1, `${label} : pas au bord (${key(niche)})`)
          assert.equal(doors.length, 1, `${label} : une seule entrée`)
        }
        assert.ok(!state.chests.some((chest) => chest.x === niche.x && chest.y === niche.y), 'pas de coffre visible avant')

        // on tire le levier (à côté de lui) : le mur s'ouvre, le coffre apparaît, rien d'autre ne s'ouvre
        if (seed > 12) continue
        const me = run.players.p1
        engine.navigateToMap(run, 'p1', mapId)
        const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: lever.x + dx, y: lever.y + dy })).find((cell) => reach.has(key(cell)) && !engine.enemyAtPosition(run, cell.x, cell.y, mapId))
        if (!beside) continue
        me.position = beside
        assert.ok(engine.nearbyInteractions(run, 'p1').some((choice) => choice.kind === 'lever' && choice.entity.id === lever.id), `${label} : le levier est à portée`)
        const chestsBefore = state.chests.length
        const result = engine.activateLever(run, 'p1', lever.id)
        assert.equal(result.ok, true, result.reason)
        assert.deepEqual(result.openedPositions, lever.buried ? [] : [niche])
        assert.deepEqual(result.cache, niche)
        opened += 1
        assert.equal(state.tiles[niche.y][niche.x], '.', 'la cache est sur du sol')
        assert.equal(state.levers[lever.id], true)
        assert.equal(state.chests.length, chestsBefore + 1)
        const chest = state.chests.at(-1)
        assert.deepEqual([chest.x, chest.y, chest.opened], [niche.x, niche.y, false])
        const after = walkSteps(game, run, mapId, state.start)
        assert.deepEqual([...after.keys()].filter((cell) => !reach.has(cell)), lever.buried ? [] : [key(niche)], `${label} : rien d’autre ne s’ouvre`)
        assert.equal(engine.activateLever(run, 'p1', lever.id).ok, false, 'un levier ne se tire qu’une fois')
        assert.ok(!engine.nearbyInteractions(run, 'p1').some((choice) => choice.kind === 'lever'), 'il n’est plus proposé')
        // le coffre s'ouvre comme un autre
        const door = doors.map(([dx, dy]) => ({ x: niche.x + dx, y: niche.y + dy })).find((cell) => !engine.enemyAtPosition(run, cell.x, cell.y, mapId)) ?? { x: niche.x + doors[0][0], y: niche.y + doors[0][1] }
        me.position = door
        const loot = engine.openNearbyChest(run, 'p1', chest)
        assert.equal(loot.ok, true, loot.reason)
        assert.equal(chest.opened, true)
      }
      assert.deepEqual(campaignProblems(engine, run), [])
      assert.deepEqual(saved(engine.hydrateRun(saved(run))).world.maps[data.MAP_ORDER[1]].tiles, run.world.maps[data.MAP_ORDER[1]].tiles, 'les murs ouverts restent ouverts après un chargement')
    })
  }
  const share = caches / floors
  assert.equal(engine.HIDDEN_CACHE_SPAWN_CHANCE, 0.6)
  assert.ok(share > 0.45 && share < 0.7, `une cache sur ${Math.round(share * 100)} % des cartes sans leviers dessinés`)
  assert.ok(opened >= 40, `${opened} caches ouvertes`)
  assert.ok(buried > 0 && buried < caches, `les deux sortes existent : ${buried} coffres enfouis, ${caches - buried} niches`)

  // quelqu'un se tient sur la dalle : le coffre remonte juste à côté, jamais sur lui
  seeded(4, () => {
    for (let guard = 0; guard < 40; guard += 1) {
      const run = campaignThrough(data.MAP_ORDER.length)
      const mapId = data.MAP_ORDER.find((id) => run.world.maps[id].cacheLevers[0]?.buried)
      if (!mapId) continue
      const state = run.world.maps[mapId]
      const lever = state.cacheLevers[0]
      engine.navigateToMap(run, 'p1', mapId)
      run.players.p1.position = { ...lever.cache }
      // (un levier s'actionne à portée de main : de loin, rien ne bouge)
      const apart = Math.abs(lever.x - lever.cache.x) + Math.abs(lever.y - lever.cache.y) > 1
      if (apart) assert.equal(engine.activateLever(run, 'p1', lever.id).ok, false)
      engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      engine.navigateToMap(run, 'p2', mapId)
      run.players.p2.position = { ...lever.cache }
      run.players.p1.position = { x: lever.x, y: lever.y }
      const result = engine.activateLever(run, 'p1', lever.id)
      assert.equal(result.ok, true)
      assert.notDeepEqual(result.cache, lever.cache, 'pas sous les pieds d’un joueur')
      assert.ok(Math.abs(result.cache.x - lever.cache.x) + Math.abs(result.cache.y - lever.cache.y) <= 3, 'juste à côté')
      assert.equal(state.tiles[result.cache.y][result.cache.x], '.')
      return
    }
    assert.fail('aucun coffre enfoui trouvé')
  })
})

test('monstres enragés au simulateur : des combats plus longs et plus coûteux, qui restent gagnables', async () => {
  const { engine, data } = game
  const { PROFILES, playCampaign, summarize } = await import('./sim/balance-lib.mjs')
  const fightsWith = (modificateurs) => {
    const list = []
    for (const [index, classId] of ['warrior', 'mage', 'archer', 'healer'].entries()) {
      for (const seed of [411, 512]) {
        const result = playCampaign({ engine, data, classId, seed: seed + index * 13, profile: PROFILES.normal, options: { modificateurs } })
        list.push(...result.fights.filter((fight) => !fight.boss && !fight.secret && fight.mapIndex >= 1))
      }
    }
    return list
  }
  const calm = summarize(fightsWith(false), 4)
  const angryFights = fightsWith(['enraged'])
  assert.ok(angryFights.every((fight) => fight.modifiers.includes('enraged')), 'le simulateur joue bien des étages enragés')
  const angry = summarize(angryFights, 4)
  assert.ok(calm.fights > 300 && angry.fights > 300, `${calm.fights} et ${angry.fights} combats mesurés`)
  // la cible décidée : un monstre de base tient au moins 4 tours du joueur — les enragés la respectent mieux encore
  assert.ok(angry.turnsMean > calm.turnsMean, `plus longs : ${angry.turnsMean.toFixed(2)} tours contre ${calm.turnsMean.toFixed(2)}`)
  assert.ok(angry.turnsMean < calm.turnsMean * 1.35, `sans s’éterniser : ${angry.turnsMean.toFixed(2)} tours contre ${calm.turnsMean.toFixed(2)}`)
  assert.ok(angry.underTarget <= calm.underTarget, `moins de combats sous la cible de 4 tours (${Math.round(angry.underTarget * 100)} % contre ${Math.round(calm.underTarget * 100)} %)`)
  assert.ok(angry.hpLost > calm.hpLost, `plus coûteux : ${Math.round(angry.hpLost * 100)} % des points de vie contre ${Math.round(calm.hpLost * 100)} %`)
  assert.ok(angry.winRate >= 0.9 && angry.winRate >= calm.winRate - 0.06, `toujours gagnables : ${Math.round(angry.winRate * 100)} % de victoires contre ${Math.round(calm.winRate * 100)} %`)
})
