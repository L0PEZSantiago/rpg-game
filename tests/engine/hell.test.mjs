/**
 * La Salle des Enfers : une carte hors du parcours, avec Cerbère pour seul habitant. On y vient par un
 * portail que le Passeur ouvre à qui résout son énigme ; il apparaît parfois dans une zone secrète.
 * Cerbère vaincu, le Passeur ne se montre plus.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'
import { PROFILES, mean, playCampaign } from './sim/balance-lib.mjs'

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
  // trois phases « à paliers » : sous 30 % de sa vie la deuxième s'ouvre, sous 20 % la troisième
  assert.deepEqual(pattern.gates, [0.3, 0.2])
  assert.equal(pattern.phases.length, 3)
  assert.deepEqual(pattern.phaseNames, ['Le Gardien', 'La Meute enragée', 'Le Brasier des Enfers'])
  assert.equal(new Set(pattern.phaseAssets).size, 3, 'une allure par phase')
  assert.ok(pattern.phaseAssets.every((asset) => /^\/assets\/sprites\/cerberus\/cerberus-[a-z0-9]+\.png$/.test(asset)))
  assert.equal(pattern.phaseAssets[0], cerberus.asset)
  assert.deepEqual([cerberus.pattern.gates, cerberus.pattern.phaseNames.length, cerberus.pattern.phaseAssets.length], [[0.3, 0.2], 3, 3], 'le moteur et l’écran les reçoivent')
  const before = new Set()
  pattern.phases.forEach((phase, index) => {
    assert.ok(phase.rotation.length >= 4, `phase ${index + 1} : au moins quatre coups`)
    for (const id of phase.rotation) assert.ok(known.has(id), `${id} existe`)
    // chaque phase apporte de nouvelles attaques
    const fresh = phase.rotation.filter((id) => !before.has(id))
    assert.ok(new Set(fresh).size >= 2, `phase ${index + 1} : au moins deux attaques nouvelles (${[...new Set(fresh)].join(', ')})`)
    for (const id of phase.rotation) before.add(id)
    if (index > 0) assert.ok(phase.onEnter.text && phase.onEnter.cleanse && phase.onEnter.buff.value > 0, `phase ${index + 1} : annoncée, plus dangereuse`)
  })
  assert.equal(before.size, known.size, 'toutes ses attaques servent')
  assert.ok(pattern.phases[1].onEnter.text.includes('deuxième tête') && pattern.phases[2].onEnter.text.includes('troisième tête'))
  for (const index of [1, 2]) {
    assert.ok(pattern.phases[index].rotation.some((id) => [...cerberus.skills, ...pattern.extraSkills].find((skill) => skill.id === id)?.telegraph), `phase ${index + 1} : une attaque annoncée`)
  }
  assert.ok(pattern.enrage.turn >= 30, 'trois barres de vie : la colère vient tard')
  assert.deepEqual([engine.HELL_RULES.keeperChance, engine.HELL_RULES.keeperChanceStep, engine.HELL_RULES.levelBonus, engine.HELL_RULES.shards], [0.35, 0.2, 2, 3])
})

test('le Passeur : parfois dans une zone secrète, de plus en plus souvent — jamais ailleurs', () => {
  const { engine, data } = game
  let first = 0
  const trials = 240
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
  const early = { ...engine.combatOf(run, 'p1').enemyStats }
  assert.equal(engine.combatOf(run, 'p1').enemyName, 'Cerbère, gardien des Enfers')
  run.combats.length = 0
  // sa force, elle, ne vient pas de la carte mais de celui qui l'affronte (voir reflex.test.mjs) :
  // le même héros, entré plus tard dans le parcours, trouve la même morsure
  const late = enter(9)
  late.run.players.p1.position = { ...late.hall.start }
  engine.startCombat(late.run, 'p1', late.hall.enemies[0])
  const later = engine.combatOf(late.run, 'p1').enemyStats
  assert.equal(later.attack, early.attack, 'même héros, même attaque')
  assert.ok(later.defense > early.defense, 'seule son armure suit la carte')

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

test('la Salle des Enfers se retrouve après une sauvegarde, et sur l’appareil d’un invité', () => {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  engine.navigateToMap(run, 'p1', data.MAP_ORDER[3])
  const hellId = engine.generateHellHall(run, 'p1')
  engine.navigateToMap(run, 'p1', hellId)
  const map = saved(data.MAPS[hellId])
  const snapshot = saved(run)

  // l'appareil d'un invité a son propre registre de cartes : la copie de la campagne suffit à y inscrire la salle
  delete data.MAPS[hellId]
  const mirror = saved(run)
  assert.equal(engine.mapOf(mirror, hellId), null, 'inconnue tant qu’elle n’est pas inscrite')
  assert.equal(engine.adoptGeneratedMaps(mirror), 1, 'la salle est reconnue comme une carte générée')
  assert.equal(engine.mapOf(mirror, hellId).name, map.name)

  // une sauvegarde faite dans la salle la retrouve en la rouvrant
  delete data.MAPS[hellId]
  const loaded = engine.hydrateRun(snapshot)
  assert.deepEqual(Object.keys(loaded.world.generatedMaps), [hellId], 'la salle est gardée')
  assert.deepEqual(data.MAPS[hellId], map, 'elle est de retour au registre')
  assert.equal(loaded.players.p1.mapId, hellId)
  assert.ok(loaded.world.maps[hellId].enemies.some((enemy) => enemy.templateId === 'boss_cerberus' && enemy.alive), 'Cerbère y est toujours')
  assert.deepEqual(campaignProblems(engine, loaded), [])
})

test('Cerbère : trois phases à paliers — il retrouve toute sa vie à chacune et ne peut pas mourir avant la dernière', () => {
  const { engine } = game
  withKeeper(({ run, origin, state, keeper, zone }) => {
    answer(run, 'p1', state, keeper, true)
    const hellId = state.secretPortal.targetMapId
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, hellId)
    const hall = run.world.maps[hellId]
    const cerberus = hall.enemies[0]
    const me = run.players.p1
    const bo = run.players.p2

    // le combat
    engine.syncVitals(run, 'p1', true)
    engine.startCombat(run, 'p1', cerberus)
    const battle = engine.combatOf(run, 'p1')
    // (l'horloge du monde prend ce combat en compte : elle tient son minuteur)
    engine.tickWorld(run, 50)
    let max = battle.enemyStats.maxHp
    const said = () => me.eventLog.join(' ')
    /** Les héros des essais sont de niveau 1 : on les soigne et on désarme Cerbère, c'est sa vie qu'on regarde. */
    const safe = () => {
      for (const id of run.playerOrder) engine.syncVitals(run, id, true)
      battle.enemyStats = { ...battle.enemyStats, attack: 1 }
    }
    /** Un coup d'un joueur sur Cerbère (on laisse passer ses tours à lui). */
    const hit = () => {
      for (let guard = 0; guard < 16 && engine.combatOf(run, 'p1'); guard += 1) {
        safe()
        if (battle.actor === 'enemy') {
          engine.runEnemyTurn(run, 'p1')
          continue
        }
        const actor = battle.turnOf ?? 'p1'
        battle.playerAp = Math.max(battle.playerAp ?? 0, 4)
        if (engine.playerNormalAttack(run, actor)?.ok) return
        engine.endPlayerTurn(run, actor)
      }
    }
    /** Cerbère joue quelques tours (les joueurs passent le leur). */
    const letHimPlay = (turns) => {
      for (let guard = 0; guard < turns * 3 && engine.combatOf(run, 'p1'); guard += 1) {
        safe()
        if (battle.actor === 'enemy') engine.runEnemyTurn(run, 'p1')
        else engine.endPlayerTurn(run, battle.turnOf ?? 'p1')
      }
    }
    assert.deepEqual([battle.patternPhase ?? 0, battle.cinematic ?? null, cerberus.phase ?? 0], [0, null, 0])

    // première phase : au-dessus de 30 %, rien ne se passe
    battle.enemyHp = Math.ceil(max * 0.45)
    hit()
    assert.equal(battle.patternPhase ?? 0, 0, 'au-dessus du seuil : toujours la première phase')
    assert.ok(battle.enemyHp < max * 0.5)
    // sous 30 % : la deuxième s'ouvre, toute sa vie revient, ses maux s'effacent
    battle.enemyHp = Math.floor(max * 0.3)
    battle.enemyEffects.push({ id: 'poison_essai', type: 'dot', value: 5, turns: 3 }, { id: 'malus_essai', type: 'debuff', stat: 'attackPercent', value: 0.2, turns: 3 })
    battle.enemyCharge = { skillId: 'cerberus_bite', mult: 1.5, text: 'essai' }
    battle.patternStep = 2
    // (le sablier du tour des joueurs, comme dans un combat à plusieurs)
    run.clock.combats[battle.id].phaseEndsAt = run.clock.t + 30000
    hit()
    assert.equal(battle.patternPhase, 1, 'sous 30 % : deuxième phase')
    assert.equal(battle.patternStep, 0, 'son répertoire repart du début')
    // (sa nouvelle barre se mesure à ce qu'il vient d'encaisser : voir reflex.test.mjs)
    max = battle.enemyStats.maxHp
    assert.equal(battle.enemyHp, max, 'il retrouve toute sa vie')
    assert.ok(!battle.enemyEffects.some((effect) => effect.type === 'dot' || effect.type === 'debuff'), 'ses maux sont effacés')
    assert.ok(battle.enemyEffects.some((effect) => effect.type === 'buff' && effect.stat === 'attackPercent'), 'et il frappe plus fort')
    assert.equal(battle.enemyCharge, null, 'son attaque annoncée est oubliée')
    assert.deepEqual(battle.cinematic, { seq: 1, templateId: 'boss_cerberus', phase: 1, of: 3, title: 'La Meute enragée', text: 'La deuxième tête de Cerbère s’éveille : ses plaies se referment, ses chaînes rougeoient.' })
    assert.match(said(), /La deuxième tête de Cerbère s’éveille/)
    assert.match(bo.eventLog.join(' '), /La deuxième tête de Cerbère s’éveille/, 'Bo le lit aussi')
    assert.deepEqual([cerberus.phase, cerberus.alive], [1, true], 'la carte s’en souvient')
    // le combat attend la fin de la cinématique
    assert.ok(engine.BOSS_CINEMATIC_MS >= 8000, 'une vraie scène, pas un simple écran')
    const timer = run.clock.combats[battle.id]
    assert.equal(timer.introUntil, run.clock.t + engine.BOSS_CINEMATIC_MS, 'Cerbère ne rejoue pas avant la fin de la cinématique')
    assert.ok(!battle.cinematic.done && !battle.cinematic.skipped, 'elle commence : personne ne l’a passée')
    assert.equal(timer.phaseEndsAt, run.clock.t + 30000 + engine.BOSS_CINEMATIC_MS, 'le sablier des joueurs est rallongé d’autant')
    // ce que voit un invité (une copie de la campagne) : la même cinématique, la même phase
    const mirror = saved(run)
    assert.deepEqual(engine.combatViewOf(mirror, 'p1').cinematic, battle.cinematic)
    assert.equal(engine.combatViewOf(mirror, 'p1').patternPhase, 1)
    // … et Bo, qui est dans la salle sans se battre, la trouve dans le combat de sa carte
    assert.deepEqual(mirror.combats.find((combat) => combat.mapId === mirror.players.p2.mapId).cinematic, battle.cinematic)
    // il se sert de ses nouvelles attaques
    letHimPlay(6)
    assert.match(said(), /Bond du gardien|Chaînes ardentes|Brasier des trois gueules|trois gueules de Cerbère s’ouvrent/, 'les attaques de la deuxième phase')

    // deuxième phase : son seuil est 20 % — à 25 % rien ne se passe
    battle.enemyHp = Math.ceil(max * 0.2) + 60
    hit()
    assert.equal(battle.patternPhase, 1, 'au-dessus de 20 % : toujours la deuxième')
    // un coup qui l'aurait tué n'y suffit pas : la troisième phase s'ouvre à la place
    battle.enemyHp = 1
    hit()
    assert.ok(engine.combatOf(run, 'p1'), 'le combat continue')
    max = battle.enemyStats.maxHp
    assert.deepEqual([cerberus.alive, battle.patternPhase, battle.enemyHp], [true, 2, max], 'coup mortel : il ne meurt pas, troisième phase, toute sa vie')
    assert.deepEqual([battle.cinematic.seq, battle.cinematic.phase, battle.cinematic.title], [2, 2, 'Le Brasier des Enfers'])
    assert.match(said(), /La troisième tête se dresse/)
    assert.equal(cerberus.phase, 2)
    assert.equal(hall.bossDefeated, false)
    letHimPlay(6)
    assert.match(said(), /même proie|Pluie de cendres|Curée/, 'les attaques de la troisième phase')
    // dernière phase : plus de palier, sous 20 % il ne se relève plus
    battle.enemyHp = Math.floor(max * 0.15)
    hit()
    assert.deepEqual([battle.patternPhase, battle.cinematic.seq], [2, 2], 'plus de phase après la troisième')
    assert.ok(battle.enemyHp < max * 0.2)

    // il tombe
    const shards = [me.materials.boss_shard ?? 0, bo.materials.boss_shard ?? 0]
    const chests = hall.chests.length
    assert.equal(hall.bossFall ?? null, null, 'tant qu’il est debout, rien n’est noté')
    kill(run, cerberus)
    assert.equal(hall.bossDefeated, true)
    // la salle note sa chute : l'écran de chacun (Bo, qui regardait, compris) joue la scène de sa mort
    assert.deepEqual(hall.bossFall, { seq: 1, templateId: 'boss_cerberus' })
    assert.deepEqual(saved(run).world.maps[hellId].bossFall, hall.bossFall, 'l’invité la reçoit avec la carte')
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

test('Cerbère : un seul coup ne le tue jamais, même à pleine puissance ; fuir puis revenir le retrouve dans sa phase', () => {
  const { engine } = game
  withKeeper(({ run, state, keeper }) => {
    answer(run, 'p1', state, keeper, true)
    const hellId = state.secretPortal.targetMapId
    engine.navigateToMap(run, 'p1', hellId)
    const hall = run.world.maps[hellId]
    const cerberus = hall.enemies[0]
    const me = run.players.p1
    const fight = () => {
      engine.syncVitals(run, 'p1', true)
      me.position = { x: cerberus.x, y: cerberus.y + 1 }
      engine.startCombat(run, 'p1', cerberus)
      return engine.combatOf(run, 'p1')
    }
    /** Un coup d'Ana qui retire toute la vie qu'il reste à Cerbère, et plus. */
    const overkill = (battle) => {
      for (let guard = 0; guard < 12 && engine.combatOf(run, 'p1'); guard += 1) {
        engine.syncVitals(run, 'p1', true)
        battle.enemyStats = { ...battle.enemyStats, attack: 1, defense: 0 }
        if (battle.actor === 'enemy') {
          engine.runEnemyTurn(run, 'p1')
          continue
        }
        battle.playerAp = Math.max(battle.playerAp ?? 0, 4)
        battle.enemyEffects = battle.enemyEffects.filter((effect) => effect.type !== 'shield' && effect.type !== 'guard')
        battle.playerEffects.push({ id: `force_${guard}`, type: 'buff', stat: 'attackPercent', value: 500, turns: 1 })
        // (il peut esquiver : le coup ne compte que s'il a porté)
        const [hp, phase] = [battle.enemyHp, battle.patternPhase]
        if (engine.playerNormalAttack(run, 'p1')?.ok && (!engine.combatOf(run, 'p1') || battle.enemyHp !== hp || battle.patternPhase !== phase)) return
        if (engine.combatOf(run, 'p1')?.actor === 'player' && (battle.playerAp ?? 0) > 0) continue
        engine.endPlayerTurn(run, 'p1')
      }
    }
    // (un combat précédent l'avait laissé à moitié mort)
    cerberus.currentHp = Math.floor(cerberus.currentHp / 2)
    let battle = fight()
    const max = battle.enemyStats.maxHp
    assert.ok(battle.enemyHp < max * 0.6 && battle.enemyHp > max * 0.4)
    // un coup colossal : la deuxième phase s'ouvre au lieu de la mort
    overkill(battle)
    assert.ok(engine.combatOf(run, 'p1') && cerberus.alive, 'il est toujours debout')
    // (il s'est mesuré de nouveau au héros en ouvrant sa phase : jamais plus faible qu'avant)
    assert.ok(battle.enemyStats.maxHp >= max)
    assert.deepEqual([battle.patternPhase, battle.enemyHp, battle.cinematic.seq], [1, battle.enemyStats.maxHp, 1])

    // on quitte le combat (fuite) : à la reprise il est dans sa deuxième phase, avec toute sa vie
    run.combats.length = 0
    battle = fight()
    assert.deepEqual([battle.patternPhase, battle.enemyHp], [1, battle.enemyStats.maxHp], 'il reprend dans sa deuxième phase')
    assert.equal(battle.cinematic ?? null, null, 'la cinématique ne se rejoue pas')
    // un poison qui l'achèverait pendant son propre tour : la troisième phase s'ouvre, là encore
    for (let guard = 0; guard < 6 && engine.combatOf(run, 'p1') && battle.patternPhase === 1; guard += 1) {
      engine.syncVitals(run, 'p1', true)
      battle.enemyStats = { ...battle.enemyStats, attack: 1 }
      battle.enemyHp = 3
      battle.enemyEffects = [{ id: `poison_${guard}`, type: 'dot', kind: 'poison', value: 40, turns: 2 }]
      if (battle.actor === 'enemy') engine.runEnemyTurn(run, 'p1')
      else engine.endPlayerTurn(run, 'p1')
    }
    assert.deepEqual([cerberus.alive, battle.patternPhase, battle.enemyHp], [true, 2, battle.enemyStats.maxHp])
    assert.equal(battle.cinematic.seq, 1, 'une cinématique pour cette phase')
    // la sauvegarde garde sa phase
    const loaded = engine.hydrateRun(saved(run))
    assert.equal(loaded.world.maps[hellId].enemies[0].phase, 2)
    // troisième phase : cette fois le coup l'achève
    overkill(battle)
    assert.equal(cerberus.alive, false, 'la troisième phase vidée, il tombe')
    assert.deepEqual(hall.bossFall, { seq: 1, templateId: 'boss_cerberus' }, 'seul aussi, la salle note sa chute')
    assert.equal(hall.bossDefeated, true)
    assert.equal(engine.combatOf(run, 'p1'), null)
  })
})

test('Cerbère se joue en trois phases : un héros bien équipé les voit toutes et peut le vaincre, sans que ce soit donné', () => {
  const { engine, data } = game
  // le joueur automatique « optimisé » (il fouille tout, zones secrètes comprises) trouve la Salle des Enfers depuis la cinquième carte
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  const fights = []
  for (const classId of classes) {
    for (const seed of [11, 22, 33, 44]) {
      const result = playCampaign({ engine, data, classId, seed: seed + classes.indexOf(classId) * 17, profile: PROFILES.optimise, options: { enfers: [4] } })
      fights.push(...result.fights.filter((fight) => fight.templateId === 'boss_cerberus'))
    }
  }
  assert.equal(fights.length, classes.length * 4)
  const won = fights.filter((fight) => fight.won)
  const lastPhase = fights.filter((fight) => fight.phase === 2)
  // (mesuré sur 64 combats : six sur dix environ voient la troisième phase, un sur trois le bat ; sur les 32
  // d'ici le compte bouge de quelques combats d'un tirage à l'autre, d'où des planchers pris en dessous)
  assert.ok(lastPhase.length >= fights.length * 0.4, `${lastPhase.length}/${fights.length} voient la troisième phase`)
  assert.ok(won.length >= fights.length * 0.15, `${won.length}/${fights.length} le battent : pas impossible`)
  assert.ok(won.length < fights.length, `${won.length}/${fights.length} le battent : pas donné`)
  // trois barres de vie à vider : un combat long, mais pas interminable
  const turns = mean(won.map((fight) => fight.turns))
  assert.ok(turns >= 9 && turns <= 20, `${turns.toFixed(1)} tours en moyenne pour le vaincre`)
})

test('la cinématique : chacun peut la passer, et le combat reprend quand tous ceux qui se battent l’ont passée', async () => {
  const { engine } = game
  const net = await game.load('/src/net/coop.js')
  assert.ok(net.GUEST_ACTIONS.has('skipBossCinematic'), 'l’action est ouverte aux invités')

  /** Ana et Bo contre Cerbère ; `openNext` porte le coup qui ouvre la phase suivante. */
  const duel = (body) => withKeeper(({ run, state, keeper }) => {
    answer(run, 'p1', state, keeper, true)
    const hellId = state.secretPortal.targetMapId
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, hellId)
    const cerberus = run.world.maps[hellId].enemies[0]
    for (const pid of run.playerOrder) {
      engine.syncVitals(run, pid, true)
      engine.startCombat(run, pid, cerberus)
    }
    const battle = engine.combatOf(run, 'p1')
    assert.deepEqual(battle.participants, ['p1', 'p2'], 'tous les deux se battent')
    engine.tickWorld(run, 50)
    const openNext = () => {
      const before = battle.patternPhase ?? 0
      for (let guard = 0; guard < 40 && engine.combatOf(run, 'p1') && (battle.patternPhase ?? 0) === before; guard += 1) {
        for (const pid of run.playerOrder) engine.syncVitals(run, pid, true)
        battle.enemyStats = { ...battle.enemyStats, attack: 1 }
        if (battle.actor === 'enemy') {
          engine.runEnemyTurn(run, 'p1')
          continue
        }
        const actor = battle.turnOf ?? 'p1'
        battle.enemyHp = 1
        if (!engine.playerNormalAttack(run, actor)?.ok) engine.endPlayerTurn(run, actor)
      }
      assert.equal(battle.patternPhase, before + 1, 'la phase suivante est ouverte')
    }
    /** Le monde avance de `ms` (par petits pas, comme en jeu). */
    const wait = (ms) => {
      const until = run.clock.t + ms
      for (let guard = 0; guard < 2000 && run.clock.t < until; guard += 1) engine.tickWorld(run, Math.min(50, until - run.clock.t))
    }
    body({ run, battle, openNext, wait, timer: () => run.clock.combats[battle.id] })
  }, { players: 2 })

  duel(({ run, battle, openNext, wait, timer }) => {
    // hors cinématique : rien à passer
    assert.equal(engine.skipBossCinematic(run, 'p1').ok, false)

    // deuxième phase : Ana passe la scène, Bo la regarde jusqu'au bout
    openNext()
    const until = timer().introUntil
    assert.equal(until, run.clock.t + engine.BOSS_CINEMATIC_MS)
    wait(2000)
    assert.ok(!battle.cinematic.done, 'le combat attend')
    // l'annonce de combat de Bo, qui vient d'arriver, se termine : elle n'écourte pas la scène
    assert.equal(engine.skipCombatIntro(run, 'p2').ok, true)
    wait(200)
    assert.deepEqual([timer().introUntil, Boolean(battle.cinematic.done)], [until, false], 'la fin d’une annonce de combat ne coupe pas la cinématique')
    assert.deepEqual(engine.skipBossCinematic(run, 'p1'), { ok: true, waiting: 1 })
    assert.deepEqual(engine.skipBossCinematic(run, 'p1'), { ok: true, waiting: 1 }, 'la passer deux fois ne compte pas double')
    assert.deepEqual([timer().introUntil, Boolean(battle.cinematic.done)], [until, false], 'Bo regarde encore : rien ne reprend')
    assert.deepEqual(saved(run).combats[0].cinematic.skipped, ['p1'], 'l’invité le sait aussi')
    // … et tant que Bo regarde, personne n'agit : ni Ana qui l'a passée, ni Bo
    const lifeBefore = battle.enemyHp
    for (const pid of ['p1', 'p2']) {
      const refused = engine.playerNormalAttack(run, pid)
      assert.equal(refused.ok, false)
      if (pid === (battle.turnOf ?? 'p1')) assert.match(refused.reason, /scène n’est pas finie/)
    }
    assert.equal(battle.enemyHp, lifeBefore, 'aucun coup n’est parti')
    wait(engine.BOSS_CINEMATIC_MS)
    assert.equal(battle.cinematic.done, true, 'son temps écoulé, elle est finie pour tout le monde')
    assert.equal(engine.skipBossCinematic(run, 'p2').ok, false, 'plus rien à passer')

    // troisième phase : tous les deux la passent, le combat reprend aussitôt — et le sablier rend le temps prêté
    openNext()
    assert.deepEqual([battle.cinematic.seq, Boolean(battle.cinematic.done), battle.cinematic.skipped ?? null], [2, false, null], 'une scène neuve')
    const clock = timer()
    const started = run.clock.t
    // (le sablier du joueur dont c'est le tour : trente secondes, rallongées de la durée de la scène à son ouverture)
    clock.phaseEndsAt = started + 30000 + engine.BOSS_CINEMATIC_MS
    wait(1500)
    assert.deepEqual(engine.skipBossCinematic(run, 'p2'), { ok: true, waiting: 1 })
    assert.ok(clock.introUntil > run.clock.t)
    assert.deepEqual(engine.skipBossCinematic(run, 'p1'), { ok: true, waiting: 0 })
    assert.ok(clock.introUntil <= run.clock.t, 'Cerbère n’attend plus')
    assert.equal(battle.cinematic.done, true)
    assert.equal(clock.phaseEndsAt, started + 30000 + (run.clock.t - started), 'le sablier n’a perdu que le temps réellement regardé')
    // celui qui regarde depuis la salle sans se battre ne passe rien pour les autres
    assert.equal(engine.skipBossCinematic(run, 'p3')?.ok ?? false, false)
  })

  // un joueur absent (déconnecté) ne fait attendre personne
  duel(({ run, battle, openNext, timer }) => {
    openNext()
    run.players.p2.away = true
    assert.deepEqual(engine.skipBossCinematic(run, 'p1'), { ok: true, waiting: 0 })
    assert.ok(timer().introUntil <= run.clock.t)
    assert.equal(battle.cinematic.done, true)
  })
})

test('la scène de mort est celle de Cerbère : un boss ordinaire tombe sans que sa carte ne note rien', () => {
  const { engine, data } = game
  const cerberus = data.ENEMY_TEMPLATES.boss_cerberus.pattern
  assert.deepEqual([cerberus.deathScene.title, cerberus.deathScene.panels], ['Le gardien est tombé', 3])
  assert.ok(cerberus.deathScene.text.length > 20 && cerberus.deathScene.text.length < 120)
  for (const template of Object.values(data.ENEMY_TEMPLATES)) {
    if (template.id !== 'boss_cerberus') assert.equal(template.pattern?.deathScene ?? null, null, `${template.id} n’a pas de scène de mort`)
  }
  seeded(5, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const mapId = data.MAP_ORDER[0]
    const state = run.world.maps[mapId]
    const boss = state.enemies.find((enemy) => enemy.isBoss)
    engine.syncVitals(run, 'p1', true)
    run.players.p1.position = { x: boss.x, y: boss.y + 1 }
    engine.startCombat(run, 'p1', boss)
    const battle = engine.combatOf(run, 'p1')
    for (let guard = 0; guard < 40 && engine.combatOf(run, 'p1'); guard += 1) {
      engine.syncVitals(run, 'p1', true)
      battle.enemyStats = { ...battle.enemyStats, attack: 1 }
      if (battle.actor === 'enemy') {
        engine.runEnemyTurn(run, 'p1')
        continue
      }
      battle.enemyHp = 1
      battle.playerAp = Math.max(battle.playerAp ?? 0, 4)
      if (!engine.playerNormalAttack(run, 'p1')?.ok) engine.endPlayerTurn(run, 'p1')
    }
    assert.equal(boss.alive, false, 'le boss de la première carte est tombé')
    assert.equal(state.bossFall ?? null, null)
  })
})

test('zone secrète → campement → Salle des Enfers → retour : le portail de sortie de la zone secrète ramène sur la carte de la campagne', () => {
  const { engine, data } = game
  for (const players of [1, 2]) {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    if (players > 1) engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const origin = data.MAP_ORDER[4]
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, origin)
    const zone = engine.generateProceduralSecretDungeon(run, 'p1')
    for (const pid of run.playerOrder) assert.equal(engine.navigateToMap(run, pid, zone).ok, true)
    const hall = engine.generateHellHall(run, 'p1')
    for (const pid of run.playerOrder) {
      const me = run.players[pid]
      assert.equal(me.returnMapId, origin, 'la zone secrète se souvient de la carte d’où l’on vient')
      // on se prépare au campement avant d'entrer chez Cerbère, puis on y va
      assert.equal(engine.enterHub(run, pid, hall).ok, true)
      assert.equal(engine.startNextLevel(run, pid).mapId, hall)
      assert.equal(me.returnMapId, origin, 'passer par le campement ne change pas la carte de retour')
      // le portail bleu de la Salle des Enfers ramène sur la carte de la campagne (comme sans détour par le campement)
      const back = run.world.maps[hall].backPortal
      me.position = { x: back.x, y: back.y }
      const left = engine.usePortalAtPosition(run, pid)
      assert.deepEqual([left.ok, left.mapId, me.mapId], [true, origin, origin], `joueur ${pid}`)
    }
    // une partie déjà coincée par l'ancien défaut (la zone secrète notée comme sa propre sortie) : de la Salle des Enfers
    // on revient dans la zone secrète, et son portail bleu ressort enfin sur la carte de la campagne
    for (const pid of run.playerOrder) {
      const me = run.players[pid]
      engine.navigateToMap(run, pid, zone)
      engine.navigateToMap(run, pid, hall)
      me.returnMapId = zone
      const back = run.world.maps[hall].backPortal
      me.position = { x: back.x, y: back.y }
      assert.equal(engine.usePortalAtPosition(run, pid).mapId, zone)
      // (la sortie de la zone secrète : son portail de retour, ou sa sortie une fois tous les monstres tombés)
      const state = run.world.maps[zone]
      state.bossDefeated = true
      const out = state.backPortal ?? state.exit
      me.position = { x: out.x, y: out.y }
      const left = engine.usePortalAtPosition(run, pid)
      assert.deepEqual([left.ok, left.mapId, me.mapId], [true, origin, origin], `joueur ${pid}, débloqué`)
      assert.equal(me.returnMapId, null)
    }
    assert.deepEqual(campaignProblems(engine, run), [])
  }
})
