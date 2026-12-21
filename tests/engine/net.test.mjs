/**
 * Le jeu à plusieurs par le réseau, sans navigateur : un hôte et des invités reliés en mémoire.
 * L'hôte fait tourner le moteur ; chaque invité garde une copie de la campagne, tenue à jour par les
 * changements que l'hôte diffuse, et lui envoie ses intentions.
 */
import process from 'node:process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { botsFor, campaignProblems, farness, npcOn, seeded, useGame } from './lib/harness.mjs'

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
async function hostWith(run, network = transports.memoryNetwork(), extra = {}) {
  const holder = { run }
  const actions = []
  const host = net.createHostSession({
    engine: game.engine,
    getRun: () => holder.run,
    build: BUILD,
    hostPid: () => holder.run.playerOrder[0],
    describeCampaign: () => ({ name: holder.run.players.p1.name, difficulty: holder.run.metadata.difficulty }),
    onGuestAction: (pid, name, value) => actions.push({ pid, name, value }),
    ...extra,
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

test('l’hôte donne l’heure au moteur avant chaque action d’invité : un invité qui marche au rythme n’est jamais refusé', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  // (l'onglet de l'hôte peut être en arrière-plan, son battement ralenti : l'heure est donnée à chaque message)
  let wall = 0
  let given = 0
  const seen = []
  const { code, network, holder } = await hostWith(run, transports.memoryNetwork(), {
    beforeGuestAction: (pid, name) => {
      seen.push([pid, name])
      engine.tickWorld(holder.run, wall - given)
      given = wall
    },
  })
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const me = () => holder.run.players.p2
  const state = holder.run.world.maps[me().mapId]
  for (const enemy of state.enemies) if (enemy.alive) Object.assign(enemy, { x: -40, y: -40 })
  state.traps = []
  const map = engine.currentMap(holder.run, 'p2')
  const home = { ...me().position }
  const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => data.mapIsWalkable(map, home.x + dx, home.y + dy, state.tiles))
  assert.ok(free)
  const stepMs = engine.walkStepMs(holder.run, 'p2')
  for (let n = 0; n < 12; n += 1) {
    const away = me().position.x === home.x && me().position.y === home.y
    const moved = await guest.act('attemptMove', [away ? free[0] : -free[0], away ? free[1] : -free[1]])
    assert.equal(moved.ok, true, `pas ${n} : ${JSON.stringify(moved)}`)
    wall += stepMs
  }
  // au même instant, un pas de plus est refusé : c'est bien la cadence du moteur qui décide
  wall -= stepMs
  const extra = await guest.act('attemptMove', [free[0], free[1]])
  assert.equal(extra.tooSoon, true, JSON.stringify(extra))
  assert.ok(seen.length >= 13 && seen.every(([pid, name]) => pid === 'p2' && name === 'attemptMove'), JSON.stringify(seen.slice(0, 3)))
  guest.close?.()
})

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

  // la cadence de marche vaut pour un invité, quoi qu'envoie son écran : un deuxième pas tout de suite est refusé…
  const early = await guest.act('attemptMove', [-free[0], -free[1], { paced: false }])
  assert.deepEqual([early.ok, early.tooSoon], [false, true], JSON.stringify(early))
  assert.deepEqual(me().position, { x: before.x + free[0], y: before.y + free[1] }, 'il n’a pas bougé')
  // … et passe une fois le délai écoulé à l'horloge de l'hôte
  engine.tickWorld(holder.run, engine.walkStepMs(holder.run, 'p2'))
  actions.length = 1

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

test('l’invité archer prépare ses rations, lit une pierre à la loupe, donne une partie de ce qu’il a et choisit qui il soigne', async () => {
  await modules()
  const { engine, data } = game
  // (ce que l'invité demande passe par l'hôte : chaque nouvelle action du 2026-12-16 doit y être admise, avec
  // des arguments nettoyés)
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo', choose: { create: { name: 'Bo', classId: 'archer' } } })
  await until(() => mirror.run, 'arrivée')
  const bo = () => holder.run.players.p2
  const ana = () => holder.run.players.p1
  const state = holder.run.world.maps[bo().mapId]
  state.modifiers = []
  for (const enemy of state.enemies) if (enemy.alive) Object.assign(enemy, { keep: { x: enemy.x, y: enemy.y }, x: -40, y: -40 })
  bo().position = { ...ana().position }
  Object.assign(bo().materials, { herb: 15, wood: 9, jeweler_loupe: 1 })
  ana().materials.herb = 0
  const stone = engine.buildSpiritStone(holder.run, 'p2', 'rare')
  bo().inventory.push(stone)
  bo().xp = 0
  host.flush()

  // les rations de l'étage : l'archer les prépare par son sort de terrain (depuis le 2026-12-21), sans rien
  // dépenser, quoi qu'il envoie avec sa demande
  const cooked = await guest.act('useFieldSkill', [{ free: true }, 99])
  assert.deepEqual([cooked.ok, cooked.kind, cooked.made], [true, 'rations', 4], JSON.stringify(cooked))
  assert.deepEqual([bo().materials.herb, bo().materials.wood], [15, 9], 'gratuites')
  const ration = bo().inventory.find((item) => item.effect === 'ration')
  assert.deepEqual([ration.quantity, ration.floorMapId], [4, bo().mapId])
  assert.equal((await guest.act('useFieldSkill', [''])).ok, false, 'quatre par étage, pour l’invité aussi')
  await until(() => mirror.run.players.p2.inventory.find((item) => item.effect === 'ration')?.quantity === 4, 'sa copie est à jour')

  // il en donne deux sur quatre à l'hôte, et trois de ses quinze herbes
  assert.equal((await guest.act('giveToAlly', ['p1', { itemId: ration.id, quantity: 2 }])).ok, true)
  assert.deepEqual([bo().inventory.find((item) => item.effect === 'ration').quantity, ana().inventory.find((item) => item.effect === 'ration').quantity], [2, 2])
  assert.equal((await guest.act('giveToAlly', ['p1', { material: 'herb', quantity: 3 }])).ok, true)
  assert.deepEqual([bo().materials.herb, ana().materials.herb], [12, 3])

  // la loupe : « loupe », ou à défaut la voie de l'expérience (qu'il n'a pas) — jamais autre chose
  const byXp = await guest.act('identifySpiritStone', [stone.id, { how: 'loupe' }])
  assert.equal(byXp.ok, false, 'un argument tordu n’ouvre pas la voie de la loupe')
  assert.deepEqual([bo().materials.jeweler_loupe, bo().inventory.find((item) => item.id === stone.id).identified], [1, false])
  const read = await guest.act('identifySpiritStone', [stone.id, 'loupe', 'gratuit'])
  assert.equal(read.ok, true, JSON.stringify(read))
  assert.deepEqual([bo().materials.jeweler_loupe, bo().xp, bo().inventory.find((item) => item.id === stone.id).identified], [0, 0, true])
  assert.equal(mirror.run.players.p2.inventory.find((item) => item.id === stone.id).identified, true)

  // en combat à deux : il choisit de soigner l'hôte
  const enemy = state.enemies.find((entry) => entry.alive && !entry.isBoss)
  const map = engine.mapOf(holder.run, bo().mapId)
  const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: ana().position.x + dx, y: ana().position.y + dy }))
    .find((cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles))
  Object.assign(enemy, { x: free.x, y: free.y })
  engine.startCombat(holder.run, 'p1', enemy)
  engine.startCombat(holder.run, 'p2', enemy)
  host.flush()
  const combat = engine.combatOf(holder.run, 'p2')
  assert.deepEqual(combat.participants, ['p1', 'p2'])
  const chosen = await guest.act('selectHealTarget', ['p1', { also: 'p9' }])
  assert.deepEqual(chosen, { ok: true, heal: 'p1' })
  assert.equal(combat.party.p2.heal, 'p1')
  assert.equal(engine.healTargetOf(holder.run, 'p2'), 'p1')
  await until(() => mirror.run.combats[0]?.party.p2.heal === 'p1', 'le choix arrive chez l’invité')
  // un identifiant qui n'en est pas un : refusé, le choix d'avant tient
  assert.equal((await guest.act('selectHealTarget', [{ pid: 'p1' }])).ok, false)
  assert.equal(combat.party.p2.heal, 'p1')
  // … et il ne choisit pas pour un autre : l'hôte garde son propre choix
  assert.equal(combat.party.p1.heal, undefined)
  assert.deepEqual(mirror.run, sharedView(holder.run))
  host.close()
})

test('l’invité fouille le sac de l’hôte à terre : il y prend ce qu’il veut, et les deux écrans suivent', async () => {
  await modules()
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo', choose: { create: { name: 'Bo', classId: 'mage' } } })
  await until(() => mirror.run, 'arrivée')
  const bo = () => holder.run.players.p2
  const ana = () => holder.run.players.p1
  const state = holder.run.world.maps[bo().mapId]
  state.modifiers = []
  for (const enemy of state.enemies) if (enemy.alive) Object.assign(enemy, { x: -40, y: -40 })
  bo().position = { ...ana().position }
  ana().inventory.length = 0
  ana().inventory.push({ id: 'potions', kind: 'consumable', name: 'Potion', effect: 'heal_50', rarity: 'common', quantity: 5, value: 20 })
  ana().materials.wood = 6
  bo().materials.wood = 0
  const gold = ana().gold
  const boPotions = () => bo().inventory.filter((item) => item.effect === 'heal_50').reduce((sum, item) => sum + item.quantity, 0)
  const had = boPotions()
  host.flush()

  // l'hôte est debout : rien ne se prend
  assert.equal((await guest.act('takeFromFallenAlly', ['p1', { itemId: 'potions' }])).ok, false)
  ana().dead = true
  ana().hp = 0
  host.flush()
  await until(() => mirror.run.players.p1.dead, 'l’invité voit l’hôte à terre')
  assert.ok(engine.nearbyInteractions(mirror.run, 'p2').some((choice) => choice.kind === 'fallen' && choice.entity.id === 'p1'), 'son écran propose le sac')

  // une partie de la pile, une partie du bois ; l'or ne passe pas, quoi qu'il envoie
  assert.deepEqual(await guest.act('takeFromFallenAlly', ['p1', { itemId: 'potions', quantity: 2 }]), { ok: true, taken: 'Potion x2' })
  assert.equal((await guest.act('takeFromFallenAlly', ['p1', { material: 'wood', quantity: 4 }])).ok, true)
  assert.equal((await guest.act('takeFromFallenAlly', ['p1', { gold: 50 }])).ok, false)
  assert.equal((await guest.act('takeFromFallenAlly', ['p1', null])).ok, false)
  assert.equal((await guest.act('takeFromFallenAlly', [{ pid: 'p1' }, { itemId: 'potions' }])).ok, false)
  assert.deepEqual([ana().inventory.find((item) => item.id === 'potions').quantity, ana().materials.wood, ana().gold], [3, 2, gold])
  assert.deepEqual([boPotions(), bo().materials.wood], [had + 2, 4])
  await until(() => mirror.run.players.p2.materials.wood === 4, 'sa copie est à jour')
  assert.deepEqual(mirror.run, sharedView(holder.run))
  assert.equal(ana().notices.at(-1).text, 'Bo a pris Bois brut x4 dans ton sac.')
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
  // (la campagne est tirée au hasard : si le monde n'a rien eu à dire en trois cents pas, on continue un peu)
  let shared = 0
  for (let step = 0; step < 300 || (shared === 0 && step < 1500); step += 1) {
    bots[step % bots.length].bot.step()
    const events = engine.tickWorld(holder.run, 150)
    if (events.length) {
      host.shareEvents(events)
      shared += events.length
    }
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
  assert.equal(data.GEAR_BY_ID[mine.equipment.trinket.gearId].slot, 'trinket')
  assert.equal(mine.equipment.trinket.attack, 2)
  assert.equal(mine.equipment.weapon?.name, hero.equipment.weapon.name, 'son arme')
  assert.ok(mine.inventory.some((item) => item.slot === 'armor' && item.defense === 12 && data.GEAR_BY_ID[item.gearId]?.rarity === 'rare'))
  assert.ok(mine.inventory.some((item) => item.name === 'Potion de soin' && item.quantity === 7), 'ses potions, avec leur nombre')
  assert.deepEqual(mine.inventory.map((item) => item.slot ?? item.name).sort(), hero.inventory.map((item) => item.slot ?? item.name).sort(), 'tout son sac, rien de plus')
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
  // (deux ou trois personnages par étage : le joueur de dés de la première carte n'y est pas toujours)
  const first = game.data.MAP_ORDER[0]
  npcOn(run, first, (entry) => entry.role === 'gambler', { ...game.data.MAPS[first].npcs.find((entry) => entry.role === 'gambler'), purse: 200 })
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

test('ceinture d’outils chez un invité : il récolte, pose sa bombe et allume un tonneau par l’hôte ; la récolte d’une traite lui est fermée', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const me = () => holder.run.players.p2
  const state = holder.run.world.maps[me().mapId]
  const copy = () => mirror.run.world.maps[me().mapId]
  for (const enemy of state.enemies) if (enemy.alive) Object.assign(enemy, { x: -40, y: -40 })
  // (rien d'autre à récolter à portée de main : un champignon poussé là ferait une autre cible)
  Object.assign(state, { traps: [], barrels: [], cracks: [], bombs: [], resources: [] })
  // un arbre sous ses pieds
  const tree = { id: 'res_essai', type: 'tree', x: me().position.x, y: me().position.y, charges: 1 }
  state.resources.push(tree)
  host.flush()

  // la récolte d'une traite (celle des joueurs automatiques) n'est pas ouverte aux invités : il faut y passer le temps
  assert.equal(net.GUEST_ACTIONS.has('harvestNearbyAllCharges'), false)
  assert.equal(net.GUEST_ACTIONS.has('strikeResource'), false, 'l’ancienne récolte par coups n’existe plus')
  assert.equal((await guest.act('harvestNearbyAllCharges', [{ x: tree.x, y: tree.y }])).ok, false)
  assert.deepEqual([tree.charges, tree.hits ?? 0, tree.workers], [1, 0, undefined])
  for (const name of ['startHarvest', 'stopHarvest', 'placeBomb', 'igniteBarrel', 'upgradeTool']) assert.ok(net.GUEST_ACTIONS.has(name), `${name} est ouverte aux invités`)
  // il désigne l'arbre par ses coordonnées : l'hôte retrouve le sien, quoi que dise le reste de la demande
  const begun = await guest.act('startHarvest', [{ id: 'un_autre', x: tree.x, y: tree.y, charges: 99, hits: 3, progress: 0.99, workers: ['p1'] }])
  assert.deepEqual([begun.ok, begun.already, begun.type, begun.seconds, begun.left], [true, false, 'tree', data.RESOURCE_TABLE.tree.seconds, data.RESOURCE_TABLE.tree.seconds])
  assert.deepEqual([tree.hits, tree.workers, tree.progress], [1, ['p2'], undefined])
  assert.deepEqual(copy().resources.find((entry) => entry.id === 'res_essai').workers, ['p2'], 'sa copie le voit à l’ouvrage')
  // une cible qui n'existe pas : c'est ce qu'il a sous la main, jamais plus loin — et appuyer encore ne change rien
  assert.equal((await guest.act('startHarvest', [{ x: -5, y: -5 }])).already, true)
  assert.equal(tree.hits, 1)
  // le temps passe chez l'hôte : la jauge avance sur sa copie, il peut lâcher et s'y remettre
  for (let beat = 0; beat < 40; beat += 1) host.shareEvents(engine.tickWorld(holder.run, 50))
  host.flush()
  await until(() => copy().resources.find((entry) => entry.id === 'res_essai').progress > 0.3, 'la jauge avance chez l’invité')
  assert.equal((await guest.act('stopHarvest', [])).stopped, true)
  assert.equal(tree.workers, undefined)
  for (let beat = 0; beat < 40; beat += 1) host.shareEvents(engine.tickWorld(holder.run, 50))
  assert.ok(tree.progress > 0.3 && tree.progress < 0.36, `lâchée, elle n’avance plus (${tree.progress})`)
  assert.equal((await guest.act('startHarvest', [{ x: tree.x, y: tree.y }])).ok, true)
  // au bout du temps : le butin est dans son sac, et l'événement arrive chez lui
  const wood = me().materials.wood
  mirror.events.length = 0
  for (let beat = 0; beat < 85 && tree.charges > 0; beat += 1) host.shareEvents(engine.tickWorld(holder.run, 50))
  host.flush()
  assert.equal(tree.charges, 0)
  assert.ok(me().materials.wood > wood, 'le bois est pour lui')
  await until(() => mirror.events.some((event) => event.type === 'harvested'), 'l’invité apprend que sa récolte est finie')
  const told = mirror.events.find((event) => event.type === 'harvested')
  assert.deepEqual([told.pid, told.resourceName, told.gained.some((entry) => entry.material === 'wood')], ['p2', 'Arbre', true])

  // forger un outil : pas depuis la carte, et seulement le sien
  me().materials.ore = 50
  me().materials.wood = 50
  host.flush()
  assert.equal((await guest.act('upgradeTool', ['pickaxe', 'p1'])).ok, false)
  assert.deepEqual([me().tools.pickaxe, holder.run.players.p1.tools.pickaxe], [1, 1])

  // sa bombe : posée sous ses pieds à lui, où qu'il prétende la poser
  me().materials.bomb = 1
  host.flush()
  const placed = await guest.act('placeBomb', [{ x: 1, y: 1 }, 'p1'])
  assert.equal(placed.ok, true)
  assert.deepEqual(state.bombs.map((bomb) => [bomb.owner, bomb.x, bomb.y, bomb.fuse]), [['p2', me().position.x, me().position.y, Math.ceil(data.BOMB_RULES.fuseMs / 1000)]])
  assert.deepEqual([me().materials.bomb, copy().bombs.length, mirror.run.players.p2.materials.bomb], [0, 1, 0])
  assert.equal(holder.run.players.p1.materials.bomb, 0)

  // un tonneau : hors de portée il ne s'allume pas ; à côté, la mèche part
  state.barrels.push({ id: 'barrel_loin', x: me().position.x + 9, y: me().position.y }, { id: 'barrel_pres', x: me().position.x, y: me().position.y })
  host.flush()
  assert.equal((await guest.act('igniteBarrel', ['barrel_loin'])).ok, false)
  assert.equal((await guest.act('igniteBarrel', [{ id: 'barrel_pres' }])).ok, false, 'un identifiant, rien d’autre')
  const lit = await guest.act('igniteBarrel', ['barrel_pres'])
  assert.deepEqual([lit.ok, lit.far], [true, false])
  assert.deepEqual([state.barrels.map((barrel) => barrel.id), state.bombs.length, copy().bombs.length, copy().barrels.length], [['barrel_loin'], 2, 2, 1])
  assert.deepEqual(mirror.run, sharedView(holder.run))
  host.close()
})

test('murs à la bombe chez un invité : c’est l’hôte qui abat le mur, et la brèche arrive chez l’invité — gravats compris', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const me = () => holder.run.players.p2
  const mapId = me().mapId
  const state = holder.run.world.maps[mapId]
  const copy = () => mirror.run.world.maps[mapId]
  for (const enemy of state.enemies) if (enemy.alive) Object.assign(enemy, { x: -40, y: -40 })
  Object.assign(state, { traps: [], barrels: [], bombs: [] })
  // un mur qui tombe et un mur qui tient, chacun avec une case de sol d'où le souffle le touche seul
  const spots = { falls: null, holds: null }
  const tileAt = (x, y) => state.tiles[y]?.[x]
  for (let y = 1; y < state.tiles.length - 1; y += 1) {
    for (let x = 1; x < state.tiles[y].length - 1; x += 1) {
      if (tileAt(x, y) !== '.') continue
      const hit = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => {
        for (let n = 1; n <= data.BOMB_RULES.reach; n += 1) if (tileAt(x + dx * n, y + dy * n) !== '.') return { x: x + dx * n, y: y + dy * n }
        return null
      }).filter(Boolean)
      if (hit.length !== 1 || tileAt(hit[0].x, hit[0].y) !== '#' || state.cracks.some((crack) => crack.x === hit[0].x && crack.y === hit[0].y)) continue
      const fate = engine.wallFate(holder.run, mapId, hit[0].x, hit[0].y) === 'falls' ? 'falls' : 'holds'
      spots[fate] ??= { from: { x, y }, wall: hit[0] }
    }
  }
  assert.ok(spots.falls && spots.holds, 'un mur de chaque sorte sur la carte')

  const blow = async (spot) => {
    // l'hôte et l'invité à l'écart du souffle ; l'invité pose sa bombe par l'hôte, là où il se tient
    holder.run.players.p1.position = { ...state.start }
    me().position = { ...spot.from }
    me().materials.bomb = 1
    host.flush()
    const placed = await guest.act('placeBomb', [{ x: 0, y: 0 }, 'p1'])
    assert.equal(placed.ok, true)
    assert.deepEqual([state.bombs[0].x, state.bombs[0].y, state.bombs[0].owner], [spot.from.x, spot.from.y, 'p2'])
    me().position = { ...state.start }
    const seen = state.blastSeq
    for (let beat = 0; beat < 90 && state.blastSeq === seen; beat += 1) host.shareEvents(engine.tickWorld(holder.run, 50))
    for (const pid of ['p1', 'p2']) engine.syncVitals(holder.run, pid, true)
    host.flush()
    await until(() => copy().blastSeq === state.blastSeq, 'l’explosion arrive chez l’invité')
    return state.blasts.at(-1)
  }

  // le mur qui tient : l'explosion ricoche, chez l'un comme chez l'autre
  const held = await blow(spots.holds)
  assert.deepEqual([held.walls, held.bounced], [[], [[spots.holds.wall.x, spots.holds.wall.y]]])
  assert.deepEqual(copy().blasts.at(-1).bounced, [[spots.holds.wall.x, spots.holds.wall.y]])
  assert.deepEqual([tileAt(spots.holds.wall.x, spots.holds.wall.y), copy().tiles[spots.holds.wall.y][spots.holds.wall.x], copy().brokenWalls], ['#', '#', []])

  // le mur qui tombe : la case s'ouvre et les gravats restent, des deux côtés
  const fell = await blow(spots.falls)
  const { x, y } = spots.falls.wall
  assert.deepEqual([fell.walls, fell.bounced], [[[x, y]], []])
  assert.deepEqual([tileAt(x, y), copy().tiles[y][x]], ['.', '.'])
  assert.deepEqual([state.brokenWalls, copy().brokenWalls, copy().blasts.at(-1).walls], [[[x, y]], [[x, y]], [[x, y]]])
  assert.ok(copy().discovered.includes(`${x},${y}`), 'la brèche est connue chez l’invité')
  assert.deepEqual(mirror.run, sharedView(holder.run))
  // … et l'invité y marche, par l'hôte
  me().position = { ...spots.falls.from }
  host.flush()
  const moved = await guest.act('attemptMove', [x - spots.falls.from.x, y - spots.falls.from.y])
  if (Math.abs(x - spots.falls.from.x) + Math.abs(y - spots.falls.from.y) === 1) {
    assert.equal(moved.ok, true, `un pas dans la brèche (${moved.reason})`)
    assert.deepEqual(me().position, { x, y })
  }
  host.close()
})

test('télékinésie chez un invité : le mage choisit sa cible, l’hôte la déplace ; un identifiant, rien d’autre', async () => {
  await modules()
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const me = () => holder.run.players.p2
  assert.equal(me().classId, 'mage')
  const state = holder.run.world.maps[me().mapId]
  for (const enemy of state.enemies) if (enemy.alive) Object.assign(enemy, { x: -40, y: -40 })
  Object.assign(state, { traps: [], barrels: [], cracks: [], bombs: [], chests: [], resources: [], npcs: [] })
  // trois cases de sol devant lui, connues, et un coffre au bout
  const { x, y } = me().position
  const width = state.tiles[y].length
  const dx = x + 4 < width - 1 ? 1 : -1
  for (let n = 1; n <= 3; n += 1) {
    const cx = x + dx * n
    state.tiles[y] = state.tiles[y].slice(0, cx) + '.' + state.tiles[y].slice(cx + 1)
    if (!state.discovered.includes(`${cx},${y}`)) state.discovered.push(`${cx},${y}`)
    // (l'invité arrive parfois au pied d'un portail : rien ne doit tenir ces trois cases)
    for (const portal of [state.exit, state.secretPortal, state.backPortal, state.campPortal]) if (portal?.x === cx && portal.y === y) Object.assign(portal, { x: -40, y: -40 })
  }
  for (const other of holder.run.playerOrder) if (other !== 'p2') holder.run.players[other].position = { x: x - dx, y: y + 1 }
  const chest = { id: 'chest_tk', x: x + dx * 3, y, opened: false, rarityBias: 'rare', reward: true }
  state.chests.push(chest)
  host.flush()
  assert.equal((await guest.act('useFieldSkill', [{ id: 'chest:chest_tk' }])).ok, false, 'un identifiant, rien d’autre')
  assert.equal(me().fieldSpent, undefined)
  const cast = await guest.act('useFieldSkill', ['chest:chest_tk', { x: 0, y: 0 }])
  assert.deepEqual([cast.ok, cast.kind, cast.target], [true, 'telekinesis', 'chest'])
  assert.deepEqual([chest.x, chest.y], [x + dx, y], 'posé contre lui')
  host.flush()
  await until(() => mirror.run.world.maps[me().mapId].chests.some((entry) => entry.id === 'chest_tk' && entry.x === x + dx), 'sa copie le voit arriver')
  assert.equal(mirror.run.world.maps[me().mapId].fx.at(-1).kind, 'lift', 'et l’anime')
  assert.deepEqual(mirror.run, sharedView(holder.run))
  host.close()
})

test('blocs chez un invité : il pousse, il tire, il touche la rune — par l’hôte, et sa copie voit le bloc glisser', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const me = () => holder.run.players.p2
  const state = holder.run.world.maps[me().mapId]
  const setTile = (x, y, tile) => { state.tiles[y] = state.tiles[y].slice(0, x) + tile + state.tiles[y].slice(x + 1) }
  for (const enemy of state.enemies) if (enemy.alive) Object.assign(enemy, { x: -40, y: -40 })
  // (la leçon de la carte s'en va : l'énigme de l'essai est posée devant l'invité)
  for (const block of state.blocks) setTile(block.x, block.y, '.')
  Object.assign(state, { traps: [], barrels: [], cracks: [], bombs: [], chests: [], resources: [], npcs: [], obstacles: [], blocks: [], puzzles: [] })
  // un couloir dallé de trois cases devant lui : le bloc au milieu, la plaque lourde au bout, la rune sous ses pieds
  const { x, y } = me().position
  const width = state.tiles[y].length
  const dx = x + 5 < width - 1 ? 1 : -1
  const at = (n) => x + dx * n
  for (let n = 1; n <= 3; n += 1) {
    setTile(at(n), y, '.')
    if (!state.discovered.includes(`${at(n)},${y}`)) state.discovered.push(`${at(n)},${y}`)
  }
  setTile(at(4), y, '#')
  for (const other of holder.run.playerOrder) if (other !== 'p2') holder.run.players[other].position = { x: x - dx, y: y + 1 }
  state.obstacles.push({ id: 'plate_net', kind: 'plate', x: at(3), y, open: true, heavy: true, puzzle: 'puzzle_net' })
  state.blocks.push({ id: 'block_net', kind: 'stone', x: at(2), y, home: [at(2), y], puzzle: 'puzzle_net' })
  state.puzzles.push({ id: 'puzzle_net', area: [[at(1), y], [at(2), y], [at(3), y]], rune: [x, y], plates: ['plate_net'], opens: [], chests: [], solved: false })
  setTile(at(2), y, data.OBSTACLE_TILE)
  const block = state.blocks[0]
  const stepMs = engine.walkStepMs(holder.run, 'p2')
  const pace = () => engine.tickWorld(holder.run, stepMs + 20)
  const copy = () => mirror.run.world.maps[me().mapId].blocks.find((entry) => entry.id === 'block_net')
  host.flush()
  await until(() => copy(), 'sa copie connaît le bloc')

  // il s'avance contre le bloc, puis recule en le tenant : le bloc le suit
  pace()
  assert.equal((await guest.act('attemptMove', [dx, 0])).ok, true)
  pace()
  const pulled = await guest.act('attemptMove', [-dx, 0, { pull: true }])
  assert.deepEqual([pulled.ok, pulled.pulled, me().position.x, block.x], [true, true, x, at(1)], JSON.stringify(pulled))
  host.flush()
  await until(() => copy().x === at(1), 'sa copie voit le bloc tiré')
  assert.deepEqual(mirror.run.world.maps[me().mapId].fx.at(-1), { ...state.fx.at(-1) }, 'et de quoi l’animer')
  assert.equal(state.fx.at(-1).how, 'pull')
  // l'option de tirer ne laisse rien passer d'autre : un objet quelconque vaut un pas ordinaire
  pace()
  const plain = await guest.act('attemptMove', [0, 0, { pull: 'oui', paced: false, deferPortalTransition: false }])
  assert.notEqual(plain.pulled, true)

  // la rune, sous ses pieds : le bloc revient à sa place
  const back = await guest.act('resetPuzzle', ['puzzle_net'])
  assert.equal(back.ok, true, JSON.stringify(back))
  assert.deepEqual([block.x, block.y], [at(2), y])
  assert.equal((await guest.act('resetPuzzle', [{ id: 'puzzle_net' }])).ok, false, 'un identifiant, rien d’autre')
  host.flush()
  await until(() => copy().x === at(2), 'sa copie le voit revenir')

  // il le pousse jusqu'à la plaque : l'énigme est gagnée chez les deux
  pace()
  assert.equal((await guest.act('attemptMove', [dx, 0])).ok, true)
  pace()
  const pushed = await guest.act('attemptMove', [dx, 0])
  assert.deepEqual([pushed.ok, pushed.pushed, block.x, state.puzzles[0].solved], [true, 'block', at(3), true], JSON.stringify(pushed))
  host.flush()
  await until(() => mirror.run.world.maps[me().mapId].puzzles[0].solved, 'sa copie voit la plaque enfoncée')
  assert.deepEqual(mirror.run, sharedView(holder.run))
  host.close()
})

test('campement chez un invité : il libère le forgeron, aide l’artificier, apporte au chantier, refond une pièce et vide la vieille malle, par l’hôte', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal', camp: 'bare' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const me = () => holder.run.players.p2
  const camp = () => holder.run.world.camp
  const levels = (source) => Object.fromEntries(Object.entries(source.world.camp.buildings).map(([id, building]) => [id, building.level]))
  for (const name of ['helpArtisan', 'contributeToBuilding', 'takeStoredItem', 'reforgeItem', 'chooseReforge']) assert.ok(net.GUEST_ACTIONS.has(name), `${name} est ouverte aux invités`)
  assert.equal(net.GUEST_ACTIONS.has('storeItem'), false, 'plus de stockage commun')
  assert.deepEqual(levels(mirror.run), { tent: 1, forge: 0, apothecary: 0, workshop: 0, enchanting: 0 }, 'l’invité voit le campement nu')

  // le forgeron est en cage sur la première carte : l'invité se place devant, la clé trouvée, et ouvre
  const first = holder.run.world.maps[me().mapId]
  for (const enemy of first.enemies) if (enemy.alive && !enemy.jailer) Object.assign(enemy, { x: -40, y: -40 })
  const cage = first.npcs.find((npc) => npc.artisan === 'smith')
  assert.ok(cage, 'la cage du forgeron est là')
  me().position = { x: cage.x, y: cage.y }
  host.flush()
  assert.equal((await guest.act('freePrisoner', [cage.id])).ok, false, 'sans la clé, la cage reste fermée')
  first.event.key = true
  host.flush()
  const freed = await guest.act('freePrisoner', [cage.id])
  assert.deepEqual([freed.ok, freed.artisan, freed.building], [true, 'smith', 'forge'])
  assert.equal(levels(mirror.run).forge, 1, 'sa copie voit la forge ouverte')
  assert.equal(mirror.run.world.maps[me().mapId].npcs.some((npc) => npc.artisan === 'smith'), false, 'la cage a quitté sa carte')

  // l'artificier attend sur la carte suivante : il veut du salpêtre, celui de l'invité
  engine.navigateToMap(holder.run, 'p2', data.MAP_ORDER[1])
  const second = holder.run.world.maps[data.MAP_ORDER[1]]
  // (deux ou trois personnages par étage : s'il n'a pas eu de place sur celle-ci, on l'y pose, tel que le jeu le pose)
  const artificer = data.ARTISANS.artificer
  const asker = npcOn(holder.run, data.MAP_ORDER[1], (npc) => npc.artisan === 'artificer', { id: 'artisan_test', name: artificer.name, role: 'artisan', artisan: 'artificer', portrait: artificer.portrait, dialogue: artificer.asks })
  assert.ok(asker, 'l’artificier est là')
  me().position = { x: asker.x, y: asker.y }
  me().materials.saltpeter = 0
  holder.run.players.p1.materials.saltpeter = 9
  host.flush()
  const short = await guest.act('helpArtisan', [asker.id])
  assert.equal(short.ok, false, 'le salpêtre de l’hôte ne compte pas')
  me().materials.saltpeter = 6
  host.flush()
  assert.equal((await guest.act('helpArtisan', [{ id: asker.id }])).ok, false, 'un identifiant, rien d’autre')
  const helped = await guest.act('helpArtisan', [asker.id, 'p1'])
  assert.deepEqual([helped.ok, helped.artisan, helped.building], [true, 'artificer', 'workshop'])
  assert.deepEqual([me().materials.saltpeter, holder.run.players.p1.materials.saltpeter, mirror.run.players.p2.materials.saltpeter], [6 - data.ARTISANS.artificer.wants.saltpeter, 9, 6 - data.ARTISANS.artificer.wants.saltpeter])
  assert.equal(levels(mirror.run).workshop, 1)

  // le chantier de la table d'enchantement (ouverte par l'enchanteresse) : pas depuis la carte ; au campement, il n'apporte que ses matériaux à lui
  engine.unlockBuilding(holder.run, 'enchanting')
  const cost = data.BUILDINGS.enchanting.levels[2].cost
  for (const material of Object.keys(cost)) {
    me().materials[material] = 0
    holder.run.players.p1.materials[material] = 50
  }
  Object.assign(me().materials, { ether_drop: 6, gem: 1 })
  host.flush()
  assert.equal((await guest.act('contributeToBuilding', ['enchanting'])).ok, false, 'les chantiers se mènent au campement')
  engine.enterHub(holder.run, 'p2', null)
  engine.enterHub(holder.run, 'p1', null)
  host.flush()
  assert.equal((await guest.act('contributeToBuilding', [{ id: 'enchanting' }])).ok, false)
  const part = await guest.act('contributeToBuilding', ['enchanting', 'p1'])
  assert.deepEqual([part.ok, part.built, part.given], [true, false, { ether_drop: 6, gem: 1 }])
  assert.deepEqual([camp().buildings.enchanting.paid, me().materials.ether_drop, me().materials.gem, holder.run.players.p1.materials.ether_drop], [{ ether_drop: 6, gem: 1 }, 0, 0, 50])
  assert.deepEqual(mirror.run.world.camp.buildings.enchanting.paid, { ether_drop: 6, gem: 1 }, 'sa copie voit ce que le groupe a apporté')
  assert.equal((await guest.act('contributeToBuilding', ['enchanting'])).ok, false, 'plus rien à apporter')
  // l'hôte finit : la table monte au niveau 2 chez les deux
  const done = engine.contributeToBuilding(holder.run, 'p1', 'enchanting')
  assert.deepEqual([done.ok, done.built, done.given], [true, true, { ether_drop: cost.ether_drop - 6, gem: cost.gem - 1, mist_crystal: cost.mist_crystal }])
  host.flush()
  await until(() => levels(mirror.run).enchanting === 2, 'la table de niveau 2 chez l’invité')

  // la refonte : sa pièce, sa pierre — jamais celles de l'hôte
  const stone = data.reforgeStoneKey('unique')
  const mine = engine.buildUniqueItem(holder.run, 'p2', 'weapon')
  const hers = engine.buildUniqueItem(holder.run, 'p1', 'armor')
  me().inventory.push(mine)
  holder.run.players.p1.inventory.push(hers)
  me().materials[stone] = 0
  holder.run.players.p1.materials[stone] = 5
  host.flush()
  assert.equal((await guest.act('reforgeItem', [mine.id, 'unique'])).ok, false, 'les pierres de l’hôte ne comptent pas')
  me().materials[stone] = 2
  host.flush()
  assert.equal((await guest.act('reforgeItem', [hers.id, 'unique'])).ok, false, 'la pièce de l’hôte n’est pas la sienne')
  assert.equal((await guest.act('reforgeItem', [{ id: mine.id }, 'unique'])).ok, false, 'un identifiant, rien d’autre')
  const old = [...mine.affixes]
  const lock = Object.keys(mine.bonusStats)[0]
  const reforged = await guest.act('reforgeItem', [mine.id, 'unique', lock, 'p1'])
  assert.deepEqual([reforged.ok, reforged.kept, reforged.before, reforged.choose], [true, lock, old, false])
  assert.deepEqual([me().materials[stone], holder.run.players.p1.materials[stone], mine.affixes[0], mine.affixes.length], [1, 5, old[0], 5])
  assert.notDeepEqual(mine.affixes, old)
  await until(() => JSON.stringify(mirror.run.players.p2.inventory.find((item) => item.id === mine.id)?.affixes) === JSON.stringify(mine.affixes), 'sa copie voit les nouveaux bonus')
  // au niveau 3, le second tirage se choisit aussi par l'hôte
  camp().buildings.enchanting.level = 3
  host.flush()
  const twice = await guest.act('reforgeItem', [mine.id, 'unique', { key: lock }])
  assert.deepEqual([twice.ok, twice.choose, twice.rolls.length, twice.kept], [true, true, 2, undefined], 'un bonus à garder se désigne par son nom, rien d’autre')
  const chosen = await guest.act('chooseReforge', ['1'])
  assert.deepEqual([chosen.ok, chosen.kept, mine.affixes], [true, 0, twice.rolls[0]], 'le premier tirage ou le second, rien d’autre : le reste vaut le premier')
  assert.equal((await guest.act('chooseReforge', [1])).ok, false, 'plus rien à choisir')
  assert.equal(me().materials[stone], 0)

  // la vieille malle d'une ancienne campagne : il y reprend ce qu'il veut, et ne peut rien y ranger
  camp().storage.push(hers)
  holder.run.players.p1.inventory = holder.run.players.p1.inventory.filter((item) => item.id !== hers.id)
  host.flush()
  await until(() => mirror.run.world.camp.storage.length === 1, 'la malle chez l’invité')
  assert.equal((await guest.act('storeItem', [mine.id])).ok, false, 'on ne range plus rien')
  assert.equal(me().inventory.some((item) => item.id === mine.id), true)
  assert.equal((await guest.act('takeStoredItem', [{ id: hers.id }])).ok, false)
  const taken = await guest.act('takeStoredItem', [hers.id, 'p1'])
  assert.equal(taken.ok, true)
  assert.deepEqual([camp().storage, me().inventory.some((item) => item.id === hers.id)], [[], true])
  assert.equal((await guest.act('takeStoredItem', [hers.id])).ok, false, 'on ne reprend pas deux fois le même objet')
  assert.deepEqual(mirror.run, sharedView(holder.run))
  host.close()
})

test('Duel des mèches chez un invité : il ouvre et clôt son propre duel par l’hôte, jamais celui d’un autre', async () => {
  await modules()
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  for (const name of ['startDuel', 'finishDuel']) assert.ok(net.GUEST_ACTIONS.has(name), `${name} est ouverte aux invités`)
  const me = () => holder.run.players.p2
  const ana = holder.run.players.p1
  const mapId = data.MAP_ORDER[3]
  for (const pid of ['p1', 'p2']) engine.navigateToMap(holder.run, pid, mapId)
  const npc = npcOn(holder.run, mapId, (entry) => entry.role === 'duelist', { id: 'duelist_test', name: data.DUELIST.name, role: 'duelist', portrait: data.DUELIST.portrait, dialogue: data.DUELIST.dialogue, completedBy: [] })
  host.flush()
  await until(() => mirror.run.players.p2.mapId === mapId, 'l’invité sur la carte')
  const gold = [ana.gold, me().gold]
  assert.equal((await guest.act('finishDuel', [true])).ok, false, 'pas de récompense sans duel')
  assert.equal((await guest.act('startDuel', [{ id: npc.id }])).ok, false, 'un identifiant, rien d’autre')
  // (un second argument ne désigne personne d'autre : c'est son duel à lui qui s'ouvre)
  const start = await guest.act('startDuel', [npc.id, 'p1'])
  assert.equal(start.ok, true)
  assert.deepEqual([Boolean(me().duel), Boolean(ana.duel), me().duel.seed], [true, false, start.seed])
  await until(() => mirror.run.players.p2.duel, 'sa copie le sait en duel')
  // l'hôte joue le sien pendant ce temps, et le perd
  assert.equal(engine.startDuel(holder.run, 'p1', npc.id).ok, true)
  for (let n = 0; n < 20; n += 1) engine.tickWorld(holder.run, 500)
  assert.equal(engine.finishDuel(holder.run, 'p1', false).won, false)
  // « vrai » doit être vrai : toute autre réponse vaut une défaite
  const lost = await guest.act('finishDuel', ['true', 'p1'])
  assert.deepEqual([lost.ok, lost.won, me().gold - gold[1], ana.gold - gold[0]], [true, false, 0, 0])
  assert.equal((await guest.act('startDuel', [npc.id])).ok, false, 'pas de revanche')
  // un autre Boutefeu : cette fois il gagne, et lui seul est payé
  const other = { ...npc, id: 'duelist_suivant', completedBy: [], x: npc.x, y: npc.y }
  holder.run.world.maps[mapId].npcs = holder.run.world.maps[mapId].npcs.filter((entry) => entry.id !== npc.id).concat(other)
  host.flush()
  assert.equal((await guest.act('startDuel', [other.id])).ok, true)
  for (let n = 0; n < 20; n += 1) engine.tickWorld(holder.run, 500)
  const won = await guest.act('finishDuel', [true])
  assert.deepEqual([won.ok, won.won, won.gold, won.xp], [true, true, 250, 400])
  assert.deepEqual([me().gold - gold[1], ana.gold - gold[0], me().materials.bomb, ana.materials.bomb ?? 0], [250, 0, 4, 0])
  host.flush()
  await until(() => mirror.run.players.p2.gold === me().gold && !mirror.run.players.p2.duel, 'sa copie voit sa récompense')
  assert.deepEqual(campaignProblems(engine, holder.run), [])
  host.close()
})

test('gemmes chez un invité : il vend les siennes par l’hôte, jamais celles d’un autre ni plus qu’il n’en a', async () => {
  await modules()
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const { host, code, network, holder } = await hostWith(run)
  const { guest, mirror } = await guestJoin(network, code, { device: 'appareil-bo' })
  await until(() => mirror.run, 'arrivée')
  const me = () => holder.run.players.p2
  const ana = holder.run.players.p1
  assert.ok(net.GUEST_ACTIONS.has('sellMaterial'))
  Object.assign(me(), { gold: 0 })
  Object.assign(ana, { gold: 0 })
  me().materials.gem = 3
  me().materials.ore = 9
  ana.materials.gem = 7
  for (const enemy of holder.run.world.maps[me().mapId].enemies) if (enemy.alive) Object.assign(enemy, { x: -40, y: -40 })
  host.flush()
  // sur la carte, loin de tout marchand : refusé
  holder.run.world.maps[me().mapId].npcs = holder.run.world.maps[me().mapId].npcs.filter((npc) => !/merchant/.test(npc.role))
  assert.deepEqual(await guest.act('sellMaterial', ['gem', 1]), { ok: false, reason: 'Cela se vend au campement, ou chez un marchand.' })
  // au campement : les siennes, une demande trafiquée ne touche pas le sac de l'hôte
  engine.enterHub(holder.run, 'p2', null)
  host.flush()
  assert.deepEqual(await guest.act('sellMaterial', ['gem', 2, 'p1']), { ok: true, material: 'gem', quantity: 2, gold: 90 })
  assert.deepEqual([me().materials.gem, me().gold, ana.materials.gem, ana.gold], [1, 90, 7, 0])
  assert.equal(mirror.run.players.p2.gold, 90, 'sa copie voit l’or gagné')
  // une quantité bancale, un matériau qui ne se vend pas, un nom trafiqué : rien ne bouge
  for (const args of [['gem', -4], ['gem', 'beaucoup'], ['gem', { n: 9 }], ['ore', 1], [{ material: 'gem' }, 1], ['__proto__', 1], []]) {
    assert.equal((await guest.act('sellMaterial', args)).ok, false, JSON.stringify(args))
  }
  assert.deepEqual([me().materials.gem, me().materials.ore, me().gold], [1, 9, 90])
  // il en demande un million : il vend ce qu'il a
  assert.deepEqual(await guest.act('sellMaterial', ['gem', 1e6]), { ok: true, material: 'gem', quantity: 1, gold: 45 })
  assert.deepEqual([me().materials.gem, me().gold, ana.materials.gem, ana.gold], [0, 135, 7, 0])
  assert.deepEqual(mirror.run, sharedView(holder.run))
  host.close()
})
