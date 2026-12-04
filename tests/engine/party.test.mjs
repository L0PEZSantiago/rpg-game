/**
 * Le combat partagé : rejoindre le combat d'un allié, la phase de l'équipe puis celle des ennemis,
 * les cibles, la menace, les monstres en renfort, la chute d'un joueur et sa résurrection, le butin
 * laissé sur place, la fuite et le départ d'un joueur en plein combat.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { botsFor, campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
const steps = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Ana (guerrière) et Bo (mage) sur la première carte ; Ana engage `target`, Bo la rejoint. */
function sharedFight({ difficulty = 'normal', withReinforcement = true } = {}) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty })
  engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
  const mapId = data.MAP_ORDER[0]
  const state = run.world.maps[mapId]
  const map = engine.mapOf(run, mapId)
  const basics = state.enemies.filter((enemy) => enemy.alive && !enemy.isBoss)
  const target = basics[0]
  const free = (x, y) => data.mapIsWalkable(map, x, y, state.tiles) && !engine.enemyAtPosition(run, x, y, mapId)
  const around = (cell) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: cell.x + dx, y: cell.y + dy })).filter((c) => free(c.x, c.y))
  // un second monstre tout près, pour le renfort ; les autres loin
  for (const other of basics.slice(1)) {
    other.x = -50
    other.y = -50
  }
  const cells = around(target)
  assert.ok(cells.length >= 2, 'de la place autour de l’ennemi')
  if (withReinforcement) {
    const spot = cells.pop()
    basics[1].x = spot.x
    basics[1].y = spot.y
  }
  engine.playerOf(run, 'p1').position = cells[0]
  engine.playerOf(run, 'p2').position = cells[1] ?? cells[0]
  engine.syncVitals(run, 'p1', true)
  engine.syncVitals(run, 'p2', true)
  engine.startCombat(run, 'p1', target)
  const combat = engine.combatOf(run, 'p1')
  // l'équipe a la main, pour des tests lisibles
  combat.actor = 'player'
  combat.playerAp = engine.derivedStats(run, 'p1').ap
  engine.startCombat(run, 'p2', target)
  return { run, combat, target, second: withReinforcement ? basics[1] : null, mapId, state }
}

/** Pose `pid` sur le portail de sortie de sa carte. */
function toExit(run, pid) {
  const me = run.players[pid]
  const exit = run.world.maps[me.mapId].exit
  me.position = { x: exit.x, y: exit.y }
}

/** Lance la phase des ennemis comme le fait l'horloge du monde. */
function enemyPhase(run) {
  const { engine } = game
  engine.tickWorld(run, 1000)
  for (let guard = 0; guard < 8 && run.combats.some((combat) => combat.actor === 'enemy'); guard += 1) engine.tickWorld(run, 1000)
}

test('rejoindre : le même combat, un monstre proche s’y joint, le nouveau venu joue à la phase suivante', () => {
  const { engine } = game
  seeded(1, () => {
    const { run, combat, target, second } = sharedFight()
    assert.equal(run.combats.length, 1)
    assert.equal(engine.combatOf(run, 'p2'), combat)
    assert.deepEqual(combat.participants, ['p1', 'p2'])
    assert.ok(engine.isGroupCombat(combat))
    const foes = engine.combatFoes(combat).map((foe) => foe.enemyRefId)
    assert.deepEqual(foes, [target.id, second.id], 'le monstre voisin accourt')
    // Bo est arrivé pendant la phase de l'équipe : il attendra la prochaine
    const viewBo = engine.combatViewOf(run, 'p2')
    assert.equal(viewBo.playerAp, 0)
    assert.equal(viewBo.party.p2.ready, true)
    assert.equal(engine.playerUseSkill(run, 'p2', 'x').ok, false)
    // le second monstre n'est plus libre sur la carte
    assert.deepEqual(engine.getEnemyMoveOptions(run, run.players.p1.mapId, second), [])
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('phase de l’équipe : chacun ses points d’action ; les ennemis jouent quand tous ont fini', () => {
  const { engine } = game
  seeded(2, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    // Ana finit : Bo avait déjà fini (il vient d'arriver), donc la main passe aux ennemis
    const apAna = engine.combatViewOf(run, 'p1').playerAp
    assert.ok(apAna > 0)
    engine.endPlayerTurn(run, 'p1')
    assert.equal(combat.actor, 'enemy')
    enemyPhase(run)
    assert.equal(combat.actor, 'player', 'retour à l’équipe')
    // chacun a ses propres points d'action, à pleine valeur
    const ana = engine.combatViewOf(run, 'p1')
    const bo = engine.combatViewOf(run, 'p2')
    assert.ok(ana.playerAp > 0 && bo.playerAp > 0, `${ana.playerAp} et ${bo.playerAp} PA`)
    assert.equal(ana.party.p1.ready, false)
    assert.equal(ana.party.p2.ready, false)
    // Bo attaque : seuls ses PA baissent
    const before = engine.combatViewOf(run, 'p1').playerAp
    const hit = engine.playerNormalAttack(run, 'p2')
    assert.equal(hit.ok, true)
    assert.equal(engine.combatViewOf(run, 'p1').playerAp, before, 'les PA d’Ana ne bougent pas')
    assert.ok(engine.combatViewOf(run, 'p2').playerAp < bo.playerAp)
    // Bo finit, Ana pas encore : les ennemis attendent
    engine.endPlayerTurn(run, 'p2')
    assert.equal(combat.actor, 'player')
    assert.equal(engine.playerNormalAttack(run, 'p2').ok, false, 'Bo a fini son tour')
    engine.endPlayerTurn(run, 'p1')
    assert.equal(combat.actor, 'enemy')
  })
})

test('chacun vise l’ennemi qu’il veut ; les autres ennemis ne sont pas touchés', () => {
  const { engine } = game
  seeded(3, () => {
    const { run, combat, target, second } = sharedFight()
    const hp = () => Object.fromEntries(engine.combatFoes(combat).map((foe) => [foe.enemyRefId, foe.enemyHp]))
    const before = hp()
    assert.equal(engine.selectCombatTarget(run, 'p1', second.id).ok, true)
    assert.equal(engine.combatViewOf(run, 'p1').enemyRefId, second.id, 'Ana voit sa cible')
    assert.equal(engine.combatViewOf(run, 'p2').enemyRefId, target.id, 'Bo garde la sienne')
    for (let tries = 0; tries < 10 && hp()[second.id] === before[second.id]; tries += 1) {
      const mine = combat.participants[0] === 'p1' ? combat : combat.allies.p1
      mine.playerAp = 6
      engine.playerNormalAttack(run, 'p1')
    }
    const after = hp()
    assert.ok(after[second.id] < before[second.id], 'la cible d’Ana est touchée')
    assert.equal(after[target.id], before[target.id], 'l’autre ennemi ne l’est pas')
    assert.ok(combat.party.p1.threat >= before[second.id] - after[second.id], 'ses coups lui valent de la menace')
    assert.equal(combat.party.p2.threat, 0)
    assert.equal(engine.selectCombatTarget(run, 'p1', 'personne').ok, false)
  })
})

test('les ennemis tombent un à un ; la victoire rapporte à chacun, et le butin reste sur place', () => {
  const { engine } = game
  seeded(4, () => {
    const { run, combat, target, second, state } = sharedFight()
    const gold = { p1: run.players.p1.gold, p2: run.players.p2.gold }
    const xp = { p1: run.players.p1.xp + run.players.p1.level * 1e6, p2: run.players.p2.xp + run.players.p2.level * 1e6 }
    // le renfort tombe : le combat continue contre l'autre
    engine.selectCombatTarget(run, 'p1', second.id)
    const secondFoe = combat.enemyRefId === second.id ? combat : combat.reinforcements.find((foe) => foe.enemyRefId === second.id)
    secondFoe.enemyHp = 1
    engine.playerNormalAttack(run, 'p1')
    assert.equal(second.alive, false)
    assert.ok(run.combats.includes(combat), 'le combat continue')
    assert.equal(engine.isGroupCombat(combat), true, 'toujours à deux joueurs')
    assert.deepEqual(engine.combatFoes(combat).map((foe) => foe.enemyRefId), [target.id])
    assert.equal(engine.combatViewOf(run, 'p1').enemyRefId, target.id, 'Ana vise le suivant')
    // l'or se partage : la somme des deux parts vaut ce que ce monstre rapporte à un joueur seul
    const alone = engine.createRun({ name: 'Seul', classId: 'warrior', difficulty: 'normal' })
    const twin = { ...alone.world.maps[run.players.p1.mapId].enemies.find((enemy) => !enemy.isBoss), templateId: second.templateId, id: 'jumeau' }
    alone.world.maps[alone.players.p1.mapId].enemies.push(twin)
    engine.startCombat(alone, 'p1', twin)
    const duel = engine.combatOf(alone, 'p1')
    const purse = alone.players.p1.gold
    for (let tries = 0; tries < 20 && twin.alive; tries += 1) {
      Object.assign(duel, { actor: 'player', playerAp: 6, enemyHp: 1 })
      engine.playerNormalAttack(alone, 'p1')
    }
    const worth = alone.players.p1.gold - purse
    assert.ok(worth > 0)
    assert.equal(run.players.p1.gold - gold.p1 + (run.players.p2.gold - gold.p2), worth, 'les parts font le total')
    assert.ok(Math.abs(run.players.p1.gold - gold.p1 - (run.players.p2.gold - gold.p2)) <= 1, 'parts égales')
    // chacun gagne l'expérience entière et une part de l'or
    for (const pid of ['p1', 'p2']) {
      assert.ok(run.players[pid].xp + run.players[pid].level * 1e6 > xp[pid], `${pid} gagne de l’expérience`)
      assert.ok(run.players[pid].gold > gold[pid], `${pid} gagne de l’or`)
      assert.ok(run.players[pid].pendingLootModal, `${pid} voit le bilan`)
    }
    // le dernier tombe : fin du combat
    combat.enemyHp = 1
    engine.playerNormalAttack(run, 'p2').ok || engine.playerNormalAttack(run, 'p1')
    if (run.combats.includes(combat)) {
      combat.enemyHp = 1
      engine.endPlayerTurn(run, 'p2')
      enemyPhase(run)
      engine.playerNormalAttack(run, 'p1')
    }
    assert.equal(target.alive, false)
    assert.equal(run.combats.length, 0)
    // une bourse au contenu connu, en plus de celles que le hasard a laissées
    state.lootBags ??= []
    state.lootBags.push({
      id: 'bourse-essai',
      x: target.x,
      y: target.y,
      name: 'Essai',
      items: [{ id: 'objet-essai', kind: 'equipment', slot: 'trinket', name: 'Anneau d’essai', rarity: 'common', attack: 0, defense: 1, value: 10 }],
      materials: { wood: 2 },
    })
    // le butin est dans une bourse, sur la case du monstre, et chacun peut y prendre
    for (const bag of [...state.lootBags]) {
      run.players.p2.position = { x: bag.x + 6, y: bag.y }
      assert.equal(engine.takeFromLootBag(run, 'p2', bag.id, 'materials').ok, false, 'trop loin pour fouiller')
      run.players.p2.position = { x: bag.x, y: bag.y }
      const near = engine.nearbyLootBags(run, 'p2')
      assert.ok(near.some((entry) => entry.id === bag.id))
      const item = bag.items[0]
      if (item) {
        const took = engine.takeFromLootBag(run, 'p2', bag.id, item.id)
        assert.equal(took.ok, true)
        assert.ok(run.players.p2.inventory.some((entry) => entry.id === item.id))
        assert.equal(engine.takeFromLootBag(run, 'p1', bag.id, item.id).ok, false, 'déjà pris')
      }
      engine.takeFromLootBag(run, 'p2', bag.id, 'materials')
    }
    assert.ok(run.players.p2.inventory.some((entry) => entry.id === 'objet-essai'), 'l’anneau est chez Bo')
    assert.ok(run.players.p2.materials.wood >= 2)
    assert.deepEqual(state.lootBags, [], 'une bourse vide disparaît')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('en solo, rien ne change : le butin arrive dans le sac, pas de bourse sur la carte', () => {
  const { engine, data } = game
  seeded(5, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const state = run.world.maps[data.MAP_ORDER[0]]
    const enemy = state.enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', enemy)
    const combat = engine.combatOf(run, 'p1')
    assert.equal(engine.isGroupCombat(combat), false)
    assert.equal(combat.party, undefined)
    assert.equal(engine.combatViewOf(run, 'p1'), combat, 'en duel, la vue est le combat lui-même')
    combat.enemyHp = 1
    combat.actor = 'player'
    combat.playerAp = 6
    engine.playerNormalAttack(run, 'p1')
    assert.equal(enemy.alive, false)
    assert.equal(state.lootBags, undefined)
    assert.equal(run.players.p1.pendingLootModal.bag, undefined)
    // et la pierre de résurrection ne s'achète pas, même les poches pleines
    run.players.p1.gold = 5000
    assert.equal(engine.buyConsumable(run, 'p1', 'shop_resurrection_stone').ok, false)
    assert.equal(run.players.p1.gold, 5000)
    assert.equal(run.players.p1.materials.resurrection_stone, undefined)
    // mourir, en solo : on repart du début de la carte, un cinquième de son or en moins — jamais « à terre »
    const other = state.enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', other)
    const fight = engine.combatOf(run, 'p1')
    fight.enemyStats.attack = 99999
    run.players.p1.hp = 1
    for (let guard = 0; guard < 30 && engine.combatOf(run, 'p1'); guard += 1) {
      if (fight.actor === 'player') engine.endPlayerTurn(run, 'p1')
      else engine.runEnemyTurn(run, 'p1')
    }
    assert.equal(engine.combatOf(run, 'p1'), null)
    assert.ok(!run.players.p1.dead, 'pas de corps à relever en solo')
    assert.equal(run.players.p1.gold, 4000)
    assert.deepEqual(run.players.p1.position, state.start)
    assert.equal(run.players.p1.hp, engine.derivedStats(run, 'p1').maxHp)
  })
})

test('les ennemis s’en prennent surtout au plus menaçant', () => {
  const { engine } = game
  let hitsOnAna = 0
  let hitsOnBo = 0
  for (let seed = 10; seed < 40; seed += 1) {
    seeded(seed, () => {
      const { run, combat } = sharedFight({ withReinforcement: false })
      combat.party.p1.threat = 500
      combat.party.p2.threat = 0
      const hp = { p1: run.players.p1.hp, p2: run.players.p2.hp }
      engine.endPlayerTurn(run, 'p1')
      enemyPhase(run)
      if (run.players.p1.hp < hp.p1) hitsOnAna += 1
      if (run.players.p2.hp < hp.p2) hitsOnBo += 1
    })
  }
  assert.ok(hitsOnAna > hitsOnBo * 1.5, `Ana (menaçante) touchée ${hitsOnAna} fois, Bo ${hitsOnBo}`)
})

test('un joueur qui tombe reste à terre ; un allié le relève avec une pierre ; tous à terre, le combat est perdu', () => {
  const { engine, data } = game
  seeded(6, () => {
    const { run, combat, target } = sharedFight({ withReinforcement: false })
    const ana = run.players.p1
    const bo = run.players.p2
    // Bo tombe sous les coups (Ana, solide, encaisse si c'est elle qui est visée)
    combat.party.p2.threat = 9999
    combat.party.p1.threat = 0
    combat.enemyStats.attack = 60
    for (let round = 0; round < 12 && !bo.dead; round += 1) {
      bo.hp = 1
      ana.hp = 9999
      engine.endPlayerTurn(run, 'p1')
      engine.endPlayerTurn(run, 'p2')
      enemyPhase(run)
    }
    ana.hp = Math.min(ana.hp, engine.derivedStats(run, 'p1').maxHp)
    assert.equal(bo.dead, true, 'Bo est à terre')
    assert.ok(run.combats.includes(combat), 'Ana se bat encore')
    assert.equal(combat.party.p2.down, true)
    assert.equal(engine.attemptMove(run, 'p2', 1, 0).ok, false, 'à terre, on ne bouge pas')
    // sans pierre, pas de résurrection ; avec, pour 3 PA, pendant le tour de l'équipe
    combat.enemyStats.attack = 1
    assert.equal(combat.actor, 'player')
    assert.equal(engine.resurrectAlly(run, 'p1', 'p2').ok, false)
    ana.materials.resurrection_stone = 1
    const raised = engine.resurrectAlly(run, 'p1', 'p2')
    assert.equal(raised.ok, true, raised.reason)
    assert.equal(bo.dead, false)
    assert.ok(bo.hp > 0)
    assert.equal(ana.materials.resurrection_stone, 0)
    assert.equal(combat.party.p2.down, false)
    // tous deux tombent : le combat est perdu, le monstre garde ses blessures
    combat.enemyStats.attack = 99999
    ana.hp = 1
    bo.hp = 1
    const wounded = Math.floor(combat.enemyStats.maxHp / 2)
    combat.enemyHp = wounded
    for (let round = 0; round < 6 && run.combats.includes(combat); round += 1) {
      engine.endPlayerTurn(run, 'p1')
      engine.endPlayerTurn(run, 'p2')
      enemyPhase(run)
    }
    assert.equal(run.combats.length, 0)
    assert.equal(ana.dead && bo.dead, true)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const place = { ...ana.position }
      assert.equal(engine.attemptMove(run, 'p1', dx, dy).ok, false, 'à terre, on ne marche pas')
      assert.deepEqual(ana.position, place)
    }
    assert.equal(target.alive, true)
    assert.ok(target.currentHp < data.ENEMY_TEMPLATES[target.templateId].maxHp, 'le monstre garde ses blessures')
    assert.equal(run.gameOver, false, 'hors hardcore, la campagne continue')
    // hors combat : on se relève en abandonnant (début de la carte, un peu d'or perdu)
    const gold = bo.gold
    assert.equal(engine.giveUpAfterDeath(run, 'p2').ok, true)
    assert.equal(bo.dead, false)
    assert.ok(bo.gold <= gold)
    // et on relève l'autre en se tenant contre son corps
    bo.materials.resurrection_stone = 1
    bo.position = { x: ana.position.x + 5, y: ana.position.y }
    assert.equal(engine.resurrectAlly(run, 'p2', 'p1').ok, false, 'trop loin')
    bo.position = { x: ana.position.x, y: ana.position.y }
    assert.equal(engine.resurrectAlly(run, 'p2', 'p1').ok, true)
    assert.equal(ana.dead, false)
    assert.deepEqual(campaignProblems(engine, engine.hydrateRun(saved(run))), [])
  })
})

test('hardcore à plusieurs : la campagne n’est perdue que si tout le groupe tombe', () => {
  const { engine } = game
  seeded(7, () => {
    const { run, combat } = sharedFight({ difficulty: 'hardcore', withReinforcement: false })
    combat.party.p2.threat = 9999
    combat.party.p1.threat = 0
    combat.enemyStats.attack = 60
    for (let round = 0; round < 12 && !run.players.p2.dead; round += 1) {
      run.players.p2.hp = 1
      run.players.p1.hp = 9999
      engine.endPlayerTurn(run, 'p1')
      engine.endPlayerTurn(run, 'p2')
      enemyPhase(run)
    }
    combat.enemyStats.attack = 99999
    assert.equal(run.players.p2.dead, true)
    assert.equal(run.gameOver, false, 'Ana est debout')
    assert.equal(engine.giveUpAfterDeath(run, 'p2').ok, false, 'en hardcore, seul un allié relève')
    run.players.p1.hp = 1
    for (let round = 0; round < 6 && !run.gameOver; round += 1) {
      engine.endPlayerTurn(run, 'p1')
      enemyPhase(run)
    }
    assert.equal(run.gameOver, true)
    assert.equal(run.hardcoreDeath, true)
  })
})

test('fuir ou partir en plein combat : on le quitte seul, les autres continuent', () => {
  const { engine } = game
  seeded(8, () => {
    const { run, combat } = sharedFight()
    // Bo quitte la partie (déconnexion) : il sort du combat, Ana continue
    engine.setPlayerPresence(run, 'p2', false)
    assert.deepEqual(combat.participants, ['p1'])
    assert.ok(run.combats.includes(combat))
    assert.equal(engine.combatOf(run, 'p2'), null)
    // Bo revient et rejoint de nouveau en s'approchant
    engine.setPlayerPresence(run, 'p2', true)
    const target = run.world.maps[combat.mapId].enemies.find((enemy) => enemy.id === combat.enemyRefId)
    engine.startCombat(run, 'p2', target)
    assert.deepEqual([...combat.participants].sort(), ['p1', 'p2'])
    // Ana fuit (à coup sûr ici) : Bo garde le combat
    const realRandom = Math.random
    Math.random = () => 0
    try {
      combat.actor = 'player'
      combat.party.p1.ready = false
      engine.selectCombatTarget(run, 'p1', combat.enemyRefId)
      engine.combatViewOf(run, 'p1')
      for (let tries = 0; tries < 3 && engine.combatOf(run, 'p1'); tries += 1) {
        const view = engine.combatViewOf(run, 'p1')
        if (view.playerAp < 2) {
          const sheet = combat.participants[0] === 'p1' ? combat : combat.allies.p1
          sheet.playerAp = 6
        }
        engine.fleeCombat(run, 'p1')
      }
    } finally {
      Math.random = realRandom
    }
    assert.equal(engine.combatOf(run, 'p1'), null, 'Ana a fui')
    assert.equal(engine.combatOf(run, 'p2'), combat, 'Bo se bat toujours')
    assert.deepEqual(combat.participants, ['p2'])
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('le temps de l’équipe est compté : passé le délai, ceux qui n’ont pas fini passent leur tour', () => {
  const { engine } = game
  seeded(9, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    engine.skipCombatIntro(run, 'p1')
    combat.party.p2.ready = false
    assert.ok(engine.teamPhaseRemaining(run, 'p1') > 40000)
    for (let t = 0; t < 44; t += 1) engine.tickWorld(run, 1000)
    assert.equal(combat.actor, 'player', 'encore le temps')
    for (let t = 0; t < 4 && combat.actor === 'player'; t += 1) engine.tickWorld(run, 1000)
    assert.equal(combat.actor === 'enemy' || combat.turn > 1, true, 'la main est passée aux ennemis')
  })
})

test('enregistrer en plein combat de groupe : tout se retrouve', () => {
  const { engine } = game
  seeded(11, () => {
    const { run, combat } = sharedFight()
    engine.playerNormalAttack(run, 'p1')
    const loaded = engine.hydrateRun(saved(run))
    const again = engine.combatOf(loaded, 'p2')
    assert.ok(again && engine.isGroupCombat(again))
    assert.deepEqual(engine.combatFoes(again), engine.combatFoes(combat))
    assert.deepEqual(again.party, combat.party)
    assert.deepEqual(campaignProblems(engine, loaded), [])
  })
})

test('quatre joueurs automatiques se battent ensemble sans rien casser', () => {
  const { engine } = game
  for (const size of [2, 4]) {
    seeded(70 + size, () => {
      const holder = { run: engine.createRun({ name: 'J1', classId: 'warrior', difficulty: 'normal' }) }
      for (const classId of ['mage', 'archer', 'druid'].slice(0, size - 1)) engine.addPlayer(holder.run, { name: classId, classId })
      // tout le monde commence au même endroit : les combats partagés sont fréquents
      const start = holder.run.players.p1.position
      for (const pid of holder.run.playerOrder) holder.run.players[pid].position = { ...start }
      const bots = botsFor(game, holder, 70 + size)
      let shared = 0
      for (let step = 0; step < 600; step += 1) {
        if (holder.run.gameOver) break
        for (const { pid, bot } of bots) {
          const { action, result } = bot.step()
          assert.ok(!(typeof result === 'string' && result.startsWith('!')), `pas ${step}, ${pid}, ${action} : ${result}`)
        }
        engine.tickWorld(holder.run, 300)
        if (holder.run.combats.some((combat) => engine.isGroupCombat(combat))) shared += 1
        assert.deepEqual(campaignProblems(engine, holder.run), [], `pas ${step}`)
        if (step % 50 === 0) assert.deepEqual(campaignProblems(engine, engine.hydrateRun(saved(holder.run))), [])
      }
      assert.ok(shared > 5, `${size} joueurs : combats partagés pendant ${shared} pas`)
    })
  }
})

test('à trois et quatre joueurs présents, une carte encore à faire reçoit des monstres en plus', () => {
  const { engine, data } = game
  seeded(80, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const first = data.MAP_ORDER[0]
    const count = () => run.world.maps[first].enemies.length
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const duo = count()
    assert.equal(engine.reinforceMapForParty(run, first), 0, 'à deux : rien de plus que la deuxième partie')
    // un absent ne compte pas : Bo parti, Cy arrive, ils ne sont que deux présents
    engine.setPlayerPresence(run, 'p2', false)
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    assert.equal(count(), duo, 'deux présents : rien de plus')
    engine.setPlayerPresence(run, 'p2', true)
    assert.equal(count(), duo + 2, 'à trois : un monstre de plus dans chaque partie')
    // ce qui a été ajouté ne l'est pas deux fois
    engine.setPlayerPresence(run, 'p3', false)
    engine.setPlayerPresence(run, 'p3', true)
    assert.equal(count(), duo + 2)
    // les monstres ajoutés ne tombent jamais sur un joueur
    for (const enemy of run.world.maps[first].enemies) {
      for (const player of engine.playerList(run)) {
        assert.ok(!(player.mapId === first && enemy.x === player.position.x && enemy.y === player.position.y))
      }
    }
    // une carte dont le boss est tombé ne bouge plus
    run.world.maps[first].bossDefeated = true
    engine.addPlayer(run, { name: 'Di', classId: 'druid' })
    assert.equal(count(), duo + 2)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
  // en solo, jamais
  seeded(81, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    assert.equal(engine.reinforceMapForParty(run, data.MAP_ORDER[0]), 0)
  })
})

test('rattrapage : un joueur resté loin derrière remonte à un niveau du plus avancé', () => {
  const { engine } = game
  seeded(82, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const ana = run.players.p1
    for (let guard = 0; guard < 40 && ana.level < 8; guard += 1) engine.claimChallengeReward(run, 'p1', 0, ana.nextXp - ana.xp)
    assert.equal(ana.level, 8)
    engine.setPlayerPresence(run, 'p2', false)
    engine.setPlayerPresence(run, 'p2', true)
    assert.equal(run.players.p2.level, 7, 'Bo revient au niveau 7')
    assert.equal(engine.catchUpLevel(run, 'p2'), 0, 'pas deux fois')
    assert.equal(engine.catchUpLevel(run, 'p1'), 0, 'le plus avancé ne gagne rien')
  })
})

test('départ en groupe : sur le portail, on propose ; ceux qui acceptent partent ensemble', () => {
  const { engine, data } = game
  seeded(83, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    const first = data.MAP_ORDER[0]
    assert.equal(engine.proposeGroupTravel(run, 'p1').ok, false, 'sortie encore fermée')
    run.world.maps[first].bossDefeated = true
    assert.equal(engine.proposeGroupTravel(run, 'p1').ok, false, 'pas depuis n’importe où : il faut être sur le portail')
    toExit(run, 'p1')
    const proposal = engine.proposeGroupTravel(run, 'p1')
    assert.equal(proposal.ok, true)
    assert.deepEqual(proposal.waiting.sort(), ['p2', 'p3'])
    assert.equal(engine.answerGroupTravel(run, 'p2', true).departed, false, 'on attend Cy')
    const done = engine.answerGroupTravel(run, 'p3', false)
    assert.equal(done.departed, true)
    assert.deepEqual(done.going.sort(), ['p1', 'p2'])
    assert.equal(run.players.p1.mapId, data.MAP_ORDER[1])
    assert.equal(run.players.p2.mapId, data.MAP_ORDER[1])
    assert.equal(run.players.p3.mapId, first, 'Cy reste')
    assert.equal(run.travel, null)
    // seul sur sa carte, on part seul
    run.world.maps[data.MAP_ORDER[1]].bossDefeated = true
    toExit(run, 'p1')
    engine.setPlayerPresence(run, 'p2', false)
    assert.equal(engine.proposeGroupTravel(run, 'p1').ok, false)
    // celui qui propose peut renoncer ; s'il part, la proposition tombe
    engine.setPlayerPresence(run, 'p2', true)
    assert.equal(engine.proposeGroupTravel(run, 'p1').ok, true)
    assert.equal(engine.cancelGroupTravel(run, 'p2').ok, false)
    assert.equal(engine.cancelGroupTravel(run, 'p1').ok, true)
    assert.equal(engine.proposeGroupTravel(run, 'p1').ok, true)
    engine.setPlayerPresence(run, 'p1', false)
    assert.equal(run.travel, null)
    assert.equal(engine.hydrateRun(saved(run)).travel, undefined)
  })
})

test('le guérisseur soigne l’allié le plus blessé ou tout le groupe, et relève à distance sans pierre', () => {
  const { engine, data } = game
  seeded(90, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Lys', classId: 'healer' })
    const lys = run.players.p2
    assert.equal(lys.equipment.weapon.weaponType, 'mace', 'il commence avec une masse')
    const mapId = data.MAP_ORDER[0]
    const state = run.world.maps[mapId]
    const map = engine.mapOf(run, mapId)
    const target = state.enemies.find((enemy) => enemy.alive && !enemy.isBoss)
    const free = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
      .filter((cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles) && !engine.enemyAtPosition(run, cell.x, cell.y, mapId))
    for (const other of state.enemies) if (other !== target) Object.assign(other, { x: -50, y: -50 })
    run.players.p1.position = free[0]
    lys.position = free[1] ?? free[0]
    engine.syncVitals(run, 'p1', true)
    engine.syncVitals(run, 'p2', true)
    engine.startCombat(run, 'p1', target)
    engine.startCombat(run, 'p2', target)
    const combat = engine.combatOf(run, 'p1')
    combat.actor = 'player'
    combat.party.p2.ready = false
    const sheet = combat.participants[0] === 'p2' ? combat : combat.allies.p2
    sheet.playerAp = 6
    const ana = run.players.p1
    const anaMax = engine.derivedStats(run, 'p1').maxHp
    ana.hp = Math.floor(anaMax / 3)
    // Main secourable : c'est Ana, la plus blessée, qui est soignée
    const mend = engine.playerUseSkill(run, 'p2', 'healer_mend')
    assert.equal(mend.ok, true, mend.reason)
    assert.ok(ana.hp > Math.floor(anaMax / 3), 'Ana est soignée')
    assert.ok(combat.party.p2.threat > 0, 'soigner attire l’attention')
    // à terre, Ana est relevée par le sort : sans pierre, contre du mana
    ana.hp = 0
    ana.dead = true
    combat.party.p1.down = true
    lys.mana = 200
    const sheet2 = combat.participants[0] === 'p2' ? combat : combat.allies.p2
    sheet2.playerAp = 6
    assert.equal((lys.materials.resurrection_stone ?? 0), 0)
    const raised = engine.resurrectAlly(run, 'p2', 'p1')
    assert.equal(raised.ok, true, raised.reason)
    assert.equal(ana.dead, false)
    assert.ok(lys.mana <= 160, 'le sort coûte du mana')
    // hors combat : à six cases, pas plus
    run.combats.length = 0
    ana.dead = true
    ana.hp = 0
    lys.mana = 200
    lys.position = { x: ana.position.x + 7, y: ana.position.y }
    assert.equal(engine.resurrectAlly(run, 'p2', 'p1').ok, false, 'trop loin')
    lys.position = { x: ana.position.x + 5, y: ana.position.y }
    assert.equal(engine.resurrectAlly(run, 'p2', 'p1').ok, true, 'à cinq cases, le sort porte')
    // un guérisseur seul se soigne lui-même, comme avant
    const solo = engine.createRun({ name: 'Lys', classId: 'healer', difficulty: 'normal' })
    const enemy = solo.world.maps[mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(solo, 'p1', enemy)
    const duel = engine.combatOf(solo, 'p1')
    duel.actor = 'player'
    duel.playerAp = 6
    const max = engine.derivedStats(solo, 'p1').maxHp
    solo.players.p1.hp = Math.floor(max / 2)
    assert.equal(engine.playerUseSkill(solo, 'p1', 'healer_mend').ok, true)
    assert.ok(solo.players.p1.hp > Math.floor(max / 2))
  })
})

test('un joueur qui tombe au début de son tour (poison) ne rend pas la main aux ennemis', () => {
  const { engine } = game
  seeded(91, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    // Ana, premier joueur réveillé, meurt de son poison ; Bo doit quand même recevoir son tour
    const sheet = combat.participants[0] === 'p1' ? combat : combat.allies.p1
    sheet.playerEffects.push({ id: 'poison', type: 'dot', value: 99999, turns: 3 })
    combat.enemyStats.attack = 1
    // l'ennemi s'en prend à Ana (la plus menaçante, sans part de hasard) : elle sera la première réveillée
    combat.party.p1.threat = 9999
    engine.endPlayerTurn(run, 'p1')
    engine.endPlayerTurn(run, 'p2')
    const turnBefore = combat.turn
    const realRandom = Math.random
    Math.random = () => 0
    try {
      enemyPhase(run)
    } finally {
      Math.random = realRandom
    }
    assert.equal(run.players.p1.dead, true, 'Ana est tombée')
    assert.ok(run.combats.includes(combat))
    assert.equal(combat.actor, 'player', 'c’est toujours la phase de l’équipe')
    assert.equal(combat.turn, turnBefore + 1, 'une seule phase est passée')
    const bo = engine.combatViewOf(run, 'p2')
    assert.equal(bo.party.p2.ready, false)
    assert.ok(bo.playerAp > 0, 'Bo a ses points d’action')
  })
})

test('en combat partagé, chacun lit ce que font ses alliés ; hors de là, le journal reste personnel', () => {
  const { engine } = game
  seeded(92, () => {
    const { run } = sharedFight({ withReinforcement: false })
    const before = { p1: run.players.p1.eventLog.length, p2: run.players.p2.eventLog.length }
    engine.playerNormalAttack(run, 'p1')
    const mine = run.players.p1.eventLog[0]
    const theirs = run.players.p2.eventLog[0]
    assert.ok(run.players.p1.eventLog.length > before.p1)
    assert.match(theirs, /Ana — /, 'Bo lit l’action d’Ana, précédée de son nom')
    assert.ok(theirs.endsWith(mine.replace(/^\[[^\]]*\] /, '')), 'la même ligne')
    // une ligne par joueur, pas de doublon
    assert.equal(run.players.p2.eventLog.filter((line) => line === theirs).length, 1)
    // hors combat partagé : rien ne déborde
    const solo = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(solo, { name: 'Bo', classId: 'mage' })
    const quiet = solo.players.p2.eventLog.length
    engine.appendLog(solo, 'p1', 'note personnelle')
    assert.equal(solo.players.p2.eventLog.length, quiet)
  })
})

test('la vue d’un joueur ne mélange pas les ennemis, et ne modifie rien', () => {
  const { engine } = game
  seeded(93, () => {
    const { run, combat, target, second } = sharedFight()
    engine.selectCombatTarget(run, 'p1', target.id)
    engine.playerNormalAttack(run, 'p1')
    // l'ennemi du premier plan prépare une attaque chargée ; Bo vise l'autre
    combat.enemyCharge = { skillId: 'x', mult: 2, text: 'charge' }
    combat.enraged = true
    engine.selectCombatTarget(run, 'p2', second.id)
    const snapshot = JSON.stringify(run)
    const view = engine.combatViewOf(run, 'p2')
    assert.equal(JSON.stringify(run), snapshot, 'regarder ne change rien')
    assert.equal(view.enemyRefId, second.id)
    assert.equal(view.enemyCharge, undefined, 'la charge de l’autre ennemi ne déteint pas')
    assert.equal(view.enraged, undefined)
    assert.equal(view.foes.length, 2)
    assert.equal(view.group, true)
    assert.notEqual(view, combat)
  })
})

test('récompenses d’un combat de groupe : bilan cumulé, et un joueur à terre le reste', () => {
  const { engine } = game
  seeded(94, () => {
    const { run, combat, target, second } = sharedFight()
    const bo = run.players.p2
    // Bo est à terre, à un cheveu du niveau suivant
    bo.dead = true
    bo.hp = 0
    combat.party.p2.down = true
    combat.party.p2.ready = true
    bo.xp = bo.nextXp - 1
    const level = bo.level
    const alive = (refId) => run.world.maps[combat.mapId].enemies.find((enemy) => enemy.id === refId).alive
    for (const refId of [second.id, target.id]) {
      // un coup peut être esquivé : on recommence jusqu'à ce que l'ennemi tombe
      for (let tries = 0; tries < 20 && alive(refId); tries += 1) {
        engine.selectCombatTarget(run, 'p1', refId)
        const sheet = combat.enemyRefId === refId ? combat : combat.reinforcements.find((foe) => foe.enemyRefId === refId)
        sheet.enemyHp = 1
        combat.actor = 'player'
        combat.party.p1.ready = false
        const mine = combat.participants[0] === 'p1' ? combat : combat.allies.p1
        mine.playerAp = 6
        engine.playerNormalAttack(run, 'p1')
      }
    }
    assert.equal(run.combats.length, 0, 'les deux ennemis sont tombés')
    assert.equal(bo.level, level + 1, 'Bo gagne quand même son niveau')
    assert.equal(bo.dead, true)
    assert.equal(bo.hp, 0, 'mais il reste à terre')
    const summary = run.players.p1.pendingLootModal
    assert.equal(summary.group, true)
    assert.ok(summary.enemyName.includes(','), `les deux ennemis au bilan : ${summary.enemyName}`)
    assert.ok(summary.xp > 0 && summary.gold > 0)
  })
})

test('un départ en groupe n’attend ni celui qui part, ni celui qui se bat', () => {
  const { engine, data } = game
  seeded(95, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    const first = data.MAP_ORDER[0]
    run.world.maps[first].bossDefeated = true
    // Cy quitte la partie sans répondre : Ana et Bo partent dès que Bo a dit oui
    toExit(run, 'p1')
    assert.equal(engine.proposeGroupTravel(run, 'p1').ok, true)
    engine.answerGroupTravel(run, 'p2', true)
    assert.ok(run.travel, 'on attend Cy')
    engine.setPlayerPresence(run, 'p3', false)
    assert.equal(run.travel, null)
    assert.equal(run.players.p1.mapId, data.MAP_ORDER[1])
    assert.equal(run.players.p2.mapId, data.MAP_ORDER[1])
    assert.equal(run.players.p3.mapId, first)
    // Bo entre en combat sans répondre : le monde qui tourne règle le départ d'Ana, seule
    const second = data.MAP_ORDER[1]
    run.world.maps[second].bossDefeated = true
    toExit(run, 'p1')
    assert.equal(engine.proposeGroupTravel(run, 'p1').ok, true)
    const enemy = run.world.maps[second].enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p2', enemy)
    const events = engine.tickWorld(run, 100)
    assert.equal(run.travel, null)
    assert.equal(run.players.p1.mapId, data.MAP_ORDER[2])
    assert.equal(run.players.p2.mapId, second, 'Bo finit son combat')
    assert.ok(events.some((event) => event.type === 'groupDeparted' && event.pids.includes('p1')))
  })
})

test('le temps de l’équipe se lit dans le combat, par pas de cinq secondes', () => {
  const { engine } = game
  seeded(96, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    engine.skipCombatIntro(run, 'p1')
    combat.party.p2.ready = false
    engine.tickWorld(run, 100)
    assert.equal(engine.combatViewOf(run, 'p2').phaseLeft, 45)
    for (let t = 0; t < 21; t += 1) engine.tickWorld(run, 1000)
    assert.equal(engine.combatViewOf(run, 'p2').phaseLeft, 25)
    engine.endPlayerTurn(run, 'p1')
    engine.endPlayerTurn(run, 'p2')
    engine.tickWorld(run, 700)
    assert.equal(combat.phaseLeft === undefined || combat.actor === 'player', true)
  })
})

test('chaque classe a son icône et son arbre de talents', async () => {
  const { data } = game
  const { existsSync } = await import('node:fs')
  for (const entry of data.CLASS_DEFINITIONS) {
    assert.ok(existsSync(new URL(`../../assets/Icons/class_${entry.id}.svg`, import.meta.url)), `icône de ${entry.id}`)
    assert.equal(entry.passiveTree.length, 3, `${entry.id} : trois branches de talents`)
    assert.ok(entry.passiveTree.every((branch) => branch.passives.length === 9), `${entry.id} : neuf talents par branche`)
    assert.ok(entry.innatePassive?.name, `${entry.id} : un passif de classe`)
  }
})

test('échanges : on donne un objet, de l’or ou des matériaux à un allié voisin, pas de loin ni en combat', () => {
  const { engine } = game
  seeded(97, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const ana = run.players.p1
    const bo = run.players.p2
    ana.inventory.push({ id: 'epee', kind: 'equipment', slot: 'weapon', name: 'Lame', rarity: 'rare', weaponType: 'sword', attack: 9, defense: 0, value: 80 })
    ana.inventory.push({ id: 'potions', kind: 'consumable', name: 'Potion', effect: 'heal_50', rarity: 'common', quantity: 5, value: 20 })
    ana.gold = 300
    ana.materials.wood = 4
    // trop loin : rien ne passe
    bo.position = { x: ana.position.x + 6, y: ana.position.y }
    assert.deepEqual(engine.alliesInReach(run, 'p1'), [])
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { gold: 50 }).ok, false)
    assert.ok(!engine.nearbyInteractions(run, 'p1').some((choice) => choice.kind === 'ally'))
    // côte à côte : l'allié est proposé, et tout se donne
    bo.position = { x: ana.position.x, y: ana.position.y }
    assert.deepEqual(engine.alliesInReach(run, 'p1').map((ally) => ally.id), ['p2'])
    assert.ok(engine.nearbyInteractions(run, 'p1').some((choice) => choice.kind === 'ally' && choice.entity.id === 'p2'))
    const boGold = bo.gold
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { gold: 120 }).ok, true)
    assert.equal(ana.gold, 180)
    assert.equal(bo.gold, boGold + 120)
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { gold: 9999 }).ok, false, 'pas plus d’or qu’on n’en a')
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { itemId: 'epee' }).ok, true)
    assert.ok(!ana.inventory.some((item) => item.id === 'epee'))
    assert.ok(bo.inventory.some((item) => item.id === 'epee'), 'la lame est chez Bo')
    // une pile se donne en partie : deux potions sur cinq
    const boPotions = () => bo.inventory.filter((item) => item.effect === 'heal_50').reduce((sum, item) => sum + item.quantity, 0)
    const had = boPotions()
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { itemId: 'potions', quantity: 2 }).ok, true)
    assert.equal(ana.inventory.find((item) => item.id === 'potions').quantity, 3)
    assert.equal(boPotions(), had + 2)
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { material: 'wood', quantity: 3 }).ok, true)
    assert.equal(ana.materials.wood, 1)
    assert.equal(bo.materials.wood, 3)
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { material: 'wood', quantity: 50 }).ok, true, 'au plus ce qu’on a')
    assert.equal(ana.materials.wood, 0)
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { material: 'wood' }).ok, false)
    // ni un objet porté, ni une clé piégée, ni rien du tout
    const worn = ana.equipment.weapon
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { itemId: worn.id }).ok, false, 'un objet porté ne se donne pas')
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { material: '__proto__', quantity: 1 }).ok, false)
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', {}).ok, false)
    assert.equal(engine.giveToAlly(run, 'p1', 'p1', { gold: 1 }).ok, false, 'pas à soi-même')
    // chacun lit le don dans son journal
    assert.match(bo.eventLog.find((line) => line.includes('Lame')), /Ana te donne Lame/)
    // en combat, ou à terre : pas d'échange
    const enemy = run.world.maps[ana.mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', enemy)
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { gold: 1 }).ok, false)
    run.combats.length = 0
    bo.dead = true
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { gold: 1 }).ok, false)
    bo.dead = false
    // au campement : entre deux joueurs qui y sont tous les deux
    engine.enterHub(run, 'p1', null)
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { gold: 1 }).ok, false, 'l’un au campement, l’autre non')
    engine.enterHub(run, 'p2', null)
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { gold: 1 }).ok, true)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})
