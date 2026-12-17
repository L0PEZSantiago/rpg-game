/**
 * Le campement à bâtiments : une campagne neuve n'a que la tente. La forge, l'apothicaire et l'atelier
 * s'ouvrent quand leur artisan rejoint le campement (le forgeron et l'herboriste sont en cage sur une
 * carte, l'artificier demande du salpêtre, l'enchanteresse de l'éther). Chaque bâtiment monte ensuite
 * de niveau avec des matériaux que tout le groupe peut apporter. Les anciennes campagnes reçoivent
 * les bâtiments qu'elles ont déjà mérités ; leur coffre commun, remplacé par la table d'enchantement,
 * devient une vieille malle où l'on ne fait plus que reprendre.
 *
 * (Partout ailleurs, les campagnes d'essai naissent avec un campement déjà bâti : voir useGame.)
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { botsFor, campaignProblems, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

const game = useGame({ camp: 'bare' })
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const steps = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]
/** Le journal de `me` contient-il cette ligne (chaque ligne y porte son heure) ? */
const told = (me, line) => me.eventLog.some((entry) => entry.includes(line))

/** Une campagne neuve (campement nu), à `players` personnages. */
function fresh(players = 1) {
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: `Ami ${index + 1}`, classId: ['mage', 'archer', 'druid'][index - 1] })
  return run
}

/** Les niveaux de tous les bâtiments. */
function levels(run) {
  const { engine, data } = game
  return Object.fromEntries(data.BUILDING_IDS.map((id) => [id, engine.buildingLevelOf(run, id)]))
}

/** De tout, en quantité : pour ne mesurer que la règle. */
function rich(me, quantity = 99) {
  for (const material of Object.keys(game.data.MATERIAL_LABELS)) me.materials[material] = quantity
  me.gold = 99999
}

/** Tout le groupe passe, dans l'ordre, sur les cartes d'indice `from` à `to`. */
function travel(run, from, to) {
  const { engine, data } = game
  for (const mapId of data.MAP_ORDER.slice(from, to + 1)) {
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  }
  return data.MAP_ORDER[to]
}

/** L'état de la carte d'indice `index`. */
const floor = (run, index) => run.world.maps[game.data.MAP_ORDER[index]]

/** Les PNJ d'un étage qui sont des artisans du campement. */
const artisansOn = (state) => (state.npcs ?? []).filter((npc) => npc.artisan)

/** Pose `pid` sur une case de sol à côté de `target` (un monstre qui s'y tient s'efface). */
function standBeside(run, pid, target) {
  const { engine, data } = game
  const me = run.players[pid]
  const state = run.world.maps[me.mapId]
  const map = engine.mapOf(run, me.mapId)
  const cell = AROUND.map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy })).find((spot) => data.mapIsWalkable(map, spot.x, spot.y, state.tiles))
  assert.ok(cell, 'une case de sol à côté')
  const enemy = engine.enemyAtPosition(run, cell.x, cell.y, me.mapId)
  if (enemy) Object.assign(enemy, { x: -50, y: -50 })
  me.position = cell
}

/** `pid` tue `enemy` (points de vie ramenés à 1 avant chaque coup). */
function kill(run, enemy, pid = 'p1') {
  const { engine } = game
  const me = run.players[pid]
  standBeside(run, pid, enemy)
  engine.syncVitals(run, pid, true)
  if (!engine.combatOf(run, pid)) engine.startCombat(run, pid, enemy)
  for (let guard = 0; guard < 80 && engine.combatOf(run, pid); guard += 1) {
    const battle = engine.combatOf(run, pid)
    engine.syncVitals(run, pid, true)
    battle.enemyStats = { ...battle.enemyStats, attack: 1 }
    if (battle.actor === 'enemy') {
      engine.runEnemyTurn(run, pid)
      continue
    }
    battle.enemyHp = 1
    battle.enemyEffects = []
    battle.playerAp = Math.max(battle.playerAp, 4)
    const actor = battle.turnOf ?? pid
    if (!engine.playerNormalAttack(run, actor)?.ok) engine.endPlayerTurn(run, actor)
  }
  assert.equal(enemy.alive, false, `le monstre est tombé (journal : ${me.eventLog.slice(0, 3).join(' | ')})`)
  me.pendingLootModal = null
}

/** Ouvre la cage de l'étage où se tient `pid` : le geôlier tombe, puis la porte s'ouvre. */
function rescue(run, pid = 'p1') {
  const { engine } = game
  const me = run.players[pid]
  const state = run.world.maps[me.mapId]
  const event = state.event
  kill(run, state.enemies.find((enemy) => enemy.id === event.jailerId), pid)
  const npc = state.npcs.find((entry) => entry.id === event.npcId)
  standBeside(run, pid, npc)
  return engine.freePrisoner(run, pid, npc.id)
}

test('une campagne neuve n’a que la tente : forge, apothicaire, atelier et table d’enchantement sont à gagner', () => {
  const { engine, data } = game
  seeded(5, () => {
    const run = fresh()
    const me = run.players.p1
    assert.deepEqual(levels(run), { tent: 1, forge: 0, apothecary: 0, workshop: 0, enchanting: 0 })
    assert.deepEqual(run.world.camp.storage, [])
    rich(me)
    me.inventory.push({ id: 'anneau', kind: 'equipment', slot: 'trinket', name: 'Anneau', rarity: 'common', sockets: [null] })
    engine.enterHub(run, 'p1', null)
    const weapon = me.equipment.weapon
    const before = JSON.stringify([me.gold, me.materials, weapon, me.tools])
    const noForge = { ok: false, reason: 'Forge : pas encore au campement.' }
    assert.deepEqual(engine.upgradeItem(run, 'p1', weapon.id), noForge)
    assert.deepEqual(engine.upgradeItemRarity(run, 'p1', weapon.id), noForge)
    assert.deepEqual(engine.addSocketToItem(run, 'p1', weapon.id), noForge)
    assert.deepEqual(engine.insertSpiritStone(run, 'p1', 'anneau', 0, 'pierre'), noForge)
    assert.deepEqual(engine.removeSpiritStone(run, 'p1', 'anneau', 0), noForge)
    assert.deepEqual(engine.upgradeTool(run, 'p1', 'sickle'), noForge)
    assert.equal(engine.toolUpgradeOf(run, 'p1', 'sickle').forge, 1, 'l’établi dit quelle forge il lui faut')
    for (const id of ['recipe_health_potion', 'recipe_mana_elixir', 'recipe_major_potion']) {
      assert.deepEqual(engine.craftItem(run, 'p1', id), { ok: false, reason: 'Apothicaire : pas encore au campement.' }, id)
    }
    assert.deepEqual(engine.craftItem(run, 'p1', 'recipe_bomb'), { ok: false, reason: 'Artificier : pas encore au campement.' })
    assert.deepEqual(engine.reforgeItem(run, 'p1', weapon.id, 'epic'), { ok: false, reason: 'Enchantement : pas encore au campement.' })
    assert.equal(JSON.stringify([me.gold, me.materials, weapon, me.tools]), before, 'un refus ne coûte rien')
    // la tente, elle, est là : torches et feux de camp
    for (const id of ['recipe_torch', 'recipe_campfire']) assert.equal(engine.craftItem(run, 'p1', id).ok, true, id)
    // chaque recette s'apprend dans un bâtiment, à un niveau qu'il peut atteindre — sauf celle de la forge runique
    const learnt = data.RECIPES.filter((recipe) => recipe.category !== 'runic')
    assert.deepEqual(data.RECIPES.filter((recipe) => recipe.category === 'runic').map((recipe) => recipe.id), ['recipe_boss_shard', 'recipe_ore_to_obsidian'])
    assert.ok(learnt.every((recipe) => data.BUILDINGS[recipe.camp?.building] && recipe.camp.level >= 1 && recipe.camp.level <= data.BUILDINGS[recipe.camp.building].maxLevel), 'un bâtiment et un niveau par recette')
    const perBuilding = {}
    for (const recipe of learnt) perBuilding[recipe.camp.building] = (perBuilding[recipe.camp.building] ?? 0) + 1
    // (la forge : douze équipements, le burin, l'éclat de stabilité, et la loupe de sertisseur depuis le 2026-12-16)
    assert.deepEqual(perBuilding, { tent: 2, apothecary: 3, workshop: 1, forge: 15 })
    // sans forge, rien ne s'y forge
    for (const recipe of engine.recipesFor(me.classId).filter((entry) => entry.camp?.building === 'forge')) {
      assert.deepEqual(engine.craftItem(run, 'p1', recipe.id), noForge, recipe.id)
    }
    // sur la carte, le forgeron de passage travaille toujours : la forge du campement n'y est pour rien
    me.phase = 'exploring'
    assert.notEqual(engine.upgradeItem(run, 'p1', weapon.id).reason, noForge.reason)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('le forgeron est en cage dès la première carte : le geôlier tombé, on l’ouvre et la forge s’allume', () => {
  const { engine, data } = game
  for (let seed = 1; seed <= 30; seed += 1) {
    seeded(seed, () => {
      const run = fresh()
      const state = floor(run, 0)
      const { event } = state
      assert.deepEqual([event?.kind, event?.artisan, event?.status, event?.key], ['prisoner', 'smith', 'active', false], `graine ${seed}`)
      const npc = state.npcs.find((entry) => entry.id === event.npcId)
      assert.deepEqual([npc.role, npc.artisan, npc.name, npc.dialogue], ['prisoner', 'smith', data.ARTISANS.smith.name, data.ARTISANS.smith.caged])
      assert.equal(artisansOn(state).length, 1, 'un seul artisan sur la première carte')
      const jailer = state.enemies.find((enemy) => enemy.id === event.jailerId)
      assert.ok(jailer?.jailer && jailer.alive && !jailer.isBoss && !jailer.stealth, 'un monstre ordinaire, bien visible, a la clé')
      assert.equal(state.enemies.filter((enemy) => enemy.jailer).length, 1)
      // la cage : pas sur le départ, et on peut marcher jusqu'à elle
      const reach = walkSteps(game, run, data.MAP_ORDER[0], state.start)
      assert.ok(steps(npc, state.start) >= 1 && AROUND.some(([dx, dy]) => reach.has(`${npc.x + dx},${npc.y + dy}`)), `cage accessible (graine ${seed})`)
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  seeded(5, () => {
    const run = fresh()
    const me = run.players.p1
    const mapId = data.MAP_ORDER[0]
    const state = floor(run, 0)
    const { event } = state
    const npc = state.npcs.find((entry) => entry.id === event.npcId)
    const jailer = state.enemies.find((enemy) => enemy.id === event.jailerId)
    assert.deepEqual([engine.floorEventOf(run, mapId).name, engine.floorEventOf(run, mapId).progress], [data.ARTISANS.smith.name, 'Le geôlier a la clé'])
    standBeside(run, 'p1', npc)
    assert.match(engine.freePrisoner(run, 'p1', npc.id).reason, /geôlier a la clé/)
    // un autre monstre ne donne pas la clé
    const other = state.enemies.find((enemy) => enemy.alive && !enemy.isBoss && !enemy.jailer)
    if (other) {
      kill(run, other)
      assert.equal(event.key, false)
    }
    kill(run, jailer)
    assert.equal(event.key, true)
    assert.equal(engine.artisanAtCamp(run, 'smith'), false)
    me.position = { ...state.start }
    if (steps(me.position, npc) > 1) assert.match(engine.freePrisoner(run, 'p1', npc.id).reason, /Approche/)
    standBeside(run, 'p1', npc)
    const gold = me.gold
    const freed = engine.freePrisoner(run, 'p1', npc.id)
    assert.deepEqual(freed, { ok: true, npcId: npc.id, artisan: 'smith', building: 'forge' })
    assert.equal(me.gold, gold, 'un artisan ne paie pas : il ouvre son bâtiment')
    assert.deepEqual(levels(run), { tent: 1, forge: 1, apothecary: 0, workshop: 0, enchanting: 0 })
    assert.equal(engine.artisanAtCamp(run, 'smith'), true)
    assert.deepEqual([event.status, artisansOn(state).length], ['done', 0], 'il a quitté la carte')
    assert.equal(engine.floorEventOf(run, mapId).progress, `${data.ARTISANS.smith.name} a rejoint le campement`)
    assert.ok(told(me, data.ARTISANS.smith.freed), 'le journal le dit')
    assert.equal(engine.freePrisoner(run, 'p1', npc.id).ok, false, 'on ne le libère qu’une fois')
    // au campement, la forge travaille
    rich(me)
    engine.enterHub(run, 'p1', null)
    assert.notEqual(engine.upgradeItem(run, 'p1', me.equipment.weapon.id).reason, 'Forge : pas encore au campement.')
    assert.deepEqual(engine.upgradeTool(run, 'p1', 'sickle'), { ok: true, toolId: 'sickle', tier: 1 })
    assert.deepEqual(campaignProblems(engine, run), [])
    // … et une partie enregistrée puis rechargée retrouve sa forge
    assert.deepEqual(engine.hydrateRun(saved(run)).world.camp, run.world.camp)
  })
})

test('tant qu’il n’est pas libre, un artisan attend sur chaque carte suivante ; une seule cage par étage, le forgeron d’abord', () => {
  const { engine, data } = game
  seeded(11, () => {
    const run = fresh()
    travel(run, 1, 3)
    for (const index of [0, 1, 2, 3]) {
      const state = floor(run, index)
      assert.deepEqual([state.event?.kind, state.event?.artisan], ['prisoner', 'smith'], `carte ${index + 1}`)
      // (l'artificier ou l'enchanteresse, eux, attendent là où il reste de la place : deux ou trois personnages par étage)
      const askers = artisansOn(state).filter((npc) => npc.role === 'artisan')
      assert.deepEqual(artisansOn(state).filter((npc) => npc.role !== 'artisan').map((npc) => npc.artisan), ['smith'], `carte ${index + 1}`)
      assert.ok(askers.length <= (index === 0 ? 0 : 1), `carte ${index + 1} : un seul demande un service, jamais sur la première`)
    }
    // libéré sur la quatrième carte : ses autres cages se vident, leurs geôliers redeviennent des monstres comme les autres
    assert.equal(rescue(run).ok, true)
    for (const index of [0, 1, 2]) {
      const state = floor(run, index)
      assert.deepEqual([state.event, artisansOn(state).filter((npc) => npc.artisan === 'smith').length, state.enemies.filter((enemy) => enemy.jailer).length], [null, 0, 0], `carte ${index + 1}`)
    }
    assert.equal(floor(run, 3).event.status, 'done')
    // la carte suivante : c'est le tour de l'herboriste
    travel(run, 4, 4)
    assert.deepEqual([floor(run, 4).event?.kind, floor(run, 4).event?.artisan], ['prisoner', 'herbalist'])
    const cage = floor(run, 4).npcs.find((npc) => npc.id === floor(run, 4).event.npcId)
    assert.deepEqual([cage.name, cage.dialogue], [data.ARTISANS.herbalist.name, data.ARTISANS.herbalist.caged])
    assert.deepEqual(rescue(run), { ok: true, npcId: cage.id, artisan: 'herbalist', building: 'apothecary' })
    assert.deepEqual(levels(run), { tent: 1, forge: 1, apothecary: 1, workshop: 0, enchanting: 0 })
    // ensuite, plus de cage d'artisan : les étages retrouvent leurs événements ordinaires
    travel(run, 5, 9)
    for (const index of [5, 6, 7, 8, 9]) {
      assert.equal(floor(run, index).event?.artisan, undefined, `carte ${index + 1}`)
      assert.ok(artisansOn(floor(run, index)).every((npc) => npc.role === 'artisan' && npc.artisan === ['artificer', 'enchanter'][index % 2]), `carte ${index + 1} : plus que l’artificier ou l’enchanteresse, chacun son tour`)
    }
    // eux attendent toujours : sur les cartes où il reste de la place
    for (const id of ['artificer', 'enchanter']) assert.ok([5, 6, 7, 8, 9].some((index) => artisansOn(floor(run, index)).some((npc) => npc.artisan === id)), `${id} attend toujours`)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('l’herboriste n’est jamais sur la première carte, et un étage sans monstre ordinaire n’a pas de cage', () => {
  const { engine, data } = game
  assert.deepEqual(data.ARTISAN_IDS.map((id) => [id, data.ARTISANS[id].way, data.ARTISANS[id].fromMap, data.ARTISANS[id].building]), [
    ['smith', 'rescue', 0, 'forge'],
    ['herbalist', 'rescue', 1, 'apothecary'],
    ['artificer', 'quest', 1, 'workshop'],
    ['enchanter', 'quest', 2, 'enchanting'],
  ])
  seeded(3, () => {
    const run = fresh()
    engine.unlockBuilding(run, 'forge')
    assert.equal(engine.unlockBuilding(run, 'forge'), false, 'un bâtiment ne s’ouvre qu’une fois')
    // la première carte refaite alors que le forgeron est déjà au campement : personne d'autre n'y attend
    for (let again = 0; again < 12; again += 1) {
      delete run.world.maps[data.MAP_ORDER[0]]
      engine.navigateToMap(run, 'p1', data.MAP_ORDER[0])
      assert.deepEqual([artisansOn(floor(run, 0)), floor(run, 0).event?.artisan ?? null], [[], null], 'ni herboriste ni artificier sur la première carte')
    }
    // (la première carte est née avec la cage du forgeron ; ce sont les suivantes qu'on regarde)
    travel(run, 1, 1)
    assert.equal(floor(run, 1).event?.artisan, 'herbalist')
    assert.deepEqual(artisansOn(floor(run, 1)).map((npc) => npc.artisan).filter((id) => id !== 'artificer'), ['herbalist'], '(l’artificier, s’il reste de la place)')
  })
})

test('l’artificier demande du salpêtre : quatre poignées, et son atelier ouvre', () => {
  const { engine, data } = game
  seeded(9, () => {
    const run = fresh()
    const me = run.players.p1
    assert.deepEqual(artisansOn(floor(run, 0)).filter((npc) => npc.role === 'artisan'), [], 'pas sur la première carte')
    // il attend sur une des cartes suivantes, la première où il reste de la place (deux ou trois personnages par étage)
    let at = 0
    for (let index = 1; index <= 8 && !at; index += 1) {
      travel(run, index, index)
      if (floor(run, index).npcs.some((entry) => entry.role === 'artisan')) at = index
    }
    assert.ok(at > 0, 'l’artificier attend sur une carte suivante')
    const mapId = data.MAP_ORDER[at]
    const state = floor(run, at)
    const npc = state.npcs.find((entry) => entry.role === 'artisan')
    assert.deepEqual([npc.artisan, npc.name, npc.dialogue], ['artificer', data.ARTISANS.artificer.name, data.ARTISANS.artificer.asks])
    assert.deepEqual(data.ARTISANS.artificer.wants, { saltpeter: 4 })
    const reach = walkSteps(game, run, mapId, state.start)
    assert.ok(AROUND.some(([dx, dy]) => reach.has(`${npc.x + dx},${npc.y + dy}`)), 'on peut marcher jusqu’à lui')
    me.position = { ...state.start }
    if (steps(me.position, npc) > 1) assert.deepEqual(engine.helpArtisan(run, 'p1', npc.id), { ok: false, reason: 'Approche-toi.' })
    standBeside(run, 'p1', npc)
    assert.deepEqual(engine.helpArtisan(run, 'p1', 'personne'), { ok: false, reason: 'Personne à aider ici.' })
    me.materials.saltpeter = 0
    assert.deepEqual(engine.helpArtisan(run, 'p1', npc.id), { ok: false, reason: 'Il te manque : Salpêtre (0/4).' })
    me.materials.saltpeter = 3
    assert.deepEqual(engine.helpArtisan(run, 'p1', npc.id), { ok: false, reason: 'Il te manque : Salpêtre (3/4).' })
    assert.deepEqual([me.materials.saltpeter, engine.buildingLevelOf(run, 'workshop')], [3, 0])
    me.materials.saltpeter = 6
    assert.deepEqual(engine.helpArtisan(run, 'p1', npc.id), { ok: true, npcId: npc.id, artisan: 'artificer', building: 'workshop' })
    assert.deepEqual([me.materials.saltpeter, engine.buildingLevelOf(run, 'workshop')], [2, 1])
    assert.ok(told(me, data.ARTISANS.artificer.freed))
    for (let index = 1; index <= at; index += 1) assert.equal(artisansOn(floor(run, index)).some((entry) => entry.artisan === 'artificer'), false, 'il a quitté toutes les cartes')
    assert.deepEqual(engine.helpArtisan(run, 'p1', npc.id), { ok: false, reason: 'Personne à aider ici.' })
    travel(run, at + 1, at + 1)
    assert.equal(artisansOn(floor(run, at + 1)).some((entry) => entry.artisan === 'artificer'), false, 'ni les suivantes')
    // au campement : des bombes, une par fabrication
    rich(me)
    me.materials.bomb = 0
    engine.enterHub(run, 'p1', null)
    assert.equal(engine.craftItem(run, 'p1', 'recipe_bomb').ok, true)
    assert.equal(me.materials.bomb, 1)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('l’enchanteresse demande six gouttes d’éther, à partir de la troisième carte : sa table d’enchantement ouvre', () => {
  const { engine, data } = game
  seeded(19, () => {
    const run = fresh()
    const me = run.players.p1
    const enchanter = data.ARTISANS.enchanter
    // l'artificier déjà installé : elle est la seule à demander un service
    engine.unlockBuilding(run, 'workshop')
    travel(run, 1, 1)
    for (const index of [0, 1]) assert.equal(artisansOn(floor(run, index)).some((npc) => npc.artisan === 'enchanter'), false, `pas sur la carte ${index + 1}`)
    let at = 0
    for (let index = 2; index <= 10 && !at; index += 1) {
      travel(run, index, index)
      if (floor(run, index).npcs.some((entry) => entry.artisan === 'enchanter')) at = index
    }
    assert.ok(at >= 2, 'elle attend à partir de la troisième carte')
    const mapId = data.MAP_ORDER[at]
    const state = floor(run, at)
    const npc = state.npcs.find((entry) => entry.artisan === 'enchanter')
    assert.deepEqual([npc.role, npc.name, npc.dialogue, npc.portrait], ['artisan', enchanter.name, enchanter.asks, enchanter.portrait])
    assert.deepEqual(enchanter.wants, { ether_drop: 6 })
    assert.match(enchanter.asks, /[Ss]ix gouttes d’éther/, 'sa réplique porte la règle')
    const reach = walkSteps(game, run, mapId, state.start)
    assert.ok(AROUND.some(([dx, dy]) => reach.has(`${npc.x + dx},${npc.y + dy}`)), 'on peut marcher jusqu’à elle')
    standBeside(run, 'p1', npc)
    me.materials.ether_drop = 5
    assert.deepEqual(engine.helpArtisan(run, 'p1', npc.id), { ok: false, reason: `Il te manque : ${data.MATERIAL_LABELS.ether_drop} (5/6).` })
    assert.deepEqual([me.materials.ether_drop, engine.buildingLevelOf(run, 'enchanting')], [5, 0])
    me.materials.ether_drop = 9
    assert.deepEqual(engine.helpArtisan(run, 'p1', npc.id), { ok: true, npcId: npc.id, artisan: 'enchanter', building: 'enchanting' })
    assert.deepEqual([me.materials.ether_drop, engine.buildingLevelOf(run, 'enchanting')], [3, 1])
    assert.ok(told(me, enchanter.freed))
    for (let index = 2; index <= at; index += 1) assert.equal(artisansOn(floor(run, index)).some((entry) => entry.artisan === 'enchanter'), false, 'elle a quitté toutes les cartes')
    travel(run, at + 1, at + 1)
    assert.equal(artisansOn(floor(run, at + 1)).some((entry) => entry.role === 'artisan'), false, 'plus personne ne demande rien')
    assert.deepEqual(campaignProblems(engine, run), [])

    // tant que l'artificier attend lui aussi, ils se partagent les étages : un seul par étage, chacun son tour
    const both = fresh()
    const seen = new Set()
    for (let index = 1; index <= 9; index += 1) {
      travel(both, index, index)
      const askers = floor(both, index).npcs.filter((entry) => entry.role === 'artisan').map((entry) => entry.artisan)
      assert.ok(askers.length <= 1, `carte ${index + 1} : ${askers.join(', ')}`)
      if (!askers.length) continue
      assert.equal(askers[0], index < 2 ? 'artificer' : ['artificer', 'enchanter'][index % 2], `carte ${index + 1}`)
      seen.add(askers[0])
    }
    assert.deepEqual([...seen].sort(), ['artificer', 'enchanter'], 'on croise l’un et l’autre')
    assert.deepEqual(campaignProblems(engine, both), [])
  })
})

test('un chantier se paie en matériaux, à plusieurs, jamais en or', () => {
  const { engine, data } = game
  // les prix : des matériaux connus, pas d'or, et un éclat de boss au dernier niveau
  for (const id of data.BUILDING_IDS) {
    const def = data.BUILDINGS[id]
    for (let level = 1; level <= def.maxLevel; level += 1) {
      const { cost, grants } = def.levels[level]
      assert.ok(grants, `${id} ${level} dit ce qu’il apporte`)
      for (const [material, quantity] of Object.entries(cost)) assert.ok(data.MATERIAL_LABELS[material] && material !== 'gold' && quantity > 0, `${id} ${level} : ${material}`)
      if (level === 1) assert.equal(Object.keys(cost).length, 0, `${id} : c’est son artisan qui l’ouvre, pas un chantier`)
      if (level === 3) assert.ok(cost.boss_shard >= 1, `${id} : le dernier niveau demande un éclat de boss`)
      if (level >= 2) assert.ok(Object.keys(cost).length >= 3, `${id} ${level}`)
    }
  }
  seeded(4, () => {
    const run = fresh(2)
    const [ana, ami] = [run.players.p1, run.players.p2]
    assert.deepEqual(engine.contributeToBuilding(run, 'p1', 'enchanting'), { ok: false, reason: 'Les chantiers se mènent au campement.' })
    // un bâtiment à artisan ne se bâtit pas ; la tente n'a qu'un niveau
    for (const pid of run.playerOrder) engine.enterHub(run, pid, null)
    rich(ana)
    assert.equal(engine.buildingPlanOf(run, 'p1', 'enchanting').next, null)
    assert.deepEqual(engine.contributeToBuilding(run, 'p1', 'enchanting'), { ok: false, reason: 'Ce bâtiment attend son artisan.' })
    assert.deepEqual(engine.contributeToBuilding(run, 'p1', 'tent'), { ok: false, reason: 'Ce bâtiment ne peut pas être meilleur.' })
    assert.deepEqual(engine.contributeToBuilding(run, 'p1', 'moulin'), { ok: false, reason: 'Bâtiment inconnu.' })
    assert.equal(engine.buildingPlanOf(run, 'p1', 'moulin'), null)
    // la table d'enchantement ouverte : son niveau 2 demande 12 gouttes d'éther, 8 gemmes, 3 cristaux de brume
    engine.unlockBuilding(run, 'enchanting')
    const price = { ether_drop: 12, gem: 8, mist_crystal: 3 }
    for (const me of [ana, ami]) Object.assign(me.materials, { ether_drop: 0, gem: 0, mist_crystal: 0 })
    assert.deepEqual(engine.buildingPlanOf(run, 'p1', 'enchanting'), { level: 1, maxLevel: 3, next: 2, cost: price, paid: { ether_drop: 0, gem: 0, mist_crystal: 0 }, missing: price, mine: {}, canGive: false })
    assert.deepEqual(engine.contributeToBuilding(run, 'p1', 'enchanting'), { ok: false, reason: 'Tu n’as rien de ce qu’il manque.' })
    // Ana apporte ce qu'elle a : jamais plus que ce qu'il manque
    Object.assign(ana.materials, { ether_drop: 7, gem: 20, mist_crystal: 3 })
    const gold = [ana.gold, ami.gold]
    assert.deepEqual(engine.buildingPlanOf(run, 'p1', 'enchanting').mine, { ether_drop: 7, gem: 8, mist_crystal: 3 })
    assert.deepEqual(engine.contributeToBuilding(run, 'p1', 'enchanting'), { ok: true, buildingId: 'enchanting', given: { ether_drop: 7, gem: 8, mist_crystal: 3 }, level: 1, built: false })
    assert.deepEqual([ana.materials.ether_drop, ana.materials.gem, ana.materials.mist_crystal, engine.buildingLevelOf(run, 'enchanting')], [0, 12, 0, 1])
    assert.deepEqual(engine.buildingPlanOf(run, 'p2', 'enchanting'), { level: 1, maxLevel: 3, next: 2, cost: price, paid: { ether_drop: 7, gem: 8, mist_crystal: 3 }, missing: { ether_drop: 5 }, mine: {}, canGive: false })
    assert.deepEqual(engine.contributeToBuilding(run, 'p1', 'enchanting'), { ok: false, reason: 'Tu n’as rien de ce qu’il manque.' })
    // le chantier survit à une sauvegarde
    assert.deepEqual(engine.hydrateRun(saved(run)).world.camp, run.world.camp)
    // son ami finit le chantier
    ami.materials.ether_drop = 30
    assert.deepEqual(engine.contributeToBuilding(run, 'p2', 'enchanting'), { ok: true, buildingId: 'enchanting', given: { ether_drop: 5 }, level: 2, built: true })
    assert.deepEqual([ami.materials.ether_drop, engine.buildingLevelOf(run, 'enchanting'), run.world.camp.buildings.enchanting.paid], [25, 2, {}])
    for (const me of [ana, ami]) assert.ok(told(me, 'Enchantement : niveau 2.'), 'tout le groupe l’apprend')
    assert.deepEqual([ana.gold, ami.gold], gold, 'pas une pièce d’or')
    // la forge ouverte : deux niveaux à monter, payés au prix juste, puis plus rien
    rich(ana)
    engine.unlockBuilding(run, 'forge')
    for (const level of [2, 3]) {
      const cost = data.BUILDINGS.forge.levels[level].cost
      rich(ana)
      const done = engine.contributeToBuilding(run, 'p1', 'forge')
      assert.deepEqual(done, { ok: true, buildingId: 'forge', given: cost, level, built: true })
      for (const [material, quantity] of Object.entries(cost)) assert.equal(ana.materials[material], 99 - quantity, material)
      assert.ok(told(ami, `Forge : niveau ${level}.`))
    }
    assert.deepEqual(engine.contributeToBuilding(run, 'p1', 'forge'), { ok: false, reason: 'Ce bâtiment ne peut pas être meilleur.' })
    assert.deepEqual(engine.buildingPlanOf(run, 'p1', 'forge'), { level: 3, maxLevel: 3, next: null, cost: {}, paid: {}, missing: {}, mine: {}, canGive: false })
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('chaque niveau apporte quelque chose : outils, potion majeure, fabrications doublées', () => {
  const { engine, data } = game
  seeded(6, () => {
    const run = fresh()
    const me = run.players.p1
    for (const id of ['forge', 'apothecary', 'workshop', 'enchanting']) engine.unlockBuilding(run, id)
    const setLevel = (id, level) => { run.world.camp.buildings[id].level = level }
    const potions = (effect) => me.inventory.filter((item) => item.kind === 'consumable' && item.effect === effect).reduce((sum, item) => sum + item.quantity, 0)
    const major = data.RECIPES.find((recipe) => recipe.id === 'recipe_major_potion')
    const health = data.RECIPES.find((recipe) => recipe.id === 'recipe_health_potion')
    rich(me)
    me.materials.bomb = 0
    // sur une carte, rien ne se fabrique (il n'y a plus de forgeron ni d'artisan de passage) : ni la
    // potion majeure ni la potion de soin, quel que soit le niveau de l'apothicaire
    setLevel('apothecary', 3)
    me.inventory = []
    for (const recipe of [major, health]) {
      assert.deepEqual(engine.craftItem(run, 'p1', recipe.id), { ok: false, reason: 'Cela se fabrique au campement : apothicaire.' }, recipe.id)
    }
    assert.deepEqual(me.inventory, [], 'un refus ne donne rien')
    setLevel('apothecary', 1)
    engine.enterHub(run, 'p1', null)
    // apothicaire : la potion majeure au niveau 2, deux potions par fabrication au niveau 3
    assert.deepEqual(engine.craftItem(run, 'p1', major.id), { ok: false, reason: 'Apothicaire : niveau 2 requis.' })
    assert.equal(engine.craftItem(run, 'p1', health.id).ok, true)
    assert.equal(potions(health.result.effect), health.result.quantity)
    setLevel('apothecary', 2)
    assert.equal(engine.craftItem(run, 'p1', major.id).ok, true)
    assert.equal(potions(major.result.effect), major.result.quantity)
    setLevel('apothecary', 3)
    assert.equal(engine.campBatchOf(run, 'apothecary'), 2)
    assert.equal(engine.craftItem(run, 'p1', major.id).ok, true)
    assert.equal(potions(major.result.effect), major.result.quantity * 3)
    // atelier : une, deux, puis trois bombes pour le même prix
    const bombCost = data.RECIPES.find((recipe) => recipe.id === 'recipe_bomb').materials
    for (const [level, total] of [[1, 1], [2, 3], [3, 6]]) {
      setLevel('workshop', level)
      rich(me)
      const bombs = me.materials.bomb = total - level
      assert.equal(engine.craftItem(run, 'p1', 'recipe_bomb').ok, true)
      assert.equal(me.materials.bomb, bombs + level, `atelier niveau ${level}`)
      for (const [material, quantity] of Object.entries(bombCost)) assert.equal(me.materials[material], 99 - quantity, 'le prix ne change pas')
    }
    // la tente ne double rien
    assert.equal(engine.campBatchOf(run, 'tent'), 1)
    // forge : le rang d'outil qu'elle sait faire (le détail est dans tools.test.mjs)
    assert.deepEqual(data.FORGE_TOOL_TIERS, [0, 2, 3, 4])
    for (const [level, forge] of [[1, 2], [2, 0], [3, 0]]) {
      setLevel('forge', level)
      me.tools.pickaxe = 2
      assert.equal(engine.toolUpgradeOf(run, 'p1', 'pickaxe').forge, forge)
    }
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('la vieille malle : ce que contenait l’ancien coffre commun, à reprendre seulement', () => {
  const { engine } = game
  seeded(8, () => {
    const run = fresh(2)
    const [ana, ami] = [run.players.p1, run.players.p2]
    const ring = (id) => ({ id, kind: 'equipment', slot: 'trinket', name: `Anneau ${id}`, rarity: 'common' })
    const torches = (id, quantity) => ({ id, kind: 'consumable', name: 'Torche', effect: 'torch', quantity, rarity: 'common' })
    // une campagne neuve n'a pas de malle, et plus rien ne permet d'y ranger quoi que ce soit
    assert.deepEqual(engine.campStorageOf(run), { used: 0, items: [] })
    assert.equal(engine.storeItem, undefined, 'pas de stockage commun')
    // une ancienne campagne : son coffre de niveau 2, un chantier entamé, trois objets dedans
    ami.inventory = [torches('t2', 2)]
    Object.assign(ana.materials, { wood: 3, obsidian_fragment: 0 })
    Object.assign(ami.materials, { wood: 0, obsidian_fragment: 0 })
    const raw = saved(run)
    raw.world.camp.buildings.storage = { level: 2, paid: { wood: 20, obsidian_fragment: 5, or: 9, resin: -2 } }
    delete raw.world.camp.buildings.enchanting
    raw.world.camp.storage = [ring('a1'), torches('t1', 3), ring('a2')]
    const old = engine.hydrateRun(raw)
    const [ana2, ami2] = [old.players.p1, old.players.p2]
    // le coffre n'est plus un bâtiment ; la table d'enchantement attend son artisane
    assert.deepEqual(levels(old), { tent: 1, forge: 0, apothecary: 0, workshop: 0, enchanting: 0 })
    assert.equal(old.world.camp.buildings.storage, undefined)
    // ce qui était apporté au chantier revient au premier joueur, et à lui seul
    assert.deepEqual([ana2.materials.wood, ana2.materials.obsidian_fragment, ami2.materials.wood, ami2.materials.obsidian_fragment], [23, 5, 0, 0])
    // rien n'est perdu : les trois objets sont dans la malle
    assert.deepEqual(engine.campStorageOf(old).items.map((item) => item.id), ['a1', 't1', 'a2'])
    // une seconde lecture ne rembourse pas deux fois
    const again = engine.hydrateRun(saved(old))
    assert.deepEqual([again.players.p1.materials.wood, again.world.camp], [23, old.world.camp])
    // on ne reprend qu'au campement
    assert.deepEqual(engine.takeStoredItem(old, 'p1', 'a1'), { ok: false, reason: 'La malle est au campement.' })
    for (const pid of old.playerOrder) engine.enterHub(old, pid, null)
    assert.deepEqual(engine.takeStoredItem(old, 'p1', 'rien'), { ok: false, reason: 'Cet objet n’est plus dans la malle.' })
    // chacun y prend ce qu'il veut : les torches rejoignent celles qu'on a déjà
    assert.equal(engine.takeStoredItem(old, 'p2', 't1').ok, true)
    assert.deepEqual(ami2.inventory.map((item) => [item.id, item.quantity]), [['t2', 5]])
    assert.equal(engine.takeStoredItem(old, 'p1', 'a1').ok, true)
    assert.deepEqual(engine.takeStoredItem(old, 'p2', 'a1'), { ok: false, reason: 'Cet objet n’est plus dans la malle.' })
    assert.equal(engine.takeStoredItem(old, 'p2', 'a2').ok, true)
    // vidée : il n'y a plus de malle
    assert.deepEqual(engine.campStorageOf(old), { used: 0, items: [] })
    assert.deepEqual([ana2.inventory.some((item) => item.id === 'a1'), ami2.inventory.map((item) => item.id)], [true, ['t2', 'a2']])
    assert.deepEqual(campaignProblems(engine, old), [])
  })
})

test('un campement abîmé dans une sauvegarde est remis d’aplomb', () => {
  const { engine } = game
  seeded(2, () => {
    const run = fresh()
    const raw = saved(run)
    raw.world.camp = {
      buildings: {
        tent: { level: 0, paid: { wood: 5 } },
        forge: { level: 9 },
        apothecary: { level: 1, paid: { herb: 500, wood: -3, or: 4, resin: 'beaucoup' } },
        workshop: 'en ruine',
        moulin: { level: 2 },
      },
      storage: [{ id: 'ok', kind: 'equipment' }, null, 'épée', { kind: 'equipment' }, { id: 'ok', kind: 'equipment' }],
    }
    const loaded = engine.hydrateRun(raw)
    assert.deepEqual(loaded.world.camp, {
      buildings: {
        tent: { level: 1, paid: {} },
        forge: { level: 3, paid: {} },
        apothecary: { level: 1, paid: { herb: 12 } },
        workshop: { level: 0, paid: {} },
        enchanting: { level: 0, paid: {} },
      },
      storage: [{ id: 'ok', kind: 'equipment' }],
    })
    // (ce qui était dans le coffre reste dans la malle : on ne jette rien)
    assert.deepEqual(campaignProblems(engine, loaded), [])
    // la forge y est : le forgeron n'attend plus sur la première carte
    assert.deepEqual([floor(loaded, 0).event, artisansOn(floor(loaded, 0)), floor(loaded, 0).enemies.filter((enemy) => enemy.jailer)], [null, [], []])
    // sans tableau de coffre
    raw.world.camp = { buildings: {}, storage: 'vide' }
    assert.deepEqual(engine.hydrateRun(raw).world.camp.storage, [])
  })
})

test('une campagne d’avant les bâtiments reçoit ceux qu’elle a déjà mérités', () => {
  const { engine, data } = game
  // de vraies sauvegardes d'avant le coop : l'une a traversé le monde, les autres n'ont pas fini la première carte
  assert.deepEqual(levels(engine.hydrateRun(fixture('v1-camp-with-return'))), { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 1 })
  assert.deepEqual(levels(engine.hydrateRun(fixture('v1-loot-window'))), { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 1 })
  for (const name of ['v1-level-up-window', 'v1-combat-secret-zone']) {
    assert.deepEqual(levels(engine.hydrateRun(fixture(name))), { tent: 1, forge: 0, apothecary: 0, workshop: 0, enchanting: 0 }, name)
  }
  seeded(12, () => {
    /** Une campagne d'aujourd'hui, sans campement, arrêtée sur la carte d'indice `index` (boss vaincu ou non). */
    const old = (index, bossDefeated) => {
      const run = fresh()
      if (index > 0) travel(run, 1, index)
      const raw = saved(run)
      delete raw.world.camp
      for (const state of Object.values(raw.world.maps)) {
        state.event = null
        state.npcs = state.npcs.filter((npc) => !npc.artisan)
        state.bossDefeated = true
      }
      raw.world.maps[data.MAP_ORDER[index]].bossDefeated = bossDefeated
      return engine.hydrateRun(raw)
    }
    // première carte en cours : rien ; finie : la forge (le forgeron s'y trouvait)
    assert.deepEqual(levels(old(0, false)), { tent: 1, forge: 0, apothecary: 0, workshop: 0, enchanting: 0 })
    assert.deepEqual(levels(old(0, true)), { tent: 1, forge: 1, apothecary: 0, workshop: 0, enchanting: 0 })
    // deuxième carte en cours : toujours la forge seule ; finie : l'apothicaire et l'atelier
    assert.deepEqual(levels(old(1, false)), { tent: 1, forge: 1, apothecary: 0, workshop: 0, enchanting: 0 })
    assert.deepEqual(levels(old(1, true)), { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 0 })
    // troisième carte finie : l'enchanteresse s'y trouvait
    assert.deepEqual(levels(old(2, false)), { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 0 })
    assert.deepEqual(levels(old(2, true)), { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 1 })
    assert.deepEqual(levels(old(6, false)), { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 1 })
    // ce qui lui manque, elle le croise sur sa prochaine carte neuve
    const run = old(0, false)
    assert.deepEqual(campaignProblems(engine, run), [])
    travel(run, 1, 1)
    // (la cage du forgeron toujours ; l'artificier, s'il reste de la place : deux ou trois personnages par étage)
    assert.equal(floor(run, 1).event?.artisan, 'smith')
    assert.deepEqual(artisansOn(floor(run, 1)).map((npc) => npc.artisan).filter((id) => id !== 'artificer'), ['smith'])
    // une campagne qui a déjà son campement le garde tel quel, quoi qu'elle ait parcouru
    const kept = fresh()
    travel(kept, 1, 5)
    for (const state of Object.values(kept.world.maps)) state.bossDefeated = true
    assert.deepEqual(levels(engine.hydrateRun(saved(kept))), { tent: 1, forge: 0, apothecary: 0, workshop: 0, enchanting: 0 })
  })
})

test('une campagne qui a déjà tracé toutes ses cartes : l’enchanteresse, qu’elle ne croiserait plus, rejoint le campement d’elle-même', () => {
  const { engine, data } = game
  seeded(27, () => {
    /** Une campagne d'avant la table d'enchantement : trois artisans installés, un coffre commun, `last` cartes tracées. */
    const before = (last) => {
      const run = fresh()
      for (const id of ['forge', 'apothecary', 'workshop']) engine.unlockBuilding(run, id)
      travel(run, 1, last)
      const raw = saved(run)
      delete raw.world.camp.buildings.enchanting
      raw.world.camp.buildings.storage = { level: 1, paid: {} }
      for (const state of Object.values(raw.world.maps)) state.npcs = state.npcs.filter((npc) => npc.artisan !== 'enchanter')
      return raw
    }
    const last = data.MAP_ORDER.length - 1
    // tout est tracé : elle n'attend nulle part, plus aucune carte neuve — elle s'installe, et le dit
    const done = engine.hydrateRun(before(last))
    assert.deepEqual(levels(done), { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 1 })
    assert.ok(told(done.players.p1, data.ARTISANS.enchanter.freed))
    assert.deepEqual(campaignProblems(engine, done), [])
    // (une fois suffit : recharger ne redit rien)
    const again = engine.hydrateRun(saved(done))
    assert.equal(again.players.p1.eventLog.filter((line) => String(line.text ?? line).includes(data.ARTISANS.enchanter.freed)).length, done.players.p1.eventLog.filter((line) => String(line.text ?? line).includes(data.ARTISANS.enchanter.freed)).length)
    // il reste une carte neuve : c'est là qu'elle attendra, rien n'est donné
    const late = engine.hydrateRun(before(last - 1))
    assert.deepEqual(levels(late), { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 0 })
    travel(late, last, last)
    assert.equal(floor(late, last).npcs.some((npc) => npc.artisan === 'enchanter'), true, 'elle attend sur la dernière carte')
    // elle attend déjà sur une carte tracée : on ne la déplace pas
    const waiting = fresh()
    for (const id of ['forge', 'apothecary', 'workshop']) engine.unlockBuilding(waiting, id)
    travel(waiting, 1, last)
    assert.ok(Object.values(waiting.world.maps).some((state) => state.npcs.some((npc) => npc.artisan === 'enchanter')), 'croisée en chemin')
    assert.equal(engine.buildingLevelOf(engine.hydrateRun(saved(waiting)), 'enchanting'), 0)
  })
})

test('à plusieurs : cage et artisan restent uniques et accessibles sur une carte agrandie, et tout le groupe en profite', () => {
  const { engine, data } = game
  for (let seed = 1; seed <= 12; seed += 1) {
    seeded(seed * 7, () => {
      const run = fresh(3)
      const mapId = travel(run, 1, 1)
      const state = floor(run, 1)
      const reach = walkSteps(game, run, mapId, state.start)
      // la cage du forgeron toujours ; l'artificier quand il reste de la place (deux ou trois personnages par étage)
      const ids = artisansOn(state).map((npc) => npc.artisan)
      assert.deepEqual(ids.filter((id) => id !== 'artificer'), ['smith'], `graine ${seed}`)
      assert.ok(ids.filter((id) => id === 'artificer').length <= 1, `graine ${seed} : un seul artificier`)
      for (const npc of artisansOn(state)) {
        assert.ok(AROUND.some(([dx, dy]) => reach.has(`${npc.x + dx},${npc.y + dy}`)), `${npc.name} accessible (graine ${seed})`)
      }
      assert.equal(state.npcs.find((npc) => npc.id === state.event.npcId)?.artisan, 'smith')
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  seeded(21, () => {
    const run = fresh(3)
    travel(run, 1, 1)
    // c'est un invité qui ouvre la cage : la forge est celle de toute la campagne
    assert.equal(rescue(run, 'p2').ok, true)
    for (const pid of run.playerOrder) assert.ok(told(run.players[pid], data.ARTISANS.smith.freed), `${pid} l’apprend`)
    // et chacun peut apporter au chantier
    for (const pid of run.playerOrder) engine.enterHub(run, pid, null)
    const cost = data.BUILDINGS.forge.levels[2].cost
    const [first, ...rest] = Object.keys(cost)
    for (const pid of run.playerOrder) for (const material of Object.keys(cost)) run.players[pid].materials[material] = 0
    run.players.p2.materials[first] = cost[first]
    for (const material of rest) run.players.p3.materials[material] = cost[material]
    assert.deepEqual(engine.contributeToBuilding(run, 'p2', 'forge').built, false)
    assert.deepEqual(engine.contributeToBuilding(run, 'p3', 'forge').built, true)
    assert.equal(engine.buildingLevelOf(run, 'forge'), 2)
    // la forge de niveau 2 sert à tous, y compris à celui qui n'a rien apporté
    const ana = run.players.p1
    Object.assign(ana.materials, data.TOOL_UPGRADE_COSTS[2])
    assert.equal(engine.upgradeTool(run, 'p1', 'pickaxe').tier, 2)
    Object.assign(ana.materials, data.TOOL_UPGRADE_COSTS[3])
    assert.equal(engine.upgradeTool(run, 'p1', 'pickaxe').tier, 3)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('ni cage d’artisan ni artisan au tutoriel et dans les zones secrètes', () => {
  const { engine, data } = game
  for (let seed = 1; seed <= 8; seed += 1) {
    seeded(seed * 13, () => {
      const run = fresh()
      const secret = engine.generateProceduralSecretRoom(run, 'p1')
      const ids = [data.TUTORIAL_MAP_ID, ...Object.keys(data.MAPS).filter((id) => data.MAPS[id].isSecret || data.MAPS[id].isSecretRoom), secret?.id ?? secret].filter((id) => typeof id === 'string')
      assert.ok(ids.length >= 3)
      for (const mapId of ids) {
        engine.navigateToMap(run, 'p1', mapId)
        const state = run.world.maps[mapId]
        assert.deepEqual([artisansOn(state), state.event?.artisan], [[], undefined], mapId)
      }
    })
  }
})

for (const players of [1, 3]) {
  test(`des joueurs automatiques mènent une campagne au campement nu sans incident (${players} joueur${players > 1 ? 's' : ''})`, () => {
    const { engine } = game
    // (des joueurs qui agissent au hasard : selon le tirage, ils mettent plus ou moins longtemps à ouvrir une
    // cage — mesuré sur dix tirages, un joueur seul y arrive six fois sur dix en 900 pas ; on s'arrête au
    // premier tirage où le campement grandit)
    const seen = new Set()
    let best = 0
    for (const seed of [300, 400, 500, 600, 700, 800, 900]) seeded(seed + players, () => {
      if (best > 1) return
      const holder = { run: fresh(players) }
      let bots = botsFor(game, holder, 17)
      for (let step = 0; step < 900; step += 1) {
        if (holder.run.gameOver) {
          holder.run = fresh(players)
          bots = botsFor(game, holder, 17 + step)
        }
        const { bot } = bots[step % bots.length]
        const { action, result } = bot.step()
        seen.add(action.split(':')[0])
        assert.ok(!(typeof result === 'string' && result.startsWith('!')), `pas ${step}, ${action} : ${result}`)
        assert.deepEqual(campaignProblems(engine, holder.run), [], `après le pas ${step} (${action})`)
        assert.equal(engine.campStorageOf(holder.run).used, 0, `une campagne neuve n’a pas de malle (pas ${step})`)
        best = Math.max(best, Object.values(levels(holder.run)).reduce((sum, level) => sum + level, 0))
      }
    })
    assert.ok(best > 1, `le campement a grandi en chemin (actions : ${[...seen].join(', ')})`)
  })
}
