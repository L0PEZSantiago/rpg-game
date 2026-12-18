/**
 * La fabrication étagée par région. Chaque palier d'équipement demande un matériau qu'on ne trouve
 * que plus loin sur le parcours, et un niveau de la forge du campement :
 *   peu commun — première carte, forge niveau 1 ;
 *   rare       — obsidienne et éther de la carte 3, forge niveau 2 ;
 *   épique     — cristal de brume de la carte 6, forge niveau 3 ;
 *   légendaire — soie royale de la carte 14, forge niveau 3.
 * Rien de ce qui se ramasse (récolte, monstres, coffres, énigmes, recyclage) ne donne un matériau
 * avant sa région ; les nouvelles ressources (champignons, gemmes, cristal de brume, ossements,
 * cocons) poussent par région et demandent parfois un meilleur outil ; les gemmes se vendent.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { campaignProblems, npcOn, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'
import { PROFILES, playCampaign } from './sim/balance-lib.mjs'

const game = useGame()

/** Ne laisse sur l'étage que ces ressources-là — et ses obstacles, qui tiennent leurs cases (voir obstacles.test.mjs). */
const only = (state, ...nodes) => { state.resources = [...state.resources.filter((entry) => game.data.OBSTACLE_WORKS[entry.type]), ...nodes] }
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const TIERS = ['uncommon', 'rare', 'epic', 'legendary']

function fresh(classId = 'warrior') {
  return game.engine.createRun({ name: 'Ana', classId, difficulty: 'normal' })
}

/** De tout, en quantité : pour ne mesurer que la règle. */
function rich(me, quantity = 99) {
  for (const material of Object.keys(game.data.MATERIAL_LABELS)) me.materials[material] = quantity
}

/** Plus rien : pour voir ce qu'on ramasse. */
function broke(me) {
  for (const material of Object.keys(game.data.MATERIAL_LABELS)) me.materials[material] = 0
}

/** Le héros passe, dans l'ordre, sur les cartes jusqu'à celle de rang `index`. */
function travelTo(run, index) {
  const { engine, data } = game
  for (const mapId of data.MAP_ORDER.slice(1, index + 1)) engine.navigateToMap(run, 'p1', mapId)
  return run.world.maps[data.MAP_ORDER[index]]
}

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

/** `pid` tue `enemy` (points de vie ramenés à 1 avant chaque coup) ; rend ce que le combat lui a laissé en matériaux. */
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

/** Ce que demande une recette, en rang de carte : le matériau le plus lointain de sa liste. */
const farthest = (materials) => Math.max(...Object.keys(materials).map((material) => game.data.materialFromMap(material)))

test('paliers : chaque équipement demande un matériau de sa région et la forge au niveau qu’il faut', () => {
  const { engine, data } = game
  assert.deepEqual(data.CRAFT_TIERS, {
    uncommon: { fromMap: 0, forge: 1 },
    rare: { fromMap: 2, forge: 2 },
    epic: { fromMap: 5, forge: 3 },
    legendary: { fromMap: 13, forge: 3 },
  })
  assert.deepEqual(data.REGIONS.map((region) => region.fromMap), [0, 2, 5, 9, 13])
  assert.deepEqual(
    Object.fromEntries(Object.entries(data.MATERIAL_ORIGINS).map(([material, origin]) => [material, [origin.fromMap, origin.instead]])),
    {
      gem: [1, 'ore'],
      obsidian_fragment: [2, 'ore'],
      ether_drop: [2, 'herb'],
      mist_crystal: [5, 'obsidian_fragment'],
      ancient_bone: [9, 'bone_dust'],
      queen_silk: [13, 'mist_crystal'],
    },
  )
  // ce qui remplace un matériau vient toujours de plus tôt : la chaîne finit par un matériau de la première carte
  for (const [material, origin] of Object.entries(data.MATERIAL_ORIGINS)) {
    assert.ok(Object.hasOwn(data.MATERIAL_LABELS, material) && Object.hasOwn(data.MATERIAL_LABELS, origin.instead), material)
    assert.ok(data.materialFromMap(origin.instead) < origin.fromMap, `${material} : remplacé par plus proche`)
    assert.equal(data.materialFromMap(data.materialFoundAt(material, 0)), 0, `${material} : sur la première carte, un matériau de la première carte`)
  }
  const equipment = data.RECIPES.filter((recipe) => recipe.result.kind === 'equipment')
  // trois pièces par palier : une arme (de la classe de celui qui forge), une armure, un bijou
  for (const tier of TIERS) {
    assert.deepEqual(equipment.filter((recipe) => recipe.rarity === tier).map((recipe) => recipe.result.slot).sort(), ['armor', 'trinket', 'weapon'], tier)
  }
  assert.equal(equipment.length, 12)
  for (const recipe of equipment) {
    const tier = data.CRAFT_TIERS[recipe.rarity]
    assert.equal(recipe.result.rarity, recipe.rarity, recipe.id)
    assert.deepEqual(recipe.camp, { building: 'forge', level: tier.forge }, `${recipe.id} : la forge au niveau ${tier.forge}`)
    assert.equal(farthest(recipe.materials), tier.fromMap, `${recipe.id} : son matériau le plus lointain est celui de son palier`)
  }
  // le légendaire se prépare sur trois régions : cristal ou obsidienne, os anciens, soie royale
  for (const recipe of equipment.filter((entry) => entry.rarity === 'legendary')) {
    assert.ok(recipe.materials.ancient_bone >= 3 && recipe.materials.queen_silk >= 3 && recipe.materials.boss_shard >= 2, recipe.id)
  }
  // la première carte ne permet que du peu commun : tout le reste demande un matériau qu'elle n'a pas
  for (const recipe of equipment) assert.equal(farthest(recipe.materials) > 0, recipe.rarity !== 'uncommon', recipe.id)
  // les coûts sont ceux de la fiche : rien n'est multiplié après coup
  for (const recipe of data.RECIPES) {
    const id = recipe.result.weaponType === 'class' ? `${recipe.id}:sword` : recipe.id
    assert.deepEqual(engine.recipeMaterialRequirements(id), recipe.materials, recipe.id)
    for (const [material, quantity] of Object.entries(recipe.materials)) {
      assert.ok(Object.hasOwn(data.MATERIAL_LABELS, material) && Number.isInteger(quantity) && quantity > 0, `${recipe.id} : ${material}`)
    }
  }
  // la forge suit les mêmes régions : niveau 2 avec l'obsidienne de la carte 3, niveau 3 avec le cristal de la carte 6
  assert.equal(farthest(data.BUILDINGS.forge.levels[2].cost), data.CRAFT_TIERS.rare.fromMap)
  assert.equal(farthest(data.BUILDINGS.forge.levels[3].cost), data.CRAFT_TIERS.epic.fromMap)
  // aucun bâtiment ne demande la soie du bout du jeu, et les potions de base se font avec la première carte
  for (const building of Object.values(data.BUILDINGS)) {
    for (const [level, { cost }] of Object.entries(building.levels)) {
      // (le dernier niveau de la table d'enchantement, lui, est un chantier de fin de parcours : l'os ancien de la carte 10)
      const late = building.id === 'enchanting' && Number(level) === 3
      assert.ok(farthest({ wood: 1, ...cost }) <= (late ? data.materialFromMap('ancient_bone') : data.CRAFT_TIERS.epic.fromMap), `${building.id} niveau ${level}`)
    }
  }
  assert.equal(farthest(data.BUILDINGS.enchanting.levels[3].cost), data.materialFromMap('ancient_bone'))
  assert.ok(data.materialFromMap('ancient_bone') < data.materialFromMap('queen_silk'))
  for (const id of ['recipe_health_potion', 'recipe_mana_elixir', 'recipe_major_potion', 'recipe_torch', 'recipe_campfire', 'recipe_bomb']) {
    assert.equal(farthest(data.RECIPES.find((recipe) => recipe.id === id).materials), 0, id)
  }
})

test('régions : ce qui tombe trop tôt est remplacé par un matériau des premières cartes', () => {
  const { data } = game
  const found = (material) => [0, 1, 2, 4, 5, 8, 9, 12, 13, 17].map((index) => data.materialFoundAt(material, index))
  assert.deepEqual(found('ore'), Array(10).fill('ore'))
  assert.deepEqual(found('gem'), ['ore', ...Array(9).fill('gem')])
  assert.deepEqual(found('obsidian_fragment'), ['ore', 'ore', ...Array(8).fill('obsidian_fragment')])
  assert.deepEqual(found('ether_drop'), ['herb', 'herb', ...Array(8).fill('ether_drop')])
  assert.deepEqual(found('mist_crystal'), ['ore', 'ore', 'obsidian_fragment', 'obsidian_fragment', ...Array(6).fill('mist_crystal')])
  assert.deepEqual(found('ancient_bone'), [...Array(6).fill('bone_dust'), ...Array(4).fill('ancient_bone')])
  assert.deepEqual(found('queen_silk'), ['ore', 'ore', 'obsidian_fragment', 'obsidian_fragment', ...Array(4).fill('mist_crystal'), 'queen_silk', 'queen_silk'])
  // les énigmes et les quêtes n'annoncent jamais un matériau que leur carte n'a pas
  data.MAP_ORDER.forEach((mapId, index) => {
    const promised = []
    for (const npc of data.MAPS[mapId].npcs ?? []) {
      for (const riddle of npc.riddlePool ?? (npc.riddle ? [npc.riddle] : [])) promised.push(...Object.keys(riddle.reward?.materials ?? {}))
    }
    for (const quest of data.QUESTS.filter((entry) => entry.mapId === mapId)) promised.push(...Object.keys(quest.rewards?.materials ?? {}))
    for (const material of promised) assert.ok(data.materialFromMap(material) <= index, `${mapId} promet ${material}`)
  })
})

/** Les matériaux du héros à la fin de chaque carte jusqu'à celle de rang `lastIndex`, pour un joueur appliqué. */
function harvestOf(classId, seed, lastIndex) {
  const { data } = game
  const STOP = new Error('assez')
  const ends = []
  const engine = {
    ...game.engine,
    navigateToMap: (run, pid, target) => {
      const me = run.players[pid]
      const from = data.MAP_ORDER.indexOf(me.mapId)
      if (from >= 0 && data.MAP_ORDER.indexOf(target) === from + 1) {
        ends[from] = { ...me.materials }
        if (from >= lastIndex) throw STOP
      }
      return game.engine.navigateToMap(run, pid, target)
    },
  }
  try {
    playCampaign({ engine, data, classId, seed, profile: PROFILES.optimise, options: { immortel: true } })
  } catch (error) {
    if (error !== STOP) throw error
  }
  return ends
}

test('un joueur appliqué qui vide les trois premières cartes ne trouve ni obsidienne ni éther avant la troisième', () => {
  const totals = { ore: 0, herb: 0, obsidian_fragment: 0, ether_drop: 0 }
  for (const classId of ['warrior', 'mage', 'druid']) {
    for (let seed = 1; seed <= 6; seed += 1) {
      const ends = harvestOf(classId, seed * 101, 2)
      assert.equal(ends.length, 3, `${classId}, graine ${seed} : trois cartes jouées`)
      // (coffres rouverts, donjon secret, monstres, récoltes : rien n'y donne un matériau de la région suivante)
      for (const index of [0, 1]) {
        for (const material of ['obsidian_fragment', 'ether_drop', 'mist_crystal', 'ancient_bone', 'queen_silk']) {
          assert.equal(ends[index][material] ?? 0, 0, `${classId}, graine ${seed}, carte ${index + 1} : ${material}`)
        }
      }
      assert.equal(ends[0].gem ?? 0, 0, 'pas de gemme sur la première carte')
      for (const material of Object.keys(totals)) totals[material] += ends[2][material] ?? 0
    }
  }
  // … et dès la troisième, ils tombent
  assert.ok(totals.obsidian_fragment > 18 && totals.ether_drop > 9, `à la fin de la carte 3 : ${JSON.stringify(totals)}`)
})

test('récolte, monstres et recyclage suivent la région : la même veine donne du minerai ici, de l’obsidienne plus loin', () => {
  const { engine, data } = game
  const gains = (index) => seeded(40 + index, () => {
    const run = fresh()
    const state = travelTo(run, index)
    const me = run.players.p1
    me.tools = { pickaxe: 4, axe: 4, sickle: 4 }
    for (const enemy of state.enemies) if (!enemy.isBoss) Object.assign(enemy, { x: -40, y: -40 })
    broke(me)
    // une veine et des herbes généreuses, sous ses pieds
    for (const type of ['ore', 'herb']) {
      const node = { id: `essai_${type}`, type, x: me.position.x, y: me.position.y, charges: 60 }
      only(state, node)
      assert.equal(engine.harvestNearbyAllCharges(run, 'p1', node).ok, true)
    }
    const harvested = { ...me.materials }
    // un faucheur d'obsidienne et un mage de crypte : ce qu'ils laissent d'ordinaire, c'est de l'obsidienne et de l'éther
    broke(me)
    const foes = state.enemies.filter((enemy) => !enemy.isBoss && enemy.alive).slice(0, 2)
    assert.equal(foes.length, 2)
    for (let round = 0; round < 12; round += 1) {
      for (const [foe, templateId] of [[foes[0], 'obsidian_reaper'], [foes[1], 'crypt_mage']]) {
        Object.assign(foe, { templateId, alive: true, currentHp: undefined, x: state.start.x, y: state.start.y })
        me.position = { ...state.start }
        kill(run, foe)
      }
    }
    const dropped = { ...me.materials }
    // un bijou rare recyclé : éther et obsidienne, si la campagne connaît déjà leur région
    broke(me)
    for (let n = 0; n < 12; n += 1) {
      me.inventory.push({ id: `bijou_${n}`, kind: 'equipment', slot: 'trinket', name: 'Bijou', rarity: 'rare', quality: 'good', attack: 8, defense: 8, value: 100, sockets: [] })
      assert.equal(engine.recycleItem(run, 'p1', `bijou_${n}`).ok, true)
    }
    const recycled = { ...me.materials }
    assert.deepEqual(campaignProblems(engine, run), [])
    return { harvested, dropped, recycled }
  })
  for (const index of [0, 1]) {
    const { harvested, dropped, recycled } = gains(index)
    for (const [where, bag] of Object.entries({ harvested, dropped, recycled })) {
      assert.deepEqual([bag.obsidian_fragment, bag.ether_drop], [0, 0], `carte ${index + 1}, ${where}`)
    }
    assert.ok(harvested.ore > 150 && harvested.herb > 130, `carte ${index + 1} : ${harvested.ore} minerai, ${harvested.herb} herbes`)
    assert.ok(dropped.ore > 5 && dropped.herb > 3, `carte ${index + 1} : les monstres laissent du minerai et des herbes à la place`)
    assert.ok(recycled.herb >= 36, `carte ${index + 1} : le bijou rend des herbes (${recycled.herb})`)
  }
  for (const index of [2, 6]) {
    const { harvested, dropped, recycled } = gains(index)
    assert.ok(harvested.obsidian_fragment > 15 && harvested.ether_drop > 10, `carte ${index + 1} : ${harvested.obsidian_fragment} obsidienne, ${harvested.ether_drop} éther`)
    assert.ok(dropped.obsidian_fragment > 5 && dropped.ether_drop > 3, `carte ${index + 1} : les monstres laissent obsidienne et éther`)
    assert.ok(recycled.ether_drop >= 36 && (recycled.herb ?? 0) === 0, `carte ${index + 1} : le bijou rend de l’éther`)
  }
  // un coup heureux ne donne pas non plus ce que la région n'a pas : un cristal de brume posé sur la
  // première carte (cela n'arrive pas en jeu) ne rend que du minerai, éclats compris
  seeded(77, () => {
    const run = fresh()
    const me = run.players.p1
    const state = run.world.maps[me.mapId]
    for (const enemy of state.enemies) Object.assign(enemy, { x: -40, y: -40 })
    me.tools = { pickaxe: 4, axe: 4, sickle: 4 }
    broke(me)
    // (cent cristaux d'une charge, récoltés l'un après l'autre : quelques coups d'outil sont heureux)
    let lucky = 0
    for (let n = 0; n < 100; n += 1) {
      const spire = { id: `essai_cristal_${n}`, type: 'mist_crystal', x: me.position.x, y: me.position.y, charges: 1 }
      only(state, spire)
      const done = engine.harvestNearbyAllCharges(run, 'p1', spire)
      assert.equal(done.ok, true, done.reason)
      // le cristal comme l'éclat d'un coup heureux suivent la région : du minerai, rien d'autre
      assert.deepEqual(done.gained.map((entry) => entry.material), ['ore'])
      lucky += done.gained[0].quantity - 1
    }
    assert.ok(lucky >= 10, `${lucky} éclats de coups heureux`)
    assert.deepEqual([me.materials.mist_crystal, me.materials.obsidian_fragment, me.materials.ore], [0, 0, 100 + lucky])
  })
  // … et c'est la carte où l'on se tient qui compte, pas la plus lointaine qu'on ait vue : revenu sur la
  // première après avoir atteint la troisième, on y trouve toujours du minerai
  seeded(78, () => {
    const run = fresh()
    const me = run.players.p1
    travelTo(run, 2)
    engine.navigateToMap(run, 'p1', data.MAP_ORDER[0])
    assert.equal(me.mapId, data.MAP_ORDER[0])
    const state = run.world.maps[me.mapId]
    for (const enemy of state.enemies) Object.assign(enemy, { x: -40, y: -40 })
    me.tools = { pickaxe: 4, axe: 4, sickle: 4 }
    broke(me)
    const vein = { id: 'essai_veine', type: 'ore', x: me.position.x, y: me.position.y, charges: 60 }
    only(state, vein)
    assert.equal(engine.harvestNearbyAllCharges(run, 'p1', vein).ok, true)
    assert.deepEqual([me.materials.obsidian_fragment, me.materials.ether_drop], [0, 0], 'rien de la troisième carte sur la première')
    assert.ok(me.materials.ore > 150)
    // (le recyclage, lui, rend ce que la campagne connaît déjà : on ne récolte pas, on défait un objet)
    me.inventory.push({ id: 'bijou_retour', kind: 'equipment', slot: 'trinket', name: 'Bijou', rarity: 'rare', quality: 'good', attack: 8, defense: 8, value: 100, sockets: [] })
    assert.equal(engine.recycleItem(run, 'p1', 'bijou_retour').ok, true)
    assert.ok(me.materials.ether_drop >= 3, `éther rendu : ${me.materials.ether_drop}`)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('ressources de région : champignons et gemmes au hasard, cristal, ossements et cocons dès leur carte — deux fois moins qu’avant (2026-12-10), un étage sur deux environ', () => {
  const { engine, data } = game
  const SURE = { mist_crystal: 5, bone_pile: 9, silk_cocoon: 13 }
  const regional = new Set(data.REGIONAL_NODES.map((rule) => rule.type))
  assert.deepEqual(data.REGIONAL_NODES.map((rule) => [rule.type, rule.fromMap, rule.chance, rule.charges]), [
    ['mushroom', 0, 0.75, 2],
    ['gem_vein', 1, 0.45, 2],
    ['mist_crystal', 5, 1, 2],
    ['bone_pile', 9, 1, 2],
    ['silk_cocoon', 13, 1, 2],
  ])
  const seen = Object.fromEntries([...regional].map((type) => [type, 0]))
  // pour cristal, ossements et cocons : les étages de leur région, et combien en portaient
  const sure = Object.fromEntries(Object.keys(SURE).map((type) => [type, { floors: 0, nodes: 0 }]))
  const SEEDS = 14
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    seeded(seed * 7, () => {
      const run = fresh()
      data.MAP_ORDER.forEach((mapId, index) => {
        if (index > 0) engine.navigateToMap(run, 'p1', mapId)
        const state = run.world.maps[mapId]
        const map = engine.mapOf(run, mapId)
        const reach = walkSteps(game, run, mapId, state.start)
        // (les filons que cachent les zones à obstacles et les recoins scellés viennent en plus : voir obstacles.test.mjs)
        const nodes = state.resources.filter((resource) => regional.has(resource.type) && !resource.zone)
        const fog = state.modifiers.includes('thick_mist')
        const rich = state.modifiers.includes('rich_vein') ? 2 : 1
        for (const node of nodes) {
          const rule = data.REGIONAL_NODES.find((entry) => entry.type === node.type)
          assert.ok(index >= rule.fromMap, `${mapId} : ${node.type} avant sa région`)
          assert.equal(node.charges, rule.charges * rich, `${mapId} : ${node.type}`)
          assert.ok(data.mapIsWalkable(map, node.x, node.y, state.tiles) && reach.has(`${node.x},${node.y}`), `${mapId} : ${node.type} sur du sol qu’on rejoint`)
          const others = [state.exit, state.secretPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.enemies, ...state.resources.filter((other) => other !== node)].filter(Boolean)
          assert.ok(!others.some((other) => other.x === node.x && other.y === node.y), `${mapId} : ${node.type} seul sur sa case`)
          seen[node.type] += 1
        }
        for (const [type, fromMap] of Object.entries(SURE)) {
          const count = nodes.filter((node) => node.type === type).length
          if (index < fromMap) assert.equal(count, 0, `${mapId} : pas de ${type}`)
          else {
            assert.ok(count <= 3, `${mapId} (graine ${seed}) : ${count} ${type}${fog ? ', étage de brume' : ''}`)
            sure[type].floors += 1
            sure[type].nodes += count
          }
        }
        assert.ok(nodes.filter((node) => node.type === 'gem_vein').length <= 1 && nodes.filter((node) => node.type === 'mushroom').length <= 2, mapId)
      })
      // rien de tout cela dans le tutoriel ni dans une zone secrète
      const secret = engine.generateProceduralSecretDungeon(run, 'p1')
      for (const mapId of [data.TUTORIAL_MAP_ID, secret]) {
        engine.navigateToMap(run, 'p1', mapId)
        assert.deepEqual(run.world.maps[mapId].resources.filter((resource) => regional.has(resource.type)), [], mapId)
      }
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  const maps = SEEDS * data.MAP_ORDER.length
  // deux fois moins qu'avant (la moitié de ce que tirent les règles) : des champignons sur un peu plus de la moitié des
  // cartes (1,1 tiré en moyenne), une veine de gemmes sur une carte sur cinq environ à partir de la deuxième (0,45 tiré)
  assert.ok(seen.mushroom > maps * 0.42 && seen.mushroom < maps * 0.7, `${seen.mushroom} champignons sur ${maps} cartes`)
  assert.ok(seen.gem_vein > (maps - SEEDS) * 0.12 && seen.gem_vein < (maps - SEEDS) * 0.34, `${seen.gem_vein} veines de gemmes`)
  // cristal, ossements, cocons : un tiré à coup sûr (et parfois un deuxième), la moitié gardée
  for (const [type, { floors, nodes }] of Object.entries(sure)) {
    assert.ok(nodes / floors > 0.4 && nodes / floors < 0.95, `${type} : ${nodes} sur ${floors} étages de sa région`)
  }
  // chaque ressource a son image sur la carte, chaque matériau son icône
  for (const type of regional) {
    assert.ok(existsSync(`./assets/sprites/explore/${type}.svg`), `l’image de ${type}`)
    assert.ok(existsSync(`.${data.RESOURCE_TABLE[type].icon}`), `l’icône de ${type}`)
  }
})

test('outils : gemmes, cristal, ossements et cocons demandent un meilleur outil ; les champignons se cueillent à la main', () => {
  const { engine, data } = game
  seeded(8, () => {
    const run = fresh()
    const me = run.players.p1
    const state = run.world.maps[me.mapId]
    for (const enemy of state.enemies) Object.assign(enemy, { x: -40, y: -40 })
    const NEEDS = [
      ['gem_vein', 'pickaxe', 2, 'Il te faut une pioche en fer.', 'gem'],
      ['mist_crystal', 'pickaxe', 3, 'Il te faut une pioche en obsidienne.', 'mist_crystal'],
      ['bone_pile', 'pickaxe', 3, 'Il te faut une pioche en obsidienne.', 'ancient_bone'],
      ['silk_cocoon', 'sickle', 4, 'Il te faut une faucille runique.', 'queen_silk'],
    ]
    // (on est sur la première carte : pour voir le vrai butin, on fait comme si le héros était au bout du parcours)
    const far = data.MAP_ORDER[17]
    engine.navigateToMap(run, 'p1', far)
    const there = run.world.maps[far]
    for (const enemy of there.enemies) Object.assign(enemy, { x: -40, y: -40 })
    for (const [type, tool, tier, reason, material] of NEEDS) {
      assert.equal(data.RESOURCE_TABLE[type].minTier, tier, type)
      const node = { id: `essai_${type}`, type, x: me.position.x, y: me.position.y, charges: 2 }
      only(there, node)
      broke(me)
      me.tools = { pickaxe: 1, axe: 1, sickle: 1, [tool]: tier - 1 }
      assert.equal(engine.harvestPlan(run, 'p1', node).reason, reason)
      assert.deepEqual(engine.startHarvest(run, 'p1', node), { ok: false, reason, needsTool: tool })
      assert.deepEqual([node.charges, node.hits ?? 0, node.workers, me.materials[material]], [2, 0, undefined, 0], `${type} : intact`)
      me.tools[tool] = tier
      const plan = engine.harvestPlan(run, 'p1', node)
      // avec l'outil qu'elle demande, une ressource rare prend de cinq à six secondes
      assert.deepEqual([plan.reason, plan.seconds], [null, { gem_vein: 6, mist_crystal: 5.5, bone_pile: 5, silk_cocoon: 4.8 }[type]], type)
      assert.equal(plan.seconds, engine.harvestSecondsAt(type, tier), type)
      const done = engine.harvestNearbyAllCharges(run, 'p1', node)
      assert.equal(done.ok, true, done.reason)
      // (une pièce par charge — deux pour une gemme chanceuse —, plus un éclat par coup d'outil heureux : un en
      // s'y mettant, puis un par seconde ; ces matériaux sont comptés)
      const top = (type === 'gem_vein' ? 4 : 2) + 1 + Math.ceil(plan.seconds)
      assert.ok(me.materials[material] >= 2 && me.materials[material] <= top, `${type} : ${me.materials[material]} ${material}`)
      assert.equal(node.charges, 0)
    }
    // les champignons : à la faucille, ou à mains nues, plus lentement
    const patch = { id: 'essai_champignons', type: 'mushroom', x: me.position.x, y: me.position.y, charges: 2 }
    only(there, patch)
    broke(me)
    me.tools = { pickaxe: 1, axe: 1, sickle: 0 }
    assert.deepEqual([engine.harvestPlan(run, 'p1', patch).bare, engine.harvestPlan(run, 'p1', patch).seconds, engine.harvestPlan(run, 'p1', patch).reason], [true, 8, null])
    assert.equal(engine.harvestSecondsAt('mushroom', 1), 6)
    assert.equal(engine.harvestNearbyAllCharges(run, 'p1', patch).ok, true)
    // (deux charges d'un ou deux champignons, plus les éclats des coups heureux : neuf coups en huit secondes)
    assert.ok(me.materials.mushroom >= 2 && me.materials.mushroom <= 4 + 9 * 2, `${me.materials.mushroom} champignons`)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('forge : peu commun au niveau 1, rare au niveau 2, épique et légendaire au niveau 3 — au prix de la fiche', () => {
  const { engine, data } = game
  const CLASSES = Object.keys(data.CLASS_WEAPON_TYPES)
  for (const classId of CLASSES) {
    seeded(3, () => {
      const run = fresh(classId)
      const me = run.players.p1
      engine.enterHub(run, 'p1', null)
      const forge = run.world.camp.buildings.forge
      const recipes = engine.recipesFor(classId).filter((recipe) => recipe.result.kind === 'equipment')
      // les mêmes paliers pour chaque classe : une armure, un bijou, et une arme par type qu'elle manie
      const types = data.CLASS_WEAPON_TYPES[classId].length
      for (const tier of TIERS) assert.equal(recipes.filter((recipe) => recipe.rarity === tier).length, 2 + types, `${classId}, ${tier}`)
      for (const level of [1, 2, 3]) {
        forge.level = level
        for (const recipe of recipes) {
          const need = data.CRAFT_TIERS[recipe.rarity].forge
          rich(me)
          const before = { ...me.materials }
          const lock = engine.recipeLockOf(run, 'p1', recipe.id)
          const made = engine.craftItem(run, 'p1', recipe.id, { quality: 'good' })
          if (need > level) {
            const reason = `Forge : niveau ${need} requis.`
            assert.deepEqual(lock, { building: 'forge', level: need, reason }, `${classId}, forge ${level} : ${recipe.id}`)
            assert.deepEqual(made, { ok: false, reason })
            assert.deepEqual(me.materials, before, 'un refus ne coûte rien')
            continue
          }
          assert.equal(lock, null, recipe.id)
          assert.equal(made.ok, true, `${classId}, forge ${level} : ${recipe.id} (${made.reason})`)
          assert.deepEqual([made.item.rarity, made.item.slot, made.item.quality, made.item.name], [recipe.rarity, recipe.result.slot, 'good', recipe.name])
          // la pièce vaut au moins ce que sa fiche annonce
          assert.ok(made.item.attack >= recipe.result.attack && made.item.defense >= recipe.result.defense, `${recipe.id} : ${made.item.attack}/${made.item.defense} pour ${recipe.result.attack}/${recipe.result.defense} annoncés`)
          for (const material of Object.keys(before)) assert.equal(me.materials[material], before[material] - (recipe.materials[material] ?? 0), `${recipe.id} : ${material}`)
          me.inventory = me.inventory.filter((item) => item.id !== made.item.id)
        }
      }
      // l'arme légendaire porte le nom de son type : « Épée du Voile », « Luth du Voile »…
      const legendary = recipes.filter((recipe) => recipe.rarity === 'legendary' && recipe.result.slot === 'weapon')
      for (const recipe of legendary) assert.match(recipe.name, / du Voile$/, recipe.name)
      // sans les matériaux : refusé, quel que soit le niveau
      broke(me)
      assert.deepEqual(engine.craftItem(run, 'p1', legendary[0].id), { ok: false, reason: 'Materiaux insuffisants.' })
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
})

test('la fiche d’une recette annonce la vraie fourchette de la pièce forgée : jamais moins, jamais plus, et les deux bouts sortent', () => {
  const { engine, data } = game
  const run = fresh('warrior')
  const me = run.players.p1
  engine.enterHub(run, 'p1', null)
  run.world.camp.buildings.forge.level = 3
  const recipes = engine.recipesFor('warrior').filter((recipe) => recipe.result.kind === 'equipment')
  assert.ok(recipes.length >= 12)
  for (const recipe of recipes) {
    const range = data.craftedStatRanges(recipe.result.slot, recipe.result.rarity)
    // le chiffre de la recette est le bas de la fourchette
    assert.deepEqual([range.attack[0], range.defense[0]], [recipe.result.attack ?? 0, recipe.result.defense ?? 0], recipe.id)
    const seen = { attack: new Set(), defense: new Set() }
    seeded(7, () => {
      for (let n = 0; n < 60; n += 1) {
        rich(me)
        // (le jeu de la forge : réussi, la pièce est « forgée par les dieux » ; raté, « de bonne facture »)
        const made = engine.craftItem(run, 'p1', recipe.id, { quality: n % 2 ? 'perfect' : 'good' })
        assert.equal(made.ok, true, `${recipe.id} : ${made.reason}`)
        seen.attack.add(made.item.attack)
        seen.defense.add(made.item.defense)
        me.inventory = me.inventory.filter((item) => item.id !== made.item.id)
      }
    })
    for (const stat of ['attack', 'defense']) {
      const values = [...seen[stat]].sort((a, b) => a - b)
      assert.deepEqual([values[0], values.at(-1)], range[stat], `${recipe.id}, ${stat} : ${values.join(' ')}`)
    }
  }
  // un rang inconnu ne casse rien
  assert.deepEqual(data.craftedStatRanges('weapon', 'inconnu'), { attack: [5, 8], defense: [0, 0] })
})

test('plus de forgeron sur les cartes : hors du campement rien ne se fabrique, quel que soit le niveau des bâtiments', () => {
  const { engine, data } = game
  // aucune carte n'en dessine…
  for (const [mapId, map] of Object.entries(data.MAPS)) {
    assert.equal((map.npcs ?? []).some((npc) => npc.role === 'craft'), false, mapId)
  }
  for (const camp of ['bare', 'built']) {
    seeded(12, () => {
      const run = game.engine.createRun({ name: 'Ana', classId: 'archer', difficulty: 'normal', camp })
      const me = run.players.p1
      // … et aucun étage du parcours n'en reçoit
      for (const mapId of data.MAP_ORDER) {
        if (mapId !== me.mapId) engine.navigateToMap(run, 'p1', mapId)
        assert.equal(run.world.maps[mapId].npcs.some((npc) => npc.role === 'craft'), false, mapId)
      }
      assert.equal(me.phase !== 'hub', true, 'sur une carte')
      // (loin de toute forge runique : elle seule forge encore sur une carte — voir runicforge.test.mjs)
      for (const npc of run.world.maps[me.mapId].npcs) Object.assign(npc, { x: -30, y: -30 })
      assert.equal(engine.atRunicForge(run, 'p1'), false)
      // tous les bâtiments au plus haut, le sac plein : sur une carte, tout est refusé, et rien n'est pris
      for (const [id, def] of Object.entries(data.BUILDINGS)) {
        engine.unlockBuilding(run, id)
        run.world.camp.buildings[id].level = def.maxLevel
      }
      rich(me)
      const before = { ...me.materials }
      const bag = me.inventory.length
      // (toutes les recettes de toutes les classes : une arme de classe se décline par type d'arme)
      const learned = [...new Map(Object.keys(data.CLASS_WEAPON_TYPES).flatMap((classId) => engine.recipesFor(classId)).map((recipe) => [recipe.id, recipe])).values()]
        .filter((recipe) => recipe.camp)
      assert.ok(learned.length >= 40, `${learned.length} recettes s’apprennent dans un bâtiment`)
      assert.ok(data.RECIPES.filter((recipe) => recipe.category !== 'runic').every((recipe) => recipe.camp), 'tout ce qui n’est pas runique s’apprend dans un bâtiment')
      for (const recipe of learned) {
        const reason = `Cela se fabrique au campement : ${data.BUILDINGS[recipe.camp.building].name.toLowerCase()}.`
        assert.deepEqual(engine.recipeLockOf(run, 'p1', recipe.id), { building: recipe.camp.building, level: recipe.camp.level ?? 1, reason }, recipe.id)
        assert.deepEqual(engine.craftItem(run, 'p1', recipe.id), { ok: false, reason }, recipe.id)
      }
      assert.deepEqual([me.materials, me.inventory.length], [before, bag], 'un refus ne coûte rien et ne donne rien')
      // au campement, les mêmes se font (les armes : celles de sa classe)
      engine.enterHub(run, 'p1', null)
      for (const recipe of learned) assert.equal(engine.recipeLockOf(run, 'p1', recipe.id), null, recipe.id)
      for (const recipe of engine.recipesFor('archer').filter((entry) => entry.camp)) {
        rich(me)
        assert.equal(engine.craftItem(run, 'p1', recipe.id).ok, true, `${camp} : ${recipe.id}`)
      }
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
})

test('gemmes : elles se vendent 45 or pièce, au campement ou devant un marchand, et rien d’autre ne se vend ainsi', () => {
  const { engine, data } = game
  assert.deepEqual(data.MATERIAL_PRICES, { gem: 45 })
  seeded(21, () => {
    const run = fresh()
    const me = run.players.p1
    // (un marchand ne tient pas boutique sur chaque carte — deux ou trois personnages par étage : sur la deuxième
    // carte, celui qu'elle dessine, posé s'il n'a pas eu de place)
    const state = travelTo(run, 1)
    const model = Object.values(data.MAPS).flatMap((map) => map.npcs ?? []).find((npc) => npc.role === 'merchant')
    const merchant = npcOn(run, data.MAP_ORDER[1], (npc) => npc.role === 'merchant', model)
    assert.ok(merchant, 'un marchand sur le parcours')
    for (const enemy of state.enemies) Object.assign(enemy, { x: -40, y: -40 })
    me.materials.gem = 5
    me.materials.ore = 9
    me.gold = 100
    // loin de tout marchand : non
    const reach = [...walkSteps(game, run, me.mapId, state.start).entries()].map(([cell, steps]) => ({ cell: cell.split(',').map(Number), steps }))
    const farCell = reach.filter(({ cell }) => Math.abs(cell[0] - merchant.x) + Math.abs(cell[1] - merchant.y) > 4).at(-1).cell
    me.position = { x: farCell[0], y: farCell[1] }
    assert.deepEqual(engine.sellMaterial(run, 'p1', 'gem', 1), { ok: false, reason: 'Cela se vend au campement, ou chez un marchand.' })
    assert.deepEqual([me.materials.gem, me.gold], [5, 100])
    // devant lui : oui, et pas plus qu'on n'en a
    standBeside(run, 'p1', merchant)
    assert.deepEqual(engine.sellMaterial(run, 'p1', 'gem', 2), { ok: true, material: 'gem', quantity: 2, gold: 90 })
    assert.deepEqual([me.materials.gem, me.gold], [3, 190])
    assert.deepEqual(engine.sellMaterial(run, 'p1', 'gem', 99), { ok: true, material: 'gem', quantity: 3, gold: 135 })
    assert.deepEqual([me.materials.gem, me.gold], [0, 325])
    assert.deepEqual(engine.sellMaterial(run, 'p1', 'gem', 1), { ok: false, reason: 'Tu n’as rien à vendre : Gemme brute.' })
    // le marchand ambulant les prend aussi ; un guérisseur, non
    me.materials.gem = 1
    merchant.role = 'healer'
    assert.equal(engine.sellMaterial(run, 'p1', 'gem', 1).ok, false, 'pas chez un guérisseur')
    merchant.role = 'wandering_merchant'
    assert.equal(engine.sellMaterial(run, 'p1', 'gem', 1).ok, true, 'chez le marchand ambulant')
    // lui ne tient pas en place : parti plus loin sans avoir ouvert son étal, non ; étal ouvert, il
    // rachète où qu'il ait erré sur la carte, comme il vend
    const beside = { x: merchant.x, y: merchant.y }
    Object.assign(merchant, { x: farCell[0], y: farCell[1] })
    me.materials.gem = 3
    assert.deepEqual(engine.sellMaterial(run, 'p1', 'gem', 1), { ok: false, reason: 'Cela se vend au campement, ou chez un marchand.' }, 'ambulant au loin, étal jamais ouvert')
    Object.assign(merchant, beside)
    assert.ok(engine.getWanderingMerchantStock(run, 'p1', merchant.id).length > 0, 'l’étal s’ouvre')
    Object.assign(merchant, { x: farCell[0], y: farCell[1] })
    assert.deepEqual(engine.sellMaterial(run, 'p1', 'gem', 1), { ok: true, material: 'gem', quantity: 1, gold: 45 }, 'ambulant au loin, étal ouvert')
    // (le marchand de la carte, qui ne bouge pas, ne rachète que si l'on est devant lui)
    merchant.role = 'merchant'
    assert.equal(engine.sellMaterial(run, 'p1', 'gem', 1).ok, false, 'marchand de la carte au loin')
    Object.assign(merchant, beside)
    me.gold = 325
    // ni minerai, ni matériau inventé, ni quantité bancale
    me.materials.gem = 2
    for (const [material, quantity] of [['ore', 1], ['boss_shard', 1], ['__proto__', 1], ['gold', 1]]) {
      assert.deepEqual(engine.sellMaterial(run, 'p1', material, quantity), { ok: false, reason: 'Cela ne se vend pas.' }, material)
    }
    for (const quantity of [0, -3, 1.5, Number.NaN, '2', null]) assert.equal(engine.sellMaterial(run, 'p1', 'gem', quantity).ok, false, String(quantity))
    assert.deepEqual([me.materials.gem, me.materials.ore, me.gold], [2, 9, 325])
    // d'une autre carte que celle du marchand ambulant, son étal fût-il ouvert : rien
    merchant.role = 'wandering_merchant'
    assert.ok(merchant.stock, 'l’étal est resté ouvert')
    const here = data.MAP_ORDER.indexOf(me.mapId)
    engine.navigateToMap(run, 'p1', data.MAP_ORDER[here + 1] ?? data.MAP_ORDER[here - 1])
    assert.notEqual(data.MAP_ORDER.indexOf(me.mapId), here, 'on a changé de carte')
    for (const npc of run.world.maps[me.mapId].npcs) Object.assign(npc, { x: -30, y: -30 })
    assert.deepEqual(engine.sellMaterial(run, 'p1', 'gem', 1), { ok: false, reason: 'Cela se vend au campement, ou chez un marchand.' }, 'pas depuis une autre carte')
    assert.deepEqual([me.materials.gem, me.gold], [2, 325])
    // au campement aussi
    engine.enterHub(run, 'p1', null)
    assert.deepEqual(engine.sellMaterial(run, 'p1', 'gem'), { ok: true, material: 'gem', quantity: 1, gold: 45 })
    assert.deepEqual([me.materials.gem, me.gold], [1, 370])
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('anciennes sauvegardes : ce qui a déjà été forgé reste, et ce qui a déjà été ramassé aussi', () => {
  const { engine } = game
  const old = JSON.parse(readFileSync(new URL('./fixtures/v1-camp-with-return.json', import.meta.url), 'utf8'))
  // une partie d'avant, encore sur la première carte, qui y avait forgé de l'épique et du légendaire
  assert.equal(old.world.currentMapId, 'ashen_meadow')
  const forged = [
    { id: 'forge_ancienne_1', kind: 'equipment', slot: 'armor', name: 'Plastron du bastion', rarity: 'epic', quality: 'perfect', attack: 2, defense: 22, value: 420, sockets: [], baseAttack: 2, baseDefense: 22, enhancementLevel: 1 },
    { id: 'forge_ancienne_2', kind: 'equipment', slot: 'trinket', name: 'Charme du vide', rarity: 'legendary', quality: 'good', attack: 12, defense: 13, value: 900, sockets: [] },
  ]
  old.player.inventory.push(...structuredClone(forged))
  const owned = { ...old.player.materials }
  assert.ok(owned.obsidian_fragment > 0 && owned.ether_drop > 0, 'elle avait de l’obsidienne et de l’éther')
  const run = engine.hydrateRun(old)
  const me = run.players.p1
  assert.deepEqual(campaignProblems(engine, run), [])
  // Le modèle change, tout le reste doit rester strictement identique.
  for (const piece of forged) {
    const model = game.data.forgedGear(piece.slot, piece.rarity)
    Object.assign(piece, { gearId: model.id, name: model.name, icon: model.icon })
  }
  for (const piece of forged) assert.deepEqual(saved(me.inventory.find((item) => item.id === piece.id)), piece)
  for (const [material, quantity] of Object.entries(owned)) assert.equal(me.materials[material], quantity, material)
  for (const piece of forged) {
    const worn = engine.equipItem(run, 'p1', piece.id)
    assert.equal(worn.ok, true, worn.reason)
    assert.deepEqual(saved(me.equipment[piece.slot]), piece)
  }
  // … mais on n'en forge plus d'autres sans la forge qu'il faut
  for (const material of Object.keys(me.materials)) me.materials[material] = 99
  for (const id of ['recipe_bastion_plate', 'recipe_void_charm']) {
    assert.equal(engine.recipeLockOf(run, 'p1', id).level, 3, id)
    assert.equal(engine.craftItem(run, 'p1', id).ok, false, id)
  }
  assert.equal(me.materials.queen_silk, 99, 'un refus ne coûte rien')
  // et une sauvegarde d'aujourd'hui se recharge sans rien perdre
  const again = engine.hydrateRun(saved(run))
  assert.deepEqual(saved(again.players.p1.equipment), saved(me.equipment))
  assert.deepEqual(campaignProblems(engine, again), [])
})
