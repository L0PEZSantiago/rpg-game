/**
 * Les murs à la bombe (décision de l'utilisateur, 2026-12-16) : tout mur tombe sous une explosion, sans
 * que rien ne le signale. Tiennent seulement le bord de la carte, les murs de la salle du boss, et ceux
 * qui entourent un passage, une zone, un recoin ou une énigme : l'explosion ricoche dessus.
 *
 *   - un mur ordinaire tombe : du sol, des gravats, rien dedans ; un mur fissuré garde son rôle ;
 *   - chaque raison de tenir, une par une ;
 *   - ce qui suit : les monstres passent par la brèche, la carte la montre, la sauvegarde la garde ;
 *   - la salle du boss, à la création d'un étage ;
 *   - une ancienne sauvegarde se charge sans rien perdre.
 *
 * Le test « jamais contourné, même à la bombe » est dans obstacles.test.mjs : il abat tout ce qui
 * peut tomber sur beaucoup d'étages, et vérifie que rien ne s'ouvre qui devait rester fermé.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, plainFloor, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

const key = (x, y) => `${x},${y}`
const place = (player, cell) => { player.position = { x: cell.x, y: cell.y } }
const tileAt = (state, x, y) => state.tiles[y][x]

/**
 * Un étage d'essai dessiné à la main :
 *   - en haut à gauche, une poche de roche fermée (3,3)-(4,3), que rien ne relie au reste ;
 *   - dessous, une autre (3,7), derrière un mur épais de deux cases (4,7)-(5,7) ;
 *   - au milieu, un pilier de deux murs (9,6)-(9,7), au cœur de la grande salle ;
 *   - à droite, un couloir (12,1)-(12,10) ouvert aux deux bouts — c'est en (12,5) que les tests posent
 *     un obstacle —, puis un autre (14,1)-(14,10).
 */
const PLAN = [
  '################',
  '#............#.#',
  '#.####.....#.#.#',
  '#.#..#.....#.#.#',
  '#.####.....#.#.#',
  '#..........#.#.#',
  '#.####...#.#.#.#',
  '#.#.##...#.#.#.#',
  '#.####.....#.#.#',
  '#..........#.#.#',
  '#..............#',
  '################',
]

/** Une campagne sur une carte sans levier dessiné, dont l'étage est remplacé par PLAN ; rien n'y traîne. */
function lab(classes = ['warrior']) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: classes[0], difficulty: 'normal' })
  for (const [index, classId] of classes.slice(1).entries()) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][index], classId })
  const mapIndex = data.MAP_ORDER.findIndex((id, index) => index > 0 && !(data.MAPS[id].levers ?? []).length && !data.MAPS[id].leverPuzzle)
  const mapId = data.MAP_ORDER[mapIndex]
  for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  const state = plainFloor(run.world.maps[mapId])
  delete state.width
  delete state.passage
  delete state.assembled
  Object.assign(state, {
    tiles: [...PLAN],
    start: { x: 1, y: 10 },
    exit: { ...state.exit, x: 14, y: 1 },
    secretPortal: null,
    backPortal: null,
    campPortal: null,
    npcs: [], chests: [], resources: [], traps: [], enemies: [], cracks: [], barrels: [], bombs: [], blasts: [], blastSeq: 0,
    obstacles: [], obstacleLevers: [], cacheLevers: [], levers: {}, noSpawnZones: [], modifiers: [], event: null, coop: null,
    brokenWalls: [], bossRooms: [], discovered: [], fx: [], fxSeq: 0,
  })
  run.playerOrder.forEach((pid, index) => place(run.players[pid], { x: 1 + index, y: 10 }))
  for (const pid of run.playerOrder) engine.syncVitals(run, pid, true)
  return { run, mapId, state, me: run.players.p1, bo: run.players.p2 }
}

/** Une bombe posée pour de bon sur `cell`, qui saute tout de suite ; l'hôte se tient en `away` pendant ce temps. Rend l'explosion. */
function blastAt(ctx, cell, { pid = 'p1', away = { x: 1, y: 10 } } = {}) {
  const { engine } = game
  const { run, mapId } = ctx
  const player = run.players[pid]
  place(player, cell)
  player.materials.bomb = 1
  const placed = engine.placeBomb(run, pid)
  assert.equal(placed.ok, true, `une bombe se pose en ${key(cell.x, cell.y)} (${placed.reason})`)
  place(player, away)
  run.clock.maps[mapId].bombs[placed.bomb.id] = run.clock.t
  const blast = engine.tickWorld(run, 1).find((event) => event.type === 'blast')?.blast
  engine.syncVitals(run, pid, true)
  return blast
}

/* ───────── Un mur ordinaire tombe ───────── */

test('un mur ordinaire tombe sous une explosion : du sol, des gravats, rien dedans — et rien ne le signalait', () => {
  const { engine, data } = game
  const ctx = lab()
  const { run, mapId, state, me } = ctx
  // le pilier au milieu de la salle : rien ne le distingue d'un autre mur
  assert.equal(engine.wallFate(run, mapId, 9, 6), 'falls')
  place(me, { x: 8, y: 6 })
  assert.ok(!engine.nearbyInteractions(run, 'p1').some((entry) => entry.x === 9 && entry.y === 6), 'rien à faire au mur à la main')
  // la vraie mèche : trois secondes, puis le mur d'à côté tombe
  me.materials.bomb = 1
  assert.equal(engine.placeBomb(run, 'p1').ok, true)
  place(me, { x: 1, y: 10 })
  const blasts = []
  for (let left = data.BOMB_RULES.fuseMs + 200; left > 0; left -= 100) blasts.push(...engine.tickWorld(run, 100).filter((event) => event.type === 'blast').map((event) => event.blast))
  assert.equal(blasts.length, 1)
  const [blast] = blasts
  assert.deepEqual(blast.walls, [[9, 6]])
  assert.deepEqual([blast.bounced, blast.broken], [[], []])
  assert.equal(tileAt(state, 9, 6), '.', 'le mur est devenu du sol')
  assert.equal(tileAt(state, 9, 7), '#', 'celui d’à côté, que le souffle n’a pas touché, tient')
  assert.deepEqual(state.brokenWalls, [[9, 6]], 'des gravats restent sur la case')
  // ce que chaque écran doit en montrer
  assert.deepEqual([state.blasts.at(-1).walls, state.blasts.at(-1).bounced], [[[9, 6]], []])
  assert.ok(state.discovered.includes(key(9, 6)), 'la case ouverte est connue de tous')
  assert.ok(me.eventLog.some((line) => String(line.text ?? line).includes('Le mur s’effondre')), 'le journal le dit')
  // rien dedans : ni coffre ni filon (c'est le rôle des murs fissurés)
  assert.ok(![...state.chests, ...state.resources].some((entry) => entry.x === 9 && entry.y === 6))
  assert.equal(engine.wallFate(run, mapId, 9, 6), null, 'ce n’est plus un mur')
  // on y marche
  place(me, { x: 8, y: 6 })
  assert.equal(engine.attemptMove(run, 'p1', 1, 0).ok, true)
  assert.deepEqual(me.position, { x: 9, y: 6 })
})

test('une bombe dans un couloir abat un mur de chaque côté ; le souffle s’arrête au premier mur de chaque bras', () => {
  const ctx = lab()
  const { state } = ctx
  // le couloir (12, 1…10) : un mur à gauche (11), un mur à droite (13), puis le couloir voisin (14)
  const blast = blastAt(ctx, { x: 12, y: 3 })
  assert.deepEqual(blast.walls.map(([x, y]) => key(x, y)).sort(), ['11,3', '13,3'])
  assert.deepEqual([tileAt(state, 11, 3), tileAt(state, 13, 3)], ['.', '.'])
  // le souffle n'est pas allé plus loin que ces murs : ceux de derrière n'ont rien senti
  assert.equal(state.brokenWalls.length, 2)
  // une deuxième bombe au même endroit : plus de mur à portée de ce côté-là, le souffle file dans les salles
  const again = blastAt(ctx, { x: 12, y: 3 })
  assert.deepEqual([again.walls, again.bounced], [[], []])
})

test('un mur fissuré garde son rôle : il cède et livre sa niche — un mur ordinaire ne cache rien', () => {
  const ctx = lab()
  const { state } = ctx
  state.cracks = [{ id: 'crack_essai', x: 9, y: 7, broken: false, hides: 'chest' }]
  assert.equal(game.engine.wallFate(ctx.run, ctx.mapId, 9, 7), 'falls')
  const blast = blastAt(ctx, { x: 8, y: 7 })
  assert.deepEqual([blast.broken, blast.walls], [[{ x: 9, y: 7, hides: 'chest' }], []])
  assert.equal(state.cracks[0].broken, true)
  assert.ok(state.chests.some((chest) => chest.x === 9 && chest.y === 7), 'le coffre de la niche')
  assert.deepEqual(state.brokenWalls, [], 'une niche n’est pas un mur ordinaire abattu')
})

/* ───────── Les murs qui tiennent ───────── */

test('le bord de la carte tient : l’explosion ricoche, et le dit', () => {
  const { engine } = game
  const ctx = lab()
  const { run, mapId, state, me } = ctx
  assert.deepEqual([engine.wallFate(run, mapId, 0, 1), engine.wallFate(run, mapId, 1, 0), engine.wallFate(run, mapId, 15, 11)], ['edge', 'edge', 'edge'])
  const blast = blastAt(ctx, { x: 1, y: 1 }, { away: { x: 9, y: 9 } })
  assert.deepEqual(blast.bounced.map(([x, y]) => key(x, y)).sort(), ['0,1', '1,0'])
  assert.deepEqual([blast.walls, tileAt(state, 0, 1), tileAt(state, 1, 0), state.brokenWalls], [[], '#', '#', []])
  assert.deepEqual(state.blasts.at(-1).bounced.map(([x, y]) => key(x, y)).sort(), ['0,1', '1,0'])
  assert.ok(me.eventLog.some((line) => String(line.text ?? line).includes('ricoche')), 'le journal le dit')
})

test('le dernier mur entre deux salles tient : on n’ouvre pas une poche de roche, même en creusant un mur épais', () => {
  const { engine } = game
  const ctx = lab()
  const { run, mapId, state } = ctx
  // la poche (3,3)-(4,3) : tous les murs qui la touchent — de face ou en coin — tiennent
  for (const [x, y] of [[2, 2], [3, 2], [4, 2], [5, 2], [2, 3], [5, 3], [2, 4], [3, 4], [4, 4], [5, 4]]) {
    assert.equal(engine.wallFate(run, mapId, x, y), 'between', `mur ${key(x, y)}`)
  }
  const blast = blastAt(ctx, { x: 1, y: 3 })
  assert.deepEqual([blast.walls, blast.bounced.map(([x, y]) => key(x, y)).sort()], [[], ['0,3', '2,3']])
  // l'autre poche (3,7), derrière deux cases de mur : la première tombe, la seconde tient dès lors
  assert.equal(engine.wallFate(run, mapId, 5, 7), 'falls')
  const first = blastAt(ctx, { x: 6, y: 7 })
  assert.deepEqual(first.walls, [[5, 7]])
  assert.equal(engine.wallFate(run, mapId, 4, 7), 'between', 'le dernier mur avant la poche')
  const second = blastAt(ctx, { x: 5, y: 7 })
  assert.ok(second.bounced.some(([x, y]) => x === 4 && y === 7), 'l’explosion ricoche dessus')
  assert.equal(tileAt(state, 4, 7), '#')
  // … et l'on a beau s'acharner tout autour, plus rien ne tombe de ce côté
  for (let round = 0; round < 3; round += 1) for (const cell of [{ x: 5, y: 7 }, { x: 5, y: 6 }, { x: 5, y: 8 }]) if (tileAt(state, cell.x, cell.y) === '.') blastAt(ctx, cell)
  assert.deepEqual([tileAt(state, 4, 6), tileAt(state, 4, 7), tileAt(state, 4, 8)], ['#', '#', '#'])
  // … et l'on n'y entre toujours pas
  const reached = new Set([key(1, 10)])
  const queue = [[1, 10]]
  while (queue.length) {
    const [x, y] = queue.pop()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (state.tiles[y + dy]?.[x + dx] !== '.' || reached.has(key(x + dx, y + dy))) continue
      reached.add(key(x + dx, y + dy))
      queue.push([x + dx, y + dy])
    }
  }
  assert.ok(!reached.has(key(3, 3)) && !reached.has(key(3, 7)), 'les poches de roche restent fermées')
})

test('les murs qui entourent un passage, un recoin, une énigme tiennent — de face comme en coin, ouverts ou non', () => {
  const { engine, data } = game
  const ctx = lab()
  const { run, mapId, state } = ctx
  const around = [[11, 4], [11, 5], [11, 6], [13, 4], [13, 5], [13, 6]]
  for (const [x, y] of around) assert.equal(engine.wallFate(run, mapId, x, y), 'falls', `mur ${key(x, y)}, sans obstacle`)
  // un éboulis en travers du couloir
  const rubble = { id: 'res_essai', type: 'rubble', x: 12, y: 5, charges: 1 }
  state.resources.push(rubble)
  state.tiles[5] = state.tiles[5].slice(0, 12) + data.OBSTACLE_TILE + state.tiles[5].slice(13)
  for (const [x, y] of around) assert.equal(engine.wallFate(run, mapId, x, y), 'mechanism', `mur ${key(x, y)}, contre l’éboulis`)
  assert.equal(engine.wallFate(run, mapId, 11, 3), 'falls', 'deux cases plus loin, le mur tombe')
  // une bombe à côté de l'éboulis : il est balayé (c'est son rôle), mais les murs qui l'entourent ricochent
  const blast = blastAt(ctx, { x: 12, y: 4 })
  assert.equal(rubble.cleared, true, 'l’éboulis est balayé')
  assert.deepEqual([blast.walls, blast.bounced.map(([x, y]) => key(x, y)).sort()], [[], ['11,4', '13,4']])
  for (const [x, y] of around) assert.equal(engine.wallFate(run, mapId, x, y), 'mechanism', `mur ${key(x, y)}, l’éboulis une fois ouvert`)
  // le passage clé d'un étage, une fois dégagé : ses murs tiennent toujours
  state.resources = []
  state.passage = { kind: 'rubble', cells: [[12, 5]] }
  for (const [x, y] of around) assert.equal(engine.wallFate(run, mapId, x, y), 'mechanism', `mur ${key(x, y)}, contre le passage clé`)
  delete state.passage
  // un obstacle à mécanisme (une porte runique), un mur à levier, la herse d'un piège : de même
  state.obstacles = [{ id: 'gear_essai', kind: 'rune_door', x: 12, y: 5, open: true }]
  for (const [x, y] of around) assert.equal(engine.wallFate(run, mapId, x, y), 'mechanism', `mur ${key(x, y)}, contre la porte runique`)
  state.obstacles = []
  state.cacheLevers = [{ id: 'lever_essai', x: 9, y: 9, opensWalls: [{ x: 9, y: 6 }] }]
  assert.deepEqual([engine.wallFate(run, mapId, 9, 6), engine.wallFate(run, mapId, 9, 7)], ['mechanism', 'mechanism'], 'le mur à levier, et celui qui le touche')
  state.cacheLevers = []
  state.traps = [{ id: 'trap_essai', type: 'gate', x: 12, y: 3, gate: { x: 12, y: 5 }, triggered: false, closed: false }]
  for (const [x, y] of around) assert.equal(engine.wallFate(run, mapId, x, y), 'mechanism', `mur ${key(x, y)}, contre la herse`)
  state.traps = []
  for (const [x, y] of around) assert.equal(engine.wallFate(run, mapId, x, y), 'falls', `mur ${key(x, y)}, de nouveau sans rien`)
})

test('les murs de la salle du boss tiennent ; un mur fissuré y garde pourtant son rôle', () => {
  const { engine } = game
  const ctx = lab()
  const { run, mapId, state } = ctx
  state.bossRooms = [{ x: 7, y: 4, width: 5, height: 5 }]
  assert.deepEqual([engine.wallFate(run, mapId, 9, 6), engine.wallFate(run, mapId, 9, 7)], ['boss', 'boss'])
  const blast = blastAt(ctx, { x: 8, y: 6 })
  assert.deepEqual([blast.walls, blast.bounced, tileAt(state, 9, 6)], [[], [[9, 6]], '#'])
  // hors de la salle, rien n'a changé
  assert.equal(engine.wallFate(run, mapId, 11, 3), 'falls')
  state.cracks = [{ id: 'crack_essai', x: 9, y: 7, broken: false, hides: 'vein' }]
  assert.equal(blastAt(ctx, { x: 8, y: 7 }).broken.length, 1)
  assert.equal(tileAt(state, 9, 7), '.')
})

/* ───────── Ce qui suit un mur abattu ───────── */

test('par la brèche : les monstres passent, la brume et la nuit n’y changent rien, le souffle suivant va plus loin', () => {
  const { engine } = game
  const ctx = lab()
  const { run, mapId, state, me } = ctx
  // un monstre d'un côté du mur du couloir, le héros de l'autre
  const foe = { ...saved(plainFloor(engine.createRun({ name: 'Zed', classId: 'warrior', difficulty: 'normal' }).world.maps[game.data.MAP_ORDER[0]]).enemies.find((enemy) => !enemy.isBoss)), id: 'foe_essai', x: 10, y: 3, alive: true }
  state.enemies = [foe]
  assert.equal(engine.isCellFreeForEnemy(run, mapId, 11, 3, foe.id), false, 'un mur : le monstre ne passe pas')
  assert.ok(!engine.getEnemyMoveOptions(run, mapId, foe).some((option) => option.nx >= 11), 'aucun pas vers le couloir')
  foe.x = -40
  blastAt(ctx, { x: 12, y: 3 })
  Object.assign(foe, { x: 10, y: 3, currentHp: foe.currentHp })
  assert.equal(engine.isCellFreeForEnemy(run, mapId, 11, 3, foe.id), true, 'la brèche : il passe')
  assert.ok(engine.getEnemyMoveOptions(run, mapId, foe).some((option) => option.nx === 11 && option.ny === 3), 'un pas dans la brèche')
  assert.ok(engine.getEnemyMoveOptions(run, mapId, foe).some((option) => option.nx === 12 && option.ny === 3), 'et jusque dans le couloir')
  // le héros voit le monstre à travers la brèche, la nuit comme dans la brume : la case ouverte est connue
  place(me, { x: 12, y: 3 })
  engine.revealAround(run, mapId, 12, 3)
  assert.equal(engine.isTileDiscovered(run, 'p1', mapId, 11, 3), true)
  foe.x = 11
  assert.equal(engine.enemyInSight(run, 'p1', foe), true)
  state.modifiers = ['night']
  assert.equal(engine.enemyInSight(run, 'p1', foe), true, 'la nuit, tout contre lui')
  state.modifiers = []
  // le souffle d'une nouvelle bombe traverse la brèche : il touche ce qui se tient au-delà
  Object.assign(foe, { x: 10, y: 3 })
  const before = foe.currentHp
  const blast = blastAt(ctx, { x: 12, y: 3 })
  assert.ok(blast.cells.some(([x, y]) => x === 10 && y === 3), 'la croix va jusqu’à la salle')
  assert.ok(foe.currentHp < before, 'le monstre de l’autre côté est soufflé')
})

test('les murs abattus sont gardés dans la sauvegarde, et les règles tiennent après chargement', () => {
  const { engine } = game
  const ctx = lab()
  const { run, mapId } = ctx
  blastAt(ctx, { x: 8, y: 6 })
  blastAt(ctx, { x: 6, y: 7 })
  const copy = engine.hydrateRun(saved(run))
  const state = copy.world.maps[mapId]
  assert.deepEqual(state.brokenWalls, [[9, 6], [5, 7]])
  assert.deepEqual([tileAt(state, 9, 6), tileAt(state, 5, 7)], ['.', '.'])
  assert.deepEqual(state.blasts, [], 'les explosions passées ne se rejouent pas')
  assert.deepEqual([engine.wallFate(copy, mapId, 4, 7), engine.wallFate(copy, mapId, 9, 7), engine.wallFate(copy, mapId, 0, 5)], ['between', 'falls', 'edge'])
  // une sauvegarde abîmée : ce qui n'est pas un mur abattu est écarté, rien d'autre ne bouge
  const broken = saved(run)
  broken.world.maps[mapId].brokenWalls = [[9, 6], [0, 0], [99, 99], 'x', null, [1.5, 2]]
  broken.world.maps[mapId].bossRooms = [{ x: 1, y: 1, width: 2, height: 2 }, null, { x: 'a' }]
  const mended = engine.hydrateRun(broken).world.maps[mapId]
  assert.deepEqual(mended.brokenWalls, [[9, 6]])
  assert.deepEqual(mended.bossRooms, [{ x: 1, y: 1, width: 2, height: 2 }])
})

test('une sauvegarde d’avant les murs à la bombe se charge : aucun mur abattu, et la salle du boss retrouvée autour de lui', () => {
  const { engine, data } = game
  seeded(41, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.navigateToMap(run, 'p1', data.MAP_ORDER[3])
    const old = saved(run)
    for (const state of Object.values(old.world.maps)) {
      delete state.brokenWalls
      delete state.bossRooms
    }
    const copy = engine.hydrateRun(old)
    assert.deepEqual(campaignProblems(engine, copy), [])
    for (const [mapId, state] of Object.entries(copy.world.maps)) {
      assert.deepEqual(state.brokenWalls, [], `${mapId} : aucun mur abattu`)
      const bosses = state.enemies.filter((enemy) => enemy.isBoss)
      assert.equal(state.bossRooms.length, bosses.length, `${mapId} : une salle par boss`)
      for (const boss of bosses) {
        assert.ok(state.bossRooms.some((room) => boss.x >= room.x && boss.x < room.x + room.width && boss.y >= room.y && boss.y < room.y + room.height), `${mapId} : le boss est dans sa salle`)
      }
      // rien d'autre n'a changé
      assert.deepEqual(state.tiles, run.world.maps[mapId].tiles, `${mapId} : le plan`)
      assert.deepEqual(state.enemies.map((enemy) => enemy.id), run.world.maps[mapId].enemies.map((enemy) => enemy.id), `${mapId} : les monstres`)
    }
  })
})

/* ───────── La salle du boss, à la création d'un étage ───────── */

test('la salle du boss d’un étage : sa salle dégagée et son mur sur un étage assemblé, les murs autour de lui ailleurs, toute la carte pour un boss qui ne bouge pas', () => {
  const { engine, data } = game
  const stats = { floors: 0, assembled: 0, drawn: 0 }
  for (let seed = 1; seed <= 12; seed += 1) {
    for (const [mapIndex, mapId] of data.MAP_ORDER.entries()) {
      seeded(seed * 53 + mapIndex, () => {
        const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
        if (mapIndex > 0) engine.navigateToMap(run, 'p1', mapId)
        const state = run.world.maps[mapId]
        const label = `${mapId}, graine ${seed * 53 + mapIndex}`
        const boss = state.enemies.find((enemy) => enemy.isBoss)
        stats.floors += 1
        assert.deepEqual(state.brokenWalls, [], `${label} : aucun mur abattu au départ`)
        assert.equal(state.bossRooms.length, boss ? 1 : 0, `${label} : une salle par boss`)
        if (!boss) return
        const [room] = state.bossRooms
        assert.ok(boss.x >= room.x && boss.x < room.x + room.width && boss.y >= room.y && boss.y < room.y + room.height, `${label} : le boss est né dans sa salle`)
        const ring = data.WALL_RULES.bossRing
        const around = { x: boss.x - ring, y: boss.y - ring, width: ring * 2 + 1, height: ring * 2 + 1 }
        if (state.assembled) {
          stats.assembled += 1
          // la salle dégagée d'un étage assemblé (six cases sur quatre) et le mur qui l'entoure — ou, s'il
          // n'y avait pas de place pour lui dans la salle, les murs autour de lui
          if (room.width !== around.width) assert.deepEqual([room.width, room.height], [data.ROOM_WIDTH + 2, data.ROOM_HEIGHT + 2], `${label} : la salle dégagée et son mur`)
        } else {
          stats.drawn += 1
          assert.deepEqual(room, around, `${label} : les murs à ${ring} cases de lui`)
        }
        // aucun de ces murs ne tombe (hors mur fissuré)
        for (let y = room.y; y < room.y + room.height; y += 1) {
          for (let x = room.x; x < room.x + room.width; x += 1) {
            const fate = engine.wallFate(run, mapId, x, y)
            if (fate && !state.cracks.some((crack) => crack.x === x && crack.y === y)) assert.notEqual(fate, 'falls', `${label} : mur ${key(x, y)} de la salle du boss`)
          }
        }
      })
    }
  }
  assert.ok(stats.floors >= 200 && stats.assembled >= 40 && stats.drawn >= 40, JSON.stringify(stats))
  // un boss qui ne quitte pas sa place tient toute la carte : Cerbère, le boss du tutoriel
  for (const [mapId, map] of Object.entries(data.MAPS)) {
    if (!map.boss?.fixed && !map.isHell) continue
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.navigateToMap(run, 'p1', mapId)
    const state = run.world.maps[mapId]
    if (!state?.enemies.some((enemy) => enemy.isBoss)) continue
    assert.deepEqual(state.bossRooms, [{ x: 0, y: 0, width: map.width, height: map.height }], `${mapId} : toute la carte`)
    state.tiles.forEach((row, y) => [...row].forEach((tile, x) => {
      if (tile === '#') assert.notEqual(engine.wallFate(run, mapId, x, y), 'falls', `${mapId} : mur ${key(x, y)}`)
    }))
  }
})

test('à plusieurs : le second boss a sa salle, et les murs d’une carte agrandie suivent les mêmes règles', () => {
  const { engine, data } = game
  let twins = 0
  let wide = 0
  for (let seed = 1; seed <= 10; seed += 1) {
    seeded(seed * 17 + 3, () => {
      const mapId = data.MAP_ORDER[4 + (seed % 10)]
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
      const state = run.world.maps[mapId]
      const bosses = state.enemies.filter((enemy) => enemy.isBoss)
      assert.equal(state.bossRooms.length, bosses.length, `${mapId} : une salle par boss`)
      if (bosses.length > 1) twins += 1
      for (const boss of bosses) {
        assert.ok(state.bossRooms.some((room) => boss.x >= room.x && boss.x < room.x + room.width && boss.y >= room.y && boss.y < room.y + room.height), `${mapId} : chaque boss est né dans une salle`)
      }
      const width = state.tiles[0].length
      if (width > data.MAPS[mapId].width) wide += 1
      // le bord de la carte agrandie tient, l'ancien bord entre deux parties n'en est plus un
      for (let y = 0; y < state.tiles.length; y += 1) {
        assert.equal(engine.wallFate(run, mapId, 0, y), 'edge')
        assert.equal(engine.wallFate(run, mapId, width - 1, y), 'edge')
        if (width > data.MAPS[mapId].width && state.tiles[y][data.MAPS[mapId].width - 1] === '#' && y > 0 && y < state.tiles.length - 1) {
          assert.notEqual(engine.wallFate(run, mapId, data.MAPS[mapId].width - 1, y), 'edge', `${mapId} : l’ancien bord, ligne ${y}`)
        }
      }
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(twins >= 4 && wide >= 6, `${twins} cartes à deux boss, ${wide} cartes agrandies`)
})
