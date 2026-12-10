/**
 * Piège à mâchoires (campagnes à plusieurs seulement) : il se referme sur la jambe de celui qui marche
 * dessus. Il ne peut plus bouger ni quitter la carte tant qu'un allié n'est pas venu l'ouvrir. Si
 * personne ne peut venir (tous les autres absents ou à terre), il finit par se dégager seul.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

const game = useGame()
const VIEW = 16
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const key = (cell) => `${cell.x},${cell.y}`
const snaresOf = (state) => state.traps.filter((trap) => trap.type === 'snare')

function groupOn(index, players = 2) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let n = 1; n < players; n += 1) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Di'][n - 1], classId: ['mage', 'archer', 'druid'][n - 1] })
  const mapId = data.MAP_ORDER[index]
  if (index > 0) for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  return { run, mapId, state: run.world.maps[mapId] }
}

/** Lance `body` sur une carte à deux qui cache un piège à mâchoires, vidée de tout le reste. Ana est posée à côté du piège. */
function withSnare(body, players = 2) {
  for (let seed = 1; seed <= 200; seed += 1) {
    const done = seeded(seed, () => {
      const { run, mapId, state } = groupOn(1 + (seed % 3), players)
      const trap = snaresOf(state)[0]
      if (!trap) return false
      for (const enemy of state.enemies) enemy.alive = false
      state.traps = [trap]
      state.modifiers = []
      delete state.storm
      state.event = null
      const from = AROUND.map(([dx, dy]) => ({ x: trap.x + dx, y: trap.y + dy, dx: -dx, dy: -dy })).find((cell) => state.tiles[cell.y]?.[cell.x] === '.')
      if (!from) return false
      run.players.p1.position = { x: from.x, y: from.y }
      run.players.p2.position = { ...state.start }
      game.engine.syncVitals(run, 'p1', true)
      body({ run, mapId, state, trap, from, ana: run.players.p1, bo: run.players.p2 })
      return true
    })
    if (done) return
  }
  assert.fail('aucune graine ne pose de piège à mâchoires')
}

/** Une case de sol à côté de `target`, autre que `avoid`. */
function beside(state, target, avoid = []) {
  const skip = new Set(avoid.map(key))
  return AROUND.map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy })).find((cell) => state.tiles[cell.y]?.[cell.x] === '.' && !skip.has(key(cell)))
}

test('jamais en solo ; à plusieurs, six cartes sur dix en cachent un — deux à partir de trois parties', () => {
  const { engine, data } = game
  assert.deepEqual([engine.COOP_RULES.snareChance, engine.COOP_RULES.snareAloneRelease, data.TRAP_TYPES.snare.damagePercent], [0.6, 8000, 0.05])
  let floors = 0
  let withOne = 0
  let trios = 0
  let triosWithTwo = 0
  // (120 tirages : sur 60, la part mesurée bouge de plus ou moins treize points d'un jeu de graines à l'autre)
  for (let seed = 1; seed <= 120; seed += 1) {
    seeded(seed, () => {
      const solo = groupOn(1 + (seed % 4), 1)
      assert.equal(snaresOf(solo.state).length, 0, `graine ${seed} : pas de piège à mâchoires en solo`)
      assert.equal(solo.state.snares, undefined)

      const { run, mapId, state } = groupOn(seed % 5, 2)
      const snares = snaresOf(state)
      floors += 1
      assert.equal(state.snares, snares.length)
      assert.ok(snares.length <= 1, `graine ${seed} : un au plus à deux`)
      if (snares.length) withOne += 1
      const steps = walkSteps(game, run, mapId, state.start)
      for (const trap of snares) {
        const label = `${mapId}, graine ${seed}`
        assert.equal(state.tiles[trap.y][trap.x], '.', `${label} : sur du sol`)
        assert.ok(steps.get(key(trap)) >= 6, `${label} : loin du départ (${steps.get(key(trap))} pas)`)
        assert.ok(trap.x % VIEW >= 2 && trap.x % VIEW <= VIEW - 3, `${label} : à l’écart des passages`)
        assert.deepEqual([trap.triggered, trap.holding], [false, undefined])
        const others = [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.resources, ...state.enemies.filter((enemy) => enemy.alive), ...state.traps.filter((entry) => entry !== trap), state.coop?.gate, state.coop?.vault, state.coop?.plate, ...(state.coop?.levers ?? []), ...(state.cacheLevers ?? []), ...run.playerOrder.map((pid) => run.players[pid].position)]
          .filter(Boolean).map(key)
        assert.ok(!others.includes(key(trap)), `${label} : rien d’autre sur sa case`)
      }
      assert.deepEqual(campaignProblems(engine, run), [])

      const trio = groupOn(1 + (seed % 3), 3)
      const three = snaresOf(trio.state).length
      trios += 1
      assert.ok(three === 0 || three === 2, `graine ${seed} : deux pièges à trois parties (${three})`)
      if (three === 2) triosWithTwo += 1
    })
  }
  assert.ok(withOne / floors > 0.45 && withOne / floors < 0.75, `six cartes sur dix (${withOne}/${floors})`)
  assert.ok(triosWithTwo / trios > 0.45 && triosWithTwo / trios < 0.75, `à trois aussi (${triosWithTwo}/${trios})`)
})

test('pris au piège : plus un pas, plus de portail, plus de campement ; un allié à côté le libère', () => {
  const { engine, data } = game
  withSnare(({ run, mapId, state, trap, from, ana, bo }) => {
    const full = ana.hp
    const caught = engine.attemptMove(run, 'p1', from.dx, from.dy)
    assert.equal(caught.ok, true)
    assert.equal(caught.trapEvent?.type, 'snare')
    assert.deepEqual(ana.position, { x: trap.x, y: trap.y })
    assert.deepEqual(ana.snared, { trapId: trap.id })
    assert.deepEqual([trap.triggered, trap.holding], [true, 'p1'])
    const bite = Math.max(1, Math.floor(engine.derivedStats(run, 'p1').maxHp * 0.05))
    assert.deepEqual([ana.hp, caught.trapEvent.hpLost], [full - bite, bite], 'une morsure légère')
    assert.match(ana.eventLog[0], /Piège à mâchoires ! .* Un allié doit venir les ouvrir/)
    assert.match(bo.eventLog[0], /Ana est pris dans un piège à mâchoires \(.+\) : il faut aller le libérer/)
    assert.ok((bo.notices ?? []).some((notice) => /piège à mâchoires/.test(notice.text)), 'Bo a un avis à l’écran')

    // elle ne peut plus rien faire pour partir
    for (const [dx, dy] of AROUND) {
      const tried = engine.attemptMove(run, 'p1', dx, dy)
      assert.deepEqual([tried.ok, tried.snared], [false, true])
      assert.match(tried.reason, /un allié doit venir te libérer/)
    }
    assert.deepEqual(ana.position, { x: trap.x, y: trap.y })
    assert.deepEqual([engine.enterHub(run, 'p1', mapId).ok, ana.phase], [false, 'exploring'], 'pas de campement')
    assert.deepEqual([engine.navigateToMap(run, 'p1', data.MAP_ORDER[0]).ok, ana.mapId], [false, mapId], 'pas d’autre carte')
    assert.equal(engine.freeAlly(run, 'p1', 'p1').ok, false, 'on ne se libère pas soi-même')
    // le groupe ne part pas sans elle
    state.bossDefeated = true
    bo.position = { x: state.exit.x, y: state.exit.y }
    const travel = engine.proposeGroupTravel(run, 'p2')
    assert.equal(travel.ok, false)
    assert.match(travel.reason, /Ana est pris dans un piège à mâchoires/)
    state.bossDefeated = false

    // Bo est loin : il ne peut rien ; tout près : il ouvre les mâchoires
    bo.position = { ...state.start }
    assert.ok(!engine.nearbyInteractions(run, 'p2').some((entry) => entry.kind === 'snared'))
    assert.match(engine.freeAlly(run, 'p2', 'p1').reason, /Approche-toi de Ana/)
    assert.ok(ana.snared)
    bo.position = { ...beside(state, trap) }
    const choice = engine.nearbyInteractions(run, 'p2').find((entry) => entry.kind === 'snared')
    assert.deepEqual([choice?.entity.id, choice?.entity.name], ['p1', 'Ana'], 'Bo peut la libérer')
    ana.notices = []
    const freed = engine.freeAlly(run, 'p2', 'p1')
    assert.deepEqual([freed.ok, freed.freed], [true, 'p1'])
    assert.deepEqual([ana.snared, trap.holding], [undefined, undefined])
    assert.match(ana.eventLog[0], /Bo t’a libéré du piège/)
    assert.ok(ana.notices.some((notice) => /libéré/.test(notice.text)))
    assert.match(bo.eventLog[0], /Ana est libre/)
    assert.equal(engine.freeAlly(run, 'p2', 'p1').reason, 'Personne à libérer.')
    assert.ok(!engine.nearbyInteractions(run, 'p2').some((entry) => entry.kind === 'snared'))

    // elle repart, et le piège ne se referme pas deux fois
    assert.equal(engine.attemptMove(run, 'p1', -from.dx, -from.dy).ok, true)
    bo.position = { ...state.start }
    const again = engine.attemptMove(run, 'p1', from.dx, from.dy)
    assert.deepEqual([again.ok, again.trapEvent ?? null, ana.snared], [true, null, undefined])
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('personne pour aider : il se dégage seul au bout de huit secondes ; tant qu’un allié peut venir, jamais', () => {
  const { engine } = game
  const tick = (run, ms) => {
    const events = []
    for (let spent = 0; spent < ms; spent += 250) events.push(...engine.tickWorld(run, 250))
    return events.filter((event) => event.type === 'snareReleased')
  }
  for (const gone of ['absent', 'à terre']) {
    withSnare(({ run, mapId, from, ana, bo }) => {
      engine.attemptMove(run, 'p1', from.dx, from.dy)
      assert.ok(ana.snared)
      assert.deepEqual(tick(run, 60000), [], 'un allié est là : elle attend')
      assert.ok(ana.snared, 'une minute plus tard, toujours prise')
      if (gone === 'absent') engine.setPlayerPresence(run, 'p2', false)
      else bo.dead = true
      assert.deepEqual(tick(run, 7500), [], `${gone} : pas avant huit secondes`)
      assert.ok(ana.snared)
      const released = tick(run, 1000)
      assert.deepEqual(released.map((event) => [event.pid, event.mapId]), [['p1', mapId]], `${gone} : elle se dégage`)
      assert.equal(ana.snared, undefined)
      assert.match(ana.eventLog[0], /Personne ne viendra : tu forces les mâchoires/)
      assert.equal(engine.attemptMove(run, 'p1', -from.dx, -from.dy).ok, true)
    })
  }
  // l'allié revient avant la fin : le compte repart de zéro
  withSnare(({ run, from, ana }) => {
    engine.attemptMove(run, 'p1', from.dx, from.dy)
    engine.setPlayerPresence(run, 'p2', false)
    tick(run, 6000)
    engine.setPlayerPresence(run, 'p2', true)
    tick(run, 6000)
    assert.ok(ana.snared, 'il est revenu : elle attend de nouveau')
    engine.setPlayerPresence(run, 'p2', false)
    assert.deepEqual(tick(run, 7000), [])
    assert.equal(tick(run, 1500).length, 1)
  })
})

test('le piège suit la sauvegarde ; un invité peut libérer ; tomber au combat le fait lâcher', async () => {
  const { engine } = game
  const net = await game.load('/src/net/coop.js')
  assert.ok(net.GUEST_ACTIONS.has('freeAlly'), 'l’action est ouverte aux invités')
  withSnare(({ run, mapId, state, trap, from, ana, bo }) => {
    engine.attemptMove(run, 'p1', from.dx, from.dy)
    const loaded = engine.hydrateRun(saved(run))
    assert.deepEqual(loaded.players.p1.snared, { trapId: trap.id })
    assert.equal(engine.attemptMove(loaded, 'p1', -from.dx, -from.dy).ok, false)
    loaded.players.p2.position = { ...beside(loaded.world.maps[mapId], trap) }
    assert.equal(engine.freeAlly(loaded, 'p2', 'p1').ok, true)
    // une fiche abîmée ne laisse pas un joueur bloqué pour rien
    const odd = saved(run)
    odd.players.p1.snared = { trapId: 12 }
    assert.equal(engine.hydrateRun(odd).players.p1.snared, undefined)

    // un monstre l'attaque pendant qu'elle est prise : si elle tombe, les mâchoires lâchent
    const enemy = state.enemies.find((entry) => !entry.isBoss)
    Object.assign(enemy, { alive: true, x: beside(state, trap).x, y: beside(state, trap).y })
    bo.position = { ...state.start }
    engine.startCombat(run, 'p1', enemy)
    for (let guard = 0; guard < 200 && engine.combatOf(run, 'p1'); guard += 1) {
      const battle = engine.combatOf(run, 'p1')
      battle.enemyStats = { ...battle.enemyStats, attack: 99999 }
      ana.hp = 1
      if (battle.actor === 'enemy') engine.runEnemyTurn(run, 'p1')
      else engine.endPlayerTurn(run, battle.turnOf ?? 'p1')
    }
    assert.equal(ana.dead, true, 'Ana est tombée')
    assert.deepEqual([ana.snared, trap.holding], [undefined, undefined], 'le piège a lâché')
  })
})
