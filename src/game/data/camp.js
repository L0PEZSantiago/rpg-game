/*
 * Le campement et ses bâtiments. Ils sont communs à la campagne (`run.world.camp`) : à plusieurs,
 * tout le monde en profite et chacun peut apporter des matériaux.
 *
 * Un bâtiment s'ouvre (niveau 1) quand son artisan rejoint le campement — on le sauve de sa cage
 * sur une carte, ou on lui rend le service qu'il demande.
 * Il monte ensuite de niveau avec des matériaux, de plus en plus lointains : pas d'or. Le niveau 2
 * de la forge demande l'obsidienne de la carte 3, le niveau 3 le cristal de brume de la carte 6 :
 * ce sont eux qui ouvrent les recettes rares, puis épiques et légendaires (data/economy.js).
 */

export const BUILDING_MAX_LEVEL = 3

/**
 * Les artisans à ramener au campement.
 *   way     : 'rescue' (enfermé dans une cage : il faut la clé du geôlier) ou 'quest' (il demande des matériaux)
 *   fromMap : la première carte du parcours où on le croise (0 : la toute première) ; tant qu'il
 *             n'a pas rejoint le campement, on le retrouve sur chaque carte suivante
 *   wants   : ce qu'il demande (quête)
 *   caged / asks : ce qu'il dit sur la carte ; freed : ce que le groupe lit quand il rejoint le campement
 */
export const ARTISANS = Object.freeze({
  smith: Object.freeze({
    id: 'smith',
    // son image sur la carte (une planche de quatre images) et dans la fenêtre de dialogue
    sprite: '/assets/sprites/camp/artisan_smith.svg',
    portrait: '/assets/sprites/camp/artisan_smith_portrait.svg',
    name: 'Borin le Forgeron',
    building: 'forge',
    way: 'rescue',
    fromMap: 0,
    caged: 'Sors-moi de là ! Le geôlier rôde sur cet étage, la clé pend à sa ceinture. Ouvre cette cage et je rallume la forge de ton campement.',
    freed: 'Borin le Forgeron est libre : il rallume la forge du campement.',
  }),
  herbalist: Object.freeze({
    id: 'herbalist',
    // son image sur la carte (une planche de quatre images) et dans la fenêtre de dialogue
    sprite: '/assets/sprites/camp/artisan_herbalist.svg',
    portrait: '/assets/sprites/camp/artisan_herbalist_portrait.svg',
    name: 'Maëlle l’Herboriste',
    building: 'apothecary',
    way: 'rescue',
    fromMap: 1,
    caged: 'Par ici ! Un des monstres de l’étage garde la clé de cette cage. Libère-moi : j’installe mes fioles à ton campement.',
    freed: 'Maëlle l’Herboriste est libre : elle ouvre son apothicairerie au campement.',
  }),
  artificer: Object.freeze({
    id: 'artificer',
    // son image sur la carte (une planche de quatre images) et dans la fenêtre de dialogue
    sprite: '/assets/sprites/camp/artisan_artificer.svg',
    portrait: '/assets/sprites/camp/artisan_artificer_portrait.svg',
    name: 'Odran l’Artificier',
    building: 'workshop',
    way: 'quest',
    fromMap: 1,
    wants: Object.freeze({ saltpeter: 4 }),
    asks: 'Du salpêtre ! Ces parois en sont couvertes. Apporte-m’en quatre poignées et je monte mon atelier à ton campement : tu ne manqueras plus de bombes.',
    // (ce qu'il dit quand on revient le voir les mains vides)
    again: 'Alors, ce salpêtre ? Il blanchit les parois, on ne voit que lui.',
    freed: 'Odran l’Artificier monte son atelier au campement.',
  }),
  // (carte, matériau et quantité proposés par Claude : l'éther ne se trouve qu'à partir de la troisième carte)
  enchanter: Object.freeze({
    id: 'enchanter',
    sprite: '/assets/sprites/camp/artisan_enchanter.svg',
    portrait: '/assets/sprites/camp/artisan_enchanter_portrait.svg',
    name: 'Ysolde l’Enchanteresse',
    building: 'enchanting',
    way: 'quest',
    fromMap: 2,
    wants: Object.freeze({ ether_drop: 6 }),
    asks: 'Mes runes se sont éteintes en chemin. Six gouttes d’éther les rallumeraient : apporte-les-moi, et je dresse ma table à ton campement. J’y referai les bonus de tes plus belles pièces.',
    again: 'L’éther perle sur les pierres de ces étages. Six gouttes, pas une de moins.',
    freed: 'Ysolde l’Enchanteresse dresse sa table d’enchantement au campement.',
  }),
})

export const ARTISAN_IDS = Object.freeze(Object.keys(ARTISANS))

/**
 * Les bâtiments.
 *   start   : le niveau au début d'une campagne (la tente est toujours là)
 *   artisan : celui qui l'ouvre en rejoignant le campement ; sans artisan (`build`), on le bâtit
 *   locked  : ce que dit son emplacement tant qu'il n'est pas ouvert
 *   levels  : pour chaque niveau, `cost` (ce qu'il faut apporter pour l'atteindre — rien pour le
 *             niveau 1 d'un bâtiment à artisan), `grants` (ce qu'il apporte, en quelques mots) et
 *             `batch` (le nombre de pièces que sort une fabrication, à partir de ce niveau)
 */
export const BUILDINGS = Object.freeze({
  tent: Object.freeze({
    id: 'tent',
    name: 'Tente',
    start: 1,
    maxLevel: 1,
    levels: Object.freeze({ 1: Object.freeze({ cost: Object.freeze({}), grants: 'Fiche, sac, repos, provisions' }) }),
  }),
  forge: Object.freeze({
    id: 'forge',
    name: 'Forge',
    start: 0,
    maxLevel: 3,
    artisan: 'smith',
    locked: 'Une forge éteinte. Son forgeron est prisonnier quelque part sur la route.',
    levels: Object.freeze({
      1: Object.freeze({ cost: Object.freeze({}), grants: 'Équipement peu commun, enclume, outils en fer' }),
      2: Object.freeze({ cost: Object.freeze({ ore: 14, wood: 8, obsidian_fragment: 4 }), grants: 'Équipement rare, outils en obsidienne' }),
      3: Object.freeze({ cost: Object.freeze({ obsidian_fragment: 12, ether_drop: 8, mist_crystal: 2, boss_shard: 2 }), grants: 'Équipement épique et légendaire, outils runiques' }),
    }),
  }),
  apothecary: Object.freeze({
    id: 'apothecary',
    name: 'Apothicaire',
    start: 0,
    maxLevel: 3,
    artisan: 'herbalist',
    locked: 'Un jardin en friche. L’herboriste est prisonnière quelque part sur la route.',
    levels: Object.freeze({
      1: Object.freeze({ cost: Object.freeze({}), grants: 'Potion de soin, élixir de mana' }),
      2: Object.freeze({ cost: Object.freeze({ herb: 12, mushroom: 4, resin: 4 }), grants: 'Potion majeure' }),
      3: Object.freeze({ cost: Object.freeze({ herb: 18, ether_drop: 8, mist_crystal: 2, boss_shard: 1 }), grants: 'Deux potions par fabrication', batch: 2 }),
    }),
  }),
  workshop: Object.freeze({
    id: 'workshop',
    name: 'Artificier',
    start: 0,
    maxLevel: 3,
    artisan: 'artificer',
    locked: 'Un établi vide. L’artificier cherche du salpêtre quelque part sur la route.',
    levels: Object.freeze({
      1: Object.freeze({ cost: Object.freeze({}), grants: 'Bombes' }),
      2: Object.freeze({ cost: Object.freeze({ saltpeter: 8, ore: 8, resin: 6 }), grants: 'Deux bombes par fabrication', batch: 2 }),
      3: Object.freeze({ cost: Object.freeze({ saltpeter: 14, obsidian_fragment: 8, boss_shard: 1 }), grants: 'Trois bombes par fabrication', batch: 3 }),
    }),
  }),
  // la table d'enchantement, à la place de l'ancien coffre commun (l'utilisateur, le 2026-12-17) : on y
  // refond les bonus d'une pièce avec une pierre de refonte (REFORGE_RULES, data/economy.js).
  // Coûts des niveaux 2 et 3 proposés par Claude.
  enchanting: Object.freeze({
    id: 'enchanting',
    name: 'Enchantement',
    start: 0,
    maxLevel: 3,
    artisan: 'enchanter',
    locked: 'Un socle de pierre nu. Une enchanteresse cherche de l’éther quelque part sur la route.',
    levels: Object.freeze({
      1: Object.freeze({ cost: Object.freeze({}), grants: 'Refondre les bonus d’une pièce' }),
      2: Object.freeze({ cost: Object.freeze({ ether_drop: 12, gem: 8, mist_crystal: 3 }), grants: 'Garder un bonus pendant la refonte' }),
      3: Object.freeze({ cost: Object.freeze({ mist_crystal: 10, ancient_bone: 8, boss_shard: 3 }), grants: 'Deux tirages, on garde le préféré' }),
    }),
  }),
})

export const BUILDING_IDS = Object.freeze(Object.keys(BUILDINGS))

/** À partir de quel niveau la table d'enchantement sait garder un bonus, puis montrer deux tirages. */
export const ENCHANTING_LEVELS = Object.freeze({ lock: 2, twoRolls: 3 })

/** Le rang d'outil le plus haut que la forge sait faire, selon son niveau (0 : rien). */
export const FORGE_TOOL_TIERS = Object.freeze([0, 2, 3, 4])

/**
 * Un campement neuf : la tente seule. `storage` : ce que contenait l'ancien coffre commun d'une
 * campagne d'avant la table d'enchantement — une vieille malle près de la tente, où l'on ne fait
 * plus que reprendre (jamais ranger) ; vide dans une campagne neuve.
 */
export function createCamp() {
  return {
    buildings: Object.fromEntries(BUILDING_IDS.map((id) => [id, { level: BUILDINGS[id].start, paid: {} }])),
    storage: [],
  }
}
