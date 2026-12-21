/*
 * Les obstacles de la carte : ce qui barre un passage, et ce qui l'ouvre.
 *
 * Deux familles.
 *
 * 1. Ceux qu'on dégage à l'outil, en y passant du temps (OBSTACLE_WORKS) : éboulis, ronces, toile
 *    géante, grille rouillée, gué à combler, terre retournée. Ils se travaillent comme une ressource
 *    — même bouton, même jauge, même partage du temps à plusieurs (voir startHarvest dans le moteur) —
 *    et sont rangés avec elles dans `mapState.resources`. Tant qu'il tient, un obstacle occupe une
 *    case OBSTACLE_TILE : du sol pour le décor, un mur pour qui veut passer.
 *
 * 2. Ceux qui ont leur propre mécanisme (OBSTACLES, rangés dans `mapState.obstacles`) : pont à
 *    bâtir, pont-levis, pont de cordes, galerie obscure et son brasero, porte runique, rocher lourd,
 *    dalle et herse de pierre.
 *
 * 3. Les blocs qu'on pousse et qu'on tire sur un dallage, jusqu'à des plaques de pression qui
 *    déclenchent un mécanisme (BLOCK_KINDS, PUZZLE_RULES ; rangés dans `mapState.blocks` et
 *    `mapState.puzzles`).
 *
 * Un passage est « clé » (il coupe le chemin de la sortie) ou « à butin » (il ne cache que du
 * facultatif). Un passage clé s'ouvre toujours avec ce que tout le monde a sur soi — la pioche, la
 * hache, un levier ou un brasero à portée : on ne reste jamais bloqué (voir floorOpens dans le moteur).
 */
import { RESOURCE_TABLE } from './economy'

/** La case d'un obstacle debout : dessinée comme du sol, infranchissable. */
export const OBSTACLE_TILE = '%'

/**
 * Ce qui se dégage à l'outil. Mêmes champs qu'une ressource (data/economy.js), plus :
 *   obstacle : la case est fermée tant qu'il tient, et s'ouvre quand il cède
 *   verb     : ce que dit le bouton d'action (à la place du verbe de l'outil)
 *   cleared  : ce que lit dans son journal celui qui en vient à bout
 *   blast    : une explosion le balaie d'un coup
 *   burns    : le feu le consume d'un coup (explosion, jet de flammes)
 *   buried   : il n'occupe pas le passage ; il cache un coffre, qui sort de terre
 * Les temps sont ceux de l'outil de premier rang, en secondes ; chaque rang les raccourcit comme
 * pour une ressource. [Proposé par Claude : toutes ces valeurs.]
 */
export const OBSTACLE_WORKS = Object.freeze({
  rubble: Object.freeze({
    name: 'Éboulis',
    icon: '/assets/sprites/obstacles/rubble.svg',
    tool: 'pickaxe',
    verb: 'Dégager',
    seconds: 9,
    noise: 4,
    sound: 'pick',
    chips: [150, 140, 126],
    obstacle: true,
    blast: true,
    cleared: 'L’éboulis est dégagé : le passage est libre.',
    drops: [{ material: 'ore', min: 1, max: 2, chance: 0.5 }],
  }),
  brambles: Object.freeze({
    name: 'Ronces',
    icon: '/assets/sprites/obstacles/brambles.svg',
    tool: 'axe',
    verb: 'Trancher',
    seconds: 7,
    noise: 1,
    sound: 'chop',
    chips: [96, 142, 70],
    obstacle: true,
    burns: true,
    cleared: 'Les ronces sont tranchées : le passage est libre.',
    drops: [{ material: 'wood', min: 1, max: 1, chance: 0.5 }],
  }),
  web: Object.freeze({
    name: 'Toile géante',
    icon: '/assets/sprites/obstacles/web.svg',
    tool: 'axe',
    verb: 'Trancher',
    seconds: 5,
    noise: 0,
    sound: 'cut',
    chips: [226, 226, 232],
    obstacle: true,
    burns: true,
    cleared: 'La toile tombe en lambeaux : le passage est libre.',
    drops: [],
  }),
  grate: Object.freeze({
    name: 'Grille rouillée',
    icon: '/assets/sprites/obstacles/grate.svg',
    tool: 'pickaxe',
    verb: 'Forcer',
    seconds: 12,
    noise: 5,
    sound: 'pick',
    chips: [176, 110, 70],
    obstacle: true,
    cleared: 'La grille cède dans un grincement.',
    drops: [{ material: 'ore', min: 1, max: 1, chance: 0.5 }],
  }),
  // le gué : ce qu'on entasse dans l'eau quand on n'a pas de bois pour le pont
  ford: Object.freeze({
    name: 'Gué à combler',
    icon: '/assets/sprites/obstacles/ford.svg',
    tool: 'pickaxe',
    verb: 'Combler',
    seconds: 14,
    noise: 3,
    sound: 'pick',
    chips: [150, 140, 126],
    obstacle: true,
    water: true,
    cleared: 'Les pierres affleurent : on passe à gué.',
    drops: [],
  }),
  mound: Object.freeze({
    name: 'Terre retournée',
    icon: '/assets/sprites/obstacles/mound.svg',
    tool: 'shovel',
    verb: 'Creuser',
    seconds: 6,
    noise: 1,
    sound: 'dig',
    chips: [134, 96, 60],
    buried: true,
    cleared: 'La pelle heurte du bois : un coffre sort de terre.',
    drops: [],
  }),
})

/** Tout ce qui se travaille à l'outil sur la carte : les ressources, et les obstacles qu'on dégage. */
export const WORK_TABLE = Object.freeze({ ...RESOURCE_TABLE, ...OBSTACLE_WORKS })

/**
 * Les obstacles à mécanisme (`mapState.obstacles`).
 *   closed : la case qu'il occupe tant qu'il est fermé ('~' : de l'eau — ou de la lave — qu'un pont franchit)
 *   blocks : il barre le passage tant qu'il n'est pas ouvert
 */
export const OBSTACLES = Object.freeze({
  bridge: Object.freeze({ id: 'bridge', name: 'Pont à bâtir', verb: 'Bâtir', closed: '~', blocks: true }),
  drawbridge: Object.freeze({ id: 'drawbridge', name: 'Pont-levis', closed: '~', blocks: true }),
  rope: Object.freeze({ id: 'rope', name: 'Pont de cordes', closed: '~', blocks: false }),
  dark: Object.freeze({ id: 'dark', name: 'Galerie obscure', closed: OBSTACLE_TILE, blocks: true }),
  brazier: Object.freeze({ id: 'brazier', name: 'Brasero', verb: 'Prendre du feu', blocks: false }),
  rune_door: Object.freeze({ id: 'rune_door', name: 'Porte runique', verb: 'Ouvrir', closed: OBSTACLE_TILE, blocks: true }),
  slab: Object.freeze({ id: 'slab', name: 'Herse de pierre', closed: OBSTACLE_TILE, blocks: true }),
  rock: Object.freeze({ id: 'rock', name: 'Rocher lourd', closed: OBSTACLE_TILE, blocks: true }),
  plate: Object.freeze({ id: 'plate', name: 'Dalle', blocks: false }),
  // un mur comme les autres, qu'une énigme de plaques fait s'ouvrir
  secret_wall: Object.freeze({ id: 'secret_wall', name: 'Mur à mécanisme', closed: '#', blocks: true }),
})

/**
 * Les blocs qu'on pousse et qu'on tire, case par case (`mapState.blocks`). Ils sont lourds : ni une
 * bombe ni la Télékinésie ne les déplacent. Deux dessins, une seule règle.
 */
export const BLOCK_KINDS = Object.freeze({
  stone: Object.freeze({ id: 'stone', name: 'Bloc de pierre' }),
  crate: Object.freeze({ id: 'crate', name: 'Grosse caisse' }),
})

/**
 * Les énigmes de blocs et de plaques (`mapState.puzzles`). Décisions de l'utilisateur (prompt du
 * 2026-12-16, §4) : des blocs qu'on pousse ou qu'on tire, des plaques qui déclenchent un mécanisme
 * (herse, pont, mur, coffre), une rune qui remet tout en place, jamais de blocage.
 * [Proposé par Claude : tout ce qui suit.]
 *   - Un bloc ne quitte pas le dallage de son énigme (`puzzle.area`) : il ne barre jamais un couloir.
 *   - Une plaque « lourde » (`heavy`, un socle carré) ne s'enfonce que sous un bloc. Les autres
 *     s'enfoncent aussi sous un joueur, dès qu'on est plusieurs sur la carte. Chaque énigme a une
 *     plaque lourde : même à plusieurs, il faut pousser au moins un bloc ; seul, tous les blocs.
 *   - Toutes les plaques enfoncées en même temps : le mécanisme s'ouvre pour de bon.
 *   - La rune (hors du dallage, toujours accessible) ramène chaque bloc à sa place.
 *   drawnChance : sur une carte qui suit son plan dessiné, la chance d'avoir un dallage à énigme
 *   firstMap    : ceux de la toute première carte, qui en a toujours un, au plus près du départ — la
 *                 leçon (tirer, puis pousser) ; à défaut de mur libre, sa version où l'on ne fait que pousser
 *   startMin    : jamais à moins de tant de pas du départ
 */
export const PUZZLE_RULES = Object.freeze({
  drawnChance: 0.4,
  firstMap: Object.freeze(['lesson', 'nudge']),
  startMin: 3,
})

/**
 * Les dallages à énigme des cartes dessinées : posés là où le plan s'y prête, retournés au besoin.
 *   #  un mur du plan (il doit y être)     .  du sol libre, où l'on se tient pour pousser ou tirer
 *   :  dallage (le bloc y glisse)          X  bloc de pierre    Y  grosse caisse
 *   _  plaque     U  plaque lourde         e  le coffre qui sort du sol     *  la rune
 *   (espace)  peu importe
 * `from` : le rang de la première carte du parcours où il peut sortir.
 */
export const PUZZLE_PATTERNS = Object.freeze([
  // la leçon : le bloc est dos au mur — on le tire, puis on le pousse de côté sur la plaque
  Object.freeze({ id: 'lesson', from: 0, tiles: Object.freeze(['  ..', '#X:.', ' eU*']) }),
  // la même sans mur dans le dos du bloc : on le pousse deux fois
  Object.freeze({ id: 'nudge', from: 0, tiles: Object.freeze(['  ..', '.X:.', ' eU*']) }),
  // Les deux blocs se gênent. Il faut dégager une case avant de remplir l’angle.
  Object.freeze({ id: 'pair', from: 2, tiles: Object.freeze(['_XY', 'U::', '.*e']) }),
  Object.freeze({ id: 'elbow', from: 4, tiles: Object.freeze(['XU_', 'Y::', '.*e']) }),
  // Faire passer trois blocs par le centre sans condamner le retour vers la rune.
  Object.freeze({ id: 'trio', from: 8, tiles: Object.freeze(['U_:.', '_::.', 'YXX*', ' e  ']) }),
  Object.freeze({ id: 'cross', from: 10, tiles: Object.freeze([':__.', '::U.', 'XYX*', ' e  ']) }),
])

/**
 * Les règles des obstacles. [Proposé par Claude.]
 *   bridgeWood     : le bois que coûte un pont ; `coopBridgeWood` : celui d'un pont à bâtir à plusieurs,
 *                    où chacun ne peut apporter que `coopBridgeShare`
 *   torchSteps     : le nombre de pas que dure le feu pris à un brasero (c'est la torche du jeu)
 *   rockHelpers    : à plusieurs sur la carte, le rocher lourd demande un allié à cette distance du pousseur
 *   runeCarrier    : faute d'événement à remporter sur l'étage, un monstre porte la clé runique
 */
export const OBSTACLE_RULES = Object.freeze({
  bridgeWood: 3,
  coopBridgeWood: 6,
  coopBridgeShare: 3,
  torchSteps: 30,
  rockHelpReach: 1,
})

/**
 * Les passages clés : un obstacle en travers du chemin de la sortie.
 *   firstMap      : sur la toute première carte, toujours, et le plus simple (un éboulis)
 *   chance        : ailleurs, sur une carte du parcours sur deux (décision de l'utilisateur, 2026-12-09)
 *   nearMin       : le nombre de cases libres qu'il faut laisser du côté du départ (12 : quatre joueurs qui
 *                   arrivent ensemble y tiennent à trois pas l'un de l'autre — à 8, un recoin sur trente environ
 *                   les serrait côte à côte sur la première carte)
 *   startDistance : jamais à moins de tant de pas du départ
 *   lineMax       : une barrière en ligne (rivière, éboulement) ne dépasse pas tant de cases
 *   barrelChance  : devant un éboulis, un tonneau de poudre pour qui veut aller vite
 *   kinds         : ce qu'on peut tirer selon le rang de la carte (`from`), et son poids
 *   calm          : pas de passage clé sur un étage où le temps presse déjà (brume qui se referme, rituel)
 */
export const PASSAGE_RULES = Object.freeze({
  firstMap: 'rubble',
  chance: 0.5,
  nearMin: 12,
  startDistance: 3,
  lineMax: 8,
  barrelChance: 0.5,
  kinds: Object.freeze([
    Object.freeze({ kind: 'rubble', from: 0, weight: 3 }),
    Object.freeze({ kind: 'brambles', from: 1, weight: 3 }),
    Object.freeze({ kind: 'bridge', from: 1, weight: 3 }),
    Object.freeze({ kind: 'grate', from: 2, weight: 2, single: true }),
    Object.freeze({ kind: 'drawbridge', from: 3, weight: 2 }),
    Object.freeze({ kind: 'dark', from: 4, weight: 2, max: 3 }),
    Object.freeze({ kind: 'web', from: 13, weight: 5 }),
  ]),
  pressured: Object.freeze({ modifiers: Object.freeze(['thick_mist']), events: Object.freeze(['ritual', 'mist']) }),
})

/**
 * Les coffres enfouis : un tertre de terre retournée, presque invisible, qu'on déterre à la pelle.
 *   chance, secondChance : un par carte du parcours, parfois deux
 *   startDistance        : jamais à moins de tant de pas du départ
 *   rarity               : la rareté vers laquelle penche le coffre
 */
export const MOUND_RULES = Object.freeze({
  chance: 0.55,
  secondChance: 0.2,
  startDistance: 4,
  rarity: 'rare',
})

/**
 * Les recoins scellés des cartes dessinées : un cul-de-sac fermé par un obstacle qu'on dégage, un
 * coffre ou un filon au fond. Facultatif, toujours.
 *   chance    : la chance d'en avoir un sur une carte du parcours qui a un cul-de-sac
 *   veinShare : la part des recoins qui cachent un filon plutôt qu'un coffre
 */
export const NOOK_RULES = Object.freeze({
  chance: 0.5,
  veinShare: 0.35,
})
