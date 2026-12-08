/*
 * Les épreuves de réflexes à l'écran (voir QTE_RULES dans le moteur, et ui/components/ReflexTrial.vue) :
 * le déroulé de chacune et la façon de juger une réponse. Rien ici ne touche à l'écran : ce sont des
 * calculs, que les tests vérifient.
 *
 *   « Au bon moment » : la cible charge, puis un cercle surgit et se referme sur elle ; on appuie quand il la touche.
 *   « Pluie de météores » : les météores tombent dans quatre couloirs, un par flèche, vers une ligne ;
 *   on presse la flèche d'un météore quand il est sur la ligne — ni avant, ni après.
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

/** Au bon moment : à quel point il faut être juste (ms), et quand le cercle touche la cible. */
export const TIMING_TRIAL = Object.freeze({
  perfectMs: 75,
  goodMs: 180,
  /** Le cercle touche la cible entre ces deux instants (au hasard : on ne l'apprend pas par cœur). */
  earliestMs: 1300,
  latestMs: 2400,
  /** Ce que le cercle met à se refermer une fois surgi, selon la phase du boss : de plus en plus vif. */
  closeMs: Object.freeze([1000, 850, 700]),
  /** Ce que le cercle met encore à disparaître après la cible : passé ce délai, c'est raté. */
  tailMs: 260,
})

/** Pluie de météores : la chute, la marge autour de la ligne, et ce qui compte comme « trop tôt ». */
export const ARROW_TRIAL = Object.freeze({
  /** Ce que met un météore à tomber jusqu'à la ligne : tant de fois l'écart normal entre deux, borné. */
  travelBeats: 1.9,
  travelMinMs: 950,
  travelMaxMs: 1300,
  /** La marge autour de la ligne : cette part du plus petit écart entre deux météores, plafonnée. */
  windowShare: 0.42,
  windowMaxMs: 150,
  /** Appuyer avant la marge, jusqu'à tant de fois sa largeur avant la ligne : trop tôt, le météore touche. */
  earlyShare: 2.2,
  /** Un appui qui arrive juste après un météore passé était pour lui : il n'entame pas le suivant. */
  lateGraceMs: 160,
})

/** Les quatre couloirs, de gauche à droite. */
export const ARROW_LANES = Object.freeze(['left', 'down', 'up', 'right'])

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

/**
 * Le déroulé du « bon moment », pour une épreuve qui dure `duration` ms à la phase `phase` du boss :
 * l'instant où le cercle surgit (`showAt`), celui où il touche la cible (`hitAt`), la fin (`endAt`).
 */
export function timingPlan(duration, random = Math.random, phase = 0) {
  const latest = Math.max(TIMING_TRIAL.earliestMs, Math.min(TIMING_TRIAL.latestMs, duration - TIMING_TRIAL.tailMs - 200))
  const hitAt = Math.round(TIMING_TRIAL.earliestMs + random() * (latest - TIMING_TRIAL.earliestMs))
  const close = TIMING_TRIAL.closeMs[clamp(Math.floor(Number(phase) || 0), 0, TIMING_TRIAL.closeMs.length - 1)]
  return { hitAt, close, showAt: hitAt - close, endAt: hitAt + TIMING_TRIAL.tailMs }
}

/** Ce que vaut un appui à l'instant `pressAt` quand la cible était à `hitAt` : 'perfect', 'good' ou 'miss'. */
export function judgeTiming(pressAt, hitAt) {
  const gap = Math.abs(pressAt - hitAt)
  if (gap <= TIMING_TRIAL.perfectMs) return 'perfect'
  return gap <= TIMING_TRIAL.goodMs ? 'good' : 'miss'
}

/**
 * Le déroulé d'une pluie : l'instant où chaque météore est sur la ligne (`times`, donnés par le moteur —
 * à défaut, un rythme régulier), la marge autour de la ligne, la zone du « trop tôt », la chute, la durée.
 */
export function arrowPlan({ arrows = [], times = null, beat = 760, lead = 1800 } = {}) {
  const at = Array.isArray(times) && times.length === arrows.length ? times : arrows.map((_, index) => lead + index * beat)
  const gaps = at.slice(1).map((time, index) => time - at[index])
  const tightest = gaps.length ? Math.min(...gaps) : beat
  const window = Math.min(ARROW_TRIAL.windowMaxMs, Math.round(tightest * ARROW_TRIAL.windowShare))
  const travel = clamp(Math.round(beat * ARROW_TRIAL.travelBeats), ARROW_TRIAL.travelMinMs, Math.min(ARROW_TRIAL.travelMaxMs, at[0] ?? ARROW_TRIAL.travelMaxMs))
  const list = arrows.map((dir, index) => ({ index, dir, at: at[index] }))
  return { arrows: list, window, early: Math.round(window * ARROW_TRIAL.earlyShare), travel, total: (at.at(-1) ?? lead) + window + 200 }
}

/**
 * Un appui sur `dir` à l'instant `time` : le météore qu'il concerne et ce qu'il vaut. Il va au premier
 * météore pas encore joué dont la marge n'est pas passée.
 *   — dans sa marge : esquivé si c'est la bonne flèche, touché sinon ;
 *   — avant sa marge mais déjà proche (`early`) : trop tôt, il touche (marteler les touches ne sert à rien) ;
 *   — plus tôt encore : l'appui ne compte pas (null). De même juste après un météore qu'on vient de
 *     laisser passer : c'était son appui, en retard — il n'entame pas le suivant.
 * Un météore ne reçoit qu'un appui.
 *   `played` : un tableau, une case par météore — vide tant qu'il n'est pas joué, puis 'ok' ou 'hit'.
 */
export function judgeArrow(plan, played, dir, time) {
  const next = plan.arrows.find((arrow) => played[arrow.index] === undefined && time <= arrow.at + plan.window)
  if (!next || time < next.at - plan.early) return null
  if (time >= next.at - plan.window) return { index: next.index, ok: next.dir === dir }
  const previous = plan.arrows[next.index - 1]
  if (previous && played[previous.index] !== 'ok' && time <= previous.at + plan.window + ARROW_TRIAL.lateGraceMs) return null
  return { index: next.index, ok: false, early: true }
}

/** Les météores que le temps a laissé passer à l'instant `time` sans qu'on les joue : manqués. */
export function missedArrows(plan, played, time) {
  return plan.arrows.filter((arrow) => played[arrow.index] === undefined && time > arrow.at + plan.window).map((arrow) => arrow.index)
}
