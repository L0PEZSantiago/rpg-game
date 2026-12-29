import { isBroken, restorePosture, sceneryFor, stagger, supportTarget, tacticsFor } from './tactics'
import { trialResult } from './data/bossTrials.js'
import {
  BOSS_DROP_SHARD_CHANCE,
  CLASS_BY_ID,
  CONSUMABLES_SHOP,
  DIFFICULTY_CONFIG,
  DUELIST,
  DUEL_RULES,
  duelTierAt,
  EQUIPMENT_BONUS_POOL,
  ENEMY_TEMPLATES,
  KNIGHT_ASSET,
  STARTER_GEAR,
  assignGear,
  forgedGear,
  gearFraction,
  lootValue,
  migrateGear,
  selectGear,
  MAPS,
  MAP_ORDER,
  TUTORIAL_MAP_ID,
  MATERIAL_FROM_ENEMY,
  MATERIAL_LABELS,
  QUESTS,
  getQuestById,
  RARITY_BONUS_RULES,
  RARITIES,
  RARITY_ORDER,
  UNIQUE_RARITY,
  WALK_RULES,
  FIELD_SKILLS,
  FIELD_RULES,
  SUMMONS,
  TELEKINESIS_LIGHT,
  RECIPES,
  RESOURCE_TABLE,
  ROGUE_ASSET,
  WIZZARD_ASSET,
  mapIsWalkable,
  SOCKET_RULES_BY_RARITY,
  SOCKET_CAP_BY_RARITY,
  SPIRIT_STONE_BONUS_COUNT_BY_RARITY,
  SPIRIT_STONE_SOCKET_SUCCESS_RATE,
  SPIRIT_STONE_ICON,
  IDENTIFY_XP_COST_BY_RARITY,
  EQUIPMENT_QUALITY,
  EQUIPMENT_QUALITY_ORDER,
  WEAPON_ATTACK_RANGES,
  ARMOR_DEFENSE_RANGES,
  ARMOR_PERFECT_ATTACK_BONUS,
  TRINKET_STAT_RANGES,
  EQUIPMENT_RARITY_DROP_WEIGHTS,
  TRAP_TYPES,
  TRAP_TIMING,
  GATE_TILE,
  flamePhaseAt,
  CLASS_WEAPON_TYPES,
  DROPPABLE_WEAPON_TYPES,
  WEAPON_TYPES,
  canWield,
  isWeapon,
  MAP_EXTENSION_HEIGHT,
  MAP_EXTENSION_LAYOUTS,
  MAP_EXTENSION_WIDTH,
  ROOMS,
  ROOM_HEIGHT,
  ROOM_WIDTH,
  ZONES,
  OBSTACLE_TILE,
  OBSTACLES,
  OBSTACLE_RULES,
  BLOCK_KINDS,
  PUZZLE_RULES,
  PUZZLE_PATTERNS,
  WORK_TABLE,
  PASSAGE_RULES,
  MOUND_RULES,
  NOOK_RULES,
  HELL_HALL_ID,
  HELL_KEEPER,
  HELL_RIDDLES,
  BOMB_RULES,
  CRACK_RULES,
  WALL_RULES,
  HARVEST_RULES,
  SALTPETER_RULES,
  REGIONAL_NODES,
  MATERIAL_PRICES,
  RATIONS,
  REVIVE_RECHARGE_TEXT,
  materialFoundAt,
  TOOLS,
  TOOL_IDS,
  TOOL_MAX_TIER,
  TOOL_UPGRADE_COSTS,
  startingTools,
  toolLabel,
  ARTISANS,
  ARTISAN_IDS,
  BUILDINGS,
  BUILDING_IDS,
  FORGE_TOOL_TIERS,
  ENCHANTING_LEVELS,
  REFORGE_RULES,
  reforgeStoneKey,
  reforgeWeightsAt,
  createCamp,
} from './data'
import { chance, clamp, deepClone, randomChoice, randomInt, toKey, uid, weightedChoice } from './utils'

const MAX_LOG_ENTRIES = 120
/**
 * Le temps que dure la cinématique d'un boss qui change de phase (millisecondes) : le combat attend
 * qu'elle soit finie, ou que tous ceux qui se battent l'aient passée (skipBossCinematic). Un peu plus
 * long que la cinématique elle-même (ui/fx/bossCinematic.js) : elle démarre un instant plus tard chez un invité.
 */
export const BOSS_CINEMATIC_MS = 11000
const MAX_EVENT_LENGTH = 170
const CHEST_ICON = '/assets/Environment/Props/Static/Resources.png'
const COMBAT_NORMAL_ATTACK_COST = 2
const MAP_LAYOUT_VARIANTS = ['none', 'flip_x', 'flip_y', 'flip_xy']
const ENEMY_BASE_STAT_BOOST = 1.05
const PASSIVE_LIFESTEAL_MAX_RATIO = 0.3
const PASSIVE_LIFESTEAL_HIT_CAP_MAX_HP_RATIO = 0.12
const NON_BOSS_EQUIPMENT_DROP_CHANCE = 0.35
/** Poids mythique boss : avec biais mythic (+4), (w+4)/(84+w) ≤ 0.10 => max 10% */
const BOSS_MYTHIC_WEIGHT = 2.2 // rendu plus rare (au lieu de re-nerfer ses stats une deuxième fois)
const CHEST_MYTHIC_CHANCE = 0.012
const CHEST_TYPE_WEIGHTS = [
  { value: 'normal', weight: 54 },
  { value: 'trapped', weight: 16 },
  { value: 'bonus', weight: 30 },
]
const SECRET_ROOM_IDS = ['secret_room_vault', 'secret_room_hollow', 'secret_room_sanctum']
const SECRET_DUNGEON_IDS = ['library_underweb', 'ember_cache', 'lunar_shrine', 'forgotten_foundry', 'echoing_vault']
/*
 * L'autel lunaire n'a pas de place attitrée : il se cache dans les zones secrètes, au hasard. Chaque
 * zone secrète sans autel rend la suivante plus prometteuse, pour qu'on finisse par en trouver un.
 */
const SHRINE_SPAWN_CHANCE = 0.4
const SHRINE_SPAWN_CHANCE_STEP = 0.25
const CHALLENGER_NPC_SPAWN_CHANCE = 0.42
const WANDERING_MERCHANT_SPAWN_CHANCE = 0.15
const RANDOM_TRAP_SPAWN_CHANCE = 0.4
const FLAME_TRAP_SPAWN_CHANCE = 0.55
const GATE_TRAP_SPAWN_CHANCE = 0.5
const BOULDER_TRAP_SPAWN_CHANCE = 0.45
/**
 * À plusieurs, à partir de cette carte du parcours (rang compté de zéro : la quatrième), deux boss
 * gardent la sortie au lieu d'un.
 */
export const TWIN_BOSS_FROM_MAP_INDEX = 3
/** Le rocher tombe à cette distance de la dalle, en cases (l'une ou l'autre, au hasard). */
const BOULDER_RUN_UPS = [3, 4]
/** Une herse ne se pose que là où elle gêne : le détour pour revenir en arrière fait au moins ce nombre de pas. */
const GATE_MIN_DETOUR = 6
const GAMBLER_NPC_SPAWN_CHANCE = 0.35
/**
 * La forge runique : une enclume de pierre gravée où l'on fabrique les éclats (les recettes
 * `category: 'runic'`, qui ne se forgent que là, et celles marquées `runic: true`). Elle n'existe pas
 * avant la cinquième carte du parcours (`fromMapIndex`, compté de zéro). La première apparaît sur la
 * cinquième carte (`firstChance`) ou, à défaut, sur la suivante ; ensuite au hasard (`chance`), une
 * carte sans forge augmentant la chance de la suivante (`chanceStep`). Jamais dans une zone secrète.
 */
export const RUNIC_FORGE = Object.freeze({ fromMapIndex: 4, firstChance: 0.5, chance: 0.35, chanceStep: 0.2 })

/*
 * Étages vivants. Chaque carte du parcours tire, à sa création, de quoi ne jamais se rejouer pareil :
 * une cache secrète à levier, au moins un piège, et un ou deux « modificateurs » — des règles
 * spéciales annoncées à l'entrée et qui restent celles de l'étage pour tous les joueurs
 * (`mapState.modifiers`, tiré une fois par l'hôte). Ni le tutoriel ni les zones secrètes n'en ont.
 */
/** Chance qu'une carte cache un coffre derrière un mur, qu'un levier posé ailleurs fait s'ouvrir. */
export const HIDDEN_CACHE_SPAWN_CHANCE = 0.6

/**
 * Les modificateurs d'étage. `hard` : rend l'étage plus dur (le butin monte avec leur nombre, et la
 * première carte n'en reçoit jamais).
 */
export const FLOOR_MODIFIERS = Object.freeze({
  thick_mist: Object.freeze({ id: 'thick_mist', name: 'Brume qui se referme', hard: true, text: 'La brume se referme sur le boss : reste dans la zone claire et fonce. Dehors elle ronge jusqu’à tuer, et l’on n’y voit qu’à un pas.' }),
  night: Object.freeze({ id: 'night', name: 'Nuit', hard: true, text: 'Tout est noir hors de ta lumière : sans torche, les monstres ne se voient qu’à un pas. Une torche n’y éclaire que 7 pas au lieu de 14.' }),
  enraged: Object.freeze({ id: 'enraged', name: 'Monstres enragés', hard: true, text: 'Les monstres sont plus forts, leur butin plus généreux.' }),
  trapped: Object.freeze({ id: 'trapped', name: 'Sol piégé', hard: true, text: 'Des pièges partout : regarde où tu marches.' }),
  cursed: Object.freeze({ id: 'cursed', name: 'Terre maudite', hard: true, text: 'Aucun soin ne prend hors combat (le campement reste sûr).' }),
  stalkers: Object.freeze({ id: 'stalkers', name: 'Monstres furtifs', hard: true, text: 'Certains monstres restent invisibles tant qu’ils ne sont pas à un pas de toi (deux avec une torche), et ils frappent les premiers.' }),
  rich_vein: Object.freeze({ id: 'rich_vein', name: 'Filon riche', hard: false, text: 'Chaque ressource donne deux fois plus.' }),
  lost_merchant: Object.freeze({ id: 'lost_merchant', name: 'Marchand égaré', hard: false, text: 'Un marchand ambulant s’est perdu quelque part ici.' }),
})

/** Les réglages du tirage et des effets des modificateurs. */
export const FLOOR_RULES = Object.freeze({
  /** Deux modificateurs plutôt qu'un. */
  twoChance: 0.35,
  /** Sur la première carte : parfois un modificateur, jamais un difficile. */
  firstMapChance: 0.3,
  /** Or des monstres en plus, par modificateur difficile de l'étage. */
  goldPerHard: 0.15,
  /** Monstres enragés (pas les boss) : points de vie, attaque, or, chance de laisser un équipement. */
  enragedHp: 1.15,
  enragedAttack: 1.12,
  enragedGold: 1.35,
  enragedDrop: 0.15,
  /** Sol piégé : grappes de chausse-trapes en plus des trois pièges vivants. */
  trappedSpikeGroups: 4,
  /** … et rangées de jets de flammes (une seule ailleurs, quand il y en a). */
  trappedFlameSets: 2,
  /** La nuit : jusqu'où l'on distingue les monstres, en cases — sans torche, avec. */
  nightSight: 1,
  nightTorchSight: 3,
  /** La nuit, une torche brûle à cette vitesse : ses 14 pas de lumière n'en font que 7. */
  nightTorchBurn: 2,
  /** Monstres furtifs : la part des monstres de base qui le sont (deux au moins) ; jusqu'où on les distingue, sans torche puis avec. */
  stalkerShare: 0.5,
  stalkerSight: 1,
  stalkerTorchSight: 2,
  /**
   * Brume qui se referme. La zone claire est un cercle autour du boss : au départ elle couvre tout
   * l'étage, plus `stormGrace` cases de marge ; elle perd une case de rayon tous les `stormEvery` pas
   * du groupe, jusqu'à `stormMinRadius`. Un pas dans la brume coûte `stormStepDamage` des points de
   * vie, jusqu'au dernier : elle tue celui qui s'y attarde. L'étage a `stormFewerMonsters` de monstres
   * de base en moins.
   */
  stormGrace: 4,
  stormEvery: 6,
  stormMinRadius: 3,
  stormStepDamage: 0.04,
  stormFewerMonsters: 0.4,
})

/**
 * Les événements d'étage : un défi facultatif, tiré à la création de la carte (`mapState.event`),
 * annoncé à l'entrée, avec sa progression et sa récompense. Jamais sur la première carte, au
 * tutoriel ni dans une zone secrète.
 */
export const FLOOR_EVENTS = Object.freeze({
  elite: Object.freeze({ id: 'elite', name: 'Élite errant', text: 'Un monstre d’élite rôde et te cherche. Évite-le, ou chasse-le pour son butin.' }),
  sleepers: Object.freeze({ id: 'sleepers', name: 'Monstres endormis', text: 'Des monstres dorment : contourne-les, ou frappe-les par surprise pour jouer le premier.' }),
  treasure: Object.freeze({ id: 'treasure', name: 'Chasse au trésor', text: 'La Cartographe a laissé trois indices sur cet étage : trouve-les, et le trésor se montrera.' }),
  prisoner: Object.freeze({ id: 'prisoner', name: 'Prisonnier', text: 'Quelqu’un est enfermé ici. Le geôlier — un des monstres de l’étage — a la clé.' }),
  ritual: Object.freeze({ id: 'ritual', name: 'Rituel', text: 'Un rituel nourrit le boss : brise le cercle avant qu’il s’achève, chaque pas compte.' }),
  mist: Object.freeze({ id: 'mist', name: 'Brume qui avance', text: 'La brume gagne du terrain à chaque pas : vaincs le boss avant qu’elle couvre tout.' }),
  altar: Object.freeze({ id: 'altar', name: 'Autel à défendre', text: 'Un autel assiégé : trois vagues sans répit, puis leur meneur.' }),
})

/** Les réglages des événements d'étage. */
export const EVENT_RULES = Object.freeze({
  /** Chance qu'une carte du parcours (hors la première) ait un événement. */
  chance: 0.65,
  /** Élite : points de vie, attaque, or ; un pas sur deux de la carte est pour lui, et il flaire à cette distance. */
  eliteHp: 1.6,
  eliteAttack: 1.2,
  eliteGold: 3,
  eliteScent: 7,
  /** Chasse au trésor : nombre d'indices. */
  clues: 3,
  /** Rituel : pas de tout le groupe avant qu'il s'achève ; ce que le boss y gagne. */
  ritualSteps: 70,
  ritualBossHp: 1.2,
  ritualBossAttack: 1.12,
  /** Brume : pas de tout le groupe par colonne gagnée ; ce que coûte un pas dedans (part des points de vie). */
  mistEvery: 8,
  mistStepDamage: 0.02,
  /**
   * Autel : les vagues s'enchaînent dans le même combat, sans répit. Monstres par vague pour un joueur
   * seul (un de plus par allié au combat, `altarWaveMax` au plus), puis le meneur : le boss de la
   * carte, amoindri — on l'affronte usé par les vagues.
   */
  altarWaves: 3,
  altarWaveSizes: Object.freeze([1, 1, 2]),
  altarWaveMax: 4,
  altarLeaderHp: 0.55,
  altarLeaderAttack: 0.75,
})
/*
 * Étages assemblés. Une carte du parcours ne suit pas toujours son plan dessiné : une fois sur deux
 * (`chance`), son étage est assemblé à partir de quatre salles dessinées à la main (voir ROOMS), une
 * par quart de carte, reliées par des couloirs percés dans les murs qui les séparent. La région garde
 * son décor, ses monstres, ses PNJ et son boss — lui tient la salle dégagée, près de la sortie ; seule
 * la forme de l'étage change. Jamais sur la première carte, le tutoriel, les zones secrètes, la
 * dernière carte, ni sur les cartes dont le plan porte une énigme (leviers dessinés, éléments fixes).
 */
export const ASSEMBLY = Object.freeze({
  /** Chance qu'une carte du parcours soit assemblée ; à partir de quelle carte. */
  chance: 0.5,
  fromMapIndex: 1,
  /** Quatre couloirs plutôt que trois : l'étage fait une boucle. */
  loopChance: 0.5,
  /** Un couloir large de deux cases plutôt que d'une. */
  wideChance: 0.35,
  /** À plusieurs, chance que chaque partie ajoutée à un étage assemblé le soit aussi. */
  partChance: 0.5,
  /** Chance qu'une salle (hors celle du boss) soit une zone à obstacles (voir ZONES). */
  zoneChance: 0.6,
})

/*
 * Défis à plusieurs. Dans une campagne à plusieurs, une carte du parcours peut cacher une réserve :
 * une case murée dans un angle, fermée par une herse, avec le coffre du groupe dedans
 * (`mapState.coop`). On ne l'ouvre qu'en s'y mettant à plusieurs :
 *   plate  — une dalle, dans une autre partie de la carte : la herse reste levée tant qu'un joueur s'y tient ;
 *   levers — deux leviers, dans deux parties différentes, que deux joueurs tirent à quelques secondes d'écart ;
 *   door   — une porte de pierre trop lourde pour un seul : il faut être deux devant pour la pousser.
 * C'est facultatif : rien n'y bloque le parcours. Jamais en solo. Dès la première carte.
 */
export const COOP_CHALLENGES = Object.freeze({
  plate: Object.freeze({ id: 'plate', name: 'La dalle et la herse', text: 'Une herse garde le coffre du groupe : elle reste levée tant que quelqu’un se tient sur la dalle, dans une autre partie.' }),
  levers: Object.freeze({ id: 'levers', name: 'Les deux leviers', text: 'Une herse garde le coffre du groupe : deux leviers, un par partie de la carte, à tirer en même temps par deux joueurs.' }),
  door: Object.freeze({ id: 'door', name: 'La porte à deux', text: 'Une porte de pierre garde le coffre du groupe, trop lourde pour un seul : il faut être deux devant pour la pousser.' }),
})

/** Les réglages des défis à plusieurs. */
export const COOP_RULES = Object.freeze({
  /** Chance qu'une carte à plusieurs parties cache une réserve ; à partir de quelle carte du parcours. */
  chance: 0.6,
  fromMapIndex: 0,
  /** … et plus souvent sur les premières cartes : le groupe y fait connaissance avec ces défis. */
  earlyChance: 0.8,
  earlyMaps: 3,
  /** Piège à mâchoires : chance qu'une carte à plusieurs parties en cache un (deux à partir de trois parties). */
  snareChance: 0.6,
  /** … et le temps au bout duquel un joueur que personne ne peut venir libérer se dégage seul, en millisecondes. */
  snareAloneRelease: 8000,
  /** Les deux leviers : le temps laissé entre les deux, en millisecondes. */
  leverWindow: 6000,
  /** La porte à deux : à combien de pas de la porte les deux joueurs doivent se tenir. */
  doorReach: 2,
})
/*
 * La Salle des Enfers (voir data/hell.js) : une carte hors du parcours, avec Cerbère pour seul habitant.
 * On y accède par un portail que le Passeur ouvre à qui résout son énigme ; il apparaît parfois dans
 * une zone secrète (`keeperChance`, et chaque zone sans lui rend la suivante plus prometteuse). Une
 * fois Cerbère vaincu, le Passeur ne se montre plus : c'est un boss unique.
 */
export const HELL_RULES = Object.freeze({
  keeperChance: 0.35,
  keeperChanceStep: 0.2,
  /** Cerbère est calibré tant de niveaux au-dessus de la carte d'où l'on vient. */
  levelBonus: 2,
  /** Ce que reçoit chaque joueur présent quand il tombe : éclats de boss, cœurs brumeux, et une pièce « Unique » pour sa classe. */
  shards: 3,
  hearts: 1,
})

/*
 * Un boss « adaptatif » (Cerbère) ne tient pas sa force de la carte : il se mesure à ceux qui
 * l'affrontent, niveau et équipement compris.
 *
 * Sa vie. La première barre vaut ce que le groupe devrait infliger en `turnsPerBar` tours (à la
 * louche : ses points d'action dépensés en attaques, critiques et bonus de dégâts compris). Les
 * suivantes se mesurent à ce qu'il a réellement encaissé pendant la phase qui s'achève — une classe
 * qui frappe moins fort que sa fiche ne le dit n'y passe pas plus de tours qu'une autre —, entre
 * `observedMin` et `observedMax` fois l'estimation.
 *
 * Son attaque est celle qu'il faut pour mettre à terre, en `turnsToKill` de ses tours, un joueur qui
 * ne se soignerait pas : par tour il porte `directPower` fois son attaque en coups (que l'armure,
 * l'esquive et la parade amortissent) et `dotPower` fois en brûlures et saignements (qui ignorent
 * l'armure). Il ne compte que `armorCredit` de ce que l'armure, l'esquive et la parade épargnent au
 * joueur : bien se protéger reste un avantage, il ne l'annule pas. Il reprend la mesure quand un
 * allié rejoint le combat et à chaque phase, sans jamais mordre moins fort : se déséquiper avant le
 * combat ne sert à rien.
 */
export const ADAPTIVE_BOSS = Object.freeze({
  turnsPerBar: 6.5,
  observedMin: 0.7,
  observedMax: 1.6,
  turnsToKill: 2.45,
  directPower: 2.1,
  dotPower: 0.6,
  armorCredit: 0.5,
})

/*
 * Réflexes. Certaines attaques annoncées de Cerbère se jouent aussi avec les doigts. À l'instant où
 * l'attaque part, le combat s'arrête (`combat.qte`) : chaque joueur debout répond sur son écran — un
 * bouton à presser au bon moment ('timing'), ou une suite de flèches à suivre, une par météore
 * ('arrows') — et sa réponse décide de ce qu'il encaisse. Qui ne répond pas à temps prend tout.
 *
 *   combat.qte = { seq, kind, skillId, name, foe, turn, phase, for: [pid…], answers: { pid: réponse }, done?,
 *                  arrows?: ['left' | 'right' | 'up' | 'down'…], times?: l'instant (ms) où chaque météore arrive,
 *                  beat?: l'écart normal entre deux météores (ms) }
 *   réponse : 'perfect' | 'good' | 'miss' (timing) ; le nombre de météores brisés à temps (arrows)
 */
export const QTE_ARROWS = Object.freeze(['left', 'right', 'up', 'down'])
export const QTE_RULES = Object.freeze({
  /** Ce que l'attaque garde de sa force selon la réponse au « bon moment ». */
  timing: Object.freeze({ perfect: 0.2, good: 0.6, miss: 1 }),
  /** Ce que dure l'épreuve du bon moment à l'écran, en millisecondes. */
  timingMs: 3200,
  /** Pluie de météores : le temps avant le premier météore, puis l'écart entre deux selon la phase du boss. */
  arrowLeadMs: 1800,
  arrowBeatMs: Object.freeze([680, 540, 440]),
  /** Certains météores tombent coup sur coup : ce qu'un écart serré garde de l'écart normal, et la part de ces écarts selon la phase. */
  arrowQuick: 0.55,
  arrowQuickShare: Object.freeze([0.15, 0.35, 0.3]),
  /** Ce que l'épreuve dure encore après le dernier météore (sa marge, le compte à l'écran). */
  arrowTailMs: 900,
  /** Ce que le moteur attend de plus que l'épreuve avant de trancher sans réponse (réseau, annonce à l'écran). */
  grace: 2600,
})

/*
 * L'équipement « Unique » (data/uniques.js) : au-dessus du mythique, que seul Cerbère laisse. Jamais de
 * piètre qualité (`perfectChance` : forgé par les dieux, sinon de bonne facture) ; ses bonus sont plus
 * forts (`bonusScale`) ; la forge le pousse jusqu'à +10, deux éclats de stabilité par tentative à
 * partir de `doubleShardFrom`.
 */
export const UNIQUE_RULES = Object.freeze({
  perfectChance: 0.3,
  bonusScale: 1.25,
  baseValue: 260,
  doubleShardFrom: 5,
})

const GAMBLER_NAMES = ['Maud aux Dés', 'Le Borgne Chanceux', 'Dame Fortune', 'Tricheur Repenti', 'Vieux Flambeur']
const GAMBLER_DIALOGUE = 'Vingt-et-un, pas un point de plus : qui dépasse perd sa mise. Moi, à dix-sept, je m’arrête. Tu poses la tienne ?'
const CHALLENGER_NAMES = ['Mercenaire Borgne', 'Duelliste des Ombres', 'Champion Errant', 'Vétéran des Ruines', 'Gladiateur Exilé']
const WANDERING_MERCHANT_NAMES = ['Caravane Spectrale', 'Marchand Sans Visage', 'Trafiquant des Ombres', 'Colporteur Maudit']
const SPIRIT_SOCKETER_NAMES = ['Sertisseur Errant', 'Artisan des Châsses', 'Ancienne des Pierres']
const SPIRIT_IDENTIFIER_NAMES = ['Voyante des Reliques', 'Sage des Murmures', 'Oracle des Pierres']
const SPIRIT_SOCKETER_MIN_GAP = 2
const SPIRIT_SOCKETER_SPAWN_CHANCE = 0.8
const SPIRIT_IDENTIFIER_MIN_GAP = 2
const SPIRIT_IDENTIFIER_SPAWN_CHANCE = 0.7
const PROCEDURAL_SPIDER_SPAWN_CHANCE = 0.58
const PROCEDURAL_SPIDER_MAX_COUNT = 2
/** À partir de ce niveau de carte, les araignées de passage ont cette chance de venir à plusieurs. */
const PROCEDURAL_SPIDER_PACK_LEVEL = 12
const PROCEDURAL_SPIDER_PACK_CHANCE = 0.45
const UPGRADE_COSTS_BY_RARITY = {
  common: [
    { goldCost: 15,  materials: {},              successRate: 1.00 },
    { goldCost: 25,  materials: {},              successRate: 1.00 },
    { goldCost: 40,  materials: {},              successRate: 0.90 },
    { goldCost: 60,  materials: {},              successRate: 0.80 },
    { goldCost: 80,  materials: {},              successRate: 0.70 },
  ],
  uncommon: [
    { goldCost: 25,  materials: {},              successRate: 1.00 },
    { goldCost: 45,  materials: {},              successRate: 1.00 },
    { goldCost: 70,  materials: {},              successRate: 0.85 },
    { goldCost: 100, materials: {},              successRate: 0.70 },
    { goldCost: 140, materials: {},              successRate: 0.60 },
  ],
  rare: [
    { goldCost: 40,  materials: {},              successRate: 1.00 },
    { goldCost: 80,  materials: {},              successRate: 1.00 },
    { goldCost: 140, materials: {},              successRate: 0.80 },
    { goldCost: 220, materials: {},              successRate: 0.65 },
    { goldCost: 320, materials: { ore: 1 },      successRate: 0.50 },
  ],
  epic: [
    { goldCost: 50,  materials: {},              successRate: 1.00 },
    { goldCost: 120, materials: {},              successRate: 1.00 },
    { goldCost: 200, materials: { ore: 2 },      successRate: 0.75 },
    { goldCost: 320, materials: { boss_shard: 1 }, successRate: 0.60 },
    { goldCost: 450, materials: { boss_shard: 2, obsidian_fragment: 1 }, successRate: 0.45 },
  ],
  legendary: [
    { goldCost: 50,  materials: {},              successRate: 1.00 },
    { goldCost: 120, materials: {},              successRate: 1.00 },
    { goldCost: 250, materials: { ore: 2 },      successRate: 0.70 },
    { goldCost: 400, materials: { boss_shard: 2 }, successRate: 0.55 },
    { goldCost: 600, materials: { boss_shard: 3, obsidian_fragment: 2 }, successRate: 0.40 },
  ],
  mythic: [
    { goldCost: 60,  materials: {},              successRate: 1.00 },
    { goldCost: 150, materials: {},              successRate: 1.00 },
    { goldCost: 300, materials: { ore: 3 },      successRate: 0.70 },
    { goldCost: 500, materials: { boss_shard: 3 }, successRate: 0.55 },
    { goldCost: 750, materials: { boss_shard: 4, obsidian_fragment: 3 }, successRate: 0.40 },
  ],
  // la seule rareté qui monte jusqu'à +10
  unique: [
    { goldCost: 100,  materials: {},              successRate: 1.00 },
    { goldCost: 220,  materials: {},              successRate: 1.00 },
    { goldCost: 400,  materials: { ore: 3 },      successRate: 0.80 },
    { goldCost: 600,  materials: { boss_shard: 2 }, successRate: 0.65 },
    { goldCost: 850,  materials: { boss_shard: 3, obsidian_fragment: 2 }, successRate: 0.50 },
    { goldCost: 1100, materials: { boss_shard: 3, obsidian_fragment: 3 }, successRate: 0.45 },
    { goldCost: 1400, materials: { boss_shard: 4, obsidian_fragment: 3 }, successRate: 0.40 },
    { goldCost: 1800, materials: { boss_shard: 5, obsidian_fragment: 4 }, successRate: 0.35 },
    { goldCost: 2300, materials: { boss_shard: 6, obsidian_fragment: 5 }, successRate: 0.30 },
    { goldCost: 3000, materials: { boss_shard: 8, obsidian_fragment: 6 }, successRate: 0.25 },
  ],
}
// Fallback for unknown rarities
const UPGRADE_COSTS = UPGRADE_COSTS_BY_RARITY.legendary

const CHEST_MISTY_HEART_CHANCE = 0.05 // relevé : la transcendance vers le mythique peut désormais échouer

const SELL_PRICE_FACTOR = 0.12 // 12% du prix d'achat, pour changer la valeur de vente des objets
const SELL_RARITY_MULTIPLIER = {
  common: 1,
  uncommon: 1.05,
  rare: 1.1,
  epic: 1.15,
  legendary: 1.2,
  mythic: 1.3,
  unique: 1.5,
}
// La qualité (piètre/bonne facture/divine) et le niveau d'optimisation en forge (+1..+5)
// influent maintenant sur la valeur d'un équipement — vente comme recyclage.
const QUALITY_VALUE_MULTIPLIER = {
  poor: 0.8,
  good: 1,
  perfect: 1.3,
}
const ENHANCEMENT_VALUE_MULTIPLIER_PER_LEVEL = 0.1

function itemOptimizationMultiplier(item) {
  if (item?.kind !== 'equipment') {
    return 1
  }
  const qualityMult = QUALITY_VALUE_MULTIPLIER[item.quality] ?? 1
  const level = item.enhancementLevel ?? 0
  const enhancementMult = 1 + level * ENHANCEMENT_VALUE_MULTIPLIER_PER_LEVEL
  return qualityMult * enhancementMult
}
const RECYCLE_RULES_BY_RARITY = {
  common: { min: 1, max: 2, secondaryChance: 0.15, bossShardChance: 0 },
  uncommon: { min: 2, max: 3, secondaryChance: 0.25, bossShardChance: 0 },
  rare: { min: 3, max: 4, secondaryChance: 0.35, bossShardChance: 0 },
  epic: { min: 4, max: 6, secondaryChance: 0.55, bossShardChance: 0 },
  legendary: { min: 5, max: 8, secondaryChance: 0.8, bossShardChance: 0.35 },
  mythic: { min: 7, max: 10, secondaryChance: 1, bossShardChance: 0.75, bossShardMax: 2 },
  unique: { min: 10, max: 14, secondaryChance: 1, bossShardChance: 1, bossShardMax: 3 },
}
const RECYCLE_MATERIALS_BY_SLOT = {
  weapon: { primary: 'ore', secondary: 'wood' },
  armor: { primary: 'ore', secondary: 'resin' },
  trinket: { primary: 'ether_drop', secondary: 'obsidian_fragment' },
}
const ENEMY_GOLD_REWARD_FACTOR = 0.25 // relevé pour compenser le recentrage sur le craft (était 0.12)
const BOSS_GOLD_MULTIPLIER = 6
const PASSIVE_RESET_COST = 200
const PASSIVE_RESET_LIMIT = 1
export const PASSIVE_RESET_RULES = {
  cost: PASSIVE_RESET_COST,
  limit: PASSIVE_RESET_LIMIT,
}

/** Part des armes trouvées dont le type convient à un personnage de la campagne. */
const PARTY_WEAPON_SHARE = 0.75

function difficultyFor(run) {
  return DIFFICULTY_CONFIG[run.metadata.difficulty] ?? DIFFICULTY_CONFIG.normal
}

function classById(classId) {
  return CLASS_BY_ID[classId] ?? Object.values(CLASS_BY_ID)[0]
}

function enemyById(templateId) {
  return ENEMY_TEMPLATES[templateId] ?? null
}

function timestamp() {
  const now = new Date()
  return `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`
}

/** Nombre maximal de personnages dans une campagne. */
export const MAX_PLAYERS = 4

/**
 * Version du format de sauvegarde.
 *   1 — un seul héros : run.player, run.world.playerPosition, run.combat…
 *   2 — plusieurs personnages : run.players, chacun avec sa carte et sa position ; run.combats.
 */
export const SAVE_VERSION = 2

/** Le personnage `pid` de la campagne. */
export function playerOf(run, pid) {
  const player = run.players?.[pid]
  if (!player) {
    throw new Error(`Personnage inconnu : ${pid}`)
  }
  return player
}

/** Les personnages de la campagne, dans leur ordre d'arrivée. */
export function playerList(run) {
  return run.playerOrder.map((id) => run.players[id])
}

/** Les personnages présents sur une carte : ni absents, ni au campement, ni à terre. */
export function playersOnMap(run, mapId) {
  return playerList(run).filter((player) => !player.away && !player.dead && player.phase !== 'hub' && player.mapId === mapId)
}

/** Le combat auquel participe `pid`, ou null. */
export function combatOf(run, pid) {
  return run.combats.find((combat) => combat.participants.includes(pid)) ?? null
}

function openCombat(run, pid, combat) {
  run.combatSeq = (run.combatSeq ?? 0) + 1
  combat.id = `c${run.combatSeq}`
  combat.mapId = playerOf(run, pid).mapId
  combat.participants = [pid]
  run.combats.push(combat)
  const clock = clockOf(run)
  clock.combats[combat.id] = { introUntil: clock.t + WORLD_TIMING.combatIntro, enemyActsAt: null }
  return combat
}

/** Ferme le combat de `pid`. `fled` : il le quitte en fuyant (voir afterCombat). */
function closeCombat(run, pid, { fled = false } = {}) {
  const index = run.combats.findIndex((combat) => combat.participants.includes(pid))
  if (index >= 0) {
    const [combat] = run.combats.splice(index, 1)
    delete clockOf(run).combats[combat.id]
    if (combat.siege) liftSiege(run, combat.mapId)
    for (const member of combat.participants) afterCombat(run, member, { fled: fled && member === pid })
  }
}

/** Vrai si un ennemi de cette carte est déjà pris dans un combat. */
function enemyInCombat(run, mapId, enemyId) {
  return Boolean(combatHoldingEnemy(run, mapId, enemyId))
}

/** Le combat où l'ennemi `enemyId` de la carte est engagé (au premier plan ou en renfort), ou null. */
function combatHoldingEnemy(run, mapId, enemyId) {
  return (
    run.combats.find(
      (combat) =>
        combat.mapId === mapId &&
        (combat.enemyRefId === enemyId || (combat.reinforcements ?? []).some((foe) => foe.enemyRefId === enemyId)),
    ) ?? null
  )
}

/*
 * Combat partagé. Un combat garde la forme d'un duel pour le joueur et l'ennemi « au premier plan » :
 * les champs ci-dessous. Les autres joueurs du combat attendent dans `allies` (par personnage), les
 * autres ennemis dans `reinforcements` ; celui qui agit passe au premier plan juste avant. En groupe,
 * `party` garde pour chaque joueur : a-t-il fini son tour (ready), est-il à terre (down), sa menace
 * (threat, qui attire les coups des ennemis), l'ennemi qu'il vise (target) et son rang d'arrivée.
 * Un combat à un joueur et un ennemi reste un duel tel qu'il a toujours été.
 */
const MEMBER_FIELDS = ['playerAp', 'playerEffects', 'playerCooldowns', 'bonusTurnUsed']
const FOE_FIELDS = [
  'enemyRefId',
  'enemyTemplateId',
  'enemyName',
  'enemyIsBoss',
  'enemyStats',
  'enemyHp',
  'enemyMana',
  'enemyFleeResist',
  'enemyEffects',
  'enemyCooldowns',
  'enemyAp',
  'enemyCharge',
  'patternPhase',
  'patternStep',
  'enraged',
  'enrageDelay',
  'foeSlot',
  'posture', 'openUntil', 'brokenParts', 'supportReady',
  // boss adaptatif : le tour et la vie au début de la phase en cours (voir remeasureAdaptiveFoes)
  'phaseMark',
]

function pickFields(source, keys) {
  const picked = {}
  for (const key of keys) {
    if (source[key] !== undefined) picked[key] = source[key]
  }
  return picked
}

function putFields(target, keys, values) {
  for (const key of keys) {
    if (values[key] === undefined) delete target[key]
    else target[key] = values[key]
  }
}

/** Vrai pour un combat à plusieurs joueurs ou contre plusieurs ennemis. */
export function isGroupCombat(combat) {
  return Boolean(combat) && (combat.participants.length > 1 || (combat.reinforcements?.length ?? 0) > 0)
}

/** L'état de chaque joueur d'un combat de groupe (créé au besoin). */
function partyOf(combat) {
  combat.party ??= {}
  let rank = Object.keys(combat.party).length
  for (const pid of combat.participants) {
    if (!combat.party[pid]) {
      combat.party[pid] = { ready: false, down: false, threat: 0, target: combat.enemyRefId, joined: rank }
      rank += 1
    }
  }
  return combat.party
}

function standingMembers(combat) {
  const party = partyOf(combat)
  return combat.participants.filter((pid) => !party[pid]?.down)
}

/** Les ennemis d'un combat, celui du premier plan d'abord : copies de leurs champs. */
export function combatFoes(combat) {
  if (!combat) return []
  return [pickFields(combat, FOE_FIELDS), ...(combat.reinforcements ?? []).map((foe) => ({ ...foe }))]
}

function foeRefs(combat) {
  return combatFoes(combat)
    .sort((a, b) => (a.foeSlot ?? 0) - (b.foeSlot ?? 0))
    .map((foe) => foe.enemyRefId)
}

/** Fait passer `pid` au premier plan du combat. */
function bringMemberForward(combat, pid) {
  const index = combat.participants.indexOf(pid)
  if (index <= 0) return
  const current = combat.participants[0]
  combat.allies ??= {}
  const mine = combat.allies[pid] ?? { playerAp: 0, playerEffects: [], playerCooldowns: {}, bonusTurnUsed: false }
  combat.allies[current] = pickFields(combat, MEMBER_FIELDS)
  putFields(combat, MEMBER_FIELDS, mine)
  delete combat.allies[pid]
  combat.participants[index] = current
  combat.participants[0] = pid
}

/** Fait passer l'ennemi `refId` au premier plan ; faux s'il n'est pas (ou plus) dans ce combat. */
function bringFoeForward(combat, refId) {
  if (combat.enemyRefId === refId) return true
  const list = combat.reinforcements ?? []
  const index = list.findIndex((foe) => foe.enemyRefId === refId)
  if (index < 0) return false
  const current = pickFields(combat, FOE_FIELDS)
  putFields(combat, FOE_FIELDS, list[index])
  list[index] = current
  return true
}

/** Avant une action de `pid` : lui et l'ennemi qu'il vise passent au premier plan. */
function focusCombat(run, pid) {
  const combat = combatOf(run, pid)
  if (!combat || !isGroupCombat(combat)) return combat
  const party = partyOf(combat)
  bringMemberForward(combat, pid)
  if (!party[pid]?.target || !bringFoeForward(combat, party[pid].target)) {
    party[pid].target = combat.enemyRefId
  }
  return combat
}

/** Vrai si `pid` est à terre dans son combat. */
function isDownInCombat(run, pid) {
  return Boolean(combatOf(run, pid)?.party?.[pid]?.down)
}

/**
 * Le combat de `pid` tel que ce joueur le voit : en duel, le combat lui-même ; en groupe, une copie où
 * les champs du duel sont les siens et ceux de l'ennemi qu'il vise, plus `foes` (tous les ennemis),
 * `party` et `group: true`. Pour l'affichage seulement : on ne modifie pas cette copie.
 */
/*
 * Le fil d'un combat à plusieurs, pour l'écran : qui vient d'agir, sur qui, et ce que chacun y a
 * gagné ou perdu en points de vie. Le moteur ne s'en sert jamais pour décider : il compare seulement
 * l'état avant et après chaque action. Un duel n'a pas de fil (deux acteurs suffisent à comprendre).
 *
 *   { seq, kind, side: 'player' | 'enemy' | 'tick', pid, foe: { id, name }, label,
 *     effects: [{ on: 'member', id, delta } | { on: 'foe', id, name, delta, gone? }] }
 *
 * `pid` : le joueur qui agit (side 'player'), celui que l'ennemi vise ('enemy'), ou celui dont le
 * tour commence ('tick' : poison, régénération). `delta` : points de vie gagnés (> 0) ou perdus.
 */
const COMBAT_FEED_LENGTH = 12

function observeCombatAction(run, pid, side, kind, label, action, targets = null) {
  const combat = combatOf(run, pid)
  if (!combat) return action()
  // Un jet par cible, même sur une vague de boss. Ni les soins ni les renvois ne
  // prennent la couleur du coup initial. Les dégâts sont ceux qui traversent la défense.
  const hits = []
  function impact(victim, critical, amount) {
    if (amount <= 0) return
    const on = side === 'enemy' ? 'member' : 'foe'
    if (side === 'player' && kind !== 'scenery') stagger(combat, combat.turn, critical ? 2 : 1)
    hits.push({ on, id: on === 'member' ? victim : combat.enemyRefId, critical, amount })
  }
  const group = isGroupCombat(combat)
  const participants = [...combat.participants]
  function perform() {
    const previousFx = combat.tacticFx
    const result = action(impact)
    if (!hits.length) return result
    if (!run.combats.includes(combat)) {
      // La dernière frappe doit aussi atteindre les invités après le retrait du combat.
      for (const id of participants) {
        const last = hits.find(hit => hit.on === 'foe' || hit.id === id)
        if (last && run.players[id]) {
          const hit = { ...last, combatId: combat.id }
          if (combat.tacticFx && previousFx !== combat.tacticFx) hit.tactic = { ...combat.tacticFx }
          run.players[id].lastCombatHit = hit
        }
      }
    } else if (!group) {
      combat.duelHit = { ...hits[0], seq: (combat.duelHit?.seq ?? 0) + 1 }
    }
    return result
  }
  if (!group) return perform()
  const foe = { id: combat.enemyRefId, name: combat.enemyName }
  const members = combat.participants.map((id) => ({ id, hp: playerOf(run, id).hp }))
  const foes = combatFoes(combat).map((entry) => ({ id: entry.enemyRefId, name: entry.enemyName, hp: entry.enemyHp }))
  const result = perform()
  if (!run.combats.includes(combat)) {
    // le combat est fini : l'écran joue sa fin, il n'y a plus de fil à tenir
    return result
  }
  const effects = []
  for (const before of members) {
    const delta = (run.players[before.id]?.hp ?? 0) - before.hp
    if (delta) {
      effects.push({ on: 'member', id: before.id, delta })
    }
  }
  const now = new Map(combatFoes(combat).map((entry) => [entry.enemyRefId, entry.enemyHp]))
  for (const before of foes) {
    const gone = !now.has(before.id)
    const delta = (gone ? 0 : now.get(before.id)) - before.hp
    if (delta || gone) {
      effects.push({ on: 'foe', id: before.id, name: before.name, delta, ...(gone ? { gone: true } : {}) })
    }
  }
  if (side === 'tick' && !effects.length) {
    return result
  }
  const criticals = hits.filter(hit => hit.critical).map(hit => hit.id)
  combat.feedSeq = (combat.feedSeq ?? 0) + 1
  combat.feed = [...(combat.feed ?? []), { seq: combat.feedSeq, kind, side, pid, foe, label, effects, ...(criticals.length ? { criticals } : {}), ...(targets ? { targets } : {}) }].slice(-COMBAT_FEED_LENGTH)
  return result
}

export function combatViewOf(run, pid) {
  const combat = combatOf(run, pid)
  if (!combat || !isGroupCombat(combat)) return combat
  const party = combat.party ?? {}
  const member = combat.participants[0] === pid ? pickFields(combat, MEMBER_FIELDS) : (combat.allies?.[pid] ?? {})
  const foes = combatFoes(combat).sort((a, b) => (a.foeSlot ?? 0) - (b.foeSlot ?? 0))
  const foe = foes.find((entry) => entry.enemyRefId === party[pid]?.target) ?? foes[0]
  const view = { ...combat }
  for (const key of [...MEMBER_FIELDS, ...FOE_FIELDS]) delete view[key]
  return {
    ...view,
    playerAp: 0,
    playerEffects: [],
    playerCooldowns: {},
    bonusTurnUsed: false,
    ...member,
    ...foe,
    foes,
    party: { ...party },
    self: pid,
    group: true,
  }
}

/** En groupe : ce qui empêche `pid` d'agir maintenant, ou null (et alors il passe au premier plan). */
function groupTurnBlock(run, pid) {
  const combat = combatOf(run, pid)
  if (!combat || !isGroupCombat(combat)) return null
  const entry = partyOf(combat)[pid]
  if (entry?.down) return { ok: false, reason: 'Tu es à terre.' }
  // la cinématique d'un boss n'est pas finie pour tout le monde : personne n'agit pendant qu'un allié la regarde
  if (combat.cinematic && !combat.cinematic.done) {
    return { ok: false, reason: 'La scène n’est pas finie pour tout le monde : le combat reprend dans un instant.' }
  }
  if (combat.actor === 'summon') {
    return { ok: false, reason: `${run.players[combat.summonOf]?.summon?.name ?? 'Un compagnon'} joue.` }
  }
  if (combat.actor === 'player') {
    if (entry?.ready) {
      return { ok: false, reason: entry.late ? 'Tu joues au prochain tour.' : 'Tu as fini ton tour : attends tes alliés.' }
    }
    // un seul joueur a la main à la fois
    const current = currentTurn(run, combat)
    if (current !== pid) {
      return { ok: false, reason: `C’est au tour de ${run.players[current]?.name ?? 'ton allié'}.` }
    }
  }
  focusCombat(run, pid)
  return null
}

/*
 * À plusieurs, les joueurs jouent l'un après l'autre, jamais en même temps. À chaque tour de l'équipe
 * la main passe du plus rapide au plus lent (`combat.order`, à égalité le premier arrivé d'abord), et
 * `combat.turnOf` dit à qui c'est. Le tour d'un joueur commence quand la main lui arrive (points
 * d'action, poison…), pas avant. Quand tous ont joué, les ennemis jouent.
 */
function turnOrder(run, combat) {
  const party = partyOf(combat)
  return standingMembers(combat)
    .filter((pid) => !party[pid].ready)
    .map((pid) => ({ pid, speed: derivedStats(run, pid).speed ?? 0, joined: party[pid].joined ?? 0 }))
    .sort((a, b) => b.speed - a.speed || a.joined - b.joined)
    .map((entry) => entry.pid)
}

/** Le prochain joueur de l'ordre qui n'a pas encore joué ce tour, ou null. */
function nextToPlay(combat) {
  const party = partyOf(combat)
  const waiting = (pid) => combat.participants.includes(pid) && !party[pid]?.down && !party[pid]?.ready
  return (combat.order ?? []).find(waiting) ?? standingMembers(combat).find(waiting) ?? null
}

/**
 * Le joueur qui a la main pendant le tour de l'équipe. Un duel qu'un allié vient de rejoindre (ou un
 * combat enregistré avant cette règle) n'a pas encore d'ordre : on le fixe ici, sans redémarrer le
 * tour de celui qui jouait déjà.
 */
function currentTurn(run, combat) {
  if (combat.actor !== 'player') return null
  const party = partyOf(combat)
  const current = combat.turnOf
  if (current && combat.participants.includes(current) && !party[current]?.down && !party[current]?.ready) {
    return current
  }
  combat.order = turnOrder(run, combat)
  const next = combat.order[0] ?? null
  if (next) combat.turnOf = next
  else delete combat.turnOf
  return next
}

/** Donne la main au prochain joueur qui n'a pas joué ; s'il n'y en a plus, c'est aux ennemis. */
function passHand(run, combat) {
  for (let guard = 0; guard < MAX_PLAYERS + 2; guard += 1) {
    if (!run.combats.includes(combat) || combat.actor !== 'player' || !standingMembers(combat).length) return
    const next = nextToPlay(combat)
    if (!next) {
      startEnemyPhase(run, combat)
      return
    }
    combat.turnOf = next
    bringMemberForward(combat, next)
    // début du tour de ce joueur (points d'action, étourdissement, poison…)
    startTurn(run, next)
    // tombé dès le début de son tour : la main est déjà repartie (voir advanceTurn), ou repart ici
    if (!run.combats.includes(combat) || combat.turnOf !== next) return
    if (partyOf(combat)[next]?.down) continue
    if (combat.playerAp > 0) return
    // étourdi, endormi, tétanisé : sans point d'action il ne peut rien faire, son tour passe tout seul
    skipHelplessTurn(run, combat, next)
    // … mais son compagnon, lui, joue le sien
    if (openSummonTurn(run, next, combat)) return
  }
}

/**
 * Le joueur `pid`, au premier plan, commence son tour sans aucun point d'action : rien ne lui est
 * possible (attaquer, boire, fuir, tout coûte). Son tour se ferme aussitôt, au lieu de faire attendre
 * le groupe jusqu'à la fin de son temps. Chacun le lit dans son journal et dans le fil du combat.
 */
function skipHelplessTurn(run, combat, pid) {
  const name = playerOf(run, pid).name
  for (const member of combat.participants) {
    writeLog(run, member, member === pid ? 'Tu ne peux pas agir ce tour-ci : la main passe.' : `${name} ne peut pas agir : la main passe.`)
  }
  combat.feedSeq = (combat.feedSeq ?? 0) + 1
  combat.feed = [
    ...(combat.feed ?? []),
    { seq: combat.feedSeq, kind: 'skip', side: 'tick', pid, foe: { id: combat.enemyRefId, name: combat.enemyName }, label: `${name} ne peut pas agir`, effects: [] },
  ].slice(-COMBAT_FEED_LENGTH)
  // un tour passé d'office ne donne pas de tour bonus
  combat.bonusTurnUsed = true
  closePlayerTurn(run, pid, combat)
  partyOf(combat)[pid].ready = true
  combat.playerAp = 0
}

/** Après un tour fini, un départ ou une chute : la main passe si celui qui l'avait ne joue plus. */
function advanceTurn(run, combat) {
  if (!run.combats.includes(combat) || combat.actor !== 'player') return
  const party = partyOf(combat)
  const current = combat.turnOf
  if (current && combat.participants.includes(current) && !party[current]?.down && !party[current]?.ready) return
  passHand(run, combat)
}

/** En groupe, une action de `pid` lui vaut de la menace : les dégâts infligés et la moitié des soins. */
function withThreat(run, pid, action) {
  const combat = combatOf(run, pid)
  if (!combat || !isGroupCombat(combat)) return action()
  const target = combat.enemyRefId
  const before = combat.enemyHp
  const hpBefore = playerOf(run, pid).hp
  const result = action()
  const after = combatFoes(combat).find((foe) => foe.enemyRefId === target)?.enemyHp ?? 0
  const entry = combat.party?.[pid]
  if (entry && run.combats.includes(combat)) {
    entry.threat += Math.max(0, before - after) + Math.max(0, playerOf(run, pid).hp - hpBefore) * 0.5
  }
  return result
}

/** Le joueur `pid` choisit l'ennemi qu'il vise dans un combat contre plusieurs ennemis. */
export function selectCombatTarget(run, pid, enemyRefId) {
  const combat = combatOf(run, pid)
  if (!combat || !isGroupCombat(combat)) return { ok: false }
  if (!combatFoes(combat).some((foe) => foe.enemyRefId === enemyRefId)) return { ok: false, reason: 'Cible introuvable.' }
  partyOf(combat)[pid].target = enemyRefId
  return { ok: true }
}

/*
 * Le druide et le barde soignent l'allié de leur choix (l'utilisateur, le 2026-12-16 : « que le druide et le
 * barde puissent soigner les alliés (au choix) en cliquant sur l'un d'entre eux ») : leurs soins marqués
 * `allyChoice` vont à l'allié choisi (`party[pid].heal`), eux-mêmes sinon — ou si l'allié choisi est tombé.
 */

/** `pid` choisit l'allié que ses soins visent dans un combat à plusieurs (lui-même : son propre identifiant). */
export function selectHealTarget(run, pid, allyPid) {
  const combat = combatOf(run, pid)
  if (!combat || combat.participants.length < 2) return { ok: false, reason: 'Personne d’autre à soigner ici.' }
  const party = partyOf(combat)
  if (allyPid !== pid && (!combat.participants.includes(allyPid) || party[allyPid]?.down || run.players[allyPid]?.dead)) {
    return { ok: false, reason: 'Cet allié ne peut pas être soigné.' }
  }
  party[pid].heal = allyPid
  return { ok: true, heal: allyPid }
}

/** Celui que soigne la compétence `skill` de `pid` : l'allié qu'il a choisi s'il est debout dans ce combat, lui-même sinon. */
export function healTargetOf(run, pid, skill = null) {
  const combat = combatOf(run, pid)
  if ((skill && !skill.allyChoice) || !combat || combat.participants.length < 2) return pid
  const party = partyOf(combat)
  const chosen = party[pid]?.heal
  if (!chosen || chosen === pid || !combat.participants.includes(chosen) || party[chosen]?.down || run.players[chosen]?.dead) return pid
  return chosen
}

/**
 * Un soin de `pid` sur l'allié `targetPid` (pas lui-même) : borné à ce qui lui manque, il vaut à `pid` de la
 * menace (la moitié). Rend le texte du journal.
 */
function healChosenAlly(run, pid, targetPid, rawHeal) {
  const target = playerOf(run, targetPid)
  const targetStats = derivedStats(run, targetPid)
  const healed = Math.max(0, Math.min(targetStats.maxHp - target.hp, Math.floor(rawHeal * (1 + targetStats.healingTakenPercent))))
  target.hp = clamp(target.hp + healed, 0, targetStats.maxHp)
  const entry = partyOf(combatOf(run, pid))[pid]
  if (entry) entry.threat += healed * 0.5
  return ` ${target.name} récupère ${healed} PV.`
}

/*
 * La Provocation du guerrier (l'utilisateur, le 2026-12-16 : « remplacer sa compétence permettant
 * d'augmenter son attaque par une qui permet de prendre l'agro sur les monstres ») : pendant `tauntTurns`
 * phases des ennemis, chacun d'eux ne vise que lui (tant qu'il est debout) — aucun ne se détourne vers
 * un allié. `combat.taunt` : { pid, phases } — les phases des ennemis qu'elle tient encore.
 */

/** Celui qui provoque les ennemis de ce combat, s'il est debout et que la provocation tient encore ; sinon null. */
function tauntingMember(combat) {
  const taunt = combat?.taunt
  if (!taunt) return null
  if (!(taunt.phases > 0) || !combat.participants.includes(taunt.pid) || partyOf(combat)[taunt.pid]?.down) {
    delete combat.taunt
    return null
  }
  return taunt.pid
}

/** Le monstre le plus proche de `from`, libre et vivant (pas un boss), à `maxSteps` pas au plus. */
function nearestFreeEnemy(run, mapId, from, maxSteps) {
  const candidates = ensureMapState(run, mapId)
    .enemies.filter((enemy) => enemy.alive && !enemy.isBoss && !enemy.asleep && !enemy.elite && !enemy.wave && !enemyInCombat(run, mapId, enemy.id))
    .map((enemy) => ({ enemy, steps: Math.abs(enemy.x - from.x) + Math.abs(enemy.y - from.y) }))
    .filter((entry) => entry.steps <= maxSteps)
    .sort((a, b) => a.steps - b.steps)
  return candidates[0]?.enemy ?? null
}

/** Ajoute l'ennemi `enemy` à un combat en cours : il agira à la prochaine phase des ennemis. */
export function addFoe(run, pid, combat, enemy) {
  const template = enemyById(enemy.templateId)
  if (!template) return null
  const { scaled, tuning } = scaledEnemyFor(run, pid, enemy, template)
  const hpRatio = clamp(enemy.currentHp / Math.max(1, template.maxHp), 0.05, 1)
  const manaRatio = clamp(enemy.currentMana / Math.max(1, template.maxMana || 1), 0, 1)
  const slots = combatFoes(combat).map((foe) => foe.foeSlot ?? 0)
  // (sonné par une explosion : cela ne vaut que pour le combat qu'il ouvre lui-même)
  delete enemy.shaken
  const foe = {
    enemyRefId: enemy.id,
    enemyTemplateId: enemy.templateId,
    enemyName: enemy.elite ? `${template.name} d’élite` : template.name,
    enemyIsBoss: fightsAsBoss(enemy),
    enemyStats: scaled,
    enemyHp: Math.max(1, Math.floor(scaled.maxHp * hpRatio)),
    enemyMana: Math.floor(scaled.maxMana * manaRatio),
    enemyFleeResist: template.fleeResist ?? 0.2,
    enemyEffects: [],
    enemyCooldowns: {},
    enemyAp: 0,
    enrageDelay: fightsAsBoss(enemy) ? Math.max(1, tuning.hp) : 1,
    // un boss à paliers reprend à la phase où on l'a laissé
    patternPhase: enemy.phase ?? 0,
    foeSlot: Math.max(...slots) + 1,
  }
  combat.reinforcements ??= []
  combat.reinforcements.push(foe)
  return foe
}

/**
 * `pid` rejoint le combat en cours sur sa carte : il jouera à la prochaine phase de l'équipe. Un
 * monstre proche se joint à la mêlée : à plusieurs, on affronte plus de monstres (sans les gonfler).
 */
function joinCombat(run, pid, combat) {
  const me = playerOf(run, pid)
  if (combat.participants.includes(pid) || combat.participants.length >= MAX_PLAYERS || combat.mapId !== me.mapId) {
    return null
  }
  const preparedBuffs = [...(me.preparedBuffs ?? []).map((effect) => ({ ...effect, id: uid('prep') })), ...takeFieldEffects(run, pid)]
  me.preparedBuffs = []
  const party = partyOf(combat)
  combat.participants.push(pid)
  combat.allies ??= {}
  combat.allies[pid] = { playerAp: 0, playerEffects: preparedBuffs, playerCooldowns: {}, bonusTurnUsed: false }
  // arrivé pendant le tour de l'équipe, il jouera au suivant : `late` le dit à l'écran (il n'a pas « fini »)
  party[pid] = { ready: combat.actor !== 'enemy', down: false, threat: 0, target: combat.enemyRefId, joined: Object.keys(party).length }
  if (party[pid].ready) party[pid].late = true
  // le combat devient un combat de groupe en plein tour : celui qui jouait garde la main
  currentTurn(run, combat)
  // (un boss adaptatif se mesure aussi au nouveau venu)
  remeasureAdaptiveFoes(run, combat)
  const anchor = ensureMapState(run, combat.mapId).enemies.find((enemy) => enemy.id === combat.enemyRefId) ?? me.position
  const extra = nearestFreeEnemy(run, combat.mapId, anchor, 4)
  const added = extra ? addFoe(run, pid, combat, extra) : null
  for (const member of combat.participants) {
    writeLog(run, member, `${me.name} rejoint le combat${added ? ` ; ${added.enemyName} accourt aussi` : ''}.`)
  }
  return combat
}

/** Les points de vie de chaque ennemi du combat restent sur la carte (au prorata), comme après une fuite. */
function persistAllFoes(run, combat) {
  const pid = combat.participants[0]
  for (const refId of foeRefs(combat)) {
    if (bringFoeForward(combat, refId)) persistBattleEnemy(run, pid)
  }
}

/** `pid` quitte un combat de groupe (fuite, départ) ; les autres continuent. `fled` : il fuit (voir afterCombat). */
function leaveCombat(run, pid, combat, { fled = false } = {}) {
  const party = partyOf(combat)
  const others = combat.participants.filter((other) => other !== pid)
  if (!others.some((other) => !party[other]?.down)) {
    persistAllFoes(run, combat)
    closeCombat(run, pid, { fled })
    return
  }
  if (combat.participants[0] === pid) {
    bringMemberForward(combat, others.find((other) => !party[other]?.down) ?? others[0])
  }
  combat.participants = combat.participants.filter((other) => other !== pid)
  afterCombat(run, pid, { fled })
  delete combat.allies?.[pid]
  delete party[pid]
  if (combat.order) combat.order = combat.order.filter((other) => other !== pid)
  advanceTurn(run, combat)
}

function startEnemyPhase(run, combat) {
  combat.actor = 'enemy'
  // plus personne n'a la main ; l'ordre du tour qui s'achève reste lisible jusqu'au prochain
  delete combat.turnOf
  combat.turn += 1
  const clock = clockOf(run).combats[combat.id]
  if (clock) clock.phaseEndsAt = null
  for (const refId of foeRefs(combat)) {
    if (!run.combats.includes(combat)) return
    if (!bringFoeForward(combat, refId)) continue
    // début du tour de cet ennemi (points d'action, étourdissement, poison…)
    startTurn(run, standingMembers(combat)[0] ?? combat.participants[0])
  }
}

/** La victime d'un ennemi : celui qui le provoque ; sinon le joueur le plus menaçant le plus souvent, parfois un autre. */
function chooseVictim(combat) {
  const party = partyOf(combat)
  const standing = standingMembers(combat)
  if (standing.length <= 1) return standing[0] ?? null
  const taunter = tauntingMember(combat)
  if (taunter) return taunter
  const ranked = [...standing].sort((a, b) => party[b].threat - party[a].threat)
  return chance(0.7) ? ranked[0] : randomChoice(standing)
}

/**
 * À plusieurs, un monstre ne garde pas toujours la même victime pendant tout son tour : après une
 * action, s'il lui reste de quoi agir, il se tourne parfois vers un autre joueur debout (trois points
 * d'action sur l'un, les trois autres sur un allié). C'est la chance que cela arrive, à chaque action.
 */
export const ENEMY_RETARGET_CHANCE = 0.35

/** Un autre joueur debout que `pid` : le plus menaçant d'entre eux le plus souvent ; null s'il n'y en a pas. */
function otherVictim(combat, pid) {
  const party = partyOf(combat)
  const others = standingMembers(combat).filter((id) => id !== pid)
  if (others.length <= 1) return others[0] ?? null
  const ranked = [...others].sort((a, b) => party[b].threat - party[a].threat)
  return chance(0.7) ? ranked[0] : randomChoice(others)
}

/**
 * Entre deux actions de l'ennemi au premier plan : il garde sa victime `pid`, ou se tourne vers un
 * autre joueur (qui passe alors au premier plan). Renvoie la victime de son action suivante.
 * Une attaque en cours de charge reste pour le tour suivant : elle ne fait pas changer de cible.
 */
function retargetEnemy(run, pid, combat) {
  // (provoqué, il ne lâche pas le guerrier)
  if (tauntingMember(combat)) return pid
  if (!isGroupCombat(combat) || combat.enemyCharge || !chance(ENEMY_RETARGET_CHANCE)) return pid
  const next = otherVictim(combat, pid)
  if (!next) return pid
  bringMemberForward(combat, next)
  const name = run.players[next]?.name ?? 'un allié'
  for (const member of combat.participants) {
    writeLog(run, member, member === next ? `${combat.enemyName} se tourne vers toi !` : `${combat.enemyName} se tourne vers ${name}.`)
  }
  return next
}

/** La phase des ennemis d'un combat de groupe : chacun agit à son tour contre la victime qu'il choisit. */
function runEnemyPhase(run, combat) {
  for (const refId of foeRefs(combat)) {
    if (!run.combats.includes(combat) || combat.actor !== 'enemy') return
    if (!bringFoeForward(combat, refId)) continue
    const victim = chooseVictim(combat)
    if (!victim) break
    bringMemberForward(combat, victim)
    enemyActs(run, victim, combat)
  }
  if (run.combats.includes(combat) && combat.actor === 'enemy') {
    endEnemyPhase(run, combat)
  }
}

function endEnemyPhase(run, combat) {
  for (const refId of foeRefs(combat)) {
    if (bringFoeForward(combat, refId)) combat.enemyEffects = reduceEffects(combat.enemyEffects)
  }
  // la provocation du guerrier s'use d'une phase
  if (combat.taunt && (combat.taunt.phases -= 1) <= 0) delete combat.taunt
  combat.actor = 'player'
  combat.turn += 1
  const party = partyOf(combat)
  const standing = standingMembers(combat)
  // tous repartent « pas fini » : chacun aura la main à son tour
  for (const pid of standing) {
    party[pid].ready = false
    delete party[pid].late
  }
  // du plus rapide au plus lent ; le premier a la main, les autres attendent leur tour
  delete combat.turnOf
  combat.order = turnOrder(run, combat)
  passHand(run, combat)
  if (run.combats.includes(combat) && isGroupCombat(combat) && !standingMembers(combat).length) {
    persistAllFoes(run, combat)
    closeCombat(run, combat.participants[0])
  }
}

/** En groupe, fin du tour de `pid` (ou de la phase des ennemis). */
function groupEndTurn(run, pid, combat) {
  if (combat.actor !== 'player') return
  const party = partyOf(combat)
  if (party[pid]?.ready || party[pid]?.down) {
    advanceTurn(run, combat)
    return
  }
  if (currentTurn(run, combat) !== pid) {
    // ce n'est pas son tour : il n'a rien à finir
    return
  }
  bringMemberForward(combat, pid)
  if (closePlayerTurn(run, pid, combat)) {
    return
  }
  party[pid].ready = true
  // son tour est fini : les points d'action qu'il n'a pas dépensés ne se gardent pas
  combat.playerAp = 0
  // son compagnon joue son propre tour avant que la main passe au suivant
  if (openSummonTurn(run, pid, combat)) return
  passHand(run, combat)
}

/*
 * La discussion du groupe. Les derniers messages vivent dans la campagne (`run.chat`) : tous les
 * joueurs les ont, y compris celui qui arrive en cours de route. Ils ne sont jamais enregistrés (la
 * sauvegarde les laisse de côté, un chargement repart d'une discussion vide) et ne voyagent que
 * d'un joueur à l'autre, comme le reste de la partie — jamais par le service de mise en relation.
 *   run.chat = [{ seq, pid, name, text, at }]   du plus ancien au plus récent
 */
export const CHAT_LIMITS = Object.freeze({
  /** Longueur maximale d'un message, en caractères. */
  length: 200,
  /** Nombre de messages gardés. */
  kept: 60,
})

/** `pid` écrit au groupe. Le texte est nettoyé (une seule ligne, sans caractères de contrôle) et borné. */
export function sendChat(run, pid, text) {
  const me = playerOf(run, pid)
  if (typeof text !== 'string') {
    return { ok: false, reason: 'Message illisible.' }
  }
  // une seule ligne : retours à la ligne, tabulations et caractères de contrôle deviennent des espaces
  const clean = [...text]
    .map((char) => (char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? ' ' : char))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  // coupé par caractères entiers : un émoji en fin de message n'est pas tranché en deux
  const kept = Array.from(clean).slice(0, CHAT_LIMITS.length).join('').trim()
  if (!kept) {
    return { ok: false, reason: 'Message vide.' }
  }
  run.chatSeq = (run.chatSeq ?? 0) + 1
  run.chat = [...(run.chat ?? []), { seq: run.chatSeq, pid, name: me.name, text: kept, at: timestamp() }].slice(-CHAT_LIMITS.kept)
  return { ok: true, seq: run.chatSeq }
}

/** Écrit dans le journal de `pid`, et de lui seul. */
function writeLog(run, pid, message) {
  const log = playerOf(run, pid).eventLog
  const text = message.slice(0, MAX_EVENT_LENGTH)
  log.unshift(`[${timestamp()}] ${text}`)
  if (log.length > MAX_LOG_ENTRIES) {
    log.length = MAX_LOG_ENTRIES
  }
}

/**
 * Journal personnel du personnage `pid`. Pendant un combat partagé, ses alliés du combat lisent
 * aussi la ligne, précédée de son nom : chacun suit ce que font les autres et ce qu'ils subissent.
 */
export function appendLog(run, pid, message) {
  writeLog(run, pid, message)
  const combat = run.combats?.length ? combatOf(run, pid) : null
  if (combat && combat.participants.length > 1) {
    const name = playerOf(run, pid).name
    for (const other of combat.participants) {
      if (other !== pid) writeLog(run, other, `${name} — ${message}`)
    }
  }
}

function xpForLevel(level) {
  return Math.floor(120 + (level - 1) * 90 + (level - 1) * (level - 1) * 40)
}

/** Matériaux qui n'entrent dans le sac qu'une fois trouvés (la pierre de résurrection n'existe qu'à plusieurs). */
const MATERIALS_ON_DEMAND = new Set(['resurrection_stone'])

function createMaterialBag() {
  const bag = {}
  for (const key of Object.keys(MATERIAL_LABELS)) {
    if (MATERIALS_ON_DEMAND.has(key)) continue
    bag[key] = 0
  }
  // Ensure misty_heart exists even if not yet in saved states
  bag.misty_heart ??= 0
  return bag
}

function currentMapById(mapId) {
  return MAPS[mapId] ?? null
}

/** Une campagne à plusieurs personnages : ses cartes ont plusieurs parties, une par joueur présent (voir growMapForParty). */
export function isGroupCampaign(run) {
  return (run?.playerOrder?.length ?? 0) >= 2
}

const WIDE_MAPS = new WeakMap()

/**
 * La carte `mapId` telle qu'elle est dans cette campagne. C'est sa définition, sauf si elle a
 * reçu d'autres parties : `width` est alors sa largeur entière et `viewWidth` celle d'une
 * partie, c'est-à-dire ce que l'écran montre à la fois.
 */
export function mapOf(run, mapId) {
  const map = currentMapById(mapId)
  const width = run?.world?.maps?.[mapId]?.width
  if (!map || !Number.isInteger(width) || width <= map.width) {
    return map
  }
  let wide = WIDE_MAPS.get(map)
  if (wide?.width !== width) {
    wide = { ...map, width, viewWidth: map.width }
    WIDE_MAPS.set(map, wide)
  }
  return wide
}

function mapEntries() {
  return Object.entries(MAPS)
}

// ─── Maps secrètes/loot procédurales et infinies ──────────────────────────────
// Les salles de butin et donjons secrets ne sont plus un pool fixe de maps
// réutilisées telles quelles : à chaque déclenchement, une nouvelle instance
// (id unique) est clonée depuis l'une des formes existantes puis recalibrée
// (rareté des coffres, puissance des ennemis) sur le niveau de la map d'origine,
// pour ne jamais s'épuiser et rester pertinente quel que soit le niveau atteint.

function levelRangeMid(map) {
  const raw = String(map?.levelRange ?? '1-1')
  const [a, b] = raw.split('-').map((n) => Number.parseInt(n, 10) || 1)
  return (a + (b ?? a)) / 2
}

function currentSourceLevelMid(run, pid) {
  const me = playerOf(run, pid)
  const map = currentMap(run, pid)
  return map ? levelRangeMid(map) : Math.max(1, me?.level ?? 1)
}

// Bande de rareté de coffres en fonction du niveau de la map d'origine (1..36+).
function chestRarityBandForLevel(level) {
  if (level <= 5) return ['common', 'uncommon', 'uncommon']
  if (level <= 10) return ['uncommon', 'rare', 'rare']
  if (level <= 16) return ['rare', 'rare', 'epic']
  if (level <= 22) return ['rare', 'epic', 'epic']
  if (level <= 28) return ['epic', 'epic', 'legendary']
  return ['epic', 'legendary', 'legendary', 'mythic']
}

export function generateProceduralSecretRoom(run, pid) {
  const templateId = randomChoice(SECRET_ROOM_IDS)
  const template = MAPS[templateId]
  if (!template) return templateId
  const sourceLevel = currentSourceLevelMid(run, pid)
  const rarities = chestRarityBandForLevel(sourceLevel)
  const newId = `secret_room_gen_${uid('room')}`
  const clone = deepClone(template)
  clone.id = newId
  clone.name = `${template.name} (Écho)`
  clone.levelRange = `${Math.max(1, Math.round(sourceLevel - 1))}-${Math.round(sourceLevel + 1)}`
  clone.chests = (clone.chests ?? []).map((chest, idx) => ({
    ...chest,
    rarityBias: rarities[idx % rarities.length],
  }))
  clone.originTemplateId = templateId
  MAPS[newId] = clone
  run.world.generatedMaps ??= {}
  run.world.generatedMaps[newId] = clone
  return newId
}

export function generateProceduralSecretDungeon(run, pid) {
  const sourceLevel = currentSourceLevelMid(run, pid)
  // Choisit la forme de donjon dont le niveau natif est le plus proche du niveau d'origine.
  const templateId = [...SECRET_DUNGEON_IDS].sort((a, b) => {
    const da = Math.abs(levelRangeMid(MAPS[a]) - sourceLevel)
    const db = Math.abs(levelRangeMid(MAPS[b]) - sourceLevel)
    return da - db
  })[0]
  const template = MAPS[templateId]
  if (!template) return templateId
  const nativeLevel = levelRangeMid(template)
  const rarities = chestRarityBandForLevel(sourceLevel)
  const newId = `secret_dungeon_gen_${uid('dungeon')}`
  const clone = deepClone(template)
  clone.id = newId
  clone.name = `${template.name.replace(' (Secret)', '')} (Écho)`
  clone.levelRange = `${Math.max(1, Math.round(sourceLevel - 1))}-${Math.round(sourceLevel + 1)}`
  clone.chests = (clone.chests ?? []).map((chest, idx) => ({
    ...chest,
    rarityBias: rarities[idx % rarities.length],
  }))
  // Recalibre la puissance des ennemis/boss (mêmes templates que la forme d'origine,
  // mais rééchelonnés pour coller au niveau réel de la map d'où vient le portail).
  clone.levelScale = clamp(sourceLevel / Math.max(1, nativeLevel), 0.55, 2.4)
  clone.originTemplateId = templateId
  MAPS[newId] = clone
  run.world.generatedMaps ??= {}
  run.world.generatedMaps[newId] = clone
  return newId
}

/**
 * Une Salle des Enfers pour ce groupe : la carte dessinée, avec un Cerbère calibré un peu au-dessus de
 * la carte d'où vient `pid` (voir HELL_RULES.levelBonus). Rend l'identifiant de la carte créée.
 */
export function generateHellHall(run, pid) {
  const template = MAPS[HELL_HALL_ID]
  const sourceLevel = currentSourceLevelMid(run, pid) + HELL_RULES.levelBonus
  const newId = `${HELL_HALL_ID}_gen_${uid('hell')}`
  const clone = deepClone(template)
  clone.id = newId
  clone.levelRange = `${Math.max(1, Math.round(sourceLevel - 1))}-${Math.round(sourceLevel + 1)}`
  clone.levelScale = clamp(sourceLevel / Math.max(1, levelRangeMid(template)), 0.55, 2.6)
  clone.originTemplateId = HELL_HALL_ID
  MAPS[newId] = clone
  run.world.generatedMaps ??= {}
  run.world.generatedMaps[newId] = clone
  return newId
}

/** Le Passeur a eu sa réponse : le sol se fend près de lui, sur un portail qui mène à la Salle des Enfers. */
function openHellPortal(run, pid, mapState, npc) {
  const me = playerOf(run, pid)
  const map = mapOf(run, me.mapId)
  const taken = new Set()
  for (const entity of [mapState.exit, mapState.backPortal, mapState.campPortal, ...mapState.npcs, ...mapState.chests.filter((chest) => !chest.opened), ...mapState.resources, ...(mapState.obstacles ?? []), ...mapState.enemies.filter((enemy) => enemy.alive), ...playersOnMap(run, me.mapId).map((player) => player.position)]) {
    if (entity) taken.add(toKey(entity.x, entity.y))
  }
  const spot = findNearestWalkable(map, npc.x, npc.y, taken, mapState.tiles)
  mapState.secretPortal = { x: spot.x, y: spot.y, targetMapId: generateHellHall(run, pid), hell: true }
  mapState.secretPortalRevealed = true
  for (const key of [toKey(spot.x, spot.y), ...mapNeighbors(spot.x, spot.y).map(([nx, ny]) => toKey(nx, ny))]) {
    if (!mapState.discovered.includes(key)) mapState.discovered.push(key)
  }
  tellFloor(run, me.mapId, 'Le sol se fend près du Passeur : un portail des Enfers vient de s’ouvrir.')
}

/**
 * Cerbère vient de tomber : il ne reviendra pas dans cette campagne (le Passeur ne se montrera plus).
 * Chaque joueur présent — qu'il se soit battu ou non — reçoit des éclats de boss, un cœur brumeux et
 * une pièce « Unique » pour sa classe, droit dans son sac ; et un coffre mythique sort de ses cendres.
 */
function noteHellKill(run, pid, enemy, participants) {
  const me = playerOf(run, pid)
  if (!enemy.isBoss || !currentMapById(me.mapId)?.isHell) {
    return
  }
  run.world.spawnCounters ??= { sinceSocketer: 0, sinceIdentifier: 0 }
  run.world.spawnCounters.hellDone = true
  const present = new Set([...participants, ...playersOnMap(run, me.mapId).map((player) => player.id)])
  for (const id of present) {
    const player = run.players[id]
    if (!player) continue
    addMaterial(run, id, 'boss_shard', HELL_RULES.shards)
    addMaterial(run, id, 'misty_heart', HELL_RULES.hearts)
    const relic = buildUniqueItem(run, id)
    addInventoryItem(run, id, relic)
    // son bilan de fin de combat le montre aussi
    if (player.pendingLootModal) {
      const modal = player.pendingLootModal
      modal.items = [...(modal.items ?? []), { ...relic }]
      const materials = (modal.materials ?? []).map((entry) => ({ ...entry }))
      for (const [material, quantity] of [['boss_shard', HELL_RULES.shards], ['misty_heart', HELL_RULES.hearts]]) {
        const known = materials.find((entry) => entry.material === material)
        if (known) known.quantity += quantity
        else materials.push({ material, quantity })
      }
      modal.materials = materials
    }
    writeLog(run, id, `Cerbère s’effondre, ses trois gueules enfin muettes : ${relic.name}, +${HELL_RULES.hearts} cœur brumeux, +${HELL_RULES.shards} éclats de boss. Un coffre sort de ses cendres.`)
  }
  dropRewardChest(run, me.mapId, { x: enemy.x, y: enemy.y }, 'mythic')
}

/**
 * Un boss qui a une scène de mort (Cerbère) vient de tomber : la carte le note (`bossFall`), et l'écran
 * de chacun de ceux qui s'y trouvent — qu'il se soit battu ou non — joue la scène. `seq` distingue deux chutes.
 */
function noteBossFall(run, pid, enemy) {
  if (!enemy.isBoss || !ENEMY_TEMPLATES[enemy.templateId]?.pattern?.deathScene) {
    return
  }
  const mapState = run.world.maps[playerOf(run, pid).mapId]
  if (!mapState) return
  mapState.bossFall = { seq: (mapState.bossFall?.seq ?? 0) + 1, templateId: enemy.templateId }
}

function mapNeighbors(x, y) {
  return [
    [x + 1, y],
    [x - 1, y],
    [x, y + 1],
    [x, y - 1],
  ]
}

function transformPoint(point, variant, width, height) {
  if (!point) {
    return null
  }
  if (variant === 'flip_x') {
    return { ...point, x: width - 1 - point.x }
  }
  if (variant === 'flip_y') {
    return { ...point, y: height - 1 - point.y }
  }
  if (variant === 'flip_xy') {
    return { ...point, x: width - 1 - point.x, y: height - 1 - point.y }
  }
  return { ...point }
}

function transformTiles(tiles, variant, width, height) {
  if (!tiles?.length || variant === 'none') {
    return [...(tiles ?? [])]
  }
  const out = Array.from({ length: height }, () => Array.from({ length: width }, () => '#'))
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source = transformPoint({ x, y }, variant, width, height)
      out[y][x] = tiles[source.y]?.[source.x] ?? '#'
    }
  }
  return out.map((row) => row.join(''))
}

function transformRect(rect, variant, width, height) {
  if (!rect) {
    return null
  }
  const box = {
    x: Math.max(0, Math.floor(rect.x ?? 0)),
    y: Math.max(0, Math.floor(rect.y ?? 0)),
    width: Math.max(1, Math.floor(rect.width ?? 1)),
    height: Math.max(1, Math.floor(rect.height ?? 1)),
  }
  if (variant === 'flip_x') {
    box.x = width - box.x - box.width
  } else if (variant === 'flip_y') {
    box.y = height - box.y - box.height
  } else if (variant === 'flip_xy') {
    box.x = width - box.x - box.width
    box.y = height - box.y - box.height
  }
  return box
}

function transformedNoSpawnZones(map, variant) {
  return (map.noSpawnZones ?? [])
    .map((zone) => transformRect(zone, variant, map.width, map.height))
    .filter(Boolean)
}

function markNoSpawnZones(map, tiles, blockedSet, zones) {
  for (const zone of zones) {
    const maxX = Math.min(map.width - 1, zone.x + zone.width - 1)
    const maxY = Math.min(map.height - 1, zone.y + zone.height - 1)
    for (let y = Math.max(0, zone.y); y <= maxY; y += 1) {
      for (let x = Math.max(0, zone.x); x <= maxX; x += 1) {
        if (mapIsWalkable(map, x, y, tiles)) {
          blockedSet.add(toKey(x, y))
        }
      }
    }
  }
}

function walkablePool(map, tiles, blockedSet) {
  const pool = []
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const key = toKey(x, y)
      if (!blockedSet.has(key) && mapIsWalkable(map, x, y, tiles)) {
        pool.push({ x, y })
      }
    }
  }
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const swap = randomInt(0, i)
    const tmp = pool[i]
    pool[i] = pool[swap]
    pool[swap] = tmp
  }
  return pool
}

function manhattanDistance(a, b) {
  if (!a || !b) {
    return 0
  }
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

function takeCellFromPool(pool, blockedSet, anchor = null, minDistance = 0) {
  if (!pool.length) {
    return null
  }
  let candidates = pool
    .map((cell, index) => ({ index, cell }))
    .filter((entry) => !blockedSet.has(toKey(entry.cell.x, entry.cell.y)))

  if (minDistance > 0 && anchor) {
    const distant = candidates.filter((entry) => manhattanDistance(anchor, entry.cell) >= minDistance)
    if (distant.length) {
      candidates = distant
    }
  }

  if (!candidates.length) {
    return null
  }

  const picked = candidates[randomInt(0, candidates.length - 1)]
  const [cell] = pool.splice(picked.index, 1)
  blockedSet.add(toKey(cell.x, cell.y))
  return cell
}

/**
 * La case libre la plus proche de (x, y) qui ne ferme aucun passage : un portail posé sur la seule case
 * qui sort d'un recoin — celui du départ, par exemple — obligerait à marcher dessus, et donc à changer
 * de carte, pour aller plus loin. Faute de mieux, la plus proche.
 */
function findOpenPortalCell(map, x, y, blocked, tiles, start) {
  const reach = walkingDistances(map, tiles, [start])
  const skip = new Set(blocked)
  for (let tries = 0; tries < 16; tries += 1) {
    const cell = findNearestWalkable(map, x, y, skip, tiles)
    const key = toKey(cell.x, cell.y)
    if (skip.has(key)) break
    if (reach.has(key)) {
      const shut = [...tiles]
      setTile(shut, cell.x, cell.y, '#')
      if (walkingDistances(map, shut, [start]).size === reach.size - 1) return cell
    }
    skip.add(key)
  }
  return findNearestWalkable(map, x, y, blocked, tiles)
}

function findNearestWalkable(map, x, y, blockedSet = new Set(), tiles = map.tiles) {
  if (mapIsWalkable(map, x, y, tiles) && !blockedSet.has(toKey(x, y))) {
    return { x, y }
  }

  const visited = new Set([toKey(x, y)])
  const queue = [{ x, y }]
  while (queue.length) {
    const cell = queue.shift()
    for (const [nx, ny] of mapNeighbors(cell.x, cell.y)) {
      const key = toKey(nx, ny)
      if (visited.has(key)) {
        continue
      }
      visited.add(key)
      if (mapIsWalkable(map, nx, ny, tiles) && !blockedSet.has(key)) {
        return { x: nx, y: ny }
      }
      if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height) {
        queue.push({ x: nx, y: ny })
      }
    }
  }
  for (let yy = 0; yy < map.height; yy += 1) {
    for (let xx = 0; xx < map.width; xx += 1) {
      if (mapIsWalkable(map, xx, yy, tiles) && !blockedSet.has(toKey(xx, yy))) {
        return { x: xx, y: yy }
      }
    }
  }
  return { x: 1, y: 1 }
}

function placeRandomizedEntities(map, tiles, entities, pool, blockedSet, startCell, minDistance, mapper) {
  return entities.map((entry) => {
    let cell
    if (entry.fixed && entry.x != null && entry.y != null && mapIsWalkable(map, entry.x, entry.y, tiles)) {
      cell = { x: entry.x, y: entry.y }
    } else {
      const randomCell = takeCellFromPool(pool, blockedSet, startCell, minDistance)
      cell = randomCell ?? findNearestWalkable(map, entry.x ?? startCell?.x ?? 1, entry.y ?? startCell?.y ?? 1, blockedSet, tiles)
    }
    blockedSet.add(toKey(cell.x, cell.y))
    return mapper(entry, cell)
  })
}

const TRAP_CLUSTER_DIRECTIONS = [
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
]

function shuffled(list) {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// Place une grappe de pièges sur 2-3 cases voisines alignées, en vérifiant à chaque
// étape que la case est bien du sol franc (jamais un mur ni une case déjà occupée) —
// avec repli sur une grappe plus courte, voire une case unique, si l'espace manque.
function placeTrapCluster(map, tiles, trapDef, pool, blockedSet, startCell) {
  const isFreeFloor = (x, y) => mapIsWalkable(map, x, y, tiles) && !blockedSet.has(toKey(x, y))

  // Note : takeCellFromPool réserve déjà la case dans blockedSet en la retournant —
  // ne pas la re-vérifier avec isFreeFloor (qui échouerait systématiquement).
  let origin = null
  if (trapDef.fixed && trapDef.x != null && trapDef.y != null && isFreeFloor(trapDef.x, trapDef.y)) {
    origin = { x: trapDef.x, y: trapDef.y }
  } else {
    origin = takeCellFromPool(pool, blockedSet, startCell, 2)
  }
  if (!origin) {
    return []
  }

  const desiredCount = Math.max(1, trapDef.count ?? randomInt(2, 3))
  const directions =
    trapDef.direction === 'horizontal'
      ? [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }]
      : trapDef.direction === 'vertical'
        ? [{ dx: 0, dy: 1 }, { dx: 0, dy: -1 }]
        : shuffled(TRAP_CLUSTER_DIRECTIONS)

  for (let size = desiredCount; size >= 1; size -= 1) {
    for (const dir of directions) {
      const cells = [origin]
      let ok = true
      for (let i = 1; i < size; i += 1) {
        const nx = origin.x + dir.dx * i
        const ny = origin.y + dir.dy * i
        if (!isFreeFloor(nx, ny)) {
          ok = false
          break
        }
        cells.push({ x: nx, y: ny })
      }
      if (ok) {
        for (const cell of cells) {
          blockedSet.add(toKey(cell.x, cell.y))
        }
        return cells.map((cell, idx) => ({
          id: `${trapDef.id}_${idx}`,
          type: trapDef.type,
          x: cell.x,
          y: cell.y,
          triggered: false,
        }))
      }
    }
  }

  blockedSet.add(toKey(origin.x, origin.y))
  return [{ id: `${trapDef.id}_0`, type: trapDef.type, x: origin.x, y: origin.y, triggered: false }]
}

function placeTrapGroups(map, tiles, trapDefs, pool, blockedSet, startCell) {
  const traps = []
  for (const trapDef of trapDefs) {
    traps.push(...placeTrapCluster(map, tiles, trapDef, pool, blockedSet, startCell))
  }
  return traps
}

/** Le sens du couloir dont `(x, y)` est une case : du sol devant et derrière, un mur de chaque côté. */
function corridorAxis(map, tiles, x, y) {
  const open = (dx, dy) => mapIsWalkable(map, x + dx, y + dy, tiles)
  if (open(1, 0) && open(-1, 0) && !open(0, 1) && !open(0, -1)) return { dx: 1, dy: 0 }
  if (open(0, 1) && open(0, -1) && !open(1, 0) && !open(-1, 0)) return { dx: 0, dy: 1 }
  return null
}

/**
 * Deux ou trois jets de flammes à la file. De préférence dans un couloir : on ne peut pas les
 * contourner, il faut passer entre deux jets. Ils s'allument l'un après l'autre, comme une vague.
 */
function placeFlameJets(map, tiles, pool, blockedSet, startCell) {
  const free = (x, y) => mapIsWalkable(map, x, y, tiles) && !blockedSet.has(toKey(x, y))
  const wanted = randomInt(2, 3)
  const origins = shuffled(
    pool.filter((cell) => free(cell.x, cell.y) && manhattanDistance(cell, startCell) >= 3 && corridorAxis(map, tiles, cell.x, cell.y)),
  )
  let cells = null
  for (const origin of origins.slice(0, 16)) {
    const axis = corridorAxis(map, tiles, origin.x, origin.y)
    const line = [origin]
    for (const sign of [1, -1]) {
      for (let step = 1; line.length < wanted; step += 1) {
        const x = origin.x + axis.dx * step * sign
        const y = origin.y + axis.dy * step * sign
        if (!free(x, y) || !corridorAxis(map, tiles, x, y)) break
        line.push({ x, y })
      }
    }
    if (!cells || line.length > cells.length) cells = line
    if (cells.length >= wanted) break
  }
  if (cells) {
    for (const cell of cells) blockedSet.add(toKey(cell.x, cell.y))
  } else {
    // pas de couloir sur cette carte : une rangée en terrain ouvert, comme les chausse-trapes
    cells = placeTrapCluster(map, tiles, { id: 'flame', type: 'flame', count: wanted }, pool, blockedSet, startCell)
  }
  cells = [...cells].sort((a, b) => a.x - b.x || a.y - b.y)
  const id = uid('trap_flame')
  const base = randomInt(0, TRAP_TIMING.flameCycle - 1)
  return cells.map((cell, index) => ({
    id: `${id}_${index}`,
    type: 'flame',
    x: cell.x,
    y: cell.y,
    triggered: false,
    // décalage dans le cycle : les bouches voisines crachent l'une après l'autre
    offset: base + index * TRAP_TIMING.flameStagger,
    phase: 'idle',
  }))
}

/** Nombre de pas depuis `from` jusqu'à chaque case, la case `closed` étant murée. */
function stepsAvoiding(map, tiles, from, closed) {
  const steps = new Map([[toKey(from.x, from.y), 0]])
  const queue = [from]
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head]
    const next = steps.get(toKey(cell.x, cell.y)) + 1
    for (const [nx, ny] of mapNeighbors(cell.x, cell.y)) {
      const key = toKey(nx, ny)
      if (steps.has(key) || key === closed || !mapIsWalkable(map, nx, ny, tiles)) continue
      steps.set(key, next)
      queue.push({ x: nx, y: ny })
    }
  }
  return steps
}

/**
 * Une herse : dans un couloir, une dalle (`x`, `y`) et, juste avant elle en venant du départ, la
 * case où le mur s'abat (`gate`). Elle n'est posée que là où elle force vraiment à avancer : le mur
 * coupe la carte en deux, ou impose un long détour pour revenir sur ses pas. Null si aucun couloir
 * ne s'y prête.
 */
function placeGateTrap(map, tiles, blockedSet, startCell) {
  const free = (x, y) => mapIsWalkable(map, x, y, tiles) && !blockedSet.has(toKey(x, y))
  const fromStart = stepsAvoiding(map, tiles, startCell, null)
  const spots = []
  for (const [key, steps] of fromStart) {
    const [x, y] = key.split(',').map(Number)
    const axis = steps >= 3 && free(x, y) ? corridorAxis(map, tiles, x, y) : null
    if (!axis) continue
    // la dalle : la voisine du couloir qui s'éloigne du départ
    const plate = [1, -1]
      .map((sign) => ({ x: x + axis.dx * sign, y: y + axis.dy * sign }))
      .find((cell) => fromStart.get(toKey(cell.x, cell.y)) === steps + 1 && free(cell.x, cell.y))
    if (!plate) continue
    const walled = stepsAvoiding(map, tiles, startCell, key)
    const back = walled.get(toKey(plate.x, plate.y))
    if (back === undefined) {
      // le mur coupe la carte : il faut de la place des deux côtés
      const beyond = fromStart.size - 1 - walled.size
      if (beyond >= 6 && walled.size >= 6) spots.push({ gate: { x, y }, plate, worth: 100 + Math.min(beyond, walled.size) })
    } else if (back - (steps + 1) >= GATE_MIN_DETOUR) {
      spots.push({ gate: { x, y }, plate, worth: back - (steps + 1) })
    }
  }
  if (!spots.length) return null
  const spot = randomChoice(spots.sort((a, b) => b.worth - a.worth).slice(0, 4))
  blockedSet.add(toKey(spot.gate.x, spot.gate.y))
  blockedSet.add(toKey(spot.plate.x, spot.plate.y))
  return { id: uid('trap_gate'), type: 'gate', x: spot.plate.x, y: spot.plate.y, gate: spot.gate, triggered: false, closed: false }
}

/**
 * Un rocher : dans un couloir droit, la dalle (`x`, `y`) et, trois ou quatre cases plus loin, l'endroit
 * de la voûte d'où il se décroche (`from`). Il roule de là vers la dalle (`dir`) et continue tout
 * droit tant qu'il y a du sol. Là où la carte a un couloir assez long, tout le trajet entre les deux
 * est ce couloir : on ne l'évite pas d'un pas de côté, il faut courir jusqu'à en sortir. Sur une carte
 * sans couloir, il est posé en terrain ouvert. Null si rien ne s'y prête.
 */
function placeBoulderTrap(map, tiles, blockedSet, startCell) {
  const free = (x, y) => mapIsWalkable(map, x, y, tiles) && !blockedSet.has(toKey(x, y))
  const inCorridor = []
  const inTheOpen = []
  for (let y = 0; y < tiles.length; y += 1) {
    for (let x = 0; x < (tiles[y]?.length ?? 0); x += 1) {
      if (!free(x, y) || manhattanDistance({ x, y }, startCell) < 4) continue
      const axis = corridorAxis(map, tiles, x, y)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (const runUp of BOULDER_RUN_UPS) {
          // de la voûte à la dalle : du sol libre, d'un seul tenant
          const lane = Array.from({ length: runUp }, (_, index) => ({ x: x + dx * (index + 1), y: y + dy * (index + 1) }))
          if (!lane.every((cell) => free(cell.x, cell.y))) continue
          const plate = lane.at(-1)
          if (manhattanDistance(plate, startCell) < 3) continue
          const walled = axis && (axis.dx !== 0) === (dx !== 0) && lane.every((cell) => corridorAxis(map, tiles, cell.x, cell.y))
          ;(walled ? inCorridor : inTheOpen).push({ from: { x, y }, plate, dir: { dx, dy } })
        }
      }
    }
  }
  // de préférence un couloir (on ne l'évite pas d'un pas de côté) ; à défaut, en terrain ouvert
  const spots = inCorridor.length ? inCorridor : inTheOpen
  if (!spots.length) return null
  const spot = randomChoice(spots)
  blockedSet.add(toKey(spot.from.x, spot.from.y))
  blockedSet.add(toKey(spot.plate.x, spot.plate.y))
  return { id: uid('trap_boulder'), type: 'boulder', x: spot.plate.x, y: spot.plate.y, from: spot.from, dir: spot.dir, triggered: false }
}

/**
 * Le portail de retour d'une carte : celui que sa fiche dessine — la sortie d'une salle au trésor, d'une
 * zone secrète ou de la Salle des Enfers, qui ramène d'où l'on vient. Les étages du parcours n'en ont plus
 * (l'utilisateur, le 2026-12-16 : « supprimer les portails permettant de revenir dans la map précédente, sauf
 * celui du début permettant d'aller au camp ») : on ne redescend pas d'un étage.
 */
function defaultBackPortalForMap(mapId, map) {
  return map?.backPortal ?? null
}

/** Un étage du parcours sans sortie (le dernier) : sans portail de retour, seul un portail du campement permet d'en repartir. */
function campOnlyWayOut(mapId, map) {
  return MAP_ORDER.indexOf(mapId) > 0 && Boolean(map) && !map.exit && !map.backPortal
}

/**
 * Là où se tenait le portail de retour d'un étage du parcours, près du départ : il n'y a plus de portail,
 * mais la case reste dégagée à la création de l'étage — rien ne s'y pose, et les étages se tirent
 * exactement comme avant. Null pour la première carte, le tutoriel et les cartes hors parcours.
 */
function formerBackPortalSpot(mapId, map) {
  const index = MAP_ORDER.indexOf(mapId)
  if (index <= 0 || !map || mapId === TUTORIAL_MAP_ID || map.backPortal) return null
  return { x: map.start?.x ?? 1, y: map.start?.y ?? 1 }
}

/** Les araignées de passage qui peuvent s'ajouter aux monstres d'une carte, selon son niveau. */
function proceduralSpiderPool(map) {
  const minLevel = Number.parseInt(String(map?.levelRange ?? '1').split('-')[0], 10) || 1
  if (minLevel >= 28) return ['cave_spider', 'broodmother_spider', 'crypt_spider']
  if (minLevel >= 16) return ['obsidian_spider', 'crypt_spider']
  if (minLevel >= 5) return ['crypt_spider', 'ashen_spider']
  return ['ashen_spider']
}

function proceduralSpiderTemplateForMap(map) {
  const pool = proceduralSpiderPool(map)
  // (une seule sorte : pas de tirage, les étages se tirent exactement comme avant)
  return pool.length > 1 ? (randomChoice(pool) ?? pool[0]) : pool[0]
}

/**
 * Ce que les araignées de passage ajoutent en moyenne aux monstres d'une carte du parcours :
 * { templates, count } — les sortes possibles, à chances égales, et leur nombre moyen par étage.
 * Sert au simulateur à mesurer la vie moyenne des monstres d'une carte sans rien tirer.
 */
export function passingSpidersOf(mapId) {
  const map = currentMapById(mapId)
  if (!map || mapId === TUTORIAL_MAP_ID || map.isSecretRoom || map.isHell) return { templates: [], count: 0 }
  const minLevel = Number.parseInt(String(map.levelRange ?? '1').split('-')[0], 10) || 1
  const maxCount = map.isSecret ? 1 : PROCEDURAL_SPIDER_MAX_COUNT
  const pack = minLevel >= PROCEDURAL_SPIDER_PACK_LEVEL ? PROCEDURAL_SPIDER_PACK_CHANCE : 0
  return {
    templates: proceduralSpiderPool(map),
    count: (map.isSecret ? 0.72 : PROCEDURAL_SPIDER_SPAWN_CHANCE) * (pack * maxCount + (1 - pack)),
  }
}

function proceduralSpiderSpawnsForMap(mapId, map) {
  if (!map || mapId === TUTORIAL_MAP_ID || map.isSecretRoom || map.isHell) {
    return []
  }
  const minLevel = Number.parseInt(String(map.levelRange ?? '1').split('-')[0], 10) || 1
  const baseChance = map.isSecret ? 0.72 : PROCEDURAL_SPIDER_SPAWN_CHANCE
  if (!chance(baseChance)) {
    return []
  }
  const maxCount = map.isSecret ? 1 : PROCEDURAL_SPIDER_MAX_COUNT
  const count = minLevel >= PROCEDURAL_SPIDER_PACK_LEVEL && chance(PROCEDURAL_SPIDER_PACK_CHANCE) ? maxCount : 1
  return Array.from({ length: count }, (_, index) => ({
    id: uid(`spider_${mapId}_${index}`),
    templateId: proceduralSpiderTemplateForMap(map),
  }))
}
function createEnemyInstance(spawn, cell, isBoss = false) {
  const template = enemyById(spawn.templateId)
  return {
    id: spawn.id ?? uid('enemy'),
    templateId: spawn.templateId,
    x: cell.x,
    y: cell.y,
    isBoss,
    alive: true,
    currentHp: template?.maxHp ?? 1,
    currentMana: template?.maxMana ?? 0,
  }
}

/**
 * Combien de personnages un étage accueille : deux ou trois, tirés au hasard, jamais plus — seul comme
 * à plusieurs (la carte agrandie garde les mêmes, répartis entre ses parties). Décision de
 * l'utilisateur, 2026-12-10 : « par zone, et aussi en multi, je veux max 2 à 3 pnj ».
 */
export const NPC_RULES = Object.freeze({ fewest: 2, most: 3 })

/** Ce qui se dresse sur la carte sans être un personnage : forge runique, autel lunaire, cercle rituel, autel assiégé, cage d'un événement. */
const NPC_OBJECT_ROLES = new Set(['runic_forge', 'shrine', 'ritual', 'defense_altar'])
export function isNpcPerson(npc) {
  if (NPC_OBJECT_ROLES.has(npc?.role)) return false
  // (la cage d'un événement est un objet ; celle d'un artisan du campement, c'est lui qu'on voit)
  return !(npc?.role === 'prisoner' && !npc.artisan)
}

/**
 * Ceux qu'un étage garde toujours, quel que soit le nombre : un PNJ dessiné à sa place, un donneur de
 * quête, le Passeur des Enfers, l'artisan en cage (sa cage est l'événement de l'étage), le marchand
 * égaré qu'annonce la règle de l'étage.
 */
function npcStays(npc, modifiers = []) {
  if (npc.fixed || npc.role === 'quest' || npc.role === 'hell_keeper' || npc.role === 'prisoner') return true
  return npc.role === 'wandering_merchant' && modifiers.includes('lost_merchant')
}

/**
 * Ne garde que deux ou trois personnages sur l'étage qu'on vient de créer (`npcs`, modifié sur place).
 * Restent d'abord ceux de `npcStays`, puis l'artisan qui demande un service (il ouvre un bâtiment pour
 * toute la campagne ; sinon il attend une carte suivante), puis le PNJ aux énigmes d'un étage qui cache
 * un portail secret (son énigme l'ouvre) ; les autres au hasard. Le sertisseur ou la voyante écartés
 * reviennent au plus tôt sur l'étage suivant. Rend ceux qui sont partis.
 */
function keepFewNpcs(npcs, modifiers, counters, { secretPortal = false } = {}) {
  const people = npcs.filter(isNpcPerson)
  if (people.length <= NPC_RULES.fewest) return []
  const room = chance(0.5) ? NPC_RULES.fewest : NPC_RULES.most
  if (people.length <= room) return []
  const rank = (npc) => {
    if (npcStays(npc, modifiers)) return 0
    if (npc.role === 'artisan') return 1
    if (npc.role === 'lore' && secretPortal) return 2
    // (le Boutefeu passe avant les autres : son duel est le niveau bonus de l'étage)
    if (npc.role === 'duelist') return 2.5
    return 3
  }
  const ordered = shuffled(people).sort((a, b) => rank(a) - rank(b))
  // (ceux qui restent toujours restent tous — jamais plus de trois sur les cartes d'aujourd'hui, un test y veille)
  const keep = Math.max(room, ordered.filter((npc) => rank(npc) === 0).length)
  const gone = new Set(ordered.slice(keep).map((npc) => npc.id))
  const removed = []
  for (let at = npcs.length - 1; at >= 0; at -= 1) {
    const npc = npcs[at]
    if (!gone.has(npc.id)) continue
    removed.push(...npcs.splice(at, 1))
    if (npc.role === 'spirit_socketer') counters.sinceSocketer = SPIRIT_SOCKETER_MIN_GAP - 1
    if (npc.role === 'spirit_identifier') counters.sinceIdentifier = SPIRIT_IDENTIFIER_MIN_GAP - 1
    // (le Boutefeu écarté faute de place garde un peu d'avance pour l'étage suivant)
    if (npc.role === 'duelist') counters.sinceDuelist = 1
  }
  return removed
}

/**
 * Le Boutefeu et son Duel des mèches : au hasard à partir de la troisième carte, de plus en plus
 * probable tant qu'il n'est pas venu. Il compte parmi les deux ou trois personnages de l'étage.
 */
function rollDuelistSpawn(mapId, pool, blocked, start, npcs, counters) {
  if (MAP_ORDER.indexOf(mapId) < DUEL_RULES.fromMap) return
  const missed = counters.sinceDuelist ?? 0
  const cell = chance(Math.min(1, DUEL_RULES.spawnChance + DUEL_RULES.spawnChanceStep * missed)) ? takeCellFromPool(pool, blocked, start, 2) : null
  if (!cell) {
    counters.sinceDuelist = missed + 1
    return
  }
  blocked.add(toKey(cell.x, cell.y))
  counters.sinceDuelist = 0
  npcs.push({ id: uid('duelist'), name: DUELIST.name, role: 'duelist', portrait: DUELIST.portrait, dialogue: DUELIST.dialogue, completedBy: [], x: cell.x, y: cell.y })
}

/**
 * Deux fois moins de ressources à récolter sur les cartes (décision de l'utilisateur, 2026-12-10 : « je
 * veux 2 fois moins de ressource dans les maps, les ressources récoltables j'entends »).
 */
export const HARVEST_SHARE = 0.5

/**
 * Ne garde que la part HARVEST_SHARE des ressources à récolter posées au hasard dans `list` (modifiée
 * sur place) : sorte par sorte, au hasard, un reste fractionnaire se jouant à pile ou face — on en
 * garde en moyenne exactement la moitié, et chaque sorte reste possible. Les filons des zones et des
 * recoins (dessinés par la salle, ou au bout d'un obstacle : `zone`) ne sont pas touchés, ni ce qui
 * n'est pas une ressource à récolter (obstacles, monticules). Une ressource ne bloque pas le passage :
 * en retirer n'ouvre aucun chemin. Rend celles qui sont parties.
 */
function thinHarvest(list) {
  const byType = new Map()
  for (const entry of list) {
    if (!RESOURCE_TABLE[entry.type] || entry.zone) continue
    byType.set(entry.type, [...(byType.get(entry.type) ?? []), entry])
  }
  const gone = new Set()
  for (const group of byType.values()) {
    const share = group.length * HARVEST_SHARE
    const keep = Math.floor(share) + (chance(share - Math.floor(share)) ? 1 : 0)
    for (const entry of shuffled(group).slice(keep)) gone.add(entry)
  }
  for (let at = list.length - 1; at >= 0; at -= 1) {
    if (gone.has(list[at])) list.splice(at, 1)
  }
  return [...gone]
}

/** L'artisan du campement qu'une carte du parcours (rang `index`) garde en cage, s'il en reste un à délivrer. */
function captiveArtisanFor(index, artisans) {
  return index >= 0 ? artisans.map((id) => ARTISANS[id]).find((artisan) => artisan?.way === 'rescue' && index >= artisan.fromMap) ?? null : null
}

function rollAuxiliaryNpcSpawns(map, mapId, pool, blocked, start, npcs, counters) {
  if (map.isSecret || map.isSecretRoom || mapId === TUTORIAL_MAP_ID) {
    return
  }
  counters.sinceSocketer = (counters.sinceSocketer ?? 0) + 1
  counters.sinceIdentifier = (counters.sinceIdentifier ?? 0) + 1

  let spawnedSocketer = false
  if (counters.sinceSocketer >= SPIRIT_SOCKETER_MIN_GAP && chance(SPIRIT_SOCKETER_SPAWN_CHANCE)) {
    const cell = takeCellFromPool(pool, blocked, start, 2)
    if (cell) {
      blocked.add(toKey(cell.x, cell.y))
      npcs.push({
        id: uid('spirit_socketer'),
        name: randomChoice(SPIRIT_SOCKETER_NAMES),
        role: 'spirit_socketer',
        portrait: WIZZARD_ASSET,
        dialogue: 'Apporte-moi tes pierres d\'esprit. Ici, sur le terrain, ma main est plus sûre qu\'au camp.',
        x: cell.x,
        y: cell.y,
      })
      counters.sinceSocketer = 0
      spawnedSocketer = true
    }
  }

  // Jamais sur la même map que le sertisseur.
  if (!spawnedSocketer && counters.sinceIdentifier >= SPIRIT_IDENTIFIER_MIN_GAP && chance(SPIRIT_IDENTIFIER_SPAWN_CHANCE)) {
    const cell = takeCellFromPool(pool, blocked, start, 2)
    if (cell) {
      blocked.add(toKey(cell.x, cell.y))
      npcs.push({
        id: uid('spirit_identifier'),
        name: randomChoice(SPIRIT_IDENTIFIER_NAMES),
        role: 'spirit_identifier',
        portrait: ROGUE_ASSET,
        dialogue: 'Une pierre non identifiée ? Je peux en révéler la nature, contre un peu de ton expérience.',
        x: cell.x,
        y: cell.y,
      })
      counters.sinceIdentifier = 0
    }
  }
}

/**
 * L'autel lunaire : dans une zone secrète, au hasard, tant qu'un personnage de la campagne n'a pas
 * encore reçu sa bénédiction (`wanted`). Une zone secrète sans autel augmente la chance de la suivante.
 */
function rollShrineSpawn(map, pool, blocked, start, npcs, counters, wanted) {
  if (!map.isSecret || map.isHell || !wanted || npcs.some((npc) => npc.role === 'shrine')) {
    return
  }
  const missed = counters.sinceShrine ?? 0
  const cell = chance(Math.min(1, SHRINE_SPAWN_CHANCE + SHRINE_SPAWN_CHANCE_STEP * missed)) ? takeCellFromPool(pool, blocked, start, 3) : null
  if (!cell) {
    counters.sinceShrine = missed + 1
    return
  }
  blocked.add(toKey(cell.x, cell.y))
  counters.sinceShrine = 0
  npcs.push({
    id: uid('lunar_altar'),
    name: 'Autel Lunaire',
    role: 'shrine',
    portrait: '/assets/Icons/lunar_altar.svg',
    dialogue: 'Un autel de pierre baigné d\'une lumière argentée. Il semble attendre une présence.',
    x: cell.x,
    y: cell.y,
  })
}

/**
 * Le Passeur des Enfers : dans une zone secrète, au hasard, tant que Cerbère n'a pas été vaincu dans
 * cette campagne. Il porte une seule énigme, tirée au sort — bien plus tordue que celles des cartes.
 */
function rollHellKeeperSpawn(map, pool, blocked, start, npcs, counters) {
  if (!map.isSecret || map.isHell || counters.hellDone || npcs.some((npc) => npc.role === 'hell_keeper')) {
    return
  }
  const missed = counters.sinceHellKeeper ?? 0
  const cell = chance(Math.min(1, HELL_RULES.keeperChance + HELL_RULES.keeperChanceStep * missed)) ? takeCellFromPool(pool, blocked, start, 3) : null
  if (!cell) {
    counters.sinceHellKeeper = missed + 1
    return
  }
  blocked.add(toKey(cell.x, cell.y))
  counters.sinceHellKeeper = 0
  npcs.push({
    id: uid('hell_keeper'),
    name: HELL_KEEPER.name,
    role: 'hell_keeper',
    portrait: HELL_KEEPER.portrait,
    dialogue: HELL_KEEPER.dialogue,
    riddlePool: [randomChoice(HELL_RIDDLES)],
    x: cell.x,
    y: cell.y,
  })
}

/** Vrai si l'étage porte ce modificateur. */
function floorHas(mapState, id) {
  return Boolean(mapState?.modifiers?.includes(id))
}

/** Le nombre de modificateurs difficiles de l'étage. */
function hardModifierCount(mapState) {
  return (mapState?.modifiers ?? []).filter((id) => FLOOR_MODIFIERS[id]?.hard).length
}

/**
 * Les modificateurs d'un étage qu'on vient de créer : un ou deux sur les cartes du parcours, parfois un
 * seul et jamais un difficile sur la première ; aucun ailleurs (tutoriel, zones secrètes).
 */
function rollFloorModifiers(mapId, { merchant = true } = {}) {
  const index = MAP_ORDER.indexOf(mapId)
  if (index < 0) {
    return []
  }
  // (un étage qui a déjà ses trois personnages n'a pas de place pour un marchand égaré)
  const all = Object.values(FLOOR_MODIFIERS).filter((entry) => merchant || entry.id !== 'lost_merchant')
  if (index === 0) {
    return chance(FLOOR_RULES.firstMapChance) ? [randomChoice(all.filter((entry) => !entry.hard)).id] : []
  }
  return shuffled(all.map((entry) => entry.id)).slice(0, chance(FLOOR_RULES.twoChance) ? 2 : 1)
}

/** Les modificateurs d'un étage, prêts à afficher : [{ id, name, text, hard }]. */
export function floorModifiersOf(run, mapId) {
  return (run?.world?.maps?.[mapId]?.modifiers ?? []).map((id) => FLOOR_MODIFIERS[id]).filter(Boolean)
}

/** Ce que l'or d'un monstre vaut sur cet étage : plus avec chaque modificateur difficile, plus encore s'il est enragé. */
function floorGoldFactor(mapState, enemy) {
  const enraged = floorHas(mapState, 'enraged') && !enemy?.isBoss ? FLOOR_RULES.enragedGold : 1
  return (1 + FLOOR_RULES.goldPerHard * hardModifierCount(mapState)) * enraged * (enemy?.elite ? EVENT_RULES.eliteGold : 1)
}

/** Vrai si la case x est dans la brume qui avance (événement « mist » encore en cours ou perdu). */
function inAdvancingMist(mapState, map, x) {
  const event = mapState?.event
  if (event?.kind !== 'mist' || event.status === 'done') return false
  const width = mapState.width ?? map?.width ?? 0
  const covered = Math.min(width, event.covered ?? 0)
  return event.from === 'right' ? x >= width - covered : x < covered
}

/** La zone claire d'un étage où la brume se referme, centrée sur `center` (le boss) : au départ elle couvre tout le sol, et un peu plus. */
function createStorm(tiles, center) {
  let far = 0
  tiles.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === '.') far = Math.max(far, Math.hypot(x - center.x, y - center.y))
    }
  })
  const start = Math.ceil(far) + FLOOR_RULES.stormGrace
  return { cx: center.x, cy: center.y, start, radius: start, steps: 0 }
}

/** La carte vient de s'agrandir : la zone claire repart assez large pour couvrir la nouvelle partie. */
function growStorm(mapState) {
  const storm = mapState.storm
  const wider = createStorm(mapState.tiles, { x: storm.cx, y: storm.cy })
  const extra = wider.start - storm.start
  if (extra > 0) {
    storm.start += extra
    storm.radius += extra
  }
}

/** Vrai si la brume qui se referme est à l'œuvre sur cet étage (elle se dissipe quand le boss tombe). */
function stormActive(mapState) {
  return Boolean(mapState?.storm) && !mapState.bossDefeated && floorHas(mapState, 'thick_mist')
}

/** Vrai si cette case est dans la brume : hors de la zone claire qui se referme, ou sous la brume qui avance (ancien événement). */
function inMist(mapState, map, x, y) {
  const storm = mapState?.storm
  if (stormActive(mapState) && Math.hypot(x - storm.cx, y - storm.cy) > storm.radius) return true
  return inAdvancingMist(mapState, map, x)
}

/**
 * La zone claire d'un étage où la brume se referme, pour l'écran : { cx, cy, radius, start, min, active },
 * ou null. `active` : faux une fois le boss vaincu (la brume s'est dissipée).
 */
export function floorStormOf(run, mapId) {
  const mapState = run?.world?.maps?.[mapId]
  const storm = mapState?.storm
  if (!storm || !floorHas(mapState, 'thick_mist')) return null
  return { cx: storm.cx, cy: storm.cy, radius: storm.radius, start: storm.start, min: FLOOR_RULES.stormMinRadius, active: !mapState.bossDefeated }
}

/**
 * Un joueur vient de faire un pas sur un étage où la brume se referme : la zone claire rétrécit au
 * fil des pas de tout le groupe, et celui qui marche dans la brume y laisse des points de vie —
 * jusqu'au dernier : elle tue celui qui s'y attarde. Rend true s'il vient d'y tomber.
 */
function noteStormStep(run, pid, mapState, from, x, y) {
  if (!stormActive(mapState)) return false
  const storm = mapState.storm
  const me = playerOf(run, pid)
  const before = storm.radius
  storm.steps += 1
  storm.radius = Math.max(FLOOR_RULES.stormMinRadius, storm.start - Math.floor(storm.steps / FLOOR_RULES.stormEvery))
  if (storm.radius < before && storm.radius === FLOOR_RULES.stormMinRadius) {
    tellFloor(run, me.mapId, 'La brume s’est refermée : il ne reste que l’antre du boss.')
  }
  if (Math.hypot(x - storm.cx, y - storm.cy) <= storm.radius) return false
  const wasOut = Math.hypot(from.x - storm.cx, from.y - storm.cy) > before
  me.hp = Math.max(0, me.hp - Math.max(1, Math.floor(derivedStats(run, pid).maxHp * FLOOR_RULES.stormStepDamage)))
  if (me.hp > 0) {
    if (!wasOut) appendLog(run, pid, 'Tu es dans la brume : elle te ronge à chaque pas, jusqu’à te tuer. Regagne la zone claire, vers le boss.')
    return false
  }
  fallOnMap(run, pid, 'La brume a eu raison de toi.', `${me.name} est tombé dans la brume.`)
  return true
}

/**
 * Un héros meurt sur la carte, hors combat (la brume, un piège). Comme après une défaite : seul, il
 * repart du début de la carte et y laisse de l'or — ou la campagne s'arrête, en hardcore ; à plusieurs
 * il reste à terre là où il est tombé, et un allié peut le relever. Une idole de renaissance le garde
 * debout, sur place. Les autres joueurs sont prévenus.
 */
function fallOnMap(run, pid, line, lineForOthers) {
  appendLog(run, pid, line)
  for (const other of playerList(run)) {
    if (other.id === pid || other.away) continue
    writeLog(run, other.id, lineForOthers)
    notifyPlayer(run, other.id, 'info', lineForOthers)
  }
  resolvePlayerDeath(run, pid)
}

/**
 * Où un héros reprend sur sa carte après une défaite ou un abandon : au départ. Si la brume s'y est
 * refermée, à la lisière de la zone claire — la case de sol libre la plus proche du départ, à l'écart
 * des monstres si possible. (La brume, elle, ne recule pas : elle ne se dissipe qu'à la mort du boss ;
 * au départ, il mourrait de nouveau avant d'en être sorti.)
 */
function respawnCell(run, pid) {
  const me = playerOf(run, pid)
  const mapState = currentMapState(run, pid)
  const start = mapState.start
  const storm = mapState.storm
  const inClear = (x, y) => Math.hypot(x - storm.cx, y - storm.cy) <= storm.radius
  if (!stormActive(mapState) || inClear(start.x, start.y)) return { ...start }
  const map = currentMap(run, pid)
  const foes = mapState.enemies.filter((enemy) => enemy.alive)
  const taken = new Set([...mapState.npcs, ...mapState.chests.filter((chest) => !chest.opened), ...foes].map((entry) => toKey(entry.x, entry.y)))
  // (une case qu'on rejoint à pied depuis le départ : jamais derrière un obstacle encore fermé)
  const reachable = walkingDistances(map, arrivalTiles(mapState), [start])
  let best = null
  mapState.tiles.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (!inClear(x, y) || !reachable.has(toKey(x, y)) || taken.has(toKey(x, y))) continue
      const crowded = foes.some((enemy) => Math.abs(enemy.x - x) + Math.abs(enemy.y - y) <= 1)
      const score = Math.hypot(x - start.x, y - start.y) + (crowded ? 1000 : 0)
      if (!best || score < best.score) best = { x, y, score }
    }
  })
  if (!best) return { ...start }
  appendLog(run, me.id, 'La brume s’est refermée sur le départ : tu reprends à la lisière de la zone claire.')
  return { x: best.x, y: best.y }
}

/**
 * L'événement d'un étage qu'on vient de créer, ou null. Pose ce qu'il lui faut sur la carte : un
 * monstre d'élite, des dormeurs, des indices, une cage et son geôlier, un cercle rituel, un autel.
 */
function rollFloorEvent(map, mapId, pool, blocked, start, enemies, npcs, counters = {}, artisans = []) {
  const index = MAP_ORDER.indexOf(mapId)
  // (un monstre furtif ne dort pas et ne garde pas de prisonnier : on ne le verrait pas)
  const basics = enemies.filter((enemy) => !enemy.isBoss && !enemy.stealth)
  // un artisan du campement est enfermé ici : sa cage prend la place de l'événement de l'étage,
  // dès la première carte, et sur chaque carte suivante tant qu'il n'est pas libre
  const captive = captiveArtisanFor(index, artisans)
  if (captive && basics.length) {
    const cell = takeCellFromPool(pool, blocked, start, 4)
    if (cell) {
      blocked.add(toKey(cell.x, cell.y))
      const jailer = randomChoice(basics)
      jailer.jailer = true
      const npc = { id: uid('prisoner'), name: captive.name, role: 'prisoner', artisan: captive.id, portrait: captive.portrait, dialogue: captive.caged, x: cell.x, y: cell.y }
      npcs.push(npc)
      return { kind: 'prisoner', status: 'active', npcId: npc.id, jailerId: jailer.id, key: false, artisan: captive.id }
    }
  }
  if (index < 1 || !chance(EVENT_RULES.chance)) {
    return null
  }
  const kinds = ['treasure']
  if ((map.enemies ?? []).length) kinds.push('elite', 'altar')
  if (basics.length >= 2) kinds.push('sleepers')
  if (basics.length >= 1) kinds.push('prisoner')
  // (la « brume qui avance » n'est plus tirée : la brume qui se referme, règle d'étage, la remplace)
  if (map.boss) kinds.push('ritual')
  // un sac pour toute la campagne : on ne retombe pas sur un événement tant que les autres ne sont pas sortis
  counters.eventBag = (Array.isArray(counters.eventBag) ? counters.eventBag : []).filter((entry) => FLOOR_EVENTS[entry] && entry !== 'mist')
  if (!counters.eventBag.some((entry) => kinds.includes(entry))) {
    counters.eventBag.push(...shuffled(kinds.filter((entry) => !counters.eventBag.includes(entry))))
  }
  const kind = counters.eventBag.find((entry) => kinds.includes(entry))
  counters.eventBag.splice(counters.eventBag.indexOf(kind), 1)
  const take = (distance) => {
    const cell = takeCellFromPool(pool, blocked, start, distance)
    if (cell) blocked.add(toKey(cell.x, cell.y))
    return cell
  }
  if (kind === 'elite') {
    const cell = take(5)
    if (!cell) return null
    const elite = { ...createEnemyInstance({ id: uid('elite'), templateId: randomChoice(map.enemies).templateId }, cell, false), elite: true }
    enemies.push(elite)
    return { kind, status: 'active', enemyId: elite.id }
  }
  if (kind === 'sleepers') {
    // la moitié des monstres (deux au moins) dorment sur place
    const asleep = shuffled(basics).slice(0, Math.max(2, Math.ceil(basics.length / 2)))
    for (const enemy of asleep) enemy.asleep = true
    return { kind, status: 'active' }
  }
  if (kind === 'treasure') {
    const clues = []
    for (let n = 0; n < EVENT_RULES.clues; n += 1) {
      const cell = take(3)
      if (cell) clues.push({ id: uid('clue'), x: cell.x, y: cell.y, found: false })
    }
    const treasure = take(4)
    if (clues.length < 2 || !treasure) return null
    return { kind, status: 'active', clues, treasure: { x: treasure.x, y: treasure.y } }
  }
  if (kind === 'prisoner') {
    const cell = take(4)
    if (!cell) return null
    const jailer = randomChoice(basics)
    jailer.jailer = true
    const npc = { id: uid('prisoner'), name: randomChoice(PRISONER_NAMES), role: 'prisoner', portrait: '/assets/Icons/event_cage.svg', dialogue: 'Par ici ! Le geôlier rôde sur cet étage, la clé pend à sa ceinture. Sors-moi de là, tu ne le regretteras pas.', x: cell.x, y: cell.y }
    npcs.push(npc)
    return { kind, status: 'active', npcId: npc.id, jailerId: jailer.id, key: false }
  }
  if (kind === 'ritual') {
    const cell = take(6)
    if (!cell) return null
    const npc = { id: uid('ritual'), name: 'Cercle rituel', role: 'ritual', portrait: '/assets/Icons/event_ritual.svg', dialogue: 'Un cercle tracé au sol, un orbe noir qui bat comme un cœur. Chaque battement nourrit le maître de l’étage.', x: cell.x, y: cell.y }
    npcs.push(npc)
    return { kind, status: 'active', npcId: npc.id, stepsLeft: EVENT_RULES.ritualSteps }
  }
  if (kind === 'mist') {
    // elle part du côté du départ, et pousse le groupe vers l'avant
    return { kind, status: 'active', steps: 0, covered: 0, from: start.x <= map.width / 2 ? 'left' : 'right' }
  }
  const cell = take(4)
  if (!cell) return null
  const npc = { id: uid('altar'), name: 'Autel assiégé', role: 'defense_altar', portrait: '/assets/Icons/event_altar.svg', dialogue: ALTAR_DIALOGUE, x: cell.x, y: cell.y }
  npcs.push(npc)
  return { kind, status: 'active', npcId: npc.id, wave: 0, waves: EVENT_RULES.altarWaves, templates: (map.enemies ?? []).map((spawn) => spawn.templateId) }
}

const ALTAR_DIALOGUE = 'Une flamme d’or vacille sur la pierre. Ils viendront l’éteindre par vagues, sans te laisser souffler — leur meneur en dernier.'
const PRISONER_NAMES = ['Maëlle la Colporteuse', 'Odran le Boiteux', 'Sibyl des Chemins', 'Garen Poche-Percée', 'Ysolde la Muette']

/**
 * L'événement d'un étage, prêt à afficher : { id, name, text, status, progress }, ou null.
 * `status` : 'active', 'done' (réussi) ou 'failed' (perdu). `progress` : où l'on en est, en une ligne.
 */
export function floorEventOf(run, mapId) {
  const mapState = run?.world?.maps?.[mapId]
  const event = mapState?.event
  const def = FLOOR_EVENTS[event?.kind]
  if (!def) return null
  let progress = ''
  if (event.kind === 'elite') progress = event.status === 'done' ? 'Élite vaincu' : 'Il rôde encore'
  else if (event.kind === 'sleepers') {
    const left = (mapState.enemies ?? []).filter((enemy) => enemy.alive && enemy.asleep).length
    progress = left ? `${left} endormi${left > 1 ? 's' : ''}` : 'Plus aucun dormeur'
  } else if (event.kind === 'treasure') {
    progress = event.status === 'done' ? 'Trésor découvert' : `Indices ${event.clues.filter((clue) => clue.found).length}/${event.clues.length}`
  } else if (event.kind === 'prisoner') {
    const who = ARTISANS[event.artisan]?.name
    progress = event.status === 'done' ? (who ? `${who} a rejoint le campement` : 'Prisonnier libéré') : event.key ? 'Clé trouvée : ouvre la cage' : 'Le geôlier a la clé'
  } else if (event.kind === 'ritual') {
    progress = event.status === 'done' ? 'Rituel interrompu' : event.status === 'failed' ? 'Rituel achevé : boss renforcé' : `${event.stepsLeft} pas avant la fin`
  } else if (event.kind === 'mist') {
    const width = mapState.width ?? currentMapById(mapId)?.width ?? 0
    progress = event.status === 'done' ? 'Boss vaincu à temps' : event.status === 'failed' ? 'La brume a tout couvert' : `Brume ${Math.min(width, event.covered)}/${width}`
  } else if (event.kind === 'altar') {
    progress = event.status === 'done' ? 'Autel sauvé' : event.wave >= event.waves ? 'Le meneur' : `Vague ${event.wave + 1}/${event.waves}`
  }
  // (la cage d'un artisan du campement : on dit qui il est)
  const captive = event.kind === 'prisoner' ? ARTISANS[event.artisan] : null
  if (captive) {
    return { id: def.id, name: captive.name, text: `${captive.name} est en cage ici. Le geôlier — un des monstres de l’étage — a la clé.`, status: event.status, progress }
  }
  return { id: def.id, name: def.name, text: def.text, status: event.status, progress }
}

/** Écrit une ligne dans le journal de tous ceux qui explorent cette carte. */
function tellFloor(run, mapId, line) {
  for (const player of playersOnMap(run, mapId)) {
    if (player.phase !== 'hub' && !player.away) writeLog(run, player.id, line)
  }
}

/** Un coffre de récompense posé sur (ou tout près de) cette case, et dévoilé. */
function dropRewardChest(run, mapId, at, rarityBias) {
  const mapState = run.world.maps[mapId]
  const map = mapOf(run, mapId)
  const taken = new Set()
  for (const entity of [mapState.exit, mapState.secretPortal, mapState.backPortal, mapState.campPortal, ...mapState.npcs, ...mapState.chests, ...mapState.resources, ...(mapState.obstacles ?? []), ...mapState.traps.filter((trap) => !trap.triggered), ...mapState.enemies.filter((enemy) => enemy.alive), ...leversOf(currentMapById(mapId), mapState), ...coopCells(mapState), ...playersOnMap(run, mapId).map((player) => player.position)]) {
    if (entity) taken.add(toKey(entity.x, entity.y))
  }
  const spot = taken.has(toKey(at.x, at.y)) || !mapIsWalkable(map, at.x, at.y, mapState.tiles) ? findNearestWalkable(map, at.x, at.y, taken, mapState.tiles) : { x: at.x, y: at.y }
  mapState.chests.push({ id: uid('chest_event'), x: spot.x, y: spot.y, opened: false, icon: CHEST_ICON, rarityBias, reward: true, beacon: true })
  if (!isHardcoreFog(run)) {
    for (const key of [toKey(spot.x, spot.y), ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => toKey(spot.x + dx, spot.y + dy))]) {
      if (!mapState.discovered.includes(key)) mapState.discovered.push(key)
    }
  }
  return spot
}

/** Un joueur vient de faire un pas sur l'étage : indices ramassés, rituel et brume qui avancent. */
function noteEventStep(run, pid, mapState, x, y) {
  const event = mapState.event
  if (!event) return
  const me = playerOf(run, pid)
  const map = mapOf(run, me.mapId)
  if (event.kind === 'treasure' && event.status === 'active') {
    const clue = event.clues.find((entry) => !entry.found && entry.x === x && entry.y === y)
    if (clue) {
      clue.found = true
      const found = event.clues.filter((entry) => entry.found).length
      if (found < event.clues.length) {
        tellFloor(run, me.mapId, `Un indice de la Cartographe (${found}/${event.clues.length}) : « Le trésor n’est pas où l’on regarde d’abord. »`)
      } else {
        event.status = 'done'
        dropRewardChest(run, me.mapId, event.treasure, 'epic')
        tellFloor(run, me.mapId, 'Dernier indice ! Le trésor de la Cartographe sort de terre : va le chercher.')
      }
    }
  }
  if (event.kind === 'ritual' && event.status === 'active') {
    event.stepsLeft = Math.max(0, event.stepsLeft - 1)
    if (event.stepsLeft === 0) {
      event.status = 'failed'
      mapState.npcs = mapState.npcs.filter((npc) => npc.id !== event.npcId)
      tellFloor(run, me.mapId, 'Le rituel s’achève dans un grondement : le boss de l’étage en sort renforcé.')
    }
  }
  if (event.kind === 'mist' && event.status !== 'done') {
    const width = mapState.width ?? map.width
    if (event.status === 'active') {
      event.steps += 1
      event.covered = Math.min(width, Math.floor(event.steps / EVENT_RULES.mistEvery))
      if (event.covered >= width) {
        event.status = 'failed'
        tellFloor(run, me.mapId, 'La brume a couvert tout l’étage : on n’y voit plus qu’à un pas.')
      }
    }
    // marcher dans la brume ronge un peu (jamais jusqu'à tuer)
    if (event.status === 'active' && inAdvancingMist(mapState, map, x) && me.hp > 1) {
      me.hp = Math.max(1, me.hp - Math.max(1, Math.floor(derivedStats(run, pid).maxHp * EVENT_RULES.mistStepDamage)))
    }
  }
}

/** Un monstre vient de tomber : l'élite, le geôlier, une vague de l'autel, ou le boss avant la brume. */
function noteEventKill(run, pid, enemyId, participants) {
  const me = playerOf(run, pid)
  const mapState = run.world.maps[me.mapId]
  const event = mapState?.event
  const enemy = mapState?.enemies.find((entry) => entry.id === enemyId)
  if (enemy?.runeCarrier) grantRuneKey(run, me.mapId, mapState, 'Le monstre portait une clé runique : la porte runique de l’étage peut s’ouvrir.')
  if (!event || !enemy) return
  if (event.kind === 'elite' && enemy.elite && event.status === 'active') {
    event.status = 'done'
    tellFloor(run, me.mapId, 'L’élite errant est tombé : son butin est à vous.')
  }
  if (event.kind === 'prisoner' && enemy.jailer && !event.key) {
    event.key = true
    tellFloor(run, me.mapId, 'Une clé de cage pendait à la ceinture du geôlier : le prisonnier peut être libéré.')
  }
  // (une vague n'est repoussée que quand son dernier monstre tombe ; la suivante surgit aussitôt, voir callNextWave)
  if (event.kind === 'altar' && enemy.wave && event.status === 'active' && !mapState.enemies.some((entry) => entry.alive && entry.wave)) {
    if (enemy.leader) {
      event.status = 'done'
      const altar = mapState.npcs.find((npc) => npc.id === event.npcId)
      dropRewardChest(run, me.mapId, altar ?? me.position, 'legendary')
      tellFloor(run, me.mapId, 'Le meneur est tombé : l’autel est sauvé, et sa flamme révèle un trésor.')
      // une pierre de refonte pour chacun de ceux qui l'ont défendu, à la rareté de l'étage
      for (const member of participants.filter((id) => run.players[id])) {
        const stone = rollReforgeStone(run, member)
        awardMaterial(run, member, stone, 1)
        writeLog(run, member, `L’autel te laisse une ${MATERIAL_LABELS[stone].toLowerCase()}.`)
      }
    } else {
      event.wave += 1
    }
  }
  if (event.kind === 'mist' && event.status === 'active' && enemy.isBoss && mapState.bossDefeated) {
    event.status = 'done'
    const bonus = 80 + 30 * Math.max(0, MAP_ORDER.indexOf(me.mapId))
    for (const member of participants.filter((id) => run.players[id])) run.players[member].gold += bonus
    tellFloor(run, me.mapId, `Le boss tombe avant que la brume ait tout pris : elle se dissipe. +${bonus} or pour ceux qui l’ont vaincu.`)
  }
}

/** `pid` ouvre la cage du prisonnier de son étage (il faut la clé du geôlier, et se tenir devant). */
export function freePrisoner(run, pid, npcId) {
  const me = playerOf(run, pid)
  const mapState = currentMapState(run, pid)
  const event = mapState.event
  const npc = mapState.npcs.find((entry) => entry.id === npcId && entry.role === 'prisoner')
  if (!npc || event?.kind !== 'prisoner' || event.npcId !== npcId) return { ok: false, reason: 'Personne à libérer ici.' }
  if (!withinReach(run, pid, npc)) return { ok: false, reason: 'Approche-toi de la cage.' }
  if (!event.key) return { ok: false, reason: 'La cage est verrouillée : le geôlier a la clé.' }
  event.status = 'done'
  if (ARTISANS[event.artisan]) {
    // un artisan : il ne reste pas là, il part pour le campement et y ouvre son bâtiment
    return { ok: true, npcId, ...welcomeArtisan(run, event.artisan) }
  }
  const gold = 40 + 25 * Math.max(0, MAP_ORDER.indexOf(me.mapId))
  me.gold += gold
  // libre, il déballe ce qu'il avait caché : il devient un marchand ambulant
  npc.role = 'wandering_merchant'
  npc.portrait = WIZZARD_ASSET
  npc.dialogue = 'Libre ! Tiens, voilà pour toi. Et regarde ce que j’avais caché avant qu’ils m’enferment.'
  npc.stock = null
  appendLog(run, pid, `${npc.name} est libre : +${gold} or, et son étal t’est ouvert.`)
  return { ok: true, gold, npcId }
}

/** `pid` brise le cercle rituel de son étage avant qu'il s'achève. */
export function interruptRitual(run, pid, npcId) {
  const me = playerOf(run, pid)
  const mapState = currentMapState(run, pid)
  const event = mapState.event
  const npc = mapState.npcs.find((entry) => entry.id === npcId && entry.role === 'ritual')
  if (!npc || event?.kind !== 'ritual' || event.status !== 'active') return { ok: false, reason: 'Aucun rituel à interrompre.' }
  if (!withinReach(run, pid, npc)) return { ok: false, reason: 'Approche-toi du cercle.' }
  event.status = 'done'
  mapState.npcs = mapState.npcs.filter((entry) => entry.id !== npcId)
  const gold = 60 + 30 * Math.max(0, MAP_ORDER.indexOf(me.mapId))
  me.gold += gold
  tellFloor(run, me.mapId, `${me.name} brise le cercle : le rituel est interrompu, le boss restera ce qu’il est.`)
  appendLog(run, pid, `L’orbe éclate en pièces d’or noirci : +${gold} or.`)
  return { ok: true, gold }
}

/** Combien de monstres dans la vague `wave` (1, 2, 3…) d'un autel, quand `fighters` joueurs tiennent debout au combat. */
function altarWaveSize(wave, fighters) {
  const sizes = EVENT_RULES.altarWaveSizes
  const base = sizes[Math.min(sizes.length, Math.max(1, wave)) - 1] ?? 1
  return Math.min(EVENT_RULES.altarWaveMax, base + Math.max(0, fighters - 1))
}

/** Vrai pour un ennemi qui se bat comme un boss : celui d'une carte, ou le meneur d'un siège (le boss de la carte, amoindri). */
function fightsAsBoss(enemy) {
  return Boolean(enemy?.isBoss) || enemy?.leader === 'boss'
}

/**
 * La prochaine vague d'un autel assiégé surgit autour de `around` : ses monstres sont posés sur la
 * carte (pas encore au combat) et rendus. Après la dernière vague, c'est le meneur : le boss de la
 * carte — sans en être un pour elle (la sortie ne dépend pas de lui) — ou, faute de boss, un monstre d'élite.
 */
function spawnAltarWave(run, mapId, around, fighters) {
  const mapState = run.world.maps[mapId]
  const event = mapState.event
  const map = mapOf(run, mapId)
  const taken = new Set()
  for (const entity of [mapState.exit, mapState.secretPortal, mapState.backPortal, mapState.campPortal, ...mapState.npcs, ...mapState.chests.filter((chest) => !chest.opened), ...mapState.enemies.filter((enemy) => enemy.alive), ...coopCells(mapState), ...playersOnMap(run, mapId).map((player) => player.position)]) {
    if (entity) taken.add(toKey(entity.x, entity.y))
  }
  const place = () => {
    const cell = findNearestWalkable(map, around.x, around.y, taken, mapState.tiles) ?? { x: around.x, y: around.y }
    taken.add(toKey(cell.x, cell.y))
    return cell
  }
  const wave = event.wave + 1
  const spawned = []
  if (event.wave >= event.waves) {
    const bossId = map?.boss?.templateId && enemyById(map.boss.templateId) ? map.boss.templateId : null
    const strongest = [...event.templates].sort((a, b) => (enemyById(b)?.maxHp ?? 0) - (enemyById(a)?.maxHp ?? 0))[0]
    spawned.push({ ...createEnemyInstance({ id: uid('wave'), templateId: bossId ?? strongest }, place(), false), wave, leader: bossId ? 'boss' : 'elite' })
  } else {
    for (let n = altarWaveSize(wave, fighters); n > 0; n -= 1) {
      spawned.push({ ...createEnemyInstance({ id: uid('wave'), templateId: randomChoice(event.templates) }, place(), false), wave })
    }
  }
  mapState.enemies.push(...spawned)
  return spawned
}

/**
 * `pid` défend l'autel de son étage : la première vague surgit à côté de lui et l'attaque. Les
 * suivantes, puis le meneur, entreront dans le même combat (voir callNextWave). Un allié qui parle à
 * l'autel pendant le siège rejoint la mêlée.
 */
export function defendAltar(run, pid, npcId) {
  const me = playerOf(run, pid)
  const mapState = currentMapState(run, pid)
  const event = mapState.event
  const npc = mapState.npcs.find((entry) => entry.id === npcId && entry.role === 'defense_altar')
  if (!npc || event?.kind !== 'altar' || event.status !== 'active') return { ok: false, reason: 'L’autel n’a plus besoin de toi.' }
  if (!withinReach(run, pid, npc)) return { ok: false, reason: 'Approche-toi de l’autel.' }
  if (combatOf(run, pid) || me.dead) return { ok: false, reason: 'Pas maintenant.' }
  const besieged = mapState.enemies.find((enemy) => enemy.alive && enemy.wave && enemyInCombat(run, me.mapId, enemy.id))
  if (besieged) {
    startCombat(run, pid, besieged)
    return combatOf(run, pid) ? { ok: true, wave: event.wave + 1, joined: true } : { ok: false, reason: 'Pas maintenant.' }
  }
  // (un assaillant resté là d'une ancienne sauvegarde, où l'on appelait les vagues une à une)
  liftSiege(run, me.mapId, true)
  const spawned = spawnAltarWave(run, me.mapId, me.position, 1)
  startCombat(run, pid, spawned[0])
  const combat = combatOf(run, pid)
  if (!combat) {
    liftSiege(run, me.mapId, true)
    return { ok: false, reason: 'Pas maintenant.' }
  }
  combat.siege = { npcId: npc.id, wave: 1, waves: event.waves, seq: 1 }
  for (const extra of spawned.slice(1)) addFoe(run, pid, combat, extra)
  appendLog(run, pid, `Vague 1/${event.waves} : quelque chose surgit de l’ombre !`)
  return { ok: true, wave: 1 }
}

/**
 * Un ennemi du combat `battle` vient de tomber. Si c'est le siège d'un autel et que sa vague est
 * repoussée, la suivante — ou le meneur — entre aussitôt dans le même combat : pas de répit pour
 * se soigner ni se préparer.
 */
function callNextWave(run, pid, battle) {
  if (!battle.siege) return
  const mapState = run.world.maps[battle.mapId]
  const event = mapState?.event
  if (event?.kind !== 'altar' || event.status !== 'active' || mapState.enemies.some((enemy) => enemy.alive && enemy.wave)) return
  const anchor = mapState.npcs.find((npc) => npc.id === event.npcId) ?? playerOf(run, pid).position
  const spawned = spawnAltarWave(run, battle.mapId, anchor, Math.max(1, standingMembers(battle).length))
  const added = spawned.map((enemy) => addFoe(run, pid, battle, enemy)).filter(Boolean)
  const leader = spawned.some((enemy) => enemy.leader)
  battle.siege = { ...battle.siege, wave: event.wave + 1, seq: (battle.siege.seq ?? 0) + 1, ...(leader ? { leader: true } : {}) }
  const line = leader ? `Le meneur des assaillants entre dans la mêlée : ${added[0]?.enemyName ?? 'un boss'} !` : `Vague ${event.wave + 1}/${event.waves} : ils reviennent${added.length > 1 ? ', plus nombreux' : ''} !`
  for (const member of battle.participants) writeLog(run, member, line)
}

/**
 * Le combat d'un autel assiégé vient de se fermer sans que l'autel soit sauvé (fuite, défaite) : les
 * assaillants se retirent, et le siège repartira de sa première vague. On ne souffle pas entre deux vagues.
 */
function liftSiege(run, mapId, silent = false) {
  const mapState = run.world.maps?.[mapId]
  const event = mapState?.event
  if (event?.kind !== 'altar' || event.status !== 'active') return
  const before = mapState.enemies.length
  for (let index = mapState.enemies.length - 1; index >= 0; index -= 1) {
    const enemy = mapState.enemies[index]
    if (enemy.alive && enemy.wave && !enemyInCombat(run, mapId, enemy.id)) mapState.enemies.splice(index, 1)
  }
  const started = event.wave > 0 || mapState.enemies.length < before
  event.wave = 0
  if (started && !silent) tellFloor(run, mapId, 'Les assaillants se retirent dans l’ombre : le siège reprendra de sa première vague.')
}

/** Tous les leviers d'une carte : ceux de son plan, celui de sa cache secrète (voir placeHiddenCache), ceux de son défi à plusieurs. */
function leversOf(map, mapState) {
  return [...(map?.levers ?? []), ...(mapState?.cacheLevers ?? []), ...(mapState?.coop?.levers ?? []), ...(mapState?.obstacleLevers ?? [])]
}

/**
 * Les cases que tient un mécanisme de la carte, où rien d'autre ne se pose et où les monstres ne
 * vont pas : la herse, la réserve et la dalle du défi à plusieurs (ses leviers sont dans leversOf),
 * et, pour chaque énigme de blocs, son dallage, sa rune et la place de son coffre.
 */
function coopCells(mapState) {
  const coop = mapState?.coop
  return [...(coop ? [coop.gate, coop.vault, coop.plate].filter(Boolean) : []), ...puzzleCells(mapState)]
}

/** Les cases des énigmes de blocs d'une carte : dallages, runes, coffres à venir ({ x, y }). */
function puzzleCells(mapState) {
  const cells = []
  for (const puzzle of mapState?.puzzles ?? []) {
    for (const [x, y] of [...(puzzle.area ?? []), ...(puzzle.chests ?? []), ...(puzzle.rune ? [puzzle.rune] : [])]) cells.push({ x, y })
  }
  return cells
}

/**
 * Une cache secrète, et ailleurs sur la carte le levier qui l'ouvre. Quand la carte a un mur épais,
 * c'est une niche : une case de mur qui ne touche le sol que d'un côté (l'ouvrir ne crée jamais de
 * raccourci). La plupart des cartes sont de grandes salles aux murs minces : la cache y est un coffre
 * enfoui sous une dalle (`buried`), que le levier fait remonter. Le coffre n'existe qu'une fois la
 * cache ouverte (voir activateLever). Rend le levier, ou null si la carte ne s'y prête pas.
 */
function placeHiddenCache(map, tiles, pool, blocked, start) {
  const floor = (x, y) => tiles[y]?.[x] === '.'
  const reachable = walkingDistances(map, tiles, [start])
  const niches = []
  // ni sur le bord ni dans la dernière colonne : c'est là que la carte s'agrandit à plusieurs
  for (let y = 1; y < map.height - 1; y += 1) {
    for (let x = 1; x < map.width - 2; x += 1) {
      if (tiles[y][x] !== '#') continue
      // (pas contre l'obstacle d'une zone : la niche s'ouvrirait dessus)
      if (mapNeighbors(x, y).some(([nx, ny]) => tiles[ny]?.[nx] === OBSTACLE_TILE)) continue
      const doors = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => floor(x + dx, y + dy))
      if (doors.length !== 1) continue
      const door = { x: x + doors[0][0], y: y + doors[0][1] }
      // devant la niche : du sol qu'on rejoint à pied, et qui n'est ni un portail ni un piège
      if (!reachable.has(toKey(door.x, door.y)) || blocked.has(toKey(door.x, door.y))) continue
      niches.push({ x, y })
    }
  }
  let cache = niches.length ? randomChoice(niches) : null
  const buried = !cache
  if (buried) {
    // pas de mur où creuser : le coffre est enfoui sous une dalle, sur du sol qu'on rejoint
    cache = takeCellFromPool(pool.filter((cell) => reachable.has(toKey(cell.x, cell.y))), blocked, start, 4)
    if (!cache) {
      return null
    }
    blocked.add(toKey(cache.x, cache.y))
  }
  const cell = takeCellFromPool(pool.filter((entry) => reachable.has(toKey(entry.x, entry.y))), blocked, cache, 5)
  if (!cell) {
    return null
  }
  blocked.add(toKey(cell.x, cell.y))
  return {
    id: uid('cache_lever'),
    x: cell.x,
    y: cell.y,
    opensWalls: buried ? [] : [{ x: cache.x, y: cache.y }],
    cache: { x: cache.x, y: cache.y },
    ...(buried ? { buried: true } : {}),
  }
}

/**
 * La forge runique de cette carte, s'il y en a une (voir RUNIC_FORGE). `counters` : les compteurs de
 * la campagne — `runicForgeSeen` (une forge est déjà apparue) et `sinceRunicForge` (cartes sans forge
 * depuis la dernière).
 */
function rollRunicForgeSpawn(mapId, pool, blocked, start, npcs, counters) {
  const index = MAP_ORDER.indexOf(mapId)
  if (index < RUNIC_FORGE.fromMapIndex || npcs.some((npc) => npc.role === 'runic_forge')) {
    return
  }
  const missed = counters.sinceRunicForge ?? 0
  // la toute première : une fois sur deux sur la cinquième carte, sinon à coup sûr sur la suivante
  const odds = counters.runicForgeSeen
    ? Math.min(1, RUNIC_FORGE.chance + RUNIC_FORGE.chanceStep * missed)
    : index === RUNIC_FORGE.fromMapIndex ? RUNIC_FORGE.firstChance : 1
  const cell = chance(odds) ? takeCellFromPool(pool, blocked, start, 3) : null
  if (!cell) {
    counters.sinceRunicForge = missed + 1
    return
  }
  blocked.add(toKey(cell.x, cell.y))
  counters.sinceRunicForge = 0
  counters.runicForgeSeen = true
  npcs.push({
    id: uid('runic_forge'),
    name: 'Forge runique',
    role: 'runic_forge',
    portrait: '/assets/Icons/runic_forge.svg',
    dialogue: 'Une enclume de pierre gravée de runes. Elles s\'illuminent à ton approche : ici, les éclats se reforgent.',
    x: cell.x,
    y: cell.y,
  })
}

/** Vrai si la carte peut être assemblée à partir de salles : une carte du parcours, au format d'un écran, sans énigme dans son plan. */
function canAssemble(mapId, map) {
  const fixed = [...(map?.npcs ?? []), ...(map?.chests ?? []), ...(map?.resources ?? []), ...(map?.enemies ?? []), ...(map?.traps ?? [])].some((entry) => entry.fixed)
  return Boolean(map) && MAP_ORDER.indexOf(mapId) >= ASSEMBLY.fromMapIndex &&
    map.width === MAP_EXTENSION_WIDTH && map.height === MAP_EXTENSION_HEIGHT &&
    Boolean(map.exit) && !map.noVariants && !map.leverPuzzle && !(map.levers ?? []).length && !(map.noSpawnZones ?? []).length &&
    !fixed && !map.boss?.fixed
}

/** Le quart de carte où tombe ce point : 0 en haut à gauche, 1 en haut à droite, 2 en bas à gauche, 3 en bas à droite. */
function quarterOf(point) {
  return (point.y >= MAP_EXTENSION_HEIGHT / 2 ? 2 : 0) + (point.x >= MAP_EXTENSION_WIDTH / 2 ? 1 : 0)
}

/**
 * Un plan de carte assemblé à partir de quatre salles dessinées à la main (voir ROOMS) : un écran de
 * 16 × 12 cases, un mur tout autour, une salle par quart — retournée au hasard —, et entre elles une
 * bande de mur épaisse de deux cases que percent trois ou quatre couloirs. Trois suffisent à tout
 * relier ; le quatrième ferme la boucle. `arenaAt` : le quart qui reçoit une salle dégagée (celle du
 * boss), ou null.
 * Les autres quarts reçoivent souvent une zone à obstacles (voir ZONES) : `mapIndex` dit lesquelles
 * peuvent sortir (null : aucune), `several` ouvre celles qui se jouent à plusieurs, `startAt` est le
 * quart où l'on arrive (pas de zone dangereuse là). Une zone est retournée pour que ses portes
 * donnent sur les couloirs ; ses marques sont relevées dans `features`.
 * Rend { tiles, rooms: [l'identifiant de la salle de chaque quart], arena: { x, y, width, height } | null,
 * features: [{ mark, x, y, quarter }] }.
 */
function assembleFloor(arenaAt = null, { mapIndex = null, several = false, startAt = null } = {}) {
  const width = MAP_EXTENSION_WIDTH
  const height = MAP_EXTENSION_HEIGHT
  const grid = Array.from({ length: height }, () => Array.from({ length: width }, () => '#'))
  const origins = [
    { x: 1, y: 1 },
    { x: width - 1 - ROOM_WIDTH, y: 1 },
    { x: 1, y: height - 1 - ROOM_HEIGHT },
    { x: width - 1 - ROOM_WIDTH, y: height - 1 - ROOM_HEIGHT },
  ]
  const rooms = []
  const features = []
  // la salle du boss d'abord : les salles dégagées ne doivent pas être prises ailleurs avant elle
  const order = arenaAt == null ? [0, 1, 2, 3] : [arenaAt, ...[0, 1, 2, 3].filter((quarter) => quarter !== arenaAt)]
  for (const quarter of order) {
    const zones = mapIndex == null || quarter === arenaAt
      ? []
      : ZONES.filter((zone) => mapIndex >= zone.from && mapIndex < (zone.until ?? Infinity) && !rooms.includes(zone.id) && (!zone.coop || several) && (!zone.danger || quarter !== startAt))
    const zone = zones.length && chance(ASSEMBLY.zoneChance) ? randomChoice(zones) : null
    const choices = (quarter === arenaAt ? ROOMS.filter((room) => room.arena) : ROOMS).filter((room) => !rooms.includes(room.id))
    const room = zone ?? randomChoice(choices)
    const tiles = zone
      ? transformTiles(zone.tiles, ZONE_FLIPS[quarter], ROOM_WIDTH, ROOM_HEIGHT)
      : transformTiles(room.tiles, randomChoice(MAP_LAYOUT_VARIANTS) ?? 'none', ROOM_WIDTH, ROOM_HEIGHT)
    const origin = origins[quarter]
    for (let y = 0; y < ROOM_HEIGHT; y += 1) {
      for (let x = 0; x < ROOM_WIDTH; x += 1) {
        const mark = tiles[y][x]
        // (dans une zone, tout ce qui n'est ni mur ni sol ordinaire est une marque : l'eau de ses douves aussi)
        const plain = mark === '#' || mark === '.' || (!zone && mark === '~')
        grid[origin.y + y][origin.x + x] = plain || mark === '~' ? mark : (ZONE_TILES[mark] ?? '.')
        if (!plain) features.push({ mark, x: origin.x + x, y: origin.y + y, quarter })
      }
    }
    rooms[quarter] = room.id
  }
  // les couloirs partent des « portes » des salles : au milieu de chaque côté
  const bandX = [ROOM_WIDTH + 1, ROOM_WIDTH + 2]
  const bandY = [ROOM_HEIGHT + 1, ROOM_HEIGHT + 2]
  const lanes = (first) => (chance(ASSEMBLY.wideChance) ? [first, first + 1] : [first + randomInt(0, 1)])
  const corridors = [
    lanes(origins[0].y + 1).flatMap((y) => bandX.map((x) => ({ x, y }))),
    lanes(origins[2].y + 1).flatMap((y) => bandX.map((x) => ({ x, y }))),
    lanes(origins[0].x + 2).flatMap((x) => bandY.map((y) => ({ x, y }))),
    lanes(origins[1].x + 2).flatMap((x) => bandY.map((y) => ({ x, y }))),
  ]
  const closed = chance(ASSEMBLY.loopChance) ? -1 : randomInt(0, corridors.length - 1)
  corridors.forEach((cells, index) => {
    if (index === closed) return
    for (const cell of cells) grid[cell.y][cell.x] = '.'
  })
  return {
    tiles: grid.map((row) => row.join('')),
    rooms,
    arena: arenaAt == null ? null : { ...origins[arenaAt], width: ROOM_WIDTH, height: ROOM_HEIGHT },
    features,
  }
}

/** Le retournement qui tourne les portes d'une zone vers les couloirs, pour chaque quart de la carte. */
const ZONE_FLIPS = ['none', 'flip_x', 'flip_y', 'flip_xy']

/** Meurtrière dans une paroi, avec une échappatoire latérale au droit de la dalle. */
function placeArrowTrap(tiles, blocked, start, traps, trapped) {
  const def = TRAP_TYPES.arrow
  // Réutiliser la disposition tirée pour cet étage sans décaler les autres tirages.
  let seed = 0
  for (const c of tiles.join('') + traps.map(t => t.x + ',' + t.y).join('|')) {
    seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0
  }
  if (!trapped && seed / 2 ** 32 >= def.chance) return null
  const free = (x, y) => tiles[y]?.[x] === '.' && !blocked.has(toKey(x, y)) &&
    manhattanDistance(start, { x, y }) >= 3
  const spots = []
  for (let y = 0; y < tiles.length; y++) {
    for (let x = 0; x < tiles[y].length; x++) {
      if (!free(x, y)) continue
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (tiles[y - dy]?.[x - dx] !== '#') continue
        let length = 1
        while (length < def.range && free(x + dx * length, y + dy * length)) length++
        for (let i = 2; i < length - 1; i++) {
          const px = x + dx * i
          const py = y + dy * i
          if (!free(px + dy, py - dx) && !free(px - dy, py + dx)) continue
          spots.push({ id: `trap_arrow_${px}_${py}`, type: 'arrow', x: px, y: py,
            from: { x, y }, dir: { dx, dy }, length, triggered: false })
        }
      }
    }
  }
  return spots.length ? spots[seed % spots.length] : null
}

// Marques retournées avec la salle. Les anciennes rigoles droites et les nouvelles
// rigoles à virages gardent le même format de sauvegarde.
function rockLane(start, features) {
  const marks = new Set(features.filter(cell => cell.quarter === start.quarter && ':_'.includes(cell.mark)))
  const lane = [start]
  while (marks.size) {
    const next = [...marks].find(cell => manhattanDistance(cell, lane.at(-1)) === 1)
    if (!next) break
    lane.push(next)
    marks.delete(next)
  }
  return lane
}

/** La case que laisse sur la carte chaque marque d'une zone (voir ZONES) ; toute autre marque : du sol. */
const ZONE_TILES = { R: OBSTACLE_TILE, B: OBSTACLE_TILE, W: OBSTACLE_TILE, G: OBSTACLE_TILE, N: OBSTACLE_TILE, K: OBSTACLE_TILE, H: OBSTACLE_TILE, O: OBSTACLE_TILE, C: '#', P: '~', Q: '~', D: '~', X: OBSTACLE_TILE, Y: OBSTACLE_TILE, E: '~', S: '#' }

/** La ressource rare de la région de la carte de rang `mapIndex` (celle de son palier), ou une veine. */
function regionalRareType(mapIndex) {
  const rule = [...REGIONAL_NODES].reverse().find((entry) => entry.type !== 'mushroom' && mapIndex >= entry.fromMap)
  return rule?.type ?? 'ore'
}

/** Un filon de zone ou de recoin (`zone: true`) : la ressource rare de la région, avec ses charges habituelles. */
function regionalRareNode(mapIndex, cell) {
  const type = regionalRareType(mapIndex)
  const charges = REGIONAL_NODES.find((entry) => entry.type === type)?.charges ?? CRACK_RULES.veinCharges
  return { id: uid('resource'), type, x: cell.x, y: cell.y, charges, zone: true }
}

/**
 * Pose sur un étage ce que dessinent ses zones : obstacles, leviers, coffres, filons, monstres
 * endormis… `features` : les marques relevées par assembleFloor ; `into` : les listes de l'étage,
 * qu'on complète ({ resources, chests, barrels, cracks, traps, enemies, obstacles, obstacleLevers }) ;
 * `dx` : le décalage d'une partie de carte ajoutée à droite. Rend les cases réservées (« x,y »).
 */
function buildZoneFeatures(map, mapIndex, features, into, dx = 0) {
  const made = new Map()
  const inRoom = (feature, marks) => features.filter((entry) => entry.quarter === feature.quarter && marks.includes(entry.mark))
  const work = (type, cell) => {
    const resource = { id: uid(type), type, x: cell.x, y: cell.y, charges: 1 }
    into.resources.push(resource)
    return resource
  }
  const gear = (kind, cell, extra = {}) => {
    const obstacle = { id: uid(kind), kind, x: cell.x, y: cell.y, open: false, ...extra }
    into.obstacles.push(obstacle)
    return obstacle
  }
  for (const feature of features) {
    const cell = { x: feature.x + dx, y: feature.y }
    const chest = (extra = {}) => into.chests.push({ id: uid('chest_zone'), x: cell.x, y: cell.y, opened: false, icon: CHEST_ICON, rarityBias: 'rare', reward: true, zone: true, ...extra })
    if (feature.mark === 'R') made.set(feature, work('rubble', cell))
    else if (feature.mark === 'B') work('brambles', cell)
    else if (feature.mark === 'W') work('web', cell)
    else if (feature.mark === 'G') made.set(feature, work('grate', cell))
    else if (feature.mark === 'm') work('mound', cell)
    else if (feature.mark === 'C') into.cracks.push({ id: uid('crack'), x: cell.x, y: cell.y, broken: false, hides: 'room', zone: true })
    else if (feature.mark === 'P') gear('bridge', cell, { cost: { wood: OBSTACLE_RULES.bridgeWood }, paid: {} })
    else if (feature.mark === 'Q') gear('bridge', cell, { cost: { wood: OBSTACLE_RULES.coopBridgeWood }, paid: {}, share: OBSTACLE_RULES.coopBridgeShare })
    else if (feature.mark === 'D') made.set(feature, gear('drawbridge', cell))
    else if (feature.mark === 'F') gear('rope', cell, { open: true })
    else if (feature.mark === 'N') gear('dark', cell, { group: `dark_${dx}_${feature.quarter}` })
    else if (feature.mark === 'T') gear('brazier', cell, { open: true })
    else if (feature.mark === 'K') gear('rune_door', cell)
    else if (feature.mark === 'H') made.set(feature, gear('slab', cell))
    else if (feature.mark === 'E') made.set(feature, gear('drawbridge', cell))
    else if (feature.mark === 'S') made.set(feature, gear('secret_wall', cell))
    else if (feature.mark === '_') made.set(feature, gear('plate', cell, { open: true }))
    else if (feature.mark === 'U') made.set(feature, gear('plate', cell, { open: true, heavy: true }))
    else if (feature.mark === 'c') chest()
    else if (feature.mark === '$') chest({ purse: true, rarityBias: null })
    else if (feature.mark === 'v') into.resources.push({ id: uid('resource'), type: 'ore', x: cell.x, y: cell.y, charges: CRACK_RULES.veinCharges, zone: true })
    else if (feature.mark === 'g') into.resources.push(regionalRareNode(mapIndex, cell))
    else if (feature.mark === 't') into.resources.push({ id: uid('resource'), type: 'tree', x: cell.x, y: cell.y, charges: 2, zone: true })
    else if (feature.mark === 'b') into.barrels.push({ id: uid('barrel'), x: cell.x, y: cell.y, zone: true })
    else if (feature.mark === '^') into.traps.push({ id: uid('trap_spike'), type: 'spike', x: cell.x, y: cell.y, triggered: false })
    else if (feature.mark === 'M' && (map.enemies ?? []).length) {
      into.enemies.push({ ...createEnemyInstance({ id: uid('enemy'), templateId: randomChoice(map.enemies).templateId }, cell, false), asleep: true, zone: true })
    }
  }
  // le levier d'une zone commande son pont-levis, sinon sa grille
  for (const feature of features.filter((entry) => entry.mark === 'L')) {
    const target = inRoom(feature, ['D']).map((entry) => made.get(entry))[0] ?? inRoom(feature, ['G']).map((entry) => made.get(entry))[0]
    if (target) into.obstacleLevers.push({ id: uid('lever'), x: feature.x + dx, y: feature.y, opens: target.id })
  }
  // Le rocher suit la rigole jusqu’à la dalle qui lève la herse.
  for (const feature of features.filter((entry) => entry.mark === 'O')) {
    const lane = rockLane(feature, features).map(cell => ({ x: cell.x + dx, y: cell.y }))
    const slab = inRoom(feature, ['H']).map((entry) => made.get(entry))[0]
    gear('rock', { x: feature.x + dx, y: feature.y }, { lane, at: 0, opens: slab?.id ?? null, set: false })
  }
  // les blocs d'une zone : son énigme — leur dallage, ses plaques, sa rune, et ce qu'elle ouvre
  for (const quarter of new Set(features.filter((entry) => 'XY'.includes(entry.mark)).map((entry) => entry.quarter))) {
    const room = features.filter((entry) => entry.quarter === quarter)
    const cellOf = (entry) => ({ x: entry.x + dx, y: entry.y })
    const rune = room.find((entry) => entry.mark === '*')
    makePuzzle(into, {
      blocks: room.filter((entry) => 'XY'.includes(entry.mark)).map((entry) => ({ ...cellOf(entry), kind: entry.mark === 'Y' ? 'crate' : 'stone' })),
      plates: room.filter((entry) => '_U'.includes(entry.mark)).map((entry) => made.get(entry)),
      // (un éboulis, des ronces, une toile en travers du dallage : une fois dégagés, le bloc y passe)
      area: room.filter((entry) => ':XY_URBW'.includes(entry.mark)).map(cellOf),
      rune: rune ? cellOf(rune) : null,
      opens: room.filter((entry) => 'HES'.includes(entry.mark)).map((entry) => made.get(entry)),
      chests: room.filter((entry) => entry.mark === 'e').map(cellOf),
    })
  }
  return features.map((feature) => toKey(feature.x + dx, feature.y))
}

/**
 * Pose une énigme de blocs sur un étage (`into` : ses listes — obstacles, blocs, énigmes). `blocks` :
 * [{ x, y, kind }] ; `plates` : les dalles déjà posées (obstacles de nature 'plate') ; `area` : le
 * dallage où glissent les blocs ; `rune` : la case de la rune ; `opens` : les obstacles que l'énigme
 * ouvre ; `chests` : les cases où un coffre sortira du sol. Rend l'énigme.
 */
function makePuzzle(into, { blocks, plates, area, rune = null, opens = [], chests = [] }) {
  const puzzle = {
    id: uid('puzzle'),
    area: area.map((cell) => [cell.x, cell.y]),
    rune: rune ? [rune.x, rune.y] : null,
    plates: plates.filter(Boolean).map((plate) => plate.id),
    opens: opens.filter(Boolean).map((obstacle) => obstacle.id),
    chests: chests.map((cell) => [cell.x, cell.y]),
    solved: false,
  }
  for (const plate of plates.filter(Boolean)) plate.puzzle = puzzle.id
  for (const obstacle of opens.filter(Boolean)) obstacle.puzzle = puzzle.id
  into.blocks ??= []
  into.puzzles ??= []
  for (const block of blocks) {
    into.blocks.push({ id: uid('block'), kind: BLOCK_KINDS[block.kind] ? block.kind : 'stone', x: block.x, y: block.y, home: [block.x, block.y], puzzle: puzzle.id })
  }
  into.puzzles.push(puzzle)
  return puzzle
}

function createMapState(mapId, spawnCounters = { sinceSocketer: 0, sinceIdentifier: 0 }, { shrineWanted = true, artisans = [], several = false } = {}) {
  const map = currentMapById(mapId)
  const layoutVariant = map.noVariants ? 'none' : (randomChoice(MAP_LAYOUT_VARIANTS) ?? 'none')
  // un étage assemblé à partir de salles plutôt que le plan dessiné (voir ASSEMBLY) : le départ, la
  // sortie et les portails gardent leurs coins, retournés comme d'habitude, et se posent sur le nouveau plan
  const mapIndex = MAP_ORDER.indexOf(mapId)
  const assembly = canAssemble(mapId, map) && chance(ASSEMBLY.chance)
    ? assembleFloor(quarterOf(transformPoint(map.exit, layoutVariant, map.width, map.height)), {
      mapIndex,
      several,
      startAt: quarterOf(transformPoint(map.start, layoutVariant, map.width, map.height)),
    })
    : null
  const tiles = assembly ? assembly.tiles : transformTiles(map.tiles, layoutVariant, map.width, map.height)
  const transformedStart = transformPoint(map.start, layoutVariant, map.width, map.height)
  const transformedSecret = transformPoint(map.secretPortal ?? null, layoutVariant, map.width, map.height)
  const transformedBack = transformPoint(map.backPortal ?? null, layoutVariant, map.width, map.height)
  const noSpawnZones = transformedNoSpawnZones(map, layoutVariant)

  const blocked = new Set()
  // les cases que dessinent les zones de l'étage sont réservées : rien d'autre ne s'y pose, pas même le départ
  for (const feature of assembly?.features ?? []) {
    blocked.add(toKey(feature.x, feature.y))
    if (feature.mark !== 'O') continue
    // Garder les appuis libres, en particulier la case au-dessus du premier virage.
    const lane = rockLane(feature, assembly.features)
    for (let i = 1; i < lane.length; i++) {
      blocked.add(toKey(2 * lane[i - 1].x - lane[i].x, 2 * lane[i - 1].y - lane[i].y))
    }
  }
  const start = findNearestWalkable(map, transformedStart.x, transformedStart.y, blocked, tiles)
  blocked.add(toKey(start.x, start.y))

  let exit = null
  if (map.exit) {
    const transformedExit = transformPoint(map.exit, layoutVariant, map.width, map.height)
    const exitCell = findNearestWalkable(map, transformedExit.x, transformedExit.y, blocked, tiles)
    exit = { ...map.exit, x: exitCell.x, y: exitCell.y }
    blocked.add(toKey(exit.x, exit.y))
  }

  let secretPortal = null
  if (map.secretPortal) {
    const secretCell = findNearestWalkable(
      map,
      transformedSecret.x,
      transformedSecret.y,
      blocked,
      tiles,
    )
    secretPortal = {
      ...map.secretPortal,
      x: secretCell.x,
      y: secretCell.y,
    }
    blocked.add(toKey(secretPortal.x, secretPortal.y))
  }

  const baseBackPortal = defaultBackPortalForMap(mapId, map)
  let backPortal = null
  let campPortal = null
  if (baseBackPortal) {
    const backPoint = map.backPortal ? transformedBack : transformPoint(baseBackPortal, layoutVariant, map.width, map.height)
    const backCell = findOpenPortalCell(map, backPoint.x, backPoint.y, blocked, tiles, start)
    backPortal = {
      ...baseBackPortal,
      x: backCell.x,
      y: backCell.y,
    }
    blocked.add(toKey(backPortal.x, backPortal.y))
  } else {
    // (plus de portail vers l'étage précédent : sa case, près du départ, reste dégagée)
    const spot = formerBackPortalSpot(mapId, map)
    if (spot) {
      const point = transformPoint(spot, layoutVariant, map.width, map.height)
      const cell = findOpenPortalCell(map, point.x, point.y, blocked, tiles, start)
      blocked.add(toKey(cell.x, cell.y))
      // un étage sans sortie (le dernier du parcours) serait un cul-de-sac : un portail du campement s'y ouvre
      // à la place, comme sur la première carte — on va se préparer, on revient au même étage
      if (campOnlyWayOut(mapId, map)) campPortal = { x: cell.x, y: cell.y }
    }
  }

  // les obstacles à mécanisme, les blocs qu'on pousse et leurs énigmes (voir plus bas, et PUZZLE_RULES)
  const obstacles = []
  const blocks = []
  const puzzles = []
  // la première carte : sa leçon de blocs, posée avant tout le reste — toujours là, toujours au plus
  // près du départ, et sans rien tirer au sort (le reste de l'étage se tire comme avant)
  if (MAP_ORDER.indexOf(mapId) === 0 && !assembly) placePavedPuzzle(map, 0, tiles, blocked, start, { obstacles, blocks, puzzles })
  markNoSpawnZones(map, tiles, blocked, noSpawnZones)

  const pool = walkablePool(map, tiles, blocked)

  // Portail de camp : uniquement sur la toute première map de la progression, pour
  // permettre d'aller se préparer (forge/craft) avant d'affronter son boss sans
  // attendre de l'avoir vaincu. Pas sur les maps suivantes (elles ont déjà le portail
  // de retour au camp normal une fois leur propre boss vaincu), ni sur les secrètes/tutoriel.
  if (mapId === MAP_ORDER[0] && !map.isSecret && !map.isSecretRoom && mapId !== TUTORIAL_MAP_ID) {
    const campCell = takeCellFromPool(pool, blocked, start, 2)
    if (campCell) {
      blocked.add(toKey(campCell.x, campCell.y))
      campPortal = { x: campCell.x, y: campCell.y }
    }
  }

  // Filtre les PNJ optionnels selon leur spawnChance (défaut 1.0 = toujours présent)
  const eligibleNpcs = (map.npcs ?? []).filter((npc) => chance(npc.spawnChance ?? 1.0))

  const npcs = placeRandomizedEntities(map, tiles, eligibleNpcs, pool, blocked, start, 1, (npc, cell) => ({
    ...npc,
    x: cell.x,
    y: cell.y,
  }))

  const resources = placeRandomizedEntities(map, tiles, map.resources ?? [], pool, blocked, start, 2, (resource, cell) => ({
    ...resource,
    x: cell.x,
    y: cell.y,
  }))

  const chests = placeRandomizedEntities(map, tiles, map.chests ?? [], pool, blocked, start, 3, (chest, cell) => ({
    ...chest,
    x: cell.x,
    y: cell.y,
    opened: false,
    icon: CHEST_ICON,
  }))

  // Pièges de terrain : visibles sur la carte (contrairement aux coffres piégés),
  // à usage unique — désamorcés après un premier passage. Placés par grappes de 2-3
  // cases voisines en ligne droite, jamais dans un mur. En plus des pièges authorés à
  // la main (ex: tutoriel), une map régulière a une chance d'en générer une grappe
  // aléatoire — pas systématique, pour que ça reste une surprise ponctuelle.
  const effectiveTrapDefs = [...(map.traps ?? [])]
  if (!map.isSecret && !map.isSecretRoom && mapId !== TUTORIAL_MAP_ID && chance(RANDOM_TRAP_SPAWN_CHANCE)) {
    effectiveTrapDefs.push({ id: uid('trap_spike'), type: 'spike', fixed: false })
  }
  const traps = placeTrapGroups(map, tiles, effectiveTrapDefs, pool, blocked, start)
  const livingTraps = !map.isSecret && !map.isSecretRoom && mapId !== TUTORIAL_MAP_ID
  if (livingTraps && chance(FLAME_TRAP_SPAWN_CHANCE)) {
    traps.push(...placeFlameJets(map, tiles, pool, blocked, start))
  }

  const enemySpawns = [
    ...(map.enemies ?? []),
    ...proceduralSpiderSpawnsForMap(mapId, map),
  ]
  const enemies = placeRandomizedEntities(map, tiles, enemySpawns, pool, blocked, start, 3, (enemySpawn, cell) =>
    createEnemyInstance(enemySpawn, cell, false),
  )

  let bossDefeatedInitial = false
  const bossRooms = []
  if (map.boss) {
    let bossCell
    if (map.boss.fixed && map.boss.x != null && map.boss.y != null && mapIsWalkable(map, map.boss.x, map.boss.y, tiles)) {
      bossCell = { x: map.boss.x, y: map.boss.y }
    } else {
      // sur un étage assemblé, le boss tient la salle dégagée, celle de la sortie
      const inArena = (cell) => cell.x >= assembly.arena.x && cell.x < assembly.arena.x + assembly.arena.width && cell.y >= assembly.arena.y && cell.y < assembly.arena.y + assembly.arena.height
      const arenaCell = assembly ? takeCellFromPool(pool.filter(inArena), blocked, start, 3) : null
      const randomBossCell = arenaCell ?? takeCellFromPool(pool, blocked, start, 6)
      const transformedBoss = transformPoint(map.boss, layoutVariant, map.width, map.height)
      bossCell = randomBossCell ?? findNearestWalkable(map, transformedBoss.x, transformedBoss.y, blocked, tiles)
    }
    blocked.add(toKey(bossCell.x, bossCell.y))
    enemies.push(createEnemyInstance(map.boss, bossCell, true))
    // sa salle : des murs qu'aucune bombe n'abat (voir wallHolds)
    const inside = (room) => Boolean(room) && bossCell.x >= room.x && bossCell.x < room.x + room.width && bossCell.y >= room.y && bossCell.y < room.y + room.height
    bossRooms.push(bossRoomAround(map, bossCell, { arena: inside(assembly?.arena) ? assembly.arena : null, whole: Boolean(map.boss.fixed) || Boolean(map.isHell) }))
  } else {
    bossDefeatedInitial = true
  }

  // Une herse, là où un couloir s'y prête : après les monstres, pour ne pas en poser un dessus.
  if (livingTraps && chance(GATE_TRAP_SPAWN_CHANCE)) {
    const gate = placeGateTrap(map, tiles, blocked, start)
    if (gate) traps.push(gate)
  }

  if (livingTraps && chance(BOULDER_TRAP_SPAWN_CHANCE)) {
    const boulder = placeBoulderTrap(map, tiles, blocked, start)
    if (boulder) traps.push(boulder)
  }

  // Spawn aléatoire : PNJ Défi + Marchand itinérant (hors maps secrètes et hors tutoriel)
  if (!map.isSecret && !map.isSecretRoom && mapId !== TUTORIAL_MAP_ID) {
    if (chance(CHALLENGER_NPC_SPAWN_CHANCE)) {
      const cell = takeCellFromPool(pool, blocked, start, 2)
      if (cell) {
        blocked.add(toKey(cell.x, cell.y))
        npcs.push({
          id: uid('challenger'),
          name: randomChoice(CHALLENGER_NAMES),
          role: 'challenger',
          portrait: randomChoice([KNIGHT_ASSET, ROGUE_ASSET]),
          dialogue: 'Deux dés chacun, le plus haut total rafle la mise. As-tu le cran ?',
          completedBy: [],
          x: cell.x,
          y: cell.y,
        })
      }
    }
    if (!npcs.some((npc) => npc.role === 'gambler') && chance(GAMBLER_NPC_SPAWN_CHANCE)) {
      const cell = takeCellFromPool(pool, blocked, start, 2)
      if (cell) {
        blocked.add(toKey(cell.x, cell.y))
        npcs.push({
          id: uid('gambler'),
          name: randomChoice(GAMBLER_NAMES),
          role: 'gambler',
          portrait: ROGUE_ASSET,
          dialogue: GAMBLER_DIALOGUE,
          x: cell.x,
          y: cell.y,
        })
      }
    }
    if (chance(WANDERING_MERCHANT_SPAWN_CHANCE)) {
      const cell = takeCellFromPool(pool, blocked, start, 2)
      if (cell) {
        blocked.add(toKey(cell.x, cell.y))
        npcs.push({
          id: uid('wandering_merchant'),
          name: randomChoice(WANDERING_MERCHANT_NAMES),
          role: 'wandering_merchant',
          portrait: WIZZARD_ASSET,
          dialogue: 'Des reliques uniques. Chères. Mais ça en vaut le prix.',
          stock: null,
          x: cell.x,
          y: cell.y,
        })
      }
    }
  }

  rollAuxiliaryNpcSpawns(map, mapId, pool, blocked, start, npcs, spawnCounters)
  for (const npc of npcs) {
    // ce qu'un joueur de dés peut perdre : plus la carte est avancée, plus sa bourse est garnie
    if (npc.role === 'gambler') npc.purse ??= 90 + Math.round(levelRangeMid(map) * 20) + randomInt(0, 60)
  }
  rollShrineSpawn(map, pool, blocked, start, npcs, spawnCounters, shrineWanted)
  rollRunicForgeSpawn(mapId, pool, blocked, start, npcs, spawnCounters)
  rollHellKeeperSpawn(map, pool, blocked, start, npcs, spawnCounters)

  // ── étages vivants : tirés en dernier, pour ne rien changer à ce qui est déjà posé ──
  // au moins un piège sur chaque carte du parcours
  if (livingTraps && !traps.length) {
    const forced = placeFlameJets(map, tiles, pool, blocked, start)
    if (forced.length) traps.push(...forced)
    else traps.push(...placeTrapGroups(map, tiles, [{ id: uid('trap_spike'), type: 'spike', fixed: false }], pool, blocked, start))
  }
  // une cache secrète à levier, sur les cartes qui n'ont pas déjà leurs leviers dessinés
  const cacheLevers = []
  if (livingTraps && !(map.levers ?? []).length && chance(HIDDEN_CACHE_SPAWN_CHANCE)) {
    const cache = placeHiddenCache(map, tiles, pool, blocked, start)
    if (cache) cacheLevers.push(cache)
  }
  // les modificateurs de l'étage, et ce qu'ils changent dès sa création
  const settled = npcs.filter((npc) => isNpcPerson(npc) && npcStays(npc)).length + (captiveArtisanFor(MAP_ORDER.indexOf(mapId), artisans) ? 1 : 0)
  const modifiers = rollFloorModifiers(mapId, { merchant: settled < NPC_RULES.most })
  if (modifiers.includes('rich_vein')) {
    for (const resource of resources) resource.charges = Math.max(1, resource.charges ?? 1) * 2
  }
  if (modifiers.includes('lost_merchant') && !npcs.some((npc) => npc.role === 'wandering_merchant')) {
    const cell = takeCellFromPool(pool, blocked, start, 4)
    if (cell) {
      blocked.add(toKey(cell.x, cell.y))
      npcs.push({ id: uid('wandering_merchant'), name: randomChoice(WANDERING_MERCHANT_NAMES), role: 'wandering_merchant', portrait: WIZZARD_ASSET, dialogue: 'Perdu ? Moi ? Disons que je prends un chemin plus long. Regarde donc mes reliques.', stock: null, x: cell.x, y: cell.y })
    }
  }
  if (modifiers.includes('trapped')) {
    const kinds = new Set(traps.map((trap) => trap.type))
    if (!kinds.has('flame')) traps.push(...placeFlameJets(map, tiles, pool, blocked, start))
    if (!kinds.has('gate')) {
      const gate = placeGateTrap(map, tiles, blocked, start)
      if (gate) traps.push(gate)
    }
    if (!kinds.has('boulder')) {
      const boulder = placeBoulderTrap(map, tiles, blocked, start)
      if (boulder) traps.push(boulder)
    }
    for (let set = 1; set < FLOOR_RULES.trappedFlameSets; set += 1) traps.push(...placeFlameJets(map, tiles, pool, blocked, start))
    const spikes = Array.from({ length: FLOOR_RULES.trappedSpikeGroups }, () => ({ id: uid('trap_spike'), type: 'spike', fixed: false }))
    traps.push(...placeTrapGroups(map, tiles, spikes, pool, blocked, start))
  }
  // monstres furtifs : la moitié des monstres de base (deux au moins) rôdent sans se montrer
  if (modifiers.includes('stalkers')) {
    const basics = shuffled(enemies.filter((enemy) => !enemy.isBoss))
    for (const enemy of basics.slice(0, Math.max(2, Math.ceil(basics.length * FLOOR_RULES.stalkerShare)))) enemy.stealth = true
  }
  // la brume qui se referme : moins de monstres (on n'a pas le temps de tout affronter), et la zone
  // claire centrée sur le boss ; sans boss, pas de brume
  let storm = null
  if (modifiers.includes('thick_mist')) {
    const boss = enemies.find((enemy) => enemy.isBoss)
    if (boss) {
      const basics = shuffled(enemies.filter((enemy) => !enemy.isBoss))
      const gone = new Set(basics.slice(0, Math.min(Math.max(0, basics.length - 2), Math.round(basics.length * FLOOR_RULES.stormFewerMonsters))).map((enemy) => enemy.id))
      for (let at = enemies.length - 1; at >= 0; at -= 1) {
        if (gone.has(enemies[at].id)) enemies.splice(at, 1)
      }
      storm = createStorm(tiles, boss)
    } else {
      modifiers.splice(modifiers.indexOf('thick_mist'), 1)
    }
  }

  // l'événement facultatif de l'étage, tiré en tout dernier
  const event = rollFloorEvent(map, mapId, pool, blocked, start, enemies, npcs, spawnCounters, artisans)
  // un artisan qui n'a pas encore rejoint le campement, et qui demande un service plutôt qu'une clé :
  // un seul par étage ; s'ils sont plusieurs à attendre, ils se partagent les étages, chacun son tour
  const askers = MAP_ORDER.includes(mapId)
    ? artisans.map((id) => ARTISANS[id]).filter((artisan) => artisan?.way === 'quest' && MAP_ORDER.indexOf(mapId) >= artisan.fromMap)
    : []
  const asker = askers.length ? askers[MAP_ORDER.indexOf(mapId) % askers.length] : null
  if (asker) {
    const cell = takeCellFromPool(pool, blocked, start, 3)
    if (cell) {
      blocked.add(toKey(cell.x, cell.y))
      npcs.push({ id: uid('artisan'), name: asker.name, role: 'artisan', artisan: asker.id, portrait: asker.portrait, dialogue: asker.asks, x: cell.x, y: cell.y })
    }
  }
  rollDuelistSpawn(mapId, pool, blocked, start, npcs, spawnCounters)

  // ce qui se mine et ce qui se fait sauter, après tout le reste (rien de ce qui précède ne change) :
  // des parois de salpêtre, des murs fissurés sur leurs niches, parfois un tonneau de poudre devant
  let cracks = []
  let barrels = []
  if (livingTraps) {
    const veins = placeSaltpeter(map, tiles, pool, blocked, start)
    // (le filon riche vaut aussi pour le salpêtre)
    if (modifiers.includes('rich_vein')) for (const vein of veins) vein.charges *= 2
    resources.push(...veins)
  }
  // deux fois moins de ressources à récolter, et deux ou trois personnages, pas plus — avant les fissures,
  // qui voient ainsi libres les cases qu'ils laissent (le tonneau de la première carte s'y pose)
  for (const gone of [...thinHarvest(resources), ...keepFewNpcs(npcs, modifiers, spawnCounters, { secretPortal: Boolean(secretPortal) })]) {
    blocked.delete(toKey(gone.x, gone.y))
  }
  if (livingTraps) {
    const leverWalls = [...leversOf(map, { cacheLevers }).flatMap((lever) => lever.opensWalls ?? []), ...(map.leverPuzzle?.opensWalls ?? [])]
    ;({ cracks, barrels } = placeCracks(map, tiles, blocked, start, { avoid: leverWalls, firstMap: mapId === MAP_ORDER[0] }))
    // … et ce qui ne pousse que dans la région de cette carte (champignons, gemmes, cristal de brume…) — la moitié, là aussi
    const nodes = placeRegionalNodes(map, tiles, pool, blocked, start, MAP_ORDER.indexOf(mapId), { fog: modifiers.includes('thick_mist') })
    for (const gone of thinHarvest(nodes)) blocked.delete(toKey(gone.x, gone.y))
    if (modifiers.includes('rich_vein')) for (const node of nodes) node.charges *= 2
    resources.push(...nodes)
  }

  // ── les obstacles, en tout dernier : ce que dessinent les zones de l'étage, les coffres enfouis,
  // un recoin scellé, puis le passage clé — qui doit voir tout ce qui est déjà posé ──
  const obstacleLevers = []
  let passage = null
  const drawnResources = resources.length
  if (assembly?.features.length) {
    buildZoneFeatures(map, mapIndex, assembly.features, { resources, chests, barrels, cracks, traps, enemies, obstacles, obstacleLevers, blocks, puzzles })
  }
  if (livingTraps && mapIndex >= 0) {
    // le seuil d'une fissure, d'une niche ou d'un mur à levier reste libre : rien ne s'y pose plus
    for (const wall of [...cracks, ...leversOf(map, { cacheLevers }).flatMap((lever) => lever.opensWalls ?? []), ...(map.leverPuzzle?.opensWalls ?? [])]) {
      for (const [nx, ny] of mapNeighbors(wall.x, wall.y)) blocked.add(toKey(nx, ny))
    }
    // … pas plus que la dalle et le mur d'une herse, ni la course d'un rocher
    for (const trap of traps) {
      for (const cell of [trap, trap.gate, trap.from]) {
        if (cell) blocked.add(toKey(cell.x, cell.y))
      }
      if (trap.type !== 'boulder' || !trap.from || !trap.dir) continue
      for (let x = trap.from.x, y = trap.from.y; mapIsWalkable(map, x, y, tiles); x += trap.dir.dx, y += trap.dir.dy) blocked.add(toKey(x, y))
    }
    resources.push(...placeMounds(map, tiles, pool, blocked, start))
    placeNook(map, mapIndex, tiles, blocked, start, { resources, chests })
    // un dallage à énigme, sur les cartes qui suivent leur plan (les étages assemblés ont leurs zones ;
    // la première carte a déjà sa leçon)
    if (!assembly && mapIndex > 0) placePavedPuzzle(map, mapIndex, tiles, blocked, start, { obstacles, blocks, puzzles })
    // (le filon riche vaut aussi pour les filons des zones et des recoins)
    if (modifiers.includes('rich_vein')) {
      for (const resource of resources.slice(drawnResources)) {
        if (resource.zone) resource.charges *= 2
      }
    }
    const kept = { tiles: [...tiles], resources: resources.length, barrels: barrels.length, obstacles: obstacles.length, obstacleLevers: obstacleLevers.length }
    const walls = [...leversOf(map, { cacheLevers }).flatMap((lever) => lever.opensWalls ?? []), ...(map.leverPuzzle?.opensWalls ?? [])]
    passage = placeKeyPassage(map, mapIndex, tiles, start, exit, blocked, { resources, barrels, obstacles, obstacleLevers, blocks }, { traps, modifiers, event, cracks, walls })
    // (la règle des passages clés : on ne reste jamais bloqué — s'il ne s'ouvrait pas avec les outils de
    // départ, on le retire : l'étage se joue sans passage clé)
    if (passage && !floorOpens(map, { tiles, resources, obstacles, obstacleLevers }, start, exit)) {
      tiles.splice(0, tiles.length, ...kept.tiles)
      resources.length = kept.resources
      barrels.length = kept.barrels
      obstacles.length = kept.obstacles
      obstacleLevers.length = kept.obstacleLevers
      passage = null
    }
  }

  if (livingTraps && mapIndex > 0) {
    const arrow = placeArrowTrap(tiles, blocked, start, traps, modifiers.includes('trapped'))
    if (arrow) traps.push(arrow)
  }
  const levers = Object.fromEntries(leversOf(map, { cacheLevers, obstacleLevers }).map((l) => [l.id, false]))

  return {
    layoutVariant,
    tiles,
    start,
    exit,
    secretPortal,
    backPortal,
    campPortal,
    npcs,
    discovered: [],
    enemies,
    resources,
    chests,
    traps,
    solvedRiddles: [],
    failedRiddles: [],
    selectedRiddles: {},
    bossDefeated: bossDefeatedInitial,
    secretPortalRevealed: false,
    noSpawnZones,
    levers,
    leverSequenceProgress: [],
    cacheLevers,
    modifiers,
    event,
    // murs fissurés, tonneaux de poudre, mèches qui brûlent, dernières explosions (voir explode)
    cracks,
    barrels,
    bombs: [],
    blasts: [],
    blastSeq: 0,
    // les murs qu'une bombe a abattus (des gravats y restent), et la salle du boss, dont les murs tiennent
    brokenWalls: [],
    bossRooms,
    // les obstacles à mécanisme (ponts, galeries obscures, portes runiques, rochers…), leurs leviers,
    // et les derniers effets à montrer sur chaque écran (voir pushFx)
    obstacles,
    obstacleLevers,
    // les blocs qu'on pousse et qu'on tire, et leurs énigmes de plaques (voir PUZZLE_RULES)
    blocks,
    puzzles,
    fx: [],
    fxSeq: 0,
    ...(passage ? { passage } : {}),
    // les salles d'un étage assemblé, quart par quart (absent d'un étage qui suit son plan)
    ...(assembly ? { assembled: assembly.rooms } : {}),
    // la zone claire d'un étage où la brume se referme
    ...(storm ? { storm } : {}),
  }
}

/** Les cartes de la progression au format d'un écran : les seules à recevoir une deuxième partie. */
function canWiden(mapId, map) {
  return Boolean(map) && MAP_ORDER.includes(mapId) && map.width === MAP_EXTENSION_WIDTH && map.height === MAP_EXTENSION_HEIGHT
}

/** Nombre de monstres d'une partie ajoutée : autant que dans la première, entre 2 et 6. */
function extensionEnemyCount(map) {
  return (map.enemies ?? []).length ? clamp(map.enemies.length, 2, 6) : 0
}

/** Nombre de parties d'une carte : une seule tant qu'elle n'a pas été agrandie. */
function mapParts(state, map) {
  return state?.width && map?.width ? Math.round(state.width / map.width) : 1
}

/**
 * Nombre de parties qu'une carte de la progression doit avoir pour le groupe : une par joueur présent
 * (`extra` : un joueur en train d'arriver, pas encore inscrit), deux au moins dès que la campagne
 * compte plusieurs personnages, quatre au plus. En solo, une seule.
 */
function partsWanted(run, extra = 0) {
  if (run.playerOrder.length + extra < 2) return 1
  const present = playerList(run).filter((player) => !player.away).length + extra
  return clamp(present, 2, MAX_PLAYERS)
}

/** Donne sa deuxième partie à une carte qui n'en a qu'une (la campagne devient une campagne à plusieurs). */
function widenMapState(run, mapId) {
  return run.world?.maps?.[mapId]?.width ? false : addMapPart(run, mapId)
}

/**
 * Ajoute une partie à une carte (campagnes à plusieurs) : même hauteur, un écran de plus à droite de
 * la dernière, relié à elle par un ou deux passages percés dans le mur commun. Rien ne bouge dans les
 * parties existantes — positions, ennemis, coffres et cases connues restent valables — et les passages
 * ne donnent que sur ce qu'on rejoint déjà à pied depuis le départ : un mur fermé par un levier ne se
 * contourne pas par la partie voisine.
 * Rend true si la carte a été agrandie.
 */
/**
 * Un mur qui tombait — un mur fissuré, le mur d'une cache à levier — redevient un simple mur : un couloir
 * percé le longe, et l'ouvrir relierait les deux côtés d'un passage. La fissure disparaît ; la cache et
 * son levier aussi. (Seulement ce que personne n'a encore ouvert : un mur tombé est déjà du sol.)
 */
function retireFallingWall(state, wall) {
  const at = (cell) => cell.x === wall.x && cell.y === wall.y
  state.cracks = (state.cracks ?? []).filter((crack) => !at(crack))
  const gone = (state.cacheLevers ?? []).filter((lever) => (lever.opensWalls ?? []).some(at))
  if (!gone.length) return
  state.cacheLevers = state.cacheLevers.filter((lever) => !gone.includes(lever))
  for (const lever of gone) if (state.levers) delete state.levers[lever.id]
}

/**
 * Ajoute une partie à la carte. Le tracé tiré au sort peut ne laisser aucun endroit où percer (ses zones
 * fermées contre le mur commun, en face de celles de la carte) : on en tire alors un autre, quelques fois.
 */
function addMapPart(run, mapId) {
  for (let attempt = 0; attempt < MAP_PART_TRIES; attempt += 1) {
    if (drawMapPart(run, mapId)) return true
  }
  return false
}

const MAP_PART_TRIES = 6

function drawMapPart(run, mapId) {
  const map = currentMapById(mapId)
  const state = run.world?.maps?.[mapId]
  if (!state || !canWiden(mapId, map) || state.tiles?.length !== map.height || mapParts(state, map) >= MAX_PLAYERS) {
    return false
  }
  // `part` : largeur d'une partie ; `base` : largeur de la carte avant cet ajout
  const part = map.width
  const base = state.width ?? part
  // un étage assemblé à partir de salles reçoit, une fois sur deux, des parties assemblées elles aussi
  const assembly = Array.isArray(state.assembled) && chance(ASSEMBLY.partChance)
    ? assembleFloor(null, { mapIndex: MAP_ORDER.indexOf(mapId), several: true })
    : null
  const layout = assembly
    ? assembly.tiles
    : transformTiles(randomChoice(MAP_EXTENSION_LAYOUTS), randomChoice(MAP_LAYOUT_VARIANTS) ?? 'none', part, map.height)
  const grid = state.tiles.map((row, y) => [...String(row).padEnd(base, '#').slice(0, base), ...layout[y]])
  // les cases que dessinent les zones de la nouvelle partie : on n'y perce pas, on n'y pose rien d'autre
  const reserved = new Set((assembly?.features ?? []).map((feature) => toKey(feature.x + base, feature.y)))

  // Où percer : de part et d'autre du mur commun, jusqu'à la première case de sol. Ce qu'on rejoint
  // à pied se compte passage clé ouvert (on l'ouvre toujours) ; `near` : le côté du départ, ce qu'on
  // rejoint sans l'ouvrir — tout le reste ouvert, pour qu'aucun obstacle de zone ne fasse un détour.
  const reachable = walkingDistances(map, openedTiles(state), [state.start ?? map.start])
  const near = walkingDistances(map, keySideTiles(map, state), [state.start ?? map.start])
  // Un passage ne s'ouvre pas sur un portail, un PNJ ou un coffre : il faudrait marcher dessus pour passer.
  const occupied = new Set()
  for (const entity of [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...(state.npcs ?? []), ...(state.chests ?? []), ...(state.resources ?? []), ...(state.obstacles ?? []), ...(state.traps ?? []), ...leversOf(map, state), ...coopCells(state)]) {
    if (entity) occupied.add(toKey(entity.x, entity.y))
  }
  // … ni ne perce une case du passage clé (l'eau d'une rivière sans pont ni gué y comprise)
  for (const [x, y] of state.passage?.cells ?? []) occupied.add(toKey(x, y))
  // … ni ne débouche sur une énigme de blocs, ni ne la longe : on arriverait derrière un bloc qu'il faut tirer
  const paved = new Set([...puzzleCells(state), ...(state.blocks ?? [])].map((cell) => toKey(cell.x, cell.y)))
  // les murs qu'on fait tomber (une cache à levier, un mur fissuré) : n'ouvrant que sur leur niche, ils
  // ouvriraient aussi sur le couloir percé contre eux — un raccourci, si la niche est de l'autre côté.
  // Ceux de l'étage tiré au hasard (cache à levier, fissure hors zone) peuvent redevenir de simples murs
  // (`retiring`) ; ceux que dessinent la carte ou une zone, non.
  const falling = new Set([...leversOf(map, state).flatMap((lever) => lever.opensWalls ?? []), ...(map.leverPuzzle?.opensWalls ?? []), ...(state.cracks ?? [])].map((cell) => toKey(cell.x, cell.y)))
  const retiring = new Set([...(state.cacheLevers ?? []).flatMap((lever) => lever.opensWalls ?? []), ...(state.cracks ?? []).filter((crack) => !crack.zone)].map((cell) => toKey(cell.x, cell.y)))
  const candidates = []
  for (let y = 1; y < map.height - 1; y += 1) {
    // à gauche, on reste dans la dernière partie ; à droite, dans la nouvelle
    let left = base - 1
    while (left > base - part && grid[y][left] !== '.') left -= 1
    let right = base
    while (right < base + part - 1 && grid[y][right] !== '.') right += 1
    if (left <= base - part || right >= base + part - 1 || !reachable.has(toKey(left, y)) || paved.has(toKey(left, y))) {
      continue
    }
    // une case percée ne doit toucher aucune zone encore fermée de la première partie, ni rien de
    // l'autre côté du passage clé : le passage percé relierait les deux côtés
    let opensClosedArea = false
    const risky = []
    for (let x = left + 1; x < base; x += 1) {
      for (const ny of [y - 1, y + 1]) {
        if (falling.has(toKey(x, ny)) && grid[ny]?.[x] === '#') {
          const shortcut = mapNeighbors(x, ny).some(([wx, wy]) => wy !== y && grid[wy]?.[wx] === '.' && (!reachable.has(toKey(wx, wy)) || near.has(toKey(wx, wy)) !== near.has(toKey(left, y))))
          if (shortcut && retiring.has(toKey(x, ny))) risky.push({ x, y: ny })
          else if (shortcut) opensClosedArea = true
        }
        if (paved.has(toKey(x, ny))) opensClosedArea = true
        if (grid[ny]?.[x] !== '.') continue
        if (!reachable.has(toKey(x, ny)) || near.has(toKey(x, ny)) !== near.has(toKey(left, y))) opensClosedArea = true
      }
    }
    // … ni traverser un obstacle, une herse ou le recoin d'une zone, d'un côté comme de l'autre
    for (let x = left; x <= right; x += 1) {
      if (grid[y][x] === OBSTACLE_TILE || grid[y][x] === GATE_TILE || reserved.has(toKey(x, y)) || (x > left && x < right && occupied.has(toKey(x, y)))) opensClosedArea = true
      for (const ny of [y - 1, y + 1]) {
        if (x >= base && reserved.has(toKey(x, ny)) && grid[ny]?.[x] === '.') opensClosedArea = true
      }
    }
    if (!opensClosedArea) {
      candidates.push({ y, left, right, cost: base - 1 - left + (right - base), clear: !occupied.has(toKey(left, y)), near: near.has(toKey(left, y)), risky })
    }
  }
  if (!candidates.length) {
    return false
  }
  // de préférence, un passage qui ne longe aucun de ces murs ; sinon, ceux qu'il longe ne tomberont plus
  const safe = candidates.filter((entry) => !entry.risky.length)
  if (safe.length) candidates.splice(0, candidates.length, ...safe)
  // tous les passages du même côté du passage clé — il ne se contourne pas par la partie voisine —, celui
  // du départ de préférence ; mais d'abord, un passage qui ne débouche pas sur une case occupée
  const sides = [candidates.filter((entry) => entry.near), candidates.filter((entry) => !entry.near)]
  const side = [...sides.map((list) => list.filter((entry) => entry.clear)), ...sides].find((list) => list.length)
  candidates.splice(0, candidates.length, ...side)
  const cheapest = (list) => {
    const cost = Math.min(...list.map((entry) => entry.cost))
    return randomChoice(list.filter((entry) => entry.cost === cost))
  }
  const gates = [cheapest(candidates)]
  const apart = candidates.filter((entry) => Math.abs(entry.y - gates[0].y) >= 4)
  if (apart.length) {
    gates.push(cheapest(apart))
  }
  for (const gate of gates) {
    for (let x = gate.left + 1; x < gate.right; x += 1) {
      grid[gate.y][x] = '.'
    }
    for (const wall of gate.risky) retireFallingWall(state, wall)
  }
  state.tiles = grid.map((row) => row.join(''))
  state.width = base + part

  // Peuplement : rien sur les passages ni à leur débouché, pour ne pas tomber nez à nez en arrivant.
  const wide = mapOf(run, mapId)
  const blocked = new Set()
  for (const gate of gates) {
    for (let x = gate.left; x <= gate.right; x += 1) {
      blocked.add(toKey(x, gate.y))
    }
    // (… tout du long de ce qu'on a percé dans la nouvelle partie : un passage qui traverse une mare débouche plus loin)
    for (let x = base; x <= gate.right; x += 1) {
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = 0; dx <= 2 - Math.abs(dy); dx += 1) {
          blocked.add(toKey(x + dx, gate.y + dy))
        }
      }
    }
  }
  for (const key of reserved) blocked.add(key)
  const pool = walkablePool(wide, state.tiles, blocked).filter((cell) => cell.x >= base)
  const door = { x: gates[0].right, y: gates[0].y }

  const templates = (map.enemies ?? []).map((spawn) => spawn.templateId)
  // (dans la brume qui se referme, les parties ajoutées sont moins peuplées elles aussi)
  const crowd = extensionEnemyCount(map)
  const thinned = floorHas(state, 'thick_mist') && crowd ? Math.max(1, Math.round(crowd * (1 - FLOOR_RULES.stormFewerMonsters))) : crowd
  const spawns = Array.from({ length: thinned }, () => ({ id: uid('enemy'), templateId: randomChoice(templates) }))
  const newcomers = placeRandomizedEntities(wide, state.tiles, spawns, pool, blocked, door, 4, (spawn, cell) => createEnemyInstance(spawn, cell, false))
  // … et sur un étage de monstres furtifs, la moitié des nouveaux venus le sont
  if (floorHas(state, 'stalkers')) {
    for (const enemy of newcomers) {
      if (chance(FLOOR_RULES.stalkerShare)) enemy.stealth = true
    }
  }
  state.enemies.push(...newcomers)

  // un coffre au fond, et de quoi récolter : chaque partie vaut le détour
  const biases = (map.chests ?? []).map((chest) => chest.rarityBias).filter(Boolean)
  state.chests.push(
    ...placeRandomizedEntities(wide, state.tiles, [{ id: uid('chest'), rarityBias: randomChoice(biases) ?? 'uncommon' }], pool, blocked, door, 8, (chest, cell) => ({
      ...chest,
      x: cell.x,
      y: cell.y,
      opened: false,
      icon: CHEST_ICON,
    })),
  )
  const harvest = (map.resources ?? []).length
    ? Array.from({ length: 2 }, () => {
      const model = randomChoice(map.resources)
      return { id: uid('resource'), type: model.type, charges: model.charges }
    })
    : []
  const gathered = placeRandomizedEntities(wide, state.tiles, harvest, pool, blocked, door, 3, (resource, cell) => ({ ...resource, x: cell.x, y: cell.y }))
  // … et le matériau du palier de la région (cristal, ossements, cocon) : à plusieurs, chacun a de quoi forger
  gathered.push(...placeRegionalNodes(wide, state.tiles, pool, blocked, door, MAP_ORDER.indexOf(mapId), { sure: true }))
  // (deux fois moins, comme sur le reste de la carte)
  for (const gone of thinHarvest(gathered)) blocked.delete(toKey(gone.x, gone.y))
  state.resources.push(...gathered)
  // ce que dessinent les zones de la nouvelle partie
  if (assembly?.features.length) {
    state.obstacles ??= []
    state.obstacleLevers ??= []
    state.cracks ??= []
    state.barrels ??= []
    const known = new Set(state.obstacleLevers.map((lever) => lever.id))
    buildZoneFeatures(map, MAP_ORDER.indexOf(mapId), assembly.features, state, base)
    state.levers ??= {}
    for (const lever of state.obstacleLevers) {
      if (!known.has(lever.id)) state.levers[lever.id] = false
    }
  }
  if (state.storm) growStorm(state)
  return true
}

/**
 * Une partie vient de s'ajouter à la carte (`part`, son rang à partir de zéro) : les PNJ que personne
 * n'a encore rencontrés ont chacun une chance sur le nombre de parties d'y déménager — sans cela ils
 * resteraient tous dans la première, et les autres parties n'auraient que des monstres. Partie après
 * partie, ils se retrouvent répartis au hasard entre toutes. Un PNJ déjà rencontré (salué, défié,
 * énigme entamée) ne bouge pas : on sait où il est ; et celui qui reste garde sa case. Les arrivants
 * sont posés sur du sol libre qu'on rejoint à pied depuis le départ, à l'écart des passages.
 * Rend le nombre de PNJ déplacés.
 */
function scatterNpcs(run, mapId, part) {
  const map = currentMapById(mapId)
  const state = run.world?.maps?.[mapId]
  const parts = mapParts(state, map)
  if (!state || parts < 2 || part < 1 || part >= parts || !(state.npcs ?? []).length) {
    return 0
  }
  const wide = mapOf(run, mapId)
  const start = state.start ?? map.start
  const reachable = walkingDistances(wide, openedTiles(state), [start])
  const taken = new Set()
  const hold = (entity) => entity && taken.add(toKey(entity.x, entity.y))
  for (const entity of [start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...(state.chests ?? []), ...(state.resources ?? []), ...(state.obstacles ?? []), ...(state.enemies ?? []), ...(state.npcs ?? []), ...leversOf(map, state), ...coopCells(state)]) {
    hold(entity)
  }
  for (const trap of state.traps ?? []) {
    hold(trap)
    hold(trap.gate)
    hold(trap.from)
  }
  for (const player of playerList(run)) {
    if (player.mapId === mapId) hold(player.position)
  }
  markNoSpawnZones(wide, state.tiles, taken, state.noSpawnZones ?? [])
  const free = []
  for (const key of reachable.keys()) {
    const [x, y] = key.split(',').map(Number)
    const local = x % map.width
    // à deux cases au moins des murs de côté : ni dans un passage, ni à son débouché
    if (taken.has(key) || Math.floor(x / map.width) !== part || local < 2 || local > map.width - 3) continue
    free.push({ x, y })
  }
  let moved = 0
  for (const npc of state.npcs) {
    const known = npc.fixed || npc.metBy?.length || npc.completedBy?.length || npc.hintGivenBy?.length
    if (known || !chance(1 / (part + 1))) continue
    const cells = free.filter((cell) => !taken.has(toKey(cell.x, cell.y)))
    if (!cells.length) break
    const cell = randomChoice(cells)
    taken.add(toKey(cell.x, cell.y))
    npc.x = cell.x
    npc.y = cell.y
    moved += 1
  }
  return moved
}

/** Une annonce d'arrivée (forge, modificateurs, événement, deux boss) n'est pas répétée tant qu'elle est encore dans les dernières lignes du journal. */
const ARRIVAL_MEMORY = 12

/** Ce que lit dans son journal celui qui se trouve sur une carte gardée par deux boss. */
const TWIN_BOSS_LINE = 'Deux boss gardent cette zone : il faut les vaincre tous les deux pour ouvrir la sortie.'

/** Les boss encore en vie sur une carte. */
function bossesAlive(mapState) {
  return (mapState?.enemies ?? []).filter((enemy) => enemy.isBoss && enemy.alive)
}

/**
 * À plusieurs, à partir de la quatrième carte du parcours, un second boss — le même que celui de la
 * carte — garde la sortie avec lui : il faut vaincre les deux. Il se tient dans une autre partie de
 * la carte que le premier, loin des joueurs et des passages. Posé une seule fois par carte, et
 * seulement tant que son boss vit (une carte dont la sortie est ouverte le reste).
 * Rend true s'il vient d'être ajouté.
 */
function addTwinBoss(run, mapId) {
  const map = currentMapById(mapId)
  const state = run.world?.maps?.[mapId]
  if (!state || !map?.boss || state.twinBoss || state.bossDefeated || MAP_ORDER.indexOf(mapId) < TWIN_BOSS_FROM_MAP_INDEX) {
    return false
  }
  const first = bossesAlive(state)[0]
  if (!first) {
    return false
  }
  const wide = mapOf(run, mapId)
  const start = state.start ?? map.start
  const reachable = walkingDistances(wide, openedTiles(state), [start])
  const taken = new Set()
  const hold = (entity) => entity && taken.add(toKey(entity.x, entity.y))
  for (const entity of [start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...(state.chests ?? []), ...(state.resources ?? []), ...(state.obstacles ?? []), ...(state.enemies ?? []).filter((enemy) => enemy.alive), ...(state.npcs ?? []), ...leversOf(map, state), ...coopCells(state)]) {
    hold(entity)
  }
  for (const trap of state.traps ?? []) {
    hold(trap)
    hold(trap.gate)
    hold(trap.from)
  }
  markNoSpawnZones(wide, state.tiles, taken, state.noSpawnZones ?? [])
  const players = playerList(run).filter((player) => player.mapId === mapId && player.position)
  const parts = mapParts(state, map)
  const firstPart = Math.floor(first.x / map.width)
  const cells = []
  for (const key of reachable.keys()) {
    const [x, y] = key.split(',').map(Number)
    const local = x % map.width
    if (taken.has(key) || local < 2 || local > map.width - 3) continue
    if (players.some((player) => manhattanDistance(player.position, { x, y }) < 5)) continue
    const part = Math.floor(x / map.width)
    // une autre partie que celle du premier boss, la plus éloignée de lui de préférence
    cells.push({ x, y, apart: parts > 1 ? Math.abs(part - firstPart) : 0, far: manhattanDistance(first, { x, y }) })
  }
  if (!cells.length) {
    return false
  }
  const apart = Math.max(...cells.map((cell) => cell.apart))
  const choice = cells.filter((cell) => cell.apart === apart).sort((a, b) => b.far - a.far)
  // parmi les cases les plus éloignées du premier boss, une au hasard : il n'est pas toujours dans le même coin
  const cell = randomChoice(choice.slice(0, Math.max(1, Math.ceil(choice.length / 3))))
  state.enemies.push(createEnemyInstance({ id: `${map.boss.id ?? 'boss'}_bis_${uid('b')}`, templateId: map.boss.templateId }, cell, true))
  state.twinBoss = true
  // le second boss a sa salle, lui aussi : les murs autour de lui tiennent
  state.bossRooms = [...(state.bossRooms ?? []), bossRoomAround(wide, cell)]
  // ceux qui sont déjà sur la carte (ancienne sauvegarde, campagne qui devient une campagne à plusieurs) l'apprennent
  for (const player of players) {
    if (run.players?.[player.id] === player && player.phase !== 'hub' && Array.isArray(player.eventLog)) writeLog(run, player.id, TWIN_BOSS_LINE)
  }
  return true
}

/**
 * Les cases d'une carte déjà peuplée où l'on ne pose rien de plus (clés « x,y ») : départ, portails,
 * coffres, ressources, monstres, PNJ, leviers, pièges, joueurs, indices et trésor de l'événement,
 * réserve du défi — et les murs qu'un levier ouvrira avec leurs voisines (un passage secret, la niche
 * d'une cache : rien ne doit s'y coller).
 */
function heldCells(run, mapId) {
  const map = currentMapById(mapId)
  const state = run.world.maps[mapId]
  const wide = mapOf(run, mapId)
  const taken = new Set()
  const hold = (entity) => entity && taken.add(toKey(entity.x, entity.y))
  for (const entity of [state.start ?? map.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...(state.chests ?? []), ...(state.resources ?? []), ...(state.obstacles ?? []), ...(state.enemies ?? []).filter((enemy) => enemy.alive), ...(state.npcs ?? []), ...leversOf(map, state), ...coopCells(state), ...(state.coop?.walls ?? []), ...(state.cacheLevers ?? []).map((lever) => lever.cache), ...(state.event?.clues ?? []), state.event?.treasure]) {
    hold(entity)
  }
  for (const trap of state.traps ?? []) {
    hold(trap)
    hold(trap.gate)
    hold(trap.from)
  }
  for (const player of playerList(run)) {
    if (player.mapId === mapId) hold(player.position)
  }
  for (const charge of [...(state.barrels ?? []), ...(state.bombs ?? [])]) hold(charge)
  // (un mur qui s'ouvrira, une fissure, un obstacle debout : ni dessus, ni contre)
  for (const wall of [...leversOf(map, state).flatMap((lever) => lever.opensWalls ?? []), ...(map.leverPuzzle?.opensWalls ?? []), ...standingCracks(state), ...standingObstacles(state)]) {
    hold(wall)
    for (const [nx, ny] of mapNeighbors(wall.x, wall.y)) hold({ x: nx, y: ny })
  }
  // (une énigme de blocs : ni sur son dallage, sa rune ou son coffre, ni contre — un bloc qu'on déplace libère sa case)
  for (const cell of [...puzzleCells(state), ...(state.blocks ?? [])]) {
    hold(cell)
    for (const [nx, ny] of mapNeighbors(cell.x, cell.y)) hold({ x: nx, y: ny })
  }
  markNoSpawnZones(wide, state.tiles, taken, state.noSpawnZones ?? [])
  return taken
}

/**
 * Les pièges à mâchoires d'une carte (campagnes à plusieurs seulement) : tirés une seule fois, quand
 * la carte reçoit ses parties. Un par carte, deux à partir de trois parties ; sur du sol qu'on rejoint,
 * loin du départ et des passages. Rend le nombre de pièges posés.
 */
function addSnares(run, mapId) {
  const map = currentMapById(mapId)
  const state = run.world?.maps?.[mapId]
  if (!state || state.snares !== undefined || !canWiden(mapId, map) || mapParts(state, map) < 2 || state.bossDefeated) {
    return 0
  }
  state.snares = 0
  if (!chance(COOP_RULES.snareChance)) {
    return 0
  }
  const wide = mapOf(run, mapId)
  const start = state.start ?? map.start
  const taken = heldCells(run, mapId)
  const cells = []
  for (const [key, steps] of walkingDistances(wide, openedTiles(state), [start])) {
    const [x, y] = key.split(',').map(Number)
    const local = x % map.width
    if (steps >= 6 && !taken.has(key) && local >= 2 && local <= map.width - 3) cells.push({ x, y })
  }
  const wanted = mapParts(state, map) >= 3 ? 2 : 1
  for (const cell of shuffled(cells).slice(0, wanted)) {
    state.traps.push({ id: uid('trap_snare'), type: 'snare', x: cell.x, y: cell.y, triggered: false })
    state.snares += 1
  }
  return state.snares
}

/** Pose ou retire le mur de la herse d'une réserve. */
function setCoopGate(mapState, coop, open) {
  const { x, y } = coop.gate
  const row = String(mapState.tiles[y] ?? '')
  mapState.tiles[y] = row.substring(0, x) + (open ? '.' : GATE_TILE) + row.substring(x + 1)
  coop.open = open
}

/**
 * Le défi à plusieurs d'une carte (voir COOP_CHALLENGES) : tiré une seule fois, quand la carte reçoit
 * ses parties. La réserve est une case de sol dans un angle (ou au fond d'un cul-de-sac) : la case
 * devant elle devient la herse, et son autre voisine, s'il y en a une, est murée. Rien de ce qu'on
 * rejoignait à pied n'est coupé du reste. La dalle et les leviers vont dans d'autres parties de la
 * carte que la réserve, à l'écart des passages. Rend true si un défi vient d'être posé.
 */
function addCoopChallenge(run, mapId) {
  const map = currentMapById(mapId)
  const state = run.world?.maps?.[mapId]
  if (!state || state.coop || !canWiden(mapId, map) || mapParts(state, map) < 2 || state.bossDefeated || MAP_ORDER.indexOf(mapId) < COOP_RULES.fromMapIndex) {
    return false
  }
  state.coop = null
  if (!chance(MAP_ORDER.indexOf(mapId) < COOP_RULES.earlyMaps ? COOP_RULES.earlyChance : COOP_RULES.chance)) {
    return false
  }
  const wide = mapOf(run, mapId)
  const tiles = state.tiles
  const start = state.start ?? map.start
  // (ce qu'on rejoint à pied se compte passage clé ouvert : la réserve ne doit jamais le fermer derrière sa herse)
  const plan = openedTiles(state)
  const reachable = walkingDistances(wide, plan, [start])
  const taken = new Set()
  const hold = (entity) => entity && taken.add(toKey(entity.x, entity.y))
  for (const key of heldCells(run, mapId)) taken.add(key)
  const walkable = (x, y) => mapIsWalkable(wide, x, y, plan)
  const partOf = (cell) => Math.floor(cell.x / map.width)
  const local = (cell) => cell.x % map.width
  const free = (cell) => reachable.has(toKey(cell.x, cell.y)) && !taken.has(toKey(cell.x, cell.y))
  // ni dans un passage entre deux parties, ni à son débouché
  const atPassage = (cell) =>
    local(cell) < 1 || local(cell) > map.width - 2 || mapNeighbors(cell.x, cell.y).some(([nx, ny]) => (nx % map.width === 0 || nx % map.width === map.width - 1) && walkable(nx, ny))

  // la réserve : une case que rien d'autre ne traverse, sa herse devant, et le moins de murs ajoutés possible
  const spots = []
  for (const key of reachable.keys()) {
    const [x, y] = key.split(',').map(Number)
    const vault = { x, y }
    if (!free(vault) || atPassage(vault)) continue
    const doors = mapNeighbors(x, y).filter(([nx, ny]) => walkable(nx, ny)).map(([nx, ny]) => ({ x: nx, y: ny }))
    if (doors.length < 1 || doors.length > 2 || !doors.every((cell) => free(cell) && !atPassage(cell))) continue
    for (const gate of doors) {
      const walls = doors.filter((cell) => cell !== gate)
      const closed = new Set([vault, gate, ...walls].map((cell) => toKey(cell.x, cell.y)))
      // on se tient sur la case de la herse pour ouvrir le coffre : il faut pouvoir y venir
      if (!mapNeighbors(gate.x, gate.y).some(([nx, ny]) => !closed.has(toKey(nx, ny)) && reachable.has(toKey(nx, ny)))) continue
      spots.push({ vault, gate, walls, closed })
    }
  }
  let spot = null
  for (const candidate of shuffled(spots).sort((a, b) => a.walls.length - b.walls.length)) {
    // tout ce qu'on rejoignait à pied se rejoint encore, la réserve fermée
    const seen = new Set([toKey(start.x, start.y)])
    const queue = [start]
    for (let head = 0; head < queue.length; head += 1) {
      for (const [nx, ny] of mapNeighbors(queue[head].x, queue[head].y)) {
        const key = toKey(nx, ny)
        if (seen.has(key) || candidate.closed.has(key) || !walkable(nx, ny)) continue
        seen.add(key)
        queue.push({ x: nx, y: ny })
      }
    }
    if (seen.size === reachable.size - candidate.closed.size) {
      spot = candidate
      break
    }
  }
  if (!spot) {
    return false
  }
  for (const cell of [spot.vault, spot.gate, ...spot.walls]) hold(cell)

  // la dalle, les leviers : du sol libre, loin des passages, dans une autre partie que la réserve
  const parts = mapParts(state, map)
  const cellsOf = (part) => {
    const list = []
    for (const key of reachable.keys()) {
      const [x, y] = key.split(',').map(Number)
      const cell = { x, y }
      if (partOf(cell) === part && free(cell) && local(cell) >= 2 && local(cell) <= map.width - 3) list.push(cell)
    }
    return list
  }
  const others = shuffled(Array.from({ length: parts }, (_, part) => part).filter((part) => part !== partOf(spot.vault)))
  let kind = randomChoice(Object.keys(COOP_CHALLENGES))
  let plate = null
  let levers = null
  if (kind === 'plate') {
    plate = randomChoice(others.map(cellsOf).find((list) => list.length) ?? [])
    if (!plate) kind = 'door'
  } else if (kind === 'levers') {
    // un levier dans chacune de deux parties différentes (celle de la réserve, s'il n'y en a que deux)
    const two = [...others, partOf(spot.vault)].slice(0, 2).map((part) => randomChoice(cellsOf(part)))
    if (two.every(Boolean)) levers = two.map((cell) => ({ id: uid('coop_lever'), x: cell.x, y: cell.y, coop: true }))
    else kind = 'door'
  }

  const setTile = (cell, tile) => {
    const row = String(tiles[cell.y])
    tiles[cell.y] = row.substring(0, cell.x) + tile + row.substring(cell.x + 1)
  }
  for (const wall of spot.walls) setTile(wall, '#')
  setTile(spot.gate, GATE_TILE)
  // (un mur rebâti sur les gravats d'un mur abattu : il n'y a plus de gravats)
  state.brokenWalls = (state.brokenWalls ?? []).filter(([x, y]) => !spot.walls.some((wall) => wall.x === x && wall.y === y))
  const chest = { id: uid('chest_coop'), x: spot.vault.x, y: spot.vault.y, opened: false, icon: CHEST_ICON, rarityBias: 'epic', reward: true, coop: true }
  state.chests.push(chest)
  state.coop = {
    kind,
    status: 'active',
    open: false,
    gate: { ...spot.gate },
    vault: { ...spot.vault },
    walls: spot.walls.map((cell) => ({ ...cell })),
    chestId: chest.id,
    ...(plate ? { plate: { ...plate } } : {}),
    ...(levers ? { levers } : {}),
  }
  if (levers) {
    state.levers ??= {}
    for (const lever of levers) state.levers[lever.id] = false
  }
  // ceux qui sont déjà sur la carte (la campagne devient une campagne à plusieurs) l'apprennent
  const line = coopArrivalLine(run, mapId)
  for (const player of playersOnMap(run, mapId)) {
    if (Array.isArray(player.eventLog)) writeLog(run, player.id, line)
  }
  return true
}

/** Le défi à plusieurs d'une carte, prêt à afficher : { id, name, text, status, progress }, ou null. */
export function floorCoopOf(run, mapId) {
  const mapState = run?.world?.maps?.[mapId]
  const coop = mapState?.coop
  const def = COOP_CHALLENGES[coop?.kind]
  if (!def) return null
  let progress
  if (coop.status === 'done') progress = 'Coffre ouvert'
  else if (coop.kind === 'plate') progress = coop.open ? 'Herse levée' : 'Herse baissée'
  else if (coop.kind === 'levers') progress = coop.open ? 'Herse levée' : `Leviers ${coop.levers.filter((lever) => mapState.levers?.[lever.id]).length}/2`
  else progress = coop.open ? 'Porte ouverte' : 'Porte close'
  return { id: def.id, name: def.name, text: def.text, status: coop.status, progress }
}

/** Ce que lit dans son journal celui qui arrive sur une carte qui a un défi à plusieurs en cours ('' sinon). */
function coopArrivalLine(run, mapId) {
  const coop = floorCoopOf(run, mapId)
  return coop?.status === 'active' ? `Défi à plusieurs — ${coop.name} : ${coop.text}` : ''
}

/**
 * La herse d'une réserve à dalle suit la dalle : levée tant qu'un joueur s'y tient, baissée dès qu'elle
 * est libre — jamais sur quelqu'un : elle attend que la case de la herse et la réserve soient vides.
 */
function syncCoopGate(run, mapId) {
  const mapState = run.world?.maps?.[mapId]
  const coop = mapState?.coop
  if (coop?.kind !== 'plate' || coop.status !== 'active') {
    return
  }
  const at = (player, cell) => player.position?.x === cell.x && player.position?.y === cell.y
  const held = playersOnMap(run, mapId).some((player) => at(player, coop.plate))
  if (held === coop.open) {
    return
  }
  // (un joueur à terre compte aussi : le mur ne tombe pas sur lui)
  const under = playerList(run).some((player) => !player.away && player.phase !== 'hub' && player.mapId === mapId && (at(player, coop.gate) || at(player, coop.vault)))
  if (!held && under) {
    return
  }
  setCoopGate(mapState, coop, held)
  tellFloor(run, mapId, held ? 'Un déclic : la herse de la réserve se lève. Elle retombera dès que la dalle sera libre.' : 'La dalle est libre : la herse de la réserve retombe.')
}

/**
 * `pid` bute contre la herse (ou la porte) fermée d'une réserve, en (x, y). La porte à deux s'ouvre
 * pour de bon si un autre joueur se tient lui aussi devant ; sinon le journal dit ce qu'il faut faire.
 * Null si la case n'est pas la herse d'une réserve.
 */
function pushCoopGate(run, pid, mapState, x, y) {
  const coop = mapState.coop
  if (!coop || coop.open || coop.gate.x !== x || coop.gate.y !== y) {
    return null
  }
  const me = playerOf(run, pid)
  if (coop.kind === 'plate') {
    return { ok: false, coopGate: coop.kind, reason: 'La herse est baissée : elle ne se lève que tant que quelqu’un se tient sur la dalle, dans une autre partie de la carte.' }
  }
  if (coop.kind === 'levers') {
    return { ok: false, coopGate: coop.kind, reason: 'La herse est baissée : deux leviers la commandent, un dans chaque partie de la carte, à tirer en même temps.' }
  }
  const helper = playersOnMap(run, me.mapId).find((player) => player.id !== pid && manhattanDistance(player.position, coop.gate) <= COOP_RULES.doorReach)
  if (!helper) {
    return { ok: false, coopGate: coop.kind, reason: 'Une porte de pierre, trop lourde pour un seul : il faut être deux devant pour la pousser.' }
  }
  setCoopGate(mapState, coop, true)
  tellFloor(run, me.mapId, `${me.name} et ${helper.name} poussent ensemble la porte de pierre : la réserve est ouverte.`)
  return { ok: true, coopOpened: coop.kind }
}

/**
 * `pid` tire l'un des deux leviers d'une réserve. Il ne tient que quelques secondes (voir tickCoop) :
 * si un autre joueur a tiré le second entre-temps, la herse se lève pour de bon. Un joueur seul ne
 * peut pas tirer les deux : le premier se relâche quand il tire le second.
 */
function pullCoopLever(run, pid, mapState, lever) {
  const coop = mapState.coop
  const me = playerOf(run, pid)
  if (coop?.kind !== 'levers' || coop.status !== 'active' || coop.open) {
    return { ok: false, reason: 'Ce levier ne commande plus rien.' }
  }
  const now = clockOf(run).t
  const pulls = (mapClockOf(run, me.mapId).coopPulls ??= {})
  const other = coop.levers.find((entry) => entry.id !== lever.id)
  const first = mapState.levers?.[other.id] ? (pulls[other.id] ?? null) : null
  mapState.levers ??= {}
  if (first && first.by !== pid && now - first.at <= COOP_RULES.leverWindow) {
    mapState.levers[lever.id] = true
    delete pulls[other.id]
    setCoopGate(mapState, coop, true)
    tellFloor(run, me.mapId, 'Les deux leviers ont été tirés ensemble : la herse de la réserve se lève pour de bon.')
    return { ok: true, openedPositions: [{ ...coop.gate }], coopOpened: coop.kind }
  }
  // l'autre levier n'est plus tenu par personne d'autre : il se relâche
  const alone = Boolean(first && first.by === pid)
  mapState.levers[other.id] = false
  delete pulls[other.id]
  mapState.levers[lever.id] = true
  pulls[lever.id] = { at: now, by: pid }
  const seconds = Math.round(COOP_RULES.leverWindow / 1000)
  appendLog(run, pid, alone
    ? 'Un joueur seul ne peut pas tirer les deux leviers : le premier s’est relâché. Il faut un joueur à chacun.'
    : `Levier tiré : il ne tient que ${seconds} secondes. Un autre joueur doit tirer le second maintenant.`)
  tellOthersHere(run, pid, `${me.name} a tiré un levier de la réserve : tire l’autre, vite !`)
  return { ok: true, openedPositions: [], coopWaiting: true, ...(alone ? { alone: true } : {}) }
}

/** Les leviers d'une réserve se relâchent quand le second n'a pas été tiré à temps (ou après un chargement). */
function tickCoop(run, mapId, mapState, mapClock, now, events) {
  const coop = mapState.coop
  if (!coop || coop.status !== 'active') {
    return
  }
  if (coop.kind === 'plate') {
    syncCoopGate(run, mapId)
    return
  }
  if (coop.kind !== 'levers' || coop.open) {
    return
  }
  mapClock.coopPulls ??= {}
  for (const lever of coop.levers) {
    if (!mapState.levers?.[lever.id]) continue
    const pull = mapClock.coopPulls[lever.id]
    if (pull && now - pull.at <= COOP_RULES.leverWindow) continue
    mapState.levers[lever.id] = false
    delete mapClock.coopPulls[lever.id]
    events.push({ type: 'coopLeverReset', mapId, leverId: lever.id, x: lever.x, y: lever.y })
    tellFloor(run, mapId, 'Le levier de la réserve se relâche : il fallait tirer l’autre en même temps.')
  }
}

/**
 * Le coffre du groupe vient d'être ouvert par `pid` : le défi est réussi, la herse ne retombera plus,
 * et chacun des autres joueurs présents sur la carte reçoit sa part — un objet et de l'or.
 */
function shareCoopChest(run, pid, mapState) {
  const coop = mapState.coop
  const me = playerOf(run, pid)
  coop.status = 'done'
  if (!coop.open) setCoopGate(mapState, coop, true)
  for (const other of playersOnMap(run, me.mapId)) {
    if (other.id === pid) continue
    const item = buildLootItem({ run, pid: other.id, isBoss: false, rarityBias: 'epic' })
    addInventoryItem(run, other.id, item)
    const gold = randomInt(25, 75)
    other.gold += gold
    const line = `${me.name} ouvre le coffre du groupe. Ta part : ${item.baseName ?? item.name ?? 'un objet'} et ${gold} or.`
    writeLog(run, other.id, line)
    notifyPlayer(run, other.id, 'info', line)
  }
}

/**
 * La carte grandit avec le groupe : une partie par joueur présent — deux à deux, trois à trois, quatre
 * à quatre. La deuxième vient dès que la campagne compte plusieurs personnages ; la troisième et la
 * quatrième s'ajoutent quand un joueur de plus est là, tant que le boss de la carte vit encore. Une
 * carte ne rétrécit jamais : les parties restent si le groupe diminue ensuite. À chaque partie
 * ajoutée, une part des PNJ que personne n'a encore rencontrés y déménage (voir scatterNpcs). `extra` : un joueur en train d'arriver, pas encore inscrit dans la campagne ;
 * `fresh` : la carte vient d'être créée. À partir de la quatrième carte du parcours, elle reçoit aussi
 * son second boss (voir addTwinBoss). Rend le nombre de parties ajoutées.
 */
export function growMapForParty(run, mapId, { extra = 0, fresh = false } = {}) {
  const map = currentMapById(mapId)
  const state = run.world?.maps?.[mapId]
  if (!state || !canWiden(mapId, map)) {
    return 0
  }
  // Une carte restée d'une seule partie dans une campagne à plusieurs n'a pas pu être agrandie, ou sa
  // largeur enregistrée a été écartée au chargement (cases incohérentes) : on n'y touche plus. La
  // deuxième partie ne vient qu'à la création (`fresh`) ou quand la campagne devient une campagne à
  // plusieurs (voir addPlayer).
  const wanted = state.width || fresh ? partsWanted(run, extra) : 1
  let added = 0
  while (mapParts(state, map) < wanted) {
    if (mapParts(state, map) >= 2 && state.bossDefeated) break
    if (!addMapPart(run, mapId)) break
    added += 1
    scatterNpcs(run, mapId, mapParts(state, map) - 1)
  }
  // à plusieurs, les cartes avancées ont deux boss : le second se place une fois la carte à sa taille
  // (même sur une carte restée d'une seule partie)
  if (run.playerOrder.length + extra >= 2) {
    addTwinBoss(run, mapId)
  }
  // une carte qui naît à plusieurs peut cacher une réserve, qu'on n'ouvre qu'ensemble
  if (fresh) {
    addCoopChallenge(run, mapId)
    addSnares(run, mapId)
  }
  return added
}

function starterWeaponForClass(classId) {
  return STARTER_GEAR[classId] ?? STARTER_GEAR.warrior
}

function createStarterInventory(selectedClass, difficulty) {
  const starter = starterWeaponForClass(selectedClass.id)
  const startingTorches = difficulty === 'hardcore' ? 2 : 1
  return [
    {
      id: uid('consumable'),
      kind: 'consumable',
      name: 'Potion de soin',
      effect: 'heal_50',
      quantity: 2,
      rarity: 'common',
      value: 24,
      icon: '/assets/Icons/life_potion.png',
    },
    {
      id: uid('consumable'),
      kind: 'consumable',
      name: 'Elixir de mana',
      effect: 'mana_60',
      quantity: 1,
      rarity: 'common',
      value: 22,
      icon: '/assets/Icons/mana_potion.png',
    },
    {
      id: uid('consumable'),
      kind: 'consumable',
      name: 'Torche runique',
      effect: 'vision_boost',
      quantity: startingTorches,
      rarity: 'common',
      value: 30,
      icon: '/assets/Icons/torche-runique.png',
    },
    {
      id: uid('equipment'),
      kind: 'equipment',
      slot: 'weapon',
      gearId: starter.id,
      name: starter.name,
      rarity: 'common',
      quality: 'good',
      attack: starter.weaponType === 'dagger' ? 6 : 5,
      defense: starter.weaponType === 'dagger' ? 0 : 1,
      value: 45,
      icon: starter.icon,
      weaponType: starter.weaponType,
    },
  ]
}

function createShopStock() {
  const stock = {}
  for (const item of CONSUMABLES_SHOP) {
    if ((item.stock ?? 0) > 0) {
      stock[item.id] = item.stock
    }
  }
  return stock
}

/** Fiche d'un personnage neuf. Sa carte et sa position sont posées par addPlayer. */
function createCharacter(id, { name, classId }, difficulty) {
  const selectedClass = classById(classId)
  const character = {
    id,
    name: name.trim() || 'Aelys',
    classId: selectedClass.id,
    level: 1,
    xp: 0,
    nextXp: xpForLevel(1),
    hp: selectedClass.baseStats.maxHp,
    mana: selectedClass.baseStats.maxMana,
    gold: 75,
    passivePoints: 1,
    unlockedPassives: [],
    inventory: createStarterInventory(selectedClass, difficulty),
    equipment: {
      weapon: null,
      armor: null,
      trinket: null,
    },
    materials: createMaterialBag(),
    // la ceinture d'outils : pioche et hache dès le départ (data/tools.js)
    tools: startingTools(),
    deaths: 0,
    passiveResetsUsed: 0,
    quests: { active: [], completed: [], killCounts: {}, perfectForges: 0, baselines: {} },
    discoveredSecretRooms: [],
    shrineBlessing: {},
    lunarBlessingReceived: false,
    // a-t-il déjà trouvé un autel lunaire (la quête de Tomas)
    shrineFound: false,
    // Où il se trouve et ce que son joueur voit : propre à chaque personnage.
    mapId: null,
    mapIndex: 0,
    returnMapId: null,
    hubReturnMapId: null,
    position: null,
    phase: 'exploring',
    pendingLootModal: null,
    levelUpModal: null,
    eventLog: [],
    // Joueur absent de la session : le personnage dort dans la sauvegarde.
    away: false,
  }

  const starterWeapon = character.inventory.find((item) => item.kind === 'equipment' && item.slot === 'weapon')
  if (starterWeapon) {
    character.equipment.weapon = starterWeapon
    character.inventory = character.inventory.filter((item) => item.id !== starterWeapon.id)
  }
  return character
}

/*
 * La fiche d'un personnage : ce qui le fait, hors de toute campagne. C'est ce qu'un joueur emporte
 * quand il rejoint la partie d'un autre avec son propre personnage — niveau, or, sac, équipement,
 * matériaux, passifs, quêtes, bénédictions. Sa carte, sa position, son journal restent chez lui.
 */
const SHEET_FIELDS = [
  'name', 'classId', 'level', 'xp', 'gold', 'passivePoints', 'unlockedPassives', 'passiveResetsUsed',
  'inventory', 'equipment', 'materials', 'tools', 'deaths', 'quests', 'shrineBlessing', 'lunarBlessingReceived', 'shrineFound',
]
const SHEET_LIMITS = { items: 400, level: 99, gold: 9999999, points: 300, list: 500 }
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** La fiche du personnage `player` (une fiche de campagne, enregistrée ou vivante), prête à voyager. */
export function characterSheet(player) {
  if (!player || typeof player !== 'object') {
    return null
  }
  const sheet = {}
  for (const key of SHEET_FIELDS) {
    if (player[key] !== undefined) {
      sheet[key] = deepClone(player[key])
    }
  }
  return sheet
}

/**
 * Pourquoi une fiche reçue d'un autre appareil ne peut pas entrer dans une campagne ; liste vide si
 * elle le peut. Le reste (objets abîmés, nombres hors bornes) est nettoyé par applySheet.
 */
export function sheetProblems(sheet) {
  if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) {
    return ['fiche vide']
  }
  const problems = []
  if (typeof sheet.name !== 'string' || !sheet.name.trim() || sheet.name.length > 40) problems.push('nom invalide')
  if (typeof sheet.classId !== 'string' || !Object.hasOwn(CLASS_BY_ID, sheet.classId)) problems.push('classe inconnue')
  if (!Number.isFinite(sheet.level) || sheet.level < 1) problems.push('niveau invalide')
  if (sheet.inventory != null && (!Array.isArray(sheet.inventory) || sheet.inventory.length > SHEET_LIMITS.items)) problems.push('sac invalide')
  if (sheet.equipment != null && (typeof sheet.equipment !== 'object' || Array.isArray(sheet.equipment))) problems.push('équipement invalide')
  return problems
}

/** Copie d'une donnée venue d'ailleurs : rien que des valeurs simples, sans clé qui toucherait aux prototypes. */
function plainCopy(value, depth = 0) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0
  }
  if (depth > 8 || typeof value !== 'object') {
    return null
  }
  if (Array.isArray(value)) {
    return value.slice(0, SHEET_LIMITS.list).map((entry) => plainCopy(entry, depth + 1))
  }
  const copy = {}
  for (const key of Object.keys(value).slice(0, SHEET_LIMITS.list)) {
    if (!UNSAFE_KEYS.has(key)) {
      copy[key] = plainCopy(value[key], depth + 1)
    }
  }
  return copy
}

/** Un objet de sac ou d'équipement venu d'une fiche : copié, avec un identifiant neuf dans cette campagne. */
function sheetItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.kind !== 'string' || typeof item.name !== 'string') {
    return null
  }
  const copy = plainCopy(item)
  migrateGear(copy, ENEMY_TEMPLATES)
  copy.id = uid(copy.kind === 'equipment' ? 'eq' : 'obj')
  return copy
}

const sheetNumber = (value, fallback, max = Infinity) => (Number.isFinite(value) ? Math.min(max, Math.max(0, Math.floor(value))) : fallback)

/** Donne à `character` (une fiche neuve) tout ce que porte la fiche `sheet`, déjà passée par sheetProblems. */
function applySheet(character, sheet) {
  const selectedClass = classById(character.classId)
  character.level = Math.max(1, sheetNumber(sheet.level, 1, SHEET_LIMITS.level))
  character.nextXp = xpForLevel(character.level)
  // pas de montée de niveau « en attente » à l'arrivée
  character.xp = Math.min(character.nextXp - 1, sheetNumber(sheet.xp, 0))
  character.gold = sheetNumber(sheet.gold, 0, SHEET_LIMITS.gold)
  character.passivePoints = sheetNumber(sheet.passivePoints, 0, SHEET_LIMITS.points)
  character.passiveResetsUsed = sheetNumber(sheet.passiveResetsUsed, 0, SHEET_LIMITS.points)
  character.deaths = sheetNumber(sheet.deaths, 0)
  const known = new Set((selectedClass.passives ?? []).map((passive) => passive.id))
  character.unlockedPassives = [...new Set((Array.isArray(sheet.unlockedPassives) ? sheet.unlockedPassives : []).filter((id) => known.has(id)))]
  character.inventory = (Array.isArray(sheet.inventory) ? sheet.inventory : []).map(sheetItem).filter(Boolean)
  character.equipment = { weapon: null, armor: null, trinket: null }
  for (const slot of Object.keys(character.equipment)) {
    const item = sheetItem(sheet.equipment?.[slot])
    if (item && item.kind === 'equipment' && item.slot === slot) {
      character.equipment[slot] = item
    }
  }
  character.materials = createMaterialBag()
  for (const key of Object.keys(MATERIAL_LABELS)) {
    const amount = sheetNumber(sheet.materials?.[key], 0, SHEET_LIMITS.gold)
    if (amount > 0 || !MATERIALS_ON_DEMAND.has(key)) {
      character.materials[key] = amount
    }
  }
  character.tools = soundTools(sheet.tools && typeof sheet.tools === 'object' && !Array.isArray(sheet.tools) ? sheet.tools : null)
  const quests = sheet.quests && typeof sheet.quests === 'object' && !Array.isArray(sheet.quests) ? plainCopy(sheet.quests) : {}
  character.quests = {
    active: Array.isArray(quests.active) ? quests.active : [],
    completed: Array.isArray(quests.completed) ? quests.completed : [],
    killCounts: quests.killCounts && typeof quests.killCounts === 'object' && !Array.isArray(quests.killCounts) ? quests.killCounts : {},
    perfectForges: sheetNumber(quests.perfectForges, 0),
    baselines: quests.baselines && typeof quests.baselines === 'object' && !Array.isArray(quests.baselines) ? quests.baselines : {},
  }
  character.shrineBlessing = {}
  if (sheet.shrineBlessing && typeof sheet.shrineBlessing === 'object' && !Array.isArray(sheet.shrineBlessing)) {
    for (const [key, value] of Object.entries(sheet.shrineBlessing)) {
      if (!UNSAFE_KEYS.has(key) && Number.isFinite(value)) {
        character.shrineBlessing[key] = value
      }
    }
  }
  character.lunarBlessingReceived = sheet.lunarBlessingReceived === true
  character.shrineFound = sheet.shrineFound === true || character.lunarBlessingReceived
  ensurePlayerState(character)
}

/** Nombre de pas depuis les cases `from` jusqu'à chaque case qu'on peut rejoindre à pied (clé « x,y » → pas). */
function walkingDistances(map, tiles, from) {
  const distances = new Map()
  const queue = []
  for (const cell of from) {
    const key = toKey(cell.x, cell.y)
    if (!distances.has(key) && mapIsWalkable(map, cell.x, cell.y, tiles)) {
      distances.set(key, 0)
      queue.push(cell)
    }
  }
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head]
    const steps = distances.get(toKey(cell.x, cell.y)) + 1
    for (const [nx, ny] of mapNeighbors(cell.x, cell.y)) {
      const key = toKey(nx, ny)
      if (distances.has(key) || !mapIsWalkable(map, nx, ny, tiles)) {
        continue
      }
      distances.set(key, steps)
      queue.push({ x: nx, y: ny })
    }
  }
  return distances
}

/**
 * Case de départ d'un nouveau venu. Seul sur la carte, il prend le départ de la carte.
 * Sinon les joueurs ne commencent pas côte à côte : il reçoit la case la plus éloignée (en pas)
 * des personnages déjà là, parmi celles qu'on rejoint à pied depuis le départ, hors portails,
 * pièges, coffres, PNJ, et à distance des ennemis. Aucun tirage au sort : même carte, même case.
 * « À pied » : obstacles tels qu'ils sont (voir arrivalTiles) — on n'arrive jamais au-delà d'un passage
 * clé, d'un pont, d'une galerie encore fermés, ni dans ce qu'enferme une zone.
 * Provisoire, en attendant des points de départ dessinés carte par carte.
 * `me` : celui qu'on place, s'il est déjà dans la campagne — il ne compte pas parmi « les autres ».
 */
function startCellFor(run, mapId, me = null) {
  const map = currentMapById(mapId)
  const mapState = ensureMapState(run, mapId)
  const start = mapState.start ?? map.start
  const others = playersOnMap(run, mapId).filter((player) => player !== me && player.position)
  if (!others.length) {
    return { ...start }
  }

  const taken = new Set()
  const take = (cell) => {
    if (cell) {
      taken.add(toKey(cell.x, cell.y))
    }
  }
  for (const player of others) {
    take(player.position)
  }
  for (const enemy of mapState.enemies.filter((entry) => entry.alive)) {
    take(enemy)
    // une case voisine d'un ennemi déclencherait un combat au premier pas
    for (const [nx, ny] of mapNeighbors(enemy.x, enemy.y)) {
      take({ x: nx, y: ny })
    }
  }
  for (const list of [mapState.npcs, mapState.chests, mapState.resources, mapState.obstacles ?? [], mapState.traps, leversOf(map, mapState), coopCells(mapState)]) {
    for (const entity of list ?? []) {
      take(entity)
    }
  }
  for (const portal of [mapState.exit, mapState.secretPortal, mapState.backPortal, mapState.campPortal]) {
    take(portal)
  }

  const plan = arrivalTiles(mapState)
  const reachable = walkingDistances(map, plan, [start])
  let fromOthers = walkingDistances(map, plan, others.map((player) => player.position))
  // (les autres sont tous hors de portée — dans une réserve, derrière une herse retombée : on mesure
  // alors passage clé ouvert ; s'ils restent hors de portée, toutes les cases se valent)
  if (![...reachable.keys()].some((key) => fromOthers.has(key))) {
    fromOthers = walkingDistances(map, openedTiles(mapState), others.map((player) => player.position))
  }
  let best = null
  let bestDistance = -1
  for (const key of reachable.keys()) {
    const distance = fromOthers.get(key) ?? 0
    if (!taken.has(key) && distance > bestDistance) {
      best = key
      bestDistance = distance
    }
  }
  if (!best) {
    // tout est pris de ce côté-ci : la case libre la plus proche du départ, à pied (jamais au-delà d'un obstacle)
    return freeCellNear(run, mapId, start)
  }
  const [x, y] = best.split(',').map(Number)
  return { x, y }
}

/**
 * La case libre la plus proche de `origin`, en pas, pour y poser le corps d'un joueur à terre qui
 * arrive : ni mur, ni portail, ni PNJ, coffre, ressource, piège ou levier, ni autre joueur (debout ou
 * à terre), ni monstre. De préférence pas au contact d'un monstre.
 */
function freeCellNear(run, mapId, origin) {
  const map = mapOf(run, mapId)
  const mapState = ensureMapState(run, mapId)
  const taken = new Set()
  const wary = new Set()
  const take = (cell) => {
    if (cell) {
      taken.add(toKey(cell.x, cell.y))
    }
  }
  for (const player of playerList(run)) {
    if (!player.away && player.mapId === mapId && player.position) {
      take(player.position)
    }
  }
  for (const enemy of mapState.enemies.filter((entry) => entry.alive)) {
    take(enemy)
    for (const [nx, ny] of mapNeighbors(enemy.x, enemy.y)) {
      wary.add(toKey(nx, ny))
    }
  }
  for (const list of [mapState.npcs, mapState.chests, mapState.resources, mapState.obstacles ?? [], mapState.traps, leversOf(map, mapState), coopCells(mapState)]) {
    for (const entity of list ?? []) {
      take(entity)
    }
  }
  for (const portal of [mapState.exit, mapState.secretPortal, mapState.backPortal, mapState.campPortal]) {
    take(portal)
  }
  // la plus proche ; une case à l'écart des monstres lui est préférée si elle n'est qu'à deux pas de plus
  let nearest = null
  let chosen = null
  for (const [key, distance] of walkingDistances(map, arrivalTiles(mapState), [origin])) {
    if (distance < 1 || taken.has(key)) {
      continue
    }
    nearest ??= { key, distance }
    if (distance > nearest.distance + 2) {
      break
    }
    if (!wary.has(key)) {
      chosen = key
      break
    }
  }
  chosen ??= nearest?.key ?? null
  if (!chosen) {
    return { x: origin.x, y: origin.y }
  }
  const [x, y] = chosen.split(',').map(Number)
  return { x, y }
}

/**
 * Amène `me` sur la carte où se trouve `leader` : c'est l'arrivée dans une partie (voir
 * setPlayerPresence et addPlayer) ; rien ne lie ensuite les deux joueurs. Il n'arrive pas à côté du
 * meneur mais à l'autre bout de la carte, sur la case la plus éloignée des joueurs déjà là (voir
 * startCellFor) : chacun explore de son côté avant de se retrouver. Seul un joueur à terre est posé
 * tout près du meneur, pour pouvoir être relevé. Faux si la carte du meneur est inconnue.
 */
/**
 * `me` arrive dans une zone cachée : elle est notée parmi ses découvertes, par tous les chemins
 * (portail, détour par le campement, arrivée auprès d'un allié). S'il s'y cache un autel lunaire, il
 * le sent en entrant : c'est ce que demande la quête de Tomas.
 */
function noteHiddenArrival(run, me, map) {
  if (!map?.isSecret && !map?.isSecretRoom) {
    return
  }
  me.discoveredSecretRooms ??= []
  for (const discoveredId of [map.id, map.originTemplateId].filter(Boolean)) {
    if (!me.discoveredSecretRooms.includes(discoveredId)) {
      me.discoveredSecretRooms.push(discoveredId)
    }
  }
  const shrine = (run.world.maps?.[map.id]?.npcs ?? []).some((npc) => npc.role === 'shrine')
  if (shrine && !me.shrineFound) {
    me.shrineFound = true
    const line = 'Une lueur argentée filtre entre les pierres : un autel lunaire se cache ici.'
    // un nouveau venu n'est pas encore inscrit dans la campagne : la ligne va droit dans son journal
    if (run.players?.[me.id] === me) appendLog(run, me.id, line)
    else (me.eventLog ??= []).unshift(`[${timestamp()}] ${line}`)
  }
}

/** `me` arrive sur une carte que deux boss gardent : son journal le dit (une ligne, à chaque arrivée). */
function noteBossesOnArrival(run, me, mapId) {
  // (pas deux fois de suite : le second boss vient peut-être d'arriver avec lui, voir addTwinBoss)
  if (bossesAlive(run.world.maps?.[mapId]).length < 2 || (me.eventLog ?? []).slice(0, ARRIVAL_MEMORY).some((entry) => entry.endsWith(TWIN_BOSS_LINE))) {
    return
  }
  if (run.players?.[me.id] === me) writeLog(run, me.id, TWIN_BOSS_LINE)
  else (me.eventLog ??= []).unshift(`[${timestamp()}] ${TWIN_BOSS_LINE}`)
}

/** Ce que lit dans son journal celui qui arrive sur une carte où brûle une forge runique. */
const RUNIC_FORGE_LINE = 'Une forge runique brûle quelque part dans cette zone : on y reforge les éclats.'

/** Ce qu'on apprend en arrivant sur une carte : sa forge runique, ses deux boss. `me` peut ne pas être encore inscrit. */
function noteArrivalNews(run, me, mapId) {
  const forge = (run.world.maps?.[mapId]?.npcs ?? []).some((npc) => npc.role === 'runic_forge')
  if (forge && !(me.eventLog ?? []).slice(0, ARRIVAL_MEMORY).some((entry) => entry.endsWith(RUNIC_FORGE_LINE))) {
    if (run.players?.[me.id] === me) writeLog(run, me.id, RUNIC_FORGE_LINE)
    else (me.eventLog ??= []).unshift(`[${timestamp()}] ${RUNIC_FORGE_LINE}`)
  }
  // les modificateurs de l'étage : une ligne chacun, pas deux fois de suite
  for (const modifier of floorModifiersOf(run, mapId)) {
    const line = `Étage — ${modifier.name} : ${modifier.text}`
    if ((me.eventLog ?? []).slice(0, ARRIVAL_MEMORY).some((entry) => entry.endsWith(line))) continue
    if (run.players?.[me.id] === me) writeLog(run, me.id, line)
    else (me.eventLog ??= []).unshift(`[${timestamp()}] ${line}`)
  }
  // l'événement facultatif de l'étage, tant qu'il est en cours
  const event = floorEventOf(run, mapId)
  if (event?.status === 'active') {
    const line = `Événement — ${event.name} : ${event.text}`
    if (!(me.eventLog ?? []).slice(0, ARRIVAL_MEMORY).some((entry) => entry.endsWith(line))) {
      if (run.players?.[me.id] === me) writeLog(run, me.id, line)
      else (me.eventLog ??= []).unshift(`[${timestamp()}] ${line}`)
    }
  }
  // le défi à plusieurs de la carte, tant que son coffre attend
  const coopLine = coopArrivalLine(run, mapId)
  if (coopLine && !(me.eventLog ?? []).slice(0, ARRIVAL_MEMORY).some((entry) => entry.endsWith(coopLine))) {
    if (run.players?.[me.id] === me) writeLog(run, me.id, coopLine)
    else (me.eventLog ??= []).unshift(`[${timestamp()}] ${coopLine}`)
  }
  noteBossesOnArrival(run, me, mapId)
}

function bringToMapOf(run, me, leader) {
  const mapId = leader.mapId
  const map = mapOf(run, mapId)
  if (!map) {
    return false
  }
  const mapState = ensureMapState(run, mapId)
  const hidden = Boolean(map.isSecret || map.isSecretRoom)
  if (me.mapId !== mapId) leaveMapEffects(me)
  me.mapId = mapId
  arriveOnFloor(run, me, mapId)
  me.mapIndex = leader.mapIndex ?? me.mapIndex ?? 0
  // dans une zone secrète, le portail de retour ramène là d'où vient le meneur
  me.returnMapId = hidden ? (leader.returnMapId ?? null) : null
  me.hubReturnMapId = null
  me.phase = 'exploring'
  // un joueur de plus sur cette carte : elle gagne sa partie avant qu'on l'y pose (il peut y commencer)
  growMapForParty(run, mapId, { extra: run.players?.[me.id] === me ? 0 : 1 })
  me.position = me.dead ? freeCellNear(run, mapId, leader.position ?? mapState.start) : startCellFor(run, mapId, me)
  noteHiddenArrival(run, me, map)
  noteArrivalNews(run, me, mapId)
  return true
}

/**
 * Ajoute un personnage à la campagne. Renvoie sa fiche (son `id` sert ensuite à toutes les fonctions
 * du moteur), ou null si la campagne est complète. Il commence sur la première carte, loin des
 * autres ; avec `join` (l'identifiant d'un joueur, l'hôte), il commence sur la carte de ce joueur,
 * où qu'il soit dans la campagne, loin des autres là aussi.
 * Avec `sheet` (voir characterSheet), ce n'est pas un personnage neuf : le joueur arrive avec le sien —
 * son niveau, son or, son sac, son équipement. La fiche vient d'un autre appareil : elle est vérifiée
 * (null si elle ne tient pas debout) et nettoyée avant d'entrer dans la campagne.
 */
export function addPlayer(run, { name, classId, device = null, join = null, sheet = null }) {
  if (run.playerOrder.length >= MAX_PLAYERS) {
    return null
  }
  if (sheet) {
    if (sheetProblems(sheet).length) {
      return null
    }
    name = sheet.name.trim().slice(0, 24)
    classId = sheet.classId
  }
  run.playerSeq = (run.playerSeq ?? 0) + 1
  const id = `p${run.playerSeq}`
  const character = createCharacter(id, { name, classId }, run.metadata.difficulty)
  if (sheet) {
    applySheet(character, sheet)
  }
  if (device) {
    character.device = String(device)
  }
  const mapId = MAP_ORDER[0]
  if (run.playerOrder.length === 1) {
    // La campagne devient une campagne à plusieurs : ses cartes déjà visitées reçoivent leur
    // deuxième partie, et le nouveau venu peut y commencer, loin des autres.
    for (const visited of Object.keys(run.world.maps ?? {})) {
      const widened = widenMapState(run, visited)
      if (widened) scatterNpcs(run, visited, 1)
      addTwinBoss(run, visited)
      if (widened) {
        addCoopChallenge(run, visited)
        addSnares(run, visited)
      }
    }
  }
  character.mapId = mapId
  character.mapIndex = 0
  const leader = join ? run.players[join] : null
  if (!leader || !bringToMapOf(run, character, leader)) {
    // un joueur de plus : la carte où il commence gagne sa partie avant qu'on l'y pose
    ensureMapState(run, mapId)
    growMapForParty(run, mapId, { extra: 1 })
    character.position = startCellFor(run, mapId)
  }
  run.players[id] = character
  run.playerOrder.push(id)
  noteArrival(run, character.mapId)
  if (run.playerOrder.length === 2) {
    // à plusieurs, les énigmes des cartes habitées sont tirées ici, chez l'hôte (voir chooseRiddlesOnMap)
    for (const player of playerList(run)) {
      chooseRiddlesOnMap(run, player.mapId)
    }
  }

  revealAround(run, character.mapId, character.position.x, character.position.y, 2)
  syncVitals(run, id, true)
  const selectedClass = classById(character.classId)
  const innate = selectedClass.innatePassive ? ` Passif de classe: ${selectedClass.innatePassive.name}.` : ''
  appendLog(
    run,
    id,
    sheet
      ? `${character.name} rejoint la campagne avec son personnage : ${selectedClass.name}, niveau ${character.level}.${innate}`
      : `Debut de campagne: ${character.name}, classe ${selectedClass.name}, mode ${run.metadata.difficultyLabel}.${innate}`,
  )
  return character
}

/** Nouvelle campagne avec son premier personnage (le solo est un groupe de un). */
/**
 * Une campagne neuve. `camp` : 'built' pour un campement dont tous les bâtiments sont déjà ouverts
 * (essais, outils de test) ; sinon il n'y a que la tente, et les artisans sont à ramener.
 */
export function createRun({ name, classId, difficulty, camp = 'bare' }) {
  const firstMapId = MAP_ORDER[0]
  const firstCamp = createCamp()
  if (camp === 'built') {
    for (const id of BUILDING_IDS) firstCamp.buildings[id].level = Math.max(1, firstCamp.buildings[id].level)
  }
  const run = {
    saveVersion: SAVE_VERSION,
    metadata: {
      createdAt: new Date().toISOString(),
      difficulty,
      difficultyLabel: difficultyFor({ metadata: { difficulty } }).label,
      lore: 'Le serment des Cartographes perdu.',
    },
    players: {},
    playerOrder: [],
    playerSeq: 0,
    // Commun à tous les personnages.
    world: {
      maps: { [firstMapId]: createMapState(firstMapId, undefined, { artisans: artisansToFind(firstCamp) }) },
      camp: firstCamp,
      shopStock: createShopStock(),
      spawnCounters: { sinceSocketer: 0, sinceIdentifier: 0 },
      generatedMaps: {},
    },
    combats: [],
    combatSeq: 0,
    clock: createClock(),
    // la discussion du groupe (voir sendChat) : jamais enregistrée
    chat: [],
    chatSeq: 0,
    gameOver: false,
    hardcoreDeath: false,
    victory: false,
  }
  addPlayer(run, { name, classId })
  return run
}

function ensureMapState(run, mapId) {
  run.world.maps ??= {}
  if (!run.world.maps[mapId]) {
    run.world.spawnCounters ??= { sinceSocketer: 0, sinceIdentifier: 0 }
    // un autel n'a de raison d'être que si quelqu'un peut encore y recevoir sa bénédiction
    const shrineWanted = Object.values(run.players ?? {}).some((player) => !player.lunarBlessingReceived)
    run.world.maps[mapId] = createMapState(mapId, run.world.spawnCounters, { shrineWanted, artisans: artisansToFind(run.world.camp), several: isGroupCampaign(run) })
    // à plusieurs, la carte naît avec une partie par joueur présent, PNJ répartis entre elles
    growMapForParty(run, mapId, { fresh: true })
  }
  return run.world.maps[mapId]
}

function ensurePlayerState(player) {
  player.materials ??= createMaterialBag()
  for (const key of Object.keys(MATERIAL_LABELS)) {
    if (MATERIALS_ON_DEMAND.has(key)) continue
    player.materials[key] ??= 0
  }
  // parties d'avant la ceinture d'outils : pioche et hache de fortune, comme un personnage neuf
  player.tools = soundTools(player.tools)
  player.inventory ??= []
  player.equipment ??= { weapon: null, armor: null, trinket: null }
  player.unlockedPassives ??= []
  player.passivePoints ??= 0
  player.passiveResetsUsed ??= 0
  player.deaths ??= 0
  player.nextXp ??= xpForLevel(player.level || 1)
  player.preparedBuffs ??= []
  // Migration : l'idole de renaissance était un simple booléen, elle devient un
  // objet cumulable (player.materials.revive_charm).
  if (player.hasRevive) {
    player.materials ??= {}
    player.materials.revive_charm = (player.materials.revive_charm ?? 0) + 1
  }
  delete player.hasRevive
  player.quests ??= { active: [], completed: [], killCounts: {} }
  player.quests.active ??= []
  player.quests.completed ??= []
  player.quests.killCounts ??= {}
  player.quests.perfectForges ??= 0
  player.quests.baselines ??= {}
  player.discoveredSecretRooms ??= []
  player.shrineBlessing ??= {}
  player.lunarBlessingReceived ??= false
  // Avant, l'autel se tenait toujours dans le Sanctuaire Lunaire : y être entré, c'était l'avoir trouvé.
  player.shrineFound ??= Boolean(player.lunarBlessingReceived || player.discoveredSecretRooms.includes('lunar_shrine'))
  // Migration : les objets créés avant l'introduction du système de qualité n'ont pas
  // de champ `quality` — on leur attribue "bonne facture" par défaut (ni le pire, ni
  // le meilleur), sans retoucher leurs stats déjà attribuées.
  const allEquipment = [
    ...player.inventory.filter((i) => i.kind === 'equipment'),
    ...Object.values(player.equipment).filter(Boolean),
  ]
  for (const item of allEquipment) {
    item.quality ??= 'good'
  }
  // Migration : les armes d'avant les armes par classe (mêlée, bâton, arc) reçoivent leur type
  // actuel. Une arme que la classe ne manie plus reste portée tant qu'on ne l'enlève pas.
  for (const item of [...allEquipment, ...(player.pendingLootModal?.items ?? [])]) {
    migrateGear(item, ENEMY_TEMPLATES)
  }
}

function ensureShopStockState(run) {
  run.world.shopStock ??= {}
  for (const item of CONSUMABLES_SHOP) {
    if ((item.stock ?? 0) <= 0) {
      continue
    }
    if (run.world.shopStock[item.id] == null) {
      run.world.shopStock[item.id] = item.stock
    }
  }
}

/** Sauvegarde d'avant le coop (un seul héros dans run.player) → plusieurs personnages. Modifie `run`. */
function migrateLegacySnapshot(run) {
  const world = run.world
  const id = 'p1'
  run.players = {
    [id]: {
      id,
      ...(run.player ?? {}),
      mapId: world.currentMapId,
      mapIndex: world.currentMapIndex,
      returnMapId: world.returnMapId,
      hubReturnMapId: run.hubReturnMapId,
      position: world.playerPosition,
      phase: run.phase,
      pendingLootModal: run.pendingLootModal,
      levelUpModal: run.levelUpModal,
      eventLog: run.eventLog,
    },
  }
  run.playerOrder = [id]
  run.playerSeq = 1
  run.combats = run.combat ? [{ ...run.combat, id: 'c1', participants: [id] }] : []
  run.combatSeq = run.combats.length
  for (const key of ['player', 'combat', 'phase', 'pendingLootModal', 'levelUpModal', 'eventLog', 'hubReturnMapId']) {
    delete run[key]
  }
  for (const key of ['currentMapId', 'currentMapIndex', 'returnMapId', 'playerPosition']) {
    delete world[key]
  }
}

/** Les cartes écrites dans le jeu : une sauvegarde ne peut pas les redéfinir. */
const STATIC_MAP_IDS = new Set(Object.keys(MAPS))
/** La forme des identifiants que le jeu donne aux cartes qu'il génère (salles et donjons secrets). */
const GENERATED_MAP_ID = /^(?:secret_(?:room|dungeon)|hell_hall)_gen_[a-z0-9_]{1,80}$/

/**
 * Inscrit au registre des cartes celles que la campagne a générées. Une sauvegarde peut venir
 * d'un fichier reçu : seules les cartes générées y entrent — jamais une carte du jeu, ni une
 * clé qui toucherait au registre lui-même (__proto__). Le reste est écarté de la campagne.
 */
function registerGeneratedMaps(run) {
  const kept = {}
  for (const [mapId, map] of Object.entries(run.world.generatedMaps ?? {})) {
    if (STATIC_MAP_IDS.has(mapId) || !GENERATED_MAP_ID.test(mapId)) continue
    if (!map || typeof map !== 'object' || map.id !== mapId) continue
    MAPS[mapId] = map
    kept[mapId] = map
  }
  run.world.generatedMaps = kept
}

/**
 * Chez un invité : inscrit au registre les cartes que la campagne de l'hôte a générées (salles et
 * donjons secrets), reçues avec elle ou après coup. Sans cela leur identifiant ne désigne aucune
 * carte sur cet appareil. Mêmes garde-fous que pour une sauvegarde, et la campagne n'est pas
 * modifiée. Renvoie le nombre de cartes nouvellement connues.
 */
export function adoptGeneratedMaps(run) {
  let adopted = 0
  for (const [mapId, map] of Object.entries(run?.world?.generatedMaps ?? {})) {
    if (STATIC_MAP_IDS.has(mapId) || !GENERATED_MAP_ID.test(mapId)) continue
    if (!map || typeof map !== 'object' || map.id !== mapId) continue
    if (MAPS[mapId] !== map) {
      MAPS[mapId] = map
      adopted += 1
    }
  }
  return adopted
}

/**
 * Remet en état une sauvegarde : complète les champs apparus depuis qu'elle a été écrite et
 * convertit l'ancien format à un seul héros. Renvoie null si elle vient d'une version plus
 * récente du jeu.
 */
export function hydrateRun(rawSnapshot) {
  if (!rawSnapshot) {
    return null
  }
  if ((rawSnapshot.saveVersion ?? 1) > SAVE_VERSION) {
    return null
  }

  const run = deepClone(rawSnapshot)
  run.metadata ??= {}
  run.world ??= {}
  if (!run.players) {
    migrateLegacySnapshot(run)
  }
  run.saveVersion = SAVE_VERSION
  run.playerOrder ??= Object.keys(run.players)
  run.playerSeq ??= run.playerOrder.length
  run.combats ??= []
  run.combatSeq ??= run.combats.length
  // Réinjecte les maps procédurales générées lors de parties précédentes dans le
  // registre global MAPS (celui-ci n'est pas sérialisé — seule sa définition l'est).
  registerGeneratedMaps(run)
  run.world.shopStock ??= createShopStock()
  run.world.spawnCounters ??= { sinceSocketer: 0, sinceIdentifier: 0 }
  // le campement : celui de la sauvegarde, ou, pour une campagne d'avant les bâtiments, ceux qu'elle a déjà mérités
  const oldChest = run.world.camp?.buildings?.storage
  run.world.camp = run.world.camp ? soundCamp(run.world.camp) : campFromProgress(run)
  for (const item of run.world.camp.storage) migrateGear(item, ENEMY_TEMPLATES)
  refundOldChest(run, oldChest)
  callArtisansHome(run)
  run.gameOver ??= false
  run.hardcoreDeath ??= false
  run.victory ??= false

  for (const player of playerList(run)) {
    player.eventLog ??= []
    player.levelUpModal ??= null
    player.mapId ??= MAP_ORDER[0]
    player.position ??= { ...MAPS[player.mapId].start }
    player.returnMapId ??= null
    player.pendingLootModal ??= null
    player.phase ??= 'exploring'
    player.hubReturnMapId ??= null
    // les avis d'une séance précédente n'ont plus à s'afficher
    delete player.notices
    player.mapIndex ??= MAP_ORDER.indexOf(player.mapId)
    player.away ??= false
    if (player.snared && typeof player.snared.trapId !== 'string') delete player.snared
    if (player.pendingReforge && !soundPendingReforge(player.pendingReforge)) delete player.pendingReforge
    ensurePlayerState(player)
  }
  seatStrandedArtisans(run)
  for (const combat of run.combats) {
    combat.mapId ??= playerOf(run, combat.participants[0]).mapId
  }
  // un départ en groupe ne survit pas à un rechargement
  delete run.travel
  ensureShopStockState(run)

  // N'hydrate que les maps déjà existantes dans la sauvegarde (pas de création lazily pour les maps non encore atteintes)
  for (const mapId of Object.keys(run.world.maps ?? {})) {
    const map = MAPS[mapId]
    if (!map) continue
    const state = run.world.maps[mapId]
    state.tiles ??= [...map.tiles]
    // Carte en plusieurs parties (deux à quatre) : la largeur enregistrée ne vaut que si les cases la confirment.
    if (state.width != null) {
      const rows = Array.isArray(state.tiles) ? state.tiles : []
      const parts = state.width / map.width
      const sound = Number.isInteger(parts) && parts >= 2 && parts <= MAX_PLAYERS && rows.length === map.height && rows.every((row) => typeof row === 'string' && row.length === state.width)
      if (!sound) {
        delete state.width
      }
    }
    state.start ??= { ...map.start }
    if (state.exit == null) {
      state.exit = map.exit != null ? { ...map.exit } : null
    }
    state.secretPortal ??= map.secretPortal ? { ...map.secretPortal } : null
    // (les étages du parcours n'ont plus de portail vers l'étage précédent : celui d'une ancienne partie
    // disparaît — sur un étage sans sortie, il devient un portail du campement, au même endroit)
    state.campPortal ??= null
    if (defaultBackPortalForMap(mapId, map)) state.backPortal ??= { ...defaultBackPortalForMap(mapId, map) }
    else {
      if (state.backPortal && campOnlyWayOut(mapId, map)) state.campPortal ??= { x: state.backPortal.x, y: state.backPortal.y }
      state.backPortal = null
    }
    state.traps ??= []
    // Les anciens étages restent intacts. Une salve illisible ne doit ni bloquer
    // le rendu ni rejouer ses dégâts lors de l’import d’une partie.
    state.traps = state.traps.filter(trap => trap?.type !== 'arrow' || validArrowTrap(trap))
    if (state.exit && map.exit) {
      state.exit.targetMapId = map.exit.targetMapId
    }
    if (state.secretPortal && map.secretPortal && !state.secretPortalRevealed) {
      // Ne resynchronise sur la cible statique que tant que le portail n'a pas
      // déjà été révélé — une fois révélé, sa cible est une map générée à la volée
      // (voir generateProceduralSecretDungeon) qu'il ne faut pas écraser au reload.
      state.secretPortal.targetMapId = map.secretPortal.targetMapId
    }
    if (state.backPortal) {
      state.backPortal.targetMapId = (defaultBackPortalForMap(mapId, map) ?? state.backPortal).targetMapId
    }
    for (const bag of Array.isArray(state.lootBags) ? state.lootBags : []) {
      for (const item of Array.isArray(bag?.items) ? bag.items : []) migrateGear(item, ENEMY_TEMPLATES)
    }
    state.npcs ??= (map.npcs ?? []).map((npc) => ({ ...npc }))
    // il n'y a plus de forgeron sur les cartes (tout se forge au campement) : ceux d'une ancienne
    // partie quittent les étages qu'elle avait déjà créés
    state.npcs = state.npcs.filter((npc) => npc?.role !== 'craft')
    for (const npc of state.npcs) {
      // l'étal d'un marchand ambulant déjà rencontré
      for (const item of Array.isArray(npc?.stock) ? npc.stock : []) migrateGear(item, ENEMY_TEMPLATES)
      if (npc && typeof npc === 'object') migrateNpcMarks(npc, run.playerOrder)
    }
    state.discovered ??= []
    state.resources ??= []
    for (const resource of state.resources) {
      if (!resource || typeof resource !== 'object') continue
      // une récolte en cours ne survit pas au chargement : on s'y remet. Ce qui est déjà fait reste fait.
      delete resource.workers
      const progress = Number(resource.progress)
      if (progress > 0 && progress < 1) resource.progress = progress
      else delete resource.progress
    }
    state.chests ??= []
    state.enemies ??= []
    state.solvedRiddles = migrateRiddleKeys(state.solvedRiddles, run.playerOrder)
    state.failedRiddles = migrateRiddleKeys(state.failedRiddles, run.playerOrder)
    state.selectedRiddles ??= {}
    state.bossDefeated ??= false
    state.secretPortalRevealed ??= false
    state.noSpawnZones ??= []
    state.leverSequenceProgress ??= []
    // étages d'avant les modificateurs : aucun, et pas de cache secrète
    state.modifiers = Array.isArray(state.modifiers) ? state.modifiers.filter((id) => FLOOR_MODIFIERS[id]) : []
    state.cacheLevers = Array.isArray(state.cacheLevers) ? state.cacheLevers : []
    // la brume qui se referme : une zone claire abîmée est refaite ; un étage qui portait l'ancienne
    // « brume épaisse » reçoit la sienne, autour de son boss (sans boss en vie, plus de brume)
    if (state.storm && !['cx', 'cy', 'start', 'radius', 'steps'].every((field) => Number.isFinite(state.storm[field]))) delete state.storm
    if (state.modifiers.includes('thick_mist') && !state.storm) {
      const boss = state.enemies.find((enemy) => enemy?.isBoss && enemy.alive)
      if (boss) state.storm = createStorm(state.tiles, boss)
      else state.modifiers = state.modifiers.filter((id) => id !== 'thick_mist')
    }
    if (!state.modifiers.includes('thick_mist')) delete state.storm
    if (state.assembled !== undefined && !(Array.isArray(state.assembled) && state.assembled.every((id) => typeof id === 'string'))) delete state.assembled
    state.event = state.event && FLOOR_EVENTS[state.event.kind] ? state.event : null
    // étages d'avant les bombes : ni fissure ni tonneau ; ce qui est abîmé est écarté (une fissure
    // « debout » doit tenir sur un mur, une charge sur une case de la carte)
    const onMap = (entry) => entry && typeof entry.id === 'string' && Number.isInteger(entry.x) && Number.isInteger(entry.y) && typeof state.tiles?.[entry.y]?.[entry.x] === 'string'
    state.cracks = (Array.isArray(state.cracks) ? state.cracks : []).filter((crack) => onMap(crack) && (crack.broken || state.tiles[crack.y][crack.x] === '#'))
    state.barrels = (Array.isArray(state.barrels) ? state.barrels : []).filter(onMap)
    state.bombs = (Array.isArray(state.bombs) ? state.bombs : []).filter((bomb) => onMap(bomb) && Number.isFinite(bomb.fuse))
    // étages d'avant les murs à la bombe : aucun mur abattu ; la salle du boss se retrouve autour de
    // chaque boss, là où il est (toute la carte s'il ne quitte pas sa place)
    const inGrid = (x, y) => Number.isInteger(x) && Number.isInteger(y) && typeof state.tiles?.[y]?.[x] === 'string'
    state.brokenWalls = (Array.isArray(state.brokenWalls) ? state.brokenWalls : []).filter((cell) => Array.isArray(cell) && inGrid(cell[0], cell[1]) && state.tiles[cell[1]][cell[0]] !== '#')
    if (!Array.isArray(state.bossRooms)) {
      const wide = { ...(map ?? {}), width: String(state.tiles?.[0] ?? '').length, height: state.tiles?.length ?? 0 }
      state.bossRooms = state.enemies.filter((enemy) => enemy?.isBoss && inGrid(enemy.x, enemy.y)).map((boss) => bossRoomAround(wide, boss, { whole: Boolean(map?.boss?.fixed) || Boolean(map?.isHell) }))
    } else {
      state.bossRooms = state.bossRooms.filter((room) => room && ['x', 'y', 'width', 'height'].every((field) => Number.isInteger(room[field])))
    }
    // étages d'avant les obstacles : aucun ; ce qui est abîmé est écarté
    state.obstacles = (Array.isArray(state.obstacles) ? state.obstacles : []).filter((obstacle) => onMap(obstacle) && OBSTACLES[obstacle.kind])
    state.obstacleLevers = (Array.isArray(state.obstacleLevers) ? state.obstacleLevers : []).filter((lever) => onMap(lever) && typeof lever.opens === 'string')
    for (const lever of state.obstacleLevers) {
      state.levers ??= {}
      state.levers[lever.id] = Boolean(state.levers[lever.id])
    }
    // étages d'avant les blocs : aucun ; une énigme abîmée est retirée avec ses blocs, qui redeviennent du sol
    const cellOf = (pair) => Array.isArray(pair) && Number.isInteger(pair[0]) && Number.isInteger(pair[1]) && typeof state.tiles?.[pair[1]]?.[pair[0]] === 'string'
    state.puzzles = (Array.isArray(state.puzzles) ? state.puzzles : []).filter((puzzle) => puzzle && typeof puzzle.id === 'string' &&
      Array.isArray(puzzle.area) && puzzle.area.every(cellOf) && (puzzle.rune == null || cellOf(puzzle.rune)))
    const lame = new Set()
    for (const puzzle of state.puzzles) {
      const plates = Array.isArray(puzzle.plates) ? puzzle.plates : []
      puzzle.plates = plates.filter((id) => state.obstacles.some((entry) => entry.id === id && entry.kind === 'plate'))
      puzzle.opens = (Array.isArray(puzzle.opens) ? puzzle.opens : []).filter((id) => state.obstacles.some((entry) => entry.id === id))
      puzzle.chests = (Array.isArray(puzzle.chests) ? puzzle.chests : []).filter(cellOf)
      puzzle.solved = Boolean(puzzle.solved)
      // (une plaque perdue : l'énigme ne se gagnerait plus)
      if (!puzzle.plates.length || puzzle.plates.length !== plates.length) lame.add(puzzle.id)
    }
    if (lame.size) {
      state.puzzles = state.puzzles.filter((puzzle) => !lame.has(puzzle.id))
      state.obstacles = state.obstacles.filter((entry) => !(entry.kind === 'plate' && lame.has(entry.puzzle)))
    }
    const blocks = Array.isArray(state.blocks) ? state.blocks : []
    state.blocks = []
    for (const block of blocks) {
      const sound = block && typeof block.id === 'string' && onMap(block) && cellOf(block.home) && state.puzzles.some((puzzle) => puzzle.id === block.puzzle) &&
        !state.blocks.some((other) => other.x === block.x && other.y === block.y)
      if (sound) {
        block.kind = BLOCK_KINDS[block.kind] ? block.kind : 'stone'
        setTile(state.tiles, block.x, block.y, OBSTACLE_TILE)
        state.blocks.push(block)
      } else if (block && onMap(block) && state.tiles[block.y][block.x] === OBSTACLE_TILE && !state.obstacles.some((entry) => entry.x === block.x && entry.y === block.y) && !(state.resources ?? []).some((entry) => entry.x === block.x && entry.y === block.y)) {
        setTile(state.tiles, block.x, block.y, '.')
      }
    }
    // (les explosions et les effets passés ne se rejouent pas au chargement)
    state.fx = []
    state.fxSeq = Number.isInteger(state.fxSeq) && state.fxSeq > 0 ? state.fxSeq : 0
    state.blasts = []
    state.blastSeq = Number.isInteger(state.blastSeq) && state.blastSeq > 0 ? state.blastSeq : 0
    // le défi à plusieurs : gardé s'il tient debout ; sinon sa herse ne doit pas rester fermée sur rien
    const coop = state.coop
    const cellOk = (cell) => Number.isInteger(cell?.x) && Number.isInteger(cell?.y) && typeof state.tiles?.[cell.y]?.[cell.x] === 'string'
    const sound = Boolean(coop) && Boolean(COOP_CHALLENGES[coop.kind]) && cellOk(coop.gate) && cellOk(coop.vault) &&
      (coop.kind !== 'plate' || cellOk(coop.plate)) &&
      (coop.kind !== 'levers' || (Array.isArray(coop.levers) && coop.levers.length === 2 && coop.levers.every((lever) => typeof lever?.id === 'string' && cellOk(lever))))
    if (sound) {
      coop.status = coop.status === 'done' ? 'done' : 'active'
      coop.open = state.tiles[coop.gate.y][coop.gate.x] !== GATE_TILE
      coop.walls = Array.isArray(coop.walls) ? coop.walls.filter(cellOk) : []
    } else {
      if (coop && cellOk(coop.gate) && state.tiles[coop.gate.y][coop.gate.x] === GATE_TILE) setCoopGate(state, coop, true)
      state.coop = null
    }
  }
  // Les minuteurs ne survivent pas à un chargement : tout repart comme à une arrivée
  // (le marchand ambulant reste encore un moment, un combat en cours est ré-annoncé).
  run.clock = createClock()
  // La discussion non plus : elle n'est pas enregistrée (voir sendChat). Son compteur continue, pour
  // que les écrans encore ouverts chez les invités reconnaissent les nouveaux messages.
  run.chat = []
  run.chatSeq = Number.isInteger(run.chatSeq) && run.chatSeq > 0 ? run.chatSeq : 0
  for (const player of playerList(run)) {
    // S'assure que la carte de chaque personnage est toujours présente
    ensureMapState(run, player.mapId)
    syncVitals(run, player.id, false)
    revealAround(run, player.mapId, player.position.x, player.position.y, 1)
    noteArrival(run, player.mapId)
  }
  for (const combat of run.combats) {
    run.clock.combats[combat.id] = { introUntil: WORLD_TIMING.combatIntro, enemyActsAt: null }
  }
  return run
}

/**
 * Ce qu'il faut pour présenter une campagne dans une liste sans la charger :
 * son nom, ses personnages, où elle en est, depuis combien de temps on y joue.
 */
export function campaignSummary(run) {
  const players = playerList(run)
  const lead = players[0] ?? null
  return {
    title: run.metadata?.name || (lead ? `Campagne de ${lead.name}` : 'Campagne'),
    difficulty: run.metadata?.difficulty ?? 'normal',
    difficultyLabel: difficultyFor(run).label,
    createdAt: run.metadata?.createdAt ?? null,
    playTimeMs: Math.round(run.metadata?.playTimeMs ?? 0),
    players: players.map((player) => ({ id: player.id, name: player.name, classId: player.classId, level: player.level })),
    mapId: lead?.mapId ?? null,
    mapName: lead ? (currentMapById(lead.mapId)?.name ?? null) : null,
    atCamp: lead?.phase === 'hub',
    isTutorial: Boolean(run.metadata?.isTutorial),
    ended: run.victory ? 'victory' : run.hardcoreDeath ? 'hardcore_death' : run.gameOver ? 'retired' : null,
  }
}

/**
 * Ce qui rendrait une campagne injouable. Sert à refuser un fichier importé abîmé ou trafiqué
 * avant qu'il ne remplace quoi que ce soit. Liste vide si tout va bien.
 * À appeler sur une campagne passée par hydrateRun.
 */
export function runProblems(run) {
  if (!run || typeof run !== 'object') {
    return ['campagne vide']
  }
  const problems = []
  if (run.saveVersion !== SAVE_VERSION) problems.push('version de sauvegarde inattendue')
  if (!DIFFICULTY_CONFIG[run.metadata?.difficulty]) problems.push('difficulté inconnue')
  if (!run.world?.maps || typeof run.world.maps !== 'object') problems.push('monde manquant')

  const order = Array.isArray(run.playerOrder) ? run.playerOrder : []
  if (!order.length) problems.push('aucun personnage')
  if (order.length > MAX_PLAYERS) problems.push('trop de personnages')
  if (new Set(order).size !== order.length) problems.push('personnage en double')

  for (const id of order) {
    const player = run.players?.[id]
    if (!player || typeof player !== 'object') {
      problems.push(`personnage ${id} manquant`)
      continue
    }
    if (player.id !== id) problems.push(`personnage ${id} mal étiqueté`)
    if (typeof player.name !== 'string' || !player.name.trim() || player.name.length > 40) problems.push(`nom du personnage ${id} invalide`)
    if (!CLASS_BY_ID[player.classId]) problems.push(`classe inconnue pour ${id}`)
    if (!Number.isFinite(player.level) || player.level < 1) problems.push(`niveau invalide pour ${id}`)
    if (!Number.isFinite(player.hp) || !Number.isFinite(player.gold)) problems.push(`fiche de ${id} incomplète`)
    if (!Array.isArray(player.inventory) || !player.equipment || typeof player.equipment !== 'object') problems.push(`sac de ${id} manquant`)
    if (!Array.isArray(player.eventLog)) problems.push(`journal de ${id} manquant`)
    if (!['exploring', 'hub'].includes(player.phase)) problems.push(`état inconnu pour ${id}`)
    const map = mapOf(run, player.mapId)
    if (!map || !run.world?.maps?.[player.mapId]) {
      problems.push(`carte inconnue pour ${id}`)
      continue
    }
    const { x, y } = player.position ?? {}
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= map.width || y >= map.height) {
      problems.push(`position de ${id} hors de la carte`)
    }
  }

  const fighters = new Set()
  for (const combat of Array.isArray(run.combats) ? run.combats : []) {
    const participants = Array.isArray(combat?.participants) ? combat.participants : []
    if (!combat?.id || !participants.length) {
      problems.push('combat incomplet')
      continue
    }
    for (const pid of participants) {
      if (!run.players?.[pid] || fighters.has(pid)) problems.push(`combat ${combat.id} : participant invalide`)
      fighters.add(pid)
    }
    const enemy = run.world?.maps?.[combat.mapId]?.enemies?.find((entry) => entry.id === combat.enemyRefId)
    if (!enemy || !enemy.alive) problems.push(`combat ${combat.id} : ennemi introuvable`)
  }
  return problems
}

function addBonuses(target, source) {
  for (const [key, value] of Object.entries(source)) {
    target[key] = (target[key] ?? 0) + value
  }
}

function passiveBonuses(run, pid) {
  const me = playerOf(run, pid)
  const selectedClass = classById(me.classId)
  const out = {}
  for (const passiveId of me.unlockedPassives) {
    const passive = selectedClass.passives.find((entry) => entry.id === passiveId)
    if (passive?.bonuses) {
      addBonuses(out, passive.bonuses)
    }
  }
  return out
}

function innateBonuses(run, pid) {
  const me = playerOf(run, pid)
  return classById(me.classId).innatePassive?.bonuses ?? {}
}

function equipmentBonusStats(run, pid) {
  const me = playerOf(run, pid)
  const out = {}
  for (const item of Object.values(me.equipment).filter(Boolean)) {
    if (item.bonusStats) {
      addBonuses(out, item.bonusStats)
    }
    for (const socket of item.sockets ?? []) {
      if (socket?.bonusStats) {
        addBonuses(out, socket.bonusStats)
      }
    }
  }
  return out
}

export function derivedStats(run, pid) {
  const me = playerOf(run, pid)
  const selectedClass = classById(me.classId)
  const level = me.level
  const passives = passiveBonuses(run, pid)
  const innate = innateBonuses(run, pid)
  const gearBonuses = equipmentBonusStats(run, pid)
  const gear = Object.values(me.equipment).filter(Boolean)
  const allBonuses = {}
  addBonuses(allBonuses, passives)
  addBonuses(allBonuses, innate)
  addBonuses(allBonuses, gearBonuses)
  addBonuses(allBonuses, me.shrineBlessing ?? {})

  const equipmentAttack = gear.reduce((sum, item) => sum + (item.attack ?? 0), 0)
  const equipmentDefense = gear.reduce((sum, item) => sum + (item.defense ?? 0), 0)

  const stats = {
    maxHp: selectedClass.baseStats.maxHp + (level - 1) * 11,
    maxMana: selectedClass.baseStats.maxMana + (level - 1) * 8,
    attack: selectedClass.baseStats.attack + Math.floor((level - 1) * 2.2) + equipmentAttack,
    defense: selectedClass.baseStats.defense + Math.floor((level - 1) * 1.5) + equipmentDefense,
    speed: selectedClass.baseStats.speed + Math.floor((level - 1) * 0.35),
    critChance: selectedClass.baseStats.critChance + (level - 1) * 0.004,
    dodgeChance: selectedClass.baseStats.dodgeChance ?? 0.05,
    parryChance: selectedClass.baseStats.parryChance ?? 0.05,
    critDamage: selectedClass.baseStats.critDamage ?? 0.45,
    toppleChance: selectedClass.baseStats.toppleChance ?? 0.06,
    statusChance: 0,
    statusResist: selectedClass.baseStats.statusResist ?? 0.03,
    ap: selectedClass.baseStats.ap,
    damagePercent: 0,
    magicDamagePercent: 0,
    dotPercent: 0,
    manaRegenFlat: 0,
    lifeRegenFlat: 0,
    healingDonePercent: 0,
    healingTakenPercent: 0,
    maxHpPercent: 0,
    maxManaPercent: 0,
    attackPercent: 0,
    defensePercent: 0,
    speedPercent: 0,
    moveSpeedPercent: 0,
    spellPowerPercent: 0,
    lowHpDamagePercent: 0,
    manaCostReductionPercent: 0,
    cooldownReductionPercent: 0,
    damageReductionPercent: 0,
    gatherBonus: 0,
    bossDamagePercent: 0,
    highHpDamagePercent: 0,
    lowHpDefensePercent: 0,
    highManaDamagePercent: 0,
    lifeStealPercent: 0,
    normalAttackCost: COMBAT_NORMAL_ATTACK_COST,
  }

  stats.maxHp += allBonuses.maxHpFlat ?? 0
  stats.maxMana += allBonuses.maxManaFlat ?? 0
  stats.attack += allBonuses.attackFlat ?? 0
  stats.defense += allBonuses.defenseFlat ?? 0
  stats.speed += allBonuses.speedFlat ?? 0
  stats.critChance += allBonuses.critChanceFlat ?? 0
  stats.critDamage += allBonuses.critDamageFlat ?? 0
  stats.dodgeChance += allBonuses.dodgeChanceFlat ?? 0
  stats.parryChance += allBonuses.parryChanceFlat ?? 0
  stats.toppleChance += allBonuses.toppleChanceFlat ?? 0
  stats.toppleChance += allBonuses.statusChanceFlat ?? 0
  stats.statusChance += allBonuses.statusChanceFlat ?? 0
  stats.statusResist += allBonuses.statusResistFlat ?? 0
  stats.ap += allBonuses.apFlat ?? 0
  stats.damagePercent += allBonuses.damagePercent ?? 0
  stats.magicDamagePercent += allBonuses.magicDamagePercent ?? 0
  stats.dotPercent += allBonuses.dotPercent ?? 0
  stats.manaRegenFlat += allBonuses.manaRegenFlat ?? 0
  stats.lifeRegenFlat += allBonuses.lifeRegenFlat ?? 0
  stats.healingDonePercent += allBonuses.healingDonePercent ?? 0
  stats.healingTakenPercent += allBonuses.healingTakenPercent ?? 0
  stats.maxHpPercent += allBonuses.maxHpPercent ?? 0
  stats.maxManaPercent += allBonuses.maxManaPercent ?? 0
  stats.attackPercent += allBonuses.attackPercent ?? 0
  stats.defensePercent += allBonuses.defensePercent ?? 0
  stats.speedPercent += allBonuses.speedPercent ?? 0
  // vitesse de déplacement sur la carte (équipement, pierres d'esprit) : plafonnée, et sans effet en combat
  stats.moveSpeedPercent = clamp(allBonuses.moveSpeedFlat ?? 0, 0, WALK_RULES.speedCap)
  stats.spellPowerPercent += allBonuses.spellPowerPercent ?? 0
  stats.lowHpDamagePercent += allBonuses.lowHpDamagePercent ?? 0
  stats.manaCostReductionPercent += allBonuses.manaCostReductionPercent ?? 0
  stats.cooldownReductionPercent += allBonuses.cooldownReductionPercent ?? 0
  stats.damageReductionPercent += allBonuses.damageReductionPercent ?? 0
  stats.gatherBonus += allBonuses.gatherBonus ?? 0
  stats.bossDamagePercent += allBonuses.bossDamagePercent ?? 0
  stats.highHpDamagePercent += allBonuses.highHpDamagePercent ?? 0
  stats.lowHpDefensePercent += allBonuses.lowHpDefensePercent ?? 0
  stats.highManaDamagePercent += allBonuses.highManaDamagePercent ?? 0
  stats.lifeStealPercent += allBonuses.lifeStealPercent ?? 0

  if (stats.maxHpPercent !== 0) {
    stats.maxHp = Math.floor(stats.maxHp * (1 + stats.maxHpPercent))
  }
  if (stats.maxManaPercent !== 0) {
    stats.maxMana = Math.floor(stats.maxMana * (1 + stats.maxManaPercent))
  }
  if (stats.attackPercent !== 0) {
    stats.attack = Math.floor(stats.attack * (1 + stats.attackPercent))
  }
  if (stats.defensePercent !== 0) {
    stats.defense = Math.floor(stats.defense * (1 + stats.defensePercent))
  }
  if (stats.speedPercent !== 0) {
    stats.speed = Math.floor(stats.speed * (1 + stats.speedPercent))
  }
  if (stats.spellPowerPercent !== 0) {
    stats.magicDamagePercent += stats.spellPowerPercent
  }

  if (me.hp / Math.max(1, stats.maxHp) > 0.7) {
    stats.damagePercent += stats.highHpDamagePercent
  }
  if (me.hp / Math.max(1, stats.maxHp) < 0.3) {
    stats.defense = Math.floor(stats.defense * (1 + stats.lowHpDefensePercent))
    stats.damagePercent += stats.lowHpDamagePercent
  }
  if (me.mana / Math.max(1, stats.maxMana) > 0.5) {
    stats.damagePercent += stats.highManaDamagePercent
  }

  stats.maxHp = Math.max(1, Math.floor(stats.maxHp))
  stats.maxMana = Math.max(0, Math.floor(stats.maxMana))
  stats.attack = Math.max(1, Math.floor(stats.attack))
  stats.defense = Math.max(0, Math.floor(stats.defense))
  stats.speed = Math.max(1, Math.floor(stats.speed))
  stats.critChance = clamp(stats.critChance, 0, 0.72)
  stats.critDamage = clamp(stats.critDamage, 0.2, 1.25)
  stats.dodgeChance = clamp(stats.dodgeChance, 0, 0.6)
  stats.parryChance = clamp(stats.parryChance, 0, 0.55)
  stats.toppleChance = clamp(stats.toppleChance, 0, 0.5)
  stats.statusChance = clamp(stats.statusChance, 0, 0.35)
  stats.statusResist = clamp(stats.statusResist, 0, 0.75)
  stats.manaCostReductionPercent = clamp(stats.manaCostReductionPercent, 0, 0.6)
  stats.cooldownReductionPercent = clamp(stats.cooldownReductionPercent, 0, 0.45)
  stats.damageReductionPercent = clamp(stats.damageReductionPercent, 0, 0.55)
  return stats
}

export function syncVitals(run, pid, fullRestore = false) {
  const me = playerOf(run, pid)
  const stats = derivedStats(run, pid)
  me.hp = fullRestore ? stats.maxHp : clamp(me.hp, 0, stats.maxHp)
  me.mana = fullRestore ? stats.maxMana : clamp(me.mana, 0, stats.maxMana)
}

export function unlockedSkills(run, pid) {
  const me = playerOf(run, pid)
  const selectedClass = classById(me.classId)
  return selectedClass.skills.filter((skill) => skill.unlockLevel <= me.level)
}

export function unlockPassive(run, pid, passiveId) {
  const me = playerOf(run, pid)
  const selectedClass = classById(me.classId)
  const passive = selectedClass.passives.find((entry) => entry.id === passiveId)
  if (!passive) {
    return { ok: false, reason: 'Passif inconnu.' }
  }
  if (me.unlockedPassives.includes(passive.id)) {
    return { ok: false, reason: 'Passif déjà débloqué.' }
  }
  if (passive.requires && !me.unlockedPassives.includes(passive.requires)) {
    return { ok: false, reason: 'Prerequis manquant.' }
  }
  if (me.passivePoints <= 0) {
    return { ok: false, reason: 'Pas de points passifs.' }
  }
  me.passivePoints -= 1
  me.unlockedPassives.push(passive.id)
  syncVitals(run, pid, false)
  appendLog(run, pid, `Passif appris: ${passive.name}.`)
  return { ok: true, passive }
}

export function resetPassiveTree(run, pid) {
  const me = playerOf(run, pid)
  const resetCount = me.passiveResetsUsed ?? 0
  if (resetCount >= PASSIVE_RESET_LIMIT) {
    return { ok: false, reason: 'La réinitialisation des talents est déjà utilisee pour cette partie.' }
  }
  if (me.gold < PASSIVE_RESET_COST) {
    return { ok: false, reason: `Il faut ${PASSIVE_RESET_COST} or pour réinitialiser les talents.` }
  }

  const unlocked = me.unlockedPassives ?? []
  if (!unlocked.length) {
    return { ok: false, reason: 'Aucun passif à réinitialiser.' }
  }

  me.gold -= PASSIVE_RESET_COST
  me.passivePoints += unlocked.length
  me.unlockedPassives = []
  me.passiveResetsUsed = resetCount + 1
  syncVitals(run, pid, false)
  appendLog(
    run, pid,
    `Talents réinitialisés (${unlocked.length} points rendus) pour ${PASSIVE_RESET_COST} or. Réinitialisation unique consommée.`,
  )
  return {
    ok: true,
    refunded: unlocked.length,
    cost: PASSIVE_RESET_COST,
    used: me.passiveResetsUsed,
    limit: PASSIVE_RESET_LIMIT,
  }
}

export function dismissLevelUpModal(run, pid) {
  const me = playerOf(run, pid)
  me.levelUpModal = null
}

/**
 * Rattrapage : un personnage resté loin derrière les autres (absent pendant qu'ils avançaient, ou
 * créé dans une campagne avancée) remonte à un niveau de moins que le plus avancé d'entre eux.
 * Rend le nombre de niveaux gagnés.
 */
export function catchUpLevel(run, pid) {
  const me = playerOf(run, pid)
  const best = Math.max(0, ...playerList(run).filter((other) => other.id !== pid).map((other) => other.level ?? 1))
  const target = best - 1
  if ((me.level ?? 1) >= target) {
    return 0
  }
  const before = me.level
  for (let guard = 0; guard < 80 && me.level < target; guard += 1) {
    grantXp(run, pid, Math.max(1, me.nextXp - me.xp))
  }
  appendLog(run, pid, `Rattrapage : tu passes du niveau ${before} au niveau ${me.level} pour rester avec le groupe.`)
  return me.level - before
}

/*
 * Départ en groupe. Sur le portail de sortie, un joueur peut partir seul (campement ou carte suivante),
 * ou proposer au groupe de partir ensemble : les autres joueurs présents sur sa carte (debout, hors
 * combat) reçoivent la proposition ; quand tous ont répondu, ceux qui ont accepté partent avec lui
 * vers la carte suivante, les autres restent.
 */
function travelConcerned(run, travel) {
  return playerList(run).filter((player) => !player.away && !player.dead && player.mapId === travel.mapId && !combatOf(run, player.id))
}

function resolveGroupTravel(run) {
  const travel = run.travel
  if (!travel) return null
  const concerned = travelConcerned(run, travel)
  if (!concerned.some((player) => player.id === travel.by)) {
    run.travel = null
    return null
  }
  if (concerned.some((player) => travel.answers[player.id] === undefined)) {
    return null
  }
  run.travel = null
  const going = concerned.filter((player) => travel.answers[player.id])
  for (const player of going) {
    player.hubReturnMapId = null
    // tous ensemble au campement (chacun en repartira quand il voudra), ou directement à la suite
    if (travel.to === 'hub') enterHub(run, player.id, null)
    else startNextLevel(run, player.id)
  }
  return going.map((player) => player.id)
}

/**
 * `pid`, sur le portail de sortie ouvert, propose aux autres de partir ensemble : `to` vaut 'hub'
 * (tous au campement, pour se préparer) ou 'next' (directement à la carte suivante).
 */
export function proposeGroupTravel(run, pid, to = 'next') {
  const me = playerOf(run, pid)
  if (!isGroupCampaign(run)) {
    return { ok: false, reason: 'Tu joues seul.' }
  }
  const state = currentMapState(run, pid)
  if (!state.bossDefeated) {
    return { ok: false, reason: 'La sortie est encore verrouillée.' }
  }
  const caught = playerList(run).find((player) => player.snared && !player.away)
  if (caught) {
    return { ok: false, reason: `${caught.name} est pris dans un piège à mâchoires : libérez-le d’abord.` }
  }
  if (!state.exit || state.exit.x !== me.position.x || state.exit.y !== me.position.y) {
    return { ok: false, reason: 'Va jusqu’au portail de sortie pour proposer le départ.' }
  }
  const travel = { by: pid, mapId: me.mapId, answers: { [pid]: true }, to: to === 'hub' ? 'hub' : 'next' }
  const others = travelConcerned(run, travel).filter((player) => player.id !== pid)
  if (!others.length) {
    return { ok: false, reason: 'Personne d’autre ici : pars seul.' }
  }
  run.travel = travel
  for (const other of others) {
    appendLog(run, other.id, travel.to === 'hub' ? `${me.name} propose au groupe d’aller au campement.` : `${me.name} propose au groupe de partir vers la suite.`)
  }
  return { ok: true, waiting: others.map((player) => player.id), to: travel.to }
}

/** `pid` répond à la proposition de départ en groupe (oui : il part avec, non : il reste). */
export function answerGroupTravel(run, pid, accept) {
  const travel = run.travel
  if (!travel || !travelConcerned(run, travel).some((player) => player.id === pid)) {
    return { ok: false, reason: 'Aucun départ proposé.' }
  }
  travel.answers[pid] = Boolean(accept)
  const going = resolveGroupTravel(run)
  return { ok: true, departed: Boolean(going), going: going ?? [] }
}

/** Celui qui a proposé le départ y renonce. */
export function cancelGroupTravel(run, pid) {
  if (run.travel?.by !== pid) {
    return { ok: false }
  }
  run.travel = null
  return { ok: true }
}

/** Le joueur a fermé la fenêtre de butin. */
export function clearPendingLoot(run, pid) {
  playerOf(run, pid).pendingLootModal = null
}

/*
 * PNJ par joueur. Chaque joueur a droit une fois à ce qu'un PNJ offre (son salut, son indice, son
 * défi aux dés, son énigme) : ce qu'un joueur a fait ne ferme rien aux autres. Le PNJ garde donc la
 * liste des joueurs concernés (`metBy`, `hintGivenBy`, `completedBy`) à la place des anciens
 * `met`, `hintGiven` et `completed`, qui valaient pour tout le monde.
 */
const NPC_MARKS = { met: 'metBy', hintGiven: 'hintGivenBy', completed: 'completedBy' }

function markNpcFor(npc, mark, pid) {
  const list = Array.isArray(npc[NPC_MARKS[mark]]) ? npc[NPC_MARKS[mark]] : (npc[NPC_MARKS[mark]] = [])
  if (!list.includes(pid)) {
    list.push(pid)
  }
}

/** Ce que le joueur `pid` a déjà fait avec ce PNJ : { met, hintGiven, completed }. */
export function npcStateFor(npc, pid) {
  const has = (mark) => Boolean(npc?.[NPC_MARKS[mark]]?.includes?.(pid))
  return { met: has('met'), hintGiven: has('hintGiven'), completed: has('completed') }
}

/** Une sauvegarde d'avant les PNJ par joueur : ce qui était fait l'était pour tous les personnages d'alors. */
function migrateNpcMarks(npc, playerIds) {
  for (const [legacy, key] of Object.entries(NPC_MARKS)) {
    if (legacy in npc) {
      if (npc[legacy] && !Array.isArray(npc[key])) {
        npc[key] = [...playerIds]
      }
      delete npc[legacy]
    }
    if (key in npc && !Array.isArray(npc[key])) {
      delete npc[key]
    }
  }
}

/** Le PNJ `npcId` de la carte du joueur a été salué par lui : il ne se présente plus à lui. */
export function markNpcMet(run, pid, npcId) {
  const npc = currentMapState(run, pid).npcs.find((entry) => entry.id === npcId)
  if (npc) {
    markNpcFor(npc, 'met', pid)
  }
}

/** Le PNJ `npcId` a donné son indice à ce joueur. */
export function markNpcHintGiven(run, pid, npcId) {
  const npc = currentMapState(run, pid).npcs.find((entry) => entry.id === npcId)
  if (npc) {
    markNpcFor(npc, 'hintGiven', pid)
  }
}

/**
 * Le joueur de `pid` arrive dans la partie (present = true) ou la quitte. Un personnage absent reste
 * dans la campagne mais n'est plus sur la carte : les ennemis l'ignorent. S'il se battait, il quitte
 * le combat comme s'il avait fui (le monstre reste blessé). À son retour, il reprend là où il était,
 * ou sur la carte du joueur `join` (l'hôte), à l'autre bout, quand il rejoint la partie par le salon.
 */
export function setPlayerPresence(run, pid, present, { join = null } = {}) {
  const me = playerOf(run, pid)
  if (!me || Boolean(me.away) === !present) {
    return false
  }
  if (present) {
    me.away = false
    // rejoindre par le salon : on arrive sur la carte de l'hôte, même s'il a avancé sans nous, et
    // même si la carte où l'on était n'existe plus — loin de lui ; un joueur à terre, lui, y est posé
    // à portée d'être relevé
    const leader = join && join !== pid ? run.players[join] : null
    const gathered = leader ? bringToMapOf(run, me, leader) : false
    if (!run.world.maps[me.mapId]) {
      ensureMapState(run, me.mapId)
    }
    noteArrival(run, me.mapId)
    revealAround(run, me.mapId, me.position.x, me.position.y, 2)
    appendLog(run, pid, gathered ? `${me.name} rejoint ${leader.name} : ${mapOf(run, me.mapId)?.name ?? 'la partie'}.` : `${me.name} rejoint la partie.`)
    catchUpLevel(run, pid)
    return true
  }
  const combat = combatOf(run, pid)
  if (combat && isGroupCombat(combat)) {
    leaveCombat(run, pid, combat)
  } else if (combat) {
    persistBattleEnemy(run, pid)
    closeCombat(run, pid)
  }
  me.away = true
  // un départ en groupe ne l'attend plus
  if (run.travel?.by === pid) run.travel = null
  else if (run.travel) resolveGroupTravel(run)
  return true
}

export function currentMap(run, pid) {
  const me = playerOf(run, pid)
  return mapOf(run, me.mapId)
}

export function currentMapState(run, pid) {
  const me = playerOf(run, pid)
  return ensureMapState(run, me.mapId)
}

function isHardcoreFog(run) {
  return run.metadata?.difficulty === (DIFFICULTY_CONFIG.hardcore?.id ?? 'hardcore')
}

export function isTileDiscovered(run, pid, mapId, x, y) {
  const me = playerOf(run, pid)
  if (isHardcoreFog(run) && mapId === me.mapId) {
    const px = me.position?.x ?? 0
    const py = me.position?.y ?? 0
    const boost = me?.visionBoostSteps ?? 0
    const visRadius = boost > 0 ? 2 : 1
    return Math.max(Math.abs(x - px), Math.abs(y - py)) <= visRadius
  }
  return ensureMapState(run, mapId).discovered.includes(toKey(x, y))
}

/**
 * Jusqu'où `pid` distingue les monstres sur son étage, en cases autour de lui (null : partout où la
 * carte est connue). La nuit cache ceux qui sont plus loin : on garde le souvenir des lieux, pas de
 * ce qui s'y promène. Une torche allumée porte plus loin.
 */
export function monsterSightOf(run, pid) {
  const me = playerOf(run, pid)
  if (!floorHas(run.world?.maps?.[me.mapId], 'night')) return null
  return (me.visionBoostSteps ?? 0) > 0 ? FLOOR_RULES.nightTorchSight : FLOOR_RULES.nightSight
}

/**
 * Vrai si `pid` voit ce monstre de sa carte : sa case est connue, et il est à portée de vue (voir
 * monsterSightOf ; un monstre furtif, ou qui se tient dans la brume, ne se voit que de tout près) —
 * ou bien il se bat contre un allié, ou se tient tout contre l'un d'eux : la torche de l'allié l'éclaire.
 */
export function enemyInSight(run, pid, enemy) {
  const me = playerOf(run, pid)
  if (!isTileDiscovered(run, pid, me.mapId, enemy.x, enemy.y)) {
    return false
  }
  const mapState = run.world?.maps?.[me.mapId]
  let sight = monsterSightOf(run, pid)
  if (enemy.stealth) sight = Math.min(sight ?? Infinity, (me.visionBoostSteps ?? 0) > 0 ? FLOOR_RULES.stalkerTorchSight : FLOOR_RULES.stalkerSight)
  if (inMist(mapState, mapOf(run, me.mapId), enemy.x, enemy.y)) sight = Math.min(sight ?? 1, 1)
  if (sight == null) {
    return true
  }
  const near = (player, reach) => Math.max(Math.abs(enemy.x - player.position.x), Math.abs(enemy.y - player.position.y)) <= reach
  if (near(me, sight) || enemyInCombat(run, me.mapId, enemy.id)) {
    return true
  }
  return playersOnMap(run, me.mapId).some((player) => player.id !== pid && near(player, 1))
}

/** Les pas de lumière qu'il reste à la torche de `pid` : la nuit, elle brûle deux fois plus vite. */
export function torchStepsLeft(run, pid) {
  const me = playerOf(run, pid)
  const fuel = me.visionBoostSteps ?? 0
  return floorHas(run.world?.maps?.[me.mapId], 'night') ? Math.ceil(fuel / FLOOR_RULES.nightTorchBurn) : fuel
}

export function revealAround(run, mapId, x, y, radius = 2) {
  const mapState = ensureMapState(run, mapId)
  const map = mapOf(run, mapId)
  // la nuit, sans torche (rayon ordinaire), on ne voit qu'à un pas
  if (floorHas(mapState, 'night') && radius <= 2) radius = 1
  // dans la brume, on ne voit qu'à un pas
  if (inMist(mapState, map, x, y)) radius = 1
  if (isHardcoreFog(run)) {
    const r = radius
    const keys = []
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        const tx = x + dx
        const ty = y + dy
        if (tx >= 0 && ty >= 0 && tx < map.width && ty < map.height) {
          keys.push(toKey(tx, ty))
        }
      }
    }
    mapState.discovered = keys
    return
  }
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > radius + 1) {
        continue
      }
      const tx = x + dx
      const ty = y + dy
      if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
        continue
      }
      const key = toKey(tx, ty)
      if (!mapState.discovered.includes(key)) {
        mapState.discovered.push(key)
      }
    }
  }
}

export function enemyAtPosition(run, x, y, mapId) {
  return ensureMapState(run, mapId).enemies.find((enemy) => enemy.alive && enemy.x === x && enemy.y === y) ?? null
}

/**
 * Retourne un ennemi vivant et libre adjacent à la position (x, y), ou null. Utilisé pour engager
 * le combat en s’approchant ; un ennemi déjà aux prises avec un autre joueur est ignoré.
 */
export function enemyAdjacentToPosition(run, x, y, mapId) {
  const mapState = ensureMapState(run, mapId)
  return (
    mapState.enemies.find((enemy) => {
      if (!enemy.alive || enemyInCombat(run, mapId, enemy.id)) return false
      const dx = Math.abs(enemy.x - x)
      const dy = Math.abs(enemy.y - y)
      return dx + dy === 1
    }) ?? null
  )
}

export function isCellFreeForEnemy(run, mapId, x, y, excludeEnemyId = null) {
  const mapState = ensureMapState(run, mapId)
  const map = mapOf(run, mapId)
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) {
    return false
  }
  if (!mapIsWalkable(map, x, y, mapState.tiles)) {
    return false
  }
  if (playersOnMap(run, mapId).some((player) => player.position.x === x && player.position.y === y)) {
    return false
  }
  const hasNpc = (mapState.npcs ?? []).some((npc) => npc.x === x && npc.y === y)
  if (hasNpc) {
    return false
  }
  if (gateHoldsCell(mapState, x, y)) {
    return false
  }
  const other = mapState.enemies.find(
    (e) => e.alive && e.x === x && e.y === y && (excludeEnemyId == null || e.id !== excludeEnemyId),
  )
  return other == null
}

/**
 * Déplacements possibles d'un ennemi de la carte `mapId` : 1 case (8 directions dont
 * diagonales) et 2 cases (chemin dégagé). Un ennemi pris dans un combat ne bouge pas.
 */
export function getEnemyMoveOptions(run, mapId, enemy) {
  if (enemyInCombat(run, mapId, enemy.id)) {
    return []
  }
  const ex = enemy.x
  const ey = enemy.y
  const options = []

  const add = (nx, ny) => {
    if (isCellFreeForEnemy(run, mapId, nx, ny, enemy.id)) {
      options.push({ nx, ny })
    }
  }

  const oneStep = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ]
  for (const [dx, dy] of oneStep) {
    add(ex + dx, ey + dy)
  }

  const twoStepOrtho = [
    [0, -2, 0, -1],
    [0, 2, 0, 1],
    [-2, 0, -1, 0],
    [2, 0, 1, 0],
  ]
  for (const [dx2, dy2, midDx, midDy] of twoStepOrtho) {
    if (!isCellFreeForEnemy(run, mapId, ex + midDx, ey + midDy, enemy.id)) continue
    add(ex + dx2, ey + dy2)
  }

  const twoStepDiag = [
    [-2, -2, -1, -1],
    [-2, 2, -1, 1],
    [2, -2, 1, -1],
    [2, 2, 1, 1],
  ]
  for (const [dx2, dy2, midDx, midDy] of twoStepDiag) {
    if (!isCellFreeForEnemy(run, mapId, ex + midDx, ey + midDy, enemy.id)) continue
    add(ex + dx2, ey + dy2)
  }

  return options
}

export function moveEnemyTo(run, enemy, nx, ny) {
  enemy.x = nx
  enemy.y = ny
}

function chestAtPosition(run, x, y, mapId) {
  return ensureMapState(run, mapId).chests.find((chest) => !chest.opened && chest.x === x && chest.y === y) ?? null
}

function trapAtPosition(run, x, y, mapId) {
  return ensureMapState(run, mapId).traps?.find((trap) => !trap.triggered && trap.x === x && trap.y === y) ?? null
}

/** Vrai si la case appartient à une herse (sa dalle ou son mur) ou au défi à plusieurs (herse, réserve, dalle) : monstres et marchands n'y stationnent pas. */
function gateHoldsCell(mapState, x, y) {
  return (mapState.traps ?? []).some(
    (trap) => trap.type === 'gate' && ((trap.x === x && trap.y === y) || (trap.gate?.x === x && trap.gate?.y === y)),
  ) || coopCells(mapState).some((cell) => cell.x === x && cell.y === y)
}

/**
 * Un piège blesse `pid` sur la carte, hors combat : il peut y laisser son dernier point de vie. Rend
 * { hpLost, fell } — `fell` : il en est mort (c'est à l'appelant de le dire, voir fallOnMap).
 */
function woundOnMap(run, pid, amount) {
  const me = playerOf(run, pid)
  const before = me.hp
  me.hp = Math.max(0, me.hp - Math.max(1, Math.floor(amount)))
  return { hpLost: before - me.hp, fell: me.hp <= 0 }
}

/**
 * Le joueur `pid` est pris dans un jet de flammes : il y laisse des points de vie — jusqu'au dernier —
 * et, une fois sur deux, prend feu : la brûlure le suit alors pendant quelques pas (voir noteBurnStep).
 * Prendre feu de nouveau la relance.
 */
function flameBurn(run, pid, trap) {
  const me = playerOf(run, pid)
  const def = TRAP_TYPES.flame
  const { hpLost, fell } = woundOnMap(run, pid, derivedStats(run, pid).maxHp * def.damagePercent)
  const catches = !fell && (def.burn?.steps ?? 0) > 0 && chance(def.burn.chance ?? 1)
  const burnSteps = catches ? def.burn.steps : 0
  if (catches) me.burning = { steps: burnSteps }
  appendLog(run, pid, `${def.label} ! ${def.triggerText} (−${hpLost} PV)${catches ? ` Tu prends feu : la brûlure te suit ${burnSteps} pas.` : ''}`)
  if (fell) fallOnMap(run, pid, 'Les flammes ont eu raison de toi.', `${me.name} est tombé dans les flammes.`)
  return { type: 'flame', label: def.label, icon: def.icon, hpLost, burnSteps, fell, x: trap.x, y: trap.y }
}

/**
 * Un pas de plus pour un héros qui a pris feu : la brûlure mord — elle peut le tuer —, puis s'éteint
 * quand ses pas sont comptés. Rend { hpLost, left, fell } — `left` : les pas qu'il lui reste —, ou null.
 */
function noteBurnStep(run, pid) {
  const me = playerOf(run, pid)
  if (!me.burning) return null
  const { hpLost, fell } = woundOnMap(run, pid, derivedStats(run, pid).maxHp * (TRAP_TYPES.flame.burn?.damagePercent ?? 0))
  const left = fell ? 0 : Math.max(0, (me.burning.steps ?? 0) - 1)
  if (fell) {
    delete me.burning
    fallOnMap(run, pid, 'Tes brûlures ont eu raison de toi.', `${me.name} a succombé à ses brûlures.`)
  } else if (left > 0) {
    me.burning.steps = left
  } else {
    delete me.burning
    appendLog(run, pid, 'Les flammes qui te brûlaient s’éteignent.')
  }
  return { hpLost, left, fell }
}

/**
 * `pid` pose le pied sur la dalle d'une herse en venant de `from`. S'il arrive par le passage, le
 * mur s'abat sur la case qu'il vient de quitter — sauf si quelqu'un s'y tient encore : il attendra.
 */
function dropGate(run, pid, trap, from) {
  const me = playerOf(run, pid)
  const gate = trap.gate
  if (trap.closed || !gate || !from || from.x !== gate.x || from.y !== gate.y) {
    return null
  }
  const mapState = ensureMapState(run, me.mapId)
  const here = (entry) => entry.x === gate.x && entry.y === gate.y
  const occupied =
    playerList(run).some((player) => player.mapId === me.mapId && player.phase !== 'hub' && !player.away && player.position && here(player.position)) ||
    mapState.enemies.some((enemy) => enemy.alive && here(enemy)) ||
    (mapState.npcs ?? []).some(here)
  const row = mapState.tiles[gate.y]
  if (occupied || row?.[gate.x] !== '.') {
    return null
  }
  mapState.tiles[gate.y] = row.substring(0, gate.x) + GATE_TILE + row.substring(gate.x + 1)
  trap.closed = true
  trap.triggered = true
  delete trap.opening
  const mapClock = mapClockOf(run, me.mapId)
  mapClock.gates ??= {}
  mapClock.gates[trap.id] = clockOf(run).t + TRAP_TIMING.gateClosed
  const def = TRAP_TYPES.gate
  appendLog(run, pid, `${def.label} ! ${def.triggerText}`)
  tellOthersHere(run, pid, `Un mur de pierre s’abat derrière ${me.name}.`)
  return { type: 'gate', label: def.label, icon: def.icon, hpLost: 0, x: gate.x, y: gate.y }
}

/** Le mur d'une herse se relève : le passage est de nouveau libre, et le piège ne resservira pas. */
function raiseGate(run, mapId, mapState, trap) {
  const { x, y } = trap.gate
  const row = mapState.tiles[y]
  if (row?.[x] === GATE_TILE) {
    mapState.tiles[y] = row.substring(0, x) + '.' + row.substring(x + 1)
  }
  trap.closed = false
  delete trap.opening
  for (const player of playersOnMap(run, mapId)) {
    writeLog(run, player.id, 'Le mur de pierre se relève : le passage est libre.')
  }
}

/**
 * `pid` marche sur la dalle d'un rocher : celui-ci se décroche de la voûte (`trap.boulder`, d'abord
 * `falling`), puis l'horloge le fait rouler (voir tickTraps). Une seule fois.
 */
function dropBoulder(run, pid, trap) {
  const me = playerOf(run, pid)
  const def = TRAP_TYPES.boulder
  trap.triggered = true
  trap.boulder = { x: trap.from.x, y: trap.from.y, falling: true, hit: [] }
  const mapClock = mapClockOf(run, me.mapId)
  mapClock.boulders ??= {}
  mapClock.boulders[trap.id] = clockOf(run).t + TRAP_TIMING.boulderFall
  appendLog(run, pid, `${def.label} ! ${def.triggerText}`)
  tellOthersHere(run, pid, `Un rocher se décroche de la voûte près de ${me.name} !`)
  return { type: 'boulder', label: def.label, icon: def.icon, hpLost: 0, x: trap.from.x, y: trap.from.y }
}

/** Le rocher du piège `trap` passe sur `pid` : la moitié de sa vie — il peut l'écraser pour de bon ; une fois par rocher. */
function boulderHit(run, pid, trap) {
  const me = playerOf(run, pid)
  const def = TRAP_TYPES.boulder
  const at = { x: trap.boulder.x, y: trap.boulder.y }
  const { hpLost, fell } = woundOnMap(run, pid, derivedStats(run, pid).maxHp * def.damagePercent)
  trap.boulder.hit.push(pid)
  appendLog(run, pid, `${def.label} ! ${def.hitText} (−${hpLost} PV)`)
  if (fell) fallOnMap(run, pid, 'Le rocher t’a écrasé.', `${me.name} a été écrasé par un rocher.`)
  return { type: 'boulder', label: def.label, icon: def.icon, hpLost, fell, x: at.x, y: at.y }
}

/** Le rocher qui roule sur la case (x, y), ou null (un rocher encore en l'air ne touche personne). */
function rollingBoulderAt(mapState, x, y) {
  return (mapState.traps ?? []).find((trap) => trap.boulder && !trap.boulder.falling && trap.boulder.x === x && trap.boulder.y === y) ?? null
}

/** Le rocher vient d'arriver sur une case : ceux qui s'y tiennent (hors combat) le prennent de plein fouet. */
function boulderCrush(run, mapId, trap, events) {
  for (const player of playersOnMap(run, mapId)) {
    if (player.position.x !== trap.boulder.x || player.position.y !== trap.boulder.y) continue
    if (combatOf(run, player.id) || player.duel || trap.boulder.hit.includes(player.id)) continue
    events.push({ type: 'trapHit', mapId, pid: player.id, trap: boulderHit(run, player.id, trap) })
  }
}

function validArrowTrap(trap) {
  const { dir, from, length, volley } = trap
  if (!Number.isInteger(length) || length < 4 || length > TRAP_TYPES.arrow.range) return false
  if (![dir?.dx, dir?.dy, from?.x, from?.y].every(Number.isInteger) || Math.abs(dir.dx) + Math.abs(dir.dy) !== 1) return false
  if (!volley) return true
  const gap = TRAP_TIMING.arrowInterval / TRAP_TIMING.arrowStep
  const last = gap * (TRAP_TYPES.arrow.shots - 1)
  if (!trap.triggered || !Number.isInteger(volley.step) || volley.step < -1 || volley.step >= last + length) return false
  return Array.isArray(volley.arrows) && volley.arrows.length <= TRAP_TYPES.arrow.shots && volley.arrows.every(arrow => {
    if (!Array.isArray(arrow?.hit) || !Number.isInteger(arrow.index) || arrow.index < 0 || arrow.index > last || arrow.index % gap) return false
    const step = volley.step - arrow.index
    return step >= 0 && step < length && arrow.x === from.x + dir.dx * step && arrow.y === from.y + dir.dy * step
  })
}

function arrowHit(run, pid, arrow) {
  const me = playerOf(run, pid)
  const def = TRAP_TYPES.arrow
  arrow.hit.push(pid)
  const { hpLost, fell } = woundOnMap(run, pid, derivedStats(run, pid).maxHp * def.damagePercent)
  appendLog(run, pid, `Une flèche te transperce (−${hpLost} PV).`)
  if (fell) fallOnMap(run, pid, 'Une flèche t’a terrassé.', `${me.name} est tombé sous les flèches.`)
  return { type: 'arrow', label: def.label, icon: def.icon, hpLost, fell, x: arrow.x, y: arrow.y }
}

// L’hôte avance la salve case par case. Chaque flèche traverse le groupe, mais ne touche
// une même personne qu’une fois, même si elle court avec elle ou recharge sa partie.
function tickVolley(run, mapId, state, trap, clock, now, events) {
  const volley = trap.volley
  const { arrowWarning, arrowStep, arrowInterval } = TRAP_TIMING
  const times = (clock.volleys ??= {})
  const interval = arrowInterval / arrowStep
  const last = (TRAP_TYPES.arrow.shots - 1) * interval
  times[trap.id] ??= now + (volley.step < 0 ? arrowWarning : arrowStep)
  while (now >= times[trap.id]) {
    times[trap.id] += arrowStep
    volley.step++
    if (volley.step <= last && volley.step % interval === 0) {
      volley.arrows.push({ index: volley.step, hit: [] })
      events.push({ type: 'arrowShot', mapId, trapId: trap.id })
    }
    volley.arrows = volley.arrows.filter(arrow => {
      const step = volley.step - arrow.index
      if (step >= trap.length) return false
      arrow.x = trap.from.x + trap.dir.dx * step
      arrow.y = trap.from.y + trap.dir.dy * step
      if (state.tiles[arrow.y]?.[arrow.x] !== '.') return false
      for (const player of playersOnMap(run, mapId)) {
        if (player.position.x !== arrow.x || player.position.y !== arrow.y) continue
        if (player.duel || combatOf(run, player.id) || arrow.hit.includes(player.id)) continue
        events.push({ type: 'trapHit', mapId, pid: player.id, trap: arrowHit(run, player.id, arrow) })
      }
      return true
    })
    if (volley.step >= last && !volley.arrows.length) {
      delete trap.volley
      delete times[trap.id]
      events.push({ type: 'volleyEnded', mapId, trapId: trap.id })
      break
    }
  }
}

/** Ce qui arrive à `pid` en posant le pied sur le piège `trap` (il venait de la case `from`), ou null. */
function triggerTrap(run, pid, trap, from = null) {
  if (trap.type === 'arrow') {
    trap.triggered = true
    trap.volley = { step: -1, arrows: [] }
    const clock = mapClockOf(run, playerOf(run, pid).mapId)
    clock.volleys ??= {}
    clock.volleys[trap.id] = clockOf(run).t + TRAP_TIMING.arrowWarning
    return { type: 'arrow', label: TRAP_TYPES.arrow.label, icon: TRAP_TYPES.arrow.icon, hpLost: 0 }
  }
  if (trap.type === 'flame') {
    return flamePhaseAt(trap, clockOf(run).t) === 'fire' ? flameBurn(run, pid, trap) : null
  }
  if (trap.type === 'gate') {
    return dropGate(run, pid, trap, from)
  }
  if (trap.type === 'boulder') {
    return dropBoulder(run, pid, trap)
  }
  if (trap.type === 'snare') {
    return snapSnare(run, pid, trap)
  }
  const me = playerOf(run, pid)
  trap.triggered = true
  const def = TRAP_TYPES[trap.type] ?? TRAP_TYPES.spike
  const { hpLost, fell } = woundOnMap(run, pid, derivedStats(run, pid).maxHp * def.damagePercent)
  appendLog(run, pid, `${def.label} ! ${def.triggerText} (−${hpLost} PV)`)
  if (fell) {
    fallOnMap(run, pid, 'Le piège t’a été fatal.', `${me.name} est tombé dans un piège.`)
  } else if (def.debuff) {
    pushPreparedBuff(run, pid, { type: 'debuff', stat: def.debuff.stat, value: def.debuff.value, turns: def.debuff.turns })
  }
  return { type: trap.type, label: def.label, icon: def.icon, hpLost, fell }
}

/** Ce qu'on répond à un joueur pris dans un piège à mâchoires qui veut bouger ou partir. */
function snaredAnswer() {
  return { ok: false, snared: true, reason: 'Tu es pris dans un piège à mâchoires : un allié doit venir te libérer.' }
}

/**
 * `pid` marche sur un piège à mâchoires (campagnes à plusieurs) : il ne peut plus bouger ni quitter la
 * carte tant qu'un allié n'est pas venu l'ouvrir (voir freeAlly). Tous les autres joueurs sont prévenus.
 */
function snapSnare(run, pid, trap) {
  const me = playerOf(run, pid)
  const def = TRAP_TYPES.snare
  trap.triggered = true
  trap.holding = pid
  me.snared = { trapId: trap.id }
  const { hpLost, fell } = woundOnMap(run, pid, derivedStats(run, pid).maxHp * def.damagePercent)
  appendLog(run, pid, `${def.label} ! ${def.triggerText}`)
  if (fell) {
    // les mâchoires l'ont achevé : il tombe (elles le lâchent), ses alliés sont prévenus par fallOnMap
    fallOnMap(run, pid, 'Les mâchoires t’ont été fatales.', `${me.name} est tombé dans un piège à mâchoires.`)
    return { type: 'snare', label: def.label, icon: def.icon, hpLost, fell, x: trap.x, y: trap.y }
  }
  const line = `${me.name} est pris dans un piège à mâchoires (${currentMapById(me.mapId)?.name ?? 'sa carte'}) : il faut aller le libérer.`
  for (const other of playerList(run)) {
    if (other.id === pid || other.away) continue
    writeLog(run, other.id, line)
    notifyPlayer(run, other.id, 'info', line)
  }
  return { type: 'snare', label: def.label, icon: def.icon, hpLost, fell, x: trap.x, y: trap.y }
}

/** Les mâchoires lâchent `player`. */
function releaseSnare(run, player) {
  const trap = (run.world?.maps?.[player.mapId]?.traps ?? []).find((entry) => entry.id === player.snared?.trapId)
  if (trap) delete trap.holding
  delete player.snared
}

/** `pid` ouvre le piège à mâchoires qui retient l'allié `targetPid`, à portée de main. */
export function freeAlly(run, pid, targetPid) {
  const me = playerOf(run, pid)
  const target = run.players?.[targetPid]
  if (!target?.snared || targetPid === pid) {
    return { ok: false, reason: 'Personne à libérer.' }
  }
  if (me.dead || me.snared || combatOf(run, pid)) {
    return { ok: false, reason: 'Pas maintenant.' }
  }
  if (target.mapId !== me.mapId || me.phase === 'hub' || Math.abs(me.position.x - target.position.x) + Math.abs(me.position.y - target.position.y) > 1) {
    return { ok: false, reason: `Approche-toi de ${target.name}.` }
  }
  releaseSnare(run, target)
  appendLog(run, pid, `Tu écartes les mâchoires : ${target.name} est libre.`)
  const line = `${me.name} t’a libéré du piège.`
  writeLog(run, targetPid, line)
  notifyPlayer(run, targetPid, 'info', line)
  return { ok: true, freed: targetPid }
}

/** Un joueur pris au piège que personne ne peut venir libérer (tous les autres absents ou à terre) finit par se dégager seul. */
function tickSnares(run, mapId, mapClock, now, events) {
  for (const player of playerList(run)) {
    if (!player.snared || player.mapId !== mapId) continue
    mapClock.snares ??= {}
    if (playerList(run).some((other) => other.id !== player.id && !other.away && !other.dead)) {
      delete mapClock.snares[player.id]
      continue
    }
    const since = (mapClock.snares[player.id] ??= now)
    if (now - since < COOP_RULES.snareAloneRelease) continue
    delete mapClock.snares[player.id]
    releaseSnare(run, player)
    writeLog(run, player.id, 'Personne ne viendra : tu forces les mâchoires et tu te dégages.')
    events.push({ type: 'snareReleased', mapId, pid: player.id })
  }
}

/** En quelques mots, où se trouve `to` vu de `from` : « à 9 pas vers le nord-est », et dans quelle partie d'une carte agrandie. */
function whereFrom(map, from, to) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const steps = Math.abs(dx) + Math.abs(dy)
  const northSouth = dy < 0 ? 'nord' : 'sud'
  const eastWest = dx > 0 ? 'est' : 'ouest'
  const direction = Math.abs(dx) >= 2 * Math.abs(dy) ? `l’${eastWest}` : Math.abs(dy) >= 2 * Math.abs(dx) ? `le ${northSouth}` : `le ${northSouth}-${eastWest}`
  const view = map?.viewWidth ?? 0
  const part = view && Math.floor(to.x / view) !== Math.floor(from.x / view) ? `, dans la partie ${Math.floor(to.x / view) + 1} de la carte` : ''
  return steps ? `à ${steps} pas vers ${direction}${part}` : 'juste sous tes pieds'
}

/** Vrai si l'entité est sur la case du héros ou l'une de ses quatre voisines. */
function withinReach(run, pid, entity) {
  const me = playerOf(run, pid)
  const { x, y } = me.position
  return Math.abs(entity.x - x) + Math.abs(entity.y - y) <= 1
}

/**
 * Tout ce avec quoi le héros peut interagir depuis sa case, dans l'ordre de la carte.
 * Chaque entrée : { kind: 'npc' | 'chest' | 'resource' | 'lever', key, x, y, entity }.
 */
export function nearbyInteractions(run, pid) {
  const me = playerOf(run, pid)
  const map = currentMapById(me.mapId)
  const mapState = currentMapState(run, pid)
  const list = []
  const push = (kind, id, entity) => list.push({ kind, key: `${kind}:${id}`, x: entity.x, y: entity.y, entity })
  for (const npc of mapState.npcs) {
    if (withinReach(run, pid, npc)) push('npc', npc.id, npc)
  }
  for (const chest of mapState.chests) {
    if (!chest.opened && withinReach(run, pid, chest)) push('chest', `${chest.x},${chest.y}`, chest)
  }
  for (const resource of mapState.resources) {
    if (resource.charges > 0 && withinReach(run, pid, resource)) push('resource', `${resource.x},${resource.y}`, resource)
  }
  for (const lever of leversOf(map, mapState)) {
    if (!(mapState.levers?.[lever.id] ?? false) && withinReach(run, pid, lever)) push('lever', lever.id, lever)
  }
  // un pont à bâtir, une porte runique (le feu du brasero passe par le bouton de la torche — brazierInReach —,
  // et la galerie obscure s'éclaire quand on y entre avec)
  if (me.phase !== 'hub') {
    for (const obstacle of obstaclesInReach(run, pid)) push('obstacle', obstacle.id, obstacle)
  }
  // un tonneau de poudre : à portée de main, ou de loin pour qui tire (archer, mage)
  if (me.phase !== 'hub') {
    for (const { barrel, far } of barrelsInReach(run, pid)) push('barrel', barrel.id, { ...barrel, far })
  }
  // un bloc contre soi : on l'agrippe pour le tirer ; la rune d'une énigme dérangée : elle remet les blocs en place
  if (me.phase !== 'hub') {
    for (const block of mapState.blocks ?? []) {
      if (manhattanDistance(block, me.position) === 1) push('block', block.id, block)
    }
    for (const puzzle of runesInReach(run, pid)) push('rune', puzzle.id, { id: puzzle.id, x: puzzle.rune[0], y: puzzle.rune[1] })
  }
  // à plusieurs : le butin d'un monstre à fouiller, le corps d'un allié tombé à relever
  for (const bag of mapState.lootBags ?? []) {
    if (withinReach(run, pid, bag)) push('bag', bag.id, bag)
  }
  for (const other of playerList(run)) {
    if (other.id === pid || !other.dead || other.away || other.mapId !== me.mapId || combatOf(run, other.id)) continue
    const steps = Math.abs(me.position.x - other.position.x) + Math.abs(me.position.y - other.position.y)
    if (steps <= reviveRange(run, pid)) push('corpse', other.id, { x: other.position.x, y: other.position.y, id: other.id, name: other.name })
  }
  // le sac d'un allié à terre, contre son corps : on y prend ce qu'on veut
  for (const other of fallenAlliesInReach(run, pid)) {
    push('fallen', other.id, { x: other.position.x, y: other.position.y, id: other.id, name: other.name })
  }
  // un allié pris dans un piège à mâchoires, à portée de main : on peut le libérer
  for (const other of playerList(run)) {
    if (other.id === pid || !other.snared || other.away || other.dead || other.mapId !== me.mapId || other.phase === 'hub' || me.phase === 'hub') continue
    if (Math.abs(me.position.x - other.position.x) + Math.abs(me.position.y - other.position.y) <= 1) {
      push('snared', other.id, { x: other.position.x, y: other.position.y, id: other.id, name: other.name })
    }
  }
  if (me.phase !== 'hub') {
    for (const ally of alliesInReach(run, pid)) {
      push('ally', ally.id, { x: ally.position.x, y: ally.position.y, id: ally.id, name: ally.name })
    }
  }
  return list
}

export function nearbyNpc(run, pid) {
  const me = playerOf(run, pid)
  const mapState = currentMapState(run, pid)
  const px = me.position.x
  const py = me.position.y
  return (
    mapState.npcs.find((npc) => Math.abs(npc.x - px) + Math.abs(npc.y - py) <= 1) ??
    mapState.npcs.find((npc) => npc.x === px && npc.y === py) ??
    null
  )
}

export function nearbyResource(run, pid) {
  const me = playerOf(run, pid)
  const px = me.position.x
  const py = me.position.y
  return (
    currentMapState(run, pid).resources.find(
      (resource) => resource.charges > 0 && Math.abs(resource.x - px) + Math.abs(resource.y - py) <= 1,
    ) ?? null
  )
}

export function nearbyChest(run, pid) {
  const me = playerOf(run, pid)
  const px = me.position.x
  const py = me.position.y
  return (
    currentMapState(run, pid).chests.find(
      (chest) => !chest.opened && Math.abs(chest.x - px) + Math.abs(chest.y - py) <= 1,
    ) ?? null
  )
}

export function nearbyLever(run, pid) {
  const me = playerOf(run, pid)
  const map = currentMapById(me.mapId)
  const mapState = currentMapState(run, pid)
  const px = me.position.x
  const py = me.position.y
  const levers = leversOf(map, mapState)
  return (
    levers.find(
      (lever) =>
        !(mapState.levers?.[lever.id] ?? false) &&
        Math.abs(lever.x - px) + Math.abs(lever.y - py) <= 1,
    ) ?? null
  )
}

export function activateLever(run, pid, leverId) {
  return pullLever(run, pid, leverId, false)
}

/** `pid` actionne le levier `leverId` : à portée de main, ou de loin (`remote` : la télékinésie du mage). */
function pullLever(run, pid, leverId, remote) {
  const me = playerOf(run, pid)
  const map = currentMapById(me.mapId)
  const mapState = currentMapState(run, pid)
  const lever = leversOf(map, mapState).find((l) => l.id === leverId)
  if (!lever) return { ok: false, reason: 'Levier introuvable.' }
  if (mapState.levers?.[leverId]) return { ok: false, reason: 'Levier déjà activé.' }
  if (!remote && !withinReach(run, pid, lever)) return { ok: false, reason: 'Ce levier est trop loin.' }
  if (lever.coop) return pullCoopLever(run, pid, mapState, lever)

  mapState.levers ??= {}
  mapState.leverSequenceProgress ??= []

  // ── Puzzle séquentiel ────────────────────────────────────────────────────
  const puzzle = map.leverPuzzle
  if (puzzle?.order?.includes(leverId)) {
    const expectedNext = puzzle.order[mapState.leverSequenceProgress.length]

    if (leverId !== expectedNext) {
      // Mauvais ordre : reset de tous les leviers du puzzle
      const resetLevers = puzzle.order.slice()
      for (const id of resetLevers) {
        mapState.levers[id] = false
      }
      mapState.leverSequenceProgress = []
      appendLog(run, pid, 'Mauvais ordre — les leviers se réinitialisent dans un cliquetis.')
      return { ok: true, wrongSequence: true, resetLevers, openedPositions: [] }
    }

    // Bon levier dans l'ordre
    mapState.levers[leverId] = true
    mapState.leverSequenceProgress.push(leverId)

    if (mapState.leverSequenceProgress.length === puzzle.order.length) {
      // Séquence complète : ouvrir les murs
      const openedPositions = []
      for (const pos of puzzle.opensWalls ?? []) {
        const row = mapState.tiles[pos.y]
        if (row && row[pos.x] === '#') {
          mapState.tiles[pos.y] = row.substring(0, pos.x) + '.' + row.substring(pos.x + 1)
          openedPositions.push({ x: pos.x, y: pos.y })
        }
      }
      mapState.leverSequenceProgress = []
      appendLog(run, pid, 'Séquence correcte ! Un passage s\'ouvre dans les ombres...')
      return { ok: true, puzzleComplete: true, openedPositions }
    }

    const step = mapState.leverSequenceProgress.length
    appendLog(run, pid, `Levier ${step}/${puzzle.order.length} — continuez la séquence.`)
    return { ok: true, puzzleProgress: true, step, total: puzzle.order.length, openedPositions: [] }
  }

  // ── Levier standard ──────────────────────────────────────────────────────
  mapState.levers[leverId] = true
  if (lever.opens) {
    // le levier d'un obstacle : un pont-levis s'abaisse, une grille se lève
    const target = openByLever(run, me.mapId, mapState, lever)
    const what = target?.kind === 'drawbridge' ? 'le pont-levis s’abaisse' : 'la grille se lève'
    if (target) tellFloor(run, me.mapId, `${me.name} tire un levier : ${what}.`)
    else appendLog(run, pid, 'Levier actionné : rien ne bouge, c’était déjà ouvert.')
    return { ok: true, openedPositions: target ? [{ x: target.x, y: target.y }] : [], ...(target ? { opened: target.kind ?? target.type } : {}) }
  }
  const openedPositions = []
  for (const pos of lever.opensWalls ?? []) {
    const row = mapState.tiles[pos.y]
    if (row && row[pos.x] === '#') {
      mapState.tiles[pos.y] = row.substring(0, pos.x) + '.' + row.substring(pos.x + 1)
      openedPositions.push({ x: pos.x, y: pos.y })
    }
  }
  if (lever.cache) {
    // la cache s'ouvre : son coffre apparaît, et on voit où
    let spot = { ...lever.cache }
    if (lever.buried) {
      // une dalle se soulève : si quelqu'un ou quelque chose s'y tient, le coffre remonte juste à côté
      const taken = new Set()
      for (const entity of [mapState.exit, mapState.secretPortal, mapState.backPortal, mapState.campPortal, ...mapState.npcs, ...mapState.chests, ...mapState.resources, ...(mapState.obstacles ?? []), ...mapState.traps.filter((trap) => !trap.triggered), ...mapState.enemies.filter((enemy) => enemy.alive), ...leversOf(map, mapState), ...coopCells(mapState), ...playersOnMap(run, me.mapId).map((player) => player.position)]) {
        if (entity) taken.add(toKey(entity.x, entity.y))
      }
      if (taken.has(toKey(spot.x, spot.y))) spot = findNearestWalkable(mapOf(run, me.mapId), spot.x, spot.y, taken, mapState.tiles)
    }
    mapState.chests.push({ id: uid('chest_cache'), x: spot.x, y: spot.y, opened: false, icon: CHEST_ICON, rarityBias: 'rare', reward: true, beacon: true })
    if (!isHardcoreFog(run)) {
      for (const key of [toKey(spot.x, spot.y), ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => toKey(spot.x + dx, spot.y + dy))]) {
        if (!mapState.discovered.includes(key)) mapState.discovered.push(key)
      }
    }
    const where = whereFrom(mapOf(run, me.mapId), me.position, spot)
    appendLog(run, pid, lever.buried
      ? `Levier actionné : une dalle se soulève sur un coffre enfoui, ${where}. Une colonne de lumière le signale.`
      : `Levier actionné : un pan de mur glisse sur une cache, ${where}. Une colonne de lumière la signale.`)
    return { ok: true, openedPositions, cache: spot, where, ...(lever.buried ? { buried: true } : {}) }
  }
  appendLog(run, pid, `Levier actionné : un passage secret s'ouvre dans la pierre.`)
  return { ok: true, openedPositions }
}

function addMaterial(run, pid, material, amount) {
  const me = playerOf(run, pid)
  me.materials[material] = (me.materials[material] ?? 0) + amount
}

function addInventoryItem(run, pid, item) {
  const me = playerOf(run, pid)
  if (item.kind === 'consumable') {
    const existing = me.inventory.find(
      // (les rations ne s'empilent qu'entre rations du même étage)
      (entry) => entry.kind === 'consumable' && entry.effect === item.effect && entry.rarity === item.rarity && entry.floorMapId === item.floorMapId,
    )
    if (existing) {
      existing.quantity += item.quantity
      return
    }
  }
  me.inventory.push(item)
}

function removeInventoryItem(run, pid, itemId) {
  const me = playerOf(run, pid)
  const index = me.inventory.findIndex((item) => item.id === itemId)
  if (index >= 0) {
    me.inventory.splice(index, 1)
  }
}

function recordQuestKill(run, pid, templateId) {
  const me = playerOf(run, pid)
  me.quests.killCounts[templateId] = (me.quests.killCounts[templateId] ?? 0) + 1
}

export function availableQuestsForNpc(run, pid, npcId) {
  const me = playerOf(run, pid)
  return QUESTS.filter((quest) => quest.npcId === npcId && !me.quests.completed.includes(quest.id))
}

export function acceptQuest(run, pid, questId) {
  const me = playerOf(run, pid)
  const quest = getQuestById(questId)
  if (!quest) {
    return { ok: false, reason: 'Quete introuvable.' }
  }
  if (me.quests.active.includes(questId) || me.quests.completed.includes(questId)) {
    return { ok: false, reason: 'Quete deja acceptee.' }
  }
  me.quests.active.push(questId)
  me.quests.baselines ??= {}
  me.quests.baselines[questId] = me.quests.perfectForges ?? 0
  appendLog(run, pid, `Nouvelle quete acceptee : ${quest.name}.`)
  return { ok: true }
}

export function questProgress(run, pid, questId) {
  const me = playerOf(run, pid)
  const quest = getQuestById(questId)
  if (!quest) {
    return { current: 0, target: 1 }
  }
  const objective = quest.objective
  switch (objective.type) {
    case 'forge_perfect_item': {
      const baseline = me.quests.baselines?.[questId] ?? 0
      const done = Math.max(0, (me.quests.perfectForges ?? 0) - baseline)
      return { current: Math.min(done, objective.amount), target: objective.amount }
    }
    case 'collect_material': {
      const current = Math.min(me.materials[objective.material] ?? 0, objective.amount)
      return { current, target: objective.amount }
    }
    case 'upgrade_equipment': {
      const items = [
        me.equipment.weapon,
        me.equipment.armor,
        me.equipment.trinket,
        ...me.inventory,
      ]
      const reached = items.some(
        (item) => item?.kind === 'equipment' && (item.enhancementLevel ?? 0) >= objective.enhancementLevel,
      )
      return { current: reached ? 1 : 0, target: 1 }
    }
    case 'discover_secret_room': {
      const found = me.discoveredSecretRooms.includes(objective.mapId)
      return { current: found ? 1 : 0, target: 1 }
    }
    case 'find_shrine': {
      // un autel lunaire trouvé (ou sa bénédiction déjà reçue), où qu'il se soit caché
      return { current: me.shrineFound || me.lunarBlessingReceived ? 1 : 0, target: 1 }
    }
    case 'defeat_boss': {
      const defeated = (me.quests.killCounts[objective.templateId] ?? 0) > 0
      return { current: defeated ? 1 : 0, target: 1 }
    }
    case 'defeat_enemy_count': {
      const current = objective.templateIds.reduce(
        (sum, templateId) => sum + (me.quests.killCounts[templateId] ?? 0),
        0,
      )
      return { current: Math.min(current, objective.amount), target: objective.amount }
    }
    case 'reach_level': {
      return { current: Math.min(me.level, objective.level), target: objective.level }
    }
    default:
      return { current: 0, target: 1 }
  }
}

export function isQuestComplete(run, pid, questId) {
  const { current, target } = questProgress(run, pid, questId)
  return current >= target
}

export function turnInQuest(run, pid, questId) {
  const me = playerOf(run, pid)
  if (!me.quests.active.includes(questId)) {
    return { ok: false, reason: 'Quete non acceptee.' }
  }
  const quest = getQuestById(questId)
  if (!quest || !isQuestComplete(run, pid, questId)) {
    return { ok: false, reason: 'Objectif non atteint.' }
  }

  if (quest.objective.type === 'collect_material') {
    addMaterial(run, pid, quest.objective.material, -quest.objective.amount)
  }

  const rewards = quest.rewards
  const grantedMaterials = []
  const grantedItems = []
  if (rewards.gold) {
    me.gold += rewards.gold
  }
  for (const [material, amount] of Object.entries(rewards.materials ?? {})) {
    addMaterial(run, pid, material, amount)
    grantedMaterials.push({ material, quantity: amount })
  }
  for (const consumable of rewards.consumables ?? []) {
    const quantity = consumable.quantity ?? 1
    for (let i = 0; i < quantity; i += 1) {
      const instance = { id: uid('consumable'), kind: 'consumable', ...consumable }
      addInventoryItem(run, pid, instance)
      grantedItems.push(instance)
    }
  }
  if (rewards.loot) {
    const item = buildLootItem({ run, pid,
      isBoss: true,
      forcedRarity: rewards.loot.forcedRarity ?? null,
      forcedSlot: rewards.loot.forcedSlot ?? null,
      // une récompense de quête est personnelle : son arme convient à celui qui la reçoit
      forWielder: pid,
    })
    addInventoryItem(run, pid, item)
    grantedItems.push(item)
  }

  me.quests.active = me.quests.active.filter((id) => id !== questId)
  me.quests.completed.push(questId)
  appendLog(run, pid, `Quete accomplie : ${quest.name}.`)
  return {
    ok: true,
    questName: quest.name,
    rewards: {
      gold: rewards.gold ?? 0,
      materials: grantedMaterials,
      items: grantedItems,
    },
  }
}

/** Pourquoi une classe ne peut pas équiper cette arme, en une phrase. */
export function wieldRefusal(classId, item) {
  const className = CLASS_BY_ID[classId]?.name ?? 'Ce personnage'
  const type = WEAPON_TYPES[item?.weaponType]
  return type ? `${className} ne manie pas les ${type.plural}.` : `${className} ne peut pas manier cette arme.`
}

export function equipItem(run, pid, itemId) {
  const me = playerOf(run, pid)
  const item = me.inventory.find((entry) => entry.id === itemId)
  if (!item || item.kind !== 'equipment') {
    return { ok: false, reason: 'Objet non equipable.' }
  }
  if (!canWield(me.classId, item)) {
    return { ok: false, reason: wieldRefusal(me.classId, item) }
  }

  const previous = me.equipment[item.slot]
  if (previous) {
    addInventoryItem(run, pid, previous)
  }
  me.equipment[item.slot] = item
  removeInventoryItem(run, pid, item.id)
  syncVitals(run, pid, false)
  appendLog(run, pid, `Equipe: ${item.name} (${RARITIES[item.rarity].label}).`)
  return { ok: true, item }
}

export function unequipItem(run, pid, slot) {
  const me = playerOf(run, pid)
  const item = me.equipment[slot]
  if (!item) {
    return { ok: false, reason: 'Aucun equipement sur ce slot.' }
  }
  me.equipment[slot] = null
  addInventoryItem(run, pid, item)
  syncVitals(run, pid, false)
  appendLog(run, pid, `Retire: ${item.name}.`)
  return { ok: true, item }
}

/* ───────── Le campement et ses bâtiments ───────── */

/** Les artisans qui n'ont pas encore rejoint ce campement : ceux qu'on peut croiser sur une nouvelle carte. */
function artisansToFind(camp) {
  if (!camp?.buildings) return []
  return ARTISAN_IDS.filter((id) => (camp.buildings[ARTISANS[id].building]?.level ?? 0) < 1)
}

/** Un campement lu dans une sauvegarde, remis d'aplomb : tous les bâtiments connus, à un niveau valide. */
function soundCamp(raw) {
  const camp = createCamp()
  for (const id of BUILDING_IDS) {
    const def = BUILDINGS[id]
    const saved = raw?.buildings?.[id]
    const level = Number.isInteger(saved?.level) ? clamp(saved.level, def.start, def.maxLevel) : def.start
    const paid = {}
    for (const [material, needed] of Object.entries(def.levels[level + 1]?.cost ?? {})) {
      const given = saved?.paid?.[material]
      if (Number.isInteger(given) && given > 0) paid[material] = Math.min(given, needed)
    }
    camp.buildings[id] = { level, paid }
  }
  // (la vieille malle — l'ancien coffre commun : des objets, chacun une fois ; on ne jette rien de ce qui s'y trouve)
  const stored = new Set()
  camp.storage = (Array.isArray(raw?.storage) ? raw.storage : []).filter((item) => {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || stored.has(item.id)) return false
    stored.add(item.id)
    return true
  })
  return camp
}

/**
 * Le campement d'une campagne commencée avant les bâtiments : elle reçoit ceux qu'elle a déjà
 * mérités — ceux dont l'artisan se trouvait sur une carte qu'elle a terminée.
 */
function campFromProgress(run) {
  const camp = createCamp()
  let done = 0
  for (const [mapId, state] of Object.entries(run.world?.maps ?? {})) {
    const index = MAP_ORDER.indexOf(mapId)
    if (index >= 0) done = Math.max(done, state?.bossDefeated ? index + 1 : index)
  }
  for (const id of ARTISAN_IDS) {
    if (done > ARTISANS[id].fromMap) camp.buildings[ARTISANS[id].building].level = 1
  }
  return camp
}

/**
 * Le coffre commun a laissé sa place à la table d'enchantement. Ce qu'une ancienne campagne avait
 * déjà apporté au chantier de son prochain niveau (`oldChest.paid`) revient au premier joueur ; ce
 * qu'il contenait reste dans la vieille malle (`camp.storage`), où l'on ne fait plus que reprendre.
 */
function refundOldChest(run, oldChest) {
  const first = playerList(run)[0]
  if (!first || !oldChest?.paid || typeof oldChest.paid !== 'object') return
  for (const [material, given] of Object.entries(oldChest.paid)) {
    if (!Object.hasOwn(MATERIAL_LABELS, material) || !Number.isInteger(given) || given <= 0) continue
    first.materials ??= createMaterialBag()
    first.materials[material] = (first.materials[material] ?? 0) + Math.min(given, 99)
  }
}

/** Le niveau du bâtiment `buildingId` au campement de la campagne (0 : pas encore ouvert). */
export function buildingLevelOf(run, buildingId) {
  const level = run?.world?.camp?.buildings?.[buildingId]?.level
  // (une campagne encore sans campement : la tente, elle, est toujours là)
  return Number.isInteger(level) ? level : (BUILDINGS[buildingId]?.start ?? 0)
}

/** L'artisan `artisanId` a-t-il rejoint le campement (son bâtiment est ouvert) ? */
export function artisanAtCamp(run, artisanId) {
  const artisan = ARTISANS[artisanId]
  return Boolean(artisan) && buildingLevelOf(run, artisan.building) >= 1
}

/**
 * Ouvre le bâtiment `buildingId` (niveau 1) s'il ne l'est pas déjà ; son artisan, s'il en a un, quitte
 * les cartes où il attendait. Rend true s'il vient de s'ouvrir.
 */
export function unlockBuilding(run, buildingId) {
  const def = BUILDINGS[buildingId]
  if (!def) return false
  run.world.camp ??= createCamp()
  const building = (run.world.camp.buildings[buildingId] ??= { level: 0, paid: {} })
  if (building.level >= 1) return false
  building.level = 1
  building.paid = {}
  callArtisansHome(run)
  return true
}

/** Les artisans déjà installés au campement n'attendent plus sur aucune carte : ni PNJ, ni cage, ni geôlier. */
function callArtisansHome(run) {
  const home = new Set(ARTISAN_IDS.filter((id) => artisanAtCamp(run, id)))
  if (!home.size) return
  for (const mapState of Object.values(run.world.maps ?? {})) {
    if (!(mapState.npcs ?? []).some((npc) => home.has(npc.artisan))) continue
    mapState.npcs = mapState.npcs.filter((npc) => !home.has(npc.artisan))
    // (sa cage, sur une carte quittée sans l'ouvrir : plus rien à y faire)
    if (home.has(mapState.event?.artisan) && mapState.event.status !== 'done') {
      for (const enemy of mapState.enemies ?? []) delete enemy.jailer
      mapState.event = null
    }
  }
}

/**
 * Un artisan qu'on ne peut plus croiser nulle part rejoint le campement de lui-même : il n'attend sur
 * aucune carte, et toutes celles où il aurait pu attendre sont déjà tracées. C'est le sort d'une
 * campagne qui a tout exploré avant l'arrivée d'un nouvel artisan (l'enchanteresse).
 */
function seatStrandedArtisans(run) {
  const maps = run.world?.maps ?? {}
  for (const id of artisansToFind(run.world?.camp)) {
    const artisan = ARTISANS[id]
    const waits = Object.values(maps).some((state) => (state?.npcs ?? []).some((npc) => npc.artisan === id))
    const mapsLeft = MAP_ORDER.some((mapId, index) => index >= artisan.fromMap && !maps[mapId])
    if (!waits && !mapsLeft) welcomeArtisan(run, id)
  }
}

/** L'artisan `artisanId` rejoint le campement : son bâtiment ouvre, il quitte toutes les cartes, le groupe l'apprend. */
function welcomeArtisan(run, artisanId) {
  const artisan = ARTISANS[artisanId]
  unlockBuilding(run, artisan.building)
  for (const player of playerList(run)) {
    if (!player.away) writeLog(run, player.id, artisan.freed)
  }
  return { artisan: artisanId, building: artisan.building }
}

/** `pid` rend à l'artisan `npcId` le service qu'il demande (des matériaux) : il rejoint le campement. */
export function helpArtisan(run, pid, npcId) {
  const me = playerOf(run, pid)
  if (combatOf(run, pid) || me.dead || me.phase === 'hub') return { ok: false, reason: 'Pas maintenant.' }
  const mapState = currentMapState(run, pid)
  const npc = (mapState.npcs ?? []).find((entry) => entry.id === npcId && entry.role === 'artisan')
  const artisan = ARTISANS[npc?.artisan]
  if (!npc || artisan?.way !== 'quest') return { ok: false, reason: 'Personne à aider ici.' }
  if (!withinReach(run, pid, npc)) return { ok: false, reason: 'Approche-toi.' }
  const short = Object.entries(artisan.wants).find(([material, quantity]) => (me.materials[material] ?? 0) < quantity)
  if (short) return { ok: false, reason: `Il te manque : ${MATERIAL_LABELS[short[0]] ?? short[0]} (${me.materials[short[0]] ?? 0}/${short[1]}).` }
  for (const [material, quantity] of Object.entries(artisan.wants)) me.materials[material] -= quantity
  return { ok: true, npcId, ...welcomeArtisan(run, artisan.id) }
}

/**
 * Où en est le bâtiment `buildingId`, vu par `pid` : { level, maxLevel, next, cost, paid, missing, mine, canGive }.
 *   next    : le niveau suivant, ou null (au maximum, ou pas encore ouvert par son artisan)
 *   cost    : ce que demande ce niveau ; paid : ce que le groupe a déjà apporté ; missing : ce qu'il reste
 *   mine    : ce que `pid` peut apporter tout de suite ; canGive : en a-t-il au moins un peu
 */
export function buildingPlanOf(run, pid, buildingId) {
  const def = BUILDINGS[buildingId]
  if (!def) return null
  const level = buildingLevelOf(run, buildingId)
  // (un bâtiment à artisan ne se bâtit pas : il attend son artisan)
  const next = level >= def.maxLevel || (level < 1 && !def.build) ? null : level + 1
  const cost = next ? def.levels[next].cost : {}
  const saved = run.world?.camp?.buildings?.[buildingId]?.paid ?? {}
  const me = pid ? playerOf(run, pid) : null
  const paid = {}
  const missing = {}
  const mine = {}
  for (const [material, needed] of Object.entries(cost)) {
    paid[material] = Math.min(needed, saved[material] ?? 0)
    if (paid[material] < needed) missing[material] = needed - paid[material]
    const give = Math.min(missing[material] ?? 0, me?.materials?.[material] ?? 0)
    if (give > 0) mine[material] = give
  }
  return { level, maxLevel: def.maxLevel, next, cost, paid, missing, mine, canGive: Object.keys(mine).length > 0 }
}

/**
 * `pid` apporte au chantier du bâtiment `buildingId` tout ce qu'il peut de ce qui manque. Quand tout
 * y est, le bâtiment monte d'un niveau. Au campement seulement.
 */
export function contributeToBuilding(run, pid, buildingId) {
  const me = playerOf(run, pid)
  const def = BUILDINGS[buildingId]
  const plan = buildingPlanOf(run, pid, buildingId)
  if (!plan) return { ok: false, reason: 'Bâtiment inconnu.' }
  if (me.phase !== 'hub') return { ok: false, reason: 'Les chantiers se mènent au campement.' }
  if (plan.next == null) {
    return { ok: false, reason: plan.level >= plan.maxLevel ? 'Ce bâtiment ne peut pas être meilleur.' : 'Ce bâtiment attend son artisan.' }
  }
  if (!plan.canGive) return { ok: false, reason: 'Tu n’as rien de ce qu’il manque.' }
  run.world.camp ??= createCamp()
  const building = (run.world.camp.buildings[buildingId] ??= { level: 0, paid: {} })
  for (const [material, quantity] of Object.entries(plan.mine)) {
    me.materials[material] -= quantity
    building.paid[material] = (building.paid[material] ?? 0) + quantity
  }
  const done = Object.entries(plan.cost).every(([material, needed]) => (building.paid[material] ?? 0) >= needed)
  if (done) {
    building.level = plan.next
    building.paid = {}
    const line = plan.next === 1 ? `${def.name} : bâti.` : `${def.name} : niveau ${plan.next}.`
    for (const player of playerList(run)) {
      if (!player.away) writeLog(run, player.id, line)
    }
  } else {
    appendLog(run, pid, `${def.name} : matériaux apportés au chantier.`)
  }
  return { ok: true, buildingId, given: plan.mine, level: building.level, built: done }
}

/** Pourquoi `pid` ne peut pas se servir du bâtiment `buildingId` au niveau `level`, ou null s'il le peut. */
function buildingRefusal(run, buildingId, level = 1) {
  const def = BUILDINGS[buildingId]
  const have = buildingLevelOf(run, buildingId)
  if (have >= level) return null
  if (have < 1) return `${def.name} : pas encore au campement.`
  return `${def.name} : niveau ${level} requis.`
}

/** Combien de pièces sort une fabrication au bâtiment `buildingId`, à son niveau actuel. */
export function campBatchOf(run, buildingId) {
  const def = BUILDINGS[buildingId]
  let batch = 1
  for (let level = 1; level <= buildingLevelOf(run, buildingId); level += 1) batch = def?.levels[level]?.batch ?? batch
  return batch
}

/** Au campement, la forge doit être ouverte pour travailler une pièce (ailleurs, c'est un PNJ qui s'en charge). */
function forgeRefusal(run, pid) {
  return playerOf(run, pid).phase === 'hub' ? buildingRefusal(run, 'forge') : null
}

/**
 * La vieille malle du campement : ce que contenait le coffre commun d'une ancienne campagne
 * ({ used, items }). On n'y range plus rien (l'utilisateur, le 2026-12-17 : pas de stockage commun) ;
 * elle disparaît une fois vidée.
 */
export function campStorageOf(run) {
  const items = run?.world?.camp?.storage ?? []
  return { used: items.length, items }
}

/** `pid` reprend l'objet `itemId` de la vieille malle dans son sac. */
export function takeStoredItem(run, pid, itemId) {
  const me = playerOf(run, pid)
  if (me.phase !== 'hub') return { ok: false, reason: 'La malle est au campement.' }
  const storage = run.world?.camp?.storage ?? []
  const index = storage.findIndex((item) => item.id === itemId)
  if (index < 0) return { ok: false, reason: 'Cet objet n’est plus dans la malle.' }
  const [item] = storage.splice(index, 1)
  addInventoryItem(run, pid, item)
  return { ok: true, item }
}

/* ───────── La table d'enchantement : refondre les bonus d'une pièce ───────── */

/** Le rang d'une rareté parmi celles qui portent des bonus aléatoires (−1 : elle n'en porte pas). */
function reforgeRank(rarity) {
  return REFORGE_RULES.rarities.indexOf(rarity)
}

/** Les bonus aléatoires de `item`, un par ligne : [{ key, value, text }] (les pierres serties n'en sont pas). */
function bonusLinesOf(item) {
  return Object.keys(item?.bonusStats ?? {}).map((key, index) => ({ key, value: item.bonusStats[key], text: item.affixes?.[index] ?? '' }))
}

/** Un tirage en attente lu dans une sauvegarde est-il entier ? */
function soundPendingReforge(pending) {
  return typeof pending?.itemId === 'string' && Array.isArray(pending.rolls) && pending.rolls.length === 2 &&
    pending.rolls.every((roll) => roll && Array.isArray(roll.affixes) && (roll.bonusStats === null || typeof roll.bonusStats === 'object'))
}

/** Un tirage de refonte pour `item` : le bonus gardé (`kept`) en tête, les autres tirés à neuf. */
function rollReforge(run, pid, item, kept) {
  const total = bonusCountForRarity(item.rarity)
  const fresh = rollEquipmentBonuses(run, pid, item.rarity, { count: total - (kept ? 1 : 0), without: kept ? [kept.key] : [] })
  const bonusStats = { ...(kept ? { [kept.key]: kept.value } : {}), ...(fresh.bonusStats ?? {}) }
  const affixes = [...(kept ? [kept.text] : []), ...fresh.affixes]
  return { bonusStats: affixes.length ? bonusStats : null, affixes }
}

/** Pose le tirage `roll` sur `item` : ses bonus aléatoires, et sa valeur, qui suit leur nombre. */
function setRandomBonuses(item, roll) {
  const before = item.affixes?.length ?? 0
  item.bonusStats = roll.bonusStats ? { ...roll.bonusStats } : null
  item.affixes = [...roll.affixes]
  item.value = Math.max(0, (item.value ?? 0) + (item.affixes.length - before) * 24)
}

/**
 * Ce que `pid` peut faire de la pièce `itemId` à la table d'enchantement :
 *   { level, lines, stones, canLock, twoRolls, pending }
 *   lines   : ses bonus aléatoires du moment ([{ key, text }])
 *   stones  : une entrée par rareté de pierre ({ rarity, material, owned, fits }) ; `fits` : elle vaut pour cette pièce
 *   canLock : la table sait garder un bonus, et la pièce peut en porter plus d'un
 *   twoRolls: la table montre deux tirages
 *   pending : le choix qui reste à faire pour cette pièce ([[textes], [textes]]), ou null
 * null si la pièce n'est pas de celles qu'on refond.
 */
export function reforgePlanOf(run, pid, itemId) {
  const me = playerOf(run, pid)
  const item = findItemAnywhere(run, pid, itemId)
  const rank = item?.kind === 'equipment' ? reforgeRank(item.rarity) : -1
  if (rank < 0) return null
  const level = buildingLevelOf(run, 'enchanting')
  const pending = me.pendingReforge?.itemId === itemId ? me.pendingReforge.rolls.map((roll) => [...roll.affixes]) : null
  return {
    level,
    lines: bonusLinesOf(item).map(({ key, text }) => ({ key, text })),
    stones: REFORGE_RULES.rarities.map((rarity, index) => ({ rarity, material: reforgeStoneKey(rarity), owned: me.materials[reforgeStoneKey(rarity)] ?? 0, fits: index >= rank })),
    canLock: level >= ENCHANTING_LEVELS.lock && (RARITY_BONUS_RULES[item.rarity]?.max ?? 0) > 1,
    twoRolls: level >= ENCHANTING_LEVELS.twoRolls,
    pending,
  }
}

/**
 * `pid` refond la pièce `itemId` avec une pierre de rareté `stoneRarity` : ses bonus aléatoires
 * s'effacent, et la pièce en reçoit autant que sa rareté en prévoit. La pierre est consommée ; pas
 * de retour en arrière. Ni les pierres serties, ni l'effet propre d'une pièce unique, ni le niveau
 * de forge ne bougent. Au campement, à la table d'enchantement.
 *   lockKey : le bonus à garder tel quel (table de niveau 2, pièce qui peut en porter plusieurs)
 * À partir du niveau 3, deux tirages sortent : la pièce porte le premier, et `chooseReforge` permet
 * de lui préférer le second.
 */
export function reforgeItem(run, pid, itemId, stoneRarity, lockKey = null) {
  const me = playerOf(run, pid)
  if (me.phase !== 'hub') return { ok: false, reason: 'La table d’enchantement est au campement.' }
  const closed = buildingRefusal(run, 'enchanting')
  if (closed) return { ok: false, reason: closed }
  const item = findItemAnywhere(run, pid, itemId)
  if (!item || item.kind !== 'equipment') return { ok: false, reason: 'Objet introuvable.' }
  const rank = reforgeRank(item.rarity)
  if (rank < 0) return { ok: false, reason: 'Cette pièce ne porte pas de bonus à refondre.' }
  const stoneRank = reforgeRank(stoneRarity)
  if (stoneRank < 0) return { ok: false, reason: 'Pierre inconnue.' }
  if (stoneRank < rank) return { ok: false, reason: `Il faut une ${MATERIAL_LABELS[reforgeStoneKey(item.rarity)].toLowerCase()}, ou meilleure.` }
  const stone = reforgeStoneKey(stoneRarity)
  if ((me.materials[stone] ?? 0) < 1) return { ok: false, reason: `Tu n’as pas de ${MATERIAL_LABELS[stone].toLowerCase()}.` }
  let kept = null
  if (lockKey != null) {
    const locked = buildingRefusal(run, 'enchanting', ENCHANTING_LEVELS.lock)
    if (locked) return { ok: false, reason: locked }
    if ((RARITY_BONUS_RULES[item.rarity]?.max ?? 0) < 2) return { ok: false, reason: 'Cette pièce ne porte qu’un bonus : rien à garder.' }
    kept = bonusLinesOf(item).find((line) => line.key === lockKey) ?? null
    if (!kept) return { ok: false, reason: 'Ce bonus n’est plus sur la pièce.' }
  }

  me.materials[stone] -= 1
  const before = [...(item.affixes ?? [])]
  const twoRolls = buildingLevelOf(run, 'enchanting') >= ENCHANTING_LEVELS.twoRolls
  const rolls = [rollReforge(run, pid, item, kept), ...(twoRolls ? [rollReforge(run, pid, item, kept)] : [])]
  setRandomBonuses(item, rolls[0])
  if (twoRolls) me.pendingReforge = { itemId, rolls }
  else delete me.pendingReforge
  syncVitals(run, pid, false)
  appendLog(run, pid, `Refonte : ${itemDisplayName(item)} — ${item.affixes.join(', ') || 'aucun bonus'}.`)
  return { ok: true, itemId, stone, before, rolls: rolls.map((roll) => [...roll.affixes]), choose: twoRolls, ...(kept ? { kept: kept.key } : {}) }
}

/**
 * Après une refonte à deux tirages : `pid` garde le tirage `index` (0 : celui que la pièce porte
 * déjà ; 1 : l'autre). Si la pièce a changé entre-temps (transcendée, perdue), il n'y a plus rien à choisir.
 */
export function chooseReforge(run, pid, index) {
  const me = playerOf(run, pid)
  const pending = me.pendingReforge
  if (!pending) return { ok: false, reason: 'Aucun tirage à choisir.' }
  delete me.pendingReforge
  const item = findItemAnywhere(run, pid, pending.itemId)
  const untouched = item && JSON.stringify(item.bonusStats ?? null) === JSON.stringify(pending.rolls[0].bonusStats ?? null)
  if (!untouched) return { ok: false, reason: 'Cette pièce a changé depuis la refonte.' }
  if (index === 1) {
    setRandomBonuses(item, pending.rolls[1])
    syncVitals(run, pid, false)
    appendLog(run, pid, `Refonte : ${itemDisplayName(item)} — second tirage gardé : ${item.affixes.join(', ') || 'aucun bonus'}.`)
  }
  return { ok: true, itemId: pending.itemId, kept: index === 1 ? 1 : 0, affixes: [...(item.affixes ?? [])] }
}

/* ───────── La ceinture d'outils et la récolte ───────── */

/** Le rang de l'outil `toolId` à la ceinture de `pid` (0 : il ne l'a pas). */
export function toolTierOf(run, pid, toolId) {
  const tier = playerOf(run, pid)?.tools?.[toolId]
  return Number.isInteger(tier) ? clamp(tier, 0, TOOL_MAX_TIER) : 0
}

/** Une ceinture remise d'aplomb : tous les outils connus, à un rang valide, jamais sous celui du départ. */
function soundTools(tools) {
  const belt = {}
  for (const id of TOOL_IDS) {
    const tier = Number.isInteger(tools?.[id]) ? tools[id] : 0
    belt[id] = clamp(Math.max(tier, TOOLS[id].start), 0, TOOL_MAX_TIER)
  }
  return belt
}

/**
 * Ce que coûte à `pid` le prochain rang de l'outil `toolId` (ou sa fabrication, s'il ne l'a pas) :
 * { tier, next, cost, enough } — `next` vaut null au dernier rang. Null pour un outil inconnu.
 */
export function toolUpgradeOf(run, pid, toolId) {
  const tool = TOOLS[toolId]
  if (!tool) return null
  const me = playerOf(run, pid)
  const tier = toolTierOf(run, pid, toolId)
  if (tier >= TOOL_MAX_TIER) return { tier, next: null, cost: {}, enough: false, forge: 0 }
  const next = tier + 1
  const cost = next === 1 ? (tool.craft ?? {}) : (TOOL_UPGRADE_COSTS[next] ?? {})
  const enough = Object.entries(cost).every(([material, quantity]) => (me.materials[material] ?? 0) >= quantity)
  // (le niveau de forge qu'il faut pour ce rang ; 0 quand celle du campement suffit déjà)
  const needed = Math.max(1, FORGE_TOOL_TIERS.findIndex((top) => top >= next))
  return { tier, next, cost, enough, forge: buildingLevelOf(run, 'forge') >= needed ? 0 : needed }
}

/** `pid` fabrique l'outil `toolId` ou le passe au rang suivant, à la forge du campement. */
export function upgradeTool(run, pid, toolId) {
  const me = playerOf(run, pid)
  const plan = toolUpgradeOf(run, pid, toolId)
  if (!plan) {
    return { ok: false, reason: 'Outil inconnu.' }
  }
  if (me.phase !== 'hub') {
    return { ok: false, reason: 'Les outils se forgent au campement.' }
  }
  if (plan.next == null) {
    return { ok: false, reason: 'Cet outil ne peut pas être meilleur.' }
  }
  if (plan.forge) {
    return { ok: false, reason: buildingRefusal(run, 'forge', plan.forge) }
  }
  if (!plan.enough) {
    return { ok: false, reason: 'Materiaux insuffisants.' }
  }
  for (const [material, quantity] of Object.entries(plan.cost)) {
    me.materials[material] -= quantity
  }
  me.tools = { ...soundTools(me.tools), [toolId]: plan.next }
  appendLog(run, pid, plan.tier ? `Forge : ${toolLabel(toolId, plan.next)}.` : `Fabriqué : ${toolLabel(toolId, plan.next)}.`)
  return { ok: true, toolId, tier: plan.next }
}

/**
 * Comment `pid` récolterait la ressource `resource` : l'outil, le temps qu'il lui faut (`seconds`), ce
 * qui est déjà fait (`progress`, de 0 à 1 — le travail de n'importe qui), ce qu'il lui reste (`left`,
 * en secondes) et s'il y est en ce moment (`working`). `bare` : à mains nues, faute d'outil. `reason` :
 * pourquoi il ne peut pas (outil manquant ou d'un rang trop bas), sinon null. Null pour une ressource inconnue.
 */
export function harvestPlan(run, pid, resource) {
  const table = WORK_TABLE[resource?.type]
  if (!table) return null
  const tier = toolTierOf(run, pid, table.tool)
  const need = table.minTier ?? 1
  const bare = tier < 1 && Boolean(table.bare)
  let reason = null
  if (tier < 1 && !table.bare) reason = `Il te faut une ${TOOLS[table.tool].name.toLowerCase()}.`
  else if (!bare && tier < need) reason = `Il te faut une ${toolLabel(table.tool, need).toLowerCase()}.`
  const seconds = harvestSecondsAt(resource.type, tier) ?? table.seconds
  const progress = clamp(Number(resource.progress) || 0, 0, 1)
  const left = Math.round(seconds * (1 - progress) * 10) / 10
  // (ce qui brûle part d'un coup pour qui porte du feu)
  const burn = Boolean(table.burns) && (playerOf(run, pid)?.visionBoostSteps ?? 0) > 0
  return { tool: table.tool, tier, bare, seconds, progress, left, working: Boolean(resource.workers?.includes(pid)), reason: burn ? null : reason, ...(burn ? { burn } : {}) }
}

/**
 * Le temps, en secondes, que demande une ressource de type `type` avec son outil au rang `tier`
 * (0 : sans l'outil — à mains nues si la ressource le permet, sinon null).
 */
export function harvestSecondsAt(type, tier) {
  const table = WORK_TABLE[type]
  if (!table) return null
  if (tier < 1) return table.bare ? table.bare.seconds : null
  const share = HARVEST_RULES.tierTime[Math.min(tier, HARVEST_RULES.tierTime.length - 1)] ?? 1
  return Math.round(table.seconds * share * 10) / 10
}

/**
 * Du bruit sur la carte `mapId`, à la case `at` : les monstres endormis à `range` pas ou moins se
 * réveillent (ceux qu'une flèche a endormis aussi). Rend leurs identifiants.
 */
function makeNoise(run, mapId, at, range) {
  const mapState = ensureMapState(run, mapId)
  const woke = []
  for (const enemy of mapState.enemies) {
    if (!enemy.alive || !enemy.asleep || enemyInCombat(run, mapId, enemy.id)) continue
    if (Math.abs(enemy.x - at.x) + Math.abs(enemy.y - at.y) > range) continue
    enemy.asleep = false
    if (enemy.lulled) {
      delete enemy.lulled
      delete mapClockOf(run, mapId).lulled?.[enemy.id]
    }
    woke.push(enemy.id)
  }
  return woke
}

/**
 * Le butin d'une ressource qui cède, toutes ses charges d'un coup : elles vont, l'une après l'autre, à
 * ceux de `pids` à tour de rôle (le premier d'abord) — ceux qui y travaillaient se la partagent. À mains
 * nues, la plante est abîmée : les butins rares tombent moins souvent pour celui-là.
 * Rend [{ pid, gained }], une ligne par joueur servi.
 */
function releaseHarvest(run, pids, resource, table) {
  const shares = /** @type {Map<string, Record<string, number>>} */ (new Map())
  for (let turn = 0; resource.charges > 0; turn += 1) {
    const pid = pids[turn % pids.length]
    const stats = derivedStats(run, pid)
    const rare = table.bare && toolTierOf(run, pid, table.tool) < 1 ? table.bare.rare : 1
    if (!shares.has(pid)) shares.set(pid, {})
    const aggregated = shares.get(pid)
    for (const drop of table.drops) {
      if (!chance(drop.chance < 1 ? drop.chance * rare : drop.chance)) continue
      const qty = randomInt(drop.min, drop.max) + Math.floor(randomInt(drop.min, drop.max) * stats.gatherBonus)
      const material = foundMaterial(run, pid, drop.material)
      addMaterial(run, pid, material, qty)
      aggregated[material] = (aggregated[material] ?? 0) + qty
    }
    resource.charges -= 1
  }
  return [...shares].map(([pid, aggregated]) => {
    const gained = Object.entries(aggregated).map(([material, quantity]) => ({ material, quantity }))
    if (table.cleared) {
      // un obstacle : ce qu'on lit, c'est qu'il a cédé (et ce qu'on y a ramassé au passage)
      appendLog(run, pid, gained.length ? `${table.cleared} (${gained.map((entry) => `+${entry.quantity} ${MATERIAL_LABELS[entry.material]}`).join(', ')})` : table.cleared)
    } else if (gained.length) {
      appendLog(run, pid, `Recolte ${table.name}: ${gained.map((entry) => `${entry.quantity} ${MATERIAL_LABELS[entry.material]}`).join(', ')}.`)
    } else {
      appendLog(run, pid, `Recolte ${table.name}: rien de notable.`)
    }
    return { pid, gained }
  })
}

/** La ressource que `pid` est en train de récolter, sur sa carte, ou null. */
function harvestSiteOf(run, pid) {
  const me = playerOf(run, pid)
  if (!me || me.phase === 'hub') return null
  return (run.world.maps[me.mapId]?.resources ?? []).find((resource) => resource.workers?.includes(pid)) ?? null
}

/** Ce que `pid` récolte en ce moment : { resource, plan } (voir harvestPlan), ou null. */
export function harvestingOf(run, pid) {
  const resource = harvestSiteOf(run, pid)
  return resource ? { resource, plan: harvestPlan(run, pid, resource) } : null
}

/**
 * Un coup d'outil de `pid` sur `resource`, pendant qu'il la récolte : il fait du bruit (les dormeurs
 * proches se réveillent) et, parfois, fait sauter un éclat en prime. Chaque écran y lève l'outil de
 * `pid` (`resource.hits` compte les coups, `resource.by` dit de qui est le dernier). Rend { crit, woke }.
 */
function harvestSwing(run, pid, resource, table) {
  resource.hits = (resource.hits ?? 0) + 1
  resource.by = pid
  const woke = table.noise ? makeNoise(run, playerOf(run, pid).mapId, resource, table.noise) : []
  if (woke.length) {
    appendLog(run, pid, woke.length > 1 ? 'Le bruit réveille des monstres endormis.' : 'Le bruit réveille un monstre endormi.')
  }
  let crit = null
  const lucky = chance(HARVEST_RULES.critChance)
  const drop = (table.crit ?? table.drops)[0]
  // (un obstacle qui ne donne rien n'a pas d'éclat à faire sauter)
  if (lucky && drop) {
    crit = { material: foundMaterial(run, pid, drop.material), quantity: randomInt(drop.min, drop.max) }
    addMaterial(run, pid, crit.material, crit.quantity)
    resource.crits = (resource.crits ?? 0) + 1
    appendLog(run, pid, `Coup heureux : ${crit.quantity} ${MATERIAL_LABELS[crit.material]} en prime.`)
  }
  return { crit, woke }
}

/**
 * Le plan de récolte de `pid` s'il est bien en mesure de travailler à `resource`, sur la carte `mapId`
 * (présent, debout, hors combat, à portée, avec l'outil qu'il faut) ; sinon null.
 */
function harvestWorkOf(run, pid, resource, mapId) {
  const me = run.players[pid]
  if (!me || me.away || me.dead || me.phase === 'hub' || me.mapId !== mapId || combatOf(run, pid)) return null
  if (!(resource.charges > 0) || !withinReach(run, pid, resource)) return null
  const plan = harvestPlan(run, pid, resource)
  return plan && !plan.reason ? plan : null
}

/**
 * La ressource cède : `pid` la finit, et ceux qui y travaillaient avec lui se partagent ses charges
 * (lui d'abord). Plus personne n'y travaille. Rend [{ pid, gained }], celui qui finit en premier.
 */
function finishHarvest(run, pid, resource, table) {
  const mapId = playerOf(run, pid).mapId
  const timers = clockOf(run).maps[mapId]?.harvests
  const others = (resource.workers ?? []).filter((id) => id !== pid && harvestWorkOf(run, id, resource, mapId))
  for (const worker of resource.workers ?? []) delete timers?.[worker]
  delete resource.workers
  delete resource.progress
  const shares = releaseHarvest(run, [pid, ...others], resource, table)
  // un obstacle : sa case s'ouvre ; un tertre : son coffre sort de terre
  if (table.obstacle || table.buried) clearWork(run, mapId, run.world.maps[mapId], resource, 'tool')
  return shares
}

/**
 * `pid` se met à récolter la ressource à sa portée (`target`, ou la première venue). La récolte prend
 * un temps (harvestPlan().seconds) pendant lequel il reste à l'ouvrage : c'est l'horloge du monde qui
 * la fait avancer et qui libère le butin (voir tickHarvests, et l'événement `harvested`). S'il fait
 * un pas, il s'arrête ; ce qui est fait reste fait, pour lui comme pour un autre — à plusieurs sur
 * la même ressource, on va plus vite, et ceux qui y sont quand elle cède se partagent ses charges.
 * Appuyer de nouveau ne change rien : marteler la touche n'accélère pas.
 * Le premier coup d'outil part tout de suite (bruit, éclat en prime).
 * Rend { ok, already, x, y, type, tool, bare, seconds, left, crit, woke }.
 */
export function startHarvest(run, pid, target = null) {
  const me = playerOf(run, pid)
  if (combatOf(run, pid) || me.dead || me.phase === 'hub') {
    return { ok: false, reason: 'Pas maintenant.' }
  }
  const resource = target && target.charges > 0 && withinReach(run, pid, target) ? target : nearbyResource(run, pid)
  if (!resource) {
    return { ok: false, reason: 'Aucune ressource à proximité.' }
  }
  const table = WORK_TABLE[resource.type]
  if (!table) {
    return { ok: false, reason: 'Ressource invalide.' }
  }
  const plan = harvestPlan(run, pid, resource)
  if (plan.burn) {
    // du feu en main : ronces et toiles flambent d'un coup
    stopHarvest(run, pid)
    clearWork(run, me.mapId, currentMapState(run, pid), resource, 'fire')
    appendLog(run, pid, `${table.name} : le feu n’en laisse rien. Le passage est libre.`)
    return { ok: true, already: false, burned: true, x: resource.x, y: resource.y, type: resource.type, tool: plan.tool, bare: false, seconds: 0, left: 0, crit: null, woke: [] }
  }
  if (plan.reason) {
    return { ok: false, reason: plan.reason, needsTool: plan.tool }
  }
  const site = { x: resource.x, y: resource.y, type: resource.type, tool: plan.tool, bare: plan.bare, seconds: plan.seconds, left: plan.left }
  if (plan.working) {
    return { ok: true, already: true, ...site, crit: null, woke: [] }
  }
  // une seule ressource à la fois
  stopHarvest(run, pid)
  resource.workers = [...(resource.workers ?? []), pid]
  const now = clockOf(run).t
  const mapClock = mapClockOf(run, me.mapId)
  mapClock.harvests ??= {}
  mapClock.harvests[pid] = { at: now, swingAt: now + HARVEST_RULES.swingMs }
  return { ok: true, already: false, ...site, ...harvestSwing(run, pid, resource, table) }
}

/** `pid` lâche sa récolte (il a fait un pas, ou il le demande). Ce qui est fait reste fait. Rend { ok, stopped }. */
export function stopHarvest(run, pid) {
  const resource = harvestSiteOf(run, pid)
  if (!resource) return { ok: true, stopped: false }
  resource.workers = resource.workers.filter((id) => id !== pid)
  if (!resource.workers.length) delete resource.workers
  delete clockOf(run).maps[playerOf(run, pid).mapId]?.harvests?.[pid]
  return { ok: true, stopped: true }
}

/**
 * Les récoltes en cours sur la carte : le temps passe pour chacun de ceux qui sont à l'ouvrage, au
 * rythme de son outil ; la ressource cède quand tout est fait, et ceux qui y travaillent se partagent
 * ses charges. Celui qui n'y est plus (parti, tombé, pris dans un combat, plus à portée) lâche sa récolte.
 */
function tickHarvests(run, mapId, mapState, mapClock, now, events) {
  const timers = (mapClock.harvests ??= {})
  const busy = new Set()
  for (const resource of mapState.resources ?? []) {
    if (!Array.isArray(resource.workers) || !resource.workers.length) continue
    const table = WORK_TABLE[resource.type]
    for (const pid of [...resource.workers]) {
      // (sans minuteur : il a quitté la carte, qui s'est vidée derrière lui — il n'y travaille plus)
      const timer = timers[pid]
      const plan = table && timer ? harvestWorkOf(run, pid, resource, mapId) : null
      if (!plan) {
        resource.workers = resource.workers.filter((id) => id !== pid)
        delete timers[pid]
        continue
      }
      busy.add(pid)
      resource.progress = Math.min(1, (Number(resource.progress) || 0) + Math.max(0, now - timer.at) / (plan.seconds * 1000))
      timer.at = now
      const done = resource.progress >= 1 - 1e-9
      // un coup d'outil à son rythme, et un dernier quand la ressource cède
      if (done || now >= timer.swingAt) {
        timer.swingAt = now + HARVEST_RULES.swingMs
        const { crit } = harvestSwing(run, pid, resource, table)
        if (crit) events.push({ type: 'harvestCrit', mapId, pid, x: resource.x, y: resource.y, crit })
      }
      if (!done) continue
      for (const worker of resource.workers) busy.delete(worker)
      for (const share of finishHarvest(run, pid, resource, table)) {
        events.push({ type: 'harvested', mapId, pid: share.pid, x: resource.x, y: resource.y, resourceType: resource.type, resourceName: table.name, gained: share.gained })
      }
      break
    }
    if (resource.workers && !resource.workers.length) delete resource.workers
  }
  for (const pid of Object.keys(timers)) {
    if (!busy.has(pid)) delete timers[pid]
  }
}

/**
 * Récolte la ressource à proximité d'une traite, sans attendre son temps : avec les coups d'outil
 * qu'il aurait donnés pendant ce temps (les joueurs automatiques des tests et du simulateur).
 * Rend { ok, reason? } ou { ok: true, resourceName, gained, seconds }.
 */
export function harvestNearbyAllCharges(run, pid, target = null) {
  const started = startHarvest(run, pid, target)
  if (!started.ok) return started
  // (du feu en main : ronces et toiles ont déjà flambé)
  if (started.burned) return { ok: true, resourceName: WORK_TABLE[started.type].name, gained: [], seconds: 0 }
  const resource = harvestSiteOf(run, pid)
  const table = WORK_TABLE[resource.type]
  const plan = harvestPlan(run, pid, resource)
  const bonus = /** @type {Record<string, number>} */ ({})
  const lucky = (crit) => {
    if (crit) bonus[crit.material] = (bonus[crit.material] ?? 0) + crit.quantity
  }
  lucky(started.crit)
  for (let swing = Math.ceil((plan.left * 1000) / HARVEST_RULES.swingMs); swing > 0; swing -= 1) {
    lucky(harvestSwing(run, pid, resource, table).crit)
  }
  const gained = finishHarvest(run, pid, resource, table)[0].gained.map((entry) => ({ ...entry }))
  for (const [material, quantity] of Object.entries(bonus)) {
    const entry = gained.find((line) => line.material === material)
    if (entry) entry.quantity += quantity
    else gained.push({ material, quantity })
  }
  return { ok: true, resourceName: table.name, gained, seconds: plan.seconds }
}

function rarityWeights(isBoss) {
  if (isBoss) {
    return [
      { value: 'common', weight: 26 },
      { value: 'uncommon', weight: 26 },
      { value: 'rare', weight: 22 },
      { value: 'epic', weight: 14 },
      { value: 'legendary', weight: 9 },
      { value: 'mythic', weight: BOSS_MYTHIC_WEIGHT },
    ]
  }
  return RARITY_ORDER.map((value) => ({ value, weight: EQUIPMENT_RARITY_DROP_WEIGHTS[value] ?? 0 }))
}

// Barrières de rareté maximale selon la progression : les 2 premières maps du
// parcours ne lâchent que du rare au plus, les 2 suivantes de l'épique, les 3
// suivantes du légendaire, puis tout (mythique inclus). Les taux relatifs ne
// changent pas : les raretés au-dessus de la barrière sont simplement exclues.
const RARITY_CAP_BY_MAP_INDEX = [
  { fromIndex: 0, cap: 'rare' },
  { fromIndex: 2, cap: 'epic' },
  { fromIndex: 4, cap: 'legendary' },
  { fromIndex: 7, cap: 'mythic' },
]

/** Rang, dans le parcours principal, de la carte où se trouve `pid` (ou de celle d'où il vient). */
function progressionMapIndex(run, pid) {
  const me = run?.players?.[pid]
  if (!me) return -1
  let index = MAP_ORDER.indexOf(me.mapId)
  if (index < 0 && me.returnMapId) {
    index = MAP_ORDER.indexOf(me.returnMapId)
  }
  return index
}

/** Le rang, dans le parcours, de la carte la plus lointaine que la campagne a ouverte. */
function farthestMapIndex(run) {
  let far = 0
  for (const mapId of Object.keys(run?.world?.maps ?? {})) far = Math.max(far, MAP_ORDER.indexOf(mapId))
  return far
}

/**
 * Le rang de la carte où `pid` ramasse ce qu'il trouve : la sienne, ou celle d'où il vient quand il
 * est dans une zone à part (donjon secret) ; faute des deux, la plus lointaine que la campagne connaît.
 */
function findingMapIndex(run, pid) {
  const index = progressionMapIndex(run, pid)
  return index >= 0 ? index : farthestMapIndex(run)
}

/**
 * Ce que `pid` ramasse vraiment quand `material` tombe là où il est : chaque matériau a sa région
 * (MATERIAL_ORIGINS), et plus tôt on trouve à sa place un matériau des premières cartes. Tout ce qui
 * se trouve — récolte, monstres, coffres, énigmes — passe par ici ; ce qu'on achète ou fabrique, non.
 */
function foundMaterial(run, pid, material) {
  return materialFoundAt(material, findingMapIndex(run, pid))
}

export function maxRarityForRun(run, pid) {
  const index = progressionMapIndex(run, pid)
  if (index < 0) return 'mythic'
  let cap = 'rare'
  for (const step of RARITY_CAP_BY_MAP_INDEX) {
    if (index >= step.fromIndex) cap = step.cap
  }
  return cap
}

function rarityAllowedForRun(run, pid, rarity) {
  return RARITY_ORDER.indexOf(rarity) <= RARITY_ORDER.indexOf(maxRarityForRun(run, pid))
}

function rarityRoll({ run = null, pid = null, isBoss, bias }) {
  const base = rarityWeights(isBoss).map((entry) => ({ ...entry }))
  if (bias && RARITY_ORDER.includes(bias)) {
    const index = RARITY_ORDER.indexOf(bias)
    base.forEach((entry, idx) => {
      if (idx >= index) {
        entry.weight += isBoss ? 2 : 1
      }
      if (idx < index - 1) {
        entry.weight = Math.max(0, entry.weight - 2)
      }
    })
  }
  if (run) {
    for (const entry of base) {
      if (!rarityAllowedForRun(run, pid, entry.value)) entry.weight = 0
    }
  }
  return weightedChoice(base) ?? 'common'
}

// Qualité d'un objet, indépendante de sa rareté : détermine où, dans la plage fixe de
// la rareté, tombent ses stats principales. `forcedWeights` permet au craft d'exclure
// la piètre qualité pour rester strictement meilleur que le loot aléatoire.
function rollEquipmentQuality(forcedWeights = null) {
  const weights = forcedWeights ?? EQUIPMENT_QUALITY_ORDER.map((id) => ({
    value: id,
    weight: EQUIPMENT_QUALITY[id].dropWeight,
  }))
  return weightedChoice(weights) ?? 'poor'
}

function rollInRange(range) {
  if (!range) return 0
  const [min, max] = range
  return randomInt(min, max)
}

function rollEquipmentPrimaryStats(slot, rarity, quality) {
  if (slot === 'weapon') {
    const range = WEAPON_ATTACK_RANGES[rarity]?.[quality] ?? WEAPON_ATTACK_RANGES.common.poor
    return { attack: rollInRange(range), defense: 0 }
  }
  if (slot === 'armor') {
    const range = ARMOR_DEFENSE_RANGES[rarity]?.[quality] ?? ARMOR_DEFENSE_RANGES.common.poor
    const attackBonus = quality === 'perfect' ? (ARMOR_PERFECT_ATTACK_BONUS[rarity] ?? 0) : 0
    return { attack: attackBonus, defense: rollInRange(range) }
  }
  const range = TRINKET_STAT_RANGES[rarity]?.[quality] ?? TRINKET_STAT_RANGES.common.poor
  return { attack: rollInRange(range), defense: rollInRange(range) }
}

/** Ce que laisse `enemy` à `pid` qui vient de le vaincre — dans les matériaux de la région où ils sont. */
function enemyMaterialDrops(run, pid, enemy) {
  const drops = MATERIAL_FROM_ENEMY[enemy.templateId] ?? []
  const gained = []
  for (const drop of drops) {
    if (!chance(drop.chance)) {
      continue
    }
    gained.push({ material: foundMaterial(run, pid, drop.material), quantity: randomInt(drop.min, drop.max) })
  }
  if (enemy.isBoss && chance(BOSS_DROP_SHARD_CHANCE)) {
    gained.push({ material: 'boss_shard', quantity: 1 })
  }
  if (enemy.isBoss) {
    if (chance(0.05)) {
      gained.push({ material: 'spirit_chisel', quantity: 1 })
    }
    if (chance(0.04)) {
      gained.push({ material: 'stability_shard', quantity: 1 })
    }
    if (chance(0.04)) {
      gained.push({ material: 'misty_heart', quantity: 1 })
    }
    if (chance(REFORGE_RULES.dropChance)) {
      gained.push({ material: rollReforgeStone(run, pid), quantity: 1 })
    }
  }
  return gained
}

/** La pierre de refonte qu'on trouve là où se tient `pid` : sa rareté suit le rang de la carte (REFORGE_RULES.byMap). */
function rollReforgeStone(run, pid) {
  const weights = reforgeWeightsAt(findingMapIndex(run, pid))
  const rarity = weightedChoice(Object.entries(weights).map(([value, weight]) => ({ value, weight }))) ?? REFORGE_RULES.rarities[0]
  return reforgeStoneKey(rarity)
}

/** `pid` reçoit `quantity` × `material` hors butin ; son bilan de fin de combat, s'il en attend un, le montre aussi. */
function awardMaterial(run, pid, material, quantity = 1) {
  addMaterial(run, pid, material, quantity)
  const modal = playerOf(run, pid).pendingLootModal
  if (!modal) return
  const materials = (modal.materials ?? []).map((entry) => ({ ...entry }))
  const known = materials.find((entry) => entry.material === material)
  if (known) known.quantity += quantity
  else materials.push({ material, quantity })
  modal.materials = materials
}

/**
 * Type de l'arme qu'on va trouver. Le plus souvent, un type que manie un personnage de la
 * campagne (celui de `wielder` s'il est donné, sinon l'un d'eux au hasard) ; le reste du temps,
 * n'importe lequel : de quoi vendre, recycler ou échanger.
 */
function rollWeaponType(run, wielder = null) {
  const classes = wielder ? [playerOf(run, wielder).classId] : playerList(run).map((player) => player.classId)
  if (classes.length && (wielder || chance(PARTY_WEAPON_SHARE))) {
    const types = CLASS_WEAPON_TYPES[randomChoice(classes)] ?? []
    if (types.length) {
      return randomChoice(types)
    }
  }
  return randomChoice(DROPPABLE_WEAPON_TYPES)
}

function rollSocketCount(rarity) {
  const rule = SOCKET_RULES_BY_RARITY[rarity]
  if (!rule || rule.max <= 0) {
    return []
  }
  let count = rule.min
  if (rule.max > rule.min && chance(rule.chance ?? 0.5)) {
    count = rule.max
  }
  return new Array(count).fill(null)
}

function bonusCountForRarity(rarity) {
  const rule = RARITY_BONUS_RULES[rarity]
  if (!rule) {
    return 0
  }
  if (rule.min === rule.max) {
    return rule.min
  }
  let count = rule.min
  const extraSlots = Math.max(0, rule.max - rule.min)
  for (let i = 0; i < extraSlots; i += 1) {
    const chanceValue = rule.secondChance ?? 0.5
    if (chance(chanceValue)) {
      count += 1
    }
  }
  return count
}

/**
 * Tire les bonus aléatoires d'une pièce de rareté `rarity`. Par défaut, autant que la rareté en
 * prévoit ; une refonte qui garde un bonus en demande un de moins (`count`) et écarte du tirage le
 * bonus gardé (`without` : des clés de bonus).
 */
function rollEquipmentBonuses(run, pid, rarity, { count = bonusCountForRarity(rarity), without = [] } = {}) {
  const me = playerOf(run, pid)
  if (count <= 0) {
    return { bonusStats: null, affixes: [] }
  }

  const bonusStats = {}
  const affixes = []
  const pool = EQUIPMENT_BONUS_POOL.filter((entry) => !without.includes(entry.key)).map((entry) => ({ ...entry }))

  for (let i = 0; i < count; i += 1) {
    if (!pool.length) {
      break
    }
    const pickedId = weightedChoice(pool.map((entry) => ({ value: entry.id, weight: entry.weight ?? 1 })))
    const index = pool.findIndex((entry) => entry.id === pickedId)
    if (index < 0) {
      continue
    }
    const picked = pool.splice(index, 1)[0]
    const rarityScale = rarity === UNIQUE_RARITY ? UNIQUE_RULES.bonusScale : rarity === 'mythic' ? 1.15 : rarity === 'legendary' ? 1.08 : 1
    const levelScale = 1 + me.level * 0.02
    const rolled = picked.min + Math.random() * (picked.max - picked.min)
    // (un bonus `fixed` — le +1 PA — vaut toujours son minimum : ni la rareté ni le niveau ne le grossissent)
    const value = picked.fixed
      ? picked.min
      : picked.percent
        ? Number.parseFloat((rolled * rarityScale).toFixed(3))
        : Math.max(1, Math.round(rolled * rarityScale * levelScale))
    bonusStats[picked.key] = (bonusStats[picked.key] ?? 0) + value
    affixes.push(picked.percent ? `+${Math.round(value * 100)}% ${picked.label}` : `+${value} ${picked.label}`)
  }

  return { bonusStats, affixes }
}

function applyRandomBonusesToItem(run, pid, item) {
  if (!item || item.kind !== 'equipment') {
    return item
  }
  const rolled = rollEquipmentBonuses(run, pid, item.rarity)
  if (!rolled.affixes.length) {
    return item
  }
  item.bonusStats = rolled.bonusStats
  item.affixes = rolled.affixes
  item.value += rolled.affixes.length * 24
  return item
}

/**
 * Tire un équipement. `forWielder` : le butin est destiné à ce personnage (récompense de quête),
 * une arme sera donc toujours d'un type qu'il manie ; sinon elle suit les classes de la campagne.
 */
function buildLootItem({ run, pid, isBoss, bossId = null, rarityBias = null, forcedRarity = null, forcedSlot = null, forWielder = null }) {
  const slot = forcedSlot ?? weightedChoice([
    { value: 'weapon', weight: 44 },
    { value: 'armor', weight: 33 },
    { value: 'trinket', weight: 23 },
  ])

  const rarity = forcedRarity ?? rarityRoll({ run, pid, isBoss, bias: rarityBias })
  const weaponType = slot === 'weapon' ? rollWeaponType(run, forWielder) : null
  const roll = Math.random()
  const type = weaponType ?? slot
  const model = selectGear(type, rarity, roll, bossId)
  const difficulty = difficultyFor(run)
  const rarityData = RARITIES[rarity]
  const scale = 1 + playerOf(run, pid).level * 0.045
  const quality = rollEquipmentQuality()
  const primaryStats = rollEquipmentPrimaryStats(slot, rarity, quality)

  const item = {
    id: uid('loot'),
    kind: 'equipment',
    slot,
    rarity,
    quality,
    attack: primaryStats.attack,
    defense: primaryStats.defense,
    value: Math.max(1, Math.floor(lootValue(type, rarity, roll) * rarityData.valueMultiplier * scale * difficulty.lootMultiplier)),
  }
  assignGear(item, model)
  if (isBoss && rarity === 'mythic') {
    item.value += 420
  }

  item.sockets = rollSocketCount(rarity)

  return applyRandomBonusesToItem(run, pid, item)
}

/**
 * Une pièce « Unique » pour le personnage `pid` : arme d'un type qu'il manie, armure ou bijou de
 * l'arsenal flamboyant des Enfers. Cinq bonus, trois châsses, jamais de piètre qualité.
 */
export function buildUniqueItem(run, pid, forcedSlot = null) {
  const me = playerOf(run, pid)
  const slot = forcedSlot ?? weightedChoice([
    { value: 'weapon', weight: 44 },
    { value: 'armor', weight: 33 },
    { value: 'trinket', weight: 23 },
  ])
  const types = CLASS_WEAPON_TYPES[me.classId] ?? []
  const weaponType = slot === 'weapon' ? randomChoice(types.length ? types : DROPPABLE_WEAPON_TYPES) : null
  const model = selectGear(weaponType ?? slot, UNIQUE_RARITY, weaponType ? 0 : Math.random())
  const quality = chance(UNIQUE_RULES.perfectChance) ? 'perfect' : 'good'
  const primaryStats = rollEquipmentPrimaryStats(slot, UNIQUE_RARITY, quality)
  const item = {
    id: uid('unique'),
    gearId: model.id,
    kind: 'equipment',
    slot,
    name: model.name,
    rarity: UNIQUE_RARITY,
    quality,
    attack: primaryStats.attack,
    defense: primaryStats.defense,
    value: Math.max(1, Math.floor(UNIQUE_RULES.baseValue * RARITIES[UNIQUE_RARITY].valueMultiplier * (1 + me.level * 0.045) * difficultyFor(run).lootMultiplier)),
    icon: model.icon,
    ...(weaponType ? { weaponType } : {}),
  }
  item.sockets = rollSocketCount(UNIQUE_RARITY)
  return applyRandomBonusesToItem(run, pid, item)
}

export function openNearbyChest(run, pid, target = null) {
  const me = playerOf(run, pid)
  const chest = target && !target.opened && withinReach(run, pid, target) ? target : nearbyChest(run, pid)
  if (!chest) {
    return { ok: false, reason: 'Aucun coffre à proximité.' }
  }

  chest.opened = true
  if (chest.purse) {
    // une bourse tombée là : de l'or, rien d'autre
    const gold = randomInt(40, 80) + 12 * Math.max(0, MAP_ORDER.indexOf(me.mapId))
    me.gold += gold
    appendLog(run, pid, `Une bourse oubliée : +${gold} or.`)
    return { ok: true, chest, loots: [], gold, materials: [], chestEvent: { type: 'bonus', title: 'Une bourse oubliée', desc: `+${gold} or.` } }
  }
  const chestState = currentMapState(run, pid)
  if (chest.coop && chestState.coop?.chestId === chest.id && chestState.coop.status === 'active') {
    shareCoopChest(run, pid, chestState)
  }
  if (chest.shared) shareChest(run, pid, chest)
  if (isGroupCampaign(run) && chance(0.06)) {
    addMaterial(run, pid, 'resurrection_stone', 1)
    appendLog(run, pid, 'Une pierre de résurrection brille au fond du coffre.')
  }

  const map = currentMap(run, pid)
  if (map?.isTutorial) {
    const tutRarity = weightedChoice([
      { value: 'common', weight: 35 },
      { value: 'uncommon', weight: 65 },
    ])
    const loots = [
      buildLootItem({ run, pid, isBoss: false, forcedRarity: tutRarity }),
      buildLootItem({ run, pid, isBoss: false, forcedRarity: tutRarity }),
    ]
    for (const item of loots) {
      addInventoryItem(run, pid, item)
    }
    appendLog(run, pid, `Coffre ouvert : ${loots.map(l => l.baseName ?? l.name ?? 'objet').join(', ')}.`)
    return { ok: true, chest, loots, gold: 0, materials: [], chestEvent: null }
  }

  const isSecretRoom = Boolean(map?.isSecretRoom)

  // un coffre de récompense (cache, événement, coffre du groupe) donne toujours son butin : ni piège ni surprise
  const chestType = chest.reward ? 'normal' : isSecretRoom
    ? weightedChoice([
        { value: 'normal', weight: 54 },
        { value: 'bonus',  weight: 46 },
      ])
    : weightedChoice(CHEST_TYPE_WEIGHTS)

  if (chestType === 'trapped') {
    const trapTypes = ['poison_blade', 'gold_thief', 'curse', 'attack_debuff', 'xp_drain']
    const trap = randomChoice(trapTypes)
    let chestEvent
    if (trap === 'poison_blade') {
      const stats = derivedStats(run, pid)
      const hpLost = Math.max(1, Math.floor(stats.maxHp * 0.2))
      me.hp = Math.max(1, me.hp - hpLost)
      appendLog(run, pid, `Coffre piégé ! Une lame empoisonnée vous inflige ${hpLost} dégâts.`)
      chestEvent = { type: 'trap', title: 'Piège !', desc: `Une lame empoisonnée jaillit du mécanisme. −${hpLost} PV.` }
    } else if (trap === 'gold_thief') {
      const stolen = Math.min(me.gold, randomInt(50, 90))
      me.gold = Math.max(0, me.gold - stolen)
      appendLog(run, pid, `Coffre piégé ! Un mécanisme dérobe ${stolen} or.`)
      chestEvent = { type: 'trap', title: 'Piège !', desc: `Un ressort catapulte votre bourse dans l'ombre. −${stolen} or.` }
    } else if (trap === 'attack_debuff') {
      pushPreparedBuff(run, pid, { type: 'debuff', stat: 'attackPercent', value: 0.25, turns: 3 })
      appendLog(run, pid, `Coffre maudit ! Une malédiction affaiblit votre attaque lors du prochain combat.`)
      chestEvent = { type: 'trap', title: 'Malédiction !', desc: `Une malédiction ronge vos muscles. −25% d'attaque pendant 3 tours au prochain combat.` }
    } else if (trap === 'xp_drain') {
      const drained = Math.min(me.xp, randomInt(100, 250))
      me.xp = Math.max(0, me.xp - drained)
      appendLog(run, pid, `Coffre piégé ! Un vortex dévore ${drained} XP.`)
      chestEvent = { type: 'trap', title: 'Drain d\'expérience !', desc: `Un vortex dévore votre expérience. −${drained} XP.` }
    } else {
      const matKeys = Object.keys(me.materials ?? {}).filter((k) => k !== 'misty_heart' && (me.materials[k] ?? 0) > 0)
      if (matKeys.length > 0) {
        const lostMat = randomChoice(matKeys)
        const lostQty = Math.min(me.materials[lostMat], 2)
        me.materials[lostMat] = Math.max(0, me.materials[lostMat] - lostQty)
        appendLog(run, pid, `Coffre maudit ! La malédiction consume ${lostQty} ${MATERIAL_LABELS[lostMat]}.`)
        chestEvent = { type: 'trap', title: 'Malédiction !', desc: `Un sortilège corrompt vos ressources. −${lostQty} ${MATERIAL_LABELS[lostMat]}.` }
      } else {
        const stats = derivedStats(run, pid)
        const hpLost = Math.max(1, Math.floor(stats.maxHp * 0.15))
        me.hp = Math.max(1, me.hp - hpLost)
        appendLog(run, pid, `Coffre piégé ! Une lame jaillit du mécanisme (${hpLost} dégâts).`)
        chestEvent = { type: 'trap', title: 'Piège !', desc: `Une lame jaillit du mécanisme. −${hpLost} PV.` }
      }
    }
    return { ok: true, chest, loots: [], gold: 0, materials: [], chestEvent }
  }

  if (chestType === 'bonus') {
    const bonusPool = isSecretRoom
      ? [
          { value: 'healing',           weight: 22 },
          { value: 'consumable_heal',   weight: 22 },
          { value: 'consumable_mana',   weight: 20 },
          { value: 'damage_boost',      weight: 18 },
          { value: 'xp_surge',          weight: 18 },
          { value: 'consumable_vision', weight: 12 },
          { value: 'revive_charm',      weight: 8 },
        ]
      : [
          { value: 'healing',           weight: 22 },
          { value: 'consumable_heal',   weight: 22 },
          { value: 'consumable_mana',   weight: 20 },
          { value: 'damage_boost',      weight: 18 },
          { value: 'xp_surge',          weight: 14 },
          { value: 'consumable_vision', weight: 8 },
          { value: 'teleport_room',     weight: 10 },
          { value: 'revive_charm',      weight: 4 },
        ]
    const bonus = weightedChoice(bonusPool)
    let chestEvent
    if (bonus === 'healing') {
      const stats = derivedStats(run, pid)
      const healed = Math.max(5, Math.floor(stats.maxHp * 0.35))
      me.hp = Math.min(stats.maxHp, me.hp + healed)
      appendLog(run, pid, `Coffre béni ! Une source curative restaure ${healed} PV.`)
      chestEvent = { type: 'bonus', title: 'Bénédiction !', desc: `Une source curative était cachée dans ce coffre. +${healed} PV restaurés.` }
    } else if (bonus === 'consumable_heal') {
      addInventoryItem(run, pid, { id: uid('consumable'), kind: 'consumable', name: 'Potion de soin', effect: 'heal_50', quantity: 2, rarity: 'common', value: 24, icon: '/assets/Icons/life_potion.png' })
      appendLog(run, pid, `Coffre béni ! Deux potions de soin vous attendent.`)
      chestEvent = { type: 'bonus', title: 'Provisions !', desc: `Deux potions de soin étaient soigneusement emballées à l'intérieur. +2 Potions de soin.` }
    } else if (bonus === 'consumable_mana') {
      addInventoryItem(run, pid, { id: uid('consumable'), kind: 'consumable', name: 'Elixir de mana', effect: 'mana_60', quantity: 2, rarity: 'common', value: 22, icon: '/assets/Icons/mana_potion.png' })
      appendLog(run, pid, `Coffre béni ! Deux élixirs de mana vous attendent.`)
      chestEvent = { type: 'bonus', title: 'Énergie runique !', desc: `Des fioles d'énergie runique scintillent dans l'ombre. +2 Élixirs de mana.` }
    } else if (bonus === 'consumable_vision') {
      addInventoryItem(run, pid, { id: uid('consumable'), kind: 'consumable', name: 'Torche runique', effect: 'vision_boost', quantity: 2, rarity: 'common', value: 30, icon: '/assets/Icons/torche-runique.png' })
      appendLog(run, pid, `Coffre béni ! Des torches runiques illuminent le coffre.`)
      chestEvent = { type: 'bonus', title: 'Torches runiques !', desc: `Deux torches runiques augmentent votre vision pour 30 pas chacune. +2 Torches runiques.` }
    } else if (bonus === 'damage_boost') {
      pushPreparedBuff(run, pid, { type: 'buff', stat: 'attackPercent', value: 0.30, turns: 3 })
      appendLog(run, pid, `Coffre béni ! Une rune de puissance vous galvanise pour le prochain combat.`)
      chestEvent = { type: 'bonus', title: 'Rune de puissance !', desc: `Une rune ancienne vous galvanise. +30% d'attaque pendant 3 tours au prochain combat.` }
    } else if (bonus === 'revive_charm') {
      addMaterial(run, pid, 'revive_charm', 1)
      appendLog(run, pid, `Coffre béni ! Une idole de renaissance rejoint votre bourse.`)
      chestEvent = { type: 'bonus', title: 'Idole de renaissance !', desc: `Une idole ancienne rejoint ta bourse (x${me.materials.revive_charm}). Si tu tombes à 0 PV, une idole se brise et te ramène à 50% de tes PV.` }
    } else if (bonus === 'xp_surge') {
      const xpGain = randomInt(200, 450)
      grantXp(run, pid, xpGain)
      appendLog(run, pid, `Coffre béni ! Un fragment de savoir vous accorde ${xpGain} XP.`)
      chestEvent = { type: 'bonus', title: 'Éveil du savoir !', desc: `Un fragment de connaissance ancienne illumine votre esprit. +${xpGain} XP.` }
    } else {
      const roomId = generateProceduralSecretRoom(run, pid)
      const roomMap = currentMapById(roomId)
      transitionToMap(run, pid, roomId)
      appendLog(run, pid, `Coffre béni ! Un vortex vous aspire vers ${roomMap?.name ?? 'une salle secrète'}.`)
      chestEvent = { type: 'bonus', title: 'Téléportation !', desc: `Un vortex vous aspire vers ${roomMap?.name ?? 'une salle secrète'}. Explorez et revenez via le portail de retour.`, teleport: true }
    }
    return { ok: true, chest, loots: [], gold: 0, materials: [], chestEvent }
  }

  const lootCount = (map?.isSecret || map?.isSecretRoom) ? 2 : 1
  const chestHasMythic = chance(CHEST_MYTHIC_CHANCE) && rarityAllowedForRun(run, pid, 'mythic')
  const mythicIndex = chestHasMythic ? randomInt(0, lootCount - 1) : -1
  const loots = Array.from({ length: lootCount }, (_, index) =>
    buildLootItem({ run, pid,
      isBoss: false,
      rarityBias: chest.rarityBias ?? null,
      forcedRarity: index === mythicIndex ? 'mythic' : null,
    }),
  )
  for (const item of loots) {
    addInventoryItem(run, pid, item)
  }
  const gold = randomInt(25, 75)
  me.gold += gold
  const chestMaterial = foundMaterial(run, pid, randomChoice(['ore', 'wood', 'resin', 'herb', 'obsidian_fragment']))
  const materialQty = randomInt(1, 3)
  addMaterial(run, pid, chestMaterial, materialQty)
  const materials = [{ material: chestMaterial, quantity: materialQty }]
  if (chance(CHEST_MISTY_HEART_CHANCE)) {
    addMaterial(run, pid, 'misty_heart', 1)
    materials.push({ material: 'misty_heart', quantity: 1 })
  }
  if (chance(REFORGE_RULES.dropChance)) {
    const stone = rollReforgeStone(run, pid)
    addMaterial(run, pid, stone, 1)
    materials.push({ material: stone, quantity: 1 })
  }
  if (chance(0.035)) {
    const specialMaterial = randomChoice(['spirit_chisel', 'stability_shard'])
    addMaterial(run, pid, specialMaterial, 1)
    materials.push({ material: specialMaterial, quantity: 1 })
  }
  const isBonusLootMap = Boolean(map?.isSecret || map?.isSecretRoom)
  if (chance(isBonusLootMap ? 0.18 : 0.07)) {
    const stone = buildSpiritStone(run, pid, rarityRoll({ run, pid, isBoss: false, bias: isBonusLootMap ? 'rare' : null }))
    addInventoryItem(run, pid, stone)
    loots.push(stone)
  }
  appendLog(run, pid, `Coffre ouvert: +${gold} or, ${materials.map((m) => `+${MATERIAL_LABELS[m.material]}`).join(', ')}, loot ${loots.map((item) => item.name).join(', ')}.`)
  return { ok: true, chest, loots, gold, materials, chestEvent: null }
}

function grantXp(run, pid, xp) {
  const me = playerOf(run, pid)
  me.xp += xp
  let gained = 0
  while (me.xp >= me.nextXp) {
    me.xp -= me.nextXp
    me.level += 1
    // (la résurrection du guérisseur, elle, attend un nouvel étage, le campement ou la mort d'un boss)
    if (FIELD_SKILLS[me.classId]?.kind !== 'revive') delete me.fieldSpent
    me.passivePoints += 1
    me.nextXp = xpForLevel(me.level)
    gained += 1
  }

  if (gained > 0) {
    const skillsNow = unlockedSkills(run, pid)
    const newSkills = skillsNow.filter((skill) => skill.unlockLevel > me.level - gained).map((skill) => skill.name)
    syncVitals(run, pid, true)
    me.levelUpModal = {
      gained,
      level: me.level,
      newSkills,
    }
    appendLog(run, pid, `${me.name} gagne ${gained} niveau(x). Niveau actuel: ${me.level}.`)
  }
}

// Au-delà du niveau 15, l'équipement mythique/transcendé commence à trivialiser
// les combats (voir plan de rééquilibrage) : on ajoute un facteur d'échelle
// supplémentaire sur HP/attaque des ennemis de haut niveau pour compenser,
// sans toucher au début de partie.
// Les monstres se renforcent légèrement à chaque map après la première du parcours,
// et un peu plus encore dans les zones secrètes.
const MAP_PROGRESSION_ENEMY_SCALE = 0.03
const SECRET_ZONE_ENEMY_SCALE = 1.12

function mapProgressionEnemyScale(run, pid) {
  return 1 + Math.max(0, progressionMapIndex(run, pid)) * MAP_PROGRESSION_ENEMY_SCALE
}

function endgameEnemyScale(level) {
  return 1 + Math.max(0, level - 15) * 0.02
}

/*
 * Réglage des monstres (rééquilibrage du solo, décembre 2026). Règle de l'utilisateur : les monstres
 * de la première carte restent tels qu'ils étaient (« ils sont comme il faut au début ») ; ensuite, à
 * chaque carte, ils montent d'un cran, en statistiques comme en difficulté. Avant, un monstre de base
 * tombait en deux tours du joueur d'un bout à l'autre des treize premières cartes, alors que le héros
 * ne cesse de se renforcer.
 *
 * Une valeur par rang de carte dans le parcours, 1 sur la première carte : multiplicateurs des points
 * de vie (hp) et de l'attaque (attack). Les zones secrètes prennent la valeur de la carte d'où l'on
 * vient ; le tutoriel n'est pas touché.
 *   basic.normal, basic.hard, basic.hardcore
 *                monstres de base, par difficulté (une difficulté inconnue prend « normal »)
 *   boss         boss, dans toutes les difficultés : toujours nettement plus coriaces que les monstres
 *                de leur carte, et leur attaque baissée d'autant : le combat est plus long, pas plus
 *                mortel. Leur colère arrive plus tard dans la même proportion que leurs points de vie.
 *                À partir de la carte 9, leur attaque baisse encore : un tour du boss n'enlève pas plus
 *                au héros, en part de sa vie, qu'un tour des premiers boss (retour de l'utilisateur du
 *                2026-12-11, « à partir du niveau 9 ou 10 […] ça commence à être abusé en terme de dégâts
 *                que l'on reçoit » ; voir STAIRCASE.bossBlows dans le simulateur). Leurs points de vie
 *                baissent aussi (« oui baisse leur vie pour tous ») : le joueur ordinaire les bat à peu
 *                près aussi souvent que les premiers boss, et chacun reste le plus long à abattre de sa
 *                carte, armure comprise (STAIRCASE.bossLength). Leur colère n'arrive jamais plus tôt.
 *   (à la main, 2026-12-11) hardcore, carte 17 (Puits de soie) : attaque 0,26 → 0,22. Le joueur automatique,
 *                qui l'atteint plus souvent depuis que les boss de fin frappent moins fort, y perdait 39 % de
 *                sa vie par combat contre 28 à 33 % sur les cartes voisines ; 32 % maintenant.
 *   (2026-12-16) pente douce de fin de parcours : à partir de la carte du Monarque de l'ombre (la carte 11),
 *                les points de vie des monstres de base sont baissés, et ceux des élites avec eux (un élite
 *                a la vie du monstre ordinaire × EVENT_RULES.eliteHp). Décision de l'utilisateur, avec une
 *                contrainte : « la vie des monstres de chaque carte reste supérieure à celle des monstres de
 *                la carte précédente ». La vie moyenne des monstres de chaque carte (sa fiche, et les
 *                araignées de passage pour ce qu'elles pèsent en moyenne) y monte donc encore, de 1 % par
 *                carte (STAIRCASE.lateHp ; avant : jusqu'à 11 % d'une carte à l'autre, avec des creux
 *                allant jusqu'à −4,6 %). En difficile, la carte du Monarque ne dépassait la précédente que
 *                de 0,5 % : elle ne bouge pas. L'attaque et les boss ne bougent pas. Valeurs à trois
 *                décimales :   npm run sim:balance -- --calibrer=fin   les recalcule sans toucher au reste.
 *   (2026-12-16) la carte 8 (Abîme de cristal) était 0,4 % sous la carte 7 en vie moyenne : relevée à 1 %
 *                au-dessus (« oui pour la carte 8 »). La vie moyenne monte maintenant à chaque carte, sur
 *                tout le parcours.
 *   (2026-12-16) danger de fin de parcours : la pente douce raccourcit les combats d'environ un tour, et à
 *                attaque égale un combat coûtait alors 3 à 5 points de vie sur 100 de moins qu'avant.
 *                L'utilisateur : « je ne voulais pas que ça soit plus long forcément, mais plus difficile ».
 *                À partir de la carte du Monarque, l'attaque des monstres de base est donc réglée pour qu'un
 *                combat coûte au joueur ordinaire une marche de plus à chaque carte (STAIRCASE.lateDanger :
 *                1,7 point sur 100 en normal, 2,3 en difficile, 0,8 en hardcore), ce qui redonne en moyenne
 *                le danger d'avant la baisse, en un tour de moins. Attaque avant → après, cartes 11 à 18 :
 *                normal 1,08 1,17 1,25 0,63 0,48 0,57 0,46 0,5 → 1,198 1,296 1,584 0,653 0,509 0,624 0,518 0,561 ;
 *                difficile 1,01 1,06 1,25 0,49 0,45 0,49 0,41 0,44 → 0,923 1,201 1,396 0,522 0,525 0,517 0,489 0,486 ;
 *                hardcore 0,68 0,74 0,69 0,34 0,28 0,24 0,22 0,2 → 0,699 0,777 0,812 0,389 0,295 0,301 0,287 0,246.
 *                Les boss ne bougent pas.   npm run sim:balance -- --calibrer=danger   le recalcule.
 *
 * Les valeurs viennent du simulateur, qui les calcule pour suivre un escalier : pour un joueur
 * ordinaire, chaque carte demande un peu plus de tours et coûte un peu plus de points de vie que la
 * précédente (tests/engine/sim/staircase.mjs). Pour changer la hauteur des marches, modifier STAIRCASE
 * dans ce fichier-là, puis lancer   npm run sim:balance -- --calibrer   et recopier ici ce qu'il affiche
 * (--calibrer=boss : la vie et l'attaque des boss de fin de parcours seulement).
 */
export const ENEMY_TUNING = {
  basic: {
    normal: {
      hp: [1, 1.41, 1.67, 2.44, 2.87, 3.4, 3.72, 3.176, 3.13, 2.98, 2.884, 2.748, 2.772, 1.631, 1.42, 1.421, 1.295, 1.166],
      attack: [1, 1.11, 0.81, 0.93, 0.96, 0.96, 1.17, 1.01, 1.08, 1, 1.198, 1.296, 1.584, 0.653, 0.509, 0.624, 0.518, 0.561],
    },
    hard: {
      hp: [1, 1.24, 1.42, 1.98, 2.63, 2.75, 2.97, 2.537, 2.42, 2.36, 2.27, 2.163, 2.183, 1.286, 1.118, 1.12, 1.021, 0.919],
      attack: [1, 1.03, 0.75, 0.82, 0.88, 1.03, 0.96, 1.1, 0.87, 0.93, 0.923, 1.201, 1.396, 0.522, 0.525, 0.517, 0.489, 0.486],
    },
    hardcore: {
      hp: [1, 1.19, 1.26, 1.69, 2.13, 2.33, 2.47, 2.11, 1.99, 1.89, 1.828, 1.741, 1.758, 1.035, 0.901, 0.902, 0.822, 0.74],
      attack: [1, 0.81, 0.66, 0.66, 0.65, 0.72, 0.74, 0.65, 0.69, 0.62, 0.699, 0.777, 0.812, 0.389, 0.295, 0.301, 0.287, 0.246],
    },
  },
  boss: {
    hp: [1, 1, 1, 1.01, 1.31, 1.4, 1.7, 1.46, 1.07, 0.82, 0.81, 0.6, 0.49, 0.41, 0.49, 0.41, 0.35, 0.4],
    attack: [1, 1, 1, 1, 0.77, 0.73, 0.6, 0.7, 0.66, 0.88, 0.47, 0.32, 0.28, 0.27, 0.3, 0.25, 0.25, 0.3],
  },
}

/** Réglage d'un monstre affronté par `pid` : { hp, attack }, multiplicateurs de ses points de vie et de son attaque. */
export function enemyTuning(run, pid, isBoss = false) {
  const index = progressionMapIndex(run, pid)
  if (index < 0 || currentMap(run, pid)?.isTutorial) {
    return { hp: 1, attack: 1 }
  }
  const lists = isBoss ? ENEMY_TUNING.boss : (ENEMY_TUNING.basic[difficultyFor(run).id] ?? ENEMY_TUNING.basic.normal)
  const pick = (list) => list?.[Math.min(index, list.length - 1)] ?? 1
  return { hp: pick(lists.hp), attack: pick(lists.attack) }
}

function applyDifficultyToEnemy(template, difficulty, extraScale = 1) {
  const tactical = difficulty.enemyTacticsMultiplier ?? 1
  const statBoost = ENEMY_BASE_STAT_BOOST
  const endgameScale = endgameEnemyScale(template.level ?? 1) * extraScale
  return {
    maxHp: Math.floor(template.maxHp * difficulty.enemyHpMultiplier * statBoost * endgameScale),
    maxMana: template.maxMana,
    attack: Math.floor(template.attack * difficulty.enemyDamageMultiplier * statBoost * endgameScale),
    defense: Math.floor(template.defense * difficulty.enemyArmorMultiplier * statBoost * extraScale),
    speed: template.speed,
    ap: template.ap,
    critChance: clamp((template.critChance ?? 0.06) * tactical, 0.02, 0.5),
    dodgeChance: clamp((template.dodgeChance ?? 0.03) * tactical, 0, 0.45),
    parryChance: clamp((template.parryChance ?? 0.03) * tactical, 0, 0.42),
    critDamage: clamp((template.critDamage ?? 0.4) * tactical, 0.2, 1.1),
    toppleChance: clamp((template.toppleChance ?? 0.05) * tactical, 0, 0.35),
    statusResist: clamp((template.statusResist ?? 0.05) * tactical, 0, 0.7),
  }
}

function mapEnemyByBattleRef(run, pid) {
  const battle = combatOf(run, pid)
  if (!battle) {
    return null
  }
  return ensureMapState(run, battle.mapId).enemies.find((enemy) => enemy.id === battle.enemyRefId) ?? null
}

function persistBattleEnemy(run, pid) {
  const enemy = mapEnemyByBattleRef(run, pid)
  if (!enemy || !combatOf(run, pid)) {
    return
  }
  // La carte garde les points de vie du monstre à l'échelle de sa fiche : au combat suivant il
  // repart blessé dans la même proportion, quels que soient les multiplicateurs du lieu.
  const battle = combatOf(run, pid)
  const sheetHp = enemyById(enemy.templateId)?.maxHp ?? battle.enemyStats.maxHp
  const ratio = clamp(battle.enemyHp / Math.max(1, battle.enemyStats.maxHp), 0, 1)
  enemy.currentHp = Math.max(1, Math.round(sheetHp * ratio))
  enemy.currentMana = Math.max(0, Math.floor(battle.enemyMana))
}

/** À plusieurs, la part de l'expérience d'un monstre que reçoit chaque joueur présent au combat (carte en deux parties au plus). */
export const GROUP_XP_SHARE = 0.5

/**
 * La part de l'expérience d'un monstre de la carte `mapId` pour chacun : la moitié sur une carte en
 * deux parties (deux fois plus de monstres qu'en solo), le tiers sur une carte en trois, le quart en
 * quatre — on ne monte pas plus vite parce qu'on est plus nombreux. Les zones secrètes, d'une seule
 * partie, restent à la moitié.
 */
export function groupXpShare(run, mapId) {
  const parts = mapParts(run.world?.maps?.[mapId], currentMapById(mapId))
  return parts > 2 ? 1 / parts : GROUP_XP_SHARE
}

/**
 * À plusieurs, un monstre vaincu rapporte à chaque participant la moitié de son expérience et une part
 * égale de son or ; son butin (un seul tirage) reste sur sa case, dans une bourse que chacun peut fouiller.
 */
function resolveGroupKill(run, pid, enemyRef, participants) {
  const mapState = currentMapState(run, pid)
  const enemy = mapState.enemies.find((entry) => entry.id === enemyRef.id)
  if (!enemy) {
    return
  }
  enemy.alive = false
  enemy.currentHp = 0
  enemy.currentMana = 0

  const template = enemyById(enemy.templateId)
  const name = template?.name ?? 'Ennemi'
  const difficulty = difficultyFor(run)
  // à plusieurs, chacun reçoit une part de l'expérience du monstre : les cartes y ont deux, trois ou quatre
  // fois plus de monstres, et l'on montait trop vite (niveau 5 ou 6 dès la première carte)
  const xp = Math.max(1, Math.floor((template?.xpReward ?? 50) * difficulty.xpMultiplier * groupXpShare(run, playerOf(run, pid).mapId)))
  const bossMultiplier = enemy.isBoss ? BOSS_GOLD_MULTIPLIER : 1
  const gold = Math.max(1, Math.floor((template?.goldReward ?? 20) * difficulty.lootMultiplier * ENEMY_GOLD_REWARD_FACTOR * bossMultiplier * floorGoldFactor(mapState, enemy)))
  const members = participants.filter((id) => run.players[id])
  const share = Math.floor(gold / members.length)

  const materials = {}
  for (const drop of enemyMaterialDrops(run, pid, enemy)) {
    materials[drop.material] = (materials[drop.material] ?? 0) + drop.quantity
  }
  // un élite laisse toujours une pièce, tirée comme celle d'un boss
  const prized = enemy.isBoss || Boolean(enemy.elite) || Boolean(enemy.leader)
  const shouldDropEquipment = prized || chance(NON_BOSS_EQUIPMENT_DROP_CHANCE + (floorHas(mapState, 'enraged') ? FLOOR_RULES.enragedDrop : 0))
  const lootCount = enemy.isBoss ? 2 : shouldDropEquipment ? 1 : 0
  const items = Array.from({ length: lootCount }, () => buildLootItem({ run, pid, isBoss: prized, bossId: enemy.templateId }))
  if (enemy.isBoss) {
    const map = currentMap(run, pid)
    const isBonusLootMap = Boolean(map?.isSecret || map?.isSecretRoom)
    if (chance(isBonusLootMap ? 0.28 : 0.15)) {
      items.push(buildSpiritStone(run, pid, rarityRoll({ run, pid, isBoss: true, bias: isBonusLootMap ? 'epic' : null })))
    }
  }
  // les pierres de résurrection se trouvent sur les boss, parfois sur les autres monstres
  if (chance(enemy.isBoss ? 0.5 : 0.04)) {
    materials.resurrection_stone = (materials.resurrection_stone ?? 0) + 1
  }
  const bag = items.length || Object.keys(materials).length
  if (bag) {
    mapState.lootBags ??= []
    mapState.lootBags.push({ id: uid('bag'), x: enemy.x, y: enemy.y, name, items, materials })
  }

  members.forEach((member, index) => {
    const me = playerOf(run, member)
    const earned = share + (index === 0 ? gold - share * members.length : 0)
    me.gold += earned
    recordQuestKill(run, member, enemy.templateId)
    grantXp(run, member, xp)
    if (me.dead) {
      // une montée de niveau rend ses points de vie : pas à quelqu'un qui est à terre
      me.hp = 0
    }
    // le bilan s'additionne d'un ennemi à l'autre : il s'affiche à la fin du combat
    const earlier = me.pendingLootModal?.group ? me.pendingLootModal : null
    me.pendingLootModal = {
      enemyName: earlier ? `${earlier.enemyName}, ${name}` : name,
      xp: (earlier?.xp ?? 0) + xp,
      gold: (earlier?.gold ?? 0) + earned,
      materials: [],
      items: [],
      bag: Boolean(bag) || Boolean(earlier?.bag),
      group: true,
    }
    writeLog(run, member, `${name} vaincu : +${xp} XP, +${earned} or${bag ? ' ; son butin est à récupérer sur place' : ''}.`)
  })

  if (enemy.isBoss) {
    const left = bossesAlive(mapState).length
    if (!left) mapState.bossDefeated = true
    for (const member of members) {
      writeLog(run, member, left ? `${name} vaincu. Un autre boss garde encore ${currentMap(run, pid).name} : la sortie reste verrouillée.` : `Boss de ${currentMap(run, pid).name} vaincu. La sortie est desormais ouverte.`)
    }
  }
}

/**
 * Les alliés à qui `pid` peut donner quelque chose : debout, hors combat, sur sa carte et à une case
 * au plus — ou tous deux au campement de la même carte.
 */
export function alliesInReach(run, pid) {
  const me = playerOf(run, pid)
  if (!me || me.dead || combatOf(run, pid)) {
    return []
  }
  return playerList(run).filter((other) => {
    if (other.id === pid || other.away || other.dead || other.mapId !== me.mapId || combatOf(run, other.id)) return false
    if (me.phase === 'hub' || other.phase === 'hub') return me.phase === 'hub' && other.phase === 'hub'
    return Math.abs(other.position.x - me.position.x) + Math.abs(other.position.y - me.position.y) <= 1
  })
}

/**
 * Échanges entre joueurs : `pid` donne à l'allié `targetPid`, qui doit être à portée (alliesInReach),
 *   { itemId, quantity? }   un objet de son sac (pas un objet porté) ; une pile se donne en partie ou en entier
 *   { material, quantity? } des matériaux (un par défaut)
 *   { gold }                de l'or
 * Ce qui est donné passe aussitôt chez l'autre : pour un échange, chacun donne à son tour.
 */
/**
 * Un avis pour l'écran du joueur `pid` : quelque chose vient de lui arriver par un autre joueur. Son
 * écran l'affiche une fois, où qu'il soit ; on garde les derniers. Rien à voir avec le journal.
 */
function notifyPlayer(run, pid, kind, text) {
  const me = playerOf(run, pid)
  run.noticeSeq = (run.noticeSeq ?? 0) + 1
  me.notices = [...(me.notices ?? []).slice(-3), { id: run.noticeSeq, kind, text }]
}

/** Ce que `pid` vient de faire concerne les autres joueurs de sa carte : journal et avis à l'écran. */
function tellOthersHere(run, pid, text) {
  const me = playerOf(run, pid)
  for (const other of playerList(run)) {
    if (other.id === pid || other.away || other.mapId !== me.mapId) continue
    writeLog(run, other.id, text)
    notifyPlayer(run, other.id, 'info', text)
  }
}

/** Un don est fait : celui qui donne et celui qui reçoit en sont avertis, dans leur journal et à l'écran. */
function giftDone(run, pid, target, label) {
  const me = playerOf(run, pid)
  appendLog(run, pid, `Tu donnes ${label} à ${target.name}.`)
  appendLog(run, target.id, `${me.name} te donne ${label}.`)
  notifyPlayer(run, pid, 'gift', `Tu as donné ${label} à ${target.name}.`)
  notifyPlayer(run, target.id, 'gift', `${me.name} t’a donné ${label}.`)
  return { ok: true, given: label }
}

/**
 * Un objet du sac (`{ itemId, quantity? }`, une pile en partie ou en entier) ou des matériaux (`{ material,
 * quantity? }`, un par défaut) passent du sac de `fromPid` à celui de `toPid`. Rend `{ label }` — ce qui est
 * passé, en mots —, `{ missing: 'item' | 'material' }` si le sac ne l'a pas, ou null si `what` ne désigne rien.
 */
function passBetweenBags(run, fromPid, toPid, what) {
  const from = playerOf(run, fromPid)
  if (what.itemId) {
    const item = from.inventory.find((entry) => entry.id === what.itemId)
    if (!item) {
      return { missing: 'item' }
    }
    const stack = Math.max(1, item.quantity ?? 1)
    const quantity = clamp(Math.floor(Number(what.quantity) || stack), 1, stack)
    if (quantity < stack) {
      item.quantity = stack - quantity
      addInventoryItem(run, toPid, { ...deepClone(item), id: uid('gift'), quantity })
    } else {
      removeInventoryItem(run, fromPid, item.id)
      addInventoryItem(run, toPid, item)
    }
    return { label: `${item.name}${quantity > 1 ? ` x${quantity}` : ''}` }
  }
  if (what.material) {
    const material = String(what.material)
    const owned = Object.hasOwn(MATERIAL_LABELS, material) ? (from.materials[material] ?? 0) : 0
    if (owned < 1) {
      return { missing: 'material' }
    }
    const quantity = clamp(Math.floor(Number(what.quantity) || 1), 1, owned)
    from.materials[material] = owned - quantity
    addMaterial(run, toPid, material, quantity)
    return { label: `${MATERIAL_LABELS[material]} x${quantity}` }
  }
  return null
}

export function giveToAlly(run, pid, targetPid, gift = {}) {
  const me = playerOf(run, pid)
  const target = alliesInReach(run, pid).find((other) => other.id === targetPid)
  if (!target) {
    return { ok: false, reason: 'Approche-toi de ton allié pour lui donner quelque chose.' }
  }
  const passed = passBetweenBags(run, pid, targetPid, gift)
  if (passed) {
    if (passed.missing) {
      return { ok: false, reason: passed.missing === 'item' ? 'Cet objet n’est pas dans ton sac.' : 'Tu n’en as pas.' }
    }
    return giftDone(run, pid, target, passed.label)
  }
  const gold = Math.floor(Number(gift.gold) || 0)
  if (gold > 0) {
    if (me.gold < gold) {
      return { ok: false, reason: 'Tu n’as pas autant d’or.' }
    }
    me.gold -= gold
    target.gold += gold
    return giftDone(run, pid, target, `${gold} or`)
  }
  return { ok: false, reason: 'Rien à donner.' }
}

/**
 * Les alliés à terre dont `pid` peut fouiller le sac : sur sa carte, hors combat, à une case au plus, et
 * dont le sac n'est pas vide. (L'utilisateur, le 2026-12-21 : « que l'on puisse récupérer le butin de notre
 * allié, et sans forcément tout récupérer, on peut récupérer ce que l'on veut » — l'allié à terre.)
 */
export function fallenAlliesInReach(run, pid) {
  const me = playerOf(run, pid)
  if (!me || me.dead || me.phase === 'hub' || combatOf(run, pid)) {
    return []
  }
  return playerList(run).filter((other) => {
    if (other.id === pid || !other.dead || other.away || other.mapId !== me.mapId || other.phase === 'hub' || combatOf(run, other.id)) return false
    if (Math.abs(other.position.x - me.position.x) + Math.abs(other.position.y - me.position.y) > 1) return false
    return other.inventory.length > 0 || Object.values(other.materials ?? {}).some((quantity) => quantity > 0)
  })
}

/**
 * `pid` prend dans le sac de l'allié à terre `targetPid` (fallenAlliesInReach) ce qu'il veut, une chose à
 * la fois : `{ itemId, quantity? }` un objet du sac (une pile en partie ou en entier), `{ material,
 * quantity? }` des matériaux (un par défaut). Ni l'or (il porte la pénalité de qui abandonne), ni ce que
 * l'allié a sur lui. Les deux en sont avertis, dans leur journal et à l'écran.
 */
export function takeFromFallenAlly(run, pid, targetPid, what = {}) {
  const me = playerOf(run, pid)
  const target = fallenAlliesInReach(run, pid).find((other) => other.id === targetPid)
  if (!target) {
    return { ok: false, reason: 'Aucun allié à terre à fouiller ici.' }
  }
  const passed = passBetweenBags(run, targetPid, pid, what && typeof what === 'object' ? what : {})
  if (!passed) {
    return { ok: false, reason: 'Rien à prendre.' }
  }
  if (passed.missing) {
    return { ok: false, reason: passed.missing === 'item' ? 'Cet objet n’est plus dans son sac.' : 'Il n’en a plus.' }
  }
  appendLog(run, pid, `Tu prends ${passed.label} dans le sac de ${target.name}.`)
  appendLog(run, targetPid, `${me.name} prend ${passed.label} dans ton sac.`)
  notifyPlayer(run, pid, 'gift', `Tu as pris ${passed.label} dans le sac de ${target.name}.`)
  notifyPlayer(run, targetPid, 'gift', `${me.name} a pris ${passed.label} dans ton sac.`)
  return { ok: true, taken: passed.label }
}

/** Les bourses de butin à portée de `pid` (sur sa case ou à côté). */
export function nearbyLootBags(run, pid) {
  const me = playerOf(run, pid)
  return (currentMapState(run, pid).lootBags ?? []).filter(
    (bag) => Math.abs(bag.x - me.position.x) + Math.abs(bag.y - me.position.y) <= 1,
  )
}

/**
 * `pid` prend dans la bourse `bagId` : un objet (son identifiant), ou 'materials' pour tous les
 * matériaux. Une bourse vide disparaît. Rend ce qui a été pris.
 */
export function takeFromLootBag(run, pid, bagId, what = 'materials') {
  const me = playerOf(run, pid)
  if (combatOf(run, pid) || me.dead) {
    return { ok: false, reason: 'Pas maintenant.' }
  }
  const state = currentMapState(run, pid)
  const bag = (state.lootBags ?? []).find((entry) => entry.id === bagId)
  if (!bag || Math.abs(bag.x - me.position.x) + Math.abs(bag.y - me.position.y) > 1) {
    return { ok: false, reason: 'Cette bourse n’est pas à portée.' }
  }
  let taken = null
  if (what === 'materials') {
    taken = { materials: { ...bag.materials } }
    for (const [material, quantity] of Object.entries(bag.materials)) {
      addMaterial(run, pid, material, quantity)
    }
    bag.materials = {}
    const list = Object.entries(taken.materials).map(([material, quantity]) => `${MATERIAL_LABELS[material] ?? material} x${quantity}`)
    if (list.length) appendLog(run, pid, `Tu ramasses ${list.join(', ')}.`)
  } else {
    const index = bag.items.findIndex((item) => item.id === what)
    if (index < 0) {
      return { ok: false, reason: 'Quelqu’un l’a déjà pris.' }
    }
    const [item] = bag.items.splice(index, 1)
    addInventoryItem(run, pid, item)
    taken = { item }
    appendLog(run, pid, `Tu prends ${item.name}.`)
  }
  if (!bag.items.length && !Object.keys(bag.materials).length) {
    state.lootBags = state.lootBags.filter((entry) => entry.id !== bagId)
  }
  return { ok: true, ...taken }
}

/** Le nombre de monstres encore debout sur une carte, ses deux parties comprises. */
export function remainingEnemies(run, mapId) {
  return (run.world.maps[mapId]?.enemies ?? []).filter((enemy) => enemy.alive).length
}

/**
 * Le dernier monstre d'une carte vient de tomber : la carte est « nettoyée ». C'est noté une fois sur
 * la carte (`cleared`), et dit une fois dans le journal de chaque joueur qui s'y trouve ; l'écran
 * l'annonce à ce moment-là. Une carte agrandie compte ses deux parties, et les monstres ajoutés pour
 * un groupe de trois ou quatre comptent comme les autres. Le tutoriel a son propre déroulé.
 */
function noteMapCleared(run, mapId) {
  const state = run.world.maps[mapId]
  if (!state || state.cleared || mapId === TUTORIAL_MAP_ID || remainingEnemies(run, mapId) > 0) {
    return false
  }
  state.cleared = true
  const name = mapOf(run, mapId)?.name ?? 'la zone'
  for (const player of playerList(run)) {
    if (!player.away && player.mapId === mapId && player.phase !== 'hub') {
      writeLog(run, player.id, `Plus aucun monstre : ${name} est nettoyée.`)
    }
  }
  return true
}

function resolveEnemyDeath(run, pid, enemyRef, participants = [pid]) {
  if (isGroupCampaign(run)) {
    resolveGroupKill(run, pid, enemyRef, participants)
    noteEventKill(run, pid, enemyRef.id, participants)
    noteHellKill(run, pid, enemyRef, participants)
    noteBossFall(run, pid, enemyRef)
    noteMapCleared(run, playerOf(run, pid).mapId)
    return
  }
  const me = playerOf(run, pid)
  const mapState = currentMapState(run, pid)
  const enemy = mapState.enemies.find((entry) => entry.id === enemyRef.id)
  if (!enemy) {
    return
  }

  enemy.alive = false
  enemy.currentHp = 0
  enemy.currentMana = 0

  recordQuestKill(run, pid, enemy.templateId)

  const template = enemyById(enemy.templateId)
  const difficulty = difficultyFor(run)
  const xp = Math.floor((template?.xpReward ?? 50) * difficulty.xpMultiplier)
  const bossMultiplier = enemy.isBoss ? BOSS_GOLD_MULTIPLIER : 1
  const gold = Math.max(1, Math.floor((template?.goldReward ?? 20) * difficulty.lootMultiplier * ENEMY_GOLD_REWARD_FACTOR * bossMultiplier * floorGoldFactor(mapState, enemy)))

  me.gold += gold
  grantXp(run, pid, xp)

  const materialDrops = enemyMaterialDrops(run, pid, enemy)
  for (const drop of materialDrops) {
    addMaterial(run, pid, drop.material, drop.quantity)
  }

  // (un élite et le meneur d'un siège laissent toujours une pièce, tirée comme celle d'un boss)
  const prized = enemy.isBoss || Boolean(enemy.elite) || Boolean(enemy.leader)
  const shouldDropEquipment = prized || chance(NON_BOSS_EQUIPMENT_DROP_CHANCE + (floorHas(mapState, 'enraged') ? FLOOR_RULES.enragedDrop : 0))
  const lootCount = enemy.isBoss ? 2 : shouldDropEquipment ? 1 : 0
  const loots = Array.from({ length: lootCount }, () =>
    buildLootItem({ run, pid, isBoss: prized, bossId: enemy.templateId }),
  )
  if (enemy.isBoss) {
    const map = currentMap(run, pid)
    const isBonusLootMap = Boolean(map?.isSecret || map?.isSecretRoom)
    if (chance(isBonusLootMap ? 0.28 : 0.15)) {
      loots.push(buildSpiritStone(run, pid, rarityRoll({ run, pid, isBoss: true, bias: isBonusLootMap ? 'epic' : null })))
    }
  }
  loots.forEach((item) => addInventoryItem(run, pid, item))

  // le bilan d'un siège s'additionne d'un assaillant à l'autre : il s'affiche à la fin du combat
  const earlier = enemy.wave && me.pendingLootModal?.siege ? me.pendingLootModal : null
  const materials = (earlier?.materials ?? []).map((entry) => ({ ...entry }))
  for (const drop of materialDrops) {
    const known = materials.find((entry) => entry.material === drop.material)
    if (known) known.quantity += drop.quantity
    else materials.push({ material: drop.material, quantity: drop.quantity })
  }
  me.pendingLootModal = {
    enemyName: enemy.wave ? 'Les assaillants de l’autel' : (template?.name ?? 'Ennemi'),
    xp: (earlier?.xp ?? 0) + xp,
    gold: (earlier?.gold ?? 0) + gold,
    materials,
    items: [...(earlier?.items ?? []), ...loots.map((item) => ({ ...item }))],
    ...(enemy.wave ? { siege: true } : {}),
  }

  const lootLine = loots.length
    ? `loot ${loots.map((item) => `${RARITIES[item.rarity].label} ${item.name}`).join(', ')}`
    : 'aucun equipement'
  appendLog(run, pid, `${template?.name ?? 'Ennemi'} vaincu: +${xp} XP, +${gold} or, ${lootLine}.`)

  if (enemy.isBoss) {
    const left = bossesAlive(mapState).length
    if (!left) mapState.bossDefeated = true
    appendLog(run, pid, left ? `${template?.name ?? 'Boss'} vaincu. Un autre boss garde encore ${currentMap(run, pid).name} : la sortie reste verrouillée.` : `Boss de ${currentMap(run, pid).name} vaincu. La sortie est desormais ouverte.`)
  }
  noteEventKill(run, pid, enemy.id, participants)
  noteHellKill(run, pid, enemy, participants)
  noteBossFall(run, pid, enemy)
  noteMapCleared(run, me.mapId)
}

function transitionToMap(run, pid, targetMapId) {
  const me = playerOf(run, pid)
  if (me.snared) {
    return snaredAnswer()
  }
  if (targetMapId === 'ending') {
    run.victory = true
    run.gameOver = true
    appendLog(run, pid, `Victoire: ${me.name} referme la faille d\'onyx.`)
    return { ok: true, ending: true }
  }

  let nextMapId = targetMapId
  if (targetMapId === 'return') {
    nextMapId = me.returnMapId || MAP_ORDER[0]
    // garde-fou : un retour ne ramène jamais sur la carte où l'on est déjà (ni vers une carte disparue) —
    // on ressort alors sur la carte de la campagne où l'on en était
    if (nextMapId === me.mapId || !currentMapById(nextMapId)) {
      nextMapId = MAP_ORDER[me.mapIndex ?? 0] ?? MAP_ORDER[0]
    }
  }

  const nextMap = currentMapById(nextMapId)
  if (!nextMap) {
    return { ok: false, reason: 'Map introuvable.' }
  }
  const nextState = ensureMapState(run, nextMapId)

  const leavingMap = currentMap(run, pid)
  const nextIsHidden = nextMap.isSecret || nextMap.isSecretRoom
  const leavingIsHidden = leavingMap.isSecret || leavingMap.isSecretRoom
  if (nextIsHidden && !leavingIsHidden) {
    me.returnMapId = leavingMap.id
  }
  if (!nextIsHidden && targetMapId === 'return') {
    me.returnMapId = null
  }

  if (me.mapId !== nextMapId) leaveMapEffects(me)
  me.mapId = nextMapId
  arriveOnFloor(run, me, nextMapId)
  const mapOrderIndex = MAP_ORDER.indexOf(nextMapId)
  if (mapOrderIndex >= 0) {
    me.mapIndex = mapOrderIndex
  }
  me.position = { ...nextState.start }
  noteArrival(run, nextMapId)
  revealAround(run, nextMapId, nextState.start.x, nextState.start.y, 2)
  appendLog(run, pid, `Transition vers ${nextMap.name}.`)
  noteHiddenArrival(run, me, nextMap)
  noteArrivalNews(run, me, nextMapId)
  return { ok: true, mapId: nextMapId }
}

/** Ce qu'on lit devant la sortie verrouillée : combien de boss la gardent encore. */
function lockedExitLine(mapState) {
  const left = bossesAlive(mapState).length
  if (left > 1) return `Sortie verrouillée : ${left} boss gardent encore cette zone.`
  return mapState.twinBoss ? 'Sortie verrouillée : il reste un boss à vaincre.' : 'Sortie verrouillee: le boss de la zone est encore vivant.'
}

function portalAtPosition(run, mapState, x, y) {
  if (mapState.exit?.x === x && mapState.exit?.y === y) {
    return { type: 'exit', targetMapId: mapState.exit.targetMapId }
  }
  if (
    mapState.secretPortal &&
    mapState.secretPortalRevealed &&
    mapState.secretPortal.x === x &&
    mapState.secretPortal.y === y
  ) {
    return { type: 'secret', targetMapId: mapState.secretPortal.targetMapId, ...(mapState.secretPortal.hell ? { hell: true } : {}) }
  }
  if (mapState.backPortal && mapState.backPortal.x === x && mapState.backPortal.y === y) {
    return { type: 'back', targetMapId: mapState.backPortal.targetMapId }
  }
  if (mapState.campPortal && mapState.campPortal.x === x && mapState.campPortal.y === y) {
    return { type: 'camp', targetMapId: null }
  }
  return null
}

function resolvePortal(run, pid, portal, mapState) {
  const me = playerOf(run, pid)
  if (portal.type === 'exit' && MAP_ORDER.includes(me.mapId)) {
    return { ok: true, exitChoice: true, portalType: 'exit' }
  }
  if (portal.type === 'secret') {
    return { ok: true, exitChoice: true, portalType: 'secret', targetMapId: portal.targetMapId, ...(portal.hell ? { hell: true } : {}) }
  }
  if (portal.type === 'camp') {
    const gate = mapState.campPortal
    const result = enterHub(run, pid, me.mapId)
    // le portail d'un mage : on en reviendra là où il s'ouvre
    if (result.ok && gate?.mage) {
      me.hubReturnAt = { x: gate.x, y: gate.y }
      if (!gate.away.includes(pid)) gate.away.push(pid)
    }
    return result
  }
  return transitionToMap(run, pid, portal.targetMapId)
}

export function usePortalAtPosition(run, pid) {
  const me = playerOf(run, pid)
  if (run.gameOver) {
    return { ok: false, reason: 'Partie terminee.' }
  }
  if (combatOf(run, pid)) {
    return { ok: false, reason: 'Impossible de prendre un portail en combat.' }
  }

  const mapState = currentMapState(run, pid)
  const position = me.position
  const portal = portalAtPosition(run, mapState, position.x, position.y)
  if (!portal) {
    return { ok: false, reason: 'Aucun portail sur cette case.' }
  }
  if (portal.type === 'exit' && !mapState.bossDefeated) {
    appendLog(run, pid, lockedExitLine(mapState))
    return { ok: true, blockedExit: true, bossesLeft: bossesAlive(mapState).length }
  }
  return resolvePortal(run, pid, portal, mapState)
}

/* ───────── Bombes, tonneaux de poudre et murs fissurés ───────── */

/** Les murs fissurés encore debout d'une carte. */
function standingCracks(mapState) {
  return (mapState.cracks ?? []).filter((crack) => !crack.broken)
}

/**
 * Les fissures d'une carte qu'on vient de créer, et les tonneaux posés devant (voir CRACK_RULES).
 * Une fissure tient une niche : une case de mur qui ne touche le sol que d'un côté — l'ouvrir ne crée
 * jamais de raccourci, et rien de ce qui mène à la sortie ne passe par elle. `avoid` : les cases de mur
 * qu'un levier ouvrira (la niche d'une cache, un passage secret) — ni dessus, ni contre : deux murs
 * qui cèdent côte à côte feraient un tunnel, par où l'on contournerait un passage clé.
 * `firstMap` : toujours un tonneau devant.
 */
function placeCracks(map, tiles, blocked, start, { avoid = [], firstMap = false } = {}) {
  const floor = (x, y) => tiles[y]?.[x] === '.'
  const reachable = walkingDistances(map, tiles, [start])
  const taken = new Set()
  for (const cell of avoid) {
    taken.add(toKey(cell.x, cell.y))
    for (const [nx, ny] of mapNeighbors(cell.x, cell.y)) taken.add(toKey(nx, ny))
  }
  const niches = []
  // ni sur le bord ni dans la dernière colonne : c'est là que la carte s'agrandit à plusieurs
  for (let y = 1; y < map.height - 1; y += 1) {
    for (let x = 1; x < map.width - 2; x += 1) {
      if (tiles[y][x] !== '#' || taken.has(toKey(x, y))) continue
      // (pas contre l'obstacle d'une zone : la niche s'ouvrirait dessus)
      if (mapNeighbors(x, y).some(([nx, ny]) => tiles[ny]?.[nx] === OBSTACLE_TILE)) continue
      const doors = mapNeighbors(x, y).filter(([nx, ny]) => floor(nx, ny))
      if (doors.length !== 1) continue
      const door = { x: doors[0][0], y: doors[0][1] }
      // devant la niche : du sol qu'on rejoint à pied, à quelques pas du départ
      if (!reachable.has(toKey(door.x, door.y)) || (reachable.get(toKey(door.x, door.y)) ?? 0) < 3) continue
      niches.push({ x, y, door })
    }
  }
  const cracks = []
  const barrels = []
  const wanted = (chance(CRACK_RULES.chance) || firstMap ? 1 : 0) + (chance(CRACK_RULES.secondChance) ? 1 : 0)
  for (const niche of shuffled(niches)) {
    if (cracks.length >= wanted) break
    // deux fissures ne se touchent pas, et ne partagent pas leur seuil
    if (cracks.some((crack) => Math.abs(crack.x - niche.x) + Math.abs(crack.y - niche.y) <= 2)) continue
    const crack = { id: uid('crack'), x: niche.x, y: niche.y, broken: false, hides: chance(CRACK_RULES.veinShare) ? 'vein' : 'chest' }
    cracks.push(crack)
    const doorKey = toKey(niche.door.x, niche.door.y)
    if ((firstMap || chance(CRACK_RULES.barrelChance)) && !blocked.has(doorKey)) {
      blocked.add(doorKey)
      barrels.push({ id: uid('barrel'), x: niche.door.x, y: niche.door.y })
    }
  }
  return { cracks, barrels }
}

/** Les parois de salpêtre d'une carte qu'on vient de créer : sur du sol qu'on rejoint, contre un mur. */
/**
 * Les ressources de la région de la carte de rang `mapIndex` (REGIONAL_NODES) : champignons, veines
 * de gemmes, cristal de brume, ossements, cocons. Toujours sur du sol qu'on rejoint à pied depuis
 * `start`. `fog` : l'étage est noyé de brume épaisse ; `sure` : seulement celles qu'une carte de la
 * région porte à coup sûr, une de chaque (pour une partie de carte ajoutée).
 */
function placeRegionalNodes(map, tiles, pool, blocked, start, mapIndex, { fog = false, sure = false } = {}) {
  const rules = REGIONAL_NODES.filter((rule) => mapIndex >= rule.fromMap && (!sure || rule.chance >= 1))
  if (!rules.length) return []
  const reachable = walkingDistances(map, tiles, [start])
  const open = pool.filter((cell) => reachable.has(toKey(cell.x, cell.y)))
  const byWall = open.filter((cell) => mapNeighbors(cell.x, cell.y).some(([nx, ny]) => tiles[ny]?.[nx] === '#'))
  const nodes = []
  for (const rule of rules) {
    const wanted = sure ? 1 : (chance(rule.chance) ? 1 : 0) + (chance(rule.secondChance ?? 0) ? 1 : 0) + (rule.fog && fog ? 1 : 0)
    for (let n = 0; n < wanted; n += 1) {
      const cell = (rule.wall ? takeCellFromPool(byWall, blocked, start, 3) : null) ?? takeCellFromPool(open, blocked, start, 3)
      if (!cell) break
      nodes.push({ id: uid(rule.type), type: rule.type, x: cell.x, y: cell.y, charges: rule.charges })
    }
  }
  return nodes
}

function placeSaltpeter(map, tiles, pool, blocked, start) {
  const reachable = walkingDistances(map, tiles, [start])
  const byWall = pool.filter((cell) => reachable.has(toKey(cell.x, cell.y)) && mapNeighbors(cell.x, cell.y).some(([nx, ny]) => tiles[ny]?.[nx] === '#'))
  const veins = []
  const wanted = (chance(SALTPETER_RULES.chance) ? 1 : 0) + (chance(SALTPETER_RULES.secondChance) ? 1 : 0)
  for (let n = 0; n < wanted; n += 1) {
    const cell = takeCellFromPool(byWall, blocked, start, 3)
    if (!cell) break
    blocked.add(toKey(cell.x, cell.y))
    veins.push({ id: uid('saltpeter'), type: 'saltpeter', x: cell.x, y: cell.y, charges: SALTPETER_RULES.charges })
  }
  return veins
}

// ───────────────────────── Obstacles (data/obstacles.js) ─────────────────────────

/** Remplace la case (x, y) du plan `tiles` (un tableau de lignes) par `tile`. */
function setTile(tiles, x, y, tile) {
  const row = tiles[y]
  if (row && x >= 0 && x < row.length) tiles[y] = row.substring(0, x) + tile + row.substring(x + 1)
}

/** La case (x, y) est désormais connue de tous (sauf en brouillard total). */
function discoverCell(run, mapState, x, y) {
  if (isHardcoreFog(run)) return
  const key = toKey(x, y)
  if (!mapState.discovered.includes(key)) mapState.discovered.push(key)
}

/**
 * Un effet à montrer sur chaque écran de la carte : un obstacle qui cède, un pont qui se bâtit, une
 * corde qui lâche, un objet que la télékinésie déplace… Seuls les derniers sont gardés (`fxSeq` les numérote).
 */
function pushFx(mapState, fx) {
  mapState.fxSeq = (mapState.fxSeq ?? 0) + 1
  mapState.fx = [...(mapState.fx ?? []).slice(-7), { id: mapState.fxSeq, ...fx }]
}

/**
 * L'obstacle `resource` — de ceux qu'on dégage à l'outil — cède : sa case s'ouvre, un tertre livre son
 * coffre. `how` : 'tool', 'blast' (une explosion), 'fire' (le feu), 'lever'. Rend true s'il vient de céder.
 */
function clearWork(run, mapId, mapState, resource, how = 'tool') {
  const table = WORK_TABLE[resource?.type]
  if (!(table?.obstacle || table?.buried) || resource.cleared) return false
  const timers = clockOf(run).maps[mapId]?.harvests
  for (const worker of resource.workers ?? []) delete timers?.[worker]
  delete resource.workers
  delete resource.progress
  resource.charges = 0
  resource.cleared = true
  if (table.obstacle) setTile(mapState.tiles, resource.x, resource.y, '.')
  if (table.buried) {
    // (un coffre enfoui est un butin commun : chacun de ceux qui sont là en a sa part, voir shareChest)
    mapState.chests.push({ id: uid('chest_buried'), x: resource.x, y: resource.y, opened: false, icon: CHEST_ICON, rarityBias: MOUND_RULES.rarity, reward: true, shared: true, buried: true })
  }
  discoverCell(run, mapState, resource.x, resource.y)
  pushFx(mapState, { kind: 'clear', type: resource.type, how, x: resource.x, y: resource.y })
  return true
}

/** L'obstacle à mécanisme `obstacle` s'ouvre pour de bon : sa case devient du sol. Rend true s'il vient de s'ouvrir. */
function openObstacle(run, mapState, obstacle, how) {
  if (!obstacle || obstacle.open) return false
  obstacle.open = true
  setTile(mapState.tiles, obstacle.x, obstacle.y, '.')
  discoverCell(run, mapState, obstacle.x, obstacle.y)
  pushFx(mapState, { kind: 'open', type: obstacle.kind, how, x: obstacle.x, y: obstacle.y })
  return true
}

/** Ce qu'un levier commande parmi les obstacles (`lever.opens`) s'ouvre : un pont-levis s'abaisse, une grille se lève. */
function openByLever(run, mapId, mapState, lever) {
  const obstacle = (mapState.obstacles ?? []).find((entry) => entry.id === lever.opens)
  if (obstacle) return openObstacle(run, mapState, obstacle, 'lever') ? obstacle : null
  const work = (mapState.resources ?? []).find((entry) => entry.id === lever.opens)
  return work && clearWork(run, mapId, mapState, work, 'lever') ? work : null
}

/** Ce qu'il manque encore à un pont à bâtir, matériau par matériau. */
function bridgeLeft(bridge) {
  const left = {}
  for (const [material, quantity] of Object.entries(bridge.cost ?? {})) {
    const missing = quantity - (bridge.paid?.[material] ?? 0)
    if (missing > 0) left[material] = missing
  }
  return left
}

/** « 3 Bois, 1 Minerai » : une liste de matériaux, pour le journal. */
function materialList(bag) {
  return Object.entries(bag).map(([material, quantity]) => `${quantity} ${MATERIAL_LABELS[material] ?? material}`).join(', ')
}

/** `pid` apporte ce qu'il a au pont `bridge` ; le pont est bâti quand tout y est. */
function buildBridge(run, pid, mapState, bridge) {
  const me = playerOf(run, pid)
  if (bridge.open) return { ok: false, reason: 'Le pont est déjà bâti.' }
  const left = bridgeLeft(bridge)
  // (un pont à bâtir à plusieurs : chacun n'en apporte qu'une part)
  let budget = bridge.share ? Math.max(0, bridge.share - (bridge.givers?.[pid] ?? 0)) : Infinity
  if (budget <= 0) {
    return { ok: false, obstacle: 'bridge', reason: `Tu as apporté ta part. Il manque encore ${materialList(left)} : à un allié de les poser.` }
  }
  let given = 0
  bridge.paid ??= {}
  for (const [material, quantity] of Object.entries(left)) {
    const share = Math.min(quantity, me.materials[material] ?? 0, budget)
    if (share <= 0) continue
    me.materials[material] -= share
    bridge.paid[material] = (bridge.paid[material] ?? 0) + share
    given += share
    budget -= share
  }
  if (!given) return { ok: false, obstacle: 'bridge', needs: left, reason: `Il faut ${materialList(left)} pour bâtir ce pont.` }
  if (bridge.share) (bridge.givers ??= {})[pid] = (bridge.givers[pid] ?? 0) + given
  const still = bridgeLeft(bridge)
  if (!Object.keys(still).length) {
    openObstacle(run, mapState, bridge, 'build')
    tellFloor(run, me.mapId, `${me.name} pose la dernière planche : le pont est bâti.`)
    return { ok: true, obstacle: 'bridge', built: true, given }
  }
  pushFx(mapState, { kind: 'plank', x: bridge.x, y: bridge.y })
  appendLog(run, pid, `Tu poses ce que tu as sur le pont : il manque encore ${materialList(still)}.`)
  return { ok: true, obstacle: 'bridge', built: false, given, left: still }
}

/** `pid` prend du feu au brasero : c'est une torche allumée (voir OBSTACLE_RULES.torchSteps). */
function takeFire(run, pid, mapState, brazier) {
  const me = playerOf(run, pid)
  if ((me.visionBoostSteps ?? 0) >= OBSTACLE_RULES.torchSteps) return { ok: false, obstacle: 'brazier', reason: 'Ta torche brûle déjà.' }
  me.visionBoostSteps = OBSTACLE_RULES.torchSteps
  pushFx(mapState, { kind: 'fire', x: brazier.x, y: brazier.y, pid })
  appendLog(run, pid, `Tu allumes une torche au brasero : ${torchStepsLeft(run, pid)} pas de lumière.`)
  return { ok: true, obstacle: 'brazier', torch: me.visionBoostSteps }
}

/** `pid` porte du feu dans la galerie obscure dont `dark` est une case : elle s'éclaire tout entière, pour de bon. */
function lightGallery(run, pid, mapState, dark) {
  const me = playerOf(run, pid)
  if (dark.open) return { ok: false, reason: 'La galerie est déjà éclairée.' }
  if (!((me.visionBoostSteps ?? 0) > 0)) {
    return { ok: false, obstacle: 'dark', reason: 'Il fait trop noir pour s’y engager : il faut du feu — une torche, ou la flamme d’un brasero.' }
  }
  for (const cell of mapState.obstacles.filter((entry) => entry.kind === 'dark' && entry.group === dark.group)) openObstacle(run, mapState, cell, 'light')
  tellFloor(run, me.mapId, `${me.name} porte du feu dans la galerie obscure : on y voit clair.`)
  return { ok: true, obstacle: 'dark', lit: true }
}

/** `pid` ouvre la porte runique, s'il a gagné la clé de l'étage. */
function openRuneDoor(run, pid, mapState, door) {
  const me = playerOf(run, pid)
  if (door.open) return { ok: false, reason: 'La porte est déjà ouverte.' }
  if (!mapState.runeKey) {
    const carried = mapState.enemies.some((enemy) => enemy.alive && enemy.runeCarrier)
    return {
      ok: false,
      obstacle: 'rune_door',
      reason: carried
        ? 'Les runes restent froides : un monstre de l’étage porte la clé.'
        : 'Les runes restent froides : la clé se gagne en remportant l’événement de l’étage.',
    }
  }
  openObstacle(run, mapState, door, 'rune')
  tellFloor(run, me.mapId, `${me.name} présente la clé : les runes s’embrasent, la porte s’ouvre.`)
  return { ok: true, obstacle: 'rune_door', opened: true }
}

/** La clé runique de l'étage est gagnée. */
function grantRuneKey(run, mapId, mapState, line) {
  if (mapState.runeKey) return
  mapState.runeKey = true
  for (const enemy of mapState.enemies) delete enemy.runeCarrier
  const door = (mapState.obstacles ?? []).find((entry) => entry.kind === 'rune_door' && !entry.open)
  if (door) pushFx(mapState, { kind: 'key', x: door.x, y: door.y })
  tellFloor(run, mapId, line)
}

/**
 * Ce qui, sur l'étage, dépend d'autre chose que d'un geste : la clé d'une porte runique (elle vient
 * de l'événement de l'étage quand on le remporte ; faute d'événement, ou s'il est perdu, un monstre
 * la porte), et les coffres enfouis que révèle une chasse au trésor menée à bien.
 */
function tickObstacles(run, mapId, mapState) {
  const event = mapState.event
  if (event?.kind === 'treasure' && event.status === 'done') {
    for (const resource of mapState.resources) {
      if (resource.type !== 'mound' || resource.revealed || !(resource.charges > 0)) continue
      resource.revealed = true
      discoverCell(run, mapState, resource.x, resource.y)
    }
  }
  if (mapState.runeKey || !(mapState.obstacles ?? []).some((entry) => entry.kind === 'rune_door' && !entry.open)) return
  if (event?.status === 'done') {
    grantRuneKey(run, mapId, mapState, 'L’événement est remporté : une clé runique vous revient. La porte runique de l’étage peut s’ouvrir.')
    return
  }
  if (event?.status === 'active' || mapState.enemies.some((enemy) => enemy.alive && enemy.runeCarrier)) return
  const basics = mapState.enemies.filter((enemy) => enemy.alive && !enemy.isBoss && !enemy.wave && !enemyInCombat(run, mapId, enemy.id))
  if (basics.length) randomChoice(basics).runeCarrier = true
  else if (!mapState.enemies.some((enemy) => enemy.alive && !enemy.isBoss)) {
    grantRuneKey(run, mapId, mapState, 'Une clé runique luit parmi les dépouilles : la porte runique de l’étage peut s’ouvrir.')
  }
}

/** `pid` pousse le rocher lourd `rock` d'un pas (dx, dy) : il ne roule que le long de sa rigole, vers sa dalle. */
function pushRock(run, pid, mapState, rock, dx, dy) {
  const me = playerOf(run, pid)
  if (rock.set) return { ok: false, obstacle: 'rock', reason: 'Le rocher est calé sur sa dalle.' }
  const next = rock.lane?.[rock.at + 1]
  if (!next || next.x - rock.x !== dx || next.y - rock.y !== dy) {
    return { ok: false, obstacle: 'rock', reason: 'Le rocher ne roule que le long de sa rigole, vers la dalle.' }
  }
  // à plusieurs sur la carte, il est trop lourd pour un seul
  if (playersOnMap(run, me.mapId).length >= 2) {
    const helper = playersOnMap(run, me.mapId).find((player) => player.id !== pid && !combatOf(run, player.id) && manhattanDistance(player.position, me.position) <= OBSTACLE_RULES.rockHelpReach)
    if (!helper) return { ok: false, obstacle: 'rock', reason: 'Ce rocher est trop lourd pour un seul : il faut un allié à tes côtés pour le pousser.' }
  }
  if (enemyAtPosition(run, next.x, next.y, me.mapId) || playersOnMap(run, me.mapId).some((player) => player.position.x === next.x && player.position.y === next.y)) {
    return { ok: false, obstacle: 'rock', reason: 'Quelque chose encombre la rigole.' }
  }
  const from = [rock.x, rock.y]
  setTile(mapState.tiles, rock.x, rock.y, '.')
  rock.x = next.x
  rock.y = next.y
  rock.at += 1
  setTile(mapState.tiles, rock.x, rock.y, OBSTACLE_TILE)
  pushFx(mapState, { kind: 'push', x: rock.x, y: rock.y, from })
  if (rock.at >= rock.lane.length - 1) {
    rock.set = true
    const slab = (mapState.obstacles ?? []).find((entry) => entry.id === rock.opens)
    if (openObstacle(run, mapState, slab, 'plate')) tellFloor(run, me.mapId, 'Le rocher s’enfonce sur la dalle : une herse de pierre se lève.')
  }
  return { ok: true, obstacle: 'rock', pushed: true, set: rock.set }
}

/** Ce qu'on lit quand on bute contre un obstacle fermé. */
const OBSTACLE_REFUSALS = {
  bridge: 'L’eau barre le passage : il y a un pont à bâtir.',
  drawbridge: 'Le pont-levis est relevé : un levier le commande.',
  slab: 'Une herse de pierre : une dalle la commande, quelque part.',
  rune_door: 'Une porte runique : sa clé se gagne sur l’étage.',
}

/**
 * `pid` bute contre la case fermée (x, y) en avançant de (dx, dy) : s'il y a là un obstacle, ce qu'il
 * en est (un rocher se pousse, une galerie obscure s'éclaire si l'on porte du feu) ; sinon null.
 */
function bumpObstacle(run, pid, mapState, x, y, dx, dy) {
  const obstacle = (mapState.obstacles ?? []).find((entry) => !entry.open && entry.x === x && entry.y === y && OBSTACLES[entry.kind]?.blocks)
  if (obstacle?.kind === 'rock') return pushRock(run, pid, mapState, obstacle, dx, dy)
  if (obstacle?.kind === 'dark') return lightGallery(run, pid, mapState, obstacle)
  if (obstacle) return { ok: false, obstacle: obstacle.kind, reason: OBSTACLE_REFUSALS[obstacle.kind] ?? 'Case bloquee.' }
  const work = (mapState.resources ?? []).find((entry) => entry.x === x && entry.y === y && entry.charges > 0 && WORK_TABLE[entry.type]?.obstacle)
  if (!work) return null
  const table = WORK_TABLE[work.type]
  return { ok: false, obstacle: work.type, reason: `${table.name} : ${TOOLS[table.tool].name.toLowerCase()} en main, on en vient à bout.` }
}

/* ───────── Blocs, plaques de pression, runes (voir PUZZLE_RULES) ───────── */

/** Le bloc qui se tient sur la case (x, y), ou null. */
function blockAt(mapState, x, y) {
  return (mapState.blocks ?? []).find((block) => block.x === x && block.y === y) ?? null
}

/** L'énigme d'un bloc, d'une plaque ou d'un mécanisme (`entity.puzzle`), ou null. */
function puzzleOf(mapState, entity) {
  return (mapState.puzzles ?? []).find((puzzle) => puzzle.id === entity?.puzzle) ?? null
}

const onArea = (puzzle, x, y) => (puzzle?.area ?? []).some(([ax, ay]) => ax === x && ay === y)

/**
 * Pourquoi le bloc `block` ne peut pas glisser sur la case (x, y) — ou null s'il le peut. Il reste
 * sur le dallage de son énigme, sur du sol nu, où ne se tient personne. `leaving` : le joueur qui
 * quitte cette case-là pour le tirer derrière lui.
 */
function blockRefusal(run, mapId, mapState, block, x, y, leaving = null) {
  if (!onArea(puzzleOf(mapState, block), x, y)) return 'Le bloc bute au bord du dallage : il n’ira pas plus loin.'
  if (mapState.tiles[y]?.[x] !== '.') return 'Quelque chose arrête le bloc.'
  if (enemyAtPosition(run, x, y, mapId) || playersOnMap(run, mapId).some((player) => player.id !== leaving && player.position.x === x && player.position.y === y)) {
    return 'Quelqu’un se tient sur le chemin du bloc.'
  }
  const things = [...(mapState.barrels ?? []), ...(mapState.bombs ?? []), ...(mapState.npcs ?? []), ...(mapState.chests ?? []), ...(mapState.resources ?? []).filter((entry) => entry.charges > 0)]
  return things.some((entry) => entry.x === x && entry.y === y) ? 'Quelque chose arrête le bloc.' : null
}

/** Le bloc glisse sur la case (x, y) : sa case d'avant redevient du sol, la nouvelle se ferme. `how` : 'push', 'pull' ou 'reset'. */
function slideBlock(run, mapState, block, x, y, how, pid = null) {
  const from = [block.x, block.y]
  setTile(mapState.tiles, block.x, block.y, '.')
  block.x = x
  block.y = y
  setTile(mapState.tiles, x, y, OBSTACLE_TILE)
  discoverCell(run, mapState, x, y)
  pushFx(mapState, { kind: 'slide', block: block.id, how, x, y, from, ...(pid ? { pid } : {}) })
}

/** `pid` pousse le bloc `block` d'une case (dx, dy) : il avance si rien ne l'arrête. */
function pushBlock(run, pid, mapState, block, dx, dy) {
  const me = playerOf(run, pid)
  const why = blockRefusal(run, me.mapId, mapState, block, block.x + dx, block.y + dy)
  if (why) return { ok: false, obstacle: 'block', reason: why }
  slideBlock(run, mapState, block, block.x + dx, block.y + dy, 'push', pid)
  return { ok: true, obstacle: 'block', pushed: true }
}

/**
 * Les plaques d'une carte suivent ce qui pèse sur elles : un bloc, ou — dès qu'on est plusieurs sur
 * la carte — un joueur debout dessus, sauf sur une plaque lourde. Toutes les plaques d'une énigme
 * enfoncées en même temps : son mécanisme s'ouvre pour de bon (herse, passerelle, mur), son coffre
 * sort du sol.
 */
function syncPuzzles(run, mapId, mapState) {
  if (!mapState?.puzzles?.length) return
  const players = playersOnMap(run, mapId)
  for (const puzzle of mapState.puzzles) {
    const plates = (mapState.obstacles ?? []).filter((entry) => entry.kind === 'plate' && entry.puzzle === puzzle.id)
    let all = plates.length > 0
    for (const plate of plates) {
      const down = puzzle.solved ||
        Boolean(blockAt(mapState, plate.x, plate.y)) ||
        (!plate.heavy && players.length >= 2 && players.some((player) => player.position.x === plate.x && player.position.y === plate.y))
      if (down !== Boolean(plate.down)) {
        plate.down = down
        pushFx(mapState, { kind: 'press', x: plate.x, y: plate.y, down })
      }
      all &&= down
    }
    if (!all || puzzle.solved) continue
    puzzle.solved = true
    const opened = []
    for (const obstacle of (mapState.obstacles ?? []).filter((entry) => puzzle.opens.includes(entry.id))) {
      if (openObstacle(run, mapState, obstacle, 'plate')) opened.push(obstacle.kind)
    }
    for (const [x, y] of puzzle.chests ?? []) {
      // (un butin commun, comme un coffre enfoui : chacun de ceux qui sont là en a sa part, voir shareChest)
      mapState.chests.push({ id: uid('chest_risen'), x, y, opened: false, icon: CHEST_ICON, rarityBias: 'rare', reward: true, shared: true, risen: true })
      discoverCell(run, mapState, x, y)
      pushFx(mapState, { kind: 'rise', x, y })
    }
    tellFloor(run, mapId, {
      slab: 'Les plaques s’enfoncent : une herse de pierre se lève.',
      drawbridge: 'Les plaques s’enfoncent : une passerelle se déploie au-dessus de l’eau.',
      secret_wall: 'Les plaques s’enfoncent : un pan de mur glisse dans le sol.',
    }[opened[0]] ?? 'Les plaques s’enfoncent : un coffre sort du sol.')
  }
}

/** Les énigmes dont `pid` peut toucher la rune de là où il est, et dont un bloc au moins n'est plus à sa place. */
function runesInReach(run, pid) {
  const mapState = currentMapState(run, pid)
  return (mapState.puzzles ?? []).filter((puzzle) => puzzle.rune && withinReach(run, pid, { x: puzzle.rune[0], y: puzzle.rune[1] }) &&
    (mapState.blocks ?? []).some((block) => block.puzzle === puzzle.id && (block.x !== block.home[0] || block.y !== block.home[1])))
}

/**
 * `pid` touche la rune de l'énigme `puzzleId` : chaque bloc revient à sa place. Un bloc dont la place
 * est prise (quelqu'un s'y tient, une charge y est posée) reste où il est — on s'écarte, on recommence.
 * Ce que l'énigme a déjà ouvert le reste.
 */
export function resetPuzzle(run, pid, puzzleId) {
  const me = playerOf(run, pid)
  if (combatOf(run, pid) || me.dead || me.phase === 'hub' || me.snared) {
    return { ok: false, reason: 'Pas maintenant.' }
  }
  const mapState = currentMapState(run, pid)
  const puzzle = runesInReach(run, pid).find((entry) => entry.id === puzzleId)
  if (!puzzle) return { ok: false, reason: 'Cette rune n’a rien à remettre en place.' }
  const blocks = (mapState.blocks ?? []).filter((block) => block.puzzle === puzzle.id)
  const away = (block) => block.x !== block.home[0] || block.y !== block.home[1]
  // ceux qui restent : leur place est prise par quelqu'un, par une charge — ou par un bloc qui reste lui aussi
  const taken = (x, y) => Boolean(enemyAtPosition(run, x, y, me.mapId)) || playersOnMap(run, me.mapId).some((player) => player.position.x === x && player.position.y === y) ||
    [...(mapState.barrels ?? []), ...(mapState.bombs ?? [])].some((entry) => entry.x === x && entry.y === y)
  const staying = new Set(blocks.filter((block) => away(block) && taken(block.home[0], block.home[1])).map((block) => block.id))
  for (let changed = true; changed;) {
    changed = false
    for (const block of blocks) {
      if (staying.has(block.id) || !away(block)) continue
      if (blocks.some((other) => other.id !== block.id && (staying.has(other.id) || !away(other)) && other.x === block.home[0] && other.y === block.home[1])) {
        staying.add(block.id)
        changed = true
      }
    }
  }
  const movers = blocks.filter((block) => away(block) && !staying.has(block.id))
  if (!movers.length) return { ok: false, obstacle: 'rune', reason: 'La rune s’éteint aussitôt : quelqu’un se tient à la place d’un bloc.' }
  // (tous soulevés d'abord, puis reposés : deux blocs peuvent échanger leurs places)
  for (const block of movers) setTile(mapState.tiles, block.x, block.y, '.')
  for (const block of movers) {
    const from = [block.x, block.y]
    block.x = block.home[0]
    block.y = block.home[1]
    pushFx(mapState, { kind: 'slide', block: block.id, how: 'reset', x: block.x, y: block.y, from })
  }
  for (const block of movers) setTile(mapState.tiles, block.x, block.y, OBSTACLE_TILE)
  pushFx(mapState, { kind: 'rune', x: puzzle.rune[0], y: puzzle.rune[1] })
  syncPuzzles(run, me.mapId, mapState)
  appendLog(run, pid, staying.size ? 'La rune s’illumine : les blocs reviennent à leur place — sauf celui dont la place est prise.' : 'La rune s’illumine : les blocs reviennent à leur place.')
  return { ok: true, moved: movers.length, stayed: staying.size }
}

/**
 * La bombe allumée ou le tonneau de poudre de la case (x, y) est poussé d'une case (dx, dy) par
 * celui qui marche dessus, si la case d'après est libre. Rend ce qui a bougé, ou null : la charge
 * reste où elle est, et on l'enjambe comme avant — jamais elle ne barre le chemin. La mèche d'une
 * bombe continue de brûler : elle saute là où elle est arrivée.
 */
function shoveCharge(run, mapId, mapState, x, y, dx, dy) {
  const bomb = (mapState.bombs ?? []).find((entry) => entry.x === x && entry.y === y)
  const charge = bomb ?? (mapState.barrels ?? []).find((entry) => entry.x === x && entry.y === y)
  if (!charge || !clearSpot(run, mapId, mapState, x + dx, y + dy)) return null
  charge.x = x + dx
  charge.y = y + dy
  discoverCell(run, mapState, charge.x, charge.y)
  pushFx(mapState, { kind: 'shove', what: bomb ? 'bomb' : 'barrel', charge: charge.id, x: charge.x, y: charge.y, from: [x, y] })
  return { what: bomb ? 'bomb' : 'barrel', id: charge.id }
}

/** Le pont de cordes de la case (x, y) cède, si plus personne ne s'y tient : il ne supporte qu'un passage. */
function snapRope(run, mapId, mapState, x, y) {
  const rope = (mapState.obstacles ?? []).find((entry) => entry.kind === 'rope' && entry.open && entry.x === x && entry.y === y)
  if (!rope || playersOnMap(run, mapId).some((player) => player.position.x === x && player.position.y === y)) return false
  rope.open = false
  rope.broken = true
  setTile(mapState.tiles, x, y, '~')
  pushFx(mapState, { kind: 'snap', x, y })
  tellFloor(run, mapId, 'Le pont de cordes cède : plus moyen de repasser par là.')
  return true
}

/**
 * `pid` agit sur l'obstacle `obstacleId`, à sa portée : il apporte son bois au pont à bâtir, prend du
 * feu au brasero, éclaire la galerie obscure, ouvre la porte runique.
 */
export function useObstacle(run, pid, obstacleId) {
  const me = playerOf(run, pid)
  if (combatOf(run, pid) || me.dead || me.phase === 'hub' || me.snared) {
    return { ok: false, reason: 'Pas maintenant.' }
  }
  const mapState = currentMapState(run, pid)
  const obstacle = (mapState.obstacles ?? []).find((entry) => entry.id === obstacleId)
  if (!obstacle || !withinReach(run, pid, obstacle)) return { ok: false, reason: 'Rien à faire ici.' }
  if (obstacle.kind === 'bridge') return buildBridge(run, pid, mapState, obstacle)
  if (obstacle.kind === 'brazier') return takeFire(run, pid, mapState, obstacle)
  if (obstacle.kind === 'dark') return lightGallery(run, pid, mapState, obstacle)
  if (obstacle.kind === 'rune_door') return openRuneDoor(run, pid, mapState, obstacle)
  return { ok: false, obstacle: obstacle.kind, reason: OBSTACLE_REFUSALS[obstacle.kind] ?? 'Rien à faire ici.' }
}

/**
 * Les obstacles à mécanisme que le bouton d'action propose à `pid` de là où il est : le pont à bâtir,
 * la porte runique. Le brasero et la galerie obscure n'y sont pas : le feu se prend par le bouton de la
 * torche (brazierInReach), la galerie s'éclaire en y entrant torche allumée (bumpObstacle).
 */
function obstaclesInReach(run, pid) {
  const mapState = currentMapState(run, pid)
  return (mapState.obstacles ?? []).filter((obstacle) => withinReach(run, pid, obstacle) && ['bridge', 'rune_door'].includes(obstacle.kind) && !obstacle.open && !obstacle.broken)
}

/** Le brasero où `pid` peut prendre du feu de là où il est — sa torche ne brûle pas déjà à plein —, ou null. */
export function brazierInReach(run, pid) {
  const me = playerOf(run, pid)
  if (!me || combatOf(run, pid) || me.dead || me.phase === 'hub' || me.snared) return null
  if ((me.visionBoostSteps ?? 0) >= OBSTACLE_RULES.torchSteps) return null
  return (currentMapState(run, pid).obstacles ?? []).find((obstacle) => obstacle.kind === 'brazier' && withinReach(run, pid, obstacle)) ?? null
}

/** Le coffre `chest` est un butin commun : chacun des autres joueurs présents sur la carte en reçoit sa part. */
function shareChest(run, pid, chest) {
  const me = playerOf(run, pid)
  for (const other of playersOnMap(run, me.mapId)) {
    if (other.id === pid) continue
    const item = buildLootItem({ run, pid: other.id, isBoss: false, rarityBias: chest.rarityBias ?? null })
    addInventoryItem(run, other.id, item)
    const gold = randomInt(25, 75)
    other.gold += gold
    const line = `${me.name} ouvre un coffre enfoui. Ta part : ${item.baseName ?? item.name ?? 'un objet'} et ${gold} or.`
    writeLog(run, other.id, line)
    notifyPlayer(run, other.id, 'info', line)
  }
}

/** Les obstacles encore fermés d'un étage : ceux qu'on dégage à l'outil, et ceux à mécanisme qui barrent le passage. */
function standingObstacles(state) {
  return [
    ...(state.resources ?? []).filter((entry) => entry.charges > 0 && WORK_TABLE[entry.type]?.obstacle),
    ...(state.obstacles ?? []).filter((entry) => !entry.open && !entry.set && OBSTACLES[entry.kind]?.blocks),
  ]
}

/** Les cases d'un étage que tout le monde sait ouvrir : celles de son passage clé, tant qu'il tient. */
function keyPassageCells(state) {
  return [
    ...(state.resources ?? []).filter((entry) => entry.passage === 'key' && entry.charges > 0),
    ...(state.obstacles ?? []).filter((entry) => entry.passage === 'key' && !entry.open),
  ]
}

/**
 * Le plan de l'étage tel qu'on y marche pour de bon : un pont de cordes encore tendu y compte pour
 * rompu — il cède derrière qui le passe, l'îlot où il mène n'est pas un endroit où l'on se rejoint.
 * C'est sur ce plan qu'on pose celui qui arrive ou qui reprend (voir startCellFor, freeCellNear,
 * respawnCell) : jamais au-delà d'un obstacle encore fermé.
 */
function arrivalTiles(state) {
  const ropes = (state.obstacles ?? []).filter((entry) => entry.kind === 'rope' && entry.open)
  if (!ropes.length) return state.tiles
  const tiles = [...state.tiles]
  for (const rope of ropes) setTile(tiles, rope.x, rope.y, '~')
  return tiles
}

/**
 * Le plan de l'étage une fois son passage clé ouvert — on l'ouvre toujours : c'est ce plan-là qui dit
 * ce qu'on rejoint à pied quand il s'agit d'agrandir la carte ou d'y poser un PNJ, un piège, un boss.
 * (Les ponts de cordes y comptent pour rompus, comme dans arrivalTiles.)
 */
function openedTiles(state) {
  const cells = keyPassageCells(state)
  const tiles = arrivalTiles(state)
  if (!cells.length) return tiles
  const opened = [...tiles]
  for (const cell of cells) setTile(opened, cell.x, cell.y, '.')
  return opened
}

/**
 * Le plan d'un étage où tout ce qui s'ouvre est ouvert — obstacles des zones, recoins, murs fissurés,
 * murs à levier, herses —, sauf son passage clé s'il tient encore : ce qu'on y rejoint depuis le départ
 * est « du côté du départ ». Rien ne doit jamais relier ce côté-là à l'autre (voir addMapPart).
 */
function keySideTiles(map, state) {
  const passage = new Set(keyPassageCells(state).map((cell) => toKey(cell.x, cell.y)))
  const rows = state.tiles.map((row) => [...String(row)].map((tile) => (tile === GATE_TILE ? '.' : tile)))
  const open = (cell) => {
    if (cell && !passage.has(toKey(cell.x, cell.y)) && rows[cell.y]?.[cell.x] !== undefined) rows[cell.y][cell.x] = '.'
  }
  for (const entry of state.obstacles ?? []) open(entry)
  // (un bloc se déplace : sa case finit toujours par se libérer)
  for (const block of state.blocks ?? []) open(block)
  for (const entry of state.resources ?? []) if (WORK_TABLE[entry.type]?.obstacle) open(entry)
  for (const crack of state.cracks ?? []) open(crack)
  for (const wall of [...leversOf(map, state).flatMap((lever) => lever.opensWalls ?? []), ...(map.leverPuzzle?.opensWalls ?? [])]) open(wall)
  open(state.coop?.gate)
  return rows.map((row) => row.join(''))
}

/**
 * Dit si, sur l'étage `state`, on va de `from` à `to` avec ce que tout le monde a toujours sur soi :
 * la pioche et la hache de départ (éboulis, ronces, toiles, grilles, gués), les leviers et les
 * braseros qu'on rejoint. Ni bombe, ni bois, ni pelle, ni classe particulière ; un pont de cordes
 * compte pour rompu. C'est la règle des passages clés : on ne reste jamais bloqué.
 */
function floorOpens(map, state, from, to) {
  const width = state.tiles[0]?.length ?? map.width
  const wide = width === map.width ? map : { ...map, width }
  // (une herse retombée se relève d'elle-même ; un mur à levier s'ouvre avec son levier : ce n'est pas l'affaire des obstacles)
  const tiles = state.tiles.map((row) => String(row).replaceAll(GATE_TILE, '.'))
  for (const wall of [...leversOf(map, state).flatMap((lever) => lever.opensWalls ?? []), ...(map.leverPuzzle?.opensWalls ?? [])]) {
    if (tiles[wall.y]?.[wall.x] === '#') setTile(tiles, wall.x, wall.y, '.')
  }
  for (const resource of state.resources ?? []) {
    const table = WORK_TABLE[resource.type]
    if (!table?.obstacle || !(resource.charges > 0)) continue
    if ((TOOLS[table.tool]?.start ?? 0) >= (table.minTier ?? 1)) setTile(tiles, resource.x, resource.y, '.')
  }
  for (const rope of (state.obstacles ?? []).filter((entry) => entry.kind === 'rope' && entry.open)) setTile(tiles, rope.x, rope.y, '~')
  const closed = (state.obstacles ?? []).filter((entry) => !entry.open && (entry.kind === 'drawbridge' || entry.kind === 'dark'))
  const levers = [...(state.obstacleLevers ?? [])]
  const braziers = (state.obstacles ?? []).filter((entry) => entry.kind === 'brazier')
  for (;;) {
    const reach = walkingDistances(wide, tiles, [from])
    if (reach.has(toKey(to.x, to.y))) return true
    const near = (cell) => reach.has(toKey(cell.x, cell.y)) || mapNeighbors(cell.x, cell.y).some(([x, y]) => reach.has(toKey(x, y)))
    let opened = false
    for (const obstacle of closed) {
      if (tiles[obstacle.y][obstacle.x] === '.') continue
      const lit = obstacle.kind === 'dark' && braziers.some(near) && near(obstacle)
      const lowered = obstacle.kind === 'drawbridge' && levers.some((lever) => lever.opens === obstacle.id && near(lever))
      if (!lit && !lowered) continue
      setTile(tiles, obstacle.x, obstacle.y, '.')
      opened = true
    }
    if (!opened) return false
  }
}

/** Dit si la sortie de la carte `mapId` se rejoint depuis son départ sans rien d'autre que les outils de départ (voir floorOpens). */
export function exitStaysOpen(run, mapId) {
  const state = run.world?.maps?.[mapId]
  if (!state?.exit) return true
  return floorOpens(mapOf(run, mapId), state, state.start, state.exit)
}

/**
 * Le plus petit barrage entre `start` et `exit` : les cases de sol, parmi celles qu'accepte `allowed`,
 * qu'il suffit de fermer pour que plus aucun chemin ne mène de l'un à l'autre. Null s'il en faut plus
 * de `max`, ou si un chemin ne passe par aucune case qu'on puisse fermer.
 * (Un flot maximal sur la grille, où chaque case qu'on peut fermer ne laisse passer qu'un chemin.)
 */
function smallestCut(map, tiles, start, exit, allowed, max) {
  const index = new Map()
  const cells = []
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      if (!mapIsWalkable(map, x, y, tiles)) continue
      index.set(toKey(x, y), cells.length)
      cells.push({ x, y })
    }
  }
  const s = index.get(toKey(start.x, start.y))
  const t = index.get(toKey(exit.x, exit.y))
  if (s == null || t == null || s === t) return null
  // chaque case : une entrée (2i) et une sortie (2i + 1), reliées par un arc qui vaut 1 si on peut la fermer
  const BIG = 1e6
  const graph = Array.from({ length: cells.length * 2 }, () => [])
  const link = (from, to, room) => {
    graph[from].push({ to, room, back: graph[to].length })
    graph[to].push({ to: from, room: 0, back: graph[from].length - 1 })
  }
  cells.forEach((cell, i) => {
    link(2 * i, 2 * i + 1, i === s || i === t || !allowed(cell) ? BIG : 1)
    for (const [nx, ny] of mapNeighbors(cell.x, cell.y)) {
      const j = index.get(toKey(nx, ny))
      if (j != null) link(2 * i + 1, 2 * j, BIG)
    }
  })
  const source = 2 * s
  const sink = 2 * t + 1
  let flow = 0
  for (;;) {
    const prev = new Array(graph.length).fill(null)
    prev[source] = { node: -1, at: -1 }
    const queue = [source]
    for (let head = 0; head < queue.length && !prev[sink]; head += 1) {
      const node = queue[head]
      for (let at = 0; at < graph[node].length; at += 1) {
        const edge = graph[node][at]
        if (edge.room <= 0 || prev[edge.to]) continue
        prev[edge.to] = { node, at }
        queue.push(edge.to)
      }
    }
    // plus de chemin : le barrage, ce sont les cases où l'on entre encore sans pouvoir en sortir
    if (!prev[sink]) return cells.filter((cell, i) => prev[2 * i] && !prev[2 * i + 1])
    let room = Infinity
    for (let node = sink; node !== source; node = prev[node].node) room = Math.min(room, graph[prev[node].node][prev[node].at].room)
    if (room >= BIG) return null
    for (let node = sink; node !== source; node = prev[node].node) {
      const edge = graph[prev[node].node][prev[node].at]
      edge.room -= room
      graph[node][edge.back].room += room
    }
    flow += room
    if (flow > max) return null
  }
}

/** Dit si `cells` forment une ligne droite sans trou (une rangée ou une colonne de cases qui se suivent). */
function straightLine(cells) {
  if (cells.length < 2) return true
  for (const [along, across] of [['x', 'y'], ['y', 'x']]) {
    if (!cells.every((cell) => cell[across] === cells[0][across])) continue
    const sorted = cells.map((cell) => cell[along]).sort((a, b) => a - b)
    if (sorted.every((value, at) => at === 0 || value === sorted[at - 1] + 1)) return true
  }
  return false
}

/**
 * Le passage clé d'un étage qu'on vient de créer : un obstacle en travers du chemin de la sortie
 * (voir PASSAGE_RULES). Il barre toutes les routes à la fois — un barrage d'éboulis, de ronces ou de
 * toiles, une grille, une rivière et son pont, un pont-levis, une galerie obscure — et s'ouvre
 * toujours avec ce que chacun a sur soi : la pioche, la hache, un levier ou un brasero posé du côté
 * du départ. `tiles` est modifié sur place ; `into` : les listes de l'étage, qu'on complète
 * ({ resources, barrels, obstacles, obstacleLevers }).
 * Rend { kind, cells: [[x, y]…] }, ou null s'il n'y en a pas.
 */
function placeKeyPassage(map, mapIndex, tiles, start, exit, blocked, into, { traps = [], modifiers = [], event = null, cracks = [], walls = [] } = {}) {
  if (!exit || mapIndex < 0) return null
  if (mapIndex > 0 && !chance(PASSAGE_RULES.chance)) return null
  if (modifiers.some((id) => PASSAGE_RULES.pressured.modifiers.includes(id)) || PASSAGE_RULES.pressured.events.includes(event?.kind)) return null
  if (!walkingDistances(map, tiles, [start]).has(toKey(exit.x, exit.y))) return null
  // on cherche le barrage sur le plan « tout ouvert » : les obstacles des zones levés, tous les murs
  // fissurés et les murs à levier tombés — sinon un pont-levis qu'on abaisse, une bombe et un levier
  // offriraient un détour
  const plan = [...tiles]
  // (… et les blocs poussés ailleurs : un bloc qu'on déplace n'ouvre jamais un détour)
  for (const cell of [...into.obstacles, ...into.resources.filter((entry) => WORK_TABLE[entry.type]?.obstacle), ...(into.blocks ?? []), ...cracks, ...walls]) {
    setTile(plan, cell.x, cell.y, '.')
  }
  const fromStart = walkingDistances(map, plan, [start])
  const fromExit = walkingDistances(map, plan, [exit])
  const exitSteps = fromStart.get(toKey(exit.x, exit.y))
  if (!exitSteps) return null
  const nearFlame = (cell) => traps.some((trap) => trap.type === 'flame' && manhattanDistance(trap, cell) <= 1)
  let cut = null
  let nearSide = null
  // plus ou moins loin du départ, pour que le passage ne tombe pas toujours au même endroit
  for (let attempt = 0; attempt < 3 && !cut; attempt += 1) {
    const reach = randomInt(PASSAGE_RULES.startDistance, Math.max(PASSAGE_RULES.startDistance, Math.floor(exitSteps / 2)))
    const allowed = (cell) => {
      const key = toKey(cell.x, cell.y)
      // (du vrai sol : jamais un mur que le plan « tout ouvert » suppose tombé)
      return mapIsWalkable(map, cell.x, cell.y, tiles) && !blocked.has(key) && (fromStart.get(key) ?? 0) >= reach && (fromExit.get(key) ?? 0) >= 2 && !nearFlame(cell)
    }
    const found = smallestCut(map, plan, start, exit, allowed, PASSAGE_RULES.lineMax)
    if (!found?.length) continue
    const shut = [...tiles]
    for (const cell of found) setTile(shut, cell.x, cell.y, '#')
    const side = walkingDistances(map, shut, [start])
    if (side.size < PASSAGE_RULES.nearMin) continue
    cut = found
    nearSide = side
  }
  if (!cut) return null

  // ce qu'on peut poser du côté du départ (un levier, un brasero, un tonneau), à tant de pas du barrage
  const nearCells = (min, max) => shuffled([...nearSide.keys()].map((key) => {
    const [x, y] = key.split(',').map(Number)
    return { x, y }
  }).filter((cell) => {
    if (blocked.has(toKey(cell.x, cell.y))) return false
    const gap = Math.min(...cut.map((entry) => manhattanDistance(entry, cell)))
    return gap >= min && gap <= max
  }))
  const line = straightLine(cut)
  const kinds = mapIndex === 0
    ? [{ kind: PASSAGE_RULES.firstMap, weight: 1 }]
    : PASSAGE_RULES.kinds.filter((rule) => {
      if (mapIndex < rule.from) return false
      if (rule.single && cut.length !== 1) return false
      if (rule.max && cut.length > rule.max) return false
      if (rule.kind === 'bridge') return line && cut.length >= 2
      if (rule.kind === 'drawbridge' || rule.kind === 'dark') return line && nearCells(2, 6).length > 0
      return true
    })
  const kind = weightedChoice(kinds.map((rule) => ({ value: rule.kind, weight: rule.weight }))) ?? 'rubble'
  const cells = shuffled(cut)
  const hold = (cell) => blocked.add(toKey(cell.x, cell.y))
  cells.forEach(hold)

  if (kind === 'bridge' || kind === 'drawbridge') {
    for (const cell of cells) setTile(tiles, cell.x, cell.y, '~')
    if (kind === 'bridge') {
      // un pont à bâtir avec du bois ; sans bois, un gué à combler à la pioche, un peu plus loin
      into.obstacles.push({ id: uid('bridge'), kind: 'bridge', x: cells[0].x, y: cells[0].y, open: false, cost: { wood: OBSTACLE_RULES.bridgeWood }, paid: {}, passage: 'key' })
      into.resources.push({ id: uid('ford'), type: 'ford', x: cells[1].x, y: cells[1].y, charges: 1, passage: 'key' })
    } else {
      const bridge = { id: uid('drawbridge'), kind: 'drawbridge', x: cells[0].x, y: cells[0].y, open: false, passage: 'key' }
      const spot = nearCells(2, 6)[0]
      into.obstacles.push(bridge)
      into.obstacleLevers.push({ id: uid('lever'), x: spot.x, y: spot.y, opens: bridge.id })
      hold(spot)
    }
  } else if (kind === 'dark') {
    const group = uid('dark')
    for (const cell of cells) {
      setTile(tiles, cell.x, cell.y, OBSTACLE_TILE)
      into.obstacles.push({ id: uid('dark'), kind: 'dark', x: cell.x, y: cell.y, open: false, group, passage: 'key' })
    }
    const spot = nearCells(2, 6)[0]
    into.obstacles.push({ id: uid('brazier'), kind: 'brazier', x: spot.x, y: spot.y, open: true })
    hold(spot)
  } else {
    for (const cell of cells) {
      setTile(tiles, cell.x, cell.y, OBSTACLE_TILE)
      into.resources.push({ id: uid(kind), type: kind, x: cell.x, y: cell.y, charges: 1, passage: 'key' })
    }
    // devant un éboulis, parfois, un tonneau de poudre pour qui veut aller vite
    if (kind === 'rubble' && chance(PASSAGE_RULES.barrelChance)) {
      const spot = nearCells(1, 1)[0]
      if (spot) {
        into.barrels.push({ id: uid('barrel'), x: spot.x, y: spot.y, passage: 'key' })
        hold(spot)
      }
    }
  }
  return { kind, cells: cut.map((cell) => [cell.x, cell.y]) }
}

/** Les coffres enfouis d'un étage qu'on vient de créer : des tertres de terre retournée, sur du sol qu'on rejoint. */
function placeMounds(map, tiles, pool, blocked, start) {
  const reachable = walkingDistances(map, tiles, [start])
  const open = pool.filter((cell) => reachable.has(toKey(cell.x, cell.y)))
  const mounds = []
  const wanted = (chance(MOUND_RULES.chance) ? 1 : 0) + (chance(MOUND_RULES.secondChance) ? 1 : 0)
  for (let n = 0; n < wanted; n += 1) {
    const cell = takeCellFromPool(open, blocked, start, MOUND_RULES.startDistance)
    if (!cell) break
    mounds.push({ id: uid('mound'), type: 'mound', x: cell.x, y: cell.y, charges: 1 })
  }
  return mounds
}

/**
 * Un recoin scellé, sur un étage qu'on vient de créer : un coffre ou un filon, et devant lui un
 * obstacle qu'on dégage (éboulis, ronces, toile selon la région). Facultatif, toujours.
 * Deux formes : le fond d'un cul-de-sac, fermé sur son seuil ; ou, dans une salle ouverte, un angle
 * de mur dont on ferme les deux côtés — sans jamais couper le reste de l'étage.
 * Complète `into` ({ resources, chests }) et modifie `tiles` sur place. Rend true s'il en a posé un.
 */
function placeNook(map, mapIndex, tiles, blocked, start, into) {
  if (!chance(NOOK_RULES.chance)) return false
  const reachable = walkingDistances(map, tiles, [start])
  const floor = (x, y) => mapIsWalkable(map, x, y, tiles)
  const free = (cell) => !blocked.has(toKey(cell.x, cell.y))
  // (un vrai mur : ni un obstacle qu'on ouvre — le rocher d'une zone, une herse —, ni de l'eau qu'un pont franchit)
  const solid = (x, y) => (tiles[y]?.[x] ?? '#') === '#'
  const spots = []
  for (const key of reachable.keys()) {
    const [x, y] = key.split(',').map(Number)
    // ni dans les dernières colonnes (la carte s'agrandit par là), ni près du départ
    if (x >= map.width - 2 || (reachable.get(key) ?? 0) < 4 || !free({ x, y })) continue
    // le fond ne touche que du sol (ses seuils) et de vrais murs : rien d'autre ne l'ouvre
    if (!mapNeighbors(x, y).every(([nx, ny]) => floor(nx, ny) || solid(nx, ny))) continue
    const doors = mapNeighbors(x, y).filter(([nx, ny]) => floor(nx, ny)).map(([nx, ny]) => ({ x: nx, y: ny }))
    if (doors.length === 1) {
      // un cul-de-sac : le seuil est une case de couloir, entre le fond et le reste de la carte
      const sill = doors[0]
      if (free(sill) && mapNeighbors(sill.x, sill.y).filter(([nx, ny]) => floor(nx, ny)).length === 2) spots.push({ end: { x, y }, sills: [sill] })
    } else if (doors.length === 2 && doors[0].x !== doors[1].x && doors[0].y !== doors[1].y && doors.every(free)) {
      // un angle de salle : on ferme ses deux côtés, si le reste de l'étage se rejoint toujours
      const shut = [...tiles]
      for (const cell of [{ x, y }, ...doors]) setTile(shut, cell.x, cell.y, '#')
      if (walkingDistances(map, shut, [start]).size === reachable.size - 3) spots.push({ end: { x, y }, sills: doors })
    }
  }
  const spot = randomChoice(spots)
  if (!spot) return false
  const kind = randomChoice(mapIndex >= 13 ? ['web', 'web', 'rubble'] : ['rubble', 'brambles'])
  for (const sill of spot.sills) {
    setTile(tiles, sill.x, sill.y, OBSTACLE_TILE)
    into.resources.push({ id: uid(kind), type: kind, x: sill.x, y: sill.y, charges: 1 })
    blocked.add(toKey(sill.x, sill.y))
  }
  if (chance(NOOK_RULES.veinShare)) {
    into.resources.push(regionalRareNode(mapIndex, spot.end))
  } else {
    into.chests.push({ id: uid('chest_nook'), x: spot.end.x, y: spot.end.y, opened: false, icon: CHEST_ICON, rarityBias: 'rare', reward: true })
  }
  blocked.add(toKey(spot.end.x, spot.end.y))
  return true
}

/** Les huit façons de poser un dessin sur une carte : ses quatre quarts de tour, et leur miroir ([{ x, y, mark }]). */
function patternTurns(rows) {
  const cells = []
  rows.forEach((row, y) => [...row].forEach((mark, x) => {
    if (mark !== ' ') cells.push({ x, y, mark })
  }))
  const turns = []
  for (const flip of [false, true]) {
    for (let turn = 0; turn < 4; turn += 1) {
      turns.push(cells.map(({ x, y, mark }) => {
        let cx = flip ? -x : x
        let cy = y
        for (let n = 0; n < turn; n += 1) [cx, cy] = [-cy, cx]
        return { x: cx, y: cy, mark }
      }))
    }
  }
  return turns
}

/**
 * Un dallage à énigme sur une carte qui suit son plan (voir PUZZLE_PATTERNS) : des blocs, des plaques,
 * une rune, et un coffre qui sort du sol quand toutes les plaques sont enfoncées. Posé là où le plan
 * s'y prête, tourné ou retourné au besoin, et seulement si le reste de l'étage se rejoint encore
 * quand tout le dallage est pris : un bloc, où qu'on le laisse, ne barre jamais rien.
 * La première carte a toujours le sien, au plus près du départ, posé avant tout le reste et sans tirage
 * (PUZZLE_RULES.firstMap : la leçon, ou sa version sans mur si le plan n'a pas de mur libre) ; les autres, parfois. `only` : ce dessin-là,
 * à coup sûr (les essais). Rend l'énigme posée, ou null.
 */
function placePavedPuzzle(map, mapIndex, tiles, blocked, start, into, { only = null } = {}) {
  if (mapIndex < 0) return null
  const first = mapIndex === 0
  if (!only && !first && !chance(PUZZLE_RULES.drawnChance)) return null
  const named = (id) => PUZZLE_PATTERNS.find((pattern) => pattern.id === id)
  const later = PUZZLE_PATTERNS.filter((pattern) => !PUZZLE_RULES.firstMap.includes(pattern.id) && mapIndex >= pattern.from)
  // (les premières cartes dessinées n'ont pas encore d'autre dessin : la leçon y revient)
  const wanted = only ? [named(only)] : first || !later.length ? PUZZLE_RULES.firstMap.map(named) : [randomChoice(later)]
  const reachable = walkingDistances(map, tiles, [start])
  let fits = []
  for (const pattern of wanted.filter(Boolean)) {
    for (const turn of patternTurns(pattern.tiles)) {
      for (let ay = -6; ay < map.height + 6; ay += 1) {
        for (let ax = -6; ax < map.width + 6; ax += 1) {
          const cells = turn.map((cell) => ({ x: cell.x + ax, y: cell.y + ay, mark: cell.mark }))
          const fit = cells.every((cell) => {
            const key = toKey(cell.x, cell.y)
            if (cell.mark === '#') return tiles[cell.y]?.[cell.x] === '#' && !blocked.has(key)
            // (ni dans les dernières colonnes : la carte s'agrandit par là)
            return tiles[cell.y]?.[cell.x] === '.' && reachable.has(key) && !blocked.has(key) && cell.x < map.width - 2 && !(cell.x === start.x && cell.y === start.y)
          })
          if (!fit) continue
          const area = cells.filter((cell) => ':XY_U'.includes(cell.mark))
          const far = Math.min(...cells.filter((cell) => cell.mark === '.').map((cell) => reachable.get(toKey(cell.x, cell.y))))
          if (far < PUZZLE_RULES.startMin) continue
          const shut = [...tiles]
          for (const cell of area) setTile(shut, cell.x, cell.y, '#')
          if (walkingDistances(map, shut, [start]).size !== reachable.size - area.length) continue
          fits.push({ cells, area, far })
        }
      }
    }
    if (fits.length) break
  }
  // la première carte : on le croise en partant — le plus proche, sans tirage (le premier trouvé à cette distance)
  const spot = first ? [...fits].sort((a, b) => a.far - b.far)[0] : randomChoice(fits)
  if (!spot) return null
  const made = new Map()
  for (const cell of spot.cells) {
    blocked.add(toKey(cell.x, cell.y))
    if (cell.mark !== '_' && cell.mark !== 'U') continue
    const plate = { id: uid('plate'), kind: 'plate', x: cell.x, y: cell.y, open: true, ...(cell.mark === 'U' ? { heavy: true } : {}) }
    into.obstacles.push(plate)
    made.set(cell, plate)
  }
  const blocks = spot.cells.filter((cell) => 'XY'.includes(cell.mark))
  for (const block of blocks) setTile(tiles, block.x, block.y, OBSTACLE_TILE)
  return makePuzzle(into, {
    blocks: blocks.map((cell) => ({ x: cell.x, y: cell.y, kind: cell.mark === 'Y' ? 'crate' : 'stone' })),
    plates: [...made.values()],
    area: spot.area,
    rune: spot.cells.find((cell) => cell.mark === '*') ?? null,
    chests: spot.cells.filter((cell) => cell.mark === 'e'),
  })
}

/** Le mur fissuré `crack` cède : la case devient du sol, et ce qu'il cachait apparaît. */
function breakCrack(run, mapId, mapState, crack) {
  const row = mapState.tiles[crack.y]
  if (crack.broken || !row || row[crack.x] !== '#') return false
  mapState.tiles[crack.y] = row.substring(0, crack.x) + '.' + row.substring(crack.x + 1)
  crack.broken = true
  if (crack.hides === 'vein') {
    mapState.resources.push({ id: uid('resource'), type: 'ore', x: crack.x, y: crack.y, charges: CRACK_RULES.veinCharges })
  } else if (crack.hides !== 'room') {
    // (une fissure qui ferme une salle n'a rien dans son épaisseur : le butin est derrière)
    mapState.chests.push({ id: uid('chest_crack'), x: crack.x, y: crack.y, opened: false, icon: CHEST_ICON, rarityBias: 'rare', reward: true })
  }
  if (!isHardcoreFog(run)) {
    const key = toKey(crack.x, crack.y)
    if (!mapState.discovered.includes(key)) mapState.discovered.push(key)
  }
  return true
}

/* ───────── Murs qui tombent, murs qui tiennent (voir WALL_RULES) ───────── */

/** Les huit cases autour de (x, y), diagonales comprises. */
function cellsAround(x, y) {
  return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1], [x + 1, y + 1], [x + 1, y - 1], [x - 1, y + 1], [x - 1, y - 1]]
}

/**
 * La salle du boss d'un étage : un rectangle de cases dont les murs tiennent toujours.
 * `arena` : la salle dégagée d'un étage assemblé (on y ajoute le mur qui l'entoure) ; sinon, les
 * cases à WALL_RULES.bossRing de `cell`, là où le boss est né. `whole` : toute la carte (un boss qui
 * ne quitte pas sa place — Cerbère, le boss du tutoriel — tient la carte entière).
 */
function bossRoomAround(map, cell, { arena = null, whole = false } = {}) {
  if (whole) return { x: 0, y: 0, width: map.width, height: map.height }
  if (arena) return { x: arena.x - 1, y: arena.y - 1, width: arena.width + 2, height: arena.height + 2 }
  const ring = WALL_RULES.bossRing
  return { x: cell.x - ring, y: cell.y - ring, width: ring * 2 + 1, height: ring * 2 + 1 }
}

/**
 * Ce qu'il faut savoir d'un étage pour dire si un mur tient :
 *   gears  : les cases de tout ce qui s'ouvre ou se ferme autrement que par une bombe sur un mur
 *            ordinaire — obstacles d'un passage ou d'une zone (ouverts ou non), seuil d'un recoin, murs
 *            fissurés, murs à levier, herses, rigole d'un rocher ;
 *   held   : les murs qui portent quelque chose (un levier, la réserve d'un défi à plusieurs, le
 *            rocher d'un piège) ;
 *   rooms  : pour chaque case de sol, le numéro de sa « salle » — ce qu'on rejoint à pied quand tout
 *            cela est fermé. Deux salles différentes ne doivent jamais se rejoindre par un mur tombé.
 */
function wallSurvey(map, state) {
  const tiles = state.tiles
  const gears = new Set()
  const held = new Set()
  const gear = (cell) => { if (cell) gears.add(toKey(cell.x, cell.y)) }
  const hold = (cell) => { if (cell) held.add(toKey(cell.x, cell.y)) }
  for (const obstacle of state.obstacles ?? []) {
    if (OBSTACLES[obstacle.kind]?.closed || obstacle.kind === 'plate') gear(obstacle)
    for (const cell of obstacle.lane ?? []) gear(cell)
  }
  for (const resource of state.resources ?? []) if (WORK_TABLE[resource.type]?.obstacle) gear(resource)
  for (const [x, y] of state.passage?.cells ?? []) gears.add(toKey(x, y))
  for (const crack of state.cracks ?? []) gear(crack)
  for (const lever of leversOf(map, state)) {
    hold(lever)
    for (const wall of lever.opensWalls ?? []) gear(wall)
  }
  for (const wall of map?.leverPuzzle?.opensWalls ?? []) gear(wall)
  gear(state.coop?.gate)
  for (const wall of state.coop?.walls ?? []) hold(wall)
  // une énigme de blocs : son dallage, sa rune, la place de son coffre — ses murs tiennent
  for (const cell of puzzleCells(state)) gear(cell)
  for (const trap of state.traps ?? []) {
    gear(trap.gate)
    hold(trap.from)
  }
  tiles.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) if (row[x] === OBSTACLE_TILE || row[x] === GATE_TILE) gears.add(toKey(x, y))
  })
  // les salles : le sol qu'on rejoint de proche en proche, tout mécanisme fermé
  const rooms = new Map()
  const floor = (x, y) => tiles[y]?.[x] === '.' && !gears.has(toKey(x, y))
  let count = 0
  tiles.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (!floor(x, y) || rooms.has(toKey(x, y))) continue
      count += 1
      rooms.set(toKey(x, y), count)
      const queue = [[x, y]]
      while (queue.length) {
        const [cx, cy] = queue.pop()
        for (const [nx, ny] of mapNeighbors(cx, cy)) {
          if (!floor(nx, ny) || rooms.has(toKey(nx, ny))) continue
          rooms.set(toKey(nx, ny), count)
          queue.push([nx, ny])
        }
      }
    }
  })
  return { gears, held, rooms }
}

/**
 * Pourquoi le mur (x, y) de l'étage `state` tient sous une explosion — ou null s'il tombe :
 *   'edge'      : le bord de la carte ;
 *   'boss'      : un mur de la salle du boss ;
 *   'mechanism' : un mur qui porte ou qui touche un passage, l'obstacle d'une zone, le seuil d'un
 *                 recoin, un mur à levier, une herse — de face ou en coin ;
 *   'between'   : le dernier mur entre deux salles que rien d'autre ne relie (les deux rives d'un
 *                 passage, l'intérieur d'une zone ou d'un recoin) : s'il tombait, on contournerait.
 * `survey` : ce que rend wallSurvey, pour ne pas le recalculer.
 */
function wallHolds(map, state, x, y, survey = wallSurvey(map, state)) {
  const tiles = state.tiles
  if (tiles[y]?.[x] !== '#') return null
  if (x <= 0 || y <= 0 || y >= tiles.length - 1 || x >= String(tiles[y]).length - 1) return 'edge'
  if ((state.bossRooms ?? []).some((room) => x >= room.x && x < room.x + room.width && y >= room.y && y < room.y + room.height)) return 'boss'
  const key = toKey(x, y)
  if (survey.held.has(key) || survey.gears.has(key)) return 'mechanism'
  const touched = new Set()
  for (const [nx, ny] of cellsAround(x, y)) {
    const near = toKey(nx, ny)
    if (survey.gears.has(near)) return 'mechanism'
    if (survey.rooms.has(near)) touched.add(survey.rooms.get(near))
  }
  return touched.size > 1 ? 'between' : null
}

/**
 * Ce que ferait une explosion au mur (x, y) de la carte `mapId` : 'falls' (il tombe), ou la raison
 * pour laquelle il tient ('edge', 'boss', 'mechanism', 'between' — voir wallHolds) ; null si ce n'est
 * pas un mur. Rien de cela ne se montre au joueur : aucun mur ne se distingue d'un autre.
 */
export function wallFate(run, mapId, x, y) {
  const state = run.world?.maps?.[mapId]
  if (state?.tiles?.[y]?.[x] !== '#') return null
  if (standingCracks(state).some((crack) => crack.x === x && crack.y === y)) return 'falls'
  return wallHolds(mapOf(run, mapId), state, x, y) ?? 'falls'
}

/** Le mur (x, y) s'effondre : la case devient du sol, des gravats y restent (`brokenWalls`). */
function breakWall(run, mapState, x, y) {
  if (mapState.tiles[y]?.[x] !== '#') return false
  setTile(mapState.tiles, x, y, '.')
  mapState.brokenWalls = [...(mapState.brokenWalls ?? []), [x, y]]
  discoverCell(run, mapState, x, y)
  return true
}

/** Les cases que souffle une explosion partie de (x, y) : une croix, dont chaque bras s'arrête au premier mur (qu'il touche). */
function blastCells(map, mapState, x, y) {
  const cells = [{ x, y, wall: false }]
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let step = 1; step <= BOMB_RULES.reach; step += 1) {
      const cx = x + dx * step
      const cy = y + dy * step
      if (!mapIsWalkable(map, cx, cy, mapState.tiles)) {
        cells.push({ x: cx, y: cy, wall: true })
        break
      }
      cells.push({ x: cx, y: cy, wall: false })
    }
  }
  return cells
}

/**
 * La bombe ou le tonneau `charge` explose sur la carte `mapId`. Le souffle : abat les murs qu'il
 * touche (fissurés ou non ; il ricoche sur ceux qui tiennent toujours, voir wallHolds),
 * blesse les joueurs (hors combat) et les monstres qu'il touche, fait sauter les autres charges,
 * désamorce les pieux, décroche le rocher d'une dalle, et réveille les dormeurs alentour.
 * Rend le compte rendu de l'explosion (aussi gardé dans `mapState.blasts`, pour que chaque écran l'anime).
 */
function explode(run, mapId, mapState, charge, chain = new Set()) {
  chain.add(charge.id)
  mapState.bombs = (mapState.bombs ?? []).filter((entry) => entry.id !== charge.id)
  mapState.barrels = (mapState.barrels ?? []).filter((entry) => entry.id !== charge.id)
  delete mapClockOf(run, mapId).bombs?.[charge.id]
  const map = mapOf(run, mapId)
  const cells = blastCells(map, mapState, charge.x, charge.y)
  const hit = (entity) => cells.some((cell) => !cell.wall && cell.x === entity.x && cell.y === entity.y)
  const owner = run.players[charge.owner]
  const blast = { x: charge.x, y: charge.y, barrel: Boolean(charge.barrel), owner: charge.owner ?? null, cells: cells.filter((cell) => !cell.wall).map((cell) => [cell.x, cell.y]), broken: [], walls: [], bounced: [], hurt: [], enemies: [], traps: [], woke: [], chain: [] }

  // chaque bras touche un mur : fissuré, il livre sa niche ; ordinaire, il tombe — sauf ceux qui
  // tiennent toujours (voir wallHolds), sur lesquels la bombe ricoche
  for (const cell of cells) {
    if (!cell.wall || mapState.tiles[cell.y]?.[cell.x] !== '#') continue
    const crack = standingCracks(mapState).find((entry) => entry.x === cell.x && entry.y === cell.y)
    if (crack) {
      if (breakCrack(run, mapId, mapState, crack)) blast.broken.push({ x: crack.x, y: crack.y, hides: crack.hides })
    } else if (wallHolds(map, mapState, cell.x, cell.y)) {
      blast.bounced.push([cell.x, cell.y])
    } else if (breakWall(run, mapState, cell.x, cell.y)) {
      blast.walls.push([cell.x, cell.y])
    }
  }
  // le souffle balaie les éboulis et met le feu aux ronces et aux toiles qu'il touche
  for (const cell of cells) {
    for (const resource of mapState.resources) {
      if (resource.x !== cell.x || resource.y !== cell.y || !(resource.charges > 0)) continue
      const table = WORK_TABLE[resource.type]
      if (!table?.obstacle || !(table.blast || table.burns)) continue
      clearWork(run, mapId, mapState, resource, table.blast ? 'blast' : 'fire')
    }
  }
  for (const player of playersOnMap(run, mapId)) {
    if (player.dead || player.away || player.phase === 'hub' || combatOf(run, player.id) || player.duel || !hit(player.position)) continue
    const { hpLost, fell } = woundOnMap(run, player.id, derivedStats(run, player.id).maxHp * BOMB_RULES.playerDamage)
    appendLog(run, player.id, `L’explosion te souffle ! (−${hpLost} PV)`)
    if (fell) fallOnMap(run, player.id, 'L’explosion t’a tué.', `${player.name} a été soufflé par une explosion.`)
    blast.hurt.push({ pid: player.id, hpLost, fell, dead: Boolean(player.dead) })
  }
  for (const enemy of mapState.enemies) {
    if (!enemy.alive || enemyInCombat(run, mapId, enemy.id) || !hit(enemy)) continue
    const template = enemyById(enemy.templateId)
    const loss = Math.max(1, Math.floor((template?.maxHp ?? 1) * (enemy.isBoss ? BOMB_RULES.bossDamage : BOMB_RULES.enemyDamage)))
    const before = enemy.currentHp
    // (il lui reste toujours un souffle de vie : une bombe ne remplace pas le combat)
    enemy.currentHp = Math.max(1, enemy.currentHp - loss)
    enemy.shaken = true
    blast.enemies.push({ id: enemy.id, hpLost: before - enemy.currentHp })
  }
  for (const trap of mapState.traps ?? []) {
    if (trap.triggered || !hit(trap)) continue
    if (trap.type === 'spike' || trap.type === 'snare') {
      trap.triggered = true
      blast.traps.push({ id: trap.id, type: trap.type })
    } else if (trap.type === 'boulder' && owner && owner.mapId === mapId && !owner.away) {
      dropBoulder(run, owner.id, trap)
      blast.traps.push({ id: trap.id, type: trap.type })
    }
  }
  if (owner && owner.mapId === mapId && !owner.away) {
    if (blast.walls.length) appendLog(run, owner.id, blast.walls.length > 1 ? 'Les murs s’effondrent.' : 'Le mur s’effondre.')
    else if (blast.bounced.length && !blast.broken.length) appendLog(run, owner.id, 'L’explosion ricoche sur le mur : celui-là ne cédera pas.')
  }
  blast.woke = makeNoise(run, mapId, charge, BOMB_RULES.noise)
  // les voisins voient ce qui a sauté, sauf en brouillard total
  mapState.blastSeq = (mapState.blastSeq ?? 0) + 1
  blast.id = mapState.blastSeq
  mapState.blasts = [
    ...(mapState.blasts ?? []).slice(-5),
    // (ce que chaque écran doit en montrer : la croix, les murs tombés, ceux qui ont tenu, et qui a été soufflé)
    { id: blast.id, x: blast.x, y: blast.y, barrel: blast.barrel, cells: blast.cells, broken: blast.broken.map((cell) => [cell.x, cell.y]), walls: blast.walls, bounced: blast.bounced, hurt: blast.hurt.map((entry) => ({ ...entry })) },
  ]
  // les autres charges prises dans le souffle sautent à leur tour
  for (const other of [...(mapState.bombs ?? []), ...(mapState.barrels ?? [])]) {
    if (chain.has(other.id) || !hit(other)) continue
    blast.chain.push(explode(run, mapId, mapState, { ...other, owner: other.owner ?? charge.owner, barrel: other.barrel ?? !('fuse' in other) }, chain))
  }
  return blast
}

/** `pid` pose une bombe sur sa case : la mèche brûle pendant ses prochains pas (voir BOMB_RULES). */
export function placeBomb(run, pid) {
  const me = playerOf(run, pid)
  if (combatOf(run, pid) || me.dead || me.phase === 'hub' || me.snared) {
    return { ok: false, reason: 'Pas maintenant.' }
  }
  if ((me.materials.bomb ?? 0) < 1) {
    return { ok: false, reason: 'Tu n’as pas de bombe.' }
  }
  const mapState = currentMapState(run, pid)
  const { x, y } = me.position
  mapState.bombs ??= []
  if (mapState.bombs.some((bomb) => bomb.x === x && bomb.y === y)) {
    return { ok: false, reason: 'Une mèche brûle déjà ici.' }
  }
  me.materials.bomb -= 1
  const bomb = lightFuse(run, me.mapId, { id: uid('bomb'), x, y, owner: pid })
  mapState.bombs.push(bomb)
  appendLog(run, pid, `Bombe posée : elle saute dans ${bomb.fuse} secondes. Écarte-toi.`)
  tellOthersHere(run, pid, `${me.name} pose une bombe : écartez-vous !`)
  return { ok: true, bomb }
}

/** Les tonneaux de poudre que `pid` peut faire sauter : ceux à portée de main, et pour un archer ou un mage ceux en ligne droite dégagée. */
export function barrelsInReach(run, pid) {
  const me = playerOf(run, pid)
  if (!me?.position || me.phase === 'hub') return []
  const mapState = currentMapState(run, pid)
  const map = currentMap(run, pid)
  const ranged = BOMB_RULES.igniteClasses.includes(me.classId)
  const list = []
  for (const barrel of mapState.barrels ?? []) {
    const dx = barrel.x - me.position.x
    const dy = barrel.y - me.position.y
    const steps = Math.abs(dx) + Math.abs(dy)
    if (steps <= 1) {
      list.push({ barrel, far: false })
      continue
    }
    if (!ranged || (dx !== 0 && dy !== 0) || steps > BOMB_RULES.igniteRange) continue
    let clear = true
    for (let step = 1; step < steps; step += 1) {
      const cx = me.position.x + Math.sign(dx) * step
      const cy = me.position.y + Math.sign(dy) * step
      if (!mapIsWalkable(map, cx, cy, mapState.tiles)) clear = false
    }
    if (clear) list.push({ barrel, far: true })
  }
  return list
}

/**
 * `pid` met le feu au tonneau `barrelId`. À portée de main : la mèche brûle comme celle d'une bombe.
 * De loin (archer, mage, en ligne droite dégagée) : il saute tout de suite.
 */
export function igniteBarrel(run, pid, barrelId) {
  const me = playerOf(run, pid)
  if (combatOf(run, pid) || me.dead || me.phase === 'hub' || me.snared) {
    return { ok: false, reason: 'Pas maintenant.' }
  }
  const entry = barrelsInReach(run, pid).find((option) => option.barrel.id === barrelId)
  if (!entry) {
    return { ok: false, reason: 'Ce tonneau n’est pas à portée.' }
  }
  const mapState = currentMapState(run, pid)
  if (entry.far) {
    appendLog(run, pid, me.classId === 'archer' ? 'Ta flèche enflammée fait sauter le tonneau.' : 'Ton trait de feu fait sauter le tonneau.')
    return { ok: true, far: true, blast: explode(run, me.mapId, mapState, { ...entry.barrel, owner: pid, barrel: true }) }
  }
  mapState.barrels = mapState.barrels.filter((barrel) => barrel.id !== barrelId)
  mapState.bombs ??= []
  const bomb = lightFuse(run, me.mapId, { id: entry.barrel.id, x: entry.barrel.x, y: entry.barrel.y, owner: pid, barrel: true })
  mapState.bombs.push(bomb)
  appendLog(run, pid, `Mèche allumée : le tonneau saute dans ${bomb.fuse} secondes. Écarte-toi.`)
  tellOthersHere(run, pid, `${me.name} allume un tonneau de poudre : écartez-vous !`)
  return { ok: true, far: false, bomb }
}

/**
 * Allume la mèche de `bomb` (une bombe qu'on pose, un tonneau qu'on enflamme) sur la carte `mapId` :
 * elle brûle BOMB_RULES.fuseMs, que son poseur bouge ou non. `bomb.fuse` : les secondes qu'il lui
 * reste, arrondies au-dessus — c'est le compte à rebours que chaque écran affiche.
 */
function lightFuse(run, mapId, bomb) {
  const clock = mapClockOf(run, mapId)
  clock.bombs ??= {}
  clock.bombs[bomb.id] = clockOf(run).t + BOMB_RULES.fuseMs
  bomb.fuse = Math.ceil(BOMB_RULES.fuseMs / 1000)
  return bomb
}

/** Les mèches brûlent avec l'horloge : le compte à rebours descend seconde après seconde, puis la charge saute. */
function tickBombs(run, mapId, mapState, mapClock, now, events) {
  if (!mapState.bombs?.length) return
  mapClock.bombs ??= {}
  for (const bomb of [...mapState.bombs]) {
    // (l'horloge ne survit ni à un chargement ni à une carte désertée : la mèche reprend alors où son compte à rebours en était)
    const due = (mapClock.bombs[bomb.id] ??= now + Math.min(BOMB_RULES.fuseMs, Math.max(1, bomb.fuse) * 1000))
    if (!mapState.bombs.includes(bomb)) continue
    if (now < due) {
      bomb.fuse = Math.max(1, Math.ceil((due - now) / 1000))
      continue
    }
    events.push({ type: 'blast', mapId, blast: explode(run, mapId, mapState, bomb) })
  }
}

/** Le délai entre deux pas de ce joueur sur la carte, en millisecondes (vitesse de base, raccourcie par son équipement). */
export function walkStepMs(run, pid) {
  const bonus = clamp(derivedStats(run, pid).moveSpeedPercent ?? 0, 0, WALK_RULES.speedCap)
  return Math.round(WALK_RULES.stepMs / (1 + bonus))
}

/**
 * La cadence de marche, tenue par le moteur : rend 0 si ce joueur peut faire un pas maintenant (et
 * le compte), sinon le temps qu'il lui reste à attendre. Un pas peut arriver un peu en avance
 * (`WALK_RULES.tolerance` : battement de l'horloge, à-coups du réseau), mais le suivant attend
 * d'autant : à la longue, personne ne fait plus d'un pas par délai, même en martelant.
 * L'heure est celle du moteur (`run.clock.t`, donnée par tickWorld).
 */
function paceStep(run, pid) {
  const clock = clockOf(run)
  clock.walk ??= {}
  const stepMs = walkStepMs(run, pid)
  let next = clock.walk[pid] ?? 0
  // (horloge repartie de zéro, vieille sauvegarde : une échéance impossible ne bloque personne)
  if (next > clock.t + stepMs + WALK_RULES.tolerance) next = 0
  if (clock.t < next - WALK_RULES.tolerance) {
    return Math.ceil(next - WALK_RULES.tolerance - clock.t)
  }
  clock.walk[pid] = Math.max(next, clock.t) + stepMs
  return 0
}

/**
 * Un pas sur la carte. `options.paced` : le pas vient d'un joueur (écran de l'hôte ou invité) et
 * passe par la cadence de marche — trop tôt, il est refusé sans rien changer (`tooSoon`, et `wait`
 * millisecondes à patienter). L'hôte l'impose à tous les invités.
 */
export function attemptMove(run, pid, dx, dy, options = {}) {
  const me = playerOf(run, pid)
  if (run.gameOver) {
    return { ok: false, reason: 'Partie terminée.' }
  }
  if (combatOf(run, pid)) {
    return { ok: false, reason: 'Impossible de se déplacer en combat.' }
  }
  if (me.dead) {
    return { ok: false, reason: 'Tu es tombé : un allié peut te relever avec une pierre de résurrection.' }
  }
  if (me.duel) {
    return { ok: false, reason: 'Le duel n’est pas fini.' }
  }
  if (me.snared) {
    return snaredAnswer()
  }
  if (options.paced) {
    const wait = paceStep(run, pid)
    if (wait > 0) {
      return { ok: false, tooSoon: true, wait }
    }
  }

  const map = currentMap(run, pid)
  const mapState = currentMapState(run, pid)
  const px = me.position.x
  const py = me.position.y
  const nx = px + dx
  const ny = py + dy

  // tirer : il tient le bloc qui est dans son dos et recule — le bloc le suit, s'il le peut
  const towed = options.pull ? blockAt(mapState, px - dx, py - dy) : null
  if (towed) {
    const why = !mapIsWalkable(map, nx, ny, mapState.tiles) || enemyAtPosition(run, nx, ny, map.id)
      ? 'Pas la place de reculer.'
      : blockRefusal(run, map.id, mapState, towed, px, py, pid)
    if (why) return { ok: false, obstacle: 'block', reason: why }
  }
  let pushed = null
  if (!mapIsWalkable(map, nx, ny, mapState.tiles)) {
    // un bloc : on le pousse d'une case et on avance avec lui
    const block = blockAt(mapState, nx, ny)
    const shoved = block ? pushBlock(run, pid, mapState, block, dx, dy) : null
    if (!shoved?.ok) {
      return shoved ?? pushCoopGate(run, pid, mapState, nx, ny) ?? bumpObstacle(run, pid, mapState, nx, ny, dx, dy) ?? { ok: false, reason: 'Case bloquee.' }
    }
    pushed = 'block'
  }
  // Un ennemi déjà aux prises avec un autre joueur garde sa case : s'en approcher, c'est rejoindre son combat.
  const occupant = enemyAtPosition(run, nx, ny, map.id)
  if (occupant && enemyInCombat(run, map.id, occupant.id)) {
    const joined = joinCombat(run, pid, combatHoldingEnemy(run, map.id, occupant.id))
    return joined ? { ok: true, combat: true, joined: true } : { ok: false, reason: 'Cet ennemi est déjà en plein combat.' }
  }
  // une bombe allumée, un tonneau de poudre : il les pousse devant lui (sinon il les enjambe)
  if (!pushed && shoveCharge(run, map.id, mapState, nx, ny, dx, dy)) pushed = 'charge'

  me.position = { x: nx, y: ny }
  if (towed) slideBlock(run, mapState, towed, px, py, 'pull', pid)
  const moved = { ...(pushed ? { pushed } : {}), ...(towed ? { pulled: true } : {}) }
  syncPuzzles(run, map.id, mapState)
  // (un pas : il lâche ce qu'il récoltait)
  stopHarvest(run, pid)
  // un pont de cordes cède derrière celui qui le quitte
  snapRope(run, map.id, mapState, px, py)
  // furtif : ce pas-ci, personne ne le remarque ; il lui en reste un de moins
  const sneaking = Boolean(me.stealth)
  if (sneaking) {
    me.stealth.steps -= 1
    if (me.stealth.steps <= 0) {
      delete me.stealth
      appendLog(run, pid, 'Tu n’es plus furtif.')
    }
  }
  const visionBoost = me.visionBoostSteps ?? 0
  revealAround(run, map.id, nx, ny, visionBoost > 0 ? 3 : 2)
  if (visionBoost > 0) {
    me.visionBoostSteps = Math.max(0, visionBoost - (floorHas(mapState, 'night') ? FLOOR_RULES.nightTorchBurn : 1))
  }
  noteEventStep(run, pid, mapState, nx, ny)
  // la brûlure d'un jet de flammes le suit, pas après pas
  const burnEvent = noteBurnStep(run, pid)
  // mort sur la carte (brûlure, brume, piège) : seul il a repris plus loin, à plusieurs il gît là où il est tombé — le pas s'arrête là
  if (burnEvent?.fell) {
    syncCoopGate(run, map.id)
    return { ok: true, fell: 'burn', dead: Boolean(me.dead), burnEvent }
  }
  if (noteStormStep(run, pid, mapState, { x: px, y: py }, nx, ny)) {
    syncCoopGate(run, map.id)
    return { ok: true, fell: 'mist', dead: Boolean(me.dead), burnEvent }
  }
  syncCoopGate(run, map.id)

  const trap = trapAtPosition(run, nx, ny, map.id)
  let trapEvent = trap ? triggerTrap(run, pid, trap, { x: px, y: py }) : null
  // se jeter sous un rocher qui roule, c'est le prendre aussi
  const rock = rollingBoulderAt(mapState, nx, ny)
  if (rock && !trapEvent?.fell && !rock.boulder.hit.includes(pid)) {
    trapEvent = boulderHit(run, pid, rock)
  }
  if (!trapEvent?.fell) {
    for (const source of mapState.traps ?? []) {
      if (source.type !== 'arrow') continue
      const arrow = source.volley?.arrows.find(a => a.x === nx && a.y === ny && !a.hit.includes(pid))
      if (arrow) {
        trapEvent = arrowHit(run, pid, arrow)
        break
      }
    }
  }
  if (trapEvent?.fell) {
    syncCoopGate(run, map.id)
    return { ok: true, fell: 'trap', dead: Boolean(me.dead), trapEvent, burnEvent }
  }

  const enemy = enemyAtPosition(run, nx, ny, map.id)
  if (enemy) {
    startCombat(run, pid, enemy)
    return { ok: true, combat: true, trapEvent, burnEvent }
  }
  // (furtif, on passe à côté sans être vu ; un ennemi endormi par une flèche ne remarque personne)
  const adjacentEnemy = sneaking ? null : noticingEnemyNextTo(run, nx, ny, map.id)
  if (adjacentEnemy) {
    startCombat(run, pid, adjacentEnemy)
    return { ok: true, combat: true, trapEvent, burnEvent }
  }
  // à côté d'un combat d'allié : on le rejoint (furtif, on choisit : il faut marcher sur l'ennemi)
  const besideFight = !sneaking && ensureMapState(run, map.id).enemies.find(
    (entry) => entry.alive && Math.abs(entry.x - nx) + Math.abs(entry.y - ny) === 1 && enemyInCombat(run, map.id, entry.id),
  )
  if (besideFight && joinCombat(run, pid, combatHoldingEnemy(run, map.id, besideFight.id))) {
    return { ok: true, combat: true, joined: true, trapEvent, burnEvent }
  }

  const deferPortalTransition = options.deferPortalTransition ?? false
  const portal = portalAtPosition(run, mapState, nx, ny)
  if (portal) {
    if (portal.type === 'exit' && !mapState.bossDefeated) {
      appendLog(run, pid, lockedExitLine(mapState))
      return { ok: true, blockedExit: true, bossesLeft: bossesAlive(mapState).length, trapEvent, burnEvent }
    }
    if (deferPortalTransition) {
      return { ok: true, portalPrompt: portal, trapEvent, burnEvent }
    }
    return { ...resolvePortal(run, pid, portal, mapState), trapEvent, burnEvent }
  }

  const chest = chestAtPosition(run, nx, ny, map.id)
  if (chest) {
    appendLog(run, pid, 'Un coffre ancien est à proximité. Ouvre-le pour récupèrer son contenu.')
  }

  return { ok: true, trapEvent, burnEvent, ...moved }
}

function consumeCooldowns(cooldowns) {
  for (const key of Object.keys(cooldowns)) {
    cooldowns[key] = Math.max(0, cooldowns[key] - 1)
  }
}

function effectAmount(effects, type, stat) {
  return effects
    .filter((effect) => effect.type === type && (!stat || effect.stat === stat))
    .reduce((sum, effect) => sum + (effect.value ?? 0), 0)
}

function reduceEffects(effects) {
  for (const effect of effects) {
    effect.turns -= 1
  }
  return effects.filter((effect) => effect.turns > 0 && (effect.type !== 'shield' || effect.value > 0))
}

function takeDamage(targetHp, targetEffects, incomingDamage, targetStats = {}, options = {}) {
  const ignoreAvoidance = options.ignoreAvoidance ?? false
  let damage = incomingDamage
  const damageReduction = clamp(targetStats.damageReductionPercent ?? 0, 0, 0.55)
  if (damageReduction > 0) {
    damage = Math.max(0, Math.floor(damage * (1 - damageReduction)))
  }

  const guardEffect = !ignoreAvoidance && targetEffects.find((e) => e.type === 'guard' && e.value > 0)
  if (guardEffect) {
    guardEffect.value = 0
    guardEffect.turns = 0
    const beforeGuard = damage
    damage = Math.max(1, Math.floor(damage * (1 - (guardEffect.block ?? 0.75))))
    const guardBlocked = beforeGuard - damage
    let shieldAbsorbed = 0
    for (const shield of targetEffects.filter((effect) => effect.type === 'shield' && effect.value > 0)) {
      if (damage <= 1) break
      const absorbed = Math.min(shield.value, damage - 1)
      shield.value -= absorbed
      damage -= absorbed
      shieldAbsorbed += absorbed
    }
    for (let i = targetEffects.length - 1; i >= 0; i--) {
      if (targetEffects[i].type === 'shield' && targetEffects[i].value <= 0) targetEffects.splice(i, 1)
    }
    return { hp: Math.max(0, targetHp - damage), damage, dodged: false, parried: true, parryBlocked: guardBlocked, shieldAbsorbed }
  }

  const guaranteedDodge = targetEffects.find(
    (effect) =>
      effect.value > 0 &&
      (effect.type === 'dodge' || (effect.type === 'buff' && (effect.stat === 'dodge' || effect.stat === 'dodgeChance'))),
  )
  if (!ignoreAvoidance && guaranteedDodge) {
    guaranteedDodge.value = 0
    guaranteedDodge.turns = 0
    return { hp: targetHp, damage: 0, dodged: true, parried: false, shieldAbsorbed: 0 }
  }

  if (!ignoreAvoidance) {
    const dodgeChance = clamp(
      (targetStats.dodgeChance ?? 0) +
      effectAmount(targetEffects, 'buff', 'dodgeChance') -
      effectAmount(targetEffects, 'debuff', 'dodgeChance'),
      0,
      0.72,
    )
    if (chance(dodgeChance)) {
      return { hp: targetHp, damage: 0, dodged: true, parried: false, shieldAbsorbed: 0 }
    }

    const parryChance = clamp(
      (targetStats.parryChance ?? 0) +
      effectAmount(targetEffects, 'buff', 'parryChance') -
      effectAmount(targetEffects, 'debuff', 'parryChance'),
      0,
      0.62,
    )
    if (chance(parryChance)) {
      const reduction = clamp(targetStats.parryReduction ?? 0.45, 0.2, 0.85)
      const beforeParry = damage
      damage = Math.max(0, Math.floor(damage * (1 - reduction)))
      const parryBlocked = beforeParry - damage
      if (damage <= 0) {
        return { hp: targetHp, damage: 0, dodged: false, parried: true, parryBlocked, shieldAbsorbed: 0 }
      }
      let shieldAbsorbed = 0
      for (const shield of targetEffects.filter((effect) => effect.type === 'shield' && effect.value > 0)) {
        if (damage <= 0) break
        const absorbed = Math.min(shield.value, damage)
        shield.value -= absorbed
        damage -= absorbed
        shieldAbsorbed += absorbed
      }
      for (let i = targetEffects.length - 1; i >= 0; i--) {
        if (targetEffects[i].type === 'shield' && targetEffects[i].value <= 0) targetEffects.splice(i, 1)
      }
      if (damage > 0) {
        const sleepIdxParry = targetEffects.findIndex((e) => e.type === 'debuff' && e.stat === 'sleep' && e.turns > 0)
        if (sleepIdxParry >= 0) targetEffects.splice(sleepIdxParry, 1)
      }
      return { hp: Math.max(0, targetHp - damage), damage, dodged: false, parried: true, parryBlocked, shieldAbsorbed }
    }
  }

  if (damage > 0) {
    const sleepIdx = targetEffects.findIndex((e) => e.type === 'debuff' && e.stat === 'sleep' && e.turns > 0)
    if (sleepIdx >= 0) targetEffects.splice(sleepIdx, 1)
  }

  let shieldAbsorbed = 0
  for (const shield of targetEffects.filter((effect) => effect.type === 'shield' && effect.value > 0)) {
    if (damage <= 0) break
    const blocked = Math.min(shield.value, damage)
    shield.value -= blocked
    damage -= blocked
    shieldAbsorbed += blocked
  }
  for (let i = targetEffects.length - 1; i >= 0; i--) {
    if (targetEffects[i].type === 'shield' && targetEffects[i].value <= 0) targetEffects.splice(i, 1)
  }

  return { hp: Math.max(0, targetHp - damage), damage, dodged: false, parried: false, shieldAbsorbed }
}

function computeDamage(attacker, defender, power, extraPercent = 0, armorPen = 0) {
  const base = attacker.attack * power + randomInt(-4, 6)
  const didCrit = chance(attacker.critChance ?? 0)
  const crit = didCrit ? 1 + (attacker.critDamage ?? 0.45) : 1
  const mitigatedDefense = defender.defense * (1 - armorPen)
  const mitigation = 100 / (100 + mitigatedDefense * 5)
  return {
    damage: Math.max(1, Math.floor(base * crit * mitigation * (1 + extraPercent))),
    crit: didCrit,
  }
}

function skillPowerByAp(side, skill, attacker) {
  const power = skill.power ?? 1
  if (side !== 'player') {
    return power
  }
  const normalAttackCost = Math.max(1, attacker.normalAttackCost ?? COMBAT_NORMAL_ATTACK_COST)
  const expectedEquivalent = Math.max(1, (skill.apCost ?? normalAttackCost) / normalAttackCost)
  return Math.max(power, expectedEquivalent)
}

function statusChance(run, side, attacker, defender, baseChance = 0) {
  const difficulty = difficultyFor(run)
  const difficultyFactor = side === 'player' ? difficulty.playerStatusMultiplier ?? 1 : difficulty.enemyStatusMultiplier ?? 1
  const attackerBonus = side === 'player' ? attacker.statusChance ?? 0 : (attacker.toppleChance ?? 0) * 0.35
  const resist = defender.statusResist ?? 0
  return clamp((baseChance + attackerBonus - resist * 0.45) * difficultyFactor, 0.03, 0.95)
}

function statMultiplier(buffPercent = 0, debuffPercent = 0) {
  return Math.max(0.2, 1 + buffPercent - debuffPercent)
}

function ailmentLabel(kind) {
  if (kind === 'bleed') {
    return 'saignement'
  }
  if (kind === 'burn') {
    return 'brulure'
  }
  if (kind === 'poison') {
    return 'poison'
  }
  if (kind === 'curse') {
    return 'malediction'
  }
  return 'corruption'
}

/**
 * Les maux (malédiction, brûlure, poison, saignement) passent l'armure. Sur un héros, tous ensemble, ils
 * n'enlèvent pas plus que cette part de sa vie maximale à chaque tour. Retour de l'utilisateur du
 * 2026-12-11 : dès la carte 9, « une corruption nous fait plus de 100 de dégâts par tour. Alors quand un
 * boss nous brûle en plus de ça, impossible de survivre ». [Proposé par Claude : 15 %, juste au-dessus
 * des maux des boss des sept premières cartes (7 à 14 % de la vie du héros), que rien ne change ; les
 * monstres ordinaires restent en dessous, sauf le rôdeur des ombres quand saignement et poison se cumulent.]
 */
export const PLAYER_DOT_CAP = 0.15

/** Ce que les maux `dots` enlèvent à un héros de `maxHp` points de vie, ce tour-ci (avant sa réduction des dégâts). */
function playerDotDamage(dots, maxHp) {
  const total = dots.reduce((sum, effect) => sum + effect.value, 0)
  return Math.min(total, Math.max(1, Math.floor(maxHp * PLAYER_DOT_CAP)))
}

const WOUND_NAMES = { bleed: 'le saignement', burn: 'la brûlure', poison: 'le poison', curse: 'la malédiction', corruption: 'la corruption' }

/** La ligne du journal quand les maux `dots` blessent le héros : « La malédiction et la brûlure te blessent (80). » */
function dotWoundText(dots, damage) {
  const names = [...new Set(dots.map((effect) => WOUND_NAMES[effect.kind] ?? WOUND_NAMES.corruption))]
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0]
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} ${names.length > 1 ? 'te blessent' : 'te blesse'} (${damage}).`
}

function statusLabel(kind) {
  if (kind === 'disorient') return 'désorientation'
  if (kind === 'topple') return 'renversement'
  if (kind === 'weaken') return 'affaiblissement'
  if (kind === 'stun') return 'étourdissement'
  if (kind === 'fear') return 'peur'
  if (kind === 'sleep') return 'sommeil'
  return 'alteration'
}

function consumeNextAttackMissChance(effects) {
  if (!effects?.length) {
    return 0
  }
  const missEffect = effects.find(
    (effect) =>
      effect.type === 'debuff' &&
      effect.stat === 'nextAttackMissChance' &&
      (effect.turns ?? 0) > 0 &&
      (effect.value ?? 0) > 0,
  )
  if (!missEffect) {
    return 0
  }

  const chanceValue = clamp(missEffect.value ?? 0.35, 0, 0.95)
  missEffect.value = 0
  missEffect.turns = 0
  return chanceValue
}

function applyPassiveLifeSteal(run, pid, battle, side, attacker, dealtDamage) {
  const me = playerOf(run, pid)
  const ratio = clamp(attacker?.lifeStealPercent ?? 0, 0, PASSIVE_LIFESTEAL_MAX_RATIO)
  if (dealtDamage <= 0 || ratio <= 0) {
    return 0
  }

  const maxHp = Math.max(1, Math.floor(attacker?.maxHp ?? 1))
  const healCap = Math.max(1, Math.floor(maxHp * PASSIVE_LIFESTEAL_HIT_CAP_MAX_HP_RATIO))
  const heal = Math.min(healCap, Math.max(1, Math.round(dealtDamage * ratio)))
  if (side === 'player') {
    const before = me.hp
    me.hp = clamp(me.hp + heal, 0, maxHp)
    return Math.max(0, me.hp - before)
  }

  const before = battle.enemyHp
  const enemyMaxHp = battle.enemyStats.maxHp ?? before
  battle.enemyHp = clamp(battle.enemyHp + heal, 0, enemyMaxHp)
  return Math.max(0, battle.enemyHp - before)
}

function applySkillStatusEffect(run, pid, side, statusEffect, attacker, defender, targetEffects, targetName) {
  if (!statusEffect?.kind) {
    return null
  }

  const battle = combatOf(run, pid)
  const isBossTarget = side === 'player' && battle?.enemyIsBoss
  const baseChance = (isBossTarget && statusEffect.bossChance != null)
    ? statusEffect.bossChance
    : (statusEffect.chance ?? 0.2)
  const chanceToApply = statusChance(run, side, attacker, defender, baseChance)
  if (!chance(chanceToApply)) {
    return null
  }

  const minTurns = statusEffect.minTurns ?? statusEffect.turns ?? 1
  const maxTurns = statusEffect.maxTurns ?? statusEffect.turns ?? 1
  const turns = minTurns === maxTurns ? minTurns : randomInt(minTurns, maxTurns)
  const value = statusEffect.value ?? 1
  if (statusEffect.kind === 'disorient') {
    targetEffects.push({
      id: uid('status'),
      type: 'debuff',
      stat: 'nextAttackMissChance',
      value: clamp(statusEffect.missChance ?? 0.35, 0.05, 0.95),
      turns,
    })
    return `${targetName} subit ${statusLabel(statusEffect.kind)}.`
  }

  if (statusEffect.kind === 'topple') {
    targetEffects.push({
      id: uid('status'),
      type: 'debuff',
      stat: 'enemyApPenalty',
      value: Math.max(1, Math.floor(value)),
      turns,
    })
    return `${targetName} subit ${statusLabel(statusEffect.kind)}.`
  }

  if (statusEffect.kind === 'weaken') {
    targetEffects.push({
      id: uid('status'),
      type: 'debuff',
      stat: 'enemyDefensePercent',
      value: value,
      turns,
    })
    return `${targetName} subit ${statusLabel(statusEffect.kind)}.`
  }

  if (statusEffect.kind === 'stun') {
    targetEffects.push({
      id: uid('status'),
      type: 'debuff',
      stat: 'stun',
      value: 1,
      turns,
    })
    return `${targetName} est ${statusLabel(statusEffect.kind)} !`
  }

  if (statusEffect.kind === 'fear') {
    targetEffects.push({
      id: uid('status'),
      type: 'debuff',
      stat: 'fear',
      value: statusEffect.fearChance ?? 0.5,
      turns,
    })
    return `${targetName} est saisi de ${statusLabel(statusEffect.kind)} !`
  }

  if (statusEffect.kind === 'sleep') {
    targetEffects.push({
      id: uid('status'),
      type: 'debuff',
      stat: 'sleep',
      value: 1,
      turns,
    })
    return `${targetName} s'endort !`
  }

  return null
}

function currentEnemyTemplate(run, pid) {
  if (!combatOf(run, pid)) {
    return null
  }
  return enemyById(combatOf(run, pid).enemyTemplateId)
}

function startTurn(run, pid) {
  return observeCombatAction(run, pid, 'tick', 'tick', 'Début du tour', () => startTurnNow(run, pid))
}

function startTurnNow(run, pid) {
  const me = playerOf(run, pid)
  const battle = combatOf(run, pid)
  if (!battle) {
    return
  }

  if (battle.actor === 'player') {
    battle.bonusTurnUsed = false
    const stats = derivedStats(run, pid)
    battle.playerAp = stats.ap
    consumeCooldowns(battle.playerCooldowns)

    const apPenalty = Math.floor(
      effectAmount(battle.playerEffects, 'debuff', 'enemyApPenalty') +
      effectAmount(battle.playerEffects, 'debuff', 'enemyMpPenalty'),
    )
    if (apPenalty > 0) {
      battle.playerAp = Math.max(0, battle.playerAp - apPenalty)
      appendLog(run, pid, `Ralentissement: ${me.name} perd ${apPenalty} PA ce tour.`)
    }

    const stunEffect = battle.playerEffects.find((e) => e.type === 'debuff' && e.stat === 'stun' && e.turns > 0)
    const sleepEffect = battle.playerEffects.find((e) => e.type === 'debuff' && e.stat === 'sleep' && e.turns > 0)
    const fearEffect = battle.playerEffects.find((e) => e.type === 'debuff' && e.stat === 'fear' && e.turns > 0)
    if (stunEffect) {
      battle.playerAp = 0
      appendLog(run, pid, `${me.name} est étourdi et ne peut pas agir.`)
    } else if (sleepEffect) {
      battle.playerAp = 0
      appendLog(run, pid, `${me.name} dort et ne peut pas agir.`)
    } else if (fearEffect && !chance(fearEffect.value ?? 0.5)) {
      battle.playerAp = 0
      const selfDmg = Math.max(1, Math.floor(stats.attack * 0.4))
      me.hp = clamp(me.hp - selfDmg, 0, stats.maxHp)
      appendLog(run, pid, `${me.name} cède à la peur et se blesse (${selfDmg} dégâts) !`)
      if (me.hp <= 0) {
        resolvePlayerDeath(run, pid)
        return
      }
    }

    const dots = battle.playerEffects.filter((effect) => effect.type === 'dot')
    const dotDamage = playerDotDamage(dots, stats.maxHp)

    if (dotDamage > 0) {
      const result = takeDamage(me.hp, battle.playerEffects, dotDamage, stats, { ignoreAvoidance: true })
      me.hp = result.hp
      appendLog(run, pid, dotWoundText(dots, result.damage))
      if (me.hp <= 0) {
        resolvePlayerDeath(run, pid)
        return
      }
    }

    return
  }

  if (battle.openUntil != null && battle.turn > battle.openUntil) restorePosture(battle)
  battle.enemyAp = Math.max(0, battle.enemyStats.ap - (isBroken(battle, 'leg') ? 1 : 0))
  consumeCooldowns(battle.enemyCooldowns)

  const enemyApPenalty = Math.floor(
    effectAmount(battle.enemyEffects, 'debuff', 'enemyApPenalty') +
    effectAmount(battle.enemyEffects, 'debuff', 'enemyMpPenalty'),
  )
  if (enemyApPenalty > 0) {
    battle.enemyAp = Math.max(0, battle.enemyAp - enemyApPenalty)
    appendLog(run, pid, `${battle.enemyName} perd ${enemyApPenalty} PA ce tour.`)
  }

  const enemyStunEffect = battle.enemyEffects.find((e) => e.type === 'debuff' && e.stat === 'stun' && e.turns > 0)
  const enemySleepEffect = battle.enemyEffects.find((e) => e.type === 'debuff' && e.stat === 'sleep' && e.turns > 0)
  const enemyFearEffect = battle.enemyEffects.find((e) => e.type === 'debuff' && e.stat === 'fear' && e.turns > 0)
  if (enemyStunEffect) {
    battle.enemyAp = 0
    appendLog(run, pid, `${battle.enemyName} est étourdi et ne peut pas agir.`)
  } else if (enemySleepEffect) {
    battle.enemyAp = 0
    appendLog(run, pid, `${battle.enemyName} dort et ne peut pas agir.`)
  } else if (enemyFearEffect && !chance(enemyFearEffect.value ?? 0.5)) {
    battle.enemyAp = 0
    const enemySelfDmg = Math.max(1, Math.floor((battle.enemyStats.attack ?? 5) * 0.4))
    battle.enemyHp = clamp(battle.enemyHp - enemySelfDmg, 0, battle.enemyStats.maxHp)
    appendLog(run, pid, `${battle.enemyName} cède à la peur et se blesse (${enemySelfDmg} dégâts) !`)
    if (enemyDown(run, pid)) {
      finishCombatVictory(run, pid)
      return
    }
  }

  const dotDamage = battle.enemyEffects
    .filter((effect) => effect.type === 'dot')
    .reduce((sum, effect) => sum + effect.value, 0)

  if (dotDamage > 0) {
    const result = takeDamage(battle.enemyHp, battle.enemyEffects, dotDamage, battle.enemyStats, { ignoreAvoidance: true })
    battle.enemyHp = result.hp
    appendLog(run, pid, `Le dot ronge ${battle.enemyName} (${result.damage}).`)
    if (enemyDown(run, pid)) {
      finishCombatVictory(run, pid)
    }
  }

  if (battle.enemyStats.lifeRegenFlat > 0) {
    battle.enemyHp = clamp(battle.enemyHp + battle.enemyStats.lifeRegenFlat, 0, battle.enemyStats.maxHp)
  }
}

/** Fin du tour du joueur au premier plan ; vrai s'il gagne un tour bonus (il rejoue aussitôt). */
function closePlayerTurn(run, pid, battle) {
  const me = playerOf(run, pid)
  battle.playerEffects = reduceEffects(battle.playerEffects)

  if (!battle.bonusTurnUsed) {
    const playerStats = derivedStats(run, pid)
    const speedAdvantage = playerStats.speed + effectAmount(battle.playerEffects, 'buff', 'speed') - (battle.enemyStats.speed ?? 5)
    if (speedAdvantage >= 4) {
      const bonusChance = Math.min(0.65, speedAdvantage * 0.05)
      if (chance(bonusChance)) {
        battle.bonusTurnUsed = true
        battle.playerAp = Math.ceil(playerStats.ap * 0.5)
        appendLog(run, pid, `Rapidité: ${me.name} agit à nouveau !`)
        return true
      }
    }
  }

  recordReply(battle, pid, null, 0, me.mana)
  const endStats = derivedStats(run, pid)
  me.mana = clamp(me.mana + 2 + endStats.manaRegenFlat + effectAmount(battle.playerEffects, 'buff', 'manaRegen'), 0, endStats.maxMana)
  return false
}

function endTurn(run, pid) {
  const battle = combatOf(run, pid)
  if (!battle) {
    return
  }
  if (isGroupCombat(battle)) {
    groupEndTurn(run, pid, battle)
    return
  }

  if (battle.actor === 'player') {
    if (closePlayerTurn(run, pid, battle)) {
      return
    }
    // son compagnon joue son propre tour avant l'ennemi
    if (openSummonTurn(run, pid, battle)) {
      return
    }
    battle.actor = 'enemy'
  } else {
    battle.enemyEffects = reduceEffects(battle.enemyEffects)
    battle.actor = 'player'
  }
  battle.turn += 1
  startTurn(run, pid)
}
function applySkill(run, pid, side, skill) {
  return observeCombatAction(run, pid, side, 'skill', skill?.name ?? 'Compétence', impact => withSummon(run, pid, side, skill, () => applySkillNow(run, pid, side, skill, impact)))
}

function foeAttack(battle, buff, debuff) {
  return Math.floor(battle.enemyStats.attack * statMultiplier(buff, debuff) * (isBroken(battle, 'arm') ? 0.8 : 1))
}

function applySkillNow(run, pid, side, skill, impact) {
  const me = playerOf(run, pid)
  const battle = combatOf(run, pid)
  if (!battle) {
    return { ok: false, reason: 'Pas de combat en cours.' }
  }

  const playerStats = derivedStats(run, pid)
  const playerBuffAtk = effectAmount(battle.playerEffects, 'buff', 'attackPercent')
  const playerBuffDef = effectAmount(battle.playerEffects, 'buff', 'defensePercent')
  const playerBuffCrit = effectAmount(battle.playerEffects, 'buff', 'critChance')
  const playerBuffCritDamage = effectAmount(battle.playerEffects, 'buff', 'critDamage')
  const playerDebuffAtk =
    effectAmount(battle.playerEffects, 'debuff', 'attackPercent') +
    effectAmount(battle.playerEffects, 'debuff', 'enemyAttackPercent')
  const playerDebuffDef =
    effectAmount(battle.playerEffects, 'debuff', 'defensePercent') +
    effectAmount(battle.playerEffects, 'debuff', 'enemyDefensePercent')
  const playerDebuffCrit = effectAmount(battle.playerEffects, 'debuff', 'critChance')
  const playerDebuffCritDamage = effectAmount(battle.playerEffects, 'debuff', 'critDamage')
  const enemyBuffAtk = effectAmount(battle.enemyEffects, 'buff', 'attackPercent')
  const enemyBuffDef = effectAmount(battle.enemyEffects, 'buff', 'defensePercent')
  const enemyBuffCrit = effectAmount(battle.enemyEffects, 'buff', 'critChance')
  const enemyBuffCritDamage = effectAmount(battle.enemyEffects, 'buff', 'critDamage')
  const enemyDebuffAtk =
    effectAmount(battle.enemyEffects, 'debuff', 'attackPercent') +
    effectAmount(battle.enemyEffects, 'debuff', 'enemyAttackPercent')
  const enemyDebuffDef =
    effectAmount(battle.enemyEffects, 'debuff', 'defensePercent') +
    effectAmount(battle.enemyEffects, 'debuff', 'enemyDefensePercent')
  const enemyDebuffCrit = effectAmount(battle.enemyEffects, 'debuff', 'critChance')
  const enemyDebuffCritDamage = effectAmount(battle.enemyEffects, 'debuff', 'critDamage')

  const attacker =
    side === 'player'
      ? {
        ...playerStats,
        attack: Math.floor(playerStats.attack * statMultiplier(playerBuffAtk, playerDebuffAtk)),
        defense: Math.floor(playerStats.defense * statMultiplier(playerBuffDef, playerDebuffDef)),
        critChance: clamp(playerStats.critChance + playerBuffCrit - playerDebuffCrit, 0, 0.9),
        critDamage: clamp(playerStats.critDamage + playerBuffCritDamage - playerDebuffCritDamage, 0.2, 1.5),
        dodgeChance: playerStats.dodgeChance,
        parryChance: playerStats.parryChance,
        statusChance: playerStats.statusChance,
        statusResist: playerStats.statusResist,
      }
      : {
        ...battle.enemyStats,
        attack: foeAttack(battle, enemyBuffAtk, enemyDebuffAtk),
        defense: Math.floor(battle.enemyStats.defense * statMultiplier(enemyBuffDef, enemyDebuffDef)),
        critChance: clamp((battle.enemyStats.critChance ?? 0.08) + enemyBuffCrit - enemyDebuffCrit, 0, 0.9),
        critDamage: clamp(
          (battle.enemyStats.critDamage ?? 0.42) + enemyBuffCritDamage - enemyDebuffCritDamage,
          0.2,
          1.5,
        ),
        dodgeChance: battle.enemyStats.dodgeChance ?? 0.03,
        parryChance: battle.enemyStats.parryChance ?? 0.03,
        statusChance: battle.enemyStats.toppleChance ?? 0.06,
        statusResist: battle.enemyStats.statusResist ?? 0.06,
      }

  const defender =
    side === 'player'
      ? {
        ...battle.enemyStats,
        defense: Math.floor(battle.enemyStats.defense * statMultiplier(enemyBuffDef, enemyDebuffDef)),
        critChance: battle.enemyStats.critChance ?? 0.08,
        critDamage: battle.enemyStats.critDamage ?? 0.42,
        dodgeChance: battle.enemyStats.dodgeChance ?? 0.03,
        parryChance: battle.enemyStats.parryChance ?? 0.03,
        statusResist: battle.enemyStats.statusResist ?? 0.06,
      }
      : {
        ...playerStats,
        defense: Math.floor(playerStats.defense * statMultiplier(playerBuffDef, playerDebuffDef)),
        critChance: playerStats.critChance,
        critDamage: playerStats.critDamage,
        dodgeChance: playerStats.dodgeChance,
        parryChance: playerStats.parryChance,
        statusResist: playerStats.statusResist,
      }

  const bonusPercent =
    side === 'player'
      ? playerStats.damagePercent +
        effectAmount(battle.playerEffects, 'buff', 'damagePercent') +
        (skill.isMagic ? (playerStats.magicDamagePercent ?? 0) : 0) +
        (battle.enemyIsBoss ? playerStats.bossDamagePercent : 0)
      : 0

  const actorName = side === 'player' ? me.name : battle.enemyName
  const targetName = side === 'player' ? battle.enemyName : me.name
  let text = `${actorName} lance ${skill.name}.`
  let restoredAp = 0
  const isAttackSkill = ['damage', 'control', 'execute', 'dot', 'lifesteal', 'debuff'].includes(skill.effect)
  if (side === 'player' && isAttackSkill && takeSurprise(battle)) attacker.critChance = 1
  if (isAttackSkill) {
    const attackerEffects = side === 'player' ? battle.playerEffects : battle.enemyEffects
    const disorientMissChance = consumeNextAttackMissChance(attackerEffects)
    if (disorientMissChance > 0 && chance(disorientMissChance)) {
      if (side === 'player') {
        const manaCost = skillManaCostFor('player', skill, playerStats)
        const cooldownValue = skillCooldownFor('player', skill, playerStats)
        battle.playerAp = Math.max(0, battle.playerAp - skill.apCost)
        me.mana = clamp(me.mana - manaCost, 0, playerStats.maxMana)
        battle.playerCooldowns[skill.id] = cooldownValue
      } else if (!skill.prepaid) {
        const manaCost = skillManaCostFor('enemy', skill)
        const cooldownValue = skillCooldownFor('enemy', skill)
        battle.enemyAp = Math.max(0, battle.enemyAp - skill.apCost)
        battle.enemyMana = clamp((battle.enemyMana ?? battle.enemyStats.maxMana) - manaCost, 0, battle.enemyStats.maxMana)
        battle.enemyCooldowns[skill.id] = cooldownValue
      }
      appendLog(run, pid, `${actorName} rate son coup à cause de la désorientation.`)
      return { ok: true, finished: false }
    }
  }

  if (skill.effect === 'damage' || skill.effect === 'control' || skill.effect === 'execute') {
    const effectivePower = skillPowerByAp(side, skill, attacker)
    const rolled = computeDamage(attacker, defender, effectivePower, bonusPercent, skill.armorPen ?? 0)
    let damage = rolled.damage
    if (skill.effect === 'execute') {
      const ratio = side === 'player' ? battle.enemyHp / battle.enemyStats.maxHp : me.hp / playerStats.maxHp
      if (ratio <= 0.35) {
        damage = Math.floor(damage * (1 + (skill.executeBonus ?? 0.5)))
      }
    }

    const currentHp = side === 'player' ? battle.enemyHp : me.hp
    const targetEffects = side === 'player' ? battle.enemyEffects : battle.playerEffects
    const result = takeDamage(currentHp, targetEffects, damage, defender)
    impact(pid, rolled.crit, currentHp - result.hp)

    if (side === 'player') {
      battle.enemyHp = result.hp
    } else {
      me.hp = result.hp
    }

    const lifeStealHealed = !result.dodged ? applyPassiveLifeSteal(run, pid, battle, side, attacker, result.damage) : 0

    const counter = effectAmount(targetEffects, 'buff', 'counterDamagePercent')
    if (counter > 0 && result.damage > 0) {
      const reflected = Math.floor(result.damage * counter)
      if (side === 'player') {
        const reflectedResult = takeDamage(me.hp, battle.playerEffects, reflected)
        me.hp = reflectedResult.hp
      } else {
        const reflectedResult = takeDamage(battle.enemyHp, battle.enemyEffects, reflected)
        battle.enemyHp = reflectedResult.hp
      }
      text += ` Reflet hostile: ${reflected}.`
    }

    if (rolled.crit && !result.dodged) {
      text += ' Critique.'
    }
    if (result.dodged) {
      text += ` ${targetName} esquive.`
    } else if (result.parried) {
      const pb = result.parryBlocked ?? 0
      text += result.damage > 0
        ? ` ${targetName} pare (bloque ${pb}) et subit ${result.damage} degats.`
        : ` ${targetName} pare completement (bloque ${pb}).`
    } else if (result.shieldAbsorbed > 0) {
      text += result.damage > 0
        ? ` Bouclier absorbe ${result.shieldAbsorbed}, ${targetName} subit ${result.damage} degats.`
        : ` Bouclier absorbe ${result.shieldAbsorbed}.`
    } else {
      text += ` ${targetName} subit ${result.damage} degats.`
    }
    if (lifeStealHealed > 0) {
      text += ` Vol de vie: +${lifeStealHealed} PV.`
    }

    if (!result.dodged && skill.statusEffect) {
      const statusText = applySkillStatusEffect(run, pid, side, skill.statusEffect, attacker, defender, targetEffects, targetName)
      if (statusText) {
        text += ` ${statusText}`
      }
    }
  } else if (skill.effect === 'dot') {
    const dotKind = skill.dotKind ?? 'corruption'
    const dotTurns = skill.dotTurns ?? 3
    const targetEffects = side === 'player' ? battle.enemyEffects : battle.playerEffects
    let canApplyAilment = true
    const impactPower = skill.impactPower ?? 0

    if (impactPower > 0) {
      const impactPowerScaled = Math.max(impactPower, skillPowerByAp(side, skill, attacker) * 0.45)
      const impactDamage = computeDamage(attacker, defender, impactPowerScaled, bonusPercent, skill.armorPen ?? 0)
      const currentHp = side === 'player' ? battle.enemyHp : me.hp
      const impactResult = takeDamage(currentHp, targetEffects, impactDamage.damage, defender)
      impact(pid, impactDamage.crit, currentHp - impactResult.hp)
      if (side === 'player') {
        battle.enemyHp = impactResult.hp
      } else {
        me.hp = impactResult.hp
      }
      const lifeStealHealed = !impactResult.dodged
        ? applyPassiveLifeSteal(run, pid, battle, side, attacker, impactResult.damage)
        : 0
      canApplyAilment = !impactResult.dodged
      text += impactResult.dodged
        ? ` ${targetName} esquive l\'impact.`
        : ` ${targetName} subit ${impactResult.damage} degats initiaux.`
      if (lifeStealHealed > 0) {
        text += ` Vol de vie: +${lifeStealHealed} PV.`
      }
    }

    if (canApplyAilment) {
      const dotBonus = side === 'player' ? playerStats.dotPercent : 0
      const dotPower = skillPowerByAp(side, skill, attacker)
      const dotValue = Math.max(2, Math.floor(attacker.attack * dotPower * 0.7 * (1 + dotBonus)))
      const existingDotIdx = targetEffects.findIndex((e) => e.type === 'dot' && e.kind === dotKind)
      if (existingDotIdx >= 0) {
        targetEffects[existingDotIdx].value = dotValue
        targetEffects[existingDotIdx].turns = dotTurns
        text += ` ${targetName} : ${ailmentLabel(dotKind)} actualisé (${dotValue}/tour).`
      } else {
        targetEffects.push({ id: uid('dot'), type: 'dot', kind: dotKind, value: dotValue, turns: dotTurns })
        text += ` ${targetName} subit ${ailmentLabel(dotKind)} (${dotValue}/tour).`
      }

      if (dotKind === 'bleed') {
        targetEffects.push({
          id: uid('debuff'),
          type: 'debuff',
          stat: 'enemyDefensePercent',
          value: 0.1,
          turns: dotTurns,
        })
        text += ' Armure reduite.'
      } else if (dotKind === 'burn') {
        targetEffects.push({
          id: uid('debuff'),
          type: 'debuff',
          stat: 'enemyAttackPercent',
          value: 0.1,
          turns: dotTurns,
        })
        text += ' Attaque reduite.'
      }

      if (skill.statusEffect) {
        const statusText = applySkillStatusEffect(run, pid, side, skill.statusEffect, attacker, defender, targetEffects, targetName)
        if (statusText) {
          text += ` ${statusText}`
        }
      }
    }
  } else if (skill.effect === 'heal') {
    const maxHp = side === 'player' ? playerStats.maxHp : battle.enemyStats.maxHp
    const rawHeal = Math.floor(
      (attacker.attack * (skill.healRatio ?? 0.7) + attacker.maxHp * SKILL_HEAL_HP_SHARE[side]) *
      (1 + (side === 'player' ? playerStats.healingDonePercent : 0)),
    )
    const healFor = side === 'player' ? healTargetOf(run, pid, skill) : pid
    if (side === 'player' && healFor !== pid) {
      text += healChosenAlly(run, pid, healFor, rawHeal)
    } else if (side === 'player') {
      const healed = Math.floor(rawHeal * (1 + playerStats.healingTakenPercent))
      me.hp = clamp(me.hp + healed, 0, maxHp)
      text += ` ${me.name} récupère ${healed} PV.`
    } else {
      battle.enemyHp = clamp(battle.enemyHp + rawHeal, 0, maxHp)
      text += ` ${battle.enemyName} récupère ${rawHeal} PV.`
    }
  } else if (skill.effect === 'taunt') {
    // (seul face à un ennemi, il n'y a personne à protéger : reste la défense)
    if (side === 'player' && battle.participants.length > 1) {
      // (`phases` : le nombre de phases des ennemis qu'elle tient encore — décompté dans endEnemyPhase)
      battle.taunt = { pid, phases: skill.tauntTurns ?? 2 }
      text += ` Les ennemis n’ont plus d’yeux que pour ${me.name} pendant ${skill.tauntTurns ?? 2} tours.`
    }
    const effects = side === 'player' ? battle.playerEffects : battle.enemyEffects
    if (skill.buffType && skill.buffValue && skill.buffTurns) {
      effects.push({ id: uid('buff'), type: 'buff', stat: skill.buffType, value: skill.buffValue, turns: skill.buffTurns })
      text += ` +${Math.round(skill.buffValue * 100)}% de défense pendant ${skill.tauntTurns ?? skill.buffTurns} tours.`
    }
  } else if (skill.effect === 'cleanse') {
    const effects = side === 'player' ? battle.playerEffects : battle.enemyEffects
    const removed = purgeAilments(effects)
    text += removed.length ? ` Elle efface : ${removed.join(', ')}.` : ' Rien à purifier.'
  } else if (skill.effect === 'heal_and_damage') {
    const effectivePower = skillPowerByAp(side, skill, attacker)
    const rolled = computeDamage(attacker, defender, effectivePower, bonusPercent, skill.armorPen ?? 0)
    const currentHp = side === 'player' ? battle.enemyHp : me.hp
    const targetEffects = side === 'player' ? battle.enemyEffects : battle.playerEffects
    const result = takeDamage(currentHp, targetEffects, rolled.damage, defender)
    impact(pid, rolled.crit, currentHp - result.hp)
    if (side === 'player') {
      battle.enemyHp = result.hp
    } else {
      me.hp = result.hp
    }
    const lifeStealHealed = !result.dodged ? applyPassiveLifeSteal(run, pid, battle, side, attacker, result.damage) : 0
    if (rolled.crit && !result.dodged) {
      text += ' Critique.'
    }
    if (result.dodged) {
      text += ` ${targetName} esquive.`
    } else {
      text += ` ${targetName} subit ${result.damage} degats.`
    }
    if (lifeStealHealed > 0) {
      text += ` Vol de vie: +${lifeStealHealed} PV.`
    }
    const maxHp = side === 'player' ? playerStats.maxHp : battle.enemyStats.maxHp
    const rawHeal = Math.floor(
      (attacker.attack * (skill.healRatio ?? 0.5) + attacker.maxHp * SKILL_HEAL_HP_SHARE[side]) *
      (1 + (side === 'player' ? playerStats.healingDonePercent : 0)),
    )
    const healFor = side === 'player' ? healTargetOf(run, pid, skill) : pid
    if (side === 'player' && healFor !== pid) {
      text += healChosenAlly(run, pid, healFor, rawHeal)
    } else if (side === 'player') {
      const healed = Math.floor(rawHeal * (1 + playerStats.healingTakenPercent))
      me.hp = clamp(me.hp + healed, 0, maxHp)
      text += ` ${me.name} récupère ${healed} PV.`
    } else {
      battle.enemyHp = clamp(battle.enemyHp + rawHeal, 0, maxHp)
      text += ` ${battle.enemyName} récupère ${rawHeal} PV.`
    }
  } else if (skill.effect === 'lifesteal') {
    const power = skillPowerByAp(side, skill, attacker)
    const damage = computeDamage(attacker, defender, power, bonusPercent)
    const currentHp = side === 'player' ? battle.enemyHp : me.hp
    const targetEffects = side === 'player' ? battle.enemyEffects : battle.playerEffects
    const result = takeDamage(currentHp, targetEffects, damage.damage, defender)
    impact(pid, damage.crit, currentHp - result.hp)

    if (side === 'player') {
      battle.enemyHp = result.hp
    } else {
      me.hp = result.hp
    }

    const heal = Math.floor(result.damage * ((skill.stealRatio ?? 0.4) + (side === 'player' ? playerStats.lifeStealPercent : 0)))
    if (side === 'player') {
      me.hp = clamp(me.hp + heal, 0, playerStats.maxHp)
    } else {
      battle.enemyHp = clamp(battle.enemyHp + heal, 0, battle.enemyStats.maxHp)
    }
    text += damage.crit && !result.dodged ? ' Critique.' : ''
    text += result.dodged ? ` ${targetName} esquive.` : ` ${targetName} perd ${result.damage}. ${actorName} vole ${heal} PV.`
  } else if (skill.effect === 'shield') {
    const shieldValue = Math.max(8, Math.floor(attacker.maxHp * (skill.shieldRatio ?? 0.25)))
    const effects = side === 'player' ? battle.playerEffects : battle.enemyEffects
    const existingShield = effects.find((e) => e.type === 'shield' && e.value > 0)
    if (existingShield) {
      existingShield.turns = 2
      text += ` Bouclier maintenu (${existingShield.value} restant).`
    } else {
      effects.push({ id: uid('shield'), type: 'shield', value: shieldValue, turns: 2 })
      text += ` Bouclier +${shieldValue}.`
    }
  } else if (skill.effect === 'guard') {
    const effects = side === 'player' ? battle.playerEffects : battle.enemyEffects
    const guardBlock = skill.guardBlock ?? 0.75
    effects.push({ id: uid('guard'), type: 'guard', value: 1, turns: 1, block: guardBlock })
    text += ` Posture de défense : le prochain coup subi est réduit de ${Math.round(guardBlock * 100)}%.`
    if (skill.buffType && skill.buffValue && skill.buffTurns) {
      effects.push({
        id: uid('buff'),
        type: 'buff',
        stat: skill.buffType,
        value: skill.buffValue,
        turns: skill.buffTurns,
      })
      text += ` +${Math.round(skill.buffValue * 100)}% résistance pendant ${skill.buffTurns} tours.`
    }
  } else if (skill.effect === 'flee') {
    if (side === 'player') {
      const manaCost = skillManaCostFor('player', skill, playerStats)
      battle.playerAp = Math.max(0, battle.playerAp - skill.apCost)
      me.mana = clamp(me.mana - manaCost, 0, playerStats.maxMana)
      battle.playerCooldowns[skill.id] = skillCooldownFor('player', skill, playerStats)
    }
    const fleeChance = skill.fleeChance ?? 0.5
    if (chance(fleeChance)) {
      persistBattleEnemy(run, pid)
      closeCombat(run, pid, { fled: side === 'player' })
      appendLog(run, pid, `${actorName} se téléporte hors du combat !`)
      return { ok: true, finished: false, fled: true }
    }
    appendLog(run, pid, `${actorName} tente de se téléporter... mais échoue !`)
    return { ok: true, finished: false }
  } else if (skill.effect === 'sleep_cast') {
    const targetEffects = side === 'player' ? battle.enemyEffects : battle.playerEffects
    if (skill.statusEffect) {
      const statusText = applySkillStatusEffect(run, pid, side, skill.statusEffect, attacker, defender, targetEffects, targetName)
      if (statusText) text += ` ${statusText}`
    }
  } else if (skill.effect === 'buff') {
    const effects = side === 'player' ? battle.playerEffects : battle.enemyEffects
    const buffType = skill.buffType ?? 'attackPercent'
    if (buffType === 'dodge') {
      effects.push({
        id: uid('dodge'),
        type: 'dodge',
        value: skill.buffValue ?? 1,
        turns: skill.buffTurns ?? 1,
      })
    } else if (buffType !== 'apOnly') {
      effects.push({
        id: uid('buff'),
        type: 'buff',
        stat: buffType,
        value: skill.buffValue ?? 0.2,
        turns: skill.buffTurns ?? 2,
      })
    }
    restoredAp = Math.max(0, Math.floor(skill.restoreAp ?? 0))
    if (buffType !== 'apOnly') {
      const BUFF_LABELS = {
        attackPercent: 'Attaque',
        defensePercent: 'Défense',
        critChance: 'Critique',
        critDamage: 'Dégâts critiques',
        damagePercent: 'Dégâts',
        dodge: 'Esquive',
        dodgeChance: 'Esquive',
      }
      text += ` Buff ${BUFF_LABELS[buffType] ?? buffType} actif (${skill.buffTurns ?? 2} tours).`
    }
    if (restoredAp > 0) {
      text += ` +${restoredAp} PA.`
    }
  } else if (skill.effect === 'debuff') {
    if (skill.power) {
      const scaledPower = Math.max(skill.power, skillPowerByAp(side, skill, attacker) * 0.7)
      const damage = computeDamage(attacker, defender, scaledPower, bonusPercent * 0.55)
      const currentHp = side === 'player' ? battle.enemyHp : me.hp
      const targetEffects = side === 'player' ? battle.enemyEffects : battle.playerEffects
      const result = takeDamage(currentHp, targetEffects, damage.damage, defender)
      impact(pid, damage.crit, currentHp - result.hp)
      if (side === 'player') {
        battle.enemyHp = result.hp
      } else {
        me.hp = result.hp
      }
      const lifeStealHealed = !result.dodged ? applyPassiveLifeSteal(run, pid, battle, side, attacker, result.damage) : 0
      if (damage.crit && !result.dodged) {
        text += ' Critique.'
      }
      text += result.dodged ? ` ${targetName} esquive.` : ` ${targetName} perd ${result.damage} PV.`
      if (lifeStealHealed > 0) {
        text += ` Vol de vie: +${lifeStealHealed} PV.`
      }
    }
    const debuffType = skill.debuffType ?? 'enemyDefensePercent'
    const effects = side === 'player' ? battle.enemyEffects : battle.playerEffects
    effects.push({
      id: uid('debuff'),
      type: 'debuff',
      stat: debuffType,
      value: skill.debuffValue ?? 0.15,
      turns: skill.debuffTurns ?? 2,
    })
    text += debuffType === 'enemyApPenalty' || debuffType === 'enemyMpPenalty' ? ` ${targetName} perdra des PA.` : ` ${targetName} subit un affaiblissement.`

    if (skill.statusEffect) {
      const statusText = applySkillStatusEffect(run, pid, side, skill.statusEffect, attacker, defender, effects, targetName)
      if (statusText) {
        text += ` ${statusText}`
      }
    }
  }

  if (side === 'player') {
    const manaCost = skillManaCostFor('player', skill, playerStats)
    const cooldownValue = skillCooldownFor('player', skill, playerStats)
    battle.playerAp = Math.max(0, battle.playerAp - skill.apCost + restoredAp)
    me.mana = clamp(me.mana - manaCost, 0, playerStats.maxMana)
    battle.playerCooldowns[skill.id] = cooldownValue
  } else if (!skill.prepaid) {
    const manaCost = skillManaCostFor('enemy', skill)
    const cooldownValue = skillCooldownFor('enemy', skill)
    battle.enemyAp = Math.max(0, battle.enemyAp - skill.apCost + restoredAp)
    battle.enemyMana = clamp((battle.enemyMana ?? battle.enemyStats.maxMana) - manaCost, 0, battle.enemyStats.maxMana)
    battle.enemyCooldowns[skill.id] = cooldownValue
  }

  appendLog(run, pid, text)

  if (enemyDown(run, pid)) {
    finishCombatVictory(run, pid)
    return { ok: true, finished: true }
  }
  if (me.hp <= 0) {
    resolvePlayerDeath(run, pid)
    return { ok: true, finished: true }
  }

  return { ok: true, finished: false }
}

function normalAttackResult(run, pid, side) {
  return observeCombatAction(run, pid, side, 'attack', 'Attaque', impact => withSummon(run, pid, side, null, () => normalAttackNow(run, pid, side, impact)))
}

function normalAttackNow(run, pid, side, impact, aim = null) {
  const me = playerOf(run, pid)
  const battle = combatOf(run, pid)
  const playerStats = derivedStats(run, pid)

  const playerBuffAtk = effectAmount(battle.playerEffects, 'buff', 'attackPercent')
  const playerDebuffAtk = effectAmount(battle.playerEffects, 'debuff', 'attackPercent') + effectAmount(battle.playerEffects, 'debuff', 'enemyAttackPercent')
  const playerBuffDef = effectAmount(battle.playerEffects, 'buff', 'defensePercent')
  const playerDebuffDef = effectAmount(battle.playerEffects, 'debuff', 'defensePercent') + effectAmount(battle.playerEffects, 'debuff', 'enemyDefensePercent')
  const enemyBuffAtk = effectAmount(battle.enemyEffects, 'buff', 'attackPercent')
  const enemyDebuffAtk = effectAmount(battle.enemyEffects, 'debuff', 'attackPercent') + effectAmount(battle.enemyEffects, 'debuff', 'enemyAttackPercent')
  const enemyBuffDef = effectAmount(battle.enemyEffects, 'buff', 'defensePercent')
  const enemyDebuffDef = effectAmount(battle.enemyEffects, 'debuff', 'defensePercent') + effectAmount(battle.enemyEffects, 'debuff', 'enemyDefensePercent')
  const playerBonusDamage = playerStats.damagePercent + effectAmount(battle.playerEffects, 'buff', 'damagePercent')

  const attacker =
    side === 'player'
      ? {
        attack: Math.floor(playerStats.attack * statMultiplier(playerBuffAtk, playerDebuffAtk)),
        defense: Math.floor(playerStats.defense * statMultiplier(playerBuffDef, playerDebuffDef)),
        critChance: playerStats.critChance,
        critDamage: playerStats.critDamage,
        toppleChance: playerStats.toppleChance,
        statusChance: playerStats.statusChance,
        lifeStealPercent: playerStats.lifeStealPercent,
        maxHp: playerStats.maxHp,
      }
      : {
        attack: foeAttack(battle, enemyBuffAtk, enemyDebuffAtk),
        defense: Math.floor(battle.enemyStats.defense * statMultiplier(enemyBuffDef, enemyDebuffDef)),
        critChance: battle.enemyStats.critChance ?? 0.06,
        critDamage: battle.enemyStats.critDamage ?? 0.42,
        toppleChance: battle.enemyStats.toppleChance ?? 0.08,
        statusChance: battle.enemyStats.toppleChance ?? 0.08,
        lifeStealPercent: battle.enemyStats.lifeStealPercent ?? 0,
        maxHp: battle.enemyStats.maxHp,
      }

  const defender =
    side === 'player'
      ? {
        defense: Math.floor(battle.enemyStats.defense * statMultiplier(enemyBuffDef, enemyDebuffDef)),
        dodgeChance: battle.enemyStats.dodgeChance ?? 0.03,
        parryChance: battle.enemyStats.parryChance ?? 0.03,
        statusResist: battle.enemyStats.statusResist ?? 0.05,
      }
      : {
        defense: Math.floor(playerStats.defense * statMultiplier(playerBuffDef, playerDebuffDef)),
        dodgeChance: playerStats.dodgeChance,
        parryChance: playerStats.parryChance,
        statusResist: playerStats.statusResist,
      }

  const attackerEffects = side === 'player' ? battle.playerEffects : battle.enemyEffects
  const disorientMissChance = aim === 'execute' ? 0 : consumeNextAttackMissChance(attackerEffects)
  if (disorientMissChance > 0 && chance(disorientMissChance)) {
    if (side === 'player') {
      battle.playerAp = Math.max(0, battle.playerAp - playerStats.normalAttackCost)
      appendLog(run, pid, `${me.name} rate son attaque normale à cause de la désorientation.`)
    } else {
      battle.enemyAp = Math.max(0, battle.enemyAp - COMBAT_NORMAL_ATTACK_COST)
      appendLog(run, pid, `${battle.enemyName} rate son attaque à cause de la désorientation.`)
    }
    return { ok: true, finished: false }
  }

  const bonusPercent = side === 'player' ? playerBonusDamage : 0
  if (side === 'player' && takeSurprise(battle)) attacker.critChance = 1
  const damage = computeDamage(attacker, defender, 1, bonusPercent)
  const currentHp = side === 'player' ? battle.enemyHp : me.hp
  const targetEffects = side === 'player' ? battle.enemyEffects : battle.playerEffects
  const execution = aim === 'execute'
  const factor = execution ? 2.5 : aim ? 0.7 : side === 'player' && isBroken(battle, 'shell') ? 1.5 : 1
  const result = takeDamage(currentHp, targetEffects, Math.max(1, Math.round(damage.damage * factor)), defender, { ignoreAvoidance: execution })
  impact(pid, damage.crit, currentHp - result.hp)

  if (side === 'player') {
    if (execution) restorePosture(battle)
    else if (aim && currentHp > result.hp) {
      battle.brokenParts ??= {}
      battle.brokenParts[aim] = (battle.brokenParts[aim] ?? 0) + 1
    }
    battle.enemyHp = result.hp
    battle.playerAp = Math.max(0, battle.playerAp - playerStats.normalAttackCost)
    const lifeStealHealed = !result.dodged ? applyPassiveLifeSteal(run, pid, battle, side, attacker, result.damage) : 0
    let text = ''
    if (damage.crit && !result.dodged) {
      text += 'Critique. '
    }
    if (result.dodged) {
      text += `${battle.enemyName} esquive ton attaque normale.`
    } else if (result.parried) {
      const pb = result.parryBlocked ?? 0
      text += result.damage > 0
        ? `${battle.enemyName} pare (bloque ${pb}) et subit ${result.damage} degats.`
        : `${battle.enemyName} pare completement le coup (bloque ${pb}).`
    } else if (result.shieldAbsorbed > 0) {
      text += result.damage > 0
        ? `Attaque normale: bouclier absorbe ${result.shieldAbsorbed}, ${result.damage} degats.`
        : `Attaque normale: bouclier absorbe ${result.shieldAbsorbed}.`
    } else {
      text += `Attaque normale: ${result.damage} degats.`
    }
    if (lifeStealHealed > 0) {
      text += ` Vol de vie: +${lifeStealHealed} PV.`
    }
    if (!result.dodged && chance(statusChance(run, side, attacker, defender, attacker.toppleChance ?? 0.06))) {
      battle.enemyEffects.push({
        id: uid('topple'),
        type: 'debuff',
        stat: 'enemyApPenalty',
        value: 1,
        turns: 1,
      })
      text += ` ${battle.enemyName} est destabilise.`
    }
    appendLog(run, pid, text)
  } else {
    me.hp = result.hp
    battle.enemyAp = Math.max(0, battle.enemyAp - COMBAT_NORMAL_ATTACK_COST)
    const lifeStealHealed = !result.dodged ? applyPassiveLifeSteal(run, pid, battle, side, attacker, result.damage) : 0
    let text = ''
    if (damage.crit && !result.dodged) {
      text += 'Critique ennemi. '
    }
    if (result.dodged) {
      text += `Tu esquives l\'attaque normale de ${battle.enemyName}.`
    } else if (result.parried) {
      const pb = result.parryBlocked ?? 0
      text += result.damage > 0
        ? `Tu pares (bloque ${pb}) et recois ${result.damage} degats.`
        : `Tu pares completement le coup (bloque ${pb}).`
    } else {
      text += `${battle.enemyName} frappe: ${result.damage} degats.`
    }
    if (lifeStealHealed > 0) {
      text += ` Vol de vie: +${lifeStealHealed} PV.`
    }
    if (!result.dodged && chance(statusChance(run, side, attacker, defender, attacker.toppleChance ?? 0.06))) {
      battle.playerEffects.push({
        id: uid('topple'),
        type: 'debuff',
        stat: 'enemyApPenalty',
        value: 1,
        turns: 1,
      })
      text += ' Tu es renverse.'
    }
    appendLog(run, pid, text)
  }

  if (enemyDown(run, pid)) {
    finishCombatVictory(run, pid)
    return { ok: true, finished: true }
  }
  if (me.hp <= 0) {
    resolvePlayerDeath(run, pid)
    return { ok: true, finished: true }
  }

  return { ok: true, finished: false }
}

function finishCombatVictory(run, pid) {
  const battle = combatOf(run, pid)
  if (!battle) {
    return
  }
  const fallen = { id: battle.enemyRefId, templateId: battle.enemyTemplateId, isBoss: battle.enemyIsBoss }
  // l'ennemi du premier plan tombe ; le combat continue tant qu'il en reste — ou qu'un autel assiégé en appelle d'autres
  resolveEnemyDeath(run, pid, fallen, battle.participants)
  // un boss tombé : la résurrection des guérisseurs du combat revient
  if (fallen.isBoss) for (const member of battle.participants) rechargeRevive(run.players[member])
  callNextWave(run, pid, battle)
  const rest = battle.reinforcements ?? []
  if (!rest.length) {
    closeCombat(run, pid)
    return
  }
  putFields(battle, FOE_FIELDS, rest.shift())
  if (!rest.length) {
    delete battle.reinforcements
  }
  for (const entry of Object.values(partyOf(battle))) {
    if (entry.target === fallen.id) entry.target = battle.enemyRefId
  }
}

function resolvePlayerDeath(run, pid) {
  if (isGroupCampaign(run)) {
    resolveGroupDeath(run, pid)
    return
  }
  const me = playerOf(run, pid)
  if (wardSaves(run, pid)) return
  persistBattleEnemy(run, pid)
  const difficulty = difficultyFor(run)
  closeCombat(run, pid)
  me.deaths += 1

  if ((me.materials.revive_charm ?? 0) > 0) {
    me.materials.revive_charm -= 1
    const stats = derivedStats(run, pid)
    me.hp = Math.max(1, Math.floor(stats.maxHp * 0.5))
    appendLog(run, pid, `Idole de renaissance brisée ! Vous revenez à 50% de vos PV (${me.materials.revive_charm} restante(s)).`)
    return
  }

  me.summon = null
  if (difficulty.permadeath) {
    run.gameOver = true
    run.hardcoreDeath = true
    appendLog(run, pid, 'Mort definitive en mode hardcore. Campagne perdue.')
    return
  }

  const penalty = Math.floor(me.gold * 0.2)
  me.gold = Math.max(0, me.gold - penalty)
  syncVitals(run, pid, true)
  delete me.burning
  appendLog(run, pid, `Defaite: respawn et perte de ${penalty} or.`)
  me.position = respawnCell(run, pid)
}

/** Ce que vaut un boss adaptatif (vie d'une barre, attaque) face aux joueurs `pids` : voir ADAPTIVE_BOSS. */
function partyMeasure(run, pids, foeDefense) {
  const difficulty = difficultyFor(run)
  let damage = 0
  let attack = 0
  let fighters = 0
  for (const pid of pids) {
    if (!run.players[pid]) continue
    const stats = derivedStats(run, pid)
    const swings = Math.max(1, (stats.ap ?? 6) / Math.max(1, stats.normalAttackCost ?? COMBAT_NORMAL_ATTACK_COST))
    const crit = 1 + clamp(stats.critChance ?? 0, 0, 1) * (stats.critDamage ?? 0.45)
    const bonus = 1 + (stats.damagePercent ?? 0) + (stats.bossDamagePercent ?? 0)
    damage += stats.attack * swings * crit * bonus * (100 / (100 + foeDefense * 5))
    // ce qu'un tour du boss enlève à ce joueur, pour une attaque de 1 : les coups, amortis, et les maux, entiers
    const avoided = clamp((stats.dodgeChance ?? 0) + (stats.parryChance ?? 0) * 0.5, 0, 0.6)
    const reduced = clamp(stats.damageReductionPercent ?? 0, 0, 0.55)
    const spared = 1 - (100 / (100 + stats.defense * 5)) * (1 - avoided)
    const perTurn = (1 - reduced * ADAPTIVE_BOSS.armorCredit) * (ADAPTIVE_BOSS.directPower * (1 - spared * ADAPTIVE_BOSS.armorCredit) + ADAPTIVE_BOSS.dotPower)
    attack += stats.maxHp / (ADAPTIVE_BOSS.turnsToKill * perTurn)
    fighters += 1
  }
  if (!fighters) return null
  return {
    maxHp: Math.max(1, Math.round(damage * ADAPTIVE_BOSS.turnsPerBar * (difficulty.enemyHpMultiplier ?? 1))),
    attack: Math.max(1, Math.round((attack / fighters) * (difficulty.enemyDamageMultiplier ?? 1))),
  }
}

/**
 * Les boss adaptatifs du combat reprennent la mesure de ceux qui s'y trouvent (un allié a rejoint,
 * une phase s'ouvre). Leur attaque ne baisse jamais. `nextBar` : une phase s'achève — la barre de vie
 * suivante se mesure à ce que le groupe vient réellement d'infliger (voir ADAPTIVE_BOSS) ; sinon la vie
 * ne fait que grandir, en gardant sa proportion.
 */
function remeasureAdaptiveFoes(run, combat, nextBar = false) {
  const fit = (foe) => {
    if (!ENEMY_TEMPLATES[foe.enemyTemplateId]?.pattern?.adaptive) return
    const measure = partyMeasure(run, combat.participants.filter((pid) => !run.players[pid]?.away), foe.enemyStats.defense)
    if (!measure) return
    const attack = Math.max(foe.enemyStats.attack, measure.attack)
    let maxHp = Math.max(foe.enemyStats.maxHp, measure.maxHp)
    if (nextBar) {
      const mark = foe.phaseMark ?? { turn: 1, hp: foe.enemyStats.maxHp }
      // (un tour des joueurs puis un tour des ennemis : deux pas du compteur de tours)
      const rounds = Math.max(1, ((combat.turn ?? 1) - mark.turn + 1) / 2)
      const dealt = Math.max(1, mark.hp - Math.max(0, foe.enemyHp))
      const observed = (dealt / rounds) * ADAPTIVE_BOSS.turnsPerBar
      maxHp = Math.max(1, Math.round(clamp(observed, measure.maxHp * ADAPTIVE_BOSS.observedMin, measure.maxHp * ADAPTIVE_BOSS.observedMax)))
    }
    if (maxHp === foe.enemyStats.maxHp && attack === foe.enemyStats.attack) return
    foe.enemyHp = Math.max(1, Math.round((foe.enemyHp * maxHp) / Math.max(1, foe.enemyStats.maxHp)))
    foe.enemyStats = { ...foe.enemyStats, maxHp, attack }
  }
  fit(combat)
  for (const foe of combat.reinforcements ?? []) fit(foe)
}

/** Les statistiques d'un ennemi au combat, pour le joueur `pid` (difficulté, étage, réglage). */
function scaledEnemyFor(run, pid, enemy, template) {
  const difficulty = difficultyFor(run)
  const map = currentMap(run, pid)
  const mapLevelScale = (map?.levelScale ?? 1) * mapProgressionEnemyScale(run, pid) * (map?.isSecret || map?.isSecretRoom ? SECRET_ZONE_ENEMY_SCALE : 1)
  const scaled = applyDifficultyToEnemy(template, difficulty, mapLevelScale)
  const tuning = enemyTuning(run, pid, fightsAsBoss(enemy))
  scaled.maxHp = Math.max(1, Math.floor(scaled.maxHp * tuning.hp))
  scaled.attack = Math.max(1, Math.floor(scaled.attack * tuning.attack))
  // étage aux monstres enragés : plus de vie et plus de mordant (les boss gardent leur réglage)
  if (!fightsAsBoss(enemy) && floorHas(currentMapState(run, pid), 'enraged')) {
    scaled.maxHp = Math.max(1, Math.floor(scaled.maxHp * FLOOR_RULES.enragedHp))
    scaled.attack = Math.max(1, Math.floor(scaled.attack * FLOOR_RULES.enragedAttack))
  }
  // événements d'étage : un élite, le meneur d'un siège, le boss qu'un rituel achevé a nourri
  const event = currentMapState(run, pid).event
  let hp = 1
  let attack = 1
  if (enemy.elite || enemy.leader === 'elite') {
    hp = EVENT_RULES.eliteHp
    attack = EVENT_RULES.eliteAttack
  } else if (enemy.leader === 'boss') {
    hp = EVENT_RULES.altarLeaderHp
    attack = EVENT_RULES.altarLeaderAttack
  } else if (enemy.isBoss && event?.kind === 'ritual' && event.status === 'failed') {
    hp = EVENT_RULES.ritualBossHp
    attack = EVENT_RULES.ritualBossAttack
  }
  if (hp !== 1 || attack !== 1) {
    scaled.maxHp = Math.max(1, Math.floor(scaled.maxHp * hp))
    scaled.attack = Math.max(1, Math.floor(scaled.attack * attack))
  }
  // un boss adaptatif (Cerbère) : sa vie et son attaque viennent de celui qui l'engage, pas de la carte
  if (template.pattern?.adaptive) {
    const measure = partyMeasure(run, [pid], scaled.defense)
    if (measure) {
      scaled.maxHp = measure.maxHp
      scaled.attack = measure.attack
    }
  }
  return { scaled, tuning }
}

/**
 * À plusieurs, un joueur qui tombe reste à terre là où il est (son corps est sur la carte) jusqu'à ce
 * qu'un allié le relève avec une pierre de résurrection, ou qu'il abandonne (hors hardcore). En
 * hardcore, la campagne n'est perdue que si tous les joueurs présents sont à terre en même temps.
 * L'Idole de renaissance relève toujours sur place.
 */
function resolveGroupDeath(run, pid) {
  const me = playerOf(run, pid)
  const combat = combatOf(run, pid)
  const group = isGroupCombat(combat)
  if (wardSaves(run, pid)) return
  me.deaths += 1

  if ((me.materials.revive_charm ?? 0) > 0) {
    if (combat && !group) {
      persistBattleEnemy(run, pid)
      closeCombat(run, pid)
    }
    me.materials.revive_charm -= 1
    const stats = derivedStats(run, pid)
    me.hp = Math.max(1, Math.floor(stats.maxHp * 0.5))
    appendLog(run, pid, `Idole de renaissance brisée ! Vous revenez à 50% de vos PV (${me.materials.revive_charm} restante(s)).`)
    return
  }

  me.hp = 0
  me.dead = true
  me.summon = null
  delete me.stealth
  delete me.burning
  if (me.snared) releaseSnare(run, me)
  writeLog(run, pid, 'Tu es tombé. Un allié peut te relever avec une pierre de résurrection.')
  if (combat && group) {
    const party = partyOf(combat)
    party[pid].down = true
    party[pid].ready = true
    for (const member of combat.participants) {
      if (member !== pid) writeLog(run, member, `${me.name} est à terre !`)
    }
    if (!standingMembers(combat).length) {
      persistAllFoes(run, combat)
      closeCombat(run, pid)
    } else {
      advanceTurn(run, combat)
    }
  } else if (combat) {
    persistBattleEnemy(run, pid)
    closeCombat(run, pid)
  }

  const present = playerList(run).filter((player) => !player.away)
  if (difficultyFor(run).permadeath && present.every((player) => player.dead)) {
    run.gameOver = true
    run.hardcoreDeath = true
    appendLog(run, pid, 'Tout le groupe est tombé : mort définitive en mode hardcore. Campagne perdue.')
  }
}

/** Un joueur à terre abandonne (hors hardcore) : il repart du début de la carte et perd 20 % de son or. */
export function giveUpAfterDeath(run, pid) {
  const me = playerOf(run, pid)
  if (!me?.dead) {
    return { ok: false, reason: 'Tu es debout.' }
  }
  if (difficultyFor(run).permadeath) {
    return { ok: false, reason: 'En hardcore, seul un allié peut te relever.' }
  }
  const combat = combatOf(run, pid)
  if (combat) {
    leaveCombat(run, pid, combat)
  }
  me.dead = false
  const penalty = Math.floor(me.gold * 0.2)
  me.gold = Math.max(0, me.gold - penalty)
  syncVitals(run, pid, true)
  appendLog(run, pid, `Tu reprends tes esprits au départ de la carte (-${penalty} or).`)
  me.position = respawnCell(run, pid)
  return { ok: true, penalty }
}

/** Les pierres de résurrection n'existent qu'à plusieurs. */
const RESURRECT_AP_COST = 3
/** Le sort du guérisseur : sans pierre, à distance, contre du mana (et un peu plus de PA en combat). */
const HEALER_REVIVE = { mana: 40, ap: 4, range: 6 }

/** Vrai si `pid` relève par son sort de guérisseur (plutôt que par une pierre). */
function revivesBySpell(run, pid) {
  const me = playerOf(run, pid)
  return me.classId === 'healer' && me.mana >= HEALER_REVIVE.mana
}

/** Jusqu'où `pid` peut relever un allié hors combat, en cases. */
export function reviveRange(run, pid) {
  return revivesBySpell(run, pid) ? HEALER_REVIVE.range : 1
}

/**
 * `pid` relève l'allié `targetPid` avec une pierre de résurrection : hors combat en se tenant contre
 * son corps, en combat (le même) pour 3 PA. L'allié revient à la moitié de ses points de vie.
 */
export function resurrectAlly(run, pid, targetPid) {
  return observeCombatAction(run, pid, 'player', 'revive', 'Relève', () => resurrectAllyNow(run, pid, targetPid))
}

function resurrectAllyNow(run, pid, targetPid) {
  const me = playerOf(run, pid)
  const target = playerOf(run, targetPid)
  if (!target || !target.dead || targetPid === pid) {
    return { ok: false, reason: 'Personne à relever.' }
  }
  if (me.dead) {
    return { ok: false, reason: 'Tu es à terre toi aussi.' }
  }
  const bySpell = revivesBySpell(run, pid)
  if (!bySpell && (me.materials.resurrection_stone ?? 0) < 1) {
    return { ok: false, reason: me.classId === 'healer' ? `Il faut ${HEALER_REVIVE.mana} mana, ou une pierre de résurrection.` : 'Il faut une pierre de résurrection.' }
  }
  const apCost = bySpell ? HEALER_REVIVE.ap : RESURRECT_AP_COST
  const combat = combatOf(run, pid)
  if (combat) {
    if (!combat.participants.includes(targetPid)) {
      return { ok: false, reason: 'Il n’est pas dans ton combat.' }
    }
    const blocked = groupTurnBlock(run, pid)
    if (blocked) return blocked
    if (combat.actor !== 'player') return { ok: false, reason: 'Ce n’est pas ton tour.' }
    if (combat.playerAp < apCost) return { ok: false, reason: `Il faut ${apCost} PA.` }
    combat.playerAp -= apCost
    const entry = partyOf(combat)[targetPid]
    entry.down = false
    // il rejoue à la prochaine phase de l'équipe
    entry.ready = true
    entry.late = true
  } else {
    if (combatOf(run, targetPid)) {
      return { ok: false, reason: 'Son combat continue : rejoins-le pour le relever.' }
    }
    const steps = Math.abs(me.position.x - target.position.x) + Math.abs(me.position.y - target.position.y)
    if (target.mapId !== me.mapId || steps > reviveRange(run, pid)) {
      return { ok: false, reason: 'Approche-toi de son corps.' }
    }
  }
  if (bySpell) {
    me.mana -= HEALER_REVIVE.mana
  } else {
    me.materials.resurrection_stone -= 1
  }
  target.dead = false
  target.hp = Math.max(1, Math.floor(derivedStats(run, targetPid).maxHp * 0.5))
  writeLog(run, pid, `Tu relèves ${target.name} (${bySpell ? 'sort de guérisseur' : 'pierre de résurrection'}).`)
  writeLog(run, targetPid, `${me.name} te relève !`)
  for (const member of combat?.participants ?? []) {
    if (member !== pid && member !== targetPid) writeLog(run, member, `${me.name} relève ${target.name}.`)
  }
  return { ok: true }
}

export function startCombat(run, pid, enemy) {
  const me = playerOf(run, pid)
  // (dans l'arène du Boutefeu, on n'est plus sur la carte : aucun monstre ne vient chercher le duelliste)
  if (combatOf(run, pid) || me.duel || !enemy || !enemy.alive) {
    return
  }
  // Déjà aux prises avec un autre joueur : on rejoint son combat.
  if (enemyInCombat(run, me.mapId, enemy.id)) {
    joinCombat(run, pid, combatHoldingEnemy(run, me.mapId, enemy.id))
    return
  }
  if (me.dead) {
    return
  }

  const template = enemyById(enemy.templateId)
  if (!template) {
    return
  }

  const { scaled, tuning } = scaledEnemyFor(run, pid, enemy, template)
  const hpRatio = clamp(enemy.currentHp / Math.max(1, template.maxHp), 0.05, 1)
  const manaRatio = clamp(enemy.currentMana / Math.max(1, template.maxMana || 1), 0, 1)
  const playerStats = derivedStats(run, pid)
  const preparedBuffs = (me.preparedBuffs ?? []).map((effect) => ({
    ...effect,
    id: uid('prep'),
  }))
  me.preparedBuffs = []
  // furtif (assassin) : il frappe par surprise — l'initiative est à lui, son premier coup sera critique
  const sneak = Boolean(me.stealth)
  preparedBuffs.push(...takeFieldEffects(run, pid))
  // le monstre qu'il a cloué d'une flèche (archer) : son premier coup sera critique, et l'initiative est à lui
  if (enemy.lulled && enemy.pinnedBy === pid) preparedBuffs.push({ id: uid('field'), type: 'buff', stat: 'surprise', value: 1, turns: 2 })

  const ambush = !sneak && Boolean(enemy.stealth) && !enemy.asleep && !enemy.shaken && (playerOf(run, pid).visionBoostSteps ?? 0) <= 0
  openCombat(run, pid, {
    ...(!enemy.scenerySpent && !enemy.templateId.startsWith('tutorial_') ? { scenery: sceneryFor(enemy) } : {}),
    enemyRefId: enemy.id,
    enemyTemplateId: enemy.templateId,
    enemyName: enemy.elite ? `${template.name} d’élite` : template.name,
    enemyIsBoss: fightsAsBoss(enemy),
    enemyStats: scaled,
    enemyHp: Math.max(1, Math.floor(scaled.maxHp * hpRatio)),
    enemyMana: Math.floor(scaled.maxMana * manaRatio),
    enemyFleeResist: template.fleeResist ?? 0.2,
    // un monstre endormi est pris par surprise : il perd son premier tour
    enemyEffects: enemy.asleep ? [{ id: uid('status'), type: 'debuff', stat: 'sleep', value: 1, turns: 1 }] : [],
    playerEffects: preparedBuffs,
    enemyCooldowns: {},
    playerCooldowns: {},
    playerAp: 0,
    enemyAp: 0,
    bonusTurnUsed: false,
    // un boss aux points de vie relevés perd patience d'autant plus tard ; à points de vie baissés, jamais plus tôt
    enrageDelay: fightsAsBoss(enemy) ? Math.max(1, tuning.hp) : 1,
    // un boss à paliers reprend à la phase où on l'a laissé (`step` : à ce pas de sa rotation — outils de test)
    patternPhase: enemy.phase ?? 0,
    ...(enemy.step ? { patternStep: enemy.step } : {}),
    // un monstre furtif frappe le premier, sauf si une torche le trahit
    actor: enemy.asleep || sneak || enemy.shaken ? 'player' : ambush ? 'enemy' : playerStats.speed + effectAmount(preparedBuffs, 'buff', 'speed') + randomInt(0, 6) >= scaled.speed + randomInt(0, 6) ? 'player' : 'enemy',
    turn: 1,
  })
  if (enemy.stealth) {
    // une fois le combat engagé, on sait où il est : il ne se cache plus
    enemy.stealth = false
    if (!sneak) appendLog(run, pid, ambush ? `Embuscade ! ${template.name} surgit de l’ombre et frappe le premier.` : `Ta torche trahit ${template.name} : pas d’embuscade.`)
  }
  if (enemy.asleep) {
    enemy.asleep = false
    const pinned = enemy.lulled && enemy.pinnedBy
    delete enemy.lulled
    delete enemy.pinnedBy
    appendLog(run, pid, pinned ? `${template.name} est cloué au sol : tu le prends par surprise.` : `${template.name} dormait : tu le prends par surprise.`)
  }
  if (enemy.shaken) {
    // encore sonné par une explosion : l'initiative est au joueur, une fois
    delete enemy.shaken
    appendLog(run, pid, `${template.name} est encore sonné par l’explosion : tu frappes le premier.`)
  }
  if (sneak) {
    appendLog(run, pid, `Tu surgis de l’ombre : ${template.name} ne t’a pas vu venir.`)
  }

  if (preparedBuffs.length) {
    appendLog(run, pid, `Effets prepares actifs: ${preparedBuffs.length}.`)
  }
  appendLog(run, pid, `Combat lance contre ${template.name}${enemy.isBoss ? ' (BOSS)' : ''}.`)
  startTurn(run, pid)
}

function skillManaCostFor(side, skill, stats = null) {
  if (!skill) {
    return 0
  }
  if (side !== 'player') {
    return skill.manaCost ?? 0
  }
  const reduction = clamp(stats?.manaCostReductionPercent ?? 0, 0, 0.6)
  return Math.max(0, Math.floor((skill.manaCost ?? 0) * (1 - reduction)))
}

function skillCooldownFor(side, skill, stats = null) {
  if (!skill) {
    return 0
  }
  if (side !== 'player') {
    return skill.cooldown ?? 0
  }
  const reduction = clamp(stats?.cooldownReductionPercent ?? 0, 0, 0.45)
  // (`minCooldown` : une recharge qu'aucune réduction n'abrège — le soin du guérisseur, un tour sur deux)
  return Math.max(skill.minCooldown ?? 0, Math.floor((skill.cooldown ?? 0) * (1 - reduction)))
}

function skillCanBeUsed(side, skill, ap, mana, cooldowns, stats = null) {
  if (!skill) {
    return false
  }
  const manaCost = skillManaCostFor(side, skill, stats)
  if (ap < skill.apCost || mana < manaCost) {
    return false
  }
  if ((cooldowns[skill.id] ?? 0) > 0) {
    return false
  }
  return true
}

export function playerUseSkill(run, pid, skillId) {
  const blocked = groupTurnBlock(run, pid)
  if (blocked) {
    return blocked
  }
  const me = playerOf(run, pid)
  const battle = combatOf(run, pid)
  if (!battle || battle.actor !== 'player') {
    return { ok: false, reason: 'Ce n\'est pas ton tour.' }
  }

  const skill = unlockedSkills(run, pid).find((entry) => entry.id === skillId)
  if (!skill) {
    return { ok: false, reason: 'Competence indisponible.' }
  }

  const playerStats = derivedStats(run, pid)
  if (!skillCanBeUsed('player', skill, battle.playerAp, me.mana, battle.playerCooldowns, playerStats)) {
    return { ok: false, reason: 'PA, mana ou cooldown insuffisants.' }
  }

  recordReply(battle, pid, skill.id, skill.apCost)
  // un soin (ou une purification) qui vise les alliés : en groupe, l'allié le plus blessé ou tout le monde ; seul, soi-même
  if (skill.allyTarget && isGroupCombat(battle) && battle.participants.length > 1) {
    return observeCombatAction(run, pid, 'player', 'skill', skill.name, () => (skill.effect === 'cleanse' ? groupCleanse(run, pid, skill) : groupHeal(run, pid, skill)))
  }
  return withThreat(run, pid, () => applySkill(run, pid, 'player', skill))
}

/**
 * La part de vie maximale qu'un soin de compétence ajoute à son ratio d'attaque. Les soins des joueurs
 * ont été réduits de 15 % (décision du 2026-12-09) : leurs ratios dans classes.js et cette part ont
 * baissé ensemble, pour que la baisse soit bien de 15 % à tout niveau. Les soins des monstres n'ont pas changé.
 */
export const SKILL_HEAL_HP_SHARE = Object.freeze({ player: 0.0425, enemy: 0.05 })

/** Un soin de groupe (guérisseur) : mêmes coûts qu'un sort, mêmes soins qu'un soin ordinaire. */
function groupHeal(run, pid, skill) {
  const combat = combatOf(run, pid)
  const me = playerOf(run, pid)
  const stats = derivedStats(run, pid)
  combat.playerAp = Math.max(0, combat.playerAp - skill.apCost)
  me.mana = clamp(me.mana - skillManaCostFor('player', skill, stats), 0, stats.maxMana)
  combat.playerCooldowns[skill.id] = skillCooldownFor('player', skill, stats)
  const party = partyOf(combat)
  const standing = combat.participants.filter((member) => !party[member]?.down)
  const ratio = (member) => playerOf(run, member).hp / Math.max(1, derivedStats(run, member).maxHp)
  const targets = skill.allyTarget === 'all' ? standing : [...standing].sort((a, b) => ratio(a) - ratio(b)).slice(0, 1)
  const raw = Math.floor((stats.attack * (skill.healRatio ?? 0.7) + stats.maxHp * SKILL_HEAL_HP_SHARE.player) * (1 + stats.healingDonePercent))
  const lines = []
  let total = 0
  for (const member of targets) {
    const target = playerOf(run, member)
    const targetStats = derivedStats(run, member)
    const healed = Math.max(0, Math.min(targetStats.maxHp - target.hp, Math.floor(raw * (1 + targetStats.healingTakenPercent))))
    target.hp = clamp(target.hp + healed, 0, targetStats.maxHp)
    total += healed
    lines.push(`${target.name} +${healed}`)
  }
  party[pid].threat += total * 0.5
  for (const member of combat.participants) {
    writeLog(run, member, `${me.name} lance ${skill.name} : ${lines.join(', ')} PV.`)
  }
  return { ok: true, finished: false, healed: total }
}

const AILMENT_NAMES = { bleed: 'saignement', burn: 'brûlure', poison: 'poison', curse: 'malédiction', corruption: 'corruption' }
const ALTERATION_NAMES = { stun: 'étourdissement', sleep: 'sommeil', fear: 'peur', enemyApPenalty: 'ralentissement', enemyMpPenalty: 'ralentissement', nextAttackMissChance: 'désorientation' }

/**
 * La Purification du guérisseur sur un héros : ses maux (malédiction, brûlure, poison, saignement) et ses
 * altérations (étourdissement, sommeil, peur, ralentissement, affaiblissements…) s'effacent. `effects` est
 * modifié sur place ; rend ce qui a été effacé, en mots, sans doublon.
 */
function purgeAilments(effects) {
  const names = []
  for (let index = effects.length - 1; index >= 0; index -= 1) {
    const effect = effects[index]
    if (effect.type !== 'dot' && effect.type !== 'debuff') continue
    effects.splice(index, 1)
    names.unshift(effect.type === 'dot' ? (AILMENT_NAMES[effect.kind] ?? AILMENT_NAMES.corruption) : (ALTERATION_NAMES[effect.stat] ?? 'affaiblissement'))
  }
  return [...new Set(names)]
}

/** Les effets que porte le membre `member` d'un combat de groupe (au premier plan ou en attente). */
function memberEffectsOf(combat, member) {
  return combat.participants[0] === member ? combat.playerEffects : (combat.allies?.[member]?.playerEffects ?? [])
}

/** La Purification en groupe : tous les alliés debout du combat. Mêmes coûts qu'un sort. */
function groupCleanse(run, pid, skill) {
  const combat = combatOf(run, pid)
  const me = playerOf(run, pid)
  const stats = derivedStats(run, pid)
  combat.playerAp = Math.max(0, combat.playerAp - skill.apCost)
  me.mana = clamp(me.mana - skillManaCostFor('player', skill, stats), 0, stats.maxMana)
  combat.playerCooldowns[skill.id] = skillCooldownFor('player', skill, stats)
  const party = partyOf(combat)
  const lines = []
  let total = 0
  for (const member of combat.participants.filter((entry) => !party[entry]?.down)) {
    const removed = purgeAilments(memberEffectsOf(combat, member))
    total += removed.length
    if (removed.length) lines.push(`${playerOf(run, member).name} (${removed.join(', ')})`)
  }
  for (const member of combat.participants) {
    writeLog(run, member, `${me.name} lance ${skill.name} : ${lines.length ? `${lines.join(', ')} purifié${lines.length > 1 ? 's' : ''}` : 'rien à purifier'}.`)
  }
  return { ok: true, finished: false, cleansed: total }
}

/** Action immédiate. La référence empêche un clic tardif de frapper la cible suivante. */
export function playerTactic(run, pid, refId, choice) {
  const view = combatViewOf(run, pid)
  if (!view || view.actor !== 'player' || view.enemyRefId !== refId || (view.cinematic && !view.cinematic.done)) {
    return { ok: false, reason: 'Cette cible n’est plus disponible.' }
  }
  const option = tacticsFor(view)?.options.find(o => o.id === choice && !o.disabled)
  if (!option) return { ok: false, reason: 'Action indisponible.' }
  const blocked = groupTurnBlock(run, pid)
  if (blocked) return blocked
  const battle = combatOf(run, pid)
  const cost = derivedStats(run, pid).normalAttackCost
  if (battle.playerAp < cost) return { ok: false, reason: 'PA insuffisants.' }
  const decor = choice === battle.scenery
  recordReply(battle, pid, decor ? 'scenery' : 'attack', cost)
  return withThreat(run, pid, () => observeCombatAction(run, pid, 'player', decor ? 'scenery' : 'attack', option.name, impact => {
    battle.tacticFx = { seq: (battle.tacticFx?.seq ?? 0) + 1, pid, refId, choice }
    if (!decor) return normalAttackNow(run, pid, 'player', impact, choice)
    battle.playerAp -= cost
    delete battle.scenery
    // Le décor ne se reconstitue pas si l'on fuit ce groupe.
    const foes = foeRefs(battle)
    for (const enemy of run.world.maps[battle.mapId].enemies) {
      if (foes.includes(enemy.id)) enemy.scenerySpent = true
    }
    if (choice === 'pillar') {
      battle.enemyEffects.push({ id: uid('topple'), type: 'debuff', stat: 'enemyApPenalty', value: 2, turns: 1 })
    } else if (choice === 'crystal') {
      for (const foe of [battle, ...(battle.reinforcements ?? [])]) stagger(foe, battle.turn, 2)
    } else {
      // Instantané du groupe initial : les vagues suivantes ne subissent pas l'explosion.
      for (const id of foes) {
        if (!bringFoeForward(battle, id)) continue
        const loss = Math.max(1, Math.floor(battle.enemyStats.maxHp * 0.12))
        const hit = takeDamage(battle.enemyHp, battle.enemyEffects, loss, battle.enemyStats, { ignoreAvoidance: true })
        impact(pid, false, battle.enemyHp - hit.hp)
        battle.enemyHp = hit.hp
        if (enemyDown(run, pid)) finishCombatVictory(run, pid)
        if (!run.combats.includes(battle)) return { ok: true, finished: true }
      }
      bringFoeForward(battle, refId)
    }
    return { ok: true, finished: false }
  }))
}

// Un protecteur ou un soigneur dépense deux de ses propres PA, au plus une fois tous les deux tours.
function assistAlly(run, pid, battle) {
  const help = supportTarget(battle)
  if (!help) return
  const { target, role } = help
  const heal = role === 'heal'
  const label = heal ? 'Secours' : 'Protection'
  observeCombatAction(run, pid, 'enemy', 'support', label, () => {
    battle.enemyAp -= 2
    battle.supportReady = battle.turn + 4
    const amount = Math.max(1, Math.round(target.enemyStats.maxHp * (heal ? 0.08 : 0.1)))
    if (heal) target.enemyHp = Math.min(target.enemyStats.maxHp, target.enemyHp + amount)
    else target.enemyEffects.push({ id: uid('shield'), type: 'shield', value: amount, turns: 2 })
  }, [target.enemyRefId])
}

export function playerNormalAttack(run, pid) {
  const blocked = groupTurnBlock(run, pid)
  if (blocked) {
    return blocked
  }
  const battle = combatOf(run, pid)
  if (!battle || battle.actor !== 'player') {
    return { ok: false, reason: 'Ce n\'est pas ton tour.' }
  }

  const stats = derivedStats(run, pid)
  if (battle.playerAp < stats.normalAttackCost) {
    return { ok: false, reason: 'PA insuffisants pour attaque normale.' }
  }

  recordReply(battle, pid, 'attack', stats.normalAttackCost)
  return withThreat(run, pid, () => normalAttackResult(run, pid, 'player'))
}

export function playerMoveCombat(run, pid, direction) {
  void direction
  const battle = combatOf(run, pid)
  if (!battle || battle.actor !== 'player') {
    return { ok: false, reason: 'Ce n\'est pas ton tour.' }
  }
  return { ok: false, reason: 'Cette action n\'est plus disponible.' }
}

function bestEnemySkill(run, pid) {
  const battle = combatOf(run, pid)
  const template = currentEnemyTemplate(run, pid)
  if (!template) {
    return null
  }
  const usable = template.skills.filter((skill) =>
    skillCanBeUsed('enemy', skill, battle.enemyAp, battle.enemyMana, battle.enemyCooldowns),
  )
  if (!usable.length) {
    return null
  }
  const hpRatio = battle.enemyHp / Math.max(1, battle.enemyStats.maxHp)
  const scored = usable.map((skill) => {
    if (skill.lastStand) return { skill, score: hpRatio <= 0.5 ? 10 : -1 }
    let score = skill.power ?? 0.2
    if (skill.effect === 'heal') {
      // Avoid wasting heal at high HP and prioritize it when boss is low.
      if (hpRatio >= 0.92) {
        score = -999
      } else {
        const missingHpRatio = 1 - hpRatio
        score = 0.35 + (skill.healRatio ?? 0.65) * 1.2 + missingHpRatio * 3.2
      }
    }
    return { skill, score }
  })

  scored.sort((a, b) => b.score - a.score)
  return scored[0]?.skill ?? null
}

function enemyCanNormalAttack(run, pid) {
  const battle = combatOf(run, pid)
  return battle.enemyAp >= COMBAT_NORMAL_ATTACK_COST
}

function enemyMove(run) {
  void run
  return false
}

// ── Patterns de boss (voir data/bossPatterns.js) ───────────────────────────
function enterBossPhase(run, pid, phase) {
  const battle = combatOf(run, pid)
  const maxHp = battle.enemyStats.maxHp
  const enter = phase.onEnter ?? {}
  if (enter.text) {
    appendLog(run, pid, `${battle.enemyName} : ${enter.text}`)
  }
  if (enter.cleanse) {
    battle.enemyEffects = battle.enemyEffects.filter((e) => e.type !== 'debuff' && e.type !== 'dot')
  }
  if (enter.heal) {
    battle.enemyHp = clamp(battle.enemyHp + Math.floor(maxHp * enter.heal), 0, maxHp)
  }
  if (enter.shield) {
    battle.enemyEffects.push({ id: uid('shield'), type: 'shield', value: Math.floor(maxHp * enter.shield), turns: 4 })
  }
  if (enter.buff) {
    battle.enemyEffects.push({ id: uid('buff'), type: 'buff', stat: enter.buff.stat, value: enter.buff.value, turns: enter.buff.turns ?? 99 })
  }
}

/**
 * Un boss « à paliers » (Cerbère) ne tombe pas tant qu'il lui reste une phase. Quand sa vie passe sous
 * le seuil de la phase en cours — ou qu'un coup l'aurait tué — la suivante s'ouvre : il retrouve toute
 * sa vie et son mana, ses maux s'effacent, son attaque annoncée est oubliée. Le combat le dit à tous
 * (`combat.cinematic`, que l'écran joue) et attend la fin de la cinématique. Rend true si une phase
 * vient de s'ouvrir.
 */
function gateBossPhase(run, pid) {
  const battle = combatOf(run, pid)
  const pattern = battle ? ENEMY_TEMPLATES[battle.enemyTemplateId]?.pattern : null
  if (!pattern?.gates) {
    return false
  }
  const phase = battle.patternPhase ?? 0
  const gate = pattern.gates[phase]
  if (gate == null || battle.enemyHp > battle.enemyStats.maxHp * gate) {
    return false
  }
  const next = phase + 1
  battle.patternPhase = next
  restorePosture(battle)
  delete battle.brokenParts
  battle.patternStep = 0
  battle.enemyCharge = null
  battle.enemyCooldowns = {}
  // (un boss adaptatif reprend la mesure de ceux qui sont là avant de retrouver toute sa vie)
  remeasureAdaptiveFoes(run, battle, true)
  battle.enemyHp = battle.enemyStats.maxHp
  battle.phaseMark = { turn: battle.turn ?? 1, hp: battle.enemyHp }
  battle.enemyMana = battle.enemyStats.maxMana ?? battle.enemyMana
  enterBossPhase(run, pid, pattern.phases[next])
  // ceux qui sont sur la carte sans être dans le combat le lisent aussi
  for (const player of playersOnMap(run, battle.mapId)) {
    if (!battle.participants.includes(player.id)) writeLog(run, player.id, `${battle.enemyName} : ${pattern.phases[next].onEnter?.text ?? ''}`)
  }
  // l'ennemi de la carte s'en souvient : fuir puis revenir ne le ramène pas à sa première phase
  const onMap = run.world.maps?.[battle.mapId]?.enemies.find((enemy) => enemy.id === battle.enemyRefId)
  if (onMap) {
    onMap.phase = next
    onMap.currentHp = ENEMY_TEMPLATES[battle.enemyTemplateId].maxHp
  }
  battle.cinematic = {
    seq: (battle.cinematic?.seq ?? 0) + 1,
    templateId: battle.enemyTemplateId,
    phase: next,
    of: pattern.phases.length,
    title: pattern.phaseNames?.[next] ?? '',
    text: pattern.phases[next].onEnter?.text ?? '',
  }
  const timer = clockOf(run).combats[battle.id]
  if (timer) {
    timer.introUntil = clockOf(run).t + BOSS_CINEMATIC_MS
    if (timer.phaseEndsAt != null) timer.phaseEndsAt += BOSS_CINEMATIC_MS
    timer.enemyActsAt = null
  }
  return true
}

/** Vrai si l'ennemi du combat de `pid` est vraiment à terre : un boss à paliers ouvre sa phase suivante au lieu de tomber. */
function enemyDown(run, pid) {
  const battle = combatOf(run, pid)
  if (gateBossPhase(run, pid)) {
    return false
  }
  return battle.enemyHp <= 0
}

function updateBossPattern(run, pid, pattern) {
  const battle = combatOf(run, pid)
  battle.patternPhase ??= 0
  if (pattern.gates) {
    // (un palier franchi par un contrecoup pendant son propre tour s'ouvre ici)
    gateBossPhase(run, pid)
  } else {
    const ratio = battle.enemyHp / Math.max(1, battle.enemyStats.maxHp)
    let target = 0
    pattern.phases.forEach((phase, index) => {
      if (ratio <= phase.hpBelow) target = index
    })
    while (battle.patternPhase < target) {
      battle.patternPhase += 1
      battle.patternStep = 0
      enterBossPhase(run, pid, pattern.phases[battle.patternPhase])
    }
  }
  if (pattern.enrage && !battle.enraged && (battle.turn ?? 1) >= Math.round(pattern.enrage.turn * (battle.enrageDelay ?? 1))) {
    battle.enraged = true
    appendLog(run, pid, `${battle.enemyName} : ${pattern.enrage.text}`)
    battle.enemyEffects.push({ id: uid('buff'), type: 'buff', stat: pattern.enrage.buff.stat, value: pattern.enrage.buff.value, turns: 99 })
  }
}

function patternEnemyAction(run, pid, template) {
  const battle = combatOf(run, pid)
  const pattern = template.pattern
  updateBossPattern(run, pid, pattern)

  if (battle.enemyCharge) {
    const charge = battle.enemyCharge
    battle.enemyCharge = null
    const skill = template.skills.find((entry) => entry.id === charge.skillId)
    if (skill) {
      return { skill: { ...skill, power: (skill.power ?? 1) * charge.mult }, charged: true, charge }
    }
  }

  const rotation = pattern.phases[battle.patternPhase ?? 0].rotation
  const start = battle.patternStep ?? 0
  for (let n = 0; n < rotation.length; n += 1) {
    const skill = template.skills.find((entry) => entry.id === rotation[(start + n) % rotation.length])
    // Si les PA restants ne permettent plus l'annonce, le boss termine par des coups
    // simples et garde sa vague en tête de rotation pour le prochain tour.
    if (n === 0 && skill?.area && !battle.enemyCooldowns[skill.id] && battle.enemyAp < skill.apCost) {
      // Une blessure permanente ne doit pas bloquer toute la rotation sur une vague à 5 PA.
      if (skill.manaCost === 0 && isBroken(battle, 'leg') && skill.apCost === battle.enemyStats.ap && battle.enemyAp === battle.enemyStats.ap - 1) {
        battle.patternStep = (start + 1) % rotation.length
        return { skill }
      }
      return { skill: null }
    }
    if (skill && skillCanBeUsed('enemy', skill, battle.enemyAp, battle.enemyMana, battle.enemyCooldowns)) {
      battle.patternStep = (start + n + 1) % rotation.length
      return { skill }
    }
  }
  return { skill: null }
}

/** Ce que dure une épreuve à l'écran, en millisecondes. */
export function qteDuration(qte) {
  if (qte?.kind !== 'arrows') return QTE_RULES.timingMs
  const last = qte.times?.at(-1) ?? QTE_RULES.arrowLeadMs + Math.max(0, (qte.arrows?.length ?? 0) - 1) * (qte.beat ?? QTE_RULES.arrowBeatMs[0])
  return last + QTE_RULES.arrowTailMs
}

/**
 * Une pluie de `count` météores à la phase `phase` du boss : la flèche de chacun — celle du couloir où
 * il tombe, sur laquelle on appuie quand il se pose sur sa dalle (voir ui/fx/reflexTrial.js) — et
 * l'instant où il y est. Jamais deux fois la même de suite. Le rythme n'est pas régulier :
 * certains écarts sont serrés (deux météores coup sur coup) — jamais le premier, jamais deux de suite.
 */
export function meteorRain(count, phase = 0) {
  const tier = clamp(phase, 0, QTE_RULES.arrowBeatMs.length - 1)
  const beat = QTE_RULES.arrowBeatMs[tier]
  const gaps = Math.max(0, count - 1)
  const quick = new Set()
  const open = shuffled(Array.from({ length: Math.max(0, gaps - 1) }, (_, n) => n + 1))
  for (const gap of open) {
    if (quick.size >= Math.round(gaps * QTE_RULES.arrowQuickShare[tier])) break
    if (!quick.has(gap - 1) && !quick.has(gap + 1)) quick.add(gap)
  }
  // Jamais deux fois le même couloir de suite : le héros, qui va là où l'on appuie, change de dalle à
  // chaque météore. Et après un écart serré, jamais le couloir d'avant-dernier non plus : deux météores
  // coup sur coup ne font pas un aller-retour.
  const arrows = []
  for (let n = 0; n < count; n += 1) {
    const barred = [arrows[n - 1], quick.has(n - 1) ? arrows[n - 2] : undefined]
    arrows.push(randomChoice(QTE_ARROWS.filter((dir) => !barred.includes(dir))))
  }
  const times = []
  let at = QTE_RULES.arrowLeadMs
  for (let n = 0; n < count; n += 1) {
    if (n > 0) at += Math.round(beat * (quick.has(n - 1) ? QTE_RULES.arrowQuick : 1))
    times.push(at)
  }
  return { arrows, times, beat }
}

/**
 * Les ennemis vont jouer et l'un d'eux tient une attaque annoncée qui se joue aux réflexes : ouvre
 * l'épreuve (`combat.qte`) et la rend. Null s'il n'y en a pas — ou si elle a déjà été jouée ce tour-ci.
 */
export function openQte(run, pid) {
  const combat = combatOf(run, pid)
  if (!combat || combat.actor !== 'enemy') return null
  // (une épreuve restée ouverte d'un tour passé — attaque interrompue — ne compte plus)
  if (combat.qte && !combat.qte.done && combat.qte.turn !== combat.turn) combat.qte.done = true
  if (combat.qte && !combat.qte.done) return combat.qte
  const skillOf = (foe) => (foe.enemyCharge && foe.enemyAp > 0 ? ENEMY_TEMPLATES[foe.enemyTemplateId]?.skills.find((skill) => skill.id === foe.enemyCharge.skillId && skill.qte) : null)
  const foe = combatFoes(combat).find((entry) => skillOf(entry))
  if (!foe || (combat.qte?.turn === combat.turn && combat.qte.foe === foe.enemyRefId)) return null
  const players = (isGroupCombat(combat) ? standingMembers(combat) : combat.participants).filter((id) => run.players[id] && !run.players[id].away && !run.players[id].dead)
  if (!players.length) return null
  const skill = skillOf(foe)
  const phase = foe.patternPhase ?? 0
  const qte = { seq: (combat.qte?.seq ?? 0) + 1, kind: skill.qte.kind, skillId: skill.id, name: skill.name, foe: foe.enemyRefId, turn: combat.turn, phase, for: players, answers: {} }
  if (qte.kind === 'arrows') {
    const count = (skill.qte.count ?? 4) + (phase >= 2 ? (skill.qte.more ?? 0) : 0)
    Object.assign(qte, meteorRain(count, phase))
  }
  combat.qte = qte
  return qte
}

/** La réponse de `pid` à l'épreuve `seq` de son combat : 'perfect' | 'good' | 'miss', ou le nombre de météores brisés à temps. */
export function answerQte(run, pid, seq, answer) {
  const qte = combatOf(run, pid)?.qte
  if (!qte || qte.done || qte.seq !== seq || !qte.for.includes(pid) || qte.answers[pid] !== undefined) {
    return { ok: false }
  }
  if (qte.kind === 'arrows') qte.answers[pid] = clamp(Math.floor(Number(answer) || 0), 0, qte.arrows.length)
  else qte.answers[pid] = answer === 'perfect' || answer === 'good' ? answer : 'miss'
  return { ok: true, answer: qte.answers[pid] }
}

/** L'ennemi paie une compétence (points d'action, mana, délai) sans qu'elle touche personne. */
function payEnemySkill(battle, skill) {
  battle.enemyAp = Math.max(0, battle.enemyAp - (skill.apCost ?? 0))
  battle.enemyMana = clamp((battle.enemyMana ?? battle.enemyStats.maxMana) - skillManaCostFor('enemy', skill), 0, battle.enemyStats.maxMana)
  battle.enemyCooldowns[skill.id] = skillCooldownFor('enemy', skill)
}

/**
 * Une attaque annoncée qui se joue aux réflexes part enfin : chacun encaisse selon sa réponse à
 * l'épreuve (voir QTE_RULES). Au bon moment : l'attaque perd de sa force sur sa victime. Pluie de
 * météores : elle tombe sur tous ceux qui tiennent debout, un coup par météore qu'on n'a pas brisé à temps.
 */
function releaseWithReflexes(run, victim, battle, skill) {
  const qte = battle.qte?.skillId === skill.id && battle.qte.turn === battle.turn ? battle.qte : null
  const answers = qte?.answers ?? {}
  // l'attaque part : l'épreuve est close, les réponses qui arriveraient encore ne comptent plus
  if (qte) qte.done = true
  if (skill.qte.kind !== 'arrows') {
    const factor = QTE_RULES.timing[answers[victim] ?? 'miss'] ?? 1
    if (factor < 1) appendLog(run, victim, answers[victim] === 'perfect' ? 'Au bon moment : tu pares presque tout.' : 'Tu amortis le coup.')
    applySkill(run, victim, 'enemy', factor === 1 ? skill : { ...skill, power: (skill.power ?? 1) * factor, ...(skill.impactPower != null ? { impactPower: skill.impactPower * factor } : {}) })
    return
  }
  const count = qte?.arrows?.length ?? skill.qte.count ?? 4
  const group = isGroupCombat(battle)
  payEnemySkill(battle, skill)
  for (const pid of group ? standingMembers(battle) : [victim]) {
    if (!run.combats.includes(battle) || battle.actor !== 'enemy') return
    if (isDownInCombat(run, pid)) continue
    const dodged = clamp(Math.floor(Number(answers[pid]) || 0), 0, count)
    if (group) bringMemberForward(battle, pid)
    if (dodged >= count) {
      appendLog(run, pid, `${skill.name} : tu esquives les ${count} météores.`)
      continue
    }
    appendLog(run, pid, `${skill.name} : ${count - dodged} météore${count - dodged > 1 ? 's' : ''} sur ${count} te touche${count - dodged > 1 ? 'nt' : ''}.`)
    applySkill(run, pid, 'enemy', { ...skill, power: (skill.power ?? 1) * (count - dodged), apCost: 0, manaCost: 0 })
  }
  // la victime du boss reprend sa place au premier plan pour la suite de son tour
  if (group && run.combats.includes(battle) && battle.participants.includes(victim) && !isDownInCombat(run, victim)) bringMemberForward(battle, victim)
}

export function runEnemyTurn(run, pid) {
  const battle = combatOf(run, pid)
  if (!battle || battle.actor !== 'enemy') {
    return
  }
  if (isGroupCombat(battle)) {
    runEnemyPhase(run, battle)
    return
  }
  enemyActs(run, pid, battle)
  if (combatOf(run, pid)?.actor === 'enemy') {
    endTurn(run, pid)
  }
}

// Une seule ligne du fil et une seule dépense pour tout le groupe.
// Les esquives, protections et chutes restent individuelles.
function releaseArea(run, victim, battle, skill, charge) {
  const members = isGroupCombat(battle) ? standingMembers(battle) : [victim]
  const actor = battle.enemyRefId
  const targets = []
  observeCombatAction(run, victim, 'enemy', 'skill', skill.name, impact => {
    payEnemySkill(battle, skill)
    const hp = battle.enemyHp
    for (const pid of members) {
      if (!run.combats.includes(battle) || battle.actor !== 'enemy' || battle.enemyRefId !== actor) break
      if (isDownInCombat(run, pid) || !battle.participants.includes(pid)) continue
      bringMemberForward(battle, pid)
      const me = playerOf(run, pid)
      const { safe } = trialResult(charge, pid, hp, me.mana, derivedStats(run, pid).maxMana, battle.playerAp)
      targets.push(pid)
      appendLog(run, pid, safe ? 'Riposte réussie ! La vague perd 80 % de sa puissance.' : 'La vague te frappe de plein fouet.')
      // Garde le calcul habituel (armure, parade, boucliers, renvoi et mort).
      applySkillNow(run, pid, 'enemy', { ...skill, prepaid: true, power: skill.power * (safe ? 0.2 : 1) }, impact)
    }
    if (run.combats.includes(battle) && battle.participants.includes(victim) && !isDownInCombat(run, victim)) bringMemberForward(battle, victim)
  }, targets)
}

function recordReply(battle, pid, action, cost = 0, mana) {
  for (const foe of [battle, ...(battle.reinforcements ?? [])]) {
    const replies = foe.enemyCharge?.replies
    if (!Array.isArray(replies)) continue
    let reply = replies.find(entry => entry.pid === pid)
    if (!reply) {
      reply = { pid, actions: [], spent: 0 }
      replies.push(reply)
    }
    if (action) {
      // Le décor dépense des PA (les fils de soie), mais ne compte ni comme attaque ni comme sort.
      if (action !== 'scenery') reply.actions.push(action)
      reply.spent += cost
    } else {
      reply.left = battle.playerAp
      reply.mana = mana
    }
  }
}

/**
 * L'ennemi au premier plan agit contre le joueur `victim` (au premier plan lui aussi). À plusieurs,
 * il peut changer de victime entre deux actions (voir retargetEnemy), y compris quand la sienne tombe.
 */
function enemyActs(run, victim, battle) {
  let pid = victim
  const bossTemplate = currentEnemyTemplate(run, pid)
  if (battle.enemyCharge && battle.enemyAp <= 0) {
    battle.enemyCharge = null
    appendLog(run, pid, `${battle.enemyName} est interrompu : son attaque chargée échoue !`)
  }

  assistAlly(run, pid, battle)
  let safety = 10
  let acted = false
  while (combatOf(run, pid)?.actor === 'enemy' && safety > 0) {
    safety -= 1
    if (acted) {
      // il lui reste de quoi agir : parfois, il s'en prend à quelqu'un d'autre
      pid = retargetEnemy(run, pid, battle)
    }
    if (isDownInCombat(run, pid)) {
      break
    }
    const action = bossTemplate?.pattern ? patternEnemyAction(run, pid, bossTemplate) : { skill: bestEnemySkill(run, pid) }
    const skill = action.skill
    if (skill?.telegraph && !action.charged) {
      battle.enemyCharge = { skillId: skill.id, mult: skill.telegraph.chargeMult ?? 1.5, text: skill.telegraph.text }
      if (skill.area) {
        const charge = battle.enemyCharge
        charge.replies = []
        if (skill.id === 'archon_crust') charge.breakAt = Math.max(0, battle.enemyHp - Math.ceil(battle.enemyStats.maxHp * 0.04))
        if (skill.id === 'silk_nest') charge.threads = 3 * (isGroupCombat(battle) ? standingMembers(battle).length : 1)
      }
      appendLog(run, pid, `${battle.enemyName} : ${skill.telegraph.text} (attaque puissante au prochain tour — étourdissez-le ou tenez-vous prêt !)`)
      battle.enemyAp = 0
      break
    }
    if (skill) {
      if (action.charged && skill.area) {
        releaseArea(run, pid, battle, skill, action.charge)
        break
      }
      if (action.charged && skill.qte) releaseWithReflexes(run, pid, battle, skill)
      else applySkill(run, pid, 'enemy', skill)
      if (!combatOf(run, pid) || combatOf(run, pid).actor !== 'enemy') {
        break
      }
      if (battle.enemyAp <= 1) {
        break
      }
      acted = true
      continue
    }

    if (enemyCanNormalAttack(run, pid)) {
      normalAttackResult(run, pid, 'enemy')
      if (!combatOf(run, pid) || combatOf(run, pid).actor !== 'enemy') {
        break
      }
      if (battle.enemyAp <= 1) {
        break
      }
      acted = true
      continue
    }

    const moved = enemyMove(run)
    if (!moved) {
      break
    }
  }
}

export function endPlayerTurn(run, pid) {
  const me = playerOf(run, pid)
  if (!combatOf(run, pid) || combatOf(run, pid).actor !== 'player') {
    return
  }
  if (groupTurnBlock(run, pid)) {
    return
  }
  const stats = derivedStats(run, pid)
  if (stats.lifeRegenFlat > 0) {
    observeCombatAction(run, pid, 'tick', 'tick', 'Régénération', () => {
      const before = me.hp
      const regenAmount = Math.floor(stats.lifeRegenFlat * (1 + (stats.healingDonePercent ?? 0)))
      me.hp = clamp(me.hp + regenAmount, 0, stats.maxHp)
      const gained = me.hp - before
      if (gained > 0) {
        appendLog(run, pid, `Régénération: +${gained} PV.`)
      }
    })
  }
  endTurn(run, pid)
}

/**
 * La chance de fuir de `pid`, face à l'ennemi qu'il vise. Simple lecture : l'écran la demande à chaque
 * affichage, y compris sur la copie d'un invité — elle ne doit donc rien changer au combat (faire
 * passer le joueur au premier plan y mélangeait les points d'action reçus ensuite de l'hôte).
 */
export function getFleeChance(run, pid) {
  const battle = combatViewOf(run, pid)
  if (!battle) {
    return 0
  }
  const stats = derivedStats(run, pid)
  const speedDelta = stats.speed - battle.enemyStats.speed
  const bossPenalty = battle.enemyIsBoss ? 0.22 : 0
  const raw = 0.42 + speedDelta * 0.028 - (battle.enemyFleeResist ?? 0.2) - bossPenalty
  return clamp(raw, 0.05, 0.9)
}

export function fleeCombat(run, pid) {
  const blocked = groupTurnBlock(run, pid)
  if (blocked) {
    return blocked
  }
  const battle = combatOf(run, pid)
  if (!battle || battle.actor !== 'player') {
    return { ok: false, reason: 'Impossible de fuir maintenant.' }
  }
  if (battle.playerAp < 2) {
    return { ok: false, reason: 'Il faut 2 PA pour tenter de fuir.' }
  }

  const fleeChance = getFleeChance(run, pid)
  battle.playerAp -= 2

  if (chance(fleeChance)) {
    if (isGroupCombat(battle)) {
      // en groupe, on fuit seul : les autres continuent, les monstres restent
      leaveCombat(run, pid, battle, { fled: true })
    } else {
      persistBattleEnemy(run, pid)
      closeCombat(run, pid, { fled: true })
    }
    appendLog(run, pid, `Fuite reussie (${Math.round(fleeChance * 100)}%).`)
    return { ok: true, success: true, fleeChance }
  }

  appendLog(run, pid, `Fuite echouee (${Math.round(fleeChance * 100)}%).`)
  if (battle.playerAp <= 0) {
    endTurn(run, pid)
  }
  return { ok: true, success: false, fleeChance }
}

function pushPreparedBuff(run, pid, effect) {
  const me = playerOf(run, pid)
  me.preparedBuffs ??= []
  me.preparedBuffs.push({
    type: effect.type ?? 'buff',
    stat: effect.stat,
    value: effect.value,
    turns: effect.turns,
  })
}

function applyBuffConsumable(run, pid, effect, textInCombat, textPrepared) {
  if (combatOf(run, pid)) {
    combatOf(run, pid).playerEffects.push({ ...effect, id: uid('consumable') })
    appendLog(run, pid, textInCombat)
  } else {
    pushPreparedBuff(run, pid, effect)
    appendLog(run, pid, textPrepared)
  }
}

function consumableUsageBlockReason(run, pid, effect, item = null) {
  const me = playerOf(run, pid)
  const stats = derivedStats(run, pid)
  if (combatOf(run, pid) && combatOf(run, pid).actor === 'player' && combatOf(run, pid).playerAp < 2) {
    return 'Il faut 2 PA pour utiliser un consommable.'
  }
  if (effect === 'ration') {
    const stale = rationBlock(run, pid, item)
    if (stale) return stale
  }

  // terre maudite : hors combat, aucun soin ne prend (au campement, si)
  if (!combatOf(run, pid) && me.phase !== 'hub' && ['heal_50', 'heal_80', 'heal_45_mana_35', 'campfire', 'ration'].includes(effect) && floorHas(currentMapState(run, pid), 'cursed')) {
    return 'Terre maudite : aucun soin ne prend ici hors combat.'
  }
  if ((effect === 'heal_50' || effect === 'heal_80') && me.hp >= stats.maxHp) {
    return 'PV déjà au maximum.'
  }
  if (effect === 'mana_60' && me.mana >= stats.maxMana) {
    return 'Mana déjà au maximum.'
  }
  if ((effect === 'heal_45_mana_35' || effect === 'ration') && me.hp >= stats.maxHp && me.mana >= stats.maxMana) {
    return 'PV et mana déjà au maximum.'
  }
  if (effect === 'campfire') {
    if (combatOf(run, pid)) return 'Le feu de camp ne peut être utilisé qu\'en dehors du combat.'
    if (me.hp >= stats.maxHp && me.mana >= stats.maxMana) return 'PV et mana déjà au maximum.'
  }

  return ''
}

function healAmountForPotion(effect, itemRarity) {
  if (effect !== 'heal_50' && effect !== 'heal_80') return 0
  return itemRarity === 'common' ? 50 : 80
}

function applyConsumable(run, pid, effect, itemRarity = null) {
  const me = playerOf(run, pid)
  const stats = derivedStats(run, pid)
  if (effect === 'heal_50' || effect === 'heal_80') {
    const amount = healAmountForPotion(effect, itemRarity)
    me.hp = clamp(me.hp + amount, 0, stats.maxHp)
    appendLog(run, pid, `Potion utilisée: +${amount} PV.`)
    return true
  }
  if (effect === 'mana_60') {
    me.mana = clamp(me.mana + 60, 0, stats.maxMana)
    appendLog(run, pid, 'Elixir utilise: +60 mana.')
    return true
  }
  if (effect === 'heal_45_mana_35') {
    me.hp = clamp(me.hp + 45, 0, stats.maxHp)
    me.mana = clamp(me.mana + 35, 0, stats.maxMana)
    appendLog(run, pid, 'Kit de recuperation: +45 PV, +35 mana.')
    return true
  }
  if (effect === 'ration') {
    const hp = Math.round(stats.maxHp * RATIONS.hp)
    const mana = Math.round(stats.maxMana * RATIONS.mana)
    me.hp = clamp(me.hp + hp, 0, stats.maxHp)
    me.mana = clamp(me.mana + mana, 0, stats.maxMana)
    appendLog(run, pid, `Ration de route : +${hp} PV, +${mana} mana.`)
    return true
  }
  if (effect === 'buff_resistance') {
    applyBuffConsumable(
      run, pid,
      { type: 'buff', stat: 'defensePercent', value: 0.24, turns: 3 },
      'Tonique de resistance: defense renforcee pour 3 tours.',
      'Tonique de resistance prepare pour le prochain combat.',
    )
    return true
  }
  if (effect === 'buff_damage') {
    applyBuffConsumable(
      run, pid,
      { type: 'buff', stat: 'attackPercent', value: 0.24, turns: 3 },
      'Fiole de furie: degats augmentes pour 3 tours.',
      'Fiole de furie preparee pour le prochain combat.',
    )
    return true
  }
  if (effect === 'buff_crit') {
    if (combatOf(run, pid)) {
      combatOf(run, pid).playerEffects.push({ id: uid('consumable'), type: 'buff', stat: 'critChance', value: 0.12, turns: 3 })
      combatOf(run, pid).playerEffects.push({ id: uid('consumable'), type: 'buff', stat: 'critDamage', value: 0.15, turns: 3 })
      appendLog(run, pid, 'Huile de focus: critique renforce pour 3 tours.')
    } else {
      pushPreparedBuff(run, pid, { type: 'buff', stat: 'critChance', value: 0.12, turns: 3 })
      pushPreparedBuff(run, pid, { type: 'buff', stat: 'critDamage', value: 0.15, turns: 3 })
      appendLog(run, pid, 'Huile de focus preparee pour le prochain combat.')
    }
    return true
  }
  if (effect === 'cleanse_and_guard') {
    if (combatOf(run, pid)) {
      combatOf(run, pid).playerEffects = combatOf(run, pid).playerEffects.filter((entry) => entry.type !== 'dot' && entry.type !== 'debuff')
      combatOf(run, pid).playerEffects.push({ id: uid('consumable'), type: 'shield', value: 42, turns: 2 })
      appendLog(run, pid, 'Orbe de clarte: debuffs retires et bouclier obtenu.')
    } else {
      pushPreparedBuff(run, pid, { type: 'shield', value: 42, turns: 2 })
      appendLog(run, pid, 'Orbe de clarte prepare: bouclier au prochain combat.')
    }
    return true
  }
  if (effect === 'vision_boost' || effect === 'torch') {
    me.visionBoostSteps = (me.visionBoostSteps ?? 0) + 14
    appendLog(run, pid, `Torche allumée : ${torchStepsLeft(run, pid)} pas de lumière${floorHas(currentMapState(run, pid), 'night') ? ' (la nuit, elle brûle deux fois plus vite)' : ''}.`)
    return true
  }
  if (effect === 'campfire') {
    if (combatOf(run, pid)) return false
    const stats = derivedStats(run, pid)
    me.hp = stats.maxHp
    me.mana = stats.maxMana
    appendLog(run, pid, 'Feu de camp : PV et mana entièrement restaurés.')
    return true
  }
  return false
}

export function useConsumable(run, pid, itemId) {
  const me = playerOf(run, pid)
  const item = me.inventory.find((entry) => entry.id === itemId && entry.kind === 'consumable')
  if (!item) {
    return { ok: false, reason: 'Consommable introuvable.' }
  }

  if (combatOf(run, pid) && combatOf(run, pid).actor !== 'player') {
    return { ok: false, reason: 'Attends ton tour.' }
  }
  const groupBlock = groupTurnBlock(run, pid)
  if (groupBlock) {
    return groupBlock
  }

  const blockReason = consumableUsageBlockReason(run, pid, item.effect, item)
  if (blockReason) {
    return { ok: false, reason: blockReason }
  }

  if (!observeCombatAction(run, pid, 'player', 'item', item.name, () => applyConsumable(run, pid, item.effect, item.rarity))) {
    return { ok: false, reason: 'Effet non gere.' }
  }

  item.quantity -= 1
  if (item.quantity <= 0) {
    removeInventoryItem(run, pid, item.id)
  }

  if (combatOf(run, pid) && combatOf(run, pid).actor === 'player') {
    combatOf(run, pid).playerAp = Math.max(0, combatOf(run, pid).playerAp - 2)
  }

  return { ok: true }
}

/*
 * Les rations de route (voir RATIONS, data/economy.js). Seul l'archer les prépare : c'est son sort de
 * terrain (useFieldSkill), qui donne d'un coup celles de l'étage, sans rien coûter. Chacune retient son
 * étage (`floorMapId`) et ne se mange que là. `player.rationsMade` : { carte: nombre } — ce qu'il a déjà
 * préparé sur chaque carte (RATIONS.perFloor au plus ; le compte ne repart jamais : revenir sur un étage
 * après une zone secrète ou le campement n'en redonne pas). Elles se donnent comme tout objet du sac, et
 * disparaissent à l'arrivée sur une autre carte (arriveOnFloor) ou au campement, l'étage fini (enterHub).
 */

/** Pourquoi `pid` ne peut pas manger la ration `item` là où il est — '' s'il le peut. */
export function rationBlock(run, pid, item) {
  const me = playerOf(run, pid)
  if (!item || item.effect !== 'ration') return ''
  if (me.phase === 'hub') return 'Une ration ne se mange que sur l’étage où elle a été préparée.'
  if (item.floorMapId !== me.mapId) return 'Cette ration a été préparée sur un autre étage.'
  return ''
}

/** Combien de rations `me` peut encore préparer sur l'étage où il est. */
function rationsLeftHere(me) {
  return Math.max(0, RATIONS.perFloor - (me.rationsMade?.[me.mapId] ?? 0))
}

/**
 * L'archer `pid` prépare les rations de l'étage où il est : toutes celles qui lui restent, d'un coup, sans
 * rien dépenser (voir useFieldSkill, qui a déjà vérifié qu'il le peut). Rend { made, item } — la pile du sac.
 */
function cookRations(run, pid) {
  const me = playerOf(run, pid)
  const made = rationsLeftHere(me)
  me.rationsMade = { ...(me.rationsMade ?? {}), [me.mapId]: RATIONS.perFloor }
  addInventoryItem(run, pid, {
    id: uid('ration'),
    kind: 'consumable',
    name: RATIONS.name,
    effect: 'ration',
    rarity: 'common',
    quantity: made,
    value: RATIONS.value,
    icon: RATIONS.icon,
    floorMapId: me.mapId,
  })
  const item = me.inventory.find((entry) => entry.effect === 'ration' && entry.floorMapId === me.mapId)
  appendLog(run, pid, made > 1 ? `Tu prépares ${made} rations de route pour cet étage.` : 'Tu prépares une ration de route pour cet étage.')
  return { made, item }
}

export function buyConsumable(run, pid, shopId) {
  const me = playerOf(run, pid)
  const entry = CONSUMABLES_SHOP.find((shop) => shop.id === shopId)
  if (!entry) {
    return { ok: false, reason: 'Objet boutique inconnu.' }
  }
  const currentStock = run.world.shopStock?.[entry.id]
  if ((entry.stock ?? 0) > 0 && (currentStock ?? 0) <= 0) {
    return { ok: false, reason: 'Stock epuise.' }
  }
  if (me.gold < entry.price) {
    return { ok: false, reason: 'Or insuffisant.' }
  }
  if (entry.groupOnly && !isGroupCampaign(run)) {
    return { ok: false, reason: 'Cet objet ne sert qu’à plusieurs.' }
  }
  me.gold -= entry.price
  if ((entry.stock ?? 0) > 0) {
    run.world.shopStock[entry.id] = Math.max(0, (run.world.shopStock[entry.id] ?? entry.stock) - 1)
  }
  if (entry.material) {
    addMaterial(run, pid, entry.material, 1)
    appendLog(run, pid, `${entry.name} achetée pour ${entry.price} or.`)
    return { ok: true, remainingStock: run.world.shopStock?.[entry.id] ?? null }
  }
  const isHealPotion = entry.effect === 'heal_80'
  addInventoryItem(run, pid, {
    id: uid('consumable'),
    kind: 'consumable',
    name: entry.name,
    effect: isHealPotion ? 'heal_50' : entry.effect,
    quantity: 1,
    rarity: 'common',
    value: entry.price,
    description: entry.description ?? '',
    icon: '/assets/Weapons/Hands/Hands.png',
  })
  const stockText =
    (entry.stock ?? 0) > 0 ? ` Stock restant: ${run.world.shopStock[entry.id] ?? 0}.` : ''
  appendLog(run, pid, `${entry.name} achete pour ${entry.price} or.${stockText}`)
  return { ok: true, remainingStock: run.world.shopStock?.[entry.id] ?? null }
}

function recycleMaterialEntriesForItem(item) {
  const rarity = item?.rarity ?? 'common'
  const rule = RECYCLE_RULES_BY_RARITY[rarity] ?? RECYCLE_RULES_BY_RARITY.common
  const slotMaterials = RECYCLE_MATERIALS_BY_SLOT[item?.slot] ?? RECYCLE_MATERIALS_BY_SLOT.weapon
  const optimizationMult = itemOptimizationMultiplier(item)
  const gained = []
  const addGained = (material, quantity) => {
    if (!material || quantity <= 0) return
    const existing = gained.find((entry) => entry.material === material)
    if (existing) existing.quantity += quantity
    else gained.push({ material, quantity })
  }

  addGained(slotMaterials.primary, Math.max(1, Math.round(randomInt(rule.min, rule.max) * optimizationMult)))
  if (chance(rule.secondaryChance)) {
    addGained(slotMaterials.secondary, Math.max(1, Math.round(randomInt(1, Math.max(1, Math.ceil(rule.max / 2))) * optimizationMult)))
  }
  if (chance(rule.bossShardChance)) {
    addGained('boss_shard', randomInt(1, rule.bossShardMax ?? 1))
  }
  return gained
}

export function recycleItem(run, pid, itemId) {
  const me = playerOf(run, pid)
  const item = me.inventory.find((entry) => entry.id === itemId)
  if (!item) {
    return { ok: false, reason: 'Objet introuvable.' }
  }
  if (item.kind !== 'equipment') {
    return { ok: false, reason: 'Seuls les equipements peuvent etre recycles.' }
  }

  // (on ne tire d'un objet que des matériaux des régions que la campagne a déjà atteintes)
  const far = farthestMapIndex(run)
  const gained = []
  for (const entry of recycleMaterialEntriesForItem(item)) {
    const material = materialFoundAt(entry.material, far)
    const known = gained.find((other) => other.material === material)
    if (known) known.quantity += entry.quantity
    else gained.push({ material, quantity: entry.quantity })
  }
  for (const entry of gained) {
    addMaterial(run, pid, entry.material, entry.quantity)
  }
  removeInventoryItem(run, pid, item.id)

  const materialLine = gained.length
    ? gained.map((entry) => `${entry.quantity} ${MATERIAL_LABELS[entry.material] ?? entry.material}`).join(', ')
    : 'aucun materiau'
  appendLog(run, pid, `${item.name} recycle: ${materialLine}.`)
  return { ok: true, gained }
}

export function sellItem(run, pid, itemId) {
  const me = playerOf(run, pid)
  const item = me.inventory.find((entry) => entry.id === itemId)
  if (!item) {
    return { ok: false, reason: 'Objet introuvable.' }
  }

  const value = sellValueForItem(item)
  me.gold += value
  removeInventoryItem(run, pid, item.id)
  appendLog(run, pid, `${item.name} vendu pour ${value} or.`)
  return { ok: true }
}

/**
 * `pid` peut-il vendre à un marchand ? Devant celui de la carte, ou devant un marchand de passage.
 * Le marchand de passage ne tient pas en place : une fois son étal ouvert (son stock est tiré), il
 * rachète où qu'il ait erré sur la carte, comme il vend (`buyWanderingItem` ne demande pas non plus
 * d'être à côté de lui). Sans cela, l'étal resté ouvert refuserait la vente dès qu'il a fait un pas.
 */
function atMerchant(run, pid) {
  if (playerOf(run, pid).phase === 'hub') return false
  return (currentMapState(run, pid).npcs ?? []).some((npc) => {
    if (npc.role === 'merchant') return withinReach(run, pid, npc)
    if (npc.role === 'wandering_merchant') return withinReach(run, pid, npc) || Boolean(npc.stock)
    return false
  })
}

/**
 * `pid` vend `quantity` unités du matériau `material` : au campement, ou au marchand devant lequel il
 * se tient. Seuls les matériaux qui ont un prix se vendent (MATERIAL_PRICES) : les gemmes.
 * Rend { ok, material, quantity, gold }.
 */
export function sellMaterial(run, pid, material, quantity = 1) {
  const me = playerOf(run, pid)
  const price = Object.hasOwn(MATERIAL_PRICES, material) ? MATERIAL_PRICES[material] : 0
  if (!price) {
    return { ok: false, reason: 'Cela ne se vend pas.' }
  }
  if (me.phase !== 'hub' && !atMerchant(run, pid)) {
    return { ok: false, reason: 'Cela se vend au campement, ou chez un marchand.' }
  }
  const owned = me.materials[material] ?? 0
  const count = Number.isInteger(quantity) && quantity > 0 ? Math.min(quantity, owned) : 0
  if (count < 1) {
    return { ok: false, reason: `Tu n’as rien à vendre : ${MATERIAL_LABELS[material]}.` }
  }
  me.materials[material] = owned - count
  me.gold += price * count
  appendLog(run, pid, `${count} ${MATERIAL_LABELS[material]} vendu${count > 1 ? 's' : ''} pour ${price * count} or.`)
  return { ok: true, material, quantity: count, gold: price * count }
}

export function sellValueForItem(item) {
  const rarity = item?.rarity ?? 'common'
  const rarityMult = SELL_RARITY_MULTIPLIER[rarity] ?? 1
  const optimizationMult = itemOptimizationMultiplier(item)
  return Math.max(1, Math.floor((item?.value ?? 12) * SELL_PRICE_FACTOR * rarityMult * optimizationMult))
}

/** Une recette d'arme « de classe » : elle donne une arme d'un type que manie celui qui forge. */
const isClassWeaponRecipe = (recipe) => recipe?.result?.slot === 'weapon' && recipe.result.weaponType === 'class'

/** La recette d'arme de classe `recipe`, pour le type d'arme `weaponType` : son nom, son identifiant propre. */
function classWeaponRecipe(recipe, weaponType) {
  const { name, id: gearId, icon } = forgedGear(weaponType, recipe.rarity)
  return {
    ...recipe,
    id: `${recipe.id}:${weaponType}`,
    name,
    description: `${WEAPON_TYPES[weaponType].label} de ta classe. ${recipe.description.replace(/^Une arme de ta classe, /, '').replace(/^./, (letter) => letter.toUpperCase())}`,
    result: { ...recipe.result, baseName: name, weaponType, gearId, icon },
  }
}

/**
 * Les recettes telles que la classe `classId` les voit : les mêmes pour toutes, sauf les armes, qui
 * deviennent une recette par type d'arme que la classe manie (« Épée runique » et « Hache runique »
 * pour le guerrier, « Arc runique » pour l'archer). Chaque classe a donc les mêmes paliers au même prix.
 */
export function recipesFor(classId) {
  const types = CLASS_WEAPON_TYPES[classId] ?? []
  return RECIPES.flatMap((recipe) => (isClassWeaponRecipe(recipe) ? types.map((type) => classWeaponRecipe(recipe, type)) : [recipe]))
}

/** La recette d'identifiant `recipeId` (« recette » ou « recette:type d'arme »), ou null. */
export function findRecipe(recipeId) {
  const [baseId, weaponType] = String(recipeId ?? '').split(':')
  const recipe = RECIPES.find((entry) => entry.id === baseId) ?? null
  if (!recipe) {
    return null
  }
  if (!isClassWeaponRecipe(recipe)) {
    return weaponType === undefined ? recipe : null
  }
  return weaponType !== undefined && Object.hasOwn(WEAPON_TYPES, weaponType) ? classWeaponRecipe(recipe, weaponType) : null
}

function recipeById(recipeId) {
  return findRecipe(recipeId)
}

/** Ce que coûte une recette : exactement ce que dit sa fiche (data/economy.js). */
function effectiveRecipeMaterials(recipe) {
  return recipe ? { ...recipe.materials } : {}
}

export function recipeMaterialRequirements(recipeId) {
  const recipe = recipeById(recipeId)
  if (!recipe) {
    return null
  }
  return effectiveRecipeMaterials(recipe)
}

export function canCraft(run, pid, recipeId) {
  const me = playerOf(run, pid)
  const recipe = recipeById(recipeId)
  if (!recipe) {
    return false
  }
  const materials = effectiveRecipeMaterials(recipe)
  return Object.entries(materials).every(([material, qty]) => (me.materials[material] ?? 0) >= qty)
}

/** `pid` se tient-il à une forge runique (sur sa carte, à portée de main) ? */
export function atRunicForge(run, pid) {
  const me = playerOf(run, pid)
  if (me.phase === 'hub') {
    return false
  }
  return (currentMapState(run, pid).npcs ?? []).some((npc) => npc.role === 'runic_forge' && withinReach(run, pid, npc))
}

/**
 * Ce qui manque à `pid` pour faire la recette `recipeId` là où il est : { building, level, reason },
 * ou null s'il peut (matériaux à part). Une recette s'apprend dans un bâtiment du campement, à un
 * niveau (`recipe.camp`) :
 *   - elle se fait au campement, dans ce bâtiment à ce niveau — et nulle part ailleurs : il n'y a
 *     plus de forgeron sur les cartes (décision de l'utilisateur, 2026-12-10) ;
 *   - une recette runique ne se forge qu'à une forge runique, sans bâtiment ; l'éclat de stabilité
 *     (`recipe.runic`) s'y forge aussi.
 */
export function recipeLockOf(run, pid, recipeId) {
  const recipe = recipeById(recipeId)
  if (!recipe) return null
  const runic = atRunicForge(run, pid)
  if (recipe.category === 'runic') {
    return runic ? null : { building: null, level: 0, reason: 'Cette recette ne se forge qu’à une forge runique.' }
  }
  if (!recipe.camp || (recipe.runic && runic)) return null
  const { building, level = 1 } = recipe.camp
  if (playerOf(run, pid).phase !== 'hub') {
    return { building, level, reason: `Cela se fabrique au campement : ${BUILDINGS[building].name.toLowerCase()}.` }
  }
  const reason = buildingRefusal(run, building, level)
  return reason ? { building, level, reason } : null
}

export function craftItem(run, pid, recipeId, options = {}) {
  const me = playerOf(run, pid)
  const recipe = recipeById(recipeId)
  if (!recipe) {
    return { ok: false, reason: 'Recette inconnue.' }
  }
  const lock = recipeLockOf(run, pid, recipeId)
  if (lock) {
    return { ok: false, reason: lock.reason }
  }
  // (un bâtiment monté en niveau sort plusieurs pièces d'une même fabrication, au campement)
  const atCamp = Boolean(recipe.camp) && me.phase === 'hub'
  const batch = atCamp ? campBatchOf(run, recipe.camp.building) : 1
  // on ne forge que les armes de sa classe : c'est ce qui rend les recettes équitables
  if (recipe.result.slot === 'weapon' && !canWield(me.classId, { kind: 'equipment', slot: 'weapon', weaponType: recipe.result.weaponType })) {
    return { ok: false, reason: 'Cette arme n’est pas de ta classe.' }
  }
  if (!canCraft(run, pid, recipeId)) {
    return { ok: false, reason: 'Materiaux insuffisants.' }
  }

  const effectiveMaterials = effectiveRecipeMaterials(recipe)
  for (const [material, qty] of Object.entries(effectiveMaterials)) {
    me.materials[material] -= qty
  }
  let craftedItem = null

  if (recipe.result.kind === 'material') {
    addMaterial(run, pid, recipe.result.material, (recipe.result.quantity ?? 1) * batch)
  } else if (recipe.result.kind === 'consumable') {
    addInventoryItem(run, pid, {
      id: uid('consumable'),
      kind: 'consumable',
      name: recipe.result.name,
      effect: recipe.result.effect,
      quantity: (recipe.result.quantity ?? 1) * batch,
      rarity: recipe.rarity,
      value: 30,
      icon: recipe.result.icon ?? '/assets/Icons/potion.png',
    })
  } else {
    const rarityData = RARITIES[recipe.result.rarity]
    // Le craft est délibéré : il exclut la "piètre qualité" pour rester strictement
    // meilleur qu'un objet trouvé au hasard, à rareté égale.
    const quality = options.quality ?? rollEquipmentQuality([
      { value: 'good', weight: 70 },
      { value: 'perfect', weight: 30 },
    ])
    const primaryStats = rollEquipmentPrimaryStats(recipe.result.slot, recipe.result.rarity, quality)
    const item = {
      id: uid('equipment'),
      kind: 'equipment',
      slot: recipe.result.slot,
      gearId: recipe.result.gearId,
      name: recipe.result.baseName,
      rarity: recipe.result.rarity,
      quality,
      attack: primaryStats.attack,
      defense: primaryStats.defense,
      value: Math.floor(recipe.result.value * rarityData.valueMultiplier),
      icon: recipe.result.icon,
    }

    if (recipe.result.slot === 'weapon') {
      item.weaponType = recipe.result.weaponType
    }

    item.sockets = new Array(SOCKET_CAP_BY_RARITY[recipe.result.rarity] ?? 0).fill(null)

    craftedItem = applyRandomBonusesToItem(run, pid, item)
    addInventoryItem(run, pid, craftedItem)
    if (quality === 'perfect') {
      me.quests.perfectForges = (me.quests.perfectForges ?? 0) + 1
    }
  }

  appendLog(run, pid, `Artisanat: ${recipe.name} forge.`)
  return { ok: true, recipe, item: craftedItem }
}

export function healAtNpc(run, pid) {
  const me = playerOf(run, pid)
  const price = 55
  const stats = derivedStats(run, pid)
  if (me.phase !== 'hub' && floorHas(currentMapState(run, pid), 'cursed')) {
    return { ok: false, reason: 'Terre maudite : aucun soin ne prend ici.' }
  }
  // (le soin rend la vie et le mana : il n'est inutile que si les deux sont pleins)
  if (me.hp >= stats.maxHp && (me.mana ?? 0) >= stats.maxMana) {
    return { ok: false, reason: "Tu n'as pas besoin de soins." }
  }
  if (me.gold < price) {
    return { ok: false, reason: 'Or insuffisant.' }
  }
  me.gold -= price
  syncVitals(run, pid, true)
  appendLog(run, pid, `Soin complet reçu pour ${price} or.`)
  return { ok: true }
}

function npcOnCurrentMap(run, pid, npcId) {
  return currentMapState(run, pid).npcs.find((entry) => entry.id === npcId) ?? null
}

function riddlePoolForNpc(npc) {
  if (!npc) {
    return []
  }
  if (npc.riddlePool?.length) {
    return npc.riddlePool
  }
  if (npc.riddle) {
    return [npc.riddle]
  }
  return []
}

function activeNpcRiddle(run, pid, npc) {
  return riddleOnMap(currentMapState(run, pid), npc)
}

function riddleOnMap(mapState, npc) {
  const pool = riddlePoolForNpc(npc)
  if (!pool.length) {
    return null
  }
  mapState.selectedRiddles ??= {}
  const selectedId = mapState.selectedRiddles[npc.id]
  let selected = pool.find((entry) => entry.id === selectedId) ?? null
  if (!selected) {
    selected = randomChoice(pool)
    if (!selected) {
      return null
    }
    mapState.selectedRiddles[npc.id] = selected.id
  }
  return selected
}

/**
 * Une énigme n'a qu'une tentative, pour tout le groupe : si un joueur se trompe, personne ne peut
 * retenter sa chance ; si un joueur trouve, elle est résolue pour tous (décidé par l'utilisateur le
 * 2026-12-07 — le défi aux dés, lui, reste par joueur). La clé « joueur/pnj:énigme » garde seulement
 * qui a répondu, réussi (`solvedRiddles`) ou raté (`failedRiddles`) ; avant le jeu à plusieurs elle
 * s'écrivait « pnj:énigme ».
 */
function riddleAttemptKey(pid, npcId, riddleId) {
  return `${pid}/${npcId}:${riddleId}`
}

/** Le joueur qui a répondu à cette énigme dans `list` (peu importe lequel), ou null. */
function riddleAnsweredBy(list, npcId, riddleId) {
  const suffix = `/${npcId}:${riddleId}`
  const key = (list ?? []).find((entry) => typeof entry === 'string' && entry.endsWith(suffix))
  return key ? key.slice(0, key.length - suffix.length) : null
}

/** Les anciennes clés « pnj:énigme » valaient pour tout le monde : une par personnage d'alors. */
function migrateRiddleKeys(list, playerIds) {
  const keys = []
  for (const key of Array.isArray(list) ? list : []) {
    if (typeof key !== 'string') continue
    for (const entry of key.includes('/') ? [key] : playerIds.map((pid) => `${pid}/${key}`)) {
      if (!keys.includes(entry)) keys.push(entry)
    }
  }
  return keys
}

/**
 * Tire dès maintenant l'énigme de chaque PNJ de la carte qui en propose plusieurs. À plusieurs, c'est
 * l'hôte qui tire : sans cela la copie d'un invité tirerait la sienne, différente, en l'affichant.
 */
function chooseRiddlesOnMap(run, mapId) {
  const mapState = ensureMapState(run, mapId)
  for (const npc of mapState.npcs ?? []) {
    riddleOnMap(mapState, npc)
  }
}

export function getNpcRiddle(run, pid, npcId) {
  const npc = npcOnCurrentMap(run, pid, npcId)
  const riddle = activeNpcRiddle(run, pid, npc)
  if (!riddle) {
    return null
  }
  const mapState = currentMapState(run, pid)
  // une seule tentative pour tout le groupe : ce qu'un joueur a fait vaut pour tous
  const solvedBy = riddleAnsweredBy(mapState.solvedRiddles, npc.id, riddle.id)
  const failedBy = riddleAnsweredBy(mapState.failedRiddles, npc.id, riddle.id)
  return {
    ...riddle,
    solved: Boolean(solvedBy),
    failed: Boolean(failedBy),
    locked: Boolean(solvedBy || failedBy),
    // qui a répondu, pour le dire aux autres
    answeredBy: solvedBy ?? failedBy ?? null,
  }
}

export function answerNpcRiddle(run, pid, npcId, optionId) {
  const me = playerOf(run, pid)
  const npc = npcOnCurrentMap(run, pid, npcId)
  const riddle = activeNpcRiddle(run, pid, npc)
  if (!riddle) {
    return { ok: false, reason: 'Aucune énigme pour ce PNJ.' }
  }

  const mapState = currentMapState(run, pid)
  const wasPortalRevealed = Boolean(mapState.secretPortalRevealed)
  const key = riddleAttemptKey(pid, npc.id, riddle.id)
  // une seule tentative, pour tout le groupe
  const solvedBy = riddleAnsweredBy(mapState.solvedRiddles, npc.id, riddle.id)
  if (solvedBy) {
    return { ok: false, reason: solvedBy === pid ? 'Enigme déjà resolue.' : `${run.players[solvedBy]?.name ?? 'Un allié'} a déjà résolu cette énigme.` }
  }
  const failedBy = riddleAnsweredBy(mapState.failedRiddles, npc.id, riddle.id)
  if (failedBy) {
    return {
      ok: false,
      reason: failedBy === pid ? 'Tentative déjà utilisee sur cette énigme.' : `${run.players[failedBy]?.name ?? 'Un allié'} s’est trompé : il n’y a pas de seconde chance.`,
    }
  }

  const correct = optionId === riddle.correctOptionId
  if (!correct) {
    mapState.failedRiddles.push(key)
    appendLog(run, pid, riddle.failText ?? 'Mauvaise reponse.')
    tellOthersHere(run, pid, `${me.name} s’est trompé à l’énigme de ${npc.name} : plus personne ne peut y répondre.`)
    return {
      ok: true,
      correct: false,
      text: riddle.failText ?? 'Mauvaise reponse.',
      portalOpened: false,
      mapId: me.mapId,
    }
  }

  mapState.solvedRiddles.push(key)
  const reward = riddle.reward ?? {}
  if (reward.gold) {
    me.gold += reward.gold
  }
  if (reward.materials) {
    for (const [material, qty] of Object.entries(reward.materials)) {
      addMaterial(run, pid, foundMaterial(run, pid, material), qty)
    }
  }
  if (reward.revealSecretPortal && mapState.secretPortal) {
    // Génère un donjon secret frais et recalibré sur le niveau de cette map, plutôt
    // que de renvoyer toujours vers la même destination fixe partagée par tout le jeu.
    mapState.secretPortal.targetMapId = generateProceduralSecretDungeon(run, pid)
    mapState.secretPortalRevealed = true
  }
  if (reward.revealHellPortal) {
    openHellPortal(run, pid, mapState, npc)
  }

  appendLog(run, pid, riddle.successText ?? 'Enigme resolue.')
  tellOthersHere(run, pid, `${me.name} a résolu l’énigme de ${npc.name}.`)
  return {
    ok: true,
    correct: true,
    text: riddle.successText ?? 'Enigme resolue.',
    portalOpened: !wasPortalRevealed && Boolean(mapState.secretPortalRevealed),
    ...(reward.revealHellPortal ? { hell: true } : {}),
    mapId: me.mapId,
  }
}

export function progressSummary(run, pid) {
  const me = playerOf(run, pid)
  const maps = Object.entries(run.world.maps).map(([mapId, state]) => ({
    mapId,
    bossDefeated: state.bossDefeated,
    bossesLeft: bossesAlive(state).length,
    remainingEnemies: state.enemies.filter((enemy) => enemy.alive).length,
    openedChests: state.chests.filter((chest) => chest.opened).length,
    totalChests: state.chests.length,
    solvedRiddles: state.solvedRiddles.length,
    secretPortalRevealed: state.secretPortalRevealed,
  }))
  const allItems = [...me.inventory, ...Object.values(me.equipment ?? {}).filter(Boolean)]

  return {
    maps,
    mythicCount: allItems.filter((item) => item.rarity === 'mythic').length,
    totalDeaths: me.deaths,
    difficulty: run.metadata.difficulty,
    classId: me.classId,
    level: me.level,
    availableRarities: RARITY_ORDER,
  }
}

/** Fait errer les marchands ambulants de la carte `mapId`, sans marcher sur un joueur. */
export function stepWanderingNpcs(run, mapId) {
  const mapState = ensureMapState(run, mapId)
  const map = currentMapById(mapId)
  const players = playersOnMap(run, mapId)
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]]

  for (const npc of mapState.npcs) {
    if (npc.role !== 'wandering_merchant') continue
    if (!chance(0.55)) continue
    const shuffled = [...dirs].sort(() => Math.random() - 0.5)
    for (const [dx, dy] of shuffled) {
      const nx = npc.x + dx
      const ny = npc.y + dy
      if (!mapIsWalkable(map, nx, ny, mapState.tiles)) continue
      if (players.some((player) => player.position.x === nx && player.position.y === ny)) continue
      if (mapState.enemies.some((e) => e.alive && e.x === nx && e.y === ny)) continue
      if (mapState.npcs.some((n) => n.id !== npc.id && n.x === nx && n.y === ny)) continue
      if (mapState.chests.some((c) => !c.opened && c.x === nx && c.y === ny)) continue
      if (gateHoldsCell(mapState, nx, ny)) continue
      npc.x = nx
      npc.y = ny
      break
    }
  }
}

// ─── Horloge du monde ─────────────────────────────────────────────────────────
//
// Tout ce qui avance tout seul — ennemis qui rôdent, marchands ambulants, tour de l'ennemi
// en combat — passe par tickWorld(run, millisecondes écoulées). Celui qui héberge la partie
// l'appelle à intervalles courts ; l'interface n'a plus de minuteur de jeu à elle, elle se
// contente d'animer les événements que tickWorld lui renvoie.
//
// L'heure du monde (run.clock.t) ne compte que le temps réellement joué. Elle repart de zéro
// à chaque chargement, avec tous les minuteurs.

/** Durées, en millisecondes, de ce qui avance tout seul dans le monde. */
export const WORLD_TIMING = Object.freeze({
  /** Sur chaque carte habitée, un ennemi tente un déplacement à ce rythme. */
  enemyMoveEvery: 3200,
  /** Durée d'un déplacement d'ennemi ; c'est à l'arrivée qu'il engage un joueur voisin. */
  enemyStep: 220,
  /** Les marchands ambulants font un pas à ce rythme. */
  npcMoveEvery: 1500,
  /** Temps laissé aux joueurs pour voir l'annonce d'un combat avant que l'ennemi puisse agir. */
  combatIntro: 2800,
  /** Délai entre le moment où la main passe à l'ennemi et son action. */
  enemyTurnDelay: 650,
  /** Le tour d'un compagnon : le temps de le voir prendre la main avant son coup, puis celui de le voir porter avant que la main passe. */
  summonTurnDelay: 650,
  summonTurnTail: 600,
  /** À plusieurs, temps laissé à chaque joueur pour jouer son tour : ensuite, il le passe d'office. */
  playerTurn: 45000,
  /** Un marchand ambulant repart ce temps après la dernière arrivée d'un joueur sur sa carte. */
  merchantStay: 5 * 60 * 1000,
  /** Un tic ne fait jamais avancer le monde de plus que ça (onglet endormi, appareil en veille). */
  maxTick: 1000,
})

function createClock() {
  return { t: 0, maps: {}, combats: {} }
}

function clockOf(run) {
  run.clock ??= createClock()
  return run.clock
}

function mapClockOf(run, mapId) {
  const clock = clockOf(run)
  clock.maps[mapId] ??= {
    enemyMoveAt: clock.t + WORLD_TIMING.enemyMoveEvery,
    npcMoveAt: clock.t + WORLD_TIMING.npcMoveEvery,
    // déplacements d'ennemis en cours : { enemyId, at } — `at` est l'heure d'arrivée
    steps: [],
    // marchand ambulant sur le départ : { npcId, leavesAt }
    merchant: null,
    // murs de herse abattus : identifiant du piège → heure à laquelle il se relève
    gates: {},
    // rochers en mouvement : identifiant du piège → heure de son prochain pas (ou de son arrivée au sol)
    boulders: {},
  }
  return clock.maps[mapId]
}

/** Un joueur arrive sur cette carte : le marchand ambulant qui s'y trouve reste encore un moment. */
/*
 * Équilibrage à plusieurs : la difficulté passe par le nombre de monstres, pas par leur force. Chaque
 * joueur présent vaut une partie de carte, aussi peuplée que la première (voir growMapForParty) :
 * deux parties à deux, trois à trois, quatre à quatre. Avant le 2026-12-07 la carte s'arrêtait à deux
 * parties et recevait, à trois et quatre joueurs, un monstre de plus par partie (`partyExtras` dans
 * les anciennes sauvegardes : ces monstres-là restent, on n'en ajoute plus).
 */
function noteArrival(run, mapId) {
  growMapForParty(run, mapId)
  if (isGroupCampaign(run)) {
    chooseRiddlesOnMap(run, mapId)
  }
  const mapClock = mapClockOf(run, mapId)
  const merchant = (ensureMapState(run, mapId).npcs ?? []).find((npc) => npc.role === 'wandering_merchant')
  mapClock.merchant = merchant ? { npcId: merchant.id, leavesAt: clockOf(run).t + WORLD_TIMING.merchantStay } : null
}

/** Les personnages dont c'est la carte, campement compris : tant qu'il y en a, la carte vit. */
function residentsOf(run, mapId) {
  return playerList(run).filter((player) => !player.away && player.mapId === mapId)
}

function tickMap(run, mapId, events) {
  const now = clockOf(run).t
  const mapClock = mapClockOf(run, mapId)
  const mapState = ensureMapState(run, mapId)
  // (les plaques suivent ce qui pèse sur elles : quelqu'un a pu partir, tomber, arriver)
  syncPuzzles(run, mapId, mapState)

  // 1. Les ennemis arrivés au bout de leur déplacement engagent un joueur voisin.
  if (mapClock.steps.length) {
    const landed = mapClock.steps.filter((step) => now >= step.at)
    mapClock.steps = mapClock.steps.filter((step) => now < step.at)
    for (const step of landed) {
      const enemy = mapState.enemies.find((entry) => entry.id === step.enemyId)
      if (!enemy?.alive || enemyInCombat(run, mapId, enemy.id)) {
        continue
      }
      const target = playersOnMap(run, mapId).find(
        (player) =>
          !combatOf(run, player.id) &&
          !player.dead &&
          !player.stealth &&
          Math.abs(player.position.x - enemy.x) + Math.abs(player.position.y - enemy.y) === 1,
      )
      if (!target) {
        continue
      }
      startCombat(run, target.id, enemy)
      const combat = combatOf(run, target.id)
      if (combat) {
        events.push({ type: 'combatStarted', mapId, pid: target.id, combatId: combat.id, enemyId: enemy.id })
      }
    }
  }

  // 2. Le marchand ambulant plie bagage.
  if (mapClock.merchant && now >= mapClock.merchant.leavesAt) {
    const { npcId } = mapClock.merchant
    mapClock.merchant = null
    const index = (mapState.npcs ?? []).findIndex((npc) => npc.id === npcId)
    if (index >= 0) {
      const [npc] = mapState.npcs.splice(index, 1)
      events.push({ type: 'merchantLeft', mapId, npcId, npcName: npc.name })
    }
  }

  // 3. Les marchands ambulants errent, sauf si tous ceux de la carte sont en plein combat.
  if (now >= mapClock.npcMoveAt) {
    mapClock.npcMoveAt = now + WORLD_TIMING.npcMoveEvery
    if (residentsOf(run, mapId).some((player) => !combatOf(run, player.id))) {
      stepWanderingNpcs(run, mapId)
    }
  }

  // 4. Les pièges qui vivent : jets de flammes, murs de herse. Puis le défi à plusieurs : dalle, leviers.
  tickTraps(run, mapId, mapState, mapClock, now, events)
  tickBombs(run, mapId, mapState, mapClock, now, events)
  tickObstacles(run, mapId, mapState)
  tickCoop(run, mapId, mapState, mapClock, now, events)
  tickSnares(run, mapId, mapClock, now, events)
  tickHarvests(run, mapId, mapState, mapClock, now, events)

  // 4b. Les ennemis endormis par une flèche se réveillent à leur heure.
  wakeLulled(run, mapId, mapState, mapClock, now)

  // 5. Un ennemi libre se déplace, s'il y a quelqu'un en train d'explorer la carte.
  if (now >= mapClock.enemyMoveAt) {
    mapClock.enemyMoveAt = now + WORLD_TIMING.enemyMoveEvery
    // (un monstre endormi ne bouge pas ; une vague de l'autel reste près de lui)
    const free = mapState.enemies.filter((enemy) => enemy.alive && !enemy.asleep && !enemy.wave && !enemyInCombat(run, mapId, enemy.id))
    if (free.length && playersOnMap(run, mapId).some((player) => !combatOf(run, player.id))) {
      // l'élite errant prend un pas sur deux, et marche vers le joueur le plus proche s'il le flaire
      const hunter = free.find((entry) => entry.elite)
      const hunts = hunter && Math.random() < 0.5
      const enemy = hunts ? hunter : free[Math.floor(Math.random() * free.length)]
      const options = getEnemyMoveOptions(run, mapId, enemy)
      if (options.length) {
        const prey = enemy.elite
          ? playersOnMap(run, mapId)
            .filter((player) => !combatOf(run, player.id) && !player.dead && !player.stealth && !player.duel && player.phase !== 'hub')
            .map((player) => ({ player, far: Math.abs(player.position.x - enemy.x) + Math.abs(player.position.y - enemy.y) }))
            .filter((entry) => entry.far <= EVENT_RULES.eliteScent)
            .sort((a, b) => a.far - b.far)[0]?.player
          : null
        const closest = prey
          ? [...options].sort((a, b) => Math.abs(a.nx - prey.position.x) + Math.abs(a.ny - prey.position.y) - (Math.abs(b.nx - prey.position.x) + Math.abs(b.ny - prey.position.y)))[0]
          : null
        const choice = closest ?? options[Math.floor(Math.random() * options.length)]
        const from = { x: enemy.x, y: enemy.y }
        moveEnemyTo(run, enemy, choice.nx, choice.ny)
        mapClock.steps.push({ enemyId: enemy.id, at: now + WORLD_TIMING.enemyStep })
        events.push({
          type: 'enemyMoved',
          mapId,
          enemyId: enemy.id,
          from,
          to: { x: choice.nx, y: choice.ny },
          duration: WORLD_TIMING.enemyStep,
        })
      }
    }
  }
}

/**
 * Les pièges qui vivent. Un jet de flammes suit son cycle (`trap.phase`, que l'écran lit) et brûle
 * ceux qui se tiennent dessus à l'instant où il s'allume. Un mur de herse abattu se relève au bout
 * de son temps ; l'horloge ne survit pas à un chargement, il repart alors pour un tour entier.
 */
function tickTraps(run, mapId, mapState, mapClock, now, events) {
  for (const trap of mapState.traps ?? []) {
    if (trap.type === 'arrow' && trap.volley) {
      tickVolley(run, mapId, mapState, trap, mapClock, now, events)
    } else if (trap.type === 'flame') {
      const phase = flamePhaseAt(trap, now)
      if (trap.phase === phase) continue
      trap.phase = phase
      if (phase !== 'fire') continue
      // un jet de flammes embrase les ronces et les toiles qui le touchent
      for (const resource of mapState.resources ?? []) {
        if (!(resource.charges > 0) || !WORK_TABLE[resource.type]?.burns || Math.abs(resource.x - trap.x) + Math.abs(resource.y - trap.y) !== 1) continue
        clearWork(run, mapId, mapState, resource, 'fire')
      }
      // un jet de flammes met le feu à la poudre posée dessus
      for (const charge of [...(mapState.bombs ?? []), ...(mapState.barrels ?? [])]) {
        if (charge.x !== trap.x || charge.y !== trap.y) continue
        if (![...(mapState.bombs ?? []), ...(mapState.barrels ?? [])].includes(charge)) continue
        events.push({ type: 'blast', mapId, blast: explode(run, mapId, mapState, { ...charge, barrel: charge.barrel ?? !('fuse' in charge) }) })
      }
      for (const player of playersOnMap(run, mapId)) {
        // en plein combat, on a d'autres soucis : le jet épargne ceux qui se battent
        if (player.position.x !== trap.x || player.position.y !== trap.y || combatOf(run, player.id) || player.duel) continue
        events.push({ type: 'trapHit', mapId, pid: player.id, trap: flameBurn(run, player.id, trap) })
      }
    } else if (trap.type === 'gate' && trap.closed) {
      mapClock.gates ??= {}
      const opensAt = (mapClock.gates[trap.id] ??= now + TRAP_TIMING.gateClosed)
      if (now >= opensAt) {
        delete mapClock.gates[trap.id]
        raiseGate(run, mapId, mapState, trap)
        events.push({ type: 'gateOpened', mapId, trapId: trap.id, x: trap.gate.x, y: trap.gate.y })
      } else if (!trap.opening && now >= opensAt - TRAP_TIMING.gateWarning) {
        // il tremble avant de se relever : l'écran le montre
        trap.opening = true
      }
    } else if (trap.type === 'boulder' && trap.boulder) {
      mapClock.boulders ??= {}
      // l'horloge repart de zéro après un chargement : un rocher surpris en route reprend sa course
      const due = (mapClock.boulders[trap.id] ??= now + TRAP_TIMING.boulderStep)
      if (now < due) continue
      const rock = trap.boulder
      mapClock.boulders[trap.id] = due + TRAP_TIMING.boulderStep
      if (rock.falling) {
        // il touche le sol, puis se met à rouler
        rock.falling = false
        events.push({ type: 'boulderLanded', mapId, trapId: trap.id, x: rock.x, y: rock.y })
        boulderCrush(run, mapId, trap, events)
        continue
      }
      const nx = rock.x + trap.dir.dx
      const ny = rock.y + trap.dir.dy
      if (!mapIsWalkable(mapOf(run, mapId), nx, ny, mapState.tiles)) {
        // une paroi (ou un mur de herse) : il s'y fracasse, c'est fini
        delete trap.boulder
        delete mapClock.boulders[trap.id]
        events.push({ type: 'boulderCrashed', mapId, trapId: trap.id, x: rock.x, y: rock.y })
        continue
      }
      rock.x = nx
      rock.y = ny
      boulderCrush(run, mapId, trap, events)
    }
  }
}

function tickCombat(run, combat, events) {
  const clock = clockOf(run)
  const now = clock.t
  const timer = (clock.combats[combat.id] ??= { introUntil: now + WORLD_TIMING.combatIntro, enemyActsAt: null })
  if (now < timer.introUntil) {
    return
  }
  // (la cinématique d'un boss a eu son temps : les écrans le savent, invités compris)
  if (combat.cinematic && !combat.cinematic.done) combat.cinematic.done = true
  if (combat.actor === 'summon') {
    // le tour d'un compagnon : un instant pour le voir prendre la main, son coup, puis un instant avant que la main passe
    timer.enemyActsAt = null
    timer.phaseEndsAt = null
    timer.turnOf = null
    if (combat.phaseLeft !== undefined) delete combat.phaseLeft
    const acted = Boolean(combat.summonActed)
    if (timer.summonStep !== acted) {
      timer.summonStep = acted
      timer.summonAt = now + (acted ? WORLD_TIMING.summonTurnTail : WORLD_TIMING.summonTurnDelay)
    }
    if (now < timer.summonAt) {
      return
    }
    const pid = combat.summonOf
    if (acted) closeSummonTurn(run, combat)
    else summonActs(run, combat)
    events.push({ type: 'summonTurn', mapId: combat.mapId, pid, combatId: combat.id, acted: !acted, over: !run.combats.includes(combat) })
    return
  }
  timer.summonStep = null
  if (combat.actor !== 'enemy') {
    timer.enemyActsAt = null
    if (isGroupCombat(combat) && combat.participants.length < 2) {
      // seul face à plusieurs ennemis (les vagues d'un autel) : personne n'attend, le tour n'a pas de durée
      timer.phaseEndsAt = null
      timer.turnOf = null
      if (combat.phaseLeft !== undefined) delete combat.phaseLeft
    } else if (isGroupCombat(combat)) {
      // à plusieurs, le tour de chaque joueur a une durée : un joueur absent ou distrait ne bloque pas les autres
      const current = currentTurn(run, combat)
      if (timer.turnOf !== current) {
        timer.turnOf = current
        timer.phaseEndsAt = now + WORLD_TIMING.playerTurn
      }
      timer.phaseEndsAt ??= now + WORLD_TIMING.playerTurn
      // ce qu'il reste, par pas de cinq secondes : c'est ce que les joueurs voient (invités compris)
      const left = Math.max(0, Math.ceil((timer.phaseEndsAt - now) / 5000) * 5)
      if (combat.phaseLeft !== left) combat.phaseLeft = left
      if (now >= timer.phaseEndsAt) {
        timer.phaseEndsAt = null
        timer.turnOf = null
        if (current && run.combats.includes(combat) && combat.actor === 'player') {
          appendLog(run, current, 'Temps écoulé : tu passes ton tour.')
          // un tour passé d'office ne donne pas de tour bonus
          bringMemberForward(combat, current)
          combat.bonusTurnUsed = true
          groupEndTurn(run, current, combat)
        }
        events.push({ type: 'teamPhaseOver', mapId: combat.mapId, combatId: combat.id, pid: current })
      }
    }
    return
  }
  if (timer.phaseEndsAt != null) timer.phaseEndsAt = null
  timer.turnOf = null
  if (combat.phaseLeft !== undefined) delete combat.phaseLeft
  timer.enemyActsAt ??= now + WORLD_TIMING.enemyTurnDelay
  if (now < timer.enemyActsAt) {
    return
  }
  const pid = combat.participants[0]
  // une attaque annoncée qui se joue aux réflexes : le combat attend les réponses de ceux qui se battent, ou la fin du temps
  if (!(combat.qte && !combat.qte.done) && openQte(run, pid)) {
    timer.qteUntil = now + qteDuration(combat.qte) + QTE_RULES.grace
    return
  }
  if (combat.qte && !combat.qte.done) {
    timer.qteUntil ??= now + qteDuration(combat.qte) + QTE_RULES.grace
    const qte = combat.qte
    const waiting = qte.for.some((id) => qte.answers[id] === undefined && combat.participants.includes(id) && !combat.party?.[id]?.down && !run.players[id]?.away)
    if (waiting && now < timer.qteUntil) {
      return
    }
    qte.done = true
  }
  timer.qteUntil = null
  timer.enemyActsAt = null
  runEnemyTurn(run, pid)
  events.push({ type: 'enemyTurn', mapId: combat.mapId, pid, combatId: combat.id, over: !run.combats.includes(combat) })
}

/** Le temps qui reste au joueur dont c'est le tour, en millisecondes (null hors tour des joueurs ou en duel). */
export function teamPhaseRemaining(run, pid) {
  const combat = combatOf(run, pid)
  if (!combat || !isGroupCombat(combat) || combat.participants.length < 2 || combat.actor !== 'player') return null
  const timer = clockOf(run).combats[combat.id]
  return timer?.phaseEndsAt == null ? WORLD_TIMING.playerTurn : Math.max(0, timer.phaseEndsAt - clockOf(run).t)
}

/**
 * Fait avancer le monde de `elapsedMs` millisecondes et renvoie ce qui s'est passé :
 *   { type: 'enemyMoved', mapId, enemyId, from, to, duration }   un ennemi s'est déplacé (à animer)
 *   { type: 'combatStarted', mapId, pid, combatId, enemyId }     un ennemi arrivé près d'un joueur l'engage
 *   { type: 'enemyTurn', mapId, pid, combatId, over }            l'ennemi a joué son tour ; `over` si le combat est fini
 *   { type: 'summonTurn', mapId, pid, combatId, acted, over }    le compagnon de `pid` a porté son coup (`acted`) ou fini son tour
 *   { type: 'merchantLeft', mapId, npcId, npcName }              un marchand ambulant est reparti
 *   { type: 'trapHit', mapId, pid, trap: { type, label, hpLost, x, y } }   un piège mobile a blessé un joueur
 *   { type: 'gateOpened', mapId, trapId, x, y }                  le mur d'une herse s'est relevé
 *   { type: 'arrowShot', mapId, trapId }                       la meurtrière vient de tirer
 *   { type: 'volleyEnded', mapId, trapId }                     aucune flèche ne reste en vol
 *   { type: 'boulderLanded', mapId, trapId, x, y }               un rocher a touché le sol : il va rouler
 *   { type: 'boulderCrashed', mapId, trapId, x, y }              un rocher s'est fracassé contre une paroi
 *   { type: 'coopLeverReset', mapId, leverId, x, y }             un levier de réserve s'est relâché (le second n'a pas suivi)
 *   { type: 'snareReleased', mapId, pid }                        un joueur pris au piège, que personne ne pouvait libérer, s'est dégagé seul
 *   { type: 'harvested', mapId, pid, x, y, resourceType, resourceName, gained }   une récolte est arrivée à son terme : la part de `pid` (un événement par joueur servi)
 *   { type: 'harvestCrit', mapId, pid, x, y, crit }              un coup d'outil heureux pendant une récolte : un éclat en prime pour `pid`
 * Seules les cartes où se trouve au moins un personnage présent sont simulées.
 */
export function tickWorld(run, elapsedMs) {
  const events = []
  if (run.gameOver) {
    return events
  }
  const clock = clockOf(run)
  const elapsed = clamp(Number(elapsedMs) || 0, 0, WORLD_TIMING.maxTick)
  clock.t += elapsed

  const present = playerList(run).filter((player) => !player.away)
  // (un duelliste est dans l'arène du Boutefeu, pas sur la carte : seul, sa carte l'attend sans bouger)
  const inhabited = new Set(present.filter((player) => !player.duel).map((player) => player.mapId))
  if (present.length && elapsed > 0) {
    // temps de jeu de la campagne : il ne compte que lorsqu'un personnage est présent
    run.metadata.playTimeMs = (run.metadata.playTimeMs ?? 0) + elapsed
  }
  for (const mapId of Object.keys(clock.maps)) {
    if (!inhabited.has(mapId)) {
      // carte désertée : ses minuteurs repartiront à la prochaine arrivée
      delete clock.maps[mapId]
    }
  }
  for (const mapId of inhabited) {
    tickMap(run, mapId, events)
  }

  const ongoing = new Set(run.combats.map((combat) => combat.id))
  for (const combatId of Object.keys(clock.combats)) {
    if (!ongoing.has(combatId)) {
      delete clock.combats[combatId]
    }
  }
  for (const combat of [...run.combats]) {
    tickCombat(run, combat, events)
  }
  if (run.travel) {
    // un départ en groupe : ceux qu'il concerne ont pu changer (combat, chute, départ)
    const mapId = run.travel.mapId
    const going = resolveGroupTravel(run)
    if (going) events.push({ type: 'groupDeparted', mapId, pids: going })
  }
  return events
}

/** La cinématique d'un boss est finie pour ce combat : il reprend, et le sablier des joueurs rend le temps qu'on lui avait ajouté. */
function endBossCinematic(run, combat) {
  if (!combat.cinematic || combat.cinematic.done) return
  combat.cinematic.done = true
  const clock = clockOf(run)
  const timer = clock.combats[combat.id]
  if (!timer) return
  const left = Math.max(0, timer.introUntil - clock.t)
  timer.introUntil = Math.min(timer.introUntil, clock.t)
  if (left > 0 && timer.phaseEndsAt != null) timer.phaseEndsAt -= left
}

/**
 * Un joueur passe la cinématique du boss qu'il combat. Elle disparaît de son écran tout de suite ; le
 * combat, lui, reprend quand tous ceux qui se battent (et sont là) l'ont passée, ou quand elle est finie.
 * Rend { ok, waiting } — `waiting` : combien la regardent encore.
 */
export function skipBossCinematic(run, pid) {
  const combat = combatOf(run, pid)
  if (!combat?.cinematic || combat.cinematic.done) {
    return { ok: false, reason: 'Aucune cinématique en cours.' }
  }
  const skipped = (combat.cinematic.skipped ??= [])
  if (!skipped.includes(pid)) skipped.push(pid)
  const watching = combat.participants.filter((id) => !skipped.includes(id) && !playerOf(run, id)?.away)
  if (!watching.length) endBossCinematic(run, combat)
  return { ok: true, waiting: watching.length }
}

/** Le joueur a fini de regarder l'annonce de son combat : l'ennemi n'a plus à l'attendre. */
export function skipCombatIntro(run, pid) {
  const combat = combatOf(run, pid)
  if (!combat) {
    return { ok: false, reason: 'Aucun combat en cours.' }
  }
  // (la cinématique d'un boss fait attendre le combat par le même minuteur : l'annonce d'un joueur
  // qui vient d'arriver ne l'écourte pas — elle a son propre « passer », skipBossCinematic)
  if (combat.cinematic && !combat.cinematic.done) {
    return { ok: true }
  }
  const clock = clockOf(run)
  const timer = (clock.combats[combat.id] ??= { introUntil: clock.t, enemyActsAt: null })
  timer.introUntil = Math.min(timer.introUntil, clock.t)
  return { ok: true }
}

export function performChallengeRoll(run, pid, npcId) {
  const me = playerOf(run, pid)
  const mapState = currentMapState(run, pid)
  const npc = mapState.npcs.find((n) => n.id === npcId && n.role === 'challenger')
  if (!npc || npcStateFor(npc, pid).completed) {
    return { ok: false, reason: 'Défi déjà terminé ou introuvable.' }
  }
  const playerDice = [randomInt(1, 6), randomInt(1, 6)]
  const npcDice = [randomInt(1, 6), randomInt(1, 6)]
  const playerRoll = playerDice[0] + playerDice[1]
  const npcRoll = npcDice[0] + npcDice[1]
  const won = playerRoll > npcRoll
  markNpcFor(npc, 'completed', pid)
  let gold = 0
  let xp = 0
  let penalty = 0
  // Le gain (or/XP) n'est PAS octroyé ici : il doit être récupéré explicitement via
  // claimChallengeReward() une fois l'animation de dés terminée côté UI, pour éviter
  // que la fenêtre de montée de niveau n'apparaisse avant même que le joueur ait vu
  // le résultat du lancer.
  if (won) {
    gold = randomInt(80, 200)
    xp = randomInt(100, 250)
    appendLog(run, pid, `Défi remporté ! (${playerRoll} vs ${npcRoll}).`)
  } else {
    penalty = Math.min(me.gold, randomInt(20, 65))
    me.gold = Math.max(0, me.gold - penalty)
    appendLog(run, pid, `Défi perdu. (${playerRoll} vs ${npcRoll}): −${penalty} or.`)
  }
  return { ok: true, won, playerRoll, npcRoll, playerDice, npcDice, gold, xp, penalty }
}

/*
 * ── Le jeu du 21 ──────────────────────────────────────────────────────────────
 * Contre un joueur de dés (PNJ `gambler`). On pose une mise, puis on lance chacun son tour : le
 * joueur, le PNJ, le joueur… À son tour on lance un dé ou deux, qui s'ajoutent à son total, ou on
 * s'arrête : on ne lancera plus. Dépasser 21, c'est perdre sur-le-champ. Quand les deux se sont
 * arrêtés, le plus près de 21 l'emporte et prend la mise de l'autre ; à égalité, chacun reprend la
 * sienne. Faire 21 arrête d'office.
 *
 * La partie de chaque joueur est dans sa fiche (`me.twentyOne`) : elle survit à la fenêtre fermée et
 * à l'enregistrement. La mise est prise au début ; la bourse du PNJ (`npc.purse`) limite ce qu'on
 * peut lui gagner — vide, il range ses dés.
 *
 *   me.twentyOne = { npcId, npcName, stake, turn: 'player' | 'npc' | 'over',
 *                    player: { total, rolls: [[dés]…], stood, bust }, npc: { … },
 *                    outcome: null | 'won' | 'lost' | 'draw', payout }
 */
export const TWENTY_ONE = Object.freeze({
  target: 21,
  stakes: [10, 25, 50, 100, 250],
  /** Le PNJ ne s'arrête pas en dessous de ce total. */
  npcStandsAt: 17,
  /** Jusqu'à ce total, le PNJ lance deux dés d'un coup. */
  npcTwoDiceUntil: 12,
})

function twentyOneNpc(run, pid, npcId) {
  return currentMapState(run, pid).npcs.find((npc) => npc.id === npcId && npc.role === 'gambler') ?? null
}

/** Vrai tant que ce joueur de dés a de quoi suivre la plus petite mise. */
export function gamblerCanPlay(npc) {
  return (npc?.purse ?? 0) >= TWENTY_ONE.stakes[0]
}

/** Les mises que `pid` peut poser face à ce PNJ : ni plus que son or, ni plus que la bourse d'en face. */
export function twentyOneStakes(run, pid, npcId) {
  const npc = twentyOneNpc(run, pid, npcId)
  const limit = Math.min(playerOf(run, pid).gold, npc?.purse ?? 0)
  return TWENTY_ONE.stakes.filter((stake) => stake <= limit)
}

function newHand() {
  return { total: 0, rolls: [], stood: false, bust: false }
}

/** Un lancer de `count` dés pour `hand` ; rend l'étape, telle que l'écran la rejoue. */
function twentyOneRoll(hand, who, count) {
  const dice = Array.from({ length: count }, () => randomInt(1, 6))
  hand.total += dice.reduce((sum, value) => sum + value, 0)
  hand.rolls.push(dice)
  if (hand.total > TWENTY_ONE.target) hand.bust = true
  else if (hand.total === TWENTY_ONE.target) hand.stood = true
  return { who, move: count === 2 ? 'two' : 'one', dice, total: hand.total, bust: hand.bust, stood: hand.stood }
}

/**
 * Ce que fait le PNJ à son tour : 'two', 'one' ou 'stand'. Il joue comme un croupier, et le joueur
 * peut s'y fier : deux dés tant qu'il a 12 ou moins (c'est un flambeur : il lui arrive de dépasser),
 * un dé ensuite, et il s'arrête dès 17 — même si le joueur, qui lance encore, est devant lui. Une
 * fois le joueur arrêté, il sait ce qu'il doit battre : devant, il s'arrête ; derrière, il lance.
 * (Réglé au simulateur : un joueur qui s'arrête à 18 ou 19 gagne à peu près autant qu'il perd.)
 */
function twentyOneNpcMove(game) {
  const mine = game.npc.total
  const theirs = game.player.total
  if (game.player.stood && mine > theirs) return 'stand'
  if (mine <= TWENTY_ONE.npcTwoDiceUntil) return 'two'
  // un dé ne peut pas le faire dépasser
  if (TWENTY_ONE.target - mine >= 6) return 'one'
  if (game.player.stood) {
    if (mine < theirs) return 'one'
    // à égalité : il tente sa chance tant qu'il a deux chances sur trois d'y survivre
    return TWENTY_ONE.target - mine >= 4 ? 'one' : 'stand'
  }
  return mine >= TWENTY_ONE.npcStandsAt ? 'stand' : 'one'
}

/** La partie est finie ? Si oui, règle les mises et note l'issue. */
function settleTwentyOne(run, pid, npc) {
  const me = playerOf(run, pid)
  const game = me.twentyOne
  if (game.turn === 'over') return true
  const { player, npc: rival, stake } = game
  let outcome = null
  if (player.bust) outcome = 'lost'
  else if (rival.bust) outcome = 'won'
  else if (player.stood && rival.stood) outcome = player.total > rival.total ? 'won' : player.total < rival.total ? 'lost' : 'draw'
  if (!outcome) return false
  game.turn = 'over'
  game.outcome = outcome
  if (outcome === 'won') {
    // sa mise lui revient, avec celle du PNJ (dans la limite de ce qu'il lui reste)
    const gain = Math.min(stake, npc?.purse ?? stake)
    if (npc) npc.purse = Math.max(0, (npc.purse ?? 0) - gain)
    game.payout = stake + gain
    me.gold += game.payout
    appendLog(run, pid, `Vingt-et-un gagné contre ${game.npcName} (${player.total} contre ${rival.bust ? 'un total dépassé' : rival.total}) : +${gain} or.`)
  } else if (outcome === 'draw') {
    game.payout = stake
    me.gold += stake
    appendLog(run, pid, `Vingt-et-un : égalité avec ${game.npcName} (${player.total} partout). Chacun reprend sa mise.`)
  } else {
    game.payout = 0
    if (npc) npc.purse = (npc.purse ?? 0) + stake
    appendLog(run, pid, `Vingt-et-un perdu contre ${game.npcName} (${player.bust ? 'total dépassé' : `${player.total} contre ${rival.total}`}) : −${stake} or.`)
  }
  return true
}

/** `pid` pose sa mise devant le joueur de dés `npcId` : la partie commence, c'est à lui de lancer. */
export function startTwentyOne(run, pid, npcId, stake) {
  const me = playerOf(run, pid)
  if (combatOf(run, pid) || me.dead) {
    return { ok: false, reason: 'Pas maintenant.' }
  }
  const npc = twentyOneNpc(run, pid, npcId)
  if (!npc) {
    return { ok: false, reason: 'Ce joueur de dés n’est plus là.' }
  }
  if (me.twentyOne && me.twentyOne.turn !== 'over') {
    if (me.twentyOne.npcId === npcId) {
      // la fenêtre a été fermée en pleine partie : on la reprend où elle en était
      return { ok: true, resumed: true, game: me.twentyOne }
    }
    return { ok: false, reason: `Tu as une partie en cours avec ${me.twentyOne.npcName}.` }
  }
  if (!TWENTY_ONE.stakes.includes(stake)) {
    return { ok: false, reason: 'Mise inconnue.' }
  }
  if (!gamblerCanPlay(npc)) {
    return { ok: false, reason: `${npc.name} n’a plus un sou : il a rangé ses dés.` }
  }
  if (me.gold < stake) {
    return { ok: false, reason: 'Tu n’as pas assez d’or pour cette mise.' }
  }
  if ((npc.purse ?? 0) < stake) {
    return { ok: false, reason: `${npc.name} ne peut pas suivre une telle mise.` }
  }
  me.gold -= stake
  me.twentyOne = { npcId, npcName: npc.name, stake, turn: 'player', player: newHand(), npc: newHand(), outcome: null, payout: 0 }
  appendLog(run, pid, `Vingt-et-un contre ${npc.name} : ${stake} or sur la table.`)
  return { ok: true, game: me.twentyOne }
}

/**
 * Le coup de `pid` : 'one' (un dé), 'two' (deux dés) ou 'stand' (il s'arrête). Le PNJ joue ensuite son
 * coup — et tous les suivants si le joueur s'est arrêté. Rend `steps`, les coups dans l'ordre, pour
 * que l'écran les rejoue un par un : { who, move, dice, total, bust, stood }.
 */
export function playTwentyOne(run, pid, move) {
  const me = playerOf(run, pid)
  const game = me.twentyOne
  if (!game || game.turn !== 'player') {
    return { ok: false, reason: 'Aucune partie en cours.' }
  }
  if (!['one', 'two', 'stand'].includes(move)) {
    return { ok: false, reason: 'Coup inconnu.' }
  }
  const npc = twentyOneNpc(run, pid, game.npcId)
  const steps = []
  if (move === 'stand') {
    game.player.stood = true
    steps.push({ who: 'player', move, dice: [], total: game.player.total, bust: false, stood: true })
  } else {
    steps.push(twentyOneRoll(game.player, 'player', move === 'two' ? 2 : 1))
  }
  // au PNJ : un coup si le joueur lance encore, tous les siens s'il s'est arrêté
  for (let guard = 0; guard < 24 && !settleTwentyOne(run, pid, npc); guard += 1) {
    if (game.npc.stood) {
      break
    }
    game.turn = 'npc'
    const reply = twentyOneNpcMove(game)
    if (reply === 'stand') {
      game.npc.stood = true
      steps.push({ who: 'npc', move: reply, dice: [], total: game.npc.total, bust: false, stood: true })
    } else {
      steps.push(twentyOneRoll(game.npc, 'npc', reply === 'two' ? 2 : 1))
    }
    if (!game.player.stood) {
      break
    }
  }
  if (!settleTwentyOne(run, pid, npc)) {
    game.turn = 'player'
  }
  return { ok: true, steps, game }
}

/** `pid` quitte la table : une partie finie est rangée ; une partie en cours est perdue, mise comprise. */
export function leaveTwentyOne(run, pid) {
  const me = playerOf(run, pid)
  const game = me.twentyOne
  if (!game) {
    return { ok: true }
  }
  if (game.turn !== 'over') {
    const npc = currentMapState(run, pid).npcs.find((entry) => entry.id === game.npcId) ?? null
    if (npc) npc.purse = (npc.purse ?? 0) + game.stake
    appendLog(run, pid, `Tu quittes la table de ${game.npcName} : ta mise de ${game.stake} or est perdue.`)
  }
  delete me.twentyOne
  return { ok: true, forfeited: game.turn !== 'over' }
}

/*
 * Le Duel des mèches (PNJ `duelist`, le Boutefeu) : un duel à la bombe, en temps réel, dans une arène à
 * part. Le duel lui-même se joue sur l'écran du joueur (src/game/duel.js) ; le moteur ouvre la partie,
 * tient le duelliste à l'abri de la carte tant qu'elle dure, et donne la récompense.
 *
 *   player.duel   { npcId, mapId, seed, tier, since } — le duel en cours de ce joueur
 *
 * Décidé par l'utilisateur (2026-12-17) : une seule partie par joueur et par Boutefeu — gagnée, perdue
 * ou abandonnée, il faut le retrouver sur une autre carte ; à plusieurs, chacun joue son propre duel ;
 * la victoire rapporte quatre bombes, trois pierres de refonte, 250 or et 400 XP. Perdre ne coûte rien.
 */
export function startDuel(run, pid, npcId) {
  const me = playerOf(run, pid)
  if (run.gameOver || me.dead || me.phase === 'hub' || combatOf(run, pid)) {
    return { ok: false, reason: 'Pas maintenant.' }
  }
  if (me.duel) {
    return { ok: false, reason: 'Le duel est déjà engagé.' }
  }
  const npc = currentMapState(run, pid).npcs.find((entry) => entry.id === npcId && entry.role === 'duelist')
  if (!npc || npcStateFor(npc, pid).completed) {
    return { ok: false, reason: `${DUELIST.name} n’a plus de partie à t’offrir ici.` }
  }
  // la partie est comptée dès qu'on descend : la quitter, c'est la perdre
  markNpcFor(npc, 'completed', pid)
  const tier = duelTierAt(Math.max(0, findingMapIndex(run, pid)))
  me.duel = { npcId, mapId: me.mapId, seed: randomInt(1, 2147483646), tier, since: clockOf(run).t }
  appendLog(run, pid, `Tu descends dans l’arène de ${npc.name}.`)
  for (const player of playersOnMap(run, me.mapId)) {
    if (player.id !== pid) writeLog(run, player.id, `${me.name} descend dans l’arène de ${npc.name}.`)
  }
  return { ok: true, seed: me.duel.seed, tier }
}

/** Le duel de `pid` est fini : `won` vaut vrai s'il l'a gagné. Rend { won, gold, xp, materials } — ce qu'il reçoit. */
export function finishDuel(run, pid, won) {
  const me = playerOf(run, pid)
  const duel = me.duel
  if (!duel) {
    return { ok: false, reason: 'Aucun duel en cours.' }
  }
  delete me.duel
  // (une victoire annoncée plus vite que deux manches ne peuvent se jouer n'est pas crue)
  const elapsed = clockOf(run).t - duel.since
  const tooFast = elapsed >= 0 && elapsed < DUEL_RULES.minWinMs
  if (won !== true || tooFast) {
    appendLog(run, pid, `${DUELIST.name} l’emporte. Pas de revanche ici : il faudra le retrouver sur une autre carte.`)
    return { ok: true, won: false, gold: 0, xp: 0, materials: [] }
  }
  const { bombs, stones, gold, xp } = DUEL_RULES.reward
  const got = new Map([['bomb', bombs]])
  for (let n = 0; n < stones; n += 1) {
    const stone = rollReforgeStone(run, pid)
    got.set(stone, (got.get(stone) ?? 0) + 1)
  }
  const materials = [...got].map(([material, quantity]) => ({ material, quantity }))
  for (const entry of materials) addMaterial(run, pid, entry.material, entry.quantity)
  me.gold += gold
  appendLog(run, pid, `Duel des mèches gagné : +${gold} or, +${xp} XP, ${materials.map((entry) => `${entry.quantity} × ${MATERIAL_LABELS[entry.material] ?? entry.material}`).join(', ')}.`)
  for (const player of playersOnMap(run, me.mapId)) {
    if (player.id !== pid) writeLog(run, player.id, `${me.name} a battu ${DUELIST.name} au Duel des mèches.`)
  }
  grantXp(run, pid, xp)
  return { ok: true, won: true, gold, xp, materials }
}

export function claimChallengeReward(run, pid, gold, xp) {
  const me = playerOf(run, pid)
  me.gold += gold
  grantXp(run, pid, xp)
  appendLog(run, pid, `Récompense du défi récupérée : +${gold} or, +${xp} XP.`)
  return { ok: true }
}

/**
 * Une arme du marchand telle que la classe `classId` la voit et l'achète : si elle n'en manie pas le
 * type, c'est la même arme — rareté, valeurs, bonus, prix — dans un type qu'elle manie. Toujours le
 * même pour la même arme. Ne modifie rien : rend une copie quand quelque chose change.
 */
function weaponForClass(item, classId) {
  if (!isWeapon(item) || canWield(classId, item)) {
    return item
  }
  const types = CLASS_WEAPON_TYPES[classId] ?? []
  if (!types.length) {
    return item
  }
  let hash = 0
  for (const letter of String(item.id)) {
    hash = (hash * 31 + letter.charCodeAt(0)) >>> 0
  }
  const weaponType = types[hash % types.length]
  const model = selectGear(weaponType, item.rarity, gearFraction(item.id))
  return assignGear({ ...item, weaponType }, model)
}

export function getWanderingMerchantStock(run, pid, npcId) {
  const mapState = currentMapState(run, pid)
  const npc = mapState.npcs.find((n) => n.id === npcId && n.role === 'wandering_merchant')
  if (!npc) return []
  if (!npc.stock) {
    // Rareté réellement aléatoire par emplacement (jamais mythique, légendaire rare).
    const merchantRarityWeights = [
      { value: 'uncommon', weight: 34 },
      { value: 'rare', weight: 38 },
      { value: 'epic', weight: 21 },
      { value: 'legendary', weight: 7 },
    ]
    npc.stock = Array.from({ length: 6 }, () => {
      const rarity = weightedChoice(merchantRarityWeights)
      const item = buildLootItem({ run, pid, isBoss: false, forcedRarity: rarity })
      item.merchantPrice = Math.max(100, Math.floor((item.value ?? 50) * 2.2 + randomInt(20, 80)))
      item.soldOut = false
      return item
    })
    // Ajoute un Cœur brumeux en vente (prix entre 800 et 1200 or)
    npc.stock.push({
      id: uid('misty_heart_sale'),
      kind: 'material',
      name: 'Cœur brumeux',
      icon: '/assets/Icons/coeur_brumeux.png',
      description: 'Nécessaire pour la Transcendance vers le rang Mythique.',
      materialKey: 'misty_heart',
      quantity: 1,
      merchantPrice: randomInt(500, 800),
      soldOut: false,
    })
  }
  return merchantStockFor(npc.stock, playerOf(run, pid).classId)
}

// L’affichage chez l’invité peut précéder la réception du stock de l’hôte.
export function merchantStockFor(stock, classId) {
  return (stock ?? []).map(item => weaponForClass(item, classId))
}

export function buyWanderingItem(run, pid, npcId, itemId) {
  const me = playerOf(run, pid)
  const mapState = currentMapState(run, pid)
  const npc = mapState.npcs.find((n) => n.id === npcId && n.role === 'wandering_merchant')
  if (!npc?.stock) return { ok: false, reason: 'Marchand introuvable.' }
  const item = npc.stock.find((i) => i.id === itemId)
  if (!item) return { ok: false, reason: 'Article introuvable.' }
  if (item.soldOut) return { ok: false, reason: 'Cet article a déjà été vendu.' }
  if (me.gold < item.merchantPrice) return { ok: false, reason: `Il faut ${item.merchantPrice} or pour cet article.` }
  me.gold -= item.merchantPrice
  item.soldOut = true
  if (item.materialKey) {
    addMaterial(run, pid, item.materialKey, item.quantity ?? 1)
    appendLog(run, pid, `Acheté ${item.name} au marchand pour ${item.merchantPrice} or.`)
    return { ok: true, item, isMaterial: true }
  }
  // l'arme achetée est celle qu'il voyait : dans un type que sa classe manie
  const itemCopy = { ...weaponForClass(item, me.classId) }
  delete itemCopy.merchantPrice
  delete itemCopy.soldOut
  addInventoryItem(run, pid, itemCopy)
  appendLog(run, pid, `Acheté ${itemCopy.name} au marchand pour ${item.merchantPrice} or.`)
  return { ok: true, item: itemCopy }
}

// ─── Sorts de terrain ─────────────────────────────────────────────────────────

/*
 * Un sort par classe, qui se lance hors combat, sur la carte (voir data/fieldSkills.js). Lancé, il
 * attend : il se recharge après un combat, à l'arrivée au campement ou en gagnant un niveau.
 *
 *   player.fieldSpent    vrai : le sort est lancé, il se recharge
 *   player.fieldBuffs    { shield?: valeur, anthem?: { speed, mana, mapId }, ward?: true } — pour le prochain
 *                        combat (l'hymne : pour chaque combat tant qu'on reste sur la carte `mapId`) ; une
 *                        clé par effet : rien ne se cumule
 *   player.stealth       { steps } — furtif encore tant de pas (assassin)
 *   player.summon        { kind, name, hp, maxHp, attack, defense, guard } — un seul compagnon à la fois (relancé, le sort
 *                        le remplace, plein de forces) ; en combat il joue son propre tour
 *   player.rationsMade   { carte: nombre } — les rations que l'archer a déjà préparées sur chaque carte
 *   enemy.lulled         cloué au sol par l'ancien Tir d'embuscade de l'archer (jusqu'au 2026-12-21) : il ne
 *                        remarque personne et se réveille à son heure — pour les parties en cours seulement
 *   mapState.campPortal  { x, y, mage: pid, away: [pid…] } — le portail d'un mage (se referme au dernier retour)
 */

/** Le sort de terrain de `pid` (selon sa classe), ou null. */
export function fieldSkillOf(run, pid) {
  return FIELD_SKILLS[playerOf(run, pid)?.classId] ?? null
}

const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Les alliés « proches » de `pid` : debout, sur sa carte, hors combat, à `range` cases au plus. */
function nearbyAllies(run, pid, range) {
  const me = playerOf(run, pid)
  return playersOnMap(run, me.mapId).filter((other) => other.id !== pid && !combatOf(run, other.id) && manhattan(other.position, me.position) <= range)
}

/** Les alliés tombés que `pid` peut relever : sur sa carte, hors combat — le plus proche d'abord. */
function fallenAllies(run, pid) {
  const me = playerOf(run, pid)
  return playerList(run)
    .filter((other) => other.id !== pid && other.dead && !other.away && other.phase !== 'hub' && other.mapId === me.mapId && !combatOf(run, other.id))
    .sort((a, b) => manhattan(a.position, me.position) - manhattan(b.position, me.position))
}

/*
 * Télékinésie (le sort de terrain du mage). Il saisit un objet léger jusqu'à FIELD_RULES.telekinesisRange
 * cases, en ligne de vue, et le déplace : un levier (il le tire), un coffre, une bourse ou une ressource
 * légère (elle vient se poser contre lui), un tonneau de poudre ou une bombe allumée (posé contre un mur
 * fissuré ou un éboulis, loin de lui : c'est l'explosion qui l'ouvre, pas le sort), un monstre (repoussé
 * s'il est éveillé ; attiré hors de son groupe s'il dort — il se réveille). Rien de lourd : ni le rocher
 * qu'on pousse à deux, ni ce qu'enferment un défi à plusieurs ou un mur à faire sauter (reachWithoutBombs).
 */

/** Ce qui bouche la vue du mage. L'eau, les ronces, la toile, une grille, un pont relevé : on voit au travers. */
function blocksSight(mapState, x, y) {
  const tile = mapState.tiles[y]?.[x]
  if (tile === undefined || tile === '#' || tile === GATE_TILE) return true
  if ((mapState.resources ?? []).some((entry) => entry.type === 'rubble' && entry.charges > 0 && entry.x === x && entry.y === y)) return true
  if (blockAt(mapState, x, y)) return true
  return (mapState.obstacles ?? []).some((entry) => !entry.open && ['dark', 'slab', 'rune_door', 'rock'].includes(entry.kind) && entry.x === x && entry.y === y)
}

/** Vrai si rien ne bouche la vue entre les cases `from` et `to` (elles-mêmes ne comptent pas). */
function inSight(mapState, from, to) {
  let { x, y } = from
  const dx = Math.abs(to.x - x)
  const dy = -Math.abs(to.y - y)
  const sx = Math.sign(to.x - x)
  const sy = Math.sign(to.y - y)
  let err = dx + dy
  for (let guard = 0; guard < 64; guard += 1) {
    if (x === to.x && y === to.y) return true
    const twice = 2 * err
    if (twice >= dy) {
      err += dy
      x += sx
    }
    if (twice <= dx) {
      err += dx
      y += sy
    }
    if ((x !== to.x || y !== to.y) && blocksSight(mapState, x, y)) return false
  }
  return false
}

/**
 * Les cases que `pid` rejoindrait à pied en ouvrant tout ce qui s'ouvre sans bombe ni aide : ponts à
 * bâtir, pont-levis, grilles, éboulis, ronces, galeries, portes runiques, herses, murs à levier. Restent
 * fermés les murs fissurés (une bombe), les ponts qu'on bâtit à plusieurs et la herse d'un défi à
 * plusieurs : ce qu'ils enferment, la télékinésie n'y touche pas.
 */
function reachWithoutBombs(run, pid) {
  const me = playerOf(run, pid)
  const map = currentMap(run, pid)
  const state = currentMapState(run, pid)
  const rows = state.tiles.map((row) => [...String(row)])
  const open = (x, y) => {
    if (rows[y]?.[x] !== undefined && rows[y][x] !== GATE_TILE) rows[y][x] = '.'
  }
  for (const obstacle of state.obstacles ?? []) if (!(obstacle.kind === 'bridge' && obstacle.share)) open(obstacle.x, obstacle.y)
  for (const resource of state.resources ?? []) if (WORK_TABLE[resource.type]?.obstacle && resource.charges > 0) open(resource.x, resource.y)
  for (const lever of leversOf(map, state)) for (const cell of lever.opensWalls ?? []) open(cell.x, cell.y)
  for (const cell of map.leverPuzzle?.opensWalls ?? []) open(cell.x, cell.y)
  for (const cell of state.passage?.cells ?? []) open(cell[0] ?? cell.x, cell[1] ?? cell.y)
  return walkingDistances(map, rows.map((row) => row.join('')), [me.position])
}

/** Vrai si l'on peut poser quelque chose sur la case (x, y) : du sol nu, sans personne, rien dessus. */
function clearSpot(run, mapId, mapState, x, y) {
  if (mapState.tiles[y]?.[x] !== '.') return false
  if (enemyAtPosition(run, x, y, mapId) || playersOnMap(run, mapId).some((player) => player.position.x === x && player.position.y === y)) return false
  const things = [
    mapState.exit, mapState.secretPortal, mapState.backPortal, mapState.campPortal,
    ...(mapState.npcs ?? []), ...(mapState.chests ?? []).filter((chest) => !chest.opened), ...(mapState.resources ?? []).filter((entry) => entry.charges > 0),
    ...(mapState.obstacles ?? []), ...(mapState.barrels ?? []), ...(mapState.bombs ?? []), ...leversOf(currentMapById(mapId), mapState), ...coopCells(mapState),
    ...(mapState.traps ?? []).filter((trap) => !trap.triggered).flatMap((trap) => [trap, trap.gate, trap.from]),
  ]
  return !things.some((entry) => entry && entry.x === x && entry.y === y)
}

/** Où se pose ce que le mage ramène : contre lui, du côté d'où l'objet vient. */
function landingBeside(run, mapId, mapState, me, entity) {
  return mapNeighbors(me.position.x, me.position.y)
    .map(([x, y]) => ({ x, y }))
    .filter((cell) => clearSpot(run, mapId, mapState, cell.x, cell.y))
    .sort((a, b) => manhattanDistance(a, entity) - manhattanDistance(b, entity))[0] ?? null
}

/**
 * Où le mage pose un tonneau ou une bombe : contre un mur fissuré ou un éboulis qu'il voit, à portée,
 * le plus loin de lui possible (jamais là où le souffle l'atteindrait). Null s'il n'y en a pas, ou si la charge y est déjà.
 */
function blastSpot(run, mapId, mapState, me, charge) {
  const from = me.position
  const range = FIELD_RULES.telekinesisRange
  const walls = [...standingCracks(mapState), ...(mapState.resources ?? []).filter((entry) => entry.type === 'rubble' && entry.charges > 0)]
  if (walls.some((wall) => manhattanDistance(wall, charge) === 1)) return null
  const spots = []
  for (const wall of walls) {
    for (const [x, y] of mapNeighbors(wall.x, wall.y)) {
      const cell = { x, y }
      const far = manhattanDistance(cell, from)
      // (hors du souffle : la croix d'une explosion ne l'atteint pas)
      if (far <= BOMB_RULES.reach || far > range || !clearSpot(run, mapId, mapState, x, y) || !inSight(mapState, from, cell)) continue
      spots.push({ ...cell, far, near: manhattanDistance(cell, charge) })
    }
  }
  const best = spots.sort((a, b) => b.far - a.far || a.near - b.near)[0]
  return best ? { x: best.x, y: best.y } : null
}

/** Où va un monstre que le mage déplace : repoussé tout droit, ou (un dormeur) attiré vers lui, sans jamais venir à son contact. */
function shoveSpot(run, mapId, me, enemy) {
  const from = me.position
  const dx = enemy.x - from.x
  const dy = enemy.y - from.y
  const along = Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]
  const step = enemy.asleep ? [-along[0], -along[1]] : along
  let spot = null
  let at = { x: enemy.x, y: enemy.y }
  for (let n = 0; n < FIELD_RULES.telekinesisShove; n += 1) {
    const next = { x: at.x + step[0], y: at.y + step[1] }
    if (enemy.asleep && manhattanDistance(next, from) < 2) break
    if (ensureMapState(run, mapId).tiles[next.y]?.[next.x] !== '.' || !isCellFreeForEnemy(run, mapId, next.x, next.y, enemy.id)) break
    spot = next
    at = next
  }
  return spot
}

/**
 * Ce que la télékinésie de `pid` peut saisir de là où il est, le plus proche d'abord :
 * [{ id, kind, x, y, to, label, entity }]. `id` : « nature:identifiant », ce que l'écran renvoie pour choisir.
 */
function telekinesisTargets(run, pid) {
  const me = playerOf(run, pid)
  const mapId = me.mapId
  const map = currentMapById(mapId)
  const mapState = currentMapState(run, pid)
  const from = me.position
  const range = FIELD_RULES.telekinesisRange
  const seen = (entry, min = 2) => {
    const far = manhattanDistance(entry, from)
    return far >= min && far <= range && isTileDiscovered(run, pid, mapId, entry.x, entry.y) && inSight(mapState, from, entry)
  }
  const list = []
  const add = (kind, entity, to, label) => list.push({ id: `${kind}:${entity.id}`, kind, x: entity.x, y: entity.y, to, label, entity })
  // (ce qu'enferment un mur fissuré ou un défi à plusieurs : hors de portée du sort — calculé au premier besoin)
  let reach = null
  const free = (entry) => {
    reach ??= reachWithoutBombs(run, pid)
    return [[0, 0], ...mapNeighbors(0, 0)].some(([dx, dy]) => reach.has(toKey(entry.x + dx, entry.y + dy)))
  }
  for (const lever of leversOf(map, mapState)) {
    // (les leviers d'un défi à plusieurs se tirent à deux : la télékinésie ne les remplace pas)
    if (lever.coop || (mapState.coop?.levers ?? []).some((entry) => entry.id === lever.id) || mapState.levers?.[lever.id] || !seen(lever) || !free(lever)) continue
    add('lever', lever, { x: lever.x, y: lever.y }, 'Tirer le levier')
  }
  for (const chest of mapState.chests ?? []) {
    if (chest.opened || chest.coop || chest.id === mapState.coop?.chestId || !seen(chest) || !free(chest)) continue
    const to = landingBeside(run, mapId, mapState, me, chest)
    if (to) add('chest', chest, to, chest.purse ? 'Ramener la bourse' : 'Ramener le coffre')
  }
  for (const resource of mapState.resources ?? []) {
    if (!TELEKINESIS_LIGHT.includes(resource.type) || !(resource.charges > 0) || resource.workers?.length || !seen(resource) || !free(resource)) continue
    const to = landingBeside(run, mapId, mapState, me, resource)
    if (to) add('resource', resource, to, `Ramener : ${WORK_TABLE[resource.type]?.name ?? 'la ressource'}`)
  }
  for (const [kind, charges] of [['barrel', mapState.barrels ?? []], ['bomb', mapState.bombs ?? []]]) {
    for (const charge of charges) {
      // (une bombe allumée sous ses pieds, il peut l'emporter aussi)
      if (!seen(charge, kind === 'bomb' ? 0 : 2)) continue
      const to = blastSpot(run, mapId, mapState, me, charge)
      if (to) add(kind, charge, to, kind === 'bomb' ? 'Porter la bombe contre le mur' : 'Porter le tonneau contre le mur')
    }
  }
  for (const enemy of mapState.enemies ?? []) {
    if (!enemy.alive || enemy.isBoss || enemy.leader || enemy.wave || ENEMY_TEMPLATES[enemy.templateId]?.giant || enemyInCombat(run, mapId, enemy.id) || !enemyInSight(run, pid, enemy) || !seen(enemy, 1)) continue
    const to = shoveSpot(run, mapId, me, enemy)
    const name = enemyById(enemy.templateId)?.name ?? 'le monstre'
    if (to) add('enemy', enemy, to, enemy.asleep ? `Attirer : ${name}` : `Repousser : ${name}`)
  }
  return list.sort((a, b) => manhattanDistance(a, from) - manhattanDistance(b, from))
}

/** `pid` déplace par télékinésie la cible `target` (voir telekinesisTargets) ; rend ce qui a bougé, et d'où à où. */
function castTelekinesis(run, pid, target) {
  const me = playerOf(run, pid)
  const mapState = currentMapState(run, pid)
  const from = { x: target.x, y: target.y }
  const entity = target.entity
  if (target.kind === 'lever') {
    const pulled = pullLever(run, pid, entity.id, true)
    if (!pulled.ok) return pulled
    appendLog(run, pid, 'Ta télékinésie tire le levier à distance.')
    pushFx(mapState, { kind: 'lift', what: 'lever', x: entity.x, y: entity.y, from: [me.position.x, me.position.y] })
    return { ok: true, lever: pulled, from, to: from }
  }
  entity.x = target.to.x
  entity.y = target.to.y
  if (target.kind === 'enemy' && entity.asleep) {
    // un dormeur qu'on arrache à son groupe se réveille
    entity.asleep = false
    delete entity.lulled
    delete mapClockOf(run, me.mapId).lulled?.[entity.id]
  }
  discoverCell(run, mapState, entity.x, entity.y)
  pushFx(mapState, { kind: 'lift', what: target.kind, x: entity.x, y: entity.y, from: [from.x, from.y] })
  appendLog(run, pid, {
    chest: entity.purse ? 'Ta télékinésie ramène la bourse jusqu’à toi.' : 'Ta télékinésie ramène le coffre jusqu’à toi.',
    resource: 'Ta télékinésie ramène la ressource jusqu’à toi.',
    barrel: 'Ta télékinésie pose le tonneau de poudre contre le mur. Reste à y mettre le feu.',
    bomb: 'Ta télékinésie emporte la bombe contre le mur.',
    enemy: target.label.startsWith('Attirer') ? 'Ta télékinésie arrache le monstre à son sommeil et l’attire hors de son groupe.' : 'Ta télékinésie repousse le monstre.',
  }[target.kind])
  return { ok: true, from, to: { x: entity.x, y: entity.y } }
}

/** Pourquoi `pid` ne peut pas lancer son sort de terrain maintenant — null s'il le peut. */
function fieldSkillBlock(run, pid) {
  const me = playerOf(run, pid)
  const skill = FIELD_SKILLS[me?.classId]
  if (!skill) return 'Ta classe n’a pas de sort de terrain.'
  if (run.gameOver) return 'Partie terminée.'
  if (me.dead) return 'Tu es à terre.'
  if (me.phase === 'hub') return 'Pas au campement.'
  if (combatOf(run, pid)) return 'Pas en plein combat.'
  if (me.snared) return 'Tu es pris au piège.'
  // (les rations de l'archer ne se rechargent pas : celles de l'étage, une fois pour toutes)
  if (skill.kind === 'rations') return rationsLeftHere(me) > 0 ? null : `Tu as déjà préparé tes ${RATIONS.perFloor} rations sur cet étage.`
  if (me.fieldSpent) return skill.kind === 'revive' ? REVIVE_RECHARGE_TEXT : 'Il se recharge : après un combat, au campement ou en gagnant un niveau.'
  if (skill.kind === 'telekinesis' && !telekinesisTargets(run, pid).length) return `Rien de léger à saisir à ${FIELD_RULES.telekinesisRange} cases, en ligne de vue.`
  if (skill.kind === 'stealth' && me.stealth) return 'Tu es déjà furtif.'
  if (skill.kind === 'revive' && !fallenAllies(run, pid).length && me.fieldBuffs?.ward) return 'Ta seconde vie est déjà prête.'
  return null
}

/** L'état du sort de terrain de `pid`, pour l'écran : { skill, ready, spent, reason }. */
export function fieldSkillState(run, pid) {
  const me = playerOf(run, pid)
  const skill = FIELD_SKILLS[me?.classId] ?? null
  if (!skill) return null
  const reason = fieldSkillBlock(run, pid)
  // (`spent` : en recharge — jamais vrai pour les rations, qui ne reviennent pas sur cet étage)
  const state = { skill, ready: !reason, spent: skill.kind !== 'rations' && Boolean(me.fieldSpent), reason }
  // (la télékinésie : ce qu'elle peut saisir, pour que l'écran le montre et laisse choisir)
  if (skill.kind === 'telekinesis' && !reason) state.targets = telekinesisTargets(run, pid).map(({ entity, ...target }) => target)
  return state
}

/** La valeur d'un rempart : { value, mapId } aujourd'hui, un nombre dans une ancienne sauvegarde (le prochain combat seulement). */
const shieldValue = (shield) => (typeof shield === 'number' ? shield : (shield?.value ?? 0))

/** Un effet de terrain posé sur `player`. Rien ne se cumule : le rempart garde le plus fort, le reste se remplace. */
function giveFieldBuff(player, key, value) {
  const buffs = player.fieldBuffs ?? {}
  const keep = key === 'shield' && buffs.shield && shieldValue(buffs.shield) > shieldValue(value) && buffs.shield.mapId === value.mapId
  player.fieldBuffs = { ...buffs, [key]: keep ? buffs.shield : value }
}

/**
 * `pid` lance le sort de terrain de sa classe. Rend { ok, kind, … } — ou { ok: false, reason }.
 * Le sort attend ensuite un combat, le campement ou un niveau (les rations de l'archer : un autre étage). `targetId` : pour la télékinésie, ce
 * qu'il saisit (un `id` de fieldSkillState().targets) ; sans lui, la cible la plus proche.
 */
export function useFieldSkill(run, pid, targetId = '') {
  const reason = fieldSkillBlock(run, pid)
  if (reason) {
    return { ok: false, reason }
  }
  const me = playerOf(run, pid)
  const skill = FIELD_SKILLS[me.classId]
  const stats = derivedStats(run, pid)
  const result = { ok: true, kind: skill.kind, skillId: skill.id }
  if (skill.kind === 'telekinesis') {
    const targets = telekinesisTargets(run, pid)
    const target = targetId ? targets.find((entry) => entry.id === targetId) : targets[0]
    if (!target) return { ok: false, reason: 'Hors de portée de ta télékinésie.' }
    const moved = castTelekinesis(run, pid, target)
    if (!moved.ok) return moved
    Object.assign(result, { target: target.kind, id: target.entity.id, from: moved.from, to: moved.to, ...(moved.lever ? { lever: moved.lever } : {}) })
  } else if (skill.kind === 'summon') {
    // un seul compagnon à la fois : relancé, le sort le remplace par un compagnon frais (le sort se
    // recharge après chaque combat, fuite comprise, pour toutes les classes)
    const kind = SUMMONS[skill.summon]
    const maxHp = Math.max(1, Math.round(stats.maxHp * kind.hp))
    const renewed = Boolean(me.summon)
    me.summon = { kind: kind.id, name: kind.name, hp: maxHp, maxHp, attack: Math.max(1, Math.round(stats.attack * kind.attack)), defense: stats.defense, guard: kind.guard }
    if (renewed) result.renewed = true
    appendLog(run, pid, renewed ? `${kind.name} reprend toutes ses forces.` : `${kind.name} se lève à tes côtés.`)
  } else if (skill.kind === 'revive') {
    const fallen = fallenAllies(run, pid)[0]
    if (fallen) {
      fallen.dead = false
      syncVitals(run, fallen.id, true)
      result.target = fallen.id
      appendLog(run, pid, `Tu relèves ${fallen.name}.`)
      writeLog(run, fallen.id, `${me.name} te relève !`)
    } else {
      // personne à relever : la résurrection se pose sur lui, pour le prochain combat
      giveFieldBuff(me, 'ward', true)
      result.ward = true
      appendLog(run, pid, 'Seconde vie : si tu tombes au prochain combat, tu te relèves.')
    }
  } else if (skill.kind === 'stealth') {
    me.stealth = { steps: FIELD_RULES.stealthSteps }
    appendLog(run, pid, `Tu te fonds dans l’ombre pour ${FIELD_RULES.stealthSteps} pas.`)
  } else if (skill.kind === 'rations') {
    // les rations de l'étage, d'un coup : rien à recharger, le compte de l'étage est fait (voir cookRations)
    const cooked = cookRations(run, pid)
    return { ...result, made: cooked.made, item: cooked.item?.id ?? null }
  } else if (skill.kind === 'shield' || skill.kind === 'anthem') {
    const allies = nearbyAllies(run, pid, FIELD_RULES.allyRange)
    const shield = skill.kind === 'shield'
    // (l'hymne tient tant qu'on reste sur cette carte : il retient laquelle)
    const anthem = { speed: FIELD_RULES.anthemSpeed, mana: FIELD_RULES.anthemMana, mapId: me.mapId }
    // (le rempart comme l'hymne tiennent tant qu'on reste sur cette carte : ils retiennent laquelle)
    const wall = (ratio) => ({ value: Math.round(stats.maxHp * ratio), mapId: me.mapId })
    giveFieldBuff(me, skill.kind, shield ? wall(FIELD_RULES.shieldSelf) : anthem)
    for (const ally of allies) {
      giveFieldBuff(ally, skill.kind, shield ? wall(FIELD_RULES.shieldAlly) : { ...anthem })
      writeLog(run, ally.id, shield ? `${me.name} te couvre d’un rempart à chaque combat, tant que tu restes sur cette carte.` : `L’hymne de ${me.name} te porte à chaque combat, tant que tu restes sur cette carte.`)
    }
    result.allies = allies.map((ally) => ally.id)
    appendLog(run, pid, shield ? 'Rempart : un bouclier te couvre à chaque combat, tant que tu restes sur cette carte.' : 'Hymne de marche : rapidité et mana à chaque combat, tant que tu restes sur cette carte.')
  }
  me.fieldSpent = true
  return result
}

/** Ce que `pid` a préparé sur le terrain entre dans son combat : bouclier, hymne, coup de la surprise. */
function takeFieldEffects(run, pid) {
  const me = playerOf(run, pid)
  const buffs = me.fieldBuffs ?? {}
  const effects = []
  // (un rempart d'une ancienne sauvegarde — un nombre — ne vaut que pour ce combat, comme avant)
  const shield = shieldValue(buffs.shield) > 0 && (typeof buffs.shield === 'number' || buffs.shield.mapId === me.mapId) ? buffs.shield : null
  if (shield) {
    effects.push({ id: uid('field'), type: 'shield', value: shieldValue(shield), turns: 99 })
  }
  // (un hymne d'une ancienne sauvegarde n'a pas de carte : il ne vaut que pour ce combat, comme avant)
  const anthem = buffs.anthem && (!buffs.anthem.mapId || buffs.anthem.mapId === me.mapId) ? buffs.anthem : null
  if (anthem) {
    effects.push({ id: uid('field'), type: 'buff', stat: 'speed', value: anthem.speed, turns: 99 })
    effects.push({ id: uid('field'), type: 'buff', stat: 'manaRegen', value: anthem.mana, turns: 99 })
  }
  // la seconde vie du guérisseur reste sur lui (elle joue s'il tombe pendant ce combat) ; l'hymne du
  // barde et le rempart du guerrier, tant qu'il ne quitte pas la carte
  me.fieldBuffs = { ...(buffs.ward ? { ward: true } : {}), ...(anthem?.mapId ? { anthem } : {}), ...(shield?.mapId ? { shield } : {}) }
  if (me.stealth) {
    delete me.stealth
    effects.push({ id: uid('field'), type: 'buff', stat: 'surprise', value: 1, turns: 2 })
  }
  return effects
}

/** Le premier coup porté par surprise est critique : vrai s'il l'était (l'effet est alors consommé). */
function takeSurprise(battle) {
  const index = battle.playerEffects.findIndex((effect) => effect.type === 'buff' && effect.stat === 'surprise')
  if (index < 0) return false
  battle.playerEffects.splice(index, 1)
  return true
}

/**
 * Le combat de `pid` est fini pour lui : son sort de terrain se recharge, ce qui valait « pour le prochain
 * combat » s'éteint. `fled` : il a fui — la furtivité de l'assassin, si elle était lancée, ne se recharge
 * pas (l'utilisateur, le 2026-12-11 : « s'il fuit d'un combat, son furtif (s'il est utilisé) ne reset pas »).
 */
function afterCombat(run, pid, { fled = false } = {}) {
  const me = run.players[pid]
  if (!me) return
  const kind = FIELD_SKILLS[me.classId]?.kind
  // (la résurrection du guérisseur ne revient pas après un combat : voir rechargeRevive)
  if (!(fled && kind === 'stealth') && kind !== 'revive') delete me.fieldSpent
  if (me.fieldBuffs?.ward) delete me.fieldBuffs.ward
}

/**
 * La résurrection du guérisseur revient : à son arrivée sur une autre carte, au campement, à la mort d'un
 * boss (voir REVIVE_RECHARGE_TEXT). Sans effet pour les autres classes.
 */
function rechargeRevive(me) {
  if (me && FIELD_SKILLS[me.classId]?.kind === 'revive') delete me.fieldSpent
}

/** `pid` quitte sa carte (pour une autre, ou pour le campement) : l'hymne du barde et le rempart du guerrier s'éteignent. */
function leaveMapEffects(me) {
  if (me?.fieldBuffs?.anthem) delete me.fieldBuffs.anthem
  if (me?.fieldBuffs?.shield) delete me.fieldBuffs.shield
}

/*
 * `me` arrive sur la carte `mapId`, venant d'une autre : un nouvel étage. Les rations préparées ailleurs
 * disparaissent de son sac (elles ne valent que sur l'étage où on les a faites), et la résurrection du
 * guérisseur revient. Rien ne change s'il revient sur la carte d'où il était parti (le campement, entre les deux).
 */
function arriveOnFloor(run, me, mapId) {
  if (!me) return
  spoilRations(run, me, mapId)
  if (me.floorMapId !== mapId) rechargeRevive(me)
  me.floorMapId = mapId
}

/** Les rations de `me` qui ne sont pas de l'étage `keepMapId` (null : aucune) disparaissent de son sac. */
function spoilRations(run, me, keepMapId) {
  const stale = (me.inventory ?? []).filter((item) => item.effect === 'ration' && item.floorMapId !== keepMapId)
  if (!stale.length) return
  me.inventory = me.inventory.filter((item) => !stale.includes(item))
  const count = stale.reduce((sum, item) => sum + (item.quantity ?? 1), 0)
  const text = count > 1 ? `Tes ${count} rations de l’étage passé se sont gâtées.` : 'Ta ration de l’étage passé s’est gâtée.'
  if (run.players?.[me.id] === me) appendLog(run, me.id, text)
}

/** La seconde vie du guérisseur : tombé en combat, il se relève sur place. Vrai si elle a joué. */
function wardSaves(run, pid) {
  const me = playerOf(run, pid)
  if (!me.fieldBuffs?.ward || !combatOf(run, pid)) return false
  delete me.fieldBuffs.ward
  me.hp = Math.max(1, Math.floor(derivedStats(run, pid).maxHp * FIELD_RULES.wardHp))
  appendLog(run, pid, 'Seconde vie : tu te relèves.')
  return true
}

/** L'ennemi éveillé contre la case (x, y), qui engagerait celui qui s'y tient — pas un ennemi endormi par une flèche. */
function noticingEnemyNextTo(run, x, y, mapId) {
  return ensureMapState(run, mapId).enemies.find((enemy) => enemy.alive && !enemy.lulled && !enemyInCombat(run, mapId, enemy.id) && Math.abs(enemy.x - x) + Math.abs(enemy.y - y) === 1) ?? null
}

/** Les ennemis endormis par une flèche se réveillent à leur heure. */
function wakeLulled(run, mapId, mapState, mapClock, now) {
  const sleepers = mapState.enemies.filter((enemy) => enemy.lulled)
  if (!sleepers.length) return
  mapClock.lulled ??= {}
  for (const enemy of sleepers) {
    if (!enemy.alive) {
      delete enemy.lulled
      delete mapClock.lulled[enemy.id]
      continue
    }
    // (l'horloge ne survit pas à un chargement : le sommeil repart alors pour sa durée entière)
    mapClock.lulled[enemy.id] ??= now + FIELD_RULES.sleepMs
    if (now < mapClock.lulled[enemy.id] || enemyInCombat(run, mapId, enemy.id)) continue
    delete mapClock.lulled[enemy.id]
    delete enemy.lulled
    delete enemy.pinnedBy
    enemy.asleep = false
  }
}

/** Revenu du campement par le portail d'un mage : la case où il se rouvre (le portail se referme au dernier retour). */
function magePortalLanding(run, pid, mapState) {
  const me = playerOf(run, pid)
  const at = me.hubReturnAt
  delete me.hubReturnAt
  if (!at) return null
  const gate = mapState.campPortal
  if (gate?.mage) {
    gate.away = gate.away.filter((id) => id !== pid)
    if (!gate.away.length) mapState.campPortal = null
  }
  return at
}

const SUMMON_GUARDS_FROM = new Set(['damage', 'control', 'execute', 'lifesteal'])

/*
 * Le compagnon d'un joueur (squelette, tréant) dans un combat. Il joue SON tour, à part : juste après
 * celui de son maître — que celui-ci ait agi, passé, ou perdu son tour (étourdi, temps écoulé) — et
 * avant que la main passe au joueur suivant ou aux ennemis. Pendant ce tour, `combat.actor` vaut
 * 'summon' et `combat.summonOf` nomme le maître ; personne d'autre n'agit. Il y porte un coup à
 * l'ennemi que vise son maître (`combat.summonActed` : c'est fait), puis la main passe. L'horloge
 * joue ce tour en deux temps (voir tickCombat) ; `runSummonTurn` le joue d'un trait.
 * Quand l'ennemi vise son maître, le compagnon peut s'interposer et encaisser à sa place (jamais une
 * attaque annoncée) : voir withSummon / summonGuards.
 * `summon.strikes` / `summon.guards` comptent ses coups et ses parades (l'écran les anime), `lastHit` / `lastTaken` leurs dégâts.
 */

/** Le compagnon de `pid` est-il en état de jouer dans ce combat ? */
function summonCanPlay(run, pid, combat) {
  const me = run.players[pid]
  return Boolean(me?.summon && !me.dead && combat.participants.includes(pid) && !combat.party?.[pid]?.down)
}

/** Le tour de `pid` vient de finir : son compagnon prend la main (vrai) — ou il n'en a pas (faux). */
function openSummonTurn(run, pid, combat) {
  if (!run.combats.includes(combat) || !summonCanPlay(run, pid, combat)) return false
  combat.actor = 'summon'
  combat.summonOf = pid
  delete combat.summonActed
  return true
}

/** Le compagnon dont c'est le tour agit : un coup sur l'ennemi que vise son maître. */
function summonActs(run, combat) {
  const pid = combat.summonOf
  combat.summonActed = true
  if (!summonCanPlay(run, pid, combat)) return
  if (isGroupCombat(combat)) focusCombat(run, pid)
  observeCombatAction(run, pid, 'summon', 'attack', run.players[pid].summon.name, () => {
    if (summonStrikes(run, pid, combat) && enemyDown(run, pid)) finishCombatVictory(run, pid)
  })
}

/** Fin du tour du compagnon : la main passe au joueur suivant ou aux ennemis. */
function closeSummonTurn(run, combat) {
  if (!run.combats.includes(combat) || combat.actor !== 'summon') return
  const pid = combat.summonOf
  delete combat.summonOf
  delete combat.summonActed
  if (isGroupCombat(combat)) {
    // (un duel qu'un allié a rejoint pendant ce tour : le maître, lui, a bien déjà joué)
    const entry = combat.participants.includes(pid) ? partyOf(combat)[pid] : null
    if (entry) entry.ready = true
    combat.actor = 'player'
    passHand(run, combat)
    return
  }
  combat.actor = 'enemy'
  combat.turn += 1
  startTurn(run, combat.participants[0])
}

/**
 * Le tour du compagnon en cours dans le combat de `pid`, d'un trait : il agit, puis la main passe.
 * (Sans effet si ce n'est pas le tour d'un compagnon.)
 */
export function runSummonTurn(run, pid) {
  const combat = combatOf(run, pid)
  if (!combat || combat.actor !== 'summon') return
  if (!combat.summonActed) summonActs(run, combat)
  closeSummonTurn(run, combat)
}

/** L'ennemi vise `pid` : son compagnon peut s'interposer. `skill` : la compétence jouée, null pour une attaque normale. */
function withSummon(run, pid, side, skill, action) {
  if (side !== 'enemy' || !playerOf(run, pid)?.summon) {
    return action()
  }
  return (!skill || SUMMON_GUARDS_FROM.has(skill.effect) ? summonGuards(run, pid, skill) : null) ?? action()
}

function summonStrikes(run, pid, battle) {
  const summon = playerOf(run, pid).summon
  if (!summon || battle.enemyHp <= 0) return false
  const mitigation = 100 / (100 + (battle.enemyStats.defense ?? 0) * 5)
  const raw = Math.max(1, Math.round(summon.attack * mitigation * (0.9 + Math.random() * 0.2)))
  const hit = takeDamage(battle.enemyHp, battle.enemyEffects, raw, battle.enemyStats, { ignoreAvoidance: true })
  battle.enemyHp = hit.hp
  summon.strikes = (summon.strikes ?? 0) + 1
  summon.lastHit = hit.damage
  appendLog(run, pid, `${summon.name} frappe ${battle.enemyName} (${hit.damage}).`)
  return true
}

function summonGuards(run, pid, skill) {
  const me = playerOf(run, pid)
  const battle = combatOf(run, pid)
  const summon = me.summon
  if (!summon || !battle || skill?.telegraph || skill?.qte || !chance(summon.guard)) return null
  const mitigation = 100 / (100 + (summon.defense ?? 0) * 5)
  const raw = Math.max(1, Math.round(foeAttack(battle, 0, 0) * (skill?.power ?? 1) * mitigation))
  summon.hp = Math.max(0, summon.hp - raw)
  summon.guards = (summon.guards ?? 0) + 1
  summon.lastTaken = raw
  if (skill) payEnemySkill(battle, skill)
  else battle.enemyAp = Math.max(0, battle.enemyAp - COMBAT_NORMAL_ATTACK_COST)
  appendLog(run, pid, `${summon.name} s’interpose et encaisse ${raw} à ta place.`)
  if (summon.hp <= 0) {
    me.summon = null
    appendLog(run, pid, `${summon.name} tombe.`)
  }
  return { ok: true, finished: false, guarded: true }
}

// ─── Hub inter-niveaux ────────────────────────────────────────────────────────

export function enterHub(run, pid, returnToMapId = null) {
  const me = playerOf(run, pid)
  if (me.snared) {
    return snaredAnswer()
  }
  me.phase = 'hub'
  me.hubReturnMapId = returnToMapId ?? null
  delete me.hubReturnAt
  // l'étage est fini (on n'y reviendra pas) : ses rations se gâtent
  if (!returnToMapId) spoilRations(run, me, null)
  delete me.burning
  delete me.stealth
  leaveMapEffects(me)
  // au campement, le sort de terrain se recharge (résurrection du guérisseur comprise) — sauf le portail
  // d'un mage d'une ancienne partie, qui l'y a mené
  if (me.classId !== 'mage') delete me.fieldSpent
  const mapName = currentMap(run, pid)?.name ?? 'zone inconnue'
  if (returnToMapId) {
    appendLog(run, pid, `Campement. Prépare-toi avant de continuer.`)
  } else {
    appendLog(run, pid, `Niveau terminé : ${mapName}. Vous vous reposez au campement.`)
  }
  return { ok: true, hub: true }
}

export function startNextLevel(run, pid) {
  const me = playerOf(run, pid)
  // Mode retour : l'joueur venait d'un portail secret → retour sur la map d'origine
  if (me.hubReturnMapId) {
    const targetMapId = me.hubReturnMapId
    const targetMap = MAPS[targetMapId]
    const originMapId = me.mapId
    me.hubReturnMapId = null
    me.phase = 'exploring'
    // Zone secrète : mémoriser l'origine pour que le portail de retour fonctionne — sauf si l'on vient
    // déjà d'une zone cachée (de la zone secrète vers la Salle des Enfers, en passant par le campement) :
    // la carte de retour reste celle de la campagne, sinon le portail de sortie ramènerait dans la zone même
    const originMap = MAPS[originMapId]
    if ((targetMap?.isSecret || targetMap?.isSecretRoom) && !(originMap?.isSecret || originMap?.isSecretRoom)) {
      me.returnMapId = originMapId
    }
    const targetState = ensureMapState(run, targetMapId)
    leaveMapEffects(me)
    me.mapId = targetMapId
    arriveOnFloor(run, me, targetMapId)
    const landing = magePortalLanding(run, pid, targetState) ?? targetState.start
    me.position = { x: landing.x, y: landing.y }
    noteArrival(run, targetMapId)
    revealAround(run, targetMapId, landing.x, landing.y, 2)
    appendLog(run, pid, `Arrivée dans ${targetMap?.name ?? targetMapId}.`)
    // entré dans la zone secrète après un détour par le campement : elle compte comme découverte
    noteHiddenArrival(run, me, targetMap)
    noteArrivalNews(run, me, targetMapId)
    return { ok: true, mapId: targetMapId }
  }

  const nextIndex = (me.mapIndex ?? 0) + 1
  if (nextIndex >= MAP_ORDER.length) {
    run.victory = true
    run.gameOver = true
    appendLog(run, pid, `Victoire : ${me.name} referme la faille d\'onyx.`)
    return { ok: true, ending: true }
  }
  const nextMapId = MAP_ORDER[nextIndex]
  me.mapIndex = nextIndex
  const nextState = ensureMapState(run, nextMapId)
  leaveMapEffects(me)
  me.mapId = nextMapId
  arriveOnFloor(run, me, nextMapId)
  const mapOrderIndex = MAP_ORDER.indexOf(nextMapId)
  if (mapOrderIndex >= 0) {
    me.mapIndex = mapOrderIndex
  }
  me.position = { ...nextState.start }
  me.phase = 'exploring'
  noteArrival(run, nextMapId)
  revealAround(run, nextMapId, nextState.start.x, nextState.start.y, 2)
  appendLog(run, pid, `Arrivée dans ${MAPS[nextMapId].name}.`)
  noteArrivalNews(run, me, nextMapId)
  return { ok: true, mapId: nextMapId }
}

export function nextLevelInfo(run, pid) {
  const me = playerOf(run, pid)
  if (me.hubReturnMapId) {
    const mapId = me.hubReturnMapId
    return { mapId, name: MAPS[mapId]?.name ?? 'la zone secrète', isReturn: true }
  }
  const nextIndex = (me.mapIndex ?? 0) + 1
  if (nextIndex >= MAP_ORDER.length) return null
  const mapId = MAP_ORDER[nextIndex]
  return { mapId, name: MAPS[mapId]?.name ?? mapId, isReturn: false }
}

export function navigateToMap(run, pid, mapId) {
  return transitionToMap(run, pid, mapId)
}

// ─── Nom affiché avec niveau d'amélioration ───────────────────────────────────

export function itemDisplayName(item) {
  if (!item) return ''
  const level = item.enhancementLevel ?? 0
  return level > 0 ? `${item.name} +${level}` : item.name
}

// ─── Forge d'amélioration ─────────────────────────────────────────────────────

function findItemAnywhere(run, pid, itemId) {
  const me = playerOf(run, pid)
  const inv = me.inventory.find((i) => i.id === itemId)
  if (inv) return inv
  for (const slot of ['weapon', 'armor', 'trinket']) {
    if (me.equipment[slot]?.id === itemId) return me.equipment[slot]
  }
  return null
}

function applyEnhancementStats(item) {
  const level = item.enhancementLevel ?? 0
  const baseAtk = item.baseAttack ?? item.attack
  const baseDef = item.baseDefense ?? item.defense
  const atkBonus = item.slot === 'weapon' ? 2 : item.slot === 'trinket' ? 1 : 0
  const defBonus = item.slot === 'armor' ? 2 : item.slot === 'trinket' ? 1 : 0
  item.attack = baseAtk + atkBonus * level
  item.defense = baseDef + defBonus * level
}

function upgradeCostsForItem(item) {
  const rarity = item.rarity ?? 'common'
  return UPGRADE_COSTS_BY_RARITY[rarity] ?? UPGRADE_COSTS
}

/** Jusqu'où la forge peut pousser cette pièce : +5, et +10 pour une pièce « Unique ». */
export function maxEnhancementLevel(item) {
  return upgradeCostsForItem(item ?? {}).length
}

// L'ultime palier (légendaire +4 -> +5) est le plus risqué à sécuriser : il faut
// 2 Éclats de stabilité au lieu d'un seul pour s'en protéger. Tous les autres cas
// (y compris mythique, dont la marge de progression est ailleurs) n'en coûtent qu'1.
function stabilityShardCostFor(item, currentLevel) {
  if (item.rarity === UNIQUE_RARITY) return currentLevel >= UNIQUE_RULES.doubleShardFrom ? 2 : 1
  return item.rarity === 'legendary' && currentLevel === 4 ? 2 : 1
}

/** Combien d'éclats de stabilité protègent la prochaine tentative de forge sur cette pièce. */
export function stabilityShardCost(item) {
  return item ? stabilityShardCostFor(item, item.enhancementLevel ?? 0) : 1
}

/**
 * Améliorer une pièce à l'enclume. Tout ce que la tentative demande est dépensé, qu'elle réussisse ou
 * non : l'or, les matériaux, les éclats de boss. Ratée, la pièce perd en plus un niveau — sauf si un
 * éclat de stabilité la protège (il est alors consommé).
 */
export function upgradeItem(run, pid, itemId, useStabilityShard = false) {
  const me = playerOf(run, pid)
  const closed = forgeRefusal(run, pid)
  if (closed) return { ok: false, reason: closed }
  const item = findItemAnywhere(run, pid, itemId)
  if (!item) return { ok: false, reason: 'Objet introuvable.' }
  if (item.kind !== 'equipment') return { ok: false, reason: 'Seuls les équipements peuvent être améliorés.' }
  const currentLevel = item.enhancementLevel ?? 0
  const maxLevel = maxEnhancementLevel(item)
  if (currentLevel >= maxLevel) return { ok: false, reason: `Amélioration maximale (+${maxLevel}) atteinte.` }

  const cost = upgradeCostsForItem(item)[currentLevel]
  // l'éclat protège d'un recul : là où l'amélioration ne peut pas échouer, il n'y a rien à protéger
  const wantsShard = Boolean(useStabilityShard) && (cost.successRate ?? 1) < 1
  const shardCost = stabilityShardCostFor(item, currentLevel)
  if (wantsShard && (me.materials.stability_shard ?? 0) < shardCost) {
    return { ok: false, reason: `${shardCost}× Éclat de stabilité requis pour protéger cette tentative.` }
  }

  if (me.gold < cost.goldCost) {
    return { ok: false, reason: `Or insuffisant — ${cost.goldCost} requis.` }
  }
  for (const [mat, qty] of Object.entries(cost.materials)) {
    if ((me.materials[mat] ?? 0) < qty) {
      return { ok: false, reason: `${qty}× ${MATERIAL_LABELS[mat]} requis.` }
    }
  }

  me.gold -= cost.goldCost
  for (const [mat, qty] of Object.entries(cost.materials)) {
    me.materials[mat] -= qty
  }

  if (currentLevel === 0) {
    item.baseAttack = item.attack
    item.baseDefense = item.defense
  }

  if (chance(cost.successRate)) {
    item.enhancementLevel = currentLevel + 1
    applyEnhancementStats(item)
    const name = itemDisplayName(item)
    appendLog(run, pid, `Forge réussie ! ${name} obtenu.`)
    return { ok: true, success: true, newLevel: item.enhancementLevel }
  }
  // raté : rien n'est rendu
  if (wantsShard) {
    me.materials.stability_shard -= shardCost
    applyEnhancementStats(item)
    const name = itemDisplayName(item)
    appendLog(run, pid, `Forge échouée — ${name} protégé par ${shardCost}× Éclat de stabilité (pas de rétrogradation).`)
    return { ok: true, success: false, protectedByShard: true, newLevel: item.enhancementLevel }
  }
  item.enhancementLevel = Math.max(0, currentLevel - 1)
  applyEnhancementStats(item)
  const name = itemDisplayName(item)
  appendLog(run, pid, `Forge échouée — rétrogradé à ${name}.`)
  return { ok: true, success: false, newLevel: item.enhancementLevel }
}

// Taux de réussite de la transcendance de rareté, par palier de destination.
// Passer mythique reste un vrai choix risqué : échec = matériaux perdus, rang conservé.
const RARITY_TRANSCENDENCE_SUCCESS_RATE = {
  uncommon: 1.00,
  rare: 1.00,
  epic: 0.90,
  legendary: 0.70,
  mythic: 0.50,
}

function rarityUpgradeCost(item) {
  const currentRarityIndex = RARITY_ORDER.indexOf(item.rarity ?? 'common')
  const nextRarityId = RARITY_ORDER[currentRarityIndex + 1]
  const successRate = RARITY_TRANSCENDENCE_SUCCESS_RATE[nextRarityId] ?? 1.00
  if (nextRarityId === 'mythic') {
    return { goldCost: 0, materials: { misty_heart: 1, boss_shard: 2 }, successRate }
  }
  if (nextRarityId === 'legendary') {
    return { goldCost: 0, materials: { boss_shard: 1 }, successRate }
  }
  return { goldCost: 0, materials: {}, successRate }
}

export function upgradeItemRarity(run, pid, itemId) {
  const me = playerOf(run, pid)
  const closed = forgeRefusal(run, pid)
  if (closed) return { ok: false, reason: closed }
  const item = findItemAnywhere(run, pid, itemId)
  if (!item) return { ok: false, reason: 'Objet introuvable.' }
  if (item.kind !== 'equipment') return { ok: false, reason: 'Seuls les équipements peuvent être élevés en rareté.' }
  if ((item.enhancementLevel ?? 0) < 5) return { ok: false, reason: "L'objet doit être +5 pour élever sa rareté." }

  const currentRarityIndex = RARITY_ORDER.indexOf(item.rarity)
  if (currentRarityIndex < 0 || currentRarityIndex >= RARITY_ORDER.length - 1) {
    return { ok: false, reason: 'Rareté maximale atteinte.' }
  }

  const cost = rarityUpgradeCost(item)
  if (me.gold < cost.goldCost) {
    return { ok: false, reason: `Or insuffisant — ${cost.goldCost} requis.` }
  }
  for (const [mat, qty] of Object.entries(cost.materials)) {
    if ((me.materials[mat] ?? 0) < qty) {
      return { ok: false, reason: `${qty}× ${MATERIAL_LABELS[mat]} requis.` }
    }
  }

  me.gold -= cost.goldCost
  for (const [mat, qty] of Object.entries(cost.materials)) {
    me.materials[mat] = (me.materials[mat] ?? 0) - qty
  }

  const newRarityId = RARITY_ORDER[currentRarityIndex + 1]

  if (!chance(cost.successRate)) {
    appendLog(run, pid, `Transcendance échouée — ${itemDisplayName(item)} reste ${RARITIES[item.rarity].label} (matériaux perdus).`)
    return { ok: true, success: false, newRarity: item.rarity }
  }

  const oldRarity = RARITIES[item.rarity]
  const newRarity = RARITIES[newRarityId]
  item.rarity = newRarityId
  const type = item.slot === 'weapon' ? item.weaponType : item.slot
  // Seule la recette correspondante peut créer un modèle réservé à la forge.
  assignGear(item, selectGear(type, newRarityId, gearFraction(item.id)))
  const rerolled = rollEquipmentPrimaryStats(item.slot, newRarityId, item.quality ?? 'good')
  item.baseAttack = rerolled.attack
  item.baseDefense = rerolled.defense
  item.enhancementLevel = 0
  applyEnhancementStats(item)
  item.bonusStats = null
  item.affixes = []
  applyRandomBonusesToItem(run, pid, item)
  item.value = Math.round((item.value ?? 0) * newRarity.valueMultiplier / (oldRarity.valueMultiplier || 1))
  const capBefore = item.sockets?.length ?? 0
  const capAfter = SOCKET_CAP_BY_RARITY[newRarityId] ?? capBefore
  if (capAfter > capBefore) {
    item.sockets = [...(item.sockets ?? []), ...new Array(capAfter - capBefore).fill(null)]
  }
  appendLog(run, pid, `Transcendance réussie ! ${itemDisplayName(item)} est maintenant ${newRarity.label}.`)
  return { ok: true, success: true, newRarity: newRarityId, affixes: item.affixes ?? [] }
}

export function upgradeCostInfo(run, pid, itemId) {
  const me = playerOf(run, pid)
  const item = findItemAnywhere(run, pid, itemId)
  if (!item || item.kind !== 'equipment') return null
  const level = item.enhancementLevel ?? 0
  if (level >= maxEnhancementLevel(item)) return null
  const cost = upgradeCostsForItem(item)[level]
  const canAfford = me.gold >= cost.goldCost &&
    Object.entries(cost.materials).every(([mat, qty]) => (me.materials[mat] ?? 0) >= qty)
  return { ...cost, canAfford }
}

export function rarityUpgradeCostInfo(run, pid, itemId) {
  const me = playerOf(run, pid)
  const item = findItemAnywhere(run, pid, itemId)
  if (!item || item.kind !== 'equipment') return null
  if ((item.enhancementLevel ?? 0) < 5) return null
  const currentRarityIndex = RARITY_ORDER.indexOf(item.rarity)
  // (une pièce « Unique » n'est pas dans l'ordre des raretés : rien au-dessus d'elle)
  if (currentRarityIndex < 0 || currentRarityIndex >= RARITY_ORDER.length - 1) return null
  const nextRarityId = RARITY_ORDER[currentRarityIndex + 1]
  const cost = rarityUpgradeCost(item)
  const canAfford = me.gold >= cost.goldCost &&
    Object.entries(cost.materials).every(([mat, qty]) => (me.materials[mat] ?? 0) >= qty)
  return { ...cost, canAfford, nextRarity: nextRarityId, requiresMistyHeart: nextRarityId === 'mythic' }
}

// ─── Pierres d'esprit (emplacements/sockets) ──────────────────────────────────
// Les pierres sont de vrais objets d'inventaire (kind: 'spirit_stone'), classées
// par rareté ; chacune roule ses propres bonus aléatoires à sa création. Les
// sertir peut les briser (perte définitive), avec un risque qui augmente avec
// leur rareté et le mode de difficulté (voir SPIRIT_STONE_SOCKET_SUCCESS_RATE).

function stoneValueForRarity(rarity) {
  const rarityData = RARITIES[rarity]
  return Math.round(40 * (rarityData?.valueMultiplier ?? 1))
}

function rollSpiritStoneBonuses(run, pid, rarity) {
  const me = playerOf(run, pid)
  const count = SPIRIT_STONE_BONUS_COUNT_BY_RARITY[rarity] ?? 1
  const rarityIndex = Math.max(0, RARITY_ORDER.indexOf(rarity))
  const scale = 1 + rarityIndex * 0.15 + (me.level ?? 1) * 0.01
  const bonusStats = {}
  const affixes = []
  // (le +1 PA ne vient que des pièces d'équipement, jamais d'une pierre)
  const pool = EQUIPMENT_BONUS_POOL.filter((entry) => !entry.gearOnly).map((entry) => ({ ...entry }))
  for (let i = 0; i < count; i += 1) {
    if (!pool.length) break
    const pickedId = weightedChoice(pool.map((entry) => ({ value: entry.id, weight: entry.weight ?? 1 })))
    const index = pool.findIndex((entry) => entry.id === pickedId)
    if (index < 0) continue
    const picked = pool.splice(index, 1)[0]
    const rolled = picked.min + Math.random() * (picked.max - picked.min)
    const value = picked.percent
      ? Number.parseFloat((rolled * scale).toFixed(3))
      : Math.max(1, Math.round(rolled * scale))
    bonusStats[picked.key] = (bonusStats[picked.key] ?? 0) + value
    affixes.push(picked.percent ? `+${Math.round(value * 100)}% ${picked.label}` : `+${value} ${picked.label}`)
  }
  return { bonusStats, affixes }
}

export function buildSpiritStone(run, pid, rarity) {
  const rarityData = RARITIES[rarity] ?? RARITIES.common
  const { bonusStats, affixes } = rollSpiritStoneBonuses(run, pid, rarity)
  return {
    id: uid('spirit_stone'),
    kind: 'spirit_stone',
    name: `Pierre d'esprit ${rarityData.label.toLowerCase()}`,
    rarity,
    bonusStats,
    affixes,
    identified: false,
    icon: SPIRIT_STONE_ICON,
    value: stoneValueForRarity(rarity),
  }
}

export function identifyXpCostForStone(stone) {
  return IDENTIFY_XP_COST_BY_RARITY[stone?.rarity] ?? IDENTIFY_XP_COST_BY_RARITY.common
}

// Révèle les bonus réels d'une pierre non identifiée contre de l'XP. Garde-fou :
// ne fait jamais redescendre le joueur de niveau (on ne ponctionne que l'XP
// courante du palier, jamais en dessous de 0), et refuse si l'XP est insuffisante.
// `how` : 'loupe' — avec une Loupe de sertisseur (fabriquée à la forge du campement), n'importe où et sans
// dépenser d'expérience ; une loupe par pierre. Sinon, chez l'esprit identificateur, contre de l'XP.
export function identifySpiritStone(run, pid, stoneItemId, how = 'xp') {
  const me = playerOf(run, pid)
  const stone = me.inventory.find((i) => i.id === stoneItemId && i.kind === 'spirit_stone')
  if (!stone) {
    return { ok: false, reason: 'Pierre introuvable.' }
  }
  if (stone.identified) {
    return { ok: false, reason: 'Cette pierre est déjà identifiée.' }
  }
  if (how === 'loupe') {
    if (combatOf(run, pid)) {
      return { ok: false, reason: 'Pas en plein combat.' }
    }
    if ((me.materials.jeweler_loupe ?? 0) < 1) {
      return { ok: false, reason: 'Il te faut une Loupe de sertisseur.' }
    }
    me.materials.jeweler_loupe -= 1
    stone.identified = true
    appendLog(run, pid, `${stone.name} identifiée à la loupe.`)
    return { ok: true, stone, cost: 0, loupe: true }
  }
  const cost = identifyXpCostForStone(stone)
  if (me.xp < cost) {
    return { ok: false, reason: `Expérience insuffisante (${cost} XP requis) — le PNJ refuse.` }
  }
  me.xp -= cost
  stone.identified = true
  appendLog(run, pid, `${stone.name} identifiée contre ${cost} XP.`)
  return { ok: true, stone, cost }
}

const LUNAR_SHRINE_BLESSING = {
  maxHpFlat: 45,
  attackFlat: 6,
  defenseFlat: 6,
  critChanceFlat: 0.02,
}

export function activateLunarShrine(run, pid) {
  const me = playerOf(run, pid)
  if (me.lunarBlessingReceived) {
    return { ok: false, reason: 'L\'autel est apaisé. Sa lumière ne répondra plus.' }
  }
  me.shrineBlessing ??= {}
  addBonuses(me.shrineBlessing, LUNAR_SHRINE_BLESSING)
  me.lunarBlessingReceived = true
  me.shrineFound = true
  appendLog(run, pid, 'L\'autel lunaire répond à votre présence : une bénédiction permanente vous imprègne.')
  return {
    ok: true,
    blessing: LUNAR_SHRINE_BLESSING,
    lines: [
      `+${LUNAR_SHRINE_BLESSING.maxHpFlat} PV max`,
      `+${LUNAR_SHRINE_BLESSING.attackFlat} Attaque`,
      `+${LUNAR_SHRINE_BLESSING.defenseFlat} Défense`,
      `+${Math.round(LUNAR_SHRINE_BLESSING.critChanceFlat * 100)}% Chance de critique`,
    ],
  }
}

// Un sertisseur itinérant (PNJ) est plus habile que le joueur au camp.
export const SOCKETER_NPC_SUCCESS_BONUS = 0.15

function socketSuccessRateFor(run, stoneRarity, atNpc = false) {
  const difficultyId = run.metadata?.difficulty ?? 'normal'
  const table = SPIRIT_STONE_SOCKET_SUCCESS_RATE[stoneRarity] ?? SPIRIT_STONE_SOCKET_SUCCESS_RATE.common
  const base = table[difficultyId] ?? table.normal
  return Math.min(1, base + (atNpc ? SOCKETER_NPC_SUCCESS_BONUS : 0))
}

export function socketInfoForItem(run, pid, itemId, options = {}) {
  const me = playerOf(run, pid)
  const item = findItemAnywhere(run, pid, itemId)
  if (!item || item.kind !== 'equipment') return null
  const cap = SOCKET_CAP_BY_RARITY[item.rarity] ?? 0
  const sockets = item.sockets ?? []
  return {
    sockets: sockets.map((socket) => (socket ? { ...socket } : null)),
    cap,
    canAddSocket: sockets.length < cap && (me.materials.spirit_chisel ?? 0) >= 1,
    chiselStock: me.materials.spirit_chisel ?? 0,
    availableStones: me.inventory
      .filter((i) => i.kind === 'spirit_stone')
      .map((stone) => ({ ...stone, successRate: socketSuccessRateFor(run, stone.rarity, options.atNpc) })),
  }
}

export function insertSpiritStone(run, pid, itemId, socketIndex, stoneItemId, options = {}) {
  const me = playerOf(run, pid)
  const closed = forgeRefusal(run, pid)
  if (closed) return { ok: false, reason: closed }
  const item = findItemAnywhere(run, pid, itemId)
  if (!item || item.kind !== 'equipment') return { ok: false, reason: 'Objet introuvable.' }
  const sockets = item.sockets ?? []
  if (socketIndex < 0 || socketIndex >= sockets.length) {
    return { ok: false, reason: 'Emplacement invalide.' }
  }
  if (sockets[socketIndex]) {
    return { ok: false, reason: 'Emplacement déjà occupé, retire la pierre en place avant.' }
  }
  const stoneIndex = me.inventory.findIndex((i) => i.id === stoneItemId && i.kind === 'spirit_stone')
  if (stoneIndex < 0) {
    return { ok: false, reason: 'Pierre introuvable.' }
  }
  const stone = me.inventory[stoneIndex]
  if (!stone.identified) {
    return { ok: false, reason: 'Cette pierre doit d\'abord être identifiée pour être sertie.' }
  }
  const successRate = socketSuccessRateFor(run, stone.rarity, options.atNpc)
  me.inventory.splice(stoneIndex, 1)

  if (!chance(successRate)) {
    appendLog(run, pid, `${stone.name} s'est brisée en tentant de la sertir sur ${itemDisplayName(item)}.`)
    return { ok: true, success: false, broken: true, stoneName: stone.name }
  }

  sockets[socketIndex] = { rarity: stone.rarity, bonusStats: stone.bonusStats, affixes: stone.affixes, name: stone.name }
  item.sockets = sockets
  appendLog(run, pid, `${stone.name} sertie sur ${itemDisplayName(item)}.`)
  return { ok: true, success: true }
}

export function removeSpiritStone(run, pid, itemId, socketIndex) {
  const closed = forgeRefusal(run, pid)
  if (closed) return { ok: false, reason: closed }
  const item = findItemAnywhere(run, pid, itemId)
  if (!item || item.kind !== 'equipment') return { ok: false, reason: 'Objet introuvable.' }
  const sockets = item.sockets ?? []
  if (!sockets[socketIndex]) {
    return { ok: false, reason: 'Emplacement déjà vide.' }
  }
  sockets[socketIndex] = null
  item.sockets = sockets
  appendLog(run, pid, `Pierre d'esprit retirée de ${itemDisplayName(item)} (perdue).`)
  return { ok: true }
}

export function addSocketToItem(run, pid, itemId) {
  const me = playerOf(run, pid)
  const closed = forgeRefusal(run, pid)
  if (closed) return { ok: false, reason: closed }
  const item = findItemAnywhere(run, pid, itemId)
  if (!item || item.kind !== 'equipment') return { ok: false, reason: 'Objet introuvable.' }
  const cap = SOCKET_CAP_BY_RARITY[item.rarity] ?? 0
  const sockets = item.sockets ?? []
  if (sockets.length >= cap) {
    return { ok: false, reason: `Plafond d'emplacements atteint pour cette rareté (${cap}).` }
  }
  if ((me.materials.spirit_chisel ?? 0) < 1) {
    return { ok: false, reason: 'Aucun Ciseau des esprits en stock.' }
  }
  me.materials.spirit_chisel -= 1
  item.sockets = [...sockets, null]
  appendLog(run, pid, `Nouvel emplacement de pierre d'esprit ouvert sur ${itemDisplayName(item)}.`)
  return { ok: true }
}
