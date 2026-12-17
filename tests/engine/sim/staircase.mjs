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
import { PROFILES, mean, playCampaign, quantile } from './balance-lib.mjs'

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
  /**
   * Les coups des boss de fin de parcours. Retour de l'utilisateur du 2026-12-11 : « à partir du niveau 9
   * ou 10 […] ça commence à être abusé en terme de dégâts que l'on reçoit ». Leurs fiches sont celles de
   * monstres de niveau 23 à 30, quand le héros y arrive vers le niveau 9 à 14 : un tour du boss lui
   * enlevait 21 à 25 % de sa vie, contre 15 % en moyenne pour les boss des cartes 2 à 8. À partir de la
   * carte `from` (rang dans le parcours : 8 = la carte 9), l'attaque du boss baisse jusqu'à ce qu'un de ses
   * tours n'enlève pas plus de `share` de la vie du héros ordinaire du simulateur (coups et maux compris,
   * en moyenne sur ses combats) ; elle ne monte jamais au-dessus de ce que donne calibrateBosses. Ses
   * points de vie ne bougent pas. [Proposé par Claude : 15 %, le niveau des premiers boss.]
   */
  bossBlows: { from: 8, share: 0.15, passes: 8 },
  /**
   * La durée des boss de fin de parcours. Même retour, puis le 2026-12-11 : « oui baisse leur vie pour
   * tous ». Même ramenés à 15 % par tour, ces boss duraient trop : le héros ordinaire du simulateur ne
   * battait que 4 à 25 % d'entre eux à partir de la carte 9, contre 64 % en moyenne pour les boss des
   * cartes 2 à 8. À partir de la carte `from`, les points de vie du boss baissent jusqu'à ce que le héros
   * ordinaire en gagne `wins` (toutes classes, difficulté normale), sans jamais remonter au-dessus de ce
   * que donne calibrateBosses. Plancher : il reste le plus long à abattre de sa carte, armure comprise
   * (points de vie × armure, voir effectiveHp), avec `overBasic` de marge sur le monstre de base le plus
   * coriace. Leur armure, bien plus épaisse que celle de leurs monstres, fait qu'un boss peut alors
   * afficher moins de points de vie que certains d'entre eux. [Proposé par Claude : 60 % de victoires,
   * à peu près les premiers boss ; marge 1,1.]
   */
  bossLength: { from: 8, wins: 0.6, overBasic: 1.1, passes: 6 },
  /**
   * La pente douce de fin de parcours. Décision de l'utilisateur du 2026-12-16 : à partir de la carte du
   * Monarque de l'ombre, baisser la vie des monstres (ordinaires et élites), mais « la vie des monstres de
   * chaque carte reste supérieure à celle des monstres de la carte précédente ». À partir de la carte `from`
   * (rang dans le parcours : 10 = la carte 11, la Flèche des Ombres), les monstres propres à chaque carte ont
   * en moyenne `step` de points de vie de plus que ceux de la carte d'avant, pas davantage : la courbe monte
   * toujours, mais à peine. Une carte déjà sous cette pente (et au-dessus de la précédente) n'est pas relevée.
   * Avant cette carte, rien ne bouge. La vie se mesure sur les monstres de la carte, ceux de sa fiche et les
   * araignées de passage pour ce qu'elles pèsent en moyenne (rosterStatsByMap) : c'est une valeur exacte, sans
   * tirage. D'une partie à l'autre, le hasard (une araignée de plus, un dormeur dans une zone) fait bouger la
   * moyenne d'un étage de bien plus que la marche : la règle porte sur la moyenne de toutes les parties.
   * [Proposé par Claude : +1 % par carte, la baisse la plus forte que permet la règle en gardant une hausse
   * qui se lit (environ 7 points de vie par carte en normal).]
   */
  lateHp: { from: 10, step: 0.01 },
  /**
   * Le danger de fin de parcours. La pente douce ci-dessus raccourcit les combats d'environ un tour : à
   * attaque égale, un combat y coûtait donc moins de vie qu'avant (3 à 5 points de moins sur 100), et la
   * difficulté ne montait plus d'une carte à l'autre. L'utilisateur, le 2026-12-16 : « je ne voulais pas
   * que ça soit plus long forcément, mais plus difficile ». À partir de la carte `from`, c'est donc le
   * danger qui porte l'escalier, plus la durée : contre le joueur ordinaire du simulateur, un combat
   * coûte en moyenne `step` de la vie du héros de plus qu'à la carte d'avant (le départ est mesuré sur la
   * carte qui précède `from`, que rien ne touche). C'est l'attaque des monstres de base qui règle ce danger
   * (calibrateLateDanger) ; leurs points de vie restent ceux de la pente douce, les boss ne bougent pas.
   * `within` : l'écart toléré entre la marche et la mesure, qui bouge elle-même de près d'un point sur 100
   * d'un lot de campagnes à l'autre.
   * [Proposé par Claude : des marches régulières qui redonnent, en moyenne sur ces huit cartes, le danger
   * d'avant la baisse des points de vie — 1,7 point sur 100 par carte en normal, 2,3 en difficile, 0,8 en
   * hardcore, où la mort est définitive.]
   */
  lateDanger: { from: 10, step: { normal: 0.017, hard: 0.023, hardcore: 0.008 }, within: 0.006, runs: 40, passes: 8 },
}

/** Ce qu'il faut infliger à un monstre pour l'abattre, armure comprise : ses points de vie divisés par la part des coups qui passe. */
export const effectiveHp = (stats) => (stats.maxHp * (100 + stats.defense * 5)) / 100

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
 * Points de vie et attaque moyens des monstres d'une carte, tels qu'ils se présentent au combat sur un
 * étage sans modificateur : { hp: [..], attack: [..] }. Ce sont les monstres de sa fiche (`map.enemies`),
 * plus les araignées de passage, comptées pour ce qu'elles pèsent en moyenne (engine.passingSpidersOf).
 * Valeur exacte : aucun tirage n'y entre, au contraire de basicStatsByMap, qui tire des étages et dont la
 * moyenne bouge de quelques points d'un lot de tirages à l'autre. Les monstres ajoutés au hasard à partir
 * de la fiche (dormeurs des zones, parties de carte en plus à plusieurs) ne déplacent pas la moyenne.
 */
export function rosterStatsByMap({ engine, data, difficulty, only = null }) {
  const hp = []
  const attack = []
  data.MAP_ORDER.forEach((mapId, index) => {
    if (only !== null && !only.includes(index)) {
      hp.push(null)
      attack.push(null)
      return
    }
    const restore = installDeterminism(4100 + index)
    try {
      const run = engine.createRun({ name: 'Essai', classId: 'warrior', difficulty })
      if (index > 0) engine.navigateToMap(run, 'p1', mapId)
      const state = run.world.maps[mapId]
      state.modifiers = []
      state.event = null
      const spiders = engine.passingSpidersOf(mapId)
      const population = [
        ...(data.MAPS[mapId].enemies ?? []).map((spawn) => ({ templateId: spawn.templateId, weight: 1 })),
        ...spiders.templates.map((templateId) => ({ templateId, weight: spiders.count / spiders.templates.length })),
      ]
      let sumHp = 0
      let sumAttack = 0
      let total = 0
      population.forEach(({ templateId, weight }, place) => {
        const template = data.ENEMY_TEMPLATES[templateId]
        const enemy = { id: `roster_${place}`, templateId, x: 1, y: 1, isBoss: false, alive: true, currentHp: template.maxHp, currentMana: template.maxMana ?? 0 }
        state.enemies.push(enemy)
        engine.syncVitals(run, 'p1', true)
        engine.startCombat(run, 'p1', enemy)
        const stats = engine.combatOf(run, 'p1').enemyStats
        sumHp += stats.maxHp * weight
        sumAttack += stats.attack * weight
        total += weight
        run.combats.length = 0
      })
      hp.push(sumHp / total)
      attack.push(sumAttack / total)
    } finally {
      restore()
    }
  })
  return { hp, attack }
}

/**
 * La pente douce de fin de parcours (STAIRCASE.lateHp), en modifiant sur place
 * engine.ENEMY_TUNING.basic[difficulty].hp. À partir de `from`, carte après carte : une carte qui dépasse
 * la précédente de plus de `step` est baissée à `step` au-dessus ; une carte qui ne dépasse pas la
 * précédente y est relevée ; les autres ne bougent pas. Avant `from`, une seule correction : une carte
 * qui ne dépasse pas la précédente est relevée à `step` au-dessus (la carte 8 était 0,4 % sous la carte 7 ;
 * l'utilisateur, le 2026-12-16 : « oui pour la carte 8 »), pour que la vie monte d'une carte à l'autre sur
 * tout le parcours. L'attaque ne bouge pas. Rend ce qui a changé : [{ index, before, after, hpBefore, hpAfter }].
 */
export function calibrateLateHp({ engine, data, difficulty }) {
  const { from, step } = STAIRCASE.lateHp
  const lists = engine.ENEMY_TUNING.basic[difficulty]
  const measure = (index) => rosterStatsByMap({ engine, data, difficulty, only: [index] }).hp[index]
  const changes = []
  let previous = measure(0)
  for (let index = 1; index < data.MAP_ORDER.length; index += 1) {
    const before = lists.hp[index]
    const hpBefore = measure(index)
    let hpAfter = hpBefore
    const target = previous * (1 + step)
    if ((index >= from && hpBefore > target) || hpBefore <= previous) {
      // le plus petit multiplicateur, au millième, qui pose la carte sur la pente : une approche en
      // proportion (les points de vie s'arrondissent monstre par monstre), puis millième par millième,
      // vers le bas tant que la carte reste sur la pente, vers le haut tant qu'elle est dessous. Le
      // résultat ne dépend pas du point de départ : repasser le calibreur ne change rien.
      const at = (value) => {
        lists.hp[index] = round(value, 3)
        return measure(index)
      }
      hpAfter = at((lists.hp[index] * target) / hpAfter)
      for (let guard = 0; guard < 50 && hpAfter >= target && at(lists.hp[index] - 0.001) >= target; guard += 1) hpAfter = measure(index)
      hpAfter = measure(index)
      for (let guard = 0; guard < 50 && hpAfter < target; guard += 1) hpAfter = at(lists.hp[index] + 0.001)
    }
    if (lists.hp[index] !== before) changes.push({ index, before, after: lists.hp[index], hpBefore, hpAfter })
    previous = hpAfter
  }
  return changes
}

/**
 * Le danger de fin de parcours (STAIRCASE.lateDanger), en modifiant sur place
 * engine.ENEMY_TUNING.basic[difficulty].attack à partir de la carte `from`. À chaque passe, le joueur
 * ordinaire du simulateur rejoue les mêmes campagnes ; l'attaque de chaque carte de fin est corrigée en
 * proportion de l'écart entre ce qu'un combat lui coûte et sa marche, jusqu'à ce que toutes soient à
 * `within` près. Les points de vie ne bougent pas. Rend { targets, measured, changes }.
 */
export function calibrateLateDanger({ engine, data, difficulty, runs = STAIRCASE.lateDanger.runs, passes = STAIRCASE.lateDanger.passes, log = () => {} }) {
  const { from, within } = STAIRCASE.lateDanger
  const step = STAIRCASE.lateDanger.step[difficulty]
  const lists = engine.ENEMY_TUNING.basic[difficulty]
  const before = [...lists.attack]
  // en hardcore, une mort compte comme la perte de tous ses points de vie : la mesure est plus bruyante
  const damping = difficulty === 'hardcore' ? 0.7 : 1
  let targets = null
  let measured = null
  for (let pass = 1; pass <= passes; pass += 1) {
    measured = measureMaps({ engine, data, difficulty, runs })
    if (!targets) targets = measured.hpLost.map((value, index) => (index < from ? value : measured.hpLost[from - 1] + step * (index - from + 1)))
    let worst = 0
    let worstMap = from
    for (let index = from; index < targets.length; index += 1) {
      const gap = Math.abs(measured.hpLost[index] - targets[index])
      if (gap > worst) {
        worst = gap
        worstMap = index
      }
    }
    log(`${difficulty} — passe ${pass} : écart le plus grand ${(worst * 100).toFixed(1)} point(s) sur 100, carte ${worstMap + 1} ; mesuré ${measured.hpLost.slice(from).map((value) => (value * 100).toFixed(1)).join(' ')}`)
    if (worst <= within) break
    if (pass === passes) break
    for (let index = from; index < targets.length; index += 1) {
      if (Math.abs(measured.hpLost[index] - targets[index]) <= within / 2) continue
      const ratio = Math.max(0.005, targets[index]) / Math.max(0.005, measured.hpLost[index])
      lists.attack[index] = round(Math.max(0.15, lists.attack[index] * ratio ** damping), 3)
    }
  }
  const changes = []
  lists.attack.forEach((value, index) => {
    if (value !== before[index]) changes.push({ index, before: before[index], after: value })
  })
  return { targets, measured, changes }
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

/**
 * Les combats de boss du joueur « normal » (toutes classes, difficulté normale), carte par carte :
 * { blows: part de la vie du héros qu'enlève un tour du boss, en moyenne ; wins: part des combats gagnés }.
 */
export function measureBossBlows({ engine, data, runs, seeds = 3000 }) {
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  const fights = []
  classes.forEach((classId, classIndex) => {
    for (let r = 0; r < runs; r += 1) {
      const result = playCampaign({ engine, data, classId, seed: seeds + classIndex * 97 + r * 7919, profile: PROFILES.normal, options: { difficulte: 'normal' } })
      fights.push(...result.fights.filter((fight) => fight.boss && !fight.secret && fight.enemyTurns > 0))
    }
  })
  const onMap = (index) => fights.filter((fight) => fight.mapIndex === index)
  return {
    blows: data.MAP_ORDER.map((_, index) => mean(onMap(index).map((fight) => fight.taken / fight.enemyTurns / fight.playerMaxHp))),
    wins: data.MAP_ORDER.map((_, index) => mean(onMap(index).map((fight) => (fight.won ? 1 : 0)))),
  }
}

/**
 * Règle l'attaque des boss de fin de parcours (STAIRCASE.bossBlows), en modifiant sur place
 * engine.ENEMY_TUNING.boss.attack : à chaque passe, l'attaque d'un boss qui frappe trop fort baisse en
 * proportion de l'écart ; jamais au-dessus de ce que donne calibrateBosses.
 */
export function calibrateBossFights({ engine, data, runs = 10, log = () => {} }) {
  const { from, share, passes } = STAIRCASE.bossBlows
  const attack = engine.ENEMY_TUNING.boss.attack
  const ceiling = [...attack]
  const show = (list) => list.map((value, index) => (index < from ? '' : `${index + 1}:${Math.round(value * 1000) / 10}%`)).filter(Boolean).join(' ')
  for (let pass = 1; pass <= passes; pass += 1) {
    const { blows, wins } = measureBossBlows({ engine, data, runs })
    log(`boss — passe ${pass} : un tour enlève ${show(blows)} ; victoires ${show(wins)}`)
    let moving = 0
    for (let index = from; index < attack.length; index += 1) {
      if (Number.isNaN(blows[index])) continue
      const next = Math.min(ceiling[index], attack[index] * (share / blows[index]) ** 0.9)
      if (Math.abs(next - attack[index]) / attack[index] < 0.03) continue
      attack[index] = next
      moving += 1
    }
    if (!moving) break
  }
  engine.ENEMY_TUNING.boss.attack = attack.map((value) => round(value))
  return engine.ENEMY_TUNING.boss
}

/**
 * Plancher des points de vie des boss de fin de parcours (STAIRCASE.bossLength) : par carte, le plus petit
 * multiplicateur qui laisse le boss plus long à abattre, armure comprise, que le monstre de base le plus
 * coriace de sa carte (avec `overBasic` de marge). Les monstres de certaines cartes sont tirés au hasard :
 * on garde le plus coriace de `samples` tirages fixés.
 */
export function bossHpFloors({ engine, data, samples = 12 }) {
  const { from, overBasic } = STAIRCASE.bossLength
  const saved = engine.ENEMY_TUNING.boss
  engine.ENEMY_TUNING.boss = { hp: data.MAP_ORDER.map(() => 1), attack: [...saved.attack] }
  try {
    return data.MAP_ORDER.map((mapId, index) => {
      if (index < from) return null
      let toughest = 0
      let boss = Infinity
      for (let sample = 0; sample < samples; sample += 1) {
        const restore = installDeterminism(7000 + sample * 31 + index)
        try {
          const run = engine.createRun({ name: 'Essai', classId: 'warrior', difficulty: 'normal' })
          engine.navigateToMap(run, 'p1', mapId)
          for (const enemy of run.world.maps[mapId].enemies.filter((entry) => !entry.elite)) {
            engine.syncVitals(run, 'p1', true)
            engine.startCombat(run, 'p1', enemy)
            const stats = engine.combatOf(run, 'p1').enemyStats
            run.combats.length = 0
            if (enemy.isBoss) boss = Math.min(boss, effectiveHp(stats))
            else toughest = Math.max(toughest, effectiveHp(stats))
          }
        } finally {
          restore()
        }
      }
      return Number.isFinite(boss) ? Math.ceil(((overBasic * toughest) / boss) * 100) / 100 : null
    })
  } finally {
    engine.ENEMY_TUNING.boss = saved
  }
}

/**
 * Règle les points de vie des boss de fin de parcours (STAIRCASE.bossLength), en modifiant sur place
 * engine.ENEMY_TUNING.boss.hp. À chaque passe, pour chaque carte : la part de la vie du boss que le héros
 * ordinaire a entamée avant la fin de chacun de ses combats dit quelle vie lui aurait laissé gagner
 * `wins` des combats (le quantile 1 − wins de ces parts) ; le boss qui gagne trop souvent la reçoit,
 * entre le plancher (bossHpFloors) et le réglage de départ. S'il perd trop souvent, sa vie remonte
 * en proportion de l'écart.
 */
export function calibrateBossLength({ engine, data, runs = 10, log = () => {} }) {
  const { from, wins: target, passes } = STAIRCASE.bossLength
  const hp = engine.ENEMY_TUNING.boss.hp
  const ceiling = [...hp]
  const floors = bossHpFloors({ engine, data })
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  const show = (list, unit = '') => list.map((value, index) => (index < from ? '' : `${index + 1}:${unit ? Math.round(value * 100) + unit : value}`)).filter(Boolean).join(' ')
  log(`boss — plancher des points de vie : ${show(floors)}`)
  for (let pass = 1; pass <= passes; pass += 1) {
    const fights = []
    classes.forEach((classId, classIndex) => {
      for (let r = 0; r < runs; r += 1) {
        const result = playCampaign({ engine, data, classId, seed: 3000 + classIndex * 97 + r * 7919, profile: PROFILES.normal, options: { difficulte: 'normal' } })
        fights.push(...result.fights.filter((fight) => fight.boss && !fight.secret && fight.enemyTurns > 0))
      }
    })
    const won = data.MAP_ORDER.map((_, index) => mean(fights.filter((fight) => fight.mapIndex === index).map((fight) => (fight.won ? 1 : 0))))
    log(`boss — passe ${pass} : victoires ${show(won, ' %')} ; points de vie ${show(hp.map((value) => round(value)))}`)
    let moving = 0
    for (let index = from; index < hp.length; index += 1) {
      const dealt = fights.filter((fight) => fight.mapIndex === index).map((fight) => 1 - fight.enemyLeft).sort((a, b) => a - b)
      if (!dealt.length) continue
      let next = hp[index]
      if (won[index] < target - 0.05) next = hp[index] * quantile(dealt, 1 - target)
      else if (won[index] > target + 0.1) next = hp[index] * (1 + (won[index] - target) / 2)
      next = Math.min(ceiling[index], Math.max(floors[index] ?? 0, next))
      if (Math.abs(next - hp[index]) / hp[index] < 0.03) continue
      hp[index] = next
      moving += 1
    }
    if (!moving) break
  }
  engine.ENEMY_TUNING.boss.hp = hp.map((value) => round(value))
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
