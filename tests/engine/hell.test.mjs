/**
 * La Salle des Enfers : une carte hors du parcours, avec Cerbère pour seul habitant. On y vient par un
 * portail que le Passeur ouvre à qui résout son énigme ; il apparaît parfois dans une zone secrète.
 * Cerbère vaincu, le Passeur ne se montre plus.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]

/** Une campagne (à `players`) arrivée sur la carte `index`, puis dans une zone secrète neuve. Rend aussi son Passeur, s'il y est. */
function inSecretZone(index = 3, players = 1) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let n = 1; n < players; n += 1) engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
  const origin = data.MAP_ORDER[index]
  for (const pid of run.playerOrder) engine.navigateToMap(run, pid, origin)
  const zone = () => {
    for (const pid of run.playerOrder) {
      if (run.players[pid].mapId !== origin) engine.navigateToMap(run, pid, origin)
    }
    const mapId = engine.generateProceduralSecretDungeon(run, 'p1')
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
    const state = run.world.maps[mapId]
    return { mapId, state, keeper: state.npcs.find((npc) => npc.role === 'hell_keeper') ?? null }
  }
  return { run, origin, zone }
}

/** Lance `body` dans une zone secrète où le Passeur attend (première graine qui convient). */
function withKeeper(body, { index = 3, players = 1 } = {}) {
  for (let seed = 1; seed <= 200; seed += 1) {
    const done = seeded(seed, () => {
      const { run, origin, zone } = inSecretZone(index, players)
      const found = zone()
      if (!found.keeper) return false
      for (const enemy of found.state.enemies) enemy.alive = false
      body({ run, origin, zone, ...found, me: run.players.p1, seed })
      return true
    })
    if (done) return
  }
  assert.fail('le Passeur ne s’est jamais montré')
}

/** `pid` se place à côté du Passeur et donne la bonne (ou une mauvaise) réponse. */
function answer(run, pid, state, keeper, right) {
  const { engine } = game
  const spot = AROUND.map(([dx, dy]) => ({ x: keeper.x + dx, y: keeper.y + dy })).find((cell) => state.tiles[cell.y]?.[cell.x] === '.') ?? { x: keeper.x, y: keeper.y }
  run.players[pid].position = spot
  const riddle = engine.getNpcRiddle(run, pid, keeper.id)
  const option = right ? riddle.correctOptionId : riddle.options.find((entry) => entry.id !== riddle.correctOptionId).id
  return engine.answerNpcRiddle(run, pid, keeper.id, option)
}

/** Ana tue `enemy` en trichant sur les points de vie (pas sur les règles). */
function kill(run, enemy, pid = 'p1') {
  const { engine } = game
  const me = run.players[pid]
  engine.syncVitals(run, pid, true)
  if (!engine.combatOf(run, pid)) engine.startCombat(run, pid, enemy)
  for (let guard = 0; guard < 120 && engine.combatOf(run, pid); guard += 1) {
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
  assert.equal(enemy.alive, false, `le monstre est tombé (${me.eventLog.slice(0, 2).join(' | ')})`)
  me.pendingLootModal = null
}

test('la carte, les énigmes et Cerbère sont bien formés', async () => {
  const { engine, data } = game
  const { BOSS_PATTERNS } = await game.load('/src/game/data/bossPatterns.js')
  const hall = data.MAPS[data.HELL_HALL_ID]
  assert.deepEqual([hall.id, hall.name, hall.isSecret, hall.isHell, hall.noVariants], ['hell_hall', 'Salle des Enfers', true, true, true])
  assert.ok(!data.MAP_ORDER.includes(hall.id), 'hors du parcours')
  assert.deepEqual([hall.width, hall.height, hall.tiles.length], [16, 12, 12])
  assert.ok(hall.tiles.every((row) => row.length === 16 && /^#[#.~]+#$/.test(row)) && /^#+$/.test(hall.tiles[0]) && /^#+$/.test(hall.tiles[11]))
  // tout se rejoint à pied : le départ, le portail de retour, le seuil de Cerbère, la sortie
  const seen = new Set([`${hall.start.x},${hall.start.y}`])
  const queue = [hall.start]
  for (let head = 0; head < queue.length; head += 1) {
    for (const [dx, dy] of AROUND) {
      const cell = { x: queue[head].x + dx, y: queue[head].y + dy }
      if (hall.tiles[cell.y]?.[cell.x] !== '.' || seen.has(`${cell.x},${cell.y}`)) continue
      seen.add(`${cell.x},${cell.y}`)
      queue.push(cell)
    }
  }
  for (const spot of [hall.exit, hall.backPortal, hall.boss]) assert.ok(seen.has(`${spot.x},${spot.y}`), `${JSON.stringify(spot)} se rejoint depuis le départ`)
  assert.equal(seen.size, hall.tiles.join('').split('.').length - 1, 'tout le sol se tient')
  assert.deepEqual([hall.enemies, hall.npcs, hall.chests], [[], [], []], 'un seul habitant')
  assert.deepEqual([hall.boss.templateId, hall.boss.fixed, hall.exit.targetMapId, hall.backPortal.targetMapId], ['boss_cerberus', true, 'return', 'return'])
  assert.ok(Math.abs(hall.start.x - hall.boss.x) + Math.abs(hall.start.y - hall.boss.y) >= 6, 'on n’arrive pas dans sa gueule')

  // les énigmes du Passeur
  assert.ok(data.HELL_RIDDLES.length >= 8)
  assert.equal(new Set(data.HELL_RIDDLES.map((riddle) => riddle.id)).size, data.HELL_RIDDLES.length)
  for (const riddle of data.HELL_RIDDLES) {
    assert.ok(riddle.question.length > 30 && riddle.question.endsWith('?'), riddle.id)
    assert.equal(riddle.options.length, 4, `${riddle.id} : quatre réponses`)
    assert.equal(new Set(riddle.options.map((option) => option.id)).size, 4)
    assert.ok(riddle.options.some((option) => option.id === riddle.correctOptionId), `${riddle.id} : la bonne réponse est proposée`)
    assert.deepEqual(riddle.reward, { revealHellPortal: true })
    assert.ok(riddle.successText && riddle.failText)
  }
  assert.ok(data.HELL_KEEPER.name && data.HELL_KEEPER.dialogue && data.HELL_KEEPER.portrait.endsWith('.svg'))

  // Cerbère : un boss géant, trois phases (une par tête), des attaques qui existent toutes
  const cerberus = data.ENEMY_TEMPLATES.boss_cerberus
  assert.deepEqual([cerberus.isBoss, cerberus.giant, cerberus.asset], [true, true, '/assets/sprites/cerberus/cerberus-idle.png'])
  const pattern = BOSS_PATTERNS.boss_cerberus
  const known = new Set([...cerberus.skills, ...pattern.extraSkills].map((skill) => skill.id))
  assert.deepEqual(pattern.phases.map((phase) => phase.hpBelow), [1, 0.66, 0.33], 'une phase par tête')
  for (const phase of pattern.phases) {
    assert.ok(phase.rotation.length >= 3)
    for (const id of phase.rotation) assert.ok(known.has(id), `${id} existe`)
  }
  assert.ok(pattern.phases[1].onEnter.text.includes('deuxième tête') && pattern.phases[2].onEnter.text.includes('troisième tête'))
  assert.ok(pattern.extraSkills.some((skill) => skill.telegraph), 'une attaque annoncée')
  assert.ok(pattern.enrage.turn >= 14)
  assert.deepEqual([engine.HELL_RULES.keeperChance, engine.HELL_RULES.keeperChanceStep, engine.HELL_RULES.levelBonus, engine.HELL_RULES.shards], [0.35, 0.2, 2, 3])
})

test('le Passeur : parfois dans une zone secrète, de plus en plus souvent — jamais ailleurs', () => {
  const { engine, data } = game
  let first = 0
  const trials = 60
  for (let seed = 1; seed <= trials; seed += 1) {
    seeded(seed, () => {
      const { run, zone } = inSecretZone(2 + (seed % 4))
      let found = null
      let visited = 0
      for (; visited < 5 && !found; visited += 1) {
        const here = zone()
        if (here.keeper) found = here
        else assert.equal(run.world.spawnCounters.sinceHellKeeper, visited + 1, `graine ${seed} : le compte monte`)
      }
      assert.ok(found, `graine ${seed} : à la cinquième zone secrète au plus tard`)
      if (visited === 1) first += 1
      assert.equal(run.world.spawnCounters.sinceHellKeeper, 0)
      const { keeper, state } = found
      assert.deepEqual([keeper.name, keeper.role, keeper.portrait], [data.HELL_KEEPER.name, 'hell_keeper', data.HELL_KEEPER.portrait])
      assert.equal(keeper.riddlePool.length, 1, 'une seule énigme')
      assert.ok(data.HELL_RIDDLES.some((riddle) => riddle.id === keeper.riddlePool[0].id))
      assert.equal(state.tiles[keeper.y][keeper.x], '.')
      assert.equal(state.npcs.filter((npc) => npc.role === 'hell_keeper').length, 1)
      // ni sur les cartes du parcours, ni dans les salles de butin
      for (const [mapId, other] of Object.entries(run.world.maps)) {
        if (!data.MAPS[mapId].isSecret) assert.ok(!other.npcs.some((npc) => npc.role === 'hell_keeper'), `${mapId} : pas de Passeur`)
      }
      const room = engine.generateProceduralSecretRoom(run, 'p1')
      engine.navigateToMap(run, 'p1', room)
      assert.ok(!run.world.maps[room].npcs.some((npc) => npc.role === 'hell_keeper'), 'pas dans une salle de butin')
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(first > trials * 0.2 && first < trials * 0.5, `dès la première zone secrète une fois sur trois (${first}/${trials})`)
})

test('l’énigme du Passeur : une seule tentative pour tout le groupe ; la bonne réponse ouvre un portail des Enfers', () => {
  const { engine } = game
  // mauvaise réponse : rien ne s'ouvre, et personne ne peut retenter
  withKeeper(({ run, mapId, state, keeper }) => {
    const wrong = answer(run, 'p1', state, keeper, false)
    assert.deepEqual([wrong.ok, wrong.correct, wrong.portalOpened], [true, false, false])
    assert.match(wrong.text, /Je ne t’ai jamais vu/)
    assert.equal(state.secretPortalRevealed, false)
    assert.equal(answer(run, 'p2', state, keeper, true).ok, false, 'Bo ne peut pas retenter')
    assert.equal(state.secretPortalRevealed, false)
    assert.ok(!Object.keys(run.world.generatedMaps).some((id) => id.startsWith('hell_hall')), 'aucune salle créée')
    assert.equal(run.players.p1.mapId, mapId)
  }, { players: 2 })

  // bonne réponse
  withKeeper(({ run, mapId, state, keeper, me }) => {
    const riddle = engine.getNpcRiddle(run, 'p1', keeper.id)
    assert.equal(riddle.options.length, 4)
    const right = answer(run, 'p1', state, keeper, true)
    assert.deepEqual([right.ok, right.correct, right.portalOpened, right.hell], [true, true, true, true])
    assert.match(right.text, /un portail des Enfers s’ouvre/)
    const portal = state.secretPortal
    assert.equal(portal.hell, true)
    assert.equal(state.secretPortalRevealed, true)
    assert.equal(state.tiles[portal.y][portal.x], '.')
    assert.ok(Math.abs(portal.x - keeper.x) + Math.abs(portal.y - keeper.y) <= 3, 'tout près du Passeur')
    const others = [state.exit, state.backPortal, ...state.npcs, ...state.chests, ...state.resources].filter(Boolean)
    assert.ok(!others.some((entry) => entry.x === portal.x && entry.y === portal.y), 'sur une case libre')
    assert.ok(state.discovered.includes(`${portal.x},${portal.y}`), 'on le voit')
    assert.match(portal.targetMapId, /^hell_hall_gen_/)
    assert.ok(me.eventLog.some((line) => /un portail des Enfers vient de s’ouvrir/.test(line)))
    assert.equal(answer(run, 'p1', state, keeper, true).ok, false, 'déjà résolue')
    // le portail : le même choix qu'un portail secret (y entrer, ou d'abord le campement), marqué « Enfers »
    me.position = { x: portal.x, y: portal.y }
    const choice = engine.usePortalAtPosition(run, 'p1')
    assert.deepEqual([choice.ok, choice.exitChoice, choice.portalType, choice.hell, choice.targetMapId], [true, true, 'secret', true, portal.targetMapId])
    assert.equal(me.mapId, mapId, 'pas encore parti')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('la Salle des Enfers : Cerbère seul, calibré au-dessus de la carte d’où l’on vient ; on peut rebrousser chemin', () => {
  const { engine, data } = game
  const enter = (index, players = 1) => {
    let result = null
    withKeeper(({ run, origin, state, keeper }) => {
      answer(run, 'p1', state, keeper, true)
      const hellId = state.secretPortal.targetMapId
      for (const pid of run.playerOrder) assert.equal(engine.navigateToMap(run, pid, hellId).ok, true)
      result = { run, origin, hellId, hall: run.world.maps[hellId], map: data.MAPS[hellId] }
    }, { index, players })
    return result
  }
  const { run, origin, hellId, hall, map } = enter(3)
  const me = run.players.p1
  assert.deepEqual([map.isHell, map.isSecret, map.name, map.originTemplateId], [true, true, 'Salle des Enfers', 'hell_hall'])
  assert.deepEqual(hall.tiles, data.MAPS.hell_hall.tiles, 'le plan dessiné, jamais retourné')
  assert.deepEqual(me.position, hall.start)
  // un seul habitant, sur son seuil ; rien d'autre
  assert.equal(hall.enemies.length, 1)
  const cerberus = hall.enemies[0]
  assert.deepEqual([cerberus.templateId, cerberus.isBoss, cerberus.alive, cerberus.x, cerberus.y], ['boss_cerberus', true, true, 8, 3])
  assert.deepEqual([hall.npcs, hall.chests, hall.traps, hall.modifiers, hall.event, hall.cacheLevers], [[], [], [], [], null, []])
  assert.equal(hall.storm, undefined)
  assert.equal(hall.bossDefeated, false)
  // calibré deux niveaux au-dessus de la carte d'origine
  const source = String(data.MAPS[origin].levelRange).split('-').map(Number)
  const mid = (source[0] + source[1]) / 2 + 2
  assert.equal(map.levelRange, `${Math.max(1, Math.round(mid - 1))}-${Math.round(mid + 1)}`)
  engine.syncVitals(run, 'p1', true)
  engine.startCombat(run, 'p1', cerberus)
  const early = engine.combatOf(run, 'p1').enemyStats.maxHp
  assert.equal(engine.combatOf(run, 'p1').enemyName, 'Cerbère, gardien des Enfers')
  run.combats.length = 0
  const late = enter(9)
  late.run.players.p1.position = { ...late.hall.start }
  engine.startCombat(late.run, 'p1', late.hall.enemies[0])
  assert.ok(engine.combatOf(late.run, 'p1').enemyStats.maxHp > early * 1.3, 'plus tard dans le parcours, un Cerbère plus coriace')

  // la sortie est gardée ; le portail de retour, près du départ, ramène d'où l'on vient
  me.position = { x: hall.exit.x, y: hall.exit.y }
  assert.equal(engine.usePortalAtPosition(run, 'p1').blockedExit, true, 'la sortie attend la mort de Cerbère')
  me.position = { x: hall.backPortal.x, y: hall.backPortal.y }
  assert.equal(engine.usePortalAtPosition(run, 'p1').ok, true)
  assert.equal(me.mapId, origin, 'retour sur la carte d’origine')
  assert.equal(me.returnMapId, null)
  // on peut y revenir : c'est la même salle, le même Cerbère
  engine.navigateToMap(run, 'p1', hellId)
  assert.equal(run.world.maps[hellId].enemies[0], cerberus)
  assert.deepEqual(campaignProblems(engine, run), [])

  // à deux : une seule partie, un seul Cerbère, les deux joueurs dans la salle
  const duo = enter(4, 2)
  assert.equal(duo.hall.width, undefined, 'la salle ne s’agrandit pas')
  assert.equal(duo.hall.enemies.filter((enemy) => enemy.isBoss).length, 1, 'pas de second Cerbère')
  assert.deepEqual([duo.hall.coop ?? null, duo.hall.traps.length], [null, 0], 'ni défi ni piège')
  assert.deepEqual(engine.playersOnMap(duo.run, duo.hellId).map((player) => player.id), ['p1', 'p2'])
  assert.deepEqual(campaignProblems(engine, duo.run), [])
})

test('Cerbère : une tête s’éveille à chaque tiers de sa vie ; vaincu, il laisse éclats et coffre, et ne revient pas', () => {
  const { engine } = game
  withKeeper(({ run, origin, state, keeper, zone }) => {
    answer(run, 'p1', state, keeper, true)
    const hellId = state.secretPortal.targetMapId
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, hellId)
    const hall = run.world.maps[hellId]
    const cerberus = hall.enemies[0]
    const me = run.players.p1
    const bo = run.players.p2

    // les têtes : on fait jouer Cerbère en le blessant par paliers
    engine.syncVitals(run, 'p1', true)
    engine.startCombat(run, 'p1', cerberus)
    const battle = engine.combatOf(run, 'p1')
    const said = () => me.eventLog.join(' ')
    const letHimPlay = (turns) => {
      for (let guard = 0; guard < turns * 3 && engine.combatOf(run, 'p1'); guard += 1) {
        engine.syncVitals(run, 'p1', true)
        battle.enemyStats = { ...battle.enemyStats, attack: 1 }
        if (battle.actor === 'enemy') engine.runEnemyTurn(run, 'p1')
        else engine.endPlayerTurn(run, battle.turnOf ?? 'p1')
      }
    }
    letHimPlay(3)
    assert.ok(!/deuxième tête/.test(said()))
    battle.enemyHp = Math.floor(battle.enemyStats.maxHp * 0.6)
    letHimPlay(2)
    assert.match(said(), /La deuxième tête de Cerbère s’éveille/)
    assert.ok(!/troisième tête/.test(said()))
    battle.enemyHp = Math.floor(battle.enemyStats.maxHp * 0.3)
    letHimPlay(2)
    assert.match(said(), /La troisième tête se dresse/)
    letHimPlay(8)
    assert.match(said(), /Les trois gueules de Cerbère s’ouvrent ensemble/, 'le brasier est annoncé')
    assert.ok(engine.combatOf(run, 'p1'), 'le combat dure')

    // il tombe
    const shards = [me.materials.boss_shard ?? 0, bo.materials.boss_shard ?? 0]
    const chests = hall.chests.length
    kill(run, cerberus)
    assert.equal(hall.bossDefeated, true)
    assert.equal(run.world.spawnCounters.hellDone, true)
    assert.deepEqual([me.materials.boss_shard, bo.materials.boss_shard], [shards[0] + 3, shards[1] + 3], 'trois éclats pour chaque joueur présent')
    assert.match(me.eventLog.join(' '), /Cerbère s’effondre, ses trois gueules enfin muettes/)
    assert.match(bo.eventLog.join(' '), /Cerbère s’effondre/)
    assert.equal(hall.chests.length, chests + 1)
    const chest = hall.chests.at(-1)
    assert.deepEqual([chest.rarityBias, chest.reward, chest.beacon, chest.opened], ['mythic', true, true, false])
    // la sortie s'ouvre et ramène sur la carte d'origine
    me.position = { x: hall.exit.x, y: hall.exit.y }
    const out = engine.usePortalAtPosition(run, 'p1')
    assert.ok(out.ok && !out.blockedExit)
    if (out.exitChoice) engine.navigateToMap(run, 'p1', 'return')
    assert.equal(me.mapId, origin)

    // la sauvegarde garde tout cela ; et le Passeur ne se montre plus
    const loaded = engine.hydrateRun(saved(run))
    assert.equal(loaded.world.spawnCounters.hellDone, true)
    assert.equal(loaded.world.maps[hellId].bossDefeated, true)
    assert.deepEqual(campaignProblems(engine, loaded), [])
    for (let n = 0; n < 12; n += 1) assert.equal(zone().keeper, null, 'plus de Passeur une fois Cerbère vaincu')
    assert.deepEqual(campaignProblems(engine, run), [])
  }, { players: 2 })
})
