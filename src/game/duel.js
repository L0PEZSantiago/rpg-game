/**
 * Le Duel des mèches : la simulation de l'arène, sans écran. Tout y est compté en millisecondes de
 * jeu, par pas fixes de DUEL_TICK, avec un hasard qui se rejoue à l'identique à partir de la graine :
 * la même graine et les mêmes touches donnent la même partie.
 *
 *   const duel = createDuel({ seed, tier })
 *   stepDuel(duel, { dir: 'left', step: null, bomb: true })  // un pas de DUEL_TICK
 *   advanceDuel(duel, elapsedMs, input)                      // autant de pas que le temps écoulé
 *
 * Le joueur marche comme sur la carte, case par case : `dir` est la direction qu'il tient (il avance
 * tant qu'il la tient, et s'arrête au bout de sa case quand il la lâche) ; `step` est un appui, un seul
 * pas, joué dès que le héros est libre — même si la touche est déjà relâchée — puis oublié.
 *
 * Le joueur est l'acteur 0 (en haut à gauche), le Boutefeu l'acteur 1 (en bas à droite) ; il joue seul
 * (voir `botControl`). Les règles chiffrées sont dans data/duel.js.
 *
 * Ce qui est jugé est ce qui se voit : un combattant est sur la case la plus proche de son dessin.
 */
import { DUEL_RULES } from './data/duel'

const R = DUEL_RULES

/** La durée d'un pas de simulation. */
export const DUEL_TICK = 20

export const DUEL_CELLS = Object.freeze({ floor: 0, pillar: 1, crate: 2 })
const { floor: FLOOR, pillar: PILLAR, crate: CRATE } = DUEL_CELLS

export const DUEL_DIRS = Object.freeze({ up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] })
const DIR_NAMES = Object.keys(DUEL_DIRS)

const IDLE = Object.freeze({ dir: null, alt: null, bomb: false })

/** Un hasard à graine (mulberry32), dont l'état vit dans la partie. */
function rand(duel) {
  duel.rng = (duel.rng + 0x6d2b79f5) >>> 0
  let r = duel.rng
  r = Math.imul(r ^ (r >>> 15), r | 1)
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61)
  return ((r ^ (r >>> 14)) >>> 0) / 4294967296
}

const inside = (x, y) => x >= 0 && y >= 0 && x < R.cols && y < R.rows
const at = (x, y) => y * R.cols + x

/** L'anneau d'une case : 0 pour le bord, 1 juste dedans… La brume avale les anneaux un par un. */
export function ringOf(x, y) {
  return Math.min(x, y, R.cols - 1 - x, R.rows - 1 - y)
}

/** Le contenu d'une case (hors grille : un pilier). */
export function cellAt(duel, x, y) {
  return inside(x, y) ? duel.grid[at(x, y)] : PILLAR
}

export function bombAt(duel, x, y) {
  return duel.bombs.find((bomb) => bomb.x === x && bomb.y === y) ?? null
}

/** Vrai si la brume a déjà avalé cette case. */
export function inMist(duel, x, y) {
  return ringOf(x, y) < duel.mist.rings
}

/** Le temps d'un pas d'une case pour ce combattant. */
export function stepMsOf(actor) {
  return Math.round(R.stepMs * R.speedFactor ** actor.speedUps)
}

/** Où se dessine le combattant à l'instant `t` (en cases, avec des décimales pendant un pas). */
export function positionOf(actor, t) {
  if (!actor.moving) return { x: actor.x, y: actor.y }
  const p = Math.min(1, Math.max(0, (t - actor.moveStart) / (actor.moveEnd - actor.moveStart)))
  return { x: actor.fromX + (actor.x - actor.fromX) * p, y: actor.fromY + (actor.y - actor.fromY) * p }
}

/** La case sur laquelle il se trouve pour les flammes, la brume et les bonus : celle où on le voit. */
export function hitCellOf(actor, t) {
  const spot = positionOf(actor, t)
  return { x: Math.round(spot.x), y: Math.round(spot.y) }
}

/**
 * Les cases que balaie une bombe posée en (x, y) : le centre, puis chaque bras jusqu'à `range` cases.
 * Un pilier arrête le bras ; une caisse brûle et l'arrête. Chaque case : { x, y, arm, tip, crate }.
 */
export function blastCells(duel, x, y, range) {
  const cells = [{ x, y, arm: 'center', tip: false, crate: false }]
  for (const arm of DIR_NAMES) {
    const [dx, dy] = DUEL_DIRS[arm]
    let last = null
    for (let n = 1; n <= range; n += 1) {
      const cx = x + dx * n
      const cy = y + dy * n
      const cell = cellAt(duel, cx, cy)
      if (cell === PILLAR) break
      last = { x: cx, y: cy, arm, tip: false, crate: cell === CRATE }
      cells.push(last)
      if (cell === CRATE) break
    }
    if (last) last.tip = true
  }
  return cells
}

function newActor(id) {
  const x = id === 0 ? 0 : R.cols - 1
  const y = id === 0 ? 0 : R.rows - 1
  return {
    id,
    x,
    y,
    fromX: x,
    fromY: y,
    moving: false,
    moveStart: 0,
    moveEnd: 0,
    facing: id === 0 ? 'down' : 'up',
    alive: true,
    diedAt: null,
    bombsMax: R.bombs,
    range: R.range,
    speedUps: 0,
    shield: false,
    graceUntil: 0,
  }
}

/** Les cases qui restent libres autour d'un départ, et celles qui portent toujours une caisse. */
const START_FREE = [[0, 0], [1, 0], [0, 1]]
const START_CRATES = [[2, 0], [0, 2]]

/** Dresse une arène : la même pour les deux combattants (elle se retrouve en la tournant d'un demi-tour). */
function buildGrid(duel) {
  const grid = new Array(R.cols * R.rows).fill(FLOOR)
  const mirror = (x, y) => [R.cols - 1 - x, R.rows - 1 - y]
  const fixed = new Map()
  for (const [x, y] of START_FREE) {
    fixed.set(at(x, y), FLOOR)
    fixed.set(at(...mirror(x, y)), FLOOR)
  }
  for (const [x, y] of START_CRATES) {
    fixed.set(at(x, y), CRATE)
    fixed.set(at(...mirror(x, y)), CRATE)
  }
  for (let y = 0; y < R.rows; y += 1) {
    for (let x = 0; x < R.cols; x += 1) {
      const here = at(x, y)
      const [mx, my] = mirror(x, y)
      if (here > at(mx, my)) continue
      let cell
      if (x % 2 === 1 && y % 2 === 1) cell = PILLAR
      else if (fixed.has(here)) cell = fixed.get(here)
      else cell = rand(duel) < R.crateShare ? CRATE : FLOOR
      grid[here] = cell
      grid[at(mx, my)] = cell
    }
  }
  return grid
}

function startRound(duel) {
  duel.round += 1
  duel.grid = buildGrid(duel)
  duel.actors = [newActor(0), newActor(1)]
  for (const actor of duel.actors) {
    // (le Boutefeu des étages profonds commence mieux armé)
    const bot = duel.bots[actor.id]
    if (bot?.bombs) actor.bombsMax = bot.bombs
    if (bot?.range) actor.range = bot.range
  }
  duel.bombs = []
  duel.flames = []
  duel.bonuses = []
  duel.drops = []
  duel.mist = { rings: 0, nextAt: null }
  duel.phase = 'intro'
  duel.phaseUntil = duel.t + R.introMs
  duel.playSince = null
  duel.settleUntil = null
  duel.roundWinner = undefined
  for (const bot of Object.values(duel.bots)) bot.waitUntil = 0
  duel.events.push({ type: 'round', round: duel.round })
}

/**
 * Une partie neuve. `tier` : le niveau du Boutefeu (rang dans DUEL_RULES.tiers). `bots` : qui joue seul
 * — par défaut le seul acteur 1 ; les essais y mettent parfois les deux.
 */
export function createDuel({ seed = 1, tier = 0, bots = null } = {}) {
  const duel = {
    t: 0,
    rng: (Number(seed) || 1) >>> 0,
    tier,
    round: 0,
    wins: [0, 0],
    winner: null,
    nextBombId: 1,
    bots: {},
    events: [],
  }
  const who = bots ?? { 1: tier }
  for (const [id, level] of Object.entries(who)) {
    // (un essai peut donner ses propres réglages à la place d'un niveau)
    duel.bots[id] = { ...(typeof level === 'object' ? level : (R.tiers[level] ?? R.tiers[0])), waitUntil: 0 }
  }
  startRound(duel)
  return duel
}

/** Rend les événements survenus depuis le dernier appel (pour les bruitages et les éclats), et les oublie. */
export function drainDuelEvents(duel) {
  return duel.events.splice(0, duel.events.length)
}

function walkable(duel, x, y) {
  return cellAt(duel, x, y) === FLOOR && !bombAt(duel, x, y)
}

function placeBomb(duel, actor) {
  const { x, y } = hitCellOf(actor, duel.t)
  if (cellAt(duel, x, y) !== FLOOR || bombAt(duel, x, y)) return false
  if (duel.bombs.filter((bomb) => bomb.owner === actor.id).length >= actor.bombsMax) return false
  duel.bombs.push({ id: duel.nextBombId, x, y, owner: actor.id, range: actor.range, placedAt: duel.t, explodeAt: duel.t + R.fuseMs })
  duel.nextBombId += 1
  duel.events.push({ type: 'bomb', x, y, owner: actor.id })
  return true
}

function startStep(duel, actor, dir, since) {
  const [dx, dy] = DUEL_DIRS[dir]
  if (!walkable(duel, actor.x + dx, actor.y + dy)) return false
  actor.fromX = actor.x
  actor.fromY = actor.y
  actor.x += dx
  actor.y += dy
  actor.moving = true
  actor.moveStart = since
  actor.moveEnd = since + stepMsOf(actor)
  return true
}

/** Fait vivre un combattant pendant ce pas : il finit sa case, pose sa bombe, repart. */
function driveActor(duel, actor, control) {
  let since = duel.t
  if (actor.moving && duel.t >= actor.moveEnd) {
    // (le pas suivant s'enchaîne à l'instant exact où celui-ci a fini : la marche ne saccade pas)
    since = Math.max(actor.moveEnd, duel.t - DUEL_TICK)
    actor.moving = false
    actor.fromX = actor.x
    actor.fromY = actor.y
  }
  const want = control(duel, actor) ?? IDLE
  if (want.bomb) placeBomb(duel, actor)
  if (actor.moving) return
  // un appui : un pas, un seul — contre un mur il est perdu, comme sur la carte
  if (DUEL_DIRS[want.step]) {
    want.stepTaken = true
    actor.facing = want.step
    if (startStep(duel, actor, want.step, since)) return
  }
  for (const dir of [want.dir, want.alt]) {
    if (!DUEL_DIRS[dir]) continue
    if (dir === want.dir) actor.facing = dir
    if (startStep(duel, actor, dir, since)) {
      actor.facing = dir
      return
    }
  }
}

function pickBonus(duel) {
  const entries = Object.entries(R.bonusWeights)
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = rand(duel) * total
  for (const [type, weight] of entries) {
    roll -= weight
    if (roll < 0) return type
  }
  return entries[0][0]
}

function explode(duel, bomb) {
  duel.bombs = duel.bombs.filter((entry) => entry !== bomb)
  const until = duel.t + R.flameMs
  for (const cell of blastCells(duel, bomb.x, bomb.y, bomb.range)) {
    duel.flames.push({ x: cell.x, y: cell.y, arm: cell.arm, tip: cell.tip, crate: cell.crate, since: duel.t, until, owner: bomb.owner })
    if (cell.crate) {
      duel.grid[at(cell.x, cell.y)] = FLOOR
      // (le bonus d'une caisse paraît quand ses flammes retombent)
      if (rand(duel) < R.bonusChance) duel.drops.push({ x: cell.x, y: cell.y, type: pickBonus(duel), at: until })
    }
    const other = bombAt(duel, cell.x, cell.y)
    if (other) other.explodeAt = Math.min(other.explodeAt, duel.t + R.chainMs)
  }
  duel.events.push({ type: 'boom', x: bomb.x, y: bomb.y, range: bomb.range })
}

function applyBonus(duel, actor, bonus) {
  if (bonus.type === 'bomb') actor.bombsMax = Math.min(R.maxBombs, actor.bombsMax + 1)
  if (bonus.type === 'range') actor.range = Math.min(R.maxRange, actor.range + 1)
  if (bonus.type === 'speed') actor.speedUps = Math.min(R.maxSpeedUps, actor.speedUps + 1)
  if (bonus.type === 'shield') actor.shield = true
  duel.events.push({ type: 'pickup', who: actor.id, bonus: bonus.type, x: bonus.x, y: bonus.y })
}

function kill(duel, actor, cause) {
  actor.alive = false
  actor.diedAt = duel.t
  duel.events.push({ type: 'death', who: actor.id, cause })
  if (duel.phase === 'play') {
    duel.phase = 'over'
    duel.settleUntil = duel.t + R.settleMs
    duel.phaseUntil = duel.t + R.outroMs
  }
}

/**
 * Avance la partie d'un pas de DUEL_TICK. `input` : ce que veut le joueur ({ dir, step, bomb }).
 * Un `step` joué (ou perdu contre un mur) est signalé par `input.stepTaken = true`.
 */
export function stepDuel(duel, input = IDLE, inputs = null) {
  if (duel.phase === 'done') return duel
  duel.t += DUEL_TICK
  const now = duel.t

  if (duel.phase === 'intro') {
    if (now >= duel.phaseUntil) {
      duel.phase = 'play'
      duel.playSince = now
      duel.events.push({ type: 'go' })
    }
    return duel
  }

  // la manche est jouée : on nomme le vainqueur, puis on passe à la suite
  if (duel.phase === 'over' && duel.roundWinner === undefined && now >= duel.settleUntil) {
    const alive = duel.actors.filter((actor) => actor.alive)
    duel.roundWinner = alive.length === 1 ? alive[0].id : null
    if (duel.roundWinner !== null) duel.wins[duel.roundWinner] += 1
    duel.events.push({ type: 'roundEnd', winner: duel.roundWinner, wins: [...duel.wins] })
  }
  if (duel.phase === 'over' && now >= duel.phaseUntil) {
    const champion = duel.wins.findIndex((wins) => wins >= R.roundsToWin)
    if (champion >= 0) {
      duel.phase = 'done'
      duel.winner = champion
      duel.events.push({ type: 'match', winner: champion })
    } else {
      startRound(duel)
    }
    return duel
  }
  // (tant que le vainqueur n'est pas nommé, tout continue : un second mort fait match nul)
  const live = duel.phase === 'play' || duel.roundWinner === undefined

  if (live) {
    for (const actor of duel.actors) {
      if (!actor.alive) continue
      const own = inputs?.[actor.id] ?? (actor.id === 0 && !duel.bots[0] ? input : null)
      driveActor(duel, actor, own ? () => own : duel.bots[actor.id] ? botControl : () => IDLE)
    }
  }

  // les bombes dont la mèche est finie — une explosion peut en déclencher d'autres, un peu plus tard
  for (const bomb of [...duel.bombs].sort((a, b) => a.explodeAt - b.explodeAt || a.id - b.id)) {
    if (bomb.explodeAt <= now && duel.bombs.includes(bomb)) explode(duel, bomb)
  }
  duel.flames = duel.flames.filter((flame) => flame.until > now)
  for (const drop of duel.drops.filter((entry) => entry.at <= now)) {
    duel.bonuses.push({ x: drop.x, y: drop.y, type: drop.type, since: now })
  }
  duel.drops = duel.drops.filter((entry) => entry.at > now)

  // la brume se referme
  if (duel.phase === 'play') {
    duel.mist.nextAt ??= duel.playSince + R.mistAfterMs
    if (duel.mist.rings < R.mistRings && now >= duel.mist.nextAt) {
      duel.mist.rings += 1
      duel.mist.nextAt += R.mistEveryMs
      duel.bonuses = duel.bonuses.filter((bonus) => !inMist(duel, bonus.x, bonus.y))
      duel.events.push({ type: 'mist', rings: duel.mist.rings })
    }
  }

  if (live) {
    for (const actor of duel.actors) {
      if (!actor.alive) continue
      const cell = hitCellOf(actor, now)
      const bonus = duel.bonuses.find((entry) => entry.x === cell.x && entry.y === cell.y)
      if (bonus) {
        duel.bonuses = duel.bonuses.filter((entry) => entry !== bonus)
        applyBonus(duel, actor, bonus)
      }
      if (inMist(duel, cell.x, cell.y)) {
        kill(duel, actor, 'mist')
        continue
      }
      if (now < actor.graceUntil || !duel.flames.some((flame) => flame.x === cell.x && flame.y === cell.y)) continue
      if (actor.shield) {
        actor.shield = false
        actor.graceUntil = now + R.shieldGraceMs
        duel.events.push({ type: 'shield', who: actor.id })
      } else {
        kill(duel, actor, 'flame')
      }
    }
  }
  return duel
}

/**
 * Avance la partie de `elapsedMs` (au plus un quart de seconde d'un coup). Rend le temps non consommé.
 * L'appui `input.step`, une fois joué, est effacé de `input` : il ne vaut qu'un pas.
 */
export function advanceDuel(duel, elapsedMs, input = IDLE) {
  let left = Math.min(250, Math.max(0, elapsedMs))
  let first = true
  let step = input.step ?? null
  while (left >= DUEL_TICK) {
    // (la bombe demandée n'est posée qu'une fois, au premier pas ; l'appui ne vaut qu'un pas)
    const now = { ...input, bomb: first && Boolean(input.bomb), step }
    stepDuel(duel, now)
    if (now.stepTaken) step = null
    first = false
    left -= DUEL_TICK
  }
  if (input.step && !step) input.step = null
  return left
}

/** Quand la brume avalera l'anneau `ring` (compté de 0), ou Infinity si elle ne l'atteint pas. */
function mistTimeOf(duel, ring) {
  if (ring >= R.mistRings || duel.playSince == null) return Infinity
  return duel.playSince + R.mistAfterMs + ring * R.mistEveryMs
}

/** Ce que montre l'écran de la brume : les anneaux avalés, et celui qui frémit avant de l'être. */
export function mistView(duel) {
  const next = duel.mist.rings < R.mistRings && duel.playSince != null ? mistTimeOf(duel, duel.mist.rings) : Infinity
  return { rings: duel.mist.rings, warning: duel.phase === 'play' && next - duel.t <= R.mistWarnMs, nextAt: next }
}

/* ───────── Le Boutefeu joue seul ───────── */

const MARGIN = 70
/** Il ne s'occupe de la brume que lorsqu'elle approche : sinon toute l'arène lui paraîtrait condamnée. */
const MIST_HORIZON = 9000

/**
 * Quand chaque case brûlera, d'après les bombes de `bombs` (avec leurs explosions en chaîne), les
 * flammes en cours et la brume : une table case → liste de [début, fin].
 */
function dangerMap(duel, bombs) {
  const list = bombs.map((bomb) => ({ at: bomb.explodeAt, x: bomb.x, y: bomb.y, cells: blastCells(duel, bomb.x, bomb.y, bomb.range) }))
  let changed = true
  while (changed) {
    changed = false
    for (const first of list) {
      for (const second of list) {
        if (first === second || first.at + R.chainMs >= second.at) continue
        if (first.cells.some((cell) => cell.x === second.x && cell.y === second.y)) {
          second.at = first.at + R.chainMs
          changed = true
        }
      }
    }
  }
  const danger = new Map()
  const add = (x, y, from, to) => {
    const key = at(x, y)
    if (!danger.has(key)) danger.set(key, [])
    danger.get(key).push([from, to])
  }
  for (const bomb of list) for (const cell of bomb.cells) add(cell.x, cell.y, bomb.at, bomb.at + R.flameMs)
  for (const flame of duel.flames) add(flame.x, flame.y, duel.t, flame.until)
  for (let y = 0; y < R.rows; y += 1) {
    for (let x = 0; x < R.cols; x += 1) {
      const when = mistTimeOf(duel, ringOf(x, y))
      if (when - duel.t <= MIST_HORIZON) add(x, y, Math.max(duel.t, when - 400), Infinity)
    }
  }
  return danger
}

/** Vrai si rien ne brûle sur cette case entre `from` et `to`. */
function clearDuring(danger, key, from, to) {
  const spans = danger.get(key)
  if (!spans) return true
  return !spans.some(([start, end]) => start - MARGIN < to && end + MARGIN > from)
}

/** Vrai si plus rien ne brûlera sur cette case à partir de `from`. */
function clearAfter(danger, key, from) {
  const spans = danger.get(key)
  if (!spans) return true
  return !spans.some(([, end]) => end + MARGIN > from)
}

/**
 * Toutes les cases que ce combattant peut atteindre sans brûler en route, en partant maintenant :
 * une table case → { x, y, steps, dir (le premier pas), at (l'heure d'arrivée) }. `open` : une case
 * à tenir pour libre même si une bombe s'y trouve (celle qu'il vient de poser sous lui).
 */
function reachable(duel, actor, danger, { maxSteps = 16, blocked = null, from = null } = {}) {
  const step = stepMsOf(actor)
  const start = { x: from?.x ?? actor.x, y: from?.y ?? actor.y, steps: 0, dir: null, at: from?.at ?? duel.t }
  const seen = new Map([[at(start.x, start.y), start]])
  const queue = [start]
  while (queue.length) {
    const node = queue.shift()
    if (node.steps >= maxSteps) continue
    const leaves = node.at
    for (const dir of DIR_NAMES) {
      const [dx, dy] = DUEL_DIRS[dir]
      const x = node.x + dx
      const y = node.y + dy
      const key = at(x, y)
      if (!inside(x, y) || seen.has(key) || !walkable(duel, x, y) || blocked?.(x, y)) continue
      // on quitte une case à mi-pas, on est sur la suivante ensuite
      if (!clearDuring(danger, at(node.x, node.y), leaves, leaves + step / 2)) continue
      if (!clearDuring(danger, key, leaves + step / 2, leaves + step)) continue
      const next = { x, y, steps: node.steps + 1, dir: node.dir ?? dir, at: leaves + step }
      seen.set(key, next)
      queue.push(next)
    }
  }
  return seen
}

/** La case sûre la plus proche (où plus rien ne brûlera une fois arrivé), ou null. */
function nearestShelter(duel, actor, danger, options) {
  let best = null
  for (const [key, node] of reachable(duel, actor, danger, options)) {
    if (!clearAfter(danger, key, node.at)) continue
    if (!best || node.steps < best.steps) best = node
  }
  return best
}

/** Les bombes que ce combattant a remarquées : les siennes tout de suite, celles de l'autre après un instant. */
function knownBombs(duel, id, noticeMs) {
  return duel.bombs.filter((bomb) => bomb.owner === id || duel.t - bomb.placedAt >= noticeMs)
}

/**
 * Ce que vaudrait une bombe posée ici, maintenant : null s'il ne peut pas la poser ou ne pourrait plus
 * s'en éloigner ; sinon { dir (par où filer), crates, reached (l'autre est dans le souffle), trap
 * (l'autre n'aurait plus aucun abri) }.
 */
function bombOption(duel, actor, known) {
  const foe = duel.actors[1 - actor.id]
  if (duel.phase !== 'play' || bombAt(duel, actor.x, actor.y)) return null
  if (duel.bombs.filter((bomb) => bomb.owner === actor.id).length >= actor.bombsMax) return null
  const mine = { x: actor.x, y: actor.y, range: actor.range, owner: actor.id, placedAt: duel.t, explodeAt: duel.t + R.fuseMs }
  const exit = nearestShelter(duel, actor, dangerMap(duel, [...known, mine]))
  if (!exit?.dir) return null
  const blast = blastCells(duel, actor.x, actor.y, actor.range)
  const option = { dir: exit.dir, crates: blast.filter((cell) => cell.crate).length, reached: false, trap: false }
  if (foe.alive) {
    const spot = hitCellOf(foe, duel.t)
    option.reached = blast.some((cell) => (cell.x === spot.x && cell.y === spot.y) || (cell.x === foe.x && cell.y === foe.y))
    // ce que l'autre pourrait encore faire, bombe posée : s'il n'a plus d'abri, c'est un piège
    const forFoe = dangerMap(duel, [...duel.bombs, mine])
    option.trap = !nearestShelter(duel, foe, forFoe, { blocked: (x, y) => x === actor.x && y === actor.y })
  }
  return option
}

/** Ce que décide un combattant qui joue seul, à l'instant où il peut agir. */
export function botControl(duel, actor) {
  const bot = duel.bots[actor.id]
  if (actor.moving || duel.t < bot.waitUntil) return IDLE
  const foe = duel.actors[1 - actor.id]
  const known = knownBombs(duel, actor.id, bot.noticeMs)
  const danger = dangerMap(duel, known)
  const here = at(actor.x, actor.y)

  // (réglage d'essai : un joueur maladroit, qui part parfois au hasard)
  if (bot.slip && rand(duel) < bot.slip) {
    const dir = DIR_NAMES[Math.floor(rand(duel) * DIR_NAMES.length)]
    return { dir, alt: null, bomb: false }
  }

  // 1. Sa case va brûler : il file vers l'abri le plus proche — en refermant le piège s'il en tient un.
  if (!clearAfter(danger, here, duel.t)) {
    const snare = bombOption(duel, actor, known)
    if (snare?.trap) return { dir: snare.dir, alt: null, bomb: true }
    const shelter = nearestShelter(duel, actor, danger)
    if (shelter?.dir) return { dir: shelter.dir, alt: null, bomb: false }
    // aucun abri : il tente la case voisine qui brûle le plus tard
    let late = null
    for (const dir of DIR_NAMES) {
      const [dx, dy] = DUEL_DIRS[dir]
      const x = actor.x + dx
      const y = actor.y + dy
      if (!walkable(duel, x, y)) continue
      const first = Math.min(...(danger.get(at(x, y)) ?? [[Infinity]]).map(([start]) => start))
      if (!late || first > late.first) late = { dir, first }
    }
    const mine = Math.min(...(danger.get(here) ?? [[Infinity]]).map(([start]) => start))
    if (late && late.first > mine) return { dir: late.dir, alt: null, bomb: false }
    bot.waitUntil = duel.t + 60
    return IDLE
  }

  // 2. Il est à l'abri : poser ici vaut-il le coup, et pourra-t-il s'en sortir ?
  const free = duel.bombs.filter((bomb) => bomb.owner === actor.id).length < actor.bombsMax
  const option = bombOption(duel, actor, known)
  if (option && (option.crates > 0 || option.trap || (option.reached && rand(duel) < bot.aggro))) {
    return { dir: option.dir, alt: null, bomb: true }
  }

  // 3. Sinon il va là où il a le plus à gagner : un bonus, des caisses à faire sauter, le joueur à portée.
  const paths = reachable(duel, actor, danger)
  const cratesLeft = duel.grid.includes(CRATE)
  const target = foe.alive ? hitCellOf(foe, duel.t) : null
  const choices = []
  for (const [key, node] of paths) {
    if (!clearAfter(danger, key, node.at)) continue
    let score = -node.steps * 3
    let bombing = 0
    if (duel.bonuses.some((bonus) => bonus.x === node.x && bonus.y === node.y)) score += 60
    // (là où il se tient, il vient de renoncer à poser : cette case ne l'attire plus pour cela)
    if (free && node.steps > 0) {
      const blast = blastCells(duel, node.x, node.y, actor.range)
      bombing += blast.filter((cell) => cell.crate).length * 10
      if (target && blast.some((cell) => cell.x === target.x && cell.y === target.y)) bombing += 40 * bot.aggro
    }
    // (il creuse vers le joueur plutôt que de vider l'arène)
    if (target) score -= (Math.abs(node.x - target.x) + Math.abs(node.y - target.y)) * (cratesLeft ? 2.5 : 3)
    // (une impasse est un piège tout prêt : il s'en méfie)
    const exits = DIR_NAMES.filter((dir) => walkable(duel, node.x + DUEL_DIRS[dir][0], node.y + DUEL_DIRS[dir][1])).length
    if (exits <= 1) score -= 6
    choices.push({ ...node, score, bombing })
  }
  // une case ne vaut pour ses caisses que s'il pourra s'en éloigner une fois la bombe posée
  let best = null
  let checks = 0
  for (const choice of choices.sort((a, b) => b.score + b.bombing - (a.score + a.bombing))) {
    if (best && choice.score + choice.bombing <= best.total) break
    let total = choice.score
    if (choice.bombing > 0 && checks < 8) {
      checks += 1
      const bomb = { x: choice.x, y: choice.y, range: actor.range, owner: actor.id, placedAt: choice.at, explodeAt: choice.at + R.fuseMs }
      const after = dangerMap(duel, [...known, bomb])
      if (nearestShelter(duel, actor, after, { from: choice })?.steps > 0) total += choice.bombing
    }
    if (!best || total > best.total) best = { ...choice, total }
  }
  if (best?.dir) return { dir: best.dir, alt: null, bomb: false }
  bot.waitUntil = duel.t + bot.thinkMs
  return IDLE
}
