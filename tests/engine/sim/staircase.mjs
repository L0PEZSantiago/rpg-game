/**
 * L'escalier des monstres : la règle de l'utilisateur pour la difficulté du solo, et le calcul du
 * réglage du moteur (ENEMY_TUNING dans src/game/engine.js) qui la suit.
 *
 *   « première map oui puis à chaque prochain niveau les monstres doivent monter d'un cran »
 *
 * La première carte reste telle qu'elle était. Ensuite, pour un joueur ordinaire (le profil « normal »
 * du simulateur), chaque carte demande un peu plus de tours du joueur contre un monstre de base et
 * coûte un peu plus de points de vie que la précédente. Les marches sont données ci-dessous ; le point
 * de départ est mesuré sur la première carte, que rien ne touche.
 *
 *   npm run sim:balance -- --calibrer           calcule le réglage et l'affiche, à recopier dans le moteur
 *   npm run sim:balance -- --calibrer --runs=6  plus vite, moins précis (10 campagnes par classe sinon)
 */
import { installDeterminism } from '../lib/seed.mjs'
import { PROFILES, mean, playCampaign } from './balance-lib.mjs'

export const STAIRCASE = {
  /*
   * Hausse du nombre moyen de tours du joueur d'une carte à la suivante, en difficulté normale : une
   * valeur par marche (de la carte 1 à la 2, de la 2 à la 3…). Marches plus hautes au début, où le
   * héros va encore vite, puis régulières.
   */
  turnSteps: [0.6, 0.6, 0.5, 0.4, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2],
  /** En difficile et en hardcore, les mêmes marches de tours, un peu plus basses (le départ y est plus haut). */
  turnScale: { normal: 1, hard: 0.9, hardcore: 0.8 },
  /**
   * Hausse de la part des points de vie perdue par combat, à chaque carte. En hardcore la mort est
   * définitive : le danger d'un combat y monte à peine, la marche passe surtout par la durée.
   */
  hpLostStep: { normal: 0.015, hard: 0.013, hardcore: 0.004 },
  /**
   * Les points de vie, que le joueur voit sur la plaque du monstre, ne redescendent pas : en moyenne,
   * un monstre de base a au moins ce multiple des points de vie de ceux de la carte précédente. Là où
   * cela rend une carte plus dure que sa marche, elle reste plus dure. L'attaque n'a pas de plancher :
   * les monstres de fin de parcours font mal par leurs effets (poison, toile…) plus que par leur
   * attaque brute, et la marche des points de vie perdus mesure déjà le danger.
   */
  statFloor: 1,
  /** Un boss a au moins ce multiple des points de vie du monstre de base le plus coriace de sa carte. */
  bossOverBasic: 1.25,
}

/** Ce que doit donner chaque carte, à partir de la première, mesurée : { turns: [..], hpLost: [..] }. */
export function staircaseTargets(difficulty, first, mapCount) {
  const turns = [first.turns]
  const hpLost = [first.hpLost]
  const scale = STAIRCASE.turnScale[difficulty] ?? 1
  const step = STAIRCASE.hpLostStep[difficulty] ?? STAIRCASE.hpLostStep.normal
  for (let index = 1; index < mapCount; index += 1) {
    const rise = STAIRCASE.turnSteps[Math.min(index - 1, STAIRCASE.turnSteps.length - 1)]
    turns.push(turns[index - 1] + rise * scale)
    hpLost.push(hpLost[index - 1] + step)
  }
  return { turns, hpLost }
}

/** Mesure carte par carte : tours moyens et points de vie perdus (moyenne) contre les monstres de base. */
export function measureMaps({ engine, data, difficulty, runs, seeds = 1000 }) {
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  const options = difficulty === 'hardcore' ? { difficulte: 'hardcore', immortel: true } : { difficulte: difficulty }
  const fights = []
  classes.forEach((classId, classIndex) => {
    for (let r = 0; r < runs; r += 1) {
      const result = playCampaign({ engine, data, classId, seed: seeds + classIndex * 97 + r * 7919, profile: PROFILES.normal, options })
      fights.push(...result.fights)
    }
  })
  const basic = fights.filter((fight) => !fight.boss && !fight.secret)
  const perMap = data.MAP_ORDER.map((_, index) => basic.filter((fight) => fight.mapIndex === index))
  return {
    turns: perMap.map((list) => mean(list.map((fight) => fight.turns))),
    hpLost: perMap.map((list) => mean(list.map((fight) => fight.hpLost))),
    wins: perMap.map((list) => mean(list.map((fight) => (fight.won ? 1 : 0)))),
    enemyHp: perMap.map((list) => mean(list.map((fight) => fight.enemyHp))),
    enemyAttack: perMap.map((list) => mean(list.map((fight) => fight.enemyAttack))),
    fights: perMap.map((list) => list.length),
  }
}

const round = (value, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits

/**
 * Règle les monstres de base d'une difficulté pour suivre l'escalier, en modifiant sur place
 * engine.ENEMY_TUNING.basic[difficulty]. Les tours dépendent surtout des points de vie du monstre,
 * les points de vie perdus de son attaque multipliée par la durée du combat : on corrige les deux
 * ensemble, carte par carte, jusqu'à tomber juste (chaque carte se mesure indépendamment, puisque le
 * simulateur rend au héros ses points de vie avant chaque combat).
 */
export function calibrateBasic({ engine, data, difficulty, runs = 10, iterations = 10, log = () => {} }) {
  const lists = engine.ENEMY_TUNING.basic[difficulty]
  // en hardcore, une mort compte comme la perte de tous ses points de vie : la mesure est plus bruyante
  const damping = difficulty === 'hardcore' ? 0.6 : 1
  runs = difficulty === 'hardcore' ? Math.round(runs * 1.6) : runs
  const mapCount = data.MAP_ORDER.length
  let targets = null
  for (let iteration = 1; iteration <= iterations; iteration += 1) {
    const measured = measureMaps({ engine, data, difficulty, runs })
    if (!targets) targets = staircaseTargets(difficulty, { turns: measured.turns[0], hpLost: measured.hpLost[0] }, mapCount)
    let worst = 0
    let worstMap = 0
    for (let index = 1; index < mapCount; index += 1) {
      const gap = Math.max(Math.abs(measured.turns[index] - targets.turns[index]) / 0.1, Math.abs(measured.hpLost[index] - targets.hpLost[index]) / 0.012)
      if (gap > worst) {
        worst = gap
        worstMap = index
      }
      // un combat compte une demi-manche d'arrondi : les tours suivent (points de vie − ½) à peu près en proportion
      const turnRatio = Math.max(0.2, targets.turns[index] - 0.5) / Math.max(0.2, measured.turns[index] - 0.5)
      const hpRatio = Math.max(0.005, targets.hpLost[index]) / Math.max(0.005, measured.hpLost[index])
      lists.hp[index] = round(Math.max(0.3, lists.hp[index] * turnRatio ** (0.85 * damping)), 3)
      lists.attack[index] = round(Math.max(0.15, lists.attack[index] * (hpRatio / (targets.turns[index] / measured.turns[index])) ** (0.75 * damping)), 3)
    }
    log(`${difficulty} — passe ${iteration} : écart le plus grand ${worst.toFixed(2)}, carte ${worstMap + 1} (1 = 0,1 tour ou 1,2 point de vie sur 100)`)
    if (worst <= 1.2) break
  }
  lists.hp = lists.hp.map((value) => round(value))
  lists.attack = lists.attack.map((value) => round(value))
  lists.hp[0] = 1
  lists.attack[0] = 1
  engine.ENEMY_TUNING.basic[difficulty] = lists
  return { targets }
}

/**
 * Points de vie et attaque moyens des monstres de base de chaque carte, tels qu'ils se présentent au
 * combat : { hp: [..], attack: [..] }. Certaines cartes tirent une partie de leurs monstres au hasard
 * (les araignées de fin de parcours) : la moyenne porte sur `samples` tirages fixés, toujours les mêmes.
 */
export function basicStatsByMap({ engine, data, difficulty, samples = 12 }) {
  const hp = []
  const attack = []
  data.MAP_ORDER.forEach((mapId, index) => {
    let sumHp = 0
    let sumAttack = 0
    let count = 0
    for (let sample = 0; sample < samples; sample += 1) {
      const restore = installDeterminism(9000 + sample * 31 + index)
      try {
        const run = engine.createRun({ name: 'Essai', classId: 'warrior', difficulty })
        if (index > 0) engine.navigateToMap(run, 'p1', mapId)
        // l'escalier se mesure sur un étage sans modificateur (pas de monstres enragés)
        run.world.maps[mapId].modifiers = []
        run.world.maps[mapId].enemies = run.world.maps[mapId].enemies.filter((enemy) => !enemy.elite)
        run.world.maps[mapId].event = null
        for (const enemy of run.world.maps[mapId].enemies.filter((entry) => !entry.isBoss)) {
          engine.syncVitals(run, 'p1', true)
          engine.startCombat(run, 'p1', enemy)
          const stats = engine.combatOf(run, 'p1').enemyStats
          sumHp += stats.maxHp
          sumAttack += stats.attack
          count += 1
          run.combats.length = 0
        }
      } finally {
        restore()
      }
    }
    hp.push(sumHp / count)
    attack.push(sumAttack / count)
  })
  return { hp, attack }
}

/**
 * Plancher des points de vie : carte après carte, un monstre de base a en moyenne au moins
 * STAIRCASE.statFloor fois les points de vie de ceux de la carte précédente ; sinon son multiplicateur
 * est relevé. Rend la liste des cartes relevées.
 */
export function applyStatFloors({ engine, data, difficulty }) {
  const lists = engine.ENEMY_TUNING.basic[difficulty]
  const raised = []
  for (let index = 1; index < data.MAP_ORDER.length; index += 1) {
    for (let guard = 0; guard < 5; guard += 1) {
      const stats = basicStatsByMap({ engine, data, difficulty })
      if (stats.hp[index] >= stats.hp[index - 1] * STAIRCASE.statFloor) break
      lists.hp[index] = Math.ceil((lists.hp[index] * stats.hp[index - 1] * STAIRCASE.statFloor * 100) / stats.hp[index]) / 100
      if (!raised.includes(index)) raised.push(index)
    }
  }
  return raised
}

/**
 * Règle les boss d'après les monstres de base de la difficulté normale : au moins `bossOverBasic` fois
 * les points de vie du monstre de base le plus coriace de leur carte, et l'attaque baissée d'autant.
 */
export function calibrateBosses({ engine, data }) {
  const hp = [1]
  const attack = [1]
  const saved = { ...engine.ENEMY_TUNING.boss }
  engine.ENEMY_TUNING.boss = { hp: data.MAP_ORDER.map(() => 1), attack: data.MAP_ORDER.map(() => 1) }
  try {
    data.MAP_ORDER.forEach((mapId, index) => {
      if (index === 0) return
      const run = engine.createRun({ name: 'Essai', classId: 'warrior', difficulty: 'normal' })
      engine.navigateToMap(run, 'p1', mapId)
      const enemies = run.world.maps[mapId].enemies
      const hpOf = (enemy) => {
        engine.syncVitals(run, 'p1', true)
        engine.startCombat(run, 'p1', enemy)
        const value = engine.combatOf(run, 'p1').enemyStats.maxHp
        run.combats.length = 0
        return value
      }
      const toughest = Math.max(...enemies.filter((enemy) => !enemy.isBoss).map(hpOf))
      const boss = enemies.find((enemy) => enemy.isBoss)
      const factor = boss ? Math.max(1, (STAIRCASE.bossOverBasic * toughest) / hpOf(boss)) : 1
      hp.push(round(Math.ceil(factor * 100) / 100))
      attack.push(round(factor ** -0.95))
    })
  } finally {
    engine.ENEMY_TUNING.boss = saved
  }
  engine.ENEMY_TUNING.boss = { hp, attack }
  return engine.ENEMY_TUNING.boss
}

/** Le bloc à recopier dans src/game/engine.js. */
export function tuningSource(tuning) {
  const list = (values) => `[${values.map((value) => String(value)).join(', ')}]`
  const pair = (entry, pad) => `${pad}hp: ${list(entry.hp)},\n${pad}attack: ${list(entry.attack)},\n`
  return (
    'export const ENEMY_TUNING = {\n  basic: {\n' +
    ['normal', 'hard', 'hardcore'].map((id) => `    ${id}: {\n${pair(tuning.basic[id], '      ')}    },\n`).join('') +
    '  },\n  boss: {\n' +
    pair(tuning.boss, '    ') +
    '  },\n}\n'
  )
}
