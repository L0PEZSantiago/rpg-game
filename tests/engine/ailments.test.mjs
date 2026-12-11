/**
 * Les maux du héros (malédiction, brûlure, poison, saignement) et ce qui les soigne. Retour de
 * l'utilisateur du 2026-12-11 : dès la carte 9, « une corruption nous fait plus de 100 de dégâts par
 * tour. Alors quand un boss nous brûle en plus de ça, impossible de survivre ». Tous ensemble, les maux
 * n'enlèvent plus qu'une part de la vie maximale par tour (PLAYER_DOT_CAP), le journal dit lesquels
 * blessent, et le troisième sort du guérisseur, la Purification, les efface — avec les altérations
 * (étourdissement, peur, sommeil, affaiblissements…) — sur lui et ses alliés du combat.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

/** Un combat d'Ana (`classId`, niveau `level`) contre un monstre ordinaire de la première carte, à elle de jouer. */
function duel(classId = 'warrior', level = 1) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId, difficulty: 'normal' })
  const me = run.players.p1
  me.level = level
  const enemy = run.world.maps[data.MAP_ORDER[0]].enemies.find((entry) => entry.alive && !entry.isBoss)
  engine.syncVitals(run, 'p1', true)
  engine.startCombat(run, 'p1', enemy)
  const battle = engine.combatOf(run, 'p1')
  battle.actor = 'player'
  battle.playerAp = engine.derivedStats(run, 'p1').ap
  // un monstre qui passe son tour : seuls les maux blessent
  battle.enemyStats = { ...battle.enemyStats, ap: 0 }
  battle.enemyEffects = []
  return { run, battle, me }
}

/** Ana finit son tour, le monstre passe le sien : rend ce que le début du tour suivant d'Ana lui a coûté. */
function nextTurn(run, battle) {
  const { engine } = game
  const me = run.players.p1
  engine.endPlayerTurn(run, 'p1')
  const before = me.hp
  for (let guard = 0; guard < 4 && battle.actor === 'enemy'; guard += 1) engine.runEnemyTurn(run, 'p1')
  assert.equal(battle.actor, 'player', 'c’est de nouveau à Ana')
  return before - me.hp
}

const lastLine = (me, pattern) => me.eventLog.find((line) => pattern.test(line)) ?? ''

test('les maux réunis n’enlèvent pas plus de 15 % de la vie maximale du héros par tour ; le journal dit lesquels', () => {
  const { engine } = game
  assert.equal(engine.PLAYER_DOT_CAP, 0.15)
  seeded(41, () => {
    const { run, battle, me } = duel()
    const max = engine.derivedStats(run, 'p1').maxHp
    assert.equal(engine.derivedStats(run, 'p1').damageReductionPercent ?? 0, 0, 'sans réduction des dégâts, pour lire le compte juste')
    // une malédiction et une brûlure énormes : le plafond, pas plus
    me.hp = max
    battle.playerEffects.push({ id: 'essai_mal', type: 'dot', kind: 'curse', value: 500, turns: 3 }, { id: 'essai_feu', type: 'dot', kind: 'burn', value: 300, turns: 3 })
    assert.equal(nextTurn(run, battle), Math.floor(max * 0.15))
    assert.ok(!me.dead)
    assert.match(lastLine(me, /te bless/), new RegExp(`La malédiction et la brûlure te blessent \\(${Math.floor(max * 0.15)}\\)\\.`))
    // un mal plus petit que le plafond passe entier
    me.hp = max
    battle.playerEffects = [{ id: 'essai_poison', type: 'dot', kind: 'poison', value: 7, turns: 2 }]
    assert.equal(nextTurn(run, battle), 7)
    assert.match(lastLine(me, /te bless/), /Le poison te blesse \(7\)\./)
    // trois maux : une virgule, puis « et »
    me.hp = max
    battle.playerEffects = ['bleed', 'poison', 'curse'].map((kind) => ({ id: `essai_${kind}`, type: 'dot', kind, value: 2, turns: 2 }))
    assert.equal(nextTurn(run, battle), 6)
    assert.match(lastLine(me, /te bless/), /Le saignement, le poison et la malédiction te blessent \(6\)\./)
    // au bord de tomber, le plafond n'empêche pas de tomber
    me.hp = 1
    battle.playerEffects = [{ id: 'essai_fin', type: 'dot', kind: 'curse', value: 500, turns: 3 }]
    engine.endPlayerTurn(run, 'p1')
    for (let guard = 0; guard < 4 && battle.actor === 'enemy' && engine.combatOf(run, 'p1'); guard += 1) engine.runEnemyTurn(run, 'p1')
    assert.ok(me.hp <= 0 || me.dead || me.deaths > 0, 'il tombe')
  })
})

test('guérisseur — la Purification remplace l’Égide : troisième sort, au niveau 5, pour lui et tout le groupe', () => {
  const { data } = game
  const skills = data.CLASS_BY_ID.healer.skills
  assert.deepEqual(skills.map((skill) => skill.id), ['healer_mend', 'healer_smite', 'healer_purify', 'healer_circle'])
  const purify = skills[2]
  assert.deepEqual(
    { name: purify.name, unlockLevel: purify.unlockLevel, effect: purify.effect, allyTarget: purify.allyTarget, apCost: purify.apCost, manaCost: purify.manaCost, cooldown: purify.cooldown },
    { name: 'Purification', unlockLevel: 5, effect: 'cleanse', allyTarget: 'all', apCost: 3, manaCost: 18, cooldown: 3 },
  )
  assert.match(purify.description, /malédiction/)
  assert.match(purify.description, /alliés/)
})

test('guérisseur seul — la Purification efface ses maux et ses altérations, garde ses bienfaits, et coûte un sort', () => {
  const { engine } = game
  seeded(44, () => {
    const { run, battle, me } = duel('healer', 4)
    assert.ok(!engine.unlockedSkills(run, 'p1').some((skill) => skill.id === 'healer_purify'), 'pas avant le niveau 5')
    me.level = 5
    assert.ok(engine.unlockedSkills(run, 'p1').some((skill) => skill.id === 'healer_purify'))
    me.mana = 100
    battle.playerAp = 6
    const keep = [
      { id: 'essai_buff', type: 'buff', stat: 'attackPercent', value: 0.2, turns: 2 },
      { id: 'essai_shield', type: 'shield', value: 30, turns: 2 },
    ]
    battle.playerEffects = [
      { id: 'essai_mal', type: 'dot', kind: 'curse', value: 50, turns: 4 },
      { id: 'essai_feu', type: 'dot', kind: 'burn', value: 40, turns: 3 },
      { id: 'essai_peur', type: 'debuff', stat: 'fear', value: 0.5, turns: 2 },
      { id: 'essai_lent', type: 'debuff', stat: 'enemyApPenalty', value: 2, turns: 2 },
      { id: 'essai_faible', type: 'debuff', stat: 'attackPercent', value: 0.25, turns: 3 },
      ...keep.map((effect) => ({ ...effect })),
    ]
    const result = engine.playerUseSkill(run, 'p1', 'healer_purify')
    assert.equal(result.ok, true, result.reason)
    assert.deepEqual(battle.playerEffects, keep, 'il ne reste que les bienfaits')
    assert.equal(me.mana, 100 - 18)
    assert.equal(battle.playerAp, 3)
    assert.ok(battle.playerCooldowns.healer_purify > 0, 'puis elle se recharge')
    assert.match(lastLine(me, /Purification/), /Ana lance Purification\. Elle efface : malédiction, brûlure, peur, ralentissement, affaiblissement\./)
    // en recharge, pas deux fois de suite
    assert.equal(engine.playerUseSkill(run, 'p1', 'healer_purify').ok, false)
    // rien à purifier : le sort part quand même, et le dit
    battle.playerCooldowns.healer_purify = 0
    battle.playerAp = 6
    assert.equal(engine.playerUseSkill(run, 'p1', 'healer_purify').ok, true)
    assert.match(lastLine(me, /Purification/), /Rien à purifier/)
    // les maux effacés ne blessent plus au tour suivant
    battle.playerEffects = [{ id: 'essai_mal2', type: 'dot', kind: 'curse', value: 50, turns: 4 }]
    battle.playerCooldowns.healer_purify = 0
    battle.playerAp = 6
    assert.equal(engine.playerUseSkill(run, 'p1', 'healer_purify').ok, true)
    me.hp = engine.derivedStats(run, 'p1').maxHp
    assert.equal(nextTurn(run, battle), 0)
    assert.deepEqual(campaignProblems(engine, saved(run)), [])
  })
})

test('guérisseur en groupe — la Purification passe sur tous les alliés debout du combat, et chacun le lit', () => {
  const { engine, data } = game
  seeded(45, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Lys', classId: 'healer' })
    engine.addPlayer(run, { name: 'Bo', classId: 'archer' })
    const [ana, lys, bo] = ['p1', 'p2', 'p3'].map((pid) => run.players[pid])
    lys.level = 5
    const mapId = data.MAP_ORDER[0]
    const state = run.world.maps[mapId]
    const map = engine.mapOf(run, mapId)
    const free = (cell) => data.mapIsWalkable(map, cell.x, cell.y, state.tiles) && !engine.enemyAtPosition(run, cell.x, cell.y, mapId)
    const around = (enemy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: enemy.x + dx, y: enemy.y + dy })).filter(free)
    const target = state.enemies.find((enemy) => enemy.alive && !enemy.isBoss && around(enemy).length >= 3)
    assert.ok(target, 'un monstre qu’on peut entourer à trois')
    for (const other of state.enemies) if (other !== target) Object.assign(other, { x: -50, y: -50 })
    const cells = around(target)
    for (const [index, pid] of ['p1', 'p2', 'p3'].entries()) {
      run.players[pid].position = cells[index]
      engine.syncVitals(run, pid, true)
      engine.startCombat(run, pid, target)
    }
    const combat = engine.combatOf(run, 'p1')
    assert.deepEqual([...combat.participants].sort(), ['p1', 'p2', 'p3'])
    // Lys a la main
    combat.actor = 'player'
    combat.party.p2.ready = false
    delete combat.party.p2.late
    combat.turnOf = 'p2'
    const sheetOf = (pid) => (combat.participants[0] === pid ? combat : combat.allies[pid])
    sheetOf('p2').playerAp = 6
    lys.mana = 100
    sheetOf('p1').playerEffects.push({ id: 'essai_mal', type: 'dot', kind: 'curse', value: 50, turns: 4 }, { id: 'essai_buff', type: 'buff', stat: 'attackPercent', value: 0.2, turns: 2 })
    sheetOf('p2').playerEffects.push({ id: 'essai_feu', type: 'dot', kind: 'burn', value: 40, turns: 3 })
    // Bo est à terre : on ne purifie que les alliés debout
    sheetOf('p3').playerEffects.push({ id: 'essai_poison', type: 'dot', kind: 'poison', value: 40, turns: 3 })
    combat.party.p3.down = true
    const result = engine.playerUseSkill(run, 'p2', 'healer_purify')
    assert.equal(result.ok, true, result.reason)
    assert.equal(result.cleansed, 2)
    const effectsOf = (pid) => (combat.participants[0] === pid ? combat.playerEffects : combat.allies[pid].playerEffects)
    assert.deepEqual(effectsOf('p1').map((effect) => effect.id), ['essai_buff'], 'Ana : plus de malédiction, son bienfait reste')
    assert.deepEqual(effectsOf('p2').map((effect) => effect.id), [], 'Lys : plus de brûlure')
    assert.deepEqual(effectsOf('p3').map((effect) => effect.id), ['essai_poison'], 'Bo, à terre, n’est pas touché')
    assert.equal(lys.mana, 100 - 18)
    assert.ok(combat.playerCooldowns.healer_purify > 0 || sheetOf('p2').playerCooldowns.healer_purify > 0)
    for (const player of [ana, lys, bo]) {
      const line = lastLine(player, /Purification/)
      assert.match(line, /Lys lance Purification : .* purifiés\./, player.name)
      assert.match(line, /Ana \(malédiction\)/, player.name)
      assert.match(line, /Lys \(brûlure\)/, player.name)
      assert.doesNotMatch(line, /Bo/, `${player.name} : Bo, à terre, n’y est pas`)
    }
  })
})

test('la Purification a son animation et son bruitage à elle, sur ceux qu’elle purifie', async () => {
  const { data } = game
  const fx = await game.load('/src/ui/fx/skillFx.js')
  const sfx = await game.load('/src/ui/audio/sfx.js')
  const purify = data.CLASS_BY_ID.healer.skills.find((skill) => skill.id === 'healer_purify')
  const spec = fx.fxForSkill(purify)
  assert.deepEqual({ fx: spec.fx, sound: spec.sound, aim: spec.aim }, { fx: 'purify', sound: 'fx-purify', aim: 'allies' })
  assert.ok(fx.FX_NAMES.includes('purify'))
  assert.ok(sfx.SFX_NAMES.includes('fx-purify'))
  assert.ok(!fx.FX_NAMES.includes('aegis'), 'l’animation de l’Égide est partie avec elle')
})
