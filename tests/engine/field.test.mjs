/**
 * Les sorts de terrain : un par classe, lancé hors combat, sur la carte. Lancé, le sort attend un
 * combat, le campement ou un niveau. La télékinésie du mage, les invocations du nécromancien et du druide,
 * la résurrection du guérisseur, la furtivité de l'assassin, la flèche soporifique de l'archer, le
 * rempart du guerrier (pour le prochain combat) et l'hymne du barde (pour chaque combat tant qu'on reste sur la
 * carte), alliés proches compris, jamais cumulés.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { campaignProblems, plainFloor, saved, seeded, useGame, walkSteps } from './lib/harness.mjs'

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
function field(classes = ['warrior'], options = {}) {
  // (l'étage est tiré au hasard : si ses portails ne laissent pas la place du couloir, on en tire un autre)
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const lab = fieldOn(classes, options)
    if (lab) return lab
  }
  return assert.fail('la place de tailler un couloir sur la carte')
}

function fieldOn(classes, { mapIndex = 2, length = 9 } = {}) {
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
  assert.ok(x0 + length + 1 < map.width, 'un couloir plus court que la carte')
  if (y0 === undefined) return null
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
  assert.deepEqual(kinds, { warrior: 'shield', assassin: 'stealth', archer: 'sleep', mage: 'telekinesis', druid: 'summon', necromancer: 'summon', bard: 'anthem', healer: 'revive' })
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
  assert.deepEqual([rules.sleepRange, rules.sleepMs, rules.ambushWound], [5, 15000, 0.3], 'le tir d’embuscade : cinq cases, quinze secondes, 30 % de la vie')
  // furtivité : « le réduire à 6 pas plutot que 12 » (2026-12-10)
  assert.equal(rules.stealthSteps, 6)
  assert.ok(rules.shieldSelf > rules.shieldAlly && rules.allyRange >= 2)
})

test('chaque sort de terrain s’explique : une phrase pour choisir sa classe, une fiche complète avec les vrais chiffres', () => {
  const { data } = game
  const rules = data.FIELD_RULES
  const pct = (ratio) => `${Math.round(ratio * 100)} %`
  // (les chiffres de la règle que la fiche de chaque sort doit citer : ils ne peuvent pas diverger du moteur)
  const cited = {
    warrior: [pct(rules.shieldSelf), pct(rules.shieldAlly), `${rules.allyRange} cases`],
    bard: [`+${rules.anthemSpeed}`, `+${rules.anthemMana}`, `${rules.allyRange} cases`],
    assassin: [`${rules.stealthSteps} pas`],
    archer: [`${rules.sleepRange} cases`, `${rules.sleepMs / 1000} secondes`],
    healer: [pct(rules.wardHp)],
    necromancer: [pct(data.SUMMONS.skeleton.hp), pct(data.SUMMONS.skeleton.attack), pct(data.SUMMONS.skeleton.guard)],
    druid: [pct(data.SUMMONS.treant.hp), pct(data.SUMMONS.treant.attack), pct(data.SUMMONS.treant.guard)],
    mage: [`${rules.telekinesisRange} cases`, `${rules.telekinesisShove} cases`],
  }
  const summaries = new Set()
  for (const classId of CLASSES) {
    const skill = data.FIELD_SKILLS[classId]
    // la phrase de l'écran-titre : courte (elle tient en trois lignes sur un petit téléphone), finie, propre à la classe
    assert.ok(skill.summary.length >= 30 && skill.summary.length <= 70, `${classId} : résumé de ${skill.summary.length} caractères`)
    assert.match(skill.summary, /\.$/, `${classId} : le résumé finit par un point`)
    assert.ok(!summaries.has(skill.summary), `${classId} : un résumé à lui`)
    summaries.add(skill.summary)
    // la fiche : plus longue que le résumé, et elle cite les chiffres de la règle
    assert.ok(skill.text.length > skill.summary.length + 40, `${classId} : la fiche en dit plus que le résumé`)
    for (const number of cited[classId]) assert.ok(skill.text.includes(number), `${classId} : la fiche cite « ${number} » — ${skill.text}`)
    assert.ok(!/undefined|NaN|null/.test(`${skill.summary} ${skill.text}`), `${classId} : pas de trou dans le texte`)
  }
  assert.match(data.FIELD_RECHARGE_TEXT, /combat.*campement.*niveau/)
})

test('le sort se lance hors combat, puis se recharge : après un combat, au campement, en gagnant un niveau', async () => {
  const { engine, data } = game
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

  // … après une fuite, pour toutes les classes : le compagnon du druide et du nécromancien a fui avec
  // son maître, et le sort est prêt quand même (« ils ne reset pas si l'on a fui », 2026-12-10) — sauf
  // la furtivité de l'assassin, qu'une fuite ne recharge pas (2026-12-11, voir son test)
  for (const classId of CLASSES) {
    const lab = field([classId])
    lab.me.fieldSpent = true
    if (data.FIELD_SKILLS[classId].kind === 'summon') {
      lab.me.fieldSpent = false
      assert.equal(engine.useFieldSkill(lab.run, 'p1').ok, true)
    }
    place(lab.me, lab.lane[7])
    engine.startCombat(lab.run, 'p1', lab.foe)
    withRandom(0, () => {
      for (let guard = 0; guard < 30 && engine.combatOf(lab.run, 'p1'); guard += 1) {
        const battle = engine.combatOf(lab.run, 'p1')
        if (battle.actor === 'summon') engine.runSummonTurn(lab.run, 'p1')
        else if (battle.actor === 'enemy') { battle.enemyStats = { ...battle.enemyStats, attack: 1 }; engine.runEnemyTurn(lab.run, 'p1') } else engine.fleeCombat(lab.run, 'p1')
      }
    })
    assert.equal(engine.combatOf(lab.run, 'p1'), null, `${classId} : la fuite a réussi`)
    if (data.FIELD_SKILLS[classId].kind === 'summon') assert.ok(lab.me.summon, `${classId} : le compagnon a fui avec lui`)
    // (la télékinésie et la flèche attendent encore une cible à portée : seule compte la recharge)
    const after = engine.fieldSkillState(lab.run, 'p1')
    if (classId === 'assassin') {
      assert.equal(after.spent, true, 'assassin : la fuite ne recharge pas sa furtivité')
      continue
    }
    if (classId === 'healer') {
      // (une résurrection par étage, depuis le 2026-12-16 : voir son test)
      assert.equal(after.spent, true, 'guérisseur : un combat ne lui rend pas sa résurrection')
      continue
    }
    assert.equal(after.spent, false, `${classId} : rechargé après la fuite`)
    if (!['telekinesis', 'sleep'].includes(data.FIELD_SKILLS[classId].kind)) assert.equal(after.reason, null, `${classId} : le sort est prêt après la fuite (${after.reason})`)
  }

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

test('guerrier — Rempart : un bouclier en plus de la vie à chaque combat tant qu’on reste sur la carte, pour lui et ses alliés proches, jamais cumulé', () => {
  const { engine, data } = game
  const rules = data.FIELD_RULES
  const { run, me, bo, cy, lane, foe, mapId } = field(['warrior', 'mage', 'warrior'])
  // Bo est proche (à la limite), Cy est trop loin
  place(bo, lane[rules.allyRange])
  place(cy, lane[rules.allyRange + 2])
  const maxHp = engine.derivedStats(run, 'p1').maxHp
  const cast = engine.useFieldSkill(run, 'p1')
  assert.deepEqual(cast.allies, ['p2'])
  // (le rempart retient sa carte : il vaut pour tous les combats qu'on y livre)
  assert.deepEqual(me.fieldBuffs.shield, { value: Math.round(maxHp * rules.shieldSelf), mapId })
  assert.deepEqual(bo.fieldBuffs.shield, { value: Math.round(maxHp * rules.shieldAlly), mapId })
  assert.equal(cy.fieldBuffs?.shield, undefined, 'trop loin : rien')
  // un second guerrier lance le sien à côté : rien ne s'additionne, le plus fort reste
  place(cy, lane[1])
  const before = { me: me.fieldBuffs.shield.value, bo: bo.fieldBuffs.shield.value }
  const other = engine.useFieldSkill(run, 'p3')
  assert.deepEqual([...other.allies].sort(), ['p1', 'p2'])
  const cyMax = engine.derivedStats(run, 'p3').maxHp
  assert.equal(me.fieldBuffs.shield.value, Math.max(before.me, Math.round(cyMax * rules.shieldAlly)), 'pas de somme')
  assert.equal(bo.fieldBuffs.shield.value, Math.max(before.bo, Math.round(cyMax * rules.shieldAlly)))
  assert.equal(cy.fieldBuffs.shield.value, Math.round(cyMax * rules.shieldSelf))

  // le bouclier entre dans le combat, et encaisse avant la vie ; il reste posé pour les combats suivants
  place(me, lane[7])
  const shield = me.fieldBuffs.shield.value
  engine.startCombat(run, 'p1', foe)
  const battle = engine.combatOf(run, 'p1')
  const effect = battle.playerEffects.find((entry) => entry.type === 'shield')
  assert.equal(effect.value, shield)
  assert.deepEqual(me.fieldBuffs, { shield: { value: shield, mapId } }, 'il n’est pas consommé à l’entrée en combat')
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
  const boShield = bo.fieldBuffs.shield.value
  place(bo, lane[6])
  engine.attemptMove(run, 'p2', 1, 0)
  const joined = engine.combatOf(run, 'p2')
  assert.equal(joined, engine.combatOf(run, 'p1'), 'Bo a rejoint le combat')
  const boEffects = joined.participants[0] === 'p2' ? joined.playerEffects : joined.allies.p2.playerEffects
  assert.equal(boEffects.find((entry) => entry.type === 'shield').value, boShield)
  assert.equal(bo.fieldBuffs.shield.value, boShield)
  assert.deepEqual(campaignProblems(engine, saved(run)), [])

  // (l'utilisateur, le 2026-12-16 : « ne pas avoir à réactiver le bouclier après chaque combat ») : seul, un
  // sort lancé une fois protège à chaque combat de la carte, entier à chaque fois, sans le relancer
  const lone = field(['warrior'])
  assert.equal(engine.useFieldSkill(lone.run, 'p1').ok, true)
  const full = lone.me.fieldBuffs.shield.value
  for (const round of [1, 2, 3]) {
    const target = round === 1 ? lone.foe : { ...lone.foe, id: `essai_${round}`, alive: true, x: lone.lane[8].x, y: lone.lane[8].y }
    if (round > 1) lone.state.enemies.push(target)
    place(lone.me, lone.lane[7])
    engine.startCombat(lone.run, 'p1', target)
    const fight = engine.combatOf(lone.run, 'p1')
    assert.equal(fight.playerEffects.find((entry) => entry.type === 'shield')?.value, full, `combat ${round} : le bouclier est là, entier`)
    // (il encaisse un coup pendant ce combat : le suivant le retrouve entier quand même)
    fight.playerEffects.find((entry) => entry.type === 'shield').value = 1
    win(engine, lone.run)
    assert.equal(lone.me.fieldBuffs.shield.value, full)
  }
  // la partie enregistrée le garde ; il s'éteint en quittant la carte — pour le campement comme pour une autre carte
  assert.deepEqual(saved(lone.run).players.p1.fieldBuffs.shield, { value: full, mapId: lone.mapId })
  engine.enterHub(lone.run, 'p1', lone.mapId)
  assert.equal(lone.me.fieldBuffs.shield, undefined, 'éteint au campement')
  engine.startNextLevel(lone.run, 'p1')
  assert.equal(engine.useFieldSkill(lone.run, 'p1').ok, true)
  engine.navigateToMap(lone.run, 'p1', data.MAP_ORDER[3])
  assert.equal(lone.me.fieldBuffs.shield, undefined, 'éteint sur la carte suivante')
  // une ancienne sauvegarde (le bouclier n'était qu'un nombre) : il vaut pour le prochain combat seulement, comme alors
  const old = field(['warrior'])
  old.me.fieldBuffs = { shield: 40 }
  place(old.me, old.lane[7])
  engine.startCombat(old.run, 'p1', old.foe)
  assert.equal(engine.combatOf(old.run, 'p1').playerEffects.find((entry) => entry.type === 'shield').value, 40)
  assert.deepEqual(old.me.fieldBuffs, {})
})

test('barde — Hymne de marche : rapidité et mana à chaque combat tant qu’on reste sur la carte, alliés proches compris', () => {
  const { engine, data } = game
  const rules = data.FIELD_RULES
  const { run, me, bo, lane, foe, state, mapId } = field(['bard', 'archer'])
  place(bo, lane[2])
  const cast = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([cast.kind, cast.allies], ['anthem', ['p2']])
  // (l'hymne retient la carte où il a été chanté)
  const anthem = { speed: rules.anthemSpeed, mana: rules.anthemMana, mapId }
  assert.deepEqual([me.fieldBuffs.anthem, bo.fieldBuffs.anthem], [anthem, anthem])
  assert.match(me.eventLog[0], /à chaque combat, tant que tu restes sur cette carte/)
  // relancé plus tard, il ne s'ajoute pas
  delete me.fieldSpent
  engine.useFieldSkill(run, 'p1')
  assert.deepEqual(bo.fieldBuffs.anthem, anthem)

  // un second monstre ordinaire, pour un second combat sur la même carte
  const twin = { ...foe, id: `${foe.id}_essai`, x: lane[8].x, y: lane[8].y + 1 }
  state.tiles[twin.y] = state.tiles[twin.y].slice(0, twin.x) + '.' + state.tiles[twin.y].slice(twin.x + 1)
  state.enemies.push(twin)
  place(me, lane[7])
  engine.startCombat(run, 'p1', foe)
  const battle = engine.combatOf(run, 'p1')
  const stat = (fight, name) => fight.playerEffects.filter((entry) => entry.type === 'buff' && entry.stat === name).map((entry) => entry.value)
  assert.deepEqual([stat(battle, 'speed'), stat(battle, 'manaRegen')], [[rules.anthemSpeed], [rules.anthemMana]])
  assert.deepEqual(me.fieldBuffs, { anthem }, 'l’hymne tient au-delà de ce combat')
  // le mana remonte plus vite à la fin de son tour
  battle.actor = 'player'
  me.mana = 0
  const flat = engine.derivedStats(run, 'p1').manaRegenFlat
  withRandom(0.99, () => engine.endPlayerTurn(run, 'p1'))
  assert.equal(me.mana, 2 + flat + rules.anthemMana)

  // le combat suivant, sur la même carte : l'hymne est encore là, sans relancer le sort
  win(engine, run)
  assert.equal(engine.combatOf(run, 'p1'), null)
  assert.deepEqual(me.fieldBuffs, { anthem })
  place(me, { x: twin.x - 1, y: twin.y })
  engine.startCombat(run, 'p1', twin)
  const next = engine.combatOf(run, 'p1')
  assert.ok(next, 'un second combat')
  assert.deepEqual([stat(next, 'speed'), stat(next, 'manaRegen')], [[rules.anthemSpeed], [rules.anthemMana]], 'l’hymne porte aussi ce combat')
  win(engine, run)
  // sur la carte, il se voit : les notes autour du héros (l'aura « anthem »)
  assert.deepEqual(me.fieldBuffs, { anthem })

  // quitter la carte l'éteint : le campement compte comme un départ
  assert.equal(engine.enterHub(run, 'p1', mapId).ok, true)
  assert.equal(me.fieldBuffs.anthem, undefined, 'au campement, plus d’hymne')
  engine.startNextLevel(run, 'p1')
  assert.equal(me.mapId, mapId, 'de retour sur la même carte…')
  assert.equal(me.fieldBuffs.anthem, undefined, '… il faut le rechanter')
  // l'archer resté sur la carte le garde, jusqu'à ce qu'il en parte à son tour
  assert.deepEqual(bo.fieldBuffs.anthem, anthem)
  const other = data.MAP_ORDER.find((id) => id !== mapId)
  engine.navigateToMap(run, 'p2', other)
  assert.equal(bo.mapId, other)
  assert.equal(bo.fieldBuffs.anthem, undefined, 'parti sur une autre carte, plus d’hymne')
  // un hymne d'une ancienne partie (sans carte) vaut encore pour un combat, comme avant
  const old = field(['bard'])
  old.me.fieldBuffs = { anthem: { speed: rules.anthemSpeed, mana: rules.anthemMana } }
  place(old.me, old.lane[7])
  engine.startCombat(old.run, 'p1', old.foe)
  assert.deepEqual(stat(engine.combatOf(old.run, 'p1'), 'speed'), [rules.anthemSpeed])
  assert.deepEqual(old.me.fieldBuffs, {})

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

/** `pid` fuit son combat (tirage forcé : la fuite réussit), le monstre ne lui faisant rien entre deux essais. */
function fleeFrom(engine, run, pid = 'p1') {
  withRandom(0, () => {
    for (let guard = 0; guard < 30 && engine.combatOf(run, pid); guard += 1) {
      const battle = engine.combatOf(run, pid)
      if (battle.actor === 'summon') engine.runSummonTurn(run, battle.participants[0])
      else if (battle.actor === 'enemy') {
        battle.enemyStats = { ...battle.enemyStats, attack: 1 }
        engine.runEnemyTurn(run, battle.participants[0])
      } else if (battle.participants.length > 1 && battle.turnOf !== pid) engine.endPlayerTurn(run, battle.turnOf)
      else engine.fleeCombat(run, pid)
    }
  })
  assert.equal(engine.combatOf(run, pid), null, 'la fuite a réussi')
}

test('assassin — fuir le combat qu’il a ouvert par surprise ne recharge pas sa furtivité ; le gagner, si', () => {
  const { engine } = game
  // il se rend furtif, marche sur l'ennemi (la furtivité sert à cette attaque), puis fuit
  const { run, me, lane, foe } = field(['assassin'])
  assert.equal(engine.useFieldSkill(run, 'p1').ok, true)
  place(me, lane[7])
  withRandom(0.99, () => moveTo(engine, run, 'p1', lane[8]))
  assert.ok(engine.combatOf(run, 'p1'), 'le combat est engagé')
  assert.equal(me.stealth, undefined)
  fleeFrom(engine, run)
  assert.equal(me.fieldSpent, true, 'pas rechargée par la fuite')
  assert.match(engine.fieldSkillState(run, 'p1').reason, /recharge/)
  assert.equal(engine.useFieldSkill(run, 'p1').ok, false, 'il ne peut pas se refaire furtif pour recommencer')
  // le combat suivant, gagné, la recharge
  place(me, { x: foe.x - 1, y: foe.y })
  engine.startCombat(run, 'p1', foe)
  win(engine, run)
  assert.equal(me.fieldSpent, undefined, 'rechargée après une victoire')
  assert.equal(engine.useFieldSkill(run, 'p1').ok, true)
  // le campement la recharge aussi, fuite ou pas
  const camp = field(['assassin'])
  assert.equal(engine.useFieldSkill(camp.run, 'p1').ok, true)
  place(camp.me, camp.lane[7])
  moveTo(engine, camp.run, 'p1', camp.lane[8])
  fleeFrom(engine, camp.run)
  assert.equal(camp.me.fieldSpent, true)
  engine.enterHub(camp.run, 'p1', camp.mapId)
  assert.equal(camp.me.fieldSpent, undefined)

  // sans l'avoir lancée, fuir ne change rien : elle reste prête
  const fresh = field(['assassin'])
  place(fresh.me, fresh.lane[7])
  engine.startCombat(fresh.run, 'p1', fresh.foe)
  fleeFrom(engine, fresh.run)
  assert.equal(fresh.me.fieldSpent, undefined)
  assert.equal(engine.fieldSkillState(fresh.run, 'p1').ready, true)

  // à plusieurs : l'assassin fuit seul, les autres restent ; sa furtivité ne revient pas, le sort du
  // guerrier qui gagne le combat, si
  const party = field(['assassin', 'warrior'])
  assert.equal(engine.useFieldSkill(party.run, 'p1').ok, true)
  assert.equal(engine.useFieldSkill(party.run, 'p2').ok, true)
  place(party.me, party.lane[7])
  withRandom(0.99, () => moveTo(engine, party.run, 'p1', party.lane[8]))
  place(party.bo, party.lane[6])
  engine.attemptMove(party.run, 'p2', 1, 0)
  const fight = engine.combatOf(party.run, 'p1')
  assert.deepEqual([...fight.participants].sort(), ['p1', 'p2'], 'un combat de groupe')
  fleeFrom(engine, party.run, 'p1')
  assert.ok(engine.combatOf(party.run, 'p2'), 'le guerrier se bat encore')
  assert.equal(party.me.fieldSpent, true, 'l’assassin enfui : pas de recharge')
  win(engine, party.run, 'p2')
  assert.equal(party.bo.fieldSpent, undefined, 'le guerrier, vainqueur : rechargé')
  assert.equal(party.me.fieldSpent, true)

  // l'assassin est à terre quand le dernier allié debout fuit : le combat se ferme, mais lui n'a pas fui,
  // sa furtivité revient [Proposé par Claude] ; le sort du guerrier qui a fui revient aussi (règle des autres classes)
  const fallen = field(['assassin', 'warrior'])
  assert.equal(engine.useFieldSkill(fallen.run, 'p1').ok, true)
  assert.equal(engine.useFieldSkill(fallen.run, 'p2').ok, true)
  place(fallen.me, fallen.lane[7])
  withRandom(0.99, () => moveTo(engine, fallen.run, 'p1', fallen.lane[8]))
  place(fallen.bo, fallen.lane[6])
  engine.attemptMove(fallen.run, 'p2', 1, 0)
  const brawl = engine.combatOf(fallen.run, 'p1')
  assert.deepEqual([...brawl.participants].sort(), ['p1', 'p2'], 'un combat de groupe')
  fallen.me.hp = 0
  fallen.me.dead = true
  brawl.party.p1.down = true
  // la main au guerrier
  Object.assign(brawl, { actor: 'player', turnOf: 'p2' })
  brawl.party.p2.ready = false
  ;(brawl.participants[0] === 'p2' ? brawl : brawl.allies.p2).playerAp = 6
  fleeFrom(engine, fallen.run, 'p2')
  assert.equal(engine.combatOf(fallen.run, 'p1'), null, 'le combat est fermé')
  assert.equal(fallen.me.fieldSpent, undefined, 'à terre, il n’a pas fui : rechargée')
  assert.equal(fallen.bo.fieldSpent, undefined, 'le guerrier qui a fui : rechargé')
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
})

test('archer — Tir d’embuscade : à cinq cases, l’ennemi perd 30 % de sa vie et reste cloué quinze secondes sans remarquer personne', () => {
  const { engine, data } = game
  const rules = data.FIELD_RULES
  assert.equal(data.FIELD_SKILLS.archer.name, 'Tir d’embuscade')
  const { run, me, lane, foe, state, mapId } = field(['archer'])
  // hors de portée (six cases) : rien ne part, le sort reste prêt
  place(me, lane[8 - rules.sleepRange - 1])
  const far = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([far.ok, me.fieldSpent], [false, undefined])
  assert.match(far.reason, /portée/)
  // à cinq cases : la flèche le blesse et le cloue au sol
  place(me, lane[8 - rules.sleepRange])
  const sheetHp = data.ENEMY_TEMPLATES[foe.templateId].maxHp
  assert.equal(foe.currentHp, sheetHp)
  const shot = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([shot.ok, shot.kind, shot.target], [true, 'sleep', foe.id])
  assert.deepEqual([shot.from, shot.to], [{ ...me.position }, { x: foe.x, y: foe.y }])
  assert.deepEqual([foe.asleep, foe.lulled, foe.pinnedBy], [true, true, 'p1'])
  // (l'utilisateur, le 2026-12-16 : « une autre compétence de terrain qui serait plus forte, car actuellement il
  // endort juste ») : 30 % de la vie de sa fiche en moins, d'un coup
  assert.equal(foe.currentHp, Math.round(sheetHp - sheetHp * rules.ambushWound))
  assert.equal(shot.wound, sheetHp - foe.currentHp)
  assert.ok(shot.wound > 0)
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

  // marcher sur un ennemi cloué par sa flèche : on le prend par surprise — l'initiative, un premier coup
  // critique, et il entre en combat avec la vie que la flèche lui a laissée
  const hunt = field(['archer'])
  place(hunt.me, hunt.lane[5])
  engine.useFieldSkill(hunt.run, 'p1')
  place(hunt.me, hunt.lane[7])
  withRandom(0.99, () => moveTo(engine, hunt.run, 'p1', hunt.lane[8]))
  const battle = engine.combatOf(hunt.run, 'p1')
  assert.equal(battle.actor, 'player')
  assert.ok(battle.enemyEffects.some((entry) => entry.stat === 'sleep'), 'il perd son premier tour')
  assert.deepEqual([hunt.foe.asleep, hunt.foe.lulled, hunt.foe.pinnedBy], [false, undefined, undefined])
  assert.ok(battle.enemyHp <= Math.ceil(battle.enemyStats.maxHp * (1 - rules.ambushWound)), `il entre blessé (${battle.enemyHp} / ${battle.enemyStats.maxHp})`)
  assert.ok(battle.enemyHp >= Math.floor(battle.enemyStats.maxHp * (1 - rules.ambushWound)) - 1)
  assert.ok(battle.playerEffects.some((entry) => entry.stat === 'surprise'), 'son premier coup sera critique')
  assert.ok(hunt.me.eventLog.some((line) => /cloué au sol/.test(line)))
  battle.playerAp = 6
  // (un tirage qui ne donnerait jamais de critique de lui-même : celui-ci vient de la surprise)
  withRandom(0.99, () => engine.playerNormalAttack(hunt.run, 'p1'))
  assert.ok(hunt.me.eventLog.some((line) => /critique/i.test(line)), 'le premier coup est critique')
  assert.ok(!engine.combatOf(hunt.run, 'p1')?.playerEffects.some((entry) => entry.stat === 'surprise'), 'une seule fois')

  // la flèche n'achève jamais : un ennemi presque mort garde un point de vie ; deux flèches ne tuent pas non plus
  const weak = field(['archer'])
  weak.foe.currentHp = 3
  place(weak.me, weak.lane[5])
  assert.equal(engine.useFieldSkill(weak.run, 'p1').ok, true)
  assert.deepEqual([weak.foe.currentHp, weak.foe.alive], [1, true])
  // un allié qui attaque l'ennemi cloué le trouve endormi et blessé, mais le coup critique n'est qu'à l'archer
  const pair = field(['archer', 'warrior'])
  place(pair.me, pair.lane[4])
  engine.useFieldSkill(pair.run, 'p1')
  place(pair.bo, pair.lane[7])
  withRandom(0.99, () => moveTo(engine, pair.run, 'p2', pair.lane[8]))
  const shared = engine.combatOf(pair.run, 'p2')
  assert.ok(shared, 'Bo a engagé le combat')
  assert.equal(shared.actor, 'player')
  assert.ok(!shared.playerEffects.some((entry) => entry.stat === 'surprise'), 'pas de coup critique pour l’allié')
  assert.ok(shared.enemyHp < shared.enemyStats.maxHp, 'mais l’ennemi est bien blessé')
  // une ancienne partie : un ennemi endormi par l'ancienne flèche (sans `pinnedBy`) se réveille comme avant
  const older = field(['archer'])
  Object.assign(older.foe, { asleep: true, lulled: true })
  place(older.me, older.lane[7])
  withRandom(0.99, () => moveTo(engine, older.run, 'p1', older.lane[8]))
  assert.ok(!engine.combatOf(older.run, 'p1').playerEffects.some((entry) => entry.stat === 'surprise'))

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
    // pas deux compagnons : rechargé, le sort remplace le premier par un compagnon frais (comme les autres
    // classes, il est prêt après chaque combat, même si le compagnon tient encore debout)
    summon.hp = 1
    summon.strikes = 3
    delete me.fieldSpent
    assert.equal(engine.fieldSkillState(run, 'p1').ready, true, 'compagnon debout, le sort rechargé est prêt')
    const second = engine.useFieldSkill(run, 'p1')
    assert.deepEqual([second.ok, second.renewed], [true, true])
    assert.notEqual(me.summon, summon, 'un compagnon neuf')
    assert.deepEqual([me.summon.kind, me.summon.hp, me.summon.maxHp, me.summon.strikes], [kind, summon.maxHp, summon.maxHp, undefined], 'plein de forces, toujours un seul')
    assert.equal(me.fieldSpent, true)
    assert.match(engine.useFieldSkill(run, 'p1').reason, /recharge/)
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

test('guérisseur — une seule résurrection par étage : elle revient sur une autre carte, au campement ou à la mort d’un boss', () => {
  const { engine, data } = game
  // (l'utilisateur, le 2026-12-16 : « uniquement une résurrection (son sort de terrain) par étage, ou bien cela
  // reset après un tour au camp, ou après avoir tué un boss »)
  const { run, me, bo, lane, foe, state, mapId } = field(['healer', 'warrior'])
  const fall = () => { Object.assign(bo, { dead: true, hp: 0 }); place(bo, lane[2]) }
  fall()
  assert.equal(engine.useFieldSkill(run, 'p1').target, 'p2')
  assert.equal(me.fieldSpent, true)
  // Bo retombe : plus de résurrection sur cet étage, et le bouton dit quand elle reviendra
  fall()
  const refused = engine.useFieldSkill(run, 'p1')
  assert.deepEqual([refused.ok, refused.reason, bo.dead], [false, data.REVIVE_RECHARGE_TEXT, true])
  assert.equal(engine.fieldSkillState(run, 'p1').reason, data.REVIVE_RECHARGE_TEXT)
  assert.match(data.REVIVE_RECHARGE_TEXT, /Une par étage/)
  assert.match(data.FIELD_SKILLS.healer.summary + data.FIELD_SKILLS.healer.text, /par étage/i)
  Object.assign(bo, { dead: false, hp: 50 })

  // ni un combat ordinaire gagné, ni un niveau gagné ne la rendent
  place(me, lane[7])
  place(bo, lane[0])
  engine.startCombat(run, 'p1', foe)
  win(engine, run)
  assert.equal(engine.combatOf(run, 'p1'), null)
  assert.equal(me.fieldSpent, true, 'un combat ordinaire ne la rend pas')
  const level = me.level
  engine.claimChallengeReward(run, 'p1', 0, me.nextXp - me.xp)
  assert.equal(me.level, level + 1)
  me.levelUpModal = null
  assert.equal(me.fieldSpent, true, 'un niveau gagné non plus')

  // un boss tombe dans son combat : elle revient
  const boss = state.enemies.find((enemy) => enemy.isBoss && enemy.alive)
  engine.startCombat(run, 'p1', boss)
  assert.ok(engine.combatOf(run, 'p1'))
  win(engine, run)
  assert.equal(engine.combatOf(run, 'p1'), null)
  assert.equal(boss.alive, false)
  assert.equal(me.fieldSpent, undefined, 'la mort d’un boss la rend')

  // un tour au campement la rend, même en revenant sur le même étage
  me.fieldSpent = true
  assert.equal(engine.enterHub(run, 'p1', mapId).ok, true)
  assert.equal(me.fieldSpent, undefined, 'rendue au campement')
  assert.equal(engine.startNextLevel(run, 'p1').mapId, mapId)
  assert.equal(me.fieldSpent, undefined)
  // l'étage suivant la rend
  me.fieldSpent = true
  engine.navigateToMap(run, 'p1', data.MAP_ORDER[3])
  assert.equal(me.fieldSpent, undefined, 'rendue sur une nouvelle carte')
  assert.deepEqual(campaignProblems(engine, saved(run)), [])

  // les autres classes ne changent pas : leur sort revient toujours après un combat
  const other = field(['bard'])
  assert.equal(engine.useFieldSkill(other.run, 'p1').ok, true)
  place(other.me, other.lane[7])
  engine.startCombat(other.run, 'p1', other.foe)
  win(engine, other.run)
  assert.equal(other.me.fieldSpent, undefined)
})

/**
 * Le labo de la télékinésie : un mage au début du couloir, son allié rangé sur la seconde rangée, loin ;
 * le couloir connu, sans éboulis ni fissure autour (le test pose les siens), le monstre ordinaire écarté.
 */
function tkLab() {
  const lab = field(['mage', 'warrior'])
  const { state, lane, bo, foe } = lab
  place(bo, { x: lane[8].x, y: lane[8].y + 1 })
  foe.x = lane[7].x
  foe.y = lane[7].y + 1
  state.resources = state.resources.filter((entry) => entry.type !== 'rubble')
  state.cracks = []
  state.barrels = []
  state.obstacles = []
  state.obstacleLevers = []
  state.cacheLevers = []
  for (const cell of lane) {
    for (const y of [cell.y - 1, cell.y, cell.y + 1]) if (!state.discovered.includes(`${cell.x},${y}`)) state.discovered.push(`${cell.x},${y}`)
  }
  return lab
}

const setTile = (state, cell, tile) => {
  state.tiles[cell.y] = state.tiles[cell.y].slice(0, cell.x) + tile + state.tiles[cell.y].slice(cell.x + 1)
}
const targetIds = (engine, run) => (engine.fieldSkillState(run, 'p1').targets ?? []).map((target) => target.id)

test('mage — Télékinésie : à cinq cases, en ligne de vue, il ramène un coffre, une bourse ou une herbe contre lui, et tire un levier par-dessus l’eau', () => {
  const { engine, data } = game
  const { run, me, lane, state } = tkLab()
  assert.equal(data.FIELD_RULES.telekinesisRange, 5)
  // rien à saisir : le sort le dit, et ne se dépense pas
  assert.match(engine.useFieldSkill(run, 'p1').reason, /Rien de léger/)
  assert.equal(me.fieldSpent, undefined)

  // un coffre à quatre cases : il vient se poser contre le mage, du côté d'où il vient
  const chest = { id: 'chest_tk', x: lane[4].x, y: lane[4].y, opened: false, rarityBias: 'rare', reward: true }
  const far = { id: 'chest_far', x: lane[6].x, y: lane[6].y, opened: false }
  state.chests.push(chest, far)
  const view = engine.fieldSkillState(run, 'p1')
  assert.equal(view.ready, true)
  assert.deepEqual(view.targets.map((target) => target.id), ['chest:chest_tk'], 'à six cases, le second coffre est trop loin')
  assert.deepEqual(view.targets[0], { id: 'chest:chest_tk', kind: 'chest', x: lane[4].x, y: lane[4].y, to: { x: lane[1].x, y: lane[1].y }, label: 'Ramener le coffre' })
  // un mur entre eux : il ne le voit plus
  setTile(state, lane[2], '#')
  assert.deepEqual(targetIds(engine, run), [])
  setTile(state, lane[2], '.')
  // de l'eau entre eux : on voit par-dessus
  setTile(state, lane[2], '~')
  assert.deepEqual(targetIds(engine, run), ['chest:chest_tk'])
  const cast = engine.useFieldSkill(run, 'p1', 'chest:chest_tk')
  assert.deepEqual([cast.ok, cast.kind, cast.target, cast.id], [true, 'telekinesis', 'chest', 'chest_tk'])
  assert.deepEqual([cast.from, cast.to], [{ x: lane[4].x, y: lane[4].y }, { x: lane[1].x, y: lane[1].y }])
  assert.deepEqual([chest.x, chest.y, chest.opened], [lane[1].x, lane[1].y, false], 'posé contre lui, encore fermé')
  assert.equal(me.fieldSpent, true)
  // l'écran anime le trajet : une lueur violette d'une case à l'autre
  const lift = state.fx.at(-1)
  assert.deepEqual([lift.kind, lift.what, lift.x, lift.y, lift.from], ['lift', 'chest', lane[1].x, lane[1].y, [lane[4].x, lane[4].y]])
  assert.match(engine.useFieldSkill(run, 'p1').reason, /recharge/)
  // il l'ouvre comme n'importe quel coffre
  assert.equal(engine.openNearbyChest(run, 'p1', chest).ok, true)

  // une bourse et une herbe : de même. Un arbre, non (rien de lourd).
  delete me.fieldSpent
  const purse = { id: 'chest_purse', x: lane[3].x, y: lane[3].y + 1, opened: false, purse: true }
  const herb = { id: 'herb_tk', type: 'herb', x: lane[5].x, y: lane[5].y, charges: 2 }
  const tree = { id: 'tree_tk', type: 'tree', x: lane[3].x, y: lane[3].y, charges: 3 }
  state.chests.push(purse)
  state.resources.push(herb, tree)
  const labels = Object.fromEntries(engine.fieldSkillState(run, 'p1').targets.map((target) => [target.id, target.label]))
  assert.deepEqual(Object.keys(labels).sort(), ['chest:chest_purse', 'resource:herb_tk'])
  assert.equal(labels['chest:chest_purse'], 'Ramener la bourse')
  assert.match(labels['resource:herb_tk'], /^Ramener : /)
  assert.equal(engine.useFieldSkill(run, 'p1', 'resource:herb_tk').ok, true)
  assert.equal(Math.abs(herb.x - me.position.x) + Math.abs(herb.y - me.position.y), 1, 'l’herbe contre lui')
  assert.deepEqual([tree.x, tree.y], [lane[3].x, lane[3].y], 'l’arbre n’a pas bougé')
  // sans cible nommée : la plus proche
  delete me.fieldSpent
  assert.equal(engine.useFieldSkill(run, 'p1').id, 'chest_purse')

  // un levier de l'autre côté de l'eau : il le tire sans y aller
  delete me.fieldSpent
  state.chests = state.chests.filter((entry) => entry.opened)
  state.cacheLevers = [{ id: 'lever_tk', x: lane[4].x, y: lane[4].y, cache: { x: lane[6].x, y: lane[6].y } }]
  state.levers = { ...(state.levers ?? {}), lever_tk: false }
  const pulled = engine.useFieldSkill(run, 'p1', 'lever:lever_tk')
  assert.deepEqual([pulled.ok, pulled.target], [true, 'lever'])
  assert.equal(state.levers.lever_tk, true)
  assert.ok(state.chests.some((entry) => entry.x === lane[6].x && entry.y === lane[6].y && !entry.opened), 'la cache s’ouvre')
  assert.deepEqual(me.position, { x: lane[0].x, y: lane[0].y }, 'le mage n’a pas bougé')
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
})

test('mage — Télékinésie : il porte un tonneau ou une bombe allumée contre un mur fissuré, loin de lui ; l’explosion l’ouvre', () => {
  const { engine, data } = game
  const { run, me, lane, state, mapId } = tkLab()
  // le mur au-dessus du couloir, fissuré à cinq cases du mage
  for (const n of [4, 5, 6]) setTile(state, { x: lane[n].x, y: lane[n].y - 1 }, '#')
  const wall = { x: lane[5].x, y: lane[5].y - 1 }
  const barrel = { id: 'barrel_tk', x: lane[2].x, y: lane[2].y + 1 }
  state.barrels.push(barrel)
  // une fissure trop près du mage : la charge posée là le soufflerait, il ne l'y porte pas
  for (const n of [1, 2, 3]) setTile(state, { x: lane[n].x, y: lane[n].y - 1 }, '#')
  setTile(state, { x: lane[2].x, y: lane[2].y - 2 }, '#')
  state.cracks = [{ id: 'crack_near', x: lane[2].x, y: lane[2].y - 1, broken: false, hides: 'chest' }]
  assert.deepEqual(targetIds(engine, run), [])
  state.cracks.push({ id: 'crack_tk', x: wall.x, y: wall.y, broken: false, hides: 'chest' })
  const [target] = engine.fieldSkillState(run, 'p1').targets
  assert.deepEqual([target.id, target.to], ['barrel:barrel_tk', { x: lane[5].x, y: lane[5].y }])
  assert.equal(engine.useFieldSkill(run, 'p1', target.id).ok, true)
  assert.deepEqual([barrel.x, barrel.y], [lane[5].x, lane[5].y], 'contre la fissure')
  assert.ok(Math.abs(barrel.x - me.position.x) + Math.abs(barrel.y - me.position.y) > data.BOMB_RULES.reach, 'hors du souffle')
  assert.equal(state.cracks[1].broken, false, 'le sort ne fait rien sauter lui-même')
  // déjà contre le mur : plus rien à porter
  delete me.fieldSpent
  assert.deepEqual(targetIds(engine, run), [])
  // (même quand un autre mur fissuré, à portée, a une place libre devant lui)
  const parked = { ...barrel }
  setTile(state, { x: lane[4].x, y: lane[4].y - 1 }, '#')
  state.cracks.push({ id: 'crack_side', x: lane[4].x, y: lane[4].y - 1, broken: false, hides: 'chest' })
  setTile(state, { x: lane[3].x, y: lane[3].y - 1 }, '.')
  assert.deepEqual(targetIds(engine, run), [], 'le tonneau reste contre son mur')
  setTile(state, { x: lane[3].x, y: lane[3].y - 1 }, '#')
  state.cracks.pop()
  assert.deepEqual([barrel.x, barrel.y], [parked.x, parked.y])

  // une bombe posée sous ses pieds : il l'emporte, elle saute contre le mur, lui reste indemne
  state.barrels = []
  me.materials.bomb = 1
  const bomb = engine.placeBomb(run, 'p1').bomb
  assert.ok(bomb)
  assert.deepEqual(targetIds(engine, run), [`bomb:${bomb.id}`])
  assert.equal(engine.useFieldSkill(run, 'p1').target, 'bomb')
  assert.deepEqual([bomb.x, bomb.y], [lane[5].x, lane[5].y])
  const hp = me.hp
  const events = advance(engine, run, data.BOMB_RULES.fuseMs + 200)
  assert.ok(events.some((event) => event.type === 'blast' && event.mapId === mapId))
  assert.deepEqual(state.cracks.map((crack) => crack.broken), [false, true], 'le mur fissuré contre la bombe est tombé')
  assert.equal(me.hp, hp, 'le souffle ne l’a pas touché')
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
})

test('mage — Télékinésie : il repousse un monstre éveillé de trois cases, il arrache un dormeur à son groupe', () => {
  const { engine, data } = game
  const { run, me, lane, state, foe } = tkLab()
  assert.equal(data.FIELD_RULES.telekinesisShove, 3)
  foe.x = lane[2].x
  foe.y = lane[2].y
  const [push] = engine.fieldSkillState(run, 'p1').targets
  assert.match(push.label, /^Repousser : /)
  assert.equal(engine.useFieldSkill(run, 'p1', push.id).ok, true)
  assert.deepEqual([foe.x, foe.y], [lane[5].x, lane[5].y], 'trois cases plus loin')
  // un mur l'arrête
  delete me.fieldSpent
  setTile(state, lane[7], '#')
  engine.useFieldSkill(run, 'p1', `enemy:${foe.id}`)
  assert.deepEqual([foe.x, foe.y], [lane[6].x, lane[6].y], 'contre le mur')
  setTile(state, lane[7], '.')

  // un dormeur : attiré vers le mage, jamais à son contact ; il se réveille
  delete me.fieldSpent
  foe.x = lane[5].x
  foe.y = lane[5].y
  foe.asleep = true
  const [pull] = engine.fieldSkillState(run, 'p1').targets
  assert.match(pull.label, /^Attirer : /)
  engine.useFieldSkill(run, 'p1', pull.id)
  assert.deepEqual([foe.x, foe.y, foe.asleep], [lane[2].x, lane[2].y, false])
  // un dormeur plus près : il s'arrête à deux cases, jamais au contact
  delete me.fieldSpent
  Object.assign(foe, { x: lane[3].x, y: lane[3].y, asleep: true })
  engine.useFieldSkill(run, 'p1', `enemy:${foe.id}`)
  assert.deepEqual([foe.x, foe.y], [lane[2].x, lane[2].y])
  // ni un boss, ni un monstre qui se bat
  delete me.fieldSpent
  const boss = state.enemies.find((enemy) => enemy.isBoss)
  if (boss) {
    Object.assign(boss, { x: lane[4].x, y: lane[4].y + 1 })
    assert.ok(!targetIds(engine, run).includes(`enemy:${boss.id}`), 'le boss ne se déplace pas')
  }
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
})

test('mage — Télékinésie : rien de lourd — ni le rocher, ni ce qu’enferment un défi à plusieurs ou une salle à faire sauter', () => {
  const { engine } = game
  const { run, lane, state } = tkLab()
  // le rocher qu'on pousse à deux : il n'est pas une cible, et il bouche la vue
  state.obstacles.push({ id: 'rock_tk', kind: 'rock', x: lane[2].x, y: lane[2].y, open: false })
  const behind = { id: 'chest_behind', x: lane[4].x, y: lane[4].y, opened: false }
  state.chests.push(behind)
  assert.deepEqual(targetIds(engine, run), [])
  state.obstacles = []
  assert.deepEqual(targetIds(engine, run), ['chest:chest_behind'])
  // un défi à plusieurs : ni son coffre, ni ses leviers
  state.chests.push({ id: 'chest_coop_tk', x: lane[3].x, y: lane[3].y, opened: false, coop: true })
  state.cacheLevers = [{ id: 'lever_coop', x: lane[2].x, y: lane[2].y, coop: true }]
  assert.deepEqual(targetIds(engine, run), ['chest:chest_behind'])
  state.chests = state.chests.filter((entry) => !entry.coop)
  state.cacheLevers = []

  // un coffre au fond d'un recoin que ferme un mur fissuré, visible par-dessus l'eau : seule une bombe l'ouvre
  behind.opened = true
  const pocket = { x: lane[4].x, y: lane[4].y - 1 }
  for (const [cell, tile] of [[{ x: lane[2].x, y: pocket.y }, '~'], [{ x: lane[3].x, y: pocket.y }, '~'], [pocket, '.'], [{ x: lane[5].x, y: pocket.y }, '#'], [{ x: pocket.x, y: pocket.y - 1 }, '#'], [{ x: lane[2].x, y: pocket.y - 1 }, '#'], [{ x: lane[3].x, y: pocket.y - 1 }, '#'], [lane[4], '#']]) setTile(state, cell, tile)
  state.discovered.push(`${pocket.x},${pocket.y}`)
  const loot = { id: 'chest_loot', x: pocket.x, y: pocket.y, opened: false }
  state.chests.push(loot)
  state.cracks = [{ id: 'crack_loot', x: lane[4].x, y: lane[4].y, broken: false, hides: 'room' }]
  assert.deepEqual(targetIds(engine, run), [], 'derrière le mur fissuré : non')
  assert.match(engine.useFieldSkill(run, 'p1', 'chest:chest_loot').reason, /Rien de léger/)
  assert.equal(run.players.p1.fieldSpent, undefined, 'le sort n’est pas dépensé')
  // … le même recoin fermé par un pont-levis : oui (le sort est fait pour ça)
  state.cracks = []
  setTile(state, lane[4], '~')
  state.obstacles.push({ id: 'drawbridge_tk', kind: 'drawbridge', x: lane[4].x, y: lane[4].y, open: false })
  assert.deepEqual(targetIds(engine, run), ['chest:chest_loot'])
  // (une cible qui n'est pas dans la liste : refusée, le sort n'est pas dépensé)
  assert.match(engine.useFieldSkill(run, 'p1', 'chest:inconnu').reason, /portée/)
  assert.equal(run.players.p1.fieldSpent, undefined)
  // … ou par un pont qu'on ne bâtit qu'à plusieurs : non
  state.obstacles = [{ id: 'bridge_tk', kind: 'bridge', x: lane[4].x, y: lane[4].y, open: false, cost: { wood: 8 }, paid: {}, share: 2 }]
  assert.deepEqual(targetIds(engine, run), [])
  assert.deepEqual(campaignProblems(engine, saved(run)), [])
})

test('mage — Télékinésie : les étages lui offrent des situations — levier, coffre ou bourse qu’on ne rejoint pas à pied, saisis depuis le chemin', () => {
  const { engine, data } = game
  const found = { lever: 0, chest: 0, barrel: 0, resource: 0 }
  for (const seed of [3, 11, 29]) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'mage', difficulty: 'normal' })
      const me = run.players.p1
      for (const mapId of data.MAP_ORDER.slice(2, 10)) {
        engine.navigateToMap(run, 'p1', mapId)
        const state = run.world.maps[mapId]
        state.enemies = []
        state.discovered = state.tiles.flatMap((row, y) => [...row].map((_, x) => `${x},${y}`))
        // (à pied, sans rien ouvrir : ni pont, ni grille, ni éboulis)
        const reach = walkSteps(game, run, mapId, state.start, { closed: true })
        const seen = new Set()
        for (const key of reach.keys()) {
          const [x, y] = key.split(',').map(Number)
          me.position = { x, y }
          delete me.fieldSpent
          for (const target of engine.fieldSkillState(run, 'p1').targets ?? []) {
            if (!(target.kind in found) || reach.has(`${target.x},${target.y}`) || seen.has(target.id)) continue
            seen.add(target.id)
            found[target.kind] += 1
          }
        }
      }
    })
  }
  // (sur 24 étages : des leviers et du butin derrière l'eau, les ronces ou une grille, saisis de loin)
  assert.ok(found.lever >= 1 && found.chest >= 3, JSON.stringify(found))
})

test('plus de portail vers l’étage précédent : seul le portail du campement de la première carte ramène en arrière ; une ancienne partie au portail du mage ouvert se joue encore', () => {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'mage', difficulty: 'normal' })
  const firstId = data.MAP_ORDER[0]
  const first = run.world.maps[run.players.p1.mapId]
  assert.equal(run.players.p1.mapId, firstId)
  assert.ok(first.campPortal, 'la première carte a son portail du campement')
  assert.equal(first.backPortal, null)
  // (l'utilisateur, le 2026-12-16 : « supprimer les portails permettant de revenir dans la map précédente, sauf
  // celui du début permettant d'aller au camp ») : aucun étage du parcours n'a de portail de retour ; on en sort
  // par sa sortie, qui se rejoint toujours (voir l'anti-blocage, obstacles.test.mjs)
  for (const [index, mapId] of data.MAP_ORDER.entries()) {
    if (index === 0) continue
    engine.navigateToMap(run, 'p1', mapId)
    const state = run.world.maps[mapId]
    assert.equal(state.backPortal, null, `${mapId} : pas de portail de retour`)
    if (state.exit) {
      assert.equal(state.campPortal, null, `${mapId} : pas de portail du campement non plus`)
      continue
    }
    // le dernier étage n'a pas de sortie : pour ne pas en faire un cul-de-sac, un portail du campement s'y
    // ouvre près du départ (proposé par Claude) — on va au campement, on revient au même étage
    assert.equal(index, data.MAP_ORDER.length - 1, `${mapId} : seul le dernier étage est sans sortie`)
    assert.ok(state.campPortal, `${mapId} : un portail du campement`)
    const steps = walkSteps(game, run, mapId, state.start, { keyOnly: true })
    assert.ok(steps.has(`${state.campPortal.x},${state.campPortal.y}`), `${mapId} : il se rejoint à pied depuis le départ`)
    run.players.p1.position = { x: state.campPortal.x, y: state.campPortal.y }
    assert.equal(engine.usePortalAtPosition(run, 'p1').hub, true)
    assert.deepEqual([run.players.p1.phase, run.players.p1.hubReturnMapId], ['hub', mapId])
    assert.equal(engine.startNextLevel(run, 'p1').mapId, mapId, 'on revient au même étage')
  }
  // les zones qu'on quitte par où l'on est entré gardent leur sortie : zones secrètes, salles au trésor, Salle des Enfers
  const ways = Object.values(data.MAPS).filter((map) => map.backPortal)
  assert.ok(ways.length >= 4, `${ways.length} cartes à portail de retour dessiné`)
  for (const map of ways) {
    assert.equal(map.backPortal.targetMapId, 'return', `${map.id} : ramène d’où l’on vient`)
    assert.ok(!data.MAP_ORDER.includes(map.id), `${map.id} n’est pas un étage du parcours`)
  }
  // une ancienne partie : le portail de retour d'un étage, enregistré alors, disparaît au chargement
  const kept = saved(run)
  const olderId = data.MAP_ORDER[2]
  kept.world.maps[olderId].backPortal = { x: kept.world.maps[olderId].start.x, y: kept.world.maps[olderId].start.y, targetMapId: data.MAP_ORDER[1] }
  const lastId = data.MAP_ORDER.at(-1)
  const lastStart = kept.world.maps[lastId].start
  kept.world.maps[lastId].backPortal = { x: lastStart.x + 1, y: lastStart.y, targetMapId: data.MAP_ORDER.at(-2) }
  kept.world.maps[lastId].campPortal = null
  const loaded = engine.hydrateRun(kept)
  engine.navigateToMap(loaded, 'p1', olderId)
  assert.equal(loaded.world.maps[olderId].backPortal, null, 'ancienne partie : le portail de retour a disparu')
  assert.equal(loaded.world.maps[olderId].campPortal, null)
  // … et celui du dernier étage, sans sortie, y devient le portail du campement, au même endroit
  engine.navigateToMap(loaded, 'p1', lastId)
  assert.equal(loaded.world.maps[lastId].backPortal, null)
  assert.deepEqual(loaded.world.maps[lastId].campPortal, { x: lastStart.x + 1, y: lastStart.y })

  // une partie enregistrée avec le portail d'un mage encore ouvert : on y passe, on en revient au même endroit
  const { run: old, me, bo, lane, state, mapId } = field(['mage', 'warrior'])
  state.campPortal = { x: lane[1].x, y: lane[1].y + 1, mage: 'p1', away: [] }
  place(bo, lane[4])
  const gate = state.campPortal
  const entered = moveTo(engine, old, 'p1', gate)
  assert.equal(entered.hub, true)
  assert.deepEqual([me.phase, me.hubReturnMapId, me.hubReturnAt], ['hub', mapId, { x: gate.x, y: gate.y }])
  place(bo, { x: gate.x, y: gate.y })
  assert.equal(engine.usePortalAtPosition(old, 'p2').hub, true)
  assert.deepEqual(state.campPortal.away, ['p1', 'p2'])
  assert.equal(engine.startNextLevel(old, 'p1').mapId, mapId)
  assert.deepEqual(me.position, { x: gate.x, y: gate.y })
  engine.startNextLevel(old, 'p2')
  assert.equal(state.campPortal, null, 'refermé au dernier retour')
  assert.deepEqual(campaignProblems(engine, saved(old)), [])
})
