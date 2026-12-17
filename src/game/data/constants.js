export const MAIN_LORE = `Aelys Nox est le dernier Cartographe du Voile. Son ordre a disparu quand le Cœur d'Onyx a été fracturé en sept éclats. Depuis, chaque région est recouverte d'une brume vivante qui dévore mémoires et royaumes. Aelys porte une marque qui révèle les zones oubliées mais attire aussi les seigneurs du Neant. Son serment: réunir les éclats, fermer les failles, et décider si le monde mérite encore d'être sauvé.`

export const DIFFICULTY_CONFIG = {
  normal: {
    id: 'normal',
    label: 'Normal',
    enemyHpMultiplier: 1,
    enemyDamageMultiplier: 1,
    enemyArmorMultiplier: 1,
    enemyTacticsMultiplier: 1,
    playerStatusMultiplier: 1,
    enemyStatusMultiplier: 1,
    xpMultiplier: 1,
    lootMultiplier: 1,
    permadeath: false,
  },
  hard: {
    id: 'hard',
    label: 'Difficile',
    enemyHpMultiplier: 1.28,
    enemyDamageMultiplier: 1.25,
    enemyArmorMultiplier: 1.1,
    enemyTacticsMultiplier: 1.16,
    playerStatusMultiplier: 0.93,
    enemyStatusMultiplier: 1.1,
    xpMultiplier: 1.2,
    lootMultiplier: 1.1,
    permadeath: false,
  },
  hardcore: {
    id: 'hardcore',
    label: 'Hardcore',
    enemyHpMultiplier: 1.65,
    enemyDamageMultiplier: 1.6,
    enemyArmorMultiplier: 1.25,
    enemyTacticsMultiplier: 1.32,
    playerStatusMultiplier: 0.75,
    enemyStatusMultiplier: 1.35,
    xpMultiplier: 1.35,
    lootMultiplier: 1.2,
    permadeath: true,
  },
}

export const RARITIES = {
  common: {
    id: 'common',
    label: 'Commun',
    color: '#b3bac5',
    powerMultiplier: 1,
    valueMultiplier: 1,
  },
  uncommon: {
    id: 'uncommon',
    label: 'Peu commun',
    color: '#4eba74',
    powerMultiplier: 1.22,
    valueMultiplier: 1.35,
  },
  rare: {
    id: 'rare',
    label: 'Rare',
    color: '#4ea5ff',
    powerMultiplier: 1.34,
    valueMultiplier: 1.7,
  },
  epic: {
    id: 'epic',
    label: 'Epique',
    color: '#a468ff',
    powerMultiplier: 1.55,
    valueMultiplier: 2.2,
  },
  legendary: {
    id: 'legendary',
    label: 'Legendaire',
    color: '#ffb347',
    powerMultiplier: 1.68,
    valueMultiplier: 3,
  },
  mythic: {
    id: 'mythic',
    label: 'Mythique',
    color: '#ff5d86',
    powerMultiplier: 1.85,
    valueMultiplier: 5,
  },
  // au-dessus du mythique, couleur de lave : seul Cerbère en laisse (voir data/uniques.js)
  unique: {
    id: 'unique',
    label: 'Unique',
    color: '#ff6a12',
    powerMultiplier: 2.1,
    valueMultiplier: 8,
  },
}

/** Les raretés qui se tirent au hasard et se transcendent, de la plus commune à la plus rare. */
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']

/** La rareté « Unique » n'est pas du lot : ni tirée, ni atteinte par transcendance. */
export const UNIQUE_RARITY = 'unique'

/** Toutes les raretés, pour trier et comparer. */
export const RARITY_RANKING = [...RARITY_ORDER, UNIQUE_RARITY]

/**
 * La marche sur la carte. Tout le monde marche à la même vitesse de base : un pas tous les `stepMs`,
 * que l'on maintienne la direction ou que l'on martèle la touche (l'utilisateur, le 2026-12-16).
 * Le bonus d'équipement « Vitesse de déplacement » raccourcit ce délai, jusqu'à `speedCap` au total
 * (au-delà, la marche devient incontrôlable sur téléphone). Il ne change que la marche : ni le
 * combat, ni la mèche des bombes, ni la récolte.
 * `tolerance` : l'avance que le moteur laisse à un pas (battement de l'horloge, à-coups du réseau) ;
 * elle n'accélère pas la marche, car le pas suivant attend d'autant.
 * Le pas de base : 253 ms. Il était de 190 ms, la cadence qu'avait la touche maintenue (valeur proposée
 * par Claude) ; l'utilisateur, le 2026-12-16 : « il faut réduire la vitesse de déplacement de 25% »,
 * soit 190 / 0,75. Avec le bonus d'équipement au plafond, on retrouve à peu près l'ancienne marche (195 ms).
 */
export const WALK_RULES = Object.freeze({ stepMs: 253, speedCap: 0.3, tolerance: 120 })

export const PLAYER_ASSET = '/assets/Entities/Characters/Body_A/Animations/Idle_Base/Idle_Down-Sheet.png'
export const KNIGHT_ASSET = "/assets/Entities/Npc's/Knight/Idle/Idle-Sheet.png"
export const ROGUE_ASSET = "/assets/Entities/Npc's/Rogue/Idle/Idle-Sheet.png"
export const WIZZARD_ASSET = "/assets/Entities/Npc's/Wizzard/Idle/Idle-Sheet.png"

export const SOLDIER_WARRIOR_ASSET = '/assets/Entities/Characters/Soldier/Warrior-Idle.png'
export const SOLDIER_ARCHER_ASSET = '/assets/Entities/Characters/Soldier/Archer-Idle.png'

