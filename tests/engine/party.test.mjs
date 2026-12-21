/**
 * Le combat partagé : rejoindre le combat d'un allié, la phase de l'équipe puis celle des ennemis,
 * les cibles, la menace, les monstres en renfort, la chute d'un joueur et sa résurrection, le butin
 * laissé sur place, la fuite et le départ d'un joueur en plein combat.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { botsFor, campaignProblems, farness, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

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
  const free = (x, y) => data.mapIsWalkable(map, x, y, state.tiles) && !engine.enemyAtPosition(run, x, y, mapId)
  const around = (cell) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: cell.x + dx, y: cell.y + dy })).filter((c) => free(c.x, c.y))
  const all = state.enemies.filter((enemy) => enemy.alive && !enemy.isBoss)
  // l'ennemi engagé : le premier qui a de la place autour de lui (deux joueurs, et un renfort)
  const target = all.find((enemy) => around(enemy).length >= 3) ?? all.find((enemy) => around(enemy).length >= 2) ?? all[0]
  const basics = [target, ...all.filter((enemy) => enemy !== target)]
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

/** Tous les joueurs qui n'ont pas encore joué passent leur tour, chacun quand la main lui arrive. */
function allEndTurn(run, combat) {
  const { engine } = game
  for (let guard = 0; guard < 16 && run.combats.includes(combat) && combat.actor === 'player' && combat.turnOf; guard += 1) {
    engine.endPlayerTurn(run, combat.turnOf)
  }
}

/** `pid` finit son tour pour de bon (un tour bonus, gagné à la rapidité, est passé lui aussi). */
function endTurnOf(run, combat, pid) {
  const { engine } = game
  for (let guard = 0; guard < 4 && run.combats.includes(combat) && combat.actor === 'player' && combat.turnOf === pid; guard += 1) {
    engine.endPlayerTurn(run, pid)
  }
}

/** Pour un essai : `pid` a la main, avec ses points d'action. */
function giveHand(combat, pid, ap = 6) {
  combat.actor = 'player'
  combat.party[pid].ready = false
  delete combat.party[pid].late
  combat.turnOf = pid
  const sheet = combat.participants[0] === pid ? combat : combat.allies[pid]
  sheet.playerAp = ap
}

/** L'ordre de jeu attendu : du plus rapide au plus lent, le premier arrivé d'abord à égalité. */
function bySpeed(run, pids) {
  const { engine } = game
  return [...pids].sort((a, b) => engine.derivedStats(run, b).speed - engine.derivedStats(run, a).speed || pids.indexOf(a) - pids.indexOf(b))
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
    // Ana, qui jouait déjà, garde la main
    assert.equal(combat.turnOf, 'p1')
    assert.deepEqual(combat.order, ['p1'])
    // le second monstre n'est plus libre sur la carte
    assert.deepEqual(engine.getEnemyMoveOptions(run, run.players.p1.mapId, second), [])
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('tour des joueurs : l’un après l’autre, du plus rapide au plus lent, jamais en même temps', () => {
  const { engine } = game
  seeded(2, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    const ap = (pid) => engine.combatViewOf(run, pid).playerAp
    // Ana finit : Bo vient d'arriver et jouera au tour suivant, donc la main passe aux ennemis
    assert.ok(ap('p1') > 0)
    engine.endPlayerTurn(run, 'p1')
    assert.equal(combat.actor, 'enemy')
    assert.equal(combat.turnOf, undefined, 'personne n’a la main pendant le tour des ennemis')
    enemyPhase(run)
    assert.equal(combat.actor, 'player', 'retour aux joueurs')
    // l'ordre : le plus rapide d'abord ; un seul joueur a la main
    const [first, second] = bySpeed(run, ['p1', 'p2'])
    assert.deepEqual(combat.order, [first, second])
    assert.equal(combat.turnOf, first)
    assert.equal(engine.combatViewOf(run, second).turnOf, first, 'chacun lit à qui c’est')
    assert.deepEqual([combat.party[first].ready, combat.party[second].ready], [false, false])
    assert.ok(ap(first) > 0, 'celui qui a la main a ses points d’action')
    assert.equal(ap(second), 0, 'celui qui attend n’a pas encore commencé son tour')
    // l'autre ne peut rien faire tant que ce n'est pas son tour : ni frapper, ni lancer un sort, ni fuir, ni passer
    const apSecond = ap(second)
    const skill = engine.unlockedSkills(run, second)[0]
    for (const blocked of [engine.playerNormalAttack(run, second), engine.playerUseSkill(run, second, skill.id), engine.fleeCombat(run, second)]) {
      assert.equal(blocked.ok, false)
      assert.match(blocked.reason, /tour de/)
    }
    engine.endPlayerTurn(run, second)
    assert.equal(combat.turnOf, first, 'passer son tour hors de son tour ne fait rien')
    assert.equal(combat.party[second].ready, false)
    assert.equal(ap(second), apSecond)
    // celui qui a la main attaque : seuls ses points d'action baissent
    const apFirst = ap(first)
    assert.equal(engine.playerNormalAttack(run, first).ok, true)
    assert.ok(ap(first) < apFirst)
    assert.equal(ap(second), apSecond, 'les points d’action de l’autre ne bougent pas')
    // il finit : la main passe au suivant, dont le tour commence seulement maintenant
    endTurnOf(run, combat, first)
    assert.equal(combat.actor, 'player', 'les ennemis attendent que tous aient joué')
    assert.equal(combat.turnOf, second)
    assert.equal(combat.party[first].ready, true)
    assert.equal(ap(first), 0, 'les points d’action non dépensés ne se gardent pas')
    assert.equal(ap(second), engine.derivedStats(run, second).ap, 'le suivant reçoit tous ses points d’action à son tour')
    const late = engine.playerNormalAttack(run, first)
    assert.equal(late.ok, false, 'le premier a fini son tour')
    assert.match(late.reason, /fini ton tour/)
    assert.equal(engine.playerNormalAttack(run, second).ok, true)
    // le dernier finit : c'est aux ennemis
    endTurnOf(run, combat, second)
    assert.equal(combat.actor, 'enemy')
    assert.equal(combat.turnOf, undefined)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('celui qui a la main s’en va (départ, fuite, chute) : la main passe au suivant, sans attendre', () => {
  const { engine } = game
  for (const way of ['départ', 'fuite', 'chute']) {
    seeded(13, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
      const mapId = run.players.p1.mapId
      const state = run.world.maps[mapId]
      const target = state.enemies.find((enemy) => enemy.alive && !enemy.isBoss)
      for (const other of state.enemies) if (other !== target) Object.assign(other, { x: -50, y: -50 })
      for (const pid of run.playerOrder) {
        run.players[pid].position = { x: target.x, y: target.y }
        engine.syncVitals(run, pid, true)
        engine.startCombat(run, pid, target)
      }
      const combat = engine.combatOf(run, 'p1')
      combat.enemyStats.attack = 1
      combat.enemyHp = combat.enemyStats.maxHp = 99999
      allEndTurn(run, combat)
      enemyPhase(run)
      const [first, second, third] = combat.order
      assert.equal(combat.turnOf, first)
      if (way === 'départ') {
        engine.setPlayerPresence(run, first, false)
      } else if (way === 'fuite') {
        const realRandom = Math.random
        Math.random = () => 0
        try {
          assert.equal(engine.fleeCombat(run, first).success, true)
        } finally {
          Math.random = realRandom
        }
      } else {
        // l'ennemi renvoie les coups : il tombe en frappant, au beau milieu de son propre tour
        combat.enemyEffects.push({ id: 'reflet', type: 'buff', stat: 'counterDamagePercent', value: 999, turns: 9 })
        const skills = engine.unlockedSkills(run, first)
        for (let tries = 0; tries < 40 && !run.players[first].dead; tries += 1) {
          run.players[first].hp = 1
          run.players[first].mana = 999
          const sheet = combat.participants[0] === first ? combat : combat.allies[first]
          sheet.playerAp = 9
          sheet.playerCooldowns = {}
          engine.playerUseSkill(run, first, skills[tries % skills.length].id)
        }
        assert.equal(run.players[first].dead, true, 'il est tombé sous son propre coup renvoyé')
      }
      assert.ok(run.combats.includes(combat), `${way} : le combat continue`)
      assert.equal(combat.actor, 'player', `${way} : toujours le tour des joueurs`)
      assert.equal(combat.turnOf, second, `${way} : la main est au suivant`)
      assert.equal(engine.combatViewOf(run, second).playerAp, engine.derivedStats(run, second).ap)
      assert.equal(engine.playerNormalAttack(run, second).ok, true)
      assert.equal(engine.playerNormalAttack(run, third).ok, false, 'le troisième attend toujours')
      endTurnOf(run, combat, second)
      assert.equal(combat.turnOf, third)
      endTurnOf(run, combat, third)
      assert.equal(combat.actor, 'enemy')
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
})

test('l’ordre de jeu suit la vitesse, et se recalcule à chaque tour', () => {
  const { engine } = game
  seeded(12, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    engine.addPlayer(run, { name: 'Dee', classId: 'assassin' })
    const mapId = run.players.p1.mapId
    const state = run.world.maps[mapId]
    const target = state.enemies.find((enemy) => enemy.alive && !enemy.isBoss)
    for (const other of state.enemies) if (other !== target) Object.assign(other, { x: -50, y: -50 })
    for (const pid of run.playerOrder) {
      run.players[pid].mapId = mapId
      run.players[pid].position = { x: target.x, y: target.y }
      engine.syncVitals(run, pid, true)
      engine.startCombat(run, pid, target)
    }
    const combat = engine.combatOf(run, 'p1')
    assert.deepEqual([...combat.participants].sort(), ['p1', 'p2', 'p3', 'p4'])
    combat.enemyStats.attack = 1
    combat.enemyHp = combat.enemyStats.maxHp = 99999
    // un tour complet pour que tout le monde soit dans la ronde
    allEndTurn(run, combat)
    enemyPhase(run)
    const expected = bySpeed(run, ['p1', 'p2', 'p3', 'p4'])
    assert.deepEqual(combat.order, expected, `ordre attendu : ${expected.map((pid) => `${pid} (${engine.derivedStats(run, pid).speed})`).join(', ')}`)
    // chacun joue quand son tour vient, et seulement à ce moment-là
    const played = []
    for (let guard = 0; guard < 12 && combat.actor === 'player'; guard += 1) {
      const current = combat.turnOf
      for (const other of expected.filter((pid) => pid !== current)) assert.equal(engine.playerNormalAttack(run, other).ok, false, `${other} attend son tour`)
      assert.equal(engine.playerNormalAttack(run, current).ok, true)
      if (played.at(-1) !== current) played.push(current)
      engine.endPlayerTurn(run, current)
    }
    assert.deepEqual(played, expected, 'tous ont joué une fois, dans l’ordre')
    assert.equal(combat.actor, 'enemy')
    // un joueur devient le plus lent : au tour suivant il joue le dernier
    const slowed = expected[0]
    run.players[slowed].equipment.trinket = { id: 'boulet', kind: 'equipment', slot: 'trinket', name: 'Boulet', rarity: 'common', attack: 0, defense: 0, bonusStats: { speedFlat: -50 } }
    enemyPhase(run)
    const next = bySpeed(run, ['p1', 'p2', 'p3', 'p4'])
    assert.deepEqual(combat.order, next)
    if (engine.derivedStats(run, slowed).speed < engine.derivedStats(run, expected[1]).speed) {
      assert.equal(combat.order.at(-1), slowed, 'le plus lent joue le dernier')
    }
    assert.deepEqual(campaignProblems(engine, run), [])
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
    // (un coup peut être esquivé : on frappe jusqu'à ce qu'il tombe)
    for (let guard = 0; guard < 8 && second.alive; guard += 1) {
      secondFoe.enemyHp = 1
      combat.playerAp = 6
      engine.playerNormalAttack(run, 'p1')
    }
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
    // le dernier tombe sous les coups de celui qui a la main : fin du combat
    for (let tries = 0; tries < 20 && run.combats.includes(combat); tries += 1) {
      if (combat.actor !== 'player') {
        enemyPhase(run)
        continue
      }
      combat.enemyHp = 1
      giveHand(combat, combat.turnOf)
      engine.playerNormalAttack(run, combat.turnOf)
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
    // un coup peut être esquivé : on frappe jusqu'à ce qu'il porte
    for (let guard = 0; guard < 20 && enemy.alive; guard += 1) {
      combat.enemyHp = 1
      combat.actor = 'player'
      combat.playerAp = 6
      engine.playerNormalAttack(run, 'p1')
    }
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
  let firstOnAna = 0
  let firstOnBo = 0
  let hitsOnAna = 0
  let hitsOnBo = 0
  for (let seed = 10; seed < 40; seed += 1) {
    seeded(seed, () => {
      const { run, combat } = sharedFight({ withReinforcement: false })
      combat.party.p1.threat = 500
      combat.party.p2.threat = 0
      const hp = { p1: run.players.p1.hp, p2: run.players.p2.hp }
      const seq = combat.feedSeq ?? 0
      engine.endPlayerTurn(run, 'p1')
      enemyPhase(run)
      // la première victime du monstre (il peut se tourner vers l'autre ensuite)
      const first = (combat.feed ?? []).find((entry) => entry.seq > seq && entry.side === 'enemy')
      if (first?.pid === 'p1') firstOnAna += 1
      if (first?.pid === 'p2') firstOnBo += 1
      if (run.players.p1.hp < hp.p1) hitsOnAna += 1
      if (run.players.p2.hp < hp.p2) hitsOnBo += 1
    })
  }
  assert.ok(firstOnAna > firstOnBo * 1.5, `Ana (menaçante) visée d’abord ${firstOnAna} fois, Bo ${firstOnBo}`)
  assert.ok(hitsOnAna > hitsOnBo, `Ana (menaçante) touchée ${hitsOnAna} fois, Bo ${hitsOnBo}`)
})

test('un monstre répartit parfois ses actions d’un même tour sur plusieurs joueurs', () => {
  const { engine } = game
  let phases = 0
  let split = 0
  let announced = 0
  for (let seed = 100; seed < 220; seed += 1) {
    seeded(seed, () => {
      const { run, combat, target } = sharedFight({ withReinforcement: false })
      // deux joueurs solides : personne ne tombe pendant la phase
      for (const pid of ['p1', 'p2']) run.players[pid].hp = 9999
      const seq = combat.feedSeq ?? 0
      const logs = { p1: run.players.p1.eventLog.length, p2: run.players.p2.eventLog.length }
      engine.endPlayerTurn(run, 'p1')
      enemyPhase(run)
      const lines = (combat.feed ?? []).filter((entry) => entry.seq > seq && entry.side === 'enemy')
      if (lines.length < 2) return
      assert.ok(lines.every((entry) => entry.foe.id === target.id), 'un seul monstre agit')
      phases += 1
      const victims = new Set(lines.map((entry) => entry.pid))
      const turned = [...run.players.p1.eventLog, ...run.players.p2.eventLog].some((line) => /se tourne vers/.test(line))
      if (victims.size > 1) {
        split += 1
        // chacun le lit dans son journal
        assert.ok(turned, 'le changement de cible est annoncé')
        assert.ok(run.players.p1.eventLog.length > logs.p1 && run.players.p2.eventLog.length > logs.p2)
      }
      if (turned) announced += 1
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(phases >= 40, `assez de tours à deux actions pour juger (${phases})`)
  const share = split / phases
  assert.ok(share > 0.15 && share < 0.6, `le monstre change de cible dans ${Math.round(share * 100)} % des tours à plusieurs actions`)
  assert.ok(announced >= split)
})

test('en duel, ou face à un seul joueur debout, un monstre ne change pas de cible', () => {
  const { engine } = game
  for (let seed = 300; seed < 330; seed += 1) {
    seeded(seed, () => {
      const { run, combat } = sharedFight({ withReinforcement: false })
      run.players.p1.hp = 9999
      // Bo est à terre : il ne reste qu'Ana à frapper
      run.players.p2.hp = 0
      run.players.p2.dead = true
      combat.party.p2.down = true
      const seq = combat.feedSeq ?? 0
      engine.endPlayerTurn(run, 'p1')
      enemyPhase(run)
      const lines = (combat.feed ?? []).filter((entry) => entry.seq > seq && entry.side === 'enemy')
      assert.ok(lines.every((entry) => entry.pid === 'p1'), 'seule Ana est visée')
      assert.ok(!run.players.p1.eventLog.some((line) => /se tourne vers/.test(line)))
    })
  }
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
      allEndTurn(run, combat)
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
    assert.equal(combat.turnOf, 'p1', 'seule debout, Ana a la main')
    assert.equal(engine.resurrectAlly(run, 'p1', 'p2').ok, false)
    ana.materials.resurrection_stone = 1
    const raised = engine.resurrectAlly(run, 'p1', 'p2')
    assert.equal(raised.ok, true, raised.reason)
    assert.equal(bo.dead, false)
    assert.ok(bo.hp > 0)
    assert.equal(ana.materials.resurrection_stone, 0)
    assert.equal(combat.party.p2.down, false)
    // relevé pendant le tour des joueurs, Bo jouera au suivant : la main reste à Ana
    assert.equal(combat.turnOf, 'p1')
    assert.equal(engine.playerNormalAttack(run, 'p2').ok, false)
    // tous deux tombent : le combat est perdu, le monstre garde ses blessures
    combat.enemyStats.attack = 99999
    ana.hp = 1
    bo.hp = 1
    const wounded = Math.floor(combat.enemyStats.maxHp / 2)
    combat.enemyHp = wounded
    for (let round = 0; round < 6 && run.combats.includes(combat); round += 1) {
      allEndTurn(run, combat)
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
      allEndTurn(run, combat)
      enemyPhase(run)
    }
    combat.enemyStats.attack = 99999
    assert.equal(run.players.p2.dead, true)
    assert.equal(run.gameOver, false, 'Ana est debout')
    assert.equal(engine.giveUpAfterDeath(run, 'p2').ok, false, 'en hardcore, seul un allié relève')
    run.players.p1.hp = 1
    for (let round = 0; round < 6 && !run.gameOver; round += 1) {
      allEndTurn(run, combat)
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
      giveHand(combat, 'p1')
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

test('le temps de chaque joueur est compté : passé le délai, il passe son tour et le suivant a tout le sien', () => {
  const { engine } = game
  seeded(9, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    engine.skipCombatIntro(run, 'p1')
    combat.enemyStats.attack = 1
    // un tour complet, pour que les deux joueurs aient à jouer
    engine.endPlayerTurn(run, 'p1')
    enemyPhase(run)
    // le premier joue trente secondes puis finit : le suivant a tout son temps, pas le reste du premier
    engine.tickWorld(run, 100)
    assert.ok(engine.teamPhaseRemaining(run, 'p1') > 40000)
    for (let t = 0; t < 30; t += 1) engine.tickWorld(run, 1000)
    assert.ok(engine.teamPhaseRemaining(run, 'p1') < 16000)
    const early = combat.turnOf
    endTurnOf(run, combat, early)
    assert.notEqual(combat.turnOf, early)
    engine.tickWorld(run, 100)
    assert.ok(engine.teamPhaseRemaining(run, 'p1') > 40000, 'le temps repart pour le joueur suivant')
    allEndTurn(run, combat)
    enemyPhase(run)
    const [first, second] = combat.order
    assert.equal(combat.turnOf, first)
    engine.tickWorld(run, 100)
    assert.ok(engine.teamPhaseRemaining(run, 'p1') > 40000)
    for (let t = 0; t < 60 && engine.teamPhaseRemaining(run, 'p1') > 1500; t += 1) engine.tickWorld(run, 1000)
    assert.equal(combat.turnOf, first, 'encore le temps')
    assert.equal(combat.actor, 'player')
    // le délai passe : il passe son tour d'office, sans tour bonus, et la main va au suivant
    for (let t = 0; t < 4 && combat.turnOf === first; t += 1) engine.tickWorld(run, 1000)
    assert.equal(combat.turnOf, second, 'la main est passée au joueur suivant')
    assert.equal(combat.party[first].ready, true)
    assert.ok(run.players[first].eventLog.some((line) => line.includes('Temps écoulé')))
    engine.tickWorld(run, 100)
    assert.ok(engine.teamPhaseRemaining(run, 'p1') > 40000, 'le suivant a tout son temps')
    assert.equal(engine.combatViewOf(run, first).phaseLeft, 45)
    // lui aussi laisse passer son temps : c'est aux ennemis
    const turn = combat.turn
    for (let t = 0; t < 60 && combat.turn === turn; t += 1) engine.tickWorld(run, 1000)
    assert.ok(combat.turn > turn, 'la main est passée aux ennemis')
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
    assert.equal(again.turnOf, 'p1', 'on retrouve à qui c’était de jouer')
    assert.deepEqual(again.order, combat.order)
    assert.deepEqual(campaignProblems(engine, loaded), [])
  })
})

test('quatre joueurs automatiques se battent ensemble sans rien casser', () => {
  const { engine } = game
  for (const size of [2, 4]) {
    // plusieurs campagnes par taille de groupe : qu'il y ait des combats partagés ne doit pas tenir au hasard d'une seule
    let shared = 0
    for (const seed of [70 + size, 170 + size, 270 + size]) seeded(seed, () => {
      const holder = { run: engine.createRun({ name: 'J1', classId: 'warrior', difficulty: 'normal' }) }
      for (const classId of ['mage', 'archer', 'druid'].slice(0, size - 1)) engine.addPlayer(holder.run, { name: classId, classId })
      // tout le monde commence au même endroit : les combats partagés sont fréquents
      const start = holder.run.players.p1.position
      for (const pid of holder.run.playerOrder) holder.run.players[pid].position = { ...start }
      const bots = botsFor(game, holder, seed)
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
    })
    assert.ok(shared > 5, `${size} joueurs : combats partagés pendant ${shared} pas`)
  }
})

test('à trois et quatre joueurs présents, une carte encore à faire gagne une partie et ses monstres', () => {
  const { engine, data } = game
  seeded(80, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const first = data.MAP_ORDER[0]
    const count = () => run.world.maps[first].enemies.length
    const perPart = Math.min(6, Math.max(2, data.MAPS[first].enemies.length))
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const duo = count()
    // un absent ne compte pas : Bo parti, Cy arrive, ils ne sont que deux présents
    engine.setPlayerPresence(run, 'p2', false)
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    assert.equal(count(), duo, 'deux présents : rien de plus')
    engine.setPlayerPresence(run, 'p2', true)
    assert.equal(count(), duo + perPart, 'à trois : une partie de plus, peuplée comme les autres')
    // ce qui a été ajouté ne l'est pas deux fois
    engine.setPlayerPresence(run, 'p3', false)
    engine.setPlayerPresence(run, 'p3', true)
    assert.equal(count(), duo + perPart)
    // les monstres ajoutés ne tombent jamais sur un joueur
    for (const enemy of run.world.maps[first].enemies) {
      for (const player of engine.playerList(run)) {
        assert.ok(!(player.mapId === first && enemy.x === player.position.x && enemy.y === player.position.y))
      }
    }
    // une carte dont le boss est tombé ne bouge plus
    run.world.maps[first].bossDefeated = true
    engine.addPlayer(run, { name: 'Di', classId: 'druid' })
    assert.equal(count(), duo + perPart)
    assert.deepEqual(campaignProblems(engine, run), [])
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
    giveHand(combat, 'p2')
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
    giveHand(combat, 'p2')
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

test('un joueur qui tombe au début de son tour (poison) passe la main au suivant, pas aux ennemis', () => {
  const { engine } = game
  seeded(91, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    combat.enemyStats.attack = 1
    // un tour complet, pour connaître l'ordre : le premier à jouer porte un poison mortel
    engine.endPlayerTurn(run, 'p1')
    enemyPhase(run)
    const [first, second] = combat.order
    const sheet = combat.participants[0] === first ? combat : combat.allies[first]
    sheet.playerEffects.push({ id: 'poison', type: 'dot', value: 99999, turns: 3 })
    // (les maux n'enlèvent plus qu'une part de la vie maximale par tour : il est déjà au bord de tomber)
    run.players[first].hp = 1
    allEndTurn(run, combat)
    assert.equal(combat.actor, 'enemy')
    const turnBefore = combat.turn
    enemyPhase(run)
    assert.equal(run.players[first].dead, true, 'le premier est tombé dès le début de son tour')
    assert.ok(run.combats.includes(combat))
    assert.equal(combat.actor, 'player', 'c’est toujours le tour des joueurs')
    assert.equal(combat.turn, turnBefore + 1, 'un seul tour est passé')
    assert.equal(combat.turnOf, second, 'la main est au suivant')
    const view = engine.combatViewOf(run, second)
    assert.equal(view.party[second].ready, false)
    assert.ok(view.playerAp > 0, 'il a ses points d’action')
    assert.equal(engine.playerNormalAttack(run, second).ok, true)
    // le poison n'a mordu qu'une fois : le suivant n'a pas commencé deux fois son tour
    assert.equal(combat.feed.filter((entry) => entry.side === 'tick' && entry.pid === second).length, 0)
  })
})

test('un joueur étourdi ou endormi ne fait attendre personne : son tour passe tout seul', () => {
  const { engine } = game
  for (const stat of ['stun', 'sleep']) {
    seeded(93, () => {
      const { run, combat } = sharedFight({ withReinforcement: false })
      combat.enemyStats.attack = 1
      // un tour complet, pour connaître l'ordre : le premier à jouer sera incapable d'agir au tour suivant
      engine.endPlayerTurn(run, 'p1')
      enemyPhase(run)
      const [first, second] = combat.order
      const sheet = combat.participants[0] === first ? combat : combat.allies[first]
      sheet.playerEffects.push({ id: 'ko', type: 'debuff', stat, value: 1, turns: 2 })
      // le monstre ne fait rien de son tour : un coup réveillerait le dormeur, et ce n'est pas ce qu'on regarde ici
      combat.enemyStats.ap = 0
      allEndTurn(run, combat)
      const turnBefore = combat.turn
      const logs = { [first]: run.players[first].eventLog.length, [second]: run.players[second].eventLog.length }
      const seq = combat.feedSeq ?? 0
      enemyPhase(run)
      assert.equal(combat.actor, 'player', `${stat} : c’est le tour des joueurs`)
      assert.equal(combat.turn, turnBefore + 1, 'un seul tour est passé')
      assert.equal(combat.turnOf, second, `${stat} : la main est déjà au suivant, sans attendre le chrono`)
      assert.equal(combat.party[first].ready, true, 'son tour est compté comme joué')
      assert.ok(!run.players[first].dead)
      assert.ok(run.players[first].eventLog.length > logs[first] && run.players[first].eventLog.some((line) => /Tu ne peux pas agir/.test(line)))
      assert.ok(run.players[second].eventLog.some((line) => /ne peut pas agir : la main passe/.test(line)), 'son allié le lit aussi')
      const skip = combat.feed.find((entry) => entry.seq > seq && entry.kind === 'skip')
      assert.deepEqual([skip?.side, skip?.pid], ['tick', first], 'le fil du combat le dit')
      // le suivant joue normalement, puis les ennemis : personne n'a rien attendu
      assert.ok(engine.combatViewOf(run, second).playerAp > 0)
      assert.equal(engine.playerNormalAttack(run, second).ok, true)
      endTurnOf(run, combat, second)
      assert.equal(combat.actor, 'enemy')
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
})

test('tous les joueurs incapables d’agir : le tour va droit aux ennemis, le combat ne se fige pas', () => {
  const { engine } = game
  seeded(94, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    combat.enemyStats.attack = 1
    engine.endPlayerTurn(run, 'p1')
    enemyPhase(run)
    for (const pid of combat.participants) {
      const sheet = combat.participants[0] === pid ? combat : combat.allies[pid]
      // deux tours : le premier s'use en finissant le tour en cours, le second les prend au tour suivant
      sheet.playerEffects.push({ id: `ko_${pid}`, type: 'debuff', stat: 'stun', value: 1, turns: 2 })
    }
    allEndTurn(run, combat)
    const turnBefore = combat.turn
    // la phase des ennemis, puis le tour des joueurs qui passe tout seul, puis de nouveau les ennemis
    engine.tickWorld(run, 1000)
    engine.tickWorld(run, 1000)
    assert.ok(run.combats.includes(combat))
    assert.equal(combat.actor, 'enemy', 'les deux joueurs ont passé : c’est déjà aux ennemis')
    assert.ok(combat.turn >= turnBefore + 2)
    // l'étourdissement est tombé : au tour suivant, chacun rejoue
    enemyPhase(run)
    assert.equal(combat.actor, 'player')
    assert.ok(engine.combatViewOf(run, combat.turnOf).playerAp > 0)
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
        giveHand(combat, 'p1')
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

test('le temps du joueur qui a la main se lit dans le combat, par pas de cinq secondes', () => {
  const { engine } = game
  seeded(96, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    engine.skipCombatIntro(run, 'p1')
    engine.tickWorld(run, 100)
    assert.equal(engine.combatViewOf(run, 'p2').phaseLeft, 45)
    for (let t = 0; t < 21; t += 1) engine.tickWorld(run, 1000)
    assert.equal(engine.combatViewOf(run, 'p2').phaseLeft, 25)
    allEndTurn(run, combat)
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
    // l'échange fait, chacun en est averti à l'écran : celui qui donne comme celui qui reçoit
    assert.deepEqual(ana.notices.map((notice) => [notice.kind, notice.text]), [['gift', 'Tu as donné 120 or à Bo.']])
    assert.deepEqual(bo.notices.map((notice) => [notice.kind, notice.text]), [['gift', 'Ana t’a donné 120 or.']])
    assert.ok(bo.notices[0].id > ana.notices[0].id, 'chaque avis a son numéro')
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { gold: 9999 }).ok, false, 'pas plus d’or qu’on n’en a')
    assert.equal(ana.notices.length, 1, 'un don refusé n’annonce rien')
    assert.equal(bo.notices.length, 1)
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
    // et les avis disent chaque don : l'objet, la pile entamée, les matériaux — les quatre derniers sont gardés
    assert.deepEqual(bo.notices.map((notice) => notice.text), ['Ana t’a donné Lame.', 'Ana t’a donné Potion x2.', 'Ana t’a donné Bois brut x3.', 'Ana t’a donné Bois brut x1.'])
    assert.equal(ana.notices.at(-1).text, 'Tu as donné Bois brut x1 à Bo.')
    assert.equal(ana.notices.length, 4)
    const ids = [...ana.notices, ...bo.notices].map((notice) => notice.id)
    assert.equal(new Set(ids).size, ids.length, 'des numéros tous différents')
    // une sauvegarde rechargée ne rejoue pas les avis d'avant
    assert.equal(engine.hydrateRun(saved(run)).players.p2.notices, undefined)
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

test('allié à terre : on fouille son sac et l’on y prend ce qu’on veut, pièce par pièce — ni son or, ni ce qu’il porte', async () => {
  const { engine } = game
  const net = await game.load('/src/net/coop.js')
  // (l'utilisateur, le 2026-12-21 : « que l'on puisse récupérer le butin de notre allié, et sans forcément
  // tout récupérer, on peut récupérer ce que l'on veut » — précisé : l'allié à terre)
  assert.ok(net.GUEST_ACTIONS.has('takeFromFallenAlly'), 'un invité fouille aussi')
  seeded(97, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const ana = run.players.p1
    const bo = run.players.p2
    ana.inventory.length = 0
    bo.inventory.length = 0
    bo.inventory.push({ id: 'epee', kind: 'equipment', slot: 'weapon', name: 'Lame', rarity: 'rare', weaponType: 'sword', attack: 9, defense: 0, value: 80 })
    bo.inventory.push({ id: 'potions', kind: 'consumable', name: 'Potion', effect: 'heal_50', rarity: 'common', quantity: 5, value: 20 })
    for (const key of Object.keys(bo.materials)) bo.materials[key] = 0
    Object.assign(bo.materials, { wood: 4, resurrection_stone: 1 })
    ana.materials.resurrection_stone = 0
    ana.materials.wood = 0
    bo.gold = 300
    const anaGold = ana.gold
    const fallenChoice = () => engine.nearbyInteractions(run, 'p1').find((choice) => choice.kind === 'fallen')
    bo.position = { x: ana.position.x, y: ana.position.y + 1 }

    // debout : son sac est à lui — on lui donne, on ne lui prend rien
    assert.deepEqual(engine.fallenAlliesInReach(run, 'p1'), [])
    assert.equal(fallenChoice(), undefined)
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p2', { itemId: 'epee' }).ok, false)
    assert.ok(bo.inventory.some((item) => item.id === 'epee'))

    // à terre, mais trop loin : rien
    bo.dead = true
    bo.hp = 0
    bo.position = { x: ana.position.x + 2, y: ana.position.y }
    assert.deepEqual(engine.fallenAlliesInReach(run, 'p1'), [])
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p2', { itemId: 'epee' }).ok, false)
    assert.equal(fallenChoice(), undefined)

    // contre son corps : son sac est proposé, à côté de « le relever »
    bo.position = { x: ana.position.x, y: ana.position.y + 1 }
    assert.deepEqual(engine.fallenAlliesInReach(run, 'p1').map((ally) => ally.id), ['p2'])
    assert.deepEqual(fallenChoice().entity, { x: bo.position.x, y: bo.position.y, id: 'p2', name: 'Bo' })
    assert.ok(engine.nearbyInteractions(run, 'p1').some((choice) => choice.kind === 'corpse' && choice.entity.id === 'p2'))
    assert.ok(!engine.nearbyInteractions(run, 'p1').some((choice) => choice.kind === 'ally'), 'on ne donne pas à un allié à terre')

    // on prend ce qu'on veut : deux potions sur cinq, trois bois sur quatre, et la lame reste
    const taken = engine.takeFromFallenAlly(run, 'p1', 'p2', { itemId: 'potions', quantity: 2 })
    assert.deepEqual(taken, { ok: true, taken: 'Potion x2' })
    assert.equal(bo.inventory.find((item) => item.id === 'potions').quantity, 3)
    assert.equal(ana.inventory.filter((item) => item.effect === 'heal_50').reduce((sum, item) => sum + item.quantity, 0), 2)
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p2', { material: 'wood', quantity: 3 }).ok, true)
    assert.deepEqual([bo.materials.wood, ana.materials.wood], [1, 3])
    assert.ok(bo.inventory.some((item) => item.id === 'epee'), 'ce qu’on n’a pas pris reste chez lui')
    // … les deux le lisent, dans leur journal et à l'écran
    assert.match(ana.eventLog[0], /Tu prends Bois brut x3 dans le sac de Bo\./)
    assert.match(bo.eventLog[0], /Ana prend Bois brut x3 dans ton sac\./)
    assert.deepEqual(ana.notices.map((notice) => [notice.kind, notice.text]), [['gift', 'Tu as pris Potion x2 dans le sac de Bo.'], ['gift', 'Tu as pris Bois brut x3 dans le sac de Bo.']])
    assert.deepEqual(bo.notices.map((notice) => notice.text), ['Ana a pris Potion x2 dans ton sac.', 'Ana a pris Bois brut x3 dans ton sac.'])

    // ni son or, ni ce qu'il porte, ni plus qu'il n'a, ni une clé piégée, ni rien du tout
    const worn = bo.equipment.weapon
    assert.ok(worn, 'Bo porte une arme')
    for (const what of [{ gold: 100 }, { itemId: worn.id }, { itemId: 'inconnu' }, { material: 'herb' }, { material: '__proto__', quantity: 1 }, {}, null, 'epee', 7]) {
      const refused = engine.takeFromFallenAlly(run, 'p1', 'p2', what)
      assert.equal(refused.ok, false, JSON.stringify(what))
      assert.ok(refused.reason)
    }
    assert.deepEqual([bo.gold, ana.gold, bo.equipment.weapon?.id], [300, anaGold, worn.id])
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p2', { material: 'wood', quantity: 50 }).ok, true, 'au plus ce qu’il a')
    assert.deepEqual([bo.materials.wood, ana.materials.wood], [0, 4])
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p1', { itemId: 'epee' }).ok, false, 'pas dans son propre sac')
    assert.equal(ana.notices.length, 3, 'un refus n’annonce rien')

    // en combat, à terre soi-même, ou l'allié encore pris dans un combat : pas de fouille
    const enemy = run.world.maps[ana.mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', enemy)
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p2', { itemId: 'epee' }).ok, false)
    run.combats.length = 0
    ana.dead = true
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p2', { itemId: 'epee' }).ok, false)
    ana.dead = false
    // un allié absent (déconnecté) : son sac ne se fouille pas
    bo.away = true
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p2', { itemId: 'epee' }).ok, false)
    bo.away = false

    // le cas qui compte : sa pierre de résurrection était dans son sac — on la prend, et on le relève avec
    assert.equal(engine.resurrectAlly(run, 'p1', 'p2').ok, false, 'sans pierre, on ne relève pas')
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p2', { material: 'resurrection_stone' }).ok, true)
    assert.deepEqual([bo.materials.resurrection_stone, ana.materials.resurrection_stone], [0, 1])
    // la partie enregistrée garde les deux sacs tels quels
    const kept = engine.hydrateRun(saved(run))
    assert.deepEqual(kept.players.p2.inventory.map((item) => [item.id, item.quantity ?? 1]), [['epee', 1], ['potions', 3]])
    assert.equal(engine.resurrectAlly(run, 'p1', 'p2').ok, true)
    assert.equal(bo.dead, false)
    // debout de nouveau : plus de fouille, et il garde ce qu'on lui a laissé
    assert.deepEqual(engine.fallenAlliesInReach(run, 'p1'), [])
    assert.equal(engine.takeFromFallenAlly(run, 'p1', 'p2', { itemId: 'epee' }).ok, false)
    assert.deepEqual(bo.inventory.map((item) => item.id), ['epee', 'potions'])

    // un sac vide : rien à fouiller, le choix n'est pas proposé
    bo.dead = true
    bo.inventory.length = 0
    assert.deepEqual(engine.fallenAlliesInReach(run, 'p1'), [])
    assert.equal(fallenChoice(), undefined)
    bo.dead = false
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

/** Ana et Bo sur la première carte, avec un joueur de dés posé là pour l'essai. */
function withChallenger() {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
  const mapId = data.MAP_ORDER[0]
  const state = run.world.maps[mapId]
  state.npcs = state.npcs.filter((entry) => entry.role !== 'challenger')
  const npc = { id: 'defi-essai', name: 'Joueur de dés', role: 'challenger', dialogue: 'Un lancer ?', completedBy: [], x: 1, y: 1 }
  state.npcs.push(npc)
  return { run, mapId, state, npc }
}

test('dés : chaque joueur joue une fois contre le même PNJ, sans le fermer aux autres', () => {
  const { engine } = game
  seeded(21, () => {
    const { run, mapId, npc } = withChallenger()
    const first = engine.performChallengeRoll(run, 'p1', npc.id)
    assert.equal(first.ok, true)
    assert.deepEqual(engine.npcStateFor(npc, 'p1'), { met: false, hintGiven: false, completed: true })
    assert.equal(engine.npcStateFor(npc, 'p2').completed, false, 'le défi reste ouvert à Bo')
    assert.equal(engine.performChallengeRoll(run, 'p1', npc.id).ok, false, 'pas deux fois pour Ana')
    const goldBo = run.players.p2.gold
    const second = engine.performChallengeRoll(run, 'p2', npc.id)
    assert.equal(second.ok, true, 'Bo joue à son tour')
    assert.equal(run.players.p2.gold, goldBo - second.penalty, 'sa mise ne touche que lui')
    assert.equal(engine.performChallengeRoll(run, 'p2', npc.id).ok, false)
    assert.deepEqual(npc.completedBy, ['p1', 'p2'])
    // un joueur arrivé plus tard a aussi sa partie
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    run.players.p3.mapId = mapId
    assert.equal(engine.npcStateFor(npc, 'p3').completed, false)
    assert.equal(engine.performChallengeRoll(run, 'p3', npc.id).ok, true)
    // la sauvegarde retient qui a joué
    const back = engine.hydrateRun(saved(run))
    const kept = back.world.maps[mapId].npcs.find((entry) => entry.id === npc.id)
    assert.deepEqual(kept.completedBy, ['p1', 'p2', 'p3'])
    assert.deepEqual(campaignProblems(engine, back), [])
  })
})

test('PNJ : le salut et l’indice sont notés pour le joueur qui les a reçus', () => {
  const { engine } = game
  seeded(22, () => {
    const { run, state } = withChallenger()
    const npc = state.npcs.find((entry) => entry.role === 'lore')
    assert.ok(npc, 'un PNJ à énigme sur la première carte')
    engine.markNpcMet(run, 'p1', npc.id)
    engine.markNpcMet(run, 'p1', npc.id)
    engine.markNpcHintGiven(run, 'p2', npc.id)
    assert.deepEqual(engine.npcStateFor(npc, 'p1'), { met: true, hintGiven: false, completed: false })
    assert.deepEqual(engine.npcStateFor(npc, 'p2'), { met: false, hintGiven: true, completed: false })
    assert.deepEqual(npc.metBy, ['p1'], 'noté une seule fois')
    assert.equal('met' in npc || 'hintGiven' in npc || 'completed' in npc, false, 'plus de marque commune')
    assert.deepEqual(engine.npcStateFor(null, 'p1'), { met: false, hintGiven: false, completed: false })
  })
})

test('énigme : une seule tentative pour tout le groupe — si l’un se trompe, personne ne peut retenter', () => {
  const { engine } = game
  seeded(23, () => {
    const { run, mapId, state } = withChallenger()
    const npc = state.npcs.find((entry) => entry.riddlePool?.length > 1)
    assert.ok(npc, 'un PNJ avec plusieurs énigmes')
    // à plusieurs, l'énigme est tirée dès l'arrivée : la copie d'un invité n'a pas à tirer la sienne
    const chosen = state.selectedRiddles[npc.id]
    assert.ok(chosen, 'énigme déjà tirée')
    const riddle = npc.riddlePool.find((entry) => entry.id === chosen)
    assert.equal(engine.getNpcRiddle(run, 'p1', npc.id).id, chosen)
    assert.equal(engine.getNpcRiddle(run, 'p2', npc.id).id, chosen, 'la même pour tous')
    riddle.reward = { ...(riddle.reward ?? {}), gold: 40, revealSecretPortal: true }
    state.secretPortalRevealed = false
    const wrong = riddle.options.find((option) => option.id !== riddle.correctOptionId).id

    // Ana se trompe : la tentative du groupe est perdue, pour elle comme pour Bo
    const goldBo = run.players.p2.gold
    assert.equal(engine.answerNpcRiddle(run, 'p1', npc.id, wrong).correct, false)
    for (const pid of ['p1', 'p2']) {
      const seen = engine.getNpcRiddle(run, pid, npc.id)
      assert.deepEqual([seen.locked, seen.failed, seen.solved, seen.answeredBy], [true, true, false, 'p1'], `${pid} voit l’énigme fermée`)
    }
    const retry = engine.answerNpcRiddle(run, 'p2', npc.id, riddle.correctOptionId)
    assert.equal(retry.ok, false, 'Bo ne peut pas retenter')
    assert.match(retry.reason, /Ana s’est trompé/)
    assert.equal(engine.answerNpcRiddle(run, 'p1', npc.id, riddle.correctOptionId).ok, false, 'Ana non plus')
    assert.equal(run.players.p2.gold, goldBo)
    assert.equal(state.secretPortalRevealed, false, 'le portail reste fermé')
    assert.deepEqual(state.failedRiddles, [`p1/${npc.id}:${chosen}`])
    assert.deepEqual(state.solvedRiddles, [])
    // Bo, qui n'a rien fait, en est averti : dans son journal et à l'écran
    assert.ok(run.players.p2.eventLog.some((line) => line.includes('Ana s’est trompé à l’énigme')))
    assert.equal(run.players.p2.notices.at(-1).text.includes('plus personne ne peut y répondre'), true)
    // un joueur arrivé plus tard n'a pas de seconde chance non plus
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    run.players.p3.mapId = mapId
    assert.equal(engine.getNpcRiddle(run, 'p3', npc.id).locked, true)
    assert.equal(engine.answerNpcRiddle(run, 'p3', npc.id, riddle.correctOptionId).ok, false)
    // la sauvegarde s'en souvient
    const back = engine.hydrateRun(saved(run))
    assert.equal(engine.getNpcRiddle(back, 'p2', npc.id).locked, true)
  })
})

test('énigme résolue par l’un : résolue pour tous, le portail s’ouvre une fois, la récompense va à celui qui a trouvé', () => {
  const { engine, data } = game
  seeded(26, () => {
    const { run, mapId, state } = withChallenger()
    const npc = state.npcs.find((entry) => entry.riddlePool?.length > 1)
    const riddle = npc.riddlePool.find((entry) => entry.id === state.selectedRiddles[npc.id])
    riddle.reward = { ...(riddle.reward ?? {}), gold: 40, revealSecretPortal: true }
    state.secretPortalRevealed = false
    const gold = { p1: run.players.p1.gold, p2: run.players.p2.gold }
    const solved = engine.answerNpcRiddle(run, 'p2', npc.id, riddle.correctOptionId)
    assert.equal(solved.correct, true)
    assert.equal(solved.portalOpened, true)
    assert.equal(run.players.p2.gold, gold.p2 + 40, 'la récompense est pour Bo')
    assert.equal(run.players.p1.gold, gold.p1)
    const target = state.secretPortal.targetMapId
    assert.match(target, /^secret_dungeon_gen_/)
    for (const pid of ['p1', 'p2']) {
      const seen = engine.getNpcRiddle(run, pid, npc.id)
      assert.deepEqual([seen.locked, seen.solved, seen.failed, seen.answeredBy], [true, true, false, 'p2'])
      assert.equal(engine.progressSummary(run, pid).maps.find((entry) => entry.mapId === mapId).solvedRiddles, 1)
    }
    // Ana ne peut pas y répondre à son tour : ni seconde récompense, ni second donjon
    const again = engine.answerNpcRiddle(run, 'p1', npc.id, riddle.correctOptionId)
    assert.equal(again.ok, false)
    assert.match(again.reason, /Bo a déjà résolu/)
    assert.equal(run.players.p1.gold, gold.p1)
    assert.equal(state.secretPortal.targetMapId, target)
    assert.equal(Object.keys(run.world.generatedMaps).length, 1)
    assert.ok(run.players.p1.eventLog.some((line) => line.includes('Bo a résolu l’énigme')))
    delete data.MAPS[target]
  })
})

test('à plusieurs, un monstre rapporte à chacun la moitié de son expérience ; seul, toute', () => {
  const { engine, data } = game
  seeded(27, () => {
    assert.equal(engine.GROUP_XP_SHARE, 0.5)
    const total = (player) => player.xp + player.level * 1e6
    // seul : toute l'expérience du monstre
    const solo = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const lone = solo.world.maps[data.MAP_ORDER[0]].enemies.find((enemy) => enemy.alive && !enemy.isBoss)
    const worth = data.ENEMY_TEMPLATES[lone.templateId].xpReward
    assert.ok(worth >= 10)
    slay(solo, 'p1', lone)
    assert.equal(solo.players.p1.pendingLootModal.xp, worth, 'en solo, rien ne change')
    // à deux, au même combat : la moitié chacun, et le bilan affiche ce qui est vraiment gagné
    const { run, combat, target } = sharedFight({ withReinforcement: false })
    const full = data.ENEMY_TEMPLATES[target.templateId].xpReward
    const before = { p1: total(run.players.p1), p2: total(run.players.p2) }
    for (let tries = 0; tries < 30 && run.combats.includes(combat); tries += 1) {
      if (combat.actor !== 'player') {
        enemyPhase(run)
        continue
      }
      combat.enemyHp = 1
      giveHand(combat, combat.turnOf)
      engine.playerNormalAttack(run, combat.turnOf)
    }
    assert.equal(target.alive, false)
    for (const pid of ['p1', 'p2']) {
      assert.equal(run.players[pid].pendingLootModal.xp, Math.floor(full / 2), `bilan de ${pid}`)
      assert.ok(total(run.players[pid]) > before[pid], `${pid} gagne quand même de l’expérience`)
    }
  })
})

test('départ en groupe : au campement tous ensemble, ou directement à la carte suivante', () => {
  const { engine, data } = game
  seeded(28, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    const first = data.MAP_ORDER[0]
    run.world.maps[first].bossDefeated = true
    // Ana propose le campement : Bo accepte, Cy reste
    toExit(run, 'p1')
    const offer = engine.proposeGroupTravel(run, 'p1', 'hub')
    assert.equal(offer.ok, true)
    assert.equal(offer.to, 'hub')
    assert.equal(run.travel.to, 'hub')
    assert.ok(run.players.p2.eventLog[0].includes('campement'))
    engine.answerGroupTravel(run, 'p2', true)
    assert.deepEqual([run.players.p1.phase, run.players.p2.phase], ['exploring', 'exploring'], 'on attend encore Cy')
    engine.answerGroupTravel(run, 'p3', false)
    assert.equal(run.travel, null)
    assert.deepEqual([run.players.p1.phase, run.players.p2.phase, run.players.p3.phase], ['hub', 'hub', 'exploring'])
    assert.deepEqual([run.players.p1.mapId, run.players.p2.mapId], [first, first], 'au campement, pas encore sur la carte suivante')
    assert.equal(engine.nextLevelInfo(run, 'p2').mapId, data.MAP_ORDER[1])
    // du campement, chacun repart quand il veut
    assert.equal(engine.startNextLevel(run, 'p2').mapId, data.MAP_ORDER[1])
    assert.equal(run.players.p1.phase, 'hub', 'Ana se prépare encore')
    assert.equal(engine.startNextLevel(run, 'p1').mapId, data.MAP_ORDER[1])
    // sur la carte suivante : départ direct, sans passer par le campement (et une destination inconnue vaut « directement »)
    run.world.maps[data.MAP_ORDER[1]].bossDefeated = true
    toExit(run, 'p1')
    assert.equal(engine.proposeGroupTravel(run, 'p1', 'ailleurs').to, 'next')
    engine.answerGroupTravel(run, 'p2', true)
    assert.deepEqual([run.players.p1.mapId, run.players.p2.mapId], [data.MAP_ORDER[2], data.MAP_ORDER[2]])
    assert.deepEqual([run.players.p1.phase, run.players.p2.phase], ['exploring', 'exploring'])
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('en solo, rien ne change : l’énigme est tirée à la première lecture, résolue une fois', () => {
  const { engine, data } = game
  seeded(24, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const state = run.world.maps[data.MAP_ORDER[0]]
    const npc = state.npcs.find((entry) => entry.riddlePool?.length > 1)
    assert.deepEqual(state.selectedRiddles, {}, 'pas de tirage à l’arrivée en solo')
    const riddle = engine.getNpcRiddle(run, 'p1', npc.id)
    assert.equal(state.selectedRiddles[npc.id], riddle.id)
    assert.equal(engine.answerNpcRiddle(run, 'p1', npc.id, riddle.correctOptionId).correct, true)
    assert.equal(engine.answerNpcRiddle(run, 'p1', npc.id, riddle.correctOptionId).ok, false)
    assert.deepEqual(state.solvedRiddles, [`p1/${npc.id}:${riddle.id}`])
    for (const id of Object.keys(run.world.generatedMaps ?? {})) delete data.MAPS[id]
  })
})

test('ancienne sauvegarde : ce qui était fait avec un PNJ l’est pour les personnages d’alors, pas pour un nouveau', () => {
  const { engine, data } = game
  // (la première graine, à partir de 25, dont la carte a un PNJ à énigmes)
  const loreOf = (state) => state.npcs.find((entry) => entry.riddlePool?.length > 1)
  let seed = 25
  while (seed < 80 && !seeded(seed, () => loreOf(withChallenger().state))) seed += 1
  seeded(seed, () => {
    const { run, mapId, state, npc } = withChallenger()
    const lore = loreOf(state)
    assert.ok(lore, 'un PNJ à énigmes sur la première carte')
    const riddleId = state.selectedRiddles[lore.id]
    // l'état tel qu'on l'écrivait avant : des marques communes sur le PNJ, des clés d'énigme sans joueur
    const old = saved(run)
    const oldState = old.world.maps[mapId]
    const oldNpc = oldState.npcs.find((entry) => entry.id === npc.id)
    delete oldNpc.completedBy
    oldNpc.completed = true
    oldNpc.met = true
    const oldLore = oldState.npcs.find((entry) => entry.id === lore.id)
    oldLore.met = true
    oldLore.hintGiven = false
    oldState.failedRiddles = [`${lore.id}:${riddleId}`]

    const back = engine.hydrateRun(old)
    const backState = back.world.maps[mapId]
    const backNpc = backState.npcs.find((entry) => entry.id === npc.id)
    assert.deepEqual(backNpc.completedBy, ['p1', 'p2'])
    assert.deepEqual(backNpc.metBy, ['p1', 'p2'])
    assert.equal('completed' in backNpc || 'met' in backNpc, false)
    const backLore = backState.npcs.find((entry) => entry.id === lore.id)
    assert.deepEqual(engine.npcStateFor(backLore, 'p2'), { met: true, hintGiven: false, completed: false })
    assert.equal('hintGiven' in backLore, false)
    assert.deepEqual(backState.failedRiddles, [`p1/${lore.id}:${riddleId}`, `p2/${lore.id}:${riddleId}`])
    assert.equal(engine.performChallengeRoll(back, 'p2', npc.id).ok, false, 'ce qui était joué le reste')
    assert.equal(engine.getNpcRiddle(back, 'p1', lore.id).locked, true)
    // recharger deux fois ne change plus rien
    assert.deepEqual(saved(engine.hydrateRun(saved(back))).world.maps[mapId].npcs, saved(back).world.maps[mapId].npcs)
    // un nouveau venu a sa chance
    engine.addPlayer(back, { name: 'Cy', classId: 'archer' })
    back.players.p3.mapId = mapId
    assert.equal(engine.performChallengeRoll(back, 'p3', npc.id).ok, true)
    // l'énigme, elle, n'a qu'une tentative pour tout le groupe : ratée avant, elle le reste pour lui aussi
    assert.equal(engine.getNpcRiddle(back, 'p3', lore.id).locked, true)
    assert.deepEqual(campaignProblems(engine, back), [])
  })
})

test('le fil du combat dit qui agit, sur qui, et ce que chacun y perd ou y gagne', () => {
  const { engine } = game
  seeded(31, () => {
    const { run, combat, target, second } = sharedFight()
    assert.deepEqual(combat.feed ?? [], [], 'rien avant la première action')
    // Ana frappe sa cible
    const hpBefore = engine.combatViewOf(run, 'p1').enemyHp
    assert.equal(engine.playerNormalAttack(run, 'p1').ok, true)
    const first = combat.feed.at(-1)
    assert.equal(first.side, 'player')
    assert.equal(first.kind, 'attack')
    assert.equal(first.pid, 'p1')
    assert.deepEqual(first.foe, { id: target.id, name: engine.combatViewOf(run, 'p1').enemyName })
    const lost = hpBefore - engine.combatViewOf(run, 'p1').enemyHp
    assert.deepEqual(first.effects, lost ? [{ on: 'foe', id: target.id, name: first.foe.name, delta: -lost }] : [])
    // Bo vise l'autre monstre et, quand la main lui arrive, lance un sort : sa ligne porte son nom et sa cible
    engine.endPlayerTurn(run, 'p1')
    enemyPhase(run)
    engine.selectCombatTarget(run, 'p2', second.id)
    const skill = engine.unlockedSkills(run, 'p2')[0]
    giveHand(combat, 'p2')
    assert.equal(engine.playerUseSkill(run, 'p2', skill.id).ok, true)
    const cast = combat.feed.at(-1)
    assert.deepEqual([cast.side, cast.kind, cast.pid, cast.foe.id, cast.label], ['player', 'skill', 'p2', second.id, skill.name])
    // la phase des ennemis : chaque ennemi dit qui il vise, et ce que sa victime perd
    const seqBefore = combat.feedSeq
    const hp = { p1: run.players.p1.hp, p2: run.players.p2.hp }
    combat.party.p1.ready = false
    allEndTurn(run, combat)
    enemyPhase(run)
    const enemyLines = combat.feed.filter((entry) => entry.seq > seqBefore && entry.side === 'enemy')
    assert.ok(enemyLines.length >= 2, 'chaque ennemi a agi')
    assert.deepEqual([...new Set(enemyLines.map((entry) => entry.foe.id))].sort(), [target.id, second.id].sort())
    for (const entry of enemyLines) {
      assert.ok(['p1', 'p2'].includes(entry.pid), 'la victime est un joueur du combat')
      for (const effect of entry.effects.filter((effect) => effect.on === 'member')) assert.ok(effect.delta !== 0)
    }
    const lostByFeed = (pid) => combat.feed.filter((entry) => entry.seq > seqBefore).flatMap((entry) => entry.effects).filter((effect) => effect.on === 'member' && effect.id === pid).reduce((sum, effect) => sum + effect.delta, 0)
    assert.equal(lostByFeed('p1'), run.players.p1.hp - hp.p1, 'le fil explique toute la vie perdue par Ana')
    assert.equal(lostByFeed('p2'), run.players.p2.hp - hp.p2, 'et par Bo')
    assert.deepEqual(combat.feed.map((entry) => entry.seq), [...combat.feed.map((entry) => entry.seq)].sort((a, b) => a - b))
    // le fil reste court, et voyage tel quel dans la vue de chacun
    for (let i = 0; i < 12; i += 1) {
      if (!run.combats.includes(combat)) break
      allEndTurn(run, combat)
      enemyPhase(run)
    }
    assert.ok((combat.feed ?? []).length <= 12)
    if (run.combats.includes(combat)) assert.deepEqual(engine.combatViewOf(run, 'p2').feed, combat.feed)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('un duel n’a pas de fil : le solo garde exactement son état', () => {
  const { engine, data } = game
  seeded(32, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const state = run.world.maps[data.MAP_ORDER[0]]
    const enemy = state.enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', enemy)
    const combat = engine.combatOf(run, 'p1')
    combat.actor = 'player'
    combat.playerAp = engine.derivedStats(run, 'p1').ap
    engine.playerNormalAttack(run, 'p1')
    assert.equal('feed' in combat || 'feedSeq' in combat, false)
  })
})

/** Fait tomber `enemy` sous les coups de `pid` : un vrai combat, ramené à son dernier coup. */
function slay(run, pid, enemy) {
  const { engine } = game
  const me = run.players[pid]
  me.position = { x: enemy.x, y: enemy.y }
  engine.syncVitals(run, pid, true)
  engine.startCombat(run, pid, enemy)
  const combat = engine.combatOf(run, pid)
  for (let guard = 0; guard < 200 && run.combats.includes(combat) && !run.gameOver; guard += 1) {
    if (combat.actor !== 'player') {
      engine.tickWorld(run, 1000)
      continue
    }
    engine.syncVitals(run, pid, true)
    if (engine.combatViewOf(run, pid).enemyRefId === enemy.id) {
      if (combat.enemyRefId === enemy.id) combat.enemyHp = 1
      else combat.reinforcements.find((foe) => foe.enemyRefId === enemy.id).enemyHp = 1
    }
    const turn = combat.turnOf ?? pid
    if (turn !== pid || !engine.playerNormalAttack(run, pid).ok) engine.endPlayerTurn(run, turn)
  }
  assert.equal(enemy.alive, false, 'le monstre est tombé')
}

test('niveau nettoyé : annoncé une fois, quand le dernier monstre de la carte tombe (en solo aussi)', () => {
  const { engine, data } = game
  seeded(41, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const mapId = data.MAP_ORDER[0]
    const state = run.world.maps[mapId]
    const alive = () => state.enemies.filter((enemy) => enemy.alive)
    assert.ok(alive().length >= 2)
    assert.equal(engine.remainingEnemies(run, mapId), alive().length)
    // tous sauf deux sont écartés ; l'avant-dernier tombe : rien n'est annoncé
    const [first, last] = alive()
    for (const enemy of alive()) if (enemy !== first && enemy !== last) enemy.alive = false
    slay(run, 'p1', first)
    assert.equal(state.cleared, undefined, 'il reste un monstre')
    assert.equal(run.players.p1.eventLog.some((line) => line.includes('est nettoyée')), false)
    assert.equal(engine.remainingEnemies(run, mapId), 1)
    // le dernier tombe : la carte est nettoyée, c'est dit une fois dans le journal
    slay(run, 'p1', last)
    assert.equal(state.cleared, true)
    assert.equal(engine.remainingEnemies(run, mapId), 0)
    assert.equal(run.players.p1.eventLog.filter((line) => line.includes('est nettoyée')).length, 1)
    // la sauvegarde s'en souvient
    assert.equal(engine.hydrateRun(saved(run)).world.maps[mapId].cleared, true)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('niveau nettoyé à plusieurs : la partie cachée de la carte et les monstres ajoutés pour le groupe comptent', () => {
  const { engine, data } = game
  seeded(42, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    const mapId = data.MAP_ORDER[0]
    const state = run.world.maps[mapId]
    const map = engine.mapOf(run, mapId)
    assert.equal(map.width, 48, 'à trois : une carte en trois parties')
    const part = map.viewWidth
    const near = state.enemies.filter((enemy) => enemy.alive && enemy.x < part)
    const far = state.enemies.filter((enemy) => enemy.alive && enemy.x >= part)
    assert.ok(near.length && far.length, 'des monstres dans chaque partie')
    assert.ok(state.enemies.some((enemy) => enemy.x >= part * 2), 'des monstres dans la troisième partie, pour le troisième joueur')
    // Cy est parti au campement, Bo sur une autre carte : seule Ana est là pour l'annonce
    run.players.p3.phase = 'hub'
    engine.navigateToMap(run, 'p2', data.MAP_ORDER[1])
    // toute la première partie est nettoyée, sauf le boss s'il y est : la carte ne l'est pas
    const keep = far[0]
    for (const enemy of state.enemies) if (enemy.alive && enemy !== keep && enemy !== near[0]) enemy.alive = false
    slay(run, 'p1', near[0])
    assert.equal(state.cleared, undefined, 'un monstre reste dans la partie qu’on ne voit pas')
    assert.equal(engine.remainingEnemies(run, mapId), 1)
    slay(run, 'p1', keep)
    assert.equal(state.cleared, true)
    const told = (pid) => run.players[pid].eventLog.filter((line) => line.includes('est nettoyée')).length
    assert.deepEqual([told('p1'), told('p2'), told('p3')], [1, 0, 0], 'dit aux joueurs présents sur la carte, pas aux autres')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('salon : on arrive sur la carte de l’hôte, à l’autre bout, pas à côté de lui', () => {
  const { engine, data } = game
  for (const seed of [53, 54, 55]) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      // l'hôte a avancé seul : c'est sur sa carte qu'on arrive, pas sur la première
      engine.navigateToMap(run, 'p1', data.MAP_ORDER[1])
      const host = run.players.p1
      const mapId = host.mapId
      const ally = engine.addPlayer(run, { name: 'Bo', classId: 'mage', join: 'p1' })
      const state = run.world.maps[mapId]
      assert.equal(ally.mapId, mapId, 'sur la carte de l’hôte')
      assert.equal(ally.mapIndex, host.mapIndex)
      const far = farness(game, run, mapId, host.position, ally.position)
      assert.ok(far.steps > 0, 'une case qu’on rejoint à pied depuis l’hôte')
      assert.ok(far.share >= 0.8, `à l’autre bout : ${far.steps} pas sur ${far.longest} possibles (graine ${seed})`)
      assert.ok(far.steps >= 12, `loin de l’hôte : ${far.steps} pas`)
      // on ne commence ni sur un monstre ni contre lui : pas de combat au premier pas
      const touching = state.enemies.some((enemy) => enemy.alive && steps(enemy, ally.position) <= 1)
      assert.equal(touching, false, 'pas au contact d’un monstre')
      const at = (entity) => entity && entity.x === ally.position.x && entity.y === ally.position.y
      assert.equal([...(state.npcs ?? []), ...(state.chests ?? []), ...(state.resources ?? []), ...(state.traps ?? [])].some(at), false)
      assert.equal([state.exit, state.secretPortal, state.backPortal, state.campPortal].some(at), false, 'pas sur un portail')

      // un troisième arrive : loin des deux premiers, pas dans les pieds de l'un d'eux
      const third = engine.addPlayer(run, { name: 'Cy', classId: 'archer', join: 'p1' })
      assert.equal(third.mapId, mapId)
      for (const other of [host, ally]) {
        const gap = walkSteps(game, run, mapId, other.position).get(`${third.position.x},${third.position.y}`)
        assert.ok(gap >= 6, `le troisième est à ${gap} pas de ${other.name}`)
      }
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
})

test('salon : revenir dans la partie repose à l’autre bout, même si l’on était resté contre l’hôte', () => {
  const { engine, data } = game
  seeded(56, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const host = run.players.p1
    const mapId = data.MAP_ORDER[0]
    const ally = engine.addPlayer(run, { name: 'Bo', classId: 'mage', join: 'p1' })
    const map = engine.mapOf(run, mapId)
    const state = run.world.maps[mapId]
    // resté à l'autre bout, il part et revient : sa propre place d'avant ne le repousse pas au milieu
    engine.setPlayerPresence(run, ally.id, false)
    engine.setPlayerPresence(run, ally.id, true, { join: 'p1' })
    const back = farness(game, run, mapId, host.position, ally.position)
    assert.ok(back.share >= 0.8, `revenu à l’autre bout : ${back.steps} pas sur ${back.longest}`)
    // Bo vient se coller à Ana, puis quitte la partie
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: host.position.x + dx, y: host.position.y + dy }))
      .find((cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles))
    assert.ok(beside, 'une case libre contre l’hôte')
    ally.position = { ...beside }
    engine.setPlayerPresence(run, ally.id, false)
    // il revient par le salon : sa place d'avant, contre l'hôte, ne compte pas
    engine.setPlayerPresence(run, ally.id, true, { join: 'p1' })
    const far = farness(game, run, mapId, host.position, ally.position)
    assert.ok(far.share >= 0.8, `à l’autre bout : ${far.steps} pas sur ${far.longest}`)

    // sans `join` (le lien a sauté puis est revenu tout seul), il reste où il était
    const where = { ...ally.position }
    engine.setPlayerPresence(run, ally.id, false)
    engine.setPlayerPresence(run, ally.id, true)
    assert.deepEqual(ally.position, where)

    // à terre, son corps est posé tout près de l'hôte : c'est là qu'on peut le relever
    ally.dead = true
    ally.hp = 0
    engine.setPlayerPresence(run, ally.id, false)
    engine.setPlayerPresence(run, ally.id, true, { join: 'p1' })
    assert.ok(steps(ally.position, host.position) >= 1 && steps(ally.position, host.position) <= 4, 'le corps est près de l’hôte')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('à plusieurs, les énigmes d’une carte sont tirées dès qu’un joueur y arrive', () => {
  const { engine, data } = game
  seeded(51, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    // une autre carte, avec un PNJ à plusieurs énigmes (on l'y pose s'il n'est pas sorti au tirage)
    const mapId = data.MAP_ORDER.slice(1).find((id) => (data.MAPS[id].npcs ?? []).some((npc) => npc.riddlePool?.length > 1))
    assert.ok(mapId, 'une carte suivante avec un PNJ à énigmes')
    assert.equal(run.world.maps[mapId], undefined)
    engine.navigateToMap(run, 'p2', mapId)
    const state = run.world.maps[mapId]
    const model = data.MAPS[mapId].npcs.find((npc) => npc.riddlePool?.length > 1)
    if (!state.npcs.some((npc) => npc.id === model.id)) state.npcs.push({ ...model })
    // plus personne sur la carte, rien de tiré : c'est la prochaine arrivée qui tire
    engine.navigateToMap(run, 'p2', data.MAP_ORDER[0])
    state.selectedRiddles = {}
    engine.navigateToMap(run, 'p2', mapId)
    const tellers = state.npcs.filter((npc) => npc.riddlePool?.length > 1)
    assert.ok(tellers.length > 0)
    for (const npc of tellers) {
      assert.ok(npc.riddlePool.some((riddle) => riddle.id === state.selectedRiddles[npc.id]), `énigme de ${npc.name} déjà tirée`)
      // la lire ne change plus rien : la copie d'un invité verra la même
      const before = JSON.stringify(state.selectedRiddles)
      assert.equal(engine.getNpcRiddle(run, 'p2', npc.id).id, state.selectedRiddles[npc.id])
      assert.equal(JSON.stringify(state.selectedRiddles), before)
    }
  })
})

test('salon : entouré de monstres, l’hôte reçoit son allié sur une case libre, jamais sur un monstre', () => {
  const { engine, data } = game
  seeded(52, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const mapId = data.MAP_ORDER[0]
    const state = run.world.maps[mapId]
    const map = engine.mapOf(run, mapId)
    const host = run.players.p1
    const walk = (x, y) => data.mapIsWalkable(map, x, y, state.tiles)
    // une case de la carte dont les quatre voisines se marchent : on y pose l'hôte, un monstre sur chacune
    const basics = state.enemies.filter((enemy) => enemy.alive && !enemy.isBoss)
    let spot = null
    for (let y = 1; y < map.height - 1 && !spot; y += 1) {
      for (let x = 1; x < map.width - 1 && !spot; x += 1) {
        if (walk(x, y) && walk(x + 1, y) && walk(x - 1, y) && walk(x, y + 1) && walk(x, y - 1)) spot = { x, y }
      }
    }
    assert.ok(spot, 'une case ouverte des quatre côtés')
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: spot.x + dx, y: spot.y + dy }))
    assert.ok(basics.length >= 2)
    host.position = { ...spot }
    for (const enemy of state.enemies) if (enemy.alive) { enemy.x = -40; enemy.y = -40 }
    around.slice(0, basics.length).forEach((cell, index) => { basics[index].x = cell.x; basics[index].y = cell.y })
    const occupied = new Set(state.enemies.filter((enemy) => enemy.alive).map((enemy) => `${enemy.x},${enemy.y}`))
    for (const classId of ['mage', 'archer', 'druid']) {
      const ally = engine.addPlayer(run, { name: classId, classId, join: 'p1' })
      assert.equal(ally.mapId, mapId)
      assert.ok(walk(ally.position.x, ally.position.y))
      assert.equal(occupied.has(`${ally.position.x},${ally.position.y}`), false, `${classId} n’est pas posé sur un monstre`)
      assert.notDeepEqual(ally.position, host.position)
      const others = run.playerOrder.filter((pid) => pid !== ally.id).map((pid) => run.players[pid].position)
      assert.equal(others.some((cell) => cell.x === ally.position.x && cell.y === ally.position.y), false, 'ni sur un autre joueur')
    }
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

/*
 * ── Soins et provocation (2026-12-16) ────────────────────────────────────────────────────────────────
 * Le soin du guérisseur se recharge un tour ; le guerrier provoque les ennemis ; le druide et le barde
 * soignent l'allié de leur choix.
 */

/** `classes[0]` (Ana) et, s'il y en a un, `classes[1]` (Bo) face au même ennemi de la première carte ; Ana a la main. */
function duoFight(classes, { level = 1 } = {}) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: classes[0], difficulty: 'normal' })
  if (classes[1]) engine.addPlayer(run, { name: 'Bo', classId: classes[1] })
  const mapId = data.MAP_ORDER[0]
  const state = run.world.maps[mapId]
  const map = engine.mapOf(run, mapId)
  const free = (enemy) => [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: enemy.x + dx, y: enemy.y + dy }))
    .filter((cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles) && !engine.enemyAtPosition(run, cell.x, cell.y, mapId))
  const target = state.enemies.find((enemy) => enemy.alive && !enemy.isBoss && free(enemy).length >= 2)
  assert.ok(target, 'un ennemi avec de la place autour de lui')
  const cells = free(target)
  for (const other of state.enemies) if (other !== target) Object.assign(other, { x: -50, y: -50 })
  run.playerOrder.forEach((pid, index) => {
    run.players[pid].level = level
    run.players[pid].position = cells[index]
    engine.syncVitals(run, pid, true)
  })
  for (const pid of run.playerOrder) engine.startCombat(run, pid, target)
  const combat = engine.combatOf(run, 'p1')
  if (classes[1]) giveHand(combat, 'p1')
  else Object.assign(combat, { actor: 'player', playerAp: 6 })
  return { run, combat, target, ana: run.players.p1, bo: run.players.p2 }
}

/** Les coups portés par les ennemis depuis le rang `seq` du fil du combat. */
const enemyLinesSince = (combat, seq) => (combat.feed ?? []).filter((entry) => entry.seq > seq && entry.side === 'enemy')

test('guérisseur — Main secourable : un tour de recharge, qu’aucune réduction n’abrège', () => {
  const { engine, data } = game
  // (l'utilisateur, le 2026-12-16 : « pour le heal du guérisseur mettre un tour de recharge »)
  const mend = data.CLASS_DEFINITIONS.find((entry) => entry.id === 'healer').skills.find((skill) => skill.id === 'healer_mend')
  assert.deepEqual([mend.cooldown, mend.minCooldown], [2, 2])
  assert.match(mend.description, /un tour sur deux/)
  seeded(41, () => {
    const { run, combat, ana } = duoFight(['healer'])
    const stats = engine.derivedStats(run, 'p1')
    // un adversaire qui ne fait rien, pour compter les tours
    const calm = () => { combat.enemyStats = { ...combat.enemyStats, attack: 0 }; combat.enemyHp = combat.enemyStats.maxHp; combat.bonusTurnUsed = true }
    const cast = () => {
      Object.assign(ana, { hp: 1, mana: stats.maxMana })
      combat.playerAp = 6
      return engine.playerUseSkill(run, 'p1', 'healer_mend')
    }
    const nextTurn = () => {
      calm()
      // (il ne tombe pas entre deux tours : même inoffensif, un coup enlève au moins un point de vie)
      ana.hp = stats.maxHp
      engine.endPlayerTurn(run, 'p1')
      for (let guard = 0; guard < 6 && engine.combatOf(run, 'p1')?.actor === 'enemy'; guard += 1) { calm(); engine.runEnemyTurn(run, 'p1') }
      assert.equal(engine.combatOf(run, 'p1')?.actor, 'player')
    }
    calm()
    assert.equal(cast().ok, true)
    assert.ok(ana.hp > 1, 'le soin a porté')
    assert.equal(combat.playerCooldowns.healer_mend, 2)
    // le même tour : pas un second soin
    const twice = cast()
    assert.deepEqual([twice.ok, ana.hp], [false, 1])
    // le tour suivant : il se recharge encore
    nextTurn()
    assert.equal(cast().ok, false, 'le tour d’après, il se recharge')
    assert.equal(ana.hp, 1)
    // le tour d'après : il est revenu
    nextTurn()
    assert.equal(cast().ok, true, 'un tour sur deux')
    assert.ok(ana.hp > 1)

    // la réduction de recharge la plus forte (45 %) ne le rend pas utilisable à chaque tour
    ana.equipment.weapon.bonusStats = { ...(ana.equipment.weapon.bonusStats ?? {}), cooldownReductionPercent: 0.45 }
    assert.equal(engine.derivedStats(run, 'p1').cooldownReductionPercent, 0.45)
    nextTurn()
    nextTurn()
    assert.equal(cast().ok, true)
    assert.equal(combat.playerCooldowns.healer_mend, 2, 'toujours un tour de recharge')
    nextTurn()
    assert.equal(cast().ok, false)
    // (une autre compétence, elle, profite bien de la réduction : la règle ne vaut que pour ce soin)
    const other = data.CLASS_DEFINITIONS.find((entry) => entry.id === 'healer').skills.find((skill) => skill.cooldown >= 2 && !skill.minCooldown)
    if (other) assert.ok(Math.floor(other.cooldown * 0.55) < other.cooldown)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
  // à plusieurs, le soin sur l'allié le plus blessé suit la même règle
  seeded(42, () => {
    const { run, combat, ana, bo } = duoFight(['warrior', 'healer'])
    giveHand(combat, 'p2')
    ana.hp = 5
    assert.equal(engine.playerUseSkill(run, 'p2', 'healer_mend').ok, true)
    assert.ok(ana.hp > 5)
    ana.hp = 5
    bo.mana = engine.derivedStats(run, 'p2').maxMana
    giveHand(combat, 'p2')
    assert.equal(engine.playerUseSkill(run, 'p2', 'healer_mend').ok, false, 'pas deux fois dans le même tour')
    assert.equal(ana.hp, 5)
  })
})

test('guerrier — Provocation : pendant deux phases, tous les ennemis ne visent que lui ; elle remplace le Cri de ralliement', () => {
  const { engine, data } = game
  // (l'utilisateur, le 2026-12-16 : « remplacer sa compétence permettant d'augmenter son attaque par une qui
  // permet de prendre l'agro sur les monstres »)
  const skills = data.CLASS_DEFINITIONS.find((entry) => entry.id === 'warrior').skills
  assert.deepEqual(skills.map((skill) => skill.id), ['warrior_slash', 'warrior_bulwark', 'warrior_charge', 'warrior_taunt'])
  const taunt = skills.at(-1)
  assert.deepEqual([taunt.name, taunt.effect, taunt.unlockLevel, taunt.tauntTurns, taunt.apCost, taunt.manaCost, taunt.cooldown], ['Provocation', 'taunt', 7, 2, 3, 14, 3])
  assert.ok(!skills.some((skill) => skill.buffType === 'attackPercent'), 'plus de bonus d’attaque')

  let hitsOnBoAfter = 0
  let phasesAfter = 0
  for (let seed = 500; seed < 530; seed += 1) {
    seeded(seed, () => {
      const { run, combat, ana, bo } = duoFight(['warrior', 'mage'], { level: 7 })
      // personne ne tombe ; Bo est de loin le plus menaçant : sans provocation, c'est lui qu'on viserait
      const sturdy = () => { for (const player of [ana, bo]) player.hp = 9999 }
      sturdy()
      combat.party.p1.threat = 0
      combat.party.p2.threat = 5000
      const mana = ana.mana
      const used = engine.playerUseSkill(run, 'p1', 'warrior_taunt')
      assert.equal(used.ok, true, used.reason)
      assert.deepEqual(combat.taunt, { pid: 'p1', phases: 2 })
      assert.equal(ana.mana, mana - 14)
      const anaEffects = () => (combat.participants[0] === 'p1' ? combat.playerEffects : combat.allies.p1.playerEffects)
      assert.ok(anaEffects().some((effect) => effect.stat === 'defensePercent' && effect.value === 0.2), '+20 % de défense')
      assert.ok(ana.eventLog.some((line) => /n’ont plus d’yeux que pour Ana pendant 2 tours/.test(line)))
      // les deux phases suivantes des ennemis : chaque coup est pour Ana, et aucun ne se détourne
      for (const left of [1, 0]) {
        const seq = combat.feedSeq ?? 0
        allEndTurn(run, combat)
        assert.ok(anaEffects().some((effect) => effect.stat === 'defensePercent'), 'la défense tient pendant la phase des ennemis')
        enemyPhase(run)
        sturdy()
        const lines = enemyLinesSince(combat, seq)
        assert.ok(lines.length >= 1, 'les ennemis ont agi')
        assert.ok(lines.every((entry) => entry.pid === 'p1'), `graine ${seed} : tous les coups sont pour Ana (${lines.map((entry) => entry.pid)})`)
        assert.equal(combat.taunt?.phases ?? 0, left)
      }
      assert.equal(combat.taunt, undefined, 'elle s’éteint après deux phases')
      assert.ok(![...ana.eventLog, ...bo.eventLog].some((line) => /se tourne vers/.test(line)), 'aucun ennemi ne s’est détourné')
      // ensuite, les ennemis reviennent au plus menaçant
      combat.party.p1.threat = 0
      combat.party.p2.threat = 5000
      const seq = combat.feedSeq ?? 0
      allEndTurn(run, combat)
      enemyPhase(run)
      const later = enemyLinesSince(combat, seq)
      if (later.length) phasesAfter += 1
      if (later.some((entry) => entry.pid === 'p2')) hitsOnBoAfter += 1
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.ok(phasesAfter >= 20 && hitsOnBoAfter > phasesAfter * 0.5, `la provocation finie, Bo (le plus menaçant) est visé de nouveau : ${hitsOnBoAfter} phases sur ${phasesAfter}`)

  seeded(531, () => {
    // le guerrier tombe : la provocation tombe avec lui
    const { run, combat, ana, bo } = duoFight(['warrior', 'mage'], { level: 7 })
    bo.hp = 9999
    assert.equal(engine.playerUseSkill(run, 'p1', 'warrior_taunt').ok, true)
    endTurnOf(run, combat, 'p1')
    assert.equal(combat.turnOf, 'p2', 'la main est à Bo')
    Object.assign(ana, { hp: 0, dead: true })
    combat.party.p1.down = true
    const seq = combat.feedSeq ?? 0
    allEndTurn(run, combat)
    enemyPhase(run)
    const lines = enemyLinesSince(combat, seq)
    assert.ok(lines.length >= 1 && lines.every((entry) => entry.pid === 'p2'), 'seul Bo, debout, est visé')
    assert.equal(combat.taunt, undefined)
    // une partie enregistrée en pleine provocation la garde
    const again = duoFight(['warrior', 'mage'], { level: 7 })
    engine.playerUseSkill(again.run, 'p1', 'warrior_taunt')
    assert.deepEqual(engine.hydrateRun(saved(again.run)).combats[0].taunt, { pid: 'p1', phases: 2 })
    // avant le niveau 7, elle n'est pas apprise
    const young = duoFight(['warrior', 'mage'], { level: 6 })
    assert.equal(engine.playerUseSkill(young.run, 'p1', 'warrior_taunt').ok, false)
  })

  seeded(532, () => {
    // seul face à un ennemi, il n'y a personne à protéger : reste la défense
    const { run, combat } = duoFight(['warrior'], { level: 7 })
    assert.equal(engine.playerUseSkill(run, 'p1', 'warrior_taunt').ok, true)
    assert.equal(combat.taunt, undefined)
    assert.ok(combat.playerEffects.some((effect) => effect.stat === 'defensePercent' && effect.value === 0.2))
    assert.equal(combat.playerCooldowns.warrior_taunt, 3)
    assert.equal(combat.playerAp, 3)
  })
})

test('druide et barde — leurs soins vont à l’allié qu’ils choisissent ; le guérisseur garde le plus blessé', async () => {
  const { engine, data } = game
  // (l'utilisateur, le 2026-12-16 : « que le druide et le barde puissent soigner les alliés (au choix) en cliquant
  // sur l'un d'entre eux »)
  const net = await game.load('/src/net/coop.js')
  assert.ok(net.GUEST_ACTIONS.has('selectHealTarget'), 'un invité peut choisir qui il soigne')
  const choosers = data.CLASS_DEFINITIONS.flatMap((cls) => cls.skills.filter((skill) => skill.allyChoice).map((skill) => `${cls.id}:${skill.id}`))
  assert.deepEqual(choosers, ['druid:druid_regrowth', 'bard:bard_harmony'])

  seeded(77, () => {
    const { run, combat, ana, bo } = duoFight(['druid', 'warrior'], { level: 3 })
    const max = { p1: engine.derivedStats(run, 'p1').maxHp, p2: engine.derivedStats(run, 'p2').maxHp }
    const ready = () => {
      giveHand(combat, 'p1')
      combat.playerCooldowns = {}
      ana.mana = engine.derivedStats(run, 'p1').maxMana
      Object.assign(ana, { hp: Math.floor(max.p1 / 3) })
      Object.assign(bo, { hp: Math.floor(max.p2 / 3) })
    }
    // sans rien choisir : le soin va au druide lui-même, comme avant
    ready()
    assert.equal(engine.healTargetOf(run, 'p1'), 'p1')
    assert.equal(engine.playerUseSkill(run, 'p1', 'druid_regrowth').ok, true)
    assert.ok(ana.hp > Math.floor(max.p1 / 3))
    assert.equal(bo.hp, Math.floor(max.p2 / 3))

    // elle choisit Bo : le soin va à lui, pas à elle
    assert.deepEqual(engine.selectHealTarget(run, 'p1', 'p2'), { ok: true, heal: 'p2' })
    assert.equal(engine.healTargetOf(run, 'p1'), 'p2')
    assert.equal(engine.combatViewOf(run, 'p1').party.p1.heal, 'p2', 'l’écran sait qui est choisi')
    ready()
    const threat = combat.party.p1.threat
    const seq = combat.feedSeq ?? 0
    assert.equal(engine.playerUseSkill(run, 'p1', 'druid_regrowth').ok, true)
    const healed = bo.hp - Math.floor(max.p2 / 3)
    assert.ok(healed > 0, 'Bo est soigné')
    assert.equal(ana.hp, Math.floor(max.p1 / 3), 'pas elle')
    assert.equal(combat.party.p1.threat, threat + healed * 0.5, 'soigner un allié attire l’attention')
    const line = (combat.feed ?? []).find((entry) => entry.seq > seq && entry.side === 'player' && entry.pid === 'p1')
    assert.ok(line.effects.some((effect) => effect.on === 'member' && effect.id === 'p2' && effect.delta === healed), 'le fil du combat dit qui a été soigné')
    assert.ok(bo.eventLog.some((line) => /Bo récupère/.test(line)))
    // jamais plus que ce qui lui manque
    ready()
    bo.hp = max.p2 - 3
    engine.playerUseSkill(run, 'p1', 'druid_regrowth')
    assert.equal(bo.hp, max.p2)
    // le choix tient d'un tour à l'autre, et se retrouve dans une partie enregistrée
    assert.equal(engine.hydrateRun(saved(run)).combats[0].party.p1.heal, 'p2')

    // Bo tombe : le soin revient au druide, et on ne peut plus le choisir
    ready()
    Object.assign(bo, { hp: 0, dead: true })
    combat.party.p2.down = true
    assert.equal(engine.healTargetOf(run, 'p1'), 'p1')
    assert.equal(engine.playerUseSkill(run, 'p1', 'druid_regrowth').ok, true)
    assert.ok(ana.hp > Math.floor(max.p1 / 3))
    assert.equal(bo.hp, 0, 'un soin ne relève personne')
    assert.deepEqual(engine.selectHealTarget(run, 'p1', 'p2'), { ok: false, reason: 'Cet allié ne peut pas être soigné.' })
    // relevé, il est de nouveau celui qu'elle avait choisi
    Object.assign(bo, { hp: 10, dead: false })
    combat.party.p2.down = false
    assert.equal(engine.healTargetOf(run, 'p1'), 'p2')
    // se choisir soi-même ; quelqu'un qui n'est pas du combat
    assert.equal(engine.selectHealTarget(run, 'p1', 'p1').ok, true)
    assert.equal(engine.healTargetOf(run, 'p1'), 'p1')
    assert.equal(engine.selectHealTarget(run, 'p1', 'p9').ok, false)
    assert.deepEqual(campaignProblems(engine, run), [])
  })

  seeded(78, () => {
    // le barde : Vive harmonie blesse l'ennemi et soigne l'allié choisi
    const { run, combat, ana, bo } = duoFight(['bard', 'warrior'])
    const half = Math.floor(engine.derivedStats(run, 'p1').maxHp / 2)
    ana.hp = half
    bo.hp = 5
    combat.enemyHp = combat.enemyStats.maxHp
    assert.equal(engine.selectHealTarget(run, 'p1', 'p2').ok, true)
    assert.equal(engine.playerUseSkill(run, 'p1', 'bard_harmony').ok, true)
    assert.ok(bo.hp > 5, 'Bo est soigné')
    assert.equal(ana.hp, half, 'pas le barde')
  })

  seeded(79, () => {
    // le guérisseur ne choisit pas : sa Main secourable va toujours au plus blessé
    const { run, combat, ana, bo } = duoFight(['healer', 'warrior'])
    const full = engine.derivedStats(run, 'p2').maxHp
    ana.hp = 3
    bo.hp = full - 1
    engine.selectHealTarget(run, 'p1', 'p2')
    assert.equal(engine.healTargetOf(run, 'p1', data.CLASS_DEFINITIONS.find((entry) => entry.id === 'healer').skills[0]), 'p1')
    assert.equal(engine.playerUseSkill(run, 'p1', 'healer_mend').ok, true)
    assert.ok(ana.hp > 3, 'le plus blessé (lui-même) est soigné')
    assert.equal(bo.hp, full - 1)
    assert.ok(combat)
  })

  seeded(80, () => {
    // seul : personne à choisir, le soin reste pour soi
    const { run, ana } = duoFight(['druid'], { level: 3 })
    assert.deepEqual(engine.selectHealTarget(run, 'p1', 'p1'), { ok: false, reason: 'Personne d’autre à soigner ici.' })
    ana.hp = 4
    assert.equal(engine.playerUseSkill(run, 'p1', 'druid_regrowth').ok, true)
    assert.ok(ana.hp > 4)
  })
})

test('un critique identifie la cible pour les deux écrans, sauf si le bouclier absorbe tout', () => {
  const { engine } = game
  seeded(31, () => {
    for (const shield of [false, true]) {
      const { run, combat, target } = sharedFight()
      combat.playerEffects.push({ type: 'buff', stat: 'surprise', turns: 2, value: 1 })
      combat.enemyStats.dodgeChance = combat.enemyStats.parryChance = 0
      if (shield) combat.enemyEffects.push({ type: 'shield', value: 9999, turns: 2 })
      assert.ok(engine.playerNormalAttack(run, 'p1').ok)
      for (const pid of ['p1', 'p2']) {
        const entry = engine.combatViewOf(run, pid).feed.at(-1)
        assert.deepEqual(entry.criticals ?? [], shield ? [] : [target.id])
      }
    }
  })
})

test('le montant critique suit le coup en duel, même quand le combat disparaît', () => {
  const { engine, data } = game
  seeded(32, () => {
    for (const lethal of [false, true]) {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const enemy = run.world.maps[data.MAP_ORDER[0]].enemies.find(entry => entry.alive && !entry.isBoss)
      engine.startCombat(run, 'p1', enemy)
      const combat = engine.combatOf(run, 'p1')
      combat.actor = 'player'
      combat.playerAp = 6
      combat.enemyStats.dodgeChance = combat.enemyStats.parryChance = 0
      combat.playerEffects.push({ type: 'buff', stat: 'surprise', turns: 2, value: 1 })
      const hp = combat.enemyHp = lethal ? 1 : 1000
      assert.ok(engine.playerNormalAttack(run, 'p1').ok)
      const hit = lethal ? run.players.p1.lastCombatHit : combat.duelHit
      assert.equal(hit.critical, true)
      assert.equal(hit.amount, lethal ? 1 : hp - combat.enemyHp)
      assert.equal(hit.id, enemy.id)
      if (lethal) assert.equal(hit.combatId, combat.id)
    }
  })
})

test('un critique de zone ne colore que les victimes réellement touchées', () => {
  const { engine } = game
  seeded(31, () => {
    const { run, combat } = sharedFight({ withReinforcement: false })
    combat.enemyTemplateId = 'boss_ash_colossus'
    combat.enemyCharge = { skillId: 'ash_fault', mult: 1, text: 'Faille de cendre', replies: [] }
    combat.enemyStats.critChance = 1
    combat.enemyStats.attack = 20
    combat.enemyHp = combat.enemyStats.maxHp = 1000
    combat.playerEffects.push({ type: 'shield', value: 9999, turns: 3 })
    allEndTurn(run, combat)
    // Jet intermédiaire pour éviter l'esquive et déclencher le critique malgré son plafond.
    const random = Math.random
    try {
      Math.random = () => .42
      enemyPhase(run)
    } finally {
      Math.random = random
    }
    const wave = engine.combatViewOf(run, 'p2').feed.find(entry => entry.targets?.length === 2)
    assert.deepEqual(wave.criticals, ['p2'])
    assert.deepEqual(wave.effects.map(e => e.id), ['p2'])
    assert.ok(wave.effects[0].delta < 0)
  })
})
