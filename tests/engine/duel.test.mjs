/**
 * Le Duel des mèches : le niveau bonus du Boutefeu.
 *
 * Un PNJ, le Boutefeu, apparaît au hasard à partir de la troisième carte. On accepte son défi : on se
 * retrouve dans une arène à part, en temps réel, bombes à volonté ; il faut le tuer à la bombe, en deux
 * manches gagnantes. La victoire rapporte quatre bombes, trois pierres de refonte, 250 or et 400 XP ;
 * une seule partie par joueur et par Boutefeu (pas de revanche : il faut le retrouver sur une autre
 * carte) ; à plusieurs, chacun joue son propre duel.
 *
 * La première moitié mesure l'arène elle-même (src/game/duel.js), la seconde ce qu'en fait le moteur.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { campaignProblems, npcOn, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
let arena = null
const sim = async () => (arena ??= await game.load('/src/game/duel.js'))

/** Une partie arrivée au début de sa première manche (décompte passé), l'arène vidée de ses caisses si `bare`. */
function playing(duel, { seed = 11, bare = false, bots = {} } = {}) {
  const { DUEL_RULES: R } = game.data
  const match = duel.createDuel({ seed, bots })
  while (match.phase === 'intro') duel.stepDuel(match)
  if (bare) match.grid = match.grid.map((cell) => (cell === duel.DUEL_CELLS.crate ? duel.DUEL_CELLS.floor : cell))
  duel.drainDuelEvents(match)
  assert.equal(match.t, R.introMs)
  return match
}

/** Laisse passer `ms` de jeu, le joueur tenant `input` ; rend les événements survenus. */
function run(duel, match, ms, input) {
  const events = []
  for (let left = ms; left > 0; left -= duel.DUEL_TICK) {
    duel.stepDuel(match, input)
    events.push(...duel.drainDuelEvents(match).map((event) => ({ ...event, t: match.t })))
  }
  return events
}

/** Le joueur fait exactement `cells` pas dans la direction `dir`, puis s'arrête. */
function walk(duel, match, dir, cells = 1) {
  const step = duel.stepMsOf(match.actors[0])
  run(duel, match, (cells - 1) * step + 60, { dir })
  run(duel, match, step, {})
}

const cellsOf = (list) => list.map((cell) => `${cell.x},${cell.y}`).sort()

test('on marche comme sur la carte : un appui, un pas ; tenir, on avance ; lâcher, on s’arrête au bout de sa case', async () => {
  const duel = await sim()
  const at = (match) => [match.actors[0].x, match.actors[0].y]
  const stepMs = (match) => duel.stepMsOf(match.actors[0])
  /** Fait tourner la partie comme l'écran : par images de 16 ms, avec la même commande d'une image à l'autre. */
  const frames = (match, ms, command) => {
    let carry = 0
    for (let left = ms; left > 0; left -= 16) carry = duel.advanceDuel(match, carry + 16, command)
  }

  // un appui bref : exactement une case, puis plus rien — même en laissant passer du temps
  let match = playing(duel, { bare: true })
  let command = { dir: null, step: 'right', bomb: false }
  frames(match, 2000, command)
  assert.deepEqual(at(match), [1, 0], 'un appui, un pas')
  assert.equal(command.step, null, 'l’appui est oublié une fois joué')
  assert.equal(match.actors[0].moving, false)

  // tenir : on avance case après case, sans à-coup ; lâcher : on finit sa case et on s'arrête
  match = playing(duel, { bare: true })
  command = { dir: 'right', step: 'right', bomb: false }
  frames(match, stepMs(match) * 3.5, command)
  assert.deepEqual(at(match), [4, 0], 'trois pas et demi : le quatrième est commencé')
  assert.equal(match.actors[0].moving, true)
  command.dir = null
  frames(match, 2000, command)
  assert.deepEqual(at(match), [4, 0], 'lâché : il finit sa case, et ne repart pas')
  assert.equal(match.actors[0].moving, false)

  // un appui donné pendant un pas est joué ensuite, même si la touche est déjà relâchée
  match = playing(duel, { bare: true })
  command = { dir: null, step: 'right', bomb: false }
  frames(match, 60, command)
  command.step = 'down'
  frames(match, 2000, command)
  assert.deepEqual(at(match), [1, 0], 'colonne 1 : un pilier dessous, on ne descend pas')
  assert.equal(command.step, null, 'contre un pilier, l’appui est perdu — il n’attend pas')
  assert.equal(match.actors[0].facing, 'down', 'mais le héros s’est tourné')
  command.step = 'right'
  frames(match, 60, command)
  command.step = 'down'
  frames(match, 2000, command)
  assert.deepEqual(at(match), [2, 1], 'à droite puis en bas : le second appui attend la fin du premier pas')

  // deux appuis pendant le même pas : seul le dernier compte (un pas en mémoire, pas une file)
  match = playing(duel, { bare: true })
  command = { dir: null, step: 'right', bomb: false }
  frames(match, 60, command)
  command.step = 'right'
  frames(match, 30, command)
  command.step = 'left'
  frames(match, 2000, command)
  assert.deepEqual(at(match), [0, 0], 'un pas à droite, puis le dernier demandé : à gauche')

  // avant « Feu ! » rien ne bouge, et l'appui ne se joue pas tant que la manche n'a pas commencé
  match = duel.createDuel({ seed: 11 })
  command = { dir: null, step: 'right', bomb: false }
  frames(match, 400, command)
  assert.deepEqual([at(match), command.step], [[0, 0], 'right'])
})

test('l’arène : des piliers en quadrillage, des caisses ailleurs, les deux coins de départ libres — la même pour les deux', async () => {
  const duel = await sim()
  const { DUEL_RULES: R } = game.data
  const { floor, pillar, crate } = duel.DUEL_CELLS
  for (const seed of [1, 2, 3, 50, 999]) {
    const match = duel.createDuel({ seed })
    let crates = 0
    for (let y = 0; y < R.rows; y += 1) {
      for (let x = 0; x < R.cols; x += 1) {
        const cell = duel.cellAt(match, x, y)
        assert.equal(cell === pillar, x % 2 === 1 && y % 2 === 1, `pilier en ${x},${y}`)
        assert.equal(cell, duel.cellAt(match, R.cols - 1 - x, R.rows - 1 - y), 'la même arène vue de l’autre coin')
        if (cell === crate) crates += 1
      }
    }
    for (const [x, y] of [[0, 0], [1, 0], [0, 1]]) assert.equal(duel.cellAt(match, x, y), floor, 'le coin du joueur est libre')
    for (const [x, y] of [[2, 0], [0, 2]]) assert.equal(duel.cellAt(match, x, y), crate, 'une caisse ferme le coin')
    assert.ok(crates >= 35, `des caisses partout (${crates})`)
    assert.deepEqual(match.actors.map((actor) => [actor.x, actor.y, actor.bombsMax, actor.range]), [[0, 0, 1, 1], [R.cols - 1, R.rows - 1, 1, 1]])
    assert.deepEqual(duel.createDuel({ seed }).grid, match.grid, 'la même graine dresse la même arène')
  }
  assert.notDeepEqual(duel.createDuel({ seed: 1 }).grid, duel.createDuel({ seed: 2 }).grid)
})

test('une bombe : mèche de 2,5 s, explosion en croix d’une case ; un pilier l’arrête, une caisse brûle et l’arrête', async () => {
  const duel = await sim()
  const { DUEL_RULES: R } = game.data
  assert.deepEqual([R.fuseMs, R.range, R.bombs], [2500, 1, 1])
  const match = playing(duel)
  // le joueur pose en (1,0) : à gauche son coin, à droite la caisse (2,0), en dessous le pilier (1,1)
  walk(duel, match, 'right')
  assert.deepEqual([match.actors[0].x, match.actors[0].y], [1, 0])
  const placed = run(duel, match, duel.DUEL_TICK, { bomb: true })
  assert.deepEqual(placed.map((event) => event.type), ['bomb'])
  assert.equal(run(duel, match, duel.DUEL_TICK, { bomb: true }).length, 0, 'une seule bombe à la fois au départ, et pas deux sur la même case')
  assert.deepEqual(cellsOf(duel.blastCells(match, 1, 0, 1)), ['0,0', '1,0', '2,0'])
  // il se met à l'abri en (0,1) : la bombe ne se traverse pas, mais on quitte celle qu'on vient de poser
  walk(duel, match, 'left')
  walk(duel, match, 'down')
  assert.deepEqual([match.actors[0].x, match.actors[0].y], [0, 1])
  walk(duel, match, 'up')
  walk(duel, match, 'right')
  assert.deepEqual([match.actors[0].x, match.actors[0].y], [0, 0], 'la bombe barre le passage')
  walk(duel, match, 'down')
  const before = match.t
  const events = run(duel, match, 3000)
  const boom = events.find((event) => event.type === 'boom')
  assert.equal(boom.t - placed[0].t, R.fuseMs, 'elle explose 2,5 s après avoir été posée')
  assert.ok(before < boom.t)
  assert.equal(duel.cellAt(match, 2, 0), duel.DUEL_CELLS.floor, 'la caisse a brûlé')
  assert.equal(match.actors[0].alive, true, 'à l’abri derrière le coin')
  assert.equal(match.flames.length, 0, 'les flammes sont retombées')
  // un bras s'arrête à la première caisse, qu'il brûle ; à un pilier, qu'il ne touche pas ; au bout de sa portée
  const { floor, crate } = duel.DUEL_CELLS
  Object.assign(match.grid, { 3: crate, 4: crate, [R.cols + 2]: floor, [2 * R.cols + 2]: floor, [3 * R.cols + 2]: crate })
  assert.deepEqual(cellsOf(duel.blastCells(match, 1, 0, 3)), ['0,0', '1,0', '2,0', '3,0'], 'la caisse (3,0) brûle, (4,0) derrière elle est épargnée')
  assert.deepEqual(cellsOf(duel.blastCells(match, 2, 0, 2)), ['0,0', '1,0', '2,0', '2,1', '2,2', '3,0'], 'deux cases de portée vers le bas : la caisse (2,3) est trop loin')
  assert.deepEqual(duel.blastCells(match, 2, 0, 2).filter((cell) => cell.crate).map((cell) => [cell.x, cell.y]), [[3, 0]])
})

test('une explosion déclenche les bombes qu’elle touche', async () => {
  const duel = await sim()
  const { DUEL_RULES: R } = game.data
  const match = playing(duel, { bare: true })
  match.actors[0].bombsMax = 2
  match.actors[0].range = 2
  run(duel, match, duel.DUEL_TICK, { bomb: true })
  walk(duel, match, 'right', 2)
  const second = run(duel, match, duel.DUEL_TICK, { bomb: true })
  assert.equal(second[0]?.type, 'bomb')
  assert.deepEqual(match.bombs.map((bomb) => [bomb.x, bomb.y]), [[0, 0], [2, 0]])
  // il file hors des deux croix : (2,0) → (2,1) → (2,2) → (3,2)
  walk(duel, match, 'down', 2)
  walk(duel, match, 'right')
  assert.deepEqual([match.actors[0].x, match.actors[0].y], [3, 2])
  const booms = run(duel, match, 3000).filter((event) => event.type === 'boom')
  assert.equal(booms.length, 2)
  assert.equal(booms[1].t - booms[0].t, R.chainMs, 'la seconde part dans la foulée, bien avant la fin de sa mèche')
  assert.equal(match.actors[0].alive, true)
})

test('une explosion tue sur le coup ; le bouclier en encaisse une, une seule', async () => {
  const duel = await sim()
  const { DUEL_RULES: R } = game.data
  const dies = playing(duel, { bare: true })
  run(duel, dies, duel.DUEL_TICK, { bomb: true })
  const events = run(duel, dies, R.fuseMs + 200)
  assert.deepEqual(events.filter((event) => event.type === 'death').map((event) => [event.who, event.cause]), [[0, 'flame']])
  assert.equal(dies.actors[0].alive, false)

  const holds = playing(duel, { bare: true })
  holds.actors[0].shield = true
  run(duel, holds, duel.DUEL_TICK, { bomb: true })
  const saved1 = run(duel, holds, R.fuseMs + 200)
  assert.deepEqual(saved1.filter((event) => ['death', 'shield'].includes(event.type)).map((event) => event.type), ['shield'])
  assert.deepEqual([holds.actors[0].alive, holds.actors[0].shield], [true, false], 'le bouclier est parti avec l’explosion')
  run(duel, holds, 1000)
  assert.equal(holds.actors[0].alive, true, 'les flammes qui durent ne le reprennent pas')
  run(duel, holds, duel.DUEL_TICK, { bomb: true })
  run(duel, holds, R.fuseMs + 200)
  assert.equal(holds.actors[0].alive, false, 'la suivante le tue')
})

test('les bonus de l’arène : une bombe de plus, une case de portée, un bouclier, de la vitesse — jusqu’à la fin de la manche', async () => {
  const duel = await sim()
  const { DUEL_RULES: R, DUEL_BONUSES } = game.data
  assert.deepEqual([...DUEL_BONUSES].sort(), ['bomb', 'range', 'shield', 'speed'])
  assert.deepEqual(Object.keys(R.bonusWeights).sort(), ['bomb', 'range', 'shield', 'speed'])
  const match = playing(duel, { bare: true })
  const me = match.actors[0]
  const slow = duel.stepMsOf(me)
  match.bonuses.push({ x: 1, y: 0, type: 'bomb' }, { x: 2, y: 0, type: 'range' }, { x: 3, y: 0, type: 'speed' }, { x: 4, y: 0, type: 'shield' })
  const events = run(duel, match, 5 * R.stepMs, { dir: 'right' })
  assert.deepEqual(events.filter((event) => event.type === 'pickup').map((event) => event.bonus), ['bomb', 'range', 'speed', 'shield'])
  assert.deepEqual([me.bombsMax, me.range, me.speedUps, me.shield], [2, 2, 1, true])
  assert.ok(duel.stepMsOf(me) < slow, 'il marche plus vite')
  assert.equal(match.bonuses.length, 0)
  // jamais au-delà des plafonds
  for (let n = 0; n < 10; n += 1) {
    match.bonuses.push({ x: me.x, y: me.y, type: ['bomb', 'range', 'speed'][n % 3] })
    run(duel, match, duel.DUEL_TICK)
  }
  assert.deepEqual([me.bombsMax, me.range, me.speedUps], [R.maxBombs, R.maxRange, R.maxSpeedUps])
  // les caisses en cachent : sur beaucoup de caisses brûlées, à peu près une sur trois
  let crates = 0
  let drops = 0
  for (let seed = 1; seed <= 30; seed += 1) {
    const many = playing(duel, { seed })
    for (let n = 0; n < 6; n += 1) {
      const y = 2 + (n % 3) * 2
      const x = n < 3 ? 2 : 8
      crates += duel.blastCells(many, x, y, 5).filter((cell) => cell.crate).length
      many.bombs.push({ id: 100 + n, x, y, owner: 0, range: 5, placedAt: many.t, explodeAt: many.t + 20 })
    }
    many.actors[0].graceUntil = Infinity
    many.actors[1].graceUntil = Infinity
    run(duel, many, 1000)
    drops += many.bonuses.length
  }
  assert.ok(crates > 300, `${crates} caisses brûlées`)
  assert.ok(Math.abs(drops / crates - R.bonusChance) < 0.08, `${drops} bonus pour ${crates} caisses`)
  // à la manche suivante, tout repart de zéro
  me.x = 5
  match.actors[1].alive = false
  match.phase = 'over'
  match.settleUntil = match.t
  match.phaseUntil = match.t + 100
  run(duel, match, 200)
  assert.equal(match.round, 2)
  assert.deepEqual(match.actors.map((actor) => [actor.x, actor.y, actor.bombsMax, actor.range, actor.speedUps, actor.shield]), [[0, 0, 1, 1, 0, false], [R.cols - 1, R.rows - 1, 1, 1, 0, false]])
})

test('deux manches gagnantes ; deux morts ensemble font une manche nulle, qu’on rejoue', async () => {
  const duel = await sim()
  const { DUEL_RULES: R } = game.data
  assert.equal(R.roundsToWin, 2)
  const match = playing(duel, { bare: true })
  const fell = (who) => {
    const events = []
    while (match.phase === 'intro') duel.stepDuel(match)
    for (const id of who) {
      const actor = match.actors[id]
      match.bombs.push({ id: 900 + id + match.round * 10, x: actor.x, y: actor.y, owner: 1 - id, range: 1, placedAt: match.t, explodeAt: match.t + 20 })
    }
    const round = match.round
    while (match.round === round && match.phase !== 'done') {
      duel.stepDuel(match)
      events.push(...duel.drainDuelEvents(match))
    }
    return events.find((event) => event.type === 'roundEnd')
  }
  assert.deepEqual(fell([1]), { type: 'roundEnd', winner: 0, wins: [1, 0] })
  assert.deepEqual([match.round, match.phase], [2, 'intro'])
  assert.deepEqual(fell([0, 1]), { type: 'roundEnd', winner: null, wins: [1, 0] }, 'les deux y restent : personne ne marque')
  assert.equal(match.round, 3)
  assert.deepEqual(fell([0]), { type: 'roundEnd', winner: 1, wins: [1, 1] })
  assert.deepEqual(fell([1]), { type: 'roundEnd', winner: 0, wins: [2, 1] })
  assert.deepEqual([match.phase, match.winner], ['done', 0])
  const still = JSON.stringify(match)
  duel.stepDuel(match)
  assert.equal(JSON.stringify(match), still, 'la partie finie ne bouge plus')
})

test('la brume : une manche qui traîne se referme anneau par anneau, et tue qui s’y tient', async () => {
  const duel = await sim()
  const { DUEL_RULES: R } = game.data
  const match = playing(duel)
  // le Boutefeu est mis hors jeu (immobile, au centre) : seul le joueur, resté dans son coin, y passe
  const rival = match.actors[1]
  match.bots = {}
  Object.assign(rival, { x: 5, y: 4, fromX: 5, fromY: 4 })
  match.grid[4 * R.cols + 5] = duel.DUEL_CELLS.floor
  const quiet = run(duel, match, R.mistAfterMs - R.mistWarnMs - 100)
  assert.deepEqual(quiet.map((event) => event.type), [])
  assert.equal(duel.mistView(match).warning, false)
  run(duel, match, 200)
  assert.equal(duel.mistView(match).warning, true, 'l’anneau frémit avant d’être avalé')
  const events = run(duel, match, R.mistWarnMs + R.settleMs + 100)
  assert.deepEqual(events.filter((event) => event.type === 'mist' || event.type === 'death').map((event) => [event.type, event.rings ?? event.cause]), [['mist', 1], ['death', 'mist']])
  assert.equal(events.find((event) => event.type === 'mist').t, R.introMs + R.mistAfterMs)
  assert.equal(duel.inMist(match, 0, 0) && duel.inMist(match, 10, 4) && !duel.inMist(match, 1, 1), true)
  assert.deepEqual([match.actors[0].alive, rival.alive, match.wins], [false, true, [0, 1]])
  // seul et sans rien faire, le survivant voit la brume aller jusqu'au cœur : un anneau toutes les cinq secondes
  const lone = playing(duel)
  lone.bots = {}
  Object.assign(lone.actors[0], { x: 5, y: 4, fromX: 5, fromY: 4 })
  Object.assign(lone.actors[1], { x: 5, y: 4, fromX: 5, fromY: 4 })
  const all = run(duel, lone, R.mistAfterMs + R.mistRings * R.mistEveryMs)
  const rings = all.filter((event) => event.type === 'mist')
  assert.deepEqual(rings.map((event) => event.t - R.introMs), [0, 1, 2, 3, 4].map((n) => R.mistAfterMs + n * R.mistEveryMs))
  assert.deepEqual(all.find((event) => event.type === 'roundEnd'), { type: 'roundEnd', winner: null, wins: [0, 0], t: all.find((event) => event.type === 'roundEnd').t }, 'tous deux au cœur : manche nulle')
})

test('la même graine et les mêmes touches donnent la même partie', async () => {
  const duel = await sim()
  const play = () => {
    const match = duel.createDuel({ seed: 4242, tier: 1 })
    const keys = ['right', 'down', null, 'left', 'up']
    for (let tick = 0; tick < 50 * 40 && match.phase !== 'done'; tick += 1) {
      duel.stepDuel(match, { dir: keys[Math.floor(tick / 23) % keys.length], bomb: tick % 131 === 60 })
    }
    return JSON.stringify(match)
  }
  assert.equal(play(), play())
})

test('le Boutefeu joue seul : il casse des caisses, ramasse, ne se fait pas sauter, et gagne contre qui ne bouge pas', async () => {
  const duel = await sim()
  const { DUEL_RULES: R } = game.data
  let bombs = 0
  let pickups = 0
  for (const [seed, tier] of [[3, 0], [7, 0], [19, 1], [23, 1], [31, 2], [57, 2]]) {
    const match = duel.createDuel({ seed, tier })
    assert.deepEqual([match.actors[1].bombsMax, match.actors[1].range], [R.tiers[tier].bombs, R.tiers[tier].range], 'plus bas dans la campagne, il commence mieux armé')
    const limit = 2 * (R.introMs + R.mistAfterMs + R.mistRings * R.mistEveryMs + R.outroMs) + 1000
    while (match.phase !== 'done' && match.t < limit) {
      duel.stepDuel(match)
      for (const event of duel.drainDuelEvents(match)) {
        if (event.type === 'bomb') bombs += 1
        if (event.type === 'pickup') pickups += 1
        if (event.type === 'death') assert.equal(event.who, 0, `graine ${seed} : il ne meurt pas de ses propres bombes`)
      }
    }
    assert.deepEqual([match.phase, match.winner, match.wins], ['done', 1, [0, 2]], `graine ${seed}`)
  }
  assert.ok(bombs > 100, `${bombs} bombes posées`)
  assert.ok(pickups > 6, `${pickups} bonus ramassés`)
})

test('le Boutefeu chasse : dans une arène dégagée, il vient tuer à la bombe le joueur qui ne bouge pas', async () => {
  const duel = await sim()
  let quickest = Infinity
  for (const seed of [5, 6, 7, 8]) {
    const match = playing(duel, { seed, bare: true, bots: { 1: 2 } })
    const events = run(duel, match, 40000)
    const death = events.find((event) => event.type === 'death')
    assert.deepEqual([death?.who, death?.cause], [0, 'flame'], `graine ${seed}`)
    quickest = Math.min(quickest, death.t)
  }
  assert.ok(quickest < 15000, `le plus rapide : ${quickest} ms`)
})

test('le Boutefeu ne se laisse pas enfermer par une bombe qu’il a vue : il file à l’abri avant qu’elle n’explose', async () => {
  const duel = await sim()
  const { DUEL_RULES: R } = game.data
  for (const tier of [0, 1, 2]) {
    const match = playing(duel, { seed: 9, bare: true, bots: { 1: tier } })
    const rival = match.actors[1]
    // une bombe à longue portée posée sur lui, par le joueur
    match.bombs.push({ id: 500, x: rival.x, y: rival.y, owner: 0, range: 4, placedAt: match.t, explodeAt: match.t + R.fuseMs })
    match.actors[0].graceUntil = Infinity
    const events = run(duel, match, R.fuseMs + R.flameMs + 100)
    assert.equal(events.some((event) => event.type === 'boom'), true)
    assert.equal(rival.alive, true, `niveau ${tier}`)
  }
})

/* ───────── Ce qu'en fait le moteur ───────── */

/** Une campagne sur la carte de rang `index`, un Boutefeu posé à portée du groupe. */
function withDuelist({ index = 3, players = 1 } = {}) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let n = 1; n < players; n += 1) engine.addPlayer(run, { name: `Ami ${n + 1}`, classId: 'mage' })
  const mapId = data.MAP_ORDER[index]
  for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  const model = { id: 'duelist_test', name: data.DUELIST.name, role: 'duelist', portrait: data.DUELIST.portrait, dialogue: data.DUELIST.dialogue, completedBy: [] }
  const npc = npcOn(run, mapId, (entry) => entry.role === 'duelist', model)
  return { run, mapId, npc, me: run.players.p1, ami: run.players.p2 }
}

/** Fait passer `ms` à l'horloge du monde. */
function wait(run, ms) {
  for (let left = ms; left > 0; left -= 500) game.engine.tickWorld(run, Math.min(500, left))
}

const stonesOf = (me) => game.data.REFORGE_RULES.rarities.reduce((sum, rarity) => sum + (me.materials[game.data.reforgeStoneKey(rarity)] ?? 0), 0)

test('le Boutefeu n’apparaît qu’à partir de la troisième carte, au hasard, parmi les deux ou trois personnages de l’étage', () => {
  const { engine, data } = game
  const { DUEL_RULES: R, DUELIST } = data
  assert.equal(R.fromMap, 2)
  const seen = new Array(data.MAP_ORDER.length).fill(0)
  const campaigns = 30
  for (let seed = 1; seed <= campaigns; seed += 1) {
    seeded(seed * 13, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      data.MAP_ORDER.forEach((mapId, index) => {
        engine.navigateToMap(run, 'p1', mapId)
        const state = run.world.maps[mapId]
        const here = state.npcs.filter((npc) => npc.role === 'duelist')
        assert.ok(here.length <= 1)
        if (!here.length) return
        seen[index] += 1
        assert.deepEqual([here[0].name, here[0].portrait, here[0].dialogue], [DUELIST.name, DUELIST.portrait, DUELIST.dialogue])
        assert.ok(state.npcs.filter(engine.isNpcPerson).length <= engine.NPC_RULES.most, 'jamais plus de trois personnages')
        assert.equal(state.tiles[here[0].y][here[0].x], '.')
      })
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  assert.deepEqual(seen.slice(0, R.fromMap), [0, 0], 'jamais sur les deux premières cartes')
  const total = seen.reduce((sum, count) => sum + count, 0)
  const each = total / campaigns
  assert.ok(each > 1.5 && each < 5, `${each.toFixed(1)} Boutefeu par campagne`)
  assert.ok(seen.slice(R.fromMap).filter((count) => count > 0).length >= data.MAP_ORDER.length - R.fromMap - 2, `il peut venir sur presque toutes les cartes suivantes (${seen})`)
})

test('gagner le duel rapporte quatre bombes, trois pierres de refonte, 250 or et 400 XP', () => {
  const { engine, data } = game
  assert.deepEqual(data.DUEL_RULES.reward, { bombs: 4, stones: 3, gold: 250, xp: 400 })
  seeded(5, () => {
    const { run, npc, me } = withDuelist()
    // (pour compter l'expérience telle quelle, sans montée de niveau)
    me.nextXp = 100000
    const before = { bombs: me.materials.bomb ?? 0, stones: stonesOf(me), gold: me.gold, xp: me.xp, level: me.level }
    assert.equal(engine.finishDuel(run, 'p1', true).ok, false, 'pas de victoire sans duel')
    assert.equal(engine.startDuel(run, 'p1', 'inconnu').ok, false)
    const start = engine.startDuel(run, 'p1', npc.id)
    assert.equal(start.ok, true)
    assert.ok(Number.isInteger(start.seed) && start.seed > 0)
    assert.equal(start.tier, data.duelTierAt(3))
    assert.deepEqual([me.duel.npcId, me.duel.mapId], [npc.id, me.mapId])
    assert.equal(engine.startDuel(run, 'p1', npc.id).ok, false, 'pas deux duels à la fois')
    wait(run, 20000)
    const end = engine.finishDuel(run, 'p1', true)
    assert.deepEqual([end.ok, end.won, end.gold, end.xp], [true, true, 250, 400])
    assert.equal(me.duel, undefined)
    assert.equal((me.materials.bomb ?? 0) - before.bombs, 4)
    assert.equal(stonesOf(me) - before.stones, 3)
    assert.equal(me.gold - before.gold, 250)
    assert.deepEqual([me.xp - before.xp, me.level], [400, before.level])
    assert.deepEqual(end.materials.find((entry) => entry.material === 'bomb'), { material: 'bomb', quantity: 4 })
    assert.equal(end.materials.filter((entry) => entry.material !== 'bomb').reduce((sum, entry) => sum + entry.quantity, 0), 3)
    for (const entry of end.materials) assert.ok(data.MATERIAL_LABELS[entry.material], entry.material)
    assert.equal(engine.finishDuel(run, 'p1', true).ok, false, 'la récompense ne se prend qu’une fois')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('les pierres du duel suivent la carte, comme celles des coffres', () => {
  const { engine, data } = game
  const tally = (index) => {
    const counts = {}
    seeded(77 + index, () => {
      for (let n = 0; n < 60; n += 1) {
        const { run, npc, me } = withDuelist({ index })
        const before = { ...me.materials }
        engine.startDuel(run, 'p1', npc.id)
        wait(run, 8000)
        engine.finishDuel(run, 'p1', true)
        for (const rarity of data.REFORGE_RULES.rarities) {
          const key = data.reforgeStoneKey(rarity)
          counts[rarity] = (counts[rarity] ?? 0) + (me.materials[key] ?? 0) - (before[key] ?? 0)
        }
      }
    })
    return counts
  }
  const early = tally(2)
  assert.equal(early.epic + early.legendary, 180, `carte 3 : épiques et légendaires seulement (${JSON.stringify(early)})`)
  assert.ok(early.epic > early.legendary)
  const late = tally(data.MAP_ORDER.length - 1)
  assert.ok(late.mythic + late.unique > 40, `dernière carte : des mythiques et des uniques (${JSON.stringify(late)})`)
})

test('perdre ou quitter l’arène ne coûte rien et ne donne rien ; pas de revanche avant un autre Boutefeu', () => {
  const { engine, data } = game
  seeded(6, () => {
    const { run, npc, me } = withDuelist()
    const before = JSON.stringify([me.materials, me.gold, me.xp, me.level, me.hp, me.inventory])
    assert.equal(engine.startDuel(run, 'p1', npc.id).ok, true)
    assert.equal(engine.npcStateFor(npc, 'p1').completed, true, 'la partie est comptée dès qu’on descend')
    wait(run, 15000)
    const end = engine.finishDuel(run, 'p1', false)
    assert.deepEqual([end.ok, end.won, end.gold, end.xp, end.materials], [true, false, 0, 0, []])
    assert.equal(JSON.stringify([me.materials, me.gold, me.xp, me.level, me.hp, me.inventory]), before)
    assert.equal(Boolean(me.dead), false, 'perdre le duel ne tue pas le héros')
    assert.equal(engine.startDuel(run, 'p1', npc.id).ok, false, 'pas de revanche')
    // un autre Boutefeu, sur une autre carte : la partie est de nouveau ouverte
    const next = data.MAP_ORDER[4]
    engine.navigateToMap(run, 'p1', next)
    const other = npcOn(run, next, (entry) => entry.role === 'duelist', { ...npc, id: 'duelist_suivant', completedBy: [] })
    assert.equal(engine.startDuel(run, 'p1', other.id).ok, true)
    engine.finishDuel(run, 'p1', false)
  })
})

test('une victoire annoncée plus vite que deux manches ne peuvent se jouer n’est pas crue', () => {
  const { engine, data } = game
  seeded(8, () => {
    const { run, npc, me } = withDuelist()
    const gold = me.gold
    engine.startDuel(run, 'p1', npc.id)
    wait(run, data.DUEL_RULES.minWinMs - 1000)
    assert.deepEqual([engine.finishDuel(run, 'p1', true).won, me.gold], [false, gold])
    assert.ok(data.DUEL_RULES.minWinMs <= 2 * (data.DUEL_RULES.introMs + data.DUEL_RULES.fuseMs), 'deux manches, deux décomptes, deux mèches : pas moins')
  })
})

test('pendant le duel, la carte ne touche pas au duelliste : ni monstre, ni piège, ni pas', () => {
  const { engine } = game
  seeded(9, () => {
    const { run, mapId, npc, me } = withDuelist()
    const state = run.world.maps[mapId]
    const foe = state.enemies.find((enemy) => enemy.alive && !enemy.isBoss)
    const spot = { ...me.position }
    engine.startDuel(run, 'p1', npc.id)
    // un monstre vient se coller à lui
    Object.assign(foe, { x: spot.x + 1, y: spot.y })
    engine.startCombat(run, 'p1', foe)
    assert.equal(engine.combatOf(run, 'p1'), null, 'aucun combat ne s’ouvre')
    const where = state.enemies.map((enemy) => `${enemy.x},${enemy.y}`).join(' ')
    wait(run, 30000)
    assert.equal(engine.combatOf(run, 'p1'), null)
    assert.equal(state.enemies.map((enemy) => `${enemy.x},${enemy.y}`).join(' '), where, 'seul sur sa carte, elle l’attend sans bouger')
    assert.equal(engine.attemptMove(run, 'p1', 0, 1).ok, false, 'on ne marche pas sur la carte depuis l’arène')
    assert.deepEqual(me.position, spot)
    engine.finishDuel(run, 'p1', false)
    Object.assign(foe, { x: 0, y: 0 })
    const moves = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dy]) => engine.attemptMove(run, 'p1', dx, dy).ok)
    assert.ok(moves.some(Boolean), 'le duel fini, il repart')
  })
})

test('à plusieurs, chacun joue son propre duel et gagne sa propre récompense', () => {
  const { engine } = game
  seeded(10, () => {
    const { run, npc, me, ami } = withDuelist({ players: 2 })
    const gold = [me.gold, ami.gold]
    assert.equal(engine.startDuel(run, 'p1', npc.id).ok, true)
    assert.equal(engine.startDuel(run, 'p2', npc.id).ok, true, 'le second descend pendant que le premier joue')
    assert.notEqual(me.duel.seed, ami.duel.seed)
    wait(run, 10000)
    assert.equal(engine.finishDuel(run, 'p1', true).won, true)
    assert.deepEqual([me.gold - gold[0], ami.gold - gold[1]], [250, 0], 'la victoire de l’un ne paie pas l’autre')
    assert.ok(ami.duel, 'le duel de l’autre continue')
    assert.equal(engine.finishDuel(run, 'p2', false).won, false)
    assert.deepEqual([me.gold - gold[0], ami.gold - gold[1]], [250, 0])
    assert.deepEqual([engine.startDuel(run, 'p1', npc.id).ok, engine.startDuel(run, 'p2', npc.id).ok], [false, false])
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('une sauvegarde prise en plein duel se recharge, et le duel s’y termine', () => {
  const { engine } = game
  seeded(12, () => {
    const { run, npc } = withDuelist()
    engine.startDuel(run, 'p1', npc.id)
    const loaded = engine.hydrateRun(saved(run))
    assert.deepEqual(loaded.players.p1.duel, run.players.p1.duel)
    assert.deepEqual(campaignProblems(engine, loaded), [])
    assert.equal(engine.finishDuel(loaded, 'p1', false).ok, true)
    assert.equal(loaded.players.p1.duel, undefined)
    // une campagne d'avant le duel (sans compteur du Boutefeu) : ses cartes suivantes naissent sans erreur
    const old = saved(engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' }))
    for (const counters of [old.world?.spawnCounters, old.spawnCounters].filter(Boolean)) delete counters.sinceDuelist
    const back = engine.hydrateRun(old)
    for (const mapId of game.data.MAP_ORDER.slice(0, 6)) engine.navigateToMap(back, 'p1', mapId)
    assert.deepEqual(campaignProblems(engine, back), [])
  })
})

test('les dessins du duel existent : le Boutefeu, l’arène, les bombes, les flammes, les quatre bonus', () => {
  const { DUELIST } = game.data
  for (const path of [DUELIST.portrait, DUELIST.sprite]) assert.ok(existsSync(new URL(`../..${path}`, import.meta.url)), path)
  for (const name of ['boutefeu', 'floor', 'pillar', 'crate', 'bomb', 'flame', 'bonus', 'mist', 'frame']) {
    assert.ok(existsSync(new URL(`../../assets/sprites/duel/${name}.svg`, import.meta.url)), name)
  }
})
