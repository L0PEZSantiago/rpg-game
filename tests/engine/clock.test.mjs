/**
 * L'horloge du monde : tout ce qui avance tout seul (ennemis qui rôdent, marchands ambulants,
 * tour de l'ennemi en combat) est décidé par le moteur, dans tickWorld(run, millisecondes).
 * L'interface ne fait que lui donner l'heure et animer ce qu'il renvoie.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { botsFor, campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const ofType = (events, type) => events.filter((event) => event.type === type)

/**
 * Fait passer `ms` millisecondes par petits tics, comme le fait celui qui héberge la partie.
 * Rend les événements, chacun daté de l'heure du moteur (`at`). `eachTick(events)` est appelé après chaque tic.
 */
function advance(run, ms, { slice = 50, eachTick } = {}) {
  const { engine } = game
  const all = []
  for (let left = ms; left > 0; left -= slice) {
    const events = engine.tickWorld(run, Math.min(slice, left)).map((event) => ({ ...event, at: run.clock.t }))
    all.push(...events)
    eachTick?.(events)
  }
  return all
}

function solo(classId = 'warrior') {
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId, difficulty: 'normal' })
  return { run, ana: 'p1', mapId: engine.playerOf(run, 'p1').mapId }
}

/** Campagne à deux : Ana (guerrière, p1) et Bo (mage, p2), sur la première carte. */
function duo() {
  const { engine } = game
  const { run, ana, mapId } = solo()
  engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
  return { run, ana, bo: 'p2', mapId }
}

/** Envoie `pid` à l'étage suivant par le vrai chemin (boss vaincu) : portail de sortie, puis « niveau suivant ». */
function takeExit(run, pid) {
  const { engine } = game
  const me = engine.playerOf(run, pid)
  run.world.maps[me.mapId].bossDefeated = true
  const exit = run.world.maps[me.mapId].exit
  me.position = { x: exit.x, y: exit.y }
  const portal = engine.usePortalAtPosition(run, pid)
  if (!portal.exitChoice) return portal
  return engine.startNextLevel(run, pid)
}

/** Vide la carte de ses ennemis (pour observer autre chose sans être dérangé). */
function clearEnemies(run, mapId) {
  for (const enemy of run.world.maps[mapId].enemies) enemy.alive = false
}

/** Installe un marchand ambulant sur une case libre de la carte, à la place de celui qui s'y trouverait. */
function placeMerchant(run, mapId) {
  const { engine, data } = game
  const state = run.world.maps[mapId]
  const map = data.MAPS[mapId]
  state.npcs = state.npcs.filter((npc) => npc.role !== 'wandering_merchant')
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const taken = [...state.npcs, ...state.chests, ...state.resources].some((entry) => entry.x === x && entry.y === y)
      if (taken || !engine.isCellFreeForEnemy(run, mapId, x, y)) continue
      // (pas dans un recoin scellé : il lui faut de quoi faire un pas)
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => engine.isCellFreeForEnemy(run, mapId, x + dx, y + dy))) continue
      const merchant = { id: 'wm_test', name: 'Colporteur', role: 'wandering_merchant', portrait: '', dialogue: '', stock: null, x, y }
      state.npcs.push(merchant)
      return merchant
    }
  }
  throw new Error('aucune case libre pour le marchand')
}

const merchantOn = (run, mapId) => run.world.maps[mapId].npcs.find((npc) => npc.role === 'wandering_merchant') ?? null

/** Met `pid` en combat contre un ennemi ordinaire de sa carte ; `actor` dit qui a la main. */
function fight(run, pid, actor) {
  const { engine } = game
  const me = engine.playerOf(run, pid)
  const enemy = run.world.maps[me.mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
  engine.startCombat(run, pid, enemy)
  const battle = engine.combatOf(run, pid)
  assert.ok(battle, 'le combat a commencé')
  battle.actor = actor
  return battle
}

test('sur une carte où quelqu’un explore, un ennemi se déplace toutes les 3,2 s — pas plus souvent', () => {
  const { engine } = game
  seeded(1, () => {
    const { run, ana, mapId } = solo()
    assert.equal(engine.WORLD_TIMING.enemyMoveEvery, 3200)
    assert.deepEqual(advance(run, 3150), [], 'rien ne bouge avant 3,2 s')

    const moves = []
    advance(run, 60_000, {
      eachTick: (events) => {
        if (engine.combatOf(run, ana)) return
        for (const move of ofType(events, 'enemyMoved')) {
          const enemy = run.world.maps[mapId].enemies.find((entry) => entry.id === move.enemyId)
          assert.deepEqual({ x: enemy.x, y: enemy.y }, move.to, 'l’ennemi est déjà à l’arrivée dans le moteur')
          assert.notDeepEqual(move.from, move.to)
          assert.equal(move.mapId, mapId)
          assert.equal(move.duration, engine.WORLD_TIMING.enemyStep)
          moves.push(move)
        }
      },
    })
    assert.ok(moves.length >= 3, `des ennemis ont bougé (${moves.length})`)
    const most = Math.floor(run.clock.t / 3200)
    assert.ok(moves.length <= most, `pas plus d’un déplacement toutes les 3,2 s (${moves.length} en ${run.clock.t} ms)`)
    assert.equal(moves[0].at, 3200)
    for (let index = 1; index < moves.length; index += 1) {
      assert.ok(moves[index].at - moves[index - 1].at >= 3200, 'au moins 3,2 s entre deux déplacements')
    }
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('une carte ne vit que si un personnage présent l’explore', () => {
  const { engine } = game
  seeded(2, () => {
    const { run, ana, bo, mapId } = duo()
    const enemies = () => saved(run.world.maps[mapId].enemies)

    // personne de connecté : le monde est figé
    engine.playerOf(run, ana).away = true
    engine.playerOf(run, bo).away = true
    const frozenWorld = saved(run.world)
    assert.deepEqual(advance(run, 20_000), [])
    assert.deepEqual(saved(run.world), frozenWorld)
    assert.deepEqual(run.clock.maps, {}, 'aucun minuteur de carte ne tourne')

    // tout le monde au campement : les ennemis de la carte attendent
    engine.playerOf(run, ana).away = false
    engine.playerOf(run, bo).away = false
    engine.enterHub(run, ana, mapId)
    engine.enterHub(run, bo, mapId)
    const waiting = enemies()
    assert.deepEqual(ofType(advance(run, 20_000), 'enemyMoved'), [])
    assert.deepEqual(enemies(), waiting)

    // Bo revient sur la carte : elle revit
    engine.startNextLevel(run, bo)
    const moves = ofType(advance(run, 30_000), 'enemyMoved')
    assert.ok(moves.length >= 1, 'les ennemis se remettent à bouger')
    assert.ok(moves.every((move) => move.mapId === mapId))
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('deux étages vivent chacun de leur côté ; un étage quitté par tous s’arrête', () => {
  const { engine, data } = game
  seeded(3, () => {
    const { run, ana, bo } = duo()
    const [first, second] = data.MAP_ORDER
    takeExit(run, bo)
    assert.equal(engine.playerOf(run, bo).mapId, second)

    const moves = ofType(advance(run, 60_000), 'enemyMoved')
    const perMap = (mapId) => moves.filter((move) => move.mapId === mapId).length
    assert.ok(perMap(first) >= 1, `la carte d’Ana vit (${perMap(first)} déplacements)`)
    assert.ok(perMap(second) >= 1, `la carte de Bo vit (${perMap(second)} déplacements)`)
    assert.ok(perMap(first) <= 18 && perMap(second) <= 18, 'chaque carte a son propre rythme')
    assert.equal(perMap(first) + perMap(second), moves.length, 'rien ne bouge ailleurs')

    // Ana rejoint Bo : plus personne au premier étage
    for (const combat of [...run.combats]) engine.closeCombat?.(run, combat.participants[0])
    run.combats.length = 0
    takeExit(run, ana)
    assert.equal(engine.playerOf(run, ana).mapId, second)
    const deserted = saved(run.world.maps[first])
    const later = advance(run, 30_000)
    assert.deepEqual(saved(run.world.maps[first]), deserted, 'le premier étage ne bouge plus')
    assert.ok(later.every((event) => event.mapId === second))
    assert.deepEqual(Object.keys(run.clock.maps), [second])
  })
})

/**
 * Prépare une embuscade : il ne reste qu'un ennemi libre sur la carte de `pid` (plus ceux de `keep`),
 * et son prochain déplacement, dans 3,2 s, l'amènera à côté de `pid`. Rend l'ennemi et sa destination.
 */
function stageAmbush(run, pid, { keep = [] } = {}) {
  const { engine } = game
  const me = engine.playerOf(run, pid)
  const mapId = me.mapId
  const state = run.world.maps[mapId]
  // (aucun piège ne vient s'en mêler : on mesure l'horloge des monstres)
  state.traps = []
  let plan = null
  for (const enemy of state.enemies.filter((entry) => entry.alive && !entry.isBoss)) {
    for (const option of engine.getEnemyMoveOptions(run, mapId, enemy)) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cell = { x: option.nx + dx, y: option.ny + dy }
        const farFromEnemy = Math.abs(cell.x - enemy.x) + Math.abs(cell.y - enemy.y) >= 2
        if (!plan && farFromEnemy && engine.isCellFreeForEnemy(run, mapId, cell.x, cell.y)) plan = { enemy, option, cell }
      }
    }
  }
  assert.ok(plan, 'une situation de test existe sur la carte')
  const { enemy, cell } = plan
  for (const other of state.enemies) other.alive = other === enemy || keep.includes(other.id)
  me.position = { ...cell }
  const options = engine.getEnemyMoveOptions(run, mapId, enemy)
  const wanted = options.findIndex((option) => option.nx === plan.option.nx && option.ny === plan.option.ny)
  assert.ok(wanted >= 0)
  Math.random = () => (wanted + 0.5) / options.length // le « hasard » choisit cette destination
  return { enemy, to: { x: plan.option.nx, y: plan.option.ny } }
}

test('un ennemi qui finit son déplacement à côté d’un joueur l’engage, 220 ms après être parti', () => {
  const { engine } = game
  seeded(4, () => {
    const { run, ana } = solo()
    const { enemy, to } = stageAmbush(run, ana)

    const departure = advance(run, 3200)
    assert.deepEqual(departure.map((event) => [event.type, event.at]), [['enemyMoved', 3200]])
    assert.deepEqual(departure[0].to, to)
    assert.equal(engine.combatOf(run, ana), null, 'pas de combat pendant le déplacement')
    assert.deepEqual(advance(run, 200), [], 'toujours rien 200 ms après')

    const arrival = advance(run, 20)
    assert.deepEqual(arrival.map((event) => [event.type, event.pid, event.enemyId, event.at]), [['combatStarted', ana, enemy.id, 3420]])
    assert.equal(engine.combatOf(run, ana).enemyRefId, enemy.id)
    assert.equal(arrival[0].combatId, engine.combatOf(run, ana).id)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('un ennemi attaqué pendant son déplacement n’engage personne d’autre à l’arrivée', () => {
  const { engine } = game
  seeded(4, () => {
    const { run, ana, bo } = duo()
    const { enemy } = stageAmbush(run, bo)
    assert.deepEqual(advance(run, 3200).map((event) => event.type), ['enemyMoved'])

    engine.startCombat(run, ana, enemy) // Ana le prend de vitesse
    assert.equal(engine.combatOf(run, ana).enemyRefId, enemy.id)
    assert.deepEqual(ofType(advance(run, 1000), 'combatStarted'), [])
    assert.equal(engine.combatOf(run, bo), null, 'Bo, pourtant à côté de l’arrivée, n’est pas engagé')
    assert.equal(run.combats.length, 1)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('un joueur déjà en combat n’est pas engagé une seconde fois par un ennemi qui arrive', () => {
  const { engine } = game
  seeded(4, () => {
    const { run, ana, bo } = duo() // Bo explore : les ennemis libres continuent de rôder
    const battle = fight(run, ana, 'player')
    const { enemy, to } = stageAmbush(run, ana, { keep: [battle.enemyRefId] })
    assert.notEqual(enemy.id, battle.enemyRefId)

    const departure = ofType(advance(run, 3200), 'enemyMoved')
    assert.deepEqual(departure.map((move) => [move.enemyId, move.to]), [[enemy.id, to]])
    assert.deepEqual(ofType(advance(run, 500), 'combatStarted'), [], 'l’ennemi arrive à côté d’Ana sans l’engager')
    assert.equal(engine.combatOf(run, ana).id, battle.id, 'Ana est toujours dans son premier combat')
    assert.equal(engine.combatOf(run, bo), null)
    assert.equal(run.combats.length, 1)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('si le joueur s’est éloigné pendant le déplacement de l’ennemi, il n’est pas engagé', () => {
  const { engine } = game
  seeded(4, () => {
    const { run, ana, mapId } = solo()
    const me = engine.playerOf(run, ana)
    const free = (cell) => engine.isCellFreeForEnemy(run, mapId, cell.x, cell.y)
    let retreat = null
    let seen = 0
    advance(run, 120_000, {
      eachTick: (events) => {
        for (const started of ofType(events, 'combatStarted')) {
          // seul cas permis : Ana n'avait pas la place de s'écarter, l'ennemi est bien arrivé à côté d'elle
          const enemy = run.world.maps[mapId].enemies.find((entry) => entry.id === started.enemyId)
          const gap = Math.abs(me.position.x - enemy.x) + Math.abs(me.position.y - enemy.y)
          assert.equal(gap, 1, 'un ennemi n’engage que le joueur à côté de qui il arrive')
          run.combats.length = 0 // combat annulé pour poursuivre l'observation
        }
        if (retreat) {
          me.position = retreat // … et recule d'une case avant que l'ennemi ait fini son pas
          retreat = null
        }
        for (const move of ofType(events, 'enemyMoved')) {
          // Ana se tient à côté de l'arrivée de l'ennemi…
          const way = [[1, 0], [-1, 0], [0, 1], [0, -1]]
            .map(([dx, dy]) => ({ beside: { x: move.to.x + dx, y: move.to.y + dy }, further: { x: move.to.x + 2 * dx, y: move.to.y + 2 * dy } }))
            .find(({ beside, further }) => free(beside) && free(further))
          if (!way) continue
          me.position = way.beside
          retreat = way.further
          seen += 1
        }
      },
    })
    assert.ok(seen >= 5, `le cas s’est présenté (${seen} fois)`)
  })
})

test('un ennemi déjà en combat ne bouge plus, même si un autre joueur explore la carte', () => {
  const { engine } = game
  seeded(6, () => {
    const { run, ana, bo, mapId } = duo()
    const battle = fight(run, ana, 'player')
    const engaged = run.world.maps[mapId].enemies.find((enemy) => enemy.id === battle.enemyRefId)
    for (const other of run.world.maps[mapId].enemies) other.alive = other === engaged
    const cell = { x: engaged.x, y: engaged.y }

    const events = advance(run, 30_000)
    assert.deepEqual(ofType(events, 'enemyMoved'), [], 'Bo explore, mais le seul ennemi est pris')
    assert.deepEqual({ x: engaged.x, y: engaged.y }, cell)
    assert.equal(engine.combatOf(run, bo), null)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('en combat, l’ennemi attend la fin de l’annonce (2,8 s) puis joue 650 ms après avoir reçu la main', () => {
  const { engine } = game
  seeded(7, () => {
    const { run, ana, mapId } = solo()
    const battle = fight(run, ana, 'enemy')
    const hpBefore = engine.playerOf(run, ana).hp

    assert.deepEqual(advance(run, 2800 + 600), [], 'l’ennemi n’a pas encore joué')
    assert.equal(engine.playerOf(run, ana).hp, hpBefore)
    const turn = advance(run, 50)
    assert.deepEqual(turn, [{ type: 'enemyTurn', mapId, pid: ana, combatId: battle.id, over: false, at: 3450 }])

    // tant que le joueur a la main, rien ne se passe — et les ennemis de la carte ne bougent pas
    assert.equal(engine.combatOf(run, ana).actor, 'player')
    assert.deepEqual(advance(run, 10_000), [])

    // il rend la main : l'ennemi joue au plus tôt 650 ms plus tard, au plus tard un tic après
    engine.endPlayerTurn(run, ana)
    assert.equal(engine.combatOf(run, ana).actor, 'enemy')
    const handedAt = run.clock.t
    assert.deepEqual(advance(run, 600), [])
    const next = advance(run, 100)
    assert.deepEqual(next.map((event) => event.type), ['enemyTurn'])
    assert.ok(next[0].at - handedAt >= 650 && next[0].at - handedAt <= 700, `joué après ${next[0].at - handedAt} ms`)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('un combat perdu sur le tour de l’ennemi est signalé comme terminé', () => {
  const { engine } = game
  seeded(8, () => {
    const { run, ana } = solo()
    fight(run, ana, 'enemy')
    engine.playerOf(run, ana).hp = 1
    const battle = engine.combatOf(run, ana)
    battle.enemyAttack = 9999
    battle.enemy = { ...battle.enemy, attack: 9999 }
    let last = null
    for (let guard = 0; guard < 40 && engine.combatOf(run, ana); guard += 1) {
      const turns = ofType(advance(run, 4000), 'enemyTurn')
      if (turns.length) last = turns.at(-1)
      if (engine.combatOf(run, ana)?.actor === 'player') engine.endPlayerTurn(run, ana)
    }
    assert.equal(engine.combatOf(run, ana), null, 'le combat est fini')
    assert.equal(last?.over, true)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('le joueur peut passer l’annonce du combat : l’ennemi n’attend plus', () => {
  const { engine } = game
  seeded(9, () => {
    const { run, ana } = solo()
    assert.equal(engine.skipCombatIntro(run, ana).ok, false, 'pas de combat, rien à passer')

    fight(run, ana, 'enemy')
    advance(run, 100)
    assert.deepEqual(engine.skipCombatIntro(run, ana), { ok: true })
    assert.deepEqual(advance(run, 650), [], 'pas avant 650 ms')
    const turn = advance(run, 50)
    assert.deepEqual(turn.map((event) => [event.type, event.at]), [['enemyTurn', 800]], 'et pas 2,8 s plus tard')

    // passer l'annonce après coup ne change plus rien
    assert.deepEqual(engine.skipCombatIntro(run, ana), { ok: true })
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('le marchand ambulant repart cinq minutes après la dernière arrivée d’un joueur sur sa carte', () => {
  const { engine } = game
  seeded(10, () => {
    const first = duo()
    clearEnemies(first.run, first.mapId)
    placeMerchant(first.run, first.mapId)
    const run = engine.hydrateRun(saved(first.run)) // reprise de la partie : les deux arrivent sur la carte
    const { ana, bo, mapId } = first
    const minutes = (count) => count * 60_000
    const long = { slice: 1000 }

    assert.deepEqual(ofType(advance(run, minutes(4), long), 'merchantLeft'), [])
    engine.enterHub(run, bo, mapId)
    engine.startNextLevel(run, bo) // Bo revient du campement à la 4e minute : le marchand reste encore 5 minutes
    assert.deepEqual(ofType(advance(run, minutes(5) - 1000, long), 'merchantLeft'), [], 'toujours là à 8 min 59')
    assert.ok(merchantOn(run, mapId))

    const left = advance(run, 1000, long)
    assert.deepEqual(left, [{ type: 'merchantLeft', mapId, npcId: 'wm_test', npcName: 'Colporteur', at: minutes(9) }])
    assert.equal(merchantOn(run, mapId), null, 'il n’est plus sur la carte')
    assert.deepEqual(ofType(advance(run, minutes(6), long), 'merchantLeft'), [], 'il ne part qu’une fois')
    assert.equal(engine.playerOf(run, ana).mapId, mapId)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('sur une carte quittée par tous, le marchand ambulant attend le retour de quelqu’un', () => {
  const { engine, data } = game
  seeded(11, () => {
    const { run, ana, mapId } = solo()
    clearEnemies(run, mapId)
    placeMerchant(run, mapId)
    const resumed = engine.hydrateRun(saved(run))
    advance(resumed, 120_000, { slice: 1000 })
    takeExit(resumed, ana)
    assert.equal(engine.playerOf(resumed, ana).mapId, data.MAP_ORDER[1])
    clearEnemies(resumed, data.MAP_ORDER[1])

    const events = advance(resumed, 600_000, { slice: 1000 })
    assert.deepEqual(events.filter((event) => event.mapId === mapId), [])
    assert.ok(merchantOn(resumed, mapId), 'dix minutes plus tard, il est toujours au premier étage')
  })
})

test('le marchand ambulant fait un pas toutes les 1,5 s au plus, et s’arrête pendant un combat', () => {
  const { engine } = game
  seeded(12, () => {
    const { run, ana, mapId } = solo()
    const merchant = placeMerchant(run, mapId)
    let last = { x: merchant.x, y: merchant.y }
    const stepsAt = []
    advance(run, 30_000, {
      eachTick: () => {
        if (engine.combatOf(run, ana)) return
        if (merchant.x === last.x && merchant.y === last.y) return
        assert.equal(Math.abs(merchant.x - last.x) + Math.abs(merchant.y - last.y), 1, 'un pas à la fois')
        stepsAt.push(run.clock.t)
        last = { x: merchant.x, y: merchant.y }
      },
    })
    assert.ok(stepsAt.length >= 3, `le marchand se promène (${stepsAt.length} pas)`)
    assert.ok(stepsAt.every((at) => at % 1500 === 0), 'toujours sur le battement de 1,5 s')

    if (!engine.combatOf(run, ana)) fight(run, ana, 'player')
    const cell = { x: merchant.x, y: merchant.y }
    advance(run, 20_000)
    assert.deepEqual({ x: merchant.x, y: merchant.y }, cell, 'il ne bouge pas pendant que le seul joueur se bat')
  })
})

test('une campagne terminée ne bouge plus', () => {
  const { engine } = game
  seeded(13, () => {
    const { run } = solo()
    advance(run, 5000)
    run.gameOver = true
    const frozen = saved(run)
    assert.deepEqual(advance(run, 60_000, { slice: 1000 }), [])
    assert.deepEqual(saved(run), frozen, 'ni le monde ni l’horloge')
  })
})

test('un tic ne fait jamais avancer le monde de plus d’une seconde, et jamais en arrière', () => {
  const { engine } = game
  seeded(14, () => {
    const { run } = solo()
    assert.equal(run.clock.t, 0)
    engine.tickWorld(run, 3_600_000) // onglet endormi une heure
    assert.equal(run.clock.t, engine.WORLD_TIMING.maxTick)
    for (const odd of [-50, Number.NaN, undefined, null, 'abc', -Infinity]) {
      assert.deepEqual(engine.tickWorld(run, odd), [])
      assert.equal(run.clock.t, 1000, `tic de ${odd}`)
    }
    engine.tickWorld(run, 16.5)
    assert.equal(run.clock.t, 1016.5)
  })
})

test('recharger la partie remet les minuteurs à zéro, combat compris', () => {
  const { engine } = game
  seeded(15, () => {
    const { run, ana } = solo()
    advance(run, 3000)
    const resumed = engine.hydrateRun(saved(run))
    assert.equal(resumed.clock.t, 0)
    assert.deepEqual(advance(resumed, 3150), [], 'le prochain déplacement d’ennemi attend 3,2 s après la reprise')

    fight(resumed, ana, 'enemy')
    advance(resumed, 1000)
    const again = engine.hydrateRun(saved(resumed))
    assert.equal(engine.combatOf(again, ana).actor, 'enemy')
    assert.deepEqual(advance(again, 2800 + 600), [], 'l’annonce du combat rejoue à la reprise')
    assert.deepEqual(advance(again, 50).map((event) => event.type), ['enemyTurn'])
    assert.deepEqual(campaignProblems(engine, again), [])
  })
})

test('une sauvegarde d’avant le coop reçoit son horloge au chargement', () => {
  const { engine } = game
  for (const name of ['v1-combat-secret-zone', 'v1-camp-with-return', 'v1-loot-window', 'v1-level-up-window']) {
    seeded(16, () => {
      const run = engine.hydrateRun(fixture(name))
      assert.deepEqual(Object.keys(run.clock.combats), run.combats.map((combat) => combat.id))
      assert.equal(run.clock.t, 0)
      advance(run, 30_000)
      assert.equal(run.clock.t, 30_000)
      assert.deepEqual(campaignProblems(engine, run), [], name)
    })
  }
})

test('même graine, mêmes événements', () => {
  const { engine } = game
  const play = () =>
    seeded(17, () => {
      const { run, bo } = duo()
      takeExit(run, bo)
      const events = advance(run, 90_000)
      return { events, world: saved(run.world), players: saved(run.players) }
    })
  const first = play()
  assert.ok(first.events.length > 10)
  assert.deepEqual(play(), first)
  assert.equal(typeof engine.tickWorld, 'function')
})

for (const size of [1, 2, 4]) {
  test(`${size} joueur${size > 1 ? 's' : ''} automatique${size > 1 ? 's' : ''} pendant que l’horloge tourne : la campagne reste cohérente`, () => {
    const { engine } = game
    const seed = 500 + size
    seeded(seed, () => {
      const newCampaign = () => {
        const run = engine.createRun({ name: 'J1', classId: 'warrior', difficulty: 'normal' })
        for (const classId of ['mage', 'archer', 'druid'].slice(0, size - 1)) engine.addPlayer(run, { name: classId, classId })
        return run
      }
      const holder = { run: newCampaign() }
      let bots = botsFor(game, holder, seed)
      const seen = { enemyMoved: 0, combatStarted: 0, enemyTurn: 0, merchantLeft: 0 }

      for (let step = 0; step < 500; step += 1) {
        if (holder.run.gameOver) {
          holder.run = newCampaign()
          bots = botsFor(game, holder, seed + step)
        }
        for (const { pid, bot } of bots) {
          if (holder.run.gameOver) break
          const { action, result } = bot.step()
          assert.ok(!(typeof result === 'string' && result.startsWith('!')), `pas ${step}, ${pid}, ${action} : ${result}`)
        }
        if (holder.run.gameOver) continue
        // entre deux actions des joueurs, le temps passe (de 50 ms à 1,2 s)
        const run = holder.run
        const fightersBefore = new Set(run.combats.flatMap((combat) => combat.participants))
        for (const event of advance(run, 50 + ((step * 137) % 1150))) {
          seen[event.type] += 1
          if (event.type === 'combatStarted') assert.ok(!fightersBefore.has(event.pid), `${event.pid} était déjà en combat`)
        }
        assert.deepEqual(campaignProblems(engine, run), [], `après le temps du pas ${step}`)
        const inhabited = new Set(engine.playerList(run).filter((player) => !player.away).map((player) => player.mapId))
        assert.ok(Object.keys(run.clock.maps).every((mapId) => inhabited.has(mapId)), 'pas de minuteur pour une carte déserte')
        const ongoing = new Set(run.combats.map((combat) => combat.id))
        assert.ok(Object.keys(run.clock.combats).every((id) => ongoing.has(id)), 'pas de minuteur pour un combat fini')
        assert.deepEqual(campaignProblems(engine, engine.hydrateRun(saved(run))), [], 'la campagne reste enregistrable')
      }

      // les combats durent plus longtemps depuis le rééquilibrage, et le monde attend pendant ce temps :
      // seul, selon le tirage, les monstres rôdent de 7 à 30 fois en 500 pas (mesuré sur douze tirages)
      assert.ok(seen.enemyMoved > 4, `des ennemis ont rôdé (${seen.enemyMoved})`)
      assert.ok(seen.enemyTurn > 5, `des ennemis ont joué leur tour (${seen.enemyTurn})`)
    })
  })
}
