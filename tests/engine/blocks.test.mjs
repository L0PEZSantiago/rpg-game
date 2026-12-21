/**
 * Blocs à pousser et à tirer, plaques de pression, runes — et les bombes qu'on pousse du pied.
 *
 *   - les règles, une par une, sur un étage d'essai : pousser, tirer, le bord du dallage, ce qui arrête
 *     un bloc ; les plaques (un bloc, ou un joueur quand on est plusieurs ; la plaque lourde) ; ce
 *     qu'une énigme ouvre (herse, passerelle, mur, coffre) ; la rune qui remet les blocs en place ;
 *     la Télékinésie, qui ne déplace rien de lourd ; les murs d'une énigme, qui tiennent ;
 *   - les bombes allumées et les tonneaux : poussés d'une case, enjambés sinon, jamais sur une plaque ;
 *   - les salles : leurs règles de dessin, la leçon de la première carte ;
 *   - CHAQUE SALLE SE RÉSOUT SEUL : un solveur écrit ici, à part du moteur, trouve les gestes, et le
 *     moteur les rejoue un par un ;
 *   - L'ANTI-BLOCAGE : après des dizaines de poussées et de tirages au hasard, la sortie se rejoint,
 *     la rune aussi, elle remet tout en place, et l'énigme se résout encore ;
 *   - sauvegardes : les blocs survivent à un chargement, une ancienne sauvegarde n'en a pas.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calmFloor, campaignProblems, openPlan, plainFloor, saved, seeded, useGame } from './lib/harness.mjs'
import { GUEST_ACTIONS } from '../../src/net/coop.js'

const game = useGame()

const ROOM_W = 6
const ROOM_H = 4
const ORIGINS = [{ x: 1, y: 1 }, { x: 9, y: 1 }, { x: 1, y: 7 }, { x: 9, y: 7 }]
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const CLASSES = ['warrior', 'mage', 'archer', 'druid']
const BLOCK_ZONES = ['drag', 'footbridge', 'twins', 'blocked', 'hidden', 'riser', 'trio', 'webbed']
const key = (x, y) => `${x},${y}`
const keyOf = (cell) => key(cell.x, cell.y)
const place = (player, cell) => { player.position = { x: cell.x, y: cell.y } }
const tileAt = (state, x, y) => state.tiles[y][x]
const setTile = (state, x, y, tile) => { state.tiles[y] = state.tiles[y].slice(0, x) + tile + state.tiles[y].slice(x + 1) }
const fxSince = (state, seq) => state.fx.filter((fx) => fx.id > seq)

/** Fait passer `ms` millisecondes par petits tics, comme celui qui héberge. */
function advance(run, ms, slice = 100) {
  const events = []
  for (let left = ms; left > 0; left -= slice) events.push(...game.engine.tickWorld(run, Math.min(slice, left)))
  return events
}

/* ───────── L'étage d'essai ───────── */

/**
 * Une salle nue, un dallage en T, deux blocs, deux plaques, une rune — et tout ce qu'une énigme sait
 * ouvrir : une herse (12,5), un mur (12,7), une passerelle (12,9), un coffre qui sort du sol (8,7).
 *
 *      4 5 6 7 8          A : bloc de pierre (5,5)      B : grosse caisse (6,6)
 *   5  : A : : U          U : plaque lourde (8,5)       _ : plaque (6,7)
 *   6      B              * : la rune (4,7)             # : un mur contre le dallage (3,6)
 *   7  *   _   e
 */
const PLAN = [
  '################',
  '#..............#',
  '#.........#....#',
  '#..............#',
  '#..............#',
  '#...........%..#',
  '#..#...........#',
  '#...........#..#',
  '#..............#',
  '#...........~..#',
  '#..............#',
  '################',
]
const AREA = [[4, 5], [5, 5], [6, 5], [7, 5], [8, 5], [6, 6], [6, 7]]

function lab(classes = ['warrior']) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: classes[0], difficulty: 'normal' })
  for (const [index, classId] of classes.slice(1).entries()) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][index], classId })
  const mapIndex = data.MAP_ORDER.findIndex((id, index) => index > 0 && !(data.MAPS[id].levers ?? []).length && !data.MAPS[id].leverPuzzle)
  const mapId = data.MAP_ORDER[mapIndex]
  for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  const state = plainFloor(run.world.maps[mapId])
  delete state.width
  delete state.passage
  delete state.assembled
  const plates = [
    { id: 'plate_heavy', kind: 'plate', x: 8, y: 5, open: true, heavy: true, puzzle: 'puzzle_lab' },
    { id: 'plate_round', kind: 'plate', x: 6, y: 7, open: true, puzzle: 'puzzle_lab' },
  ]
  const opens = [
    { id: 'slab_lab', kind: 'slab', x: 12, y: 5, open: false, puzzle: 'puzzle_lab' },
    { id: 'wall_lab', kind: 'secret_wall', x: 12, y: 7, open: false, puzzle: 'puzzle_lab' },
    { id: 'bridge_lab', kind: 'drawbridge', x: 12, y: 9, open: false, puzzle: 'puzzle_lab' },
  ]
  Object.assign(state, {
    tiles: [...PLAN],
    start: { x: 1, y: 10 },
    exit: { ...state.exit, x: 14, y: 1 },
    secretPortal: null,
    backPortal: null,
    campPortal: null,
    npcs: [], chests: [], resources: [], traps: [], enemies: [], cracks: [], barrels: [], bombs: [], blasts: [], blastSeq: 0,
    obstacles: [...plates, ...opens], obstacleLevers: [], cacheLevers: [], levers: {}, noSpawnZones: [], modifiers: [], event: null, coop: null,
    brokenWalls: [], bossRooms: [], discovered: [], fx: [], fxSeq: 0,
    blocks: [
      { id: 'block_a', kind: 'stone', x: 5, y: 5, home: [5, 5], puzzle: 'puzzle_lab' },
      { id: 'block_b', kind: 'crate', x: 6, y: 6, home: [6, 6], puzzle: 'puzzle_lab' },
    ],
    puzzles: [{ id: 'puzzle_lab', area: AREA.map((cell) => [...cell]), rune: [4, 7], plates: plates.map((plate) => plate.id), opens: opens.map((entry) => entry.id), chests: [[8, 7]], solved: false }],
  })
  setTile(state, 5, 5, data.OBSTACLE_TILE)
  setTile(state, 6, 6, data.OBSTACLE_TILE)
  run.playerOrder.forEach((pid, index) => place(run.players[pid], { x: 1 + index, y: 10 }))
  for (const pid of run.playerOrder) engine.syncVitals(run, pid, true)
  const [a, b] = state.blocks
  const [heavy, round] = plates
  return { run, mapId, state, me: run.players.p1, bo: run.players.p2, a, b, heavy, round, puzzle: state.puzzles[0] }
}

/** `pid`, posé en (x, y), fait un pas (dx, dy) ; `pull` : en tenant le bloc qui est dans son dos. */
function step(ctx, pid, x, y, dx, dy, pull = false) {
  place(ctx.run.players[pid], { x, y })
  return game.engine.attemptMove(ctx.run, pid, dx, dy, pull ? { pull: true } : {})
}

const sound = (ctx) => assert.deepEqual(campaignProblems(game.engine, ctx.run), [])

/* ───────── Pousser, tirer ───────── */

test('pousser un bloc : on marche contre lui, il avance d’une case et on le suit — tant qu’il reste sur son dallage', () => {
  const { data } = game
  const ctx = lab()
  const { state, me, a } = ctx
  assert.equal(tileAt(state, 5, 5), data.OBSTACLE_TILE, 'la case d’un bloc est fermée : on ne la traverse pas')
  let seq = state.fxSeq
  let moved = step(ctx, 'p1', 4, 5, 1, 0)
  assert.deepEqual([moved.ok, moved.pushed], [true, 'block'])
  assert.deepEqual([a.x, a.y, me.position], [6, 5, { x: 5, y: 5 }], 'le bloc a avancé, celui qui pousse a pris sa place')
  assert.deepEqual([tileAt(state, 5, 5), tileAt(state, 6, 5)], ['.', data.OBSTACLE_TILE])
  assert.deepEqual(fxSince(state, seq), [{ id: seq + 1, kind: 'slide', block: 'block_a', how: 'push', x: 6, y: 5, from: [5, 5], pid: 'p1' }], 'ce que l’écran montre : le bloc glisse, et qui le pousse')
  // une case par poussée, encore et encore
  assert.equal(game.engine.attemptMove(ctx.run, 'p1', 1, 0).ok, true)
  assert.deepEqual([a.x, me.position.x], [7, 6])
  // au bord du dallage, il bute : ni lui ni celui qui pousse n'avancent
  seq = state.fxSeq
  moved = step(ctx, 'p1', 7, 6, 0, -1)
  assert.deepEqual([moved.ok, moved.obstacle], [false, 'block'])
  assert.match(moved.reason, /bord du dallage/)
  assert.deepEqual([a.x, a.y, me.position, state.fxSeq], [7, 5, { x: 7, y: 6 }, seq])
  sound(ctx)
})

test('ce qui arrête un bloc : un autre bloc, quelqu’un sur son chemin, une charge posée là', () => {
  const ctx = lab(['warrior', 'archer'])
  const { state, bo, a, b } = ctx
  // la caisse, poussée vers le haut, bute contre le bloc de pierre amené devant elle
  assert.equal(step(ctx, 'p1', 4, 5, 1, 0).ok, true)
  let moved = step(ctx, 'p1', 6, 7, 0, -1)
  assert.deepEqual([moved.ok, moved.obstacle], [false, 'block'])
  assert.match(moved.reason, /arrête le bloc/)
  assert.deepEqual([b.x, b.y], [6, 6])
  // un allié debout sur le chemin
  place(bo, { x: 7, y: 5 })
  moved = step(ctx, 'p1', 5, 5, 1, 0)
  assert.equal(moved.ok, false)
  assert.match(moved.reason, /Quelqu’un se tient/)
  assert.deepEqual([a.x, a.y], [6, 5])
  // un tonneau de poudre
  place(bo, { x: 2, y: 10 })
  state.barrels.push({ id: 'keg', x: 7, y: 5 })
  moved = step(ctx, 'p1', 5, 5, 1, 0)
  assert.equal(moved.ok, false)
  assert.match(moved.reason, /arrête le bloc/)
  state.barrels = []
  assert.equal(step(ctx, 'p1', 5, 5, 1, 0).ok, true, 'le chemin dégagé, il repart')
  sound(ctx)
})

test('tirer un bloc : on le tient, on recule, il suit — sans le tenir, il reste où il est', () => {
  const { engine, data } = game
  const ctx = lab()
  const { run, state, me, a } = ctx
  // le bouton d'action propose de l'agripper dès qu'on est contre lui
  place(me, { x: 6, y: 5 })
  assert.deepEqual(engine.nearbyInteractions(run, 'p1').filter((entry) => entry.kind === 'block').map((entry) => entry.key).sort(), ['block:block_a', 'block:block_b'])
  // s'éloigner sans le tenir : il ne bouge pas
  assert.equal(engine.attemptMove(run, 'p1', 1, 0).ok, true)
  assert.deepEqual([a.x, me.position.x], [5, 7])
  // le tenir et reculer : il vient
  const seq = state.fxSeq
  const pulled = step(ctx, 'p1', 6, 5, 1, 0, true)
  assert.deepEqual([pulled.ok, pulled.pulled], [true, true])
  assert.deepEqual([a.x, a.y, me.position], [6, 5, { x: 7, y: 5 }])
  assert.deepEqual([tileAt(state, 5, 5), tileAt(state, 6, 5)], ['.', data.OBSTACLE_TILE])
  assert.deepEqual(fxSince(state, seq), [{ id: seq + 1, kind: 'slide', block: 'block_a', how: 'pull', x: 6, y: 5, from: [5, 5], pid: 'p1' }])
  // on ne tient que ce qui est dans son dos : de côté, on marche simplement
  const aside = step(ctx, 'p1', 7, 5, 0, 1, true)
  assert.deepEqual([aside.ok, aside.pulled, a.x, a.y], [true, undefined, 6, 5])
  // hors du dallage, le bloc ne suit pas : tant qu'on le tient, on ne recule pas non plus
  assert.equal(step(ctx, 'p1', 7, 5, 1, 0, true).ok, true)
  assert.deepEqual([a.x, me.position.x], [7, 8])
  assert.equal(engine.attemptMove(run, 'p1', 1, 0, { pull: true }).ok, true)
  assert.deepEqual([a.x, me.position.x], [8, 9], 'jusqu’à la dernière dalle')
  const stuck = engine.attemptMove(run, 'p1', 1, 0, { pull: true })
  assert.deepEqual([stuck.ok, stuck.obstacle], [false, 'block'])
  assert.match(stuck.reason, /bord du dallage/)
  assert.deepEqual([a.x, me.position.x], [8, 9])
  assert.equal(engine.attemptMove(run, 'p1', 1, 0).ok, true, 'on le lâche, et on s’en va')
  assert.deepEqual([a.x, me.position.x], [8, 10])
  // dos au mur : pas la place de reculer
  place(me, { x: 9, y: 5 })
  a.x = 8
  const wall = step(ctx, 'p1', 2, 6, 1, 0, true)
  assert.equal(wall.ok, false, 'un mur dans le dos de qui recule : rien ne bouge')
  sound(ctx)
})

/* ───────── Les plaques ───────── */

test('une plaque s’enfonce sous un bloc ; toutes enfoncées, l’énigme ouvre tout pour de bon : herse, mur, passerelle, coffre', () => {
  const { engine, data } = game
  const ctx = lab()
  const { run, mapId, state, me, a, b, heavy, round, puzzle } = ctx
  // seul, se tenir sur une plaque ne fait rien : il faut les blocs
  assert.equal(step(ctx, 'p1', 6, 8, 0, -1).ok, true)
  assert.deepEqual([me.position, Boolean(round.down)], [{ x: 6, y: 7 }, false])
  // le bloc de pierre jusqu'à la plaque lourde
  for (const x of [4, 5, 6]) assert.equal(step(ctx, 'p1', x, 5, 1, 0).ok, true)
  assert.deepEqual([a.x, heavy.down, Boolean(round.down), puzzle.solved], [8, true, false, false])
  assert.deepEqual(state.fx.at(-1), { id: state.fxSeq, kind: 'press', x: 8, y: 5, down: true })
  assert.deepEqual([tileAt(state, 12, 5), tileAt(state, 12, 7), tileAt(state, 12, 9), state.chests.length], [data.OBSTACLE_TILE, '#', '~', 0], 'une plaque sur deux : rien ne s’ouvre')
  // le retirer : la plaque remonte
  assert.equal(step(ctx, 'p1', 9, 5, -1, 0).ok, true)
  assert.deepEqual([a.x, heavy.down], [7, false])
  assert.equal(step(ctx, 'p1', 6, 5, 1, 0).ok, true)
  // la caisse sur l'autre plaque : tout s'ouvre
  const seq = state.fxSeq
  assert.equal(step(ctx, 'p1', 6, 5, 0, 1).ok, true)
  assert.deepEqual([b.y, round.down, puzzle.solved], [7, true, true])
  assert.deepEqual([tileAt(state, 12, 5), tileAt(state, 12, 7), tileAt(state, 12, 9)], ['.', '.', '.'], 'la herse se lève, le mur s’ouvre, la passerelle se déploie')
  assert.ok(state.obstacles.filter((entry) => puzzle.opens.includes(entry.id)).every((entry) => entry.open))
  const chest = state.chests.find((entry) => entry.risen)
  assert.deepEqual([chest.x, chest.y, chest.opened, chest.shared], [8, 7, false, true], 'un coffre sort du sol, butin commun')
  const shown = fxSince(state, seq).map((fx) => [fx.kind, fx.type ?? fx.how ?? null, fx.x, fx.y])
  for (const wanted of [['press', null, 6, 7], ['open', 'slab', 12, 5], ['open', 'secret_wall', 12, 7], ['open', 'drawbridge', 12, 9], ['rise', null, 8, 7]]) {
    assert.ok(shown.some((fx) => fx.join() === wanted.join()), `l’écran montre ${wanted.join(' ')}`)
  }
  assert.ok(state.fx.filter((fx) => fx.kind === 'open').every((fx) => fx.how === 'plate'))
  assert.ok(me.eventLog.some((line) => /Les plaques s’enfoncent/.test(String(line.text ?? line))), 'le journal le dit')
  // pour de bon : les blocs repartis, tout reste ouvert et les plaques restent enfoncées
  assert.equal(step(ctx, 'p1', 6, 8, 0, -1).ok, true)
  assert.deepEqual([b.y, round.down, heavy.down, puzzle.solved, tileAt(state, 12, 5)], [6, true, true, true, '.'])
  // on passe par où c'était fermé, et le coffre s'ouvre
  assert.equal(step(ctx, 'p1', 11, 7, 1, 0).ok, true)
  assert.equal(engine.wallFate(run, mapId, 12, 7), null, 'ce n’est plus un mur')
  place(me, { x: 8, y: 8 })
  assert.equal(engine.openNearbyChest(run, 'p1', chest).ok, true)
  sound(ctx)
})

test('à plusieurs : un joueur debout sur une plaque l’enfonce aussi — pas sur la plaque lourde, qui veut un bloc', () => {
  const { engine, data } = game
  const ctx = lab(['warrior', 'archer'])
  const { run, state, bo, a, heavy, round, puzzle } = ctx
  // l'allié monte sur la plaque : elle s'enfonce ; il en descend : elle remonte
  assert.equal(step(ctx, 'p2', 6, 8, 0, -1).ok, true)
  assert.deepEqual([round.down, state.fx.at(-1).kind, state.fx.at(-1).down], [true, 'press', true])
  assert.equal(engine.attemptMove(run, 'p2', 0, 1).ok, true)
  assert.deepEqual([round.down, state.fx.at(-1).down], [false, false])
  // la plaque lourde : un joueur n'y pèse rien
  assert.equal(step(ctx, 'p2', 8, 4, 0, 1).ok, true)
  assert.deepEqual([bo.position, Boolean(heavy.down)], [{ x: 8, y: 5 }, false])
  place(bo, { x: 2, y: 10 })
  // un bloc sur la lourde, l'allié sur l'autre : l'énigme est résolue avec un seul bloc poussé
  for (const x of [4, 5, 6]) assert.equal(step(ctx, 'p1', x, 5, 1, 0).ok, true)
  assert.deepEqual([a.x, heavy.down, puzzle.solved], [8, true, false])
  assert.equal(step(ctx, 'p2', 6, 8, 0, -1).ok, true)
  assert.deepEqual([puzzle.solved, tileAt(state, 12, 5)], [true, '.'])
  // il en descend : c'est ouvert pour de bon
  assert.equal(engine.attemptMove(run, 'p2', 0, 1).ok, true)
  assert.deepEqual([puzzle.solved, round.down, tileAt(state, 12, 5), tileAt(state, 12, 9)], [true, true, '.', '.'])
  assert.equal(data.PUZZLE_RULES.drawnChance > 0, true)
  sound(ctx)
})

test('à plusieurs : celui qui tenait une plaque s’en va (il quitte la partie) — au tic suivant, elle remonte', () => {
  const { engine } = game
  const ctx = lab(['warrior', 'archer'])
  const { run, round } = ctx
  assert.equal(step(ctx, 'p2', 6, 8, 0, -1).ok, true)
  assert.equal(round.down, true)
  engine.setPlayerPresence(run, 'p2', false)
  advance(run, 200)
  assert.equal(round.down, false, 'plus personne dessus : elle remonte')
  sound(ctx)
})

/* ───────── La rune ───────── */

test('la rune : elle ne s’offre que si un bloc a bougé, et ramène chacun à sa place — sauf celui dont la place est prise', () => {
  const { engine, data } = game
  const ctx = lab(['warrior', 'archer'])
  const { run, state, me, bo, a, b, puzzle } = ctx
  const runes = () => engine.nearbyInteractions(run, 'p1').filter((entry) => entry.kind === 'rune')
  place(me, { x: 4, y: 8 })
  assert.deepEqual(runes(), [], 'tout est en place : rien à remettre')
  assert.equal(engine.resetPuzzle(run, 'p1', puzzle.id).ok, false)
  // les deux blocs dérangés
  assert.equal(step(ctx, 'p1', 4, 5, 1, 0).ok, true)
  assert.equal(step(ctx, 'p1', 5, 5, 1, 0).ok, true)
  assert.equal(step(ctx, 'p1', 6, 5, 0, 1).ok, true)
  assert.deepEqual([a.x, a.y, b.x, b.y], [7, 5, 6, 7])
  // loin de la rune : rien ; contre elle : le bouton d'action la propose
  assert.deepEqual(runes(), [])
  assert.equal(engine.resetPuzzle(run, 'p1', puzzle.id).ok, false, 'il faut y être')
  place(me, { x: 4, y: 8 })
  assert.deepEqual(runes().map((entry) => [entry.key, entry.x, entry.y]), [[`rune:${puzzle.id}`, 4, 7]])
  // un allié debout à la place de la caisse : elle reste, l'autre revient
  place(bo, { x: 6, y: 6 })
  let seq = state.fxSeq
  let reset = engine.resetPuzzle(run, 'p1', puzzle.id)
  assert.deepEqual([reset.ok, reset.moved, reset.stayed], [true, 1, 1])
  assert.deepEqual([a.x, a.y, b.x, b.y], [5, 5, 6, 7])
  assert.deepEqual([tileAt(state, 5, 5), tileAt(state, 7, 5), tileAt(state, 6, 7)], [data.OBSTACLE_TILE, '.', data.OBSTACLE_TILE])
  assert.deepEqual(fxSince(state, seq).filter((fx) => fx.kind !== 'press').map((fx) => [fx.kind, fx.how ?? null, fx.x, fx.y, fx.from ?? null]), [['slide', 'reset', 5, 5, [7, 5]], ['rune', null, 4, 7, null]], 'ce que l’écran montre : le bloc revient, la rune s’illumine')
  // la place toujours prise : la rune ne peut rien de plus, et le dit
  reset = engine.resetPuzzle(run, 'p1', puzzle.id)
  assert.deepEqual([reset.ok, reset.obstacle], [false, 'rune'])
  assert.match(reset.reason, /place d’un bloc/)
  // l'allié s'écarte : la caisse revient à son tour
  place(bo, { x: 2, y: 10 })
  seq = state.fxSeq
  assert.equal(engine.resetPuzzle(run, 'p1', puzzle.id).ok, true)
  assert.deepEqual([b.x, b.y, tileAt(state, 6, 6), tileAt(state, 6, 7)], [6, 6, data.OBSTACLE_TILE, '.'])
  assert.deepEqual(runes(), [])
  assert.ok(GUEST_ACTIONS.has('resetPuzzle'), 'un invité peut la toucher aussi')
  sound(ctx)
})

test('la rune après la réussite : les blocs reviennent, ce qui est ouvert le reste', () => {
  const { engine } = game
  const ctx = lab()
  const { run, state, me, a, b, heavy, round, puzzle } = ctx
  for (const x of [4, 5, 6]) assert.equal(step(ctx, 'p1', x, 5, 1, 0).ok, true)
  // (la caisse : on fait le tour pour la pousser vers le bas)
  assert.equal(step(ctx, 'p1', 6, 5, 0, 1).ok, true)
  assert.equal(puzzle.solved, true)
  place(me, { x: 4, y: 8 })
  assert.equal(engine.resetPuzzle(run, 'p1', puzzle.id).ok, true)
  assert.deepEqual([a.x, a.y, b.x, b.y], [5, 5, 6, 6])
  assert.deepEqual([puzzle.solved, heavy.down, round.down, tileAt(state, 12, 5), state.chests.filter((chest) => chest.risen).length], [true, true, true, '.', 1])
  sound(ctx)
})

/* ───────── Ce qui ne déplace pas un bloc ───────── */

test('un bloc est lourd : la Télékinésie ne le saisit pas, une explosion ne le déplace pas, et il bouche la vue', () => {
  const { engine, data } = game
  const ctx = lab(['mage'])
  const { run, mapId, state, me, a, b } = ctx
  // un tonneau à portée du mage, pour que son sort ait de quoi saisir — mais jamais un bloc
  place(me, { x: 5, y: 8 })
  const field = engine.fieldSkillState(run, 'p1')
  assert.equal(field.skill.kind, 'telekinesis')
  assert.ok(!(field.targets ?? []).some((target) => [keyOf(a), keyOf(b)].includes(key(target.x, target.y)) || target.kind === 'block'), 'aucun bloc parmi ce que le sort saisit')
  engine.useFieldSkill(run, 'p1', 'block:block_a')
  assert.deepEqual([a.x, a.y, b.x, b.y], [5, 5, 6, 6])
  // une bombe posée contre lui : il reste là, et sa case reste fermée
  place(me, { x: 5, y: 4 })
  me.materials.bomb = 1
  const placed = engine.placeBomb(run, 'p1')
  assert.equal(placed.ok, true)
  place(me, { x: 1, y: 10 })
  run.clock.maps[mapId].bombs[placed.bomb.id] = run.clock.t
  assert.ok(engine.tickWorld(run, 1).some((event) => event.type === 'blast'))
  assert.deepEqual([a.x, a.y, tileAt(state, 5, 5)], [5, 5, data.OBSTACLE_TILE])
  engine.syncVitals(run, 'p1', true)
  // derrière la caisse, un coffre : le mage ne le voit pas d'en face, donc ne le ramène pas
  state.chests.push({ id: 'chest_far', x: 6, y: 8, opened: false, icon: '', rarityBias: 'common' })
  place(me, { x: 6, y: 4 })
  a.x = 4
  setTile(state, 5, 5, '.')
  setTile(state, 4, 5, data.OBSTACLE_TILE)
  assert.ok(!(engine.fieldSkillState(run, 'p1').targets ?? []).some((target) => target.kind === 'chest'), 'la caisse bouche la vue')
  place(me, { x: 7, y: 8 })
  assert.ok(!(engine.fieldSkillState(run, 'p1').targets ?? []).some((target) => target.kind === 'chest' && target.x !== 6), 'de côté, il est trop près pour être saisi — et rien d’autre ne l’est')
})

test('les murs d’une énigme tiennent : contre son dallage, contre sa rune — un mur ordinaire, plus loin, tombe', () => {
  const { engine } = game
  const ctx = lab()
  const { run, mapId } = ctx
  assert.equal(engine.wallFate(run, mapId, 10, 2), 'falls', 'un pilier au milieu de la salle')
  assert.notEqual(engine.wallFate(run, mapId, 3, 6), 'falls', 'le mur contre le dallage et la rune')
  assert.ok(engine.wallFate(run, mapId, 3, 6))
  assert.notEqual(engine.wallFate(run, mapId, 12, 7), 'falls', 'le mur à mécanisme lui-même : seule l’énigme l’ouvre')
})

/* ───────── Bombes et tonneaux qu'on pousse ───────── */

test('une bombe allumée se pousse : on marche dedans, elle avance d’une case, sa mèche brûle toujours — et saute où elle est arrivée', () => {
  const { engine, data } = game
  const ctx = lab()
  const { run, mapId, state, me } = ctx
  place(me, { x: 3, y: 2 })
  me.materials.bomb = 1
  const placed = engine.placeBomb(run, 'p1')
  assert.equal(placed.ok, true)
  const bomb = state.bombs[0]
  const lit = run.clock.maps[mapId].bombs[bomb.id]
  assert.equal(engine.attemptMove(run, 'p1', 1, 0).ok, true)
  advance(run, 1000)
  // on revient dessus : elle roule devant soi
  const seq = state.fxSeq
  const moved = engine.attemptMove(run, 'p1', -1, 0)
  assert.deepEqual([moved.ok, moved.pushed], [true, 'charge'])
  assert.deepEqual([bomb.x, bomb.y, me.position], [2, 2, { x: 3, y: 2 }])
  assert.deepEqual(fxSince(state, seq), [{ id: seq + 1, kind: 'shove', what: 'bomb', charge: bomb.id, x: 2, y: 2, from: [3, 2] }])
  assert.equal(run.clock.maps[mapId].bombs[bomb.id], lit, 'la mèche n’est pas rallumée')
  assert.equal(engine.attemptMove(run, 'p1', -1, 0).ok, true)
  assert.deepEqual([bomb.x, me.position.x], [1, 2])
  // contre le mur, elle ne va pas plus loin : on l'enjambe, comme avant
  const over = engine.attemptMove(run, 'p1', -1, 0)
  assert.deepEqual([over.ok, over.pushed, bomb.x, me.position.x], [true, undefined, 1, 1])
  // elle saute là où elle est, à l'heure dite
  place(me, { x: 9, y: 9 })
  const blasts = advance(run, data.BOMB_RULES.fuseMs - 1000 + 200).filter((event) => event.type === 'blast')
  assert.equal(blasts.length, 1)
  assert.deepEqual([blasts[0].blast.x, blasts[0].blast.y], [1, 2])
  engine.syncVitals(run, 'p1', true)
  sound(ctx)
})

test('un tonneau de poudre se pousse de même ; une charge ne monte pas sur un dallage, et ne pèse rien sur une plaque', () => {
  const { engine } = game
  const ctx = lab(['warrior', 'archer'])
  const { run, state, me, bo, round } = ctx
  state.barrels.push({ id: 'keg', x: 5, y: 2 })
  const keg = state.barrels[0]
  const seq = state.fxSeq
  let moved = step(ctx, 'p1', 4, 2, 1, 0)
  assert.deepEqual([moved.ok, moved.pushed, keg.x, me.position.x], [true, 'charge', 6, 5])
  assert.deepEqual(fxSince(state, seq), [{ id: seq + 1, kind: 'shove', what: 'barrel', charge: 'keg', x: 6, y: 2, from: [5, 2] }])
  // au bord du dallage : il n'y monte pas, on passe par-dessus
  keg.x = 7
  keg.y = 4
  moved = step(ctx, 'p1', 7, 3, 0, 1)
  assert.deepEqual([moved.ok, moved.pushed, keg.x, keg.y, me.position], [true, undefined, 7, 4, { x: 7, y: 4 }])
  // contre un allié : il reste là
  keg.x = 9
  keg.y = 2
  place(bo, { x: 10, y: 2 })
  moved = step(ctx, 'p1', 8, 2, 1, 0)
  assert.deepEqual([moved.ok, moved.pushed, keg.x], [true, undefined, 9])
  // une bombe posée sur une plaque : elle n'enfonce rien (à deux, c'est le joueur qui pèse)
  state.barrels = []
  assert.equal(step(ctx, 'p2', 6, 8, 0, -1).ok, true)
  assert.equal(round.down, true)
  bo.materials.bomb = 1
  assert.equal(engine.placeBomb(run, 'p2').ok, true)
  assert.equal(engine.attemptMove(run, 'p2', 0, 1).ok, true)
  assert.deepEqual([state.bombs.length, state.bombs[0].y, round.down], [1, 7, false], 'la bombe y reste, la plaque remonte')
})

/* ───────── Les salles : règles de dessin ───────── */

/** Résout un dessin (zone ou dallage) : `tiles` avec ses marques ; rend le nombre de gestes, ou null. Les espaces comptent pour des murs. */
function solveDrawing(tiles, start, { pull = true } = {}) {
  const at = (x, y) => tiles[y]?.[x] ?? '#'
  const area = new Set()
  const plates = []
  const blocks = []
  tiles.forEach((row, y) => [...row].forEach((mark, x) => {
    if (':XY_URBW'.includes(mark)) area.add(key(x, y))
    if ('_U'.includes(mark)) plates.push(key(x, y))
    if ('XY'.includes(mark)) blocks.push(key(x, y))
  }))
  const walk = (x, y) => !'# ~HESCGNKDPQ'.includes(at(x, y))
  const sign = (at_, list) => `${at_}|${[...list].sort().join(';')}`
  const queue = [{ at: key(start.x, start.y), blocks, moves: 0 }]
  const seen = new Set([sign(queue[0].at, blocks)])
  for (let head = 0; head < queue.length && queue.length < 400000; head += 1) {
    const node = queue[head]
    if (plates.every((plate) => node.blocks.includes(plate))) return node.moves
    const [px, py] = node.at.split(',').map(Number)
    for (const [dx, dy] of AROUND) {
      const next = key(px + dx, py + dy)
      const options = []
      if (node.blocks.includes(next)) {
        const beyond = key(px + 2 * dx, py + 2 * dy)
        if (area.has(beyond) && !node.blocks.includes(beyond)) options.push({ at: next, blocks: node.blocks.map((entry) => (entry === next ? beyond : entry)) })
      } else if (walk(px + dx, py + dy)) {
        options.push({ at: next, blocks: node.blocks })
        const back = key(px - dx, py - dy)
        if (pull && node.blocks.includes(back) && area.has(node.at)) options.push({ at: next, blocks: node.blocks.map((entry) => (entry === back ? node.at : entry)) })
      }
      for (const option of options) {
        const mark = sign(option.at, option.blocks)
        if (seen.has(mark)) continue
        seen.add(mark)
        queue.push({ ...option, moves: node.moves + 1 })
      }
    }
  }
  return null
}

test('dallages avancés : détours et tirages nécessaires, même sur la solution la plus courte', () => {
  const { ZONES, PUZZLE_PATTERNS } = game.data
  for (const [id, min] of Object.entries({ pair: 12, elbow: 12, cross: 17, trio: 17, riser: 14, webbed: 12 })) {
    const { tiles } = [...PUZZLE_PATTERNS, ...ZONES].find(entry => entry.id === id)
    const y = tiles.findIndex(row => row.includes('.'))
    const start = { x: tiles[y].indexOf('.'), y }
    const steps = solveDrawing(tiles, start)
    assert.ok(steps >= min, id + ' en ' + steps + ' gestes')
    assert.equal(solveDrawing(tiles, start, { pull: false }), null, id)
  }
})

test('les salles à blocs respectent leurs règles de dessin : une plaque lourde, une rune hors du dallage, de quoi gagner — et chacune se résout', () => {
  const { data } = game
  const count = (tiles, marks) => [...tiles.join('')].filter((mark) => marks.includes(mark)).length
  const zones = data.ZONES.filter((zone) => count(zone.tiles, 'XY'))
  assert.deepEqual(zones.map((zone) => zone.id).sort(), [...BLOCK_ZONES].sort())
  const drawings = [
    ...zones.map((zone) => ({ label: `zone « ${zone.id} »`, tiles: zone.tiles, start: data.ZONE_DOORS[0], zone })),
    ...data.PUZZLE_PATTERNS.map((pattern) => ({ label: `dallage « ${pattern.id} »`, tiles: pattern.tiles, pattern })),
  ]
  assert.ok(data.PUZZLE_PATTERNS.length >= 4)
  for (const { label, tiles, start, zone, pattern } of drawings) {
    assert.ok(count(tiles, '_U') >= 1 && count(tiles, '_U') <= 3, `${label} : une, deux ou trois plaques`)
    assert.equal(count(tiles, 'U'), 1, `${label} : une plaque lourde, une seule — même à plusieurs, il faut pousser un bloc`)
    assert.ok(count(tiles, 'XY') >= count(tiles, '_U'), `${label} : un bloc par plaque au moins`)
    assert.equal(count(tiles, '*'), 1, `${label} : une rune`)
    assert.ok(count(tiles, 'HESe') >= 1, `${label} : l’énigme ouvre quelque chose`)
    if (pattern) {
      assert.equal(count(tiles, 'HESRBW'), 0, `${label} : sur une carte dessinée, un coffre sort du sol, rien d’autre`)
      assert.equal(count(tiles, 'e'), 1, label)
      assert.ok(Number.isInteger(pattern.from) && pattern.from >= 0 && pattern.from < data.MAP_ORDER.length - 1, label)
    }
    // on rejoint la rune sans marcher sur le dallage : elle reste accessible, où que soient les blocs
    const from = start ?? (() => {
      const y = tiles.findIndex((row) => row.includes('.'))
      return { x: tiles[y].indexOf('.'), y }
    })()
    const off = tiles.map((row) => [...row].map((mark) => ('.*e,'.includes(mark) ? '.' : '#')).join(''))
    const seen = new Set([keyOf(from)])
    const queue = [from]
    while (queue.length) {
      const cell = queue.pop()
      for (const [dx, dy] of AROUND) {
        const next = { x: cell.x + dx, y: cell.y + dy }
        if (off[next.y]?.[next.x] !== '.' || seen.has(keyOf(next))) continue
        seen.add(keyOf(next))
        queue.push(next)
      }
    }
    // (un dallage de carte dessinée ne dit pas ce qui l'entoure : c'est à la pose que le moteur s'en assure,
    // et le test anti-blocage le vérifie sur de vrais étages)
    const runeY = tiles.findIndex((row) => row.includes('*'))
    if (zone) assert.ok(seen.has(key(tiles[runeY].indexOf('*'), runeY)), `${label} : la rune se rejoint sans toucher au dallage`)
    // ce que ferme le mécanisme ne se rejoint que par lui : tout le reste ouvert — blocs poussés ailleurs,
    // éboulis et toiles dégagés —, la récompense reste hors d'atteinte
    if (zone && count(tiles, 'HES')) {
      const shut = tiles.map((row) => [...row].map((mark) => ('#~HES'.includes(mark) ? '#' : '.')).join(''))
      const open = new Set(data.ZONE_DOORS.map(keyOf))
      const walk = [...data.ZONE_DOORS]
      while (walk.length) {
        const cell = walk.pop()
        for (const [dx, dy] of AROUND) {
          const next = { x: cell.x + dx, y: cell.y + dy }
          if (shut[next.y]?.[next.x] !== '.' || open.has(keyOf(next))) continue
          open.add(keyOf(next))
          walk.push(next)
        }
      }
      const prizes = tiles.flatMap((row, y) => [...row].map((mark, x) => ('cv$gm'.includes(mark) ? key(x, y) : null)).filter(Boolean))
      assert.ok(prizes.length >= 1, `${label} : une récompense derrière le mécanisme`)
      assert.deepEqual(prizes.filter((cell) => open.has(cell)), [], `${label} : la récompense ne se rejoint que par le mécanisme`)
    }
    // elle se résout seul, avec les blocs seuls (éboulis et toiles dégagés)
    const moves = solveDrawing(tiles, from)
    assert.ok(moves !== null, `${label} : elle se résout`)
    assert.ok(moves <= 40, `${label} : en ${moves} pas`)
  }
  // tirer s'apprend : la leçon ne se fait pas en poussant seulement, et la plupart des salles non plus
  const needsPull = drawings.filter(({ tiles, start }) => {
    const from = start ?? (() => {
      const y = tiles.findIndex((row) => row.includes('.'))
      return { x: tiles[y].indexOf('.'), y }
    })()
    return solveDrawing(tiles, from, { pull: false }) === null
  }).map((entry) => entry.label)
  assert.ok(needsPull.includes('dallage « lesson »'), 'la leçon oblige à tirer')
  assert.ok(needsPull.length >= 8, `${needsPull.length} dessins obligent à tirer`)
  // la leçon et sa version sans mur sont celles de la première carte ; des salles dans toutes les régions
  assert.deepEqual(data.PUZZLE_RULES.firstMap, ['lesson', 'nudge'])
  assert.ok(data.PUZZLE_RULES.firstMap.every((id) => data.PUZZLE_PATTERNS.some((pattern) => pattern.id === id && pattern.from === 0)))
  const froms = zones.map((zone) => zone.from).sort((a, b) => a - b)
  assert.ok(froms[0] <= 1 && froms.at(-1) >= 12, `des salles tout au long du parcours : ${froms.join(' ')}`)
  assert.ok(Object.keys(data.BLOCK_KINDS).includes('stone') && Object.keys(data.BLOCK_KINDS).includes('crate'))
})

/* ───────── Sur de vrais étages ───────── */

/** Une campagne de `players` joueurs, tous arrivés sur la carte de rang `mapIndex`. */
function groupOn(mapIndex, players = 1) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: CLASSES[0], difficulty: 'normal' })
  for (let index = 1; index < players; index += 1) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][index - 1], classId: CLASSES[index] })
  const mapId = data.MAP_ORDER[mapIndex]
  if (mapIndex > 0) for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  return { run, mapId, mapIndex, state: run.world.maps[mapId], me: run.players.p1, bo: run.players.p2 }
}

/** Plus de monstre (boss compris : une énigme peut être dans sa salle), de piège, d'événement ni de règle d'étage : il ne reste que le décor. */
function quiet(ctx) {
  const { state } = ctx
  calmFloor(state)
  state.event = null
  state.enemies = []
  state.traps = []
  for (const pid of ctx.run.playerOrder) game.engine.syncVitals(ctx.run, pid, true)
  return ctx
}

/**
 * Les gestes qui résolvent l'énigme `puzzle` depuis la case `from`, blocs là où ils sont : une liste
 * de [dx, dy, tirer], ou null. Le solveur ne connaît que le plan, le dallage, les blocs et les plaques.
 */
function solvePuzzle(state, puzzle, from, { pull = true } = {}) {
  const mine = state.blocks.filter((block) => block.puzzle === puzzle.id)
  const area = new Set(puzzle.area.map(([x, y]) => key(x, y)))
  const plates = state.obstacles.filter((entry) => puzzle.plates.includes(entry.id)).map(keyOf)
  const xs = puzzle.area.map((cell) => cell[0])
  const ys = puzzle.area.map((cell) => cell[1])
  const near = (x, y) => x >= Math.min(...xs) - 3 && x <= Math.max(...xs) + 3 && y >= Math.min(...ys) - 3 && y <= Math.max(...ys) + 3
  const open = (x, y) => near(x, y) && (state.tiles[y]?.[x] === '.' || mine.some((block) => block.x === x && block.y === y))
  const sign = (at, blocks) => `${at}|${[...blocks].sort().join(';')}`
  const first = { at: keyOf(from), blocks: mine.map(keyOf), moves: [] }
  const seen = new Set([sign(first.at, first.blocks)])
  const queue = [first]
  for (let head = 0; head < queue.length && queue.length < 300000; head += 1) {
    const node = queue[head]
    if (plates.every((plate) => node.blocks.includes(plate))) return node.moves
    const [px, py] = node.at.split(',').map(Number)
    for (const [dx, dy] of AROUND) {
      const next = key(px + dx, py + dy)
      const options = []
      if (node.blocks.includes(next)) {
        const beyond = key(px + 2 * dx, py + 2 * dy)
        if (area.has(beyond) && !node.blocks.includes(beyond) && open(px + 2 * dx, py + 2 * dy)) options.push({ at: next, blocks: node.blocks.map((entry) => (entry === next ? beyond : entry)), move: [dx, dy, false] })
      } else if (open(px + dx, py + dy)) {
        options.push({ at: next, blocks: node.blocks, move: [dx, dy, false] })
        const back = key(px - dx, py - dy)
        if (pull && node.blocks.includes(back) && area.has(node.at)) options.push({ at: next, blocks: node.blocks.map((entry) => (entry === back ? node.at : entry)), move: [dx, dy, true] })
      }
      for (const option of options) {
        const mark = sign(option.at, option.blocks)
        if (seen.has(mark)) continue
        seen.add(mark)
        queue.push({ at: option.at, blocks: option.blocks, moves: [...node.moves, option.move] })
      }
    }
  }
  return null
}

/** Dégage à l'outil ce qui encombre le dallage de `puzzle` (éboulis, toile) : `pid` s'y rend et y passe le temps qu'il faut. */
function clearArea(ctx, puzzle) {
  const { engine } = game
  const { run, state, me } = ctx
  for (const work of state.resources.filter((entry) => entry.charges > 0 && puzzle.area.some(([x, y]) => x === entry.x && y === entry.y))) {
    const stand = AROUND.map(([dx, dy]) => ({ x: work.x + dx, y: work.y + dy })).find((cell) => state.tiles[cell.y]?.[cell.x] === '.')
    assert.ok(stand, `de quoi se tenir contre ${work.type}`)
    place(me, stand)
    const plan = engine.harvestPlan(run, 'p1', work)
    assert.equal(plan.reason, null, `${work.type} : les outils de départ suffisent`)
    assert.equal(engine.startHarvest(run, 'p1', work).ok, true)
    advance(run, plan.seconds * 1000 + 500)
    assert.equal(work.charges, 0, `${work.type} dégagé`)
  }
}

/** Résout l'énigme pour de bon : le héros part de la rune et le moteur rejoue les gestes du solveur. Rend leur nombre. */
function playSolution(ctx, puzzle, label) {
  const { engine } = game
  const { run, state, me } = ctx
  clearArea(ctx, puzzle)
  place(me, { x: puzzle.rune[0], y: puzzle.rune[1] })
  const moves = solvePuzzle(state, puzzle, me.position)
  assert.ok(moves, `${label} : le solveur trouve`)
  for (const [index, [dx, dy, pull]] of moves.entries()) {
    const done = engine.attemptMove(run, 'p1', dx, dy, pull ? { pull: true } : {})
    assert.ok(done.ok && !done.combat, `${label} : geste ${index + 1}/${moves.length} (${dx},${dy}${pull ? ', en tirant' : ''}) — ${done.reason ?? ''}`)
  }
  assert.equal(puzzle.solved, true, `${label} : résolue`)
  return moves.length
}

/** Joue `body` sur un étage assemblé qui porte la zone `zoneId`, calmé. */
function onZone(zoneId, body, { players = 1 } = {}) {
  const { data } = game
  const zone = data.ZONES.find((entry) => entry.id === zoneId)
  assert.ok(zone, `la zone « ${zoneId} » existe`)
  const maps = data.MAP_ORDER.map((id, index) => index).filter((index) => index >= Math.max(1, zone.from) && index < data.MAP_ORDER.length - 1)
  for (let seed = 1; seed <= 1500; seed += 1) {
    const done = seeded(seed * 13 + 5, () => {
      const ctx = groupOn(maps[seed % maps.length], players)
      const quarter = ctx.state.assembled?.indexOf(zoneId) ?? -1
      if (quarter < 0) return false
      quiet(ctx)
      const origin = ORIGINS[quarter]
      const at = (x, y) => ({ x: origin.x + (quarter % 2 ? ROOM_W - 1 - x : x), y: origin.y + (quarter >= 2 ? ROOM_H - 1 - y : y) })
      const inZone = (cell) => cell.x >= origin.x && cell.x < origin.x + ROOM_W && cell.y >= origin.y && cell.y < origin.y + ROOM_H
      const puzzle = ctx.state.puzzles.find((entry) => inZone({ x: entry.rune[0], y: entry.rune[1] }))
      body({ ...ctx, quarter, at, zone, puzzle })
      return true
    })
    if (done) return
  }
  assert.fail(`aucun étage assemblé avec la zone « ${zoneId} »`)
}

test('la première carte a toujours sa leçon, tout près du départ : un bloc dos au mur, une plaque, une rune — on tire, on pousse, un coffre sort du sol', () => {
  const { engine, data } = game
  const spots = new Set()
  for (let seed = 1; seed <= 160; seed += 1) {
    seeded(seed, () => {
      const ctx = groupOn(0)
      const { run, state, me } = ctx
      const label = `graine ${seed}`
      assert.equal(state.puzzles.length, 1, `${label} : une énigme`)
      assert.deepEqual([state.blocks.length, state.puzzles[0].plates.length, state.puzzles[0].chests.length, state.puzzles[0].opens.length], [1, 1, 1, 0], label)
      const [block] = state.blocks
      const [puzzle] = state.puzzles
      // dos au mur : on ne peut que le tirer
      const behind = puzzle.area.map(([x, y]) => ({ x, y })).find((cell) => Math.abs(cell.x - block.x) + Math.abs(cell.y - block.y) === 1)
      assert.equal(state.tiles[2 * block.y - behind.y][2 * block.x - behind.x], '#', `${label} : un mur dans le dos du bloc`)
      // tout près du départ, et rien d'autre n'a été posé dessus
      const far = Math.abs(block.x - state.start.x) + Math.abs(block.y - state.start.y)
      assert.ok(far >= 2 && far <= 8, `${label} : à ${far} cases du départ`)
      const taken = [...state.npcs, ...state.chests, ...state.resources, ...state.enemies, ...state.traps, state.exit, state.start].filter(Boolean).map(keyOf)
      for (const [x, y] of [...puzzle.area, puzzle.rune, ...puzzle.chests]) assert.ok(!taken.includes(key(x, y)), `${label} : rien sur la case ${x},${y} de l’énigme`)
      spots.add(`${state.start.x},${state.start.y}→${keyOf(block)}`)
      assert.deepEqual(campaignProblems(engine, run), [], label)
      if (seed > 24) return
      // on la joue : le solveur n'y arrive pas sans tirer, et le moteur rejoue ses gestes
      quiet(ctx)
      assert.equal(solvePuzzle(state, puzzle, { x: puzzle.rune[0], y: puzzle.rune[1] }, { pull: false }), null, `${label} : pousser ne suffit pas`)
      const moves = playSolution(ctx, puzzle, label)
      assert.ok(moves <= 12, `${label} : ${moves} pas`)
      const chest = state.chests.find((entry) => entry.risen)
      assert.deepEqual([chest.x, chest.y], puzzle.chests[0], label)
      place(me, { x: chest.x, y: chest.y })
      assert.equal(engine.openNearbyChest(run, 'p1', chest).ok, true, `${label} : le coffre s’ouvre`)
      assert.deepEqual(campaignProblems(engine, run), [], label)
    })
  }
  // (un plan, quatre façons de le retourner : la leçon est toujours au même endroit du plan)
  assert.ok(spots.size <= 4, `${spots.size} emplacements`)
  assert.equal(data.MAP_ORDER.length > 10, true)
})

test('les cartes dessinées suivantes ont parfois leur dallage — deux ou trois blocs — et il se résout par les gestes du jeu', () => {
  const { engine, data } = game
  const seen = { floors: 0, puzzles: 0, pair: 0, trio: 0 }
  // (quatre-vingt-dix graines : un dallage sort sur une carte sur douze, à trois blocs une fois sur six — mesuré
  // sur 1 787 étages le 2026-12-17 ; à trente graines, les trois dallages à trois blocs attendus tenaient du hasard)
  for (let seed = 1; seed <= 90; seed += 1) {
    for (let mapIndex = 7; mapIndex < data.MAP_ORDER.length - 1; mapIndex += 1) {
      seeded(seed * 53 + mapIndex, () => {
        const ctx = groupOn(mapIndex)
        const { run, state } = ctx
        if (state.assembled) return
        seen.floors += 1
        if (!state.puzzles.length) return
        const label = `${data.MAP_ORDER[mapIndex]}, graine ${seed * 53 + mapIndex}`
        assert.equal(state.puzzles.length, 1, label)
        const [puzzle] = state.puzzles
        seen.puzzles += 1
        seen[state.blocks.length === 3 ? 'trio' : 'pair'] += 1
        assert.deepEqual(campaignProblems(engine, run), [], label)
        if (seen.puzzles > 40) return
        quiet(ctx)
        playSolution(ctx, puzzle, label)
        assert.equal(state.chests.filter((chest) => chest.risen).length, 1, label)
        assert.deepEqual(campaignProblems(engine, run), [], label)
      })
    }
  }
  assert.ok(seen.floors >= 150 && seen.pair >= 10 && seen.trio >= 3, JSON.stringify(seen))
  assert.ok(seen.puzzles < seen.floors * 0.45, `jamais plus souvent que la règle : ${JSON.stringify(seen)}`)
})

test('chaque salle à blocs se résout seul, avec les blocs seuls, par les gestes du jeu — et ouvre ce qu’elle garde', () => {
  const { engine, data } = game
  const opened = new Set()
  for (const zoneId of BLOCK_ZONES) {
    onZone(zoneId, (ctx) => {
      const { run, state, puzzle, zone, at } = ctx
      const label = `zone « ${zoneId} »`
      assert.ok(puzzle, `${label} : son énigme`)
      const count = (marks) => [...zone.tiles.join('')].filter((mark) => marks.includes(mark)).length
      assert.deepEqual([state.blocks.filter((block) => block.puzzle === puzzle.id).length, puzzle.plates.length, puzzle.opens.length, puzzle.chests.length], [count('XY'), count('_U'), count('HES'), count('e')], label)
      // avant : ce qu'elle garde est fermé
      const gates = state.obstacles.filter((entry) => puzzle.opens.includes(entry.id))
      for (const gate of gates) assert.equal(tileAt(state, gate.x, gate.y), data.OBSTACLES[gate.kind].closed, `${label} : ${gate.kind} fermé`)
      assert.deepEqual(campaignProblems(engine, run), [], label)
      const moves = playSolution(ctx, puzzle, label)
      assert.ok(moves <= 45, `${label} : ${moves} pas`)
      for (const gate of gates) {
        assert.deepEqual([gate.open, tileAt(state, gate.x, gate.y)], [true, '.'], `${label} : ${gate.kind} ouvert`)
        opened.add(gate.kind)
      }
      if (puzzle.chests.length) opened.add('chest')
      assert.equal(state.chests.filter((chest) => chest.risen).length, puzzle.chests.length, label)
      // le butin que gardait la salle se rejoint à pied
      const plan = state.tiles
      const from = at(data.ZONE_DOORS[0].x, data.ZONE_DOORS[0].y)
      const walked = new Set([keyOf(from)])
      const queue = [from]
      while (queue.length) {
        const cell = queue.pop()
        for (const [dx, dy] of AROUND) {
          const next = { x: cell.x + dx, y: cell.y + dy }
          if (plan[next.y]?.[next.x] !== '.' || walked.has(keyOf(next))) continue
          walked.add(keyOf(next))
          queue.push(next)
        }
      }
      zone.tiles.forEach((row, y) => [...row].forEach((mark, x) => {
        if (!'cvg'.includes(mark)) return
        const cell = at(x, y)
        assert.ok(walked.has(keyOf(cell)) || AROUND.some(([dx, dy]) => walked.has(key(cell.x + dx, cell.y + dy))), `${label} : le butin en ${x},${y} se rejoint`)
      }))
      assert.deepEqual(campaignProblems(engine, run), [], label)
    })
  }
  assert.deepEqual([...opened].sort(), ['chest', 'drawbridge', 'secret_wall', 'slab'], 'les quatre mécanismes servent : herse, passerelle, mur, coffre')
})

test('à plusieurs, une salle se fait mieux : dans « twins », un seul bloc à tirer — celui qui le tire se retrouve sur la plaque ronde', () => {
  for (const players of [1, 2]) {
    onZone('twins', (ctx) => {
      const { run, state, me, puzzle, at } = ctx
      const plates = state.obstacles.filter((entry) => puzzle.plates.includes(entry.id))
      const round = plates.find((plate) => !plate.heavy)
      const heavy = plates.find((plate) => plate.heavy)
      assert.deepEqual([keyOf(heavy), keyOf(round)], [keyOf(at(1, 2)), keyOf(at(2, 2))])
      // il tire le bloc du fond jusqu'à la plaque lourde, et recule sur la plaque ronde
      place(me, at(1, 2))
      assert.equal(game.engine.attemptMove(run, 'p1', at(2, 2).x - at(1, 2).x, 0, { pull: true }).ok, true)
      assert.deepEqual([me.position, heavy.down], [at(2, 2), true])
      // seul, il lui reste l'autre bloc à pousser ; à deux, son poids suffit : c'est ouvert
      assert.deepEqual([Boolean(round.down), puzzle.solved], [players > 1, players > 1], `${players} joueur(s)`)
      assert.deepEqual(campaignProblems(game.engine, run), [])
    }, { players })
  }
})

/* ───────── L'anti-blocage ───────── */

test('anti-blocage : des dizaines de poussées et de tirages au hasard — la sortie se rejoint, la rune aussi, elle remet tout en place, et l’énigme se résout encore', () => {
  const { engine, data } = game
  const stats = { floors: 0, puzzles: 0, shoves: 0, pulls: 0, resets: 0, solvedByChance: 0, zones: new Set() }
  for (let seed = 1; seed <= 34; seed += 1) {
    for (const mapIndex of data.MAP_ORDER.map((id, index) => index).slice(0, -1)) {
      // (la première carte à chaque graine ; les autres une fois sur deux)
      if (mapIndex > 0 && (seed + mapIndex) % 2) continue
      seeded(seed * 211 + mapIndex * 17, () => {
        const ctx = groupOn(mapIndex)
        const { run, mapId, state, me } = ctx
        if (!state.puzzles.length) return
        quiet(ctx)
        stats.floors += 1
        for (const zoneId of state.assembled ?? []) if (BLOCK_ZONES.includes(zoneId)) stats.zones.add(zoneId)
        for (const puzzle of state.puzzles) {
          const label = `${mapId}, graine ${seed * 211 + mapIndex * 17}, énigme en ${puzzle.rune.join(',')}`
          stats.puzzles += 1
          const xs = puzzle.area.map((cell) => cell[0])
          const ys = puzzle.area.map((cell) => cell[1])
          const near = (cell) => cell.x >= Math.min(...xs) - 1 && cell.x <= Math.max(...xs) + 1 && cell.y >= Math.min(...ys) - 1 && cell.y <= Math.max(...ys) + 1
          place(me, { x: puzzle.rune[0], y: puzzle.rune[1] })
          // n'importe quoi, longtemps : marcher, pousser, tirer, sans jamais réfléchir
          for (let turn = 0; turn < 500; turn += 1) {
            const [dx, dy] = AROUND[Math.floor(Math.random() * 4)]
            if (!near({ x: me.position.x + dx, y: me.position.y + dy })) continue
            // (un portail sous ses pas : il ne le prend pas)
            const done = engine.attemptMove(run, 'p1', dx, dy, { deferPortalTransition: true, ...(Math.random() < 0.5 ? { pull: true } : {}) })
            assert.ok(!done.combat, `${label} : pas de combat pendant l’essai`)
            if (done.pushed === 'block') stats.shoves += 1
            if (done.pulled) stats.pulls += 1
          }
          assert.deepEqual(campaignProblems(engine, run), [], label)
          if (puzzle.solved) stats.solvedByChance += 1
          // la sortie se rejoint, blocs là où on les a laissés (tout le reste ouvert, comme avant)
          const plan = openPlan(state).map((row) => [...row.replaceAll(data.GATE_TILE, '.')])
          for (const block of state.blocks) plan[block.y][block.x] = '#'
          const reach = (from) => {
            const seen = new Set([keyOf(from)])
            const queue = [from]
            while (queue.length) {
              const cell = queue.pop()
              for (const [dx, dy] of AROUND) {
                const next = { x: cell.x + dx, y: cell.y + dy }
                if (plan[next.y]?.[next.x] !== '.' || seen.has(keyOf(next))) continue
                seen.add(keyOf(next))
                queue.push(next)
              }
            }
            return seen
          }
          const fromStart = reach(state.start)
          if (state.exit) {
            assert.ok(fromStart.has(keyOf(state.exit)), `${label} : la sortie se rejoint du départ`)
            assert.equal(engine.exitStaysOpen(run, mapId), true, `${label} : le moteur est d’accord`)
          }
          // celui qui a poussé n'est pas enfermé : il rejoint le départ, et la rune
          const mine = reach(me.position)
          assert.ok(mine.has(keyOf(state.start)), `${label} : on revient au départ depuis ${keyOf(me.position)}`)
          assert.ok(mine.has(key(puzzle.rune[0], puzzle.rune[1])), `${label} : la rune se rejoint`)
          // la rune ramène tout
          place(me, { x: puzzle.rune[0], y: puzzle.rune[1] })
          const blocks = state.blocks.filter((block) => block.puzzle === puzzle.id)
          if (blocks.some((block) => block.x !== block.home[0] || block.y !== block.home[1])) {
            assert.equal(engine.resetPuzzle(run, 'p1', puzzle.id).ok, true, `${label} : la rune agit`)
            stats.resets += 1
          }
          for (const block of blocks) assert.deepEqual([block.x, block.y], block.home, `${label} : chaque bloc à sa place`)
          assert.deepEqual(campaignProblems(engine, run), [], label)
          // et l'énigme se résout encore
          if (!puzzle.solved) playSolution(ctx, puzzle, label)
          assert.deepEqual(campaignProblems(engine, run), [], label)
        }
      })
    }
  }
  assert.ok(stats.floors >= 60 && stats.puzzles >= 70 && stats.shoves >= 300 && stats.pulls >= 150 && stats.resets >= 50, JSON.stringify({ ...stats, zones: [...stats.zones] }))
  assert.ok(stats.zones.size >= 6, `des salles variées : ${[...stats.zones].join(' ')}`)
})

/* ───────── Sauvegardes ───────── */

test('une sauvegarde garde les blocs où on les a laissés ; une ancienne n’en a pas ; un bloc abîmé est retiré sans laisser de case fermée', () => {
  const { engine, data } = game
  const ctx = lab()
  const { run, mapId } = ctx
  assert.equal(step(ctx, 'p1', 4, 5, 1, 0).ok, true)
  const copy = engine.hydrateRun(saved(run))
  const state = copy.world.maps[mapId]
  assert.deepEqual(state.blocks.map((block) => [block.id, block.kind, block.x, block.y, block.home]), [['block_a', 'stone', 6, 5, [5, 5]], ['block_b', 'crate', 6, 6, [6, 6]]])
  assert.deepEqual([tileAt(state, 5, 5), tileAt(state, 6, 5), tileAt(state, 6, 6)], ['.', data.OBSTACLE_TILE, data.OBSTACLE_TILE])
  assert.deepEqual(state.puzzles.map((puzzle) => [puzzle.id, puzzle.solved, puzzle.plates.length, puzzle.opens.length, puzzle.chests]), [['puzzle_lab', false, 2, 3, [[8, 7]]]])
  assert.deepEqual(campaignProblems(engine, copy), [])
  // on y joue encore
  place(copy.players.p1, { x: 5, y: 5 })
  assert.equal(engine.attemptMove(copy, 'p1', 1, 0).ok, true)
  assert.equal(state.blocks[0].x, 7)
  // une sauvegarde d'avant les blocs : aucune liste — elle se charge, sans bloc ni énigme
  const old = saved(run)
  for (const floor of Object.values(old.world.maps)) {
    for (const block of floor.blocks ?? []) floor.tiles[block.y] = floor.tiles[block.y].slice(0, block.x) + '.' + floor.tiles[block.y].slice(block.x + 1)
    floor.obstacles = (floor.obstacles ?? []).filter((entry) => !entry.puzzle)
    delete floor.blocks
    delete floor.puzzles
  }
  // (ce que l'énigme d'essai fermait redevient du décor ordinaire)
  old.world.maps[mapId].tiles = old.world.maps[mapId].tiles.map((row) => row.replaceAll(data.OBSTACLE_TILE, '.').replaceAll('~', '.'))
  const loaded = engine.hydrateRun(old)
  for (const floor of Object.values(loaded.world.maps)) assert.deepEqual([floor.blocks, floor.puzzles], [[], []])
  assert.deepEqual(campaignProblems(engine, loaded), [])
  // un bloc sans énigme, une énigme sans dallage : écartés, et la case du bloc redevient du sol
  const broken = saved(run)
  broken.world.maps[mapId].puzzles[0].area = 'n’importe quoi'
  const mended = engine.hydrateRun(broken)
  const floor = mended.world.maps[mapId]
  assert.deepEqual([floor.blocks, floor.puzzles], [[], []])
  assert.deepEqual([tileAt(floor, 6, 5), tileAt(floor, 6, 6)], ['.', '.'], 'plus de bloc : plus de case fermée')
})
