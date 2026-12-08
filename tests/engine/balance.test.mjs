/**
 * Rééquilibrage du solo. Règle de l'utilisateur : « première map oui puis à chaque prochain niveau les
 * monstres doivent monter d'un cran ». Les monstres de la première carte restent tels qu'ils étaient ;
 * ensuite, carte après carte, ils ont plus de points de vie, et un combat dure un peu plus longtemps et
 * coûte un peu plus de vie. Un boss reste plus coriace que les monstres de sa carte, et le réglage
 * s'applique là où il faut. Les mesures viennent du simulateur (tests/engine/sim/) :
 * npm run sim:balance pour le détail, npm run sim:balance -- --calibrer pour recalculer le réglage.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plainFloors, seeded, useGame } from './lib/harness.mjs'
import { PROFILES, mean, playCampaign, quantile, summarize } from './sim/balance-lib.mjs'
import { basicStatsByMap } from './sim/staircase.mjs'

const game = useGame()
const DIFFICULTIES = ['normal', 'hard', 'hardcore']

/** Campagne solo dont le héros est posé sur la carte `mapId`. */
function soloOn(mapId, difficulty = 'normal') {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty })
  if (mapId !== data.MAP_ORDER[0]) engine.navigateToMap(run, 'p1', mapId)
  // l'escalier se mesure sur des étages sans modificateur (un étage « enragé » a ses monstres à part)
  return plainFloors(run)
}

/** Statistiques d'un monstre au combat, puis fin du combat sans suite. */
function statsInCombat(run, enemy) {
  const { engine } = game
  engine.syncVitals(run, 'p1', true)
  engine.startCombat(run, 'p1', enemy)
  const battle = engine.combatOf(run, 'p1')
  assert.ok(battle, `combat lancé contre ${enemy.templateId}`)
  const stats = { ...battle.enemyStats, enrageDelay: battle.enrageDelay }
  run.combats.length = 0
  return stats
}

/** Points de vie et attaque d'un monstre avant le réglage par carte (règles d'avant le rééquilibrage). */
function untuned(template, mapIndex, difficulty, { secret = false, levelScale = 1 } = {}) {
  // même ordre de calcul que le moteur, pour tomber sur le même arrondi
  const place = levelScale * (1 + Math.max(0, mapIndex) * 0.03) * (secret ? 1.12 : 1)
  const scale = (1 + Math.max(0, (template.level ?? 1) - 15) * 0.02) * place
  return {
    maxHp: Math.floor(template.maxHp * difficulty.enemyHpMultiplier * 1.05 * scale),
    attack: Math.floor(template.attack * difficulty.enemyDamageMultiplier * 1.05 * scale),
  }
}

/** Réglage attendu d'un monstre de base : la valeur de sa carte, dans sa difficulté. */
function basicTuning(mapIndex, difficultyId = 'normal') {
  const lists = game.engine.ENEMY_TUNING.basic[difficultyId]
  return { hp: lists.hp[mapIndex], attack: lists.attack[mapIndex] }
}

/** Réglage attendu d'un boss. */
function bossTuning(mapIndex) {
  const lists = game.engine.ENEMY_TUNING.boss
  return { hp: lists.hp[mapIndex], attack: lists.attack[mapIndex] }
}

/** Campagnes du joueur automatique ; rend les combats contre les monstres de base hors zones secrètes. */
function basicFights({ seeds, profile = PROFILES.normal, options = {} }) {
  const { engine, data } = game
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  const fights = []
  for (const classId of classes) {
    for (const seed of seeds) {
      const result = playCampaign({ engine, data, classId, seed: seed + classes.indexOf(classId) * 17, profile, options })
      for (const fight of result.fights) fights.push({ ...fight, classId })
    }
  }
  return fights
}

/** Moyenne de `pick` par carte. */
const perMap = (fights, pick) => game.data.MAP_ORDER.map((_, index) => mean(fights.filter((fight) => fight.mapIndex === index).map(pick)))

/**
 * Une suite qui monte d'un cran à chaque carte. Le simulateur ne joue que quelques campagnes : une
 * carte peut sembler un peu plus facile que la précédente à `slack` près ; mais chaque groupe de trois
 * cartes est au-dessus du groupe précédent, et les trois dernières bien au-dessus de la première.
 */
function assertRising(values, label, { slack, overall, blocks: byBlocks = true }) {
  for (let index = 1; index < values.length; index += 1) {
    assert.ok(values[index] >= values[index - 1] - slack, `${label}, carte ${index + 1} : ${values[index].toFixed(2)} après ${values[index - 1].toFixed(2)}`)
  }
  const blocks = []
  for (let start = 0; start < values.length; start += 3) blocks.push(mean(values.slice(start, start + 3)))
  blocks.forEach((value, index) => {
    if (index === 0 || !byBlocks) return
    assert.ok(value > blocks[index - 1], `${label}, cartes ${index * 3 + 1} à ${index * 3 + 3} : ${value.toFixed(2)} en moyenne, après ${blocks[index - 1].toFixed(2)}`)
  })
  assert.ok(blocks.at(-1) >= values[0] + overall, `${label} : ${values[0].toFixed(2)} au début, ${blocks.at(-1).toFixed(2)} sur les trois dernières cartes`)
}

test('le réglage couvre toutes les cartes du parcours, dans des bornes raisonnables', () => {
  const { engine, data } = game
  const tuning = engine.ENEMY_TUNING
  const lists = [...DIFFICULTIES.map((id) => [`basic.${id}`, tuning.basic[id]]), ['boss', tuning.boss]]
  for (const [label, entry] of lists) {
    for (const key of ['hp', 'attack']) {
      assert.equal(entry[key].length, data.MAP_ORDER.length, `${label}.${key} : une valeur par carte`)
      assert.ok(entry[key].every((value) => Number.isFinite(value) && value > 0), `${label}.${key}`)
      assert.equal(entry[key][0], 1, `${label}.${key} : la première carte n’est pas touchée`)
    }
    assert.ok(entry.hp.every((value) => value >= 0.5 && value <= 6), `${label} : points de vie`)
    assert.ok(entry.attack.every((value) => value >= 0.15 && value <= 1.5), `${label} : attaque`)
  }
  assert.ok(tuning.boss.hp.every((value) => value >= 1 && value <= 3), 'un boss ne perd jamais de points de vie')
  // un boss qui dure plus longtemps frappe moins fort d'autant : le combat s'allonge sans devenir plus mortel
  data.MAP_ORDER.forEach((mapId, index) => {
    const threat = tuning.boss.hp[index] * tuning.boss.attack[index]
    assert.ok(threat >= 0.97 && threat <= 1.1, `${mapId} : points de vie × attaque du boss = ${threat.toFixed(2)}`)
  })
})

test('les monstres de la première carte restent tels qu’ils étaient, dans chaque difficulté', () => {
  const { engine, data } = game
  for (const difficultyId of DIFFICULTIES) {
    seeded(41, () => {
      const mapId = data.MAP_ORDER[0]
      const run = soloOn(mapId, difficultyId)
      assert.deepEqual(engine.enemyTuning(run, 'p1', false), { hp: 1, attack: 1 }, difficultyId)
      assert.deepEqual(engine.enemyTuning(run, 'p1', true), { hp: 1, attack: 1 }, difficultyId)
      const enemies = run.world.maps[mapId].enemies
      assert.ok(enemies.length >= 4 && enemies.some((enemy) => enemy.isBoss), 'la première carte a ses monstres et son boss')
      for (const enemy of enemies) {
        const before = untuned(data.ENEMY_TEMPLATES[enemy.templateId], 0, data.DIFFICULTY_CONFIG[difficultyId])
        const stats = statsInCombat(run, enemy)
        assert.equal(stats.maxHp, before.maxHp, `${difficultyId} : ${enemy.templateId} garde ses points de vie`)
        assert.equal(stats.attack, before.attack, `${difficultyId} : ${enemy.templateId} garde son attaque`)
        assert.equal(stats.enrageDelay, 1)
      }
    })
  }
})

test('les points de vie des monstres montent à chaque carte, dans chaque difficulté', () => {
  const { engine, data } = game
  for (const difficulty of DIFFICULTIES) {
    // moyenne sur des tirages fixés : certaines cartes tirent une partie de leurs monstres au hasard
    const { hp } = basicStatsByMap({ engine, data, difficulty })
    hp.forEach((value, index) => {
      if (index === 0) return
      // à 6 % près : sur les dernières cartes une partie des monstres (les araignées) est tirée au hasard, la
      // moyenne de douze tirages bouge de quelques points, et tout nouveau tirage dans la création d'une carte
      // déplace ceux-là. Une vraie baisse (un réglage oublié, une carte affaiblie) se voit bien au-delà.
      assert.ok(value >= hp[index - 1] * 0.94, `${difficulty}, carte ${index + 1} : ${Math.round(value)} PV en moyenne après ${Math.round(hp[index - 1])}`)
    })
    assert.ok(hp.at(-1) >= hp[0] * 5, `${difficulty} : ${Math.round(hp[0])} PV au début, ${Math.round(hp.at(-1))} à la fin`)
  }
})

test('au combat, chaque monstre reçoit le réglage de sa carte, dans chaque difficulté', () => {
  const { engine, data } = game
  for (const difficultyId of ['normal', 'hard', 'hardcore']) {
    const difficulty = data.DIFFICULTY_CONFIG[difficultyId]
    data.MAP_ORDER.forEach((mapId, mapIndex) => {
      seeded(3 + mapIndex, () => {
        const run = soloOn(mapId, difficultyId)
        const state = run.world.maps[mapId]
        const label = `${mapId} (${difficultyId})`
        const expected = basicTuning(mapIndex, difficultyId)
        const expectedBoss = bossTuning(mapIndex)
        assert.deepEqual(engine.enemyTuning(run, 'p1', false), expected, label)
        assert.deepEqual(engine.enemyTuning(run, 'p1', true), expectedBoss, label)

        const basic = state.enemies.find((enemy) => !enemy.isBoss)
        const before = untuned(data.ENEMY_TEMPLATES[basic.templateId], mapIndex, difficulty)
        const stats = statsInCombat(run, basic)
        assert.equal(stats.maxHp, Math.floor(before.maxHp * expected.hp), `${label} : points de vie de ${basic.templateId}`)
        assert.equal(stats.attack, Math.floor(before.attack * expected.attack), `${label} : attaque de ${basic.templateId}`)
        assert.equal(stats.enrageDelay, 1, 'un monstre de base ne retarde rien')

        const boss = state.enemies.find((enemy) => enemy.isBoss)
        if (!boss) return
        const bossBefore = untuned(data.ENEMY_TEMPLATES[boss.templateId], mapIndex, difficulty)
        const bossStats = statsInCombat(run, boss)
        assert.equal(bossStats.maxHp, Math.floor(bossBefore.maxHp * expectedBoss.hp), `${label} : points de vie du boss`)
        assert.equal(bossStats.attack, Math.floor(bossBefore.attack * expectedBoss.attack), `${label} : attaque du boss`)
        assert.equal(bossStats.enrageDelay, expectedBoss.hp)
      })
    })
  }
})

test('un boss reste plus coriace que les monstres de sa carte', () => {
  const { data } = game
  data.MAP_ORDER.forEach((mapId, mapIndex) => {
    seeded(11 + mapIndex, () => {
      const run = soloOn(mapId)
      const state = run.world.maps[mapId]
      const boss = state.enemies.find((enemy) => enemy.isBoss)
      if (!boss) return
      const toughest = Math.max(...state.enemies.filter((enemy) => !enemy.isBoss).map((enemy) => statsInCombat(run, enemy).maxHp))
      const bossHp = statsInCombat(run, boss).maxHp
      assert.ok(bossHp >= toughest * 1.15, `${mapId} : boss ${bossHp} PV, monstre le plus coriace ${toughest} PV`)
    })
  })
})

test('le tutoriel n’est pas touché ; une zone secrète prend le réglage de la carte d’où l’on vient', () => {
  const { engine, data } = game
  // deux chemins vers le tutoriel : celui du jeu (le héros y est posé d'emblée) et un passage à pied
  // depuis une carte avancée, où le réglage s'applique en entier
  const enterLikeTheGame = (run) => {
    const me = engine.playerOf(run, 'p1')
    const start = data.MAPS[data.TUTORIAL_MAP_ID].start
    me.mapId = data.TUTORIAL_MAP_ID
    me.position = { ...start }
    run.metadata.isTutorial = true
    engine.revealAround(run, data.TUTORIAL_MAP_ID, start.x, start.y, 3)
  }
  const enterOnFoot = (run) => engine.navigateToMap(run, 'p1', data.TUTORIAL_MAP_ID)
  const advanced = 6
  for (const [label, enter, from] of [['comme le jeu', enterLikeTheGame, 0], ['à pied', enterOnFoot, advanced]]) {
    seeded(5, () => {
      const run = soloOn(data.MAP_ORDER[from])
      enter(run)
      assert.equal(engine.currentMap(run, 'p1').id, data.TUTORIAL_MAP_ID, label)
      assert.deepEqual(engine.enemyTuning(run, 'p1', false), { hp: 1, attack: 1 }, label)
      assert.deepEqual(engine.enemyTuning(run, 'p1', true), { hp: 1, attack: 1 }, label)
      const enemies = run.world.maps[data.TUTORIAL_MAP_ID].enemies
      assert.ok(enemies.length >= 2, 'le tutoriel a un mannequin et un boss')
      for (const enemy of enemies) {
        const before = untuned(data.ENEMY_TEMPLATES[enemy.templateId], from, data.DIFFICULTY_CONFIG.normal, { secret: true })
        const stats = statsInCombat(run, enemy)
        assert.equal(stats.maxHp, before.maxHp, `${label} : ${enemy.templateId} garde ses points de vie`)
        assert.equal(stats.attack, before.attack, `${label} : ${enemy.templateId} garde son attaque`)
        assert.equal(stats.enrageDelay, 1)
      }
    })
  }
  // zone secrète : pendant la montée (deuxième carte) comme une fois le réglage complet
  for (const index of [1, advanced]) {
    seeded(6 + index, () => {
      const run = soloOn(data.MAP_ORDER[index])
      const dungeon = engine.generateProceduralSecretDungeon(run, 'p1')
      engine.navigateToMap(run, 'p1', dungeon)
      assert.equal(engine.currentMap(run, 'p1').id, dungeon)
      assert.deepEqual(engine.enemyTuning(run, 'p1', false), basicTuning(index))
      assert.deepEqual(engine.enemyTuning(run, 'p1', true), bossTuning(index))
      assert.ok(basicTuning(index).hp > 1.2, 'le réglage y est bien à l’œuvre')

      const map = engine.currentMap(run, 'p1')
      const enemies = run.world.maps[dungeon].enemies
      assert.ok(enemies.some((enemy) => !enemy.isBoss), 'la zone secrète a des monstres de base')
      for (const enemy of enemies) {
        const before = untuned(data.ENEMY_TEMPLATES[enemy.templateId], index, data.DIFFICULTY_CONFIG.normal, { secret: true, levelScale: map.levelScale ?? 1 })
        const stats = statsInCombat(run, enemy)
        const factors = engine.enemyTuning(run, 'p1', enemy.isBoss)
        assert.equal(stats.maxHp, Math.floor(before.maxHp * factors.hp), `zone secrète : points de vie de ${enemy.templateId}`)
        assert.equal(stats.attack, Math.floor(before.attack * factors.attack), `zone secrète : attaque de ${enemy.templateId}`)
      }
    })
  }
})

test('un monstre qu’on fuit reste blessé dans la même proportion', () => {
  const { engine, data } = game
  for (const mapIndex of [0, 3, 9, 14]) {
    seeded(20 + mapIndex, () => {
      const mapId = data.MAP_ORDER[mapIndex]
      const run = soloOn(mapId)
      const me = engine.playerOf(run, 'p1')
      const enemy = run.world.maps[mapId].enemies.find((entry) => !entry.isBoss)
      engine.startCombat(run, 'p1', enemy)
      let battle = engine.combatOf(run, 'p1')
      const maxHp = battle.enemyStats.maxHp
      battle.enemyHp = Math.floor(maxHp * 0.4)
      battle.enemyStats.attack = 1 // le héros de niveau 1 doit survivre à ses essais de fuite, même sur une carte avancée
      let fled = false
      for (let guard = 0; guard < 200 && !fled; guard += 1) {
        battle = engine.combatOf(run, 'p1')
        engine.syncVitals(run, 'p1', true)
        if (battle.actor === 'enemy') {
          engine.runEnemyTurn(run, 'p1')
          // le monstre ne doit pas avoir changé de points de vie entre-temps (soin, poison…)
          if (engine.combatOf(run, 'p1')) engine.combatOf(run, 'p1').enemyHp = Math.floor(maxHp * 0.4)
          continue
        }
        const result = engine.fleeCombat(run, 'p1')
        if (!result.ok) engine.endPlayerTurn(run, 'p1')
        fled = Boolean(result.success)
      }
      assert.ok(fled, `${mapId} : fuite réussie`)
      assert.equal(engine.combatOf(run, 'p1'), null)
      assert.equal(enemy.alive, true)
      assert.ok(enemy.currentHp <= data.ENEMY_TEMPLATES[enemy.templateId].maxHp, 'la carte garde les points de vie à l’échelle de la fiche du monstre')

      me.position = { x: enemy.x, y: enemy.y }
      engine.startCombat(run, 'p1', enemy)
      const again = engine.combatOf(run, 'p1')
      assert.equal(again.enemyStats.maxHp, maxHp)
      const ratio = again.enemyHp / maxHp
      assert.ok(ratio > 0.36 && ratio < 0.44, `${mapId} : le monstre repart à ${Math.round(ratio * 100)} % de ses points de vie (40 % attendus)`)
    })
  }
})

test('un boss aux points de vie relevés perd patience plus tard', () => {
  const { engine, data } = game
  // le Titan de la forge de la sixième carte : colère au tour 12 d'origine
  seeded(31, () => {
    const mapIndex = 5
    const mapId = data.MAP_ORDER[mapIndex]
    const run = soloOn(mapId)
    const boss = run.world.maps[mapId].enemies.find((enemy) => enemy.isBoss)
    const pattern = data.ENEMY_TEMPLATES[boss.templateId].pattern
    assert.ok(pattern?.enrage, 'ce boss a une colère')
    const factor = bossTuning(mapIndex).hp
    assert.ok(factor > 1.2, 'et ses points de vie sont relevés')
    const expected = Math.round(pattern.enrage.turn * factor)

    engine.startCombat(run, 'p1', boss)
    let enragedAt = null
    for (let guard = 0; guard < 200 && enragedAt == null; guard += 1) {
      const battle = engine.combatOf(run, 'p1')
      assert.ok(battle, 'le combat continue')
      // personne ne meurt : le héros se soigne, le boss aussi
      engine.syncVitals(run, 'p1', true)
      battle.enemyHp = battle.enemyStats.maxHp
      battle.playerEffects = []
      if (battle.actor === 'enemy') {
        const turn = battle.turn
        engine.runEnemyTurn(run, 'p1')
        if (battle.enraged) enragedAt = turn
      } else {
        engine.endPlayerTurn(run, 'p1')
      }
    }
    assert.ok(enragedAt != null, 'le boss finit par se mettre en colère')
    assert.ok(enragedAt >= expected, `colère au tour ${enragedAt}, pas avant le tour ${expected}`)
    assert.ok(enragedAt <= expected + 1, `colère au tour ${enragedAt}, attendue vers le tour ${expected}`)
    assert.ok(enragedAt > pattern.enrage.turn + 2, 'plus tard qu’avant le rééquilibrage')
  })
})

test('l’escalier : comme avant au début, puis chaque carte un peu plus longue et un peu plus coûteuse', () => {
  const { data } = game
  const fights = basicFights({ seeds: [101, 202, 303] })
  const basic = fights.filter((fight) => !fight.boss && !fight.secret)
  assert.ok(basic.length > 1500, `${basic.length} combats mesurés`)
  // un combat perdu s'arrête avant son terme : la durée se mesure sur les combats gagnés
  const turns = perMap(basic.filter((fight) => fight.won), (fight) => fight.turns)
  const lost = perMap(basic, (fight) => fight.hpLost)

  // la première carte se joue comme avant le rééquilibrage : deux tours, sans grand danger
  assert.ok(turns[0] <= 2.2, `première carte : ${turns[0].toFixed(2)} tours en moyenne`)
  assert.ok(lost[0] <= 0.13, `première carte : un combat coûte ${Math.round(lost[0] * 100)} % des points de vie en moyenne`)

  // puis un cran de plus à chaque carte, en durée comme en coût
  assertRising(turns, 'tours du joueur', { slack: 0.45, overall: 3.5 })
  assertRising(lost, 'points de vie perdus', { slack: 0.045, overall: 0.18 })

  data.MAP_ORDER.forEach((mapId, mapIndex) => {
    const summary = summarize(basic.filter((fight) => fight.mapIndex === mapIndex), 4)
    assert.ok(summary.winRate >= (mapIndex <= 12 ? 0.97 : 0.85), `${mapId} : ${Math.round(summary.winRate * 100)} % de victoires`)
    assert.ok(summary.turnsMedian <= 8, `${mapId} : médiane de ${summary.turnsMedian} tours, pas interminable`)
    // la cible décidée plus tôt : au moins quatre tours une fois passé le début
    if (mapIndex >= 5) assert.ok(summary.turnsMedian >= 4, `${mapId} : médiane de ${summary.turnsMedian} tours`)
  })

  // chaque classe suit la même pente, les plus lentes sans tomber dans l'interminable
  for (const classId of data.CLASS_DEFINITIONS.map((entry) => entry.id)) {
    const mine = basic.filter((fight) => fight.classId === classId)
    const early = mean(mine.filter((fight) => fight.mapIndex <= 2).map((fight) => fight.turns))
    const late = mean(mine.filter((fight) => fight.mapIndex >= 10 && fight.mapIndex <= 12).map((fight) => fight.turns))
    // (le druide a la pente la plus douce : de +1,1 à +1,9 tour selon les graines, mesuré sur cinq jeux de
    // trois campagnes ; les autres classes gagnent de 3,5 à 5 tours)
    assert.ok(late > early + 1, `${classId} : ${early.toFixed(1)} tours au début, ${late.toFixed(1)} vers la treizième carte`)
    assert.ok(late <= 10, `${classId} : ${late.toFixed(1)} tours vers la treizième carte`)
  }

  // et un boss dure nettement plus qu'un monstre de sa carte, tant qu'on est de taille à l'affronter
  const bosses = fights.filter((fight) => fight.boss && !fight.secret)
  for (let mapIndex = 1; mapIndex <= 7; mapIndex += 1) {
    const summary = summarize(bosses.filter((fight) => fight.mapIndex === mapIndex), 4)
    assert.ok(summary.turnsMedian >= turns[mapIndex] + 1, `boss de ${data.MAP_ORDER[mapIndex]} : médiane de ${summary.turnsMedian} tours, ${turns[mapIndex].toFixed(1)} pour ses monstres`)
  }
})

test('un joueur très optimisé va plus vite, mais l’escalier monte aussi pour lui', () => {
  // (trois campagnes par classe : avec deux, une seule carte chanceuse suffisait à fausser la marche)
  const fights = basicFights({ seeds: [404, 505, 606], profile: PROFILES.optimise })
  const basic = fights.filter((fight) => !fight.boss && !fight.secret)
  const turns = perMap(basic.filter((fight) => fight.won), (fight) => fight.turns)
  assertRising(turns, 'tours du joueur optimisé', { slack: 0.4, overall: 2.5 })
  const settled = basic.filter((fight) => fight.mapIndex >= 5).map((fight) => fight.turns).sort((a, b) => a - b)
  assert.ok(quantile(settled, 0.5) >= 4, `médiane de ${quantile(settled, 0.5)} tours à partir de la sixième carte`)
  assert.ok(settled.filter((value) => value <= 1).length / settled.length <= 0.02, 'plus de monstre tué en un tour')
})

test('en difficile et en hardcore aussi : comme avant au début, puis un cran de plus à chaque carte', () => {
  const { data } = game
  // hardcore : la mort y est définitive et le premier boss arrête presque toutes les campagnes ; pour
  // mesurer la suite, le simulateur laisse la campagne continuer (le combat reste compté comme perdu)
  const cases = [
    // en hardcore la mort est définitive : le danger d'un combat y monte à peine, la marche passe par la durée
    ['difficile', { difficulte: 'hard' }, [606, 707, 1606], { turns: 2.6, lost: 0.2 }, { slack: 0.045, overall: 0.1 }, 0.7],
    // (en hardcore on ne compte que les combats gagnés, et le joueur automatique en perd beaucoup sur les
    // dernières cartes : la durée moyenne y saute d'une carte à l'autre, d'où une marge plus large)
    ['hardcore', { difficulte: 'hardcore', immortel: true }, [808, 909, 1808, 2808, 3808], { turns: 3.2, lost: 0.26 }, { slack: 0.07, overall: 0.015, blocks: false }, 1.2],
  ]
  for (const [name, options, seeds, first, danger, turnsSlack] of cases) {
    const basic = basicFights({ seeds, options }).filter((fight) => !fight.boss && !fight.secret)
    assert.ok(basic.length > 1000, `${basic.length} combats mesurés en ${name}`)
    // le joueur automatique atteint rarement les dernières cartes en hardcore : on ne juge que les
    // cartes où il a livré assez de combats pour que la moyenne veuille dire quelque chose
    const counts = data.MAP_ORDER.map((_, index) => basic.filter((fight) => fight.mapIndex === index).length)
    const reached = counts.findIndex((count) => count < 60)
    const judged = reached < 0 ? counts.length : reached
    assert.ok(judged >= 13, `${name} : assez de combats sur ${judged} cartes seulement`)
    const turns = perMap(basic.filter((fight) => fight.won), (fight) => fight.turns).slice(0, judged)
    const lost = perMap(basic, (fight) => fight.hpLost).slice(0, judged)
    assert.ok(turns[0] <= first.turns, `${name}, première carte : ${turns[0].toFixed(2)} tours`)
    assert.ok(lost[0] <= first.lost, `${name}, première carte : ${Math.round(lost[0] * 100)} % des points de vie`)
    assertRising(turns, `${name}, tours du joueur`, { slack: turnsSlack, overall: 2.5 })
    assertRising(lost, `${name}, points de vie perdus`, danger)
    data.MAP_ORDER.slice(0, judged).forEach((mapId, mapIndex) => {
      const summary = summarize(basic.filter((fight) => fight.mapIndex === mapIndex), 4)
      assert.ok(summary.winRate >= (mapIndex <= 12 ? 0.95 : 0.82), `${name}, ${mapId} : ${Math.round(summary.winRate * 100)} % de victoires`)
      assert.ok(summary.turnsMedian <= 8, `${name}, ${mapId} : médiane de ${summary.turnsMedian} tours`)
    })
  }
})
