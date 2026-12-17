/**
 * Défis à plusieurs : dans une campagne à plusieurs, une carte du parcours peut cacher une réserve —
 * une case murée, fermée par une herse, avec le coffre du groupe dedans. On ne l'ouvre qu'ensemble :
 * une dalle à tenir pendant que l'autre passe, deux leviers à tirer en même temps, une porte à pousser
 * à deux. Facultatif, jamais en solo, jamais sur la première carte.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, openPlan, saved, seeded, useGame, withoutCoop } from './lib/harness.mjs'

const game = useGame()

const VIEW = 16
const key = (cell) => `${cell.x},${cell.y}`
const partOf = (cell) => Math.floor(cell.x / VIEW)
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]

/** Une campagne de `count` personnages, tous arrivés ensemble sur la carte `mapId`. */
function groupOn(mapId, count = 2) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const classes = ['mage', 'archer', 'druid']
  for (let index = 1; index < count; index += 1) engine.addPlayer(run, { name: `Ami ${index + 1}`, classId: classes[index - 1] })
  if (mapId !== data.MAP_ORDER[0]) {
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  }
  return run
}

/** Les cases qu'on rejoint à pied depuis `from`, dans ces cases (clés « x,y »). */
function reach(tiles, from) {
  const seen = new Set([key(from)])
  const queue = [from]
  for (let head = 0; head < queue.length; head += 1) {
    for (const [dx, dy] of AROUND) {
      const cell = { x: queue[head].x + dx, y: queue[head].y + dy }
      if (tiles[cell.y]?.[cell.x] !== '.' || seen.has(key(cell))) continue
      seen.add(key(cell))
      queue.push(cell)
    }
  }
  return seen
}

/** L'étage se tait : ni monstre, ni piège, ni modificateur, ni événement — seul le défi à plusieurs reste. */
function quiet(state) {
  for (const enemy of state.enemies) enemy.alive = false
  state.traps = []
  state.modifiers = []
  delete state.storm
  state.event = null
  return state
}

/**
 * Lance `body(run, state, coop, mapId)` sur une campagne à deux (ou `count`) dont une carte a tiré le
 * défi `kind`. Les graines sont essayées dans l'ordre : la première qui convient sert.
 */
function withChallenge(kind, body, { count = 2 } = {}) {
  const { data } = game
  for (let seed = 1; seed <= 300; seed += 1) {
    const done = seeded(seed, () => {
      for (const mapId of data.MAP_ORDER.slice(1, 5)) {
        const run = groupOn(mapId, count)
        const state = run.world.maps[mapId]
        if (state.coop?.kind !== kind) continue
        quiet(state)
        body(run, state, state.coop, mapId)
        return true
      }
      return false
    })
    if (done) return
  }
  assert.fail(`aucune graine ne donne le défi « ${kind} »`)
}

/** Une case de sol libre à côté de `target` (pas `avoid`), d'où l'on fait le dernier pas vers elle. */
function approach(run, state, mapId, target, avoid = []) {
  const { engine, data } = game
  const map = engine.mapOf(run, mapId)
  const skip = new Set(avoid.filter(Boolean).map(key))
  for (const [dx, dy] of AROUND) {
    const cell = { x: target.x + dx, y: target.y + dy }
    if (!data.mapIsWalkable(map, cell.x, cell.y, state.tiles) || skip.has(key(cell))) continue
    return { cell, dx: -dx, dy: -dy }
  }
  return assert.fail(`pas de case libre à côté de ${key(target)}`)
}

/** `pid` fait son dernier pas vers `target` depuis une case voisine. Rend ce que dit le moteur. */
function stepTo(run, state, mapId, pid, target, avoid = []) {
  const from = approach(run, state, mapId, target, avoid)
  run.players[pid].position = { ...from.cell }
  return game.engine.attemptMove(run, pid, from.dx, from.dy)
}

/** `pid` se place devant la herse et bute dessus. */
function bump(run, state, mapId, pid, coop) {
  return stepTo(run, state, mapId, pid, coop.gate, [coop.vault])
}

const gateTile = (state, coop) => state.tiles[coop.gate.y][coop.gate.x]
const at = (run, pid) => ({ ...run.players[pid].position })

test('jamais en solo ; à plusieurs dès la première carte : huit cartes sur dix au début, six ensuite, et les trois défis', () => {
  const { engine, data } = game
  assert.deepEqual(Object.keys(engine.COOP_CHALLENGES), ['plate', 'levers', 'door'])
  assert.equal(engine.COOP_RULES.fromMapIndex, 0, 'dès la première carte')
  assert.deepEqual([engine.COOP_RULES.chance, engine.COOP_RULES.earlyChance, engine.COOP_RULES.earlyMaps], [0.6, 0.8, 3])
  let early = 0
  let earlyWith = 0
  const kinds = new Map()
  let floors = 0
  let withOne = 0
  for (let seed = 1; seed <= 60; seed += 1) {
    seeded(seed, () => {
      // en solo : rien, sur aucune carte
      const solo = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      for (const mapId of data.MAP_ORDER.slice(1, 4)) engine.navigateToMap(solo, 'p1', mapId)
      for (const [mapId, state] of Object.entries(solo.world.maps)) {
        assert.ok(!state.coop, `en solo, pas de défi (${mapId}, graine ${seed})`)
        assert.ok(!state.tiles.some((row) => row.includes(data.GATE_TILE)), `en solo, pas de herse (${mapId}, graine ${seed})`)
        assert.equal(engine.floorCoopOf(solo, mapId), null)
      }
      // à deux : dès la première carte, et plus souvent sur les trois premières
      for (const mapId of data.MAP_ORDER.slice(0, 3)) {
        early += 1
        if (groupOn(mapId).world.maps[mapId].coop) earlyWith += 1
      }
      for (const mapId of data.MAP_ORDER.slice(4, 7)) {
        const run = groupOn(mapId)
        const coop = run.world.maps[mapId].coop
        floors += 1
        if (!coop) {
          assert.equal(coop, null, 'une carte sans défi le sait : il n’est pas retiré plus tard')
          continue
        }
        withOne += 1
        kinds.set(coop.kind, (kinds.get(coop.kind) ?? 0) + 1)
        assert.equal(coop.status, 'active')
        assert.equal(coop.open, false)
      }
    })
  }
  const share = withOne / floors
  assert.ok(share > 0.48 && share < 0.72, `six cartes sur dix ont un défi (${withOne}/${floors})`)
  assert.ok(earlyWith / early > 0.68 && earlyWith / early < 0.9, `huit sur dix parmi les trois premières (${earlyWith}/${early})`)
  for (const kind of ['plate', 'levers', 'door']) {
    assert.ok((kinds.get(kind) ?? 0) >= floors * 0.1, `le défi « ${kind} » sort régulièrement (${kinds.get(kind) ?? 0}/${floors})`)
  }
})

test('la réserve : un coffre derrière une herse, dans un recoin ; rien d’autre n’est coupé du reste', () => {
  const { engine, data } = game
  let seen = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const [index, count] of [[1, 2], [2, 3], [4, 4], [6, 2]]) {
      seeded(seed * 10 + index, () => {
        const mapId = data.MAP_ORDER[index]
        const run = groupOn(mapId, count)
        const state = run.world.maps[mapId]
        const coop = state.coop
        if (!coop) return
        seen += 1
        const label = `${mapId}, graine ${seed * 10 + index}, ${coop.kind}`
        const map = engine.mapOf(run, mapId)

        // la herse est fermée, le coffre du groupe est dans la réserve
        assert.equal(gateTile(state, coop), data.GATE_TILE, `${label} : herse baissée`)
        assert.equal(state.tiles[coop.vault.y][coop.vault.x], '.', `${label} : la réserve est une case de sol`)
        const chest = state.chests.find((entry) => entry.id === coop.chestId)
        assert.deepEqual([chest.x, chest.y, chest.opened, chest.coop, chest.reward], [coop.vault.x, coop.vault.y, false, true, true], `${label} : le coffre du groupe`)
        assert.equal(chest.rarityBias, 'epic')
        // on n'entre dans la réserve que par la herse
        // (de l'eau peut la border : on ne la traverse pas)
        const doors = AROUND.map(([dx, dy]) => ({ x: coop.vault.x + dx, y: coop.vault.y + dy })).filter((cell) => ['.', data.GATE_TILE].includes(state.tiles[cell.y]?.[cell.x]))
        assert.deepEqual(doors.map(key), [key(coop.gate)], `${label} : une seule entrée`)
        assert.ok(coop.walls.length <= 1, `${label} : un mur ajouté au plus`)
        for (const wall of coop.walls) assert.equal(state.tiles[wall.y][wall.x], '#')

        // tout ce qu'on rejoignait à pied se rejoint encore — sauf la réserve, sa herse et son mur
        const plain = withoutCoop(saved(state))
        // (obstacles ouverts : un passage clé retarde, il ne ferme rien)
        const before = reach(openPlan(plain), state.start)
        const after = reach(openPlan(state), state.start)
        const closed = [coop.vault, coop.gate, ...coop.walls].map(key)
        assert.deepEqual([...before].filter((cell) => !after.has(cell)).sort(), closed.sort(), `${label} : seule la réserve est fermée`)
        assert.ok(!after.has(key(coop.vault)), `${label} : on n’atteint pas le coffre herse baissée`)
        // on peut venir jusque devant la herse
        assert.ok(AROUND.some(([dx, dy]) => after.has(key({ x: coop.gate.x + dx, y: coop.gate.y + dy }))), `${label} : on arrive devant la herse`)

        // ni dans un passage entre deux parties, ni à son débouché
        for (const cell of [coop.vault, coop.gate, ...coop.walls]) {
          assert.ok(cell.x % VIEW >= 1 && cell.x % VIEW <= VIEW - 2, `${label} : ${key(cell)} hors des passages`)
        }
        // rien ne se tient sur les cases du défi
        const mine = [coop.gate, coop.vault, coop.plate, ...(coop.levers ?? [])].filter(Boolean).map(key)
        assert.equal(new Set(mine).size, mine.length, `${label} : des cases distinctes`)
        const others = [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.resources, ...state.enemies.filter((enemy) => enemy.alive), ...state.traps, ...state.chests.filter((entry) => entry.id !== coop.chestId), ...(state.cacheLevers ?? []), ...run.playerOrder.map((pid) => run.players[pid].position)]
          .filter(Boolean).map(key)
        for (const cell of mine) assert.ok(!others.includes(cell), `${label} : rien d’autre en ${cell}`)

        if (coop.kind === 'plate') {
          assert.ok(after.has(key(coop.plate)), `${label} : on rejoint la dalle`)
          assert.notEqual(partOf(coop.plate), partOf(coop.vault), `${label} : la dalle est dans une autre partie que la réserve`)
          assert.ok(coop.plate.x % VIEW >= 2 && coop.plate.x % VIEW <= VIEW - 3, `${label} : la dalle est à l’écart des passages`)
        }
        if (coop.kind === 'levers') {
          assert.equal(coop.levers.length, 2)
          assert.notEqual(partOf(coop.levers[0]), partOf(coop.levers[1]), `${label} : un levier par partie`)
          for (const lever of coop.levers) {
            assert.ok(after.has(key(lever)), `${label} : on rejoint le levier`)
            assert.equal(state.levers[lever.id], false)
            assert.equal(lever.coop, true)
          }
        }
        // les monstres ne viennent pas s'y poster, même herse levée, même en diagonale
        const enemy = state.enemies.find((entry) => entry.alive && !entry.isBoss)
        if (enemy) {
          const [ex, ey] = [enemy.x, enemy.y]
          const row = state.tiles[coop.gate.y]
          state.tiles[coop.gate.y] = row.slice(0, coop.gate.x) + '.' + row.slice(coop.gate.x + 1)
          const held = [coop.gate, coop.vault, coop.plate].filter(Boolean)
          for (const cell of held) {
            for (let dy = -1; dy <= 1; dy += 1) {
              for (let dx = -1; dx <= 1; dx += 1) {
                const from = { x: cell.x + dx, y: cell.y + dy }
                if (!data.mapIsWalkable(map, from.x, from.y, state.tiles) || held.some((entry) => key(entry) === key(from))) continue
                enemy.x = from.x
                enemy.y = from.y
                const options = engine.getEnemyMoveOptions(run, mapId, enemy).map((option) => key({ x: option.nx, y: option.ny }))
                for (const entry of held) assert.ok(!options.includes(key(entry)), `${label} : un monstre en ${key(from)} ne va pas en ${key(entry)}`)
              }
            }
          }
          state.tiles[coop.gate.y] = row
          enemy.x = ex
          enemy.y = ey
        }
        assert.deepEqual(campaignProblems(engine, run), [], label)
        assert.ok(map.width >= VIEW * 2)
      })
    }
  }
  assert.ok(seen >= 40, `assez de réserves vues (${seen})`)
})

test('la dalle : la herse se lève tant qu’on s’y tient, retombe quand on la quitte — jamais sur quelqu’un', () => {
  const { engine, data } = game
  withChallenge('plate', (run, state, coop, mapId) => {
    assert.equal(engine.floorCoopOf(run, mapId).progress, 'Herse baissée')
    // seul devant la herse : elle ne bouge pas, et le journal dit quoi faire
    const blocked = bump(run, state, mapId, 'p2', coop)
    const before = at(run, 'p2')
    assert.equal(blocked.ok, false)
    assert.equal(blocked.coopGate, 'plate')
    assert.match(blocked.reason, /dalle/)
    assert.equal(gateTile(state, coop), data.GATE_TILE)

    // Ana monte sur la dalle : la herse se lève
    const onPlate = stepTo(run, state, mapId, 'p1', coop.plate)
    assert.equal(onPlate.ok, true)
    assert.deepEqual(at(run, 'p1'), coop.plate)
    assert.equal(gateTile(state, coop), '.', 'herse levée')
    assert.equal(coop.open, true)
    assert.equal(engine.floorCoopOf(run, mapId).progress, 'Herse levée')
    assert.ok(run.players.p2.eventLog.some((line) => /la herse de la réserve se lève/.test(line)), 'Bo l’apprend')

    // elle quitte la dalle : la herse retombe
    const away = approach(run, state, mapId, coop.plate)
    assert.equal(engine.attemptMove(run, 'p1', -away.dx, -away.dy).ok, true)
    assert.equal(gateTile(state, coop), data.GATE_TILE, 'herse retombée')
    assert.equal(coop.open, false)
    assert.deepEqual(at(run, 'p2'), before, 'Bo n’a pas bougé')

    // de nouveau sur la dalle ; Bo passe sous la herse
    assert.equal(engine.attemptMove(run, 'p1', away.dx, away.dy).ok, true)
    assert.equal(coop.open, true)
    const front = approach(run, state, mapId, coop.gate, [coop.vault])
    run.players.p2.position = { ...front.cell }
    assert.equal(engine.attemptMove(run, 'p2', front.dx, front.dy).ok, true)
    assert.deepEqual(at(run, 'p2'), coop.gate, 'Bo est sous la herse')

    // Ana lâche la dalle pendant qu'il est dessous : le mur attend
    assert.equal(engine.attemptMove(run, 'p1', -away.dx, -away.dy).ok, true)
    assert.equal(gateTile(state, coop), '.', 'elle ne tombe pas sur Bo')
    assert.equal(coop.open, true)
    engine.tickWorld(run, 500)
    assert.equal(gateTile(state, coop), '.', 'ni au tic suivant')
    // … ni tant qu'il est dans la réserve
    assert.equal(engine.attemptMove(run, 'p2', coop.vault.x - coop.gate.x, coop.vault.y - coop.gate.y).ok, true)
    assert.deepEqual(at(run, 'p2'), coop.vault)
    assert.equal(gateTile(state, coop), '.')
    // il ressort : elle retombe derrière lui
    assert.equal(engine.attemptMove(run, 'p2', coop.gate.x - coop.vault.x, coop.gate.y - coop.vault.y).ok, true)
    assert.equal(engine.attemptMove(run, 'p2', -front.dx, -front.dy).ok, true)
    assert.equal(gateTile(state, coop), data.GATE_TILE, 'la réserve vide, la herse retombe')
    assert.equal(state.chests.find((chest) => chest.id === coop.chestId).opened, false, 'le coffre attend toujours')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('la dalle : celui qui la tient part au campement ou se déconnecte, la herse retombe au tic suivant', () => {
  const { engine, data } = game
  withChallenge('plate', (run, state, coop, mapId) => {
    stepTo(run, state, mapId, 'p1', coop.plate)
    assert.equal(coop.open, true)
    engine.setPlayerPresence(run, 'p1', false)
    engine.tickWorld(run, 300)
    assert.equal(gateTile(state, coop), data.GATE_TILE, 'un absent ne tient pas la dalle')
    engine.setPlayerPresence(run, 'p1', true)
    run.players.p1.position = { ...coop.plate }
    run.players.p1.mapId = mapId
    run.players.p1.phase = 'exploring'
    engine.tickWorld(run, 300)
    assert.equal(gateTile(state, coop), '.', 'de retour sur la dalle : l’horloge lève la herse')
    // un joueur à terre ne tient pas la dalle
    run.players.p1.dead = true
    engine.tickWorld(run, 300)
    assert.equal(gateTile(state, coop), data.GATE_TILE)
  })
})

test('le coffre du groupe : celui qui l’ouvre a son butin, les autres présents leur part ; la herse ne retombe plus', () => {
  const { engine, data } = game
  withChallenge('plate', (run, state, coop, mapId) => {
    stepTo(run, state, mapId, 'p1', coop.plate)
    stepTo(run, state, mapId, 'p2', coop.gate, [coop.vault])
    const ana = run.players.p1
    const bo = run.players.p2
    const cy = run.players.p3
    // Cy est au campement : pas sur la carte, pas de part
    engine.enterHub(run, 'p3')
    const had = { ana: [ana.inventory.length, ana.gold], bo: [bo.inventory.length, bo.gold], cy: [cy.inventory.length, cy.gold] }
    const opened = engine.openNearbyChest(run, 'p2')
    assert.equal(opened.ok, true)
    assert.equal(opened.chest.id, coop.chestId)
    assert.equal(opened.chestEvent ?? null, null, 'ni piège ni surprise : un coffre de récompense')
    assert.ok(opened.loots.length >= 1 && opened.gold > 0, 'celui qui ouvre a son butin')
    assert.equal(coop.status, 'done')
    assert.equal(engine.floorCoopOf(run, mapId).progress, 'Coffre ouvert')
    assert.equal(engine.floorCoopOf(run, mapId).status, 'done')
    // Ana, sur sa dalle, reçoit sa part
    assert.equal(ana.inventory.length, had.ana[0] + 1, 'un objet pour Ana')
    assert.ok(ana.gold >= had.ana[1] + 25 && ana.gold <= had.ana[1] + 75, `de l’or pour Ana (${ana.gold - had.ana[1]})`)
    assert.ok(ana.eventLog.some((line) => /ouvre le coffre du groupe\. Ta part/.test(line)))
    assert.ok((ana.notices ?? []).some((notice) => /Ta part/.test(notice.text)), 'et un avis à l’écran')
    assert.deepEqual([cy.inventory.length, cy.gold], had.cy, 'rien pour celui qui est au campement')
    assert.equal(bo.inventory.length, had.bo[0] + opened.loots.length, 'celui qui ouvre n’a pas de part en plus de son butin')
    assert.equal(bo.gold, had.bo[1] + opened.gold)
    // la herse reste levée, dalle libre ou non, même quand plus personne n'est dessous
    bo.position = { ...state.start }
    const away = approach(run, state, mapId, coop.plate)
    engine.attemptMove(run, 'p1', -away.dx, -away.dy)
    assert.equal(gateTile(state, coop), '.', 'défi réussi : la herse ne retombe plus')
    engine.tickWorld(run, 500)
    assert.equal(gateTile(state, coop), '.', 'ni au tic suivant')
    assert.equal(coop.open, true)
    // et plus d'annonce à l'arrivée
    engine.enterHub(run, 'p1')
    ana.eventLog.length = 0
    engine.navigateToMap(run, 'p1', mapId)
    assert.ok(!ana.eventLog.some((line) => /Défi à plusieurs/.test(line)))
    assert.deepEqual(campaignProblems(engine, run), [])
  }, { count: 3 })
  assert.equal(data.GATE_TILE, '=')
})

test('un coffre de récompense donne toujours son butin : jamais piégé, jamais « béni »', () => {
  const { engine } = game
  for (let seed = 1; seed <= 60; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const me = run.players.p1
      const state = run.world.maps[me.mapId]
      for (const enemy of state.enemies) enemy.alive = false
      for (const chest of state.chests) chest.opened = true
      const chest = { id: `recompense_${seed}`, x: me.position.x, y: me.position.y, opened: false, rarityBias: 'rare', reward: true }
      state.chests.push(chest)
      const opened = engine.openNearbyChest(run, 'p1')
      assert.equal(opened.ok, true)
      assert.equal(opened.chestEvent ?? null, null, `graine ${seed} : pas de surprise`)
      assert.ok(opened.loots.length >= 1, `graine ${seed} : du butin`)
    })
  }
})

test('les deux leviers : tirés par deux joueurs à quelques secondes d’écart, la herse se lève pour de bon', () => {
  const { engine, data } = game
  assert.equal(engine.COOP_RULES.leverWindow, 6000, 'six secondes')
  withChallenge('levers', (run, state, coop, mapId) => {
    const [one, two] = coop.levers
    assert.equal(engine.floorCoopOf(run, mapId).progress, 'Leviers 0/2')
    assert.match(bump(run, state, mapId, 'p2', coop).reason, /leviers/)

    // les leviers se tirent comme les autres : il faut être à côté
    run.players.p1.position = { ...approach(run, state, mapId, one).cell }
    run.players.p2.position = { ...approach(run, state, mapId, two).cell }
    assert.ok(engine.nearbyInteractions(run, 'p1').some((entry) => entry.kind === 'lever' && entry.entity.id === one.id))
    assert.equal(engine.nearbyLever(run, 'p1').id, one.id)

    const first = engine.activateLever(run, 'p1', one.id)
    assert.deepEqual([first.ok, first.coopWaiting, first.openedPositions.length], [true, true, 0])
    assert.equal(state.levers[one.id], true)
    assert.equal(gateTile(state, coop), data.GATE_TILE, 'un seul levier ne suffit pas')
    assert.equal(engine.floorCoopOf(run, mapId).progress, 'Leviers 1/2')
    assert.match(run.players.p1.eventLog[0], /ne tient que 6 secondes/)
    assert.ok(run.players.p2.eventLog.some((line) => /tire l’autre, vite/.test(line)), 'Bo est prévenu')
    assert.equal(engine.activateLever(run, 'p1', one.id).ok, false, 'un levier tiré ne se retire pas')

    // cinq secondes plus tard, Bo tire le sien : c'est bon
    for (let n = 0; n < 10; n += 1) engine.tickWorld(run, 500)
    assert.equal(state.levers[one.id], true, 'le premier tient encore')
    const second = engine.activateLever(run, 'p2', two.id)
    assert.deepEqual([second.ok, second.coopOpened], [true, 'levers'])
    assert.deepEqual(second.openedPositions, [coop.gate])
    assert.equal(gateTile(state, coop), '.')
    assert.equal(coop.open, true)
    assert.equal(coop.status, 'active', 'le coffre attend encore')
    assert.equal(engine.floorCoopOf(run, mapId).progress, 'Herse levée')
    // elle ne retombe plus, et les leviers ne se relâchent plus
    for (let n = 0; n < 40; n += 1) engine.tickWorld(run, 500)
    assert.equal(gateTile(state, coop), '.')
    assert.deepEqual([state.levers[one.id], state.levers[two.id]], [true, true])
    assert.equal(engine.nearbyLever(run, 'p1'), null)
    // le coffre s'ouvre : défi réussi
    stepTo(run, state, mapId, 'p1', coop.gate, [coop.vault])
    // (le coffre du groupe, pas un autre qui se trouverait à côté de la herse)
    assert.equal(engine.openNearbyChest(run, 'p1', state.chests.find((chest) => chest.id === coop.chestId)).ok, true)
    assert.equal(coop.status, 'done')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('les deux leviers : trop tard, le premier se relâche ; un joueur seul ne peut pas tirer les deux', () => {
  const { engine, data } = game
  withChallenge('levers', (run, state, coop, mapId) => {
    const [one, two] = coop.levers
    run.players.p1.position = { ...approach(run, state, mapId, one).cell }
    run.players.p2.position = { ...approach(run, state, mapId, two).cell }

    // trop tard : sept secondes après
    engine.activateLever(run, 'p1', one.id)
    const events = []
    for (let n = 0; n < 14; n += 1) events.push(...engine.tickWorld(run, 500))
    assert.equal(state.levers[one.id], false, 'le levier s’est relâché')
    assert.deepEqual(events.filter((event) => event.type === 'coopLeverReset').map((event) => [event.leverId, event.mapId, event.x, event.y]), [[one.id, mapId, one.x, one.y]])
    assert.ok(run.players.p1.eventLog.some((line) => /Le levier de la réserve se relâche/.test(line)))
    const late = engine.activateLever(run, 'p2', two.id)
    assert.deepEqual([late.ok, late.coopWaiting, late.coopOpened], [true, true, undefined])
    assert.equal(gateTile(state, coop), data.GATE_TILE)
    for (let n = 0; n < 14; n += 1) engine.tickWorld(run, 500)
    assert.deepEqual([state.levers[one.id], state.levers[two.id]], [false, false])

    // Ana court de l'un à l'autre : le premier se relâche quand elle tire le second
    engine.activateLever(run, 'p1', one.id)
    run.players.p1.position = { ...approach(run, state, mapId, two).cell }
    const alone = engine.activateLever(run, 'p1', two.id)
    assert.deepEqual([alone.ok, alone.coopWaiting, alone.alone, alone.coopOpened], [true, true, true, undefined])
    assert.deepEqual([state.levers[one.id], state.levers[two.id]], [false, true])
    assert.equal(gateTile(state, coop), data.GATE_TILE, 'seule, la herse ne bouge pas')
    assert.match(run.players.p1.eventLog[0], /Un joueur seul ne peut pas tirer les deux leviers/)
    // … mais si Bo tire alors le premier, dans les temps, c'est bon
    run.players.p2.position = { ...approach(run, state, mapId, one).cell }
    engine.tickWorld(run, 1000)
    assert.equal(engine.activateLever(run, 'p2', one.id).coopOpened, 'levers')
    assert.equal(gateTile(state, coop), '.')
  })
})

test('les deux leviers : après un chargement, un levier resté tiré se relâche', () => {
  const { engine, data } = game
  withChallenge('levers', (run, state, coop, mapId) => {
    const [one, two] = coop.levers
    run.players.p1.position = { ...approach(run, state, mapId, one).cell }
    engine.activateLever(run, 'p1', one.id)
    const loaded = engine.hydrateRun(saved(run))
    const again = loaded.world.maps[mapId]
    assert.equal(again.coop.kind, 'levers')
    assert.equal(again.levers[one.id], true)
    engine.tickWorld(loaded, 300)
    assert.equal(again.levers[one.id], false, 'l’horloge ne se souvient de rien : il se relâche')
    // et un second levier tiré juste après ne compte pas pour deux
    loaded.players.p2.position = { ...approach(loaded, again, mapId, two).cell }
    assert.equal(engine.activateLever(loaded, 'p2', two.id).coopWaiting, true)
    assert.equal(again.tiles[coop.gate.y][coop.gate.x], data.GATE_TILE)
  })
})

test('la porte à deux : seul on bute dessus, à deux devant elle cède pour de bon', () => {
  const { engine, data } = game
  assert.equal(engine.COOP_RULES.doorReach, 2, 'à deux pas de la porte au plus')
  withChallenge('door', (run, state, coop, mapId) => {
    const map = engine.mapOf(run, mapId)
    const steps = (from) => {
      // les cases à `n` pas (à vol d'oiseau) de la porte, sur du sol
      const list = []
      for (let y = 0; y < map.height; y += 1) {
        for (let x = 0; x < map.width; x += 1) {
          const far = Math.abs(x - coop.gate.x) + Math.abs(y - coop.gate.y)
          if (far === from && data.mapIsWalkable(map, x, y, state.tiles) && key({ x, y }) !== key(coop.vault)) list.push({ x, y })
        }
      }
      return list
    }
    assert.equal(engine.floorCoopOf(run, mapId).progress, 'Porte close')
    // Bo est loin : Ana bute seule
    const alone = bump(run, state, mapId, 'p1', coop)
    const front = at(run, 'p1')
    assert.equal(alone.ok, false)
    assert.equal(alone.coopGate, 'door')
    assert.match(alone.reason, /il faut être deux/)
    assert.equal(gateTile(state, coop), data.GATE_TILE)

    // Bo à trois pas : trop loin
    const far = steps(3).find((cell) => key(cell) !== key(front))
    if (far) {
      run.players.p2.position = { ...far }
      assert.equal(bump(run, state, mapId, 'p1', coop).ok, false, 'à trois pas, il n’aide pas')
    }
    // Bo à terre juste à côté : il n'aide pas non plus
    // (à deux pas tout juste quand la salle le permet : c'est la limite)
    const near = [...steps(2), ...steps(1)].find((cell) => key(cell) !== key(front))
    assert.ok(near, 'une case à deux pas de la porte')
    run.players.p2.position = { ...near }
    run.players.p2.dead = true
    assert.equal(bump(run, state, mapId, 'p1', coop).ok, false, 'un joueur à terre ne pousse pas')
    run.players.p2.dead = false

    // Bo debout à deux pas : la porte cède
    run.players.p2.position = { ...near }
    const pushed = bump(run, state, mapId, 'p1', coop)
    assert.deepEqual([pushed.ok, pushed.coopOpened], [true, 'door'])
    assert.deepEqual(at(run, 'p1'), front, 'on n’a pas avancé : on a poussé')
    assert.equal(gateTile(state, coop), '.')
    assert.equal(coop.open, true)
    assert.equal(engine.floorCoopOf(run, mapId).progress, 'Porte ouverte')
    assert.ok(run.players.p2.eventLog.some((line) => /poussent ensemble la porte de pierre/.test(line)))
    // elle reste ouverte quand Bo s'en va
    run.players.p2.position = { ...state.start }
    engine.tickWorld(run, 500)
    assert.equal(gateTile(state, coop), '.')
    // on entre, on ouvre
    const approachGate = approach(run, state, mapId, coop.gate, [coop.vault])
    run.players.p1.position = { ...approachGate.cell }
    assert.equal(engine.attemptMove(run, 'p1', approachGate.dx, approachGate.dy).ok, true)
    assert.deepEqual(at(run, 'p1'), coop.gate)
    // (un coffre ordinaire peut se trouver contre la porte, de l'autre côté : on désigne celui du défi, comme le fait un clic)
    assert.equal(engine.openNearbyChest(run, 'p1', state.chests.find((chest) => chest.id === coop.chestId)).chest.id, coop.chestId)
    assert.equal(coop.status, 'done')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('le défi s’annonce à l’arrivée, reste consultable, et les invités voient la même chose', () => {
  const { engine } = game
  for (const kind of ['plate', 'levers', 'door']) {
    withChallenge(kind, (run, state, coop, mapId) => {
      const def = engine.COOP_CHALLENGES[kind]
      const line = `Défi à plusieurs — ${def.name} : ${def.text}`
      assert.ok(line.length <= 170, `${kind} : l’annonce tient en une ligne du journal (${line.length})`)
      for (const pid of run.playerOrder) {
        assert.equal(run.players[pid].eventLog.filter((entry) => entry.endsWith(line)).length, 1, `${kind} : ${pid} l’a lu une fois en arrivant`)
      }
      const view = engine.floorCoopOf(run, mapId)
      assert.deepEqual([view.id, view.name, view.text, view.status], [def.id, def.name, def.text, 'active'])
      assert.ok(view.progress.length > 0)
      // ce que reçoit un invité (une copie de la campagne) dit la même chose
      assert.deepEqual(engine.floorCoopOf(saved(run), mapId), view)
      // revenir du campement : annoncé de nouveau, mais pas deux fois de suite
      engine.enterHub(run, 'p2')
      engine.navigateToMap(run, 'p2', mapId)
      assert.equal(run.players.p2.eventLog.slice(0, 12).filter((entry) => entry.endsWith(line)).length, 1)
    })
  }
})

test('sauvegarde : le défi se recharge à l’identique ; un défi abîmé est retiré sans laisser la herse fermée', () => {
  const { engine, data } = game
  withChallenge('plate', (run, state, coop, mapId) => {
    const loaded = engine.hydrateRun(saved(run))
    assert.deepEqual(loaded.world.maps[mapId].coop, coop)
    assert.deepEqual(loaded.world.maps[mapId].tiles, state.tiles)
    assert.deepEqual(campaignProblems(engine, loaded), [])

    // herse levée au moment de la sauvegarde : elle l'est encore, puis l'horloge la rabat (personne sur la dalle)
    stepTo(run, state, mapId, 'p1', coop.plate)
    const open = saved(run)
    open.players.p1.position = { ...state.start }
    const reopened = engine.hydrateRun(open)
    assert.equal(reopened.world.maps[mapId].coop.open, true)
    engine.tickWorld(reopened, 300)
    assert.equal(reopened.world.maps[mapId].tiles[coop.gate.y][coop.gate.x], data.GATE_TILE)

    // défi d'un genre inconnu (sauvegarde d'une autre version) : retiré, la herse ouverte
    const odd = saved(run)
    odd.world.maps[mapId].coop.kind = 'catapulte'
    odd.world.maps[mapId].tiles = [...state.tiles]
    const row = odd.world.maps[mapId].tiles[coop.gate.y]
    odd.world.maps[mapId].tiles[coop.gate.y] = row.slice(0, coop.gate.x) + data.GATE_TILE + row.slice(coop.gate.x + 1)
    const fixed = engine.hydrateRun(odd)
    assert.equal(fixed.world.maps[mapId].coop, null)
    assert.equal(fixed.world.maps[mapId].tiles[coop.gate.y][coop.gate.x], '.', 'pas de herse fermée sur rien')
    assert.equal(engine.floorCoopOf(fixed, mapId), null)
  })
})

test('une ancienne sauvegarde à plusieurs se charge sans défi sur ses cartes ; les cartes suivantes en reçoivent', () => {
  const { engine, data } = game
  let later = 0
  for (let seed = 1; seed <= 30; seed += 1) {
    seeded(seed, () => {
      const run = groupOn(data.MAP_ORDER[2])
      const old = saved(run)
      for (const state of Object.values(old.world.maps)) {
        withoutCoop(state)
        delete state.coop
      }
      const tiles = saved(Object.fromEntries(Object.entries(old.world.maps).map(([mapId, state]) => [mapId, state.tiles])))
      const loaded = engine.hydrateRun(old)
      for (const [mapId, state] of Object.entries(loaded.world.maps)) {
        assert.equal(state.coop, null, `${mapId} : pas de défi ajouté au chargement`)
        assert.deepEqual(state.tiles, tiles[mapId], `${mapId} : ses cases n’ont pas bougé`)
        assert.equal(engine.floorCoopOf(loaded, mapId), null)
      }
      // on y revient, on en repart : toujours rien
      engine.enterHub(loaded, 'p1')
      engine.navigateToMap(loaded, 'p1', data.MAP_ORDER[2])
      assert.equal(loaded.world.maps[data.MAP_ORDER[2]].coop, null)
      // une carte qu'on découvre ensuite tire le sien
      for (const pid of loaded.playerOrder) engine.navigateToMap(loaded, pid, data.MAP_ORDER[3])
      if (loaded.world.maps[data.MAP_ORDER[3]].coop) later += 1
    })
  }
  assert.ok(later >= 10 && later <= 26, `les nouvelles cartes ont leur défi six fois sur dix (${later}/30)`)
})

test('une campagne solo qui devient une campagne à plusieurs : ses cartes en cours peuvent recevoir un défi', () => {
  const { engine, data } = game
  let got = 0
  let total = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const [, second, third] = data.MAP_ORDER
      engine.navigateToMap(run, 'p1', second)
      engine.navigateToMap(run, 'p1', third)
      // la deuxième carte est finie : elle n'a plus besoin d'un défi
      run.world.maps[second].bossDefeated = true
      for (const state of Object.values(run.world.maps)) assert.ok(!state.coop)
      const before = saved(run.world.maps[third])
      engine.addPlayer(run, { name: 'Bo', classId: 'mage', join: 'p1' })
      assert.equal(run.world.maps[second].coop ?? null, null, 'pas sur une carte dont le boss est tombé')
      const state = run.world.maps[third]
      total += 1
      if (!state.coop) return
      got += 1
      // Ana y était déjà : rien n'est posé sur elle, et elle l'apprend
      const ana = run.players.p1
      const mine = [state.coop.gate, state.coop.vault, state.coop.plate, ...state.coop.walls, ...(state.coop.levers ?? [])].filter(Boolean).map(key)
      assert.ok(!mine.includes(key(ana.position)), `graine ${seed} : rien sur Ana`)
      assert.ok(ana.eventLog.some((line) => /Défi à plusieurs — /.test(line)), `graine ${seed} : Ana l’apprend`)
      // ce qui existait reste en place
      for (const chest of before.chests) assert.ok(state.chests.some((entry) => entry.id === chest.id && entry.x === chest.x && entry.y === chest.y))
      assert.ok(reach(state.tiles, state.start).has(key(ana.position)), 'Ana n’est pas enfermée')
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(got >= total * 0.6 && got <= total * 0.95, `environ huit fois sur dix sur une carte du début (${got}/${total})`)
})

test('la réserve ne touche jamais un mur qu’un levier ouvrira : ni raccourci vers le coffre, ni cache enfermée', () => {
  const { engine, data } = game
  // sur les cartes à leviers et à caches : une fois tous leurs murs ouverts, la réserve n'a toujours qu'une entrée
  let seen = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const index of [5, 7, 9, 11]) {
      seeded(seed * 13 + index, () => {
        const mapId = data.MAP_ORDER[index]
        const run = groupOn(mapId)
        const state = run.world.maps[mapId]
        const coop = state.coop
        if (!coop) return
        const walls = [...(data.MAPS[mapId].levers ?? []), ...(state.cacheLevers ?? [])].flatMap((lever) => lever.opensWalls ?? [])
        const puzzle = data.MAPS[mapId].leverPuzzle?.opensWalls ?? []
        if (!walls.length && !puzzle.length) return
        seen += 1
        // (obstacles ouverts : un passage clé retarde, il ne ferme rien)
        const tiles = openPlan(state)
        for (const wall of [...walls, ...puzzle]) tiles[wall.y] = tiles[wall.y].slice(0, wall.x) + '.' + tiles[wall.y].slice(wall.x + 1)
        const open = reach(tiles, state.start)
        assert.ok(!open.has(key(coop.vault)), `${mapId}, graine ${seed * 13 + index} : aucun mur ouvert ne donne dans la réserve`)
        for (const lever of state.cacheLevers ?? []) assert.ok(open.has(key(lever.cache)), `${mapId}, graine ${seed * 13 + index} : la cache reste accessible sans passer la herse`)
      })
    }
  }
  assert.ok(seen >= 20, `des cartes à murs ouvrables ont été vues (${seen})`)

  // la règle elle-même : si tous les murs de la première partie pouvaient s'ouvrir, aucun de ses recoins
  // ne conviendrait — la réserve irait toujours dans l'autre partie
  const mapId = data.MAP_ORDER[2]
  let plain = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    const withWalls = (allOpenable) => seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      engine.navigateToMap(run, 'p1', mapId)
      const state = run.world.maps[mapId]
      const walls = []
      for (let y = 1; y < state.tiles.length - 1; y += 1) {
        for (let x = 1; x < state.tiles[y].length - 1; x += 1) if (state.tiles[y][x] === '#') walls.push({ x, y })
      }
      state.cacheLevers = allOpenable ? [{ id: 'levier_essai', x: state.start.x, y: state.start.y, opensWalls: walls, cache: walls[0] }] : []
      if (allOpenable) state.levers.levier_essai = false
      engine.addPlayer(run, { name: 'Bo', classId: 'mage', join: 'p1' })
      const coop = run.world.maps[mapId].coop
      // la réserve touche-t-elle l'un de ces murs (un mur ajouté pour elle ne compte pas) ?
      const touches = Boolean(coop) && [coop.vault, coop.gate, ...coop.walls].some((cell) => walls.some((wall) => Math.abs(wall.x - cell.x) + Math.abs(wall.y - cell.y) <= 1))
      return { coop, touches }
    })
    if (withWalls(false).touches) plain += 1
    const guarded = withWalls(true)
    assert.equal(guarded.touches, false, `graine ${seed} : pas de réserve contre un mur ouvrable (${guarded.coop ? key(guarded.coop.vault) : 'aucune'})`)
  }
  assert.ok(plain >= 5, `sans cela, les réserves se collent bien aux murs de la première partie (${plain}/40)`)
})

test('deux joueurs automatiques vivent sur des cartes à défis sans rien casser', async () => {
  const { engine, data } = game
  const { botsFor } = await import('./lib/harness.mjs')
  for (const seed of [11, 12]) {
    seeded(seed, () => {
      const holder = { run: groupOn(data.MAP_ORDER[1]) }
      const bots = botsFor(game, holder, seed)
      for (let step = 0; step < 400 && !holder.run.gameOver; step += 1) {
        for (const { bot } of bots) bot.step()
        if (step % 5 === 0) engine.tickWorld(holder.run, 400)
      }
      assert.deepEqual(campaignProblems(engine, holder.run), [], `graine ${seed}`)
      for (const state of Object.values(holder.run.world.maps)) {
        const coop = state.coop
        if (!coop) continue
        // personne n'est enfermé dans une réserve fermée
        const closed = state.tiles[coop.gate.y][coop.gate.x] === data.GATE_TILE
        for (const player of engine.playerList(holder.run)) {
          if (closed && state === holder.run.world.maps[player.mapId]) assert.notDeepEqual(player.position, coop.vault, `graine ${seed} : ${player.name} enfermé`)
        }
      }
    })
  }
})
