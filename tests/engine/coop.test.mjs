/**
 * Plusieurs personnages dans la même campagne, sans réseau : chacun a sa fiche, sa carte,
 * sa position, son combat et son journal ; le monde (cartes, ennemis, coffres, boss) est commun.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { botsFor, campaignProblems, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

const game = useGame()

const steps = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Campagne à deux : Ana (guerrière, p1) et Bo (mage, p2). */
function duo(seed = 5, difficulty = 'normal') {
  const { engine } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty })
  const bo = engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
  assert.equal(bo.id, 'p2')
  return { run, ana: 'p1', bo: 'p2', seed }
}

/** Envoie `pid` à l'étage suivant par le vrai chemin : portail de sortie, puis « niveau suivant ». */
function takeExit(run, pid) {
  const { engine } = game
  const me = engine.playerOf(run, pid)
  const exit = run.world.maps[me.mapId].exit
  me.position = { x: exit.x, y: exit.y }
  const portal = engine.usePortalAtPosition(run, pid)
  if (!portal.exitChoice) return portal
  return engine.startNextLevel(run, pid)
}

/** Premier ennemi ordinaire encore libre de la carte de `pid`. */
function freeEnemy(run, pid, { except = [] } = {}) {
  const { engine } = game
  const me = engine.playerOf(run, pid)
  const engagedHere = run.combats.filter((combat) => combat.mapId === me.mapId).map((combat) => combat.enemyRefId)
  return run.world.maps[me.mapId].enemies.find(
    (enemy) => enemy.alive && !enemy.isBoss && !engagedHere.includes(enemy.id) && !except.includes(enemy.id),
  )
}

/** Mène le combat de `pid` jusqu'à la victoire (en trichant sur les points de vie, pas sur les règles). */
function winFight(run, pid) {
  const { engine } = game
  for (let guard = 0; guard < 200 && engine.combatOf(run, pid); guard += 1) {
    const battle = engine.combatOf(run, pid)
    if (battle.actor === 'enemy') {
      engine.syncVitals(run, pid, true)
      engine.runEnemyTurn(run, pid)
      continue
    }
    battle.enemyHp = 1
    for (const foe of battle.reinforcements ?? []) foe.enemyHp = 1
    // à plusieurs, un seul joueur a la main : c'est lui qui frappe, ou qui passe
    const actor = battle.turnOf ?? pid
    const result = engine.playerNormalAttack(run, actor)
    if (!result?.ok) engine.endPlayerTurn(run, actor)
  }
  assert.equal(engine.combatOf(run, pid), null, 'le combat est terminé')
}

test('une campagne accueille jusqu’à quatre personnages, pas un de plus', () => {
  const { engine } = game
  seeded(1, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const added = ['mage', 'archer', 'druid'].map((classId, index) => engine.addPlayer(run, { name: `Ami ${index + 2}`, classId }))
    assert.deepEqual(added.map((player) => player.id), ['p2', 'p3', 'p4'])
    assert.equal(engine.addPlayer(run, { name: 'Trop', classId: 'bard' }), null, 'le cinquième est refusé')
    assert.deepEqual(run.playerOrder, ['p1', 'p2', 'p3', 'p4'])
    assert.deepEqual(engine.playerList(run).map((player) => player.classId), ['warrior', 'mage', 'archer', 'druid'])
    assert.equal(engine.MAX_PLAYERS, 4)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('les nouveaux venus ne commencent pas côte à côte — mais jamais au-delà du passage clé', () => {
  const { engine, data } = game
  let roomy = 0
  for (let seed = 1; seed <= 12; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      for (const classId of ['mage', 'archer', 'druid']) engine.addPlayer(run, { name: classId, classId })
      const map = data.MAPS[data.MAP_ORDER[0]]
      const state = run.world.maps[map.id]
      const players = engine.playerList(run)
      assert.deepEqual(players[0].position, state.start, 'le premier personnage garde le départ de la carte')
      // tous du côté du départ : l'éboulis de la première carte est encore debout
      const side = walkSteps(game, run, map.id, state.start, { arrival: true })
      assert.ok(state.passage, `graine ${seed} : la première carte a son passage clé`)
      // là où le côté du départ est vaste (la deuxième partie s'y rattache), six pas au moins entre
      // deux arrivants ; dans le recoin que ferme l'éboulis, ils sont plus serrés, jamais côte à côte
      const apart = side.size >= 100 ? 6 : 3
      if (side.size >= 100) roomy += 1
      for (const [index, player] of players.entries()) {
        assert.ok(data.mapIsWalkable(map, player.position.x, player.position.y, state.tiles), `graine ${seed} : ${player.id} est sur une case praticable`)
        assert.ok(side.has(`${player.position.x},${player.position.y}`), `graine ${seed} : ${player.id} est du côté du départ`)
        for (const other of players.slice(index + 1)) {
          assert.ok(steps(player.position, other.position) >= apart, `graine ${seed} : ${player.id} et ${other.id} sont à ${steps(player.position, other.position)} pas (côté du départ : ${side.size} cases)`)
        }
      }
      for (const player of players.slice(1)) {
        for (const enemy of state.enemies.filter((entry) => entry.alive)) {
          assert.ok(steps(player.position, enemy) >= 2, `graine ${seed} : ${player.id} ne commence pas contre un ennemi`)
        }
        assert.equal(engine.combatOf(run, player.id), null)
      }
    })
  }
  assert.ok(roomy >= 3 && roomy <= 9, `des deux sortes de premières cartes (${roomy} vastes sur 12)`)
})

test('chacun a sa fiche : or, sac, équipement et journal ne se mélangent pas', () => {
  const { engine } = game
  seeded(3, () => {
    const { run, ana, bo } = duo()
    const anaSheet = engine.playerOf(run, ana)
    const boSheet = engine.playerOf(run, bo)
    assert.notEqual(anaSheet.inventory, boSheet.inventory)
    assert.notEqual(anaSheet.equipment.weapon.id, boSheet.equipment.weapon.id)

    const boBefore = saved(boSheet)
    anaSheet.gold += 500
    const potion = engine.buyConsumable(run, ana, game.data.CONSUMABLES_SHOP[0].id)
    assert.ok(potion.ok, 'Ana achète un consommable')
    engine.appendLog(run, ana, 'note personnelle')
    assert.deepEqual(saved(boSheet), boBefore, 'rien n’a bougé chez Bo')
    assert.ok(anaSheet.eventLog[0].includes('note personnelle'))
    assert.ok(!boSheet.eventLog.some((line) => line.includes('note personnelle')))
    assert.notEqual(engine.derivedStats(run, ana).maxHp, engine.derivedStats(run, bo).maxHp, 'les caractéristiques suivent la classe de chacun')
  })
})

test('chacun se déplace pour soi', () => {
  const { engine } = game
  seeded(4, () => {
    const { run, ana, bo } = duo()
    const boBefore = saved(engine.playerOf(run, bo).position)
    const from = saved(engine.playerOf(run, ana).position)
    const moved = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const result = engine.attemptMove(run, ana, dx, dy)
      return result.ok && !result.combat
    })
    assert.ok(moved, 'Ana fait un pas')
    assert.equal(steps(engine.playerOf(run, ana).position, from), 1)
    assert.deepEqual(engine.playerOf(run, bo).position, boBefore, 'Bo n’a pas bougé')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('deux personnages sur deux étages : le boss vaincu ouvre le passage à tous, chacun part quand il veut', () => {
  const { engine, data } = game
  seeded(5, () => {
    const { run, ana, bo } = duo()
    const [first, second] = data.MAP_ORDER

    // boss vivant : la sortie est fermée, pour Bo comme pour Ana
    assert.ok(takeExit(run, bo).blockedExit, 'sortie fermée tant que le boss vit')
    assert.equal(engine.playerOf(run, bo).mapId, first)

    // le boss tombe (peu importe sous les coups de qui) : le passage est ouvert pour tous
    run.world.maps[first].bossDefeated = true
    const arrival = takeExit(run, bo)
    assert.deepEqual(arrival, { ok: true, mapId: second })

    const anaSheet = engine.playerOf(run, ana)
    const boSheet = engine.playerOf(run, bo)
    assert.equal(boSheet.mapId, second)
    assert.equal(boSheet.mapIndex, 1)
    assert.deepEqual(boSheet.position, run.world.maps[second].start)
    assert.equal(anaSheet.mapId, first, 'Ana est restée au premier étage')
    assert.equal(anaSheet.mapIndex, 0)
    assert.deepEqual(engine.playersOnMap(run, first).map((player) => player.id), [ana])
    assert.deepEqual(engine.playersOnMap(run, second).map((player) => player.id), [bo])
    assert.equal(engine.currentMap(run, ana).id, first)
    assert.equal(engine.currentMap(run, bo).id, second)
    assert.equal(engine.nextLevelInfo(run, ana).mapId, second)
    assert.equal(engine.nextLevelInfo(run, bo).mapId, data.MAP_ORDER[2])
    assert.ok(boSheet.eventLog.slice(0, 5).some((line) => line.includes(`Arrivée dans ${data.MAPS[second].name}`)), 'le voyage est raconté dans le journal de Bo')
    assert.ok(!anaSheet.eventLog.some((line) => line.includes(`Arrivée dans ${data.MAPS[second].name}`)), '… pas dans celui d’Ana')

    // Ana peut suivre plus tard par le même portail
    assert.deepEqual(takeExit(run, ana), { ok: true, mapId: second })
    assert.deepEqual(engine.playersOnMap(run, second).map((player) => player.id), [ana, bo])
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('deux combats en même temps, chacun sur son étage', () => {
  const { engine, data } = game
  seeded(6, () => {
    const { run, ana, bo } = duo()
    const [first, second] = data.MAP_ORDER
    run.world.maps[first].bossDefeated = true
    takeExit(run, bo)

    engine.startCombat(run, ana, freeEnemy(run, ana))
    engine.startCombat(run, bo, freeEnemy(run, bo))
    const anaFight = engine.combatOf(run, ana)
    const boFight = engine.combatOf(run, bo)
    assert.equal(run.combats.length, 2)
    assert.notEqual(anaFight.id, boFight.id)
    assert.deepEqual([anaFight.mapId, boFight.mapId], [first, second])
    assert.deepEqual([anaFight.participants, boFight.participants], [[ana], [bo]])
    assert.deepEqual(campaignProblems(engine, run), [])

    const boSheet = engine.playerOf(run, bo)

    // Ana joue son combat jusqu'au bout : celui de Bo n'en sait rien
    const boFightBefore = saved(boFight)
    const boBefore = saved(boSheet)
    const anaLogBefore = engine.playerOf(run, ana).eventLog.length
    winFight(run, ana)
    assert.deepEqual(saved(engine.combatOf(run, bo)), boFightBefore, 'le combat de Bo est intact')
    assert.deepEqual(saved(boSheet), boBefore, 'la fiche de Bo est intacte')
    assert.equal(run.combats.length, 1)
    assert.equal(run.combats[0].id, boFight.id)

    // la victoire d'Ana est la sienne : expérience, butin, journal
    const anaSheet = engine.playerOf(run, ana)
    assert.ok(anaSheet.xp > 0 || anaSheet.level > 1, 'Ana gagne de l’expérience')
    assert.equal(boSheet.xp, 0)
    assert.equal(boSheet.pendingLootModal, null)
    assert.ok(anaSheet.eventLog.length > anaLogBefore, 'son journal raconte sa victoire')

    // Bo est toujours bloqué par son propre combat, Ana est libre
    assert.equal(engine.attemptMove(run, bo, 1, 0).ok, false)
    winFight(run, bo)
    assert.deepEqual(run.combats, [])
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('l’échelle des ennemis suit l’étage de celui qui se bat', () => {
  const { engine, data } = game
  seeded(7, () => {
    const { run, ana, bo } = duo()
    const [first, second] = data.MAP_ORDER
    run.world.maps[first].bossDefeated = true
    takeExit(run, bo)
    // étages sans modificateur : c'est l'échelle de base qu'on mesure
    for (const state of Object.values(run.world.maps)) state.modifiers = []

    // le même monstre, posé une fois à chaque étage
    const template = run.world.maps[first].enemies.find((enemy) => enemy.alive && !enemy.isBoss)
    const twin = { ...saved(template), id: 'jumeau', x: -5, y: -5 }
    run.world.maps[second].enemies.push(twin)

    engine.startCombat(run, ana, template)
    engine.startCombat(run, bo, twin)
    const low = engine.combatOf(run, ana).enemyStats
    const high = engine.combatOf(run, bo).enemyStats
    assert.ok(high.maxHp > low.maxHp, `plus de vie au deuxième étage (${low.maxHp} → ${high.maxHp})`)
    // l'attaque suit aussi l'étage de celui qui se bat : relevée de 3 % par l'étage et par le réglage du
    // deuxième étage ; le premier étage n'a aucun réglage
    assert.deepEqual(engine.enemyTuning(run, ana, false), { hp: 1, attack: 1 })
    const tuning = engine.enemyTuning(run, bo, false)
    assert.ok(tuning.hp > 1, 'le deuxième étage a son réglage')
    const expected = low.attack * 1.03 * tuning.attack
    assert.ok(Math.abs(high.attack - expected) <= 1.5, `attaque au deuxième étage : ${high.attack}, attendue vers ${expected.toFixed(1)}`)
  })
})

test('s’approcher d’un ennemi déjà en combat, c’est rejoindre ce combat', () => {
  const { engine, data } = game
  seeded(8, () => {
    const { run, ana, bo } = duo()
    const mapId = data.MAP_ORDER[0]
    const state = run.world.maps[mapId]
    const map = data.MAPS[mapId]
    const target = freeEnemy(run, ana)
    engine.startCombat(run, ana, target)
    assert.equal(engine.combatOf(run, ana).enemyRefId, target.id)

    // il ne bouge plus sur la carte
    assert.deepEqual(engine.getEnemyMoveOptions(run, mapId, target), [])

    // un autre ennemi du même étage reste libre : deux combats peuvent coexister sur la même carte
    const other = freeEnemy(run, bo, { except: [target.id] })
    assert.ok(other && other.id !== target.id)

    // Bo s'approche de l'ennemi d'Ana : il rejoint son combat, il n'en ouvre pas un second
    const boSheet = engine.playerOf(run, bo)
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy, dx: -dx, dy: -dy }))
      .find((cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles) && !engine.enemyAtPosition(run, cell.x, cell.y, mapId))
    assert.ok(beside, 'il y a une case libre à côté de l’ennemi')
    boSheet.position = { x: beside.x, y: beside.y }
    engine.startCombat(run, bo, target)
    const shared = engine.combatOf(run, bo)
    assert.equal(shared, engine.combatOf(run, ana), 'le même combat')
    assert.equal(run.combats.length, 1)
    assert.deepEqual([...shared.participants].sort(), [ana, bo].sort())
    assert.ok(engine.isGroupCombat(shared))
    assert.deepEqual(engine.combatFoes(shared).map((foe) => foe.enemyRefId)[0], target.id)
    // on ne lui marche toujours pas dessus
    const bump = engine.attemptMove(run, bo, beside.dx, beside.dy)
    assert.equal(bump.ok, false)
    assert.deepEqual(boSheet.position, { x: beside.x, y: beside.y })
    assert.deepEqual(campaignProblems(engine, run), [])

    // la victoire libère… un cadavre : l'ennemi est mort pour tout le monde
    winFight(run, ana)
    assert.equal(state.enemies.find((enemy) => enemy.id === target.id).alive, false)
    // puis Bo peut se battre seul contre un autre (s'il n'est pas déjà tombé dans la mêlée)
    if (!engine.combatOf(run, bo)) {
      const next = freeEnemy(run, bo)
      engine.syncVitals(run, bo, true)
      engine.startCombat(run, bo, next)
      assert.equal(engine.combatOf(run, bo).enemyRefId, next.id)
    }
  })
})

test('coffres et boss sont communs : ce que l’un ouvre ou tue l’est pour l’autre', () => {
  const { engine, data } = game
  seeded(9, () => {
    const { run, ana, bo } = duo()
    const state = run.world.maps[data.MAP_ORDER[0]]
    const chest = state.chests.find((entry) => !entry.opened)
    assert.ok(chest, 'la première carte a un coffre')
    engine.playerOf(run, ana).position = { x: chest.x, y: chest.y }
    const opened = engine.openNearbyChest(run, ana, chest)
    assert.ok(opened.ok)
    assert.equal(chest.opened, true)

    engine.playerOf(run, bo).position = { x: chest.x, y: chest.y }
    assert.equal(engine.nearbyChest(run, bo), null, 'Bo ne trouve plus rien à ouvrir')
    assert.equal(engine.openNearbyChest(run, bo, chest).ok, false)
  })
})

test('les ennemis ne marchent sur aucun joueur ; un absent ou un joueur au campement ne compte pas', () => {
  const { engine, data } = game
  seeded(10, () => {
    const { run, ana, bo } = duo()
    const mapId = data.MAP_ORDER[0]
    const anaCell = engine.playerOf(run, ana).position
    const boSheet = engine.playerOf(run, bo)
    const boCell = boSheet.position
    assert.equal(engine.isCellFreeForEnemy(run, mapId, anaCell.x, anaCell.y), false)
    assert.equal(engine.isCellFreeForEnemy(run, mapId, boCell.x, boCell.y), false)

    boSheet.away = true // son joueur n'est pas connecté : le personnage dort dans la sauvegarde
    assert.deepEqual(engine.playersOnMap(run, mapId).map((player) => player.id), [ana])
    assert.equal(engine.isCellFreeForEnemy(run, mapId, boCell.x, boCell.y), true)
    assert.equal(engine.hydrateRun(saved(run)).players[bo].away, true, 'l’absence est enregistrée')

    boSheet.away = false
    engine.enterHub(run, bo, mapId)
    assert.equal(boSheet.phase, 'hub')
    assert.equal(engine.playerOf(run, ana).phase, 'exploring', 'Ana n’est pas emmenée au campement')
    assert.deepEqual(engine.playersOnMap(run, mapId).map((player) => player.id), [ana])
    assert.equal(engine.isCellFreeForEnemy(run, mapId, boCell.x, boCell.y), true)

    engine.startNextLevel(run, bo) // il revient du campement sur sa carte
    assert.equal(boSheet.phase, 'exploring')
    assert.deepEqual(engine.playersOnMap(run, mapId).map((player) => player.id), [ana, bo])
  })
})

test('la sauvegarde garde tout le monde, même en plein combat sur deux étages', () => {
  const { engine, data } = game
  seeded(11, () => {
    const { run, ana, bo } = duo()
    run.world.maps[data.MAP_ORDER[0]].bossDefeated = true
    takeExit(run, bo)
    engine.startCombat(run, ana, freeEnemy(run, ana))
    engine.startCombat(run, bo, freeEnemy(run, bo))
    engine.playerOf(run, bo).gold = 4242

    const loaded = engine.hydrateRun(saved(run))
    assert.deepEqual(loaded.playerOrder, [ana, bo])
    assert.equal(loaded.combats.length, 2)
    for (const pid of [ana, bo]) {
      const before = engine.playerOf(run, pid)
      const after = engine.playerOf(loaded, pid)
      for (const key of ['name', 'classId', 'level', 'xp', 'gold', 'hp', 'mana', 'inventory', 'equipment', 'materials', 'quests', 'mapId', 'mapIndex', 'position', 'phase', 'eventLog']) {
        assert.deepEqual(saved(after[key]), saved(before[key]), `${pid} garde ${key}`)
      }
      assert.deepEqual(saved(engine.combatOf(loaded, pid)), saved(engine.combatOf(run, pid)), `${pid} retrouve son combat`)
    }
    assert.deepEqual(saved(engine.hydrateRun(saved(loaded))), saved(loaded), 'recharger deux fois donne la même campagne')
    assert.deepEqual(campaignProblems(engine, loaded), [])

    // et la partie reprend : chacun finit son combat après le rechargement
    winFight(loaded, ana)
    winFight(loaded, bo)
    assert.deepEqual(loaded.combats, [])
  })
})

for (const [seed, difficulty, classes] of [
  [21, 'normal', ['warrior', 'mage']],
  [22, 'hard', ['archer', 'druid']],
  [23, 'normal', ['assassin', 'necromancer', 'bard', 'warrior']],
]) {
  test(`${classes.length} joueurs automatiques vivent dans la même campagne (${classes.join(', ')}, ${difficulty})`, () => {
    const { engine } = game
    // À quatre, six tirages pour couvrir aussi les étages où les robots butent sur un puzzle.
    // Les règles sont vérifiées à chaque pas de chacun ; ce que les joueurs ont vécu
    // (étages différents, combats en même temps, cartes visitées) se juge sur l'ensemble, parce
    // qu'un tirage isolé peut très bien les garder tous sur la première carte.
    const floorsBest = new Map()
    let apart = 0
    let simultaneousFights = 0
    let fights = 0
    const SEEDS = Array.from({ length: classes.length === 4 ? 6 : 3 }, (_, i) => seed + i * 100)
    for (const draw of SEEDS) {
      seeded(draw, () => {
        const newCampaign = () => {
          const run = engine.createRun({ name: 'Bot 1', classId: classes[0], difficulty })
          classes.slice(1).forEach((classId, index) => engine.addPlayer(run, { name: `Bot ${index + 2}`, classId }))
          return run
        }
        const holder = { run: newCampaign() }
        let bots = botsFor(game, holder, draw)
        const floorsSeen = new Map(bots.map(({ pid }) => [pid, new Set()]))

        for (let step = 0; step < 700; step += 1) {
          if (holder.run.gameOver) {
            holder.run = newCampaign()
            bots = botsFor(game, holder, draw + step)
          }
          for (const { pid, bot } of bots) {
            if (holder.run.gameOver) break
            const { action, result } = bot.step()
            assert.ok(!(typeof result === 'string' && result.startsWith('!')), `tirage ${draw}, pas ${step}, ${pid}, ${action} : ${result}`)
            assert.deepEqual(campaignProblems(engine, holder.run), [], `tirage ${draw}, après le pas ${step} de ${pid} (${action})`)
            if (action === 'startCombat' || action === 'attemptMove') fights += engine.combatOf(holder.run, pid) ? 1 : 0
          }
          const players = engine.playerList(holder.run)
          for (const player of players) floorsSeen.get(player.id).add(player.mapId)
          if (new Set(players.map((player) => player.mapId)).size > 1) apart += 1
          // deux combats en même temps, ou un combat partagé
          if (holder.run.combats.length > 1 || holder.run.combats.some((combat) => combat.participants.length > 1)) simultaneousFights += 1
        }
        for (const [pid, floors] of floorsSeen) floorsBest.set(pid, Math.max(floorsBest.get(pid) ?? 0, floors.size))
      })
    }

    const steps = 700 * SEEDS.length
    assert.ok(apart > 300, `les personnages ont vécu sur des étages différents (${apart} pas sur ${steps})`)
    assert.ok(simultaneousFights > 3, `plusieurs joueurs se sont battus en même temps (${simultaneousFights} pas)`)
    assert.ok(fights > 0)
    for (const [pid, floors] of floorsBest) assert.ok(floors >= 3, `${pid} a visité plusieurs cartes (${floors})`)
  })
}
