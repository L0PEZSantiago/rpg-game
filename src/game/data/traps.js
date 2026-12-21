// Pièges de terrain : contrairement aux coffres piégés (surprise, invisibles), ce sont
// des dangers visibles sur la carte, placés par le design de chaque map, que le joueur
// peut repérer et contourner. Tous peuvent tuer : ils prennent jusqu'au dernier point de vie.
//
//   spike  chausse-trape : blesse celui qui marche dessus, une seule fois (désamorcée ensuite).
//   flame  jet de flammes : une bouche dans le sol qui crache le feu à intervalles réguliers ; elle
//          rougeoie juste avant. On passe entre deux jets. Elle ne s'épuise jamais. Celui qu'elle
//          touche peut prendre feu (`burn.chance`) : la brûlure le suit alors pendant `burn.steps` pas,
//          `burn.damagePercent` de sa vie à chacun.
//   gate   herse : une dalle dans un couloir ; quand on marche dessus en venant de l'entrée, un mur
//          de pierre s'abat sur la case qu'on vient de quitter. Il faut avancer (ou faire le tour) :
//          il ne se relève qu'au bout d'un moment. Une seule fois. Rien ne la signale, ou presque.
//   boulder rocher : une dalle dans un couloir ; quand on marche dessus, un rocher se décroche de la
//          voûte quelques cases plus loin, puis roule droit vers la dalle et au-delà, jusqu'à se
//          fracasser contre une paroi. Il enlève la moitié de leur vie à ceux qu'il rattrape : il faut
//          sortir de sa course.
//   arrow  meurtrière : la dalle révèle la ligne de tir, puis trois flèches la parcourent.
//   snare  piège à mâchoires (campagnes à plusieurs seulement) : il se referme sur la jambe de celui
//          qui marche dessus, qui ne peut plus bouger tant qu'un allié n'est pas venu l'ouvrir.

export const TRAP_TYPES = {
  spike: {
    id: 'spike',
    label: 'Chausse-trape',
    icon: '/assets/Icons/trap_spike.svg',
    damagePercent: 0.12,
    triggerText: 'Des pointes acérées transpercent vos appuis !',
    debuff: { stat: 'defensePercent', value: 0.15, turns: 2 },
  },
  flame: {
    id: 'flame',
    label: 'Jet de flammes',
    icon: '/assets/Icons/trap_spike.svg',
    damagePercent: 0.1,
    triggerText: 'Une gerbe de feu jaillit du sol !',
    // la brûlure : une fois sur deux ; à chaque pas, pendant `steps` pas (prendre feu de nouveau la relance)
    burn: { chance: 0.5, steps: 5, damagePercent: 0.02 },
  },
  gate: {
    id: 'gate',
    label: 'Herse',
    icon: '/assets/Icons/trap_spike.svg',
    triggerText: 'Un mur de pierre s’abat derrière toi : impossible de reculer !',
  },
  boulder: {
    id: 'boulder',
    label: 'Rocher',
    icon: '/assets/Icons/trap_spike.svg',
    damagePercent: 0.5,
    triggerText: 'Un rocher se décroche de la voûte et roule droit sur toi : sors de sa course !',
    hitText: 'Le rocher te passe dessus !',
  },
  arrow: {
    id: 'arrow',
    label: 'Salve de flèches',
    icon: '/assets/Icons/gear/bow.png',
    damagePercent: 0.1,
    shots: 3,
    chance: 0.45,
    range: 8,
  },
  snare: {
    id: 'snare',
    label: 'Piège à mâchoires',
    icon: '/assets/Icons/trap_spike.svg',
    damagePercent: 0.05,
    triggerText: 'Des mâchoires d’acier se referment sur ta jambe : tu ne peux plus bouger. Un allié doit venir les ouvrir.',
  },
}

/** La case d'un mur de herse abattu, dans les cases d'une carte : ni sol, ni mur du décor. */
export const GATE_TILE = '='

/** Durées des pièges qui vivent, en millisecondes. */
export const TRAP_TIMING = Object.freeze({
  /** Un jet de flammes recommence à ce rythme : il brûle `flameFire`, après avoir rougeoyé `flameWarn`. */
  flameCycle: 3600,
  flameFire: 1000,
  flameWarn: 700,
  /** Les bouches d'une même rangée s'allument l'une après l'autre, à cet écart. */
  flameStagger: 500,
  /** Un rocher met `boulderFall` à toucher le sol, puis avance d'une case tous les `boulderStep` (le héros court à 190). */
  boulderFall: 650,
  boulderStep: 180,
  arrowWarning: 650,
  arrowStep: 100,
  arrowInterval: 400,
  /** Un mur de herse reste abattu ce temps ; il tremble pendant les dernières `gateWarning`. */
  gateClosed: 20000,
  gateWarning: 3000,
})

/** Où en est un jet de flammes à l'heure `now` du monde : 'fire' (il brûle), 'warn' (il va brûler) ou 'idle'. */
export function flamePhaseAt(trap, now) {
  const cycle = TRAP_TIMING.flameCycle
  const t = (((now - (trap.offset ?? 0)) % cycle) + cycle) % cycle
  if (t < TRAP_TIMING.flameFire) return 'fire'
  if (t >= cycle - TRAP_TIMING.flameWarn) return 'warn'
  return 'idle'
}
