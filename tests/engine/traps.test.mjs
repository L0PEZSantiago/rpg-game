/**
 * Les pièges qui vivent : les jets de flammes (un cycle, une lueur d'avertissement, une brûlure pour
 * qui se tient dessus) et la herse (un mur qui s'abat derrière le joueur, puis se relève).
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

const game = useGame()

/** Ana sur la carte `mapId`, monstres écartés (pas de combat pendant qu'on marche). */
function heroOn(mapId) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  if (mapId !== data.MAP_ORDER[0]) engine.navigateToMap(run, 'p1', mapId)
  const state = run.world.maps[mapId]
  return { run, state, me: run.players.p1, map: engine.mapOf(run, mapId) }
}

function clearEnemies(state) {
  for (const enemy of state.enemies) {
    enemy.x = -50
    enemy.y = -50
  }
}

/** Première graine (à partir de `from`) dont la carte `mapId` porte un piège du type voulu. */
function seedWith(mapId, type, from = 1) {
  for (let seed = from; seed < from + 400; seed += 1) {
    if (seeded(seed, () => heroOn(mapId).state.traps.some((trap) => trap.type === type))) return seed
  }
  throw new Error(`aucune graine ne pose de piège ${type} sur ${mapId}`)
}

/** Fait avancer le monde par petits pas jusqu'à ce que `until()` soit vrai. */
function tickUntil(run, until, { step = 50, limit = 60000 } = {}) {
  const { engine } = game
  // un premier battement : l'état que lit l'écran (trap.phase) n'est à jour qu'une fois le monde en marche
  const events = [...engine.tickWorld(run, step)]
  for (let spent = step; spent < limit; spent += step) {
    if (until()) return events
    events.push(...engine.tickWorld(run, step))
  }
  assert.fail('le moment attendu n’est jamais arrivé')
}

const isCorridor = (data, map, tiles, x, y) => {
  const open = (dx, dy) => data.mapIsWalkable(map, x + dx, y + dy, tiles)
  return (open(1, 0) && open(-1, 0) && !open(0, 1) && !open(0, -1)) || (open(0, 1) && open(0, -1) && !open(1, 0) && !open(-1, 0))
}

test('pièges : posés sur du sol libre, jamais sur un portail, un PNJ, un coffre ou un monstre', () => {
  const { engine, data } = game
  const seen = { flame: 0, gate: 0, maps: 0, flameInCorridor: 0 }
  for (let seed = 1; seed <= 12; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      for (const mapId of data.MAP_ORDER) {
        if (mapId !== data.MAP_ORDER[0]) engine.navigateToMap(run, 'p1', mapId)
        const state = run.world.maps[mapId]
        const map = engine.mapOf(run, mapId)
        seen.maps += 1
        const taken = new Set()
        const claim = (cell, what) => {
          const key = `${cell.x},${cell.y}`
          assert.ok(data.mapIsWalkable(map, cell.x, cell.y, state.tiles), `${mapId} : ${what} sur du sol`)
          assert.ok(!taken.has(key), `${mapId} : ${what} seul sur sa case (${key})`)
          taken.add(key)
        }
        for (const entity of [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.resources, ...state.enemies].filter(Boolean)) {
          taken.add(`${entity.x},${entity.y}`)
        }
        const flames = state.traps.filter((trap) => trap.type === 'flame')
        const gates = state.traps.filter((trap) => trap.type === 'gate')
        assert.ok(flames.length <= 3 && gates.length <= 1, `${mapId} : ${flames.length} jets, ${gates.length} herses`)
        for (const trap of state.traps) claim(trap, `le piège ${trap.type}`)
        for (const trap of gates) claim(trap.gate, 'le mur de la herse')
        if (flames.length) {
          seen.flame += 1
          if (flames.every((trap) => isCorridor(data, map, state.tiles, trap.x, trap.y))) seen.flameInCorridor += 1
          // une file : des cases voisines, alignées
          const xs = new Set(flames.map((trap) => trap.x))
          const ys = new Set(flames.map((trap) => trap.y))
          assert.ok(xs.size === 1 || ys.size === 1, `${mapId} : les jets sont alignés`)
          for (const trap of flames) assert.ok(['idle', 'warn', 'fire'].includes(trap.phase) && Number.isFinite(trap.offset))
        }
        if (gates.length) seen.gate += 1
      }
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  const share = (count) => count / seen.maps
  assert.ok(share(seen.flame) > 0.35 && share(seen.flame) < 0.75, `des jets de flammes sur ${Math.round(share(seen.flame) * 100)} % des cartes`)
  assert.ok(share(seen.gate) > 0.08 && share(seen.gate) < 0.5, `une herse sur ${Math.round(share(seen.gate) * 100)} % des cartes`)
  assert.ok(seen.flameInCorridor > seen.flame * 0.5, `jets dans un couloir : ${seen.flameInCorridor} cartes sur ${seen.flame}`)
})

test('pièges : ni au tutoriel, ni dans les zones secrètes', () => {
  const { engine, data } = game
  for (let seed = 1; seed <= 20; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const dungeon = engine.generateProceduralSecretDungeon(run, 'p1')
      engine.navigateToMap(run, 'p1', dungeon)
      assert.equal(run.world.maps[dungeon].traps.some((trap) => trap.type !== 'spike'), false)
      engine.navigateToMap(run, 'p1', data.TUTORIAL_MAP_ID)
      assert.equal(run.world.maps[data.TUTORIAL_MAP_ID].traps.some((trap) => trap.type !== 'spike'), false)
    })
  }
})

test('jet de flammes : il rougeoie, brûle une seconde, s’éteint, et recommence', () => {
  const { engine, data } = game
  const mapId = data.MAP_ORDER[1]
  seeded(seedWith(mapId, 'flame'), () => {
    const { run, state } = heroOn(mapId)
    clearEnemies(state)
    const flames = state.traps.filter((trap) => trap.type === 'flame')
    const trap = flames[0]
    const { flameCycle, flameFire, flameWarn, flameStagger } = data.TRAP_TIMING
    // la formule du cycle
    assert.equal(data.flamePhaseAt(trap, trap.offset), 'fire')
    assert.equal(data.flamePhaseAt(trap, trap.offset + flameFire - 1), 'fire')
    assert.equal(data.flamePhaseAt(trap, trap.offset + flameFire), 'idle')
    assert.equal(data.flamePhaseAt(trap, trap.offset + flameCycle - flameWarn), 'warn')
    assert.equal(data.flamePhaseAt(trap, trap.offset + flameCycle), 'fire')
    assert.equal(data.flamePhaseAt(trap, trap.offset - 1), 'warn')
    // les voisines s'allument l'une après l'autre
    flames.forEach((other, index) => assert.equal(other.offset - trap.offset, index * flameStagger))
    // le monde le fait vivre : l'écran lit trap.phase
    tickUntil(run, () => trap.phase === 'idle')
    const order = []
    let last = trap.phase
    let spent = 0
    const lengths = { idle: 0, warn: 0, fire: 0 }
    while (spent < flameCycle * 2) {
      engine.tickWorld(run, 50)
      spent += 50
      lengths[trap.phase] += 50
      if (trap.phase !== last) {
        order.push(trap.phase)
        last = trap.phase
      }
    }
    assert.deepEqual(order.slice(0, 3), ['warn', 'fire', 'idle'])
    assert.ok(Math.abs(lengths.fire - flameFire * 2) <= 100, `il brûle ${lengths.fire} ms sur deux cycles`)
    assert.ok(Math.abs(lengths.warn - flameWarn * 2) <= 100, `il rougeoie ${lengths.warn} ms sur deux cycles`)
  })
})

test('jet de flammes : on se brûle en marchant dessus quand il crache, pas quand il est éteint', () => {
  const { engine, data } = game
  const mapId = data.MAP_ORDER[1]
  seeded(seedWith(mapId, 'flame'), () => {
    const { run, state, me, map } = heroOn(mapId)
    clearEnemies(state)
    const trap = state.traps.find((entry) => entry.type === 'flame')
    const side = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: trap.x + dx, y: trap.y + dy, dx: -dx, dy: -dy }))
      .find((cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles) && !state.traps.some((other) => other.x === cell.x && other.y === cell.y))
    assert.ok(side, 'une case libre à côté du jet')
    engine.syncVitals(run, 'p1', true)
    const full = me.hp
    // éteint : on passe sans mal
    tickUntil(run, () => trap.phase === 'idle')
    me.position = { x: side.x, y: side.y }
    let moved = engine.attemptMove(run, 'p1', side.dx, side.dy)
    assert.equal(moved.ok, true)
    assert.equal(moved.trapEvent, null)
    assert.equal(me.hp, full)
    // on y reste : quand il s'allume, il brûle celui qui se tient dessus
    const events = tickUntil(run, () => trap.phase === 'fire')
    const hit = events.find((event) => event.type === 'trapHit')
    assert.ok(hit, 'le monde annonce la brûlure')
    assert.deepEqual([hit.pid, hit.mapId, hit.trap.type, hit.trap.x, hit.trap.y], ['p1', mapId, 'flame', trap.x, trap.y])
    const burn = Math.max(1, Math.floor(engine.derivedStats(run, 'p1').maxHp * data.TRAP_TYPES.flame.damagePercent))
    assert.equal(hit.trap.hpLost, burn)
    assert.equal(me.hp, full - burn)
    assert.ok(me.eventLog.some((line) => /Jet de flammes/.test(line)))
    // une seule brûlure par jet, même en restant dessus
    engine.tickWorld(run, 300)
    assert.equal(me.hp, full - burn)
    // marcher dessus pendant qu'il crache : brûlé sur-le-champ
    me.position = { x: side.x, y: side.y }
    moved = engine.attemptMove(run, 'p1', side.dx, side.dy)
    assert.equal(moved.trapEvent?.type, 'flame')
    assert.equal(moved.trapEvent.hpLost, burn)
    assert.equal(me.hp, full - burn * 2)
    // il ne tue pas : le dernier point de vie reste
    me.hp = 3
    me.position = { x: side.x, y: side.y }
    engine.attemptMove(run, 'p1', side.dx, side.dy)
    assert.equal(me.hp, 1)
    // et il ne s'épuise pas
    assert.equal(trap.triggered, false)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('jet de flammes : il épargne celui qui se bat', () => {
  const { engine, data } = game
  const mapId = data.MAP_ORDER[1]
  seeded(seedWith(mapId, 'flame'), () => {
    const { run, state, me } = heroOn(mapId)
    const trap = state.traps.find((entry) => entry.type === 'flame')
    clearEnemies(state)
    tickUntil(run, () => trap.phase === 'idle')
    engine.syncVitals(run, 'p1', true)
    me.position = { x: trap.x, y: trap.y }
    const enemy = state.enemies.find((entry) => !entry.isBoss)
    enemy.x = trap.x
    enemy.y = trap.y - 1
    engine.startCombat(run, 'p1', enemy)
    assert.ok(engine.combatOf(run, 'p1'))
    const hp = me.hp
    // le temps d'un cycle entier, sans laisser le monstre jouer (il n'en a pas le temps : annonce du combat)
    let burnt = false
    for (let spent = 0; spent < 2600; spent += 50) burnt ||= engine.tickWorld(run, 50).some((event) => event.type === 'trapHit')
    assert.equal(burnt, false)
    assert.equal(me.hp, hp)
  })
})

/** Une carte avec une herse, Ana posée sur la case du mur, prête à marcher sur la dalle. */
function atGate(seedFrom = 1) {
  const { data } = game
  const mapId = data.MAP_ORDER[1]
  const seed = seedWith(mapId, 'gate', seedFrom)
  return { seed, mapId }
}

function gateSetup(mapId) {
  const { data } = game
  const { run, state, me, map } = heroOn(mapId)
  clearEnemies(state)
  const trap = state.traps.find((entry) => entry.type === 'gate')
  me.position = { x: trap.gate.x, y: trap.gate.y }
  const step = { dx: trap.x - trap.gate.x, dy: trap.y - trap.gate.y }
  return { run, state, me, map, trap, step, tileAt: (cell) => state.tiles[cell.y][cell.x], GATE: data.GATE_TILE }
}

test('herse : dans un couloir, la dalle juste après le passage en venant du départ, là où elle force à avancer', () => {
  const { engine, data } = game
  let checked = 0
  for (const mapId of data.MAP_ORDER) {
    for (let seed = 1; seed <= 25; seed += 1) {
      seeded(seed, () => {
        const { run, state, map } = heroOn(mapId)
        const trap = state.traps.find((entry) => entry.type === 'gate')
        if (!trap) return
        checked += 1
        assert.equal(Math.abs(trap.x - trap.gate.x) + Math.abs(trap.y - trap.gate.y), 1, 'dalle et mur voisins')
        assert.ok(isCorridor(data, map, state.tiles, trap.gate.x, trap.gate.y), `${mapId} : le mur tombe dans un couloir`)
        const from = walkSteps(game, run, mapId, state.start)
        const gateSteps = from.get(`${trap.gate.x},${trap.gate.y}`)
        const plateSteps = from.get(`${trap.x},${trap.y}`)
        assert.ok(gateSteps >= 3, 'pas au pied du départ')
        assert.equal(plateSteps, gateSteps + 1, 'la dalle est du côté qui s’éloigne du départ')
        // mur abattu : revenir au départ depuis la dalle demande un long détour, ou n'est plus possible
        const row = state.tiles[trap.gate.y]
        state.tiles[trap.gate.y] = row.substring(0, trap.gate.x) + data.GATE_TILE + row.substring(trap.gate.x + 1)
        const back = walkSteps(game, run, mapId, state.start).get(`${trap.x},${trap.y}`)
        assert.ok(back === undefined || back - plateSteps >= 6, `${mapId} : détour de ${back - plateSteps} pas`)
      })
    }
  }
  assert.ok(checked >= 20, `assez de herses vues (${checked})`)
})

test('herse : en marchant sur la dalle, le mur s’abat derrière ; on ne recule plus, les monstres non plus', () => {
  const { engine } = game
  const { seed, mapId } = atGate()
  seeded(seed, () => {
    const { run, state, me, map, trap, step, tileAt, GATE } = gateSetup(mapId)
    assert.equal(tileAt(trap.gate), '.')
    const moved = engine.attemptMove(run, 'p1', step.dx, step.dy)
    assert.equal(moved.ok, true)
    assert.deepEqual([moved.trapEvent.type, moved.trapEvent.x, moved.trapEvent.y, moved.trapEvent.hpLost], ['gate', trap.gate.x, trap.gate.y, 0])
    assert.equal(tileAt(trap.gate), GATE)
    assert.equal(trap.closed, true)
    assert.equal(game.data.mapIsWalkable(map, trap.gate.x, trap.gate.y, state.tiles), false)
    assert.ok(me.eventLog.some((line) => /Herse/.test(line)))
    // on ne recule pas
    const back = engine.attemptMove(run, 'p1', -step.dx, -step.dy)
    assert.equal(back.ok, false)
    assert.deepEqual(me.position, { x: trap.x, y: trap.y })
    // un monstre ne passe pas non plus par là, ni ne s'arrête sur la dalle
    assert.equal(engine.isCellFreeForEnemy(run, mapId, trap.gate.x, trap.gate.y), false)
    me.position = { x: -5, y: -5 }
    assert.equal(engine.isCellFreeForEnemy(run, mapId, trap.x, trap.y), false)
    assert.deepEqual(campaignProblems(engine, { ...run, players: { ...run.players, p1: { ...me, position: { x: trap.x, y: trap.y } } } }), [])
  })
})

test('herse : le mur tremble puis se relève au bout de son temps, et ne retombe plus', () => {
  const { engine, data } = game
  const { seed, mapId } = atGate()
  seeded(seed, () => {
    const { run, me, trap, step, tileAt, GATE } = gateSetup(mapId)
    engine.attemptMove(run, 'p1', step.dx, step.dy)
    const { gateClosed, gateWarning } = data.TRAP_TIMING
    let spent = 0
    const tick = (ms) => {
      const events = []
      for (let done = 0; done < ms; done += 250) events.push(...engine.tickWorld(run, 250))
      spent += ms
      return events
    }
    tick(gateClosed - gateWarning - 1000)
    assert.equal(tileAt(trap.gate), GATE)
    assert.ok(!trap.opening, 'pas encore de tremblement')
    tick(1500)
    assert.equal(trap.opening, true, 'il tremble avant de se relever')
    assert.equal(tileAt(trap.gate), GATE)
    const events = tick(gateWarning)
    const opened = events.find((event) => event.type === 'gateOpened')
    assert.deepEqual([opened?.mapId, opened?.x, opened?.y], [mapId, trap.gate.x, trap.gate.y])
    assert.equal(tileAt(trap.gate), '.')
    assert.equal(trap.closed, false)
    assert.equal(trap.opening, undefined)
    assert.ok(spent <= gateClosed + 1000)
    assert.ok(me.eventLog.some((line) => /se relève/.test(line)))
    // on repasse, dans les deux sens : le piège a servi
    assert.equal(engine.attemptMove(run, 'p1', -step.dx, -step.dy).ok, true)
    const again = engine.attemptMove(run, 'p1', step.dx, step.dy)
    assert.equal(again.ok, true)
    assert.equal(again.trapEvent, null)
    assert.equal(tileAt(trap.gate), '.')
  })
})

test('herse : elle ne se déclenche qu’en venant du passage, et attend qu’il soit libre', () => {
  const { engine } = game
  const { seed, mapId } = atGate()
  seeded(seed, () => {
    const { run, state, me, map, trap, step, tileAt, GATE } = gateSetup(mapId)
    // arriver sur la dalle par l'autre côté (on revient sur ses pas) : rien
    const beyond = { x: trap.x + step.dx, y: trap.y + step.dy }
    if (game.data.mapIsWalkable(map, beyond.x, beyond.y, state.tiles)) {
      me.position = beyond
      const moved = engine.attemptMove(run, 'p1', -step.dx, -step.dy)
      assert.equal(moved.ok, true)
      assert.equal(moved.trapEvent, null)
      assert.equal(tileAt(trap.gate), '.')
      assert.equal(trap.triggered, false, 'le piège reste armé')
    }
    // un allié suit de près et se tient encore dans le passage : le mur attend
    const bo = engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    clearEnemies(state)
    bo.mapId = mapId
    bo.position = { x: trap.gate.x, y: trap.gate.y }
    me.position = { x: trap.gate.x, y: trap.gate.y }
    let moved = engine.attemptMove(run, 'p1', step.dx, step.dy)
    assert.equal(moved.ok, true)
    assert.equal(moved.trapEvent, null)
    assert.equal(tileAt(trap.gate), '.')
    // Bo passe à son tour : c'est derrière lui que le mur tombe
    me.position = { x: beyond.x, y: beyond.y }
    moved = engine.attemptMove(run, bo.id, step.dx, step.dy)
    assert.equal(moved.trapEvent?.type, 'gate')
    assert.equal(tileAt(trap.gate), GATE)
    assert.ok(me.eventLog.some((line) => /mur de pierre s’abat derrière Bo/.test(line)), 'Ana le lit dans son journal')
  })
})

test('herse : enregistrée mur abattu, la campagne se recharge et le mur se relève quand même', () => {
  const { engine, data } = game
  const { seed, mapId } = atGate()
  seeded(seed, () => {
    const { run, trap, step, GATE } = gateSetup(mapId)
    engine.attemptMove(run, 'p1', step.dx, step.dy)
    const back = engine.hydrateRun(saved(run))
    assert.deepEqual(engine.runProblems(saved(run)), [], 'la sauvegarde est tenue pour saine')
    const state = back.world.maps[mapId]
    const kept = state.traps.find((entry) => entry.id === trap.id)
    assert.equal(kept.closed, true)
    assert.equal(state.tiles[trap.gate.y][trap.gate.x], GATE)
    assert.deepEqual(campaignProblems(engine, back), [])
    // l'horloge est repartie de zéro : le mur fait un tour complet, puis se relève
    let opened = false
    for (let spent = 0; spent <= data.TRAP_TIMING.gateClosed + 500 && !opened; spent += 250) {
      opened = engine.tickWorld(back, 250).some((event) => event.type === 'gateOpened')
    }
    assert.equal(opened, true)
    assert.equal(state.tiles[trap.gate.y][trap.gate.x], '.')
  })
})
