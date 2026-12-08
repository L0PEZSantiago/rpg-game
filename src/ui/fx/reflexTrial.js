/*
 * Les épreuves de réflexes à l'écran (voir QTE_RULES dans le moteur, et ui/components/ReflexTrial.vue) :
 * le déroulé de chacune et la façon de juger une réponse. Rien ici ne touche à l'écran : ce sont des
 * calculs, que les tests vérifient.
 *
 *   « Au bon moment » : un cercle se referme sur une cible ; on appuie quand il la touche.
 *   « Pluie de météores » : une flèche par météore défile vers un repère ; on presse la même quand elle y passe.
 */

/** Au bon moment : à quel point il faut être juste (ms), et quand le cercle touche la cible. */
export const TIMING_TRIAL = Object.freeze({
  perfectMs: 110,
  goodMs: 290,
  /** Le cercle touche la cible entre ces deux instants (au hasard : on ne l'apprend pas par cœur). */
  earliestMs: 1500,
  latestMs: 2300,
  /** Ce que le cercle met encore à disparaître après la cible : passé ce délai, c'est raté. */
  tailMs: 420,
})

/** Pluie de météores : le temps que met une flèche à traverser la piste jusqu'au repère, et la marge autour de lui (part de l'écart entre deux flèches, plafonnée). */
export const ARROW_TRIAL = Object.freeze({
  travelMs: 1300,
  windowShare: 0.42,
  windowMaxMs: 300,
})

/** Les touches du clavier qui valent une flèche (flèches, ZQSD et WASD). */
export const ARROW_KEYS = Object.freeze({
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  q: 'left',
  a: 'left',
  d: 'right',
  z: 'up',
  w: 'up',
  s: 'down',
})

/** L'instant où le cercle touche la cible, pour une épreuve qui dure `duration` ms. */
export function timingPlan(duration, random = Math.random) {
  const latest = Math.max(TIMING_TRIAL.earliestMs, Math.min(TIMING_TRIAL.latestMs, duration - TIMING_TRIAL.tailMs - 200))
  const hitAt = Math.round(TIMING_TRIAL.earliestMs + random() * (latest - TIMING_TRIAL.earliestMs))
  return { hitAt, endAt: hitAt + TIMING_TRIAL.tailMs }
}

/** Ce que vaut un appui à l'instant `pressAt` quand la cible était à `hitAt` : 'perfect', 'good' ou 'miss'. */
export function judgeTiming(pressAt, hitAt) {
  const gap = Math.abs(pressAt - hitAt)
  if (gap <= TIMING_TRIAL.perfectMs) return 'perfect'
  return gap <= TIMING_TRIAL.goodMs ? 'good' : 'miss'
}

/** Le déroulé d'une pluie : l'instant où chaque flèche passe le repère, la marge, la durée totale. */
export function arrowPlan({ arrows = [], beat = 900, lead = 1500 } = {}) {
  const window = Math.min(ARROW_TRIAL.windowMaxMs, Math.round(beat * ARROW_TRIAL.windowShare))
  const list = arrows.map((dir, index) => ({ index, dir, at: lead + index * beat }))
  return { arrows: list, window, travel: ARROW_TRIAL.travelMs, total: (list.at(-1)?.at ?? lead) + window + 200 }
}

/**
 * Un appui sur `dir` à l'instant `time` : la flèche qu'il concerne et ce qu'il vaut. Il va à la
 * première flèche pas encore jouée qui a atteint sa marge ; trop tôt pour elle, il ne compte pas
 * (null). Une flèche ne reçoit qu'un appui : presser les quatre directions à la fois n'aide pas.
 *   `played` : un tableau, une case par flèche — vide tant qu'elle n'est pas jouée.
 */
export function judgeArrow(plan, played, dir, time) {
  const next = plan.arrows.find((arrow) => played[arrow.index] === undefined && time <= arrow.at + plan.window)
  if (!next || time < next.at - plan.window) return null
  return { index: next.index, ok: next.dir === dir }
}

/** Les flèches que le temps a laissé passer à l'instant `time` sans qu'on les joue : manquées. */
export function missedArrows(plan, played, time) {
  return plan.arrows.filter((arrow) => played[arrow.index] === undefined && time > arrow.at + plan.window).map((arrow) => arrow.index)
}
