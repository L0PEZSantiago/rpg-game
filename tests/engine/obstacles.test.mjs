/**
 * Obstacles de la carte : ce qui barre un passage, et ce qui l'ouvre.
 *
 *   - les zones à obstacles des étages assemblés (leurs règles de dessin) ;
 *   - le passage clé : un obstacle en travers du chemin de la sortie, qu'on ouvre toujours avec ce que
 *     tout le monde a sur soi ;
 *   - LE TEST ANTI-BLOCAGE : sur beaucoup d'étages, de graines, de régions, seul et à plusieurs, on va
 *     du départ à la sortie avec les seuls outils de départ — son solveur est écrit ici, à part de
 *     celui du moteur ;
 *   - chaque obstacle, un par un : éboulis, ronces, toile, grille, gué, pont à bâtir, pont-levis, pont
 *     de cordes, galerie obscure, porte runique, rocher lourd ;
 *   - les coffres enfouis, les bourses, les recoins scellés, les passages à butin.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { calmFloor, campaignProblems, openPlan, saved, seeded, useGame } from './lib/harness.mjs'
import { GUEST_ACTIONS } from '../../src/net/coop.js'

const game = useGame()

const W = 16
const ROOM_W = 6
const ROOM_H = 4
const ORIGINS = [{ x: 1, y: 1 }, { x: 9, y: 1 }, { x: 1, y: 7 }, { x: 9, y: 7 }]
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const CLASSES = ['warrior', 'mage', 'archer', 'druid']
const key = (x, y) => `${x},${y}`
const keyOf = (cell) => key(cell.x, cell.y)
const steps = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Une campagne de `players` joueurs, tous arrivés sur la carte de rang `mapIndex`. */
function groupOn(mapIndex, players = 1) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: CLASSES[0], difficulty: 'normal' })
  for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][index - 1], classId: CLASSES[index] })
  const mapId = data.MAP_ORDER[mapIndex]
  if (mapIndex > 0) for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  return { run, mapId, mapIndex, state: run.world.maps[mapId], map: engine.mapOf(run, mapId), me: run.players.p1, bo: run.players.p2 }
}

/** Plus de monstre ordinaire, de piège, d'événement ni de règle d'étage : il ne reste que les obstacles. */
function quiet(state) {
  calmFloor(state)
  state.event = null
  state.enemies = state.enemies.filter((enemy) => enemy.isBoss)
  state.traps = []
  return state
}

/** La case d'une zone (dessinée pour le quart en haut à gauche) une fois posée dans le quart `quarter`. */
function zoneCell(quarter, x, y) {
  const origin = ORIGINS[quarter]
  return { x: origin.x + (quarter % 2 ? ROOM_W - 1 - x : x), y: origin.y + (quarter >= 2 ? ROOM_H - 1 - y : y) }
}

/**
 * Joue `body` sur un étage assemblé qui porte la zone `zoneId` : { run, state, me, at(x, y) } où
 * `at` rend la case de la zone sur la carte. L'étage est calmé (voir quiet). `accept` : écarte les
 * étages qui ne conviennent pas (par exemple ceux dont le passage clé pose son brasero dans la zone).
 */
function onZone(zoneId, body, { players = 1, accept = () => true } = {}) {
  const { data } = game
  const zone = data.ZONES.find((entry) => entry.id === zoneId)
  assert.ok(zone, `la zone « ${zoneId} » existe`)
  const maps = data.MAP_ORDER.map((id, index) => index).filter((index) => index >= Math.max(1, zone.from) && index < data.MAP_ORDER.length - 1)
  for (let seed = 1; seed <= 900; seed += 1) {
    const done = seeded(seed * 13 + 5, () => {
      const ctx = groupOn(maps[seed % maps.length], players)
      const quarter = ctx.state.assembled?.indexOf(zoneId) ?? -1
      if (quarter < 0 || !accept(ctx.state)) return false
      quiet(ctx.state)
      const at = (x, y) => zoneCell(quarter, x, y)
      for (const pid of ctx.run.playerOrder) game.engine.syncVitals(ctx.run, pid, true)
      body({ ...ctx, quarter, at })
      return true
    })
    if (done) return
  }
  assert.fail(`aucun étage assemblé avec la zone « ${zoneId} »`)
}

const place = (player, cell) => { player.position = { x: cell.x, y: cell.y } }
const tileAt = (state, cell) => state.tiles[cell.y][cell.x]
const workAt = (state, cell) => state.resources.find((entry) => entry.x === cell.x && entry.y === cell.y && game.data.OBSTACLE_WORKS[entry.type])
const gearAt = (state, cell, kind) => state.obstacles.find((entry) => entry.x === cell.x && entry.y === cell.y && (!kind || entry.kind === kind))
const lastFx = (state) => state.fx.at(-1)

/** Fait passer `ms` millisecondes par petits tics, comme celui qui héberge. */
function advance(run, ms, slice = 100) {
  const events = []
  for (let left = ms; left > 0; left -= slice) events.push(...game.engine.tickWorld(run, Math.min(slice, left)))
  return events
}

/** Les cases de sol ('.') qu'on rejoint à pied depuis `from` sur ce plan. */
function reach(tiles, from) {
  const seen = new Set([keyOf(from)])
  const queue = [[from.x, from.y]]
  while (queue.length) {
    const [x, y] = queue.pop()
    for (const [dx, dy] of AROUND) {
      if (tiles[y + dy]?.[x + dx] !== '.' || seen.has(key(x + dx, y + dy))) continue
      seen.add(key(x + dx, y + dy))
      queue.push([x + dx, y + dy])
    }
  }
  return seen
}

/** Le nombre de pas de `from` à chaque case de sol qu'on rejoint (« x,y » → pas). */
function walk(tiles, from) {
  const seen = new Map([[keyOf(from), 0]])
  const queue = [[from.x, from.y]]
  for (let at = 0; at < queue.length; at += 1) {
    const [x, y] = queue[at]
    for (const [dx, dy] of AROUND) {
      if (tiles[y + dy]?.[x + dx] !== '.' || seen.has(key(x + dx, y + dy))) continue
      seen.set(key(x + dx, y + dy), seen.get(key(x, y)) + 1)
      queue.push([x + dx, y + dy])
    }
  }
  return seen
}

/* ───────── Les données ───────── */

test('la table des obstacles : chacun a son outil, son temps, son image ; la pelle se fabrique', () => {
  const { data } = game
  assert.equal(data.OBSTACLE_TILE, '%')
  assert.deepEqual(Object.keys(data.OBSTACLE_WORKS), ['rubble', 'brambles', 'web', 'grate', 'ford', 'mound'])
  for (const [type, table] of Object.entries(data.OBSTACLE_WORKS)) {
    assert.ok(data.TOOLS[table.tool], `${type} : outil connu`)
    assert.ok(table.seconds >= 5 && table.seconds <= 14, `${type} : ${table.seconds} s, des secondes et pas des pas`)
    assert.ok(table.name && table.verb && table.cleared && table.sound && table.chips.length === 3, `${type} : nom, verbe, ligne de journal, bruitage, éclats`)
    assert.ok(existsSync(`.${table.icon}`), `l’image ${table.icon} existe`)
    assert.equal(data.WORK_TABLE[type], table)
    assert.equal(data.RESOURCE_TABLE[type], undefined, `${type} n’est pas une ressource à récolter`)
    assert.ok(Boolean(table.obstacle) !== Boolean(table.buried), `${type} : il barre le passage, ou il cache un coffre`)
  }
  // ce qui s'ouvre avec ce que tout le monde a sur soi : la pioche et la hache de départ
  const sure = Object.keys(data.OBSTACLE_WORKS).filter((type) => data.startingTools()[data.OBSTACLE_WORKS[type].tool] >= 1)
  assert.deepEqual(sure, ['rubble', 'brambles', 'web', 'grate', 'ford'])
  // la pelle : à fabriquer, comme la faucille
  assert.deepEqual([data.TOOLS.shovel.start, data.TOOLS.shovel.name, { ...data.TOOLS.shovel.craft }], [0, 'Pelle', { ore: 4, wood: 3 }])
  assert.equal(data.OBSTACLE_WORKS.mound.tool, 'shovel')
  // une explosion balaie l'éboulis ; le feu consume ronces et toiles ; rien de tel pour une grille
  assert.deepEqual(Object.keys(data.OBSTACLE_WORKS).filter((type) => data.OBSTACLE_WORKS[type].blast), ['rubble'])
  assert.deepEqual(Object.keys(data.OBSTACLE_WORKS).filter((type) => data.OBSTACLE_WORKS[type].burns), ['brambles', 'web'])
  // les obstacles à mécanisme
  assert.deepEqual(Object.keys(data.OBSTACLES), ['bridge', 'drawbridge', 'rope', 'dark', 'brazier', 'rune_door', 'slab', 'rock', 'plate', 'secret_wall'])
  assert.deepEqual(Object.keys(data.OBSTACLES).filter((kind) => data.OBSTACLES[kind].blocks), ['bridge', 'drawbridge', 'dark', 'rune_door', 'slab', 'rock', 'secret_wall'])
  for (const rule of data.PASSAGE_RULES.kinds) assert.ok(data.OBSTACLE_WORKS[rule.kind]?.obstacle || data.OBSTACLES[rule.kind]?.blocks, `passage clé « ${rule.kind} » : un obstacle qui barre`)
  // un passage clé ne demande jamais de bombe, de clé gagnée, ni d'allié
  for (const rule of data.PASSAGE_RULES.kinds) assert.ok(!['rune_door', 'slab', 'rock', 'rope'].includes(rule.kind))
  assert.deepEqual([data.PASSAGE_RULES.firstMap, data.PASSAGE_RULES.chance], ['rubble', 0.5])
})

test('les zones à obstacles respectent leurs règles de dessin', () => {
  const { data } = game
  // (les marques des salles à blocs — X Y : U * E S e — ont leurs propres règles : voir blocks.test.mjs)
  const marks = '#.~,RBWGCPQDFNTKO_HLc$vgmb^MtXY:U*ESe'
  assert.ok(data.ZONES.length >= 20, `${data.ZONES.length} zones`)
  assert.equal(new Set([...data.ZONES, ...data.ROOMS].map((entry) => entry.id)).size, data.ZONES.length + data.ROOMS.length, 'des identifiants uniques, salles comprises')
  const seen = new Set()
  for (const zone of data.ZONES) {
    const label = `zone « ${zone.id} »`
    assert.equal(zone.tiles.length, ROOM_H, label)
    assert.ok(zone.tiles.every((row) => row.length === ROOM_W && [...row].every((mark) => marks.includes(mark))), `${label} : ${ROOM_W} cases par ligne, des marques connues`)
    assert.ok(Number.isInteger(zone.from) && zone.from >= 0 && zone.from < data.MAP_ORDER.length - 1, `${label} : sort à partir d’une carte du parcours`)
    for (const row of zone.tiles) for (const mark of row) seen.add(mark)
    const at = (x, y) => zone.tiles[y]?.[x]
    // ses quatre portes sont du sol, et tout son sol ordinaire les rejoint sans franchir un obstacle
    for (const door of data.ZONE_DOORS) assert.equal(at(door.x, door.y), '.', `${label} : porte en ${door.x},${door.y}`)
    const plain = zone.tiles.map((row) => [...row].map((mark) => (mark === '.' ? '.' : '#')).join(''))
    const fromDoor = reach(plain, data.ZONE_DOORS[0])
    const floor = plain.join('').split('').filter((tile) => tile === '.').length
    assert.equal(fromDoor.size, floor, `${label} : tout son sol ordinaire se tient, portes comprises`)
    assert.ok(floor >= 10, `${label} : assez de place pour passer (${floor} cases)`)
    // obstacles ouverts, tout se rejoint : rien n'est muré pour de bon
    const opened = zone.tiles.map((row) => [...row].map((mark) => (mark === '#' || mark === '~' ? mark : '.')).join(''))
    assert.equal(reach(opened, data.ZONE_DOORS[0]).size, opened.join('').split('').filter((tile) => tile === '.').length, `${label} : obstacles ouverts, tout se rejoint`)
    // ce qui est fermé cache quelque chose : un coffre, un filon, une bourse, un tertre
    const closes = [...zone.tiles.join('')].some((mark) => 'RBWGCPQDFNKHES'.includes(mark))
    const hides = [...zone.tiles.join('')].some((mark) => 'c$vgme'.includes(mark))
    assert.ok(hides || zone.id === 'garden', `${label} : quelque chose à y gagner`)
    if (closes) {
      // le butin n'est pas sur le sol ordinaire : il est derrière l'obstacle
      zone.tiles.forEach((row, y) => [...row].forEach((mark, x) => {
        if (!'cvg'.includes(mark)) return
        assert.ok(!AROUND.some(([dx, dy]) => at(x + dx, y + dy) === '.'), `${label} : le butin en ${x},${y} est derrière l’obstacle`)
      }))
    }
    const count = (mark) => [...zone.tiles.join('')].filter((entry) => entry === mark).length
    // un levier commande un pont-levis ou une grille ; un rocher a un trajet continu vers sa dalle, et une herse
    if (count('L')) assert.ok(count('D') + count('G') >= 1, `${label} : le levier commande quelque chose`)
    if (count('D')) assert.equal(count('L'), 1, `${label} : un pont-levis a son levier`)
    if (count('N')) assert.ok(count('T') >= 1, `${label} : une galerie obscure a son brasero`)
    if (count('O')) {
      assert.deepEqual([count('O'), count('_'), count('H')], [1, 1, 1], `${label} : un rocher, une dalle, une herse`)
      const find = (mark) => { const y = zone.tiles.findIndex((row) => row.includes(mark)); return { x: zone.tiles[y].indexOf(mark), y } }
      const route = [find('O')]
      while (route.length <= count(':') + 1) {
        const last = route.at(-1)
        const steps = AROUND.filter(([dx, dy]) => {
          const x = last.x + dx
          const y = last.y + dy
          return [':', '_'].includes(at(x, y)) && !route.some(cell => cell.x === x && cell.y === y)
        })
        assert.equal(steps.length, 1, label + ' : rigole continue sans embranchement')
        const [[dx, dy]] = steps
        assert.ok(['.', ':', 'O'].includes(at(last.x - dx, last.y - dy)), label + ' : emplacement du pousseur')
        route.push({ x: last.x + dx, y: last.y + dy })
      }
      assert.deepEqual(route.at(-1), find('_'))
    }
  }
  // toute la table du cahier des charges est dessinée quelque part
  for (const mark of 'RBWGCPQDFNTKO_HLc$vgmb^MtXY:U*ESe') assert.ok(seen.has(mark), `la marque « ${mark} » sert`)
  // des zones dès la première carte assemblée, de plus en plus riches ensuite ; au moins une à plusieurs
  assert.ok(data.ZONES.filter((zone) => zone.from <= 1).length >= 6)
  assert.ok(data.ZONES.some((zone) => zone.coop))
  for (const mark of 'PDF') assert.ok(data.ZONES.some((zone) => zone.tiles.join('').includes(mark)), `les trois ponts : « ${mark} »`)
})

/* ───────── Le passage clé ───────── */

/** Le plan de l'étage, passage clé fermé pour de bon : là où il tient, plus rien ne passe. */
function shutPlan(state) {
  const rows = openPlan({ ...state, passage: null }).map((row) => [...row])
  for (const [x, y] of state.passage?.cells ?? []) rows[y][x] = '#'
  return rows.map((row) => row.join(''))
}

test('le passage clé : toujours un éboulis sur la première carte, une carte sur deux ensuite, jamais là où le temps presse', () => {
  const { engine, data } = game
  const kinds = new Map()
  let floors = 0
  let withOne = 0
  let barrels = 0
  // (cinquante graines, puis autant qu'il en faut pour voir chaque sorte de passage : la rivière à pont ne sort
  // que là où le plan s'y prête, 9 à 14 fois sur 4 803 étages — mesuré le 2026-12-17)
  const allSeen = () => data.PASSAGE_RULES.kinds.every((rule) => kinds.get(rule.kind) >= 1)
  for (let seed = 1; seed <= 300 && (seed <= 50 || !allSeen()); seed += 1) {
    for (const [mapIndex, mapId] of data.MAP_ORDER.entries()) {
      seeded(seed * 7 + mapIndex, () => {
        const { run, state, map } = groupOn(mapIndex)
        const label = `${mapId}, graine ${seed * 7 + mapIndex}`
        const passage = state.passage
        const pressed = state.modifiers.includes('thick_mist') || ['ritual', 'mist'].includes(state.event?.kind)
        if (mapIndex === 0) assert.equal(passage?.kind, 'rubble', `${label} : la première carte a toujours son éboulis`)
        if (pressed) assert.equal(passage, undefined, `${label} : pas de passage clé là où le temps presse`)
        if (mapIndex > 0 && !pressed && state.exit) {
          floors += 1
          if (passage) withOne += 1
        }
        if (!passage) {
          assert.ok(!state.resources.some((entry) => entry.passage) && !state.obstacles.some((entry) => entry.passage), `${label} : rien n’est marqué « passage »`)
          return
        }
        kinds.set(passage.kind, (kinds.get(passage.kind) ?? 0) + 1)
        const rule = data.PASSAGE_RULES.kinds.find((entry) => entry.kind === passage.kind)
        assert.ok(rule && mapIndex >= rule.from, `${label} : « ${passage.kind} » n’arrive qu’à la carte ${rule?.from + 1}`)
        const cells = passage.cells.map(([x, y]) => ({ x, y }))
        assert.ok(cells.length >= 1 && cells.length <= data.PASSAGE_RULES.lineMax, `${label} : ${cells.length} case(s)`)
        if (rule.single) assert.equal(cells.length, 1, `${label} : une grille tient sur une case`)
        if (rule.max) assert.ok(cells.length <= rule.max)
        // il barre toutes les routes : fermé pour de bon, la sortie ne se rejoint plus
        const shut = shutPlan(state)
        const near = walk(shut, state.start)
        assert.ok(!near.has(keyOf(state.exit)), `${label} : le passage clé coupe bien le chemin de la sortie`)
        assert.ok(reach(openPlan(state), state.start).has(keyOf(state.exit)), `${label} : ouvert, on passe`)
        // ni au départ, ni sur la sortie ; de la place du côté du départ
        const open = walk(openPlan(state), state.start)
        for (const cell of cells) {
          assert.ok(open.get(keyOf(cell)) >= data.PASSAGE_RULES.startDistance, `${label} : à ${open.get(keyOf(cell))} pas du départ`)
          assert.ok(steps(cell, state.exit) >= 2 || !near.has(keyOf(cell)), `${label} : pas contre la sortie`)
        }
        assert.ok(near.size >= data.PASSAGE_RULES.nearMin, `${label} : ${near.size} cases du côté du départ`)
        // chaque case du passage porte son obstacle, marqué « clé », et rien d'autre
        const marked = [...state.resources.filter((entry) => entry.passage === 'key'), ...state.obstacles.filter((entry) => entry.passage === 'key')]
        for (const entry of marked) assert.ok(cells.some((cell) => cell.x === entry.x && cell.y === entry.y), `${label} : ${entry.type ?? entry.kind} est sur le passage`)
        const others = [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.enemies, ...state.traps, ...state.barrels, ...state.cracks]
        for (const other of others.filter(Boolean)) assert.ok(!cells.some((cell) => cell.x === other.x && cell.y === other.y), `${label} : rien d’autre sur une case du passage`)
        if (['rubble', 'brambles', 'web', 'grate'].includes(passage.kind)) {
          assert.equal(marked.length, cells.length)
          for (const entry of marked) assert.deepEqual([entry.type, entry.charges, tileAt(state, entry)], [passage.kind, 1, data.OBSTACLE_TILE], label)
        } else if (passage.kind === 'bridge') {
          // une rivière : un pont à bâtir avec du bois ; sans bois, un gué à combler à la pioche
          assert.ok(cells.length >= 2, `${label} : une rivière fait au moins deux cases`)
          for (const cell of cells) assert.equal(tileAt(state, cell), '~', label)
          assert.deepEqual(marked.map((entry) => entry.kind ?? entry.type).sort(), ['bridge', 'ford'], `${label} : un pont et un gué`)
          assert.deepEqual({ ...state.obstacles.find((entry) => entry.passage === 'key').cost }, { wood: data.OBSTACLE_RULES.bridgeWood })
        } else if (passage.kind === 'drawbridge') {
          for (const cell of cells) assert.equal(tileAt(state, cell), '~', label)
          const bridge = state.obstacles.find((entry) => entry.kind === 'drawbridge' && entry.passage === 'key')
          const lever = state.obstacleLevers.find((entry) => entry.opens === bridge.id)
          // son levier est du côté du départ, à portée de main
          assert.ok(lever && AROUND.some(([dx, dy]) => near.has(key(lever.x + dx, lever.y + dy))), `${label} : le levier du pont-levis est du côté du départ`)
          assert.equal(state.levers[lever.id], false)
        } else if (passage.kind === 'dark') {
          const dark = state.obstacles.filter((entry) => entry.kind === 'dark' && entry.passage === 'key')
          assert.equal(dark.length, cells.length)
          assert.equal(new Set(dark.map((entry) => entry.group)).size, 1, `${label} : une seule galerie`)
          // un brasero du côté du départ, et la galerie à moins d'une torche de lui
          const braziers = state.obstacles.filter((entry) => entry.kind === 'brazier')
          const lit = braziers.some((brazier) => AROUND.some(([dx, dy]) => {
            const from = { x: brazier.x + dx, y: brazier.y + dy }
            if (!near.has(keyOf(from))) return false
            const around = walk(shut, from)
            return dark.some((cell) => AROUND.some(([ex, ey]) => (around.get(key(cell.x + ex, cell.y + ey)) ?? 99) < data.OBSTACLE_RULES.torchSteps))
          }))
          assert.ok(lit, `${label} : un brasero à portée de torche, du côté du départ`)
        }
        barrels += state.barrels.filter((barrel) => barrel.passage).length
        for (const barrel of state.barrels.filter((entry) => entry.passage)) {
          assert.equal(passage.kind, 'rubble', `${label} : le tonneau ne vient que devant un éboulis`)
          assert.ok(cells.some((cell) => steps(cell, barrel) === 1) && near.has(keyOf(barrel)), `${label} : le tonneau est contre l’éboulis, du côté du départ`)
        }
        assert.equal(engine.exitStaysOpen(run, mapId), true, label)
        assert.deepEqual(campaignProblems(engine, run), [], label)
        assert.equal(map.id, mapId)
      })
    }
  }
  const share = withOne / floors
  assert.ok(share > 0.36 && share < 0.56, `une carte sur deux, un peu moins là où le plan ne s’y prête pas (${withOne}/${floors})`)
  for (const rule of data.PASSAGE_RULES.kinds) assert.ok(kinds.get(rule.kind) >= 1, `le passage « ${rule.kind} » sort (${kinds.get(rule.kind) ?? 0})`)
  assert.ok(barrels >= 5, `des tonneaux devant les éboulis (${barrels})`)
})

/* ───────── Le test anti-blocage ───────── */

/**
 * Le solveur du test, écrit à part de celui du moteur : les cases qu'on rejoint depuis `froms` avec ce
 * que tout le monde a toujours sur soi, et rien d'autre.
 *   - la pioche et la hache de départ : éboulis, ronces, toiles, grilles, gués — s'ils sont à portée de main ;
 *   - un levier qu'on atteint ouvre ce qu'il commande (mur, pont-levis, grille) ; une énigme à leviers
 *     s'ouvre quand tous ses leviers s'atteignent ;
 *   - une galerie obscure s'éclaire si un brasero qu'on atteint est à moins d'une torche d'elle ;
 *   - la herse d'un piège se relève toute seule.
 * Jamais : une bombe (murs fissurés), du bois (ponts à bâtir), une pelle, une clé gagnée (porte
 * runique), un allié (rocher, réserve à plusieurs). Un pont de cordes compte pour rompu.
 */
function sureReach(run, mapId, froms) {
  const { engine, data } = game
  const state = run.world.maps[mapId]
  const map = engine.mapOf(run, mapId)
  const grid = state.tiles.map((row) => [...row])
  for (const trap of state.traps ?? []) {
    if (trap.type === 'gate' && trap.gate && grid[trap.gate.y]?.[trap.gate.x] === data.GATE_TILE) grid[trap.gate.y][trap.gate.x] = '.'
  }
  for (const rope of state.obstacles.filter((entry) => entry.kind === 'rope')) grid[rope.y][rope.x] = '~'
  const tools = data.startingTools()
  const works = state.resources.filter((entry) => entry.charges > 0 && data.OBSTACLE_WORKS[entry.type]?.obstacle && tools[data.OBSTACLE_WORKS[entry.type].tool] >= 1)
  const levers = [
    ...(map.levers ?? []).filter(() => !map.leverPuzzle).map((lever) => ({ at: lever, walls: lever.opensWalls ?? [] })),
    ...(state.cacheLevers ?? []).map((lever) => ({ at: lever, walls: lever.opensWalls ?? [] })),
    ...(state.obstacleLevers ?? []).map((lever) => ({ at: lever, opens: lever.opens })),
  ]
  const darks = state.obstacles.filter((entry) => entry.kind === 'dark' && !entry.open)
  const braziers = state.obstacles.filter((entry) => entry.kind === 'brazier')
  const open = (cell) => {
    if (grid[cell.y]?.[cell.x] === undefined || grid[cell.y][cell.x] === '.') return false
    grid[cell.y][cell.x] = '.'
    return true
  }
  for (;;) {
    const tiles = grid.map((row) => row.join(''))
    const seen = new Set()
    for (const from of froms) for (const cell of reach(tiles, from)) seen.add(cell)
    const near = (cell) => AROUND.some(([dx, dy]) => seen.has(key(cell.x + dx, cell.y + dy)))
    let changed = false
    for (const work of works) if (near(work)) changed = open(work) || changed
    for (const lever of levers) {
      if (!near(lever.at) && !seen.has(keyOf(lever.at))) continue
      for (const wall of lever.walls ?? []) changed = open(wall) || changed
      const target = [...state.obstacles, ...state.resources].find((entry) => entry.id === lever.opens)
      if (target && (target.kind === 'drawbridge' || target.type === 'grate') && !(target.open || target.cleared)) changed = open(target) || changed
    }
    if (map.leverPuzzle && (map.levers ?? []).every((lever) => near(lever) || seen.has(keyOf(lever)))) {
      for (const wall of map.leverPuzzle.opensWalls ?? []) changed = open(wall) || changed
    }
    for (const dark of darks) {
      if (grid[dark.y][dark.x] === '.' || !near(dark)) continue
      const lit = braziers.some((brazier) => AROUND.some(([dx, dy]) => {
        const from = { x: brazier.x + dx, y: brazier.y + dy }
        if (!seen.has(keyOf(from))) return false
        const around = walk(tiles, from)
        return AROUND.some(([ex, ey]) => (around.get(key(dark.x + ex, dark.y + ey)) ?? 99) < data.OBSTACLE_RULES.torchSteps)
      }))
      // (la galerie s'éclaire tout entière)
      if (lit) for (const cell of darks.filter((entry) => entry.group === dark.group)) changed = open(cell) || changed
    }
    if (!changed) return seen
  }
}

test('anti-blocage : sur chaque région, seul ou à plusieurs, la sortie se rejoint avec les seuls outils de départ', () => {
  const { engine, data } = game
  const stats = { floors: 0, passages: 0, zones: 0, wide: 0, assembled: 0 }
  for (let seed = 1; seed <= 24; seed += 1) {
    for (const [mapIndex, mapId] of data.MAP_ORDER.entries()) {
      for (const players of [1, 2, 3, 4]) {
        // (seul : toutes les graines ; à plusieurs : une sur deux, les cartes agrandies coûtent plus cher à créer)
        if (players > 1 && (seed + players) % 2) continue
        seeded(seed * 101 + mapIndex * 7 + players, () => {
          const { run, state } = groupOn(mapIndex, players)
          const label = `${mapId}, graine ${seed * 101 + mapIndex * 7 + players}, ${players} joueur(s)`
          stats.floors += 1
          if (state.passage) stats.passages += 1
          if (state.assembled) stats.assembled += 1
          stats.zones += state.obstacles.length ? 1 : 0
          // agrandir la carte réussit toujours : une partie par joueur présent
          const canWiden = data.MAPS[mapId].exit && !data.MAPS[mapId].noVariants
          if (players > 1 && canWiden) {
            assert.equal(state.width, W * players, `${label} : une partie par joueur`)
            stats.wide += 1
          }
          if (!state.exit) return
          const everyone = run.playerOrder.map((pid) => run.players[pid].position)
          // du départ, puis de là où chacun se trouve : la sortie, le boss, et les uns les autres
          const fromStart = sureReach(run, mapId, [state.start])
          assert.ok(fromStart.has(keyOf(state.exit)), `${label} : la sortie se rejoint depuis le départ`)
          for (const position of everyone) {
            const mine = sureReach(run, mapId, [position])
            assert.ok(mine.has(keyOf(state.exit)), `${label} : la sortie se rejoint depuis ${keyOf(position)}`)
            assert.ok(mine.has(keyOf(state.start)), `${label} : on revient au départ depuis ${keyOf(position)}`)
          }
          const boss = state.enemies.find((enemy) => enemy.isBoss && enemy.alive)
          if (boss) assert.ok(AROUND.some(([dx, dy]) => fromStart.has(key(boss.x + dx, boss.y + dy))) || fromStart.has(keyOf(boss)), `${label} : le boss s’atteint`)
          // ceux qu'il faut voir pour avancer dans l'histoire s'atteignent aussi
          for (const npc of state.npcs.filter((entry) => entry.role === 'quest' || entry.artisan)) {
            assert.ok(AROUND.some(([dx, dy]) => fromStart.has(key(npc.x + dx, npc.y + dy))), `${label} : ${npc.name} s’atteint`)
          }
          // le moteur dit la même chose
          assert.equal(engine.exitStaysOpen(run, mapId), true, `${label} : le moteur est d’accord`)
        })
      }
    }
  }
  assert.ok(stats.floors >= 900, `${stats.floors} étages essayés`)
  assert.ok(stats.passages >= 250 && stats.zones >= 200 && stats.wide >= 300 && stats.assembled >= 250, JSON.stringify(stats))
})

/* ───────── Le test anti-contournement ───────── */

/** Les marques d'une zone qui ferment quelque chose, et ce que le moteur pose dessus. */
const GATE_MARKS = 'RBWGCPQDFNKHOES'
const MARK_ENTITY = { R: 'rubble', B: 'brambles', W: 'web', G: 'grate', P: 'bridge', Q: 'bridge', D: 'drawbridge', F: 'rope', N: 'dark', K: 'rune_door', H: 'slab', O: 'rock', E: 'drawbridge', S: 'secret_wall' }

/** Les cases de sol ('.') qu'on rejoint depuis l'une des cases `froms`. */
function reachAll(tiles, froms) {
  const seen = new Set()
  for (const from of froms) {
    if (tiles[from.y]?.[from.x] !== '.' || seen.has(keyOf(from))) continue
    for (const cell of reach(tiles, from)) seen.add(cell)
  }
  return seen
}

/**
 * Le pire des cas pour un obstacle : tout ce qui s'ouvre sur l'étage est ouvert — obstacles des zones et
 * du passage clé, recoins, murs fissurés (une bombe), murs à levier, herses, réserve à plusieurs —, et tous
 * les blocs poussés ailleurs (leur case redevient du sol), sauf les cases de `shut`, murées. Si ce qu'elles ferment se rejoint quand même, on les contourne.
 */
function allOpenBut(run, mapId, shut) {
  const { engine, data } = game
  const state = run.world.maps[mapId]
  const map = engine.mapOf(run, mapId)
  const rows = state.tiles.map((row) => [...String(row)].map((tile) => (tile === data.GATE_TILE ? '.' : tile)))
  const open = (cell) => {
    if (cell && rows[cell.y]?.[cell.x] !== undefined) rows[cell.y][cell.x] = '.'
  }
  for (const entry of state.obstacles) open(entry)
  for (const entry of state.resources) if (data.WORK_TABLE[entry.type]?.obstacle) open(entry)
  for (const crack of state.cracks ?? []) open(crack)
  for (const lever of [...(map.levers ?? []), ...(state.cacheLevers ?? []), ...(state.coop?.levers ?? [])]) for (const wall of lever.opensWalls ?? []) open(wall)
  for (const wall of map.leverPuzzle?.opensWalls ?? []) open(wall)
  open(state.coop?.gate)
  for (const block of state.blocks ?? []) open(block)
  for (const cell of shut) rows[cell.y][cell.x] = '#'
  return rows.map((row) => row.join(''))
}

/**
 * Les zones d'un étage, partie par partie : celles de sa première partie (state.assembled), et celles
 * des parties ajoutées, reconnues à leurs marques — chaque obstacle dessiné porte le sien. Pour chacune :
 * ses obstacles (`gates`) et ce qu'ils enferment d'après son dessin (`guarded`).
 */
function zonesOf(state) {
  const { data } = game
  const parts = Math.round(String(state.tiles[0]).length / W)
  const tileOf = (mark) => (mark === '#' || mark === 'C' || mark === 'S' ? '#' : '~PQDE'.includes(mark) ? '~' : 'RBWGNKHOXY'.includes(mark) ? data.OBSTACLE_TILE : '.')
  const list = []
  for (let part = 0; part < parts; part += 1) {
    for (let quarter = 0; quarter < 4; quarter += 1) {
      const cellOf = (x, y) => ({ x: part * W + ORIGINS[quarter].x + (quarter % 2 ? ROOM_W - 1 - x : x), y: ORIGINS[quarter].y + (quarter >= 2 ? ROOM_H - 1 - y : y) })
      const holds = (cell, mark) => {
        const here = (entry) => entry.x === cell.x && entry.y === cell.y
        if (mark === 'C') return (state.cracks ?? []).some((crack) => here(crack) && crack.hides === 'room')
        return state.resources.some((entry) => here(entry) && entry.type === MARK_ENTITY[mark]) || state.obstacles.some((entry) => here(entry) && entry.kind === MARK_ENTITY[mark])
      }
      const drawn = (zone) => [...zone.tiles.join('')].some((mark) => GATE_MARKS.includes(mark)) && zone.tiles.every((row, y) => [...row].every((mark, x) => {
        if (mark === '#' || mark === '.') return true
        const cell = cellOf(x, y)
        return state.tiles[cell.y][cell.x] === tileOf(mark) && (!GATE_MARKS.includes(mark) || holds(cell, mark))
      }))
      // (deux zones peuvent se ressembler : celle qui a le plus de marques reconnues est la bonne)
      const marked = (entry) => [...entry.tiles.join('')].filter((mark) => mark !== '#' && mark !== '.').length
      const zone = part === 0 ? data.ZONES.find((entry) => entry.id === state.assembled?.[quarter]) : data.ZONES.filter(drawn).sort((a, b) => marked(b) - marked(a))[0]
      if (!zone) continue
      // ce qu'enferment ses obstacles : le sol que ses portes ne rejoignent pas, eux fermés
      const plan = zone.tiles.map((row) => [...row].map((mark) => (mark === '#' || mark === '~' || GATE_MARKS.includes(mark) ? '#' : '.')).join(''))
      const fromDoors = reachAll(plan, data.ZONE_DOORS)
      const gates = []
      const guarded = []
      zone.tiles.forEach((row, y) => [...row].forEach((mark, x) => {
        if (GATE_MARKS.includes(mark)) gates.push(cellOf(x, y))
        else if (plan[y][x] === '.' && !fromDoors.has(key(x, y))) guarded.push(cellOf(x, y))
      }))
      if (gates.length) list.push({ id: zone.id, where: `partie ${part + 1}, quart ${quarter}`, gates, guarded })
    }
  }
  return list
}

/**
 * Ce qui se contourne sur la carte `mapId` (liste vide si rien) — à pied, avec une bombe, avec un levier :
 *   - le passage clé, tant qu'il tient : tout le reste ouvert, la sortie ne se rejoint pas ; et personne
 *     n'est déjà de l'autre côté ;
 *   - chaque zone : tout le reste ouvert, ce qu'elle enferme ne se rejoint ni du départ ni de là où
 *     sont les joueurs ;
 *   - chaque recoin scellé : de même pour son coffre ;
 *   - et personne n'est posé là où l'on ne marche pas depuis le départ, obstacles tels qu'ils sont
 *     (un pont de cordes tendu y compte pour rompu : il cède derrière qui le passe).
 */
function bypassesOn(run, mapId) {
  const { data } = game
  const state = run.world.maps[mapId]
  const found = []
  const players = Object.values(run.players).filter((player) => player.mapId === mapId && player.position && !player.dead)
  const froms = [state.start, ...players.map((player) => player.position)]
  const now = state.tiles.map((row) => [...String(row)])
  for (const rope of state.obstacles.filter((entry) => entry.kind === 'rope' && entry.open)) now[rope.y][rope.x] = '~'
  const walkable = reach(now.map((row) => row.join('')), state.start)
  for (const player of players) if (!walkable.has(keyOf(player.position))) found.push(`${player.id} est posé en ${keyOf(player.position)}, derrière un obstacle`)
  const standing = [...state.resources.filter((entry) => entry.passage === 'key' && entry.charges > 0), ...state.obstacles.filter((entry) => entry.passage === 'key' && !entry.open)]
  if (state.passage && state.exit && standing.length) {
    const near = reach(allOpenBut(run, mapId, state.passage.cells.map(([x, y]) => ({ x, y }))), state.start)
    if (near.has(keyOf(state.exit))) found.push(`le passage clé (${state.passage.kind}) se contourne`)
    for (const player of players) if (!near.has(keyOf(player.position))) found.push(`${player.id} est déjà au-delà du passage clé (${state.passage.kind})`)
  }
  for (const zone of zonesOf(state)) {
    const outside = reachAll(allOpenBut(run, mapId, zone.gates), froms)
    const leak = zone.guarded.filter((cell) => outside.has(keyOf(cell)))
    if (leak.length) found.push(`la zone « ${zone.id} » (${zone.where}) se contourne : ${leak.map(keyOf).join(' ')}`)
  }
  for (const chest of state.chests.filter((entry) => String(entry.id).startsWith('chest_nook'))) {
    const sills = state.resources.filter((entry) => ['rubble', 'brambles', 'web'].includes(entry.type) && !entry.passage && steps(entry, chest) === 1)
    if (sills.length && reachAll(allOpenBut(run, mapId, sills), froms).has(keyOf(chest))) found.push(`le recoin scellé en ${keyOf(chest)} se contourne`)
  }
  return found
}

test('jamais contourné : passage clé, zones et recoins tiennent — à pied, par une bombe et un levier, en arrivant à plusieurs, quand la carte s’agrandit', () => {
  const { engine, data } = game
  const stats = { floors: 0, passages: 0, zones: 0, nooks: 0, arrivals: 0, wide: 0 }
  for (let seed = 1; seed <= 8; seed += 1) {
    for (const [mapIndex, mapId] of data.MAP_ORDER.entries()) {
      for (const players of [1, 2, 3, 4]) {
        const label = `${mapId}, graine ${seed * 977 + mapIndex * 31 + players}, ${players} joueur(s)`
        seeded(seed * 977 + mapIndex * 31 + players, () => {
          // l'hôte arrive sur la carte, les autres le rejoignent : chacun est posé loin des autres
          const run = engine.createRun({ name: 'Ana', classId: CLASSES[0], difficulty: 'normal' })
          if (mapIndex > 0) engine.navigateToMap(run, 'p1', mapId)
          for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][index - 1], classId: CLASSES[index], join: 'p1' })
          // … et l'un d'eux s'en va puis revient : il est posé de nouveau
          if (players > 1) {
            engine.setPlayerPresence(run, 'p2', false)
            engine.setPlayerPresence(run, 'p2', true, { join: 'p1' })
          }
          const state = run.world.maps[mapId]
          stats.floors += 1
          if (state.passage) stats.passages += 1
          stats.zones += zonesOf(state).length
          stats.nooks += state.chests.filter((chest) => String(chest.id).startsWith('chest_nook')).length
          stats.arrivals += players - 1
          if (state.width > W) stats.wide += 1
          assert.deepEqual(bypassesOn(run, mapId), [], label)
          // la première carte, visitée par l'hôte puis agrandie quand les autres sont arrivés
          if (mapIndex > 0) assert.deepEqual(bypassesOn(run, data.MAP_ORDER[0]), [], `${label} : ${data.MAP_ORDER[0]}, agrandie`)
        })
      }
    }
  }
  assert.ok(stats.floors >= 500 && stats.passages >= 200 && stats.zones >= 400 && stats.nooks >= 80 && stats.arrivals >= 700 && stats.wide >= 300, JSON.stringify(stats))
})

test('jamais contourné : un étage créé d’emblée pour plusieurs joueurs (ses parties percées à sa création)', () => {
  const { engine, data } = game
  // (graine 19, abyssal_archive à trois : le seul couloir possible longeait un mur fissuré ouvrant au-delà
  // de la grille — le mur ne tombe plus ; sans cela, la carte ne s'agrandissait pas, ou la grille se contournait)
  const cases = [[19, 'abyssal_archive', 3]]
  for (let seed = 1; seed <= 6; seed += 1) {
    for (const mapId of data.MAP_ORDER.slice(1)) for (const players of [2, 3, 4]) cases.push([seed * 7 + players, mapId, players])
  }
  let wide = 0
  for (const [seed, mapId, players] of cases) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: CLASSES[0], difficulty: 'normal' })
      for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][index - 1], classId: CLASSES[index] })
      for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
      const state = run.world.maps[mapId]
      const label = `${mapId}, graine ${seed}, ${players} joueurs`
      if (data.MAPS[mapId].noVariants !== true && state.width === W * players) wide += 1
      if (seed === 19 && mapId === 'abyssal_archive') assert.equal(state.width, W * 3, `${label} : la carte s’agrandit`)
      assert.deepEqual(bypassesOn(run, mapId), [], label)
    })
  }
  assert.ok(wide > cases.length * 0.8, `${wide} cartes agrandies sur ${cases.length}`)
})

/* ───────── Jamais contourné, même à la bombe : tous les murs ordinaires tombent ───────── */

/** Une bombe posée pour de bon sur la case `cell`, et qui saute tout de suite : rend le compte rendu de l'explosion. */
function blastAt(run, mapId, cell) {
  const { engine } = game
  const me = run.players.p1
  const back = { ...me.position }
  place(me, cell)
  me.materials.bomb = 1
  const placed = engine.placeBomb(run, 'p1')
  place(me, back)
  if (!placed.ok) return null
  // (la mèche est au bout : le prochain tic de l'horloge fait sauter la charge)
  run.clock.maps[mapId].bombs[placed.bomb.id] = run.clock.t
  const blast = engine.tickWorld(run, 1).find((event) => event.type === 'blast' && event.mapId === mapId)?.blast ?? null
  engine.syncVitals(run, 'p1', true)
  return blast
}

/**
 * Le pire des démolisseurs : il pose une bombe sur chaque case de sol de la carte dont le souffle
 * touche un mur — y compris là où il n'est pas encore allé —, et recommence tant qu'un mur tombe.
 * `spare` : il épargne ce qu'une explosion ouvre d'ordinaire (éboulis, ronces, toiles, tonneaux), pour
 * que passage clé, zones et recoins restent fermés jusqu'au bout — c'est là qu'on voit s'ils tiennent.
 * Rend { fallen, held, blasts }.
 */
function bombEverywhere(run, mapId, { spare = true } = {}) {
  const { data } = game
  const state = run.world.maps[mapId]
  const stats = { fallen: 0, held: 0, blasts: 0 }
  if (spare) state.barrels = []
  const opens = (cell) => state.resources.some((entry) => entry.x === cell.x && entry.y === cell.y && entry.charges > 0 && (data.WORK_TABLE[entry.type]?.blast || data.WORK_TABLE[entry.type]?.burns))
  let solid = new Set()
  let proven = false
  for (let pass = 0; pass < 80; pass += 1) {
    let changed = false
    for (let y = 0; y < state.tiles.length; y += 1) {
      for (let x = 0; x < state.tiles[y].length; x += 1) {
        if (state.tiles[y][x] !== '.') continue
        const walls = []
        let spared = false
        for (const [dx, dy] of AROUND) {
          for (let n = 1; n <= data.BOMB_RULES.reach; n += 1) {
            const cell = { x: x + dx * n, y: y + dy * n }
            const tile = state.tiles[cell.y]?.[cell.x]
            if (tile === '.') continue
            if (tile === '#' && !solid.has(keyOf(cell)) && !state.cracks.some((crack) => !crack.broken && crack.x === cell.x && crack.y === cell.y)) walls.push(cell)
            if (spare && (opens(cell) || state.cracks.some((crack) => !crack.broken && crack.x === cell.x && crack.y === cell.y))) spared = true
            break
          }
        }
        if (!walls.length || spared) continue
        const blast = blastAt(run, mapId, { x, y })
        assert.ok(blast, `une bombe saute en ${x},${y}`)
        stats.blasts += 1
        for (const wall of walls) {
          const fell = tileAt(state, wall) === '.'
          // le compte rendu dit la même chose que la carte
          assert.equal(blast.walls.some(([wx, wy]) => wx === wall.x && wy === wall.y), fell, `mur ${keyOf(wall)} : tombé = ${fell}`)
          assert.equal(blast.bounced.some(([wx, wy]) => wx === wall.x && wy === wall.y), !fell, `mur ${keyOf(wall)} : la bombe ricoche = ${!fell}`)
          if (fell) {
            stats.fallen += 1
            changed = true
          } else {
            solid.add(keyOf(wall))
          }
        }
      }
    }
    if (changed) {
      proven = false
      continue
    }
    // plus rien ne tombe : un dernier tour sur tous les murs, y compris ceux qui avaient tenu
    if (proven) break
    proven = true
    stats.held = solid.size
    solid = new Set()
  }
  assert.ok(proven, 'les explosions finissent par ne plus rien abattre')
  return stats
}

/**
 * Ce qui, de la carte, ne doit jamais bouger sous les bombes : son bord, et les murs de la salle du boss
 * (un mur fissuré y garde son rôle : il cède, et livre sa niche).
 */
function standingWalls(state) {
  const walls = []
  state.tiles.forEach((row, y) => [...row].forEach((tile, x) => {
    const edge = x === 0 || y === 0 || y === state.tiles.length - 1 || x === row.length - 1
    const boss = (state.bossRooms ?? []).some((room) => x >= room.x && x < room.x + room.width && y >= room.y && y < room.y + room.height)
    const cracked = (state.cracks ?? []).some((crack) => crack.x === x && crack.y === y)
    if (tile === '#' && (edge || boss) && !cracked) walls.push(key(x, y))
  }))
  return walls
}

/**
 * Ce qui se contourne après des explosions. Ce que le souffle a ouvert pour de bon — l'éboulis ou les
 * ronces d'un passage clé, d'une zone, d'un recoin — n'est plus à contourner : on passe par la brèche.
 */
function bypassesAfterBombs(run, mapId) {
  const state = run.world.maps[mapId]
  const breached = (cells) => cells.some((cell) => state.tiles[cell.y][cell.x] === '.')
  const open = []
  if (breached((state.passage?.cells ?? []).map(([x, y]) => ({ x, y })))) open.push('passage clé')
  for (const zone of zonesOf(state)) if (breached(zone.gates)) open.push(`la zone « ${zone.id} » (${zone.where})`)
  for (const chest of state.chests.filter((entry) => String(entry.id).startsWith('chest_nook'))) {
    if (breached(state.resources.filter((entry) => ['rubble', 'brambles', 'web'].includes(entry.type) && !entry.passage && steps(entry, chest) === 1))) open.push(`le recoin scellé en ${keyOf(chest)}`)
  }
  return bypassesOn(run, mapId).filter((line) => !open.some((name) => line.includes(name)))
}

/** Le sol qu'on rejoint depuis le départ, tout ce qui s'ouvre étant ouvert (obstacles, fissures, murs à levier, herses). */
const openReach = (run, mapId) => reach(allOpenBut(run, mapId, []), run.world.maps[mapId].start)

/**
 * Sur la carte `mapId`, où l'hôte se trouve : toutes les bombes du monde ne contournent rien. Rend ce
 * qu'elles ont abattu.
 */
function demolish(run, mapId, label, options) {
  const { engine } = game
  const state = run.world.maps[mapId]
  calmFloor(state)
  state.event = null
  state.enemies = []
  const floor = new Set()
  state.tiles.forEach((row, y) => [...row].forEach((tile, x) => { if (tile === '.') floor.add(key(x, y)) }))
  const before = { standing: standingWalls(state), reach: [...openReach(run, mapId)].filter((cell) => floor.has(cell)).sort() }
  const stats = bombEverywhere(run, mapId, options)
  assert.deepEqual(bypassesAfterBombs(run, mapId), [], `${label} : après les bombes`)
  assert.deepEqual(standingWalls(state), before.standing, `${label} : le bord et la salle du boss n’ont pas bougé`)
  // rien de ce qu'on ne rejoignait pas — même tout ouvert — ne se rejoint à présent (une cache, une réserve, une poche de roche)
  assert.deepEqual([...openReach(run, mapId)].filter((cell) => floor.has(cell)).sort(), before.reach, `${label} : aucune poche de roche ne s’est ouverte`)
  // les gravats : un par mur tombé, sur du sol
  assert.equal(state.brokenWalls.length, new Set(state.brokenWalls.map(([x, y]) => key(x, y))).size, `${label} : pas de gravats en double`)
  // (sur du sol, ou sous ce qu'on y a posé depuis : la herse d'un défi à plusieurs — jamais dans un mur)
  assert.ok(state.brokenWalls.every(([x, y]) => state.tiles[y][x] !== '#'), `${label} : pas de gravats dans un mur`)
  if (state.exit) assert.equal(engine.exitStaysOpen(run, mapId), true, `${label} : la sortie se rejoint toujours`)
  return stats
}

test('jamais contourné, même à la bombe : tous les murs ordinaires abattus, passage clé, zones et recoins tiennent', () => {
  const { engine, data } = game
  const stats = { floors: 0, passages: 0, zones: 0, nooks: 0, fallen: 0, held: 0, blasts: 0, wide: 0 }
  const add = (more) => { for (const [name, value] of Object.entries(more)) stats[name] += value }
  for (let seed = 1; seed <= 5; seed += 1) {
    for (const [mapIndex, mapId] of data.MAP_ORDER.entries()) {
      for (const players of [1, 2, 4]) {
        if (players > 1 && (seed + mapIndex + players) % 3) continue
        const number = seed * 613 + mapIndex * 29 + players
        const label = `${mapId}, graine ${number}, ${players} joueur(s)`
        seeded(number, () => {
          const run = engine.createRun({ name: 'Ana', classId: CLASSES[0], difficulty: 'normal' })
          if (mapIndex > 0) engine.navigateToMap(run, 'p1', mapId)
          const state = run.world.maps[mapId]
          stats.floors += 1
          if (state.passage) stats.passages += 1
          stats.zones += zonesOf(state).length
          stats.nooks += state.chests.filter((chest) => String(chest.id).startsWith('chest_nook')).length
          // seul d'abord : tout ce qui peut tomber tombe (une graine sur deux, les bombes ouvrent aussi éboulis et ronces)
          add(demolish(run, mapId, label, { spare: seed % 2 === 1 }))
          if (players === 1) return
          // puis les autres arrivent : la carte s'agrandit sur ses murs abattus, et l'on recommence
          for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][index - 1], classId: CLASSES[index], join: 'p1' })
          if (state.width > W) stats.wide += 1
          assert.deepEqual(bypassesAfterBombs(run, mapId), [], `${label} : la carte agrandie sur ses murs abattus`)
          add(demolish(run, mapId, `${label}, agrandie`, { spare: seed % 2 === 1 }))
        })
      }
    }
  }
  assert.ok(stats.floors >= 140 && stats.passages >= 50 && stats.zones >= 50 && stats.nooks >= 25 && stats.wide >= 50, JSON.stringify(stats))
  // les murs tombent pour de bon, en nombre — et ceux qui doivent tenir tiennent
  assert.ok(stats.fallen >= stats.floors * 30 && stats.held >= stats.floors * 60, JSON.stringify(stats))
})

test('jamais contourné : tué par la brume, on ne reprend pas sur la rive qu’un pont à bâtir garde', () => {
  const { engine } = game
  onZone('river', ({ run, state, me, at }) => {
    // la rive d'en face : le pont n'est pas bâti, rien d'autre n'y mène
    const inside = [at(1, 0), at(0, 1), at(1, 1), at(0, 2)]
    const outside = reach(state.tiles, state.start)
    assert.ok(inside.every((cell) => tileAt(state, cell) === '.' && !outside.has(keyOf(cell))))
    // la zone claire s'est refermée au plus serré sur la rive d'en face ; de ce côté-ci du pont, ses
    // quelques cases sont prises (des coffres) : il ne reste de sol clair et libre que sur l'autre rive
    const center = at(0, 1)
    const radius = engine.FLOOR_RULES.stormMinRadius
    Object.assign(state, { modifiers: ['thick_mist'], storm: { cx: center.x, cy: center.y, start: radius, radius, steps: 0 } })
    const clear = (cell) => Math.hypot(cell.x - center.x, cell.y - center.y) <= radius
    const cells = [...outside].map((entry) => ({ x: Number(entry.split(',')[0]), y: Number(entry.split(',')[1]) }))
    for (const cell of cells.filter(clear)) state.chests.push({ id: `chest_test_${keyOf(cell)}`, x: cell.x, y: cell.y, opened: false })
    assert.ok(cells.some(clear) && inside.some(clear), 'du sol clair des deux côtés du pont')
    // Ana s'attarde dans la brume, loin de tout monstre : le pas de trop la tue
    const misty = (cell) => outside.has(keyOf(cell)) && !clear(cell) && !state.enemies.some((enemy) => enemy.alive && steps(enemy, cell) <= 2)
    const spot = cells.find((cell) => keyOf(cell) !== keyOf(state.start) && misty(cell) && AROUND.some(([dx, dy]) => misty({ x: cell.x + dx, y: cell.y + dy })))
    const [dx, dy] = AROUND.find(([ex, ey]) => misty({ x: spot.x + ex, y: spot.y + ey }))
    place(me, spot)
    me.hp = 1
    const moved = engine.attemptMove(run, 'p1', dx, dy)
    assert.equal(moved.fell, 'mist', 'la brume l’a eue')
    // la rive d'en face est claire et libre, mais on n'y arrive pas sans pont : elle reprend au départ
    assert.ok(!inside.some((cell) => keyOf(cell) === keyOf(me.position)), `pas sur la rive d’en face (${keyOf(me.position)})`)
    assert.deepEqual(me.position, state.start, 'au départ, de ce côté-ci du pont')
  })
})

/**
 * Un joueur va pour de bon du départ à la sortie : il marche pas à pas (attemptMove), et ce qui lui
 * barre la route, il l'ouvre avec les gestes du jeu — l'outil et le temps, un levier, le feu d'un
 * brasero. Rend le nombre d'obstacles qu'il a dû ouvrir, ou échoue.
 */
function walkOut(ctx, label) {
  const { engine, data } = game
  const { run, state, me, mapId } = ctx
  let opened = 0
  const noWay = new Set()
  for (let guard = 0; guard < 400; guard += 1) {
    // le plus court chemin sur le plan obstacles ouverts ; on avance tant que la case suivante est libre
    // (il contourne les autres portails — y poser le pied, c'est changer de carte — et s'arrête au seuil de la sortie)
    const plan = openPlan(state).map((row) => [...row.replaceAll(data.GATE_TILE, '.')])
    for (const portal of [state.backPortal, state.secretPortal, state.campPortal].filter(Boolean)) plan[portal.y][portal.x] = '#'
    for (const cell of noWay) plan[Number(cell.split(',')[1])][Number(cell.split(',')[0])] = '#'
    // (un rocher, une herse, une porte runique, un bloc : des affaires de zone, jamais sur le chemin de la sortie — il les contourne)
    for (const entry of [...state.obstacles.filter((gear) => ['rock', 'slab', 'rune_door', 'secret_wall'].includes(gear.kind) && !gear.open), ...(state.blocks ?? [])]) plan[entry.y][entry.x] = '#'
    const back = walk(plan.map((row) => row.join('')), state.exit)
    if (back.get(keyOf(me.position)) <= 1) return opened
    assert.ok(back.has(keyOf(me.position)), `${label} : plus de chemin depuis ${keyOf(me.position)}`)
    const next = AROUND.map(([dx, dy]) => ({ dx, dy, x: me.position.x + dx, y: me.position.y + dy })).filter((cell) => back.has(keyOf(cell))).sort((a, b) => back.get(keyOf(a)) - back.get(keyOf(b)))[0]
    if (tileAt(state, next) === '.') {
      const moved = engine.attemptMove(run, 'p1', next.dx, next.dy)
      assert.equal(moved.ok, true, `${label} : un pas vers ${keyOf(next)} (${moved.reason})`)
      continue
    }
    const work = workAt(state, next)
    const gear = gearAt(state, next)
    if (gear?.kind === 'bridge') {
      // pas de bois : le pont ne se bâtit pas — il passera par le gué
      noWay.add(keyOf(next))
      continue
    }
    opened += 1
    if (work) {
      // l'outil de départ, et le temps qu'il faut
      assert.equal(engine.startHarvest(run, 'p1', work).ok, true, `${label} : on s’attaque à ${work.type}`)
      advance(run, (engine.harvestPlan(run, 'p1', work)?.seconds ?? 20) * 1000 + 600)
      assert.equal(work.cleared, true, `${label} : ${work.type} cède`)
    } else if (gear?.kind === 'drawbridge') {
      const lever = state.obstacleLevers.find((entry) => entry.opens === gear.id)
      const here = { ...me.position }
      const spot = AROUND.map(([dx, dy]) => ({ x: lever.x + dx, y: lever.y + dy })).find((cell) => walk(state.tiles, here).has(keyOf(cell)))
      assert.ok(spot, `${label} : le levier s’atteint à pied`)
      place(me, spot)
      assert.equal(engine.activateLever(run, 'p1', lever.id).ok, true, `${label} : le levier s’actionne`)
      place(me, here)
      assert.equal(gear.open, true, `${label} : le pont-levis s’abaisse`)
    } else if (gear?.kind === 'dark') {
      const here = { ...me.position }
      const fromHere = walk(state.tiles, here)
      const brazier = state.obstacles.filter((entry) => entry.kind === 'brazier').map((entry) => ({ entry, spot: AROUND.map(([dx, dy]) => ({ x: entry.x + dx, y: entry.y + dy })).filter((cell) => fromHere.has(keyOf(cell))).sort((a, b) => fromHere.get(keyOf(a)) - fromHere.get(keyOf(b)))[0] })).filter((found) => found.spot).sort((a, b) => fromHere.get(keyOf(a.spot)) - fromHere.get(keyOf(b.spot)))[0]
      assert.ok(brazier, `${label} : un brasero s’atteint à pied`)
      // il va chercher du feu, et revient à pied : la torche doit tenir jusque-là
      place(me, brazier.spot)
      assert.equal(engine.useObstacle(run, 'p1', brazier.entry.id).ok, true, `${label} : il prend du feu`)
      let at = brazier.spot
      for (let n = fromHere.get(keyOf(brazier.spot)); n > 0; n -= 1) {
        const step = AROUND.map(([dx, dy]) => ({ dx, dy, x: at.x + dx, y: at.y + dy })).find((cell) => fromHere.get(keyOf(cell)) === n - 1)
        assert.equal(engine.attemptMove(run, 'p1', step.dx, step.dy).ok, true, `${label} : retour vers la galerie`)
        at = step
      }
      assert.deepEqual(me.position, here)
      const lit = engine.attemptMove(run, 'p1', next.dx, next.dy)
      assert.equal(lit.lit, true, `${label} : la galerie s’éclaire (${lit.reason})`)
    } else {
      assert.fail(`${label} : ${gear?.kind ?? tileAt(state, next)} en ${keyOf(next)} barre la route de la sortie`)
    }
  }
  return assert.fail(`${label} : la sortie n’est pas atteinte`)
}

test('pour de bon : un joueur seul franchit chaque sorte de passage clé avec les gestes du jeu, sans bombe ni bois', () => {
  const { engine, data } = game
  const crossed = new Map()
  // (le pont est rare — un étage sur 650 environ — : on cherche loin, on s'arrête dès que tout a été franchi)
  for (let seed = 1; seed <= 200 && crossed.size < data.PASSAGE_RULES.kinds.length; seed += 1) {
    for (const [mapIndex, mapId] of data.MAP_ORDER.entries()) {
      seeded(seed * 53 + mapIndex, () => {
        const ctx = groupOn(mapIndex)
        const kind = ctx.state.passage?.kind
        if (!kind || (crossed.get(kind) ?? 0) >= 4) return
        quiet(ctx.state)
        // (le boss ne vient pas déranger celui qui travaille : on mesure les obstacles)
        ctx.state.enemies = []
        const me = ctx.me
        engine.syncVitals(ctx.run, 'p1', true)
        Object.assign(me.materials, { bomb: 0, wood: 0 })
        assert.deepEqual(me.tools, data.startingTools(), 'les outils de départ, rien de plus')
        place(me, ctx.state.start)
        const label = `${mapId}, graine ${seed * 53 + mapIndex}, ${kind}`
        const opened = walkOut(ctx, label)
        assert.ok(opened >= 1, `${label} : il a fallu ouvrir le passage`)
        assert.equal(ctx.state.resources.filter((entry) => entry.passage === 'key' && entry.charges > 0).length <= ctx.state.passage.cells.length - 1, true, label)
        assert.deepEqual(campaignProblems(engine, ctx.run), [], label)
        crossed.set(kind, (crossed.get(kind) ?? 0) + 1)
      })
    }
  }
  for (const rule of data.PASSAGE_RULES.kinds) assert.ok(crossed.get(rule.kind) >= 1, `le passage « ${rule.kind} » a été franchi (${crossed.get(rule.kind) ?? 0})`)
})

/* ───────── Ce qu'on dégage à l'outil ───────── */

test('un éboulis : la pioche et du temps ; rien ne s’ouvre avant la fin ; une explosion le balaie', () => {
  const { engine, data } = game
  onZone('cavein', ({ run, state, me, at }) => {
    const rubble = workAt(state, at(2, 1))
    assert.deepEqual([rubble.type, rubble.charges, tileAt(state, rubble)], ['rubble', 1, data.OBSTACLE_TILE])
    // on bute dessus : la case est fermée, et le jeu dit avec quoi on en vient à bout
    place(me, at(3, 1))
    const dx = at(2, 1).x - at(3, 1).x
    const bump = engine.attemptMove(run, 'p1', dx, 0)
    assert.deepEqual([bump.ok, bump.obstacle], [false, 'rubble'])
    assert.match(bump.reason, /Éboulis : pioche en main/)
    assert.deepEqual(me.position, at(3, 1))
    // il est proposé comme une ressource, avec son verbe
    const choice = engine.nearbyInteractions(run, 'p1').find((entry) => entry.kind === 'resource' && entry.entity === rubble)
    assert.ok(choice, 'l’éboulis est à portée')
    const plan = engine.harvestPlan(run, 'p1', rubble)
    assert.deepEqual([plan.tool, plan.seconds, plan.reason], ['pickaxe', data.OBSTACLE_WORKS.rubble.seconds, null])
    assert.equal(engine.startHarvest(run, 'p1', rubble).ok, true)
    advance(run, plan.seconds * 1000 - 400)
    assert.deepEqual([rubble.charges, tileAt(state, rubble)], [1, data.OBSTACLE_TILE], 'rien ne s’ouvre avant la fin')
    const seq = state.fxSeq
    advance(run, 800)
    assert.deepEqual([rubble.charges, rubble.cleared, tileAt(state, rubble)], [0, true, '.'], 'l’éboulis est dégagé')
    assert.deepEqual(lastFx(state), { id: seq + 1, kind: 'clear', type: 'rubble', how: 'tool', x: rubble.x, y: rubble.y })
    assert.ok(me.eventLog.slice(0, 4).some((line) => /éboulis est dégagé/.test(line)), 'le journal le dit')
    // on passe, et le coffre de la réserve est à portée
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true)
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true)
    assert.deepEqual(me.position, at(1, 1))
    place(me, at(1, 0))
    assert.ok(engine.nearbyInteractions(run, 'p1').some((entry) => entry.kind === 'chest'), 'le coffre de la réserve')
    assert.deepEqual(campaignProblems(engine, run), [])
    // une pioche de meilleur rang va plus vite
    assert.ok(engine.harvestSecondsAt('rubble', 4) < engine.harvestSecondsAt('rubble', 1))
  })
  // une bombe posée contre lui : il saute avec elle
  onZone('cavein', ({ run, state, me, at }) => {
    const rubble = workAt(state, at(2, 1))
    me.materials.bomb = 1
    place(me, at(3, 1))
    assert.equal(engine.placeBomb(run, 'p1').ok, true)
    place(me, at(5, 3))
    advance(run, data.BOMB_RULES.fuseMs + 300)
    assert.deepEqual([rubble.cleared, tileAt(state, rubble)], [true, '.'])
    assert.equal(state.fx.find((fx) => fx.kind === 'clear').how, 'blast')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('ronces et toiles : la hache et du temps — ou le feu, qui les consume d’un coup', () => {
  const { engine, data } = game
  onZone('thicket', ({ run, state, me, at }) => {
    const brambles = workAt(state, at(1, 2))
    assert.equal(brambles.type, 'brambles')
    place(me, at(2, 2))
    const plan = engine.harvestPlan(run, 'p1', brambles)
    assert.deepEqual([plan.tool, plan.seconds, plan.burn], ['axe', data.OBSTACLE_WORKS.brambles.seconds, undefined])
    assert.equal(engine.startHarvest(run, 'p1', brambles).ok, true)
    advance(run, plan.seconds * 1000 + 500)
    assert.deepEqual([brambles.cleared, tileAt(state, brambles)], [true, '.'])
    assert.equal(lastFx(state).how, 'tool')
  })
  // une torche allumée : elles flambent sur-le-champ
  onZone('hedge', ({ run, state, me, at }) => {
    const [outer, inner] = [workAt(state, at(4, 0)), workAt(state, at(2, 0))]
    assert.deepEqual([outer.type, inner.type], ['brambles', 'brambles'])
    me.visionBoostSteps = 10
    place(me, at(5, 0))
    assert.equal(engine.harvestPlan(run, 'p1', outer).burn, true)
    const burned = engine.startHarvest(run, 'p1', outer)
    assert.deepEqual([burned.ok, burned.burned], [true, true])
    assert.deepEqual([outer.cleared, tileAt(state, outer)], [true, '.'], 'pas de temps à passer : elles ont brûlé')
    assert.deepEqual([lastFx(state).kind, lastFx(state).how], ['clear', 'fire'])
    assert.equal(inner.cleared, undefined, 'le second rang tient encore')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
  // une toile géante : la hache, plus vite que des ronces ; une explosion la consume aussi
  onZone('nest', ({ run, state, me, at }) => {
    const [top, bottom] = [workAt(state, at(2, 0)), workAt(state, at(2, 1))]
    assert.deepEqual([top.type, bottom.type], ['web', 'web'])
    assert.ok(data.OBSTACLE_WORKS.web.seconds < data.OBSTACLE_WORKS.brambles.seconds)
    place(me, at(3, 0))
    assert.equal(engine.startHarvest(run, 'p1', top).ok, true)
    advance(run, data.OBSTACLE_WORKS.web.seconds * 1000 + 500)
    assert.equal(top.cleared, true)
    me.materials.bomb = 1
    place(me, at(3, 1))
    assert.equal(engine.placeBomb(run, 'p1').ok, true)
    place(me, at(5, 3))
    advance(run, data.BOMB_RULES.fuseMs + 300)
    assert.deepEqual([bottom.cleared, tileAt(state, bottom)], [true, '.'], 'le souffle a consumé la toile')
  })
})

test('une grille rouillée : la pioche, longuement — ou son levier, de l’autre côté des barreaux', () => {
  const { engine, data } = game
  onZone('cell', ({ run, state, me, at }) => {
    const grate = workAt(state, at(2, 1))
    const lever = state.obstacleLevers.find((entry) => entry.opens === grate.id)
    assert.deepEqual([grate.type, { x: lever.x, y: lever.y }], ['grate', at(0, 0)])
    assert.equal(state.levers[lever.id], false)
    place(me, at(3, 1))
    assert.equal(engine.startHarvest(run, 'p1', grate).ok, true)
    advance(run, data.OBSTACLE_WORKS.grate.seconds * 1000 + 500)
    assert.deepEqual([grate.cleared, tileAt(state, grate)], [true, '.'])
    assert.ok(data.OBSTACLE_WORKS.grate.seconds > data.OBSTACLE_WORKS.rubble.seconds, 'plus longue à forcer qu’un éboulis à dégager')
    // une explosion ne lui fait rien
    assert.equal(data.OBSTACLE_WORKS.grate.blast, undefined)
  })
  // le levier, pour qui est déjà dedans (ou l'actionne de loin) : la grille se lève d'un coup
  onZone('cell', ({ run, state, me, at }) => {
    const grate = workAt(state, at(2, 1))
    const lever = state.obstacleLevers.find((entry) => entry.opens === grate.id)
    place(me, at(1, 0))
    const pulled = engine.activateLever(run, 'p1', lever.id)
    assert.equal(pulled.ok, true)
    assert.deepEqual(pulled.openedPositions, [{ x: grate.x, y: grate.y }])
    assert.deepEqual([grate.cleared, tileAt(state, grate), state.levers[lever.id]], [true, '.', true])
    assert.equal(lastFx(state).how, 'lever')
    assert.equal(engine.activateLever(run, 'p1', lever.id).ok, false, 'un levier ne sert qu’une fois')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

/* ───────── Les trois ponts ───────── */

test('un pont à bâtir : du bois, qu’on peut apporter en plusieurs fois ; sans bois, le passage clé garde un gué', () => {
  const { engine, data } = game
  onZone('river', ({ run, state, me, at }) => {
    const bridge = gearAt(state, at(2, 1), 'bridge')
    assert.deepEqual([bridge.open, { ...bridge.cost }, tileAt(state, bridge)], [false, { wood: 3 }, '~'])
    place(me, at(3, 1))
    const dx = at(2, 1).x - at(3, 1).x
    const bump = engine.attemptMove(run, 'p1', dx, 0)
    assert.deepEqual([bump.ok, bump.obstacle], [false, 'bridge'])
    assert.match(bump.reason, /pont à bâtir/)
    const choice = engine.nearbyInteractions(run, 'p1').find((entry) => entry.kind === 'obstacle')
    assert.equal(choice.entity, bridge)
    // pas de bois : rien ne se pose
    me.materials.wood = 0
    const empty = engine.useObstacle(run, 'p1', bridge.id)
    assert.deepEqual([empty.ok, { ...empty.needs }], [false, { wood: 3 }])
    // une planche d'abord, le reste ensuite
    me.materials.wood = 1
    const first = engine.useObstacle(run, 'p1', bridge.id)
    assert.deepEqual([first.ok, first.built, first.given, { ...first.left }], [true, false, 1, { wood: 2 }])
    assert.deepEqual([me.materials.wood, bridge.open, lastFx(state).kind], [0, false, 'plank'])
    me.materials.wood = 5
    const second = engine.useObstacle(run, 'p1', bridge.id)
    assert.deepEqual([second.ok, second.built, second.given], [true, true, 2])
    assert.deepEqual([me.materials.wood, bridge.open, tileAt(state, bridge)], [3, true, '.'], 'il ne prend que ce qu’il faut')
    assert.deepEqual([lastFx(state).kind, lastFx(state).type, lastFx(state).how], ['open', 'bridge', 'build'])
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true, 'on passe')
    assert.ok(!engine.nearbyInteractions(run, 'p1').some((entry) => entry.kind === 'obstacle'), 'un pont bâti n’est plus proposé')
    assert.deepEqual(campaignProblems(engine, saved(run)), [])
  })
})

test('à plusieurs, un grand pont : chacun n’en apporte qu’une part', () => {
  const { engine } = game
  onZone('teambridge', ({ run, state, me, bo, at }) => {
    const bridge = gearAt(state, at(2, 1), 'bridge')
    assert.deepEqual([{ ...bridge.cost }, bridge.share], [{ wood: 6 }, 3])
    me.materials.wood = 20
    bo.materials.wood = 20
    place(me, at(3, 1))
    place(bo, at(3, 2))
    const mine = engine.useObstacle(run, 'p1', bridge.id)
    assert.deepEqual([mine.ok, mine.built, mine.given, me.materials.wood], [true, false, 3, 17])
    const again = engine.useObstacle(run, 'p1', bridge.id)
    assert.equal(again.ok, false)
    assert.match(again.reason, /Tu as apporté ta part/)
    assert.equal(bridge.open, false, 'seul, on ne le bâtit pas')
    assert.equal(engine.useObstacle(run, 'p2', bridge.id).ok, false, 'trop loin : il faut être contre le pont')
    place(bo, at(3, 1))
    const theirs = engine.useObstacle(run, 'p2', bridge.id)
    assert.deepEqual([theirs.ok, theirs.built, bo.materials.wood, bridge.open], [true, true, 17, true])
    assert.deepEqual(campaignProblems(engine, run), [])
  }, { players: 2 })
  // jamais en solo
  for (let seed = 1; seed <= 40; seed += 1) {
    seeded(seed, () => {
      const { state } = groupOn(1 + (seed % 12))
      assert.ok(!state.assembled?.includes('teambridge') && !state.obstacles.some((entry) => entry.share), `graine ${seed} : pas de pont à plusieurs en solo`)
    })
  }
})

test('un pont-levis : son levier l’abaisse pour de bon, pour tout le monde', () => {
  const { engine } = game
  onZone('sluice', ({ run, state, me, at }) => {
    const bridge = gearAt(state, at(2, 2), 'drawbridge')
    const lever = state.obstacleLevers.find((entry) => entry.opens === bridge.id)
    const rubble = workAt(state, at(2, 0))
    assert.deepEqual([{ x: lever.x, y: lever.y }, rubble.type, tileAt(state, bridge)], [at(0, 0), 'rubble', '~'])
    place(me, at(3, 2))
    const dx = at(2, 2).x - at(3, 2).x
    const bump = engine.attemptMove(run, 'p1', dx, 0)
    assert.deepEqual([bump.ok, bump.obstacle], [false, 'drawbridge'])
    assert.match(bump.reason, /levier/)
    assert.equal(engine.useObstacle(run, 'p1', bridge.id).ok, false, 'rien à faire au pont lui-même')
    // le levier est derrière l'éboulis : trop loin d'ici
    assert.equal(engine.activateLever(run, 'p1', lever.id).ok, false)
    place(me, at(3, 0))
    assert.equal(engine.harvestNearbyAllCharges(run, 'p1', rubble).ok, true)
    place(me, at(1, 0))
    const pulled = engine.activateLever(run, 'p1', lever.id)
    assert.equal(pulled.ok, true)
    assert.deepEqual([bridge.open, tileAt(state, bridge), state.levers[lever.id]], [true, '.', true])
    assert.deepEqual([lastFx(state).kind, lastFx(state).type, lastFx(state).how], ['open', 'drawbridge', 'lever'])
    place(me, at(3, 2))
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true, 'on passe')
    // la sauvegarde le garde abaissé
    const loaded = engine.hydrateRun(saved(run))
    const there = loaded.world.maps[me.mapId]
    assert.equal(there.obstacles.find((entry) => entry.id === bridge.id).open, true)
    assert.deepEqual(there.fx, [], 'les effets ne se rejouent pas au chargement')
    assert.deepEqual(campaignProblems(engine, loaded), [])
  })
})

test('un pont de cordes : il cède derrière celui qui le quitte ; on ressort par l’éboulis', () => {
  const { engine, data } = game
  onZone('ropes', ({ run, state, me, at }) => {
    const rope = gearAt(state, at(2, 0), 'rope')
    assert.deepEqual([rope.open, tileAt(state, rope)], [true, '.'])
    place(me, at(3, 0))
    const dx = at(2, 0).x - at(3, 0).x
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true)
    assert.deepEqual([rope.open, tileAt(state, rope)], [true, '.'], 'il tient tant qu’on est dessus')
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true)
    assert.deepEqual([rope.open, rope.broken, tileAt(state, rope), lastFx(state).kind], [false, true, '~', 'snap'])
    assert.ok(me.eventLog.slice(0, 3).some((line) => /pont de cordes cède/.test(line)), 'le journal le dit')
    assert.equal(engine.attemptMove(run, 'p1', -dx, 0).ok, false, 'plus moyen de repasser par là')
    // on n'est pas enfermé : l'éboulis de l'îlot se dégage à la pioche
    assert.equal(engine.exitStaysOpen(run, me.mapId), true)
    const out = sureReach(run, me.mapId, [me.position])
    assert.ok(out.has(keyOf(state.exit)), 'la sortie se rejoint depuis l’îlot')
    const rubble = workAt(state, at(1, 2))
    place(me, at(1, 1))
    assert.equal(engine.harvestNearbyAllCharges(run, 'p1', rubble).ok, true)
    assert.equal(tileAt(state, rubble), '.')
    assert.deepEqual(campaignProblems(engine, run), [])
    assert.equal(data.OBSTACLES.rope.blocks, false)
  })
  // à deux : il tient tant que quelqu'un s'y trouve encore
  onZone('ropes', ({ run, state, me, bo, at }) => {
    const rope = gearAt(state, at(2, 0), 'rope')
    place(me, at(2, 0))
    place(bo, at(3, 0))
    const dx = at(1, 0).x - at(2, 0).x
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true)
    assert.equal(rope.broken, true, 'le premier passé, il cède : l’autre reste sur la rive')
    assert.equal(engine.attemptMove(run, 'p2', dx, 0).ok, false)
  }, { players: 2 })
  // à terre, Bo rejoint Ana, debout au bord du pont de cordes : il est posé de ce côté-ci — jamais sur
  // l'îlot, qu'il n'aurait pas traversé (de ce côté-ci, les cases toutes proches d'Ana sont prises)
  onZone('ropes', ({ run, state, me, bo, at }) => {
    const island = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)]
    place(me, at(3, 0))
    engine.setPlayerPresence(run, 'p2', false)
    bo.dead = true
    const plan = state.tiles.map((row) => [...String(row)])
    plan[at(2, 0).y][at(2, 0).x] = '~'
    const near = walk(plan.map((row) => row.join('')), me.position)
    for (const [cell, distance] of near) {
      const [x, y] = cell.split(',').map(Number)
      if (distance >= 1 && distance <= 3) state.chests.push({ id: `chest_test_${cell}`, x, y, opened: false })
    }
    assert.ok(island.every((cell) => !near.has(keyOf(cell))), 'l’îlot n’est qu’au-delà du pont')
    engine.setPlayerPresence(run, 'p2', true, { join: 'p1' })
    assert.equal(bo.mapId, me.mapId)
    assert.ok(!island.some((cell) => keyOf(cell) === keyOf(bo.position)), `pas sur l’îlot (${keyOf(bo.position)})`)
    assert.ok(near.has(keyOf(bo.position)), `de ce côté-ci du pont (${keyOf(bo.position)})`)
  }, { players: 2 })
  // « jamais bloquant » compte un pont de cordes pour rompu : une sortie qu'on ne rejoint que par lui n'est pas sûre
  seeded(77, () => {
    const { run, state } = groupOn(2)
    const mapId = run.players.p1.mapId
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: state.exit.x + dx, y: state.exit.y + dy })).filter((cell) => ![undefined, '#'].includes(state.tiles[cell.y]?.[cell.x]))
    const set = (cell, tile) => { state.tiles[cell.y] = state.tiles[cell.y].slice(0, cell.x) + tile + state.tiles[cell.y].slice(cell.x + 1) }
    const busy = (entry) => around.some((cell) => cell.x === entry.x && cell.y === entry.y)
    for (const key of ['resources', 'obstacles', 'chests', 'traps', 'npcs']) state[key] = (state[key] ?? []).filter((entry) => !busy(entry))
    const [way, ...rest] = around
    for (const cell of rest) set(cell, '~')
    set(way, '.')
    assert.equal(engine.exitStaysOpen(run, mapId), true, 'par la terre ferme, la sortie se rejoint')
    state.obstacles.push({ id: 'rope_exit', kind: 'rope', x: way.x, y: way.y, open: true })
    assert.equal(engine.exitStaysOpen(run, mapId), false, 'par un pont de cordes seulement : non')
  })
})

/* ───────── Le feu, les runes, le rocher ───────── */

test('une galerie obscure : il faut du feu ; le brasero en donne pour trente pas, et la galerie s’éclaire tout entière', () => {
  const { engine, data } = game
  onZone('crypt', ({ run, state, me, at }) => {
    const dark = [gearAt(state, at(2, 0), 'dark'), gearAt(state, at(2, 1), 'dark')]
    const brazier = gearAt(state, at(5, 0), 'brazier')
    assert.ok(dark.every((cell) => cell && !cell.open && tileAt(state, cell) === data.OBSTACLE_TILE) && brazier)
    assert.equal(dark[0].group, dark[1].group)
    me.visionBoostSteps = 0
    place(me, at(3, 1))
    const dx = at(2, 1).x - at(3, 1).x
    const refused = engine.attemptMove(run, 'p1', dx, 0)
    assert.deepEqual([refused.ok, refused.obstacle], [false, 'dark'])
    assert.match(refused.reason, /trop noir/)
    assert.equal(engine.useObstacle(run, 'p1', dark[1].id).ok, false)
    // ni la galerie ni le brasero ne passent par le bouton d'action : la torche a son propre bouton
    const offered = () => engine.nearbyInteractions(run, 'p1').filter((entry) => entry.kind === 'obstacle').map((entry) => entry.entity.kind)
    assert.deepEqual(offered(), [], 'devant la galerie, rien à proposer')
    // le brasero : trente pas de lumière, pas plus tant qu'elle brûle
    assert.equal(engine.useObstacle(run, 'p1', brazier.id).ok, false, 'trop loin du brasero')
    assert.equal(engine.brazierInReach(run, 'p1'), null)
    place(me, at(4, 0))
    assert.equal(engine.brazierInReach(run, 'p1'), brazier, 'le bouton de la torche y prend du feu')
    assert.deepEqual(offered(), [])
    const fire = engine.useObstacle(run, 'p1', brazier.id)
    assert.deepEqual([fire.ok, fire.torch, me.visionBoostSteps, lastFx(state).kind], [true, data.OBSTACLE_RULES.torchSteps, 30, 'fire'])
    assert.equal(engine.useObstacle(run, 'p1', brazier.id).ok, false, 'la torche brûle déjà')
    assert.equal(engine.brazierInReach(run, 'p1'), null, 'à plein : rien à reprendre')
    // il revient à pied : la torche se consume d'un pas à chaque pas
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true)
    assert.equal(me.visionBoostSteps, 29)
    const lit = engine.attemptMove(run, 'p1', dx, 0)
    assert.deepEqual([lit.ok, lit.lit], [true, true])
    assert.ok(dark.every((cell) => cell.open && tileAt(state, cell) === '.'), 'les deux cases de la galerie')
    assert.deepEqual(state.fx.filter((fx) => fx.kind === 'open').map((fx) => [fx.type, fx.how]), [['dark', 'light'], ['dark', 'light']])
    assert.deepEqual(campaignProblems(engine, run), [])
  // (pas d'étage dont le passage clé est aussi une galerie : son brasero pourrait tomber dans la crypte)
  }, { accept: (state) => state.passage?.kind !== 'dark' })
})

test('une porte runique : sa clé se gagne sur l’étage — l’événement remporté, sinon un monstre la porte', () => {
  const { engine } = game
  // sans événement : un monstre la porte ; le vaincre la donne
  onZone('runes', ({ run, state, me, at, map }) => {
    const door = gearAt(state, at(2, 1), 'rune_door')
    assert.ok(door && !door.open)
    // (un monstre ordinaire de la région, posé à l'écart)
    const boss = state.enemies.find((enemy) => enemy.isBoss)
    const foe = { ...boss, id: 'porteur', templateId: map.enemies[0].templateId, isBoss: false, alive: true, x: at(5, 3).x, y: at(5, 3).y }
    delete foe.currentHp
    state.enemies.push(foe)
    place(me, at(3, 1))
    const dx = at(2, 1).x - at(3, 1).x
    engine.tickWorld(run, 100)
    assert.equal(foe.runeCarrier, true, 'le seul monstre ordinaire porte la clé')
    const cold = engine.useObstacle(run, 'p1', door.id)
    assert.equal(cold.ok, false)
    assert.match(cold.reason, /un monstre de l’étage porte la clé/)
    assert.match(engine.attemptMove(run, 'p1', dx, 0).reason, /porte runique/)
    // il tombe : la clé est gagnée, pour tout le groupe
    place(me, { x: foe.x - 1, y: foe.y })
    engine.startCombat(run, 'p1', foe)
    for (let guard = 0; guard < 60 && engine.combatOf(run, 'p1'); guard += 1) {
      const battle = engine.combatOf(run, 'p1')
      engine.syncVitals(run, 'p1', true)
      battle.enemyStats = { ...battle.enemyStats, attack: 1 }
      if (battle.actor === 'enemy') engine.runEnemyTurn(run, 'p1')
      else {
        battle.enemyHp = 1
        battle.enemyEffects = []
        battle.playerAp = Math.max(battle.playerAp, 4)
        if (!engine.playerNormalAttack(run, 'p1')?.ok) engine.endPlayerTurn(run, 'p1')
      }
    }
    me.pendingLootModal = null
    assert.equal(foe.alive, false)
    assert.equal(state.runeKey, true, 'la clé est gagnée')
    assert.deepEqual([state.fx.some((fx) => fx.kind === 'key'), foe.runeCarrier], [true, undefined])
    place(me, at(3, 1))
    const opened = engine.useObstacle(run, 'p1', door.id)
    assert.deepEqual([opened.ok, opened.opened, door.open], [true, true, true])
    assert.deepEqual([lastFx(state).kind, lastFx(state).type, lastFx(state).how], ['open', 'rune_door', 'rune'])
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
  // un événement remporté sur l'étage donne la clé (même s'il reste des monstres : aucun n'a à la porter)
  onZone('runes', ({ run, state, me, at, map }) => {
    const door = gearAt(state, at(2, 1), 'rune_door')
    const boss = state.enemies.find((enemy) => enemy.isBoss)
    const foe = { ...boss, id: 'rodeur', templateId: map.enemies[0].templateId, isBoss: false, alive: true, x: at(5, 3).x, y: at(5, 3).y }
    delete foe.currentHp
    state.enemies.push(foe)
    state.event = { kind: 'treasure', status: 'active', clues: [] }
    engine.tickWorld(run, 100)
    assert.equal(state.runeKey, undefined, 'tant que l’événement se joue, pas de clé')
    place(me, at(3, 1))
    assert.match(engine.useObstacle(run, 'p1', door.id).reason, /remportant l’événement/)
    state.event.status = 'done'
    engine.tickWorld(run, 100)
    assert.deepEqual([state.runeKey, foe.runeCarrier], [true, undefined])
    assert.equal(engine.useObstacle(run, 'p1', door.id).ok, true)
  })
  // plus un monstre ordinaire sur l'étage, et pas d'événement : la clé luit parmi les dépouilles
  onZone('runes', ({ run, state }) => {
    engine.tickWorld(run, 100)
    assert.equal(state.runeKey, true)
  })
})

test('la rigole à deux virages impose de contourner le rocher et se reprend en chemin', () => {
  const { engine } = game
  onZone('switchback', ({ run, state, me, at }) => {
    const rock = gearAt(state, at(4, 1), 'rock')
    const slab = gearAt(state, at(2, 0), 'slab')
    assert.deepEqual(rock.lane, [[4, 1], [3, 1], [3, 2], [2, 2], [1, 2], [0, 2]].map(([x, y]) => at(x, y)))
    const right = at(5, 1).x - at(4, 1).x
    const down = at(3, 2).y - at(3, 1).y
    place(me, at(5, 1))
    const step = (x, y) => engine.attemptMove(run, me.id, x * right, y * down)
    assert.equal(step(-1, 0).pushed, true)
    assert.ok(step(-1, 0).ok)
    assert.equal(step(-1, 0).ok, false)
    assert.ok(step(0, -1).ok && step(-1, 0).ok)
    assert.equal(step(0, 1).pushed, true)
    assert.equal(slab.open, false)
    const loaded = engine.hydrateRun(saved(run))
    const copy = engine.currentMapState(loaded, me.id).obstacles.find(o => o.id === rock.id)
    assert.deepEqual(copy.lane, rock.lane)
    assert.equal(copy.at, 2)
    assert.ok(step(1, 0).ok && step(0, 1).ok && step(0, 1).ok)
    for (let i = 0; i < 3; i++) {
      assert.equal(slab.open, false)
      assert.equal(step(-1, 0).pushed, true)
      assert.ok(step(-1, 0).ok)
    }
    assert.ok(slab.open && rock.set)
  })
})

test('un rocher lourd : on le pousse le long de sa rigole jusqu’à la dalle, qui lève la herse — à plusieurs, il faut être deux', () => {
  const { engine, data } = game
  onZone('boulder', ({ run, state, me, at }) => {
    const rock = gearAt(state, at(2, 2), 'rock')
    const plate = gearAt(state, at(0, 2), 'plate')
    const slab = gearAt(state, at(2, 0), 'slab')
    assert.ok(rock && plate && slab)
    assert.deepEqual([rock.lane.length, rock.at, rock.set, rock.opens], [3, 0, false, slab.id])
    assert.deepEqual([tileAt(state, rock), tileAt(state, slab), tileAt(state, plate)], [data.OBSTACLE_TILE, data.OBSTACLE_TILE, '.'])
    const dx = at(1, 2).x - at(2, 2).x
    // la herse ne s'ouvre pas à la main
    place(me, at(3, 0))
    assert.match(engine.attemptMove(run, 'p1', dx, 0).reason, /herse de pierre/)
    // de travers : il ne roule que le long de sa rigole
    place(me, at(2, 3))
    const dy = at(2, 2).y - at(2, 3).y
    const sideways = engine.attemptMove(run, 'p1', 0, dy)
    assert.deepEqual([sideways.ok, sideways.obstacle], [false, 'rock'])
    assert.match(sideways.reason, /rigole/)
    // de derrière : un pas, il roule d'une case ; le joueur, lui, ne bouge pas
    place(me, at(3, 2))
    const first = engine.attemptMove(run, 'p1', dx, 0)
    assert.deepEqual([first.ok, first.pushed, first.set], [true, true, false])
    assert.deepEqual([{ x: rock.x, y: rock.y }, me.position, tileAt(state, at(2, 2)), tileAt(state, at(1, 2))], [at(1, 2), at(3, 2), '.', data.OBSTACLE_TILE])
    assert.deepEqual([lastFx(state).kind, lastFx(state).from], ['push', [at(2, 2).x, at(2, 2).y]])
    assert.equal(slab.open, false)
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true, 'il avance derrière le rocher')
    const second = engine.attemptMove(run, 'p1', dx, 0)
    assert.deepEqual([second.ok, second.set], [true, true])
    assert.deepEqual([{ x: rock.x, y: rock.y }, slab.open, tileAt(state, slab)], [at(0, 2), true, '.'], 'le rocher est sur la dalle, la herse est levée')
    assert.ok(state.fx.some((fx) => fx.kind === 'open' && fx.type === 'slab' && fx.how === 'plate'))
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true)
    assert.match(engine.attemptMove(run, 'p1', dx, 0).reason, /calé sur sa dalle/)
    place(me, at(3, 0))
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).ok, true, 'on entre dans la réserve')
    assert.deepEqual(campaignProblems(engine, saved(run)), [])
  })
  // à deux sur la carte : trop lourd pour un seul
  onZone('boulder', ({ run, state, me, bo, at }) => {
    const rock = gearAt(state, at(2, 2), 'rock')
    const dx = at(1, 2).x - at(2, 2).x
    place(me, at(3, 2))
    place(bo, at(5, 0))
    const alone = engine.attemptMove(run, 'p1', dx, 0)
    assert.equal(alone.ok, false)
    assert.match(alone.reason, /trop lourd pour un seul/)
    assert.equal(rock.at, 0)
    place(bo, at(3, 3))
    assert.equal(engine.attemptMove(run, 'p1', dx, 0).pushed, true, 'un allié à ses côtés : il roule')
  }, { players: 2 })
})

/* ───────── Coffres enfouis, bourses, recoins, passages à butin ───────── */

test('un coffre enfoui : de la terre retournée, une pelle, et le coffre sort de terre — butin commun à plusieurs', () => {
  const { engine, data } = game
  let floors = 0
  let mounds = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const [mapIndex, mapId] of data.MAP_ORDER.entries()) {
      seeded(seed * 5 + mapIndex, () => {
        const { state } = groupOn(mapIndex)
        const placed = state.resources.filter((entry) => entry.type === 'mound' && !state.assembled)
        if (!state.assembled) {
          floors += 1
          mounds += placed.length
          assert.ok(placed.length <= 2, `${mapId} : deux tertres au plus`)
        }
        const open = walk(openPlan(state), state.start)
        for (const mound of state.resources.filter((entry) => entry.type === 'mound')) {
          assert.deepEqual([mound.charges, tileAt(state, mound), mound.revealed], [1, '.', undefined], `${mapId} : un tertre ne barre rien`)
          assert.ok(open.has(keyOf(mound)), `${mapId} : il se rejoint`)
          const others = [state.start, state.exit, ...state.npcs, ...state.chests, ...state.traps, ...state.resources.filter((entry) => entry !== mound)]
          assert.ok(!others.some((other) => other && other.x === mound.x && other.y === mound.y), `${mapId} : rien d’autre sur sa case`)
        }
      })
    }
  }
  const perFloor = mounds / floors
  assert.ok(perFloor > 0.55 && perFloor < 0.95, `${data.MOUND_RULES.chance} + ${data.MOUND_RULES.secondChance} par carte dessinée (${mounds}/${floors})`)

  onZone('garden', ({ run, state, me, bo, at }) => {
    const mound = workAt(state, at(1, 1))
    assert.equal(mound.type, 'mound')
    place(me, at(2, 1))
    place(bo, at(5, 3))
    // sans pelle : le bouton le dit
    const plan = engine.harvestPlan(run, 'p1', mound)
    assert.deepEqual([plan.tool, plan.tier, plan.reason], ['shovel', 0, 'Il te faut une pelle.'])
    assert.equal(engine.startHarvest(run, 'p1', mound).ok, false)
    // la pelle se fabrique à l'établi, comme la faucille
    Object.assign(me.materials, { ore: 4, wood: 3 })
    me.phase = 'hub'
    const made = engine.upgradeTool(run, 'p1', 'shovel')
    me.phase = 'exploring'
    assert.equal(made.ok, true, made.reason)
    assert.deepEqual([me.tools.shovel, me.materials.ore, me.materials.wood], [1, 0, 0])
    assert.equal(engine.startHarvest(run, 'p1', mound).ok, true)
    const chests = state.chests.length
    advance(run, data.OBSTACLE_WORKS.mound.seconds * 1000 + 500)
    assert.deepEqual([mound.cleared, mound.charges, state.chests.length], [true, 0, chests + 1])
    const chest = state.chests.at(-1)
    assert.deepEqual([chest.buried, chest.shared, chest.opened, chest.rarityBias, { x: chest.x, y: chest.y }], [true, true, false, data.MOUND_RULES.rarity, { x: mound.x, y: mound.y }])
    assert.deepEqual([lastFx(state).kind, lastFx(state).type], ['clear', 'mound'])
    // butin commun : celui qui n'a pas creusé a sa part aussi
    const bag = bo.inventory.length
    const gold = bo.gold
    assert.equal(engine.openNearbyChest(run, 'p1', chest).ok, true)
    assert.equal(chest.opened, true)
    assert.equal(bo.inventory.length, bag + 1, 'son allié reçoit un objet')
    assert.ok(bo.gold >= gold + 25 && bo.gold <= gold + 75, 'et de l’or')
    assert.ok(bo.eventLog.slice(0, 4).some((line) => /coffre enfoui. Ta part/.test(line)), 'son journal le dit')
    assert.deepEqual(campaignProblems(engine, run), [])
  }, { players: 2 })

  // une chasse au trésor menée à bien révèle les tertres de l'étage
  onZone('garden', ({ run, state, at }) => {
    const mound = workAt(state, at(1, 1))
    state.event = { kind: 'treasure', status: 'done', clues: [] }
    state.discovered = state.discovered.filter((cell) => cell !== keyOf(mound))
    engine.tickWorld(run, 100)
    assert.equal(mound.revealed, true)
    assert.ok(state.discovered.includes(keyOf(mound)), 'sa case est montrée à tous')
  })
})

test('une bourse tombée : de l’or, pas d’objet ; des pieux autour', () => {
  const { engine } = game
  onZone('spikes', ({ run, state, me, at }) => {
    const purse = state.chests.find((chest) => chest.x === at(0, 0).x && chest.y === at(0, 0).y)
    assert.deepEqual([purse.purse, purse.zone, purse.opened], [true, true, false])
    // (elle est au milieu des pieux — quiet() les a retirés : il faut marcher sur l'un d'eux pour la prendre)
    place(me, at(1, 0))
    const gold = me.gold
    const bag = me.inventory.length
    const opened = engine.openNearbyChest(run, 'p1', purse)
    assert.equal(opened.ok, true)
    assert.ok(me.gold > gold, 'de l’or')
    assert.equal(me.inventory.length, bag, 'pas d’objet')
    assert.equal(me.pendingLootModal ?? null, null, 'pas de fenêtre de butin pour une bourse')
    assert.equal(purse.opened, true)
  })
  // les pieux sont bien posés à la création, jamais dans la salle où l'on arrive
  let seen = 0
  // (une zone parmi une trentaine : on cherche loin, on s'arrête à cinq)
  for (let seed = 1; seed <= 800 && seen < 5; seed += 1) {
    seeded(seed * 3, () => {
      const { state } = groupOn(1 + (seed % 10))
      const quarter = state.assembled?.indexOf('spikes') ?? -1
      if (quarter < 0) return
      seen += 1
      for (const cell of [zoneCell(quarter, 1, 0), zoneCell(quarter, 0, 1)]) assert.ok(state.traps.some((trap) => trap.type === 'spike' && trap.x === cell.x && trap.y === cell.y), 'un pieu')
      const startQuarter = (state.start.y >= 6 ? 2 : 0) + (state.start.x >= 8 ? 1 : 0)
      assert.notEqual(quarter, startQuarter, 'pas là où l’on arrive')
    })
  }
  assert.ok(seen >= 3)
})

test('un recoin scellé sur une carte dessinée : un obstacle sur le seuil, un coffre ou un filon au fond — jamais sur la route', () => {
  const { engine, data } = game
  let floors = 0
  let nooks = 0
  let veins = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const [mapIndex, mapId] of data.MAP_ORDER.entries()) {
      seeded(seed * 11 + mapIndex, () => {
        const { run, state } = groupOn(mapIndex)
        if (state.assembled) return
        floors += 1
        const label = `${mapId}, graine ${seed * 11 + mapIndex}`
        const chest = state.chests.find((entry) => /^chest_nook/.test(entry.id))
        const sills = state.resources.filter((entry) => data.OBSTACLE_WORKS[entry.type]?.obstacle && !entry.passage)
        if (!sills.length) {
          assert.equal(chest, undefined, label)
          return
        }
        nooks += 1
        // un seuil (le fond d'un cul-de-sac) ou deux (l'angle d'une salle), du même obstacle
        assert.ok(sills.length === 1 || sills.length === 2, `${label} : un seul recoin (${sills.length} obstacles)`)
        assert.equal(new Set(sills.map((sill) => sill.type)).size, 1, `${label} : un seul genre d’obstacle`)
        for (const sill of sills) {
          assert.ok((mapIndex >= 13 ? ['web', 'rubble'] : ['rubble', 'brambles']).includes(sill.type), `${label} : ${sill.type}`)
          assert.equal(tileAt(state, sill), data.OBSTACLE_TILE)
        }
        // derrière : une seule case, avec un coffre ou un filon de la région
        // (les seuils fermés, tout le reste ouvert : le fond est la case qu'on ne rejoint plus)
        const shut = openPlan(state).map((row) => [...row])
        for (const sill of sills) shut[sill.y][sill.x] = '#'
        const closed = reach(shut.map((row) => row.join('')), state.start)
        const lost = openPlan(state).flatMap((row, y) => [...row].map((tile, x) => ({ x, y, tile }))).filter((cell) => cell.tile === '.' && shut[cell.y][cell.x] === '.' && !closed.has(keyOf(cell)) && reach(openPlan(state), state.start).has(keyOf(cell)))
        assert.equal(lost.length, 1, `${label} : le recoin ne ferme qu’une case`)
        const end = { x: lost[0].x, y: lost[0].y }
        assert.ok(sills.every((sill) => steps(sill, end) === 1), `${label} : les obstacles tiennent le seuil du recoin`)
        const vein = state.resources.find((entry) => entry.zone && entry.x === end.x && entry.y === end.y)
        assert.ok(Boolean(chest) !== Boolean(vein), `${label} : un coffre ou un filon`)
        if (chest) assert.deepEqual([{ x: chest.x, y: chest.y }, chest.reward, chest.rarityBias], [end, true, 'rare'])
        else veins += 1
        // facultatif : sans y toucher, la sortie se rejoint
        if (state.exit) assert.equal(engine.exitStaysOpen(run, mapId), true, label)
      })
    }
  }
  assert.ok(nooks >= 40, `des recoins (${nooks} sur ${floors} cartes dessinées)`)
  assert.ok(veins >= 5 && veins < nooks * 0.6, `un tiers environ cachent un filon (${veins}/${nooks})`)
})

test('un passage à butin : le mur fissuré d’une salle fermée ne cède qu’à une explosion — et n’est jamais sur la route', () => {
  const { engine, data } = game
  onZone('vault', ({ run, state, me, at }) => {
    const crack = state.cracks.find((entry) => entry.x === at(3, 0).x && entry.y === at(3, 0).y)
    assert.deepEqual([crack.hides, crack.zone, crack.broken, tileAt(state, crack)], ['room', true, false, '#'])
    // derrière : deux coffres et un filon, qu'on ne rejoint pas
    const inside = [at(0, 0), at(0, 1)].map((cell) => state.chests.find((chest) => chest.x === cell.x && chest.y === cell.y))
    assert.ok(inside.every((chest) => chest?.zone && !chest.opened))
    assert.ok(state.resources.some((entry) => entry.zone && entry.x === at(2, 1).x && entry.y === at(2, 1).y))
    const before = reach(state.tiles, state.start)
    assert.ok(!before.has(keyOf(at(1, 0))), 'la chambre forte est fermée')
    // ni pioche ni levier : il faut une bombe
    place(me, at(4, 0))
    assert.ok(!engine.nearbyInteractions(run, 'p1').some((entry) => entry.x === crack.x && entry.y === crack.y), 'rien à faire au mur à la main')
    me.materials.bomb = 1
    assert.equal(engine.placeBomb(run, 'p1').ok, true)
    place(me, at(5, 3))
    advance(run, data.BOMB_RULES.fuseMs + 300)
    assert.deepEqual([crack.broken, tileAt(state, crack)], [true, '.'])
    assert.ok(reach(state.tiles, state.start).has(keyOf(at(1, 0))), 'la chambre forte est ouverte')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
  // le donjon : son levier est dedans — une bombe sur la fissure de derrière, ou le levier actionné de loin
  onZone('keep', ({ run, state, me, at }) => {
    const bridge = gearAt(state, at(2, 1), 'drawbridge')
    const lever = state.obstacleLevers.find((entry) => entry.opens === bridge.id)
    assert.deepEqual({ x: lever.x, y: lever.y }, at(0, 0))
    assert.ok(!reach(state.tiles, state.start).has(keyOf(at(1, 0))), 'le donjon est fermé')
    const crack = state.cracks.find((entry) => entry.x === at(1, 3).x && entry.y === at(1, 3).y)
    assert.equal(crack.hides, 'room')
    place(me, at(2, 3))
    me.materials.bomb = 1
    assert.equal(engine.placeBomb(run, 'p1').ok, true)
    place(me, at(5, 1))
    advance(run, data.BOMB_RULES.fuseMs + 300)
    assert.equal(crack.broken, true)
    place(me, at(1, 1))
    assert.equal(engine.activateLever(run, 'p1', lever.id).ok, false, 'un levier s’actionne à portée de main')
    place(me, at(1, 0))
    assert.equal(engine.activateLever(run, 'p1', lever.id).ok, true)
    assert.equal(bridge.open, true, 'de l’intérieur, le levier abaisse le pont')
  })
})

/* ───────── À plusieurs, sauvegardes ───────── */

test('à plusieurs : l’invité agit sur un obstacle par son identifiant, et ce qui est ouvert l’est pour tous', () => {
  const { engine } = game
  assert.ok(GUEST_ACTIONS.has('useObstacle') && GUEST_ACTIONS.has('startHarvest') && GUEST_ACTIONS.has('activateLever'))
  onZone('river', ({ run, state, me, bo, at }) => {
    const bridge = gearAt(state, at(2, 1), 'bridge')
    place(me, at(3, 1))
    place(bo, at(3, 2))
    me.materials.wood = 1
    bo.materials.wood = 2
    // chacun apporte ce qu'il a : le pont est celui du groupe
    assert.equal(engine.useObstacle(run, 'p1', bridge.id).built, false)
    assert.equal(engine.useObstacle(run, 'p2', 'inconnu').ok, false)
    place(bo, at(3, 1))
    assert.equal(engine.useObstacle(run, 'p2', bridge.id).built, true)
    assert.equal(bridge.open, true)
    // pas depuis un combat, ni depuis le campement
    bo.phase = 'hub'
    assert.equal(engine.useObstacle(run, 'p2', bridge.id).ok, false)
    bo.phase = 'exploring'
    assert.deepEqual(campaignProblems(engine, run), [])
  }, { players: 2 })
})

test('une ancienne sauvegarde, sans obstacles, se charge : rien n’y est fermé, et les cartes à venir auront les leurs', () => {
  const { engine, data } = game
  seeded(7, () => {
    const { run, mapId } = groupOn(2)
    const old = saved(run)
    for (const state of Object.values(old.world.maps)) {
      // (une carte d'avant : son plan n'a pas d'obstacle, et l'état ne connaît pas ces listes)
      state.tiles = openPlan(state)
      state.resources = state.resources.filter((entry) => !data.OBSTACLE_WORKS[entry.type])
      for (const lever of state.obstacleLevers ?? []) delete state.levers[lever.id]
      for (const field of ['obstacles', 'obstacleLevers', 'fx', 'fxSeq', 'passage', 'blocks', 'puzzles']) delete state[field]
    }
    for (const player of Object.values(old.players)) delete player.tools.shovel
    const loaded = engine.hydrateRun(old)
    const state = loaded.world.maps[mapId]
    assert.deepEqual([state.obstacles, state.obstacleLevers, state.fx, state.fxSeq, state.passage, state.blocks, state.puzzles], [[], [], [], 0, undefined, [], []])
    assert.equal(loaded.players.p1.tools.shovel, 0, 'la pelle : à fabriquer')
    assert.deepEqual(campaignProblems(engine, loaded), [])
    assert.equal(engine.exitStaysOpen(loaded, mapId), true)
    // la carte suivante, créée après le chargement, a ses obstacles
    const next = data.MAP_ORDER[3]
    engine.navigateToMap(loaded, 'p1', next)
    assert.ok(Array.isArray(loaded.world.maps[next].obstacles) && Array.isArray(loaded.world.maps[next].fx))
  })
})
