import { MODELS } from './gearModels'
import { UNIQUE_GEAR } from './uniques'
import { normalizeWeaponType } from './weapons'

// Ancienne distribution des valeurs, dans l'ordre du score attaque + 0,8 × défense.
// Un seul tirage indexe les deux listes. Aucun arrondi ne change, même chez le marchand.
const values = {
  sword: [60, 78, 140], axe: [64, 96, 136], dagger: [58, 92, 115, 148],
  bow: [88, 126, 142], staff: [62, 96, 144], sickle: [60, 94, 140],
  scepter: [64, 98, 132, 150], instrument: [60, 96, 142], mace: [62, 98, 144],
  armor: [58, 82, 110, 148, 190], trinket: [70, 84, 122, 168, 210, 280],
}
const bands = {
  common: [0, 0.45], uncommon: [0.2, 0.65], rare: [0.35, 0.82],
  epic: [0.52, 1], legendary: [0.72, 1], mythic: [0.82, 1],
}
export function lootValue(type, rarity, roll) {
  const bases = values[type]
  const [lo, hi] = bands[rarity]
  const start = Math.floor((bases.length - 1) * lo)
  const end = Math.ceil((bases.length - 1) * hi)
  return bases[start + Math.floor(roll * (end - start + 1))]
}

const forgedValues = {
  uncommon: [130, 120, 120], rare: [190, 230, 220],
  epic: [300, 330, 320], legendary: [480, 500, 520],
}
const uniqueIds = {
  sword: 'epee', axe: 'hache', dagger: 'dague', bow: 'arc', staff: 'baton',
  sickle: 'faucille', scepter: 'sceptre', instrument: 'luth', mace: 'masse',
  armor: 'armure', ring: 'anneau', amulet: 'amulette',
}
const rows = MODELS.map(([id, name, type, design, origin, tag, material, skin]) => {
  const [slot, rarity] = id.split('_')
  const icon = '/assets/Icons/gear/' + id + '.png'
  const weaponType = slot === 'weapon' ? type : null
  const bossId = origin === 'boss' ? tag : null
  const starter = origin === 'starter' ? tag : null
  const value = origin === 'forge' ? forgedValues[rarity][['weapon', 'armor', 'trinket'].indexOf(slot)]
    : starter ? 45 : lootValue(type, rarity, 0.5)
  return { id, name, type, slot, rarity, design, origin, bossId, starter, weaponType, material, skin, icon, value }
})
for (const [key, noun] of Object.entries(uniqueIds)) {
  const slot = key === 'armor' ? 'armor' : ['ring', 'amulet'].includes(key) ? 'trinket' : 'weapon'
  const design = key === 'amulet' ? 37 : slot === 'weapon' ? 18 : 36
  const model = slot === 'weapon' ? UNIQUE_GEAR.weapon[key] : UNIQUE_GEAR[slot][key === 'amulet' ? 1 : 0]
  const id = slot + '_unique_' + noun + (['bow', 'staff', 'scepter', 'instrument', 'ring'].includes(key) ? '_flamboyant' : '_flamboyante') + '_des_enfers'
  rows.push({ ...model, id, type: slot === 'weapon' ? key : slot, slot, rarity: 'unique', design,
    origin: 'unique', bossId: 'boss_cerberus', weaponType: slot === 'weapon' ? key : null,
    skin: model.name + ' · obsidienne veinée de lave et braises', value: 260 })
}

export const GEAR = Object.freeze(rows.map(Object.freeze))
export const GEAR_BY_ID = Object.freeze(Object.fromEntries(GEAR.map(g => [g.id, g])))
export const STARTER_GEAR = Object.freeze(Object.fromEntries(GEAR.filter(g => g.starter).map(g => [g.starter, g])))
const pools = new Map()
const forges = new Map()
for (const model of GEAR) {
  const key = model.type + ':' + model.rarity
  if (model.origin === 'forge') forges.set(key, model)
  else {
    if (!pools.has(key)) pools.set(key, [])
    pools.get(key).push(model)
  }
}
export const forgedGear = (type, rarity) => forges.get(type + ':' + rarity)

export function selectGear(type, rarity, roll, bossId = null) {
  const pool = pools.get(type + ':' + rarity)
  if (!pool) return null
  const preferred = bossId && rarity === 'mythic' ? pool.filter(g => g.bossId === bossId) : null
  const choices = preferred?.length ? preferred : pool
  return choices[Math.floor(roll * choices.length)]
}

export function assignGear(item, model) {
  if (!model) return item
  item.gearId = model.id
  item.name = model.name
  item.icon = model.icon
  if (model.weaponType) item.weaponType = model.weaponType
  return item
}

export function gearFraction(id) {
  let hash = 2166136261
  for (const c of String(id)) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b)
  return (hash >>> 0) / 4294967296
}

// Seule la lecture d’anciennes sauvegardes traduit encore un nom.
const plain = name => String(name).normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', "'").toLowerCase().trim()
const oldNames = new Map(GEAR.map(g => [plain(g.name), g]))
const oldStarters = { 'dague de nuit': 'assassin', 'baton runique': 'mage', "baton d'os": 'necromancer' }

export function migrateGear(item, bosses = {}) {
  if (item?.kind !== 'equipment') return item
  const current = GEAR_BY_ID[item.gearId]
  if (current && current.slot === item.slot && current.rarity === item.rarity &&
    (!current.weaponType || current.weaponType === item.weaponType)) return assignGear(item, current)
  normalizeWeaponType(item)
  const type = item.slot === 'weapon' ? item.weaponType : item.slot
  const name = plain(item.name)
  const same = oldNames.get(name)
  const rarity = item.rarity
  if (same && same.type === type && same.rarity === rarity) return assignGear(item, same)
  const starter = STARTER_GEAR[oldStarters[name]]
  if (rarity === 'common' && starter?.type === type) return assignGear(item, starter)
  const legacyForge = /^(?:arme|epee|hache|dague|arc|baton|faucille|sceptre|luth|masse) (?:d'apprenti|de maitre|runique|du voile)$/
  if (name === "armure d'ecorce" || name === "plastron du bastion" || legacyForge.test(name) || ['arc du traqueur', 'dague osseuse', 'baton rituel'].includes(name)) {
    const forge = forgedGear(type, rarity)
    if (forge) return assignGear(item, forge)
  }
  let bossId
  if (name.startsWith('relique mythique:')) {
    const source = name.slice(name.indexOf(':') + 1).trim()
    bossId = Object.values(bosses).find(b => plain(b.name) === source || plain(b.name).split(',')[0] === source)?.id
  }
  return assignGear(item, selectGear(type, rarity, gearFraction(item.id), bossId))
}
