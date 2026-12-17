/**
 * La marche sur la carte (l'utilisateur, le 2026-12-16) : une vitesse de base identique pour tous —
 * marteler la touche ne va jamais plus vite que la maintenir — et un bonus d'équipement « Vitesse de
 * déplacement ». La cadence est tenue à deux endroits : côté écran (src/ui/input/moveRepeater.js) et
 * côté moteur (attemptMove avec `paced`, à l'horloge du moteur), ce qui vaut aussi pour les invités.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seeded, useGame } from './lib/harness.mjs'
import { createMoveRepeater } from '../../src/ui/input/moveRepeater.js'

const game = useGame()

/* ───────── Côté écran : le cadenceur de pas ───────── */

/** Une horloge et des minuteurs à la main : `advance(ms)` fait passer le temps et déclenche ce qui est dû. */
function fakeClock() {
  let t = 0
  let seq = 0
  const timers = new Map()
  return {
    now: () => t,
    setTimer: (fn, ms) => {
      seq += 1
      timers.set(seq, { at: t + Math.max(0, ms), fn })
      return seq
    },
    clearTimer: (id) => timers.delete(id),
    advance(ms) {
      const end = t + ms
      for (;;) {
        let next = null
        for (const [id, timer] of timers) if (timer.at <= end && (!next || timer.at < next.timer.at)) next = { id, timer }
        if (!next) break
        timers.delete(next.id)
        t = Math.max(t, next.timer.at)
        next.timer.fn()
      }
      t = end
    },
    pending: () => timers.size,
  }
}

function repeaterWith(options = {}) {
  const clock = fakeClock()
  const steps = []
  const repeater = createMoveRepeater((dx, dy) => steps.push({ at: clock.now(), dx, dy }), { interval: 190, ...options, now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer })
  return { clock, steps, repeater }
}

test('écran — maintenir la direction : un pas tout de suite, puis un pas par délai', () => {
  const { clock, steps, repeater } = repeaterWith()
  repeater.press('KeyD', 1, 0)
  clock.advance(1000)
  assert.deepEqual(steps.map((step) => step.at), [0, 190, 380, 570, 760, 950])
  repeater.release('KeyD')
  clock.advance(1000)
  assert.equal(steps.length, 6, 'relâchée : plus un pas')
  assert.equal(clock.pending(), 0, 'aucun minuteur ne traîne')
})

test('écran — marteler la touche ne va jamais plus vite que la maintenir', () => {
  const held = repeaterWith()
  held.repeater.press('KeyD', 1, 0)
  held.clock.advance(5000)

  // toutes les cadences de martèlement, de très rapide à lente : jamais plus de pas, jamais deux pas trop rapprochés
  for (const [down, up] of [[5, 5], [20, 15], [30, 30], [40, 55], [60, 40], [90, 90], [120, 60]]) {
    const mashed = repeaterWith()
    for (let t = 0; t < 5000; t += down + up) {
      mashed.repeater.press('KeyD', 1, 0)
      mashed.clock.advance(down)
      mashed.repeater.release('KeyD')
      mashed.clock.advance(up)
    }
    assert.ok(mashed.steps.length <= held.steps.length, `appui ${down} ms / relâché ${up} ms : ${mashed.steps.length} pas en martelant, ${held.steps.length} en maintenant`)
    for (let i = 1; i < mashed.steps.length; i += 1) {
      const gap = mashed.steps[i].at - mashed.steps[i - 1].at
      assert.ok(gap >= 190, `appui ${down} ms / relâché ${up} ms : deux pas à ${gap} ms l'un de l'autre`)
    }
  }
  // deux touches martelées en alternance (gauche, droite…) : même règle
  const two = repeaterWith()
  for (let t = 0; t < 5000; t += 40) {
    const key = (t / 40) % 2 ? 'KeyA' : 'KeyD'
    two.repeater.press(key, key === 'KeyD' ? 1 : -1, 0)
    two.clock.advance(25)
    two.repeater.release(key)
    two.clock.advance(15)
  }
  assert.ok(two.steps.length <= held.steps.length, `${two.steps.length} pas à deux touches`)
})

test('écran — un appui pendant le délai est gardé en mémoire : un seul pas, le dernier demandé, dès que possible', () => {
  const { clock, steps, repeater } = repeaterWith()
  repeater.press('KeyD', 1, 0)
  clock.advance(20)
  repeater.release('KeyD')
  // trois appuis brefs pendant le délai : droite, bas, haut
  for (const [key, dx, dy] of [['KeyD', 1, 0], ['KeyS', 0, 1], ['KeyW', 0, -1]]) {
    clock.advance(30)
    repeater.press(key, dx, dy)
    clock.advance(10)
    repeater.release(key)
  }
  assert.equal(steps.length, 1, 'rien avant la fin du délai')
  clock.advance(1000)
  assert.deepEqual(steps.map((step) => [step.at, step.dx, step.dy]), [[0, 1, 0], [190, 0, -1]], 'un seul pas gardé, le dernier, joué à la fin du délai')
  assert.equal(clock.pending(), 0)

  // tenir une direction, taper brièvement une autre : le pas de côté est joué, puis la marche reprend
  const turn = repeaterWith()
  turn.repeater.press('KeyD', 1, 0)
  turn.clock.advance(250)
  turn.repeater.press('KeyS', 0, 1)
  turn.clock.advance(30)
  turn.repeater.release('KeyS')
  turn.clock.advance(400)
  assert.deepEqual(turn.steps.map((step) => [step.at, step.dx, step.dy]), [[0, 1, 0], [190, 1, 0], [380, 0, 1], [570, 1, 0]])
})

test('écran — tout relâcher (combat, fenêtre) oublie l’appui gardé ; la vitesse suit le délai du héros', () => {
  const { clock, steps, repeater } = repeaterWith()
  repeater.press('KeyD', 1, 0)
  clock.advance(50)
  repeater.release('KeyD')
  repeater.press('KeyD', 1, 0)
  repeater.releaseAll()
  clock.advance(1000)
  assert.equal(steps.length, 1)
  assert.equal(clock.pending(), 0)

  // un bonus de vitesse raccourcit le délai : il est relu à chaque pas (le pas déjà attendu garde son heure)
  let stepMs = 190
  const fast = repeaterWith({ interval: () => stepMs })
  fast.repeater.press('KeyD', 1, 0)
  fast.clock.advance(380)
  stepMs = 146
  fast.clock.advance(500)
  assert.deepEqual(fast.steps.map((step) => step.at), [0, 190, 380, 570, 716, 862])

  // un pas refusé par le jeu (onStep qui relâche tout) n'en programme pas d'autre
  const blocked = fakeClock()
  let calls = 0
  const stuck = createMoveRepeater(() => {
    calls += 1
    stuck.releaseAll()
  }, { now: blocked.now, setTimer: blocked.setTimer, clearTimer: blocked.clearTimer })
  stuck.press('KeyD', 1, 0)
  blocked.advance(1000)
  assert.equal(calls, 1)
  assert.equal(blocked.pending(), 0)
})

/* ───────── Côté moteur : la cadence, tenue à l'horloge du moteur ───────── */

/** Une campagne en solo, sans monstre alentour, et une direction libre où faire des allers-retours. */
function walker(classId = 'warrior') {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId, difficulty: 'normal' })
  const me = run.players.p1
  const state = run.world.maps[me.mapId]
  for (const enemy of state.enemies) if (enemy.alive) Object.assign(enemy, { x: -40, y: -40 })
  state.traps = []
  const map = engine.currentMap(run, 'p1')
  const home = { ...me.position }
  const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => data.mapIsWalkable(map, home.x + dx, home.y + dy, state.tiles))
  assert.ok(free, 'une case libre à côté du départ')
  /** Un pas d'aller-retour (vers la case libre, ou retour au départ), par la cadence de marche. */
  const step = () => {
    const away = me.position.x === home.x && me.position.y === home.y
    return engine.attemptMove(run, 'p1', away ? free[0] : -free[0], away ? free[1] : -free[1], { paced: true })
  }
  return { run, me, step, home }
}

test('moteur — un pas trop tôt est refusé sans rien changer, et accepté une fois le délai écoulé', () => {
  const { engine, data } = game
  seeded(11, () => {
    const { run, me, step } = walker()
    assert.equal(engine.walkStepMs(run, 'p1'), data.WALK_RULES.stepMs)
    assert.equal(step().ok, true, 'premier pas')
    const here = { ...me.position }
    const early = step()
    assert.deepEqual([early.ok, early.tooSoon], [false, true])
    assert.equal(early.reason, undefined, 'refus muet : rien à afficher')
    assert.equal(early.wait, data.WALK_RULES.stepMs - data.WALK_RULES.tolerance)
    assert.deepEqual(me.position, here, 'il n’a pas bougé')
    engine.tickWorld(run, early.wait - 1)
    assert.equal(step().tooSoon, true, 'une milliseconde trop tôt')
    engine.tickWorld(run, 1)
    assert.equal(step().ok, true, 'le délai écoulé, le pas passe')

    // sans `paced` (tests, simulateur), le moteur ne bride rien
    for (let n = 0; n < 6; n += 1) assert.equal(engine.attemptMove(run, 'p1', me.position.x === here.x && me.position.y === here.y ? -1 : 1, 0).tooSoon, undefined)
  })
})

test('moteur — marteler ne fait pas plus de pas que marcher au rythme, et l’avance tolérée ne se cumule pas', () => {
  const { engine, data } = game
  const { stepMs, tolerance } = data.WALK_RULES
  const span = 20000
  seeded(12, () => {
    // au rythme : une demande par délai
    const steady = walker()
    let steadySteps = 0
    for (let t = 0; t < span; t += stepMs) {
      if (steady.step().ok) steadySteps += 1
      engine.tickWorld(steady.run, stepMs)
    }
    assert.equal(steadySteps, Math.ceil(span / stepMs), 'au rythme, aucun pas n’est refusé')

    // en martelant : une demande toutes les 10 ms
    const mashed = walker()
    let mashedSteps = 0
    const times = []
    for (let t = 0; t < span; t += 10) {
      if (mashed.step().ok) {
        mashedSteps += 1
        times.push(t)
      }
      engine.tickWorld(mashed.run, 10)
    }
    assert.ok(mashedSteps <= steadySteps + 1, `${mashedSteps} pas en martelant, ${steadySteps} au rythme`)
    assert.ok(mashedSteps <= Math.ceil((span + tolerance) / stepMs), `${mashedSteps} pas en ${span} ms`)
    // après le premier pas en avance, le rythme est exactement celui du délai : chaque pas part à la première
    // demande qui suit son heure (les demandes tombent toutes les 10 ms), et le retard ne se cumule pas
    for (let i = 3; i < times.length; i += 1) {
      assert.ok(Math.abs(times[i] - times[i - 1] - stepMs) < 10, `pas ${i} : ${times[i] - times[i - 1]} ms après le précédent`)
      const drift = times[i] - times[2] - (i - 2) * stepMs
      assert.ok(Math.abs(drift) < 10, `pas ${i} : ${drift} ms d'écart avec le rythme depuis le troisième pas`)
    }
  })
})

test('moteur — les à-coups du réseau ne font perdre aucun pas à qui marche au rythme', () => {
  const { engine, data } = game
  const { stepMs, tolerance } = data.WALK_RULES
  seeded(13, () => {
    const { run, step } = walker()
    // un invité envoie un pas par délai ; chaque message arrive avec un retard différent (0 à 100 ms)
    let seed = 7
    const jitter = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed % 101
    }
    assert.ok(tolerance >= 110, 'la tolérance couvre 100 ms d’à-coups et un battement d’horloge')
    const arrivals = Array.from({ length: 120 }, (_, n) => n * stepMs + jitter())
    let now = 0
    for (const [n, at] of arrivals.entries()) {
      // (l'hôte donne l'heure au moteur avant d'exécuter : beforeGuestAction)
      engine.tickWorld(run, at - now)
      now = at
      const moved = step()
      assert.equal(moved.ok, true, `pas ${n} arrivé à ${at} ms : ${JSON.stringify(moved)}`)
    }
  })
})

test('moteur — une horloge repartie de zéro ou une vieille sauvegarde ne bloquent personne', () => {
  const { engine } = game
  seeded(14, () => {
    const { run, step } = walker()
    delete run.clock
    assert.equal(step().ok, true, 'sauvegarde sans horloge')
    run.clock.walk = { p1: 9_000_000 }
    assert.equal(step().ok, true, 'échéance impossible : ignorée')
    const copy = JSON.parse(JSON.stringify(run))
    delete copy.clock.walk
    engine.tickWorld(copy, 500)
    assert.equal(engine.attemptMove(copy, 'p1', 0, 0, { paced: true }).tooSoon, undefined)
  })
})

/* ───────── Le bonus d'équipement « Vitesse de déplacement » ───────── */

test('bonus « Vitesse de déplacement » : dans les bonus d’équipement, en pourcentage, plafonné, sans effet en combat', () => {
  const { engine, data } = game
  const bonus = data.EQUIPMENT_BONUS_POOL.find((entry) => entry.key === 'moveSpeedFlat')
  const dodge = data.EQUIPMENT_BONUS_POOL.find((entry) => entry.key === 'dodgeChanceFlat')
  assert.deepEqual([bonus.id, bonus.label, bonus.percent, bonus.weight], ['bonus_move_speed', 'Vitesse de déplacement', true, dodge.weight])
  // +4 % au moins, +10 % au plus sur une pièce (la rareté Unique grossit les bonus de 25 %)
  assert.equal(bonus.min, 0.04)
  assert.ok(Math.abs(bonus.max * engine.UNIQUE_RULES.bonusScale - 0.1) < 1e-9, `au plus ${bonus.max * engine.UNIQUE_RULES.bonusScale}`)
  assert.equal(data.WALK_RULES.speedCap, 0.3)

  seeded(21, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const me = run.players.p1
    const plain = engine.derivedStats(run, 'p1')
    assert.equal(plain.moveSpeedPercent, 0)
    // l'utilisateur, le 2026-12-16 : « il faut réduire la vitesse de déplacement de 25% » — le pas de base
    // était de 190 ms : la marche est aux trois quarts de ce qu'elle était, à un millième près
    assert.equal(data.WALK_RULES.stepMs, 253)
    assert.ok(Math.abs(190 / data.WALK_RULES.stepMs - 0.75) < 0.002, `${(190 / data.WALK_RULES.stepMs).toFixed(3)} de l’ancienne vitesse`)
    assert.equal(engine.walkStepMs(run, 'p1'), 253)

    const piece = (slot, value) => ({ id: `essai_${slot}`, kind: 'equipment', slot, name: `Essai ${slot}`, rarity: 'epic', attack: 0, defense: 0, value: 10, bonusStats: { moveSpeedFlat: value }, affixes: [`+${Math.round(value * 100)}% Vitesse de déplacement`] })
    const weapon = me.equipment.weapon
    me.equipment.weapon = { ...weapon, bonusStats: { moveSpeedFlat: 0.1 } }
    assert.equal(engine.derivedStats(run, 'p1').moveSpeedPercent, 0.1)
    assert.equal(engine.walkStepMs(run, 'p1'), Math.round(253 / 1.1))
    // rien d'autre ne change : ni les points d'action, ni la vitesse de combat, ni le reste
    const fast = engine.derivedStats(run, 'p1')
    for (const key of Object.keys(plain)) if (key !== 'moveSpeedPercent') assert.deepEqual(fast[key], plain[key], key)

    // trois pièces et une pierre d'esprit sertie : le total est plafonné à +30 %
    me.equipment.armor = piece('armor', 0.1)
    me.equipment.trinket = { ...piece('trinket', 0.1), sockets: [{ id: 'pierre', bonusStats: { moveSpeedFlat: 0.12 } }] }
    assert.equal(engine.derivedStats(run, 'p1').moveSpeedPercent, 0.3)
    assert.equal(engine.walkStepMs(run, 'p1'), Math.round(253 / 1.3))

    // et le moteur laisse passer les pas à ce rythme-là, pas plus vite
    const { run: quick, me: runner, step } = walker()
    runner.equipment.weapon = { ...runner.equipment.weapon, bonusStats: { moveSpeedFlat: 0.3 } }
    const stepMs = engine.walkStepMs(quick, 'p1')
    assert.equal(stepMs, 195)
    let steps = 0
    for (let t = 0; t < 19500; t += 2) {
      if (step().ok) steps += 1
      engine.tickWorld(quick, 2)
    }
    assert.ok(steps >= 100 && steps <= 101, `${steps} pas en 19,5 s à +30 % (100 attendus, un d'avance au plus)`)
  })
})

test('bonus « Vitesse de déplacement » : il sort sur les pièces forgées et sur les pierres d’esprit, dans les bornes', () => {
  const { engine, data } = game
  const recipes = { weapon: 'recipe_class_weapon_legendary:sword', armor: 'recipe_silk_harness', trinket: 'recipe_void_charm' }
  seeded(22, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const me = run.players.p1
    me.level = 30
    engine.enterHub(run, 'p1', me.mapId)
    run.world.camp.buildings.forge.level = 3
    const seen = { weapon: 0, armor: 0, trinket: 0 }
    for (const [slot, recipeId] of Object.entries(recipes)) {
      for (let n = 0; n < 200; n += 1) {
        for (const material of Object.keys(data.MATERIAL_LABELS)) me.materials[material] = 99
        me.inventory = []
        assert.equal(engine.craftItem(run, 'p1', recipeId).ok, true)
        const item = me.inventory.find((entry) => entry.kind === 'equipment')
        const value = item.bonusStats?.moveSpeedFlat
        if (value === undefined) continue
        seen[slot] += 1
        assert.ok(value >= 0.04 && value <= 0.1, `${slot} : +${value}`)
        assert.ok(item.affixes.includes(`+${Math.round(value * 100)}% Vitesse de déplacement`), `${slot} : le bonus se lit sur la fiche (${item.affixes})`)
      }
    }
    for (const slot of Object.keys(seen)) assert.ok(seen[slot] >= 3, `${slot} : le bonus sort (${seen[slot]} fois sur 200)`)

    let stones = 0
    for (const rarity of ['rare', 'epic', 'legendary', 'mythic']) {
      for (let n = 0; n < 150; n += 1) {
        const stone = engine.buildSpiritStone(run, 'p1', rarity)
        if (stone.bonusStats.moveSpeedFlat !== undefined) stones += 1
      }
    }
    assert.ok(stones >= 10, `${stones} pierres d’esprit avec le bonus sur 600`)
  })
})
