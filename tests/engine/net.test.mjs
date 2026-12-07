/**
 * Le jeu à plusieurs par le réseau, sans navigateur : un hôte et des invités reliés en mémoire.
 * L'hôte fait tourner le moteur ; chaque invité garde une copie de la campagne, tenue à jour par les
 * changements que l'hôte diffuse, et lui envoie ses intentions.
 */
import process from 'node:process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { botsFor, campaignProblems, farness, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
let net = null
let patch = null
let transports = null

/** Les modules du réseau, chargés comme dans le jeu. */
async function modules() {
  // COOP_PATH : faire tester une copie du module (défauts volontaires), sans toucher au vrai fichier
  net ??= await game.load(process.env.COOP_PATH ?? '/src/net/coop.js')
  patch ??= await game.load('/src/net/patch.js')
  transports ??= await game.load('/src/net/transports.js')
}

const BUILD = 'essai-1'
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

/** Ce que l'hôte partage d'une campagne : tout sauf ses minuteurs et le temps de jeu. */
function sharedView(run) {
  const copy = JSON.parse(JSON.stringify(run))
  delete copy.clock
  delete copy.metadata.playTimeMs
  return copy
}

/** Attend qu'une condition devienne vraie (les messages voyagent de façon asynchrone). */
async function until(check, label, limit = 200) {
  for (let i = 0; i < limit; i += 1) {
    if (check()) return
    await tick(2)
  }
  assert.fail(`toujours pas : ${label}`)
}

/** Un hôte avec sa campagne, sur un réseau en mémoire. */
async function hostWith(run, network = transports.memoryNetwork()) {
  const holder = { run }
  const actions = []
  const host = net.createHostSession({
    engine: game.engine,
    getRun: () => holder.run,
    build: BUILD,
    hostPid: () => holder.run.playerOrder[0],
    describeCampaign: () => ({ name: holder.run.players.p1.name, difficulty: holder.run.metadata.difficulty }),
    onGuestAction: (pid, name, value) => actions.push({ pid, name, value }),
  })
  const code = await host.open(network)
  return { host, code, network, holder, actions }
}

/** Un invité qui rejoint `code` et choisit son personnage selon `choose`. */
async function guestJoin(network, code, { device, name = 'Bo', build = BUILD, choose = { create: { name: 'Bo', classId: 'mage' } } } = {}) {
  const mirror = { run: null, pid: null, events: [], status: [], campaign: null, roster: [] }
  const guest = net.createGuestSession({
    transport: network,
    code,
    device,
    name,
    build,
    onCampaign: (offer) => {
      mirror.campaign = offer
      // sans consigne, le joueur qui revient reprend le personnage qu'il avait dans cette campagne
      if (choose) guest.claim(choose)
      else if (offer.mine) guest.claim({ pid: offer.mine })
    },
    onWelcome: (pid, state) => {
      mirror.pid = pid
      mirror.run = state
    },
    onPatch: (ops) => patch.applyOps(mirror.run, ops),
    onEvents: (list) => mirror.events.push(...list),
    onStatus: (status, detail) => mirror.status.push(detail ? `${status}: ${detail}` : status),
    onRoster: (players) => {
      mirror.roster = players
    },
  })
  await guest.start()
  return { guest, mirror }
}

test('différences d’état : appliquer les changements redonne exactement la campagne', async () => {
  await modules()
  const { engine } = game
  seeded(3, () => {
    const holder = { run: engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' }) }
    engine.addPlayer(holder.run, { name: 'Bo', classId: 'mage' })
    const base = sharedView(holder.run)
    const bots = botsFor(game, holder, 3)
    let opsTotal = 0
    for (let step = 0; step < 600; step += 1) {
      bots[step % bots.length].bot.step()
      engine.tickWorld(holder.run, 120)
      if (step % 7 === 0) {
        const ops = patch.diffState(base, holder.run, { exclude: ['clock', 'metadata.playTimeMs'] })
        opsTotal += ops.length
        patch.applyOps(base, ops)
        assert.deepEqual(base, sharedView(holder.run), `pas ${step}`)
      }
    }
    assert.ok(opsTotal > 100, `${opsTotal} changements transmis`)
    // un chemin piégé ne doit jamais atteindre le prototype
    const target = {}
    patch.applyOps(target, [{ p: ['__proto__', 'polluted'], v: 1 }, { p: ['constructor', 'prototype', 'x'], v: 1 }])
    assert.equal({}.polluted, undefined)
    assert.equal(Object.prototype.x, undefined)
  })
})

test('les longs messages sont découpés puis recollés', async () => {
  await modules()
  const text = JSON.stringify({ big: 'x'.repeat(100_000), n: 1 })
  const pieces = transports.frame(text)
  assert.ok(pieces.length > 5)
  const unframe = transports.createUnframer()
  let whole = null
  for (const piece of [...pieces].reverse()) whole = unframe(piece) ?? whole
  assert.equal(whole, text)
  assert.equal(transports.frame('{"court":1}').length, 1)
})

test('un invité rejoint, crée son personnage et reçoit la campagne', async () => {
  await modules()
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  assert.match(code, /^[A-Z2-9]{6}$/)
  const { mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'la campagne arrive chez l’invité')
  assert.equal(mirror.pid, 'p2')
  assert.equal(holder.run.playerOrder.length, 2)
  assert.equal(holder.run.players.p2.device, 'appareil-bo')
  assert.equal(holder.run.players.p2.classId, 'mage')
  assert.equal(holder.run.players.p2.away, false)
  assert.ok(mirror.campaign.canCreate)
  assert.deepEqual(mirror.run, sharedView(holder.run))
  assert.equal(mirror.run.clock, undefined, 'les minuteurs de l’hôte restent chez lui')
  // la campagne devient une campagne à plusieurs : les cartes s'agrandissent, chez l'invité aussi
  assert.equal(mirror.run.world.maps[run.players.p1.mapId].width, 32)
  host.close()
})

test('l’invité agit par l’hôte, pour son seul personnage, et voit le résultat', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder, actions } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const me = () => holder.run.players.p2
  // aucun monstre dans les parages : un pas à côté de l'un d'eux lancerait un combat
  for (const enemy of holder.run.world.maps[me().mapId].enemies) if (enemy.alive) Object.assign(enemy, { x: -40, y: -40 })
  host.flush()
  // un pas vers une case libre
  const map = engine.currentMap(holder.run, 'p2')
  const tiles = holder.run.world.maps[me().mapId].tiles
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  const free = dirs.find(([dx, dy]) => {
    const x = me().position.x + dx
    const y = me().position.y + dy
    return data.mapIsWalkable(map, x, y, tiles) && !engine.enemyAtPosition(holder.run, x, y, me().mapId)
  })
  assert.ok(free, 'une case libre à côté')
  const before = { ...me().position }
  const result = await guest.act('attemptMove', [free[0], free[1], { deferPortalTransition: true }])
  assert.equal(result.ok, true)
  assert.deepEqual(me().position, { x: before.x + free[0], y: before.y + free[1] })
  assert.deepEqual(mirror.run.players.p2.position, me().position, 'la copie de l’invité est à jour quand le résultat arrive')
  assert.deepEqual(holder.run.players.p1.position, run.players.p1.position)
  assert.deepEqual(actions.map((entry) => [entry.pid, entry.name]), [['p2', 'attemptMove']])

  // un pas, c'est une case : un invité qui en demande dix (vers la case d'où il vient) n'en fait qu'une
  const jump = await guest.act('attemptMove', [-free[0] * 10, -free[1] * 10])
  assert.equal(jump.ok, true, JSON.stringify(jump))
  assert.deepEqual(me().position, before, 'revenu d’une seule case')
  // et la récompense d'un défi est plafonnée à ce qu'un défi rapporte
  const gold = me().gold
  await guest.act('claimChallengeReward', [999999, 0])
  assert.ok(me().gold - gold <= 200, `or gagné : ${me().gold - gold}`)
  actions.length = 1

  // ce qu'un invité ne peut pas demander
  const refused = await guest.act('addPlayer', [{ name: 'Intrus', classId: 'mage' }])
  assert.equal(refused.ok, false)
  const sneaky = await guest.act('hydrateRun', [{}])
  assert.equal(sneaky.ok, false)
  assert.equal(holder.run.playerOrder.length, 2)
  // une demande qui plante côté hôte ne casse rien
  const broken = await guest.act('equipItem', [{ nope: true }])
  assert.equal(typeof broken, 'object')
  assert.deepEqual(mirror.run, sharedView(holder.run))
  host.close()
})

test('une autre version du jeu est refusée poliment', async () => {
  await modules()
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { mirror } = await guestJoin(network, code, { device: 'vieux', build: 'ancienne' })
  await until(() => mirror.status.some((entry) => entry.startsWith('refused')), 'refus')
  assert.match(mirror.status.find((entry) => entry.startsWith('refused')), /version/)
  assert.equal(holder.run.playerOrder.length, 1)
  assert.equal(mirror.run, null)
  host.close()
})

test('un invité qui revient retrouve son personnage ; absent, il n’est plus sur la carte', async () => {
  await modules()
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const first = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => first.mirror.run, 'arrivée')
  holder.run.players.p2.gold = 777
  host.flush()
  first.guest.leave()
  await until(() => holder.run.players.p2.away, 'le personnage devient absent')
  assert.equal(engine.playersOnMap(holder.run, holder.run.players.p2.mapId).some((player) => player.id === 'p2'), false)

  // le même appareil revient par le salon : son personnage lui est proposé en premier, il retrouve Bo et son or
  const again = await guestJoin(network, code, { device: 'appareil-bo', choose: null })
  await until(() => again.mirror.run, 'retour')
  assert.equal(again.mirror.pid, 'p2')
  assert.equal(again.mirror.campaign.mine, 'p2', 'son personnage de cette campagne lui est désigné')
  assert.equal(holder.run.players.p2.away, false)
  assert.equal(again.mirror.run.players.p2.gold, 777)
  assert.equal(holder.run.playerOrder.length, 2)

  // un autre appareil peut reprendre un personnage absent, pas celui de l'hôte ni un personnage en jeu
  again.guest.leave()
  await until(() => holder.run.players.p2.away, 'départ')
  const other = await guestJoin(network, code, { device: 'tablette', choose: null })
  await until(() => other.mirror.campaign, 'choix proposé')
  assert.equal(other.mirror.campaign.mine, null, 'cet appareil n’a pas de personnage ici')
  assert.deepEqual(other.mirror.campaign.characters.map((entry) => entry.pid), ['p2'])
  other.guest.claim({ pid: 'p1' })
  await until(() => other.mirror.status.some((entry) => entry.startsWith('refused')), 'refus du personnage de l’hôte')
  host.close()
})

test('un invité qui part en plein combat le quitte comme une fuite', async () => {
  await modules()
  const { engine } = game
  await seeded(9, async () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const { host, code, network, holder } = await hostWith(run)
    const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
    await until(() => mirror.run, 'arrivée')
    const enemy = holder.run.world.maps[holder.run.players.p2.mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.syncVitals(holder.run, 'p2', true)
    engine.startCombat(holder.run, 'p2', enemy)
    const battle = engine.combatOf(holder.run, 'p2')
    battle.enemyHp = Math.floor(battle.enemyStats.maxHp / 2)
    host.flush()
    await until(() => mirror.run.combats.length === 1, 'le combat arrive chez l’invité')
    guest.leave()
    await until(() => holder.run.players.p2.away, 'départ')
    assert.equal(engine.combatOf(holder.run, 'p2'), null)
    assert.equal(enemy.alive, true)
    assert.ok(enemy.currentHp < engine.enemyTuning(holder.run, 'p2', false).hp * 10_000, 'le monstre reste blessé')
    host.close()
  })
})

test('à trois, chacun voit la même campagne pendant que le monde tourne', async () => {
  await modules()
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const bo = await guestJoin(network, code, { device: 'bo' })
  const cy = await guestJoin(network, code, { device: 'cy', choose: { create: { name: 'Cy', classId: 'archer' } } })
  await until(() => bo.mirror.run && cy.mirror.run, 'arrivées')
  await until(() => bo.mirror.roster.length === 2, 'la liste des joueurs')
  assert.deepEqual(holder.run.playerOrder, ['p1', 'p2', 'p3'])
  const bots = botsFor(game, holder, 11)
  for (let step = 0; step < 300; step += 1) {
    bots[step % bots.length].bot.step()
    const events = engine.tickWorld(holder.run, 150)
    if (events.length) host.shareEvents(events)
    if (step % 5 === 0) host.flush()
  }
  host.flush()
  await tick(20)
  assert.deepEqual(bo.mirror.run, sharedView(holder.run))
  assert.deepEqual(cy.mirror.run, sharedView(holder.run))
  assert.ok(bo.mirror.events.length > 0, 'les événements du monde arrivent aussi')
  host.close()
  await until(() => bo.mirror.status.some((entry) => entry.startsWith('closed')), 'fin de partie annoncée')
})

test('une carte secrète générée chez l’hôte existe aussi sur l’appareil de l’invité', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  // l'hôte ouvre un portail secret : le donjon est généré chez lui, et voyage avec la campagne
  const secretId = engine.generateProceduralSecretDungeon(holder.run, 'p1')
  const hostMap = data.MAPS[secretId]
  host.flush()
  await until(() => mirror.run.world.generatedMaps?.[secretId], 'la carte générée arrive chez l’invité')
  try {
    // l'appareil de l'invité a son propre registre de cartes, qui ne connaît pas celle-ci
    delete data.MAPS[secretId]
    assert.equal(engine.mapOf(mirror.run, secretId), null)
    assert.equal(engine.nextLevelInfo({ ...mirror.run, players: { p2: { ...mirror.run.players.p2, hubReturnMapId: secretId } } }, 'p2').name, 'la zone secrète', 'jamais un identifiant à l’écran')
    assert.equal(engine.adoptGeneratedMaps(mirror.run), 1)
    assert.equal(engine.adoptGeneratedMaps(mirror.run), 0, 'une fois suffit')
    assert.equal(data.MAPS[secretId], mirror.run.world.generatedMaps[secretId])
    assert.equal(engine.mapOf(mirror.run, secretId).name, hostMap.name)
    assert.deepEqual(mirror.run, sharedView(holder.run), 'la campagne de l’invité n’est pas modifiée')
    // l'invité passe par le campement puis entre dans le donjon : sa copie le suit jusque-là
    await guest.act('enterHub', [secretId])
    assert.equal(engine.nextLevelInfo(mirror.run, 'p2').name, hostMap.name)
    const arrival = await guest.act('startNextLevel', [])
    assert.equal(arrival.mapId, secretId)
    assert.equal(engine.currentMap(mirror.run, 'p2').name, hostMap.name)
    assert.equal(mirror.run.players.p2.returnMapId, run.players.p1.mapId, 'le portail de retour ramène à la carte d’origine')
    // ni une carte du jeu ni un identifiant étranger n'entrent par là
    const first = data.MAPS[run.players.p1.mapId]
    const fake = { world: { generatedMaps: { [first.id]: { id: first.id, name: 'Piège' }, autre: { id: 'autre', name: 'Piège' }, __proto__: null } } }
    assert.equal(engine.adoptGeneratedMaps(fake), 0)
    assert.equal(data.MAPS[first.id], first)
    assert.equal(data.MAPS.autre, undefined)
    assert.equal(engine.adoptGeneratedMaps(null), 0)
  } finally {
    data.MAPS[secretId] = hostMap
    host.close()
  }
})

/**
 * Ce qui doit être vrai de la case où un joueur vient d'être posé sur la carte d'un autre : à l'autre
 * bout de la carte, ou tout près de lui s'il arrive à terre (`beside`).
 */
function assertArrivedOnMapOf(engine, data, run, pid, leaderPid, label, { beside = false } = {}) {
  const me = run.players[pid]
  const leader = run.players[leaderPid]
  assert.equal(me.mapId, leader.mapId, `${label} : même carte que l’hôte`)
  assert.equal(me.mapIndex, leader.mapIndex, `${label} : même étage de la progression`)
  assert.equal(me.phase, 'exploring', label)
  const state = run.world.maps[me.mapId]
  const map = engine.mapOf(run, me.mapId)
  if (beside) {
    const distance = Math.abs(me.position.x - leader.position.x) + Math.abs(me.position.y - leader.position.y)
    assert.ok(distance >= 1 && distance <= 4, `${label} : tout près de l’hôte (${distance} pas)`)
  } else {
    const far = farness(game, run, me.mapId, leader.position, me.position)
    assert.ok(far.share >= 0.8, `${label} : à l’autre bout de la carte (${far.steps} pas sur ${far.longest} possibles)`)
  }
  assert.ok(data.mapIsWalkable(map, me.position.x, me.position.y, state.tiles), `${label} : sur une case où l’on marche`)
  const at = (entity) => entity && entity.x === me.position.x && entity.y === me.position.y
  assert.equal(state.enemies.some((enemy) => enemy.alive && at(enemy)), false, `${label} : pas sur un monstre`)
  assert.equal([...(state.npcs ?? []), ...(state.chests ?? []), ...(state.resources ?? []), ...(state.traps ?? [])].some(at), false, `${label} : pas sur un PNJ, un coffre, une ressource ou un piège`)
  assert.equal([state.exit, state.secretPortal, state.backPortal, state.campPortal].some(at), false, `${label} : pas sur un portail`)
  assert.deepEqual(campaignProblems(engine, run), [], label)
}

test('salon : on arrive sur la carte de l’hôte, où qu’il soit, à l’autre bout, puis chacun reste libre de partir', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  // l'hôte a déjà avancé seul jusqu'à la troisième carte
  engine.navigateToMap(run, 'p1', data.MAP_ORDER[1])
  engine.navigateToMap(run, 'p1', data.MAP_ORDER[2])
  const { host, code, network, holder } = await hostWith(run)
  const first = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => first.mirror.run, 'arrivée')
  assert.equal(holder.run.players.p2.mapId, data.MAP_ORDER[2], 'le nouveau venu n’est pas laissé sur la première carte')
  assertArrivedOnMapOf(engine, data, holder.run, 'p2', 'p1', 'nouveau personnage')
  assert.deepEqual(first.mirror.run.players.p2.position, holder.run.players.p2.position)
  assert.match(holder.run.players.p2.eventLog.join(' '), /Bo/)

  // une fois là, il part seul vers la carte suivante : l'hôte ne bouge pas, et rien ne le ramène
  const hostBefore = { mapId: holder.run.players.p1.mapId, position: { ...holder.run.players.p1.position } }
  const next = await first.guest.act('startNextLevel', [])
  assert.equal(next.mapId, data.MAP_ORDER[3])
  assert.deepEqual({ mapId: holder.run.players.p1.mapId, position: holder.run.players.p1.position }, hostBefore)
  for (let i = 0; i < 5; i += 1) host.shareEvents(engine.tickWorld(holder.run, 500))
  host.flush()
  assert.equal(holder.run.players.p2.mapId, data.MAP_ORDER[3], 'chacun son étage, une fois la partie rejointe')

  // une coupure du réseau : l'hôte le voit partir, puis il se reconnecte tout seul et reste où il était
  const where = { ...holder.run.players.p2.position }
  first.guest.leave()
  await until(() => holder.run.players.p2.away, 'coupure')
  const blip = await network.join(code)
  let welcomed = false
  blip.onmessage = (text) => {
    if (JSON.parse(text).t === 'welcome') welcomed = true
  }
  blip.send(JSON.stringify({ t: 'hello', proto: net.PROTOCOL, build: BUILD, device: 'appareil-bo', name: 'Bo', resume: true }))
  await until(() => welcomed, 'reconnexion')
  assert.equal(holder.run.players.p2.away, false)
  assert.equal(holder.run.players.p2.mapId, data.MAP_ORDER[3], 'une reconnexion ne téléporte pas')
  assert.deepEqual(holder.run.players.p2.position, where)
  blip.close()
  await until(() => holder.run.players.p2.away, 'départ')

  // il quitte, l'hôte entre dans un donjon secret ; revenir par le salon l'y amène, avec le bon retour
  const secretId = engine.generateProceduralSecretDungeon(holder.run, 'p1')
  engine.navigateToMap(holder.run, 'p1', secretId)
  const again = await guestJoin(network, code, { device: 'appareil-bo', choose: null })
  await until(() => again.mirror.run, 'retour')
  assertArrivedOnMapOf(engine, data, holder.run, 'p2', 'p1', 'retour dans une zone secrète')
  assert.equal(holder.run.players.p2.returnMapId, holder.run.players.p1.returnMapId)
  assert.equal(holder.run.players.p2.returnMapId, data.MAP_ORDER[2], 'le portail de retour ramène d’où vient l’hôte')
  assert.ok(holder.run.players.p2.discoveredSecretRooms.includes(secretId))
  assert.equal(holder.run.players.p2.hubReturnMapId, null)

  // tombé puis parti : à son retour son corps est posé près de l'hôte, qui peut le relever
  holder.run.players.p2.dead = true
  holder.run.players.p2.hp = 0
  again.guest.leave()
  await until(() => holder.run.players.p2.away, 'départ à terre')
  engine.navigateToMap(holder.run, 'p1', 'return')
  // et la carte où il était n'existe plus
  delete holder.run.world.maps[secretId]
  delete holder.run.world.generatedMaps[secretId]
  delete data.MAPS[secretId]
  const fallen = await guestJoin(network, code, { device: 'appareil-bo', choose: null })
  await until(() => fallen.mirror.run, 'retour à terre')
  assert.equal(holder.run.players.p2.dead, true, 'rejoindre ne relève pas')
  assertArrivedOnMapOf(engine, data, holder.run, 'p2', 'p1', 'retour à terre', { beside: true })
  // le corps est tout près de l'hôte : en venant contre lui, l'hôte peut le relever
  const body = holder.run.players.p2.position
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: body.x + dx, y: body.y + dy }))
  assert.ok(
    beside.some((cell) => {
      holder.run.players.p1.position = cell
      return engine.nearbyInteractions(holder.run, 'p1').some((entry) => entry.kind === 'corpse')
    }),
    'contre le corps, l’hôte peut le relever',
  )
  host.flush()
  await tick(10)
  assert.deepEqual(fallen.mirror.run, sharedView(holder.run))
  host.close()
})

test('salon : revenir avant que l’hôte ait vu tomber l’ancien lien amène quand même sur sa carte', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  // un premier lien, tenu à la main : il ne se reconnectera pas tout seul (l'onglet a été fermé)
  const stale = await network.join(code)
  let seated = false
  stale.onmessage = (text) => {
    const message = JSON.parse(text)
    if (message.t === 'campaign') stale.send(JSON.stringify({ t: 'claim', create: { name: 'Bo', classId: 'mage' } }))
    if (message.t === 'welcome') seated = true
  }
  stale.send(JSON.stringify({ t: 'hello', proto: net.PROTOCOL, build: BUILD, device: 'appareil-bo', name: 'Bo' }))
  await until(() => seated, 'premier lien installé')
  assertArrivedOnMapOf(engine, data, holder.run, 'p2', 'p1', 'à la création')
  // l'hôte change de carte ; pour lui, Bo est toujours là
  engine.navigateToMap(holder.run, 'p1', data.MAP_ORDER[1])
  assert.equal(holder.run.players.p2.away, false)
  assert.equal(holder.run.players.p2.mapId, data.MAP_ORDER[0])
  // Bo repasse par le salon depuis le même appareil
  const again = await guestJoin(network, code, { device: 'appareil-bo', choose: null })
  await until(() => again.mirror.run, 'retour')
  assert.equal(again.mirror.pid, 'p2')
  assertArrivedOnMapOf(engine, data, holder.run, 'p2', 'p1', 'retour par le salon')
  assert.equal(holder.run.players.p2.away, false)
  assert.deepEqual(again.mirror.run, sharedView(holder.run))
  host.close()
})

test('combat partagé : ce que l’écran de l’invité lit ne mélange pas les points d’action des joueurs', async () => {
  await modules()
  const { engine, data } = game
  await seeded(61, async () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const { host, code, network, holder } = await hostWith(run)
    const { mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
    await until(() => mirror.run, 'arrivée')
    const live = holder.run
    // Ana engage un monstre, Bo la rejoint : un combat partagé, tous deux avec leurs points d'action
    const mapId = live.players.p1.mapId
    const state = live.world.maps[mapId]
    const map = engine.mapOf(live, mapId)
    const free = (x, y) => data.mapIsWalkable(map, x, y, state.tiles) && !engine.enemyAtPosition(live, x, y, mapId)
    const enemy = state.enemies
      .filter((entry) => entry.alive && !entry.isBoss)
      .find((entry) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => free(entry.x + dx, entry.y + dy)).length >= 2)
    assert.ok(enemy, 'un monstre avec de la place autour')
    const cells = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: enemy.x + dx, y: enemy.y + dy })).filter((cell) => free(cell.x, cell.y))
    live.players.p1.position = cells[0]
    live.players.p2.mapId = mapId
    live.players.p2.position = cells[1]
    engine.syncVitals(live, 'p1', true)
    engine.syncVitals(live, 'p2', true)
    engine.startCombat(live, 'p1', enemy)
    const combat = engine.combatOf(live, 'p1')
    combat.actor = 'enemy'
    engine.startCombat(live, 'p2', enemy)
    // les ennemis jouent, puis un tour de joueurs commence
    for (let guard = 0; guard < 12 && combat.actor !== 'player'; guard += 1) engine.tickWorld(live, 1000)
    assert.equal(combat.actor, 'player')
    host.flush()
    await until(() => mirror.run.combats.length === 1, 'le combat arrive chez l’invité')

    const apOf = (source, pid) => engine.combatViewOf(source, pid)?.playerAp
    const same = (label) => {
      assert.deepEqual(mirror.run, sharedView(live), label)
      for (const pid of ['p1', 'p2']) assert.equal(apOf(mirror.run, pid), apOf(live, pid), `${label} — points d’action de ${pid}`)
    }
    same('au début du tour')
    // l'écran de chacun lit sa chance de fuite à chaque affichage : cela ne doit rien changer au combat
    for (let round = 0; round < 6 && live.combats.includes(combat); round += 1) {
      const before = JSON.stringify(mirror.run.combats)
      assert.ok(engine.getFleeChance(mirror.run, 'p2') > 0)
      assert.ok(engine.getFleeChance(mirror.run, 'p1') > 0)
      assert.equal(JSON.stringify(mirror.run.combats), before, 'lire la chance de fuite ne touche pas au combat')
      // celui dont c'est le tour frappe, puis passe la main ; l'autre ne perd aucun point d'action
      const view = engine.combatViewOf(live, 'p1')
      const actor = view.turnOf ?? (view.party.p1.ready ? 'p2' : 'p1')
      const other = actor === 'p1' ? 'p2' : 'p1'
      const otherAp = apOf(live, other)
      const actorAp = apOf(live, actor)
      if (engine.playerNormalAttack(live, actor).ok && live.combats.includes(combat)) {
        assert.ok(apOf(live, actor) < actorAp, `${actor} a dépensé ses points d’action`)
        assert.equal(apOf(live, other), otherAp, `ceux de ${other} n’ont pas bougé`)
      }
      host.flush()
      await tick(10)
      if (!live.combats.includes(combat)) break
      same(`après l’attaque de ${actor}`)
      engine.endPlayerTurn(live, actor)
      for (let guard = 0; guard < 12 && live.combats.includes(combat) && combat.actor !== 'player'; guard += 1) engine.tickWorld(live, 1000)
      host.flush()
      await tick(10)
      if (live.combats.includes(combat)) same(`après le tour de ${actor}`)
    }
    host.close()
  })
})

test('un invité propose le départ en groupe : au campement ou directement, rien d’autre', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const live = holder.run
  const state = live.world.maps[live.players.p2.mapId]
  state.bossDefeated = true
  live.players.p2.position = { x: state.exit.x, y: state.exit.y }
  // au campement
  const offer = await guest.act('proposeGroupTravel', ['hub'])
  assert.equal(offer.ok, true, offer.reason)
  assert.equal(live.travel.to, 'hub')
  assert.equal(mirror.run.travel.to, 'hub', 'l’invité lit la même proposition')
  await guest.act('cancelGroupTravel', [])
  assert.equal(live.travel, null)
  // directement ; une destination inventée vaut « directement »
  assert.equal((await guest.act('proposeGroupTravel', ['next'])).to, 'next')
  await guest.act('cancelGroupTravel', [])
  assert.equal((await guest.act('proposeGroupTravel', [{ mapId: data.MAP_ORDER.at(-1) }])).to, 'next')
  assert.equal(live.travel.to, 'next')
  // l'hôte accepte : tous deux partent ensemble vers la carte suivante
  engine.answerGroupTravel(live, 'p1', true)
  assert.deepEqual([live.players.p1.mapId, live.players.p2.mapId], [data.MAP_ORDER[1], data.MAP_ORDER[1]])
  host.flush()
  await tick(10)
  assert.deepEqual(mirror.run, sharedView(live))
  host.close()
})

/** Un personnage avancé, dans sa propre campagne : niveau 7, de l'or, un équipement, un sac, des passifs. */
function seasonedHero(engine, data, { name = 'Bo', classId = 'mage', level = 7 } = {}) {
  const home = engine.createRun({ name, classId, difficulty: 'normal' })
  const hero = home.players.p1
  hero.level = level
  hero.xp = 40
  hero.gold = 1234
  hero.inventory.push(
    { id: 'chez-moi-1', kind: 'equipment', slot: 'armor', name: 'Cuirasse de garde', rarity: 'rare', quality: 'good', attack: 0, defense: 12, value: 80 },
    { id: 'chez-moi-2', kind: 'consumable', name: 'Potion de soin', effect: 'heal_50', rarity: 'common', quantity: 7, value: 20 },
  )
  hero.equipment.trinket = { id: 'chez-moi-3', kind: 'equipment', slot: 'trinket', name: 'Anneau lunaire', rarity: 'rare', quality: 'good', attack: 2, defense: 2, value: 90 }
  const material = Object.keys(hero.materials)[0]
  hero.materials[material] = 9
  const passive = data.CLASS_DEFINITIONS.find((entry) => entry.id === classId).passives[0]
  hero.unlockedPassives = [passive.id]
  hero.passivePoints = 2
  hero.quests.completed.push('quete-finie-chez-moi')
  return { home, hero, material, passive }
}

test('venir avec son personnage : l’invité entre dans la partie avec sa fiche, la campagne de l’hôte la reçoit', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  engine.navigateToMap(run, 'p1', data.MAP_ORDER[1])
  const { host, code, network, holder } = await hostWith(run)
  const { hero, material, passive } = seasonedHero(engine, data)
  const { mirror } = await guestJoin(network, code, { device: 'appareil-bo', choose: { sheet: engine.characterSheet(hero) } })
  await until(() => mirror.run, 'arrivée')
  const mine = holder.run.players[mirror.pid]
  assert.equal(mirror.pid, 'p2')
  assert.equal(mine.name, 'Bo')
  assert.equal(mine.classId, 'mage')
  assert.equal(mine.level, 7, 'son niveau')
  assert.equal(mine.gold, 1234, 'son or')
  assert.equal(mine.materials[material], 9, 'ses matériaux')
  assert.deepEqual(mine.unlockedPassives, [passive.id])
  assert.equal(mine.passivePoints, 2)
  assert.equal(mine.equipment.trinket?.name, 'Anneau lunaire')
  assert.equal(mine.equipment.weapon?.name, hero.equipment.weapon.name, 'son arme')
  assert.ok(mine.inventory.some((item) => item.name === 'Cuirasse de garde'))
  assert.ok(mine.inventory.some((item) => item.name === 'Potion de soin' && item.quantity === 7), 'ses potions, avec leur nombre')
  assert.deepEqual(mine.inventory.map((item) => item.name).sort(), hero.inventory.map((item) => item.name).sort(), 'tout son sac, rien de plus')
  assert.equal(new Set([...mine.inventory, ...Object.values(mine.equipment).filter(Boolean)].map((item) => item.id)).size, mine.inventory.length + Object.values(mine.equipment).filter(Boolean).length, 'des identifiants d’objets tous différents')
  assert.equal(mine.inventory.some((item) => String(item.id).startsWith('chez-moi')), false, 'et neufs dans cette campagne')
  assert.ok(mine.quests.completed.includes('quete-finie-chez-moi'), 'ses quêtes finies ne se refont pas')
  assert.equal(mine.device, 'appareil-bo')
  // dans la campagne de l'hôte : sur sa carte, loin de lui, en pleine forme
  assertArrivedOnMapOf(engine, data, holder.run, 'p2', 'p1', 'personnage venu d’ailleurs')
  assert.equal(mine.hp, engine.derivedStats(holder.run, 'p2').maxHp)
  host.flush()
  await tick(10)
  assert.deepEqual(mirror.run, sharedView(holder.run), 'la copie de l’invité est celle de l’hôte')
  // sa campagne à lui n'a pas bougé
  assert.equal(hero.gold, 1234)
  assert.equal(hero.inventory.length, mine.inventory.length)
  host.close()
})

test('venir avec son personnage : celui qu’on avait dans la campagne est rendu, le nouveau devient le sien', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  // première visite : un personnage neuf, créé sur place
  const first = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => first.mirror.run, 'arrivée')
  assert.equal(holder.run.players.p2.level, 1)
  first.guest.leave()
  await until(() => holder.run.players.p2.away, 'départ')
  // il revient, cette fois avec son personnage de niveau 7
  const { hero } = seasonedHero(engine, data, { name: 'Borak' })
  const second = await guestJoin(network, code, { device: 'appareil-bo', choose: { sheet: engine.characterSheet(hero) } })
  await until(() => second.mirror.run, 'retour avec son personnage')
  assert.equal(second.mirror.campaign.mine, 'p2', 'on lui a d’abord proposé celui qu’il avait')
  assert.equal(second.mirror.pid, 'p3')
  assert.equal(holder.run.players.p3.name, 'Borak')
  assert.equal(holder.run.players.p3.level, 7)
  assert.equal(holder.run.players.p3.device, 'appareil-bo')
  assert.equal(holder.run.players.p2.device, null, 'l’ancien n’est plus à lui')
  assert.equal(holder.run.players.p2.away, true, 'et il dort dans la campagne')
  second.guest.leave()
  await until(() => holder.run.players.p3.away, 'second départ')
  // à la visite suivante, c'est le nouveau qu'on lui désigne ; l'ancien est libre pour qui veut
  const third = await guestJoin(network, code, { device: 'appareil-bo', choose: null })
  await until(() => third.mirror.run, 'troisième visite')
  assert.equal(third.mirror.campaign.mine, 'p3')
  assert.deepEqual(third.mirror.campaign.characters.map((entry) => entry.pid).sort(), ['p2', 'p3'])
  assert.equal(third.mirror.pid, 'p3')
  assert.deepEqual(campaignProblems(engine, holder.run), [])
  host.close()
})

test('venir avec son personnage : une fiche trafiquée ou trop lourde est refusée, une campagne pleine aussi', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { hero } = seasonedHero(engine, data)
  const good = engine.characterSheet(hero)
  const refusedWith = async (sheet, device) => {
    const { mirror } = await guestJoin(network, code, { device, choose: { sheet } })
    await until(() => mirror.status.some((entry) => entry.startsWith('refused')), `refus (${device})`)
    assert.equal(mirror.run, null)
    return mirror.status.find((entry) => entry.startsWith('refused'))
  }
  assert.match(await refusedWith({ ...good, classId: 'dieu' }, 'a'), /ne peut pas rejoindre/)
  assert.match(await refusedWith({ ...good, classId: '__proto__' }, 'b'), /ne peut pas rejoindre/)
  assert.match(await refusedWith({ ...good, name: '' }, 'c'), /ne peut pas rejoindre/)
  assert.match(await refusedWith({ ...good, level: 'beaucoup' }, 'd'), /ne peut pas rejoindre/)
  assert.match(await refusedWith({ ...good, inventory: 'tout' }, 'e'), /ne peut pas rejoindre/)
  assert.match(await refusedWith({ ...good, bourrage: 'x'.repeat(450000) }, 'f'), /ne peut pas rejoindre/)
  assert.match(await refusedWith('une fiche qui n’en est pas une', 'g'), /ne peut pas rejoindre/)
  assert.equal(holder.run.playerOrder.length, 1, 'rien n’est entré dans la campagne')
  assert.equal(({}).polluted, undefined)

  // la campagne se remplit : au quatrième personnage, plus de place pour un cinquième
  for (const device of ['un', 'deux', 'trois']) {
    const { mirror } = await guestJoin(network, code, { device, choose: { sheet: good } })
    await until(() => mirror.run, `arrivée de ${device}`)
  }
  assert.equal(holder.run.playerOrder.length, 4)
  const full = await guestJoin(network, code, { device: 'quatre', choose: null })
  await until(() => full.mirror.campaign, 'choix proposé')
  assert.equal(full.mirror.campaign.canCreate, false)
  full.guest.claim({ sheet: good })
  await until(() => full.mirror.status.some((entry) => entry.startsWith('refused')), 'refus : campagne pleine')
  assert.match(full.mirror.status.find((entry) => entry.startsWith('refused')), /complète/)
  assert.equal(holder.run.playerOrder.length, 4)
  assert.deepEqual(campaignProblems(engine, holder.run), [])
  host.close()
})

test('venir avec son personnage : en retard sur le groupe, il est rattrapé ; en avance, il garde son niveau', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  run.players.p1.level = 9
  const { host, code, network, holder } = await hostWith(run)
  const low = seasonedHero(engine, data, { name: 'Petit', level: 3 })
  const behind = await guestJoin(network, code, { device: 'petit', choose: { sheet: engine.characterSheet(low.hero) } })
  await until(() => behind.mirror.run, 'arrivée du petit')
  assert.equal(holder.run.players.p2.level, 8, 'monté au niveau du groupe moins un')
  const high = seasonedHero(engine, data, { name: 'Grand', level: 15 })
  const ahead = await guestJoin(network, code, { device: 'grand', choose: { sheet: engine.characterSheet(high.hero) } })
  await until(() => ahead.mirror.run, 'arrivée du grand')
  assert.equal(holder.run.players.p3.level, 15, 'personne ne redescend')
  assert.equal(holder.run.players.p1.level, 9)
  host.close()
})


test('21 chez un invité : il mise et joue par l’hôte, qui tire les dés ; sa copie suit', async () => {
  await modules()
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder, actions } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const me = () => holder.run.players.p2
  const npc = holder.run.world.maps[me().mapId].npcs.find((entry) => entry.role === 'gambler')
  assert.ok(npc, 'le joueur de dés de la première carte')
  me().gold = 200
  npc.purse = 200
  host.flush()
  // une mise inventée, un coup sans partie : refusés par l'hôte
  assert.equal((await guest.act('startTwentyOne', [npc.id, 9999])).ok, false)
  assert.equal((await guest.act('playTwentyOne', ['two'])).ok, false)
  assert.equal(me().gold, 200)
  const started = await guest.act('startTwentyOne', [npc.id, 25])
  assert.equal(started.ok, true)
  assert.equal(me().gold, 175)
  assert.equal(mirror.run.players.p2.twentyOne.stake, 25, 'la copie de l’invité a la partie')
  assert.equal(holder.run.players.p1.twentyOne, undefined, 'la partie est la sienne, pas celle de l’hôte')
  let last = null
  for (let guard = 0; guard < 30 && me().twentyOne.turn !== 'over'; guard += 1) {
    last = await guest.act('playTwentyOne', [me().twentyOne.player.total >= 17 ? 'stand' : 'one'])
    assert.equal(last.ok, true)
    assert.ok(last.steps.length >= 1 && last.steps[0].who === 'player', 'les lancers reviennent à l’invité, à rejouer')
    assert.deepEqual(mirror.run.players.p2.twentyOne, me().twentyOne, 'sa copie est à jour quand le résultat arrive')
  }
  assert.equal(me().twentyOne.turn, 'over')
  assert.equal(me().gold + npc.purse, 400, 'l’or reste entre eux deux')
  assert.equal(mirror.run.players.p2.gold, me().gold)
  await guest.act('leaveTwentyOne', [])
  assert.equal(me().twentyOne, undefined)
  assert.equal(mirror.run.players.p2.twentyOne, undefined)
  assert.ok(actions.every((entry) => entry.pid === 'p2'))
  guest.leave?.()
  host.close?.()
})

test('discussion à plusieurs : chacun écrit par l’hôte, tous lisent la même chose, un arrivant aussi', async () => {
  await modules()
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder, actions } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  // l'hôte écrit chez lui ; l'invité le lit
  engine.sendChat(holder.run, 'p1', 'Bienvenue !')
  host.flush()
  await until(() => mirror.run.chat?.length === 1, 'le message de l’hôte arrive')
  assert.deepEqual([mirror.run.chat[0].name, mirror.run.chat[0].text], ['Ana', 'Bienvenue !'])
  // l'invité répond : c'est l'hôte qui l'inscrit, à son nom à lui
  const sent = await guest.act('sendChat', ['Merci, on commence par où ?'])
  assert.deepEqual(sent, { ok: true, seq: 2 })
  assert.deepEqual(holder.run.chat.map((message) => [message.pid, message.name, message.text]), [['p1', 'Ana', 'Bienvenue !'], ['p2', 'Bo', 'Merci, on commence par où ?']])
  assert.deepEqual(mirror.run.chat, sharedView(holder.run).chat, 'sa copie est à jour quand le résultat arrive')
  // il ne peut ni se faire passer pour un autre, ni envoyer autre chose qu'un texte, ni dépasser la longueur
  await guest.act('sendChat', ['x'.repeat(5000)])
  assert.equal(holder.run.chat.at(-1).text.length, engine.CHAT_LIMITS.length)
  assert.equal(holder.run.chat.at(-1).pid, 'p2')
  assert.equal((await guest.act('sendChat', [{ pid: 'p1', text: 'faux' }])).ok, false)
  assert.equal((await guest.act('sendChat', ['   '])).ok, false)
  assert.equal(holder.run.chat.length, 3)
  assert.ok(actions.every((entry) => entry.pid === 'p2' && entry.name === 'sendChat'))
  // un troisième joueur arrive en cours de route : il lit ce qui s'est dit
  const late = await guestJoin(network, code, { device: 'appareil-cy', name: 'Cy', choose: { create: { name: 'Cy', classId: 'archer' } } })
  await until(() => late.mirror.run, 'arrivée de Cy')
  assert.deepEqual(late.mirror.run.chat.map((message) => message.seq), [1, 2, 3])
  await late.guest.act('sendChat', ['Salut tout le monde'])
  host.flush()
  await until(() => mirror.run.chat.length === 4, 'Bo lit Cy')
  assert.deepEqual([mirror.run.chat.at(-1).name, mirror.run.chat.at(-1).text], ['Cy', 'Salut tout le monde'])
  assert.deepEqual(mirror.run, sharedView(holder.run))
  host.close()
})
