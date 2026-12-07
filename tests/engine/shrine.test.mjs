/**
 * L'autel lunaire et la quête de Tomas (« Le Sanctuaire Baigné de Lune ») : l'autel se cache au
 * hasard dans les zones secrètes, et la quête se valide dès qu'on en a trouvé un, par tous les chemins.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
const QUEST = 'quest_lunar_pilgrim'

/** Ana, seule, posée sur la carte `mapId`. */
function heroAt(mapId) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const me = run.players.p1
  me.mapId = mapId
  me.mapIndex = data.MAP_ORDER.indexOf(mapId)
  engine.currentMapState(run, 'p1')
  me.position = { ...run.world.maps[mapId].start }
  return run
}

/** Ouvre le portail secret de la carte d'Ana (comme une énigme résolue) et rend la zone secrète créée. */
function openSecret(run) {
  const { engine } = game
  const me = run.players.p1
  const state = run.world.maps[me.mapId]
  state.secretPortal.targetMapId = engine.generateProceduralSecretDungeon(run, 'p1')
  state.secretPortalRevealed = true
  me.position = { x: state.secretPortal.x, y: state.secretPortal.y }
  return state.secretPortal.targetMapId
}

const hasShrine = (run, mapId) => run.world.maps[mapId].npcs.some((npc) => npc.role === 'shrine')

test('l’autel lunaire n’est plus toujours dans la première zone secrète : il apparaît au hasard', () => {
  const { engine } = game
  let first = 0
  let withinFour = 0
  const trials = 80
  for (let seed = 1; seed <= trials; seed += 1) {
    seeded(seed, () => {
      const run = heroAt('ashen_meadow')
      const found = []
      for (let n = 0; n < 4; n += 1) {
        const dungeon = engine.generateProceduralSecretDungeon(run, 'p1')
        engine.navigateToMap(run, 'p1', dungeon)
        found.push(hasShrine(run, dungeon))
        assert.ok(run.world.maps[dungeon].npcs.filter((npc) => npc.role === 'shrine').length <= 1, 'jamais deux autels sur une carte')
        engine.navigateToMap(run, 'p1', 'return')
      }
      if (found[0]) first += 1
      if (found.some(Boolean)) withinFour += 1
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(first > trials * 0.2 && first < trials * 0.6, `autel dans la première zone secrète : ${first} campagnes sur ${trials}`)
  assert.equal(withinFour, trials, 'à force d’en visiter, on finit toujours par en trouver un')
})

test('l’autel a sa case à lui : du sol libre, ni sur un portail, ni sur un autre PNJ', () => {
  const { engine, data } = game
  let seen = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    seeded(seed, () => {
      const run = heroAt('obsidian_citadel')
      const dungeon = engine.generateProceduralSecretDungeon(run, 'p1')
      engine.navigateToMap(run, 'p1', dungeon)
      const state = run.world.maps[dungeon]
      const altar = state.npcs.find((npc) => npc.role === 'shrine')
      if (!altar) return
      seen += 1
      assert.ok(data.mapIsWalkable(engine.mapOf(run, dungeon), altar.x, altar.y, state.tiles), 'sur du sol')
      const others = [state.start, state.exit, ...state.npcs.filter((npc) => npc !== altar), ...state.chests, ...state.enemies, ...state.resources].filter(Boolean)
      assert.ok(!others.some((entry) => entry.x === altar.x && entry.y === altar.y), 'seul sur sa case')
      // on s'y recueille comme avant
      run.players.p1.position = { x: altar.x, y: altar.y }
      assert.ok(engine.nearbyInteractions(run, 'p1').some((choice) => choice.kind === 'npc' && choice.entity.id === altar.id), 'à portée de main')
      assert.equal(engine.activateLunarShrine(run, 'p1').ok, true)
      assert.equal(engine.activateLunarShrine(run, 'p1').ok, false, 'une seule bénédiction par personnage')
    })
  }
  assert.ok(seen >= 8, `assez d’autels vus pour juger (${seen})`)
})

test('plus personne n’a de bénédiction à recevoir : plus d’autel', () => {
  const { engine } = game
  for (let seed = 1; seed <= 30; seed += 1) {
    seeded(seed, () => {
      const run = heroAt('ashen_meadow')
      run.players.p1.lunarBlessingReceived = true
      for (let n = 0; n < 3; n += 1) {
        const dungeon = engine.generateProceduralSecretDungeon(run, 'p1')
        engine.navigateToMap(run, 'p1', dungeon)
        assert.equal(hasShrine(run, dungeon), false)
        engine.navigateToMap(run, 'p1', 'return')
      }
    })
  }
})

test('les cartes ordinaires n’ont jamais d’autel', () => {
  const { engine, data } = game
  seeded(5, () => {
    for (const mapId of data.MAP_ORDER) {
      const run = heroAt(mapId)
      assert.equal(hasShrine(run, mapId), false, mapId)
    }
  })
})

/** Cherche une graine où la première zone secrète de la citadelle cache un autel (ou n'en cache pas). */
function seedWhere(wantShrine) {
  const { engine } = game
  for (let seed = 1; seed < 200; seed += 1) {
    const ok = seeded(seed, () => {
      const run = heroAt('obsidian_citadel')
      const dungeon = openSecret(run)
      engine.navigateToMap(run, 'p1', dungeon)
      return hasShrine(run, dungeon) === wantShrine
    })
    if (ok) return seed
  }
  throw new Error('aucune graine ne convient')
}

test('quête du sanctuaire : validée en entrant dans une zone secrète qui cache un autel', () => {
  const { engine } = game
  seeded(seedWhere(true), () => {
    const run = heroAt('obsidian_citadel')
    assert.equal(engine.acceptQuest(run, 'p1', QUEST).ok, true)
    assert.deepEqual(engine.questProgress(run, 'p1', QUEST), { current: 0, target: 1 })
    const dungeon = openSecret(run)
    const used = engine.usePortalAtPosition(run, 'p1')
    assert.equal(used.exitChoice, true)
    assert.equal(engine.navigateToMap(run, 'p1', used.targetMapId).ok, true)
    assert.equal(run.players.p1.mapId, dungeon)
    assert.equal(run.players.p1.shrineFound, true)
    assert.ok(run.players.p1.eventLog.some((line) => /autel lunaire/.test(line)), 'le journal le dit en entrant')
    assert.deepEqual(engine.questProgress(run, 'p1', QUEST), { current: 1, target: 1 })
    // de retour auprès de Tomas, la récompense tombe
    engine.navigateToMap(run, 'p1', 'return')
    const gold = run.players.p1.gold
    assert.equal(engine.turnInQuest(run, 'p1', QUEST).ok, true)
    assert.ok(run.players.p1.gold > gold)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('quête du sanctuaire : validée aussi en passant par le campement avant d’entrer', () => {
  const { engine } = game
  seeded(seedWhere(true), () => {
    const run = heroAt('obsidian_citadel')
    engine.acceptQuest(run, 'p1', QUEST)
    const dungeon = openSecret(run)
    // « Passer par le campement » : on se prépare, puis on repart vers la zone secrète
    assert.equal(engine.enterHub(run, 'p1', dungeon).ok, true)
    assert.equal(run.players.p1.phase, 'hub')
    assert.equal(engine.startNextLevel(run, 'p1').mapId, dungeon)
    assert.ok(run.players.p1.discoveredSecretRooms.includes(dungeon), 'la zone est notée parmi les découvertes')
    assert.equal(run.players.p1.shrineFound, true)
    assert.deepEqual(engine.questProgress(run, 'p1', QUEST), { current: 1, target: 1 })
    // le portail de retour ramène bien à la citadelle
    assert.equal(run.players.p1.returnMapId, 'obsidian_citadel')
  })
})

test('quête du sanctuaire : une zone secrète sans autel ne la valide pas ; s’y recueillir ailleurs, si', () => {
  const { engine } = game
  seeded(seedWhere(false), () => {
    const run = heroAt('obsidian_citadel')
    engine.acceptQuest(run, 'p1', QUEST)
    const dungeon = openSecret(run)
    engine.navigateToMap(run, 'p1', dungeon)
    assert.equal(run.players.p1.shrineFound, false)
    assert.deepEqual(engine.questProgress(run, 'p1', QUEST), { current: 0, target: 1 })
    assert.equal(engine.turnInQuest(run, 'p1', QUEST).ok, false)
    // la zone suivante est plus prometteuse : on finit par trouver un autel
    let found = false
    for (let n = 0; n < 4 && !found; n += 1) {
      engine.navigateToMap(run, 'p1', 'return')
      const next = engine.generateProceduralSecretDungeon(run, 'p1')
      engine.navigateToMap(run, 'p1', next)
      found = hasShrine(run, next)
    }
    assert.equal(found, true)
    assert.deepEqual(engine.questProgress(run, 'p1', QUEST), { current: 1, target: 1 })
  })
})

test('quête du sanctuaire à plusieurs : celui qui rejoint un allié dans la zone secrète trouve l’autel aussi', () => {
  const { engine } = game
  seeded(seedWhere(true), () => {
    const run = heroAt('obsidian_citadel')
    const dungeon = openSecret(run)
    engine.navigateToMap(run, 'p1', dungeon)
    const bo = engine.addPlayer(run, { name: 'Bo', classId: 'mage', join: 'p1' })
    assert.equal(bo.mapId, dungeon)
    assert.equal(bo.shrineFound, true)
    engine.acceptQuest(run, bo.id, QUEST)
    assert.deepEqual(engine.questProgress(run, bo.id, QUEST), { current: 1, target: 1 })
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('ancienne sauvegarde : être déjà entré dans le Sanctuaire Lunaire vaut un autel trouvé', () => {
  const { engine } = game
  seeded(3, () => {
    const run = heroAt('obsidian_citadel')
    engine.acceptQuest(run, 'p1', QUEST)
    const old = saved(run)
    delete old.players.p1.shrineFound
    old.players.p1.discoveredSecretRooms = ['secret_dungeon_gen_dungeon_x', 'lunar_shrine']
    const back = engine.hydrateRun(old)
    assert.equal(back.players.p1.shrineFound, true)
    assert.deepEqual(engine.questProgress(back, 'p1', QUEST), { current: 1, target: 1 })
    // une sauvegarde d'avant sans cette découverte : rien n'est offert
    const blank = saved(run)
    delete blank.players.p1.shrineFound
    assert.equal(engine.hydrateRun(blank).players.p1.shrineFound, false)
    // la fiche emportée dans la partie d'un autre garde la trouvaille
    const sheet = engine.characterSheet(back.players.p1)
    assert.equal(sheet.shrineFound, true)
    const host = engine.createRun({ name: 'Hôte', classId: 'mage', difficulty: 'normal' })
    const guest = engine.addPlayer(host, { name: 'Ana', classId: 'warrior', sheet })
    assert.equal(guest.shrineFound, true)
    assert.deepEqual(engine.questProgress(host, guest.id, QUEST), { current: 1, target: 1 })
  })
})
