/**
 * Rééquilibrage du solo : les monstres du début restent tels qu'ils étaient ; ensuite le réglage
 * monte carte après carte, jusqu'à ce qu'un monstre de base tienne au moins quatre tours du joueur.
 * Un boss reste plus coriace que les monstres de sa carte, et le réglage s'applique là où il faut.
 * Les mesures viennent du simulateur (tests/engine/sim/) : npm run sim:balance pour le détail.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seeded, useGame } from './lib/harness.mjs'
import { PROFILES, mean, playCampaign, quantile, summarize } from './sim/balance-lib.mjs'

const game = useGame()

/** Campagne solo dont le héros est posé sur la carte `mapId`. */
function soloOn(mapId, difficulty = 'normal') {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty })
  if (mapId !== data.MAP_ORDER[0]) engine.navigateToMap(run, 'p1', mapId)
  return run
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

/** Un multiplicateur complet ramené à la part du réglage qui vaut sur cette carte. */
const eased = (full, mapIndex) => full ** game.engine.ENEMY_TUNING.ramp[mapIndex]

/** Rangs des cartes où le réglage s'applique en entier. */
const fullMaps = () => game.engine.ENEMY_TUNING.ramp.flatMap((share, index) => (share === 1 ? [index] : []))

/** Réglage attendu d'un monstre de base : celui de la carte, corrigé selon la difficulté. */
function basicTuning(mapIndex, difficultyId = 'normal') {
  const tuning = game.engine.ENEMY_TUNING
  const byDifficulty = tuning.basicByDifficulty[difficultyId] ?? { hp: 1, attack: 1 }
  return {
    hp: eased(tuning.basicHp[mapIndex], mapIndex) * eased(byDifficulty.hp, mapIndex),
    attack: eased(tuning.basicAttack[mapIndex], mapIndex) * eased(byDifficulty.attack, mapIndex),
  }
}

/** Réglage attendu d'un boss. */
function bossTuning(mapIndex) {
  const tuning = game.engine.ENEMY_TUNING
  return { hp: eased(tuning.bossHp[mapIndex], mapIndex), attack: eased(tuning.bossAttack[mapIndex], mapIndex) }
}

test('le réglage couvre toutes les cartes du parcours, dans des bornes raisonnables', () => {
  const { engine, data } = game
  const tuning = engine.ENEMY_TUNING
  for (const key of ['ramp', 'basicHp', 'basicAttack', 'bossHp', 'bossAttack']) {
    assert.equal(tuning[key].length, data.MAP_ORDER.length, `${key} : une valeur par carte`)
    assert.ok(tuning[key].every((value) => Number.isFinite(value) && value >= 0), key)
  }
  // la montée : rien sur la première carte, jamais en arrière, tout le réglage sur l'essentiel du parcours
  assert.equal(tuning.ramp[0], 0, 'les monstres de la première carte restent tels qu’ils étaient')
  assert.ok(tuning.ramp.every((value) => value <= 1), 'une part du réglage, entre 0 et 1')
  assert.ok(tuning.ramp.every((value, index) => index === 0 || value >= tuning.ramp[index - 1]), 'la montée ne redescend pas')
  assert.equal(tuning.ramp.at(-1), 1, 'tout le réglage s’applique en fin de parcours')
  assert.ok(fullMaps().length >= data.MAP_ORDER.length / 2, 'le réglage complet vaut sur la plus grande partie du parcours')

  assert.ok(tuning.basicHp.every((value) => value >= 1 && value <= 6), 'les monstres de base ne perdent pas de points de vie')
  assert.ok(tuning.bossHp.every((value) => value >= 1 && value <= 3), 'les boss non plus')
  assert.ok(tuning.basicAttack.every((value) => value >= 0.6 && value <= 1), 'attaque des monstres de base')
  assert.ok(tuning.bossAttack.every((value) => value >= 0.5 && value <= 1), 'attaque des boss')
  // un boss qui dure plus longtemps frappe moins fort d'autant : le combat s'allonge sans devenir plus mortel
  data.MAP_ORDER.forEach((mapId, index) => {
    const threat = tuning.bossHp[index] * tuning.bossAttack[index]
    assert.ok(threat >= 0.97 && threat <= 1.1, `${mapId} : points de vie × attaque du boss = ${threat.toFixed(2)}`)
    const now = bossTuning(index)
    assert.ok(now.hp * now.attack >= 0.97 && now.hp * now.attack <= 1.1, `${mapId} : pareil pendant la montée`)
  })
  // la correction par difficulté ne concerne que des difficultés qui existent, et ne fait qu'adoucir
  assert.equal(tuning.basicByDifficulty.normal, undefined, 'la difficulté normale sert de référence')
  for (const [difficultyId, factors] of Object.entries(tuning.basicByDifficulty)) {
    assert.ok(data.DIFFICULTY_CONFIG[difficultyId], `difficulté ${difficultyId}`)
    assert.ok(factors.hp >= 0.6 && factors.hp < 1 && factors.attack >= 0.6 && factors.attack < 1, difficultyId)
    // un monstre de base y reste au moins aussi solide et aussi dangereux qu'en normal
    assert.ok(factors.hp * data.DIFFICULTY_CONFIG[difficultyId].enemyHpMultiplier >= 1, `${difficultyId} : points de vie`)
    assert.ok(factors.attack * data.DIFFICULTY_CONFIG[difficultyId].enemyDamageMultiplier >= 1, `${difficultyId} : attaque`)
  }
})

test('les monstres du début restent tels qu’ils étaient, puis le réglage monte carte après carte', () => {
  const { engine, data } = game
  // première carte : monstres de base et boss exactement comme avant le rééquilibrage, dans chaque difficulté
  for (const difficultyId of ['normal', 'hard', 'hardcore']) {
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

  // ensuite : chaque carte un peu plus que la précédente, sans à-coup, jusqu'au réglage complet
  const firstFull = fullMaps()[0]
  assert.ok(firstFull >= 2 && firstFull <= 6, `le réglage complet arrive à la carte ${firstFull + 1}`)
  for (const difficultyId of ['normal', 'hard', 'hardcore']) {
    let previous = { hp: 1, attack: 1 }
    for (let mapIndex = 1; mapIndex <= firstFull; mapIndex += 1) {
      const current = basicTuning(mapIndex, difficultyId)
      const label = `${difficultyId}, carte ${mapIndex + 1}`
      assert.ok(current.hp >= previous.hp * 1.15, `${label} : points de vie ×${current.hp.toFixed(2)} après ×${previous.hp.toFixed(2)}`)
      assert.ok(current.hp <= previous.hp * 1.7, `${label} : pas plus de 70 % de points de vie en plus d’une carte à la suivante`)
      assert.ok(current.attack < previous.attack, `${label} : l’attaque baisse à mesure que les combats s’allongent`)
      previous = current
    }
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
  const advanced = fullMaps()[0]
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

test('la cible : comme avant au début, puis au moins quatre tours du joueur par monstre de base', () => {
  const { engine, data } = game
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  const fights = []
  for (const classId of classes) {
    for (const seed of [101, 202, 303]) {
      const result = playCampaign({ engine, data, classId, seed: seed + classes.indexOf(classId) * 17, profile: PROFILES.normal })
      for (const fight of result.fights) fights.push({ ...fight, classId })
    }
  }
  const basic = fights.filter((fight) => !fight.boss && !fight.secret)
  assert.ok(basic.length > 1500, `${basic.length} combats mesurés`)
  const full = new Set(fullMaps())
  const firstFull = Math.min(...full)
  const on = (mapIndex) => summarize(basic.filter((fight) => fight.mapIndex === mapIndex), 4)
  const turns = (list) => list.map((fight) => fight.turns).sort((a, b) => a - b)

  // la première carte se joue comme avant le rééquilibrage : deux tours, sans grand danger
  const first = on(0)
  assert.ok(first.turnsMedian <= 3, `première carte : médiane de ${first.turnsMedian} tours`)
  assert.ok(first.hpLost <= 0.2, `première carte : un combat coûte ${Math.round(first.hpLost * 100)} % des points de vie en moyenne`)

  // puis les combats s'allongent carte après carte, jusqu'au réglage complet
  for (let mapIndex = 1; mapIndex <= firstFull; mapIndex += 1) {
    const before = on(mapIndex - 1).turnsMean
    const now = on(mapIndex).turnsMean
    assert.ok(now >= before + 0.2, `carte ${mapIndex + 1} : ${now.toFixed(1)} tours en moyenne après ${before.toFixed(1)}`)
  }

  data.MAP_ORDER.forEach((mapId, mapIndex) => {
    const summary = on(mapIndex)
    assert.ok(summary.turnsMedian <= 6, `${mapId} : médiane de ${summary.turnsMedian} tours, pas interminable`)
    // les dernières cartes sont au-dessus du niveau qu'on atteint en jouant simplement : on y perd parfois
    assert.ok(summary.winRate >= (mapIndex <= 12 ? 0.98 : 0.7), `${mapId} : ${Math.round(summary.winRate * 100)} % de victoires`)
    if (mapIndex <= 12) assert.ok(summary.hpLost <= 0.3, `${mapId} : un combat coûte ${Math.round(summary.hpLost * 100)} % des points de vie en moyenne`)
    if (!full.has(mapIndex)) return
    assert.ok(summary.turnsMedian >= 4, `${mapId} : médiane de ${summary.turnsMedian} tours`)
    assert.ok(summary.underTarget <= 0.35, `${mapId} : ${Math.round(summary.underTarget * 100)} % des combats en moins de 4 tours`)
    // sur les dernières cartes, les combats les plus courts sont des défaites : on ne les juge pas là-dessus
    if (mapIndex <= 12) assert.ok(summary.turnsP10 >= 3, `${mapId} : les combats les plus courts durent ${summary.turnsP10} tours`)
  })

  // une fois le réglage complet : chaque classe, et l'ensemble des combats
  const settled = basic.filter((fight) => full.has(fight.mapIndex))
  for (const classId of classes) {
    const mine = turns(settled.filter((fight) => fight.classId === classId))
    assert.ok(quantile(mine, 0.5) >= 4, `${classId} : médiane de ${quantile(mine, 0.5)} tours`)
    assert.ok(quantile(mine, 0.5) <= 8, `${classId} : médiane de ${quantile(mine, 0.5)} tours, pas interminable`)
  }
  const all = turns(settled)
  assert.ok(all.filter((value) => value >= 4).length / all.length >= 0.75, 'au moins trois combats sur quatre durent quatre tours ou plus')

  // et un boss dure nettement plus qu'un monstre de base, tant qu'on est de taille à l'affronter
  const bosses = fights.filter((fight) => fight.boss && !fight.secret)
  for (let mapIndex = firstFull; mapIndex <= 7; mapIndex += 1) {
    const summary = summarize(bosses.filter((fight) => fight.mapIndex === mapIndex), 4)
    assert.ok(summary.turnsMedian >= 6, `boss de ${data.MAP_ORDER[mapIndex]} : médiane de ${summary.turnsMedian} tours`)
  }
})

test('un joueur très optimisé va plus vite, sans retomber à un ou deux tours passé le début', () => {
  const { engine, data } = game
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  const fights = []
  for (const classId of classes) {
    for (const seed of [404, 505]) {
      const result = playCampaign({ engine, data, classId, seed: seed + classes.indexOf(classId) * 17, profile: PROFILES.optimise })
      fights.push(...result.fights)
    }
  }
  const full = new Set(fullMaps())
  const settled = fights.filter((fight) => !fight.boss && !fight.secret && full.has(fight.mapIndex))
  const turns = settled.map((fight) => fight.turns).sort((a, b) => a - b)
  assert.ok(turns.length > 800, `${turns.length} combats mesurés`)
  assert.ok(quantile(turns, 0.5) >= 4, `médiane de ${quantile(turns, 0.5)} tours`)
  assert.ok(turns.filter((value) => value <= 2).length / turns.length <= 0.2, 'les combats en un ou deux tours restent l’exception')
  assert.ok(turns.filter((value) => value <= 1).length / turns.length <= 0.02, 'plus de monstre tué en un tour')
})

test('en difficile et en hardcore, la cible tient sans rendre les monstres de base plus mortels', () => {
  const { engine, data } = game
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  const full = new Set(fullMaps())
  const campaigns = (options, seeds) => {
    const fights = []
    for (const classId of classes) {
      for (const seed of seeds) {
        const result = playCampaign({ engine, data, classId, seed: seed + classes.indexOf(classId) * 17, profile: PROFILES.normal, options })
        fights.push(...result.fights)
      }
    }
    return fights.filter((fight) => !fight.boss && !fight.secret)
  }

  const hard = campaigns({ difficulte: 'hard' }, [606, 707])
  assert.ok(hard.length > 1000, `${hard.length} combats mesurés en difficile`)
  // hardcore : la mort y est définitive et le premier boss arrête presque toutes les campagnes ; pour
  // mesurer la suite, le simulateur laisse la campagne continuer (le combat reste compté comme perdu)
  const hardcore = campaigns({ difficulte: 'hardcore', immortel: true }, [808, 909])
  assert.ok(hardcore.length > 1000, `${hardcore.length} combats mesurés en hardcore`)

  // sans la correction par difficulté, un combat y durerait 6 à 7 tours et coûterait plus du quart des points de vie
  for (const [name, list, lost, length] of [['difficile', hard, 0.26, 5.8], ['hardcore', hardcore, 0.27, 6.1]]) {
    const settled = list.filter((fight) => full.has(fight.mapIndex) && fight.mapIndex <= 12)
    const average = mean(settled.map((fight) => fight.turns))
    assert.ok(average <= length, `${name} : ${average.toFixed(1)} tours en moyenne une fois le réglage complet`)
    data.MAP_ORDER.forEach((mapId, mapIndex) => {
      if (mapIndex > 12) return
      const summary = summarize(list.filter((fight) => fight.mapIndex === mapIndex), 4)
      const label = `${name}, ${mapId}`
      assert.ok(summary.winRate >= 0.95, `${label} : ${Math.round(summary.winRate * 100)} % de victoires`)
      // pendant la montée, la troisième carte est la plus rude, comme avant le rééquilibrage
      assert.ok(summary.hpLost <= (full.has(mapIndex) ? lost : 0.32), `${label} : un combat coûte ${Math.round(summary.hpLost * 100)} % des points de vie en moyenne`)
      if (!full.has(mapIndex)) return
      assert.ok(summary.winRate >= 0.97, `${label} : ${Math.round(summary.winRate * 100)} % de victoires`)
      assert.ok(summary.turnsMedian >= 4 && summary.turnsMedian <= 7, `${label} : médiane de ${summary.turnsMedian} tours`)
      assert.ok(summary.underTarget <= 0.35, `${label} : ${Math.round(summary.underTarget * 100)} % des combats en moins de 4 tours`)
    })
  }
})
