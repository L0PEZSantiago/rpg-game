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
