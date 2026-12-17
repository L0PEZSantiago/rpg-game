/*
 * La ceinture d'outils : ce qu'on porte en plus du sac pour récolter et ouvrir des passages.
 * Chaque personnage a la sienne (`player.tools` : identifiant d'outil → rang ; 0 = il ne l'a pas).
 * Pioche et hache dès le départ ; la faucille et la pelle se fabriquent à l'établi de la forge.
 * Les bombes s'y rangent aussi, mais se comptent comme un matériau (`player.materials.bomb`) :
 * on les fabrique, on les achète et on se les donne comme le reste.
 *
 * Un outil ne s'use pas. Il s'améliore à la forge du campement, rang après rang : chaque rang
 * retire un coup à la récolte, et ouvre les ressources qui demandent ce rang (`minTier` dans
 * RESOURCE_TABLE).
 */

const toolIcon = (id) => (tier) => `/assets/Icons/tools/${id}_${Math.max(1, tier)}.svg`

/** Les rangs d'un outil, du premier au dernier (le rang 0 : on n'a pas l'outil). */
export const TOOL_TIERS = Object.freeze([
  null,
  Object.freeze({ id: 'crude', label: 'de fortune' }),
  Object.freeze({ id: 'iron', label: 'en fer' }),
  Object.freeze({ id: 'obsidian', label: 'en obsidienne' }),
  Object.freeze({ id: 'runic', label: 'runique' }),
])

export const TOOL_MAX_TIER = TOOL_TIERS.length - 1

/**
 *   start : le rang avec lequel on commence (0 : à fabriquer ou à trouver)
 *   craft : ce que coûte le premier rang quand on ne l'a pas
 *   verb  : ce que dit le bouton d'action devant une ressource qui se récolte avec lui
 */
export const TOOLS = Object.freeze({
  pickaxe: Object.freeze({ id: 'pickaxe', name: 'Pioche', verb: 'Miner', start: 1, icon: toolIcon('pickaxe') }),
  axe: Object.freeze({ id: 'axe', name: 'Hache', verb: 'Abattre', start: 1, icon: toolIcon('axe') }),
  sickle: Object.freeze({ id: 'sickle', name: 'Faucille', verb: 'Faucher', start: 0, craft: Object.freeze({ ore: 3, wood: 2 }), icon: toolIcon('sickle') }),
  // la pelle : pour déterrer les coffres enfouis (data/obstacles.js)
  shovel: Object.freeze({ id: 'shovel', name: 'Pelle', verb: 'Creuser', start: 0, craft: Object.freeze({ ore: 4, wood: 3 }), icon: toolIcon('shovel') }),
})

export const TOOL_IDS = Object.freeze(Object.keys(TOOLS))

/** Ce que coûte le passage au rang donné (2 : fer, 3 : obsidienne, 4 : runique), pour tout outil. */
export const TOOL_UPGRADE_COSTS = Object.freeze({
  2: Object.freeze({ ore: 8, wood: 4 }),
  3: Object.freeze({ obsidian_fragment: 8, ore: 6 }),
  4: Object.freeze({ boss_shard: 1, ether_drop: 6, obsidian_fragment: 6 }),
})

/** Le nom complet d'un outil à son rang : « Pioche en fer ». */
export function toolLabel(toolId, tier) {
  const tool = TOOLS[toolId]
  const rank = TOOL_TIERS[tier]
  return tool && rank ? `${tool.name} ${rank.label}` : (tool?.name ?? '')
}

/** La ceinture d'un personnage qui débute. */
export function startingTools() {
  return Object.fromEntries(TOOL_IDS.map((id) => [id, TOOLS[id].start]))
}

/**
 * La récolte : chaque ressource demande un temps (`seconds` dans sa fiche, data/economy.js), pendant
 * lequel le personnage reste à l'ouvrage ; au bout, elle libère son butin.
 *   tierTime   : la part de ce temps qu'il reste à chaque rang d'outil (le premier : tout le temps)
 *   swingMs    : pendant qu'il récolte, le personnage donne un coup d'outil à ce rythme — c'est le
 *                coup qui fait du bruit et qui, parfois, fait sauter un éclat
 *   critChance : à chaque coup, la chance d'un éclat en prime (le premier butin de la ressource, tout de suite)
 */
export const HARVEST_RULES = Object.freeze({
  tierTime: Object.freeze([null, 1, 0.75, 0.55, 0.4]),
  swingMs: 1000,
  critChance: 0.07,
})

/**
 * Les bombes et les tonneaux de poudre.
 *   fuseMs       : la mèche brûle ce temps-là, que l'on bouge ou non (décision de l'utilisateur,
 *                  2026-12-10 : « je ne veux qu'elles explosent au bout de 3 pas mais plutot 3 sec »)
 *   reach        : la longueur de chaque bras de la croix (un mur l'arrête)
 *   playerDamage : la part de sa vie que perd un joueur pris dans le souffle (elle peut le tuer)
 *   enemyDamage  : celle d'un monstre (il lui reste toujours un souffle de vie) ; `bossDamage` pour un boss
 *   noise        : à cette distance, les monstres endormis se réveillent
 *   igniteRange  : un archer ou un mage fait sauter un tonneau à cette distance, en ligne droite et dégagée
 */
export const BOMB_RULES = Object.freeze({
  fuseMs: 3000,
  reach: 2,
  playerDamage: 0.3,
  enemyDamage: 0.3,
  bossDamage: 0.1,
  noise: 6,
  igniteRange: 4,
  igniteClasses: Object.freeze(['archer', 'mage']),
})

/**
 * Les murs fissurés : une niche derrière un pan de mur lézardé, qu'une explosion ouvre. Elle cache
 * un coffre ou un filon. Facultatif, toujours : aucun n'est sur le chemin de la sortie.
 *   chance, secondChance : une fissure par carte du parcours, parfois deux
 *   barrelChance : un tonneau de poudre posé devant (toujours sur la première carte, où l'on n'a pas encore de bombes)
 *   veinShare    : la part des niches qui cachent un filon plutôt qu'un coffre
 */
export const CRACK_RULES = Object.freeze({
  chance: 0.75,
  secondChance: 0.35,
  barrelChance: 0.5,
  veinShare: 0.35,
  veinCharges: 5,
})

/**
 * Les murs à la bombe (décision de l'utilisateur, 2026-12-16) : tout mur tombe sous une explosion,
 * sans que rien ne le signale. Tiennent seulement le bord de la carte, les murs de la salle du boss,
 * et ceux qui entourent un passage, une zone, un recoin ou une énigme — la bombe ricoche dessus.
 *   bossRing : sur une carte dessinée, la salle du boss, ce sont les murs à cette distance (en cases,
 *              diagonales comprises) de la case où il est né ; sur un étage assemblé, c'est sa salle
 *              dégagée et le mur qui l'entoure. [Proposé par Claude.]
 */
export const WALL_RULES = Object.freeze({
  bossRing: 2,
})

/** Les parois de salpêtre : une par carte du parcours, parfois deux. */
export const SALTPETER_RULES = Object.freeze({
  chance: 0.7,
  secondChance: 0.3,
  charges: 2,
})
