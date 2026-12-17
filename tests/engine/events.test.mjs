/**
 * Événements d'étage : un défi facultatif tiré à la création de la carte — élite errant, monstres
 * endormis, chasse au trésor, prisonnier, rituel, brume qui avance, autel à défendre. Annoncé à
 * l'entrée, avec sa progression et sa récompense ; jamais sur la première carte, au tutoriel ni dans
 * les zones secrètes.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

const game = useGame()
const key = (cell) => `${cell.x},${cell.y}`
const steps = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Une campagne (solo, ou à `players`) qui a visité dans l'ordre les `count` premières cartes. */
function campaignThrough(count, players = 1) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: `Ami ${index + 1}`, classId: ['mage', 'archer', 'druid'][index - 1] })
  for (const mapId of data.MAP_ORDER.slice(1, count)) {
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  }
  return run
}

/** Une campagne solo arrêtée sur une carte qui a tiré l'événement `kind` (on cherche une graine qui le donne). */
/** Un étage sans règle spéciale ni piège à mâchoires : seul l'événement compte dans ces tests. */
function onlyTheEvent(state) {
  state.modifiers = []
  delete state.storm
  for (const enemy of state.enemies) delete enemy.stealth
  state.traps = state.traps.filter((trap) => trap.type !== 'snare')
  return state
}

/**
 * La « brume qui avance » n'est plus tirée (la brume qui se referme, règle d'étage, la remplace) mais les
 * étages d'anciennes sauvegardes qui la portent doivent continuer de vivre : on la pose à la main.
 */
function legacyMist(players) {
  const { engine, data } = game
  return seeded(7, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: `Ami ${index + 1}`, classId: 'mage' })
    const mapId = data.MAP_ORDER[2]
    for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
    const state = onlyTheEvent(run.world.maps[mapId])
    state.enemies = state.enemies.filter((enemy) => !enemy.elite && !enemy.wave)
    for (const enemy of state.enemies) {
      delete enemy.asleep
      delete enemy.jailer
    }
    state.npcs = state.npcs.filter((npc) => !['prisoner', 'ritual', 'defense_altar'].includes(npc.role))
    state.event = { kind: 'mist', status: 'active', steps: 0, covered: 0, from: state.start.x <= (state.width ?? 16) / 2 ? 'left' : 'right' }
    return { run, mapId, state, event: state.event, me: run.players.p1, seed: 7 }
  })
}

function withEvent(kind, players = 1) {
  const { engine, data } = game
  if (kind === 'mist') return legacyMist(players)
  for (let seed = 1; seed <= 300; seed += 1) {
    const found = seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: `Ami ${index + 1}`, classId: 'mage' })
      for (const mapId of data.MAP_ORDER.slice(1, 9)) {
        for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
        const state = run.world.maps[mapId]
        if (state.event?.kind === kind) {
          // seul l'événement compte ici : pas de modificateur qui changerait la vue ou les monstres
          onlyTheEvent(state)
          // (il faut un coin tranquille pour y marcher : sinon, la carte suivante)
          if (!findQuietPair(run, mapId)) continue
          return { run, mapId, state, event: state.event, me: run.players.p1, seed }
        }
      }
      return null
    })
    if (found) return found
  }
  throw new Error(`aucune graine ne donne l'événement « ${kind} »`)
}

/** Deux cases de sol voisines, libres et sans piège, loin des monstres : pour marcher sans rien déclencher. */
function quietPair(run, mapId) {
  const pair = findQuietPair(run, mapId)
  if (!pair) throw new Error('pas de coin tranquille sur cette carte')
  return pair
}

function findQuietPair(run, mapId) {
  const { engine } = game
  const state = run.world.maps[mapId]
  // (ni sur un obstacle — un pont de cordes se rompt après un passage — ni sur un tonneau)
  const busy = new Set([state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.resources, ...state.traps, ...(state.obstacles ?? []), ...(state.barrels ?? []), ...(state.event?.clues ?? []), state.event?.treasure].filter(Boolean).map(key))
  for (const trap of state.traps) {
    if (trap.gate) busy.add(key(trap.gate))
    if (trap.from) busy.add(key(trap.from))
  }
  const calm = (cell) => state.tiles[cell.y]?.[cell.x] === '.' && !busy.has(key(cell)) && !engine.enemyAtPosition(run, cell.x, cell.y, mapId) && state.enemies.every((enemy) => !enemy.alive || steps(enemy, cell) >= 3)
  const reach = walkSteps(game, run, mapId, state.start)
  for (const cellKey of reach.keys()) {
    const [x, y] = cellKey.split(',').map(Number)
    const a = { x, y }
    const b = { x: x + 1, y }
    if (x >= 2 && x <= 12 && calm(a) && calm(b)) return [a, b]
  }
  return null
}

/** Fait faire `count` pas à `pid`, en allers-retours entre deux cases tranquilles. */
function walk(run, pid, count) {
  const { engine } = game
  const me = run.players[pid]
  const [a, b] = quietPair(run, me.mapId)
  me.position = { ...a }
  for (let n = 0; n < count; n += 1) {
    const result = engine.attemptMove(run, pid, me.position.x === a.x ? 1 : -1, 0)
    assert.equal(result.ok, true, result.reason)
  }
}

/** `pid` tue `enemy` (points de vie ramenés à 1 avant chaque coup) ; rend l'or gagné par `pid`. */
function kill(run, enemy, pid = 'p1') {
  const { engine } = game
  const me = run.players[pid]
  const before = me.gold
  engine.syncVitals(run, pid, true)
  if (!engine.combatOf(run, pid)) engine.startCombat(run, pid, enemy)
  for (let guard = 0; guard < 80 && engine.combatOf(run, pid); guard += 1) {
    const battle = engine.combatOf(run, pid)
    engine.syncVitals(run, pid, true)
    // (le héros des essais est de niveau 1 : on désarme le monstre, c'est sa mort qu'on veut voir)
    battle.enemyStats = { ...battle.enemyStats, attack: 1 }
    if (battle.actor === 'enemy') {
      engine.runEnemyTurn(run, pid)
      continue
    }
    battle.enemyHp = 1
    // ni bouclier ni garde : un boss en lève parfois en entrant
    battle.enemyEffects = []
    battle.playerAp = Math.max(battle.playerAp, 4)
    const actor = battle.turnOf ?? pid
    if (!engine.playerNormalAttack(run, actor)?.ok) engine.endPlayerTurn(run, actor)
  }
  assert.equal(enemy.alive, false, `le monstre est tombé (joueur : ${me.hp} PV, à terre : ${Boolean(me.dead)}, phase ${me.phase} ; journal : ${me.eventLog.slice(0, 3).join(' | ')})`)
  me.pendingLootModal = null
  return me.gold - before
}

/** Pose `pid` sur une case libre à côté de `target`. */
function standBeside(run, pid, target) {
  const { engine, data } = game
  const me = run.players[pid]
  const state = run.world.maps[me.mapId]
  const map = engine.mapOf(run, me.mapId)
  const cell = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
    .find((spot) => data.mapIsWalkable(map, spot.x, spot.y, state.tiles) && !engine.enemyAtPosition(run, spot.x, spot.y, me.mapId))
  if (!cell) {
    // tout est pris autour : un monstre s'efface
    const taken = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
      .find((spot) => data.mapIsWalkable(map, spot.x, spot.y, state.tiles))
    assert.ok(taken, 'une case de sol à côté')
    const enemy = engine.enemyAtPosition(run, taken.x, taken.y, me.mapId)
    enemy.x = -50
    enemy.y = -50
    me.position = taken
    return
  }
  me.position = cell
}

test('un événement sur environ deux étages sur trois ; aucun sur la première carte ni hors du parcours', () => {
  const { engine, data } = game
  const kinds = Object.keys(engine.FLOOR_EVENTS)
  assert.deepEqual([...kinds].sort(), ['altar', 'elite', 'mist', 'prisoner', 'ritual', 'sleepers', 'treasure'])
  assert.equal(engine.EVENT_RULES.chance, 0.65)
  let floors = 0
  let events = 0
  const seen = new Set()
  for (let seed = 1; seed <= 50; seed += 1) {
    seeded(seed, () => {
      const run = campaignThrough(data.MAP_ORDER.length, 1 + (seed % 2))
      data.MAP_ORDER.forEach((mapId, index) => {
        const event = run.world.maps[mapId].event
        const view = engine.floorEventOf(run, mapId)
        if (index === 0) {
          assert.equal(event, null, 'première carte : aucun événement')
          assert.equal(view, null)
          assert.ok(run.world.maps[mapId].enemies.every((enemy) => !enemy.elite && !enemy.asleep), 'ni élite ni dormeur sur la première carte')
          return
        }
        floors += 1
        if (!event) return
        events += 1
        seen.add(event.kind)
        assert.ok(kinds.includes(event.kind))
        assert.equal(event.status, 'active')
        assert.deepEqual([view.id, view.status], [event.kind, 'active'])
        assert.ok(view.name && view.text && typeof view.progress === 'string' && view.progress, `${event.kind} : nom, phrase, progression`)
      })
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(events / floors > 0.52 && events / floors < 0.76, `un événement sur ${Math.round((events / floors) * 100)} % des étages`)
  assert.deepEqual([...seen].sort(), kinds.filter((kind) => kind !== 'mist').sort(), 'tous les événements sortent — sauf la brume qui avance, qui n’est plus tirée')
  seeded(2, () => {
    const run = campaignThrough(5)
    for (const mapId of Object.keys(data.MAPS).filter((id) => !data.MAP_ORDER.includes(id))) {
      engine.navigateToMap(run, 'p1', mapId)
      assert.equal(run.world.maps[mapId].event, null, `${mapId} : pas d’événement`)
    }
    const dungeon = engine.generateProceduralSecretDungeon(run, 'p1')
    engine.navigateToMap(run, 'p1', dungeon)
    assert.equal(run.world.maps[dungeon].event, null)
  })
})

test('l’événement s’annonce en arrivant, survit à un chargement, et une ancienne sauvegarde se charge sans', () => {
  const { engine, data } = game
  const { run, mapId, event } = withEvent('treasure', 2)
  const def = engine.FLOOR_EVENTS.treasure
  for (const pid of run.playerOrder) {
    assert.equal(run.players[pid].eventLog.filter((line) => line.includes(`Événement — ${def.name} : ${def.text}`)).length, 1, `${pid} : annoncé une fois`)
  }
  const loaded = engine.hydrateRun(saved(run))
  assert.deepEqual(saved(loaded.world.maps[mapId].event), saved(event))
  assert.deepEqual(saved(engine.hydrateRun(saved(loaded))), saved(loaded), 'un second chargement ne change rien')
  const old = saved(run)
  for (const state of Object.values(old.world.maps)) delete state.event
  old.world.maps[data.MAP_ORDER[1]].event = { kind: 'evenement_disparu', status: 'active' }
  const resumed = engine.hydrateRun(old)
  assert.ok(resumed)
  assert.equal(resumed.world.maps[mapId].event, null)
  assert.equal(resumed.world.maps[data.MAP_ORDER[1]].event, null, 'un événement inconnu est écarté')
  assert.deepEqual(campaignProblems(engine, resumed), [])
})

test('élite errant : plus fort, il chasse le joueur ; vaincu, il paie trois fois et laisse toujours une pièce', () => {
  const { engine } = game
  const { run, state, event, me, mapId } = withEvent('elite')
  const elite = state.enemies.find((enemy) => enemy.id === event.enemyId)
  assert.ok(elite?.elite && elite.alive && !elite.isBoss)
  assert.equal(state.enemies.filter((enemy) => enemy.elite).length, 1, 'un seul élite')
  assert.ok(walkSteps(game, run, mapId, state.start).has(key(elite)), 'on peut le rejoindre')
  // un monstre ordinaire du même gabarit, pour comparer
  const twin = { ...saved(elite), id: 'jumeau', elite: false, x: -9, y: -9 }
  state.enemies.push(twin)
  engine.syncVitals(run, 'p1', true)
  engine.startCombat(run, 'p1', twin)
  const plain = { ...engine.combatOf(run, 'p1').enemyStats, name: engine.combatOf(run, 'p1').enemyName }
  run.combats.length = 0
  const plainGold = kill(run, twin)
  engine.startCombat(run, 'p1', elite)
  const strong = engine.combatOf(run, 'p1')
  assert.equal(strong.enemyStats.maxHp, Math.floor(plain.maxHp * 1.6), 'points de vie : ×1,6')
  assert.equal(strong.enemyStats.attack, Math.floor(plain.attack * 1.2), 'attaque : ×1,2')
  assert.equal(strong.enemyName, `${plain.name} d’élite`)
  run.combats.length = 0

  // il flaire le joueur et vient à lui : à force de tours d'horloge, le combat s'engage
  const [spot] = quietPair(run, mapId)
  me.position = { ...spot }
  const far = [...walkSteps(game, run, mapId, spot).entries()].filter(([, distance]) => distance >= 3 && distance <= 5).map(([cell]) => cell.split(',').map(Number))
  const free = far.find(([x, y]) => !engine.enemyAtPosition(run, x, y, mapId) && state.tiles[y][x] === '.')
  engine.moveEnemyTo(run, elite, free[0], free[1])
  for (const other of state.enemies) if (other !== elite && other.alive) { other.x = -20; other.y = -20 }
  const startDistance = steps(elite, me.position)
  let fought = false
  for (let tick = 0; tick < 400 && !fought; tick += 1) {
    engine.tickWorld(run, engine.WORLD_TIMING.enemyMoveEvery)
    fought = Boolean(engine.combatOf(run, 'p1'))
  }
  assert.ok(fought, `parti à ${startDistance} cases, l’élite finit par engager le combat`)
  assert.equal(engine.combatOf(run, 'p1').enemyRefId, elite.id)
  assert.equal(engine.floorEventOf(run, mapId).status, 'active')

  const items = me.inventory.filter((item) => item.kind === 'equipment').length
  const gold = kill(run, elite)
  assert.ok(Math.abs(gold - plainGold * 3) <= 2, `or : ${gold} pour ${plainGold} d’ordinaire (×3)`)
  assert.equal(state.event.status, 'done')
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Élite vaincu')
  assert.ok(me.inventory.filter((item) => item.kind === 'equipment').length > items || (me.pendingLootModal?.items?.length ?? 0) > 0 || me.eventLog.some((line) => /butin/i.test(line)), 'il laisse une pièce d’équipement')
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('monstres endormis : ils ne bougent pas, et qui les frappe joue le premier', () => {
  const { engine } = game
  const { run, state, mapId, me } = withEvent('sleepers')
  const asleep = state.enemies.filter((enemy) => enemy.asleep)
  assert.ok(asleep.length >= 2, `${asleep.length} dormeurs`)
  assert.ok(asleep.every((enemy) => enemy.alive && !enemy.isBoss))
  assert.equal(engine.floorEventOf(run, mapId).progress, `${asleep.length} endormis`)
  // l'horloge tourne : les dormeurs restent où ils sont
  const [spot] = quietPair(run, mapId)
  me.position = { ...spot }
  const places = asleep.map((enemy) => key(enemy))
  for (let tick = 0; tick < 150; tick += 1) engine.tickWorld(run, engine.WORLD_TIMING.enemyMoveEvery)
  run.combats.length = 0
  assert.deepEqual(asleep.map((enemy) => key(enemy)), places, 'aucun dormeur n’a bougé')

  // on en frappe un : c'est au joueur de jouer, et le monstre perd son premier tour — à tous les coups
  for (const enemy of asleep) {
    engine.syncVitals(run, 'p1', true)
    engine.startCombat(run, 'p1', enemy)
    const battle = engine.combatOf(run, 'p1')
    assert.equal(battle.actor, 'player', 'l’initiative au joueur')
    assert.ok(battle.enemyEffects.some((effect) => effect.type === 'debuff' && effect.stat === 'sleep' && effect.turns >= 1), 'le monstre dort encore')
    assert.equal(enemy.asleep, false, 'réveillé pour la suite')
    assert.match(me.eventLog.slice(0, 3).join(' '), /dormait : tu le prends par surprise/)
    run.combats.length = 0
  }
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Plus aucun dormeur')
})

test('chasse au trésor : trois indices à ramasser, puis le coffre de la Cartographe sort de terre', () => {
  const { engine } = game
  const { run, state, event, me, mapId } = withEvent('treasure')
  assert.equal(event.clues.length, 3)
  const reach = walkSteps(game, run, mapId, state.start)
  const others = [state.start, state.exit, ...state.npcs, ...state.chests, ...state.resources, ...state.traps, ...state.enemies].filter(Boolean).map(key)
  for (const clue of event.clues) {
    assert.ok(reach.has(key(clue)), 'un indice se rejoint à pied')
    assert.ok(!others.includes(key(clue)), 'seul sur sa case')
    assert.equal(clue.found, false)
  }
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Indices 0/3')
  const chests = state.chests.length
  event.clues.forEach((clue, index) => {
    // on arrive sur l'indice d'un pas, depuis une case voisine
    for (const enemy of state.enemies) if (enemy.alive && steps(enemy, clue) <= 2) { enemy.x = -30; enemy.y = -30 }
    const from = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: clue.x + dx, y: clue.y + dy, dx: -dx, dy: -dy })).find((cell) => state.tiles[cell.y]?.[cell.x] === '.')
    assert.ok(from, 'une case de sol à côté de l’indice')
    me.position = { x: from.x, y: from.y }
    const result = engine.attemptMove(run, 'p1', from.dx, from.dy)
    assert.equal(result.ok, true, result.reason)
    assert.equal(clue.found, true)
    if (index < 2) {
      assert.equal(engine.floorEventOf(run, mapId).progress, `Indices ${index + 1}/3`)
      assert.equal(state.chests.length, chests, 'pas encore de trésor')
    }
  })
  assert.equal(event.status, 'done')
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Trésor découvert')
  assert.equal(state.chests.length, chests + 1)
  const chest = state.chests.at(-1)
  assert.ok(steps(chest, event.treasure) <= 2 && state.tiles[chest.y][chest.x] === '.' && !chest.opened, 'le coffre est là où le trésor était caché')
  assert.match(me.eventLog.slice(0, 3).join(' '), /trésor de la Cartographe/)
  // repasser sur un indice ne refait rien
  me.position = { x: event.clues[0].x, y: event.clues[0].y }
  walk(run, 'p1', 4)
  assert.equal(state.chests.length, chests + 1)
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('prisonnier : la cage reste fermée tant que le geôlier vit ; libéré, il paie et ouvre son étal', () => {
  const { engine } = game
  const { run, state, event, me, mapId } = withEvent('prisoner')
  const npc = state.npcs.find((entry) => entry.id === event.npcId)
  const jailer = state.enemies.find((enemy) => enemy.id === event.jailerId)
  assert.ok(npc?.role === 'prisoner' && jailer?.jailer && jailer.alive && !jailer.isBoss)
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Le geôlier a la clé')
  standBeside(run, 'p1', npc)
  assert.match(engine.freePrisoner(run, 'p1', npc.id).reason, /geôlier a la clé/)
  // un autre monstre ne donne pas la clé
  const other = state.enemies.find((enemy) => enemy.alive && !enemy.isBoss && !enemy.jailer)
  if (other) {
    kill(run, other)
    assert.equal(event.key, false)
  }
  kill(run, jailer)
  assert.equal(event.key, true)
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Clé trouvée : ouvre la cage')
  // de loin : non
  me.position = { ...state.start }
  if (steps(me.position, npc) > 1) assert.match(engine.freePrisoner(run, 'p1', npc.id).reason, /Approche/)
  standBeside(run, 'p1', npc)
  const gold = me.gold
  const freed = engine.freePrisoner(run, 'p1', npc.id)
  assert.equal(freed.ok, true, freed.reason)
  assert.ok(freed.gold > 0 && me.gold === gold + freed.gold)
  assert.equal(event.status, 'done')
  assert.equal(npc.role, 'wandering_merchant', 'il devient marchand')
  assert.ok(engine.getWanderingMerchantStock(run, 'p1', npc.id).length > 0, 'son étal est garni')
  assert.equal(engine.freePrisoner(run, 'p1', npc.id).ok, false, 'on ne le libère qu’une fois')
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('rituel : chaque pas le rapproche de sa fin ; brisé à temps il rapporte, achevé il renforce le boss', () => {
  const { engine } = game
  const bossStats = (run, state) => {
    const boss = state.enemies.find((enemy) => enemy.isBoss && enemy.alive)
    engine.syncVitals(run, 'p1', true)
    engine.startCombat(run, 'p1', boss)
    const stats = { ...engine.combatOf(run, 'p1').enemyStats }
    run.combats.length = 0
    return stats
  }
  // brisé à temps
  {
    const { run, state, event, me, mapId } = withEvent('ritual')
    const npc = state.npcs.find((entry) => entry.id === event.npcId)
    assert.equal(npc.role, 'ritual')
    assert.equal(event.stepsLeft, 70)
    const calm = bossStats(run, state)
    walk(run, 'p1', 10)
    assert.equal(event.stepsLeft, 60, 'dix pas de moins')
    assert.equal(engine.floorEventOf(run, mapId).progress, '60 pas avant la fin')
    me.position = { ...state.start }
    if (steps(me.position, npc) > 1) assert.match(engine.interruptRitual(run, 'p1', npc.id).reason, /Approche/)
    standBeside(run, 'p1', npc)
    const gold = me.gold
    const done = engine.interruptRitual(run, 'p1', npc.id)
    assert.equal(done.ok, true, done.reason)
    assert.equal(me.gold, gold + done.gold)
    assert.equal(event.status, 'done')
    assert.ok(!state.npcs.some((entry) => entry.id === npc.id), 'le cercle disparaît')
    walk(run, 'p1', 80)
    assert.equal(event.status, 'done', 'les pas ne comptent plus')
    assert.deepEqual(bossStats(run, state), calm, 'le boss reste ce qu’il était')
    assert.deepEqual(campaignProblems(engine, run), [])
  }
  // achevé
  {
    const { run, state, event, mapId } = withEvent('ritual')
    const calm = bossStats(run, state)
    walk(run, 'p1', 69)
    assert.equal(event.status, 'active')
    assert.equal(event.stepsLeft, 1)
    walk(run, 'p1', 1)
    assert.equal(event.status, 'failed')
    assert.equal(engine.floorEventOf(run, mapId).progress, 'Rituel achevé : boss renforcé')
    assert.ok(!state.npcs.some((entry) => entry.role === 'ritual'), 'le cercle s’éteint')
    const fed = bossStats(run, state)
    assert.equal(fed.maxHp, Math.floor(calm.maxHp * 1.2), 'boss : +20 % de points de vie')
    assert.equal(fed.attack, Math.floor(calm.attack * 1.12), 'boss : +12 % d’attaque')
    assert.equal(engine.interruptRitual(run, 'p1', event.npcId).ok, false, 'trop tard')
    // les monstres ordinaires, eux, ne changent pas
    assert.deepEqual(campaignProblems(engine, run), [])
  }
})

test('brume qui avance : une colonne tous les huit pas ; dedans on voit à un pas et on s’use ; le boss vaincu la dissipe', () => {
  const { engine } = game
  // vaincre le boss à temps
  {
    const { run, state, event, me, mapId } = withEvent('mist')
    assert.deepEqual([event.steps, event.covered], [0, 0])
    walk(run, 'p1', 8)
    assert.equal(event.covered, 1, 'huit pas : une colonne')
    walk(run, 'p1', 16)
    assert.equal(event.covered, 3)
    assert.equal(engine.floorEventOf(run, mapId).progress, `Brume 3/${state.width ?? 16}`)
    // dans la brume : un pas ronge, et on ne voit qu'autour de soi ; hors d'elle, non
    const width = state.width ?? 16
    const inMist = (x) => (event.from === 'right' ? x >= width - event.covered : x < event.covered)
    event.covered = 6
    event.steps = 6 * 8
    // (ni portail ni piège sous les pieds : on veut voir la brume seule)
    const busy = new Set([state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.resources, ...state.traps, ...state.traps.map((trap) => trap.gate), ...state.traps.map((trap) => trap.from)].filter(Boolean).map(key))
    const calm = (x, y) => state.tiles[y]?.[x] === '.' && !busy.has(`${x},${y}`) && !engine.enemyAtPosition(run, x, y, mapId)
    const cells = [...walkSteps(game, run, mapId, state.start).keys()].map((cell) => cell.split(',').map(Number))
    // (… et sans monstre ordinaire à la ronde : un combat engagé en passant fausserait la suite, seul le boss compte ici)
    state.enemies = state.enemies.filter((enemy) => enemy.isBoss)
    const foggy = cells.find(([x, y]) => inMist(x) && inMist(x + 1) && calm(x, y) && calm(x + 1, y))
    assert.ok(foggy, 'une case dans la brume')
    me.position = { x: foggy[0], y: foggy[1] }
    engine.syncVitals(run, 'p1', true)
    const hp = me.hp
    state.discovered = []
    assert.equal(engine.attemptMove(run, 'p1', 1, 0).ok, true)
    assert.equal(me.hp, hp - Math.max(1, Math.floor(hp * 0.02)), `un pas dans la brume ronge 2 % des points de vie (${hp} → ${me.hp})`)
    assert.ok(state.discovered.length <= 9, `on n’y voit qu’à un pas (${state.discovered.length} cases)`)
    me.hp = 2
    engine.attemptMove(run, 'p1', -1, 0)
    assert.equal(me.hp, 1, 'la brume ne tue pas : il reste toujours un point de vie')
    engine.attemptMove(run, 'p1', 1, 0)
    assert.equal(me.hp, 1)
    // le boss tombe : la brume se dissipe, ceux qui l'ont vaincu sont payés
    assert.equal(me.mapId, mapId, 'toujours sur l’étage')
    assert.equal(engine.combatOf(run, 'p1'), null, 'aucun combat engagé en marchant dans la brume')
    for (const boss of state.enemies.filter((enemy) => enemy.isBoss && enemy.alive)) kill(run, boss)
    assert.equal(state.bossDefeated, true)
    assert.equal(event.status, 'done')
    assert.match(me.eventLog.slice(0, 6).join(' '), /avant que la brume ait tout pris/)
    const covered = event.covered
    walk(run, 'p1', 20)
    assert.equal(event.covered, covered, 'elle n’avance plus')
    assert.deepEqual(campaignProblems(engine, run), [])
  }
  // elle couvre tout
  {
    const { run, state, event, mapId } = withEvent('mist')
    const width = state.width ?? 16
    walk(run, 'p1', width * 8 - 1)
    assert.equal(event.status, 'active')
    walk(run, 'p1', 1)
    assert.equal(event.status, 'failed')
    assert.equal(event.covered, width)
    assert.ok(!state.modifiers.includes('thick_mist'), 'elle ne laisse plus de règle d’étage derrière elle')
    assert.equal(engine.floorEventOf(run, mapId).progress, 'La brume a tout couvert')
    assert.deepEqual(campaignProblems(engine, run), [])
  }
})

/** Les ennemis du combat de `pid`, tels que la carte les connaît. */
function siegeFoes(run, pid = 'p1') {
  const { engine } = game
  const battle = engine.combatOf(run, pid)
  const state = run.world.maps[battle.mapId]
  return engine.combatFoes(battle).map((foe) => ({ ...foe, onMap: state.enemies.find((enemy) => enemy.id === foe.enemyRefId) }))
}

/** Les pierres de refonte de `me`, une entrée par pierre. */
function reforgeStones(me) {
  return Object.entries(me.materials).flatMap(([material, owned]) => (material.startsWith('reforge_stone_') ? new Array(owned).fill(material) : []))
}

/** Donne la main à `pid` dans son combat (les ennemis, désarmés, jouent s'il le faut ; les alliés passent). */
function handTo(run, pid) {
  const { engine } = game
  for (let guard = 0; guard < 12; guard += 1) {
    const battle = engine.combatOf(run, pid)
    if (!battle) return null
    battle.enemyStats = { ...battle.enemyStats, attack: 1 }
    for (const foe of battle.reinforcements ?? []) foe.enemyStats = { ...foe.enemyStats, attack: 1 }
    for (const member of battle.participants) engine.syncVitals(run, member, true)
    if (battle.actor === 'enemy') {
      engine.runEnemyTurn(run, battle.participants[0])
      continue
    }
    const hand = engine.isGroupCombat(battle) ? (battle.turnOf ?? battle.participants[0]) : battle.participants[0]
    if (hand === pid) return battle
    engine.endPlayerTurn(run, hand)
  }
  throw new Error(`la main n’arrive jamais à ${pid}`)
}

/** Fait tomber l'ennemi `refId` du combat de `pid`, sans toucher aux autres. */
function fell(run, refId, pid = 'p1') {
  const { engine } = game
  for (let guard = 0; guard < 60; guard += 1) {
    const battle = handTo(run, pid)
    if (!battle || !engine.combatFoes(battle).some((foe) => foe.enemyRefId === refId)) return
    if (engine.isGroupCombat(battle)) assert.equal(engine.selectCombatTarget(run, pid, refId).ok, true)
    const foe = battle.enemyRefId === refId ? battle : battle.reinforcements.find((entry) => entry.enemyRefId === refId)
    foe.enemyHp = 1
    foe.enemyEffects = []
    if (battle.participants[0] === pid) battle.playerAp = Math.max(battle.playerAp, 4)
    else battle.allies[pid].playerAp = Math.max(battle.allies[pid].playerAp, 4)
    if (!engine.playerNormalAttack(run, pid)?.ok) engine.endPlayerTurn(run, pid)
  }
  throw new Error('l’ennemi ne tombe pas')
}

/** `pid` fuit son combat, à coup sûr. */
function fleeFor(run, pid) {
  const { engine } = game
  const battle = handTo(run, pid)
  if (battle.participants[0] === pid) battle.playerAp = 6
  else battle.allies[pid].playerAp = 6
  const random = Math.random
  Math.random = () => 0
  try {
    const fled = engine.fleeCombat(run, pid)
    assert.equal(fled.success, true, fled.reason)
  } finally {
    Math.random = random
  }
}

test('autel à défendre : les vagues s’enchaînent dans le même combat, sans répit, puis le meneur ; lui tombé, un coffre', () => {
  const { engine } = game
  const { run, state, event, me, mapId } = withEvent('altar')
  const npc = state.npcs.find((entry) => entry.id === event.npcId)
  assert.equal(npc.role, 'defense_altar')
  assert.match(npc.dialogue, /vagues/, 'la réplique de l’autel porte la règle')
  assert.match(npc.dialogue, /meneur/)
  assert.deepEqual([event.wave, event.waves], [0, 3])
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Vague 1/3')
  me.position = { ...state.start }
  if (steps(me.position, npc) > 1) assert.match(engine.defendAltar(run, 'p1', npc.id).reason, /Approche/)
  const chests = state.chests.length
  const realBoss = state.enemies.find((enemy) => enemy.isBoss && enemy.alive)
  assert.ok(realBoss, 'la carte a son boss')
  standBeside(run, 'p1', npc)
  engine.syncVitals(run, 'p1', true)
  const goldBefore = me.gold
  me.pendingLootModal = null
  // (une montée de niveau soigne : on l'écarte, pour voir que rien d'autre ne le fait)
  me.nextXp = 1e9
  const called = engine.defendAltar(run, 'p1', npc.id)
  assert.equal(called.ok, true, called.reason)
  assert.equal(called.wave, 1)
  const combatId = engine.combatOf(run, 'p1').id
  assert.deepEqual(engine.combatOf(run, 'p1').siege, { npcId: npc.id, wave: 1, waves: 3, seq: 1 })
  assert.equal(engine.defendAltar(run, 'p1', npc.id).ok, false, 'on ne rappelle pas l’autel en plein siège')

  const sizes = []
  for (let wave = 1; wave <= 3; wave += 1) {
    const battle = engine.combatOf(run, 'p1')
    assert.equal(battle?.id, combatId, `vague ${wave} : c’est toujours le même combat`)
    assert.equal(battle.siege.wave, wave)
    assert.equal(battle.siege.seq, wave)
    assert.equal(engine.floorEventOf(run, mapId).progress, `Vague ${wave}/3`)
    const foes = siegeFoes(run)
    sizes.push(foes.length)
    for (const foe of foes) {
      assert.equal(foe.onMap.wave, wave)
      assert.equal(foe.onMap.alive, true)
      assert.ok(!foe.onMap.leader && !foe.enemyIsBoss, 'un monstre ordinaire')
      assert.ok(event.templates.includes(foe.enemyTemplateId), 'un monstre de l’étage')
      assert.ok(steps(foe.onMap, npc) <= 4 || steps(foe.onMap, me.position) <= 4, 'il surgit tout près')
    }
    assert.equal(new Set(foes.map((foe) => `${foe.onMap.x},${foe.onMap.y}`)).size, foes.length, 'chacun sa case')
    if (wave === 3) {
      // seul face à deux monstres : personne n'attend, le tour n'a pas de durée
      handTo(run, 'p1')
      assert.equal(engine.isGroupCombat(engine.combatOf(run, 'p1')), true)
      assert.equal(engine.teamPhaseRemaining(run, 'p1'), null)
      const turn = engine.combatOf(run, 'p1').turn
      for (let n = 0; n < 14; n += 1) engine.tickWorld(run, 5000)
      const waiting = engine.combatOf(run, 'p1')
      assert.equal(waiting.actor, 'player', 'la main reste au joueur')
      assert.equal(waiting.turn, turn, 'son tour n’a pas été passé d’office')
      assert.equal(waiting.phaseLeft, undefined, 'pas de sablier')
      assert.ok(!me.eventLog.some((line) => /Temps écoulé/.test(line)))
    }
    // pas de répit : la blessure et les effets du héros passent d'une vague à l'autre
    for (const foe of foes.slice(0, -1)) fell(run, foe.enemyRefId)
    const last = handTo(run, 'p1')
    me.hp = 7
    last.playerEffects.push({ id: `mark-${wave}`, type: 'buff', stat: 'attackPercent', value: 0.01, turns: 9 })
    const turnBefore = last.turn
    const target = foes.at(-1).enemyRefId
    for (let guard = 0; guard < 30 && siegeFoes(run).some((foe) => foe.enemyRefId === target); guard += 1) {
      const now = engine.combatOf(run, 'p1')
      assert.equal(now.actor, 'player')
      if (engine.isGroupCombat(now)) engine.selectCombatTarget(run, 'p1', target)
      const foe = now.enemyRefId === target ? now : now.reinforcements.find((entry) => entry.enemyRefId === target)
      foe.enemyHp = 1
      foe.enemyEffects = []
      now.playerAp = 4
      engine.playerNormalAttack(run, 'p1')
    }
    const after = engine.combatOf(run, 'p1')
    assert.ok(after, `vague ${wave} repoussée : le combat ne se ferme pas`)
    assert.equal(after.id, combatId)
    assert.equal(me.hp, 7, 'le héros n’est pas soigné entre deux vagues')
    assert.ok(after.playerEffects.some((effect) => effect.id === `mark-${wave}`), 'ses effets restent')
    assert.equal(after.turn, turnBefore, 'le tour en cours continue')
    assert.equal(after.actor, 'player')
    assert.equal(event.wave, wave)
    assert.equal(event.status, 'active')
    assert.equal(state.chests.length, chests, 'pas de coffre avant la fin')
    assert.ok(me.eventLog.some((line) => (wave < 3 ? new RegExp(`Vague ${wave + 1}/3`) : /meneur/).test(line)), 'le journal annonce la suite')
  }
  assert.deepEqual(sizes, [1, 1, 2], `monstres par vague : ${sizes.join(', ')}`)
  assert.deepEqual([...engine.EVENT_RULES.altarWaveSizes], sizes)

  // le meneur : le boss de la carte, amoindri, qui n'en est pas un pour la carte
  const final = engine.combatOf(run, 'p1')
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Le meneur')
  assert.equal(engine.combatFoes(final).length, 1)
  assert.equal(final.enemyIsBoss, true, 'il se bat comme un boss')
  assert.equal(final.enemyTemplateId, realBoss.templateId)
  assert.deepEqual([final.siege.wave, final.siege.seq, final.siege.leader], [4, 4, true])
  const leader = state.enemies.find((enemy) => enemy.id === final.enemyRefId)
  assert.deepEqual([leader.isBoss, leader.leader, leader.wave], [false, 'boss', 4])
  const leaderStats = { ...final.enemyStats }
  fell(run, leader.id)
  assert.equal(engine.combatOf(run, 'p1'), null, 'le siège est fini')
  assert.equal(leader.alive, false)
  assert.equal(event.status, 'done')
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Autel sauvé')
  assert.equal(state.chests.length, chests + 1)
  assert.equal(state.chests.at(-1).rarityBias, 'legendary')
  assert.ok(steps(state.chests.at(-1), npc) <= 3, 'le coffre apparaît près de l’autel')
  assert.ok(!state.bossDefeated && realBoss.alive, 'le boss de la carte garde toujours la sortie')
  assert.equal(engine.defendAltar(run, 'p1', npc.id).ok, false, 'l’autel n’a plus besoin d’aide')

  // le bilan additionne tout le siège, et le meneur laisse une pièce
  const modal = me.pendingLootModal
  assert.equal(modal.siege, true)
  assert.equal(modal.enemyName, 'Les assaillants de l’autel')
  assert.equal(modal.gold, me.gold - goldBefore, 'l’or des six combats')
  assert.ok(modal.items.length >= 1, 'la pièce du meneur')
  assert.ok(modal.xp > 0)
  // l'autel laisse une pierre de refonte à celui qui l'a défendu, à la rareté de l'étage : dans sa bourse, au bilan, au journal
  const stones = reforgeStones(me)
  assert.equal(stones.length, 1, 'une pierre, une seule')
  assert.ok(Object.keys(game.data.reforgeWeightsAt(game.data.MAP_ORDER.indexOf(mapId))).includes(stones[0].replace('reforge_stone_', '')), stones[0])
  assert.deepEqual(modal.materials.filter((entry) => entry.material.startsWith('reforge_stone_')), [{ material: stones[0], quantity: 1 }])
  assert.ok(me.eventLog.some((line) => /L’autel te laisse une pierre de refonte/.test(line)))
  assert.deepEqual(campaignProblems(engine, run), [])

  // amoindri : 70 % de la vie et 85 % de l'attaque du vrai boss
  engine.syncVitals(run, 'p1', true)
  me.pendingLootModal = null
  engine.startCombat(run, 'p1', realBoss)
  const real = engine.combatOf(run, 'p1').enemyStats
  assert.ok(Math.abs(leaderStats.maxHp - real.maxHp * engine.EVENT_RULES.altarLeaderHp) <= 1, `vie ${leaderStats.maxHp} contre ${real.maxHp}`)
  assert.ok(Math.abs(leaderStats.attack - real.attack * engine.EVENT_RULES.altarLeaderAttack) <= 1, `attaque ${leaderStats.attack} contre ${real.attack}`)
  assert.ok(engine.EVENT_RULES.altarLeaderHp < 1 && engine.EVENT_RULES.altarLeaderAttack < 1)
})

test('autel : fuir ou tomber pendant le siège le fait repartir de sa première vague', () => {
  const { engine } = game
  const { run, state, event, me, mapId } = withEvent('altar')
  const npc = state.npcs.find((entry) => entry.id === event.npcId)
  const waveFoes = () => state.enemies.filter((enemy) => enemy.alive && enemy.wave)
  const start = () => {
    standBeside(run, 'p1', npc)
    engine.syncVitals(run, 'p1', true)
    const called = engine.defendAltar(run, 'p1', npc.id)
    assert.equal(called.ok, true, called.reason)
    assert.equal(called.wave, 1)
    assert.equal(siegeFoes(run).length, 1, 'la première vague')
  }
  const toThirdWave = () => {
    fell(run, siegeFoes(run)[0].enemyRefId)
    assert.equal(event.wave, 1)
    fell(run, siegeFoes(run)[0].enemyRefId)
    assert.equal(event.wave, 2)
    assert.equal(siegeFoes(run).length, 2, 'la troisième vague : deux monstres')
  }

  // fuite
  start()
  toThirdWave()
  fleeFor(run, 'p1')
  assert.equal(engine.combatOf(run, 'p1'), null)
  assert.equal(waveFoes().length, 0, 'les assaillants se retirent')
  assert.deepEqual([event.wave, event.status], [0, 'active'])
  assert.equal(engine.floorEventOf(run, mapId).progress, 'Vague 1/3')
  assert.ok(me.eventLog.some((line) => /se retirent/.test(line)))

  // défaite
  start()
  toThirdWave()
  const battle = handTo(run, 'p1')
  const deaths = me.deaths
  for (let guard = 0; guard < 20 && engine.combatOf(run, 'p1'); guard += 1) {
    const now = engine.combatOf(run, 'p1')
    now.enemyStats = { ...now.enemyStats, attack: 99999, critChance: 0 }
    for (const foe of now.reinforcements ?? []) foe.enemyStats = { ...foe.enemyStats, attack: 99999 }
    now.playerEffects = []
    me.hp = 1
    if (now.actor === 'enemy') engine.runEnemyTurn(run, 'p1')
    else engine.endPlayerTurn(run, 'p1')
  }
  assert.ok(battle)
  assert.equal(me.deaths, deaths + 1, 'le héros est tombé')
  assert.equal(engine.combatOf(run, 'p1'), null)
  assert.equal(waveFoes().length, 0)
  assert.deepEqual([event.wave, event.status], [0, 'active'])

  // et l'on peut retenter : première vague de nouveau
  start()
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('autel d’une ancienne sauvegarde : un assaillant resté là est écarté, le siège repart de sa première vague', () => {
  const { engine } = game
  const { run, state, event, me } = withEvent('altar')
  const npc = state.npcs.find((entry) => entry.id === event.npcId)
  // (avant, on appelait les vagues une à une : la deuxième attendait à côté de l'autel)
  event.wave = 1
  state.enemies.push({ id: 'wave_old', templateId: event.templates[0], x: npc.x, y: npc.y + 1, isBoss: false, alive: true, currentHp: 10, currentMana: 0, wave: 2 })
  standBeside(run, 'p1', npc)
  engine.syncVitals(run, 'p1', true)
  const called = engine.defendAltar(run, 'p1', npc.id)
  assert.equal(called.ok, true, called.reason)
  assert.equal(called.wave, 1)
  assert.ok(!state.enemies.some((enemy) => enemy.id === 'wave_old'), 'l’ancien assaillant a disparu')
  assert.equal(event.wave, 0)
  assert.deepEqual(siegeFoes(run).map((foe) => foe.onMap.wave), [1])
  assert.ok(me.eventLog.some((line) => /Vague 1\/3/.test(line)))
})

test('autel à plusieurs : un allié rejoint le siège par l’autel, les vagues grossissent, et le siège tient si l’un s’en va', () => {
  const { engine } = game
  const { run, state, event } = withEvent('altar', 2)
  const npc = state.npcs.find((entry) => entry.id === event.npcId)
  // (pas de monstre libre alentour : seuls les assaillants comptent)
  for (const enemy of state.enemies.filter((entry) => !entry.isBoss)) {
    enemy.x = -40
    enemy.y = -40
  }
  standBeside(run, 'p1', npc)
  for (const pid of ['p1', 'p2']) engine.syncVitals(run, pid, true)
  assert.equal(engine.defendAltar(run, 'p1', npc.id).ok, true)
  const combat = engine.combatOf(run, 'p1')
  run.players.p2.position = { ...run.players.p1.position }
  const joined = engine.defendAltar(run, 'p2', npc.id)
  assert.equal(joined.ok, true, joined.reason)
  assert.equal(joined.joined, true)
  assert.equal(engine.combatOf(run, 'p2'), combat, 'le même combat')
  assert.deepEqual([...combat.participants].sort(), ['p1', 'p2'])
  assert.equal(siegeFoes(run).length, 1, 'la première vague était déjà là')

  // deuxième vague : un monstre seul, plus un par allié debout au combat
  fell(run, siegeFoes(run)[0].enemyRefId)
  assert.equal(event.wave, 1)
  assert.equal(siegeFoes(run).length, 2)
  for (const pid of ['p1', 'p2']) assert.ok(run.players[pid].eventLog.some((line) => /Vague 2\/3/.test(line)), `${pid} est prévenu`)

  // l'un s'en va : le siège continue pour l'autre
  fleeFor(run, 'p2')
  assert.equal(engine.combatOf(run, 'p2'), null)
  assert.equal(engine.combatOf(run, 'p1'), combat)
  assert.deepEqual([event.wave, event.status], [1, 'active'], 'le siège n’est pas retombé')
  assert.equal(siegeFoes(run).length, 2)
  for (const foe of siegeFoes(run)) fell(run, foe.enemyRefId)
  assert.equal(event.wave, 2)
  assert.equal(siegeFoes(run).length, 2, 'seul de nouveau : deux monstres')

  // enregistré en plein siège, le combat se retrouve tel quel et la suite arrive
  const loaded = engine.hydrateRun(saved(run))
  const again = engine.combatOf(loaded, 'p1')
  assert.deepEqual(again.siege, combat.siege)
  for (const foe of siegeFoes(run)) fell(run, foe.enemyRefId)
  const final = engine.combatOf(run, 'p1')
  assert.equal(final.siege.leader, true)
  assert.equal(final.enemyIsBoss, true)
  fell(run, final.enemyRefId)
  assert.equal(event.status, 'done')
  assert.equal(engine.combatOf(run, 'p1'), null)
  assert.equal(state.chests.at(-1).rarityBias, 'legendary')
  assert.ok(!state.bossDefeated)
  // la pierre de refonte de l'autel : à celui qui l'a défendu jusqu'au bout, pas à celui qui a fui
  assert.deepEqual([reforgeStones(run.players.p1).length, reforgeStones(run.players.p2).length], [1, 0])
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('autel à plusieurs : chacun de ceux qui l’ont défendu reçoit sa pierre de refonte', () => {
  const { engine } = game
  const { run, state, event } = withEvent('altar', 2)
  const npc = state.npcs.find((entry) => entry.id === event.npcId)
  for (const enemy of state.enemies.filter((entry) => !entry.isBoss)) Object.assign(enemy, { x: -40, y: -40 })
  standBeside(run, 'p1', npc)
  for (const pid of ['p1', 'p2']) engine.syncVitals(run, pid, true)
  assert.equal(engine.defendAltar(run, 'p1', npc.id).ok, true)
  run.players.p2.position = { ...run.players.p1.position }
  assert.equal(engine.defendAltar(run, 'p2', npc.id).ok, true)
  for (let guard = 0; guard < 12 && event.status === 'active'; guard += 1) {
    for (const foe of siegeFoes(run)) fell(run, foe.enemyRefId)
  }
  assert.equal(event.status, 'done')
  for (const pid of ['p1', 'p2']) {
    const me = run.players[pid]
    const stones = reforgeStones(me)
    assert.equal(stones.length, 1, `${pid} : une pierre, une seule`)
    assert.ok(me.pendingLootModal.materials.some((entry) => entry.material === stones[0] && entry.quantity === 1), `${pid} : son bilan la montre`)
    assert.ok(me.eventLog.some((line) => /L’autel te laisse une pierre de refonte/.test(line)))
  }
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('à plusieurs : l’événement est le même pour tous, et un allié peut y prendre part', () => {
  const { engine } = game
  const { run, state, event, mapId } = withEvent('prisoner', 2)
  assert.equal(engine.floorEventOf(run, mapId).id, 'prisoner')
  const npc = state.npcs.find((entry) => entry.id === event.npcId)
  const jailer = state.enemies.find((enemy) => enemy.id === event.jailerId)
  // Ana tue le geôlier, c'est Bo qui ouvre la cage
  kill(run, jailer, 'p1')
  assert.equal(event.key, true)
  for (const pid of ['p1', 'p2']) assert.ok(run.players[pid].eventLog.some((line) => /clé de cage/.test(line)), `${pid} est prévenu`)
  standBeside(run, 'p2', npc)
  const freed = engine.freePrisoner(run, 'p2', npc.id)
  assert.equal(freed.ok, true, freed.reason)
  assert.equal(event.status, 'done')
  assert.deepEqual(campaignProblems(engine, run), [])
})
