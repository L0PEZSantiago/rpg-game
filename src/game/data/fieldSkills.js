import { RATIONS } from './economy'

/*
 * Les sorts de terrain : un par classe, qui se lance hors combat, sur la carte (voir useFieldSkill
 * dans le moteur). Une fois lancé, il se recharge après un combat, à l'arrivée au campement ou en
 * gagnant un niveau — sauf la furtivité de l'assassin, qu'une fuite ne recharge pas, la résurrection
 * du guérisseur : une par étage (voir REVIVE_RECHARGE_TEXT), et les rations de l'archer : une fois par
 * étage, jamais sur un étage où il les a déjà préparées (voir RATIONS_RECHARGE_TEXT).
 *
 *   kind : ce que fait le sort —
 *     'telekinesis' (mage)      saisit à distance un objet léger et le déplace (levier, coffre, tonneau, monstre…)
 *     'summon'   (nécromancien, druide) appelle un compagnon qui se bat à ses côtés (un seul à la fois)
 *     'revive'   (guérisseur)   relève un allié tombé ; personne à relever : une seconde vie pour le prochain combat
 *     'stealth'  (assassin)     furtif pendant quelques pas ; attaquer ainsi donne l'initiative et un coup critique
 *     'rations'  (archer)       prépare les rations de route de l'étage (voir RATIONS, data/economy.js)
 *     'shield'   (guerrier)     un bouclier en plus de la vie à chaque combat tant qu'on reste sur la carte, lui et ses alliés proches
 *     'anthem'   (barde)        rapidité et mana à chaque combat tant qu'on reste sur la carte, lui et ses alliés proches
 *
 *   summary : le sort en une phrase, pour choisir sa classe (écran-titre)
 *   text    : l'explication complète — ce qu'il fait, sur qui, combien de temps (fiche du sort, compétences)
 *   recharge : quand il redevient prêt, s'il ne suit pas la règle commune (FIELD_RECHARGE_TEXT)
 */

const icon = (classId) => `/assets/Icons/skills/field/${classId}.png`
const pct = (ratio) => `${Math.round(ratio * 100)} %`

export const FIELD_RULES = Object.freeze({
  /** « Alliés proches » (guerrier, barde) : à tant de cases au plus. */
  allyRange: 3,
  /**
   * Rempart : le bouclier vaut cette part de la vie du guerrier — pour lui, pour un allié. Il revient à
   * chaque combat tant qu'on reste sur la carte où il a été levé (l'utilisateur, le 2026-12-16 : « trouver un
   * moyen pour ne pas avoir à réactiver le bouclier après chaque combat » ; avant, le prochain combat seulement).
   */
  shieldSelf: 0.35,
  shieldAlly: 0.2,
  /**
   * Hymne de marche : rapidité et mana par tour, à chaque combat, tant qu'on reste sur la carte où il a
   * été chanté (l'utilisateur, le 2026-12-11 : « que le buff du barde reste pendant toute la durée où
   * l'on est dans la map » ; avant, le prochain combat seulement). Le campement compte comme un départ.
   */
  anthemSpeed: 4,
  anthemMana: 6,
  /** Furtivité : le nombre de pas (12 jusqu'au 2026-12-10 ; l'utilisateur : « le réduire à 6 pas »). */
  stealthSteps: 6,
  /**
   * Le temps qu'un monstre restait cloué au sol par le Tir d'embuscade, l'ancien sort de terrain de l'archer
   * (remplacé par les rations le 2026-12-21) : ne sert plus qu'à réveiller ceux qu'une partie en cours a
   * gardés endormis.
   */
  sleepMs: 15000,
  /** Seconde vie du guérisseur : la part de vie avec laquelle il se relève. */
  wardHp: 0.5,
  /**
   * Télékinésie : jusqu'où le mage saisit un objet (en cases, en ligne de vue), et de combien de cases
   * il repousse — ou attire — un monstre. [Proposé par Claude : 5 cases, comme le demande la description
   * du sort ; 3 cases pour un monstre.]
   */
  telekinesisRange: 5,
  telekinesisShove: 3,
})

/**
 * Ce que la télékinésie peut soulever : les ressources légères (une herbe, un champignon, des os, un
 * cocon, un cristal). Un arbre, un filon de roche, une croûte de salpêtre ne se déplacent pas.
 */
export const TELEKINESIS_LIGHT = Object.freeze(['herb', 'mushroom', 'bone_pile', 'silk_cocoon', 'mist_crystal'])

/**
 * Les compagnons qu'on invoque : leur vie et leur attaque sont une part de celles de leur maître.
 * En combat, chacun joue son propre tour, juste après celui de son maître : un coup (`attack`), pas plus.
 * `turnLabel` : ce tour, sur le bandeau ; `icon` : sa pastille dans l'ordre de jeu.
 */
export const SUMMONS = Object.freeze({
  // le guerrier squelette frappe fort et tient peu
  skeleton: Object.freeze({ id: 'skeleton', name: 'Guerrier squelette', hp: 0.45, attack: 0.7, guard: 0.25, turnLabel: 'Tour du squelette', icon: icon('necromancer'), sprite: '/assets/sprites/monsters/bone_guard/map-idle.png', frames: 8 }),
  // le tréant encaisse à la place de son maître, et frappe moins
  treant: Object.freeze({ id: 'treant', name: 'Tréant', hp: 0.9, attack: 0.4, guard: 0.45, turnLabel: 'Tour du tréant', icon: icon('druid'), sprite: '/assets/sprites/summons/treant.png', frames: 4 }),
})

/** Quand un sort de terrain lancé redevient prêt : la même règle pour tous. */
export const FIELD_RECHARGE_TEXT = 'Il se recharge après un combat, en arrivant au campement ou en gagnant un niveau.'

/**
 * La résurrection du guérisseur, une par étage (l'utilisateur, le 2026-12-16 : « uniquement une résurrection
 * par étage, ou bien cela reset après être un tour au camp, ou après avoir tué un boss »).
 */
export const REVIVE_RECHARGE_TEXT = 'Une par étage : elle revient sur une nouvelle carte, au campement ou à la mort d’un boss.'

/** Les rations de l'archer : une fois par étage, pour de bon. */
export const RATIONS_RECHARGE_TEXT = 'Une fois par étage, pour de bon : y revenir plus tard ne les redonne pas.'

/** L'explication d'un compagnon : ce qu'il vaut par rapport à son maître. */
const summonText = (kind, lead) =>
  `${lead} Il a ${pct(kind.hp)} de ta vie, frappe à ${pct(kind.attack)} de ton attaque juste après ton tour, et a ${pct(kind.guard)} de chances de prendre à ta place le coup qui te vise. Il te suit de combat en combat tant qu’il tient debout. Un seul compagnon à la fois : relancé, le sort le remet à neuf.`

export const FIELD_SKILLS = Object.freeze({
  // (jusqu'au 2026-12-10, le mage ouvrait un portail vers le campement : l'utilisateur l'a remplacé par la télékinésie)
  mage: Object.freeze({
    id: 'field_telekinesis',
    classId: 'mage',
    kind: 'telekinesis',
    name: 'Télékinésie',
    icon: icon('mage'),
    summary: 'Saisit à distance un objet léger et le déplace.',
    text: `Saisit un objet léger jusqu’à ${FIELD_RULES.telekinesisRange} cases, en ligne de vue : tire un levier hors d’atteinte, ramène contre toi un coffre, une bourse ou une ressource coincée, porte un tonneau de poudre ou une bombe allumée contre un mur fissuré, repousse un monstre de ${FIELD_RULES.telekinesisShove} cases (un dormeur, tu l’attires hors de son groupe). Rien de lourd : ni rocher, ni ce qu’un défi à plusieurs ou un mur à faire sauter enferme.`,
  }),
  necromancer: Object.freeze({
    id: 'field_skeleton',
    classId: 'necromancer',
    kind: 'summon',
    summon: 'skeleton',
    name: 'Guerrier squelette',
    icon: icon('necromancer'),
    summary: 'Invoque un guerrier squelette qui se bat à tes côtés.',
    text: summonText(SUMMONS.skeleton, 'Invoque un guerrier squelette qui se bat à tes côtés.'),
  }),
  healer: Object.freeze({
    id: 'field_revive',
    classId: 'healer',
    kind: 'revive',
    name: 'Résurrection',
    icon: icon('healer'),
    summary: 'Relève un allié tombé. Seul, te donne une seconde vie. Une par étage.',
    text: `Relève un allié tombé sur ta carte, avec toute sa vie et son mana. S’il n’y a personne à relever, tu reçois une seconde vie : si tu tombes au prochain combat, tu te relèves avec ${pct(FIELD_RULES.wardHp)} de ta vie. ${REVIVE_RECHARGE_TEXT}`,
  }),
  assassin: Object.freeze({
    id: 'field_stealth',
    classId: 'assassin',
    kind: 'stealth',
    name: 'Furtivité',
    icon: icon('assassin'),
    summary: `Furtif ${FIELD_RULES.stealthSteps} pas : attaque par surprise, premier coup critique.`,
    text: `Tu deviens furtif pendant ${FIELD_RULES.stealthSteps} pas : les monstres ne te remarquent plus. Marche sur l’un d’eux pour l’attaquer par surprise : tu joues le premier et ton premier coup est critique. Fuir ce combat ne la recharge pas.`,
  }),
  // (jusqu'au 2026-12-21, le Tir d'embuscade : l'utilisateur l'a remplacé par les rations, que lui seul prépare)
  archer: Object.freeze({
    id: 'field_rations',
    classId: 'archer',
    kind: 'rations',
    name: 'Rations de route',
    icon: icon('archer'),
    summary: `Prépare ${RATIONS.perFloor} rations par étage, à manger ou à donner : vie et mana.`,
    recharge: RATIONS_RECHARGE_TEXT,
    text: `Prépare d’un coup les ${RATIONS.perFloor} rations de route de l’étage, sans rien dépenser. Chacune rend ${pct(RATIONS.hp)} de la vie et ${pct(RATIONS.mana)} du mana, et se donne à un allié. Elles ne valent que sur l’étage où tu les as préparées et disparaissent quand tu le quittes.`,
  }),
  warrior: Object.freeze({
    id: 'field_shield',
    classId: 'warrior',
    kind: 'shield',
    name: 'Rempart',
    icon: icon('warrior'),
    summary: 'Un bouclier à chaque combat de la carte, alliés proches compris.',
    text: `Un bouclier en plus de ta vie à chaque combat, tant que tu restes sur cette carte : ${pct(FIELD_RULES.shieldSelf)} de ta vie pour toi, ${pct(FIELD_RULES.shieldAlly)} pour chaque allié à ${FIELD_RULES.allyRange} cases ou moins. Dans un combat, il tient jusqu’à ce qu’il soit brisé, et ne se cumule pas. Il tombe quand tu quittes la carte.`,
  }),
  druid: Object.freeze({
    id: 'field_treant',
    classId: 'druid',
    kind: 'summon',
    summon: 'treant',
    name: 'Tréant',
    icon: icon('druid'),
    summary: 'Invoque un tréant qui encaisse les coups à ta place.',
    text: summonText(SUMMONS.treant, 'Invoque un tréant qui encaisse les coups à ta place.'),
  }),
  bard: Object.freeze({
    id: 'field_anthem',
    classId: 'bard',
    kind: 'anthem',
    name: 'Hymne de marche',
    icon: icon('bard'),
    summary: 'Rapidité et mana à chaque combat de la carte, alliés proches compris.',
    text: `À chaque combat, tant que tu restes sur cette carte : +${FIELD_RULES.anthemSpeed} de rapidité et +${FIELD_RULES.anthemMana} de mana par tour, pour toi et chaque allié à ${FIELD_RULES.allyRange} cases ou moins. Il s’éteint quand tu quittes la carte, campement compris. Ne se cumule pas.`,
  }),
})
