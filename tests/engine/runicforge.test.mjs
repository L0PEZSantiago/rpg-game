/**
 * La forge runique : une enclume de pierre gravée qui apparaît au hasard à partir de la cinquième
 * carte du parcours (la première sur la cinquième ou la sixième), jamais dans une zone secrète. On y
 * fabrique les éclats : l'éclat de boss (seulement là) et l'éclat de stabilité (là aussi).
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { campaignProblems, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

const game = useGame()

const forgesOn = (run, mapId) => (run.world.maps[mapId]?.npcs ?? []).filter((npc) => npc.role === 'runic_forge')
const key = (cell) => `${cell.x},${cell.y}`

/** Une campagne (solo, ou à `players` personnages) qui a visité dans l'ordre les `count` premières cartes. */
function campaignThrough(count, players = 1) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: `Ami ${index + 1}`, classId: ['mage', 'archer', 'druid'][index - 1] })
  for (const mapId of data.MAP_ORDER.slice(1, count)) {
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  }
  return run
}

/** Une campagne arrivée sur la cinquième carte, où brûle une forge runique (on cherche une graine qui en donne une). */
function atAForge(players = 1) {
  const { data } = game
  for (let seed = 1; seed <= 60; seed += 1) {
    const found = seeded(seed, () => {
      const run = campaignThrough(5, players)
      const [forge] = forgesOn(run, data.MAP_ORDER[4])
      return forge ? { run, forge, mapId: data.MAP_ORDER[4], seed } : null
    })
    if (found) return found
  }
  throw new Error('aucune graine ne donne de forge runique sur la cinquième carte')
}

/** Pose `pid` sur une case libre à côté de `target`. */
function standBeside(run, pid, target) {
  const { engine, data } = game
  const me = engine.playerOf(run, pid)
  const state = run.world.maps[me.mapId]
  const map = engine.mapOf(run, me.mapId)
  const cell = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
    .find((spot) => data.mapIsWalkable(map, spot.x, spot.y, state.tiles) && !engine.enemyAtPosition(run, spot.x, spot.y, me.mapId))
  assert.ok(cell, 'une case libre à côté')
  me.position = cell
}

/** Pose `pid` loin de `target` (à quatre cases au moins). */
function standAway(run, pid, target) {
  const { engine } = game
  const me = engine.playerOf(run, pid)
  const state = run.world.maps[me.mapId]
  const reach = walkSteps(game, run, me.mapId, state.start)
  const far = [...reach.keys()].map((entry) => entry.split(',').map(Number)).find(([x, y]) => Math.abs(x - target.x) + Math.abs(y - target.y) >= 4 && !engine.enemyAtPosition(run, x, y, me.mapId))
  me.position = { x: far[0], y: far[1] }
}

test('pas de forge runique avant la cinquième carte, ni dans les zones secrètes', () => {
  const { engine, data } = game
  assert.equal(engine.RUNIC_FORGE.fromMapIndex, 4, 'à partir de la cinquième carte du parcours')
  for (let seed = 1; seed <= 40; seed += 1) {
    seeded(seed, () => {
      const run = campaignThrough(4, seed % 2 ? 1 : 2)
      for (const mapId of data.MAP_ORDER.slice(0, 4)) assert.equal(forgesOn(run, mapId).length, 0, `${mapId}, graine ${seed} : pas de forge`)
      assert.ok(!run.world.spawnCounters.runicForgeSeen, 'aucune forge encore apparue')
    })
  }
  // les zones secrètes, fixes ou générées, et le tutoriel n'en ont jamais — même tard dans la campagne
  const hidden = Object.keys(data.MAPS).filter((mapId) => !data.MAP_ORDER.includes(mapId))
  assert.ok(hidden.length >= 3)
  for (let seed = 1; seed <= 12; seed += 1) {
    seeded(seed, () => {
      const run = campaignThrough(8)
      for (const mapId of hidden) {
        engine.navigateToMap(run, 'p1', mapId)
        assert.equal(forgesOn(run, mapId).length, 0, `${mapId} : pas de forge`)
      }
      for (let n = 0; n < 3; n += 1) {
        const dungeon = engine.generateProceduralSecretDungeon(run, 'p1')
        engine.navigateToMap(run, 'p1', dungeon)
        assert.equal(forgesOn(run, dungeon).length, 0, 'zone secrète générée : pas de forge')
      }
    })
  }
})

test('la première forge runique apparaît sur la cinquième carte, sinon sur la sixième', () => {
  const { engine, data } = game
  const [fifth, sixth] = data.MAP_ORDER.slice(4, 6)
  const trials = 160
  let onFifth = 0
  let onBoth = 0
  for (let seed = 1; seed <= trials; seed += 1) {
    seeded(seed, () => {
      const run = campaignThrough(6, 1 + (seed % 3))
      const five = forgesOn(run, fifth).length
      const six = forgesOn(run, sixth).length
      assert.ok(five <= 1 && six <= 1, 'jamais deux forges sur une carte')
      if (five) onFifth += 1
      if (five && six) onBoth += 1
      assert.ok(five || six, `graine ${seed} : une forge sur la cinquième ou la sixième carte`)
      assert.equal(run.world.spawnCounters.runicForgeSeen, true)
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(onFifth > trials * 0.35 && onFifth < trials * 0.65, `sur la cinquième carte : ${onFifth} campagnes sur ${trials} (une sur deux attendue)`)
  assert.ok(onBoth > 0 && onBoth < onFifth, `les deux à la suite, parfois seulement : ${onBoth} sur ${onFifth}`)
})

test('ensuite la forge runique revient au hasard, et jamais plus de quatre cartes sans elle', () => {
  const { data } = game
  const later = data.MAP_ORDER.slice(6)
  const trials = 60
  const perMap = later.map(() => 0)
  const layouts = new Set()
  for (let seed = 1; seed <= trials; seed += 1) {
    seeded(seed, () => {
      const run = campaignThrough(data.MAP_ORDER.length)
      const has = data.MAP_ORDER.map((mapId) => forgesOn(run, mapId).length)
      assert.ok(has.every((count) => count <= 1), 'jamais deux forges sur une carte')
      assert.ok(has.slice(0, 4).every((count) => count === 0))
      later.forEach((mapId, index) => { perMap[index] += forgesOn(run, mapId).length })
      // depuis la première forge, la plus longue suite de cartes sans forge
      const first = has.findIndex(Boolean)
      let gap = 0
      let longest = 0
      for (const count of has.slice(first + 1)) {
        gap = count ? 0 : gap + 1
        longest = Math.max(longest, gap)
      }
      assert.ok(longest <= 4, `graine ${seed} : ${longest} cartes de suite sans forge`)
      layouts.add(has.join(''))
    })
  }
  perMap.forEach((count, index) => {
    assert.ok(count > trials * 0.25 && count < trials * 0.8, `${later[index]} : une forge dans ${count} campagnes sur ${trials}`)
  })
  assert.ok(layouts.size > trials / 2, `${layouts.size} répartitions différentes sur ${trials} campagnes`)
})

test('la forge runique est posée sur du sol libre, qu’on rejoint à pied, à l’écart du départ', () => {
  const { engine, data } = game
  let seen = 0
  for (let seed = 1; seed <= 30; seed += 1) {
    for (const players of [1, 2, 3]) {
      seeded(seed, () => {
        const run = campaignThrough(8, players)
        for (const mapId of data.MAP_ORDER.slice(4, 8)) {
          const state = run.world.maps[mapId]
          const [forge] = forgesOn(run, mapId)
          if (!forge) continue
          seen += 1
          const label = `${mapId}, graine ${seed}, ${players} joueur(s)`
          assert.equal(forge.name, 'Forge runique')
          assert.equal(state.tiles[forge.y][forge.x], '.', `${label} : sur du sol`)
          assert.ok(walkSteps(game, run, mapId, state.start).has(key(forge)), `${label} : on la rejoint à pied`)
          assert.ok(Math.abs(forge.x - state.start.x) + Math.abs(forge.y - state.start.y) >= 3, `${label} : pas sur le départ`)
          const others = [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.chests, ...state.resources, ...state.traps, ...state.npcs.filter((npc) => npc !== forge), ...state.enemies.filter((enemy) => enemy.alive)]
            .filter(Boolean)
            .map(key)
          assert.ok(!others.includes(key(forge)), `${label} : seule sur sa case`)
        }
        assert.deepEqual(campaignProblems(engine, run), [])
      })
    }
  }
  assert.ok(seen > 60, `${seen} forges vérifiées`)
})

test('à la forge runique on fabrique un éclat de boss ; ailleurs, non', () => {
  const { engine, data } = game
  const recipe = data.RECIPES.find((entry) => entry.id === 'recipe_boss_shard')
  assert.ok(recipe && recipe.category === 'runic', 'la recette de l’éclat de boss est une recette runique')
  assert.deepEqual(recipe.materials, { obsidian_fragment: 4, ether_drop: 3 })
  assert.deepEqual(engine.recipeMaterialRequirements(recipe.id), recipe.materials, 'à son coût de base')
  const { run, forge } = atAForge()
  const me = run.players.p1
  const stock = () => Object.assign(me.materials, { obsidian_fragment: 10, ether_drop: 10, boss_shard: 0, stability_shard: 0 })

  // loin de la forge : refusé, rien n'est dépensé
  stock()
  standAway(run, 'p1', forge)
  assert.equal(engine.atRunicForge(run, 'p1'), false)
  const refused = engine.craftItem(run, 'p1', recipe.id)
  assert.equal(refused.ok, false)
  assert.match(refused.reason, /forge runique/)
  assert.deepEqual([me.materials.obsidian_fragment, me.materials.ether_drop, me.materials.boss_shard], [10, 10, 0])

  // à côté d'elle : un éclat de boss, pour quatre fragments d'obsidienne et trois gouttes d'éther
  standBeside(run, 'p1', forge)
  assert.equal(engine.atRunicForge(run, 'p1'), true)
  const made = engine.craftItem(run, 'p1', recipe.id)
  assert.equal(made.ok, true, made.reason)
  assert.deepEqual([me.materials.obsidian_fragment, me.materials.ether_drop, me.materials.boss_shard], [6, 7, 1])
  assert.equal(engine.craftItem(run, 'p1', recipe.id).ok, true)
  assert.equal(me.materials.boss_shard, 2)
  // plus assez de matériaux : refus, rien ne bouge
  Object.assign(me.materials, { obsidian_fragment: 3, ether_drop: 10 })
  const poor = engine.craftItem(run, 'p1', recipe.id)
  assert.equal(poor.ok, false)
  assert.deepEqual([me.materials.obsidian_fragment, me.materials.boss_shard], [3, 2])

  // l'éclat de stabilité se fabrique là aussi (avec un éclat de boss tout juste forgé)
  const stability = data.RECIPES.find((entry) => entry.id === 'recipe_stability_shard')
  assert.equal(stability.runic, true)
  Object.assign(me.materials, { obsidian_fragment: 10, ether_drop: 10 })
  assert.equal(engine.craftItem(run, 'p1', stability.id).ok, true)
  assert.deepEqual([me.materials.boss_shard, me.materials.stability_shard], [1, 1])
  // … mais pas ailleurs sur une carte, même quand la forge du campement sait le faire : il n'y a
  // plus de forgeron sur les cartes
  standAway(run, 'p1', forge)
  run.world.camp.buildings.forge.level = 3
  assert.deepEqual(engine.craftItem(run, 'p1', stability.id), { ok: false, reason: 'Cela se fabrique au campement : forge.' })
  assert.deepEqual([me.materials.boss_shard, me.materials.stability_shard], [1, 1], 'un refus ne coûte rien')
  for (const map of Object.values(data.MAPS)) assert.equal((map.npcs ?? []).some((npc) => npc.role === 'craft'), false, map.id)

  // au campement, pas de forge runique
  stock()
  standBeside(run, 'p1', forge)
  engine.enterHub(run, 'p1', null)
  assert.equal(engine.atRunicForge(run, 'p1'), false)
  assert.equal(engine.craftItem(run, 'p1', recipe.id).ok, false)
  assert.equal(me.materials.boss_shard, 0)
  // … l'éclat de stabilité, lui, s'y forge aussi : à la forge du campement, à partir de son niveau 3
  Object.assign(me.materials, { obsidian_fragment: 10, ether_drop: 10, boss_shard: 1, stability_shard: 0 })
  run.world.camp.buildings.forge.level = 2
  assert.deepEqual(engine.craftItem(run, 'p1', stability.id), { ok: false, reason: 'Forge : niveau 3 requis.' })
  run.world.camp.buildings.forge.level = 3
  assert.equal(engine.craftItem(run, 'p1', stability.id).ok, true)
  assert.deepEqual([me.materials.boss_shard, me.materials.stability_shard], [0, 1])
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('à la forge runique, dix minerais fondent en un fragment d’obsidienne ; ailleurs, non', () => {
  const { engine, data } = game
  // (l'utilisateur, le 2026-12-16 : « ajouter dans la forge runique une conversion, convertir du minerai de fer en
  // fragment d'obsidienne, 10 minerais pour 1 fragment » ; le minerai de fer est le Minerai brut)
  const recipe = data.RECIPES.find((entry) => entry.id === 'recipe_ore_to_obsidian')
  assert.deepEqual([recipe.category, recipe.materials, recipe.result.kind, recipe.result.material, recipe.result.quantity], ['runic', { ore: 10 }, 'material', 'obsidian_fragment', 1])
  assert.equal(recipe.camp, undefined, 'aucun bâtiment du campement ne la fait')
  assert.deepEqual(engine.recipeMaterialRequirements(recipe.id), { ore: 10 }, 'à son coût de base')
  assert.ok(existsSync(new URL(`../..${recipe.result.icon}`, import.meta.url)), 'son image existe')
  const { run, forge } = atAForge()
  const me = run.players.p1
  // loin de la forge : refusé, rien n'est dépensé
  Object.assign(me.materials, { ore: 25, obsidian_fragment: 0 })
  standAway(run, 'p1', forge)
  const refused = engine.craftItem(run, 'p1', recipe.id)
  assert.equal(refused.ok, false)
  assert.match(refused.reason, /forge runique/)
  assert.deepEqual([me.materials.ore, me.materials.obsidian_fragment], [25, 0])
  // à la forge : dix minerais, un fragment — deux fois, puis il n'en reste que cinq
  standBeside(run, 'p1', forge)
  assert.equal(engine.craftItem(run, 'p1', recipe.id).ok, true)
  assert.deepEqual([me.materials.ore, me.materials.obsidian_fragment], [15, 1])
  assert.equal(engine.craftItem(run, 'p1', recipe.id).ok, true)
  assert.deepEqual([me.materials.ore, me.materials.obsidian_fragment], [5, 2])
  const poor = engine.craftItem(run, 'p1', recipe.id)
  assert.equal(poor.ok, false)
  assert.deepEqual([me.materials.ore, me.materials.obsidian_fragment], [5, 2], 'neuf minerais ou moins : rien')
  // la forge runique propose maintenant ses deux recettes propres
  assert.deepEqual(data.RECIPES.filter((entry) => entry.category === 'runic').map((entry) => entry.id), ['recipe_boss_shard', 'recipe_ore_to_obsidian'])
  // au campement, même la forge au plus haut ne fait pas la conversion
  engine.enterHub(run, 'p1', null)
  run.world.camp.buildings.forge.level = 3
  me.materials.ore = 30
  assert.equal(engine.craftItem(run, 'p1', recipe.id).ok, false)
  assert.deepEqual([me.materials.ore, me.materials.obsidian_fragment], [30, 2])
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('à plusieurs : chacun forge avec ses matériaux, s’il se tient à la forge', () => {
  const { engine } = game
  const { run, forge } = atAForge(2)
  const [ana, bo] = [run.players.p1, run.players.p2]
  for (const me of [ana, bo]) Object.assign(me.materials, { obsidian_fragment: 8, ether_drop: 8, boss_shard: 0 })
  // (la carte a pu grandir et la forge déménager dans la deuxième partie : on la retrouve là où elle est)
  standBeside(run, 'p2', forge)
  standAway(run, 'p1', forge)
  assert.equal(engine.craftItem(run, 'p1', 'recipe_boss_shard').ok, false, 'Ana est trop loin')
  assert.equal(engine.craftItem(run, 'p2', 'recipe_boss_shard').ok, true, 'Bo est à la forge')
  assert.deepEqual([ana.materials.boss_shard, ana.materials.obsidian_fragment], [0, 8], 'les matériaux d’Ana ne bougent pas')
  assert.deepEqual([bo.materials.boss_shard, bo.materials.obsidian_fragment, bo.materials.ether_drop], [1, 4, 5])
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('en arrivant sur une carte où brûle une forge runique, le journal le dit', () => {
  const { engine, data } = game
  const { run, mapId } = atAForge(2)
  const line = /Une forge runique brûle quelque part dans cette zone/
  for (const pid of run.playerOrder) {
    assert.equal(engine.playerOf(run, pid).eventLog.filter((entry) => line.test(entry)).length, 1, `${pid} est prévenu en arrivant, une fois`)
  }
  // un détour par le campement ne le répète pas deux fois de suite ; après d'autres nouvelles, si
  const before = run.players.p1.eventLog.length
  engine.enterHub(run, 'p1', mapId)
  engine.startNextLevel(run, 'p1')
  assert.equal(run.players.p1.mapId, mapId)
  const written = run.players.p1.eventLog.slice(0, run.players.p1.eventLog.length - before)
  assert.equal(written.filter((entry) => line.test(entry)).length, 0, 'pas répété juste après')
  for (let n = 0; n < 14; n += 1) engine.appendLog(run, 'p1', `Autre nouvelle ${n}.`)
  engine.enterHub(run, 'p1', mapId)
  engine.startNextLevel(run, 'p1')
  assert.match(run.players.p1.eventLog.slice(0, 8).join(' | '), line, 'rappelé au retour suivant')
  const early = seeded(3, () => campaignThrough(3))
  assert.ok(!early.players.p1.eventLog.some((entry) => line.test(entry)), 'pas de forge, pas d’annonce')
  assert.equal(forgesOn(early, data.MAP_ORDER[2]).length, 0)
})

test('la forge runique et ses compteurs survivent à un chargement ; une ancienne sauvegarde reprend la règle', () => {
  const { engine, data } = game
  const { run, forge, mapId } = atAForge()
  const loaded = engine.hydrateRun(saved(run))
  assert.deepEqual(saved(forgesOn(loaded, mapId)), saved([forge]), 'la forge est toujours là, au même endroit')
  assert.equal(loaded.world.spawnCounters.runicForgeSeen, true)
  assert.deepEqual(saved(engine.hydrateRun(saved(loaded))), saved(loaded), 'un second chargement ne change rien')
  assert.deepEqual(campaignProblems(engine, loaded), [])

  // une sauvegarde d'avant la forge runique, déjà au-delà de la cinquième carte : aucune forge sur les
  // cartes déjà visitées, et la prochaine carte nouvelle en reçoit une
  seeded(9, () => {
    const old = saved(campaignThrough(7))
    for (const state of Object.values(old.world.maps)) state.npcs = state.npcs.filter((npc) => npc.role !== 'runic_forge')
    delete old.world.spawnCounters.runicForgeSeen
    delete old.world.spawnCounters.sinceRunicForge
    const resumed = engine.hydrateRun(old)
    for (const visited of data.MAP_ORDER.slice(0, 7)) assert.equal(forgesOn(resumed, visited).length, 0, `${visited} : inchangée`)
    engine.navigateToMap(resumed, 'p1', data.MAP_ORDER[7])
    assert.equal(forgesOn(resumed, data.MAP_ORDER[7]).length, 1, 'la carte suivante a sa forge runique')
    assert.deepEqual(campaignProblems(engine, resumed), [])
  })
})
