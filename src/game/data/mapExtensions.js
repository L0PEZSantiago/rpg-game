/*
 * Deuxièmes parties de carte, pour les campagnes à plusieurs.
 *
 * Une carte agrandie garde sa première partie telle quelle et reçoit, à sa droite, une deuxième
 * partie de la même taille : l'écran n'en montre qu'une à la fois et glisse de l'une à l'autre
 * quand on franchit le bord. Le moteur tire l'un de ces tracés, le retourne éventuellement
 * (mêmes variantes que les cartes), puis perce les passages dans le mur commun.
 *
 * Règles d'un tracé : 16 × 12 cases, un mur tout autour, toutes les cases de sol reliées entre
 * elles, et du sol dans la deuxième colonne pour que les passages soient courts.
 *   #  mur      .  sol      ~  eau (ou lave, selon le lieu) : on ne la traverse pas
 */
export const MAP_EXTENSION_WIDTH = 16
export const MAP_EXTENSION_HEIGHT = 12

export const MAP_EXTENSION_LAYOUTS = [
  // la caverne aux piliers
  [
    '################',
    '#..............#',
    '#...##.....~~..#',
    '#...#......~~..#',
    '#..........#...#',
    '#.....##...#...#',
    '#.....##.......#',
    '#..#...........#',
    '#..#....###....#',
    '#.......#......#',
    '#..............#',
    '################',
  ],
  // les deux salles
  [
    '################',
    '#......#.......#',
    '#......#.......#',
    '#..~...#...##..#',
    '#..~.......##..#',
    '#......#.......#',
    '###..###.......#',
    '#......#..~~...#',
    '#..........~...#',
    '#..##..#.......#',
    '#......#.......#',
    '################',
  ],
  // le lac souterrain
  [
    '################',
    '#..............#',
    '#....~~~~~.....#',
    '#...~~~~~~~....#',
    '#...~~~~~~~..#.#',
    '#....~~~~~...#.#',
    '#............#.#',
    '#..##..........#',
    '#..#.....##....#',
    '#........##....#',
    '#..............#',
    '################',
  ],
  // les galeries
  [
    '################',
    '#.....#........#',
    '#.....#..###...#',
    '#..#.....#.....#',
    '#..#.....#..#..#',
    '#..####.....#..#',
    '#...........#..#',
    '#..#..####.....#',
    '#..#.....#..~..#',
    '#........#..~..#',
    '#....#.........#',
    '################',
  ],
  // la salle effondrée
  [
    '################',
    '#...#..........#',
    '#..........##..#',
    '#.......#...#..#',
    '#..##...#......#',
    '#...#..........#',
    '#.......~~..#..#',
    '#..#....~~..#..#',
    '#..#...........#',
    '#......##......#',
    '#..............#',
    '################',
  ],
  // le carrefour
  [
    '################',
    '#......##......#',
    '#......##......#',
    '#..............#',
    '#...#......#...#',
    '###....~~....###',
    '###....~~....###',
    '#...#......#...#',
    '#..............#',
    '#......##......#',
    '#......##......#',
    '################',
  ],
]
