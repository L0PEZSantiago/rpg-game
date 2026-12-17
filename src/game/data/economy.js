/*
 * Ce qu'on récolte sur les cartes. Une ressource se récolte en un temps donné, pendant lequel le
 * personnage ne fait rien d'autre (voir startHarvest dans le moteur) : au bout de ce temps elle
 * libère son butin — un tirage de `drops` par charge. Décision de l'utilisateur (2026-12-10) : « par
 * temps (en sec) » plutôt que par nombre de coups, « 6 à 7 sec de récolte par ressource » avec les
 * outils de départ.
 *   tool    : l'outil de la ceinture qui la récolte (data/tools.js)
 *   verb    : ce que dit le bouton d'action devant elle (absent : le verbe de l'outil)
 *   seconds : le temps qu'elle demande avec l'outil de premier rang ; chaque rang le raccourcit
 *             (HARVEST_RULES.tierTime dans data/tools.js)
 *   minTier : le rang d'outil qu'elle demande (absent : le premier suffit)
 *   bare    : ce qui se passe sans l'outil, quand on peut s'en passer — `seconds` à mains nues, et les
 *             butins rares (`chance` < 1) tombent `rare` fois moins souvent : la plante est abîmée
 *   noise   : à cette distance (en pas), chaque coup d'outil réveille les monstres endormis ; 0 : aucun bruit
 *   sound   : le bruitage d'un coup (ui/audio/sfx.js) ; `chips` : la couleur des éclats qui volent
 *
 * Un butin ne tombe que là où son matériau existe (MATERIAL_ORIGINS plus bas) : sur les deux
 * premières cartes, une veine ne donne pas d'obsidienne et les herbes pas d'éther.
 */
export const RESOURCE_TABLE = {
  tree: {
    name: 'Arbre',
    icon: '/assets/Weapons/Wood/Wood.png',
    tool: 'axe',
    seconds: 6,
    noise: 3,
    sound: 'chop',
    chips: [150, 104, 58],
    drops: [
      { material: 'wood', min: 2, max: 4, chance: 1 },
      { material: 'resin', min: 1, max: 2, chance: 0.5 },
    ],
  },
  ore: {
    name: 'Veine de minerai',
    icon: '/assets/Weapons/Bone/Bone.png',
    tool: 'pickaxe',
    seconds: 7,
    noise: 4,
    sound: 'pick',
    chips: [150, 156, 170],
    drops: [
      { material: 'ore', min: 2, max: 4, chance: 1 },
      { material: 'obsidian_fragment', min: 1, max: 2, chance: 0.4 },
    ],
  },
  herb: {
    name: 'Herbes de brume',
    icon: '/assets/Weapons/Hands/Hands.png',
    tool: 'sickle',
    seconds: 6,
    bare: { seconds: 8, rare: 0.5 },
    noise: 0,
    sound: 'cut',
    chips: [110, 176, 96],
    drops: [
      { material: 'herb', min: 2, max: 3, chance: 1 },
      { material: 'ether_drop', min: 1, max: 2, chance: 0.35 },
    ],
  },
  saltpeter: {
    name: 'Paroi de salpêtre',
    icon: '/assets/Icons/materials/saltpeter.svg',
    tool: 'pickaxe',
    seconds: 6,
    noise: 2,
    sound: 'pick',
    chips: [226, 230, 214],
    drops: [
      { material: 'saltpeter', min: 2, max: 3, chance: 1 },
    ],
  },
  // ── Ce qui ne pousse que dans certaines régions (REGIONAL_NODES plus bas) ──────────────────
  mushroom: {
    name: 'Champignons de grotte',
    icon: '/assets/Icons/materials/mushroom.svg',
    tool: 'sickle',
    verb: 'Cueillir',
    seconds: 6,
    bare: { seconds: 8, rare: 0.5 },
    noise: 0,
    sound: 'cut',
    chips: [196, 150, 208],
    drops: [
      { material: 'mushroom', min: 1, max: 2, chance: 1 },
    ],
  },
  gem_vein: {
    name: 'Veine de gemmes',
    icon: '/assets/Icons/materials/gem.svg',
    tool: 'pickaxe',
    minTier: 2,
    seconds: 8,
    noise: 4,
    sound: 'pick',
    chips: [96, 214, 196],
    drops: [
      { material: 'gem', min: 1, max: 1, chance: 1 },
      { material: 'gem', min: 1, max: 1, chance: 0.35 },
    ],
  },
  mist_crystal: {
    name: 'Cristal de brume',
    icon: '/assets/Icons/materials/mist_crystal.svg',
    tool: 'pickaxe',
    minTier: 3,
    seconds: 10,
    noise: 3,
    sound: 'pick',
    chips: [170, 206, 240],
    drops: [
      { material: 'mist_crystal', min: 1, max: 1, chance: 1 },
    ],
  },
  bone_pile: {
    name: 'Ossements anciens',
    icon: '/assets/Icons/materials/ancient_bone.svg',
    tool: 'pickaxe',
    verb: 'Déterrer',
    minTier: 3,
    seconds: 9,
    noise: 2,
    sound: 'pick',
    chips: [226, 214, 184],
    drops: [
      { material: 'ancient_bone', min: 1, max: 1, chance: 1 },
      { material: 'bone_dust', min: 1, max: 2, chance: 0.5 },
    ],
  },
  silk_cocoon: {
    name: 'Cocon de soie',
    icon: '/assets/Icons/materials/queen_silk.svg',
    tool: 'sickle',
    verb: 'Trancher',
    minTier: 4,
    seconds: 12,
    noise: 3,
    sound: 'cut',
    chips: [236, 232, 244],
    drops: [
      { material: 'queen_silk', min: 1, max: 1, chance: 1 },
    ],
  },
}

export const MATERIAL_LABELS = {
  wood: 'Bois brut',
  resin: 'Résine vive',
  ore: 'Minerai brut',
  obsidian_fragment: 'Fragment d\'obsidienne',
  herb: 'Herbe de brume',
  ether_drop: 'Goutte d\'ether',
  saltpeter: 'Salpêtre',
  mushroom: 'Champignon de grotte',
  gem: 'Gemme brute',
  mist_crystal: 'Cristal de brume',
  ancient_bone: 'Os ancien',
  queen_silk: 'Soie royale',
  bone_dust: 'Poussière osseuse',
  boss_shard: 'Eclat de boss',
  misty_heart: 'Cœur brumeux',
  stability_shard: 'Éclat de stabilité',
  spirit_chisel: 'Ciseau des esprits',
  revive_charm: 'Idole de renaissance',
  resurrection_stone: 'Pierre de résurrection',
  jeweler_loupe: 'Loupe de sertisseur',
  reforge_stone_epic: 'Pierre de refonte épique',
  reforge_stone_legendary: 'Pierre de refonte légendaire',
  reforge_stone_mythic: 'Pierre de refonte mythique',
  reforge_stone_unique: 'Pierre de refonte unique',
  // (rangée à la ceinture, pas avec les matériaux : voir BELT_MATERIALS)
  bomb: 'Bombe',
}

/** Les matériaux qu'on porte à la ceinture d'outils : ils n'apparaissent pas dans la liste des matériaux. */
export const BELT_MATERIALS = Object.freeze(['bomb'])

/*
 * Les régions du parcours, et ce qu'on n'y trouve pas avant. `fromMap` : le rang de la première
 * carte de la région (0 : la toute première). Chaque palier de fabrication demande un matériau
 * de sa région (CRAFT_TIERS) : on ne forge pas du rare en restant sur la première carte.
 */
export const REGIONS = Object.freeze([
  Object.freeze({ id: 'ash', name: 'Terres de cendre', fromMap: 0 }),
  Object.freeze({ id: 'obsidian', name: 'Marches d’obsidienne', fromMap: 2 }),
  Object.freeze({ id: 'mist', name: 'Pays du Voile', fromMap: 5 }),
  Object.freeze({ id: 'shadow', name: 'Terres d’ombre', fromMap: 9 }),
  Object.freeze({ id: 'silk', name: 'Domaine de la Reine', fromMap: 13 }),
])

/**
 * D'où vient chaque matériau étagé : `fromMap`, le rang de la première carte où on en trouve, et
 * `instead`, ce qu'on ramasse à sa place plus tôt (un monstre, un coffre ou une veine qui en
 * donnerait d'ordinaire). Un matériau absent de cette table se trouve partout.
 */
export const MATERIAL_ORIGINS = Object.freeze({
  gem: Object.freeze({ fromMap: 1, instead: 'ore' }),
  obsidian_fragment: Object.freeze({ fromMap: 2, instead: 'ore' }),
  ether_drop: Object.freeze({ fromMap: 2, instead: 'herb' }),
  mist_crystal: Object.freeze({ fromMap: 5, instead: 'obsidian_fragment' }),
  ancient_bone: Object.freeze({ fromMap: 9, instead: 'bone_dust' }),
  queen_silk: Object.freeze({ fromMap: 13, instead: 'mist_crystal' }),
})

/** Le rang de la première carte où l'on trouve `material` (0 : partout). */
export const materialFromMap = (material) => MATERIAL_ORIGINS[material]?.fromMap ?? 0

/** Ce qu'on ramasse vraiment quand `material` tombe sur la carte de rang `mapIndex` : lui, ou ce qui le remplace si tôt. */
export function materialFoundAt(material, mapIndex) {
  let found = material
  for (let guard = 0; guard < 8 && MATERIAL_ORIGINS[found] && mapIndex < MATERIAL_ORIGINS[found].fromMap; guard += 1) {
    found = MATERIAL_ORIGINS[found].instead
  }
  return found
}

/**
 * Les paliers de fabrication : à partir de quelle carte un équipement de cette rareté peut se
 * forger. Une recette d'équipement demande toujours au moins un matériau de ce rang-là, et le
 * bâtiment au niveau qu'il faut (`camp` sur la recette).
 */
export const CRAFT_TIERS = Object.freeze({
  uncommon: Object.freeze({ fromMap: 0, forge: 1 }),
  rare: Object.freeze({ fromMap: 2, forge: 2 }),
  epic: Object.freeze({ fromMap: 5, forge: 3 }),
  legendary: Object.freeze({ fromMap: 13, forge: 3 }),
})

/** Ce que les marchands rachètent, à l'unité : les gemmes sont faites pour ça. */
export const MATERIAL_PRICES = Object.freeze({ gem: 45 })

/**
 * Les ressources de région, posées à la création d'un étage du parcours (jamais dans le tutoriel
 * ni les zones secrètes), en plus de celles que la carte dessine.
 *   fromMap      : le rang de la première carte où elle pousse
 *   chance       : la chance d'en avoir une (1 : il y en a toujours une — c'est le matériau du palier)
 *   secondChance : celle d'une seconde
 *   charges      : ce qu'elle porte
 *   wall         : elle pousse contre une paroi
 *   fog          : une de plus quand l'étage est noyé de brume épaisse
 * Une partie de carte ajoutée pour un joueur de plus reçoit elle aussi celles qui sont sûres.
 */
export const REGIONAL_NODES = Object.freeze([
  Object.freeze({ type: 'mushroom', fromMap: 0, chance: 0.75, secondChance: 0.35, charges: 2, wall: true }),
  Object.freeze({ type: 'gem_vein', fromMap: 1, chance: 0.45, secondChance: 0, charges: 2, wall: true }),
  Object.freeze({ type: 'mist_crystal', fromMap: 5, chance: 1, secondChance: 0.25, charges: 2, fog: true }),
  Object.freeze({ type: 'bone_pile', fromMap: 9, chance: 1, secondChance: 0.25, charges: 2 }),
  Object.freeze({ type: 'silk_cocoon', fromMap: 13, chance: 1, secondChance: 0.35, charges: 2, wall: true }),
])

/*
 * Les recettes. Chacune s'apprend dans un bâtiment du campement, à un niveau (`camp`) :
 *   - `category: 'camp'`  : on ne la fait qu'au campement, dans ce bâtiment ;
 *   - sans catégorie      : au campement, ou chez un artisan croisé sur une carte — il travaille
 *                           comme un bâtiment de niveau 1, et suit le niveau du campement au-delà ;
 *   - `category: 'runic'` : à une forge runique seulement (`runic: true` : là aussi, sans bâtiment).
 * Les coûts sont ceux qu'on paie : rien n'est multiplié après coup. Pour un équipement, `attack`
 * et `defense` sont ce que la fiche annonce — le bas de la plage « bonne facture » de sa rareté
 * (data/equipmentQuality.js) : la pièce forgée fait au moins cela.
 */
const FORGE = (level) => Object.freeze({ building: 'forge', level })

export const RECIPES = [
  // ── Tente ─────────────────────────────────────────────────────────────
  {
    id: 'recipe_torch',
    name: 'Torche runique',
    rarity: 'common',
    description: 'Éclaire les zones sombres.',
    category: 'camp',
    camp: { building: 'tent', level: 1 },
    materials: { wood: 2, resin: 1 },
    result: {
      kind: 'consumable',
      name: 'Torche runique',
      effect: 'torch',
      icon: '/assets/Icons/torche-runique.png',
      quantity: 1,
    },
  },
  {
    id: 'recipe_campfire',
    name: 'Feu de camp',
    rarity: 'common',
    description: 'Restaure tous les PV et tout le mana au camp.',
    category: 'camp',
    camp: { building: 'tent', level: 1 },
    materials: { wood: 3, resin: 2 },
    result: {
      kind: 'consumable',
      name: 'Feu de camp',
      effect: 'campfire',
      icon: '/assets/Icons/firecamp.png',
      quantity: 1,
    },
  },
  // ── Apothicaire ───────────────────────────────────────────────────────
  {
    id: 'recipe_health_potion',
    name: 'Potion de soin',
    rarity: 'common',
    description: 'Récupère 50 PV en combat.',
    category: 'camp',
    camp: { building: 'apothecary', level: 1 },
    materials: { herb: 2, resin: 1 },
    result: {
      kind: 'consumable',
      name: 'Potion de soin',
      effect: 'heal_50',
      icon: '/assets/Icons/life_potion.png',
      quantity: 1,
    },
  },
  {
    id: 'recipe_mana_elixir',
    name: 'Élixir de mana',
    rarity: 'common',
    description: 'Restaure 60 mana en combat.',
    category: 'camp',
    camp: { building: 'apothecary', level: 1 },
    materials: { herb: 2, mushroom: 2 },
    result: {
      kind: 'consumable',
      name: 'Élixir de mana',
      effect: 'mana_60',
      icon: '/assets/Icons/mana_potion.png',
      quantity: 1,
    },
  },
  {
    id: 'recipe_major_potion',
    name: 'Potion majeure',
    rarity: 'uncommon',
    description: 'Soin rapide en combat.',
    // (au campement comme chez l'artisan de passage : l'apothicaire l'apprend au niveau 2)
    camp: { building: 'apothecary', level: 2 },
    materials: { herb: 4, mushroom: 1, resin: 1 },
    result: {
      kind: 'consumable',
      name: 'Potion majeure',
      effect: 'heal_80',
      quantity: 1,
    },
  },
  // ── Artificier ────────────────────────────────────────────────────────
  {
    id: 'recipe_bomb',
    name: 'Bombe',
    rarity: 'uncommon',
    description: 'Fait sauter les murs fissurés. Mèche de trois pas.',
    category: 'camp',
    camp: { building: 'workshop', level: 1 },
    materials: { saltpeter: 2, ore: 1, resin: 1 },
    result: {
      kind: 'material',
      material: 'bomb',
      name: 'Bombe',
      icon: '/assets/Icons/tools/bomb.svg',
      quantity: 1,
    },
  },
  /*
   * ── Forge : l'équipement, un palier par niveau ────────────────────────
   * Armes : une recette par palier, la même pour tout le monde. Chacune donne une arme de la classe
   * de celui qui forge (`weaponType: 'class'`, voir recipesFor dans le moteur) : personne n'a un
   * palier de plus ou de moins que les autres. Armures et bijoux vont à toutes les classes.
   */
  // Peu commun — niveau 1, matériaux de la première région
  {
    id: 'recipe_class_weapon_uncommon',
    name: 'Arme d’apprenti',
    rarity: 'uncommon',
    description: 'Une arme de ta classe, simple et sûre.',
    camp: FORGE(1),
    materials: { ore: 5, wood: 4 },
    result: {
      kind: 'equipment',
      slot: 'weapon',
      baseName: 'Arme d’apprenti',
      attack: 10,
      defense: 0,
      value: 130,
      rarity: 'uncommon',
      weaponType: 'class',
    },
  },
  {
    id: 'recipe_studded_vest',
    name: 'Gambison clouté',
    rarity: 'uncommon',
    description: 'Du cuir, de la toile et quelques clous : une armure de route.',
    camp: FORGE(1),
    materials: { wood: 5, resin: 2, bone_dust: 2 },
    result: {
      kind: 'equipment',
      slot: 'armor',
      baseName: 'Gambison clouté',
      attack: 0,
      defense: 10,
      value: 120,
      rarity: 'uncommon',
      icon: '/assets/Weapons/Hands/Hands.png',
    },
  },
  {
    id: 'recipe_bone_amulet',
    name: 'Amulette d’os',
    rarity: 'uncommon',
    description: 'Un os poli pendu à un lacet d’herbes.',
    camp: FORGE(1),
    materials: { bone_dust: 4, herb: 3 },
    result: {
      kind: 'equipment',
      slot: 'trinket',
      baseName: 'Amulette d’os',
      attack: 5,
      defense: 5,
      value: 120,
      rarity: 'uncommon',
      icon: '/assets/Icons/anneau.png',
    },
  },
  // Rare — niveau 2, obsidienne et éther des Marches d'obsidienne (carte 3)
  {
    id: 'recipe_class_weapon_rare',
    name: 'Arme de maître',
    rarity: 'rare',
    description: 'Une arme de ta classe, équilibrée par un maître artisan.',
    camp: FORGE(2),
    materials: { ore: 6, wood: 4, obsidian_fragment: 3 },
    result: {
      kind: 'equipment',
      slot: 'weapon',
      baseName: 'Arme de maître',
      attack: 14,
      defense: 0,
      value: 190,
      rarity: 'rare',
      weaponType: 'class',
    },
  },
  {
    id: 'recipe_bark_armor',
    name: 'Armure d\'écorce',
    rarity: 'rare',
    description: 'Armure polyvalente légère.',
    camp: FORGE(2),
    materials: { wood: 8, resin: 3, ether_drop: 2 },
    result: {
      kind: 'equipment',
      slot: 'armor',
      baseName: 'Armure d\'écorce',
      attack: 0,
      defense: 15,
      value: 230,
      rarity: 'rare',
      icon: '/assets/Weapons/Hands/Hands.png',
    },
  },
  {
    id: 'recipe_obsidian_ring',
    name: 'Anneau d’obsidienne',
    rarity: 'rare',
    description: 'Une gemme sertie dans un cercle de verre noir.',
    camp: FORGE(2),
    materials: { obsidian_fragment: 3, ether_drop: 2, gem: 1 },
    result: {
      kind: 'equipment',
      slot: 'trinket',
      baseName: 'Anneau d’obsidienne',
      attack: 8,
      defense: 8,
      value: 220,
      rarity: 'rare',
      icon: '/assets/Icons/anneau.png',
    },
  },
  {
    id: 'recipe_spirit_chisel',
    name: 'Ciseau des esprits',
    rarity: 'rare',
    description: 'Ouvre un nouvel emplacement de pierre d\'esprit sur un équipement, en forge.',
    camp: FORGE(2),
    materials: { ore: 6, obsidian_fragment: 3, bone_dust: 3 },
    result: {
      kind: 'material',
      material: 'spirit_chisel',
      quantity: 1,
      icon: '/assets/Icons/spirit_chisel.svg',
    },
  },
  // Épique — niveau 3, cristal de brume du Pays du Voile (carte 6)
  {
    id: 'recipe_class_weapon_epic',
    name: 'Arme runique',
    rarity: 'epic',
    description: 'Une arme de ta classe, gravée de runes du Voile.',
    camp: FORGE(3),
    materials: { ore: 8, obsidian_fragment: 5, ether_drop: 3, mist_crystal: 2 },
    result: {
      kind: 'equipment',
      slot: 'weapon',
      baseName: 'Arme runique',
      attack: 19,
      defense: 0,
      value: 300,
      rarity: 'epic',
      weaponType: 'class',
    },
  },
  {
    id: 'recipe_bastion_plate',
    name: 'Plastron bastion',
    rarity: 'epic',
    description: 'Armure défensive lourde.',
    camp: FORGE(3),
    materials: { ore: 10, obsidian_fragment: 5, bone_dust: 4, mist_crystal: 2 },
    result: {
      kind: 'equipment',
      slot: 'armor',
      baseName: 'Plastron bastion',
      attack: 0,
      defense: 19,
      value: 330,
      rarity: 'epic',
      icon: '/assets/Weapons/Hands/Hands.png',
    },
  },
  {
    id: 'recipe_mist_talisman',
    name: 'Talisman de brume',
    rarity: 'epic',
    description: 'Un cristal où la brume tourne encore.',
    camp: FORGE(3),
    materials: { ether_drop: 5, gem: 2, mist_crystal: 3 },
    result: {
      kind: 'equipment',
      slot: 'trinket',
      baseName: 'Talisman de brume',
      attack: 10,
      defense: 10,
      value: 320,
      rarity: 'epic',
      icon: '/assets/Icons/anneau.png',
    },
  },
  {
    id: 'recipe_stability_shard',
    name: 'Éclat de stabilité',
    rarity: 'epic',
    description: 'Évite le recul d\'un équipement quand la forge échoue.',
    // à la forge du campement, chez les artisans, et aussi à la forge runique (là, sans bâtiment)
    runic: true,
    camp: FORGE(3),
    materials: { boss_shard: 1, obsidian_fragment: 3, ether_drop: 2 },
    result: {
      kind: 'material',
      material: 'stability_shard',
      quantity: 1,
      icon: '/assets/Icons/stability_shard.svg',
    },
  },
  // Légendaire — niveau 3, soie royale du Domaine de la Reine (carte 14)
  {
    id: 'recipe_class_weapon_legendary',
    name: 'Arme du Voile',
    rarity: 'legendary',
    description: 'Une arme de ta classe, tissée de soie royale et trempée dans la brume.',
    camp: FORGE(3),
    materials: { obsidian_fragment: 8, mist_crystal: 4, ancient_bone: 3, queen_silk: 4, boss_shard: 2 },
    result: {
      kind: 'equipment',
      slot: 'weapon',
      baseName: 'Arme du Voile',
      attack: 24,
      defense: 0,
      value: 480,
      rarity: 'legendary',
      weaponType: 'class',
    },
  },
  {
    id: 'recipe_silk_harness',
    name: 'Harnois de soie royale',
    rarity: 'legendary',
    description: 'Des os anciens cousus de soie : léger, et plus dur que l’acier.',
    camp: FORGE(3),
    materials: { ore: 12, ancient_bone: 4, queen_silk: 4, boss_shard: 2 },
    result: {
      kind: 'equipment',
      slot: 'armor',
      baseName: 'Harnois de soie royale',
      attack: 0,
      defense: 24,
      value: 500,
      rarity: 'legendary',
      icon: '/assets/Weapons/Hands/Hands.png',
    },
  },
  {
    id: 'recipe_void_charm',
    name: 'Charme du vide',
    rarity: 'legendary',
    description: 'Relique legendaire de support.',
    camp: FORGE(3),
    materials: { ether_drop: 6, mist_crystal: 3, ancient_bone: 3, queen_silk: 3, boss_shard: 2 },
    result: {
      kind: 'equipment',
      slot: 'trinket',
      baseName: 'Charme du vide',
      attack: 12,
      defense: 12,
      value: 520,
      rarity: 'legendary',
      icon: '/assets/Icons/anneau.png',
    },
  },
  /*
   * La loupe qui identifie une pierre d'esprit sans passer par l'esprit identificateur (l'utilisateur, le
   * 2026-12-16 : « un item que l'on peut craft aussi, avec des minerais de fer, permettant d'identifier les
   * pierres à sertir » ; le minerai de fer est le Minerai brut. Coût et bâtiment proposés par Claude.)
   */
  {
    id: 'recipe_jeweler_loupe',
    name: 'Loupe de sertisseur',
    rarity: 'uncommon',
    description: 'Révèle les bonus d’une pierre d’esprit non identifiée, sans dépenser d’expérience. Une loupe par pierre.',
    category: 'camp',
    camp: FORGE(1),
    materials: { ore: 6 },
    result: {
      kind: 'material',
      material: 'jeweler_loupe',
      name: 'Loupe de sertisseur',
      icon: '/assets/Icons/materials/jeweler_loupe.svg',
      quantity: 1,
    },
  },
  // ── Recettes de la forge runique (`category: 'runic'` : elles ne se forgent que là) ──────────
  {
    id: 'recipe_boss_shard',
    name: 'Éclat de boss',
    rarity: 'epic',
    category: 'runic',
    description: 'Reforgé dans les runes, il sert à la forge comme ceux des boss.',
    materials: { obsidian_fragment: 4, ether_drop: 3 },
    result: {
      kind: 'material',
      material: 'boss_shard',
      quantity: 1,
      icon: '/assets/Icons/boss_shard.png',
    },
  },
  // (l'utilisateur, le 2026-12-16 : « convertir du minerai de fer en fragment d'obsidienne, 10 minerais pour 1 fragment »)
  {
    id: 'recipe_ore_to_obsidian',
    name: 'Fragment d’obsidienne',
    rarity: 'rare',
    category: 'runic',
    description: 'Dix minerais fondus dans les runes donnent un fragment d’obsidienne.',
    materials: { ore: 10 },
    result: {
      kind: 'material',
      material: 'obsidian_fragment',
      quantity: 1,
      icon: '/assets/Icons/materials/obsidian_fragment.svg',
    },
  },
]

/**
 * Les rations de route (l'utilisateur, le 2026-12-16 : « fabriquer des rations qui régénèrent de la vie et
 * de la mana (échangeables), uniquement utilisables dans l'étage dans lequel on les a créées. Une fois passé
 * le portail pour la prochaine map ou une map secrète, les rations disparaissent de l'inventaire. Possible de
 * fabriquer 4 rations »). On les prépare sur la carte, hors combat, `perFloor` au plus par joueur et par étage ;
 * elles rendent une part de la vie et du mana (en combat : 2 PA, comme une potion). Coût et soins proposés par Claude.
 */
export const RATIONS = Object.freeze({
  perFloor: 4,
  materials: Object.freeze({ herb: 2, wood: 1 }),
  hp: 0.3,
  mana: 0.3,
  name: 'Ration de route',
  icon: '/assets/Icons/materials/ration.svg',
  value: 4,
})

export const CONSUMABLES_SHOP = [
  {
    // à plusieurs seulement : relève un allié tombé (en se tenant contre son corps, ou en combat pour 3 PA)
    id: 'shop_resurrection_stone',
    name: 'Pierre de résurrection',
    price: 180,
    material: 'resurrection_stone',
    groupOnly: true,
    description: 'Relève un allié tombé, à la moitié de ses PV.',
  },
  {
    // chère : on les fabrique plutôt (salpêtre, minerai, résine)
    id: 'shop_bomb',
    name: 'Bombe',
    price: 120,
    material: 'bomb',
    icon: '/assets/Icons/tools/bomb.svg',
    description: 'Fait sauter les murs fissurés.',
    stock: 2,
  },
  {
    id: 'shop_potion',
    name: 'Potion de santé',
    price: 40,
    effect: 'heal_50',
    description: 'Rend 50 PV.',
  },
  {
    id: 'shop_mana',
    name: 'Elixir de mana',
    price: 50,
    effect: 'mana_60',
    description: 'Rend 60 mana.',
  },
  {
    id: 'shop_resist_tonic',
    name: 'Tonique de resistance',
    price: 75,
    effect: 'buff_resistance',
    description: 'Augmente la DEF de 24% pendant 3 tours.',
    stock: 2,
  },
  {
    id: 'shop_fury_draft',
    name: 'Fiole de furie',
    price: 77,
    effect: 'buff_damage',
    description: 'Augmente les degats de 24% pendant 3 tours.',
  },
  {
    id: 'shop_focus_oil',
    name: 'Huile de focus',
    price: 82,
    effect: 'buff_crit',
    description: 'Augmente Crit% et Crit DMG pendant 3 tours.',
    stock: 2,
  },
  {
    id: 'shop_recovery_kit',
    name: 'Kit de recuperation',
    price: 100,
    effect: 'heal_45_mana_35',
    description: 'Rend 45 PV et 35 mana.',
  },
  {
    id: 'shop_clarity_orb',
    name: 'Orbe de clarte',
    price: 86,
    effect: 'cleanse_and_guard',
    description: 'Retire les debuffs et confere un bouclier.',
    stock: 1,
  },
  {
    id: 'shop_vision_torch',
    name: 'Torche runique',
    price: 65,
    effect: 'vision_boost',
    description: '+1 case de vision pendant 14 pas.',
    stock: 2,
  },
]

export const RARITY_BONUS_RULES = {
  epic: { min: 1, max: 1 },
  legendary: { min: 1, max: 2, secondChance: 0.36 },
  mythic: { min: 3, max: 3 },
  unique: { min: 5, max: 5 },
}

/*
 * Les pierres de refonte : elles défont les bonus aléatoires d'une pièce et en tirent de nouveaux,
 * à la table d'enchantement du campement. Une pierre vaut pour les pièces de sa rareté et en dessous.
 *   rarities   : les raretés qui ont des bonus aléatoires (RARITY_BONUS_RULES), de la plus basse à la plus haute
 *   dropChance : la chance d'en trouver une sur un boss vaincu, et dans un coffre ouvert (l'utilisateur : 5 %)
 *   byMap      : la rareté de la pierre trouvée, selon le rang de la carte (`fromIndex` : 0 pour la première).
 *                Cartes 1 à 3, 4 à 8, 9 à 14, puis 15 et au-delà. Parts proposées par Claude.
 */
export const REFORGE_RULES = Object.freeze({
  rarities: Object.freeze(['epic', 'legendary', 'mythic', 'unique']),
  dropChance: 0.05,
  byMap: Object.freeze([
    Object.freeze({ fromIndex: 0, weights: Object.freeze({ epic: 85, legendary: 15 }) }),
    Object.freeze({ fromIndex: 3, weights: Object.freeze({ epic: 55, legendary: 35, mythic: 10 }) }),
    Object.freeze({ fromIndex: 8, weights: Object.freeze({ epic: 30, legendary: 40, mythic: 25, unique: 5 }) }),
    Object.freeze({ fromIndex: 14, weights: Object.freeze({ epic: 15, legendary: 35, mythic: 35, unique: 15 }) }),
  ]),
})

/** Le matériau qu'est la pierre de refonte de la rareté `rarity`. */
export function reforgeStoneKey(rarity) {
  return `reforge_stone_${rarity}`
}

/** Les parts des raretés de pierre à la carte de rang `mapIndex`. */
export function reforgeWeightsAt(mapIndex) {
  let weights = REFORGE_RULES.byMap[0].weights
  for (const step of REFORGE_RULES.byMap) {
    if (mapIndex >= step.fromIndex) weights = step.weights
  }
  return weights
}

export const EQUIPMENT_BONUS_POOL = [
  { id: 'bonus_hp', label: 'PV max', key: 'maxHpFlat', min: 12, max: 34, weight: 14 },
  { id: 'bonus_attack', label: 'Dégâts', key: 'attackFlat', min: 1, max: 5, weight: 11 },
  { id: 'bonus_defense', label: 'Armure', key: 'defenseFlat', min: 1, max: 4, weight: 12 },
  { id: 'bonus_crit', label: 'Chance crit', key: 'critChanceFlat', min: 0.02, max: 0.07, weight: 9, percent: true },
  { id: 'bonus_crit_damage', label: 'Dégâts crit', key: 'critDamageFlat', min: 0.05, max: 0.15, weight: 9, percent: true },
  { id: 'bonus_dodge', label: 'Chance esquive', key: 'dodgeChanceFlat', min: 0.02, max: 0.08, weight: 10, percent: true },
  { id: 'bonus_parry', label: 'Chance parade', key: 'parryChanceFlat', min: 0.02, max: 0.08, weight: 9, percent: true },
  { id: 'bonus_status', label: 'Chance desorienter', key: 'statusChanceFlat', min: 0.03, max: 0.1, weight: 8, percent: true },
  { id: 'bonus_resist', label: 'Résistance états', key: 'statusResistFlat', min: 0.03, max: 0.12, weight: 8, percent: true },
  { id: 'bonus_regen', label: 'Regen PV/tour', key: 'lifeRegenFlat', min: 1, max: 5, weight: 7 },
  { id: 'bonus_mana_regen', label: 'Regen mana/tour', key: 'manaRegenFlat', min: 2, max: 7, weight: 7 },
  // +1 PA, jamais plus, sur n'importe quelle pièce (l'utilisateur, le 2026-12-16 : « ajouter le bonus +1 PA, possible
  // de l'avoir dans chaque pièce »). Rare : un PA de plus, c'est une action de plus par tour. `fixed` : la valeur
  // ne suit ni la rareté ni le niveau ; `gearOnly` : les pierres d'esprit ne le donnent pas (trois pièces, trois PA
  // au plus). Poids proposé par Claude : environ une pièce épique sur 22, une légendaire sur 16, une mythique sur 7.
  { id: 'bonus_ap', label: 'PA', key: 'apFlat', min: 1, max: 1, weight: 5, fixed: true, gearOnly: true },
  // Vitesse de déplacement : on marche plus vite sur la carte, rien d'autre (l'utilisateur, le 2026-12-16).
  // Proposé par Claude : +4 à +8 % sur une pièce épique, jusqu'à +10 % sur une pièce unique (l'échelle des
  // raretés s'applique), poids de l'esquive ; le total est plafonné par WALK_RULES.speedCap. Les pierres
  // d'esprit le donnent aussi.
  { id: 'bonus_move_speed', label: 'Vitesse de déplacement', key: 'moveSpeedFlat', min: 0.04, max: 0.08, weight: 10, percent: true },
]

export const LOOT_BASES = {
  // Armes : chaque type a ses paliers, car une classe ne manie que les siens (voir weapons.js).
  weapon: [
    { name: 'Lame fendue', attack: 6, defense: 0, value: 60, weaponType: 'sword' },
    { name: 'Glaive du voile', attack: 7, defense: 1, value: 78, weaponType: 'sword' },
    { name: 'Espadon des cendres', attack: 10, defense: 1, value: 140, weaponType: 'sword' },
    { name: 'Hache d\'éclaireur', attack: 6, defense: 0, value: 64, weaponType: 'axe' },
    { name: 'Fendoir des catacombes', attack: 7, defense: 1, value: 96, weaponType: 'axe' },
    { name: 'Hache du fossoyeur', attack: 10, defense: 0, value: 136, weaponType: 'axe' },
    { name: 'Surin rouillé', attack: 6, defense: 0, value: 58, weaponType: 'dagger' },
    { name: 'Stylet du crépuscule', attack: 8, defense: 0, value: 92, weaponType: 'dagger' },
    { name: 'Griffe d\'os ancien', attack: 10, defense: 0, value: 115, weaponType: 'dagger' },
    { name: 'Dague de vide', attack: 11, defense: 0, value: 148, weaponType: 'dagger' },
    { name: 'Arc osseux', attack: 5, defense: 0, value: 88, weaponType: 'bow' },
    { name: 'Arc des ancêtres', attack: 8, defense: 1, value: 126, weaponType: 'bow' },
    { name: 'Arc long du guet', attack: 10, defense: 0, value: 142, weaponType: 'bow' },
    { name: 'Bâton de pèlerin', attack: 5, defense: 1, value: 62, weaponType: 'staff' },
    { name: 'Bâton des brumes', attack: 7, defense: 1, value: 96, weaponType: 'staff' },
    { name: 'Bâton d\'obsidienne', attack: 10, defense: 2, value: 144, weaponType: 'staff' },
    { name: 'Serpe émoussée', attack: 5, defense: 1, value: 60, weaponType: 'sickle' },
    { name: 'Faucille de gui', attack: 7, defense: 1, value: 94, weaponType: 'sickle' },
    { name: 'Faucille lunaire', attack: 10, defense: 1, value: 140, weaponType: 'sickle' },
    { name: 'Sceptre fêlé', attack: 5, defense: 1, value: 64, weaponType: 'scepter' },
    { name: 'Sceptre des veilleurs', attack: 7, defense: 1, value: 98, weaponType: 'scepter' },
    { name: 'Sceptre des ossements', attack: 9, defense: 2, value: 132, weaponType: 'scepter' },
    { name: 'Sceptre du Néant', attack: 11, defense: 1, value: 150, weaponType: 'scepter' },
    { name: 'Masse de pèlerin', attack: 5, defense: 1, value: 62, weaponType: 'mace' },
    { name: 'Masse de l’aube', attack: 7, defense: 2, value: 98, weaponType: 'mace' },
    { name: 'Marteau de la vigile', attack: 10, defense: 2, value: 144, weaponType: 'mace' },
    { name: 'Flûte d\'os', attack: 5, defense: 0, value: 60, weaponType: 'instrument' },
    { name: 'Luth des veillées', attack: 7, defense: 1, value: 96, weaponType: 'instrument' },
    { name: 'Harpe du voile', attack: 10, defense: 1, value: 142, weaponType: 'instrument' },
  ],
  armor: [
    { name: 'Cuir recousu', attack: 0, defense: 4, value: 58, icon: '/assets/Weapons/Hands/Hands.png' },
    { name: 'Plastron noirci', attack: 1, defense: 6, value: 82, icon: '/assets/Weapons/Hands/Hands.png' },
    { name: 'Armure nervuree', attack: 0, defense: 8, value: 110, icon: '/assets/Weapons/Hands/Hands.png' },
    { name: 'Armure de cristal brisé', attack: 1, defense: 11, value: 148, icon: '/assets/Weapons/Hands/Hands.png' },
    { name: 'Cuirasse des ombres', attack: 2, defense: 13, value: 190, icon: '/assets/Weapons/Hands/Hands.png' },
  ],
  trinket: [
    { name: 'Talisman fendu', attack: 2, defense: 2, value: 70, icon: '/assets/Icons/anneau.png' },
    { name: 'Anneau de cendre', attack: 3, defense: 1, value: 84, icon: '/assets/Icons/anneau.png' },
    { name: 'Idole des ruines', attack: 4, defense: 2, value: 122, icon: '/assets/Icons/anneau.png' },
    { name: 'Pendentif de cristal', attack: 5, defense: 4, value: 168, icon: '/assets/Icons/anneau.png' },
    { name: 'Sceau du vide', attack: 6, defense: 5, value: 210, icon: '/assets/Icons/anneau.png' },
    { name: 'Orbe d\'Onyx', attack: 8, defense: 6, value: 280, icon: '/assets/Icons/anneau.png' },
  ],
}

export const EQUIPMENT_SLOTS = ['weapon', 'armor', 'trinket']



