/**
 * Palettes de grotte par biome. Chaque carte reste une caverne ; seule la
 * roche, l'eau et les touches de couleur changent pour donner son identité au lieu.
 *
 *   floor   : 4 tons du plus sombre au plus clair (sol)
 *   face    : 3 tons de la paroi verticale (bas → haut)
 *   rim     : arête éclairée en haut des parois
 *   top     : 2 tons du dessus de la roche
 *   deep    : cœur de roche (hors d'atteinte de la lumière)
 *   accent  : mousse, braises, cristaux… (taches au sol)
 *   water   : 3 tons (profond → reflet)
 *   ambient : teinte de la pénombre des zones déjà explorées
 */
const BIOMES = {
  cavern: {
    floor: ['#3a2c22', '#4a392b', '#5a4634', '#6b543f'],
    face: ['#2a1d16', '#4b3526', '#6a4c35'],
    rim: '#8f6b48',
    top: ['#1c1410', '#281c15'],
    deep: '#0b0806',
    accent: '#5c6b34',
    water: ['#10303a', '#1b4b57', '#6cc0c4'],
    ambient: [46, 40, 58],
  },
  ember: {
    floor: ['#33221c', '#452c22', '#563629', '#684433'],
    face: ['#261512', '#47231a', '#6b3524'],
    rim: '#a2562f',
    top: ['#1a100d', '#261713'],
    deep: '#0a0605',
    accent: '#c2571f',
    water: ['#3a1408', '#7a2b0c', '#ffb347'],
    ambient: [58, 36, 40],
  },
  crypt: {
    floor: ['#2b2a33', '#383743', '#464552', '#565562'],
    face: ['#1e1d26', '#34333f', '#4c4b5a'],
    rim: '#7a798c',
    top: ['#15141b', '#1e1d26'],
    deep: '#08080b',
    accent: '#7d7a5a',
    water: ['#0f2630', '#1a3f4c', '#7fb8c9'],
    ambient: [40, 42, 62],
  },
  obsidian: {
    floor: ['#221d2b', '#2d2638', '#3a3147', '#473c56'],
    face: ['#161220', '#2a2139', '#40325a'],
    rim: '#6d58a0',
    top: ['#100d17', '#181322'],
    deep: '#060509',
    accent: '#8a2f6b',
    water: ['#1a0f33', '#33205e', '#a67cff'],
    ambient: [42, 34, 66],
  },
  crystal: {
    floor: ['#1f2b36', '#293846', '#344757', '#415869'],
    face: ['#142029', '#253a49', '#37566b'],
    rim: '#6da3bd',
    top: ['#0e161d', '#152029'],
    deep: '#05090c',
    accent: '#4fd2e0',
    water: ['#0b2a3e', '#14506e', '#8fe6ff'],
    ambient: [34, 46, 70],
  },
  web: {
    floor: ['#28291f', '#35372a', '#434536', '#525443'],
    face: ['#1b1c14', '#303225', '#474a37'],
    rim: '#7c8060',
    top: ['#13140e', '#1b1c14'],
    deep: '#070805',
    accent: '#c9c8b4',
    water: ['#152a1c', '#24452e', '#8fd49a'],
    ambient: [40, 46, 48],
  },
}

// la Salle des Enfers : basalte noir, braises, lave
BIOMES.hell = {
  floor: ['#2a1614', '#3a1d18', '#4a251d', '#5c2f23'],
  face: ['#1c0d0c', '#3a1512', '#5a1f18'],
  rim: '#b0452a',
  top: ['#140909', '#1f0e0d'],
  deep: '#080404',
  accent: '#e0561f',
  water: ['#5a1606', '#b0380a', '#ffb347'],
  ambient: [64, 30, 30],
}

const RULES = [
  [/hell|enfer/, 'hell'],
  [/ember|ashen|foundry|colosseum|nether|cache/, 'ember'],
  [/catacomb|crypt|sanctum|archive|library|tutorial/, 'crypt'],
  [/obsidian|onyx|shadow|void|spire/, 'obsidian'],
  [/crystal|lunar|harbor|vault|hollow|echo/, 'crystal'],
  [/araign|soie|tiss|crocs|web/, 'web'],
]

const hexToRgb = (hex, gain = 1) => [1, 3, 5].map((i) => Math.min(255, parseInt(hex.slice(i, i + 2), 16) * gain))

const cache = new Map()

/** Palette (couleurs converties en triplets RVB) pour une carte donnée. */
export function biomeFor(mapId = '') {
  const name = RULES.find(([pattern]) => pattern.test(mapId))?.[1] ?? 'cavern'
  if (!cache.has(name)) {
    const raw = BIOMES[name]
    cache.set(name, {
      name,
      // les teintes sont écrites sombres (lisibles côte à côte) puis relevées ici
      floor: raw.floor.map((hex) => hexToRgb(hex, 1.3)),
      face: raw.face.map((hex) => hexToRgb(hex, 1.2)),
      rim: hexToRgb(raw.rim, 1.15),
      top: raw.top.map((hex) => hexToRgb(hex, 1.45)),
      deep: hexToRgb(raw.deep),
      accent: hexToRgb(raw.accent),
      water: raw.water.map((hex) => hexToRgb(hex, 1.25)),
      ambient: raw.ambient.map((value) => Math.round(value * 2)),
    })
  }
  return cache.get(name)
}
