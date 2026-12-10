/**
 * Règles d'étage du second lot : la brume qui se referme (une zone claire qui rétrécit autour du boss),
 * les monstres furtifs et leur embuscade, le sol plus piégé, le sac d'événements (on les voit tous
 * avant d'en revoir un), et le coffre d'une cache qu'on retrouve grâce à ce que dit le levier.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const far = (cell, storm) => Math.hypot(cell.x - storm.cx, cell.y - storm.cy)
const floorOf = (tiles) => tiles.flatMap((row, y) => [...row].map((tile, x) => (tile === '.' ? { x, y } : null)).filter(Boolean))

/** Une campagne de `players` personnages arrivés sur la carte `index` du parcours. */
function groupOn(index, players = 1) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let n = 1; n < players; n += 1) engine.addPlayer(run, { name: `Ami ${n + 1}`, classId: ['mage', 'archer', 'druid'][n - 1] })
  const mapId = data.MAP_ORDER[index]
  if (index > 0) for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  return { run, mapId, state: run.world.maps[mapId], me: run.players.p1 }
}

/**
 * Lance `body` sur une carte qui a tiré `modifier` à sa création (première graine qui convient à partir
 * de `from`), ramenée à cette seule règle : pas d'événement, pas de piège, les monstres de base écartés.
 */
function withFloor(modifier, body, { index = 3, players = 1, from = 1, keep = false } = {}) {
  for (let seed = from; seed < from + 400; seed += 1) {
    const done = seeded(seed, () => {
      const found = groupOn(index, players)
      if (!found.state.modifiers.includes(modifier)) return false
      if (!keep) {
        found.state.modifiers = [modifier]
        found.state.event = null
        found.state.traps = []
        for (const enemy of found.state.enemies) {
          if (!enemy.isBoss) enemy.alive = false
          // (un étage qui avait aussi tiré « monstres furtifs » : cette règle-là est mesurée ailleurs)
          if (modifier !== 'stalkers') delete enemy.stealth
        }
      }
      try {
        body({ ...found, seed })
      } catch (error) {
        // (un étage dont le plan ne se prête pas à la mesure : le suivant)
        if (error instanceof NoPair) return false
        throw error
      }
      return true
    })
    if (done) return
  }
  assert.fail(`aucune graine ne donne « ${modifier} »`)
}

/** L'étage tiré n'offre pas les deux cases qu'il faut à la mesure : `withFloor` essaie la graine suivante. */
class NoPair extends Error {}

/** Deux cases de sol voisines qui remplissent `wanted(a, b)`, sans portail, coffre ni boss dessus ou à côté. */
function pairOf(run, mapId, wanted) {
  const { engine } = game
  const state = run.world.maps[mapId]
  const busy = new Set([state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.resources, ...(state.cacheLevers ?? [])].filter(Boolean).map((entry) => `${entry.x},${entry.y}`))
  const calm = (cell) => state.tiles[cell.y]?.[cell.x] === '.' && !busy.has(`${cell.x},${cell.y}`) &&
    !state.enemies.some((enemy) => enemy.alive && Math.abs(enemy.x - cell.x) + Math.abs(enemy.y - cell.y) <= 1) && !engine.enemyAtPosition(run, cell.x, cell.y, mapId)
  for (const a of floorOf(state.tiles)) {
    if (!calm(a)) continue
    for (const [dx, dy] of AROUND) {
      const b = { x: a.x + dx, y: a.y + dy }
      if (calm(b) && wanted(a, b)) return { a, b, dx, dy }
    }
  }
  throw new NoPair('pas de paire de cases qui convienne')
}

/** `pid` fait `count` pas en allant et venant entre deux cases calmes de la zone claire. */
function pace(run, mapId, pid, count) {
  const { engine } = game
  const storm = run.world.maps[mapId].storm
  const { a, dx, dy } = pairOf(run, mapId, (a, b) => far(a, storm) < storm.radius - count / 6 - 2 && far(b, storm) < storm.radius - count / 6 - 2)
  run.players[pid].position = { ...a }
  for (let n = 0; n < count; n += 1) assert.equal(engine.attemptMove(run, pid, n % 2 ? -dx : dx, n % 2 ? -dy : dy).ok, true)
}

test('brume qui se referme : une zone claire autour du boss, qui couvre tout au départ ; un étage moins peuplé', () => {
  const { engine, data } = game
  const rules = engine.FLOOR_RULES
  assert.deepEqual([rules.stormGrace, rules.stormEvery, rules.stormMinRadius, rules.stormStepDamage, rules.stormFewerMonsters], [4, 6, 3, 0.04, 0.4])
  assert.equal(engine.FLOOR_MODIFIERS.thick_mist.name, 'Brume qui se referme')
  const crowd = { with: [], without: [] }
  for (let seed = 1; seed <= 120; seed += 1) {
    seeded(seed, () => {
      const { run, mapId, state } = groupOn(3)
      const basics = state.enemies.filter((enemy) => !enemy.isBoss && !enemy.elite).length
      const view = engine.floorStormOf(run, mapId)
      if (!state.modifiers.includes('thick_mist')) {
        crowd.without.push(basics)
        assert.equal(state.storm, undefined, `graine ${seed} : pas de zone sans brume`)
        assert.equal(view, null)
        return
      }
      crowd.with.push(basics)
      const { storm } = state
      const boss = state.enemies.find((enemy) => enemy.isBoss)
      assert.deepEqual([storm.cx, storm.cy], [boss.x, boss.y], `graine ${seed} : centrée sur le boss`)
      const reach = Math.max(...floorOf(state.tiles).map((cell) => far(cell, storm)))
      assert.equal(storm.start, Math.ceil(reach) + 4, `graine ${seed} : tout le sol, et quatre cases de marge`)
      assert.deepEqual([storm.radius, storm.steps], [storm.start, 0])
      assert.deepEqual(view, { cx: boss.x, cy: boss.y, radius: storm.start, start: storm.start, min: 3, active: true })
      assert.ok(basics >= 2, `graine ${seed} : il reste des monstres (${basics})`)
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length
  assert.ok(crowd.with.length >= 12, `assez d’étages de brume vus (${crowd.with.length})`)
  assert.ok(mean(crowd.with) < mean(crowd.without) * 0.78, `moins de monstres dans la brume (${mean(crowd.with).toFixed(1)} contre ${mean(crowd.without).toFixed(1)})`)
  assert.ok(mean(crowd.with) > mean(crowd.without) * 0.45, 'mais il en reste')
  // la première carte n'en a jamais : c'est une règle difficile
  assert.equal(engine.FLOOR_MODIFIERS.thick_mist.hard, true)
  assert.ok(data.MAP_ORDER.length > 3)
})

test('elle se referme d’un cran tous les six pas du groupe, jusqu’à l’antre du boss', () => {
  const { engine } = game
  withFloor('thick_mist', ({ run, mapId, state, me }) => {
    const { storm } = state
    const start = storm.start
    pace(run, mapId, 'p1', 5)
    assert.deepEqual([storm.steps, storm.radius], [5, start], 'cinq pas : rien encore')
    pace(run, mapId, 'p1', 1)
    assert.equal(storm.radius, start - 1, 'six pas : un cran')
    pace(run, mapId, 'p1', 6)
    assert.equal(storm.radius, start - 2)
    assert.equal(engine.floorStormOf(run, mapId).radius, start - 2)
    assert.ok(!me.eventLog.some((line) => /brume s’est refermée/.test(line)))
    // jusqu'à trois cases de rayon, pas moins
    storm.steps = 6 * (start - 3) - 1
    storm.radius = 4
    const near = pairOf(run, mapId, (a, b) => far(a, storm) < 2.5 && far(b, storm) < 2.5)
    me.position = { ...near.a }
    assert.equal(engine.attemptMove(run, 'p1', near.dx, near.dy).ok, true)
    assert.equal(storm.radius, 3)
    assert.match(me.eventLog.join(' '), /La brume s’est refermée : il ne reste que l’antre du boss/)
    for (let n = 0; n < 14; n += 1) engine.attemptMove(run, 'p1', n % 2 ? near.dx : -near.dx, n % 2 ? near.dy : -near.dy)
    assert.equal(storm.radius, 3, 'jamais moins de trois cases')
    assert.equal(me.eventLog.filter((line) => /La brume s’est refermée/.test(line)).length, 1, 'dit une seule fois')
  })
  // à deux : les pas de chacun comptent
  withFloor('thick_mist', ({ run, mapId, state }) => {
    const start = state.storm.start
    pace(run, mapId, 'p1', 3)
    assert.equal(state.storm.radius, start)
    pace(run, mapId, 'p2', 3)
    assert.equal(state.storm.radius, start - 1, 'trois pas chacun : un cran')
  }, { players: 2 })
})

test('dans la brume : chaque pas ronge 4 % des points de vie ; on n’y voit qu’à un pas', () => {
  const { engine } = game
  withFloor('thick_mist', ({ run, mapId, state, me }) => {
    const { storm } = state
    // la zone claire réduite à l'antre du boss : presque tout l'étage est dans la brume
    storm.steps = 6 * (storm.start - 3)
    storm.radius = 3
    const out = pairOf(run, mapId, (a, b) => far(a, storm) > 5 && far(b, storm) > 5)
    me.position = { ...out.a }
    engine.syncVitals(run, 'p1', true)
    const full = me.hp
    const bite = Math.max(1, Math.floor(engine.derivedStats(run, 'p1').maxHp * 0.04))
    state.discovered = []
    assert.equal(engine.attemptMove(run, 'p1', out.dx, out.dy).ok, true)
    assert.equal(me.hp, full - bite, `un pas dans la brume : −${bite}`)
    assert.ok(state.discovered.length <= 9, `on n’y voit qu’à un pas (${state.discovered.length} cases)`)
    engine.attemptMove(run, 'p1', -out.dx, -out.dy)
    assert.equal(me.hp, full - 2 * bite)
    assert.ok(!me.dead)

    // on est prévenu en y entrant, pas à chaque pas ; dans la zone claire, rien ne ronge
    storm.radius = 6
    storm.steps = 6 * (storm.start - 6)
    const edge = pairOf(run, mapId, (a, b) => far(a, storm) <= 5.9 && far(b, storm) > 6.1)
    me.position = { ...edge.a }
    engine.syncVitals(run, 'p1', true)
    me.eventLog.length = 0
    const before = me.hp
    state.storm.steps = 6 * (storm.start - 6)
    assert.equal(engine.attemptMove(run, 'p1', edge.dx, edge.dy).ok, true)
    assert.equal(me.hp, before - bite)
    assert.equal(me.eventLog.filter((line) => /Tu es dans la brume/.test(line)).length, 1, 'prévenu en entrant')
    const deeper = AROUND.map(([dx, dy]) => ({ dx, dy, x: me.position.x + dx, y: me.position.y + dy })).find((cell) => state.tiles[cell.y]?.[cell.x] === '.' && far(cell, storm) > storm.radius + 0.2 && ![state.exit, state.secretPortal, state.backPortal, state.campPortal].some((portal) => portal && portal.x === cell.x && portal.y === cell.y) && !(cell.x === edge.a.x && cell.y === edge.a.y))
    if (deeper) {
      engine.attemptMove(run, 'p1', deeper.dx, deeper.dy)
      assert.equal(me.eventLog.filter((line) => /Tu es dans la brume/.test(line)).length, 1, 'pas redit à chaque pas')
    }
    const clear = pairOf(run, mapId, (a, b) => far(a, storm) < 5 && far(b, storm) < 5)
    me.position = { ...clear.a }
    const safe = me.hp
    engine.attemptMove(run, 'p1', clear.dx, clear.dy)
    assert.equal(me.hp, safe, 'dans la zone claire, rien ne ronge')

    // un monstre qui se tient dans la brume ne se voit qu'à un pas ; dans la zone claire, de loin
    const map = engine.mapOf(run, mapId)
    state.discovered = []
    for (let y = 0; y < map.height; y += 1) for (let x = 0; x < map.width; x += 1) state.discovered.push(`${x},${y}`)
    const enemy = state.enemies.find((entry) => !entry.isBoss)
    enemy.alive = true
    me.position = { ...out.a }
    Object.assign(enemy, { x: out.a.x + out.dx, y: out.a.y + out.dy })
    assert.equal(engine.enemyInSight(run, 'p1', enemy), true, 'à un pas')
    me.position = { ...clear.a }
    assert.equal(engine.enemyInSight(run, 'p1', enemy), false, 'de loin, dans la brume : on ne le voit pas')
    Object.assign(enemy, { x: clear.b.x, y: clear.b.y })
    me.position = { ...out.a }
    assert.equal(engine.enemyInSight(run, 'p1', enemy), true, 'dans la zone claire : on le voit de loin')
    enemy.alive = false
  })
})

test('le boss vaincu, la brume se dissipe ; la sauvegarde garde la zone ; une ancienne brume épaisse reçoit la sienne', () => {
  const { engine } = game
  withFloor('thick_mist', ({ run, mapId, state, me }) => {
    const { storm } = state
    pace(run, mapId, 'p1', 12)
    const loaded = engine.hydrateRun(saved(run))
    assert.deepEqual(loaded.world.maps[mapId].storm, storm)
    assert.deepEqual(engine.floorStormOf(loaded, mapId), engine.floorStormOf(run, mapId))

    // une sauvegarde d'avant : la règle sans zone → une zone neuve autour d'un boss en vie
    const old = saved(run)
    delete old.world.maps[mapId].storm
    const fresh = engine.hydrateRun(old).world.maps[mapId]
    const boss = fresh.enemies.find((enemy) => enemy.isBoss && enemy.alive)
    assert.deepEqual([fresh.storm.cx, fresh.storm.cy, fresh.storm.steps], [boss.x, boss.y, 0])
    assert.equal(fresh.storm.radius, fresh.storm.start)
    // une zone abîmée est refaite
    const odd = saved(run)
    odd.world.maps[mapId].storm.radius = 'loin'
    assert.equal(engine.hydrateRun(odd).world.maps[mapId].storm.steps, 0)
    // plus de boss en vie : plus de brume
    const done = saved(run)
    for (const enemy of done.world.maps[mapId].enemies) if (enemy.isBoss) enemy.alive = false
    delete done.world.maps[mapId].storm
    const cleared = engine.hydrateRun(done).world.maps[mapId]
    assert.deepEqual([cleared.modifiers.includes('thick_mist'), cleared.storm], [false, undefined])

    // le boss tombe : plus rien ne ronge, la zone ne bouge plus
    storm.steps = 6 * (storm.start - 3)
    storm.radius = 3
    state.bossDefeated = true
    assert.equal(engine.floorStormOf(run, mapId).active, false)
    const out = pairOf(run, mapId, (a, b) => far(a, storm) > 5 && far(b, storm) > 5)
    me.position = { ...out.a }
    engine.syncVitals(run, 'p1', true)
    const hp = me.hp
    const steps = storm.steps
    state.discovered = []
    engine.attemptMove(run, 'p1', out.dx, out.dy)
    assert.deepEqual([me.hp, storm.steps], [hp, steps], 'ni dégâts ni rétrécissement')
    assert.ok(state.discovered.length > 9, 'et l’on revoit normalement')
  })
})

test('à plusieurs : la zone couvre toutes les parties de la carte, et les parties ajoutées sont moins peuplées', () => {
  const { engine, data } = game
  let seen = 0
  for (let from = 1; from < 200 && seen < 4; ) {
    let used = from
    withFloor('thick_mist', ({ run, mapId, state, seed }) => {
      used = seed
      seen += 1
      const { storm } = state
      const width = state.width
      assert.equal(width, 32, 'deux parties à deux')
      const reach = Math.max(...floorOf(state.tiles).map((cell) => far(cell, storm)))
      assert.equal(storm.start, Math.ceil(reach) + 4, `graine ${seed} : la zone couvre les deux parties`)
      assert.equal(storm.radius, storm.start)
      // la deuxième partie : six dixièmes de ses monstres habituels, un au moins
      const usual = Math.min(6, Math.max(2, data.MAPS[mapId].enemies.length))
      const second = state.enemies.filter((enemy) => !enemy.isBoss && !enemy.elite && enemy.x >= 16).length
      assert.equal(second, Math.max(1, Math.round(usual * 0.6)), `graine ${seed} : monstres de la deuxième partie`)
      // un troisième joueur arrive : la carte grandit, la zone aussi
      const before = storm.start
      engine.addPlayer(run, { name: 'Cy', classId: 'archer', join: 'p1' })
      assert.equal(state.width, 48)
      const wider = Math.max(...floorOf(state.tiles).map((cell) => far(cell, storm)))
      assert.ok(storm.start >= Math.ceil(wider) + 4 && storm.start >= before, `graine ${seed} : la zone a grandi avec la carte`)
      assert.ok(floorOf(state.tiles).every((cell) => far(cell, storm) <= storm.radius), 'personne n’arrive dans la brume')
      assert.deepEqual(campaignProblems(engine, run), [])
    }, { players: 2, from, keep: true })
    from = used + 1
  }
  assert.ok(seen >= 3)
})

test('monstres furtifs : la moitié des monstres de base, deux au moins, jamais le boss ; ils frappent les premiers', () => {
  const { engine } = game
  assert.deepEqual([engine.FLOOR_RULES.stalkerShare, engine.FLOOR_MODIFIERS.stalkers.hard], [0.5, true])
  let floors = 0
  for (let seed = 1; seed <= 200 && floors < 12; seed += 1) {
    seeded(seed, () => {
      const { state } = groupOn(4)
      // (sans la brume, qui retire des monstres après coup)
      if (!state.modifiers.includes('stalkers') || state.modifiers.includes('thick_mist')) return
      floors += 1
      // (les dormeurs d'une zone à obstacles sont posés après coup, endormis sur leur trésor)
      const basics = state.enemies.filter((enemy) => !enemy.isBoss && !enemy.elite && !enemy.wave && !enemy.zone)
      const hidden = basics.filter((enemy) => enemy.stealth).length
      assert.equal(hidden, Math.min(basics.length, Math.max(2, Math.ceil(basics.length * 0.5))), `graine ${seed} : ${hidden} furtifs sur ${basics.length}`)
      assert.ok(state.enemies.filter((enemy) => enemy.isBoss).every((enemy) => !enemy.stealth), 'le boss ne se cache pas')
      assert.ok(basics.every((enemy) => !(enemy.stealth && (enemy.asleep || enemy.jailer))), 'un furtif ne dort pas et ne garde personne')
    })
  }
  assert.ok(floors >= 8, `assez d’étages vus (${floors})`)
  for (let seed = 1; seed <= 12; seed += 1) {
    seeded(seed, () => {
      const { state } = groupOn(4)
      if (!state.modifiers.includes('stalkers')) assert.ok(state.enemies.every((enemy) => !enemy.stealth), 'pas de furtif sans la règle')
    })
  }

  // l'embuscade (sur plusieurs graines : sans elle, c'est la vitesse qui déciderait, parfois pour le joueur)
  for (const [torch, seed] of [[0, 9], [0, 10], [0, 11], [0, 12], [0, 13], [0, 14], [0, 15], [0, 16], [0, 17], [0, 18], [5, 9]]) {
    seeded(seed, () => {
      const { run, state, me } = groupOn(4)
      state.modifiers = ['stalkers']
      delete state.storm
      state.event = null
      const enemy = state.enemies.find((entry) => !entry.isBoss)
      Object.assign(enemy, { stealth: true, asleep: false, elite: false })
      me.visionBoostSteps = torch
      engine.syncVitals(run, 'p1', true)
      engine.startCombat(run, 'p1', enemy)
      const battle = engine.combatOf(run, 'p1')
      assert.ok(battle)
      assert.equal(enemy.stealth, false, 'une fois le combat engagé, il ne se cache plus')
      if (torch) {
        assert.match(me.eventLog.join(' '), /Ta torche trahit/)
        assert.ok(!/Embuscade/.test(me.eventLog.join(' ')))
      } else {
        assert.equal(battle.actor, 'enemy', 'sans torche : il frappe le premier')
        assert.match(me.eventLog.join(' '), /Embuscade ! .* surgit de l’ombre et frappe le premier/)
      }
    })
  }
  // un monstre ordinaire ne tend pas d'embuscade : c'est la vitesse qui décide, comme avant
  let first = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    seeded(seed, () => {
      const { run, state } = groupOn(1)
      const enemy = state.enemies.find((entry) => !entry.isBoss)
      delete enemy.stealth
      delete enemy.asleep
      engine.startCombat(run, 'p1', enemy)
      if (engine.combatOf(run, 'p1').actor === 'player') first += 1
    })
  }
  assert.ok(first >= 8, `le joueur commence parfois face à un monstre ordinaire (${first}/40)`)
})

test('sol piégé : deux rangées de jets de flammes et quatre grappes de chausse-trapes', () => {
  const { engine } = game
  assert.deepEqual([engine.FLOOR_RULES.trappedSpikeGroups, engine.FLOOR_RULES.trappedFlameSets], [4, 2])
  const spikes = { trapped: [], plain: [] }
  let twoRows = 0
  let floors = 0
  for (let seed = 1; seed <= 160; seed += 1) {
    seeded(seed, () => {
      const { state } = groupOn(2)
      const count = state.traps.filter((trap) => trap.type === 'spike').length
      if (!state.modifiers.includes('trapped')) {
        spikes.plain.push(count)
        return
      }
      floors += 1
      spikes.trapped.push(count)
      const rows = new Set(state.traps.filter((trap) => trap.type === 'flame').map((trap) => trap.id.replace(/_\d+$/, '')))
      if (rows.size >= 2) twoRows += 1
      assert.ok(rows.size >= 1 && state.traps.some((trap) => trap.type === 'boulder' || trap.type === 'gate'), `graine ${seed} : les pièges vivants y sont`)
    })
  }
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length
  assert.ok(floors >= 12, `assez de sols piégés vus (${floors})`)
  assert.ok(twoRows >= floors * 0.8, `deux rangées de flammes presque toujours (${twoRows}/${floors})`)
  assert.ok(mean(spikes.trapped) >= 8, `quatre grappes de chausse-trapes (${mean(spikes.trapped).toFixed(1)} en moyenne)`)
  assert.ok(mean(spikes.trapped) > mean(spikes.plain) + 6)
})

test('un sac d’événements : on les voit tous avant d’en revoir un ; la brume qui avance n’est plus tirée', () => {
  const { engine, data } = game
  const kinds = ['altar', 'elite', 'prisoner', 'ritual', 'sleepers', 'treasure']
  let full = 0
  let long = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const drawn = []
      for (const mapId of data.MAP_ORDER.slice(1)) {
        engine.navigateToMap(run, 'p1', mapId)
        const kind = run.world.maps[mapId].event?.kind
        if (kind) drawn.push(kind)
      }
      assert.ok(!drawn.includes('mist'), `graine ${seed} : plus de brume qui avance`)
      const bag = run.world.spawnCounters.eventBag
      assert.ok(Array.isArray(bag) && bag.every((kind) => kinds.includes(kind)) && new Set(bag).size === bag.length, `graine ${seed} : le sac (${bag})`)
      // les six premiers : cinq différents au moins (une carte sans boss ou sans monstre peut en écarter un)
      if (drawn.length >= 6) assert.ok(new Set(drawn.slice(0, 6)).size >= 5, `graine ${seed} : ${drawn.slice(0, 6).join(', ')}`)
      if (drawn.length >= 8) {
        long += 1
        if (kinds.every((kind) => drawn.includes(kind))) full += 1
      }
      // le sac suit la campagne dans sa sauvegarde
      assert.deepEqual(engine.hydrateRun(saved(run)).world.spawnCounters.eventBag, bag)
    })
  }
  assert.ok(long >= 20, `assez de longues campagnes (${long})`)
  assert.ok(full >= long * 0.9, `dans une campagne de huit événements ou plus, les six sortent (${full}/${long})`)
})

test('cache secrète : le levier dit où est le coffre, et une lumière le signale', () => {
  const { engine } = game
  let seen = 0
  for (let seed = 1; seed <= 80 && seen < 8; seed += 1) {
    seeded(seed, () => {
      const { run, mapId, state, me } = groupOn(2)
      const lever = state.cacheLevers[0]
      if (!lever) return
      seen += 1
      const map = engine.mapOf(run, mapId)
      const spot = AROUND.map(([dx, dy]) => ({ x: lever.x + dx, y: lever.y + dy })).find((cell) => state.tiles[cell.y]?.[cell.x] === '.') ?? { x: lever.x, y: lever.y }
      me.position = spot
      const result = engine.activateLever(run, 'p1', lever.id)
      assert.equal(result.ok, true)
      const chest = state.chests.find((entry) => entry.x === result.cache.x && entry.y === result.cache.y && !entry.opened)
      assert.deepEqual([chest.beacon, chest.reward], [true, true], `graine ${seed} : un coffre signalé`)
      const dx = result.cache.x - spot.x
      const dy = result.cache.y - spot.y
      assert.match(result.where, /^à \d+ pas vers (l’est|l’ouest|le nord|le sud|le nord-est|le nord-ouest|le sud-est|le sud-ouest)$/, `graine ${seed} : ${result.where}`)
      assert.ok(result.where.startsWith(`à ${Math.abs(dx) + Math.abs(dy)} pas`), `graine ${seed} : ${result.where} pour ${dx},${dy}`)
      if (Math.abs(dx) >= 2 * Math.abs(dy)) assert.ok(result.where.endsWith(dx > 0 ? 'l’est' : 'l’ouest'), `graine ${seed} : ${result.where} pour ${dx},${dy}`)
      if (Math.abs(dy) >= 2 * Math.abs(dx)) assert.ok(result.where.endsWith(dy > 0 ? 'le sud' : 'le nord'), `graine ${seed} : ${result.where} pour ${dx},${dy}`)
      if (dx > 0 && dy > 0 && Math.abs(dx) < 2 * Math.abs(dy) && Math.abs(dy) < 2 * Math.abs(dx)) assert.ok(result.where.endsWith('le sud-est'))
      assert.ok(me.eventLog[0].includes(result.where) && /colonne de lumière/.test(me.eventLog[0]), `graine ${seed} : le journal le dit (${me.eventLog[0]})`)
      assert.ok(map.width >= 16)
    })
  }
  assert.ok(seen >= 5, `des caches ont été ouvertes (${seen})`)
})

test('la brume tue celui qui s’y attarde : seul, il reprend à la lisière de la zone claire — la brume, elle, ne recule pas', () => {
  const { engine, data } = game
  assert.match(engine.FLOOR_MODIFIERS.thick_mist.text, /jusqu’à tuer/)
  /** La zone claire réduite à l'antre du boss, Ana loin dans la brume, sur une case d'où elle peut faire un pas. */
  const deepInMist = ({ run, mapId, state, me }) => {
    const { storm } = state
    storm.steps = 6 * (storm.start - 3)
    storm.radius = 3
    const out = pairOf(run, mapId, (a, b) => far(a, storm) > 5 && far(b, storm) > 5 && (a.x !== state.start.x || a.y !== state.start.y) && (b.x !== state.start.x || b.y !== state.start.y))
    me.position = { ...out.a }
    engine.syncVitals(run, 'p1', true)
    return { out, bite: Math.max(1, Math.floor(engine.derivedStats(run, 'p1').maxHp * 0.04)) }
  }

  // seul, en normal : le pas de trop le tue — il repart du départ, toute sa vie, 20 % de son or en moins
  withFloor('thick_mist', (found) => {
    const { run, state, me } = found
    const { out, bite } = deepInMist(found)
    const { storm } = state
    me.gold = 500
    // il lui reste de quoi faire un pas : ce pas-là ne le tue pas
    me.hp = bite + 1
    let moved = engine.attemptMove(run, 'p1', out.dx, out.dy)
    assert.deepEqual([moved.ok, moved.fell ?? null, me.hp], [true, null, 1], 'un point de vie : encore debout')
    assert.equal(me.deaths, 0)
    // le suivant, si
    moved = engine.attemptMove(run, 'p1', -out.dx, -out.dy)
    assert.deepEqual([moved.ok, moved.fell, moved.dead], [true, 'mist', false])
    assert.equal(me.deaths, 1)
    assert.equal(me.hp, engine.derivedStats(run, 'p1').maxHp, 'toute sa vie')
    assert.equal(me.gold, 400, 'la défaite lui coûte 20 % de son or')
    assert.ok(!me.dead && !run.gameOver)
    assert.ok(me.eventLog.some((line) => /La brume a eu raison de toi/.test(line)))
    // la brume ne recule pas (elle ne se dissipe qu'à la mort du boss) : le départ y est noyé, il reprend
    // donc à la lisière de la zone claire — sinon il mourrait de nouveau avant d'en être sorti
    assert.deepEqual([storm.radius, storm.steps], [3, 6 * (storm.start - 3) + 2], 'la zone claire n’a pas bougé (deux pas de plus)')
    assert.ok(far(state.start, storm) > storm.radius, 'le départ est dans la brume')
    assert.ok(far(me.position, storm) <= storm.radius, 'il reprend dans la zone claire')
    assert.equal(state.tiles[me.position.y][me.position.x], '.')
    assert.ok(!state.enemies.some((enemy) => enemy.alive && enemy.x === me.position.x && enemy.y === me.position.y), 'pas sur le boss')
    // … le plus près possible du départ
    const closer = floorOf(state.tiles).filter((cell) => far(cell, storm) <= storm.radius && Math.hypot(cell.x - state.start.x, cell.y - state.start.y) < Math.hypot(me.position.x - state.start.x, me.position.y - state.start.y) - 0.01)
    assert.ok(closer.every((cell) => state.enemies.some((enemy) => enemy.alive && Math.abs(enemy.x - cell.x) + Math.abs(enemy.y - cell.y) <= 1)), 'aucune case libre plus proche du départ, hors de portée du boss')
    assert.ok(me.eventLog.some((line) => /à la lisière de la zone claire/.test(line)))
    assert.deepEqual(campaignProblems(engine, run), [])
    // un monstre posté contre cette case : la fois suivante, il reprend ailleurs, hors de sa portée
    const first = { ...me.position }
    const sentry = state.enemies.find((enemy) => !enemy.isBoss)
    Object.assign(sentry, { alive: true, x: first.x + 1, y: first.y })
    me.position = { ...out.a }
    me.hp = 1
    assert.equal(engine.attemptMove(run, 'p1', out.dx, out.dy).fell, 'mist')
    assert.ok(far(me.position, storm) <= storm.radius)
    assert.ok(Math.abs(sentry.x - me.position.x) + Math.abs(sentry.y - me.position.y) > 1, 'pas au contact d’un monstre')
    assert.notDeepEqual(me.position, first)
    assert.deepEqual(engine.hydrateRun(saved(run)).world.maps[found.mapId].storm, storm)
  })

  // une idole de renaissance le garde debout, sur place, à la moitié de sa vie : la brume ne recule pas
  withFloor('thick_mist', (found) => {
    const { run, state, me } = found
    const { out } = deepInMist(found)
    me.materials.revive_charm = 1
    me.hp = 1
    const moved = engine.attemptMove(run, 'p1', out.dx, out.dy)
    assert.deepEqual([moved.fell, moved.dead], ['mist', false])
    assert.deepEqual(me.position, out.b, 'il reste où il est')
    assert.equal(me.hp, Math.max(1, Math.floor(engine.derivedStats(run, 'p1').maxHp * 0.5)))
    assert.equal(me.materials.revive_charm, 0)
    assert.equal(state.storm.radius, 3, 'la brume ne bouge pas')
  })

  // en hardcore, c'est la fin de la campagne
  for (let seed = 1; seed < 400; seed += 1) {
    const done = seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'hardcore' })
      const mapId = data.MAP_ORDER[3]
      engine.navigateToMap(run, 'p1', mapId)
      const state = run.world.maps[mapId]
      if (!state.modifiers.includes('thick_mist')) return false
      state.modifiers = ['thick_mist']
      state.event = null
      state.traps = []
      for (const enemy of state.enemies) if (!enemy.isBoss) enemy.alive = false
      const me = run.players.p1
      const { out } = deepInMist({ run, mapId, state, me })
      me.hp = 1
      const moved = engine.attemptMove(run, 'p1', out.dx, out.dy)
      assert.equal(moved.fell, 'mist')
      assert.deepEqual([run.gameOver, run.hardcoreDeath], [true, true], 'mort définitive')
      return true
    })
    if (done) break
    assert.ok(seed < 399, 'aucune graine ne donne la brume en hardcore')
  }
})

test('à plusieurs, la brume laisse à terre celui qu’elle tue : ses alliés sont prévenus ; s’il abandonne, il reprend à la lisière de la zone claire', () => {
  const { engine } = game
  withFloor('thick_mist', ({ run, mapId, state, me }) => {
    const bo = run.players.p2
    const { storm } = state
    storm.steps = 6 * (storm.start - 3)
    storm.radius = 3
    const out = pairOf(run, mapId, (a, b) => far(a, storm) > 5 && far(b, storm) > 5)
    me.position = { ...out.a }
    for (const pid of run.playerOrder) engine.syncVitals(run, pid, true)
    me.gold = 500
    me.hp = 1
    const noticesBefore = (bo.notices ?? []).length
    const moved = engine.attemptMove(run, 'p1', out.dx, out.dy)
    assert.deepEqual([moved.ok, moved.fell, moved.dead], [true, 'mist', true])
    assert.deepEqual([me.dead, me.hp, me.deaths], [true, 0, 1])
    assert.deepEqual(me.position, out.b, 'il gît là où il est tombé')
    assert.equal(storm.radius, 3)
    assert.match(bo.eventLog[0], /Ana est tombé dans la brume/)
    assert.ok((bo.notices ?? []).length > noticesBefore && /Ana est tombé dans la brume/.test(bo.notices.at(-1).text), 'Bo le voit à l’écran')
    // à terre, on ne marche plus : la brume ne le ronge pas davantage
    assert.equal(engine.attemptMove(run, 'p1', -out.dx, -out.dy).ok, false)
    // il abandonne : la brume ne recule pas, il reprend à la lisière de la zone claire
    const stepsBefore = storm.steps
    const gave = engine.giveUpAfterDeath(run, 'p1')
    assert.equal(gave.ok, true)
    assert.deepEqual([me.dead, me.gold], [false, 400])
    assert.deepEqual([storm.radius, storm.steps], [3, stepsBefore])
    assert.ok(far(me.position, storm) <= storm.radius && far(state.start, storm) > storm.radius)
    assert.deepEqual(campaignProblems(engine, run), [])
  }, { players: 2 })
})
