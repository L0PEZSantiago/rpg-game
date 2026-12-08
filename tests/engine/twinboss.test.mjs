/**
 * Deux boss à plusieurs : dans une campagne à plusieurs personnages, à partir de la quatrième carte
 * du parcours, un second boss (le même que celui de la carte) garde la sortie avec le premier. La
 * sortie ne s'ouvre que lorsque les deux sont tombés. En solo, sur les trois premières cartes et dans
 * les zones secrètes, rien ne change.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

const game = useGame()

const VIEW = 16
const key = (cell) => `${cell.x},${cell.y}`
const partOf = (cell) => Math.floor(cell.x / VIEW)
const bossesOf = (run, mapId) => run.world.maps[mapId].enemies.filter((enemy) => enemy.isBoss)
const lastLine = (run, pid) => game.engine.playerOf(run, pid).eventLog[0]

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

/** `pid` va au portail de sortie de sa carte et tente de le prendre. */
function tryExit(run, pid) {
  const me = game.engine.playerOf(run, pid)
  const exit = run.world.maps[me.mapId].exit
  me.position = { x: exit.x, y: exit.y }
  return game.engine.usePortalAtPosition(run, pid)
}

/** `pid` engage `boss` et le bat (en trichant sur les points de vie, pas sur les règles). */
function defeat(run, pid, boss) {
  const { engine, data } = game
  const me = engine.playerOf(run, pid)
  const state = run.world.maps[me.mapId]
  const map = engine.mapOf(run, me.mapId)
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: boss.x + dx, y: boss.y + dy }))
    .find((cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles) && !engine.enemyAtPosition(run, cell.x, cell.y, me.mapId))
  assert.ok(beside, 'une case libre à côté du boss')
  me.position = beside
  engine.syncVitals(run, pid, true)
  engine.startCombat(run, pid, boss)
  assert.ok(engine.combatOf(run, pid), 'le combat contre le boss est lancé')
  for (let guard = 0; guard < 300 && engine.combatOf(run, pid); guard += 1) {
    const battle = engine.combatOf(run, pid)
    engine.syncVitals(run, pid, true)
    // (des héros de niveau 1 devant un boss de la quatrième carte : on le désarme, c'est sa mort qu'on veut voir)
    battle.enemyStats = { ...battle.enemyStats, attack: 1 }
    if (battle.actor === 'enemy') {
      engine.runEnemyTurn(run, pid)
      continue
    }
    battle.enemyHp = 1
    battle.enemyEffects = []
    for (const foe of battle.reinforcements ?? []) foe.enemyHp = 1
    const actor = battle.turnOf ?? pid
    const result = engine.playerNormalAttack(run, actor)
    if (!result?.ok) engine.endPlayerTurn(run, actor)
  }
  assert.equal(engine.combatOf(run, pid), null, 'le combat est terminé')
  assert.equal(boss.alive, false, 'le boss est tombé')
}

test('à plusieurs, deux boss à partir de la quatrième carte ; un seul avant', () => {
  const { engine, data } = game
  assert.equal(engine.TWIN_BOSS_FROM_MAP_INDEX, 3, 'la quatrième carte du parcours')
  data.MAP_ORDER.forEach((mapId, index) => {
    for (const seed of [1, 2, 3, 4]) {
      seeded(seed, () => {
        const run = groupOn(mapId)
        const state = run.world.maps[mapId]
        const label = `${mapId} (carte ${index + 1}), graine ${seed}`
        const bosses = bossesOf(run, mapId)
        if (!data.MAPS[mapId].boss) {
          assert.equal(bosses.length, 0, `${label} : pas de boss sur une carte qui n’en a pas`)
          return
        }
        assert.equal(bosses.length, index >= 3 ? 2 : 1, `${label} : nombre de boss`)
        assert.equal(Boolean(state.twinBoss), index >= 3, `${label} : second boss noté sur la carte`)
        assert.equal(state.bossDefeated, false, `${label} : sortie verrouillée`)
        assert.equal(engine.progressSummary(run, 'p1').maps.find((entry) => entry.mapId === mapId).bossesLeft, bosses.length)
        if (index < 3) return

        const [first, twin] = bosses
        assert.equal(twin.templateId, data.MAPS[mapId].boss.templateId, `${label} : le même boss que celui de la carte`)
        assert.equal(first.templateId, twin.templateId)
        assert.notEqual(first.id, twin.id, `${label} : deux identifiants`)
        assert.equal(new Set(state.enemies.map((enemy) => enemy.id)).size, state.enemies.length, `${label} : identifiants d’ennemis uniques`)
        assert.ok(twin.alive && twin.isBoss && twin.currentHp > 0, `${label} : en vie`)
        // dans une autre partie de la carte que le premier, sur du sol qu'on rejoint à pied
        assert.notEqual(partOf(twin), partOf(first), `${label} : pas dans la même partie que le premier boss`)
        const reach = walkSteps(game, run, mapId, state.start)
        assert.ok(reach.has(key(twin)), `${label} : on peut l’atteindre à pied`)
        // seul sur sa case, à l'écart des joueurs et des passages
        const others = [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.chests, ...state.resources, ...state.npcs, ...state.traps, ...state.enemies.filter((enemy) => enemy !== twin && enemy.alive)]
          .filter(Boolean)
          .map(key)
        assert.ok(!others.includes(key(twin)), `${label} : seul sur sa case`)
        for (const player of Object.values(run.players)) {
          assert.ok(Math.abs(player.position.x - twin.x) + Math.abs(player.position.y - twin.y) >= 5, `${label} : pas sur les joueurs`)
        }
        const local = twin.x % VIEW
        assert.ok(local >= 2 && local <= VIEW - 3, `${label} : pas dans un passage entre deux parties`)
        // le journal de chacun le dit en arrivant
        for (const pid of run.playerOrder) {
          assert.ok(engine.playerOf(run, pid).eventLog.some((line) => line.includes('Deux boss gardent cette zone')), `${label} : ${pid} est prévenu`)
        }
        assert.deepEqual(campaignProblems(engine, run), [], label)

        // une seule fois : d'autres arrivées n'en ajoutent pas
        engine.growMapForParty(run, mapId)
        engine.enterHub(run, 'p2', null)
        engine.startNextLevel(run, 'p2')
        engine.growMapForParty(run, mapId, { extra: 1 })
        assert.equal(bossesOf(run, mapId).length, 2, `${label} : toujours deux boss`)
        assert.deepEqual(saved(engine.hydrateRun(saved(run))).world.maps[mapId].enemies.filter((enemy) => enemy.isBoss).length, 2, `${label} : deux boss après un chargement`)
      })
    }
  })
})

test('en solo, un seul boss partout ; dans les zones secrètes aussi, même à plusieurs', () => {
  const { engine, data } = game
  for (const mapId of data.MAP_ORDER) {
    seeded(2, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'archer', difficulty: 'normal' })
      if (mapId !== data.MAP_ORDER[0]) engine.navigateToMap(run, 'p1', mapId)
      const state = run.world.maps[mapId]
      assert.equal(bossesOf(run, mapId).length, data.MAPS[mapId].boss ? 1 : 0, `${mapId} : un boss en solo`)
      assert.equal(state.twinBoss, undefined, `${mapId} : pas de second boss noté`)
      // et y revenir n'y change rien
      engine.growMapForParty(run, mapId)
      assert.equal(bossesOf(run, mapId).length, data.MAPS[mapId].boss ? 1 : 0)
    })
  }
  // les cartes hors du parcours (zones secrètes) gardent leur boss unique à plusieurs
  const hidden = Object.keys(data.MAPS).filter((mapId) => !data.MAP_ORDER.includes(mapId) && data.MAPS[mapId].boss && mapId !== data.TUTORIAL_MAP_ID)
  assert.ok(hidden.length > 0, 'il existe des cartes à boss hors du parcours')
  for (const mapId of hidden) {
    seeded(3, () => {
      const run = groupOn(mapId)
      assert.equal(bossesOf(run, mapId).length, 1, `${mapId} : un seul boss`)
      assert.equal(run.world.maps[mapId].twinBoss, undefined)
    })
  }
})

test('la sortie ne s’ouvre que lorsque les deux boss sont tombés', () => {
  const { engine, data } = game
  for (const [seed, order] of [[1, [0, 1]], [2, [1, 0]], [3, [0, 1]]]) {
    seeded(seed, () => {
      const mapId = data.MAP_ORDER[3]
      const run = groupOn(mapId)
      const state = run.world.maps[mapId]
      const bosses = bossesOf(run, mapId)
      const summary = () => engine.progressSummary(run, 'p1').maps.find((entry) => entry.mapId === mapId)

      // les deux en vie : sortie fermée, et la raison dit qu'ils sont deux
      const blocked = tryExit(run, 'p2')
      assert.equal(blocked.blockedExit, true)
      assert.equal(blocked.bossesLeft, 2)
      assert.match(lastLine(run, 'p2'), /2 boss gardent encore cette zone/)
      assert.equal(engine.playerOf(run, 'p2').mapId, mapId)

      // le premier tombe : la sortie reste fermée, pour tout le monde
      defeat(run, 'p1', bosses[order[0]])
      assert.equal(state.bossDefeated, false, 'un boss vaincu sur deux : sortie toujours verrouillée')
      assert.deepEqual([summary().bossDefeated, summary().bossesLeft], [false, 1])
      assert.ok(engine.playerOf(run, 'p1').eventLog.some((line) => /Un autre boss garde encore/.test(line)), 'le journal dit qu’il en reste un')
      assert.ok(!engine.playerOf(run, 'p1').eventLog.some((line) => /La sortie est desormais ouverte/.test(line)), 'et n’annonce pas l’ouverture')
      for (const pid of ['p1', 'p2']) {
        const again = tryExit(run, pid)
        assert.equal(again.blockedExit, true, `${pid} : sortie fermée`)
        assert.equal(again.bossesLeft, 1)
        assert.match(lastLine(run, pid), /il reste un boss à vaincre/)
        assert.equal(engine.playerOf(run, pid).mapId, mapId)
      }
      assert.equal(engine.proposeGroupTravel(run, 'p1').ok, false, 'on ne propose pas le départ tant qu’un boss vit')
      assert.deepEqual(campaignProblems(engine, run), [])

      // le second tombe : la sortie s'ouvre
      defeat(run, 'p2', bosses[order[1]])
      assert.equal(state.bossDefeated, true, 'les deux boss vaincus : sortie ouverte')
      assert.deepEqual([summary().bossDefeated, summary().bossesLeft], [true, 0])
      assert.ok(engine.playerOf(run, 'p2').eventLog.some((line) => /La sortie est desormais ouverte/.test(line)))
      const open = tryExit(run, 'p2')
      assert.ok(!open.blockedExit, 'la sortie laisse passer')
      assert.deepEqual(campaignProblems(engine, run), [])
      // la carte vidée de ses boss n'en reçoit pas un nouveau
      engine.growMapForParty(run, mapId)
      assert.equal(bossesOf(run, mapId).filter((enemy) => enemy.alive).length, 0)
    })
  }
})

test('avant la quatrième carte, le boss unique ouvre toujours la sortie', () => {
  const { engine, data } = game
  seeded(4, () => {
    const mapId = data.MAP_ORDER[2]
    const run = groupOn(mapId)
    const [boss, ...rest] = bossesOf(run, mapId)
    assert.equal(rest.length, 0)
    const blocked = tryExit(run, 'p1')
    assert.equal(blocked.blockedExit, true)
    assert.equal(blocked.bossesLeft, 1)
    assert.match(lastLine(run, 'p1'), /le boss de la zone est encore vivant/)
    defeat(run, 'p1', boss)
    assert.equal(run.world.maps[mapId].bossDefeated, true)
  })
  // et en solo sur une carte avancée : un boss, une victoire, la sortie
  seeded(5, () => {
    const mapId = data.MAP_ORDER[5]
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.navigateToMap(run, 'p1', mapId)
    const [boss] = bossesOf(run, mapId)
    defeat(run, 'p1', boss)
    assert.equal(run.world.maps[mapId].bossDefeated, true, 'en solo, un boss suffit')
  })
})

test('une campagne solo qui devient une campagne à plusieurs reçoit ses seconds boss', () => {
  const { engine, data } = game
  seeded(6, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const [early, , , fourth, fifth, sixth] = data.MAP_ORDER
    // Ana a visité seule une carte du début et trois cartes avancées ; sur l'une, le boss est déjà tombé
    for (const mapId of [fourth, fifth]) engine.navigateToMap(run, 'p1', mapId)
    defeat(run, 'p1', bossesOf(run, fifth)[0])
    assert.equal(run.world.maps[fifth].bossDefeated, true)
    // … et une zone secrète à boss, hors du parcours
    const hidden = Object.keys(data.MAPS).find((mapId) => !data.MAP_ORDER.includes(mapId) && data.MAPS[mapId].boss && mapId !== data.TUTORIAL_MAP_ID)
    engine.navigateToMap(run, 'p1', hidden)
    assert.equal(bossesOf(run, hidden).filter((enemy) => enemy.alive).length, 1)
    engine.navigateToMap(run, 'p1', sixth)
    for (const mapId of [early, fourth, fifth, sixth]) assert.equal(bossesOf(run, mapId).length, 1, `${mapId} : un boss en solo`)

    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    assert.equal(bossesOf(run, hidden).length, 1, 'zone secrète : toujours un seul boss')
    assert.equal(bossesOf(run, early).length, 1, 'carte du début : toujours un boss')
    assert.equal(bossesOf(run, fourth).length, 2, 'quatrième carte, boss en vie : le second arrive')
    assert.equal(bossesOf(run, sixth).length, 2, 'sixième carte, boss en vie : le second arrive')
    assert.equal(bossesOf(run, fifth).length, 1, 'boss déjà vaincu : pas de second boss')
    assert.equal(run.world.maps[fifth].bossDefeated, true, 'et sa sortie reste ouverte')
    // Ana, sur la sixième carte, est prévenue ; le second boss n'apparaît pas sur elle
    const ana = engine.playerOf(run, 'p1')
    assert.equal(ana.mapId, sixth)
    assert.equal(ana.eventLog.filter((line) => /Deux boss gardent cette zone/.test(line)).length, 1, 'Ana est prévenue')
    const twin = bossesOf(run, sixth)[1]
    assert.ok(Math.abs(twin.x - ana.position.x) + Math.abs(twin.y - ana.position.y) >= 5, 'pas sur elle')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('une ancienne sauvegarde à plusieurs reçoit ses seconds boss : au chargement là où l’on se trouve, à l’arrivée ailleurs', () => {
  const { engine, data } = game
  seeded(7, () => {
    const [, , , fourth, fifth, sixth] = data.MAP_ORDER
    const run = groupOn(fourth)
    for (const mapId of [fifth, sixth, fourth]) engine.navigateToMap(run, 'p1', mapId)
    // comme avant la mise à jour : un seul boss par carte, rien de noté, rien dans les journaux
    const old = saved(run)
    for (const mapId of [fourth, fifth, sixth]) {
      const state = old.world.maps[mapId]
      const twin = state.enemies.filter((enemy) => enemy.isBoss)[1]
      state.enemies = state.enemies.filter((enemy) => enemy !== twin)
      delete state.twinBoss
    }
    for (const player of Object.values(old.players)) player.eventLog = player.eventLog.filter((line) => !/boss gardent/.test(line))
    old.world.maps[fifth].enemies.find((enemy) => enemy.isBoss).alive = false
    old.world.maps[fifth].bossDefeated = true

    const loaded = engine.hydrateRun(old)
    assert.ok(loaded, 'la sauvegarde se charge')
    // la carte où se trouve le groupe : le second boss est là dès le chargement, loin des joueurs, et ils sont prévenus
    const bosses = bossesOf(loaded, fourth)
    assert.equal(bosses.length, 2, 'le second boss arrive sur la carte du groupe')
    for (const pid of ['p1', 'p2']) {
      const me = engine.playerOf(loaded, pid)
      assert.ok(Math.abs(me.position.x - bosses[1].x) + Math.abs(me.position.y - bosses[1].y) >= 5, `${pid} : le second boss n’apparaît pas sur lui`)
      assert.equal(me.eventLog.filter((line) => /Deux boss gardent cette zone/.test(line)).length, 1, `${pid} : prévenu, une fois`)
    }
    // les cartes où personne ne se trouve attendent la prochaine arrivée
    assert.equal(bossesOf(loaded, sixth).length, 1, 'carte sans personne : rien au chargement')
    assert.deepEqual(campaignProblems(engine, loaded), [])
    // recharger ne change plus rien
    assert.deepEqual(saved(engine.hydrateRun(saved(loaded))), saved(loaded), 'un second chargement ne change rien')

    const before = engine.playerOf(loaded, 'p1').eventLog.length
    engine.navigateToMap(loaded, 'p1', sixth)
    assert.equal(bossesOf(loaded, sixth).length, 2, 'le second boss arrive avec le premier visiteur')
    const written = engine.playerOf(loaded, 'p1').eventLog.slice(0, engine.playerOf(loaded, 'p1').eventLog.length - before)
    assert.equal(written.filter((line) => /Deux boss gardent cette zone/.test(line)).length, 1, 'prévenu une fois, pas deux')
    // la carte dont le boss était déjà vaincu reste ouverte, sans nouveau boss
    engine.navigateToMap(loaded, 'p1', fifth)
    assert.equal(bossesOf(loaded, fifth).filter((enemy) => enemy.alive).length, 0)
    assert.equal(loaded.world.maps[fifth].twinBoss, undefined)
    assert.equal(loaded.world.maps[fifth].bossDefeated, true)
    assert.deepEqual(campaignProblems(engine, loaded), [])
  })
})

test('le second boss n’apparaît jamais près d’un joueur', () => {
  const { engine, data } = game
  const mapId = data.MAP_ORDER[4]
  for (let seed = 1; seed <= 24; seed += 1) {
    seeded(seed, () => {
      const run = groupOn(mapId)
      const state = run.world.maps[mapId]
      // comme une ancienne sauvegarde : le second boss n'est pas encore là, et les joueurs se tiennent
      // justement là où il serait allé
      const [, twin] = bossesOf(run, mapId)
      const spot = { x: twin.x, y: twin.y }
      state.enemies = state.enemies.filter((enemy) => enemy !== twin)
      delete state.twinBoss
      const map = engine.mapOf(run, mapId)
      const free = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2], [2, -2], [-2, 2]]
        .map(([dx, dy]) => ({ x: spot.x + dx, y: spot.y + dy }))
        .filter((cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles) && !engine.enemyAtPosition(run, cell.x, cell.y, mapId))
      engine.playerOf(run, 'p1').position = free[0]
      engine.playerOf(run, 'p2').position = free.at(-1)

      engine.growMapForParty(run, mapId)
      const [, again] = bossesOf(run, mapId)
      assert.ok(again, `graine ${seed} : le second boss est posé`)
      for (const pid of run.playerOrder) {
        const at = engine.playerOf(run, pid).position
        assert.ok(Math.abs(at.x - again.x) + Math.abs(at.y - again.y) >= 5, `graine ${seed} : à ${Math.abs(at.x - again.x) + Math.abs(at.y - again.y)} case(s) de ${pid}`)
      }
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
})

test('à trois ou quatre, le second boss se tient dans la partie la plus éloignée du premier', () => {
  const { engine, data } = game
  for (const count of [3, 4]) {
    for (const seed of [1, 2, 3]) {
      seeded(seed, () => {
        const mapId = data.MAP_ORDER[6]
        const run = groupOn(mapId, count)
        const state = run.world.maps[mapId]
        assert.equal(state.width, VIEW * count, `${count} parties à ${count}`)
        const [first, twin] = bossesOf(run, mapId)
        assert.ok(twin, 'deux boss')
        const farthest = Math.max(...Array.from({ length: count }, (_, part) => Math.abs(part - partOf(first))))
        assert.equal(Math.abs(partOf(twin) - partOf(first)), farthest, `graine ${seed} : dans la partie la plus éloignée`)
        assert.deepEqual(campaignProblems(engine, run), [])
      })
    }
  }
})
