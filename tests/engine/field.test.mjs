/**
 * Les sorts de terrain : un par classe, lancé hors combat, sur la carte. Lancé, le sort attend un
 * combat, le campement ou un niveau. Le portail du mage, les invocations du nécromancien et du druide,
 * la résurrection du guérisseur, la furtivité de l'assassin, la flèche soporifique de l'archer, le
 * rempart du guerrier et l'hymne du barde (pour le prochain combat, alliés proches compris, jamais cumulés).
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { campaignProblems, plainFloor, saved, useGame } from './lib/harness.mjs'

const game = useGame()
const CLASSES = ['warrior', 'assassin', 'archer', 'mage', 'druid', 'necromancer', 'bard', 'healer']

/** Lance `body` avec un tirage au sort forcé (`value` pour chaque tirage). */
function withRandom(value, body) {
  const random = Math.random
  Math.random = () => value
  try {
    return body()
  } finally {
    Math.random = random
  }
}

/**
 * Une campagne sur la troisième carte (pas de portail de campement permanent), étage sans règle spéciale,
 * avec un couloir dégagé : `lane[0..n]`, des cases libres alignées. `classes` : la classe de chaque joueur.
 * Il ne reste sur la carte qu'un ennemi ordinaire (`foe`), posé loin, et les boss.
 */
function field(classes = ['warrior'], { mapIndex = 2, length = 9 } = {}) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: classes[0], difficulty: 'normal' })
  for (const [index, classId] of classes.slice(1).entries()) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][index], classId })
  const mapId = data.MAP_ORDER[mapIndex]
  for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  const state = plainFloor(run.world.maps[mapId])
  state.traps = []
  const foe = state.enemies.find((enemy) => !enemy.isBoss)
  state.enemies = state.enemies.filter((enemy) => enemy === foe || enemy.isBoss)
  const map = data.MAPS[mapId]
  // on taille le couloir dans la carte : deux rangées de sol (la seconde pour un portail, un voisin). Ce qui s'y trouvait
  // est retiré (PNJ, coffres, ressources) ; les boss sont repoussés à l'autre bout.
  const pinned = [state.exit, state.secretPortal, state.backPortal, state.campPortal, state.start].filter(Boolean)
  const x0 = 2
  const inArea = (entry, y) => entry.x >= x0 - 1 && entry.x <= x0 + length && entry.y >= y - 1 && entry.y <= y + 2
  const y0 = Array.from({ length: map.height - 5 }, (_, n) => n + 2).find((y) => !pinned.some((entry) => inArea(entry, y)))
  assert.ok(y0 !== undefined && x0 + length + 1 < map.width, 'la place de tailler un couloir sur la carte')
  for (const row of [y0, y0 + 1]) state.tiles[row] = state.tiles[row].slice(0, x0) + '.'.repeat(length) + state.tiles[row].slice(x0 + length)
  for (const key of ['npcs', 'chests', 'resources']) state[key] = (state[key] ?? []).filter((entry) => !inArea(entry, y0))
  const lane = Array.from({ length }, (_, n) => ({ x: x0 + n, y: y0 }))
  const farRow = y0 > map.height / 2 ? 1 : map.height - 2
  state.enemies.filter((enemy) => enemy !== foe).forEach((enemy, index) => {
    const spot = { x: map.width - 2 - index * 2, y: farRow }
    state.tiles[spot.y] = state.tiles[spot.y].slice(0, spot.x) + '.' + state.tiles[spot.y].slice(spot.x + 1)
    Object.assign(enemy, spot)
  })
  run.playerOrder.forEach((pid, index) => { run.players[pid].position = { ...lane[index] } })
  // l'ennemi ordinaire attend au bout du couloir
  foe.x = lane[length - 1].x
  foe.y = lane[length - 1].y
  for (const pid of run.playerOrder) engine.syncVitals(run, pid, true)
  return { run, mapId, state, lane, foe, me: run.players.p1, bo: run.players.p2, cy: run.players.p3 }
}

const place = (player, cell) => { player.position = { x: cell.x, y: cell.y } }

/** Fait passer `ms` millisecondes par petits tics, comme celui qui héberge ; rend les événements. */
function advance(engine, run, ms, slice = 50) {
  const events = []
  for (let left = ms; left > 0; left -= slice) events.push(...engine.tickWorld(run, Math.min(slice, left)))
  return events
}
const moveTo = (engine, run, pid, cell) => engine.attemptMove(run, pid, cell.x - run.players[pid].position.x, cell.y - run.players[pid].position.y)

/** Le combat de `pid` se termine par une victoire : l'ennemi tombe sous son prochain coup. */
function win(engine, run, pid = 'p1') {
  for (let guard = 0; guard < 40 && engine.combatOf(run, pid); guard += 1) {
    const battle = engine.combatOf(run, pid)
    if (battle.actor === 'summon') {
      engine.runSummonTurn(run, battle.participants[0])
      continue
    }
    if (battle.actor === 'enemy') {
      battle.enemyStats = { ...battle.enemyStats, attack: 1 }
      engine.runEnemyTurn(run, battle.participants[0])
      continue
    }
    const hand = battle.turnOf ?? battle.participants[0]
    battle.enemyHp = 1
    battle.enemyEffects = []
    if (battle.participants[0] === hand) battle.playerAp = 6
    if (!engine.playerNormalAttack(run, hand)?.ok) engine.endPlayerTurn(run, hand)
  }
  for (const id of run.playerOrder) {
    run.players[id].pendingLootModal = null
    run.players[id].levelUpModal = null
  }
}

test('un sort de terrain par classe, avec son icône ; les compagnons ont leur image', () => {
  const { data } = game
  assert.deepEqual(Object.keys(data.FIELD_SKILLS).sort(), [...CLASSES].sort())
  const kinds = Object.fromEntries(CLASSES.map((classId) => [classId, data.FIELD_SKILLS[classId].kind]))
  assert.deepEqual(kinds, { warrior: 'shield', assassin: 'stealth', archer: 'sleep', mage: 'portal', druid: 'summon', necromancer: 'summon', bard: 'anthem', healer: 'revive' })
  const ids = new Set()
  for (const classId of CLASSES) {
    const skill = data.FIELD_SKILLS[classId]
    assert.equal(skill.classId, classId)
    assert.ok(skill.name.length > 3 && !ids.has(skill.id), skill.id)
    ids.add(skill.id)
    const file = `.${skill.icon}`
    assert.ok(existsSync(file), `l’icône ${skill.icon} existe`)
    const bytes = readFileSync(file)
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [48, 48], `${skill.icon} : 48 × 48`)
  }
  assert.deepEqual([data.FIELD_SKILLS.necromancer.summon, data.FIELD_SKILLS.druid.summon], ['skeleton', 'treant'])
  for (const summon of Object.values(data.SUMMONS)) {
    assert.ok(existsSync(`.${summon.sprite}`), `l’image ${summon.sprite} existe`)
    const bytes = readFileSync(`.${summon.sprite}`)
    assert.equal(bytes.readUInt32BE(16), bytes.readUInt32BE(20) * summon.frames, `${summon.id} : ${summon.frames} images carrées`)
    assert.ok(summon.hp > 0 && summon.attack > 0 && summon.guard > 0 && summon.guard < 1)
  }
  // le squelette frappe plus fort, le tréant tient et protège mieux
  assert.ok(data.SUMMONS.skeleton.attack > data.SUMMONS.treant.attack)
  assert.ok(data.SUMMONS.treant.hp > data.SUMMONS.skeleton.hp && data.SUMMONS.treant.guard > data.SUMMONS.skeleton.guard)
  const rules = data.FIELD_RULES
  assert.deepEqual([rules.sleepRange, rules.sleepMs], [4, 15000], 'la flèche : quatre cases, quinze secondes')
  assert.ok(rules.stealthSteps >= 8 && rules.shieldSelf > rules.shieldAlly && rules.allyRange >= 2)
})

test('le sort se lance hors combat, puis se recharge : après un combat, au campement, en gagnant un niveau', async () => {
  const { engine } = game
  const net = await game.load('/src/net/coop.js')
  assert.ok(net.GUEST_ACTIONS.has('useFieldSkill'), 'un invité peut lancer le sien')

  const { run, me, lane, foe } = field(['warrior'])
  assert.deepEqual(engine.fieldSkillOf(run, 'p1').id, 'field_shield')
  assert.deepEqual({ ...engine.fieldSkillState(run, 'p1'), skill: null }, { skill: null, ready: true, spent: false, reason: null })
  const cast = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([cast.ok, cast.kind], [true, 'shield'])
  assert.equal(me.fieldSpent, true)
  const again = engine.useFieldSkill(run, 'p1')
  assert.equal(again.ok, false)
  assert.match(again.reason, /recharge/)
  assert.deepEqual([engine.fieldSkillState(run, 'p1').ready, engine.fieldSkillState(run, 'p1').spent], [false, true])
  // la partie enregistrée garde l'état
  assert.equal(saved(run).players.p1.fieldSpent, true)

  // … après un combat (gagné)
  place(me, lane[7])
  engine.startCombat(run, 'p1', foe)
  assert.ok(engine.combatOf(run, 'p1'))
  delete me.fieldSpent
  assert.match(engine.useFieldSkill(run, 'p1').reason, /plein combat/, 'pas en plein combat, même prêt')
  assert.equal(me.fieldSpent, undefined)
  win(engine, run)
  assert.equal(engine.combatOf(run, 'p1'), null)
  assert.equal(me.fieldSpent, undefined, 'rechargé après le combat')

  // … après un combat qu'on fuit, aussi
  const second = field(['warrior'])
  assert.equal(engine.useFieldSkill(second.run, 'p1').ok, true)
  place(second.me, second.lane[7])
  engine.startCombat(second.run, 'p1', second.foe)
  withRandom(0, () => {
    for (let guard = 0; guard < 30 && engine.combatOf(second.run, 'p1'); guard += 1) {
      const battle = engine.combatOf(second.run, 'p1')
      if (battle.actor === 'enemy') { battle.enemyStats = { ...battle.enemyStats, attack: 1 }; engine.runEnemyTurn(second.run, 'p1') } else engine.fleeCombat(second.run, 'p1')
    }
  })
  assert.equal(engine.combatOf(second.run, 'p1'), null, 'la fuite a réussi')
  assert.equal(second.me.fieldSpent, undefined, 'rechargé après la fuite')

  // … à l'arrivée au campement
  const third = field(['warrior'])
  assert.equal(engine.useFieldSkill(third.run, 'p1').ok, true)
  assert.equal(engine.enterHub(third.run, 'p1', third.mapId).ok, true)
  assert.equal(third.me.fieldSpent, undefined)
  assert.match(engine.useFieldSkill(third.run, 'p1').reason, /campement/, 'mais il ne se lance pas au campement')
  engine.startNextLevel(third.run, 'p1')

  // … en gagnant un niveau
  const fourth = field(['bard'])
  assert.equal(engine.useFieldSkill(fourth.run, 'p1').ok, true)
  const level = fourth.me.level
  engine.claimChallengeReward(fourth.run, 'p1', 0, fourth.me.nextXp - fourth.me.xp)
  assert.equal(fourth.me.level, level + 1)
  assert.equal(fourth.me.fieldSpent, undefined)

  // à terre, on ne lance rien
  const fifth = field(['warrior', 'mage'])
  fifth.me.dead = true
  assert.match(engine.useFieldSkill(fifth.run, 'p1').reason, /terre/)
  for (const each of [run, second.run, third.run, fourth.run]) assert.deepEqual(campaignProblems(engine, each), [])
})

test('guerrier — Rempart : un bouclier en plus de la vie pour le prochain combat, pour lui et ses alliés proches, jamais cumulé', () => {
  const { engine, data } = game
  const rules = data.FIELD_RULES
  const { run, me, bo, cy, lane, foe } = field(['warrior', 'mage', 'warrior'])
  // Bo est proche (à la limite), Cy est trop loin
  place(bo, lane[rules.allyRange])
  place(cy, lane[rules.allyRange + 2])
  const maxHp = engine.derivedStats(run, 'p1').maxHp
  const cast = engine.useFieldSkill(run, 'p1')
  assert.deepEqual(cast.allies, ['p2'])
  assert.equal(me.fieldBuffs.shield, Math.round(maxHp * rules.shieldSelf))
  assert.equal(bo.fieldBuffs.shield, Math.round(maxHp * rules.shieldAlly))
  assert.equal(cy.fieldBuffs?.shield, undefined, 'trop loin : rien')
  // un second guerrier lance le sien à côté : rien ne s'additionne, le plus fort reste
  place(cy, lane[1])
  const before = { me: me.fieldBuffs.shield, bo: bo.fieldBuffs.shield }
  const other = engine.useFieldSkill(run, 'p3')
  assert.deepEqual([...other.allies].sort(), ['p1', 'p2'])
  const cyMax = engine.derivedStats(run, 'p3').maxHp
  assert.equal(me.fieldBuffs.shield, Math.max(before.me, Math.round(cyMax * rules.shieldAlly)), 'pas de somme')
  assert.equal(bo.fieldBuffs.shield, Math.max(before.bo, Math.round(cyMax * rules.shieldAlly)))
  assert.equal(cy.fieldBuffs.shield, Math.round(cyMax * rules.shieldSelf))

  // le bouclier entre dans le prochain combat, et encaisse avant la vie
  place(me, lane[7])
  const shield = me.fieldBuffs.shield
  engine.startCombat(run, 'p1', foe)
  const battle = engine.combatOf(run, 'p1')
  const effect = battle.playerEffects.find((entry) => entry.type === 'shield')
  assert.equal(effect.value, shield)
  assert.deepEqual(me.fieldBuffs, {}, 'consommé à l’entrée en combat')
  const hp = me.hp
  battle.actor = 'enemy'
  battle.enemyAp = 2
  battle.enemyStats = { ...battle.enemyStats, attack: 12, critChance: 0 }
  withRandom(0.99, () => engine.runEnemyTurn(run, 'p1'))
  assert.equal(me.hp, hp, 'la vie n’a pas bougé')
  const left = engine.combatOf(run, 'p1').playerEffects.find((entry) => entry.type === 'shield')
  assert.ok(!left || left.value < shield, 'le bouclier a encaissé')
  // il tient tout le combat (pas deux tours)
  for (let n = 0; n < 4; n += 1) {
    if (engine.combatOf(run, 'p1').actor === 'player') engine.endPlayerTurn(run, 'p1')
    else { engine.combatOf(run, 'p1').enemyStats.attack = 0; engine.runEnemyTurn(run, 'p1') }
  }
  // l'allié qui rejoint le combat y entre avec le sien
  place(bo, { x: foe.x, y: foe.y })
  const boShield = bo.fieldBuffs.shield
  place(bo, lane[6])
  engine.attemptMove(run, 'p2', 1, 0)
  const joined = engine.combatOf(run, 'p2')
  assert.equal(joined, engine.combatOf(run, 'p1'), 'Bo a rejoint le combat')
  const boEffects = joined.participants[0] === 'p2' ? joined.playerEffects : joined.allies.p2.playerEffects
  assert.equal(boEffects.find((entry) => entry.type === 'shield').value, boShield)
  assert.deepEqual(bo.fieldBuffs, {})
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
})

test('barde — Hymne de marche : rapidité et mana pour le prochain combat, alliés proches compris', () => {
  const { engine, data } = game
  const rules = data.FIELD_RULES
  const { run, me, bo, lane, foe } = field(['bard', 'archer'])
  place(bo, lane[2])
  const cast = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([cast.kind, cast.allies], ['anthem', ['p2']])
  const anthem = { speed: rules.anthemSpeed, mana: rules.anthemMana }
  assert.deepEqual([me.fieldBuffs.anthem, bo.fieldBuffs.anthem], [anthem, anthem])
  // relancé plus tard, il ne s'ajoute pas
  delete me.fieldSpent
  engine.useFieldSkill(run, 'p1')
  assert.deepEqual(bo.fieldBuffs.anthem, anthem)

  place(me, lane[7])
  engine.startCombat(run, 'p1', foe)
  const battle = engine.combatOf(run, 'p1')
  const stat = (name) => battle.playerEffects.filter((entry) => entry.type === 'buff' && entry.stat === name).map((entry) => entry.value)
  assert.deepEqual([stat('speed'), stat('manaRegen')], [[rules.anthemSpeed], [rules.anthemMana]])
  assert.deepEqual(me.fieldBuffs, {})
  // le mana remonte plus vite à la fin de son tour
  battle.actor = 'player'
  me.mana = 0
  const flat = engine.derivedStats(run, 'p1').manaRegenFlat
  withRandom(0.99, () => engine.endPlayerTurn(run, 'p1'))
  assert.equal(me.mana, 2 + flat + rules.anthemMana)

  // la rapidité pèse sur l'initiative : avec un hymne très vif il commence toujours, très lent jamais
  for (const [speed, actor] of [[100, 'player'], [-100, 'enemy']]) {
    for (const roll of [0, 0.99]) {
      const again = field(['bard'])
      again.me.fieldBuffs = { anthem: { speed, mana: 0 } }
      place(again.me, again.lane[7])
      withRandom(roll, () => engine.startCombat(again.run, 'p1', again.foe))
      assert.equal(engine.combatOf(again.run, 'p1').actor, actor, `hymne ${speed}`)
    }
  }
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
})

test('assassin — Furtivité : quelques pas sans être vu ; attaquer ainsi donne l’initiative et un premier coup critique', () => {
  const { engine, data } = game
  const rules = data.FIELD_RULES
  const { run, me, lane, foe, mapId } = field(['assassin'])
  // témoin : sans furtivité, passer contre l'ennemi engage le combat
  const plain = field(['assassin'])
  place(plain.me, plain.lane[6])
  assert.equal(moveTo(engine, plain.run, 'p1', plain.lane[7]).combat, true)

  assert.equal(engine.useFieldSkill(run, 'p1').ok, true)
  assert.deepEqual(me.stealth, { steps: rules.stealthSteps })
  assert.match(engine.fieldSkillState(run, 'p1').reason, /recharge/)
  // chaque pas en retire un ; contre l'ennemi, rien ne se passe
  place(me, lane[5])
  assert.deepEqual(moveTo(engine, run, 'p1', lane[6]), { ok: true, trapEvent: null, burnEvent: null })
  const beside = moveTo(engine, run, 'p1', lane[7])
  assert.equal(beside.combat, undefined, 'il ne le remarque pas')
  assert.equal(engine.combatOf(run, 'p1'), null)
  assert.equal(me.stealth.steps, rules.stealthSteps - 2)
  // l'ennemi qui arrive à côté de lui ne l'engage pas non plus
  engine.tickWorld(run, 16)
  run.clock.maps[mapId].steps.push({ enemyId: foe.id, at: 0 })
  run.clock.maps[mapId].enemyMoveAt = Infinity
  engine.tickWorld(run, 16)
  assert.equal(engine.combatOf(run, 'p1'), null, 'pas d’embuscade sur un furtif')

  // il marche sur l'ennemi : le combat s'ouvre, à lui de jouer, et son premier coup est critique
  // (un hymne à l'envers le rendrait plus lent que n'importe qui : sans la surprise, l'ennemi commencerait)
  me.fieldBuffs = { anthem: { speed: -100, mana: 0 } }
  withRandom(0.99, () => moveTo(engine, run, 'p1', lane[8]))
  const battle = engine.combatOf(run, 'p1')
  assert.ok(battle, 'le combat est engagé')
  assert.equal(battle.actor, 'player', 'même bien plus lent que lui')
  assert.equal(me.stealth, undefined, 'il n’est plus furtif')
  assert.ok(battle.playerEffects.some((entry) => entry.stat === 'surprise'))
  battle.enemyEffects = []
  battle.enemyStats = { ...battle.enemyStats, dodgeChance: 0, parryChance: 0 }
  battle.enemyHp = battle.enemyStats.maxHp = 100000
  // (tirage au plus haut : sans la surprise, aucun critique possible)
  withRandom(0.99, () => assert.equal(engine.playerNormalAttack(run, 'p1').ok, true))
  const first = 100000 - battle.enemyHp
  assert.match(me.eventLog[0], /Critique/)
  assert.ok(!battle.playerEffects.some((entry) => entry.stat === 'surprise'), 'la surprise ne sert qu’une fois')
  battle.playerAp = 6
  const hpBefore = battle.enemyHp
  withRandom(0.99, () => assert.equal(engine.playerNormalAttack(run, 'p1').ok, true))
  assert.doesNotMatch(me.eventLog[0], /Critique/)
  assert.ok(first > hpBefore - battle.enemyHp, `le premier coup (${first}) dépasse le second (${hpBefore - battle.enemyHp})`)

  // au bout de ses pas, il redevient visible
  const walker = field(['assassin'])
  engine.useFieldSkill(walker.run, 'p1')
  for (let n = 0; n < rules.stealthSteps; n += 1) {
    assert.ok(walker.me.stealth, `encore furtif au pas ${n + 1}`)
    moveTo(engine, walker.run, 'p1', walker.lane[n % 2 === 0 ? 1 : 0])
  }
  assert.equal(walker.me.stealth, undefined)
  // et le coup de la surprise vaut aussi avec une compétence
  const caster = field(['assassin'])
  engine.useFieldSkill(caster.run, 'p1')
  place(caster.me, caster.lane[7])
  moveTo(engine, caster.run, 'p1', caster.lane[8])
  const duel = engine.combatOf(caster.run, 'p1')
  duel.enemyStats = { ...duel.enemyStats, dodgeChance: 0, parryChance: 0 }
  duel.enemyHp = duel.enemyStats.maxHp = 100000
  caster.me.mana = 999
  duel.playerAp = 6
  const skill = engine.derivedStats(caster.run, 'p1') && game.data.CLASS_BY_ID.assassin.skills.find((entry) => entry.effect === 'damage')
  withRandom(0.99, () => assert.equal(engine.playerUseSkill(caster.run, 'p1', skill.id).ok, true))
  assert.ok(!duel.playerEffects.some((entry) => entry.stat === 'surprise'), 'consommée par la compétence')
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
})

test('archer — Flèche soporifique : à quatre cases, l’ennemi dort quinze secondes et ne remarque personne', () => {
  const { engine, data } = game
  const rules = data.FIELD_RULES
  const { run, me, lane, foe, state, mapId } = field(['archer'])
  // hors de portée (cinq cases) : rien ne part, le sort reste prêt
  place(me, lane[8 - rules.sleepRange - 1])
  const far = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([far.ok, me.fieldSpent], [false, undefined])
  assert.match(far.reason, /portée/)
  // à quatre cases : il s'endort
  place(me, lane[8 - rules.sleepRange])
  const shot = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([shot.ok, shot.kind, shot.target], [true, 'sleep', foe.id])
  assert.deepEqual([shot.from, shot.to], [{ ...me.position }, { x: foe.x, y: foe.y }])
  assert.deepEqual([foe.asleep, foe.lulled], [true, true])
  // on passe contre lui sans le réveiller
  place(me, lane[6])
  assert.equal(moveTo(engine, run, 'p1', lane[7]).combat, undefined)
  assert.equal(engine.combatOf(run, 'p1'), null)
  // il ne bouge pas, et se réveille au bout de quinze secondes
  const at = { x: foe.x, y: foe.y }
  let elapsed = 0
  for (; elapsed < rules.sleepMs - 500; elapsed += 250) engine.tickWorld(run, 250)
  assert.deepEqual([foe.asleep, foe.lulled, foe.x, foe.y], [true, true, at.x, at.y], 'il dort encore, sans bouger')
  place(me, lane[0])
  for (; elapsed < rules.sleepMs + 500; elapsed += 250) engine.tickWorld(run, 250)
  assert.deepEqual([foe.asleep, foe.lulled], [false, undefined], 'réveillé')

  // marcher sur un ennemi endormi par la flèche : on le prend par surprise
  const hunt = field(['archer'])
  place(hunt.me, hunt.lane[5])
  engine.useFieldSkill(hunt.run, 'p1')
  place(hunt.me, hunt.lane[7])
  withRandom(0.99, () => moveTo(engine, hunt.run, 'p1', hunt.lane[8]))
  const battle = engine.combatOf(hunt.run, 'p1')
  assert.equal(battle.actor, 'player')
  assert.ok(battle.enemyEffects.some((entry) => entry.stat === 'sleep'), 'il perd son premier tour')
  assert.deepEqual([hunt.foe.asleep, hunt.foe.lulled], [false, undefined])

  // un boss ne s'endort pas ; le plus proche est visé ; une partie rechargée reprend le sommeil pour sa durée entière
  const boss = state.enemies.find((enemy) => enemy.isBoss)
  const guarded = field(['archer'])
  const keeper = guarded.state.enemies.find((enemy) => enemy.isBoss)
  guarded.foe.alive = false
  keeper.x = guarded.lane[3].x
  keeper.y = guarded.lane[3].y
  place(guarded.me, guarded.lane[1])
  assert.equal(engine.useFieldSkill(guarded.run, 'p1').ok, false)
  assert.ok(boss)
  const twin = field(['archer'])
  const near = { ...twin.foe, id: 'essai_proche', x: twin.lane[3].x, y: twin.lane[3].y }
  twin.state.enemies.push(near)
  twin.foe.x = twin.lane[5].x
  place(twin.me, twin.lane[1])
  assert.equal(engine.useFieldSkill(twin.run, 'p1').target, 'essai_proche')
  const reloaded = saved(twin.run)
  const sleeper = reloaded.world.maps[twin.mapId].enemies.find((enemy) => enemy.id === 'essai_proche')
  assert.equal(sleeper.lulled, true)
  delete reloaded.clock
  for (let time = 0; time < rules.sleepMs - 500; time += 250) engine.tickWorld(reloaded, 250)
  assert.equal(sleeper.lulled, true)
  for (let time = 0; time < 1500; time += 250) engine.tickWorld(reloaded, 250)
  assert.equal(sleeper.lulled, undefined)
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
  assert.ok(mapId)
})

test('nécromancien et druide — un compagnon, un seul à la fois, qui joue son propre tour après celui de son maître', () => {
  const { engine, data } = game
  for (const [classId, kind] of [['necromancer', 'skeleton'], ['druid', 'treant']]) {
    const model = data.SUMMONS[kind]
    const { run, me, lane, foe, mapId } = field([classId])
    const stats = engine.derivedStats(run, 'p1')
    assert.equal(engine.useFieldSkill(run, 'p1').ok, true)
    const summon = me.summon
    assert.deepEqual([summon.kind, summon.name], [kind, model.name])
    assert.deepEqual([summon.maxHp, summon.hp, summon.attack], [Math.round(stats.maxHp * model.hp), Math.round(stats.maxHp * model.hp), Math.round(stats.attack * model.attack)])
    assert.equal(summon.guard, model.guard)
    // pas deux compagnons : même rechargé, le sort attend que le premier tombe
    delete me.fieldSpent
    const second = engine.useFieldSkill(run, 'p1')
    assert.equal(second.ok, false)
    assert.match(second.reason, /encore à tes côtés/)
    assert.equal(me.summon, summon)
    assert.equal(saved(run).players.p1.summon.kind, kind, 'il est enregistré avec la partie')

    // en combat, il ne frappe pas avec son maître : il a son propre tour, juste après
    place(me, lane[7])
    engine.startCombat(run, 'p1', foe)
    const battle = engine.combatOf(run, 'p1')
    battle.actor = 'player'
    battle.playerAp = 6
    battle.enemyEffects = []
    // (un ennemi inoffensif, sans esquive ni armure, trop rapide pour laisser un tour bonus au joueur)
    battle.enemyStats = { ...battle.enemyStats, dodgeChance: 0, parryChance: 0, defense: 0, attack: 0, speed: 99 }
    battle.enemyHp = battle.enemyStats.maxHp = 100000
    const enemyPlays = () => {
      for (let guard = 0; guard < 6 && engine.combatOf(run, 'p1')?.actor === 'enemy'; guard += 1) withRandom(0.99, () => engine.runEnemyTurn(run, 'p1'))
    }
    // (le maître rate son coup, désorienté : rien ne touche l'ennemi pendant son tour)
    battle.playerEffects.push({ id: 'essai', type: 'debuff', stat: 'nextAttackMissChance', value: 1, turns: 2 })
    withRandom(0.5, () => assert.equal(engine.playerNormalAttack(run, 'p1').ok, true))
    assert.equal(battle.enemyHp, 100000, 'le compagnon ne frappe pas pendant le tour de son maître')
    const turn = battle.turn
    engine.endPlayerTurn(run, 'p1')
    assert.deepEqual([battle.actor, battle.summonOf, battle.enemyHp, battle.turn], ['summon', 'p1', 100000, turn], 'la main passe au compagnon, pas encore à l’ennemi')
    // pendant ce tour, ni son maître ni l'ennemi n'agissent
    assert.equal(engine.playerNormalAttack(run, 'p1').ok, false)
    engine.endPlayerTurn(run, 'p1')
    engine.runEnemyTurn(run, 'p1')
    assert.deepEqual([battle.actor, battle.enemyHp, me.summon.strikes ?? 0], ['summon', 100000, 0])
    withRandom(0.5, () => engine.runSummonTurn(run, 'p1'))
    assert.equal(100000 - battle.enemyHp, summon.attack, 'son coup, à sa force (tirage médian)')
    assert.deepEqual([me.summon.strikes, me.summon.lastHit], [1, summon.attack], 'ses coups se comptent')
    assert.match(me.eventLog.slice(0, 3).join(' '), new RegExp(`${model.name} frappe`))
    assert.deepEqual([battle.actor, battle.summonOf, battle.summonActed, battle.turn], ['enemy', undefined, undefined, turn + 1], 'puis c’est à l’ennemi')
    engine.runSummonTurn(run, 'p1')
    assert.equal(me.summon.strikes, 1, 'un seul coup par tour')
    enemyPlays()
    assert.equal(battle.actor, 'player')

    // un tour bonus du maître (rapidité) : son compagnon attend que le tour soit vraiment fini
    battle.enemyStats = { ...battle.enemyStats, speed: -99 }
    withRandom(0, () => engine.endPlayerTurn(run, 'p1'))
    assert.deepEqual([battle.actor, battle.bonusTurnUsed, me.summon.strikes], ['player', true, 1], 'le maître rejoue')
    battle.enemyStats = { ...battle.enemyStats, speed: 99 }

    // l'horloge joue le tour du compagnon en deux temps : un instant pour le voir prendre la main, son coup, un instant, puis l'ennemi
    const timing = engine.WORLD_TIMING
    engine.tickWorld(run, 16)
    run.clock.maps[mapId].enemyMoveAt = Infinity
    advance(engine, run, timing.combatIntro + 200)
    assert.equal(battle.actor, 'player', 'en duel, le tour du joueur n’a pas de durée')
    const hp = battle.enemyHp
    // (le maître passe son tour sans rien faire : son compagnon joue quand même le sien)
    engine.endPlayerTurn(run, 'p1')
    assert.equal(battle.actor, 'summon')
    assert.deepEqual(advance(engine, run, timing.summonTurnDelay - 100), [])
    assert.deepEqual([battle.actor, battle.summonActed, battle.enemyHp], ['summon', undefined, hp], 'il n’a pas encore frappé')
    const struck = advance(engine, run, 200)
    assert.deepEqual(struck.map((event) => [event.type, event.pid, event.acted, event.over]), [['summonTurn', 'p1', true, false]])
    const dealt = hp - battle.enemyHp
    assert.ok(dealt >= Math.round(summon.attack * 0.9) && dealt <= Math.round(summon.attack * 1.1), `un coup à sa force (${dealt} pour ${summon.attack})`)
    assert.deepEqual([battle.actor, battle.summonActed, me.summon.strikes], ['summon', true, 2], 'il a frappé ; la main n’est pas encore passée')
    // une partie enregistrée à cet instant reprend le tour là où il en était : pas de second coup
    const reloaded = saved(run)
    delete reloaded.clock
    advance(engine, reloaded, timing.combatIntro + timing.summonTurnTail + 200)
    const resumed = engine.combatOf(reloaded, 'p1')
    assert.deepEqual([resumed.actor === 'summon', resumed.enemyHp, reloaded.players.p1.summon.strikes], [false, battle.enemyHp, 2])
    // … de même si on finit ce tour d'un trait
    const replayed = saved(run)
    engine.runSummonTurn(replayed, 'p1')
    assert.deepEqual([engine.combatOf(replayed, 'p1').actor, engine.combatOf(replayed, 'p1').enemyHp, replayed.players.p1.summon.strikes], ['enemy', battle.enemyHp, 2])
    assert.deepEqual(advance(engine, run, timing.summonTurnTail - 100), [])
    const passed = advance(engine, run, 200)
    assert.deepEqual(passed.map((event) => [event.type, event.pid, event.acted, event.over]), [['summonTurn', 'p1', false, false]])
    assert.deepEqual([battle.actor, battle.summonOf, battle.summonActed], ['enemy', undefined, undefined])
    enemyPlays()

    // … et il peut porter le coup de grâce : le combat se finit proprement
    battle.enemyHp = 1
    engine.endPlayerTurn(run, 'p1')
    assert.equal(battle.actor, 'summon')
    withRandom(0.5, () => engine.runSummonTurn(run, 'p1'))
    assert.equal(engine.combatOf(run, 'p1'), null)
    assert.equal(foe.alive, false, 'l’ennemi est bien tombé')
    assert.equal(me.fieldSpent, undefined)
    assert.ok(me.summon, 'le compagnon survit au combat')
    me.pendingLootModal = null
    me.levelUpModal = null

    // sans compagnon, rien ne change : la main passe droit à l'ennemi
    const alone = field(['warrior'])
    place(alone.me, alone.lane[7])
    engine.startCombat(alone.run, 'p1', alone.foe)
    const plain = engine.combatOf(alone.run, 'p1')
    plain.actor = 'player'
    plain.enemyStats = { ...plain.enemyStats, speed: 99 }
    engine.endPlayerTurn(alone.run, 'p1')
    assert.deepEqual([plain.actor, plain.summonOf], ['enemy', undefined])

    // quand l'ennemi vise son maître, il peut s'interposer (tirage favorable) : le maître ne perd rien
    const guard = field([classId])
    engine.useFieldSkill(guard.run, 'p1')
    place(guard.me, guard.lane[7])
    engine.startCombat(guard.run, 'p1', guard.foe)
    const duel = engine.combatOf(guard.run, 'p1')
    duel.actor = 'enemy'
    duel.enemyAp = 2
    duel.enemyCooldowns = Object.fromEntries(data.ENEMY_TEMPLATES[guard.foe.templateId].skills.map((skill) => [skill.id, 9]))
    duel.enemyStats = { ...duel.enemyStats, attack: 20 }
    const before = { hp: guard.me.hp, pet: guard.me.summon.hp }
    withRandom(0, () => engine.runEnemyTurn(guard.run, 'p1'))
    assert.equal(guard.me.hp, before.hp, 'le maître n’a rien pris')
    assert.ok(guard.me.summon.hp < before.pet, 'le compagnon a encaissé')
    assert.deepEqual([guard.me.summon.guards, guard.me.summon.lastTaken], [1, before.pet - guard.me.summon.hp], 'sa parade se compte')
    assert.match(guard.me.eventLog.join(' '), /s’interpose/)
    // (tirage défavorable : il ne s'interpose pas)
    const calm = engine.combatOf(guard.run, 'p1')
    calm.actor = 'enemy'
    calm.enemyAp = 2
    const pet = guard.me.summon.hp
    withRandom(0.99, () => engine.runEnemyTurn(guard.run, 'p1'))
    assert.equal(guard.me.summon.hp, pet)
    assert.ok(guard.me.hp < before.hp, 'le coup arrive au maître')
    // il tombe quand sa vie est épuisée : le sort peut alors le rappeler
    const last = engine.combatOf(guard.run, 'p1')
    guard.me.summon.hp = 1
    last.actor = 'enemy'
    last.enemyAp = 2
    engine.syncVitals(guard.run, 'p1', true)
    withRandom(0, () => engine.runEnemyTurn(guard.run, 'p1'))
    assert.equal(guard.me.summon, null)
    win(engine, guard.run)
    assert.equal(engine.useFieldSkill(guard.run, 'p1').ok, true, 'un nouveau compagnon')
    for (const each of [run, guard.run]) assert.deepEqual(campaignProblems(engine, saved(each)), [])
  }
})

test('à plusieurs — chaque compagnon joue son tour juste après son maître, même quand celui-ci perd le sien', () => {
  const { engine } = game
  const { run, me, bo, cy, lane, foe, state, mapId } = field(['necromancer', 'druid', 'warrior'])
  const timing = engine.WORLD_TIMING
  assert.equal(engine.useFieldSkill(run, 'p1').ok, true)
  assert.equal(engine.useFieldSkill(run, 'p2').ok, true)
  // deux ennemis : le second se joint à la mêlée quand un allié arrive
  const second = { ...foe, id: 'essai_second', x: lane[8].x, y: lane[8].y + 1 }
  state.enemies.push(second)
  place(me, lane[7])
  engine.startCombat(run, 'p1', foe)
  place(bo, lane[6])
  engine.attemptMove(run, 'p2', 1, 0)
  place(cy, lane[6])
  engine.attemptMove(run, 'p3', 1, 0)
  const combat = engine.combatOf(run, 'p1')
  assert.deepEqual([...combat.participants].sort(), ['p1', 'p2', 'p3'])
  assert.deepEqual(engine.combatFoes(combat).map((entry) => entry.enemyRefId).sort(), [foe.id, second.id].sort(), 'deux ennemis dans la mêlée')
  const pets = { p1: me.summon, p2: bo.summon }
  // (des ennemis inoffensifs, sans esquive ni armure, trop rapides pour laisser un tour bonus)
  const tame = () => {
    for (const entry of [combat, ...(combat.reinforcements ?? [])]) {
      entry.enemyStats = { ...entry.enemyStats, dodgeChance: 0, parryChance: 0, defense: 0, attack: 0, speed: 99, maxHp: 100000 }
      entry.enemyHp = 100000
      entry.enemyEffects = []
    }
  }
  const hpOf = (id) => engine.combatFoes(combat).find((entry) => entry.enemyRefId === id).enemyHp
  const effectsOf = (pid) => (combat.participants[0] === pid ? combat.playerEffects : combat.allies[pid].playerEffects)
  const enemyPhase = () => {
    tame()
    for (let guard = 0; guard < 6 && run.combats.includes(combat) && combat.actor === 'enemy'; guard += 1) withRandom(0.99, () => engine.runEnemyTurn(run, combat.participants[0]))
    tame()
  }
  /** Joue le tour de l'équipe en suivant la main : [['p1', 'joue'], ['p1', 'compagnon'], …]. `during(pid)` : pendant le tour du compagnon de `pid`. */
  const teamPhase = (during) => {
    const seen = []
    for (let guard = 0; guard < 12 && run.combats.includes(combat) && combat.actor !== 'enemy'; guard += 1) {
      if (combat.actor === 'summon') {
        const master = combat.summonOf
        seen.push([master, 'compagnon'])
        during?.(master)
        withRandom(0.5, () => engine.runSummonTurn(run, master))
        continue
      }
      const hand = combat.turnOf
      seen.push([hand, 'joue'])
      engine.endPlayerTurn(run, hand)
    }
    return seen
  }
  // un tour d'équipe neuf : la main va du plus rapide au plus lent
  tame()
  teamPhase()
  enemyPhase()
  assert.equal(combat.actor, 'player')
  const order = [...combat.order]
  assert.deepEqual([...order].sort(), ['p1', 'p2', 'p3'])
  const expected = (skipped) => order.flatMap((pid) => [...(pid === skipped ? [] : [[pid, 'joue']]), ...(pets[pid] ? [[pid, 'compagnon']] : [])])

  // 1. chacun joue, puis son compagnon : il frappe l'ennemi que vise son maître, et personne d'autre n'agit pendant ce temps
  assert.equal(engine.selectCombatTarget(run, 'p1', second.id).ok, true)
  assert.equal(engine.selectCombatTarget(run, 'p2', foe.id).ok, true)
  const targets = { p1: second.id, p2: foe.id }
  const round = teamPhase((master) => {
    const pet = pets[master]
    const before = { [foe.id]: hpOf(foe.id), [second.id]: hpOf(second.id), strikes: pet.strikes ?? 0 }
    for (const pid of ['p1', 'p2', 'p3']) {
      const refused = engine.playerNormalAttack(run, pid)
      assert.equal(refused.ok, false)
      assert.match(refused.reason, new RegExp(`${pet.name} joue`))
    }
    assert.deepEqual([hpOf(foe.id), hpOf(second.id), pet.strikes ?? 0], [before[foe.id], before[second.id], before.strikes])
    withRandom(0.5, () => engine.runSummonTurn(run, master))
    const other = targets[master] === foe.id ? second.id : foe.id
    assert.equal(before[targets[master]] - hpOf(targets[master]), pet.attack, `le compagnon de ${master} frappe la cible de son maître`)
    assert.equal(hpOf(other), before[other], 'pas l’autre ennemi')
    assert.equal(pet.strikes, before.strikes + 1)
    // le fil du combat le dit à part : c'est le compagnon qui agit, pas son maître
    const line = combat.feed.findLast((entry) => entry.side === 'summon')
    assert.deepEqual([line.kind, line.pid, line.label], ['attack', master, pet.name])
    assert.deepEqual(line.effects.map((effect) => [effect.on, effect.id, effect.delta]), [['foe', targets[master], -pet.attack]])
  })
  assert.deepEqual(round, expected(null))
  assert.equal(combat.actor, 'enemy', 'tous ont joué : aux ennemis')
  assert.equal(combat.summonOf, undefined)
  enemyPhase()

  // 2. un maître étourdi perd son tour — pas son compagnon
  const stunned = order.find((pid) => pets[pid])
  effectsOf(stunned).push({ id: 'essai', type: 'debuff', stat: 'stun', value: 1, turns: 2 })
  combat.actor = 'enemy'
  enemyPhase()
  const strikes = pets[stunned].strikes
  let aimed = null
  const dazed = teamPhase((master) => {
    if (master !== stunned) return
    // (son maître vise l'ennemi qui n'est pas au premier plan : le compagnon va le chercher)
    aimed = [foe.id, second.id].find((id) => id !== combat.enemyRefId)
    assert.equal(engine.selectCombatTarget(run, master, aimed).ok, true)
  })
  assert.deepEqual(dazed, expected(stunned))
  assert.equal(pets[stunned].strikes, strikes + 1)
  const blow = combat.feed.findLast((entry) => entry.side === 'summon' && entry.pid === stunned)
  assert.deepEqual(blow.effects.map((effect) => [effect.on, effect.id, effect.delta]), [['foe', aimed, -pets[stunned].attack]], 'la cible de son maître, pas l’ennemi du premier plan')
  enemyPhase()

  // 3. l'horloge : le temps d'un joueur écoulé, son compagnon joue (en deux temps), puis le suivant a tout son temps
  engine.tickWorld(run, 16)
  run.clock.maps[mapId].enemyMoveAt = Infinity
  advance(engine, run, timing.combatIntro + 200)
  // (on amène la main à un maître)
  for (let guard = 0; guard < 6 && !(combat.actor === 'player' && pets[combat.turnOf]); guard += 1) {
    if (combat.actor === 'summon') engine.runSummonTurn(run, combat.summonOf)
    else if (combat.actor === 'enemy') enemyPhase()
    else engine.endPlayerTurn(run, combat.turnOf)
  }
  const master = combat.turnOf
  const next = order[(order.indexOf(master) + 1) % order.length]
  // (le chrono du joueur part au premier tic où la main est à lui)
  const late = advance(engine, run, timing.playerTurn + 500, 250)
  assert.deepEqual(late.map((event) => [event.type, event.pid]), [['teamPhaseOver', master]])
  assert.deepEqual([combat.actor, combat.summonOf, combat.phaseLeft], ['summon', master, undefined], 'temps écoulé : au compagnon')
  const mark = pets[master].strikes
  const beats = advance(engine, run, timing.summonTurnDelay + timing.summonTurnTail + 200)
  assert.deepEqual(beats.map((event) => [event.type, event.pid, event.acted]), [['summonTurn', master, true], ['summonTurn', master, false]])
  assert.equal(pets[master].strikes, mark + 1)
  if (order.indexOf(master) < order.length - 1) {
    assert.deepEqual([combat.actor, combat.turnOf], ['player', next])
    assert.ok(engine.teamPhaseRemaining(run, next) > timing.playerTurn - 1000, 'le suivant a tout son temps')
  } else {
    assert.equal(combat.actor, 'enemy')
  }

  // un allié qui arrive pendant le tour d'un compagnon joue au tour suivant ; le maître, lui, a bien déjà joué
  const joined = field(['necromancer', 'warrior'])
  engine.useFieldSkill(joined.run, 'p1')
  place(joined.me, joined.lane[7])
  engine.startCombat(joined.run, 'p1', joined.foe)
  const duel = engine.combatOf(joined.run, 'p1')
  duel.actor = 'player'
  duel.enemyStats = { ...duel.enemyStats, dodgeChance: 0, parryChance: 0, attack: 0, speed: 99, maxHp: 100000 }
  duel.enemyHp = 100000
  engine.endPlayerTurn(joined.run, 'p1')
  assert.equal(duel.actor, 'summon')
  place(joined.bo, joined.lane[6])
  engine.attemptMove(joined.run, 'p2', 1, 0)
  assert.equal(engine.combatOf(joined.run, 'p2'), duel, 'Bo a rejoint le combat pendant le tour du squelette')
  assert.deepEqual([duel.actor, duel.summonOf, duel.party.p2.ready, duel.party.p2.late], ['summon', 'p1', true, true])
  withRandom(0.5, () => engine.runSummonTurn(joined.run, 'p1'))
  assert.equal(joined.me.summon.strikes, 1)
  assert.deepEqual([duel.actor, duel.turnOf, duel.party.p1.ready], ['enemy', undefined, true], 'ni Bo ni le maître ne rejouent ce tour-ci : aux ennemis')
  withRandom(0.99, () => engine.runEnemyTurn(joined.run, duel.participants[0]))
  assert.deepEqual([duel.actor, [...duel.order].sort()], ['player', ['p1', 'p2']], 'au tour suivant, les deux jouent')

  // 4. un compagnon tombé ne joue plus ; celui qui reste peut porter le dernier coup, et le combat se ferme pour tous
  for (let guard = 0; guard < 8 && combat.actor !== 'enemy'; guard += 1) {
    if (combat.actor === 'summon') engine.runSummonTurn(run, combat.summonOf)
    else engine.endPlayerTurn(run, combat.turnOf)
  }
  enemyPhase()
  me.summon = null
  delete pets.p1
  assert.deepEqual(teamPhase(), expected(null))
  enemyPhase()
  // (plus qu'un ennemi, à un point de vie, visé par le maître qui reste)
  delete combat.reinforcements
  combat.enemyHp = 1
  for (const pid of combat.participants) combat.party[pid].target = combat.enemyRefId
  const last = teamPhase()
  assert.deepEqual(last.at(-1), ['p2', 'compagnon'], 'le tréant porte le dernier coup')
  for (const pid of ['p1', 'p2', 'p3']) assert.equal(engine.combatOf(run, pid), null)
  assert.ok(bo.summon, 'il survit au combat')
  for (const id of run.playerOrder) {
    run.players[id].pendingLootModal = null
    run.players[id].levelUpModal = null
  }
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
})

test('guérisseur — Résurrection : relève un allié tombé ; personne à relever, une seconde vie pour le prochain combat', () => {
  const { engine, data } = game
  const { run, me, bo, lane, foe } = field(['healer', 'warrior'])
  // un allié tombé sur la carte : il se relève, en pleine forme
  bo.dead = true
  bo.hp = 0
  bo.mana = 0
  place(bo, lane[6])
  const cast = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([cast.ok, cast.kind, cast.target], [true, 'revive', 'p2'])
  const boStats = engine.derivedStats(run, 'p2')
  assert.deepEqual([bo.dead, bo.hp, bo.mana], [false, boStats.maxHp, boStats.maxMana])
  assert.equal(me.fieldBuffs?.ward, undefined)
  assert.equal(me.mana, engine.derivedStats(run, 'p1').maxMana, 'sans mana ni pierre')

  // personne à relever : la seconde vie se pose sur lui, une seule
  delete me.fieldSpent
  const ward = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([ward.ok, ward.ward], [true, true])
  assert.equal(me.fieldBuffs.ward, true)
  delete me.fieldSpent
  assert.match(engine.useFieldSkill(run, 'p1').reason, /déjà prête/)

  // seul : il tombe au combat suivant, et se relève sur place — le combat continue
  const solo = field(['healer'])
  assert.equal(engine.useFieldSkill(solo.run, 'p1').ward, true)
  place(solo.me, solo.lane[7])
  engine.startCombat(solo.run, 'p1', solo.foe)
  const battle = engine.combatOf(solo.run, 'p1')
  assert.equal(solo.me.fieldBuffs.ward, true, 'elle tient pendant le combat')
  const fall = (target, fight) => {
    fight.actor = 'enemy'
    fight.enemyAp = 4
    fight.playerEffects = []
    fight.enemyStats = { ...fight.enemyStats, attack: 99999 }
    withRandom(0.5, () => engine.runEnemyTurn(target.run, fight.participants[0]))
  }
  const deaths = solo.me.deaths
  fall(solo, battle)
  assert.equal(engine.combatOf(solo.run, 'p1'), battle, 'le combat continue')
  assert.deepEqual([Boolean(solo.me.dead), solo.me.deaths], [false, deaths], 'il n’est pas mort')
  assert.equal(solo.me.hp, Math.floor(engine.derivedStats(solo.run, 'p1').maxHp * data.FIELD_RULES.wardHp))
  assert.equal(solo.me.fieldBuffs.ward, undefined, 'une seule fois')
  // la seconde fois, il tombe pour de bon
  fall(solo, battle)
  assert.equal(engine.combatOf(solo.run, 'p1'), null)

  // en groupe aussi ; et une seconde vie qui n'a pas servi s'éteint à la fin du combat
  place(me, lane[7])
  engine.startCombat(run, 'p1', foe)
  const duel = engine.combatOf(run, 'p1')
  fall({ run }, duel)
  assert.deepEqual([Boolean(me.dead), me.fieldBuffs.ward], [false, undefined])
  assert.equal(engine.combatOf(run, 'p1'), duel)
  const spare = field(['healer'])
  engine.useFieldSkill(spare.run, 'p1')
  place(spare.me, spare.lane[7])
  engine.startCombat(spare.run, 'p1', spare.foe)
  win(engine, spare.run)
  assert.equal(spare.me.fieldBuffs.ward, undefined)
  for (const each of [run, solo.run, spare.run]) assert.deepEqual(campaignProblems(engine, saved(each)), [])
})

test('mage — Portail du campement : on y va, on en revient au même endroit, et il se referme', () => {
  const { engine, data } = game
  const { run, me, bo, lane, state, mapId } = field(['mage', 'warrior'])
  place(bo, lane[4])
  const cast = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([cast.ok, cast.kind], [true, 'portal'])
  const gate = state.campPortal
  assert.deepEqual([gate.mage, gate.away, Math.abs(gate.x - me.position.x) + Math.abs(gate.y - me.position.y)], ['p1', [], 1], 'contre lui')
  assert.deepEqual(cast.at, { x: gate.x, y: gate.y })
  assert.match(engine.useFieldSkill(run, 'p1').reason, /recharge/)
  // le mage y entre : campement, avec retour sur cette carte
  const entered = moveTo(engine, run, 'p1', gate)
  assert.equal(entered.hub, true)
  assert.deepEqual([me.phase, me.hubReturnMapId, me.hubReturnAt], ['hub', mapId, { x: gate.x, y: gate.y }])
  assert.equal(me.fieldSpent, true, 'son propre voyage ne recharge pas le portail')
  assert.deepEqual(engine.nextLevelInfo(run, 'p1'), { mapId, name: data.MAPS[mapId].name, isReturn: true })
  // un allié le suit : son sort à lui se recharge au campement
  engine.useFieldSkill(run, 'p2')
  assert.equal(bo.fieldSpent, true)
  place(bo, { x: gate.x, y: gate.y })
  assert.equal(engine.usePortalAtPosition(run, 'p2').hub, true)
  assert.deepEqual([bo.phase, bo.fieldSpent, state.campPortal.away], ['hub', undefined, ['p1', 'p2']])
  // le mage revient : là où le portail s'ouvre, pas au départ de la carte — et le portail attend l'autre
  assert.equal(engine.startNextLevel(run, 'p1').mapId, mapId)
  assert.deepEqual([me.phase, me.position, me.hubReturnAt, me.hubReturnMapId], ['exploring', { x: gate.x, y: gate.y }, undefined, null])
  assert.notDeepEqual(me.position, state.start)
  assert.deepEqual(state.campPortal.away, ['p2'])
  engine.startNextLevel(run, 'p2')
  assert.deepEqual(bo.position, { x: gate.x, y: gate.y })
  assert.equal(state.campPortal, null, 'refermé au dernier retour')
  assert.equal(me.fieldSpent, true)

  // un seul portail par carte ; pas sur la première carte (elle a le sien), ni dans une zone secrète
  const twin = field(['mage', 'mage'])
  assert.equal(engine.useFieldSkill(twin.run, 'p1').ok, true)
  assert.match(engine.useFieldSkill(twin.run, 'p2').reason, /déjà ouvert/)
  assert.equal(twin.bo.fieldSpent, undefined)
  const first = engine.createRun({ name: 'Ana', classId: 'mage', difficulty: 'normal' })
  if (first.world.maps[first.players.p1.mapId]?.campPortal) assert.match(engine.useFieldSkill(first, 'p1').reason, /déjà ouvert/)
  const hidden = field(['mage'])
  const hall = engine.generateHellHall(hidden.run, 'p1')
  engine.navigateToMap(hidden.run, 'p1', hall)
  assert.match(engine.useFieldSkill(hidden.run, 'p1').reason, /ne s’ouvre pas ici/)
  for (const each of [run, twin.run]) assert.deepEqual(campaignProblems(engine, saved(each)), [])
})
