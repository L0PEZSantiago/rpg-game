/*
 * Les sorts de terrain : un par classe, qui se lance hors combat, sur la carte (voir useFieldSkill
 * dans le moteur). Une fois lancé, il se recharge après un combat, à l'arrivée au campement ou en
 * gagnant un niveau.
 *
 *   kind : ce que fait le sort —
 *     'portal'   (mage)         ouvre un portail vers le campement ; on en revient au même endroit
 *     'summon'   (nécromancien, druide) appelle un compagnon qui se bat à ses côtés (un seul à la fois)
 *     'revive'   (guérisseur)   relève un allié tombé ; personne à relever : une seconde vie pour le prochain combat
 *     'stealth'  (assassin)     furtif pendant quelques pas ; attaquer ainsi donne l'initiative et un coup critique
 *     'sleep'    (archer)       endort un ennemi à distance : il ne remarque plus personne, un temps
 *     'shield'   (guerrier)     un bouclier en plus de la vie pour le prochain combat, lui et ses alliés proches
 *     'anthem'   (barde)        rapidité et mana pour le prochain combat, lui et ses alliés proches
 */

const icon = (classId) => `/assets/Icons/field/${classId}.png`

export const FIELD_SKILLS = Object.freeze({
  mage: Object.freeze({ id: 'field_portal', classId: 'mage', kind: 'portal', name: 'Portail du campement', icon: icon('mage') }),
  necromancer: Object.freeze({ id: 'field_skeleton', classId: 'necromancer', kind: 'summon', summon: 'skeleton', name: 'Guerrier squelette', icon: icon('necromancer') }),
  healer: Object.freeze({ id: 'field_revive', classId: 'healer', kind: 'revive', name: 'Résurrection', icon: icon('healer') }),
  assassin: Object.freeze({ id: 'field_stealth', classId: 'assassin', kind: 'stealth', name: 'Furtivité', icon: icon('assassin') }),
  archer: Object.freeze({ id: 'field_sleep', classId: 'archer', kind: 'sleep', name: 'Flèche soporifique', icon: icon('archer') }),
  warrior: Object.freeze({ id: 'field_shield', classId: 'warrior', kind: 'shield', name: 'Rempart', icon: icon('warrior') }),
  druid: Object.freeze({ id: 'field_treant', classId: 'druid', kind: 'summon', summon: 'treant', name: 'Tréant', icon: icon('druid') }),
  bard: Object.freeze({ id: 'field_anthem', classId: 'bard', kind: 'anthem', name: 'Hymne de marche', icon: icon('bard') }),
})

/**
 * Les compagnons qu'on invoque : leur vie et leur attaque sont une part de celles de leur maître.
 * En combat, chacun joue son propre tour, juste après celui de son maître : un coup (`attack`), pas plus.
 * `turnLabel` : ce tour, sur le bandeau ; `icon` : sa pastille dans l'ordre de jeu.
 */
export const SUMMONS = Object.freeze({
  // le guerrier squelette frappe fort et tient peu
  skeleton: Object.freeze({ id: 'skeleton', name: 'Guerrier squelette', hp: 0.45, attack: 0.7, guard: 0.25, turnLabel: 'Tour du squelette', icon: icon('necromancer'), sprite: '/assets/Entities/Mobs/Skeleton Crew/Skeleton - Warrior/Idle/Idle-Sheet.png', frames: 4 }),
  // le tréant encaisse à la place de son maître, et frappe moins
  treant: Object.freeze({ id: 'treant', name: 'Tréant', hp: 0.9, attack: 0.4, guard: 0.45, turnLabel: 'Tour du tréant', icon: icon('druid'), sprite: '/assets/sprites/summons/treant.png', frames: 4 }),
})

export const FIELD_RULES = Object.freeze({
  /** « Alliés proches » (guerrier, barde) : à tant de cases au plus. */
  allyRange: 3,
  /** Rempart : le bouclier vaut cette part de la vie du guerrier — pour lui, pour un allié. */
  shieldSelf: 0.35,
  shieldAlly: 0.2,
  /** Hymne de marche : rapidité et mana par tour, tout le prochain combat. */
  anthemSpeed: 4,
  anthemMana: 6,
  /** Furtivité : le nombre de pas. */
  stealthSteps: 12,
  /** Flèche soporifique : la portée (en cases) et la durée du sommeil (ms). */
  sleepRange: 4,
  sleepMs: 15000,
  /** Seconde vie du guérisseur : la part de vie avec laquelle il se relève. */
  wardHp: 0.5,
})
