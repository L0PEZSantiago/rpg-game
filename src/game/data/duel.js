/**
 * Le Duel des mèches : un niveau bonus, en temps réel. Un PNJ, le Boutefeu, défie le joueur dans une
 * arène à part ; on s'y bat à coups de bombes, sans toucher à celles du sac.
 *
 * Décidé par l'utilisateur (2026-12-17) : la récompense (quatre bombes, trois pierres de refonte, 250 or,
 * 400 XP), pas de revanche (il faut retrouver le Boutefeu sur une autre carte), et à plusieurs chacun
 * joue son propre duel. Décidé dans la demande : bombes illimitées, temps réel, les quatre bonus.
 * Tout le reste — les chiffres de l'arène, sa fréquence, la brume — est proposé par Claude.
 */

export const DUEL_RULES = Object.freeze({
  /** Le Boutefeu n'apparaît qu'à partir de la carte 3 (rang dans MAP_ORDER). */
  fromMap: 2,
  /** Sa chance d'être sur un étage, et ce qu'elle gagne à chaque étage où il n'est pas venu. */
  spawnChance: 0.12,
  spawnChanceStep: 0.06,
  /** Ce que rapporte une victoire. */
  reward: Object.freeze({ bombs: 4, stones: 3, gold: 250, xp: 400 }),
  /** Une victoire annoncée plus vite que cela n'est pas crue : deux manches ne se gagnent pas en moins. */
  minWinMs: 6000,

  /** L'arène : une grille, des piliers en quadrillage, des caisses ailleurs. */
  cols: 11,
  rows: 9,
  crateShare: 0.74,
  roundsToWin: 2,

  /** Une bombe : sa mèche, le temps que durent ses flammes, le délai d'une explosion en chaîne. */
  fuseMs: 2500,
  flameMs: 450,
  chainMs: 80,
  /** Au départ de chaque manche : une bombe à la fois, une case de portée. */
  bombs: 1,
  range: 1,
  maxBombs: 4,
  maxRange: 5,
  /** Le temps d'un pas d'une case, et ce que chaque bonus de vitesse en retire. */
  stepMs: 230,
  speedFactor: 0.82,
  maxSpeedUps: 2,
  /** Après un bouclier brisé, un instant où plus rien ne touche. */
  shieldGraceMs: 900,

  /** Une caisse sur trois cache un bonus ; lequel, selon ces poids. */
  bonusChance: 0.34,
  bonusWeights: Object.freeze({ bomb: 3, range: 3, speed: 2, shield: 1 }),

  /** Le décompte d'une manche, l'instant où un second mort fait match nul, la pause avant la suivante. */
  introMs: 2400,
  settleMs: 500,
  outroMs: 2200,

  /**
   * La brume : passé ce temps de manche, elle avale un anneau de cases à intervalle régulier, jusqu'au
   * cœur de l'arène ; qui s'y tient meurt (deux morts ensemble : manche nulle, on la rejoue).
   */
  mistAfterMs: 60000,
  mistEveryMs: 5000,
  mistWarnMs: 2000,
  mistRings: 5,

  /**
   * Le Boutefeu, plus dangereux d'étage en étage (rang de la carte dans MAP_ORDER) : le temps qu'il met à
   * voir une bombe adverse, sa pause quand il n'a rien à faire, son envie de poser quand le joueur est à
   * portée, et ce qu'il a déjà en main au début de chaque manche (bombes à la fois, portée).
   */
  tiers: Object.freeze([
    Object.freeze({ fromMap: 0, noticeMs: 340, thinkMs: 220, aggro: 0.6, bombs: 1, range: 1 }),
    Object.freeze({ fromMap: 6, noticeMs: 240, thinkMs: 160, aggro: 0.8, bombs: 1, range: 2 }),
    Object.freeze({ fromMap: 11, noticeMs: 150, thinkMs: 110, aggro: 0.95, bombs: 2, range: 2 }),
  ]),
})

/** Les bonus de l'arène, dans l'ordre de leur planche de dessins. */
export const DUEL_BONUSES = Object.freeze(['bomb', 'range', 'speed', 'shield'])

export const DUEL_BONUS_LABELS = Object.freeze({ bomb: 'Bombe de plus', range: 'Portée', speed: 'Vitesse', shield: 'Bouclier' })

/** Le PNJ du duel. Sa réplique porte la règle : rien d'autre ne l'explique à l'écran. */
export const DUELIST = Object.freeze({
  role: 'duelist',
  name: 'Fulbert le Boutefeu',
  /** Sur le cadre de l'arène, où la place est comptée. */
  short: 'Fulbert',
  title: 'Duel des mèches',
  portrait: '/assets/sprites/duel/boutefeu_portrait.svg',
  sprite: '/assets/sprites/duel/boutefeu_map.svg',
  dialogue: 'Une arène, des mèches à volonté, et le premier à deux manches rafle tout. Une seule partie : pas de revanche. Tu descends ?',
  win: 'Belle flambée ! Prends, tu l’as gagné. On se recroisera plus bas.',
  lose: 'Roussi ! Pas de revanche ici : retrouve-moi sur une autre carte.',
  done: 'Notre partie est jouée. Retrouve-moi sur une autre carte.',
})

/** Le niveau du Boutefeu sur la carte de rang `mapIndex`. */
export function duelTierAt(mapIndex) {
  let tier = 0
  DUEL_RULES.tiers.forEach((entry, index) => {
    if (mapIndex >= entry.fromMap) tier = index
  })
  return tier
}
