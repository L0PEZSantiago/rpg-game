/**
 * Cerbère, un vrai défi : sa force se mesure à ceux qui l'affrontent (niveau et équipement), ses
 * attaques annoncées se jouent aux réflexes — un bouton à presser au bon moment, une flèche à suivre
 * par météore — et il laisse à chaque joueur présent un cœur brumeux et une pièce « Unique ».
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'
import { PROFILES, mean, playCampaign } from './sim/balance-lib.mjs'

const game = useGame()

/** Une campagne (à `players`) arrivée sur la carte `index`, puis dans une Salle des Enfers ouverte depuis là. */
function inHell({ index = 4, players = 1, classId = 'warrior', difficulty = 'normal', levels = 0 } = {}) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId, difficulty })
  for (let n = 1; n < players; n += 1) engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
  const origin = data.MAP_ORDER[index]
  for (const pid of run.playerOrder) engine.navigateToMap(run, pid, origin)
  for (const pid of run.playerOrder) {
    for (let n = 0; n < levels; n += 1) engine.claimChallengeReward(run, pid, 0, run.players[pid].nextXp - run.players[pid].xp)
    run.players[pid].levelUpModal = null
  }
  const hellId = engine.generateHellHall(run, 'p1')
  for (const pid of run.playerOrder) assert.equal(engine.navigateToMap(run, pid, hellId).ok, true)
  const hall = run.world.maps[hellId]
  return { run, hellId, hall, cerberus: hall.enemies[0], me: run.players.p1, bo: run.players.p2 }
}

/** `pid` engage Cerbère (ou rejoint le combat). */
function engage(run, cerberus, pid = 'p1') {
  const { engine } = game
  engine.syncVitals(run, pid, true)
  run.players[pid].position = { x: cerberus.x, y: cerberus.y + 1 }
  engine.startCombat(run, pid, cerberus)
  return engine.combatOf(run, pid)
}

/** Ce que le moteur dit mesurer (voir ADAPTIVE_BOSS), recalculé ici à partir de la fiche des joueurs. */
function expectedMeasure(run, pids, foeDefense) {
  const { engine } = game
  const rules = engine.ADAPTIVE_BOSS
  let damage = 0
  let attack = 0
  for (const pid of pids) {
    const stats = engine.derivedStats(run, pid)
    const swings = Math.max(1, stats.ap / stats.normalAttackCost)
    const crit = 1 + stats.critChance * stats.critDamage
    damage += stats.attack * swings * crit * (1 + stats.damagePercent + stats.bossDamagePercent) * (100 / (100 + foeDefense * 5))
    // ce qu'un tour de Cerbère enlève pour une attaque de 1 : il ne compte que la moitié de ce que l'armure épargne
    const avoided = Math.min(0.6, stats.dodgeChance + stats.parryChance * 0.5)
    const spared = 1 - (100 / (100 + stats.defense * 5)) * (1 - avoided)
    const perTurn = (1 - Math.min(0.55, stats.damageReductionPercent) * rules.armorCredit) * (rules.directPower * (1 - spared * rules.armorCredit) + rules.dotPower)
    attack += stats.maxHp / (rules.turnsToKill * perTurn)
  }
  return { maxHp: Math.round(damage * rules.turnsPerBar), attack: Math.round(attack / pids.length) }
}

/** Cerbère tient l'attaque annoncée `skillId` et c'est à lui de jouer (comme au tour qui suit son annonce). */
function charged(run, skillId, { phase = null } = {}) {
  const { engine, data } = game
  const battle = engine.combatOf(run, 'p1')
  const skill = data.ENEMY_TEMPLATES.boss_cerberus.skills.find((entry) => entry.id === skillId)
  if (phase != null) battle.patternPhase = phase
  battle.actor = 'enemy'
  battle.turn += 1
  battle.enemyAp = battle.enemyStats.ap
  battle.enemyEffects = []
  battle.enemyCooldowns = {}
  battle.enemyCharge = { skillId, mult: skill.telegraph.chargeMult ?? 1.5, text: skill.telegraph.text }
  // (il ne lui reste rien pour enchaîner : on ne mesure que l'attaque annoncée)
  battle.enemyAp = skill.apCost
  for (const pid of battle.participants) {
    engine.syncVitals(run, pid, true)
  }
  battle.playerEffects = []
  for (const ally of Object.values(battle.allies ?? {})) ally.playerEffects = []
  return battle
}

/** Lance `body` sans hasard : ni critique, ni esquive, dégâts au milieu de leur fourchette. */
function steady(body) {
  const random = Math.random
  Math.random = () => 0.5
  try {
    return body()
  } finally {
    Math.random = random
  }
}

/** Ce que l'attaque annoncée `skillId` enlève à chacun, selon les réponses données à l'épreuve. */
function hitWith(skillId, answers, options = {}) {
  const { engine } = game
  const { run, cerberus } = inHell({ players: options.players ?? 1, levels: 8 })
  for (const pid of run.playerOrder) engage(run, cerberus, pid)
  const battle = charged(run, skillId, options)
  // (une attaque à sens unique : on ne compare que ce qu'elle enlève)
  battle.enemyStats = { ...battle.enemyStats, attack: 40 }
  const qte = engine.openQte(run, 'p1')
  for (const [pid, answer] of Object.entries(answers)) assert.equal(engine.answerQte(run, pid, qte.seq, answer).ok, true)
  const before = Object.fromEntries(run.playerOrder.map((pid) => [pid, run.players[pid].hp]))
  steady(() => engine.runEnemyTurn(run, 'p1'))
  return { run, battle, qte, lost: Object.fromEntries(run.playerOrder.map((pid) => [pid, before[pid] - run.players[pid].hp])) }
}

test('Cerbère se mesure à celui qui l’affronte : niveau et équipement font sa vie et son attaque, pas la carte', () => {
  const { engine, data } = game
  assert.equal(data.ENEMY_TEMPLATES.boss_cerberus.pattern.adaptive, true)
  for (const boss of Object.values(data.ENEMY_TEMPLATES).filter((entry) => entry.isBoss && entry.id !== 'boss_cerberus')) {
    assert.ok(!boss.pattern?.adaptive, `${boss.id} garde la force de sa carte`)
  }
  seeded(4, () => {
    // un héros modeste
    const weak = inHell({ index: 4 })
    const modest = engage(weak.run, weak.cerberus).enemyStats
    assert.deepEqual([modest.maxHp, modest.attack], Object.values(expectedMeasure(weak.run, ['p1'], modest.defense)), 'la mesure annoncée')
    // le même, dix niveaux plus haut et armé d'une pièce unique : Cerbère suit
    const strong = inHell({ index: 4, levels: 10 })
    for (const slot of ['weapon', 'armor']) {
      const relic = engine.buildUniqueItem(strong.run, 'p1', slot)
      strong.me.inventory.push(relic)
      assert.equal(engine.equipItem(strong.run, 'p1', relic.id).ok, true)
    }
    const mighty = engage(strong.run, strong.cerberus).enemyStats
    assert.deepEqual([mighty.maxHp, mighty.attack], Object.values(expectedMeasure(strong.run, ['p1'], mighty.defense)))
    assert.ok(mighty.maxHp > modest.maxHp * 2, `sa vie suit l’attaque du héros : ${modest.maxHp} → ${mighty.maxHp}`)
    assert.ok(mighty.attack > modest.attack * 1.5, `son attaque suit la vie et l’armure du héros : ${modest.attack} → ${mighty.attack}`)

    // la carte d'où l'on vient ne décide plus de sa force : même héros, même morsure
    const late = inHell({ index: 9 })
    const elsewhere = engage(late.run, late.cerberus).enemyStats
    assert.equal(elsewhere.attack, modest.attack, 'la même attaque, où que soit la porte')
    assert.deepEqual(elsewhere.maxHp, expectedMeasure(late.run, ['p1'], elsewhere.defense).maxHp)

    // plus la difficulté de la campagne
    const hard = inHell({ index: 4, difficulty: 'hard' })
    const harder = engage(hard.run, hard.cerberus).enemyStats
    const base = expectedMeasure(hard.run, ['p1'], harder.defense)
    assert.ok(Math.abs(harder.maxHp - base.maxHp * 1.28) <= 1, `plus de vie en difficile : ${harder.maxHp} pour ${base.maxHp}`)
    assert.ok(Math.abs(harder.attack - base.attack * 1.25) <= 1, `plus mordant en difficile : ${harder.attack} pour ${base.attack}`)
  })
})

test('Cerbère reprend la mesure quand un allié rejoint le combat et à chaque phase, sans jamais faiblir', () => {
  const { engine } = game
  seeded(6, () => {
    const { run, cerberus, me } = inHell({ players: 2, levels: 4 })
    const battle = engage(run, cerberus)
    const alone = { ...battle.enemyStats }
    battle.enemyHp = Math.round(alone.maxHp * 0.5)
    // Bo rejoint : la vie de Cerbère grandit (elle garde sa proportion), son attaque ne baisse pas
    engage(run, cerberus, 'p2')
    assert.deepEqual([...battle.participants].sort(), ['p1', 'p2'])
    const both = expectedMeasure(run, ['p1', 'p2'], battle.enemyStats.defense)
    assert.equal(battle.enemyStats.maxHp, both.maxHp, 'la vie se mesure aux deux joueurs')
    assert.ok(battle.enemyStats.maxHp > alone.maxHp * 1.4)
    assert.ok(Math.abs(battle.enemyHp / battle.enemyStats.maxHp - 0.5) < 0.01, 'à moitié mort avant, à moitié mort après')
    assert.equal(battle.enemyStats.attack, Math.max(alone.attack, both.attack))
    assert.ok(battle.enemyStats.attack >= alone.attack, 'il ne faiblit pas')

    /** Ana porte le coup qui ouvre la phase suivante. */
    const openNext = () => {
      const phase = battle.patternPhase
      if (battle.cinematic) battle.cinematic.done = true
      for (let guard = 0; guard < 40 && battle.patternPhase === phase; guard += 1) {
        for (const pid of battle.participants) engine.syncVitals(run, pid, true)
        if (battle.actor === 'enemy') {
          const kept = battle.enemyStats.attack
          battle.enemyStats = { ...battle.enemyStats, attack: 1 }
          battle.enemyCharge = null
          engine.runEnemyTurn(run, battle.participants[0])
          battle.enemyStats = { ...battle.enemyStats, attack: kept }
          continue
        }
        const hand = battle.turnOf ?? battle.participants[0]
        battle.enemyHp = 1
        battle.enemyEffects = []
        if (battle.participants[0] === hand) battle.playerAp = 4
        if (!engine.playerNormalAttack(run, hand)?.ok) engine.endPlayerTurn(run, hand)
      }
      assert.equal(battle.patternPhase, phase + 1, 'la phase suivante s’ouvre')
    }
    const rules = engine.ADAPTIVE_BOSS

    // la barre suivante se mesure à ce qu'il vient réellement d'encaisser : ici six tours environ pour vider la sienne
    const full = battle.enemyStats.maxHp
    const since = battle.turn - 10
    battle.phaseMark = { turn: since, hp: full }
    const attackBefore = battle.enemyStats.attack
    openNext()
    const estimate = expectedMeasure(run, ['p1', 'p2'], battle.enemyStats.defense)
    // (un tour des joueurs puis un tour des ennemis : deux pas du compteur)
    const rounds = (battle.phaseMark.turn - since + 1) / 2
    assert.ok(rounds >= 5.5 && rounds <= 7, `${rounds} tours`)
    const observed = Math.round((full / rounds) * rules.turnsPerBar)
    assert.ok(observed > estimate.maxHp * rules.observedMin && observed < estimate.maxHp * rules.observedMax, `dans les bornes : ${observed} pour une estimation de ${estimate.maxHp}`)
    // (à un point de vie près sur la barre vidée — le coup qui ouvre la phase peut en laisser un —, soit deux au plus ici)
    assert.ok(Math.abs(battle.enemyStats.maxHp - observed) <= 2, `${rounds} tours pour une barre : la suivante vaut cinq de ces tours (${battle.enemyStats.maxHp} pour ${observed})`)
    assert.equal(battle.enemyHp, battle.enemyStats.maxHp, 'et il la retrouve tout entière')
    assert.deepEqual(battle.phaseMark, { turn: battle.turn, hp: battle.enemyHp }, 'la nouvelle phase a son repère')
    assert.ok(battle.enemyStats.attack >= attackBefore, 'il ne mord pas moins fort')

    // un groupe qui traîne ne fait pas fondre la barre, un groupe qui foudroie ne la fait pas exploser
    const relic = engine.buildUniqueItem(run, 'p1', 'weapon')
    me.inventory.push(relic)
    assert.equal(engine.equipItem(run, 'p1', relic.id).ok, true)
    battle.phaseMark = { turn: battle.turn - 400, hp: battle.enemyStats.maxHp }
    openNext()
    const armed = expectedMeasure(run, ['p1', 'p2'], battle.enemyStats.defense)
    assert.ok(armed.maxHp > estimate.maxHp, 'l’estimation suit la nouvelle arme')
    assert.equal(battle.enemyStats.maxHp, Math.round(armed.maxHp * rules.observedMin), 'au plus bas : 70 % de l’estimation')
    assert.ok(battle.enemyStats.attack >= attackBefore)
    assert.equal(battle.patternPhase, 2)
    assert.deepEqual(campaignProblems(engine, run), [])
  })

  // … et un coup qui vide la barre en un tour : la suivante est plafonnée
  seeded(7, () => {
    const { run, cerberus } = inHell({ levels: 4 })
    const battle = engage(run, cerberus)
    const rules = engine.ADAPTIVE_BOSS
    for (let guard = 0; guard < 20 && battle.patternPhase === 0; guard += 1) {
      engine.syncVitals(run, 'p1', true)
      if (battle.actor === 'enemy') {
        battle.enemyStats = { ...battle.enemyStats, attack: 1 }
        engine.runEnemyTurn(run, 'p1')
        continue
      }
      battle.enemyHp = 1
      battle.enemyEffects = []
      battle.playerAp = 4
      battle.phaseMark = { turn: battle.turn, hp: battle.enemyStats.maxHp }
      if (!engine.playerNormalAttack(run, 'p1')?.ok) engine.endPlayerTurn(run, 'p1')
    }
    assert.equal(battle.patternPhase, 1)
    const estimate = expectedMeasure(run, ['p1'], battle.enemyStats.defense)
    assert.equal(battle.enemyStats.maxHp, Math.round(estimate.maxHp * rules.observedMax), 'au plus haut : 160 % de l’estimation')
  })
})

test('les attaques à réflexes de Cerbère : une par phase au bon moment, la pluie de météores dès la deuxième', () => {
  const { data, engine } = game
  const cerberus = data.ENEMY_TEMPLATES.boss_cerberus
  const skill = (id) => cerberus.skills.find((entry) => entry.id === id)
  for (const id of ['cerberus_rush', 'cerberus_inferno', 'cerberus_maw']) {
    assert.deepEqual(skill(id).qte, { kind: 'timing' }, id)
    assert.ok(skill(id).telegraph?.text, `${id} s’annonce un tour avant`)
  }
  assert.deepEqual(skill('cerberus_meteors').qte, { kind: 'arrows', count: 10, more: 4 })
  assert.equal(skill('cerberus_meteors').name, 'Pluie de météores')
  assert.ok(skill('cerberus_meteors').telegraph?.text)
  const rotations = cerberus.pattern.phases.map((phase) => phase.rotation)
  const reflexes = rotations.map((rotation) => rotation.filter((id) => skill(id).qte).map((id) => skill(id).qte.kind))
  assert.deepEqual(reflexes, [['timing'], ['arrows', 'timing'], ['timing', 'arrows']])
  for (const rotation of rotations) for (const id of rotation) assert.ok(skill(id), `${id} existe`)
  // seul Cerbère a de telles attaques
  for (const template of Object.values(data.ENEMY_TEMPLATES).filter((entry) => entry.id !== 'boss_cerberus')) {
    assert.ok(!template.skills.some((entry) => entry.qte), template.id)
  }
  assert.deepEqual(engine.QTE_RULES.timing, { perfect: 0.2, good: 0.6, miss: 1 })
  assert.deepEqual([...engine.QTE_ARROWS].sort(), ['down', 'left', 'right', 'up'])
})

test('au bon moment : le combat attend la réponse, et elle décide de ce qu’on encaisse', async () => {
  const { engine } = game
  const net = await game.load('/src/net/coop.js')
  assert.ok(net.GUEST_ACTIONS.has('answerQte'), 'l’action est ouverte aux invités')

  // ce que l'attaque enlève selon la réponse
  const miss = hitWith('cerberus_rush', { p1: 'miss' }).lost.p1
  const good = hitWith('cerberus_rush', { p1: 'good' }).lost.p1
  const perfect = hitWith('cerberus_rush', { p1: 'perfect' }).lost.p1
  const none = hitWith('cerberus_rush', {}).lost.p1
  assert.ok(miss > 20, `sans parade le coup porte (${miss})`)
  assert.equal(none, miss, 'ne pas répondre, c’est tout prendre')
  assert.ok(Math.abs(good / miss - 0.6) < 0.06, `amorti : ${good} sur ${miss}`)
  assert.ok(Math.abs(perfect / miss - 0.2) < 0.06, `paré : ${perfect} sur ${miss}`)
  // une attaque à poison : l'impact et le mal s'allègent tous les deux
  const burn = (answer) => {
    const { run, lost } = hitWith('cerberus_inferno', { p1: answer }, { phase: 1 })
    const dot = engine.combatOf(run, 'p1').playerEffects.find((effect) => effect.type === 'dot' && effect.kind === 'burn')
    return { lost: lost.p1, dot: dot?.value ?? 0 }
  }
  const [burnMiss, burnPerfect] = [burn('miss'), burn('perfect')]
  assert.ok(burnPerfect.lost < burnMiss.lost * 0.35, `impact : ${burnPerfect.lost} contre ${burnMiss.lost}`)
  assert.ok(burnPerfect.dot < burnMiss.dot * 0.35, `brûlure : ${burnPerfect.dot} contre ${burnMiss.dot} par tour`)

  // le déroulé, à l'horloge du monde
  seeded(8, () => {
    const { run, cerberus, me } = inHell({ levels: 8 })
    engage(run, cerberus)
    for (let n = 0; n < 16; n += 1) engine.tickWorld(run, 250)
    const battle = charged(run, 'cerberus_rush')
    battle.enemyStats = { ...battle.enemyStats, attack: 40 }
    const hp = me.hp
    for (let n = 0; n < 6 && !battle.qte; n += 1) engine.tickWorld(run, 250)
    const qte = battle.qte
    assert.ok(qte, 'l’épreuve s’ouvre quand l’attaque va partir')
    assert.deepEqual([qte.seq, qte.kind, qte.skillId, qte.name, qte.for, qte.answers, qte.turn, qte.done ?? false], [1, 'timing', 'cerberus_rush', 'Ruée du gardien', ['p1'], {}, battle.turn, false])
    assert.equal(engine.qteDuration(qte), engine.QTE_RULES.timingMs)
    assert.deepEqual(saved(run).combats[0].qte, saved(qte), 'les invités la reçoivent avec le combat')
    // tant qu'on n'a pas répondu, Cerbère attend
    for (let n = 0; n < 8; n += 1) engine.tickWorld(run, 250)
    assert.deepEqual([me.hp, battle.actor, Boolean(battle.enemyCharge)], [hp, 'enemy', true])
    // une réponse, une seule
    assert.equal(engine.answerQte(run, 'p1', qte.seq + 1, 'perfect').ok, false, 'pas pour une autre épreuve')
    assert.equal(engine.answerQte(run, 'px', qte.seq, 'perfect').ok, false, 'pas pour un inconnu')
    assert.deepEqual(engine.answerQte(run, 'p1', qte.seq, 'n’importe quoi'), { ok: true, answer: 'miss' }, 'une réponse illisible vaut un raté')
    assert.equal(engine.answerQte(run, 'p1', qte.seq, 'perfect').ok, false, 'on ne répond pas deux fois')
    steady(() => engine.tickWorld(run, 250))
    assert.equal(qte.done, true)
    assert.ok(me.hp < hp, 'l’attaque est partie aussitôt la réponse reçue')
    assert.equal(battle.enemyCharge, null)
    assert.equal(engine.openQte(run, 'p1'), null, 'pas deux fois pour la même attaque')
    assert.deepEqual(campaignProblems(engine, run), [])

    // la suivante porte un autre numéro ; sans réponse, le moteur tranche à la fin du temps
    const next = charged(run, 'cerberus_rush')
    const full = me.hp
    for (let n = 0; n < 6 && next.qte.done; n += 1) engine.tickWorld(run, 250)
    assert.deepEqual([next.qte.seq, next.qte.done ?? false], [2, false])
    const budget = engine.qteDuration(next.qte) + engine.QTE_RULES.grace
    for (let spent = 0; spent < budget - 500; spent += 250) engine.tickWorld(run, 250)
    assert.equal(me.hp, full, 'il attend encore')
    steady(() => { for (let n = 0; n < 6; n += 1) engine.tickWorld(run, 250) })
    assert.equal(next.qte.done, true)
    assert.ok(me.hp < full, 'temps écoulé : l’attaque part, et porte en plein')

    // une attaque interrompue (Cerbère étourdi n'a plus de point d'action) : pas d'épreuve
    const stunned = charged(run, 'cerberus_rush')
    stunned.enemyAp = 0
    assert.equal(engine.openQte(run, 'p1'), null)
    // … et pas d'épreuve pendant le tour du joueur
    const mine = charged(run, 'cerberus_rush')
    mine.actor = 'player'
    assert.equal(engine.openQte(run, 'p1'), null)
  })
})

test('pluie de météores : une flèche par météore, un coup par flèche manquée — et elle tombe sur tout le groupe', () => {
  const { engine } = game
  const rules = engine.QTE_RULES
  // seul, deuxième phase : dix météores
  const none = hitWith('cerberus_meteors', { p1: 0 }, { phase: 1 })
  assert.equal(none.qte.kind, 'arrows')
  assert.equal(none.qte.arrows.length, 10)
  assert.equal(none.qte.phase, 1)
  for (const arrow of none.qte.arrows) assert.ok(engine.QTE_ARROWS.includes(arrow), arrow)
  assert.equal(none.qte.beat, rules.arrowBeatMs[1])
  assert.equal(none.qte.times.length, 10)
  assert.equal(engine.qteDuration(none.qte), none.qte.times.at(-1) + rules.arrowTailMs)
  const three = hitWith('cerberus_meteors', { p1: 5 }, { phase: 1 })
  const all = hitWith('cerberus_meteors', { p1: 10 }, { phase: 1 })
  const silent = hitWith('cerberus_meteors', {}, { phase: 1 })
  assert.ok(none.lost.p1 > 30, `dix météores : ${none.lost.p1}`)
  assert.equal(silent.lost.p1, none.lost.p1, 'ne pas répondre, c’est tout prendre')
  assert.ok(Math.abs(three.lost.p1 / none.lost.p1 - 5 / 10) < 0.08, `cinq météores sur dix : ${three.lost.p1} contre ${none.lost.p1}`)
  assert.equal(all.lost.p1, 0, 'tous esquivés : rien')
  assert.match(all.run.players.p1.eventLog.join(' '), /tu esquives les 10 météores/)
  assert.match(three.run.players.p1.eventLog.join(' '), /5 météores sur 10 te touchent/)
  // même esquivée, l'attaque est dépensée : il ne la relance pas dans la foulée
  assert.equal(all.battle.enemyCharge, null)
  assert.ok((all.battle.enemyCooldowns.cerberus_meteors ?? 0) > 0, 'elle a son délai')
  assert.equal(all.battle.enemyAp, 0, 'et ses points d’action sont dépensés')
  // une réponse hors bornes est ramenée au possible
  const { run } = inHell({ levels: 8 })
  engage(run, run.world.maps[run.players.p1.mapId].enemies[0])
  charged(run, 'cerberus_meteors', { phase: 1 })
  const qte = engine.openQte(run, 'p1')
  assert.deepEqual(engine.answerQte(run, 'p1', qte.seq, 99), { ok: true, answer: 10 })

  // dernière phase : quatorze météores, plus rapprochés
  const last = hitWith('cerberus_meteors', { p1: 0 }, { phase: 2 })
  assert.equal(last.qte.arrows.length, 14)
  assert.ok(last.qte.beat < none.qte.beat, 'plus vite')
  // tout rater coûte à peu près autant qu'avant par pluie, mais chaque météore pèse moins : il y en a plus à suivre
  const meteors = game.data.ENEMY_TEMPLATES.boss_cerberus.skills.find((skill) => skill.id === 'cerberus_meteors')
  assert.ok(meteors.power * 10 > 2.8 && meteors.power * 10 < 3.4, `la pluie entière, deuxième phase : ${meteors.power * 10}`)
  assert.ok(meteors.power * 14 > 4 && meteors.power * 14 < 4.6, `la pluie entière, dernière phase : ${meteors.power * 14}`)

  // à deux : chacun ses flèches, chacun ses météores
  const duo = hitWith('cerberus_meteors', { p1: 10, p2: 1 }, { phase: 1, players: 2 })
  assert.deepEqual([...duo.qte.for].sort(), ['p1', 'p2'])
  assert.equal(duo.lost.p1, 0, 'Ana a tout esquivé')
  assert.ok(duo.lost.p2 > 0, 'Bo en a pris neuf')
  assert.ok(run.players.p1, 'la campagne tient')
  assert.deepEqual(campaignProblems(engine, duo.run), [])
})

test('le rythme de la pluie : irrégulier, des météores coup sur coup — jamais le premier écart, jamais deux de suite', () => {
  const { engine } = game
  const rules = engine.QTE_RULES
  assert.deepEqual([...rules.arrowBeatMs], [...rules.arrowBeatMs].sort((a, b) => b - a), 'de plus en plus vite')
  assert.ok(rules.arrowBeatMs[1] <= 660 && rules.arrowBeatMs[2] <= 560, 'plus vite qu’avant')
  assert.ok(rules.arrowQuick > 0.4 && rules.arrowQuick < 0.7)
  assert.deepEqual([10, 10, 14].map((count, tier) => Math.round((count - 1) * rules.arrowQuickShare[tier])), [1, 3, 4], 'de plus en plus de météores coup sur coup')
  for (const [phase, count] of [[0, 10], [1, 10], [2, 14], [9, 14]]) {
    const tier = Math.min(phase, rules.arrowBeatMs.length - 1)
    const beat = rules.arrowBeatMs[tier]
    const tight = Math.round(beat * rules.arrowQuick)
    const wanted = Math.round((count - 1) * rules.arrowQuickShare[tier])
    const seen = new Set()
    for (let n = 0; n < 60; n += 1) {
      const rain = engine.meteorRain(count, phase)
      assert.deepEqual([rain.arrows.length, rain.times.length, rain.beat], [count, count, beat])
      assert.equal(rain.times[0], rules.arrowLeadMs, 'le premier météore arrive après le temps de se préparer')
      const gaps = rain.times.slice(1).map((time, index) => time - rain.times[index])
      for (const gap of gaps) assert.ok(gap === beat || gap === tight, `un écart normal ou serré : ${gap}`)
      assert.equal(gaps[0], beat, 'le premier écart donne le tempo')
      assert.ok(!gaps.some((gap, index) => gap === tight && gaps[index + 1] === tight), 'jamais deux écarts serrés de suite')
      const quick = gaps.filter((gap) => gap === tight).length
      assert.equal(quick, wanted, `${quick} écarts serrés pour ${wanted} voulus (phase ${phase + 1})`)
      assert.ok(!rain.arrows.some((dir, index) => index >= 1 && dir === rain.arrows[index - 1]), 'jamais deux fois le même couloir de suite : chaque météore fait bouger')
      assert.ok(!rain.arrows.some((dir, index) => index >= 2 && gaps[index - 1] === tight && dir === rain.arrows[index - 2]), 'après un écart serré, jamais le couloir qu’on vient de quitter')
      for (const dir of rain.arrows) assert.ok(engine.QTE_ARROWS.includes(dir))
      seen.add(gaps.join(','))
      assert.equal(engine.qteDuration({ kind: 'arrows', ...rain }), rain.times.at(-1) + rules.arrowTailMs)
    }
    if (wanted > 0) assert.ok(seen.size > 3, `le rythme change d’une pluie à l’autre (${seen.size} rythmes en 60 pluies)`)
  }
  // une épreuve d'une partie enregistrée avant (sans `times`) garde une durée : rythme régulier
  assert.equal(engine.qteDuration({ kind: 'arrows', arrows: ['up', 'up', 'left'], beat: 800 }), rules.arrowLeadMs + 2 * 800 + rules.arrowTailMs)
  assert.equal(engine.meteorRain(0, 1).times.length, 0)
  assert.deepEqual(engine.meteorRain(1, 1).times, [rules.arrowLeadMs])
})

test('à plusieurs : le combat attend la réponse de chacun de ceux qui tiennent debout, pas des autres', () => {
  const { engine } = game
  seeded(9, () => {
    const { run, cerberus, me, bo } = inHell({ players: 2, levels: 8 })
    engage(run, cerberus)
    engage(run, cerberus, 'p2')
    for (let n = 0; n < 16; n += 1) engine.tickWorld(run, 250)
    const battle = charged(run, 'cerberus_meteors', { phase: 1 })
    battle.enemyStats = { ...battle.enemyStats, attack: 30 }
    for (let n = 0; n < 6 && !battle.qte; n += 1) engine.tickWorld(run, 250)
    const qte = battle.qte
    assert.deepEqual([...qte.for].sort(), ['p1', 'p2'])
    const hp = [me.hp, bo.hp]
    assert.equal(engine.answerQte(run, 'p1', qte.seq, qte.arrows.length).ok, true)
    for (let n = 0; n < 6; n += 1) engine.tickWorld(run, 250)
    assert.deepEqual([me.hp, bo.hp, qte.done ?? false], [...hp, false], 'Bo n’a pas répondu : on attend')
    assert.equal(engine.answerQte(run, 'p2', qte.seq, 2).ok, true)
    steady(() => engine.tickWorld(run, 250))
    assert.equal(qte.done, true)
    assert.equal(me.hp, hp[0], 'Ana a tout esquivé')
    assert.ok(bo.hp < hp[1], 'Bo a pris trois météores')

    // un joueur à terre n'est ni interrogé ni écouté : seuls ceux qui tiennent debout jouent l'épreuve
    const again = charged(run, 'cerberus_rush', { phase: 1 })
    again.party.p2.down = true
    const second = engine.openQte(run, 'p1')
    assert.deepEqual([second.seq, second.for], [2, ['p1']], 'Bo est à terre')
    assert.equal(engine.answerQte(run, 'p2', second.seq, 'perfect').ok, false, 'sa réponse ne compte pas')
    assert.deepEqual(second.answers, {})
    assert.equal(engine.answerQte(run, 'p1', second.seq, 'good').ok, true)
    // l'épreuve close (l'horloge le fait juste avant que l'attaque parte), la même attaque n'en rouvre pas une
    second.done = true
    assert.equal(engine.openQte(run, 'p1'), null, 'une épreuve par attaque')
    assert.equal(again.qte, second)
    // … ni un joueur absent (son appareil ne répond plus), même encore compté dans le combat
    again.party.p2.down = false
    const third = charged(run, 'cerberus_rush', { phase: 1 })
    bo.away = true
    assert.deepEqual(engine.openQte(run, 'p1').for, ['p1'], 'Bo est absent')
    assert.equal(third.qte.seq, 3)
    bo.away = false
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('enregistré en pleine épreuve, le combat la retrouve et finit par trancher', () => {
  const { engine } = game
  seeded(10, () => {
    const { run, cerberus } = inHell({ levels: 8 })
    engage(run, cerberus)
    for (let n = 0; n < 16; n += 1) engine.tickWorld(run, 250)
    charged(run, 'cerberus_meteors', { phase: 1 })
    for (let n = 0; n < 6 && !engine.combatOf(run, 'p1').qte; n += 1) engine.tickWorld(run, 250)
    const loaded = engine.hydrateRun(saved(run))
    const battle = engine.combatOf(loaded, 'p1')
    assert.deepEqual(battle.qte, engine.combatOf(run, 'p1').qte)
    assert.deepEqual(campaignProblems(engine, loaded), [])
    const hp = loaded.players.p1.hp
    for (let n = 0; n < 60 && !battle.qte.done; n += 1) engine.tickWorld(loaded, 500)
    assert.equal(battle.qte.done, true, 'sans réponse, le temps tranche')
    assert.ok(loaded.players.p1.hp < hp)
  })
})

test('Cerbère vaincu : un cœur brumeux et une pièce unique pour chaque joueur présent, de sa classe', () => {
  const { engine, data } = game
  const fell = (run, cerberus) => {
    for (let guard = 0; guard < 200 && cerberus.alive; guard += 1) {
      const battle = engine.combatOf(run, 'p1') ?? engage(run, cerberus)
      for (const pid of battle.participants) engine.syncVitals(run, pid, true)
      battle.enemyStats = { ...battle.enemyStats, attack: 1 }
      if (battle.cinematic) battle.cinematic.done = true
      if (battle.actor === 'enemy') {
        battle.enemyCharge = null
        engine.runEnemyTurn(run, battle.participants[0])
        continue
      }
      const hand = battle.turnOf ?? battle.participants[0]
      battle.enemyHp = 1
      battle.enemyEffects = []
      if (battle.participants[0] === hand) battle.playerAp = 4
      if (!engine.playerNormalAttack(run, hand)?.ok) engine.endPlayerTurn(run, hand)
    }
    assert.equal(cerberus.alive, false)
  }
  seeded(12, () => {
    // seul
    const solo = inHell({ classId: 'bard', levels: 6 })
    const hearts = solo.me.materials.misty_heart ?? 0
    const shards = solo.me.materials.boss_shard ?? 0
    solo.me.pendingLootModal = null
    fell(solo.run, solo.cerberus)
    const relics = solo.me.inventory.filter((item) => item.rarity === 'unique')
    assert.equal(relics.length, 1, 'une pièce unique')
    assert.ok(data.canWield('bard', relics[0]), `pour un barde : ${relics[0].name}`)
    assert.match(relics[0].name, /flamboyante? des Enfers$/)
    assert.equal(solo.me.materials.misty_heart, hearts + 1, 'un cœur brumeux')
    assert.ok(solo.me.materials.boss_shard >= shards + 3)
    const modal = solo.me.pendingLootModal
    assert.ok(modal.items.some((item) => item.id === relics[0].id), 'le bilan du combat la montre')
    assert.ok(modal.materials.some((entry) => entry.material === 'misty_heart' && entry.quantity >= 1), 'et le cœur brumeux')
    assert.match(solo.me.eventLog.join(' '), /flamboyante? des Enfers, \+1 cœur brumeux/)
    assert.equal(solo.hall.chests.at(-1).rarityBias, 'mythic', 'le coffre mythique est toujours là')
    assert.deepEqual(campaignProblems(engine, solo.run), [])

    // à deux : Ana se bat, Bo regarde — chacun reçoit le sien, pour sa classe
    const duo = inHell({ players: 2, levels: 6 })
    const before = ['p1', 'p2'].map((pid) => duo.run.players[pid].materials.misty_heart ?? 0)
    fell(duo.run, duo.cerberus)
    for (const [index, pid] of ['p1', 'p2'].entries()) {
      const player = duo.run.players[pid]
      const mine = player.inventory.filter((item) => item.rarity === 'unique')
      assert.equal(mine.length, 1, `${pid} : une pièce unique`)
      assert.ok(data.canWield(player.classId, mine[0]), `${player.classId} : ${mine[0].name}`)
      assert.equal(player.materials.misty_heart, before[index] + 1, `${pid} : un cœur brumeux`)
    }
    assert.notEqual(duo.me.inventory.find((item) => item.rarity === 'unique').id, duo.bo.inventory.find((item) => item.rarity === 'unique').id, 'deux pièces distinctes')
    assert.deepEqual(campaignProblems(engine, duo.run), [])
  })
})

test('l’épreuve à l’écran : le bon moment se juge à la milliseconde près, une flèche ne reçoit qu’un appui', async () => {
  const { engine } = game
  const trial = await game.load('/src/ui/fx/reflexTrial.js')
  const sfx = await game.load('/src/ui/audio/sfx.js')
  for (const sound of ['fx-charge', 'rumble', 'fx-aegis', 'fx-clang', 'deny', 'whoosh', 'crash']) assert.ok(sfx.SFX_NAMES.includes(sound), `le bruitage « ${sound} » existe`)

  // au bon moment : le cercle touche la cible dans la durée que le moteur accorde, jamais au même instant
  const duration = engine.QTE_RULES.timingMs
  const early = trial.timingPlan(duration, () => 0)
  const late = trial.timingPlan(duration, () => 0.999999)
  assert.equal(early.hitAt, trial.TIMING_TRIAL.earliestMs)
  assert.ok(late.hitAt > early.hitAt + 500, `de ${early.hitAt} à ${late.hitAt} ms`)
  assert.ok(late.endAt <= duration, `la fin (${late.endAt} ms) tient dans l’épreuve (${duration} ms)`)
  assert.equal(late.endAt, late.hitAt + trial.TIMING_TRIAL.tailMs)
  // le cercle ne surgit qu'un instant avant : d'abord la cible charge — et il se referme plus vite de phase en phase
  assert.deepEqual([...trial.TIMING_TRIAL.closeMs], [...trial.TIMING_TRIAL.closeMs].sort((a, b) => b - a))
  for (const [phase, close] of trial.TIMING_TRIAL.closeMs.entries()) {
    const plan = trial.timingPlan(duration, () => 0, phase)
    assert.deepEqual([plan.close, plan.showAt], [close, plan.hitAt - close], `phase ${phase + 1}`)
    assert.ok(plan.showAt >= 250, `la cible charge d’abord (${plan.showAt} ms)`)
    assert.ok(close >= 480, 'le temps de le voir venir')
  }
  assert.equal(trial.timingPlan(duration, () => 0, 9).close, trial.TIMING_TRIAL.closeMs.at(-1))
  assert.equal(trial.timingPlan(duration, () => 0).close, trial.TIMING_TRIAL.closeMs[0])
  const at = 2000
  assert.equal(trial.judgeTiming(at, at), 'perfect')
  assert.equal(trial.judgeTiming(at - trial.TIMING_TRIAL.perfectMs, at), 'perfect')
  assert.equal(trial.judgeTiming(at + trial.TIMING_TRIAL.perfectMs + 1, at), 'good')
  assert.equal(trial.judgeTiming(at - trial.TIMING_TRIAL.goodMs, at), 'good')
  assert.equal(trial.judgeTiming(at + trial.TIMING_TRIAL.goodMs + 1, at), 'miss')
  assert.equal(trial.judgeTiming(200, at), 'miss', 'appuyer d’emblée ne sert à rien')
  assert.ok(trial.TIMING_TRIAL.perfectMs < trial.TIMING_TRIAL.goodMs && trial.TIMING_TRIAL.goodMs <= trial.TIMING_TRIAL.tailMs)
  assert.ok(trial.TIMING_TRIAL.perfectMs <= 60 && trial.TIMING_TRIAL.goodMs <= 140, 'des marges très serrées')

  // pluie de météores : chaque météore est sur la ligne à son instant, dans la durée que le moteur accorde
  assert.deepEqual([...trial.ARROW_LANES].sort(), [...engine.QTE_ARROWS].sort(), 'un couloir par flèche')
  for (const [phase, count] of [[1, 10], [2, 14]]) {
    for (let n = 0; n < 20; n += 1) {
      const rain = engine.meteorRain(count, phase)
      const plan = trial.arrowPlan({ ...rain, lead: engine.QTE_RULES.arrowLeadMs })
      assert.deepEqual(plan.arrows.map((arrow) => arrow.at), rain.times)
      assert.deepEqual(plan.arrows.map((arrow) => arrow.dir), rain.arrows)
      const tightest = Math.min(...rain.times.slice(1).map((time, index) => time - rain.times[index]))
      assert.ok(plan.window * 2 < tightest, `deux marges ne se chevauchent pas (${plan.window} ms pour ${tightest} ms)`)
      assert.ok(plan.window >= 95 && plan.window <= trial.ARROW_TRIAL.windowMaxMs, `une marge serrée mais jouable : ${plan.window} ms`)
      assert.ok(plan.early > plan.window && plan.early < tightest, `la zone du trop tôt (${plan.early} ms) ne mord pas sur le météore d’avant`)
      assert.ok(plan.total <= engine.qteDuration({ kind: 'arrows', ...rain }), `la pluie (${plan.total} ms) tient dans l’épreuve`)
      assert.ok(plan.arrows[0].at >= plan.travel, 'le premier météore tombe de tout en haut')
      assert.ok(plan.travel >= trial.ARROW_TRIAL.travelMinMs && plan.travel <= trial.ARROW_TRIAL.travelMaxMs)
    }
  }
  assert.ok(trial.arrowPlan({ ...engine.meteorRain(14, 2) }).travel < trial.arrowPlan({ ...engine.meteorRain(10, 1) }).travel, 'ils tombent plus vite en dernière phase')

  // dans la scène : le sol brûle partout sauf là où se tient le héros, et le couloir sûr ne s'éteint qu'au début de sa marge
  for (const [phase, count] of [[1, 10], [2, 14]]) {
    for (let n = 0; n < 40; n += 1) {
      const plan = trial.arrowPlan({ ...engine.meteorRain(count, phase), lead: engine.QTE_RULES.arrowLeadMs })
      const stage = trial.rainStage(plan)
      assert.ok(trial.ARROW_LANES.includes(stage.start) && stage.start !== plan.arrows[0].dir, 'le héros ne part pas du premier couloir sûr')
      assert.equal(stage.waves.length, count)
      let lane = stage.start
      stage.waves.forEach((wave, index) => {
        const arrow = plan.arrows[index]
        assert.deepEqual([wave.safe, wave.openAt, wave.hitAt], [arrow.dir, arrow.at - plan.window, arrow.at + plan.window], 'la marge du jugement, ni plus ni moins')
        assert.equal(wave.landAt, arrow.at, 'la roche touche le sol au milieu de la marge : appuyer à l’impact, c’est appuyer juste')
        assert.equal(wave.struck, lane, 'le météore tombe là où se tenait le héros, et nulle part ailleurs')
        assert.notEqual(wave.struck, wave.safe, 'jamais sur le couloir sûr')
        // avant sa marge, le couloir sûr brûle encore : y bondir trop tôt, c'est se brûler
        assert.ok(trial.laneBurning(stage, wave.safe, wave.openAt - 1), `météore ${index} : le couloir sûr brûle jusqu’à sa marge`)
        assert.ok(trial.laneBurning(stage, wave.safe, wave.openAt - plan.early), 'et pendant toute la zone du « trop tôt »')
        // pendant la marge : le couloir sûr est éteint, les deux autres brûlent ; celui du héros tient jusqu'à l'impact
        for (const time of [wave.openAt, arrow.at, wave.hitAt]) {
          assert.ok(!trial.laneBurning(stage, wave.safe, time), 'éteint pendant la marge')
          for (const other of trial.ARROW_LANES) if (other !== wave.safe && other !== lane) assert.ok(trial.laneBurning(stage, other, time), `le couloir ${other} brûle`)
        }
        for (const time of [wave.openAt, wave.landAt - 1]) assert.ok(!trial.laneBurning(stage, lane, time), 'le couloir du héros tient jusqu’à l’impact')
        // l'impact embrase le couloir quitté
        assert.ok(trial.laneBurning(stage, lane, wave.landAt), 'le couloir quitté s’embrase à l’impact')
        lane = wave.safe
      })
      assert.ok(!trial.laneBurning(stage, lane, stage.endAt - 1), 'le dernier abri tient jusqu’au bout')
      assert.ok(stage.endAt <= engine.qteDuration({ kind: 'arrows', arrows: plan.arrows.map((arrow) => arrow.dir), times: plan.arrows.map((arrow) => arrow.at) }), 'le sol retombe dans la durée de l’épreuve')
      for (const lane of trial.ARROW_LANES) assert.ok(!trial.laneBurning(stage, lane, stage.endAt), 'tout est éteint à la fin')
    }
  }
  // le héros va là où l'on appuie : un bond dans la marge esquive, hors de la marge on se brûle ou c'est libre
  for (const [phase, count] of [[1, 10], [2, 14]]) {
    for (let n = 0; n < 20; n += 1) {
      const plan = trial.arrowPlan({ ...engine.meteorRain(count, phase), lead: engine.QTE_RULES.arrowLeadMs })
      const stage = trial.rainStage(plan)
      /** Joue la pluie : `moves` = [instant, couloir] ; rend le tableau des météores et le couloir final. */
      const play = (moves) => {
        const played = []
        let lane = stage.start
        for (const [time, dir] of [...moves].sort((a, b) => a[0] - b[0])) {
          for (const index of trial.missedArrows(plan, played, time)) played[index] = 'hit'
          const result = trial.judgeHop(plan, stage, played, lane, dir, time)
          if (result && played[result.index] === undefined) played[result.index] = result.ok ? 'ok' : 'hit'
          lane = dir
        }
        for (const index of trial.missedArrows(plan, played, plan.total + 1)) played[index] = 'hit'
        return { played, lane, dodged: played.filter((entry) => entry === 'ok').length }
      }
      // à l'impact, pile : tout esquivé — de même au tout début et à la toute fin de la marge
      for (const shift of [0, -plan.window, plan.window]) {
        assert.equal(play(stage.waves.map((wave) => [wave.landAt + shift, wave.safe])).dodged, count, `décalage ${shift} ms`)
      }
      // un rien trop tard, la roche l'a écrasé ; un rien trop tôt, le couloir brûlait encore
      assert.equal(play(stage.waves.map((wave) => [wave.hitAt + 1, wave.safe])).dodged, 0, 'trop tard')
      assert.equal(play(stage.waves.map((wave) => [wave.openAt - 1, wave.safe])).dodged, 0, 'trop tôt')
      // sans bouger : rien d'esquivé, et le héros n'a pas quitté son couloir (personne ne le déplace)
      assert.deepEqual([play([]).dodged, play([]).lane], [0, stage.start])
      // un bond avant que le sol s'embrase est libre : il ne coûte aucun météore
      const idle = trial.ARROW_LANES.find((lane) => lane !== stage.start && lane !== plan.arrows[0].dir)
      assert.equal(trial.judgeHop(plan, stage, [], stage.start, idle, trial.RAIN_STAGE.igniteMs - 1), null)
      // sauter dans le feu loin de toute marge : brûlé, le prochain météore est perdu
      assert.deepEqual(trial.judgeHop(plan, stage, [], stage.start, idle, trial.RAIN_STAGE.igniteMs + 1), { index: 0, ok: false, burn: true })
      // appuyer sur son propre couloir hors marge ne fait rien
      assert.equal(trial.judgeHop(plan, stage, [], stage.start, stage.start, trial.RAIN_STAGE.igniteMs + 1), null)
      // manqué de peu, on rejoint en retard le couloir éteint : libre, le météore suivant reste jouable
      const late = [[stage.waves[0].hitAt + 40, stage.waves[0].safe], ...stage.waves.slice(1).map((wave) => [wave.landAt, wave.safe])]
      assert.equal(play(late).dodged, count - 1, 'un seul météore perdu')
      // marteler les touches : chaque bond au hasard se paie
      const mash = []
      for (let time = 600; time < plan.total; time += 90) mash.push([time, trial.ARROW_LANES[(mash.length * 7 + n) % 4]])
      assert.ok(play(mash).dodged <= count * 0.35, `marteler n’esquive presque rien (${play(mash).dodged} sur ${count})`)
    }
  }
  // (une pluie d'avant, où un couloir revient deux fois de suite : le héros y est déjà, rien ne l'en chasse)
  const old = trial.rainStage(trial.arrowPlan({ arrows: ['left', 'left', 'up'], times: [1800, 2400, 3000], beat: 600 }))
  assert.deepEqual([old.start, old.waves[0].struck, old.waves[1].struck, trial.laneBurning(old, 'left', 2400)], ['down', 'down', null, false])
  // (une épreuve sans `times`, d'une partie enregistrée avant : rythme régulier)
  assert.deepEqual(trial.arrowPlan({ arrows: ['left', 'up'], beat: 800, lead: 1500 }).arrows.map((arrow) => arrow.at), [1500, 2300])
  assert.equal(trial.arrowPlan({ arrows: ['left', 'up'], beat: 800, lead: 1500 }).window, trial.ARROW_TRIAL.windowMaxMs, 'même lente, une pluie garde une marge serrée')

  const plan = trial.arrowPlan({ arrows: ['left', 'up', 'left', 'down'], times: [1800, 2440, 2792, 3432] })
  assert.deepEqual([plan.window, plan.early], [130, 286])
  const played = []
  assert.equal(trial.judgeArrow(plan, played, 'left', 600), null, 'rien d’assez proche : l’appui ne compte pas')
  assert.equal(trial.judgeArrow(plan, played, 'left', 1800 - plan.early - 1), null)
  // trop tôt : le météore touche, même avec la bonne flèche (marteler les touches ne sert à rien)
  assert.deepEqual(trial.judgeArrow(plan, played, 'left', 1800 - plan.early), { index: 0, ok: false, early: true })
  assert.deepEqual(trial.judgeArrow(plan, played, 'left', 1800 - plan.window - 1), { index: 0, ok: false, early: true })
  // dans la marge : la bonne flèche esquive, une autre non
  assert.deepEqual(trial.judgeArrow(plan, played, 'left', 1800 - plan.window), { index: 0, ok: true })
  assert.deepEqual(trial.judgeArrow(plan, played, 'left', 1800 + plan.window), { index: 0, ok: true })
  assert.deepEqual(trial.judgeArrow(plan, played, 'right', 1800), { index: 0, ok: false }, 'mauvaise flèche')
  played[0] = 'ok'
  // le météore joué ne reçoit plus rien : un second appui tout de suite, le suivant est encore loin
  assert.equal(trial.judgeArrow(plan, played, 'up', 1860), null)
  // … mais un second appui quand le suivant approche le brûle
  assert.deepEqual(trial.judgeArrow(plan, played, 'up', 2440 - plan.early + 10), { index: 1, ok: false, early: true })
  assert.deepEqual(trial.judgeArrow(plan, played, 'up', 2440 + plan.window), { index: 1, ok: true })
  // on le laisse passer : passée sa marge, il touche
  assert.deepEqual(trial.missedArrows(plan, played, 2440 + plan.window), [])
  assert.deepEqual(trial.missedArrows(plan, played, 2440 + plan.window + 1), [1])
  // l'appui arrivé juste après était pour lui : il n'entame pas le météore suivant, pourtant déjà proche (écart serré)
  assert.ok(2440 + plan.window + 30 > 2792 - plan.early, 'le suivant est déjà dans sa zone du trop tôt')
  assert.equal(trial.judgeArrow(plan, played, 'up', 2440 + plan.window + 30), null)
  played[1] = 'hit'
  assert.equal(trial.judgeArrow(plan, played, 'up', 2440 + plan.window + 30), null, 'de même une fois le météore compté')
  // (pas de grâce après un météore esquivé : le même appui de trop brûle le suivant)
  assert.deepEqual(trial.judgeArrow(plan, ['ok', 'ok'], 'up', 2440 + plan.window + 30), { index: 2, ok: false, early: true })
  // … passé ce délai de grâce, un appui trop tôt pour le suivant le brûle de nouveau — sauf s'il est déjà dans sa marge
  const afterGrace = 2440 + plan.window + trial.ARROW_TRIAL.lateGraceMs + 1
  assert.ok(afterGrace >= 2792 - plan.window, 'ici la marge du suivant a déjà commencé')
  assert.deepEqual(trial.judgeArrow(plan, played, 'left', afterGrace), { index: 2, ok: true })
  played[2] = 'ok'
  // (après un météore esquivé, pas de grâce : un appui de trop quand le suivant approche le brûle)
  assert.deepEqual(trial.judgeArrow(plan, played, 'down', 3432 - plan.window - 5), { index: 3, ok: false, early: true })
  assert.deepEqual(trial.judgeArrow(plan, played, 'down', 3432), { index: 3, ok: true })
  played[3] = 'ok'
  assert.equal(trial.judgeArrow(plan, played, 'left', 3460), null, 'plus de météore')
  assert.deepEqual(trial.missedArrows(plan, played, 99999), [])
  // le clavier : flèches, ZQSD et WASD
  assert.deepEqual([trial.ARROW_KEYS.ArrowLeft, trial.ARROW_KEYS.q, trial.ARROW_KEYS.a], ['left', 'left', 'left'])
  assert.deepEqual([trial.ARROW_KEYS.ArrowUp, trial.ARROW_KEYS.z, trial.ARROW_KEYS.w], ['up', 'up', 'up'])
  assert.deepEqual([trial.ARROW_KEYS.ArrowRight, trial.ARROW_KEYS.d, trial.ARROW_KEYS.ArrowDown, trial.ARROW_KEYS.s], ['right', 'right', 'down', 'down'])
  for (const dir of Object.values(trial.ARROW_KEYS)) assert.ok(engine.QTE_ARROWS.includes(dir))
})

test('l’épreuve se joue dans la scène du combat : plus de fenêtre à part, chaque attaque a son dessin, chaque dessin est sur le disque', async () => {
  const { data } = game
  const { BOSS_PATTERNS } = await game.load('/src/game/data/bossPatterns.js')
  assert.ok(!existsSync('./src/ui/components/ReflexTrial.vue'), 'l’ancienne fenêtre opaque n’existe plus')
  const stage = readFileSync('./src/ui/components/StageTrial.vue', 'utf8')
  const combat = readFileSync('./src/ui/screens/CombatScreen.vue', 'utf8')
  const app = readFileSync('./src/App.vue', 'utf8')
  assert.match(combat, /<StageTrial v-if="trial"/, 'l’écran de combat porte l’épreuve dans sa scène')
  assert.ok(!/ReflexTrial/.test(app) && /:trial="shownTrial"/.test(app), 'l’application la confie à l’écran de combat')
  // rien ne chevauche l'épreuve : plaques, tour, journal et barre d'actions s'effacent
  for (const hidden of ['.cb__stage.is-trial > .cb__plate', '.cb__stage.is-trial > .cb__turn', '.cb__stage.is-trial .cb__log-btn', '.cb__bar.is-trial > :not(.cb__pads)']) {
    assert.ok(combat.includes(hidden), `${hidden} s’efface pendant l’épreuve`)
  }
  // les images : toutes celles que la scène appelle existent, faites par script
  const sheets = [...new Set([...`${stage}${combat}`.matchAll(/\/assets\/sprites\/trials\/([a-z_]+)\.svg/g)].map((match) => match[1]))]
  assert.ok(sheets.length >= 10, `${sheets.length} planches`)
  const script = readFileSync('./scripts/gen-trial-assets.mjs', 'utf8')
  for (const name of sheets) {
    assert.ok(existsSync(`./assets/sprites/trials/${name}.svg`), `${name}.svg est sur le disque`)
    assert.ok(script.includes(`writeSheet('${name}'`), `${name}.svg sort du script`)
    assert.match(readFileSync(`./assets/sprites/trials/${name}.svg`, 'utf8'), /shape-rendering="crispEdges"/, `${name}.svg : du pixel-art`)
  }
  // chaque attaque « au bon moment » de Cerbère a ce qui part de lui sur la scène
  const timed = BOSS_PATTERNS.boss_cerberus.extraSkills.filter((skill) => skill.qte?.kind === 'timing').map((skill) => skill.id)
  assert.deepEqual(timed.sort(), ['cerberus_inferno', 'cerberus_maw', 'cerberus_rush'])
  for (const id of timed) assert.ok(stage.includes(`${id}:`), `${id} a son attaque dessinée`)
  assert.ok(data.ENEMY_TEMPLATES.boss_cerberus)
})

test('Cerbère est un vrai défi : plus dur qu’un boss de carte pour tous, et les réflexes font la différence', () => {
  const { engine, data } = game
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  const campaign = (profile, reflexes, seeds = [11, 22]) => {
    const fights = []
    const bosses = []
    for (const classId of classes) {
      for (const seed of seeds) {
        const result = playCampaign({ engine, data, classId, seed: seed + classes.indexOf(classId) * 17, profile, options: { enfers: [4], reflexes, immortel: true } })
        fights.push(...result.fights.filter((fight) => fight.templateId === 'boss_cerberus'))
        bosses.push(...result.fights.filter((fight) => fight.boss && fight.templateId !== 'boss_cerberus' && !fight.secret && fight.mapIndex <= 4))
      }
    }
    const rate = (list) => list.filter((fight) => fight.won).length / Math.max(1, list.length)
    return { fights, wins: rate(fights), bossWins: rate(bosses), turns: mean(fights.filter((fight) => fight.won).map((fight) => fight.turns)), bossTurns: mean(bosses.filter((fight) => fight.won).map((fight) => fight.turns)), trials: mean(fights.map((fight) => fight.reflexes ?? 0)) }
  }
  // (quatre graines : sur deux, seize combats, une victoire de plus ou de moins renversait la comparaison des
  // réflexes — mesuré sur six graines, 35 % sans contre 50 % avec)
  const clumsy = campaign(PROFILES.optimise, 0, [11, 22, 33, 44])
  const sharp = campaign(PROFILES.optimise, 0.9, [11, 22, 33, 44])
  // (le joueur ordinaire gagne rarement : mesuré sur huit graines, sinon une victoire de plus ou de moins
  // — un étage tiré autrement — fait basculer le compte ; il gagne environ six fois sur cent)
  const ordinary = campaign(PROFILES.normal, 0.6, [11, 22, 33, 44, 55, 66, 77, 88])
  for (const [label, result, floor, seeds] of [['optimisé, maladroit', clumsy, 0.1, 4], ['optimisé, adroit', sharp, 0.1, 4], ['normal', ordinary, 0.03, 8]]) {
    assert.equal(result.fights.length, classes.length * seeds, `${label} : chacun arrive jusqu’à Cerbère`)
    assert.ok(result.wins < result.bossWins, `${label} : plus dur qu’un boss de carte (${Math.round(result.wins * 100)} % contre ${Math.round(result.bossWins * 100)} %)`)
    assert.ok(result.wins > floor, `${label} : pas impossible (${Math.round(result.wins * 100)} %)`)
    assert.ok(result.wins < 0.95, `${label} : pas donné (${Math.round(result.wins * 100)} %)`)
    assert.ok(result.turns > result.bossTurns * 1.3, `${label} : un combat bien plus long (${result.turns.toFixed(1)} tours contre ${result.bossTurns.toFixed(1)})`)
    assert.ok(result.trials >= 1.5, `${label} : des épreuves de réflexes dans le combat (${result.trials.toFixed(1)} en moyenne)`)
  }
  assert.ok(sharp.wins >= clumsy.wins, `les réflexes aident : ${Math.round(clumsy.wins * 100)} % sans, ${Math.round(sharp.wins * 100)} % avec`)
})

test('Cerbère tient plus longtemps et contrôle davantage : il étourdit, effraie, entrave', () => {
  const { data, engine } = game
  const cerberus = data.ENEMY_TEMPLATES.boss_cerberus
  const skill = (id) => cerberus.skills.find((entry) => entry.id === id)
  // sa vie : chaque barre vaut plus de six tours des dégâts du groupe
  assert.ok(engine.ADAPTIVE_BOSS.turnsPerBar >= 6, `une barre de ${engine.ADAPTIVE_BOSS.turnsPerBar} tours`)
  // il étourdit à chaque phase : la ruée (première), le bond (deuxième et troisième), les trois gueules (troisième)
  for (const [id, least] of [['cerberus_rush', 0.4], ['cerberus_pounce', 0.4], ['cerberus_maw', 0.45]]) {
    const status = skill(id).statusEffect
    assert.deepEqual([status.kind, status.turns], ['stun', 1], id)
    assert.ok(status.chance >= least && status.chance <= 0.6 && status.bossChance === status.chance, `${id} : ${status.chance}`)
  }
  const rotations = cerberus.pattern.phases.map((phase) => phase.rotation)
  rotations.forEach((rotation, index) => assert.ok(rotation.some((id) => skill(id).statusEffect?.kind === 'stun'), `un étourdissement en phase ${index + 1}`))
  // son hurlement effraie plus souvent, ses cendres aveuglent plus souvent, ses chaînes coûtent trois points d'action
  assert.ok(skill('cerberus_howl').statusEffect.kind === 'fear' && skill('cerberus_howl').statusEffect.chance >= 0.6)
  assert.ok(skill('cerberus_ashfall').statusEffect.kind === 'disorient' && skill('cerberus_ashfall').statusEffect.chance >= 0.65 && skill('cerberus_ashfall').statusEffect.missChance >= 0.4)
  assert.deepEqual([skill('cerberus_chains').debuffType, skill('cerberus_chains').debuffValue], ['enemyApPenalty', 3])
})
