/**
 * Les états d'un combattant, tels que la scène de combat les montre autour de lui : bouclier, garde,
 * étourdissement, sommeil, peur, aveuglement, brûlure, poison, saignement, malédiction, ralentissement,
 * et les hausses et baisses d'attaque, de défense, de coup critique et d'esquive.
 *
 *   auraKindsOf(effects)   les états à dessiner, d'après les effets que tient le moteur
 *   AURA_KINDS             tous les états connus, dans l'ordre où on les dessine
 *   AURA_LABELS            leur nom, pour une infobulle ou une légende
 */

export const AURA_KINDS = Object.freeze([
  'shield',
  'guard',
  'stun',
  'sleep',
  'fear',
  'blind',
  'curse',
  'burn',
  'poison',
  'bleed',
  'slow',
  'atk-up',
  'def-up',
  'focus',
  'dodge',
  'atk-down',
  'def-down',
])

export const AURA_LABELS = Object.freeze({
  shield: 'Bouclier',
  guard: 'En garde',
  stun: 'Étourdi',
  sleep: 'Endormi',
  fear: 'Terrifié',
  blind: 'Aveuglé',
  curse: 'Maudit',
  burn: 'En feu',
  poison: 'Empoisonné',
  bleed: 'Saigne',
  slow: 'Ralenti',
  'atk-up': 'Attaque en hausse',
  'def-up': 'Défense en hausse',
  focus: 'Coups critiques en hausse',
  dodge: 'Esquive en hausse',
  'atk-down': 'Attaque en baisse',
  'def-down': 'Défense en baisse',
})

const BUFFS = {
  attackPercent: 'atk-up',
  damagePercent: 'atk-up',
  defensePercent: 'def-up',
  critChance: 'focus',
  critDamage: 'focus',
  dodge: 'dodge',
  dodgeChance: 'dodge',
}

const DEBUFFS = {
  stun: 'stun',
  sleep: 'sleep',
  fear: 'fear',
  nextAttackMissChance: 'blind',
  enemyApPenalty: 'slow',
  enemyMpPenalty: 'slow',
  attackPercent: 'atk-down',
  enemyAttackPercent: 'atk-down',
  damagePercent: 'atk-down',
  defensePercent: 'def-down',
  enemyDefensePercent: 'def-down',
}

const DOTS = { burn: 'burn', poison: 'poison', bleed: 'bleed', curse: 'curse', corruption: 'curse' }

/** L'état que montre un effet du moteur, ou null s'il ne se voit pas (ou n'agit plus). */
function auraOf(effect) {
  if (!effect) return null
  if (effect.type === 'shield') return (effect.value ?? 1) > 0 ? 'shield' : null
  if (effect.type === 'guard') return 'guard'
  if (effect.type === 'dot') return DOTS[effect.kind] ?? 'curse'
  if (!(effect.turns > 0)) return null
  if (effect.type === 'buff') return BUFFS[effect.stat] ?? null
  if (effect.type === 'debuff') return DEBUFFS[effect.stat] ?? null
  return null
}

/** Les états à dessiner autour d'un combattant : chacun une seule fois, toujours dans le même ordre. */
export function auraKindsOf(effects) {
  const seen = new Set()
  for (const effect of effects ?? []) {
    const kind = auraOf(effect)
    if (kind) seen.add(kind)
  }
  return AURA_KINDS.filter((kind) => seen.has(kind))
}
