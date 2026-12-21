/*
 * Salles dessinées à la main, pour assembler des étages (voir assembleFloor dans le moteur).
 *
 * Une salle fait 6 × 4 cases. Quatre salles font une carte de 16 × 12 : un mur tout autour, et entre
 * les salles une bande de mur épaisse de deux cases, que le moteur perce de couloirs. Chaque région
 * garde son décor, ses monstres et l'arène de son boss ; seule la forme de l'étage change.
 *
 * Règles d'une salle :
 *   - ses « portes » sont du sol : au milieu de chaque côté (lignes 1 et 2 à gauche et à droite,
 *     colonnes 2 et 3 en haut et en bas) — un couloir peut donc toujours y arriver ;
 *   - tout son sol se tient d'un seul tenant ;
 *   - `arena` : une salle dégagée, où le boss de l'étage a la place de se battre.
 *   #  mur      .  sol      ~  eau (ou lave, selon le lieu) : on ne la traverse pas
 */
export const ROOM_WIDTH = 6
export const ROOM_HEIGHT = 4

export const ROOMS = [
  // la grande salle : rien ne gêne
  { id: 'hall', arena: true, tiles: ['......', '......', '......', '......'] },
  // quatre piliers
  { id: 'pillars', tiles: ['.#..#.', '......', '......', '.#..#.'] },
  // la salle aux angles murés
  { id: 'corners', arena: true, tiles: ['#....#', '......', '......', '#....#'] },
  // le bassin au milieu
  { id: 'pool', tiles: ['......', '..~~..', '..~~..', '......'] },
  // deux piliers en quinconce
  { id: 'stagger', tiles: ['......', '.#....', '....#.', '......'] },
  // le muret
  { id: 'wall', tiles: ['......', '..##..', '......', '......'] },
  // la voûte effondrée
  { id: 'collapsed', tiles: ['##..##', '......', '......', '......'] },
  // les mares dans les coins
  { id: 'marsh', tiles: ['~....~', '......', '......', '~....~'] },
  // les deux cloisons
  { id: 'screens', tiles: ['......', '.#..#.', '.#..#.', '......'] },
  // l'épine de roche
  { id: 'spine', tiles: ['......', '..#...', '...#..', '......'] },
  // les deux angles opposés
  { id: 'diagonal', tiles: ['#.....', '......', '......', '.....#'] },
  // les deux rigoles
  { id: 'trench', tiles: ['......', '.~~...', '...~~.', '......'] },
  // l'abside : une salle dégagée, deux angles arrondis
  { id: 'apse', arena: true, tiles: ['#....#', '......', '......', '......'] },
]

/*
 * Les zones : des salles bâties autour d'un obstacle, pour les étages assemblés.
 *
 * Même format qu'une salle (6 × 4), mais une zone est ORIENTÉE : elle est dessinée pour le quart en
 * haut à gauche de la carte, ses deux portes utiles à droite (lignes 1 et 2) et en bas (colonnes 2
 * et 3) ; le moteur la retourne pour les autres quarts. Son fond — le coin opposé aux portes — peut
 * donc être fermé : c'est là que se cachent coffres et filons.
 *
 * Règles d'une zone (vérifiées par tests/engine/obstacles.test.mjs) :
 *   - ses quatre cases de porte sont du sol, et tout son sol ordinaire ('.') les rejoint sans
 *     franchir un seul obstacle : une zone ne coupe jamais le chemin de la sortie ;
 *   - tout le reste se rejoint une fois ses obstacles ouverts.
 *
 *   #  mur     .  sol     ~  eau (ou lave)
 *   ,  sol réservé : un recoin fermé, la rigole d'un rocher — rien n'y est posé au hasard
 *   R  éboulis (pioche, ou bombe)      B  ronces (hache, ou feu)     W  toile géante (hache, ou feu)
 *   G  grille rouillée (pioche, ou son levier L)                     C  mur fissuré (une bombe)
 *   P  pont à bâtir (du bois)          Q  pont à bâtir à plusieurs   D  pont-levis (son levier L)
 *   F  pont de cordes : il se rompt derrière celui qui le passe
 *   N  galerie obscure                 T  brasero, où prendre du feu
 *   K  porte runique (la clé se gagne sur l'étage)
 *   O  rocher lourd, à pousser le long de sa rigole (:) jusqu'à la dalle _ : elle lève la herse H
 *   L  levier (du pont-levis ou de la grille de la zone)
 *   X  bloc de pierre, Y  grosse caisse : on les pousse et on les tire sur le dallage  :  de la zone
 *   _  plaque (dans une zone à blocs : un bloc l'enfonce, ou un joueur quand on est plusieurs)
 *   U  plaque lourde : un bloc, rien d'autre      *  la rune qui ramène les blocs à leur place
 *   toutes les plaques enfoncées : la herse H se lève, la passerelle E se déploie, le mur S
 *   s'ouvre, le coffre  e  sort du sol
 *   c  coffre      $  bourse      v  filon riche      g  la ressource rare de la région
 *   m  terre retournée (un coffre enfoui)     b  tonneau de poudre     ^  pieux
 *   M  monstre endormi                 t  arbre
 *
 *   from   : le rang de la première carte du parcours où la zone peut sortir (les combinaisons se
 *            compliquent carte après carte)
 *   coop   : seulement quand la campagne compte plusieurs joueurs
 *   danger : pas dans la salle où l'on arrive
 */
export const ZONES = [
  // l'éboulis : une réserve murée par un éboulement
  { id: 'cavein', from: 0, tiles: ['c,#...', ',,R...', '###...', '......'] },
  // le jardin : un arbre, de la terre retournée — rien de fermé
  { id: 'garden', from: 0, tiles: ['t.....', '.m....', '......', '......'] },
  // les ronces : un filon au fond d'un boyau envahi
  { id: 'thicket', from: 0, tiles: [',#....', 'g#....', ',B....', '##....'] },
  // la bourse tombée au milieu des pieux
  { id: 'spikes', from: 0, danger: true, tiles: ['$^....', '^.....', '......', '......'] },
  // la poudrière : un mur fissuré, et le tonneau trop loin de lui
  { id: 'powder', from: 1, tiles: ['c,C..b', 'v,#...', '###...', '......'] },
  // la rivière : la rive d'en face, un pont à bâtir
  { id: 'river', from: 1, tiles: ['c,~...', ',,P...', ',m~...', '~~....'] },
  // l'îlot : un coffre au milieu de l'eau
  { id: 'isle', from: 1, tiles: ['~~~...', '~cP...', '~~~...', '......'] },
  // la galerie de mine : un filon riche derrière l'éboulis, au bout d'un coude
  { id: 'mine', from: 1, tiles: [',,,R..', 'v##...', 'g#....', '##....'] },
  // le pont à bâtir à plusieurs
  { id: 'teambridge', from: 1, coop: true, tiles: ['c,~...', 'c,Q...', ',,~...', '~~....'] },
  // la geôle : une grille, et son levier de l'autre côté des barreaux
  { id: 'cell', from: 2, tiles: ['L,#...', 'c,G...', '###...', '......'] },
  // le pont de cordes : l'îlot où il mène, et l'éboulis par où l'on en ressort
  { id: 'ropes', from: 2, tiles: ['c,F...', ',,~...', '#R....', '......'] },
  // le rocher lourd : le pousser jusqu'à la dalle lève la herse
  { id: 'boulder', from: 2, until: 6, tiles: ['c,H...', '###...', '_:O...', '##....'] },
  // Après la leçon en ligne droite, deux virages obligent à repasser derrière le rocher.
  { id: 'switchback', from: 6, tiles: ['c,H...', '###:O.', '_:::..', '##....'] },
  // les deux haies : une réserve derrière deux rangs de ronces
  { id: 'hedge', from: 2, tiles: ['c,B,B.', 'm,###.', '###...', '......'] },
  // le donjon : un pont-levis dont le levier est dedans, une fissure derrière
  { id: 'keep', from: 3, tiles: ['L,~...', 'c,D...', ',,~...', '#C....'] },
  // la porte runique
  { id: 'runes', from: 3, tiles: ['c,#...', 'c,K...', '###...', '......'] },
  // la meute endormie sur son trésor
  { id: 'pack', from: 3, danger: true, tiles: ['cM....', 'MM....', '......', '......'] },
  // la crypte : une galerie obscure, un brasero à l'autre bout de la salle
  { id: 'crypt', from: 4, tiles: ['c,N..T', 'g,N...', '###...', '......'] },
  // l'écluse : dégager l'éboulis pour atteindre le levier du pont-levis
  { id: 'sluice', from: 5, tiles: ['L,R...', '###...', 'c,D...', '##....'] },
  // la chambre forte : deux coffres et un filon derrière un mur fissuré
  { id: 'vault', from: 6, tiles: ['c,,C..', 'c,v#..', '####..', '......'] },
  // le nid : des cocons derrière la toile
  { id: 'nest', from: 13, tiles: [',,W...', 'c,W...', '###...', '......'] },
  // la toile et l'ombre : une galerie obscure derrière une toile
  { id: 'darkweb', from: 14, tiles: ['c,N,W.', 'g,###.', '###.T.', '......'] },
  // ── blocs et plaques ──
  // (ce que ferme le mécanisme — herse H, passerelle E, mur S — ne se rejoint que par lui : jamais par
  //  le dallage, ni par un éboulis ou une toile qu'il suffirait de dégager)
  // le bloc au fond de son réduit : on ne peut que le tirer jusqu'à la plaque, qui lève la herse
  { id: 'drag', from: 1, tiles: ['c,H...', '###*..', 'X:U...', '##....'] },
  // la passerelle : un bloc poussé sur la plaque la déploie vers l'îlot
  { id: 'footbridge', from: 2, tiles: ['U:X...', '~~~*..', '~cE...', '~~....'] },
  // le baril : trop loin du mur fissuré d'une case — on le pousse, puis on l'allume
  { id: 'keg', from: 2, tiles: ['cC..b.', 'v#....', '##....', '......'] },
  // les jumeaux : un bloc à tirer, un bloc à pousser, deux plaques ; à deux, l'un tient la plaque ronde
  { id: 'twins', from: 3, tiles: ['ccH...', '###*..', 'XU_X..', '##....'] },
  // l'éboulis en travers : dégager d'abord, tirer ensuite
  { id: 'blocked', from: 4, tiles: ['cvH...', '###*..', 'XRU...', '##....'] },
  // le mur qui s'ouvre : rien n'annonce la chambre, derrière
  { id: 'hidden', from: 5, tiles: ['U#cgS.', ':###..', 'X*....', '......'] },
  // Deux blocs à extraire du coin, un seul couloir pour les amener aux plaques.
  { id: 'riser', from: 7, tiles: ['YX_U..', '#:::..', '##:e*.', '#.....'] },
  // les trois plaques
  { id: 'trio', from: 10, tiles: ['YX:...', ':X:*..', '__Ue..', '##....'] },
  // la toile en travers : la trancher, puis tirer le bloc
  { id: 'webbed', from: 13, tiles: ['cgH...', '##_U*.', 'YX:W..', '##....'] },
]

/** Les cases de porte d'une zone, dans son dessin (quart en haut à gauche) : à droite, puis en bas. */
export const ZONE_DOORS = Object.freeze([
  Object.freeze({ x: ROOM_WIDTH - 1, y: 1 }),
  Object.freeze({ x: ROOM_WIDTH - 1, y: 2 }),
  Object.freeze({ x: 2, y: ROOM_HEIGHT - 1 }),
  Object.freeze({ x: 3, y: ROOM_HEIGHT - 1 }),
])
