/**
 * Armes par classe : chaque classe ne manie que certains types d'armes, en solo comme à
 * plusieurs. Une arme d'un autre type se ramasse, se vend, se recycle ou s'échange, mais ne
 * s'équipe pas.
 */
const ICONS = '/assets/Icons/weapons'

export const WEAPON_TYPES = {
  sword: { id: 'sword', label: 'Épée', plural: 'épées', icon: `${ICONS}/sword.png` },
  axe: { id: 'axe', label: 'Hache', plural: 'haches', icon: `${ICONS}/axe.svg` },
  dagger: { id: 'dagger', label: 'Dague', plural: 'dagues', icon: `${ICONS}/dagger.svg` },
  bow: { id: 'bow', label: 'Arc', plural: 'arcs', icon: `${ICONS}/bow.png` },
  staff: { id: 'staff', label: 'Bâton', plural: 'bâtons', icon: `${ICONS}/staff.png` },
  sickle: { id: 'sickle', label: 'Faucille', plural: 'faucilles', icon: `${ICONS}/sickle.svg` },
  scepter: { id: 'scepter', label: 'Sceptre', plural: 'sceptres', icon: `${ICONS}/scepter.svg` },
  instrument: { id: 'instrument', label: 'Instrument', plural: 'instruments', icon: `${ICONS}/instrument.svg` },
  // réservée à une classe à venir (guérisseur) : aucune n'est encore mise en jeu
  mace: { id: 'mace', label: 'Masse', plural: 'masses', icon: `${ICONS}/mace.svg` },
}

/** Comment s'appelle une arme forgée, selon son type et son palier : « Épée de maître », « Luth runique ». */
const CRAFTED_WEAPON_NOUNS = {
  sword: 'Épée',
  axe: 'Hache',
  dagger: 'Dague',
  bow: 'Arc',
  staff: 'Bâton',
  sickle: 'Faucille',
  scepter: 'Sceptre',
  instrument: 'Luth',
  mace: 'Masse',
}
const CRAFTED_WEAPON_TIERS = { uncommon: 'd’apprenti', rare: 'de maître', epic: 'runique', legendary: 'du Voile' }

export function craftedWeaponName(weaponType, rarity) {
  const noun = CRAFTED_WEAPON_NOUNS[weaponType] ?? WEAPON_TYPES[weaponType]?.label ?? 'Arme'
  return `${noun} ${CRAFTED_WEAPON_TIERS[rarity] ?? 'forgée'}`
}

/** Les types d'armes que chaque classe manie. */
export const CLASS_WEAPON_TYPES = {
  warrior: ['sword', 'axe'],
  assassin: ['dagger'],
  archer: ['bow'],
  mage: ['staff'],
  druid: ['staff', 'sickle'],
  necromancer: ['scepter'],
  bard: ['instrument'],
  healer: ['mace', 'staff'],
}

/** Types mis en jeu par le butin et les marchands : ceux qu'au moins une classe manie. */
export const DROPPABLE_WEAPON_TYPES = Object.keys(WEAPON_TYPES).filter((type) =>
  Object.values(CLASS_WEAPON_TYPES).some((types) => types.includes(type)),
)

export function isWeapon(item) {
  return item?.kind === 'equipment' && item.slot === 'weapon'
}

/** Les classes qui manient ce type d'arme, dans l'ordre de la table. */
export function weaponWielders(weaponType) {
  return Object.keys(CLASS_WEAPON_TYPES).filter((classId) => CLASS_WEAPON_TYPES[classId].includes(weaponType))
}

/** Vrai si une classe peut équiper cet objet. Armures et bijoux vont à tout le monde. */
export function canWield(classId, item) {
  if (!isWeapon(item)) return true
  return (CLASS_WEAPON_TYPES[classId] ?? []).includes(item.weaponType)
}

/*
 * Avant les armes par classe, il n'y avait que trois types : melee, staff et bow. Les armes
 * de ces sauvegardes se reconnaissent à leur nom ; celles qu'on ne reconnaît pas (reliques
 * renommées) gardent leur famille, et l'ancienne « mêlée » devient une épée.
 */
const WEAPON_TYPE_BY_OLD_NAME = {
  // armes de départ
  'Epee de garnison': 'sword',
  'Dague de nuit': 'dagger',
  'Arc de frêne': 'bow',
  'Baton runique': 'staff',
  'Baton de seve': 'staff',
  'Baton d\'os': 'scepter',
  'Luth ferrugineux': 'instrument',
  // butin
  'Lame fendue': 'sword',
  'Glaive du voile': 'sword',
  'Fendoir des catacombes': 'axe',
  'Arc osseux': 'bow',
  'Griffe d\'os ancien': 'dagger',
  'Sceptre des ossements': 'scepter',
  'Arc des ancêtres': 'bow',
  'Dague de vide': 'dagger',
  // artisanat
  'Arc du traqueur': 'bow',
  'Dague osseuse': 'dagger',
  'Bâton rituel': 'staff',
}
const OLD_WEAPON_TYPES = { melee: 'sword', staff: 'staff', bow: 'bow' }

/**
 * Donne son type actuel à une arme écrite par une ancienne version. Sans effet sur une arme
 * déjà à jour, ni sur un objet qui n'est pas une arme.
 */
export function normalizeWeaponType(item) {
  if (!isWeapon(item)) return item
  const old = item.weaponType ?? 'melee'
  if (old in OLD_WEAPON_TYPES) {
    item.weaponType = WEAPON_TYPE_BY_OLD_NAME[item.name] ?? OLD_WEAPON_TYPES[old]
  }
  return item
}
