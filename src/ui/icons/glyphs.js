/**
 * Glyphes pixel-art maison (générés par scripts/gen-ui-assets.mjs) et règles
 * qui associent une icône à une compétence, un passif ou une caractéristique.
 * Les compétences ont chacune un dessin par identifiant. Les effets servent de repli.
 */
import blood from '../theme/gen/gl-blood.png'
import bolt from '../theme/gen/gl-bolt.png'
import boot from '../theme/gen/gl-boot.png'
import check from '../theme/gen/gl-check.png'
import cross from '../theme/gen/gl-cross.png'
import dice from '../theme/gen/gl-dice.png'
import eye from '../theme/gen/gl-eye.png'
import flame from '../theme/gen/gl-flame.png'
import hammer from '../theme/gen/gl-hammer.png'
import hourglass from '../theme/gen/gl-hourglass.png'
import leaf from '../theme/gen/gl-leaf.png'
import lock from '../theme/gen/gl-lock.png'
import mana from '../theme/gen/gl-mana.png'
import moon from '../theme/gen/gl-moon.png'
import orb from '../theme/gen/gl-orb.png'
import plus from '../theme/gen/gl-plus.png'
import scroll from '../theme/gen/gl-scroll.png'
import shield from '../theme/gen/gl-shield.png'
import skull from '../theme/gen/gl-skull.png'
import star from '../theme/gen/gl-star.png'
import steps from '../theme/gen/gl-steps.png'
import target from '../theme/gen/gl-target.png'
import taunt from '../theme/gen/gl-taunt.png'
import up from '../theme/gen/gl-up.png'
import { PASSIVE_ICON_IDS } from './generated-icons'

const sword = '/assets/Icons/sword.png'
const heart = '/assets/Icons/heart.png'

export const GLYPHS = {
  blood, bolt, boot, check, cross, dice, eye, flame, hammer, hourglass, scroll, leaf, lock, mana, moon, orb, plus, shield, skull, star, target, taunt, up, sword, heart,
  ap: orb,
  cooldown: hourglass,
}

// Dessins produits par scripts/gen-skill-icons.mjs. Les sorts de terrain ont leur propre dossier.
const skillArt = import.meta.glob('/assets/Icons/skills/*.png', { eager: true, import: 'default' })

/** Arme emblématique de chaque classe (icône des attaques physiques). */
const CLASS_WEAPON = {
  mage: '/assets/Icons/staff.png',
  druid: '/assets/Icons/staff.png',
  necromancer: '/assets/Icons/staff.png',
  bard: '/assets/Icons/staff.png',
  healer: '/assets/Icons/weapons/mace.svg',
  assassin: '/assets/Icons/dagger.png',
  archer: '/assets/Icons/archer.png',
  warrior: sword,
}

const SKILL_EFFECT_ICONS = {
  dot: flame,
  buff: star,
  cleanse: star,
  control: bolt,
  debuff: skull,
  execute: target,
  flee: boot,
  guard: shield,
  heal: plus,
  heal_and_damage: leaf,
  lifesteal: blood,
  sleep_cast: moon,
  taunt,
}

export function skillIcon(skill, classId = '') {
  if (!skill) return star
  const icon = skillArt[`/assets/Icons/skills/${skill.id}.png`]
  if (icon) return icon
  if (SKILL_EFFECT_ICONS[skill.effect]) return SKILL_EFFECT_ICONS[skill.effect]
  if (skill.isMagic) return flame
  return CLASS_WEAPON[classId] ?? sword
}

/** Repli : première règle qui reconnaît une des clés de bonus du passif. */
const PASSIVE_RULES = [
  [/lifeSteal/i, blood],
  [/healing|lifeRegen/i, plus],
  [/maxHp/i, heart],
  [/mana/i, mana],
  [/crit/i, eye],
  [/dodge|speed/i, boot],
  [/parry|defense|damageReduction|statusResist/i, shield],
  [/spellPower/i, flame],
  [/cooldown/i, hourglass],
  [/boss|lowHp/i, target],
  [/gather/i, leaf],
  [/attack|damage/i, sword],
]

/**
 * Icône d'un talent : chacun a la sienne, dessinée par scripts/gen-icons.mjs (motif de l'effet,
 * emblème qui le précise, couronne des talents majeurs). Un talent ajouté sans dessin retombe
 * sur un glyphe déduit de ses bonus.
 */
export function passiveIcon(passive) {
  if (passive?.id && PASSIVE_ICON_IDS.has(passive.id)) return `/assets/Icons/passives/${passive.id}.png`
  const keys = Object.keys(passive?.bonuses ?? {})
  for (const [pattern, icon] of PASSIVE_RULES) {
    if (keys.some((key) => pattern.test(key))) return icon
  }
  return star
}

const STAT_ICONS = {
  'max-hp': heart,
  'max-mana': mana,
  atk: sword,
  def: shield,
  crit: eye,
  dodge: boot,
  speed: bolt,
  'move-speed': steps,
  magic: flame,
}

export function statIcon(id) {
  return STAT_ICONS[id] ?? star
}
