/*
 * Les épreuves de réflexes (voir QTE_RULES dans le moteur) : le déroulé de chacune et la façon de
 * juger une réponse. Elles se jouent dans la scène du combat (ui/components/StageTrial.vue). Rien ici
 * ne touche à l'écran : ce sont des calculs, que les tests vérifient.
 *
 *   « Au bon moment » : le boss charge, puis son attaque part et un anneau se referme sur le héros ;
 *   on appuie quand l'anneau le touche — il esquive.
 *   « Pluie de météores » : quatre couloirs au sol, un par flèche. Le héros va là où l'on appuie,
 *   toujours. Le sol brûle partout sauf là où il se tient ; chaque météore lui tombe dessus, et un
 *   seul autre couloir s'éteint juste avant : on y bondit à l'instant de l'impact, à une marge près —
 *   ni avant (il brûle encore), ni trop tard (la roche l'a écrasé).
 */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

/** Au bon moment : à quel point il faut être juste (ms), et quand le cercle touche la cible. */
export const TIMING_TRIAL = Object.freeze({
  perfectMs: 60,
  goodMs: 140,
  /** Le cercle touche la cible entre ces deux instants (au hasard : on ne l'apprend pas par cœur). */
  earliestMs: 1300,
  latestMs: 2400,
  /** Ce que le cercle met à se refermer une fois surgi, selon la phase du boss : de plus en plus vif. */
  closeMs: Object.freeze([800, 650, 520]),
  /** Ce que le cercle met encore à disparaître après la cible : passé ce délai, c'est raté. */
  tailMs: 200,
})

/** Pluie de météores : la chute, la marge autour de la ligne, et ce qui compte comme « trop tôt ». */
export const ARROW_TRIAL = Object.freeze({
  /** Ce que met un météore à tomber jusqu'à la ligne : tant de fois l'écart normal entre deux, borné. */
  travelBeats: 1.9,
  travelMinMs: 800,
  travelMaxMs: 1300,
  /** La marge autour de la ligne : cette part du plus petit écart entre deux météores, plafonnée. */
  windowShare: 0.42,
  windowMaxMs: 130,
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

/** La pluie dans la scène : quand le sol s'embrase (ms), et ce que le feu met à retomber une fois la pluie finie. */
export const RAIN_STAGE = Object.freeze({ igniteMs: 520, coolMs: 420 })

/**
 * Ce que la pluie fait au sol de la scène, pour un déroulé `plan` (voir arrowPlan). Le héros part du
 * couloir `start` ; à chaque météore `i`, le feu du couloir `safe` retombe à `openAt` (début de la
 * marge), la roche touche le sol à `landAt` — le milieu de la marge : appuyer « quand elle tombe »,
 * c'est appuyer juste — et celui qui n'a pas bougé est touché à `hitAt` (fin de la marge). Elle
 * tombe sur le couloir `struck`, celui où se tient un héros qui a tout esquivé jusque-là, et ce
 * couloir s'embrase (null si le héros n'a pas à bouger — une pluie d'avant).
 *   burns : couloir → les intervalles [début, fin] pendant lesquels il brûle.
 */
export function rainStage(plan) {
  const first = plan.arrows[0]?.dir
  const start = first === 'down' ? 'up' : 'down'
  const waves = plan.arrows.map((arrow, index) => {
    const before = index ? plan.arrows[index - 1].dir : start
    return { index, safe: arrow.dir, openAt: arrow.at - plan.window, landAt: arrow.at, hitAt: arrow.at + plan.window, struck: before === arrow.dir ? null : before }
  })
  const endAt = (waves.at(-1)?.hitAt ?? RAIN_STAGE.igniteMs) + RAIN_STAGE.coolMs
  const burns = {}
  for (const lane of ARROW_LANES) {
    const spans = []
    let since = lane === start ? null : RAIN_STAGE.igniteMs
    for (const wave of waves) {
      if (wave.safe === lane && since !== null) {
        if (wave.openAt > since) spans.push([since, wave.openAt])
        since = null
      }
      if (wave.struck === lane && since === null) since = wave.landAt
    }
    if (since !== null && endAt > since) spans.push([since, endAt])
    burns[lane] = spans
  }
  return { start, waves, burns, endAt }
}

/** Le couloir `lane` brûle-t-il à l'instant `time` ? */
export function laneBurning(stage, lane, time) {
  return (stage.burns[lane] ?? []).some(([from, to]) => time >= from && time < to)
}

/**
 * Le héros, qui se tient dans le couloir `from`, va dans le couloir `dir` à l'instant `time` : il y va
 * toujours (on se déplace là où l'on appuie), et voici ce que ce bond vaut.
 *   — jugé par judgeArrow quand un météore l'attend : { index, ok } (esquivé, ou touché : mauvais
 *     couloir, ou le bon mais trop tôt — il brûlait encore) ;
 *   — hors de toute marge, dans un couloir en feu : il se brûle, c'est le prochain météore qui est
 *     perdu ({ index, ok: false, burn: true }) — sauter partout ne sert à rien ;
 *   — sinon le bond est libre (null) : revenir en retard sur le couloir éteint, bouger avant que le
 *     sol s'embrase, ou une fois la pluie finie.
 */
export function judgeHop(plan, stage, played, from, dir, time) {
  const judged = judgeArrow(plan, played, dir, time)
  if (judged) return judged
  if (dir === from || !laneBurning(stage, dir, time)) return null
  const next = plan.arrows.find((arrow) => played[arrow.index] === undefined)
  return next ? { index: next.index, ok: false, burn: true } : null
}
